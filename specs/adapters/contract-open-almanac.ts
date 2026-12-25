// Executes specs/contract-open-almanac.tsv: readOpenAlmanac, the reader of an Open Football Almanac's built file (DEC-112),
// on the built fixture of packages/contract/test/open-almanac-fixture.ts.
import assert from 'node:assert/strict'

import { LEAGUE_SIZE, buildRuntimePack, checkRuntimePack, packByCountry, readOpenAlmanac, validateContentPack } from '../../packages/contract/src/index.ts'
import { builtFixture, gameValues, smallBuiltFixture, type Json } from '../../packages/contract/test/open-almanac-fixture.ts'
import type { RowExecutors, SpecRow } from '../../scripts/conformance.ts'

/** The format 1.2 fixture with two areas, each main club naming one (the last club, which no player's main club, names none). */
function withAreas(mutate?: (built: Json) => void): Json {
  const built = builtFixture('1.2')
  built.manifest.areas = [{ id: 'north', name: 'Northern League' }, { id: 'south', name: 'Southern League' }]
  Object.keys(built.clubs).sort().slice(0, 21).forEach((id, i) => { built.clubs[id].area = i % 2 ? 'south' : 'north' })
  mutate?.(built)
  return built
}

const KEPT_OUT = (built: Json) => { built.clubs['ashmere-1880'].playable = false; delete built.clubs['ashmere-1880'].area }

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
  'PCK-124': (row: SpecRow) => {
    assert.equal(row.when, 'readOpenAlmanac of the built fixture of format 1.2 with two areas in the manifest and each main club naming one')
    const built = withAreas(), { pack, almanac, ids } = readOpenAlmanac(built)
    assert.deepEqual(validateContentPack(pack), [])
    const runtime = buildRuntimePack(pack, almanac)
    assert.deepEqual(runtime.areas, ['Northern League', 'Southern League'])
    const order = Object.keys(built.clubs).sort()
    for (const [id, n] of ids.clubs) {
      const f = runtime.fictionalClubs.find((x) => x.id === n)!
      assert.equal(f.area, order.indexOf(id) < 21 ? order.indexOf(id) % 2 : undefined, id)
    }
  },
  'PCK-125': (row: SpecRow) => {
    assert.equal(row.when, 'readOpenAlmanac of the built fixture of format 1.2 with a main club playable false')
    const { pack, almanac, ids } = readOpenAlmanac(withAreas(KEPT_OUT))
    assert.deepEqual(validateContentPack(pack), [])
    const runtime = buildRuntimePack(pack, almanac)
    assert.deepEqual(checkRuntimePack(runtime), [])
    const id = ids.clubs.get('ashmere-1880')!, f = runtime.fictionalClubs.find((x) => x.id === id)!
    assert.equal(f.heritage, 0)
    assert.equal(f.playable, false)
    assert.ok(runtime.players.some((p) => p.club === id))
    assert.notEqual(f.competition, 1)
  },
  'PCK-126': (row: SpecRow) => {
    const variants = /^readOpenAlmanac of the built fixture of format 1\.2 with (.+)$/.exec(row.when)?.[1].split(' | ')
    const code = /^rejected: (.+)$/.exec(row.expect)?.[1]
    assert.ok(variants && code, `unrecognised row: ${row.when} / ${row.expect}`)
    assert.deepEqual(variants, ['one area', 'a name of 41 characters', 'a club naming an unlisted area', 'a main club with no area'])
    const cases = [
      withAreas((b) => { b.manifest.areas = [b.manifest.areas[0]] }),
      withAreas((b) => { b.manifest.areas[0].name = 'a'.repeat(41) }),
      withAreas((b) => { b.clubs['ashmere-1880'].area = 'west' }),
      withAreas((b) => { delete b.clubs['ashmere-1880'].area }),
    ]
    for (const [i, built] of cases.entries()) {
      const codes = validateContentPack(readOpenAlmanac(built).pack).map((e) => e.code)
      assert.ok(codes.length > 0 && codes.every((c) => c === code), `${variants[i]}: ${codes.join(', ')}`)
    }
  },
  'PCK-127': (row: SpecRow) => {
    assert.equal(row.when, "packByCountry of the pack of PCK-124 with PCK-125's club")
    const built = withAreas(KEPT_OUT), { pack, almanac } = readOpenAlmanac(built)
    const byCountry = packByCountry(buildRuntimePack(pack, almanac))
    assert.equal('areas' in byCountry, false)
    for (const f of byCountry.fictionalClubs) {
      assert.equal('area' in f, false)
      assert.equal('playable' in f, false)
    }
    const plain = readOpenAlmanac(builtFixture('1.2')), plainRuntime = buildRuntimePack(plain.pack, plain.almanac)
    for (const f of byCountry.fictionalClubs) assert.equal(f.heritage, plainRuntime.fictionalClubs.find((x) => x.id === f.id)!.heritage, `club ${f.id}`)
  },
}
