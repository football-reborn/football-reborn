// a position chosen in the filters orders the rows by fit: main-position clones first, then the others by band descending; a tap on
// Position sorts on that rank first and the existing position rank after.
import assert from 'node:assert/strict'
import test from 'node:test'

import { byFit, sortRows } from '../src/components/player-table.ts'
import type { CloneRowView, Slot } from '../src/worker/protocol.ts'

const CATEGORIES = (['technical', 'physical', 'mental', 'tactical', 'goalkeeping'] as const).map((category) => ({ category, stars: 3 }))
const row = (cloneId: number, mainPosition: Slot, at?: { slot: Slot; band: 1 | 2 | 3 | 4 }, role: CloneRowView['role'] = 'M'): CloneRowView => ({
  kind: 'clone-row', cloneId, name: { firstName: `Player${cloneId}`, dnaCode: 'ABC', generation: 1, dnaName: null, dnaPrimeYear: null }, shirt: null, role, age: 24,
  mainPosition, categories: CATEGORIES, injuredFor: 0, academy: false, clubId: 1, marketValueK: 100, wageK: 10, contractEnd: 2, listed: false, askingK: null, condition: 100,
  suspendedFor: 0, ...(at ? { at } : {}),
})
const ids = (rows: readonly CloneRowView[]) => rows.map((r) => r.cloneId)

test('byFit puts the main-position rows first, then the others by band descending, keeping the order of ties and of rows without at', () => {
  const a = row(1, 'CMF', { slot: 'CMF', band: 4 })
  const b = row(2, 'CDM', { slot: 'CMF', band: 2 })
  const c = row(3, 'CMF', { slot: 'CMF', band: 4 })
  const d = row(4, 'LMF', { slot: 'CMF', band: 4 })
  const e = row(5, 'CAM', { slot: 'CMF', band: 1 })
  const g = row(6, 'RDM', { slot: 'CMF', band: 2 })
  const plain = row(7, 'CMF')
  assert.deepEqual(ids(byFit([g, b, d, e, a, c, plain])), [a.cloneId, c.cloneId, d.cloneId, g.cloneId, b.cloneId, e.cloneId, plain.cloneId])
  const none = [row(8, 'CMF'), row(9, 'CDF', undefined, 'D')]
  assert.deepEqual(ids(byFit(none)), ids(none))
})

test('sortRows on position uses the fit rank first, then the existing position rank, with the direction applied', () => {
  const a = row(1, 'CMF', { slot: 'CMF', band: 4 })
  const b = row(2, 'CDM', { slot: 'CMF', band: 2 })
  const c = row(3, 'CMF', { slot: 'CMF', band: 4 })
  const d = row(4, 'LMF', { slot: 'CMF', band: 4 })
  const e = row(5, 'CAM', { slot: 'CMF', band: 1 })
  const g = row(6, 'RDM', { slot: 'CMF', band: 2 })
  const input = [g, b, d, e, a, c]
  assert.deepEqual(ids(sortRows(input, { key: 'position', desc: false })), [a, c, d, b, g, e].map((r) => r.cloneId))
  assert.deepEqual(ids(sortRows(input, { key: 'position', desc: true })), [e, g, b, d, a, c].map((r) => r.cloneId))
  const plain = [row(10, 'CFW', undefined, 'F'), row(11, 'CDF', undefined, 'D'), row(12, 'CMF', undefined, 'M')]
  assert.deepEqual(ids(sortRows(plain, { key: 'position', desc: false })), [11, 12, 10])
})
