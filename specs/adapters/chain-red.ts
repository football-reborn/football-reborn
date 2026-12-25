// Executes specs/chain-red.tsv against packages/engine/src/chain.ts: the rating a sending-off takes by its minute (WM-68) and the
// chances of the side with more clones on the pitch (WM-169's man down, DEC-65); and the keeper lost during a match (WM-256).
// It reuses the helpers of the chain area's adapter; expected values are recomputed from WM-68, WM-169, WM-256 and constants.ts.
import assert from 'node:assert/strict'

import { WM68, WM161, WM169 } from '../../packages/engine/src/index.ts'
import * as C from '../../packages/engine/src/chain.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { EPS, build, close, coverDraws, ratings, script, type Built } from './chain.ts'

// WM-256: the place MAT-141's rule puts in goal, recomputed from the mark values: the highest, ties to the lower-rated, then the lower place.
function inGoalPlace(b: Built, S: C.SideState): number {
  let best = -1
  S.xi.forEach((a, i) => {
    if (!a || S.slots[i] === 'GK') return
    if (best < 0) { best = i; return }
    const v = C.markValue(b.d, a.id, 'GK'), bv = C.markValue(b.d, S.xi[best]!.id, 'GK')
    if (v > bv || (v === bv && a.rating < S.xi[best]!.rating)) best = i
  })
  return best
}
// The clone at place 0 of side 1 leaves at once, hurt or sent off, and the action's leavers are handled.
function keeperLeaves(m: C.MatchState, how: 'injury' | 'red') {
  const S = m.sides[1], k = S.xi[0]!
  script(m, [])
  if (how === 'red') C.sendOff(m, 1, k, 'red'); else C.hurtLater(m, 1, k, 'injNoContact')
  C.leaveNow(m)
}
// WM-256: the outfield clone of place j (his slot `was`) holds the keeper's slot with his own value, place 0 empty with `was`, ten clones.
function inGoal(b: Built, m: C.MatchState, j: number, was: string, tag: string) {
  const S = m.sides[1], a = S.xi[j]!
  assert.equal(S.xi[0], null, `${tag}: the keeper's place is empty`)
  assert.deepEqual([S.slots[0], S.slots[j], a.slot], [was, 'GK', 'GK'], `${tag}: the slots`)
  assert.equal(C.gkPlace(S), j, `${tag}: the keeper's slot`)
  assert.equal(S.xi.filter((x) => x !== null).length, 10, `${tag}: ten on the pitch`)
  close(S.off[j], Math.log(C.markValue(b.d, a.id, 'GK') / m.ctx.means.keeper), `${tag}: his term in goal`)
  close(C.keeperTerm(S), S.off[j] + S.lf[j], `${tag}: the keeper's term against a shot`)
  assert.deepEqual(S.cover, C.coverOf(S.xi.map((x) => x !== null), S.slots).cover, `${tag}: the covers`)
}

