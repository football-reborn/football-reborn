// Rows of WM-160, WM-161; runtime-design §7.2, §9.8: the match the user follows minute by minute, its stops and changes. Run by
// followed.test.ts and by specs/adapters/{match,career}.ts.
import assert from 'node:assert/strict'

import {
  FORBIDDEN_KEYS, STATS, WM155, WM186, applyCommand, assertViewShape, buildPackIndex, createCareer, halfRating, lastMinute, matchSheet, pendingDecisions, replay, runQuery, worldHash,
  type CloneId, type Command, type FollowedMatch, type MatchEvent, type MatchEventView, type MatchMinuteView, type MatchState, type Session,
} from '../src/index.ts'
import * as C from '../src/chain.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const career = (seed = 'g10k'): Session => createCareer(pack, { seed, userClubId: pack.league.clubIds[2], ...testUser(pack) }) as Session
function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
  return r.events
}
// AI clubs bid for the user's surplus clones from season 1; the user turns each bid down before the next window day
function declineBids(s: Session): void {
  for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
}
function refused(s: Session, cmd: unknown, code: string) {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code)
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before)
}
export function atMatchday(seed?: string): Session {
  const s = career(seed)
  ok(s, { type: 'auto-complete-draft' })
  while (s.world.phase.kind !== 'matchday') { declineBids(s); ok(s, { type: 'advance-window-day' }) }
  return s
}
const trace = (s: Session): MatchEvent[] => s.match!.f.m.trace!
/** the date's other matches, played at the followed match's kick-off, record their events only when they are fixtures of the
 * user's division, for the match report. The synthetic world has one division; MAT-132 reads another division's fixtures. */
function othersRecordOnlyTheDivision(s: Session): void {
  const div = s.world.divisions.findIndex((d) => d.clubIds.includes(s.world.userClubId!))
  const others = s.match!.others
  assert.ok(others.length > 0)
  for (const o of others) {
    if (o.ctx.competition === div) assert.ok(Array.isArray(o.trace) && o.trace.length > 0, `fixture ${o.ctx.fixture.index} has no record`)
    else assert.equal(o.trace, null)
  }
}

export function mat113(): void {
  const a = atMatchday(), b = atMatchday()
  ok(a, { type: 'play-matchday' })
  const ev = ok(b, { type: 'open-match' })
  assert.equal(ev[0].type, 'match-opened')
  const end = ok(b, { type: 'finish-match' })
  assert.equal(end[0].type, 'match-ended')
  assert.equal(b.match, undefined)
  assert.equal(worldHash(b.world), worldHash(a.world))
  assert.deepEqual(b.world.phase, a.world.phase)
}

export function mat115(): void {
  // half-time, after the first half's added minutes
  const s = atMatchday()
  ok(s, { type: 'open-match' })
  const f = s.match!.f
  for (const S of f.m.sides) for (const a of S.xi) if (a) { a.nc = 0; a.cm = 0; a.foulMult = 0 }   // no injury or card in this copy
  const ev = ok(s, { type: 'advance-match', toMinute: 60 })
  assert.deepEqual(ev[0], { type: 'match-stopped', competition: 0, fixture: f.m.ctx.fixture.index, minute: 45, plus: f.m.added[0], cause: 'half-time', cloneId: null })
  // an injury of a user's clone: the side plays short to the end of the minute, then the stop waits for the user's choice
  const S = f.m.sides[f.side], hurt = S.xi[4]!
  hurt.nc = 10
  const st = ok(s, { type: 'advance-match', toMinute: 90 })[0] as { cause: string; cloneId: number; minute: number }
  assert.deepEqual([st.cause, st.cloneId, st.minute], ['injury', hurt.id, 46])
  assert.equal(S.xi[4], null)
  assert.equal(S.men, 10)
  refused(s, { type: 'advance-match', toMinute: 90 }, 'injury-waits')
  ok(s, { type: 'substitute', outId: hurt.id, inId: S.bench[0] })
  assert.equal(S.men, 11)
  // a sending-off of a user's clone
  const red = S.xi[6]!
  for (const x of f.m.sides) for (const c of x.xi) if (c) { c.nc = 0; c.cm = 0; c.foulMult = 0 }
  red.foulMult = 1000
  const rs = ok(s, { type: 'advance-match', toMinute: 90 })[0] as { cause: string; cloneId: number }
  assert.deepEqual([rs.cause, rs.cloneId], ['sending-off', red.id])
  // the user's stop
  for (const x of f.m.sides) for (const c of x.xi) if (c) { c.nc = 0; c.cm = 0; c.foulMult = 0 }
  ok(s, { type: 'advance-match', toMinute: 80 })
  assert.equal(f.stop, null)
  assert.deepEqual(ok(s, { type: 'stop-match' })[0], { type: 'match-stopped', competition: 0, fixture: f.m.ctx.fixture.index, minute: 80, plus: 0, cause: 'user', cloneId: null })
  // a cup tie level after 90 minutes and their added time stops before extra time, then plays to 120
  let level = 0
  for (const seed of Array.from({ length: 16 }, (_, i) => `et-${i + 1}`)) {   // sixteen seeds, the eight of before gave no level match
    const c = atMatchday(seed)
    ok(c, { type: 'open-match' })
    const g = c.match!.f
    g.extra = true   // the league match played as a tie
    for (const x of g.m.sides) for (const y of x.xi) if (y) { y.nc = 0; y.cm = 0; y.foulMult = 0 }
    let e = ok(c, { type: 'advance-match', toMinute: 44 })
    while (c.match && g.m.minute < 90) {
      for (const x of [...g.short]) ok(c, { type: 'substitute', outId: x.app.id, inId: null })   // a clone coming on can still be hurt
      e = ok(c, { type: 'advance-match', toMinute: 90 })
    }
    if (g.m.sides[0].goals !== g.m.sides[1].goals) { assert.equal(e[0].type, 'match-ended'); continue }
    level++
    assert.deepEqual([g.stop!.cause, g.m.minute, g.m.plus], ['before-extra-time', 90, g.m.pending])
    refused(c, { type: 'advance-match', toMinute: 121 }, 'minute-past-end')
    while (c.match) ok(c, { type: 'advance-match', toMinute: 120 })
    assert.equal(g.m.minute, 120)
  }
  assert.ok(level > 0, 'no level match in sixteen seeds')
  // the result-only path never stops: play-matchday plays the date to its end
  const r = atMatchday()
  ok(r, { type: 'play-matchday' })
  assert.equal(r.match, undefined)
}
export function car037(): void {
  const s = atMatchday()
  refused(s, { type: 'advance-match', toMinute: 10 }, 'no-open-match')
  refused(s, { type: 'stop-match' }, 'no-open-match')
  refused(s, { type: 'substitute', outId: 1, inId: 2 }, 'no-open-match')
  refused(s, { type: 'finish-match' }, 'no-open-match')
  ok(s, { type: 'open-match' })
  refused(s, { type: 'play-matchday' }, 'match-open')
  refused(s, { type: 'open-match' }, 'match-open')
  refused(s, { type: 'advance-window-day' }, 'match-open')
  // a date the user's club does not play, and an invalid lineup
  const t = atMatchday()
  t.world.clubs[t.world.userClubId!].lineup = { ...t.world.clubs[t.world.userClubId!].lineup!, starters: [] } as never
  const r = applyCommand(t, { type: 'open-match' })
  assert.ok(!r.ok && (r.rejection.code === 'lineup-invalid' || r.rejection.code === 'wrong-phase'))
}

