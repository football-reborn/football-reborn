import assert from 'node:assert/strict'
import { test } from 'node:test'

import { WM195, buildPackIndex, createWorld, learnsAt, nextMatchday, openSession, playMatchday, schedule, startSeason, type Session } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const session = (seed: string): Session => openSession(pack, createWorld(pack, { seed, userClubId: pack.league.clubIds[0] }))

test('playMatchday refuses to run before startSeason and after the last matchday', () => {
  const s = session('se-guard')
  assert.throws(() => playMatchday(s), /startSeason/)
  startSeason(s)
  for (let md = 1; md <= 38; md++) { assert.equal(nextMatchday(s.world), md); playMatchday(s) }
  assert.equal(nextMatchday(s.world), null)
  assert.throws(() => playMatchday(s), /season is over/)
})

test('a season gives each club 11 starts per matchday and one injury event per new injury', () => {
  const s = session('se-season')
  startSeason(s)
  let injuries = 0
  for (let md = 1; md <= 38; md++) {
    const events = playMatchday(s)
    const played = events.find((e) => e.type === 'matchday-played')
    assert.deepEqual(played, { type: 'matchday-played', season: 1, matchday: md, division: 0, fixtures: schedule(s.world.seasonState.divisions[0].positions).filter((f) => f.matchday === md).map((f) => f.index) })
    injuries += events.filter((e) => e.type === 'injury').length
  }
  const match = s.world.seasonState.divisions[0].results.reduce((t, r) => t + r!.injuries.length, 0)
  assert.equal(injuries, match + s.world.seasonState.trainingInjuries.length)
  for (const k of pack.league.clubIds) {
    const starts = Object.values(s.world.clones).filter((c) => c.clubId === k).reduce((t, c) => t + c.seasonStats.starts, 0)
    assert.equal(starts, 11 * 38)
  }
})

test('a matchday adds the minutes each outfield clone played on a slot it learns, and counts the matches of a clone new at its club (WM-193, WM-195)', () => {
  const s = session('se-learn')
  startSeason(s)
  const clones = Object.values(s.world.clones)
  const fresh = clones.filter((c) => c.clubId !== null).slice(0, 40)
  fresh.forEach((c, k) => { c.clubMatches = k % 2 ? 0 : WM195.matches - 1 })
  for (let md = 1; md <= 3; md++) playMatchday(s)
  for (const c of clones) {
    for (const [slot, v] of Object.entries(c.learned)) {
      assert.ok(learnsAt(c, slot as never), `${c.id} learns nothing on ${slot}`)
      assert.ok(v! > 0 && v! <= 170, 'a value learned on 0–255, never above Accomplished')
    }
    if (!fresh.includes(c)) assert.equal(c.clubMatches, null, 'a clone with no signing counts nothing')
  }
  for (const c of fresh) assert.ok(c.clubMatches! <= WM195.matches)
  assert.ok(fresh.some((c, k) => k % 2 === 1 && c.clubMatches! > 0), 'a clone new at its club counts the matches it plays')
  assert.ok(fresh.every((c, k) => k % 2 === 1 || c.clubMatches! >= WM195.matches - 1))
  assert.ok(clones.some((c) => Object.keys(c.learned).length > 0), 'some clone learns a slot')
})

test('a matchday sends the attendance of the user\'s home league match, as its ledger counts it and never above its seats (WM-101, WM-105)', () => {
  const s = session('se-attendance')
  startSeason(s)
  const user = s.world.userClubId!
  let home = 0
  for (let md = 1; md <= 38; md++) {
    const before = s.world.clubs[user].finance.season.attendance
    const fixture = schedule(s.world.seasonState.divisions[0].positions).find((f) => f.matchday === md && (f.homeId === user || f.awayId === user))!
    const gates = playMatchday(s).filter((e) => e.type === 'attendance')
    if (fixture.homeId !== user) { assert.deepEqual(gates, [], `matchday ${md}`); continue }
    home++
    const attendance = s.world.clubs[user].finance.season.attendance - before
    assert.deepEqual(gates, [{ type: 'attendance', fixture: fixture.index, clubId: user, attendance, capacity: s.world.clubs[user].capacity }])
    assert.ok(attendance > 0 && attendance <= s.world.clubs[user].capacity)
  }
  assert.equal(home, 19)
})
