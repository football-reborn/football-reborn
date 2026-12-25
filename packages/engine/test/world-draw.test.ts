// The four-league world (WM-124, WM-125) and each club's ex-players (WM-144), on a synthetic pack with four areas.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { RuntimeFictionalClub, RuntimePack } from '@football-reborn/contract'
import {
  addClone, addExPlayers, areaOf, assertViewShape, buildPackIndex, drawWorld, emptyWorld, exPlayerCandidates, stream, worldDrawView, WM124, WM125, WM144,
  type ClubId, type DnaId, type Role,
} from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

// 50 clubs an area, heritage 0…9 by id, so each area holds 45 clubs with a legend and many ties.
const AREA_COUNTRIES = [['ITA', 'ESP'], ['ENG', 'FRA'], ['GER', 'SWE'], ['BRA', 'ARG']]
function fourAreaPack(): RuntimePack {
  const base = syntheticRuntimePack()
  const template = base.fictionalClubs[0]
  const fictionalClubs: RuntimeFictionalClub[] = []
  AREA_COUNTRIES.forEach((countries, area) => {
    for (let i = 0; i < 50; i++) {
      const id = 5000 + area * 100 + i
      fictionalClubs.push({ ...template, id, name: `Area ${area} club ${i}`, country: countries[i % 2], originals: [id - 4000, id - 3000], heritage: i % 10, competition: undefined })
    }
  })
  return { ...base, fictionalClubs }
}
const pack = buildPackIndex(fourAreaPack(), 'four-areas')
const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
const byHeritage = (ids: readonly ClubId[]) => [...ids].sort((a, b) => heritage(b) - heritage(a) || a - b)

test('areaOf puts a country in its WM-124 area and every other country in Novus Orbis', () => {
  assert.deepEqual(['ITA', 'MAR', 'ENG', 'LUX', 'GER', 'KAZ', 'BRA', 'USA', 'JPN'].map(areaOf), [0, 0, 1, 1, 2, 2, 3, 3, 3])
})

test('drawWorld gives each league 40 distinct clubs of its area, each with a legend, ascending (WM-124, WM-125)', () => {
  const shape = drawWorld(pack, stream('dw', 'world'))
  assert.equal(shape.leagues.length, WM124.leagues)
  shape.leagues.forEach((league, l) => {
    assert.equal(new Set(league.clubIds).size, WM125.clubs)
    assert.deepEqual(league.clubIds, [...league.clubIds].sort((a, b) => a - b))
    for (const k of league.clubIds) {
      assert.equal(areaOf(pack.clubById.get(k)!.country), l, `club ${k} in league ${l}`)
      assert.ok(heritage(k) > 0, `club ${k} has a legend`)
    }
  })
  assert.equal(new Set(shape.leagues.flatMap((v) => v.clubIds)).size, WM124.leagues * WM125.clubs)
})

test('drawWorld splits each league into its Liga Prima, the 20 with most heritage, and its Liga Secunda, ranked by heritage', () => {
  const shape = drawWorld(pack, stream('dw-split', 'world'))
  assert.equal(shape.divisions.length, 2 * WM124.leagues)
  shape.leagues.forEach((league, l) => {
    const order = byHeritage(league.clubIds)
    assert.deepEqual(shape.divisions[2 * l].clubIds, order.slice(0, WM125.division).sort((a, b) => a - b))
    assert.deepEqual(shape.divisions[2 * l + 1].clubIds, order.slice(WM125.division).sort((a, b) => a - b))
    assert.deepEqual(order.map((k) => shape.rank[k]), order.map((_, i) => i))
  })
})

test('drawWorld is the same for the same stream and draws other clubs for another', () => {
  const a = drawWorld(pack, stream('dw-a', 'world')), b = drawWorld(pack, stream('dw-a', 'world')), c = drawWorld(pack, stream('dw-c', 'world'))
  assert.deepEqual(a, b)
  assert.notDeepEqual(a.leagues, c.leagues)
})

test('drawWorld favours heritage: over many draws a club of heritage 9 enters more often than one of heritage 1', () => {
  const seen = new Map<ClubId, number>()
  for (let s = 0; s < 200; s++) for (const k of drawWorld(pack, stream(`dw-${s}`, 'world')).leagues[0].clubIds) seen.set(k, (seen.get(k) ?? 0) + 1)
  const mean = (h: number) => { const ks = [...pack.clubById.keys()].filter((k) => areaOf(pack.clubById.get(k)!.country) === 0 && heritage(k) === h); return ks.reduce((s, k) => s + (seen.get(k) ?? 0), 0) / ks.length }
  assert.ok(mean(9) > mean(1), `heritage 9 in ${mean(9)} draws, heritage 1 in ${mean(1)}`)
})

test('drawWorld refuses a pack whose area holds fewer than 40 clubs with a legend', () => {
  assert.throws(() => drawWorld(buildPackIndex(syntheticRuntimePack(), 'synthetic'), stream('x', 'world')), /pack-too-small/)
})

test('exPlayerCandidates gives each fictional club the people of the legends who played at one of its originals, ascending, once each', () => {
  const players = pack.pack.players
  const [p1, p2, p3] = [players[4], players[1], players[9]]
  // 1001 and 2001 are the two originals of fictional club 5001; 9999 is no club's original.
  const clubs = { almanacVersion: 1, sourceGeneratedAt: 'x', legends: { [p1.id]: [1001, 2001], [p2.id]: [2001, 9999], [p3.id]: [1102] } } as const
  const cand = exPlayerCandidates(pack, clubs as never)
  assert.deepEqual(cand.get(5001 as ClubId), [p1.person, p2.person].sort((a, b) => a - b))
  assert.deepEqual(cand.get(5102 as ClubId), [p3.person])
  assert.equal(cand.size, 2)
})

