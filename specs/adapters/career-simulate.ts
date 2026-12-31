// Executes specs/career-simulate.tsv: simulate-to a league matchday, from
// packages/engine/test/simulate-rows.ts, and Next decision's stop before each match of the user's club, CAR-051, CAR-052 and CAR-055
// (a clone hurt in his held lineup) from packages/engine/test/next-match-rows.ts and CAR-053 here, on the official pack's four-league
// world (friendlies and cups). CAR-054 runs Next decision through the worker host, from game/test/next-decision-rows.ts.
// CAR-056…CAR-062 (WM-259) run Season end on autopilot from packages/engine/test/autopilot-rows.ts, and CAR-063 through the
// worker host from game/test/autopilot-rows.ts; CAR-064 (WM-262) from packages/engine/test/cup-day-rows.ts.
// CAR-066 the live round each step of a run pushes, from game/test/live-run-rows.ts. The rows sit in an area of their own because specs/career.tsv holds the index's 40 rows.
// CAR-068 and CAR-069: the window-end target passes a window's days and stops at its close, and is reached at once outside one.
// CAR-074 and CAR-075 (WM-259): a run's own parts and the user's choices given back, from packages/engine/test/simulation-rows.ts.
import assert from 'node:assert/strict'

import {
  WM91, WM136, WM214, applyCommand, buildDerived, buildPackIndex, careerWorld, createCareer, cupState, nextCupDate, nextStep, pendingDecisions,
  schedule, worldHash,
  type ClubId, type Command, type Session,
} from '../../packages/engine/src/index.ts'
import { car063 } from '../../game/test/autopilot-rows.ts'
import { car065 } from '../../game/test/cup-day-host-rows.ts'
import { car054 } from '../../game/test/next-decision-rows.ts'
import { car066 } from '../../game/test/live-run-rows.ts'
import { car056, car057, car058, car059, car060, car061, car062 } from '../../packages/engine/test/autopilot-rows.ts'
import { car073 } from '../../packages/engine/test/offer-rows.ts'
import { car064 } from '../../packages/engine/test/cup-day-rows.ts'
import { car051, car052, car055, runOn } from '../../packages/engine/test/next-match-rows.ts'
import { car074, car075 } from '../../packages/engine/test/simulation-rows.ts'
import { car050 } from '../../packages/engine/test/simulate-rows.ts'
import { syntheticRuntimePack, testCoach, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { almanacClubs, official } from './draft.ts'
import { declineBids } from './market.ts'

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
/** The AI clubs' bids for the user's clones, turned down as the Home's plain answer does; no other decision may wait. */
function decline(s: Session): void {
  declineBids(s)
  assert.deepEqual(pendingDecisions(s), [])
}
const copyOf = (s: Session): Session => {
  const world = structuredClone(s.world)
  return { pack: s.pack, world, derived: buildDerived(world), journal: structuredClone(s.journal), version: s.version, exPlayers: s.exPlayers }
}

// CAR-053's career at the stop before matchday 2, built once; each caller gets a fresh copy.
let tieCareer: Session | null = null
function beforeTie(): Session {
  if (!tieCareer) {
    // car-053-3; on car-053-1 and car-053-2 the harness copy's held lineup has a suspended or hurt clone after matchday 1
    const pack = official(), seed = 'car-053-3'
    const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
    const userClubId = [...careerWorld(pack, seed).leagues[0].clubIds].sort((a, b) => heritage(a) - heritage(b) || a - b)[0]
    const created = createCareer(pack, { seed, league: 0, userClubId, clubs: almanacClubs(), coach: testCoach(pack) })
    assert.ok(!('error' in created))
    const s = created as Session
    ok(s, { type: 'auto-complete-draft' })
    for (const day of WM214.days) {
      assert.equal(runOn(s, 'next-decision', { answer: decline }).stop, 'match')
      assert.deepEqual(s.world.phase, { kind: 'summer-window', day })
      ok(s, { type: 'play-friendly' })
    }
    assert.equal(runOn(s, 'next-decision', { answer: decline }).stop, 'match')
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
    ok(s, { type: 'play-matchday' })
    assert.deepEqual(runOn(s, 'next-decision', { answer: decline }), { stop: 'match', steps: [] })
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 2 })
    tieCareer = s
  }
  return copyOf(tieCareer)
}

/**
 * CAR-053: in the four-league world each friendly of the user's stops Next decision on its day, the stop before a matchday holds
 * the cup tie on its date, and Season end, a matchday target and the harness that plays his club (WM-114) pass his matches.
 * Next decision plays none of his matches; each is played at its stop as the pre-match's Result only plays it.
 * The harness copy keeps his held lineup as stored, so a hurt or suspended clone in it is a lineup-invalid decision (CAR-055); a
 * seed whose draws hurt one fails there with the decision named.
 */
