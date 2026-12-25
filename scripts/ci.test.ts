// The helpers of the test workflows (scripts/ci/): the shards' split, the merge of their reports and the paths conformance takes.
import assert from 'node:assert/strict'
import test from 'node:test'

import { covered } from './ci/conformance-paths.ts'
import { failures, merge, seconds } from './ci/e2e-merge.ts'
import { specOf, split } from './ci/e2e-shards.ts'

test('the split puts the heaviest file first onto the lightest shard, and the unknown ones at the median', () => {
  const files = ['e2e/a.spec.ts', 'e2e/b.spec.ts', 'e2e/c.spec.ts', 'e2e/d.spec.ts', 'e2e/e.spec.ts']
  const shards = split(files, { 'e2e/a.spec.ts': 100, 'e2e/b.spec.ts': 60, 'e2e/c.spec.ts': 50, 'e2e/d.spec.ts': 10 }, 2)
  assert.deepEqual(shards, [
    { shard: 1, files: 'e2e/a.spec.ts e2e/c.spec.ts', seconds: 150 },
    { shard: 2, files: 'e2e/b.spec.ts e2e/d.spec.ts e2e/e.spec.ts', seconds: 130 },
  ])
  assert.equal(split(files.slice(0, 2), {}, 4).length, 2, 'never more shards than files')
})

test('a file is named as Playwright reads it from game/, and a missing one is refused', () => {
  for (const arg of ['boot', 'boot.spec.ts', 'e2e/boot.spec.ts', 'game/e2e/boot.spec.ts']) assert.equal(specOf(arg), 'e2e/boot.spec.ts')
  assert.throws(() => specOf('no-such-file'), /no Playwright file/)
})

test('the merged report holds every shard\'s suites, sums the counts and gives each file its seconds', () => {
  const suite = (file: string, ms: number, status: string) => ({ title: file, file, specs: [{ title: `${file} row`, tests: [{ results: [{ status, duration: ms }] }] }] })
  const { report, durations } = merge([
    { suites: [suite('a.spec.ts', 1500, 'passed')], stats: { expected: 1, unexpected: 0, flaky: 0, skipped: 0, duration: 2000 } },
    { suites: [suite('b.spec.ts', 2500, 'failed')], stats: { expected: 0, unexpected: 1, flaky: 0, skipped: 0, duration: 3000 } },
  ])
  assert.equal(report.suites.length, 2)
  assert.deepEqual(report.stats, { expected: 1, unexpected: 1, flaky: 0, skipped: 0, duration: 3000 })
  assert.deepEqual(durations, { 'e2e/a.spec.ts': 1.5, 'e2e/b.spec.ts': 2.5 })
  assert.deepEqual(failures(report.suites), ['b.spec.ts › b.spec.ts row'])
})

test('a file\'s seconds run from its first test\'s start to its last test\'s end, the shared hooks between them counted', () => {
  const at = (s: number, duration: number) => ({ status: 'passed', duration, startTime: new Date(Date.UTC(2026, 11, 12, 20, 0, s)).toISOString() })
  assert.equal(seconds([at(0, 2000), at(10, 3000), at(4, 1000)]), 13)
  assert.equal(seconds([{ status: 'passed', duration: 1500 }, at(0, 500)]), 2, 'a result with no start: the durations summed')
  assert.equal(seconds([]), 0)
})

test('conformance takes the changed paths a spec area covers and leaves out the others', () => {
  assert.deepEqual(covered(['game/src/App.tsx', '.github/workflows/e2e.yml', 'README.md', 'packages/engine/src/match.ts']),
    ['game/src/App.tsx', 'packages/engine/src/match.ts'])
})
