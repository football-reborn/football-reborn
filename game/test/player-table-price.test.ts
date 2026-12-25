// Market › Search's Price sort orders by a clone's asking price when he has one and by his market value otherwise; the first tap
// puts the cheapest first, the second the dearest, and ties keep the order the rows came in.
import assert from 'node:assert/strict'
import test from 'node:test'

import { PRICE_SORT_KEY, firstDesc, nextSort, sortRows, type TableSort } from '../src/components/player-table.ts'
import type { CloneRowView, Slot } from '../src/worker/protocol.ts'

const CATEGORIES = (['technical', 'physical', 'mental', 'tactical', 'goalkeeping'] as const).map((category) => ({ category, stars: 3 }))
const row = (cloneId: number, marketValueK: number, askingK: number | null = null, mainPosition: Slot = 'CMF'): CloneRowView => ({
  kind: 'clone-row', cloneId, name: { firstName: `Player${cloneId}`, dnaCode: 'ABC', generation: 1, dnaName: null, dnaPrimeYear: null }, shirt: null, role: 'M', age: 24,
  mainPosition, categories: CATEGORIES, injuredFor: 0, academy: false, clubId: 1, marketValueK, wageK: 10, contractEnd: 2, listed: askingK !== null, askingK, condition: 100,
  suspendedFor: 0,
})
const ids = (rows: readonly CloneRowView[]) => rows.map((r) => r.cloneId)

test('Price sorts by asking price when there is one, else by market value, cheapest first and dearest first', () => {
  // 2 is listed under his value and moves first; 4 asks well over his value and moves last
  const input = [row(1, 500), row(2, 900, 300), row(3, 400), row(4, 100, 700)]
  assert.equal(PRICE_SORT_KEY, 'price')
  assert.equal(firstDesc(PRICE_SORT_KEY), false)
  assert.deepEqual(ids(sortRows(input, { key: 'price', desc: false })), [2, 3, 1, 4])
  assert.deepEqual(ids(sortRows(input, { key: 'price', desc: true })), [4, 1, 3, 2])
})

test('Price ties keep the order the rows came in', () => {
  const input = [row(3, 500), row(2, 900, 500), row(1, 500), row(4, 100)]
  assert.deepEqual(ids(sortRows(input, { key: 'price', desc: false })), [4, 3, 2, 1])
  assert.deepEqual(ids(sortRows(input, { key: 'price', desc: true })), [3, 2, 1, 4])
})

test('the first tap on Price is ascending and the second the other way', () => {
  const start: TableSort = { key: 'name', desc: false }
  const first = nextSort(start, PRICE_SORT_KEY)
  assert.deepEqual(first, { key: 'price', desc: false })
  assert.deepEqual(nextSort(first, PRICE_SORT_KEY), { key: 'price', desc: true })
})
