import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateSchema } from "./json-schema.mjs";
import {
  applyAssistantTaskTick,
  buildTerminalClosedSnapshot,
  parseBotConfigSnapshot,
  parseFormSnapshot,
  parsePresenceEvent,
  parseScreenInputEvent,
  parseScreenRealtimeEvent,
  parseTerminalRealtimeEvent,
  reduceAskUpdates,
  reduceAssistantTaskUpdates,
  reduceBotConfigUpdates,
  reduceFormUpdates,
  reduceScreenUpdates,
  reduceSecretUpdates,
  reduceTerminalUpdates,
  selectActiveBotAvatar,
  validateFormValues,
  validateSecretPlaintextValues,
} from "../dist-ts/index.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadSchema(name) {
  return JSON.parse(fs.readFileSync(path.join(root, "schemas", name), "utf8"));
}

function assertMatchesSchema(schema, value, label) {
  const errors = validateSchema(schema, value);
  assert.deepEqual(errors, [], `Schema validation failed for ${label}:\n  ${errors.join("\n  ")}`);
}

// 1. Boundary check: src/ must be 100% browser-safe and transport-agnostic.
for (const file of fs.readdirSync(path.join(root, "src")).filter((f) => f.endsWith(".ts"))) {
  const content = fs.readFileSync(path.join(root, "src", file), "utf8");
  assert.doesNotMatch(content, /["']node:/, `src/${file} must not import node:*`);
  assert.doesNotMatch(content, /\brequire\s*\(/, `src/${file} must not call require()`);
  assert.doesNotMatch(content, /\bimport\s*\(/, `src/${file} must not use dynamic import()`);
  assert.doesNotMatch(content, /\bBuffer\./, `src/${file} must not reference Node Buffer`);
  assert.doesNotMatch(content, /\bprocess\./, `src/${file} must not reference Node process`);
}
console.log("PASS  src/ zero-Node & transport-agnostic boundary");

// 2. Load & parse all primitive schemas + validator self-guards.
const schemas = new Map();
for (const file of fs.readdirSync(path.join(root, "schemas"))) {
  if (!file.endsWith(".json")) continue;
  schemas.set(file, loadSchema(file));
}

assert.throws(
  () => validateSchema({ type: "number", exclusiveMinimum: 0 }, 1),
  /Unsupported JSON Schema keyword "exclusiveMinimum"/,
);
assert.ok(validateSchema(schemas.get("ask.v1.schema.json"), { v: 1, seq: 1, state: "open" }).length > 0);
assert.ok(validateSchema(schemas.get("presence.v1.schema.json"), { v: 1, t: "presence", kind: "typing", fallback: 123 }).length > 0);
assert.ok(validateSchema(schemas.get("bot-config.v1.schema.json"), { v: 1, seq: 2, state: "open", title: "X", commands: [{ name: "/bad-slash" }] }).length > 0);
assert.ok(validateSchema(schemas.get("assistant-task.v1.schema.json"), { v: 1, seq: 1, state: "running", title: "X", unknownExtra: true }).length > 0);
assert.ok(validateSchema(schemas.get("secret.v1.schema.json"), { v: 1, seq: 1, state: "open", prompt: "X" }).length > 0);
assert.ok(validateSchema(schemas.get("screen.v1.schema.json"), { v: 1, seq: 1, state: "active", mode: "view" }).length > 0);
assert.ok(validateSchema(schemas.get("form.v1.schema.json"), { v: 1, seq: 1, state: "open", fields: [] }).length > 0);
assert.ok(validateSchema(schemas.get("terminal.v1.schema.json"), { v: 1, seq: 1, state: "active", mode: "view", transport: "iroh" }).length > 0);
console.log("PASS  JSON Schema validator negative & unsupported-keyword guards");

let passed = 0;

// 3. ask v1 fixtures
{
  const askSchema = schemas.get("ask.v1.schema.json");
  const dir = path.join(root, "fixtures/ask/v1");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    let prev = reduceAskUpdates([]);
    for (let i = 0; i < f.updates.length; i += 1) {
      const next = reduceAskUpdates(f.updates.slice(0, i + 1));
      if (JSON.stringify(next) !== JSON.stringify(prev)) {
        assertMatchesSchema(askSchema, f.updates[i].payload, `ask/v1/${file} updates[${i}]`);
      }
      prev = next;
    }
    const actual = reduceAskUpdates(f.updates);
    assert.deepEqual(actual, f.expected, `Fixture failed: ask/v1/${file}`);
    if (actual.snapshot) {
      assertMatchesSchema(askSchema, actual.snapshot, `ask/v1/${file} expected.snapshot`);
    }
    console.log(`PASS  ask/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

// 4. presence v1 fixtures
{
  const presenceSchema = schemas.get("presence.v1.schema.json");
  const dir = path.join(root, "fixtures/presence/v1");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    if (Array.isArray(f.cases)) {
      for (let i = 0; i < f.cases.length; i += 1) {
        const c = f.cases[i];
        const parsed = parsePresenceEvent(c.event, c.opts);
        assert.deepEqual(parsed, c.expected, `Fixture case failed: presence/v1/${file}`);
        if (parsed !== null) {
          assertMatchesSchema(presenceSchema, parsed, `presence/v1/${file} cases[${i}].expected`);
        }
      }
    } else if (Array.isArray(f.invalidEvents)) {
      for (const ev of f.invalidEvents) {
        assert.equal(parsePresenceEvent(ev, f.opts), null, `Expected rejection in presence/v1/${file}`);
      }
    } else if ("event" in f) {
      assertMatchesSchema(presenceSchema, f.event, `presence/v1/${file}`);
      assert.deepEqual(parsePresenceEvent(f.event, f.opts), f.expected, `Fixture failed: presence/v1/${file}`);
    } else {
      assert.fail(`Unknown presence fixture shape: ${file}`);
    }
    console.log(`PASS  presence/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

// 5. bot-avatar v1 rev-ordering fixture
{
  const dir = path.join(root, "fixtures/bot-avatar/v1");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    const candidates = f.candidates.map((c) => ({
      rev: c.manifest.rev,
      valid: Object.values(c.manifest.states).every((s) => s.file in c.entries),
    }));
    assert.equal(selectActiveBotAvatar(candidates)?.rev, f.expectedRev, `Fixture failed: bot-avatar/v1/${file}`);
    console.log(`PASS  bot-avatar/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

// 6. bot-config v1 fixtures + optionLabels check
{
  const configSchema = schemas.get("bot-config.v1.schema.json");
  const dir = path.join(root, "fixtures/bot-config/v1");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    let prev = reduceBotConfigUpdates([]);
    for (let i = 0; i < f.updates.length; i += 1) {
      const next = reduceBotConfigUpdates(f.updates.slice(0, i + 1));
      if (JSON.stringify(next) !== JSON.stringify(prev)) {
        assertMatchesSchema(configSchema, f.updates[i].payload, `bot-config/v1/${file} updates[${i}]`);
      }
      prev = next;
    }
    const actual = reduceBotConfigUpdates(f.updates);
    assert.deepEqual(actual, f.expected, `Fixture failed: bot-config/v1/${file}`);
    if (actual.snapshot) {
      assertMatchesSchema(configSchema, actual.snapshot, `bot-config/v1/${file} expected.snapshot`);
    }
    console.log(`PASS  bot-config/v1/${file}: ${f.name}`);
    passed += 1;
  }

  const withLabels = parseBotConfigSnapshot({
    v: 1,
    seq: 1,
    state: "open",
    title: "Settings",
    settings: [
      {
        id: "model",
        label: "Model",
        kind: "select",
        value: "fast",
        options: ["fast", "deep"],
        optionLabels: { fast: "Fast", deep: "Deep" },
      },
    ],
  });
  assert.deepEqual(withLabels?.settings[0]?.optionLabels, { fast: "Fast", deep: "Deep" });
}

// 7. assistant-task v1 fixtures
{
  const taskSchema = schemas.get("assistant-task.v1.schema.json");
  const dir = path.join(root, "fixtures/assistant-task/v1");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    let prev = reduceAssistantTaskUpdates([]);
    for (let i = 0; i < f.updates.length; i += 1) {
      const next = reduceAssistantTaskUpdates(f.updates.slice(0, i + 1));
      if (JSON.stringify(next) !== JSON.stringify(prev)) {
        assertMatchesSchema(taskSchema, f.updates[i].payload, `assistant-task/v1/${file} updates[${i}]`);
      }
      prev = next;
    }
    let actual = reduceAssistantTaskUpdates(f.updates);
    if (Array.isArray(f.ticks)) {
      for (let i = 0; i < f.ticks.length; i += 1) {
        const tick = f.ticks[i];
        const next = applyAssistantTaskTick(actual, tick);
        if (JSON.stringify(next) !== JSON.stringify(actual)) {
          assertMatchesSchema(taskSchema, tick, `assistant-task/v1/${file} ticks[${i}]`);
        }
        actual = next;
      }
    }
    assert.deepEqual(actual, f.expected, `Fixture failed: assistant-task/v1/${file}`);
    if (actual.snapshot) {
      assertMatchesSchema(taskSchema, actual.snapshot, `assistant-task/v1/${file} expected.snapshot`);
    }
    console.log(`PASS  assistant-task/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

// 8. secret v1 fixtures
{
  const secretSchema = schemas.get("secret.v1.schema.json");
  const dir = path.join(root, "fixtures/secret/v1");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    let prev = reduceSecretUpdates([]);
    for (let i = 0; i < f.updates.length; i += 1) {
      const next = reduceSecretUpdates(f.updates.slice(0, i + 1));
      if (JSON.stringify(next) !== JSON.stringify(prev)) {
        assertMatchesSchema(secretSchema, f.updates[i].payload, `secret/v1/${file} updates[${i}]`);
      }
      prev = next;
    }
    const actual = reduceSecretUpdates(f.updates);
    assert.deepEqual(actual, f.expected, `Fixture failed: secret/v1/${file}`);
    if (actual.snapshot) {
      assertMatchesSchema(secretSchema, actual.snapshot, `secret/v1/${file} expected.snapshot`);
    }
    console.log(`PASS  secret/v1/${file}: ${f.name}`);
    passed += 1;
  }

  // Validate plaintext field helper
  const multi = reduceSecretUpdates(
    JSON.parse(fs.readFileSync(path.join(dir, "multi-field-pending.json"), "utf8")).updates.slice(0, 1),
  ).snapshot;
  assert.ok(multi);
  assert.equal(validateSecretPlaintextValues(multi, { email: " a@b.com ", password: "pw" }).ok, true);
  assert.equal(validateSecretPlaintextValues(multi, { email: "a@b.com" }).ok, false);
  assert.equal(validateSecretPlaintextValues(multi, { email: "a@b.com", password: "pw", extra: "1" }).ok, false);
}

// 9. screen v1 fixtures + ephemeral event/input validation
{
  const screenSchema = schemas.get("screen.v1.schema.json");
  const dir = path.join(root, "fixtures/screen/v1");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    let prev = reduceScreenUpdates([]);
    for (let i = 0; i < f.updates.length; i += 1) {
      const next = reduceScreenUpdates(f.updates.slice(0, i + 1));
      if (JSON.stringify(next) !== JSON.stringify(prev)) {
        assertMatchesSchema(screenSchema, f.updates[i].payload, `screen/v1/${file} updates[${i}]`);
      }
      prev = next;
    }
    const actual = reduceScreenUpdates(f.updates);
    assert.deepEqual(actual, f.expected, `Fixture failed: screen/v1/${file}`);
    if (actual.snapshot) {
      assertMatchesSchema(screenSchema, actual.snapshot, `screen/v1/${file} expected.snapshot`);
    }
    console.log(`PASS  screen/v1/${file}: ${f.name}`);
    passed += 1;
  }

  assert.deepEqual(
    parseScreenRealtimeEvent({ t: "hello", v: 1, caps: ["webrtc", "jpeg"], maxW: 1280, maxH: 800 }),
    { t: "hello", v: 1, caps: ["webrtc", "jpeg"], maxW: 1280, maxH: 800 },
  );
  assert.deepEqual(
    parseScreenRealtimeEvent({
      t: "meta",
      gen: 2,
      w: 1280,
      h: 800,
      origin: "github.com",
      focus: { x: 0.2, y: 0.4, w: 0.3, h: 0.06 },
    }),
    {
      t: "meta",
      gen: 2,
      w: 1280,
      h: 800,
      origin: "github.com",
      focus: { x: 0.2, y: 0.4, w: 0.3, h: 0.06 },
    },
  );
  assert.equal(parseScreenRealtimeEvent({ t: "hello", v: 1, caps: [] }), null);
  assert.deepEqual(
    parseScreenInputEvent({ t: "click", x: 0.42, y: 0.61, button: "left", count: 1, gen: 2, id: 7 }),
    { t: "click", x: 0.42, y: 0.61, button: "left", count: 1, gen: 2, id: 7 },
  );
  assert.equal(parseScreenInputEvent({ t: "click", x: 1.2, y: 0.5, button: "left", count: 1 }), null);
  assert.deepEqual(
    parseScreenInputEvent({ t: "key", k: "Enter", mods: ["ctrl"], id: 8 }),
    { t: "key", k: "Enter", mods: ["ctrl"], phase: "press", id: 8 },
  );
  assert.equal(parseScreenInputEvent({ t: "text", s: "" }), null);
  assert.deepEqual(parseScreenInputEvent({ t: "resetInput" }), { t: "resetInput" });
}

// 10. form v1 fixtures
{
  const formSchema = schemas.get("form.v1.schema.json");
  const dir = path.join(root, "fixtures/form/v1");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    let prev = reduceFormUpdates([]);
    for (let i = 0; i < f.updates.length; i += 1) {
      const next = reduceFormUpdates(f.updates.slice(0, i + 1));
      if (JSON.stringify(next) !== JSON.stringify(prev)) {
        assertMatchesSchema(formSchema, f.updates[i].payload, `form/v1/${file} updates[${i}]`);
      }
      prev = next;
    }
    const actual = reduceFormUpdates(f.updates);
    assert.deepEqual(actual, f.expected, `Fixture failed: form/v1/${file}`);
    if (actual.snapshot) {
      assertMatchesSchema(formSchema, actual.snapshot, `form/v1/${file} expected.snapshot`);
    }
    console.log(`PASS  form/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

// 11. terminal v1 fixtures + realtime control event validation
{
  const terminalSchema = schemas.get("terminal.v1.schema.json");
  const dir = path.join(root, "fixtures/terminal/v1");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    let prev = reduceTerminalUpdates([]);
    for (let i = 0; i < f.updates.length; i += 1) {
      const next = reduceTerminalUpdates(f.updates.slice(0, i + 1));
      if (JSON.stringify(next) !== JSON.stringify(prev)) {
        assertMatchesSchema(terminalSchema, f.updates[i].payload, `terminal/v1/${file} updates[${i}]`);
      }
      prev = next;
    }
    const actual = reduceTerminalUpdates(f.updates);
    assert.deepEqual(actual, f.expected, `Fixture failed: terminal/v1/${file}`);
    if (actual.snapshot) {
      assertMatchesSchema(terminalSchema, actual.snapshot, `terminal/v1/${file} expected.snapshot`);
    }
    console.log(`PASS  terminal/v1/${file}: ${f.name}`);
    passed += 1;
  }

  assert.deepEqual(parseTerminalRealtimeEvent({ t: "hello" }), { t: "hello" });
  assert.deepEqual(parseTerminalRealtimeEvent({ t: "resize", cols: 120, rows: 34 }), { t: "resize", cols: 120, rows: 34 });
  assert.deepEqual(parseTerminalRealtimeEvent({ t: "reset", cols: 80, rows: 24 }), { t: "reset", cols: 80, rows: 24 });
  assert.deepEqual(parseTerminalRealtimeEvent({ t: "exit", code: 0 }), { t: "exit", code: 0 });
  assert.equal(parseTerminalRealtimeEvent({ t: "resize", cols: 1, rows: 24 }), null);
  assert.equal(parseTerminalRealtimeEvent({ t: "mode", mode: "admin" }), null);

  // Regression guards from review: prototype keys, large-number step tolerance, exitCode range
  const protoForm = parseFormSnapshot({
    v: 1,
    seq: 1,
    state: "open",
    title: "Edge",
    fields: [
      { id: "constructor", kind: "text", label: "Ctor" },
      { id: "__proto__", kind: "toggle", label: "Proto" },
      { id: "big", kind: "number", label: "Big", step: 0.1 },
    ],
  });
  assert.ok(protoForm);
  const protoVals = validateFormValues(
    protoForm.fields,
    JSON.parse('{"__proto__":true,"big":123456789.1}'),
  );
  assert.ok(protoVals);
  assert.equal(Object.prototype.hasOwnProperty.call(protoVals, "__proto__"), true);
  assert.equal(protoVals.big, 123456789.1);
  assert.throws(() =>
    buildTerminalClosedSnapshot(
      { v: 1, seq: 1, state: "waiting", mode: "view", allowControl: false, transport: "iroh" },
      "closed",
      999,
    ),
  );
}

console.log(`\nAll ${passed} primitive conformance fixtures passed (with JSON Schema validation).`);
