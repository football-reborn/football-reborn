// WM-135: the job offers of a career without a club (CAR-073). The 20-club fixture after the draft, in its second season
// after ten league matchdays: only the clubs in trouble are offered, the leader (nearest the user's reputation, but top 3)
// is not, fewer than three candidates gives fewer offers, and with no candidate one fallback offer is drawn.
import assert from 'node:assert/strict'

import {
  WM134, WM286, applyCommand, boardOf, createCareer, drawOffers, fixtureList, levelReached, managerReputation, objectivePlace,
  sackThreshold, standings,
  type ClubId, type FixtureIndex, type MatchResult, type Session, type World,
} from '../src/index.ts'
import { pack as fixturePack } from './codec-rows.ts'
import { testCoach } from './synthetic-pack.ts'

const resultOf = (fixture: FixtureIndex, homeGoals: number, awayGoals: number): MatchResult => ({
  fixture, homeGoals, awayGoals, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
  lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } },
  substitutions: [], cards: [], added: [0, 0], shootout: false,
})

function fixtureCareer(seed: string): Session {
  // the third club of the fixture ends in the bottom three after ten home wins, so the user's old club is one of them
  const created = createCareer(fixturePack, { seed, userClubId: fixturePack.league.clubIds[2], coach: testCoach(fixturePack) })
  assert.ok(!('error' in created), JSON.stringify(created))
  const s = created as Session
  const r = applyCommand(s, { type: 'auto-complete-draft' })
  assert.ok(r.ok, JSON.stringify(r.ok ? '' : r.rejection))
  return s
}

function reviewOf(world: World, k: ClubId, objective: 0 | 1 | 2 | 3, reached: 0 | 1 | 2 | 3 | 4, confidence: number): void {
  const b = boardOf(world, k)!
  b.objectives = { ...b.objectives, season: 2, league: objective, cup: null }
  b.confidence = confidence
  b.review = { season: 1, reached, objective, delta: 0, confidence }
}

/** Ten league matchdays of home wins, the boards as season 1's review left them, the user without a club. */
function winterWorld(seed: string): { s: Session; table: ClubId[]; oldClub: ClubId } {
  const s = fixtureCareer(seed)
  const world = s.world
  const oldClub = world.userClubId!
  world.season = 2
  for (const f of fixtureList(world, 0)) if (f.matchday <= 10) world.seasonState.divisions[0].results[f.index] = resultOf(f.index, 1, 0)
  const table = standings(world, Infinity, 0).map((r) => r.clubId)
  assert.ok(table.slice(-3).includes(oldClub), "the user's old club is in the bottom three")
  world.userClubId = null
  world.noClub = { league: 0, offers: [] }
  boardOf(world, oldClub)!.sacked.push({ coachId: null, season: 2 })
  for (const k of table) {
    const place = table.indexOf(k) + 1
    const reached = levelReached(place, table.length)
    reviewOf(world, k, Math.min(3, reached) as 0 | 1 | 2 | 3, reached, 250)
  }
  return { s, table, oldClub }
}

export function car073(): void {
  const { s, table, oldClub } = winterWorld('car-073')
  const world = s.world
  const leader = table[0]
  const bottom = table.slice(-3).filter((k) => k !== oldClub)
  // the leader is nearest the user's reputation and has the title objective missed, but is top 3
  world.userManager!.reputation = world.clubs[leader].popularity
  reviewOf(world, leader, 0, 1, 250)
  assert.equal(standings(world, Infinity, 0)[0].clubId, leader, 'the leader is first')

  // the bottom three are in trouble, and one more club outside the top 3 with its title objective missed
  const extra = table.slice(3, 17).find((k) => k !== oldClub && !bottom.includes(k))!
  reviewOf(world, extra, 0, 1, 250)
  const trouble = [...bottom, extra]
  assert.equal(drawOffers(world, 1, fixturePack).length, WM134.offers, 'up to 3 offers are drawn')
  const first = world.noClub!.offers.map((o) => o.clubId)
  assert.equal(first.length, 3)
  assert.ok(first.every((k) => trouble.includes(k)), `only trouble clubs are offered: ${JSON.stringify(first)}`)
  assert.ok(!first.includes(leader), 'the top-3 leader is not offered')
  assert.ok(!first.includes(oldClub), 'the club that sacked the user is not offered')
  assert.deepEqual(world.noClub!.offers.map((o) => o.offerId), [15, 16, 17])
  world.noClub!.offers = []

  // the extra club met its objective: only the two bottom clubs left are in trouble, so two offers are drawn
  const placeExtra = table.indexOf(extra) + 1
  reviewOf(world, extra, levelReached(placeExtra, table.length) as 0 | 1 | 2 | 3, levelReached(placeExtra, table.length), 250)
  assert.equal(drawOffers(world, 1, fixturePack).length, 2, 'fewer than 3 candidates gives fewer offers')
  const two = world.noClub!.offers.map((o) => o.clubId)
  assert.ok(two.every((k) => bottom.includes(k)), JSON.stringify(two))
  assert.deepEqual(world.noClub!.offers.map((o) => o.offerId), [15, 16])
  world.noClub!.offers = []

  // in the summer window with no club in trouble: one fallback offer goes to the smallest confidence less threshold
  for (const k of bottom) delete boardOf(world, k)!.review
  for (const k of table) if (k !== oldClub && k !== leader && k !== extra && !bottom.includes(k)) {
    const place = table.indexOf(k) + 1
    const reached = levelReached(place, table.length)
    reviewOf(world, k, reached as 0 | 1 | 2 | 3, reached, 250)
  }
  reviewOf(world, leader, 2, 0, 1)   // beat its objective: not in trouble whatever its confidence
  reviewOf(world, extra, levelReached(placeExtra, table.length) as 0 | 1 | 2 | 3, levelReached(placeExtra, table.length), 250)
  const target = table.slice(3, 17).find((k) => k !== oldClub && k !== extra && !bottom.includes(k))!
  const placeTarget = table.indexOf(target) + 1
  const threshold = sackThreshold(managerReputation(world, target) ?? 0, world.clubs[target].popularity)
  reviewOf(world, target, 3, 2, threshold + WM286.worried)
  delete boardOf(world, target)!.review   // no review: neither in trouble nor doing well
  assert.ok(placeTarget >= 4 && placeTarget <= objectivePlace(3, table.length), 'the target is not top 3 or below its objective place')
  assert.equal(drawOffers(world, 0, fixturePack).length, 1, 'no club in trouble gives one fallback offer')
  assert.equal(world.noClub!.offers.length, 1)
  assert.equal(world.noClub!.offers[0].clubId, target, 'the fallback is the club with the smallest confidence less threshold')
  assert.equal(world.noClub!.offers[0].offerId, 12)
}
