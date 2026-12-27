---
name: webxdc-native-ask
description: add native inline ask v1 cards (questions, multi-select checklists, and approval prompts with automatic WebXDC fallback) to any Delta Chat or Chatmail bot or agent framework (OpenClaw, Hermes, PicoClaw, or custom JSON-RPC bots)
---

# integrating `webxdc-native` `ask` v1

use this skill when adding human-in-the-loop questions or tool approval prompts to a Delta Chat or Chatmail bot or channel plugin

## hard rules

1. only send `ask` v1 cards in 1:1 chats with an authorized user. WebXDC status updates have no core-verified sender, so never send them in groups or broadcasts (fall back to plain text there). track `(accountId, msgId, toolCallId)` and enforce your framework's authorization policy
2. set `bot = "1"` on the bot account (`set_config("bot", "1")`). native v1 clients only draw `ask` cards inline for incoming 1:1 messages from contacts with `isBot == true`
3. reuse one static `.ask.xdc` file packed from `reference/ask/v1/` (`./scripts/pack-ask-v1.sh` -> `dist/ask-v1.ask.xdc`, ~5 KB) and send it with `viewtype: "Webxdc"` for every prompt
4. validate actions strictly and never repair malformed ones. drop any action with unknown, duplicate, malformed, or extra option IDs, disallowed text, or text outside 1..500 code points after stripping `Cc` and bidi marks. for approvals, never execute from free text alone, and treat `dismiss`, `cancelled`, or timeout (`expired`) as deny
5. serialize handling per `(accountId, msgId)` so concurrent events or timeouts cannot resolve a card twice. only advance `lastSerial` after the terminal echo (`answered`, `cancelled`, or `expired`) succeeds, and persist open cards across restarts so none get stuck on `Sent`
6. enforce all cross-field and wire limits before sending (JSON Schema alone does not catch all of them): 1..8 options with unique `id` (`^[A-Za-z0-9_-]{1,32}$`), `title` <= 80, `prompt`/`details` <= 500, `label` <= 60, `description` <= 120, `approval` must use `selection: "single"`, non-empty `summary` on every snapshot, `notify` only on `seq: 1`, serialized update <= 8,192 UTF-8 bytes (use `ensure_ascii=False` in Python)
7. never silently truncate approvals. if a command or diff is over 500 code points, send the full text or file as a normal message first and put a clearly marked excerpt in `details`

## protocol flow

1. open (`seq: 1`): validate snapshot and byte size, call `send_msg` (`viewtype: "Webxdc"`), then `send_webxdc_status_update` with `seq: 1`, `state: "open"`, `summary`, `document`, and `notify: { "*": summary }`. persist `{ accountId, msgId, snapshot, lastSerial, toolCallId }`
2. receive (`WebxdcStatusUpdate`):
   - TypeScript (`@deltachat/jsonrpc-client`, OpenClaw): `dc.getContextEvents(accountId).on("WebxdcStatusUpdate", ({ msgId }) => ...)`
   - Python (`deltachat-rpc-client`, Hermes): `@hooks.on(events.RawEvent(EventType.WEBXDC_STATUS_UPDATE))` (offload sync RPC with `asyncio.to_thread` in asyncio gateways)
   - Go (PicoClaw): run a `get_next_event_batch` loop for `WebxdcStatusUpdate` instead of relying on `wait_next_msgs`
3. finalize (`seq: 2`): fetch `get_webxdc_status_updates(accountId, msgId, lastSerial)`, validate `action: "answer"` (accepting both `options` and `text` when `allowFreeText == true`) or `dismiss`, echo `seq: 2` (`answered`, `cancelled`, or `expired`, no `notify`), commit `lastSerial`, and resume the agent turn

## files in this repo

- full bot guide: `docs/bot-guide.md`
- core envelope and trust rules: `spec/core.md`
- `ask` v1 spec and schema: `spec/profiles/ask/v1.md`, `schemas/ask.v1.schema.json`
- conformance fixtures and runner: `fixtures/ask/v1/*.json`, `node tests/conformance.mjs`
- Python helper (Hermes): `examples/ask-v1-python/ask_bot.py`
- TypeScript helper (OpenClaw): `examples/ask-v1-typescript/ask-bot.ts`
