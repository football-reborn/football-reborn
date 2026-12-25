import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  buildPackIndex, createWorld, nameOf, openSession, playMatchday, recordSeason, retireClone, scorers, standings, startSeason, type CloneId,
} from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

test('recordSeason keeps the table, the user club and every clone tied on the most goals', () => {
  const s = openSession(pack, createWorld(pack, { seed: 'hi-rec', userClubId: pack.league.clubIds[6] }))
  startSeason(s)
  for (let md = 0; md < 3; md++) playMatchday(s)
  const rec = recordSeason(s)
  assert.equal(rec.season, 1)
  assert.equal(rec.userClubId, pack.league.clubIds[6])
  assert.deepEqual(rec.table.map((r) => r.clubId), standings(s.world).map((r) => r.clubId))
  const top = scorers(s.world)
  const tied = top.filter((t) => t.goals === top[0].goals).map((t) => t.cloneId)
  assert.deepEqual(rec.topScorers.map((t) => t.cloneId), tied)
  assert.deepEqual(s.world.history.seasons, [], 'recordSeason does not store the record')
})

test('retireClone copies the name, seasons and rows, so later changes to the clone leave the record as it was', () => {
  const w = createWorld(pack, { seed: 'hi-retire', userClubId: pack.league.clubIds[0] })
  const c = w.clones[5 as CloneId]
  c.seasons.push({ season: 1, clubId: c.clubId, starts: 30, goals: 4 })
  c.trophies.push({ season: 1, competition: 0 })
  const record = retireClone(c, 1)
  assert.deepEqual(record, { cloneId: c.id, dnaId: c.dnaId, name: c.name, birthSeason: c.birthSeason, retiredSeason: 1, seasons: c.seasons, trophies: c.trophies })
  c.seasons[0].goals = 99
  c.trophies.push({ season: 2, competition: 0 })
  c.name.generation = 9
  assert.equal(record.seasons[0].goals, 4)
  assert.equal(record.trophies.length, 1)
  assert.equal(record.name.generation, 1)
})

test('nameOf is null for an id that neither a living clone nor a record holds', () => {
  const w = createWorld(pack, { seed: 'hi-name', userClubId: pack.league.clubIds[0] })
  assert.equal(nameOf(w, 999999 as CloneId), null)
  assert.deepEqual(nameOf(w, 1 as CloneId), w.clones[1 as CloneId].name)
})