export function car038(): void {
  const s = atMatchday()
  ok(s, { type: 'open-match' })
  refused(s, { type: 'advance-match', toMinute: 91 }, 'minute-past-end')
  refused(s, { type: 'set-tactics', tactics: { tempo: 3, width: 3, pressing: 3, lineHeight: 3, passingStyle: 3, mentality: 3 } }, 'not-in-a-stop')
  const S = s.match!.f.m.sides[s.match!.f.side]
  refused(s, { type: 'substitute', outId: S.xi[5]!.id, inId: S.bench[0] }, 'not-in-a-stop')
  ok(s, { type: 'advance-match', toMinute: 10 })
  if (!s.match!.f.stop) refused(s, { type: 'advance-match', toMinute: 10 }, 'minute-behind')
  if (!s.match!.f.stop) ok(s, { type: 'stop-match' })
  refused(s, { type: 'stop-match' }, 'already-stopped')
  refused(s, { type: 'substitute', outId: S.xi[5]!.id, inId: S.xi[6]!.id }, 'substitution-invalid')
  refused(s, { type: 'substitute', outId: S.xi[5]!.id, inId: null }, 'substitution-invalid')
}

export function mat116(): void {
  const s = atMatchday()
  ok(s, { type: 'open-match' })
  while (s.match && !(s.match.f.m.minute >= 20)) { ok(s, { type: 'advance-match', toMinute: 20 }); if (s.match?.f.stop?.waits) break }
  if (!s.match!.f.stop) ok(s, { type: 'stop-match' })
  const f = s.match!.f, S = f.m.sides[f.side]
  for (const id of f.short.map((x) => x.app.id)) ok(s, { type: 'substitute', outId: id, inId: S.bench[0] })
  const outs: number[] = []
  while (S.subs + S.called.length < 3) {   // at the user's own stop a change is called, and counts among the 3
    const out = S.xi.find((a, i) => i > 0 && a && !outs.includes(a.id))!
    outs.push(out.id)
    const inn = S.bench.find((id) => !S.called.some((c) => c.inId === id))!
    ok(s, { type: 'substitute', outId: out.id, inId: inn })
    assert.ok(S.xi.some((a) => a?.id === inn) || S.called.some((c) => c.inId === inn && c.outId === out.id))
    assert.ok(!S.bench.includes(out.id))
  }
  refused(s, { type: 'substitute', outId: S.xi[1]!.id, inId: S.bench[0] }, 'substitution-invalid')
  refused(s, { type: 'substitute', outId: outs[0], inId: S.bench[0] }, 'substitution-invalid')
  ok(s, { type: 'set-tactics', tactics: { tempo: 5, width: 1, pressing: 5, lineHeight: 4, passingStyle: 2, mentality: 3 } })
  ok(s, { type: 'advance-match', toMinute: 30 })
  assert.equal(S.subs, 3, 'the changes called are made by minute 30')
  for (const id of outs) assert.ok(!S.xi.some((a) => a?.id === id))   // a clone that left never returns
  while (s.match) ok(s, { type: 'finish-match' })
}

