# `bot-avatar` Builder (`webxdc-native`)

Model-agnostic builder for transparent animated `.avatar.xdc` packs (`webxdc-native` `bot-avatar` v1).

## Ranked model recommendations

1. **Base portrait** (1:1 floating bust on clean light studio backdrop `#F2F4F7`):
   - **Google Flow (Nano Banana)** or **OpenAI `gpt-image`** (high quality) — best 3D character consistency
   - **Gemini image models**, **Recraft/Ideogram** (flat/vector), or local **FLUX/Qwen-Image**
2. **State animations** (`idle`, `thinking`, `working`, `waiting_for_user`, `done`, `error`):
   - **Google Flow `Omni 1.2 Flash`** (Start Frame = End Frame = base portrait) — smoothest character acting and zero-jump return to neutral
   - **Google `Veo 3.1`** (first + last frame) or **Kling** (start + end frame)
   - **Wan 2.2** (Apache-2.0) for local/offline generation

## Acting & transition rules

- **Always set Start Frame = End Frame = your neutral base portrait** and keep each clip intact so loops and state handoffs have zero pose jump (`L1 diff <= 2.5`).
- **Pure facial, eye, eyebrow, ear, and head acting only** — avoid floating props without hands (sunglasses, magnifying glasses appearing out of thin air), which create morphing artifacts and matting smudges.
- **No audio track (`-an`)** — clients reject videos carrying audio tracks so avatar playback never interrupts user music or calls.
- **Neutral studio backdrop (`#F2F4F7`)** + neural matting (Apple Vision on macOS, BiRefNet cross-platform) — never neon chroma green/magenta.

## Usage

```sh
# Print model recommendations and prompting rules
uv run tools/bot-avatar/build-bot-avatar.py --recommendations

# Matte + encode raw Start==End videos into a floating .avatar.xdc pack
uv run tools/bot-avatar/build-bot-avatar.py \
  --from-videos ./raw-clips \
  --out ./bot.avatar.xdc \
  --name "My Bot" \
  --rev 1 \
  --flat-bg "#1B4332"

# Pack pre-encoded HEVC+Alpha (.mov) and optional VP9+Alpha (.webm) clips
uv run tools/bot-avatar/build-bot-avatar.py \
  --from-preencoded ./encoded-clips \
  --out ./bot.avatar.xdc \
  --name "My Bot" \
  --rev 1 \
  --include-webm
```
