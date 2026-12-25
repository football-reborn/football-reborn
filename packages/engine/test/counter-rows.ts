// CTR-001…CTR-005 (WM-302…WM-306): counter-attacks, one-on-ones, rounded finishes and their match record.
import assert from 'node:assert/strict'

import {
  ATTR_INDEX, NEUTRAL_TACTICS, followMatch, finishMatch, sideStats, statsAfter, STATS, STAT_ROW,
  type MatchState,
} from '../src/index.ts'
import * as C from '../src/chain.ts'
import * as K from '../src/constants.ts'
import { matchEventView } from '../src/match-view.ts'
import { build, close, EPS, lane, line, script, sig } from '../../../specs/adapters/chain.ts'

export function scriptCounter(m: any, xs: number[], rest = 0.999): void {
  const q = [...xs]
  m.krng = { next: () => (q.length ? q.shift()! : rest), normal: () => 0, int: (lo: number) => lo, triangular: (lo: number) => lo, poisson: () => 0 } as any
}

function trackRng(m: any, xs: number[] = [], rest = 0.999): () => number {
  const q = [...xs]
  let calls = 0
  m.rng = { next: () => { calls++; return q.length ? q.shift()! : rest }, normal: () => 0, int: (lo: number) => lo, triangular: (lo: number) => lo, poisson: () => 0 } as any
  return () => calls
}

const tactics = (mentality: number) => ({ ...NEUTRAL_TACTICS, mentality } as any)
const logit = (p: number) => Math.log(p / (1 - p))

function noInjuries(m: MatchState): void {
  for (const S of m.sides) {
    S.autoSubs = false
    for (const a of S.xi) if (a) { a.nc = 0; a.cm = 0; a.foulMult = 1 }
  }
}

function freshWith(b: any, homeLevel = 3, awayLevel = 3, ai = false) {
  const base = b.ctx()
  const home = { ...base.home, ai, aiMentality: ai, tactics: tactics(homeLevel) } as any
  const away = { ...base.away, ai, aiMentality: ai, tactics: tactics(awayLevel) } as any
  const ctx = { ...base, home, away } as any
  const m = C.openMatch(ctx)
  noInjuries(m)
  m.koAct = -1; m.minute = 10; m.plus = 0; m.acts = 0; m.dead = false; m.restart = false; m.pend = 0; m.thrown = -1
  return { b, ctx, m }
}

function fresh(seed: string, homeLevel = 3, awayLevel = 3, ai = false) {
  return freshWith(build(seed), homeLevel, awayLevel, ai)
}

function withMeans(b: any, fn: () => void): void {
  assert.equal(typeof (b.means as any).pass, 'number', 'ChainMeans.pass')
  assert.equal(typeof (b.means as any).takeOn, 'number', 'ChainMeans.takeOn')
  assert.equal(typeof (b.means as any).keeperRound, 'number', 'ChainMeans.keeperRound')
  assert.equal(typeof (b.means as any).oneOnOne, 'number', 'ChainMeans.oneOnOne')
  assert.equal(typeof (b.means as any).keeperOneOnOne, 'number', 'ChainMeans.keeperOneOnOne')
  const ids = [...new Set(Object.values(b.lineups).flatMap((l: any) => l.starters as number[]))]
  const saved: [any, any][] = []
  for (const id of ids) {
    const e = b.d.clones.get(id)!
    const orig = e.current
    const copy = new Float64Array(orig)
    saved.push([e, orig])
    ;(e as any).current = copy
    copy[ATTR_INDEX.pace] = 100
    for (const a of K.WM204.pass) copy[ATTR_INDEX[a as keyof typeof ATTR_INDEX]] = (b.means as any).pass
  }
  try { fn() } finally { for (const [e, orig] of saved) (e as any).current = orig }
}

function coverDrawCount(m: any, zz: number, ball: number): number {
  const S = m.sides[ball], O = m.sides[1 - ball]
  return (S.cover[zz].length > 1 ? 1 : 0) + (O.cover[C.FACE[zz]].length > 1 ? 1 : 0)
}

const LINE_ZONE = [0, 3, 6, 9, 12] // LDF, LDM, LMF, LAM, LFW: lines 1…5

/** Run a C1 loss by the home side in zone `zz`, with the counter stream scripted to `q`. */
function loseInPlay(m: any, zz: number, q: number, level: number): { i: number; j: number; v: number; sRatio: number } {
  m.ball = 0
  m.zone = zz
  m.sides[0].tac.mentality = level
  const S = m.sides[0], O = m.sides[1]
  const i = S.cover[zz][0], j = O.cover[C.FACE[zz]][0]
  const l = line(zz)
  const v = C.breakV(m, 0, l)
  const sRatio = C.composite(m.ctx.derived, O.xi[j]!.id, 'pass') / (m.ctx.means as any).pass
  scriptCounter(m, [q], 0.999)
  script(m, [...Array(coverDrawCount(m, zz, 0)).fill(0), 0.999999, 0, 0, 0.999999, 0.999], 0.999)
  C.action(m)
  return { i, j, v, sRatio }
}

function breakStarted(m: any): boolean {
  return !!(m.brk && m.brk.side === 1 && m.sides[1].counters === 1 && m.counts.breaks === 1)
}

function prepareBreak(seed = 'ctr-002', opts: { keeper?: boolean; v?: number; winner?: number } = {}) {
  const { b, m } = fresh(seed, 3, 3)
  const S = m.sides[1], O = m.sides[0]
  m.ball = 1
  m.zone = 0
  m.acts = 4
  m.trace = []
  m.user = -1
  m.place = 0
  if (opts.keeper === false) m.sides[0].xi[0] = null
  m.brk = { side: 1, zone: 0, acts: m.acts, v: opts.v ?? 1.25, winner: opts.winner ?? 6 } as any
  return { b, m, S, O, front: C.frontTwo(S), fz: 13 }
}

