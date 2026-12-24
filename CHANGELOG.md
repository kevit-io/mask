# Changelog

All notable changes to `@kevit/mask` are listed here. The project follows [Semantic Versioning](https://semver.org/).

## 2.5.0 (2026-12-24)

### Fixed
- Indian mobile numbers written in groups are masked: `98333 16908`, `98333-16908`, and after `+91` any grouping (`+91 983 331 6908`). Landlines after `+91` (`+91 22 2345 6789`) are masked too. This also applies to `getUpdateLogData` and `updateMaskedMobileNumber`.
- `createMasker` masks SSNs without dashes (`123456789`, `123 45 6789`) in `ssn` and `socialSecurityNumber` fields and after those labels. SSNs with dashes are still masked anywhere.
- `createMasker` masks dates of birth with the month in words (`born on 1 Jan 1990`, `DOB: January 1st, 1990`) or with dots (`01.01.1990`) in date-of-birth fields and after their labels, and recognises the labels `birth date` and `born on`.
- US driver's licences are masked after the labels `license` and `licence` (`license: A1234567`). These labels never matched before.

### Changed
- Masking objects is 2 to 3 times faster: patterns are skipped on text that can't contain a match, and the rules for each field name are worked out once.
- `isValidSSN` accepts spaces between the groups, like the other validators.

## 2.4.0 (2026-12-24)

### Added
- `createMaskStream()`: a Node.js Transform stream that masks log files and pipes line by line, with JSON lines masked field by field. `createWebMaskStream()` does the same as a web `TransformStream`.
- `UK` group: `ukNino` (National Insurance number, masked anywhere), and `ukNhsNumber`, `ukPostcode` and `ukSortCode` on matching fields or labels.
- `EU` group: `esDni` (Spanish DNI and NIE) and `itFiscalCode` (Italian codice fiscale), masked anywhere when their check letter is right, and `frNir`, `nlBsn` and `plPesel` on matching fields or labels, with their check digits.
- Validators `isValidNhsNumber`, `isValidSpanishId`, `isValidItalianFiscalCode`, `isValidFrenchNir`, `isValidDutchBsn` and `isValidPesel`.

### Changed
- Labels written with a space or a dash where the field name has an underscore are now recognised: `pin code 360001` and `sort code 12-34-56` are masked like `pin_code` and `sort_code`.
- `getUpdateLogData` is unchanged: the new detectors are only in `createMasker`.

## 2.3.0 (2026-12-24)

### Added
- `landlineIN` detector (IN group) for Indian landline numbers with an STD code: `080-26554321` → `080-XXXXXX21`.
- Values written in plain words are hidden: `password is hunter2`, `otp is 482913`, `cvv 123` and `otp 482913`. Status messages such as `password is required` or `token is expired` are left alone.
- Labels for field-name detectors also work with a space, `no.`, `number` or `number is` instead of `:`: `passport J8369854`, `account no. 1234567890`, `account number is 1234567890`. Labels for detectors that match any word (username, name, address) still need `:` or `=`.

### Fixed
- npm scopes such as `@kevit/mask` and `@types/node` are no longer masked as social media handles. Dotted handles such as `@john.doe` are masked whole.
- Version numbers such as `v1.2.3.4`, `version 2.10.3.4` and `1.2.3.4.5` are no longer masked as IP addresses.
- Numbers starting with `+` that are too short for a phone number (`+12345678`) are no longer masked as international phone numbers.
- Two numbers inside a list of version numbers (`3.2.1.0, 1.2.3`) are no longer masked as coordinates.

## 2.2.0 (2026-12-21)

### Fixed
- Masking no longer throws on circular references (they become `"[Circular]"`) or BigInt values, and very deep objects stop at 1000 levels (`"[Too deep]"`) instead of overflowing the stack. This matters most inside logger hooks, where an error could break the request being logged.
- Maps and Sets keep their type and have their values masked, instead of coming back as `{}`. Errors come back as `{ name, message, stack }` with the text masked, instead of `{}`. Buffers that hold text are masked and stay Buffers.
- Aadhaar numbers written with spaces or dashes (`2341 2341 2346`) are masked.
- 15-digit American Express card numbers are masked.
- Email addresses with non-English letters (`josé@exämple.com`) are masked whole.
- In `createMasker`, ISO date-times in date-of-birth fields and after date-of-birth labels (`birthDate: '1990-01-01T00:00:00Z'`) are masked. Other timestamps stay readable.
- `pinoMaskOptions()` no longer turns `req` and `res` objects into `{}` when used with Fastify or pino-http. It now leaves them to `req`/`res` serializers, which it provides, and masks what they write.
- Passwords in connection strings and URLs (`postgres://admin:s3cr3t@db…`) are hidden instead of being garbled as an email address.

### Added
- `createMasker` options `paths` (hide values by path, with `[*]`, `*` and `**` wildcards) and `remove` (leave fields out of the result).
- `maskStyle`: `'full'`, `'fixed'` (hides the length) and `'hash'` (`[mobile:3f9c…]`, stable per value, with an optional `hashSalt`), besides the default `'partial'`.
- Add-ons: `MaskingNestLogger` for NestJS, `axiosMaskInterceptors()` and `maskAxiosError()` for Axios, and Fastify support through `pinoMaskOptions()`.
- A `mask` command (`npx @kevit/mask app.log`) that masks log files or standard input, parsing JSON lines field by field.
- An opt-in `personal` group with `personName` and `address` detectors for name and address fields and labels, and a `'default'` choice in `detectors` so you can write `['default', 'personal']`.
- New detectors, also used by `getUpdateLogData`: `apiKey` (AWS, GitHub, Stripe, OpenAI-style, Slack and Google keys, keeping their prefix), `privateKey` (PEM private keys), `urlCredentials` and `ipv6`. `isValidIPv6` is exported.

## 2.1.0 (2026-12-21)

### Added
- `createMasker` detects IFSC codes (`SBIN0001234` → `SBIN0XXXXXX`), Indian driving licence numbers (`MH12 20110012345` → `MH12 XXXXXXXX345`), voter IDs on matching fields and labels (`ABC1234567` → `AXXXXXX567`) and international phone numbers (`+44 20 7946 0958` → `+44 XX XXXX XX58`). They are in the `IN` and `common` groups.
- Add-ons for loggers and frameworks: `pinoMaskOptions()` for pino, `winstonMaskFormat()` for winston, `requestLogger()` and `maskRequest()` for Express, and `mongooseMaskPlugin` for Mongoose. They take any masker and add no dependencies.

### Fixed
- A 10-digit number inside a code such as `INV-9876543210` or `ORDER_9876543210` is no longer masked as a mobile number, in `createMasker` and `updateMaskedMobileNumber`. (`getUpdateLogData` still masks such numbers, as a bank account, because it doesn't use field names.)

## 2.0.0 (2026-12-21)

### Breaking changes
- `getUpdateLogData` now replaces the values of sensitive fields (`password`, `secret`, `accessToken`, `apiKey`, `authorization`, `cookie`, `session`, `otp`, `pin`, `cvv`, `credentials`, and header names such as `x-api-key` and `set-cookie`) with `********`. Values after those labels inside text, such as `password=hunter2` or `{"token":"abc"}`, are hidden too. In 1.x they were left in plain text.
- The package now has an `exports` map, so only `@kevit/mask` itself can be imported. Deep imports such as `@kevit/mask/lib/helper/mask.helper` no longer resolve.
- The package is published as both CommonJS (`lib/index.js`) and ES modules (`lib/index.mjs`).

See "Upgrading from 1.x to 2.0.0" in the README.

### Added
- `createMasker(options)`: a reusable masker with `detectors` (names or the country groups `IN`, `US`, `EU`, `common`), `keys`, `defaultKeys`, `maskChar`, `validate`, `redactWith` and `custom` rules.
- Field-name context: PIN codes, bank accounts, passports, driver's licences, dates of birth, TINs, health insurance numbers, employee IDs and usernames are only masked in matching fields or after matching labels, so order IDs, prices and timestamps stay readable.
- Check-digit validation in `createMasker`: Luhn for cards, Verhoeff for Aadhaar, mod-97 for IBANs, plus range checks for IPv4 and SSN. The validators are exported (`isValidCardNumber`, `isValidAadhaar`, `isValidIBAN`, `isValidIPv4`, `isValidSSN`).
- New detectors: bearer tokens, JWTs, UPI IDs and GSTINs.
- `masker.withReport(data)` returns the masked data and a list of what was masked and where.
- `DEFAULT_SENSITIVE_KEYS` and TypeScript types for the options are exported.

### Fixed
- Mobile numbers written with `+91`, `91` or `0` in front are masked.
- Custom rules with look-arounds mask correctly, and a rule is reported only when it changed the text.
- The email pattern no longer slows down on long unbroken strings (50,000 characters: about 400 ms before, 3 ms now).

### Development
- Built with tsup and type-checked with TypeScript 5. Building and testing need Node.js 22.18 or later; the published package has no dependencies.

## 1.1.1 (2026-12-18)
- Upgraded Vitest to 5 to clear the security advisories reported by `npm audit` (development dependency only).
- CI runs on Node.js 22 and 24.
- Fixed the `repository.url` warning shown by `npm publish`.

## 1.1.0 (2026-12-18)
- Objects and arrays are walked and only their values are masked. Keys are never changed, and the output is no longer broken JSON.
- All 24 maskers are exported from the package root, plus the `updateMaskedMacAddress` alias.
- Corrected the output of the passport, PIN code, credit card and IBAN maskers. Dates of birth no longer match ISO timestamps, and social handles no longer match email addresses.
- `getUpdateLogData` masks usernames only in `username`, `user_name` and `login` fields and labels.
- Numbers, booleans, `null` and `undefined` are returned unchanged by every masker.
- Large logs are masked much faster (450 KB: about 1.7 s before, 30 ms now).
- Added tests and CI.

## 1.0.5 (2025-05-09)
- Added maskers for IP addresses, URL query parameters, MAC addresses, geo-coordinates, usernames, social media handles, file paths, timestamps and custom patterns.

## 1.0.4 (2024-10-28)
- Added maskers for SSNs, credit cards, driver's licences, bank accounts, IBANs, TINs, health insurance numbers and employee IDs.

## 1.0.1 to 1.0.3 (2023-03-22 to 2023-04-04)
- Added functions to mask each kind of data on its own, updated mobile number masking and expanded the README.

## 1.0.0 (2023-02-22)
- First release: masking of Aadhaar, PAN, mobile numbers, emails, dates of birth, passport numbers and PIN codes.
