// the marks the newspaper's match report reads from a result. A goal from the spot carries `penalty`, and only such a goal;
// an own goal names no scorer; the goals and their minutes stay in the order scored. The marks change no draw: golden.json, which
// hashes the worlds without them (report-marks.ts), still pins every result.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { NEUTRAL_TACTICS, buildDerived, buildPackIndex, chainMeans, createWorld, finishMatch, openMatch, openingLineups, pickBench } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

test('a goal from the spot carries the penalty mark and no other goal does; the goals keep the order scored', () => {
  const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
  const w = createWorld(pack, { seed: 'report', userClubId: pack.league.clubIds[0] })
  const d = buildDerived(w)
  const { lineups } = openingLineups(w, d)
  const [h, a] = pack.league.clubIds
  const means = chainMeans(d, pack.league.clubIds.map((k) => lineups[k]))
  const side = (k: typeof h) => ({ lineup: lineups[k], bench: pickBench(w, d, k, lineups[k], 0), tactics: NEUTRAL_TACTICS, ai: true })
  let penalties = 0, owns = 0
  for (let f = 0; f < 200; f++) {
    const m = openMatch({
      seed: w.seed, season: 1, fixture: { index: f, matchday: 1, homeId: h, awayId: a }, competition: 0, neutral: false, big: false,
      home: side(h), away: side(a), means, derived: d, world: w,
    })
    const r = finishMatch(m)
    const marked = r.scorers.filter((g) => g.penalty)
    assert.equal(marked.length, m.counts['goals-penalty'] ?? 0, `match ${f}: the penalty marks against the chain's penalty goals`)
    for (const g of r.scorers) assert.ok(g.penalty === undefined || g.penalty === true, `match ${f}: a mark is true or absent`)
    for (const g of marked) assert.notEqual(g.cloneId, null, `match ${f}: a penalty is never an own goal`)
    assert.equal(r.scorers.filter((g) => g.cloneId === null).length, m.counts.goalsOwn ?? 0, `match ${f}: the own goals name no scorer`)
    const at = r.goalMinutes.map((g) => g.minute * 100 + g.plus)
    assert.deepEqual(at, [...at].sort((x, y) => x - y), `match ${f}: the goals in the order scored`)
    penalties += marked.length
    owns += m.counts.goalsOwn ?? 0
  }
  assert.ok(penalties > 0, 'the sample holds a penalty goal')
  assert.ok(owns > 0, 'the sample holds an own goal')
})