function breakDraws(m: any, opts: { runnerPick?: number; chance?: boolean; outcome?: number; oneOnOne?: number; round?: number; card?: number; keeper?: boolean; v?: number; winner?: number; front?: number[] } = {}): number[] {
  const S = m.sides[1], O = m.sides[0]
  const front = opts.front ?? C.frontTwo(S)
  const runnerPick = opts.runnerPick ?? 0.25
  const runner = front.length > 1 ? front[Math.min(front.length - 1, Math.floor(runnerPick * front.length))] : front[0]
  const fz = 12 + lane(C.zoneOf(S.slots[runner]))
  const cover = O.cover[C.FACE[fz]]
  const defenderPick = cover.length > 1 ? 0 : undefined
  const v = opts.v ?? 1.25
  const pc = C.breakChanceP(v)
  const chance = opts.chance ? pc - EPS : pc + EPS
  const out = [...(front.length > 1 ? [runnerPick] : []), ...(defenderPick === undefined ? [] : [defenderPick]), chance]
  if (!opts.chance) {
    const u = opts.outcome ?? 0.8
    out.push(u)
    if (u >= 0.4 && u < 0.5) out.push(0.999, opts.card ?? 0.999) // foul: injury draw, then card
  } else {
    if (opts.keeper !== false) out.push(opts.oneOnOne ?? 0.5)
    if (opts.keeper !== false && (opts.oneOnOne ?? 0.5) < K.WM303.oneOnOne) out.push(opts.round ?? 0.999)
  }
  return out
}

/** CTR-001 (WM-302): breakP's formula, breakV/frontTwo, the start of a break after a C1 loss, and no break after a stop. */
export function ctr001(): void {
  assert.deepEqual(K.WM302, { p: { MF: 0.192, AM: 0.304, FW: 0.285 }, pace: 0.5, pass: 0.5 })
  assert.deepEqual(K.WM302.p, { MF: 0.192, AM: 0.304, FW: 0.285 })
  const pOf = (l: number) => [0, 0, 0, K.WM302.p.MF, K.WM302.p.AM, K.WM302.p.FW][l]
  for (let l = 1; l <= 5; l++) for (const d of [-2, -1, 0, 1, 2]) for (const v of [0.5, 1, 2]) for (const s of [0.5, 1, 2]) {
    const want = l <= 2 ? 0 : Math.min(1, pOf(l) * Math.exp(K.WM300.conceded * d) * Math.sqrt(v) * Math.sqrt(s))
    close(C.breakP(l, d, v, s), want, `breakP(${l}, ${d}, ${v}, ${s})`)
  }

  const b = build('ctr-001')
  withMeans(b, () => {
    // frontTwo: the two most advanced outfield places, ties to the lower place.
    {
      const { m } = freshWith(b)
      const S = m.sides[0]
      const want = S.xi.flatMap((a, i) => (a && S.slots[i] !== 'GK' ? [[i, C.ZLINE[C.zoneOf(S.slots[i])]]] : []))
        .sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 2).map((x) => x[0])
      assert.deepEqual(C.frontTwo(S), want, 'frontTwo')
    }

    // breakV: the winner's front two pace over the loser's deep outfield pace, then the same with pace doubled and halved.
    {
      const { m } = freshWith(b)
      const S = m.sides[0], O = m.sides[1]
      for (const i of O.xi.flatMap((a, i) => (a && O.slots[i] !== 'GK' ? [i] : []))) {
        if (i === 9 || i === 10) (m.ctx.derived.clones.get(O.xi[i]!.id) as any).current[ATTR_INDEX.pace] = 200
      }
      for (const i of S.xi.flatMap((a, i) => (a && S.slots[i] !== 'GK' ? [i] : []))) {
        const deep = C.ZLINE[C.zoneOf(S.slots[i])] <= 3
        ;(m.ctx.derived.clones.get(S.xi[i]!.id) as any).current[ATTR_INDEX.pace] = deep ? 50 : 100
      }
      for (const l of [3, 4, 5]) close(C.breakV(m, 0, l), 4, `breakV line ${l} with away front two doubled, home deep halved`)
      // restore pace for the probability loop
      for (const id of [...S.xi, ...O.xi].flatMap((a) => (a ? [a.id] : []))) (m.ctx.derived.clones.get(id) as any).current[ATTR_INDEX.pace] = 100
    }

    // The break starts exactly at breakP for each line and home mentality level.
    for (let l = 1; l <= 5; l++) for (const level of [1, 2, 3, 4, 5]) {
      const zz = LINE_ZONE[l - 1]
      {
        const { m } = freshWith(b, level, 3)
        const pre = { ball: 0 as const, zone: zz }
        const O = m.sides[1]
        m.ball = pre.ball; m.zone = pre.zone
        const v = C.breakV(m, 0, l)
        const j = O.cover[C.FACE[zz]][0]
        const sRatio = C.composite(m.ctx.derived, O.xi[j]!.id, 'pass') / (m.ctx.means as any).pass
        close(v, 1, `line ${l} level ${level}: pace ratio at means`)
        close(sRatio, 1, `line ${l} level ${level}: pass ratio at mean`)
        const expected = C.breakP(l, level - 3, v, sRatio)
        const { m: m2 } = freshWith(b, level, 3)
        const res = loseInPlay(m2, zz, expected > 0 ? expected - EPS : 0, level)
        if (expected > 0) {
          assert.ok(breakStarted(m2), `line ${l}, level ${level}: a break just below breakP`)
          assert.equal(m2.brk!.side, 1, `line ${l}, level ${level}: break side`)
          assert.equal(m2.brk!.zone, m2.zone, `line ${l}, level ${level}: break zone`)
          assert.equal(m2.brk!.acts, m2.acts, `line ${l}, level ${level}: break acts`)
          assert.equal(m2.brk!.winner, res.j, `line ${l}, level ${level}: break winner`)
          close(m2.brk!.v, res.v, `line ${l}, level ${level}: break v`)
          assert.equal(m2.sides[1].counters, 1, `line ${l}, level ${level}: counters`)
          assert.equal(m2.counts.breaks, 1, `line ${l}, level ${level}: counts.breaks`)
          assert.equal(C.STATS.at(-1), 'counters', 'STATS ends with counters')
          assert.equal((sideStats(m2.sides[1]) as any).counters, 1, 'sideStats counters')
          assert.equal(C.breakP(l, level - 3, res.v, res.sRatio), expected, `line ${l}, level ${level}: expected formula`)
          if (expected < 1) {
            const { m: m3 } = freshWith(b, level, 3)
            loseInPlay(m3, zz, expected + EPS, level)
            assert.equal((m3 as any).brk ?? null, null, `line ${l}, level ${level}: no break just above breakP`)
            assert.equal(((m3.sides[1] as any).counters ?? 0), 0, `line ${l}, level ${level}: no counter above`)
            assert.equal(m3.counts.breaks, undefined, `line ${l}, level ${level}: no break count above`)
          }
        } else {
          assert.equal((m2 as any).brk ?? null, null, `line ${l}, level ${level}: lines 1-2 never break`)
          assert.equal(m2.counts.breaks, undefined)
        }
      }
    }

    // The away side's next action is the break, with its runner and defender; then no break after a stoppage, kick-off or put-out.
    {
      const { m } = freshWith(b, 5, 3)
      const zz = LINE_ZONE[4]
      const pre = { ball: 0 as const, zone: zz }
      m.ball = pre.ball; m.zone = pre.zone
      const l = 5
      const v = C.breakV(m, 0, l)
      const j = m.sides[1].cover[C.FACE[zz]][0]
      const sRatio = C.composite(m.ctx.derived, m.sides[1].xi[j]!.id, 'pass') / (m.ctx.means as any).pass
      const expected = C.breakP(l, 2, v, sRatio)
      const { m: live } = freshWith(b, 5, 3)
      loseInPlay(live, zz, expected - EPS, 5)
      assert.ok(breakStarted(live), 'break started for the next-action check')
      const S = live.sides[1], O = live.sides[0]
      const front = C.frontTwo(S)
      const runner = front[0]
      const fz = 12 + lane(C.zoneOf(S.slots[runner]))
      const defender = O.cover[C.FACE[fz]][0]
      scriptCounter(live, [0.25, ...(O.cover[C.FACE[fz]].length > 1 ? [0] : []), C.breakChanceP(live.brk!.v) + EPS, 0.8], 0.999)
      script(live, [], 0.999)
      C.action(live)
      assert.equal((live as any).brk, null, 'the break is consumed by the next action')
      assert.equal(live.counts.breakActions, 1, 'the next action is the break')
      // The record is only made when followed; inspect the state and counts on the result path here.
      assert.equal(live.counts.breakKept, 1, 'the break kept the ball')
      assert.equal(live.ball, 1, 'the break side keeps the ball')
      assert.equal(live.zone, 9 + lane(C.zoneOf(S.slots[runner])), 'the break keeps it in the AM zone of the runner lane')
      assert.ok(defender >= 0, 'defender chosen')
    }
    for (const how of ['stoppage', 'kickoff', 'putout'] as const) {
      const { m } = freshWith(b, 5, 3)
      const zz = LINE_ZONE[4]
      const l = 5
      m.ball = 0; m.zone = zz
      const v = C.breakV(m, 0, l)
      const j = m.sides[1].cover[C.FACE[zz]][0]
      const sRatio = C.composite(m.ctx.derived, m.sides[1].xi[j]!.id, 'pass') / (m.ctx.means as any).pass
      loseInPlay(m, zz, C.breakP(l, 2, v, sRatio) - EPS, 5)
      assert.ok(breakStarted(m), `${how}: break started`)
      if (how === 'stoppage') m.restart = true
      else if (how === 'kickoff') C.kickOff(m, 0)
      else {
        const app = m.sides[0].xi[6]!
        C.hurtLater(m, 0, app, 'injContact')
        C.leaveNow(m)
        assert.equal(m.counts.putOut, 1, 'the ball was put out')
      }
      scriptCounter(m, [], 0.999)
      script(m, [], 0.999)
      C.action(m)
      assert.equal(m.counts.breakActions, undefined, `${how}: no break action plays`)
      assert.equal((m as any).brk ?? null, null, `${how}: the break is consumed`)
    }
  })
}

