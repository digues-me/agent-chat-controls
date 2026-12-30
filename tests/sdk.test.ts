import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  applyAssistantTaskTick,
  buildAssistantTaskSnapshot,
  parseBotConfigSnapshot,
  parsePresenceEvent,
  reduceAskUpdates,
  reduceAssistantTaskUpdates,
  reduceBotConfigUpdates,
  selectActiveBotAvatar,
  utf8ByteLength,
} from "../dist-ts/primitives/index.js";
import {
  buildAssistantTaskEnvelope,
  buildBotConfigEnvelope,
  buildOpenQuestionSnapshot,
  buildStatusUpdateEnvelope,
  encodeControlFrame,
  fitBotConfigSnapshot,
  getAskXdcBuffer,
  getAssistantTaskXdcBuffer,
  getBotConfigXdcBuffer,
  getPresenceXdcBuffer,
  reducePresenceFrames,
} from "../dist-ts/webxdc/index.js";
// @ts-expect-error reference JS module has no .d.ts
import { reduceAssistantTaskUpdates as refReduceAssistantTaskUpdates } from "../reference/assistant-task/v1/reduce.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function sha256Hex(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function listTsFilesRecursive(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listTsFilesRecursive(full));
    else if (entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

test("architecture boundary: src/primitives/ has zero Node, dynamic import, or webxdc references", () => {
  const files = listTsFilesRecursive(path.join(root, "src/primitives"));
  assert.ok(files.length >= 6);
  for (const full of files) {
    const file = path.relative(root, full);
    const content = fs.readFileSync(full, "utf8");
    assert.doesNotMatch(content, /["']node:/, `${file} must not import node:*`);
    assert.doesNotMatch(content, /["']\.\.\/webxdc/, `${file} must not import ../webxdc`);
    assert.doesNotMatch(content, /\brequire\s*\(/, `${file} must not call require()`);
    assert.doesNotMatch(content, /\bimport\s*\(/, `${file} must not use dynamic import()`);
    assert.doesNotMatch(content, /\bBuffer\./, `${file} must not reference Node Buffer`);
    assert.doesNotMatch(content, /\bprocess\./, `${file} must not reference Node process`);
  }
});

test("packs: all 4 canonical .xdc buffers match pinned SHA-256 hashes", () => {
  assert.equal(
    sha256Hex(getPresenceXdcBuffer()),
    "3e0f944be4e96f53f20a92141e36a96fc5ce23fa727b04594e29d19315bf7f57",
  );
  assert.equal(
    sha256Hex(getBotConfigXdcBuffer()),
    "2ad359e6dc5c881282574a67ca30ae5554608281a6a50d0c8ec4941a16c72bee",
  );
  assert.equal(
    sha256Hex(getAssistantTaskXdcBuffer()),
    "7a0811a82c20adce37a3612ef4ff75a16d37cd6908be9968b281e3f4c75ad9ff",
  );
  assert.equal(
    sha256Hex(getAskXdcBuffer()),
    "9ec4299f02c3f04c0986a7ad3d59536511ff749dbaf79017e0fafaef9e382ada",
  );
});

test("SDK primitives pass all conformance fixtures (ask, presence, bot-avatar, bot-config, assistant-task)", () => {
  const askDir = path.join(root, "fixtures/primitives/ask/v1");
  for (const file of fs.readdirSync(askDir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(askDir, file), "utf8"));
    assert.deepEqual(reduceAskUpdates(f.updates), f.expected, `SDK ask failed: ${file}`);
  }

  const presDir = path.join(root, "fixtures/primitives/presence/v1");
  for (const file of fs.readdirSync(presDir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(presDir, file), "utf8"));
    if (Array.isArray(f.cases)) {
      for (const c of f.cases) {
        assert.deepEqual(parsePresenceEvent(c.event, c.opts), c.expected, `SDK presence case failed: ${file}`);
      }
    } else if (Array.isArray(f.invalidEvents)) {
      for (const ev of f.invalidEvents) {
        assert.equal(parsePresenceEvent(ev, f.opts), null, `SDK presence invalid failed: ${file}`);
      }
    } else if ("event" in f) {
      assert.deepEqual(parsePresenceEvent(f.event, f.opts), f.expected, `SDK presence failed: ${file}`);
    }
  }

  const frameFixture = JSON.parse(
    fs.readFileSync(path.join(root, "fixtures/bindings/webxdc/presence-binary-frame.json"), "utf8"),
  );
  const encoded = frameFixture.frames.map((fr: { sid: string; n: number; payload: unknown }) =>
    encodeControlFrame(fr.sid, fr.n, fr.payload),
  );
  assert.deepEqual(reducePresenceFrames(encoded, frameFixture.opts), frameFixture.expected);

  const revFixture = JSON.parse(
    fs.readFileSync(path.join(root, "fixtures/primitives/bot-avatar/v1/rev-ordering.json"), "utf8"),
  );
  const candidates = revFixture.candidates.map(
    (c: { manifest: { rev: number; states: Record<string, { file: string }> }; entries: Record<string, number> }) => ({
      rev: c.manifest.rev,
      valid: Object.values(c.manifest.states).every((s) => s.file in c.entries),
    }),
  );
  assert.equal(selectActiveBotAvatar(candidates)?.rev, revFixture.expectedRev);

  const cfgDir = path.join(root, "fixtures/primitives/bot-config/v1");
  for (const file of fs.readdirSync(cfgDir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(cfgDir, file), "utf8"));
    assert.deepEqual(reduceBotConfigUpdates(f.updates), f.expected, `SDK bot-config failed: ${file}`);
  }

  const taskDir = path.join(root, "fixtures/primitives/assistant-task/v1");
  for (const file of fs.readdirSync(taskDir).filter((f) => f.endsWith(".json")).sort()) {
    const f = JSON.parse(fs.readFileSync(path.join(taskDir, file), "utf8"));
    let actual = reduceAssistantTaskUpdates(f.updates);
    if (Array.isArray(f.ticks)) {
      for (const tick of f.ticks) {
        actual = applyAssistantTaskTick(actual, tick);
      }
    }
    assert.deepEqual(actual, f.expected, `SDK assistant-task failed: ${file}`);
  }
});

test("assistant-task SDK matches reference reduce.js on whitespace & control-character fuzz", () => {
  const samples = [
    { title: "Fix\tthe   bug", statusLine: "Compiling\nmodules", phrases: ["a\r\nb", "line\n\n\nend"] },
    { title: "  Run\u0007check ", statusLine: "Step\t\t2", resultSummary: "ok\u2028done\r\nnext" },
  ];
  for (const sample of samples) {
    const updates = [{ payload: { v: 1, seq: 1, state: "running", ...sample } }];
    assert.deepEqual(reduceAssistantTaskUpdates(updates), refReduceAssistantTaskUpdates(updates));
  }
});

test("bot-config preserves select optionLabels and respects non-silent opening budget", () => {
  const parsed = parseBotConfigSnapshot({
    v: 1,
    seq: 1,
    state: "open",
    title: "Minai settings",
    settings: [
      {
        id: "model",
        label: "Model",
        kind: "select",
        value: "fast",
        options: ["fast", "deep"],
        optionLabels: { fast: "Fast (Hydrogen)", deep: "Deep (Opus)" },
      },
    ],
  });
  assert.ok(parsed);
  assert.deepEqual(parsed.settings[0]?.optionLabels, {
    fast: "Fast (Hydrogen)",
    deep: "Deep (Opus)",
  });

  const fitted = fitBotConfigSnapshot(
    {
      v: 1,
      seq: 1,
      state: "open",
      title: "Settings",
      documents: [
        { id: "d1", name: "SOUL.md", rev: "r1", editable: true, content: "a".repeat(3800) },
        { id: "d2", name: "MEMORY.md", rev: "r1", editable: true, content: "b".repeat(3800) },
        { id: "d3", name: "STYLE.md", rev: "r1", editable: true, content: "c".repeat(3800) },
      ],
      routines: [],
      settings: [],
    },
    { isOpening: true, silent: false },
  );
  assert.equal(fitted.ok, true);
  if (fitted.ok) {
    const env = buildBotConfigEnvelope(fitted.snapshot, { isOpening: true, silent: false });
    assert.ok(utf8ByteLength(env) <= 8192);
  }
});

test("SDK webxdc envelopes enforce 8,192 UTF-8 byte cap across ask (incl. free-text-only) and assistant-task", () => {
  const q = buildOpenQuestionSnapshot({
    title: "Check",
    prompt: "Continue?",
    details: "x".repeat(3900),
    options: [{ id: "yes", label: "Yes", style: "primary" }],
    allowFreeText: true,
  });
  assert.equal(q.ok, true);
  if (q.ok) {
    assert.ok(utf8ByteLength(buildStatusUpdateEnvelope(q.snapshot, { isOpening: true })) <= 8192);
  }

  const heavyTask = buildAssistantTaskSnapshot(1, {
    title: "🚀".repeat(80),
    statusLine: "🚀".repeat(160),
    phrases: Array.from({ length: 8 }, (_, i) => `${i}${"🔥".repeat(159)}`),
    steps: Array.from({ length: 12 }, (_, i) => ({
      id: `s${i}`,
      label: "✨".repeat(80),
      state: "running" as const,
    })),
    resultSummary: "🎉".repeat(500),
    canStop: true,
  });
  assert.equal(heavyTask.ok, true);
  if (heavyTask.ok) {
    const env = buildAssistantTaskEnvelope(heavyTask.snapshot, { notify: true });
    assert.ok(utf8ByteLength(env) <= 8192);
  }
});
