// SEA-031, SEA-032: the roll of honour, a past season's final tables and the all-time scorers of a division and a cup,
// with the new season record's tables, top scorers and cup goals. Run by honours.test.ts.
import assert from 'node:assert/strict'

import {
  FIRST_CUP, allTimeScorers, assertViewShape, buildDerived, buildPackIndex, createWorld, cupScorers, encodeWorld, enterSummary, finalTable, honourSeasons,
  openSession, playMatchday, retireClone, rollover, runQuery, scorers, standings, startSeason, titles, validateWorld,
  type CloneId, type ClubId, type CupResult, type CupState, type MatchResult, type SeasonRecord, type World,
} from '../src/index.ts'
import { roundRobin } from '../src/fixtures.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

/** Adds every goal of a map into another. */
function merge(a: ReadonlyMap<CloneId, number>, b: ReadonlyMap<CloneId, number>): Map<CloneId, number> {
  const out = new Map(a)
  for (const [id, goals] of b) out.set(id, (out.get(id) ?? 0) + goals)
  return out
}
/** The league goals of division 0 from the matches' scorers, own goals excluded. */
function leagueTotals(world: World): Map<CloneId, number> {
  const out = new Map<CloneId, number>()
  for (const r of world.seasonState.divisions[0].results) {
    if (!r) continue
    for (const g of r.scorers) if (g.cloneId !== null) out.set(g.cloneId, (out.get(g.cloneId) ?? 0) + 1)
  }
  return out
}
/** The goals of a cup from its matches' scorers, own goals excluded. */
function cupTotals(state: CupState): Map<CloneId, number> {
  const out = new Map<CloneId, number>()
  const add = (r: MatchResult | CupResult | null) => {
    if (!r) return
    for (const g of r.scorers) if (g.cloneId !== null) out.set(g.cloneId, (out.get(g.cloneId) ?? 0) + 1)
  }
  for (const round of state.rounds) for (const tie of round.ties) add(tie.result)
  for (const group of state.groups ?? []) for (const r of group.results) add(r)
  return out
}
const sorted = (goals: ReadonlyMap<CloneId, number>): { cloneId: CloneId; goals: number }[] =>
  [...goals].filter(([, n]) => n > 0).map(([cloneId, n]) => ({ cloneId, goals: n })).sort((a, b) => b.goals - a.goals || a.cloneId - b.cloneId)
const mapOf = (record: Record<CloneId, number> | undefined): Map<CloneId, number> =>
  new Map(Object.entries(record ?? {}).map(([id, goals]) => [Number(id) as CloneId, goals]))

/** A cup final's result from a played league result, with the given scorers. */
function cupResult(base: MatchResult, scorers: { cloneId: CloneId; side: 'home' | 'away' }[]): CupResult {
  return {
    ...structuredClone(base),
    homeGoals: scorers.filter((s) => s.side === 'home').length,
    awayGoals: scorers.filter((s) => s.side === 'away').length,
    scorers: scorers.map((s) => ({ side: s.side, cloneId: s.cloneId })),
    goalMinutes: scorers.map((_, i) => ({ minute: 5 + 5 * i, plus: 0 })),
    injuries: [], cards: [], substitutions: [], shootout: false, extraTime: false,
  }
}

/** A one-tie league cup of the season in play, its final on date 38. */
function craftCup(world: World, homeId: ClubId, awayId: ClubId, scorers: { cloneId: CloneId; side: 'home' | 'away' }[]): CupState {
  const base = world.seasonState.divisions[0].results.find((r): r is MatchResult => r !== null)!
  const state: CupState = {
    cup: { kind: 'league', league: 0 },
    rounds: [{ date: 38, ties: [{ homeId, awayId, neutral: true, result: cupResult(base, scorers) }] }],
  }
  world.seasonState.cups = [state]
  return state
}

