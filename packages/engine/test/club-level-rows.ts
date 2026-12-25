// Rows of WM-97: the level term of a clone's score of a move reads the two clubs' lineups and divisions as well as their
// popularity, so a step down a division costs a young clone more than a veteran and a club's chance of his joining counts it.
// Run by club-level.test.ts and by specs/adapters/club-level.ts.
import assert from 'node:assert/strict'

import {
  WM39, WM97, ageOf, ambitionZ, applyCommand, buildDerived, buildPackIndex, careerWorld, cloneScore, createCareer, divisionOf, divisionTier,
  generateWorld, harnessUserClub, joinChance, marketDay, moveParts, offence, resistance, seasonTaste, stream, teamPhases,
  type Clone, type ClubId, type Derived, type MarketDay, type Session, type World,
} from '../src/index.ts'
import { CLUBS, SMALL, officialClubs, officialPack } from './generate-packs.ts'
import { testUser } from './synthetic-pack.ts'

type Rated = { k: ClubId; lambda: number }

/** The level λ of club `k`'s current lineup, ln O + ln Rs, or null when the club fields no lineup. */
function lambdaOf(w: World, d: Derived, day: MarketDay, k: ClubId): number | null {
  const lineup = day.lineup(k)
  if (!lineup) return null
  const p = teamPhases(w, d, lineup)
  return Math.log(offence(p)) + Math.log(resistance(p))
}

/** C, the club of division 0 with the highest λ, and B, the club of division 0 with the lowest λ, in the original world. */
function pickClubs(world: World, derived: Derived): { B: Rated; C: Rated } {
  const day = marketDay(world, derived)
  const rated = world.divisions[0].clubIds
    .map((k) => ({ k, lambda: lambdaOf(world, derived, day, k) }))
    .filter((r): r is Rated => r.lambda !== null)
    .sort((a, b) => b.lambda - a.lambda || a.k - b.k)
  assert.ok(rated.length >= 2, 'division 0 has two clubs with lineups')
  const C = rated[0], B = rated[rated.length - 1]
  assert.notEqual(B.k, C.k, 'B and C are different clubs of division 0')
  assert.ok(day.lineup(B.k) && day.lineup(C.k), 'B and C field lineups')
  assert.ok(B.lambda < C.lambda, `λ(B) < λ(C): ${B.lambda} against ${C.lambda}`)
  return { B, C }
}

/** A copy of `w` where club `b` of division 0 and the first club of division 1 exchange places. */
function swapCopy(w: World, b: ClubId): World {
  const cw = structuredClone(w)
  const prima = cw.divisions[0].clubIds, secunda = cw.divisions[1].clubIds
  const i = prima.indexOf(b)
  assert.ok(i >= 0, 'B plays in division 0')
  const firstSec = secunda[0]
  assert.ok(firstSec !== undefined, 'division 1 has a club')
  prima[i] = firstSec
  secunda[0] = b
  return cw
}

/** a_l(age): linear between WM-97's weights at 21, 26 and 35, flat outside them. */
function aLevel(age: number): number {
  const { at, w } = WM97.levelAge
  if (age <= at[0]) return w[0]
  if (age >= at[at.length - 1]) return w[w.length - 1]
  for (let i = 1; i < at.length; i++) {
    if (age <= at[i]) return w[i - 1] + ((age - at[i - 1]) / (at[i] - at[i - 1])) * (w[i] - w[i - 1])
  }
  return w[w.length - 1]
}

/** The standard normal distribution function (Abramowitz and Stegun 7.1.26 on erf). */
function phi(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2)
  const e = 1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-(x * x) / 2)
  return x >= 0 ? (1 + e) / 2 : (1 - e) / 2
}

const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} against ${b}`)
const clamp = (v: number) => Math.min(2, Math.max(0, v))

/** The generated two-league world of the test packs with its Liga Secunda, after auto-complete-draft at summer-window day 1. */
let shared: Session | undefined
function career(): Session {
  if (shared) return shared
  const size = { areas: [0, 2], secunda: true }, official = officialPack({ P: 400, D: 1060, M: 1060, F: 790 }, 3)
  const gen = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official, officialClubs: officialClubs(official), size, seed: 'lvl-001' })
  const pack = buildPackIndex(gen.pack, 'lvl-001')
  const s = createCareer(pack, { seed: 'lvl-001', league: 0, userClubId: harnessUserClub(pack, careerWorld(pack, 'lvl-001', [], size)), clubs: gen.clubs, ...testUser(pack), size })
  if ('error' in s) assert.fail(s.error)
  const r = applyCommand(s, { type: 'auto-complete-draft' })
  assert.ok(r.ok, `auto-complete-draft: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  shared = s
  return s
}