// A world of the four-area pack with a hand-made candidate list: the top club has more candidates than places, the second
// shares the top club's goalkeepers, the third has a goalkeeper already cloned.
function exPlayerWorld(seed: string) {
  const world = emptyWorld(pack, { seed, userClubId: 0 as ClubId, shape: drawWorld(pack, stream(seed, 'world')) })
  const order = byHeritage(world.divisions.flatMap((v) => v.clubIds))
  const ofRole = (r: Role, from: number, n: number) => pack.dnaIdsByRole[r].slice(from, from + n)
  const candidates = new Map<ClubId, DnaId[]>([
    [order[0], [...ofRole('P', 0, 5), ...ofRole('D', 0, 10), ...ofRole('M', 0, 10), ...ofRole('F', 0, 10)]],
    [order[1], [...ofRole('P', 0, 5), ...ofRole('D', 10, 3)]],
    [order[2], [...ofRole('P', 5, 2), ...ofRole('F', 10, 6)]],
  ])
  const before = addClone(world, pack, pack.dnaById.get(ofRole('P', 5, 1)[0])!, 25)
  return { world, order, candidates, before }
}

test('addExPlayers fills at most 2 GK, 6 DEF, 6 MID and 4 FW a club, all 18 when the candidates allow (WM-144)', () => {
  const { world, order, candidates } = exPlayerWorld('ex')
  addExPlayers(world, pack, candidates)
  const count = (club: ClubId) => {
    const by: Record<Role, number> = { P: 0, D: 0, M: 0, F: 0 }
    for (const c of Object.values(world.clones)) if (c.clubId === club) by[pack.dnaById.get(c.dnaId)!.role as Role]++
    return by
  }
  assert.deepEqual(count(order[0]), WM144.places)
  for (const club of order) for (const r of ['P', 'D', 'M', 'F'] as const) assert.ok(count(club)[r] <= WM144.places[r], `club ${club} ${r}`)
  // The second club's goalkeepers are the top club's: it takes the three the top club left, up to its two places.
  assert.equal(count(order[1]).P, 2)
  assert.equal(count(order[1]).D, 3)
})

test('addExPlayers takes no DNA with a living clone and no DNA twice, and leaves a place open when no candidate is free', () => {
  const { world, order, candidates, before } = exPlayerWorld('ex-living')
  const taken = addExPlayers(world, pack, candidates)
  const dnas = taken.map((id) => world.clones[id].dnaId)
  assert.equal(new Set(dnas).size, dnas.length)
  assert.ok(!dnas.includes(before.dnaId), 'the DNA cloned before is not taken again')
  const third = taken.filter((id) => world.clones[id].clubId === order[2]).map((id) => pack.dnaById.get(world.clones[id].dnaId)!.role)
  assert.deepEqual(third.filter((r) => r === 'P').length, 1, 'one goalkeeper free, one place left open')
  assert.deepEqual(third.filter((r) => r === 'F').length, 4)
})

test('addExPlayers gives each clone its club, no shirt and a WM-13 age, born in season 1 with ids in the order taken', () => {
  const { world, candidates } = exPlayerWorld('ex-clones')
  const first = world.nextCloneId
  const taken = addExPlayers(world, pack, candidates)
  assert.deepEqual(taken, Array.from({ length: taken.length }, (_, i) => first + i))
  for (const id of taken) {
    const c = world.clones[id]
    assert.ok(candidates.get(c.clubId!)!.includes(c.dnaId), `clone ${id} is an ex-player of its club`)
    assert.equal(c.shirt, null)
    const age = world.season - c.birthSeason
    assert.ok(age >= 18 && age <= 34, `clone ${id} aged ${age}`)
  }
})

test('addExPlayers is the same for the same seed and draws other ex-players for another', () => {
  const dnasOf = (seed: string) => { const { world, candidates } = exPlayerWorld(seed); return addExPlayers(world, pack, candidates).map((id) => world.clones[id].dnaId) }
  assert.deepEqual(dnasOf('ex-same'), dnasOf('ex-same'))
  // Same world shape, another seed for the ex-players' stream: the top club's 18 of its 35 differ.
  const { world: a, candidates } = exPlayerWorld('ex-same')
  const b = emptyWorld(pack, { seed: 'ex-other', userClubId: 0 as ClubId, shape: { leagues: a.leagues, divisions: a.divisions, rank: a.rank } })
  const pick = (w: typeof a) => addExPlayers(w, pack, candidates).map((id) => w.clones[id].dnaId)
  assert.notDeepEqual(pick(a), pick(b))
})

test('each club of the world draw carries its home kit\'s shirt and second colour for its crest, null without a kit', () => {
  const base = fourAreaPack()
  const fictionalClubs = base.fictionalClubs.map((c, i) => (i % 3 === 0 ? { ...c, kit: { shirt: '#c8102e', second: '#f2f2f2' } } : i % 3 === 1 ? { ...c, kit: { shirt: '#0b2a6f' } } : c))
  const index = buildPackIndex({ ...base, fictionalClubs }, 'four-areas-kits')
  const view = worldDrawView(index, 'g96-kits')
  assertViewShape(view)
  const rows = view.leagues.flatMap((l) => l.divisions.flatMap((d) => d.clubs))
  for (const row of rows) {
    const kit = index.clubById.get(row.clubId as ClubId)!.kit
    assert.equal(row.kitShirt, kit?.shirt ?? null, `club ${row.clubId}`)
    assert.equal(row.kitSecond, kit?.second ?? null, `club ${row.clubId}`)
  }
  assert.ok(rows.some((r) => r.kitSecond) && rows.some((r) => r.kitShirt && !r.kitSecond) && rows.some((r) => !r.kitShirt))
})
