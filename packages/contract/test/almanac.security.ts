import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'

import { ALMANAC_VERSION, type AlmanacBlock, type AlmanacIndex } from '../src/index.ts'
import { writeAlmanac } from '../src/write.ts'

const good = (): AlmanacBlock => ({
  almanacVersion: ALMANAC_VERSION, block: '000',
  legends: [{ id: 7, seasons: [{ season: '1995/96', club: 3, apps: 30, goals: 4, source: 'table' }], stays: [], national: [], awards: [] }],
})
const index: AlmanacIndex = { almanacVersion: ALMANAC_VERSION, sourceGeneratedAt: '2026-11-05T00:00:00.000Z', legends: 1, blocks: [{ block: '000', first: 7, last: 7 }] }

// A rejected build must name the fault and leave the previous almanac as it was.
const made: string[] = []
const mk = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'almanac-sec-')); made.push(d); return d }
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }) })
function assertRejected(block: unknown, expected: RegExp, blockIndex: AlmanacIndex = index) {
  const dir = path.join(mk(), 'almanac')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, '000.json'), 'previous')
  const result = writeAlmanac(dir, [block as AlmanacBlock], blockIndex, new Set([3]))
  assert.equal(result.ok, false)
  if (!result.ok) {
    assert.match(result.errors.map((e) => e.message).join('; '), expected)
    assert.ok(result.errors.every((e) => e.code === 'almanac'))
  }
  assert.deepEqual(fs.readdirSync(dir), ['000.json'])
  assert.equal(fs.readFileSync(path.join(dir, '000.json'), 'utf8'), 'previous')
}

const withSeason = (row: Record<string, unknown>) => {
  const block = good() as unknown as { legends: { seasons: unknown[] }[] }
  block.legends[0].seasons[0] = row
  return block
}

test('T1: a wrong almanacVersion is rejected and the previous almanac stays', () => {
  assertRejected({ ...good(), almanacVersion: ALMANAC_VERSION + 1 }, /almanacVersion/)
})

test('T1: a game rating in an almanac file is rejected and the previous almanac stays', () => {
  const block = good() as unknown as { legends: Record<string, unknown>[] }
  block.legends[0].statureScore = 6
  assertRejected(block, /statureScore/)
  assertRejected(withSeason({ season: '1995/96', club: 3, apps: 30, finishing: 200, source: 'table' }), /finishing/)
})

test('T1: a game rating on a row corrected by hand is rejected and the previous almanac stays', () => {
  assertRejected(withSeason({ season: '1995/96', club: 3, apps: 30, statureScore: 6, source: 'editor' }), /statureScore/)
})

test('T1: a number with no source is rejected and the previous almanac stays', () => {
  assertRejected(withSeason({ season: '1995/96', club: 3, apps: 30 }), /source/)
})

test('T1: a period row carrying a number is rejected and the previous almanac stays', () => {
  assertRejected(withSeason({ season: '1995/96', club: 3, apps: 30, source: 'period' }), /period/)
})

test('T1: a row naming a club missing from the pack is rejected and the previous almanac stays', () => {
  assertRejected(withSeason({ season: '1995/96', club: 99, apps: 30, source: 'table' }), /club 99/)
})

test('T1: a block outside the index is rejected and the previous almanac stays', () => {
  assertRejected(good(), /legend 7/, { ...index, blocks: [{ block: '000', first: 8, last: 9 }] })
})

test('T1: a block name that leaves the almanac folder is rejected and the previous almanac stays', () => {
  assertRejected({ ...good(), block: '../000' }, /block name/)
})

test('T1: an almanac that is not an object is rejected and the previous almanac stays', () => {
  assertRejected('not a block', /not an object/)
})
