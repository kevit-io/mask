import { describe, expect, it } from 'vitest';
import { createMasker, createMaskStream, createWebMaskStream, getUpdateLogData } from '../src';

const { Readable } = (globalThis as any).process.getBuiltinModule('node:stream');
const NodeBuffer = (globalThis as any).Buffer;

// Pipes chunks through a Node mask stream and collects the output as text.
const throughNode = async (chunks: any[], options = {}): Promise<string> => {
    let output = '';
    for await (const piece of Readable.from(chunks, { objectMode: true }).pipe(createMaskStream(options))) {
        output += piece.toString();
    }
    return output;
};

const throughWeb = async (chunks: (string | Uint8Array)[], options = {}): Promise<string> => {
    const source = new ReadableStream<string | Uint8Array>({
        start(controller) {
            chunks.forEach((chunk) => controller.enqueue(chunk));
            controller.close();
        },
    });
    const reader = source.pipeThrough(createWebMaskStream(options)).getReader();
    let output = '';
    for (;;) {
        const { done, value } = await reader.read();
        if (done) return output;
        output += value;
    }
};

describe('createMaskStream', () => {
    it('masks each line, even when lines are split across chunks', async () => {
        const output = await throughNode(['login abc@x', 'yc.com\nmobile 98333', '16908\n']);
        expect(output).toBe('login XXXXXX@XXX.XX\nmobile 9833XXXX08\n');
    });

    it('masks JSON lines field by field, and text lines as text', async () => {
        const output = await throughNode(['{"password":"p","mobile":"9833316908"}\n', 'password: hunter2\n']);
        expect(output).toBe('{"password":"********","mobile":"9833XXXX08"}\npassword: ********\n');
    });

    it('treats JSON lines as text when asked', async () => {
        expect(await throughNode(['{"password":"p"}\n'], { text: true })).toBe('{"password":"********"}\n');
    });

    it('keeps CRLF line endings and masks a last line with no newline', async () => {
        expect(await throughNode(['a abc@xyc.com\r\nb abc@xyc.com'])).toBe('a XXXXXX@XXX.XX\r\nb XXXXXX@XXX.XX');
    });

    it('decodes UTF-8 characters split across Buffers', async () => {
        const bytes = NodeBuffer.from('नाम abc@xyc.com\n');
        const output = await throughNode([bytes.subarray(0, 2), bytes.subarray(2)]);
        expect(output).toBe('नाम XXXXXX@XXX.XX\n');
    });

    it('uses masker options, or a masker you pass', async () => {
        expect(await throughNode(['9833316908\n'], { maskChar: '*' })).toBe('9833****08\n');
        expect(await throughNode(['abc@xyc.com\n'], { mask: getUpdateLogData })).toBe('XXXXXX@XXX.XX\n');
        const mask = createMasker({ detectors: ['IN'] });
        expect(await throughNode(['abc@xyc.com 9833316908\n'], { mask })).toBe('abc@xyc.com 9833XXXX08\n');
    });

    it('writes out a line longer than maxLineLength instead of holding it', async () => {
        const stream = createMaskStream({ maxLineLength: 10 });
        const pieces: string[] = [];
        stream.on('data', (piece: any) => pieces.push(piece.toString()));
        stream.write('password: hunter2 and more');
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(pieces.join('')).toBe('password: ******** and more');
        stream.end();
    });

    it('rejects a maxLineLength that is not positive', () => {
        expect(() => createMaskStream({ maxLineLength: 0 })).toThrow('maxLineLength');
    });
});

describe('createWebMaskStream', () => {
    it('masks strings and bytes line by line', async () => {
        const bytes = new TextEncoder().encode('mobile 9833316908\n');
        expect(await throughWeb(['login abc@x', 'yc.com\n', bytes.subarray(0, 5), bytes.subarray(5), 'tail abc@xyc.com'])).toBe(
            'login XXXXXX@XXX.XX\nmobile 9833XXXX08\ntail XXXXXX@XXX.XX',
        );
    });
});
