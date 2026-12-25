// Rows:
// Next decision stops before each match of the user's club with reason 'match', and the other targets play through his matches.
// the stop holds on
// the run's first step too, so a run from the Home before his match applies no command; the pre-match's Result only plays it. CAR-051 and CAR-052 on the synthetic 20-club fixture, run by career.test.ts and by
// specs/adapters/career-simulate.ts; CAR-053 needs the four-league world (friendlies, cups) and runs in that adapter with `runOn`.
import assert from 'node:assert/strict'

import {
  WM91, applyCommand, buildDerived, buildPackIndex, createCareer, harnessAnswer, nextStep, pendingDecisions, replay, schedule, worldHash,
  type Command, type Session, type SimulateTarget, type StopReason,
} from '../src/index.ts'
import { syntheticRuntimePack, testCoach } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}

/** Answers every negotiation reply waiting with Walk away, as CAR-050's walk does; another decision fails the row. */
function walkAway(s: Session): void {
  const waiting = pendingDecisions(s)
  assert.ok(waiting.length > 0 && waiting.every((d) => d.kind === 'negotiation-reply'), JSON.stringify(waiting))
  for (const d of waiting) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
}

/**
 * One Simulate to run as the worker host runs it (§7.4): `nextStep` with the host's `beforeMatch`, until it stops or `until` holds. A decision on the way (`answer`, by default Walk away on each negotiation reply) is answered and the run goes on
 * as it would had none waited, so the row sees where the target alone stops it. The commands applied are returned in order.
 */
export function runOn(
  s: Session, target: SimulateTarget, { until, answer = walkAway, limit = 400 }: { until?: (s: Session) => boolean; answer?: (s: Session) => void; limit?: number } = {},
): { stop: StopReason | 'until'; steps: Command[] } {
  const steps: Command[] = []
  for (let n = 0; n < limit; n++) {
    if (until?.(s)) return { stop: 'until', steps }
    const step = nextStep(s, target, true)
    if ('stop' in step && step.stop === 'decision') { answer(s); continue }
    if ('stop' in step) return { stop: step.stop, steps }
    ok(s, step)
    steps.push(step)
  }
  return assert.fail(`no stop toward ${JSON.stringify(target)} in ${limit} steps`)
}

const optsOf = (seed: string, boardKeepsUser = false) => ({ seed, userClubId: pack.league.clubIds[3], coach: testCoach(pack), boardKeepsUser })
function afterDraft(seed: string, boardKeepsUser = false): Session {
  const s = createCareer(pack, optsOf(seed, boardKeepsUser)) as Session
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
/** Whether each fixture of league matchday `md` has a result. */
function played(s: Session, md: number): boolean[] {
  const division = s.world.seasonState.divisions[0]
  return schedule(division.positions).filter((f) => f.matchday === md).map((f) => (division.results[f.index] ?? null) !== null)
}
const typesOf = (steps: Command[]) => steps.map((c) => c.type)

/**
 * CAR-051: from the summer window Next decision passes the window's days and stops before league matchday 1; a new run there applies
 * no command, while a caller without the host's flag (the harness, the bench) plays the matchday.
 */
export function car051(): void {
  const s = afterDraft('car-051')
  const r = runOn(s, 'next-decision')
  assert.equal(r.stop, 'match')
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  assert.ok(!played(s, 1).some(Boolean), 'no fixture of matchday 1 is played')
  assert.deepEqual([...new Set(typesOf(r.steps))], ['advance-window-day'])
  assert.equal(r.steps.length, WM91.summer)
  // a new run stops at once before the matchday the user is in front of; without the host's flag the step plays it
  assert.deepEqual(runOn(s, 'next-decision'), { stop: 'match', steps: [] })
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  assert.deepEqual(nextStep(s, 'next-decision'), { type: 'play-matchday' })
}

/**
 * CAR-052: a run from a matchday with the user's match applies no command and stops before it; once the pre-match's Result only has
 * played it (`play-matchday`), the next run stops at once before his next one; across the winter window the run passes the window's
 * days. The stop adds no command, so the results are those of a career walked to the same matchday by the matchday target (the first step stops
 * too).
 */
export function car052(): void {
  // the row's own seed car-052; the board keeps the user (boardKeepsUser), so a sacking no longer ends the run
  const s = afterDraft('car-052', true)
  assert.equal(runOn(s, 'next-decision').stop, 'match')
  for (const md of [2, 3]) {
    assert.deepEqual(runOn(s, 'next-decision'), { stop: 'match', steps: [] }, `the run from the Home before matchday ${md - 1}`)
    ok(s, { type: 'play-matchday' })
    const r = runOn(s, 'next-decision')
    assert.deepEqual(r, { stop: 'match', steps: [] }, `the run after matchday ${md - 1}`)
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: md })
    assert.ok(played(s, md - 1).every(Boolean) && !played(s, md).some(Boolean))
  }
  const t = afterDraft('car-052', true)
  assert.equal(runOn(t, { matchday: 3 }).stop, 'target-reached')
  assert.equal(worldHash(t.world), worldHash(s.world), 'the same results as the matchday target')
  // across the winter window: matchday 19 played by Result only, the window's days passed, and the stop before matchday 20
  assert.equal(runOn(s, { matchday: 19 }).stop, 'target-reached')
  assert.deepEqual(runOn(s, 'next-decision'), { stop: 'match', steps: [] })
  ok(s, { type: 'play-matchday' })
  const r = runOn(s, 'next-decision')
  assert.equal(r.stop, 'match')
  assert.deepEqual(typesOf(r.steps), Array<string>(WM91.winter).fill('advance-window-day'))
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: WM91.winterAfterMatchday + 1 })
  // the journal holds the primitive commands only, so a replay gives the same world
  assert.ok(s.journal.every((c) => ['auto-complete-draft', 'advance-window-day', 'play-matchday', 'walk-away'].includes(c.type)))
  assert.equal(worldHash(replay(pack, optsOf('car-052', true), s.journal).world), worldHash(s.world))
}

