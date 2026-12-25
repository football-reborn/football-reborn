// the goals and cards the stop sheet prints, gathered from the followed match's events.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { NO_FACTS, addFacts, shownFacts } from '../src/components/match/facts.ts'
import type { MatchEventView, MatchMinuteView } from '../src/worker/protocol.ts'

const ev = (e: Partial<MatchEventView>) => ({ act: false, side: 'home', minute: 1, plus: 0, cloneId: null, shooterId: null, ownBy: null, penalty: false, ...e }) as MatchEventView
const names = [1, 2, 3, 4].map((cloneId) => ({ cloneId, name: { code: `C${cloneId}` } })) as unknown as MatchMinuteView['names']
const view = (...events: MatchEventView[]) => ({ events, names })

test('goals, own goals and cards are gathered minute after minute, and a minute with none leaves the facts as they are', () => {
  let f = addFacts(NO_FACTS, view(ev({ act: true, kind: 'goal', minute: 12, cloneId: 1, shooterId: 2, penalty: true }), ev({ act: true, kind: 'save', minute: 12 })))
  assert.equal(addFacts(f, view(ev({ act: true, kind: 'keep', minute: 13 }))), f)
  f = addFacts(f, view(ev({ kind: 'yellow', side: 'away', minute: 30, cloneId: 3 }), ev({ act: true, kind: 'own-goal', side: 'away', minute: 31, cloneId: 4, ownBy: 1 })))
  assert.deepEqual(f.goals.map((g) => [g.side, g.minute, g.cloneId, g.ownBy, g.penalty]), [['home', 12, 2, null, true], ['away', 31, null, 1, false]])
  assert.deepEqual(f.goals.map((g) => g.name ?? g.ownName), [{ code: 'C2' }, { code: 'C1' }])
  assert.deepEqual(f.cards.map((c) => [c.side, c.minute, c.cloneId, c.kind, c.name]), [['away', 30, 3, 'yellow', { code: 'C3' }]])
  assert.deepEqual(NO_FACTS, { goals: [], cards: [] })
})

test('with the engine ahead of the page only what the page has shown is told', () => {
  const f = addFacts(NO_FACTS, view(
    ev({ act: true, kind: 'goal', minute: 5, shooterId: 1 }), ev({ kind: 'yellow', minute: 45, plus: 1, cloneId: 2 }),
    ev({ act: true, kind: 'goal', minute: 45, plus: 2, shooterId: 2 }), ev({ kind: 'red', side: 'away', minute: 45, plus: 2, cloneId: 3 }),
  ))
  const shown = shownFacts(f, [1, 0], { minute: 45, plus: 1 })
  assert.deepEqual([shown.goals.length, shown.cards.map((c) => c.cloneId)], [1, [2]])
  const all = shownFacts(f, [2, 0], { minute: 45, plus: 2 })
  assert.deepEqual([all.goals.length, all.cards.length], [2, 2])
})
