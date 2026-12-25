// WM-124, WM-248, WM-251: an almanac with its own areas and a club it keeps out: the areas, the sizes, the draw, the
// generator, the career's mark and the names the views give them.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { RuntimePack } from '@football-reborn/contract'
import {
  FULL_WORLD, WORLD_SIZES, areaClubLists, areaClubs, areaCount, areaOf, areaOfClub, assertViewShape, buildPackIndex, careerWorld, createCareer, decodeWorld,
  defaultSize, drawWorld, emptyWorld, encodeWorld, exPlayerCandidates, generateWorld, generatedPartProblem, harnessUserClub, leagueArea, readsOwnAreas,
  replaceLeavers, runQuery, sizeFits, sizesOf, stream, validateWorld, withGenerated, worldDrawView, worldFits, worldHash, worldShortfall, worldSizesView,
  type ClubId, type World,
} from '../src/index.ts'
import { OFFICIAL, OFFICIAL_CLUBS, OWN, TWO } from './generate-packs.ts'
import { testUser } from './synthetic-pack.ts'

const OWN_TWO = { areas: [0, 1], secunda: false }
const OWN_TWO_SECUNDA = { areas: [0, 1], secunda: true }
const keptOutOf = (pack: RuntimePack) => pack.fictionalClubs.find((c) => c.playable === false)!
const GEN = generateWorld({ almanac: OWN, almanacClubs: OFFICIAL_CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: OWN_TWO, seed: 'own-gen' })
const GEN_PACK = buildPackIndex(GEN.pack, 'own-gen')

test('areaCount, areaOfClub and areaClubLists read an almanac\'s own areas or its countries (WM-124)', () => {
  assert.equal(areaCount(OWN), 2)
  assert.equal(areaCount(OFFICIAL), 4)
  assert.equal(readsOwnAreas(OWN), true)
  assert.equal(readsOwnAreas(OFFICIAL), false)
  assert.equal(readsOwnAreas({ ...OFFICIAL, fictionalClubs: OFFICIAL.fictionalClubs.map((c, i) => (i === 0 ? { ...c, playable: false as const } : c)) }), true)
  const keptOut = keptOutOf(OWN)
  const own0 = OWN.fictionalClubs.filter((c) => c.area === 0 && c.playable !== false)
  const own1 = OWN.fictionalClubs.filter((c) => c.area === 1)
  assert.equal(own0.length, 30)
  assert.equal(own1.length, 12)
  assert.deepEqual(own0.map((c) => areaOf(c.country)).reduce<Record<number, number>>((m, a) => ((m[a] = (m[a] ?? 0) + 1), m), {}), { 1: 10, 2: 20 })
  for (const c of own0) assert.equal(areaOfClub(OWN, c), 0)
  for (const c of own1) assert.equal(areaOfClub(OWN, c), 1)
  assert.equal(areaOfClub(OWN, { ...keptOut, area: 0 }), 0)
  assert.equal(areaOfClub(OWN, { ...keptOut, area: undefined }), null)
  assert.equal(areaOfClub(OWN, { ...keptOut, area: 2 }), null)
  for (const c of OFFICIAL.fictionalClubs.filter((c) => c.id >= 5000 && c.id < 5400)) assert.equal(areaOfClub(OFFICIAL, c), areaOf(c.country))
  const lists = areaClubLists(OWN)
  assert.equal(lists.length, 2)
  assert.deepEqual(lists[0].map((c) => c.id), [...lists[0].map((c) => c.id)].sort((a, b) => a - b))
  assert.equal(lists[0].length, 30)
  assert.equal(lists[1].length, 12)
  assert.ok(lists.flat().every((c) => c.heritage > 0 && c.playable !== false))
  assert.equal(lists.flat().some((c) => c.id === keptOut.id), false)
  assert.deepEqual(areaClubs(buildPackIndex(OWN, 'own')), lists)
  const offLists = areaClubLists(OFFICIAL)
  assert.equal(offLists.length, 4)
  for (const [area, cs] of offLists.entries()) {
    assert.equal(cs.length, 50)
    assert.deepEqual(cs.map((c) => c.id), [...cs.map((c) => c.id)].sort((a, b) => a - b))
    assert.ok(cs.every((c) => c.heritage > 0 && areaOf(c.country) === area))
  }
})