/** CTR-002 (WM-303): the break action's runner and defender, chance, lost/foul/kept, keeper and one-on-one outcomes. */
export function ctr002(): void {
  assert.deepEqual(K.WM303, { chance: 0.25, lost: 0.4, foul: 0.1, oneOnOne: 0.285, c: -1.95, onTarget: 0.36 })
  for (const v of [0.5, 1, 2]) close(C.breakChanceP(v), sig(logit(K.WM303.chance) + Math.log(v)), `breakChanceP(${v})`)
  for (const fin of [-0.4, 0, 0.5]) for (const live of [-0.2, 0, 0.3]) for (const keeper of [-0.5, 0, 0.6]) {
    close(C.breakShotP(fin, live, keeper), sig(K.WM303.c + fin + live - keeper), `breakShotP(${fin}, ${live}, ${keeper})`)
  }
  for (const d of [-2, 0, 2]) close(C.oneOnOneP(d), K.WM304.share * Math.exp(K.WM300.conceded * d), `oneOnOneP(${d})`)

  const runnerCheck = (opts: { runnerPick: number; chance?: boolean; outcome?: number; keeper?: boolean; oneOnOne?: number; round?: number; card?: number; minute?: number[] }) => {
    const { m, S, O, front } = prepareBreak('ctr-002')
    const runner = front[Math.floor(opts.runnerPick * front.length)]
    const fz = 12 + lane(C.zoneOf(S.slots[runner]))
    const cover = O.cover[C.FACE[fz]]
    const defender = cover[0]
    scriptCounter(m, breakDraws(m, { ...opts, front, keeper: opts.keeper ?? true }), 0.999)
    script(m, opts.minute ?? [0.2, 0.999, 0.999], 0.999)
    C.action(m)
    const ev = m.trace!.find((e) => e.act) as any
    assert.equal(ev.counter, true, 'the break action is marked counter')
    assert.equal(ev.cloneId, S.xi[runner]!.id, 'the runner is the drawn front-two clone')
    assert.equal(ev.otherId, O.xi[defender]!.id, 'the defender is the drawn covering clone')
    assert.equal(m.ci, runner, 'm.ci is the runner')
    assert.equal(m.cj, defender, 'm.cj is the defender')
    assert.equal(m.counts.breakActions, 1, 'one break action')
    return { m, S, O, runner, defender, fz, ev }
  }

  // The runner and defender draws and the three no-chance outcomes.
  {
    const { m, S, O, fz, ev } = runnerCheck({ runnerPick: 0.75, chance: false, outcome: 0.2 })
    assert.equal(m.counts.breakChances, undefined, 'no chance')
    assert.equal(m.counts.breakLost, 1, 'the break loses the ball')
    assert.equal(m.ball, 0, 'the home side has the ball')
    assert.equal(m.zone, C.FACE[fz], 'the home side has it in the facing zone')
    assert.equal(ev.kind, 'lost', 'the action ends lost')
    assert.equal((m as any).brk, null, 'a lost break starts no break')
    assert.equal(m.counts.breaks, undefined, 'no break count on a lost break')
    assert.ok(O.xi.some((a) => a && a.id === ev.otherId), 'defender belongs to the defending side')
    assert.ok(S.xi.some((a) => a && a.id === ev.cloneId), 'runner belongs to the break side')
  }
  {
    const { m, S, runner } = runnerCheck({ runnerPick: 0.25, chance: false, outcome: 0.45, card: (K.WM169.red + K.WM169.yellow) / 2 })
    assert.equal(m.counts.breakFouls, 1, 'the break foul')
    assert.equal(m.counts.fouls, 1, 'a foul')
    assert.equal(m.sides[0].fouls, 1, 'the defender side fouls')
    assert.equal(m.cards.length, 1, 'the defender is booked')
    assert.equal(m.cards[0].kind, 'yellow', 'yellow card')
    assert.equal(m.cards[0].side, 0, 'home defender card')
    assert.equal(m.ball, 1, 'away free kick')
    assert.equal(m.zone, 9 + lane(C.zoneOf(S.slots[runner])), 'away AM zone of the runner lane')
    assert.equal(m.pend, 1, 'a free kick in the AM zone')
    assert.equal(m.counts.freeKicks, 1, 'free kick count')
  }
  {
    const { m, S, runner } = runnerCheck({ runnerPick: 0.25, chance: false, outcome: 0.8 })
    assert.equal(m.counts.breakKept, 1, 'the break keeps the ball')
    assert.equal(m.ball, 1, 'away keeps it')
    assert.equal(m.zone, 9 + lane(C.zoneOf(S.slots[runner])), 'away AM zone of the lane')
    assert.equal(m.counts.breakLost, undefined)
    assert.equal(m.counts.breakFouls, undefined)
  }

  // A chance with the home keeper, without a one-on-one, shoots from the runner's FW zone; the winner is the maker.
  {
    const { m, S, runner, ev } = runnerCheck({ runnerPick: 0.25, chance: true, oneOnOne: 0.5, keeper: true })
    assert.equal(m.counts.breakChances, 1, 'a break chance')
    assert.equal(m.counts.breakShots, 1, 'the break shot')
    assert.equal(m.counts.oneOnOnes, undefined, 'not a one-on-one above WM303.oneOnOne')
    assert.equal(ev.shot, 'open', 'the break shot is open play')
    assert.equal(ev.shooterId, S.xi[runner]!.id, 'the runner shoots')
    assert.equal(m.zone, C.GKZ, 'the saved break shot leaves the keeper the ball')
    assert.equal(m.sides[1].shots, 1, 'one shot counted')
  }
  // The break's shot scores just below σ(WM-303's c + finish term + live − keeper) and not just above; the clone who won the ball made it.
  {
    const pre = prepareBreak('ctr-002')
    const runner = pre.front[0]
    const p = C.breakShotP(pre.S.fin[runner], pre.S.lf[runner], C.keeperTerm(pre.O))
    const { m, S, ev } = runnerCheck({ runnerPick: 0.25, chance: true, oneOnOne: 0.5, keeper: true, minute: [p - EPS, 0.999] })
    assert.equal(ev.kind, 'goal', 'a goal just below the break shot probability')
    assert.equal(ev.shooterId, S.xi[runner]!.id, 'the runner scores')
    assert.equal(ev.makerId, S.xi[6]!.id, 'the clone who won the ball is the maker')
    assert.equal(m.counts.breakGoals, 1, 'a break goal')
    const above = runnerCheck({ runnerPick: 0.25, chance: true, oneOnOne: 0.5, keeper: true, minute: [p + EPS, 0.999, 0.999] })
    assert.notEqual(above.ev.kind, 'goal', 'no goal just above the break shot probability')
  }
  // Nobody in goal: no one-on-one, still a break shot.
  {
    const { m, S, runner, ev } = runnerCheck({ runnerPick: 0.25, chance: true, keeper: false })
    assert.equal(m.counts.breakChances, 1)
    assert.equal(m.counts.breakShots, 1)
    assert.equal(m.counts.oneOnOnes, undefined, 'no one-on-one with nobody in goal')
    assert.equal(ev.oneOnOne ?? null, null)
    assert.equal(ev.shooterId, S.xi[runner]!.id)
    assert.equal(m.sides[1].shots, 1)
  }
  // A one-on-one at the 0.285 draw.
  {
    const { m, O, ev } = runnerCheck({ runnerPick: 0.25, chance: true, oneOnOne: K.WM303.oneOnOne - EPS, round: 0.999, keeper: true })
    assert.equal(m.counts.breakChances, 1)
    assert.equal(m.counts.oneOnOnes, 1, 'a one-on-one below 0.285')
    assert.equal(m.counts.oneOnOnesBreak, 1, 'a one-on-one from a break')
    assert.equal(m.counts.oneOnOneShots, 1, 'the one-on-one shot')
    assert.equal(ev.oneOnOne, 'shot', 'round draw above roundP: the one-on-one is a shot')
    assert.equal(ev.keeperId, O.xi[0]!.id, 'the keeper is recorded')
    assert.equal(ev.counter, true)
    const scored = runnerCheck({ runnerPick: 0.25, chance: true, oneOnOne: K.WM303.oneOnOne - EPS, round: 0.999, keeper: true, minute: [0, 0.999] })
    assert.equal(scored.ev.kind, 'goal', 'the one-on-one scores')
    assert.equal(scored.ev.makerId, scored.S.xi[6]!.id, 'the winner is the maker')
    assert.equal(scored.m.counts.oneOnOneGoals, 1, 'a one-on-one goal')
    assert.equal(scored.m.counts.breakGoals, 1, 'a break goal')
  }
  // A no-chance kept break draws nothing from the minute stream (all draws are the counter stream's).
  {
    const { m, front } = prepareBreak('ctr-002')
    scriptCounter(m, breakDraws(m, { front, runnerPick: 0.25, chance: false, outcome: 0.8 }), 0.999)
    const calls = trackRng(m, [], 0.999)
    C.action(m)
    assert.equal(calls(), 0, 'the no-chance kept break takes no draw from m.rng')
  }
}

