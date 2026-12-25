#!/usr/bin/env bash
# Runs a heavy command (a test tier, a balance run, a reference simulation) in a transient user scope of its own with
# a memory ceiling, so that when the laptop runs out of memory systemd-oomd or the kernel stops this run and not the
# terminal session that started it. Output and exit code pass through; the scope's peaks go to stderr at the end.
#   bash scripts/capped.sh <command…>
#   FR_MEM_HIGH / FR_MEM_MAX / FR_SWAP_MAX override the limits (systemd sizes: 3G, 512M, infinity). The defaults,
#   4G / 5G / 2G, are twice the largest peak measured: the e2e tier, 1.7 GB of memory and 0.8 GB of swap.
# Runs the command directly when FR_CAPPED=1 (a nested call) or when no user systemd can start a scope.
set -uo pipefail
[ $# -gt 0 ] || { echo "usage: bash scripts/capped.sh <command…>" >&2; exit 64; }

HIGH="${FR_MEM_HIGH:-4G}"
MAX="${FR_MEM_MAX:-5G}"
SWAP="${FR_SWAP_MAX:-2G}"

if [ "${FR_CAPPED:-}" = 1 ] || ! systemd-run --user --scope --quiet --collect true >/dev/null 2>&1; then
  export FR_CAPPED=1  # a script that wraps itself (run_tests.sh) must not loop where no scope can start
  exec "$@"
fi

export FR_CAPPED=1 FR_CAPPED_LIMIT="$MAX memory + $SWAP swap"
exec systemd-run --user --scope --quiet --collect \
  -p MemoryHigh="$HIGH" -p MemoryMax="$MAX" -p MemorySwapMax="$SWAP" \
  bash -c '
    "$@"; rc=$?
    cg=/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)
    mb() { echo $(( $(cat "$1" 2>/dev/null || echo 0) / 1048576 )); }
    echo "capped: peak memory $(mb "$cg/memory.peak") MB, peak swap $(mb "$cg/memory.swap.peak") MB, limit $FR_CAPPED_LIMIT" >&2
    exit $rc
  ' capped "$@"