test('worldShortfall, sizesOf, defaultSize and worldSizesView read an almanac\'s own areas (WM-248, WM-251)', () => {
  assert.equal(worldShortfall(buildPackIndex(OWN, 'own-sizes')), 'the almanac has 2 areas, 4 needed')
  assert.deepEqual(sizesOf(OWN), WORLD_SIZES.filter((s) => s.leagues === 2))
  const def = defaultSize(OWN)
  assert.deepEqual(def, { areas: [0, 1], secunda: false })
  const view = worldSizesView(OWN, null)
  assertViewShape(view)
  assert.deepEqual(view.areas, [{ area: 0, clubs: 30, name: 'Northern League' }, { area: 1, clubs: 12, name: 'Southern League' }])
  assert.equal(view.sizes.length, 2)
  assert.ok(view.sizes.every((r) => r.leagues === 2))
  assert.deepEqual(view.chosen, { areas: [0, 1], secunda: false })
  assert.deepEqual(view.suggested, { areas: [0, 1], secunda: false })
  const four = worldSizesView(OWN, FULL_WORLD)
  assert.deepEqual(four.chosen, view.chosen)
  assert.equal(four.sizes.length, 2)
  const bad = worldSizesView(OWN, { areas: [0, 3], secunda: false }, { areas: [0, 1, 2], secunda: false })
  assert.deepEqual(bad.chosen, view.chosen)
  assert.deepEqual(bad.sizes.find((r) => r.leagues === 2 && !r.secunda)!.areas, [0, 1])
})

test('worldShortfall asks an area by country the 43 clubs a rollover needs too (WM-128, WM-251)', () => {
  const area0 = areaClubLists(OFFICIAL)[0].map((c) => c.id)
  const withClubs = (n: number) => {
    const out = new Set(area0.slice(n))
    return buildPackIndex({ ...OFFICIAL, fictionalClubs: OFFICIAL.fictionalClubs.filter((c) => !out.has(c.id)) }, `area-of-${n}`)
  }
  assert.equal(worldShortfall(withClubs(42)), 'league 0 has 42 clubs with a legend, 43 needed')
  assert.doesNotMatch(worldShortfall(withClubs(43)) ?? '', /clubs with a legend/)
})

test('drawWorld draws each league from its own area and never the kept-out club (WM-124, WM-125)', () => {
  const keptOut = keptOutOf(OWN)
  for (let s = 0; s < 20; s++) {
    const shape = drawWorld(GEN_PACK, stream(`own-draw-${s}`, 'world'), () => null, OWN_TWO)
    assert.equal(shape.leagues.length, 2)
    shape.leagues.forEach((league, l) => {
      assert.equal(league.clubIds.length, 20)
      for (const k of league.clubIds) {
        assert.equal(areaOfClub(GEN.pack, GEN_PACK.clubById.get(k)!), l)
        assert.notEqual(k, keptOut.id)
      }
    })
  }
})

test('the world draw and sizes views name an almanac\'s own areas (WM-124, WM-248)', () => {
  const view = worldDrawView(GEN_PACK, 'own-gen', [], OWN_TWO)
  assertViewShape(view)
  assert.deepEqual(view.leagues.map((l) => l.name), ['Northern League', 'Southern League'])
  const off = worldDrawView(buildPackIndex(OFFICIAL, 'off-draw'), 'off-draw', [], TWO)
  assertViewShape(off)
  assert.ok(off.leagues.every((l) => l.name === null))
})

