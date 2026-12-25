#!/usr/bin/env bash
# make game (runtime-design §12.8): builds the game's data from the official almanac (scripts/official-almanac.ts, a no-op
# when build/ already holds the pinned commit's data for the contract's code), copies the runtime pack, the Almanac's clubs.json and
# blocks and the blocklist of community almanacs to game/public/data/, then starts Vite on HOST:PORT with strictPort. HOST
# defaults to 127.0.0.1 and may be a private network address; every interface (0.0.0.0, ::) is refused.
# PORT defaults to 2101.
# GAME_SERVE=preview builds the game and serves the build instead of the dev server (the e2e suite's timings). GAME_SERVE=build
# builds it into game/dist and serves nothing: the build deploy.yml publishes, which a local almanac may not be. GAME_SERVE=app
# builds the Android app's web bundle into game/dist-app and serves nothing; a local almanac is refused there too.
# LOCAL_ALMANAC_DIR=<folder> serves an almanac of the developer's own beside the official one, the local almanac: its
# build/almanac.json, at /local/almanac.json on 127.0.0.1 or on the one address in LOCAL_ALMANAC_HOST; no other build carries
# it or its address.
# LOCAL_EDITOR_ORIGIN=http://127.0.0.1:<port> takes almanacs from an editor served on this computer in place of the online one's; a
# published build refuses it.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-2101}"
LOCAL_DIR="${LOCAL_ALMANAC_DIR:-}"
LOCAL_HOST="${LOCAL_ALMANAC_HOST:-}"

case "$HOST" in
  0.0.0.0|::|'[::]'|'') echo "game.sh: HOST=$HOST would serve every interface; use 127.0.0.1 or a private network address" >&2; exit 1 ;;
esac
case "$LOCAL_HOST" in
  0.0.0.0|::|'[::]') echo "game.sh: LOCAL_ALMANAC_HOST=$LOCAL_HOST may not be every interface" >&2; exit 1 ;;
esac
case "${GAME_SERVE:-dev}" in
  dev|preview) ;;
  build) [ -z "$LOCAL_DIR" ] || { echo "game.sh: GAME_SERVE=build makes the build that goes online; a local almanac is served, never built in" >&2; exit 1; } ;;
  app) [ -z "$LOCAL_DIR" ] || { echo "game.sh: GAME_SERVE=app makes the app build; a local almanac is served, never built in" >&2; exit 1; } ;;
  *) echo "game.sh: GAME_SERVE=$GAME_SERVE is not dev, preview, build or app" >&2; exit 1 ;;
esac
case "${GAME_SERVE:-dev}" in
  build|app) [ -z "${LOCAL_EDITOR_ORIGIN:-}" ] || { echo "game.sh: GAME_SERVE=$GAME_SERVE makes a published build; LOCAL_EDITOR_ORIGIN is for local tests" >&2; exit 1; } ;;
esac
case "$PORT" in
  ''|*[!0-9]*) echo "game.sh: PORT=$PORT is not a port number" >&2; exit 1 ;;
esac
if [ -n "$LOCAL_DIR" ]; then
  case "$HOST" in 127.0.0.1|"$LOCAL_HOST") ;; *) echo "game.sh: LOCAL_ALMANAC_DIR serves the local almanac on 127.0.0.1${LOCAL_HOST:+ or $LOCAL_HOST} only, not $HOST" >&2; exit 1 ;; esac
  [ -f "$LOCAL_DIR/build/almanac.json" ] || { echo "game.sh: LOCAL_ALMANAC_DIR=$LOCAL_DIR has no build/almanac.json" >&2; exit 1; }
  LOCAL_ALMANAC_DIR="$(cd "$LOCAL_DIR" && pwd)"; export LOCAL_ALMANAC_DIR   # vite runs in another folder
fi

# The official almanac's runtime pack, Almanac and clubs.json, rebuilt when the pin or the contract's code changed
( cd "$ROOT" && node --disable-warning=ExperimentalWarning scripts/official-almanac.ts )

DATA="$ROOT/game/public/data"
mkdir -p "$DATA"
cp "$ROOT/build/runtime-pack.json.gz" "$DATA/runtime-pack.json.gz"
cp "$ROOT/build/almanac/clubs.json" "$DATA/clubs.json"
cp "$ROOT/game/almanac-blocklist.json" "$DATA/almanac-blocklist.json"
cp "$ROOT/game/official-almanac.json" "$DATA/official-almanac.json"
# The Almanac's index and blocks, one block read per legend's page (runtime-design §4.5)
rm -rf "$DATA/almanac"
mkdir -p "$DATA/almanac"
cp "$ROOT"/build/almanac/[0-9]*.json "$ROOT/build/almanac/index.json" "$DATA/almanac/"

if [ -n "$LOCAL_DIR" ]; then
  export VITE_LOCAL_ALMANAC_URL=/local/almanac.json
else
  unset VITE_LOCAL_ALMANAC_URL
fi

VITE="$ROOT/node_modules/.bin/vite"
[ -x "$VITE" ] || VITE="$ROOT/game/node_modules/.bin/vite"
cd "$ROOT/game"
export HOST PORT
if [ "${GAME_SERVE:-dev}" = build ] || [ "${GAME_SERVE:-dev}" = app ]; then
  exec "$VITE" build --logLevel warn
fi
if [ "${GAME_SERVE:-dev}" = preview ]; then
  "$VITE" build --logLevel warn
  exec "$VITE" preview
fi
exec "$VITE" --clearScreen false