export function car039(): void {
  const s = atMatchday()
  ok(s, { type: 'open-match' })
  ok(s, { type: 'advance-match', toMinute: 20 })
  if (!s.match!.f.stop) ok(s, { type: 'stop-match' })
  const f = s.match!.f, S = f.m.sides[f.side]
  for (const id of f.short.map((x) => x.app.id)) ok(s, { type: 'substitute', outId: id, inId: S.bench[0] })
  ok(s, { type: 'substitute', outId: S.xi.find((a, i) => i > 0 && a)!.id, inId: S.bench[0] })
  ok(s, { type: 'set-tactics', tactics: { tempo: 5, width: 1, pressing: 5, lineHeight: 4, passingStyle: 2, mentality: 3 } })
  refused(s, { type: 'substitute', outId: 999_999, inId: S.bench[0] }, 'substitution-invalid')
  refused(s, { type: 'advance-match', toMinute: 5 }, 'minute-behind')
  ok(s, { type: 'advance-match', toMinute: 70 })
  while (s.match) ok(s, { type: 'finish-match' })
  const r = replay(pack, { seed: 'g10k', userClubId: pack.league.clubIds[2], ...testUser(pack) }, s.journal)
  assert.equal(worldHash(r.world), worldHash(s.world))
  assert.equal(r.match, undefined)
}

export function mat114(): void {
  const a = atMatchday('g10k-1'), b = atMatchday('g10k-1')
  for (const s of [a, b]) { ok(s, { type: 'open-match' }); ok(s, { type: 'advance-match', toMinute: 30 }); if (!s.match!.f.stop) ok(s, { type: 'stop-match' }) }
  const fa = a.match!.f, fb = b.match!.f
  assert.ok(!fa.stop!.waits && !fb.stop!.waits, 'seed g10k-1 has no injury stop by minute 30')
  const before = JSON.stringify(trace(a))
  assert.equal(JSON.stringify(trace(b)), before)
  ok(b, { type: 'set-tactics', tactics: { tempo: 5, width: 5, pressing: 5, lineHeight: 5, passingStyle: 5, mentality: 3 } })
  assert.equal(JSON.stringify(trace(b)), before)
  // the next minute's stream: both copies draw the same numbers, the changed sliders only read them differently
  const draws = (m: MatchState) => {
    const out: number[] = []
    let r = m.rng
    Object.defineProperty(m, 'rng', { configurable: true, get: () => r, set: (x) => { const n = x.next; r = { ...x, next: () => { const u = n(); out.push(u); return u } } } })
    return out
  }
  const da = draws(fa.m), db = draws(fb.m)
  ok(a, { type: 'advance-match', toMinute: fa.m.minute + 1 }); ok(b, { type: 'advance-match', toMinute: fb.m.minute + 1 })
  const n = Math.min(da.length, db.length)
  assert.ok(n > 0)
  assert.deepEqual(da.slice(0, n), db.slice(0, n))
}

export function mat117(): void {
  const s = atMatchday('g10k-1')   // g10k's match stops for an injury at minute 16
  ok(s, { type: 'open-match' })
  othersRecordOnlyTheDivision(s)
  ok(s, { type: 'advance-match', toMinute: 44 })
  const acts = trace(s).filter((e) => e.act)
  assert.ok(acts.length > 50)
  for (const x of acts) {
    for (const k of ['minute', 'plus', 'place', 'kind', 'side', 'zone', 'toSide', 'toZone', 'score', 'ratings', 'stats'] as const) assert.ok(x[k] !== undefined, `${k} missing on ${JSON.stringify(x)}`)
    assert.ok(x.kind.length > 0)
  }
  const banned = /"(sl|tk|ability|abilities|skill|skills|value|eps|day|attributes)"/
  for (const e of trace(s)) assert.ok(!banned.test(JSON.stringify(e)), JSON.stringify(e))
}

