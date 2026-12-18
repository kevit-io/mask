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
 * API keys, session data, OTPs and card security codes.
 */
export const DEFAULT_SENSITIVE_KEYS: (string | RegExp)[] = [
    /^pass$|^pwd$|password|passwd|passcode|passphrase/i,
    /secret/i,
    /token/i,
    /api_?key/i,
    /private_?key/i,
    /^auth(orization)?$/i,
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

/** Builds a key test. Strings match whole keys, ignoring case, `-` and `_`; regexes are tested as given. */
export const keyMatcher = (keys: (string | RegExp)[]): ((key: string) => boolean) => {
    const names = new Set(keys.filter((k): k is string => typeof k === 'string').map(normalizeKey));
    const patterns = keys
        .filter((k): k is RegExp => k instanceof RegExp)
        .map((k) => new RegExp(k.source, k.flags.replace('g', '')));
    return (key) => names.has(normalizeKey(key)) || patterns.some((pattern) => pattern.test(key));
};

export const DEFAULT_REDACTION = '********';
