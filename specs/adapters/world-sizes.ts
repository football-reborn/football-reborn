// Executes specs/world-sizes.tsv against packages/engine (WM-248…WM-252): the world sizes, the draw of a smaller world, the
// cup formats a size plays, and the players, coaches and clubs generated for a small almanac. The rows read the test packs of
// packages/engine/test/generate-packs.ts: an official almanac with 50 clubs in each area and a small almanac cut from it.
import assert from 'node:assert/strict'

import { DNA_CODE_PATTERN, RATING_FIELDS, toStars, type RuntimePack } from '@football-reborn/contract'
import {
  FULL_WORLD, WORLD_SIZES, applyCommand, areaClubLists, areaOf, areaOfClub, buildPackIndex, capacityOf, careerWorld, clubsNeeded, coachesNeeded, continentalPlaces, createCareer,
  cupGroupFixtures, decodeWorld, defaultSize, divisionOf, divisionTier, drawWorld, emptyWorld, encodeWorld, exPlayerCandidates, generateWorld, generatedPartProblem,
  harnessUserClub, heritagePct, leagueCupPlan, newClub, playersNeeded, runQuery, sizeNeeds, sizesOf, startBudgetK, startPopularity, stream, validateWorld,
  weightedHeritage, worldDrawView, worldSizesView,
  type ClubId, type CupGroup, type GeneratedWorld, type PackIndex, type Role, type World, type WorldSize,
} from '../../packages/engine/src/index.ts'
import { CLUBS, OFFICIAL, OFFICIAL_CLUBS, OWN, SMALL, TWO } from '../../packages/engine/test/generate-packs.ts'
import { testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

const ROLES: Role[] = ['P', 'D', 'M', 'F']
const total = (n: Record<Role, number>) => ROLES.reduce((t, r) => t + n[r], 0)
const sized = (leagues: number, secunda: boolean) => ({ areas: Array.from({ length: leagues }, (_, i) => i), secunda })
const profile = (p: RuntimePack['players'][number]) => JSON.stringify([
  p.role, p.mainPosition, p.otherPositions, p.footedness, p.statureScore, p.primeYear, p.careerEnd ?? null, ...RATING_FIELDS.map((f) => p[f]),
])

let gen: GeneratedWorld | null = null
const generated = () => (gen ??= generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed: 'wsz' }))
const OWN_TWO = { areas: [0, 1], secunda: false }
let own: GeneratedWorld | null = null
const ownGenerated = () => (own ??= generateWorld({ almanac: OWN, almanacClubs: OFFICIAL_CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: OWN_TWO, seed: 'wsz-own' }))

/** WM-315 recomputed: the percentage from the mean heritage of the clubs of 20 worlds of `size`, and 100 from 90 to 110. */
function pctByRule(pack: PackIndex, size: WorldSize): number {
  let sum = 0, n = 0
  for (let i = 0; i < 20; i++) {
    const shape = drawWorld(pack, stream('heritage-weight', 'world', i), () => null, size)
    for (const k of shape.leagues.flatMap((l) => l.clubIds)) { sum += pack.clubById.get(k)!.heritage; n++ }
  }
  const reference = size.secunda ? 28.8 : 47.8
  const raw = Math.round((100 * reference) / (sum / n))
  return raw >= 90 && raw <= 110 ? 100 : Math.max(1, raw)
}

