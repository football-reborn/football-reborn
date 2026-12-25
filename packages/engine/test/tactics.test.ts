// tactics.ts: WM-53's neutral setting, WM-54's fit and WM-55's multipliers (runtime-design §9.12).
import assert from 'node:assert/strict'
import test from 'node:test'

import { WM55 } from '../src/constants.ts'
import { NEUTRAL_TACTICS } from '../src/lineup.ts'
import { NEUTRAL_FIT, goalMultipliers, injuryMultiplier, pressLost } from '../src/tactics.ts'
import type { Tactics } from '../src/types.ts'

const at = (t: Partial<Tactics>): Tactics => ({ ...NEUTRAL_TACTICS, ...t })

test('WM-53: neutral sliders give multipliers of exactly 1 whatever the fit', () => {
  const g = goalMultipliers(NEUTRAL_TACTICS, { tempo: 1, width: -1, pressing: 0.5, lineHeight: -0.5 }, NEUTRAL_TACTICS, { tempo: -1, width: 1, pressing: 0, lineHeight: 1 })
  assert.equal(g.own, 1)
  assert.equal(g.opp, 1)
  assert.equal(injuryMultiplier(NEUTRAL_TACTICS), 1)
  assert.equal(pressLost(3), 1)
})

test('WM-55: the two sides see one slider from opposite ends', () => {
  const fit = { ...NEUTRAL_FIT, lineHeight: 0.6 }
  const home = goalMultipliers(at({ lineHeight: 5 }), fit, NEUTRAL_TACTICS, NEUTRAL_FIT)
  const away = goalMultipliers(NEUTRAL_TACTICS, NEUTRAL_FIT, at({ lineHeight: 5 }), fit)
  assert.equal(home.own, away.opp)
  assert.equal(home.opp, away.own)
  assert.ok(Math.abs(home.opp - (1 + 2 * WM55.lineHeight.a - 2 * WM55.lineHeight.c * 0.6)) < 1e-12)
})

test('WM-55: tempo costs injuries only above 3; pressing moves no λ and scales the other side\'s lost balls', () => {
  assert.equal(injuryMultiplier(at({ tempo: 1 })), 1)
  assert.ok(Math.abs(injuryMultiplier(at({ tempo: 5 })) - 1.06) < 1e-12)
  assert.equal(injuryMultiplier(at({ pressing: 5 })), 1)
  const g = goalMultipliers(at({ pressing: 5 }), { ...NEUTRAL_FIT, pressing: 1 }, NEUTRAL_TACTICS, NEUTRAL_FIT)
  assert.deepEqual(g, { own: 1, opp: 1 })
  assert.deepEqual([1, 2, 3, 4, 5].map(pressLost), [0.956, 0.982, 1, 1.015, 1.042])
})
