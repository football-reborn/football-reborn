// the bench's run through the game's host and its report, on the official almanac's game data: the four-league world needs more DNA
// than the synthetic pack holds. One season takes about a minute of CPU.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import { buildPackIndex } from '@football-reborn/engine'

import { REPORT_OPS, quantile, reportRows, reportText, type BenchPartial } from '../src/bench/report.ts'
import type { BenchResult } from '../src/worker/protocol.ts'
import { ensureGameData } from '../../scripts/official-almanac.ts'
import { fixtureHost } from './fixture.ts'

const official = () => {
  const runtime = JSON.parse(fs.readFileSync(ensureGameData().runtime, 'utf8')) as RuntimePack
  return buildPackIndex(runtime, 'official')
}
const clubs = () => JSON.parse(fs.readFileSync(ensureGameData().clubs, 'utf8')) as AlmanacClubs

test('the bench report lists every §19.8 operation for a one-season run in Node', async () => {
  const { session, pushes } = fixtureHost({
    loadPack: async (onProgress) => { onProgress('index', true); return official() },
    loadClubs: async () => clubs(),
    loadAlmanacLegend: async () => null,
  })
  const r = await session({ type: 'bench', seed: 'g13d', seasons: 1 })
  assert.ok(r.ok, JSON.stringify(r))
  const result = r.result as BenchResult
  assert.deepEqual(result.bench, { seed: 'g13d', seasons: 1 })
  assert.ok(result.packLoadMs !== null && result.packLoadMs >= 0)
  assert.equal(result.ops.matchday.length, 38)
  for (const op of ['create-career', 'season', 'summer-window', 'winter-window', 'save'] as const) assert.equal(result.ops[op].length, 1, op)
  assert.equal(result.ops['window-day'].length, 31)   // 21 summer days and 10 winter days (WM-91)
  assert.equal(result.ops['friendly-day'].length, 4)   // the user's friendlies on window days 5, 9, 13 and 17 (WM-214)
  assert.equal(result.ops.rollover.length, 0)          // season 1 starts with no rollover
  assert.ok(result.saveGzipBytes > 0 && result.saveGzipBytes < result.saveJsonBytes)
  const progress = pushes.filter((p) => p.push === 'bench-progress')
  assert.equal(progress.length, 1)
  assert.ok(progress[0].push === 'bench-progress' && progress[0].season === 1 && progress[0].ops.matchday.length === 38 && progress[0].ops.season.length === 1)

  const rows = reportRows(result)
  assert.deepEqual(rows.map((x) => x.op), REPORT_OPS.map((x) => x.op))
  const text = reportText(result)
  for (const { label } of REPORT_OPS) assert.ok(text.includes(label), label)
  assert.match(text, /Worker heap after the run: [\d.]+ MB/)
  assert.match(text, /Save at season 1: [\d.]+ (KB|MB) JSON, [\d.]+ (KB|MB) gzip/)
  const matchday = rows.find((x) => x.op === 'matchday')!
  assert.equal(matchday.count, 38)
  assert.equal(matchday.withinBudget, matchday.max! <= 1_200)
})

test('quantile takes the nearest rank', () => {
  assert.equal(quantile([], 0.5), null)
  assert.equal(quantile([5, 1, 3], 0.5), 3)
  assert.equal(quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9), 9)
  assert.equal(quantile([4], 0.9), 4)
})

test('a report after a season lists the seasons so far, and an invalid run says so first', () => {
  const ops = Object.fromEntries(REPORT_OPS.filter((x) => x.op !== 'pack-load').map((x) => [x.op, [] as number[]])) as BenchPartial['ops']
  ops.matchday.push(300, 400)
  ops.season.push(15_000)
  const partial: BenchPartial = { bench: { seed: '1', seasons: 3 }, packLoadMs: 900, ops }
  const rows = reportRows(partial)
  assert.equal(rows.find((x) => x.op === 'season')!.count, 1)
  assert.equal(rows.find((x) => x.op === 'matchday')!.max, 400)

  const text = reportText(partial, { played: 1 })
  assert.ok(text.includes('Partial report: 1 of 3 seasons played'))
  assert.ok(!text.includes('INVALID'))
  assert.ok(!text.includes('Worker heap'))   // the heap and the save are measured at the end

  const bad = reportText(partial, { played: 1, invalid: ['the page went to the background after 80 s'] }).split('\n')
  assert.equal(bad[0], 'Football Reborn engine bench')
  assert.match(bad[1], /^INVALID RUN, restart it .*the page went to the background after 80 s$/)

  const full = reportText({ ...partial, heapBytes: null, saveJsonBytes: 2048, saveGzipBytes: 1024 }, { played: 3 })
  assert.ok(!full.includes('Partial report'))
  assert.ok(full.includes('Save at season 3'))
})
