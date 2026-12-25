// WM-248…WM-252: the world sizes, what each asks of an almanac, and the players, coaches and clubs the game generates.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { DNA_CODE_PATTERN, RATING_FIELDS, type RuntimePack } from '@football-reborn/contract'
import {
  WORLD_SIZES, areaOf, buildPackIndex, clubsNeeded, coachesNeeded, createCareer, defaultAreas, defaultSize, generateWorld, harnessUserClub,
  careerWorld, generatedPartProblem, leagueArea, playersNeeded, plannedMoves, sizeNeeds, withGenerated, type ClubId, type Role,
} from '../src/index.ts'
import { CLUBS, OFFICIAL, OFFICIAL_CLUBS, SMALL, TWO, officialClubs, officialPack } from './generate-packs.ts'
import { testUser } from './synthetic-pack.ts'

const ROLES: Role[] = ['P', 'D', 'M', 'F']
test('the six sizes run from two leagues without Liga Secunda to the four-league world, each needing more players than the one before by clubs (WM-248, WM-249)', () => {
  assert.deepEqual(WORLD_SIZES.map((s) => `${s.leagues}${s.secunda ? 's' : ''}`), ['2', '3', '4', '2s', '3s', '4s'])
  const total = (s: { leagues: number; secunda: boolean }) => {
    const n = playersNeeded({ areas: Array.from({ length: s.leagues }, (_, i) => i), secunda: s.secunda })
    return ROLES.reduce((t, r) => t + n[r], 0)
  }
  for (const [a, b] of [[0, 1], [1, 2], [0, 3], [3, 4], [4, 5]]) assert.ok(total(WORLD_SIZES[a]) < total(WORLD_SIZES[b]), `${a} < ${b}`)
  assert.equal(clubsNeeded({ areas: [0, 1], secunda: true }), 43)
  assert.equal(clubsNeeded({ areas: [0, 1], secunda: false }), 20)
  assert.ok(coachesNeeded({ areas: [0, 1], secunda: false }) > 0)
})

test('the default areas are those with most of the almanac\'s clubs with a legend, ties to the lower area (WM-248)', () => {
  assert.deepEqual(defaultAreas(SMALL, 2), [0, 2])
  assert.deepEqual(defaultAreas(SMALL, 3), [0, 1, 2])
  assert.deepEqual(defaultAreas(OFFICIAL, 2), [0, 1])
})

test('sizeNeeds counts what the almanac holds and what the game generates of each need (WM-249…WM-252)', () => {
  const n = sizeNeeds(SMALL, TWO), need = playersNeeded(TWO)
  for (const r of ROLES) assert.deepEqual(n.players[r], { need: need[r], have: 30, generated: need[r] - 30 })
  assert.deepEqual(n.clubs, [{ area: 0, need: 20, have: 12, generated: 8 }, { area: 2, need: 20, have: 25, generated: 0 }])
  assert.deepEqual(n.coaches, { need: coachesNeeded(TWO), have: 20, generated: Math.max(0, coachesNeeded(TWO) - 20) })
})

test('the default size is the largest the almanac fills alone, else the smallest (WM-248)', () => {
  assert.deepEqual(defaultSize(SMALL), { areas: [0, 2], secunda: false })
  // an almanac with every player of the official one and 20 clubs in three areas fills three leagues without Liga Secunda
  const three = { ...OFFICIAL, fictionalClubs: OFFICIAL.fictionalClubs.filter((c) => c.id < 5000 || (c.id % 100 < 20 && c.id < 5300)) }
  const need = playersNeeded({ areas: [0, 1, 2], secunda: false })
  const fills = ROLES.every((r) => OFFICIAL.players.filter((p) => p.role === r).length >= need[r])
  assert.deepEqual(defaultSize(three), fills ? { areas: [0, 1, 2], secunda: false } : { areas: [0, 1], secunda: false })
})

// What a generated player copies of his donor: the role, positions, foot, stature, prime, career end and every rating.
const profileKey = (p: RuntimePack['players'][number]) => JSON.stringify([
  p.role, p.mainPosition, p.otherPositions, p.footedness, p.statureScore, p.primeYear, p.careerEnd ?? null, ...RATING_FIELDS.map((f) => p[f]),
])
const GEN = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed: 'g42b' })

