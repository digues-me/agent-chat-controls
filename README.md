# webxdc-native

open spec for rendering small [WebXDC](https://webxdc.org) apps natively inside chat clients, with automatic fallback to the bundled `index.html` when a client does not support the profile

## why

WebXDC lets bots and users ship interactive apps over Delta Chat and Chatmail without servers or core changes. that works great for full mini-apps, but opening a WebView just to answer a quick question, vote in a poll, or add a sticker pack feels heavy

`webxdc-native` puts a small `native.json` at the root of an `.xdc` zip to declare a versioned profile. clients that know the profile draw it natively inline using the same WebXDC status updates. clients that do not, or that reject an invalid file, just open `index.html` like any normal WebXDC app

## profiles

| profile | version | status | spec |
| --- | --- | --- | --- |
| `sticker-pack` | 1 | shipped | [`spec/profiles/sticker-pack/v1.md`](spec/profiles/sticker-pack/v1.md) |
| `sticker-catalog` | 1 | shipped | [`spec/profiles/sticker-catalog/v1.md`](spec/profiles/sticker-catalog/v1.md) |
| `poll` | 1 | shipped | [`spec/profiles/poll/v1.md`](spec/profiles/poll/v1.md) |
| `ask` | 1 | draft (`v0.1`) | [`spec/profiles/ask/v1.md`](spec/profiles/ask/v1.md) |
| `screen` | 1 | draft (requires `webxdc_realtime`) | [`spec/profiles/screen/v1.md`](spec/profiles/screen/v1.md) |
| `terminal` | 1 | draft (requires `webxdc_realtime`) | [`spec/profiles/terminal/v1.md`](spec/profiles/terminal/v1.md) |
| `secret` | 1 | draft | [`spec/profiles/secret/v1.md`](spec/profiles/secret/v1.md) |
| `assistant-task` | 1 | draft | [`spec/profiles/assistant-task/v1.md`](spec/profiles/assistant-task/v1.md) |
| `presence` | 1 | draft (requires `webxdc_realtime`) | [`spec/profiles/presence/v1.md`](spec/profiles/presence/v1.md) |
| `bot-avatar` | 1 | draft | [`spec/profiles/bot-avatar/v1.md`](spec/profiles/bot-avatar/v1.md) |
| `bot-config` | 1 | draft | [`spec/profiles/bot-config/v1.md`](spec/profiles/bot-config/v1.md) |

core envelope, `native.json` rules, trust boundaries, and text sanitization live in [`spec/core.md`](spec/core.md)

## planned next

- `form`: structured multi-field input card (text, numbers, toggles, pickers) when a single `ask` prompt is not enough
- `poll` v2 + `signer_pk` / `sig`: signed updates so verified polls and bot cards work safely in group chats

## bot and agent integration

building a Delta Chat or Chatmail bot or channel plugin (OpenClaw, Hermes, PicoClaw, or custom)?

- quickstart guide: [`docs/bot-guide.md`](docs/bot-guide.md)
- agent skill: [`SKILL.md`](SKILL.md)
- pack the static `.ask.xdc` fallback: `./scripts/pack-ask-v1.sh`
- minimal helpers: [`examples/ask-v1-python/ask_bot.py`](examples/ask-v1-python/ask_bot.py) and [`examples/ask-v1-typescript/ask-bot.ts`](examples/ask-v1-typescript/ask-bot.ts)

## repo layout

- `spec/`: core spec and versioned profiles
- `schemas/`: JSON Schema files
- `fixtures/`: shared conformance vectors (updates -> expected state)
- `reference/`: zero-dependency HTML/JS fallbacks
- `docs/`: integration guides for bots and agent frameworks
- `examples/`: minimal Python and TypeScript bot helpers
- `scripts/`: packaging helpers (`pack-ask-v1.sh`)
- `tests/`: conformance test runner (`node tests/conformance.mjs`)

## license

MIT, so any client or bot can use the spec, schemas, fixtures, and reference fallbacks
