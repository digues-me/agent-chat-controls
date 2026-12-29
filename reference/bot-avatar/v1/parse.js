export const MAX_AVATAR_JSON_BYTES = 8_192;
export const MAX_STATES = 8;
export const MAX_LOTTIE_BYTES = 256 * 1024;
export const MAX_VIDEO_BYTES = 1_536 * 1024; // 1.5 MiB per alpha-video clip
export const MAX_POSTER_BYTES = 512 * 1024;
export const MAX_ARCHIVE_BYTES = 1024 * 1024; // 1 MiB for image/Lottie-only packs
export const MAX_VIDEO_ARCHIVE_BYTES = 8 * 1024 * 1024; // 8 MiB for alpha-video packs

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

export const ALLOWED_PRESENTATIONS = new Set(["floating", "circle"]);

const SAFE_FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const IMAGE_EXTENSIONS = [".png", ".webp"];
const STATE_EXTENSIONS = [".tgs", ".json", ".webp", ".png", ".mov", ".webm"];
const VIDEO_EXTENSIONS = [".mov", ".webm"];

function isSafeFilename(name, extensions) {
  if (typeof name !== "string" || !SAFE_FILENAME_RE.test(name)) return false;
  if (name.includes("..") || name.startsWith(".")) return false;
  return extensions.some((ext) => name.endsWith(ext));
}

function isVideoFilename(name) {
  return typeof name === "string" && VIDEO_EXTENSIONS.some((ext) => name.endsWith(ext));
}

export function parseBotAvatarManifest(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (new TextEncoder().encode(JSON.stringify(raw)).byteLength > MAX_AVATAR_JSON_BYTES) return null;
  if (raw.v !== 1) return null;
  if (!Number.isInteger(raw.rev) || raw.rev < 1) return null;
  if (!isSafeFilename(raw.poster, IMAGE_EXTENSIONS)) return null;

  let flat;
  if (raw.flat !== undefined) {
    if (!isSafeFilename(raw.flat, IMAGE_EXTENSIONS)) return null;
    flat = raw.flat;
  }

  let presentation;
  if (raw.presentation !== undefined) {
    if (typeof raw.presentation !== "string" || !ALLOWED_PRESENTATIONS.has(raw.presentation)) {
      return null;
    }
    presentation = raw.presentation;
  }

  if (!raw.states || typeof raw.states !== "object" || Array.isArray(raw.states)) return null;

  const entries = Object.entries(raw.states);
  if (entries.length < 1 || entries.length > MAX_STATES) return null;

  const states = {};
  for (const [key, val] of entries) {
    if (!ALLOWED_AVATAR_STATES.has(key)) return null;
    if (!val || typeof val !== "object" || Array.isArray(val)) return null;
    if (!isSafeFilename(val.file, STATE_EXTENSIONS)) return null;
    if (typeof val.loop !== "boolean") return null;

    const spec = { file: val.file, loop: val.loop };
    if (val.fallback !== undefined) {
      if (!isSafeFilename(val.fallback, STATE_EXTENSIONS)) return null;
      spec.fallback = val.fallback;
    }
    states[key] = spec;
  }

  const result = {
    v: 1,
    rev: raw.rev,
    poster: raw.poster,
    states,
  };
  if (flat !== undefined) result.flat = flat;
  if (presentation !== undefined) result.presentation = presentation;
  return result;
}

/**
 * Validates archive entry sizes before unpacking.
 * `entries` is a map of `{ [filename]: uncompressedByteSize }`.
 */
export function validateBotAvatarArchive(rawManifest, entries) {
  const manifest = parseBotAvatarManifest(rawManifest);
  if (!manifest) return null;
  if (!entries || typeof entries !== "object" || Array.isArray(entries)) return null;

  const hasVideo = Object.values(manifest.states).some(
    (s) => isVideoFilename(s.file) || isVideoFilename(s.fallback),
  );
  const archiveCap = hasVideo ? MAX_VIDEO_ARCHIVE_BYTES : MAX_ARCHIVE_BYTES;

  let totalBytes = 0;
  for (const [name, size] of Object.entries(entries)) {
    if (!Number.isInteger(size) || size < 0) return null;
    if (name.includes("..") || name.startsWith("/") || name.includes("\\")) return null;
    totalBytes += size;
    if (totalBytes > archiveCap) return null;
  }

  const posterSize = entries[manifest.poster];
  if (!Number.isInteger(posterSize) || posterSize <= 0 || posterSize > MAX_POSTER_BYTES) {
    return null;
  }

  if (manifest.flat !== undefined) {
    const flatSize = entries[manifest.flat];
    if (!Number.isInteger(flatSize) || flatSize <= 0 || flatSize > MAX_POSTER_BYTES) {
      return null;
    }
  }

  for (const state of Object.values(manifest.states)) {
    const fileLimit = isVideoFilename(state.file) ? MAX_VIDEO_BYTES : MAX_LOTTIE_BYTES;
    const fileSize = entries[state.file];
    if (!Number.isInteger(fileSize) || fileSize <= 0 || fileSize > fileLimit) {
      return null;
    }
    if (state.fallback !== undefined) {
      const fbLimit = isVideoFilename(state.fallback) ? MAX_VIDEO_BYTES : MAX_LOTTIE_BYTES;
      const fbSize = entries[state.fallback];
      if (!Number.isInteger(fbSize) || fbSize <= 0 || fbSize > fbLimit) {
        return null;
      }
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
