# webxdc-native

An open, client-neutral specification for rendering lightweight [WebXDC](https://webxdc.org) packages natively inside messaging clients, with automatic fallback to the bundled `index.html` on clients that do not implement a profile.

## Why

WebXDC lets bots and users ship interactive apps over standard Delta Chat / Chatmail without servers or core protocol changes. For small, frequent interactions—such as an AI agent asking a multiple-choice question, requesting an approval, or posting a poll—opening a full WebView feels heavy.

`webxdc-native` defines:

1. **A tiny capability manifest (`native.json`)** at the root of an `.xdc` archive declaring a versioned profile.
2. **Versioned profiles** with strict JSON schemas, deterministic pure reducers over `webxdc` status updates, and plain-text sanitization rules.
3. **Language-agnostic conformance fixtures** so native clients (Swift, Kotlin, Rust, GTK, CLI) and the bundled HTML/JS fallback produce identical state.

Clients that understand a profile render the message inline as a native card. Clients that do not—or that reject an invalid package—fall back to the standard WebXDC WebView.

## Repository layout

```text
spec/
  core.md                 Envelope, native.json, security model, sanitization
  profiles/
    ask/v1.md             Interactive question and approval card (v1)
schemas/                  JSON Schema definitions
fixtures/                 Golden conformance vectors (updates -> expected state)
reference/                Minimal zero-dependency fallback HTML/JS implementations
tests/                    Conformance test runner
```

## Profiles

| Profile | Version | Status | Spec |
| --- | --- | --- | --- |
| `ask` | 1 | Draft (`v0.1`) | [`spec/profiles/ask/v1.md`](spec/profiles/ask/v1.md) |

## Running conformance tests

```sh
node tests/conformance.mjs
```

## License

MIT. Any client or bot—regardless of its own license—may implement the specification, embed the schemas and fixtures, or bundle the reference fallback.
