export const MAX_BOT_CONFIG_DOCUMENTS = 8;
export const MAX_BOT_CONFIG_ROUTINES = 12;
export const MAX_BOT_CONFIG_SETTINGS = 12;
export const MAX_BOT_CONFIG_COMMANDS = 20;
export const MAX_BOT_CONFIG_COMMAND_OPTIONS = 16;
export const MAX_BOT_CONFIG_PERMISSIONS = 20;
export const MAX_DOC_CONTENT_CODE_POINTS = 4_000;
export const MAX_ROUTINE_PROMPT_CODE_POINTS = 2_000;

const ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const BIDI_RE = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CTRL_SINGLE_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g;
const CTRL_MULTI_RE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u2028\u2029]/g;
const VALID_LAST_STATUSES = new Set(["ok", "no_reply", "error", "skipped_budget"]);

export type BotConfigDocument = {
  readonly id: string;
  readonly name: string;
  readonly rev: string;
  readonly editable: boolean;
  readonly content: string;
};

export type BotConfigRoutineScheduleSpec =
  | { readonly kind: "every"; readonly minutes: number }
  | {
      readonly kind: "daily";
      readonly days: "all" | "weekdays";
      readonly hour: number;
      readonly minute: number;
      readonly times?: { readonly hour: number; readonly minute: number }[];
      readonly tz: string;
    };

export type BotConfigRoutineLastStatus = "ok" | "no_reply" | "error" | "skipped_budget";

export type BotConfigRoutine = {
  readonly id: string;
  readonly label: string;
  readonly schedule?: string;
  readonly enabled: boolean;
  readonly canRunNow: boolean;
  readonly canEdit?: boolean;
  readonly canDelete?: boolean;
  readonly summary?: string;
  readonly rev?: string;
  readonly spec?: BotConfigRoutineScheduleSpec;
  readonly nextRunAt?: string;
  readonly lastRunAt?: string;
  readonly lastStatus?: BotConfigRoutineLastStatus;
  readonly lastError?: string;
  readonly failStreak?: number;
  readonly runs?: number;
};

export type BotConfigRoutineDetail = {
  readonly id: string;
  readonly rev: string;
  readonly prompt: string;
  readonly editable: boolean;
};

export type BotConfigPermission = {
  readonly id: string;
  readonly label: string;
  readonly grantedAt?: string;
};

export type BotConfigSetting = {
  readonly id: string;
  readonly label: string;
  readonly kind: "toggle" | "select";
  readonly value: boolean | string;
  readonly options?: string[];
  readonly optionLabels?: Record<string, string>;
};

export type BotConfigCommand = {
  readonly name: string;
  readonly description?: string;
  readonly args?: string;
  readonly options?: string[];
};

export type BotConfigSnapshot = {
  readonly v: 1;
  readonly seq: number;
  readonly state: "open" | "closed";
  readonly title: string;
  readonly notice?: string;
  readonly documents: BotConfigDocument[];
  readonly routines: BotConfigRoutine[];
  readonly routineDetail?: BotConfigRoutineDetail;
  readonly permissions?: BotConfigPermission[];
  readonly settings: BotConfigSetting[];
  readonly commands?: BotConfigCommand[];
};

export type BotConfigSnapshotInput = {
  readonly title?: string;
  readonly state?: "open" | "closed";
  readonly notice?: string;
  readonly documents?: readonly BotConfigDocument[];
  readonly routines?: readonly BotConfigRoutine[];
  readonly routineDetail?: BotConfigRoutineDetail;
  readonly permissions?: readonly BotConfigPermission[];
  readonly settings?: readonly BotConfigSetting[];
  readonly commands?: readonly BotConfigCommand[];
};

