const BIDI_REGEX = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CTRL_SINGLE_REGEX = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g;
const CTRL_MULTI_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028\u2029]/g;
const UTF8_ENCODER = new TextEncoder();

export function codePointLength(text: string): number {
  return Array.from(text).length;
}

export function utf8ByteLength(obj: unknown): number {
  return UTF8_ENCODER.encode(JSON.stringify(obj)).byteLength;
}

export function utf8StringByteLength(text: string): number {
  return UTF8_ENCODER.encode(text).byteLength;
}

/**
 * Slices a string by Unicode code points (never splitting a surrogate pair).
 */
export function sliceCodePoints(text: string, maxCodePoints: number): string {
  const safe = text.toWellFormed();
  const chars = Array.from(safe);
  return chars.length <= maxCodePoints ? safe : chars.slice(0, maxCodePoints).join("");
}

/**
 * Escapes control characters (except \n), Unicode bidi marks, zero-width space,
 * line/paragraph separators, and Unicode Tag characters visibly so an owner
 * never approves text that differs silently from what executes.
 */
export function escapeControlAndBidi(text: string): string {
  return text
    .toWellFormed()
    .replace(
      /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u061C\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]|\p{Default_Ignorable_Code_Point}/gu,
      (ch) => {
        const cp = ch.codePointAt(0)!;
        return cp <= 0xffff
          ? `\\u${cp.toString(16).toUpperCase().padStart(4, "0")}`
          : `\\u{${cp.toString(16).toUpperCase()}}`;
      },
    );
}

export function sanitizeSingleLine(value: string, maxCodePoints: number): string | null {
  const cleaned = value.toWellFormed().replace(CTRL_SINGLE_REGEX, "").replace(BIDI_REGEX, "").trim();
  const len = codePointLength(cleaned);
  if (len < 1 || len > maxCodePoints) return null;
  return cleaned;
}

export function sanitizeMultiline(value: string, maxCodePoints: number, minCodePoints = 1): string | null {
  const normalized = value.toWellFormed().replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const cleaned = normalized.replace(CTRL_MULTI_REGEX, "").replace(BIDI_REGEX, "").trim();
  const len = codePointLength(cleaned);
  if (len < minCodePoints || len > maxCodePoints) return null;
  return cleaned;
}
