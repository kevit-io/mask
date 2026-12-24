import { describe, expect, it } from 'vitest';
import { createMasker, getUpdateLogData } from '../src';

const mask = createMasker();

describe('no longer masked by mistake', () => {
    it('leaves npm scopes alone but still masks handles', () => {
        expect(mask('npm @kevit/mask@2.2.0, @types/node and @angular/core')).toBe('npm @kevit/mask@2.2.0, @types/node and @angular/core');
        expect(mask('ping @johndoe or @john.doe')).toBe('ping @****** or @******');
        expect(getUpdateLogData('@types/node')).toBe('@types/node');
    });

    it('leaves version numbers alone but still masks IP addresses', () => {
        expect(mask('v1.2.3.4, version 2.10.3.4, Version: 10.0.0.1, firmware 3.2.1.0, 1.2.3.4.5')).toBe(
            'v1.2.3.4, version 2.10.3.4, Version: 10.0.0.1, firmware 3.2.1.0, 1.2.3.4.5',
        );
        expect(mask('from 10.0.0.1, IP=192.168.1.1')).toBe('from 10.***.***.1, IP=192.***.***.1');
    });

    it('leaves short +numbers alone but still masks real international numbers', () => {
        expect(mask('delta +12345678, order +1234567, temp +20 C')).toBe('delta +12345678, order +1234567, temp +20 C');
        expect(mask('call +1 415 555 2671')).toBe('call +1 XXX XXX XX71');
    });
});

describe('secrets and IDs written in plain words', () => {
    it('hides values after "is" or "was"', () => {
        expect(mask('my password is hunter2')).toBe('my password is ********');
        expect(mask('otp is 482913 for login')).toBe('otp is ******** for login');
        expect(mask('the token was abc123')).toBe('the token was ********');
    });

    it('leaves status words after "is" alone', () => {
        for (const line of ['password is required', 'password is invalid for user', 'token is expired', 'Password is too short']) {
            expect(mask(line)).toBe(line);
        }
    });

    it('hides numbers right after a sensitive label', () => {
        expect(mask('cvv 123 and otp 482913')).toBe('cvv ******** and otp ********');
        expect(mask('otp sent to user, otp 12, token count 2048')).toBe('otp sent to user, otp 12, token count 2048');
    });

    it('accepts a space, "no.", "number" or "number is" after a detector label', () => {
        expect(mask('passport J8369854, passport number J8369854')).toBe('passport J8XXXX54, passport number J8XXXX54');
        expect(mask('pincode 360001, account no. 1234567890, account number is 1234567890')).toBe(
            'pincode 3XXXX1, account no. 123XXX7890, account number is 123XXX7890',
        );
        expect(mask('the passport office opened, account 12 is active')).toBe('the passport office opened, account 12 is active');
    });

    it('keeps labels with any word after them strict', () => {
        for (const line of ['login failed for user', 'username taken']) {
            expect(mask(line)).toBe(line);
        }
        expect(createMasker({ detectors: ['personal'] })('address book updated')).toBe('address book updated');
    });
});

describe('Indian landline numbers', () => {
    it('masks numbers with an STD code, keeping the code and last 2 digits', () => {
        expect(mask('080-26554321, 022 2345 6789, 0281-2451234')).toBe('080-XXXXXX21, 022 XXXX XX89, 0281-XXXXX34');
    });

    it('leaves dates and codes with the wrong number of digits alone', () => {
        expect(mask('on 2024-12-24, ref 012-3456789, id 0123-45678901')).toBe('on 2024-12-24, ref 012-3456789, id 0123-45678901');
    });

    it('is in the IN group', () => {
        expect(createMasker({ detectors: ['common'] })('080-26554321')).toBe('080-26554321');
        expect(createMasker({ detectors: ['IN'] })('080-26554321')).toBe('080-XXXXXX21');
    });
});
