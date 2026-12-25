// Executes specs/contract-people.tsv, the rows of the content pack's people and the legend page's full name, with the
// helpers of the contract area; split from specs/contract.tsv, which holds the 40 rows an area may carry. Fixtures come
// from each row's `when`.
import assert from 'node:assert/strict'

import { fullName } from '../../game/src/screens/legend-name.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { accepted, rejected } from './contract.ts'

// `… <columns joined by |>: <a|b|…>; <a|b|…>` → one record a fixture, `-` read as none.
export function fixtures(when: string): Record<string, string | null>[] {
  const m = /^.*?fixture people ([\w|]+): (.+?)(?:; then .*)?$/.exec(when)
  assert.ok(m, `unrecognised when: ${when}`)
  const cols = m[1].split('|')
  return m[2].split('; ').map((f) => {
    const cells = f.split('|')
    assert.equal(cells.length, cols.length, `fixture ${f}`)
    return Object.fromEntries(cols.map((c, i) => [c, cells[i] === '-' ? null : cells[i]]))
  })
}

// `<label>: a, b, …` of an expect cell, up to its `;`.
export const listOf = (expect: string, label: string): string[] => {
  const m = new RegExp(`(?:^|; )${label}: ([^;]*)`).exec(expect)
  assert.ok(m, `no "${label}" in ${expect}`)
  return m[1].split(', ')
}

const pageFull = (p: Record<string, string | null>) =>
  fullName({ knownAs: p.knownAs!, firstName: p.firstName!, lastName: p.lastName!, fullName: p.fullName ?? null })

export const rows: RowExecutors = {
  'PCK-041': rejected,
  'PCK-042': rejected,
  'PCK-043': rejected,
  'PCK-044': rejected,
  'PCK-045': rejected,
  'PCK-046': accepted,
  'PCK-105'(row) {
    const shown = fixtures(row.when).map((p) => pageFull(p) ?? '-')
    assert.deepEqual(shown, listOf(row.expect, 'full name shown'), 'the full name under the known name')
  },
}
