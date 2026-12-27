// A division's table and scorers table, derived from its season's results (WM-28, WM-35;
// runtime-design §9.9, §19.1). Nothing here is stored.
import { WM35 } from './constants.ts'
import { schedule } from './fixtures.ts'
import type { CloneId, ClubId } from './ids.ts'
import { stream } from './rng.ts'
import type { DivisionId, MatchResult, StandingRow, World } from './types.ts'

/** One match as a table reads it. */
export interface TableMatch { homeId: ClubId; awayId: ClubId; homeGoals: number; awayGoals: number }

/** WM-35's criteria between two clubs level on points, in order. */
export type TieBreak = 'head-to-head' | 'goal-difference' | 'goals-scored' | 'lots'

/** The club a club level on points is told apart from, and the criterion that separates them. */
export interface TieOf { clubId: ClubId; by: TieBreak }

type HeadToHead = Map<string, { points: number; diff: number }>

/** The head-to-head mini-league's points and goal difference of each ordered pair over the matches. */
function headToHead(matches: Iterable<TableMatch>): HeadToHead {
  const h2h: HeadToHead = new Map()
  for (const f of matches) {
    for (const [k, o, own, opp] of [[f.homeId, f.awayId, f.homeGoals, f.awayGoals], [f.awayId, f.homeId, f.awayGoals, f.homeGoals]] as const) {
      const points = own > opp ? WM35.win : own === opp ? WM35.draw : WM35.loss
      const e = h2h.get(`${k}-${o}`) ?? { points: 0, diff: 0 }
      h2h.set(`${k}-${o}`, { points: e.points + points, diff: e.diff + own - opp })
    }
  }
  return h2h
}

/**
 * WM-35's key of a club within its tied group, highest first: the mini-league's points and goal difference over the whole
 * group, overall goal difference, goals scored and the seeded draw.
 */
function tieKey(row: StandingRow, tied: readonly StandingRow[], h2h: HeadToHead, draw: ReadonlyMap<ClubId, number>): readonly number[] {
  let points = 0, diff = 0
  for (const other of tied) {
    const e = h2h.get(`${row.clubId}-${other.clubId}`)
    if (e) { points += e.points; diff += e.diff }
  }
  return [points, diff, row.goalsFor - row.goalsAgainst, row.goalsFor, draw.get(row.clubId)!]
}

/**
 * WM-35 on the matches of a group of clubs: points; clubs level on points by the head-to-head mini-league over the whole
 * tied group (points, then goal difference), then overall goal difference, goals scored and `draw`, one uniform per club.
 */
export function orderTable(clubIds: readonly ClubId[], matches: Iterable<TableMatch>, draw: ReadonlyMap<ClubId, number>): StandingRow[] {
  const ids = [...clubIds].sort((a, b) => a - b)
  const rows = new Map<ClubId, StandingRow>(ids.map((clubId) => [clubId,
    { clubId, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0 }]))
  const list = [...matches]
  const h2h = headToHead(list)
  for (const f of list) {
    for (const [k, own, opp] of [[f.homeId, f.homeGoals, f.awayGoals], [f.awayId, f.awayGoals, f.homeGoals]] as const) {
      const row = rows.get(k)!
      row.played++
      if (own > opp) row.won++
      else if (own === opp) row.drawn++
      else row.lost++
      row.goalsFor += own
      row.goalsAgainst += opp
      row.points += own > opp ? WM35.win : own === opp ? WM35.draw : WM35.loss
    }
  }
  const byPoints = [...rows.values()].sort((a, b) => b.points - a.points)
  const out: StandingRow[] = []
  for (let i = 0; i < byPoints.length;) {
    let j = i
    while (j < byPoints.length && byPoints[j].points === byPoints[i].points) j++
    const tied = byPoints.slice(i, j)
    const key = new Map(tied.map((row) => [row.clubId, tieKey(row, tied, h2h, draw)]))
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

/** One division's table inputs: its clubs in position order, its matches so far and the seeded draw of every club. */
function tableInputs(world: World, upToMatchday: number, division: DivisionId): { clubIds: readonly ClubId[]; matches: TableMatch[]; draw: Map<ClubId, number> } {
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
  return { clubIds: st.positions, matches, draw }
}

/**
 * WM-35 on one division's results (division 0, the fixture's only one, by default), the seeded draw from
 * stream(seed, 'tiebreak', season), one uniform per club of every division in ascending id.
 */
export function standings(world: World, upToMatchday = Infinity, division: DivisionId = 0): StandingRow[] {
  const { clubIds, matches, draw } = tableInputs(world, upToMatchday, division)
  return orderTable(clubIds, matches, draw)
}

/**
 * WM-35 on a club of a division's table: the club it is level on points with that tells its place (the one directly above
 * it when that one is level, else the one directly below) and the first criterion that separates them; null when no other
 * club of the table has its points.
 */
export function tieOf(world: World, clubId: ClubId, upToMatchday = Infinity, division: DivisionId = 0): TieOf | null {
  const { clubIds, matches, draw } = tableInputs(world, upToMatchday, division)
  const table = orderTable(clubIds, matches, draw)
  const at = table.findIndex((row) => row.clubId === clubId)
  if (at < 0) return null
  const row = table[at]
  const above = at > 0 && table[at - 1].points === row.points ? table[at - 1] : null
  const below = at + 1 < table.length && table[at + 1].points === row.points ? table[at + 1] : null
  const other = above ?? below
  if (!other) return null
  const tied = table.filter((r) => r.points === row.points)
  const h2h = headToHead(matches)
  const mine = tieKey(row, tied, h2h, draw), theirs = tieKey(other, tied, h2h, draw)
  const differs = mine.findIndex((v, i) => v !== theirs[i])
  const by: TieBreak = differs <= 1 ? 'head-to-head' : differs === 2 ? 'goal-difference' : differs === 3 ? 'goals-scored' : 'lots'
  return { clubId: other.clubId, by }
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
