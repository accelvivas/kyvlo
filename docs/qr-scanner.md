# QR scanner

The Scan tab mounts the rear camera only when the route is focused, the app is active, camera permission is granted, and the current session is ready. A first visit offers **Allow camera**. Later denial offers a retry or device settings as appropriate. The gallery remains available without camera permission on supported mobile devices. No prompt is shown at startup. iOS app configuration describes QR scanning as the reason for camera access. Expo Go owns its native permission dialog.

| Session | Camera | Transition |
| --- | --- | --- |
| Ready | Mounted only when the permission and lifecycle checks pass | The first QR callback takes the active ticket and opens review. Stale callbacks are ignored. |
| Gallery | Unmounted | The system picker may briefly take foreground focus. A single decoded code opens review after the Scan tab is active again. Zero results, multiple results and cancellation return to the previous ready or paused state. |
| Review | Unmounted | Scan Again issues a fresh ticket. Close, Back, route blur and background clear the result and pause the scanner. |
| Paused | Unmounted | Scan Again starts the camera. An explicit gallery action can also start a photo scan. |

The frame is a visual guide. It does not restrict the native decoder to a region. The SDK has a torch property and guards unsupported hardware natively. It exposes no reliable JS flash-capability or torch-completion callback for this flow. The button requests the torch only after camera readiness and resets on scan completion or interruption. A camera error offers retry with the torch off.

Camera and gallery prefer the encoded barcode value when Expo supplies it and use the display value as a fallback. Gallery uses the SDK 58 system picker, native scanning and the shared offline PNG fallback. Both paths lead to the same review and action flow. The scanner cleans up its temporary files when processing ends. [Expo Camera](https://docs.expo.dev/versions/v58.0.0/sdk/camera.md) · [Expo ImagePicker](https://docs.expo.dev/versions/v58.0.0/sdk/imagepicker.md)

## Result actions

| Result | Allowed action |
| --- | --- |
| vCard | Review contact details and edit before saving to Kyvlo. The separate OS contact form can export the original reviewed scan without saving a Kyvlo record. |
| Wi-Fi | Review SSID and security without displaying the password. An explicit save stores the QR in the protected Vault. |
| URL | Review the canonical host and full destination, or the mail/phone recipient. Known HTTPS social destinations and PayPal.Me links get specific labels. Confirm and open revalidates the target and active ticket before asking the OS to handle it. Copy and eligible Vault save are separate actions. |
| Structured payment | Recognized merchant-presented EMV-style data offers a format summary and optional protected storage. Unsupported payment formats and custom app schemes have no launch action. |
| Text | Display inert text with unsafe control characters stripped. Copy and Vault save are explicit actions. Recognized private content is hidden and can be saved only as protected. |
| Invalid or unsupported | Display a typed explanation. Unsafe schemes, malformed payloads and oversized values have no open or save action. |

Results remain in the current scan session and are cleared when the app backgrounds or the route closes. Clipboard writes and Vault or contact saves require an explicit action. Scanning is offline. Confirmed links and contact export hand reviewed data to the OS.

## Verification

Run `npm.cmd run test:scanner` for the ticket latch, gallery results, lifecycle and permission gates, malformed data handling, and confirmed URL dispatch. `node --test tests/*.test.cjs` also runs the existing vault, viewer, protocol and card suites.

| Device QA | Android | iOS |
| --- | --- | --- |
| First permission, denial, blocked state, settings permission change and unavailable camera | Not tested | Not tested |
| Rapid frames, switching tabs, background, repeated Scan Again and Back from review | Not tested | Not tested |
| Torch enabled where available, unsupported torch and camera mount recovery | Not tested | Not tested |
| Gallery cancellation, restrictions, unsupported image, zero QR, multiple QRs and one readable QR | Not tested | Not tested |
| Offline vCard/Wi-Fi/text reviews, guarded destination handoff, large text and 320–360 pt layouts | Not tested | Not tested |

The app remains portrait-oriented. Verify resizing where the platform supports multi-window or a resized viewport. No connected Android device or iOS simulator was available for this checkpoint.
