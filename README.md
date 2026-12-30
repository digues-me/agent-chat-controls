<h1 align="center">chat-primitives</h1>

<p align="center">
  <strong>Transport-agnostic interactive primitives for human–agent chat</strong><br>
  Questions, approvals, background tasks, live bot settings, presence and animated avatar descriptors — pure schemas, reducers, conformance fixtures, and a zero-dependency TypeScript SDK
</p>

<p align="center">
  <sub>Spec v1 &nbsp;·&nbsp; JSON Schema &nbsp;·&nbsp; Conformance Fixtures &nbsp;·&nbsp; Zero-Dependency TS SDK &nbsp;·&nbsp; MIT</sub>
</p>

<p align="center">
  <a href="#why">Why</a> &nbsp;·&nbsp;
  <a href="#primitives">Primitives</a> &nbsp;·&nbsp;
  <a href="#transport-bindings">Transport bindings</a> &nbsp;·&nbsp;
  <a href="#typescript-sdk">SDK</a> &nbsp;·&nbsp;
  <a href="#repo-layout">Repo layout</a> &nbsp;·&nbsp;
  <a href="#credits">Credits</a>
</p>

## Why

Interactive chat elements (questions, tool approvals, background task progress, bot settings, live activity) have small, portable state machines that should not be coupled to any messaging transport.

`chat-primitives` defines **only the transport-agnostic layer**: versioned JSON Schemas, pure reducers, plain-text sanitization, authority models, and conformance fixtures. There are no transport envelopes, no ZIP archives, no HTML fallbacks, and zero Node.js dependencies (`"types": []`, 100% browser- and edge-safe).

## Primitives

Core versioning (`v`, `seq`, `rev`), plain-text sanitization, durable vs ephemeral channels, authority models, and degradation rules live in [`spec/core.md`](spec/core.md).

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

- **WebXDC / Delta Chat**: [webxdc-native](https://github.com/digues-me/webxdc-native) — `.xdc` packaging, `native.json`, `index.html` fallbacks, 8 KB status-update fitting, 21-byte `webxdc_realtime` framing, `bot-avatar` ZIP tools, plus Delta Chat messaging types (`poll`, `sticker-pack`, `sticker-catalog`, `html`)
- **Agents & bridges built on top**: [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge) (CLI/MCP/hooks for external AI agents), [minai](https://github.com/digues-me/minai) (personal AI agent), and [Digues](https://github.com/digues-me/digues-ios) (native iOS/Mac client)

## TypeScript SDK

```json
{
  "dependencies": {
    "chat-primitives": "github:digues-me/chat-primitives#v0.3.0"
  }
}
```

- `chat-primitives` (also `chat-primitives/primitives`) — pure types, sanitizers, builders, action parsers, and reducers
- `chat-primitives/schemas/*` & `chat-primitives/fixtures/*` — official JSON Schemas and conformance vectors

## Repo layout

- `spec/`: transport-agnostic core spec and versioned primitive specs
- `schemas/`: JSON Schema Draft 2020-12 files
- `fixtures/`: pure input-to-state conformance vectors
- `src/`: zero-dependency TypeScript SDK (`"types": []`, zero `node:*`)
- `tests/`: JSON Schema + SDK conformance runner (`npm test`)

## Credits

Made by Marc Güell Segarra in Valls with ❤️ and the help of AI ([ondori.dev](https://ondori.dev/))

## License

Licensed under the [MIT License](LICENSE)
