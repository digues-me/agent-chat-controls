#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=10.0.0", "numpy>=1.26.0"]
# ///
"""
Model-agnostic builder for webxdc-native bot-avatar v1 (.avatar.xdc) packs.

Supports:
  - Packing seamless Start==End videos from ANY video model (Google Flow Omni 1.2 Flash,
    Veo 3.1, Kling, Wan 2.2, etc.) with automatic Apple Vision (macOS) neural matting
  - Packing pre-encoded alpha videos (.mov / .webm) + poster.png directly
  - Printing ranked model recommendations and prompting rules (--recommendations)
"""

from __future__ import annotations

import argparse
from collections import deque
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

STATES = [
    ("idle", True),
    ("thinking", True),
    ("working", True),
    ("waiting_for_user", True),
    ("done", False),
    ("error", False),
]

MAX_VIDEO_BYTES = 1_536 * 1024
MAX_WEBP_BYTES = 256 * 1024
MAX_POSTER_BYTES = 512 * 1024
MAX_IMAGE_ARCHIVE_BYTES = 1024 * 1024
MAX_VIDEO_ARCHIVE_BYTES = 8 * 1024 * 1024

APPLE_VISION_MATTE_SWIFT = r"""
import AppKit
import CoreImage
import Foundation
import Vision

let inDir = URL(fileURLWithPath: CommandLine.arguments[1])
let outDir = URL(fileURLWithPath: CommandLine.arguments[2])
let outSize = Int(CommandLine.arguments[3]) ?? 384

let fm = FileManager.default
try? fm.createDirectory(at: outDir, withIntermediateDirectories: true)
let files = try fm.contentsOfDirectory(at: inDir, includingPropertiesForKeys: nil)
    .filter { $0.pathExtension == "png" }
    .sorted { $0.lastPathComponent < $1.lastPathComponent }

let ciContext = CIContext(options: [.useSoftwareRenderer: false])
let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!

for file in files {
    guard let src = CIImage(contentsOf: file) else { continue }
    let handler = VNImageRequestHandler(ciImage: src, options: [:])
    let req = VNGenerateForegroundInstanceMaskRequest()
    try handler.perform([req])
    guard let obs = req.results?.first else { continue }

    let maskPixelBuffer = try obs.generateScaledMaskForImage(forInstances: obs.allInstances, from: handler)
    let maskCI = CIImage(cvPixelBuffer: maskPixelBuffer)

    let clearBG = CIImage(color: .clear).cropped(to: src.extent)
    guard let blend = CIFilter(name: "CIBlendWithMask") else { continue }
    blend.setValue(src, forKey: kCIInputImageKey)
    blend.setValue(clearBG, forKey: kCIInputBackgroundImageKey)
    blend.setValue(maskCI, forKey: kCIInputMaskImageKey)
    guard let masked = blend.outputImage?.cropped(to: src.extent) else { continue }

    let scale = CGFloat(outSize) / src.extent.width
    guard let lanczos = CIFilter(name: "CILanczosScaleTransform") else { continue }
    lanczos.setValue(masked, forKey: kCIInputImageKey)
    lanczos.setValue(scale, forKey: kCIInputScaleKey)
    lanczos.setValue(1.0, forKey: kCIInputAspectRatioKey)
    guard let resized = lanczos.outputImage?.cropped(to: CGRect(x: 0, y: 0, width: outSize, height: outSize)) else { continue }

    let outURL = outDir.appendingPathComponent(file.lastPathComponent)
    try ciContext.writePNGRepresentation(of: resized, to: outURL, format: .RGBA8, colorSpace: colorSpace, options: [:])
}
"""

