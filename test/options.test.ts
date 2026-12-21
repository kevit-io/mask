import { describe, expect, it } from 'vitest';
import { createMasker } from '../src';

const data = {
    user: {
        email: 'abc@xyc.com',
        cards: [{ label: 'personal' }, { label: 'work' }],
        internal: { debug: 'x' },
    },
    meta: { trace: 'abc' },
    deep: { a: { colour: 'blue' } },
};

describe('paths and remove', () => {
    it('hides values at matching paths, with [*], * and ** wildcards', () => {
        const mask = createMasker({ paths: ['user.cards[*].label', '**.colour', '*.trace'] });
        expect(mask(data)).toEqual({
            user: { email: 'XXXXXX@XXX.XX', cards: [{ label: '********' }, { label: '********' }], internal: { debug: 'x' } },
            meta: { trace: '********' },
            deep: { a: { colour: '********' } },
        });
    });

    it('matches only the exact path without wildcards', () => {
        expect(createMasker({ paths: ['user.cards[1].label'] })(data).user.cards).toEqual([{ label: 'personal' }, { label: '********' }]);
        expect(createMasker({ paths: ['label'] })(data).user.cards[0].label).toBe('personal');
    });

    it('removes fields, array items and Map entries', () => {
        const mask = createMasker({ remove: ['user.internal', 'meta', 'user.cards[0]'] });
        expect(mask(data)).toEqual({
            user: { email: 'XXXXXX@XXX.XX', cards: [{ label: 'work' }] },
            deep: { a: { colour: 'blue' } },
        });
        const map = mask(new Map([['meta', 'x'], ['keep', 'y']]));
        expect(Array.from(map.keys())).toEqual(['keep']);
    });

    it('reports hidden paths as key findings', () => {
        expect(createMasker({ paths: ['user.email'] }).withReport({ user: { email: 'abc@xyc.com' } }).findings).toEqual([
            { type: 'key', path: 'user.email', count: 1 },
        ]);
    });
});

describe('personal group', () => {
    it('is off by default', () => {
        expect(createMasker()({ name: 'John Doe', address: '12 MG Road' })).toEqual({ name: 'John Doe', address: '12 MG Road' });
    });

    it('masks names and addresses in matching fields', () => {
        const mask = createMasker({ detectors: ['default', 'personal'] });
        expect(
            mask({ fullName: 'José María López', name: 'Ravi', address: '12 MG Road, Rajkot', filename: 'a.txt', email: 'abc@xyc.com' }),
        ).toEqual({ fullName: 'J*** M**** L****', name: 'R***', address: 'XX XX XXXX, XXXXXX', filename: 'a.txt', email: 'XXXXXX@XXX.XX' });
    });

    it('masks names and addresses after labels in text', () => {
        expect(createMasker({ detectors: ['personal'] })('full_name: John Doe\naddress: 12 MG Road\nstatus ok')).toBe(
            'full_name: J*** D**\naddress: XX XX XXXX\nstatus ok',
        );
    });

    it('accepts default and all in the detectors option', () => {
        expect(createMasker({ detectors: ['default'] })('9833316908')).toBe('9833XXXX08');
        expect(createMasker({ detectors: ['all'] })({ name: 'Ravi' })).toEqual({ name: 'R***' });
    });
});

describe('maskStyle', () => {
    const input = { mobile: '9833316908', email: 'abc@xyc.com', url: 'https://x.com?token=a', password: 'p' };

    it('full masks every letter and digit, keeping separators', () => {
        expect(createMasker({ maskStyle: 'full' })(input)).toEqual({
            mobile: 'XXXXXXXXXX',
            email: 'XXX@XXX.XXX',
            url: 'https://x.com?token=***',
            password: '********',
        });
    });

    it('fixed hides the length too', () => {
        expect(createMasker({ maskStyle: 'fixed' })({ mobile: '9833316908', pan: 'ABBPG6789L' })).toEqual({
            mobile: '********',
            pan: '********',
        });
    });

    it('hash gives the same output for the same value, and the salt changes it', () => {
        const mask = createMasker({ maskStyle: 'hash', hashSalt: 's1' });
        const [a, b, c] = mask('9833316908 9833316908 9876543210').split(' ');
        expect(a).toBe(b);
        expect(a === c).toBe(false);
        expect(/^\[mobile:[0-9a-f]{14}\]$/.test(a)).toBe(true);
        expect(createMasker({ maskStyle: 'hash', hashSalt: 's2' })('9833316908') === a).toBe(false);
    });

    it('rejects an unknown style', () => {
        expect(() => createMasker({ maskStyle: 'nope' as any })).toThrow(/unknown maskStyle/);
    });
});
