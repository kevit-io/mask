import { Detector, DetectorName, DETECTORS, GROUP_NAMES, GroupName } from './core/detectors';
import {
    cachedByKey,
    countDigits,
    DEFAULT_REDACTION,
    DEFAULT_SENSITIVE_KEYS,
    keyMatcher,
    MaskStyle,
    redactLabelledSecrets,
    RunContext,
    runDetector,
    runLabelled,
    walk,
} from './core/engine';
import { pathMatcher } from './core/paths';

export interface CustomRule {
    /** Name reported in findings. */
    name: string;
    /** Pattern to find. The g flag is added if missing. */
    pattern: RegExp;
    /** Replacement string (as for String.prototype.replace) or function. */
    replace: string | ((match: string, ...groups: string[]) => string);
}

export interface MaskerOptions {
    /**
     * Detectors to run: detector names (`'email'`), groups (`'IN'`, `'US'`,
     * `'EU'`, `'common'`, `'personal'`), `'default'` or `'all'`. Defaults to
     * `'default'`: every detector except the opt-in ones (`personName`,
     * `address`, `filePath`, `timestamp`). Use `['default', 'personal']` to add
     * names and addresses.
     */
    detectors?: (DetectorName | GroupName | 'default' | 'all')[];
    /**
     * Paths whose whole value is hidden, like a sensitive key: `user.password`,
     * `cards[*].number`, `*.ssn` (one level), `**.token` (any depth).
     */
    paths?: string[];
    /** Paths left out of the result altogether, in the same syntax as `paths`. */
    remove?: string[];
    /** How detected values are replaced: 'partial' (default), 'full', 'fixed' or 'hash'. */
    maskStyle?: MaskStyle;
    /** Secret mixed into hashes when maskStyle is 'hash'. Set it so short values can't be found by trying them all. */
    hashSalt?: string;
    /** Extra property names whose whole value is hidden. Strings match whole keys (case, `-` and `_` ignored). */
    keys?: (string | RegExp)[];
    /** Include DEFAULT_SENSITIVE_KEYS (password, token, apiKey, …). Default true. */
    defaultKeys?: boolean;
    /** Character used instead of X. Default 'X'. */
    maskChar?: string;
    /** Skip values that fail their checksum or range check (cards, Aadhaar, IBAN, IPv4, SSN). Default true. */
    validate?: boolean;
    /** Text that replaces values under sensitive keys. Default '********'. */
    redactWith?: string;
    /** Your own patterns, run after the built-in detectors. */
    custom?: CustomRule[];
}

export interface Finding {
    /** Detector name, custom rule name, or 'key' for a sensitive field. */
    type: string;
    /** Where it was found, e.g. `user.contacts[0].email`. Empty for a plain string input. */
    path: string;
    /** How many values of this type were masked at this path. */
    count: number;
}

export interface Masker {
    /** Masks a string, object or array and returns a masked copy of the same type. */
    (data: any): any;
    /** Same as calling the masker, and also lists what was masked and where. */
    withReport(data: any): { result: any; findings: Finding[] };
}

const isGroup = (value: string): value is GroupName => (GROUP_NAMES as string[]).indexOf(value) !== -1;

const selectDetectors = (selection: MaskerOptions['detectors']): Detector[] => {
    if (!selection) {
        return DETECTORS.filter((d) => !d.optIn);
    }
    const known = DETECTORS.map((d) => d.name as string);
    for (const item of selection) {
        if (item !== 'all' && item !== 'default' && !isGroup(item) && known.indexOf(item) === -1) {
            throw new Error(
                `@kevit/mask: unknown detector "${item}". Use one of: default, all, ${GROUP_NAMES.join(', ')}, ${known.join(', ')}`,
            );
        }
    }
    const has = (item: string) => (selection as string[]).indexOf(item) !== -1;
    return DETECTORS.filter(
        (d) =>
            has('all') ||
            has(d.name) ||
            (has('default') && !d.optIn) ||
            // Opt-in detectors run when named; the personal group is opt-in as a whole, so naming it is enough.
            d.groups.some((group) => has(group) && (!d.optIn || group === 'personal')),
    );
};

const toGlobal = (pattern: RegExp): RegExp =>
    pattern.flags.indexOf('g') === -1 ? new RegExp(pattern.source, pattern.flags + 'g') : pattern;

/**
 * Splits the arguments of a String.prototype.replace callback into the match,
 * its capture groups, the offset, the whole string and the named groups.
 */
const replaceArgs = (args: any[]) => {
    const named = typeof args[args.length - 1] === 'object' ? (args[args.length - 1] as Record<string, string>) : undefined;
    const end = named ? args.length - 1 : args.length;
    return {
        match: args[0] as string,
        captures: args.slice(1, end - 2) as (string | undefined)[],
        offset: args[end - 2] as number,
        input: args[end - 1] as string,
        named,
    };
};

