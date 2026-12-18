import { describe, expect, it } from 'vitest';
import {
    createMasker,
    DEFAULT_SENSITIVE_KEYS,
    getUpdateLogData,
    isValidAadhaar,
    isValidCardNumber,
    isValidIBAN,
    isValidIPv4,
    isValidSSN,
} from '../src';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const VALID_AADHAAR = '234123412346';
const VALID_CARD = '4111 1111 1111 1111';

describe('validators', () => {
    it('checks card numbers with Luhn', () => {
        expect(isValidCardNumber('4111111111111111')).toBe(true);
        expect(isValidCardNumber('4111-1111-1111-1111')).toBe(true);
        expect(isValidCardNumber('1234-5678-9012-3456')).toBe(false);
    });

    it('checks Aadhaar numbers with Verhoeff', () => {
        expect(isValidAadhaar(VALID_AADHAAR)).toBe(true);
        expect(isValidAadhaar('234123412345')).toBe(false);
        expect(isValidAadhaar('123456789012')).toBe(false); // cannot start with 0 or 1
    });

    it('checks IBANs with mod-97', () => {
        expect(isValidIBAN('GB82WEST12345698765432')).toBe(true);
        expect(isValidIBAN('GB00WEST12345698765432')).toBe(false);
    });

    it('checks IPv4 ranges and SSN rules', () => {
        expect(isValidIPv4('192.168.1.1')).toBe(true);
        expect(isValidIPv4('999.1.1.1')).toBe(false);
        expect(isValidSSN('123-45-6789')).toBe(true);
        expect(isValidSSN('000-45-6789')).toBe(false);
        expect(isValidSSN('666-45-6789')).toBe(false);
        expect(isValidSSN('123-00-6789')).toBe(false);
    });
});

describe('createMasker: sensitive keys', () => {
    const mask = createMasker();

    it('hides passwords, tokens, API keys and similar fields whatever their value', () => {
        expect(
            mask({
                password: 'hunter2',
                user_password: 'x',
                accessToken: JWT,
                apiKey: 'sk_live_51HxYz',
                authorization: 'Bearer abc.def.ghi',
                otp: 123456,
                cvv: '123',
                ok: true,
                missing: null,
            }),
        ).toEqual({
            password: '********',
            user_password: '********',
            accessToken: '********',
            apiKey: '********',
            authorization: '********',
            otp: '********',
            cvv: '********',
            ok: true,
            missing: null,
        });
    });

    it('hides every value nested under a sensitive key, keeping the shape', () => {
        expect(mask({ credentials: { user: 'admin', pin: 1234, list: ['a'] } })).toEqual({
            credentials: { user: '********', pin: '********', list: ['********'] },
        });
    });

    it('does not hide fields that only look similar', () => {
        expect(mask({ passport: 'not a passport number', compass: 'north', keyboard: 'qwerty' })).toEqual({
            passport: 'not a passport number',
            compass: 'north',
            keyboard: 'qwerty',
        });
    });

    it('adds custom keys (strings ignore case, - and _) and can drop the defaults', () => {
        const custom = createMasker({ keys: ['customer_note', /^x-/i], redactWith: '[hidden]' });
        expect(custom({ customerNote: 'call me', 'X-Request-Id': 'abc', password: 'p' })).toEqual({
            customerNote: '[hidden]',
            'X-Request-Id': '[hidden]',
            password: '[hidden]',
        });
        expect(createMasker({ defaultKeys: false })({ password: 'p' })).toEqual({ password: 'p' });
    });

    it('exports the default key list', () => {
        expect(DEFAULT_SENSITIVE_KEYS.length).toBeGreaterThan(5);
    });
});

