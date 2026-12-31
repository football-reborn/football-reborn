// the reader of an Open Football Almanac's built file. A built file of invented people and 22 invented clubs becomes a
// content pack that validateContentPack passes and a runtime pack that checkRuntimePack passes, with each gap of the format
// filled by the reader's rule (src/open-almanac.ts).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildRuntimePack, checkRuntimePack, freeCode, nearestColour, packByCountry, readOpenAlmanac, starMidpoint, toStars, validateAlmanacBlock, validateContentPack,
} from '../src/index.ts'

import { builtFixture, gameValues, smallBuiltFixture, type Json } from './open-almanac-fixture.ts'

/** The reader's result with the pack as plain JSON, for the assertions. */
const read = (built: Json) => {
  const result = readOpenAlmanac(built)
  return { ...result, pack: result.pack as Json, contentPack: result.pack }
}

/** The 1.2 fixture with two areas, each main club naming one. */
const withAreas = (mutate?: (built: Json) => void) => {
  const built = builtFixture('1.2')
  built.manifest.areas = [{ id: 'north', name: 'Northern League' }, { id: 'south', name: 'Southern League' }]
  Object.keys(built.clubs).sort().slice(0, 21).forEach((id, i) => { built.clubs[id].area = i % 2 ? 'south' : 'north' })
  mutate?.(built)
  return built
}

test('a built almanac of 22 clubs reads as a content pack and a runtime pack that pass the contract', () => {
  const { pack, contentPack, almanac } = read(builtFixture())
  assert.deepEqual(validateContentPack(pack), [])
  const runtime = buildRuntimePack(contentPack, almanac)
  assert.deepEqual(checkRuntimePack(runtime), [])
  assert.deepEqual(pack.counts, { competitions: 1, clubs: 22, fictionalClubs: 22, people: 23, players: 21, coaches: 1, referees: 1, trophies: 3 })
  const block = { almanacVersion: 1, block: '000', legends: [...almanac.legends.values()] }
  assert.deepEqual(validateAlmanacBlock(block, new Set(pack.clubs.map((c: Json) => c.id as number))), [])
})

test('ids follow the string ids in code point order; a player, a coach and a referee take their person\'s', () => {
  const { pack, ids } = read(builtFixture())
  assert.equal(ids.clubs.get('ashmere-1880'), 1)
  assert.equal(ids.people.get('lazlo-mirrend-1948'), 1)
  assert.equal(ids.people.get('mirela-vantoor-1975'), 2)
  assert.deepEqual(pack.coaches!.map((c: Json) => [c.id, c.person]), [[1, 1]])
  assert.deepEqual(pack.referees, [{ id: 2, person: 2 }])
  assert.equal(pack.players.find((p: Json) => p.id === ids.people.get('orrin-tavela-1960'))!.person, ids.people.get('orrin-tavela-1960'))
})

test('a person\'s names, DNA code, country, height and look', () => {
  const { pack, ids } = read(builtFixture())
  const person = (id: string) => pack.people.find((p: Json) => p.id === ids.people.get(id))!
  const legend = person('orrin-tavela-1960')
  assert.deepEqual([legend.knownAs, legend.firstName, legend.lastName, legend.fullName, legend.dnaCode], ['Brannoc Velloway', 'Brannoc Aldo', 'Velloway', 'Brannoc Aldo Velloway', 'BVW'])
  assert.equal(legend.nationality, 'NGR')
  assert.deepEqual(legend.appearance, { heightCm: 184, heightEstimated: false, hairStyle: 'curls', hairColour: 'black', beardStyle: 'none', skinTone: 'dark', lookSource: 'editor' })
  const coach = person('lazlo-mirrend-1948')
  assert.deepEqual([coach.firstName, coach.lastName, coach.dnaCode, coach.birthYear, coach.appearance], ['Lazlo', 'Mirrend', 'MIR', 1948, undefined])
  // A defender with no height takes the median of the almanac's defenders.
  const noHeight = person('orrin-tavelb-1961')
  assert.deepEqual(noHeight.appearance, { heightCm: 179, heightEstimated: true })
  assert.equal(noHeight.dnaCode, 'TAV')
  assert.equal(person('orrin-tavelc-1962').dnaCode, 'TAE')
})

