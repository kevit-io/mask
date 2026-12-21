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
        expect(mask(`Authorization: Bearer ${JWT}`)).toBe('Authorization: Bearer ********');
        expect(mask(`header Bearer ${JWT}`)).toBe('header Bearer XXXXXXXX');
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

describe('sensitive keys: header names', () => {
    it('hides header-style keys written with hyphens', () => {
        expect(
            createMasker()({
                'x-api-key': 'k1',
                'api-key': 'k2',
                'set-cookie': 'a=1',
                'session-id': 's',
                'proxy-authorization': 'Basic abc',
                'x-auth-token': 't',
                'user-agent': 'curl/8',
            }),
        ).toEqual({
            'x-api-key': '********',
            'api-key': '********',
            'set-cookie': '********',
            'session-id': '********',
            'proxy-authorization': '********',
            'x-auth-token': '********',
            'user-agent': 'curl/8',
        });
        expect(getUpdateLogData({ 'x-api-key': 'k1', 'Set-Cookie': 'a=1' })).toEqual({
            'x-api-key': '********',
            'Set-Cookie': '********',
        });
    });

    it('hides token fields but not token counts', () => {
        expect(
            createMasker()({ accessToken: 'a', refresh_token: 'r', csrfToken: 'c', max_tokens: 500, token_count: 3, tokens_used: 9 }),
        ).toEqual({ accessToken: '********', refresh_token: '********', csrfToken: '********', max_tokens: 500, token_count: 3, tokens_used: 9 });
    });

    it('tests custom regexes against the key with and without - and _', () => {
        expect(createMasker({ keys: [/^tracking_?id$/i] })({ 'tracking-id': 'x', trackingId: 'y' })).toEqual({
            'tracking-id': '********',
            trackingId: '********',
        });
    });
});

describe('secrets inside text', () => {
    const mask = createMasker();

    it('hides values after sensitive labels in log lines', () => {
        expect(mask('login failed for x password=hunter2 retry=1')).toBe('login failed for x password=******** retry=1');
        expect(mask('apiKey: sk_live_51HxYz, otp=123456')).toBe('apiKey: ********, otp=********');
        expect(mask('Authorization: Basic dXNlcjpwYXNz')).toBe('Authorization: Basic ********');
    });

    it('hides values in stringified JSON and keeps it valid', () => {
        const json = JSON.stringify({ user: 'x', password: 'hunter2', token: 'abc', pin: 1234, meta: { ok: true } });
        const masked = mask(json);
        expect(JSON.parse(masked)).toEqual({ user: 'x', password: '********', token: '********', pin: '********', meta: { ok: true } });
        expect(getUpdateLogData({ body: '{"apiKey":"k","n":1}' })).toEqual({ body: '{"apiKey":"********","n":1}' });
    });

    it('leaves URL query parameters to the url detector and other labels alone', () => {
        expect(mask('GET /page?token=abc123&a=1')).toBe('GET /page?token=***&a=***');
        expect(mask('pincode: 360001, max_tokens=500, status: ok')).toBe('pincode: 3XXXX1, max_tokens=500, status: ok');
    });

    it('reports secrets found in text', () => {
        expect(mask.withReport({ log: 'password=hunter2' }).findings).toEqual([{ type: 'key', path: 'log', count: 1 }]);
    });

    it('stays fast on long input', () => {
        const long = 'password=x '.repeat(5000) + 'a'.repeat(50_000);
        const start = Date.now();
        mask(long);
        expect(Date.now() - start).toBeLessThan(500);
    });
});

describe('mobile numbers with a country or trunk prefix', () => {
    it('masks +91, 91 and 0 prefixed numbers', () => {
        expect(createMasker()('+919833316908 | 919833316908 | 09833316908 | +91 9833316908 | +91-9833316908')).toBe(
            '+919833XXXX08 | 919833XXXX08 | 09833XXXX08 | +91 9833XXXX08 | +91-9833XXXX08',
        );
        expect(createMasker({ detectors: ['IN'] })({ phone: 919833316908 })).toEqual({ phone: '919833XXXX08' });
    });

    it('still masks valid Aadhaar numbers as Aadhaar', () => {
        expect(createMasker()(VALID_AADHAAR)).toBe('XXXXXXXX2346');
    });
});

