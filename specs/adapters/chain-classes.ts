// Executes specs/chain-classes.tsv against packages/engine/src/chain.ts: a clone's class on the pitch and the minute's stream of
// who (WM-210), the clone caught offside and the action after a throw-in (WM-176), the thrower (WM-174), the kick-off's first action
// (WM-157) and the bench for a defender's slot (WM-162), DEC-66; where a class's moves back go and the next clone in control (WM-211), DEC-68;
// the moves a player plays only by mistake (WM-247). It reuses the helpers of the chain area's adapter; expected
// values are recomputed from the WM rows and constants.ts, and scripted streams fix the draws a row needs.
import assert from 'node:assert/strict'

import { ATTR_INDEX, PRIORS, WM157, WM173, WM174, WM176, WM177, WM205, WM206, WM207, WM208, WM211, WM247, stream, type CloneId, type MatchClone } from '../../packages/engine/src/index.ts'
import * as C from '../../packages/engine/src/chain.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { OUT_CLASSES, build, byClass, close, coverDraws, cur, lane, line, script, scriptWho } from './chain.ts'

// WM-210 written out: the class of a clone from its slot and its DNA role.
const classWanted = (a: MatchClone) => (a.slot === 'GK' || a.role === 'P' ? 'GK' : a.role === 'D' ? (a.slot[0] === 'C' ? 'CB' : 'FB') : a.role === 'M' ? 'MF' : 'FW')

