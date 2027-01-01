// New Career's world (runtime-design §19.6): the `world-draw` view page 300 reads lists the four leagues' 160 clubs in 8 divisions
// of 20, each club with its heritage, its popularity in stars and its seats as it enters the world (WM-104, WM-105, WM-315, P7); the same
// seed answers the same world and another seed another. Page 150's `coaches` view gives every coach the formation his clone plays
// on the seed and his characteristics.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { toStars } from '@football-reborn/contract'
import { FULL_WORLD, capacityOf, eraFormations, heritagePct, startPopularity, weightedHeritage } from '@football-reborn/engine'

import type { CoachListView, WorldDrawView } from '../src/worker/protocol.ts'
import { fixtureHost, fourAreaPack, resultOf, syntheticPack } from './fixture.ts'

async function drawOf(seed: string, redraws?: number[]): Promise<WorldDrawView> {
  const four = fourAreaPack()
  const h = fixtureHost({ loadPack: async () => four })
  return resultOf<WorldDrawView>(await h.session({ type: 'world-draw', seed, ...(redraws ? { redraws } : {}) }))
}
const idsOf = (v: WorldDrawView) => v.leagues.map((l) => l.divisions.map((d) => d.clubs.map((c) => c.clubId)))

test('the world-draw view lists 160 clubs in 8 divisions of 20, each with its heritage, popularity in stars and seats', async () => {
  const view = await drawOf('g13c-1')
  assert.deepEqual(view.leagues.map((l) => l.league), [0, 1, 2, 3])
  const divisions = view.leagues.flatMap((l) => l.divisions)
  assert.deepEqual(divisions.map((d) => d.division), [0, 1, 2, 3, 4, 5, 6, 7])
  assert.ok(divisions.every((d) => d.clubs.length === 20))
  const clubs = divisions.flatMap((d) => d.clubs)
  assert.equal(new Set(clubs.map((c) => c.clubId)).size, 160)
  const four = fourAreaPack(), pct = heritagePct(four, FULL_WORLD)
  for (const c of clubs) {
    assert.equal(c.heritage, four.pack.fictionalClubs.find((f) => f.id === c.clubId)!.heritage)
    assert.equal(c.popularity, toStars(startPopularity(weightedHeritage(c.heritage, pct))))
    assert.equal(c.seats, capacityOf(weightedHeritage(c.heritage, pct)))
    assert.ok(c.popularity >= 0.5 && c.popularity <= 7 && Number.isInteger(c.popularity * 2))
  }
})

test('a Redraw of one league draws that league again and keeps the other three, the same count giving the same clubs', async () => {
  const a = await drawOf('g13g-1')
  assert.deepEqual(a.redraws, [0, 0, 0, 0])
  assert.deepEqual(await drawOf('g13g-1', [0, 0, 0, 0]), a)
  const b = await drawOf('g13g-1', [0, 0, 1])
  assert.deepEqual(b.redraws, [0, 0, 1, 0])
  for (const l of [0, 1, 3]) assert.deepEqual(idsOf(b)[l], idsOf(a)[l], `league ${l} kept`)
  assert.notDeepEqual(idsOf(b)[2], idsOf(a)[2], 'league 2 drawn again')
  const c = await drawOf('g13g-1', [0, 0, 2])
  assert.notDeepEqual(idsOf(c)[2], idsOf(b)[2], 'a second Redraw draws again')
  assert.deepEqual(await drawOf('g13g-1', [0, 0, 1]), b)
})

test('the same seed draws the same world and another seed another', async () => {
  const a = await drawOf('g13c-1'), again = await drawOf('g13c-1'), other = await drawOf('g13c-1/2')
  assert.deepEqual(again, a)
  assert.notDeepEqual(idsOf(other), idsOf(a))
})

test('the coaches view gives every coach the formations his clone knows on the seed, with no word of where they come from, and the legend\'s characteristics in stars', async () => {
  const pack = syntheticPack()
  const h = fixtureHost()
  const view = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'g13c-coach' }))
  assert.equal(view.seed, 'g13c-coach')
  assert.equal(view.coaches.length, pack.pack.coaches.length)
  let stored = 0
  for (const c of pack.pack.coaches) {
    const row = view.coaches.find((r) => r.coachId === c.id)!
    assert.ok(Array.isArray(row.formations) && row.formations.length >= 1)
    const [played] = row.formations
    if (c.formation) {
      stored++
      assert.equal(played, c.formation)
    } else {
      assert.ok(eraFormations(c.careerYear).includes(played as never), `${played} of the era of ${c.careerYear}`)
    }
    assert.equal(row.careerYear, c.careerYear ?? null)
    assert.deepEqual(Object.keys(row).filter((k) => /stored|drawn|source/i.test(k)), [], 'the view does not say where a formation comes from')
    // the legend's own values; the clone's 0 (WM-233) is not in the view
    assert.deepEqual(Object.keys(row).filter((k) => /develop|motivat/i.test(k)), [], 'no developing or motivating outside the legend\'s')
    // around his base on his stars, 5.75 − 0.5 × (7 − stars); z within ±2 moves 0.75 a unit down and up to the top at +2, 7 − 0.25
    // × (7 − stars)
    const around = (z: number) => {
      const zc = Math.max(-2, Math.min(2, z)), base = 5.75 - 0.5 * (7 - c.stars), top = 7 - 0.25 * (7 - c.stars)
      return toStars(Math.round(19 * (2 * Math.min(7, Math.max(0.5, zc > 0 ? base + ((top - base) * zc) / 2 : base + 0.75 * zc)) - 0.8)))
    }
    // WM-234, WM-300: his discipline and game reading in stars and his six sliders, the same for every coach whatever their origin
    const st = c.style!
    assert.deepEqual(row.legend, {
      developing: around(c.develop), motivating: around(c.motivate), discipline: toStars(c.discipline!), reading: toStars(c.reading!),
      style: { tempo: st[0], width: st[1], pressing: st[2], lineHeight: st[3], passingStyle: st[4], mentality: st[5] },
    })
  }
  assert.ok(stored > 0 && stored < pack.pack.coaches.length, 'the fixture holds stored and drawn formations')
  const again = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'g13c-coach' }))
  assert.deepEqual(again, view)
})
