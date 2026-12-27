# webxdc-native

An open spec for drawing small [WebXDC](https://webxdc.org) apps natively inside chat clients, with automatic fallback to the bundled `index.html` when a client does not know the profile.

## Why

WebXDC lets bots and users send interactive apps over Delta Chat and Chatmail without servers or core changes. That works well for full mini-apps, but opening a WebView just to tap one button or approve an action feels slow and out of place.

`webxdc-native` adds three things on top of normal `.xdc` files:

- a small `native.json` file at the zip root that names the profile and version
- versioned profiles with strict schemas, plain-text rules, and a pure reducer over status updates
- shared test fixtures so native clients (Swift, Kotlin, Rust, GTK, CLI) and the HTML fallback always reach the same state

If a client knows the profile, it draws the card inline. If it does not, or if anything fails validation, it just opens `index.html` like any other WebXDC app.

## Layout

```text
spec/
  core.md                 native.json format, limits, trust rules, text sanitization
  profiles/
    ask/v1.md             question and approval card (v1)
schemas/                  JSON Schema files
fixtures/                 conformance vectors (updates -> expected state)
reference/                zero-dependency HTML/JS fallback
tests/                    conformance test runner
```

## Profiles

| Profile | Version | Status | Spec |
| --- | --- | --- | --- |
| `ask` | 1 | Draft (`v0.1`) | [`spec/profiles/ask/v1.md`](spec/profiles/ask/v1.md) |

## Tests

```sh
node tests/conformance.mjs
```

## License

MIT. Any client or bot can use the spec, schemas, fixtures, and reference fallback.