export const rows: RowExecutors = {
  'MAT-072'() {
    const b = build('mat-072')
    // [minute, added minute, the rating taken, written out]
    const cases: [number, number, number][] = [
      [0, 0, 2.08], [1, 0, 1 + 1.08 * 89 / 90], [45, 0, 1.54], [45, 2, 1.54], [89, 0, 1 + 1.08 / 90], [90, 0, 1.0], [90, 3, 1.0], [105, 0, 1.0], [120, 0, 1.0],
    ]
    for (const [minute, plus, taken] of cases) {
      close(WM68.sentOff + WM68.early * Math.max(0, 90 - minute) / 90, taken, `${minute}+${plus}: the formula`)
      for (const kind of ['red', 'second-yellow'] as const) {
        const m = C.openMatch(b.ctx()), off = m.sides[1].xi[3]!, tag = `${minute}+${plus}, ${kind}`
        m.minute = minute; m.plus = plus
        if (kind === 'second-yellow') off.yc = 1
        const before = ratings(m)
        script(m, [kind === 'red' ? WM169.red * off.foulMult / 2 : (WM169.red + WM169.booked / 2) * off.foulMult])
        C.card(m, 1, off)
        assert.equal(m.cards.at(-1)!.kind, kind, `${tag}: the card`)
        for (const [a, r] of before) close(a.rating, r - (a === off ? taken : 0), `${tag}: ${a.slot} of side ${a.side}`)
      }
    }
    assert.deepEqual([WM68.sentOff, WM68.early], [1.0, 1.08])
  },

  'MAT-073'() {
    const b = build('mat-073'), z = C.zoneOf('CFW')
    // A won contest of side `ball` in the CFW zone: the cover draws, the contest won, no injury, no restart, then the chance draw.
    const chanceAt = (m: C.MatchState, ball: 0 | 1, x: number) => {
      m.ball = ball; m.zone = z; m.pend = 0
      const shots = m.sides[ball].shots
      script(m, [...coverDraws(m), 0, 0.999, 0.999, 0.999, x])
      C.action(m)
      return m.sides[ball].shots > shots
    }
    // [what, the clones of side 0 and side 1 that leave, how]
    const setups: [string, number[], number[], 'red' | 'injury'][] = [
      ['11 v 11', [], [], 'red'], ['11 v 10, a red', [], [2], 'red'], ['11 v 9, two reds', [], [2, 3], 'red'], ['10 v 10', [7], [2], 'red'],
      ['11 v 10, an injury with no substitution left', [], [2], 'injury'],
    ]
    for (const [what, out0, out1, how] of setups) {
      for (const ball of [0, 1] as const) {
        const open = () => {
          const m = C.openMatch(b.ctx())
          ;([out0, out1] as const).forEach((out, s) => out.forEach((i) => {
            const S = m.sides[s], a = S.xi[i]!
            if (how === 'red') { script(m, [WM169.red * a.foulMult / 2]); C.card(m, s as 0 | 1, a) } else { S.subs = WM161.max; C.hurtLater(m, s as 0 | 1, a, 'injContact') }
            C.leaveNow(m)
          }))
          return m
        }
        const m0 = open(), S = m0.sides[ball], O = m0.sides[1 - ball]
        assert.deepEqual([m0.sides[0].men, m0.sides[1].men], [11 - out0.length, 11 - out1.length], `${what}: the clones on the pitch`)
        const more = S.men - O.men
        const p0 = C.chanceP(z, m0.tempo, C.clockFactor(m0.minute, m0.plus), 0, S.det)
        const p = more > 0 ? 1 - (1 - p0) ** (1 + WM169.manDown * more) : p0
        close(C.chanceP(z, m0.tempo, C.clockFactor(m0.minute, m0.plus), 0, S.det, 0, more), p, `${what}, side ${ball}: the chance`)
        assert.ok(p < 1, `${what}: a probability`)
        assert.equal(chanceAt(open(), ball, p - EPS), true, `${what}, side ${ball}: a chance just below`)
        assert.equal(chanceAt(open(), ball, p + EPS), false, `${what}, side ${ball}: no chance just above`)
      }
    }
    for (const more of [-2, -1, 0, 1, 2]) {
      for (const zz of [C.zoneOf('CMF'), C.zoneOf('LAM'), C.zoneOf('CAM'), C.zoneOf('RFW')]) {
        const p0 = C.chanceP(zz, 1.1, 0.9, 1, 0.1, 0.2)
        close(C.chanceP(zz, 1.1, 0.9, 1, 0.1, 0.2, more), more > 0 ? 1 - (1 - p0) ** (1 + WM169.manDown * more) : p0, `zone ${zz}, ${more} more`)
      }
    }
    assert.equal(WM169.manDown, 1.2)
  },

  'MAT-141'() {
    const b = build('mat-141')
    for (const setup of ['3 substitutions made', 'an empty bench'] as const) {
      const m = C.openMatch(b.ctx()), S = m.sides[1]
      m.trace = []
      if (setup === '3 substitutions made') S.subs = WM161.max; else S.bench = []
      S.xi.forEach((a, i) => { if (a) a.rating = 6 + 0.01 * i })   // distinct ratings: a tie of values goes to the lower-rated
      const j = inGoalPlace(b, S), was = S.slots[j], id = S.xi[j]!.id, keeper = S.xi[0]!
      keeperLeaves(m, 'injury')
      inGoal(b, m, j, was, setup)
      assert.equal(S.subs, setup === '3 substitutions made' ? WM161.max : 0, `${setup}: no substitution made`)
      const e = m.trace.find((x) => x.kind === 'in-goal')
      assert.ok(e && e.cloneId === id && e.otherId === keeper.id && e.side === 'away', `${setup}: the in-goal event names him and the keeper`)
    }
  },

  'MAT-142'() {
    const b = build('mat-142')
    for (const setup of ['3 substitutions made', 'no goalkeeper on the bench', 'changes waiting for the user'] as const) {
      const m = C.openMatch(b.ctx()), S = m.sides[1]
      if (setup === '3 substitutions made') S.subs = WM161.max
      if (setup === 'no goalkeeper on the bench') S.bench = S.bench.filter((id) => b.w.clones[id].role !== 'P')
      if (setup === 'changes waiting for the user') S.waits = true
      assert.ok(setup !== 'changes waiting for the user' || S.bench.some((id) => b.w.clones[id].role === 'P'), 'a goalkeeper on the bench')
      const j = inGoalPlace(b, S), was = S.slots[j], subs = S.subs, bench = [...S.bench]
      keeperLeaves(m, 'red')
      inGoal(b, m, j, was, setup)
      assert.equal(S.subs, subs, `${setup}: no substitution made`)
      assert.deepEqual(S.bench, bench, `${setup}: the bench as it was`)
    }
  },

  'MAT-143'() {
    const b = build('mat-143')
    // [the setup, the places sent off first, the place rated lowest in each line: DF 2, MF 6, the place expected off]
    const setups: [string, number[], number][] = [['4 defenders, 4 midfielders', [], 6], ['4 defenders, 3 midfielders', [5], 2]]
    for (const [setup, first, off] of setups) {
      const m = C.openMatch(b.ctx()), S = m.sides[1]
      S.xi.forEach((a) => { if (a) a.rating = 6 })
      S.xi[2]!.rating = 5.5; S.xi[6]!.rating = 5.5
      for (const i of first) { script(m, []); C.sendOff(m, 1, S.xi[i]!, 'red'); C.leaveNow(m) }
      const keepers = S.bench.filter((id) => b.w.clones[id].role === 'P'), keeperId = keepers[0]
      assert.equal(keepers.length, 1, `${setup}: one goalkeeper on the bench`)
      const was = S.slots[off], gone = S.xi[off]!, men = S.xi.filter((x) => x !== null).length
      keeperLeaves(m, 'red')
      assert.equal(S.subs, 1, `${setup}: a substitution made`)
      assert.equal(S.xi[off]!.id, keeperId, `${setup}: the bench goalkeeper on in place ${off}`)
      assert.deepEqual([S.slots[off], S.xi[off]!.slot, S.slots[0]], ['GK', 'GK', was], `${setup}: the slots`)
      assert.equal(S.xi[0], null, `${setup}: the keeper's place empty`)
      assert.ok(gone.to >= 0 && !S.xi.includes(gone), `${setup}: the clone of place ${off} off`)
      assert.ok(!S.bench.includes(keeperId), `${setup}: the goalkeeper off the bench`)
      assert.equal(S.xi.filter((x) => x !== null).length, men - 1, `${setup}: one fewer on the pitch`)
    }
  },

  'MAT-144'() {
    const b = build('mat-144')
    {
      const m = C.openMatch(b.ctx()), O = m.sides[1], S = m.sides[0]
      O.xi[0] = null
      const saves = O.saves, onTarget = S.onTarget
      script(m, [0.3])   // under the goal probability plus the on-target share: a save with a keeper
      C.finish(m, 0, 9, -1, C.zoneOf('CFW'), 0.1, 0.5, 'open')
      assert.equal(O.saves, saves, 'no save with nobody in the keeper\'s slot')
      assert.equal(S.onTarget, onTarget, 'no shot on target saved')
    }
    {
      const m = C.openMatch(b.ctx()), S = m.sides[1]
      S.subs = WM161.max
      m.minute = 1; m.plus = 0
      keeperLeaves(m, 'injury')
      for (let t = 2; t <= 90; t++) {
        C.advanceMatch(m, t, 0)
        assert.ok(S.xi[C.gkPlace(S)] !== null, `minute ${t}: a clone in the keeper's slot`)
      }
    }
  },
}
