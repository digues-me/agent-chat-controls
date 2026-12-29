export const REALTIME_HEADER_BYTES = 21;
export const REALTIME_MAX_BYTES = 128_000;
export const FRAME_TYPE_CONTROL = 0x01;

export const HUMAN_KINDS = new Set([
  "typing",
  "recording_voice",
  "recording_video",
  "choosing_sticker",
  "choosing_gif",
  "uploading",
  "uploading_photo",
  "uploading_video",
  "uploading_file",
  "idle",
]);

export const BOT_ONLY_KINDS = new Set([
  "thinking",
  "searching",
  "working",
  "waiting_for_user",
  "speaking",
  "done",
  "error",
]);

export const ALL_KINDS = new Set([...HUMAN_KINDS, ...BOT_ONLY_KINDS]);

const BIDI_REGEX = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CTRL_REGEX = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g;

export function sanitizeSingleLine(value, minLen, maxLen) {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(CTRL_REGEX, "").replace(BIDI_REGEX, "").trim();
  const len = Array.from(cleaned).length;
  if (len < minLen || len > maxLen) return null;
  return cleaned;
}

export function encodeControlFrame(sidHex, seq, payloadObj) {
  if (typeof sidHex !== "string" || !/^[0-9a-f]{32}$/.test(sidHex)) {
    throw new Error("sid must be 32 lowercase hex characters");
  }
  if (!Number.isInteger(seq) || seq < 0 || seq > 0xffffffff) {
    throw new Error("seq must be a uint32");
  }
  const body = new TextEncoder().encode(JSON.stringify(payloadObj));
  if (REALTIME_HEADER_BYTES + body.length > REALTIME_MAX_BYTES) {
    throw new Error("realtime frame exceeds 128000 bytes");
  }
  const out = new Uint8Array(REALTIME_HEADER_BYTES + body.length);
  out[0] = FRAME_TYPE_CONTROL;
  for (let i = 0; i < 16; i += 1) {
    out[1 + i] = parseInt(sidHex.slice(i * 2, i * 2 + 2), 16);
  }
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint32(17, seq, false);
  out.set(body, REALTIME_HEADER_BYTES);
  return out;
}

export function decodeControlFrame(bytes) {
  if (!(bytes instanceof Uint8Array)) return null;
  if (bytes.byteLength < REALTIME_HEADER_BYTES || bytes.byteLength > REALTIME_MAX_BYTES) {
    return null;
  }
  if (bytes[0] !== FRAME_TYPE_CONTROL) return null;
  let sid = "";
  for (let i = 1; i < 17; i += 1) {
    sid += bytes[i].toString(16).padStart(2, "0");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = view.getUint32(17, false);
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      bytes.subarray(REALTIME_HEADER_BYTES),
    );
    const payload = JSON.parse(text);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    return { type: FRAME_TYPE_CONTROL, sid, n, payload };
  } catch {
    return null;
  }
}

export function parsePresenceEvent(raw, opts = {}) {
  const isBot = Boolean(opts.isBot);
  const isGroup = Boolean(opts.isGroup);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (raw.v !== 1 || raw.t !== "presence") return null;
  if (typeof raw.kind !== "string") return null;
  let resolvedKind = null;
  if (ALL_KINDS.has(raw.kind)) {
    resolvedKind = raw.kind;
  } else if (typeof raw.fallback === "string" && ALL_KINDS.has(raw.fallback)) {
    resolvedKind = raw.fallback;
  } else {
    return null;
  }
  if (!isBot && BOT_ONLY_KINDS.has(resolvedKind)) return null;

  let ttlMs = 6000;
  if (raw.ttlMs !== undefined && raw.ttlMs !== null) {
    if (!Number.isInteger(raw.ttlMs) || raw.ttlMs < 1000 || raw.ttlMs > 15000) {
      return null;
    }
    ttlMs = raw.ttlMs;
  }

  let label = null;
  if (isBot && raw.label !== undefined && raw.label !== null) {
    const cleanLabel = sanitizeSingleLine(raw.label, 1, 60);
    if (cleanLabel === null) return null;
    label = cleanLabel;
  }

  let actor = null;
  if (isGroup && raw.actor !== undefined && raw.actor !== null) {
    const cleanActor = sanitizeSingleLine(raw.actor, 1, 64);
    if (cleanActor === null) return null;
    actor = cleanActor;
  }

  const result = { v: 1, t: "presence", kind: resolvedKind, ttlMs };
  if (actor !== null) result.actor = actor;
  if (label !== null) result.label = label;
  return result;
}

export function reducePresenceFrames(frames, opts = {}) {
  const lastSeqBySid = new Map();
  let current = null;
  for (const frameBytes of frames) {
    const decoded = decodeControlFrame(frameBytes);
    if (!decoded) continue;
    const prev = lastSeqBySid.get(decoded.sid);
    if (prev !== undefined && decoded.n <= prev) continue;
    const event = parsePresenceEvent(decoded.payload, opts);
    if (!event) continue;
    lastSeqBySid.set(decoded.sid, decoded.n);
    current = event;
  }
  return current;
}
