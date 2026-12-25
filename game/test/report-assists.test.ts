// the report's Summary gives each goal's assist as the match page's marks read it: the scorer is the goal's shooter, else its
// clone; the assist the clone who made it when he is not the scorer; an own goal has neither.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { goalAssists } from '../src/components/match/report.ts'
import type { CloneNameView, GoalView, MatchMinuteView } from '../src/worker/protocol.ts'

const name = (id: number) => ({ cloneId: id, name: { dnaName: null, dnaPrimeYear: null, given: `C${id}` } as unknown as CloneNameView })
const goal = (side: 'home' | 'away', o: { kind?: string; act?: boolean; cloneId: number | null; shooterId?: number | null; makerId?: number | null }) => ({
  kind: 'goal', act: true, side, shooterId: null, makerId: null, ...o,
})
const record = (events: ReturnType<typeof goal>[]) => ({ names: [1, 2, 3, 4].map(name), events } as unknown as MatchMinuteView)
const scored = (side: 'home' | 'away', cloneId: number | null): GoalView => ({ cloneId, name: null, side, minute: 10, plus: 0, penalty: false, ownBy: null, ownName: null })

test('each goal\'s assist is its maker when he is not the scorer; an own goal and a goal made by its scorer have none', () => {
  const v = record([
    goal('home', { cloneId: 9, shooterId: 1, makerId: 2 }),                 // shot by 1, made by 2
    goal('home', { cloneId: 1, makerId: 1 }),                                // a run of his own
    goal('away', { kind: 'own-goal', cloneId: 3, makerId: 4 }),              // an own goal names no one
    goal('away', { kind: 'goal', act: false, cloneId: 4 }),                  // an event after the action, not a goal again
    goal('away', { cloneId: 4, shooterId: null, makerId: 3 }),
  ])
  const out = goalAssists(v, [scored('home', 1), scored('home', 1), scored('away', null), scored('away', 4)])
  assert.deepEqual(out?.map((n) => n && (n.name as unknown as { given: string }).given), ['C2', null, null, 'C3'])
})

test('a record whose goals are not the result\'s gives no assist at all', () => {
  const v = record([goal('home', { cloneId: 1, makerId: 2 })])
  assert.equal(goalAssists(v, [scored('away', 1)]), null)
  assert.equal(goalAssists(v, [scored('home', 3)]), null)
  assert.equal(goalAssists(v, []), null)
})
