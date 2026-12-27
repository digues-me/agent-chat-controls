# webxdc-native

An open spec for drawing small [WebXDC](https://webxdc.org) apps natively inside chat clients, with automatic fallback to the bundled `index.html` when a client does not know the profile

## Why

WebXDC lets bots and users send interactive apps over Delta Chat and Chatmail without servers or core changes. That works well for full mini-apps, but opening a WebView just to tap one button, approve an action, or install a sticker pack feels slow and out of place

`webxdc-native` adds three things on top of normal `.xdc` files:

- a small `native.json` file at the zip root that names the profile and version
- versioned profiles with strict schemas, plain-text rules, and deterministic state
- shared test fixtures so native clients (Swift, Kotlin, Rust, GTK, CLI) and the HTML fallback always reach the same state

If a client knows the profile, it draws the card inline. If it does not, or if anything fails validation, it just opens `index.html` like any other WebXDC app

## Layout

```text
spec/
  core.md                   native.json format, limits, trust rules, text sanitization
  profiles/
    ask/v1.md               question and approval card (v1)
    sticker-pack/v1.md      installable sticker pack (v1)
schemas/                    JSON Schema files
fixtures/                   conformance vectors (updates -> expected state)
reference/                  zero-dependency HTML/JS fallback
tests/                      conformance test runner
```

## Profiles

| Profile | Version | Status | Spec |
| --- | --- | --- | --- |
| `sticker-pack` | 1 | Shipped | [`spec/profiles/sticker-pack/v1.md`](spec/profiles/sticker-pack/v1.md) |
| `ask` | 1 | Draft (`v0.1`) | [`spec/profiles/ask/v1.md`](spec/profiles/ask/v1.md) |

## Planned profiles and extensions

Things we plan to add next as separate versioned profiles or core extensions:

- `assistant-task`: long-running bot task card with live steps, a Stop button, and inline questions
- `poll`: native group polls with open, mixed, and signed/verified voting modes
- `sticker-catalog`: browsable sticker shelf with local search and on-demand pack delivery
- `secret`: sealed secret or API key prompt using an ephemeral public key (`handoff_pk`) so sensitive values never sit in plain text in update history
- `signer_pk` + `sig` (core extension): signed status updates so single-authority bot cards like `ask` and `assistant-task` can render safely in group chats too
- `webxdc_realtime` binding (core extension): optional live streaming over iroh for token streaming and live header status

## Tests

```sh
node tests/conformance.mjs
```

## License

MIT. Any client or bot can use the spec, schemas, fixtures, and reference fallback