// ── the chronicle's record of a match from the engine: every field of it but names and text ──
/** Plays the user's followed match to its end, taking every stop: a waiting injury stop brings on the first bench clone, or plays short. */
function followedToEnd(s: Session): FollowedMatch {
  ok(s, { type: 'open-match' })
  const f = s.match!.f
  while (s.match?.f === f) {
    if (f.stop?.waits) {
      const S = f.m.sides[f.side]
      for (const x of [...f.short]) ok(s, { type: 'substitute', outId: x.app.id, inId: S.subs < 3 && S.bench.length ? S.bench[0] : null })
    } else ok(s, { type: 'advance-match', toMinute: lastMinute(f) })
  }
  return f
}
/** The fields of the chronicle's record that the engine gives, and the kinds of its actions and events. */
const CHRONICLE = {
  match: ['added', 'apps', 'bench', 'formations', 'onTarget', 'rows', 'score', 'shots', 'slots', 'statKeys', 'stopSide', 'suspended', 'suspendedNext'],
  row: ['acts', 'ev', 'g', 'p', 't'],
  app: ['from', 'i', 'off', 'slot', 'st', 'to', 'yc'],
  bench: ['ap', 'pos'],
  // ww, rb and rs (WM-186, WM-197) the woodwork, rebound and restart marks, mk (WM-247) a move played as a mistake, cn, oo, rd and mt
  // the break, one-on-one, rounded finish and mentality, og an own goal's author
  act: ['a', 'b', 'by', 'cause', 'dl', 'g', 'gk', 'how', 'k', 'out', 'r', 're', 's', 'sh', 'sp', 'st', 'ts', 'tz', 'x', 'z',
    'ww', 'rb', 'rs', 'mk', 'cn', 'oo', 'rd', 'mt', 'og'],
  actKinds: ['blocked', 'cleared', 'corner', 'distribute', 'foul', 'goal', 'goal-kick', 'keep', 'lost', 'offside', 'own-goal', 'recycled', 'save', 'throw-in', 'wide'],
  evKinds: ['added-time', 'called', 'cleared', 'corner', 'counter', 'error', 'extra-second', 'extra-time', 'foul', 'goal-kick', 'injury', 'injury-sub', 'lapsed', 'offside',
    'put-out', 'recycled', 'red', 'second-half', 'second-yellow', 'short', 'stop', 'sub', 'throw-in', 'withdrawn', 'yellow'],
}
function exportOf(f: FollowedMatch) {
  const m = f.m, sheet = matchSheet(m), S = (x: 'home' | 'away') => (x === 'home' ? 0 : 1)
  const app = (id: CloneId | null | undefined) => {
    if (id == null) return null
    for (const s of [0, 1] as const) { const k = sheet.apps[s].findIndex((a) => a.cloneId === id); if (k >= 0) return [s, k] }
    throw new Error(`clone ${id} has no appearance`)
  }
  const rows: Record<string, unknown>[] = []
  for (const e of m.trace!) {
    let row = rows.at(-1)
    if (!row || row.t !== e.minute || row.p !== e.plus) rows.push(row = { t: e.minute, p: e.plus, g: [0, 0], acts: [], ev: [] })
    if (e.act) {
      const a: Record<string, unknown> = {
        k: e.kind, s: S(e.side), z: e.zone, a: app(e.cloneId), b: app(e.otherId), sh: app(e.shooterId), x: app(e.makerId), ts: S(e.toSide!), tz: e.toZone,
        g: e.score, r: e.ratings!.map(([id, h]) => [...app(id)!, h]), st: e.stats,
      }
      if (e.shot) a.how = e.shot
      if (e.setPiece) { a.sp = e.setPiece; a.by = app(e.takerId) }
      if (e.freeKick) a.out = e.freeKick
      if (e.delivery) a.dl = e.delivery
      if (e.setPiece === 'penalty') a.gk = app(e.keeperId)   // the page reads the keeper at a penalty; the one-on-one keeper (WM-304) is not drawn yet
      if (e.restart) a.re = e.restart
      if (e.cause) a.cause = e.cause
      if (e.woodwork) a.ww = true
      if (e.rebound) a.rb = true
      if (e.afterWoodwork) a.rs = true
      if (e.mistake) a.mk = e.mistake   // WM-247 
      if (e.counter) a.cn = true
      if (e.oneOnOne) { a.oo = e.oneOnOne; a.gk = app(e.keeperId) }
      if (e.rounded) a.rd = e.rounded
      if (e.mentality?.length) a.mt = [...e.mentality]
      if (e.ownBy != null) a.og = app(e.ownBy)   // an own goal's author
      ;(row.acts as unknown[]).push(a)
      row.g = e.score
    } else {
      // a change called, withdrawn or lapsed names its substitute by id, since he is on the sheet only once he comes on
      const called = e.kind === 'called' || e.kind === 'withdrawn' || e.kind === 'lapsed'
      const v: Record<string, unknown> = { k: e.kind, s: S(e.side), z: e.zone, a: called ? null : app(e.cloneId), b: app(e.otherId), n: e.place }
      if (called) v.on = e.cloneId
      if (e.minutes !== undefined) v.min = e.minutes
      if (e.freeKickZone !== undefined) v.fz = e.freeKickZone
      if (e.penalty) v.how = 'penalty'
      if (e.injury) v.how = e.injury
      if (e.stop) v.how = e.stop
      ;(row.ev as unknown[]).push(v)
    }
  }
  return {
    score: sheet.score, shots: sheet.shots, onTarget: sheet.onTarget, formations: sheet.formations, slots: sheet.slots, added: sheet.added,
    apps: sheet.apps.map((as) => as.map((a) => ({ slot: a.slot, i: a.i, from: a.from, to: a.to, st: a.starter, yc: a.yellows, off: a.sentOff }))),
    bench: sheet.bench.map((ids, s) => ids.map((id) => ({ pos: m.ctx.world.clones[id].role, ap: sheet.apps[s].findIndex((a) => a.cloneId === id) }))),
    suspended: sheet.suspended, suspendedNext: sheet.suspendedNext, statKeys: [...STATS], stopSide: f.side, rows,
  }
}
const keysOf = (xs: Record<string, unknown>[]) => [...new Set(xs.flatMap((x) => Object.keys(x)))].sort()

export function mat117e(): void {
  const ours = ['g10k', 'g10k-2', 'g10k-3', 'g10k-4'].map((seed) => exportOf(followedToEnd(atMatchday(seed))))
  const rows = ours.flatMap((x) => x.rows), acts = rows.flatMap((r) => r.acts as Record<string, unknown>[]), evs = rows.flatMap((r) => r.ev as Record<string, unknown>[])
  assert.deepEqual(keysOf(ours as unknown as Record<string, unknown>[]), CHRONICLE.match)
  assert.deepEqual(keysOf(rows), CHRONICLE.row)
  assert.deepEqual(keysOf(ours.flatMap((x) => x.apps.flat())), CHRONICLE.app)
  assert.deepEqual(keysOf(ours.flatMap((x) => x.bench.flat())), CHRONICLE.bench)
  for (const k of new Set(acts.map((a) => a.k as string))) assert.ok(CHRONICLE.actKinds.includes(k), `action kind ${k} is not the chronicle's`)
  for (const k of new Set(evs.map((e) => e.k as string))) assert.ok(CHRONICLE.evKinds.includes(k), `event kind ${k} is not the chronicle's`)
  for (const k of keysOf(acts)) assert.ok(CHRONICLE.act.includes(k), `action field ${k} is not the chronicle's`)
  for (const k of ['k', 's', 'z', 'a', 'b', 'sh', 'x', 'ts', 'tz', 'g', 'r', 'st']) for (const a of acts) assert.ok(k in a, `action without ${k}`)
  for (const k of ['k', 's', 'z', 'a', 'b', 'n']) for (const e of evs) assert.ok(k in e, `event without ${k}`)
  for (const x of ours) {   // the export's score, goals and statistics agree with the rows
    const last = x.rows.at(-1)!
    assert.deepEqual(last.g, x.score)
    assert.equal(acts.filter((a) => a.k === 'goal' || a.k === 'own-goal').length > 0, true)
  }
}

