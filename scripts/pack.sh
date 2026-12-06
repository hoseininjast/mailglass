#!/bin/sh
# Zip the extension folder for a GitHub Release / "Load unpacked" users.
# Usage: sh scripts/pack.sh            -> dist/pigeonhole-v<version>.zip
# No dependencies besides POSIX sh, zip and node (to read the version).
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"

VERSION=$(node -p "require('./extension/manifest.json').version")
case "$VERSION" in
  *[!0-9.]*|'') echo "Unexpected version in manifest: $VERSION" >&2; exit 1 ;;
esac

OUT="dist/pigeonhole-v$VERSION.zip"
mkdir -p dist
rm -f "$OUT"

# -X: no extra file attributes, -r: recurse. Exclude OS junk.
(cd extension && zip -X -r "../$OUT" . -x '*.DS_Store' -x '__MACOSX/*')

echo "Wrote $OUT"
if command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "$OUT"
elif command -v sha256sum >/dev/null 2>&1; then
  sha256sum "$OUT"
fi
