# Phase 1 foundation

Recorded on 2026-11-24 (Asia/Manila).

## Outcome

KYVLO was created in the existing empty `kyvlo` workspace with the official `default@sdk-58` create-expo-app template. The template's repository instructions designate `src/app` as the route root, so the requested route structure is represented under `src/app` without nesting another project.

## Environment and preflight

- OS: Windows; PowerShell 5.1.26100.9818
- Node.js: 24.14.0; compatible with SDK 58's documented 24.3+ requirement
- npm/npx: use `npm.cmd` and `npx.cmd`; PowerShell execution policy blocks their `.ps1` shims
- Workspace: `C:\Users\Gian Accel Hernandez\Documents\Projects\kyvlo`; empty before scaffolding
- Android: ASUS GlideX `adb.exe` found; no connected devices listed
- iOS: Xcode tooling unavailable on Windows
- Registry access: succeeded after npm network/cache permission was granted

The generated project resolves Expo SDK 58.0.0 with `expo ~58.0.26`, React Native 0.88.1, and React 19.3.0.

## Configuration

- Name: `Kyvlo`; slug and scheme: `kyvlo`
- Android package and iOS bundle: `com.kyvlo.app`
- Portrait orientation; dark wallet presentation; light status bar
- Entrypoint: `expo-router/entry`; typed routes enabled
- Strict TypeScript; `@/*` maps to `src/*`

## Structure

```text
src/
  app/
    _layout.tsx
    (tabs)/_layout.tsx
    (tabs)/index.tsx
    (tabs)/vault.tsx
    (tabs)/scan.tsx
    card/[id].tsx
    vault/add.tsx
    vault/view/[id].tsx
    contacts/index.tsx
    contacts/[id].tsx
  components/common/PlaceholderScreen.tsx
  components/cards/
  components/qr/
  constants/theme.ts
  db/
  hooks/
  types/
  utils/
docs/phase1-foundation.md
```

The empty feature directories are organizational boundaries only. No fake database, QR, card, hook, utility, or type implementations were added.

The tab navigator exposes exactly My Cards, QR Vault, and Scan. Future stack routes are visual placeholders only.

## Dependencies and scope

Direct runtime dependencies are limited to the Expo/Router foundation packages from the SDK 58 template. Demo-only packages were removed. ESLint, Expo's ESLint config, React types, and TypeScript are development dependencies.

Deferred: SQLite, SecureStore, camera, QR rendering, gallery, contacts, and biometrics. No EAS, prebuild, dev client, custom native package, or native project was introduced.

`npm install` reported three moderate audit findings. No `--force` remediation was attempted because it could introduce breaking changes; Expo Doctor validates the dependency set.

## Commands and results

```text
npx.cmd create-expo-app@latest . --template default@sdk-58 --yes
  PASS — scaffold and dependency install completed

npx.cmd expo-doctor@latest
  PASS — 20/20 checks

npx.cmd tsc --noEmit
  PASS — no diagnostics

npx.cmd eslint .
  PASS — no diagnostics

npx.cmd expo start --clear --localhost (CI=1)
  PASS — Metro listened on localhost:8081

GET /.expo/.virtual-metro-entry.bundle?platform=android&dev=true&minify=false
  PASS — HTTP 200; Android bundle compiled 1,293 modules

adb devices -l
  NOT TESTED ON HARDWARE — no connected Android device
```

`npx.cmd expo lint` installed Expo's recommended ESLint packages but then incorrectly reported ESLint 9.39.5 as older than 8.57. Direct ESLint with the generated Expo flat config passes; `npm run lint` uses that working invocation.

## Expo Go and device limits

Expo lists SDK 58-compatible downloads at `expo.dev/go`. Each Expo Go build supports one SDK, so a client must specifically support SDK 58; the project was not moved to another SDK.

No phone or emulator was connected, so visual tab navigation is NOT TESTED. Current Expo mismatch guidance says physical iOS for SDK 54+ can require `eas go`/TestFlight and Apple Developer membership. Phase 1 prohibits EAS and this host is Windows, so physical iOS remains outside verification. Android users can install the SDK 58 build from `expo.dev/go` if the store client is mismatched.

## Verdict

**READY for Prompt 02.** Code, configuration, typecheck, lint, Expo Doctor, and Android Metro bundling pass. Only physical-device visual confirmation remains NOT TESTED and does not block the SQLite data-layer prompt.
