import { describe, expect, it } from 'vitest';
import * as mask from '../src';

describe('exports', () => {
    it('exports every masker from the package entry point', () => {
        const expected = [
            'getUpdateLogData',
            'updateMaskedAdharaCardNumber',
            'updateMaskedBankAccount',
            'updateMaskedCreditCard',
            'updateMaskedCustom',
            'updateMaskedDob',
            'updateMaskedDriversLicense',
            'updateMaskedEmailId',
            'updateMaskedEmployeeID',
            'updateMaskedFilePath',
            'updateMaskedGeoCoordinates',
            'updateMaskedHealthInsuranceNumber',
            'updateMaskedIBAN',
            'updateMaskedIPAddress',
            'updateMaskedMACAddress',
            'updateMaskedMacAddress',
            'updateMaskedMobileNumber',
            'updateMaskedPanCard',
            'updateMaskedPassportNumber',
            'updateMaskedPinCode',
            'updateMaskedSSN',
            'updateMaskedSocialMediaHandle',
            'updateMaskedTIN',
            'updateMaskedTimestamp',
            'updateMaskedURL',
            'updateMaskedUsername',
        ];
        for (const name of expected) {
            expect(typeof (mask as Record<string, unknown>)[name], name).toBe('function');
        }
    });
});

describe('individual maskers', () => {
    const cases: [string, (data: any) => any, string, string][] = [
        ['Aadhaar', mask.updateMaskedAdharaCardNumber, '123456789012', 'XXXXXXXX9012'],
        ['mobile', mask.updateMaskedMobileNumber, '9833316908', '9833XXXX08'],
        ['email', mask.updateMaskedEmailId, 'abc@xyc.com', 'XXXXXX@XXX.XX'],
        ['PAN', mask.updateMaskedPanCard, 'ABBPG6789L', 'AXXXXXXXXL'],
        ['PAN (lowercase)', mask.updateMaskedPanCard, 'abbpg6789l', 'aXXXXXXXXl'],
        ['DOB DD/MM/YYYY', mask.updateMaskedDob, '01/01/1990', 'XX/XX/XXXX'],
        ['DOB YYYY-MM-DD', mask.updateMaskedDob, '1990-12-31', 'XX/XX/XXXX'],
        ['PIN code', mask.updateMaskedPinCode, '360001', '3XXXX1'],
        ['passport', mask.updateMaskedPassportNumber, 'A2190457', 'A2XXXX57'],
        ['SSN', mask.updateMaskedSSN, '123-45-6789', 'XXX-XX-XXXX'],
        ['credit card (dashes)', mask.updateMaskedCreditCard, '1234-5678-9876-5432', '1234-XXXX-XXXX-5432'],
        ['credit card (spaces)', mask.updateMaskedCreditCard, '1234 5678 9876 5432', '1234 XXXX XXXX 5432'],
        ['credit card (plain)', mask.updateMaskedCreditCard, '1234567898765432', '1234XXXXXXXX5432'],
        ["driver's licence", mask.updateMaskedDriversLicense, 'A1234567', 'AXXXXXXX'],
        ['bank account', mask.updateMaskedBankAccount, '1234567890123456', '123XXXXXXXXX3456'],
        ['IBAN', mask.updateMaskedIBAN, 'GB82WEST12345698765432', 'GB82XXXXXXXXXXXXXX5432'],
        ['TIN', mask.updateMaskedTIN, '987-65-4321', 'XXX-XX-XXXX'],
        ['health insurance', mask.updateMaskedHealthInsuranceNumber, 'H123456789', 'HXXXXXXXXX'],
        ['employee ID', mask.updateMaskedEmployeeID, 'EMP12345', 'EMPXXXXX'],
        ['IP address', mask.updateMaskedIPAddress, '192.168.1.1', '192.***.***.1'],
        ['URL', mask.updateMaskedURL, 'https://example.com?token=abc123&page=2', 'https://example.com?token=***&page=***'],
        ['MAC address', mask.updateMaskedMACAddress, '00:1A:2B:3C:4D:5E', '00:1A:2B:3C:4D:XX'],
        ['MAC address (alias)', mask.updateMaskedMacAddress, '00-1a-2b-3c-4d-5e', '00-1a-2b-3c-4d-XX'],
        ['geo coordinates', mask.updateMaskedGeoCoordinates, '37.7749,-122.4194', '37.****,-122.****'],
        ['username', mask.updateMaskedUsername, 'johndoe', 'j*******e'],
        ['social media handle', mask.updateMaskedSocialMediaHandle, '@johndoe', '@******'],
        ['file path', mask.updateMaskedFilePath, '/home/user/documents/file.txt', '/***/documents/***.txt'],
        ['timestamp', mask.updateMaskedTimestamp, '2025-05-09T14:30:00Z', '2025-05-09T**:**:**Z'],
    ];

    it.each(cases)('%s', (_name, fn, input, output) => {
        expect(fn(input)).toBe(output);
        expect(fn({ value: input })).toEqual({ value: output });
    });

    it('keeps the length of values masked with X', () => {
        for (const [, fn, input, output] of cases) {
            if (output.includes('X') && !output.includes('XXXXXX@') && output !== 'XX/XX/XXXX') {
                expect(output.length, input).toBe(input.length);
            }
        }
    });

    it('does not match part of a longer number or word', () => {
        expect(mask.updateMaskedAdharaCardNumber('1234567890123')).toBe('1234567890123');
        expect(mask.updateMaskedMobileNumber('98333169081')).toBe('98333169081');
        expect(mask.updateMaskedPinCode('3600012')).toBe('3600012');
        expect(mask.updateMaskedBankAccount('H123456789')).toBe('H123456789');
        expect(mask.updateMaskedSSN('1123-45-67890')).toBe('1123-45-67890');
    });

    it('does not mask the date of an ISO timestamp as a date of birth', () => {
        expect(mask.updateMaskedDob('2025-05-09T14:30:00Z')).toBe('2025-05-09T14:30:00Z');
    });

    it('does not mask an email address as a social media handle', () => {
        expect(mask.updateMaskedSocialMediaHandle('mail abc@xyc.com or ping @abc')).toBe('mail abc@xyc.com or ping @******');
    });

    it('ignores decimal pairs that are not valid coordinates', () => {
        expect(mask.updateMaskedGeoCoordinates('1.5, 2.5')).toBe('1.****, 2.****');
        expect(mask.updateMaskedGeoCoordinates('500.12,600.34')).toBe('500.12,600.34');
    });

    it('leaves URLs and dates alone when masking file paths', () => {
        expect(mask.updateMaskedFilePath('https://example.com/a/b.txt')).toBe('https://example.com/a/b.txt');
        expect(mask.updateMaskedFilePath('XX/XX/XXXX')).toBe('XX/XX/XXXX');
    });

    it('applies custom patterns to values, not keys', () => {
        expect(mask.updateMaskedCustom({ order: 'ORD-123' }, /\d+/g, '***')).toEqual({ order: 'ORD-***' });
        expect(mask.updateMaskedCustom('ORD-123', /\d+/g, '***')).toBe('ORD-***');
    });
});