/** CTR-003 (WM-304): ordinary open chances in the AM and FW lines, the one-on-one share and its round and shot probabilities. */
export function ctr003(): void {
  assert.deepEqual(K.WM304, { share: 0.12, round: 0.15, roundMax: 0.5, c: -1.53, onTarget: 0.48 })
  for (const d of [-2, 0, 2]) close(C.oneOnOneP(d), K.WM304.share * Math.exp(K.WM300.conceded * d), `oneOnOneP(${d})`)
  for (const [x, g] of [[0.5, 2], [1, 1], [2, 0.5], [4, 1], [100, 1]] as const) {
    close(C.roundP(x, g), Math.min(K.WM304.roundMax, K.WM304.round * Math.sqrt(x) * Math.pow(g, -0.5)), `roundP(${x}, ${g})`)
  }
  for (const [f, live, k, liveGk] of [[1, 0, 1, 0], [2, 0.1, 2, -0.1], [0.5, -0.2, 1.5, 0.2]] as const) {
    close(C.oneOnOneGoalP(f, live, k, liveGk), sig(K.WM304.c + Math.log(f) + live - Math.log(k) - liveGk), `oneOnOneGoalP(${f}, ${live}, ${k}, ${liveGk})`)
  }

  const b = build('ctr-003')
  const bMeans = b.means as any
  assert.equal(typeof bMeans.takeOn, 'number')
  assert.equal(typeof bMeans.keeperRound, 'number')
  assert.equal(typeof bMeans.oneOnOne, 'number')
  assert.equal(typeof bMeans.keeperOneOnOne, 'number')

  const runChance = (slot: string, awayLevel: number, opts: { keeper?: boolean; counterDraw?: number; header?: boolean } = {}) => {
    const { m } = freshWith(b, 3, awayLevel)
    const zz = C.zoneOf(slot as any)
    const wide = lane(zz) !== 1
    m.ball = 0
    m.zone = zz
    m.trace = []
    m.user = -1
    m.place = 0
    if (opts.keeper === false) m.sides[1].xi[0] = null
    scriptCounter(m, [opts.counterDraw ?? 0.5, 0.999], 0.999)
    const draws = [...Array(coverDrawCount(m, zz, 0)).fill(0), 0, 0, 0, 0.999999, 0, ...(wide ? [opts.header ? 0 : 0.999] : []), 0.5, 0.2, 0.999, 0.999]
    script(m, draws, 0.999)
    C.action(m)
    return { m, ev: m.trace!.find((e) => e.act) as any, zz }
  }

  // FW line: one-on-one with share × exp(conceded × (away level − 3)); AM line never; no keeper never; a header never.
  for (const slot of ['LAM', 'CAM', 'RAM', 'LFW', 'CFW', 'RFW'] as const) {
    for (const awayLevel of [1, 2, 3, 4, 5]) {
      const zz = C.zoneOf(slot)
      const expected = line(zz) === 5 ? K.WM304.share * Math.exp(K.WM300.conceded * (awayLevel - 3)) : 0
      if (expected > 0) {
        const below = runChance(slot, awayLevel, { keeper: true, counterDraw: expected - EPS })
        assert.equal(below.m.counts.oneOnOnes, 1, `${slot}, away ${awayLevel}: one-on-one just below the share`)
        assert.ok(below.ev.oneOnOne === 'shot' || below.ev.oneOnOne === 'round', `${slot}: oneOnOne recorded`)
        assert.equal(below.ev.keeperId, below.m.sides[1].xi[0]!.id, `${slot}: keeper recorded`)
        const above = runChance(slot, awayLevel, { keeper: true, counterDraw: expected + EPS })
        assert.equal(above.m.counts.oneOnOnes, undefined, `${slot}, away ${awayLevel}: no one-on-one just above the share`)
        assert.equal(above.ev.oneOnOne ?? null, null, `${slot}: no oneOnOne above`)
        assert.equal(above.m.sides[0].shots, 1, `${slot}: an ordinary shot above`)
      } else {
        const r = runChance(slot, awayLevel, { keeper: true, counterDraw: 0 })
        assert.equal(r.m.counts.oneOnOnes, undefined, `${slot}, away ${awayLevel}: AM line never a one-on-one`)
        assert.equal(r.ev.oneOnOne ?? null, null, `${slot}: no oneOnOne in the AM line`)
        assert.equal(r.m.sides[0].shots, 1, `${slot}: an ordinary shot`)
      }
    }
  }
  for (const slot of ['LFW', 'CFW', 'RFW'] as const) {
    const r = runChance(slot, 5, { keeper: false, counterDraw: 0 })
    assert.equal(r.m.counts.oneOnOnes, undefined, `${slot}: no one-on-one with nobody in goal`)
    assert.equal(r.ev.oneOnOne ?? null, null)
    assert.equal(r.m.sides[0].shots, 1)
  }
  {
    const r = runChance('LFW', 5, { keeper: true, counterDraw: 0, header: true })
    assert.equal(r.ev.shot, 'header', 'a header is not a one-on-one')
    assert.equal(r.m.counts.oneOnOnes, undefined, 'a header never a one-on-one')
    assert.equal(r.ev.oneOnOne ?? null, null)
  }

  // The actual round/shot ratios from the means: the forward's take-on attrs and the keeper's round attrs doubled,
  // then his finishing/composure and the keeper's one-on-one attrs doubled for the shot.
  withMeans(b, () => {
    const m0 = freshWith(b, 3, 5).m
    const zz = C.zoneOf('CFW')
    const homeIds = m0.sides[0].xi.flatMap((a) => (a && a.slot !== 'GK' ? [a.id] : []))
    const gkId = m0.sides[1].xi[0]!.id
    const save = new Map<any, any>()
    const set = (id: any, attrs: string[], value: number) => {
      const e = b.d.clones.get(id)!
      if (!save.has(id)) { save.set(id, e.current); (e as any).current = new Float64Array(e.current) }
      for (const a of attrs) (e as any).current[ATTR_INDEX[a as keyof typeof ATTR_INDEX]] = value
    }
    const rp = (counter: number[]) => {
      const { m } = freshWith(b, 3, 5)
      m.ball = 0; m.zone = zz; m.trace = []; m.user = -1; m.place = 0
      const wide = lane(zz) !== 1
      scriptCounter(m, counter, 0.999)
      script(m, [...Array(coverDrawCount(m, zz, 0)).fill(0), 0, 0, 0, 0.999999, 0, ...(wide ? [0.999] : []), 0.5, 0.2, 0.999, 0.999], 0.999)
      C.action(m)
      return { m, ev: m.trace!.find((e) => e.act) as any }
    }
    for (const id of homeIds) set(id, ['dribbling', 'ballControl', 'pace'], 2 * bMeans.takeOn)
    set(gkId, ['oneOnOnes', 'sweeping'], 2 * bMeans.keeperRound)
    try {
      // round boundary: with x/x̄ = 2 and g/ḡ = 2, roundP = WM-304's round.
      const expectedRound = C.roundP(2, 2)
      const dec = C.oneOnOneP(2)
      const p = C.emptyGoalP(2, 2)
      const keepU = p + (1 - p) * 0.999
      const roundBelow = rp([dec - EPS, expectedRound - EPS, keepU])
      assert.equal(roundBelow.ev.oneOnOne, 'round', 'round just below roundP')
      assert.equal(roundBelow.ev.rounded, 'keep', 'the rounded outcome is recorded')
      assert.equal(roundBelow.m.counts.rounds, 1, 'round count')
      const roundAbove = rp([dec - EPS, expectedRound + EPS])
      assert.equal(roundAbove.ev.oneOnOne, 'shot', 'shot just above roundP')
      assert.equal(roundAbove.m.counts.oneOnOneShots, 1, 'one-on-one shot count')
      assert.equal(roundAbove.ev.shot, 'open', 'one-on-one shot is open play')
      assert.equal(roundAbove.ev.keeperId, roundAbove.m.sides[1].xi[0]!.id, 'keeper on the one-on-one')

      // the shot's finishing/composure and keeper's one-on-one attributes, doubled.
      for (const id of homeIds) set(id, ['finishing', 'composure'], 2 * bMeans.oneOnOne)
      set(gkId, ['oneOnOnes', 'reactions', 'gkPositioning'], 2 * bMeans.keeperOneOnOne)
      const shot = rp([dec - EPS, 0.999])
      assert.equal(shot.ev.oneOnOne, 'shot', 'one-on-one shot with doubled finishing and keeper attributes')
      assert.equal(shot.ev.keeperId, shot.m.sides[1].xi[0]!.id)
      assert.equal(shot.m.counts.oneOnOneShots, 1)
      assert.equal(shot.ev.shot, 'open')
    } finally {
      for (const [id, curRef] of save) (b.d.clones.get(id) as any).current = curRef
    }
  })
}

