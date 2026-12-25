// Executes specs/contract-open-almanac.tsv: readOpenAlmanac, the reader of an Open Football Almanac's built file (DEC-112),
// on the built fixture of packages/contract/test/open-almanac-fixture.ts.
import assert from 'node:assert/strict'

import { LEAGUE_SIZE, buildRuntimePack, checkRuntimePack, readOpenAlmanac, validateContentPack } from '../../packages/contract/src/index.ts'
import { builtFixture, gameValues, smallBuiltFixture, type Json } from '../../packages/contract/test/open-almanac-fixture.ts'
import type { RowExecutors, SpecRow } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'PCK-116': (row: SpecRow) => {
    assert.equal(row.when, 'readOpenAlmanac of the built fixture of 22 clubs')
    const { pack, almanac } = readOpenAlmanac(builtFixture())
    assert.equal(pack.clubs.length, 22)
    assert.deepEqual(validateContentPack(pack), [])
    assert.deepEqual(checkRuntimePack(buildRuntimePack(pack, almanac)), [])
    assert.equal(pack.fictionalClubs.filter((f) => f.competition === 1).length, LEAGUE_SIZE)
  },
  'PCK-117': (row: SpecRow) => {
    const clubs = Number(/^readOpenAlmanac of the built fixture cut to (\d+) clubs$/.exec(row.when)?.[1])
    const codes = /^rejected: (.+)$/.exec(row.expect)?.[1].split(' | ')
    assert.ok(clubs && codes, `unrecognised row: ${row.when} / ${row.expect}`)
    assert.deepEqual(validateContentPack(readOpenAlmanac(smallBuiltFixture(clubs)).pack).map((e) => e.code), codes)
  },
  'PCK-118': (row: SpecRow) => {
    const versions = /^readOpenAlmanac of the built fixture of format (.+)$/.exec(row.when)?.[1].split(' | ')
    const message = /^throws: (.+)$/.exec(row.expect)?.[1]
    assert.ok(versions && message, `unrecognised row: ${row.when} / ${row.expect}`)
    for (const version of versions) assert.throws(() => readOpenAlmanac(builtFixture(version)), (e: Error) => e.message.endsWith(message), version)
  },
  // the game's values under extensions.footballReborn, invented when missing, set aside when malformed or repeated.
  'PCK-119': (row: SpecRow) => {
    const m = /^clone name (.+), short name (\S+), DNA code (\S+); load report empty$/.exec(row.expect)
    assert.ok(m && row.when.endsWith('in extensions.footballReborn'), `unrecognised row: ${row.when} / ${row.expect}`)
    const { pack, ids, report } = readOpenAlmanac(builtFixture())
    const club = pack.fictionalClubs.find((f) => f.id === ids.clubs.get('ashmere-1880'))!
    assert.deepEqual([club.name, club.shortName, pack.people.find((p) => p.id === ids.people.get('orrin-tavela-1960'))!.dnaCode], [m[1], m[2], m[3]])
    assert.deepEqual(report, [])
  },
  'PCK-120': (row: SpecRow) => {
    const count = Number(/^readOpenAlmanac of the built fixture's (\d+) clubs with no clone name$/.exec(row.when)?.[1])
    assert.ok(count && row.expect.includes('Latin place and epithet'), `unrecognised row: ${row.when} / ${row.expect}`)
    const read = (built: Json) => {
      const r = readOpenAlmanac(built)
      return new Map([...r.ids.clubs].map(([id, n]) => [id, r.pack.fictionalClubs.find((f) => f.id === n)!]))
    }
    const reversed = builtFixture()
    reversed.clubs = Object.fromEntries(Object.entries(reversed.clubs).reverse())
    const plain = read(builtFixture()), again = read(reversed)
    const invented = [...plain].filter(([id]) => id !== 'ashmere-1880')
    assert.equal(invented.length, count)
    for (const [id, f] of invented) {
      assert.match(String(f.name), /^[A-Z][a-z]+ [A-Z][a-z]+$/)
      assert.deepEqual([again.get(id)!.name, again.get(id)!.shortName], [f.name, f.shortName])
    }
    assert.equal(new Set([...plain.values()].map((f) => f.name)).size, plain.size)
    assert.equal(new Set([...plain.values()].map((f) => f.shortName)).size, plain.size)
  },
  'PCK-121': (row: SpecRow) => {
    const m = /^each set aside for an invented value; load report lists (\d+): (.+)$/.exec(row.expect)
    assert.ok(m, `unrecognised row: ${row.when} / ${row.expect}`)
    const built = builtFixture(), game = gameValues(built)
    game.clubs.cloneName['brackwater-1881'] = 'Cinis Maris'
    game.clubs.cloneName['cindervale-1882'] = ' '
    game.clubs.cloneShortName['brackwater-1881'] = 'CMA'
    game.clubs.cloneShortName['cindervale-1882'] = 'cm'
    game.people.dnaCode['orrin-tavelb-1961'] = 'BVW'
    game.people.dnaCode['orrin-tavelc-1962'] = 'BV'
    const { pack, report } = readOpenAlmanac(built)
    assert.equal(report.length, Number(m[1]))
    assert.deepEqual([...new Set(report.map((r) => r.reason))].sort(), m[2].split(' | ').sort())
    for (const issue of report) assert.ok(issue.used && issue.used !== issue.value, `${issue.file} ${issue.field}`)
    assert.equal(new Set(pack.fictionalClubs.map((f) => f.name)).size, pack.fictionalClubs.length)
    assert.equal(new Set(pack.people.map((p) => p.dnaCode)).size, pack.people.length)
  },
}
