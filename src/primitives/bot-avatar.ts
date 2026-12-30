export type BotAvatarStateName =
  | "idle"
  | "thinking"
  | "searching"
  | "working"
  | "waiting_for_user"
  | "speaking"
  | "done"
  | "error";

export const ALLOWED_AVATAR_STATES = new Set<BotAvatarStateName>([
  "idle",
  "thinking",
  "searching",
  "working",
  "waiting_for_user",
  "speaking",
  "done",
  "error",
]);

export interface BotAvatarStateAsset {
  readonly file: string;
  readonly fallback?: string;
  readonly loop: boolean;
}

export interface BotAvatarManifest {
  readonly v: 1;
  readonly rev: number;
  readonly poster: string;
  readonly flat?: string;
  readonly presentation?: "floating" | "circle";
  readonly states: Readonly<Partial<Record<BotAvatarStateName, BotAvatarStateAsset>>>;
}

export interface BotAvatarCandidate {
  readonly rev: number;
  readonly valid?: boolean;
}

export function selectActiveBotAvatar<T extends BotAvatarCandidate>(
  candidates: readonly T[],
): T | null {
  let best: T | null = null;
  for (const c of candidates) {
    if (c.valid === false) continue;
    if (!Number.isInteger(c.rev) || c.rev < 1) continue;
    if (!best || c.rev > best.rev) {
      best = c;
    }
  }
  return best;
}