export function mat118(): void {
  const s = atMatchday()
  ok(s, { type: 'open-match' })
  const others = s.match!.others
  while (s.match) ok(s, { type: 'finish-match' })
  const md = s.world.seasonState.divisions[0]
  for (const o of others) {
    const r = md.results[o.ctx.fixture.index]!
    assert.deepEqual(o.goals.map((g) => ({ minute: g.minute, plus: g.plus })), r.goalMinutes)
    assert.deepEqual([o.sides[0].goals, o.sides[1].goals], [r.homeGoals, r.awayGoals])
  }
}

// ── The followed match's view carries every field the animated pitch draws (VIS-029, MAT-121) ──
export const SEEDS = ['g10k', 'g10k-2', 'g10k-3', 'g10k-4']
/** Every key of an object at any depth, for the forbidden-key check. */
function keysDeep(x: unknown, out: string[] = []): string[] {
  if (Array.isArray(x)) for (const v of x) keysDeep(v, out)
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { out.push(k); keysDeep(v, out) }
  return out
}
/** The followed match read with `match-state` after every minute to its end, taking every stop as followedToEnd does. */
export function followedViews(seed: string): { f: FollowedMatch; views: MatchMinuteView[] } {
  const s = atMatchday(seed)
  ok(s, { type: 'open-match' })
  const f = s.match!.f, views: MatchMinuteView[] = []
  let next = 0
  const read = (ended: boolean) => {
    const v = runQuery(s, ended ? { type: 'match-state', from: next, ended: true } : { type: 'match-state', from: next }) as MatchMinuteView
    assertViewShape(v)
    for (const k of keysDeep(v)) assert.ok(!FORBIDDEN_KEYS.includes(k), `match-state carries ${k}`)
    assert.equal(v.from, next)
    views.push(v); next = v.next
  }
  read(false)
  while (s.match?.f === f) {
    if (f.stop?.waits) {
      const S = f.m.sides[f.side]
      for (const x of [...f.short]) ok(s, { type: 'substitute', outId: x.app.id, inId: S.subs < 3 && S.bench.length ? S.bench[0] : null })
    } else ok(s, { type: 'advance-match', toMinute: Math.min(f.m.minute + 1, lastMinute(f)) })
    read(s.match?.f !== f)
  }
  return { f, views }
}
/** The chronicle's record built from the views alone: clone ids become [side, index] through the sheet of the last view. */
export function exportOfViews(views: MatchMinuteView[]) {
  const last = views.at(-1)!, sheet = last.sheet, S = (x: string | null) => (x === 'home' ? 0 : 1)
  const app = (id: number | null) => {
    if (id === null) return null
    for (const s of [0, 1] as const) { const k = sheet[s].apps.findIndex((a) => a.cloneId === id); if (k >= 0) return [s, k] }
    throw new Error(`clone ${id} is not on the sheet`)
  }
  const rows: Record<string, unknown>[] = []
  for (const e of views.flatMap((v) => v.events)) {
    let row = rows.at(-1)
    if (!row || row.t !== e.minute || row.p !== e.plus) rows.push(row = { t: e.minute, p: e.plus, g: [0, 0], acts: [], ev: [] })
    if (e.act) {
      const a: Record<string, unknown> = {
        k: e.kind, s: S(e.side), z: e.zone, a: app(e.cloneId), b: app(e.otherId), sh: app(e.shooterId), x: app(e.makerId), ts: S(e.toSide), tz: e.toZone,
        g: e.score, r: e.ratings.map(({ cloneId, rating }) => [...app(cloneId)!, rating]), st: e.stats,
      }
      if (e.shot) a.how = e.shot
      if (e.setPiece) { a.sp = e.setPiece; a.by = app(e.takerId) }
      if (e.freeKick) a.out = e.freeKick
      if (e.delivery) a.dl = e.delivery
      if (e.setPiece === 'penalty') a.gk = app(e.keeperId)
      if (e.restart) a.re = e.restart
      if (e.cause) a.cause = e.cause
      if (e.woodwork) a.ww = true
      if (e.rebound) a.rb = true
      if (e.afterWoodwork) a.rs = true
      if (e.mistake) a.mk = e.mistake   // WM-247 
      if (e.counter) a.cn = true
      if (e.oneOnOne) { a.oo = e.oneOnOne; a.gk = app(e.keeperId) }
      if (e.rounded) a.rd = e.rounded
      if (e.mentality.length) a.mt = [...e.mentality]
      if (e.ownBy != null) a.og = app(e.ownBy)   // an own goal's author
      ;(row.acts as unknown[]).push(a)
      row.g = e.score
    } else {
      const called = e.kind === 'called' || e.kind === 'withdrawn' || e.kind === 'lapsed'   // as exportOf
      const v: Record<string, unknown> = { k: e.kind, s: S(e.side), z: e.zone, a: called ? null : app(e.cloneId), b: app(e.otherId), n: e.place }
      if (called) v.on = e.cloneId
      if (e.minutes !== null) v.min = e.minutes
      if (e.freeKickZone !== null) v.fz = e.freeKickZone
      if (e.penalty) v.how = 'penalty'
      if (e.injury) v.how = e.injury
      if (e.stop) v.how = e.stop
      ;(row.ev as unknown[]).push(v)
    }
  }
  return {
    formations: sheet.map((x) => x.formation), slots: sheet.map((x) => x.slots), added: last.added, statKeys: last.statKeys, stopSide: S(last.userSide), rows,
    apps: sheet.map((x) => x.apps.map((a) => ({ slot: a.slot, i: a.i, from: a.from, to: a.to, st: a.starter, yc: a.yellows, off: a.sentOff }))),
  }
}
/** The page reads these match fields (game/pages/match/); bench, suspensions, score and shot counts it does not draw. */
const PAGE_MATCH_KEYS = ['formations', 'slots', 'added', 'statKeys', 'stopSide', 'rows', 'apps'] as const