export const rows: RowExecutors = {
  'WSZ-001'() {
    assert.deepEqual(WORLD_SIZES.map((s) => `${s.leagues}${s.secunda ? 's' : ''}`), ['2', '3', '4', '2s', '3s', '4s'])
    for (const l of [2, 3, 4]) {
      assert.ok(total(playersNeeded(sized(l, true))) > total(playersNeeded(sized(l, false))), `${l} leagues`)
      if (l > 2) for (const s of [false, true]) assert.ok(total(playersNeeded(sized(l, s))) > total(playersNeeded(sized(l - 1, s))))
      for (const s of [false, true]) assert.ok(coachesNeeded(sized(l, s)) > 0)
    }
    assert.equal(clubsNeeded(sized(2, true)), 43)
    assert.equal(clubsNeeded(sized(3, false)), 20)
  },
  'WSZ-002'() {
    const pack = buildPackIndex(OFFICIAL, 'wsz-official')
    const area = (k: ClubId) => areaOf(pack.clubById.get(k)!.country)
    const two = drawWorld(pack, stream('wsz', 'world'), () => null, { areas: [0, 2], secunda: false })
    assert.deepEqual(two.areas, [0, 2])
    assert.deepEqual(two.divisions.map((d) => d.clubIds.length), [20, 20])
    two.leagues.forEach((l, i) => { assert.equal(l.clubIds.length, 20); for (const k of l.clubIds) assert.equal(area(k), [0, 2][i]) })
    const tiers = drawWorld(pack, stream('wsz', 'world'), () => null, { areas: [1, 3], secunda: true })
    assert.deepEqual(tiers.areas, [1, 3])
    assert.equal(tiers.divisions.length, 4)
    const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
    tiers.leagues.forEach((l, i) => {
      assert.equal(l.clubIds.length, 40)
      const prima = tiers.divisions[2 * i].clubIds, secunda = tiers.divisions[2 * i + 1].clubIds
      assert.ok(Math.min(...prima.map(heritage)) >= Math.max(...secunda.map(heritage)))
      for (const k of l.clubIds) assert.equal(area(k), [1, 3][i])
    })
    const full = drawWorld(pack, stream('wsz', 'world'), () => null, { areas: [0, 1, 2, 3], secunda: true })
    assert.equal('areas' in full, false)
    assert.deepEqual(full, drawWorld(pack, stream('wsz', 'world')))
  },
  'WSZ-003'() {
    assert.deepEqual(leagueCupPlan(40), { byes: 24, dates: [0, 1, 2, 3, 4, 5] })
    assert.deepEqual(leagueCupPlan(20), { byes: 12, dates: [0, 2, 3, 4, 5] })
    assert.deepEqual(leagueCupPlan(16), { byes: 16, dates: [2, 3, 4, 5] })
    assert.deepEqual([2, 3, 4].map(continentalPlaces), [4, 2, 2])
    const group = { clubIds: [11, 12, 13] as ClubId[], results: [] } as unknown as CupGroup
    const fx = cupGroupFixtures(group)
    assert.equal(fx.length, 6)
    assert.deepEqual(fx.map((f) => f.matchday).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6])
    for (const k of [11, 12, 13]) {
      assert.equal(fx.filter((f) => f.homeId === k || f.awayId === k).length, 4)
      assert.equal(fx.filter((f) => f.homeId === k).length, 2)
    }
  },
  'WSZ-004'() {
    const g = generated(), need = playersNeeded(TWO), profiles = new Set(OFFICIAL.players.map(profile))
    for (const r of ROLES) assert.equal(g.pack.players.filter((p) => p.role === r).length, need[r], r)
    const added = g.pack.players.slice(SMALL.players.length)
    const maxId = Math.max(...SMALL.people.map((p) => p.id), ...SMALL.players.map((p) => p.id), ...SMALL.coaches.map((c) => c.id))
    const copied = new Map<string, number>(), held = new Map<string, number>()
    for (const k of OFFICIAL.players.map(profile)) held.set(k, (held.get(k) ?? 0) + 1)
    for (const p of added) {
      assert.ok(p.id > maxId && p.person === p.id)
      assert.ok(profiles.has(profile(p)))
      copied.set(profile(p), (copied.get(profile(p)) ?? 0) + 1)
      assert.equal(p.playingStyle, undefined)
      assert.equal(p.career, undefined)
      assert.deepEqual(p.palmares, [])
      assert.equal(p.noHonours, true)
    }
    for (const [k, n] of copied) assert.ok(n <= held.get(k)!, 'a profile copied twice')
    // a generated coach copies an official coach without his real career, and the part passes where every official coach holds both
    type CareerCoach = RuntimePack['coaches'][number] & { spells?: unknown[]; honours?: unknown[] }
    const withCareer = {
      ...OFFICIAL,
      coaches: OFFICIAL.coaches.map((c) => ({ ...c, spells: [{ club: 1, from: 2000, to: 2002 }], honours: [{ competition: 'Test Cup', seasons: ['2000'] }] })),
    } as unknown as RuntimePack
    const gc = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: withCareer, officialClubs: OFFICIAL_CLUBS, size: TWO, seed: 'wsz' })
    const canonical = (v: unknown): unknown => Array.isArray(v) ? v.map(canonical)
      : typeof v === 'object' && v !== null ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical((v as Record<string, unknown>)[k])])) : v
    const strip = (c: CareerCoach) => { const { id: _id, person: _person, spells: _spells, honours: _honours, ...rest } = c; return rest }
    const keyOf = (c: CareerCoach) => JSON.stringify(canonical(strip(c)))
    const officialByProfile = new Map<string, number[]>()
    withCareer.coaches.forEach((c, i) => {
      const k = keyOf(c as CareerCoach)
      officialByProfile.set(k, [...(officialByProfile.get(k) ?? []), i])
    })
    const taken = new Set<number>()
    assert.ok(gc.added.coaches.length > 0, 'the small almanac lacks coaches')
    for (const c of gc.added.coaches) {
      assert.equal('spells' in c, false, `generated coach ${c.id} carries no spells`)
      assert.equal('honours' in c, false, `generated coach ${c.id} carries no honours`)
      const k = keyOf(c as CareerCoach)
      const donor = (officialByProfile.get(k) ?? []).find((i) => !taken.has(i))
      assert.ok(donor !== undefined, `generated coach ${c.id} copies an official coach`)
      taken.add(donor)
    }
    assert.equal(generatedPartProblem(gc.added, SMALL, withCareer), null)
    const firsts = new Set(OFFICIAL.people.map((p) => p.firstName.split(' ')[0])), lasts = new Set(OFFICIAL.people.map((p) => p.lastName))
    const people = g.pack.people.slice(SMALL.people.length)
    for (const x of people) {
      assert.ok(firsts.has(x.firstName) && lasts.has(x.lastName), x.knownAs)
      assert.match(x.dnaCode, DNA_CODE_PATTERN)
    }
    assert.equal(new Set(g.pack.people.map((p) => p.knownAs)).size, g.pack.people.length)
    assert.equal(new Set(g.pack.people.map((p) => p.dnaCode)).size, g.pack.people.length)
    assert.deepEqual(generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed: 'wsz' }), g)
    const other = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed: 'wsz-other' })
    assert.notDeepEqual(other.pack.people.slice(SMALL.people.length).map((p) => p.knownAs), people.map((p) => p.knownAs))
  },
  'WSZ-005'() {
    const g = generated(), added = g.pack.fictionalClubs.slice(SMALL.fictionalClubs.length)
    assert.equal(added.length, 8)
    const area0 = new Set(OFFICIAL.fictionalClubs.filter((c) => c.heritage > 0 && areaOf(c.country) === 0).map((c) => c.heritage))
    assert.equal(new Set(g.pack.fictionalClubs.map((c) => c.name)).size, g.pack.fictionalClubs.length)
    assert.equal(new Set(g.pack.fictionalClubs.map((c) => c.shortName)).size, g.pack.fictionalClubs.length)
    const players = new Set(g.generated.people)
    for (const c of added) {
      assert.equal(areaOf(c.country), 0)
      assert.ok(area0.has(c.heritage))
      assert.notEqual(c.primaryColour, c.secondaryColour)
      assert.equal(c.originals.length, 1)
      assert.ok(g.pack.clubs.some((r) => r.id === c.originals[0]))
      const ex = Object.entries(g.clubs.legends).filter(([, reals]) => reals.includes(c.originals[0])).map(([p]) => Number(p))
      assert.equal(ex.length, c.heritage)
      for (const p of ex) assert.ok(players.has(p))
    }
    for (const p of g.pack.players.slice(SMALL.players.length)) assert.equal(p.club, g.clubs.legends[String(p.id)]?.[0] ?? 0)
  },
  'WSZ-006'() {
    assert.deepEqual(defaultSize(SMALL), { areas: [0, 2], secunda: false })
    const cut = { ...OFFICIAL, fictionalClubs: OFFICIAL.fictionalClubs.filter((c) => c.id < 5000 || (c.id % 100 < 20 && c.id < 5300)) }
    const need = playersNeeded({ areas: [0, 1, 2], secunda: false })
    const fills = ROLES.every((r) => OFFICIAL.players.filter((p) => p.role === r).length >= need[r])
    assert.deepEqual(defaultSize(cut), fills ? { areas: [0, 1, 2], secunda: false } : { areas: [0, 1], secunda: false })
  },
  'WSZ-007'() {
    const g = generated(), pack = buildPackIndex(g.pack, 'wsz-generated')
    const s = createCareer(pack, { seed: 'wsz', league: 0, userClubId: harnessUserClub(pack, careerWorld(pack, 'wsz', [], TWO)), clubs: g.clubs, ...testUser(pack), size: TWO })
    if ('error' in s) assert.fail(s.error)
    const r = applyCommand(s, { type: 'auto-complete-draft' })
    assert.ok(r.ok, 'auto-complete-draft')
    assert.deepEqual(s.world.divisions.map((d) => d.clubIds.length), [20, 20])
    assert.deepEqual(s.world.areas, [0, 2])
    const coaches = Object.values(s.world.coaches ?? {})
    assert.equal(coaches.length, 50)
    for (const k of Object.keys(s.world.clubs).map(Number).filter((k) => k !== s.world.userClubId)) assert.ok(coaches.some((c) => c.clubId === k), `club ${k} has a manager`)
    const view = runQuery(s, { type: 'career' })
    assert.ok(view.kind === 'career', 'the career view')
    assert.deepEqual(view.areas, [0, 2])
    assert.equal(view.secunda, false)
  },
  'WSZ-008'() {
    assert.deepEqual(sizesOf(OWN), WORLD_SIZES.filter((s) => s.leagues === 2))
    const view = worldSizesView(OWN, null)
    assert.equal(view.sizes.length, 2)
    assert.ok(view.sizes.every((r) => r.leagues === 2))
    assert.deepEqual(defaultSize(OWN), { areas: [0, 1], secunda: false })
  },
  'WSZ-009'() {
    const g = ownGenerated(), index = buildPackIndex(g.pack, 'wsz-own'), keptOut = OWN.fictionalClubs.find((c) => c.playable === false)!
    assert.equal(exPlayerCandidates(index, g.clubs).get(keptOut.id as ClubId), undefined)
    for (let s = 0; s < 10; s++) {
      const shape = drawWorld(index, stream(`wsz-own-${s}`, 'world'), () => null, OWN_TWO)
      assert.equal(shape.leagues.length, 2)
      shape.leagues.forEach((l, i) => {
        assert.equal(l.clubIds.length, 20)
        for (const k of l.clubIds) {
          assert.equal(areaOfClub(g.pack, index.clubById.get(k)!), i)
          assert.notEqual(k, keptOut.id)
        }
      })
    }
  },
  'WSZ-010'() {
    const need = sizeNeeds(OWN, OWN_TWO).clubs.find((c) => c.area === 1)!
    assert.deepEqual([need.need, need.have, need.generated], [20, 12, 8])
    const g = ownGenerated(), added = g.pack.fictionalClubs.slice(OWN.fictionalClubs.length)
    assert.equal(added.length, need.generated)
    assert.equal(areaClubLists(g.pack)[1].length, 20)
    const counts = Array.from({ length: 4 }, () => 0)
    for (const c of OWN.fictionalClubs.filter((c) => c.area === 1 && c.playable !== false && c.heritage > 0)) counts[areaOf(c.country)]++
    const donor = counts.reduce((best, n, a) => (n > counts[best] ? a : best), 0)
    const countries = new Set(OFFICIAL.fictionalClubs.filter((c) => c.heritage > 0 && areaOf(c.country) === donor).map((c) => c.country))
    for (const c of added) {
      assert.equal(c.area, 1)
      assert.ok(countries.has(c.country), `${c.name}: ${c.country}`)
    }
  },
  'WSZ-011'() {
    const g = ownGenerated(), pack = buildPackIndex(g.pack, 'wsz-own')
    const shape = careerWorld(pack, 'wsz-own', [], OWN_TWO)
    const s = createCareer(pack, { seed: 'wsz-own', league: 0, userClubId: harnessUserClub(pack, shape), clubs: g.clubs, ...testUser(pack), size: OWN_TWO })
    if ('error' in s) assert.fail(s.error)
    assert.equal(s.world.ownAreas, true)
    const view = runQuery(s, { type: 'career' })
    assert.ok(view.kind === 'career')
    assert.deepEqual(view.areaNames, ['Northern League', 'Southern League'])
    const off = buildPackIndex(OFFICIAL, 'wsz-off')
    const offShape = careerWorld(off, 'wsz-off', [], TWO)
    const o = createCareer(off, { seed: 'wsz-off', league: 0, userClubId: harnessUserClub(off, offShape), clubs: OFFICIAL_CLUBS, ...testUser(off), size: TWO })
    if ('error' in o) assert.fail(o.error)
    assert.equal('ownAreas' in o.world, false)
    const ov = runQuery(o, { type: 'career' })
    assert.ok(ov.kind === 'career')
    assert.deepEqual(ov.areaNames, ['', ''])
  },
  'WSZ-012'() {
    const tripled = buildPackIndex({ ...OFFICIAL, fictionalClubs: OFFICIAL.fictionalClubs.map((c) => ({ ...c, heritage: c.heritage * 3 })) }, 'wsz-012-tripled')
    const plain = buildPackIndex(OFFICIAL, 'wsz-012-plain')
    const pct = heritagePct(tripled, TWO)
    assert.equal(pct, pctByRule(tripled, TWO), 'the percentage follows WM-315')
    assert.notEqual(pct, 100, 'the tripled pack is weighted')
    assert.equal(careerWorld(tripled, 'wsz-012-a', [], TWO).heritagePct, pct, 'seed a')
    assert.equal(careerWorld(tripled, 'wsz-012-b', [], TWO).heritagePct, pct, 'seed b')
    assert.equal(careerWorld(tripled, 'wsz-012-a', [0, 1], TWO).heritagePct, pct, 'after a redraw')
    const shape = careerWorld(tripled, 'wsz-012', [], TWO), plainShape = careerWorld(plain, 'wsz-012', [], TWO)
    assert.deepEqual(shape.leagues, plainShape.leagues, 'the clubs drawn are those of the unchanged pack')
    assert.deepEqual(shape.divisions, plainShape.divisions, 'the divisions drawn are those of the unchanged pack')
    const view = worldDrawView(tripled, 'wsz-012', [], TWO)
    const session = createCareer(tripled, { seed: 'wsz-012', league: 0, userClubId: harnessUserClub(tripled, shape), clubs: OFFICIAL_CLUBS, ...testUser(tripled), size: TWO })
    if ('error' in session) assert.fail(session.error)
    let clubs = 0
    for (const league of view.leagues) for (const division of league.divisions) for (const row of division.clubs) {
      const k = row.clubId as ClubId, fc = tripled.clubById.get(k)!
      const weighted = weightedHeritage(fc.heritage, pct), tier = divisionTier(session.world, divisionOf(session.world, k))
      assert.equal(row.heritage, fc.heritage, `club ${k} heritage shown`)
      assert.equal(row.seats, capacityOf(weighted), `club ${k} seats`)
      assert.equal(row.popularity, toStars(startPopularity(weighted)), `club ${k} popularity`)
      assert.equal(row.budgetK, startBudgetK('wsz-012', k, weighted, tier), `club ${k} budget`)
      const worldClub: World['clubs'][ClubId] = session.world.clubs[k]
      assert.equal(worldClub.heritage, row.heritage, `club ${k} world heritage`)
      assert.equal(worldClub.capacity, row.seats, `club ${k} world seats`)
      assert.equal(toStars(worldClub.popularity), row.popularity, `club ${k} world popularity`)
      assert.equal(worldClub.finance.budgetK, row.budgetK, `club ${k} world budget`)
      clubs++
    }
    assert.equal(clubs, 40, 'two leagues of 20 clubs')
  },
  'WSZ-013'() {
    const balanced = buildPackIndex({ ...OFFICIAL, fictionalClubs: OFFICIAL.fictionalClubs.map((c) => ({ ...c, heritage: c.heritage > 0 ? 48 : 0 })) }, 'wsz-013-balanced')
    assert.equal(heritagePct(balanced, TWO), 100, 'a mean within 10% of the reference counts 100')
    const shape = careerWorld(balanced, 'wsz-013', [], TWO)
    assert.equal('heritagePct' in shape, false, 'no heritagePct when 100')
    const session = createCareer(balanced, { seed: 'wsz-013', league: 0, userClubId: harnessUserClub(balanced, shape), clubs: OFFICIAL_CLUBS, ...testUser(balanced), size: TWO })
    if ('error' in session) assert.fail(session.error)
    const w = session.world
    assert.equal('heritagePct' in w, false, 'no heritagePct on the world')
    for (const k of Object.keys(w.clubs).map(Number) as ClubId[]) {
      const c = w.clubs[k], h = balanced.clubById.get(k)!.heritage
      assert.equal(c.heritage, h, `club ${k} heritage`)
      assert.equal(c.popularity, startPopularity(h), `club ${k} popularity`)
      assert.equal(c.capacity, capacityOf(h), `club ${k} seats`)
      assert.equal(c.finance.budgetK, startBudgetK('wsz-013', k, h, divisionTier(w, divisionOf(w, k))), `club ${k} budget`)
    }
    // a saved world from before WM-315 holds no heritagePct and reads 100
    const plain = buildPackIndex(OFFICIAL, 'wsz-013-plain')
    const oldShape = drawWorld(plain, stream('wsz-013-old', 'world'), () => null, TWO)
    const old = emptyWorld(plain, { seed: 'wsz-013-old', userClubId: oldShape.leagues[0].clubIds[0], shape: oldShape })
    assert.equal('heritagePct' in old, false, 'a world made without the weight holds none')
    for (const k of Object.keys(old.clubs).map(Number) as ClubId[]) {
      const c = old.clubs[k], h = plain.clubById.get(k)!.heritage
      assert.equal(c.popularity, startPopularity(h), `old club ${k} popularity`)
      assert.equal(c.capacity, capacityOf(h), `old club ${k} seats`)
      assert.equal(c.finance.budgetK, startBudgetK('wsz-013-old', k, h, divisionTier(old, divisionOf(old, k))), `old club ${k} budget`)
    }
    const encoded = JSON.parse(JSON.stringify(encodeWorld(old)))
    assert.deepEqual(validateWorld(encoded), [], 'the save without heritagePct validates')
    const decoded = decodeWorld(encoded)
    assert.ok('world' in decoded, 'the save without heritagePct decodes')
    assert.equal('heritagePct' in decoded.world, false, 'the decoded world holds no heritagePct')
    // WM-315: an entering club reads the world's percentage (newClub)
    const weighted = buildPackIndex(OFFICIAL, 'wsz-013-weighted')
    const pct = heritagePct(weighted, FULL_WORLD)
    assert.notEqual(pct, 100, 'the official pack is weighted')
    for (const fc of weighted.pack.fictionalClubs.filter((c) => c.heritage > 0).slice(0, 5)) {
      const entering = newClub(fc.id as ClubId, fc.heritage, pct)
      assert.equal(entering.heritage, fc.heritage, `entering club ${fc.id} heritage`)
      assert.equal(entering.popularity, startPopularity(weightedHeritage(fc.heritage, pct)), `entering club ${fc.id} popularity`)
      assert.equal(entering.capacity, capacityOf(weightedHeritage(fc.heritage, pct)), `entering club ${fc.id} seats`)
    }
  },
}
