# Protected QR viewer

The vault route receives an item ID. It reads metadata on entry and initially renders a locked screen for protected items. Unlock requires an active route, native capture protection, and a successful OS prompt. Only then does the repository read SecureStore and publish the value to the current viewer. Protected values have no copy, share, link, or image action.

```mermaid
stateDiagram-v2
    [*] --> LOCKED
    LOCKED --> AUTHENTICATING: User taps Unlock
    AUTHENTICATING --> UNLOCKED: Capture guard active, native success, key available
    AUTHENTICATING --> DENIED: Capture unavailable, auth failure, cancel, or missing key
    DENIED --> AUTHENTICATING: User retries
    AUTHENTICATING --> LOCKED: Route leaves or app backgrounds
    UNLOCKED --> LOCKED: Lock, blur, background, delete, or unmount
```

Every attempt has a revocable token and an abort signal. The UI clears its payload before canceling work. An OS prompt that is still resolving keeps exclusive ownership of the native prompt, even after the original route has left. A late result or callback is discarded. Android window blur and iOS inactive states revoke a visible code. The native prompt itself can temporarily take window focus. A genuine background transition always cancels an in-flight attempt. Resuming requires a new tap and fresh authentication.

## Platform conditions

- **Android:** Check hardware and enrolled security level. Request strong biometrics and allow supported device credentials on Android 11 or later. Older Android deliberately requires strong biometrics because the legacy credential flow can background the activity. Native authentication makes the final decision.
- **iOS:** Face ID is unavailable in Expo Go. The SDK's device-owner policy can authenticate with a passcode when the OS offers it. Touch ID is supported where available. An absent, unavailable or failed method leaves the item locked.
- **Capture:** Apply Android secure-window protection, or iOS screenshot and recording protection plus app-switcher shielding. If protection setup fails, the code stays locked. The capture hold outlives removal of the QR view. Protection is subject to OS and Expo Go behavior and cannot prevent filming with another device. KYVLO does not register screenshot listeners or ask for media permission.
- **Keychain and Keystore:** This is deliberate app-level authentication. SecureStore is not configured for hardware-enforced authentication on every read. Missing or invalidated values never fall back to plaintext. Removing the item and importing it again is the recovery option.

[Expo LocalAuthentication](https://docs.expo.dev/versions/v58.0.0/sdk/local-authentication.md) · [Expo ScreenCapture](https://docs.expo.dev/versions/v58.0.0/sdk/screen-capture.md) · [Expo SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore.md)

## Brightness ownership

Android card and vault presentations use one serialized brightness lease. A vector renderer joins only after the QR mounts and lays out. An original image joins after it loads. The add-sheet preview uses normal brightness. Joining takes one baseline for the active presentation group, then requests an activity brightness of 1.0. A fixed activity override restores to its exact captured number. An activity that was inheriting system brightness resumes inheritance, so automatic brightness can continue responding to ambient light.

Leaving during the baseline read skips the write. Leaving during the boost waits for that write and then restores. Overlapping owners cannot overwrite each other's baseline. If a write rejects, the lease treats it as potentially applied and tries to restore. If restoration rejects, it retains the original baseline and retries on the next lifecycle sync before accepting a new baseline.

iOS leaves brightness unchanged because the SDK setter would adjust display-wide brightness beyond the activity-scoped policy. No system-setting setter or brightness permission request is used. A failed Android boost leaves the QR usable. [Expo Brightness](https://docs.expo.dev/versions/v58.0.0/sdk/brightness.md)

## Verification matrix

| Check | Automated evidence | Device follow-up |
| --- | --- | --- |
| Locked entry, success, cancellation and missing key | Session tests prevent the read on capture failure, track transitions and ignore stale data. Repository tests simulate missing/invalid keys, revocation and late prompt completion. | Try real biometric success, cancellation, no device lock, lockout, iOS Expo Go passcode and rapid back/reopen. |
| Background, screenshot, and split-screen | Session tests clear a backgrounded reveal and prevent a result after abort. | Try app switch, lock, app-switcher thumbnails, screenshot and Android split-screen/notification shade. Confirm a fresh prompt is required after returning. |
| Brightness before, during and after | Simulated fixed baseline **0.3175** restores to **0.3175** exactly and inherited mode is restored. Tests cover overlapping owners, pending reads and writes, missing baseline and restoration retry. | Record the Android app brightness before, during and after public and protected presentations. Check hardware Back, switching viewers, background, and the card modal window. Confirm iOS brightness stays unchanged. |
| QR and image display | Existing tests decode QR matrices and verify managed-image behavior with injected adapters. | Scan vector and contained image with another phone. Check a narrow phone and large text for unclipped controls and QR quiet zone. |

Native measurements and the device follow-ups are **NOT TESTED** in this checkpoint. Run `npm.cmd run test:viewer` and `npm.cmd run test:vault` for the simulated lifecycle evidence.
