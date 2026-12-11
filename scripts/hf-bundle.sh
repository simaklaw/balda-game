#!/usr/bin/env bash
# Собирает папку для Hugging Face Space: bash scripts/hf-bundle.sh /путь/к/клону-space
set -euo pipefail
OUT="${1:?укажите папку клона Space}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$OUT/client/public/dict"
cp "$ROOT/deploy/huggingface/Dockerfile" "$ROOT/deploy/huggingface/README.md" "$OUT/"
cp "$ROOT/package.json" "$ROOT/package-lock.json" "$OUT/"
cp -r "$ROOT/shared" "$ROOT/server" "$OUT/"
mkdir -p "$OUT/client" && cp "$ROOT/client/package.json" "$OUT/client/"
cp "$ROOT/client/public/dict/words.txt" "$OUT/client/public/dict/"
rm -rf "$OUT/server/node_modules" "$OUT/shared/node_modules"
echo "Готово: $OUT. Дальше: cd $OUT && git add -A && git commit -m deploy && git push"
