// Rows of WM-160, WM-161: an injury at a stop never locks the followed match, and a change made at once at a stop can be taken
// back until play restarts. Run by injury-stop.test.ts and by specs/adapters/match-user.ts.
import assert from 'node:assert/strict'

import {
  applyCommand, buildPackIndex, lastMinute, replay, runQuery, worldHash, type CloneId, type Command, type MatchMinuteView, type Session,
} from '../src/index.ts'
import { atMatchday } from './followed-rows.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
  return r.events
}
function refused(s: Session, cmd: unknown, code: string) {
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code)
}
const stopOf = (s: Session) => (runQuery(s, { type: 'match-state', from: 0 }) as MatchMinuteView).stop
const injured = (s: Session) => stopOf(s)!.clones.filter((c) => c.place === 'injured').map((c) => c.cloneId)
/** No injury, card or foul for the clones on the pitch: play stops only for goals, offsides and the ball out of play. */
const calm = (s: Session) => { for (const S of s.match!.f.m.sides) for (const a of S.xi) if (a) { a.nc = 0; a.cm = 0; a.foulMult = 0 } }

/** The stop's answer when it is not the one looked for: each injured clone played short. Then one minute played. */
function step(s: Session): void {
  const f = s.match!.f
  if (f.stop) for (const id of injured(s)) ok(s, { type: 'substitute', outId: id as CloneId, inId: null })
  ok(s, { type: 'advance-match', toMinute: Math.min(f.m.minute + 1, lastMinute(f)) })
}
/** Minute by minute to the next stop of `cause`; false when the match ends first. */
function toStop(s: Session, cause: string): boolean {
  do { step(s); if (!s.match) return false } while (stopOf(s)?.cause !== cause)
  return true
}
/** The match played to its end, each injured clone played short. */
const toEnd = (s: Session) => { while (s.match) step(s) }
/**
 * The first seed of the synthetic pack whose followed match stops for an injury of the user's with 3 substitutions left before the
 * match's last minute, so play can restart after the stop (g16ax-5's injury at 90+3 came after its last minute, 90, on v063).
 */
function injurySeed(): string {
  for (let k = 1; k <= 30; k++) {
    const s = atMatchday(`g16ax-${k}`)
    ok(s, { type: 'open-match' })
    if (toStop(s, 'injury') && stopOf(s)!.substitutionsLeft === 3 && s.match!.f.m.minute < lastMinute(s.match!.f)) return `g16ax-${k}`
  }
  throw new Error('no injury stop with 3 substitutions left')
}
const atInjury = (seed: string): Session => {
  const s = atMatchday(seed)
  ok(s, { type: 'open-match' })
  assert.ok(toStop(s, 'injury'))
  return s
}
/** An outfield clone on the user's pitch, other than `not`. */
const outfield = (s: Session, not: readonly number[] = []) => {
  const S = s.match!.f.m.sides[s.match!.f.side]
  return S.xi.find((a) => a !== null && a.slot !== 'GK' && !not.includes(a.id))!
}

export function mat133(): void {
  const seed = injurySeed()
  // three changes of other clones at the injury's stop
  const s = atInjury(seed), f = s.match!.f, S = f.m.sides[f.side], hurt = stopOf(s)!.cloneId!
  for (let k = 1; k <= 3; k++) {
    ok(s, { type: 'substitute', outId: outfield(s).id, inId: S.bench[0] })
    const st = stopOf(s)!
    assert.deepEqual(injured(s), [hurt], `after ${k}: the injured clone stays on the sheet`)
    assert.equal(st.substitutionsLeft, 3 - k)
    assert.equal(st.waits, k < 3, `after ${k}: the stop waits while a substitution can bring a clone on`)
  }
  refused(s, { type: 'substitute', outId: hurt, inId: S.bench[0] }, 'substitution-invalid')
  ok(s, { type: 'advance-match', toMinute: f.m.minute + 1 })
  if (s.match) {
    assert.ok(!S.xi.some((a) => a !== null && a.id === hurt), 'he does not come back')
    assert.equal(S.xi.filter((a) => a !== null).length, S.men, 'the side plays a clone short')
    assert.ok(!(stopOf(s)?.clones ?? []).some((c) => c.cloneId === hurt && c.place === 'injured'), 'once play restarts he waits no more')
  }
  // three changes called at the user's stop, made at the injury's stoppage
  const c = atMatchday(seed)
  ok(c, { type: 'open-match' })
  calm(c)
  ok(c, { type: 'advance-match', toMinute: 20 })
  ok(c, { type: 'stop-match' })
  const C = c.match!.f.m.sides[c.match!.f.side], picked: number[] = []
  for (let k = 0; k < 3; k++) {
    const out = outfield(c, picked)
    picked.push(out.id)
    ok(c, { type: 'substitute', outId: out.id, inId: C.bench[k] })
  }
  const victim = outfield(c, picked)
  victim.nc = 10
  const st = ok(c, { type: 'advance-match', toMinute: 90 })[0] as { type: string; cause: string; cloneId: number }
  assert.deepEqual([st.type, st.cause, st.cloneId], ['match-stopped', 'injury', victim.id])
  assert.equal(C.subs + C.called.length, 3, 'the three changes are made or still called')
  assert.equal(stopOf(c)!.substitutionsLeft, 0)
  assert.deepEqual(injured(c), [victim.id], 'the injured clone is on the sheet')
  assert.equal(stopOf(c)!.waits, false, 'no substitution can bring anyone on, so the stop does not wait')
  ok(c, { type: 'advance-match', toMinute: c.match!.f.m.minute + 1 })
}

