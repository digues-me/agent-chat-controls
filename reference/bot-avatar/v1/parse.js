export const MAX_AVATAR_JSON_BYTES = 8_192;
export const MAX_STATES = 8;
export const MAX_LOTTIE_BYTES = 256 * 1024;
export const MAX_POSTER_BYTES = 512 * 1024;
export const MAX_ARCHIVE_BYTES = 1024 * 1024;

export const ALLOWED_AVATAR_STATES = new Set([
  "idle",
  "thinking",
  "searching",
  "working",
  "waiting_for_user",
  "speaking",
  "done",
  "error",
]);

const SAFE_FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

function isSafeFilename(name, extensions) {
  if (typeof name !== "string" || !SAFE_FILENAME_RE.test(name)) return false;
  if (name.includes("..") || name.startsWith(".")) return false;
  return extensions.some((ext) => name.endsWith(ext));
}

export function parseBotAvatarManifest(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (new TextEncoder().encode(JSON.stringify(raw)).byteLength > MAX_AVATAR_JSON_BYTES) return null;
  if (raw.v !== 1) return null;
  if (!Number.isInteger(raw.rev) || raw.rev < 1) return null;
  if (!isSafeFilename(raw.poster, [".png", ".webp"])) return null;
  if (!raw.states || typeof raw.states !== "object" || Array.isArray(raw.states)) return null;

  const entries = Object.entries(raw.states);
  if (entries.length < 1 || entries.length > MAX_STATES) return null;

  const states = {};
  for (const [key, val] of entries) {
    if (!ALLOWED_AVATAR_STATES.has(key)) return null;
    if (!val || typeof val !== "object" || Array.isArray(val)) return null;
    if (!isSafeFilename(val.file, [".tgs", ".json", ".webp", ".png"])) return null;
    if (typeof val.loop !== "boolean") return null;
    states[key] = { file: val.file, loop: val.loop };
  }

  return {
    v: 1,
    rev: raw.rev,
    poster: raw.poster,
    states,
  };
}

/**
 * Validates archive entry sizes before unpacking.
 * `entries` is a map of `{ [filename]: uncompressedByteSize }`.
 */
export function validateBotAvatarArchive(rawManifest, entries) {
  const manifest = parseBotAvatarManifest(rawManifest);
  if (!manifest) return null;
  if (!entries || typeof entries !== "object" || Array.isArray(entries)) return null;

  let totalBytes = 0;
  for (const [name, size] of Object.entries(entries)) {
    if (!Number.isInteger(size) || size < 0) return null;
    if (name.includes("..") || name.startsWith("/") || name.includes("\\")) return null;
    totalBytes += size;
    if (totalBytes > MAX_ARCHIVE_BYTES) return null;
  }

  const posterSize = entries[manifest.poster];
  if (!Number.isInteger(posterSize) || posterSize <= 0 || posterSize > MAX_POSTER_BYTES) {
    return null;
  }

  for (const state of Object.values(manifest.states)) {
    const fileSize = entries[state.file];
    if (!Number.isInteger(fileSize) || fileSize <= 0 || fileSize > MAX_LOTTIE_BYTES) {
      return null;
    }
  }

  return manifest;
}

export function selectActiveBotAvatar(candidates) {
  let active = null;
  for (const item of candidates) {
    const parsed = validateBotAvatarArchive(item.manifest, item.entries);
    if (!parsed) continue;
    if (!active || parsed.rev > active.rev) {
      active = parsed;
    }
  }
  return active;
}
