import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  CATEGORY_SLICE, NEUTRAL_TACTICS, WM191, buildDerived, buildPackIndex, chainMeans, createWorld, injure, minuteStream, openStream, openingLineups, pickBench,
  playMatch, stream,
} from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

test('an injury of 26 matchdays or more lowers the 10 physical potentials by 3% for good, a shorter one none (WM-191)', () => {
  const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
  const w = createWorld(pack, { seed: 'step', userClubId: pack.league.clubIds[0] })
  const c = Object.values(w.clones)[0]
  const [lo, hi] = CATEGORY_SLICE.physical
  const kept = Array.from(c.potential)
  injure(c, WM191.fromMatchdays - 1)
  assert.deepEqual(Array.from(c.potential), kept)
  injure(c, WM191.fromMatchdays)
  assert.equal(c.injuredFor, WM191.fromMatchdays)
  c.potential.forEach((v, k) => assert.equal(v, k >= lo && k < hi ? Math.round(kept[k] * (1 - WM191.step)) : kept[k], `attribute ${k}`))
})

test('a match result lists one scorer and one goal minute per goal, distinct injured clones and the lineups as played', () => {
  const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
  const w = createWorld(pack, { seed: 'match', userClubId: pack.league.clubIds[0] })
  const d = buildDerived(w)
  const { lineups } = openingLineups(w, d)
  const [h, a] = pack.league.clubIds
  const means = chainMeans(d, pack.league.clubIds.map((k) => lineups[k]))
  const side = (k: typeof h) => ({ lineup: lineups[k], bench: pickBench(w, d, k, lineups[k], 0), tactics: NEUTRAL_TACTICS, ai: true })
  for (let f = 0; f < 100; f++) {
    const r = playMatch({
      seed: w.seed, season: 1, fixture: { index: f, matchday: 1, homeId: h, awayId: a }, competition: 0, neutral: false, big: false,
      home: side(h), away: side(a), means, derived: d, world: w,
    })
    assert.equal(r.fixture, f)
    assert.equal(r.scorers.filter((s) => s.side === 'home').length, r.homeGoals)
    assert.equal(r.scorers.filter((s) => s.side === 'away').length, r.awayGoals)
    assert.equal(r.goalMinutes.length, r.scorers.length)
    assert.equal(new Set(r.injuries.map((i) => i.cloneId)).size, r.injuries.length)
    for (const i of r.injuries) assert.ok(i.matchdays >= 1)
    for (const s of ['home', 'away'] as const) assert.equal(r.ratings[s].length, 11 + r.substitutions.filter((x) => x.side === s).length)
    assert.deepEqual(r.lineups, { home: lineups[h], away: lineups[a] })
  }
})

test('a match draws its kick-off and each minute and added minute from a stream of its own (§6.3)', () => {
  const draws = (r: { next(): number }) => [r.next(), r.next(), r.next()]
  assert.deepEqual(draws(openStream('s', 2, 7)), draws(stream('s', 'match', 2, 7, 0)))
  assert.deepEqual(draws(minuteStream('s', 2, 7, 45, 1)), draws(stream('s', 'match', 2, 7, 45, 1)))
  const seen = new Set([openStream('s', 2, 7), minuteStream('s', 2, 7, 45, 0), minuteStream('s', 2, 7, 45, 1), minuteStream('s', 2, 7, 46, 0), minuteStream('s', 2, 8, 45, 1)]
    .map((r) => draws(r).join()))
  assert.equal(seen.size, 5)
})