test('a player\'s role, positions, foot, stars, ratings, prose and palmarès', () => {
  const { pack, ids } = read(builtFixture())
  const p = pack.players.find((x: Json) => x.id === ids.people.get('orrin-tavela-1960'))!
  assert.deepEqual([p.role, p.mainPosition, p.footedness, p.statureScore, p.primeYear, p.club], ['M', 'CMF', 'left', toStars(175), 1988, 1])
  assert.deepEqual(p.otherPositions, [{ slot: 'CAM', proficiency: 4 }, { slot: 'LIB', proficiency: 2 }])
  assert.equal(p.technical, 200)
  // The ten physical values' mean, 80.9, is 2.5 stars, stored as its midpoint.
  assert.equal(p.physical, starMidpoint(toStars(80.9)))
  assert.equal(p.ballControl, 80)
  assert.deepEqual([p.playingStyle, p.career], ['Dictates the tempo from deep.', 'Captains his only club for a decade.'])
  assert.deepEqual(p.palmares, [{ competition: 'Atlantic League', count: 2 }, { competition: 'Southern Nations Cup', count: 1 }, { competition: 'Player of the Year', count: 1 }])
  assert.equal(p.noHonours, undefined)
  assert.equal(pack.players.find((x: Json) => x.id === ids.people.get('orrin-tavelb-1961'))!.noHonours, true)
})

test('a player\'s role is the line of his main position; a position off the list keeps the file\'s role', () => {
  const built = builtFixture()
  const player = (id: string) => built.people[id].player
  Object.assign(player('orrin-tavelc-1962'), { role: 'defender', mainPosition: 'CDM' })
  Object.assign(player('orrin-taveld-1963'), { role: 'forward', mainPosition: 'CAM' })
  Object.assign(player('orrin-tavele-1964'), { role: 'defender', mainPosition: 'LWB' })
  const { pack, ids } = read(built)
  const readPlayer = (id: string) => pack.players.find((p: Json) => p.id === ids.people.get(id))!
  assert.deepEqual([readPlayer('orrin-tavelc-1962').role, readPlayer('orrin-tavelc-1962').mainPosition], ['M', 'CDM'])
  assert.deepEqual([readPlayer('orrin-taveld-1963').role, readPlayer('orrin-taveld-1963').mainPosition], ['M', 'CAM'])
  assert.deepEqual([readPlayer('orrin-tavele-1964').role, readPlayer('orrin-tavele-1964').mainPosition], ['D', 'CDF'])
})

test('a coach\'s stars, spells, formations and characteristics, and the trophies with their winners', () => {
  const { pack, ids } = read(builtFixture())
  const legend = ids.people.get('orrin-tavela-1960')
  assert.deepEqual(pack.coaches, [{
    id: 1, person: 1, stars: toStars(160),
    spells: [{ club: 1, from: 2001, to: 2006 }, { nation: 'NGR', from: 2008, caretaker: true }, { teamName: 'Old Harbour', from: 1990, to: 1995 }],
    formation: '4-3-3', formationSource: 'editor', otherFormations: [{ formation: '4-4-2', source: 'editor' }],
    characteristics: [{ kind: 'tempo', level: 4, source: 'editor' }, { kind: 'discipline', level: -1, source: 'editor' }],
  }])
  assert.deepEqual(pack.trophies, [
    { id: 1, competition: 'Atlantic League', season: '2003/04', club: 1, players: [legend] },
    { id: 2, competition: 'Atlantic League', season: '2004/05', club: 1, players: [legend], coaches: [1] },
    { id: 3, competition: 'Southern Nations Cup', season: '2000', nation: 'NGR', players: [legend] },
  ])
})

