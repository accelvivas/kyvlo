# KYVLO personal-use feature completion audit

Scope is the existing Expo SDK 58 app and its local data. This checkpoint is for private use. The [device QA plan](../device-qa.md) remains the source for physical Android and iOS scenarios.

## Inspection checklist before changes

| Feature | Initial classification | Evidence |
| --- | --- | --- |
| Professional, Social, Gaming | COMPLETE | Persona field groups cover name, role, phone, email and portfolio where applicable, the eight supported social presets, and separate Discord username and numeric ID. Migrations seed one row per persona. Card tests cover independent persistence, link selection, escaped vCard 3.0 and QR decoding. My Cards refreshes on focus and retains the active deck index after editing. |
| Direct-link review | BUG FOUND | Persona links use `SafeLinkModal`, but `QRCardDisplay.tsx` uses a separate native alert and opener. |
| Vertical deck and cross-phone QR | NEEDS DEVICE VERIFICATION | Gesture/order utilities and vector quiet-zone fixtures exist. Native swipe, scanner compatibility and exact brightness restoration require device evidence. |
| Vault CRUD and pinning | COMPLETE | Add, delete, category/search, pin cap and logo assignment are connected to repository operations. SQLite tests cover restarts, cleanup, pin races and protection. |
| Vault rename/content edit | NOT APPLICABLE | The current UI exposes logo assignment, pinning and deletion. General editing is not exposed. |
| Gallery Add QR controls | BUG FOUND | Gallery Preview and Save are disabled for any invalid draft. Validation messages appear only after attempting either action, stranding a decoded QR with a missing title or unconfirmed original. |
| Gallery decoder and preview | COMPLETE | Shared gallery flow checks local paths, supports crop/retry, reports zero/multiple/corrupt inputs, and gates original preservation through explicit public confirmation. Existing synthetic branded screenshots and rotate/crop tests cover representative inputs. Actual device gallery and camera remain pending. |
| Scan camera and gallery | NEEDS DEVICE VERIFICATION | Shared classification, scan ticket, focus and app-state gating, permission guidance and Scan Again are wired. Native permission, torch and background transitions need hardware. |
| Structured payment details toggle | BUG FOUND | The toggle changes unrelated wording in `ScanResult.tsx` without exposing record details or performing a supported payment operation. |
| Offline Contacts | COMPLETE | Create, update, delete, notes, tags, offline search, duplicate handling, safe link review and explicit OS export use existing repositories and adapters. A real export and denied permission are device checks. |
| Protected viewing and restart | NEEDS DEVICE VERIFICATION | Tests cover aborted auth, stale grants, missing secrets, opaque presentation and brightness leases. Actual auth, guard behavior and lifecycle transitions remain device checks. |
| QR pixel intro | NEEDS DEVICE VERIFICATION | Existing splash configuration and root overlay already use the original mark and a once-per-process guard. The previous 360px browser test covered the handoff and no tab replay. Native startup, splash and background behavior remain device checks. |

Confirmed defects and verification are recorded in the [bug fix register](bug-fix-register.md).

## Local verification

| Check | Result |
| --- | --- |
| `npm test` | 81/81 passed, up from 80 after adding one gallery regression. The existing card QR round-trip test also gained shared-opener assertions. |
| `npx tsc --noEmit`, `npx expo lint` | Passed |
| `npx expo-doctor` | 20/20 checks passed |
| `npx expo export --platform android --platform ios --output-dir .expo/feature-completion-native` | Both Metro bundles generated |
| Chrome on localhost Metro at 360 px | Saved a disposable Professional card, selected its portfolio, opened the Direct Link QR, verified query redaction, cancelled back to the QR and closed back to My Cards. No browser exceptions on the completed run. An earlier click attempt raced the primary-link sheet transition. |
| Real Android and iOS | NOT TESTED. No Android device listed by ADB, and no iOS runtime available on this host. |

No dependencies, schema changes, permissions or user data changes were introduced. The audit did not bypass the protected QR and public-image policies. Device-only gaps remain open for real-persona persistence across force quit, camera and torch, gallery and cross-phone decoding, native Contacts, biometric and capture behavior, brightness restoration, and the native splash.
