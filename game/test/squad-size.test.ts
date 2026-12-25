// the squad problem line names WM-41's range from the protocol's WM41, which equals the engine's, so the copy follows the engine's
// 22 to 32 and never holds the numbers as literals (MKT-025).
import assert from 'node:assert/strict'
import test from 'node:test'

import { WM41 as ENGINE_WM41 } from '@football-reborn/engine'

import { squadProblemText } from '../src/components/lineup-text.ts'
import { WM41 } from '../src/worker/protocol.ts'

test('the protocol\'s WM41 equals the engine\'s range and role minimums', () => {
  assert.deepEqual(WM41, { min: ENGINE_WM41.min, max: ENGINE_WM41.max, roleMin: ENGINE_WM41.roleMin })
  assert.deepEqual([WM41.min, WM41.max], [22, 32])
})

test('the squad problem line names 22 and 32, and a role line its minimum', () => {
  assert.equal(squadProblemText({ code: 'squad-size', count: 33 }), 'The squad has 33 clones of 16 or more; it needs 22 to 32 by the end of the window.')
  assert.equal(squadProblemText({ code: 'squad-size', count: 21 }), 'The squad has 21 clones of 16 or more; it needs 22 to 32 by the end of the window.')
  assert.match(squadProblemText({ code: 'role-minimum', role: 'P', count: 1 }), /1 of the 2 /)
  assert.match(squadProblemText({ code: 'role-minimum', role: 'D', count: 5 }), /5 of the 6 /)
})
