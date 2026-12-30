import { sanitizeSingleLine } from "./text.ts";

export type PresenceKind =
  | "typing"
  | "recording_voice"
  | "recording_video"
  | "choosing_sticker"
  | "choosing_gif"
  | "uploading"
  | "uploading_photo"
  | "uploading_video"
  | "uploading_file"
  | "idle"
  | "thinking"
  | "searching"
  | "working"
  | "waiting_for_user"
  | "speaking"
  | "done"
  | "error";

export const VALID_PRESENCE_KINDS = new Set<PresenceKind>([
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
  "thinking",
  "searching",
  "working",
  "waiting_for_user",
  "speaking",
  "done",
  "error",
]);

export const HUMAN_PRESENCE_KINDS = new Set<PresenceKind>([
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

export interface PresenceEvent {
  readonly v: 1;
  readonly t: "presence";
  readonly kind: PresenceKind;
  readonly label?: string;
  readonly ttlMs: number;
  readonly actor?: string;
  readonly from?: string;
}

export interface ParsePresenceOptions {
  readonly isBot?: boolean;
  readonly isGroup?: boolean;
  readonly localFrom?: string;
}

export function buildPresenceEvent(input: {
  kind: string;
  label?: string;
  ttlMs?: number;
}): { ok: true; event: PresenceEvent } | { ok: false; error: string } {
  if (typeof input.kind !== "string" || !VALID_PRESENCE_KINDS.has(input.kind as PresenceKind)) {
    return { ok: false, error: `Invalid presence kind: ${String(input.kind)}` };
  }
  let ttlMs = 6000;
  if (input.ttlMs !== undefined) {
    if (!Number.isInteger(input.ttlMs) || input.ttlMs < 1000 || input.ttlMs > 15000) {
      return { ok: false, error: "ttlMs must be an integer between 1000 and 15000" };
    }
    ttlMs = input.ttlMs;
  }

  let label: string | undefined;
  if (input.label !== undefined && input.label.trim() !== "") {
    const clean = sanitizeSingleLine(input.label, 60);
    if (!clean) {
      return { ok: false, error: "label must be 1..60 code points after sanitization" };
    }
    label = clean;
  }

  const event: PresenceEvent = {
    v: 1,
    t: "presence",
    kind: input.kind as PresenceKind,
    ...(label !== undefined ? { label } : {}),
    ttlMs,
  };
  return { ok: true, event };
}

export function parsePresenceEvent(raw: unknown, opts: ParsePresenceOptions = {}): PresenceEvent | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.v !== 1 || obj.t !== "presence") return null;
  if (typeof obj.kind !== "string" || !/^[a-z][a-z0-9_]{0,31}$/.test(obj.kind)) return null;

  const isBot = opts.isBot === true;
  const isGroup = opts.isGroup === true;

  let resolvedKind: PresenceKind | null = null;
  if (VALID_PRESENCE_KINDS.has(obj.kind as PresenceKind)) {
    resolvedKind = obj.kind as PresenceKind;
  } else if (typeof obj.fallback === "string" && VALID_PRESENCE_KINDS.has(obj.fallback as PresenceKind)) {
    resolvedKind = obj.fallback as PresenceKind;
  }
  if (!resolvedKind) return null;

  if (!isBot && !HUMAN_PRESENCE_KINDS.has(resolvedKind)) {
    return null;
  }

  let ttlMs = 6000;
  if (obj.ttlMs !== undefined && obj.ttlMs !== null) {
    if (typeof obj.ttlMs !== "number" || !Number.isInteger(obj.ttlMs) || obj.ttlMs < 1000 || obj.ttlMs > 15000) {
      return null;
    }
    ttlMs = obj.ttlMs;
  }

  let from: string | undefined;
  if (typeof obj.from === "string") {
    const cleanFrom = sanitizeSingleLine(obj.from, 64);
    if (cleanFrom) {
      if (opts.localFrom && cleanFrom === opts.localFrom) return null;
      from = cleanFrom;
    }
  }

  let actor: string | undefined;
  if (isGroup && typeof obj.actor === "string") {
    const cleanActor = sanitizeSingleLine(obj.actor, 64);
    if (cleanActor) actor = cleanActor;
  }

  let label: string | undefined;
  if (isBot && obj.label !== undefined && obj.label !== null) {
    if (typeof obj.label !== "string") return null;
    const cleanLabel = sanitizeSingleLine(obj.label, 60);
    if (!cleanLabel) return null;
    label = cleanLabel;
  }

  return {
    v: 1,
    t: "presence",
    kind: resolvedKind,
    ...(actor !== undefined ? { actor } : {}),
    ...(label !== undefined ? { label } : {}),
    ttlMs,
    ...(from !== undefined ? { from } : {}),
  };
}