const ROUNDED_ENDS = ['shot', 'box-foul', 'foul', 'keeper', 'goal-kick', 'corner', 'throw-in', 'recovered', 'attacker-foul', 'keep'] as const

function roundedMatch() {
  const { b, m } = fresh('ctr-004', 3, 3)
  const zz = C.zoneOf('CFW')
  m.ball = 0; m.zone = zz; m.trace = []; m.xa = {} as any; m.user = -1; m.place = 0
  m.sides[0].xi[9]!.foulMult = 1
  m.sides[1].xi[0]!.foulMult = 1
  m.sides[0].cardMult = 1; m.sides[1].cardMult = 1
  for (const S of m.sides) for (const a of S.xi) if (a) a.cm = 0
  return { b, m, zz, k: 9, mk: 6, s: 0 as const, A: 1 as const }
}

/** CTR-004 (WM-305, WM-306): the rounded finish's empty-goal chance, all ten rest outcomes, and the keeper's card. */
export function ctr004(): void {
  assert.deepEqual(K.WM305, { goal: 0.211, size: 0.5, rest: { shot: 26.8, saved: 0.47, boxFoul: 12.5, foul: 3.0, keeper: 7.7, out: [5.7, 1.5, 0.6], recovered: 14.9, attackerFoul: 2.1, keep: 1.5 } })
  assert.deepEqual(K.WM306, { box: { red: 0.05, yellow: 0.26 }, out: { red: 0.40, yellow: 0.60 } })
  const ROUNDED_WEIGHTS = [K.WM305.rest.shot, K.WM305.rest.boxFoul, K.WM305.rest.foul, K.WM305.rest.keeper, ...K.WM305.rest.out, K.WM305.rest.recovered, K.WM305.rest.attackerFoul, K.WM305.rest.keep]
  const ROUNDED_SUM = ROUNDED_WEIGHTS.reduce((t, x) => t + x, 0)
  const restFor = (i: number): number => {
    let before = 0
    for (let k = 0; k < i; k++) before += ROUNDED_WEIGHTS[k]
    return (before + ROUNDED_WEIGHTS[i] / 2) / ROUNDED_SUM
  }
  for (const [x, g] of [[0.5, 2], [1, 1], [2, 0.5], [2, 2]] as const) {
    close(C.emptyGoalP(x, g), sig(logit(K.WM305.goal) + 0.5 * Math.log(x) - 0.5 * Math.log(g)), `emptyGoalP(${x}, ${g})`)
  }

  const run = (outcome: string, opts: { keeperBooked?: boolean; card?: number; shot?: number } = {}) => {
    const { m, zz, k, mk, s, A } = roundedMatch()
    if (opts.keeperBooked) m.sides[A].xi[0]!.yc = 1
    const xRatio = 1, gRatio = 1
    const p = C.emptyGoalP(xRatio, gRatio)
    let counter: number[]
    let minute: number[]
    if (outcome === 'goal') {
      counter = [p / 2]
      minute = [0.999, 0.999]
    } else if (outcome === 'shot') {
      counter = [p + (1 - p) * restFor(0), ...(opts.shot === undefined ? [] : [opts.shot])]
      minute = [opts.shot ?? 0.2, 0.5, 0.5, 0.999]
    } else {
      const idx = ROUNDED_ENDS.indexOf(outcome as any)
      counter = [p + (1 - p) * restFor(idx)]
      minute = [0.999, 0.999]
      if (outcome === 'box-foul' || outcome === 'foul' || outcome === 'attacker-foul') {
        counter.push(0.999, opts.card ?? 0.999) // injury, then keeper/attacker card
        if (outcome === 'attacker-foul') minute = [0.999, opts.card ?? 0.999]
      } else if (outcome === 'corner') {
        counter.push(0.0) // corner lane from the centre
        minute = [0.0, 0.999]
      } else if (outcome === 'throw-in') {
        counter.push(0.0, 0.0) // throw-in row, then the lane from the centre
        minute = [0.0, 0.0, 0.999]
      }
    }
    scriptCounter(m, counter, 0.999)
    script(m, minute, 0.999)
    C.rounded(m, s, k, mk, zz, xRatio, gRatio)
    return { m, zz, k, mk, s, A }
  }

  {
    const { m, s, k } = run('goal')
    assert.equal((m.xa as any).rounded, 'goal', 'empty goal outcome')
    assert.equal(m.goals.length, 1, 'a goal in the empty goal')
    assert.equal(m.goals[0].cloneId, m.sides[s].xi[k]!.id, 'the forward scores')
    assert.equal(m.sides[s].shots, 1, 'the empty-goal shot counts as a shot')
  }
  {
    const { m, s } = run('shot', { shot: 0.2 })
    assert.equal((m.xa as any).rounded, 'shot', 'shot outcome')
    assert.equal(m.sides[s].shots, 1, 'the shot not scored counts as a shot')
    assert.equal(m.sides[1].saves, 1, 'saved below 0.47')
    assert.equal(m.goals.length, 0, 'no goal')
  }
  {
    const { m, s } = run('shot', { shot: 0.6 })
    assert.equal((m.xa as any).rounded, 'shot')
    assert.equal(m.sides[s].shots, 1)
    assert.equal(m.sides[1].saves, 0, 'not saved above 0.47')
  }
  {
    const { m, zz, s, A } = run('box-foul')
    assert.equal((m.xa as any).rounded, 'box-foul')
    assert.equal(m.pend, 2, 'the keeper foul in the area is a penalty')
    assert.equal(m.ball, s, 'home penalty')
    assert.equal(m.zone, zz, 'at the foul zone')
    assert.equal(m.counts.fouls, 1)
    assert.equal(m.sides[A].fouls, 1)
  }
  {
    const { m, s, A, zz } = run('foul')
    assert.equal((m.xa as any).rounded, 'foul')
    assert.equal(m.pend, 1, 'the keeper foul outside is a free kick')
    assert.equal(m.ball, s, 'home free kick')
    assert.equal(m.zone, 9 + lane(zz), 'the AM zone of the lane')
    assert.equal(m.counts.freeKicks, 1)
    assert.equal(m.sides[A].fouls, 1)
  }
  {
    const { m, A } = run('keeper')
    assert.equal((m.xa as any).rounded, 'keeper')
    assert.equal(m.ball, A, 'the keeper has the ball')
    assert.equal(m.zone, C.GKZ, 'in the goalkeeper state')
  }
  {
    const { m, A } = run('goal-kick')
    assert.equal((m.xa as any).rounded, 'goal-kick')
    assert.equal(m.pend, 4, 'a goal kick follows')
    assert.equal(m.ball, A)
    assert.equal(m.zone, C.GKZ)
    assert.equal(m.counts.goalKicks, 1)
  }
  {
    const { m, s } = run('corner')
    assert.equal((m.xa as any).rounded, 'corner')
    assert.equal(m.pend, 3, 'a corner follows')
    assert.equal(m.ball, s)
    assert.ok(m.zone === 12 || m.zone === 14, 'a corner from the centre goes to a wide lane')
    assert.equal(m.counts.corners, 1)
  }
  {
    const { m, A } = run('throw-in')
    assert.equal((m.xa as any).rounded, 'throw-in')
    assert.equal(m.ball, A, 'away throw-in')
    assert.equal(m.thrown, A)
    assert.equal(m.counts.throwIns, 1)
  }
  {
    const { m, zz, A } = run('recovered')
    assert.equal((m.xa as any).rounded, 'recovered')
    assert.equal(m.ball, A)
    assert.equal(m.zone, C.FACE[zz], 'the away side has it in the facing zone')
  }
  {
    const { m, s, A, zz } = run('attacker-foul', { card: (K.WM169.red + K.WM169.yellow) / 2 })
    assert.equal((m.xa as any).rounded, 'attacker-foul')
    assert.equal(m.ball, A, 'away free kick')
    assert.equal(m.zone, C.FACE[zz], 'away free kick in the facing zone')
    assert.equal(m.counts.freeKicks, 1)
    assert.equal(m.cards.length, 1, 'the forward is booked')
    assert.equal(m.cards[0].side, s, 'home forward card')
  }
  {
    const { m, zz, s } = run('keep')
    assert.equal((m.xa as any).rounded, 'keep')
    assert.equal(m.ball, s)
    assert.equal(m.zone, zz, 'home keeps it in the FW zone')
  }

  // keeperCard: the box and outside probabilities, independent of foul factor and discipline; a booked keeper's yellow is his second.
  const cardCase = (box: boolean, u: number, booked = false) => {
    const { m, A } = roundedMatch()
    const gk = m.sides[A].xi[0]!
    gk.yc = booked ? 1 : 0
    gk.foulMult = 1000
    m.sides[A].cardMult = 1000
    script(m, [u], 0.999)
    C.keeperCard(m, A, gk, box, 13)
    return { m, gk }
  }
  {
    const redBox = cardCase(true, K.WM306.box.red - EPS)
    assert.equal(redBox.m.cards.at(-1)!.kind, 'red', 'box red just below 0.05')
    assert.ok(redBox.gk.off, 'box red sends the keeper off')
    const yBox = cardCase(true, K.WM306.box.red + K.WM306.box.yellow / 2)
    assert.equal(yBox.m.cards.at(-1)!.kind, 'yellow', 'box yellow between 0.05 and 0.31')
    assert.equal(cardCase(true, K.WM306.box.red + K.WM306.box.yellow + EPS).m.cards.length, 0, 'box no card above 0.31')
    const redOut = cardCase(false, K.WM306.out.red - EPS)
    assert.equal(redOut.m.cards.at(-1)!.kind, 'red', 'out red just below 0.40')
    const yOut = cardCase(false, K.WM306.out.red + K.WM306.out.yellow / 2)
    assert.equal(yOut.m.cards.at(-1)!.kind, 'yellow', 'out yellow between 0.40 and 1.00')
    assert.equal(cardCase(false, K.WM306.out.red + K.WM306.out.yellow + EPS).m.cards.length, 0, 'out no card above 1.00')
    const second = cardCase(true, K.WM306.box.red + K.WM306.box.yellow / 2, true)
    assert.equal(second.m.cards.at(-1)!.kind, 'second-yellow', 'a booked keeper\'s yellow is his second')
    assert.ok(second.gk.off, 'the booked keeper is sent off')
    const { m: m2, A } = roundedMatch()
    const gk = m2.sides[A].xi[0]!
    script(m2, [K.WM306.box.red - EPS], 0.999)
    C.keeperCard(m2, A, gk, true, 13)
    C.leaveNow(m2)
    assert.equal(m2.counts.keeperOn, 1, 'WM-256 brings the bench keeper on')
    assert.ok(m2.sides[A].xi.some((a, i) => a && a.role === 'P' && m2.sides[A].slots[i] === 'GK'), 'the replacement is in goal')
  }

  // foul with keeper: box always a penalty with no WM-171 draw; out never a penalty; the keeper card is WM-306's.
  for (const kind of ['box', 'out'] as const) {
    const { m, zz, k, s, A } = roundedMatch()
    let calls = 0
    m.rng = { next: () => { calls++; return 0.999 }, normal: () => 0, int: (lo: number) => lo, triangular: (lo: number) => lo, poisson: () => 0 } as any
    C.foul(m, A, m.sides[A].xi[0]!, m.sides[s].xi[k]!, kind === 'box' ? zz : 9 + lane(zz), kind)
    assert.equal(calls, 2, `foul with keeper (${kind}): injury and card draws, no WM-171 draw`)
    assert.equal(m.pend, kind === 'box' ? 2 : 1, `foul with keeper (${kind}): penalty or free kick`)
    assert.equal(m.ball, s)
  }
}

