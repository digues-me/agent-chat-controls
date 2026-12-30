import { sanitizeText } from "./ask.ts";

const SID_RE = /^[0-9a-f]{32}$/;

const VALID_STATES = new Set(["waiting", "active", "closed", "cancelled", "expired"]);
const TERMINAL_STATES = new Set(["closed", "cancelled", "expired"]);
const VALID_MODES = new Set(["view", "control"]);
const VALID_TRANSPORTS = new Set(["iroh"]);

export const TERMINAL_MIN_COLS = 2;
export const TERMINAL_MAX_COLS = 500;
export const TERMINAL_MIN_ROWS = 1;
export const TERMINAL_MAX_ROWS = 300;
export const TERMINAL_MIN_IDLE_TIMEOUT_SEC = 30;
export const TERMINAL_MAX_IDLE_TIMEOUT_SEC = 86400;

export type TerminalState = "waiting" | "active" | "closed" | "cancelled" | "expired";
export type TerminalTerminalState = "closed" | "cancelled" | "expired";
export type TerminalMode = "view" | "control";
export type TerminalTransport = "iroh";

export type TerminalSnapshot = {
  v: 1;
  seq: number;
  state: TerminalState;
  mode: TerminalMode;
  allowControl: boolean;
  sid?: string;
  title?: string;
  cwd?: string;
  shell?: string;
  cols?: number;
  rows?: number;
  transport: TerminalTransport;
  exitCode?: number;
  idleTimeoutSec?: number;
  expiresAt?: number;
};

export type TerminalAction =
  | { action: "connect"; sid: string; mode: TerminalMode; cols: number; rows: number }
  | { action: "requestControl"; sid: string }
  | { action: "returnControl"; sid: string }
  | { action: "disconnect"; sid: string }
  | { action: "dismiss" };

export interface TerminalReducedState {
  snapshot: TerminalSnapshot | null;
  pendingAction: TerminalAction | null;
}

export type TerminalRealtimeEvent =
  | { t: "hello" }
  | { t: "ping" }
  | { t: "pong" }
  | { t: "resize"; cols: number; rows: number }
  | { t: "mode"; mode: TerminalMode }
  | { t: "redraw" }
  | { t: "reset"; cols: number; rows: number }
  | { t: "size"; cols: number; rows: number }
  | { t: "ack"; n: number }
  | { t: "exit"; code: number };

