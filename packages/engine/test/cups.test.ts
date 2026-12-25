// The cups' pure parts (WM-131, WM-132, WM-34): the ids of the six cups, a group's circle method and the half-week recovery.
// The draws and the matches are the CUP- rows of specs/cups.tsv.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  CUPS, FIRST_CUP, WM79, continentalPlaces, createClone, cupCompetition, cupGroupFixtures, cupOfCompetition, leagueCupPlan, openCups, recoverHalfWeek, recoverMatchday, recoveryRate, roundRobin, schedule,
  type CloneId, type ClubId, type World,
} from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

test('competitions 8–11 are the league cups of leagues 0–3, 12 Calix Victorum and 13 Calix Bellatorum', () => {
  const ks = Array.from({ length: CUPS }, (_, i) => FIRST_CUP + i)
  assert.deepEqual(ks.map(cupOfCompetition), [0, 1, 2, 3].map((league) => ({ kind: 'league', league })).concat([0, 1].map((cup) => ({ kind: 'continental', cup }) as never)))
  for (const k of ks) assert.equal(cupCompetition(cupOfCompetition(k)), k)
})

test('the 20-club fixture, one league, opens no cup (WM-131, WM-248)', () => {
  const world = { leagues: [{}], seasonState: {} } as unknown as World
  openCups(world)
  assert.equal(world.seasonState.cups, undefined)
})

test('a league cup of 40 clubs plays every date from a preliminary round of 16; one of 20 skips the last-32 date (WM-131, WM-248)', () => {
  assert.deepEqual(leagueCupPlan(40), { byes: 24, dates: [0, 1, 2, 3, 4, 5] })
  assert.deepEqual(leagueCupPlan(20), { byes: 12, dates: [0, 2, 3, 4, 5] })
  assert.deepEqual(leagueCupPlan(16), { byes: 16, dates: [2, 3, 4, 5] })
})

test('each Liga Prima sends 2 clubs to a continental cup with three or four leagues and 4 with two (WM-248)', () => {
  assert.deepEqual([2, 3, 4].map(continentalPlaces), [4, 2, 2])
})

test('a group of three plays each pair once at each ground over 6 dates, each club sitting out 2 (WM-248)', () => {
  const ids = [9, 4, 6] as ClubId[]
  const fx = cupGroupFixtures({ clubIds: ids, results: [] })
  assert.equal(fx.length, 6)
  assert.deepEqual(fx.map((f) => f.index), [0, 1, 2, 3, 4, 5])
  assert.equal(new Set(fx.map((f) => `${f.homeId}-${f.awayId}`)).size, 6)
  assert.deepEqual(fx.map((f) => f.matchday), [1, 2, 3, 4, 5, 6])
  for (const k of ids) assert.equal(fx.filter((f) => f.homeId === k || f.awayId === k).length, 4)
})

test('a group of four plays each pair once at each ground over 6 matchdays, 2 matches a matchday', () => {
  const ids = [7, 3, 11, 5] as ClubId[]
  const fx = roundRobin(ids)
  assert.equal(fx.length, 12)
  assert.deepEqual(fx.map((f) => f.index), Array.from({ length: 12 }, (_, i) => i))
  for (let md = 1; md <= 6; md++) {
    const clubs = fx.filter((f) => f.matchday === md).flatMap((f) => [f.homeId, f.awayId])
    assert.deepEqual([...clubs].sort((a, b) => a - b), [...ids].sort((a, b) => a - b), `matchday ${md}`)
  }
  assert.equal(new Set(fx.map((f) => `${f.homeId}-${f.awayId}`)).size, 12)
  // The first round: position i against 3 − i at home, as WM-34 pairs 20 positions.
  assert.deepEqual(fx.slice(0, 2).map((f) => [f.homeId, f.awayId]), [[7, 5], [3, 11]])
  assert.throws(() => roundRobin([1, 2, 3] as ClubId[]))
  const twenty = Array.from({ length: 20 }, (_, i) => (i * 7) % 20 + 1) as ClubId[]
  assert.deepEqual(schedule(twenty), roundRobin(twenty))
})

test('two half-weeks recover what one week does (WM-132), only for the clones of the clubs given', () => {
  const pack = syntheticRuntimePack()
  const clones = [0, 1, 2].map((i) => {
    const c = createClone(pack.players[300 + i], { id: (i + 1) as CloneId, birthSeason: -28 - 3 * i, clubId: i < 2 ? (i + 1) as ClubId : null, seed: 'cup', name: { firstName: 'Test', dnaCode: 'TST', generation: 1 } })
    c.condition = 40 + 10 * i
    return c
  })
  const world = { season: 1, clones: Object.fromEntries(clones.map((c) => [c.id, c])) } as unknown as World
  const before = clones.map((c) => c.condition)
  recoverHalfWeek(world, new Set([1 as ClubId]))
  const h = 1 - Math.sqrt(1 - recoveryRate(clones[0], 1))
  assert.equal(clones[0].condition, before[0] + h * (WM79.max - before[0]))
  assert.deepEqual(clones.slice(1).map((c) => c.condition), before.slice(1), 'clones of other clubs and free agents wait')
  recoverHalfWeek(world, new Set([1 as ClubId]))
  const week = before[0] + recoveryRate(clones[0], 1) * (WM79.max - before[0])
  assert.ok(Math.abs(clones[0].condition - week) < 1e-9, `${clones[0].condition} after two half-weeks, ${week} after a week`)
  recoverMatchday(world, new Set([1 as ClubId]))
  assert.ok(Math.abs(clones[0].condition - week) < 1e-9, 'recoverMatchday leaves the excepted clubs alone')
  assert.equal(clones[1].condition, before[1] + recoveryRate(clones[1], 1) * (WM79.max - before[1]))
  assert.equal(clones[2].condition, before[2] + recoveryRate(clones[2], 1) * (WM79.max - before[2]))
})
