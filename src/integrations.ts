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

/** Keys under which pino and Fastify log live request and response objects, which their serializers turn into plain data. */
const SERIALIZED_KEYS = ['req', 'res', 'request', 'reply', 'response'];

const isPlainData = (value: unknown): boolean => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        return true;
    }
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
};

/**
 * Options for pino (and Fastify's logger) that mask every log line: the object
 * you log, any string arguments such as the message, and the request and
 * response that `req`/`res` serializers write.
 *
 * @example
 * const logger = pino({ ...pinoMaskOptions(), level: 'info' });
 * const app = Fastify({ logger: pinoMaskOptions() });
 */
export const pinoMaskOptions = (mask?: MaskFunction) => {
    const run = resolveMask(mask);
    return {
        formatters: {
            log: (object: Record<string, any>) => {
                // Live request/response objects are left for the serializers below, which mask what they write.
                const skip = Object.keys(object).filter((key) => SERIALIZED_KEYS.indexOf(key) !== -1 && !isPlainData(object[key]));
                return maskRecord(object, run, skip);
            },
        },
        serializers: {
            req: (req: any) =>
                run({
                    method: req.method,
                    url: req.originalUrl ?? req.url,
                    host: req.hostname ?? req.headers?.host,
                    remoteAddress: req.ip ?? req.socket?.remoteAddress,
                }),
            res: (res: any) => ({ statusCode: res.statusCode }),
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

export interface AxiosMaskOptions {
    mask?: MaskFunction;
    /** Receives one masked entry per request, response and failed request. Default: console.info. */
    log?: (entry: Record<string, any>) => void;
    /** Include request and response bodies. Default true. */
    body?: boolean;
    /** Include request headers. Default true. */
    headers?: boolean;
}

/** The parts of an axios error that maskAxiosError reads. */
export interface AxiosErrorLike {
    message?: string;
    code?: string;
    config?: { method?: string; url?: string; baseURL?: string; headers?: any; data?: any };
    response?: { status?: number; data?: any; headers?: any };
}

/**
 * Turns an axios error into a masked, log-ready object. Axios errors carry the
 * request config, including the Authorization header, so log this instead of
 * the error itself.
 */
export const maskAxiosError = (error: AxiosErrorLike, mask?: MaskFunction) =>
    resolveMask(mask)({
        message: error.message,
        code: error.code,
        method: error.config?.method?.toUpperCase(),
        url: error.config?.url,
        status: error.response?.status,
        requestHeaders: error.config?.headers,
        responseData: error.response?.data,
    });

/**
 * Adds request and response interceptors to an axios instance that log every
 * outgoing call with its URL, headers and bodies masked. Returns a function
 * that removes them again.
 *
 * @example
 * const stop = axiosMaskInterceptors(axios, { log: (entry) => logger.info(entry) });
 */
export const axiosMaskInterceptors = (
    instance: { interceptors: { request: any; response: any } },
    options: AxiosMaskOptions = {},
) => {
    const run = resolveMask(options.mask);
    const log = options.log ?? ((entry: Record<string, any>) => console.info(entry));
    const started = new WeakMap<object, number>();
    const requestId = instance.interceptors.request.use((config: any) => {
        started.set(config, Date.now());
        const entry: Record<string, any> = { type: 'request', method: config.method?.toUpperCase(), url: config.url };
        if (options.headers !== false && config.headers) entry.headers = { ...config.headers };
        if (options.body !== false && config.data !== undefined) entry.body = config.data;
        log(run(entry));
        return config;
    });
    const duration = (config: any) => (config && started.has(config) ? Date.now() - (started.get(config) as number) : undefined);
    const responseId = instance.interceptors.response.use(
        (response: any) => {
            const entry: Record<string, any> = {
                type: 'response',
                method: response.config?.method?.toUpperCase(),
                url: response.config?.url,
                status: response.status,
                durationMs: duration(response.config),
            };
            if (options.body !== false && response.data !== undefined) entry.body = response.data;
            log(run(entry));
            return response;
        },
        (error: any) => {
            log({ type: 'error', ...maskAxiosError(error, run), durationMs: duration(error?.config) });
            return Promise.reject(error);
        },
    );
    return () => {
        instance.interceptors.request.eject(requestId);
        instance.interceptors.response.eject(responseId);
    };
};

/** The methods of a NestJS LoggerService. */
export interface NestLoggerLike {
    log(message: any, ...optionalParams: any[]): any;
    error(message: any, ...optionalParams: any[]): any;
    warn(message: any, ...optionalParams: any[]): any;
    debug?(message: any, ...optionalParams: any[]): any;
    verbose?(message: any, ...optionalParams: any[]): any;
    fatal?(message: any, ...optionalParams: any[]): any;
}

/**
 * A NestJS logger that masks every message and extra argument before passing
 * them on to another logger (by default Nest's own ConsoleLogger, or console).
 *
 * @example
 * const app = await NestFactory.create(AppModule, { bufferLogs: true });
 * app.useLogger(new MaskingNestLogger(new ConsoleLogger()));
 */
export class MaskingNestLogger implements NestLoggerLike {
    private readonly inner: NestLoggerLike;
    private readonly run: (data: any) => any;

    constructor(inner: NestLoggerLike = console as unknown as NestLoggerLike, mask?: MaskFunction) {
        this.inner = inner;
        this.run = resolveMask(mask);
    }

    private forward(level: keyof NestLoggerLike, message: any, params: any[]) {
        const target = (this.inner[level] ?? this.inner.log) as (...args: any[]) => any;
        return target.call(this.inner, this.run(message), ...params.map((param) => this.run(param)));
    }

    log(message: any, ...optionalParams: any[]) {
        return this.forward('log', message, optionalParams);
    }
    error(message: any, ...optionalParams: any[]) {
        return this.forward('error', message, optionalParams);
    }
    warn(message: any, ...optionalParams: any[]) {
        return this.forward('warn', message, optionalParams);
    }
    debug(message: any, ...optionalParams: any[]) {
        return this.forward('debug', message, optionalParams);
    }
    verbose(message: any, ...optionalParams: any[]) {
        return this.forward('verbose', message, optionalParams);
    }
    fatal(message: any, ...optionalParams: any[]) {
        return this.forward('fatal', message, optionalParams);
    }
}
