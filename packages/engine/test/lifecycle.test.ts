import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  ROLES, WM15, WM34, WM36, WM39, WM41, WM96, aiUpkeep, buildPackIndex, createWorld, currentAttributes, demand, draftScore, entryDraft, freeAgents, openSession,
  recordSeason, retireProbability, rollover, scaleToRoom, seasonPoint, setClub, squadProblems, wageRoomK, type CloneId, type EngineEvent, type Session,
} from '../src/index.ts'
import { clubsChanged } from '../src/club-index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const fresh = (seed: string): Session => openSession(pack, createWorld(pack, { seed, userClubId: pack.league.clubIds[0] }))

test('retireProbability reads the role table of WM-36 at the age minus the longevity shift, never before 30, below 1 for good', () => {
  const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-12, `${a} against ${b}`)
  close(retireProbability(29, 'F'), 0)
  close(retireProbability(29, 'F', -3), 0)
  close(retireProbability(33, 'M'), WM36.outfieldPct[33] / 100)
  close(retireProbability(33, 'P'), WM36.goalkeeperPct[33] / 100)
  close(retireProbability(31, 'D', 3), 0)
  close(retireProbability(33, 'D', 3), WM36.outfieldPct[30] / 100)
  close(retireProbability(34, 'D', -2.5), (WM36.outfieldPct[36] + WM36.outfieldPct[37]) / 200)
  close(retireProbability(50, 'D'), 0.95)
  close(retireProbability(70, 'P', -3), 0.95)
})

test('rollover moves to season 2 and rebuilds Derived at season point 2 for every living clone', () => {
  const s = fresh('lc-roll')
  s.world.history.seasons.push(recordSeason(s))
  rollover(s)
  assert.equal(s.world.season, 2)
  assert.equal(seasonPoint(s.world), 2)
  assert.equal(s.derived.point, 2)
  assert.deepEqual([...s.derived.clones.keys()].sort((a, b) => a - b), Object.keys(s.world.clones).map(Number))
  for (const [id, d] of s.derived.clones) assert.deepEqual(d.current, currentAttributes(s.world.clones[id], 2), `clone ${id}`)
  assert.equal(s.world.history.lastRollover?.season, 1)
})

test('rollover keeps a record for every clone that retired and for no survivor', () => {
  const s = fresh('lc-records')
  s.world.history.seasons.push(recordSeason(s))
  rollover(s)
  const retired = s.world.history.lastRollover!.retired.map((r) => r.cloneId).sort((a, b) => a - b)
  assert.ok(retired.length > 0)
  assert.deepEqual(Object.keys(s.world.history.retired).map(Number).sort((a, b) => a - b), retired)
  for (const id of retired) assert.equal(s.world.history.retired[id].retiredSeason, 1)
})

test('aiUpkeep signs the free agents a club needs and releases above 30, and a released clone gives its number up', () => {
  const s = fresh('lc-upkeep')
  const w = s.world
  const [short, long] = pack.league.clubIds.slice(1, 3)
  const eligible = (k: number) => Object.values(w.clones).filter((c) => c.clubId === k && w.season - c.birthSeason >= WM39.eligibleAge)
  for (const c of eligible(short).filter((c) => c.role === 'P')) c.clubId = null
  for (const [i, c] of freeAgents(w).slice(0, 9).entries()) {
    c.clubId = long
    c.shirt = 60 + i
  }
  clubsChanged(w)   // clones moved by hand
  assert.ok(squadProblems(w, short).length > 0 && squadProblems(w, long).length > 0)
  aiUpkeep(s, short)
  const atLong = eligible(long).map((c) => c.id)
  aiUpkeep(s, long)
  assert.deepEqual(squadProblems(w, short), [])
  assert.deepEqual(squadProblems(w, long), [])
  assert.equal(eligible(long).length, WM41.max)
  const released = atLong.filter((id) => w.clones[id].clubId === null)
  assert.ok(released.length > 0)
  for (const id of released) assert.equal(w.clones[id].shirt, null, `released clone ${id}`)
})

