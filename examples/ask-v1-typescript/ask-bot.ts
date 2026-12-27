// Strict webxdc-native `ask` v1 helper for `@deltachat/jsonrpc-client` 2.73+ (MIT License).
// Ideal for OpenClaw or any Node/TypeScript Delta Chat channel plugin.
// Build `dist/ask-v1.ask.xdc` first with `./scripts/pack-ask-v1.sh`.
//
// Event wiring:
//   dc.getContextEvents(accountId).on("WebxdcStatusUpdate", ({ msgId }) => {
//     const pending = pendingByMsg.get(msgId);
//     if (!pending) return;
//     void handleAskStatusUpdate(dc.rpc, pending).then((answer) => {
//       if (answer) {
//         pendingByMsg.delete(msgId);
//         resumeAgentTurn(answer);
//       }
//     });
//   });

const ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const BIDI_RE = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CTRL_SINGLE_RE = /[\u0000-\u001F\u007F-\u009F]/g;
const CTRL_MULTI_RE = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g;
const MAX_UPDATE_BYTES = 8192;
const encoder = new TextEncoder();

export interface AskOption {
  id: string;
  label: string;
  description?: string;
  style?: "default" | "primary" | "destructive";
}

export interface AskSnapshot {
  v: 1;
  seq: number;
  state: "open" | "answered" | "cancelled" | "expired";
  kind: "question" | "approval";
  title?: string;
  prompt: string;
  details?: string;
  selection: "single" | "multiple";
  options: AskOption[];
  allowFreeText: boolean;
  answer?: { options?: string[]; text?: string };
}

export interface PendingAsk {
  accountId: number;
  msgId: number;
  snapshot: AskSnapshot;
  lastSerial: number;
  /** Serializes concurrent status-update and timeout calls for this card. */
  inFlight: Promise<unknown>;
}

export interface AskAnswer {
  options: string[];
  text?: string;
  dismissed?: boolean;
}

/** Matches `Pick<RawClient, ...>` from `@deltachat/jsonrpc-client` 2.73+ under strict TypeScript. */
export interface DeltaChatRpc {
  setConfig(accountId: number, key: string, value: string | null): Promise<null>;
  getBasicChatInfo(accountId: number, chatId: number): Promise<{ chatType: string }>;
  sendMsg(
    accountId: number,
    chatId: number,
    data: {
      text: string | null;
      html: string | null;
      viewtype: "Webxdc" | null;
      file: string | null;
      filename: string | null;
      location: [number, number] | null;
      overrideSenderName: string | null;
      quotedMessageId: number | null;
      quotedText: string | null;
    }
  ): Promise<number>;
  sendWebxdcStatusUpdate(
    accountId: number,
    msgId: number,
    update: string,
    description: string | null
  ): Promise<null>;
  getWebxdcStatusUpdates(accountId: number, msgId: number, lastSerial: number): Promise<string>;
}

export function sanitizeText(value: unknown, maxCodePoints: number, multiline = false): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value
    .replace(BIDI_RE, "")
    .replace(multiline ? CTRL_MULTI_RE : CTRL_SINGLE_RE, "")
    .trim();
  const len = Array.from(cleaned).length;
  return len >= 1 && len <= maxCodePoints ? cleaned : null;
}

function encodeEnvelope(envelope: Record<string, unknown>): string {
  const json = JSON.stringify(envelope);
  if (encoder.encode(json).byteLength > MAX_UPDATE_BYTES) {
    throw new Error(`ask v1 update exceeds ${MAX_UPDATE_BYTES} UTF-8 bytes`);
  }
  return json;
}

