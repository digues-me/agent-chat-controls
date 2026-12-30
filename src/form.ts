import { sanitizeText } from "./ask.ts";

const ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

const VALID_STATES = new Set(["open", "submitted", "cancelled", "expired"]);
const TERMINAL_STATES = new Set(["submitted", "cancelled", "expired"]);
const VALID_INPUT_HINTS = new Set(["email", "url", "phone"]);
const VALID_SELECTIONS = new Set(["single", "multiple"]);

export const MAX_FORM_FIELDS = 6;
export const MAX_FORM_TEXT_TOTAL_LENGTH = 1000;
export const MAX_FORM_NUMBER_ABS = 9007199254740991;

export type FormState = "open" | "submitted" | "cancelled" | "expired";
export type FormTerminalState = "submitted" | "cancelled" | "expired";
export type FormTextInputHint = "email" | "url" | "phone";
export type FormChoiceSelection = "single" | "multiple";

export type FormChoiceOption = {
  id: string;
  label: string;
  description?: string;
};

type FormFieldBase = {
  id: string;
  label: string;
  hint?: string;
  required: boolean;
  error?: string;
};

export type FormTextField = FormFieldBase & {
  kind: "text";
  multiline: boolean;
  maxLength: number;
  inputHint?: FormTextInputHint;
  default?: string;
};

export type FormNumberField = FormFieldBase & {
  kind: "number";
  min?: number;
  max?: number;
  step?: number;
  default?: number;
};

export type FormToggleField = FormFieldBase & {
  kind: "toggle";
  default: boolean;
};

export type FormChoiceField = FormFieldBase & {
  kind: "choice";
  options: FormChoiceOption[];
  selection: FormChoiceSelection;
  default?: string[];
};

export type FormDateField = FormFieldBase & {
  kind: "date";
  withTime: boolean;
  min?: string;
  max?: string;
  default?: string;
};

export type FormField =
  | FormTextField
  | FormNumberField
  | FormToggleField
  | FormChoiceField
  | FormDateField;

export type FormValue = string | number | boolean | string[];
export type FormValues = Record<string, FormValue>;

export type FormSnapshot = {
  v: 1;
  seq: number;
  state: FormState;
  title?: string;
  prompt?: string;
  fields: FormField[];
  submitLabel?: string;
  error?: string;
  values?: FormValues;
  expiresAt?: number;
};

export type FormAction =
  | { action: "submit"; baseSeq?: number; values: FormValues }
  | { action: "dismiss"; baseSeq?: number };

export interface FormReducedState {
  snapshot: FormSnapshot | null;
  pendingAction: FormAction | null;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isAbsent(v: unknown): v is undefined | null {
  return v === undefined || v === null;
}

function normalizeNumber(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  if (Math.abs(v) > MAX_FORM_NUMBER_ABS) return null;
  return Object.is(v, -0) ? 0 : v;
}

function matchesStep(value: number, step: number, base: number): boolean {
  const ratio = (value - base) / step;
  const rounded = Math.round(ratio);
  return Math.abs(ratio - rounded) <= 1e-9 * Math.max(1, Math.abs(ratio));
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function isValidFormDate(value: unknown, withTime: boolean): value is string {
  if (typeof value !== "string") return false;
  const match = (withTime ? DATETIME_RE : DATE_RE).exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || year > 9999) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > daysInMonth(year, month)) return false;
  if (withTime) {
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return false;
  }
  return true;
}

