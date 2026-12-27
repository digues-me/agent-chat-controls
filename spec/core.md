# `webxdc-native` Core Specification (Schema v1)

This document defines the common envelope, manifest, validation rules, and security model shared by all `webxdc-native` profiles.

## 1. Design goals

- **Progressive enhancement:** Every `webxdc-native` package is a valid `.xdc` archive with a working `index.html` fallback. Clients that ignore `native.json` still work.
- **Zero core changes:** Everything travels over standard WebXDC attachments and `send_webxdc_status_update` / `get_webxdc_status_updates`.
- **No privileges granted:** `native.json` declares data-format compatibility only. It grants no network, filesystem, contact, or account access.
- **Deterministic state:** Every profile specifies a pure reducer over the ordered list of status updates. Native clients and the bundled `index.html` must produce the same state from the same updates.
- **Strict validation, safe fallback:** Invalid manifests or unsupported versions disable native rendering and fall back to the normal WebXDC bubble. Invalid status updates are dropped whole without corrupting prior valid state.

## 2. Package format (`.xdc`)

A `webxdc-native` archive is a standard WebXDC ZIP file containing at its root:

- `manifest.toml` (standard WebXDC manifest)
- `index.html` (working fallback UI)
- `native.json` (UTF-8 JSON, at most 1,024 bytes)
- Optional assets (`icon.png`, `reduce.js`, etc.)

Unless a profile specifies a tighter or looser cap, total uncompressed archive size SHOULD stay under **64 KB** so packages load synchronously and avoid layout shift.

### Filename hint

Profiles may define a filename suffix (for example `.ask.xdc`). Clients MAY use the suffix to reserve an approximate card height before inspecting the ZIP, but **`native.json` is always authoritative**.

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
| `schema` | integer | yes | Must be `1`. Any other value means no native rendering. |
| `profile` | string | yes | Lowercase ASCII identifier matching `^[a-z][a-z0-9-]{0,31}$`. |
| `version` | integer | yes | Positive integer (`>= 1`). Clients must reject any version higher than the highest version they implement for that profile. |

Unknown top-level fields MUST be ignored by v1 clients for forward compatibility (for example, a future `signer_pk` field for signed group updates).

If `native.json` is missing, exceeds 1,024 bytes, is not valid UTF-8 JSON, or fails any rule above, the client MUST treat the message as an ordinary WebXDC attachment.

## 4. Trust and sender boundaries

Delta Chat's `webxdc` status updates do not currently carry a core-verified sender identity on each update. Profiles therefore declare their trust model explicitly:

- **Single-authority bot profiles (e.g. `ask` v1):** In schema v1 without signed updates, a client MUST render the card natively **only** when all of the following hold:
  1. The message is incoming (not sent by the local user).
  2. The chat is a 1:1 chat.
  3. The peer contact is marked as a bot (`isBot == true`).
  4. `native.json` is valid and matches a supported `(profile, version)`.
- Outside these conditions (for example, in a group chat where any member could forge a bot snapshot), v1 clients MUST fall back to the standard WebXDC bubble until a signed-update extension is standardized.

### Reserved future extensions (non-normative)

The v1 envelope intentionally leaves room for two extensions without breaking existing clients:

- **Signed updates (`signer_pk` + `sig`):** Embedding a public signing key in `native.json` and signing authoritative updates so single-authority cards can be rendered safely in group chats.
- **Sealed secret handoff:** Delivering sensitive values encrypted to an ephemeral public key with expiration, avoiding plaintext secrets in chat update history.

## 5. Text sanitization and limits

All user-visible strings in status updates are **plain text**. Clients MUST:

1. Strip Unicode control characters (General Category `Cc`), except `\n` where a profile explicitly permits multiline text.
2. Strip bidirectional override/isolate marks (`U+061C`, `U+200E`, `U+200F`, `U+202A`–`U+202E`, `U+2066`–`U+2069`).
3. Preserve zero-width joiners (`U+200D`) and variation selectors needed by emoji and scripts.
4. Trim leading and trailing whitespace.
5. Measure string lengths in Unicode scalar values (code points) **after** sanitization.
6. Never parse profile strings as HTML, Markdown, or clickable auto-links unless a profile explicitly opts in.

### Update size limit

The serialized JSON passed to `send_webxdc_status_update` MUST be at most **8,192 bytes** of UTF-8.

## 6. Versioning and compatibility

- Profiles evolve additively within a major `version`: new optional fields may be added, and older clients ignore unknown fields.
- Breaking changes increment `version` (`1` -> `2`). Older clients see an unsupported version in `native.json` and automatically fall back to `index.html`.
- Conformance fixtures under `fixtures/<profile>/v<version>/` are normative: any compliant native client and reference fallback MUST pass all fixtures for the versions it claims to support.