test('clubs, their kits and their fictional counterparts; the league holds the 20 with the most players', () => {
  const { pack, ids } = read(builtFixture())
  const ash = pack.clubs.find((c: Json) => c.id === 1)!
  assert.deepEqual([ash.name, ash.longName, ash.shortName, ash.country, ash.founded], ['Ashmere FC', 'Ashmere FC', 'ASH', 'POR', 1880])
  assert.deepEqual(ash.homeKit, { shirt: '#d01010', pattern: 'stripes', patternColour: '#ffffff', trim: '#d01010', shorts: '#ffffff', socks: '#d01010', description: '', source: 'editor' })
  const fictional = (id: string) => pack.fictionalClubs.find((f: Json) => f.id === ids.clubs.get(id))!
  const f = fictional('ashmere-1880')
  assert.deepEqual([f.name, f.shortName, f.primaryColour, f.secondaryColour, f.crestPartition, f.crestCharge, f.originals, f.competition],
    ['Cinis Maris', 'CMA', 'red', 'white', 'per-pale', 'leo', [1], 1])
  // The two clubs named Greywater FC have clone names of their own, invented from their ids.
  assert.notEqual(fictional('brackwater-1881').name, fictional('greywater-1886').name)
  // An all-white kit gives white and, as the one colour known, black (DEC-55).
  assert.deepEqual([fictional('brackwater-1881').primaryColour, fictional('brackwater-1881').secondaryColour], ['white', 'black'])
  assert.equal(new Set(pack.fictionalClubs.map((x: Json) => x.shortName)).size, 22)
  // The last club has no player, and the 21st in heritage order leaves too: the league is the 20 others.
  const out = pack.fictionalClubs.filter((x: Json) => x.competition === undefined).map((x: Json) => x.id)
  assert.deepEqual(out.sort((a: number, b: number) => a - b), [ids.clubs.get('umberlee-1900'), ids.clubs.get('valdenza-1901')])
  assert.equal(fictional('valdenza-1901').country, 'NGR')
})

test('the Almanac: career rows, national teams by year and awards, read by the career end', () => {
  const { almanac, ids, contentPack } = read(builtFixture())
  assert.equal(almanac.today, 2026)
  const legend = almanac.legends.get(ids.people.get('orrin-tavela-1960')!)!
  assert.deepEqual(legend.seasons, [
    { season: '2003/04', club: 1, apps: 33, goals: 9, source: 'editor' }, { season: '2004/05', club: 1, source: 'period' },
    { season: '2009', clubName: 'Harbour Lights', apps: 12, source: 'editor', comeback: true },
  ])
  assert.deepEqual(legend.national.map((n: Json) => [n.team, n.from, n.to, n.apps, n.years.length]), [['NGR', 1999, 2002, 31, 4], ['Atlantic Select U21', 1996, undefined, undefined, 1]])
  assert.deepEqual(legend.awards, [{ name: 'Player of the Year', season: '2004', source: 'editor' }])
  const runtime = buildRuntimePack(contentPack, almanac)
  assert.equal(runtime.players.find((p: Json) => p.id === legend.id)!.careerEnd, 2005)
})

test('a 1.x file of a newer minor version reads each unknown list value as its fallback; another major is refused', () => {
  const built = builtFixture('1.3')
  const p = built.people['orrin-tavelc-1962']
  Object.assign(p.player, { role: 'sweeper-keeper', mainPosition: 'LWB', foot: 'two-footed-left-leaning', otherPositions: [{ position: 'LWB', level: 3 }] })
  p.appearance.hairStyle = 'mohawk'
  p.sources = [{ type: 'national-archive', reference: 'Box 12, folder 3' }]
  built.people['lazlo-mirrend-1948'].coach.formation = '4-1-3-2'
  built.clubs['ashmere-1880'].crest = { partition: 'gyronny', charge: 'gryphon' }
  const { pack, ids } = read(built)
  assert.deepEqual(validateContentPack(pack), [])
  const player = pack.players.find((x: Json) => x.id === ids.people.get('orrin-tavelc-1962'))!
  assert.deepEqual([player.role, player.mainPosition, player.footedness, player.otherPositions], ['M', 'CMF', 'right', []])
  const person = pack.people.find((x: Json) => x.id === ids.people.get('orrin-tavelc-1962'))!
  assert.equal(person.appearance!.hairStyle, undefined)
  assert.deepEqual(person.sources, [{ type: 'other', reference: 'Box 12, folder 3' }])
  assert.equal(pack.coaches![0].formation, undefined)
  const f = pack.fictionalClubs.find((x: Json) => x.id === 1)!
  assert.ok(f.crestPartition !== 'gyronny' && f.crestCharge !== 'gryphon')

  for (const version of ['2.0', '0.9']) assert.throws(() => readOpenAlmanac(builtFixture(version)), /this reader reads 1\.x/)
  assert.throws(() => readOpenAlmanac({ formatVersion: '1.0' }), /not a built almanac/)
})

