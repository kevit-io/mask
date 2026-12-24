import { describe, expect, it } from 'vitest';
import { createMasker, getUpdateLogData } from '../src';
import { DETECTORS } from '../src/core/detectors';

// Guards against patterns that slow down sharply on unusual input (catastrophic
// backtracking). Every pattern must finish well inside the budget on long,
// repetitive text that nearly matches. A slow pattern takes seconds or minutes
// here, so the budget is loose enough for a busy CI machine. Patterns run in a
// worker thread, so a pattern that never finishes fails its test by name
// instead of hanging the run.
// The project has no Node type definitions, so load worker_threads untyped.
const { Worker } = (globalThis as any).process.getBuiltinModule('node:worker_threads');

const SIZE = 20_000;
const BUDGET_MS = 1_000;

const fill = (unit: string) => unit.repeat(Math.ceil(SIZE / unit.length)).slice(0, SIZE);

const HOSTILE: Record<string, string> = {
    letters: fill('a'),
    upper: fill('A'),
    digits: fill('1'),
    zeros: fill('0'),
    spaces: fill(' '),
    tabs: fill('\t'),
    newlines: fill('\n'),
    dots: fill('.'),
    dottedDigits: fill('1.'),
    dottedNumbers: fill('12.'),
    colons: fill(':'),
    hexColons: fill('ab:'),
    dashes: fill('-'),
    digitDash: fill('1-'),
    digitSpace: fill('1 '),
    plusDigits: '+' + fill('1'),
    ats: fill('@'),
    atWords: fill('a@'),
    emailish: fill('a.b@c.'),
    slashes: fill('/'),
    backslashes: fill('\\'),
    pathish: fill('a/'),
    urlish: 'https://' + fill('a.'),
    urlCreds: 'https://' + fill('a:') + '@',
    equals: fill('a='),
    quotes: fill('"a":'),
    words: fill('word '),
    capitals: fill('Ab '),
    labels: fill('password '),
    labelIs: fill('password is '),
    labelColon: fill('password: '),
    labelNumber: fill('account number '),
    passportLabel: fill('passport no. '),
    addressLabel: fill('address: a '),
    bearer: fill('Bearer '),
    jwtish: 'eyJ' + fill('a.'),
    base64ish: fill('aZ09+/'),
    keyHeader: '-----BEGIN ' + fill('A'),
    coordinates: fill('-1.1, '),
    mixed: fill('a1.-@ /:'),
};

const time = (run: () => unknown): number => {
    const start = performance.now();
    run();
    return performance.now() - start;
};

// Runs one pattern over every hostile input in a worker. Resolves with the
// name of the first input that took too long, or undefined when all were fast.
const slowInput = (pattern: RegExp, inputs: Record<string, string>): Promise<string | undefined> =>
    new Promise((resolve, reject) => {
        const worker = new Worker(
            `const { parentPort, workerData } = require('node:worker_threads');
            const regex = new RegExp(workerData.source, workerData.flags);
            for (const [name, input] of Object.entries(workerData.inputs)) {
                parentPort.postMessage({ start: name });
                const start = performance.now();
                input.replace(regex, '');
                parentPort.postMessage({ done: name, ms: performance.now() - start });
            }
            parentPort.postMessage({ finished: true });`,
            { eval: true, workerData: { source: pattern.source, flags: pattern.flags, inputs } },
        );
        let current = '';
        let timer: ReturnType<typeof setTimeout> | undefined;
        const finish = (result: string | undefined) => {
            clearTimeout(timer);
            void worker.terminate();
            resolve(result);
        };
        worker.on('message', (message: { start?: string; done?: string; ms?: number; finished?: boolean }) => {
            if (message.start !== undefined) {
                current = message.start;
                clearTimeout(timer);
                timer = setTimeout(() => finish(current), BUDGET_MS);
            } else if (message.done !== undefined && (message.ms ?? 0) > BUDGET_MS) {
                finish(message.done);
            } else if (message.finished) {
                finish(undefined);
            }
        });
        worker.on('error', reject);
    });

describe('patterns stay fast on long, unusual input', () => {
    for (const detector of DETECTORS) {
        it(`${detector.name} pattern`, async () => {
            for (const pattern of [detector.pattern, detector.contextPattern]) {
                if (!pattern) continue;
                expect(await slowInput(pattern, HOSTILE), `${detector.name} is slow on this input`).toBeUndefined();
            }
        });
    }

    it('createMasker with every detector', () => {
        const mask = createMasker({ detectors: ['all'] });
        for (const [name, input] of Object.entries(HOSTILE)) {
            expect(time(() => mask(input)), name).toBeLessThan(BUDGET_MS);
            expect(time(() => mask({ password: input, note: input, passportNo: input })), `${name} in fields`).toBeLessThan(BUDGET_MS);
        }
    });

    it('getUpdateLogData', () => {
        for (const [name, input] of Object.entries(HOSTILE)) {
            expect(time(() => getUpdateLogData(input)), name).toBeLessThan(BUDGET_MS);
        }
    });
});
