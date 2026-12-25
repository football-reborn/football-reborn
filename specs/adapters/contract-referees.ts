// Executes specs/contract-referees.tsv, the referee profiles of the content pack and of the runtime pack (DEC-85): a
// referee on an existing person, one referee per person, and the two keys a runtime referee carries.
import assert from 'node:assert/strict'

import { buildRuntimePack, type ContentPack } from '../../packages/contract/src/index.ts'
import { applyAssignments, contentPackFixture } from '../../packages/contract/test/fixture.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { rejected } from './contract.ts'

export const rows: RowExecutors = {
  'PCK-095': rejected,
  'PCK-096': rejected,
  'PCK-097'(row) {
    const m = /^runtime pack of fixture(?: with (.+))?$/.exec(row.when)
    assert.ok(m, `unrecognised when: ${row.when}`)
    const runtime = buildRuntimePack((m[1] ? applyAssignments(contentPackFixture(), m[1]) : contentPackFixture()) as ContentPack) as unknown as Record<string, any>
    for (const part of row.expect.split('; ')) {
      const eq = part.indexOf('=')
      const actual = part.slice(0, eq).split('.').reduce((node: any, k) => node?.[k], runtime)
      assert.deepEqual(actual, JSON.parse(part.slice(eq + 1)), part.slice(0, eq))
    }
  },
}