test('a smaller almanac reads, and the contract names the league it lacks', () => {
  const { pack } = read(smallBuiltFixture(5))
  assert.deepEqual(validateContentPack(pack).map((e: Json) => e.code), ['league'])
})

test('two areas in use become the pack\'s areas and each fictional club\'s index', () => {
  const { pack, contentPack, almanac, ids } = read(withAreas())
  assert.deepEqual(validateContentPack(pack), [])
  assert.deepEqual(pack.areas, [{ id: 'north', name: 'Northern League' }, { id: 'south', name: 'Southern League' }])
  assert.deepEqual(pack.fictionalClubs.slice(0, 21).map((f: Json) => f.area), Array.from({ length: 21 }, (_, i) => i % 2))
  assert.equal(pack.fictionalClubs[21].area, undefined)
  const runtime = buildRuntimePack(contentPack, almanac)
  assert.deepEqual(runtime.areas, ['Northern League', 'Southern League'])
  assert.deepEqual(runtime.fictionalClubs.slice(0, 21).map((f) => f.area), Array.from({ length: 21 }, (_, i) => i % 2))
  assert.equal(runtime.fictionalClubs.find((f) => f.id === ids.clubs.get('ashmere-1880'))!.area, 0)
  const { areas, ...withoutAreas } = pack
  const stripped = { ...withoutAreas, fictionalClubs: pack.fictionalClubs.map((f: Json) => { const { area, ...rest } = f; return rest }) }
  assert.deepEqual(stripped, read(builtFixture('1.2')).pack)
})

test('areas in the manifest that no main club names are ignored', () => {
  const built = builtFixture('1.2')
  built.manifest.areas = [{ id: 'north', name: 'Northern League' }, { id: 'south', name: 'Southern League' }]
  built.clubs['valdenza-1901'].area = 'north'
  const withAreasRead = read(built), plain = read(builtFixture('1.2'))
  assert.equal(withAreasRead.pack.areas, undefined)
  assert.deepEqual(validateContentPack(withAreasRead.pack), [])
  assert.deepEqual(buildRuntimePack(withAreasRead.contentPack, withAreasRead.almanac), buildRuntimePack(plain.contentPack, plain.almanac))
})

test('a club playable false keeps its player but is out of the league and has no area to name', () => {
  const built = withAreas((b) => { b.clubs['ashmere-1880'].playable = false; delete b.clubs['ashmere-1880'].area })
  const { pack, contentPack, almanac, ids } = read(built)
  assert.deepEqual(validateContentPack(pack), [])
  const f = pack.fictionalClubs.find((x: Json) => x.id === ids.clubs.get('ashmere-1880'))!
  assert.equal(f.playable, false)
  assert.equal(f.area, undefined)
  assert.equal(f.competition, undefined)
  assert.ok(pack.players.some((p: Json) => p.club === ids.clubs.get('ashmere-1880')))
  const runtime = buildRuntimePack(contentPack, almanac)
  assert.deepEqual(checkRuntimePack(runtime), [])
  const rf = runtime.fictionalClubs.find((x) => x.id === ids.clubs.get('ashmere-1880'))!
  assert.equal(rf.playable, false)
  assert.equal(rf.heritage, 0)
  assert.ok(runtime.players.some((p) => p.club === ids.clubs.get('ashmere-1880')))
})

test('an area name is cleaned of white space, control characters and bidi marks', () => {
  const built = withAreas((b) => {
    b.manifest.areas[0].name = '  Northern\n\t\u202eLeague\u200f  '
    b.manifest.areas[1].name = 'Southern\u2066 League\u202c'
  })
  const { pack, contentPack, almanac } = read(built)
  assert.deepEqual(pack.areas, [{ id: 'north', name: 'Northern League' }, { id: 'south', name: 'Southern League' }])
  assert.deepEqual(validateContentPack(pack), [])
  assert.deepEqual(buildRuntimePack(contentPack, almanac).areas, ['Northern League', 'Southern League'])
})