function parseChoiceSelection(
  raw: unknown,
  optionIds: ReadonlySet<string>,
  selection: FormChoiceSelection,
): string[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  if (selection === "single" && raw.length > 1) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !optionIds.has(item) || seen.has(item)) return null;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function parseField(raw: unknown, allowError: boolean): FormField | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== "string" || !ID_RE.test(raw.id)) return null;
  const label = sanitizeText(raw.label, { maxCodePoints: 60 });
  if (label === null) return null;

  let hint: string | undefined;
  if (!isAbsent(raw.hint)) {
    const cleaned = sanitizeText(raw.hint, { maxCodePoints: 120 });
    if (cleaned === null) return null;
    hint = cleaned;
  }

  let required = false;
  if (!isAbsent(raw.required)) {
    if (typeof raw.required !== "boolean") return null;
    required = raw.required;
  }

  let error: string | undefined;
  if (!isAbsent(raw.error)) {
    if (!allowError) return null;
    const cleaned = sanitizeText(raw.error, { maxCodePoints: 120 });
    if (cleaned === null) return null;
    error = cleaned;
  }

  const base: FormFieldBase = { id: raw.id, label, required };
  if (hint !== undefined) base.hint = hint;
  if (error !== undefined) base.error = error;

  switch (raw.kind) {
    case "text": {
      let multiline = false;
      if (!isAbsent(raw.multiline)) {
        if (typeof raw.multiline !== "boolean") return null;
        multiline = raw.multiline;
      }
      let maxLength = 200;
      if (!isAbsent(raw.maxLength)) {
        if (
          typeof raw.maxLength !== "number" ||
          !Number.isInteger(raw.maxLength) ||
          raw.maxLength < 1 ||
          raw.maxLength > 500
        ) {
          return null;
        }
        maxLength = raw.maxLength;
      }
      let inputHint: FormTextInputHint | undefined;
      if (!isAbsent(raw.inputHint)) {
        if (multiline || typeof raw.inputHint !== "string" || !VALID_INPUT_HINTS.has(raw.inputHint)) {
          return null;
        }
        inputHint = raw.inputHint as FormTextInputHint;
      }
      let def: string | undefined;
      if (!isAbsent(raw.default)) {
        const cleaned = sanitizeText(raw.default, { maxCodePoints: maxLength, multiline });
        if (cleaned === null) return null;
        def = cleaned;
      }
      const field: FormTextField = { ...base, kind: "text", multiline, maxLength };
      if (inputHint !== undefined) field.inputHint = inputHint;
      if (def !== undefined) field.default = def;
      return field;
    }

    case "number": {
      let min: number | undefined;
      if (!isAbsent(raw.min)) {
        const n = normalizeNumber(raw.min);
        if (n === null) return null;
        min = n;
      }
      let max: number | undefined;
      if (!isAbsent(raw.max)) {
        const n = normalizeNumber(raw.max);
        if (n === null) return null;
        max = n;
      }
      if (min !== undefined && max !== undefined && min > max) return null;

      let step: number | undefined;
      if (!isAbsent(raw.step)) {
        const n = normalizeNumber(raw.step);
        if (n === null || n <= 0) return null;
        step = n;
      }

      let def: number | undefined;
      if (!isAbsent(raw.default)) {
        const n = normalizeNumber(raw.default);
        if (n === null) return null;
        if (min !== undefined && n < min) return null;
        if (max !== undefined && n > max) return null;
        if (step !== undefined && !matchesStep(n, step, min ?? 0)) return null;
        def = n;
      }

      const field: FormNumberField = { ...base, kind: "number" };
      if (min !== undefined) field.min = min;
      if (max !== undefined) field.max = max;
      if (step !== undefined) field.step = step;
      if (def !== undefined) field.default = def;
      return field;
    }

    case "toggle": {
      let def = false;
      if (!isAbsent(raw.default)) {
        if (typeof raw.default !== "boolean") return null;
        def = raw.default;
      }
      return { ...base, kind: "toggle", default: def };
    }

    case "choice": {
      if (!Array.isArray(raw.options) || raw.options.length < 1 || raw.options.length > 12) {
        return null;
      }
      const optionIds = new Set<string>();
      const options: FormChoiceOption[] = [];
      for (const rawOpt of raw.options) {
        if (!isPlainObject(rawOpt)) return null;
        if (typeof rawOpt.id !== "string" || !ID_RE.test(rawOpt.id) || optionIds.has(rawOpt.id)) {
          return null;
        }
        const optLabel = sanitizeText(rawOpt.label, { maxCodePoints: 60 });
        if (optLabel === null) return null;
        let description: string | undefined;
        if (!isAbsent(rawOpt.description)) {
          const d = sanitizeText(rawOpt.description, { maxCodePoints: 120 });
          if (d === null) return null;
          description = d;
        }
        optionIds.add(rawOpt.id);
        const opt: FormChoiceOption = { id: rawOpt.id, label: optLabel };
        if (description !== undefined) opt.description = description;
        options.push(opt);
      }

      let selection: FormChoiceSelection = "single";
      if (!isAbsent(raw.selection)) {
        if (typeof raw.selection !== "string" || !VALID_SELECTIONS.has(raw.selection)) return null;
        selection = raw.selection as FormChoiceSelection;
      }

      let def: string[] | undefined;
      if (!isAbsent(raw.default)) {
        const parsed = parseChoiceSelection(raw.default, optionIds, selection);
        if (parsed === null) return null;
        def = parsed;
      }

      const field: FormChoiceField = { ...base, kind: "choice", options, selection };
      if (def !== undefined) field.default = def;
      return field;
    }

    case "date": {
      let withTime = false;
      if (!isAbsent(raw.withTime)) {
        if (typeof raw.withTime !== "boolean") return null;
        withTime = raw.withTime;
      }
      let min: string | undefined;
      if (!isAbsent(raw.min)) {
        if (!isValidFormDate(raw.min, withTime)) return null;
        min = raw.min;
      }
      let max: string | undefined;
      if (!isAbsent(raw.max)) {
        if (!isValidFormDate(raw.max, withTime)) return null;
        max = raw.max;
      }
      if (min !== undefined && max !== undefined && min > max) return null;

      let def: string | undefined;
      if (!isAbsent(raw.default)) {
        if (!isValidFormDate(raw.default, withTime)) return null;
        if (min !== undefined && raw.default < min) return null;
        if (max !== undefined && raw.default > max) return null;
        def = raw.default;
      }

      const field: FormDateField = { ...base, kind: "date", withTime };
      if (min !== undefined) field.min = min;
      if (max !== undefined) field.max = max;
      if (def !== undefined) field.default = def;
      return field;
    }

    default:
      return null;
  }
}

