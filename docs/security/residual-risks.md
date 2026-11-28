# Residual risks

- SQLite stores identity fields, contacts, their notes, legacy raw-contact fields and Vault metadata locally in plaintext at the database layer. Protection from OS sandboxing and device encryption depends on the platform and device state. The project does not enable SQLCipher in Expo Go.
- SecureStore uses platform storage. An application authorization gate is distinct from per-read biometric key enforcement. Missing secrets fail closed. iOS Keychain items may survive reinstall, and backed-up metadata may be restored without corresponding secrets. Android backup/restore exclusions and iOS behavior require signed-build and device evidence.
- Legacy and explicitly public originals are unencrypted. The QR classifier cannot attest to surrounding pixels, hidden fields in filenames or metadata, or all content a platform decoder fails to detect. Temporary cache deletion is best effort after termination. A visible brand is only a display choice.
- URLs can contain secret-bearing paths outside the query/fragment heuristic. A confirmed open hands the complete validated destination to the OS. Browser redirects, clipboard history and OS Contacts sync are outside KYVLO’s control.
- Hardware capture, compromised operating systems and external cameras can defeat app-layer protections. Expo Go Face ID, native backup, recents protection and platform release configuration require separate evidence.
- No whole-wallet deletion workflow was found. Individual deletion and orphan recovery exist. Flash erasure, historical backups and former gallery source images are outside their guarantees.
- npm reported a remaining tooling advisory. Track the upstream SDK-compatible fix before release and reassess the dependency chain.
