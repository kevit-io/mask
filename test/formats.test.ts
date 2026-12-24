import { describe, expect, it } from 'vitest';
import { createMasker, getUpdateLogData, isValidSSN, updateMaskedMobileNumber } from '../src';

const mask = createMasker();

describe('Indian phone numbers written in groups', () => {
    it.each([
        ['call 98333 16908', 'call 9833X XXX08'],
        ['call 98333-16908 now', 'call 9833X-XXX08 now'],
        ['+91 98333 16908', '+91 9833X XXX08'],
        ['+91-98333-16908', '+91-9833X-XXX08'],
        ['+91 983 331 6908', '+91 983 3XX XX08'],
        ['+91 22 2345 6789', '+91 22 23XX XX89'],
        ['098333 16908', '09833X XXX08'],
        ['(+91) 98333 16908', '(+91) 9833X XXX08'],
        ['12:30:45 98333 16908 2024-01-01', '12:30:45 9833X XXX08 2024-01-01'],
    ])('%s', (input, output) => {
        expect(mask(input)).toBe(output);
        expect(updateMaskedMobileNumber(input)).toBe(output);
        expect(mask({ phone: input })).toEqual({ phone: output });
    });

    it('are masked by getUpdateLogData too', () => {
        expect(getUpdateLogData('call +91 98333 16908')).toBe('call +91 9833X XXX08');
    });

    it('follow the mask style', () => {
        expect(createMasker({ maskStyle: 'full' })('98333 16908')).toBe('XXXXX XXXXX');
    });

    it.each(['INV-98333 16908', 'timeout 60000 30000', 'sizes 65536 65536 65536', 'sizes 70001 70002 70003 70004', '12345 67890', '98333 169081'])(
        'leaves %s alone',
        (input) => expect(mask(input)).toBe(input),
    );
});

describe('SSNs without dashes', () => {
    it('are masked in ssn fields and after ssn labels', () => {
        expect(mask('ssn 123456789, SSN: 123 45 6789, social security number is 123456789')).toBe(
            'ssn XXXXXXXXX, SSN: XXX XX XXXX, social security number is XXXXXXXXX',
        );
        expect(mask({ ssn: 123456789, user_ssn: '123 45 6789', customerSSN: '123456789', socialSecurityNumber: '123456789' })).toEqual({
            ssn: 'XXXXXXXXX',
            user_ssn: 'XXX XX XXXX',
            customerSSN: 'XXXXXXXXX',
            socialSecurityNumber: 'XXXXXXXXX',
        });
    });

    it('stay as they are elsewhere, and dashed SSNs are still masked anywhere', () => {
        expect(mask('order 123456789, className: 123456789')).toBe('order 123456789, className: 123456789');
        expect(mask({ className: '123456789' })).toEqual({ className: '123456789' });
        expect(mask('ref 123-45-6789')).toBe('ref XXX-XX-XXXX');
        expect(mask('ssn 000456789')).toBe('ssn 000456789');
    });

    it('are reported once', () => {
        expect(mask.withReport('ssn: 123-45-6789').findings).toEqual([{ type: 'ssn', path: '', count: 1 }]);
    });

    it('pass isValidSSN with spaces', () => {
        expect([isValidSSN('123 45 6789'), isValidSSN('000 45 6789')]).toEqual([true, false]);
    });
});

describe('dates of birth in other formats', () => {
    it.each(['1 Jan 1990', '1st January, 1990', '01-JAN-1990', 'Jan 1, 1990', 'January 1st 1990', '3rd of March 1985', '01.01.1990', '1990.01.01'])(
        '%s is masked after a label and in a field',
        (date) => {
            for (const label of ['born on ', 'born ', 'DOB: ', 'date of birth: ', 'birth date: ', 'birthday is ']) {
                expect(mask(label + date)).toBe(`${label}XX/XX/XXXX`);
            }
            expect(mask({ dateOfBirth: date })).toEqual({ dateOfBirth: 'XX/XX/XXXX' });
            expect(mask(`released on ${date}`)).toBe(`released on ${date}`);
        },
    );
});

describe("US driver's licence labels", () => {
    it.each([
        ['license: A1234567', 'license: AXXXXXXX'],
        ['Licence no. A1234567', 'Licence no. AXXXXXXX'],
        ['driving license A1234567', 'driving license AXXXXXXX'],
        ['driver_license=A1234567', 'driver_license=AXXXXXXX'],
    ])('%s', (input, output) => expect(mask(input)).toBe(output));
});
