# Performance optimization report

The Windows SQLite reopen benchmark used the same fixture, adapter and sample size before and after the change. See [baseline.md](baseline.md) for the method.

| Change | Before | After | Regression coverage |
| --- | --- | --- | --- |
| Reopen of a current database in `src/db/client.ts` | Three seed writes and one transaction per reopen. p50 4.001 ms, p95 5.474 ms | One additional count read, zero seed writes or transactions when all personas exist. p50 3.694 ms, p95 5.160 ms | Regression test checks the fast path and verifies that deleting one persona triggers repair while preserving an existing name. Connection PRAGMAs and migrations still run where applicable. |
| Vault lists and search in `src/db/vaultRepo.ts` | All 11 columns per row | Nine presentation columns per row. The payload reference and duplicate-detection fingerprint stay out of list/search query results. | Regression test checks both projections and verifies identical item metadata. Existing protected viewer and storage tests cover the payload access path. |
| Sharing controls in `src/app/(tabs)/index.tsx` | Link and QR derivation on every sharing-control render | Derivation is memoized by the saved card object. Timing and frame impact **NOT MEASURED**. | Existing card tests cover link selection and payload round trips. |
| Native scanner focus in `src/app/(tabs)/scan.tsx` | One rejected availability probe per successful native permission refresh | Zero availability probes. Native mount failures still use the existing error path. Camera-ready latency **NOT MEASURED**. | Existing scanner tests cover session ownership and stale results. Native camera startup and release require device verification. |

Audited the existing intro, persona swipe, glass, camera, gallery, QR, and Contacts paths. Persona animations already use UI-thread transforms and stop on blur. Glass surfaces use a supported Android blur target with an opaque fallback. Scanner visibility gates camera mounting and animation on focus and foreground state. Gallery preprocessing caps decode dimensions and releases temporary resources in `finally`. The vector QR already memoizes its module matrix by payload and renders at measured width. Contacts already defers input updates and uses local SQL search. Existing brightness, screen-capture, and protected-preview lifecycle controls remain in place.

## Automated verification

- `npx tsc --noEmit` and `npx expo lint` passed.
- `npm test` passed all 83 tests.
- `npx expo-doctor` passed all 20 checks with network access.
- Offline Metro export completed for Android and iOS.
- `git diff --check` passed. Git reported Windows line-ending conversion notices.

## Device verification

**NOT TESTED on Android or iOS.** Native lifecycle, frame pacing, camera startup and resource release, peak memory and battery draw, and QR interoperability still require device evidence. For comparable results, record device model, OS and Expo Go version. Time force-stopped launches separately from warm resumes and record the intro duration separately from database work. Profile rapid persona swipes, scrolling/search with a large Vault and Contacts dataset, repeated gallery imports including corrupt images, and opening and abandoning scanner and protected QR presentations. Check camera and torch release after tab switches and backgrounding, verify brightness restoration, and repeat with constrained storage. Use identical fixtures and device settings when comparing builds.
