import { Detector } from './detectors';

/**
 * How a detected value is replaced:
 * - `partial` (default): each detector's own mask, which keeps a few characters (`9833XXXX08`)
 * - `full`: every letter and digit becomes the mask character, keeping separators and length
 * - `fixed`: the whole value becomes `********`, hiding its length too
 * - `hash`: the value becomes `[type:hash]`, the same for the same value, so log lines can be matched up
 */
export type MaskStyle = 'partial' | 'full' | 'fixed' | 'hash';

export interface RunContext {
    maskChar: string;
    validate: boolean;
    style?: MaskStyle;
    /** Secret mixed into hashes, so short values such as phone numbers can't be found by trying them all. */
    hashSalt?: string;
    /** Called once for every value the detector masks. */
    onMatch?: (type: string) => void;
}

/** cyrb53: a fast, well-spread 53-bit string hash. Not cryptographic. */
const hash53 = (text: string): string => {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ code, 2654435761);
        h2 = Math.imul(h2 ^ code, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
};

/** Applies the chosen style to a value the detector decided to mask. */
const styled = (detector: Detector, original: string, masked: string, ctx: RunContext): string => {
    if (masked === original || !ctx.style || ctx.style === 'partial' || detector.keepStyle) {
        return masked;
    }
    if (ctx.style === 'full') {
        return original.replace(/[\p{L}\p{N}]/gu, ctx.maskChar);
    }
    if (ctx.style === 'fixed') {
        return ctx.maskChar === 'X' ? '********' : ctx.maskChar.repeat(8);
    }
    return `[${detector.name}:${hash53((ctx.hashSalt ?? '') + original)}]`;
};

/** Counts the digits 0-9 in `text`. */
export const countDigits = (text: string): number => {
    let count = 0;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code > 47 && code < 58) {
            count += 1;
        }
    }
    return count;
};

/** False when `text` can't contain a match, judging by the detector's `needs`. Much cheaper than running the pattern. */
export const canMatch = ({ needs }: Detector, text: string, digits: number): boolean => {
    if ((needs.digits ?? 0) > digits || (needs.length ?? 0) > text.length) {
        return false;
    }
    return !needs.text || needs.text.every((part) => text.indexOf(part) !== -1);
};

/**
 * Runs a detector everywhere in `text`. Pass `digits` when it is already known;
 * a count taken before other detectors masked parts of the text is fine, as
 * masking never uncovers new digits.
 */
export const runDetector = (
    detector: Detector,
    text: string,
    ctx: RunContext,
    digits = countDigits(text),
    pattern = detector.pattern,
): string => {
    if (!canMatch(detector, text, digits)) {
        return text;
    }
    return text.replace(pattern, (...args: any[]) => {
        const match: string = args[0];
        if (ctx.validate && detector.validate && !detector.validate(match)) {
            return match;
        }
        const masked = styled(detector, match, detector.mask(match, ctx.maskChar, args.slice(1, -2)), ctx);
        if (masked !== match) {
            ctx.onMatch?.(detector.name);
        }
        return masked;
    });
};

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
        // `_` in a label also matches a space or a dash: `sort_?code` finds `sort code`.
        const label = caseInsensitive(detector.context.label).replace(/_/g, '[_ -]');
        const source = detector.contextPattern ?? detector.pattern;
        // `pincode: 360001`, `"pin_code":"360001"`, and unless strict also `passport J8369854` or `account no. 1234567890`
        const separator = detector.context.strict
            ? `["']?\\s*[:=]\\s*["']?`
            : `(?:["']?\\s*[:=]\\s*["']?|[ \\t]+(?:(?:number|num|no\\.?|#)[ \\t]*)?(?:is[ \\t]+|[:=][ \\t]*)?)`;
        const start = detector.context.wholeWord ? '(?<![A-Za-z])' : '';
        pattern = new RegExp(`(${start}(?:${label})[\\w-]*${separator})(?:${source.source})`, source.flags);
        labelledPatterns.set(detector, pattern);
    }
    return pattern as RegExp;
};

