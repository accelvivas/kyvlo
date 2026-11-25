# QR protocols and URL safety

KYVLO exports vCard 3.0 for contact interoperability. RFC 2426 describes vCard 3.0. RFC 6350 specifies vCard 4.0. Wi-Fi payloads follow the de facto ZXing format. [RFC 2426](https://www.rfc-editor.org/info/rfc2426) · [RFC 6350](https://www.rfc-editor.org/info/rfc6350) · [ZXing Barcode Contents](https://github.com/zxing/zxing/wiki/Barcode-Contents)

## Utility API

Results discriminate on `status`. `VALID` carries `value`. `EMPTY`, `UNSUPPORTED`, `MALFORMED`, `OVER_LIMIT` and `DANGEROUS` carry a redacted message and an optional field identifier. Failure values contain no raw payload.

| API | Input and successful output | Validation and security contract |
| --- | --- | --- |
| `serializeVCard` | `VCard` → vCard 3.0 text | Requires FN and writes a five-component N. Escapes text, emits CRLF, folds at 75 UTF-8 octets without splitting Unicode characters, omits blank optional values. TEL, EMAIL, and web URL values are validated. |
| `parseVCard` | Payload → structured name, FN, TEL, EMAIL, URL and first NOTE | Accepts CRLF or LF, unfolds before parsing, rejects duplicate required properties, malformed structure and unsafe URLs. Supported contact fields with alternate encodings are `UNSUPPORTED`. Other well-formed properties are skipped. |
| `normalizeSocial` | Preset, handle and optional Discord ID → normalized handle and derived URL | Fixed hosts and encoded path components. LinkedIn, GitHub, Facebook, Messenger, Instagram, TikTok, Discord, and Steam. A Discord username remains visible without a link until a numeric ID is supplied. Persist handle and ID inputs when the editor is introduced. |
| `serializeWifiQr` | SSID, security, password and optional hidden flag → Wi-Fi text | Supports WPA, WPA2, WEP and open. Escapes field delimiters, quotes and backslash. A password is required for protected modes and prohibited for open mode. |
| `parseWifiQr` | Wi-Fi payload → decoded network and `sensitive` flag | Requires the double-semicolon terminator. Rejects duplicate fields, invalid escapes and unsupported modes. Password-bearing records are sensitive. |
| `isPasswordWifi` | Any payload → boolean | The vault also uses this conservative detector on malformed Wi-Fi text. It does not validate a network or expose its password. |
| `validateExternalUrl` | Candidate string → canonical target, host or recipient preview and risk | Only HTTP, HTTPS, single-recipient email and basic telephone numbers. Uses ASCII IDN preview, includes nondefault ports, and rejects credentials, ambiguous IPv4 aliases, unsafe characters and encoded scheme bypasses. Mail headers, extra recipients, and dialing commands are outside the allowlist. |
| `classifyQr` | Payload → VCARD, WIFI, URL or TEXT | Checks protocol envelopes first. Malformed protocol input retains its typed failure. Every accepted URL requires confirmation. Classification performs no external action. |

Generated vCards are capped at 1,024 UTF-8 bytes, Wi-Fi QRs at 512 bytes, scan input at 8,192 bytes, and external links at 2,048 bytes. These are product limits. Readability also depends on the future renderer, error correction, display size and camera.

## UI handoff

- Display a failure message next to its field when present. For dense vCards, offer to shorten the note or remove optional fields. Keep the preview opaque and the QR quiet zone white.
- The future confirmation sheet should display the canonical hostname and port or the exact recipient in high-contrast text. Flag HTTP and IDN separately, reserve glass for surrounding controls, and revalidate the target immediately before opening after a deliberate user action. A valid URL can still point to a malicious site or redirect.
- Keep Wi-Fi passwords and serialized payloads in transient memory until the protected vault path takes ownership. Keep them out of logs, navigation parameters, clipboard, and unprotected files.

## Test matrix

| Area | Automated coverage | Device verification |
| --- | --- | --- |
| vCard 3.0 | Unicode, five-part name, escaping, injection, CRLF, folding, size limits, required properties, unsafe URL field | Scan generated vCard on Android and iOS and verify Contacts import |
| Wi-Fi | Security modes, SSID and password escape round trips, hidden flag, malformed delimiters, secret classification | Verify Camera recognition and hidden network behavior on both platforms |
| Social | All eight URL mappings, duplicate @, encoded and literal path injection, Discord ID validation | Confirm selected destinations in the future confirmation UI |
| Classifier and URL | Protocol priority, typed failures, Unicode host preview, ports, recipients, percent escapes, credential and scheme denial | Confirm on-device previews and explicit approval once the open flow exists |

Run `npm.cmd run test:protocols` and `npm.cmd run test:vault`. Tests use synthetic values and make no network requests. Device checks remain unverified.