/** Checks a record's tables against the standings and its scorers against each division's and cup's goals. */
function checkRecord(world: World, record: SeasonRecord): void {
  assert.ok(record.tables, 'the record holds every division\'s table')
  world.divisions.forEach((_, d) => {
    const want = standings(world, Infinity, d).map((r) => [r.clubId, r.points, r.goalsFor - r.goalsAgainst, r.goalsFor])
    assert.deepEqual(record.tables![d], want, `division ${d}'s table`)
    assert.deepEqual(finalTable(record, d), want.map(([clubId, points, goalDifference, goalsFor]) => ({ clubId, points, goalDifference, goalsFor })))
    const top = scorers(world, d), best = top[0]?.goals ?? 0
    const entry = record.scorers?.find((s) => s.competition === d)
    if (best === 0) assert.equal(entry, undefined, `division ${d} with no goal`)
    else {
      assert.ok(entry, `division ${d} in scorers`)
      assert.equal(entry.goals, best)
      assert.deepEqual(entry.best.map((b) => b.cloneId).sort((a, b) => a - b), top.filter((g) => g.goals === best).map((g) => g.cloneId).sort((a, b) => a - b))
      for (const b of entry.best) assert.equal(b.clubId, world.clones[b.cloneId]?.clubId ?? null)
    }
  })
  for (const state of world.seasonState.cups ?? []) {
    const competition = state.cup.kind === 'league' ? FIRST_CUP + state.cup.league : FIRST_CUP + 4 + state.cup.cup
    const top = cupScorers(state), best = top[0]?.goals ?? 0
    const entry = record.scorers?.find((s) => s.competition === competition)
    if (best === 0) assert.equal(entry, undefined, `cup ${competition} with no goal`)
    else {
      assert.ok(entry, `cup ${competition} in scorers`)
      assert.equal(entry.goals, best)
      assert.deepEqual(entry.best.map((b) => b.cloneId).sort((a, b) => a - b), top.filter((g) => g.goals === best).map((g) => g.cloneId).sort((a, b) => a - b))
    }
  }
}

/** A world at the end of a season whose results are simple home wins, its first match having a scorer. */
function emptyResult(fixture: number, scorers: { side: 'home' | 'away'; cloneId: CloneId }[] = []): MatchResult {
  return {
    fixture, homeGoals: scorers.filter((s) => s.side === 'home').length, awayGoals: scorers.filter((s) => s.side === 'away').length,
    scorers, goalMinutes: scorers.map((_, i) => ({ minute: 10 + i, plus: 0 })), injuries: [], ratings: { home: [], away: [] },
    lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } },
    substitutions: [], cards: [], added: [0, 0], shootout: false,
  }
}