export type BotConfigAction =
  | {
      readonly action: "update_document";
      readonly seq: number;
      readonly id: string;
      readonly baseRev: string;
      readonly content: string;
    }
  | {
      readonly action: "toggle_routine";
      readonly seq: number;
      readonly id: string;
      readonly enabled: boolean;
    }
  | { readonly action: "run_routine"; readonly seq: number; readonly id: string }
  | { readonly action: "open_routine"; readonly seq: number; readonly id: string }
  | {
      readonly action: "update_routine";
      readonly seq: number;
      readonly id: string;
      readonly baseRev: string;
      readonly prompt?: string;
      readonly spec?: BotConfigRoutineScheduleSpec;
    }
  | { readonly action: "delete_routine"; readonly seq: number; readonly id: string }
  | { readonly action: "revoke_permission"; readonly seq: number; readonly id: string }
  | {
      readonly action: "set_setting";
      readonly seq: number;
      readonly id: string;
      readonly value: boolean | string;
    }
  | { readonly action: "close"; readonly seq: number };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function isAbsent(v: unknown): v is undefined | null {
  return v === undefined || v === null;
}

export function sanitizeBotConfigText(
  value: unknown,
  opts: { min?: number; max: number; multiline?: boolean },
): string | null {
  if (typeof value !== "string") return null;
  const min = opts.min ?? 1;
  let s = opts.multiline ? value.toWellFormed().replace(/\r\n?/g, "\n") : value.toWellFormed();
  s = s.replace(opts.multiline ? CTRL_MULTI_RE : CTRL_SINGLE_RE, "").replace(BIDI_RE, "");
  if (!opts.multiline) s = s.trim();
  const len = Array.from(s).length;
  if (len < min || len > opts.max) return null;
  return s;
}

export function validateRoutineScheduleSpec(raw: unknown): BotConfigRoutineScheduleSpec | null {
  if (!isPlainObject(raw)) return null;
  if (raw.kind === "every") {
    if (typeof raw.minutes !== "number" || !Number.isInteger(raw.minutes) || raw.minutes < 15) {
      return null;
    }
    return { kind: "every", minutes: raw.minutes };
  }
  if (raw.kind === "daily") {
    if (raw.days !== "all" && raw.days !== "weekdays") return null;
    const tz = sanitizeBotConfigText(raw.tz, { min: 1, max: 64 });
    if (!tz) return null;
    if (raw.times !== undefined) {
      if (!Array.isArray(raw.times) || raw.times.length < 1 || raw.times.length > 6) return null;
      const seen = new Set<string>();
      const normalized: Array<{ hour: number; minute: number }> = [];
      for (const item of raw.times) {
        if (!isPlainObject(item)) return null;
        if (typeof item.hour !== "number" || !Number.isInteger(item.hour) || item.hour < 0 || item.hour > 23) {
          return null;
        }
        if (typeof item.minute !== "number" || !Number.isInteger(item.minute) || item.minute < 0 || item.minute > 59) {
          return null;
        }
        const key = `${item.hour}:${item.minute}`;
        if (!seen.has(key)) {
          seen.add(key);
          normalized.push({ hour: item.hour, minute: item.minute });
        }
      }
      normalized.sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
      const first = normalized[0]!;
      return {
        kind: "daily",
        days: raw.days,
        hour: first.hour,
        minute: first.minute,
        ...(normalized.length > 1 ? { times: normalized } : {}),
        tz,
      };
    }
    if (typeof raw.hour !== "number" || !Number.isInteger(raw.hour) || raw.hour < 0 || raw.hour > 23) {
      return null;
    }
    if (typeof raw.minute !== "number" || !Number.isInteger(raw.minute) || raw.minute < 0 || raw.minute > 59) {
      return null;
    }
    return { kind: "daily", days: raw.days, hour: raw.hour, minute: raw.minute, tz };
  }
  return null;
}