RECOMMENDATIONS_TEXT = """
Model-agnostic bot-avatar generation guide (webxdc-native bot-avatar v1)
========================================================================

Two proven paths (pick Comic 2D + WebP by default for < 1 MB universal packs):

A. Recommended default — Bold 2D Comic Cel-Shaded + Animated WebP (< 1 MB, no AVPlayer)
   1. Base portrait (1:1 bust on flat light studio backdrop #F2F4F7):
      - Generate with Nano Banana, gpt-image, or Gemini image models
      - Bold closed dark comic ink outlines, flat cel-shading, high contrast, uncluttered silhouette
        so it reads cleanly at 44pt (chat list) and 74pt (chat header)
   2. State clips (6 states: idle, thinking, working, waiting_for_user, done, error):
      - Local/free ($0): LTX-2.3 distilled (97 frames = 4.0s at 24fps, --image == --end-image, 512x512)
      - Cloud alternatives: Google Veo 3.1 (first+last frame), Google Flow Omni 1.2 Flash, Kling
      - Prompting rules (critical):
        * ALWAYS set Start Frame == End Frame == neutral base portrait
        * Lock stationary camera ("locked stationary camera at exact fixed framing, zero zoom")
        * Pure facial, eye, eyebrow, ear, and head-tilt acting ONLY
        * NEVER mention the words "hands", "paws", or "arms" even negatively (diffusion models
          often activate negated nouns and hallucinate a hand entering frame)
   3. Pack with exterior flood-fill matting (protects white collars/shirts inside closed comic outlines)
      + largest-connected-component filter (0 stray floating specks):
      uv run tools/bot-avatar/build-bot-avatar.py \\
        --from-videos ./raw-clips \\
        --out ./my-bot.avatar.xdc \\
        --name "My Bot" \\
        --rev 1 \\
        --presentation floating \\
        --format webp \\
        --matte flood \\
        --size 160 \\
        --flat-bg "#1B4332"
   4. QA before publishing:
      - Inspect all 24 frames of every state on a dark background (#14171C) to verify zero collar
        flicker, zero zoom, zero stray specks, and clean Start == End transitions.
      - Keep 6-state WebP packs at <= 160x160 and <= 24 frames so total decoded RGBA RAM stays
        under Digues's 16 MiB client budget (~14.2 MiB for 6x24x160x160x4).

B. Optional 3D/Pixar path — Alpha Video (HEVC+Alpha .mov + optional VP9 .webm, ~4-7.5 MB)
   1. Base portrait: Google Flow (Nano Banana) or OpenAI gpt-image on #F2F4F7 backdrop
   2. State clips: Google Flow Omni 1.2 Flash, Veo 3.1, Kling, or local Wan 2.2 (Start == End)
   3. Pack with Apple Vision neural matting:
      uv run tools/bot-avatar/build-bot-avatar.py \\
        --from-videos ./raw-clips \\
        --out ./my-bot.avatar.xdc \\
        --name "My Bot" \\
        --rev 1 \\
        --presentation floating \\
        --format video \\
        --matte vision \\
        --flat-bg "#1B4332"
"""


