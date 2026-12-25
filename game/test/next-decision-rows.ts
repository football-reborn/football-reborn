// CAR-054: Next decision through the worker host, as the Home runs it, on a four-league career with friendlies, on the official
// almanac's game data (the four-league world needs more DNA than the synthetic pack holds). From the Home before a match of the
// user's club (his friendly on a window day, his league matchday) the run applies no command and stops with reason 'match'; the
// pre-match's Result only plays the match, and the next run goes on to the stop before his next one. Run by next-decision.test.ts
// and by specs/adapters/career-simulate.ts.
import assert from 'node:assert/strict'
import fs from 'node:fs'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import { buildPackIndex, careerWorld, pendingDecisions, userMatchNext, worldHash, type PackIndex, type Session } from '@football-reborn/engine'

import type { CareerView, Push } from '../src/worker/protocol.ts'
import { ensureGameData } from '../../scripts/official-almanac.ts'
import { testCoach } from '../../packages/engine/test/synthetic-pack.ts'
import { answer, fixtureHost, resultOf } from './fixture.ts'

let pack: PackIndex | null = null
const official = (): PackIndex => {
  if (pack) return pack
  const runtime = JSON.parse(fs.readFileSync(ensureGameData().runtime, 'utf8')) as RuntimePack
  return (pack = buildPackIndex(runtime, 'official'))
}
const clubs = () => JSON.parse(fs.readFileSync(ensureGameData().clubs, 'utf8')) as AlmanacClubs

type Stop = { stop: string; career: CareerView }

export async function car054(): Promise<void> {
  const world = official(), seed = 'car-054'
  const h = fixtureHost({ loadPack: async () => world, loadClubs: async () => clubs() })
  resultOf(await h.session({ type: 'new-career', clubId: careerWorld(world, seed).leagues[0].clubIds[0], seed, coachId: testCoach(world), league: 0 }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  const s = (): Session => h.host.session()!
  const user = s().world.userClubId!
  const mine = () => (s().world.seasonState.friendlies ?? []).filter((f) => f.homeId === user || f.awayId === user)
  assert.ok(mine().length > 0, 'the four-league career has friendlies of the user\'s')
  const state = () => ({ hash: worldHash(s().world), journal: s().journal.length, version: s().version, phase: s().world.phase })
  /** Next decision as the Home runs it, each decision on the way answered the plain way and the run started again. */
  const nextDecision = async (): Promise<Stop> => {
    for (;;) {
      const r = resultOf<Stop>(await h.session({ type: 'simulate-to', target: 'next-decision' }))
      if (r.stop !== 'decision') return r
      for (const d of pendingDecisions(s())) resultOf(await h.command(answer(d)))
    }
  }
  /** From the Home before the user's match: the run stops with 'match', applies no command and pushes no progress. */
  const stopsAtOnce = async (where: string): Promise<void> => {
    assert.ok(userMatchNext(s()), `${where}: his match is next`)
    const before = state(), pushes = h.pushes.length
    const r = resultOf<Stop>(await h.session({ type: 'simulate-to', target: 'next-decision' }))
    assert.equal(r.stop, 'match', where)
    assert.deepEqual(state(), before, `${where}: no command applied`)
    assert.deepEqual(h.pushes.slice(pushes).map((p: Push) => p.push), [], `${where}: nothing pushed`)
  }

  // from window day 1 the run passes the days before his first friendly and stops on its day, the friendly unplayed
  const first = mine()[0]
  assert.equal((await nextDecision()).stop, 'match')
  assert.deepEqual(s().world.phase, { kind: 'summer-window', day: first.day })
  assert.equal(first.result, null)
  await stopsAtOnce(`window day ${first.day}, before his friendly`)
  // the pre-match's Result only plays the friendly; the next run goes on to the next friendly's day, or to matchday 1
  for (;;) {
    const phase = s().world.phase
    if (phase.kind === 'summer-window' && mine().some((f) => f.day === phase.day && f.result === null)) resultOf(await h.command({ type: 'play-friendly' }))
    assert.equal((await nextDecision()).stop, 'match')
    if (s().world.phase.kind === 'matchday') break
  }
  assert.ok(mine().every((f) => f.result !== null), 'every friendly of his played by Result only')
  assert.deepEqual(s().world.phase, { kind: 'matchday', next: 1 })
  // league matchday 1: the run stops at once; once Result only has played it, the run stops before matchday 2 with nothing applied
  await stopsAtOnce('league matchday 1')
  resultOf(await h.command({ type: 'play-matchday' }))
  for (const d of pendingDecisions(s())) resultOf(await h.command(answer(d)))
  await stopsAtOnce('league matchday 2')
  assert.deepEqual(s().world.phase, { kind: 'matchday', next: 2 })
}