export function vis029(): void {
  for (const seed of SEEDS) {
    const { f, views } = followedViews(seed)
    const events = views.flatMap((v) => v.events), record = f.m.trace!
    assert.equal(events.length, record.length, `${seed}: the views' events are the record's`)
    const fromRecord = exportOf(f) as unknown as Record<string, unknown>
    assert.deepEqual(exportOfViews(views), Object.fromEntries(PAGE_MATCH_KEYS.map((k) => [k, fromRecord[k]])), seed)
    // slide and the places as the record holds them; the stronger foot of every appearance
    events.forEach((e: MatchEventView, k) => {
      assert.equal(e.place, record[k].place)
      assert.equal(e.slide, record[k].slide === true)
      assert.deepEqual(e.stats, record[k].stats ?? [])
    })
    for (const side of views.at(-1)!.sheet) for (const a of side.apps) assert.equal(a.foot, f.m.ctx.world.clones[a.cloneId as CloneId].foot)
    assert.deepEqual(views.at(-1)!.statKeys, [...STATS])
  }
}

/** A part the page may draw as a won tackle: lost to the clone it names, by a duel or at a restart with no cause. */
const tackleLike = (e: MatchEvent) => e.act && e.kind === 'lost' && e.otherId !== null && (e.cause === undefined || e.cause === 'duel')

export function mat121(): void {
  let slid = 0, stood = 0
  for (const seed of SEEDS) {
    for (const e of followedToEnd(atMatchday(seed)).m.trace!) {
      if (e.slide !== undefined) assert.ok(tackleLike(e), `slide on ${JSON.stringify(e)}`)
      if (tackleLike(e)) { assert.equal(typeof e.slide, 'boolean'); if (e.slide) slid++; else stood++ }
    }
  }
  assert.ok(slid > 0 && stood > 0, `slides ${slid}, standing ${stood}`)
  // the draw moves nothing else: the followed match ends in the world play-matchday gives (MAT-113), and the result-only path records
  // nothing outside the user's division; the first seed whose followed match has a tackle-like part
  let found = false
  for (const seed of new Set(['g10k', ...SEEDS])) {
    const a = atMatchday(seed), b = atMatchday(seed)
    ok(a, { type: 'play-matchday' })
    ok(b, { type: 'open-match' })
    othersRecordOnlyTheDivision(b)
    const f = b.match!.f
    while (b.match?.f === f) ok(b, { type: 'finish-match' })
    assert.equal(worldHash(b.world), worldHash(a.world))
    if (!f.m.trace!.some(tackleLike)) continue
    assert.ok(f.m.trace!.some((e) => e.slide !== undefined))
    found = true
    break
  }
  assert.ok(found, 'a seed whose followed match has a tackle-like part')
}

/**
 * VIS-041: each appearance of the followed match's sheet carries its condition at each minute from the one it came on to the
 * view's, or to the one it left: WM-159's `c₀ − perMin × (t − t₀)`, never under 0, rounded as the stop sheet rounds it; at each stop the
 * sheet's last value is the stop sheet's condition of that clone.
 */
export function vis041(): void {
  let subs = 0, stops = 0
  for (const seed of SEEDS) {
    const { f, views } = followedViews(seed)
    for (const v of views) {
      v.sheet.forEach((side, s) => side.apps.forEach((a) => {
        const x = f.m.sides[s].apps.find((y) => (y.id as number) === a.cloneId)!, at = `${seed} ${v.minute}' clone ${a.cloneId}`
        const last = a.to >= 0 ? a.to : Math.max(a.from, v.minute)
        assert.equal(a.from, x.from, at)
        assert.equal(a.conditions.length, last - a.from + 1, `${at}: one value a minute from ${a.from}' to ${last}'`)
        a.conditions.forEach((c, k) => assert.equal(c, Math.round(Math.max(0, x.cond0 - x.perMin * k)), `${at}, ${a.from + k}'`))
        if (!a.starter) subs++
        const sc = v.stop?.clones.find((c) => c.cloneId === a.cloneId && c.place !== 'bench')
        if (sc) { assert.equal(sc.condition, a.conditions.at(-1), `${at}: the stop sheet's condition`); stops++ }
      }))
    }
  }
  assert.ok(subs > 0, 'a substitute was read')
  assert.ok(stops > 0, 'a stop was read')
}

