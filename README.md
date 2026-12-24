@kevit/mask
-----------

## Description
This is a small utility that helps mask sensitive information from logs, databases, or practically anywhere.

It exposes simple functions that accept a string, an object or an array and replace sensitive data with masked data. Objects keep their keys and shape: only values are masked, and the input is never mutated.

- Hides passwords, tokens, API keys and other secrets by field name
- Detects Indian (Aadhaar, PAN, GSTIN, UPI, IFSC, voter ID, driving licence, mobile, PIN code), US (SSN, TIN) and EU (IBAN) identifiers, plus emails, international phone numbers, cards (including American Express), IPv4 and IPv6 addresses, JWTs, API keys, private keys and passwords in connection strings
- Checks card, Aadhaar and IBAN check digits to avoid masking lookalike numbers
- Works with CommonJS and ES modules, in Node.js and the browser, with TypeScript types and no dependencies
- Ready-made add-ons for pino, Fastify, winston, Express, NestJS, Axios and Mongoose, and a command that masks log files

This can be used inside various hooks such as Mongoose hooks, Express middlewares, in the frontend before rendering data, or before sending data back to the backend.

## Installation
```bash
npm install @kevit/mask
```

## Quick start: createMasker
`createMasker` builds a reusable masker with its own settings. Create it once and use it everywhere: in logger hooks, Express middleware, Mongoose hooks or the frontend.

```ts
import { createMasker } from '@kevit/mask';   // or: const { createMasker } = require('@kevit/mask');

const mask = createMasker();

mask({
  user: { email: 'abc@xyc.com', mobile: '9833316908', aadhaar: '234123412346' },
  password: 'hunter2',
  authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.sig',
  card: '4111 1111 1111 1111',
  orderId: '784512',
  createdAt: 1734530000000,
});

/* Output
{
  user: { email: 'XXXXXX@XXX.XX', mobile: '9833XXXX08', aadhaar: 'XXXXXXXX2346' },
  password: '********',
  authorization: '********',
  card: '4111 XXXX XXXX 1111',
  orderId: '784512',              // ordinary numbers are left alone
  createdAt: 1734530000000
}
*/
```

