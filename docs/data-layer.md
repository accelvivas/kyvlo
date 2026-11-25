# SQLite data layer

Recorded on 2026-11-24 (Asia/Manila). This document records schema v1 and the original repository contracts. The schema v2 vault journal is described in [Vault secret lifecycle](vault-security.md). The schema v3 persona link migration is described in [My Cards](my-cards.md). Schema v4 adds public duplicate detection, managed image cleanup, and pin enforcement in [QR Vault](qr-vault.md).

## Initialization and migration policy

`SQLiteProvider` opens `kyvlo.db` before rendering routes and calls `migrateDatabase`. The app shows a loading state during initialization and a readable non-routing error state if initialization fails.

Initialization enables WAL and foreign keys, reads `PRAGMA user_version`, and rejects database versions newer than this app understands. Schema v1 DDL, persona seeds, and the version update run in one transaction. SQLite rolls the transaction back on error, so `user_version` cannot advance after a partial migration. There are no destructive reset, drop, or delete-on-failure paths.

Every initialization attempts three parameterized persona inserts with `ON CONFLICT(persona) DO NOTHING`. Stable seeds are:

| ID | Persona | Sort order |
| --- | --- | ---: |
| `card-professional` | `professional` | 0 |
| `card-social` | `social` | 1 |
| `card-gaming` | `gaming` | 2 |

Existing rows—including edited values and timestamps—are not updated. Missing persona rows are restored without duplicating the others.

Future migrations must be appended as ordered `currentVersion < N` blocks inside the same transaction. They must preserve existing rows, create/backfill before tightening constraints, and set `user_version` only after that migration succeeds.

## Version 1 table map

### `my_cards`

`id` TEXT PK; `persona` checked to professional/social/gaming and unique; `title` and `full_name` required; `subtitle`, `phone`, `email`, and `website_url` nullable; `socials_json` required; `default_mode` required and checked to vcard/primary_link; `primary_link_platform` nullable; `accent_color`, `sort_order`, and UTC `updated_at` required.

Index: `(sort_order, persona)`.

### `vault_qrs`

`id` TEXT PK; `title` required; `category` checked to payment/wifi/loyalty/other; `render_type` checked to vector/image; `payload_ref` required; `image_uri` nullable; `is_sensitive` and `is_pinned` constrained to 0/1; UTC `created_at` required.

Indexes: `(is_pinned DESC, created_at DESC, id)` and `(category)`.

`payload_ref` is an opaque safe-ID reference only; repository validation rejects free-form raw content. Secrets must not be put in this plaintext table. The sensitive payload save contract is deliberately deferred to Prompt 03.

### `saved_contacts`

`id` TEXT PK; `full_name` required; `subtitle`, `phone`, `email`, `primary_url`, `socials_json`, `raw_payload`, and `note` nullable; `category_tag` defaults to Personal and is checked to Personal/Professional/Client/Lead/Other; UTC `created_at` required.

Indexes: case-insensitive `(full_name, created_at DESC)` and `category_tag`.

## Repository APIs

Factories accept the `SQLiteDatabase` supplied by `useSQLiteContext()` and return frozen, stable method objects.

### Cards

- `createCardsRepository(db)`
- `getAll(): Promise<MyCard[]>`
- `getById(id): Promise<MyCard | null>`
- `getByPersona(persona): Promise<MyCard | null>`
- `update(id, input): Promise<MyCard>`

Cards cannot be created or deleted through the repository, preserving exactly one row per persona.

### Vault

- `createVaultRepository(db)`
- `create(input): Promise<VaultQr>`
- `list(): Promise<VaultQr[]>` (pinned first, then newest)
- `get(id): Promise<VaultQr | null>`
- `updatePin(id, isPinned): Promise<VaultQr>`
- `delete(id): Promise<void>`

### Contacts

- `createContactsRepository(db)`
- `create(input): Promise<SavedContact>`
- `list(): Promise<SavedContact[]>`
- `get(id): Promise<SavedContact | null>`
- `update(id, input): Promise<SavedContact>`
- `delete(id): Promise<void>`
- `search(query): Promise<SavedContact[]>`

Search covers name, serialized social handle/value, relationship tag, and note. It lowercases with SQLite `LOWER` and JavaScript `toLocaleLowerCase('en-US')`, which is reliable for ASCII case folding only; no accent-insensitive claim is made. Backslash, `%`, and `_` are escaped and queries use `LIKE ? ESCAPE '\'`, so user wildcards remain literal.

## Integrity and recovery

- All user values use SQLite bound parameters. Dynamic update columns come only from fixed internal mappings.
- IDs are restricted to 1–128 safe characters. Generated IDs use `crypto.randomUUID` where available and a timestamp/random fallback otherwise.
- Writes normalize timestamps to UTC ISO strings and mappings reject invalid stored timestamps.
- Social JSON accepts only arrays of known platform/value objects. Malformed stored JSON does not crash list mapping: it returns an empty collection and a `socials_json` warning.
- SQL failures are wrapped as typed `RepositoryError` values: invalid input, not found, conflict, data corruption, or database failure. Errors are not converted to misleading empty results.
- Preserve the database file on migration failure. Fix/ship a forward migration or restore an OS/app backup; do not drop tables. A database newer than the app is rejected to prevent downgrade corruption.

## Verification evidence and device procedure

Static verification performed in this environment:

```text
npm.cmd run typecheck — PASS
npm.cmd run lint      — PASS
npx.cmd expo-doctor@latest — PASS (20/20 with expo-sqlite installed)
Android Metro bundle — PASS (HTTP 200; 1,324 modules)
```

This Windows host has no connected phone/emulator, and `expo-sqlite` requires an Expo native/web runtime. Repository CRUD, migration rollback, and process-restart persistence are therefore **NOT TESTED on device** here; no separate test app or fabricated result was created.

On a device with SDK 58 Expo Go:

1. Start with `npx.cmd expo start --clear` and open KYVLO.
2. In Expo CLI press Shift+M and open the built-in expo-sqlite inspector.
3. Confirm `PRAGMA user_version` is 1 and the three table definitions/indices exist.
4. Confirm `my_cards` has exactly three personas in sort order 0/1/2.
5. Edit one card through the repository, reload twice, and confirm the edit persists and row count remains three.
6. Exercise vault/contact create-read-update-delete, pin ordering, duplicate persona rejection, invalid enum/ID rejection, and searches containing literal `%`, `_`, and `\`.
7. Fully quit and reopen Expo Go; confirm stored rows persist.

No new OS permission is requested by this data layer. SQLite is local plaintext storage, so sensitive payloads remain prohibited until Prompt 03 supplies a protected save contract.
