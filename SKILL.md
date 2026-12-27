---
name: webxdc-native-ask
description: Add native inline ask v1 cards (questions, multi-select checklists, and approval prompts with automatic WebXDC fallback) to any Delta Chat / Chatmail bot or agent framework (OpenClaw, Hermes, PicoClaw, or custom JSON-RPC bots).
---

# Integrating `webxdc-native` `ask` v1

Use this skill when wiring human-in-the-loop questions or tool-approval prompts into a Delta Chat / Chatmail bot or channel plugin.

## Hard rules

1. **1:1 authorized chats only.** WebXDC status updates carry no core-verified sender. Never send `ask` v1 cards in group chats or broadcasts (any member could spoof an approval); fall back to plain text there. Correlate `(accountId, msgId, toolCallId)` and enforce your framework's user authorization policy.
2. **Configure `bot = "1"`.** Native v1 clients only render `ask` cards inline for incoming messages in 1:1 chats from contacts with `isBot == true`.
3. **Reuse one static `.ask.xdc` zip.** Run `./scripts/pack-ask-v1.sh` -> `dist/ask-v1.ask.xdc` (~5 KB) and send that same file with `viewtype: "Webxdc"` for every prompt.
4. **Validate strictly — never repair malformed actions.** Drop any action with unknown, duplicate, malformed, or excessive option IDs, disallowed text, or text outside 1..500 code points after stripping `Cc`/bidi marks. For approvals, never authorize from free text alone, and treat `"dismiss"`, `"cancelled"`, or timeout (`"expired"`) as deny.
5. **Serialize per card and echo `seq + 1`.** Lock per `(accountId, msgId)` so concurrent events or timeouts cannot resolve twice. Only advance `lastSerial` after the terminal echo (`state: "answered" | "cancelled" | "expired"`) succeeds. Persist open cards across restarts so none get stuck on `Sent`.
6. **Respect all cross-field and wire limits** (JSON Schema alone does not enforce all of them): `options` 1..8 with unique `id` (`^[A-Za-z0-9_-]{1,32}$`), `title` <= 80, `prompt`/`details` <= 500, `label` <= 60, `description` <= 120, `approval` MUST use `selection: "single"`, non-empty `summary` on every snapshot, `notify` ONLY on `seq: 1`, serialized update <= 8,192 UTF-8 bytes (use `ensure_ascii=False` in Python).
7. **Never silently truncate approvals.** If a command or diff exceeds 500 code points, send the full text/file as a normal message first and put a clearly marked excerpt in `details`.

## Protocol flow

1. **Open (`seq: 1`):** validate snapshot + byte size, `send_msg` (`viewtype: "Webxdc"`), then `send_webxdc_status_update` with `seq: 1`, `state: "open"`, `summary`, `document`, and `notify: { "*": summary }`. Persist `{ accountId, msgId, snapshot, lastSerial, toolCallId }`.
2. **Receive (`WebxdcStatusUpdate`):**
   - TypeScript (`@deltachat/jsonrpc-client`, OpenClaw): `dc.getContextEvents(accountId).on("WebxdcStatusUpdate", ({ msgId }) => ...)`
   - Python (`deltachat-rpc-client`, Hermes): `@hooks.on(events.RawEvent(EventType.WEBXDC_STATUS_UPDATE))` (offload sync RPC with `asyncio.to_thread` in asyncio gateways)
   - Go (PicoClaw): run a `get_next_event_batch` loop for `WebxdcStatusUpdate` (do not rely on `wait_next_msgs`)
3. **Finalize (`seq: 2`):** fetch `get_webxdc_status_updates(accountId, msgId, lastSerial)`, strictly validate `action: "answer"` (accepting both `options` and `text` when `allowFreeText == true`) or `"dismiss"`, echo `seq: 2` (`answered` / `cancelled` / `expired`, no `notify`), commit `lastSerial`, and resume the agent turn.

## Reference files in this repo

- Full bot guide: `docs/bot-guide.md`
- Core envelope & trust rules: `spec/core.md`
- `ask` v1 spec & schema: `spec/profiles/ask/v1.md`, `schemas/ask.v1.schema.json`
- Conformance fixtures & runner: `fixtures/ask/v1/*.json`, `node tests/conformance.mjs`
- Python helper (Hermes): `examples/ask-v1-python/ask_bot.py`
- TypeScript helper (OpenClaw): `examples/ask-v1-typescript/ask-bot.ts`
