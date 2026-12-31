// WM-262: CAR-065 and PRT-043, the day of the user's cup match through the worker host: simulate-to's targets and progress pushes,
// cancel, the save on the day, and a career resumed on it. Run by cup-day-host.test.ts and the specs.
import assert from 'node:assert/strict'

import {
  buildPackIndex, careerWorld, harnessUserClub, pendingDecisions, worldHash,
  type CareerView, type Command, type EventView, type PackIndex,
} from '@football-reborn/engine'

import { MemoryStore } from '../src/persistence/memory-store.ts'
import { assertOutgoing } from '../src/worker/host.ts'
import type { Push, Response, SavedCareerView } from '../src/worker/protocol.ts'
import { testCoach } from '../../packages/engine/test/synthetic-pack.ts'
import { OFFICIAL, OFFICIAL_CLUBS, TWO } from '../../packages/engine/test/generate-packs.ts'
import { answer, fixtureHost, resultOf } from './fixture.ts'

let officialIndex: PackIndex | undefined
const official = (): PackIndex => (officialIndex ??= buildPackIndex(OFFICIAL, 'official'))

/** A copy of a store's records, so each host starts from the same saved career. */
function copyOf(store: MemoryStore): MemoryStore {
  const c = new MemoryStore()
  for (const name of ['snapshots', 'careers', 'counters'] as const) for (const [k, v] of store.data[name]) c.data[name].set(k, structuredClone(v))
  return c
}

export interface CupCareer { md: number; before: MemoryStore; day: MemoryStore; careerId: string }

let memo: Promise<CupCareer> | undefined
/**
 * The career on seed car-065-9, saved before and on its first cup day: `before` at matchday `md`, `day` on the cup day after it.
 * The host's new-career cannot set boardKeepsUser: on car-065 and car-065-2 to car-065-6 the board sacks the user by the season's
 * end, and car-065-7 plays the cup week's league match away.
 */
export function cupCareer(): Promise<CupCareer> { return (memo ??= buildCupCareer()) }

