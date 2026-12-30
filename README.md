<h1 align="center">chat-primitives</h1>

<p align="center">
  <strong>Shared formats for interactive bot cards in chat apps</strong><br>
  Questions, approvals, task progress, bot settings, live status and animated avatars, defined once as JSON Schemas with reference reducers and test fixtures
</p>

<p align="center">
  <a href="#why">Why</a> &nbsp;·&nbsp;
  <a href="#primitives">Primitives</a> &nbsp;·&nbsp;
  <a href="#how-the-repos-fit">How the repos fit</a> &nbsp;·&nbsp;
  <a href="#sdk">SDK</a> &nbsp;·&nbsp;
  <a href="#repo-layout">Repo layout</a> &nbsp;·&nbsp;
  <a href="#credits">Credits</a>
</p>

## Why

A bot that asks a question, waits for approval or reports progress needs the same few things in every chat app: a message format, rules for how answers change the state, and limits on what a client renders. This repo defines those once, so any chat app can implement them and get the same results

It has no runtime dependencies and doesn't use Node.js built-ins. How cards are packaged and sent over Delta Chat lives in [webxdc-native](https://github.com/digues-me/webxdc-native)

## Primitives

### Implemented (v1)

| Primitive | What it is | Delivery | Spec |
| --- | --- | --- | --- |
| `ask` | Question or approval card with buttons or free text | Saved, in order | [`spec/ask/v1.md`](spec/ask/v1.md) |
| `assistant-task` | Progress card for a background job | Saved checkpoints, plus live ticks that may be dropped | [`spec/assistant-task/v1.md`](spec/assistant-task/v1.md) |
| `bot-config` | Live settings card the owner can edit | Saved, in order | [`spec/bot-config/v1.md`](spec/bot-config/v1.md) |
| `presence` | "Thinking..."-style live status | Live only, may be dropped, never replayed | [`spec/presence/v1.md`](spec/presence/v1.md) |
| `bot-avatar` | Animated avatar pack | Versioned file, newest `rev` wins | [`spec/bot-avatar/v1.md`](spec/bot-avatar/v1.md) |

Versioning (`v`, `seq`, `rev`), plain-text sanitization, delivery rules, authority models and size-degradation order are defined in [`spec/core.md`](spec/core.md)

### Proposals (spec drafts)

| Primitive | What it is | Spec |
| --- | --- | --- |
| `form` | Structured multi-field form | [`spec/form/v1.md`](spec/form/v1.md) |
| `secret` | Send a secret encrypted to one device | [`spec/secret/v1.md`](spec/secret/v1.md) |
| `screen` | Live screen sharing | [`spec/screen/v1.md`](spec/screen/v1.md) |
| `terminal` | Live shared terminal | [`spec/terminal/v1.md`](spec/terminal/v1.md) |

## How the repos fit

```text
chat-primitives       what an interactive card contains and how its state changes, for any chat app
webxdc-native         how those cards travel over Delta Chat, as webxdc (.xdc) messages
webxdc-native-bridge  a CLI and MCP server so an agent you already use can send them
minai                 a complete personal agent built on them
```

- Delta Chat (webxdc): [webxdc-native](https://github.com/digues-me/webxdc-native)
- Bridge for existing agents: [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge)
- Personal agent: [minai](https://github.com/digues-me/minai)
- Native iOS client: [Digues](https://github.com/digues-me/digues-ios)

## SDK

```json
{
  "dependencies": {
    "chat-primitives": "github:digues-me/chat-primitives#v0.3.0"
  }
}
```

```ts
import { reduceAskUpdates } from "chat-primitives";

const state = reduceAskUpdates([
  {
    payload: {
      v: 1,
      seq: 1,
      state: "open",
      prompt: "Deploy to production?",
      options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }],
    },
  },
  { payload: { v: 1, action: "answer", options: ["yes"] } },
]);
// state.pendingAction -> { action: "answer", options: ["yes"] }
```

- `chat-primitives`: types, text sanitizers, builders, action parsers and reducers
- `chat-primitives/schemas/*` and `chat-primitives/fixtures/*`: JSON Schemas and test fixtures

## Repo layout

- `spec/`: core spec and versioned primitive specs
- `schemas/`: JSON Schema Draft 2020-12 files
- `fixtures/`: example inputs paired with the state they should produce, for testing your own implementation
- `src/`: zero-dependency TypeScript package
- `tests/`: JSON Schema and reducer conformance runner (`npm test`)

## Credits

Made by Marc Güell Segarra in Valls with ❤️ and the help of AI ([ondori.dev](https://ondori.dev/))

## License

Licensed under the [MIT License](LICENSE)
