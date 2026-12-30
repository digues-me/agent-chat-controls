import { codePointLength } from "./text.ts";

const ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const VALID_STATES = new Set(["open", "answered", "cancelled", "expired"]);
const TERMINAL_STATES = new Set(["answered", "cancelled", "expired"]);
const VALID_KINDS = new Set(["question", "approval"]);
const VALID_SELECTIONS = new Set(["single", "multiple"]);
const VALID_STYLES = new Set(["default", "primary", "destructive"]);

export const MAX_BATCH_QUESTIONS = 4;
export const MIN_BATCH_QUESTIONS = 2;
export const MAX_DETAILS_CODE_POINTS = 4000;
export const MAX_SINGLE_TEXT_CODE_POINTS = 500;
export const MAX_BATCH_TEXT_CODE_POINTS = 200;

const BIDI_RE = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CTRL_SINGLE_RE = /[\u0000-\u001F\u007F-\u009F]/g;
const CTRL_MULTI_RE = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g;

export type AskState = "open" | "answered" | "cancelled" | "expired";
export type AskKind = "question" | "approval";
export type AskSelection = "single" | "multiple";
export type AskOptionStyle = "default" | "primary" | "destructive";

export interface AskOption {
  id: string;
  label: string;
  description?: string;
  style: AskOptionStyle;
}

export interface AskAnswer {
  options: string[];
  text?: string;
}

export interface AskBatchQuestion {
  id: string;
  title?: string;
  prompt: string;
  details?: string;
  selection: AskSelection;
  options: AskOption[];
  allowFreeText: boolean;
}

export interface AskBatchAnswer {
  id: string;
  options: string[];
  text?: string;
}

export interface AskSnapshot {
  v: 1;
  seq: number;
  state: AskState;
  kind: AskKind;
  title?: string;
  prompt?: string;
  details?: string;
  selection?: AskSelection;
  options?: AskOption[];
  allowFreeText?: boolean;
  answer?: AskAnswer;
  questions?: AskBatchQuestion[];
  answers?: AskBatchAnswer[];
}

export interface AskAction {
  action: "answer" | "dismiss";
  options?: string[];
  text?: string;
  seq?: number;
  answers?: AskBatchAnswer[];
}

export interface AskReducedState {
  snapshot: AskSnapshot | null;
  pendingAction: AskAction | null;
}

export interface AskOptionInput {
  id: string;
  label: string;
  description?: string;
  style?: AskOptionStyle;
}

export interface QuestionCardInput {
  title?: string;
  prompt: string;
  details?: string;
  selection?: AskSelection;
  options: AskOptionInput[];
  allowFreeText?: boolean;
}

export interface BatchQuestionItemInput {
  id: string;
  title?: string;
  prompt: string;
  details?: string;
  selection?: AskSelection;
  options: AskOptionInput[];
  allowFreeText?: boolean;
}

export interface BatchQuestionCardInput {
  title?: string;
  questions: BatchQuestionItemInput[];
}

export interface ApprovalCardInput {
  title: string;
  prompt: string;
  details: string;
  approveLabel?: string;
  allowAlwaysLabel?: string;
  denyLabel?: string;
}

export type TerminalOutcome =
  | { state: "answered"; options?: string[]; text?: string; answers?: AskBatchAnswer[] }
  | { state: "cancelled" }
  | { state: "expired" };

export function sanitizeText(
  value: unknown,
  opts: { maxCodePoints: number; multiline?: boolean },
): string | null {
  if (typeof value !== "string") return null;
  let cleaned = value.replace(BIDI_RE, "");
  cleaned = cleaned.replace(opts.multiline ? CTRL_MULTI_RE : CTRL_SINGLE_RE, "");
  cleaned = cleaned.trim();
  const len = codePointLength(cleaned);
  if (len < 1 || len > opts.maxCodePoints) return null;
  return cleaned;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isAbsent(v: unknown): v is undefined | null {
  return v === undefined || v === null;
}

function parseOptionalText(
  value: unknown,
  opts: { maxCodePoints: number; multiline?: boolean },
): { ok: true; value: string | null } | { ok: false; value: null } {
  if (isAbsent(value)) return { ok: true, value: null };
  const s = sanitizeText(value, opts);
  if (s === null) return { ok: false, value: null };
  return { ok: true, value: s };
}

function parseOptionIds(
  raw: unknown,
  validIds: Set<string>,
  selection: AskSelection,
): { ok: true; value: string[] } | { ok: false; value: [] } {
  if (isAbsent(raw)) return { ok: true, value: [] };
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 8) {
    return { ok: false, value: [] };
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !ID_RE.test(item)) return { ok: false, value: [] };
    if (!validIds.has(item) || seen.has(item)) return { ok: false, value: [] };
    seen.add(item);
    out.push(item);
  }
  if (selection === "single" && out.length > 1) return { ok: false, value: [] };
  return { ok: true, value: out };
}

