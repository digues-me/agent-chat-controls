# agent-chat-controls

An open, transport-agnostic specification for interactive controls in chat. An AI agent can ask for approval, show progress, report live status or let you change its settings without leaving the conversation

The specification defines the JSON messages, state rules and test fixtures. You can implement it in any language and over any chat transport

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/controls-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/controls-light.svg">
    <img src="assets/controls-light.svg" width="820" alt="Examples of the five v1 agent chat controls: ask approval card, assistant-task progress card, bot-config settings card, presence live status, and bot-avatar animated states">
  </picture>
</p>

Each chat app draws the controls its own way; this specification defines the messages and how they change state

## Controls

### Implemented (v1)

| Control | What it is | How it behaves | Spec | Schema |
| --- | --- | --- | --- | --- |
| `ask` | Question or approval card with buttons or free text | Stays open until someone answers, dismisses it or it expires, then locks | [`ask/v1.md`](spec/ask/v1.md) | [`ask.v1`](schemas/ask.v1.schema.json) |
| `assistant-task` | Progress card for a background job | Updates in place while running, then shows the final result | [`assistant-task/v1.md`](spec/assistant-task/v1.md) | [`assistant-task.v1`](schemas/assistant-task.v1.schema.json) |
| `bot-config` | Live settings card the owner can edit | Stays open and updates in place whenever a setting changes | [`bot-config/v1.md`](spec/bot-config/v1.md) | [`bot-config.v1`](schemas/bot-config.v1.schema.json) |
| `presence` | "Thinking..."-style live status | Live status, never saved; clears when the activity stops or times out | [`presence/v1.md`](spec/presence/v1.md) | [`presence.v1`](schemas/presence.v1.schema.json) |
| `bot-avatar` | Animated avatar pack | Animates with the bot's status; a newer pack replaces the old one | [`bot-avatar/v1.md`](spec/bot-avatar/v1.md) | [`bot-avatar.v1`](schemas/bot-avatar.v1.schema.json) |
| `secret` | Private sealed secret entry card | Encrypts fields to a single-use key; locks and collapses once received | [`secret/v1.md`](spec/secret/v1.md) | [`secret.v1`](schemas/secret.v1.schema.json) |
| `form` | Structured multi-field form | Validates fields, keeps state in place, and locks on submit or dismiss | [`form/v1.md`](spec/form/v1.md) | [`form.v1`](schemas/form.v1.schema.json) |
| `capabilities` | Advisory per-device support list | Ephemeral 1:1 bot hint listing supported `(control, versions)` | [`core.md`](spec/core.md#7-capability-advertisement-advisory) | [`capabilities.v1`](schemas/capabilities.v1.schema.json) |

### Proposals (drafts)

| Control | What it is | Spec |
| --- | --- | --- |
| `screen` | Live screen sharing | [`screen/v1.md`](spec/screen/v1.md) |
| `terminal` | Live shared terminal | [`terminal/v1.md`](spec/terminal/v1.md) |

## Examples

### `ask`: approvals, multi-select and multi-question batches

One control covers single approvals (with optional Always allow), multi-select checklists with free text, and batches of 2 to 4 questions answered together

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/examples-ask-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/examples-ask-light.svg">
    <img src="assets/examples-ask-light.svg" width="820" alt="Three ask v1 examples: tool approval with Always allow and Deny, multi-select checklist with free-text input, and a 3-question batch card">
  </picture>
</p>

### `assistant-task` and `bot-config`

Track background jobs from running steps to a locked summary, or give the owner a live control panel for settings, documents, routines, permissions and commands

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/examples-task-config-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/examples-task-config-light.svg">
    <img src="assets/examples-task-config-light.svg" width="820" alt="Examples of assistant-task lifecycle (running with live steps and finished with summary) and full bot-config panel (settings, documents, routines, permissions and commands)">
  </picture>
</p>

### `presence` and `bot-avatar`

Live status indicators never enter chat history and drive the bot's animated avatar states

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/examples-presence-avatar-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/examples-presence-avatar-light.svg">
    <img src="assets/examples-presence-avatar-light.svg" width="820" alt="Examples of presence v1 bot and human states and bot-avatar v1 state strip with idle, thinking, searching, done and error">
  </picture>
</p>

### `secret` and `form`

Collect credentials sealed to a single-use X25519 key, or gather structured text, number, toggle, choice and date fields with validation

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/examples-secret-form-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/examples-secret-form-light.svg">
    <img src="assets/examples-secret-form-light.svg" width="820" alt="Examples of secret v1 sealed credential entry card and form v1 structured multi-field input card">
  </picture>
</p>

## How it works

Suppose an agent drafts an email and asks permission to send it

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/flow-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/flow-light.svg">
    <img src="assets/flow-light.svg" width="820" alt="Approval exchange sequence: agent sends open seq 1 snapshot, user taps Send it sending an action while the card waits in pending state, agent confirms with answered seq 2 snapshot and the card locks">
  </picture>
</p>

- The agent sends a **snapshot** describing the full card (`seq: 1`, `state: "open"`)
- When you tap "Send it", the chat app sends an **action** and disables the buttons while waiting
- The agent confirms with a new snapshot (`seq: 2`, `state: "answered"`), locking the card so an older update can't reopen it

The [approval fixture](fixtures/ask/v1/approval-confirm.json) holds these exact messages and the final state every client must produce. Core versioning, concurrency, capability advertisement, plain-text rules, non-goals and size degradation live in [`spec/core.md`](spec/core.md)

### What the transport handles

The chat transport carries messages, enforces who is allowed to send them, and decides how to package or store them. Approvals and task checkpoints are stored in order; live status frames expire without entering chat history

## Ecosystem

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/ecosystem-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/ecosystem-light.svg">
    <img src="assets/ecosystem-light.svg" width="820" alt="Three-layer ecosystem: Digues, minai and webxdc-native-bridge use webxdc-native for Delta Chat, while any custom app can plug in its own transport; all share the agent-chat-controls specification at the base">
  </picture>
</p>

- [webxdc-native](https://github.com/digues-me/webxdc-native): Delta Chat transport binding (`.xdc` packs, 8 KB envelopes, HTML fallbacks)
- [webxdc-native-bridge](https://github.com/digues-me/webxdc-native-bridge): CLI, MCP server and approval hooks so an agent you already use can send controls
- [minai](https://github.com/digues-me/minai): self-hosted personal AI agent built on these controls
- [Digues](https://digues.me): native client on iOS and macOS (Android in early alpha)

## Implementing a client

Start with one control, such as `ask`:

1. Read [`spec/core.md`](spec/core.md) for versioning (`v`, `seq`, `rev`), delivery rules and plain-text sanitization
2. Validate incoming payloads against the JSON Schema Draft 2020-12 files in [`schemas/`](schemas/)
3. Implement the pure reducer rules from the control spec (for example [`spec/ask/v1.md`](spec/ask/v1.md))
4. Run all test vectors in [`fixtures/`](fixtures/) and verify your reducer output matches `expected`

## Reference implementation (TypeScript)

Optional. The specs, schemas and fixtures above are the contract. This zero-dependency TypeScript package (`src/`) is one implementation of it, used by `webxdc-native`, `webxdc-native-bridge` and `minai`, and `npm test` runs every fixture through it

```json
{
  "dependencies": {
    "agent-chat-controls": "github:digues-me/agent-chat-controls#v0.6.0"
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
      kind: "approval",
      prompt: "Send reply to ana@example.org?",
      options: [
        { id: "send", label: "Send it" },
        { id: "cancel", label: "Don't send" },
      ],
    },
  },
  { payload: { v: 1, action: "answer", options: ["send"] } },
]);
// state.pendingAction -> { action: "answer", options: ["send"] }
```

## Credits

Made by Marc Güell Segarra in Valls with ❤️ and the help of AI ([ondori.dev](https://ondori.dev/))

## License

Licensed under the [MIT License](LICENSE)
