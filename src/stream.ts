import { createMasker, MaskerOptions } from './createMasker';
import type { MaskFunction } from './integrations';

export interface MaskStreamOptions extends MaskerOptions {
    /** Masker to use for each line. Defaults to `createMasker(options)`. */
    mask?: MaskFunction;
    /** Mask every line as text, even lines that are JSON. Defaults to false. */
    text?: boolean;
    /**
     * Longest line, in characters, kept in memory while waiting for its end.
     * A longer line is masked and written as it is. Defaults to 1,048,576.
     */
    maxLineLength?: number;
}

const DEFAULT_MAX_LINE = 1024 * 1024;

/** Splits text into lines as it arrives and masks each complete line. */
const createLineMasker = (options: MaskStreamOptions) => {
    const { mask: given, text: textOnly = false, maxLineLength = DEFAULT_MAX_LINE, ...maskerOptions } = options;
    const mask = given ?? createMasker(maskerOptions);
    if (!(maxLineLength > 0)) {
        throw new Error('maxLineLength must be a positive number');
    }
    let pending = '';

    // JSON lines are masked field by field, so keys such as "password" are hidden too.
    const maskLine = (line: string): string => {
        const trimmed = line.trim();
        if (!textOnly && (trimmed[0] === '{' || trimmed[0] === '[')) {
            try {
                return JSON.stringify(mask(JSON.parse(trimmed)));
            } catch (_error) {
                // not JSON after all: mask it as text
            }
        }
        return mask(line);
    };

    return {
        push(chunk: string): string {
            pending += chunk;
            let output = '';
            let start = 0;
            let end: number;
            while ((end = pending.indexOf('\n', start)) !== -1) {
                const crlf = end > start && pending[end - 1] === '\r';
                output += maskLine(pending.slice(start, crlf ? end - 1 : end)) + (crlf ? '\r\n' : '\n');
                start = end + 1;
            }
            pending = pending.slice(start);
            if (pending.length > maxLineLength) {
                output += maskLine(pending);
                pending = '';
            }
            return output;
        },
        end(): string {
            const output = pending ? maskLine(pending) : '';
            pending = '';
            return output;
        },
    };
};

/**
 * Node.js Transform stream that masks text line by line, for log files and
 * pipes. Takes Buffers or strings and writes UTF-8 text. Needs Node.js 20.16 or later.
 *
 * @example
 * fs.createReadStream('app.log').pipe(createMaskStream()).pipe(fs.createWriteStream('app.masked.log'));
 */
export const createMaskStream = (options: MaskStreamOptions = {}): any => {
    const stream = (globalThis as any).process?.getBuiltinModule?.('node:stream');
    if (!stream) {
        throw new Error('createMaskStream needs Node.js 20.16 or later. Use createWebMaskStream elsewhere.');
    }
    const lines = createLineMasker(options);
    const decoder = new TextDecoder();
    const decode = (chunk: any, last = false): string =>
        typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: !last });
    return new stream.Transform({
        decodeStrings: false,
        transform(chunk: any, _encoding: string, done: (error?: Error | null, data?: string) => void) {
            try {
                const output = lines.push(decode(chunk));
                done(null, output || undefined);
            } catch (error) {
                done(error as Error);
            }
        },
        flush(done: (error?: Error | null, data?: string) => void) {
            try {
                const output = lines.push(decoder.decode()) + lines.end();
                done(null, output || undefined);
            } catch (error) {
                done(error as Error);
            }
        },
    });
};

/**
 * Web TransformStream that masks text line by line. Works in browsers, Deno,
 * Bun, edge runtimes and Node.js. Takes strings or bytes and gives strings.
 *
 * @example
 * const masked = response.body.pipeThrough(createWebMaskStream());
 */
export const createWebMaskStream = (options: MaskStreamOptions = {}): TransformStream<string | Uint8Array, string> => {
    const lines = createLineMasker(options);
    const decoder = new TextDecoder();
    return new TransformStream<string | Uint8Array, string>({
        transform(chunk, controller) {
            const output = lines.push(typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true }));
            if (output) controller.enqueue(output);
        },
        flush(controller) {
            const output = lines.push(decoder.decode()) + lines.end();
            if (output) controller.enqueue(output);
        },
    });
};
