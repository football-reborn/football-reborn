// The Cups pane's steps (WM-131, WM-136): the order of the six cups, each cup's steps on its dates, the ties of a step and the step
// a cup opens on.
import assert from 'node:assert/strict'
import test from 'node:test'

import { cupKey, cupList, cupSteps, openingStep, stepTies, tieNote } from '../src/components/cup-steps.ts'
import { cupDate, matchdayDate } from '../src/i18n/t.ts'
import type { CupView, NextCupView } from '../src/worker/protocol.ts'

const tie = (homeId: number, awayId: number, played = true, neutral = false) => ({
  homeId, awayId, neutral, result: played ? { homeGoals: 1, awayGoals: 0, extraTime: false, penaltiesWinner: null, scorers: [] } : null,
})
const leagueCup = (rounds: CupView['rounds']): CupView => ({ kind: 'cup', cup: { kind: 'league', league: 2 }, rounds, groups: [], scorers: [] })
const continental: CupView = {
  kind: 'cup', cup: { kind: 'continental', cup: 0 }, rounds: [], scorers: [],
  groups: [{ clubIds: [1, 2, 3, 4], table: [], fixtures: [] }, { clubIds: [5, 6, 7, 8], table: [], fixtures: [] }],
}

test('the user\'s league cup comes first, then the two continental cups, then the other league cups', () => {
  assert.deepEqual(cupList(2, 4).map(cupKey), ['league-2', 'continental-0', 'continental-1', 'league-0', 'league-1', 'league-3'])
})

test('a league cup has six rounds on WM-136\'s dates; a continental cup its groups, semi-finals and final', () => {
  assert.deepEqual(cupSteps({ kind: 'league', league: 0 }).map((s) => `${s.stage}@${s.date}`),
    ['preliminary@2', 'last-32@6', 'last-16@11', 'quarter-final@17', 'semi-final@24', 'final@38'])
  assert.deepEqual(cupSteps({ kind: 'continental', cup: 1 }).map((s) => `${s.stage}@${s.date}`), ['group@3', 'semi-final@28', 'final@39'])
})

test('a step\'s ties are its round\'s, none before the round is drawn, and the group step has none', () => {
  const view = leagueCup([{ date: 2, ties: [tie(30, 31), tie(32, 33)] }])
  const [pre, last32] = cupSteps(view.cup)
  assert.equal(stepTies(view, pre)!.length, 2)
  assert.deepEqual(stepTies(view, last32), [])
  assert.equal(stepTies(continental, cupSteps(continental.cup)[0]), null)
})

test('a cup opens on the user\'s next cup date in it, else the step after his last win there or his last step, else the latest drawn step', () => {
  const next: NextCupView = { cup: { kind: 'league', league: 2 }, stage: 'last-32', date: 6, opponentId: null, home: null, neutral: false }
  const view = leagueCup([{ date: 2, ties: [tie(30, 31), tie(32, 33)] }])
  assert.equal(openingStep(view, 5, next), 1)
  assert.equal(openingStep(view, 31, null), 0, 'the round the user went out in')
  assert.equal(openingStep(view, 30, null), 1, 'the round after the one the user won')
  assert.equal(openingStep(view, 5, null), 0)
  assert.equal(openingStep(view, 5, null, true), 1, 'a bye in the user\'s league cup opens the last 32')
  assert.equal(openingStep(view, null, null, true), 1)
  assert.equal(openingStep(leagueCup([]), 5, null), 0)
  const later = leagueCup([{ date: 2, ties: [tie(30, 31)] }, { date: 6, ties: [tie(1, 30)] }, { date: 11, ties: [tie(1, 9)] }])
  assert.equal(openingStep(later, 30, null), 1, 'the round the user went out in')
  assert.equal(openingStep(later, 77, null), 2)
  assert.equal(openingStep(continental, 6, { ...next, cup: { kind: 'continental', cup: 0 }, stage: 'group', date: 5 }), 0)
  assert.equal(openingStep(continental, 6, next), 0)
})

test('a tie notes extra time and the penalty winner, and nothing for 90 minutes', () => {
  assert.equal(tieNote({ extraTime: false, penaltiesWinner: null }), null)
  assert.equal(tieNote(null), null)
  assert.deepEqual(tieNote({ extraTime: true, penaltiesWinner: 7 }), { extraTime: true, penaltiesWinner: 7 })
})

test('a final stored on another date gives the final step that date', () => {
  const lc = leagueCup([{ date: 33, ties: [tie(1, 2, true, true)] }])
  const lcSteps = cupSteps(lc.cup, lc.rounds)
  assert.equal(lcSteps.at(-1)?.stage, 'final')
  assert.equal(lcSteps.at(-1)?.date, 33)
  assert.deepEqual(stepTies(lc, lcSteps.at(-1)!), lc.rounds[0].ties)
  assert.equal(openingStep(lc, 1, null), lcSteps.length - 1)
  const cc: CupView = { ...continental, rounds: [{ date: 38, ties: [tie(1, 2, true, true)] }] }
  const ccSteps = cupSteps(cc.cup, cc.rounds)
  assert.equal(ccSteps.at(-1)?.stage, 'final')
  assert.equal(ccSteps.at(-1)?.date, 38)
  assert.deepEqual(stepTies(cc, ccSteps.at(-1)!), cc.rounds[0].ties)
  assert.equal(openingStep(cc, 1, null), ccSteps.length - 1)
})

test('a cup date is three days after its matchday, and date 39 the Sunday after matchday 38', () => {
  for (let date = 1; date <= 38; date++)
    assert.equal(cupDate(1, date).getTime(), matchdayDate(1, date).getTime() + 3 * 86_400_000, `date ${date}`)
  assert.equal(cupDate(1, 39).getTime(), matchdayDate(1, 39).getTime(), 'date 39')
  assert.equal(cupDate(1, 39).getUTCDay(), 0, 'date 39 is a Sunday')
})
