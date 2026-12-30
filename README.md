<h1 align="center">chat-primitives</h1>

<p align="center">
  <strong>Transport-agnostic interactive chat primitives and bot cards</strong><br>
  Questions, approvals, background tasks, live bot settings, presence, animated avatars, polls and sticker packs — with <a href="spec/bindings/webxdc/core.md"><code>webxdc-native</code></a> as the first transport binding (native in <a href="https://github.com/digues-me/digues-ios">Digues</a>, automatic <code>index.html</code> fallback in <a href="https://github.com/trufae/parla">Parla</a> and <a href="https://delta.chat">Delta Chat</a>)
</p>

<p align="center">
  <sub>Spec v1 &nbsp;·&nbsp; JSON Schema &nbsp;·&nbsp; Conformance Fixtures &nbsp;·&nbsp; TypeScript SDK &nbsp;·&nbsp; MIT</sub>
</p>

<p align="center">
  <a href="#why">Why</a> &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#types-and-support-matrix">Types</a> &nbsp;·&nbsp;
  <a href="#typescript-sdk">SDK</a> &nbsp;·&nbsp;
  <a href="#repo-layout">Repo layout</a> &nbsp;·&nbsp;
  <a href="#credits">Credits</a>
</p>

This repo is the single source of truth for the **chat-primitives** protocol: transport-agnostic specs, JSON Schemas, conformance fixtures, the **WebXDC / Delta Chat transport binding (`webxdc-native`)**, canonical `.xdc` fallback packs, and a shared TypeScript SDK.