function buildValidatedSnapshot(params: {
  prompt: string;
  options: AskOption[];
  kind?: "question" | "approval";
  title?: string;
  details?: string;
  selection?: "single" | "multiple";
  allowFreeText?: boolean;
}): AskSnapshot {
  const kind = params.kind ?? "question";
  const selection = params.selection ?? "single";
  if (kind === "approval" && selection === "multiple") {
    throw new Error('approval cards must use selection: "single"');
  }

  const prompt = sanitizeText(params.prompt, 500, true);
  if (!prompt) throw new Error("prompt must be 1..500 code points after sanitization");

  const title = params.title !== undefined ? sanitizeText(params.title, 80, false) : undefined;
  if (params.title !== undefined && !title) throw new Error("title must be 1..80 code points after sanitization");

  const details = params.details !== undefined ? sanitizeText(params.details, 500, true) : undefined;
  if (params.details !== undefined && !details) throw new Error("details must be 1..500 code points after sanitization");

  if (!Array.isArray(params.options) || params.options.length < 1 || params.options.length > 8) {
    throw new Error("options must have 1..8 items");
  }

  const seenIds = new Set<string>();
  const options: AskOption[] = params.options.map((raw) => {
    if (typeof raw.id !== "string" || !ID_RE.test(raw.id) || seenIds.has(raw.id)) {
      throw new Error(`invalid or duplicate option id: ${String(raw.id)}`);
    }
    const label = sanitizeText(raw.label, 60, false);
    if (!label) throw new Error(`invalid label for option ${raw.id}`);
    const style = raw.style ?? "default";
    if (style !== "default" && style !== "primary" && style !== "destructive") {
      throw new Error(`invalid style for option ${raw.id}`);
    }
    const description = raw.description !== undefined ? sanitizeText(raw.description, 120, false) : undefined;
    if (raw.description !== undefined && !description) {
      throw new Error(`invalid description for option ${raw.id}`);
    }
    seenIds.add(raw.id);
    return { id: raw.id, label, style, ...(description ? { description } : {}) };
  });

  return {
    v: 1,
    seq: 1,
    state: "open",
    kind,
    prompt,
    selection,
    options,
    allowFreeText: params.allowFreeText ?? false,
    ...(title ? { title } : {}),
    ...(details ? { details } : {}),
  };
}

function validateAction(
  payload: unknown,
  snapshot: AskSnapshot
): { action: "dismiss" } | { action: "answer"; options: string[]; text?: string } | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const obj = payload as Record<string, unknown>;
  if (snapshot.state !== "open" || obj.v !== 1) return null;

  if (obj.action === "dismiss") return { action: "dismiss" };
  if (obj.action !== "answer") return null;

  const validIds = new Set(snapshot.options.map((o) => o.id));
  const chosen: string[] = [];
  if (obj.options !== undefined && obj.options !== null) {
    if (!Array.isArray(obj.options) || obj.options.length < 1 || obj.options.length > 8) return null;
    const seen = new Set<string>();
    for (const item of obj.options) {
      if (typeof item !== "string" || !ID_RE.test(item) || !validIds.has(item) || seen.has(item)) return null;
      seen.add(item);
      chosen.push(item);
    }
    if (snapshot.selection === "single" && chosen.length > 1) return null;
  }

  let text: string | undefined;
  if (obj.text !== undefined && obj.text !== null) {
    if (!snapshot.allowFreeText) return null;
    const cleaned = sanitizeText(obj.text, 500, true);
    if (!cleaned) return null;
    text = cleaned;
  }

  if (chosen.length === 0 && !text) return null;
  return { action: "answer", options: chosen, ...(text ? { text } : {}) };
}

/** Native v1 clients require `bot = "1"` on the sender account. */
export async function ensureBotAccount(rpc: DeltaChatRpc, accountId: number): Promise<void> {
  await rpc.setConfig(accountId, "bot", "1");
}

