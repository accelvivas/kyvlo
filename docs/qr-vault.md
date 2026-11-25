# QR Vault

The Vault tab shows up to three pinned shortcuts, category filters, then a virtualized list. Rows show a title and safe metadata. Protected rows use a generic title and have no image or payload thumbnail. Filters cover the collection below the pinned shortcuts. Vault actions transport only an item ID through navigation.

The add sheet supports Wi-Fi, text or links, and one gallery image. Wi-Fi starts in the Wi-Fi category. Gallery selects that category when it recognizes a Wi-Fi envelope. Public vector and eligible original-image drafts have explicit previews. Protected drafts get an explanation in place of a rendered code. Public saved items can be viewed, pinned, or deleted. Protected items can be pinned and deleted. Their authenticated preview remains Prompt 08 work.

## Image protection policy

- The system picker grants access to one selected still image. The app checks the local URI, file signature, size, and dimensions before calling `Camera.scanFromURLAsync(uri, ['qr'])`. Supported files are PNG, JPEG, WebP and HEIF when the device can read them, capped at 12 MiB and 24 megapixels.
- A single decoded code defaults to vector. Vector encodes the value without any original branding or framing. The persistent image option preserves the picker-provided bytes and aspect ratio without cropping. The picker or OS can still provide a converted representation.
- A preserved copy is plaintext in app documents. Saving it requires explicit confirmation that the entire image is public. Wi-Fi images, detected private payloads, and private payment screenshots cannot be preserved. Payment image preservation requires one decoded HTTPS link without a query or fragment and the same public confirmation. Other eligible public images can be preserved when the decoder returns zero matches. Multiple matches or a decoder error require choosing another image. Software cannot establish that arbitrary screenshot contents are public.
- Wi-Fi passwords, recognized payment payload formats, vCards and manually marked private vectors use SecureStore. Protected rows have no image URI or content fingerprint. The picker can create an OS-managed cache copy. KYVLO attempts to remove its identifiable picker cache copy after use and never copies a blocked image to documents.

## Storage, failures and permissions

Schema v4 adds a public fingerprint column and a file journal. Existing vault rows remain. An upgrade keeps the newest three legacy pins if an older database has more. Repository serialization and SQLite triggers enforce three pins even during rapid writes. Public duplicate suggestions use SHA-256 over decoded content or the confirmed public image bytes. Older unindexed rows are not read to build fingerprints. The vault also makes no secret reads to find protected duplicates.

| Scenario | Handling |
| --- | --- |
| Picker cancelled, denied, or returns unusable data | Keep storage unchanged, release identifiable temporary copies, and offer another pick. |
| File copy fails or disk space is low | Keep the vault unchanged. Attempt to remove any partial copy. |
| File copy succeeds, then SQLite insert fails or the save is cancelled | Remove the staged file. Keep its journal entry if cleanup fails. |
| Save succeeds | Keep the journal entry associated with the referenced generated file under `Paths.document/kyvlo-vault-images`. |
| Delete succeeds, file or key deletion fails | The item stays deleted. Retry cleanup from the detail or vault screen. A later vault load also retries. Files and keys still referenced by a row are skipped. |
| File missing, corrupted, or outside the managed directory | Show a recovery message with retry and delete options. Cleanup only removes managed files. Older unmanaged image paths are preserved on disk and cannot be opened as managed images. |
| Gallery and photo decoding | No live camera is mounted. The app calls no camera or broad media permission request. The Android config blocks legacy broad external-storage permissions for future builds. The SDK libraries can declare permissions in the Expo Go host manifest. |

[Expo ImagePicker](https://docs.expo.dev/versions/v58.0.0/sdk/imagepicker.md) · [Expo Camera photo scanning](https://docs.expo.dev/versions/v58.0.0/sdk/camera.md#camerascanfromurlasyncurl-barcodetypes) · [Expo FileSystem](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem.md)

## Verification

`npm.cmd run test:vault` checks draft and import outcomes, filter partitions with 0, 1, 15 and 150 rows, rapid pinning and reopen order, public duplicates, protected metadata, simulated disk and image errors, failed SQL and SecureStore writes, and retrying failed deletion cleanup. The file and authentication adapters in these tests are simulated.

On Android and iOS Expo Go, verify picker cancellation and OS restrictions, a single code, a photo with zero or two codes, scope of temporary storage cleanup, app reopen, public vector and preserved original scanning from a second device, narrow screens and large text. Expo documents that iOS photo decoding handles QR and Android works best when the symbol fills most of the image. These device checks remain unverified.
