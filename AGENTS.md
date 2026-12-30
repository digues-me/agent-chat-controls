# Agent Guidelines for chat-primitives (formerly webxdc-native)

## Architecture & Ecosystem parity (mandatory)
- This repo is the single source of truth for:
  1. **Transport-agnostic primitives**: `spec/primitives/`, `schemas/primitives/`, `fixtures/primitives/`, and `src/primitives/` (zero `node:*`, zero `webxdc`, compile-time enforced by `tsconfig.primitives.json` with `"types": []`).
  2. **WebXDC / Delta Chat transport binding (`webxdc-native`)**: `spec/bindings/webxdc/`, `schemas/bindings/webxdc/`, `fixtures/bindings/webxdc/`, `packs/` (canonical `.xdc` packs with SHA-256 lock on `packs/presence-v1.presence.xdc`), `reference/`, and `src/webxdc/`.
- Whenever you change a stable primitive (`ask`, `presence`, `bot-avatar`, `bot-config`, `assistant-task`), update specs, schemas, fixtures, and the TypeScript SDK in this repo first, bump the release tag (`v0.x.y`), and update downstream consumers:
  - `/Volumes/development/projects/webxdc-native-bridge` (consumes `chat-primitives` via git tag; no `vendor/` tree)
  - `/Volumes/development/projects/minai` (consumes `chat-primitives` via git tag; no `vendor/` tree; deploy with `./scripts/deploy-vm.sh --install` when dependency changes)
  - `/Volumes/development/projects/digues` (native iOS client — keep Swift reducers in parity with `fixtures/primitives/`)

## Verification
- Always run `npm run typecheck && npm run build && npm test` (which runs `tests/conformance.mjs` with JSON Schema validation + `packs/presence-v1.presence.xdc` SHA-256 lock + `tests/sdk.test.ts` boundary & parity checks).
- Never silently rebuild `packs/presence-v1.presence.xdc`: changing its bytes rotates Iroh gossip topics on live chats.
