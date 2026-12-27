# webxdc-native

open spec for rendering [WebXDC](https://webxdc.org) cards natively in Delta Chat clients ([Digues](https://github.com/digues-me/digues-ios), [Parla](https://github.com/trufae/parla), and any [Delta Chat](https://delta.chat) client via the bundled `index.html` fallback)

this repo ships the protocol spec, JSON Schemas, conformance fixtures, and zero-dependency HTML/JS fallbacks. it is not a UI library

- **want to connect an existing AI agent (Claude Code, Codex, Hermes, OpenClaw) to your phone?** use [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge)
- **want a complete self-hosted personal AI agent over Delta Chat?** use [minai](https://github.com/digues-me/minai)

## why

WebXDC lets bots and users ship interactive apps over Delta Chat and Chatmail without servers or core changes. that works well for full mini-apps, but opening a WebView just to answer a quick question, approve a command, vote in a poll, or add a sticker pack feels heavy

`webxdc-native` puts a small `native.json` at the root of an `.xdc` zip to declare a versioned `type`. clients that support that type draw it natively inline using the same WebXDC status updates. clients that do not, or that reject an invalid file, open `index.html` like any normal WebXDC app

## types

core envelope, `native.json` rules, trust boundaries, text sanitization, and `webxdc_realtime` framing live in [`spec/core.md`](spec/core.md)

### agents and bots (1:1)

| type | version | status | spec |
| --- | --- | --- | --- |
| `ask` | 1 | draft (`v0.1`) | [`spec/types/ask/v1.md`](spec/types/ask/v1.md) |
| `assistant-task` | 1 | draft | [`spec/types/assistant-task/v1.md`](spec/types/assistant-task/v1.md) |
| `form` | 1 | draft | [`spec/types/form/v1.md`](spec/types/form/v1.md) |
| `secret` | 1 | draft | [`spec/types/secret/v1.md`](spec/types/secret/v1.md) |
| `screen` | 1 | draft (requires `webxdc_realtime`) | [`spec/types/screen/v1.md`](spec/types/screen/v1.md) |
| `terminal` | 1 | draft (requires `webxdc_realtime`) | [`spec/types/terminal/v1.md`](spec/types/terminal/v1.md) |
| `bot-config` | 1 | draft | [`spec/types/bot-config/v1.md`](spec/types/bot-config/v1.md) |
| `bot-avatar` | 1 | draft | [`spec/types/bot-avatar/v1.md`](spec/types/bot-avatar/v1.md) |

### chat and messaging

| type | version | status | spec |
| --- | --- | --- | --- |
| `poll` | 1 | shipped | [`spec/types/poll/v1.md`](spec/types/poll/v1.md) |
| `presence` | 1 | draft (requires `webxdc_realtime`) | [`spec/types/presence/v1.md`](spec/types/presence/v1.md) |
| `html` | 1 | draft | [`spec/types/html/v1.md`](spec/types/html/v1.md) |

### other

| type | version | status | spec |
| --- | --- | --- | --- |
| `sticker-pack` | 1 | shipped | [`spec/types/sticker-pack/v1.md`](spec/types/sticker-pack/v1.md) |
| `sticker-catalog` | 1 | shipped | [`spec/types/sticker-catalog/v1.md`](spec/types/sticker-catalog/v1.md) |

## planned next

- `poll` v2 + `signer_pk` / `sig`: signed updates so verified polls and bot cards work safely in group chats

## implementing the protocol directly

if you are building a custom Delta Chat bot, channel plugin, or client directly against JSON-RPC (instead of using [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge)):

- implementer guide: [`docs/bot-guide.md`](docs/bot-guide.md)
- pack the static `.ask.xdc` fallback: `./scripts/pack-ask-v1.sh`
- minimal helpers: [`examples/ask-v1-python/ask_bot.py`](examples/ask-v1-python/ask_bot.py) and [`examples/ask-v1-typescript/ask-bot.ts`](examples/ask-v1-typescript/ask-bot.ts)

## repo layout

- `spec/`: core spec and versioned types
- `schemas/`: JSON Schema files
- `fixtures/`: shared conformance vectors (updates -> expected state)
- `reference/`: zero-dependency HTML/JS fallbacks
- `docs/`: protocol implementation guides
- `examples/`: minimal Python and TypeScript bot helpers
- `scripts/`: packaging helpers (`pack-ask-v1.sh`)
- `tests/`: conformance test runner (`node tests/conformance.mjs`)

## license

MIT, so any client or bot can use the spec, schemas, fixtures, and reference fallbacks
