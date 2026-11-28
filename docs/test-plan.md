# KYVLO Phase 1 test plan

Prompt 13 uses Node’s built-in test runner, in-memory and disposable SQLite databases, and synthetic QR fixtures. Hardware adapters are mocked at the call boundary. The automated tests never open external links or touch the device’s contacts, photos, or real secure storage.

## Reproduce

- `npm test` runs the full suite. To isolate a failure, use `npm run test:protocols`, `test:cards`, `test:contacts`, `test:gallery`, `test:scanner`, `test:vault`, or `test:viewer`.
- `npx tsc --noEmit`, `npx expo lint`, and `npx expo-doctor` check code and dependencies.
- `npx expo export --platform android --platform ios --output-dir .expo/prompt13-native` checks native Metro bundles. It does not launch a native runtime.

The full suite passed 79 of 79 tests in 2.66 seconds on the Windows development machine. All seven suites also passed individually. The Contacts fixture took 292 ms including migration, inserts and reads. The Vault partition fixture took 0.88 ms across its six data sizes. These are single-run fixture timings. TypeScript and lint passed, Expo Doctor passed all 20 checks, and Metro exported Android and iOS bundles. ADB returned an empty device list.

## Automated coverage

The environment for these rows is Windows with Node and SQLite. Evidence is the output of the named suite. Each row passes when its assertions hold without exposing fixture data in application-facing error messages.

| ID | Preconditions, steps and expected result | Outcome / artifact | Regression owner |
| --- | --- | --- | --- |
| A01 | Use old schema fixtures, fail during v6 migration, reopen and retry. Failed DDL rolls back, the version is unchanged until commit, and saved records remain readable. Unavailable startup rejects before opening a write transaction. | PASS · `vault`, `cards`, `contacts` | Storage |
| A02 | Load missing and malformed records. Missing Vault rows return a recoverable result without auth or secret reads. Malformed contact socials remain hidden while the contact remains readable. | PASS · `vault`, `contacts` | Storage |
| A03 | Encode Unicode and escaped Wi-Fi and vCard values, reject oversized or malformed input, validate social handles, signed URLs and schemes. QR classifier keeps explicit review and safe destinations. | PASS · `protocols`, `cards`, `scanner` | Protocols |
| A04 | Interrupt secure writes, revoke authentication on blur or background, remove a key or reject a capture lease. Protected data stays hidden and failed writes or replacements preserve the prior state. | PASS · `vault`, `viewer` | Protected QR |
| A05 | Send repeated/stale scan callbacks, cancel or lose focus during a gallery pick, deny camera access. At most one scan result owns the active ticket and the camera mount gate closes. | PASS · `scanner` | Scanner |
| A06 | Decode blank, dense, rotated, multi-code and cropped images. Inject storage failures and cancel processing. Scratch files are cleaned and protected images are rejected for public preservation. | PASS · `gallery`, `vault` | Gallery |
| A07 | Persist and reopen three personas, test primary link selection, render and decode opaque QR runs. Reject a rapid fourth pin and duplicate contact saves without explicit keep-both. | PASS · `cards`, `vault`, `contacts` | Cards and Vault |
| A08 | Read Contacts at 0, 3, 50, 100, 500 and 1000 entries. Partition Vault at 0, 1, 15, 20, 100 and 150. Check ordering, counts and pin deduplication. | PASS · `contacts`, `vault` | List performance |
| A09 | Race two brightness owners, background a pending boost, and force restore failure. One baseline is restored in order and can be retried. Mock native contact export outcomes. | PASS · `viewer`, `contacts` | Native integrations |
| A10 | Save GCash as a custom protected title, assign and clear payment artwork, and validate bundled mark lookup. Keep the same secret reference and omit brand inference from titles. | PASS · `vault`, `scanner` | Brand and Vault |

## Physical-device matrix

Use disposable data on each test device. Save the OS, model, steps, and redacted screenshot or trace with the result. Until each row is run, its unblock criterion is a recorded device result with the expected behavior. No device artifact was captured in this checkpoint.

| ID | Device and precondition | Steps and expected result | Outcome | Regression owner |
| --- | --- | --- | --- | --- |
| D01 | Android and iOS Expo Go, existing database | Cold-launch twice, including after an interrupted update. Repeat with an unavailable database on a disposable install. The app starts normally or shows the startup recovery message, and reopening succeeds after storage is available. Covers the earlier SQLite provider crash. | NOT TESTED | Startup |
| D02 | Android and iOS, ungranted camera permission | Deny permanently, return via Settings, scan one QR, switch tabs and background during the next scan. Check denial guidance, one sheet per detection, camera release, torch shutdown and safe resume. | NOT TESTED | Scanner |
| D03 | Android and iOS, system gallery | Pick a small QR in a screenshot, retry with crop, cancel the picker and delete a disposable imported copy. Verify correct result, no automatic save, and the missing-image recovery message. | NOT TESTED | Gallery |
| D04 | Android strong biometrics and iOS Expo Go, disposable protected item | Dismiss authentication, background mid-prompt, return, and retry. Exercise missing-key and screen-capture paths. No previous grant or QR preview carries across a transition. Record OS and Expo Go auth limitations. | NOT TESTED | Protected QR |
| D05 | Android and iOS, second phone and a set brightness baseline | Open dense vCard and direct-link QRs, scan them, rotate where supported, close and reopen during transitions. Compare baseline before and after. Check that controls never overlap the opaque quiet zone. | NOT TESTED | QR Viewer |
| D06 | 320–360 dp Android and iOS, Android 11 or older, large text and Reduced Motion | Scroll each tab and editor, swipe persona deck, open a result sheet, check focus and keyboard, and verify glass fallback and safe-area spacing. Repeat with VoiceOver and TalkBack. | NOT TESTED | Accessibility |
| D07 | Mid-range Android and supported iPhone, profiling capture enabled | Trace a cold start, three persona switches, a 100-entry Vault, a 1000-contact search, and repeated large gallery imports. Record render counts, heap trend and camera teardown. | NOT TESTED | Performance |
| D08 | Android and iOS, saved payment and contact fixtures | Verify GCash title and assigned mark after cold start offline. Clear the mark, check unknown brands remain generic, then export one contact and cancel another. | NOT TESTED | Vault and Contacts |

## Performance and privacy

The code audit found virtualized Contacts and Vault lists, memoized persona and Vault card components, focus-gated camera mounting, and bounded gallery decoding. The automated list cases measure local repository and data-flow behavior only. Cold start, render counts, camera teardown, memory and battery require the device trace in D07. No thresholds or device benchmarks are inferred from the fixture tests.
