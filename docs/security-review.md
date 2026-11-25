# KYVLO Phase 1 security review

## Scope and trust model

Source and lockfile review of the SDK 58 Expo Go project. This is a code review with automated regression checks. Standalone native manifests and live hardware behavior require a later verification pass.

Assets include QR strings and Wi-Fi passwords, payment and loyalty identifiers, contact and persona PII, imported photos, Vault titles and key references, and ephemeral route, review, brightness, and clipboard state. Threat actors include a malicious QR sender, a casual phone borrower, someone holding an unlocked or lost device, a backup extractor, an app observing the clipboard or screen, and developers accidentally logging private data. Device compromise, Expo Go host compromise, and an external camera are outside the protection this app can enforce.

```mermaid
flowchart LR
  Camera["Camera and OS photo picker"] --> Review["In-memory decode and review"]
  Camera --> Cache["Temporary picker and processing files"]
  Review -->|"Explicit save"| Repo["Vault and contacts repositories"]
  Cards["Persona editor"] --> DB["SQLite"]
  Repo -->|"Metadata, opaque keys, contacts"| DB
  Repo -->|"QR payloads"| Store["SecureStore"]
  Repo -->|"Eligible verified QR plus public confirmation"| Images["Private app directory, unencrypted image"]
  DB -->|"Record ID in routes"| Viewer["QR viewer"]
  Store -->|"Protected view requires active auth session and capture guard"| Viewer
  Viewer -->|"Scoped boost and restore"| Brightness["App brightness"]
  Review -->|"Explicit copy"| Clip["OS clipboard"]
  Review -->|"Confirmed validated URL"| Links["OS browser or associated app"]
  Review -->|"Explicit native create form"| Contacts["OS Contacts"]
  Repo -->|"Sanitized failure text"| Errors["Recoverable UI states"]
```

## Sources, sinks, and boundaries

- **SQLite.** Stores persona fields and social JSON, saved contacts and searchable notes, Vault titles/category/timestamps, opaque QR key references, and file and key cleanup journals. Contacts and persona records are local readable data. Bound SQL parameters and escaped LIKE patterns separate data from queries. Legacy raw contact payloads are retained for compatibility and excluded from directory rows, previews and export. New raw contact writes are rejected. Corrupt optional social JSON resolves to a recoverable warning. Files use exact app-owned directory and name checks before open, persistent copy, or deletion.
- **SecureStore.** Vault vectors use journaled keys, including public vectors. Protected vectors have no public fingerprint. Failed saves and deletions retain retryable journal entries where cleanup fails. Missing keys and stale foreground, record revision, or biometric sessions fail closed. iOS uses the unlocked, this-device-only accessibility class. Expo Go uses an app-layer gate because the adapter sets `requireAuthentication: false`. It provides no claim of native biometric enforcement per read.
- **Camera, gallery and images.** The Scan tab asks for camera access after a tap. System picker imports and decoding work locally. Recognized protected content can use a protected vector. New originals are eligible only in Other, after whole-image QR detection yields a plain HTTPS URL without query or fragment and the user confirms the whole image is public. The decoded code cannot establish that surrounding pixels are public. File cleanup is best effort after OS termination or filesystem denial. Source photos remain in the user's library. Earlier versions could preserve undecoded and some payment or loyalty images. Review any existing originals locally and use the Vault delete flow if they contain private information. This audit does not inspect or rewrite existing user files.
- **External links, native contact creation and clipboard.** The allowlist is HTTP, HTTPS, email and telephone. The app shows a canonical destination with warnings for HTTP and international hosts, checks the active review ticket and revalidates on confirmation. Redirect behavior remains with the external browser or app. Native contact creation follows an explicit tap using the reviewed record and makes no bulk address-book request. Clipboard copies use explicit buttons, and the OS and other apps may retain or display those values. No app sharing or notification feature was found. Other devices may optically scan a displayed QR.
- **Navigation, errors and logs.** Routing passes validated IDs and the contact creation sentinel. No payload-bearing route parameters or application console logging paths were found. Recoverable UI errors omit raw inputs and native exception details. Expo Go host logs, developer inspection and runtime memory are separate trust boundaries. Secure payload references are cleared from viewer state on interruption. Brightness restoration is serialized, scoped to the app and covered by race tests.
- **Networking and dependencies.** Static source/sink and dependency inventory found no application analytics, trackers, accounts, backend client or required network calls in core flows. Expo Go and Metro may use network access for development. User-confirmed external links and OS Contacts actions hand data to OS services, which may have independent networking or sync. Native library internals were inspected at relevant module entry points, without a device traffic capture.

## Findings

