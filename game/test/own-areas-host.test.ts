// WM-124, WM-248: the worker host on an almanac with its own areas: only its sizes are offered, a size outside them is refused,
// the draw and a career name its leagues, and a saved career keeps the areas it was played on (also one begun before the game read
// an almanac's own areas).
import assert from 'node:assert/strict'
import test from 'node:test'
import { gzipSync } from 'node:zlib'

import { buildPackIndex, worldHash, type PackIndex } from '@football-reborn/engine'

import { fileKey, type BankStore } from '../src/persistence/bank-store.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import type { CareerView, CoachListView, Response, ResumedView, SavedCareerView, WorldDrawView, WorldSizesView } from '../src/worker/protocol.ts'
import { OFFICIAL, OFFICIAL_CLUBS } from '../../packages/engine/test/generate-packs.ts'
import { STANDARD_FIXTURE } from './almanac-rows.ts'
import { fixtureHost, resultOf } from './fixture.ts'
import { memoryBankStore } from './memory-bank-store.ts'

const AREAS = [{ id: 'north', name: 'Northern League' }, { id: 'south', name: 'Southern League' }]
const OWN_FINGERPRINT = (STANDARD_FIXTURE as { fingerprint: string }).fingerprint
const NO_AHEAD = () => new Promise<void>(() => {})
let officialIndex: PackIndex | undefined
const official = (): PackIndex => (officialIndex ??= buildPackIndex(OFFICIAL, 'own-areas-official'))
const errorOf = (r: Response) => (r.ok ? 'ok' : `${r.error.code}/${r.error.reason}`)

/** The standard fixture with its two own areas and its kept-out club, or the same almanac without the three fields. */
function build(own: boolean): string {
  const d = structuredClone(STANDARD_FIXTURE) as {
    manifest: { areas?: typeof AREAS }; clubs: Record<string, { area?: string; playable?: false }>
  }
  if (own) {
    d.manifest.areas = AREAS
    d.clubs['brackwater-rovers-1889']!.area = 'north'
    d.clubs['brackwater-rovers-1889']!.playable = false
    d.clubs['fc-northolm-1904']!.area = 'north'
    d.clubs['greywater-town']!.area = 'north'
    d.clubs['sporting-valdenza-1921']!.area = 'south'
  }
  return JSON.stringify(d)
}

function hostOn(store: MemoryStore, banks: BankStore = memoryBankStore()) {
  return { ...fixtureHost({ store, banks, beforeLookAhead: NO_AHEAD, loadPack: async () => official(), loadClubs: async () => OFFICIAL_CLUBS }), store, banks }
}
const open = (h: ReturnType<typeof hostOn>, text: string) => h.session({ type: 'open-almanac', file: new Blob([text]), name: 'own.json' })

/** A copy of a store's records, so each host starts from the same saved career. */
function copyOf(store: MemoryStore): MemoryStore {
  const c = new MemoryStore()
  for (const name of ['snapshots', 'careers', 'counters'] as const) for (const [k, v] of store.data[name]) c.data[name].set(k, structuredClone(v))
  return c
}

interface OwnCareer { store: MemoryStore; banks: BankStore; careerId: string; sizes: WorldSizesView; draw: WorldDrawView; career: CareerView }
let ownMemo: Promise<OwnCareer> | undefined

/** An own-area career saved on the standard fixture with the official pack as its donor: its sizes, its draw and its career. */
function ownCareer(): Promise<OwnCareer> {
  return (ownMemo ??= (async () => {
    const store = new MemoryStore(), banks = memoryBankStore(), h = hostOn(store, banks)
    resultOf(await open(h, build(true)))
    const sizes = resultOf<WorldSizesView>(await h.session({ type: 'world-sizes' }))
    // an area the almanac lacks, and a third league, are refused and leave the size in force
    assert.equal(errorOf(await h.session({ type: 'use-size', size: { areas: [0, 3], secunda: false } })), 'protocol/invalid-field')
    assert.equal(errorOf(await h.session({ type: 'use-size', size: { areas: [0, 1, 2], secunda: false } })), 'protocol/invalid-field')
    assert.deepEqual(resultOf<WorldSizesView>(await h.session({ type: 'world-sizes' })).chosen, sizes.chosen)
    resultOf(await h.session({ type: 'use-size', size: { areas: [0, 1], secunda: false } }))
    const draw = resultOf<WorldDrawView>(await h.session({ type: 'world-draw', seed: 'own-areas' }))
    const coaches = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'own-areas' }))
    const { career } = resultOf<{ career: CareerView }>(await h.session({ type: 'new-career', clubId: draw.suggested, seed: 'own-areas', coachId: coaches.coaches[0]!.coachId, league: 0 }))
    resultOf(await h.command({ type: 'auto-complete-draft' }))
    resultOf(await h.session({ type: 'save' }))
    const { careers } = resultOf<{ careers: SavedCareerView[] }>(await h.session({ type: 'list-careers' }))
    assert.equal(careers.length, 1)
    return { store, banks, careerId: careers[0]!.careerId, sizes, draw, career }
  })())
}

