# KYVLO threat model

Scope is the Expo SDK 58 Phase 1 app, audited 2026-11-28. Native release signing, merged manifests and device behavior need separate evidence.

| Boundary and data | STRIDE threat and existing mitigation |
| --- | --- |
| User entries, camera QR and gallery → parsers | Spoofing, tampering and denial of service. Typed parsers, size limits, exact hostname checks and a single active scan ticket. A QR is attacker-controlled data. Its format, title and selected payment logo establish no recipient identity. |
| Gallery picker → cache → Vault files | Tampering, disclosure and memory pressure. Generated cache-path allowlist, byte/pixel bounds, header checks, controlled copy and deletion. Pixel classification cannot establish the privacy of the entire image. |
| Repositories → SQLite and SecureStore | Tampering, disclosure and interrupted writes. Bound SQL, constrained metadata, opaque QR keys, compensation and cleanup journals. Cards, contacts, notes, legacy raw-contact fields and metadata are ordinary SQLite data. |
| Device auth, app state and navigation → protected viewer | Spoofing, elevation of privilege and disclosure. Per-view auth ownership, current record check, capture lease and revocation. Deep links carry record IDs. Vault unlock requires the current session. |
| Scan preview → clipboard, browser or OS Contacts | Disclosure, spoofing and repudiation. Explicit user actions. The OS receives confirmed destinations or reviewed contact data and may retain or sync them. No transaction or identity verification is claimed. |
| Backups, development tooling and dependencies | Disclosure and tampering. SecureStore platform binding and missing-key rejection limit some restore cases. Expo Go host, Metro, debugging, and a future signed build are distinct trust boundaries. |

A locked ordinary phone relies on OS storage protection. An unlocked borrower can view ordinary cards and contacts. Rooted, jailbroken, instrumented and compromised devices can exceed the app-level controls, and an external camera can copy a displayed symbol. See [residual risks](residual-risks.md).