- **Want to connect an existing AI agent (Claude Code, Codex, Hermes, OpenClaw) to Delta Chat?** Use [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge)
- **Want a complete self-hosted personal AI agent over Delta Chat?** Use [minai](https://github.com/digues-me/minai)

## Why

Interactive chat elements (questions, tool approvals, background task progress, bot settings, live activity, polls, sticker packs) have clean, portable state machines that should not be coupled to a single messaging transport.

`chat-primitives` separates the **primitive contract** (schemas, pure reducers, sanitization, authority models, conformance fixtures) from **transport bindings** (how payloads are packaged, framed, and verified on a specific network).

The first transport binding, **`webxdc-native`** (formerly the name of this repository), carries these primitives over standard [WebXDC](https://webxdc.org) attachments and status updates without modifying the Delta Chat core: a tiny `native.json` at the zip root declares `(type, version)` so native clients render inline bubbles while every other client falls back to `index.html`.

## Architecture

1. **Primitives (`spec/primitives/`, `schemas/primitives/`, `fixtures/primitives/`, `src/primitives/`)**
   - 100% transport-agnostic and browser-safe (zero `node:*` imports, compile-time enforced via `tsconfig.primitives.json` with `"types": []`).
   - Defines versioned payloads (`v`, `seq`, `rev`), pure reducers, plain-text sanitization, durable vs ephemeral channel semantics, authority models, and degradation orders.
2. **Transport bindings (`spec/bindings/webxdc/`, `schemas/bindings/webxdc/`, `fixtures/bindings/webxdc/`, `packs/`, `src/webxdc/`)**
   - Maps primitives onto WebXDC / Delta Chat: `.xdc` packaging, `native.json`, `index.html` fallbacks, 8,192-byte status-update fitting, 21-byte `webxdc_realtime` (Iroh) framing, non-rotating anchor rules, Delta Chat trust boundaries, `bot-avatar` ZIP validation, and legacy detection.
   - Additional transports (HTTP/WebSocket, Matrix, Nostr, local IPC) can add a new binding under `bindings/` without touching any primitive spec or reducer.

## Types and support matrix

Core primitive rules live in [`spec/primitives/core.md`](spec/primitives/core.md); the WebXDC / Delta Chat transport binding lives in [`spec/bindings/webxdc/core.md`](spec/bindings/webxdc/core.md).

### Implemented today

| Type | Version | Spec & fixtures | Detection in Digues | Fallback in Parla / Delta Chat | Bridge / minai | Spec |
| --- | --- | --- | --- | --- | --- | --- |
| `ask` | 1 | implemented (`v0.2`, schema + 12 fixtures) | `native.json` (native inline) | Interactive `index.html` | Both | [`spec/primitives/ask/v1.md`](spec/primitives/ask/v1.md) |
| `presence` | 1 | implemented (`v0.2`, schema + 4 primitive + 1 binding fixture) | `native.json` (receive-only, native header) | Limited `index.html` (human states only) | Both | [`spec/primitives/presence/v1.md`](spec/primitives/presence/v1.md) |
| `bot-avatar` | 1 | implemented (`v0.2`, schema + 1 primitive + 3 archive binding fixtures) | `native.json` (native animated header) | Static poster (`selfavatar` synced) | Both | [`spec/primitives/bot-avatar/v1.md`](spec/primitives/bot-avatar/v1.md) |
| `bot-config` | 1 | implemented (`v0.2`, schema + 4 fixtures) | `native.json` (native card + settings sheet) | Interactive `index.html` | Both | [`spec/primitives/bot-config/v1.md`](spec/primitives/bot-config/v1.md) |
| `assistant-task` | 1 | implemented (`v0.2`, schema + 3 fixtures) | `native.json` (native inline + ticks) | Interactive `index.html` | Both | [`spec/primitives/assistant-task/v1.md`](spec/primitives/assistant-task/v1.md) |
| `poll` | 1 | shipped (schema) | Legacy `source_code_url` (`native.json` planned) | Interactive `index.html` | — | [`spec/primitives/poll/v1.md`](spec/primitives/poll/v1.md) |
| `sticker-pack` | 1 | shipped (schema) | Legacy `*.stickers.xdc` (`native.json` planned) | Interactive `index.html` | — | [`spec/primitives/sticker-pack/v1.md`](spec/primitives/sticker-pack/v1.md) |
| `sticker-catalog` | 1 | shipped (schema) | Legacy `*.catalog.xdc` (`native.json` planned) | Interactive `index.html` | — | [`spec/primitives/sticker-catalog/v1.md`](spec/primitives/sticker-catalog/v1.md) |

### Design proposals (spec drafts, not yet implemented)

| Type | Version | Channel / notes | Spec |
| --- | --- | --- | --- |
| `form` | 1 | durable ordered updates | [`spec/primitives/form/v1.md`](spec/primitives/form/v1.md) |
| `secret` | 1 | sealed X25519 handoff (native-only entry) | [`spec/primitives/secret/v1.md`](spec/primitives/secret/v1.md) |
| `screen` | 1 | ephemeral channel + WebRTC (native-only viewer) | [`spec/primitives/screen/v1.md`](spec/primitives/screen/v1.md) |
| `terminal` | 1 | ephemeral PTY stream (native-only viewer) | [`spec/primitives/terminal/v1.md`](spec/primitives/terminal/v1.md) |
| `html` | 1 | static sandboxed `card.html` snapshot | [`spec/primitives/html/v1.md`](spec/primitives/html/v1.md) |

## TypeScript SDK

Both [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge) and [minai](https://github.com/digues-me/minai) consume this repo directly via git tag:

```json
{
  "dependencies": {
    "chat-primitives": "github:digues-me/chat-primitives#v0.2.0"
  }
}
```

Subpath exports:

- `chat-primitives/primitives` — pure types, sanitizers, builders, action parsers, and reducers (`ask`, `presence`, `bot-avatar`, `bot-config`, `assistant-task`)
- `chat-primitives/webxdc` — 8 KB WebXDC envelope builders & fitters, 21-byte realtime frame codec, `bot-avatar` ZIP validator, and canonical `.xdc` pack loaders (`getAskXdcBuffer`, `getPresenceXdcBuffer`, `getBotConfigXdcBuffer`, `getAssistantTaskXdcBuffer`)
- `chat-primitives/fixtures/*` & `chat-primitives/schemas/*` — official conformance vectors and JSON Schemas

For custom bots outside Node.js, see [`docs/bot-guide.md`](docs/bot-guide.md), [`examples/ask-v1-python/ask_bot.py`](examples/ask-v1-python/ask_bot.py), and [`examples/ask-v1-typescript/ask-bot.ts`](examples/ask-v1-typescript/ask-bot.ts).

## Repo layout

- `spec/primitives/` & `spec/bindings/webxdc/`: core and versioned specs
- `schemas/primitives/` & `schemas/bindings/webxdc/`: JSON Schema files (v1 `$id`s preserved for compatibility)
- `fixtures/primitives/` & `fixtures/bindings/webxdc/`: shared conformance vectors
- `src/primitives/` & `src/webxdc/`: TypeScript SDK source (enforced boundary)
- `packs/`: canonical `.xdc` packs (with SHA-256 lock on `presence-v1.presence.xdc`)
- `reference/`: zero-dependency HTML/JS fallbacks
- `tools/bot-avatar/`: model-agnostic animated avatar pack builder
- `tests/`: JSON Schema conformance runner + SDK boundary & parity suite (`npm test`)

## Credits

Made by Marc Güell Segarra in Valls with ❤️ and the help of AI ([ondori.dev](https://ondori.dev/))

WebXDC binding built on [WebXDC](https://webxdc.org) and [chatmail core](https://github.com/chatmail/core) by the chatmail and [Delta Chat](https://delta.chat) contributors

chat-primitives is independent and not affiliated with Delta Chat

## License

Licensed under the [MIT License](LICENSE)
