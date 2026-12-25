// A division's table and scorers table, derived from its season's results (WM-28, WM-35;
// runtime-design §9.9, §19.1). Nothing here is stored.
import { WM35 } from './constants.ts'
import { schedule } from './fixtures.ts'
import type { CloneId, ClubId } from './ids.ts'
import { stream } from './rng.ts'
import type { DivisionId, MatchResult, StandingRow, World } from './types.ts'

/** One match as a table reads it. */
export interface TableMatch { homeId: ClubId; awayId: ClubId; homeGoals: number; awayGoals: number }

/**
 * WM-35 on the matches of a group of clubs: points; clubs level on points by the head-to-head mini-league over the whole
 * tied group (points, then goal difference), then overall goal difference, goals scored and `draw`, one uniform per club.
 */
export function orderTable(clubIds: readonly ClubId[], matches: Iterable<TableMatch>, draw: ReadonlyMap<ClubId, number>): StandingRow[] {
  const ids = [...clubIds].sort((a, b) => a - b)
  const rows = new Map<ClubId, StandingRow>(ids.map((clubId) => [clubId,
    { clubId, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0 }]))
  const h2h = new Map<string, { points: number; diff: number }>()
  for (const f of matches) {
    for (const [k, o, own, opp] of [[f.homeId, f.awayId, f.homeGoals, f.awayGoals], [f.awayId, f.homeId, f.awayGoals, f.homeGoals]] as const) {
      const row = rows.get(k)!
      const points = own > opp ? WM35.win : own === opp ? WM35.draw : WM35.loss
      row.played++
      if (own > opp) row.won++
      else if (own === opp) row.drawn++
      else row.lost++
      row.goalsFor += own
      row.goalsAgainst += opp
      row.points += points
      const e = h2h.get(`${k}-${o}`) ?? { points: 0, diff: 0 }
      h2h.set(`${k}-${o}`, { points: e.points + points, diff: e.diff + own - opp })
    }
  }
  const byPoints = [...rows.values()].sort((a, b) => b.points - a.points)
  const out: StandingRow[] = []
  for (let i = 0; i < byPoints.length;) {
    let j = i
    while (j < byPoints.length && byPoints[j].points === byPoints[i].points) j++
    const tied = byPoints.slice(i, j)
    const key = new Map(tied.map((row) => {
      let points = 0, diff = 0
      for (const other of tied) {
        const e = h2h.get(`${row.clubId}-${other.clubId}`)
        if (e) { points += e.points; diff += e.diff }
      }
      return [row.clubId, [points, diff, row.goalsFor - row.goalsAgainst, row.goalsFor, draw.get(row.clubId)!]]
    }))
    tied.sort((a, b) => {
      const x = key.get(a.clubId)!, y = key.get(b.clubId)!
      for (let n = 0; n < x.length; n++) if (x[n] !== y[n]) return y[n] - x[n]
      return 0
    })
    out.push(...tied)
    i = j
  }
  return out
}

/**
 * WM-35 on one division's results (division 0, the fixture's only one, by default), the seeded draw from
 * stream(seed, 'tiebreak', season), one uniform per club of every division in ascending id.
 */
export function standings(world: World, upToMatchday = Infinity, division: DivisionId = 0): StandingRow[] {
  const st = world.seasonState.divisions[division]
  const fx = schedule(st.positions)
  const rng = stream(world.seed, 'tiebreak', world.seasonState.season)
  const draw = new Map(world.seasonState.divisions.flatMap((v) => v.positions).sort((a, b) => a - b).map((k) => [k, rng.next()]))
  const matches: TableMatch[] = []
  for (const r of st.results) {
    if (!r || fx[r.fixture].matchday > upToMatchday) continue
    const f = fx[r.fixture]
    matches.push({ homeId: f.homeId, awayId: f.awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals })
  }
  return orderTable(st.positions, matches, draw)
}

/** Goals per clone over a list of results, own goals excluded, by goals then clone id (WM-28); the one count of scorers. */
export function goalsOver(results: Iterable<MatchResult | null>): { cloneId: CloneId; goals: number }[] {
  const goals = new Map<CloneId, number>()
  for (const r of results) {
    if (!r) continue
    for (const g of r.scorers) if (g.cloneId !== null) goals.set(g.cloneId, (goals.get(g.cloneId) ?? 0) + 1)
  }
  return [...goals].map(([cloneId, n]) => ({ cloneId, goals: n })).sort((a, b) => b.goals - a.goals || a.cloneId - b.cloneId)
}

/** Goals per clone over one division's results (division 0 by default), own goals excluded, by goals then clone id (WM-28). */
export function scorers(world: World, division: DivisionId = 0): { cloneId: CloneId; goals: number }[] {
  return goalsOver(world.seasonState.divisions[division].results)
}
