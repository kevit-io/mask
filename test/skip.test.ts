import { describe, expect, it } from 'vitest';
import { DETECTORS, DetectorName } from '../src/core/detectors';
import { canMatch, countDigits } from '../src/core/engine';

// Each detector's `needs` lets the engine skip its pattern on text that can't
// match. If `needs` were stricter than the pattern, real values would silently
// stay unmasked, so check that every match, on its own, passes the skip check.
// Samples include the shortest values each pattern accepts.
const SAMPLES: Record<DetectorName, string[]> = {
    privateKey: ['-----BEGIN PRIVATE KEY-----a-----END PRIVATE KEY-----', '-----BEGIN RSA PRIVATE KEY-----\nab\n-----END RSA PRIVATE KEY-----'],
    urlCredentials: ['ab://:p@', 'postgres://admin:s3cr3t@'],
    apiKey: ['AKIAIOSFODNN7EXAMPLE', 'xoxb-abcdefghij', 'sk_live_abcdefghij', 'sk-abcdefghijabcdefghij', `ghp_${'a'.repeat(36)}`, `AIza${'a'.repeat(35)}`],
    bearerToken: ['Bearer abcdefgh', 'Basic abcdefgh', 'Token abcdefgh=='],
    jwt: ['eyJabcde.abcde.', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig'],
    ukNino: ['AB123456C', 'AB 12 34 56 C'],
    ukNhsNumber: ['9434765919', '943 476 5919'],
    ukPostcode: ['M11AE', 'SW1A 1AA', 'GIR 0AA', 'GIR0AA'],
    ukSortCode: ['123456', '12-34-56'],
    esDni: ['12345678Z', 'X1234567L', 'X1234567-L'],
    itFiscalCode: ['RSSMRA85T10A562S', 'RSSMRAURTMLARSNL'],
    frNir: ['2 84 12 76 451 089 93', '185052A12345678', '1 85 05 2B 123 456 78'],
    nlBsn: ['111222333'],
    plPesel: ['44051401359'],
    gstin: ['27AAPFU0939F1ZV', '27AAPFU0939FAZV'],
    aadhaar: ['234123412346', '2341 2341 2346'],
    mobile: ['9833316908', '98333 16908', '+91 983 331 6908', '+91 22 2345 6789', '09833316908', '91-98333-16908'],
    landlineIN: ['080-26554321', '022 2345 6789', '0281-2451234'],
    phone: ['+44 20 7946 0958', '+1 (415) 555-2671', '+3531234567'],
    email: ['a@b.co', 'josé@exämple.com'],
    upi: ['ab@cd', 'john.doe@okaxis'],
    pan: ['ABBPG6789L', 'abbpg6789l'],
    drivingLicenseIN: ['MH1220110012345', 'MH-12 2011 0012345'],
    voterId: ['ABC1234567'],
    dob: ['1/1/1990', '1990-1-1', '1May1990', '1.1.1990', '1st January, 1990', 'Jan 1, 1990', '1990-01-01T00:00:00.000Z'],
    pinCode: ['360001'],
    passport: ['A2190457'],
    ipAddress: ['1.1.1.1', '192.168.1.1'],
    ipv6: ['::1', 'fe80::1', 'fe80::a', '::ffff:1.2.3.4', '2001:0db8:85a3::8a2e:0370:7334'],
    ssn: ['123-45-6789', '123456789', '123 45 6789'],
    creditCard: ['4111111111111111', '4111 1111 1111 1111', '378282246310005'],
    driversLicense: ['A1234567'],
    ifsc: ['SBIN0001234', 'HDFC0ABCDEF'],
    bankAccount: ['123456789', '123456789012345678'],
    iban: ['NO9386011117947', 'GB82WEST12345698765432', 'AB12ABCDEFGHIJK'],
    tin: ['987-65-4321'],
    healthInsurance: ['H123456789'],
    employeeId: ['AB123', 'EMP12345'],
    url: ['?a=b', '&token=abc'],
    macAddress: ['00:1A:2B:3C:4D:5E', 'aa-bb-cc-dd-ee-ff'],
    geoCoordinates: ['1.1,2.2', '37.7749, -122.4194'],
    username: ['abc', 'johndoe'],
    socialMediaHandle: ['@a', '@john.doe'],
    personName: ['J', 'John Doe'],
    address: ['abc', '12 MG Road'],
    filePath: ['/a/b', '/home/user/file.txt'],
    timestamp: ['T14:30:00'],
};

/** Small deterministic random generator, so a failure can be repeated. */
const random = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
};

describe('the skip check never skips text that would match', () => {
    for (const detector of DETECTORS) {
        it(detector.name, () => {
            const patterns = [detector.pattern, detector.contextPattern].filter((p): p is RegExp => !!p);
            const next = random(42);
            const check = (text: string) => {
                let found = 0;
                for (const pattern of patterns) {
                    for (const match of text.match(pattern) ?? []) {
                        found += 1;
                        // Some patterns find more than the mask accepts (a landline with too few digits); only masked values count.
                        const changes = match.replace(pattern, (...args: any[]) => detector.mask(args[0], '#', args.slice(1, -2))) !== match;
                        if (changes) {
                            expect(canMatch(detector, match, countDigits(match)), match).toBe(true);
                        }
                    }
                }
                return found;
            };
            for (const sample of SAMPLES[detector.name]) {
                expect(check(sample), `"${sample}" should match`).toBeGreaterThan(0);
                // Shortened and shuffled variants look for shorter matches than the samples.
                for (let i = 0; i < 300; i++) {
                    const chars = sample.slice(0, 80).split('');
                    for (let edits = 1 + Math.floor(next() * 4); edits > 0; edits--) {
                        const at = Math.floor(next() * chars.length);
                        if (next() < 0.6) chars.splice(at, 1);
                        else chars[at] = chars[Math.floor(next() * chars.length)];
                    }
                    check(chars.join(''));
                }
            }
        });
    }
});
