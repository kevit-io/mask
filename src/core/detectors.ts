import { isValidAadhaar, isValidCardNumber, isValidIBAN, isValidIPv4, isValidSSN } from './validators';

export type DetectorName =
    | 'bearerToken'
    | 'jwt'
    | 'gstin'
    | 'aadhaar'
    | 'mobile'
    | 'phone'
    | 'email'
    | 'upi'
    | 'pan'
    | 'drivingLicenseIN'
    | 'voterId'
    | 'dob'
    | 'pinCode'
    | 'passport'
    | 'ipAddress'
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
    | 'filePath'
    | 'timestamp';

export type GroupName = 'IN' | 'US' | 'EU' | 'common';

export interface Detector {
    name: DetectorName;
    groups: GroupName[];
    /** Global regular expression that finds candidates. */
    pattern: RegExp;
    /** Builds the masked text. `groups` are the pattern's capture groups. */
    mask: (match: string, maskChar: string, groups: string[]) => string;
    /** Optional check-digit or range check; used when validation is on. */
    validate?: (match: string) => boolean;
    /**
     * Context for formats that are too generic to mask everywhere (any 6-digit
     * number looks like a PIN code). In createMasker such a detector only runs on
     * values whose key matches `key`, or on text right after a label matching `label`.
     * `label` may only contain letters, `_`, `?`, `|` and `-`.
     */
    context?: { key: RegExp; label: string };
    /** Off unless named explicitly in createMasker's `detectors` option. */
    optIn?: boolean;
}

const fill = (length: number, maskChar: string): string => maskChar.repeat(Math.max(length, 0));

/** Keeps the first `start` and last `end` characters and masks the rest. */
const keepEnds = (value: string, start: number, end: number, maskChar: string): string =>
    value.slice(0, start) + fill(value.length - start - end, maskChar) + value.slice(value.length - end);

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

/**
 * All detectors, in the order createMasker runs them. More specific formats come
 * first so that broader patterns don't claim them.
 */
