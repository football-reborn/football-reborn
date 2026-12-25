// Executes specs/chain-out.tsv against packages/engine/src/chain.ts: throw-in rates by lane (WM-174), the causes
// of a ball sent out over the touchline from the centre and a wide lane (WM-209), and the throw-in counts and
// possession of formations under WM-174's shared balance factor (WM-174). It reuses the helpers of the chain
// area's adapter; expected values are recomputed from the WM formulas and constants.ts.
import assert from 'node:assert/strict'

import {
  NEUTRAL_TACTICS, WM152, WM168, WM174, WM175, WM176, WM208, WM209, formationLineup, stream,
  type ClubId, type Lineup,
} from '../../packages/engine/src/index.ts'
import * as C from '../../packages/engine/src/chain.ts'
import * as K from '../../packages/engine/src/constants.ts'
import { finishMatch } from '../../packages/engine/src/match.ts'
import type { Rng } from '../../packages/engine/src/rng.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { EPS, build, close, coverDraws, lane, line, script, synthetic } from './chain.ts'

type Measure = 'throwIns' | 'possession' | 'goalsFor' | 'goalsAgainst'
type Form = '3-4-3' | '3-5-2' | '4-4-2' | '4-3-3' | '5-3-2' | '5-4-1'
type FormStats = Record<Measure, number[]>
type Run = Record<Form, FormStats>
const FORMS: readonly Form[] = ['3-4-3', '3-5-2', '4-4-2', '4-3-3', '5-3-2', '5-4-1']
const CLASS: Record<'3' | '4' | '5', readonly [Form, Form]> = { '3': ['3-4-3', '3-5-2'], '4': ['4-4-2', '4-3-3'], '5': ['5-3-2', '5-4-1'] }
const runs = new Map<boolean, Run>()
const N = 200

function play(sharedAt1: boolean): Run {
  const cached = runs.get(sharedAt1)
  if (cached) return cached
  const knob = K.WM174 as unknown as { shared?: number }
  const before = knob.shared
  if (sharedAt1) knob.shared = 1
  try {
    const b = build('mat-162'), clubs = synthetic.league.clubIds
    const pairs: [ClubId, ClubId][] = Array.from({ length: 4 }, (_, i) => [clubs[2 * i + 1]!, clubs[2 * i + 2]!])
    const side = (k: ClubId, lineup: Lineup): C.MatchSide => ({ lineup, bench: C.pickBench(b.w, b.d, k, lineup, 0), tactics: NEUTRAL_TACTICS, ai: true })
    const out = {} as Run
    for (const f of FORMS) {
      const r: FormStats = { throwIns: [], possession: [], goalsFor: [], goalsAgainst: [] }
      for (const [a, away] of pairs) {
        const la = formationLineup(b.w, b.d, a, f, { rotation: false })
        const lb = b.lineups[away]!
        for (let i = 0; i < N; i++) {
          const aHome = i % 2 === 0
          const m = C.openMatch({
            seed: 'mat-162', season: b.w.season, fixture: { index: i, matchday: 2, homeId: aHome ? a : away, awayId: aHome ? away : a },
            competition: 0, neutral: false, big: false,
            home: aHome ? side(a, la) : side(away, lb), away: aHome ? side(away, lb) : side(a, la),
            means: b.means, derived: b.d, world: b.w,
          })
          finishMatch(m)
          const s = aHome ? 0 : 1
          r.throwIns.push(m.counts.throwIns ?? 0)
          r.possession.push(m.sides[s].held / (m.sides[0].held + m.sides[1].held))
          r.goalsFor.push(m.sides[s].goals)
          r.goalsAgainst.push(m.sides[1 - s].goals)
        }
      }
      out[f] = r
    }
    runs.set(sharedAt1, out)
    return out
  } finally {
    if (sharedAt1) {
      if (before === undefined) delete knob.shared
      else knob.shared = before
    }
  }
}

const meanSe = (xs: readonly number[]) => {
  const mean = xs.reduce((t, x) => t + x, 0) / xs.length
  const se = Math.sqrt(xs.reduce((t, x) => t + (x - mean) ** 2, 0) / (xs.length - 1) / xs.length)
  return { mean, se }
}

const classGap = (run: Run, measure: Measure, defenders: '3' | '5') => {
  const cls = (nd: '3' | '4' | '5') => {
    const x = meanSe(run[CLASS[nd][0]][measure]), y = meanSe(run[CLASS[nd][1]][measure])
    return { mean: (x.mean + y.mean) / 2, variance: (x.se ** 2 + y.se ** 2) / 4 }
  }
  const target = cls(defenders), base = cls('4')
  return { gap: 100 * (target.mean / base.mean - 1), se: 100 * Math.sqrt(target.variance + base.variance) / base.mean }
}

