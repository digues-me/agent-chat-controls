# Bot & Agent Integration Guide (`ask` v1)

This guide explains how to send native inline `ask` v1 cards from any Delta Chat / Chatmail bot or agent framework (OpenClaw, Hermes, PicoClaw, or custom JSON-RPC bots).

Clients that support `webxdc-native` (such as Digues) draw the card natively inside the chat bubble. Every other Delta Chat client automatically falls back to the bundled `index.html`.

## 1. Security & Trust Boundary (Read First)

Delta Chat does not attach a core-verified sender to WebXDC status updates (`get_webxdc_status_updates`). Because of that:

- **Never send `ask` v1 cards in group chats or broadcasts.** In a group, any member could send a status update and approve a command or answer for someone else. Use plain text (or wait for signed v2 updates) outside 1:1 chats.
- **Only send `ask` v1 cards in a 1:1 direct chat with an authorized user** (enforce your framework's allowlist / approval policy before accepting an answer).
- **Set `bot = "1"` on the bot's account** (`set_config("bot", "1")`). Native v1 clients only render `ask` cards inline when all four checks pass: incoming message, 1:1 chat, peer has `isBot == true`, and valid root `native.json` (<= 1,024 bytes UTF-8).
- **Correlate `(accountId, msgId, toolCallId)` on the bot.** For approvals, never authorize execution from free text alone, and treat `"dismiss"`, `"cancelled"`, or timeout (`"expired"`) as **deny**.

## 2. Package `ask-v1.ask.xdc` once

You do not need to write any HTML or JS. Bundle the reference fallback once and reuse the same ~5 KB `.ask.xdc` file for every prompt:

```sh
./scripts/pack-ask-v1.sh
# outputs dist/ask-v1.ask.xdc
```

Keep `ask-v1.ask.xdc` beside your bot or channel plugin. Every prompt sends this same file as a `Webxdc` attachment and drives its state through WebXDC status updates.

## 3. The 3-Step Lifecycle

### Step 1: Validate and send `.ask.xdc` + opening snapshot (`seq: 1`)

Validate the snapshot and serialized UTF-8 byte size (<= 8,192 bytes) **before** sending the message. Then send the file with `viewtype: "Webxdc"` and immediately send `seq: 1` with `state: "open"`:

```json
{
  "payload": {
    "v": 1,
    "seq": 1,
    "state": "open",
    "kind": "question",
    "title": "Timezone test failure",
    "prompt": "2 tests fail under UTC+1. How should I proceed?",
    "selection": "single",
    "options": [
      { "id": "fix", "label": "Fix the tests", "style": "primary" },
      { "id": "skip", "label": "Skip for now" }
    ],
    "allowFreeText": true
  },
  "summary": "2 tests fail under UTC+1. How should I proceed?",
  "document": "Timezone test failure",
  "notify": { "*": "2 tests fail under UTC+1. How should I proceed?" }
}
```

### Step 2: Listen for `WebxdcStatusUpdate` and validate strictly

When the user answers, the client sends `payload.action == "answer"`:

```json
{
  "payload": {
    "v": 1,
    "action": "answer",
    "options": ["fix"],
    "text": "Pin UTC in CI too"
  },
  "summary": "Answered"
}
```

Or if the user cancels without picking an option, the client may send:

```json
{
  "payload": {
    "v": 1,
    "action": "dismiss"
  },
  "summary": "Dismissed"
}
```

Strict validation rules on the bot (never repair malformed actions — drop the whole action and keep waiting):
- Serialize handling per `(accountId, msgId)` so concurrent events or timeouts cannot resolve one card twice
- Ignore all updates once the card is in a terminal state (`answered`, `cancelled`, `expired`), and ignore the bot's own echoed status updates
- Reject `options` that are not a non-empty array of unique, known option IDs (max 1 when `selection == "single"`)
- Reject `text` when `allowFreeText == false`, or if sanitizing Unicode `Cc`/bidi marks leaves < 1 or > 500 Unicode code points (do not truncate)
- Note: a user can send **both** `options` and `text` together when `allowFreeText == true`
- Advance `lastSerial` only after the terminal echo succeeds, so a transient RPC failure can be retried without losing the answer

### Step 3: Echo the terminal snapshot (`seq: 2`)

Immediately after accepting an answer, send `seq: 2` with `state: "answered"`, the sanitized `answer` object, a non-empty `summary`, and **no `notify`**:

```json
{
  "payload": {
    "v": 1,
    "seq": 2,
    "state": "answered",
    "kind": "question",
    "title": "Timezone test failure",
    "prompt": "2 tests fail under UTC+1. How should I proceed?",
    "selection": "single",
    "options": [
      { "id": "fix", "label": "Fix the tests", "style": "primary" },
      { "id": "skip", "label": "Skip for now" }
    ],
    "allowFreeText": true,
    "answer": {
      "options": ["fix"],
      "text": "Pin UTC in CI too"
    }
  },
  "summary": "Answered: Fix the tests"
}
```

On `"dismiss"`, cancellation, or timeout, send `seq: 2` with `state: "cancelled"` or `state: "expired"` (no `answer`, no `notify`).

## 4. Framework Integration Notes

### OpenClaw (TypeScript, `@deltachat/jsonrpc-client`)
- `ask_user` accepts 1–3 questions per call: send one `ask` card per question (generate option IDs `o0`, `o1`, … and map them back to the original labels)
- Tool approvals: use `kind: "approval"`, `selection: "single"`, `primary` + `destructive` buttons, and enforce OpenClaw's approval policy on the authorized direct chat
- Subscribe via `dc.getContextEvents(accountId).on("WebxdcStatusUpdate", ({ msgId }) => ...)` and use the helper in [`examples/ask-v1-typescript/ask-bot.ts`](../examples/ask-v1-typescript/ask-bot.ts)

### Hermes (Python, `deltachat-rpc-client`)
- Hermes's `clarify` tool accepts 1–5 questions, optional choices, and long choice text: send open-ended questions (0 choices) as plain text, and send choice questions as one `ask` card per question (keeping labels <= 60 code points)
- Subscribe via `@hooks.on(events.RawEvent(EventType.WEBXDC_STATUS_UPDATE))`; never block inside a hook, and offload synchronous RPC calls with `asyncio.to_thread` in asyncio gateways
- Use the helper in [`examples/ask-v1-python/ask_bot.py`](../examples/ask-v1-python/ask_bot.py)

### PicoClaw (Go, raw JSON-RPC)
- PicoClaw's Delta Chat channel (`pkg/channels/deltachat`) is written in Go and currently polls `wait_next_msgs`, which does not deliver `WebxdcStatusUpdate`
- Add a background `get_next_event_batch` loop watching for `WebxdcStatusUpdate` (`msgId`), then call `get_webxdc_status_updates` and `send_webxdc_status_update` over the same JSON-RPC connection

### Shared operational rules
- **Long commands or diffs (> 500 code points):** never silently truncate what the user is approving. Send the full command/diff as a normal text message or file attachment first, and put a clearly marked excerpt in `details`
- **Restart recovery:** persist `(accountId, msgId, snapshot, lastSerial, toolCallId)` in SQLite or JSON. On startup, poll every still-open card and either deliver its answer or close it as `expired`
- **Cross-field limits (not all checked by JSON Schema alone):** `options` 1..8 with unique `id` (`^[A-Za-z0-9_-]{1,32}$`), `title` <= 80, `prompt`/`details` <= 500, `label` <= 60, `description` <= 120, `approval` cannot be `multiple`, `summary` non-empty on every snapshot, `notify` only on `seq: 1`, serialized update <= 8,192 UTF-8 bytes (in Python always use `json.dumps(..., ensure_ascii=False)`)

## 5. Helpers & Agent Skill

- Python helper (`deltachat-rpc-client`): [`examples/ask-v1-python/ask_bot.py`](../examples/ask-v1-python/ask_bot.py)
- TypeScript helper (`@deltachat/jsonrpc-client`): [`examples/ask-v1-typescript/ask-bot.ts`](../examples/ask-v1-typescript/ask-bot.ts)
- Agent-ready skill file: [`SKILL.md`](../SKILL.md)

## 6. Troubleshooting

If a card shows up as a plain WebXDC bubble instead of a native card:

1. Check `get_config("bot") == "1"` on the bot account
2. Check that you sent it in a **1:1 direct chat** (and never send approvals in groups)
3. Check that `native.json` is at the zip root, valid UTF-8, <= 1,024 bytes, with `schema: 1`, `profile: "ask"`, `version: 1`
4. Check that `seq: 1` passes all cross-field rules and is <= 8,192 UTF-8 bytes (invalid snapshots are dropped whole)
5. Check that your bot echoes `seq: 2, state: "answered"` when it accepts `action: "answer"`, otherwise native cards stay in the optimistic `Sent` state