| ID and severity | Entry point, data and abuse | Mitigation and exact paths | Verification and residual risk |
| --- | --- | --- | --- |
| KY-11-01 High | Gallery, persistent image copy. Choose an undecoded screenshot or a payment/loyalty image and confirm public. Earlier policy could persist those pixels unencrypted. | Reject new originals unless the category is Other and the decoded value is an eligible public HTTPS URL. Financial and loyalty vectors, email/telephone vectors, and URLs with query or fragment are protected. `src/utils/vaultPolicy.ts`, `src/db/vaultRepo.ts`. | Vault and gallery policy regressions. Existing files and surrounding screenshot pixels remain a migration/user-review risk. |
| KY-11-02 High | Protected Wi-Fi title. Use the decoded password inside the label and save. SQLite and the public list could show it. | Keep ordinary labels while redacting a title containing the full payload, a recognized private format, or the decoded Wi-Fi password. `src/db/vaultRepo.ts`, `src/utils/vaultPolicy.ts`. | Repository test saves a synthetic escaped password in a label and checks that the SQLite row does not contain it. User-authored labels are public metadata and can still contain unrelated private information. |
| KY-11-03 Medium | Persistent image copy accepted a caller-supplied file URI. A future caller could copy a private file outside the picker cache. Deletion already used a scoped managed location. | Require an exact picker cache path for copy and reuse strict path checks for deletion. `src/utils/vaultImageFiles.ts`, `src/utils/vaultImagePaths.ts`. | Path tests cover traversal, percent-encoded traversal, extra directory components and content URIs. Expo Go picker/cache path parity needs hardware. |
| KY-11-04 Low | Unneeded Android microphone and broad media-video permissions could be introduced by native integration. | Block them in `app.json` alongside existing storage/read-media-image blocks. | Config and package-manifest inspection. Expo Go permissions belong to its host app. Verify a merged manifest and iOS Info.plist before any standalone release. |
| KY-11-05 Medium, residual | npm advisory GHSA-g3hv-75wg-m249 for minimatch, reached through the Expo fingerprint tooling. The advisory service counts it against three packages. | Retain SDK 58. npm's suggested automatic fix would downgrade Expo to 52. No app scanner/import execution path to the tooling was found. | npm audit reported 0 critical, 0 high, 3 moderate entries. Track an SDK-compatible upstream update. |

## Device and production gates

| Scenario | Android | iOS |
| --- | --- | --- |
| Camera permission denial, system picker and optional native Contacts | NOT TESTED | NOT TESTED |
| Secure viewer screen lock, background, task switch and biometric cancellation | NOT TESTED | NOT TESTED |
| Screenshot, screen recording and recent-app thumbnails during unlock and dismissal | NOT TESTED | NOT TESTED |
| OS reboot, secure-key persistence, missing entry on device and brightness restore | NOT TESTED | NOT TESTED |
| Device backup/restore and legacy photo review | NOT TESTED | NOT TESTED |

No Android device was listed by ADB, and iOS simulator tooling was unavailable on the Windows host. Automated biometric ownership, stale read, brightness, deletion retry and missing-key checks use test adapters. Android capture prevention and iOS app-switch protection are requested before rendering a protected QR. OS capture behavior and protection during transition frames need physical verification. A rooted, jailbroken or instrumented device, external camera, and backup copies of ordinary records are residual risks. Preserved originals may contain embedded photo metadata. Verify the merged native permission configuration, backup controls, and capture behavior before production distribution. Any observed plaintext QR secret, unauthorized external launch, stale decrypted frame after revocation, or native permission outside the approved scope blocks release. The code checkpoint may advance once automated checks pass and no unresolved high or critical source finding remains. This is separate from production signoff.

## Verification commands

- `node --test tests/*.test.cjs` passed all 70 tests in the current workspace. The protocol, contact, scanner, gallery, Vault, and protected viewer suites cover encoded scheme and control-character rejection, vCard and Wi-Fi escaping, literal SQL LIKE, malformed stored JSON and files, authenticated read races, brightness restoration and cleanup.
- `npx.cmd expo config --type public` showed SDK 58, the Kyvlo app identifiers, and the expanded permission block list. Installed module Android manifests were inspected separately.
- `npx.cmd expo install --check` reported compatible versions. `npm.cmd audit --json` exited with an advisory report described above.
- `npx.cmd tsc --noEmit` and `npx.cmd expo lint` passed. `npx.cmd expo-doctor` passed 20/20 checks. `npx.cmd expo export --platform android --platform ios --output-dir .expo/security-review` produced both Metro bundles.

## Privacy wording

Kyvlo stores cards, saved contacts, and Vault metadata locally. SecureStore holds Vault QR payloads, and Kyvlo asks for device authentication to view protected items. Eligible public images are stored unencrypted after confirmation. The camera and gallery are used to scan locally. A confirmed link, contact export, or clipboard copy hands the selected information to an operating-system service. Kyvlo requires no account and includes no analytics.