test('scaleToRoom brings a club with a negative wage room to about 0 by one factor and leaves a club with room as it is (WM-85)', () => {
  const s = fresh('lc-scale')
  const w = s.world
  const [tight, easy] = pack.league.clubIds.slice(1, 3)
  const senior = (k: number) => Object.values(w.clones).flatMap((c) => (c.clubId === k && c.contract && !c.contract.academy ? [c.contract] : []))
  for (const c of senior(tight)) c.wageK *= 4
  const room = wageRoomK(w, tight), wages = senior(tight).map((c) => c.wageK), bill = wages.reduce((t, x) => t + x, 0)
  assert.ok(room < 0, `club ${tight}'s room ${room}`)
  const f = (room + WM34.matchdays * bill) / (WM34.matchdays * bill)
  scaleToRoom(w, tight, senior(tight))
  assert.deepEqual(senior(tight).map((c) => c.wageK), wages.map((x) => Math.max(WM96.min, Math.floor(x * f))))
  assert.ok(wageRoomK(w, tight) >= -1e-6 || senior(tight).some((c) => c.wageK === WM96.min), `room ${wageRoomK(w, tight)}`)
  assert.ok(wageRoomK(w, tight) < WM34.matchdays * wages.length, `room ${wageRoomK(w, tight)} is about 0`)
  for (const c of senior(easy)) c.wageK = WM96.min
  const before = senior(easy).map((c) => c.wageK)
  assert.ok(wageRoomK(w, easy) >= 0)
  scaleToRoom(w, easy, senior(easy))
  assert.deepEqual(senior(easy).map((c) => c.wageK), before)
})

test('entryDraft takes only free agents whose demand fits the wage room left for each pick, at demand, and fills WM-41 with the cheapest (WM-128)', () => {
  const s = fresh('lc-entry')
  const w = s.world
  const [fit, broke] = pack.league.clubIds.slice(1, 3)
  for (const c of Object.values(w.clones).filter((x) => x.clubId === fit || x.clubId === broke)) { setClub(w, c, null); c.contract = null }
  const asked = new Map(freeAgents(w).map((c) => [c.id, demand(w, s.derived, c.id)]))
  const wages = [...asked.values()].map((d) => d.wageK).sort((a, b) => b - a)
  // fit's room pays 25 picks at the 10th highest demand, so the best free agents do not fit; broke's room is 0, so none does
  for (const [k, revenueK] of [[fit, (25 * WM34.matchdays * wages[9]) / 0.68], [broke, 0]] as const) Object.assign(w.clubs[k].finance, { budgetK: 0, expectedRevenueK: revenueK })
  const room0 = new Map([fit, broke].map((k) => [k, wageRoomK(w, k)]))
  assert.ok(room0.get(fit)! > 0 && room0.get(broke) === 0)
  const pool = new Set(asked.keys())
  const events = entryDraft(s, [fit, broke]).filter((e): e is Extract<EngineEvent, { type: 'entry-drafted' }> => e.type === 'entry-drafted')
  for (const e of events) {
    const d = asked.get(e.cloneId)!
    assert.deepEqual(w.clones[e.cloneId].contract, { wageK: d.wageK, untilSeason: w.season + d.years - 1, academy: false }, `pick ${e.cloneId} at its demand`)
    assert.equal(w.clones[e.cloneId].clubId, e.clubId)
  }
  const score = (id: CloneId) => draftScore(w, s.derived, id)
  const count = { P: 0, D: 0, M: 0, F: 0 }
  let room = room0.get(fit)!, passedOver = 0
  for (const e of events) {
    if (e.clubId !== fit) { pool.delete(e.cloneId); continue }
    const left = 25 - ROLES.reduce((t, r) => t + count[r], 0), role = w.clones[e.cloneId].role
    const wage = asked.get(e.cloneId)!.wageK
    assert.ok(WM34.matchdays * wage * left <= room, `pick ${e.cloneId}: 38 × ${wage} × ${left} within ${room}`)
    passedOver += [...pool].filter((id) => count[w.clones[id].role] < WM15.quota[w.clones[id].role] && score(id) > score(e.cloneId)).length
    count[role]++
    room -= WM34.matchdays * wage
    pool.delete(e.cloneId)
  }
  assert.deepEqual(count, WM15.quota, 'fit drafts its WM-15 quota')
  assert.ok(room >= 0 && Math.abs(room - wageRoomK(w, fit)) < 1e-6, `fit enters with a room of ${room}`)
  assert.ok(passedOver > 0, 'some free agent with a higher draftScore did not fit')
  const mine = events.filter((e) => e.clubId === broke)
  assert.ok(mine.length > 0 && mine.every((e) => e.round > Math.max(...events.filter((x) => x.clubId === fit).map((x) => x.round))), 'broke signs only after the snake')
  const held = ROLES.map((r) => mine.filter((e) => w.clones[e.cloneId].role === r).length)
  ROLES.forEach((r, i) => assert.ok(held[i] >= WM41.roleMin[r] && held[i] <= WM15.quota[r], `broke holds ${held[i]} of role ${r}`))
  assert.equal(mine.length, WM41.min, 'broke holds the 22')
  for (const e of mine) {
    const c = w.clones[e.cloneId], wage = asked.get(c.id)!.wageK
    for (const q of freeAgents(w).filter((x) => x.role === c.role)) {
      const other = asked.get(q.id)!.wageK
      assert.ok(wage < other || (wage === other && c.id < q.id), `broke's ${c.id} (${wage}k) is not cheaper than free agent ${q.id} (${other}k)`)
    }
  }
})
