// Executes specs/contract-kits.tsv: each fictional club of the runtime pack carries the colours of the home kit of its first
// original that has one, the shirt and the second colour: the pattern's on a striped, hooped or halved shirt, else the trim, then the shorts, when they differ from the shirt; `absent` is a club with no kit key.
// A kit colour that is not #rrggbb is refused by the content pack's validator.
import assert from 'node:assert/strict'

import { buildRuntimePack, type ContentPack } from '../../packages/contract/src/index.ts'
import { applyAssignments, contentPackFixture } from '../../packages/contract/test/fixture.ts'
import type { RowExecutors, SpecRow } from '../../scripts/conformance.ts'
import { rejected } from './contract.ts'

function kits(row: SpecRow) {
  const m = /^runtime pack of fixture with (.+)$/.exec(row.when)
  assert.ok(m, `unrecognised when: ${row.when}`)
  const runtime = buildRuntimePack(applyAssignments(contentPackFixture(), m[1]) as ContentPack) as unknown as Record<string, any>
  for (const part of row.expect.split('; ')) {
    const eq = part.indexOf('=')
    const keys = part.slice(0, eq).split('.')
    const parent = keys.slice(0, -1).reduce((node: any, k) => node?.[k], runtime)
    const want = part.slice(eq + 1)
    if (want === 'absent') assert.ok(!(keys[keys.length - 1] in parent), part)
    else assert.deepEqual(parent[keys[keys.length - 1]], JSON.parse(want), part.slice(0, eq))
  }
}

export const rows: RowExecutors = { 'PCK-098': kits, 'PCK-099': kits, 'PCK-100': rejected, 'PCK-101': kits }