function parseOptions(rawOptions: unknown): { options: AskOption[]; validIds: Set<string> } | null {
  if (!Array.isArray(rawOptions) || rawOptions.length < 1 || rawOptions.length > 8) {
    return null;
  }
  const options: AskOption[] = [];
  const validIds = new Set<string>();
  for (const rawOpt of rawOptions) {
    if (!isPlainObject(rawOpt)) return null;
    if (typeof rawOpt.id !== "string" || !ID_RE.test(rawOpt.id) || validIds.has(rawOpt.id)) {
      return null;
    }
    const label = sanitizeText(rawOpt.label, { maxCodePoints: 60, multiline: false });
    if (label === null) return null;
    const description = parseOptionalText(rawOpt.description, { maxCodePoints: 120, multiline: false });
    if (!description.ok) return null;
    const style = isAbsent(rawOpt.style) ? "default" : rawOpt.style;
    if (typeof style !== "string" || !VALID_STYLES.has(style)) return null;

    validIds.add(rawOpt.id);
    const opt: AskOption = { id: rawOpt.id, label, style: style as AskOptionStyle };
    if (description.value !== null) opt.description = description.value;
    options.push(opt);
  }
  return { options, validIds };
}

function parseBatchQuestion(rawQ: unknown, seenQuestionIds: Set<string>): AskBatchQuestion | null {
  if (!isPlainObject(rawQ)) return null;
  if (typeof rawQ.id !== "string" || !ID_RE.test(rawQ.id) || seenQuestionIds.has(rawQ.id)) {
    return null;
  }
  const title = parseOptionalText(rawQ.title, { maxCodePoints: 80, multiline: false });
  if (!title.ok) return null;

  const prompt = sanitizeText(rawQ.prompt, { maxCodePoints: 500, multiline: true });
  if (prompt === null) return null;

  const details = parseOptionalText(rawQ.details, { maxCodePoints: MAX_DETAILS_CODE_POINTS, multiline: true });
  if (!details.ok) return null;

  const selection = isAbsent(rawQ.selection) ? "single" : rawQ.selection;
  if (typeof selection !== "string" || !VALID_SELECTIONS.has(selection)) return null;

  const allowFreeText = isAbsent(rawQ.allowFreeText) ? false : rawQ.allowFreeText;
  if (typeof allowFreeText !== "boolean") return null;

  const parsedOpts = parseOptions(rawQ.options);
  if (!parsedOpts) return null;

  seenQuestionIds.add(rawQ.id);
  const question: AskBatchQuestion = {
    id: rawQ.id,
    prompt,
    selection: selection as AskSelection,
    options: parsedOpts.options,
    allowFreeText,
  };
  if (title.value !== null) question.title = title.value;
  if (details.value !== null) question.details = details.value;
  return question;
}