export const rows: RowExecutors = {
  'MAT-160'() {
    const b = build('mat-160')
    for (let l = 1; l <= 5; l++) {
      const k = l - 1, keep = WM152.keep[k], q = 1 - keep
      const lost = [true, false].map((centre) => ({ centre, r: C.lostRates(l, 1, null, centre) }))
      for (const { centre, r } of lost) {
        const fac = (centre ? WM174.centre : WM174.wide)[k], tag = `line ${l} ${centre ? 'centre' : 'wide'}`
        close(r[0], WM168.b[k] * WM168.scale / q, `foul lost ${tag}`)
        close(r[1] - r[0], WM176.o[k] * WM176.scale / q, `offside ${tag}`)
        close(r[2] - r[1], WM174.t2[k] * WM174.scale * fac / q, `throw-in lost ${tag}`)
        close(r[3] - r[2], WM175.k2[k] * WM175.kScale / q, `corner lost ${tag}`)
        close(r[4] - r[3], WM175.g[k] * WM175.gScale / q, `goal kick lost ${tag}`)
      }
      const [lc, lw] = lost.map((x) => x.r)
      close(lc[0], lw[0], `line ${l}: foul same in both lanes`)
      close(lc[1] - lc[0], lw[1] - lw[0], `line ${l}: offside same in both lanes`)
      close(lc[3] - lc[2], lw[3] - lw[2], `line ${l}: corner same in both lanes`)
      close(lc[4] - lc[3], lw[4] - lw[3], `line ${l}: goal kick same in both lanes`)
    }
    const m = C.openMatch(b.ctx())
    for (const slot of ['LDF', 'CMF', 'RAM'] as const) {
      const z = C.zoneOf(slot), l = line(z), S = m.sides[0], O = m.sides[1], i = S.cover[z][0], j = O.cover[C.FACE[z]][0], a = S.xi[i]!
      for (const want of [true, false]) {
        m.ball = 0; m.zone = z; m.pend = 0; m.counts = {}; m.thrown = -1; m.dead = false; m.crng = null
        const [, f] = C.throwFactors(m, i, j), pt = C.lostRates(l, a.foulMult, null, lane(z) === 1, f)[2]
        script(m, [...coverDraws(m), 0.999999, 0.99, 0.99, pt + (want ? -EPS : EPS)])
        C.action(m)
        assert.equal(m.ball, 1, `${slot}, u ${want ? 'below' : 'above'} pt: the other side has the ball`)
        assert.equal(m.counts.throwIns, want ? 1 : undefined, `${slot}, u ${want ? 'below' : 'above'} pt: throw-in`)
      }
    }
    const c = [0.317, 0.300, 0.436, 0.287, 0.257], s = [0.256, 0.123, 0.158, 0.070, 0.035]
    for (let k = 0; k < 5; k++) {
      const T = c[k] * WM174.centre[k] + (1 - c[k]) * WM174.wide[k]
      close(T, 1, `line ${k + 1}: the lane factors keep the total`, 0.001)
      close(c[k] * WM174.centre[k] / T, s[k], `line ${k + 1}: the centre share of the throw-ins`, 0.001)
    }
  },

  'MAT-161'() {
    const f = (bb: number, z: number) => Math.exp(bb * z - bb * bb / 2)
    const size = (cause: string, out: boolean): { p?: number; c?: number; d?: number; i?: number } =>
      ['ground', 'high', 'cross', 'header'].includes(cause) ? (out ? WM209.passOut : WM209.taken) : (WM209 as unknown as Record<string, { p?: number; c?: number; d?: number; i?: number }>)[cause]
    const zz = { p: 0.7, c: -1.1, d: 0.4, i: 1.3 }
    const outCentre = WM209.outCentre as Record<string, readonly number[]>, outWide = WM209.outWide as Record<string, readonly number[]>
    assert.deepEqual(Object.keys(outCentre), C.CAUSES.out)
    assert.deepEqual(Object.keys(outWide), C.CAUSES.out)
    for (let l = 1; l <= 5; l++) for (const pr of [1, 3, 5]) {
      for (const row of [undefined, 'centre', 'wide'] as const) {
        const tab = (row ? (row === 'centre' ? outCentre : outWide) : WM209.out) as Record<string, readonly number[]>
        const w = row ? C.causeWeights(true, l, zz, pr, row) : C.causeWeights(true, l, zz, pr)
        assert.equal(w.length, Object.keys(tab).length, `${row ?? 'C2'} line ${l} press ${pr}: weights`)
        Object.keys(tab).forEach((cause, k) => {
          const bb = size(cause, true)
          close(w[k], tab[cause][l - 1] * f(bb.p ?? 0, zz.p) * f(bb.c ?? 0, zz.c) * f(bb.d ?? 0, zz.d) * f(bb.i ?? 0, zz.i) * (cause === 'high' ? WM208.high[pr - 1] : 1),
            `${row ?? 'C2'} line ${l} ${cause} press ${pr}`, 1e-12)
        })
      }
    }
    const b = build('mat-161'), c = b.ctx(); c.away = { ...c.away, tactics: { ...NEUTRAL_TACTICS, pressing: 5 } }
    const m = C.openMatch(c), S = m.sides[0], O = m.sides[1]
    m.minute = 17; m.plus = 0; C.startMinute(m)
    const cs = stream(c.seed, 'cause', c.season, c.fixture.index, 17, 0)
    m.rng = { next: () => { throw new Error('a cause drew from the match stream') } } as unknown as Rng
    for (const row of ['centre', 'wide'] as const) for (let l = 1; l <= 5; l++) {
      const z = (l - 1) * 3 + 1, i = S.cover[z][0], j = O.cover[C.FACE[z]][0]
      const w = C.causeWeights(true, l, { p: S.z.pass[i], c: S.z.carry[i], d: O.z.defend[j], i: O.z.intercept[j] }, 5, row)
      let u = cs.next() * w.reduce((t, x) => t + x, 0), k = 0
      while (k < w.length - 1 && u >= w[k]) u -= w[k++]
      const want = C.CAUSES.out[k], before = m.counts[`out${l}-${want}`] ?? 0
      assert.equal(C.lossCause(m, 0, l, i, j, true, row), want, `line ${l} ${row}`)
      assert.equal(m.counts[`out${l}-${want}`], before + 1, `line ${l} ${row}: counted`)
    }
    const ctx = b.ctx()
    for (let l = 1; l <= 5; l++) {
      const zc = (l - 1) * 3 + 1
      const probe = C.openMatch(ctx), P = probe.sides[0]
      const pr = C.lostRates(l, P.xi[P.cover[zc][0]]!.foulMult, null, true)
      const run = (z: number, row: 'centre' | 'wide' | undefined, kind: 'throw' | 'corner' | 'goalKick') => {
        const g = C.openMatch(ctx), G = g.sides[0], H = g.sides[1]
        g.minute = 17; g.plus = 0; g.crng = null
        g.ball = 0; g.zone = z; g.pend = 0; g.counts = {}
        const i = G.cover[z][0], j = H.cover[C.FACE[z]][0], a = G.xi[i]!
        const [, f] = C.throwFactors(g, i, j)
        const rates = C.lostRates(l, a.foulMult, null, lane(z) === 1, f)
        const u = kind === 'throw' ? (rates[1] + rates[2]) / 2 : kind === 'corner' ? (rates[2] + rates[3]) / 2 : (rates[3] + rates[4]) / 2
        const z0 = { p: G.z.pass[i], c: G.z.carry[i], d: H.z.defend[j], i: H.z.intercept[j] }, press = NEUTRAL_TACTICS.pressing
        script(g, [...coverDraws(g), 0.999999, 0.99, 0.99, u])
        C.action(g)
        const w = row ? C.causeWeights(true, l, z0, press, row) : C.causeWeights(true, l, z0, press)
        const cs0 = stream(c.seed, 'cause', c.season, c.fixture.index, 17, 0)
        let x = cs0.next() * w.reduce((t, v) => t + v, 0), k = 0
        while (k < w.length - 1 && x >= w[k]) x -= w[k++]
        const want = C.CAUSES.out[k]
        const keys = Object.keys(g.counts).filter((q) => q.startsWith(`out${l}-`))
        assert.deepEqual(keys, [`out${l}-${want}`], `line ${l} ${kind} ${row ?? 'C2'}: the cause`)
        assert.equal(g.counts[`out${l}-${want}`], 1, `line ${l} ${kind} ${row ?? 'C2'}: counted`)
      }
      run(zc, 'centre', 'throw')
      run((l - 1) * 3, 'wide', 'throw')
      if (pr[3] > pr[2]) run(zc, undefined, 'corner')
      if (pr[4] > pr[3]) run(zc, undefined, 'goalKick')
    }
  },

  'MAT-162'() {
    const run = play(false)
    for (const [nd, target, wySe] of [['3', -1.6, 1.2], ['5', 0.6, 1.0]] as const) {
      const { gap, se } = classGap(run, 'throwIns', nd)
      const bound = 2 * Math.sqrt(wySe ** 2 + se ** 2)
      assert.ok(Math.abs(gap - target) <= bound,
        `${nd}-defender throw-ins gap to 4 defenders: ${gap.toFixed(2)}% ± ${se.toFixed(2)}%, bound ${target}% ± ${bound.toFixed(2)}% (2 × √(Wyscout se² + row se²))`)
    }
  },

  'MAT-163'() {
    const cur = play(false), shared = play(true)
    const g0 = classGap(cur, 'throwIns', '5'), g1 = classGap(shared, 'throwIns', '5')
    assert.ok(g1.gap - g0.gap >= 10,
      `5-defender throw-ins gap to 4 defenders: shared 1 ${g1.gap.toFixed(2)}% vs current ${g0.gap.toFixed(2)}%, need at least +10 points`)
    const measures: [Measure, string][] = [['possession', 'possession share'], ['goalsFor', 'goals scored'], ['goalsAgainst', 'goals conceded']]
    for (const f of FORMS) for (const [m, label] of measures) {
      const a = meanSe(cur[f][m]), b = meanSe(shared[f][m])
      const diff = Math.abs(a.mean - b.mean), limit = 3 * Math.sqrt(a.se ** 2 + b.se ** 2)
      assert.ok(diff <= limit,
        `${f} ${label} a match: current ${a.mean.toFixed(3)} vs shared 1 ${b.mean.toFixed(3)}, diff ${diff.toFixed(3)} > 3 se ${limit.toFixed(3)}`)
    }
  },
}