/**
 * LVL-001 (WM-97): in a copy where B plays in the Liga Secunda with C's popularity, x's level part of a move to B
 * is lower at 21 than at 35, equals 0.5 × a_l(age) × ((λ(B) − λ(C)) / 0.1 − 1) at 21, 26 and 35, and refuses the move for more
 * taste pairs at 21 than at 35.
 */
export function lvl001(): void {
  const s = career()
  const world = s.world, derived = buildDerived(world)
  assert.deepEqual(world.phase, { kind: 'summer-window', day: 1 }, 'the career is at summer-window day 1')
  const { B, C } = pickClubs(world, derived)
  const x = Object.values(world.clones)
    .filter((c) => c.clubId === C.k && ageOf(c, world.season) >= WM39.eligibleAge)
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(x, 'C has an eligible clone')

  const cw = swapCopy(world, B.k)
  cw.clubs[B.k].popularity = cw.clubs[C.k].popularity
  const copy: Session = { pack: s.pack, world: cw, derived: buildDerived(cw), journal: [], version: 0 }
  const day = marketDay(copy.world, copy.derived)
  assert.equal(divisionOf(copy.world, B.k), 1, 'B plays in division 1 in the copy')
  assert.equal(divisionTier(copy.world, divisionOf(copy.world, B.k)), 1, 'B\'s division is tier 1 in the copy')
  const lambdaB = lambdaOf(copy.world, copy.derived, day, B.k), lambdaC = lambdaOf(copy.world, copy.derived, day, C.k)
  assert.ok(lambdaB !== null && lambdaC !== null, 'B and C field lineups in the copy')

  const at = (age: number): Clone => ({ ...x, birthSeason: copy.world.season - age })
  const parts = (age: number) => moveParts(copy.world, copy.derived, day, B.k, at(age), 0)
  const p21 = parts(21), p26 = parts(26), p35 = parts(35)

  // (1) the level part falls with age: lower at 21 than at 35
  assert.ok(p21.level < p35.level, `the level part is lower at 21 than at 35: ${p21.level} against ${p35.level}`)

  // (2) the level part at each age equals 0.5 × a_l(age) × ((λ(B) − λ(C)) / strengthPer − division)
  const delta = (lambdaB - lambdaC) / WM97.strengthPer - WM97.division
  for (const [age, p] of [[21, p21], [26, p26], [35, p35]] as const) {
    near(p.level, WM97.weight * aLevel(age) * delta, `the level part at age ${age}`)
  }

  // (3) with place, wage and past held at the 35-year-old's, more of 400 taste pairs refuse at 21 than at 35
  const others = p35.place + p35.wage + p35.past
  const rng = stream('lvl-001', 'taste')
  const tastes = Array.from({ length: 400 }, () => WM97.tasteSeason * rng.normal() + WM97.tasteTalks * rng.normal())
  const refusals = (level: number) => tastes.filter((t) => level + others + t < WM97.refuseBelow).length
  const r21 = refusals(p21.level), r35 = refusals(p35.level)
  assert.ok(r21 > r35, `more taste pairs refuse at 21 than at 35: ${r21} against ${r35}`)
}

/**
 * LVL-002 (WM-97, WM-109): in a plain copy and in a copy where B plays in the Liga Secunda with every popularity kept, y's
 * level part, score and joining chance at B are lower in the down copy by 0.5 × clamp(1 + z, 0, 2) × a_l(age) × 1 at z = 0 and at
 * his own z, and joinChance is Φ((place + level + wage + past + 1) / σ) at z = 0 in both copies.
 */
