#!/bin/sh
set -eu

ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
SRC="$ROOT/reference/presence/v1"
OUT_DIR="$ROOT/dist"
OUT="$OUT_DIR/presence-v1.presence.xdc"

FILES="manifest.toml index.html native.json parse.js"
TOTAL_UNCOMPRESSED=0

for f in $FILES; do
  if [ ! -f "$SRC/$f" ]; then
    echo "error: missing required source file $SRC/$f" >&2
    exit 1
  fi
  SIZE="$(wc -c < "$SRC/$f" | tr -d ' ')"
  TOTAL_UNCOMPRESSED=$((TOTAL_UNCOMPRESSED + SIZE))
done

MANIFEST_BYTES="$(wc -c < "$SRC/native.json" | tr -d ' ')"
if [ "$MANIFEST_BYTES" -gt 1024 ]; then
  echo "error: native.json is $MANIFEST_BYTES bytes (max 1024)" >&2
  exit 1
fi

if [ "$TOTAL_UNCOMPRESSED" -gt 65536 ]; then
  echo "error: uncompressed payload is $TOTAL_UNCOMPRESSED bytes (max 65536)" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
TMP="$(mktemp "$OUT_DIR/presence-v1.XXXXXX")"
rm -f "$TMP"
TMP_XDC="${TMP}.xdc"
trap 'rm -f "$TMP_XDC"' EXIT INT TERM

(
  cd "$SRC"
  # shellcheck disable=SC2086
  zip -q -X "$TMP_XDC" $FILES
)

mv -f "$TMP_XDC" "$OUT"
trap - EXIT INT TERM

ZIP_BYTES="$(wc -c < "$OUT" | tr -d ' ')"
echo "Packed $OUT ($ZIP_BYTES bytes compressed, $TOTAL_UNCOMPRESSED bytes uncompressed, native.json $MANIFEST_BYTES bytes)"
