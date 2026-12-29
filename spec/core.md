# `webxdc-native` core spec (schema v1)

all `webxdc-native` types share the same update envelope, `native.json` format, and validation rules. each type defines who can send trusted updates

## 1. goals

- ship a working `index.html` in every `.xdc` zip so clients that ignore `native.json` can still open the app. interactive status-update types (`ask`, `poll`, `form`) provide full interactive fallbacks; types that require native capabilities (`secret`, `screen`, `terminal`) or silent assets (`presence`, `bot-avatar`) ship a static status or notice page
- use normal `.xdc` attachments and `send_webxdc_status_update` / `get_webxdc_status_updates` without changes to the Delta Chat core
- `native.json` only declares format compatibility. it grants no network, file, contact, or account access
- each stateful type defines a pure reducer that processes updates in order. native clients and interactive `index.html` fallbacks must produce the same state
- fall back to the normal WebXDC bubble if the manifest is invalid or the version is newer than the client supports. drop invalid updates whole and keep the last valid state

## 2. package format (`.xdc`)

a `webxdc-native` file is a normal WebXDC zip with these files at the root:

- `manifest.toml` (standard WebXDC manifest)
- `index.html` (working web fallback)
- `native.json` (UTF-8 JSON, max 1,024 bytes)
- optional assets (`icon.png`, `reduce.js`, etc.)

unless a type sets a different cap, keep the uncompressed archive under 64 KB so clients can read it quickly without layout shift

### filename hint

a type may suggest a suffix like `.ask.xdc`. clients can use it to reserve space on the first frame before opening the zip, and must use `native.json` to decide whether to render natively

## 3. `native.json`

```json
{
  "schema": 1,
  "type": "ask",
  "version": 1
}
```

| field | type | required | rule |
| --- | --- | --- | --- |
| `schema` | integer | yes | must be `1`. any other value disables native rendering |
| `type` | string | yes | lowercase ASCII matching `^[a-z][a-z0-9-]{0,31}$` |
| `version` | integer | yes | integer `>= 1`. reject anything higher than what the client supports |

a type can require extra top-level fields in `native.json`, like `aspectRatio` in `html` v1. every client must ignore fields it doesn't know, including top-level fields for types it doesn't support. this keeps extensions like `signer_pk` for signed group updates from breaking v1

if `native.json` is missing, over 1,024 bytes, invalid JSON, or fails any rule above, treat the message as a normal WebXDC attachment

## 4. trust boundaries

Delta Chat does not attach a core-verified sender to each WebXDC status update. each type has to state its own trust rule

for single-authority bot types (like `ask` v1), a client must only draw the card natively when all four checks pass:

1. the message is incoming (not sent by the local user)
2. the chat is a 1:1 chat
3. the peer contact is a bot (`isBot == true`)
4. `native.json` is valid and matches a supported `(type, version)`

outside those conditions, such as in a group where anyone could spoof the bot's updates, v1 clients fall back to the normal WebXDC bubble

### planned extensions

schema v1 leaves room for two later additions without breaking old clients:

- signed updates (`signer_pk` in `native.json` + `sig` on updates) so single-authority cards can work safely in group chats
- sealed secret handoff using an ephemeral public key with expiry, so sensitive values never sit in plain text in update history

## 5. plain-text rules and limits

all user-visible strings in status updates are plain text. clients must:

1. strip Unicode control characters (`Cc`) plus line/paragraph separators (`U+2028`, `U+2029`), keeping `\n` only where the type allows multiline text
2. strip bidi control marks (`U+061C`, `U+200E`, `U+200F`, `U+202A` to `U+202E`, `U+2066` to `U+2069`)
3. keep zero-width joiners (`U+200D`) and variation selectors needed by emoji and scripts
4. trim leading and trailing whitespace
5. count string length in Unicode code points after sanitization
6. never render type strings as HTML, Markdown, or auto-links unless a type asks for it

### update size limit

