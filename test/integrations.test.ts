import { describe, expect, it } from 'vitest';
import { createMasker, getUpdateLogData, maskRequest, mongooseMaskPlugin, pinoMaskOptions, requestLogger, winstonMaskFormat } from '../src';

describe('pinoMaskOptions', () => {
    it('masks the logged object and keeps Errors as Errors', () => {
        const { formatters } = pinoMaskOptions();
        const error = new Error('failed for abc@xyc.com');
        const result = formatters.log({ user: { email: 'abc@xyc.com' }, password: 'hunter2', err: error });
        expect(result.user).toEqual({ email: 'XXXXXX@XXX.XX' });
        expect(result.password).toBe('********');
        expect(result.err instanceof Error).toBe(true);
        expect(result.err.message).toBe('failed for XXXXXX@XXX.XX');
        expect(String(result.err.stack).indexOf('abc@xyc.com')).toBe(-1);
        expect(error.message).toBe('failed for abc@xyc.com');
    });

    it('masks string arguments such as the message', () => {
        const { hooks } = pinoMaskOptions();
        let received: any[] = [];
        hooks.logMethod.call(undefined, [{ a: 1 }, 'login for 9833316908'], (...args: any[]) => {
            received = args;
        });
        expect(received).toEqual([{ a: 1 }, 'login for 9833XXXX08']);
    });

    it('accepts any mask function', () => {
        expect(pinoMaskOptions(getUpdateLogData).formatters.log({ mobile: '9833316908' })).toEqual({ mobile: '9833XXXX08' });
    });
});

describe('winstonMaskFormat', () => {
    it('masks every field except level and keeps symbol keys', () => {
        const MESSAGE = Symbol.for('message');
        const info: any = { level: 'info', message: 'login for abc@xyc.com', password: 'hunter2', [MESSAGE]: 'raw' };
        const result = winstonMaskFormat().transform(info);
        expect(result).toBe(info);
        expect(result.level).toBe('info');
        expect(result.message).toBe('login for XXXXXX@XXX.XX');
        expect(result.password).toBe('********');
        expect(result[MESSAGE]).toBe('raw');
    });

    it('uses a custom masker', () => {
        const info: any = { level: 'warn', message: 'abc@xyc.com' };
        expect(winstonMaskFormat(createMasker({ maskChar: '*' })).transform(info).message).toBe('******@***.**');
    });
});

describe('maskRequest and requestLogger', () => {
    const req = {
        method: 'POST',
        originalUrl: '/login?token=abc',
        headers: { authorization: 'Bearer abcdefghijkl', 'user-agent': 'curl/8' },
        query: { token: 'abc' },
        params: { id: '9833316908' },
        body: { email: 'abc@xyc.com', password: 'hunter2' },
    };

    it('returns a masked copy of the request', () => {
        expect(maskRequest(req)).toEqual({
            method: 'POST',
            url: '/login?token=***',
            query: { token: '********' },
            params: { id: '9833XXXX08' },
            headers: { authorization: '********', 'user-agent': 'curl/8' },
            body: { email: 'XXXXXX@XXX.XX', password: '********' },
        });
        expect(maskRequest(req, { headers: false, body: false })).toEqual({
            method: 'POST',
            url: '/login?token=***',
            query: { token: '********' },
            params: { id: '9833XXXX08' },
        });
    });

    it('logs once the response has finished', () => {
        const entries: any[] = [];
        let finish = () => {};
        let nextCalled = false;
        const res = {
            statusCode: 201,
            on: (_event: string, listener: () => void) => {
                finish = listener;
            },
        };
        requestLogger({ log: (entry) => entries.push(entry) })(req, res, () => {
            nextCalled = true;
        });
        expect(nextCalled).toBe(true);
        expect(entries.length).toBe(0);
        finish();
        expect(entries.length).toBe(1);
        expect(entries[0].statusCode).toBe(201);
        expect(entries[0].body).toEqual({ email: 'XXXXXX@XXX.XX', password: '********' });
        expect(typeof entries[0].durationMs).toBe('number');
    });
});

describe('mongooseMaskPlugin', () => {
    const fakeSchema = (initial: Record<string, any> = {}) => {
        const settings: Record<string, any> = { ...initial };
        const methods: Record<string, (this: any) => any> = {};
        return {
            settings,
            methods,
            method: (name: string, fn: (this: any) => any) => {
                methods[name] = fn;
            },
            get: (key: string) => settings[key],
            set: (key: string, value: any) => {
                settings[key] = value;
            },
        };
    };
    const doc = { toJSON: () => ({ email: 'abc@xyc.com', password: 'hunter2' }) };

    it('adds toMaskedJSON and leaves toJSON alone by default', () => {
        const schema = fakeSchema();
        mongooseMaskPlugin(schema);
        expect(schema.methods.toMaskedJSON.call(doc)).toEqual({ email: 'XXXXXX@XXX.XX', password: '********' });
        expect(schema.settings.toJSON).toBe(undefined);
    });

    it('masks toJSON after any existing transform', () => {
        const schema = fakeSchema({
            toJSON: {
                virtuals: true,
                transform: (_doc: any, ret: any) => {
                    delete ret.__v;
                    return ret;
                },
            },
        });
        mongooseMaskPlugin(schema, { toJSON: true });
        expect(schema.settings.toJSON.virtuals).toBe(true);
        expect(schema.settings.toJSON.transform({}, { email: 'abc@xyc.com', __v: 0 }, {})).toEqual({ email: 'XXXXXX@XXX.XX' });
        expect(schema.settings.toObject).toBe(undefined);
    });
});
