# Vault secret lifecycle

Use `createMobileVaultRepository(db)` with the initialized SQLite context. The repository is local to the device. Schema v2 adds `vault_secret_keys` to journal opaque keys and preserves the three existing tables. There is no legacy secret migration. Old vector rows with references outside this contract require recreation from the original. [QR Vault](qr-vault.md) records the current image policy and schema v4.

| Operation | Contract |
| --- | --- |
| Create | Supply decoded vector content in memory. Password-bearing `WIFI:` content is protected automatically even when the caller requests public storage. The journal records a generated reference, SecureStore writes the payload, and SQLite then commits metadata. A cancellation before the SQL write rolls back the staged key when possible. |
| Edit | Supply a replacement payload. A protected entry stays protected. Each committed payload has its own opaque revision key under the stable item ID so a failed edit can preserve the prior value. The old key becomes collectible after commit. Check the returned `cleanupPending` flag. |
| List and search | Return metadata. Search matches the displayed title using SQLite's default ASCII case folding. Protected records show the saved title and have no image URI. Titles containing the protected payload or recognized protected QR content fall back to “Protected QR”. |
| View | Call `getSecret(id, signal, present)` from a focused viewer. Each call prompts for OS authentication. Keep the payload in that viewer's transient state. Abort on blur, navigation or unmount and clear immediately when `present(null)` fires. Leaving the foreground, replacing or deleting the item revokes an active reveal. Resume requires a fresh request. |
| Copy and share | Keep these actions disabled for protected records. The repository offers public vector access separately. Route parameters contain IDs only. |
| Import | Decode in memory and classify before copying an image to documents. Pass only the vector payload for protected imports and discard the source reference. Wi-Fi and private payment image fallback are blocked. The app cannot tell whether arbitrary image contents are public. Public images require confirmation under the [current preservation policy](qr-vault.md). |
| Delete | Commit SQLite deletion first, then remove the unreferenced SecureStore key. A `cleanupPending` result means the record is already deleted and key removal needs retry. |
| Recovery | Call `cleanupOrphans()` after initialization or on explicit maintenance. It checks only journaled opaque keys, skips referenced keys, and returns a failure count. It can retry an interrupted create, edit or delete without listing or reading secrets. If the journal itself is lost, there is no SecureStore enumeration API to discover those keys. Missing or unreadable values require deleting the item and recreating it from the original source. |

SQLite and SecureStore commit independently. A staged key remains in the journal if compensation fails. Keeping one key per payload revision avoids modifying the currently referenced secret before a metadata update succeeds. Vault mutations and collection are serialized within the app's JS runtime. Callers should use the repository for vault writes.

## Threat model and Expo Go limits

- SQLite contains metadata and opaque keys. Both public and protected vector payloads use SecureStore to keep QR strings out of SQL and the inspector. Category, timestamps and pin state remain visible in SQLite. Native and SQLite error details are dropped at the vault boundary.
- Expo Go uses an OS authentication prompt at the application boundary before each protected reveal. This is separate from Keychain or Keystore enforcement on each read. SecureStore uses device-only, unlocked Keychain accessibility on iOS and the platform's SecureStore implementation on Android. An unavailable or rejected OS prompt denies access. Expo Go does not support iOS Face ID. OS device-credential fallback is allowed where available. No custom native module, backend or app-level permission request was added. [Expo SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/) · [Expo LocalAuthentication](https://docs.expo.dev/versions/v58.0.0/sdk/local-authentication/)
- OS reinstall, restore, key invalidation or removal of a device credential can leave metadata that cannot be unlocked. The app supplies no plaintext fallback. Do not place secret data in app logs, crash reports, clipboard, share sheets, navigation, or persistent image files.
- A future visual viewer must establish and verify capture and app-switcher protection before rendering. This data layer has no protected renderer. A compromised device or in-process code can access JS memory. JS strings cannot be reliably zeroed, so limit their lifetime and never cache them globally.

## Verification

Run `npm.cmd run test:vault` on Node 24. The tests exercise the repository and migration against SQLite with injected mobile adapters. They cover escaped Wi-Fi classification, opaque writes, image refusal, sticky protection, denied authentication, display revocation, cancellation, SQL and native failures, failed replacement, SQLite reopen, missing keys and retried cleanup.

On a compatible Android or iOS Expo Go device, verify before integrating the protected renderer that a real OS prompt succeeds or fails closed, the SQLite inspector exposes only metadata, the correct secret remains available after app reopen, and missing or invalidated keys produce a recovery state. Verify clearing on navigation and when the app switches away. These device checks remain pending.