test('generateWorld adds each role\'s missing players, each a copy of a distinct official player\'s profile under an invented person (WM-250)', () => {
  const need = playersNeeded(TWO), profiles = new Set(OFFICIAL.players.map(profileKey))
  for (const r of ROLES) assert.equal(GEN.pack.players.filter((p) => p.role === r).length, need[r], r)
  const added = GEN.pack.players.slice(SMALL.players.length)
  const maxId = Math.max(...SMALL.people.map((p) => p.id), ...SMALL.players.map((p) => p.id), ...SMALL.coaches.map((c) => c.id))
  const people = new Map(GEN.pack.people.map((p) => [p.id, p]))
  for (const p of added) {
    assert.ok(p.id > maxId && p.person === p.id, `id ${p.id}`)
    assert.deepEqual(p.palmares, [])
    assert.equal(p.noHonours, true)
    assert.equal(p.playingStyle, undefined)
    // a donor with the same ratings, role, positions, foot, stature and prime
    assert.ok(profiles.has(profileKey(p)), `player ${p.id} copies an official profile`)
  }
  // the names: a first name of one official person and a last name of another, one known name each, three-letter codes, all distinct
  const persons = added.map((p) => people.get(p.person)!)
  const firsts = new Set(OFFICIAL.people.map((p) => p.firstName.split(' ')[0])), lasts = new Set(OFFICIAL.people.map((p) => p.lastName))
  for (const x of persons) {
    assert.ok(firsts.has(x.firstName) && lasts.has(x.lastName), x.knownAs)
    assert.equal(x.knownAs, `${x.firstName} ${x.lastName}`)
    assert.match(x.dnaCode, DNA_CODE_PATTERN)
  }
  assert.equal(new Set(GEN.pack.people.map((p) => p.dnaCode)).size, GEN.pack.people.length)
  assert.equal(GEN.pack.counts.players, GEN.pack.players.length)
})

test('generateWorld copies the profiles of distinct official players and coaches, none twice (WM-250, WM-252)', () => {
  const key = profileKey
  const added = GEN.pack.players.slice(SMALL.players.length).map(key)
  const counts = new Map<string, number>()
  for (const k of OFFICIAL.players.map(key)) counts.set(k, (counts.get(k) ?? 0) + 1)
  const used = new Map<string, number>()
  for (const k of added) used.set(k, (used.get(k) ?? 0) + 1)
  for (const [k, n] of used) assert.ok(n <= counts.get(k)!, 'a profile copied more often than the official almanac holds it')
  const coaches = GEN.pack.coaches.slice(SMALL.coaches.length)
  assert.equal(GEN.pack.coaches.length, Math.max(SMALL.coaches.length, coachesNeeded(TWO)))
  for (const c of coaches) assert.ok(GEN.pack.people.find((p) => p.id === c.person)!.heightCm === undefined)
})

test('generateWorld adds each area\'s missing clubs with an official club\'s heritage and country and generated ex-players (WM-251)', () => {
  const added = GEN.pack.fictionalClubs.slice(SMALL.fictionalClubs.length)
  assert.equal(added.length, 8)
  const names = new Set(GEN.pack.fictionalClubs.map((c) => c.name)), shorts = new Set(GEN.pack.fictionalClubs.map((c) => c.shortName))
  assert.equal(names.size, GEN.pack.fictionalClubs.length)
  assert.equal(shorts.size, GEN.pack.fictionalClubs.length)
  const generatedPlayers = new Set(GEN.generated.people)
  for (const c of added) {
    assert.equal(areaOf(c.country), 0)
    assert.ok(c.heritage >= 1 && c.heritage <= 5)
    assert.notEqual(c.primaryColour, c.secondaryColour)
    assert.equal(c.originals.length, 1)
    assert.ok(GEN.pack.clubs.some((r) => r.id === c.originals[0] && r.name === c.name))
    const ex = Object.entries(GEN.clubs.legends).filter(([, reals]) => reals.includes(c.originals[0])).map(([p]) => Number(p))
    assert.equal(ex.length, c.heritage, `club ${c.name}: as many ex-players as its donor`)
    for (const p of ex) assert.ok(generatedPlayers.has(p))
  }
  // a generated player's club is the first generated club he played for, else none
  for (const p of GEN.pack.players.slice(SMALL.players.length)) assert.equal(p.club, GEN.clubs.legends[String(p.id)]?.[0] ?? 0)
})

test('generateWorld is a function of the almanac, the size and the seed (WM-250)', () => {
  const again = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed: 'g42b' })
  assert.deepEqual(again, GEN)
  const other = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed: 'other' })
  assert.notDeepEqual(other.pack.people.slice(SMALL.people.length).map((p) => p.knownAs), GEN.pack.people.slice(SMALL.people.length).map((p) => p.knownAs))
  // an almanac that fills the size alone comes back as it is
  const full = generateWorld({ almanac: OFFICIAL, almanacClubs: OFFICIAL_CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: { areas: [0, 1], secunda: false }, seed: 'g42b' })
  assert.equal(full.pack, OFFICIAL)
  assert.deepEqual(full.generated, { people: [], fictionalClubs: [] })
})