export function lvl002(): void {
  const s = career()
  const world = s.world, derived = buildDerived(world)
  assert.deepEqual(world.phase, { kind: 'summer-window', day: 1 }, 'the career is at summer-window day 1')
  const { B, C } = pickClubs(world, derived)
  const y = Object.values(world.clones)
    .filter((c) => c.clubId === C.k && ageOf(c, world.season) >= WM39.eligibleAge)
    .sort((a, b) => ageOf(a, world.season) - ageOf(b, world.season) || a.id - b.id)[0]
  assert.ok(y, 'C has an eligible clone')

  const sameWorld = structuredClone(world), downWorld = swapCopy(world, B.k)
  const same: Session = { pack: s.pack, world: sameWorld, derived: buildDerived(sameWorld), journal: [], version: 0 }
  const down: Session = { pack: s.pack, world: downWorld, derived: buildDerived(downWorld), journal: [], version: 0 }
  const sameDay = marketDay(same.world, same.derived), downDay = marketDay(down.world, down.derived)
  const zOwn = ambitionZ(y)
  const parts = (cp: Session, day: MarketDay, z: number) => moveParts(cp.world, cp.derived, day, B.k, y, z)
  const same0 = parts(same, sameDay, 0), down0 = parts(down, downDay, 0)
  const sameZ = parts(same, sameDay, zOwn), downZ = parts(down, downDay, zOwn)

  // (1) with B one division down, y's level part is lower at z = 0
  assert.ok(down0.level < same0.level, `with B one division down y's level part is lower: ${down0.level} against ${same0.level}`)

  // (2) B's lineup, λ, popularity and y's place, wage and past parts are the same in both copies
  const sameLineup = sameDay.lineup(B.k), downLineup = downDay.lineup(B.k)
  assert.ok(sameLineup && downLineup, 'B fields lineups in both copies')
  assert.deepEqual(downLineup.starters, sameLineup.starters, 'B\'s lineup starters are equal in both copies')
  assert.equal(downLineup.formation, sameLineup.formation, 'B\'s formation is equal in both copies')
  const sameLambda = lambdaOf(same.world, same.derived, sameDay, B.k), downLambda = lambdaOf(down.world, down.derived, downDay, B.k)
  assert.ok(sameLambda !== null && downLambda !== null, 'B fields lineups with a λ in both copies')
  near(downLambda, sameLambda, 'λ(B) in both copies')
  assert.equal(down.world.clubs[B.k].popularity, same.world.clubs[B.k].popularity, 'B\'s popularity in both copies')
  for (const [name, a, b] of [['z = 0', same0, down0], ['his own z', sameZ, downZ]] as const) {
    near(b.place, a.place, `y's place part at ${name}`)
    near(b.wage, a.wage, `y's wage part at ${name}`)
    near(b.past, a.past, `y's past part at ${name}`)
  }

  // (3) the level gap is weight × clamp(1 + z, 0, 2) × a_l(age) × division, at z = 0 and at his own z
  const age = ageOf(y, world.season)
  const gap = (z: number) => WM97.weight * clamp(1 + z) * aLevel(age) * WM97.division
  near(same0.level - down0.level, gap(0), 'the level gap at z = 0')
  near(sameZ.level - downZ.level, gap(zOwn), 'the level gap at his own z')

  // (4) cloneScore is lower in the down copy by the same amount at his own z
  const season = seasonTaste(world, y.id), talks = 0.25
  const sameScore = cloneScore(same.world, same.derived, sameDay, B.k, y, season, talks).score
  const downScore = cloneScore(down.world, down.derived, downDay, B.k, y, season, talks).score
  near(sameScore - downScore, gap(zOwn), 'the cloneScore gap at his own z')
  assert.ok(downScore < sameScore, `cloneScore is lower in the down copy: ${downScore} against ${sameScore}`)

  // (5) joinChance is strictly lower in the down copy and equals Φ((place + level + wage + past + 1) / σ) at z = 0
  const sameJoin = joinChance(same.world, same.derived, sameDay, B.k, y)
  const downJoin = joinChance(down.world, down.derived, downDay, B.k, y)
  assert.ok(downJoin < sameJoin, `joinChance is strictly lower in the down copy: ${downJoin} against ${sameJoin}`)
  const chance = (p: typeof same0) => {
    const sd = Math.sqrt(WM97.tasteSeason * WM97.tasteSeason + WM97.tasteTalks * WM97.tasteTalks + (WM97.ambSd * (p.place + p.level)) ** 2)
    return phi((p.place + p.level + p.wage + p.past - WM97.refuseBelow) / sd)
  }
  near(sameJoin, chance(same0), 'joinChance in the same copy')
  near(downJoin, chance(down0), 'joinChance in the down copy')
}
