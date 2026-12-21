import { describe, expect, it } from 'vitest';
import { createMasker, getUpdateLogData, isValidIPv6, updateMaskedAdharaCardNumber, updateMaskedCreditCard } from '../src';

const mask = createMasker();
const NodeBuffer = (globalThis as any).Buffer;
const big = (value: number | string) => (globalThis as any).BigInt(value);

describe('unusual values do not crash and keep their data', () => {
    it('replaces circular references instead of throwing', () => {
        const input: any = { email: 'abc@xyc.com' };
        input.self = input;
        input.list = [input];
        expect(mask(input)).toEqual({ email: 'XXXXXX@XXX.XX', self: '[Circular]', list: ['[Circular]'] });
        expect(getUpdateLogData(input).self).toBe('[Circular]');
    });

    it('keeps an object that appears twice without calling it circular', () => {
        const shared = { email: 'abc@xyc.com' };
        expect(mask({ a: shared, b: shared })).toEqual({ a: { email: 'XXXXXX@XXX.XX' }, b: { email: 'XXXXXX@XXX.XX' } });
    });

    it('masks BigInt values and keeps unmatched ones as BigInt', () => {
        const result = mask({ phone: big(9833316908), count: big(42) });
        expect(result.phone).toBe('9833XXXX08');
        expect(result.count === big(42)).toBe(true);
    });

    it('masks Map and Set contents and keeps their types', () => {
        const map = mask(new Map<string, any>([['email', 'abc@xyc.com'], ['password', 'p']]));
        expect(map instanceof Map).toBe(true);
        expect(Array.from(map.entries())).toEqual([['email', 'XXXXXX@XXX.XX'], ['password', '********']]);
        const set = mask(new Set(['abc@xyc.com', 'ok']));
        expect(set instanceof Set).toBe(true);
        expect(Array.from(set)).toEqual(['XXXXXX@XXX.XX', 'ok']);
    });

    it('masks Buffers that hold text and leaves binary Buffers alone', () => {
        const text = mask({ body: NodeBuffer.from('mail abc@xyc.com') }).body;
        expect(NodeBuffer.isBuffer(text)).toBe(true);
        expect(text.toString()).toBe('mail XXXXXX@XXX.XX');
        const binary = NodeBuffer.from([0xff, 0xfe, 0x00]);
        expect(mask({ body: binary }).body).toBe(binary);
    });

    it('turns Errors into objects with a masked message and stack', () => {
        const result = mask({ err: new Error('failed for abc@xyc.com') }).err;
        expect(result.name).toBe('Error');
        expect(result.message).toBe('failed for XXXXXX@XXX.XX');
        expect(String(result.stack).indexOf('abc@xyc.com')).toBe(-1);
    });

    it('stops at 1000 levels instead of overflowing the stack', () => {
        let input: any = 'abc@xyc.com';
        for (let i = 0; i < 5000; i++) input = { a: input };
        let result = mask(input);
        let depth = 0;
        while (result && typeof result === 'object') {
            result = result.a;
            depth++;
        }
        expect(depth).toBe(1000);
        expect(result).toBe('[Too deep]');
    });

    it('still follows JSON rules for dates, toJSON, undefined and functions', () => {
        expect(
            mask({ when: new Date(0), id: { toJSON: () => 'abc123' }, gone: undefined, fn: () => 1, list: [undefined], n: NaN }),
        ).toEqual({ when: '1970-01-01T00:00:00.000Z', id: 'abc123', list: [null], n: null });
    });
});

