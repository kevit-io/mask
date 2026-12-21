import { Detector } from './detectors';

export interface RunContext {
    maskChar: string;
    validate: boolean;
    /** Called once for every value the detector masks. */
    onMatch?: (type: string) => void;
}

/** Runs a detector everywhere in `text`. */
export const runDetector = (detector: Detector, text: string, ctx: RunContext): string =>
    text.replace(detector.pattern, (...args: any[]) => {
        const match: string = args[0];
        if (ctx.validate && detector.validate && !detector.validate(match)) {
            return match;
        }
        const masked = detector.mask(match, ctx.maskChar, args.slice(1, -2));
        if (masked !== match) {
            ctx.onMatch?.(detector.name);
        }
        return masked;
    });

/** Turns `dob|pin_?code` into a case-insensitive source: `[dD][oO][bB]|...`. */
const caseInsensitive = (source: string): string =>
    source.replace(/[a-z]/gi, (char) => `[${char.toLowerCase()}${char.toUpperCase()}]`);

const labelledPatterns = new WeakMap<Detector, RegExp>();

/**
 * Regex that matches `<label><separator><value>`, e.g. `pincode: 360001` or
 * `"pin_code":"360001"`. Group 1 is the label and separator.
 */
const labelledPattern = (detector: Detector): RegExp => {
    let pattern = labelledPatterns.get(detector);
    if (!pattern && detector.context) {
        const label = caseInsensitive(detector.context.label);
        const flags = detector.pattern.flags;
        pattern = new RegExp(`((?:${label})[\\w-]*["']?\\s*[:=]\\s*["']?)(?:${detector.pattern.source})`, flags);
        labelledPatterns.set(detector, pattern);
    }
    return pattern as RegExp;
};

/** Runs a detector only on values that follow a matching label in `text`. */
export const runLabelled = (detector: Detector, text: string, ctx: RunContext): string =>
    text.replace(labelledPattern(detector), (...args: any[]) => {
        const label: string = args[1];
        const value = (args[0] as string).slice(label.length);
        if (ctx.validate && detector.validate && !detector.validate(value)) {
            return args[0];
        }
        const masked = detector.mask(value, ctx.maskChar, args.slice(2, -2));
        if (masked !== value) {
            ctx.onMatch?.(detector.name);
        }
        return label + masked;
    });

export interface WalkOptions {
    /** Masks one string value. `key` is the nearest property name, `path` like `user.contacts[0].email`. */
    maskString: (value: string, key: string | undefined, path: string) => string;
    /** Returns true for property names whose whole value must be hidden. */
    isSensitiveKey?: (key: string) => boolean;
    /** Replacement for values under a sensitive key. */
    redact?: (value: string | number, path: string) => string;
}

const childPath = (path: string, key: string): string => (path ? `${path}.${key}` : key);

const visit = (value: any, key: string | undefined, path: string, sensitive: boolean, options: WalkOptions): any => {
    const hidden = sensitive || (key !== undefined && !!options.isSensitiveKey?.(key));
    if (typeof value === 'string' || typeof value === 'number') {
        if (hidden && options.redact) {
            return options.redact(value, path);
        }
        if (typeof value === 'string') {
            return options.maskString(value, key, path);
        }
        const text = String(value);
        const masked = options.maskString(text, key, path);
        return masked === text ? value : masked;
    }
    if (Array.isArray(value)) {
        return value.map((item, index) => visit(item, key, `${path}[${index}]`, hidden, options));
    }
    if (value !== null && typeof value === 'object') {
        const result: Record<string, any> = {};
        for (const childKey of Object.keys(value)) {
            result[childKey] = visit(value[childKey], childKey, childPath(path, childKey), hidden, options);
        }
        return result;
    }
    return value;
};

/**
 * Masks a string, or every value of an object or array. Objects are deep-copied
 * with a JSON round trip first (Dates become ISO strings, functions and
 * undefined values are dropped); keys are never changed. Other inputs are
 * returned unchanged.
 */
export const walk = (data: any, options: WalkOptions): any => {
    if (typeof data === 'string') {
        return options.maskString(data, undefined, '');
    }
    if (data !== null && typeof data === 'object') {
        return visit(JSON.parse(JSON.stringify(data)), undefined, '', false, options);
    }
    return data;
};

