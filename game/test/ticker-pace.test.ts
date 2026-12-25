// The draft ticker's pace: the draft's first picks play slowly enough to read each one, the gap falls smoothly to today's pace (250
// ms a pick when few clubs pick, the whole playback within 3 s when many), and every round's first picks play that same ramp, the
// rest of a round after the user's pick plays at today's pace; the whole draft's playback stays within 54 s for any place of the
// user's club in the snake order.
import assert from 'node:assert/strict'
import test from 'node:test'

import { BUDGET, FIRST_RAMP, SLOWEST, fastGap, pickGaps, type PacedPick } from '../src/components/ticker-pace.ts'

const CLUBS = 160
const ROUNDS = 7
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)
/** The picks of `round` from `from` up to `to`, the user's own excluded by the caller's bounds. */
const picks = (round: number, from: number, to: number): PacedPick[] => Array.from({ length: Math.max(0, to - from) }, (_, k) => ({ round, pick: from + k }))
/** The user's place in each round of a snake draft from his place `p` in round 1. */
const places = (p: number) => Array.from({ length: ROUNDS }, (_, r) => (r % 2 === 0 ? p : CLUBS - 1 - p))
/** The playbacks of a draft the user plays by picking on each turn: round 1's picks before his turn, then after each pick but the
 * last the rest of that round and the next round's picks before his turn. */
function playbacks(at: readonly number[]): PacedPick[][] {
  const out = [picks(0, 0, at[0])]
  for (let r = 0; r < ROUNDS - 1; r++) out.push([...picks(r, at[r] + 1, CLUBS), ...picks(r + 1, 0, at[r + 1])])
  return out
}
/** The steady pace, one gap for every pick of a playback. */
const today = (pb: readonly PacedPick[]) => pb.length * fastGap(pb.length)

test('the draft\'s first picks start at the slow gap and fall smoothly to today\'s pace', () => {
  const gaps = pickGaps(picks(0, 0, 68))
  assert.equal(gaps[0], FIRST_RAMP.start)
  assert.equal(gaps[0], 1000)
  for (let k = 0; k < 5; k++) assert.ok(gaps[k] >= 400, `pick ${k + 1}: ${gaps[k]} ms`)
  for (let k = 1; k < gaps.length; k++) {
    assert.ok(gaps[k] <= gaps[k - 1], `pick ${k + 1} never slower than the one before`)
    // smooth: each gap at least the ratio of the one before, so no step down is sharper than the ramp
    assert.ok(gaps[k] >= Math.floor(gaps[k - 1] * FIRST_RAMP.ratio), `pick ${k + 1}: ${gaps[k - 1]} → ${gaps[k]} ms`)
  }
  const fast = Math.round(fastGap(68))
  assert.equal(fast, 44)
  assert.deepEqual(gaps.slice(14), Array(68 - 14).fill(fast))
})

test('at full speed the pace is today\'s: within the budget for many clubs, 250 ms a pick for a few', () => {
  assert.equal(fastGap(159), BUDGET / 159)
  assert.equal(fastGap(4), SLOWEST)
  // the rest of round 3 after the user's pick plays at full speed from its first pick
  const tail = pickGaps(picks(2, 120, CLUBS))
  assert.deepEqual(tail, Array(40).fill(Math.round(fastGap(40))))
})

test('every round restarts the first round\'s ramp at its first pick', () => {
  const pb = [...picks(1, 100, CLUBS), ...picks(2, 0, 99)]
  const gaps = pickGaps(pb)
  const fast = Math.round(fastGap(pb.length))
  assert.deepEqual(gaps.slice(0, 60), Array(60).fill(fast))
  assert.equal(gaps[60], FIRST_RAMP.start)
  assert.equal(gaps[60], 1000)
  assert.deepEqual(gaps.slice(60, 66), pickGaps(picks(0, 0, 6)))
  for (let k = 61; k < gaps.length; k++) assert.ok(gaps[k] <= gaps[k - 1])
})

test('after the user\'s pick the rest of the round plays at the usual pace, and the next round restarts the ramp', () => {
  // the playback after the user's pick at place 2 of round 1: the rest of round 1, then round 2's picks before his turn
  const pb = [...picks(0, 3, CLUBS), ...picks(1, 0, 20)]
  const gaps = pickGaps(pb)
  const fast = Math.round(fastGap(pb.length))
  const rest = CLUBS - 3
  assert.deepEqual(gaps.slice(0, rest), Array(rest).fill(fast))
  assert.equal(gaps[rest], FIRST_RAMP.start)
  assert.deepEqual(gaps.slice(rest, rest + 6), pickGaps(picks(0, 0, 6)))
})

test('the whole draft plays within 54 s and each wait for the user\'s turn within 12 s, for any place of the user\'s club', () => {
  let worst = 0
  let worstWait = 0
  for (let p = 0; p < CLUBS; p++) {
    const pbs = playbacks(places(p))
    const waits = pbs.map((pb) => sum(pickGaps(pb)))
    worst = Math.max(worst, sum(waits))
    worstWait = Math.max(worstWait, ...waits)
    assert.ok(sum(pbs.map(today)) <= ROUNDS * BUDGET + 1)
  }
  assert.ok(worst <= 54_000, `the whole draft ${worst} ms`)
  assert.ok(worstWait <= 12_000, `a wait ${worstWait} ms`)
})

test('a playback with no picks has no gaps', () => {
  assert.deepEqual(pickGaps([]), [])
})