// ── What follows a shot off the woodwork (WM-197) or the wall (WM-170) in the followed match's record ──
const WOOD_RESTARTS = ['rebound', 'attack', 'defend', 'gather', 'throw-in', 'offside', 'foul', 'whistle', 'goal-kick', 'corner'] as const
const WALL_RESTARTS = ['attack', 'corner', 'throw-in', 'defend'] as const
const NEXT_SIDE = { home: 'away', away: 'home' } as const
/** Checks every action that is a shot off the woodwork or the wall against the next action of the record, and records each restart seen. */
function checkEnds(m: MatchState, seen: { wood: Set<string>; wall: Set<string> }): void {
  const tr = m.trace!
  const sideOf = (id: CloneId | null | undefined): number => {
    if (id == null) return -1
    for (const s of [0, 1] as const) if (m.sides[s].apps.some((a) => a.id === id)) return s
    return -1
  }
  for (let i = 0; i < tr.length; i++) {
    const e = tr[i]
    if (!e.act) continue
    const wood = e.kind === 'wide' && e.woodwork === true, wall = e.kind === 'blocked'
    if (!wood && !wall) continue
    const tag = `${wood ? 'woodwork' : 'wall'} ${e.minute}'${e.plus ? `+${e.plus}` : ''} ${e.restart ?? 'no restart'}`
    assert.ok(e.restart !== undefined, `${tag}: no restart`)
    assert.ok((wood ? WOOD_RESTARTS : WALL_RESTARTS).includes(e.restart as never), `${tag}: unexpected restart`)
    if (wood) seen.wood.add(e.restart!); else seen.wall.add(e.restart!)
    // the next action of the minute or after it, unless the half ends first
    let j = i + 1, boundary = false
    for (; j < tr.length; j++) {
      const x = tr[j]
      if (!x.act && (x.kind === 'second-half' || x.kind === 'extra-time' || x.kind === 'extra-second')) { boundary = true; break }
      if (x.act) break
    }
    if (boundary || j >= tr.length) continue
    const n = tr[j]
    assert.ok(n.act, `${tag}: next event is not an action`)
    const other = NEXT_SIDE[e.side]
    const part = n.afterWoodwork === true || n.rebound === true
    switch (e.restart) {
      case 'rebound':
        assert.ok(wood, `${tag}: a rebound off the wall`)
        assert.equal(n.rebound, true, `${tag}: next action is not a rebound part`)
        assert.deepEqual([n.minute, n.plus], [e.minute, e.plus], `${tag}: rebound part minute`)
        assert.equal(n.place, e.place + 1, `${tag}: rebound part place`)
        assert.equal(n.side, e.side, `${tag}: rebound part side`)
        assert.equal(n.zone, e.toZone, `${tag}: rebound part zone`)
        break
      case 'attack':
        assert.equal(n.side, e.side, `${tag}: next side`)
        assert.equal(n.zone, e.toZone, `${tag}: next zone`)
        if (wall) assert.equal(e.toZone, e.zone, `${tag}: wall attack keeps the kick's zone`)
        assert.equal(part, false, `${tag}: next action is a part`)
        break
      case 'defend':
        assert.equal(n.side, other, `${tag}: next side`)
        assert.equal(n.zone, e.toZone, `${tag}: next zone`)
        if (wood) assert.ok(e.toZone! >= 0 && e.toZone! <= 2, `${tag}: woodwork defend zone`)
        if (wall) assert.equal(e.toZone, C.FACE[e.zone], `${tag}: wall defend zone`)
        assert.equal(part, false, `${tag}: next action is a part`)
        break
      case 'gather':
      case 'whistle':
        assert.equal(n.side, other, `${tag}: next side`)
        assert.equal(n.zone, 15, `${tag}: next zone`)
        assert.equal(n.setPiece, undefined, `${tag}: next set piece`)
        assert.equal(part, false, `${tag}: next action is a part`)
        break
      case 'goal-kick':
        assert.equal(n.side, other, `${tag}: next side`)
        assert.equal(n.zone, e.toZone, `${tag}: next zone`)
        assert.equal(n.setPiece, 'goal-kick', `${tag}: next set piece`)
        assert.notEqual(n.afterWoodwork, true, `${tag}: a further action before the goal kick`)
        break
      case 'corner':
        assert.equal(n.side, e.side, `${tag}: next side`)
        assert.equal(n.zone, e.toZone, `${tag}: next zone`)
        assert.equal(n.setPiece, 'corner', `${tag}: next set piece`)
        assert.notEqual(n.afterWoodwork, true, `${tag}: a further action before the corner`)
        break
      case 'throw-in':
        if (wood) {
          assert.equal(n.afterWoodwork, true, `${tag}: next action is not a further action`)
          assert.equal(n.kind, 'throw-in', `${tag}: next kind`)
          assert.equal(n.side, e.toSide, `${tag}: next side`)
          assert.equal(n.zone, e.toZone, `${tag}: next zone`)
          assert.ok(n.cloneId != null && n.otherId != null && sideOf(n.cloneId) !== sideOf(n.otherId), `${tag}: clones on opposite sides`)
        } else {
          assert.equal(n.side, e.side, `${tag}: next side`)
          assert.equal(n.zone, e.toZone, `${tag}: next zone`)
          assert.equal(n.setPiece, 'throw-in', `${tag}: next set piece`)
          assert.notEqual(n.afterWoodwork, true, `${tag}: a further action before the throw-in`)
        }
        break
      case 'offside':
      case 'foul':
        assert.equal(n.afterWoodwork, true, `${tag}: next action is not a further action`)
        assert.equal(n.kind, e.restart, `${tag}: next kind`)
        assert.equal(n.side, e.toSide, `${tag}: next side`)
        assert.equal(n.zone, e.toZone, `${tag}: next zone`)
        assert.ok(n.cloneId != null && n.otherId != null && sideOf(n.cloneId) !== sideOf(n.otherId), `${tag}: clones on opposite sides`)
        break
    }
  }
}

