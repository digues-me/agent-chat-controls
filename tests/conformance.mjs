import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateSchema } from "./json-schema.mjs";
import { reduceAskUpdates } from "../reference/ask/v1/reduce.js";
import {
  encodeControlFrame,
  parsePresenceEvent,
  reducePresenceFrames,
} from "../reference/presence/v1/parse.js";
import {
  selectActiveBotAvatar,
  validateBotAvatarArchive,
} from "../reference/bot-avatar/v1/parse.js";
import { reduceBotConfigUpdates } from "../reference/bot-config/v1/reduce.js";
import {
  applyAssistantTaskTick,
  reduceAssistantTaskUpdates,
} from "../reference/assistant-task/v1/reduce.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadSchema(name) {
  return JSON.parse(fs.readFileSync(path.join(root, "schemas", name), "utf8"));
}

function assertMatchesSchema(schema, value, label) {
  const errors = validateSchema(schema, value);
  assert.deepEqual(errors, [], `Schema validation failed for ${label}:\n  ${errors.join("\n  ")}`);
}

// 1. Validate all JSON Schema files parse cleanly.
const schemas = new Map();
for (const file of fs.readdirSync(path.join(root, "schemas"))) {
  if (!file.endsWith(".json")) continue;
  schemas.set(file, loadSchema(file));
}

// 2. Validate reference native.json manifests against native-manifest.v1.schema.json.
const manifestSchema = schemas.get("native-manifest.v1.schema.json");
for (const expected of [
  { dir: "reference/ask/v1", type: "ask", version: 1 },
  { dir: "reference/presence/v1", type: "presence", version: 1 },
  { dir: "reference/bot-avatar/v1", type: "bot-avatar", version: 1 },
  { dir: "reference/bot-config/v1", type: "bot-config", version: 1 },
  { dir: "reference/assistant-task/v1", type: "assistant-task", version: 1 },
]) {
  const manifestPath = path.join(root, expected.dir, "native.json");
  const manifestRaw = fs.readFileSync(manifestPath);
  assert.ok(manifestRaw.byteLength <= 1024, `${expected.dir}/native.json exceeds 1024 bytes`);
  const manifest = JSON.parse(manifestRaw.toString("utf8"));
  assertMatchesSchema(manifestSchema, manifest, `${expected.dir}/native.json`);
  assert.equal(manifest.schema, 1);
  assert.equal(manifest.type, expected.type);
  assert.equal(manifest.version, expected.version);
}

// 2b. Unconditionally lock tracked canonical presence-v1.presence.xdc bytes so Iroh gossip topics never rotate silently.
const PRESENCE_V1_SHA256 = "3e0f944be4e96f53f20a92141e36a96fc5ce23fa727b04594e29d19315bf7f57";
const presencePackPath = path.join(root, "packs/presence-v1.presence.xdc");
assert.ok(fs.existsSync(presencePackPath), "Missing tracked canonical packs/presence-v1.presence.xdc");
const actualPresenceSha = crypto.createHash("sha256").update(fs.readFileSync(presencePackPath)).digest("hex");
assert.equal(
  actualPresenceSha,
  PRESENCE_V1_SHA256,
  "packs/presence-v1.presence.xdc bytes changed! Never rebuild presence-v1 anchor silently (rotates Iroh topics).",
);
console.log(`PASS  packs/presence-v1.presence.xdc SHA-256 lock (${actualPresenceSha.slice(0, 12)}…)`);

