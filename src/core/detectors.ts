import {
    isValidAadhaar,
    isValidCardNumber,
    isValidDutchBsn,
    isValidFrenchNir,
    isValidIBAN,
    isValidIPv4,
    isValidIPv6,
    isValidItalianFiscalCode,
    isValidNhsNumber,
    isValidPesel,
    isValidSpanishId,
    isValidSSN,
} from './validators';

export type DetectorName =
    | 'privateKey'
    | 'urlCredentials'
    | 'apiKey'
    | 'bearerToken'
    | 'jwt'
    | 'gstin'
    | 'aadhaar'
    | 'mobile'
    | 'phone'
    | 'landlineIN'
    | 'email'
    | 'upi'
    | 'pan'
    | 'drivingLicenseIN'
    | 'voterId'
    | 'dob'
    | 'pinCode'
    | 'passport'
    | 'ipAddress'
    | 'ipv6'
    | 'ssn'
    | 'creditCard'
    | 'driversLicense'
    | 'bankAccount'
    | 'ifsc'
    | 'iban'
    | 'tin'
    | 'healthInsurance'
    | 'employeeId'
    | 'url'
    | 'macAddress'
    | 'geoCoordinates'
    | 'username'
    | 'socialMediaHandle'
    | 'personName'
    | 'address'
    | 'filePath'
    | 'timestamp'
    | 'ukNino'
    | 'ukNhsNumber'
    | 'ukPostcode'
    | 'ukSortCode'
    | 'esDni'
    | 'itFiscalCode'
    | 'frNir'
    | 'nlBsn'
    | 'plPesel';

export type GroupName = 'IN' | 'US' | 'UK' | 'EU' | 'common' | 'personal';

export interface Detector {
    name: DetectorName;
    groups: GroupName[];
    /** Global regular expression that finds candidates. */
    pattern: RegExp;
    /**
     * Broader pattern used where the field name or label already says what the
     * value is (for example ISO date-times in a `dob` field). createMasker only.
     * No numbered back-references (`\1`): a label group is put in front of it.
     */
    contextPattern?: RegExp;
    /** Builds the masked text. `groups` are the pattern's capture groups. */
    mask: (match: string, maskChar: string, groups: string[]) => string;
    /** Optional check-digit or range check; used when validation is on. */
    validate?: (match: string) => boolean;
    /**
     * Context for formats that are too generic to mask everywhere (any 6-digit
     * number looks like a PIN code). In createMasker such a detector only runs on
     * values whose key matches `key`, or on text right after a label matching `label`.
     * `label` may only contain letters, `_`, `?`, `|`, `/` and `-` (no `[...]`).
     * Labels are followed by `:`/`=`, or by a space (as in `passport J8369854`);
     * `strict` allows only `:`/`=`, for detectors whose pattern matches any word.
     * `wholeWord` ignores labels right after a letter (`ssn` in `classname`).
     */
    context?: { key: RegExp; label: string; strict?: boolean; wholeWord?: boolean };
    /** With `context`: also run `pattern` everywhere, and use the context only for the broader `contextPattern`. */
    everywhere?: boolean;
    /**
     * What any match of `pattern` or `contextPattern` must contain: at least this
     * many digits (0-9), this many characters, and each of these strings. Used to
     * skip the regular expression on text that can't match, so keep it no stricter
     * than the patterns; test/skip.test.ts checks that.
     */
    needs: { digits?: number; length?: number; text?: string[] };
    /** Off unless named in createMasker's `detectors` option, by name or (for the personal group) by group. */
    optIn?: boolean;
    /** Ignore the maskStyle option: the mask already hides the secret and keeps only what makes the log readable. */
    keepStyle?: boolean;
}

const fill = (length: number, maskChar: string): string => maskChar.repeat(Math.max(length, 0));

/** Keeps the first `start` and last `end` characters and masks the rest. */
const keepEnds = (value: string, start: number, end: number, maskChar: string): string =>
    value.slice(0, start) + fill(value.length - start - end, maskChar) + value.slice(value.length - end);

/** Masks every digit except the last `keep`, leaving spaces and dashes in place. */
const maskDigitsKeepLast = (value: string, keep: number, maskChar: string): string => {
    let left = value.replace(/\D/g, '').length - keep;
    return value.replace(/\d/g, (digit) => (left-- > 0 ? maskChar : digit));
};

