export const MAX_DOCUMENTS = 8;
export const MAX_ROUTINES = 12;
export const MAX_SETTINGS = 12;
export const MAX_COMMANDS = 20;
export const MAX_COMMAND_OPTIONS = 16;
export const MAX_DOC_CONTENT_CODE_POINTS = 4000;

const ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const BIDI_RE = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CTRL_SINGLE_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g;
const CTRL_MULTI_RE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u2028\u2029]/g;

function isPlainObject(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function isAbsent(v) {
  return v === undefined || v === null;
}

export function sanitizeText(value, { min = 1, max, multiline = false }) {
  if (typeof value !== "string") return null;
  let s = multiline ? value.replace(/\r\n?/g, "\n") : value;
  s = s.replace(multiline ? CTRL_MULTI_RE : CTRL_SINGLE_RE, "").replace(BIDI_RE, "");
  if (!multiline) s = s.trim();
  const len = Array.from(s).length;
  if (len < min || len > max) return null;
  return s;
}

export function parseBotConfigSnapshot(raw) {
  if (!isPlainObject(raw)) return null;
  if (raw.v !== 1) return null;
  if (!Number.isInteger(raw.seq) || raw.seq < 1) return null;
  if (raw.state !== "open" && raw.state !== "closed") return null;

  const title = sanitizeText(raw.title, { min: 1, max: 80 });
  if (title === null) return null;

  let notice = null;
  if (!isAbsent(raw.notice)) {
    notice = sanitizeText(raw.notice, { min: 1, max: 200 });
    if (notice === null) return null;
  }

  const documents = [];
  if (!isAbsent(raw.documents)) {
    if (!Array.isArray(raw.documents) || raw.documents.length > MAX_DOCUMENTS) return null;
    const seen = new Set();
    for (const d of raw.documents) {
      if (!isPlainObject(d)) return null;
      if (typeof d.id !== "string" || !ID_RE.test(d.id) || seen.has(d.id)) return null;
      seen.add(d.id);
      const name = sanitizeText(d.name, { min: 1, max: 60 });
      const rev = sanitizeText(d.rev, { min: 1, max: 32 });
      const content = sanitizeText(d.content, { min: 0, max: MAX_DOC_CONTENT_CODE_POINTS, multiline: true });
      if (name === null || rev === null || content === null) return null;
      let editable = false;
      if (!isAbsent(d.editable)) {
        if (typeof d.editable !== "boolean") return null;
        editable = d.editable;
      }
      documents.push({ id: d.id, name, rev, editable, content });
    }
  }

  const routines = [];
  if (!isAbsent(raw.routines)) {
    if (!Array.isArray(raw.routines) || raw.routines.length > MAX_ROUTINES) return null;
    const seen = new Set();
    for (const r of raw.routines) {
      if (!isPlainObject(r)) return null;
      if (typeof r.id !== "string" || !ID_RE.test(r.id) || seen.has(r.id)) return null;
      seen.add(r.id);
      const label = sanitizeText(r.label, { min: 1, max: 60 });
      if (label === null || typeof r.enabled !== "boolean") return null;
      let schedule = null;
      if (!isAbsent(r.schedule)) {
        schedule = sanitizeText(r.schedule, { min: 1, max: 60 });
        if (schedule === null) return null;
      }
      let canRunNow = false;
      if (!isAbsent(r.canRunNow)) {
        if (typeof r.canRunNow !== "boolean") return null;
        canRunNow = r.canRunNow;
      }
      const item = { id: r.id, label, enabled: r.enabled, canRunNow };
      if (schedule !== null) item.schedule = schedule;
      routines.push(item);
    }
  }

  const settings = [];
  if (!isAbsent(raw.settings)) {
    if (!Array.isArray(raw.settings) || raw.settings.length > MAX_SETTINGS) return null;
    const seen = new Set();
    for (const s of raw.settings) {
      if (!isPlainObject(s)) return null;
      if (typeof s.id !== "string" || !ID_RE.test(s.id) || seen.has(s.id)) return null;
      seen.add(s.id);
      const label = sanitizeText(s.label, { min: 1, max: 60 });
      if (label === null) return null;
      if (s.kind === "toggle") {
        if (typeof s.value !== "boolean" || !isAbsent(s.options)) return null;
        settings.push({ id: s.id, label, kind: "toggle", value: s.value });
      } else if (s.kind === "select") {
        if (!Array.isArray(s.options) || s.options.length < 2 || s.options.length > 8) return null;
        const opts = [];
        const optSet = new Set();
        for (const o of s.options) {
          const clean = sanitizeText(o, { min: 1, max: 40 });
          if (clean === null || optSet.has(clean)) return null;
          optSet.add(clean);
          opts.push(clean);
        }
        const val = sanitizeText(s.value, { min: 1, max: 40 });
        if (val === null || !optSet.has(val)) return null;
        settings.push({ id: s.id, label, kind: "select", value: val, options: opts });
      } else {
        return null;
      }
    }
  }

  const commands = [];
  if (!isAbsent(raw.commands)) {
    if (!Array.isArray(raw.commands) || raw.commands.length > MAX_COMMANDS) return null;
    const seen = new Set();
    for (const c of raw.commands) {
      if (!isPlainObject(c)) return null;
      if (typeof c.name !== "string" || !ID_RE.test(c.name)) return null;
      const lowerName = c.name.toLowerCase();
      if (seen.has(lowerName)) return null;
      seen.add(lowerName);

      const item = { name: c.name };
      if (!isAbsent(c.description)) {
        const desc = sanitizeText(c.description, { min: 0, max: 100 });
        if (desc === null) return null;
        if (desc.length > 0) item.description = desc;
      }
      if (!isAbsent(c.args)) {
        const args = sanitizeText(c.args, { min: 1, max: 60 });
        if (args === null) return null;
        item.args = args;
      }
      if (!isAbsent(c.options)) {
        if (!Array.isArray(c.options) || c.options.length > MAX_COMMAND_OPTIONS) return null;
        const opts = [];
        const optSet = new Set();
        for (const o of c.options) {
          const clean = sanitizeText(o, { min: 1, max: 40 });
          if (clean === null || optSet.has(clean.toLowerCase())) return null;
          optSet.add(clean.toLowerCase());
          opts.push(clean);
        }
        if (opts.length > 0) item.options = opts;
      }
      commands.push(item);
    }
  }

  const snap = {
    v: 1,
    seq: raw.seq,
    state: raw.state,
    title,
    documents,
    routines,
    settings,
  };
  if (commands.length > 0) snap.commands = commands;
  if (notice !== null) snap.notice = notice;
  return snap;
}

export function validateBotConfigAction(raw, snapshot) {
  if (!isPlainObject(raw) || !snapshot || snapshot.state !== "open") return null;
  if (raw.v !== 1 || raw.seq !== snapshot.seq) return null;
  const action = raw.action;
  if (action === "close") {
    return { action: "close", seq: snapshot.seq };
  }
  if (typeof raw.id !== "string" || !ID_RE.test(raw.id)) return null;

  if (action === "update_document") {
    const doc = snapshot.documents.find((d) => d.id === raw.id);
    if (!doc || !doc.editable) return null;
    const baseRev = sanitizeText(raw.baseRev, { min: 1, max: 32 });
    const content = sanitizeText(raw.content, { min: 0, max: MAX_DOC_CONTENT_CODE_POINTS, multiline: true });
    if (baseRev === null || content === null) return null;
    return { action: "update_document", seq: snapshot.seq, id: raw.id, baseRev, content };
  }
  if (action === "toggle_routine") {
    const routine = snapshot.routines.find((r) => r.id === raw.id);
    if (!routine || typeof raw.enabled !== "boolean") return null;
    return { action: "toggle_routine", seq: snapshot.seq, id: raw.id, enabled: raw.enabled };
  }
  if (action === "run_routine") {
    const routine = snapshot.routines.find((r) => r.id === raw.id);
    if (!routine || !routine.canRunNow) return null;
    return { action: "run_routine", seq: snapshot.seq, id: raw.id };
  }
  if (action === "set_setting") {
    const setting = snapshot.settings.find((s) => s.id === raw.id);
    if (!setting) return null;
    if (setting.kind === "toggle") {
      if (typeof raw.value !== "boolean") return null;
      return { action: "set_setting", seq: snapshot.seq, id: raw.id, value: raw.value };
    }
    if (setting.kind === "select") {
      if (typeof raw.value !== "string" || !setting.options.includes(raw.value)) return null;
      return { action: "set_setting", seq: snapshot.seq, id: raw.id, value: raw.value };
    }
  }
  return null;
}

export function reduceBotConfigUpdates(updates) {
  let snapshot = null;
  let pendingAction = null;
  if (!Array.isArray(updates)) return { snapshot, pendingAction };

  for (const update of updates) {
    const payload = update?.payload;
    if (!isPlainObject(payload)) continue;
    if (snapshot && snapshot.state === "closed") break;

    if (typeof payload.action === "string") {
      if (!snapshot || snapshot.state !== "open" || pendingAction !== null) continue;
      const valid = validateBotConfigAction(payload, snapshot);
      if (valid) pendingAction = valid;
      continue;
    }

    const candidate = parseBotConfigSnapshot(payload);
    if (!candidate) continue;
    if (snapshot && candidate.seq <= snapshot.seq) continue;
    snapshot = candidate;
    pendingAction = null;
  }

  return { snapshot, pendingAction };
}
