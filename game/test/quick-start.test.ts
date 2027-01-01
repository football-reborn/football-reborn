// Quick start's answer to a waiting decision: another club's bid for one of the user's clones is refused, an AI buyer's
// wait request is answered no, and any other decision is left for the user.
import assert from 'node:assert/strict'
import test from 'node:test'

import { quickAnswer } from '../src/app/quick-start.ts'
import type { CareerView, Decision } from '../src/worker/protocol.ts'

const career = (decisions: Decision[] = []): CareerView => ({
  kind: 'career', season: 1, phase: { name: 'summer-window', day: 5, matchday: null }, userClubId: 3, league: 0, division: 0, budgetK: 1000,
  nextFixture: null, nextCup: null, lastCup: null, followed: false, almanac: null, manager: null, board: null, sacking: null, moments: [],
  decisions, offers: [], version: 1, squadProblems: [], friendlies: [], areas: [0, 1, 2, 3], areaNames: ['', '', '', ''], secunda: true, lineupPolicy: 'balanced',
} as unknown as CareerView)

test('a bid for one of the user\'s clones is refused with walk-away, and a loan request the same', () => {
  assert.deepEqual(quickAnswer(career([{ kind: 'negotiation-reply', negotiationId: 7 }])), { type: 'walk-away', negotiationId: 7 })
  assert.deepEqual(quickAnswer(career([{ kind: 'negotiation-reply', negotiationId: 8 }])), { type: 'walk-away', negotiationId: 8 })
})

test('a wait request is answered no', () => {
  assert.deepEqual(quickAnswer(career([{ kind: 'wait-request', negotiationId: 9 }])), { type: 'answer-wait', negotiationId: 9, yes: false })
})

test('a draft pick, a lineup problem and an empty list leave the decision for the user', () => {
  assert.equal(quickAnswer(career([{ kind: 'draft-pick', round: 0, role: 'D', pick: 0 }])), null)
  assert.equal(quickAnswer(career([{ kind: 'lineup-invalid', problems: [] }])), null)
  assert.equal(quickAnswer(career()), null)
})