const withChar = (template: string, maskChar: string): string => template.replace(/X/g, maskChar);

/** Masks the digits of `value` from index `start`, keeping the last `keep` digits and every separator. */
const maskDigits = (value: string, start: number, keep: number, maskChar: string): string => {
    const total = (value.slice(start).match(/\d/g) ?? []).length;
    let seen = 0;
    return (
        value.slice(0, start) +
        value.slice(start).replace(/\d/g, (digit) => (++seen > total - keep ? digit : maskChar))
    );
};

const DAY = '(?:0?[1-9]|[12]\\d|3[01])';
const MONTH = '(?:0?[1-9]|1[012])';
const MONTH_NAME =
    '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const ISO_TIME = 'T\\d{2}:\\d{2}(?::\\d{2}(?:\\.\\d{1,9})?)?(?:Z|[+-]\\d{2}:?\\d{2})?';

/** Dates of birth where a field name or label already says what they are. */
const DOB_IN_CONTEXT = new RegExp(
    '\\b(?:' +
        [
            `${DAY}[/.-]${MONTH}[/.-]\\d{4}`,
            `\\d{4}[/.-]${MONTH}[/.-]${DAY}(?:${ISO_TIME})?`,
            `${DAY}(?:st|nd|rd|th)?[ -]?(?:of )?${MONTH_NAME},?[ -]?\\d{4}`,
            `${MONTH_NAME}[ -]?${DAY}(?:st|nd|rd|th)?,?[ -]\\d{4}`,
        ].join('|') +
        ')\\b',
    'gi',
);

/**
 * All detectors, in the order createMasker runs them. More specific formats come
 * first so that broader patterns don't claim them.
 */