def parse_hex_color(value: str) -> tuple[int, int, int]:
    s = value.strip().lstrip("#")
    if len(s) != 6:
        raise ValueError(f"Expected 6-digit hex color, got: {value}")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def make_flat_avatar(poster_path: Path, out_path: Path, bg_hex: str, size: int = 384) -> None:
    """Create an opaque brand-colored disc avatar for Delta Chat selfavatar sync."""
    rgb = parse_hex_color(bg_hex)
    bg = Image.new("RGBA", (size, size), rgb + (255,))
    # Subtle soft radial vignette for depth
    draw = ImageDraw.Draw(bg)
    lighter = tuple(min(255, c + 18) for c in rgb)
    pad = int(size * 0.06)
    draw.ellipse([pad, pad, size - pad, size - pad], fill=lighter + (255,))

    fg = Image.open(poster_path).convert("RGBA")
    inner = int(size * 0.90)
    fg = fg.resize((inner, inner), Image.LANCZOS)
    offset = ((size - inner) // 2, size - inner)
    bg.alpha_composite(fg, offset)
    bg.convert("RGB").save(out_path, "PNG", optimize=True)


def run_checked(cmd: list[str]) -> None:
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Command failed ({res.returncode}): {' '.join(cmd)}\n{res.stderr}")


def keep_largest_component(rgba: np.ndarray) -> np.ndarray:
    """Zero out stray floating alpha islands outside the main character silhouette."""
    mask = rgba[..., 3] > 12
    h, w = mask.shape
    vis = np.zeros((h, w), dtype=bool)
    best_pixels: list[tuple[int, int]] = []
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not vis[y, x]:
                q = deque([(y, x)])
                vis[y, x] = True
                comp: list[tuple[int, int]] = []
                while q:
                    cy, cx = q.popleft()
                    comp.append((cy, cx))
                    for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not vis[ny, nx]:
                            vis[ny, nx] = True
                            q.append((ny, nx))
                if len(comp) > len(best_pixels):
                    best_pixels = comp
    keep = np.zeros((h, w), dtype=bool)
    for cy, cx in best_pixels:
        keep[cy, cx] = True
    p = np.pad(keep, 1, mode="constant", constant_values=False)
    keep = keep | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
    out = rgba.copy()
    out[~keep] = 0
    return out


def matte_frames_flood(in_dir: Path, out_dir: Path, size: int) -> None:
    """Exterior-only flood-fill matte for bold-outlined 2D comic art (protects interior white collars)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    for rf in sorted(in_dir.glob("*.png")):
        rgb = np.asarray(Image.open(rf).convert("RGB"), dtype=np.float32)
        h, w, _ = rgb.shape
        bg_col = np.median(
            np.concatenate([rgb[:12, :12].reshape(-1, 3), rgb[:12, -12:].reshape(-1, 3)], axis=0),
            axis=0,
        )
        dist = np.abs(rgb - bg_col[None, None, :]).max(axis=-1)
        chroma = rgb.max(axis=-1) - rgb.min(axis=-1)
        is_bg = (dist < 26.0) & (chroma < 22.0)

        bg = np.zeros((h, w), dtype=bool)
        q: deque[tuple[int, int]] = deque()
        for x in range(w):
            if is_bg[0, x]:
                bg[0, x] = True
                q.append((0, x))
            if is_bg[h - 1, x]:
                bg[h - 1, x] = True
                q.append((h - 1, x))
        for y in range(h):
            if is_bg[y, 0]:
                bg[y, 0] = True
                q.append((y, 0))
            if is_bg[y, w - 1]:
                bg[y, w - 1] = True
                q.append((y, w - 1))
        while q:
            cy, cx = q.popleft()
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and is_bg[ny, nx]:
                    bg[ny, nx] = True
                    q.append((ny, nx))

        alpha = np.where(bg, 0.0, 1.0).astype(np.float32)
        padded = np.pad(bg, 1, mode="constant", constant_values=True)
        near1 = (padded[:-2, 1:-1] | padded[2:, 1:-1] | padded[1:-1, :-2] | padded[1:-1, 2:]) & (~bg)
        lum = rgb.mean(axis=-1)
        fringe = near1 & (chroma < 24.0) & (lum > 140.0) & (dist < 110.0)
        alpha = np.where(fringe, np.clip((dist - 18.0) / 90.0, 0.0, 1.0), alpha)

        out_rgb = rgb.copy()
        semi = (alpha > 0.01) & (alpha < 0.99)
        out_rgb[semi] = np.clip(
            (rgb[semi] - (1.0 - alpha[semi, None]) * bg_col[None, :]) / np.maximum(alpha[semi, None], 0.25),
            0.0,
            255.0,
        )
        out_rgb[alpha <= 0.01] = 0.0

        pre = np.concatenate([out_rgb * alpha[..., None], alpha[..., None] * 255.0], axis=-1)
        im_pre = Image.fromarray(np.clip(pre, 0, 255).astype(np.uint8), "RGBA").resize((size, size), Image.LANCZOS)
        pa = np.asarray(im_pre, dtype=np.float32) / 255.0
        a2 = pa[..., 3]
        rgb2 = np.zeros_like(pa[..., :3])
        nz = a2 > 0.02
        rgb2[nz] = np.clip(pa[nz, :3] / a2[nz, None], 0.0, 1.0)
        a2 = np.where(a2 < 0.04, 0.0, a2)
        final = np.clip(np.concatenate([rgb2 * 255.0, a2[..., None] * 255.0], axis=-1), 0, 255).astype(np.uint8)
        final = keep_largest_component(final)
        Image.fromarray(final, "RGBA").save(out_dir / rf.name, "PNG")


def encode_webp_animation(frames_dir: Path, out_path: Path, duration_ms: int, loop: bool, max_frames: int = 24, max_bytes: int = 166 * 1024) -> int:
    """Encode <= 24 RGBA frames to animated WebP, tuning quality down only as needed to fit budget."""
    files = sorted(frames_dir.glob("*.png"))[:max_frames]
    frames = [Image.open(p).convert("RGBA") for p in files]
    chosen_q = 82
    for q in (82, 78, 74, 70, 65, 58):
        frames[0].save(
            out_path,
            format="WEBP",
            save_all=True,
            append_images=frames[1:],
            duration=[duration_ms] * len(frames),
            loop=0 if loop else 1,
            lossless=False,
            quality=q,
            method=6,
            background=(0, 0, 0, 0),
        )
        chosen_q = q
        if out_path.stat().st_size <= max_bytes:
            break
    return chosen_q


def matte_frames_macos(in_dir: Path, out_dir: Path, size: int, tmp_root: Path) -> None:
    swift_file = tmp_root / "matte_vision.swift"
    if not swift_file.exists():
        swift_file.write_text(APPLE_VISION_MATTE_SWIFT, encoding="utf-8")
    run_checked(["swift", str(swift_file), str(in_dir), str(out_dir), str(size)])


def decontaminate_frames(raw_dir: Path, mat_dir: Path) -> None:
    """Remove light studio background halo from semi-transparent edge pixels for crisp Dark Mode edges."""
    raw_files = sorted(raw_dir.glob("*.png"))
    mat_files = sorted(mat_dir.glob("*.png"))
    if not raw_files or not mat_files:
        return
    # Estimate studio background RGB from corners of frame 1
    raw0 = np.asarray(Image.open(raw_files[0]).convert("RGB"), dtype=np.float32) / 255.0
    bg = np.median(
        np.concatenate([raw0[:16, :16].reshape(-1, 3), raw0[:16, -16:].reshape(-1, 3)], axis=0),
        axis=0,
    )
    for mf in mat_files:
        arr = np.asarray(Image.open(mf).convert("RGBA"), dtype=np.float32) / 255.0
        rgb = arr[..., :3]
        a = arr[..., 3]
        a_clean = np.clip((a - 0.20) / (0.94 - 0.20), 0.0, 1.0)
        a_clean = a_clean * a_clean * (3.0 - 2.0 * a_clean)
        denom = np.maximum(a[..., None], 0.25)
        unmixed = np.clip((rgb - (1.0 - a[..., None]) * bg[None, None, :]) / denom, 0.0, 1.0)
        weight = np.clip((0.98 - a) / 0.55, 0.0, 1.0)[..., None]
        fg = rgb * (1.0 - weight) + unmixed * weight
        fg[a_clean < 0.004] = 0.0
        out = np.concatenate([fg, a_clean[..., None]], axis=-1)
        Image.fromarray((np.clip(out, 0.0, 1.0) * 255.0).astype(np.uint8), mode="RGBA").save(mf)


def encode_mov_video(frames_dir: Path, out_path: Path, fps: int, bitrate_k: int, with_alpha: bool) -> None:
    if with_alpha:
        # VideoToolbox HEVC+Alpha expects premultiplied BGRA so lossy chroma/luma ringing never creates bright edge speckles.
        premult_dir = frames_dir.parent / f"{frames_dir.name}_premult"
        premult_dir.mkdir(exist_ok=True)
        for mf in sorted(frames_dir.glob("*.png")):
            arr = np.asarray(Image.open(mf).convert("RGBA"), dtype=np.float32) / 255.0
            a = arr[..., 3:4]
            out = np.concatenate([arr[..., :3] * a, a], axis=-1)
            Image.fromarray((np.clip(out, 0.0, 1.0) * 255.0).astype(np.uint8), mode="RGBA").save(premult_dir / mf.name)
        run_checked([
            "ffmpeg", "-y", "-v", "error",
            "-framerate", str(fps),
            "-i", str(premult_dir / "f_%04d.png"),
            "-an",  # strictly no audio track
            "-c:v", "hevc_videotoolbox",
            "-alpha_quality", "1.0",
            "-b:v", f"{bitrate_k}k",
            "-tag:v", "hvc1",
            "-pix_fmt", "bgra",
            "-movflags", "+faststart",
            str(out_path),
        ])
    else:
        run_checked([
            "ffmpeg", "-y", "-v", "error",
            "-framerate", str(fps),
            "-i", str(frames_dir / "f_%04d.png"),
            "-an",  # strictly no audio track
            "-c:v", "hevc_videotoolbox",
            "-b:v", f"{bitrate_k}k",
            "-tag:v", "hvc1",
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            str(out_path),
        ])


def encode_webm_video(frames_dir: Path, out_path: Path, fps: int, bitrate_k: int, with_alpha: bool) -> None:
    run_checked([
        "ffmpeg", "-y", "-v", "error",
        "-framerate", str(fps),
        "-i", str(frames_dir / "f_%04d.png"),
        "-an",  # strictly no audio track
        "-c:v", "libvpx-vp9",
        "-pix_fmt", "yuva420p" if with_alpha else "yuv420p",
        "-b:v", f"{bitrate_k}k",
        "-deadline", "good",
        "-cpu-used", "2",
        "-auto-alt-ref", "0",
        str(out_path),
    ])


def probe_has_audio(path: Path) -> bool:
    res = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, check=True,
    )
    return bool(res.stdout.strip())


def load_reference_index_html() -> str:
    ref = Path(__file__).resolve().parents[2] / "reference" / "bot-avatar" / "v1" / "index.html"
    if ref.exists():
        return ref.read_text(encoding="utf-8")
    return "<!doctype html><meta charset='utf-8'><title>Bot Avatar</title><p>Bot Avatar Pack</p>"


def pack_xdc(
    out_path: Path,
    name: str,
    rev: int,
    presentation: str,
    poster_path: Path,
    flat_path: Path | None,
    state_files: dict[str, tuple[Path, Path | None, bool]],
) -> None:
    states_json: dict[str, dict[str, object]] = {}
    media_entries: list[tuple[str, Path, int]] = []

    poster_bytes = poster_path.stat().st_size
    if poster_bytes > MAX_POSTER_BYTES:
        raise ValueError(f"poster.png exceeds {MAX_POSTER_BYTES} bytes ({poster_bytes})")

    if flat_path and flat_path.stat().st_size > MAX_POSTER_BYTES:
        raise ValueError(f"flat.png exceeds {MAX_POSTER_BYTES} bytes ({flat_path.stat().st_size})")

    has_video = False
    for st_name, (primary, fallback, loop) in state_files.items():
        is_vid = primary.suffix in (".mov", ".webm")
        if is_vid:
            has_video = True
        if is_vid and probe_has_audio(primary):
            raise ValueError(f"{primary.name} contains an audio track; bot-avatar videos must be audio-free (-an)")
        cap = MAX_VIDEO_BYTES if is_vid else MAX_WEBP_BYTES
        if primary.stat().st_size > cap:
            raise ValueError(f"{primary.name} exceeds {cap} bytes ({primary.stat().st_size})")
        entry: dict[str, object] = {"file": primary.name, "loop": loop}
        media_entries.append((primary.name, primary, zipfile.ZIP_STORED if is_vid else zipfile.ZIP_DEFLATED))

        if fallback is not None:
            fb_vid = fallback.suffix in (".mov", ".webm")
            if fb_vid:
                has_video = True
            if fb_vid and probe_has_audio(fallback):
                raise ValueError(f"{fallback.name} contains an audio track; bot-avatar videos must be audio-free (-an)")
            fb_cap = MAX_VIDEO_BYTES if fb_vid else MAX_WEBP_BYTES
            if fallback.stat().st_size > fb_cap:
                raise ValueError(f"{fallback.name} exceeds {fb_cap} bytes ({fallback.stat().st_size})")
            entry["fallback"] = fallback.name
            media_entries.append((fallback.name, fallback, zipfile.ZIP_STORED if fb_vid else zipfile.ZIP_DEFLATED))

        states_json[st_name] = entry

    poster_arcname = poster_path.name
    avatar_manifest: dict[str, object] = {
        "v": 1,
        "rev": rev,
        "poster": poster_arcname,
        "presentation": presentation,
        "states": states_json,
    }
    if flat_path is not None:
        avatar_manifest["flat"] = flat_path.name

    native_manifest = {"schema": 1, "type": "bot-avatar", "version": 1}
    manifest_toml = f'name = "{name}"\n'
    index_html = load_reference_index_html()

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out_path, "w") as zf:
        zf.writestr("manifest.toml", manifest_toml, compress_type=zipfile.ZIP_DEFLATED)
        zf.writestr("native.json", json.dumps(native_manifest, indent=2) + "\n", compress_type=zipfile.ZIP_DEFLATED)
        zf.writestr("avatar.json", json.dumps(avatar_manifest, indent=2) + "\n", compress_type=zipfile.ZIP_DEFLATED)
        zf.writestr("index.html", index_html, compress_type=zipfile.ZIP_DEFLATED)
        zf.write(poster_path, poster_arcname, compress_type=zipfile.ZIP_DEFLATED)
        if flat_path is not None:
            zf.write(flat_path, flat_path.name, compress_type=zipfile.ZIP_DEFLATED)
        for arcname, file_path, compress_type in media_entries:
            zf.write(file_path, arcname, compress_type=compress_type)

    compressed_size = out_path.stat().st_size
    with zipfile.ZipFile(out_path, "r") as zf:
        uncompressed_size = sum(info.file_size for info in zf.infolist())

    archive_cap = MAX_VIDEO_ARCHIVE_BYTES if has_video else MAX_IMAGE_ARCHIVE_BYTES
    if compressed_size > archive_cap or uncompressed_size > archive_cap:
        cap_label = "8 MiB" if has_video else "1 MiB"
        raise ValueError(
            f"Archive exceeds {cap_label} cap (compressed={compressed_size}, uncompressed={uncompressed_size}). "
            "Reduce --size/--bitrate or omit --include-webm."
        )

    print(f"Packed {out_path} (compressed={compressed_size / 1024:.1f} KB, uncompressed={uncompressed_size / 1024:.1f} KB)")


def main() -> int:
    parser = argparse.ArgumentParser(description="Build a webxdc-native bot-avatar v1 (.avatar.xdc) pack")
    parser.add_argument("--recommendations", action="store_true", help="Print model recommendations and prompting guide")
    parser.add_argument("--from-videos", type=Path, help="Directory with raw videos (idle.mp4, thinking.mp4, ...)")
    parser.add_argument("--from-preencoded", type=Path, help="Directory with pre-encoded .mov/.webm + poster.png")
    parser.add_argument("--out", type=Path, help="Output .avatar.xdc path")
    parser.add_argument("--name", default="Bot Avatar", help="Display name in manifest.toml")
    parser.add_argument("--rev", type=int, default=1, help="Monotonically increasing revision integer (>= 1)")
    parser.add_argument("--presentation", choices=["floating", "circle"], default="circle")
    parser.add_argument("--format", choices=["video", "webp"], default="video", help="State media format: video (HEVC/VP9) or webp (<=32f, <1MB pack)")
    parser.add_argument("--matte", choices=["vision", "flood"], default="vision", help="Matting method: vision (Apple Vision neural) or flood (exterior flood-fill for 2D comic outlines)")
    parser.add_argument("--size", type=int, default=384, help="Square pixel size (<= 512, default 384; use 192 for --format webp)")
    parser.add_argument("--fps", type=int, default=24, help="Target fps (default 24 for video, 8 for --format webp)")
    parser.add_argument("--bitrate", type=int, default=450, help="Target video bitrate in kbps (default 450)")
    parser.add_argument("--include-webm", action="store_true", help="Bundle VP9 .webm fallback alongside HEVC .mov")
    parser.add_argument("--flat-bg", default="#1B4332", help="Hex background color for flat selfavatar (empty to skip)")
    args = parser.parse_args()

    if args.recommendations:
        print(RECOMMENDATIONS_TEXT.strip())
        return 0

    if not args.out or (not args.from_videos and not args.from_preencoded):
        parser.error("Provide --out and either --from-videos or --from-preencoded (or --recommendations)")

    if args.size > 512:
        parser.error("--size must be <= 512")

    with tempfile.TemporaryDirectory(prefix="bot-avatar-build-") as td:
        tmp = Path(td)
        state_files: dict[str, tuple[Path, Path | None, bool]] = {}

        if args.from_preencoded:
            src = args.from_preencoded
            poster_path = src / "poster.png" if (src / "poster.png").exists() else src / "poster.webp"
            if not poster_path.exists():
                raise FileNotFoundError(f"Missing poster.png or poster.webp in {src}")
            for st_name, loop in STATES:
                mov = src / f"{st_name}.mov"
                webm = src / f"{st_name}.webm"
                webp = src / f"{st_name}.webp"
                if args.format == "webp" and webp.exists():
                    state_files[st_name] = (webp, None, loop)
                    continue
                if not mov.exists() and not webm.exists():
                    continue
                primary = mov if mov.exists() else webm
                fallback = webm if (args.include_webm and mov.exists() and webm.exists()) else None
                state_files[st_name] = (primary, fallback, loop)
            if not state_files:
                raise FileNotFoundError(f"No state media files found in {src}")
        else:
            if args.matte == "vision" and platform.system() != "Darwin":
                raise RuntimeError("Automatic Apple Vision matting requires macOS; use --matte flood or --from-preencoded on Linux/Windows")
            src = args.from_videos
            effective_fps = 6 if (args.format == "webp" and args.fps == 24) else args.fps
            poster_path = tmp / "poster.png"
            for st_name, loop in STATES:
                candidates = list(src.glob(f"{st_name}.*"))
                if not candidates:
                    continue
                raw_vid = candidates[0]
                raw_dir = tmp / f"{st_name}_raw"
                mat_dir = tmp / f"{st_name}_mat"
                raw_dir.mkdir()
                mat_dir.mkdir()
                ff_cmd = [
                    "ffmpeg", "-y", "-v", "error", "-i", str(raw_vid),
                    "-vf", f"crop=min(iw\\,ih):min(iw\\,ih),fps={effective_fps}",
                ]
                if args.format == "webp":
                    ff_cmd += ["-frames:v", "24"]
                ff_cmd.append(str(raw_dir / "f_%04d.png"))
                run_checked(ff_cmd)

                if args.matte == "flood":
                    matte_frames_flood(raw_dir, mat_dir, args.size)
                else:
                    matte_frames_macos(raw_dir, mat_dir, args.size, tmp)
                    decontaminate_frames(raw_dir, mat_dir)

                frames = sorted(mat_dir.glob("*.png"))
                if st_name == "idle" or not poster_path.exists():
                    shutil.copyfile(frames[0], poster_path)

                p_arr = np.asarray(Image.open(poster_path).convert("RGBA"), dtype=np.float32)
                s_diff = float(np.abs(np.asarray(Image.open(frames[0]).convert("RGBA"), dtype=np.float32) - p_arr).mean())
                e_diff = float(np.abs(np.asarray(Image.open(frames[-1]).convert("RGBA"), dtype=np.float32) - p_arr).mean())

                if args.format == "webp":
                    webp_out = tmp / f"{st_name}.webp"
                    dur_ms = max(40, int(round(1000.0 / effective_fps)))
                    q_used = encode_webp_animation(mat_dir, webp_out, dur_ms, loop=loop)
                    print(f"{st_name:18s}: {len(frames)}f, {webp_out.stat().st_size / 1024:5.1f} KB (q={q_used}), start_diff={s_diff:.2f}, end_diff={e_diff:.2f}")
                    state_files[st_name] = (webp_out, None, loop)
                else:
                    print(f"{st_name:18s}: {len(frames)} frames, start_diff={s_diff:.2f}, end_diff={e_diff:.2f}")
                    mov_out = tmp / f"{st_name}.mov"
                    with_alpha = args.presentation == "floating"
                    encode_mov_video(mat_dir, mov_out, effective_fps, args.bitrate, with_alpha=with_alpha)
                    webm_out: Path | None = None
                    if args.include_webm:
                        webm_out = tmp / f"{st_name}.webm"
                        encode_webm_video(mat_dir, webm_out, effective_fps, args.bitrate, with_alpha=with_alpha)
                    state_files[st_name] = (mov_out, webm_out, loop)

            if not state_files:
                raise FileNotFoundError(f"No state videos found in {src}")

        flat_path: Path | None = None
        if args.flat_bg:
            flat_path = tmp / "flat.png"
            make_flat_avatar(poster_path, flat_path, args.flat_bg, size=args.size)

        pack_xdc(
            out_path=args.out,
            name=args.name,
            rev=args.rev,
            presentation=args.presentation,
            poster_path=poster_path,
            flat_path=flat_path,
            state_files=state_files,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
