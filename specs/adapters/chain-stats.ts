// Executes specs/chain-stats.tsv against packages/engine/src/chain.ts: the match's statistics, the passes and take-ons drawn
// from a stream of their own (WM-212) and the log of every action. It reuses the helpers of the chain area's adapter; expected values
// are recomputed from WM-212's numbers and constants.ts, and scripted streams of statistics fix the draws a row needs.
import assert from 'node:assert/strict'

import { NEUTRAL_TACTICS, WM153, WM207, WM212, WM221, stream, type SliderLevel } from '../../packages/engine/src/index.ts'
import * as C from '../../packages/engine/src/chain.ts'
import type { Rng } from '../../packages/engine/src/rng.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { GKZ, build, close, cur, sig } from './chain.ts'

const logit = (p: number) => Math.log(p / (1 - p))
// WM-212 written out: a short pass, a long pass and a take-on.
const shortP = (own: number, opp: number) => sig(logit(WM212.shortOk) + WM212.fit.short + own - opp)
const longP = (own: number, opp: number) => sig(logit(WM212.longOk) + WM212.fit.long + own - opp)
const takeP = (own: number, opp: number, term = 0) => sig(logit(WM212.takeOnOk) + WM212.fit.takeOn + WM221.takeOn * term + own - opp)
// WM-221 written out: the factor of a side's team term on its passes.
const factor = (term: number) => WM221.scale * (1 + WM221.slope * Math.max(0, term))
const EPS = 1e-9

// A scripted stream of statistics: the listed Poisson counts (their rates kept in `rates`), then the listed uniforms, then `rest`.
function scriptStats(m: C.MatchState, counts: number[], us: number[] = [], rest = 0, rates: number[] = []): void {
  const k = [...counts], q = [...us]
  m.srng = { poisson: (lam: number) => { rates.push(lam); return k.shift()! }, next: () => (q.length ? q.shift()! : rest) } as unknown as Rng
}
// One match minute by minute to 90' and its added time; `srng` sets each minute's stream of statistics.
function playThrough(m: C.MatchState, srng?: (m: C.MatchState) => Rng): C.MatchState {
  for (;;) {
    if (m.plus < m.pending) m.plus++
    else if (m.minute < 90) { m.minute++; m.plus = 0; m.pending = 0 }
    else break
    C.startMinute(m)
    if (srng) m.srng = srng(m)
    C.playMinute(m)
  }
  return m
}
// The draw that picks index k of a list of `len` evenly, and none when the list has one entry.
const even = (k: number, len: number) => (len > 1 ? [(k + 0.5) / len] : [])