export const DETECTORS: Detector[] = [
    {
        // -----BEGIN RSA PRIVATE KEY----- ... -> -----BEGIN PRIVATE KEY-----[REDACTED]-----END PRIVATE KEY-----
        name: 'privateKey',
        groups: ['common'],
        needs: { text: ['-----BEGIN '] },
        pattern: /-----BEGIN [A-Z ]{0,40}PRIVATE KEY-----[\s\S]{0,20000}?-----END [A-Z ]{0,40}PRIVATE KEY-----/g,
        mask: () => '-----BEGIN PRIVATE KEY-----[REDACTED]-----END PRIVATE KEY-----',
        keepStyle: true,
    },
    {
        // postgres://admin:s3cr3t@db.example.com -> postgres://admin:********@db.example.com
        name: 'urlCredentials',
        groups: ['common'],
        needs: { text: ['://', '@'] },
        pattern: /\b([a-zA-Z][a-zA-Z0-9+.-]{1,30}:\/\/)([^:\/\s@]{0,256}):([^@\/\s]{1,256})@/g,
        mask: (_m, _c, [scheme, user]) => `${scheme}${user}:********@`,
        keepStyle: true,
    },
    {
        // AKIAIOSFODNN7EXAMPLE -> AKIA********, ghp_..., sk_live_..., sk-proj-..., xoxb-..., AIza...
        name: 'apiKey',
        groups: ['common'],
        needs: { length: 15 },
        pattern:
            /\b(?:(?:AKIA|ASIA)[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255}|(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,255}|xox[abprs]-[A-Za-z0-9-]{10,255}|AIza[0-9A-Za-z_-]{35})\b|(?<![\w-])sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,255}/g,
        mask: (m) => {
            const prefix = /^(?:sk-(?:proj-|ant-)?|(?:sk|rk|pk)_(?:live|test)_|github_pat_|gh[pousr]_|xox[abprs]-|AKIA|ASIA|AIza)/.exec(m);
            return (prefix ? prefix[0] : m.slice(0, 4)) + '********';
        },
    },
    {
        // Authorization: Bearer abc.def -> Bearer XXXXXXXX
        name: 'bearerToken',
        groups: ['common'],
        needs: { length: 14 },
        pattern: /\b(Bearer|Basic|Token)\s+[A-Za-z0-9\-._~+\/]{8,}=*/g,
        mask: (_m, c, [scheme]) => `${scheme} ${fill(8, c)}`,
        keepStyle: true,
    },
    {
        // eyJhbGciOi... -> XXXXX.XXXXX.XXXXX
        name: 'jwt',
        groups: ['common'],
        needs: { text: ['eyJ', '.'] },
        pattern: /\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]*/g,
        mask: (_m, c) => `${fill(5, c)}.${fill(5, c)}.${fill(5, c)}`,
    },
    {
        // AB 12 34 56 C -> AB XX XX XX C
        name: 'ukNino',
        groups: ['UK'],
        needs: { digits: 6 },
        pattern: /\b(?!BG|GB|KN|NK|NT|TN|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/g,
        mask: (m, c) => m.replace(/\d/g, c),
    },
    {
        // nhs: 943 476 5919 -> XXX XXX XX19
        name: 'ukNhsNumber',
        groups: ['UK'],
        needs: { digits: 10 },
        pattern: /\b\d{3}[ -]?\d{3}[ -]?\d{4}\b/g,
        mask: (m, c) => maskDigitsKeepLast(m, 2, c),
        validate: isValidNhsNumber,
        context: { key: /nhs/i, label: 'nhs_?number|nhs_?no|nhs' },
    },
    {
        // postcode: SW1A 1AA -> SW1A XXX
        name: 'ukPostcode',
        groups: ['UK'],
        needs: { digits: 1, length: 5 },
        pattern: /\b(GIR|[A-PR-UWYZ](?:\d[\dA-HJKPSTUW]?|[A-HK-Y]\d[\dABEHMNPRV-Y]?))( ?)(\d[ABD-HJLNP-UW-Z]{2})\b/g,
        mask: (_m, c, [outward, space]) => `${outward}${space}${fill(3, c)}`,
        context: { key: /post_?code|postal/i, label: 'post_?code|postal_?code' },
    },
    {
        // sort code: 12-34-56 -> XX-XX-56
        name: 'ukSortCode',
        groups: ['UK'],
        needs: { digits: 6 },
        pattern: /\b\d{2}-?\d{2}-?\d{2}\b/g,
        mask: (m, c) => maskDigitsKeepLast(m, 2, c),
        context: { key: /sort_?code/i, label: 'sort_?code' },
    },
    {
        // 12345678Z -> 1XXXXXXXZ (Spanish DNI; NIEs such as X1234567L too)
        name: 'esDni',
        groups: ['EU'],
        needs: { digits: 7 },
        pattern: /\b(?:\d{8}|[XYZ]\d{7})-?[A-HJ-NP-TV-Z]\b/g,
        mask: (m, c) => keepEnds(m, 1, 1, c),
        validate: isValidSpanishId,
    },
    {
        // RSSMRA85T10A562S -> RSSXXXXXXXXXXXXS
        name: 'itFiscalCode',
        groups: ['EU'],
        needs: { length: 16 },
        pattern: /\b[A-Z]{6}[\dLMNP-V]{2}[A-EHLMPR-T][\dLMNP-V]{2}[A-Z][\dLMNP-V]{3}[A-Z]\b/g,
        mask: (m, c) => keepEnds(m, 3, 1, c),
        validate: isValidItalianFiscalCode,
    },
    {
        // nir: 2 84 12 76 451 089 93 -> 2 XX XX XX XXX XXX 93
        name: 'frNir',
        groups: ['EU'],
        needs: { digits: 14 },
        pattern: /\b[12] ?\d{2} ?\d{2} ?(?:\d{2}|2[AB]) ?\d{3} ?\d{3} ?\d{2}\b/g,
        mask: (m, c) => m[0] + maskDigitsKeepLast(m.slice(1), 2, c).replace(/[AB]/g, c),
        validate: isValidFrenchNir,
        context: {
            key: /nir|insee|secu(rite)?_?sociale|social_?security/i,
            label: 'nir|insee|securite_?sociale|social_?security_?number',
        },
    },
    {
        // bsn: 111222333 -> XXXXXXX33
        name: 'nlBsn',
        groups: ['EU'],
        needs: { digits: 9 },
        pattern: /\b\d{9}\b/g,
        mask: (m, c) => maskDigitsKeepLast(m, 2, c),
        validate: isValidDutchBsn,
        context: { key: /bsn|burger_?service/i, label: 'bsn|burgerservicenummer' },
    },
    {
        // pesel: 44051401359 -> XXXXXXXXX59
        name: 'plPesel',
        groups: ['EU'],
        needs: { digits: 11 },
        pattern: /\b\d{11}\b/g,
        mask: (m, c) => maskDigitsKeepLast(m, 2, c),
        validate: isValidPesel,
        context: { key: /pesel/i, label: 'pesel' },
    },
    {
        // 27AAPFU0939F1ZV -> 27XXXXXXXXXX1ZV
        name: 'gstin',
        groups: ['IN'],
        needs: { digits: 6, length: 15 },
        pattern: /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g,
        mask: (m, c) => keepEnds(m, 2, 3, c),
    },
    {
        // 123456789012 -> XXXXXXXX9012
        name: 'aadhaar',
        groups: ['IN'],
        needs: { digits: 12 },
        // 234123412346, 2341 2341 2346 or 2341-2341-2346, but not part of a longer number
        pattern: /(?<!\d[ -]?)\b\d{4}([ -]?)\d{4}\1\d{4}\b(?![ -]?\d)/g,
        mask: (m, c) => maskDigits(m, 0, 4, c),
        validate: isValidAadhaar,
    },
    {
        // 9833316908 -> 9833XXXX08, 98333 16908 -> 9833X XXX08, +91 98333 16908 -> +91 9833X XXX08
        name: 'mobile',
        groups: ['IN'],
        needs: { digits: 10 },
        // Not inside codes such as INV-9876543210 or ORDER_9876543210. After +91 the 10 digits may be
        // grouped in any way and may be a landline. Otherwise they are written together or as 5 and 5
        // digits, but not in a list of 5-digit numbers (65536 65536 65536).
        pattern:
            /(?<![\w-])(?:(\+91[\s-]?)([1-9](?:[ -]?\d){9})|(\+?91[\s-]?|0)?([6-9]\d{9}|(?<!\b\d{5} )[6-9]\d{4}[ -]\d{5}(?![ -]\d{5}\b)))\b/g,
        mask: (m, c, [plus91, grouped, prefix, plain]) => {
            const number = grouped ?? plain;
            // Two round numbers without a prefix are more likely amounts: timeout 60000 30000
            if (!plus91 && !prefix && /^\d{3}00[ -]\d{3}00$/.test(number)) {
                return m;
            }
            const digits = number.replace(/\D/g, '');
            let seen = 0;
            const masked = number.replace(/\d/g, () => {
                const index = seen++;
                return index < 4 || index > 7 ? digits[index] : c;
            });
            return (plus91 ?? prefix ?? '') + masked;
        },
    },
    {
        // 080-26554321, 022 2345 6789 or 0281-2451234 -> 080-XXXXXX21 (STD code and 6 to 8 digits, 10 digits without the 0)
        name: 'landlineIN',
        groups: ['IN'],
        needs: { digits: 11 },
        pattern: /(?<![\w-])0[1-9]\d{1,3}[\s-]\d{2,4}[\s-]?\d{2,6}\b(?![\s-]?\d)/g,
        mask: (m, c) => {
            const digits = m.replace(/\D/g, '');
            const std = m.match(/^0\d+/)?.[0] ?? '';
            return digits.length === 11 ? std + maskDigits(m.slice(std.length), 0, 2, c) : m;
        },
    },
    {
        // +44 20 7946 0958 -> +44 XX XXXX XX58 (international numbers; +91 numbers use the mobile rule)
        name: 'phone',
        groups: ['common'],
        needs: { digits: 10, text: ['+'] },
        pattern: /(?<![\w+])\+(?!91)([1-9]\d{0,2})((?:[\s.-]?\(?\d\)?){7,12})(?![\d])/g,
        // E.164 numbers have 10 to 15 digits with the country code; fewer is more likely an amount or an ID.
        mask: (m, c, [code]) => {
            const digits = m.replace(/\D/g, '').length;
            return digits >= 10 && digits <= 15 ? maskDigits(m, code.length + 1, 2, c) : m;
        },
    },
    {
        // abc@xyc.com -> XXXXXX@XXX.XX
        name: 'email',
        groups: ['common'],
        needs: { text: ['@', '.'] },
        // The look-behind starts matches only at the beginning of a run, keeping long inputs linear.
        pattern: /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu,
        mask: (_m, c) => withChar('XXXXXX@XXX.XX', c),
    },
    {
        // john.doe@okaxis -> jXXXXXXX@okaxis (no dot after the handle, so not an email)
        name: 'upi',
        groups: ['IN'],
        needs: { text: ['@'] },
        pattern: /(?<![\w.-])[\w.-]{2,256}@[a-zA-Z]{2,64}\b(?![.@\w])/g,
        mask: (m, c) => {
            const at = m.indexOf('@');
            return m[0] + fill(at - 1, c) + m.slice(at);
        },
    },
    {
        // ABBPG6789L -> AXXXXXXXXL
        name: 'pan',
        groups: ['IN'],
        needs: { digits: 4, length: 10 },
        pattern: /\b[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]\b/gi,
        mask: (m, c) => keepEnds(m, 1, 1, c),
    },
    {
        // MH12 20110012345 -> MH12 XXXXXXXX345 (state, RTO code, year of issue, 7 digits)
        name: 'drivingLicenseIN',
        groups: ['IN'],
        needs: { digits: 13 },
        pattern: /\b[A-Z]{2}[- ]?\d{2}[- ]?(?:19|20)\d{2}[- ]?\d{7}\b/g,
        mask: (m, c) => maskDigits(m, m.search(/\d/) + 2, 3, c),
    },
    {
        // ABC1234567 -> AXXXXXX567 (voter ID / EPIC number; only on matching fields and labels)
        name: 'voterId',
        groups: ['IN'],
        needs: { digits: 7, length: 10 },
        pattern: /\b[A-Z]{3}\d{7}\b/g,
        mask: (m, c) => keepEnds(m, 1, 3, c),
        context: { key: /voter|epic/i, label: 'voter_?id|voter|epic_?no|epic' },
    },
    {
        // 01/01/1990 -> XX/XX/XXXX (not the date part of an ISO timestamp)
        name: 'dob',
        groups: ['common'],
        needs: { digits: 5, length: 8 },
        pattern:
            /\b(?:(?:0?[1-9]|[12]\d|3[01])[\/-](?:0?[1-9]|1[012])[\/-]\d{4}|\d{4}[\/-](?:0?[1-9]|1[012])[\/-](?:0?[1-9]|[12]\d|3[01]))\b(?!T\d)/g,
        // In a dob field or after a dob label, ISO date-times (1990-01-01T00:00:00Z), dotted dates (01.01.1990)
        // and dates with the month in words (1 Jan 1990, January 1st, 1990) count too.
        contextPattern: DOB_IN_CONTEXT,
        mask: (_m, c) => withChar('XX/XX/XXXX', c),
        context: { key: /dob|birth/i, label: 'dob|birth_?date|birth_?day|birth|born_on|born' },
    },
    {
        // 360001 -> 3XXXX1
        name: 'pinCode',
        groups: ['IN'],
        needs: { digits: 6 },
        pattern: /\b[1-9]\d{5}\b/g,
        mask: (m, c) => keepEnds(m, 1, 1, c),
        context: { key: /pin_?code|zip|postal/i, label: 'pin_?code|pin|zip|postal' },
    },
    {
        // A2190457 -> A2XXXX57
        name: 'passport',
        groups: ['IN'],
        needs: { digits: 7, length: 8 },
        pattern: /\b[A-PR-WY]\d{7}\b/gi,
        mask: (m, c) => keepEnds(m, 2, 2, c),
        context: { key: /passport/i, label: 'passport' },
    },
    {
        // 192.168.1.1 -> 192.***.***.1
        name: 'ipAddress',
        groups: ['common'],
        needs: { digits: 4, text: ['.'] },
        // Not version numbers: v1.2.3.4, version 2.10.3.4 or 1.2.3.4.5
        pattern: /(?<!(?:\b[vV]|versions?|ver|releases?|build|firmware)[\s:=]{0,3}|\d\.)\b(\d{1,3})\.\d{1,3}\.\d{1,3}\.(\d{1,3})\b(?!\.\d)/gi,
        mask: (_m, _c, [first, last]) => `${first}.***.***.${last}`,
        validate: isValidIPv4,
    },
    {
        // 2001:0db8:85a3::8a2e:0370:7334 -> 2001:****:****
        name: 'ipv6',
        groups: ['common'],
        needs: { text: [':'] },
        pattern: /(?<![\w:.])[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7}(?::\d{1,3}(?:\.\d{1,3}){3})?(?![\w:.])/g,
        mask: (m) => (isValidIPv6(m) ? `${m.split(':')[0] || ''}:****:****` : m),
    },
    {
        // 123-45-6789 -> XXX-XX-XXXX
        name: 'ssn',
        groups: ['US'],
        needs: { digits: 9 },
        pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
        // In an ssn field or after an ssn label, 123456789 and 123 45 6789 count too.
        contextPattern: /\b(?:\d{9}|\d{3}-\d{2}-\d{4}|\d{3} \d{2} \d{4})\b/g,
        everywhere: true,
        mask: (m, c) => m.replace(/\d/g, c),
        validate: isValidSSN,
        // Neither the key nor the label may match className.
        context: {
            key: /(?:^|[_-])[sS][sS][nN]|[a-z]S(?:sn|SN)|[sS]ocial[_-]?[sS]ecurity|SOCIAL_SECURITY/,
            label: 'ssn|social_?security',
            wholeWord: true,
        },
    },
    {
        // 1234-5678-9876-5432 -> 1234-XXXX-XXXX-5432
        name: 'creditCard',
        groups: ['common'],
        needs: { digits: 15 },
        // 16 digits in groups of 4, or 15-digit American Express (3782 822463 10005)
        pattern: /\b(?:\d{4}([- ]?)\d{4}\1\d{4}\1\d{4}|3[47]\d{2}([- ]?)\d{6}\2\d{5})\b/g,
        mask: (m, c) => maskDigits(m, 4, 4, c),
        validate: isValidCardNumber,
    },
    {
        // A1234567 -> AXXXXXXX
        name: 'driversLicense',
        groups: ['US'],
        needs: { digits: 7, length: 8 },
        pattern: /\b[A-Z]\d{7}\b/g,
        mask: (m, c) => keepEnds(m, 1, 0, c),
        context: { key: /licen[cs]e|driving|^dl(_?no)?$/i, label: 'licence|license|dl_?no' },
    },
    {
        // SBIN0001234 -> SBIN0XXXXXX (bank code kept, branch code masked)
        name: 'ifsc',
        groups: ['IN'],
        needs: { digits: 1, length: 11 },
        pattern: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g,
        mask: (m, c) => keepEnds(m, 5, 0, c),
    },
    {
        // 1234567890123456 -> 123XXXXXXXXX3456
        name: 'bankAccount',
        groups: ['common'],
        needs: { digits: 9 },
        pattern: /\b\d{9,18}\b/g,
        mask: (m, c) => keepEnds(m, 3, 4, c),
        context: { key: /account|acc_?no|acct|bank/i, label: 'account|acc_?no|acct|a/c' },
    },
    {
        // GB82WEST12345698765432 -> GB82XXXXXXXXXXXXXX5432
        name: 'iban',
        groups: ['EU'],
        needs: { digits: 2, length: 15 },
        pattern: /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g,
        mask: (m, c) => keepEnds(m, 4, 4, c),
        validate: isValidIBAN,
    },
    {
        // 987-65-4321 -> XXX-XX-XXXX
        name: 'tin',
        groups: ['US'],
        needs: { digits: 9 },
        pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
        mask: (_m, c) => withChar('XXX-XX-XXXX', c),
        context: { key: /^tin$|tax_?id|taxpayer|ein/i, label: 'tin|tax_?id|taxpayer_?id|ein' },
    },
    {
        // H123456789 -> HXXXXXXXXX
        name: 'healthInsurance',
        groups: ['US'],
        needs: { digits: 9 },
        pattern: /\b[A-Z]\d{9}\b/g,
        mask: (m, c) => keepEnds(m, 1, 0, c),
        context: { key: /health|insurance|policy|member_?id/i, label: 'health|insurance|policy|member_?id' },
    },
    {
        // EMP12345 -> EMPXXXXX
        name: 'employeeId',
        groups: ['common'],
        needs: { digits: 3, length: 5 },
        pattern: /\b([A-Z]{2,4})(\d{3,6})\b/g,
        mask: (_m, c, [prefix, digits]) => prefix + fill(digits.length, c),
        context: { key: /emp(loyee)?_?(id|code|no)|staff_?id/i, label: 'emp_?id|employee_?id|employee_?code|staff_?id' },
    },
    {
        // https://example.com?token=abc123 -> https://example.com?token=***
        name: 'url',
        groups: ['common'],
        needs: { text: ['='] },
        pattern: /([?&])([^=&#\s"']+)=[^&#\s"']+/g,
        mask: (_m, _c, [sep, param]) => `${sep}${param}=***`,
        keepStyle: true,
    },
    {
        // 00:1A:2B:3C:4D:5E -> 00:1A:2B:3C:4D:XX
        name: 'macAddress',
        groups: ['common'],
        needs: { length: 17 },
        pattern: /\b(?:[0-9A-F]{2}([:-])){5}[0-9A-F]{2}\b/gi,
        mask: (m, c) => m.slice(0, -2) + fill(2, c),
    },
    {
        // 37.7749,-122.4194 -> 37.****,-122.**** (only valid latitude,longitude pairs)
        name: 'geoCoordinates',
        groups: ['common'],
        needs: { digits: 4, text: ['.', ','] },
        // Not two numbers inside a list of version numbers (3.2.1.0, 1.2.3)
        pattern: /(?<![\d.])(-?\d{1,3})\.\d+(\s*,\s*)(-?\d{1,3})\.\d+(?!\d|\.\d)/g,
        mask: (m, _c, [lat, sep, lng]) =>
            Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180 ? `${lat}.****${sep}${lng}.****` : m,
    },
    {
        // johndoe -> j*******e (only for username/login fields and labels)
        name: 'username',
        groups: ['common'],
        needs: { length: 3 },
        pattern: /\b(\w)\w+(\w)\b/g,
        mask: (_m, _c, [first, last]) => `${first}*******${last}`,
        context: { key: /^(user_?name|login)$/i, label: 'user_?name|login', strict: true },
    },
    {
        // @johndoe or @john.doe -> @****** (not the @ inside an email address)
        name: 'socialMediaHandle',
        groups: ['common'],
        needs: { text: ['@'] },
        // Not the @ inside an email address, after a masked password in a URL, or in an npm scope (@types/node).
        pattern: /(?<![\w.*])@\w+(?:\.\w+)*(?![\w\/-])/g,
        mask: () => '@******',
    },
    {
        // John Doe -> J*** D** (only name fields and labels; opt-in through the personal group)
        name: 'personName',
        groups: ['personal'],
        needs: { length: 1 },
        pattern: /\p{L}[\p{L}\p{M}'’.-]*(?:[ \t]+\p{L}[\p{L}\p{M}'’.-]*){0,5}/gu,
        mask: (m) => m.replace(/(\p{L})([\p{L}\p{M}'’.-]*)/gu, (_w, first: string, rest: string) => first + '*'.repeat(rest.length)),
        context: {
            key: /^(?:(?:full|first|last|middle|given|family|display|customer|user|account_?holder|holder|contact)_?name|name|surname)$/i,
            label: 'full_?name|first_?name|last_?name|surname|customer_?name|holder_?name',
            strict: true,
        },
        optIn: true,
    },
    {
        // 12 MG Road, Rajkot -> XX XX XXXX, XXXXXX (only address fields and labels; opt-in through the personal group)
        name: 'address',
        groups: ['personal'],
        needs: { length: 3 },
        pattern: /[^\n\r"]{3,300}/g,
        mask: (m, c) => m.replace(/[\p{L}\p{N}]/gu, c),
        context: {
            key: /^(?:(?:home|billing|shipping|postal|street|residential|permanent|current)_?)?address(?:_?line_?\d)?$|^street$|^addr$|^address_?\d$/i,
            label: 'address|street|addr',
            strict: true,
        },
        optIn: true,
    },
    {
        // /home/user/documents/file.txt -> /***/documents/***.txt
        name: 'filePath',
        groups: ['common'],
        needs: { text: ['/'] },
        pattern: /(?<=^|[\s"'=(])(?:\/[\w.-]+){2,}/g,
        mask: (path) => {
            const segments = path.split('/').slice(1);
            const file = segments[segments.length - 1];
            const dot = file.lastIndexOf('.');
            const maskedFile = dot > 0 ? '***' + file.slice(dot) : '***';
            const parentDir = segments.length > 2 ? segments[segments.length - 2] + '/' : '';
            return `/***/${parentDir}${maskedFile}`;
        },
        optIn: true,
    },
    {
        // 2025-05-09T14:30:00Z -> 2025-05-09T**:**:**Z
        name: 'timestamp',
        groups: ['common'],
        needs: { digits: 6, text: ['T', ':'] },
        pattern: /T\d{2}:\d{2}:\d{2}/g,
        mask: () => 'T**:**:**',
        optIn: true,
    },
];

export const DETECTOR_BY_NAME = DETECTORS.reduce((map, detector) => {
    map[detector.name] = detector;
    return map;
}, {} as Record<DetectorName, Detector>);

export const GROUP_NAMES: GroupName[] = ['IN', 'US', 'UK', 'EU', 'common', 'personal'];
