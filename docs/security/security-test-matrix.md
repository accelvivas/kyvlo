# Security verification matrix

All automated cases use fixtures, temporary storage or fake native adapters. No personal data or device secrets were collected.

| Scenario | Evidence | Status |
| --- | --- | --- |
| Protected insert, replace, deletion, interrupted write, reopen and missing key | `tests/vault.test.cjs`, SQLite and memory adapter fixtures | PASS |
| Incorrect/cancelled/unsupported auth, stale promise, background and overlapping viewers | `tests/qr-viewer.test.cjs`, `tests/vault.test.cjs`, mocked auth and capture | PASS |
| Unsupported schemes, international host handling, invalid payment format, duplicate scan, oversized inputs, escaped Wi-Fi/vCard | `tests/protocols.test.cjs`, `tests/scanner.test.cjs`, no system open | PASS |
| Signed URL preview, copy eligibility, confirmed destination preservation | `tests/scanner.test.cjs`, a fake opener | PASS |
| Corrupt image, bounded decoding, cancelled picker/processing, cleanup failures and protected fallback | `tests/gallery.test.cjs`, `tests/vault.test.cjs`, adapter and synthetic image coverage | PASS |
| Route ID rejection, inaccessible records, malformed stored social JSON, duplicate contacts and literal searches, migration rollback | `tests/protocols.test.cjs`, `tests/contacts.test.cjs`, `tests/vault.test.cjs` | PASS |
| Android/iOS real biometric strengths, device lock and fallback, direct deep link, native screenshot/recording/app-switcher and missing image | [Device plan](../device-qa.md), no physical runtime available | NOT TESTED |
| Actual clipboard preview, OS Contacts denial/export, offline runtime/traffic, SecureStore backup/restore and reinstall | [Device plan](../device-qa.md), requires real target and test data | NOT TESTED |
| Dependency advisories | npm audit, one minimatch advisory chain, no High or Critical | OPEN |

## Command evidence

| Command | Observed result |
| --- | --- |
| `npm run test:scanner` | 12/12 passed |
| `npm test` | 80/80 passed |
| `npx tsc --noEmit` and `npx expo lint` | Passed |
| `npx expo-doctor` | 20/20 passed |
| `npm ls --depth=0` | Exit 0. Installed Expo `58.1.0`, Expo Router `58.0.33`, React Native `0.88.1`. |
| `npx expo config --type public --json` | Resolved SDK 58, `kyvlo` scheme, `com.kyvlo.app` on both platforms, SecureStore and SQLite plugins, and the Android audio and broad-storage blocks. |
| Targeted `rg -l` secret signature scan | No matches for selected private-key, GitHub token and AWS access-key patterns in source, assets, and app configuration. This was a limited signature check. |
| `npm audit --json` and `npm audit --omit=dev` | Exit 1, three moderate entries from the same tooling advisory chain. The chain remains when dev dependencies are omitted because Expo is a direct application dependency. |
| `npx expo export --platform android --platform ios --output-dir .expo/security-audit-native` | Both bundles generated. Local artifact `.expo/security-audit-native/metadata.json`. |
| `adb devices -l` | No connected devices listed. iOS runtime unavailable on the Windows host. |
