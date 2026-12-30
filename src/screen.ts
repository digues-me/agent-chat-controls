import { sanitizeText } from "./ask.ts";
import { codePointLength } from "./text.ts";

const SID_RE = /^[0-9a-f]{32}$/;
const TARGET_ID_RE = /^[A-Za-z0-9._:-]{1,64}$/;
const TASK_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const VALID_STATES = new Set(["waiting", "active", "released", "cancelled", "expired"]);
const TERMINAL_STATES = new Set(["released", "cancelled", "expired"]);
const VALID_INTENTS = new Set(["intervention", "watch"]);
const VALID_MODES = new Set(["view", "control"]);
const VALID_AUTOMATION = new Set(["running", "paused"]);
const VALID_TARGET_KINDS = new Set(["browser-tab", "desktop", "simulator"]);
const VALID_CAPABILITIES = new Set(["view", "control", "pointer", "keyboard", "text", "wheel"]);
const VALID_BUTTONS = new Set(["left", "middle", "right"]);
const VALID_MODS = new Set(["ctrl", "alt", "shift", "meta"]);
const VALID_KEY_PHASES = new Set(["press", "down", "up"]);
const VALID_MEDIA_CAPS = new Set(["webrtc", "jpeg"]);

export const MAX_SCREEN_TEXT_CODE_POINTS = 1000;
export const MAX_SCREEN_SDP_BYTES = 64 * 1024;

export type ScreenState = "waiting" | "active" | "released" | "cancelled" | "expired";
export type ScreenTerminalState = "released" | "cancelled" | "expired";
export type ScreenIntent = "intervention" | "watch";
export type ScreenMode = "view" | "control";
export type ScreenAutomationState = "running" | "paused";
export type ScreenTargetKind = "browser-tab" | "desktop" | "simulator";
export type ScreenCapability = "view" | "control" | "pointer" | "keyboard" | "text" | "wheel";
export type ScreenMouseButton = "left" | "middle" | "right";
export type ScreenKeyMod = "ctrl" | "alt" | "shift" | "meta";
export type ScreenKeyPhase = "press" | "down" | "up";
export type ScreenMediaCap = "webrtc" | "jpeg";

export type ScreenTarget = {
  id: string;
  kind: ScreenTargetKind;
  label?: string;
};

export type ScreenViewport = {
  width: number;
  height: number;
  revision: number;
};

export type ScreenSnapshot = {
  v: 1;
  seq: number;
  state: ScreenState;
  intent: ScreenIntent;
  mode: ScreenMode;
  allowControl: boolean;
  automation: ScreenAutomationState;
  sid?: string;
  target: ScreenTarget;
  capabilities: ScreenCapability[];
  title?: string;
  reason: string;
  viewport: ScreenViewport;
  taskId?: string;
  expiresAt: number;
};

export type ScreenAction =
  | { action: "connect"; sid: string; mode: ScreenMode }
  | { action: "requestControl"; sid: string }
  | { action: "returnControl"; sid: string }
  | { action: "disconnect"; sid: string }
  | { action: "release"; sid: string }
  | { action: "dismiss" };

export interface ScreenReducedState {
  snapshot: ScreenSnapshot | null;
  pendingAction: ScreenAction | null;
}

export type ScreenFocusRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type ScreenRealtimeEvent =
  | { t: "hello"; v: 1; caps: ScreenMediaCap[]; maxW?: number; maxH?: number }
  | { t: "ping" }
  | { t: "pong" }
  | { t: "bye" }
  | { t: "mode"; mode: ScreenMode }
  | { t: "ack"; n: number }
  | { t: "offer"; sdp: string }
  | { t: "answer"; sdp: string }
  | { t: "meta"; gen: number; w: number; h: number; origin?: string; focus?: ScreenFocusRect };

export type ScreenInputEvent =
  | { t: "down"; x: number; y: number; button: ScreenMouseButton; gen?: number; id?: number }
  | { t: "move"; x: number; y: number; gen?: number }
  | { t: "up"; x: number; y: number; button: ScreenMouseButton; gen?: number; id?: number }
  | { t: "click"; x: number; y: number; button: ScreenMouseButton; count: number; gen?: number; id?: number }
  | { t: "wheel"; x: number; y: number; dx: number; dy: number; gen?: number }
  | { t: "text"; s: string; id?: number }
  | { t: "key"; k: string; mods?: ScreenKeyMod[]; phase: ScreenKeyPhase; id?: number }
  | { t: "resetInput" };

