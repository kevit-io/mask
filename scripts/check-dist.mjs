// Smoke test for the published build: loads lib/ through both CommonJS and ESM.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const cjs = require('@kevit/mask');
const esm = await import('@kevit/mask');

for (const [name, mod] of [['CommonJS', cjs], ['ESM', esm]]) {
    assert.equal(typeof mod.createMasker, 'function', `${name}: createMasker`);
    assert.equal(typeof mod.getUpdateLogData, 'function', `${name}: getUpdateLogData`);
    for (const addon of ['pinoMaskOptions', 'winstonMaskFormat', 'requestLogger', 'maskRequest', 'mongooseMaskPlugin']) {
        assert.equal(typeof mod[addon], 'function', `${name}: ${addon}`);
    }
    assert.deepEqual(mod.getUpdateLogData({ email: 'abc@xyc.com', password: 'p' }), {
        email: 'XXXXXX@XXX.XX',
        password: '********',
    });
    assert.equal(mod.createMasker({ maskChar: '*' })('9833316908'), '9833****08');
    console.log(`${name} build OK`);
}