export const rows: RowExecutors = {
  'MAT-080'() {
    const b = build('mat-080')
    const plain = playThrough(C.openMatch(b.ctx()))
    const keyed = playThrough(C.openMatch(b.ctx()), (m) => stream(m.ctx.seed, 'stats', m.ctx.season, m.ctx.fixture.index, m.minute, m.plus))
    const other = playThrough(C.openMatch(b.ctx()), (m) => stream('another', 'stats', m.minute, m.plus))
    const passes = (m: C.MatchState) => m.sides.map((S) => [S.passes, S.passesOk, S.longPasses, S.longPassesOk, S.takeOns, S.takeOnsWon])
    assert.ok(plain.sides[0].passes > 0 && plain.sides[1].takeOns > 0, 'the match has passes and take-ons')
    assert.deepEqual(passes(keyed), passes(plain), 'the minute\'s stream is stream(seed, \'stats\', season, fixture, minute, plus)')
    assert.notDeepEqual(passes(other), passes(plain), 'another stream, other passes and take-ons')
    assert.deepEqual(other.goals, plain.goals); assert.deepEqual(other.cards, plain.cards)
    assert.deepEqual(other.subs, plain.subs); assert.deepEqual(other.injured, plain.injured)
    assert.deepEqual(other.counts, plain.counts, 'every event count')
    const play = (m: C.MatchState) => m.sides.map((S) => [S.goals, S.shots, S.onTarget, S.woodwork, S.held, S.blocked, S.saves, S.corners, S.fouls, S.yellows, S.reds, S.offsides])
    assert.deepEqual(play(other), play(plain), 'the statistics of the play')
  },

  'MAT-081'() {
    const b = build('mat-081'), m = C.openMatch(b.ctx())
    // The means over the outfield clones of every lineup: in 4-4-2 the keeper is starter 0.
    const outfield = Object.values(b.lineups).flatMap((l) => l.starters.slice(1))
    const mean = (attr: 'shortPassing' | 'longPassing' | 'anticipation' | 'dribbling' | 'tackling') => outfield.reduce((t, id) => t + cur(b.d, id, attr), 0) / outfield.length
    const means = { shortPassing: mean('shortPassing'), longPassing: mean('longPassing'), anticipation: mean('anticipation'), dribbling: mean('dribbling'), tackling: mean('tackling') }
    for (const S of m.sides) S.xi.forEach((a, i) => {
      if (!a) return
      const term = (attr: keyof typeof means) => Math.log(cur(b.d, a.id, attr) / means[attr])
      close(S.sp[i], term('shortPassing'), `${a.slot} shortPassing`); close(S.lp[i], term('longPassing'), `${a.slot} longPassing`)
      close(S.an[i], term('anticipation'), `${a.slot} anticipation`); close(S.dr[i], term('dribbling'), `${a.slot} dribbling`)
      close(S.tk[i], term('tackling'), `${a.slot} tackling`)
      assert.equal(S.dw[i], a.slot === 'GK' ? 0 : cur(b.d, a.id, 'dribbling'), `${a.slot} weight as a dribbler`)
    })
    assert.deepEqual([WM212.shortOk, WM212.longOk, WM212.takeOnOk], [0.860, 0.559, 0.601])
    assert.deepEqual(WM212.fit, { short: 1.379, long: 0.317, takeOn: 0.122 })
    for (const own of [-0.3, 0, 0.2]) for (const opp of [-0.1, 0, 0.4]) {
      close(C.passOkP(false, own, opp), shortP(own, opp), `short ${own} ${opp}`, 1e-15)
      close(C.passOkP(true, own, opp), longP(own, opp), `long ${own} ${opp}`, 1e-15)
      close(C.takeOnP(own, opp), takeP(own, opp), `take-on ${own} ${opp}`, 1e-15)
    }
  },

  'MAT-082'() {
    const b = build('mat-082'), z = C.zoneOf('CMF')
    assert.deepEqual([...WM207.passRate], [1.147, 1.055, 1, 0.962, 0.910])
    for (let style = 1; style <= 5; style++) {
      const ctx = b.ctx()
      ctx.home = { ...ctx.home, tactics: { ...NEUTRAL_TACTICS, passingStyle: style as SliderLevel } }
      const m = C.openMatch(ctx), rates: number[] = []
      scriptStats(m, [0, 0], [], 0, rates)
      C.playStats(m, 0, z, 6, 6, false)
      close(rates[0], (WM212.passes / WM153.actions) * WM207.passRate[style - 1] * factor(m.sides[0].to + m.sides[0].tr), `passes at style ${style}`)
      close(rates[1], WM212.takeOns / WM153.actions, `take-ons at style ${style}`)
    }
    assert.deepEqual([WM212.passes, WM212.takeOns, WM153.actions, WM212.long], [9.03, 0.290, 3, 0.106])
    // The kind: long below 0.106.
    for (const [u, long] of [[WM212.long - EPS, 1], [WM212.long + EPS, 0]]) {
      const m = C.openMatch(b.ctx())
      scriptStats(m, [1, 0], [u])
      C.playStats(m, 0, z, 6, 6, false)
      assert.equal(m.sides[0].longPasses, long, `kind draw ${u}`)
    }
    // Every uniform 0: each pass is long and each pass and take-on with a success draw succeeds, unless it is the last of an action lost.
    for (const [n, t, lost, last, want] of [
      [3, 0, false, null, [3, 3, 0, 0]], [0, 2, false, null, [0, 0, 2, 2]], [2, 2, false, null, [2, 2, 2, 2]],
      [3, 0, true, null, [3, 2, 0, 0]], [0, 2, true, null, [0, 0, 2, 1]], [0, 0, true, null, [0, 0, 0, 0]],
      [2, 2, true, 0.49, [2, 2, 2, 1]], [2, 2, true, 0.51, [2, 1, 2, 2]],
    ] as [number, number, boolean, number | null, number[]][]) {
      const m = C.openMatch(b.ctx()), S = m.sides[0]
      scriptStats(m, [n, t], last === null ? [] : [last])
      C.playStats(m, 0, z, 6, 6, lost)
      assert.deepEqual([S.passes, S.passesOk, S.takeOns, S.takeOnsWon], want, `${n} passes, ${t} take-ons, lost ${lost}, last draw ${last}`)
      assert.equal(S.longPasses, n, 'every pass long at a kind draw of 0')
      const O = m.sides[1]
      assert.deepEqual([O.passes, O.passesOk, O.takeOns, O.takeOnsWon], [0, 0, 0, 0], 'the other side counts nothing')
    }
  },

  'MAT-083'() {
    const b = build('mat-083'), z = C.zoneOf('CMF')
    // One short pass (kind draw 0.5), completed on a draw just below p and failed just above it.
    const pass = (i: number, j: number, zz: number, pick: number[], p: number, what: string) => {
      for (const [u, ok] of [[p - EPS, 1], [p + EPS, 0]]) {
        const m = C.openMatch(b.ctx())
        scriptStats(m, [1, 0], [...pick, 0.5, u])
        C.playStats(m, 0, zz, i, j, false)
        assert.deepEqual([m.sides[0].passes, m.sides[0].longPasses, m.sides[0].passesOk], [1, 0, ok], `${what}, draw ${u}`)
      }
    }
    const m = C.openMatch(b.ctx()), [S, O] = m.sides
    pass(6, 6, z, [], shortP(S.sp[6], O.an[6]), 'the contest\'s clones')
    const own = S.cover[z], opp = O.cover[C.FACE[z]]
    own.forEach((i, k) => opp.forEach((j, q) => pass(-1, -1, z, [...even(k, own.length), ...even(q, opp.length)], shortP(S.sp[i], O.an[j]), `no contest: ${S.xi[i]!.slot} against ${O.xi[j]!.slot}`)))
    pass(-1, -1, GKZ, [], shortP(S.sp[0], 0), 'the goalkeeper state')
    // One take-on by each outfield clone: the dribbler's draw in the middle of his share of the dribbling on the pitch.
    const w = S.xi.map((a) => (a && a.slot !== 'GK' ? cur(b.d, a.id, 'dribbling') : 0)), tot = w.reduce((x, y) => x + y, 0)
    assert.equal(w[0], 0)
    let edge = 0
    w.forEach((x, d) => {
      if (!x) return
      const ud = (edge + x / 2) / tot, cover = O.cover[C.FACE[C.zoneOf(S.slots[d])]]
      edge += x
      cover.forEach((o, q) => {
        const p = takeP(S.dr[d], O.tk[o], S.to + S.tr)
        for (const [u, won] of [[p - EPS, 1], [p + EPS, 0]]) {
          const t = C.openMatch(b.ctx())
          scriptStats(t, [0, 1], [ud, ...even(q, cover.length), u])
          C.playStats(t, 0, z, 6, 6, false)
          assert.deepEqual([t.sides[0].takeOns, t.sides[0].takeOnsWon], [1, won], `${S.slots[d]} against ${O.xi[o]!.slot}, draw ${u}`)
        }
      })
    })
  },

  'MAT-084'() {
    const b = build('mat-084')
    for (let f = 0; f < 20; f++) {
      const m = C.openMatch(b.ctx({ index: f }))
      C.advanceMatch(m, 90)
      const N = (k: string) => m.counts[k] ?? 0, st = m.sides.map(C.sideStats)
      assert.equal(C.STATS.length, 20)   // the counter-attacks started (WM-302) come last
      assert.equal(m.log.length, m.acts * (2 + 2 * 20), 'a row an action')
      assert.deepEqual(C.statsAfter(m, m.acts), { minute: m.minute, plus: m.plus, home: st[0], away: st[1] }, 'the last action is the end of the match')
      assert.deepEqual(Object.values(C.statsAfter(m, 0).home), C.STATS.map(() => 0))
      assert.deepEqual(Object.values(C.statsAfter(m, 0).away), C.STATS.map(() => 0))
      assert.throws(() => C.statsAfter(m, m.acts + 1), RangeError)
      assert.equal(st[0].possession + st[1].possession, m.acts, 'every action is a side\'s possession')
      assert.equal(st[0].corners + st[1].corners, N('corners')); assert.equal(st[0].fouls + st[1].fouls, N('fouls'))
      assert.equal(st[0].offsides + st[1].offsides, N('offsides')); assert.equal(st[0].blocked + st[1].blocked, N('freeKickBlocked'))
      assert.equal(st[0].yellows + st[1].yellows, N('yellows') + N('secondYellows'))
      assert.equal(st[0].reds + st[1].reds, N('reds') + N('secondYellows'))
      m.sides.forEach((S, s) => {
        const x = st[s], o = m.sides[1 - s]
        assert.equal(x.goals, m.goals.filter((g) => g.side === s).length)
        assert.equal(x.possession, S.held)
        assert.equal(x.saves, o.onTarget - o.goals, 'a shot on target not scored is saved')
        assert.equal(x.shots, x.onTarget + x.offTarget + x.blocked)
      })
      let prev = C.statsAfter(m, 0)
      for (let k = 1; k <= m.acts; k++) {
        const r = C.statsAfter(m, k)
        assert.ok(r.minute > prev.minute || (r.minute === prev.minute && r.plus >= prev.plus), `action ${k}: the clock`)
        for (const key of C.STATS) assert.ok(r.home[key] >= prev.home[key] && r.away[key] >= prev.away[key], `action ${k}: ${key} never falls`)
        prev = r
      }
    }
  },
  'MAT-085'() {
    const b = build('mat-085'), z = C.zoneOf('CMF')
    assert.deepEqual(WM221, { scale: 0.914, slope: 2.9, takeOn: -1.03 }, 'WM-221')
    // The side's term set on its two parts, the opponent's on its own; the rates playStats draws from.
    const set = (m: C.MatchState, to: number, tr: number, opp: number) => {
      m.sides[0].to = to; m.sides[0].tr = tr; m.sides[1].to = opp; m.sides[1].tr = 0
    }
    const rates = (to: number, tr: number, opp: number) => {
      const m = C.openMatch(b.ctx()), out: number[] = []
      set(m, to, tr, opp); scriptStats(m, [0, 0], [], 0, out)
      C.playStats(m, 0, z, 6, 6, false)
      return out
    }
    for (const term of [-0.2, 0, 0.05, 0.085, 0.3]) for (const [to, tr] of [[term, 0], [0, term], [term / 2, term / 2]]) for (const opp of [0.1, 0.4]) {
      const [p, t] = rates(to, tr, opp)
      close(p, (9.03 / 3) * 0.914 * (1 + 2.9 * Math.max(0, term)), `passes at term ${term} (${to} + ${tr}), opponent ${opp}`)
      close(t, 0.290 / 3, `take-ons at term ${term} (${to} + ${tr}), opponent ${opp}`)
    }
    const lo = 3 * rates(0.001, 0, 0.1)[0], hi = 3 * rates(0.085, 0, 0.1)[0]
    close(lo, 8.28, 'the weakest fifth', 0.005); close(hi, 10.29, 'the strongest fifth', 0.005)
    assert.ok(hi / lo > 9.7 / 8.7 && hi / lo < 10.7 / 8.1, `ratio ${hi / lo} inside Wyscout's`)
    // One take-on by the first outfield clone against the first clone covering the zone facing his, won just below p and lost just above.
    for (const term of [-0.2, 0, 0.3]) for (const opp of [0.1, 0.4]) {
      const m0 = C.openMatch(b.ctx()), [S, O] = m0.sides
      const d = S.xi.findIndex((a, i) => a !== null && S.dw[i] > 0), cover = O.cover[C.FACE[C.zoneOf(S.slots[d])]], o = cover[0]
      const p = sig(logit(0.601) + 0.122 - 1.03 * term + S.dr[d] - O.tk[o])
      for (const [u, won] of [[p - EPS, 1], [p + EPS, 0]]) {
        const m = C.openMatch(b.ctx())
        set(m, term, 0, opp); scriptStats(m, [0, 1], [1e-12, ...even(0, cover.length), u])
        C.playStats(m, 0, z, 6, 6, false)
        assert.deepEqual([m.sides[0].takeOns, m.sides[0].takeOnsWon], [1, won], `term ${term}, opponent ${opp}, draw ${u}`)
      }
    }
  },
}
