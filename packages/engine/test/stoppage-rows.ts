// Rows of WM-161, WM-162: a substitution is made only when play is stopped. Run by stoppage.test.ts and by
// specs/adapters/match-user.ts.
import assert from 'node:assert/strict'

import { WM153, applyCommand, lastMinute, runQuery, worldHash, type CloneId, type Command, type FollowedMatch, type MatchEvent, type MatchMinuteView, type Session } from '../src/index.ts'
import { atMatchday } from './followed-rows.ts'

function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
  return r.events
}
function refused(s: Session, cmd: Command, code: string) {
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code)
}
const stopOf = (s: Session) => (runQuery(s, { type: 'match-state', from: 0 }) as MatchMinuteView).stop!
/** No injury, card or foul for the clones on the pitch: play stops only for goals, offsides and the ball out of play. */
const calm = (s: Session) => { for (const S of s.match!.f.m.sides) for (const a of S.xi) if (a) { a.nc = 0; a.cm = 0; a.foulMult = 0 } }

// Play stops after an action that ends in one of these kinds, or with one of these events in it (WM-161).
const STOP_ACTS = new Set(['goal', 'own-goal', 'foul', 'offside', 'wide', 'throw-in', 'corner', 'goal-kick'])
const STOP_EVENTS = new Set(['foul', 'offside', 'corner', 'throw-in', 'goal-kick', 'injury', 'red', 'second-yellow'])
const KICK_OFFS = new Set([46, 91, 106])
const same = (a: MatchEvent, b: MatchEvent) => a.minute === b.minute && a.plus === b.plus
/** Whether the action `a` (the last part of its place) stopped play. */
function stops(t: readonly MatchEvent[], a: MatchEvent): boolean {
  return STOP_ACTS.has(a.kind) || t.some((x) => !x.act && same(x, a) && x.place === a.place && STOP_EVENTS.has(x.kind))
}
/** Whether play was stopped where the event at index k of the record stands: after an action that stopped it, or before a minute's first
 * action at a half's kick-off or after an injury there. */
function stoppedAt(t: readonly MatchEvent[], k: number): boolean {
  const e = t[k]
  if (e.place < 0) return (KICK_OFFS.has(e.minute) && e.plus === 0) || t.slice(0, k).some((x) => same(x, e) && x.place < 0 && x.kind === 'injury')
  return stops(t, t.slice(0, k).findLast((x) => x.act && same(x, e) && x.place === e.place)!)
}
/** Every action recorded strictly between indices `from` and `to` went on with the ball in play. */
function playedOn(t: readonly MatchEvent[], from: number, to: number): boolean {
  for (let k = from + 1; k < to; k++) if (t[k].act && (k + 1 >= t.length || !t[k + 1].act || t[k + 1].place !== t[k].place) && stops(t, t[k])) return false
  return true
}