export function parseBotConfigSnapshot(raw: unknown): BotConfigSnapshot | null {
  if (!isPlainObject(raw)) return null;
  if (raw.v !== 1) return null;
  if (typeof raw.seq !== "number" || !Number.isInteger(raw.seq) || raw.seq < 1) return null;
  if (raw.state !== "open" && raw.state !== "closed") return null;

  const title = sanitizeBotConfigText(raw.title, { min: 1, max: 80 });
  if (title === null) return null;

  let notice: string | undefined;
  if (!isAbsent(raw.notice)) {
    const cleaned = sanitizeBotConfigText(raw.notice, { min: 1, max: 200 });
    if (cleaned === null) return null;
    notice = cleaned;
  }

  const documents: BotConfigDocument[] = [];
  if (!isAbsent(raw.documents)) {
    if (!Array.isArray(raw.documents) || raw.documents.length > MAX_BOT_CONFIG_DOCUMENTS) return null;
    const seen = new Set<string>();
    for (const d of raw.documents) {
      if (!isPlainObject(d)) return null;
      if (typeof d.id !== "string" || !ID_RE.test(d.id) || seen.has(d.id)) return null;
      seen.add(d.id);
      const name = sanitizeBotConfigText(d.name, { min: 1, max: 60 });
      const rev = sanitizeBotConfigText(d.rev, { min: 1, max: 32 });
      const content = sanitizeBotConfigText(d.content, {
        min: 0,
        max: MAX_DOC_CONTENT_CODE_POINTS,
        multiline: true,
      });
      if (name === null || rev === null || content === null) return null;
      let editable = false;
      if (!isAbsent(d.editable)) {
        if (typeof d.editable !== "boolean") return null;
        editable = d.editable;
      }
      documents.push({ id: d.id, name, rev, editable, content });
    }
  }

  const routines: BotConfigRoutine[] = [];
  if (!isAbsent(raw.routines)) {
    if (!Array.isArray(raw.routines) || raw.routines.length > MAX_BOT_CONFIG_ROUTINES) return null;
    const seen = new Set<string>();
    for (const r of raw.routines) {
      if (!isPlainObject(r)) return null;
      if (typeof r.id !== "string" || !ID_RE.test(r.id) || seen.has(r.id)) return null;
      seen.add(r.id);
      const label = sanitizeBotConfigText(r.label, { min: 1, max: 60 });
      if (label === null || typeof r.enabled !== "boolean") return null;
      let schedule: string | undefined;
      if (!isAbsent(r.schedule)) {
        const cleaned = sanitizeBotConfigText(r.schedule, { min: 1, max: 60 });
        if (cleaned === null) return null;
        schedule = cleaned;
      }
      let canRunNow = false;
      if (!isAbsent(r.canRunNow)) {
        if (typeof r.canRunNow !== "boolean") return null;
        canRunNow = r.canRunNow;
      }
      let canEdit: boolean | undefined;
      if (!isAbsent(r.canEdit)) {
        if (typeof r.canEdit !== "boolean") return null;
        canEdit = r.canEdit;
      }
      let canDelete: boolean | undefined;
      if (!isAbsent(r.canDelete)) {
        if (typeof r.canDelete !== "boolean") return null;
        canDelete = r.canDelete;
      }
      let summary: string | undefined;
      if (!isAbsent(r.summary)) {
        const cleaned = sanitizeBotConfigText(r.summary, { min: 1, max: 120 });
        if (cleaned === null) return null;
        summary = cleaned;
      }
      let rev: string | undefined;
      if (!isAbsent(r.rev)) {
        const cleaned = sanitizeBotConfigText(r.rev, { min: 1, max: 32 });
        if (cleaned === null) return null;
        rev = cleaned;
      }
      let spec: BotConfigRoutineScheduleSpec | undefined;
      if (!isAbsent(r.spec)) {
        const validated = validateRoutineScheduleSpec(r.spec);
        if (!validated) return null;
        spec = validated;
      }
      let nextRunAt: string | undefined;
      if (!isAbsent(r.nextRunAt)) {
        const cleaned = sanitizeBotConfigText(r.nextRunAt, { min: 1, max: 40 });
        if (cleaned === null) return null;
        nextRunAt = cleaned;
      }
      let lastRunAt: string | undefined;
      if (!isAbsent(r.lastRunAt)) {
        const cleaned = sanitizeBotConfigText(r.lastRunAt, { min: 1, max: 40 });
        if (cleaned === null) return null;
        lastRunAt = cleaned;
      }
      let lastStatus: BotConfigRoutineLastStatus | undefined;
      if (!isAbsent(r.lastStatus)) {
        if (typeof r.lastStatus !== "string" || !VALID_LAST_STATUSES.has(r.lastStatus)) return null;
        lastStatus = r.lastStatus as BotConfigRoutineLastStatus;
      }
      let lastError: string | undefined;
      if (!isAbsent(r.lastError)) {
        const cleaned = sanitizeBotConfigText(r.lastError, { min: 1, max: 160 });
        if (cleaned === null) return null;
        lastError = cleaned;
      }
      let failStreak: number | undefined;
      if (!isAbsent(r.failStreak)) {
        if (typeof r.failStreak !== "number" || !Number.isInteger(r.failStreak) || r.failStreak < 0) return null;
        failStreak = r.failStreak;
      }
      let runs: number | undefined;
      if (!isAbsent(r.runs)) {
        if (typeof r.runs !== "number" || !Number.isInteger(r.runs) || r.runs < 0) return null;
        runs = r.runs;
      }

      routines.push({
        id: r.id,
        label,
        ...(schedule !== undefined ? { schedule } : {}),
        enabled: r.enabled,
        canRunNow,
        ...(canEdit !== undefined ? { canEdit } : {}),
        ...(canDelete !== undefined ? { canDelete } : {}),
        ...(summary !== undefined ? { summary } : {}),
        ...(rev !== undefined ? { rev } : {}),
        ...(spec !== undefined ? { spec } : {}),
        ...(nextRunAt !== undefined ? { nextRunAt } : {}),
        ...(lastRunAt !== undefined ? { lastRunAt } : {}),
        ...(lastStatus !== undefined ? { lastStatus } : {}),
        ...(lastError !== undefined ? { lastError } : {}),
        ...(failStreak !== undefined ? { failStreak } : {}),
        ...(runs !== undefined ? { runs } : {}),
      });
    }
  }

  let routineDetail: BotConfigRoutineDetail | undefined;
  if (!isAbsent(raw.routineDetail)) {
    if (!isPlainObject(raw.routineDetail)) return null;
    const d = raw.routineDetail;
    if (typeof d.id !== "string" || !ID_RE.test(d.id)) return null;
    const rev = sanitizeBotConfigText(d.rev, { min: 1, max: 32 });
    const prompt = sanitizeBotConfigText(d.prompt, {
      min: 0,
      max: MAX_ROUTINE_PROMPT_CODE_POINTS,
      multiline: true,
    });
    if (rev === null || prompt === null || typeof d.editable !== "boolean") return null;
    routineDetail = { id: d.id, rev, prompt, editable: d.editable };
  }

  const permissions: BotConfigPermission[] = [];
  if (!isAbsent(raw.permissions)) {
    if (!Array.isArray(raw.permissions) || raw.permissions.length > MAX_BOT_CONFIG_PERMISSIONS) return null;
    const seen = new Set<string>();
    for (const p of raw.permissions) {
      if (!isPlainObject(p)) return null;
      if (typeof p.id !== "string" || !ID_RE.test(p.id) || seen.has(p.id)) return null;
      seen.add(p.id);
      const label = sanitizeBotConfigText(p.label, { min: 1, max: 60 });
      if (label === null) return null;
      let grantedAt: string | undefined;
      if (!isAbsent(p.grantedAt)) {
        const cleaned = sanitizeBotConfigText(p.grantedAt, { min: 1, max: 40 });
        if (cleaned === null) return null;
        grantedAt = cleaned;
      }
      permissions.push({ id: p.id, label, ...(grantedAt !== undefined ? { grantedAt } : {}) });
    }
  }

  const settings: BotConfigSetting[] = [];
  if (!isAbsent(raw.settings)) {
    if (!Array.isArray(raw.settings) || raw.settings.length > MAX_BOT_CONFIG_SETTINGS) return null;
    const seen = new Set<string>();
    for (const s of raw.settings) {
      if (!isPlainObject(s)) return null;
      if (typeof s.id !== "string" || !ID_RE.test(s.id) || seen.has(s.id)) return null;
      seen.add(s.id);
      const label = sanitizeBotConfigText(s.label, { min: 1, max: 60 });
      if (label === null) return null;
      if (s.kind === "toggle") {
        if (typeof s.value !== "boolean" || !isAbsent(s.options)) return null;
        settings.push({ id: s.id, label, kind: "toggle", value: s.value });
      } else if (s.kind === "select") {
        if (!Array.isArray(s.options) || s.options.length < 2 || s.options.length > 8) return null;
        const opts: string[] = [];
        const optSet = new Set<string>();
        for (const o of s.options) {
          const clean = sanitizeBotConfigText(o, { min: 1, max: 40 });
          if (clean === null || optSet.has(clean)) return null;
          optSet.add(clean);
          opts.push(clean);
        }
        const val = sanitizeBotConfigText(s.value, { min: 1, max: 40 });
        if (val === null || !optSet.has(val)) return null;
        let optionLabels: Record<string, string> | undefined;
        if (!isAbsent(s.optionLabels) && isPlainObject(s.optionLabels)) {
          const labels: Record<string, string> = {};
          for (const opt of opts) {
            const rawLbl = s.optionLabels[opt];
            if (typeof rawLbl === "string") {
              const cleanLbl = sanitizeBotConfigText(rawLbl, { min: 1, max: 60 });
              if (cleanLbl !== null) labels[opt] = cleanLbl;
            }
          }
          if (Object.keys(labels).length > 0) optionLabels = labels;
        }
        settings.push({
          id: s.id,
          label,
          kind: "select",
          value: val,
          options: opts,
          ...(optionLabels !== undefined ? { optionLabels } : {}),
        });
      } else {
        return null;
      }
    }
  }

  const commands: BotConfigCommand[] = [];
  if (!isAbsent(raw.commands)) {
    if (!Array.isArray(raw.commands) || raw.commands.length > MAX_BOT_CONFIG_COMMANDS) return null;
    const seen = new Set<string>();
    for (const c of raw.commands) {
      if (!isPlainObject(c)) return null;
      if (typeof c.name !== "string" || !ID_RE.test(c.name)) return null;
      const lowerName = c.name.toLowerCase();
      if (seen.has(lowerName)) return null;
      seen.add(lowerName);

      let description: string | undefined;
      if (!isAbsent(c.description)) {
        const desc = sanitizeBotConfigText(c.description, { min: 0, max: 100 });
        if (desc === null) return null;
        if (desc.length > 0) description = desc;
      }
      let args: string | undefined;
      if (!isAbsent(c.args)) {
        const cleaned = sanitizeBotConfigText(c.args, { min: 1, max: 60 });
        if (cleaned === null) return null;
        args = cleaned;
      }
      let options: string[] | undefined;
      if (!isAbsent(c.options)) {
        if (!Array.isArray(c.options) || c.options.length > MAX_BOT_CONFIG_COMMAND_OPTIONS) return null;
        const opts: string[] = [];
        const optSet = new Set<string>();
        for (const o of c.options) {
          const clean = sanitizeBotConfigText(o, { min: 1, max: 40 });
          if (clean === null || optSet.has(clean.toLowerCase())) return null;
          optSet.add(clean.toLowerCase());
          opts.push(clean);
        }
        if (opts.length > 0) options = opts;
      }
      commands.push({
        name: c.name,
        ...(description !== undefined ? { description } : {}),
        ...(args !== undefined ? { args } : {}),
        ...(options !== undefined ? { options } : {}),
      });
    }
  }

  return {
    v: 1,
    seq: raw.seq,
    state: raw.state,
    title,
    ...(notice !== undefined ? { notice } : {}),
    documents,
    routines,
    ...(routineDetail !== undefined ? { routineDetail } : {}),
    ...(permissions.length > 0 ? { permissions } : {}),
    settings,
    ...(commands.length > 0 ? { commands } : {}),
  };
}

