# Agent Guidelines for agent-chat-controls

## Architecture (strictly transport-agnostic)
- This repo is the single source of truth for **transport-agnostic agent chat controls** (formerly `chat-primitives`): `spec/`, `schemas/`, `fixtures/`, and `src/` (`ask`, `assistant-task`, `bot-config`, `presence`, `bot-avatar`, plus drafts `form`, `secret`, `screen`, `terminal`).
- **Zero transport code or Node APIs:** `tsconfig.json` enforces `"types": []` and `tests/conformance.mjs` fails on any `node:*`, `Buffer`, `process`, or dynamic import in `src/`.
- WebXDC / Delta Chat transport rules (`.xdc`, `native.json`, `index.html` fallbacks, 8 KB envelopes, `webxdc_realtime` framing, `bot-avatar` ZIP tools, `poll`, `sticker-pack`, `sticker-catalog`, `html`) live in `/Volumes/development/projects/webxdc-native` (`digues-me/webxdc-native`).

## Ecosystem parity
- Whenever you change a stable primitive here, bump the release tag (`v0.x.y`) and update downstream consumers:
  - `/Volumes/development/projects/webxdc-native`
  - `/Volumes/development/projects/webxdc-native-bridge`
  - `/Volumes/development/projects/minai`
  - `/Volumes/development/projects/digues` (Swift reducers & conformance fixtures)

## Verification
- Always run `npm run typecheck && npm run build && npm test`.
