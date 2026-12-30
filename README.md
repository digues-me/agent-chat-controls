<h1 align="center">webxdc-native</h1>

<p align="center">
  <strong>Native inline chat primitives and bot cards over <a href="https://webxdc.org">WebXDC</a></strong><br>
  Questions, approvals, polls, sticker packs, live bot presence and avatars rendered natively in <a href="https://github.com/digues-me/digues-ios">Digues</a>, with automatic <code>index.html</code> fallback in <a href="https://github.com/trufae/parla">Parla</a> and any <a href="https://delta.chat">Delta Chat</a> client
</p>

<p align="center">
  <sub>Spec v1 &nbsp;·&nbsp; JSON Schema &nbsp;·&nbsp; Conformance Fixtures &nbsp;·&nbsp; MIT</sub>
</p>

<p align="center">
  <a href="#why">Why</a> &nbsp;·&nbsp;
  <a href="#types">Types</a> &nbsp;·&nbsp;
  <a href="#implementing-the-protocol-directly">Implementing</a> &nbsp;·&nbsp;
  <a href="#repo-layout">Repo layout</a> &nbsp;·&nbsp;
  <a href="#credits">Credits</a> &nbsp;·&nbsp;
  <a href="#license">License</a>
</p>

This repo ships the protocol spec, JSON Schemas, conformance fixtures and zero-dependency HTML/JS fallbacks. It is not a UI library

