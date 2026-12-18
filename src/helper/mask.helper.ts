/**
 * Masking helpers for sensitive data.
 *
 * Every `updateMaskedX` function accepts a string, an object or an array:
 * - strings are masked directly;
 * - objects and arrays are deep-copied and only their *values* are masked
 *   (keys are never touched), so the result always keeps the same shape;
 * - numbers inside objects are masked as text: if a number is masked it is
 *   returned as a string, otherwise it is left as a number;
 * - any other input (number, boolean, null, undefined) is returned unchanged.
 * The input is never mutated.
 */

type StringMasker = (value: string) => string;

/** Builds a JSON-safe deep copy, the same way the old JSON round trip did (Dates become ISO strings). */
const toPlainCopy = (data: any): any => JSON.parse(JSON.stringify(data));

/** Masks one value. `key` is the property name the value sits under, if any. */
type ValueMasker = (value: string, key?: string) => string;

const maskValue = (value: any, key: string | undefined, mask: ValueMasker): any => {
    if (typeof value === 'string') {
        return mask(value, key);
    }
    if (typeof value === 'number') {
        const text = String(value);
        const masked = mask(text, key);
        return masked === text ? value : masked;
    }
    if (Array.isArray(value)) {
        return value.map((item) => maskValue(item, key, mask));
    }
    if (value !== null && typeof value === 'object') {
        const result: Record<string, any> = {};
        for (const childKey of Object.keys(value)) {
            result[childKey] = maskValue(value[childKey], childKey, mask);
        }
        return result;
    }
    return value;
};

/** Applies a masker to a string, or to every value of an object or array. */
const applyMask = (data: any, mask: ValueMasker): any => {
    if (typeof data === 'string') {
        return mask(data);
    }
    if (data !== null && typeof data === 'object') {
        return maskValue(toPlainCopy(data), undefined, mask);
    }
    return data;
};

const X = (length: number): string => 'X'.repeat(Math.max(length, 0));

/** Keeps the first `start` and last `end` characters and replaces the rest with X. */
const keepEnds = (value: string, start: number, end: number): string =>
    value.slice(0, start) + X(value.length - start - end) + value.slice(value.length - end);

// ---------------------------------------------------------------------------
// Pure string maskers. Each pattern is anchored with \b or digit look-arounds
// so it never matches part of a longer number or word.
// ---------------------------------------------------------------------------