test('a career opens on a generated world of two leagues without Liga Secunda: two divisions of 20 in the areas drawn (WM-248)', () => {
  const pack = buildPackIndex(GEN.pack, 'g42b-generated')
  const shape = careerWorld(pack, 'g42b', [], TWO)
  const session = createCareer(pack, { seed: 'g42b', league: 0, userClubId: harnessUserClub(pack, shape), clubs: GEN.clubs, ...testUser(pack), size: TWO })
  if ('error' in session) assert.fail(session.error)
  const { world } = session
  assert.deepEqual(world.divisions.map((d) => d.clubIds.length), [20, 20])
  assert.deepEqual(world.areas, [0, 2])
  assert.equal(Object.keys(world.clubs).length, 40)
})

test('the season-end news draws each league\'s entering clubs from that league\'s own area in a world of other areas (WM-128, WM-248)', () => {
  const size = { areas: [1, 3], secunda: true }, official = officialPack({ P: 400, D: 1060, M: 1060, F: 790 }, 3)
  const gen = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official, officialClubs: officialClubs(official), size, seed: 'g42b' })
  const pack = buildPackIndex(gen.pack, 'g42b-areas')
  const session = createCareer(pack, { seed: 'g42b', league: 0, userClubId: harnessUserClub(pack, careerWorld(pack, 'g42b', [], size)), clubs: gen.clubs, ...testUser(pack), size })
  if ('error' in session) assert.fail(session.error)
  const entered = plannedMoves(session).filter((m) => m.move === 'entered')
  assert.equal(entered.length, 6)
  for (const m of entered) assert.equal(areaOf(pack.clubById.get(m.clubId as ClubId)!.country), leagueArea(session.world, m.league))
})

test('the part a generation added, read back from its JSON, rebuilds the same pack and clubs.json on the almanac', () => {
  const g = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed: 'wsz-part' })
  assert.equal(g.added.seed, 'wsz-part')
  assert.deepEqual(g.added.people.map((p) => p.id), g.generated.people)
  assert.deepEqual(g.added.fictionalClubs.map((c) => c.id), g.generated.fictionalClubs)
  assert.deepEqual(withGenerated(SMALL, CLUBS, JSON.parse(JSON.stringify(g.added))), { pack: g.pack, clubs: g.clubs })
  const none = generateWorld({ almanac: OFFICIAL, almanacClubs: OFFICIAL_CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed: 'wsz-part' })
  assert.deepEqual([none.added.people, none.added.fictionalClubs], [[], []])
  assert.equal(withGenerated(OFFICIAL, OFFICIAL_CLUBS, none.added).pack, OFFICIAL)
})

test('a generated part read from a save passes its checks as generated, and fails them with a record off its kind\'s shape, an old id or a bad value', () => {
  const g = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed: 'wsz-check' })
  assert.equal(generatedPartProblem(g.added, SMALL, OFFICIAL), null)
  const broken: [string, (x: typeof g.added) => void][] = [
    ['not shaped', (x) => { (x.people[0] as unknown as Record<string, unknown>).birthYear = '1970' }],
    ['not shaped', (x) => { (x.fictionalClubs[0] as unknown as Record<string, unknown>).extra = 1 }],
    ['not a new id', (x) => { x.people[1].id = x.people[0].id }],
    ['not a new id', (x) => { x.clubs[0].id = SMALL.clubs[0].id }],
    ['DNA code', (x) => { x.people[0].dnaCode = SMALL.people[0].dnaCode }],
    ['role', (x) => { (x.players[0] as { role: string }).role = 'Q' }],
    ['pace', (x) => { x.players[0].pace = 300 }],
    ['no generated person', (x) => { x.coaches[0].person = SMALL.people[0].id }],
    ['originals', (x) => { x.fictionalClubs[0].originals = [SMALL.clubs[0].id] }],
    ['legends', (x) => { x.legends[String(x.people[0].id)] = [SMALL.clubs[0].id] }],
  ]
  for (const [what, breakIt] of broken) {
    const x = structuredClone(g.added)
    breakIt(x)
    assert.match(generatedPartProblem(x, SMALL, OFFICIAL) ?? '', new RegExp(what), what)
  }
})
