#!/usr/bin/env bash
# Builds the desktop app for the given systems (linux, windows; both by default) into out/.
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$DIR/../.." && pwd)"
DIST="$ROOT/game/dist-app"
BUNDLE="$DIR/bundle"

if [ ! -d "$DIST" ]; then
  echo "build.sh: no game bundle at $DIST; build it with GAME_SERVE=app bash scripts/game.sh first" >&2
  exit 1
fi
if [ ! -f "$DIST/data/runtime-pack.json" ]; then
  echo "build.sh: $DIST/data/runtime-pack.json is missing; build it with make app-bundle" >&2
  exit 1
fi

systems=("$@")
if [ "${#systems[@]}" -eq 0 ]; then systems=(linux windows); fi
for system in "${systems[@]}"; do
  case "$system" in
    linux|windows) ;;
    *) echo "build.sh: unknown system '$system' (use linux or windows)" >&2; exit 2 ;;
  esac
done

# game/dist-app holds the unpacked runtime pack the app build asks for; copy it as it is and leave game/dist-app alone.
rm -rf "$BUNDLE"
mkdir -p "$BUNDLE"
cp -a "$DIST/." "$BUNDLE/"
node "$DIR/csp.mjs" "$BUNDLE" > "$DIR/csp.json"

BUILDER="$DIR/node_modules/.bin/electron-builder"
if [ ! -x "$BUILDER" ]; then
  echo "build.sh: electron-builder is not installed; run npm install in game/desktop" >&2
  exit 1
fi

cd "$DIR"
for system in "${systems[@]}"; do
  if [ "$system" = linux ]; then
    "$BUILDER" --linux --x64 --config electron-builder.config.cjs
  else
    # tools/wine takes the place of Wine, which the installer's build asks for once
    USE_SYSTEM_WINE=true PATH="$DIR/tools:$PATH" "$BUILDER" --win --x64 --config electron-builder.config.cjs
  fi
done