export function mat123(): void {
  const s = atMatchday('g16w')
  ok(s, { type: 'open-match' })
  const f = s.match!.f, m = f.m, S = m.sides[f.side], t = m.trace!
  calm(s)
  ok(s, { type: 'advance-match', toMinute: 20 })
  ok(s, { type: 'stop-match' })
  const left = stopOf(s).substitutionsLeft, out = S.xi.find((a) => a !== null && a.slot !== 'GK')!, inId = S.bench[0]
  const other = S.xi.find((a) => a !== null && a.slot !== 'GK' && a !== out)!
  ok(s, { type: 'substitute', outId: out.id, inId })
  assert.equal(stopOf(s).substitutionsLeft, left - 1, 'a called change counts among the 3')
  assert.deepEqual(stopOf(s).called, [{ outId: out.id, inId }])
  assert.ok(S.xi.includes(out) && S.bench.includes(inId), 'both clones stay where they are')
  refused(s, { type: 'substitute', outId: out.id, inId: S.bench[1] }, 'substitution-invalid')
  refused(s, { type: 'substitute', outId: other.id, inId }, 'substitution-invalid')
  const call = t.length - 1
  assert.deepEqual([t[call].kind, t[call].cloneId, t[call].otherId], ['called', inId, out.id])
  while (S.called.length) ok(s, { type: 'advance-match', toMinute: m.minute + 1 })
  const k = t.findIndex((e, j) => j > call && e.kind === 'sub' && e.otherId === out.id)
  assert.ok(k > call, 'the change is made')
  assert.equal(t[k].cloneId, inId)
  assert.ok(t.slice(call, k).some((e) => e.act), 'not before the next action')
  assert.ok(stoppedAt(t, k), `made where play stopped: ${JSON.stringify(t[k])}`)
  assert.ok(playedOn(t, call, t.findLastIndex((e, j) => j < k && e.act)), 'at the first stoppage after the call')
  // the change can follow the minute's last action; play goes on in the next minute 
  if (!t.slice(k + 1).some((e) => e.act)) ok(s, { type: 'advance-match', toMinute: m.minute + 1 })
  const act = t.findIndex((e, j) => j > k && e.act)
  assert.ok(act > k, 'play goes on after it')
  assert.ok(S.apps.some((a) => a.id === inId && a.from === t[k].minute), 'he plays from the next action')
  // a change called, then withdrawn
  ok(s, { type: 'advance-match', toMinute: Math.max(30, m.minute + 1) })
  ok(s, { type: 'stop-match' })
  const left2 = stopOf(s).substitutionsLeft, out2 = S.xi.find((a) => a !== null && a.slot !== 'GK' && a.id !== inId)!, in2 = S.bench[0]
  ok(s, { type: 'substitute', outId: out2.id, inId: in2 })
  ok(s, { type: 'withdraw-substitution', inId: in2 })
  assert.equal(stopOf(s).substitutionsLeft, left2, 'the substitution is free again')
  assert.deepEqual(stopOf(s).called, [])
  assert.deepEqual([t.at(-1)!.kind, t.at(-1)!.cloneId, t.at(-1)!.otherId], ['withdrawn', in2, out2.id])
  refused(s, { type: 'withdraw-substitution', inId: in2 }, 'withdrawal-invalid')
  const w = t.length
  ok(s, { type: 'advance-match', toMinute: m.minute + 5 })
  assert.ok(!t.slice(w).some((e) => e.kind === 'sub' && (e.cloneId === in2 || e.otherId === out2.id)), 'the change withdrawn is never made')
  assert.ok(S.bench.includes(in2) && S.xi.includes(out2))
  refused(s, { type: 'withdraw-substitution', inId: in2 }, 'not-in-a-stop')
}

export function mat124(): void {
  // half-time
  const s = atMatchday('g16w')
  ok(s, { type: 'open-match' })
  const f = s.match!.f, m = f.m, S = m.sides[f.side], t = m.trace!
  calm(s)
  const ev = ok(s, { type: 'advance-match', toMinute: 60 })[0] as { cause: string }
  assert.equal(ev.cause, 'half-time')
  const out = S.xi.find((a) => a !== null && a.slot !== 'GK')!, inId = S.bench[0], subs = S.subs, n = t.length
  ok(s, { type: 'substitute', outId: out.id, inId })
  assert.equal(S.subs, subs + 1, 'made at once')
  assert.ok(S.xi.some((a) => a !== null && a.id === inId) && !S.xi.includes(out))
  assert.ok(!t.slice(n).some((e) => e.kind === 'called'), 'nothing called')
  assert.deepEqual(stopOf(s).called, [])
  // an injury of a user's clone
  const hurt = S.xi.find((a) => a !== null && a.slot !== 'GK' && a.id !== inId)!
  hurt.nc = 10
  const st = ok(s, { type: 'advance-match', toMinute: 90 })[0] as { cause: string; cloneId: number }
  assert.deepEqual([st.cause, st.cloneId], ['injury', hurt.id])
  const in2 = S.bench[0], m2 = t.length
  ok(s, { type: 'substitute', outId: hurt.id, inId: in2 })
  assert.equal(S.subs, subs + 2, 'made at once')
  assert.ok(S.xi.some((a) => a !== null && a.id === in2))
  assert.ok(!t.slice(m2).some((e) => e.kind === 'called'))
}

/** The followed match on `seed` played to its end, each injury of the user's answered with the side a clone short. */
function followedToEnd(s: Session, stopWhen: () => boolean = () => false): number {
  ok(s, { type: 'open-match' })
  const f = s.match!.f
  let stopped = 0
  while (s.match) {
    for (const x of [...f.short]) ok(s, { type: 'substitute', outId: x.app.id, inId: null })
    ok(s, { type: 'advance-match', toMinute: Math.min(f.m.minute + 1, lastMinute(f)) })
    if (s.match && !f.stop && stopWhen()) { ok(s, { type: 'stop-match' }); stopped++ }
  }
  return stopped
}

