// UI-2878: the Market's opening order, affordableFirst.
import assert from 'node:assert/strict'

import { affordableFirst } from '../src/components/player-table.ts'
import type { CloneRowView, Slot } from '../src/worker/protocol.ts'

/** A row with only the fields affordableFirst reads. */
function row(cloneId: number, marketValueK: number, mainPosition: Slot = 'CMF', at?: CloneRowView['at']): CloneRowView {
  return { cloneId, marketValueK, mainPosition, at } as unknown as CloneRowView
}

const ids = (rows: readonly CloneRowView[]): number[] => rows.map((r) => r.cloneId)

/** UI-2878: affordableFirst puts rows within the room first, then those over it, in-position rows before out-of-position ones, each group in its input order. */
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
}