### What createMasker does differently
- **Sensitive fields are always hidden.** Values of fields such as `password`, `secret`, `accessToken`, `apiKey`, `authorization`, `cookie`, `session`, `otp`, `pin`, `cvv` and `credentials` are replaced with `********`, whatever they contain, including everything nested inside them. Header-style names such as `x-api-key`, `set-cookie` and `session-id` count too, while counters such as `max_tokens` are left alone. See `DEFAULT_SENSITIVE_KEYS`.
- **Secrets written in plain words are hidden too:** `password is hunter2` and `otp 482913` become `password is ********` and `otp ********`, while messages such as `password is required` stay as they are.
- **Secrets inside text are hidden.** In a log line or a stringified JSON body, the value after a sensitive label is replaced: `password=hunter2` becomes `password=********`, `{"token":"abc"}` becomes `{"token":"********"}` (JSON stays valid) and `Authorization: Bearer abc…` becomes `Authorization: Bearer ********`.
- **Generic formats need context.** Any 6-digit number looks like a PIN code, and any 9–18 digits look like a bank account. These detectors (PIN code, bank account, passport, driver's licence, date of birth, TIN, health insurance, employee ID, username) only run on fields with a matching name (`pincode`, `accountNumber`, `passportNo`, `dob`, …) or on text after a matching label (`pincode: 360001`, `passport J8369854`, `account number is 1234567890`). Order IDs, prices and timestamps stay readable.
- **Check digits are validated.** Card numbers (Luhn), Aadhaar numbers (Verhoeff), IBANs (mod-97), IPv4 addresses and SSNs are only masked when they are valid, so `1234 5678 9012 3456` is left alone.
- **More secrets are detected:** bearer tokens, JWTs, UPI IDs, GSTINs, IFSC codes, Indian driving licences, voter IDs (on matching fields and labels) and international phone numbers.
- **Codes stay readable.** A 10-digit number inside a code such as `INV-9876543210` or `ORDER_9876543210` is not masked as a mobile number.
- **Common ways of writing a value are covered.** Indian numbers may be grouped (`98333 16908`, `+91 983 331 6908`, `+91 22 2345 6789`). Next to a matching field name or label, SSNs may have no dashes (`ssn 123456789`) and dates of birth may name the month or use dots (`born on 1 Jan 1990`, `DOB: 01.01.1990`).

### Options
```ts
const mask = createMasker({
  detectors: ['IN', 'common'],          // groups and/or detector names; default: 'default' (everything except opt-in detectors)
  keys: ['customerNote', /^x-api-/i],   // extra fields to hide completely
  defaultKeys: true,                    // keep the built-in sensitive field list (default true)
  maskChar: '*',                        // replaces X in masks (default 'X')
  validate: true,                       // only mask values with valid check digits (default true)
  redactWith: '[REDACTED]',             // text for hidden fields (default '********')
  custom: [
    { name: 'orderId', pattern: /ORD-\d+/g, replace: 'ORD-****' },
  ],
  paths: ['user.cards[*].cvv', '**.securityAnswer'],  // hide these values wherever the path matches
  remove: ['debug', 'user.internal'],   // leave these out of the result altogether
  maskStyle: 'partial',                 // 'partial' (default), 'full', 'fixed' or 'hash'
  hashSalt: process.env.MASK_SALT,      // secret for maskStyle 'hash'
});
```

| Option | Default | Description |
|---|---|---|
| `detectors` | `['default']` | Detector names, groups `'IN'`, `'US'`, `'UK'`, `'EU'`, `'common'`, `'personal'`, `'default'` (every detector that isn't opt-in) or `'all'` |
| `keys` | `[]` | Extra field names (strings ignore case, `-` and `_`) or regular expressions (tested against the name as written and without `-` and `_`) |
| `defaultKeys` | `true` | Include `DEFAULT_SENSITIVE_KEYS` |
| `maskChar` | `'X'` | Single character used in masks |
| `validate` | `true` | Skip values that fail their check-digit or range check |
| `redactWith` | `'********'` | Replacement for values of sensitive fields |
| `custom` | `[]` | Your own `{ name, pattern, replace }` rules, run after the built-in detectors. Look-arounds and `$1`/`$<name>` replacements work as in `String.prototype.replace` |
| `paths` | `[]` | Paths whose whole value is hidden: `user.password`, `cards[*].number` (any index), `*.ssn` (any one key), `**.token` (any depth) |
| `remove` | `[]` | Paths left out of the result, in the same syntax |
| `maskStyle` | `'partial'` | `'partial'` keeps a few characters (`9833XXXX08`), `'full'` masks every letter and digit (`XXXXXXXXXX`), `'fixed'` hides the length too (`********`), `'hash'` gives `[mobile:3f9c…]`, the same for the same value, so you can match log lines without seeing the value. URL query values, connection-string passwords, bearer tokens and private keys always use their own mask |
| `hashSalt` | `''` | Secret mixed into hashes. Phone numbers and similar short values can be found by hashing every possibility, so set this when you use `'hash'` |

| Group | Detectors |
|---|---|
| `IN` | `aadhaar`, `pan`, `gstin`, `upi`, `ifsc`, `voterId`, `drivingLicenseIN`, `mobile`, `landlineIN`, `pinCode`, `passport` |
| `US` | `ssn`, `tin`, `driversLicense`, `healthInsurance` |
| `UK` | `ukNino` (National Insurance number, `AB 12 34 56 C` → `AB XX XX XX C`), `ukNhsNumber`, `ukPostcode` (`SW1A 1AA` → `SW1A XXX`), `ukSortCode` |
| `EU` | `iban`, `esDni` (Spanish DNI and NIE), `itFiscalCode` (Italian codice fiscale), `frNir` (French social security number), `nlBsn` (Dutch BSN), `plPesel` (Polish PESEL) |
| `personal` (opt-in) | `personName` (fields such as `name`, `fullName`, `customerName`, and labels such as `full_name:`; `John Doe` → `J*** D**`), `address` (`address`, `street`, `shippingAddress`, …; `12 MG Road` → `XX XX XXXX`). Turn it on with `detectors: ['default', 'personal']` |
| `common` | `privateKey`, `urlCredentials`, `apiKey`, `email`, `phone`, `creditCard`, `bankAccount`, `ipAddress`, `ipv6`, `macAddress`, `url`, `jwt`, `bearerToken`, `geoCoordinates`, `dob`, `employeeId`, `username`, `socialMediaHandle` (+ opt-in `filePath`, `timestamp`) |

### Report what was masked
`withReport` returns the masked data and a list of what was found and where, which is useful for audits (GDPR, India's DPDP Act):
```ts
const { result, findings } = createMasker().withReport({
  user: { email: 'abc@xyc.com', phones: ['9833316908'] },
  password: 'hunter2',
});
// findings:
// [
//   { type: 'email',  path: 'user.email',     count: 1 },
//   { type: 'mobile', path: 'user.phones[0]', count: 1 },
//   { type: 'key',    path: 'password',       count: 1 }
// ]
```

### Validators
The check-digit validators are exported too: `isValidCardNumber`, `isValidAadhaar`, `isValidIBAN`, `isValidIPv4`, `isValidIPv6`, `isValidSSN`, `isValidNhsNumber`, `isValidSpanishId`, `isValidItalianFiscalCode`, `isValidFrenchNir`, `isValidDutchBsn` and `isValidPesel`.

## Logger and framework add-ons
Each add-on takes an optional masker (from `createMasker`, or `getUpdateLogData`) and uses `createMasker()` by default. They don't import the libraries they work with, so the package still has no dependencies.

### pino
Masks the object you log and the message. Errors stay Errors, with their message and stack masked.
```ts
import pino from 'pino';
import { pinoMaskOptions } from '@kevit/mask';

const logger = pino({ ...pinoMaskOptions(), level: 'info' });
logger.info({ user: { email: 'abc@xyc.com' }, password: 'hunter2' }, 'login for 9833316908');
// {"level":30,...,"user":{"email":"XXXXXX@XXX.XX"},"password":"********","msg":"login for 9833XXXX08"}
```

### Fastify
Fastify logs with pino, so the same options work. Its request and response lines are masked too (`url: '/login?token=***'`).
```ts
import Fastify from 'fastify';
import { pinoMaskOptions } from '@kevit/mask';

const app = Fastify({ logger: pinoMaskOptions() });
```

### winston
Masks every field of a log entry except `level`. Put it after `format.splat()` and before the format that writes the line.
```ts
import winston from 'winston';
import { winstonMaskFormat } from '@kevit/mask';

const logger = winston.createLogger({
  format: winston.format.combine(winston.format.splat(), winstonMaskFormat(), winston.format.json()),
  transports: [new winston.transports.Console()],
});
```

### Express request logging
`requestLogger` logs each request once its response has finished, with the URL, query, params, headers and body masked. `maskRequest(req)` returns the same masked entry if you'd rather log it yourself.
```ts
import { requestLogger } from '@kevit/mask';

app.use(express.json());
app.use(requestLogger({ log: (entry) => logger.info(entry) }));
// { method: 'POST', url: '/login?token=***', body: { email: 'XXXXXX@XXX.XX', password: '********' },
//   headers: { authorization: '********', ... }, statusCode: 201, durationMs: 5, ... }
```
Options: `log` (default `console.info`), `mask`, `headers: false` and `body: false` to leave those out.

### NestJS
`MaskingNestLogger` masks every message before passing it on to Nest's own logger. With the Express platform, `requestLogger` works as middleware too.
```ts
import { ConsoleLogger } from '@nestjs/common';
import { MaskingNestLogger, requestLogger } from '@kevit/mask';

const app = await NestFactory.create(AppModule, { logger: new MaskingNestLogger(new ConsoleLogger()) });
app.use(requestLogger({ log: (entry) => Logger.log(entry, 'HTTP') }));
```

### Axios
`axiosMaskInterceptors` logs every outgoing call with its URL, headers and bodies masked, and returns a function that removes the interceptors. Axios errors carry the request's headers, including `Authorization`, so log `maskAxiosError(error)` instead of the error itself.
```ts
import axios from 'axios';
import { axiosMaskInterceptors, maskAxiosError } from '@kevit/mask';

axiosMaskInterceptors(axios, { log: (entry) => logger.info(entry) });
try {
  await axios.get(url);
} catch (error) {
  logger.error(maskAxiosError(error));
}
```

### Mongoose
Adds `doc.toMaskedJSON()`. With `toJSON: true` (or `toObject: true`) it also masks that output, after any transform the schema already has, so API responses are masked too.
```ts
import { mongooseMaskPlugin } from '@kevit/mask';

userSchema.plugin(mongooseMaskPlugin, { toJSON: true });
JSON.stringify(user); // {"email":"XXXXXX@XXX.XX","password":"********",...}
```

## Masking streams
`createMaskStream` is a Node.js Transform stream that masks text line by line, so large log files and live pipes never have to fit in memory. Like the command-line tool, it masks JSON lines field by field and other lines as text.
```javascript
const fs = require('fs');
const { pipeline } = require('stream/promises');
const { createMaskStream } = require('@kevit/mask');

await pipeline(fs.createReadStream('app.log'), createMaskStream(), fs.createWriteStream('app.masked.log'));
```
It takes every `createMasker` option, plus `mask` (a masker of your own, or `getUpdateLogData`), `text: true` (don't parse JSON lines) and `maxLineLength` (default 1,048,576 characters; a longer line is masked and written without waiting for its end). It keeps `\r\n` line endings and needs Node.js 20.16 or later.

`createWebMaskStream` does the same as a web `TransformStream`, for browsers, Deno, Bun and edge runtimes:
```javascript
const masked = response.body.pipeThrough(createWebMaskStream({ detectors: ['IN', 'common'] }));
```

## Masking log files from the command line
The package includes a `mask` command. It reads files or standard input and prints them masked. Lines that are JSON objects or arrays are masked field by field, so `"password"` fields are hidden too; other lines are masked as text.
```bash
npx @kevit/mask app.log > app.masked.log
kubectl logs my-pod | npx @kevit/mask --detectors default,personal
npx @kevit/mask --style hash --salt "$MASK_SALT" app.log
```
Options: `--detectors <list>`, `--style <partial|full|fixed|hash>`, `--salt <secret>` (or `MASK_HASH_SALT`), `--mask-char <c>`, `--legacy` (use `getUpdateLogData`), `--text` (don't parse JSON lines) and `--help`.

## getUpdateLogData and the individual functions
`getUpdateLogData` and the `updateMaskedX` functions are kept for existing users and behave as before. They mask every value that matches a format, without check-digit validation or field-name context. `getUpdateLogData` also hides sensitive fields such as `password` and `token`.

### Example with JSON data:
```ts
import { getUpdateLogData } from '@kevit/mask';

const data = {
    "name": "John Doe",
    "email": "abc@xyc.com",
    "mobile": "9833316908",
    "aadhar": "123456789012",
    "dob": "01/01/1990",
    "pancard": "ABBPG6789L",
    "passportNumber": "A2190457",
    "pincode": "360001",
    "ssn": "123-45-6789",
    "creditCard": "1234-5678-9876-5432",
    "iban": "GB82WEST12345698765432",
    "tin": "987-65-4321",
    "healthInsuranceNumber": "H123456789",
    "employeeId": "EMP12345",
    "ipAddress": "192.168.1.1",
    "url": "https://example.com?token=abc123",
    "macAddress": "00:1A:2B:3C:4D:5E",
    "geoCoordinates": "37.7749,-122.4194",
    "username": "johndoe",
    "socialMediaHandle": "@johndoe",
    "filePath": "/home/user/documents/file.txt",
    "timestamp": "2025-05-09T14:30:00Z"
};

const result = getUpdateLogData(data);
console.log(result);

/* Output
{
  name: 'John Doe',
  email: 'XXXXXX@XXX.XX',
  mobile: '9833XXXX08',
  aadhar: 'XXXXXXXX9012',
  dob: 'XX/XX/XXXX',
  pancard: 'AXXXXXXXXL',
  passportNumber: 'A2XXXX57',
  pincode: '3XXXX1',
  ssn: 'XXX-XX-XXXX',
  creditCard: '1234-XXXX-XXXX-5432',
  iban: 'GB82XXXXXXXXXXXXXX5432',
  tin: 'XXX-XX-XXXX',
  healthInsuranceNumber: 'HXXXXXXXXX',
  employeeId: 'EMPXXXXX',
  ipAddress: '192.***.***.1',
  url: 'https://example.com?token=***',
  macAddress: '00:1A:2B:3C:4D:XX',
  geoCoordinates: '37.****,-122.****',
  username: 'j*******e',
  socialMediaHandle: '@******',
  filePath: '/***/documents/***.txt',
  timestamp: '2025-05-09T**:**:**Z'
}
*/
```

Nested objects and arrays are masked too, and so are Maps, Sets, Errors and Buffers that hold text. Circular references come back as `"[Circular]"` and anything nested more than 1000 levels deep as `"[Too deep]"`, so masking never throws. Numbers are masked as text: a number that matches a pattern (for example a 10-digit mobile number stored as a number) comes back as a masked string, and other numbers, booleans and `null` are left as they are.

### Example with string data:
```ts
import { getUpdateLogData } from '@kevit/mask';

const data = `This is a multi-line string containing the following values:
    name: John Doe
    email: abc@xyc.com
    mobile: 9833316908
    aadhar: 123456789012
    pancard: ABBPG6789L
    ssn: 123-45-6789
    creditCard: 1234-5678-9876-5432
    username: johndoe
    url: https://example.com/page?token=abc123&a=1
`;

console.log(getUpdateLogData(data));

/* Output
This is a multi-line string containing the following values:
    name: John Doe
    email: XXXXXX@XXX.XX
    mobile: 9833XXXX08
    aadhar: XXXXXXXX9012
    pancard: AXXXXXXXXL
    ssn: XXX-XX-XXXX
    creditCard: 1234-XXXX-XXXX-5432
    username: j*******e
    url: https://example.com/page?token=***&a=***
*/
```

### Masking a single kind of data
Every masker can be imported on its own:
```ts
import { updateMaskedEmailId, updateMaskedCustom } from '@kevit/mask';

updateMaskedEmailId({ contact: 'abc@xyc.com' }); // { contact: 'XXXXXX@XXX.XX' }
updateMaskedCustom('order ORD-12345', /ORD-\d+/g, 'ORD-*****'); // 'order ORD-*****'
```

## The functions we are providing

| Function Name | Masks | Example |
|---|---|---|
| updateMaskedAdharaCardNumber | 12-digit Aadhaar numbers | `123456789012` → `XXXXXXXX9012` |
| updateMaskedDob | Dates of birth (DD/MM/YYYY, YYYY-MM-DD, …) | `01/01/1990` → `XX/XX/XXXX` |
| updateMaskedEmailId | Email addresses | `abc@xyc.com` → `XXXXXX@XXX.XX` |
| updateMaskedMobileNumber | 10-digit mobile numbers starting with 6–9, with or without `+91`, `91` or `0` in front, together or grouped (`98333 16908`); any 10-digit number after `+91` | `9833316908` → `9833XXXX08` |
| updateMaskedPanCard | PAN card numbers | `ABBPG6789L` → `AXXXXXXXXL` |
| updateMaskedPassportNumber | Passport numbers (one letter, 7 digits) | `A2190457` → `A2XXXX57` |
| updateMaskedPinCode | 6-digit PIN codes | `360001` → `3XXXX1` |
| updateMaskedSSN | Social Security Numbers | `123-45-6789` → `XXX-XX-XXXX` |
| updateMaskedCreditCard | Credit card numbers | `1234-5678-9876-5432` → `1234-XXXX-XXXX-5432` |
| updateMaskedDriversLicense | Driver's licence numbers (one letter, 7 digits) | `A1234567` → `AXXXXXXX` |
| updateMaskedBankAccount | Bank account numbers (9–18 digits) | `1234567890123456` → `123XXXXXXXXX3456` |
| updateMaskedIBAN | IBANs | `GB82WEST12345698765432` → `GB82XXXXXXXXXXXXXX5432` |
| updateMaskedTIN | Taxpayer Identification Numbers | `987-65-4321` → `XXX-XX-XXXX` |
| updateMaskedHealthInsuranceNumber | Health insurance numbers (one letter, 9 digits) | `H123456789` → `HXXXXXXXXX` |
| updateMaskedEmployeeID | Employee IDs (2–4 capitals, 3–6 digits) | `EMP12345` → `EMPXXXXX` |
| updateMaskedIPAddress | IPv4 addresses | `192.168.1.1` → `192.***.***.1` |
| updateMaskedURL | URL query parameter values | `?token=abc123` → `?token=***` |
| updateMaskedMACAddress (alias updateMaskedMacAddress) | MAC addresses | `00:1A:2B:3C:4D:5E` → `00:1A:2B:3C:4D:XX` |
| updateMaskedGeoCoordinates | Latitude,longitude pairs | `37.7749,-122.4194` → `37.****,-122.****` |
| updateMaskedUsername | Every word of 3+ characters (use on username values) | `johndoe` → `j*******e` |
| updateMaskedSocialMediaHandle | Social media handles | `@johndoe` → `@******` |
| updateMaskedFilePath | Unix file paths | `/home/user/documents/file.txt` → `/***/documents/***.txt` |
| updateMaskedTimestamp | Time part of ISO timestamps | `2025-05-09T14:30:00Z` → `2025-05-09T**:**:**Z` |
| updateMaskedCustom | Your own regular expression | `updateMaskedCustom(data, /ORD-\d+/g, 'ORD-***')` |
| getUpdateLogData | All of the above except usernames in free text and custom patterns | |

### How getUpdateLogData decides
- Values of sensitive fields (`password`, `accessToken`, `apiKey`, `otp`, … see `DEFAULT_SENSITIVE_KEYS`) are replaced with `********`, and so are values after those labels inside text, such as `password=hunter2`.
- Other masking is based on the shape of a value, not on the field name. A 12-digit number is masked as an Aadhaar number wherever it appears.
- Usernames are the exception: only values of `username`, `user_name` and `login` fields, and text such as `username: johndoe`, are masked as usernames. Other words are left alone.
- Some formats are identical, so the first matching rule wins. A driver's licence such as `A1234567` has the same format as a passport number and is masked as `A1XXXX67`. A 16-digit bank account number looks like a card number and is masked as `1234XXXXXXXX3456`. To mask these exactly, use `createMasker`, which uses field names to tell them apart, or call the individual function on the field.

## Upgrading from 1.x to 2.0.0
The full list of changes in each version is in [CHANGELOG.md](CHANGELOG.md).

2.0.0 adds `createMasker` and keeps every 1.x function, but three changes can affect existing code:

- **`getUpdateLogData` hides more.** Values of sensitive fields (`password`, `accessToken`, `apiKey`, `x-api-key`, `set-cookie`, `otp`, … see `DEFAULT_SENSITIVE_KEYS`) become `********`, and so do values after those labels inside text, such as `password=hunter2` or `{"token":"abc"}`. In 1.x they were left as they were. If a test or log parser expects the old output, update it.
- **Only the package root can be imported.** The new `exports` map means deep imports such as `@kevit/mask/lib/helper/mask.helper` no longer resolve. Import from `@kevit/mask` instead; every function is exported there.
- **ES module build.** `import` now loads `lib/index.mjs` and `require` loads `lib/index.js`. Both export the same functions.

Running the published package needs no particular Node.js version. Building and testing the repository needs Node.js 22.18 or later.

## Development
Building and running the tests needs Node.js 22.18 or later. The published package itself has no runtime dependencies and runs on any current Node.js version and in browsers.
```bash
npm install
npm run typecheck   # type-check src and tests
npm test            # run the test suite
npm run build       # build lib/ (CommonJS + ESM + types)
npm run test:dist   # load the built package through require and import
```
