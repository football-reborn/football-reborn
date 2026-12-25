// Executes specs/chain-wall.tsv against packages/engine/src/chain.ts: the wall at a direct free kick and the ball after it
// (WM-170). It reuses the helpers of the chain area's adapter; expected values are recomputed from WM-170 and constants.ts.
import assert from 'node:assert/strict'

import { PRIORS, WM68, WM170, WM186 } from '../../packages/engine/src/index.ts'
import * as C from '../../packages/engine/src/chain.ts'
import type { Rng } from '../../packages/engine/src/rng.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { mat150 } from '../../packages/engine/test/followed-rows.ts'
import { EPS, GKZ, build, close, cur, eachPick, lane, line, ratings, sig } from './chain.ts'

export const rows: RowExecutors = {
  'MAT-150': mat150,
  'MAT-071'() {
    const b = build('mat-071'), tot = WM170.after.reduce((t, x) => t + x, 0)
    WM170.after.forEach((_, i) => close(C.AFTER_WALL[i], WM170.after.slice(0, i + 1).reduce((t, x) => t + x, 0) / tot, `the threshold after the wall ${i}`))
    close(C.AFTER_WALL[3], 1, 'the last threshold')
    for (const zn of ['CFW', 'LFW', 'CAM'] as const) {
      const z = C.zoneOf(zn), rates = line(z) === 5 ? WM170.fw : WM170.am
      // A direct free kick of side 0 from zone z: the shot's choice, then the listed draws, each counted.
      const kick = (draws: number[]) => {
        const m = C.openMatch(b.ctx()), q = [rates.shot / 2, ...draws], before = ratings(m)
        m.ball = 0; m.zone = z
        let used = 0
        m.rng = { next: () => { used++; return q.length ? q.shift()! : 0.999 }, normal: () => 0, int: (lo: number) => lo, triangular: (lo: number) => lo } as unknown as Rng
        const t = C.taker(m, m.sides[0], 'freeKickShot')
        m.wrng = null   // the free kick draws its taker again from the minute's stream (WM-210)
        assert.equal(C.setPiece(m, 1), true, `${zn}: a direct free kick`)
        return { m, S: m.sides[0], O: m.sides[1], t, used, left: q.length, before }
      }
      // The goal probability, written out: the taker's longShots term, his live factor and the goalkeeper's term.
      const g = C.openMatch(b.ctx()), S0 = g.sides[0], O0 = g.sides[1], t0 = C.taker(g, S0, 'freeKickShot')
      const p = sig(WM170.c + Math.log(cur(b.d, S0.xi[t0]!.id, 'longShots') / b.means.longShots) + S0.lf[t0] - (O0.off[0] + O0.lf[0]))
      const wallEdge = p + (1 - p) * WM170.wall, saveEdge = p + (1 - p) * (WM170.wall + WM170.saved)
      const woodEdge = 1 - (1 - p) * (1 - WM170.wall - WM170.saved) * WM186.share
      // [u, the draws after it, what the shot is]
      const shots: [number, number[], string][] = [
        [p - 1e-7, [], 'goal'], [p + 1e-7, [0], 'blocked'], [wallEdge - 1e-7, [0], 'blocked'], [wallEdge + 1e-7, [], 'saved'],
        [saveEdge - 1e-7, [], 'saved'], [saveEdge + 1e-7, [0.5, 0.9999], 'missed'], [woodEdge - 1e-7, [0.5, 0.9999], 'missed'], [woodEdge + 1e-7, [C.REBOUND[3] - EPS], 'woodwork'],
      ]
      for (const [u, rest, what] of shots) {
        const r = kick([u, ...rest]), m = r.m, tag = `${zn}, u ${u.toFixed(6)}: ${what}`, shooter = r.S.xi[r.t]!, keeper = r.O.xi[0]!
        assert.equal(r.used, 2 + rest.length, `${tag}: the draws`)
        assert.equal(m.counts.freeKickShots, 1, tag)
        assert.deepEqual([r.S.shots, r.S.goals, r.S.onTarget, r.S.woodwork], [1, what === 'goal' ? 1 : 0, what === 'goal' || what === 'saved' ? 1 : 0, what === 'woodwork' ? 1 : 0], `${tag}: the shot`)
        assert.deepEqual([m.counts.freeKickBlocked, m.counts.freeKickSaved], [what === 'blocked' ? 1 : undefined, what === 'saved' ? 1 : undefined], `${tag}: the counts`)
        if (what === 'goal') assert.equal(m.goals[0].cloneId, shooter.id, `${tag}: the taker scores`)
        if (what === 'saved') assert.deepEqual([m.ball, m.zone], [1, GKZ], `${tag}: the keeper's ball`)
        if (what === 'blocked') {
          for (const [a, x] of r.before) close(a.rating, x + (a === shooter ? WM68.shot : 0), `${tag}: rating of ${a.slot} of side ${a.side}`)
          assert.ok(keeper.rating === r.before.get(keeper), `${tag}: the keeper makes no save`)
        }
      }
      // After the wall: [w, the draws after it, ball, zone, pend, the count].
      const at = (w: number, more: number[] = []) => kick([p + 1e-7, w, ...more])
      const cornerZone = lane(z) === 1 ? C.zoneOf('LFW') : 12 + lane(z)
      const outcomes: [number, number[], number[], string][] = [
        [EPS, [], [0, z, 0], 'wallAttack'], [C.AFTER_WALL[0] - EPS, [], [0, z, 0], 'wallAttack'],
        [C.AFTER_WALL[0] + EPS, lane(z) === 1 ? [0.25] : [], [0, cornerZone, 3], 'wallCorner'], [C.AFTER_WALL[1] - EPS, lane(z) === 1 ? [0.25] : [], [0, cornerZone, 3], 'wallCorner'],
        [C.AFTER_WALL[2] + EPS, [], [1, C.FACE[z], 0], 'wallDefend'], [1 - EPS, [], [1, C.FACE[z], 0], 'wallDefend'],
      ]
      for (const [w, more, want, count] of outcomes) {
        const r = at(w, more), m = r.m, tag = `${zn}, after the wall w ${w.toFixed(4)}: ${count}`
        assert.equal(r.used, 3 + more.length, `${tag}: the draws`)
        assert.deepEqual([m.ball, m.zone, m.pend], want, tag)
        assert.equal(m.counts[count], 1, `${tag}: the count`)
        assert.equal(m.counts.corners, count === 'wallCorner' ? 1 : undefined, `${tag}: a corner`)
      }
      // The throw-in on the shooting side's own touchline in the zone of the kick, its line from WM-174's row (a centre lane
      // takes its side from one more draw, here left).
      for (const w of [C.AFTER_WALL[1] + EPS, C.AFTER_WALL[2] - EPS]) {
        const row = PRIORS.throwIn.own[line(z) - 1]
        eachPick([...row], (v) => {
          const r = at(w, [v, 0.25]), m = r.m
          assert.deepEqual([m.counts.throwIns, m.counts.wallThrowIn, m.ball, lane(m.zone), m.pend], [1, 1, 0, lane(z) === 1 ? 0 : lane(z), 0], `${zn}, w ${w}: a throw-in`)
          return line(m.zone) - 1
        }, `${zn}, w ${w}: the throw-in's line`, true)
      }
    }
  },
}
