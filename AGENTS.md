# Agent Guidelines for webxdc-native

## Ecosystem parity (mandatory)
- `webxdc-native` is the source of truth for the protocol specs, JSON Schemas, conformance fixtures, and reference `.xdc` fallbacks.
- Whenever you add or change a stable `webxdc-native` type (`ask`, `presence`, `bot-avatar`, `bot-config`), its schema, its fixtures, or its reference `index.html`/`reduce.js`/`.xdc` packs, always check and track parity across **all three** downstream repos:
  - `/Volumes/development/projects/digues` (native iOS client)
  - `/Volumes/development/projects/minai` (self-hosted personal bot)
  - `/Volumes/development/projects/webxdc-native-bridge` (local CLI/MCP/hooks bridge for external agents — including `vendor/` fallbacks, fixtures, `UPSTREAM.md`, CLI, MCP, and `SKILL.md`)
- Never update `webxdc-native` + `minai` + `digues` while skipping `webxdc-native-bridge`. If a change is intentionally bot-only, document that explicitly; otherwise update the bridge in the same effort or flag it as a required follow-up.

## Verification
- After changing any spec, reducer, or fixture, run `node tests/conformance.mjs` and rebuild affected packs with `./scripts/pack-*.sh`.
