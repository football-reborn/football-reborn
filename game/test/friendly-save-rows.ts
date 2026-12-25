// PRT-044, a friendly the user plays saved by the worker host with no other command. Run by friendly-save.test.ts and the specs.
import assert from 'node:assert/strict'

import {
  buildPackIndex, careerWorld, harnessUserClub, pendingDecisions, todaysFriendly,
  type CareerView, type PackIndex,
} from '@football-reborn/engine'

import { MemoryStore } from '../src/persistence/memory-store.ts'
import type { SavedCareerView } from '../src/worker/protocol.ts'
import { testCoach } from '../../packages/engine/test/synthetic-pack.ts'
import { OFFICIAL, OFFICIAL_CLUBS, TWO } from '../../packages/engine/test/generate-packs.ts'
import { answer, fixtureHost, nextTurn, resultOf } from './fixture.ts'

let officialIndex: PackIndex | undefined
const official = (): PackIndex => (officialIndex ??= buildPackIndex(OFFICIAL, 'official'))

/** A copy of a store's records, so each host starts from the same saved career. */
function copyOf(store: MemoryStore): MemoryStore {
  const c = new MemoryStore()
  for (const name of ['snapshots', 'careers', 'counters'] as const) for (const [k, v] of store.data[name]) c.data[name].set(k, structuredClone(v))
  return c
}

/** A host on a copy of `store`, resumed on its career; returns the host, its store and the career view. */
async function openOn(store: MemoryStore) {
  const copy = copyOf(store), index = official()
  const h = fixtureHost({ store: copy, loadPack: async () => index, loadClubs: async () => OFFICIAL_CLUBS })
  const { careers } = resultOf<{ careers: SavedCareerView[] }>(await h.session({ type: 'list-careers' }))
  assert.ok(careers[0], 'the store holds a saved career')
  const r = resultOf<{ career: CareerView }>(await h.session({ type: 'resume-career', careerId: careers[0].careerId }))
  return { ...h, store: copy, career: r.career }
}

/** Advances window days, answering each pending decision first, until today holds the user's unplayed friendly. */
async function advanceToFriendly(h: ReturnType<typeof fixtureHost>, where: string): Promise<void> {
  for (let n = 0; n < 400; n++) {
    for (let d = pendingDecisions(h.host.session()!)[0]; d; d = pendingDecisions(h.host.session()!)[0]) resultOf(await h.command(answer(d)))
    const phase = h.host.session()!.world.phase
    if (todaysFriendly(h.host.session()!.world)) return
    assert.ok(phase.kind === 'summer-window' || phase.kind === 'winter-window', `${where}: a window day holds the friendly`)
    resultOf(await h.command({ type: 'advance-window-day' }))
  }
  assert.fail(`${where}: no window day with the user's friendly`)
}

export async function prt044(): Promise<void> {
  const index = official(), store = new MemoryStore()
  const h = fixtureHost({ store, loadPack: async () => index, loadClubs: async () => OFFICIAL_CLUBS })
  resultOf(await h.session({ type: 'use-size', size: { areas: [...TWO.areas], secunda: TWO.secunda } }))
  const clubId = harnessUserClub(index, careerWorld(index, 'prt-044', [], TWO))
  resultOf(await h.session({ type: 'new-career', seed: 'prt-044', league: 0, clubId, coachId: testCoach(index) }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))

  // followed: the user opens his friendly, follows it to half-time and one minute past it, and finishes it
  await advanceToFriendly(h, 'the followed friendly')
  await nextTurn()
  await h.host.saved()

  const world = h.host.session()!.world
  const phase = world.phase
  assert.ok(phase.kind === 'summer-window', 'the friendly day is a summer-window day')
  const user = world.userClubId!
  const day = phase.day
  const friendlyIndex = (world.seasonState.friendlies ?? []).findIndex((f) => f.day === day && (f.homeId === user || f.awayId === user))
  assert.ok(friendlyIndex >= 0, "today holds the user's friendly")

  resultOf(await h.command({ type: 'open-match' }))
  for (let minute = 1; minute <= 90; minute++) {
    const f = h.host.session()!.match?.f
    if (!f) break
    if (f.stop?.waits) {
      resultOf(await h.command({ type: 'finish-match' }))
      break
    }
    if (f.stop?.cause === 'half-time') {
      resultOf(await h.command({ type: 'advance-match', toMinute: f.m.minute + 1 }))
      resultOf(await h.command({ type: 'finish-match' }))
      break
    }
    resultOf(await h.command({ type: 'advance-match', toMinute: minute }))
  }
  assert.equal(h.host.session()!.match, undefined, 'the followed friendly is over')
  const played = h.host.session()!.world.seasonState.friendlies![friendlyIndex]
  assert.ok(played.result, 'the followed friendly has a result')
  const followedResult = structuredClone(played.result)

  // no other request: the host's own save carries the result
  await nextTurn()
  await h.host.saved()

  const resumed = await openOn(store)
  const resumedFriendly = resumed.host.session()!.world.seasonState.friendlies?.[friendlyIndex]
  assert.deepEqual(resumedFriendly?.result ?? null, followedResult, 'the followed friendly is in the save')
  for (const type of ['open-match', 'play-friendly'] as const) {
    const r = await resumed.command({ type })
    assert.ok(!r.ok, `${type} on the followed friendly's day is rejected`)
    assert.equal(r.error.code, 'rejected')
    assert.equal(r.error.reason, 'wrong-phase')
  }

  // Result only: at the next window day holding the user's friendly, play-friendly and the host's own save
  await advanceToFriendly(h, 'the friendly played by Result only')
  await nextTurn()
  await h.host.saved()

  const nextWorld = h.host.session()!.world
  const nextPhase = nextWorld.phase
  assert.ok(nextPhase.kind === 'summer-window', 'the next friendly day is a summer-window day')
  const nextUser = nextWorld.userClubId!
  const nextDay = nextPhase.day
  const nextIndex = (nextWorld.seasonState.friendlies ?? []).findIndex((f) => f.day === nextDay && (f.homeId === nextUser || f.awayId === nextUser))
  assert.ok(nextIndex >= 0, "the next friendly day holds the user's friendly")
  assert.ok(todaysFriendly(nextWorld), 'the friendly is still to play')

  resultOf(await h.command({ type: 'play-friendly' }))
  const resultOnlyPlayed = h.host.session()!.world.seasonState.friendlies![nextIndex]
  assert.ok(resultOnlyPlayed.result, 'the Result-only friendly has a result')
  const resultOnlyResult = structuredClone(resultOnlyPlayed.result)

  await nextTurn()
  await h.host.saved()

  const resumedAgain = await openOn(store)
  const resumedResultOnly = resumedAgain.host.session()!.world.seasonState.friendlies?.[nextIndex]
  assert.deepEqual(resumedResultOnly?.result ?? null, resultOnlyResult, 'the friendly played by Result only is in the save')
}
