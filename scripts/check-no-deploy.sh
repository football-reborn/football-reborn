#!/usr/bin/env bash
# No hosting configuration, no workflow but the test workflows and no built game in the repository.
# Fails on a tracked or untracked, not ignored, `netlify.toml`, `vercel.json`, `firebase.json` or `wrangler.toml` at any
# depth; on a `.github/workflows` file other than ALLOWED's; on a workflow that names a deploy (wrangler, `pages deploy`);
# and on any file under `game/dist` or `game/dist-app` git tracks.
# Exit 0 clean - 1 naming each file found - 2 not a git work tree.
#   bash scripts/check-no-deploy.sh [repository dir]
set -uo pipefail

ALLOWED=(.github/workflows/ci.yml .github/workflows/e2e.yml .github/workflows/balance.yml .github/workflows/desktop.yml)
DEPLOY='wrangler|pages deploy'

ROOT="${1:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
git -C "$ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1 || { echo "check-no-deploy: $ROOT is not a git work tree" >&2; exit 2; }

listed() { git -C "$ROOT" ls-files --cached --others --exclude-standard -- "$@" | sort -u; }
allowed() { local f; for f in "${ALLOWED[@]}"; do [ "$1" = "$f" ] && return 0; done; return 1; }

found=$(listed ':(glob)**/netlify.toml' ':(glob)**/vercel.json' ':(glob)**/firebase.json' ':(glob)**/wrangler.toml' 'game/dist/*' 'game/dist-app/*')
workflows=$(listed '.github/workflows/*')
while IFS= read -r f; do
  [ -n "$f" ] || continue
  if ! allowed "$f"; then found+=$'\n'"$f"
  elif [ -f "$ROOT/$f" ] && grep -qiE "$DEPLOY" "$ROOT/$f"; then found+=$'\n'"$f (names a deploy)"
  fi
done <<< "$workflows"
found=$(printf '%s\n' "$found" | sed '/^$/d')

if [ -n "$found" ]; then
  echo "check-no-deploy: deployment configuration or a built game in the repository:" >&2
  printf '%s\n' "$found" | sed 's/^/  /' >&2
  exit 1
fi
echo "check-no-deploy: no hosting configuration, only the test workflows, no tracked game/dist"