export interface ScreenCardInput {
  intent?: ScreenIntent;
  mode?: ScreenMode;
  allowControl?: boolean;
  automation?: ScreenAutomationState;
  target: ScreenTarget;
  capabilities?: ScreenCapability[];
  title?: string;
  reason: string;
  viewport: { width: number; height: number; revision?: number };
  taskId?: string;
  expiresAt: number;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isAbsent(v: unknown): v is undefined | null {
  return v === undefined || v === null;
}

function isIntInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}

function isUnitCoord(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
}

function parseOptionalPositiveInt(v: unknown): { ok: true; value?: number } | { ok: false } {
  if (isAbsent(v)) return { ok: true };
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1) return { ok: false };
  return { ok: true, value: v };
}

function parseTarget(raw: unknown): ScreenTarget | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== "string" || !TARGET_ID_RE.test(raw.id)) return null;
  if (typeof raw.kind !== "string" || !VALID_TARGET_KINDS.has(raw.kind)) return null;
  let label: string | undefined;
  if (!isAbsent(raw.label)) {
    const cleaned = sanitizeText(raw.label, { maxCodePoints: 80 });
    if (cleaned === null) return null;
    label = cleaned;
  }
  const target: ScreenTarget = { id: raw.id, kind: raw.kind as ScreenTargetKind };
  if (label !== undefined) target.label = label;
  return target;
}

function parseViewport(raw: unknown): ScreenViewport | null {
  if (!isPlainObject(raw)) return null;
  if (!isIntInRange(raw.width, 160, 7680) || !isIntInRange(raw.height, 160, 7680)) return null;
  let revision = 1;
  if (!isAbsent(raw.revision)) {
    if (typeof raw.revision !== "number" || !Number.isInteger(raw.revision) || raw.revision < 1) {
      return null;
    }
    revision = raw.revision;
  }
  return { width: raw.width, height: raw.height, revision };
}

function parseCapabilities(raw: unknown, allowControl: boolean): ScreenCapability[] | null {
  if (isAbsent(raw)) {
    return allowControl
      ? ["view", "control", "pointer", "keyboard", "text", "wheel"]
      : ["view"];
  }
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 6) return null;
  const seen = new Set<string>();
  const out: ScreenCapability[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !VALID_CAPABILITIES.has(item) || seen.has(item)) return null;
    seen.add(item);
    out.push(item as ScreenCapability);
  }
  return out;
}

export function parseScreenSnapshot(payload: unknown): ScreenSnapshot | null {
  if (!isPlainObject(payload) || payload.v !== 1) return null;
  if ("action" in payload && !isAbsent(payload.action)) return null;
  if (typeof payload.seq !== "number" || !Number.isInteger(payload.seq) || payload.seq < 1) {
    return null;
  }
  if (typeof payload.state !== "string" || !VALID_STATES.has(payload.state)) return null;

  let intent: ScreenIntent = "intervention";
  if (!isAbsent(payload.intent)) {
    if (typeof payload.intent !== "string" || !VALID_INTENTS.has(payload.intent)) return null;
    intent = payload.intent as ScreenIntent;
  }

  if (typeof payload.mode !== "string" || !VALID_MODES.has(payload.mode)) return null;
  const mode = payload.mode as ScreenMode;

  let allowControl = false;
  if (!isAbsent(payload.allowControl)) {
    if (typeof payload.allowControl !== "boolean") return null;
    allowControl = payload.allowControl;
  }
  if (mode === "control" && !allowControl) return null;

  let automation: ScreenAutomationState =
    mode === "control" || intent === "intervention" ? "paused" : "running";
  if (!isAbsent(payload.automation)) {
    if (typeof payload.automation !== "string" || !VALID_AUTOMATION.has(payload.automation)) {
      return null;
    }
    automation = payload.automation as ScreenAutomationState;
  }
  if (mode === "control" && automation !== "paused") return null;

  let sid: string | undefined;
  if (payload.state === "active") {
    if (typeof payload.sid !== "string" || !SID_RE.test(payload.sid)) return null;
    sid = payload.sid;
  } else if (!isAbsent(payload.sid)) {
    return null;
  }

  const target = parseTarget(payload.target);
  if (target === null) return null;

  const capabilities = parseCapabilities(payload.capabilities, allowControl);
  if (capabilities === null) return null;

  let title: string | undefined;
  if (!isAbsent(payload.title)) {
    const cleaned = sanitizeText(payload.title, { maxCodePoints: 80 });
    if (cleaned === null) return null;
    title = cleaned;
  }

  const reason = sanitizeText(payload.reason, { maxCodePoints: 240 });
  if (reason === null) return null;

  const viewport = parseViewport(payload.viewport);
  if (viewport === null) return null;

  let taskId: string | undefined;
  if (!isAbsent(payload.taskId)) {
    if (typeof payload.taskId !== "string" || !TASK_ID_RE.test(payload.taskId)) return null;
    taskId = payload.taskId;
  }

  if (
    typeof payload.expiresAt !== "number" ||
    !Number.isInteger(payload.expiresAt) ||
    payload.expiresAt < 1
  ) {
    return null;
  }

  const snapshot: ScreenSnapshot = {
    v: 1,
    seq: payload.seq,
    state: payload.state as ScreenState,
    intent,
    mode,
    allowControl,
    automation,
    target,
    capabilities,
    reason,
    viewport,
    expiresAt: payload.expiresAt,
  };
  if (sid !== undefined) snapshot.sid = sid;
  if (title !== undefined) snapshot.title = title;
  if (taskId !== undefined) snapshot.taskId = taskId;
  return snapshot;
}