export function mat134(): void {
  const seed = injurySeed()
  // a change made at once at the injury's stop for another clone, taken back: the match is the one where it was never made
  const a = atInjury(seed), b = atInjury(seed)
  const fa = a.match!.f, A = fa.m.sides[fa.side], hurt = stopOf(a)!.cloneId! as CloneId
  const out = outfield(a), slot = out.slot, i = A.xi.indexOf(out), bench = [...A.bench], inId = A.bench[2], trace = fa.m.trace!.length
  refused(a, { type: 'take-back-change', cloneId: inId }, 'take-back-invalid')
  ok(a, { type: 'substitute', outId: out.id, inId })
  assert.deepEqual(stopOf(a)!.made, [{ outId: out.id, inId }])
  ok(a, { type: 'take-back-change', cloneId: inId })
  assert.equal(A.xi[i], out, 'he is back on his place')
  assert.equal(out.slot, slot)
  assert.deepEqual(A.bench, bench, 'the substitute is back on the bench, in his order')
  assert.equal(stopOf(a)!.substitutionsLeft, 3, 'the substitution is free again')
  assert.deepEqual(stopOf(a)!.made, [])
  assert.deepEqual([stopOf(a)!.waits, injured(a)], [true, [hurt]])
  assert.equal(fa.m.trace!.length, trace, 'nothing is recorded until play restarts')
  refused(a, { type: 'take-back-change', cloneId: inId }, 'take-back-invalid')
  // the injured clone's change taken back: he waits again; played short and taken back: he waits again
  ok(a, { type: 'substitute', outId: hurt, inId: A.bench[0] })
  assert.deepEqual([stopOf(a)!.waits, injured(a)], [false, []])
  ok(a, { type: 'take-back-change', cloneId: bench[0] })
  assert.deepEqual([stopOf(a)!.waits, injured(a), stopOf(a)!.substitutionsLeft], [true, [hurt], 3])
  ok(a, { type: 'substitute', outId: hurt, inId: null })
  assert.deepEqual(stopOf(a)!.made, [{ outId: hurt, inId: null }])
  ok(a, { type: 'take-back-change', cloneId: hurt })
  assert.deepEqual([stopOf(a)!.waits, injured(a)], [true, [hurt]])
  // a substitute taken off by a later change of the stop: that change is taken back first
  const in1 = A.bench[0], in2 = A.bench[1]
  ok(a, { type: 'substitute', outId: hurt, inId: in1 })
  ok(a, { type: 'substitute', outId: in1, inId: in2 })
  assert.deepEqual(stopOf(a)!.made, [{ outId: in1, inId: in2 }], 'a change whose substitute has left is not offered')
  refused(a, { type: 'take-back-change', cloneId: in1 }, 'take-back-invalid')
  ok(a, { type: 'take-back-change', cloneId: in2 })
  ok(a, { type: 'take-back-change', cloneId: in1 })
  assert.deepEqual([A.bench, stopOf(a)!.substitutionsLeft, injured(a)], [bench, 3, [hurt]])
  // both played on, the injured clone short: the same match, record and world
  toEnd(a); toEnd(b)
  assert.equal(worldHash(a.world), worldHash(b.world), 'the world of the match where nothing was changed')
  assert.deepEqual(a.ended!.f.m.trace, b.ended!.f.m.trace, 'the same record')
  assert.equal(worldHash(replay(pack, { seed, userClubId: pack.league.clubIds[2], ...testUser(pack) }, a.journal).world), worldHash(a.world), 'the journal replays it')
  // a change kept is recorded when play restarts, at the stop's minute; outside a stop nothing is taken back
  const k = atInjury(seed), fk = k.match!.f, K = fk.m.sides[fk.side], kept = K.bench[0], at = [fk.m.minute, fk.m.plus], n = fk.m.trace!.length
  ok(k, { type: 'substitute', outId: stopOf(k)!.cloneId! as CloneId, inId: kept })
  assert.equal(fk.m.trace!.length, n)
  ok(k, { type: 'advance-match', toMinute: fk.m.minute + 1 })
  const e = fk.m.trace!.slice(n).find((x) => x.kind === 'injury-sub')!
  assert.deepEqual([e.cloneId, e.minute, e.plus], [kept, ...at])
  if (k.match && !fk.stop) refused(k, { type: 'take-back-change', cloneId: kept }, 'not-in-a-stop')
  // at half-time
  const h = atMatchday(seed)
  ok(h, { type: 'open-match' })
  assert.ok(toStop(h, 'half-time'))
  const H = h.match!.f.m.sides[h.match!.f.side], ho = outfield(h), hb = [...H.bench], subs = H.subs
  ok(h, { type: 'substitute', outId: ho.id, inId: hb[0] })
  ok(h, { type: 'take-back-change', cloneId: hb[0] })
  assert.deepEqual([H.bench, H.subs, H.xi.includes(ho)], [hb, subs, true])
}