export function sea031(): void {
  const world = createWorld(pack, { seed: 'sea-031', userClubId: pack.league.clubIds[0] })
  const session = openSession(pack, world)
  session.boardKeepsUser = true
  const w = session.world
  const home = w.divisions[0].clubIds[0], away = w.divisions[0].clubIds[1]
  const starters = Object.values(w.clones).filter((c) => c.clubId !== null).sort((a, b) => a.id - b.id)
  const [cupA, cupB, cupC] = starters

  // season 1
  startSeason(session)
  for (let md = 1; md <= 38; md++) playMatchday(session)
  const league1 = leagueTotals(w)
  const cup1 = craftCup(w, home, away, [
    { cloneId: cupA.id, side: 'home' }, { cloneId: cupA.id, side: 'home' },
    { cloneId: cupB.id, side: 'home' }, { cloneId: cupB.id, side: 'home' },
    { cloneId: cupC.id, side: 'away' },
  ])
  const cup1Totals = cupTotals(cup1)
  w.phase = { kind: 'season-end', stage: { name: 'summary' } }
  enterSummary(session)
  const rec1 = w.history.seasons.at(-1)!
  assert.equal(rec1.season, 1)
  checkRecord(w, rec1)
  const cupEntry1 = rec1.scorers?.find((s) => s.competition === FIRST_CUP)
  assert.ok(cupEntry1, 'the cup\'s top scorers are kept')
  assert.equal(cupEntry1.goals, 2)
  assert.deepEqual(cupEntry1.best.map((b) => b.cloneId).sort((a, b) => a - b), [cupA.id, cupB.id].sort((a, b) => a - b))
  assert.deepEqual(mapOf(w.history.cupGoals?.[FIRST_CUP]), cup1Totals)
  assert.equal(titles(w, 0).reduce((n, t) => n + t.titles, 0), w.history.seasons.length)
  assert.equal(titles(w, FIRST_CUP).reduce((n, t) => n + t.titles, 0), w.history.seasons.length)
  assert.deepEqual(allTimeScorers(w, 0), sorted(league1))
  assert.deepEqual(allTimeScorers(w, FIRST_CUP), sorted(cup1Totals))
  const seasons1 = honourSeasons(w, 0)
  assert.equal(seasons1.length, 1)
  assert.equal(seasons1[0].winnerId, rec1.champions![0])
  assert.equal(seasons1[0].table, true)
  assert.deepEqual(seasons1[0].best.map((b) => b.cloneId), rec1.topScorers.map((t) => t.cloneId))

  // rollover: the top scorer of season 1 retires before season 2 (by the rollover, else by hand)
  rollover(session)
  assert.equal(w.season, 2)
  const topId = sorted(league1)[0]?.cloneId
  if (topId !== undefined && w.clones[topId]) {
    const clone = w.clones[topId]
    w.history.retired[topId] = retireClone(clone, 1)
    delete w.clones[topId]
    session.derived = buildDerived(w)
  }
  assert.ok(Object.values(w.history.retired).some((r) => r.seasons.some((row) => row.season === 1 && row.goals > 0)), 'a retired clone keeps season 1 goals')

  // season 2
  startSeason(session)
  for (let md = 1; md <= 38; md++) playMatchday(session)
  const league2 = leagueTotals(w)
  const expectedLeague = merge(league1, league2)
  assert.deepEqual(allTimeScorers(w, 0), sorted(expectedLeague), 'the season in play adds its league goals before its record')
  const living2 = Object.values(w.clones).filter((c) => c.clubId !== null).sort((a, b) => a.id - b.id)
  const [cupD, cupE, cupF] = living2
  const cup2 = craftCup(w, home, away, [
    { cloneId: cupD.id, side: 'home' }, { cloneId: cupD.id, side: 'home' },
    { cloneId: cupE.id, side: 'home' }, { cloneId: cupE.id, side: 'home' },
    { cloneId: cupF.id, side: 'away' },
  ])
  const cup2Totals = cupTotals(cup2)
  const expectedCup = merge(cup1Totals, cup2Totals)
  assert.deepEqual(allTimeScorers(w, FIRST_CUP), sorted(expectedCup), 'the season in play adds its cup goals before its record')
  w.phase = { kind: 'season-end', stage: { name: 'summary' } }
  enterSummary(session)
  const rec2 = w.history.seasons.at(-1)!
  assert.equal(rec2.season, 2)
  checkRecord(w, rec2)
  assert.deepEqual(allTimeScorers(w, 0), sorted(expectedLeague), 'the summary does not count the season twice')
  assert.deepEqual(allTimeScorers(w, FIRST_CUP), sorted(expectedCup), 'the summary does not count the cup season twice')
  assert.deepEqual(mapOf(w.history.cupGoals?.[FIRST_CUP]), expectedCup)
  assert.equal(titles(w, 0).reduce((n, t) => n + t.titles, 0), w.history.seasons.length)
  assert.equal(titles(w, FIRST_CUP).reduce((n, t) => n + t.titles, 0), w.history.seasons.length)
  assert.deepEqual(honourSeasons(w, 0).map((s) => s.season), [2, 1])
  assert.deepEqual(honourSeasons(w, FIRST_CUP).map((s) => s.season), [2, 1])
  assert.equal(honourSeasons(w, FIRST_CUP)[0].table, false)
  for (const record of w.history.seasons) {
    for (let d = 0; d < w.divisions.length; d++) {
      const rows = finalTable(record, d)
      assert.ok(rows, `record ${record.season}, division ${d}`)
      assert.deepEqual(rows.map((r) => [r.clubId, r.points, r.goalDifference, r.goalsFor]), record.tables![d])
    }
  }
  assert.deepEqual(validateWorld(encodeWorld(w)), [], 'a save with tables, scorers and cup goals is valid')

  const honours = runQuery(session, { type: 'honours', competition: 0 })
  assertViewShape(honours)
  assert.equal(honours.kind, 'honours')
  if (honours.kind === 'honours') {
    assert.deepEqual(honours.seasons.map((s) => s.season), [2, 1])
    assert.equal(honours.seasons[0].winnerId, rec2.champions![0])
    assert.equal(honours.seasons[0].table, true)
    assert.equal(honours.scorers.length, Math.min(20, sorted(expectedLeague).length))
    for (const row of honours.scorers) {
      assert.equal(row.retired, Object.hasOwn(w.history.retired, row.cloneId))
      assert.equal(row.clubId, row.retired ? null : w.clones[row.cloneId as CloneId]?.clubId ?? null)
    }
    assert.ok(honours.scorers.some((s) => s.retired), 'a retired scorer is marked retired with no club')
  }
  const cupHonours = runQuery(session, { type: 'honours', competition: FIRST_CUP })
  assertViewShape(cupHonours)
  if (cupHonours.kind === 'honours') {
    assert.deepEqual(cupHonours.seasons.map((s) => s.season), [2, 1])
    assert.equal(cupHonours.seasons[0].table, false)
  }
  const table = runQuery(session, { type: 'honours-table', season: 1, division: 0 })
  assertViewShape(table)
  assert.equal(table.kind, 'honours-table')
  if (table.kind === 'honours-table') {
    assert.deepEqual(table.rows.map((r) => [r.clubId, r.position, r.points, r.goalDifference, r.goalsFor]), rec1.tables![0].map(([clubId, points, goalDifference, goalsFor], i) => [clubId, i + 1, points, goalDifference, goalsFor]))
  }
  assert.deepEqual(runQuery(session, { type: 'honours-table', season: 3, division: 0 }), { kind: 'query-rejected', code: 'no-record' })
}