export function parseScreenAction(payload: unknown): ScreenAction | null {
  if (!isPlainObject(payload) || payload.v !== 1) return null;
  if ("seq" in payload && !isAbsent(payload.seq)) return null;
  if (typeof payload.action !== "string") return null;

  switch (payload.action) {
    case "connect": {
      if (typeof payload.sid !== "string" || !SID_RE.test(payload.sid)) return null;
      if (typeof payload.mode !== "string" || !VALID_MODES.has(payload.mode)) return null;
      return { action: "connect", sid: payload.sid, mode: payload.mode as ScreenMode };
    }
    case "requestControl":
    case "returnControl":
    case "disconnect":
    case "release": {
      if (typeof payload.sid !== "string" || !SID_RE.test(payload.sid)) return null;
      if (!isAbsent(payload.mode)) return null;
      return { action: payload.action, sid: payload.sid };
    }
    case "dismiss": {
      if (!isAbsent(payload.sid) || !isAbsent(payload.mode)) return null;
      return { action: "dismiss" };
    }
    default:
      return null;
  }
}

function isActionAllowedForSnapshot(snapshot: ScreenSnapshot, action: ScreenAction): boolean {
  if (TERMINAL_STATES.has(snapshot.state)) return false;

  switch (action.action) {
    case "connect":
      if (action.mode === "control" && !snapshot.allowControl) return false;
      return snapshot.state === "waiting" || snapshot.state === "active";
    case "requestControl":
      return (
        snapshot.state === "active" &&
        snapshot.allowControl &&
        snapshot.mode === "view" &&
        snapshot.sid === action.sid
      );
    case "returnControl":
      return (
        snapshot.mode === "control" &&
        (snapshot.sid === undefined || snapshot.sid === action.sid)
      );
    case "disconnect":
      return snapshot.state === "active" && snapshot.sid === action.sid;
    case "release":
      return snapshot.sid === undefined || snapshot.sid === action.sid;
    case "dismiss":
      return true;
  }
}

export function reduceScreenUpdates(
  updates: ReadonlyArray<{ payload?: unknown }>,
): ScreenReducedState {
  let snapshot: ScreenSnapshot | null = null;
  let pendingAction: ScreenAction | null = null;

  for (const update of updates) {
    if (!update || !isPlainObject(update.payload) || update.payload.v !== 1) continue;
    if (snapshot !== null && TERMINAL_STATES.has(snapshot.state)) continue;

    const payload = update.payload;
    if ("seq" in payload && !isAbsent(payload.seq)) {
      const next = parseScreenSnapshot(payload);
      if (next === null) continue;
      if (snapshot !== null && next.seq <= snapshot.seq) continue;
      snapshot = next;
      pendingAction = null;
      continue;
    }

    if ("action" in payload && !isAbsent(payload.action)) {
      if (snapshot === null || pendingAction !== null) continue;
      const action = parseScreenAction(payload);
      if (action === null) continue;
      if (!isActionAllowedForSnapshot(snapshot, action)) continue;
      pendingAction = action;
    }
  }

  return { snapshot, pendingAction };
}