the JSON you pass to `send_webxdc_status_update` must fit in 8,192 UTF-8 bytes after serialization

## 6. ephemeral realtime transport (`webxdc_realtime`)

realtime types use Delta Chat's `webxdc_realtime` (Iroh) channel for live, ephemeral data that must never be stored in persistent message history. the core strips its own sequence numbers and the sender identity before delivering bytes. it can drop messages under load and does not replay them for clients that join later

all `webxdc_realtime` types share the 21-byte binary framing below. session-based types (`screen`, `terminal`) also use the `connect`/`hello` session binding and 5 s `ping` heartbeat; broadcast types (`presence`) skip the handshake and heartbeat and define their own TTL rules in their type spec

### session binding (`sid`) (session-based types: `screen`, `terminal`)

- each client connection attempt generates a fresh `sid`: 16 random bytes (32 lowercase hex chars in JSON status updates, 16 raw bytes in realtime frames)
- `sid` tells overlapping or stale sessions apart, for example when a phone and a desktop both connect. it does not authenticate the user
- the bot only transitions a card to `active` after receiving a realtime `{"t":"hello"}` with the matching `sid` within 30 s of handling `connect`. until then, the bot attaches nothing and accepts no input
- `active` snapshots carry the current `sid`. only one controller can be active at a time. a newly completed handshake replaces the previous one. a client closes its viewer if it sees a different `sid`
- both sides drop any frame or action whose `sid` does not match the current session

### binary framing

every `webxdc_realtime` message has a 21-byte header followed by the body (total message <= 128,000 bytes):

- `type` (1 byte): `0x01` UTF-8 JSON control, `0x02` PTY output bytes (bot only), `0x03` PTY input bytes (client only), `0x04` one complete JPEG frame (bot only)
- `sid` (16 raw bytes)
- `n` (uint32 big-endian, strictly increasing per sender and `sid`, starting at `0`)
- `body` (0 to 127,979 bytes)

drop unknown types, wrong-direction types, malformed headers, and duplicate or out-of-order `n`

### heartbeat and disconnect (session-based types: `screen`, `terminal`)

- both sides send `{"t":"ping"}` (`0x01`) every 5 s while connected (over the WebRTC `input` data channel when WebRTC is active, otherwise over `webxdc_realtime`)
- if no valid frame arrives for 15 s, or on `disconnect`, the bot transitions `active` back to `waiting`, releases any held keys or pointer buttons, and keeps automation paused until `release`, `dismiss`, or `expiresAt` (so switching to a 2FA app does not abort the session)

## 7. versioning

- additive changes stay on the same major `version`. old clients ignore unknown fields
- breaking changes bump `version` (`1` to `2`). old clients see an unsupported version and fall back to `index.html`
- **package revision (`rev`):** a type that republishes content within the same `version` defines a monotonically increasing integer `rev` (`>= 1`) in its own payload manifest (e.g. `avatar.json` in `bot-avatar` or the `sticker-pack` manifest), never duplicating it into `native.json`. receivers keep the highest `rev` per chat and ignore equal or lower ones; bots republish silently only when `localRev > lastPublishedRev`
- **realtime anchors do not rotate:** a type carried over `webxdc_realtime` (such as `presence`) MUST NOT re-send its `.xdc` anchor for additive changes, because a new message creates a new gossip topic and disconnects peers until they receive and join it. evolve these types inside the JSON frames (optional fields, new kinds with `fallback`) while keeping the anchor's `native.json` fixed at `{schema: 1, type: "presence", version: 1}`
- **breaking realtime upgrades (`v1` to `v2`):** send a separate `version: 2` anchor and dual-bind both topics, sending v1 frames on the old topic and v2 frames on the new one until the peer shows v2 support. clients that understand v2 bind to v2 and ignore v1 frames from the same peer
- the fixtures in `fixtures/<type>/v<version>/` define the expected behavior. both native clients and the reference fallback must pass them