export function mat125(): void {
  let made = 0
  for (const seed of Array.from({ length: 6 }, (_, i) => `g16w-${i + 1}`)) {
    const s = atMatchday(seed)
    let f: FollowedMatch | undefined
    followedToEnd(s, () => { f ??= s.match!.f; return false })
    const t = f!.m.trace!, side = f!.side === 0 ? 'away' : 'home'
    let open = 0, subs = 0
    t.forEach((e, k) => {
      if (e.side !== side) return
      if (e.kind === 'called') {
        open++
        assert.equal(open, 1, 'one change called at a time')
        assert.ok(e.minute >= 60 && e.minute % 5 === 0 && e.plus === 0 && e.place === -1, `called at the start of ${e.minute}+${e.plus}`)
      }
      if (e.kind === 'lapsed') open--
      if (e.kind === 'sub') {
        const c = t.findLastIndex((x, j) => j < k && x.kind === 'called' && x.side === side)
        assert.ok(c >= 0 && t[c].cloneId === e.cloneId && t[c].otherId === e.otherId, 'an AI substitution is called first')
        assert.ok(t.slice(c, k).some((x) => x.act), 'and made after an action')
        assert.ok(stoppedAt(t, k), `made where play stopped: ${JSON.stringify(e)}`)
        assert.ok(playedOn(t, c, t.findLastIndex((x, j) => j < k && x.act)), 'at the first stoppage after the call')
        open--; subs++; made++
      }
      if (e.kind === 'injury-sub') subs++
    })
    assert.ok(subs <= 3, `${seed}: ${subs} substitutions`)
  }
  assert.ok(made >= 6, `AI substitutions made: ${made}`)
}

export function mat126(): void {
  let compared = 0, waiting = 0
  // sixteen seeds; on v063 the AI's called change is still waiting at a minute's end in g16w-2, g16w-6 and g16w-14 only
  for (const seed of Array.from({ length: 16 }, (_, i) => `g16w-${i + 1}`)) {
    // the copy is the same match followed with no stop of the user's, since play-matchday's makes his manager's changes
    const a = atMatchday(seed)
    followedToEnd(a)
    const b = atMatchday(seed)
    // the user's Stop after every minute at which the AI side has a change called and not yet made
    const n = followedToEnd(b, () => { const f = b.match!.f; return f.m.sides[1 - f.side].called.length > 0 })
    if (b.journal.some((j) => j.type === 'substitute') || a.journal.some((j) => j.type === 'substitute')) continue   // an injury of the user's waits for his answer in a followed match 
    assert.equal(worldHash(b.world), worldHash(a.world), seed)
    const subsOf = (s: Session) => s.world.seasonState.divisions.flatMap((d) => d.results).flatMap((r) => r?.substitutions ?? [])
    assert.deepEqual(subsOf(b), subsOf(a), `${seed}: the same changes at the same minutes`)
    waiting += n; compared++
  }
  assert.ok(compared >= 3, `matches compared: ${compared}`)
  assert.ok(waiting >= 3, `stops taken with an AI change called: ${waiting}`)
}

// Play stopped after the action `a` other than by an injury in it: its kind, or an event of its place before index `to` of the record.
const DEAD_EVENTS = new Set(['foul', 'offside', 'corner', 'throw-in', 'goal-kick', 'red', 'second-yellow'])
function deadAfter(t: readonly MatchEvent[], a: MatchEvent, to: number): boolean {
  return STOP_ACTS.has(a.kind) || t.slice(0, to).some((x) => !x.act && same(x, a) && x.place === a.place && DEAD_EVENTS.has(x.kind))
}