function parseBatchAnswers(rawAnswers: unknown, questions: AskBatchQuestion[]): AskBatchAnswer[] | null {
  if (!Array.isArray(rawAnswers) || rawAnswers.length !== questions.length) {
    return null;
  }
  const byId = new Map(questions.map((q) => [q.id, q]));
  const seen = new Set<string>();
  const out: AskBatchAnswer[] = [];

  for (const rawItem of rawAnswers) {
    if (!isPlainObject(rawItem)) return null;
    if (typeof rawItem.id !== "string" || !byId.has(rawItem.id) || seen.has(rawItem.id)) {
      return null;
    }
    const q = byId.get(rawItem.id)!;
    const validIds = new Set(q.options.map((o) => o.id));
    const optIds = parseOptionIds(rawItem.options, validIds, q.selection);
    if (!optIds.ok) return null;

    const text = parseOptionalText(rawItem.text, {
      maxCodePoints: MAX_BATCH_TEXT_CODE_POINTS,
      multiline: true,
    });
    if (!text.ok) return null;
    if (text.value !== null && !q.allowFreeText) return null;
    if (optIds.value.length === 0 && text.value === null) return null;

    seen.add(rawItem.id);
    const normalized: AskBatchAnswer = { id: rawItem.id, options: optIds.value };
    if (text.value !== null) normalized.text = text.value;
    out.push(normalized);
  }

  return seen.size === questions.length ? out : null;
}

export function validateSnapshot(payload: unknown): AskSnapshot | null {
  if (!isPlainObject(payload)) return null;
  if (payload.v !== 1) return null;
  if (typeof payload.seq !== "number" || !Number.isInteger(payload.seq) || payload.seq < 1) return null;
  if (typeof payload.state !== "string" || !VALID_STATES.has(payload.state)) return null;

  const kind = isAbsent(payload.kind) ? "question" : payload.kind;
  if (typeof kind !== "string" || !VALID_KINDS.has(kind)) return null;

  const title = parseOptionalText(payload.title, { maxCodePoints: 80, multiline: false });
  if (!title.ok) return null;

  if (!isAbsent(payload.questions)) {
    if (kind !== "question") return null;
    if (
      !isAbsent(payload.prompt) ||
      !isAbsent(payload.details) ||
      !isAbsent(payload.selection) ||
      !isAbsent(payload.options) ||
      !isAbsent(payload.allowFreeText) ||
      !isAbsent(payload.answer)
    ) {
      return null;
    }
    if (
      !Array.isArray(payload.questions) ||
      payload.questions.length < MIN_BATCH_QUESTIONS ||
      payload.questions.length > MAX_BATCH_QUESTIONS
    ) {
      return null;
    }

    const questions: AskBatchQuestion[] = [];
    const seenQIds = new Set<string>();
    for (const rawQ of payload.questions) {
      const q = parseBatchQuestion(rawQ, seenQIds);
      if (!q) return null;
      questions.push(q);
    }

    let answers: AskBatchAnswer[] | null = null;
    if (payload.state === "answered") {
      answers = parseBatchAnswers(payload.answers, questions);
      if (!answers) return null;
    } else if (!isAbsent(payload.answers)) {
      return null;
    }

    const normalized: AskSnapshot = {
      v: 1,
      seq: payload.seq,
      state: payload.state as AskState,
      kind: "question",
      questions,
    };
    if (title.value !== null) normalized.title = title.value;
    if (answers !== null) normalized.answers = answers;
    return normalized;
  }

  if (!isAbsent(payload.answers)) return null;

  const selection = isAbsent(payload.selection) ? "single" : payload.selection;
  if (typeof selection !== "string" || !VALID_SELECTIONS.has(selection)) return null;
  if (kind === "approval" && selection === "multiple") return null;

  const prompt = sanitizeText(payload.prompt, { maxCodePoints: 500, multiline: true });
  if (prompt === null) return null;

  const details = parseOptionalText(payload.details, { maxCodePoints: MAX_DETAILS_CODE_POINTS, multiline: true });
  if (!details.ok) return null;

  const allowFreeText = isAbsent(payload.allowFreeText) ? false : payload.allowFreeText;
  if (typeof allowFreeText !== "boolean") return null;

  const parsedOpts = parseOptions(payload.options);
  if (!parsedOpts) return null;

  let answer: AskAnswer | null = null;
  if (payload.state === "answered") {
    if (!isPlainObject(payload.answer)) return null;
    const optIds = parseOptionIds(payload.answer.options, parsedOpts.validIds, selection as AskSelection);
    if (!optIds.ok) return null;
    const text = parseOptionalText(payload.answer.text, {
      maxCodePoints: MAX_SINGLE_TEXT_CODE_POINTS,
      multiline: true,
    });
    if (!text.ok) return null;
    if (optIds.value.length === 0 && text.value === null) return null;
    answer = { options: optIds.value };
    if (text.value !== null) answer.text = text.value;
  } else if (!isAbsent(payload.answer)) {
    return null;
  }

  const normalized: AskSnapshot = {
    v: 1,
    seq: payload.seq,
    state: payload.state as AskState,
    kind: kind as AskKind,
    prompt,
    selection: selection as AskSelection,
    options: parsedOpts.options,
    allowFreeText,
  };
  if (title.value !== null) normalized.title = title.value;
  if (details.value !== null) normalized.details = details.value;
  if (answer !== null) normalized.answer = answer;
  return normalized;
}

