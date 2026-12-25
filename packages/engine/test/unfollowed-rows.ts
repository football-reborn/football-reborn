// Rows of WM-160, WM-162, WM-234: in a
// match of the user's club that he does not follow, his manager makes WM-162's changes from his own minute of WM-234, with the user's
// lineup, bench and sliders; a match he follows makes only the changes he makes. Run by unfollowed.test.ts and by
// specs/adapters/match-user.ts, whose MAT-139 and MAT-140 play the cup match and the friendly on the four-league world.
import assert from 'node:assert/strict'

import type { RuntimePack } from '@football-reborn/contract'

import {
  WM162, applyCommand, buildPackIndex, createCareer, lastMinute, nextStep, pendingDecisions, schedule,
  type Command, type Lineup, type MatchResult, type PackIndex, type Session, type Tactics,
} from '../src/index.ts'
import type { MatchRecord } from '../src/report.ts'
import { syntheticRuntimePack, testCoach, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const SEEDS = Array.from({ length: 6 }, (_, i) => `g111-${i + 1}`)
/** Sliders no AI fit gives a side by chance on every seed, so the match's sliders are the user's. */
const SLIDERS: Tactics = { tempo: 2, width: 4, pressing: 2, lineHeight: 4, passingStyle: 2, mentality: 3 }

function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
/** the AI clubs' bids for the user's clones, turned down; no other decision may wait. */
export function declineAll(s: Session): void {
  for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
  assert.deepEqual(pendingDecisions(s), [])
}
/** A career on `p` after the draft, at matchday 1, with the user's sliders set to SLIDERS. */
function atMatchday(seed: string, p: PackIndex = pack): Session {
  const s = createCareer(p, { seed, userClubId: p.league.clubIds[2], ...testUser(p) }) as Session
  ok(s, { type: 'auto-complete-draft' })
  while (s.world.phase.kind !== 'matchday') { declineAll(s); ok(s, { type: 'advance-window-day' }) }
  declineAll(s)
  ok(s, { type: 'set-tactics', tactics: SLIDERS })
  return s
}

const sideName = (side: 0 | 1): 'home' | 'away' => (side === 0 ? 'home' : 'away')
/** The substitutions of `side` that replace no clone hurt at that minute: the changes WM-162 calls, or the user's at his stops. */
export function changes(r: MatchResult, side: 'home' | 'away'): MatchResult['substitutions'] {
  return r.substitutions.filter((x) => x.side === side && !r.injuries.some((i) => i.side === side && i.cloneId === x.outId && i.minute === x.minute && i.plus === x.plus))
}
/** The record of the user's league match of the date just played. */
const userRecord = (s: Session): MatchRecord => {
  const rec = (s.records ?? []).find((r) => r.competition === 0 && (r.m.ctx.fixture.homeId === s.world.userClubId || r.m.ctx.fixture.awayId === s.world.userClubId))
  assert.ok(rec, 'the user played a league match on the date')
  return rec
}

/**
 * The checks every unfollowed match of the user's passes: his side played the lineup and bench he held (`held`; null for a cup match,
 * whose lineup is his made full for the cup), the sliders he set, at most 3 substitutions each of a clone of his bench, and each of
 * its changes was called by WM-162 at a minute of its own from `subFrom`. Returns the number of those changes and the first minute.
 */
export function managerChanges(rec: MatchRecord, held: Lineup | null, sliders: Tactics): { made: number; first: number } {
  const side = sideName(rec.side), ms = rec.side === 0 ? rec.m.ctx.home : rec.m.ctx.away, r = rec.result
  if (held) {
    assert.equal(r.lineups[side].formation, held.formation, 'his formation')
    assert.deepEqual(r.lineups[side].starters, held.starters, 'his eleven')
    assert.deepEqual(ms.bench, held.bench, 'his bench')
  }
  assert.deepEqual(ms.tactics, sliders, 'his sliders')
  const subs = r.substitutions.filter((x) => x.side === side)
  assert.ok(subs.length <= 3, 'within the 3 of WM-161')
  for (const x of subs) assert.ok(ms.bench.includes(x.inId), `clone ${x.inId} comes on from his bench`)
  const called = rec.m.trace!.filter((e) => e.kind === 'called' && e.side === side)
  const subFrom = ms.subFrom ?? WM162.from
  for (const e of called) {
    assert.ok(e.minute >= subFrom && (e.minute - WM162.from) % WM162.every === 0 && e.plus === 0, `a change called at ${e.minute}+${e.plus}, from ${subFrom}`)
  }
  const made = changes(r, side)
  assert.equal(made.length, called.filter((e) => made.some((x) => x.inId === e.cloneId)).length, 'every change of his side was called by WM-162')
  return { made: made.length, first: called.length ? Math.min(...called.map((e) => e.minute)) : Infinity }
}

/** MAT-135: matchday 1 played with Result only on six seeds: his manager's changes, with his lineup, bench and sliders. */
export function mat135(): void {
  let made = 0
  for (const seed of SEEDS) {
    const s = atMatchday(seed)
    const held = structuredClone(s.world.clubs[s.world.userClubId!].lineup!)
    ok(s, { type: 'play-matchday' })
    const rec = userRecord(s)
    made += managerChanges(rec, held, SLIDERS).made
    assert.deepEqual(s.world.clubs[s.world.userClubId!].tactics, SLIDERS, `${seed}: his sliders stay his`)
  }
  assert.ok(made >= SEEDS.length, `his manager's changes over ${SEEDS.length} matches: ${made}`)
}

/** The synthetic pack with the user's manager's game reading set to `reading` (0–255). */
function readingPack(reading: number): PackIndex {
  const rp = structuredClone(syntheticRuntimePack()) as RuntimePack
  const id = testCoach(pack)
  rp.coaches = rp.coaches.map((c) => (c.id === id ? { ...c, reading } : c))
  return buildPackIndex(rp, `synthetic-reading-${reading}`)
}

/** MAT-136: the user's manager reads the game well (first change from 60) or poorly (from 70): his side's first change is at his minute. */
export function mat136(): void {
  for (const [reading, minute] of [[255, 60], [0, 70]] as const) {
    const p = readingPack(reading)
    let first = Infinity, made = 0
    for (const seed of SEEDS) {
      const s = atMatchday(seed, p)
      const held = structuredClone(s.world.clubs[s.world.userClubId!].lineup!)
      ok(s, { type: 'play-matchday' })
      const rec = userRecord(s)
      assert.equal((rec.side === 0 ? rec.m.ctx.home : rec.m.ctx.away).subFrom, minute, `${seed}: his manager's minute`)
      const c = managerChanges(rec, held, SLIDERS)
      first = Math.min(first, c.first); made += c.made
    }
    assert.ok(made > 0, `reading ${reading}: his manager made changes`)
    assert.equal(first, minute, `reading ${reading}: the earliest change called over the seeds`)
  }
}

/**
 * MAT-137: the same matchday followed to its end with Continue, each injury of his answered by playing short, makes no change he did
 * not make, while the same matchday played with Result only makes his manager's.
 */
export function mat137(): void {
  let simulated = 0
  for (const seed of SEEDS) {
    const a = atMatchday(seed)
    ok(a, { type: 'play-matchday' })
    simulated += changes(userRecord(a).result, sideName(userRecord(a).side)).length
    const b = atMatchday(seed)
    ok(b, { type: 'open-match' })
    const f = b.match!.f, side = sideName(f.side)
    while (b.match) {
      for (const x of [...f.short]) ok(b, { type: 'substitute', outId: x.app.id, inId: null })
      ok(b, { type: 'advance-match', toMinute: Math.min(f.m.minute + 1, lastMinute(f)) })
    }
    const r = userRecord(b).result
    assert.deepEqual(r.substitutions.filter((x) => x.side === side), [], `${seed}: a followed match makes no change he did not make`)
    assert.deepEqual(f.m.trace!.filter((e) => e.kind === 'called' && e.side === side), [], `${seed}: nothing called for his side`)
  }
  assert.ok(simulated >= SEEDS.length, `his manager's changes with Result only: ${simulated}`)
}

/** MAT-138: Simulate to matchday 4 plays matchdays 1–3 as Result only: each of his matches makes his manager's changes, from his bench. */
export function mat138(): void {
  const s = createCareer(pack, { seed: 'g111-simulate', userClubId: pack.league.clubIds[2], ...testUser(pack) }) as Session
  ok(s, { type: 'auto-complete-draft' })
  for (let n = 0; n < 200; n++) {
    const step = nextStep(s, { matchday: 4 })
    if ('stop' in step) {
      if (step.stop === 'target-reached') break
      assert.equal(step.stop, 'decision')
      declineAll(s)
      continue
    }
    ok(s, step)
  }
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 4 })
  const user = s.world.userClubId!, ds = s.world.seasonState.divisions[0]
  const mine = schedule(ds.positions).filter((f) => f.matchday < 4 && (f.homeId === user || f.awayId === user))
    .map((f) => ({ r: ds.results[f.index]!, side: f.homeId === user ? 'home' as const : 'away' as const }))
  assert.equal(mine.length, 3, 'his matches of matchdays 1–3')
  assert.ok(mine.every(({ r }) => r), 'each played')
  let made = 0
  for (const { r, side } of mine) {
    const subs = r.substitutions.filter((x) => x.side === side)
    assert.ok(subs.length <= 3)
    for (const x of subs) assert.ok(r.lineups[side].bench!.includes(x.inId), `clone ${x.inId} comes on from his bench`)
    made += changes(r, side).length
  }
  assert.ok(made >= 3, `his manager's changes over matchdays 1–3: ${made}`)
}