// 2c. Guard validator itself: unsupported keywords must throw, and schema-invalid probes must fail.
assert.throws(
  () => validateSchema({ type: "number", exclusiveMinimum: 0 }, 1),
  /Unsupported JSON Schema keyword "exclusiveMinimum"/,
);
assert.ok(validateSchema(manifestSchema, { schema: 2, type: "ask", version: 1 }).length > 0);
assert.ok(validateSchema(schemas.get("ask.v1.schema.json"), { v: 1, seq: 1, state: "open" }).length > 0);
assert.ok(validateSchema(schemas.get("presence.v1.schema.json"), { v: 1, t: "presence", kind: "typing", fallback: 123 }).length > 0);
assert.ok(validateSchema(schemas.get("bot-config.v1.schema.json"), { v: 1, seq: 2, state: "open", title: "X", commands: [{ name: "/bad-slash" }] }).length > 0);
assert.ok(validateSchema(schemas.get("assistant-task.v1.schema.json"), { v: 1, seq: 1, state: "running", title: "X", unknownExtra: true }).length > 0);
console.log("PASS  JSON Schema validator negative & unsupported-keyword guards");

// 3. Run all ask v1 conformance fixtures + JSON Schema validation.
const askSchema = schemas.get("ask.v1.schema.json");
const fixturesDir = path.join(root, "fixtures/ask/v1");
const fixtureFiles = fs.readdirSync(fixturesDir).filter((f) => f.endsWith(".json")).sort();
assert.ok(fixtureFiles.length > 0, "no ask v1 fixtures found");

let passed = 0;
for (const file of fixtureFiles) {
  const fixture = JSON.parse(fs.readFileSync(path.join(fixturesDir, file), "utf8"));
  let prev = reduceAskUpdates([]);
  for (let i = 0; i < fixture.updates.length; i += 1) {
    const next = reduceAskUpdates(fixture.updates.slice(0, i + 1));
    if (JSON.stringify(next) !== JSON.stringify(prev)) {
      assertMatchesSchema(askSchema, fixture.updates[i].payload, `ask/v1/${file} updates[${i}]`);
    }
    prev = next;
  }
  const actual = reduceAskUpdates(fixture.updates);
  assert.deepEqual(actual, fixture.expected, `Fixture failed: ${file} (${fixture.name})`);
  if (actual.snapshot) {
    assertMatchesSchema(askSchema, actual.snapshot, `ask/v1/${file} expected.snapshot`);
  }
  console.log(`PASS  ask/v1/${file}: ${fixture.name}`);
  passed += 1;
}