export function parseScreenRealtimeEvent(raw: unknown): ScreenRealtimeEvent | null {
  if (!isPlainObject(raw) || typeof raw.t !== "string") return null;

  switch (raw.t) {
    case "hello": {
      if (raw.v !== 1) return null;
      if (!Array.isArray(raw.caps) || raw.caps.length < 1 || raw.caps.length > 4) return null;
      const seen = new Set<string>();
      const caps: ScreenMediaCap[] = [];
      for (const cap of raw.caps) {
        if (typeof cap !== "string" || !VALID_MEDIA_CAPS.has(cap) || seen.has(cap)) return null;
        seen.add(cap);
        caps.push(cap as ScreenMediaCap);
      }
      const ev: ScreenRealtimeEvent = { t: "hello", v: 1, caps };
      if (!isAbsent(raw.maxW)) {
        if (!isIntInRange(raw.maxW, 160, 7680)) return null;
        ev.maxW = raw.maxW;
      }
      if (!isAbsent(raw.maxH)) {
        if (!isIntInRange(raw.maxH, 160, 7680)) return null;
        ev.maxH = raw.maxH;
      }
      return ev;
    }
    case "ping":
      return { t: "ping" };
    case "pong":
      return { t: "pong" };
    case "bye":
      return { t: "bye" };
    case "mode": {
      if (typeof raw.mode !== "string" || !VALID_MODES.has(raw.mode)) return null;
      return { t: "mode", mode: raw.mode as ScreenMode };
    }
    case "ack": {
      if (typeof raw.n !== "number" || !Number.isInteger(raw.n) || raw.n < 0) return null;
      return { t: "ack", n: raw.n };
    }
    case "offer":
    case "answer": {
      if (typeof raw.sdp !== "string" || raw.sdp.length === 0 || raw.sdp.length > MAX_SCREEN_SDP_BYTES) {
        return null;
      }
      return { t: raw.t, sdp: raw.sdp };
    }
    case "meta": {
      if (typeof raw.gen !== "number" || !Number.isInteger(raw.gen) || raw.gen < 1) return null;
      if (!isIntInRange(raw.w, 160, 7680) || !isIntInRange(raw.h, 160, 7680)) return null;
      const ev: Extract<ScreenRealtimeEvent, { t: "meta" }> = {
        t: "meta",
        gen: raw.gen,
        w: raw.w,
        h: raw.h,
      };
      if (!isAbsent(raw.origin)) {
        const origin = sanitizeText(raw.origin, { maxCodePoints: 120 });
        if (origin === null) return null;
        ev.origin = origin;
      }
      if (!isAbsent(raw.focus)) {
        if (!isPlainObject(raw.focus)) return null;
        const { x, y, w, h } = raw.focus;
        if (!isUnitCoord(x) || !isUnitCoord(y) || !isUnitCoord(w) || !isUnitCoord(h)) return null;
        ev.focus = { x, y, w, h };
      }
      return ev;
    }
    default:
      return null;
  }
}

