// UI-2878: the Market's opening order, affordableFirst, and the split of a head's order, withinFirst.
import assert from 'node:assert/strict'

import { affordableFirst, withinFirst } from '../src/components/player-table.ts'
import type { CloneRowView, Slot } from '../src/worker/protocol.ts'

/** A row with only the fields affordableFirst and withinFirst read. */
function row(cloneId: number, marketValueK: number, mainPosition: Slot = 'CMF', at?: CloneRowView['at']): CloneRowView {
  return { cloneId, marketValueK, mainPosition, at } as unknown as CloneRowView
}

const ids = (rows: readonly CloneRowView[]): number[] => rows.map((r) => r.cloneId)

/** UI-2878: affordableFirst puts rows within the room first, then those over it, in-position rows before out-of-position ones, each group in its input order; withinFirst puts rows within the room first, then those over it, each group in its input order, with no split on the main position. */
export function ui2878(): void {
  const roomK = 10000

  assert.deepEqual(
    ids(affordableFirst([30000, 12000, 10000, 9000, 4000, 2500].map((v, i) => row(i + 1, v)), roomK)),
    [3, 4, 5, 6, 1, 2],
    'values on both sides of the room, one equal to it: within first, input order kept',
  )

  assert.deepEqual(
    ids(affordableFirst([8000, 9000, 11000, 15000].map((v, i) => row(i + 1, v)), roomK)),
    [1, 2, 3, 4],
    'equal tiers keep the input order',
  )

  const at: CloneRowView['at'] = { slot: 'CMF', band: 4 }
  assert.deepEqual(
    ids(affordableFirst([
      row(1, 20000, 'CMF', at),
      row(2, 9000, 'CMF', at),
      row(3, 15000, 'CDF', at),
      row(4, 5000, 'CDF', at),
      row(5, 3000, 'CMF', at),
    ], roomK)),
    [2, 5, 1, 4, 3],
    'with a slot searched: in position within, in position over, out of position within, out of position over',
  )

  assert.deepEqual(ids(affordableFirst([], roomK)), [], 'an empty input gives an empty array')

  assert.deepEqual(
    ids(withinFirst([30000, 12000, 10000, 9000, 4000, 2500].map((v, i) => row(i + 1, v)), roomK)),
    [3, 4, 5, 6, 1, 2],
    'withinFirst: values on both sides of the room, one equal to it, within first, input order kept',
  )

  assert.deepEqual(
    ids(withinFirst([8000, 9000, 11000, 15000].map((v, i) => row(i + 1, v)), roomK)),
    [1, 2, 3, 4],
    'withinFirst: equal tiers keep the input order',
  )

  assert.deepEqual(
    ids(withinFirst([
      row(1, 20000, 'CMF', at),
      row(2, 9000, 'CMF', at),
      row(3, 15000, 'CDF', at),
      row(4, 5000, 'CDF', at),
      row(5, 3000, 'CMF', at),
    ], roomK)),
    [2, 4, 5, 1, 3],
    'withinFirst: no split on the main position, only within the room before over it, input order kept in each group',
  )

  assert.deepEqual(ids(withinFirst([], roomK)), [], 'withinFirst: an empty input gives an empty array')
}
