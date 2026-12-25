// Next decision through the worker host never plays a match of the user's (CAR-054, game/test/next-decision-rows.ts). The Decisions
// block's cards and the card brought into view after an answer.
import assert from 'node:assert/strict'
import test from 'node:test'

import { decisionCards, nextDecisionTarget, type AnsweredDecision, type DecisionCard } from '../src/components/next-decision.ts'
import { car054 } from './next-decision-rows.ts'

test('CAR-054: from the Home before his friendly or his league match, Next decision applies no command and stops with reason match', car054)

const card = (key: string, cloneId: number | null): DecisionCard => ({ key, cloneId, decisionIndex: 0 })
const target = (cards: DecisionCard[], answered: AnsweredDecision) => nextDecisionTarget(cards, answered)

test('after an answer the next card for the same clone is chosen', () => {
  const cards = [card('bids-1', 1), card('negotiation-9', 2)]
  assert.equal(target(cards, { cloneId: 1, index: 0 }), 0)
  const later = [card('negotiation-7', 2), card('negotiation-8', 1)]
  // the answered card was last: the same clone's card before it is still brought into view
  assert.equal(target(later, { cloneId: 1, index: 2 }), 1)
  const atIndex = [card('negotiation-7', 2), card('negotiation-8', 1), card('negotiation-9', 1)]
  assert.equal(target(atIndex, { cloneId: 1, index: 1 }), 1)
})

test('with the same clone gone the card at the answered index stands in, or the last one', () => {
  const cards = [card('bids-2', 2), card('bids-3', 3)]
  assert.equal(target(cards, { cloneId: 1, index: 0 }), 0)
  assert.equal(target(cards, { cloneId: 1, index: 1 }), 1)
  // the last card answered: the last one left
  assert.equal(target(cards, { cloneId: 1, index: 2 }), 1)
})

test('with his two fee bids accepted, a loan asked for the same clone is chosen, not the clone before him', () => {
  const talk = (negotiationId: number, cloneId: number, kind: string) => ({ negotiationId, cloneId, side: 'seller', kind, stage: 'fee', fee: kind === 'loan' ? null : { offerK: 100 } })
  const cards = decisionCards([1, 5].map((negotiationId) => ({ kind: 'negotiation-reply', negotiationId })), [talk(1, 20, 'purchase'), talk(5, 10, 'loan')])
  assert.equal(target(cards, { cloneId: 10, index: 1 }), 1)
})

test('with no decision left nothing scrolls', () => {
  assert.equal(target([], { cloneId: 1, index: 0 }), null)
  assert.equal(target([], { cloneId: null, index: 2 }), null)
})

test('a bids group is one card, keyed bids-<cloneId>, so its remaining bids and the next clone take the card indices', () => {
  const decisions = [
    { kind: 'negotiation-reply', negotiationId: 1 },
    { kind: 'negotiation-reply', negotiationId: 2 },
    { kind: 'negotiation-reply', negotiationId: 3 },
    { kind: 'negotiation-reply', negotiationId: 4 },
  ]
  const bid = (negotiationId: number, cloneId: number) => ({
    negotiationId, cloneId, side: 'seller', kind: 'purchase', stage: 'fee', fee: { offerK: 100 },
  })
  const negotiations = [bid(1, 10), bid(2, 10), bid(3, 10), bid(4, 20)]
  const cards = decisionCards(decisions, negotiations)
  assert.deepEqual(cards.map((c) => [c.key, c.cloneId]), [['bids-10', 10], ['negotiation-4', 20]])
  // the group's three decisions are one card at index 0; with the clone gone the next card takes that index
  assert.equal(target(cards, { cloneId: 10, index: 0 }), 0)
  assert.equal(target([cards[1]], { cloneId: 10, index: 0 }), 0)
})
