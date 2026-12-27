import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { reduceAskUpdates } from "../reference/ask/v1/reduce.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// 1. Validate reference native.json manifest rules.
const manifestPath = path.join(root, "reference/ask/v1/native.json");
const manifestRaw = fs.readFileSync(manifestPath);
assert.ok(manifestRaw.byteLength <= 1024, "native.json exceeds 1024 bytes");
const manifest = JSON.parse(manifestRaw.toString("utf8"));
assert.equal(manifest.schema, 1);
assert.equal(manifest.profile, "ask");
assert.equal(manifest.version, 1);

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
  console.log(`PASS  ${file} — ${fixture.name}`);
  passed += 1;
}

console.log(`\nAll ${passed} ask v1 conformance fixtures passed.`);