describe('getUpdateLogData', () => {
    const data = {
        name: 'John Doe',
        email: 'abc@xyc.com',
        mobile: '9833316908',
        aadhar: '123456789012',
        dob: '01/01/1990',
        pancard: 'ABBPG6789L',
        passportNumber: 'A2190457',
        pincode: '360001',
        ssn: '123-45-6789',
        creditCard: '1234-5678-9876-5432',
        driversLicense: 'A1234567',
        bankAccount: '1234567890123456',
        iban: 'GB82WEST12345698765432',
        tin: '987-65-4321',
        healthInsuranceNumber: 'H123456789',
        employeeId: 'EMP12345',
        ipAddress: '192.168.1.1',
        url: 'https://example.com?token=abc123',
        macAddress: '00:1A:2B:3C:4D:5E',
        geoCoordinates: '37.7749,-122.4194',
        username: 'johndoe',
        socialMediaHandle: '@johndoe',
        filePath: '/home/user/documents/file.txt',
        timestamp: '2025-05-09T14:30:00Z',
    };

    it('masks the README object example', () => {
        expect(mask.getUpdateLogData(data)).toEqual({
            name: 'John Doe',
            email: 'XXXXXX@XXX.XX',
            mobile: '9833XXXX08',
            aadhar: 'XXXXXXXX9012',
            dob: 'XX/XX/XXXX',
            pancard: 'AXXXXXXXXL',
            passportNumber: 'A2XXXX57',
            pincode: '3XXXX1',
            ssn: 'XXX-XX-XXXX',
            creditCard: '1234-XXXX-XXXX-5432',
            // Same format as a passport number, so the passport rule masks it first.
            driversLicense: 'A1XXXX67',
            // 16 digits look like a card number, so the card rule masks it first.
            bankAccount: '1234XXXXXXXX3456',
            iban: 'GB82XXXXXXXXXXXXXX5432',
            tin: 'XXX-XX-XXXX',
            healthInsuranceNumber: 'HXXXXXXXXX',
            employeeId: 'EMPXXXXX',
            ipAddress: '192.***.***.1',
            url: 'https://example.com?token=***',
            macAddress: '00:1A:2B:3C:4D:XX',
            geoCoordinates: '37.****,-122.****',
            username: 'j*******e',
            socialMediaHandle: '@******',
            filePath: '/***/documents/***.txt',
            timestamp: '2025-05-09T**:**:**Z',
        });
    });

    it('masks the README string example', () => {
        const input = [
            'name: John Doe',
            'email: abc@xyc.com',
            'mobile: 9833316908',
            'aadhar: 123456789012',
            'username: johndoe',
            'url: https://example.com/path/page?token=abc123&a=1',
        ].join('\n');
        expect(mask.getUpdateLogData(input)).toBe(
            [
                'name: John Doe',
                'email: XXXXXX@XXX.XX',
                'mobile: 9833XXXX08',
                'aadhar: XXXXXXXX9012',
                'username: j*******e',
                'url: https://example.com/path/page?token=***&a=***',
            ].join('\n'),
        );
    });

    it('never changes object keys or ordinary words', () => {
        const input = { status: 'ok', message: 'user logged in successfully', user: { name: 'John' } };
        expect(mask.getUpdateLogData(input)).toEqual(input);
        expect(mask.getUpdateLogData('status ok, user logged in')).toBe('status ok, user logged in');
    });

    it('handles numbers, booleans, null, dates, arrays and nesting', () => {
        const result = mask.getUpdateLogData({
            amount: 123456789012,
            count: 42,
            ok: true,
            missing: null,
            at: new Date('2020-01-01T10:00:00Z'),
            contacts: [{ phone: 9833316908 }, 'abc@xyc.com'],
            nested: { deeper: { email: 'abc@xyc.com' } },
        });
        expect(result).toEqual({
            amount: 'XXXXXXXX9012',
            count: 42,
            ok: true,
            missing: null,
            at: '2020-01-01T**:**:**.000Z',
            contacts: [{ phone: '9833XXXX08' }, 'XXXXXX@XXX.XX'],
            nested: { deeper: { email: 'XXXXXX@XXX.XX' } },
        });
    });

    it('does not throw on values that used to break the JSON round trip', () => {
        expect(() => mask.getUpdateLogData({ url: 'https://x.com?a=1&b=2' })).not.toThrow();
        expect(mask.getUpdateLogData({ url: 'https://x.com?a=1&b=2' })).toEqual({ url: 'https://x.com?a=***&b=***' });
        expect(mask.getUpdateLogData({ quote: 'say "hi" @bob' })).toEqual({ quote: 'say "hi" @******' });
    });

    it('returns other inputs unchanged', () => {
        expect(mask.getUpdateLogData(null)).toBeNull();
        expect(mask.getUpdateLogData(undefined)).toBeUndefined();
        expect(mask.getUpdateLogData(5)).toBe(5);
        expect(mask.updateMaskedSSN(true)).toBe(true);
        expect(mask.getUpdateLogData({})).toEqual({});
        expect(mask.getUpdateLogData([])).toEqual([]);
    });

    it('does not mutate its input', () => {
        const input = { email: 'abc@xyc.com', list: ['9833316908'] };
        const copy = JSON.parse(JSON.stringify(input));
        mask.getUpdateLogData(input);
        expect(input).toEqual(copy);
    });

    it('masks a large log quickly', () => {
        const line = 'user abc@xyc.com from 192.168.1.1 paid with 1234-5678-9876-5432 at 2025-05-09T14:30:00Z\n';
        const big = line.repeat(5000); // about 450 KB
        const start = Date.now();
        const result = mask.getUpdateLogData(big);
        expect(Date.now() - start).toBeLessThan(2000);
        expect(result).not.toContain('abc@xyc.com');
        expect(result).not.toContain('5678');
    });
});

describe('performance', () => {
    it('stays fast on long unbroken tokens', () => {
        const inputs = ['a'.repeat(50000), '1'.repeat(50000), 'a.'.repeat(25000), 'a-1.'.repeat(12500)];
        const start = Date.now();
        for (const input of inputs) {
            mask.getUpdateLogData(input);
        }
        expect(Date.now() - start).toBeLessThan(1000);
    });
});