// 4. Auto-discover and run all presence v1 conformance fixtures + JSON Schema validation.
{
  const presenceSchema = schemas.get("presence.v1.schema.json");
  const presenceDir = path.join(root, "fixtures/presence/v1");
  const presenceFiles = fs.readdirSync(presenceDir).filter((f) => f.endsWith(".json")).sort();
  assert.ok(presenceFiles.length > 0, "no presence v1 fixtures found");
  for (const file of presenceFiles) {
    const f = JSON.parse(fs.readFileSync(path.join(presenceDir, file), "utf8"));
    const isInvalid = file.includes("invalid");
    if (Array.isArray(f.frames)) {
      if (!isInvalid) {
        for (let i = 0; i < f.frames.length; i += 1) {
          assertMatchesSchema(presenceSchema, f.frames[i].payload, `presence/v1/${file} frames[${i}]`);
        }
      }
      const encoded = f.frames.map((fr) => encodeControlFrame(fr.sid, fr.n, fr.payload));
      assert.deepEqual(reducePresenceFrames(encoded, f.opts), f.expected, `Fixture failed: ${file}`);
    } else if (Array.isArray(f.cases)) {
      for (let i = 0; i < f.cases.length; i += 1) {
        const c = f.cases[i];
        const parsed = parsePresenceEvent(c.event, c.opts);
        assert.deepEqual(parsed, c.expected, `Fixture case failed: ${file}`);
        if (parsed !== null) {
          assertMatchesSchema(presenceSchema, parsed, `presence/v1/${file} cases[${i}].expected`);
        }
      }
    } else if (Array.isArray(f.invalidEvents)) {
      for (const ev of f.invalidEvents) {
        assert.equal(parsePresenceEvent(ev, f.opts), null, `Expected rejection in ${file}`);
      }
    } else if ("event" in f) {
      if (!isInvalid) {
        assertMatchesSchema(presenceSchema, f.event, `presence/v1/${file}`);
      }
      assert.deepEqual(parsePresenceEvent(f.event, f.opts), f.expected, `Fixture failed: ${file}`);
    } else {
      assert.fail(`Unknown presence fixture shape: ${file}`);
    }
    console.log(`PASS  presence/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

// 5. Auto-discover and run all bot-avatar v1 conformance fixtures + JSON Schema validation.
{
  const avatarSchema = schemas.get("bot-avatar.v1.schema.json");
  const avatarDir = path.join(root, "fixtures/bot-avatar/v1");
  const avatarFiles = fs.readdirSync(avatarDir).filter((f) => f.endsWith(".json")).sort();
  assert.ok(avatarFiles.length > 0, "no bot-avatar v1 fixtures found");
  for (const file of avatarFiles) {
    const f = JSON.parse(fs.readFileSync(path.join(avatarDir, file), "utf8"));
    if (Array.isArray(f.invalidCases)) {
      for (const c of f.invalidCases) {
        assert.equal(validateBotAvatarArchive(c.manifest, c.entries), null, `Expected rejection in ${file}: ${c.reason}`);
      }
    } else if (Array.isArray(f.candidates)) {
      const active = selectActiveBotAvatar(f.candidates);
      assert.equal(active?.rev, f.expectedRev, `Fixture failed: ${file}`);
    } else if ("manifest" in f && "entries" in f) {
      assertMatchesSchema(avatarSchema, f.manifest, `bot-avatar/v1/${file}`);
      assert.deepEqual(validateBotAvatarArchive(f.manifest, f.entries), f.expected, `Fixture failed: ${file}`);
    } else {
      assert.fail(`Unknown bot-avatar fixture shape: ${file}`);
    }
    console.log(`PASS  bot-avatar/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

// 6. Auto-discover and run all bot-config v1 conformance fixtures + JSON Schema validation.
{
  const configSchema = schemas.get("bot-config.v1.schema.json");
  const configDir = path.join(root, "fixtures/bot-config/v1");
  const configFiles = fs.readdirSync(configDir).filter((f) => f.endsWith(".json")).sort();
  assert.ok(configFiles.length > 0, "no bot-config v1 fixtures found");
  for (const file of configFiles) {
    const f = JSON.parse(fs.readFileSync(path.join(configDir, file), "utf8"));
    let prev = reduceBotConfigUpdates([]);
    for (let i = 0; i < f.updates.length; i += 1) {
      const next = reduceBotConfigUpdates(f.updates.slice(0, i + 1));
      if (JSON.stringify(next) !== JSON.stringify(prev)) {
        assertMatchesSchema(configSchema, f.updates[i].payload, `bot-config/v1/${file} updates[${i}]`);
      }
      prev = next;
    }
    const actual = reduceBotConfigUpdates(f.updates);
    assert.deepEqual(actual, f.expected, `Fixture failed: ${file} (${f.name})`);
    if (actual.snapshot) {
      assertMatchesSchema(configSchema, actual.snapshot, `bot-config/v1/${file} expected.snapshot`);
    }
    console.log(`PASS  bot-config/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

// 7. Auto-discover and run all assistant-task v1 conformance fixtures + JSON Schema validation.
{
  const taskSchema = schemas.get("assistant-task.v1.schema.json");
  const taskDir = path.join(root, "fixtures/assistant-task/v1");
  const taskFiles = fs.readdirSync(taskDir).filter((f) => f.endsWith(".json")).sort();
  assert.ok(taskFiles.length > 0, "no assistant-task v1 fixtures found");
  for (const file of taskFiles) {
    const f = JSON.parse(fs.readFileSync(path.join(taskDir, file), "utf8"));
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
    assert.deepEqual(actual, f.expected, `Fixture failed: ${file} (${f.name})`);
    if (actual.snapshot) {
      assertMatchesSchema(taskSchema, actual.snapshot, `assistant-task/v1/${file} expected.snapshot`);
    }
    console.log(`PASS  assistant-task/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

console.log(`\nAll ${passed} conformance fixtures passed (with JSON Schema validation).`);
