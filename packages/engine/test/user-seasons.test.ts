// G418: the user's seasons by the managers he had, and the query's registration and view shape.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  assertViewShape, buildPackIndex, createCareer, runQuery,
  type CoachRecord, type Session, type UserSeasonsView,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const club = pack.league.clubIds[0]

function fresh(): Session {
  const s = createCareer(pack, { seed: 'user-seasons', userClubId: pack.league.clubIds[2], ...testUser(pack) })
  assert.ok(s && !('error' in s), 'career created')
  return s
}

function retired(s: Session, retiredSeason: number, user: boolean, seasons: CoachRecord['seasons']): CoachRecord {
  const um = s.world.userManager!
  return { dnaId: um.dnaId, name: um.name, birthSeason: um.birthSeason, retiredSeason, user, seasons, trophies: [] }
}

const viewOf = (s: Session): UserSeasonsView => {
  const view = runQuery(s, { type: 'user-seasons' })
  assertViewShape(view)
  return view as UserSeasonsView
}

test('the manager at work comes first: his seasons newest first, trophies counted and the best finish by tier then place', () => {
  const s = fresh()
  // a second division makes the world a two-tier one, so division 0 is the top tier and division 1 the second
  s.world.divisions.push({ clubIds: [] })
  const um = s.world.userManager!
  um.seasons = [
    { season: 1, clubId: club, place: 5, division: 0 },
    { season: 2, clubId: club, place: 2, division: 0 },
    { season: 3, clubId: club, place: 1, division: 1 },
  ]
  um.trophies = [{ season: 3, competition: 8 }, { season: 1, competition: 8 }]
  const view = viewOf(s)
  assert.equal(view.managers.length, 1)
  const m = view.managers[0]
  assert.equal(m.retiredSeason, null)
  assert.deepEqual(m.seasons.map((x) => x.season), [3, 2, 1])
  assert.deepEqual(m.seasons.map((x) => x.trophies), [[8], [], [8]])
  assert.equal(m.trophies, 2)
  assert.deepEqual(m.best, { place: 2, division: 0 })
  assert.equal(m.name.dnaName, pack.personById.get(um.dnaId)?.knownAs ?? null)
})

test('the user\'s retired managers follow newest first, without other coaches or managers with no season', () => {
  const s = fresh()
  const um = s.world.userManager!
  um.seasons = [{ season: 1, clubId: club, place: 1, division: 0 }]
  s.world.history.retiredCoaches = [
    retired(s, 4, true, [{ season: 3, clubId: club, place: 4, division: 0 }]),
    retired(s, 5, false, [{ season: 4, clubId: club, place: 1, division: 0 }]),
    retired(s, 6, true, []),
    retired(s, 7, true, [{ season: 6, clubId: club, place: 2, division: 1 }]),
  ]
  const view = viewOf(s)
  assert.deepEqual(view.managers.map((m) => m.retiredSeason), [null, 7, 4])
  assert.deepEqual(view.managers[1].seasons.map((x) => x.season), [6])
  assert.deepEqual(view.managers[1].best, { place: 2, division: 1 })
})

test('without a club the user still sees his retired managers', () => {
  const s = fresh()
  const r = retired(s, 5, true, [{ season: 4, clubId: club, place: 3, division: 0 }])
  s.world.userManager = null
  s.world.userClubId = null
  s.world.history.retiredCoaches = [r]
  const view = viewOf(s)
  assert.deepEqual(view.managers.map((m) => m.retiredSeason), [5])
  assert.equal(view.managers[0].trophies, 0)
})

test('no finished season gives an empty list, and best needs both a place and a division', () => {
  const empty = fresh()
  empty.world.userManager!.seasons = []
  empty.world.history.retiredCoaches = []
  assert.deepEqual(viewOf(empty).managers, [])

  const s = fresh()
  s.world.userManager!.seasons = [
    { season: 2, clubId: club, place: 1 },
    { season: 1, clubId: club, division: 0 },
  ]
  const view = viewOf(s)
  assert.equal(view.managers.length, 1)
  assert.equal(view.managers[0].best, null)
  assert.deepEqual(view.managers[0].seasons.map((x) => [x.place, x.division]), [[1, null], [null, 0]])
})