export interface TerminalCardInput {
  mode?: TerminalMode;
  allowControl?: boolean;
  title?: string;
  cwd?: string;
  shell?: string;
  cols?: number;
  rows?: number;
  transport?: TerminalTransport;
  idleTimeoutSec?: number;
  expiresAt?: number;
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

export function parseTerminalSnapshot(payload: unknown): TerminalSnapshot | null {
  if (!isPlainObject(payload) || payload.v !== 1) return null;
  if ("action" in payload && !isAbsent(payload.action)) return null;
  if (typeof payload.seq !== "number" || !Number.isInteger(payload.seq) || payload.seq < 1) {
    return null;
  }
  if (typeof payload.state !== "string" || !VALID_STATES.has(payload.state)) return null;
  const state = payload.state as TerminalState;

  if (typeof payload.mode !== "string" || !VALID_MODES.has(payload.mode)) return null;
  const mode = payload.mode as TerminalMode;

  let allowControl = false;
  if (!isAbsent(payload.allowControl)) {
    if (typeof payload.allowControl !== "boolean") return null;
    allowControl = payload.allowControl;
  }
  if (mode === "control" && !allowControl) return null;

  let sid: string | undefined;
  if (state === "active") {
    if (typeof payload.sid !== "string" || !SID_RE.test(payload.sid)) return null;
    sid = payload.sid;
  } else if (!isAbsent(payload.sid)) {
    return null;
  }

  let title: string | undefined;
  if (!isAbsent(payload.title)) {
    const cleaned = sanitizeText(payload.title, { maxCodePoints: 80 });
    if (cleaned === null) return null;
    title = cleaned;
  }

  let cwd: string | undefined;
  if (!isAbsent(payload.cwd)) {
    const cleaned = sanitizeText(payload.cwd, { maxCodePoints: 200 });
    if (cleaned === null) return null;
    cwd = cleaned;
  }

  let shell: string | undefined;
  if (!isAbsent(payload.shell)) {
    const cleaned = sanitizeText(payload.shell, { maxCodePoints: 32 });
    if (cleaned === null) return null;
    shell = cleaned;
  }

  let cols: number | undefined;
  if (!isAbsent(payload.cols)) {
    if (!isIntInRange(payload.cols, TERMINAL_MIN_COLS, TERMINAL_MAX_COLS)) return null;
    cols = payload.cols;
  }

  let rows: number | undefined;
  if (!isAbsent(payload.rows)) {
    if (!isIntInRange(payload.rows, TERMINAL_MIN_ROWS, TERMINAL_MAX_ROWS)) return null;
    rows = payload.rows;
  }

  if (typeof payload.transport !== "string" || !VALID_TRANSPORTS.has(payload.transport)) {
    return null;
  }
  const transport = payload.transport as TerminalTransport;

  let exitCode: number | undefined;
  if (!isAbsent(payload.exitCode)) {
    if (state !== "closed") return null;
    if (!isIntInRange(payload.exitCode, -128, 255)) return null;
    exitCode = payload.exitCode;
  }

  let idleTimeoutSec: number | undefined;
  if (!isAbsent(payload.idleTimeoutSec)) {
    if (
      !isIntInRange(
        payload.idleTimeoutSec,
        TERMINAL_MIN_IDLE_TIMEOUT_SEC,
        TERMINAL_MAX_IDLE_TIMEOUT_SEC,
      )
    ) {
      return null;
    }
    idleTimeoutSec = payload.idleTimeoutSec;
  }

  let expiresAt: number | undefined;
  if (!isAbsent(payload.expiresAt)) {
    if (
      typeof payload.expiresAt !== "number" ||
      !Number.isInteger(payload.expiresAt) ||
      payload.expiresAt < 1
    ) {
      return null;
    }
    expiresAt = payload.expiresAt;
  }
  if ((allowControl || mode === "control") && expiresAt === undefined) {
    return null;
  }

  const snapshot: TerminalSnapshot = {
    v: 1,
    seq: payload.seq,
    state,
    mode,
    allowControl,
    transport,
  };
  if (sid !== undefined) snapshot.sid = sid;
  if (title !== undefined) snapshot.title = title;
  if (cwd !== undefined) snapshot.cwd = cwd;
  if (shell !== undefined) snapshot.shell = shell;
  if (cols !== undefined) snapshot.cols = cols;
  if (rows !== undefined) snapshot.rows = rows;
  if (exitCode !== undefined) snapshot.exitCode = exitCode;
  if (idleTimeoutSec !== undefined) snapshot.idleTimeoutSec = idleTimeoutSec;
  if (expiresAt !== undefined) snapshot.expiresAt = expiresAt;
  return snapshot;
}

export function parseTerminalAction(payload: unknown): TerminalAction | null {
  if (!isPlainObject(payload) || payload.v !== 1) return null;
  if ("seq" in payload && !isAbsent(payload.seq)) return null;
  if (typeof payload.action !== "string") return null;

  switch (payload.action) {
    case "connect": {
      if (typeof payload.sid !== "string" || !SID_RE.test(payload.sid)) return null;
      if (typeof payload.mode !== "string" || !VALID_MODES.has(payload.mode)) return null;
      if (!isIntInRange(payload.cols, TERMINAL_MIN_COLS, TERMINAL_MAX_COLS)) return null;
      if (!isIntInRange(payload.rows, TERMINAL_MIN_ROWS, TERMINAL_MAX_ROWS)) return null;
      return {
        action: "connect",
        sid: payload.sid,
        mode: payload.mode as TerminalMode,
        cols: payload.cols,
        rows: payload.rows,
      };
    }
    case "requestControl":
    case "returnControl":
    case "disconnect": {
      if (typeof payload.sid !== "string" || !SID_RE.test(payload.sid)) return null;
      if (!isAbsent(payload.mode) || !isAbsent(payload.cols) || !isAbsent(payload.rows)) {
        return null;
      }
      return { action: payload.action, sid: payload.sid };
    }
    case "dismiss": {
      if (
        !isAbsent(payload.sid) ||
        !isAbsent(payload.mode) ||
        !isAbsent(payload.cols) ||
        !isAbsent(payload.rows)
      ) {
        return null;
      }
      return { action: "dismiss" };
    }
    default:
      return null;
  }
}

function isActionAllowedForSnapshot(snapshot: TerminalSnapshot, action: TerminalAction): boolean {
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
        snapshot.state === "active" &&
        snapshot.mode === "control" &&
        snapshot.sid === action.sid
      );
    case "disconnect":
      return snapshot.state === "active" && snapshot.sid === action.sid;
    case "dismiss":
      return true;
  }
}