test('an almanac with own areas offers only its sizes, names its leagues and refuses a size outside them', { timeout: 300_000 }, async () => {
  const r = await ownCareer()
  assert.deepEqual(r.sizes.areas, [
    { area: 0, clubs: 2, name: 'Northern League' },
    { area: 1, clubs: 1, name: 'Southern League' },
  ])
  assert.deepEqual(r.sizes.sizes.map((s) => `${s.leagues}${s.secunda ? 's' : ''}`), ['2', '2s'])
  assert.deepEqual(r.sizes.chosen, { areas: [0, 1], secunda: false })
  assert.deepEqual(r.draw.leagues.map((l) => [l.area, l.name]), [[0, 'Northern League'], [1, 'Southern League']])
  assert.ok(r.draw.leagues.every((l) => l.divisions.length === 1 && l.divisions[0]!.clubs.length === 20))
  assert.equal(new Set(r.draw.leagues.flatMap((l) => l.divisions[0]!.clubs.map((c) => c.clubId))).has(1), false, 'the kept-out club is never drawn')
  assert.deepEqual(r.career.areaNames, ['Northern League', 'Southern League'])
})

test('a saved career on an own-area almanac resumes on its own areas, names and size', { timeout: 300_000 }, async () => {
  const r = await ownCareer()
  const fresh = hostOn(copyOf(r.store), r.banks)
  const { resumed, career } = resultOf<{ resumed: ResumedView; career: CareerView }>(await fresh.session({ type: 'resume-career', careerId: r.careerId }))
  assert.equal(resumed.almanac?.fingerprint, OWN_FINGERPRINT)
  assert.deepEqual(career.areas, [0, 1])
  assert.deepEqual(career.areaNames, ['Northern League', 'Southern League'])
  assert.equal(fresh.host.session()!.world.ownAreas, true)
  assert.deepEqual(fresh.host.session()!.pack.pack.areas, ['Northern League', 'Southern League'])
  assert.deepEqual(resultOf<WorldSizesView>(await fresh.session({ type: 'world-sizes' })).chosen, { areas: [0, 1], secunda: false })
  assert.deepEqual(resultOf<WorldDrawView>(await fresh.session({ type: 'world-draw', seed: 'own-areas' })), r.draw)
})

interface OldCareer { store: MemoryStore; banks: BankStore; careerId: string; hash: string }
let oldMemo: Promise<OldCareer> | undefined

/** A career begun before the game read own areas, on the same almanac without the fields, its areas by country [1, 3]. */
function oldCareer(): Promise<OldCareer> {
  return (oldMemo ??= (async () => {
    const store = new MemoryStore(), banks = memoryBankStore(), h = hostOn(store, banks)
    resultOf(await open(h, build(false)))
    resultOf(await h.session({ type: 'use-size', size: { areas: [1, 3], secunda: false } }))
    const draw = resultOf<WorldDrawView>(await h.session({ type: 'world-draw', seed: 'old-areas' }))
    const coaches = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'old-areas' }))
    resultOf(await h.session({ type: 'new-career', clubId: draw.suggested, seed: 'old-areas', coachId: coaches.coaches[0]!.coachId, league: 0 }))
    resultOf(await h.command({ type: 'auto-complete-draft' }))
    resultOf(await h.session({ type: 'save' }))
    const { careers } = resultOf<{ careers: SavedCareerView[] }>(await h.session({ type: 'list-careers' }))
    assert.equal(careers.length, 1)
    return { store, banks, careerId: careers[0]!.careerId, hash: worldHash(h.host.session()!.world) }
  })())
}

test('a saved career from before own areas resumes on the areas by country after its bank gains the fields', { timeout: 300_000 }, async () => {
  const old = await oldCareer()
  // the same fingerprint, now with own areas and a kept-out club: the career's bank on the device is replaced by the new build
  await old.banks.put(fileKey(OWN_FINGERPRINT), gzipSync(new TextEncoder().encode(build(true))))
  const fresh = hostOn(copyOf(old.store), old.banks)
  const { career } = resultOf<{ resumed: ResumedView; career: CareerView }>(await fresh.session({ type: 'resume-career', careerId: old.careerId }))
  const s = fresh.host.session()!
  assert.deepEqual(career.areas, [1, 3])
  assert.deepEqual(career.areaNames, ['', ''])
  assert.equal(s.world.ownAreas, undefined)
  assert.equal(s.pack.pack.areas, undefined)
  assert.ok(s.pack.pack.fictionalClubs.every((c) => c.area === undefined && c.playable === undefined))
  assert.equal(worldHash(s.world), old.hash, 'the world it was played on is unchanged')
  // New Career's views read the bank now in force: its own areas, and the old size is not put in force when it does not fit them
  const sizes = resultOf<WorldSizesView>(await fresh.session({ type: 'world-sizes' }))
  assert.deepEqual(sizes.areas.map((a) => a.name), ['Northern League', 'Southern League'])
  assert.deepEqual(sizes.chosen, sizes.suggested)
  const draw = resultOf<WorldDrawView>(await fresh.session({ type: 'world-draw', seed: 'old-areas' }))
  assert.deepEqual(draw.leagues.map((l) => l.area), [0, 1])
})