export function sea032(): void {
  const base = createWorld(pack, { seed: 'sea-032', userClubId: pack.league.clubIds[0] })
  const session = openSession(pack, base)
  const w = session.world
  // two divisions of ten clubs in the one league
  const clubs = [...w.leagues[0].clubIds].sort((a, b) => a - b)
  const d0 = clubs.slice(0, 10), d1 = clubs.slice(10)
  w.divisions = [{ clubIds: d0 }, { clubIds: d1 }]
  const division = (ids: ClubId[], fixture: number, scorers: { side: 'home' | 'away'; cloneId: CloneId }[] = []) => {
    const fx = roundRobin(ids)
    return {
      positions: ids,
      results: fx.map((_, i) => (i === fixture ? emptyResult(i, scorers) : emptyResult(i))),
      leagueMeans: null,
      sliderMeans: null,
    }
  }
  const atD0 = Object.values(w.clones).filter((c) => c.clubId !== null && d0.includes(c.clubId)).sort((a, b) => a.id - b.id)
  const atD1 = Object.values(w.clones).filter((c) => c.clubId !== null && d1.includes(c.clubId)).sort((a, b) => a.id - b.id)
  const a = atD0[0], b = atD1[0], c = atD0[1]
  w.seasonState = { season: 1, divisions: [division(d0, 0, [{ side: 'home', cloneId: a.id }]), division(d1, 0)], trainingInjuries: [] }
  w.phase = { kind: 'season-end', stage: { name: 'summary' } }
  session.derived = buildDerived(w)
  // an older record: no tables, scorers or cupGoals, with its user table, top scorer and champions
  const record: SeasonRecord = {
    season: 1,
    table: d0.map((clubId, i) => ({ clubId, points: 30 - i, goalDifference: 5 - i, goalsFor: 20 - i })),
    topScorers: [{ cloneId: a.id, dnaId: a.dnaId, clubId: d0[0], goals: 1 }],
    userClubId: w.userClubId,
    champions: [d0[0], d1[0]],
    finances: Object.values(w.clubs).map((club) => ({ clubId: club.id, ledger: { ...club.finance.season }, budgetK: club.finance.budgetK, popularity: club.popularity })),
  }
  w.history.seasons.push(record)
  delete w.history.cupGoals
  // season rows: A at a club of the user's division, B at the other division's, C split between the two
  a.seasons.push({ season: 1, clubId: d0[0], starts: 1, goals: 1 })
  b.seasons.push({ season: 1, clubId: d1[0], starts: 1, goals: 4 })
  c.seasons.push({ season: 1, clubId: d0[1], starts: 2, goals: 5, clubs: [{ clubId: d0[1], starts: 1, goals: 2 }, { clubId: d1[1], starts: 1, goals: 3 }] })
  assert.deepEqual(validateWorld(encodeWorld(w)), [], 'an older record without tables, scorers or cup goals is valid')

  // winners kept, top scorer and table only for the user's division
  assert.equal(record.champions?.length, 2)
  const seasons0 = honourSeasons(w, 0)
  assert.equal(seasons0.length, 1)
  assert.equal(seasons0[0].winnerId, record.champions![0])
  assert.equal(seasons0[0].table, true)
  assert.deepEqual(seasons0[0].best, record.topScorers.map((t) => ({ cloneId: t.cloneId, clubId: t.clubId, goals: t.goals })))
  const seasons1 = honourSeasons(w, 1)
  assert.equal(seasons1.length, 1)
  assert.equal(seasons1[0].winnerId, record.champions![1])
  assert.equal(seasons1[0].table, false)
  assert.deepEqual(seasons1[0].best, [])
  assert.equal(finalTable(record, 0)?.length, 10)
  assert.equal(finalTable(record, 1), null)

  // league goals of that season count only for the clubs of the user's table
  assert.deepEqual(allTimeScorers(w, 0), [{ cloneId: c.id, goals: 2 }, { cloneId: a.id, goals: 1 }])
  assert.deepEqual(allTimeScorers(w, 1), [])

  // views and rejections
  const honours0 = runQuery(session, { type: 'honours', competition: 0 })
  assertViewShape(honours0)
  if (honours0.kind === 'honours') {
    assert.equal(honours0.seasons[0].winnerId, record.champions![0])
    assert.equal(honours0.seasons[0].best.length, record.topScorers.length)
    assert.equal(honours0.seasons[0].table, true)
  }
  const honours1 = runQuery(session, { type: 'honours', competition: 1 })
  assertViewShape(honours1)
  if (honours1.kind === 'honours') {
    assert.equal(honours1.seasons[0].winnerId, record.champions![1])
    assert.deepEqual(honours1.seasons[0].best, [])
    assert.equal(honours1.seasons[0].table, false)
  }
  const table0 = runQuery(session, { type: 'honours-table', season: 1, division: 0 })
  assertViewShape(table0)
  assert.equal(table0.kind, 'honours-table')
  assert.deepEqual(runQuery(session, { type: 'honours-table', season: 1, division: 1 }), { kind: 'query-rejected', code: 'no-record' })
  assert.deepEqual(runQuery(session, { type: 'honours', competition: 2 }), { kind: 'query-rejected', code: 'unknown-division' })
  assert.deepEqual(runQuery(session, { type: 'honours', competition: FIRST_CUP }), { kind: 'query-rejected', code: 'unknown-cup' })
  assert.deepEqual(runQuery(session, { type: 'honours-table', season: 2, division: 0 }), { kind: 'query-rejected', code: 'no-record' })

  // a cup the world has with no season state yet (before matchday 1) is valid
  const twoLeagues = structuredClone(w)
  twoLeagues.leagues.push({ clubIds: [] })
  const cupView = runQuery({ pack, world: twoLeagues, derived: buildDerived(twoLeagues), journal: [], version: 0 }, { type: 'honours', competition: FIRST_CUP })
  assertViewShape(cupView)
  assert.equal(cupView.kind, 'honours')
  if (cupView.kind === 'honours') {
    assert.equal(cupView.competition, FIRST_CUP)
    assert.deepEqual(cupView.seasons, [])
  }
}
