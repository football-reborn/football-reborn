#!/usr/bin/env bash
# e2e.yml's conformance, run in two parts on one commit: every area but game-ui beside the Playwright shards, and the
# game-ui areas, which read reports/e2e/playwright.json, after the shards' reports are merged. The arguments go to
# scripts/conformance.ts after the paths:
#   bash scripts/ci/conformance-run.sh --skip-areas 'game-ui*'    (the job beside the shards)
#   bash scripts/ci/conformance-run.sh --areas 'game-ui*'         (the report job, after the merge)
# On a ref main holds, every area (--all); on another, the areas covering the paths it changed against main, or every area
# when it changes the engine: a row that plays a career depends on every engine rule, whatever its area's scope names. Needs
# origin/main in the clone (a checkout with fetch-depth 0). FULL=true (e2e.yml's full input) runs every area, whatever the ref.
set -uo pipefail

if [ "${FULL:-}" = true ]; then
  echo "conformance: every area (the run was started with full) $*"
  exec node scripts/conformance.ts --all "$@"
fi
if git merge-base --is-ancestor HEAD origin/main; then
  echo "conformance: every area (the ref is on main) $*"
  exec node scripts/conformance.ts --all "$@"
fi
changed=$(git diff --name-only origin/main...HEAD) || exit 1
if grep -q '^packages/engine/src/' <<<"$changed"; then
  echo "conformance: every area (the ref changes the engine) $*"
  exec node scripts/conformance.ts --all "$@"
fi
mapfile -t paths < <(node scripts/ci/conformance-paths.ts <<<"$changed")
if [ ${#paths[@]} -eq 0 ]; then echo "conformance: no path the ref changed against main is in a spec area"; exit 0; fi
echo "conformance: ${paths[*]} $*"
exec node scripts/conformance.ts "${paths[@]}" "$@"