export const rows: RowExecutors = {
  'MAT-074'() {
    const b = build('mat-074'), m = C.openMatch(b.ctx())
    for (const S of m.sides) for (const a of S.xi) assert.equal(C.classOf(a!), classWanted(a!), `${a!.slot}, role ${a!.role}`)
    const S = m.sides[0]
    for (const r of ['D', 'M', 'F'] as const) {
      const a = S.xi.find((x) => x && x.slot !== 'GK' && x.role === r)
      assert.ok(a, `a clone of role ${r} on the pitch`)
      for (const slot of ['LDF', 'CDF', 'RDM', 'CDM'] as const) assert.equal(C.classOf({ ...a, slot }), classWanted({ ...a, slot }), `role ${r} in ${slot}`)
    }
    // A penalty's taker with no list: the class from the first uniform of the minute's stream of who, then the best on composure.
    const c = C.openMatch(b.ctx()), e = C.openMatch(b.ctx()), T = c.sides[0], by = byClass(T)
    const u = stream(c.ctx.seed, 'who', c.ctx.season, c.ctx.fixture.index, c.minute, c.plus).next()
    const w: number[] = OUT_CLASSES.map((cl, k) => (by[k].length ? WM173.share.penalty[cl] : 0))
    let x = u * w.reduce((t, v) => t + v, 0), k = -1
    for (let q = 0; q < 4; q++) if (w[q] > 0) { k = q; if (x < w[q]) break; x -= w[q] }
    let best = -1
    for (const i of by[k]) {
      const v = cur(b.d, T.xi[i]!.id, 'composure'), bv = best < 0 ? -1 : cur(b.d, T.xi[best]!.id, 'composure')
      if (v > bv || (v === bv && T.xi[i]!.id < T.xi[best]!.id)) best = i
    }
    assert.equal(C.taker(c, T, 'penalty'), best, 'the penalty taker')
    assert.equal(c.rng.next(), e.rng.next(), 'the match stream is where it was')
  },

  'MAT-075'() {
    const b = build('mat-075'), m = C.openMatch(b.ctx()), S = m.sides[0], from = C.zoneOf('LAM')
    for (const r of ['F', 'M'] as const) {
      const passer = S.xi.findIndex((a) => a && a.slot !== 'GK' && a.role === r), by = byClass(S, passer)
      assert.ok(passer > 0, `a clone of role ${r} in control`)
      const w: number[] = OUT_CLASSES.map((c, k) => (by[k].length ? WM176.caught[c] : 0)), total = w.reduce((t, v) => t + v, 0)
      let before = 0
      w.forEach((wk, k) => {
        if (wk <= 0) return
        const u = (before + wk / 2) / total
        before += wk
        by[k].forEach((i, j) => {
          scriptWho(m, [u, (j + 0.5) / by[k].length]); script(m, [0.5])
          const got = C.offside(m, 0, from, passer)
          assert.equal(got, i, `${r} in control: ${OUT_CLASSES[k]}, clone ${j + 1} of ${by[k].length}`)
          assert.ok(got !== passer && S.xi[got]!.slot !== 'GK')
        })
      })
    }
    assert.deepEqual(WM176.caught, { CB: 4.8, FB: 6.6, MF: 22.2, FW: 66.0 })
    // A contest lost in CFW on a draw in the offside range: no throw-in, the side's own throw-in, the other side's.
    for (const thrown of [-1, 0, 1] as const) {
      const g = C.openMatch(b.ctx())
      g.ball = 0; g.zone = C.zoneOf('CFW'); g.thrown = thrown
      const i = g.sides[0].cover[g.zone][0], j = g.sides[1].cover[C.FACE[g.zone]][0], a = g.sides[0].xi[i]!
      const [, f] = C.throwFactors(g, i, j), rates = C.lostRates(5, a.foulMult, null, lane(g.zone) === 1, f)
      script(g, [...coverDraws(g), 0.9999, 0.99, 0.99, (rates[0] + rates[1]) / 2, 0.5])
      C.action(g)
      const own = thrown === 0
      assert.equal(g.counts.offsides ?? 0, own ? 0 : 1, `thrown ${thrown}: offside`)
      assert.equal(g.counts.offsideAfterThrow ?? 0, own ? 1 : 0, `thrown ${thrown}: a loss after a throw-in`)
      assert.equal(g.ball, 1)
      assert.equal(g.thrown, -1, 'the mark lasts one action')
    }
  },

  'MAT-076'() {
    const b = build('mat-076'), T = WM174.taker, thirds = [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2]]
    for (let l = 1; l <= 5; l++) for (const c of OUT_CLASSES) close(C.throwShares(l)[c], (T[thirds[l - 1][0]][c] + T[thirds[l - 1][1]][c]) / 2, `line ${l}, ${c}`)
    const m = C.openMatch(b.ctx()), S = m.sides[0]
    const far = (i: number, z: number) => { const y = C.zoneOf(S.slots[i]); return 2 * Math.abs(lane(y) - lane(z)) + Math.abs(line(y) - line(z)) }
    const check = (tag: string) => {
      for (const z of [C.zoneOf('LDF'), C.zoneOf('RMF'), C.zoneOf('RAM'), C.zoneOf('LFW')]) {
        const sh = C.throwShares(line(z)), by = byClass(S), total = OUT_CLASSES.reduce((t, c) => t + sh[c], 0)
        const outfield = S.xi.flatMap((a, i) => (a && a.slot !== 'GK' ? [i] : []))
        let before = 0
        OUT_CLASSES.forEach((c, k) => {
          const u = (before + sh[c] / 2) / total
          before += sh[c]
          const pool = by[k].length ? by[k] : outfield, d = Math.min(...pool.map((i) => far(i, z))), near = pool.filter((i) => far(i, z) === d)
          near.forEach((i, j) => { scriptWho(m, [u, (j + 0.5) / near.length]); assert.equal(C.thrower(m, 0, z), i, `${tag}: ${c} at zone ${z}`) })
        })
      }
    }
    check('the whole side')
    for (let i = 0; i < S.xi.length; i++) if (S.xi[i] && C.classOf(S.xi[i]!) === 'FB') C.substitute(m, 0, i, null, 'red')
    assert.equal(byClass(S)[OUT_CLASSES.indexOf('FB')].length, 0)
    check('no full-back on the pitch')
    // The throw-in returns its thrower, drawn at the zone it is taken from, and marks the side's next action.
    script(m, [0.5, 0.5]); scriptWho(m, [0.3, 0.5])
    const k = C.throwIn(m, 0, C.zoneOf('LMF'), true)
    assert.equal(m.thrown, 0)
    scriptWho(m, [0.3, 0.5])
    assert.equal(C.thrower(m, 0, m.zone), k)
  },

  'MAT-077'() {
    const b = build('mat-077'), z = C.zoneOf('CMF')
    const fresh = () => { const m = C.openMatch(b.ctx()); C.kickOff(m, 0); return m }
    const probe = fresh()
    assert.deepEqual([probe.ball, probe.zone, probe.koSide, probe.koAct], [0, z, 0, probe.acts + 1])
    const sp = WM177.p * probe.tempo * C.clockFactor(probe.minute, probe.plus)
    for (const [nth, p] of [[1, sp * WM157.first], [2, sp]] as const) for (const [x, shot] of [[-1e-7, 1], [1e-7, 0]] as const) {
      const m = fresh()
      if (nth === 2) { m.acts = m.koAct; m.ball = 0; m.zone = z }   // the kick-off's first action is played
      script(m, [...coverDraws(m), 0, 0.99, 0.99, 0.9999, p + x, 0.5, 0.5, 0.5])
      C.action(m)
      assert.equal(m.sides[0].shots, shot, `action ${nth}, draw ${x > 0 ? 'above' : 'below'}`)
    }
    assert.equal(WM157.first, 0.066)
    // The home side kicks off at 1', the away side at 46'; after a goal, the side that conceded.
    const o = C.openMatch(b.ctx())
    assert.deepEqual([o.ball, o.zone, o.koSide, o.koAct], [0, z, 0, 1])
    let checked = 0
    for (let index = 0; index < 20 && !checked; index++) {
      const h = C.openMatch(b.ctx({ index }))
      C.advanceMatch(h, 45)
      const goals = h.goals.length, at = h.acts
      C.advanceMatch(h, 46, 0)
      if (h.goals.length > goals) continue
      assert.equal(h.koSide, 1, 'the away side kicks off at 46\'')
      assert.ok(h.koAct === at + 1 || h.koAct === -1)
      checked++
    }
    assert.equal(checked, 1)
    const g = C.openMatch(b.ctx())
    g.ball = 1; g.zone = C.zoneOf('CFW')
    script(g, [0, 0.999])
    C.finish(g, 1, 9, -1, g.zone, 1, 0, 'open')
    assert.equal(g.sides[1].goals, 1)
    assert.deepEqual([g.ball, g.zone, g.koSide, g.koAct], [0, z, 0, g.acts + 1])
  },

  'MAT-079'() {
    // WM-205…WM-208's weights written out, then WM-211's: below line l the DF line's entry × exp(b), rescaled to the total of the moves back.
    const factor = (b: number, z: number) => Math.exp(b * z - (b * b) / 2)
    const base = (l: number, p: number, pressed: boolean, style: number, press: number) => PRIORS.lineMove[l].map((w, nl) => {
      const dl = nl - l, k = style - 1, away = Math.exp(WM206.away * ((pressed ? 1 : 0) - WM206.share[l - 1]))
      const dir = dl >= 2 ? factor(WM205.up, p) * WM207.up2[k] * WM208.up2[press - 1] : dl === 1 ? factor(WM205.up, p) * WM207.up1[k]
        : dl === 0 ? factor(WM205.same, p) * WM207.same[k] : factor(WM205.down, p) * WM207.down[k]
      return w * dir * (Math.abs(dl) >= 2 ? away : 1)
    })
    const want = (l: number, p: number, pressed: boolean, style: number, press: number, b: number) => {
      const w0 = base(l, p, pressed, style, press)
      if (!b || l < 2) return w0
      const lifted = w0.map((x, nl) => (nl === 1 ? x * Math.exp(b) : x)), before = w0.slice(0, l).reduce((t, x) => t + x, 0)
      const after = lifted.slice(0, l).reduce((t, x) => t + x, 0)
      return lifted.map((x, nl) => (nl < l ? (x * before) / after : x))
    }
    assert.ok((WM211.back.FW ?? 0) > 0, 'the forward has a term')
    for (let l = 1; l <= 5; l++) for (const p of [-1, 0, 1]) for (const pressed of [false, true]) for (const [style, press] of [[1, 5], [3, 3], [5, 1]]) {
      for (const b of [0, WM211.back.FW!, -1]) {
        const got = C.passWeights(l, p, pressed, style, press, b), exp = want(l, p, pressed, style, press, b)
        exp.forEach((x, nl) => close(got[nl], x, `line ${l} → ${nl}, z ${p}, pressed ${pressed}, steps ${style}/${press}, term ${b}`))
      }
    }
    // A clone's term is his class's.
    const b = build('mat-079'), m = C.openMatch(b.ctx())
    for (const S of m.sides) S.xi.forEach((a, i) => { if (a) assert.equal(C.backTerm(S, i), WM211.back[classWanted(a)] ?? 0, `${a.slot}, role ${a.role}`) })
    // A move marks its clone; the side's next action counts the clone in control by class, or self, or GK in the goalkeeper state.
    const S = m.sides[0], O = m.sides[1], passTo = () => Object.fromEntries(Object.entries(m.counts).filter(([k]) => k.startsWith('passTo-')))
    for (let k = 0; k < S.xi.length; k++) {
      const a = S.xi[k]!, cls = classWanted(a)
      for (const zone of [C.zoneOf('RMF'), C.GKZ]) {
        m.ball = 0; m.zone = zone; m.pend = 0
        if (k > 0) {
          script(m, [0.999, 0.5, 0.5]); C.passBall(m, 0, C.zoneOf('CMF'), k, O.cover[C.FACE[C.zoneOf('CMF')]][0])
          assert.ok(m.passer === a && m.passCls === cls, `a move by ${a.slot} marks him`)
          m.ball = 0; m.zone = zone
        } else { m.passer = a; m.passCls = 'GK' }
        const before = passTo(), next = zone === C.GKZ ? 'GK' : S.cover[zone][0] === k ? 'self' : classWanted(S.xi[S.cover[zone][0]]!)
        script(m, zone === C.GKZ ? [] : coverDraws(m)); C.action(m)
        const key = `passTo-${cls}-${next}`, after = passTo()
        assert.equal((after[key] ?? 0) - (before[key] ?? 0), 1, `${a.slot} then ${zone === C.GKZ ? 'the goalkeeper state' : 'RMF'}: ${key}`)
        assert.equal(Object.values(after).reduce((t, x) => t + x, 0) - Object.values(before).reduce((t, x) => t + x, 0), 1)
      }
    }
    // The other side's move counts nothing on the side's action.
    const g = C.openMatch(b.ctx())
    g.ball = 0; g.zone = C.zoneOf('RMF'); g.passer = g.sides[1].xi[9]; g.passCls = 'FW'
    script(g, coverDraws(g)); C.action(g)
    assert.equal(Object.keys(g.counts).filter((k) => k.startsWith('passTo-')).length, 0)
    // The keeper's move out of the goalkeeper state marks him; one that keeps the state marks nobody.
    const h = C.openMatch(b.ctx()), H = h.sides[0]
    h.passer = null; script(h, [0]); C.keeperBall(h, H)
    assert.ok(h.passer === null && h.zone === C.GKZ)
    script(h, [0.999, 0.5]); C.keeperBall(h, H)
    assert.ok(h.passer === H.xi[0] && h.passCls === 'GK' && h.zone !== C.GKZ)
  },

  'MAT-078'() {
    const b = build('mat-078'), m = C.openMatch(b.ctx()), S = m.sides[0], role = (id: CloneId) => b.w.clones[id].role
    const all = [...S.bench], of = (r: string) => all.filter((id) => role(id) === r)
    assert.ok(of('D').length && of('M').length && of('F').length, 'a bench with each role')
    const cases: [CloneId[], CloneId[]][] = [[all, of('D')], [[...of('M'), ...of('F')], of('M')], [of('F'), []]]
    for (const [bench, want] of cases) {
      S.bench = [...bench]
      for (const slot of ['LDF', 'CDF', 'RDF'] as const) assert.deepEqual(C.benchFor(m, S, slot), want, `${slot}, bench ${bench.map(role).join('')}`)
      for (const slot of ['CDM', 'CMF', 'CFW'] as const) assert.deepEqual(C.benchFor(m, S, slot), S.bench, slot)
    }
    // An injured defender in LDF: the best of those clones comes on, and with none the side plays with 10.
    for (const [bench, want] of cases) {
      const g = C.openMatch(b.ctx()), T = g.sides[0], i = T.slots.indexOf('LDF')
      T.bench = [...bench]
      const best = C.bestBench(g, T, 'LDF')
      C.hurtLater(g, 0, T.xi[i]!, 'injNoContact'); C.leaveNow(g)
      if (want.length) assert.ok(best !== null && want.includes(best) && T.xi[i]!.id === best && T.men === 11, `bench ${bench.map(role).join('')}`)
      else assert.ok(best === null && T.xi[i] === null && T.men === 10, 'no defender or midfielder on the bench')
    }
  },
  'MAT-128'() {
    // over followed matches, the record marks some moves as mistakes, of both kinds, and no more than Wyscout's rates: 0.122 a match
    // back from the last fifth into the own third, 0.044 a match across the own box from a wide own fifth to the far flank
    // (scripts/match-scan.ts reference); the same matches played without the record give the same goals, cards, changes and counts.
    const b = build('mat-128'), N = 200
    let mBack = 0, mBox = 0
    for (let f = 0; f < N; f++) {
      const play = (rec: boolean) => { const m = C.openMatch(b.ctx({ index: f })); if (rec) m.trace = []; C.advanceMatch(m, 90); return m }
      const m = play(true), g = play(false)
      for (const e of m.trace!) if (e.act && e.mistake) { if (e.mistake === 'back') mBack++; else mBox++ }
      assert.deepEqual(JSON.stringify([m.goals, m.cards, m.subs, m.counts]), JSON.stringify([g.goals, g.cards, g.subs, g.counts]), `match ${f}: with and without the record`)
    }
    assert.ok(mBack > 0 && mBack / N <= 0.122, `mistakes back from the FW line ${mBack} in ${N} matches`)
    assert.ok(mBox > 0 && mBox / N <= 0.044, `mistakes across the own box ${mBox} in ${N} matches`)
  },

  'MAT-182'() {
    // WM-153's row by the ball's zone, the FW line's split into the centre and the wide zones.
    const { centre, wide } = PRIORS.fwMove, deep = (r: readonly number[]) => r[0] + r[1] + r[2] + r[3]
    close(deep(centre), 0.195, 'the centre row to the MF line or deeper', 1e-9); close(deep(wide), 0.240, 'the wide row', 1e-9)
    const b = build('mat-182'), m = C.openMatch(b.ctx()), S = m.sides[0], O = m.sides[1]
    const lineOfBall = () => (m.zone === C.GKZ ? 0 : line(m.zone))
    // each line is drawn at the middle of its share of the weights w
    const each = (w: readonly number[], total: number, draw: (u: number) => number, what: string) => {
      let before = 0
      w.forEach((x, nl) => { assert.equal(draw((before + x / 2) / total), nl, `${what} → ${nl}`); before += x })
    }
    for (let z = 0; z < C.GKZ; z++) {
      const l = line(z), row: readonly number[] = l === 5 ? (lane(z) === 1 ? centre : wide) : PRIORS.lineMove[l]
      assert.deepEqual([...C.moveRow(z)], [...row], `zone ${z}: the row`)
      const i = S.cover[z][0], j = O.cover[C.FACE[z]][0], p = C.passZ(S, i), back = C.backTerm(S, i)
      const w = C.passWeights(l, p, false, S.tac.passingStyle, O.tac.pressing, back, row)
      each(w, w.reduce((t, x) => t + x, 0), (u) => { m.ball = 0; m.zone = z; script(m, [0.9999, u, 0.5]); C.passBall(m, 0, z, i, j); return lineOfBall() }, `zone ${z}, a contest won`)
      each(row, 1, (u) => { m.ball = 0; m.zone = z; script(m, [u, 0.5]); C.moveBall(m, S, z); return lineOfBall() }, `zone ${z}, a set piece kept`)
    }
  },

  async 'MAT-183'() {
    const { engineSample } = await import('../../scripts/engine-sample.ts')
    const { cfw, wide, matches } = engineSample(2000), deep = (c: typeof cfw) => c.next.slice(0, 4).reduce((t, x) => t + x, 0) / c.won
    assert.equal(matches, 2000)   // 200 gave 822 contests, a standard error of 1.0 point beside a limit 0.2 above the share
    assert.ok(deep(cfw) <= 0.096, `${(100 * deep(cfw)).toFixed(1)}% of ${cfw.won} contests won in CFW moved to the MF line or deeper`)
    assert.ok(deep(cfw) < deep(wide), `CFW ${deep(cfw)}, wide ${deep(wide)}`)
  },

  'MAT-129'() {
    // WM-247's kinds of move, over every pair of zones, the goalkeeper state included.
    const zones = [...Array.from({ length: C.GKZ }, (_, z) => z), C.GKZ]
    for (const zz of zones) for (const to of zones) {
      const want = zz !== C.GKZ && line(zz) === 5 && (to === C.GKZ || line(to) <= 2) ? 'back'
        : zz !== C.GKZ && to !== C.GKZ && line(zz) === 1 && lane(zz) !== 1 && line(to) === 1 && lane(to) === 2 - lane(zz) ? 'box' : null
      assert.equal(C.mistakeKind(zz, to), want, `${zz} → ${to}`)
    }
  },

  'MAT-130'() {
    // a mistake's probability, written out, falls with the clone in control's decisions and, under pressure, with his composure.
    const b = build('mat-130'), m = C.openMatch(b.ctx()), a = m.sides[0].xi[9]!, cv = b.d.clones.get(a.id)!.current
    const D = ATTR_INDEX.decisions, Cp = ATTR_INDEX.composure, d0 = cv[D], c0 = cv[Cp]
    const want = (k: 'back' | 'box', pressed: boolean) => Math.min(1, WM247.base[k] * Math.exp(-WM247.decisions * Math.log(cv[D] / b.means.decisions))
      * (pressed ? WM247.pressed * Math.exp(-WM247.composure * Math.log(cv[Cp] / b.means.composure)) : 1))
    for (const k of ['back', 'box'] as const) for (const pressed of [false, true]) {
      const at = (dx: number, cx: number) => { cv[D] = Math.round(b.means.decisions * dx); cv[Cp] = Math.round(b.means.composure * cx); const p = C.mistakeP(m, a, k, pressed); close(p, want(k, pressed), `${k}, pressed ${pressed}, decisions ×${dx}, composure ×${cx}`); return p }
      assert.ok(at(0.7, 1) > at(1, 1) && at(1, 1) > at(1.3, 1), `${k}, pressed ${pressed}: less often with more decisions`)
      if (pressed) assert.ok(at(1, 0.7) > at(1, 1) && at(1, 1) > at(1, 1.3), `${k}: under pressure less often with more composure`)
      else assert.equal(at(1, 0.7), at(1, 1.3), `${k}: composure counts only under pressure`)
    }
    // On a followed match the mistake is drawn with the first uniform of stream(seed, 'mistake', season, key, minute, plus, place), and no
    // other draw moves: the same scripted move from CFW to the DF line, with the record and without.
    const move = (dx: number, traced: boolean) => {
      cv[D] = Math.round(b.means.decisions * dx); cv[Cp] = c0
      const g = C.openMatch(b.ctx()), S = g.sides[0], j = g.sides[1].cover[C.FACE[C.zoneOf('CFW')]][0]
      g.ball = 0; g.zone = C.zoneOf('CFW'); g.minute = 30
      if (traced) { g.trace = []; g.xa = { minute: 30, plus: 0, act: true, place: 2, kind: 'keep', side: 'home', zone: g.zone, cloneId: a.id, otherId: null } }
      script(g, [0.999, 0.02, 0.5, 0.3, 0.7]); C.passBall(g, 0, C.zoneOf('CFW'), 9, j)
      return { zone: g.zone, next: g.rng.next(), mistake: g.xa?.mistake, p: C.mistakeP(g, S.xi[9]!, 'back', false), g }
    }
    for (const dx of [0.1, 1, 10]) {
      const t = move(dx, true), u = move(dx, false)
      assert.ok(line(t.zone) === 1 && t.zone === u.zone && t.next === 0.3 && u.next === 0.3, `decisions ×${dx}: the move and the match's next draw`)
      const v = stream(t.g.ctx.seed, 'mistake', t.g.ctx.season, C.matchKey(0, 12), 30, 0, 2).next()
      assert.equal(t.mistake, v < t.p ? 'back' : undefined, `decisions ×${dx}: p ${t.p}, u ${v}`)
      assert.equal(u.mistake, undefined)
    }
    assert.equal(move(0.1, true).mistake, 'back', 'with p at 1 always a mistake')
    cv[D] = d0; cv[Cp] = c0
  },
}