export async function sendAsk(
  rpc: DeltaChatRpc,
  accountId: number,
  chatId: number,
  xdcPath: string,
  params: {
    prompt: string;
    options: AskOption[];
    kind?: "question" | "approval";
    title?: string;
    details?: string;
    selection?: "single" | "multiple";
    allowFreeText?: boolean;
  }
): Promise<PendingAsk> {
  const info = await rpc.getBasicChatInfo(accountId, chatId);
  if (info.chatType !== "Single") {
    throw new Error("ask v1 cards must only be sent in 1:1 direct chats");
  }

  const snapshot = buildValidatedSnapshot(params);
  const summary =
    snapshot.kind === "approval" && snapshot.title ? `Approval needed: ${snapshot.title}` : snapshot.prompt;
  const encoded = encodeEnvelope({
    payload: snapshot,
    summary,
    document: snapshot.title || "Ask",
    notify: { "*": summary },
  });

  const msgId = await rpc.sendMsg(accountId, chatId, {
    text: null,
    html: null,
    viewtype: "Webxdc",
    file: xdcPath,
    filename: null,
    location: null,
    overrideSenderName: null,
    quotedMessageId: null,
    quotedText: null,
  });
  await rpc.sendWebxdcStatusUpdate(accountId, msgId, encoded, summary);
  return { accountId, msgId, snapshot, lastSerial: 0, inFlight: Promise.resolve() };
}

function serialized<T>(pending: PendingAsk, fn: () => Promise<T>): Promise<T> {
  const next = pending.inFlight.then(fn, fn);
  pending.inFlight = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

/** Call when a `WebxdcStatusUpdate` event arrives for `pending.msgId`. Safe under concurrent calls. */
export function handleAskStatusUpdate(rpc: DeltaChatRpc, pending: PendingAsk): Promise<AskAnswer | null> {
  return serialized(pending, async () => {
    if (pending.snapshot.state !== "open") return null;

    const raw = await rpc.getWebxdcStatusUpdates(pending.accountId, pending.msgId, pending.lastSerial);
    const updates: Array<{ serial?: number; payload?: unknown }> = JSON.parse(raw);

    let highestSeen = pending.lastSerial;
    for (const update of updates) {
      const serial = typeof update.serial === "number" ? update.serial : 0;
      const validated = validateAction(update.payload, pending.snapshot);
      if (!validated) {
        if (serial > highestSeen) highestSeen = serial;
        continue;
      }

      if (validated.action === "dismiss") {
        await finalizeAsk(rpc, pending, "cancelled", undefined, "Cancelled");
        pending.lastSerial = Math.max(highestSeen, serial);
        return { options: [], dismissed: true };
      }

      const answer = {
        ...(validated.options.length > 0 ? { options: validated.options } : {}),
        ...(validated.text ? { text: validated.text } : {}),
      };
      const labels = pending.snapshot.options.filter((o) => validated.options.includes(o.id)).map((o) => o.label);
      const summary = labels.length > 0 ? `Answered: ${labels.join(", ")}` : "Answered";

      await finalizeAsk(rpc, pending, "answered", answer, summary);
      pending.lastSerial = Math.max(highestSeen, serial);
      return { options: validated.options, ...(validated.text ? { text: validated.text } : {}) };
    }

    pending.lastSerial = highestSeen;
    return null;
  });
}

/** Close an open card as `cancelled` or `expired` (serialized against concurrent answers). */
export function closeAsk(
  rpc: DeltaChatRpc,
  pending: PendingAsk,
  state: "cancelled" | "expired"
): Promise<boolean> {
  return serialized(pending, async () => {
    if (pending.snapshot.state !== "open") return false;
    await finalizeAsk(rpc, pending, state, undefined, state === "cancelled" ? "Cancelled" : "Expired");
    return true;
  });
}

async function finalizeAsk(
  rpc: DeltaChatRpc,
  pending: PendingAsk,
  state: "answered" | "cancelled" | "expired",
  answer: { options?: string[]; text?: string } | undefined,
  summary: string
): Promise<void> {
  const terminal: AskSnapshot = {
    ...pending.snapshot,
    seq: pending.snapshot.seq + 1,
    state,
    ...(answer ? { answer } : {}),
  };
  const encoded = encodeEnvelope({ payload: terminal, summary });
  await rpc.sendWebxdcStatusUpdate(pending.accountId, pending.msgId, encoded, summary);
  pending.snapshot = terminal;
}