export function parseIncomingBotConfigAction(
  payload: unknown,
  snapshot: BotConfigSnapshot,
): BotConfigAction | null {
  if (!isPlainObject(payload) || snapshot.state !== "open") return null;
  if (payload.v !== 1 || payload.seq !== snapshot.seq) return null;
  if (payload.action === "close") return { action: "close", seq: snapshot.seq };
  if (typeof payload.id !== "string" || !ID_RE.test(payload.id)) return null;

  if (payload.action === "update_document") {
    const doc = snapshot.documents.find((d) => d.id === payload.id);
    if (!doc || !doc.editable) return null;
    const baseRev = sanitizeBotConfigText(payload.baseRev, { min: 1, max: 32 });
    const content = sanitizeBotConfigText(payload.content, {
      min: 0,
      max: MAX_DOC_CONTENT_CODE_POINTS,
      multiline: true,
    });
    if (baseRev === null || content === null) return null;
    return { action: "update_document", seq: snapshot.seq, id: payload.id, baseRev, content };
  }
  if (payload.action === "toggle_routine") {
    const r = snapshot.routines.find((item) => item.id === payload.id);
    if (!r || typeof payload.enabled !== "boolean") return null;
    return { action: "toggle_routine", seq: snapshot.seq, id: payload.id, enabled: payload.enabled };
  }
  if (payload.action === "run_routine") {
    const r = snapshot.routines.find((item) => item.id === payload.id);
    if (!r || !r.canRunNow) return null;
    return { action: "run_routine", seq: snapshot.seq, id: payload.id };
  }
  if (payload.action === "open_routine") {
    const r = snapshot.routines.find((item) => item.id === payload.id);
    if (!r) return null;
    return { action: "open_routine", seq: snapshot.seq, id: payload.id };
  }
  if (payload.action === "update_routine") {
    const r = snapshot.routines.find((item) => item.id === payload.id);
    if (!r || !r.canEdit) return null;
    const baseRev = sanitizeBotConfigText(payload.baseRev, { min: 1, max: 32 });
    if (baseRev === null) return null;
    const prompt = !isAbsent(payload.prompt)
      ? sanitizeBotConfigText(payload.prompt, {
          min: 1,
          max: MAX_ROUTINE_PROMPT_CODE_POINTS,
          multiline: true,
        })
      : undefined;
    if (!isAbsent(payload.prompt) && prompt === null) return null;
    const spec = !isAbsent(payload.spec) ? validateRoutineScheduleSpec(payload.spec) : undefined;
    if (!isAbsent(payload.spec) && spec === null) return null;
    if (prompt === undefined && spec === undefined) return null;
    return {
      action: "update_routine",
      seq: snapshot.seq,
      id: payload.id,
      baseRev,
      ...(prompt !== undefined ? { prompt: prompt! } : {}),
      ...(spec !== undefined ? { spec: spec! } : {}),
    };
  }
  if (payload.action === "delete_routine") {
    const r = snapshot.routines.find((item) => item.id === payload.id);
    if (!r || !r.canDelete) return null;
    return { action: "delete_routine", seq: snapshot.seq, id: payload.id };
  }
  if (payload.action === "revoke_permission") {
    const p = snapshot.permissions?.find((item) => item.id === payload.id);
    if (!p) return null;
    return { action: "revoke_permission", seq: snapshot.seq, id: payload.id };
  }
  if (payload.action === "set_setting") {
    const s = snapshot.settings.find((item) => item.id === payload.id);
    if (!s) return null;
    if (s.kind === "toggle" && typeof payload.value === "boolean") {
      return { action: "set_setting", seq: snapshot.seq, id: payload.id, value: payload.value };
    }
    if (s.kind === "select" && typeof payload.value === "string" && s.options?.includes(payload.value)) {
      return { action: "set_setting", seq: snapshot.seq, id: payload.id, value: payload.value };
    }
  }
  return null;
}

export function reduceBotConfigUpdates(
  updates: ReadonlyArray<{ payload?: unknown }>,
): { snapshot: BotConfigSnapshot | null; pendingAction: BotConfigAction | null } {
  let snapshot: BotConfigSnapshot | null = null;
  let pendingAction: BotConfigAction | null = null;
  if (!Array.isArray(updates)) return { snapshot, pendingAction };

  for (const update of updates) {
    const payload = update?.payload;
    if (!isPlainObject(payload)) continue;
    if (snapshot && snapshot.state === "closed") break;

    if (typeof payload.action === "string") {
      if (!snapshot || snapshot.state !== "open" || pendingAction !== null) continue;
      const valid = parseIncomingBotConfigAction(payload, snapshot);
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
