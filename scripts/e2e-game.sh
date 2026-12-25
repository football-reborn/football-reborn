#!/usr/bin/env bash
# The game's e2e suite (runtime-design §12.7): builds the game, serves the build with scripts/game.sh on 127.0.0.1, runs
# game/e2e/ with Playwright into reports/e2e/playwright.json (read by specs/adapters/game-ui.ts), then stops the server it
# started. The port is GAME_E2E_PORT, else E2E_PORT + 1, else 2111; never 2100, 2101 or 2102.
# Exit: 0 pass · 1 fail · 2 skip-with-reason.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${GAME_E2E_PORT:-$(( ${E2E_PORT:-2110} + 1 ))}"
case "$PORT" in 2100|2101|2102) echo "  e2e-game: port $PORT is taken by the editor or the previews; set GAME_E2E_PORT" >&2; exit 1 ;; esac
PW="$ROOT/game/node_modules/.bin/playwright"
[ -x "$PW" ] || PW="$ROOT/node_modules/.bin/playwright"
if [ ! -x "$PW" ]; then echo "  SKIP — Playwright not installed (npm install in game/)"; exit 2; fi
# The Chromium shell of this Playwright version lives in the user's shared browser cache, where another project's install can
# remove it; installing it is a no-op when it is there.
"$PW" install --only-shell chromium >/dev/null 2>&1 || echo "  e2e-game: Playwright's Chromium shell could not be installed" >&2
if curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$PORT" 2>/dev/null; then echo "  SKIP — port $PORT already in use"; exit 2; fi

# The e2e suite builds and serves the game with the test settings in game/test/settings.env.
set -a; . "$ROOT/game/test/settings.env"; set +a
LOG="$(mktemp)"
( export HOST=127.0.0.1 PORT GAME_SERVE=preview; exec setsid bash "$ROOT/scripts/game.sh" >"$LOG" 2>&1 ) &
SERVER_PID=$!
cleanup() { kill -TERM -- "-$SERVER_PID" 2>/dev/null; wait "$SERVER_PID" 2>/dev/null; rm -f "$LOG"; }
trap cleanup EXIT

for _ in $(seq 1 180); do
  curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$PORT/" && break
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then echo "  FAIL — the game server stopped:"; cat "$LOG"; exit 1; fi
  sleep 1
done
if ! curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$PORT/"; then echo "  FAIL — the game did not answer on $PORT:"; cat "$LOG"; exit 1; fi

mkdir -p "$ROOT/reports/e2e"
cd "$ROOT/game" && GAME_URL="http://127.0.0.1:$PORT" "$PW" test "$@"
