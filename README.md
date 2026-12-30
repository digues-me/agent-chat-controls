<h1 align="center">chat-primitives</h1>

<p align="center">
  <strong>Transport-agnostic interactive primitives for chat</strong><br>
  Questions, approvals, background tasks, live bot settings, presence and animated avatar descriptors as JSON Schemas, pure reducers, conformance fixtures and a zero-dependency TypeScript package
</p>

<p align="center">
  <sub>Spec v1 &nbsp;·&nbsp; JSON Schema &nbsp;·&nbsp; Conformance Fixtures &nbsp;·&nbsp; TypeScript &nbsp;·&nbsp; MIT</sub>
</p>

<p align="center">
  <a href="#why">Why</a> &nbsp;·&nbsp;
  <a href="#primitives">Primitives</a> &nbsp;·&nbsp;
  <a href="#transport-bindings">Transports</a> &nbsp;·&nbsp;
  <a href="#sdk">SDK</a> &nbsp;·&nbsp;
  <a href="#repo-layout">Repo layout</a> &nbsp;·&nbsp;
  <a href="#credits">Credits</a>
</p>

## Why

Questions, tool approvals, background task progress, bot settings and live presence are small state machines that do not belong to any single chat transport

This repo keeps only the transport-agnostic layer: versioned JSON Schemas, pure reducers, plain-text sanitization, authority rules and conformance fixtures. There are no transport envelopes, ZIP archives, HTML fallbacks or Node.js APIs (`types: []`)

## Primitives

Core versioning (`v`, `seq`, `rev`), plain-text rules, durable vs ephemeral channels, authority models and degradation rules live in [`spec/core.md`](spec/core.md)

### Implemented (v1)

| Primitive | Channel | Fixtures | Spec |
| --- | --- | --- | --- |
| `ask` | Durable ordered | 12 | [`spec/ask/v1.md`](spec/ask/v1.md) |
| `assistant-task` | Durable + ephemeral ticks | 3 | [`spec/assistant-task/v1.md`](spec/assistant-task/v1.md) |
| `bot-config` | Durable ordered | 4 | [`spec/bot-config/v1.md`](spec/bot-config/v1.md) |
| `presence` | Ephemeral lossy | 4 | [`spec/presence/v1.md`](spec/presence/v1.md) |
| `bot-avatar` | Asset revision manifest | 1 | [`spec/bot-avatar/v1.md`](spec/bot-avatar/v1.md) |

### Proposals (spec drafts)

| Primitive | Channel / notes | Spec |
| --- | --- | --- |
| `form` | Durable ordered structured form | [`spec/form/v1.md`](spec/form/v1.md) |
| `secret` | Sealed X25519 secret handoff | [`spec/secret/v1.md`](spec/secret/v1.md) |
| `screen` | Ephemeral live screen session + WebRTC | [`spec/screen/v1.md`](spec/screen/v1.md) |
| `terminal` | Ephemeral live PTY session | [`spec/terminal/v1.md`](spec/terminal/v1.md) |

## Transport bindings

- WebXDC / Delta Chat: [webxdc-native](https://github.com/digues-me/webxdc-native) (`.xdc` packaging, `native.json`, `index.html` fallbacks, 8 KB status-update fitting, 21-byte `webxdc_realtime` framing, `bot-avatar` ZIP tools, plus Delta Chat messaging cards)
- Agents and clients using it: [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge), [minai](https://github.com/digues-me/minai) and [Digues](https://github.com/digues-me/digues-ios)

## SDK

```json
{
  "dependencies": {
    "chat-primitives": "github:digues-me/chat-primitives#v0.3.0"
  }
}
```

- `chat-primitives` (also `chat-primitives/primitives`): types, sanitizers, builders, action parsers and reducers
- `chat-primitives/schemas/*` and `chat-primitives/fixtures/*`: JSON Schemas and conformance vectors

## Repo layout

- `spec/`: core spec and versioned primitive specs
- `schemas/`: JSON Schema Draft 2020-12 files
- `fixtures/`: input-to-state conformance vectors
- `src/`: TypeScript package (`types: []`, no `node:*` imports)
- `tests/`: JSON Schema and reducer conformance runner (`npm test`)

## Credits

Made by Marc Güell Segarra in Valls with ❤️ and the help of AI ([ondori.dev](https://ondori.dev/))

## License

Licensed under the [MIT License](LICENSE)