const maskers: Record<string, StringMasker> = {
    // 123456789012 -> XXXXXXXX9012
    aadhaar: (s) => s.replace(/\b\d{12}\b/g, (m) => keepEnds(m, 0, 4)),

    // 9833316908 -> 9833XXXX08 (10-digit numbers starting with 6-9)
    mobile: (s) => s.replace(/\b[6-9]\d{9}\b/g, (m) => keepEnds(m, 4, 2)),

    // abc@xyc.com -> XXXXXX@XXX.XX
    email: (s) => s.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, 'XXXXXX@XXX.XX'),

    // ABBPG6789L -> AXXXXXXXXL (case-insensitive)
    pan: (s) => s.replace(/\b[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]\b/gi, (m) => keepEnds(m, 1, 1)),

    // 01/01/1990, 1-1-1990, 1990/01/01 -> XX/XX/XXXX (not the date part of an ISO timestamp)
    dob: (s) =>
        s.replace(
            /\b(?:(?:0?[1-9]|[12]\d|3[01])[\/-](?:0?[1-9]|1[012])[\/-]\d{4}|\d{4}[\/-](?:0?[1-9]|1[012])[\/-](?:0?[1-9]|[12]\d|3[01]))\b(?!T\d)/g,
            'XX/XX/XXXX',
        ),

    // 360001 -> 3XXXX1 (6-digit Indian PIN code)
    pinCode: (s) => s.replace(/\b[1-9]\d{5}\b/g, (m) => keepEnds(m, 1, 1)),

    // A2190457 -> A2XXXX57 (case-insensitive)
    passport: (s) => s.replace(/\b[A-PR-WY]\d{7}\b/gi, (m) => keepEnds(m, 2, 2)),

    // 192.168.1.1 -> 192.***.***.1
    ipAddress: (s) =>
        s.replace(/\b(\d{1,3})\.\d{1,3}\.\d{1,3}\.(\d{1,3})\b/g, '$1.***.***.$2'),

    // 123-45-6789 -> XXX-XX-XXXX
    ssn: (s) => s.replace(/\b\d{3}-\d{2}-\d{4}\b/g, 'XXX-XX-XXXX'),

    // 1234-5678-9876-5432 -> 1234-XXXX-XXXX-5432 (also with spaces or no separator)
    creditCard: (s) =>
        s.replace(/\b(\d{4})([- ]?)\d{4}\2\d{4}\2(\d{4})\b/g, '$1$2XXXX$2XXXX$2$3'),

    // A1234567 -> AXXXXXXX
    driversLicense: (s) => s.replace(/\b[A-Z]\d{7}\b/g, (m) => keepEnds(m, 1, 0)),

    // 1234567890123456 -> 123XXXXXXXXX3456 (9 to 18 digits)
    bankAccount: (s) => s.replace(/\b\d{9,18}\b/g, (m) => keepEnds(m, 3, 4)),

    // GB82WEST12345698765432 -> GB82XXXXXXXXXXXXXX5432 (15 to 34 characters)
    iban: (s) => s.replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g, (m) => keepEnds(m, 4, 4)),

    // 987-65-4321 -> XXX-XX-XXXX
    tin: (s) => s.replace(/\b\d{3}-\d{2}-\d{4}\b/g, 'XXX-XX-XXXX'),

    // H123456789 -> HXXXXXXXXX
    healthInsurance: (s) => s.replace(/\b[A-Z]\d{9}\b/g, (m) => keepEnds(m, 1, 0)),

    // EMP12345 -> EMPXXXXX
    employeeId: (s) => s.replace(/\b([A-Z]{2,4})(\d{3,6})\b/g, (_m, prefix: string, digits: string) => prefix + X(digits.length)),

    // https://example.com?token=abc123&a=1 -> https://example.com?token=***&a=***
    url: (s) => s.replace(/([?&])([^=&#\s"']+)=[^&#\s"']+/g, '$1$2=***'),

    // 00:1A:2B:3C:4D:5E -> 00:1A:2B:3C:4D:XX (also with - separators)
    macAddress: (s) =>
        s.replace(/\b(?:[0-9A-F]{2}([:-])){5}[0-9A-F]{2}\b/gi, (m) => m.slice(0, -2) + 'XX'),

    // 37.7749,-122.4194 -> 37.****,-122.**** (only valid latitude,longitude pairs)
    geoCoordinates: (s) =>
        s.replace(/(-?\d{1,3})\.\d+(\s*,\s*)(-?\d{1,3})\.\d+/g, (m, lat: string, sep: string, lng: string) =>
            Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180 ? `${lat}.****${sep}${lng}.****` : m,
        ),

    // johndoe -> j*******e (every word of 3 or more characters)
    username: (s) => s.replace(/\b(\w)\w+(\w)\b/g, '$1*******$2'),

    // @johndoe -> @****** (not the @ inside an email address)
    socialMediaHandle: (s) => s.replace(/(?<![\w.])@\w+/g, '@******'),

    // /home/user/documents/file.txt -> /***/documents/***.txt
    filePath: (s) =>
        s.replace(/(?<=^|[\s"'=(])(?:\/[\w.-]+){2,}/g, (path) => {
            const segments = path.split('/').slice(1);
            const file = segments[segments.length - 1];
            const dot = file.lastIndexOf('.');
            const maskedFile = dot > 0 ? '***' + file.slice(dot) : '***';
            const parentDir = segments.length > 2 ? segments[segments.length - 2] + '/' : '';
            return `/***/${parentDir}${maskedFile}`;
        }),

    // 2025-05-09T14:30:00Z -> 2025-05-09T**:**:**Z
    timestamp: (s) => s.replace(/T\d{2}:\d{2}:\d{2}/g, 'T**:**:**'),
};

/** Masks the value of `username: johndoe` / `user=johndoe` style labels inside free text. */
const maskLabelledUsernames: StringMasker = (s) =>
    s.replace(/\b(user_?name|login)(\s*[:=]\s*["']?)(\w)\w+(\w)/gi, '$1$2$3*******$4');

/** Property names whose value is masked as a username by getUpdateLogData. */
const USERNAME_KEYS = /^(user_?name|login)$/i;

/** Order used by getUpdateLogData. More specific patterns run before broader ones. */
const DEFAULT_PIPELINE: StringMasker[] = [
    maskers.aadhaar,
    maskers.mobile,
    maskers.email,
    maskers.pan,
    maskers.dob,
    maskers.pinCode,
    maskers.passport,
    maskers.ipAddress,
    maskers.ssn,
    maskers.creditCard,
    maskers.driversLicense,
    maskers.bankAccount,
    maskers.iban,
    maskers.tin,
    maskers.healthInsurance,
    maskers.employeeId,
    maskers.url,
    maskers.macAddress,
    maskers.geoCoordinates,
    maskLabelledUsernames,
    maskers.socialMediaHandle,
    maskers.filePath,
    maskers.timestamp,
];

const maskAll: ValueMasker = (value, key) => {
    let result = DEFAULT_PIPELINE.reduce((text, mask) => mask(text), value);
    if (key && USERNAME_KEYS.test(key)) {
        result = maskers.username(result);
    }
    return result;
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Masks Social Security Numbers (XXX-XX-XXXX). */
export const updateMaskedSSN = (data: any) => applyMask(data, maskers.ssn);

/** Masks credit card numbers, keeping the first and last 4 digits. */
export const updateMaskedCreditCard = (data: any) => applyMask(data, maskers.creditCard);

/** Masks driver's licence numbers (one letter followed by 7 digits), keeping the letter. */
export const updateMaskedDriversLicense = (data: any) => applyMask(data, maskers.driversLicense);

/** Masks bank account numbers (9 to 18 digits), keeping the first 3 and last 4 digits. */
export const updateMaskedBankAccount = (data: any) => applyMask(data, maskers.bankAccount);

/** Masks IBANs, keeping the country code, check digits and last 4 characters. */
export const updateMaskedIBAN = (data: any) => applyMask(data, maskers.iban);

/** Masks Taxpayer Identification Numbers (XXX-XX-XXXX). */
export const updateMaskedTIN = (data: any) => applyMask(data, maskers.tin);

/** Masks health insurance numbers (one letter followed by 9 digits), keeping the letter. */
export const updateMaskedHealthInsuranceNumber = (data: any) => applyMask(data, maskers.healthInsurance);

/** Masks employee IDs (2 to 4 capital letters followed by 3 to 6 digits), keeping the letters. */
export const updateMaskedEmployeeID = (data: any) => applyMask(data, maskers.employeeId);

/** Masks 10-digit mobile numbers starting with 6-9, keeping the first 4 and last 2 digits. */
export const updateMaskedMobileNumber = (data: any) => applyMask(data, maskers.mobile);

/** Masks email addresses as XXXXXX@XXX.XX. */
export const updateMaskedEmailId = (data: any) => applyMask(data, maskers.email);

/** Masks PAN card numbers, keeping the first and last character. */
export const updateMaskedPanCard = (data: any) => applyMask(data, maskers.pan);

/** Masks dates of birth (DD/MM/YYYY, DD-MM-YYYY, YYYY/MM/DD, YYYY-MM-DD) as XX/XX/XXXX. */
export const updateMaskedDob = (data: any) => applyMask(data, maskers.dob);

/** Masks passport numbers (one letter followed by 7 digits), keeping the first and last 2 characters. */
export const updateMaskedPassportNumber = (data: any) => applyMask(data, maskers.passport);

/** Masks 12-digit Aadhaar numbers, keeping the last 4 digits. */
export const updateMaskedAdharaCardNumber = (data: any) => applyMask(data, maskers.aadhaar);

/** Masks 6-digit PIN codes, keeping the first and last digit. */
export const updateMaskedPinCode = (data: any) => applyMask(data, maskers.pinCode);

/** Masks IPv4 addresses, keeping the first and last octet. */
export const updateMaskedIPAddress = (data: any) => applyMask(data, maskers.ipAddress);

/** Masks the values of URL query parameters. */
export const updateMaskedURL = (data: any) => applyMask(data, maskers.url);

/** Masks the last byte of MAC addresses. */
export const updateMaskedMACAddress = (data: any) => applyMask(data, maskers.macAddress);

/** Alias of updateMaskedMACAddress, matching the name used in the README. */
export const updateMaskedMacAddress = updateMaskedMACAddress;

/** Masks the decimals of latitude,longitude pairs. */
export const updateMaskedGeoCoordinates = (data: any) => applyMask(data, maskers.geoCoordinates);

/**
 * Masks every word of 3 or more characters, keeping its first and last character.
 * Use it on values you know are usernames. getUpdateLogData only applies it to
 * `username`/`login` fields and labels, not to all text.
 */
export const updateMaskedUsername = (data: any) => applyMask(data, maskers.username);

/**
 * Masks custom patterns. For objects the pattern is applied to each value, not to keys.
 * @param pattern - The regular expression to match (use the g flag to replace every match).
 * @param replacement - The replacement string, as for String.prototype.replace.
 */
export const updateMaskedCustom = (data: any, pattern: RegExp, replacement: string) =>
    applyMask(data, (value) => value.replace(pattern, replacement));

/** Masks social media handles (@name) as @******, leaving email addresses alone. */
export const updateMaskedSocialMediaHandle = (data: any) => applyMask(data, maskers.socialMediaHandle);

/** Masks Unix file paths, keeping the parent directory and file extension. */
export const updateMaskedFilePath = (data: any) => applyMask(data, maskers.filePath);

/** Masks the time part of ISO timestamps. */
export const updateMaskedTimestamp = (data: any) => applyMask(data, maskers.timestamp);

/**
 * Masks every kind of sensitive data this package knows about, in a string,
 * an object or an array. Objects keep their keys and shape; only values are
 * masked. Values of `username`/`login` fields are masked as usernames.
 *
 * @returns The masked data, of the same type as the input. Inputs that are
 * neither strings nor objects are returned unchanged.
 */
export const getUpdateLogData = (data: any): any => applyMask(data, maskAll);
