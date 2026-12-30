import { sanitizeText } from "./ask.ts";
import { codePointLength } from "./text.ts";

const ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const BASE64URL_PK_RE = /^[A-Za-z0-9_-]{43}$/;
const BASE64URL_SEALED_RE = /^[A-Za-z0-9_-]{68,5600}$/;
const VALID_STATES = new Set(["open", "received", "cancelled", "expired"]);
const TERMINAL_STATES = new Set(["received", "cancelled", "expired"]);
const VALID_FIELD_KINDS = new Set(["secret", "text"]);
const VALID_RETENTIONS = new Set(["ephemeral", "task", "vault"]);
const VALID_AUTOCOMPLETES = new Set(["off", "username", "password", "one-time-code"]);

export const MAX_SECRET_FIELDS = 8;
export const MAX_SECRET_PLAINTEXT_BYTES = 4096;
export const SECRET_SEAL_INFO = "agent-chat-controls:secret:v1";

export type SecretState = "open" | "received" | "cancelled" | "expired";
export type SecretFieldKind = "secret" | "text";
export type SecretRetention = "ephemeral" | "task" | "vault";
export type SecretAutocomplete = "off" | "username" | "password" | "one-time-code";

export type SecretField = {
  id: string;
  label: string;
  kind: SecretFieldKind;
  placeholder?: string;
  optional: boolean;
  autocomplete: SecretAutocomplete;
};

export type SecretSnapshot = {
  v: 1;
  seq: number;
  state: SecretState;
  title?: string;
  prompt: string;
  url?: string;
  retention: SecretRetention;
  allowedHosts?: string[];
  error?: string;
  handoff_pk: string;
  fields: SecretField[];
  expiresAt: number;
};

export type SecretAction =
  | { action: "submit"; sealed: string }
  | { action: "dismiss" };

export interface SecretReducedState {
  snapshot: SecretSnapshot | null;
  pendingAction: SecretAction | null;
}

export interface SecretFieldInput {
  id: string;
  label: string;
  kind?: SecretFieldKind;
  placeholder?: string;
  optional?: boolean;
  autocomplete?: SecretAutocomplete;
}

export interface SecretCardInput {
  title?: string;
  prompt: string;
  url?: string;
  retention?: SecretRetention;
  allowedHosts?: string[];
  handoff_pk: string;
  fields: SecretFieldInput[];
  expiresAt: number;
}

export type SecretTerminalState = "received" | "cancelled" | "expired";

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isAbsent(v: unknown): v is undefined | null {
  return v === undefined || v === null;
}

