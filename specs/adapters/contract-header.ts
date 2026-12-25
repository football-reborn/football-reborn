// Executes specs/contract-header.tsv: checkRuntimePack, the header checks the worker runs on a runtime pack before it builds
// the index (runtime-design §4.4, T1), and the gzip copy writeRuntimePack writes beside the JSON.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

import { buildRuntimePack, checkRuntimePack, type ContentPack } from '../../packages/contract/src/index.ts'
import { writeRuntimePack } from '../../packages/contract/src/write.ts'
import { applyAssignments, contentPackFixture, type Json } from '../../packages/contract/test/fixture.ts'
import type { RowExecutors, SpecRow } from '../../scripts/conformance.ts'

const runtimeOfFixture = (): Json => buildRuntimePack(contentPackFixture() as ContentPack) as unknown as Json

export const rows: RowExecutors = {
  'PCK-086': (row: SpecRow) => {
    assert.equal(row.when, 'runtime pack of fixture')
    assert.equal(row.expect, 'header accepted')
    assert.deepEqual(checkRuntimePack(runtimeOfFixture()), [])
  },
  // `runtime pack of fixture with <assignment> | <assignment> …`, each case rejected with the code at its place in `expect`.
  'PCK-087': (row: SpecRow) => {
    const cases = /^runtime pack of fixture with (.+)$/.exec(row.when)?.[1].split(' | ')
    const codes = /^rejected: (.+)$/.exec(row.expect)?.[1].split(' | ')
    assert.ok(cases && codes && cases.length === codes.length, `unrecognised row: ${row.when} / ${row.expect}`)
    cases.forEach((assignment, i) => {
      assert.deepEqual(checkRuntimePack(applyAssignments(runtimeOfFixture(), assignment)).map((e) => e.code), [codes[i]], assignment)
    })
  },
  'PCK-088': (row: SpecRow) => {
    assert.equal(row.when, 'writeRuntimePack on fixture')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contract-header-'))
    try {
      const source = path.join(dir, 'content-pack.json'), out = path.join(dir, 'build', 'runtime-pack.json')
      fs.writeFileSync(source, JSON.stringify(contentPackFixture()))
      assert.ok(writeRuntimePack(source, out).ok)
      assert.deepEqual(fs.readdirSync(path.dirname(out)).sort(), ['runtime-pack.json', 'runtime-pack.json.gz'])
      assert.deepEqual(gunzipSync(fs.readFileSync(`${out}.gz`)), fs.readFileSync(out))
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  },
}
