// The draft's candidates at the ticker's played position: while the ticker plays the picks the user's command recorded, a clone the
// engine has already given away stays listed as free until his pick plays, then shows taken for LINGER ms, then leaves; the count
// of free clones drops as each pick plays; when the playback has played and every taken clone has left, the list is the engine's
// free clones. Rounds whose role is not the board's leave the list as it is.
import assert from 'node:assert/strict'
import test from 'node:test'

import { LINGER, boardCandidates, heldCandidates, leftAt, type TickerPick } from '../src/stores/draft.ts'
import type { CloneRowView, DraftView, Role } from '../src/worker/protocol.ts'

const row = (cloneId: number, role: Role): CloneRowView => ({
  kind: 'clone-row', cloneId, role, age: 25, mainPosition: role === 'P' ? 'GK' : role === 'D' ? 'CDF' : role === 'M' ? 'CMF' : 'CFW',
  name: { firstName: `C${cloneId}`, dnaCode: 'ABC', generation: 1, dnaName: null } as unknown as CloneRowView['name'], shirt: null,
  categories: [], injuredFor: 0, academy: false, clubId: null, marketValueK: 0, wageK: null, contractEnd: null, listed: false, askingK: null, condition: 100, suspendedFor: 0,
})
const pick = (round: number, n: number, clubId: number, cloneId: number): TickerPick => ({ round, pick: n, clubId, cloneId, name: null })

/** Round 2 (defenders) after the user's pick in round 1: the rest of round 1 took keepers 11–13, round 2's first three clubs took
 *  defenders 21–23 before the user's turn. The view is the engine's after the command; `held`, the keepers the command was given. */
const USER = 1
const keepers = [10, 11, 12, 13, 14].map((id) => row(id, 'P'))
const defenders = [20, 21, 22, 23, 24, 25].map((id) => row(id, 'D'))
const view = {
  kind: 'draft', round: 1, rounds: 7, role: 'D', onTheClock: USER, pick: 3, turns: 8,
  picks: [], pickedRows: defenders.filter((r) => [21, 22, 23].includes(r.cloneId)),
  candidates: defenders.filter((r) => ![21, 22, 23].includes(r.cloneId)), quota: {}, squad: [],
} as unknown as DraftView
const log: TickerPick[] = [
  pick(0, 0, 5, 30), pick(0, 1, 6, 31),                       // an earlier playback, played before the command
  pick(0, 2, USER, 10),                                       // the user's pick, played at once
  pick(0, 3, 7, 11), pick(0, 4, 8, 12), pick(0, 5, 9, 13),    // the rest of round 1: keepers
  pick(1, 0, 9, 21), pick(1, 1, 8, 22), pick(1, 2, 7, 23),    // round 2 before the user's turn: defenders
]
const playFrom = 2

test('while the ticker plays, the board role\'s pool is the view\'s free clones and the clones of the picks still in the playback', () => {
  const pool = heldCandidates(view, log, playFrom, keepers)
  assert.deepEqual(pool.map((r) => r.cloneId), [20, 24, 25, 21, 22, 23])
})

test('a pick not played yet leaves the pool as it is: the clone is listed free and the count keeps him', () => {
  const pool = heldCandidates(view, log, playFrom, keepers)
  // the user's pick and round 1's keepers have played: none is a defender, so nothing changes
  const b = boardCandidates(pool, log, playFrom, 6, 6)
  assert.equal(b.gone.size, 0)
  assert.equal(b.taken.size, 0)
  assert.equal(b.free, 6)
})

test('the count of free clones falls by one as each pick of the role plays, and the played clone shows taken with his club', () => {
  const pool = heldCandidates(view, log, playFrom, keepers)
  const counts = [6, 7, 8, 9].map((played) => boardCandidates(pool, log, playFrom, played, 6).free)
  assert.deepEqual(counts, [6, 5, 4, 3])
  const b = boardCandidates(pool, log, playFrom, 8, 6)
  assert.deepEqual([...b.taken], [[21, 9], [22, 8]])
  assert.equal(b.gone.size, 0)
})

test('a taken clone leaves once the linger has passed; the count does not change again', () => {
  const pool = heldCandidates(view, log, playFrom, keepers)
  const b = boardCandidates(pool, log, playFrom, 9, 7)
  assert.deepEqual([...b.gone], [21])
  assert.deepEqual([...b.taken.keys()], [22, 23])
  assert.equal(b.free, 3)
  assert.equal(boardCandidates(pool, log, playFrom, 9, 9).free, 3)
})

test('when every pick has played and left, the listed clones are the engine\'s free clones', () => {
  const pool = heldCandidates(view, log, playFrom, keepers)
  const b = boardCandidates(pool, log, playFrom, log.length, log.length)
  assert.deepEqual(pool.filter((r) => !b.gone.has(r.cloneId) && !b.taken.has(r.cloneId)).map((r) => r.cloneId), view.candidates.map((r) => r.cloneId))
  assert.equal(b.free, view.candidates.length)
  assert.equal(b.taken.size, 0)
})

test('the user\'s own pick in a round of the board\'s role shows taken too', () => {
  // round 3 drafts defenders again: after the user's pick of 20 in round 2, the rest of round 2 took 24
  const v3 = { ...view, round: 2, pickedRows: [], candidates: [row(25, 'D')] } as unknown as DraftView
  const l3: TickerPick[] = [...log, pick(1, 3, USER, 20), pick(1, 4, 9, 24)]
  const pool = heldCandidates(v3, l3, 9, view.candidates)
  assert.deepEqual(pool.map((r) => r.cloneId), [25, 20, 24])
  const b = boardCandidates(pool, l3, 9, 10, 9)
  assert.deepEqual([...b.taken], [[20, USER]])
  assert.equal(b.free, 2)
})

test('a played pick leaves after LINGER ms; a pick played with no time (Skip, a resumed career) leaves at once', () => {
  const shownAt: number[] = []
  shownAt[6] = 1000; shownAt[7] = 1040
  assert.equal(leftAt(shownAt, 6, 8, 1000 + LINGER - 1, LINGER), 6)
  assert.equal(leftAt(shownAt, 6, 8, 1000 + LINGER, LINGER), 7)
  assert.equal(leftAt(shownAt, 6, 8, 1040 + LINGER, LINGER), 8)
  // picks 8 and 9 played by Skip: no time
  assert.equal(leftAt(shownAt, 7, 10, 1040 + LINGER, LINGER), 10)
  // under reduced motion the linger is 0: every played pick leaves at once
  assert.equal(leftAt(shownAt, 6, 8, 1000, 0), 7)
  assert.equal(leftAt(shownAt, 6, 8, 1040, 0), 8)
})
