---
name: webxdc-native-ask
description: add native inline ask v1 cards (questions, multi-select checklists, and approval prompts with automatic WebXDC fallback) to any Delta Chat or Chatmail bot or agent framework (OpenClaw, Hermes, PicoClaw, or custom JSON-RPC bots)
---

# integrating `webxdc-native` `ask` v1

use this skill to ask a user a question or get their approval for a tool call in a Delta Chat or Chatmail bot or channel plugin

## hard rules

1. only send `ask` v1 cards in 1:1 chats with an authorized user. WebXDC status updates have no core-verified sender, so use plain text in groups and broadcasts. track `(accountId, msgId, toolCallId)` together and enforce your framework's authorization policy
2. set `bot = "1"` on the bot account (`set_config("bot", "1")`). native v1 clients only draw `ask` cards inline for incoming 1:1 messages from contacts with `isBot == true`
3. reuse one static `.ask.xdc` file packed from `reference/ask/v1/` and send it with `viewtype: "Webxdc"` for every prompt. `./scripts/pack-ask-v1.sh` writes `dist/ask-v1.ask.xdc` (~5 KB)
4. drop the whole action if it has unknown, duplicate, malformed, or extra option IDs, disallowed text, or text outside 1..500 code points after you strip `Cc` and bidi marks. never try to repair an invalid action. for approvals, never execute from free text alone, and treat `dismiss`, `cancelled`, or timeout (`expired`) as a denial
5. serialize handling per `(accountId, msgId)` so concurrent events or timeouts cannot resolve the same card twice. only advance `lastSerial` after the terminal echo (`answered`, `cancelled`, or `expired`) succeeds, and persist open cards across restarts so none get stuck on `Sent`
6. enforce all cross-field and wire limits before sending (some rules depend on multiple fields or the serialized size, which JSON Schema alone does not check): 1..8 options with unique `id` (`^[A-Za-z0-9_-]{1,32}$`), `title` <= 80, `prompt`/`details` <= 500, `label` <= 60, `description` <= 120, `approval` must use `selection: "single"`, non-empty `summary` on every snapshot, `notify` only on `seq: 1`, serialized update <= 8,192 UTF-8 bytes (use `ensure_ascii=False` in Python)
7. never silently shorten what the user is approving. if a command or diff runs over 500 code points, send the full text or file as a normal message first and put a clearly marked excerpt in `details`

## protocol flow

1. to open the card (`seq: 1`), validate the snapshot and check its byte length. call `send_msg` (`viewtype: "Webxdc"`), then `send_webxdc_status_update` with `seq: 1`, `state: "open"`, `summary`, `document`, and `notify: { "*": summary }`. persist `{ accountId, msgId, snapshot, lastSerial, toolCallId }`
2. listen for `WebxdcStatusUpdate`
   - for TypeScript (`@deltachat/jsonrpc-client`, OpenClaw), subscribe with `dc.getContextEvents(accountId).on("WebxdcStatusUpdate", ({ msgId }) => ...)`
   - for Python (`deltachat-rpc-client`, Hermes), subscribe with `@hooks.on(events.RawEvent(EventType.WEBXDC_STATUS_UPDATE))` (offload sync RPC with `asyncio.to_thread` in asyncio gateways)
   - for Go (PicoClaw), run a `get_next_event_batch` loop for `WebxdcStatusUpdate` instead of relying on `wait_next_msgs`
3. to close the card (`seq: 2`), fetch `get_webxdc_status_updates(accountId, msgId, lastSerial)`, validate `action: "answer"` (accepting both `options` and `text` when `allowFreeText == true`) or `dismiss`, echo `seq: 2` (`answered`, `cancelled`, or `expired`, no `notify`), commit `lastSerial`, and resume the agent turn

## files in this repo

- see `docs/bot-guide.md` for the full bot guide
- see `spec/core.md` for the shared envelope and trust rules
- see `spec/profiles/ask/v1.md` and `schemas/ask.v1.schema.json` for the `ask` v1 rules
- find the fixtures in `fixtures/ask/v1/*.json` and run them with `node tests/conformance.mjs`
- use `examples/ask-v1-python/ask_bot.py` for Python (Hermes)
- use `examples/ask-v1-typescript/ask-bot.ts` for TypeScript (OpenClaw)