export function validateAction(payload: unknown, snapshot: AskSnapshot | null): AskAction | null {
  if (!isPlainObject(payload) || !snapshot || snapshot.state !== "open") return null;
  if (payload.v !== 1) return null;
  if (payload.action === "dismiss") {
    return { action: "dismiss" };
  }
  if (payload.action !== "answer") return null;

  if (Array.isArray(snapshot.questions)) {
    if (typeof payload.seq !== "number" || !Number.isInteger(payload.seq) || payload.seq !== snapshot.seq) return null;
    if (!isAbsent(payload.options) || !isAbsent(payload.text)) return null;
    const answers = parseBatchAnswers(payload.answers, snapshot.questions);
    if (!answers) return null;
    return { action: "answer", seq: payload.seq, answers };
  }

  if (!isAbsent(payload.answers)) return null;
  if (!isAbsent(payload.seq)) {
    if (typeof payload.seq !== "number" || !Number.isInteger(payload.seq) || payload.seq !== snapshot.seq) return null;
  }

  const validIds = new Set((snapshot.options ?? []).map((o) => o.id));
  const optIds = parseOptionIds(payload.options, validIds, snapshot.selection ?? "single");
  if (!optIds.ok) return null;

  const text = parseOptionalText(payload.text, {
    maxCodePoints: MAX_SINGLE_TEXT_CODE_POINTS,
    multiline: true,
  });
  if (!text.ok) return null;
  if (text.value !== null && !snapshot.allowFreeText) return null;
  if (optIds.value.length === 0 && text.value === null) return null;

  const normalized: AskAction = { action: "answer", options: optIds.value };
  if (text.value !== null) normalized.text = text.value;
  if (!isAbsent(payload.seq)) normalized.seq = payload.seq as number;
  return normalized;
}

function pendingActionToPayload(pending: AskAction): Record<string, unknown> {
  if (pending.action === "dismiss") {
    return { v: 1, action: "dismiss" };
  }
  if (Array.isArray(pending.answers)) {
    return {
      v: 1,
      action: "answer",
      seq: pending.seq,
      answers: pending.answers.map((a) => {
        const item: Record<string, unknown> = { id: a.id };
        if (a.options.length > 0) item.options = a.options;
        if (a.text !== undefined) item.text = a.text;
        return item;
      }),
    };
  }
  const out: Record<string, unknown> = { v: 1, action: "answer" };
  if (pending.options && pending.options.length > 0) out.options = pending.options;
  if (pending.text !== undefined) out.text = pending.text;
  if (pending.seq !== undefined) out.seq = pending.seq;
  return out;
}

export function reduceAskUpdates(updates: ReadonlyArray<{ payload?: unknown }>): AskReducedState {
  let snapshot: AskSnapshot | null = null;
  let pendingAction: AskAction | null = null;

  if (!Array.isArray(updates)) {
    return { snapshot, pendingAction };
  }

  for (const update of updates) {
    if (!isPlainObject(update) || !isPlainObject(update.payload)) continue;
    if (snapshot !== null && TERMINAL_STATES.has(snapshot.state)) break;

    const payload = update.payload;
    if (typeof payload.action === "string") {
      if (snapshot === null || snapshot.state !== "open" || pendingAction !== null) continue;
      const action = validateAction(payload, snapshot);
      if (action !== null) pendingAction = action;
      continue;
    }

    const candidate = validateSnapshot(payload);
    if (candidate === null) continue;
    if (snapshot !== null && candidate.seq <= snapshot.seq) continue;

    snapshot = candidate;
    if (candidate.state !== "open") {
      pendingAction = null;
    } else if (pendingAction !== null) {
      pendingAction = validateAction(pendingActionToPayload(pendingAction), candidate);
    }
  }

  return { snapshot, pendingAction };
}

