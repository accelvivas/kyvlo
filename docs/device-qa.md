# KYVLO Phase 1 device QA

**Checkpoint date** 2026-11-28 (Asia/Manila)  
**Phase 1 acceptance** PENDING  
**Prompt 15** BLOCKED pending real-device sign-off on the core journeys below.

The local project is Kyvlo, slug and scheme `kyvlo`, with Android and iOS application identifiers `com.kyvlo.app`. `package.json` targets Expo SDK 58 (`~58.1.0`). Local checks run against the working tree, which includes existing intro and Vault branding changes. Record the exact revision or workspace snapshot used for each physical run.

## Devices and prerequisites

| Target | Availability and evidence | Result |
| --- | --- | --- |
| Android phone, preferably Android 12 or newer | `adb devices -l` did not list a device. Model, OS, and installed Expo Go build are unknown. | NOT TESTED |
| Second Android model or Android 11 and older | No connected device. Record API level and camera model when available. | NOT TESTED |
| iPhone, preferably Face ID capable | Windows host has no Xcode tooling or connected iPhone runtime available. iOS and installed Expo Go build are unknown. | NOT TESTED |
| Second physical phone for QR interoperability | No second scanner phone available. Record its model, OS and scanner app with each result. | NOT TESTED |

Use the [SDK 58 Expo Go download selector](https://expo.dev/go?sdkVersion=58) to check the physical-device options for each platform. On each device, note the model, OS/API, Expo Go version and SDK compatibility before starting. If the available iOS Expo Go build cannot load SDK 58, record that incompatibility and leave the runtime rows pending. Keep this checkpoint in Expo Go.

## Host verification

| Check | Observed result |
| --- | --- |
| `npx expo --version` | CLI `58.1.22` |
| `npx tsc --noEmit` and `npx expo lint` | PASS |
| `npm test` | PASS, 79/79 tests |
| `npx expo-doctor` | PASS, 20/20 checks |
| `npx expo start --go --localhost --port 8104` | Metro started. HTTP manifest requests with `expo-platform: android` and `expo-platform: ios` both returned 200 and declared SDK `58.0.0` with the Expo Router entry bundle. |
| `npx expo export --platform android --platform ios --output-dir .expo/prompt14-native` | PASS. Both bundle paths are recorded in the local export's `metadata.json`. This check did not start an app on a phone. |

From the KYVLO workspace, run `npx expo start --go --lan`. Put the phone and host on the same network and open the QR in Expo Go. Use a test handset or test data you can safely remove. Prepare a disposable contact, a standalone link and text QR, a Wi-Fi test network without production credentials, and a payment or loyalty sample from a test account. Use a separate controlled scanner for protected samples. Do not upload screenshot evidence containing secrets, complete payment QRs or personal contact details.

## Execute and sign off

For each row, run the listed steps and record actual results and evidence. Use `PASS`, `FAIL`, `NOT TESTED`, or `NOT APPLICABLE` with a reason. A cancelled result, unsupported hardware, or missing capability should be described separately from an app defect. No device evidence was captured for the rows below.

| ID | Steps and expected observations | Android | iOS |
| --- | --- | --- | --- |
| D01 Launch and routes | Cold-launch. After the intro, verify My Cards is the normal destination, exactly three tabs exist, and each tab opens. Open Edit Card, QR Vault → Add QR, a Vault detail, Contacts, a Contact detail, and an invalid `kyvlo://vault/view/nonexistent` link. Verify Back and modal close return to the expected route and the missing record shows recovery. Background/resume and confirm the intro does not replay. | NOT TESTED | NOT TESTED |
| D02 Personas | Edit Professional, Social and Gaming with distinct sample names and fields. Save, restart with Metro available, then check each persona retains its own values, mode and primary link. Exercise Discord username alone and with a valid numeric ID. Confirm the display username remains distinct from the link target. | NOT TESTED | NOT TESTED |
| D03 Cross-phone QR | Use the second phone’s native camera or document the scanner used. For all three personas scan the vCard and compare names and available contact fields against the editor. Scan each Direct Link and compare its destination. Also scan an open and a secured Wi-Fi test QR, a preserved payment QR and a loyalty QR. Check the white quiet zone, no overlay obstruction and usable reading distance in daylight and low light. | NOT TESTED | NOT TESTED |
| D04 Vault creation and import | Add a Wi-Fi QR, a public text/link vector and a gallery vector. Import a permitted payment or loyalty original where the app offers original preservation. Cancel the picker, retry a small QR via crop, and try an image containing multiple QRs. Confirm original framing and scannability, truthful failures, and protected treatment where required. | NOT TESTED | NOT TESTED |
| D05 Vault persistence and cleanup | Pin three records and try a fourth. Restart and verify order, titles, logos and pins. Unpin and delete a disposable record, then confirm it stays gone. On a disposable app sandbox where file access exists, test an absent original image and inspect the managed-file cleanup after delete. If Expo Go prevents private file inspection, record the evidence limitation and use the existing repository tests for the code path. | NOT TESTED | NOT TESTED |
| D06 Camera and gallery | Exercise allow, deny, permanent deny, and Settings recovery. Scan contact, Wi-Fi, HTTPS and plain text. Repeat a code rapidly and verify one sheet, close and Scan Again. Try low light and torch, switch tabs, open the picker, cancel it, and background/resume. Verify camera and torch stop when focus is lost. Repeat with a gallery screenshot. | NOT TESTED | NOT TESTED |
| D07 Destination safety | Scan `https://example.com/` and verify the preview opens before any external action. Cancel once, then explicitly confirm on a second attempt. Scan an unsupported scheme such as `intent://example.invalid` and verify no app opens. Treat an automatic launch as a blocking defect. | NOT TESTED | NOT TESTED |
| D08 Contacts | Save a disposable vCard from Scan, edit its fields, apply a tag and note, and find it using partial name and tag. Open native export, cancel, then repeat and save to the system address book. Exercise denial or restricted access where the OS offers it. Verify available fields and record the native note result separately. | NOT TESTED | NOT TESTED |
| D09 Protected QR | With a device lock configured, cancel authentication, then unlock successfully when a supported method is offered. Background the viewer and return to a locked state. Try without a configured device lock on a disposable device and verify no payload appears when authentication is unavailable. Test screenshot behavior without recording a real secret. iOS Expo Go Face ID is unsupported. Record passcode fallback separately if offered. | NOT TESTED | NOT TESTED |
| D10 Brightness | Set a baseline and disable adaptive brightness if possible. Open a public and a protected QR, then close, background and reopen rapidly. Record baseline, peak and restored readings using available device instrumentation. If only a visual comparison is possible, record that and leave exact restoration unverified. | NOT TESTED | NOT TESTED |
| D11 Offline | With the development bundle already loaded, enable airplane mode and turn Wi-Fi off. Switch personas, retrieve Vault entries, scan a QR, search Contacts and unlock a protected QR. A link preview can work offline even when its external destination cannot load. Separately force quit and try reopening offline, recording whether Expo Go can reuse its cache. Initial bundle delivery normally needs Metro connectivity. | NOT TESTED | NOT TESTED |
| D12 Accessibility and stress | On a small screen, test the largest supported text setting, TalkBack or VoiceOver, Reduced Motion, one-handed use, low brightness, and battery saver. Try landscape and verify the app follows its portrait policy. Inspect glass over a busy surface and a flat dark surface on both Android API ranges where available. Verify unblurred camera guides and opaque QR, no sheet or keyboard overlap, and a readable fallback. If possible, import under low storage and check recovery without data loss. | NOT TESTED | NOT TESTED |

Expo Go does not support iOS Face ID for this app. Native Contacts notes on iOS require the contacts notes entitlement when an app requests direct notes access. Record whether the system export form preserves any offered fields and the actual OS behavior. [Expo LocalAuthentication](https://docs.expo.dev/versions/v58.0.0/sdk/local-authentication/) · [Expo Contacts](https://docs.expo.dev/versions/v58.0.0/sdk/contacts/)

## Defect register

| Date | ID | Device / build / OS | Reproduction and expected vs actual | Severity | Owner / fix / retest | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-11-28 | QA-01 | Windows host, no mobile runtime | List attached devices before testing. Expected at least one target. ADB listed none and no iOS runtime was available. | Acceptance blocker | Device QA / connect or run on physical devices / pending | `adb devices -l` |

No mobile defects were confirmed during this checkpoint. Unknown device behavior remains open under D01–D12. Append a row for each observed defect with exact steps, expected versus actual, severity, owner, fix revision, and retest. Store redacted evidence in a private QA location and record its path or reference in the table.

## Sign-off blockers

- Obtain compatible Android and iOS Expo Go targets and a second phone for interoperability.
- Record actual Android and iOS evidence for the core journeys. Resolve and retest any critical or high defects before accepting Phase 1.
- Keep unavailable-platform and unsupported-capability results separate from native bundle and automated checks.
