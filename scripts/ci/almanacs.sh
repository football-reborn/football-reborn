#!/usr/bin/env bash
# On a GitHub runner, the two almanac repositories the tests read.
#   - the official almanac, game/official-almanac.json's repo, as the bare clone scripts/official-almanac.ts looks for in
#     ~/.cache/football-reborn/made-up-legends; skipped with SKIP_OFFICIAL=1 (the game's data came from the cache);
#   - the Open Football Almanac standard, cloned to $RUNNER_TEMP/open-football-almanac, whose path goes to OFA_REPO
#     (scripts/ofa-standard.ts) through $GITHUB_ENV.
# Both are cloned over HTTPS. A failed clone stops the script.
#   bash scripts/ci/almanacs.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TMP="${RUNNER_TEMP:-${TMPDIR:-/tmp}}"
export GIT_TERMINAL_PROMPT=0

# clone <repository> <dest> [git clone flags...]
clone() {
  local repo=$1 dest=$2; shift 2
  rm -rf "$dest"
  mkdir -p "$(dirname "$dest")"
  if ! git clone --quiet "$@" "https://github.com/$repo.git" "$dest"; then
    echo "almanacs: $repo could not be cloned over HTTPS" >&2
    return 1
  fi
  echo "almanacs: $repo at $(git -C "$dest" rev-parse --short HEAD)"
}

if [ "${SKIP_OFFICIAL:-}" != 1 ]; then
  official="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).repo)' "$ROOT/game/official-almanac.json")"
  clone "$official" "$HOME/.cache/football-reborn/made-up-legends" --bare
fi

clone football-reborn/open-football-almanac "$TMP/open-football-almanac"
[ -z "${GITHUB_ENV:-}" ] || echo "OFA_REPO=$TMP/open-football-almanac" >> "$GITHUB_ENV"
