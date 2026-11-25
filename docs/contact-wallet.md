# Offline Contact Wallet

## Usage

- From My Cards, open Contacts. Search by name, handle, relationship, or note. The directory shows an initials fallback, a relationship tag, and a short line from the role or note. Work, School, Personal, and Gaming are available as filters.
- Select Add contact for manual entry. Scan a vCard to review its editable fields in the scanner. Closing the review leaves the wallet untouched. Primary fields and recognized social handles can be corrected before saving. Additional parsed phone numbers, email addresses, and web addresses are shown with the draft and preserved.
- Tap a saved contact to view details. Edit opens the shared editor, and Delete from Kyvlo requests confirmation. Stored links open through Review destination, and valid handles have dedicated copy actions.
- Tap Export to Phone Contacts to open the system create-contact form. The device can cancel or decline the handoff. Export leaves the Kyvlo record and ID intact.

## Local storage

SQLite schema version 5 maps the former Professional, Client, and Lead tags to Work and retains the original tag column. Personal and legacy Other are carried forward. The migration preserves existing IDs, notes, and rows. New records store reviewed fields and supported vCard details. Legacy raw payloads remain in SQLite for migration compatibility and are excluded from the directory, previews, and export.

Directory results use a compact projection with an escaped, parameterized LIKE query over a Unicode-normalized key. The key includes name, relationship, note, and stored handle values. Lists render through FlatList, and note excerpts are capped at 160 characters. Save checks for normalized phone/email equality, matching name with a shared handle, or matching names with no such identifiers on either contact. The user can explicitly keep both records. Clearing a note is explicit, and patches that omit it preserve its value.

## Expo Go export and permissions

Expo SDK 58's `Contact.presentCreateForm` uses a system create form on Android and iOS. Kyvlo calls it only after an export tap. The app makes no Contacts permission request, address-book query, or direct native write. The system form decides whether to save. On devices without a working form, Kyvlo reports the limitation and keeps the wallet usable. The app sends names, role, valid phone and email values, and validated web/social links. Context notes stay in Kyvlo because iOS Contacts note access can require a separate entitlement. No Contacts-related config permissions or entitlements were added. [Expo SDK 58 Contacts](https://docs.expo.dev/versions/v58.0.0/sdk/contacts/)

## Verification

`npm run test:contacts` covers migration, SQLite restart, an empty directory and directories with 100 and 1,000 records, Unicode, literal wildcard search, tags, note clearing, stale IDs, duplicate save concurrency, malformed vCards, and simulated native export outcomes. Device checks cover actual camera-to-review, offline reopen, Android and iOS native form save/cancel/restrictions, keyboard and back behavior, screen readers, and 320–360 pt layouts with large text. Use two devices for a physical QR scan. Device checks remain NOT TESTED until performed in Expo Go.
