import { describe, expect, it } from 'vitest';
import {
    createMasker,
    getUpdateLogData,
    isValidDutchBsn,
    isValidFrenchNir,
    isValidItalianFiscalCode,
    isValidNhsNumber,
    isValidPesel,
    isValidSpanishId,
} from '../src';

const mask = createMasker();

describe('UK detectors', () => {
    it('masks National Insurance numbers anywhere, with or without spaces', () => {
        expect(mask('NI AB 12 34 56 C and ab? no: CE123456D')).toBe('NI AB XX XX XX C and ab? no: CEXXXXXXD');
    });

    it('leaves prefixes that are never issued, and codes with the wrong suffix', () => {
        expect(mask('BG123456A QQ123456C AB123456E')).toBe('BG123456A QQ123456C AB123456E');
    });

    it('masks NHS numbers after a label or in a field, when the check digit is right', () => {
        expect(mask('nhs number 943 476 5919')).toBe('nhs number XXX XXX XX19');
        expect(mask({ nhsNo: '9434765919' })).toEqual({ nhsNo: 'XXXXXXXX19' });
        expect(mask('nhs: 943 476 5918')).toBe('nhs: 943 476 5918');
    });

    it('masks postcodes and sort codes only next to their labels or fields', () => {
        expect(mask('postcode: SW1A 1AA, post code EC1A1BB')).toBe('postcode: SW1A XXX, post code EC1AXXX');
        expect(mask({ postCode: 'M1 1AE', sortCode: '12-34-56' })).toEqual({ postCode: 'M1 XXX', sortCode: 'XX-XX-56' });
        expect(mask('room SW1A 1AA, version 12-34-56')).toBe('room SW1A 1AA, version 12-34-56');
    });
});

describe('EU detectors', () => {
    it('masks Spanish DNI and NIE numbers with the right check letter', () => {
        expect(mask('DNI 12345678Z, NIE X1234567L')).toBe('DNI 1XXXXXXXZ, NIE XXXXXXXXL');
        expect(mask('SKU 12345678A')).toBe('SKU 12345678A');
    });

    it('masks Italian fiscal codes with the right check letter', () => {
        expect(mask('cf RSSMRA85T10A562S')).toBe('cf RSSXXXXXXXXXXXXS');
        expect(mask('cf RSSMRA85T10A562T')).toBe('cf RSSMRA85T10A562T');
    });

    it('masks French NIR, Dutch BSN and Polish PESEL next to their labels or fields', () => {
        expect(mask('nir: 2 84 12 76 451 089 93')).toBe('nir: 2 XX XX XX XXX XXX 93');
        expect(mask({ bsn: '111222333', pesel: '44051401359' })).toEqual({ bsn: 'XXXXXXX33', pesel: 'XXXXXXXXX59' });
        expect(mask('order 111222333, ref 44051401359')).toBe('order 111222333, ref 44051401359');
    });

    it('selects the regions by group', () => {
        const ukOnly = createMasker({ detectors: ['UK'] });
        expect(ukOnly('AB123456C 12345678Z')).toBe('ABXXXXXXC 12345678Z');
        const euOnly = createMasker({ detectors: ['EU'] });
        expect(euOnly('AB123456C 12345678Z')).toBe('AB123456C 1XXXXXXXZ');
    });

    it('leaves getUpdateLogData as it was', () => {
        expect(getUpdateLogData('DNI 12345678Z NI AB123456C')).toBe('DNI 12345678Z NI AB123456C');
    });
});

describe('validators', () => {
    it('accept valid numbers and reject a changed digit', () => {
        expect([isValidNhsNumber('943 476 5919'), isValidNhsNumber('943 476 5918')]).toEqual([true, false]);
        expect([isValidSpanishId('12345678Z'), isValidSpanishId('X1234567L'), isValidSpanishId('12345678A')]).toEqual([true, true, false]);
        expect([isValidItalianFiscalCode('RSSMRA85T10A562S'), isValidItalianFiscalCode('RSSMRA85T10A562T')]).toEqual([true, false]);
        expect([isValidFrenchNir('2 84 12 76 451 089 93'), isValidFrenchNir('2 84 12 76 451 089 94')]).toEqual([true, false]);
        expect([isValidDutchBsn('111222333'), isValidDutchBsn('111222334')]).toEqual([true, false]);
        expect([isValidPesel('44051401359'), isValidPesel('44051401358')]).toEqual([true, false]);
    });

    it('handle Corsican NIR department codes', () => {
        // 2A is counted as 19 for the key
        let rest = 0;
        for (const digit of '1850519123456') rest = (rest * 10 + Number(digit)) % 97;
        const key = String(97 - rest).padStart(2, '0');
        expect(isValidFrenchNir(`1 85 05 2A 123 456 ${key}`)).toBe(true);
    });
});
