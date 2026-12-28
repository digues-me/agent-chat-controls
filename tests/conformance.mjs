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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// 1. Validate reference native.json manifest rules.
for (const expected of [
  { dir: "reference/ask/v1", type: "ask", version: 1 },
  { dir: "reference/presence/v1", type: "presence", version: 1 },
  { dir: "reference/bot-avatar/v1", type: "bot-avatar", version: 1 },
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

// 4. Run presence v1 conformance fixtures.
{
  const f1 = JSON.parse(fs.readFileSync(path.join(root, "fixtures/presence/v1/bot-thinking.json"), "utf8"));
  assert.deepEqual(parsePresenceEvent(f1.event, f1.opts), f1.expected);
  console.log(`PASS  presence/v1/bot-thinking.json: ${f1.name}`);
  passed += 1;

  const f2 = JSON.parse(fs.readFileSync(path.join(root, "fixtures/presence/v1/human-typing.json"), "utf8"));
  for (const c of f2.cases) {
    assert.deepEqual(parsePresenceEvent(c.event, c.opts), c.expected);
  }
  console.log(`PASS  presence/v1/human-typing.json: ${f2.name}`);
  passed += 1;

  const f3 = JSON.parse(fs.readFileSync(path.join(root, "fixtures/presence/v1/invalid-dropped.json"), "utf8"));
  for (const ev of f3.invalidEvents) {
    assert.equal(parsePresenceEvent(ev, f3.opts), null);
  }
  console.log(`PASS  presence/v1/invalid-dropped.json: ${f3.name}`);
  passed += 1;

  const f4 = JSON.parse(fs.readFileSync(path.join(root, "fixtures/presence/v1/binary-frame.json"), "utf8"));
  const encoded = f4.frames.map((fr) => encodeControlFrame(fr.sid, fr.n, fr.payload));
  assert.deepEqual(reducePresenceFrames(encoded, f4.opts), f4.expected);
  console.log(`PASS  presence/v1/binary-frame.json: ${f4.name}`);
  passed += 1;
}

// 5. Run bot-avatar v1 conformance fixtures.
{
  const f1 = JSON.parse(fs.readFileSync(path.join(root, "fixtures/bot-avatar/v1/valid-pack.json"), "utf8"));
  assert.deepEqual(validateBotAvatarArchive(f1.manifest, f1.entries), f1.expected);
  console.log(`PASS  bot-avatar/v1/valid-pack.json: ${f1.name}`);
  passed += 1;

  const f2 = JSON.parse(fs.readFileSync(path.join(root, "fixtures/bot-avatar/v1/invalid-limits.json"), "utf8"));
  for (const c of f2.invalidCases) {
    assert.equal(validateBotAvatarArchive(c.manifest, c.entries), null, `Expected rejection: ${c.reason}`);
  }
  console.log(`PASS  bot-avatar/v1/invalid-limits.json: ${f2.name}`);
  passed += 1;

  const f3 = JSON.parse(fs.readFileSync(path.join(root, "fixtures/bot-avatar/v1/rev-ordering.json"), "utf8"));
  const active = selectActiveBotAvatar(f3.candidates);
  assert.equal(active?.rev, f3.expectedRev);
  console.log(`PASS  bot-avatar/v1/rev-ordering.json: ${f3.name}`);
  passed += 1;
}

console.log(`\nAll ${passed} conformance fixtures passed.`);
