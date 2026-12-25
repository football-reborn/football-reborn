import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import { ALMANAC_VERSION, careerEnd, type AlmanacBlock, type AlmanacIndex, type AlmanacLegend, type AlmanacSeason, type AlmanacStay } from '../src/index.ts'
import { readAlmanac, writeAlmanac, writeRuntimePack } from '../src/write.ts'
import { contentPackFixture } from './fixture.ts'

const legend = (seasons: AlmanacSeason[], stays: AlmanacStay[] = [], id = 1): AlmanacLegend => ({ id, seasons, stays, national: [], awards: [] })
const row = (season: string, extra: Partial<AlmanacSeason> = {}): AlmanacSeason => ({ season, club: 1, source: 'table', ...extra })

test('the career ends with the end year of the last season played; a comeback row is not part of it', () => {
  assert.deepEqual(careerEnd(legend([row('1998/99'), row('2003/04'), row('2009/10', { comeback: true })]), 2026), { year: 2004, playing: false })
  assert.deepEqual(careerEnd(legend([row('1994')]), 2026), { year: 1995, playing: false })
})

test('a legend plays on with a row of the season before the Almanac year or later, or a stay with no end opened in the last seven years', () => {
  assert.deepEqual(careerEnd(legend([row('2025/26')]), 2026), { year: 2026, playing: true })
  assert.deepEqual(careerEnd(legend([row('2024/25')]), 2026), { year: 2025, playing: false })
  assert.deepEqual(careerEnd(legend([row('2012/13')], [{ club: 5, from: 2019 }]), 2026), { year: 2026, playing: true })
  assert.deepEqual(careerEnd(legend([row('2012/13')], [{ club: 5, from: 2018 }]), 2026), { year: 2013, playing: false })
  assert.deepEqual(careerEnd(legend([row('2012/13')], [{ club: 5, from: 2020, review: true }]), 2026), { year: 2013, playing: false })
  assert.deepEqual(careerEnd(legend([], [{ club: 5, from: 2021 }]), 2026), { year: 2026, playing: true })
})

test('no known end: no season, or a last season known only as a period of a stay with no end', () => {
  assert.equal(careerEnd(undefined, 2026), null)
  assert.equal(careerEnd(legend([]), 2026), null)
  assert.equal(careerEnd(legend([row('2010/11'), row('2011/12', { source: 'period' })], [{ club: 1, from: 2011 }]), 2026), null)
  assert.deepEqual(careerEnd(legend([row('2010/11'), row('2011/12', { source: 'period' })], [{ club: 1, from: 2011, to: 2012 }]), 2026), { year: 2012, playing: false })
})

test("the runtime pack takes each player's career end from the Almanac directory named beside the content pack", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'career-end-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const source = path.join(dir, 'content-pack.json'), out = path.join(dir, 'runtime-pack.json'), almanac = path.join(dir, 'almanac')
  fs.writeFileSync(source, JSON.stringify(contentPackFixture()))
  const block: AlmanacBlock = { almanacVersion: ALMANAC_VERSION, block: '000', legends: [legend([row('2001/02', { apps: 30 })], [], 1), legend([row('2025/26', { apps: 12 })], [], 2)] }
  const index: AlmanacIndex = { almanacVersion: ALMANAC_VERSION, sourceGeneratedAt: '2026-11-12T00:00:00.000Z', legends: 2, blocks: [{ block: '000', first: 1, last: 2 }] }
  assert.ok(writeAlmanac(almanac, [block], index, new Set([1, 21])).ok)
  assert.equal(readAlmanac(almanac).today, 2026)
  assert.ok(writeRuntimePack(source, out, almanac).ok)
  const players = JSON.parse(fs.readFileSync(out, 'utf8')).players
  assert.deepEqual(players.map((p: Record<string, unknown>) => [p.careerEnd, p.playing]), [[2002, undefined], [2026, true]])
  const broken = path.join(dir, 'broken')
  fs.mkdirSync(broken)
  fs.writeFileSync(path.join(broken, 'index.json'), JSON.stringify({ ...index, almanacVersion: 99 }))
  const refused = writeRuntimePack(source, path.join(dir, 'other.json'), broken)
  assert.equal(refused.ok, false)
  assert.equal(fs.existsSync(path.join(dir, 'other.json')), false)
})