/** MAT-150: every shot off the woodwork or the wall names what follows, and the next action agrees with it. */
export function mat150(): void {
  const seen = { wood: new Set<string>(), wall: new Set<string>() }
  for (const seed of ['g10k-2', 'g10k-4', 'g207-5', 'g207-7']) checkEnds(followedToEnd(atMatchday(seed)).m, seen)
  const s = atMatchday('g207-forced')
  ok(s, { type: 'open-match' })
  const m = s.match!.f.m, S = m.sides[0], zz = C.zoneOf('LFW')
  const k = S.xi.findIndex((a, i) => a !== null && i !== C.gkPlace(S))
  assert.ok(k >= 0, 'no shooter')
  const sig = (x: number) => 1 / (1 + Math.exp(-x)), logit = (p: number) => Math.log(p / (1 - p))
  const reset = (kind: MatchEvent['kind']) => {
    m.minute = 17; m.plus = 0; m.place = 0; m.trace = []; m.xa = null; m.xh = new Map()
    m.ball = 0; m.zone = zz; m.pend = 0; m.dead = false; m.restart = false; m.xr = null; m.thrown = -1; m.koAct = -1; m.acts = 0
    m.ci = -1; m.cj = -1; m.lastLoss = null; m.lossAge = 9; m.wrng = null; m.srng = null; m.crng = null
    for (const side of m.sides) for (const a of side.apps) m.xh.set(a, halfRating(a.rating))
    m.xa = { minute: 17, plus: 0, act: true, place: m.place++, kind, side: 'home', zone: zz, cloneId: null, otherId: null }
  }
  const script = (draws: number[]) => {
    const q = [...draws]
    m.rng = { next: () => (q.length ? q.shift()! : 0.999), normal: () => 0, int: (lo: number) => lo, triangular: (lo: number) => lo } as unknown as MatchState['rng']
  }
  const closeAct = () => {
    const x = m.xa!
    if (!x.kind) x.kind = (m.ball === 0 ? 'home' : 'away') === x.side ? 'keep' : 'lost'
    x.toSide = m.ball === 0 ? 'home' : 'away'; x.toZone = m.zone
    x.score = [m.sides[0].goals, m.sides[1].goals]; x.ratings = []; x.stats = [[], []]
    m.trace!.push(x); m.xa = null
  }
  const wood = (re: string, draws: number[]) => {
    reset('wide')
    const p = 0.2, pAdj = sig(logit(p) + C.freshEdge(S, k, zz)), edge = 1 - (1 - pAdj) * (1 - WM155.onTarget) * WM186.share
    script([edge + 1e-7, ...draws])
    C.finish(m, 0, k, -1, zz, p, WM155.onTarget, 'open')
    closeAct()
    if (!['rebound', 'throw-in', 'offside', 'foul'].includes(re)) C.action(m)
    checkEnds(m, seen)
  }
  const wall = (draws: number[]) => {
    reset('blocked')
    script(draws)
    C.afterWall(m, 0, zz)
    closeAct()
    C.action(m)
    checkEnds(m, seen)
  }
  const R = C.REBOUND, back = R[3], [pa, pk] = C.reboundOdds(m, 0, zz)
  const strike = pa * R[0] / (R[1] - R[0] + R[0])
  // woodwork: the ball back in play, then each restart of WM-197
  wood('rebound', [back * strike / 2, 0.5, 0.5, 0.5, 0.999, 0.999])
  wood('attack', [back * (strike + pa) / 2, 0.5])
  wood('defend', [back * (pa + (1 - pa) * (1 - pk) / 2), 0.5])
  wood('gather', [back * (pa + (1 - pa) * (1 - pk / 2))])
  wood('throw-in', [(R[3] + R[4]) / 2, 0.5])
  wood('throw-in', [(R[4] + R[5]) / 2, 0.5])
  wood('offside', [(R[5] + R[6]) / 2, 0.5])
  wood('foul', [(R[6] + R[7]) / 2, 0.5, 0.5, 0.999, 0.999, 0.999])
  wood('foul', [(R[7] + R[8]) / 2, 0.5, 0.5, 0.999, 0.999, 0.999])
  wood('whistle', [(R[8] + R[9]) / 2])
  wood('goal-kick', [(R[9] + R[10]) / 2])
  wood('corner', [(R[10] + 1) / 2])
  // wall: each restart of WM-170
  const A = C.AFTER_WALL
  wall([A[0] / 2])
  wall([(A[0] + A[1]) / 2])
  wall([(A[1] + A[2]) / 2, 0.5])
  wall([(A[2] + 1) / 2])
  for (const re of WOOD_RESTARTS) assert.ok(seen.wood.has(re), `no woodwork shot with restart ${re}`)
  for (const re of WALL_RESTARTS) assert.ok(seen.wall.has(re), `no wall shot with restart ${re}`)
}
