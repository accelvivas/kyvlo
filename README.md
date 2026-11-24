# Kyvlo

Kyvlo is an offline-first digital business card and daily QR wallet. The project includes its Expo Router foundation and a versioned local SQLite data layer. It intentionally contains no camera, QR rendering, secret storage, account, analytics, or network-backed feature implementation.

## Requirements

- Node.js 22.13+ on 22.x, 24.3+ on 24.x, or Node.js 26+
- npm
- A compatible Expo Go build for SDK 58 for supported device testing

## Start

```sh
npm install
npm run start
```

On Windows systems that block PowerShell script shims, use:

```powershell
npm.cmd install
npx.cmd expo start
```

## Quality checks

```sh
npm run typecheck
npm run lint
npx expo-doctor@latest
```

## Routes

The SDK 58 template uses `src/app` as its Expo Router root.

- `/(tabs)` — exactly three tabs: My Cards, QR Vault, and Scan
- `/card/[id]` — future card details placeholder
- `/vault/add` and `/vault/view/[id]` — future QR placeholders
- `/contacts` and `/contacts/[id]` — future contact placeholders

See [docs/phase1-foundation.md](docs/phase1-foundation.md) for the full foundation record and device-test limitations.

See [docs/data-layer.md](docs/data-layer.md) for schema v1, repository APIs, recovery behavior, and SQLite verification steps.