test('areas are refused with code area: wrong count, repeated or bad names, a bad index or a missing one', () => {
  const base = () => read(withAreas()).pack
  const areaErrors = (pack: Json) => validateContentPack(pack).filter((e: Json) => e.code === 'area')
  const one = base()
  one.areas = [one.areas[0]]
  assert.ok(areaErrors(one).length)
  const five = base()
  five.areas = [...five.areas, { id: 'east', name: 'Eastern League' }, { id: 'west', name: 'Western League' }, { id: 'central', name: 'Central League' }]
  assert.ok(areaErrors(five).length)
  const repeated = base()
  repeated.areas[1].name = repeated.areas[0].name
  assert.ok(areaErrors(repeated).length)
  const long = base()
  long.areas[0].name = 'a'.repeat(41)
  assert.ok(areaErrors(long).length)
  const empty = base()
  empty.areas[0].name = ''
  assert.ok(areaErrors(empty).length)
  const unlisted = base()
  unlisted.fictionalClubs[0].area = -1
  assert.ok(areaErrors(unlisted).length)
  unlisted.fictionalClubs[0].area = 2
  assert.ok(areaErrors(unlisted).length)
  const missing = base()
  delete missing.fictionalClubs[0].area
  assert.ok(areaErrors(missing).length)
  const noAreas = read(builtFixture('1.2')).pack
  noAreas.fictionalClubs[0].area = 0
  assert.ok(areaErrors(noAreas).length)
})

test('packByCountry forgets the areas and playable, restoring heritage from the players', () => {
  const built = withAreas((b) => { b.clubs['ashmere-1880'].playable = false; delete b.clubs['ashmere-1880'].area })
  const { contentPack, almanac } = read(built)
  const runtime = buildRuntimePack(contentPack, almanac)
  const plain = read(builtFixture('1.2'))
  const plainRuntime = buildRuntimePack(plain.contentPack, plain.almanac)
  const strip = (p: Json) => ({
    ...p,
    fictionalClubs: p.fictionalClubs.map((f: Json) => { const { competition, ...rest } = f; return rest }),
  })
  assert.deepEqual(strip(packByCountry(runtime)), strip(plainRuntime))
  assert.ok(runtime.areas)
  assert.equal(runtime.fictionalClubs.find((f) => f.id === 1)!.playable, false)
  assert.equal(packByCountry(plainRuntime), plainRuntime)
})

test('free codes and nearest colours', () => {
  assert.equal(freeCode('Velloway', new Set()), 'VEL')
  assert.equal(freeCode('Velloway', new Set(['VEL'])), 'VEO')
  assert.equal(freeCode('Ng', new Set())?.length, 3)
  assert.equal(nearestColour('#ffffff'), 'white')
  assert.equal(nearestColour('#000000'), 'black')
  assert.equal(nearestColour('#d01010'), 'red')
  assert.equal(nearestColour('#002060'), 'navy')
})

// the game's own values sit under `extensions.footballReborn`; what is missing, malformed or repeated is invented.
const LATIN_NAME = /^[A-Z][a-z]+ [A-Z][a-z]+$/

test('the clone names and the DNA code come from the built file\'s extensions.footballReborn, or from a file\'s own', () => {
  const { pack, ids, report } = read(builtFixture())
  assert.deepEqual(report, [])
  const f = pack.fictionalClubs.find((x: Json) => x.id === ids.clubs.get('ashmere-1880'))!
  assert.deepEqual([f.name, f.shortName, f.latinCity], ['Cinis Maris', 'CMA', 'Cinis Maris'])
  assert.equal(pack.people.find((p: Json) => p.id === ids.people.get('orrin-tavela-1960'))!.dnaCode, 'BVW')
  // A file's own extensions.footballReborn reads the same when the built file's kept members do not name it.
  const built = builtFixture()
  delete built.extensions
  built.clubs['ashmere-1880'].extensions = { footballReborn: { cloneName: 'Cinis Maris', cloneShortName: 'CMA' } }
  built.people['orrin-tavela-1960'].extensions = { footballReborn: { dnaCode: 'BVW' }, otherTool: { dnaCode: 'XXX' } }
  const again = read(built)
  assert.deepEqual(again.pack.fictionalClubs.find((x: Json) => x.id === 1)!.name, 'Cinis Maris')
  assert.equal(again.pack.people.find((p: Json) => p.id === again.ids.people.get('orrin-tavela-1960'))!.dnaCode, 'BVW')
  // Another application's key is not read, and top-level fields of the old format are not either.
  const other = builtFixture()
  other.extensions = { otherTool: gameValues(builtFixture()) }
  other.clubs['ashmere-1880'].cloneName = 'Cinis Maris'
  other.people['orrin-tavela-1960'].dnaCode = 'BVW'
  const o = read(other)
  assert.notEqual(o.pack.fictionalClubs.find((x: Json) => x.id === 1)!.name, 'Cinis Maris')
  assert.equal(o.pack.people.find((p: Json) => p.id === o.ids.people.get('orrin-tavela-1960'))!.dnaCode, 'VEL')
})

