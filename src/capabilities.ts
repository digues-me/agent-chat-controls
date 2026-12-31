export const CAPABILITIES_VERSION = 1 as const;
export const CAPABILITIES_DEFAULT_TTL_MS = 300_000;
export const CAPABILITIES_MIN_TTL_MS = 60_000;
export const CAPABILITIES_MAX_TTL_MS = 86_400_000;
export const CAPABILITIES_MAX_CONTROLS = 32;
export const CAPABILITIES_MAX_VERSIONS_PER_CONTROL = 8;
export const CAPABILITIES_MAX_VERSION = 99;

const CONTROL_NAME_RE = /^[a-z][a-z0-9-]{0,31}$/;

export interface CapabilitiesEvent {
  v: 1;
  t: "capabilities";
  controls: Record<string, number[]>;
  ttlMs?: number;
}

export interface CapabilitiesInput {
  controls: Record<string, number[]>;
  ttlMs?: number | null;
}

export interface DeviceCapabilityEntry {
  deviceId: string;
  controls: Record<string, number[]>;
  receivedAtMs: number;
  expiresAtMs: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeControls(raw: unknown): Record<string, number[]> | null {
  if (!isPlainObject(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length === 0 || keys.length > CAPABILITIES_MAX_CONTROLS) return null;

  const out: Record<string, number[]> = {};
  for (const key of keys) {
    if (!CONTROL_NAME_RE.test(key)) return null;
    const versionsRaw = raw[key];
    if (!Array.isArray(versionsRaw) || versionsRaw.length === 0 || versionsRaw.length > CAPABILITIES_MAX_VERSIONS_PER_CONTROL) {
      return null;
    }
    const seen = new Set<number>();
    for (const item of versionsRaw) {
      if (
        typeof item !== "number" ||
        !Number.isInteger(item) ||
        item < 1 ||
        item > CAPABILITIES_MAX_VERSION
      ) {
        return null;
      }
      seen.add(item);
    }
    out[key] = [...seen].sort((a, b) => a - b);
  }
  return out;
}

export function parseCapabilitiesEvent(raw: unknown): CapabilitiesEvent | null {
  if (!isPlainObject(raw)) return null;
  if (raw.v !== CAPABILITIES_VERSION || raw.t !== "capabilities") return null;

  const controls = normalizeControls(raw.controls);
  if (!controls) return null;

  let ttlMs: number | undefined;
  if (raw.ttlMs !== undefined && raw.ttlMs !== null) {
    if (
      typeof raw.ttlMs !== "number" ||
      !Number.isInteger(raw.ttlMs) ||
      raw.ttlMs < CAPABILITIES_MIN_TTL_MS ||
      raw.ttlMs > CAPABILITIES_MAX_TTL_MS
    ) {
      return null;
    }
    ttlMs = raw.ttlMs;
  }

  const event: CapabilitiesEvent = {
    v: CAPABILITIES_VERSION,
    t: "capabilities",
    controls,
  };
  if (ttlMs !== undefined) event.ttlMs = ttlMs;
  return event;
}

export function buildCapabilitiesEvent(input: CapabilitiesInput): CapabilitiesEvent | null {
  return parseCapabilitiesEvent({
    v: CAPABILITIES_VERSION,
    t: "capabilities",
    controls: input.controls,
    ...(input.ttlMs !== undefined && input.ttlMs !== null ? { ttlMs: input.ttlMs } : {}),
  });
}

export function capabilitiesSupport(
  controls: Record<string, number[]> | null | undefined,
  type: string,
  version: number,
): boolean {
  if (!controls) return false;
  const versions = controls[type];
  return Array.isArray(versions) && versions.includes(version);
}

export function mergeActiveDeviceCapabilities(
  entries: Iterable<DeviceCapabilityEntry>,
  nowMs: number,
): Record<string, number[]> {
  const merged = new Map<string, Set<number>>();
  for (const entry of entries) {
    if (entry.expiresAtMs <= nowMs) continue;
    for (const [type, versions] of Object.entries(entry.controls)) {
      let set = merged.get(type);
      if (!set) {
        set = new Set<number>();
        merged.set(type, set);
      }
      for (const v of versions) set.add(v);
    }
  }
  const out: Record<string, number[]> = {};
  for (const [type, set] of merged.entries()) {
    out[type] = [...set].sort((a, b) => a - b);
  }
  return out;
}
