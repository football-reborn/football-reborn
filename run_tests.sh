#!/usr/bin/env bash
# Tiered test runner for Football Reborn.
#   ./run_tests.sh               every tier: unit, e2e, conformance, security, balance
#   ./run_tests.sh unit          packages, scripts and game unit suites (node --test), world-model, layer, crest, mark and sponsor checks, type-checks of the repo root and the game
#   ./run_tests.sh e2e           serves the game's build and runs its Playwright suite
#   ./run_tests.sh conformance   every row of the spec areas listed in specs/INDEX.tsv
#   ./run_tests.sh security      every threat in THREATS.md against its mapped tests
#   ./run_tests.sh balance       20 harness seasons on the official almanac's runtime pack against the season bands
# Tiers skip-with-reason when prerequisites are missing; non-zero exit on real failure.
# No external services -> no integration or live tier.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TIER="${1:-all}"
cd "$ROOT" || exit 1
# The tiers run in a memory-capped scope of their own, so an out-of-memory kill stops this run and not the session.
[ "${FR_CAPPED:-}" = 1 ] || exec bash "$ROOT/scripts/capped.sh" bash "$ROOT/run_tests.sh" "$@"

pass=0; fail=0; skip=0
results=()

record() {  # record PASS|FAIL|SKIP <label>
  results+=("$1 $2")
  case $1 in PASS) pass=$((pass+1)) ;; FAIL) fail=$((fail+1)) ;; SKIP) skip=$((skip+1)) ;; esac
}
check() {   # check <label> <command...> - PASS on exit 0, FAIL otherwise
  local label=$1; shift
  if "$@"; then record PASS "$label"; else record FAIL "$label"; fi
}

# Run as many test files at once as memory allows, one GB a file (FR_TEST_MB_PER_FILE), at most the cores less one
# and at least one; FR_TEST_CONCURRENCY overrides. This also keeps a 4-processor machine from starting too many.
test_concurrency() {
  if [ -n "${FR_TEST_CONCURRENCY:-}" ]; then echo "$FR_TEST_CONCURRENCY"; return; fi
  local d lim="" v mb cores n
  d="/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup 2>/dev/null | head -1)"
  while [ -n "$d" ] && [ "$d" != /sys/fs ]; do   # the lowest memory.max from this cgroup up
    v=$(cat "$d/memory.max" 2>/dev/null) || v=""
    if [[ "$v" =~ ^[0-9]+$ ]] && { [ -z "$lim" ] || [ "$v" -lt "$lim" ]; }; then lim=$v; fi
    d=${d%/*}
  done
  if [ -n "$lim" ]; then mb=$((lim / 1048576)); else mb=$(awk '/^MemAvailable/ { print int($2 / 1024) }' /proc/meminfo); fi
  cores=$(node -p 'require("os").availableParallelism()')
  n=$((mb / ${FR_TEST_MB_PER_FILE:-1024}))
  [ "$n" -gt $((cores - 1)) ] && n=$((cores - 1))
  [ "$n" -lt 1 ] && n=1
  echo "$n"
}
TC=1   # set by run_unit

run_unit() {
  echo "── unit ───────────────────────────────────"
  TC=$(test_concurrency)
  echo "  node --test: $TC test files at once"
  check "unit (packages)" node --test --test-concurrency="$TC" 'packages/*/test/*.test.ts'
  check "unit (scripts)" node --test --test-concurrency="$TC" 'scripts/*.test.ts'
  check "unit (game)" node --test --test-concurrency="$TC" 'game/test/*.test.ts'
  check "unit (world-model)" node scripts/check-world-model.ts
  check "unit (spec register)" node --disable-warning=ExperimentalWarning scripts/conformance.ts --register
  check "unit (layers)" node scripts/check-layers.ts
  check "unit (crests)" node scripts/check-crests.ts
  check "unit (marks)" node scripts/check-marks.ts
  check "unit (sponsor logos)" node scripts/sponsor-logos.ts --check
  if [ -x "$ROOT/node_modules/.bin/tsc" ]; then
    check "unit (typecheck)" "$ROOT/node_modules/.bin/tsc" -p tsconfig.json
    check "unit (game typecheck)" "$ROOT/node_modules/.bin/tsc" -p game/tsconfig.json
  else
    echo "  SKIP unit (typecheck) — root deps not installed (run 'npm ci' at the repo root)"
    record SKIP "unit (typecheck)"
    record SKIP "unit (game typecheck)"
  fi
}

run_e2e() {
  echo "── e2e ────────────────────────────────────"
  bash "$ROOT/scripts/e2e-game.sh"
  case $? in
    0) record PASS "e2e (game)" ;;
    2) record SKIP "e2e (game)" ;;
    *) record FAIL "e2e (game)" ;;
  esac
}

run_conformance() {
  echo "── conformance ────────────────────────────"
  check conformance node scripts/conformance.ts --all
}

run_security() {
  echo "── security ───────────────────────────────"
  check security node scripts/security.ts
}

run_balance() {
  echo "── balance ────────────────────────────────"
  check runtime-pack node --disable-warning=ExperimentalWarning scripts/official-almanac.ts
  check balance node packages/engine/bin/balance.ts --seasons 20 --seed 1
}

case "$TIER" in
  unit) run_unit ;;
  e2e)  run_e2e ;;
  conformance) run_conformance ;;
  security) run_security ;;
  balance) run_balance ;;
  all)  run_unit; run_e2e; run_conformance; run_security; run_balance ;;
  *) echo "unknown tier: $TIER (use: unit | e2e | conformance | security | balance | all)"; exit 64 ;;
esac

echo
echo "── recap ──────────────────────────────────"
for r in "${results[@]}"; do echo "  $r"; done
echo "  → $pass passed, $fail failed, $skip skipped"
[ "$fail" -eq 0 ]
