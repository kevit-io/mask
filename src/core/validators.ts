/**
 * Check-digit and range validators used to avoid masking values that only
 * look like an ID. All of them ignore spaces and dashes.
 */

const digitsOf = (value: string): string => value.replace(/[\s-]/g, '');

/** Luhn check used by payment card numbers. */
export const isValidCardNumber = (value: string): boolean => {
    const digits = digitsOf(value);
    if (!/^\d{12,19}$/.test(digits)) {
        return false;
    }
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
        let digit = Number(digits[digits.length - 1 - i]);
        if (i % 2 === 1) {
            digit *= 2;
            if (digit > 9) {
                digit -= 9;
            }
        }
        sum += digit;
    }
    return sum % 10 === 0;
};

const VERHOEFF_D = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
    [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
    [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const VERHOEFF_P = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
    [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
    [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

/** Aadhaar numbers: 12 digits, not starting with 0 or 1, with a Verhoeff check digit. */
export const isValidAadhaar = (value: string): boolean => {
    const digits = digitsOf(value);
    if (!/^[2-9]\d{11}$/.test(digits)) {
        return false;
    }
    let check = 0;
    for (let i = 0; i < digits.length; i++) {
        check = VERHOEFF_D[check][VERHOEFF_P[i % 8][Number(digits[digits.length - 1 - i])]];
    }
    return check === 0;
};

/** IBAN mod-97 check (ISO 13616). */
export const isValidIBAN = (value: string): boolean => {
    const iban = value.replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) {
        return false;
    }
    const rearranged = iban.slice(4) + iban.slice(0, 4);
    let remainder = 0;
    for (const char of rearranged) {
        const code = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55);
        for (const digit of code) {
            remainder = (remainder * 10 + Number(digit)) % 97;
        }
    }
    return remainder === 1;
};

/** IPv4 addresses: four parts, each 0-255. */
export const isValidIPv4 = (value: string): boolean => {
    const parts = value.split('.');
    return parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
};

/** US Social Security Numbers: area not 000, 666 or 900-999; group not 00; serial not 0000. */
export const isValidSSN = (value: string): boolean => {
    const match = /^(\d{3})(\d{2})(\d{4})$/.exec(digitsOf(value));
    if (!match) {
        return false;
    }
    const [, area, group, serial] = match;
    return area !== '000' && area !== '666' && area[0] !== '9' && group !== '00' && serial !== '0000';
};

/** IPv6 addresses, full or compressed with ::, optionally ending in an IPv4 address. */
export const isValidIPv6 = (value: string): boolean => {
    if (!/^[0-9A-Fa-f:.]+$/.test(value) || value.indexOf(':::') !== -1) {
        return false;
    }
    const halves = value.split('::');
    if (halves.length > 2) {
        return false;
    }
    const groups = (part: string) => (part === '' ? [] : part.split(':'));
    const head = groups(halves[0]);
    const tail = halves.length === 2 ? groups(halves[1]) : [];
    const all = head.concat(tail);
    let count = all.length;
    const last = all[all.length - 1];
    if (last !== undefined && last.indexOf('.') !== -1) {
        if (!isValidIPv4(last)) {
            return false;
        }
        all.pop();
        count += 1;
    }
    if (!all.every((group) => /^[0-9A-Fa-f]{1,4}$/.test(group))) {
        return false;
    }
    return halves.length === 2 ? count < 8 : count === 8;
};

/** UK NHS numbers: 10 digits with a modulus 11 check digit. */
export const isValidNhsNumber = (value: string): boolean => {
    const digits = digitsOf(value);
    if (!/^\d{10}$/.test(digits)) {
        return false;
    }
    let sum = 0;
    for (let i = 0; i < 9; i++) {
        sum += Number(digits[i]) * (10 - i);
    }
    const check = 11 - (sum % 11);
    return check !== 10 && (check === 11 ? 0 : check) === Number(digits[9]);
};

/** Spanish DNI (8 digits) and NIE (X, Y or Z and 7 digits) with their check letter. */
export const isValidSpanishId = (value: string): boolean => {
    const id = digitsOf(value).toUpperCase();
    if (!/^(\d{8}|[XYZ]\d{7})[A-Z]$/.test(id)) {
        return false;
    }
    const number = Number(id.slice(0, 8).replace('X', '0').replace('Y', '1').replace('Z', '2'));
    return 'TRWAGMYFPDXBNJZSQVHLCKE'[number % 23] === id[8];
};

const CF_ODD = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];

/** Italian codice fiscale: 16 characters with a check letter (letters standing in for digits allowed). */
export const isValidItalianFiscalCode = (value: string): boolean => {
    const code = value.toUpperCase();
    if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-EHLMPR-T][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(code)) {
        return false;
    }
    let sum = 0;
    for (let i = 0; i < 15; i++) {
        const char = code.charCodeAt(i);
        // Digits count as the letter in the same place (0 = A, 1 = B, ...).
        const index = char <= 57 ? char - 48 : char - 65;
        sum += i % 2 === 0 ? CF_ODD[index] : index;
    }
    return String.fromCharCode(65 + (sum % 26)) === code[15];
};

/** French NIR (social security number): 13 digits and a 2-digit key; Corsica's 2A and 2B are allowed. */
export const isValidFrenchNir = (value: string): boolean => {
    const nir = digitsOf(value).toUpperCase();
    if (!/^[12]\d{4}(\d{2}|2A|2B)\d{6}\d{2}$/.test(nir)) {
        return false;
    }
    const body = nir.slice(0, 13).replace('2A', '19').replace('2B', '18');
    let rest = 0;
    for (const digit of body) {
        rest = (rest * 10 + Number(digit)) % 97;
    }
    return 97 - rest === Number(nir.slice(13));
};

/** Dutch BSN: 9 digits that pass the "11 test". */
export const isValidDutchBsn = (value: string): boolean => {
    const digits = digitsOf(value);
    if (!/^\d{9}$/.test(digits)) {
        return false;
    }
    let sum = -Number(digits[8]);
    for (let i = 0; i < 8; i++) {
        sum += Number(digits[i]) * (9 - i);
    }
    return sum > 0 && sum % 11 === 0;
};

const PESEL_WEIGHTS = [1, 3, 7, 9, 1, 3, 7, 9, 1, 3];

/** Polish PESEL: 11 digits with a weighted check digit. */
export const isValidPesel = (value: string): boolean => {
    const digits = digitsOf(value);
    if (!/^\d{11}$/.test(digits)) {
        return false;
    }
    let sum = 0;
    for (let i = 0; i < 10; i++) {
        sum += Number(digits[i]) * PESEL_WEIGHTS[i];
    }
    return (10 - (sum % 10)) % 10 === Number(digits[10]);
};
