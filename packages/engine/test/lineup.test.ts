import assert from 'node:assert/strict'
import { test } from 'node:test'

import { autoLineup, buildDerived, buildPackIndex, createWorld, openingLineups, validateLineup, worldHash } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

test('every opening lineup is legal and autoLineup reads the world without changing it', () => {
  const w = createWorld(pack, { seed: 'lineup', userClubId: pack.league.clubIds[0] })
  const d = buildDerived(w)
  const before = worldHash(w)
  const { means, lineups } = openingLineups(w, d)
  for (const club of pack.league.clubIds) {
    assert.deepEqual(validateLineup(w, club, lineups[club]), [])
    assert.deepEqual(autoLineup(w, d, club, means, { rotation: true }), lineups[club])
  }
  assert.equal(worldHash(w), before)
})

test('academy clones complete a lineup when injuries leave fewer than 11 eligible clones', () => {
  const w = createWorld(pack, { seed: 'short', userClubId: pack.league.clubIds[0] })
  const d = buildDerived(w)
  const club = pack.league.clubIds[0]
  const eligible = Object.values(w.clones).filter((c) => c.clubId === club && w.season - c.birthSeason >= 16)
  for (const c of eligible.slice(0, 16)) c.injuredFor = 4
  const means = { offence: 150, resistance: 150 }
  const l = autoLineup(w, d, club, means, { rotation: true })
  const academy = l.starters.filter((id) => w.season - w.clones[id].birthSeason < 16)
  assert.equal(academy.length, 2)
  assert.deepEqual(validateLineup(w, club, l), [])
  // A user lineup may take any fit academy clone for the open places, never one more.
  const benched = Object.values(w.clones).find((c) => c.clubId === club && w.season - c.birthSeason < 16 && !academy.includes(c.id))!.id
  assert.deepEqual(validateLineup(w, club, { ...l, starters: l.starters.map((id) => (id === academy[0] ? benched : id)) }), [])
  const adult = l.starters.findIndex((id) => !academy.includes(id))
  const extra = l.starters.map((id, i) => (i === adult ? benched : id))
  const lastKid = Math.max(...extra.map((id, i) => (academy.includes(id) || id === benched ? i : -1)))
  assert.deepEqual(validateLineup(w, club, { ...l, starters: extra }), [{ code: 'academy', cloneId: extra[lastKid], slotIndex: lastKid }])
  for (const c of Object.values(w.clones)) if (c.clubId === club) c.injuredFor = 4
  assert.throws(() => autoLineup(w, d, club, means, { rotation: true }), /fewer than 11/)
})

test('a captain named in a lineup must be one of its starters (WM-194)', () => {
  const w = createWorld(pack, { seed: 'lineup-captain', userClubId: pack.league.clubIds[0] })
  const d = buildDerived(w)
  const { lineups } = openingLineups(w, d)
  const club = pack.league.clubIds[0], l = lineups[club]
  assert.deepEqual(validateLineup(w, club, { ...l, captains: [l.starters[4]] }), [])
  const bench = Object.values(w.clones).find((c) => c.clubId === club && !l.starters.includes(c.id))!
  assert.deepEqual(validateLineup(w, club, { ...l, captains: [bench.id] }), [{ code: 'captain', cloneId: bench.id }])
})