- **Want to connect an existing AI agent (Claude Code, Codex, Hermes, OpenClaw) to Delta Chat?** Use [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge)
- **Want a complete self-hosted personal AI agent over Delta Chat?** Use [minai](https://github.com/digues-me/minai)

## Why

WebXDC works well for full custom mini-apps where each app brings its own HTML UI. Opening a WebView just to vote in a poll, add a sticker pack, answer a bot question or approve a tool call feels heavy

`webxdc-native` is not for arbitrary WebXDC apps. It defines standard schemas for common chat primitives and bot cards where a consistent native bubble is the primary UI, and `index.html` acts as the compatibility fallback

A small `native.json` at the root of the `.xdc` zip declares a versioned `type`. Clients that support that type draw it natively inline using the same WebXDC status updates. Clients that do not, or that reject an invalid file, open `index.html` like any normal WebXDC app

## Types and support matrix

Core primitive rules (state versioning, sanitization, authority, channels, degradation) live in [`spec/primitives/core.md`](spec/primitives/core.md); the WebXDC / Delta Chat transport binding (`native.json`, `.xdc`, 8 KB envelopes, `webxdc_realtime` framing, trust boundaries) lives in [`spec/bindings/webxdc/core.md`](spec/bindings/webxdc/core.md)

### Implemented today

| Type | Version | Spec & fixtures | Detection in Digues | Fallback in Parla / Delta Chat | Bridge / minai | Spec |
| --- | --- | --- | --- | --- | --- | --- |
| `ask` | 1 | implemented (`v0.1`, schema + 12 fixtures) | `native.json` (native inline) | Interactive `index.html` | Both | [`spec/primitives/ask/v1.md`](spec/primitives/ask/v1.md) |
| `presence` | 1 | implemented (`v0.1`, schema + 4 primitive + 1 binding fixture, `webxdc_realtime`) | `native.json` (receive-only, native header) | Limited `index.html` (human states only) | Both | [`spec/primitives/presence/v1.md`](spec/primitives/presence/v1.md) |
| `bot-avatar` | 1 | implemented (`v0.1`, schema + 1 primitive + 3 archive binding fixtures) | `native.json` (native animated header) | Static poster (`selfavatar` synced) | Both | [`spec/primitives/bot-avatar/v1.md`](spec/primitives/bot-avatar/v1.md) |
| `bot-config` | 1 | implemented (`v0.1`, schema + 4 fixtures) | `native.json` (native card + settings sheet) | Interactive `index.html` | Both | [`spec/primitives/bot-config/v1.md`](spec/primitives/bot-config/v1.md) |
| `assistant-task` | 1 | implemented (`v0.1`, schema + 3 fixtures) | `native.json` (native inline + ticks) | Interactive `index.html` | Both | [`spec/primitives/assistant-task/v1.md`](spec/primitives/assistant-task/v1.md) |
| `poll` | 1 | shipped (schema) | Legacy `source_code_url` (`native.json` planned) | Interactive `index.html` | — | [`spec/primitives/poll/v1.md`](spec/primitives/poll/v1.md) |
| `sticker-pack` | 1 | shipped (schema) | Legacy `*.stickers.xdc` (`native.json` planned) | Interactive `index.html` | — | [`spec/primitives/sticker-pack/v1.md`](spec/primitives/sticker-pack/v1.md) |
| `sticker-catalog` | 1 | shipped (schema) | Legacy `*.catalog.xdc` (`native.json` planned) | Interactive `index.html` | — | [`spec/primitives/sticker-catalog/v1.md`](spec/primitives/sticker-catalog/v1.md) |

### Design proposals (spec drafts, not yet implemented)

| Type | Version | Transport / notes | Spec |
| --- | --- | --- | --- |
| `form` | 1 | durable ordered updates | [`spec/primitives/form/v1.md`](spec/primitives/form/v1.md) |
| `secret` | 1 | sealed X25519 handoff (native-only entry) | [`spec/primitives/secret/v1.md`](spec/primitives/secret/v1.md) |
| `screen` | 1 | ephemeral channel + WebRTC (native-only viewer) | [`spec/primitives/screen/v1.md`](spec/primitives/screen/v1.md) |
| `terminal` | 1 | ephemeral PTY stream (native-only viewer) | [`spec/primitives/terminal/v1.md`](spec/primitives/terminal/v1.md) |
| `html` | 1 | static sandboxed `card.html` snapshot | [`spec/primitives/html/v1.md`](spec/primitives/html/v1.md) |

## Planned next

- `poll` v2 + `signer_pk` / `sig`: signed updates so verified polls and bot cards work safely in group chats

## Implementing the protocol directly

If you are building a custom Delta Chat bot, channel plugin or client directly against JSON-RPC (instead of using [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge)):

- Implementer guide: [`docs/bot-guide.md`](docs/bot-guide.md)
- Pack the static `.ask.xdc` fallback: `./scripts/pack-ask-v1.sh`
- Pack the silent `.presence.xdc` realtime anchor: `./scripts/pack-presence-v1.sh`
- Minimal helpers: [`examples/ask-v1-python/ask_bot.py`](examples/ask-v1-python/ask_bot.py) and [`examples/ask-v1-typescript/ask-bot.ts`](examples/ask-v1-typescript/ask-bot.ts)

## Repo layout

- `spec/primitives/`: transport-agnostic core spec and versioned primitive specs
- `spec/bindings/webxdc/`: WebXDC / Delta Chat transport binding spec
- `schemas/primitives/` & `schemas/bindings/webxdc/`: JSON Schema files
- `fixtures/primitives/` & `fixtures/bindings/webxdc/`: shared conformance vectors
- `packs/`: canonical pinned `.xdc` packs (`presence-v1.presence.xdc`)
- `reference/`: zero-dependency HTML/JS fallbacks
- `docs/`: protocol implementation guides
- `examples/`: minimal Python and TypeScript bot helpers
- `scripts/`: packaging helpers (`pack-ask-v1.sh`, `pack-presence-v1.sh`, `pack-bot-config-v1.sh`, `pack-assistant-task-v1.sh`)
- `tests/`: conformance test runner (`node tests/conformance.mjs`)

## Credits

Made by Marc Güell Segarra in Valls with ❤️ and the help of AI ([ondori.dev](https://ondori.dev/))

Built on [WebXDC](https://webxdc.org) and [chatmail core](https://github.com/chatmail/core) by the chatmail and [Delta Chat](https://delta.chat) contributors

webxdc-native is independent and not affiliated with Delta Chat

## License

Licensed under the [MIT License](LICENSE)