/** What stands between a label and its value; text without any of these has no labelled values. */
const LABEL_SEPARATOR = /[:= \t]/;

/** Runs a detector only on values that follow a matching label in `text`. */
export const runLabelled = (detector: Detector, text: string, ctx: RunContext, digits = countDigits(text)): string => {
    if (!canMatch(detector, text, digits) || !LABEL_SEPARATOR.test(text)) {
        return text;
    }
    return text.replace(labelledPattern(detector), (...args: any[]) => {
        const label: string = args[1];
        const value = (args[0] as string).slice(label.length);
        if (ctx.validate && detector.validate && !detector.validate(value)) {
            return args[0];
        }
        const masked = styled(detector, value, detector.mask(value, ctx.maskChar, args.slice(2, -2)), ctx);
        if (masked !== value) {
            ctx.onMatch?.(detector.name);
        }
        return label + masked;
    });
};

export interface WalkOptions {
    /** Masks one string value. `key` is the nearest property name, `path` like `user.contacts[0].email`. */
    maskString: (value: string, key: string | undefined, path: string) => string;
    /** Returns true for property names whose whole value must be hidden. */
    isSensitiveKey?: (key: string) => boolean;
    /** Replacement for values under a sensitive key. */
    redact?: (value: string | number, path: string) => string;
    /** Returns true for paths whose whole value must be hidden, like a sensitive key. */
    isSensitivePath?: (path: string) => boolean;
    /** Returns true for paths that are left out of the result altogether. */
    isRemovedPath?: (path: string) => boolean;
}

const childPath = (path: string, key: string): string => (path ? `${path}.${key}` : key);

/** Placeholder for an object that contains itself. */
export const CIRCULAR = '[Circular]';

/** Placeholder for values nested deeper than MAX_DEPTH, which would otherwise overflow the stack. */
export const TOO_DEEP = '[Too deep]';

export const MAX_DEPTH = 1000;

/** Node's Buffer, looked up at run time so the package also works in browsers. */
const NodeBuffer: { isBuffer(value: unknown): boolean; from(text: string): unknown } | undefined = (globalThis as any).Buffer;

const isBuffer = (value: unknown): boolean => !!NodeBuffer && NodeBuffer.isBuffer(value);

/** Decodes bytes as UTF-8 text, or returns undefined when they aren't valid text. */
const decodeText = (bytes: Uint8Array): string | undefined => {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        return undefined;
    }
};

const errorToObject = (error: Error): Record<string, unknown> => {
    const result: Record<string, unknown> = { name: error.name, message: error.message };
    if (error.stack) {
        result.stack = error.stack;
    }
    return Object.assign(result, error);
};

interface VisitState {
    options: WalkOptions;
    /** Objects on the current path, to detect circular references. */
    ancestors: Set<object>;
}