test('a club with no clone name takes a Latin one invented from its id, the same in every read, and a short name that goes with it', () => {
  const { pack, ids } = read(builtFixture())
  const names = pack.fictionalClubs.map((f: Json) => f.name)
  assert.equal(new Set(names).size, 22)
  for (const f of pack.fictionalClubs.filter((x: Json) => x.id !== 1)) {
    assert.match(f.name, LATIN_NAME)
    assert.equal(f.latinCity, f.name)
    assert.match(f.shortName, /^[A-Z]{3}$/)
    assert.equal(f.shortName[0], f.name[0])
  }
  assert.equal(new Set(pack.fictionalClubs.map((f: Json) => f.shortName)).size, 22)
  // The same almanac with its clubs in another order, and an almanac of fewer clubs, give each club the same names.
  const shuffled = builtFixture()
  shuffled.clubs = Object.fromEntries(Object.entries(shuffled.clubs).reverse())
  const small = read(smallBuiltFixture(5))
  const nameOf = (r: Json, id: string) => r.pack.fictionalClubs.find((x: Json) => x.id === r.ids.clubs.get(id))!
  for (const id of ['brackwater-1881', 'dunmarrow-1883']) {
    assert.deepEqual([nameOf(read(shuffled), id).name, nameOf(small, id).name], [nameOf({ pack, ids }, id).name, nameOf({ pack, ids }, id).name])
  }
})

test('a malformed or repeated value is set aside, an invented one takes its place, and the load report lists it', () => {
  const built = builtFixture()
  const game = gameValues(built)
  game.clubs.cloneName['brackwater-1881'] = 'Cinis Maris'
  game.clubs.cloneName['cindervale-1882'] = ''
  game.clubs.cloneShortName['brackwater-1881'] = 'CMA'
  game.clubs.cloneShortName['cindervale-1882'] = 'toolong'
  game.people.dnaCode['orrin-tavelb-1961'] = 'BVW'
  game.people.dnaCode['orrin-tavelc-1962'] = 'b1'
  const { pack, ids, report } = read(built)
  assert.doesNotThrow(() => validateContentPack(pack))
  assert.deepEqual(validateContentPack(pack), [])
  const club = (id: string) => pack.fictionalClubs.find((x: Json) => x.id === ids.clubs.get(id))!
  const person = (id: string) => pack.people.find((x: Json) => x.id === ids.people.get(id))!
  assert.deepEqual(report, [
    { file: 'clubs/brackwater-1881.json', field: 'cloneName', value: 'Cinis Maris', reason: 'repeated', used: club('brackwater-1881').name },
    { file: 'clubs/brackwater-1881.json', field: 'cloneShortName', value: 'CMA', reason: 'repeated', used: club('brackwater-1881').shortName },
    { file: 'clubs/cindervale-1882.json', field: 'cloneName', value: '', reason: 'malformed', used: club('cindervale-1882').name },
    { file: 'clubs/cindervale-1882.json', field: 'cloneShortName', value: 'toolong', reason: 'malformed', used: club('cindervale-1882').shortName },
    { file: 'people/orrin-tavelb-1961.json', field: 'dnaCode', value: 'BVW', reason: 'repeated', used: 'TAV' },
    { file: 'people/orrin-tavelc-1962.json', field: 'dnaCode', value: 'b1', reason: 'malformed', used: 'TAE' },
  ])
  // The first holder in id order keeps a repeated value; the invented ones are those an almanac without them gets.
  assert.deepEqual([club('ashmere-1880').name, club('ashmere-1880').shortName, person('orrin-tavela-1960').dnaCode], ['Cinis Maris', 'CMA', 'BVW'])
  const plain = read(builtFixture())
  for (const id of ['brackwater-1881', 'cindervale-1882']) {
    const f = plain.pack.fictionalClubs.find((x: Json) => x.id === plain.ids.clubs.get(id))!
    assert.deepEqual([club(id).name, club(id).shortName], [f.name, f.shortName])
  }
})