function car053(): void {
  // car-053-3; on car-053-1 and car-053-2 the harness copy's held lineup has a suspended or hurt clone after matchday 1
  const pack = official(), seed = 'car-053-3'
  const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
  // the league's least heritage club, in the Liga Secunda's lower places, plays the league cup's preliminary round (WM-131)
  const userClubId = [...careerWorld(pack, seed).leagues[0].clubIds].sort((a, b) => heritage(a) - heritage(b) || a - b)[0]
  const created = createCareer(pack, { seed, league: 0, userClubId, clubs: almanacClubs(), coach: testCoach(pack) })
  assert.ok(!('error' in created))
  const s = created as Session
  ok(s, { type: 'auto-complete-draft' })
  const user = s.world.userClubId!
  const mine = () => (s.world.seasonState.friendlies ?? []).filter((f) => f.homeId === user || f.awayId === user)
  assert.deepEqual(mine().map((f) => f.day), [...WM214.days])
  // each friendly day stops the run before the friendly; a new run there stops at once; Result only plays the friendly, and
  // the next run goes on to the next one
  for (const day of WM214.days) {
    const r = runOn(s, 'next-decision', { answer: decline })
    assert.equal(r.stop, 'match', `the run toward window day ${day}`)
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day })
    assert.deepEqual(mine().map((f) => f.result !== null), WM214.days.map((d) => d < day), `the friendlies played before day ${day}`)
    assert.deepEqual(runOn(s, 'next-decision', { answer: decline }), { stop: 'match', steps: [] }, `a new run on window day ${day}`)
    if (day === WM214.days[0]) {
      assert.deepEqual(nextStep(s, 'season-end', true), { type: 'advance-window-day' })
      assert.deepEqual(nextStep(s, { matchday: 1 }, true), { type: 'advance-window-day' })
      assert.deepEqual(nextStep(s, 'next-window', true), { stop: 'target-reached' })
    }
    ok(s, { type: 'play-friendly' })
  }
  // the last friendly played by Result only, the window's days passed, and the stop before league matchday 1
  assert.equal(runOn(s, 'next-decision', { answer: decline }).stop, 'match')
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  assert.ok(mine().every((f) => f.result !== null))
  // under the harness the run plays his matchdays through, stopping on none of them
  const h = copyOf(s)
  h.harness = { userAi: true }
  const moved = (x: Session) => assert.fail(`the harness copy waits on ${JSON.stringify(pendingDecisions(x))}: the seed's draws hurt a clone of the held lineup`)
  const through = runOn(h, 'next-decision', { answer: moved, until: (x) => x.world.phase.kind === 'matchday' && x.world.phase.next === 3 })
  assert.deepEqual(through, { stop: 'until', steps: [{ type: 'play-matchday' }, { type: 'play-matchday' }] })
  // matchday 1 played by Result only; the next stop is before matchday 2, whose date holds his preliminary tie: the step that
  // plays matchday 2 leaves the day of the tie (WM-262)
  assert.deepEqual(runOn(s, 'next-decision', { answer: decline }), { stop: 'match', steps: [] })
  ok(s, { type: 'play-matchday' })
  assert.deepEqual(runOn(s, 'next-decision', { answer: decline }), { stop: 'match', steps: [] })
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 2 })
  const t = beforeTie()
  const tie = nextCupDate(t.world, user, 2)
  assert.ok(tie && tie.date === WM136.leagueCup[0] && tie.date === 2, `his league cup tie on matchday 2's date: ${JSON.stringify(tie)}`)
  assert.deepEqual(nextStep(t, 'season-end', true), { type: 'play-matchday' })
  assert.deepEqual(nextStep(t, { matchday: 3 }, true), { type: 'play-matchday' })
  decline(t)
  ok(t, { type: 'play-matchday' })
  assert.deepEqual(t.world.phase, { kind: 'cup-day', date: 2 })
  assert.deepEqual(runOn(t, 'next-decision', { answer: decline }), { stop: 'match', steps: [] })
  ok(t, { type: 'play-cup-day' })
  assert.deepEqual(runOn(t, 'next-decision', { answer: decline }), { stop: 'match', steps: [] })
  assert.deepEqual(t.world.phase, { kind: 'matchday', next: 3 })
  const round = cupState(t.world, tie.cup)!.rounds[0]
  assert.ok(round.ties.some((x) => (x.homeId === user || x.awayId === user) && x.result !== null), 'his preliminary tie has a result')
}

const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')

/** Answers every negotiation reply waiting with Walk away, as CAR-050's walk does; another decision fails the row. */
function walkAway(s: Session): void {
  const waiting = pendingDecisions(s)
  assert.ok(waiting.length > 0 && waiting.every((d) => d.kind === 'negotiation-reply'), JSON.stringify(waiting))
  for (const d of waiting) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
}