/** CTR-005: the record of breaks, one-on-ones and rounded finishes, its views, and the result-only path's identical draws. */
export function ctr005(): void {
  const b = build('ctr-005')
  const hasAll = (m: any) => (m.counts.breakShots ?? 0) > 0 && (m.counts.oneOnOnes ?? 0) > 0 && (m.counts.rounds ?? 0) > 0
  const play = (index: number, record: boolean) => {
    const m = C.openMatch(b.ctx({ index }))
    if (record) {
      followMatch(m, 0, false)
      m.user = -1
      m.sides[0].waits = false
      m.trace = []
    }
    C.advanceMatch(m, 90)
    return m
  }
  let found = -1
  for (let index = 0; index < 380; index++) {
    const m = play(index, false)
    if (hasAll(m)) { found = index; break }
  }
  assert.ok(found >= 0, 'a match of seed ctr-005 holds a break shot, a one-on-one and a keeper gone round')

  const m = play(found, true) as any
  const tr = m.trace as any[]
  assert.ok(Array.isArray(tr) && tr.length > 0, 'the followed match has a record')
  const counters = tr.filter((e) => e.kind === 'counter')
  assert.equal(counters.length, m.counts.breaks ?? 0, 'one counter event for each break started')
  for (const e of counters) {
    assert.ok(e.side === 'home' || e.side === 'away', 'counter event side')
    assert.ok(Number.isInteger(e.zone), 'counter event zone')
    assert.notEqual(e.cloneId, null, 'counter event winner clone')
  }
  const counterActs = tr.filter((e) => e.act && e.counter === true)
  assert.equal(counterActs.length, m.counts.breakActions ?? 0, 'each break action is marked counter')
  for (const e of counterActs) {
    assert.notEqual(e.cloneId, null, 'break runner')
    assert.notEqual(e.otherId, null, 'break defender')
  }
  const oneActs = tr.filter((e) => e.act && e.oneOnOne)
  assert.ok(oneActs.length > 0, 'a one-on-one in the record')
  for (const e of oneActs) {
    assert.ok(e.oneOnOne === 'shot' || e.oneOnOne === 'round', 'oneOnOne is shot or round')
    assert.notEqual(e.keeperId, null, 'one-on-one has the keeper')
    if (e.oneOnOne === 'shot') assert.equal(e.shot, 'open', 'one-on-one shot is open')
    if (e.oneOnOne === 'round') assert.ok(e.rounded, 'a round one-on-one has its rounded outcome')
  }
  const roundedActs = tr.filter((e) => e.act && e.rounded)
  assert.ok(roundedActs.length > 0, 'a keeper gone round in the record')
  for (const e of roundedActs) {
    assert.ok(['goal', ...ROUNDED_ENDS].includes(e.rounded), `rounded outcome ${e.rounded}`)   // WM-305's eleven: the empty goal and the ten others
    assert.equal(e.oneOnOne, 'round', 'rounded belongs to a round one-on-one')
  }
  for (const e of tr.filter((e) => e.act)) {
    assert.ok(Array.isArray(e.mentality) && e.mentality.length === 2, 'every action holds the two mentality levels')
    assert.ok(e.mentality.every((x: number) => x >= 1 && x <= 5), 'mentality levels in 1…5')
  }

  for (const e of tr) {
    const v = matchEventView(e) as any
    assert.equal(v.counter, e.counter === true, 'view counter')
    assert.equal(v.oneOnOne, e.oneOnOne ?? null, 'view oneOnOne')
    assert.equal(v.rounded, e.rounded ?? null, 'view rounded')
    assert.deepEqual(v.mentality, e.mentality ? [...e.mentality] : [], 'view mentality')
  }
  {
    const bare = matchEventView({ minute: 0, plus: 0, act: false, place: 0, kind: 'second-half', side: 'home', zone: 0, cloneId: null, otherId: null } as any) as any
    assert.deepEqual([bare.counter, bare.oneOnOne, bare.rounded, bare.mentality], [false, null, null, []], 'view defaults')
  }

  assert.equal(STATS.at(-1), 'counters', 'STATS ends with counters')
  assert.equal(STAT_ROW, 2 + 2 * STATS.length, 'STAT_ROW with counters')
  for (const S of m.sides) {
    const st = sideStats(S) as any
    assert.equal(st.counters, S.counters ?? 0, 'sideStats counters')
  }
  const last = statsAfter(m, m.acts) as any
  assert.equal(Object.keys(last.home).at(-1), 'counters', 'the logged statistics end with counters')

  const m2 = play(found, false) as any
  assert.equal(m2.trace, null, 'the result-only path records no trace')
  assert.deepEqual([m2.sides[0].goals, m2.sides[1].goals], [m.sides[0].goals, m.sides[1].goals], 'same score')
  assert.deepEqual(sideStats(m2.sides[0]), sideStats(m.sides[0]), 'same home statistics')
  assert.deepEqual(sideStats(m2.sides[1]), sideStats(m.sides[1]), 'same away statistics')
  assert.deepEqual(m2.log, m.log, 'same draws and statistics log')
  assert.deepEqual(m2.goals, m.goals, 'same goals')
  assert.deepEqual(m2.cards, m.cards, 'same cards')
  assert.deepEqual(m2.subs, m.subs, 'same substitutions')
  assert.deepEqual(m2.injured, m.injured, 'same injuries')
  assert.deepEqual(m2.added, m.added, 'same added time')
  assert.deepEqual(m2.counts, m.counts, 'same counts')
  assert.deepEqual(finishMatch(m2), finishMatch(m), 'same result')
}