describe('detection accuracy', () => {
    const mask = createMasker();

    it('does not mask 10-digit numbers inside codes as mobile numbers', () => {
        expect(mask('invoice INV-9876543210, ORDER_9876543210, SKU9876543210')).toBe(
            'invoice INV-9876543210, ORDER_9876543210, SKU9876543210',
        );
        expect(mask('call 9833316908 or +91-9833316908')).toBe('call 9833XXXX08 or +91-9833XXXX08');
    });

    it('masks international phone numbers, keeping the country code and last 2 digits', () => {
        expect(mask('UK +44 20 7946 0958, US +1 (415) 555-2671, DE +49 30 901820')).toBe(
            'UK +44 XX XXXX XX58, US +1 (XXX) XXX-XX71, DE +49 XX XXXX20',
        );
        expect(mask('version 1.2.3, temp +20 C, +12345')).toBe('version 1.2.3, temp +20 C, +12345');
    });

    it('masks IFSC codes, keeping the bank code', () => {
        expect(mask('IFSC SBIN0001234 and HDFC0ABCD12')).toBe('IFSC SBIN0XXXXXX and HDFC0XXXXXX');
    });

    it('masks Indian driving licence numbers, keeping the state and RTO code', () => {
        expect(mask('DL MH12 20110012345, MH-12-2011-0012345, DL0420110149646')).toBe(
            'DL MH12 XXXXXXXX345, MH-12-XXXX-XXXX345, DL04XXXXXXXX646',
        );
    });

    it('masks voter IDs only on matching fields and labels', () => {
        expect(mask({ voterId: 'ABC1234567', epic_no: 'XYZ7654321', code: 'INV1234567' })).toEqual({
            voterId: 'AXXXXXX567',
            epic_no: 'XXXXXXX321',
            code: 'INV1234567',
        });
        expect(mask('voter_id: ABC1234567, ref ABC1234567')).toBe('voter_id: AXXXXXX567, ref ABC1234567');
    });

    it('puts the new detectors in the right groups', () => {
        const indian = createMasker({ detectors: ['IN'] });
        expect(indian('SBIN0001234 +44 20 7946 0958')).toBe('SBIN0XXXXXX +44 20 7946 0958');
        const common = createMasker({ detectors: ['common'] });
        expect(common('SBIN0001234 +44 20 7946 0958')).toBe('SBIN0001234 +44 XX XXXX XX58');
    });

    it('reports the new detectors', () => {
        expect(mask.withReport('+44 20 7946 0958 SBIN0001234').findings).toEqual([
            { type: 'phone', path: '', count: 1 },
            { type: 'ifsc', path: '', count: 1 },
        ]);
    });
});

describe('custom rules with look-arounds', () => {
    it('masks and reports a match that relies on a look-behind', () => {
        const mask = createMasker({ custom: [{ name: 'acct', pattern: /(?<=ACCT-)\d+/g, replace: '****' }] });
        expect(mask.withReport('ACCT-12345')).toEqual({ result: 'ACCT-****', findings: [{ type: 'acct', path: '', count: 1 }] });
    });

    it('expands $ patterns in string replacements', () => {
        const mask = createMasker({
            custom: [{ name: 'ref', pattern: /(?<prefix>REF)-(\d{2})\d+/g, replace: '$<prefix>-$2*** ($$)' }],
        });
        expect(mask('REF-1234567')).toBe('REF-12*** ($)');
    });

    it('does not report a rule whose replacement changes nothing', () => {
        const mask = createMasker({ custom: [{ name: 'same', pattern: /abc/g, replace: '$&' }] });
        expect(mask.withReport('abc').findings).toEqual([]);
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