async function buildCupCareer(): Promise<CupCareer> {
  const index = official(), store = new MemoryStore()
  const h = fixtureHost({ store, loadPack: async () => index, loadClubs: async () => OFFICIAL_CLUBS })
  resultOf(await h.session({ type: 'use-size', size: { areas: [...TWO.areas], secunda: TWO.secunda } }))
  const clubId = harnessUserClub(index, careerWorld(index, 'car-065-9', [], TWO))
  resultOf(await h.session({ type: 'new-career', seed: 'car-065-9', league: 0, clubId, coachId: testCoach(index) }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  let careerId: string | undefined
  for (let n = 0; n < 400; n++) {
    for (let d = pendingDecisions(h.host.session()!)[0]; d; d = pendingDecisions(h.host.session()!)[0]) resultOf(await h.command(answer(d)))
    const phase = h.host.session()!.world.phase
    if (phase.kind === 'summer-window' || phase.kind === 'winter-window') {
      resultOf(await h.command({ type: 'advance-window-day' }))
      continue
    }
    assert.ok(phase.kind === 'matchday', `cupCareer: unexpected phase ${JSON.stringify(phase)}`)
    const md = phase.next
    resultOf(await h.session({ type: 'save' }))
    if (!careerId) {
      const { careers } = resultOf<{ careers: SavedCareerView[] }>(await h.session({ type: 'list-careers' }))
      assert.ok(careers[0], 'the career saved')
      careerId = careers[0].careerId
    }
    const before = copyOf(store)
    resultOf(await h.command({ type: 'play-matchday' }))
    if (h.host.session()!.world.phase.kind === 'cup-day') {
      resultOf(await h.session({ type: 'save' }))
      assertAllOutgoing(h)
      return { md, before, day: copyOf(store), careerId }
    }
  }
  return assert.fail('cupCareer: no cup day found')
}

export type OpenedHost = ReturnType<typeof fixtureHost> & { store: MemoryStore; career: CareerView }

/** A host on a copy of `store`, resumed on its career; returns the host, its store and the career view. */
export async function openOn(store: MemoryStore): Promise<OpenedHost> {
  const copy = copyOf(store), index = official()
  const h = fixtureHost({ store: copy, loadPack: async () => index, loadClubs: async () => OFFICIAL_CLUBS })
  const { careers } = resultOf<{ careers: SavedCareerView[] }>(await h.session({ type: 'list-careers' }))
  assert.ok(careers[0], 'the store holds a saved career')
  const r = resultOf<{ career: CareerView }>(await h.session({ type: 'resume-career', careerId: careers[0].careerId }))
  return { ...h, store: copy, career: r.career }
}

/** The matchdays a run pushes: play-matchday gives the next matchday, play-cup-day repeats the one before it (or the day's own). */
function expectedProgress(journal: readonly Command[], from: number, md: number): number[] {
  const out: number[] = []
  let counter = md, last: number | null = null
  for (const cmd of journal.slice(from)) {
    if (cmd.type === 'play-matchday') {
      if (last !== null) counter++
      last = counter
      out.push(counter)
    } else if (cmd.type === 'play-cup-day') {
      if (last === null) { counter = md; last = md }
      out.push(last)
    }
  }
  return out
}

const progressOf = (pushes: readonly Push[]): number[] => pushes.flatMap((p) => (p.push === 'simulate-progress' ? [p.matchday] : []))

function assertAllOutgoing(h: { responses: readonly Response[]; pushes: readonly Push[] }): void {
  for (const m of [...h.responses, ...h.pushes]) assertOutgoing(m)
}

async function savedRow(h: ReturnType<typeof fixtureHost>): Promise<SavedCareerView> {
  const { careers } = resultOf<{ careers: SavedCareerView[] }>(await h.session({ type: 'list-careers' }))
  assert.ok(careers[0], 'the career is listed')
  return careers[0]
}

export async function car065(): Promise<void> {
  const { md, before, day } = await cupCareer()

  // a: next-decision stops before the league match and again before the cup match, applying nothing and pushing nothing
  {
    const h = await openOn(before)
    const s = h.host.session()!
    const hash = worldHash(s.world), journal = s.journal.length, pushes = h.pushes.length
    const r = resultOf<{ stop: string; career: CareerView }>(await h.session({ type: 'simulate-to', target: 'next-decision' }))
    assert.equal(r.stop, 'match')
    assert.equal(worldHash(h.host.session()!.world), hash)
    assert.equal(h.host.session()!.journal.length, journal)
    assert.equal(h.pushes.length, pushes)
    resultOf(await h.command({ type: 'play-matchday' }))
    const onDay = h.host.session()!
    const dayHash = worldHash(onDay.world), dayJournal = onDay.journal.length, dayPushes = h.pushes.length
    const again = resultOf<{ stop: string }>(await h.session({ type: 'simulate-to', target: 'next-decision' }))
    assert.equal(again.stop, 'match')
    assert.equal(worldHash(h.host.session()!.world), dayHash)
    assert.equal(h.host.session()!.journal.length, dayJournal)
    assert.equal(h.pushes.length, dayPushes)
    assertAllOutgoing(h)
  }

  // b: the next matchday is reached by play-matchday then play-cup-day, with a progress push for each
  {
    const h = await openOn(before)
    const from = h.host.session()!.journal.length
    const r = resultOf<{ stop: string; career: CareerView }>(await h.session({ type: 'simulate-to', target: { matchday: md + 1 } }))
    assert.equal(r.stop, 'target-reached')
    assert.deepEqual(h.host.session()!.world.phase, { kind: 'matchday', next: md + 1 })
    assert.deepEqual(h.host.session()!.journal.slice(from).map((c) => c.type), ['simulation-start', 'play-matchday', 'play-cup-day', 'simulation-end'])
    const pushes = h.pushes.flatMap((p) => (p.push === 'simulate-progress' ? [{ matchday: p.matchday, phase: p.phase.name }] : []))
    assertAllOutgoing(h)
    assert.deepEqual(pushes, [{ matchday: md, phase: 'cup-day' }, { matchday: md, phase: 'matchday' }])
    const app = await openOn(before)
    resultOf(await app.command({ type: 'play-matchday' }))
    resultOf(await app.command({ type: 'play-cup-day' }))
    assert.equal(worldHash(h.host.session()!.world), worldHash(app.host.session()!.world))
    assertAllOutgoing(app)
  }

  // c: on the day, its own matchday is reached at once
  {
    const h = await openOn(day)
    const s = h.host.session()!
    const hash = worldHash(s.world), journal = s.journal.length, pushes = h.pushes.length
    const r = resultOf<{ stop: string }>(await h.session({ type: 'simulate-to', target: { matchday: md } }))
    assert.equal(r.stop, 'target-reached')
    assert.equal(worldHash(h.host.session()!.world), hash)
    assert.equal(h.host.session()!.journal.length, journal)
    assert.equal(h.pushes.length, pushes)
    assertAllOutgoing(h)
  }

  // d: from the day, next-window plays the cup match first and runs to winter-window day 1
  {
    const h = await openOn(day)
    const from = h.host.session()!.journal.length
    let stop = '', career: CareerView | undefined
    for (let n = 0; n < 100; n++) {
      const r = resultOf<{ stop: string; career: CareerView }>(await h.session({ type: 'simulate-to', target: 'next-window' }))
      stop = r.stop
      career = r.career
      if (stop !== 'decision') break
      // WM-282: one decision at a time, read again after each answer; taking a job offer withdraws the others
      for (let d = pendingDecisions(h.host.session()!)[0]; d; d = pendingDecisions(h.host.session()!)[0]) resultOf(await h.command(answer(d)))
    }
    assert.equal(stop, 'target-reached')
    assert.ok(career)
    const s = h.host.session()!
    assert.deepEqual(s.world.phase, { kind: 'winter-window', day: 1 })
    const progress = progressOf(h.pushes)
    assert.deepEqual(progress, expectedProgress(s.journal, from, md))
    assert.equal(progress[0], md)
    assertAllOutgoing(h)
  }

  // e: season-end runs to the summary in one request, one progress push for each matchday and cup day
  {
    const h = await openOn(before)
    const from = h.host.session()!.journal.length
    const r = resultOf<{ stop: string; career: CareerView }>(await h.session({ type: 'simulate-to', target: 'season-end', parts: ['lineup', 'captains', 'tactics'], talks: true }))
    assert.equal(r.stop, 'target-reached')
    const s = h.host.session()!
    assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
    const progress = progressOf(h.pushes)
    assert.deepEqual(progress, expectedProgress(s.journal, from, md))
    const cupDays = s.journal.slice(from).filter((c) => c.type === 'play-cup-day')
    assert.ok(cupDays.length >= 2, `cup days played: ${cupDays.length}`)
    assert.ok(cupDays.every((c) => 'autopilot' in c && c.autopilot === 'on'), 'each play-cup-day carries autopilot on')
    // the report counts his matches: none after a sacking on the way
    const sacked = s.world.history.sackings?.find((x) => x.coachId === null && x.season === s.world.season)
    assert.equal(s.world.managerReport?.matches, progress.filter((m) => !sacked || m <= (sacked.matchday ?? Infinity)).length)
    assertAllOutgoing(h)
  }

  // f: cancel on the cup-day progress push stops the run on the day and saves there
  {
    const h = await openOn(before)
    const during: Promise<Response>[] = []
    h.host.onPush((p: Push) => {
      if (p.push === 'simulate-progress' && p.phase.name === 'cup-day') during.push(h.send({ kind: 'cancel' }))
    })
    const r = resultOf<{ stop: string; career: CareerView }>(await h.session({ type: 'simulate-to', target: 'season-end', parts: ['lineup', 'captains', 'tactics'], talks: true }))
    const cancelled = await Promise.all(during)
    assert.ok(cancelled.length > 0, 'cancel sent on the cup-day progress push')
    assert.deepEqual(resultOf(cancelled[0]), { cancelled: true })
    assert.equal(r.stop, 'cancelled')
    assert.deepEqual(r.career.phase, { name: 'cup-day', day: null, matchday: md })
    await h.host.saved()
    const row = await savedRow(h)
    assert.equal(row.phase, 'cup-day')
    assert.equal(row.matchday, md)
    // the save lists the cup date as its day
    const stopped = h.host.session()!.world.phase
    assert.equal(row.day, stopped.kind === 'cup-day' ? stopped.date : -1)
    assertAllOutgoing(h)
  }
}

export async function prt043(): Promise<void> {
  const { md, before } = await cupCareer()

  // a: play-matchday enters the day, the save lists it, and a host resumed on it stands in the same world
  const first = await openOn(before)
  const entered = resultOf<{ events: EventView[]; career: CareerView }>(await first.command({ type: 'play-matchday' }))
  assert.deepEqual(entered.career.phase, { name: 'cup-day', day: null, matchday: md })
  await first.host.saved()
  const dayRow = await savedRow(first)
  assert.equal(dayRow.phase, 'cup-day')
  assert.equal(dayRow.matchday, md)
  const entering = first.host.session()!.world.phase
  assert.equal(dayRow.day, entering.kind === 'cup-day' ? entering.date : -1, 'the save lists the cup date as its day')
  const resumed = await openOn(first.store)
  assert.equal(worldHash(resumed.host.session()!.world), worldHash(first.host.session()!.world))
  assert.equal(resumed.career.phase.name, 'cup-day')
  const phase = first.host.session()!.world.phase
  assert.ok(phase.kind === 'cup-day', 'the world stands on the cup day')
  assert.equal(resumed.career.nextCup?.date, phase.date)

  // b: play-matchday on the day is rejected and changes nothing; play-cup-day gives the same world on both hosts
  for (const h of [first, resumed]) {
    const s = h.host.session()!
    const hash = worldHash(s.world), journal = s.journal.length
    const bad = await h.command({ type: 'play-matchday' })
    assert.ok(!bad.ok, 'play-matchday on the day is rejected')
    assert.equal(bad.error.code, 'rejected')
    assert.equal(bad.error.reason, 'wrong-phase')
    assert.equal(worldHash(h.host.session()!.world), hash)
    assert.equal(h.host.session()!.journal.length, journal)
  }
  resultOf(await first.command({ type: 'play-cup-day' }))
  resultOf(await resumed.command({ type: 'play-cup-day' }))
  assert.equal(worldHash(resumed.host.session()!.world), worldHash(first.host.session()!.world))
  for (const h of [first, resumed]) {
    await h.host.saved()
    const row = await savedRow(h)
    assert.equal(row.phase, 'matchday')
    assert.equal(row.matchday, md)
  }
  assertAllOutgoing(first)
  assertAllOutgoing(resumed)

  // c: the followed league match ends on the day without opening the cup match; open-match opens it, and both records are kept
  const followed = await openOn(before)
  const opened = resultOf<{ events: EventView[]; career: CareerView }>(await followed.command({ type: 'open-match' }))
  const leagueOpen = opened.events.find((e) => e.type === 'match-opened')
  assert.ok(leagueOpen && leagueOpen.type === 'match-opened', 'the league match opens')
  assert.deepEqual(resultOf(await followed.session({ type: 'save' })), { saved: false })
  const finished = resultOf<{ events: EventView[]; career: CareerView }>(await followed.command({ type: 'finish-match' }))
  assert.ok(!finished.events.some((e) => e.type === 'match-opened'), 'no match-opened event in the answer')
  const leagueEnd = finished.events.find((e) => e.type === 'match-ended')
  assert.ok(leagueEnd && leagueEnd.type === 'match-ended', 'the league match ends')
  assert.equal(followed.host.session()!.match, undefined)
  const onDay = followed.host.session()!.world.phase
  assert.ok(onDay.kind === 'cup-day', 'the world stands on the cup day')
  assert.deepEqual(finished.career.phase, { name: 'cup-day', day: null, matchday: md })
  await followed.host.saved()
  const row = await savedRow(followed)
  assert.equal(row.phase, 'cup-day')
  assert.equal(row.matchday, md)
  assert.equal(row.day, onDay.date, 'the save lists the cup date as its day')
  const cupOpened = resultOf<{ events: EventView[]; career: CareerView }>(await followed.command({ type: 'open-match' }))
  const cupOpen = cupOpened.events.find((e) => e.type === 'match-opened')
  assert.ok(cupOpen && cupOpen.type === 'match-opened', 'the cup match opens')
  assert.notEqual(cupOpen.competition, leagueEnd.competition)
  const cupFinished = resultOf<{ events: EventView[]; career: CareerView }>(await followed.command({ type: 'finish-match' }))
  const cupEnd = cupFinished.events.find((e) => e.type === 'match-ended')
  assert.ok(cupEnd && cupEnd.type === 'match-ended', 'the cup match ends')
  assert.deepEqual(followed.host.session()!.world.phase, { kind: 'matchday', next: md + 1 })
  await followed.host.saved()
  const records = await openOn(followed.store)
  for (const end of [leagueEnd, cupEnd]) {
    const view = resultOf<{ kind: string }>(await records.query({ type: 'match-record', competition: end.competition, fixture: end.fixture }))
    assert.equal(view.kind, 'match-record')
  }
  assertAllOutgoing(followed)
  assertAllOutgoing(records)
}