export function buildTerminalSnapshot(
  openSnapshot: AskSnapshot,
  outcome: TerminalOutcome,
): AskSnapshot {
  if (Array.isArray(openSnapshot.questions)) {
    const raw: Record<string, unknown> = {
      v: 1,
      seq: openSnapshot.seq + 1,
      state: outcome.state,
      kind: "question",
      questions: openSnapshot.questions,
    };
    if (openSnapshot.title !== undefined) raw.title = openSnapshot.title;

    if (outcome.state === "answered") {
      raw.answers = (outcome.answers ?? []).map((a) => {
        const entry: Record<string, unknown> = { id: a.id };
        if (a.options.length > 0) entry.options = a.options;
        if (a.text !== undefined) entry.text = a.text;
        return entry;
      });
    }

    const validated = validateSnapshot(raw);
    if (!validated) {
      throw new Error(`Failed to construct valid batch terminal snapshot (${outcome.state})`);
    }
    return validated;
  }

  const raw: Record<string, unknown> = {
    v: 1,
    seq: openSnapshot.seq + 1,
    state: outcome.state,
    kind: openSnapshot.kind,
    prompt: openSnapshot.prompt,
    selection: openSnapshot.selection,
    options: openSnapshot.options,
    allowFreeText: openSnapshot.allowFreeText,
  };
  if (openSnapshot.title !== undefined) raw.title = openSnapshot.title;
  if (openSnapshot.details !== undefined) raw.details = openSnapshot.details;

  if (outcome.state === "answered") {
    const answer: Record<string, unknown> = {};
    if (outcome.options && outcome.options.length > 0) {
      answer.options = outcome.options;
    }
    if (outcome.text !== undefined) {
      answer.text = outcome.text;
    }
    raw.answer = answer;
  }

  const validated = validateSnapshot(raw);
  if (!validated) {
    throw new Error(`Failed to construct valid terminal snapshot (${outcome.state})`);
  }
  return validated;
}

export function parseIncomingAction(
  payload: unknown,
  storedOpenSnapshot: AskSnapshot,
): AskAction | null {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const record = payload as Record<string, unknown>;
  if (typeof record.action !== "string") {
    return null;
  }
  return validateAction(payload, storedOpenSnapshot);
}

export function snapshotToWirePayload(snapshot: AskSnapshot): Record<string, unknown> {
  if (Array.isArray(snapshot.questions)) {
    const wire: Record<string, unknown> = {
      v: snapshot.v,
      seq: snapshot.seq,
      state: snapshot.state,
      kind: snapshot.kind,
      questions: snapshot.questions,
    };
    if (snapshot.title !== undefined) wire.title = snapshot.title;
    if (snapshot.answers !== undefined) {
      wire.answers = snapshot.answers.map((a) => {
        const entry: Record<string, unknown> = { id: a.id };
        if (a.options.length > 0) entry.options = a.options;
        if (a.text !== undefined) entry.text = a.text;
        return entry;
      });
    }
    return wire;
  }

  const wire: Record<string, unknown> = {
    v: snapshot.v,
    seq: snapshot.seq,
    state: snapshot.state,
    kind: snapshot.kind,
    prompt: snapshot.prompt,
    selection: snapshot.selection,
    options: snapshot.options,
    allowFreeText: snapshot.allowFreeText,
  };
  if (snapshot.title !== undefined) wire.title = snapshot.title;
  if (snapshot.details !== undefined) wire.details = snapshot.details;
  if (snapshot.answer !== undefined) {
    const answer: Record<string, unknown> = {};
    if (snapshot.answer.options.length > 0) {
      answer.options = snapshot.answer.options;
    }
    if (snapshot.answer.text !== undefined) {
      answer.text = snapshot.answer.text;
    }
    wire.answer = answer;
  }
  return wire;
}