describe('createMasker: fewer false positives', () => {
    const mask = createMasker();

    it('leaves ordinary numbers and dates alone', () => {
        const input = { orderId: '784512', createdAt: 1734530000000, price: 999999, createdOn: '2024-01-01', ref: 'AB12345' };
        expect(mask(input)).toEqual(input);
    });

    it('uses field names to pick the right format', () => {
        expect(
            mask({
                driversLicense: 'A1234567',
                passportNo: 'A2190457',
                bankAccount: '1234567890123456',
                pincode: 360001,
                dob: '01/01/1990',
                employeeId: 'EMP12345',
                taxId: '987-65-4321',
                healthInsuranceNumber: 'H123456789',
                username: 'johndoe',
            }),
        ).toEqual({
            driversLicense: 'AXXXXXXX',
            passportNo: 'A2XXXX57',
            bankAccount: '123XXXXXXXXX3456',
            pincode: '3XXXX1',
            dob: 'XX/XX/XXXX',
            employeeId: 'EMPXXXXX',
            taxId: 'XXX-XX-XXXX',
            healthInsuranceNumber: 'HXXXXXXXXX',
            username: 'j*******e',
        });
    });

    it('uses labels to pick the right format in free text', () => {
        expect(mask('pincode: 360001, order 784512, DOB=01/01/1990, Username: johndoe, "account_no":"12345678901"')).toBe(
            'pincode: 3XXXX1, order 784512, DOB=XX/XX/XXXX, Username: j*******e, "account_no":"123XXXX8901"',
        );
    });

    it('only masks values that pass their checksum', () => {
        expect(
            mask({
                card: VALID_CARD,
                notACard: '1234 5678 9012 3456',
                aadhaar: VALID_AADHAAR,
                notAadhaar: '123456789012',
                iban: 'GB82WEST12345698765432',
                notIban: 'GB00WEST12345698765432',
                ip: '10.1.2.3',
                notIp: '999.1.1.1',
            }),
        ).toEqual({
            card: '4111 XXXX XXXX 1111',
            notACard: '1234 5678 9012 3456',
            aadhaar: 'XXXXXXXX2346',
            notAadhaar: '123456789012',
            iban: 'GB82XXXXXXXXXXXXXX5432',
            notIban: 'GB00WEST12345698765432',
            ip: '10.***.***.3',
            notIp: '999.1.1.1',
        });
    });

    it('masks lookalikes too when validation is off', () => {
        expect(createMasker({ validate: false })({ notACard: '1234 5678 9012 3456' })).toEqual({ notACard: '1234 XXXX XXXX 3456' });
    });
});

describe('createMasker: new detectors', () => {
    const mask = createMasker();

    it('masks bearer tokens and JWTs in text', () => {
        expect(mask(`Authorization: Bearer ${JWT}`)).toBe('Authorization: Bearer XXXXXXXX');
        expect(mask(`token in body ${JWT} end`)).toBe('token in body XXXXX.XXXXX.XXXXX end');
    });

    it('masks UPI IDs without touching email addresses', () => {
        expect(mask('pay john.doe@okaxis or mail abc@xyc.com')).toBe('pay jXXXXXXX@okaxis or mail XXXXXX@XXX.XX');
    });

    it('masks GSTINs', () => {
        expect(mask('GSTIN 27AAPFU0939F1ZV')).toBe('GSTIN 27XXXXXXXXXX1ZV');
    });
});

describe('createMasker: options', () => {
    it('uses maskChar for X-style masks', () => {
        expect(createMasker({ maskChar: '*' })({ email: 'abc@xyc.com', mobile: '9833316908' })).toEqual({
            email: '******@***.**',
            mobile: '9833****08',
        });
    });

    it('rejects an invalid maskChar or detector name', () => {
        expect(() => createMasker({ maskChar: '**' })).toThrow(/single character/);
        expect(() => createMasker({ detectors: ['nope' as any] })).toThrow(/unknown detector "nope"/);
    });

    it('selects detectors by country group or name', () => {
        const indian = createMasker({ detectors: ['IN'] });
        expect(indian('9833316908 abc@xyc.com 123-45-6789')).toBe('9833XXXX08 abc@xyc.com 123-45-6789');
        const emailOnly = createMasker({ detectors: ['email'] });
        expect(emailOnly('9833316908 abc@xyc.com')).toBe('9833316908 XXXXXX@XXX.XX');
    });

    it('runs opt-in detectors only when named', () => {
        const path = '/home/user/documents/file.txt at 2025-05-09T14:30:00Z';
        expect(createMasker()(path)).toBe(path);
        expect(createMasker({ detectors: ['filePath', 'timestamp'] })(path)).toBe('/***/documents/***.txt at 2025-05-09T**:**:**Z');
        expect(createMasker({ detectors: ['all'] })(path)).toBe('/***/documents/***.txt at 2025-05-09T**:**:**Z');
    });

    it('runs custom rules after the built-in detectors', () => {
        const mask = createMasker({
            custom: [
                { name: 'orderId', pattern: /ORD-(\d+)/, replace: 'ORD-***' },
                { name: 'ticket', pattern: /TCK-\d+/g, replace: (match) => match.slice(0, 4) + '###' },
            ],
        });
        expect(mask('ORD-123 and ORD-456, TCK-99')).toBe('ORD-*** and ORD-***, TCK-###');
    });

    it('never mutates its input and keeps non-object inputs as they are', () => {
        const mask = createMasker();
        const input = { email: 'abc@xyc.com', password: 'p' };
        mask(input);
        expect(input).toEqual({ email: 'abc@xyc.com', password: 'p' });
        expect(mask(null)).toBeNull();
        expect(mask(42)).toBe(42);
    });
});