describe('formats that were missed', () => {
    it('masks Aadhaar numbers written with spaces or dashes', () => {
        expect(mask('2341 2341 2346 and 2341-2341-2346')).toBe('XXXX XXXX 2346 and XXXX-XXXX-2346');
        expect(updateMaskedAdharaCardNumber('2341 2341 2346')).toBe('XXXX XXXX 2346');
    });

    it('does not mistake the start of a spaced card number for an Aadhaar number', () => {
        expect(updateMaskedAdharaCardNumber('[REDACTED-PAN]')).toBe('[REDACTED-PAN]');
        expect(mask('[REDACTED-PAN]')).toBe('[REDACTED-PAN]');
    });

    it('masks 15-digit American Express numbers', () => {
        expect(mask('[REDACTED-PAN] and [REDACTED-PAN]')).toBe('[REDACTED-PAN] and [REDACTED-PAN]');
        expect(updateMaskedCreditCard('4111-1111-1111-1111')).toBe('4111-XXXX-XXXX-1111');
    });

    it('masks email addresses with non-English letters', () => {
        expect(mask('josé@exämple.com')).toBe('XXXXXX@XXX.XX');
    });

    it('masks IPv6 addresses and leaves times, ratios and MAC addresses to their own rules', () => {
        expect(mask('2001:0db8:85a3:0000:0000:8a2e:0370:7334 and fe80::1ff:fe23:4567:890a')).toBe('2001:****:**** and fe80:****:****');
        expect(mask('at 12:30:45, std::vector, ratio 1:2:3, 00:1A:2B:3C:4D:5E')).toBe(
            'at 12:30:45, std::vector, ratio 1:2:3, 00:1A:2B:3C:4D:XX',
        );
        expect(isValidIPv6('::1')).toBe(true);
        expect(isValidIPv6('1:2:3')).toBe(false);
        expect(isValidIPv6('::ffff:192.168.1.1')).toBe(true);
    });

    it('masks API keys and tokens in text, keeping their prefix', () => {
        expect(
            mask('AKIAIOSFODNN7EXAMPLE ghp_1234567890abcdefghijklmnopqrstuvwxyzAB sk_live_51HxYzAbCdEfGhIjKlMn sk-proj-abcdefghijklmnopqrstuvwxyz0123'),
        ).toBe('AKIA******** ghp_******** sk_live_******** sk-proj-********');
        expect(mask('xoxb-1234567890-abcdefghij AIzaSyA1234567890abcdefghijklmnopqrstuv')).toBe('xoxb-******** AIza********');
        expect(mask('task-proj-abcdefghijklmnopqrstuvwxyz')).toBe('task-proj-abcdefghijklmnopqrstuvwxyz');
    });

    it('masks PEM private keys', () => {
        expect(mask('key=-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA\n-----END RSA PRIVATE KEY----- done')).toBe(
            'key=-----BEGIN PRIVATE KEY-----[REDACTED]-----END PRIVATE KEY----- done',
        );
    });

    it('hides passwords in connection strings and URLs', () => {
        expect(mask('postgres://admin:s3cr3t@db.example.com:5432/app redis://:pw@cache:6379')).toBe(
            'postgres://admin:********@db.example.com:5432/app redis://:********@cache:6379',
        );
        expect(getUpdateLogData('https://user:pass@example.com/x')).toBe('https://user:********@example.com/x');
    });

    it('masks ISO date-times in date-of-birth fields and labels only', () => {
        expect(mask({ birthDate: '1990-01-01T00:00:00Z', createdAt: '2025-05-09T14:30:00Z' })).toEqual({
            birthDate: 'XX/XX/XXXX',
            createdAt: '2025-05-09T14:30:00Z',
        });
        expect(mask('birth: 1990-01-01T00:00:00Z created 2025-05-09T14:30:00Z')).toBe('birth: XX/XX/XXXX created 2025-05-09T14:30:00Z');
    });

    it('stays fast on hostile input', () => {
        const start = Date.now();
        for (const input of [':'.repeat(50000), 'a:'.repeat(30000), '1234 '.repeat(20000), 'sk-' + 'a'.repeat(50000)]) {
            mask(input);
            getUpdateLogData(input);
        }
        expect(Date.now() - start).toBeLessThan(1000);
    });
});