export function reduceTerminalUpdates(
  updates: ReadonlyArray<{ payload?: unknown }>,
): TerminalReducedState {
  let snapshot: TerminalSnapshot | null = null;
  let pendingAction: TerminalAction | null = null;

  for (const update of updates) {
    if (!update || !isPlainObject(update.payload) || update.payload.v !== 1) continue;
    if (snapshot !== null && TERMINAL_STATES.has(snapshot.state)) continue;

    const payload = update.payload;
    if ("seq" in payload && !isAbsent(payload.seq)) {
      const next = parseTerminalSnapshot(payload);
      if (next === null) continue;
      if (snapshot !== null && next.seq <= snapshot.seq) continue;
      snapshot = next;
      pendingAction = null;
      continue;
    }

    if ("action" in payload && !isAbsent(payload.action)) {
      if (snapshot === null || pendingAction !== null) continue;
      const action = parseTerminalAction(payload);
      if (action === null) continue;
      if (!isActionAllowedForSnapshot(snapshot, action)) continue;
      pendingAction = action;
    }
  }

  return { snapshot, pendingAction };
}

export function parseTerminalRealtimeEvent(raw: unknown): TerminalRealtimeEvent | null {
  if (!isPlainObject(raw) || typeof raw.t !== "string") return null;

  switch (raw.t) {
    case "hello":
      return { t: "hello" };
    case "ping":
      return { t: "ping" };
    case "pong":
      return { t: "pong" };
    case "redraw":
      return { t: "redraw" };
    case "resize":
    case "reset":
    case "size": {
      if (!isIntInRange(raw.cols, TERMINAL_MIN_COLS, TERMINAL_MAX_COLS)) return null;
      if (!isIntInRange(raw.rows, TERMINAL_MIN_ROWS, TERMINAL_MAX_ROWS)) return null;
      return { t: raw.t, cols: raw.cols, rows: raw.rows };
    }
    case "mode": {
      if (typeof raw.mode !== "string" || !VALID_MODES.has(raw.mode)) return null;
      return { t: "mode", mode: raw.mode as TerminalMode };
    }
    case "ack": {
      if (typeof raw.n !== "number" || !Number.isInteger(raw.n) || raw.n < 0) return null;
      return { t: "ack", n: raw.n };
    }
    case "exit": {
      if (!isIntInRange(raw.code, -128, 255)) return null;
      return { t: "exit", code: raw.code };
    }
    default:
      return null;
  }
}

export function buildWaitingTerminalSnapshot(
  input: TerminalCardInput,
): { ok: true; snapshot: TerminalSnapshot } | { ok: false; error: string } {
  const raw: Record<string, unknown> = {
    v: 1,
    seq: 1,
    state: "waiting",
    mode: input.mode ?? "view",
    allowControl: input.allowControl ?? false,
    transport: input.transport ?? "iroh",
  };
  if (input.title !== undefined) raw.title = input.title;
  if (input.cwd !== undefined) raw.cwd = input.cwd;
  if (input.shell !== undefined) raw.shell = input.shell;
  if (input.cols !== undefined) raw.cols = input.cols;
  if (input.rows !== undefined) raw.rows = input.rows;
  if (input.idleTimeoutSec !== undefined) raw.idleTimeoutSec = input.idleTimeoutSec;
  if (input.expiresAt !== undefined) raw.expiresAt = input.expiresAt;

  const snapshot = parseTerminalSnapshot(raw);
  if (snapshot === null) {
    return { ok: false, error: "Invalid terminal card snapshot input" };
  }
  return { ok: true, snapshot };
}

export function buildTerminalClosedSnapshot(
  prev: TerminalSnapshot,
  state: TerminalTerminalState,
  exitCode?: number,
): TerminalSnapshot {
  const out: TerminalSnapshot = {
    v: 1,
    seq: prev.seq + 1,
    state,
    mode: "view",
    allowControl: prev.allowControl,
    transport: prev.transport,
  };
  if (prev.title !== undefined) out.title = prev.title;
  if (prev.cwd !== undefined) out.cwd = prev.cwd;
  if (prev.shell !== undefined) out.shell = prev.shell;
  if (prev.cols !== undefined) out.cols = prev.cols;
  if (prev.rows !== undefined) out.rows = prev.rows;
  if (prev.idleTimeoutSec !== undefined) out.idleTimeoutSec = prev.idleTimeoutSec;
  if (prev.expiresAt !== undefined) out.expiresAt = prev.expiresAt;
  if (state === "closed" && exitCode !== undefined) {
    if (!isIntInRange(exitCode, -128, 255)) {
      throw new RangeError(`exitCode must be an integer in -128..255 (got ${exitCode})`);
    }
    out.exitCode = exitCode;
  }
  return out;
}