describe('createMasker: withReport', () => {
    it('lists what was masked and where', () => {
        const { result, findings } = createMasker().withReport({
            user: { email: 'abc@xyc.com', phones: ['9833316908', 'none'] },
            password: 'hunter2',
            note: 'mail abc@xyc.com or abc@xyc.org',
        });
        expect(result).toEqual({
            user: { email: 'XXXXXX@XXX.XX', phones: ['9833XXXX08', 'none'] },
            password: '********',
            note: 'mail XXXXXX@XXX.XX or XXXXXX@XXX.XX',
        });
        expect(findings).toEqual([
            { type: 'email', path: 'user.email', count: 1 },
            { type: 'mobile', path: 'user.phones[0]', count: 1 },
            { type: 'key', path: 'password', count: 1 },
            { type: 'email', path: 'note', count: 2 },
        ]);
    });

    it('reports custom rules and plain strings', () => {
        const mask = createMasker({ custom: [{ name: 'orderId', pattern: /ORD-\d+/g, replace: 'ORD-***' }] });
        expect(mask.withReport('ORD-1 abc@xyc.com').findings).toEqual([
            { type: 'email', path: '', count: 1 },
            { type: 'orderId', path: '', count: 1 },
        ]);
    });
});

describe('getUpdateLogData: sensitive keys', () => {
    it('now hides password, token and similar fields', () => {
        expect(getUpdateLogData({ password: 'hunter2', nested: { apiKey: 'k' }, email: 'abc@xyc.com' })).toEqual({
            password: '********',
            nested: { apiKey: '********' },
            email: 'XXXXXX@XXX.XX',
        });
    });
});

describe('README examples', () => {
    it('quick start output matches the README', () => {
        expect(
            createMasker()({
                user: { email: 'abc@xyc.com', mobile: '9833316908', aadhaar: '234123412346' },
                password: 'hunter2',
                authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.sig',
                card: '4111 1111 1111 1111',
                orderId: '784512',
                createdAt: 1734530000000,
            }),
        ).toEqual({
            user: { email: 'XXXXXX@XXX.XX', mobile: '9833XXXX08', aadhaar: 'XXXXXXXX2346' },
            password: '********',
            authorization: '********',
            card: '4111 XXXX XXXX 1111',
            orderId: '784512',
            createdAt: 1734530000000,
        });
    });

    it('withReport output matches the README', () => {
        expect(
            createMasker().withReport({ user: { email: 'abc@xyc.com', phones: ['9833316908'] }, password: 'hunter2' }).findings,
        ).toEqual([
            { type: 'email', path: 'user.email', count: 1 },
            { type: 'mobile', path: 'user.phones[0]', count: 1 },
            { type: 'key', path: 'password', count: 1 },
        ]);
    });

    it('masks Express-style headers', () => {
        expect(createMasker()({ authorization: 'Bearer abc', cookie: 'sid=1', 'user-agent': 'curl/8' })).toEqual({
            authorization: '********',
            cookie: '********',
            'user-agent': 'curl/8',
        });
    });
});