export function sanitizeSecretUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = sanitizeText(value, { maxCodePoints: 512 });
  if (cleaned === null) return null;
  const lower = cleaned.toLowerCase();
  if (!lower.startsWith("https://") && !lower.startsWith("http://")) return null;
  const schemeEnd = cleaned.indexOf("://");
  const rest = cleaned.slice(schemeEnd + 3);
  const hostEnd = rest.search(/[/?#]/);
  const authority = hostEnd === -1 ? rest : rest.slice(0, hostEnd);
  if (authority.length === 0 || /\s/.test(cleaned)) return null;
  return cleaned;
}

function parseFields(rawFields: unknown): SecretField[] | null {
  if (!Array.isArray(rawFields) || rawFields.length < 1 || rawFields.length > MAX_SECRET_FIELDS) {
    return null;
  }
  const seen = new Set<string>();
  const out: SecretField[] = [];
  for (const raw of rawFields) {
    if (!isPlainObject(raw)) return null;
    if (typeof raw.id !== "string" || !ID_RE.test(raw.id) || seen.has(raw.id)) return null;
    const label = sanitizeText(raw.label, { maxCodePoints: 60 });
    if (label === null) return null;
    if (typeof raw.kind !== "string" || !VALID_FIELD_KINDS.has(raw.kind)) return null;
    let placeholder: string | undefined;
    if (!isAbsent(raw.placeholder)) {
      const p = sanitizeText(raw.placeholder, { maxCodePoints: 60 });
      if (p === null) return null;
      placeholder = p;
    }
    let optional = false;
    if (!isAbsent(raw.optional)) {
      if (typeof raw.optional !== "boolean") return null;
      optional = raw.optional;
    }
    let autocomplete: SecretAutocomplete = "off";
    if (!isAbsent(raw.autocomplete)) {
      if (typeof raw.autocomplete !== "string" || !VALID_AUTOCOMPLETES.has(raw.autocomplete)) {
        return null;
      }
      autocomplete = raw.autocomplete as SecretAutocomplete;
    }
    seen.add(raw.id);
    const field: SecretField = {
      id: raw.id,
      label,
      kind: raw.kind as SecretFieldKind,
      optional,
      autocomplete,
    };
    if (placeholder !== undefined) field.placeholder = placeholder;
    out.push(field);
  }
  return out;
}

export function parseSecretSnapshot(payload: unknown): SecretSnapshot | null {
  if (!isPlainObject(payload) || payload.v !== 1) return null;
  if ("action" in payload && !isAbsent(payload.action)) return null;
  if (typeof payload.seq !== "number" || !Number.isInteger(payload.seq) || payload.seq < 1) {
    return null;
  }
  if (typeof payload.state !== "string" || !VALID_STATES.has(payload.state)) return null;

  let title: string | undefined;
  if (!isAbsent(payload.title)) {
    const t = sanitizeText(payload.title, { maxCodePoints: 80 });
    if (t === null) return null;
    title = t;
  }

  const prompt = sanitizeText(payload.prompt, { maxCodePoints: 500, multiline: true });
  if (prompt === null) return null;

  let url: string | undefined;
  if (!isAbsent(payload.url)) {
    const u = sanitizeSecretUrl(payload.url);
    if (u === null) return null;
    url = u;
  }

  let retention: SecretRetention = "ephemeral";
  if (!isAbsent(payload.retention)) {
    if (typeof payload.retention !== "string" || !VALID_RETENTIONS.has(payload.retention)) {
      return null;
    }
    retention = payload.retention as SecretRetention;
  }

  let allowedHosts: string[] | undefined;
  if (!isAbsent(payload.allowedHosts)) {
    if (!Array.isArray(payload.allowedHosts) || payload.allowedHosts.length < 1 || payload.allowedHosts.length > 8) {
      return null;
    }
    const hosts: string[] = [];
    const seenHosts = new Set<string>();
    for (const h of payload.allowedHosts) {
      const cleaned = sanitizeText(h, { maxCodePoints: 120 });
      if (cleaned === null || /\s/.test(cleaned)) return null;
      const lower = cleaned.toLowerCase();
      if (!seenHosts.has(lower)) {
        seenHosts.add(lower);
        hosts.push(lower);
      }
    }
    allowedHosts = hosts;
  }

  let error: string | undefined;
  if (!isAbsent(payload.error)) {
    if (payload.state !== "open") return null;
    const e = sanitizeText(payload.error, { maxCodePoints: 200 });
    if (e === null) return null;
    error = e;
  }

  if (typeof payload.handoff_pk !== "string" || !BASE64URL_PK_RE.test(payload.handoff_pk)) {
    return null;
  }

  const fields = parseFields(payload.fields);
  if (fields === null) return null;

  if (
    typeof payload.expiresAt !== "number" ||
    !Number.isInteger(payload.expiresAt) ||
    payload.expiresAt < 1
  ) {
    return null;
  }

  const snapshot: SecretSnapshot = {
    v: 1,
    seq: payload.seq,
    state: payload.state as SecretState,
    prompt,
    retention,
    handoff_pk: payload.handoff_pk,
    fields,
    expiresAt: payload.expiresAt,
  };
  if (title !== undefined) snapshot.title = title;
  if (url !== undefined) snapshot.url = url;
  if (allowedHosts !== undefined) snapshot.allowedHosts = allowedHosts;
  if (error !== undefined) snapshot.error = error;
  return snapshot;
}

export function parseSecretAction(payload: unknown): SecretAction | null {
  if (!isPlainObject(payload) || payload.v !== 1) return null;
  if ("seq" in payload && !isAbsent(payload.seq)) return null;
  if (payload.action === "dismiss") {
    if (!isAbsent(payload.sealed)) return null;
    return { action: "dismiss" };
  }
  if (payload.action === "submit") {
    if (typeof payload.sealed !== "string" || !BASE64URL_SEALED_RE.test(payload.sealed)) {
      return null;
    }
    return { action: "submit", sealed: payload.sealed };
  }
  return null;
}

export function reduceSecretUpdates(
  updates: ReadonlyArray<{ payload?: unknown }>,
): SecretReducedState {
  let snapshot: SecretSnapshot | null = null;
  let pendingAction: SecretAction | null = null;

  for (const update of updates) {
    if (!update || !isPlainObject(update.payload) || update.payload.v !== 1) continue;
    if (snapshot !== null && TERMINAL_STATES.has(snapshot.state)) continue;

    const payload = update.payload;
    if ("seq" in payload && !isAbsent(payload.seq)) {
      const next = parseSecretSnapshot(payload);
      if (next === null) continue;
      if (snapshot !== null && next.seq <= snapshot.seq) continue;
      snapshot = next;
      pendingAction = null;
      continue;
    }

    if ("action" in payload && !isAbsent(payload.action)) {
      if (snapshot === null || snapshot.state !== "open" || pendingAction !== null) continue;
      const action = parseSecretAction(payload);
      if (action === null) continue;
      pendingAction = action;
    }
  }

  return { snapshot, pendingAction };
}

export function buildOpenSecretSnapshot(
  input: SecretCardInput,
): { ok: true; snapshot: SecretSnapshot } | { ok: false; error: string } {
  const fields = input.fields.map((f) => ({
    id: f.id,
    label: f.label,
    kind: f.kind ?? "secret",
    placeholder: f.placeholder,
    optional: f.optional ?? false,
    autocomplete: f.autocomplete ?? "off",
  }));
  const raw: Record<string, unknown> = {
    v: 1,
    seq: 1,
    state: "open",
    prompt: input.prompt,
    retention: input.retention ?? "ephemeral",
    handoff_pk: input.handoff_pk,
    fields,
    expiresAt: input.expiresAt,
  };
  if (input.title !== undefined) raw.title = input.title;
  if (input.url !== undefined) raw.url = input.url;
  if (input.allowedHosts !== undefined && input.allowedHosts.length > 0) {
    raw.allowedHosts = input.allowedHosts;
  }

  const snapshot = parseSecretSnapshot(raw);
  if (snapshot === null) {
    return { ok: false, error: "Invalid secret card snapshot input" };
  }
  return { ok: true, snapshot };
}

export function buildTerminalSecretSnapshot(
  openSnapshot: SecretSnapshot,
  state: SecretTerminalState,
): SecretSnapshot {
  const out: SecretSnapshot = {
    v: 1,
    seq: openSnapshot.seq + 1,
    state,
    prompt: openSnapshot.prompt,
    retention: openSnapshot.retention,
    handoff_pk: openSnapshot.handoff_pk,
    fields: openSnapshot.fields,
    expiresAt: openSnapshot.expiresAt,
  };
  if (openSnapshot.title !== undefined) out.title = openSnapshot.title;
  if (openSnapshot.url !== undefined) out.url = openSnapshot.url;
  if (openSnapshot.allowedHosts !== undefined) out.allowedHosts = openSnapshot.allowedHosts;
  return out;
}

export function buildRetrySecretSnapshot(
  openSnapshot: SecretSnapshot,
  opts: { handoff_pk: string; error: string },
): { ok: true; snapshot: SecretSnapshot } | { ok: false; error: string } {
  const raw: Record<string, unknown> = {
    v: 1,
    seq: openSnapshot.seq + 1,
    state: "open",
    prompt: openSnapshot.prompt,
    retention: openSnapshot.retention,
    error: opts.error,
    handoff_pk: openSnapshot.handoff_pk === opts.handoff_pk ? opts.handoff_pk : opts.handoff_pk,
    fields: openSnapshot.fields,
    expiresAt: openSnapshot.expiresAt,
  };
  if (openSnapshot.title !== undefined) raw.title = openSnapshot.title;
  if (openSnapshot.url !== undefined) raw.url = openSnapshot.url;
  if (openSnapshot.allowedHosts !== undefined) raw.allowedHosts = openSnapshot.allowedHosts;
  const snapshot = parseSecretSnapshot(raw);
  if (snapshot === null) {
    return { ok: false, error: "Invalid retry secret snapshot" };
  }
  return { ok: true, snapshot };
}

export function validateSecretPlaintextValues(
  snapshot: SecretSnapshot,
  rawValues: unknown,
): { ok: true; values: Record<string, string> } | { ok: false; error: string } {
  if (!isPlainObject(rawValues)) {
    return { ok: false, error: "Secret payload must be a JSON object" };
  }
  const byId = new Map<string, SecretField>();
  for (const field of snapshot.fields) byId.set(field.id, field);

  for (const key of Object.keys(rawValues)) {
    if (!byId.has(key)) {
      return { ok: false, error: `Unknown secret field "${key}"` };
    }
  }

  const values: Record<string, string> = {};
  for (const field of snapshot.fields) {
    const raw = rawValues[field.id];
    if (isAbsent(raw)) {
      if (!field.optional) {
        return { ok: false, error: `Missing required secret field "${field.id}"` };
      }
      continue;
    }
    if (typeof raw !== "string") {
      return { ok: false, error: `Secret field "${field.id}" must be a string` };
    }
    const trimmed = raw.trim();
    if (codePointLength(trimmed) === 0) {
      if (!field.optional) {
        return { ok: false, error: `Secret field "${field.id}" cannot be empty` };
      }
      continue;
    }
    values[field.id] = trimmed;
  }

  if (Object.keys(values).length === 0) {
    return { ok: false, error: "At least one secret field must be provided" };
  }

  return { ok: true, values };
}
