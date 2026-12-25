// Executes specs/chain-own-goal.tsv against packages/engine/src/chain.ts: how an own goal is stored and listed (WM-28).
// An own goal's action stores no shooter and names its author (ownBy), a clone of the side that concedes it; its maker is a clone
// of the scoring side; the goal and the result's scorers credit no clone and carry the same author; the author's goals are only his own.
import assert from 'node:assert/strict'

import { finishMatch } from '../../packages/engine/src/match.ts'
import * as C from '../../packages/engine/src/chain.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { build } from './chain.ts'

export const rows: RowExecutors = {
  'MAT-181'() {
    const b = build('mat-181')
    let ownGoals = 0
    for (let f = 0; ownGoals < 40; f++) {
      assert.ok(f < 4000, `40 own goals within 4000 matches (found ${ownGoals})`)
      const m = C.openMatch(b.ctx({ index: f }))
      m.trace = []
      const r = finishMatch(m)
      const trace = m.trace!
      const events = trace.filter((e) => e.act && e.kind === 'own-goal')
      const gi = m.goals.flatMap((g, i) => (g.cloneId === null ? [i] : []))
      assert.equal(events.length, gi.length, `fixture ${f}: an own-goal action for each own goal`)
      events.forEach((e, n) => {
        const index = gi[n]!
        const g = m.goals[index]!
        const scorer = r.scorers[index]!
        const tag = `fixture ${f}, minute ${e.minute}${e.plus ? `+${e.plus}` : ''}`
        const side = g.side, o = 1 - side
        const ownBy = (e as { ownBy?: number | null }).ownBy
        const goalOwnBy = (g as { ownBy?: number | null }).ownBy
        const scorerOwnBy = (scorer as { ownBy?: number | null }).ownBy
        assert.equal(e.shooterId, null, `${tag}: the own goal has no shooter`)
        assert.equal(typeof ownBy, 'number', `${tag}: the own goal names its author`)
        const author = m.sides[o].apps.find((a) => a.id === ownBy)
        assert.ok(author, `${tag}: the author is a clone of the conceding side`)
        assert.notEqual(author!.slot, 'GK', `${tag}: the author is not in goal`)
        assert.ok(author!.from <= e.minute, `${tag}: the author is on the pitch at its minute`)
        assert.ok(author!.to === -1 || author!.to >= e.minute, `${tag}: the author is on the pitch at its minute`)
        assert.ok(e.makerId != null, `${tag}: the own goal names its maker`)
        assert.ok(m.sides[side].apps.some((a) => a.id === e.makerId), `${tag}: the maker is a clone of the scoring side`)
        assert.equal(e.side, side === 0 ? 'home' : 'away', `${tag}: the event's side`)
        assert.ok(['open', 'long', 'header', 'cross', 'corner'].includes(e.shot as string), `${tag}: the shot is open play, a long ball, a header, a cross or a corner (${e.shot})`)
        assert.equal(goalOwnBy, ownBy, `${tag}: the goal carries the same author`)
        assert.equal(scorer.cloneId, null, `${tag}: the result credits no clone`)
        assert.equal(scorerOwnBy, ownBy, `${tag}: the result's scorer carries the same author`)
        assert.equal(author!.goals, m.goals.filter((x) => x.cloneId === ownBy).length, `${tag}: the author's goals are only those he scored for his own side`)
        ownGoals++
      })
    }
  },
}
