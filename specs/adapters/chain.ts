// Executes specs/chain.tsv against packages/engine/src/chain.ts (the match chain of WM-151…WM-184, WM-186, WM-187, WM-197…WM-199, WM-203…WM-209). Expected values
// are recomputed here from the WM formulas and constants.ts; scripted generators fix the draws where a row needs a
// particular branch, and the keyed streams where it needs the real ones.
import assert from 'node:assert/strict'

import {
  ATTR_INDEX, NEUTRAL_TACTICS, PRIORS, WM2, WM18, WM28, WM31, WM68, WM78, WM79, WM80, WM151, WM152, WM154, WM155, WM156,
  WM157, WM158, WM161, WM162, WM168, WM169, WM170, WM171, WM172, WM173, WM174, WM175, WM176, WM177, WM178, WM181, WM184, WM186, WM187, WM194, WM195, WM196, WM197, WM198, WM199, WM203,
  WM204, WM205, WM206, WM207, WM208, WM209,
  FIRST_CUP, applyMatchLoad, buildDerived, buildPackIndex, conditionFactor, createWorld, formationLineup, liveFactor, slotValue, stream,
  validateLineup, worldHash,
  type Clone, type CloneId, type ClubId, type Derived, type Lineup, type MatchClone, type Slot, type World,
} from '../../packages/engine/src/index.ts'
import * as C from '../../packages/engine/src/chain.ts'
import * as K from '../../packages/engine/src/constants.ts'
import { SLOT_INDEX, slotLine } from '../../packages/engine/src/positions.ts'
import type { Rng } from '../../packages/engine/src/rng.ts'
import { syntheticRuntimePack } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const CLUBS = synthetic.league.clubIds
const F442 = WM18.formations['4-4-2']
// Zones in the order of WM-151: (line − 1) × 3 + lane, lines DF … FW, lanes L, C, R.
const ZONE_SLOT = ['LDF', 'CDF', 'RDF', 'LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM', 'LFW', 'CFW', 'RFW'] as const
export const line = (z: number) => Math.floor(z / 3) + 1
export const lane = (z: number) => z % 3
export const GKZ = 15
export const sig = (x: number) => 1 / (1 + Math.exp(-x))
const logit = (p: number) => Math.log(p / (1 - p))
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
// WM-31, WM-158, WM-168 read an intangible's z on the clones' scale, the DNA statistics × the mean fidelity of WM-2
const F_MEAN = (WM2.min + WM2.mode + WM2.max) / 3
export const close = (a: number, b: number, what: string, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${what}: ${a} vs ${b}`)
export const EPS = 1e-9

export interface Built { w: World; d: Derived; lineups: Record<ClubId, Lineup>; means: C.ChainMeans; ctx: (o?: { index?: number; neutral?: boolean; big?: boolean }) => C.MatchContext }
// Every club in 4-4-2 without rotation, so slot i is the same in every row: GK, LDF, CDF, CDF, RDF, LMF, CMF, CMF, RMF, CFW, CFW.
export function build(seed: string): Built {
  const w = createWorld(synthetic, { seed, userClubId: CLUBS[0] })
  const d = buildDerived(w)
  const lineups: Record<ClubId, Lineup> = {}
  for (const k of CLUBS) lineups[k] = formationLineup(w, d, k, '4-4-2', { rotation: false })
  const means = C.chainMeans(d, CLUBS.map((k) => lineups[k]))
  const [h, a] = CLUBS
  const side = (k: ClubId) => ({ lineup: lineups[k], bench: C.pickBench(w, d, k, lineups[k], 0), tactics: NEUTRAL_TACTICS, ai: true })
  const ctx = (o: { index?: number; neutral?: boolean; big?: boolean } = {}): C.MatchContext => ({
    seed, season: w.season, fixture: { index: o.index ?? 12, matchday: 2, homeId: h, awayId: a }, competition: 0,
    neutral: o.neutral ?? false, big: o.big ?? false, home: side(h), away: side(a), means, derived: d, world: w,
  })
  return { w, d, lineups, means, ctx }
}

// WM-162: the AI's decision calls a change, and the next stoppage of play makes it.
const aiChange = (m: C.MatchState) => { C.aiSubs(m); C.makeCalled(m) }

// A scripted generator: the listed uniforms, then `rest`.
export function script(m: C.MatchState, xs: number[], rest = 0.999): void {
  const q = [...xs]
  m.rng = { next: () => (q.length ? q.shift()! : rest), normal: () => 0, int: (lo: number) => lo, triangular: (lo: number) => lo } as unknown as Rng
}
// A scripted stream of who (WM-210): the listed uniforms, then `rest`.
export function scriptWho(m: C.MatchState, xs: number[], rest = 0.999): void {
  const q = [...xs]
  m.wrng = { next: () => (q.length ? q.shift()! : rest), normal: () => 0, int: (lo: number) => lo, triangular: (lo: number) => lo } as unknown as Rng
}
export const OUT_CLASSES = ['CB', 'FB', 'MF', 'FW'] as const
// The indices of side S's outfield clones by class (WM-210), in OUT_CLASSES' order, index `skip` left out.
export const byClass = (S: C.SideState, skip = -1) => OUT_CLASSES.map((c) => S.xi.flatMap((a, i) => (a && i !== skip && a.slot !== 'GK' && C.classOf(a) === c ? [i] : [])))
// The draws of the clones in a contest in the zone of the ball: index 0 of each cover list when it has more than one.
export const coverDraws = (m: C.MatchState) => {
  const S = m.sides[m.ball], O = m.sides[1 - m.ball]
  return [...(S.cover[m.zone].length > 1 ? [0] : []), ...(O.cover[C.FACE[m.zone]].length > 1 ? [0] : [])]
}
export const ratings = (m: C.MatchState) => new Map(m.sides.flatMap((S) => S.apps.map((a) => [a, a.rating] as const)))
export const cur = (d: Derived, id: CloneId, attr: keyof typeof ATTR_INDEX) => d.clones.get(id)!.current[ATTR_INDEX[attr]]
const pot = (c: Clone, attr: keyof typeof ATTR_INDEX) => c.potential[ATTR_INDEX[attr]]
// WM-152's contest from the state's terms, written out, with WM-198's score term.
export function contestOf(m: C.MatchState, i: number, j: number): number {
  const s = m.ball, S = m.sides[s], O = m.sides[1 - s], z = m.zone, fz = C.FACE[z]
  const pair = S.on[i] - WM151.cover * S.steps[z] - O.off[j] + WM151.cover * O.steps[fz]
  const d = WM152.pair * pair + WM152.team * (S.to - O.tr) + S.lf[i] - O.lf[j] + (s === 0 ? m.edge : -m.edge)
    + WM198.score * clamp(O.goals - S.goals, -WM198.max, WM198.max)
    + (line(z) >= 4 ? K.WM232.size * (S.gain - O.gain) : 0)   // WM-232's matchup term in the AM and FW lines
  return sig(logit(WM152.keep[line(z) - 1]) + WM152.gradient * d)
}
// The index a weighted draw returns for each positive weight, with the uniform at the middle of its share; `raw` reads
// the weights as probabilities, as WM-174's rows are (they sum a little below 1, the rest falling to the last line).
export function eachPick(weights: number[], pick: (u: number) => number, what: string, raw = false): void {
  const total = raw ? 1 : weights.reduce((t, x) => t + x, 0)
  let before = 0
  weights.forEach((w, i) => {
    if (w <= 0) return
    assert.equal(pick((before + w / 2) / total), i, `${what}: index ${i}`)
    before += w
  })
}

export const rows: RowExecutors = {
  'MAT-023'() {
    assert.equal(C.FACE[C.zoneOf('RFW')], C.zoneOf('LDF'))
    for (let z = 0; z <= GKZ; z++) assert.equal(C.FACE[C.FACE[z]], z, `zone ${z}`)
    assert.equal(C.FACE[GKZ], GKZ)
    ZONE_SLOT.forEach((s, z) => assert.equal(C.zoneOf(s as Slot), z, s))
    assert.equal(C.zoneOf('GK'), GKZ)
  },

  'MAT-024'() {
    const dist = (z: number, s: Slot) => Math.abs(line(z) - line(C.zoneOf(s))) + Math.abs(lane(z) - lane(C.zoneOf(s)))
    const expectCover = (present: boolean[]) => {
      const { cover, steps } = C.coverOf(present, F442)
      for (let z = 0; z < GKZ; z++) {
        const ds = F442.map((s, i) => (present[i] && s !== 'GK' ? dist(z, s) : Infinity))
        const best = Math.min(...ds)
        assert.deepEqual(cover[z], ds.flatMap((x, i) => (x === best ? [i] : [])), `zone ${z}`)
        assert.equal(steps[z], best, `zone ${z} steps`)
      }
      assert.deepEqual(cover[GKZ], [0])
      return cover
    }
    expectCover(F442.map(() => true))
    const b = build('mat-024'), m = C.openMatch(b.ctx())
    m.ball = 0; m.zone = C.zoneOf('LAM')
    const S = m.sides[0], O = m.sides[1]
    assert.ok(S.steps[m.zone] > 0 && O.steps[C.FACE[m.zone]] > 0, 'both covers are at a distance')
    for (const i of S.cover[m.zone]) for (const j of O.cover[C.FACE[m.zone]]) close(C.contest(m, i, j), contestOf(m, i, j), `contest ${i}-${j}`)
    C.substitute(m, 0, 9, null, 'red')
    assert.equal(S.xi[9], null)
    assert.deepEqual(S.cover, expectCover(F442.map((_, i) => i !== 9)))
  },

  'MAT-025'() {
    const [l, pair, to, tr, lfI, lfJ] = [3, 0.2, 0.1, -0.05, -0.01, 0.02]
    const d = (edge: number) => WM152.pair * pair + WM152.team * (to - tr) + lfI - lfJ + edge
    for (const edge of [WM152.edge, -WM152.edge, 0]) close(C.contestP(l, pair, to, tr, lfI, lfJ, edge), sig(logit(WM152.keep[l - 1]) + WM152.gradient * d(edge)), `edge ${edge}`)
    assert.equal(WM152.edge, 0.0225)
    const b = build('mat-025')
    const home = C.openMatch(b.ctx()), neutral = C.openMatch(b.ctx({ neutral: true }))
    assert.equal(home.edge, WM152.edge)
    assert.equal(neutral.edge, 0)
    for (const ball of [0, 1] as const) {
      home.ball = ball; home.zone = C.zoneOf('CMF')
      close(C.contest(home, 6, 6), contestOf(home, 6, 6), `side ${ball}`)
    }
  },

  'MAT-026'() {
    const b = build('mat-026'), m = C.openMatch(b.ctx())
    m.ball = 0; m.zone = C.zoneOf('LDF')
    const S = m.sides[0], O = m.sides[1], i = S.cover[m.zone][0], j = O.cover[C.FACE[m.zone]][0]
    const k = S.xi.findIndex((_, x) => x !== i && x !== 0)
    const lg = () => logit(C.contest(m, i, j))
    const base = lg()
    S.lf[i] += 0.05; close(lg() - base, WM152.gradient * 0.05, 'own live factor'); S.lf[i] -= 0.05
    O.lf[j] += 0.05; close(lg() - base, -WM152.gradient * 0.05, 'facing live factor'); O.lf[j] -= 0.05
    S.lf[k] += 0.05; close(lg() - base, 0, 'a third clone'); S.lf[k] -= 0.05
  },

  'MAT-027'() {
    const b = build('mat-027'), m = C.openMatch(b.ctx())
    const expectLean = () => {
      for (let s = 0; s < 2; s++) {
        const S = m.sides[s], O = m.sides[1 - s], adv: number[] = []
        for (let z = 0; z < GKZ; z++) {
          const fz = C.FACE[z]
          const a = S.cover[z].reduce((t, i) => t + S.on[i] + S.lf[i], 0) / S.cover[z].length - WM151.cover * S.steps[z]
          const o = O.cover[fz].reduce((t, j) => t + O.off[j] + O.lf[j], 0) / O.cover[fz].length - WM151.cover * O.steps[fz]
          adv.push(a - o)
          close(S.E[z], Math.exp(WM154.lean * (a - o)), `side ${s} zone ${z} weight`, 1e-9 * S.E[z])
        }
        const front = adv.slice(GKZ - WM154.front).reduce((t, x) => t + x, 0) / WM154.front
        let sum = 0
        for (let z = GKZ - WM154.front; z < GKZ; z++) { close(S.beat[z], adv[z] - front, `side ${s} zone ${z} beat`); sum += S.beat[z] }
        close(sum, 0, `side ${s} beat sum`)
      }
    }
    expectLean()
    const fill = () => { for (const S of m.sides) S.E.fill(7) }
    fill(); m.minute = 15; C.startMinute(m)
    assert.ok(m.sides.every((S) => S.E.every((x) => x === 7)), 'no lean at minute 15')
    m.minute = 16; C.startMinute(m); expectLean()
    fill(); C.substitute(m, 0, 6, m.sides[0].bench[0], 'sub'); expectLean()
    // A move to the AM line picks the lane by laneMove × the lane weight.
    const S = m.sides[0], from = C.zoneOf('CMF'), lm = PRIORS.lineMove[3], am = PRIORS.laneMove[1]
    const u = lm[0] + lm[1] + lm[2] + lm[3] + lm[4] / 2, w = [0, 1, 2].map((k) => am[k] * S.E[9 + k])
    eachPick(w, (v) => { m.ball = 0; script(m, [u, v]); C.moveBall(m, S, from); return m.zone - 9 }, 'lane')
  },

  'MAT-028'() {
    for (let z = 0; z < GKZ; z++) {
      const base = line(z) === 3 ? WM177.p : line(z) <= 2 ? 0 : (WM155.chance as Record<string, number>)[ZONE_SLOT[z]]
      for (let behind = 0; behind <= 3; behind++) {
        close(C.chanceP(z, 1.1, 0.9, behind), base * 1.1 * 0.9 * (1 + WM156.trail * Math.min(WM156.maxBehind, behind)), `zone ${z} behind ${behind}`)
      }
      if (line(z) >= 4) close(C.goalP(z, 0.1, -0.02, 0.05, 0.03), sig((WM155.c as Record<string, number>)[ZONE_SLOT[z]] + 0.1 - 0.02 - 0.05 + WM155.beat * 0.03), `zone ${z} goal`)
    }
    for (let t = 1; t <= 90; t++) assert.equal(C.clockFactor(t, 0), WM156.clock[Math.floor((t - 1) / 15)], `minute ${t}`)
    assert.equal(C.clockFactor(45, 1), WM156.added[0])
    assert.equal(C.clockFactor(90, 3), WM156.added[1])
    for (let t = 91; t <= 120; t++) assert.equal(C.clockFactor(t, 0), 1, `minute ${t}`)
    const b = build('mat-028'), m = C.openMatch(b.ctx())
    close(m.tempo, Math.exp(WM156.tempo * stream(b.w.seed, 'match', b.w.season, 12, 0).normal()), 'tempo', 1e-12)
  },

  'MAT-029'() {
    const b = build('mat-029'), m = C.openMatch(b.ctx())
    assert.equal(m.ball, 0); assert.equal(m.zone, C.zoneOf('CMF'))
    for (const [t, side] of [[46, 1], [91, 0], [106, 1], [47, null]] as const) {
      m.minute = t; m.plus = 0; m.ball = 0; m.zone = 3
      if (side === 0) m.ball = 1
      C.startMinute(m)
      if (side === null) { assert.equal(m.zone, 3, 'minute 47 leaves the ball'); continue }
      assert.equal(m.ball, side, `kick-off ${t}`); assert.equal(m.zone, C.zoneOf(WM157.zone as Slot), `kick-off ${t}`)
    }
    const added = (s: number[], h: 0 | 1) => Math.max(0, Math.round(WM181.b[h] + WM181.sub * s[0] + WM181.card * s[1] + WM181.injury * s[2] + WM181.goal * s[3]))
    for (const [s, h] of [[[0, 0, 0, 0], 0], [[2, 1, 0, 1], 1], [[0, 0, 2, 0], 0], [[3, 2, 1, 2], 1], [[0, 3, 0, 1], 0]] as const) {
      assert.equal(C.addedTime(s, h), added([...s], h), `${s} half ${h}`)
    }
    assert.deepEqual(WM181.b, [0.10, 0.16])
    const full = C.openMatch(b.ctx())
    C.advanceMatch(full, 90)
    assert.equal(full.minute, 90); assert.equal(full.plus, full.added[1])
    assert.equal(full.elapsed, 90 + full.added[0] + full.added[1])
    C.advanceMatch(full, WM157.extraTo)
    assert.equal(full.minute, 120); assert.equal(full.plus, 0)
    assert.equal(full.elapsed, 120 + full.added[0] + full.added[1])
  },

  'MAT-030'() {
    const b = build('mat-030'), [h, a] = CLUBS
    const formed = b.w.clones[b.lineups[h].starters[3]]
    formed.form = 0.03
    for (const big of [false, true]) {
      const m = C.openMatch(b.ctx({ big }))
      const r = stream(b.w.seed, 'match', b.w.season, 12, 0)
      r.normal()
      for (const [s, k] of [[0, h], [1, a]] as const) {
        b.lineups[k].starters.forEach((id, i) => {
          const c = b.w.clones[id], app = m.sides[s].xi[i]!
          const sd = WM158.sd * clamp(1 - WM158.perZ * (pot(c, 'consistency') - F_MEAN * WM158.consistency.mean) / (F_MEAN * WM158.consistency.sd), WM158.min, WM158.max)
          const eps = sd * r.normal()
          close(app.eps, eps, `ε of ${id}`)
          const bigTerm = big ? WM158.big * (pot(c, 'bigGameTemperament') - F_MEAN * WM158.bigGame.mean) / (F_MEAN * WM158.bigGame.sd) : 0
          close(app.day, c.form + eps + bigTerm, `day of ${id}`)
        })
      }
    }
    close(C.nextForm(0.03, 0.05), 0.8 * (0.03 + 0.5 * 0.05), 'form')
    formed.form = 0
  },

  'MAT-031'() {
    const b = build('mat-031'), m = C.openMatch(b.ctx())
    const S = m.sides[0], app = S.xi[3]!, load = b.d.clones.get(app.id)!.load
    close(app.perMin, WM79.load * load / 90, 'per minute')
    close(app.drop, Math.min(WM78.maxDrop, WM78.drop * load), 'drop')
    for (const t of [0, 1, 30, 60, 90]) {
      m.minute = t
      close(C.liveCondition(m, app), Math.max(0, app.cond0 - WM79.load * load * t / 90), `condition at ${t}`)
      close(liveFactor(app, t, S.lead), Math.log(conditionFactor(app.cond0 - app.perMin * t) * (1 - app.drop * t / 90) * (1 + app.day + S.lead)), `live factor at ${t}`)
    }
    m.minute = 45; m.plus = 1; C.startMinute(m)
    close(S.lf[3], liveFactor(app, 45, S.lead), 'an added minute counts as 45')
    const copy = structuredClone(b.w.clones[app.id])
    applyMatchLoad(copy, load)
    close(copy.condition, Math.max(0, b.w.clones[app.id].condition - WM79.load * load), '90 minutes')
    const inId = S.bench[0], keep = b.w.clones[inId].condition
    b.w.clones[inId].condition = 80
    m.plus = 0; m.minute = 70
    C.substitute(m, 0, 6, inId, 'sub')
    const sub = S.xi[6]!
    assert.equal(sub.id, inId); assert.equal(sub.cond0, 80); assert.equal(sub.from, 70)
    m.minute = 80
    close(C.liveCondition(m, sub), 80 - sub.perMin * 10, 'substitute condition')
    b.w.clones[inId].condition = keep
  },

  'MAT-032'() {
    const b = build('mat-032'), m = C.openMatch(b.ctx()), S = m.sides[0], O = m.sides[1]
    const expect = (before: Map<MatchClone, number>, delta: (a: MatchClone, s: 0 | 1) => number, what: string) => {
      for (const [a, r] of before) close(a.rating, r + delta(a, a.side), `${what}: ${a.slot} of side ${a.side}`)
    }
    const shooter = S.xi[9]!, maker = S.xi[6]!, keeper = O.xi[0]!
    let before = ratings(m)
    script(m, [0.1, 0.5]); C.finish(m, 0, 9, 6, 13, 0.5, 0.28, 'open')
    assert.equal(m.goals.at(-1)!.cloneId, shooter.id)
    expect(before, (a, s) => s === 0
      ? WM68.teamGoal + (a === shooter ? WM68.shot + WM68.goal + WM68.onTarget : a === maker ? WM68.chance + WM68.assist : 0)
      : -WM68.teamGoal - (a.slot === 'GK' || a.slot.endsWith('DF') ? WM68.conceded : 0), 'goal')
    before = ratings(m)
    script(m, [0.6]); C.finish(m, 0, 9, 6, 13, 0.5, 0.28, 'open')
    expect(before, (a) => (a === shooter ? WM68.shot + WM68.onTarget : a === maker ? WM68.chance : a === keeper ? WM68.save : 0), 'save')
    const loser = O.xi[2]!
    m.lastLoss = loser; m.lossAge = 1
    before = ratings(m)
    script(m, [0.9, 0.99, 0.99]); C.finish(m, 0, 9, 6, 13, 0.5, 0.28, 'open')   // a miss off target below the woodwork's range (WM-186)
    expect(before, (a) => (a === shooter ? WM68.shot : a === maker ? WM68.chance : a === loser ? -WM68.error : 0), 'error')
    m.ball = 0; m.zone = C.zoneOf('LDF')
    const i = S.cover[m.zone][0], j = O.cover[C.FACE[m.zone]][0]
    before = ratings(m)
    script(m, [...coverDraws(m), 0, 0.99, 0.99, 0.999]); C.action(m)
    const gain = WM68.duel * (1 - WM152.keep[0])
    expect(before, (a) => (a === S.xi[i] ? gain : a === O.xi[j] ? -gain : 0), 'won duel')
    const off = O.xi[3]!
    before = ratings(m)
    script(m, [WM169.red * off.foulMult / 2]); C.card(m, 1, off)
    expect(before, (a) => (a === off ? -(WM68.sentOff + WM68.early * (90 - m.minute) / 90) : 0), 'sent off')   // at kick-off, the whole match a man down
    for (const [r, h] of [[6.24, 6.0], [6.25, 6.5], [7.74, 7.5], [7.76, 8.0], [2.1, WM68.min], [9.9, WM68.max]]) assert.equal(C.halfRating(r), h, `${r}`)
    assert.deepEqual([WM68.min, WM68.max], [3.0, 9.5])
  },

  'MAT-033'() {
    const [f, hold] = [1.2, 0.24]
    for (let l = 1; l <= 5; l++) {
      const keep = WM152.keep[l - 1], q = 1 - keep, k = l - 1
      const won = C.wonRates(l, f, null), lost = C.lostRates(l, f, null, true)
      const pf = WM168.a[k] * WM168.scale * f / keep, pt = pf + WM174.t1[k] * WM174.scale / keep
      ;[pf, pt, pt + WM175.k1[k] * WM175.kScale / keep].forEach((x, n) => close(won[n], x, `won line ${l} threshold ${n}`))
      close(C.wonRates(l, f, hold)[0], pf * hold, `booked line ${l}`)
      const lf = WM168.b[k] * WM168.scale * f / q, lo = lf + WM176.o[k] * WM176.scale / q, lt = lo + WM174.t2[k] * WM174.scale * WM174.centre[k] / q
      const lk = lt + WM175.k2[k] * WM175.kScale / q
      ;[lf, lo, lt, lk, lk + WM175.g[k] * WM175.gScale / q].forEach((x, n) => close(lost[n], x, `lost line ${l} threshold ${n}`))
      close(C.lostRates(l, f, hold, true)[0], lf * hold, `booked lost line ${l}`)
    }
    const b = build('mat-033')
    for (const rest of [0, 0.3, 0.999]) {
      const m = C.openMatch(b.ctx())
      m.ball = 0; m.zone = GKZ
      script(m, [], rest); C.action(m)
      assert.equal(m.counts.fouls, undefined, `no foul in the goalkeeper state (draws ${rest})`)
    }
  },

  'MAT-034'() {
    const b = build('mat-034'), f = 1.3
    const fresh = () => { const m = C.openMatch(b.ctx()), a = m.sides[1].xi[3]!; a.foulMult = f; return { m, a } }
    let { m, a } = fresh()
    script(m, [WM169.red * f - EPS]); C.card(m, 1, a)
    assert.ok(a.off); assert.equal(m.cards.at(-1)!.kind, 'red'); assert.ok(m.out.some((o) => o.app === a && o.kind === 'red'))
    ;({ m, a } = fresh())
    script(m, [(WM169.red + WM169.yellow) * f + EPS]); C.card(m, 1, a)
    assert.equal(m.cards.length, 0, 'no card above the yellow threshold')
    script(m, [(WM169.red + WM169.yellow) * f - EPS]); C.card(m, 1, a)
    assert.equal(a.yc, 1); assert.ok(!a.off); assert.equal(m.cards.at(-1)!.kind, 'yellow')
    script(m, [(WM169.red + WM169.booked) * f + EPS]); C.card(m, 1, a)
    assert.equal(m.cards.length, 1, 'no second card above the booked threshold')
    script(m, [(WM169.red + WM169.booked) * f - EPS]); C.card(m, 1, a)
    assert.ok(a.off); assert.equal(m.cards.at(-1)!.kind, 'second-yellow')
    const O = m.sides[1], bench = O.bench.length
    C.leaveNow(m)
    assert.equal(O.xi[3], null); assert.equal(O.subs, 0); assert.equal(O.bench.length, bench)
    assert.deepEqual([WM169.yellow, WM169.booked, WM169.red], [0.153, 0.067, 0.0034])
  },

  'MAT-035'() {
    const b = build('mat-035')
    const foulAt = (z: number, draws: number[]) => {
      const m = C.openMatch(b.ctx()), S = m.sides[0], O = m.sides[1]
      script(m, draws); C.foul(m, 1, O.xi[5]!, S.xi[9]!, z)
      return m
    }
    const pens = [[C.zoneOf('CFW'), WM171.cfw * WM171.scale], [C.zoneOf('LFW'), WM171.wide * WM171.scale]] as const
    for (const [z, p] of pens) {
      let m = foulAt(z, [0.99, p - EPS, 0.99])
      assert.equal(m.pend, 2, `penalty in zone ${z}`); assert.equal(m.ball, 0); assert.equal(m.zone, z)
      m = foulAt(z, [0.99, p + EPS, 0.99])
      assert.equal(m.pend, 1, `free kick in zone ${z}`); assert.equal(m.counts.freeKicks, 1)
    }
    assert.equal(foulAt(C.zoneOf('CAM'), [0.99, 0.0, 0.99]).pend, 1, 'an AM free kick, with no penalty draw')
    assert.equal(foulAt(C.zoneOf('CMF'), [0.99, 0.0, 0.99]).pend, 0, 'a deeper free kick is an ordinary action')
    for (const [z, rates] of [[C.zoneOf('CFW'), WM170.fw], [C.zoneOf('CAM'), WM170.am]] as const) {
      const play = (u: number) => { const m = C.openMatch(b.ctx()); m.ball = 0; m.zone = z; script(m, [u]); return { m, done: C.setPiece(m, 1) } }
      assert.equal(play(rates.shot - EPS).m.counts.freeKickShots, 1, `zone ${z} shot`)
      assert.equal(play(rates.shot + rates.cross - EPS).m.counts.freeKickCrosses, 1, `zone ${z} cross`)
      assert.equal(play(rates.shot + rates.cross + EPS).done, false, `zone ${z} pass`)
    }
    const m = C.openMatch(b.ctx()), S = m.sides[0], O = m.sides[1], gk = b.d.clones.get(S.xi[0]!.id)!.current
    // WM-173: a class at Wyscout's shares over the classes on the pitch, then in it the clone highest on the kind's attribute
    const by = byClass(S)
    for (const kind of ['penalty', 'freeKickShot', 'freeKickCross', 'corner'] as const) {
      const attr = WM173.attr[kind] as keyof typeof ATTR_INDEX
      const keep = gk[ATTR_INDEX[attr]]
      gk[ATTR_INDEX[attr]] = 255
      eachPick(OUT_CLASSES.map((c, k) => (by[k].length ? WM173.share[kind][c] : 0)), (u) => {
        scriptWho(m, [u])
        const t = C.taker(m, S, kind), k = OUT_CLASSES.indexOf(C.classOf(S.xi[t]!) as (typeof OUT_CLASSES)[number])
        let best = -1
        for (const i of by[k]) {
          const v = cur(b.d, S.xi[i]!.id, attr), bv = best < 0 ? -1 : cur(b.d, S.xi[best]!.id, attr)
          if (v > bv || (v === bv && S.xi[i]!.id < S.xi[best]!.id)) best = i
        }
        assert.equal(t, best, `${kind} taker: the best of the class on ${attr}`)
        return k
      }, `${kind} taker's class`)
      gk[ATTR_INDEX[attr]] = keep
    }
    const t = C.taker(m, S, 'penalty'), kp = O.xi[0]!
    const p = sig(WM171.c + Math.log(cur(b.d, S.xi[t]!.id, 'composure') / b.means.composure) + S.lf[t]
      - (Math.log(cur(b.d, kp.id, 'penaltySaving') / b.means.penaltySaving) + O.lf[0]))
    m.ball = 0; m.zone = C.zoneOf('CFW')
    script(m, [p - 1e-7], 0.0); C.setPiece(m, 2)
    assert.equal(m.goals.length, 1); assert.equal(m.goals[0].cloneId, S.xi[t]!.id); assert.equal(m.counts.penalties, 1)
    m.ball = 0; m.zone = C.zoneOf('CFW')
    script(m, [p + 1e-7]); C.setPiece(m, 2)
    assert.equal(m.goals.length, 1, 'a penalty above the probability misses')
  },

  'MAT-036'() {
    const b = build('mat-036'), z = C.zoneOf('LFW')
    for (const kind of [0, 1] as const) {
      const fresh = (draws: number[]) => {
        const m = C.openMatch(b.ctx()), S = m.sides[0]
        m.ball = 0; m.zone = z
        const t = C.taker(m, S, 'corner')
        const pc = sig(logit(WM172.chance[kind]) + Math.log(cur(b.d, S.xi[t]!.id, 'crossing') / b.means.crossing))
        script(m, draws.map((x) => (x === -1 ? pc - EPS : x === -2 ? pc + EPS : x)))
        C.deliver(m, kind, t, z)
        return m
      }
      let m = fresh([-1, WM172.header[kind] - EPS, 0.5])
      assert.equal(m.counts.headers, 1, `kind ${kind} header`); assert.equal(m.sides[0].shots, 1)
      assert.equal(m.counts[kind ? 'crossShots' : 'cornerShots'], 1)
      m = fresh([-1, WM172.header[kind] + EPS, 0.5])
      assert.equal(m.counts.headers, undefined, `kind ${kind} foot`); assert.equal(m.sides[0].shots, 1)
      m = fresh([-2, WM172.keep[kind] - EPS])
      assert.equal(m.sides[0].shots, 0); assert.equal(m.ball, 0, `kind ${kind} kept`)
      m = fresh([-2, WM172.keep[kind] + EPS, 0])
      assert.equal(m.ball, 1, `kind ${kind} cleared`)
    }
    const m = C.openMatch(b.ctx()), S = m.sides[0], t = C.taker(m, S, 'corner')
    const w = S.xi.map((a, i) => (!a || i === t || a.slot === 'GK' ? 0 : ((WM172.role as Record<string, number>)[C.classOf(a)] ?? 0) * (cur(b.d, a.id, 'heading') / 255) ** 2))
    eachPick(w, (u) => { script(m, [u]); return C.pickBy(m, S, WM172.role, 'heading', t, -1, WM172.scale) }, 'header')
  },

  'MAT-037'() {
    const b = build('mat-037')
    for (let l = 1; l <= 5; l++) {
      const k = l - 1, keep = WM152.keep[k], q = 1 - keep
      const won = C.wonRates(l, 1, null), lost = C.lostRates(l, 1, null, true)
      close(won[1] - won[0], WM174.t1[k] * 0.79 / keep, `throw-in won ${l}`)
      close(won[2] - won[1], WM175.k1[k] * 1.74 / keep, `corner won ${l}`)
      close(lost[1] - lost[0], WM176.o[k] * 1.78 / q, `offside ${l}`)
      for (const centre of [true, false]) {
        const r = C.lostRates(l, 1, null, centre)
        close(r[2] - r[1], WM174.t2[k] * 0.79 * (centre ? WM174.centre : WM174.wide)[k] / q, `throw-in lost ${l} ${centre ? 'centre' : 'wide'}`)
      }
      close(lost[3] - lost[2], WM175.k2[k] * 1.74 / q, `corner lost ${l}`)
      close(lost[4] - lost[3], WM175.g[k] * 1.52 / q, `goal kick ${l}`)
    }
    const m = C.openMatch(b.ctx())
    for (const own of [true, false]) for (const z of [C.zoneOf('LDF'), C.zoneOf('RMF'), C.zoneOf('LFW')]) {
      const row = (own ? PRIORS.throwIn.own : PRIORS.throwIn.other)[line(z) - 1], ln = own ? lane(z) : lane(C.FACE[z])
      eachPick([...row], (u) => { script(m, [u]); C.throwIn(m, 0, z, own); assert.equal(m.ball, 0); assert.equal(lane(m.zone), ln); return line(m.zone) - 1 }, `throw-in from ${z}`, true)
    }
    for (const [v, ln] of [[0.25, 0], [0.75, 2]]) {
      script(m, [0, v]); C.throwIn(m, 1, C.zoneOf('CMF'), true); assert.equal(lane(m.zone), ln, 'throw-in from the centre')
      script(m, [v]); C.corner(m, 0, 1); assert.equal(m.zone, 12 + ln, 'corner from the centre')
    }
    C.corner(m, 0, 0); assert.equal(m.zone, C.zoneOf('LFW')); C.corner(m, 1, 2); assert.equal(m.zone, C.zoneOf('RFW'))
    assert.equal(m.pend, 3); assert.equal(m.ball, 1)
    const from = C.zoneOf('LAM')
    eachPick([...WM176.line], (u) => { script(m, [u]); C.offside(m, 0, from); assert.equal(m.ball, 1); assert.equal(lane(m.zone), lane(C.FACE[from])); return line(m.zone) - 1 }, 'offside')
    const g = C.openMatch(b.ctx())
    g.ball = 0; g.zone = C.zoneOf('CFW')
    const i = g.sides[0].cover[g.zone][0], j = g.sides[1].cover[C.FACE[g.zone]][0], a = g.sides[0].xi[i]!
    const [, f] = C.throwFactors(g, i, j), r = C.lostRates(5, a.foulMult, null, lane(g.zone) === 1, f)
    script(g, [...coverDraws(g), 0.9999, 0.99, 0.99, (r[3] + r[4]) / 2]); C.action(g)
    assert.equal(g.counts.goalKicks, 1); assert.equal(g.ball, 1); assert.equal(g.zone, GKZ)
  },

  'MAT-038'() {
    const b = build('mat-038')
    for (let z = 0; z < GKZ; z++) if (line(z) <= 2) assert.equal(C.chanceP(z, 1, 1, 0), 0, `zone ${z}`)
    let m = C.openMatch(b.ctx())
    m.ball = 0; m.zone = C.zoneOf('CMF')
    script(m, [...coverDraws(m), 0, 0.99, 0.99, 0.9999, 0, 0.5]); C.action(m)
    assert.equal(m.counts.longShots, 1); assert.equal(m.sides[0].shots, 1)
    const S = m.sides[0]
    const w = S.xi.map((a) => (!a || a.slot === 'GK' ? 0
      : ((WM177.role as Record<string, number>)[C.classOf(a)] ?? 0) * (cur(b.d, a.id, 'longShots') / 255) ** 2 * (lane(C.zoneOf(a.slot)) === 1 ? WM177.lane : 1)))
    eachPick(w, (u) => { script(m, [u]); return C.pickBy(m, S, WM177.role, 'longShots', -1, 1, WM177.scale) }, 'long shot')
    for (const [h, headers] of [[WM184.header - EPS, 1], [WM184.header + EPS, undefined]] as const) {
      m = C.openMatch(b.ctx())
      m.ball = 0; m.zone = C.zoneOf('LFW')
      script(m, [...coverDraws(m), 0, 0.99, 0.99, 0.9999, 0, h, 0.5]); C.action(m)
      assert.equal(m.counts.headersOpen, headers, `header draw ${h}`); assert.equal(m.sides[0].shots, 1)
    }
    const crosser = m.sides[0].cover[C.zoneOf('LFW')][0]
    for (let u = 0; u < 1; u += 0.01) { script(m, [u]); assert.notEqual(C.pickShooter(m, m.sides[0], C.zoneOf('LFW'), crosser), crosser) }
  },

  'MAT-039'() {
    const b = build('mat-039'), m = C.openMatch(b.ctx())
    const z = (x: number, mean: number, sd: number) => (x - F_MEAN * mean) / (F_MEAN * sd)
    const resist = (c: Clone) => clamp(1 - WM31.perZ * z((2 * pot(c, 'injuryResistance') + pot(c, 'robustness')) / 3, WM31.sMean, WM31.sSd), WM31.min, WM31.max)
    const flex = (c: Clone) => clamp(1 - WM178.flex.perZ * z(pot(c, 'flexibility'), WM178.flex.mean, WM178.flex.sd), WM178.flex.min, WM178.flex.max)
    let flexMoved = 0
    for (const S of m.sides) for (const a of S.apps) {
      const c = b.w.clones[a.id], age = b.w.season - c.birthSeason
      close(a.nc, WM178.noContact * WM178.base / WM178.minutes * (1 + WM31.perYear * Math.max(0, age - WM31.ageFrom)) * flex(c), `nc of ${a.id}`)
      close(a.cm, resist(c), `cm of ${a.id}`)
      if (flex(c) !== 1) flexMoved++
    }
    assert.ok(flexMoved > 0, 'flexibility moves some clone')
    const c0 = b.w.clones[m.sides[0].xi[3]!.id], keep = Uint8Array.from(c0.potential)
    for (const attr of ['injuryResistance', 'robustness'] as const) {
      c0.potential[ATTR_INDEX[attr]] = keep[ATTR_INDEX[attr]] > 128 ? 20 : 250
      const m2 = C.openMatch(b.ctx())
      assert.equal(m2.sides[0].xi[3]!.nc, m.sides[0].xi[3]!.nc, `${attr} does not move non-contact injuries`)
      assert.notEqual(m2.sides[0].xi[3]!.cm, m.sides[0].xi[3]!.cm, `${attr} moves contact injuries`)
      c0.potential.set(keep)
    }
    c0.potential[ATTR_INDEX.flexibility] = keep[ATTR_INDEX.flexibility] > 128 ? 20 : 250
    const m3 = C.openMatch(b.ctx())
    assert.notEqual(m3.sides[0].xi[3]!.nc, m.sides[0].xi[3]!.nc, 'flexibility moves non-contact injuries')
    assert.equal(m3.sides[0].xi[3]!.cm, m.sides[0].xi[3]!.cm, 'flexibility does not move contact injuries')
    c0.potential.set(keep)
    let count = 0, mean = 0, variance = 0, draws = 0
    for (let n = 0; draws < 100000; n++) {
      m.minute = (n % 90) + 1; m.out = []; m.rng = stream(b.w.seed, 'mat-039', n)
      for (const S of m.sides) for (const a of S.xi) {
        if (!a) continue
        const p = a.nc * (1 + WM80.injury * (1 - C.liveCondition(m, a) / 100))
        mean += p; variance += p * (1 - p); draws++
      }
      C.noContact(m)
      count += m.out.length
    }
    assert.ok(Math.abs(count - mean) <= 3.5 * Math.sqrt(variance), `non-contact ${count} vs ${mean.toFixed(1)}`)
    for (const [x, hurt] of [[-EPS, true], [EPS, false]] as const) {
      const g = C.openMatch(b.ctx())
      g.ball = 0; g.zone = C.zoneOf('LDF')
      const a = g.sides[0].xi[g.sides[0].cover[g.zone][0]]!
      script(g, [...coverDraws(g), 0, WM178.q * a.cm + x, 0.99, 0.999]); C.action(g)
      assert.equal(g.out.some((o) => o.app === a && o.kind === 'injury'), hurt, `contest injury ${x}`)
      const f = C.openMatch(b.ctx()), fouled = f.sides[0].xi[9]!
      script(f, [WM178.r * fouled.cm + x, 0.99]); C.foul(f, 1, f.sides[1].xi[5]!, fouled, C.zoneOf('CMF'))
      assert.equal(f.out.some((o) => o.app === fouled), hurt, `foul injury ${x}`)
    }
    const g = C.openMatch(b.ctx()), a = g.sides[0].xi[4]!
    C.hurtLater(g, 0, a, 'injContact'); C.hurtLater(g, 0, a, 'injNoContact')
    assert.equal(g.out.length, 1)
    C.leaveNow(g)
    assert.deepEqual(g.injured.map((x) => x.cloneId), [a.id]); assert.notEqual(g.sides[0].xi[4], a)
  },

  'MAT-040'() {
    const b = build('mat-040'), h = CLUBS[0], lineup = b.lineups[h], w = b.w, d = b.d
    const pool = Object.values(w.clones).filter((c) => c.clubId === h && w.season - c.birthSeason >= 16 && !lineup.starters.includes(c.id)).sort((x, y) => x.id - y.id)
    const injured = pool[0], suspended = pool[1]
    injured.injuredFor = 3
    suspended.cards[0] = { yellows: 0, bans: 1 }
    const bench = C.pickBench(w, d, h, lineup, 0)
    const ok = pool.filter((c) => c !== injured && c !== suspended)
    const slots = F442.filter((s) => s !== 'GK'), cf = (c: Clone) => conditionFactor(c.condition)
    const value = (c: Clone) => Math.max(...slots.map((s) => slotValue(d, c.id, s))) * cf(c)
    const expected: CloneId[] = []
    const take = (okFor: (c: Clone) => boolean, v: (c: Clone) => number) => {
      let best: Clone | null = null
      for (const c of ok) if (!expected.includes(c.id) && okFor(c) && (!best || v(c) > v(best))) best = c
      if (best) expected.push(best.id)
      return best !== null
    }
    take((c) => c.role === 'P', (c) => slotValue(d, c.id, 'GK') * cf(c))
    for (const r of ['D', 'M', 'F']) take((c) => c.role === r, value)
    while (expected.length < 7 && take(() => true, value));
    // the club takes them in this order; the bench the manager picks for the user lists them by position, the goalkeeper first
    assert.deepEqual(C.benchOf(w, d, h, { formation: lineup.formation, starters: lineup.starters }, 0), expected)
    const at = (id: CloneId) => 100 * 'PDMF'.indexOf(w.clones[id].role) + SLOT_INDEX[w.clones[id].mainPosition]
    assert.deepEqual(bench, [...expected].sort((x, y) => at(x) - at(y)))
    assert.ok(!bench.includes(injured.id) && !bench.includes(suspended.id))
    const cup = C.pickBench(w, d, h, lineup, FIRST_CUP)
    delete suspended.cards[0]
    assert.deepEqual(cup, C.pickBench(w, d, h, lineup, 0), 'a league ban leaves the cup bench alone')
    suspended.cards[0] = { yellows: 0, bans: 1 }
    const starters = [...lineup.starters]
    starters[5] = suspended.id
    assert.ok(validateLineup(w, h, { ...lineup, starters }).some((p) => p.code === 'suspended' && 'cloneId' in p && p.cloneId === suspended.id && p.slotIndex === 5))
    injured.injuredFor = 0
    delete suspended.cards[0]
  },

  'MAT-041'() {
    const b = build('mat-041'), d = b.d
    // WM-162: a slot of the DF line takes only the bench's defenders, or with none its midfielders
    const roleOf = (id: CloneId) => b.w.clones[id].role
    const eligible = (S: C.SideState, slot: Slot) => {
      if (slotLine(slot) !== 1) return S.bench
      const ds = S.bench.filter((id) => roleOf(id) === 'D')
      return ds.length ? ds : S.bench.filter((id) => roleOf(id) === 'M')
    }
    const best = (S: C.SideState, slot: Slot) => [...eligible(S, slot)].sort((x, y) => x - y)
      .reduce((acc: CloneId | null, id) => (acc === null || slotValue(d, id, slot) * conditionFactor(b.w.clones[id].condition) > slotValue(d, acc, slot) * conditionFactor(b.w.clones[acc].condition) ? id : acc), null)
    let m = C.openMatch(b.ctx())
    let S = m.sides[0]
    const hurt = S.xi[3]!, inId = best(S, hurt.slot)
    C.hurtLater(m, 0, hurt, 'injContact'); C.leaveNow(m)
    assert.equal(S.xi[3]!.id, inId); assert.equal(S.subs, 1)
    assert.deepEqual(m.subs[0], { side: 0, outId: hurt.id, inId, minute: 0, plus: 0 })
    m = C.openMatch(b.ctx()); S = m.sides[0]
    const poor = S.xi[6]!
    poor.rating = 3.0
    m.minute = 64; C.startMinute(m); C.playMinute(m)
    assert.ok(!m.subs.some((x) => x.outId === poor.id && !m.injured.some((x) => x.cloneId === poor.id)), 'no AI substitution at minute 64')
    assert.equal(S.called.length, 0, 'and no change called at minute 64')
    // WM-162: the change is called at 65 and made at the first stoppage of play after it, on this seed within minute 65
    m.minute = 65; C.startMinute(m); C.playMinute(m)
    assert.ok(m.subs.some((x) => x.outId === poor.id && x.minute === 65) || m.injured.some((x) => x.cloneId === poor.id), 'the poor starter makes way at minute 65')
    m = C.openMatch(b.ctx()); S = m.sides[0]
    for (const a of S.xi) { a!.rating = 7.0; a!.cond0 = 100; a!.perMin = 0 }
    m.minute = 65
    aiChange(m)
    assert.equal(m.subs.filter((x) => x.side === 0).length, 0, 'nobody at 7.0 and fresh is replaced')
    // a defender (slot 2, a CDF) counts 1.5 higher: at 5.5 he counts 7.0, above the line of 6.5, so the CMF at 6.4 makes way
    S.xi[2]!.rating = 5.5; S.xi[6]!.rating = 6.4
    const cmf = S.xi[6]!.id
    aiChange(m)
    assert.deepEqual(m.subs.filter((x) => x.side === 0).map((x) => x.outId), [cmf], 'a defender at 5.5 counts 7.0')
    m = C.openMatch(b.ctx()); S = m.sides[0]
    for (const a of S.xi) { a!.rating = 7.0; a!.cond0 = 100; a!.perMin = 0 }
    m.minute = 65
    assert.equal(S.xi[2]!.role, 'D'); assert.equal(C.subRating(S.xi[2]!), 7.0 + WM162.defender)
    S.xi[6]!.rating = 6.7; S.xi[7]!.rating = 5.0
    const out = S.xi[7]!, slotV = slotValue(d, out.id, out.slot)
    const kept = S.bench.map((id) => { const e = d.clones.get(id)!; const v = e.slotValues[SLOT_INDEX[out.slot]]; e.slotValues[SLOT_INDEX[out.slot]] = 0.54 * slotV; return v })
    aiChange(m)
    assert.equal(m.subs.filter((x) => x.side === 0).length, 0, 'no reserve at 55% of the slot value')
    S.bench.forEach((id, n) => { d.clones.get(id)!.slotValues[SLOT_INDEX[out.slot]] = kept[n] })
    assert.ok(S.bench.some((id) => slotValue(d, id, out.slot) * 100 >= WM162.minValuePct * slotV), 'the bench has a reserve at 55%')
    m.subs = []
    aiChange(m)
    assert.deepEqual(m.subs.filter((x) => x.side === 0).map((x) => x.outId), [out.id], 'one a side, the lowest rating')
    S.subs = WM161.max
    const last = S.xi[2]!
    C.hurtLater(m, 0, last, 'injContact'); C.leaveNow(m)
    assert.equal(S.xi[2], null); assert.ok(S.cover.every((c) => !c.includes(2)), 'the side plays short')
    assert.deepEqual([WM162.from, WM162.every, WM162.rating, WM162.condition, WM162.minValuePct, WM162.defender], [65, 5, 6.5, 85, 55, 1.5])
  },

  'MAT-042'() {
    const b = build('mat-042'), m = C.openMatch(b.ctx()), S = m.sides[0], z = C.zoneOf('LFW')
    S.xi.forEach((a, i) => {
      const c = b.d.clones.get(a!.id)!.current
      let q = 0
      for (const [k, w] of Object.entries(WM28.skill)) q += w * c[ATTR_INDEX[k as keyof typeof ATTR_INDEX]]
      q = q / WM28.divisor / WM28.scale
      close(S.sw[i], WM28.slotWeights[a!.slot] * q, `scorer weight ${i}`)
    })
    const w = S.xi.map((a, i) => (i === 0 ? 0 : S.sw[i] * (lane(C.zoneOf(a!.slot)) === lane(z) ? WM28.lane : 1)))
    eachPick(w, (u) => { script(m, [u]); return C.pickShooter(m, S, z) }, 'shooter')
    for (let u = 0; u < 1; u += 0.01) { script(m, [u]); assert.notEqual(C.pickShooter(m, S, z), 0) }
    for (const how of ['penalty', 'free-kick']) {
      const g = C.openMatch(b.ctx()), t = C.taker(g, g.sides[0], how === 'penalty' ? 'penalty' : 'freeKickShot')
      script(g, [0.1], 0.0); C.finish(g, 0, t, -1, C.zoneOf('CFW'), 0.5, 0, how)
      assert.equal(g.goals[0].cloneId, g.sides[0].xi[t]!.id, `${how} scores for the taker`)
    }
    for (const [x, own] of [[-EPS, true], [EPS, false]] as const) {
      const g = C.openMatch(b.ctx())
      script(g, [0.1, WM28.ownGoalPct / 100 + x]); C.finish(g, 0, 9, 6, C.zoneOf('CFW'), 0.5, 0.28, 'open')
      assert.equal(g.goals[0].cloneId, own ? null : g.sides[0].xi[9]!.id, `own goal draw ${x}`)
    }
    assert.equal(WM28.ownGoalPct, 3)
    assert.deepEqual([WM28.power, WM28.lane], [1, 1])
  },

  'MAT-043'() {
    const b = build('mat-043'), h0 = worldHash(b.w)
    const summary = (m: C.MatchState) => JSON.stringify({
      goals: m.goals, cards: m.cards, subs: m.subs, injured: m.injured, counts: m.counts, added: m.added, at: [m.minute, m.plus, m.elapsed],
      apps: m.sides.map((S) => S.apps.map((a) => [a.id, a.rating, a.to])), shots: m.sides.map((S) => [S.shots, S.onTarget, S.held]),
    })
    const run = (f: (m: C.MatchState) => void, index = 12) => { const m = C.openMatch(b.ctx({ index })); f(m); return summary(m) }
    const straight = run((m) => C.advanceMatch(m, 90))
    assert.equal(run((m) => C.advanceMatch(m, 90)), straight, 'the same context gives the same result')
    assert.equal(worldHash(b.w), h0, 'playing writes nothing')
    assert.equal(run((m) => { C.advanceMatch(m, 30); C.advanceMatch(m, 90) }), straight, '30 then 90')
    assert.equal(run((m) => { C.advanceMatch(m, 30); m.rng = stream('other'); C.advanceMatch(m, 90) }), straight, 'a minute draws from its own stream')
    assert.equal(run((m) => { C.advanceMatch(m, 45, 1); m.rng = stream('other'); C.advanceMatch(m, 90) }), straight, 'an added minute draws from its own stream')
    assert.notEqual(run((m) => C.advanceMatch(m, 90), 13), straight, 'another fixture gives another match')
  },

  'MAT-044'() {
    const b = build('mat-044')
    // [goal probability, share of the misses on target, how, the clone who made it]: an open shot, a long shot, a header, a penalty
    const shots: [number, number, string, number][] = [[0.2, WM155.onTarget, 'open', 6], [0.05, WM177.onTarget, 'long', 6], [0.15, WM155.onTarget, 'header', 6], [0.75, 0, 'penalty', -1]]
    for (const [p, onT, how, mk] of shots) {
      const edge = 1 - (1 - p) * (1 - onT) * WM186.share
      close((1 - edge) / ((1 - p) * (1 - onT)), WM186.share, `${how}: the woodwork's share of the off-target range`)
      for (const [u, wood] of [[edge - 1e-9, false], [edge + 1e-9, true]] as const) for (const after of ['corner', 'goal-kick', 'keeper'] as const) {
        const m = C.openMatch(b.ctx()), S = m.sides[0], O = m.sides[1], shooter = S.xi[9]!, maker = mk >= 0 ? S.xi[mk]! : null
        // A miss off target takes WM-175's draws; a woodwork takes WM-197's one draw instead (MAT-060): a corner, a goal kick, the keeper's gather.
        const draws = !wood ? (after === 'corner' ? [u, 0, 0.25] : [u, 0.5, after === 'goal-kick' ? 0 : 0.9999])
          : after === 'corner' ? [u, C.REBOUND[10] + EPS, 0.25] : [u, after === 'goal-kick' ? C.REBOUND[9] + EPS : C.REBOUND[3] - EPS]
        const q = [...draws]
        let used = 0
        m.rng = { next: () => { used++; return q.length ? q.shift()! : 0.999 }, normal: () => 0, int: (lo: number) => lo, triangular: (lo: number) => lo } as unknown as Rng
        const before = ratings(m), tag = `${how}, u ${wood ? 'in' : 'just below'} the woodwork's range, then ${after}`
        C.finish(m, 0, 9, mk, C.zoneOf('CFW'), p, onT, how)
        assert.equal(used, draws.length, `${tag}: the woodwork's test takes no draw of its own`)
        assert.deepEqual([S.shots, S.onTarget, S.goals, S.woodwork, O.woodwork, m.counts.woodwork], [1, 0, 0, wood ? 1 : 0, 0, wood ? 1 : undefined], tag)
        if (after === 'corner') assert.deepEqual([m.counts.corners, m.ball, m.zone, m.pend], [1, 0, C.zoneOf('LFW'), 3], `${tag}: a corner`)
        else assert.deepEqual([m.counts.goalKicks, m.ball, m.zone], [after === 'goal-kick' ? 1 : undefined, 1, GKZ], `${tag}: the goalkeeper state`)
        for (const [a, r] of before) close(a.rating, r + (a === shooter ? WM68.shot : a === maker ? WM68.chance : 0), `${tag}: rating of ${a.slot} of side ${a.side}`)
      }
    }
  },

  'MAT-045'() {
    const b = build('mat-045'), mean = CLUBS.reduce((t, k) => t + cur(b.d, b.lineups[k].starters[0], 'distribution'), 0) / CLUBS.length
    close(b.means.distribution, mean, 'the mean over the GK slots of the lineups that play')
    const kickOf = (keeper: boolean) => { const m = C.openMatch(b.ctx()); m.ball = 0; m.zone = GKZ; m.pend = 4; if (!keeper) m.sides[0].xi[0] = null; return m }
    const m0 = kickOf(true), x0 = Math.log(cur(b.d, m0.sides[0].xi[0]!.id, 'distribution') / mean)
    close(C.distributionTerm(m0, m0.sides[0]), x0, 'the keeper\'s term')
    assert.equal(C.distributionTerm(kickOf(false), kickOf(false).sides[0]), 0, 'nobody in goal')
    for (const x of [x0, 0.3, -0.4, 0]) {
      close(C.longKickP(x), sig(WM187.cLong + WM187.bLong * x), `long at x ${x}`)
      for (let nl = 1; nl <= 5; nl++) {
        const w = WM187.won[nl - 1]
        close(C.kickWonP(nl, x), nl >= 3 ? sig(logit(w) + WM187.cWon + WM187.bWon * x) : w, `received on line ${nl} at x ${x}`)
      }
    }
    // The draws in order: long or short, the line, the lane, received or not.
    for (const keeper of [true, false]) for (const long of [true, false]) {
      const x = keeper ? x0 : 0, pl = C.longKickP(x), row = long ? WM187.long : WM187.short, base = long ? 3 : 1, u0 = long ? pl - EPS : pl + EPS
      eachPick([...row], (u) => { const m = kickOf(keeper); script(m, [u0, u, 0.5, 0]); C.action(m); return line(m.zone) - base }, `${long ? 'long' : 'short'} line${keeper ? '' : ', nobody in goal'}`)
      row.forEach((share, i) => {
        const nl = base + i, before = row.slice(0, i).reduce((t, v) => t + v, 0), u = before + share / 2, pw = C.kickWonP(nl, x)
        const S = kickOf(keeper).sides[0], w = [0, 1, 2].map((k) => PRIORS.laneMove[1][k] * S.E[(nl - 1) * 3 + k])
        eachPick(w, (v) => { const m = kickOf(keeper); script(m, [u0, u, v, 0]); C.action(m); return lane(m.zone) }, `lane of line ${nl}`)
        const at = kickOf(keeper)
        script(at, [u0, u, 0.5, 0]); C.action(at)
        const landing = at.zone
        assert.equal(line(landing), nl, `line ${nl}: the landing`)
        for (const [d, kept] of [[pw - EPS, true], [pw + EPS, false]] as const) {
          const m = kickOf(keeper), tag = `line ${nl}, ${kept ? 'received' : 'lost'}${keeper ? '' : ', nobody in goal'}`
          script(m, [u0, u, 0.5, d]); C.action(m)
          assert.deepEqual([m.ball, m.zone, m.pend], kept ? [0, landing, 0] : [1, C.FACE[landing], 0], tag)
          const kind = long ? 'goalKicksLong' : 'goalKicksShort'
          assert.deepEqual([m.counts[kind], m.counts[`${kind}Won`]], [1, kept ? 1 : undefined], `${tag}: counts`)
        }
      })
    }
    // A goal kick from a lost contest and after a miss is the next action; a ball the keeper gathers is not.
    const g = C.openMatch(b.ctx())
    g.ball = 0; g.zone = C.zoneOf('CFW')
    const i = g.sides[0].cover[g.zone][0], j = g.sides[1].cover[C.FACE[g.zone]][0], a = g.sides[0].xi[i]!
    const [, f] = C.throwFactors(g, i, j), r = C.lostRates(5, a.foulMult, null, lane(g.zone) === 1, f)
    script(g, [...coverDraws(g), 0.9999, 0.99, 0.99, (r[3] + r[4]) / 2]); C.action(g)
    assert.deepEqual([g.counts.goalKicks, g.ball, g.zone, g.pend], [1, 1, GKZ, 4], 'a lost contest')
    for (const [v, pend] of [[0, 4], [0.9999, 0]] as const) {
      const m = C.openMatch(b.ctx())
      script(m, [0.9, 0.5, v]); C.finish(m, 0, 9, 6, C.zoneOf('CFW'), 0.2, WM155.onTarget, 'open')
      assert.deepEqual([m.ball, m.zone, m.pend], [1, GKZ, pend], pend ? 'a miss, then a goal kick' : 'a miss the keeper gathers')
    }
  },

  'MAT-052'() {
    const b = build('mat-052'), [h, a] = CLUBS
    const lead = (id: CloneId) => cur(b.d, id, 'leadership')
    // The best leader of a list, ties to the lower id, written out.
    const best = (ids: (CloneId | null)[]) => {
      let k = -1
      ids.forEach((id, i) => { if (id !== null && (k < 0 || lead(id) > lead(ids[k]!) || (lead(id) === lead(ids[k]!) && id < ids[k]!))) k = i })
      return k
    }
    // The home lineup names its weakest leader among the outfield starters, so the name decides.
    const hs = b.lineups[h].starters, named = hs.slice(1).reduce((x, y) => (lead(y) < lead(x) ? y : x))
    assert.notEqual(hs[best(hs)], named)
    const lineups: Record<ClubId, Lineup> = { ...b.lineups, [h]: { ...b.lineups[h], captains: [named] } }
    const capOf = (l: Lineup) => l.captains?.find((id) => l.starters.includes(id)) ?? l.starters[best(l.starters)]
    const Lbar = CLUBS.reduce((t, k) => t + lead(capOf(lineups[k])), 0) / CLUBS.length
    const means = C.chainMeans(b.d, CLUBS.map((k) => lineups[k]))
    close(means.captain, Lbar, 'L̄')
    const base = b.ctx()
    const m = C.openMatch({ ...base, means, home: { ...base.home, lineup: lineups[h] } })
    const H = m.sides[0], A = m.sides[1]
    const expectSide = (S: C.SideState, id: CloneId | null, what: string) => {
      if (id === null) { assert.equal(S.cap, -1, what); close(S.lead, 0, `${what} lead`); return }
      assert.equal(S.xi[S.cap]!.id, id, what)
      close(S.lead, WM194.perLn * Math.log(lead(id) / Lbar), `${what} lead`)
      S.xi.forEach((x, i) => {
        if (!x) return
        const t = m.minute
        close(S.lf[i], Math.log(conditionFactor(x.cond0 - x.perMin * (t - x.from)) * (1 - x.drop * (t - x.from) / 90) * (1 + x.day + S.lead)), `${what} live factor ${i}`)
      })
    }
    const onPitch = (S: C.SideState) => S.xi.map((x) => x?.id ?? null)
    expectSide(H, named, 'the named captain at kick-off')
    expectSide(A, b.lineups[a].starters[best(b.lineups[a].starters)], 'the away best leader at kick-off')
    // A clone other than the captain leaves: the captain stays.
    const other = H.cap === 4 ? 5 : 4
    m.minute = 30; C.substitute(m, 0, other, H.bench[0], 'sub')
    expectSide(H, named, 'the captain after another substitution')
    // The named captain is substituted: the best leader on the pitch, the clone just come on included.
    const inId = H.bench[0], keepL = lead(inId)
    b.d.clones.get(inId)!.current[ATTR_INDEX.leadership] = 255
    m.minute = 50; C.substitute(m, 0, H.cap, inId, 'sub')
    assert.equal(best(onPitch(H)), H.xi.findIndex((x) => x?.id === inId))
    expectSide(H, inId, 'the substitute takes the armband')
    b.d.clones.get(inId)!.current[ATTR_INDEX.leadership] = keepL
    // The away captain is injured and replaced, then the home captain is sent off.
    m.minute = 60; C.substitute(m, 1, A.cap, A.bench[0], 'injury')
    expectSide(A, onPitch(A)[best(onPitch(A))], 'after the captain\'s injury')
    m.minute = 70; C.substitute(m, 0, H.cap, null, 'red')
    expectSide(H, onPitch(H)[best(onPitch(H))], 'after the captain\'s red card')
  },

  'MAT-053'() {
    const b = build('mat-053')
    const lnDet = (id: CloneId) => Math.log(cur(b.d, id, 'determination'))
    let sum = 0, n = 0
    for (const k of CLUBS) b.lineups[k].starters.forEach((id, i) => { if (F442[i] !== 'GK') { sum += lnDet(id); n++ } })
    close(b.means.lnDetermination, sum / n, 'mean ln(determination)')
    const D = (S: C.SideState) => {
      const xs = S.xi.filter((x) => x && x.slot !== 'GK').map((x) => lnDet(x!.id))
      return xs.reduce((t, x) => t + x, 0) / xs.length - sum / n
    }
    const m0 = C.openMatch(b.ctx())
    close(m0.sides[0].det, D(m0.sides[0]), 'home D'); close(m0.sides[1].det, D(m0.sides[1]), 'away D')
    C.substitute(m0, 0, 6, m0.sides[0].bench[0], 'sub'); close(m0.sides[0].det, D(m0.sides[0]), 'D after a substitution')
    C.substitute(m0, 0, 7, null, 'red'); close(m0.sides[0].det, D(m0.sides[0]), 'D after a red card')
    for (const slot of ['CFW', 'CAM', 'CMF'] as const) for (let behind = 0; behind <= 3; behind++) {
      const z = C.zoneOf(slot)
      // Open play: koAct −1, so a CMF probe is not the kick-off's first action (WM-157).
      const fresh = () => { const m = C.openMatch(b.ctx()); m.ball = 0; m.zone = z; m.koAct = -1; m.sides[1].goals = behind; return m }
      const probe = fresh(), S = probe.sides[0], ctl = S.xi[S.cover[z][0]]!
      const baseP = line(z) === 3 ? WM177.p : (WM155.chance as Record<string, number>)[slot]
      const flair = line(z) === 4 ? Math.exp(WM155.flair * Math.log(cur(b.d, ctl.id, 'flair') / b.means.flair)) : 1
      const sp = baseP * probe.tempo * C.clockFactor(probe.minute, probe.plus) * flair
        * (1 + WM156.trail * Math.min(WM156.maxBehind, behind) * clamp(1 + WM156.det * D(S), WM156.detMin, WM156.detMax))
      for (const [x, shot] of [[-1e-7, 1], [1e-7, 0]] as const) {
        const m = fresh()
        script(m, [...coverDraws(m), 0, 0.99, 0.99, 0.9999, sp + x, 0.5, 0.5, 0.5])
        C.action(m)
        assert.equal(m.sides[0].shots, shot, `${slot} behind ${behind} draw ${x > 0 ? 'above' : 'below'}`)
      }
    }
  },

  'MAT-054'() {
    const b = build('mat-054')
    let sum = 0, n = 0
    for (const k of CLUBS) b.lineups[k].starters.forEach((id, i) => { if (F442[i] !== 'GK') { sum += cur(b.d, id, 'bravery'); n++ } })
    close(b.means.bravery, sum / n, 'mean bravery')
    const term = (id: CloneId) => Math.log(cur(b.d, id, 'heading') / b.means.heading) + WM172.bravery * Math.log(cur(b.d, id, 'bravery') / b.means.bravery)
    const z = C.zoneOf('LFW')
    // A delivery after a corner (kind 0) and a crossed free kick (kind 1): the header's goal threshold, then a shot with the foot.
    for (const kind of [0, 1] as const) for (const header of [true, false]) {
      const fresh = () => {
        const m = C.openMatch(b.ctx()), S = m.sides[0]
        m.ball = 0; m.zone = z
        const t = C.taker(m, S, 'corner')
        const pc = sig(logit(WM172.chance[kind]) + Math.log(cur(b.d, S.xi[t]!.id, 'crossing') / b.means.crossing))
        return { m, S, t, pc }
      }
      const probe = fresh()
      script(probe.m, [0.5])
      const k = header ? C.pickBy(probe.m, probe.S, WM172.role, 'heading', probe.t, -1, WM172.scale) : C.pickShooter(probe.m, probe.S, z, probe.t)
      const sh = probe.S.xi[k]!, O = probe.m.sides[1]
      const own = header ? term(sh.id) : probe.S.fin[k]
      const p = sig(logit(WM172.conv[kind]) + own + probe.S.lf[k] - C.keeperTerm(O))
      for (const [x, goal] of [[-1e-9, 1], [1e-9, 0]] as const) {
        const { m, t, pc } = fresh()
        script(m, [pc - EPS, header ? WM172.header[kind] - EPS : WM172.header[kind] + EPS, 0.5, p + x, 0.999])
        C.deliver(m, kind, t, z)
        assert.equal(m.sides[0].goals, goal, `kind ${kind} ${header ? 'header' : 'foot'} draw ${x > 0 ? 'above' : 'below'}`)
      }
    }
    // A header from open play (WM-184): the cross from the wide lane, the shooter by WM-28, the goal threshold of WM-155.
    const fresh = () => { const m = C.openMatch(b.ctx()); m.ball = 0; m.zone = z; return m }
    const probe = fresh(), S = probe.sides[0], i = S.cover[z][0], ctl = S.xi[i]!
    const sp = (WM155.chance as Record<string, number>).LFW * probe.tempo * C.clockFactor(probe.minute, probe.plus)
    script(probe, [0.5])
    const k = C.pickShooter(probe, S, z, i), sh = S.xi[k]!
    assert.notEqual(sh, ctl)
    // a header in a FW zone takes the FW line's c raised by WM-184's lift
    const p = sig((WM155.c as Record<string, number>).LFW + WM184.lift + term(sh.id) + S.lf[k] - C.keeperTerm(probe.sides[1]) + WM155.beat * S.beat[z])
    for (const [x, goal] of [[-1e-9, 1], [1e-9, 0]] as const) {
      const m = fresh()
      script(m, [...coverDraws(m), 0, 0.99, 0.99, 0.9999, sp - 1e-7, WM184.header - EPS, 0.5, p + x, 0.999])
      C.action(m)
      assert.equal(m.counts.headersOpen, 1)
      assert.equal(m.sides[0].goals, goal, `open-play header draw ${x > 0 ? 'above' : 'below'}`)
    }
  },

  'MAT-055'() {
    const b = build('mat-055')
    // The mean over the three AM zones of each lineup of the flair of the clones covering the zone.
    let fsum = 0, fz = 0
    const { cover } = C.coverOf(F442.map(() => true), F442)
    for (const k of CLUBS) {
      for (let z = 9; z < 12; z++) { fsum += cover[z].reduce((t, i) => t + cur(b.d, b.lineups[k].starters[i], 'flair'), 0) / cover[z].length; fz++ }
    }
    close(b.means.flair, fsum / fz, 'flair̄')
    for (const slot of ['LAM', 'CAM', 'RAM', 'CFW', 'CMF'] as const) for (const flair of [60, Math.round(b.means.flair), 220]) {
      const z = C.zoneOf(slot)
      const fresh = () => { const m = C.openMatch(b.ctx()); m.ball = 0; m.zone = z; m.koAct = -1; return m }   // open play, not the kick-off (WM-157)
      const probe = fresh(), S = probe.sides[0], id = S.xi[S.cover[z][0]]!.id
      const keep = cur(b.d, id, 'flair')
      b.d.clones.get(id)!.current[ATTR_INDEX.flair] = flair
      const baseP = line(z) === 3 ? WM177.p : (WM155.chance as Record<string, number>)[slot]
      const sp = baseP * probe.tempo * C.clockFactor(probe.minute, probe.plus) * (line(z) === 4 ? Math.exp(WM155.flair * Math.log(flair / b.means.flair)) : 1)
      for (const [x, shot] of [[-1e-7, 1], [1e-7, 0]] as const) {
        const m = fresh()
        script(m, [...coverDraws(m), 0, 0.99, 0.99, 0.9999, sp + x, 0.5, 0.5, 0.5])
        C.action(m)
        assert.equal(m.sides[0].shots, shot, `${slot} flair ${flair} draw ${x > 0 ? 'above' : 'below'}`)
      }
      b.d.clones.get(id)!.current[ATTR_INDEX.flair] = keep
    }
  },

  'MAT-056'() {
    const b = build('mat-056')
    const row = PRIORS.lineMove[0]
    for (const x of [0.3, 0, -0.4, null]) {
      const m = C.openMatch(b.ctx()), S = m.sides[0], keeper = S.xi[0]!, keep = cur(b.d, keeper.id, 'distribution')
      if (x === null) C.substitute(m, 0, 0, null, 'red')
      else b.d.clones.get(keeper.id)!.current[ATTR_INDEX.distribution] = Math.max(1, Math.round(b.means.distribution * Math.exp(x)))
      const xs = x === null ? 0 : Math.log(cur(b.d, keeper.id, 'distribution') / b.means.distribution)
      close(C.distributionTerm(m, S), xs, `x ${x}`)
      // The line by the GK row, its GK entry keeping the goalkeeper state (DEC-67).
      const w = row.map((p, l) => (l >= 3 ? p * Math.exp(WM196.tilt * xs) : p))
      eachPick(w, (u) => {
        m.ball = 0; m.zone = GKZ; m.pend = 0
        script(m, [u, 0.5]); C.action(m)
        assert.equal(m.ball, 0, 'the side keeps the ball')
        return m.zone === GKZ ? 0 : line(m.zone)
      }, `GK row at x ${x}`)
      // The lane of the line drawn, by WM-154 from the goalkeeper state.
      const total = w.reduce((t, v) => t + v, 0), u = (w[0] + w[1] + w[2] + w[3] / 2) / total, am = PRIORS.laneMove[1]
      eachPick([0, 1, 2].map((k) => am[k] * S.E[6 + k]), (v) => { m.ball = 0; m.zone = GKZ; script(m, [u, v]); C.action(m); return lane(m.zone) }, `lane at x ${x}`)
      b.d.clones.get(keeper.id)!.current[ATTR_INDEX.distribution] = keep
    }
  },

  'MAT-057'() {
    const b = build('mat-057'), [h] = CLUBS
    const c = b.w.clones[b.lineups[h].starters[5]], keepA = pot(c, 'adaptability'), keepN = c.clubMatches
    const dayOf = () => C.openMatch(b.ctx()).sides[0].xi[5]!.day
    c.clubMatches = null
    const plain = dayOf()
    for (const za of [-1, 0, 1]) {
      c.potential[ATTR_INDEX.adaptability] = Math.round(F_MEAN * (WM195.mean + za * WM195.sd))
      const zz = (pot(c, 'adaptability') - F_MEAN * WM195.mean) / (F_MEAN * WM195.sd)
      for (const n of [0, 4, 9, 10, null]) {
        c.clubMatches = n
        const dip = n === null || n >= WM195.matches ? 0 : WM195.dip * (1 - n / WM195.matches) * clamp(-zz, 0, WM195.max)
        close(dayOf(), plain - dip, `adaptability z ${zz.toFixed(2)} after ${n} matches`, 1e-12)
        if (za === -1 && n === 0) assert.ok(dip > 0.04, `a clone at −1 sd dips by ${dip}`)
      }
    }
    c.potential[ATTR_INDEX.adaptability] = keepA; c.clubMatches = keepN
  },

  'MAT-060'() {
    const b = build('mat-060'), cut = [0.131, 0.264, 0.601, 0.653, 0.673, 0.676, 0.696, 0.713, 0.716, 0.721, 0.990, 1]
    cut.forEach((x, i) => close(C.REBOUND[i], x, `WM-197 threshold ${i}`))
    for (const row of [WM197.attackLanes, WM197.defendLanes]) close(row[0] + row[1] + row[2], 1, 'a lane row')
    // The means: reactions + anticipation of the clones covering each FW zone and each DF zone, by lane; the keepers' reactions.
    const { cover } = C.coverOf(F442.map(() => true), F442), reachOf = (ids: readonly CloneId[], cz: readonly number[]) =>
      cz.reduce((t, i) => t + cur(b.d, ids[i], 'reactions') + cur(b.d, ids[i], 'anticipation'), 0) / cz.length
    for (let ln = 0; ln < 3; ln++) {
      close(b.means.reachAttack[ln], CLUBS.reduce((t, k) => t + reachOf(b.lineups[k].starters, cover[12 + ln]), 0) / CLUBS.length, `the FW zone's reach, lane ${ln}`)
      close(b.means.reachDefence[ln], CLUBS.reduce((t, k) => t + reachOf(b.lineups[k].starters, cover[ln]), 0) / CLUBS.length, `the DF zone's reach, lane ${ln}`)
    }
    close(b.means.keeperReactions, CLUBS.reduce((t, k) => t + cur(b.d, b.lineups[k].starters[0], 'reactions'), 0) / CLUBS.length, 'the keepers\' reactions')
    // An open shot of side 0 from LFW by clone 9, made by clone 6, whose draw u hits the woodwork; then the listed draws.
    const p = 0.2, onT = WM155.onTarget, zz = C.zoneOf('LFW'), fz = zz, wood = (q: number, t: number) => 1 - (1 - q) * (1 - t) * WM186.share
    const shoot = (draws: number[], noKeeper = false) => {
      const m = C.openMatch(b.ctx()), q = [wood(p, onT) + EPS, ...draws], before = ratings(m)
      if (noKeeper) m.sides[1].xi[0] = null
      let used = 0
      m.rng = { next: () => { used++; return q.length ? q.shift()! : 0.5 }, normal: () => 0, int: (lo: number) => lo, triangular: (lo: number) => lo } as unknown as Rng
      C.finish(m, 0, 9, 6, zz, p, onT, 'open')
      return { m, S: m.sides[0], O: m.sides[1], used, left: q.length, before }
    }
    // The tilt, written out: the shooting side's share of the balls back in play and the keeper's share of the rest.
    const g = C.openMatch(b.ctx()), S0 = g.sides[0], O0 = g.sides[1], ids = (S: C.SideState) => S.xi.map((a) => a?.id ?? null)
    const reach = (S: C.SideState, z: number) => reachOf(ids(S) as CloneId[], S.cover[z])
    const x = Math.log(reach(S0, fz) / b.means.reachAttack[lane(fz)]) - Math.log(reach(O0, C.FACE[fz]) / b.means.reachDefence[lane(C.FACE[fz])]) - WM197.tilt.sideMean
    const y = Math.log(cur(b.d, O0.xi[0]!.id, 'reactions') / b.means.keeperReactions) - WM197.tilt.keeperMean
    const sh = WM197.shares, back = cut[3], pa = sig(logit((sh[0] + sh[1]) / back) + WM197.tilt.side * x), pk = sig(logit(sh[3] / (sh[2] + sh[3])) + WM197.tilt.keeper * y)
    const [pa1, pk1] = C.reboundOdds(g, 0, zz)
    close(pa1, pa, 'the shooting side\'s share'); close(pk1, pk, 'the keeper\'s share')
    g.sides[1].xi[0] = null
    close(C.reboundOdds(g, 0, zz)[1], sh[3] / (sh[2] + sh[3]), 'with nobody in goal the keeper\'s share is untilted')
    // With no tilt the split falls on the listed edges.
    const pa0 = (sh[0] + sh[1]) / back, pk0 = sh[3] / (sh[2] + sh[3])
    close(back * pa0 * sh[0] / (sh[0] + sh[1]), cut[0], 'no tilt: struck at once'); close(back * pa0, cut[1], 'no tilt: the shooting side')
    close(back * (pa0 + (1 - pa0) * (1 - pk0)), cut[2], 'no tilt: the defending side\'s DF line')
    // Each edge of the draw, with the lane drawn at the middle of the centre lane where one is drawn: [w, the draws after it, ball, zone, pend].
    const e = [back * pa * sh[0] / (sh[0] + sh[1]), back * pa, back * (pa + (1 - pa) * (1 - pk)), back]
    const laneC = WM197.attackLanes[0] + WM197.attackLanes[1] / 2, laneD = WM197.defendLanes[0] + WM197.defendLanes[1] / 2
    const attack = [0, C.zoneOf('CFW'), 0], defend = [1, C.zoneOf('CDF'), 0], keeper = [1, GKZ, 0], kick = [1, GKZ, 4]
    const outcomes: [number, number[], number[], string][] = [
      [e[0] + EPS, [laneC], attack, 'the shooting side\'s ball in its FW line'], [e[1] - EPS, [laneC], attack, 'the shooting side\'s ball in its FW line'],
      [e[1] + EPS, [laneD], defend, 'the defending side\'s ball in its DF line'], [e[2] - EPS, [laneD], defend, 'the defending side\'s ball in its DF line'],
      [e[2] + EPS, [], keeper, 'the keeper\'s gather'], [e[3] - EPS, [], keeper, 'the keeper\'s gather'],
      [cut[8] + EPS, [], keeper, 'a whistle, the goalkeeper state'], [cut[9] - EPS, [], keeper, 'a whistle, the goalkeeper state'],
      [cut[9] + EPS, [], kick, 'a goal kick'], [cut[10] - EPS, [], kick, 'a goal kick'],
      [cut[10] + EPS, [], [0, C.zoneOf('LFW'), 3], 'a corner to the shooting side'],
    ]
    for (const [w, rest, at, what] of outcomes) {
      const r = shoot([w, ...rest]), tag = `w ${w.toFixed(4)}, ${what}`, inPlay = w < cut[3], m = r.m
      assert.equal(r.used, 2 + rest.length, `${tag}: the draws`)
      assert.deepEqual([m.ball, m.zone, m.pend], at, tag)
      assert.deepEqual([r.S.shots, r.S.woodwork, r.O.woodwork, m.counts.woodwork, m.counts.reboundsIn, m.counts.reboundShots], [1, 1, 0, 1, inPlay ? 1 : undefined, undefined], `${tag}: counts`)
      assert.deepEqual([m.counts.goalKicks, m.counts.corners, m.counts.throwIns, m.counts.offsides, m.counts.fouls], [at === kick ? 1 : undefined, w > cut[10] ? 1 : undefined, undefined, undefined, undefined], `${tag}: restarts`)
    }
    // With nobody in goal the keeper's share keeps the rule's.
    const eNo = back * (pa + (1 - pa) * (1 - pk0))
    for (const [w, at] of [[eNo - EPS, defend], [eNo + EPS, keeper]] as const) {
      const r = shoot([w, laneD], true)
      assert.deepEqual([r.m.ball, r.m.zone], [at[0], at[1]], `nobody in goal, w ${w}`)
    }
    // The throw-ins in the shooting side's FW zone in the lane of the shot (WM-174): the defending side's on the facing
    // touchline, the shooting side's on its own; the line from WM-174's row of the FW line.
    for (const [w, own] of [[cut[3] + EPS, false], [cut[4] - EPS, false], [cut[4] + EPS, true], [cut[5] - EPS, true]] as const) {
      const row = (own ? PRIORS.throwIn.own : PRIORS.throwIn.other)[4]
      eachPick([...row], (v) => {
        const r = shoot([w, v]), m = r.m
        assert.deepEqual([m.counts.throwIns, m.ball, lane(m.zone), m.counts.reboundsIn, r.used], [1, own ? 0 : 1, own ? lane(fz) : lane(C.FACE[fz]), undefined, 3], `w ${w}: a throw-in`)
        return line(m.zone) - 1
      }, `w ${w}: the throw-in's line`, true)
    }
    // The offside of the shooting side (WM-176): the defending side's free kick in its DF, DM or MF line, in the lane facing the zone.
    for (const w of [cut[5] + EPS, cut[6] - EPS]) {
      const r = shoot([w, 0.5]), m = r.m
      assert.deepEqual([m.counts.offsides, m.counts.freeKicks, m.ball, lane(m.zone), m.pend, r.used], [1, 1, 1, lane(C.FACE[fz]), 0, 3], `w ${w}: offside`)
    }
    // The fouls (WM-168): each clone drawn as in a contest among those covering the zone, the shooting side's in its FW zone, the
    // defending side's in the facing zone. An injury draw of 0 hurts the fouled clone and a card draw of 0 sends the fouler off,
    // which names both. The defending side's foul in the FW line can give a penalty (WM-171), else a free kick there (WM-170).
    const cz = S0.cover[fz], co = O0.cover[C.FACE[fz]]
    for (const [w, byShooter] of [[cut[6] + EPS, true], [cut[7] - EPS, true], [cut[7] + EPS, false], [cut[8] - EPS, false]] as const) {
      for (const [ai, bj] of cz.flatMap((i, ii) => co.map((j, jj) => [[i, ii], [j, jj]] as const))) {
        const di = cz.length > 1 ? [(ai[1] + 0.5) / cz.length] : [], dj = co.length > 1 ? [(bj[1] + 0.5) / co.length] : []
        for (const pen of byShooter ? [null] : [0, 0.999]) {
          const r = shoot([w, ...di, ...dj, 0, ...(pen === null ? [] : [pen]), 0]), m = r.m, A = r.S.xi[ai[0]]!, D = r.O.xi[bj[0]]!
          const fouler = byShooter ? A : D, fouled = byShooter ? D : A, tag = `w ${w.toFixed(4)}, ${byShooter ? 'the shooting' : 'the defending'} side's foul, clones ${ai[0]} and ${bj[0]}${pen === null ? '' : `, penalty draw ${pen}`}`
          assert.deepEqual([m.counts.fouls, m.cards[0]?.cloneId, m.cards[0]?.side, m.cards[0]?.kind], [1, fouler.id, byShooter ? 0 : 1, 'red'], `${tag}: the fouler`)
          assert.ok(m.out.some((o) => o.app === fouled && o.kind === 'injury'), `${tag}: the fouled clone`)
          const pend = byShooter ? 0 : pen === 0 ? 2 : 1
          assert.deepEqual([m.ball, m.zone, m.pend, m.counts.penalties, m.counts.freeKicks], [byShooter ? 1 : 0, byShooter ? C.FACE[fz] : fz, pend, undefined, pend === 2 ? undefined : 1], tag)
        }
      }
    }
    // The lanes of the FW zone and of the DF line.
    const keepW = (e[0] + e[1]) / 2, defW = (e[1] + e[2]) / 2
    eachPick([...WM197.attackLanes], (v) => lane(shoot([keepW, v]).m.zone), 'the FW lane')
    eachPick([...WM197.defendLanes], (v) => lane(shoot([defW, v]).m.zone), 'the DF lane')
    for (const v of [0.1, 0.5, 0.9]) assert.equal(line(shoot([keepW, v]).m.zone), 5, 'the FW line')
    // The rebound struck at once from each FW zone: the shooter is WM-28's in that zone; its goal probability and on-target share.
    const strikeW = e[0] / 2
    WM197.attackLanes.forEach((share, ln) => {
      const v = WM197.attackLanes.slice(0, ln).reduce((t, x) => t + x, 0) + share / 2, z = 12 + ln
      for (const pick of [0.1, 0.6]) {
        const g = C.openMatch(b.ctx()); script(g, [pick]); const k = C.pickShooter(g, g.sides[0], z)
        const S = g.sides[0], O = g.sides[1], pr = sig(logit(WM197.conv) + S.fin[k] + S.lf[k] - (O.off[0] + O.lf[0]))
        const onEdge = pr + (1 - pr) * WM197.onTarget, woodEdge = wood(pr, WM197.onTarget), tag = `lane ${ln}, shooter draw ${pick}`
        // a goal, just below pr
        let r = shoot([strikeW, v, pick, pr - EPS, 0.5])
        assert.deepEqual([r.S.shots, r.S.goals, r.S.onTarget, r.m.goals[0].cloneId, r.m.counts['goals-rebound'], r.m.counts.reboundShots, r.m.counts.reboundsIn],
          [2, 1, 1, S.xi[k]!.id, 1, 1, 1], `${tag}: a goal`)
        // on target, just below the on-target edge; the keeper's ball
        r = shoot([strikeW, v, pick, onEdge - EPS])
        assert.deepEqual([r.S.shots, r.S.goals, r.S.onTarget, r.m.ball, r.m.zone, r.m.counts['goals-rebound']], [2, 0, 1, 1, GKZ, undefined], `${tag}: on target`)
        // off target, just above it, then WM-175's goalkeeper state: the ratings move by a shot each and one chance, the first shot's
        r = shoot([strikeW, v, pick, onEdge + EPS, 0.5, 0.9999])
        assert.deepEqual([r.S.shots, r.S.onTarget, r.S.woodwork, r.m.ball, r.m.zone, r.left], [2, 0, 1, 1, GKZ, 0], `${tag}: off target`)
        const first = r.S.xi[9]!, maker = r.S.xi[6]!, second = r.S.xi[k]!
        for (const [a, x] of r.before) {
          const want = x + (a === first ? WM68.shot : 0) + (a === second ? WM68.shot : 0) + (a === maker ? WM68.chance : 0)
          close(a.rating, want, `${tag}: rating of ${a.slot} of side ${a.side}, no clone credited with the rebound's chance`)
        }
        // off the woodwork again: WM-197 once more, here the keeper's gather
        r = shoot([strikeW, v, pick, woodEdge + EPS, cut[3] - EPS])
        assert.deepEqual([r.S.shots, r.S.woodwork, r.m.counts.woodwork, r.m.counts.reboundsIn, r.m.counts.reboundShots, r.m.ball, r.m.zone, r.left],
          [2, 2, 2, 2, 1, 1, GKZ, 0], `${tag}: off the woodwork again`)
        r = shoot([strikeW, v, pick, woodEdge - EPS, 0.5, 0.9999])
        assert.deepEqual([r.S.woodwork, r.m.counts.woodwork], [1, 1], `${tag}: just below the woodwork's range`)
      }
    })
  },
  'MAT-061'() {
    const b = build('mat-061'), m = C.openMatch(b.ctx()), S = m.sides[0], O = m.sides[1]
    m.zone = C.zoneOf('CMF')
    for (const ball of [0, 1] as const) {
      m.ball = ball; S.goals = 0; O.goals = 0
      const level = C.contest(m, 6, 6)
      // [goals of the side in control, goals of the other side, goals behind as counted]
      for (const [mine, theirs, behind] of [[0, 1, 1], [0, 2, 2], [0, 4, 2], [1, 0, -1], [3, 0, -2], [5, 1, -2], [2, 2, 0]]) {
        m.sides[ball].goals = mine; m.sides[1 - ball].goals = theirs
        close(C.scoreTerm(theirs - mine), 0.035 * behind, `${mine}-${theirs}`)
        close(C.contest(m, 6, 6), contestOf(m, 6, 6), `side ${ball} ${mine}-${theirs} contest`)
        close(logit(C.contest(m, 6, 6)) - logit(level), WM152.gradient * 0.035 * behind, `side ${ball} ${mine}-${theirs} on the logit`, 1e-7)
      }
    }
    assert.deepEqual([WM198.score, WM198.max], [0.035, 2])
  },

  'MAT-062'() {
    for (let z = 0; z < GKZ; z++) {
      const base = C.chanceP(z, 1.1, 0.9, 0)
      for (const [ahead, f] of [[1, 0.7], [2, 0.7], [3, 0.7], [6, 0.7]]) close(C.chanceP(z, 1.1, 0.9, -ahead), base * f, `zone ${z} ahead ${ahead}`)
      close(C.chanceP(z, 1.1, 0.9, 1, 0.2), base * (1 + WM156.trail * clamp(1 + WM156.det * 0.2, WM156.detMin, WM156.detMax)), `zone ${z} behind`)
    }
    assert.deepEqual([WM199.lead, WM199.max], [0.3, 1])   // 0.17 under DEC-133, back to 0.3 (DEC-134); max 1 (DEC-149)
  },

  'MAT-063'() {
    const b = build('mat-063')
    // the home CFW (slot 9) tired: condition 60 on entry and the largest in-match drop; the match at minute 90
    const at90 = () => {
      const m = C.openMatch(b.ctx()), a = m.sides[0].xi[9]!
      a.cond0 = 60; a.drop = 0.06
      m.minute = 90; C.tick(m)
      return m
    }
    const freshOf = (a: MatchClone, minute: number) => {
      const t = minute - a.from
      return Math.log((Math.max(1, a.cond0 - a.perMin * t) / 100) * (1 - (a.drop * t) / 90))
    }
    let m = at90()
    const S = m.sides[0], O = m.sides[1], z = C.zoneOf('CFW')
    for (const side of [S, O]) side.xi.forEach((a, i) => { if (a) close(side.fr[i], freshOf(a, 90), `freshness ${i}`) })
    assert.ok(S.fr[9] < Math.log(0.6 * 0.94) + 1e-9, 'the tired CFW')
    const w = S.xi.map((a, i) => (i === 0 ? 0 : S.sw[i] * Math.exp(WM203.choice * S.fr[i]) * (lane(C.zoneOf(a!.slot)) === lane(z) ? WM28.lane : 1)))
    eachPick(w, (u) => { script(m, [u]); return C.pickShooter(m, S, z) }, 'shooter')
    const sumW = w.reduce((t, x) => t + x, 0), mean = w.reduce((t, x, i) => t + x * S.fr[i], 0) / sumW
    const edge = WM203.finish * (S.fr[9] - mean)
    close(C.freshEdge(S, 9, z), edge, 'the edge')
    assert.ok(edge < 0, 'a tired shooter against his side\'s shooters')
    close(w.reduce((t, x, i) => t + x * C.freshEdge(S, i, z), 0), 0, 'zero on the mean of the side\'s shooters', 1e-9)
    for (const how of ['open', 'header', 'long', 'rebound', 'penalty', 'free-kick']) {
      const p = how === 'penalty' || how === 'free-kick' ? 0.2 : sig(logit(0.2) + edge)
      for (const [u, goal] of [[p - EPS, 1], [p + EPS, 0]] as const) {
        m = at90(); script(m, [u])
        C.finish(m, 0, 9, -1, z, 0.2, 0, how)
        assert.equal(m.sides[0].goals, goal, `${how} at ${u}`)
      }
    }
    assert.deepEqual([WM203.choice, WM203.finish], [1.3, 1.3])
  },

  'MAT-064'() {
    const b = build('mat-064'), d = b.d
    const cond = (id: CloneId) => conditionFactor(b.w.clones[id].condition)
    const argmax = (ids: CloneId[], f: (id: CloneId) => number) => [...ids].sort((x, y) => x - y).reduce((acc: CloneId | null, id) => (acc === null || f(id) > f(acc) ? id : acc), null)
    // the home CMF (slot 6) at 5.0 goes; every other starter rated 7.0 and fresh stays
    const at65 = (mine: number, theirs: number) => {
      const m = C.openMatch(b.ctx()), S = m.sides[0]
      for (const a of S.xi) { a!.rating = 7.0; a!.cond0 = 100; a!.perMin = 0 }
      S.xi[6]!.rating = 5.0
      S.goals = mine; m.sides[1].goals = theirs; m.minute = 65
      return m
    }
    const m0 = at65(0, 0), S0 = m0.sides[0], out = S0.xi[6]!
    const minV = WM162.minValuePct * slotValue(d, out.id, out.slot)
    const ok = S0.bench.filter((id) => slotValue(d, id, out.slot) * 100 >= minV)
    const danger = argmax(ok, (id) => C.scorerWeight(d, id, out.slot)), best = argmax(S0.bench, (id) => slotValue(d, id, out.slot) * cond(id))
    assert.ok(danger !== null && best !== null && danger !== best, 'the two choices differ on this bench')
    for (const [mine, theirs, want] of [[0, 0, danger], [0, 1, danger], [1, 0, best]] as const) {
      const m = at65(mine, theirs)
      aiChange(m)
      assert.deepEqual(m.subs.filter((x) => x.side === 0).map((x) => [x.outId, x.inId]), [[out.id, want]], `${mine}-${theirs}`)
    }
    close(C.scorerWeight(d, danger!, out.slot), Math.max(...ok.map((id) => C.scorerWeight(d, id, out.slot))), 'the highest WM-28 weight')
    // with every reserve under 55% of the slot value nobody comes on, level or not
    const kept = S0.bench.map((id) => { const e = d.clones.get(id)!; const v = e.slotValues[SLOT_INDEX[out.slot]]; e.slotValues[SLOT_INDEX[out.slot]] = 0.54 * slotValue(d, out.id, out.slot); return v })
    for (const [mine, theirs] of [[0, 0], [1, 0]]) { const m = at65(mine, theirs); aiChange(m); assert.equal(m.subs.filter((x) => x.side === 0).length, 0, `no reserve at 55%, ${mine}-${theirs}`) }
    S0.bench.forEach((id, i) => { d.clones.get(id)!.slotValues[SLOT_INDEX[out.slot]] = kept[i] })
  },

  'MAT-065'() {
    const b = build('mat-065'), d = b.d
    for (const slot of ['GK', 'LDF', 'CDF', 'RDF', 'LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM', 'LFW', 'CFW', 'RFW'] as Slot[]) {
      for (const role of ['P', 'D', 'M', 'F']) {
        const want = role === 'F' && (slot.endsWith('DM') || slot.endsWith('MF')) ? `${slot[0]}FW` : slot
        assert.equal(C.subSlot(role, slot), want, `${role} for ${slot}`)
      }
    }
    for (const [i, want] of [[5, 'LFW'], [6, 'CFW'], [8, 'RFW']] as const) {
      const m = C.openMatch(b.ctx()), S = m.sides[0], fw = S.bench.find((id) => b.w.clones[id].role === 'F')!
      C.substitute(m, 0, i, fw, 'sub', C.subSlot('F', S.slots[i]))
      assert.deepEqual([S.slots[i], S.xi[i]!.slot, S.xi[i]!.id], [want, want, fw], `a forward on for slot ${i}`)
      assert.deepEqual(S.cover, C.coverOf(S.xi.map((a) => a !== null), S.slots).cover, `covers after slot ${i}`)
      close(S.sw[i], C.scorerWeight(d, fw, want), `WM-28's weight in ${want}`)
    }
    {
      const m = C.openMatch(b.ctx()), S = m.sides[0], mf = S.bench.find((id) => b.w.clones[id].role === 'M')!
      C.substitute(m, 0, 6, mf, 'sub', C.subSlot('M', S.slots[6]))
      assert.equal(S.slots[6], 'CMF', 'a midfielder keeps the slot')
    }
    // the AI's change at 0-0: the CMF at 5.0 goes, and only the bench's forward is at 55% of its slot value
    const m = C.openMatch(b.ctx()), S = m.sides[0], out = S.xi[6]!, fw = S.bench.find((id) => b.w.clones[id].role === 'F')!
    for (const a of S.xi) { a!.rating = 7.0; a!.cond0 = 100; a!.perMin = 0 }
    out.rating = 5.0; m.minute = 65
    const v = slotValue(d, out.id, out.slot)
    const k = SLOT_INDEX[out.slot], ids = [...S.bench], kept = ids.map((id) => d.clones.get(id)!.slotValues[k])
    ids.forEach((id) => { d.clones.get(id)!.slotValues[k] = id === fw ? v : 0.54 * v })
    aiChange(m)
    ids.forEach((id, n) => { d.clones.get(id)!.slotValues[k] = kept[n] })
    assert.deepEqual(m.subs.filter((x) => x.side === 0).map((x) => [x.outId, x.inId]), [[out.id, fw]], 'the forward comes on')
    assert.deepEqual([S.slots[6], S.xi[6]!.slot], ['CFW', 'CFW'], 'and plays CFW')
  },

  'MAT-066'() {
    const b = build('mat-066'), m = C.openMatch(b.ctx()), keys = Object.keys(WM204) as C.CompositeKey[], cls = [0, 0, 1, 1, 2, 2]
    const comp = (id: CloneId, k: C.CompositeKey) => WM204[k].reduce((t, a) => t + cur(b.d, id, a), 0) / WM204[k].length
    const classOf = (slot: Slot) => cls[line(C.zoneOf(slot))]
    for (const k of keys) {
      const xs: number[][] = [[], [], []]
      for (const club of CLUBS) b.lineups[club].starters.forEach((id, i) => { if (F442[i] !== 'GK') xs[classOf(F442[i] as Slot)].push(comp(id, k)) })
      const mean = xs.map((v) => v.reduce((t, x) => t + x, 0) / v.length), sd = xs.map((v, c) => Math.sqrt(v.reduce((t, x) => t + x * x, 0) / v.length - mean[c] ** 2))
      mean.forEach((x, c) => { close(b.means.composites[k].mean[c], x, `${k} mean, class ${c}`, 1e-9); close(b.means.composites[k].sd[c], sd[c], `${k} sd, class ${c}`, 1e-9) })
      // The centre of each side's z: the mean of its outfield starters of the class at kick-off.
      for (const S of m.sides) {
        const own: number[][] = [[], [], []]
        S.xi.forEach((a) => { if (a!.slot !== 'GK') own[classOf(a!.slot)].push(comp(a!.id, k)) })
        const centre = own.map((v) => v.reduce((t, x) => t + x, 0) / v.length)
        S.xi.forEach((a, i) => {
          const want = a!.slot === 'GK' ? 0 : (comp(a!.id, k) - centre[classOf(a!.slot)]) / sd[classOf(a!.slot)]
          close(S.z[k][i], want, `${k} z of slot ${a!.slot}`, 1e-9)
        })
        for (let c = 0; c < 3; c++) {
          const zs = S.xi.flatMap((a, i) => (a!.slot !== 'GK' && classOf(a!.slot) === c ? [S.z[k][i]] : []))
          close(zs.reduce((t, x) => t + x, 0) / zs.length, 0, `${k} mean z of the side's class ${c}`, 1e-9)
        }
      }
    }
    const S = m.sides[0], mid = S.xi.flatMap((a) => (a!.slot !== 'GK' && classOf(a!.slot) === 1 ? [a!.id] : []))
    const centre = (k: C.CompositeKey) => mid.reduce((t, id) => t + comp(id, k), 0) / mid.length
    C.substitute(m, 0, 6, S.bench[0], 'sub')
    for (const k of keys) close(S.z[k][6], (comp(S.xi[6]!.id, k) - centre(k)) / b.means.composites[k].sd[1], `${k} z of the substitute`)
    for (const [bb, z] of [[0.3, 1.2], [-0.192, -2], [0, 5]]) close(C.factor(bb, z), Math.exp(bb * z - bb * bb / 2), `factor ${bb} ${z}`)
  },

  'MAT-067'() {
    const f = (bb: number, z: number) => Math.exp(bb * z - bb * bb / 2)
    for (let l = 1; l <= 5; l++) for (const p of [-1.5, 0, 0.8]) for (const pressed of [false, true]) for (let st = 1; st <= 5; st++) for (let pr = 1; pr <= 5; pr++) {
      const x = pressed ? 1 : 0, sh = WM206.share[l - 1], w = C.passWeights(l, p, pressed, st, pr)
      PRIORS.lineMove[l].forEach((row, nl) => {
        const dl = nl - l
        const dir = dl >= 2 ? f(WM205.up, p) * WM207.up2[st - 1] * WM208.up2[pr - 1] : dl === 1 ? f(WM205.up, p) * WM207.up1[st - 1]
          : dl === 0 ? f(WM205.same, p) * WM207.same[st - 1] : f(WM205.down, p) * WM207.down[st - 1]
        close(w[nl], row * dir * (Math.abs(dl) >= 2 ? Math.exp(WM206.away * (x - sh)) : 1), `line ${l} → ${nl}, z ${p}, pressed ${pressed}, style ${st}, press ${pr}`, 1e-12)
      })
      close(C.farFactor(l, p, pressed), f(WM205.far, p) * Math.exp(WM206.far * (x - sh)), `far lane, line ${l}`, 1e-12)
    }
    for (let l = 1; l <= 5; l++) for (let st = 1; st <= 5; st++) for (const z of [-1, 0, 2]) close(C.pressureP(l, st, z), WM206.share[l - 1] * WM206.step[l - 1][st - 1] * f(WM206.facing, z), `pressure, line ${l}, step ${st}`, 1e-12)
  },

  'MAT-068'() {
    const b = build('mat-068'), c = b.ctx()
    c.home = { ...c.home, tactics: { ...NEUTRAL_TACTICS, passingStyle: 5 } }; c.away = { ...c.away, tactics: { ...NEUTRAL_TACTICS, pressing: 4 } }
    const m = C.openMatch(c), S = m.sides[0], O = m.sides[1]
    for (const slot of ['LDF', 'CDM', 'RMF'] as Slot[]) {
      const z = C.zoneOf(slot), l = line(z), from = lane(z)
      const at = () => { m.ball = 0; m.zone = z; m.pend = 0; m.counts = {}; return [...coverDraws(m), 0, 0.99, 0.99, 0.9999, ...(l >= 3 ? [0.99999] : [])] }
      const i = S.cover[z][0], j = O.cover[C.FACE[z]][0], pp = C.pressureP(l, 4, O.z.press[j])
      // D1 reads the pass z less the mean pass z of the clones in control of the passer's class (WM-205).
      const p = S.z.pass[i] - WM205.centre[[0, 0, 1, 1, 2, 2][line(C.zoneOf(S.slots[i]))]]
      close(C.passZ(S, i), p, `${slot}: the pass z D1 reads`, 1e-12)
      for (const pressed of [false, true]) {
        const pu = pressed ? pp / 2 : (1 + pp) / 2, w = C.passWeights(l, p, pressed, 5, 4)
        eachPick(w, (v) => {
          script(m, [...at(), pu, v, 0.5]); C.action(m)
          const nl = m.zone === GKZ ? 0 : line(m.zone)
          assert.equal(m.counts[`pass${l}-${nl}`], 1, `${slot}: counted move to ${nl}`)
          assert.equal(m.counts[`pressed${l}`], pressed ? 1 : undefined, `${slot}: pressure counted`)
          return nl
        }, `${slot} pressed ${pressed}: line`)
        // the lane of the same line, the far wide lane × the far factor from a wide lane
        const total = w.reduce((t, x) => t + x, 0), u = (w.slice(0, l).reduce((t, x) => t + x, 0) + w[l] / 2) / total
        const far = from === 1 ? 1 : C.farFactor(l, p, pressed), am = PRIORS.laneMove[from], y = (l - 1) * 3
        const lw = [0, 1, 2].map((k) => am[k] * S.E[y + k] * ((from === 0 && k === 2) || (from === 2 && k === 0) ? far : 1))
        eachPick(lw, (v) => {
          script(m, [...at(), pu, u, v]); C.action(m)
          assert.equal(m.counts.passWide, from === 1 ? undefined : 1, `${slot}: a move from a wide lane`)
          assert.equal(m.counts.passSwitch, from !== 1 && lane(m.zone) === 2 - from ? 1 : undefined, `${slot}: a switch`)
          return lane(m.zone)
        }, `${slot} pressed ${pressed}: lane`)
      }
    }
  },

  'MAT-069'() {
    const b = build('mat-069')
    for (let st = 1; st <= 5; st++) {
      const c = b.ctx(); c.home = { ...c.home, tactics: { ...NEUTRAL_TACTICS, passingStyle: st as 1 | 2 | 3 | 4 | 5 } }
      const m = C.openMatch(c), z = C.zoneOf('CMF'), keep = (p: number) => 1 - (1 - p) * WM207.lost[st - 1]
      const at = (u: (p: number) => number) => { m.ball = 0; m.zone = z; m.pend = 0; const p = contestOf(m, m.sides[0].cover[z][0], m.sides[1].cover[C.FACE[z]][0]); script(m, [...coverDraws(m), u(p), 0.99, 0.99, 0.9999, 0.99999]); C.action(m) }
      at((p) => keep(p) - 1e-9); assert.equal(m.ball, 0, `style ${st}: kept below the threshold`)
      at((p) => keep(p) + 1e-9); assert.equal(m.ball, 1, `style ${st}: lost above it`)
      if (st === 3) { const p = contestOf(m, m.sides[0].cover[z][0], m.sides[1].cover[C.FACE[z]][0]); close(keep(p), p, 'style 3 leaves the contest') }
    }
  },

  'MAT-070'() {
    const f = (bb: number, z: number) => Math.exp(bb * z - bb * bb / 2)
    const size = (cause: string, out: boolean): { p?: number; c?: number; d?: number; i?: number } =>
      ['ground', 'high', 'cross', 'header'].includes(cause) ? (out ? WM209.passOut : WM209.taken) : (WM209 as unknown as Record<string, { p?: number; c?: number; d?: number; i?: number }>)[cause]
    const zz = { p: 0.7, c: -1.1, d: 0.4, i: 1.3 }
    for (const out of [false, true]) for (let l = 1; l <= 5; l++) for (const pr of [1, 3, 5]) {
      const tab = (out ? WM209.out : WM209.inPlay) as Record<string, readonly number[]>, w = C.causeWeights(out, l, zz, pr)
      Object.keys(tab).forEach((cause, k) => {
        const bb = size(cause, out)
        close(w[k], tab[cause][l - 1] * f(bb.p ?? 0, zz.p) * f(bb.c ?? 0, zz.c) * f(bb.d ?? 0, zz.d) * f(bb.i ?? 0, zz.i) * (cause === 'high' ? WM208.high[pr - 1] : 1), `${out ? 'C2' : 'C1'} line ${l} ${cause} press ${pr}`, 1e-12)
      })
      assert.deepEqual(Object.keys(tab), (out ? C.CAUSES.out : C.CAUSES.inPlay) as string[])
    }
    // the draws: the minute's own stream, nothing from the match stream
    const b = build('mat-070'), c = b.ctx(); c.away = { ...c.away, tactics: { ...NEUTRAL_TACTICS, pressing: 5 } }
    const m = C.openMatch(c), S = m.sides[0], O = m.sides[1]
    m.minute = 17; m.plus = 0; C.startMinute(m)
    const cs = stream(c.seed, 'cause', c.season, c.fixture.index, 17, 0)
    m.rng = { next: () => { throw new Error('a cause drew from the match stream') } } as unknown as Rng
    for (const [l, out] of [[2, false], [4, true], [5, false]] as const) {
      const z = (l - 1) * 3 + 1, i = S.cover[z][0], j = O.cover[C.FACE[z]][0]
      const w = C.causeWeights(out, l, { p: S.z.pass[i], c: S.z.carry[i], d: O.z.defend[j], i: O.z.intercept[j] }, 5)
      let u = cs.next() * w.reduce((t, x) => t + x, 0), k = 0
      while (k < w.length - 1 && u >= w[k]) u -= w[k++]
      const want = (out ? C.CAUSES.out : C.CAUSES.inPlay)[k], before = m.counts[`${out ? 'out' : 'lost'}${l}-${want}`] ?? 0
      assert.equal(C.lossCause(m, 0, l, i, j, out), want, `line ${l} ${out ? 'out' : 'in play'}`)
      assert.equal(m.counts[`${out ? 'out' : 'lost'}${l}-${want}`], before + 1)
    }
    // through the contest: a ball lost in play or sent out names one cause, a foul or an offside none
    const g = C.openMatch(b.ctx()), named = () => Object.entries(g.counts).filter(([k]) => /^(lost|out)\d-/.test(k)).reduce((t, [, n]) => t + n, 0)
    for (let l = 1; l <= 5; l++) {
      const z = (l - 1) * 3 + 1
      const at = () => { g.ball = 0; g.zone = z; g.pend = 0; g.counts = {}; return [...coverDraws(g), 0.999999, 0.99, 0.99] }
      g.ball = 0; g.zone = z
      const i = g.sides[0].cover[z][0], j = g.sides[1].cover[C.FACE[z]][0], a = g.sides[0].xi[i]!
      const [, f] = C.throwFactors(g, i, j), [pf, po, pt, pk, pg] = C.lostRates(l, a.foulMult, null, true, f)
      const cases: [number, number, string][] = [[pf / 2, 0, 'a foul'], [(pf + po) / 2, 0, 'an offside'], [(po + pt) / 2, 1, 'into touch'], [0.9999, 1, 'in play']]
      if (pk > pt) cases.push([(pt + pk) / 2, 1, 'a corner'])
      if (pg > pk) cases.push([(pk + pg) / 2, 1, 'a goal kick'])
      for (const [u, n, what] of cases) {
        script(g, [...at(), u]); C.action(g)
        assert.equal(named(), n, `line ${l}, ${what}`)
        if (n) assert.ok(Object.keys(g.counts).some((k) => k.startsWith(`${what === 'in play' ? 'lost' : 'out'}${l}-`)), `line ${l}, ${what}: the table`)
      }
    }
  },
}
