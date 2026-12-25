import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildPackIndex, createWorld, worldHash, type CloneId, type ClubId, type DnaId } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

test('createWorld gives 680 clones with ids 1…680 and the 20 league clubs in season 1', () => {
  const w = createWorld(pack, { seed: 'w', userClubId: pack.league.clubIds[3] })
  const ids = Object.keys(w.clones).map(Number)
  assert.deepEqual(ids, Array.from({ length: 680 }, (_, i) => i + 1))
  assert.equal(w.nextCloneId, 681)
  assert.deepEqual(Object.keys(w.clubs).map(Number), [...pack.league.clubIds])
  assert.equal(w.season, 1)
  assert.equal(w.userClubId, pack.league.clubIds[3])
  assert.equal(w.seed, 'w')
})

test('createWorld is a version-2 world of one league and one division of the 20 clubs, ranked by heritage (§19.1, WM-126)', () => {
  const w = createWorld(pack, { seed: 'w-div', userClubId: pack.league.clubIds[0] })
  const clubs = [...pack.league.clubIds].sort((a, b) => a - b)
  assert.equal(w.worldVersion, 2)
  assert.deepEqual(w.leagues, [{ clubIds: clubs }])
  assert.deepEqual(w.divisions, [{ clubIds: clubs }])
  assert.equal(w.seasonState.divisions.length, 1)
  const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
  const order = [...clubs].sort((a, b) => heritage(b) - heritage(a) || a - b)
  assert.deepEqual(order.map((k) => w.rank[k]), order.map((_, i) => i))
  assert.ok(new Set(clubs.map(heritage)).size > 1, 'the heritage tells the clubs apart')
})

test('createWorld names each clone as generation 1 of its DNA, with the DNA code, and counts one clone per DNA, coach clones included', () => {
  const w = createWorld(pack, { seed: 'w-names', userClubId: pack.league.clubIds[0] })
  const clones = Object.values(w.clones)
  for (const c of clones) {
    assert.equal(c.name.dnaCode, pack.personById.get(c.dnaId)!.dnaCode, `clone ${c.id}`)
    assert.equal(c.name.generation, 1, `clone ${c.id}`)
    assert.equal(c.name.firstName, 'Synthetic')
  }
  // The fixture's 19 coach clones (DEC-77) are counted with them, on DNA no player clone carries.
  const dnas = [...clones, ...Object.values(w.coaches!)].map((c) => c.dnaId)
  assert.deepEqual(Object.keys(w.bank.generations).map(Number).sort((a, b) => a - b), dnas.sort((a, b) => a - b))
  assert.ok(dnas.every((d) => w.bank.generations[d as DnaId] === 1))
})

test('the league teams are the fictional clubs of the test league, under their own ids', () => {
  const league = pack.pack.fictionalClubs.filter((c) => c.competition === pack.league.competition.id).map((c) => c.id)
  assert.equal(league.length, 20)
  assert.deepEqual([...pack.league.clubIds], league.sort((a, b) => a - b))
  const real = new Set(pack.pack.clubs.map((c) => c.id))
  assert.deepEqual(pack.league.clubIds.filter((id) => real.has(id)), [], 'no league team carries a real club id')
})

test('clubById resolves a world club id to its fictional club with its heritage', () => {
  const club = pack.clubById.get(pack.league.clubIds[0])!
  assert.equal(club.name, 'Fictum 1')
  assert.equal(club.heritage, pack.pack.players.filter((p) => club.originals.includes(p.club)).length)
})

test('createWorld rejects a fictional club outside the league', () => {
  const outside = pack.pack.fictionalClubs.find((c) => c.competition === undefined)!.id as ClubId
  assert.throws(() => createWorld(pack, { seed: 'w', userClubId: outside }), /unknown-club/)
})

test('createWorld rejects a real club id', () => {
  assert.throws(() => createWorld(pack, { seed: 'w', userClubId: pack.pack.clubs[0].id as ClubId }), /unknown-club/)
})

test('worldHash reads the world without changing it and sees a one-point attribute change', () => {
  const w = createWorld(pack, { seed: 'h', userClubId: pack.league.clubIds[0] })
  const before = worldHash(w)
  assert.equal(worldHash(w), before)
  const first = w.clones[1 as CloneId]
  assert.ok(first.potential instanceof Uint8Array)
  first.potential[0] += first.potential[0] < 255 ? 1 : -1
  assert.notEqual(worldHash(w), before)
})
