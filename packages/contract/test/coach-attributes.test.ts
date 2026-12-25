// WM-226: a coach's seasons, and his developing and motivating as the runtime pack carries them.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildRuntimePack, careerYear, coachAttributes, spellSeasons, WM226, type AlmanacLegend, type ContentPack } from '../src/index.ts'
import { coachFixture, contentPackFixture } from './fixture.ts'

test('a spell counts its seasons by start year: none for a caretaker or without a start, `from` alone when to equals it, to 2025 when open', () => {
  assert.deepEqual(spellSeasons({ club: 1, from: 2005, to: 2009 }), [2005, 2006, 2007, 2008])
  assert.deepEqual(spellSeasons({ club: 1, from: 2015, to: 2015 }), [2015])
  assert.deepEqual(spellSeasons({ club: 1, from: 2003, to: 2004, caretaker: true }), [])
  assert.deepEqual(spellSeasons({ club: 1, to: 2000 }), [])
  assert.deepEqual(spellSeasons({ club: 1, from: 2024 }), [2024, WM226.lastSeason])
})

test('the share of young legend-seasons is pooled over every coach, so one young season lifts its coach to the clamp', () => {
  const { pack, almanac } = coachFixture('z')
  const attrs = coachAttributes(pack as ContentPack, almanac)
  assert.equal(attrs.get(6)!.develop, WM226.zMax)
  assert.equal(attrs.get(7)!.develop, 0)
  const zs = [...attrs.values()].filter((a) => a.career.legendSeasons > 0).map((a) => a.develop)
  assert.ok(Math.abs(zs.slice(0, 5).reduce((s, z) => s + z, 0) + 5 * 0.4472) < 1e-3)
})

test('every runtime coach carries develop, motivate and its career after its stars, then his style, discipline and reading, then his spells and honours, at runtime version 7', () => {
  const runtime = buildRuntimePack(contentPackFixture() as ContentPack)
  assert.equal(runtime.runtimeVersion, 7)
  // careerYear (WM-227) only for a coach with a dated spell; the honours only for one a trophy names
  for (const c of runtime.coaches) assert.deepEqual(Object.keys(c), ['id', 'person', 'stars', 'develop', 'motivate', 'career', ...(c.careerYear !== undefined ? ['careerYear'] : []), 'style', 'discipline', 'reading', 'spells', ...(c.honours ? ['honours'] : [])])
  assert.ok(runtime.coaches.some((c) => c.careerYear !== undefined) && runtime.coaches.some((c) => c.honours) && runtime.coaches.some((c) => !c.honours))
})

test('careerYear is the lower median start year of the spells\' seasons, caretaker and undated spells left out (WM-227)', () => {
  assert.equal(careerYear([{ from: 1950, to: 1953 }, { from: 1960, to: 1962 }]), 1952)
  assert.equal(careerYear([{ from: 1950, to: 1952 }, { from: 1990, to: 1990, caretaker: true }, { to: 2000 }]), 1950)
  assert.equal(careerYear([{ from: 2020 }]), 2022)
  assert.equal(careerYear([]), null)
  assert.equal(careerYear(undefined), null)
})

test('a stored row of developing or motivating stands for its z; the other coaches keep theirs', () => {
  const { pack, almanac } = coachFixture('z')
  const before = coachAttributes(pack as ContentPack, almanac)
  const rated = structuredClone(pack) as ContentPack
  const c = (rated.coaches as { id: number; characteristics?: unknown[] }[]).find((x) => x.id === 7)!
  c.characteristics = [...(c.characteristics ?? []), { kind: 'developing', level: -1, source: 'editor', quote: 'r' }, { kind: 'motivating', level: 2, source: 'editor', quote: 'r' }]
  const after = coachAttributes(rated, almanac)
  assert.equal(after.get(7)!.develop, -1)
  assert.equal(after.get(7)!.motivate, 2)
  for (const [id, a] of before) if (id !== 7) assert.deepEqual(after.get(id), a)
})

test('the developing z the data gives stops at WM226.developFloor (−1); +2 stays reachable and a stored row still stands for its z', () => {
  assert.equal(WM226.developFloor, -1)
  const { pack, almanac } = coachFixture('z')
  // ten more legends at coach 1's club in 2005/06, none of them young: his share of young legend-seasons reads z −1.17 unfloored
  for (let i = 0; i < 10; i++) {
    const id = 100 + i
    ;(pack.people as unknown[]).push({ ...(pack.people as Record<string, unknown>[])[1], id, dnaCode: `LX${String.fromCharCode(65 + i)}`, knownAs: `Legend X${i}`, birthYear: 1970 })
    ;(pack.players as unknown[]).push({ ...(pack.players as Record<string, unknown>[])[1], id, person: id })
    ;(almanac.legends as Map<number, AlmanacLegend>).set(id, { id, seasons: [{ club: 2, season: '2005/06', source: 'table' }], stays: [], national: [], awards: [] })
  }
  const attrs = coachAttributes(pack as ContentPack, almanac)
  assert.equal(attrs.get(1)!.develop, -1)
  assert.equal(attrs.get(6)!.develop, WM226.zMax)
  assert.ok(Math.abs(attrs.get(2)!.develop + 0.232) < 1e-3, 'the others keep their z')
  const rated = structuredClone(pack) as ContentPack
  ;(rated.coaches as { id: number; characteristics?: unknown[] }[]).find((x) => x.id === 1)!.characteristics = [{ kind: 'developing', level: -2, source: 'editor', quote: 'r' }]
  assert.equal(coachAttributes(rated, almanac).get(1)!.develop, -2)
})

test('the motivating z the data gives stops at WM226.motivateFloor (−1), as developing does; a stored row still stands for its z', () => {
  assert.equal(WM226.motivateFloor, -1)
  const { pack, almanac } = coachFixture('z')
  // coach 2 won nothing in his season at club 3, which won a trophy the season before: z −1.40 unfloored
  const attrs = coachAttributes(pack as ContentPack, almanac)
  assert.equal(attrs.get(2)!.motivate, -1)
  assert.ok(Math.abs(attrs.get(1)!.motivate - 0.5345) < 1e-4 && Math.abs(attrs.get(3)!.motivate - 0.8666) < 1e-4, 'the others keep their z')
  const rated = structuredClone(pack) as ContentPack
  ;(rated.coaches as { id: number; characteristics?: unknown[] }[]).find((x) => x.id === 2)!.characteristics = [{ kind: 'motivating', level: -2, source: 'editor', quote: 'r' }]
  assert.equal(coachAttributes(rated, almanac).get(2)!.motivate, -2)
})