test('generateWorld generates an own area\'s missing clubs from the official area its clubs mostly fall in (WM-251)', () => {
  const added = GEN.pack.fictionalClubs.slice(OWN.fictionalClubs.length)
  assert.equal(added.length, 8)
  for (const c of added) {
    assert.equal(c.area, 1)
    assert.equal(Object.keys(c).at(-1), 'area')
    assert.equal(areaOf(c.country), 0)
    assert.ok(c.heritage >= 1 && c.heritage <= 5)
    assert.equal(c.originals.length, 1)
  }
  // a variant that lacks clubs in own area 0 draws its donors from official area 2
  const lacking = {
    ...OWN,
    fictionalClubs: [
      ...OWN.fictionalClubs.filter((c) => c.area === 0 && areaOf(c.country) === 2).slice(0, 8),
      ...OWN.fictionalClubs.filter((c) => c.area === 0 && areaOf(c.country) === 1).slice(0, 4),
      ...OWN.fictionalClubs.filter((c) => c.area === 1 || c.playable === false),
    ],
  }
  const genLacking = generateWorld({ almanac: lacking, almanacClubs: OFFICIAL_CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: OWN_TWO, seed: 'own-lacking' })
  const area0Added = genLacking.pack.fictionalClubs.slice(lacking.fictionalClubs.length).filter((c) => c.area === 0)
  assert.equal(area0Added.length, 8)
  for (const c of area0Added) assert.equal(areaOf(c.country), 2)
  // a tie goes to the lower official area
  const tie = {
    ...OWN,
    fictionalClubs: [
      ...OWN.fictionalClubs.filter((c) => c.area === 0 && areaOf(c.country) === 2).slice(0, 6),
      ...OWN.fictionalClubs.filter((c) => c.area === 0 && areaOf(c.country) === 1).slice(0, 6),
      ...OWN.fictionalClubs.filter((c) => c.area === 1 || c.playable === false),
    ],
  }
  const genTie = generateWorld({ almanac: tie, almanacClubs: OFFICIAL_CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: OWN_TWO, seed: 'own-tie' })
  const tieAdded = genTie.pack.fictionalClubs.slice(tie.fictionalClubs.length).filter((c) => c.area === 0)
  assert.equal(tieAdded.length, 8)
  for (const c of tieAdded) assert.equal(areaOf(c.country), 1)
})

