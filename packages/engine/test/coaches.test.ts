// The coach clones' pure parts: the retirement table, the pack's coach index, a coach clone's name, managerOf, the
// empty benches' order and ties, the draw's size check and the fixture's 19 coaches (DEC-77). The draw at New Career, the
// rollover and the job offers are the COA- rows of specs/coaches.tsv.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  addClone, buildPackIndex, coachRetireProbability, createWorld, drawCoaches, fillBenches, managerOf, nameCoach, worldHash,
  type CoachClone, type CoachId, type ClubId, type DnaId, type RuntimePack, type World,
} from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

// The synthetic pack with coaches: one on each of the first `legends` people with a player profile and `only` more on people
// with no player profile, stars cycling 5.0, 5.5, 6.0, developing and motivating 0; ids from 1 in that order.
function withCoaches(legends: number, only: number): RuntimePack {
  const pack = syntheticRuntimePack()
  const persons = [...pack.players.map((p) => p.person)].sort((a, b) => a - b).slice(0, legends)
  const top = Math.max(...pack.people.map((p) => p.id))
  const extra = Array.from({ length: only }, (_, i) => ({ ...pack.people[0], id: top + 1 + i, dnaCode: `Q${String(i).padStart(2, '0')}`, knownAs: `Coach ${i}` }))
  const all = [...persons, ...extra.map((p) => p.id)]
  return { ...pack, people: [...pack.people, ...extra], coaches: all.map((person, i) => ({
    id: i + 1, person, stars: [5, 5.5, 6][i % 3], develop: 0, motivate: 0, career: { legendSeasons: 0, youngSeasons: 0, trophiesUnder: 0, trophiesBefore: 0 },
  })) }
}

test('the coach table: 0 to 35, 0.1 more a year to 2.1% at 56, then 1 more a year, at most 95%, never 1', () => {
  const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-12, `${a} against ${b}`)
  close(coachRetireProbability(30), 0)
  close(coachRetireProbability(35), 0)
  close(coachRetireProbability(36), 0.001)
  close(coachRetireProbability(45), 0.01)
  close(coachRetireProbability(56), 0.021)
  close(coachRetireProbability(57), 0.031)
  close(coachRetireProbability(70), 0.161)
  close(coachRetireProbability(148), 0.941)
  close(coachRetireProbability(149), 0.95)
  for (let age = 0; age <= 300; age++) assert.ok(coachRetireProbability(age) < 1, `age ${age}`)
})

test('the pack index lists the coach persons in ascending id and each coach by his person', () => {
  const raw = withCoaches(4, 3)
  const pack = buildPackIndex(raw, 'coaches')
  const persons = raw.coaches.map((c) => c.person).sort((a, b) => a - b)
  assert.deepEqual(pack.coachDnaIds, persons)
  for (const c of raw.coaches) assert.equal(pack.coachByPerson.get(c.person as DnaId), c)
  const plain = syntheticRuntimePack()
  assert.deepEqual(buildPackIndex(plain, 'plain').coachDnaIds, plain.coaches.map((c) => c.person).sort((a, b) => a - b))
})

test("a coach clone's generation is counted with the player clones of his DNA (WM-145, WM-146)", () => {
  const pack = buildPackIndex(withCoaches(40, 20), 'coaches')
  const w = createWorld(pack, { seed: 'coach-name', userClubId: pack.league.clubIds[0] })
  const legend = pack.coachDnaIds.find((p) => !Object.values(w.clones).some((c) => c.dnaId === p))!
  const before = w.bank.generations[legend] ?? 0
  const name = nameCoach(w, pack, legend, 1 as CoachId)
  assert.equal(name.generation, before + 1)
  assert.equal(name.dnaCode, pack.personById.get(legend)!.dnaCode)
  assert.equal(addClone(w, pack, pack.dnaById.get(legend)!, 20).name.generation, before + 2)
  const only = pack.coachDnaIds.find((p) => !pack.dnaById.has(p))!
  assert.equal(nameCoach(w, pack, only, 2 as CoachId).dnaCode, pack.personById.get(only)!.dnaCode)
})