const visit = (value: any, key: string | undefined, path: string, sensitive: boolean, state: VisitState): any => {
    const { options } = state;
    const hidden =
        sensitive ||
        (key !== undefined && !!options.isSensitiveKey?.(key)) ||
        (path !== '' && !!options.isSensitivePath?.(path));
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') {
        if (typeof value === 'number' && !Number.isFinite(value)) {
            return null;
        }
        if (hidden && options.redact) {
            return options.redact(typeof value === 'bigint' ? String(value) : value, path);
        }
        if (typeof value === 'string') {
            return options.maskString(value, key, path);
        }
        const text = String(value);
        const masked = options.maskString(text, key, path);
        return masked === text ? value : masked;
    }
    if (value === null || typeof value !== 'object') {
        // booleans stay as they are; functions, symbols and undefined are dropped like JSON.stringify drops them
        return typeof value === 'boolean' || value === null ? value : undefined;
    }
    if (state.ancestors.has(value)) {
        return CIRCULAR;
    }
    if (state.ancestors.size >= MAX_DEPTH) {
        return TOO_DEEP;
    }
    if (isBuffer(value)) {
        const text = decodeText(value as unknown as Uint8Array);
        if (text === undefined) {
            return value;
        }
        const masked = visit(text, key, path, hidden, state);
        return masked === text ? value : NodeBuffer!.from(String(masked));
    }
    if (typeof value.toJSON === 'function' && !(value instanceof Map) && !(value instanceof Set)) {
        // Dates, Mongoose ObjectIds, Decimal128 and similar values serialise themselves.
        return visit(value.toJSON(key ?? ''), key, path, hidden, state);
    }
    state.ancestors.add(value);
    try {
        const removed = (itemPath: string) => !!options.isRemovedPath?.(itemPath);
        if (Array.isArray(value)) {
            const result: any[] = [];
            value.forEach((item, index) => {
                const itemPath = `${path}[${index}]`;
                if (!removed(itemPath)) {
                    const masked = visit(item, key, itemPath, hidden, state);
                    result.push(masked === undefined ? null : masked);
                }
            });
            return result;
        }
        if (value instanceof Set) {
            const result = new Set();
            Array.from(value).forEach((item, index) => {
                const itemPath = `${path}[${index}]`;
                if (!removed(itemPath)) {
                    result.add(visit(item, key, itemPath, hidden, state));
                }
            });
            return result;
        }
        if (value instanceof Map) {
            const result = new Map();
            for (const [mapKey, mapValue] of value) {
                const name = String(mapKey);
                if (!removed(childPath(path, name))) {
                    result.set(mapKey, visit(mapValue, name, childPath(path, name), hidden, state));
                }
            }
            return result;
        }
        const source = value instanceof Error ? errorToObject(value) : value;
        const result: Record<string, any> = {};
        for (const childKey of Object.keys(source)) {
            if (removed(childPath(path, childKey))) {
                continue;
            }
            const masked = visit(source[childKey], childKey, childPath(path, childKey), hidden, state);
            if (masked !== undefined) {
                result[childKey] = masked;
            }
        }
        return result;
    } finally {
        state.ancestors.delete(value);
    }
};

/**
 * Masks a string, or every value of an object or array, and returns a copy;
 * the input is never changed and keys are never masked. The copy follows
 * JSON.stringify's rules (Dates and other values with toJSON become what
 * toJSON returns, functions and undefined values are dropped), except that it
 * also handles circular references ("[Circular]"), BigInt, Map, Set, Errors
 * and Buffers that hold text, and replaces anything nested more than 1000
 * levels deep with "[Too deep]". Other inputs are returned unchanged.
 */
export const walk = (data: any, options: WalkOptions): any => {
    if (typeof data === 'string') {
        return options.maskString(data, undefined, '');
    }
    if (data !== null && typeof data === 'object') {
        return visit(data, undefined, '', false, { options, ancestors: new Set() });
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

/** Remembers the results of a pure function of a property name. Keys can come from user data, so the cache is limited. */
export const cachedByKey = <T>(compute: (key: string) => T, limit = 1000): ((key: string) => T) => {
    const cache = new Map<string, T>();
    return (key) => {
        let result = cache.get(key);
        if (result === undefined) {
            result = compute(key);
            if (cache.size >= limit) {
                cache.clear();
            }
            cache.set(key, result);
        }
        return result;
    };
};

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
    return cachedByKey((key) => {
        const normalized = normalizeKey(key);
        return names.has(normalized) || patterns.some((pattern) => pattern.test(key) || pattern.test(normalized));
    });
};

/**
 * `<label><separator>` inside free text, e.g. `password=`, `"apiKey":`,
 * `Authorization: `, `password is ` (not before words such as "required" or
 * "invalid") or `otp ` before a number. Labels right after `?` or `&` are URL
 * query parameters, which the url detector handles.
 */
const SECRET_LABEL =
    /(?<![\w?&-])(["']?)([A-Za-z][\w-]{0,63})\1(\s*[:=]\s*|[ \t]+(?:is|was)[ \t]+(?!(?:required|invalid|incorrect|missing|empty|expired|wrong|valid|correct|not|too|set|reset|changed|updated|null|undefined|blank|weak|strong)\b)|[ \t]+(?=\d{3,12}\b))/gi;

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
    if (!LABEL_SEPARATOR.test(text)) {
        return text;
    }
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
