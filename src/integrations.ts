/**
 * Ready-made hooks for common loggers and frameworks. None of them imports the
 * library it is for, so this package keeps no runtime dependencies.
 */
import { createMasker, Masker } from './createMasker';

/** Anything that masks data: a masker from createMasker, or getUpdateLogData. */
export type MaskFunction = ((data: any) => any) | Masker;

let defaultMasker: Masker | undefined;
const resolveMask = (mask?: MaskFunction): ((data: any) => any) => mask ?? (defaultMasker ??= createMasker());

/** Copies an Error with its message and stack masked, keeping its prototype and own fields. */
const maskError = (error: Error, mask: (data: any) => any): Error => {
    const copy = Object.create(Object.getPrototypeOf(error)) as Error;
    const own = mask({ ...error }) as Record<string, unknown>;
    Object.assign(copy, own);
    for (const field of ['name', 'message', 'stack'] as const) {
        if (typeof error[field] === 'string') {
            Object.defineProperty(copy, field, {
                value: mask(error[field]),
                writable: true,
                configurable: true,
                enumerable: false,
            });
        }
    }
    return copy;
};

/**
 * Masks the values of a flat log record, keeping key order. Errors stay Errors
 * (with their message and stack masked) so loggers can still serialise them.
 */
const maskRecord = (record: Record<string, any>, mask: (data: any) => any, skip: string[] = []): Record<string, any> => {
    const plain: Record<string, any> = {};
    for (const key of Object.keys(record)) {
        if (skip.indexOf(key) === -1 && !(record[key] instanceof Error)) {
            plain[key] = record[key];
        }
    }
    const masked = mask(plain) as Record<string, any>;
    const result: Record<string, any> = {};
    for (const key of Object.keys(record)) {
        const value = record[key];
        result[key] = skip.indexOf(key) !== -1 ? value : value instanceof Error ? maskError(value, mask) : masked[key];
    }
    return result;
};

/**
 * Options for pino that mask every log line: the object you log and any string
 * arguments, such as the message.
 *
 * @example
 * const logger = pino({ ...pinoMaskOptions(), level: 'info' });
 */
export const pinoMaskOptions = (mask?: MaskFunction) => {
    const run = resolveMask(mask);
    return {
        formatters: {
            log: (object: Record<string, any>) => maskRecord(object, run),
        },
        hooks: {
            logMethod(this: unknown, args: any[], method: (...args: any[]) => void) {
                method.apply(
                    this,
                    args.map((arg) => (typeof arg === 'string' ? run(arg) : arg)),
                );
            },
        },
    };
};

/**
 * A winston format that masks every field of a log entry except `level`.
 * Put it before the format that writes the line.
 *
 * @example
 * winston.createLogger({ format: winston.format.combine(winstonMaskFormat(), winston.format.json()) });
 */
export const winstonMaskFormat = (mask?: MaskFunction) => {
    const run = resolveMask(mask);
    return {
        // `any` keeps this assignable to winston's Format type without importing winston.
        transform(info: any): any {
            const masked = maskRecord(info, run, ['level']);
            for (const key of Object.keys(masked)) {
                info[key] = masked[key];
            }
            return info;
        },
    };
};

/** The parts of a request object that maskRequest reads (Express, Fastify's raw request, Node's IncomingMessage). */
export interface RequestLike {
    method?: string;
    url?: string;
    originalUrl?: string;
    headers?: Record<string, any>;
    query?: any;
    params?: any;
    body?: any;
}

export interface MaskRequestOptions {
    mask?: MaskFunction;
    /** Include request headers. Default true. */
    headers?: boolean;
    /** Include the parsed body. Default true. */
    body?: boolean;
}

/** Returns a masked, log-ready copy of a request: method, URL, query, params, headers and body. */
export const maskRequest = (req: RequestLike, options: MaskRequestOptions = {}) => {
    const entry: Record<string, any> = { method: req.method, url: req.originalUrl ?? req.url };
    if (req.query !== undefined) entry.query = req.query;
    if (req.params !== undefined) entry.params = req.params;
    if (options.headers !== false && req.headers !== undefined) entry.headers = req.headers;
    if (options.body !== false && req.body !== undefined) entry.body = req.body;
    return resolveMask(options.mask)(entry);
};

export interface RequestLoggerOptions extends MaskRequestOptions {
    /** Receives one masked entry per finished request. Default: console.info. */
    log?: (entry: Record<string, any>) => void;
}

/**
 * Express (or Connect) middleware that logs each request once its response has
 * finished, with method, URL, status, duration, query, params, headers and body masked.
 *
 * @example
 * app.use(express.json());
 * app.use(requestLogger({ log: (entry) => logger.info(entry) }));
 */
export const requestLogger = (options: RequestLoggerOptions = {}) => {
    const log = options.log ?? ((entry: Record<string, any>) => console.info(entry));
    return (req: RequestLike, res: { statusCode?: number; on(event: any, listener: () => void): unknown }, next: () => void) => {
        const start = Date.now();
        res.on('finish', () => {
            log({ ...maskRequest(req, options), statusCode: res.statusCode, durationMs: Date.now() - start });
        });
        next();
    };
};

export interface MongooseMaskOptions {
    mask?: MaskFunction;
    /** Also mask the output of toJSON (and so JSON.stringify and API responses). Default false. */
    toJSON?: boolean;
    /** Also mask the output of toObject. Default false. */
    toObject?: boolean;
}

/**
 * Mongoose schema plugin. Adds `doc.toMaskedJSON()` and, if asked, masks the
 * output of `toJSON()` and `toObject()`. Any transform already set on the
 * schema still runs first.
 *
 * @example
 * userSchema.plugin(mongooseMaskPlugin, { toJSON: true });
 */
// `schema` is typed loosely so the plugin fits every Mongoose version's Schema type.
export const mongooseMaskPlugin = (schema: any, options: MongooseMaskOptions = {}) => {
    const run = resolveMask(options.mask);
    schema.method('toMaskedJSON', function (this: { toJSON(): any }) {
        return run(this.toJSON());
    });
    for (const setting of ['toJSON', 'toObject'] as const) {
        if (!options[setting]) {
            continue;
        }
        const existing = schema.get(setting) ?? {};
        const previous = existing.transform;
        schema.set(setting, {
            ...existing,
            transform(doc: any, ret: any, transformOptions: any) {
                const value = typeof previous === 'function' ? previous(doc, ret, transformOptions) : ret;
                return run(value === undefined ? ret : value);
            },
        });
    }
};