/** The synthetic 20-club fixture after the draft: summer-window day 1 of season 1. */
function syntheticAfterDraft(seed: string): Session {
  const s = createCareer(synthetic, { seed, userClubId: synthetic.league.clubIds[3], ...testUser(synthetic) })
  assert.ok(!('error' in s), JSON.stringify(s))
  const session = s as Session
  ok(session, { type: 'auto-complete-draft' })
  assert.deepEqual(session.world.phase, { kind: 'summer-window', day: 1 })
  return session
}

/** The number of league matchdays with a result in the world. */
function playedMatchdays(s: Session): number {
  const days = new Set<number>()
  for (const d of s.world.seasonState.divisions) for (const f of schedule(d.positions)) if ((d.results[f.index] ?? null) !== null) days.add(f.matchday)
  return days.size
}

/** Walks toward window-end, answering waiting decisions, and returns the commands applied before it stops. */
function windowEnd(s: Session): Command[] {
  const steps: Command[] = []
  for (let n = 0; n < 200; n++) {
    const step = nextStep(s, 'window-end')
    if ('stop' in step) {
      if (step.stop === 'decision') { walkAway(s); continue }
      assert.equal(step.stop, 'target-reached')
      return steps
    }
    assert.equal(step.type, 'advance-window-day')
    ok(s, step)
    steps.push(step)
  }
  return assert.fail('no stop toward window-end in 200 steps')
}

/**
 * CAR-068: window-end passes the summer window's 21 days with advance-window-day only and stops with
 * target-reached on the first step whose phase is no longer a window, playing no matchday or cup day; the winter window does the
 * same on the same career.
 */
function car068(): void {
  // the board keeps the user (boardKeepsUser), so no sacking ends the walk
  const s = syntheticAfterDraft('car-068')
  const summerPlayed = playedMatchdays(s)
  const summer = windowEnd(s)
  assert.equal(summer.length, WM91.summer)
  assert.ok(summer.every((c) => c.type === 'advance-window-day'))
  assert.ok(['matchday', 'cup-day'].includes(s.world.phase.kind), JSON.stringify(s.world.phase))
  assert.equal(playedMatchdays(s), summerPlayed)
  // walk the career on to the winter window's first day
  for (let n = 0; n < 600 && s.world.phase.kind !== 'winter-window'; n++) {
    if (pendingDecisions(s).length) { walkAway(s); continue }
    const p = s.world.phase
    if (p.kind === 'summer-window') ok(s, { type: 'advance-window-day' })
    else if (p.kind === 'matchday') ok(s, { type: 'play-matchday' })
    else if (p.kind === 'cup-day') ok(s, { type: 'play-cup-day' })
    else assert.fail(`cannot walk to the winter window from ${JSON.stringify(p)}`)
  }
  assert.deepEqual(s.world.phase, { kind: 'winter-window', day: 1 })
  const winterPlayed = playedMatchdays(s)
  const winter = windowEnd(s)
  assert.equal(winter.length, WM91.winter)
  assert.ok(winter.every((c) => c.type === 'advance-window-day'))
  assert.ok(['matchday', 'cup-day'].includes(s.world.phase.kind), JSON.stringify(s.world.phase))
  assert.equal(playedMatchdays(s), winterPlayed)
}

/**
 * CAR-069: in a matchday phase window-end is reached at once and leaves the career unchanged, while
 * next-window from the same phase still returns play-matchday.
 */
function car069(): void {
  const s = syntheticAfterDraft('car-069')
  while (s.world.phase.kind === 'summer-window') {
    if (pendingDecisions(s).length) { walkAway(s); continue }
    ok(s, { type: 'advance-window-day' })
  }
  if (pendingDecisions(s).length) walkAway(s)
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  const before = { hash: worldHash(s.world), journal: s.journal.length, version: s.version, phase: structuredClone(s.world.phase) }
  assert.deepEqual(nextStep(s, 'window-end'), { stop: 'target-reached' })
  assert.deepEqual({ hash: worldHash(s.world), journal: s.journal.length, version: s.version, phase: s.world.phase }, before)
  assert.deepEqual(nextStep(s, 'next-window'), { type: 'play-matchday' })
  assert.deepEqual({ hash: worldHash(s.world), journal: s.journal.length, version: s.version, phase: s.world.phase }, before)
}

export const rows: RowExecutors = {
  'CAR-050': car050,
  'CAR-051': car051,
  'CAR-052': car052,
  'CAR-053': car053,
  'CAR-054': car054,
  'CAR-055': car055,
  'CAR-056': car056,
  'CAR-057': car057,
  'CAR-058': car058,
  'CAR-059': car059,
  'CAR-060': car060,
  'CAR-061': car061,
  'CAR-062': car062,
  'CAR-063': car063,
  'CAR-064'() { car064(beforeTie, decline) },
  'CAR-065'() { return car065() },
  'CAR-066': car066,
  'CAR-068': car068,
  'CAR-069': car069,
  'CAR-074': car074,
  'CAR-075': car075,
  'CAR-073': car073,
}
