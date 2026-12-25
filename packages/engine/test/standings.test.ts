import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildPackIndex, createWorld, openSession, playMatchday, schedule, scorers, standings, startSeason } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

test('before any match every row is zero and scorers is empty', () => {
  const w = createWorld(pack, { seed: 'st-empty', userClubId: pack.league.clubIds[0] })
  const table = standings(w)
  assert.equal(table.length, 20)
  assert.ok(table.every((r) => r.played === 0 && r.points === 0 && r.goalsFor === 0 && r.goalsAgainst === 0))
  assert.deepEqual(scorers(w), [])
})

test('standings up to a matchday counts only the matches of matchdays up to it', () => {
  const s = openSession(pack, createWorld(pack, { seed: 'st-upto', userClubId: pack.league.clubIds[0] }))
  startSeason(s)
  for (let md = 1; md <= 3; md++) playMatchday(s)
  assert.ok(standings(s.world, 2).every((r) => r.played === 2))
  assert.ok(standings(s.world).every((r) => r.played === 3))
  const fx = schedule(s.world.seasonState.divisions[0].positions)
  const goals = s.world.seasonState.divisions[0].results.slice(0, 20).reduce((t, r, i) => t + (fx[i].matchday <= 2 ? r!.homeGoals + r!.awayGoals : 0), 0)
  assert.equal(standings(s.world, 2).reduce((t, r) => t + r.goalsFor, 0), goals)
})