export function mat127(): void {
  let put = 0
  for (const seed of Array.from({ length: 12 }, (_, i) => `g16w-${i + 1}`)) {
    const s = atMatchday(seed)
    let f: FollowedMatch | undefined
    followedToEnd(s, () => { f ??= s.match!.f; return false })
    const t = f!.m.trace!
    t.forEach((e, k) => {
      if (e.kind === 'injury' && e.place >= 0) {
        const a = t.findLast((x) => x.act && same(x, e) && x.place === e.place)!
        const out = t.slice(0, k).some((x) => x.kind === 'put-out' && same(x, e) && x.place === e.place)
        if (!deadAfter(t, a, k) && !out) {
          assert.ok(t.slice(k).some((x) => x.kind === 'put-out' && same(x, e) && x.place === e.place), `${seed}: a clone hurt with the ball in play has it put out: ${JSON.stringify(e)}`)
        }
      }
      if (e.kind !== 'put-out') return
      put++
      const hurt = t.slice(0, k).findLast((x) => x.kind === 'injury' && x.cloneId === e.cloneId)
      assert.ok(hurt && same(hurt, e) && hurt.place === e.place, `${seed}: put out for the clone hurt there`)
      const a = t.slice(0, k).findLast((x) => x.act)!
      if (e.place >= 0) assert.ok(!deadAfter(t, a, k), `${seed}: only with the ball in play`)
      else assert.ok(!(KICK_OFFS.has(e.minute) && e.plus === 0) && !deadAfter(t, a, k), `${seed}: only with the ball in play at the minute's start`)
      assert.equal(e.side, a.toSide, `${seed}: by the side in possession`)
      const th = t[k + 1], next = t.findIndex((x, j) => j > k && x.act)
      assert.ok(th.kind === 'throw-in' && th.side !== e.side, `${seed}: a throw-in to the other side`)
      if (next > 0) {
        assert.ok(t[next].setPiece === 'throw-in' && t[next].side !== e.side, `${seed}: play restarts with the other side's throw-in`)
        assert.ok(t.slice(k, next).some((x) => (x.kind === 'injury-sub' && x.otherId === e.cloneId) || (x.kind === 'short' && x.cloneId === e.cloneId)),
          `${seed}: the injured clone's change is made before play restarts`)
      }
      // every change called is made there too
      for (const S of ['home', 'away']) {
        const c = t.slice(0, k).findLastIndex((x) => x.kind === 'called' && x.side === S)
        if (c < 0 || t.slice(c, k).some((x) => x.side === S && (x.kind === 'sub' || x.kind === 'lapsed' || x.kind === 'withdrawn'))) continue
        assert.ok(next < 0 || t.slice(k, next).some((x) => x.side === S && (x.kind === 'sub' || x.kind === 'lapsed')), `${seed}: the ${S} side's called change is made at the ball put out`)
      }
    })
  }
  assert.ok(put >= 3, `balls put out: ${put}`)
}

/**
 * the stop event of the followed match's last stop, the user's event that caused it (the last injury, red or second-yellow of
 * the clone the stop names before it), and the actions of that minute after the action that caused it and before the stop.
 */
function causedStop(t: readonly MatchEvent[], side: 'home' | 'away') {
  const stopK = t.findLastIndex((e) => e.kind === 'stop')
  assert.ok(stopK >= 0, 'no stop event in the record')
  const stop = t[stopK]
  const causeK = t.findLastIndex((e, k) => k < stopK && !e.act && e.side === side
    && (e.kind === 'injury' || e.kind === 'red' || e.kind === 'second-yellow') && e.cloneId === stop.cloneId)
  assert.ok(causeK >= 0, `${stop.minute}+${stop.plus} place ${stop.place}: no causing event before the stop: ${JSON.stringify(stop)}`)
  const cause = t[causeK]
  // The record of the action a cause happens in is written at the action's end, after the cause's event; the minute's other actions
  // are those after that record (or after the event itself at the minute's start, place −1).
  const causeAct = cause.place >= 0
    ? t.findLastIndex((e, k) => k < stopK && e.act && e.minute === cause.minute && e.plus === cause.plus && e.place === cause.place)
    : causeK
  const from = Math.max(causeK, causeAct)
  const actionsBetween = t.slice(from + 1, stopK).filter((e) => e.act).length
  return { stopK, stop, causeK, cause, actionsBetween }
}
/** the first bench clone not yet used, or null when no substitution remains. */
const benchFor = (s: Session): CloneId | null => {
  const f = s.match!.f, S = f.m.sides[f.side]
  return stopOf(s).substitutionsLeft > 0 && S.bench.length ? S.bench[0] : null
}

/**
 * minute by minute with the user's starters prone to contact injuries, answering each injury stop with a bench clone while
 * substitutions remain; true once an injury at the minute's first action and one at its last have been met, and the first action's
 * injury answered with a bench clone was checked. `s` continues the match already opened and calmed.
 */
