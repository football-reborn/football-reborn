import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'

import { ALMANAC_BLOCK_SIZE, ALMANAC_VERSION, almanacBlockFile, validateAlmanacBlock, validateAlmanacIndex, type AlmanacBlock, type AlmanacIndex } from '../src/index.ts'
import { writeAlmanac } from '../src/write.ts'

function almanacFixture(): AlmanacBlock {
  return {
    almanacVersion: ALMANAC_VERSION,
    block: '000',
    legends: [{
      id: 7,
      seasons: [
        { season: '1995/96', club: 3, apps: 30, goals: 4, source: 'table' },
        { season: '1996/97', club: 3, apps: 28, conceded: 21, source: 'table' },
        { season: '1997', clubName: 'Valdora', apps: 12, goals: 2, source: 'sonar' },
        { season: '1998', clubName: 'Valdora', source: 'period' },
      ],
      stays: [{ club: 3, from: 1995, to: 1997, apps: 58, goals: 4 }, { clubName: 'Valdora', from: 1997, to: 1998 }, { clubName: 'Kastria', from: 1990, to: 1992, review: true }],
      national: [{ team: 'Italy', from: 1996, to: 1998, apps: 5, goals: 1, years: [{ year: 1996, apps: 5, goals: 1, source: 'table' }, { year: 1997, source: 'period' }] }],
      awards: [{ name: 'Serie A', season: '1995/96', team: 'Torrena', source: 'wikipedia' }, { name: "Ballon d'Or", season: '1996', source: 'wikidata' }],
    }],
  }
}

const indexFixture = (): AlmanacIndex => ({
  almanacVersion: ALMANAC_VERSION, sourceGeneratedAt: '2026-11-05T00:00:00.000Z', legends: 150,
  blocks: [{ block: '000', first: 1, last: 120 }, { block: '001', first: 121, last: 300 }],
})

const codes = (errors: { message: string }[]) => errors.map((e) => e.message).join('; ')

test('a well-formed block passes, with the clubs it names', () => {
  assert.deepEqual(validateAlmanacBlock(almanacFixture(), new Set([3])), [])
})

test('a block over the block size is rejected', () => {
  const block = almanacFixture()
  block.legends = Array.from({ length: ALMANAC_BLOCK_SIZE + 1 }, (_, i) => ({ id: i + 1, seasons: [], stays: [], national: [], awards: [] }))
  assert.match(codes(validateAlmanacBlock(block)), /101 legends/)
})

test('legends out of order are rejected, because the index searches them by id', () => {
  const block = almanacFixture()
  block.legends = [{ ...block.legends[0], id: 9 }, { ...block.legends[0], id: 8 }]
  assert.match(codes(validateAlmanacBlock(block)), /not in id order/)
})

test('a season label outside the two shapes is rejected', () => {
  const block = almanacFixture()
  block.legends[0].seasons[0].season = '1995-96'
  assert.match(codes(validateAlmanacBlock(block)), /season label/)
})

test('a row with both a club id and a club name is rejected', () => {
  const block = almanacFixture()
  block.legends[0].seasons[0].clubName = 'Torrena'
  assert.match(codes(validateAlmanacBlock(block)), /one club, not two/)
})

test('a table row with no number is rejected', () => {
  const block = almanacFixture()
  block.legends[0].seasons[0] = { season: '1995/96', club: 3, source: 'table' }
  assert.match(codes(validateAlmanacBlock(block)), /needs a number/)
})

test('a row corrected by hand carries the source editor, with or without numbers, on every list that has a source', () => {
  const block = almanacFixture()
  block.legends[0].seasons.push({ season: '1999', clubName: 'Valdora', source: 'editor' }, { season: '2000', clubName: 'Valdora', apps: 3, source: 'editor' })
  block.legends[0].national[0].years.push({ year: 1998, source: 'editor' }, { year: 1999, apps: 1, goals: 0, source: 'editor' })
  block.legends[0].awards.push({ name: 'Coppa Italia', season: '1995/96', source: 'editor' })
  assert.deepEqual(validateAlmanacBlock(block, new Set([3])), [])
})

test('an empty season row names what to write in its place', () => {
  const block = almanacFixture()
  block.legends[0].seasons[0] = { season: '95-96', source: 'editor' } as never
  const messages = codes(validateAlmanacBlock(block, new Set([3])))
  assert.match(messages, /season label 95-96: write 1995\/96, or 1995 for a league played in the calendar year/)
  assert.match(messages, /needs a club/)
})

test('a fractional or negative figure is rejected, which a divided total would produce', () => {
  for (const apps of [10.5, -1]) {
    const block = almanacFixture()
    block.legends[0].seasons[0].apps = apps
    assert.match(codes(validateAlmanacBlock(block)), /whole number/)
  }
})

test('a stay on the review list keeps its numbers out', () => {
  const block = almanacFixture()
  block.legends[0].stays[2].apps = 40
  assert.match(codes(validateAlmanacBlock(block)), /review/)
})

test('an index passes when its blocks are ordered and do not overlap', () => {
  assert.deepEqual(validateAlmanacIndex(indexFixture()), [])
})

test('overlapping blocks are rejected', () => {
  const index = indexFixture()
  index.blocks[1].first = 100
  assert.match(codes(validateAlmanacIndex(index)), /overlap/)
})

test('the index finds the block of a legend and no block for an id outside them', () => {
  assert.equal(almanacBlockFile(indexFixture(), 1), '000.json')
  assert.equal(almanacBlockFile(indexFixture(), 120), '000.json')
  assert.equal(almanacBlockFile(indexFixture(), 121), '001.json')
  assert.equal(almanacBlockFile(indexFixture(), 301), null)
})

const made: string[] = []
const mk = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'almanac-write-')); made.push(d); return d }
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }) })
const tmp = mk

test('writeAlmanac writes the blocks and the index, and replaces an earlier build whole', () => {
  const dir = path.join(tmp(), 'almanac')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, '099.json'), '{}')
  const index: AlmanacIndex = { ...indexFixture(), legends: 1, blocks: [{ block: '000', first: 7, last: 7 }] }
  const result = writeAlmanac(dir, [almanacFixture()], index, new Set([3]))
  assert.equal(result.ok, true)
  assert.deepEqual(fs.readdirSync(dir).sort(), ['000.json', 'index.json'])
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, '000.json'), 'utf8')), almanacFixture())
})