export const DETECTORS: Detector[] = [
    {
        // Authorization: Bearer abc.def -> Bearer XXXXXXXX
        name: 'bearerToken',
        groups: ['common'],
        pattern: /\b(Bearer|Basic|Token)\s+[A-Za-z0-9\-._~+\/]{8,}=*/g,
        mask: (_m, c, [scheme]) => `${scheme} ${fill(8, c)}`,
    },
    {
        // eyJhbGciOi... -> XXXXX.XXXXX.XXXXX
        name: 'jwt',
        groups: ['common'],
        pattern: /\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]*/g,
        mask: (_m, c) => `${fill(5, c)}.${fill(5, c)}.${fill(5, c)}`,
    },
    {
        // 27AAPFU0939F1ZV -> 27XXXXXXXXXX1ZV
        name: 'gstin',
        groups: ['IN'],
        pattern: /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g,
        mask: (m, c) => keepEnds(m, 2, 3, c),
    },
    {
        // 123456789012 -> XXXXXXXX9012
        name: 'aadhaar',
        groups: ['IN'],
        pattern: /\b\d{12}\b/g,
        mask: (m, c) => keepEnds(m, 0, 4, c),
        validate: isValidAadhaar,
    },
    {
        // 9833316908 -> 9833XXXX08, +919833316908 -> +919833XXXX08, 09833316908 -> 09833XXXX08
        name: 'mobile',
        groups: ['IN'],
        // Not inside codes such as INV-9876543210 or ORDER_9876543210.
        pattern: /(?<![\w-])(\+?91[\s-]?|0)?([6-9]\d{9})\b/g,
        mask: (_m, c, [prefix, number]) => (prefix ?? '') + keepEnds(number, 4, 2, c),
    },
    {
        // +44 20 7946 0958 -> +44 XX XXXX XX58 (international numbers; +91 numbers use the mobile rule)
        name: 'phone',
        groups: ['common'],
        pattern: /(?<![\w+])\+(?!91)([1-9]\d{0,2})((?:[\s.-]?\(?\d\)?){7,12})(?![\d])/g,
        mask: (m, c, [code]) => maskDigits(m, code.length + 1, 2, c),
    },
    {
        // abc@xyc.com -> XXXXXX@XXX.XX
        name: 'email',
        groups: ['common'],
        // The look-behind starts matches only at the beginning of a run, keeping long inputs linear.
        pattern: /(?<![a-zA-Z0-9._%+-])[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
        mask: (_m, c) => withChar('XXXXXX@XXX.XX', c),
    },
    {
        // john.doe@okaxis -> jXXXXXXX@okaxis (no dot after the handle, so not an email)
        name: 'upi',
        groups: ['IN'],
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
        pattern: /\b[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]\b/gi,
        mask: (m, c) => keepEnds(m, 1, 1, c),
    },
    {
        // MH12 20110012345 -> MH12 XXXXXXXX345 (state, RTO code, year of issue, 7 digits)
        name: 'drivingLicenseIN',
        groups: ['IN'],
        pattern: /\b[A-Z]{2}[- ]?\d{2}[- ]?(?:19|20)\d{2}[- ]?\d{7}\b/g,
        mask: (m, c) => maskDigits(m, m.search(/\d/) + 2, 3, c),
    },
    {
        // ABC1234567 -> AXXXXXX567 (voter ID / EPIC number; only on matching fields and labels)
        name: 'voterId',
        groups: ['IN'],
        pattern: /\b[A-Z]{3}\d{7}\b/g,
        mask: (m, c) => keepEnds(m, 1, 3, c),
        context: { key: /voter|epic/i, label: 'voter_?id|voter|epic_?no|epic' },
    },
    {
        // 01/01/1990 -> XX/XX/XXXX (not the date part of an ISO timestamp)
        name: 'dob',
        groups: ['common'],
        pattern:
            /\b(?:(?:0?[1-9]|[12]\d|3[01])[\/-](?:0?[1-9]|1[012])[\/-]\d{4}|\d{4}[\/-](?:0?[1-9]|1[012])[\/-](?:0?[1-9]|[12]\d|3[01]))\b(?!T\d)/g,
        mask: (_m, c) => withChar('XX/XX/XXXX', c),
        context: { key: /dob|birth/i, label: 'dob|birth|born' },
    },
    {
        // 360001 -> 3XXXX1
        name: 'pinCode',
        groups: ['IN'],
        pattern: /\b[1-9]\d{5}\b/g,
        mask: (m, c) => keepEnds(m, 1, 1, c),
        context: { key: /pin_?code|zip|postal/i, label: 'pin_?code|pin|zip|postal' },
    },
    {
        // A2190457 -> A2XXXX57
        name: 'passport',
        groups: ['IN'],
        pattern: /\b[A-PR-WY]\d{7}\b/gi,
        mask: (m, c) => keepEnds(m, 2, 2, c),
        context: { key: /passport/i, label: 'passport' },
    },
    {
        // 192.168.1.1 -> 192.***.***.1
        name: 'ipAddress',
        groups: ['common'],
        pattern: /\b(\d{1,3})\.\d{1,3}\.\d{1,3}\.(\d{1,3})\b/g,
        mask: (_m, _c, [first, last]) => `${first}.***.***.${last}`,
        validate: isValidIPv4,
    },
    {
        // 123-45-6789 -> XXX-XX-XXXX
        name: 'ssn',
        groups: ['US'],
        pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
        mask: (_m, c) => withChar('XXX-XX-XXXX', c),
        validate: isValidSSN,
    },
    {
        // 1234-5678-9876-5432 -> 1234-XXXX-XXXX-5432
        name: 'creditCard',
        groups: ['common'],
        pattern: /\b(\d{4})([- ]?)\d{4}\2\d{4}\2(\d{4})\b/g,
        mask: (_m, c, [first, sep, last]) => `${first}${sep}${fill(4, c)}${sep}${fill(4, c)}${sep}${last}`,
        validate: isValidCardNumber,
    },
    {
        // A1234567 -> AXXXXXXX
        name: 'driversLicense',
        groups: ['US'],
        pattern: /\b[A-Z]\d{7}\b/g,
        mask: (m, c) => keepEnds(m, 1, 0, c),
        context: { key: /licen[cs]e|driving|^dl(_?no)?$/i, label: 'licen[cs]e|driving_?licen[cs]e|dl_?no' },
    },
    {
        // SBIN0001234 -> SBIN0XXXXXX (bank code kept, branch code masked)
        name: 'ifsc',
        groups: ['IN'],
        pattern: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g,
        mask: (m, c) => keepEnds(m, 5, 0, c),
    },
    {
        // 1234567890123456 -> 123XXXXXXXXX3456
        name: 'bankAccount',
        groups: ['common'],
        pattern: /\b\d{9,18}\b/g,
        mask: (m, c) => keepEnds(m, 3, 4, c),
        context: { key: /account|acc_?no|acct|bank/i, label: 'account|acc_?no|acct|a/c' },
    },
    {
        // GB82WEST12345698765432 -> GB82XXXXXXXXXXXXXX5432
        name: 'iban',
        groups: ['EU'],
        pattern: /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g,
        mask: (m, c) => keepEnds(m, 4, 4, c),
        validate: isValidIBAN,
    },
    {
        // 987-65-4321 -> XXX-XX-XXXX
        name: 'tin',
        groups: ['US'],
        pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
        mask: (_m, c) => withChar('XXX-XX-XXXX', c),
        context: { key: /^tin$|tax_?id|taxpayer|ein/i, label: 'tin|tax_?id|taxpayer_?id|ein' },
    },
    {
        // H123456789 -> HXXXXXXXXX
        name: 'healthInsurance',
        groups: ['US'],
        pattern: /\b[A-Z]\d{9}\b/g,
        mask: (m, c) => keepEnds(m, 1, 0, c),
        context: { key: /health|insurance|policy|member_?id/i, label: 'health|insurance|policy|member_?id' },
    },
    {
        // EMP12345 -> EMPXXXXX
        name: 'employeeId',
        groups: ['common'],
        pattern: /\b([A-Z]{2,4})(\d{3,6})\b/g,
        mask: (_m, c, [prefix, digits]) => prefix + fill(digits.length, c),
        context: { key: /emp(loyee)?_?(id|code|no)|staff_?id/i, label: 'emp_?id|employee_?id|employee_?code|staff_?id' },
    },
    {
        // https://example.com?token=abc123 -> https://example.com?token=***
        name: 'url',
        groups: ['common'],
        pattern: /([?&])([^=&#\s"']+)=[^&#\s"']+/g,
        mask: (_m, _c, [sep, param]) => `${sep}${param}=***`,
    },
    {
        // 00:1A:2B:3C:4D:5E -> 00:1A:2B:3C:4D:XX
        name: 'macAddress',
        groups: ['common'],
        pattern: /\b(?:[0-9A-F]{2}([:-])){5}[0-9A-F]{2}\b/gi,
        mask: (m, c) => m.slice(0, -2) + fill(2, c),
    },
    {
        // 37.7749,-122.4194 -> 37.****,-122.**** (only valid latitude,longitude pairs)
        name: 'geoCoordinates',
        groups: ['common'],
        pattern: /(-?\d{1,3})\.\d+(\s*,\s*)(-?\d{1,3})\.\d+/g,
        mask: (m, _c, [lat, sep, lng]) =>
            Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180 ? `${lat}.****${sep}${lng}.****` : m,
    },
    {
        // johndoe -> j*******e (only for username/login fields and labels)
        name: 'username',
        groups: ['common'],
        pattern: /\b(\w)\w+(\w)\b/g,
        mask: (_m, _c, [first, last]) => `${first}*******${last}`,
        context: { key: /^(user_?name|login)$/i, label: 'user_?name|login' },
    },
    {
        // @johndoe -> @****** (not the @ inside an email address)
        name: 'socialMediaHandle',
        groups: ['common'],
        pattern: /(?<![\w.])@\w+/g,
        mask: () => '@******',
    },
    {
        // /home/user/documents/file.txt -> /***/documents/***.txt
        name: 'filePath',
        groups: ['common'],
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
        pattern: /T\d{2}:\d{2}:\d{2}/g,
        mask: () => 'T**:**:**',
        optIn: true,
    },
];

export const DETECTOR_BY_NAME = DETECTORS.reduce((map, detector) => {
    map[detector.name] = detector;
    return map;
}, {} as Record<DetectorName, Detector>);

export const GROUP_NAMES: GroupName[] = ['IN', 'US', 'EU', 'common'];
