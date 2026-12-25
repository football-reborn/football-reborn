// Row VIS-032: the pre-match's probable lineup of the user's next opponent is the eleven that club fields at the kick-off, and the
// query changes nothing. Run by probable-lineup.test.ts and by specs/adapters/views.ts.
import assert from 'node:assert/strict'

import { applyCommand, assertViewShape, pendingDecisions, runQuery, worldHash, type CloneId, type ClubId, type Command, type Session } from '../src/index.ts'
import { atMatchday } from './followed-rows.ts'

function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
}
const frozen = (s: Session) => [worldHash(s.world), s.version, s.journal.length]

export function vis032(): void {
  const s = atMatchday('g16p')
  for (let md = 0; md < 4; md++) {
    for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    const career = runQuery(s, { type: 'career' })
    assert.equal(career.kind, 'career')
    if (career.kind !== 'career') return
    const opponent = career.nextFixture!.opponentId as ClubId
    const before = frozen(s)
    const view = runQuery(s, { type: 'probable-lineup', clubId: opponent })
    assert.deepEqual(frozen(s), before, 'probable-lineup changed the session')
    assertViewShape(view)
    assert.equal(view.kind, 'probable-lineup')
    if (view.kind !== 'probable-lineup') return
    assert.equal(view.starters.length, 11)
    // the kick-off's eleven of that club, read from the followed match the matchday opens
    ok(s, { type: 'open-match' })
    const ctx = s.match!.f.m.ctx
    const played = ctx.fixture.homeId === opponent ? ctx.home.lineup : ctx.away.lineup
    assert.equal(view.formation, played.formation, `matchday ${career.phase.matchday}: the formation`)
    assert.deepEqual(view.starters.map((x) => x.cloneId), [...played.starters], `matchday ${career.phase.matchday}: the starters`)
    ok(s, { type: 'finish-match' })
  }
  assert.deepEqual(runQuery(s, { type: 'probable-lineup', clubId: -1 as ClubId }), { kind: 'query-rejected', code: 'unknown-club' })
}

// Row VIS-037: the view also carries the bench the club's auto-pick names with its eleven, the bench that club takes to the kick-off,
// in the match's order and with the positions the user's own bench shows; the query still consumes no draw.
export function vis037(): void {
  const s = atMatchday('g16u')
  for (let md = 0; md < 4; md++) {
    for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    const career = runQuery(s, { type: 'career' })
    assert.equal(career.kind, 'career')
    if (career.kind !== 'career') return
    const opponent = career.nextFixture!.opponentId as ClubId
    const before = frozen(s)
    const view = runQuery(s, { type: 'probable-lineup', clubId: opponent })
    assert.deepEqual(frozen(s), before, 'probable-lineup changed the session')
    assert.deepEqual(runQuery(s, { type: 'probable-lineup', clubId: opponent }), view, 'the same query twice differs')
    assertViewShape(view)
    assert.equal(view.kind, 'probable-lineup')
    if (view.kind !== 'probable-lineup') return
    ok(s, { type: 'open-match' })
    const ctx = s.match!.f.m.ctx
    const played = ctx.fixture.homeId === opponent ? ctx.home : ctx.away
    assert.ok(view.bench.length >= 1, 'the bench is empty')
    assert.deepEqual(view.bench.map((x) => x.cloneId), [...played.bench], `matchday ${career.phase.matchday}: the bench`)
    view.bench.forEach((x, i) => {
      assert.equal(x.benchIndex, i)
      assert.equal(x.pos, s.world.clones[x.cloneId as CloneId].mainPosition)
      assert.ok(!view.starters.some((st) => st.cloneId === x.cloneId), 'a starter on the bench')
    })
    ok(s, { type: 'finish-match' })
  }
}
