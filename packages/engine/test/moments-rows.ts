// Rows of specs/moments.tsv: the season's moments of the user's club, read from its division's table (WM-35, WM-127,
// WM-128, WM-131, WM-136, WM-248). The table rows build a bare world, its user's division filled with the results a rule gives
// each fixture; the last row plays a season of the synthetic pack. Run by moments.test.ts and by specs/adapters/moments.ts.
import assert from 'node:assert/strict'

import {
  applyCommand, assertViewShape, buildPackIndex, createCareer, eventView, momentsAt, nextStep, pendingDecisions, runQuery, schedule, standings,
  type ClubId, type CupId, type CupState, type EngineEvent, type Moment, type Session, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

type Score = readonly [number, number]
/** A table's rule: the score of `home` against `away` on league matchday `matchday`. */
type Rule = (home: ClubId, away: ClubId, matchday: number) => Score

/** Division d's 20 clubs, ids d·100 + 1 … d·100 + 20. */
const idsOf = (d: number): ClubId[] => Array.from({ length: 20 }, (_, i) => (d * 100 + i + 1) as ClubId)

/**
 * A bare world of `leagues` leagues, each of one division or, with `secunda`, two (the Liga Prima first). Each division's
 * positions are its ids in order; the user's club is the first of `division` unless `user` names it. That division's matchdays up
 * to `played` hold the results `rule` gives; the other divisions hold no result.
 */
function bareWorld(o: {
  leagues: number; secunda: boolean; division: number; rule: Rule; played?: number; user?: ClubId | null; cups?: CupState[]
}): World {
  const divisions = o.leagues * (o.secunda ? 2 : 1)
  const clubIds = Array.from({ length: divisions }, (_, d) => idsOf(d))
  const played = o.played ?? 38
  const seasonDivisions = clubIds.map((pos, d) => ({
    positions: pos,
    results: schedule(pos).map((f) => {
      if (d !== o.division || f.matchday > played) return null
      const [homeGoals, awayGoals] = o.rule(f.homeId, f.awayId, f.matchday)
      return { fixture: f.index, homeGoals, awayGoals, scorers: [] }
    }),
    leagueMeans: null, sliderMeans: null,
  }))
  const per = o.secunda ? 2 : 1
  return {
    seed: 'g167-moments', season: 4,
    userClubId: o.user === undefined ? clubIds[o.division][0] : o.user,
    leagues: Array.from({ length: o.leagues }, (_, l) => ({ clubIds: clubIds.slice(l * per, l * per + per).flat().sort((a, b) => a - b) })),
    divisions: clubIds.map((ids) => ({ clubIds: ids })),
    seasonState: { season: 4, divisions: seasonDivisions, trainingInjuries: [], ...(o.cups ? { cups: o.cups } : {}) },
  } as unknown as World
}

/** A rule from the user's side: `user(opponent, matchday)` the user's goals and the opponent's, `other` every other match. */
const ruleOf = (u: ClubId, user: (opp: ClubId, md: number) => Score, other: Rule = () => [0, 0]): Rule => (h, a, md) => {
  if (h === u) return user(a, md)
  if (a === u) { const [x, y] = user(h, md); return [y, x] }
  return other(h, a, md)
}
const WIN: Score = [1, 0], DRAW: Score = [0, 0], LOSS: Score = [0, 1]

const kinds = (ms: Moment[]): string[] => ms.map((m) => `${m.kind}@${m.matchday}${m.cup ? `:${m.cup.kind === 'league' ? `L${m.cup.league}` : `C${m.cup.cup}`}` : ''}`)
const VICTORUM: CupId = { kind: 'continental', cup: 0 }, BELLATORUM: CupId = { kind: 'continental', cup: 1 }

/** The user's club wins every match 1-0 and every other is 0-0, in a one-league world of one division. */
const sweep = (played = 38) => {
  const ids = idsOf(0)
  return bareWorld({ leagues: 1, secunda: false, division: 0, played, rule: ruleOf(ids[0], () => WIN) })
}

/**
 * MOM-001: the title once no other club can reach the user's points (strictly more), before the last matchday. At matchday 22
 * the user has 66 and a club it met once 21 with 16 left (69); at 23, 69 against at most 67.
 */
export function mom001(): void {
  const world = sweep(), before = structuredClone(world)
  assert.deepEqual(kinds(momentsAt(world, 22)), [])
  const at23 = momentsAt(world, 23)
  assert.deepEqual(at23, [{ kind: 'title', season: 4, clubId: idsOf(0)[0], division: 0, matchday: 23, date: null, cup: null }])
  assert.deepEqual(momentsAt(world, 38), at23)
  // decided on the table up to the matchday asked: the same world played only to 23 gives the same moment
  assert.deepEqual(momentsAt(sweep(23), 23), at23)
  assert.deepEqual(world, before)   // nothing changed, nothing drawn
}

/**
 * MOM-002: no title while the second can still tie. The user (position 0) and the second (position 19) draw both their matches
 * (matchdays 1 and 20); the user beats every other club; the second does too but loses on matchday 2. At 37 the user has 107 and
 * the second 104 with one match left, so 107 at most: equal points go to the tiebreaks, and the title waits for matchday 38.
 */
function tieRace(cups?: CupState[]): World {
  const ids = idsOf(0), u = ids[0], r = ids[19]
  return bareWorld({
    leagues: 1, secunda: false, division: 0, cups,
    rule: ruleOf(u, (opp) => (opp === r ? DRAW : WIN), (h, a, md) => {
      if (h !== r && a !== r) return DRAW
      const won: Score = md === 2 ? [0, 1] : [1, 0]
      return h === r ? won : [won[1], won[0]]
    }),
  })
}
export function mom002(): void {
  const world = tieRace(), u = idsOf(0)[0], r = idsOf(0)[19]
  const row = (md: number, id: ClubId) => standings(world, md).find((s) => s.clubId === id)!.points
  assert.deepEqual([row(37, u), row(37, r)], [107, 104])
  assert.deepEqual(kinds(momentsAt(world, 37)), [])
  assert.deepEqual(kinds(momentsAt(world, 38)), ['title@38'])
}

/**
 * The promotion table, positions [u, c1 … c17, r2, r1]: r1 and r2 beat every other club and draw each other; the user loses to
 * them and beats the 17 others, who draw among themselves. The user finishes third.
 */
function thirdPlace(leagues: number, secunda: boolean, division: number): World {
  const ids = idsOf(division), u = ids[0], r2 = ids[18], r1 = ids[19]
  const top = (c: ClubId) => c === r1 || c === r2
  return bareWorld({
    leagues, secunda, division,
    rule: ruleOf(u, (opp) => (top(opp) ? LOSS : WIN), (h, a) => (top(h) && top(a) ? DRAW : top(h) ? WIN : top(a) ? LOSS : DRAW)),
  })
}

/**
 * MOM-003: promotion in a Liga Secunda once the user's worst place is within WM127.moves (3): at matchday 25 its 63 points are
 * above every other club's 61 at most; at 24, 60 against 63. Never the title, two clubs being ahead.
 */
export function mom003(): void {
  const world = thirdPlace(2, true, 1)
  assert.deepEqual(kinds(momentsAt(world, 24)), [])
  assert.deepEqual(momentsAt(world, 25), [{ kind: 'promoted', season: 4, clubId: idsOf(1)[0], division: 1, matchday: 25, date: null, cup: null }])
  assert.deepEqual(kinds(momentsAt(world, 38)), ['promoted@25'])
}

/** The user's club loses every match 0-1 and every other is 0-0. */
const lastPlace = (leagues: number, secunda: boolean, division: number) =>
  bareWorld({ leagues, secunda, division, rule: ruleOf(idsOf(division)[0], () => LOSS) })

/**
 * MOM-004: relegation from a Liga Prima once its best place is among the last WM127.moves (3): at matchday 29 every other club's
 * 31 points or more pass the user's 27 at most; at 28, 30 against 30 for the clubs met once.
 */
export function mom004(): void {
  const world = lastPlace(2, true, 0)
  assert.deepEqual(kinds(momentsAt(world, 28)), [])
  assert.deepEqual(momentsAt(world, 29), [{ kind: 'relegated', season: 4, clubId: idsOf(0)[0], division: 0, matchday: 29, date: null, cup: null }])
  assert.deepEqual(kinds(momentsAt(world, 38)), ['relegated@29'])
}

/**
 * MOM-005: in a Liga Secunda the last WM128.exits (3) leave the world; one kind for both, on the same rule: the same table relegates
 * at 29. A world without Liga Secunda (WM-248) has neither promotion nor relegation, and a one-league world no continental place.
 */
export function mom005(): void {
  assert.deepEqual(momentsAt(lastPlace(4, true, 3), 38), [{ kind: 'relegated', season: 4, clubId: idsOf(3)[0], division: 3, matchday: 29, date: null, cup: null }])
  assert.deepEqual(kinds(momentsAt(lastPlace(2, false, 1), 38)), [])
  assert.deepEqual(kinds(momentsAt(thirdPlace(2, false, 1), 38)), ['qualified@25:C0'])   // a Liga Prima: no promotion
  assert.deepEqual(kinds(momentsAt(thirdPlace(1, false, 0), 38)), [])
  assert.deepEqual(kinds(momentsAt(lastPlace(1, false, 0), 38)), [])
}

/**
 * MOM-006: a continental place with its cup open, then Calix Victorum. A two-league world (4 places each cup): the user (position
 * 0) draws the four chasers (positions 16–19, met on matchdays 1–4) and beats them on 20–23, and beats the 15 others; the chasers
 * beat the 15 and draw among themselves; the 15 draw among themselves. The user has 3m − 8 points after matchday m ≥ 4, one of the
 * 15 with L losses at most 114 − 2m − L (L ≥ 5 from matchday 19): at 24 every one of them, 61 at most against 64, so the worst
 * place is 5 and the best 1, no cup yet; at 23 none is (61 against 68 − L, L < 8). A chaser reaches at most 97 + 2 of each match
 * left among the chasers, so 100 at 36 passes it and 97 at 35 does not: Calix Victorum at 36, with the title, which comes first.
 */
export function mom006(): void {
  const ids = idsOf(0), u = ids[0], chasers = new Set(ids.slice(16))
  const world = bareWorld({
    leagues: 2, secunda: true, division: 0,
    rule: ruleOf(u, (opp, md) => (chasers.has(opp) && md <= 19 ? DRAW : WIN),
      (h, a) => (chasers.has(h) && chasers.has(a) ? DRAW : chasers.has(h) ? WIN : chasers.has(a) ? LOSS : DRAW)),
  })
  const all = momentsAt(world, 38)
  const first = all.find((m) => m.kind === 'qualified')!
  assert.equal(first.cup, null)
  const second = all.filter((m) => m.kind === 'qualified')[1]
  assert.deepEqual(second.cup, VICTORUM)
  assert.ok(second.matchday > first.matchday)
  assert.deepEqual(kinds(all), [`qualified@${first.matchday}`, `title@${second.matchday}`, `qualified@${second.matchday}:C0`])
  assert.deepEqual(kinds(momentsAt(world, first.matchday - 1)), [])
  assert.deepEqual(kinds(momentsAt(world, second.matchday - 1)), [`qualified@${first.matchday}`])
  assert.deepEqual([first.matchday, second.matchday], [24, 36])
}

/**
 * MOM-007: Calix Bellatorum when Calix Victorum is out of reach. A four-league world (2 places each cup), the user's division
 * the Liga Prima of league 1: two clubs (positions 18, 19) beat every other and draw each other; the user loses to them (matchdays
 * 1, 2, 20, 21), draws the 17 others in the first half and beats them in the second; those draw among themselves. The user has
 * 3m − 46 points after matchday m ≥ 21 and 68 at most; the two pass 68 by matchday 24. One of the 17 with k matches left against
 * the user or the two reaches at most 109 − 2m + k: at 32, 50 against 48 at most, so the worst place is 3 and the best 3;
 * at 31, 47 against 47 or more. No Victorum follows.
 */
export function mom007(): void {
  const ids = idsOf(2), u = ids[0], top = new Set([ids[18], ids[19]])
  const world = bareWorld({
    leagues: 4, secunda: true, division: 2,
    rule: ruleOf(u, (opp, md) => (top.has(opp) ? LOSS : md <= 19 ? DRAW : WIN),
      (h, a) => (top.has(h) && top.has(a) ? DRAW : top.has(h) ? WIN : top.has(a) ? LOSS : DRAW)),
  })
  assert.deepEqual(momentsAt(world, 38), [{ kind: 'qualified', season: 4, clubId: u, division: 2, matchday: 32, date: null, cup: BELLATORUM }])
  assert.deepEqual(kinds(momentsAt(world, 31)), [])
}

/** A cup whose final is a single tie played after `date`, the user's club `won` it or not. */
function finalWon(cup: CupId, date: number, user: ClubId, other: ClubId, won: boolean): CupState {
  return { cup, rounds: [{ date, ties: [{ homeId: user, awayId: other, neutral: true, result: { fixture: 0, homeGoals: won ? 2 : 1, awayGoals: 1, scorers: [], extraTime: false } }] }] } as unknown as CupState
}

/**
 * MOM-008: a cup won on the date of its final (WM-136, WM-264: a league cup after matchday 38, a continental cup after 39, or a
 * career saved by an older version, whose league cup final was stored at 33 and continental final at 38), not before; a final lost is none.
 * On one matchday the title comes before the cup.
 */
export function mom008(): void {
  const ids = idsOf(0), u = ids[0]
  const league: CupId = { kind: 'league', league: 0 }, lost: CupId = { kind: 'league', league: 1 }
  const world = bareWorld({
    leagues: 1, secunda: false, division: 0, rule: ruleOf(u, () => DRAW),
    cups: [finalWon(league, 33, u, ids[1], true), finalWon(lost, 33, u, 202 as ClubId, false), finalWon(VICTORUM, 39, u, 301 as ClubId, true)],
  })
  assert.deepEqual(kinds(momentsAt(world, 32)), [])
  assert.deepEqual(momentsAt(world, 33), [{ kind: 'cup-won', season: 4, clubId: u, division: 0, matchday: 33, date: 33, cup: league }])
  assert.deepEqual(kinds(momentsAt(world, 37)), ['cup-won@33:L0'])
  assert.deepEqual(kinds(momentsAt(world, 38)), ['cup-won@33:L0', 'cup-won@38:C0'])
  assert.deepEqual((momentsAt(world, 38) as (Moment & { date: number | null })[]).map((m) => m.date), [33, 39])
  // MOM-002's table with a league cup final on 38 and Calix Victorum's on 39, both won: the title, then the two cups, all at 38
  const both = tieRace([finalWon(league, 38, u, ids[1], true), finalWon(VICTORUM, 39, u, 301 as ClubId, true)])
  assert.deepEqual(kinds(momentsAt(both, 38)), ['title@38', 'cup-won@38:L0', 'cup-won@38:C0'])
  assert.deepEqual((momentsAt(both, 38) as (Moment & { date: number | null })[]).map((m) => m.date), [null, 38, 39])
}

/** MOM-009: no moment without a club (a sacking's season), whatever the table, and none before matchday 1. */
export function mom009(): void {
  assert.deepEqual(momentsAt(bareWorld({ leagues: 2, secunda: true, division: 0, user: null, rule: () => WIN }), 38), [])
  assert.deepEqual(momentsAt(sweep(), 0), [])
}

/**
 * The commands nextStep gives to the season end, a negotiation answered with Walk away; `before` runs ahead of each command and
 * `after` takes its events with the league matchday it played (null for any other command).
 */
function play(s: Session, before: () => void, after: (events: EngineEvent[], played: number | null) => void): void {
  for (let n = 0; n < 400; n++) {
    const step = nextStep(s, 'season-end')
    if ('stop' in step) {
      if (step.stop !== 'decision') return
      const waiting = pendingDecisions(s)
      assert.ok(waiting.length > 0 && waiting.every((d) => d.kind === 'negotiation-reply'), JSON.stringify(waiting))
      for (const d of waiting) if (d.kind === 'negotiation-reply') applyCommand(s, { type: 'walk-away', negotiationId: d.negotiationId })
      continue
    }
    before()
    const md = step.type === 'play-matchday' && s.world.phase.kind === 'matchday' ? s.world.phase.next : null
    const r = applyCommand(s, step)
    assert.ok(r.ok, `${step.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
    after(r.events, md)
  }
  assert.fail('no stop at the season end in 400 steps')
}

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

/**
 * The first half as a title race the user leads: in the winter window every first-half result of the division becomes 0-0, and
 * 3-0 to the user's club in its matches. The club then has 57 points and every other 18, so nothing is decided at matchday 19.
 */
function leadAtWinter(s: Session): void {
  const world = s.world, st = world.seasonState.divisions[0], u = world.userClubId
  for (const f of schedule(st.positions)) {
    const r = st.results[f.index]
    if (!r || f.matchday > 19) continue
    st.results[f.index] = { ...r, homeGoals: f.homeId === u ? 3 : 0, awayGoals: f.awayId === u ? 3 : 0 }
  }
}

/**
 * MOM-010: over a played season each moment is one `moment` event, emitted by the matchday that decides it and on no other, its
 * view the moment itself; the career's `moments` are momentsAt of the last matchday played: none before matchday 1, the events'
 * moments through the summary, none after the rollover. The synthetic pack's 20-club fixture, its first half rewritten in the
 * winter window by leadAtWinter so that the second half, played, decides the title.
 */
export function mom010(): void {
  // the row's own seed g167-moments-8; the board keeps the user (boardKeepsUser), so the sacking that moved it to g167-moments-18 no longer ends the walk
  const s = createCareer(pack, { seed: 'g167-moments-8', userClubId: pack.league.clubIds[0], ...testUser(pack) }) as Session
  applyCommand(s, { type: 'auto-complete-draft' })
  const career = () => runQuery(s, { type: 'career' }) as { moments: Moment[] }
  assert.deepEqual(career().moments, [])
  const seen: Moment[] = []
  let rewritten = false
  play(s, () => {
    if (!rewritten && s.world.phase.kind === 'winter-window') { leadAtWinter(s); rewritten = true }
  }, (events, md) => {
    const moments = events.filter((e) => e.type === 'moment').map((e) => (e as Extract<EngineEvent, { type: 'moment' }>).moment)
    for (const e of events) if (e.type === 'moment') { assert.deepEqual(eventView(s, e), e); assertViewShape(eventView(s, e)) }
    if (md === null) { assert.deepEqual(moments, []); return }
    for (const m of moments) assert.equal(m.matchday, md)
    seen.push(...moments)
    assert.deepEqual(momentsAt(s.world, md), seen, `matchday ${md}`)
    assert.deepEqual(career().moments, seen, `matchday ${md}`)
  })
  assert.ok(rewritten)
  assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
  assert.deepEqual(seen.map((m) => m.kind), ['title'])
  assert.ok(seen[0].matchday > 19 && seen[0].matchday < 38, `title at ${seen[0].matchday}`)
  assertViewShape(runQuery(s, { type: 'career' }))
  assert.deepEqual(career().moments, seen)
  const rollover = applyCommand(s, { type: 'continue' })
  assert.ok(rollover.ok)
  assert.ok(!rollover.events.some((e) => e.type === 'moment'))
  assert.deepEqual(career().moments, [])
}