/**
 * CAR-055: a clone of the user's held eleven and one of his bench are hurt before his match. In his career no decision waits,
 * because the lineup is judged as WM-24's upkeep mends it: Next decision stops before the match with reason 'match', the matchday plays
 * neither hurt clone, and the held lineup holds neither after it. A copy under the harness (WM-114) keeps the held lineup as stored, so
 * lineup-invalid waits with both clones until the harness answers it with the AI lineup; the run then plays the matchday.
 */
export function car055(): void {
  const s = afterDraft('car-055')
  assert.equal(runOn(s, 'next-decision').stop, 'match')
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  const user = s.world.userClubId!, held = s.world.clubs[user].lineup!
  const starter = held.starters[4], bench = held.bench![4]
  for (const c of [starter, bench]) s.world.clones[c].injuredFor = 4
  const world = structuredClone(s.world)
  const h: Session = { pack: s.pack, world, derived: buildDerived(world), journal: structuredClone(s.journal), version: s.version, harness: { userAi: true } }
  // his career: no decision, the stop before his match, and the matchday played by Result only without the hurt clones
  assert.deepEqual(pendingDecisions(s), [])
  assert.deepEqual(runOn(s, 'next-decision'), { stop: 'match', steps: [] })
  const starts = s.world.clones[starter].seasonStats.starts
  ok(s, { type: 'play-matchday' })
  assert.equal(s.world.clones[starter].seasonStats.starts, starts, 'the hurt starter does not start matchday 1')
  const after = s.world.clubs[user].lineup!
  assert.ok(![...after.starters, ...after.bench!].some((c) => c === starter || c === bench), 'the held lineup holds neither hurt clone')
  assert.deepEqual(runOn(s, 'next-decision'), { stop: 'match', steps: [] })
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 2 })
  // under the harness: lineup-invalid with both clones, answered by WM-114 with the AI lineup, and the matchday played with no stop
  assert.deepEqual(pendingDecisions(h), [{
    kind: 'lineup-invalid',
    problems: [{ code: 'injured', cloneId: starter, slotIndex: 4 }, { code: 'bench', reason: 'injured', cloneId: bench, benchIndex: 4 }],
  }])
  assert.deepEqual(nextStep(h, 'next-decision', true), { stop: 'decision' })
  const answer = harnessAnswer(h)
  assert.deepEqual(answer, { type: 'auto-pick-lineup', rotation: true })
  ok(h, answer)
  assert.deepEqual(pendingDecisions(h), [])
  assert.ok(!h.world.clubs[user].lineup!.starters.includes(starter), 'the AI lineup leaves the hurt starter out')
  const through = runOn(h, 'next-decision', { until: (x) => x.world.phase.kind === 'matchday' && x.world.phase.next === 2 })
  assert.deepEqual(through, { stop: 'until', steps: [{ type: 'play-matchday' }] })
}
