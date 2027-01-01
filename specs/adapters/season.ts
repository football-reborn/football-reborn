// Executes specs/season.tsv against packages/engine (fixtures, the season loop, standings, condition
// and development). Expected values are recomputed here from the WM formulas and the keyed streams,
// never read back from the engine.
import { clubsChanged } from '../../packages/engine/src/club-index.ts'   // a fixture that moves clones by hand drops the club index
import assert from 'node:assert/strict'

import {
  ATTR_INDEX, CATEGORY_SLICE, FIRST_CUP, VISIBLE_CATEGORIES, WM2, WM5, WM6, WM8, WM30, WM34, WM35, WM39, WM41, WM53, WM69, WM70, WM71, WM72, WM73, WM75, WM78, WM79, WM80, WM159, WM190, WM191,
  applyMatchLoad, recoverMatchday, recoveryRate,
  advanceMatch, matchTactics, autoLineup, available, buildDerived, chainMeans, demand, draftScore, emergencySign, freeAgents, halfRating, nextForm,
  openMatch, pickBench, playMatch, settleMatch, buildPackIndex, categoryStars, clubStrength, createWorld,   formationLineup, injure, injuryDuration, injuryProbability, matchdayLineups, nextMatchday, openSession,
  familiarityOf, managersOf, withCoach, openingLineups, playMatchday, schedule, scorers, seasonPoint, seasonPositions, standings, startSeason, stream, teamPhases, tieOf,
  validateLineup, worldHash, WM33, WM314, applyCommand, newSeasonState, nextStep, pendingDecisions,
  type Clone, type CloneId, type ClubId, type Derived, type EngineEvent, type Fixture, type Lineup, type MatchResult,
  type MatchContext, type Role, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { syntheticRuntimePack } from '../../packages/engine/test/synthetic-pack.ts'
import { declineBids } from './market.ts'
import { sea033 } from '../../packages/engine/test/coach-growth-rows.ts'
import { sea026 } from '../../packages/engine/test/academy-rows.ts'
import { sea031, sea032 } from '../../packages/engine/test/honours-rows.ts'
import { refChoice } from '../../packages/engine/test/opponent-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { keptLineup, keptTakers } from '../../packages/engine/src/chain.ts'

const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const CLUBS = synthetic.league.clubIds
const PER_MD = WM34.clubs / 2
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const close = (a: number, b: number, what: string, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${what}: ${a} vs ${b}`)
// WM-78: each clone's side's pressing level in the matchday's matches, read at kick-off from the side's sliders (MAT-105 checks them).
function watchPressing(s: Session): Map<CloneId, number> {
  const press = new Map<CloneId, number>()
  s.harness = { ...s.harness, observer: (m) => { for (const side of [m.ctx.home, m.ctx.away]) for (const id of [...side.lineup.starters, ...side.bench]) press.set(id, side.tactics.pressing) } }
  return press
}
const kP = (pressing: number) => 1 + WM78.pressingPer * (pressing - WM53.neutral)

function newSeason(seed: string): Session {
  const s = openSession(synthetic, createWorld(synthetic, { seed, userClubId: CLUBS[0] }))
  startSeason(s)
  return s
}
function playTo(s: Session, md: number): void {
  for (let next = nextMatchday(s.world); next !== null && next <= md; next = nextMatchday(s.world)) playMatchday(s)
}
const fixturesOf = (w: World, md: number, division = 0): Fixture[] => schedule(w.seasonState.divisions[division].positions).filter((f) => f.matchday === md)
const resultsOf = (w: World, md: number, division = 0): MatchResult[] => fixturesOf(w, md, division).map((f) => w.seasonState.divisions[division].results[f.index]!)
const ageIn = (w: World, c: Clone) => w.season - c.birthSeason
const sides = ['home', 'away'] as const


// WM-35 written out independently for one division: points; level clubs by the head-to-head mini-league over the whole
// tied group (points, then goal difference), overall goal difference, goals scored, the seeded draw, one uniform per
// club of every division in ascending id.
function referenceOrder(w: World, division = 0): ClubId[] {
  const clubs = w.divisions[division].clubIds
  const fx = schedule(w.seasonState.divisions[division].positions)
  const pts = new Map<ClubId, number>(), gf = new Map<ClubId, number>(), ga = new Map<ClubId, number>()
  const h2h = new Map<string, [number, number, number]>()
  for (const k of clubs) { pts.set(k, 0); gf.set(k, 0); ga.set(k, 0) }
  for (const r of w.seasonState.divisions[division].results) {
    if (!r) continue
    const f = fx[r.fixture]
    for (const [k, o, a, b] of [[f.homeId, f.awayId, r.homeGoals, r.awayGoals], [f.awayId, f.homeId, r.awayGoals, r.homeGoals]] as const) {
      const p = a > b ? WM35.win : a === b ? WM35.draw : WM35.loss
      pts.set(k, pts.get(k)! + p); gf.set(k, gf.get(k)! + a); ga.set(k, ga.get(k)! + b)
      const e = h2h.get(`${k}-${o}`) ?? [0, 0, 0]
      h2h.set(`${k}-${o}`, [e[0] + p, e[1] + a, e[2] + b])
    }
  }
  const rng = stream(w.seed, 'tiebreak', w.season)
  const draw = new Map(w.divisions.flatMap((v) => v.clubIds).sort((a, b) => a - b).map((k) => [k, rng.next()]))
  const byPts = [...clubs].sort((a, b) => pts.get(b)! - pts.get(a)!)
  const out: ClubId[] = []
  for (let i = 0; i < byPts.length;) {
    let j = i
    while (j < byPts.length && pts.get(byPts[j]) === pts.get(byPts[i])) j++
    const tied = byPts.slice(i, j)
    const key = (k: ClubId) => {
      let hp = 0, hgd = 0
      for (const o of tied) if (o !== k) { const e = h2h.get(`${k}-${o}`) ?? [0, 0, 0]; hp += e[0]; hgd += e[1] - e[2] }
      return [hp, hgd, gf.get(k)! - ga.get(k)!, gf.get(k)!, draw.get(k)!]
    }
    tied.sort((x, y) => { const a = key(x), b = key(y); for (let n = 0; n < a.length; n++) if (a[n] !== b[n]) return b[n] - a[n]; return 0 })
    out.push(...tied)
    i = j
  }
  return out
}

const blank = (index: number, homeGoals: number, awayGoals: number): MatchResult => ({
  fixture: index, homeGoals, awayGoals, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
  lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } },
  substitutions: [], cards: [], added: [0, 0], shootout: false,
})

// Every clone that played a result: starters in lineup order, then substitutes in order of entry, with the minute on
// the clock it came on and left (`from`, `to`) and the minutes played counting added time (`onAt`, `offAt`), read from
// the substitutions, sendings-off and injuries; a clone still on the pitch leaves at 90 plus the added time.
function apps(r: MatchResult) {
  const at = (minute: number, plus: number) => minute + plus + (minute > 45 ? r.added[0] : 0)
  const end = 90 + r.added[0] + r.added[1]
  return sides.flatMap((side) => {
    const own = side === 'home' ? r.homeGoals : r.awayGoals, opp = side === 'home' ? r.awayGoals : r.homeGoals
    const ins = r.substitutions.filter((x) => x.side === side)
    const ids = [...r.lineups[side].starters, ...ins.map((x) => x.inId)]
    return ids.map((id, n) => {
      const came = n < 11 ? null : ins[n - 11]
      const left = [...r.substitutions.filter((x) => x.side === side && x.outId === id), ...r.cards.filter((c) => c.cloneId === id && c.kind !== 'yellow'),
        ...r.injuries.filter((x) => x.cloneId === id)][0]
      return {
        id, side, starter: n < 11, rating: r.ratings[side][n], result: Math.sign(own - opp),
        goals: r.scorers.filter((g) => g.side === side && g.cloneId === id).length,
        from: came ? came.minute : 0, onAt: came ? at(came.minute, came.plus) : 0,
        to: left ? left.minute : 90, offAt: left ? at(left.minute, left.plus) : end,
      }
    })
  })
}
// The league context playMatchday builds for a fixture: the lineups that play, AI benches, each side's sliders and fit at kick-off
// (WM-57; MAT-105 checks them), the chain means of every lineup that plays.
function leagueContext(s: Session, f: Fixture, play: Record<ClubId, Lineup>): MatchContext {
  const w = s.world, d = s.derived, chain = chainMeans(d, fixturesOf(w, f.matchday).flatMap((x) => [play[x.homeId], play[x.awayId]]))
  const managers = managersOf(w, s.pack)
  const side = (k: ClubId) => {
    const ai = k !== w.userClubId
    return {
      // WM-180, WM-173: a stored lineup's own bench and the user's takers' lists. WM-160, WM-162: play-matchday
      // plays the user's match unfollowed, so his manager makes WM-162's changes as every AI club's does
      lineup: play[k], bench: play[k].bench ? [...play[k].bench] : pickBench(w, d, k, play[k], 0), ai, autoSubs: true,
      ...(!ai && w.clubs[k].takers ? { takers: structuredClone(w.clubs[k].takers) } : {}),
      // WM-234: the manager's style on the AI's sliders, his terms, card and matchup factors and first change
      ...withCoach(managers(k), play[k].formation, matchTactics(d, k, play[k], w.seasonState.divisions[0].sliderMeans, ai, w.clubs[k].tactics, undefined, managers(k)?.style ?? null), w.clubs[k].adaptation, familiarityOf(w.clubs[k], play[k].formation)),   // WM-254's term
    }
  }
  return { seed: w.seed, season: w.season, fixture: f, competition: 0, neutral: false, big: false, home: side(f.homeId), away: side(f.awayId), means: chain, derived: d, world: w }
}

// Two divisions of one league in one season (runtime-design §19.1): world A of `seedA` keeps its 20 clubs as division 0;
// world B of `seedB` joins as division 1, its clubs renumbered + 100 (201–220) and its clone ids after A's, every
// club's rank its heritage place in its world + 20 for B's. The season state is drawn afresh for both divisions. A fixture
// for one season up to its summary: B's clones may come from DNA A's do, which WM-14 forbids in a career and nothing
// before the rollover reads.
const toB = (k: ClubId): ClubId => (k + 100) as ClubId
function twoDivisions(seedA: string, seedB: string, userClubId: ClubId = CLUBS[0]): Session {
  const a = createWorld(synthetic, { seed: seedA, userClubId: CLUBS[0] }), b = createWorld(synthetic, { seed: seedB, userClubId: CLUBS[0] })
  const shift = a.nextCloneId
  for (const c of Object.values(b.clones)) {
    const id = (c.id + shift) as CloneId
    a.clones[id] = { ...c, id, clubId: c.clubId && toB(c.clubId), seasons: c.seasons.map((r) => ({ ...r, clubId: r.clubId && toB(r.clubId) })) }
  }
  for (const k of CLUBS) {
    a.clubs[toB(k)] = { ...b.clubs[k], id: toB(k) }
    a.rank[toB(k)] = b.rank[k] + WM34.clubs
  }
  a.divisions = [{ clubIds: [...CLUBS].sort((x, y) => x - y) }, { clubIds: CLUBS.map(toB).sort((x, y) => x - y) }]
  a.leagues = [{ clubIds: a.divisions.flatMap((v) => v.clubIds) }]
  clubsChanged(a)
  a.seasonState = newSeasonState(a.seed, a.season, a.divisions.map((v) => v.clubIds))
  a.nextCloneId += b.nextCloneId
  a.userClubId = userClubId
  return openSession(synthetic, a)
}
const DIVISIONS = [0, 1]

function sameDerived(a: Derived, b: Derived): void {
  assert.equal(a.clones.size, b.clones.size)
  for (const [id, x] of b.clones) {
    const y = a.clones.get(id)!
    assert.deepEqual(Array.from(y.current), Array.from(x.current), `current of ${id}`)
    assert.deepEqual(Array.from(y.slotValues), Array.from(x.slotValues), `slot values of ${id}`)
    assert.deepEqual(y.phases, x.phases)
    assert.equal(y.load, x.load)
  }
}

// WM-6, WM-73, WM-79: z on the clones' scale, the DNA statistics × the mean fidelity of WM-2
const F_MEAN = (WM2.min + WM2.mode + WM2.max) / 3
const zNF = (c: Clone) => (c.potential[ATTR_INDEX.naturalFitness] - F_MEAN * WM8.nfMean) / (F_MEAN * WM8.nfSd)
const zG = (c: Clone) => ((c.potential[ATTR_INDEX.professionalism] + c.potential[ATTR_INDEX.ambition]) / 2 - F_MEAN * WM6.gMean) / (F_MEAN * WM6.gSd)
const recovery = (w: World, c: Clone) => WM79.recovery
  * Math.max(WM79.floor, 1 - WM79.perYear * Math.max(0, ageIn(w, c) - WM79.ageFrom))
  * clamp(1 + WM79.fitPerZ * zNF(c), WM79.fitMin, WM79.fitMax)

export const rows: RowExecutors = {
  'SEA-031': sea031, 'SEA-032': sea032,   // (packages/engine/test/honours-rows.ts)
  'SEA-033': sea033,   // (packages/engine/test/coach-growth-rows.ts)
  'SEA-026': sea026,   // (packages/engine/test/academy-rows.ts)
  'SEA-001'() {
    const fx = schedule(CLUBS)
    assert.equal(fx.length, WM34.matches)
    fx.forEach((f, i) => { assert.equal(f.index, i); assert.equal(f.matchday, Math.floor(i / PER_MD) + 1) })
    for (let md = 1; md <= WM34.matchdays; md++) {
      const clubs = fx.filter((f) => f.matchday === md).flatMap((f) => [f.homeId, f.awayId]).sort((a, b) => a - b)
      assert.deepEqual(clubs, [...CLUBS].sort((a, b) => a - b), `matchday ${md}`)
    }
  },

  'SEA-002'() {
    const fx = schedule(seasonPositions('sea-002', 1, CLUBS))
    const pairs = new Set(fx.map((f) => `${f.homeId}-${f.awayId}`))
    assert.equal(pairs.size, WM34.matches)
    assert.ok(fx.every((f) => f.homeId !== f.awayId))
    const half = WM34.matches / 2
    for (let i = 0; i < half; i++) {
      assert.deepEqual([fx[i + half].homeId, fx[i + half].awayId, fx[i + half].matchday], [fx[i].awayId, fx[i].homeId, fx[i].matchday + WM34.half])
    }
  },

  'SEA-003'() {
    for (let n = 1; n <= 20; n++) {
      const fx = schedule(seasonPositions(`sea-003-${n}`, 1, CLUBS))
      for (const k of CLUBS) {
        const venues = fx.filter((f) => f.homeId === k || f.awayId === k).map((f) => f.homeId === k)
        assert.equal(venues.length, WM34.matchdays)
        assert.equal(venues.filter(Boolean).length, WM34.half, `club ${k} home count`)
        const first = venues.slice(0, WM34.half).filter(Boolean).length
        assert.ok(first === 8 || first === 10, `club ${k}: ${first} home matches in the first half`)
        let run = 1
        for (let i = 1; i < venues.length; i++) {
          run = venues[i] === venues[i - 1] ? run + 1 : 1
          assert.ok(run <= 2, `club ${k}: ${run} consecutive matchdays at one venue (seed ${n})`)
        }
      }
    }
  },

  'SEA-004'() {
    const w = createWorld(synthetic, { seed: 'sea-004', userClubId: CLUBS[0] })
    const order = [...CLUBS].sort((a, b) => a - b)
    stream('sea-004', 'fixtures', 1).shuffle(order)
    assert.deepEqual(w.seasonState.divisions[0].positions, order)
    assert.equal(w.seasonState.season, 1)
    assert.equal(w.seasonState.divisions[0].results.length, WM34.matches)
    assert.ok(w.seasonState.divisions[0].results.every((r) => r === null))
    assert.equal(w.seasonState.divisions[0].leagueMeans, null)
    assert.notDeepEqual(seasonPositions('sea-004', 2, CLUBS), order)
    assert.deepEqual([...seasonPositions('sea-004', 2, CLUBS)].sort((a, b) => a - b), [...CLUBS].sort((a, b) => a - b))
  },

  'SEA-005'() {
    const s = newSeason('sea-005')
    playTo(s, WM34.matchdays)
    const table = standings(s.world)
    assert.equal(table.length, CLUBS.length)
    for (const r of table) {
      assert.equal(r.played, WM34.matchdays)
      assert.equal(r.won + r.drawn + r.lost, WM34.matchdays)
      assert.equal(r.points, WM35.win * r.won + WM35.draw * r.drawn + WM35.loss * r.lost)
    }
    const goals = s.world.seasonState.divisions[0].results.reduce((t, r) => t + r!.homeGoals + r!.awayGoals, 0)
    assert.equal(table.reduce((t, r) => t + r.goalsFor, 0), goals)
    assert.equal(table.reduce((t, r) => t + r.goalsAgainst, 0), goals)
  },

  'SEA-006'() {
    const w = createWorld(synthetic, { seed: 'sea-006', userClubId: CLUBS[0] })
    const fx = schedule(w.seasonState.divisions[0].positions)
    const set = (home: ClubId, away: ClubId, hg: number, ag: number) => {
      const f = fx.find((x) => x.homeId === home && x.awayId === away)!
      w.seasonState.divisions[0].results[f.index] = blank(f.index, hg, ag)
    }
    w.seasonState.divisions[0].results = fx.map((f) => blank(f.index, 0, 0))
    const rng = stream('sea-006', 'tiebreak', 1)
    const draw = new Map([...CLUBS].sort((a, b) => a - b).map((k) => [k, rng.next()]))
    const byDraw = (ks: ClubId[]) => [...ks].sort((a, b) => draw.get(b)! - draw.get(a)!)
    assert.deepEqual(standings(w).map((r) => r.clubId), byDraw([...CLUBS]), 'all 0-0: seeded draw')

    const [A, B, D, F, C, E, G, H, I] = [...CLUBS].sort((a, b) => a - b)
    set(A, B, 2, 0); set(B, A, 1, 0)         // A and B: 3 head-to-head points each, A +1 and B −1 goal difference
    set(B, C, 6, 2); set(D, B, 1, 0)         // B: overall goal difference +2, above A's +1
    set(A, E, 1, 0); set(F, A, 1, 0)         // A, B, D, F on 40 points
    set(G, H, 1, 0); set(H, G, 1, 0); set(G, I, 3, 3)   // G and H on 39, equal head to head and goal difference
    const table = standings(w)
    const order = table.map((r) => r.clubId)
    assert.deepEqual(table.slice(0, 4).map((r) => r.points), [40, 40, 40, 40])
    assert.deepEqual(order.slice(0, 4), [...byDraw([D, F]), A, B], '40-point group: head-to-head points, then head-to-head goal difference')
    assert.deepEqual(order.slice(4, 6), [G, H], '39-point pair: goals scored')
    assert.equal(order[6], I, '38-point group: I leads on goals scored')
    assert.deepEqual(order.slice(-2), [E, C], '37-point pair: overall goal difference before goals scored')
    assert.deepEqual(order, referenceOrder(w))

    for (let n = 1; n <= 20; n++) {
      const r = stream(`sea-006-${n}`, 'scores')
      w.seasonState.divisions[0].results = fx.map((f) => blank(f.index, r.int(0, 1), r.int(0, 1)))
      assert.deepEqual(standings(w).map((x) => x.clubId), referenceOrder(w), `random season ${n}`)
    }
  },

  'SEA-007'() {
    const s = newSeason('sea-007')
    const k = CLUBS[1]
    const victim = matchdayLineups(s).play[k].starters[1]
    s.world.clones[victim].injuredFor = 2
    for (const md of [1, 2]) {
      playMatchday(s)
      for (const r of resultsOf(s.world, md)) {
        assert.ok(![...r.lineups.home.starters, ...r.lineups.away.starters].includes(victim), `starts on matchday ${md}`)
        assert.ok(!r.injuries.some((i) => i.cloneId === victim))
      }
      assert.ok(!s.world.seasonState.trainingInjuries.some((t) => t.cloneId === victim))
      assert.equal(s.world.clones[victim].injuredFor, 2 - md)
    }
    const lineup: Lineup = { ...matchdayLineups(s).play[k] }
    lineup.starters = lineup.starters.includes(victim) ? lineup.starters : [lineup.starters[0], victim, ...lineup.starters.slice(2)]
    assert.ok(!validateLineup(s.world, k, lineup).some((p) => p.code === 'injured'), 'available again at 0')
  },

  'SEA-008'() {
    const s = newSeason('sea-008'), press = watchPressing(s)
    const excluded = { out: 0, hurt: 0 }   // excluded clones whose uniform falls below p: the exclusions change the outcome
    for (let md = 1; md <= WM34.matchdays; md++) {
      const w = s.world
      const before = new Map(Object.values(w.clones).map((c) => [c.id, { out: c.injuredFor > 0, condition: c.condition, load: s.derived.clones.get(c.id)!.load }]))
      playMatchday(s)
      const played = resultsOf(w, md)
      const minutes = new Map(played.flatMap((r) => apps(r).map((a) => [a.id, a.to - a.from] as const)))
      const hurt = new Set(played.flatMap((r) => r.injuries.map((i) => i.cloneId)))
      const expected: { cloneId: CloneId; matchdays: number }[] = []
      for (const c of Object.values(w.clones)) {
        const b = before.get(c.id)!
        if (c.clubId === null || ageIn(w, c) < WM39.eligibleAge) continue
        const condition = minutes.has(c.id) ? Math.max(0, b.condition - WM79.load * b.load * kP(press.get(c.id)!) * (minutes.get(c.id)! / 90)) : b.condition
        const rng = stream(w.seed, 'training-injury', w.season, md, c.id)
        const below = rng.next() < injuryProbability(w, { ...c, condition }, WM30.base)
        if (b.out || hurt.has(c.id)) { if (below) excluded[b.out ? 'out' : 'hurt']++; continue }
        if (below) expected.push({ cloneId: c.id, matchdays: injuryDuration(rng) })
      }
      const actual = w.seasonState.trainingInjuries.filter((t) => t.matchday === md).map(({ cloneId, matchdays }) => ({ cloneId, matchdays }))
      assert.deepEqual(actual, expected, `matchday ${md}`)
    }
    assert.ok(excluded.out > 0 && excluded.hurt > 0, `the seed exercises both exclusions: ${JSON.stringify(excluded)}`)
  },

  'SEA-009'() {
    const s = newSeason('sea-009')
    const managers = managersOf(s.world, s.pack)
    const opening = openingLineups(s.world, buildDerived(s.world), undefined, undefined, managers).means
    assert.deepEqual(s.world.seasonState.divisions[0].leagueMeans, opening)
    const user = s.world.userClubId!
    for (let md = 1; md <= 5; md++) {
      const w = s.world, d = s.derived
      if (md === 3) {
        // WM-24, WM-173: the matchday makes the user's held lineup full, its bench, captains and takers' lists completed
        const held = keptLineup(w, d, user, formationLineup(w, d, user, '5-3-2', { rotation: false }), 0)
        w.clubs[user].lineup = held
        w.clubs[user].takers = keptTakers(w, d, user, held, w.clubs[user].takers)
      }
      const auto = new Map(CLUBS.map((k) => [k, autoLineup(w, d, k, opening, { rotation: true, manager: managers(k) })]))
      const play: Record<ClubId, Lineup> = {}
      for (const f of fixturesOf(w, md)) {
        for (const [c, o] of [[f.homeId, f.awayId], [f.awayId, f.homeId]] as const) {
          play[c] = w.clubs[c].lineup ?? (c === user ? auto.get(c)! : refChoice(w, d, c, o, opening, 0, managers))
        }
      }
      const expected = fixturesOf(w, md).map((f) => playMatch(leagueContext(s, f, play)))
      playMatchday(s)
      assert.deepEqual(resultsOf(w, md), expected, `matchday ${md}`)
      assert.deepEqual(s.world.seasonState.divisions[0].leagueMeans, opening, 'strength means fixed for the season')
      if (md === 3) {
        const f = fixturesOf(w, md).find((x) => x.homeId === user || x.awayId === user)!
        const r = w.seasonState.divisions[0].results[f.index]!
        assert.deepEqual(r.lineups[f.homeId === user ? 'home' : 'away'], w.clubs[user].lineup, 'the user plays its stored lineup')
      }
      w.clubs[user].lineup = null
    }
  },

  'SEA-010'() {
    const s = newSeason('sea-010')
    playTo(s, WM34.matchdays)
    const goals = new Map<CloneId, number>()
    let own = 0
    for (const r of s.world.seasonState.divisions[0].results) {
      for (const g of r!.scorers) {
        if (g.cloneId === null) own++
        else goals.set(g.cloneId, (goals.get(g.cloneId) ?? 0) + 1)
      }
    }
    assert.ok(own > 0, 'the season has an own goal')
    const expected = [...goals].map(([cloneId, n]) => ({ cloneId, goals: n })).sort((a, b) => b.goals - a.goals || a.cloneId - b.cloneId)
    assert.deepEqual(scorers(s.world), expected)
  },

  'SEA-011'() {
    const run = () => { const s = newSeason('sea-011'); playTo(s, WM34.matchdays); return s.world }
    const a = run(), b = run()
    assert.deepEqual(standings(a), standings(b))
    assert.equal(worldHash(a), worldHash(b))
  },

  'SEA-012'() {
    // seed sea-012e: a club of equal state fields an equal lineup after matchday 1 on it (WM-255 reads the opponent's auto-lineup,
    // so equal state alone is not enough)
    const a = newSeason('sea-012e'), b = newSeason('sea-012e')
    const user = a.world.userClubId!
    // Every input of a club's auto-lineup that the user can reach: its clones' current values, condition, injuries and cards (WM-179's suspensions).
    const sameState = (k: ClubId) => Object.values(a.world.clones).filter((c) => c.clubId === k).every((c) => {
      const o = b.world.clones[c.id]
      return o.clubId === k && o.condition === c.condition && o.injuredFor === c.injuredFor && JSON.stringify(o.cards) === JSON.stringify(c.cards)
        && Array.from(a.derived.clones.get(c.id)!.current).every((v, i) => v === b.derived.clones.get(c.id)!.current[i])
    })
    let untouched = 0
    for (let md = 1; md <= WM34.half; md++) {
      b.world.clubs[user].lineup = formationLineup(b.world, b.derived, user, '5-3-2', { rotation: false })
      const ma = matchdayLineups(a), mb = matchdayLineups(b)
      if (md === 1) {
        assert.notDeepEqual(mb.play[user], ma.play[user], 'the user fields another lineup')
        assert.deepEqual(mb.means, ma.means, 'the league means come from the auto-lineups')
        const f = fixturesOf(b.world, md)[0]
        const got = leagueContext(b, f, mb.play).means, want = chainMeans(b.derived, CLUBS.map((k) => mb.play[k]))
        // Every number of a mean, the composites' means and sds by class (WM-204) included.
        const numbers = (v: unknown): number[] => (typeof v === 'number' ? [v] : Array.isArray(v) ? v.flatMap(numbers) : Object.values(v as object).flatMap(numbers))
        for (const [key, v] of Object.entries(want)) {
          const g = numbers((got as unknown as Record<string, unknown>)[key]), w = numbers(v)
          assert.equal(g.length, w.length, `chain mean ${key}: count`)
          for (const [n, x] of w.entries()) close(g[n], x, `chain mean ${key}`, 1e-9 * Math.abs(x))
        }
        assert.notDeepEqual(leagueContext(b, f, mb.play).means, leagueContext(a, f, ma.play).means)
      }
      const same = new Set(CLUBS.filter((k) => k !== user && sameState(k)))
      if (md === 1) assert.equal(same.size, CLUBS.length - 1)
      untouched += same.size
      for (const k of same) assert.deepEqual(mb.play[k], ma.play[k], `club ${k} lineup on matchday ${md}`)
      playMatchday(a); playMatchday(b)
      fixturesOf(a.world, md).forEach((f) => {
        const ra = a.world.seasonState.divisions[0].results[f.index]!, rb = b.world.seasonState.divisions[0].results[f.index]!
        for (const side of sides) {
          const club = side === 'home' ? f.homeId : f.awayId
          if (same.has(club)) assert.deepEqual(rb.lineups[side], ra.lineups[side], `club ${club} lineup on matchday ${md}`)
        }
      })
    }
    assert.ok(untouched > CLUBS.length - 1, 'the comparison never applied after matchday 1')
  },

  'SEA-013'() {
    const s = newSeason('sea-013'), press = watchPressing(s)
    for (let md = 1; md <= WM34.half; md++) {
      const w = s.world
      const before = new Map(Object.values(w.clones).map((c) => [c.id, c.condition]))
      const load = new Map([...s.derived.clones].map(([id, e]) => [id, e.load]))
      playMatchday(s)
      const played = new Map(resultsOf(w, md).flatMap((r) => apps(r).map((a) => [a.id, a.to - a.from] as const)))
      assert.ok([...played.values()].some((m) => m < 90), 'some clone played part of a match')
      for (const c of Object.values(w.clones)) {
        let x = before.get(c.id)!
        if (played.has(c.id)) x = Math.max(0, x - WM79.load * load.get(c.id)! * kP(press.get(c.id)!) * (played.get(c.id)! / 90))
        x += recovery(w, c) * (WM79.max - x)
        if (md === WM34.half) x += WM79.winter * (WM79.max - x)
        close(c.condition, x, `condition of ${c.id} after matchday ${md}`)
        assert.ok(c.condition >= 0 && c.condition <= WM79.max)
      }
    }
  },

  'SEA-014'() {
    const s = newSeason('sea-014')
    const w = s.world
    const before = new Map(Object.values(w.clones).map((c) => [c.id, { season: { ...c.seasonStats }, career: { ...c.careerStats } }]))
    playMatchday(s)
    const seen = new Set<CloneId>()
    let subs = 0
    for (const r of resultsOf(w, 1)) {
      for (const a of apps(r)) {
        seen.add(a.id)
        const b = before.get(a.id)!, c = w.clones[a.id], st = a.starter ? 1 : 0
        if (!a.starter) subs++
        assert.deepEqual(c.seasonStats, {
          starts: b.season.starts + st, goals: b.season.goals + a.goals, ratingHalves: b.season.ratingHalves + st * a.rating * 2,
          won: b.season.won + st * (a.result > 0 ? 1 : 0), drawn: b.season.drawn + st * (a.result === 0 ? 1 : 0), lost: b.season.lost + st * (a.result < 0 ? 1 : 0),
        }, `season stats of ${a.id}`)
        assert.deepEqual(c.careerStats, { starts: b.career.starts + st, goals: b.career.goals + a.goals })
      }
    }
    assert.ok(subs > 0, 'substitutes came on')
    for (const c of Object.values(w.clones)) {
      if (!seen.has(c.id)) assert.deepEqual({ season: c.seasonStats, career: c.careerStats }, before.get(c.id))
    }
  },

  'SEA-015'(row) {
    const md = Number(row.when.match(/matchday=(\d+)/)![1])
    const s = newSeason('sea-015')
    playTo(s, md - 1)
    const w = s.world, means = w.seasonState.divisions[0].leagueMeans!
    const { play, means: day } = matchdayLineups(s)
    assert.notDeepEqual(day, means, 'the matchday means differ from the strength means')
    const strength = new Map(CLUBS.map((k) => [k, clubStrength(teamPhases(w, s.derived, play[k]), means)]))
    const before = new Map(Object.values(w.clones).map((c) => [c.id, structuredClone(c.development)]))
    const was = s.derived.point
    playMatchday(s)
    const now = seasonPoint(w)
    const xp = new Map<CloneId, number>()
    for (const f of fixturesOf(w, md)) {
      const r = w.seasonState.divisions[0].results[f.index]!
      for (const a of apps(r)) {
        const own = a.side === 'home' ? f.homeId : f.awayId, opp = a.side === 'home' ? f.awayId : f.homeId
        xp.set(a.id, clamp(WM69.base + WM69.perRatingPoint * (a.rating - WM69.ratingRef) + WM69.opponent * strength.get(opp)!
          + WM69.teammates * strength.get(own)! + WM69.result * a.result, WM69.min, WM69.max) * (a.offAt - a.onAt) / WM69.minutes)
      }
    }
    assert.ok(xp.size > CLUBS.length * 11, 'substitutes gain experience')
    const share = (age: number) => age >= WM70.adultFrom ? WM70.adultShare : WM70.shares.find((b) => age <= b.to)!.share
    const rate = (age: number) => WM71.rates.find((b) => age <= b.to)?.rate ?? 0
    const managerAt = managersOf(w, s.pack)
    const develop = (c: Clone, age: number) => age <= WM75.youthMaxAge && c.clubId !== null ? managerAt(c.clubId)?.develop ?? 0 : 0
    let moved = 0, gained = 0, spared = 0
    for (const c of Object.values(w.clones)) {
      const b = before.get(c.id)!, age = ageIn(w, c)
      let growth = b.growthYears, delay = b.declineDelay, e30 = b.e30
      const years = { ...b.spared }
      if (age >= WM39.eligibleAge || xp.has(c.id)) {   // an academy clone who played develops as any other
        const u = ((xp.get(c.id) ?? 0) - share(age)) / WM70.matchdays
        const conv = clamp(1 + Math.sign(u) * WM73.perZ * zG(c), WM73.min, WM73.max)
        growth = clamp(growth + rate(age) * conv * (1 + Math.sign(u) * WM314.perZ * develop(c, age)) * u, -WM71.min, WM71.max)
        if (age >= WM72.fromAge && u > 0) delay = Math.min(WM72.max, delay + WM72.perUnit * conv * u)
        if (age >= WM190.fromAge) {
          e30 += xp.get(c.id) ?? 0
          const cut = 1 - Math.max(0, 1 - e30 / WM190.stop)
          for (const cat of ['technical', 'mental', 'tactical'] as const) {
            const end = WM5.curves[cat].plateau[1] + delay + c.longevityShift
            const from = Math.max(0, was - c.birthSeason - end), to = Math.max(0, now - c.birthSeason - end)
            years[cat] = Math.min(to, years[cat] + cut * (to - from))
          }
        }
      }
      close(c.development.growthYears, growth, `growthYears of ${c.id}`, 1e-12)
      close(c.development.declineDelay, delay, `declineDelay of ${c.id}`, 1e-12)
      close(c.development.e30, e30, `E30 of ${c.id}`, 1e-12)
      for (const cat of ['technical', 'mental', 'tactical'] as const) close(c.development.spared[cat], years[cat], `${cat} years spared by ${c.id}`, 1e-12)
      if (years.technical > b.spared.technical) spared++
      if (e30 > b.e30) gained++
      if (growth !== b.growthYears) moved++
    }
    assert.ok(moved > 0, 'no clone developed')
    assert.ok(gained > 0, 'no clone of 30 or more added experience to E30')
    assert.ok(spared > 0, 'no clone of 30 or more was spared technical decline')
  },

  'SEA-016'() {
    const s = newSeason('sea-016')
    const w = s.world
    assert.equal(seasonPoint(w), w.season)
    assert.equal(s.derived.point, w.season)
    const first = s.derived
    for (let md = 1; md <= WM34.matchdays; md++) {
      playMatchday(s)
      const point = w.season + md / WM34.matchdays
      close(seasonPoint(w), point, `season point after matchday ${md}`, 1e-12)
      close(s.derived.point, point, `Derived point after matchday ${md}`, 1e-12)
      sameDerived(s.derived, buildDerived(w))
      for (const c of Object.values(w.clones)) assert.deepEqual(Object.keys(c.development).sort(), ['declineDelay', 'e30', 'growthYears', 'spared'], `development of ${c.id}`)
    }
    const changed = Object.values(w.clones).filter((c) => !Array.from(first.clones.get(c.id)!.current).every((v, k) => v === s.derived.clones.get(c.id)!.current[k]))
    assert.ok(changed.length > 0, 'no current value moved through the season')
  },

  'SEA-017'() {
    const s = newSeason('sea-017')
    const w = s.world
    let rises = 0, falls = 0
    for (let md = 1; md <= WM34.matchdays; md++) {
      const old = s.derived
      const events = playMatchday(s)
      const expected: EngineEvent[] = []
      for (const c of Object.values(w.clones).sort((a, b) => a.id - b.id)) {
        const a = old.clones.get(c.id), b = s.derived.clones.get(c.id)!
        if (!a) continue
        for (const category of VISIBLE_CATEGORIES) {
          const from = categoryStars(a.current, category), to = categoryStars(b.current, category)
          if (from === to) continue
          expected.push({ type: 'stars-changed', cloneId: c.id, clubId: c.clubId, category, from, to })
          if (to > from) rises++
          else falls++
        }
      }
      const got = events.filter((e) => e.type === 'stars-changed')
      assert.deepEqual(got, expected, `stars-changed after matchday ${md}`)
      const at = events.findIndex((e) => e.type === 'stars-changed')
      // only the moments the matchday decided for the user's club follow the development's events
      if (at >= 0) assert.ok(events.slice(at).every((e) => e.type === 'stars-changed' || e.type === 'moment'), 'stars-changed events come last, before the moments')
    }
    assert.ok(rises > 0 && falls > 0, `rises ${rises}, falls ${falls}`)
  },

  'SEA-019'() {
    const w = createWorld(synthetic, { seed: 'sea-019', userClubId: CLUBS[0] }), d = buildDerived(w), club = CLUBS[1]
    const quota: Record<Role, number> = { P: 0, D: 4, M: 3, F: 1 }
    for (const c of Object.values(w.clones).filter((x) => x.clubId === club).sort((x, y) => x.id - y.id)) {
      if (quota[c.role] > 0) quota[c.role]--
      else c.injuredFor = 5
    }
    // The expected signings, from the free agents' scores and demands before any signing (FIN-004) and the club's wage
    // room (WM-108) as each signing leaves it.
    const free = freeAgents(w), score = new Map(free.map((c) => [c.id, draftScore(w, d, c.id)]))
    const wage = new Map(free.map((c) => [c.id, demand(w, d, c.id).wageK]))
    const f = w.clubs[club].finance
    let bill = Object.values(w.clones).reduce((t, c) => t + (c.clubId === club && c.contract ? c.contract.wageK : 0), 0)
    const counts: Record<Role, number> = { P: 0, D: 0, M: 0, F: 0 }
    for (const c of available(w, club)) counts[c.role]++
    const expected: CloneId[] = []
    while (Object.values(counts).reduce((t, x) => t + x, 0) < 11) {
      const short = (r: Role) => WM41.roleMin[r] - counts[r]
      const role: Role = counts.P === 0 ? 'P' : (['D', 'M', 'F'] as const).reduce((x, y) => (short(y) > short(x) ? y : x))
      const room = 0.68 * f.expectedRevenueK + 0.15 * Math.max(0, f.budgetK - 0.1 * f.expectedRevenueK) - WM34.matchdays * bill
      const best = (ok: (r: Role) => boolean) => {
        const pool = free.filter((c) => !expected.includes(c.id) && ok(c.role))
        return pool.filter((c) => wage.get(c.id)! * WM34.matchdays <= room).sort((x, y) => score.get(y.id)! - score.get(x.id)! || x.id - y.id)[0]
          ?? pool.sort((x, y) => wage.get(x.id)! - wage.get(y.id)! || x.id - y.id)[0]
      }
      const c = best((r) => r === role) ?? best(() => true)
      assert.ok(c, 'a free agent is left')
      expected.push(c.id); counts[c.role]++; bill += wage.get(c.id)!
    }
    assert.equal(expected.length, 3)
    assert.equal(w.clones[expected[0]].role, 'P')
    const signed = emergencySign(w, d, club, 0)
    assert.deepEqual(signed, expected)
    const shirts = Object.values(w.clones).filter((c) => c.clubId === club).map((c) => c.shirt).filter((x) => x !== null)
    assert.equal(new Set(shirts).size, shirts.length, 'shirt numbers stay distinct')
    for (const id of signed) {
      const c = w.clones[id]
      assert.equal(c.clubId, club); assert.equal(c.joinedSeason, w.season); assert.equal(c.freeSeasons, 0)
      assert.equal(c.contract?.wageK, wage.get(id), 'at its demand as a free agent')
      assert.notEqual(c.shirt, null, 'the clone takes a number on arrival')
    }
    assert.deepEqual(emergencySign(w, d, club, 0), [], '11 available: nobody signs')
    const banned = available(w, club).find((c) => c.role === 'D')!
    banned.cards[0] = { yellows: 0, bans: 1 }
    assert.equal(emergencySign(w, d, club, 0).length, 1, 'a suspended clone is not available')
    assert.deepEqual(emergencySign(w, d, club, FIRST_CUP), [], 'a league ban leaves a cup match alone')
  },

  'SEA-018'() {
    const s = newSeason('sea-018')
    const w = s.world
    const owed = new Map<CloneId, { yellows: number; bans: number }>()
    const get = (id: CloneId) => owed.get(id) ?? { yellows: 0, bans: 0 }
    let bans = 0, fourth = 0
    for (let md = 1; md <= WM34.matchdays; md++) {
      const banned = new Set([...owed].filter(([, x]) => x.bans > 0).map(([id]) => id))
      for (const c of Object.values(w.clones)) assert.deepEqual(c.cards[0] ?? { yellows: 0, bans: 0 }, get(c.id), `cards of ${c.id} before matchday ${md}`)
      const clubbed = new Set(Object.values(w.clones).filter((c) => c.clubId !== null).map((c) => c.id))
      playMatchday(s)
      for (const id of banned) if (clubbed.has(id)) { const x = get(id); owed.set(id, { ...x, bans: x.bans - 1 }) }
      for (const r of resultsOf(w, md)) {
        for (const a of apps(r)) assert.ok(!banned.has(a.id), `suspended clone ${a.id} played on matchday ${md}`)
        const off = new Set(r.cards.filter((c) => c.kind !== 'yellow').map((c) => c.cloneId))
        for (const id of off) { const x = get(id); owed.set(id, { ...x, bans: x.bans + 1 }); bans++ }
        for (const c of r.cards) {
          if (c.kind !== 'yellow' || off.has(c.cloneId)) continue
          const x = get(c.cloneId), y = x.yellows + 1
          if (y >= 4) fourth++
          owed.set(c.cloneId, y >= 4 ? { yellows: 0, bans: x.bans + 1 } : { ...x, yellows: y })
        }
      }
      for (const [id, x] of owed) if (x.yellows === 0 && x.bans === 0) owed.delete(id)
    }
    assert.ok(bans > 0 && fourth > 0, `sendings-off ${bans}, fourth yellows ${fourth}`)
  },

  'SEA-021'() {
    const s = newSeason('sea-021'), w = s.world
    const [lo, hi] = CATEGORY_SLICE.physical
    const step = (xs: number[], n: number) => {
      let out = xs
      for (let i = 0; i < n; i++) out = out.map((v, k) => (k >= lo && k < hi ? clamp(Math.round(v * (1 - WM191.step)), 1, 255) : v))
      return out
    }
    const one = Object.values(w.clones).sort((a, b) => a.id - b.id)[0]
    const kept = Array.from(one.potential)
    injure(one, 25)
    assert.equal(one.injuredFor, 25)
    assert.deepEqual(Array.from(one.potential), kept, '25 matchdays leave the potential')
    for (const [n, len] of [[1, 26], [2, 38]] as const) {
      injure(one, len)
      assert.equal(one.injuredFor, len)
      assert.deepEqual(Array.from(one.potential), step(kept, n), `after ${len} matchdays`)
    }
    one.injuredFor = 0
    const before = new Map(Object.values(w.clones).map((c) => [c.id, Array.from(c.potential)]))
    const long = new Map<CloneId, number>()
    while (nextMatchday(w) !== null) {
      for (const e of playMatchday(s)) {
        if (e.type === 'injury' && e.matchdays >= WM191.fromMatchdays) long.set(e.cloneId, (long.get(e.cloneId) ?? 0) + 1)
      }
    }
    assert.ok(long.size > 0, 'no injury of 26 matchdays or more in the season')
    for (const c of Object.values(w.clones)) {
      assert.deepEqual(Array.from(c.potential), step(before.get(c.id)!, long.get(c.id) ?? 0), `clone ${c.id}`)
    }
  },

  'SEA-020'() {
    const s = newSeason('sea-020')
    const w = s.world, d = s.derived, means = w.seasonState.divisions[0].leagueMeans!
    const { play } = matchdayLineups(s)
    const f = fixturesOf(w, 1)[0]
    const ctx = leagueContext(s, f, play)
    const strength = [play[f.homeId], play[f.awayId]].map((l) => clubStrength(teamPhases(w, d, l), means))
    const settle = (shootout: boolean) => {
      const copy = structuredClone(w)
      const m = openMatch({ ...ctx, world: copy })
      advanceMatch(m, 90)
      m.shootout = shootout
      const xp = new Map<CloneId, number>()
      return { m, copy, xp, r: settleMatch(copy, m, xp) }
    }
    const plain = settle(false), shoot = settle(true)
    assert.deepEqual(shoot.r.scorers, plain.r.scorers)
    let partial = 0
    plain.m.sides.forEach((S, k) => {
      const res = Math.sign(S.goals - plain.m.sides[1 - k].goals)
      for (const a of S.apps) {
        const was = w.clones[a.id], c = plain.copy.clones[a.id], rating = halfRating(a.rating)
        assert.equal(c.seasonStats.starts, was.seasonStats.starts + (a.starter ? 1 : 0))
        assert.equal(c.seasonStats.goals, was.seasonStats.goals + a.goals)
        close(c.form, 0.8 * (was.form + 0.5 * a.eps), `form of ${a.id}`)
        assert.equal(c.form, nextForm(was.form, a.eps))
        assert.deepEqual(c.lastRatings, [...was.lastRatings, rating])
        close(c.condition, Math.max(0, was.condition - WM79.load * d.clones.get(a.id)!.load * kP((k ? ctx.away : ctx.home).tactics.pressing) * (a.to - a.from) / 90), `condition of ${a.id}`)
        const full = clamp(WM69.base + WM69.perRatingPoint * (rating - WM69.ratingRef) + WM69.opponent * strength[1 - k]
          + WM69.teammates * strength[k] + WM69.result * res, WM69.min, WM69.max)
        close(plain.xp.get(a.id)!, full * (a.offAt - a.onAt) / 90, `xp of ${a.id}`)
        const onAtEnd = S.xi[a.i] === a
        close(shoot.xp.get(a.id)!, full * (a.offAt - a.onAt + (onAtEnd ? 15 : 0)) / 90, `xp after a shoot-out of ${a.id}`)
        if (a.offAt - a.onAt !== plain.m.elapsed) partial++
      }
    })
    assert.ok(partial > 0, 'some clone played part of the match')
    assert.ok(plain.m.elapsed > 90 || plain.m.added.every((x) => x === 0), 'added minutes count')
  },
  'SEA-022'() {
    const s = twoDivisions('sea-022', 'sea-022-b')
    const w = s.world
    const rng = stream(w.seed, 'fixtures', 1)
    const drawn = w.divisions.map((v) => { const order = [...v.clubIds]; rng.shuffle(order); return order })
    DIVISIONS.forEach((k) => {
      assert.deepEqual(w.seasonState.divisions[k].positions, drawn[k], `division ${k} positions`)
      assert.equal(w.seasonState.divisions[k].results.length, WM34.matches)
    })
    assert.deepEqual(w.seasonState.divisions[0].positions, seasonPositions('sea-022', 1, CLUBS), 'division 0 draws what the fixture alone draws')
    startSeason(s)
    for (let md = 1; md <= WM34.matchdays; md++) {
      const played = playMatchday(s).filter((e) => e.type === 'matchday-played')
      assert.deepEqual(played, DIVISIONS.map((k) => ({ type: 'matchday-played', season: 1, matchday: md, division: k, fixtures: fixturesOf(w, md, k).map((f) => f.index) })))
    }
    for (const k of DIVISIONS) {
      const fx = schedule(w.seasonState.divisions[k].positions), results = w.seasonState.divisions[k].results
      results.forEach((r, i) => assert.equal(r?.fixture, i, `division ${k} fixture ${i} played`))
      const table = standings(w, Infinity, k)
      assert.deepEqual(table.map((r) => r.clubId).sort((x, y) => x - y), w.divisions[k].clubIds)
      for (const row of table) assert.ok(row.played === WM34.matchdays && row.won + row.drawn + row.lost === row.played)
      const goals = results.reduce((t, r) => t + r!.homeGoals + r!.awayGoals, 0)
      assert.equal(table.reduce((t, r) => t + r.goalsFor, 0), goals)
      assert.equal(table.reduce((t, r) => t + r.goalsAgainst, 0), goals)
      assert.deepEqual(table.map((r) => r.clubId), referenceOrder(w, k), `division ${k} table`)
      assert.equal(standings(w, 10, k).reduce((t, r) => t + r.goalsFor, 0), results.reduce((t, r, i) => t + (fx[i].matchday <= 10 ? r!.homeGoals + r!.awayGoals : 0), 0))
      const counted = new Map<CloneId, number>()
      for (const r of results) for (const g of r!.scorers) if (g.cloneId !== null) counted.set(g.cloneId, (counted.get(g.cloneId) ?? 0) + 1)
      assert.deepEqual(scorers(w, k), [...counted].map(([cloneId, n]) => ({ cloneId, goals: n })).sort((x, y) => y.goals - x.goals || x.cloneId - y.cloneId))
    }
    assert.deepEqual(standings(w), standings(w, Infinity, 0), 'division 0 by default')
    assert.deepEqual(scorers(w), scorers(w, 0))
  },

  'SEA-023'() {
    const s = twoDivisions('sea-023', 'sea-023-b')
    startSeason(s)
    const press = watchPressing(s)
    let outSeen = 0
    for (let md = 1; md <= WM34.half; md++) {
      const w = s.world
      const before = new Map(Object.values(w.clones).map((c) => [c.id, { condition: c.condition, out: c.injuredFor }]))
      const load = new Map([...s.derived.clones].map(([id, e]) => [id, e.load]))
      playMatchday(s)
      const all = DIVISIONS.flatMap((k) => resultsOf(w, md, k).flatMap((r) => apps(r)))
      assert.equal(new Set(all.map((x) => x.id)).size, all.length, 'a clone plays at most one match a matchday')
      const played = new Map(all.map((x) => [x.id, x.to - x.from] as const))
      for (const k of DIVISIONS) assert.ok(resultsOf(w, md, k).flatMap((r) => apps(r)).length >= 2 * WM34.clubs / 2 * 11)
      for (const c of Object.values(w.clones)) {
        const was = before.get(c.id)
        if (!was) continue   // signed from the academy or the market this matchday
        let x = was.condition
        if (played.has(c.id)) x = Math.max(0, x - WM79.load * load.get(c.id)! * kP(press.get(c.id)!) * (played.get(c.id)! / 90))
        x += recovery(w, c) * (WM79.max - x)
        if (md === WM34.half) x += WM79.winter * (WM79.max - x)
        close(c.condition, x, `condition of ${c.id} after matchday ${md}`)
        if (was.out > 0) {
          outSeen++
          assert.ok(!played.has(c.id), `clone ${c.id} is out on matchday ${md}`)
          assert.equal(c.injuredFor, was.out - WM33.perMatchday, `countdown of ${c.id} on matchday ${md}`)
        }
      }
      const injured = DIVISIONS.flatMap((k) => resultsOf(w, md, k).flatMap((r) => r.injuries))
      for (const i of injured) assert.equal(w.clones[i.cloneId].injuredFor, i.matchdays, `match injury of ${i.cloneId}`)
    }
    const b = s.world.divisions[1].clubIds
    assert.ok(outSeen > 0, 'some clone is out on a later matchday')
    assert.ok(Object.values(s.world.clones).some((c) => c.clubId !== null && b.includes(c.clubId) && c.condition < WM79.max), 'division 1 clones carry their condition')
  },

  'SEA-024'() {
    const s = twoDivisions('sea-024', 'sea-024-b')
    const alone = newSeason('sea-024')
    const managers = managersOf(s.world, s.pack)   // division 1's clubs, joined from world B, have no manager (DEC-78)
    const opening = DIVISIONS.map((k) => openingLineups(s.world, buildDerived(s.world), s.world.divisions[k].clubIds, k, managers).means)
    startSeason(s)
    DIVISIONS.forEach((k) => assert.deepEqual(s.world.seasonState.divisions[k].leagueMeans, opening[k], `division ${k} opening means`))
    assert.notDeepEqual(opening[0], opening[1], 'each division is measured on its own clubs')
    assert.deepEqual(opening[0], alone.world.seasonState.divisions[0].leagueMeans)
    for (let md = 1; md <= 5; md++) {
      const w = s.world, d = s.derived
      const expected = DIVISIONS.map((k) => {
        const auto = new Map(w.divisions[k].clubIds.map((c) => [c, autoLineup(w, d, c, opening[k], { rotation: true, competition: k, manager: managers(c) })]))
        const play: Record<ClubId, Lineup> = {}
        const fixtures = fixturesOf(w, md, k)
        for (const f of fixtures) {
          for (const [c, o] of [[f.homeId, f.awayId], [f.awayId, f.homeId]] as const) {
            play[c] = w.clubs[c].lineup ?? (c === w.userClubId ? auto.get(c)! : refChoice(w, d, c, o, opening[k], k, managers))
          }
        }
        const chain = chainMeans(d, fixtures.flatMap((f) => [play[f.homeId], play[f.awayId]]))
        const side = (c: ClubId) => {
          const ai = c !== w.userClubId
          return { lineup: play[c], bench: pickBench(w, d, c, play[c], k), ai, autoSubs: true, ...withCoach(managers(c), play[c].formation, matchTactics(d, c, play[c], w.seasonState.divisions[k].sliderMeans, ai, w.clubs[c].tactics, undefined, managers(c)?.style ?? null), w.clubs[c].adaptation, familiarityOf(w.clubs[c], play[c].formation)) }   // WM-254's term
        }
        return fixtures.map((f) => playMatch({ seed: w.seed, season: w.season, fixture: f, competition: k, neutral: false, big: false,
          home: side(f.homeId), away: side(f.awayId), means: chain, derived: d, world: w }))
      })
      playMatchday(s)
      playMatchday(alone)
      DIVISIONS.forEach((k) => assert.deepEqual(resultsOf(w, md, k), expected[k], `division ${k} matchday ${md}`))
      assert.deepEqual(resultsOf(w, md, 0), resultsOf(alone.world, md), `division 0 plays as the fixture alone on matchday ${md}`)
      DIVISIONS.forEach((k) => assert.deepEqual(w.seasonState.divisions[k].leagueMeans, opening[k], 'strength means fixed for the season'))
    }
  },

  'SEA-025'() {
    const user = toB(CLUBS[3])
    const s = twoDivisions('sea-025', 'sea-025-b', user)
    const events: EngineEvent[] = []
    for (let step = nextStep(s, 'season-end'); !('stop' in step && step.stop !== 'decision'); step = nextStep(s, 'season-end')) {
      // AI clubs bid for the user's clones from season 1's summer window; he turns each bid down
      if ('stop' in step) { declineBids(s); assert.equal(pendingDecisions(s).length, 0); continue }
      const r = applyCommand(s, step)
      assert.ok(r.ok, `${step.type} rejected`)
      events.push(...r.events)
    }
    const w = s.world
    assert.deepEqual(w.phase, { kind: 'season-end', stage: { name: 'summary' } })
    const champions = DIVISIONS.map((k) => standings(w, Infinity, k)[0].clubId)
    assert.deepEqual(events.filter((e) => e.type === 'season-ended'), [{ type: 'season-ended', season: 1, championId: champions[1] }], "the user's division")
    assert.deepEqual(w.history.seasons[0].table.map((r) => r.clubId), standings(w, Infinity, 1).map((r) => r.clubId), "the record keeps the user's division")
    const winners = [0, 0]
    for (const c of Object.values(w.clones)) {
      const k = c.clubId === null ? -1 : champions.indexOf(c.clubId)
      const won = k >= 0 && ageIn(w, c) >= WM39.eligibleAge
      assert.deepEqual(c.trophies, won ? [{ season: 1, competition: k }] : [], `clone ${c.id}`)
      assert.deepEqual(c.seasons.map(({ season, clubId, starts, goals }) => ({ season, clubId, starts, goals })), [{ season: 1, clubId: c.clubId, starts: c.seasonStats.starts, goals: c.seasonStats.goals }], `clone ${c.id}`)   // The average: LIF-037
      if (won) winners[k]++
    }
    assert.ok(winners.every((n) => n >= WM41.min), `every champion's squad holds the trophy: ${winners}`)
  },

  'SEA-027'() {
    const s = newSeason('sea-027'), w = s.world, d = s.derived, user = w.userClubId!
    const { play } = matchdayLineups(s)
    const id = play[user].starters[0], base = w.clones[id], L = d.clones.get(id)!.load
    const fresh = () => { const c = structuredClone(base); c.condition = 100; return c }
    for (const pressing of [1, 2, 3, 4, 5] as const) {
      const kp = 1 + 0.15 * (pressing - 3), cost = 15 * L * kp
      for (const [minutes, share] of [[90, 1], [45, 0.5], [30, 1 / 3]] as const) {
        const c = fresh()
        applyMatchLoad(c, L, pressing, minutes)
        close(c.condition, 100 - cost * share, `load at pressing ${pressing}, ${minutes} minutes`)
      }
    }
    const spent = fresh()
    spent.condition = 5
    applyMatchLoad(spent, L)
    assert.equal(spent.condition, 0, 'a copy at condition 5 ends at 0')
    const f = fixturesOf(w, 1)[0], m = openMatch(leagueContext(s, f, play))
    m.sides.forEach((S, side) => {
      const kp = 1 + 0.15 * (S.tac.pressing - 3)
      for (const a of S.xi) {
        if (a) close(a.perMin, (15 * d.clones.get(a.id)!.load * kp) / 90, `per minute of ${a.id} on side ${side}`)
      }
    })
  },

  'SEA-028'() {
    const s = newSeason('sea-028'), w = s.world
    const c = Object.values(w.clones).sort((a, b) => a.id - b.id)[0]
    c.birthSeason = w.season - 25
    c.condition = 100
    c.potential[ATTR_INDEX.naturalFitness] = Math.round(F_MEAN * WM8.nfMean)
    close(recoveryRate(c, w.season), 0.54, 'recovery rate', 0.005)
    const alone = { ...w, clones: { [c.id]: c } } as World
    for (let md = 1; md <= 19; md++) {
      const kickoff = c.condition
      applyMatchLoad(c, 1)
      const end = c.condition
      if (md === 1) {
        close(kickoff, 100, 'matchday 1 kick-off')
        close(end, 85, 'matchday 1 end')
      }
      if (md >= 10) {
        close(kickoff, 87.2, `matchday ${md} kick-off`, 0.3)
        close(end, 72.2, `matchday ${md} end`, 0.3)
        let minute = 0
        while (minute <= 90 && kickoff - (15 / 90) * minute >= WM80.threshold) minute++
        assert.ok(minute >= 71 && minute <= 75, `matchday ${md} falls under the WM-80 threshold at minute ${minute}`)
      }
      recoverMatchday(alone)
    }
  },

  'SEA-029'() {
    const s = newSeason('sea-029')
    const sum: Record<Role, number> = { P: 0, D: 0, M: 0, F: 0 }
    const count: Record<Role, number> = { P: 0, D: 0, M: 0, F: 0 }
    s.harness = { ...s.harness, observer: (m) => {
      if (m.ctx.competition >= FIRST_CUP) return
      for (const side of m.sides) for (const a of side.apps) {
        if (a.from !== 0 || a.to !== WM159.minutes) continue
        sum[a.role] += a.perMin * WM159.minutes
        count[a.role]++
      }
    } }
    for (let md = 1; md <= WM34.half; md++) playMatchday(s)
    const mean = (role: Role) => sum[role] / count[role]
    const outfield = (sum.D + sum.M + sum.F) / (count.D + count.M + count.F)
    for (const role of ['P', 'D', 'M', 'F'] as const) assert.ok(count[role] > 0, `no ${role} app over a whole match`)
    for (const role of ['D', 'M', 'F'] as const) {
      assert.ok(mean('P') < mean(role), `keepers ${mean('P').toFixed(2)} against ${role} ${mean(role).toFixed(2)}`)
    }
    const ratio = mean('P') / outfield
    assert.ok(ratio >= 0.3 && ratio <= 0.6, `keeper to outfield ratio ${ratio.toFixed(3)}`)
  },

  'SEA-030'() {
    const w = createWorld(synthetic, { seed: 'sea-030', userClubId: CLUBS[0] })
    const fx = schedule(w.seasonState.divisions[0].positions)
    const set = (home: ClubId, away: ClubId, hg: number, ag: number) => {
      const f = fx.find((x) => x.homeId === home && x.awayId === away)!
      w.seasonState.divisions[0].results[f.index] = blank(f.index, hg, ag)
    }
    w.seasonState.divisions[0].results = fx.map((f) => blank(f.index, 0, 0))
    const rng = stream('sea-030', 'tiebreak', 1)
    const draw = new Map([...CLUBS].sort((a, b) => a - b).map((k) => [k, rng.next()]))
    const byDraw = (ks: ClubId[]) => [...ks].sort((a, b) => draw.get(b)! - draw.get(a)!)
    const [A, B, C, D, E, F, G, H, I, J, K, L, M, N] = [...CLUBS].sort((a, b) => a - b)
    // A, B, C on 40: A beats B and C twice and loses twice each to J, M and N; B and C draw each other and each beat I and K
    set(A, B, 1, 0); set(B, A, 0, 1)
    set(A, C, 1, 0); set(C, A, 0, 1)
    set(J, A, 1, 0); set(A, J, 0, 1)
    set(M, A, 1, 0); set(A, M, 0, 1)
    set(N, A, 1, 0); set(A, N, 0, 1)
    set(B, I, 1, 0); set(B, K, 1, 0)
    set(C, I, 2, 0); set(C, K, 2, 0)
    // D and E on 39: each wins and loses by a goal, E scoring more
    set(D, I, 1, 0); set(J, D, 1, 0)
    set(E, K, 2, 1); set(L, E, 1, 0)
    // F and G on 37: each loses 0-1; H on 42 alone: H beats L twice
    set(M, F, 1, 0); set(N, G, 1, 0)
    set(H, L, 1, 0); set(L, H, 0, 1)
    const table = standings(w), order = table.map((r) => r.clubId)
    const at = (k: ClubId) => order.indexOf(k)
    const points = (k: ClubId) => table[at(k)].points
    assert.deepEqual([points(A), points(B), points(C)], [40, 40, 40])
    assert.deepEqual([points(E), points(D)], [39, 39])
    assert.deepEqual([points(F), points(G)], [37, 37])
    assert.equal(points(H), 42)
    assert.equal(table.filter((r) => r.points === 42).length, 1, 'H is alone on 42')
    assert.equal(table.filter((r) => r.points === 40).length, 3, 'the 40-point tie is three clubs')
    assert.equal(table.filter((r) => r.points === 39).length, 2, 'the 39-point tie is two clubs')
    assert.equal(table.filter((r) => r.points === 37).length, 2, 'the 37-point tie is two clubs')
    assert.ok(at(A) < at(C) && at(C) < at(B), 'A leads the 40-point tie by head-to-head, then C by goal difference')
    assert.ok(at(E) < at(D), 'E over D by goals scored')
    const [top, bottom] = byDraw([F, G])
    assert.equal(Math.abs(at(F) - at(G)), 1, 'the 37-point pair is adjacent')
    const first = Math.min(at(F), at(G))
    assert.deepEqual(order.slice(first, first + 2), [top, bottom], 'the 37-point pair: seeded draw')
    // tieOf names the adjacent club level on points and the first criterion that differs between the two
    assert.deepEqual(tieOf(w, A), { clubId: C, by: 'head-to-head' }, 'top of the 40-point tie names the one below')
    assert.deepEqual(tieOf(w, C), { clubId: A, by: 'head-to-head' }, 'middle names the one above')
    assert.deepEqual(tieOf(w, B), { clubId: C, by: 'goal-difference' }, 'bottom names the one above')
    assert.deepEqual(tieOf(w, E), { clubId: D, by: 'goals-scored' }, 'top of the 39-point pair names the one below')
    assert.deepEqual(tieOf(w, D), { clubId: E, by: 'goals-scored' })
    assert.deepEqual(tieOf(w, top), { clubId: bottom, by: 'lots' })
    assert.deepEqual(tieOf(w, bottom), { clubId: top, by: 'lots' })
    assert.equal(tieOf(w, H), null, 'alone on 42: no tie')
  },
}