/** Expands `$1`, `$<name>`, `$&`, `` $` ``, `$'` and `$$` in a replacement string, as String.prototype.replace does. */
const expandReplacement = (replacement: string, { match, captures, offset, input, named }: ReturnType<typeof replaceArgs>) =>
    replacement.replace(/\$(\$|&|`|'|<([^>]*)>|\d{1,2})/g, (token: string, code: string, name?: string) => {
        if (code === '$') return '$';
        if (code === '&') return match;
        if (code === '`') return input.slice(0, offset);
        if (code === "'") return input.slice(offset + match.length);
        if (name !== undefined) return named ? named[name] ?? '' : token;
        const two = Number(code);
        if (code.length === 2 && two >= 1 && two <= captures.length) return captures[two - 1] ?? '';
        const one = Number(code[0]);
        if (one >= 1 && one <= captures.length) return (captures[one - 1] ?? '') + code.slice(1);
        return token;
    });

type Step = (text: string, ctx: RunContext, digits: number) => string;

/** Decides how each detector runs on values with this property name: everywhere, or only after its labels. */
const planSteps = (detectors: Detector[], key: string | undefined): Step[] => {
    const steps: Step[] = [];
    for (const detector of detectors) {
        if (key !== undefined && detector.context?.key.test(key)) {
            const pattern = detector.contextPattern ?? detector.pattern;
            steps.push((text, ctx, digits) => runDetector(detector, text, ctx, digits, pattern));
            continue;
        }
        if (detector.context) {
            steps.push((text, ctx, digits) => runLabelled(detector, text, ctx, digits));
        }
        if (!detector.context || detector.everywhere) {
            steps.push((text, ctx, digits) => runDetector(detector, text, ctx, digits));
        }
    }
    return steps;
};

/**
 * Creates a reusable masker with its own settings.
 *
 * @example
 * const mask = createMasker({ detectors: ['IN', 'common'], keys: ['customerNote'], maskChar: '*' });
 * logger.info(mask(req.body));
 */
export const createMasker = (options: MaskerOptions = {}): Masker => {
    const maskChar = options.maskChar ?? 'X';
    if (typeof maskChar !== 'string' || maskChar.length !== 1) {
        throw new Error('@kevit/mask: maskChar must be a single character');
    }
    const detectors = selectDetectors(options.detectors);
    const validate = options.validate ?? true;
    const redactWith = options.redactWith ?? DEFAULT_REDACTION;
    const keys = [...(options.defaultKeys === false ? [] : DEFAULT_SENSITIVE_KEYS), ...(options.keys ?? [])];
    const isSensitiveKey = keys.length ? keyMatcher(keys) : undefined;
    const custom = (options.custom ?? []).map((rule) => ({ ...rule, pattern: toGlobal(rule.pattern) }));
    const isSensitivePath = options.paths?.length ? pathMatcher(options.paths) : undefined;
    const isRemovedPath = options.remove?.length ? pathMatcher(options.remove) : undefined;
    const style = options.maskStyle ?? 'partial';
    if (['partial', 'full', 'fixed', 'hash'].indexOf(style) === -1) {
        throw new Error(`@kevit/mask: unknown maskStyle "${style}". Use partial, full, fixed or hash`);
    }

    const stepsWithoutKey = planSteps(detectors, undefined);
    const stepsForKey = cachedByKey((key) => planSteps(detectors, key));

    const run = (data: any, report?: Map<string, Finding>) => {
        const record = (type: string, path: string) => {
            if (!report) {
                return;
            }
            const id = `${type}\u0000${path}`;
            const finding = report.get(id);
            if (finding) {
                finding.count += 1;
            } else {
                report.set(id, { type, path, count: 1 });
            }
        };

        return walk(data, {
            isSensitiveKey,
            isSensitivePath,
            isRemovedPath,
            redact: (_value, path) => {
                record('key', path);
                return redactWith;
            },
            maskString: (value, key, path) => {
                const ctx: RunContext = { maskChar, validate, style, hashSalt: options.hashSalt, onMatch: (type) => record(type, path) };
                let text = isSensitiveKey
                    ? redactLabelledSecrets(value, isSensitiveKey, redactWith, () => record('key', path))
                    : value;
                const digits = countDigits(text);
                for (const step of key === undefined ? stepsWithoutKey : stepsForKey(key)) {
                    text = step(text, ctx, digits);
                }
                for (const rule of custom) {
                    text = text.replace(rule.pattern, (...args: any[]) => {
                        const parts = replaceArgs(args);
                        const replaced =
                            typeof rule.replace === 'function'
                                ? rule.replace(parts.match, ...parts.captures.map((group) => group ?? ''))
                                : expandReplacement(rule.replace, parts);
                        if (replaced !== parts.match) {
                            record(rule.name, path);
                        }
                        return replaced;
                    });
                }
                return text;
            },
        });
    };

    const masker = ((data: any) => run(data)) as Masker;
    masker.withReport = (data: any) => {
        const report = new Map<string, Finding>();
        const result = run(data, report);
        return { result, findings: Array.from(report.values()) };
    };
    return masker;
};