/**
 * Property names whose values are always hidden: passwords, secrets, tokens,
 * API keys, session data, OTPs and card security codes. Each pattern is tested
 * against the key as written and with `-`, `_` and spaces removed, so header
 * names such as `x-api-key`, `set-cookie` and `session-id` match too.
 */
export const DEFAULT_SENSITIVE_KEYS: (string | RegExp)[] = [
    /^pass$|^pwd$|password|passwd|passcode|passphrase/i,
    /secret/i,
    // accessToken, refresh_token, x-auth-token; not max_tokens or token_count
    /token$/i,
    /api_?key/i,
    /private_?key/i,
    /^(proxy_?)?auth(orization)?$/i,
    /^(set_?)?cookie$/i,
    /^session(_?id)?$/i,
    /^sid$/i,
    /^otp$/i,
    /^(atm_?)?pin$/i,
    /^cvv2?$/i,
    /^cvc$/i,
    /^credentials?$/i,
];

const normalizeKey = (key: string): string => key.toLowerCase().replace(/[-_\s]/g, '');

/**
 * Builds a key test. Strings match whole keys, ignoring case, `-`, `_` and spaces.
 * Regexes are tested against the key as written and against that normalised form.
 */
export const keyMatcher = (keys: (string | RegExp)[]): ((key: string) => boolean) => {
    const names = new Set(keys.filter((k): k is string => typeof k === 'string').map(normalizeKey));
    const patterns = keys
        .filter((k): k is RegExp => k instanceof RegExp)
        .map((k) => new RegExp(k.source, k.flags.replace(/[gy]/g, '')));
    return (key) => {
        const normalized = normalizeKey(key);
        return names.has(normalized) || patterns.some((pattern) => pattern.test(key) || pattern.test(normalized));
    };
};

/**
 * `<label><separator>` inside free text, e.g. `password=`, `"apiKey":` or
 * `Authorization: `. Labels right after `?` or `&` are URL query parameters,
 * which the url detector handles.
 */
const SECRET_LABEL = /(?<![\w?&-])(["']?)([A-Za-z][\w-]{0,63})\1(\s*[:=]\s*)/g;

/** The value after a label: a quoted string, or an unquoted run (with an optional auth scheme). */
const SECRET_VALUE = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|(?![{\[])(?:(?:Bearer|Basic|Token)\s+)?[^\s"'&,;}\]]+/y;

/**
 * Hides values that follow a sensitive label inside text, such as
 * `password=hunter2` in a log line or `"token":"abc"` in stringified JSON.
 * Quotes around a value are kept, so JSON stays valid.
 */
export const redactLabelledSecrets = (
    text: string,
    isSensitiveKey: (key: string) => boolean,
    redaction: string,
    onMatch?: () => void,
): string => {
    let result = '';
    let last = 0;
    SECRET_LABEL.lastIndex = 0;
    let label: RegExpExecArray | null;
    while ((label = SECRET_LABEL.exec(text)) !== null) {
        const valueStart = SECRET_LABEL.lastIndex;
        if (!isSensitiveKey(label[2])) {
            continue;
        }
        SECRET_VALUE.lastIndex = valueStart;
        const value = SECRET_VALUE.exec(text);
        if (!value) {
            continue;
        }
        const quotedValue = value[0][0] === '"' || value[0][0] === "'";
        // A quoted label (`"pin":1234`) is JSON or similar: quote the redaction so it stays valid.
        const quote = quotedValue ? value[0][0] : label[1];
        // Keep an auth scheme such as `Bearer ` so the log still says what kind of credential it was.
        const scheme = quotedValue ? '' : (/^(?:Bearer|Basic|Token)\s+(?=\S)/.exec(value[0])?.[0] ?? '');
        result += text.slice(last, valueStart) + quote + scheme + redaction + quote;
        last = valueStart + value[0].length;
        SECRET_LABEL.lastIndex = last;
        onMatch?.();
    }
    return last === 0 ? text : result + text.slice(last);
};

export const DEFAULT_REDACTION = '********';
