# Chat Primitives Core Spec (v1)

All chat primitives share the same versioning, plain-text sanitization, state-reduction, authority, and channel rules. This document is transport-agnostic: it defines payload semantics independent of how messages travel (WebXDC, HTTP/WebSocket, Matrix, local IPC, or another transport).

Transport-specific packaging, byte budgets, realtime framing, and sender verification live in transport bindings (starting with [webxdc-native](https://github.com/digues-me/webxdc-native)).

## 1. Goals

- Define small, versioned JSON schemas for common interactive chat primitives (`ask`, `assistant-task`, `bot-config`, `presence`, `bot-avatar`, `poll`, `sticker-pack`, `sticker-catalog`, plus proposals `form`, `secret`, `screen`, `terminal`, `html`)
- Every stateful primitive defines a **pure reducer** over an ordered sequence of updates. All native clients and web fallbacks must converge to the exact same state
- Drop any invalid update whole and preserve the last valid state
- Ignore unknown fields by default so additive changes never break older clients, unless a specific primitive schema explicitly forbids unknown fields (`additionalProperties: false`)

## 2. State versioning (`v`, `seq`, `rev`)

- **`v`**: payload schema major version (integer `>= 1`). Additive changes stay on the same `v`; breaking changes bump `v`
- **`seq`**: strictly increasing integer (`>= 1`) for snapshot-based stateful primitives (`ask`, `bot-config`, `assistant-task`, `form`). Receivers keep the valid snapshot with the highest `seq` so duplicates or out-of-order updates cannot roll state backwards. Once a primitive enters a **terminal state** (such as `answered`, `cancelled`, `expired`, `closed`, `done`, `stopped`, `failed`), terminal-state precedence applies: ignore all subsequent snapshots (even with a higher `seq`) and actions
- **`rev`**: monotonically increasing integer (`>= 1`) for republishable asset manifests (`bot-avatar` scoped per chat; `sticker-pack` scoped per pack). Receivers keep the highest `rev` in scope and ignore equal or lower revisions
- Treat optional fields explicitly set to `null` as absent

## 3. Channel semantics (durable vs ephemeral)

Primitives declare which abstract channel(s) they use; each transport binding maps these channels onto concrete delivery mechanisms:

- **Durable ordered channel**: persistent, replayable snapshots and client actions (`ask`, `bot-config`, `assistant-task` checkpoints, `poll`, `form`)
- **Ephemeral lossy channel**: live, unpersisted frames that may be dropped under load and are never replayed to late joiners (`presence`, `assistant-task` live ticks, `screen`, `terminal`). Primitives using this channel must define their own TTL or expiry rules

## 4. Authority models

Each primitive declares its authority model; transport bindings define how authority is enforced:

- **Single-authority bot** (`ask`, `bot-config`, `assistant-task`, `bot-avatar`, `form`, `secret`, `screen`, `terminal`): only the bot publishes authoritative snapshots; the user sends actions
- **Multi-party** (`poll`, human `presence`): multiple chat participants may emit updates. When a transport lacks verified per-update sender identity, the binding must document the resulting trust limitations (for example, self-asserted voter identity in `poll` v1)

## 5. Plain-text rules and limits

All user-visible strings in primitive payloads are plain text. Implementations must:

1. Strip Unicode control characters (`Cc`) plus line/paragraph separators (`U+2028`, `U+2029`), keeping `\n` only where the primitive explicitly allows multiline text
2. Strip bidi control marks (`U+061C`, `U+200E`, `U+200F`, `U+202A` to `U+202E`, `U+2066` to `U+2069`)
3. Keep zero-width joiners (`U+200D`) and variation selectors needed by emoji and scripts
4. Trim leading and trailing whitespace
5. Count string length in Unicode code points after sanitization
6. Never render primitive strings as HTML, Markdown, or auto-links unless a primitive explicitly requests it

## 6. Budget degradation

A transport binding may impose a maximum serialized payload size. When a snapshot with all optional fields populated can exceed a binding's byte budget:

- Primitives define a deterministic degradation order for trimming optional fields (for example, `assistant-task`: `phrases` -> `resultSummary` -> `steps` -> `statusLine`; `bot-config`: trim document content / optional metadata before dropping required controls)
- Bindings run a generic fitter against their own byte budget without altering primitive semantics

## 7. Conformance fixtures

- Primitive conformance fixtures live in `fixtures/primitives/<type>/v<version>/` and define pure input-to-state expectations
- Transport-specific fixtures (manifest validation, binary framing, archive limits, byte fitting) live in `fixtures/bindings/<transport>/`
- All accepted fixture payloads and normalized outputs must validate against their JSON Schema in `schemas/primitives/`
