#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/reference/assistant-task/v1"
OUT="$ROOT/dist/assistant-task-v1.task.xdc"

mkdir -p "$ROOT/dist"
rm -f "$OUT"

(cd "$SRC" && zip -q -X -9 "$OUT" manifest.toml native.json index.html reduce.js)

COMP_SIZE=$(wc -c < "$OUT" | tr -d ' ')
NATIVE_SIZE=$(wc -c < "$SRC/native.json" | tr -d ' ')
echo "Packed $OUT (${COMP_SIZE} bytes compressed, native.json ${NATIVE_SIZE} bytes)"
