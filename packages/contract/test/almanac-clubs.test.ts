import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'

import { ALMANAC_CLUBS_FILE, ALMANAC_VERSION, almanacClubs, clubsPlayedFor, validateAlmanacClubs, type AlmanacBlock, type AlmanacIndex, type AlmanacLegend } from '../src/index.ts'
import { writeAlmanac } from '../src/write.ts'

const legend = (id: number, rows: Partial<AlmanacLegend> = {}): AlmanacLegend => ({ id, seasons: [], stays: [], national: [], awards: [], ...rows })

test('a legend played for a club with appearances in a season, a period row there, or a stay off the review list (WM-144)', () => {
  const l = legend(7, {
    seasons: [
      { season: '1995/96', club: 3, apps: 30, source: 'table' },
      { season: '1996/97', club: 5, apps: 0, goals: 2, source: 'table' },   // no appearance: not a club he played for
      { season: '1997', club: 9, source: 'period' },
      { season: '1998', clubName: 'Valdora', apps: 12, source: 'sonar' },    // outside the pack
    ],
    stays: [{ club: 11, from: 1990, to: 1992 }, { club: 13, from: 1988, to: 1989, review: true }, { clubName: 'Kastria', from: 1999, to: 2000 }],
  })
  assert.deepEqual(clubsPlayedFor(l), [3, 9, 11])
})

test('a club named twice counts once, and a legend with no pack club has an empty list', () => {
  assert.deepEqual(clubsPlayedFor(legend(1, { seasons: [{ season: '1990', club: 4, apps: 1, source: 'table' }], stays: [{ club: 4, from: 1990, to: 1991 }] })), [4])
  assert.deepEqual(clubsPlayedFor(legend(2)), [])
})

test('the clubs file lists every legend by id, in id order, with the version and the source date', () => {
  const file = almanacClubs([legend(9, { stays: [{ club: 2, from: 1990, to: 1991 }] }), legend(3)], '2026-11-15T00:00:00.000Z')
  assert.equal(file.almanacVersion, ALMANAC_VERSION)
  assert.equal(file.sourceGeneratedAt, '2026-11-15T00:00:00.000Z')
  assert.deepEqual(Object.keys(file.legends), ['3', '9'])
  assert.deepEqual(file.legends, { 3: [], 9: [2] })
  assert.deepEqual(validateAlmanacClubs(file, new Set([3, 9]), new Set([2])), [])
})

test('the clubs file is rejected with a wrong version, no date, or no legends object', () => {
  assert.equal(validateAlmanacClubs(null).length, 1)
  const msgs = validateAlmanacClubs({ almanacVersion: ALMANAC_VERSION + 1, legends: [] }).map((e) => e.message)
  assert.ok(msgs.some((m) => m.includes('almanacVersion')))
  assert.ok(msgs.some((m) => m.includes('sourceGeneratedAt')))
  assert.ok(msgs.some((m) => m.includes('legends object')))
})

test('a clubs entry is rejected for a key that is no id, a list out of order or repeated, or a club that is no whole number', () => {
  const file = (legends: Record<string, unknown>) => ({ almanacVersion: ALMANAC_VERSION, sourceGeneratedAt: 'x', legends })
  assert.match(validateAlmanacClubs(file({ '07': [1] }))[0].message, /not an id/)
  assert.match(validateAlmanacClubs(file({ 7: [3, 1] }))[0].message, /out of order or twice/)
  assert.match(validateAlmanacClubs(file({ 7: [1, 1] }))[0].message, /out of order or twice/)
  assert.match(validateAlmanacClubs(file({ 7: [1.5] }))[0].message, /list of club ids/)
  assert.match(validateAlmanacClubs(file({ 7: 'Valdora' }))[0].message, /list of club ids/)
})

test('a clubs file is rejected for a legend outside the pack, a legend of the pack it leaves out, or a club the pack lacks', () => {
  const file = { almanacVersion: ALMANAC_VERSION, sourceGeneratedAt: 'x', legends: { 7: [3], 8: [99] } }
  const msgs = validateAlmanacClubs(file, new Set([7, 9]), new Set([3])).map((e) => e.message)
  assert.ok(msgs.includes('legend 8 is not in the pack'))
  assert.ok(msgs.includes('legend 8 names missing club 99'))
  assert.ok(msgs.includes('1 legend(s) of the pack have no entry, first 9'))
})

const made: string[] = []
const mk = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'almanac-clubs-')); made.push(d); return d }
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }) })
const tmp = mk
const block = (): AlmanacBlock => ({ almanacVersion: ALMANAC_VERSION, block: '000', legends: [legend(7, { stays: [{ club: 3, from: 1995, to: 1997 }] })] })
const index = (): AlmanacIndex => ({ almanacVersion: ALMANAC_VERSION, sourceGeneratedAt: '2026-11-05T00:00:00.000Z', legends: 1, blocks: [{ block: '000', first: 7, last: 7 }] })

test('writeAlmanac writes clubs.json beside the blocks and the index', () => {
  const dir = path.join(tmp(), 'almanac')
  const clubs = almanacClubs(block().legends, '2026-11-05T00:00:00.000Z')
  assert.equal(writeAlmanac(dir, [block()], index(), new Set([3]), clubs).ok, true)
  assert.deepEqual(fs.readdirSync(dir).sort(), ['000.json', ALMANAC_CLUBS_FILE, 'index.json'])
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, ALMANAC_CLUBS_FILE), 'utf8')), clubs)
})

test('writeAlmanac leaves the directory as it was when the clubs file misses a legend of the blocks', () => {
  const dir = path.join(tmp(), 'almanac')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'index.json'), '{}')
  const result = writeAlmanac(dir, [block()], index(), new Set([3]), { almanacVersion: ALMANAC_VERSION, sourceGeneratedAt: 'x', legends: {} })
  assert.equal(result.ok, false)
  assert.deepEqual(fs.readdirSync(dir), ['index.json'])
})
