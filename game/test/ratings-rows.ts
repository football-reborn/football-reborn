// rows (specs/game-ui-matchdays.tsv UI-721, UI-722): the ratings after the match (MatchReport's Ratings tab, ratingLines in
// components/match/report.ts) list a side's starting eleven in their formation's order, then the substitutes in the order they came
// on, each change with its arrows and minutes and each substitute with the clone he replaced. Run by ratings-order.test.ts and by
// the rows' executor in specs/adapters/game-ui-matchdays.ts.
import assert from 'node:assert/strict'

import { applyCommand, pendingDecisions, runQuery, type MatchdayResultView, type ResultFixtureView } from '@football-reborn/engine'
import { ratingLines, type RatingMark } from '../src/components/match/report.ts'
import { atMatchday } from '../../packages/engine/test/followed-rows.ts'

const at = (kind: RatingMark['kind'], minute: number, plus = 0): RatingMark => ({ kind, minute, plus })

/** The synthetic world's career on `seed` played from matchday 1 for `matchdays` league matchdays, every bid for the user's clones walked
 *  away from: each matchday's fixtures as the result screen reads them. */
function playedFixtures(seed: string, matchdays: number): ResultFixtureView[] {
  const s = atMatchday(seed)
  const fixtures: ResultFixtureView[] = []
  for (let md = 1; md <= matchdays; md++) {
    for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') assert.ok(applyCommand(s, { type: 'walk-away', negotiationId: d.negotiationId }).ok)
    const r = applyCommand(s, { type: 'play-matchday' })
    assert.ok(r.ok, `matchday ${md}: ${r.ok ? '' : r.rejection.code}`)
    fixtures.push(...(runQuery(s, { type: 'matchday-result', matchday: md }) as MatchdayResultView).fixtures)
  }
  return fixtures
}

/**
 * UI-721: the matchdays the synthetic world plays on seed g10k: on each fixture's ratings, each side lists its eleven first, in the
 * engine's lineup order (the formation's slots, WM-68), then each substitute in the order of WM-161's changes; the starter taken off
 * carries the out arrow and the substitute the in arrow at the change's minute, and the substitute's line names the clone he
 * replaced. A side with three changes is among them.
 */
export function ui721(): void {
  const fixtures = playedFixtures('g10k', 3)
  let three = 0
  for (const f of fixtures) {
    for (const side of ['home', 'away'] as const) {
      const own = f.ratings.filter((r) => r.side === side), changes = f.changes.filter((c) => c.side === side)
      const { starters, subs } = ratingLines(f, side)
      assert.equal(starters.length, 11, `fixture ${f.fixture} ${side}: the starting eleven`)
      assert.deepEqual(starters.map((l) => l.cloneId), own.slice(0, 11).map((r) => r.cloneId), `fixture ${f.fixture} ${side}: the eleven in the lineup's order`)
      assert.deepEqual(starters.map((l) => l.slot), own.slice(0, 11).map((r) => r.slot), `fixture ${f.fixture} ${side}: each starter in his slot`)
      assert.deepEqual(subs.map((l) => l.cloneId), changes.map((c) => c.inId), `fixture ${f.fixture} ${side}: the substitutes in the order they came on`)
      for (const [i, c] of changes.entries()) {
        assert.deepEqual(subs[i].replaced, c.outName ? { cloneId: c.outId, name: c.outName } : null, `fixture ${f.fixture} ${side}: the substitute's line names the clone he replaced`)
        assert.ok(subs[i].marks.some((m) => m.kind === 'on' && m.minute === c.minute && m.plus === c.plus), `fixture ${f.fixture} ${side}: the in arrow at ${c.minute}'`)
        const out = [...starters, ...subs].find((l) => l.cloneId === c.outId)
        assert.ok(out?.marks.some((m) => m.kind === 'off' && m.minute === c.minute && m.plus === c.plus), `fixture ${f.fixture} ${side}: the out arrow at ${c.minute}'`)
      }
      for (const l of starters) assert.equal(l.marks.filter((m) => m.kind === 'on').length, 0, 'no starter came on')
      if (changes.length === 3) three++
    }
  }
  assert.ok(three > 0, 'a side with three changes')
}

/**
 * UI-722: a side down to ten: its three changes made by 70' (the third a substitute taken off for another), then a starter injured at
 * 84' with no change left; and a starter injured at 30' and changed at once. The injured starter of 84' carries the cross and its minute
 * and no out arrow, with no substitute for him; the starter changed at 30' carries the cross, then the out arrow, both at 30'; the
 * substitute taken off carries his in arrow, then his out arrow; the substitutes follow in the order they came on.
 */
export function ui722(): void {
  const nm = (firstName: string) => ({ firstName, dnaCode: 'TST', generation: 1, dnaName: null, dnaPrimeYear: null })
  const slots = ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'LMF', 'CMF', 'CMF', 'RMF', 'CFW', 'CFW'] as const
  const ratings: ResultFixtureView['ratings'] = [
    ...slots.map((slot, i) => ({ cloneId: 101 + i, name: nm(`S${i + 1}`), side: 'home' as const, slot, rating: 6.5 })),
    { cloneId: 201, name: nm('B1'), side: 'home', slot: 'CMF', rating: 6 },
    { cloneId: 202, name: nm('B2'), side: 'home', slot: 'LDF', rating: 6.5 },
    { cloneId: 203, name: nm('B3'), side: 'home', slot: 'LDF', rating: 7 },
  ]
  const f: Pick<ResultFixtureView, 'ratings' | 'changes' | 'injuries'> = {
    ratings,
    changes: [
      { side: 'home', outId: 107, outName: nm('S7'), inId: 201, inName: nm('B1'), minute: 30, plus: 0 },
      { side: 'home', outId: 102, outName: nm('S2'), inId: 202, inName: nm('B2'), minute: 55, plus: 0 },
      { side: 'home', outId: 202, outName: nm('B2'), inId: 203, inName: nm('B3'), minute: 70, plus: 0 },
    ],
    injuries: [
      { cloneId: 107, name: nm('S7'), side: 'home', matchdays: 2, minute: 30, plus: 0 },
      { cloneId: 110, name: nm('S10'), side: 'home', matchdays: 5, minute: 84, plus: 0 },
    ],
  }
  const { starters, subs } = ratingLines(f, 'home')
  assert.deepEqual(starters.map((l) => l.cloneId), slots.map((_, i) => 101 + i), 'the eleven in their formation order')
  assert.deepEqual(subs.map((l) => l.cloneId), [201, 202, 203], 'the substitutes in the order they came on')
  assert.deepEqual(subs.map((l) => l.replaced?.name.firstName), ['S7', 'S2', 'B2'], 'each substitute names the clone he replaced')
  const line = (id: number) => [...starters, ...subs].find((l) => l.cloneId === id)!
  assert.deepEqual(line(110).marks, [at('injury', 84)], 'the starter injured with no change left: the cross, no out arrow')
  assert.ok(!subs.some((l) => l.replaced?.name.firstName === 'S10'), 'no substitute for him')
  assert.deepEqual(line(107).marks, [at('injury', 30), at('off', 30)], 'the starter injured and changed at once: the cross, then the out arrow')
  assert.deepEqual(line(202).marks, [at('on', 55), at('off', 70)], 'the substitute taken off: in, then out')
  assert.deepEqual(line(102).marks, [at('off', 55)])
  assert.deepEqual(line(203).marks, [at('on', 70)])
  assert.deepEqual(ratingLines(f, 'away'), { starters: [], subs: [] }, 'the other side has its own lines')
}