function injuryPlaces(seed: string, s?: Session): boolean {
  if (!s) {
    s = atMatchday(seed)
    ok(s, { type: 'open-match' })
    calm(s)
  }
  const f = s.match!.f, S = f.m.sides[f.side], t = f.m.trace!
  const side = f.side === 0 ? 'home' : 'away'
  const places = new Set<number>()
  let pending0: { stopK: number; minute: number; plus: number; outId: CloneId; inId: CloneId } | null = null
  let checked0 = false
  while (s.match) {
    if (checked0 && places.has(WM153.actions - 1)) break
    if (f.stop) {
      const st = stopOf(s)
      if (st.cause === 'injury') {
        const r = causedStop(t, side)
        const where = `${seed} ${r.stop.minute}+${r.stop.plus} place ${r.cause.place}`
        assert.equal(r.actionsBetween, 0, `${where}: ${r.actionsBetween} actions between the injury and the stop`)
        places.add(r.cause.place)
        const outId = st.cloneId as CloneId, inId = benchFor(s)
        ok(s, { type: 'substitute', outId, inId })
        if (r.cause.place === 0 && !pending0 && inId !== null) pending0 = { stopK: r.stopK, minute: r.stop.minute, plus: r.stop.plus, outId, inId }
      } else if (f.stop.waits) {
        ok(s, { type: 'substitute', outId: stopOf(s).cloneId as CloneId, inId: benchFor(s) })
      }
    }
    if (!s.match) break
    const men = S.xi.filter((a) => a !== null).length
    for (const a of S.xi) if (a) { a.cm = men >= 8 ? 150 : 0; a.nc = 0 }
    ok(s, { type: 'advance-match', toMinute: Math.min(f.m.minute + 1, lastMinute(f)) })
    if (pending0 && !checked0) {
      const acts = t.filter((e) => e.act && e.minute === pending0!.minute && e.plus === pending0!.plus)
      if (acts.length >= WM153.actions || !f.stop) {
        const where: string = `${seed} ${pending0.minute}+${pending0.plus} place 0`
        const subK = t.findIndex((e, k) => k > pending0!.stopK && e.kind === 'injury-sub' && e.cloneId === pending0!.inId && e.otherId === pending0!.outId)
        const nextAct = t.findIndex((e, k) => k > pending0!.stopK && e.act && e.minute === pending0!.minute && e.plus === pending0!.plus)
        assert.ok(subK > pending0.stopK, `${where}: the injury-sub event comes after the stop`)
        assert.ok(nextAct > pending0.stopK, `${where}: the minute's next action comes after the stop`)
        assert.ok(subK < nextAct, `${where}: the injury-sub event comes before the minute's next action`)
        assert.equal(acts.length, WM153.actions, `${where}: ${acts.length} actions in the stop's minute`)
        checked0 = true
      }
    }
  }
  if (pending0 && !checked0) assert.fail(`${seed} ${pending0.minute}+${pending0.plus} place 0: the minute's actions were not completed after the stop`)
  return checked0 && places.has(WM153.actions - 1)
}

export function mat151(): void {
  // (a) a minute-start injury on g16w
  const s = atMatchday('g16w')
  ok(s, { type: 'open-match' })
  const f = s.match!.f, m = f.m, S = m.sides[f.side], t = m.trace!
  calm(s)
  ok(s, { type: 'advance-match', toMinute: 20 })
  const hurt = S.xi.find((a) => a !== null && a.slot !== 'GK')!
  hurt.nc = 10
  ok(s, { type: 'advance-match', toMinute: 30 })
  const st = stopOf(s)
  assert.deepEqual([st.cause, st.cloneId], ['injury', hurt.id], `g16w: the minute-start injury stop: ${JSON.stringify(st)}`)
  const side = f.side === 0 ? 'home' : 'away'
  const a = causedStop(t, side)
  const whereA = `g16w ${a.stop.minute}+${a.stop.plus} place ${a.cause.place}`
  assert.equal(a.cause.place, -1, `${whereA}: the injury at the minute's start`)
  assert.equal(a.actionsBetween, 0, `${whereA}: ${a.actionsBetween} actions between the injury and the stop`)
  const bench = S.bench[0]
  ok(s, { type: 'substitute', outId: hurt.id, inId: bench })
  ok(s, { type: 'advance-match', toMinute: f.m.minute + 1 })
  const subK = t.findIndex((e, k) => k > a.stopK && e.kind === 'injury-sub' && e.cloneId === bench && e.otherId === hurt.id)
  const firstAct = t.findIndex((e, k) => k > a.stopK && e.act && e.minute === a.stop.minute && e.plus === a.stop.plus)
  assert.ok(subK > a.stopK, `${whereA}: the injury-sub event comes after the stop`)
  assert.ok(firstAct > a.stopK, `${whereA}: the minute's first action comes after the stop`)
  assert.ok(subK < firstAct, `${whereA}: the injury-sub event comes before the minute's first action after the stop`)
  const actsA = t.filter((e) => e.act && e.minute === a.stop.minute && e.plus === a.stop.plus).length
  assert.equal(actsA, WM153.actions, `${whereA}: ${actsA} actions in the stop's minute`)

  // (b) injuries in an action, minute by minute
  let found = injuryPlaces('g16w', s)
  if (!found) {
    for (let k = 1; k <= 12 && !found; k++) found = injuryPlaces(`g16w-${k}`)
  }
  assert.ok(found, `no seed g16w, g16w-1…g16w-12 gave an injury of the user's at the minute's first and last action`)
}

