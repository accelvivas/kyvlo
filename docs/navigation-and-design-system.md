# Navigation and design system

The root stack uses `(tabs)` as its deep-link anchor. Only the three files under `(tabs)` become tabs. Detail parameters carry a local record ID. Repository reads project only the metadata needed for navigation.

| Route | Presentation and entry | Back path and content structure |
| --- | --- | --- |
| `/` | My Cards tab | Kyvlo masthead with Contacts, title, one persona in focus, then swipe or Previous/Next controls. The action opens the selected card. |
| `/vault` | QR Vault tab | Title, Add QR, pinned shortcuts when available, then concise saved rows. Fresh installs show an empty message. |
| `/scan` | Scan tab | Title, dark scan frame, and availability message. The foreground gate owns the scan canvas and the tab bar uses the solid material here. |
| `/card/[id]` | Stack screen from a real persona card | Native back returns to My Cards. The body shows the edit shell or an invalid/missing-record state. |
| `/vault/add` | Modal from Add QR | Close, Android Back, and iOS dismissal are available through the native stack. A single scroll owner contains the creation shell. |
| `/vault/view/[id]` | Stack screen from a saved row or pinned shortcut | Native back returns to Vault. The shell reads the display title only and renders no QR image or payload. |
| `/contacts` | Stack screen from the My Cards header | Native back returns to My Cards. A name field comes before the read-only directory. Text input lives within the primary scroll view. |
| `/contacts/[id]` | Stack screen from a Contact row | Native back returns to the directory. The body shows the contact heading or a recoverable missing-record message. |
| Unmatched path | Stack recovery screen | Invalid paths including missing URL segments get an explicit way back. Cold deep links have the tab anchor when there is no in-app origin. |

A new database has seeded persona cards. Vault and Contacts only show detail links when there are saved records. Their detail routes can also be opened directly with an existing ID. Malformed, repeated, missing, or nonexistent IDs have recovery paths, and repository failures offer a retry.

## Design rationale

The previous routes shared a heading-and-description placeholder. Each primary tab now establishes a different starting point. My Cards gives the identity the visual focus. Vault exposes access to frequent items in a compact pinned section above the directory. Scan dedicates the available scene to its future camera area.

The existing theme remains the source for typography, spacing, the persona accents and the near-black palette. Added tokens cover visible focus, dark and bright camera surfaces, a guide stroke and a four-module QR quiet zone. The future QR itself stays opaque black on white.

`Screen` owns safe areas and vertical scrolling. It reserves the floating tab bar height and uses iOS keyboard avoidance for keyboard-aware routes. The identity pager scrolls horizontally, responds to the measured viewport, and offers text buttons for users who do not swipe. `GlassSurface` has quiet, floating and modal treatments. The only live blur is behind the floating tab bar outside Scan. Android API 31+ uses the active screen’s blur target. Unsupported platforms and quiet or modal treatments use opaque dark surfaces. `GlassAction` and directory rows use immediate press and focus feedback. The pager’s explicit controls skip programmatic animation.

## Lifecycle, privacy and QA

- The scan canvas unmounts when the tab is unfocused or the application is inactive. Camera permission requests and streams are deferred. The shared state component supports permission denial with a recovery action when that flow is introduced.
- There is no QR brightness or protected display in this checkpoint. A future focused foreground viewer must couple `getSecret` to an abort signal, clear on revocation and abort on blur or unmount. Brightness changes must be scoped to visible QR presentation and restored on exit. The navigation shell does not read protected payloads, show source image URIs, or put contact data in route parameters.
- **Static checks.** Three declared tabs, flexible wrapping at large text sizes, 48-point minimum control targets, explicit selected-state text and icon treatment, search field label, and no added motion effect. On the base surface the active blue contrast is 5.28:1, muted text 7.96:1, and white text 16.66:1. Persona accent text on the same surface is at least 4.53:1.
- **Device checks pending.** At 320–360 points and at large system text sizes, check the masthead, wrapping, pager controls, tab labels and last scroll row. With VoiceOver or TalkBack, check focus order, tab selection, carousel controls, and state announcements. Check keyboard opening and dismissal, modal swipe and Close, Android system Back, iOS native back, invalid cold links and tab-state restoration. Check tab contrast on both plain and detailed backgrounds and the older Android solid fallback. Camera resource behavior remains pending camera integration.

Editing, QR creation and display, camera access, contact management, and protected viewer UI are deferred.
