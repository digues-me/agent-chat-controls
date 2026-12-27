# webxdc-native

an open spec for showing small [WebXDC](https://webxdc.org) apps natively in chat. clients that lack support for a profile open the bundled `index.html`

## why

WebXDC lets bots and users ship interactive apps over Delta Chat and Chatmail without servers or core changes. for a quick reply, a vote, or a sticker pack, a native card saves you from opening a WebView

add a small `native.json` at the root of the `.xdc` zip to declare the profile and version. clients that support it render the app inline using the same WebXDC status updates. clients that lack support or reject the file open `index.html` as usual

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

the shared update format, `native.json` rules, trust boundaries, and text cleanup rules are in [`spec/core.md`](spec/core.md)

## planned next

- `form` adds a card with text, numbers, toggles, and pickers for requests that need more than one `ask` prompt
- `poll` v2 adds signed updates with `signer_pk` and `sig` so clients can verify polls and use bot cards safely in groups

## bot and agent integration

the guide covers Delta Chat and Chatmail bots and channel plugins for OpenClaw, Hermes, PicoClaw, and custom frameworks

- start with the bot guide in [`docs/bot-guide.md`](docs/bot-guide.md)
- load the agent skill from [`SKILL.md`](SKILL.md)
- pack the static `.ask.xdc` fallback with `./scripts/pack-ask-v1.sh`
- use the minimal bot helpers in [`examples/ask-v1-python/ask_bot.py`](examples/ask-v1-python/ask_bot.py) and [`examples/ask-v1-typescript/ask-bot.ts`](examples/ask-v1-typescript/ask-bot.ts)

## repo layout

- `spec/`: core spec and versioned profiles
- `schemas/`: JSON Schema files
- `fixtures/`: shared conformance cases with updates and their expected state
- `reference/`: zero-dependency HTML/JS fallbacks
- `docs/`: integration guides for bots and agent frameworks
- `examples/`: minimal Python and TypeScript bot helpers
- `scripts/`: packaging helpers (`pack-ask-v1.sh`)
- `tests/`: conformance test runner (`node tests/conformance.mjs`)

## license

the MIT license lets any client or bot use the spec, schemas, fixtures, and reference fallbacks
