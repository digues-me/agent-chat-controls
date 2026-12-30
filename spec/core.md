# Core Specification Index

The core specification is split into two layers:

1. **Transport-agnostic primitives**: [`spec/primitives/core.md`](primitives/core.md) — state versioning (`v`, `seq`, `rev`), durable vs ephemeral channels, authority models, plain-text sanitization, degradation order, and conformance fixtures.
2. **WebXDC / Delta Chat transport binding (`webxdc-native` v1)**: [`spec/bindings/webxdc/core.md`](bindings/webxdc/core.md) — `.xdc` packaging, `native.json`, 8,192-byte status-update envelopes, Delta Chat trust boundaries, `webxdc_realtime` 21-byte binary framing, Iroh anchor rules, and legacy detection.