export function parseScreenInputEvent(raw: unknown): ScreenInputEvent | null {
  if (!isPlainObject(raw) || typeof raw.t !== "string") return null;

  switch (raw.t) {
    case "down":
    case "up": {
      if (!isUnitCoord(raw.x) || !isUnitCoord(raw.y)) return null;
      if (typeof raw.button !== "string" || !VALID_BUTTONS.has(raw.button)) return null;
      const gen = parseOptionalPositiveInt(raw.gen);
      const id = parseOptionalPositiveInt(raw.id);
      if (!gen.ok || !id.ok) return null;
      const ev: Extract<ScreenInputEvent, { t: "down" | "up" }> = {
        t: raw.t,
        x: raw.x,
        y: raw.y,
        button: raw.button as ScreenMouseButton,
      };
      if (gen.value !== undefined) ev.gen = gen.value;
      if (id.value !== undefined) ev.id = id.value;
      return ev;
    }
    case "move": {
      if (!isUnitCoord(raw.x) || !isUnitCoord(raw.y)) return null;
      const gen = parseOptionalPositiveInt(raw.gen);
      if (!gen.ok) return null;
      const ev: Extract<ScreenInputEvent, { t: "move" }> = { t: "move", x: raw.x, y: raw.y };
      if (gen.value !== undefined) ev.gen = gen.value;
      return ev;
    }
    case "click": {
      if (!isUnitCoord(raw.x) || !isUnitCoord(raw.y)) return null;
      if (typeof raw.button !== "string" || !VALID_BUTTONS.has(raw.button)) return null;
      if (!isIntInRange(raw.count, 1, 3)) return null;
      const gen = parseOptionalPositiveInt(raw.gen);
      const id = parseOptionalPositiveInt(raw.id);
      if (!gen.ok || !id.ok) return null;
      const ev: Extract<ScreenInputEvent, { t: "click" }> = {
        t: "click",
        x: raw.x,
        y: raw.y,
        button: raw.button as ScreenMouseButton,
        count: raw.count,
      };
      if (gen.value !== undefined) ev.gen = gen.value;
      if (id.value !== undefined) ev.id = id.value;
      return ev;
    }
    case "wheel": {
      if (!isUnitCoord(raw.x) || !isUnitCoord(raw.y)) return null;
      if (typeof raw.dx !== "number" || !Number.isFinite(raw.dx)) return null;
      if (typeof raw.dy !== "number" || !Number.isFinite(raw.dy)) return null;
      const gen = parseOptionalPositiveInt(raw.gen);
      if (!gen.ok) return null;
      const ev: Extract<ScreenInputEvent, { t: "wheel" }> = {
        t: "wheel",
        x: raw.x,
        y: raw.y,
        dx: raw.dx,
        dy: raw.dy,
      };
      if (gen.value !== undefined) ev.gen = gen.value;
      return ev;
    }
    case "text": {
      if (typeof raw.s !== "string") return null;
      const len = codePointLength(raw.s);
      if (len < 1 || len > MAX_SCREEN_TEXT_CODE_POINTS) return null;
      const id = parseOptionalPositiveInt(raw.id);
      if (!id.ok) return null;
      const ev: Extract<ScreenInputEvent, { t: "text" }> = { t: "text", s: raw.s };
      if (id.value !== undefined) ev.id = id.value;
      return ev;
    }
    case "key": {
      if (typeof raw.k !== "string") return null;
      const kLen = codePointLength(raw.k);
      if (kLen < 1 || kLen > 32) return null;
      let mods: ScreenKeyMod[] | undefined;
      if (!isAbsent(raw.mods)) {
        if (!Array.isArray(raw.mods) || raw.mods.length > 4) return null;
        const seen = new Set<string>();
        mods = [];
        for (const m of raw.mods) {
          if (typeof m !== "string" || !VALID_MODS.has(m) || seen.has(m)) return null;
          seen.add(m);
          mods.push(m as ScreenKeyMod);
        }
      }
      let phase: ScreenKeyPhase = "press";
      if (!isAbsent(raw.phase)) {
        if (typeof raw.phase !== "string" || !VALID_KEY_PHASES.has(raw.phase)) return null;
        phase = raw.phase as ScreenKeyPhase;
      }
      const id = parseOptionalPositiveInt(raw.id);
      if (!id.ok) return null;
      const ev: Extract<ScreenInputEvent, { t: "key" }> = { t: "key", k: raw.k, phase };
      if (mods && mods.length > 0) ev.mods = mods;
      if (id.value !== undefined) ev.id = id.value;
      return ev;
    }
    case "resetInput":
      return { t: "resetInput" };
    default:
      return null;
  }
}

export function buildWaitingScreenSnapshot(
  input: ScreenCardInput,
): { ok: true; snapshot: ScreenSnapshot } | { ok: false; error: string } {
  const raw: Record<string, unknown> = {
    v: 1,
    seq: 1,
    state: "waiting",
    intent: input.intent ?? "intervention",
    mode: input.mode ?? "view",
    allowControl: input.allowControl ?? true,
    target: input.target,
    reason: input.reason,
    viewport: input.viewport,
    expiresAt: input.expiresAt,
  };
  if (input.automation !== undefined) raw.automation = input.automation;
  if (input.capabilities !== undefined) raw.capabilities = input.capabilities;
  if (input.title !== undefined) raw.title = input.title;
  if (input.taskId !== undefined) raw.taskId = input.taskId;

  const snapshot = parseScreenSnapshot(raw);
  if (snapshot === null) {
    return { ok: false, error: "Invalid screen card snapshot input" };
  }
  return { ok: true, snapshot };
}

export function buildTerminalScreenSnapshot(
  prev: ScreenSnapshot,
  state: ScreenTerminalState,
): ScreenSnapshot {
  const out: ScreenSnapshot = {
    v: 1,
    seq: prev.seq + 1,
    state,
    intent: prev.intent,
    mode: "view",
    allowControl: prev.allowControl,
    automation: state === "released" ? "running" : "paused",
    target: prev.target,
    capabilities: prev.capabilities,
    reason: prev.reason,
    viewport: prev.viewport,
    expiresAt: prev.expiresAt,
  };
  if (prev.title !== undefined) out.title = prev.title;
  if (prev.taskId !== undefined) out.taskId = prev.taskId;
  return out;
}
