# My Cards

My Cards reads the three existing SQLite personas and orders them Professional, Social, Gaming. The carousel shows neighboring edges and offers labeled Previous and Next buttons. Returning from the editor refreshes the saved card without replacing the carousel. On a fresh install the three seeded identities offer setup actions.

| Persona | Editor fields | Direct link choices |
| --- | --- | --- |
| Professional | Full name, role or headline, phone, email, portfolio, LinkedIn and GitHub | Portfolio, LinkedIn, GitHub |
| Social | Display name, phone, Facebook, Messenger, Instagram and TikTok | Messenger, Facebook, Instagram, TikTok |
| Gaming | Gamer tag, Discord username, optional numeric Discord ID and Steam | Discord with a valid ID, Steam |

Only a name is required. The editor keeps field errors and URL previews with the matching input. It keeps a failed draft in memory, guards against double taps, and confirms before discarding unsaved changes via Cancel or navigation. A successful save emits one platform haptic when supported.

## Persistence and privacy

Schema v3 adds a checked `my_cards.primary_link_key` and copies previous selections from `primary_link_platform`. It preserves existing IDs and persona data. The legacy column stays in place. A cleared selection is stored as NULL in the new column. The existing persona uniqueness constraint still applies. Discord usernames and optional IDs remain separate in social JSON. Canonical profile URLs are derived from validated handles.

The QR display reads saved card data. vCard mode produces a vCard 3.0 contact with optional fields omitted when empty. Direct Link requires an explicit valid primary link, and in-app opening requires a destination preview, confirmation, and a second validation. The second device controls its own scan behavior. Opaque QR ink and a white quiet zone stay outside glass surfaces. Both modes enforce a 1 KiB payload limit.

Leaving the QR, changing persona or mode, and loss of foreground or navigation focus close the reveal. `QRCardDisplay` is the integration point for the shared brightness hook from Prompt 08. This checkpoint makes no brightness changes. The card flow uses the card repository and does not read Vault data. Haptics adds no runtime permission prompt. The Expo Haptics Android library declares the normal `VIBRATE` permission in its manifest.

## Verification

`npm.cmd run test:cards` verifies persona persistence across SQLite reopen, legacy selection migration, malformed fields, order, Discord without an ID, absent optional fields, link selection, density limits, and independent decoding of both QR matrices. It uses the same QR matrix encoder as the app renderer.

On a device, verify editing each persona, saving and relaunching, preserving selection when returning from edit, dirty Cancel and system Back, double taps, a 320–360 point screen with large system text, carousel swipe and button equivalence, haptics, and QR dismissal on backgrounding. Scan both modes using another phone and check the vCard add-contact proposal and Direct Link destination. Hardware checks remain unverified.
