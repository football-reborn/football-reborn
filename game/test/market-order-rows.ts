// UI-2878: the Market's Within your reach filter, withinReach, and the split of a head's order, inPositionFirst.
import assert from 'node:assert/strict'

import { inPositionFirst, withinReach } from '../src/components/player-table.ts'
import type { CloneRowView, Slot } from '../src/worker/protocol.ts'

interface RowOptions {
  clubId?: number | null
  askingK?: number | null
  loanListed?: boolean
  mainPosition?: Slot
  at?: CloneRowView['at']
}

/** A row with only the fields withinReach and inPositionFirst read. */
function row(cloneId: number, marketValueK: number, opts: RowOptions = {}): CloneRowView {
  return {
    cloneId, marketValueK,
    clubId: opts.clubId === undefined ? 1 : opts.clubId,
    askingK: opts.askingK ?? null,
    loanListed: opts.loanListed ?? false,
    mainPosition: opts.mainPosition ?? 'CMF',
    at: opts.at,
  } as unknown as CloneRowView
}

const ids = (rows: readonly CloneRowView[]): number[] => rows.map((r) => r.cloneId)

/** UI-2878: withinReach keeps the rows within the room in input order; inPositionFirst puts rows out of position after the others. */
export function ui2878(): void {
  const roomK = 10000

  assert.deepEqual(
    ids(withinReach([30000, 12000, 10000, 9000, 4000, 2500].map((v, i) => row(i + 1, v)), roomK)),
    [3, 4, 5, 6],
    'values on both sides of the room and one equal to it: within kept, input order kept',
  )

  assert.deepEqual(
    ids(withinReach([row(1, 20000, { askingK: 8000 }), row(2, 5000, { askingK: 12000 })], roomK)),
    [1],
    'an asking price under the room with a value over it is kept; an asking price over the room with a value under it is left out',
  )

  assert.deepEqual(
    ids(withinReach([row(1, 50000, { clubId: null }), row(2, 50000, { loanListed: true })], roomK)),
    [1, 2],
    'a free agent over the room is kept and a loan-listed clone over the room is kept',
  )

  assert.deepEqual(
    ids(withinReach([
      row(1, 12000),
      row(2, 4000),
      row(3, 20000, { clubId: null }),
      row(4, 9000, { askingK: 9500 }),
      row(5, 50000, { loanListed: true }),
      row(6, 2500),
    ], roomK)),
    [2, 3, 4, 5, 6],
    'input order kept across club clones, a free agent and a loan-listed clone',
  )

  assert.deepEqual(ids(withinReach([row(1, 20000), row(2, 30000), row(3, 4000)], roomK, new Set([2]))), [2, 3], 'a clone of the user\'s talks over the room is kept')

  assert.deepEqual(
    ids(withinReach([row(1, 20000), row(2, 30000), row(3, 4000)], roomK, undefined, (r) => r.cloneId === 1)),
    [1, 3],
    'a clone over the room who can sign with no fee for next season is kept',
  )

  assert.deepEqual(ids(withinReach([], roomK)), [], 'an empty input gives an empty array')

  const at: CloneRowView['at'] = { slot: 'CMF', band: 4 }
  assert.deepEqual(
    ids(inPositionFirst([
      row(1, 1000, { mainPosition: 'CDF', at }),
      row(2, 1000, { mainPosition: 'CMF', at }),
      row(3, 1000, { mainPosition: 'CDF', at }),
      row(4, 1000, { mainPosition: 'CMF', at }),
    ])),
    [2, 4, 1, 3],
    'in position first, out of position after, input order kept in each group',
  )

  assert.deepEqual(
    ids(inPositionFirst([row(1, 1000), row(2, 1000), row(3, 1000)])),
    [1, 2, 3],
    'with no at the input order is kept',
  )
}