test('the generated part of an own-area world rebuilds the same pack and passes its checks (WM-251)', () => {
  assert.deepEqual(withGenerated(OWN, OFFICIAL_CLUBS, JSON.parse(JSON.stringify(GEN.added))), { pack: GEN.pack, clubs: GEN.clubs })
  assert.equal(generatedPartProblem(GEN.added, OWN, OFFICIAL), null)
  const badArea = structuredClone(GEN.added)
  badArea.fictionalClubs[0].area = 2
  assert.match(generatedPartProblem(badArea, OWN, OFFICIAL) ?? '', /fictional club \d+'s area/)
  const missing = structuredClone(GEN.added)
  delete missing.fictionalClubs[0].area
  assert.match(generatedPartProblem(missing, OWN, OFFICIAL) ?? '', /fictional club \d+'s area/)
  // an area on a pack without own areas is not shaped, and playable stays refused
  assert.match(generatedPartProblem(GEN.added, OFFICIAL, OFFICIAL) ?? '', /not shaped/)
  const playable = structuredClone(GEN.added)
  ;(playable.fictionalClubs[0] as unknown as Record<string, unknown>).playable = false
  assert.match(generatedPartProblem(playable, OWN, OFFICIAL) ?? '', /not shaped/)
})

test('exPlayerCandidates leaves out a club the almanac keeps out (WM-144)', () => {
  const pack = buildPackIndex(OWN, 'own-ex')
  const keptOut = keptOutOf(OWN)
  assert.equal(exPlayerCandidates(pack, OFFICIAL_CLUBS).get(keptOut.id as ClubId), undefined)
  const without: RuntimePack = {
    ...OWN,
    fictionalClubs: OWN.fictionalClubs.map((c) => {
      if (c.id !== keptOut.id) return c
      const { playable: _playable, ...rest } = c
      return rest
    }),
  }
  const cands = exPlayerCandidates(buildPackIndex(without, 'own-ex-no-playable'), OFFICIAL_CLUBS)
  assert.ok((cands.get(keptOut.id as ClubId)?.length ?? 0) > 0)
})

test('a career on an own-area almanac records ownAreas and names its areas; replaceLeavers enters its own area\'s clubs (WM-124, WM-128)', () => {
  const gen = generateWorld({ almanac: OWN, almanacClubs: OFFICIAL_CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: OWN_TWO_SECUNDA, seed: 'own-2s' })
  const pack = buildPackIndex(gen.pack, 'own-2s')
  const shape = careerWorld(pack, 'own-2s', [], OWN_TWO_SECUNDA)
  const session = createCareer(pack, { seed: 'own-2s', league: 0, userClubId: harnessUserClub(pack, shape), clubs: gen.clubs, ...testUser(pack), size: OWN_TWO_SECUNDA })
  if ('error' in session) assert.fail(session.error)
  assert.equal(session.world.ownAreas, true)
  const view = runQuery(session, { type: 'career' })
  assert.ok(view.kind === 'career')
  assertViewShape(view)
  assert.deepEqual(view.areaNames, ['Northern League', 'Southern League'])
  const json = JSON.parse(JSON.stringify(encodeWorld(session.world)))
  assert.deepEqual(validateWorld(json), [])
  const decoded = decodeWorld(json)
  assert.ok('world' in decoded)
  assert.equal(decoded.world.ownAreas, true)
  const keptOut = keptOutOf(OWN)
  const { events } = replaceLeavers(session)
  const entered = events.flatMap((e) => (e.type === 'club-entered' ? [e] : []))
  assert.equal(entered.length, 6)
  for (const e of entered) {
    const club = gen.pack.fictionalClubs.find((c) => c.id === e.clubId)!
    assert.equal(areaOfClub(gen.pack, club), leagueArea(session.world, e.league))
    assert.notEqual(e.clubId, keptOut.id)
  }
})

test('a career on an almanac without own areas has no ownAreas key, and its world encodes and decodes (WM-124)', () => {
  const make = (pack: RuntimePack) => {
    const index = buildPackIndex(pack, 'off-career')
    const shape = careerWorld(index, 'off-career', [], TWO)
    const s = createCareer(index, { seed: 'off-career', league: 0, userClubId: harnessUserClub(index, shape), clubs: OFFICIAL_CLUBS, ...testUser(index), size: TWO })
    if ('error' in s) assert.fail(s.error)
    return s
  }
  const a = make(OFFICIAL)
  const b = make({ ...OFFICIAL, areas: undefined })
  assert.equal('ownAreas' in a.world, false)
  assert.equal('ownAreas' in b.world, false)
  assert.equal(worldHash(a.world), worldHash(b.world))
  for (const w of [a.world, b.world]) {
    const json = JSON.parse(JSON.stringify(encodeWorld(w)))
    assert.deepEqual(validateWorld(json), [])
    const decoded = decodeWorld(json)
    assert.ok('world' in decoded)
    assert.equal('ownAreas' in decoded.world, false)
  }
})

test('worldFits and sizeFits refuse a world or a size naming an area the almanac lacks (WM-124, WM-248)', () => {
  assert.equal(sizeFits(OWN, OWN_TWO), true)
  assert.equal(sizeFits(OWN, OWN_TWO_SECUNDA), true)
  assert.equal(sizeFits(OWN, FULL_WORLD), false)
  assert.equal(sizeFits(OWN, { areas: [0, 3], secunda: false }), false)
  assert.equal(sizeFits(OWN, { areas: [0, 1, 2], secunda: false }), false)
  assert.equal(sizeFits(OFFICIAL, FULL_WORLD), true)
  assert.equal(sizeFits(OFFICIAL, { areas: [0, 1, 2, 3], secunda: false }), true)
  const official = buildPackIndex(OFFICIAL, 'own-fit-off')
  const shape = drawWorld(official, stream('own-fit', 'world'), () => null, { areas: [0, 3], secunda: false })
  const w3 = emptyWorld(official, { seed: 'own-fit', userClubId: 0 as ClubId, shape })
  assert.deepEqual(w3.areas, [0, 3])
  assert.equal(worldFits(w3, OFFICIAL), true)
  assert.equal(worldFits(w3, OWN), false)
  assert.equal(worldFits({ leagues: [{ clubIds: [] }] } as unknown as World, OWN), true)
})
