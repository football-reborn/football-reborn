// UI-3491: the run's tally of the user's league matchdays, counted from the simulate-progress pushes once a matchday, and the
// twenty place words every language gives its position sentence.
import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'

import { applyTexts, LANGS, loadTexts } from '../src/i18n/lang.ts'
import { t } from '../src/i18n/t.ts'
import { countRound, type Tally } from '../src/stores/league.ts'
import type { LiveRoundView, PhaseView, StandingRowView } from '../src/worker/protocol.ts'

afterEach(async () => { applyTexts('en', await loadTexts('en')) })

const row = (clubId: number, position: number): StandingRowView => ({
  position, clubId, played: 1, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0,
})

const USER = 10

const push = (
  matchday: number, homeId: number, awayId: number, homeGoals: number, awayGoals: number,
  { position = 1, passed = 'matchday' }: { position?: number; passed?: PhaseView['name'] } = {},
) => {
  const phase: PhaseView = { name: passed, day: null, matchday }
  const round: LiveRoundView = {
    table: {
      kind: 'standings', season: 1, division: 0,
      rows: [row(homeId, homeId === USER ? position : 2), row(awayId, awayId === USER ? position : 2)],
    },
    result: { matchday, division: 0, fixtures: [{ homeId, awayId, homeGoals, awayGoals }] },
    moves: [0, 0],
  }
  return { matchday, passed: phase, round }
}

test('countRound counts a league matchday once: a win, a draw, a loss, the same matchday again, a new season and no match of the user', () => {
  const user = USER, other = 20
  let state: { tally: Tally | null; last: number | null } = { tally: null, last: null }
  state = countRound(state.tally, state.last, push(5, user, other, 2, 1, { position: 4 }), user)
  assert.deepEqual(state, { tally: { matchdays: 1, won: 1, drawn: 0, lost: 0, position: 4 }, last: 5 })
  // the same matchday pushed again, a cup day or its league push, counts nothing more
  assert.deepEqual(countRound(state.tally, state.last, push(5, user, other, 2, 1, { passed: 'cup-day' }), user), state)
  assert.deepEqual(countRound(state.tally, state.last, push(5, user, other, 0, 3), user), state)
  // a draw away
  state = countRound(state.tally, state.last, push(6, other, user, 1, 1, { position: 3 }), user)
  assert.deepEqual(state.tally, { matchdays: 2, won: 1, drawn: 1, lost: 0, position: 3 })
  // a loss at home
  state = countRound(state.tally, state.last, push(7, user, other, 0, 2, { position: 6 }), user)
  assert.deepEqual(state.tally, { matchdays: 3, won: 1, drawn: 1, lost: 1, position: 6 })
  // a matchday with no fixture of the user
  assert.deepEqual(countRound(state.tally, state.last, push(8, 30, 40, 1, 0), user), state)
  // a cup day is not counted even when its matchday is new
  assert.deepEqual(countRound(state.tally, state.last, push(9, user, other, 1, 0, { passed: 'cup-day' }), user), state)
  // matchday 38 then matchday 1 of the next season counts on
  state = countRound(state.tally, state.last, push(38, user, other, 1, 0, { position: 2 }), user)
  state = countRound(state.tally, state.last, push(1, user, other, 1, 1, { position: 5 }), user)
  assert.deepEqual(state, { tally: { matchdays: 5, won: 2, drawn: 2, lost: 1, position: 5 }, last: 1 })
  // no user's club, nothing counted
  assert.deepEqual(countRound(null, null, push(1, user, other, 1, 0), null), { tally: null, last: null })
})

test('every language has twenty distinct place words and a position sentence for each', async () => {
  for (const lang of LANGS) {
    applyTexts(lang.id, await loadTexts(lang.id))
    const places = t('simulate.said.places').split(',')
    assert.equal(places.length, 20, lang.id)
    assert.equal(new Set(places).size, 20, lang.id)
    assert.ok(places.every((word) => word.trim() !== ''), lang.id)
    for (const [i, place] of places.entries()) assert.ok(t('simulate.said.position', { place }).includes(place), `${lang.id} ${i + 1}`)
  }
})