export function mat152(): void {
  // from g16w-1, as on g16w (and g16w-11, g16w-12) the user's side, still at 30 times the fouls, has a second clone sent off in
  // the next minute before the check; g16w-1…g16w-10 each pass
  for (const seed of Array.from({ length: 12 }, (_, i) => `g16w-${i + 1}`)) {
    const s = atMatchday(seed)
    ok(s, { type: 'open-match' })
    calm(s)
    const f = s.match!.f, S = f.m.sides[f.side], t = f.m.trace!
    const side = f.side === 0 ? 'home' : 'away'
    let menBefore = S.xi.filter((a) => a !== null).length
    let done = false
    while (s.match && !done) {
      if (f.stop) {
        const st = stopOf(s)
        if (st.cause === 'sending-off') {
          const r = causedStop(t, side)
          if (r.cause.place === 0 || r.cause.place === 1) {
            const where = `${seed} ${r.stop.minute}+${r.stop.plus} place ${r.cause.place}`
            assert.equal(r.actionsBetween, 0, `${where}: ${r.actionsBetween} actions between the card and the stop`)
            // one minute with no change; another card may stop the minute again before it is complete
            for (let n = 0; n < 10 && s.match; n++) {
              ok(s, { type: 'advance-match', toMinute: Math.min(f.m.minute + 1, lastMinute(f)) })
              if (t.filter((e) => e.act && e.minute === r.stop.minute && e.plus === r.stop.plus).length >= WM153.actions || !s.match) break
              if (f.stop?.waits) break
            }
            const acts = t.filter((e) => e.act && e.minute === r.stop.minute && e.plus === r.stop.plus).length
            assert.equal(acts, WM153.actions, `${where}: ${acts} actions in the stop's minute`)
            const later = t.slice(r.stopK + 1).filter((e) => e.act && e.minute === r.stop.minute && e.plus === r.stop.plus).length
            assert.equal(later, WM153.actions - 1 - r.cause.place, `${where}: ${later} actions of the minute after the stop`)
            const sends = t.filter((e) => !e.act && e.side === side && (e.kind === 'red' || e.kind === 'second-yellow')
              && e.minute === r.stop.minute && e.plus === r.stop.plus).length
            assert.ok(sends >= 1, `${where}: ${sends} sending-off events of the minute`)
            // the minute played after the stop may hold another sending-off of the side, with its own event (on g16w a red
            // at 4+0 follows the one at 3+0), and is counted apart
            const next = t.slice(r.stopK + 1).filter((e) => !e.act && e.side === side && (e.kind === 'red' || e.kind === 'second-yellow')
              && !(e.minute === r.stop.minute && e.plus === r.stop.plus)).length
            const men = S.xi.filter((a) => a !== null).length
            assert.equal(men, menBefore - sends - next,
              `${where}: ${men} on the pitch, ${menBefore} before the card, ${sends} sent off in the minute, ${next} after it`)
            done = true
            break
          }
        }
        if (st.cause === 'injury' || f.stop.waits) {
          ok(s, { type: 'substitute', outId: stopOf(s).cloneId as CloneId, inId: benchFor(s) })
        }
      }
      if (!s.match) break
      menBefore = S.xi.filter((a) => a !== null).length
      for (const a of S.xi) if (a) { a.foulMult = 30; a.cm = 0; a.nc = 0 }
      ok(s, { type: 'advance-match', toMinute: Math.min(f.m.minute + 1, lastMinute(f)) })
    }
    if (done) return
  }
  assert.fail(`no seed g16w-1…g16w-12 gave a sending-off of the user's at the minute's first or second action`)
}
