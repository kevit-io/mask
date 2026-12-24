// Smoke test for the published build: loads lib/ through both CommonJS and ESM.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const cjs = require('@kevit/mask');
const esm = await import('@kevit/mask');

for (const [name, mod] of [['CommonJS', cjs], ['ESM', esm]]) {
    assert.equal(typeof mod.createMasker, 'function', `${name}: createMasker`);
    assert.equal(typeof mod.getUpdateLogData, 'function', `${name}: getUpdateLogData`);
    for (const addon of ['pinoMaskOptions', 'winstonMaskFormat', 'requestLogger', 'maskRequest', 'mongooseMaskPlugin', 'createMaskStream', 'createWebMaskStream']) {
        assert.equal(typeof mod[addon], 'function', `${name}: ${addon}`);
    }
    assert.deepEqual(mod.getUpdateLogData({ email: 'abc@xyc.com', password: 'p' }), {
        email: 'XXXXXX@XXX.XX',
        password: '********',
    });
    assert.equal(mod.createMasker({ maskChar: '*' })('9833316908'), '9833****08');
    assert.equal(mod.createMasker({ detectors: ['UK'] })('NI AB 12 34 56 C'), 'NI AB XX XX XX C');
    console.log(`${name} build OK`);
}

// The command-line tool, run on two log lines.
const cli = execFileSync(process.execPath, [new URL('../bin/mask.cjs', import.meta.url).pathname, '--detectors', 'default'], {
    input: 'login abc@xyc.com\n{"password":"p","mobile":"9833316908"}\n',
}).toString();
assert.equal(cli, 'login XXXXXX@XXX.XX\n{"password":"********","mobile":"9833XXXX08"}\n');
console.log('CLI OK');