export function validateFormValues(
  fields: ReadonlyArray<FormField>,
  rawValues: unknown,
): FormValues | null {
  if (!isPlainObject(rawValues)) return null;

  const byId = new Map<string, FormField>();
  for (const field of fields) byId.set(field.id, field);

  for (const key of Object.keys(rawValues)) {
    if (!byId.has(key)) return null;
  }

  const out: FormValues = {};
  const setOut = (k: string, v: FormValue) => {
    Object.defineProperty(out, k, {
      value: v,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  };
  for (const field of fields) {
    const hasKey = Object.prototype.hasOwnProperty.call(rawValues, field.id);
    const raw = hasKey ? rawValues[field.id] : undefined;

    if (field.kind === "toggle") {
      if (typeof raw !== "boolean") return null;
      if (field.required && raw !== true) return null;
      setOut(field.id, raw);
      continue;
    }

    if (isAbsent(raw)) {
      if (field.required) return null;
      continue;
    }

    switch (field.kind) {
      case "text": {
        const cleaned = sanitizeText(raw, {
          maxCodePoints: field.maxLength,
          multiline: field.multiline,
        });
        if (cleaned === null) return null;
        setOut(field.id, cleaned);
        break;
      }
      case "number": {
        const n = normalizeNumber(raw);
        if (n === null) return null;
        if (field.min !== undefined && n < field.min) return null;
        if (field.max !== undefined && n > field.max) return null;
        if (field.step !== undefined && !matchesStep(n, field.step, field.min ?? 0)) return null;
        setOut(field.id, n);
        break;
      }
      case "choice": {
        const optionIds = new Set(field.options.map((o) => o.id));
        const parsed = parseChoiceSelection(raw, optionIds, field.selection);
        if (parsed === null) return null;
        setOut(field.id, parsed);
        break;
      }
      case "date": {
        if (!isValidFormDate(raw, field.withTime)) return null;
        if (field.min !== undefined && raw < field.min) return null;
        if (field.max !== undefined && raw > field.max) return null;
        setOut(field.id, raw);
        break;
      }
    }
  }

  return out;
}

export function parseFormSnapshot(payload: unknown): FormSnapshot | null {
  if (!isPlainObject(payload) || payload.v !== 1) return null;
  if ("action" in payload && !isAbsent(payload.action)) return null;
  if (typeof payload.seq !== "number" || !Number.isInteger(payload.seq) || payload.seq < 1) {
    return null;
  }
  if (typeof payload.state !== "string" || !VALID_STATES.has(payload.state)) return null;
  const state = payload.state as FormState;

  let title: string | undefined;
  if (!isAbsent(payload.title)) {
    const cleaned = sanitizeText(payload.title, { maxCodePoints: 80 });
    if (cleaned === null) return null;
    title = cleaned;
  }

  let prompt: string | undefined;
  if (!isAbsent(payload.prompt)) {
    const cleaned = sanitizeText(payload.prompt, { maxCodePoints: 500, multiline: true });
    if (cleaned === null) return null;
    prompt = cleaned;
  }

  if (title === undefined && prompt === undefined) return null;

  if (
    !Array.isArray(payload.fields) ||
    payload.fields.length < 1 ||
    payload.fields.length > MAX_FORM_FIELDS
  ) {
    return null;
  }

  const seenIds = new Set<string>();
  const fields: FormField[] = [];
  let totalTextMaxLength = 0;

  for (const rawField of payload.fields) {
    const field = parseField(rawField, state === "open");
    if (field === null || seenIds.has(field.id)) return null;
    seenIds.add(field.id);
    if (field.kind === "text") {
      totalTextMaxLength += field.maxLength;
    }
    fields.push(field);
  }
  if (totalTextMaxLength > MAX_FORM_TEXT_TOTAL_LENGTH) return null;

  let submitLabel: string | undefined;
  if (!isAbsent(payload.submitLabel)) {
    const cleaned = sanitizeText(payload.submitLabel, { maxCodePoints: 30 });
    if (cleaned === null) return null;
    submitLabel = cleaned;
  }

  let error: string | undefined;
  if (!isAbsent(payload.error)) {
    if (state !== "open") return null;
    const cleaned = sanitizeText(payload.error, { maxCodePoints: 200 });
    if (cleaned === null) return null;
    error = cleaned;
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

  let values: FormValues | undefined;
  if (state === "submitted") {
    const validated = validateFormValues(fields, payload.values);
    if (validated === null) return null;
    values = validated;
  } else if (!isAbsent(payload.values)) {
    return null;
  }

  const snapshot: FormSnapshot = {
    v: 1,
    seq: payload.seq,
    state,
    fields,
  };
  if (title !== undefined) snapshot.title = title;
  if (prompt !== undefined) snapshot.prompt = prompt;
  if (submitLabel !== undefined) snapshot.submitLabel = submitLabel;
  if (error !== undefined) snapshot.error = error;
  if (values !== undefined) snapshot.values = values;
  if (expiresAt !== undefined) snapshot.expiresAt = expiresAt;
  return snapshot;
}

export function parseFormAction(
  payload: unknown,
  fields: ReadonlyArray<FormField>,
): FormAction | null {
  if (!isPlainObject(payload) || payload.v !== 1) return null;
  if ("seq" in payload && !isAbsent(payload.seq)) return null;

  let baseSeq: number | undefined;
  if (!isAbsent(payload.baseSeq)) {
    if (
      typeof payload.baseSeq !== "number" ||
      !Number.isInteger(payload.baseSeq) ||
      payload.baseSeq < 1
    ) {
      return null;
    }
    baseSeq = payload.baseSeq;
  }

  if (payload.action === "dismiss") {
    if (!isAbsent(payload.values)) return null;
    const out: FormAction = { action: "dismiss" };
    if (baseSeq !== undefined) out.baseSeq = baseSeq;
    return out;
  }

  if (payload.action === "submit") {
    const values = validateFormValues(fields, payload.values);
    if (values === null) return null;
    const out: FormAction = { action: "submit", values };
    if (baseSeq !== undefined) out.baseSeq = baseSeq;
    return out;
  }

  return null;
}

function hasAnyFormError(snapshot: FormSnapshot): boolean {
  if (snapshot.error !== undefined) return true;
  return snapshot.fields.some((f) => f.error !== undefined);
}

export function reduceFormUpdates(
  updates: ReadonlyArray<{ payload?: unknown }>,
): FormReducedState {
  let snapshot: FormSnapshot | null = null;
  let pendingAction: FormAction | null = null;

  for (const update of updates) {
    if (!update || !isPlainObject(update.payload) || update.payload.v !== 1) continue;
    if (snapshot !== null && TERMINAL_STATES.has(snapshot.state)) continue;

    const payload = update.payload;
    if ("seq" in payload && !isAbsent(payload.seq)) {
      const next = parseFormSnapshot(payload);
      if (next === null) continue;
      if (snapshot !== null && next.seq <= snapshot.seq) continue;
      snapshot = next;
      if (TERMINAL_STATES.has(next.state)) {
        pendingAction = null;
      } else if (hasAnyFormError(next)) {
        pendingAction = null;
      } else if (pendingAction !== null) {
        if (pendingAction.baseSeq !== undefined && pendingAction.baseSeq !== next.seq) {
          pendingAction = null;
        } else if (
          pendingAction.action === "submit" &&
          validateFormValues(next.fields, pendingAction.values) === null
        ) {
          pendingAction = null;
        }
      }
      continue;
    }

    if ("action" in payload && !isAbsent(payload.action)) {
      if (snapshot === null || snapshot.state !== "open" || pendingAction !== null) continue;
      const action = parseFormAction(payload, snapshot.fields);
      if (action === null) continue;
      if (action.baseSeq !== undefined && action.baseSeq !== snapshot.seq) continue;
      pendingAction = action;
    }
  }

  return { snapshot, pendingAction };
}
