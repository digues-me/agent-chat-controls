<h1 align="center">agent-chat-controls</h1>

<p align="center">
  <strong>Open, transport-agnostic spec for how AI agents ask, report and hand control to a human in chat</strong><br>
  Questions, approvals, task progress, agent settings, live status and animated avatars, defined once as JSON Schemas with reference reducers and test fixtures
</p>

<p align="center">
  <a href="#why">Why</a> &nbsp;·&nbsp;
  <a href="#primitives">Primitives</a> &nbsp;·&nbsp;
  <a href="#how-the-repos-fit">How the repos fit</a> &nbsp;·&nbsp;
  <a href="#repo-layout">Repo layout</a> &nbsp;·&nbsp;
  <a href="#reference-implementation-typescript">Reference implementation</a> &nbsp;·&nbsp;
  <a href="#credits">Credits</a>
</p>

## Why

A bot that asks a question, waits for approval or reports progress needs the same few things in every chat app: a message format, rules for how answers change the state, and limits on what a client renders. This repo defines those once, so any chat app can implement them and get the same results

Keeping the card formats separate from any chat transport means the same schemas, reducers and test cases work whether messages travel over Delta Chat, Matrix, Slack or plain HTTP

## Primitives

### Implemented (v1)

| Primitive | What it is | How it behaves | Spec |
| --- | --- | --- | --- |
| `ask` | Question or approval card with buttons or free text | Stays open until someone answers, dismisses it or it expires, then locks | [`spec/ask/v1.md`](spec/ask/v1.md) |
| `assistant-task` | Progress card for a background job | Updates in place while running, then shows the final result | [`spec/assistant-task/v1.md`](spec/assistant-task/v1.md) |
| `bot-config` | Live settings card the owner can edit | Stays open and updates in place whenever a setting changes | [`spec/bot-config/v1.md`](spec/bot-config/v1.md) |
| `presence` | "Thinking..."-style live status | Live status, never saved; clears when the activity stops or times out | [`spec/presence/v1.md`](spec/presence/v1.md) |
| `bot-avatar` | Animated avatar pack | Animates with the bot's status; a newer pack replaces the old one | [`spec/bot-avatar/v1.md`](spec/bot-avatar/v1.md) |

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
agent-chat-controls   how an agent asks, reports and hands control to a human, for any chat app
webxdc-native         how those controls travel over Delta Chat, as webxdc (.xdc) messages
webxdc-native-bridge  a CLI and MCP server so an agent you already use can send them
minai                 a complete personal agent built on them
```

- Delta Chat (webxdc): [webxdc-native](https://github.com/digues-me/webxdc-native)
- Bridge for existing agents: [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge)
- Personal agent: [minai](https://github.com/digues-me/minai)
- Native iOS client: [Digues](https://github.com/digues-me/digues-ios)

## Repo layout

- `spec/`: core spec and versioned primitive specs
- `schemas/`: JSON Schema Draft 2020-12 files
- `fixtures/`: example inputs paired with the state they should produce, for testing your own implementation
- `src/`: TypeScript reference implementation (optional)
- `tests/`: JSON Schema and reducer conformance runner (`npm test`)

## Reference implementation (TypeScript)

Optional. The spec, schemas and fixtures are the contract. This package is one implementation of it, used by [webxdc-native](https://github.com/digues-me/webxdc-native), [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge) and [minai](https://github.com/digues-me/minai), and `npm test` runs the fixtures through it. [Digues](https://github.com/digues-me/digues-ios) implements the same spec in Swift

```json
{
  "dependencies": {
    "agent-chat-controls": "github:digues-me/agent-chat-controls#v0.4.0"
  }
}
```

```ts
import { reduceAskUpdates } from "agent-chat-controls";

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

- `agent-chat-controls`: types, text sanitizers, builders, action parsers and reducers
- `agent-chat-controls/schemas/*` and `agent-chat-controls/fixtures/*`: JSON Schemas and test fixtures

## Credits

Made by Marc Güell Segarra in Valls with ❤️ and the help of AI ([ondori.dev](https://ondori.dev/))

## License

Licensed under the [MIT License](LICENSE)
