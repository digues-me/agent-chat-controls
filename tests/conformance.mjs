import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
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

// 1. Validate reference native.json manifest rules.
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
  assert.equal(manifest.schema, 1);
  assert.equal(manifest.type, expected.type);
  assert.equal(manifest.version, expected.version);
}

// 2. Validate JSON Schema files parse cleanly.
for (const file of fs.readdirSync(path.join(root, "schemas"))) {
  if (!file.endsWith(".json")) continue;
  JSON.parse(fs.readFileSync(path.join(root, "schemas", file), "utf8"));
}

// 3. Run all ask v1 conformance fixtures.
const fixturesDir = path.join(root, "fixtures/ask/v1");
const fixtureFiles = fs.readdirSync(fixturesDir).filter((f) => f.endsWith(".json")).sort();
assert.ok(fixtureFiles.length > 0, "no ask v1 fixtures found");

let passed = 0;
for (const file of fixtureFiles) {
  const fixture = JSON.parse(fs.readFileSync(path.join(fixturesDir, file), "utf8"));
  const actual = reduceAskUpdates(fixture.updates);
  assert.deepEqual(actual, fixture.expected, `Fixture failed: ${file} (${fixture.name})`);
  console.log(`PASS  ask/v1/${file}: ${fixture.name}`);
  passed += 1;
}

// 4. Auto-discover and run all presence v1 conformance fixtures.
{
  const presenceDir = path.join(root, "fixtures/presence/v1");
  const presenceFiles = fs.readdirSync(presenceDir).filter((f) => f.endsWith(".json")).sort();
  assert.ok(presenceFiles.length > 0, "no presence v1 fixtures found");
  for (const file of presenceFiles) {
    const f = JSON.parse(fs.readFileSync(path.join(presenceDir, file), "utf8"));
    if (Array.isArray(f.frames)) {
      const encoded = f.frames.map((fr) => encodeControlFrame(fr.sid, fr.n, fr.payload));
      assert.deepEqual(reducePresenceFrames(encoded, f.opts), f.expected, `Fixture failed: ${file}`);
    } else if (Array.isArray(f.cases)) {
      for (const c of f.cases) {
        assert.deepEqual(parsePresenceEvent(c.event, c.opts), c.expected, `Fixture case failed: ${file}`);
      }
    } else if (Array.isArray(f.invalidEvents)) {
      for (const ev of f.invalidEvents) {
        assert.equal(parsePresenceEvent(ev, f.opts), null, `Expected rejection in ${file}`);
      }
    } else if ("event" in f) {
      assert.deepEqual(parsePresenceEvent(f.event, f.opts), f.expected, `Fixture failed: ${file}`);
    } else {
      assert.fail(`Unknown presence fixture shape: ${file}`);
    }
    console.log(`PASS  presence/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

// 5. Auto-discover and run all bot-avatar v1 conformance fixtures.
{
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
      assert.deepEqual(validateBotAvatarArchive(f.manifest, f.entries), f.expected, `Fixture failed: ${file}`);
    } else {
      assert.fail(`Unknown bot-avatar fixture shape: ${file}`);
    }
    console.log(`PASS  bot-avatar/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

// 6. Auto-discover and run all bot-config v1 conformance fixtures.
{
  const configDir = path.join(root, "fixtures/bot-config/v1");
  const configFiles = fs.readdirSync(configDir).filter((f) => f.endsWith(".json")).sort();
  assert.ok(configFiles.length > 0, "no bot-config v1 fixtures found");
  for (const file of configFiles) {
    const f = JSON.parse(fs.readFileSync(path.join(configDir, file), "utf8"));
    const actual = reduceBotConfigUpdates(f.updates);
    assert.deepEqual(actual, f.expected, `Fixture failed: ${file} (${f.name})`);
    console.log(`PASS  bot-config/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

// 7. Auto-discover and run all assistant-task v1 conformance fixtures.
{
  const taskDir = path.join(root, "fixtures/assistant-task/v1");
  const taskFiles = fs.readdirSync(taskDir).filter((f) => f.endsWith(".json")).sort();
  assert.ok(taskFiles.length > 0, "no assistant-task v1 fixtures found");
  for (const file of taskFiles) {
    const f = JSON.parse(fs.readFileSync(path.join(taskDir, file), "utf8"));
    let actual = reduceAssistantTaskUpdates(f.updates);
    if (Array.isArray(f.ticks)) {
      for (const tick of f.ticks) {
        actual = applyAssistantTaskTick(actual, tick);
      }
    }
    assert.deepEqual(actual, f.expected, `Fixture failed: ${file} (${f.name})`);
    console.log(`PASS  assistant-task/v1/${file}: ${f.name}`);
    passed += 1;
  }
}

console.log(`\nAll ${passed} conformance fixtures passed.`);
