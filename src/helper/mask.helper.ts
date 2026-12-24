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
 *
 * These functions mask every value that matches a format, without checksum
 * validation. For field-name masking, validation and options, use createMasker.
 */
import { DETECTOR_BY_NAME as D, DetectorName } from '../core/detectors';
import {
    countDigits,
    DEFAULT_REDACTION,
    DEFAULT_SENSITIVE_KEYS,
    keyMatcher,
    redactLabelledSecrets,
    RunContext,
    runDetector,
    runLabelled,
    walk,
} from '../core/engine';

const LEGACY: RunContext = { maskChar: 'X', validate: false };

/** Applies one detector to a string, or to every value of an object or array. */
const maskWith = (name: DetectorName) => (data: any) =>
    walk(data, { maskString: (value) => runDetector(D[name], value, LEGACY) });

/** Order used by getUpdateLogData. More specific patterns run before broader ones. */
const DEFAULT_PIPELINE: DetectorName[] = [
    'privateKey',
    'urlCredentials',
    'apiKey',
    'aadhaar',
    'mobile',
    'email',
    'pan',
    'dob',
    'pinCode',
    'passport',
    'ipAddress',
    'ipv6',
    'ssn',
    'creditCard',
    'driversLicense',
    'bankAccount',
    'iban',
    'tin',
    'healthInsurance',
    'employeeId',
    'url',
    'macAddress',
    'geoCoordinates',
    'username',
    'socialMediaHandle',
    'filePath',
    'timestamp',
];

const isSensitiveKey = keyMatcher(DEFAULT_SENSITIVE_KEYS);

const maskAll = (value: string, key: string | undefined): string => {
    const redacted = redactLabelledSecrets(value, isSensitiveKey, DEFAULT_REDACTION);
    const digits = countDigits(redacted);
    return DEFAULT_PIPELINE.reduce((text, name) => {
        if (name !== 'username') {
            return runDetector(D[name], text, LEGACY, digits);
        }
        // Usernames have no format of their own: only mask username/login fields and labels.
        const labelled = runLabelled(D.username, text, LEGACY, digits);
        return key && D.username.context!.key.test(key) ? runDetector(D.username, labelled, LEGACY, digits) : labelled;
    }, redacted);
};

/** Masks Social Security Numbers (XXX-XX-XXXX). */
export const updateMaskedSSN = maskWith('ssn');

/** Masks credit card numbers, keeping the first and last 4 digits. */
export const updateMaskedCreditCard = maskWith('creditCard');

/** Masks driver's licence numbers (one letter followed by 7 digits), keeping the letter. */
export const updateMaskedDriversLicense = maskWith('driversLicense');

/** Masks bank account numbers (9 to 18 digits), keeping the first 3 and last 4 digits. */
export const updateMaskedBankAccount = maskWith('bankAccount');

/** Masks IBANs, keeping the country code, check digits and last 4 characters. */
export const updateMaskedIBAN = maskWith('iban');

/** Masks Taxpayer Identification Numbers (XXX-XX-XXXX). */
export const updateMaskedTIN = maskWith('tin');

/** Masks health insurance numbers (one letter followed by 9 digits), keeping the letter. */
export const updateMaskedHealthInsuranceNumber = maskWith('healthInsurance');

/** Masks employee IDs (2 to 4 capital letters followed by 3 to 6 digits), keeping the letters. */
export const updateMaskedEmployeeID = maskWith('employeeId');

/** Masks 10-digit mobile numbers starting with 6-9, keeping the first 4 and last 2 digits. */
export const updateMaskedMobileNumber = maskWith('mobile');

/** Masks email addresses as XXXXXX@XXX.XX. */
export const updateMaskedEmailId = maskWith('email');

/** Masks PAN card numbers, keeping the first and last character. */
export const updateMaskedPanCard = maskWith('pan');

/** Masks dates of birth (DD/MM/YYYY, DD-MM-YYYY, YYYY/MM/DD, YYYY-MM-DD) as XX/XX/XXXX. */
export const updateMaskedDob = maskWith('dob');

/** Masks passport numbers (one letter followed by 7 digits), keeping the first and last 2 characters. */
export const updateMaskedPassportNumber = maskWith('passport');

/** Masks 12-digit Aadhaar numbers, keeping the last 4 digits. */
export const updateMaskedAdharaCardNumber = maskWith('aadhaar');

/** Masks 6-digit PIN codes, keeping the first and last digit. */
export const updateMaskedPinCode = maskWith('pinCode');

/** Masks IPv4 addresses, keeping the first and last octet. */
export const updateMaskedIPAddress = maskWith('ipAddress');

/** Masks the values of URL query parameters. */
export const updateMaskedURL = maskWith('url');

/** Masks the last byte of MAC addresses. */
export const updateMaskedMACAddress = maskWith('macAddress');

/** Alias of updateMaskedMACAddress, matching the name used in the README. */
export const updateMaskedMacAddress = updateMaskedMACAddress;

/** Masks the decimals of latitude,longitude pairs. */
export const updateMaskedGeoCoordinates = maskWith('geoCoordinates');

/**
 * Masks every word of 3 or more characters, keeping its first and last character.
 * Use it on values you know are usernames. getUpdateLogData only applies it to
 * `username`/`login` fields and labels, not to all text.
 */
export const updateMaskedUsername = maskWith('username');

/**
 * Masks custom patterns. For objects the pattern is applied to each value, not to keys.
 * @param pattern - The regular expression to match (use the g flag to replace every match).
 * @param replacement - The replacement string, as for String.prototype.replace.
 */
export const updateMaskedCustom = (data: any, pattern: RegExp, replacement: string) =>
    walk(data, { maskString: (value) => value.replace(pattern, replacement) });

/** Masks social media handles (@name) as @******, leaving email addresses alone. */
export const updateMaskedSocialMediaHandle = maskWith('socialMediaHandle');

/** Masks Unix file paths, keeping the parent directory and file extension. */
export const updateMaskedFilePath = maskWith('filePath');

/** Masks the time part of ISO timestamps. */
export const updateMaskedTimestamp = maskWith('timestamp');

/**
 * Masks every kind of sensitive data this package knows about, in a string,
 * an object or an array. Objects keep their keys and shape; only values are
 * masked. Values of `username`/`login` fields are masked as usernames, and
 * values of fields such as `password`, `token`, `apiKey` or `otp` are replaced
 * with `********` (see DEFAULT_SENSITIVE_KEYS).
 *
 * @returns The masked data, of the same type as the input. Inputs that are
 * neither strings nor objects are returned unchanged.
 */
export const getUpdateLogData = (data: any): any =>
    walk(data, { maskString: maskAll, isSensitiveKey, redact: () => DEFAULT_REDACTION });
