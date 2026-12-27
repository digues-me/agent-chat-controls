<h1 align="center">webxdc-native</h1>

<p align="center">
  <strong>Open spec for rendering <a href="https://webxdc.org">WebXDC</a> cards natively in Delta Chat clients</strong><br>
  Native inline UI in <a href="https://github.com/digues-me/digues-ios">Digues</a>, with automatic <code>index.html</code> fallback in <a href="https://github.com/trufae/parla">Parla</a> and any <a href="https://delta.chat">Delta Chat</a> client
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

WebXDC lets bots and users ship interactive apps over Delta Chat and chatmail without servers or core changes. That works well for full mini-apps, but opening a WebView just to answer a quick question, approve a command, vote in a poll or add a sticker pack feels heavy

`webxdc-native` puts a small `native.json` at the root of an `.xdc` zip to declare a versioned `type`. Clients that support that type draw it natively inline using the same WebXDC status updates. Clients that do not, or that reject an invalid file, open `index.html` like any normal WebXDC app

## Types

Core envelope, `native.json` rules, trust boundaries, text sanitization and `webxdc_realtime` framing live in [`spec/core.md`](spec/core.md)

### Agents and bots (1:1)

| Type | Version | Status | Spec |
| --- | --- | --- | --- |
| `ask` | 1 | draft (`v0.1`) | [`spec/types/ask/v1.md`](spec/types/ask/v1.md) |
| `assistant-task` | 1 | draft | [`spec/types/assistant-task/v1.md`](spec/types/assistant-task/v1.md) |
| `form` | 1 | draft | [`spec/types/form/v1.md`](spec/types/form/v1.md) |
| `secret` | 1 | draft | [`spec/types/secret/v1.md`](spec/types/secret/v1.md) |
| `screen` | 1 | draft (requires `webxdc_realtime`) | [`spec/types/screen/v1.md`](spec/types/screen/v1.md) |
| `terminal` | 1 | draft (requires `webxdc_realtime`) | [`spec/types/terminal/v1.md`](spec/types/terminal/v1.md) |
| `bot-config` | 1 | draft | [`spec/types/bot-config/v1.md`](spec/types/bot-config/v1.md) |
| `bot-avatar` | 1 | draft | [`spec/types/bot-avatar/v1.md`](spec/types/bot-avatar/v1.md) |

### Chat and messaging

| Type | Version | Status | Spec |
| --- | --- | --- | --- |
| `poll` | 1 | shipped | [`spec/types/poll/v1.md`](spec/types/poll/v1.md) |
| `presence` | 1 | draft (requires `webxdc_realtime`) | [`spec/types/presence/v1.md`](spec/types/presence/v1.md) |
| `html` | 1 | draft | [`spec/types/html/v1.md`](spec/types/html/v1.md) |

### Other

| Type | Version | Status | Spec |
| --- | --- | --- | --- |
| `sticker-pack` | 1 | shipped | [`spec/types/sticker-pack/v1.md`](spec/types/sticker-pack/v1.md) |
| `sticker-catalog` | 1 | shipped | [`spec/types/sticker-catalog/v1.md`](spec/types/sticker-catalog/v1.md) |

## Planned next

- `poll` v2 + `signer_pk` / `sig`: signed updates so verified polls and bot cards work safely in group chats

## Implementing the protocol directly

If you are building a custom Delta Chat bot, channel plugin or client directly against JSON-RPC (instead of using [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge)):

- Implementer guide: [`docs/bot-guide.md`](docs/bot-guide.md)
- Pack the static `.ask.xdc` fallback: `./scripts/pack-ask-v1.sh`
- Minimal helpers: [`examples/ask-v1-python/ask_bot.py`](examples/ask-v1-python/ask_bot.py) and [`examples/ask-v1-typescript/ask-bot.ts`](examples/ask-v1-typescript/ask-bot.ts)

## Repo layout

- `spec/`: core spec and versioned types
- `schemas/`: JSON Schema files
- `fixtures/`: shared conformance vectors (updates → expected state)
- `reference/`: zero-dependency HTML/JS fallbacks
- `docs/`: protocol implementation guides
- `examples/`: minimal Python and TypeScript bot helpers
- `scripts/`: packaging helpers (`pack-ask-v1.sh`)
- `tests/`: conformance test runner (`node tests/conformance.mjs`)

## Credits

Made by Marc Güell Segarra in Valls with ❤️ and the help of AI ([ondori.dev](https://ondori.dev/))

Built on [WebXDC](https://webxdc.org) and [chatmail core](https://github.com/chatmail/core) by the chatmail and [Delta Chat](https://delta.chat) contributors

webxdc-native is independent and not affiliated with Delta Chat

## License

Licensed under the [MIT License](LICENSE)
