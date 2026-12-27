# `webxdc-native` Core Spec (Schema v1)

This doc defines the shared envelope, `native.json`, validation rules, and trust boundaries for all `webxdc-native` profiles

## 1. Goals

- Every package is still a normal `.xdc` zip with a working `index.html`. Clients that ignore `native.json` keep working
- Nothing changes in the Delta Chat core. Everything runs on normal `.xdc` attachments and `send_webxdc_status_update` / `get_webxdc_status_updates`
- `native.json` only declares format compatibility. It grants no network, file, contact, or account access
- Every profile defines a pure reducer over the ordered update list. Native clients and `index.html` must produce the exact same state
- Bad manifests or newer versions fall back to the normal WebXDC bubble. Bad updates are dropped whole without touching the last valid state

## 2. Package format (`.xdc`)

A `webxdc-native` file is a normal WebXDC zip with these files at the root:

- `manifest.toml` (standard WebXDC manifest)
- `index.html` (working web fallback)
- `native.json` (UTF-8 JSON, max 1,024 bytes)
- optional assets (`icon.png`, `reduce.js`, etc.)

Unless a profile sets a different cap, keep the uncompressed archive under 64 KB so clients can read it quickly without layout shift

### Filename hint

A profile may suggest a suffix like `.ask.xdc`. Clients can use it to reserve space on the first frame before opening the zip, but `native.json` is what actually decides

## 3. `native.json`

```json
{
  "schema": 1,
  "profile": "ask",
  "version": 1
}
```

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `schema` | integer | yes | Must be `1`. Any other value disables native rendering |
| `profile` | string | yes | Lowercase ASCII matching `^[a-z][a-z0-9-]{0,31}$` |
| `version` | integer | yes | Integer `>= 1`. Reject anything higher than what the client supports |

Clients must ignore unknown top-level fields so future extensions (like `signer_pk` for signed group updates) do not break v1

If `native.json` is missing, over 1,024 bytes, invalid JSON, or fails any rule above, treat the message as a normal WebXDC attachment

## 4. Trust boundaries

Delta Chat does not attach a core-verified sender to each WebXDC status update. Each profile has to state its own trust rule

For single-authority bot profiles (like `ask` v1), a client must only draw the card natively when all four checks pass:

1. The message is incoming (not sent by the local user)
2. The chat is a 1:1 chat
3. The peer contact is a bot (`isBot == true`)
4. `native.json` is valid and matches a supported `(profile, version)`

Outside those conditions, such as in a group where anyone could spoof the bot's updates, v1 clients fall back to the normal WebXDC bubble

### Planned extensions

Schema v1 leaves room for two later additions without breaking old clients:

- signed updates (`signer_pk` in `native.json` + `sig` on updates) so single-authority cards can work safely in group chats
- sealed secret handoff using an ephemeral public key with expiry, so sensitive values never sit in plain text in update history

## 5. Plain-text rules and limits

All user-visible strings in status updates are plain text. Clients must:

1. Strip Unicode control characters (`Cc`), keeping `\n` only where the profile allows multiline text
2. Strip bidi control marks (`U+061C`, `U+200E`, `U+200F`, `U+202A` to `U+202E`, `U+2066` to `U+2069`)
3. Keep zero-width joiners (`U+200D`) and variation selectors needed by emoji and scripts
4. Trim leading and trailing whitespace
5. Count string length in Unicode code points after sanitization
6. Never render profile strings as HTML, Markdown, or auto-links unless a profile asks for it

### Update size limit

The serialized JSON passed to `send_webxdc_status_update` must be at most 8,192 bytes of UTF-8

## 6. Ephemeral realtime transport (`webxdc_realtime`)

Interactive profiles such as `screen` and `terminal` use Delta Chat's `webxdc_realtime` (Iroh) channel for live, ephemeral data that must never be stored in persistent message history. Core strips its own sequence numbers and sender identity before delivering bytes, can drop messages under load, and does not replay history to late joiners. Profiles using `webxdc_realtime` share these rules:

### Session binding (`sid`)

- each client connection attempt generates a fresh `sid`: 16 random bytes (32 lowercase hex chars in JSON status updates, 16 raw bytes in realtime frames)
- `sid` separates concurrent or stale sessions (for example phone vs desktop); it does not authenticate the user
- the bot only transitions a card to `active` after receiving a realtime `{"t":"hello"}` with the matching `sid` within 30 s of handling `connect`. nothing is attached and no input is accepted before that
- `active` snapshots carry the current `sid`. at most one controller is active at a time: a newer completed handshake replaces the previous one, and a client seeing another `sid` closes its viewer
- both sides drop any frame or action whose `sid` does not match the current session

### Binary framing

Every `webxdc_realtime` message has a 21-byte header followed by the body (total message <= 128,000 bytes):

- `type` (1 byte): `0x01` UTF-8 JSON control, `0x02` PTY output bytes (bot only), `0x03` PTY input bytes (client only), `0x04` one complete JPEG frame (bot only)
- `sid` (16 raw bytes)
- `n` (uint32 big-endian, strictly increasing per sender and `sid`, starting at `0`)
- `body` (0 to 127,979 bytes)

Drop unknown types, wrong-direction types, malformed headers, and duplicate or out-of-order `n`.

### Heartbeat and disconnect

- both sides send `{"t":"ping"}` (`0x01`) every 5 s while connected (over the WebRTC `input` data channel when WebRTC is active, otherwise over `webxdc_realtime`)
- if no valid frame arrives for 15 s, or on `disconnect`, the bot transitions `active` back to `waiting`, releases any held keys or pointer buttons, and keeps automation paused until `release`, `dismiss`, or `expiresAt` (so switching to a 2FA app does not abort the session)

## 7. Versioning

- Additive changes stay on the same major `version`. Old clients ignore unknown fields
- Breaking changes bump `version` (`1` to `2`). Old clients see an unsupported version and fall back to `index.html`
- Fixtures under `fixtures/<profile>/v<version>/` are the source of truth. Both native clients and the reference fallback must pass them
