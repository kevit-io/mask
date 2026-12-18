@kevit/mask
-----------

## Description
This is a small utility that helps mask sensitive information from logs, databases, or practically anywhere.

It exposes simple functions that accept a string, an object or an array and replace sensitive data with masked data. Objects keep their keys and shape: only values are masked, and the input is never mutated.

This can be used inside various hooks such as Mongoose hooks, Express middlewares, in the frontend before rendering data, or before sending data back to the backend.

## Installation
```bash
npm install @kevit/mask
```

## Usage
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

Nested objects and arrays are masked too. Numbers are masked as text: a number that matches a pattern (for example a 10-digit mobile number stored as a number) comes back as a masked string, and other numbers, booleans and `null` are left as they are.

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
| updateMaskedMobileNumber | 10-digit mobile numbers starting with 6–9 | `9833316908` → `9833XXXX08` |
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
- Masking is based on the shape of a value, not on the field name. A 12-digit number is masked as an Aadhaar number wherever it appears.
- Usernames are the exception: only values of `username`, `user_name` and `login` fields, and text such as `username: johndoe`, are masked as usernames. Other words are left alone.
- Some formats are identical, so the first matching rule wins. A driver's licence such as `A1234567` has the same format as a passport number and is masked as `A1XXXX67`. A 16-digit bank account number looks like a card number and is masked as `1234XXXXXXXX3456`. To mask these exactly, call the individual function on the field.

## Development
Running the tests needs Node.js 22.12 or later. The published package itself has no runtime dependencies.
```bash
npm install
npm test        # run the test suite
npm run build   # compile to lib/
```