// A world of two leagues of two divisions with four clubs each, the user at club 1, rank by club id within each league.
function benchWorld(): World {
  const divisions = [[1, 2], [3, 4], [5, 6], [7, 8]].map((ks) => ({ clubIds: ks as ClubId[] }))
  const clubs = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((k) => [k, { id: k }]))
  const rank = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((k) => [k, (k - 1) % 4]))
  return {
    seed: 'bench', season: 3, userClubId: 1 as ClubId, clubs, divisions, rank, clones: {}, bank: { cooldownUntil: {}, generations: {} },
    leagues: [{ clubIds: [1, 2, 3, 4] as ClubId[] }, { clubIds: [5, 6, 7, 8] as ClubId[] }], coaches: {}, nextCoachId: 1,
  } as unknown as World
}
const coach = (w: World, id: number, dna: number, clubId: number | null): CoachClone => {
  const c = { id: id as CoachId, dnaId: dna as DnaId, name: { firstName: 'A', dnaCode: 'AAA', generation: 1 }, birthSeason: -40, clubId: clubId as ClubId | null, seasons: [], trophies: [] }
  w.coaches![c.id] = c
  return c
}

test('managerOf gives the coach at a club with his age in the season, and null at a club without one or in a world without coaches', () => {
  const w = benchWorld()
  const c = coach(w, 4, 40, 2)
  assert.deepEqual(managerOf(w, 2 as ClubId), { id: c.id, name: c.name, age: 43, dnaId: c.dnaId })
  assert.equal(managerOf(w, 3 as ClubId), null)
  assert.equal(managerOf({ ...w, coaches: undefined }, 2 as ClubId), null)
})

test('empty benches fill the Liga Prima first, by rank then league, each with the free coach with the most stars, ties to the lower id', () => {
  const raw = withCoaches(9, 0)
  const pack = buildPackIndex(raw, 'coaches')
  const stars = (i: number) => raw.coaches[i].stars
  const w = benchWorld()
  // Persons by coach: the i-th coach of the pack. Stars 5, 5.5, 6, 5, 5.5, 6, 5, 5.5, 6.
  const p = (i: number) => raw.coaches[i].person
  coach(w, 1, p(0), 3)   // club 3 keeps its manager
  coach(w, 2, p(1), null)
  coach(w, 3, p(2), null)
  coach(w, 4, p(5), null)
  coach(w, 5, p(4), null)
  coach(w, 6, p(3), null)
  assert.deepEqual([2, 3, 4, 5, 6].map((id) => stars(raw.coaches.findIndex((c) => c.person === w.coaches![id as CoachId].dnaId))), [5.5, 6, 6, 5.5, 5])
  const events = fillBenches(w, pack)
  // Empty AI benches: Prima 2 (rank 1), 5 (rank 0, league 1), 6 (rank 1, league 1); Secunda 4 (rank 3), 7 (rank 2), 8 (rank 3).
  // Order: 5, 2, 6, then 7, 4, 8. Free coaches by stars, ties to the lower id: 3 (6.0), 4 (6.0), 2 (5.5), 5 (5.5), 6 (5.0).
  assert.deepEqual(events, [
    { type: 'coach-appointed', coachId: 3, clubId: 5 },
    { type: 'coach-appointed', coachId: 4, clubId: 2 },
    { type: 'coach-appointed', coachId: 2, clubId: 6 },
    { type: 'coach-appointed', coachId: 5, clubId: 7 },
    { type: 'coach-appointed', coachId: 6, clubId: 4 },
  ])
  assert.equal(managerOf(w, 8 as ClubId), null, 'no free coach left for club 8')
  assert.equal(managerOf(w, 1 as ClubId), null, "the user's club takes no manager")
})

test('the coach draw refuses a pack with fewer free coach DNA than New Career needs', () => {
  const pack = buildPackIndex(withCoaches(10, 10), 'coaches')
  assert.throws(() => createWorld(pack, { seed: 'few', userClubId: pack.league.clubIds[0] }), /pack-too-small/)
  const enough = buildPackIndex(withCoaches(10, 30), 'coaches')
  const w = createWorld(enough, { seed: 'few', userClubId: enough.league.clubIds[0] })
  assert.throws(() => drawCoaches(enough, w), /pack-too-small/)
})

test('the 20-club fixture draws one coach for each AI club and none for the user, and its hash reads them (DEC-77)', () => {
  const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
  const w = createWorld(pack, { seed: 'fixture', userClubId: pack.league.clubIds[0] })
  const coaches = Object.values(w.coaches!)
  assert.equal(coaches.length, 19)
  assert.equal(w.nextCoachId, 20)
  assert.deepEqual(coaches.map((c) => c.clubId).sort((a, b) => a! - b!), pack.league.clubIds.slice(1))
  assert.equal(worldHash(w), worldHash(structuredClone(w)))
  const moved = structuredClone(w)
  moved.coaches![coaches[0].id].clubId = null
  assert.notEqual(worldHash(moved), worldHash(w))
})
