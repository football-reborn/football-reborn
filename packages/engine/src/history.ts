// Season history (runtime-design §5.7, §9.14): one record per finished season, written on entering the
// summary. Every clone tied on the most goals shares the top-scorer award (WM-28, GQ-8). No per-clone
// star history is kept. Each clone keeps its own season and trophy rows, and a retired clone's record
// stays in history.retired for the whole career (WM-148).
import { ageOf } from './ageing.ts'
import { clubIdsOf } from './club-index.ts'
import { WM39 } from './constants.ts'
import { cupCompetition, cupScorers, cupWinner } from './cups.ts'
import { userDivision } from './fixtures.ts'
import type { CloneId, ClubId, Season } from './ids.ts'
import { scorers, standings } from './standings.ts'
import { seasonByClub, splitSeasonClubs } from './season-clubs.ts'
import { MOVE_KINDS } from './transfer-record.ts'
import type { Clone, CloneName, CloneRecord, CoachClone, CoachRecord, ClubSeason, Competition, DivisionId, SeasonRecord, Session, UserManager, World } from './types.ts'

/**
 * The record of the season in play: the final table and top scorers of the user's division, the Liga Prima of the user's
 * league without a club (WM-135), the user's club or null, each division's champion, each cup's winner (WM-131), every
 * division's final table and each division's and cup's top scorers, and every club's ledger, budget and popularity as
 * they stand. It is not stored here.
 */
export function recordSeason(session: Session): SeasonRecord {
  const { world } = session
  const division = userDivision(world)
  const tables = world.divisions.map((_, d) => standings(world, Infinity, d))
  const goals = scorers(world, division)
  const best = goals.length ? goals[0].goals : 0
  const topOf = (list: { cloneId: CloneId; goals: number }[], competition: Competition) => {
    const top = list[0]?.goals ?? 0
    return top > 0
      ? [{ competition, goals: top, best: list.filter((g) => g.goals === top).map((g) => ({ cloneId: g.cloneId, clubId: world.clones[g.cloneId]?.clubId ?? null })) }]
      : []
  }
  return {
    season: world.season,
    table: tables[division].map((r) => ({ clubId: r.clubId, points: r.points, goalDifference: r.goalsFor - r.goalsAgainst, goalsFor: r.goalsFor })),
    topScorers: goals.filter((g) => best > 0 && g.goals === best).map((g) => {
      const clone = world.clones[g.cloneId]
      return { cloneId: g.cloneId, dnaId: clone.dnaId, clubId: clone.clubId, goals: g.goals }
    }),
    userClubId: world.userClubId,
    champions: tables.map((t) => t[0].clubId),
    finances: clubIdsOf(world).map((clubId) => {
      const { finance, popularity } = world.clubs[clubId]
      return { clubId, ledger: { ...finance.season }, budgetK: finance.budgetK, popularity }
    }),
    tables: tables.map((t) => t.map((r): [ClubId, number, number, number] => [r.clubId, r.points, r.goalsFor - r.goalsAgainst, r.goalsFor])),
    scorers: [
      ...world.divisions.flatMap((_, d) => topOf(scorers(world, d), d)),
      ...(world.seasonState.cups ?? []).flatMap((st) => topOf(cupScorers(st), cupCompetition(st.cup))),
    ],
    ...(world.seasonState.cups ? { cups: world.seasonState.cups.flatMap((st) => { const w = cupWinner(st); return w === null ? [] : [{ cup: st.cup, winnerId: w }] }) } : {}),
  }
}

/** Adds the goals each clone scored in each cup of the season in play to the career's cup totals. */
export function addCupGoals(world: World): void {
  const cups = world.seasonState.cups
  if (!cups?.length) return
  const byCup = (world.history.cupGoals ??= {})
  for (const st of cups) {
    const competition = cupCompetition(st.cup)
    const totals = (byCup[competition] ??= {})
    for (const { cloneId, goals } of cupScorers(st)) totals[cloneId] = (totals[cloneId] ?? 0) + goals
  }
}

/** a season's average rating as the card shows it, to one decimal, in tenths: `ratingHalves / starts / 2`; `starts` above 0. */
export const averageTenths = (ratingHalves: number, starts: number): number => Math.round((ratingHalves / starts / 2) * 10)

/**
 * WM-148 on entering the summary, before the rollover resets the season stats: one season row per living clone with
 * its club at this moment, and one trophy row per clone eligible to play (WM-39) at a winner: the champion of each
 * division, the competition its division id, then the winner of each cup, the competition the cup's (8–13). A row with
 * starts keeps the season's average rating in tenths, the average the card's season row shows.
 */
export function addSeasonRows(world: World): void {
  const season = world.season
  const tables = world.divisions.map((_, k) => standings(world, Infinity, k))
  const placed = new Map<ClubId, { place: number; division: DivisionId }>()
  tables.forEach((table, division) => table.forEach((row, i) => placed.set(row.clubId, { place: i + 1, division })))
  const won = new Map<ClubId, Competition[]>()
  const add = (k: ClubId, competition: Competition) => won.set(k, [...(won.get(k) ?? []), competition])
  tables.forEach((table, k) => add(table[0].clubId, k))
  for (const st of world.seasonState.cups ?? []) { const w = cupWinner(st); if (w !== null) add(w, cupCompetition(st.cup)) }
  const candidates = new Set<CloneId>()
  for (const m of world.transfers ?? []) if (m[0] === season) candidates.add(m[3])
  for (const n of world.news ?? []) if (n.season === season && MOVE_KINDS.has(n.kind)) candidates.add(n.cloneId)
  for (const c of Object.values(world.clones)) if (c.seasonStats.starts > 0 || c.seasonStats.goals > 0) candidates.add(c.id)
  const split = seasonByClub(world, candidates)
  for (const c of Object.values(world.clones)) {
    const st = c.seasonStats
    const byClub = split.get(c.id)
    const clubs: ClubSeason[] | undefined = byClub && splitSeasonClubs(byClub, c.clubId).map(({ clubId, stats }) => ({
      clubId, starts: stats.starts, goals: stats.goals,
      ...(stats.starts > 0 ? { ratingTenths: averageTenths(stats.ratingHalves, stats.starts) } : {}),
    }))
    c.seasons.push(st.starts
      ? { season, clubId: c.clubId, starts: st.starts, goals: st.goals, ratingTenths: averageTenths(st.ratingHalves, st.starts), ...(clubs?.length ? { clubs } : {}) }
      : { season, clubId: c.clubId, starts: 0, goals: st.goals, ...(clubs?.length ? { clubs } : {}) })
    const competitions = c.clubId === null ? undefined : won.get(c.clubId)
    if (competitions && ageOf(c, world.season) >= WM39.eligibleAge) for (const competition of competitions) c.trophies.push({ season, competition })
  }
  // WM-238: every coach clone in id order, then the user's manager at the user's club; no bound of age
  const coaches: [Coach, ClubId | null][] = Object.values(world.coaches ?? {}).sort((a, b) => a.id - b.id).map((c) => [c, c.clubId])
  if (world.userManager) coaches.push([world.userManager, world.userClubId])
  for (const [c, clubId] of coaches) {
    const at = clubId === null ? undefined : placed.get(clubId)
    c.seasons.push({ season, clubId, ...(at ? { place: at.place, division: at.division } : {}) })
    for (const competition of clubId === null ? [] : won.get(clubId) ?? []) c.trophies.push({ season, competition })
  }
}
type Coach = CoachClone | UserManager

/** The record a coach clone or the user's manager leaves when he retires after `season` (WM-238), copied so the career keeps it unchanged. */
export function retireCoach(coach: Coach, season: Season, user: boolean): CoachRecord {
  return {
    dnaId: coach.dnaId, name: { ...coach.name }, birthSeason: coach.birthSeason, retiredSeason: season, user,
    seasons: coach.seasons.map((r) => ({ ...r })), trophies: coach.trophies.map((r) => ({ ...r })),
  }
}

/** The record a clone leaves when it retires after `season` (WM-148), copied so the career can keep it unchanged. */
export function retireClone(clone: Clone, season: Season): CloneRecord {
  return {
    cloneId: clone.id, dnaId: clone.dnaId, name: { ...clone.name }, birthSeason: clone.birthSeason, retiredSeason: season,
    seasons: clone.seasons.map((r) => ({ ...r })), trophies: clone.trophies.map((r) => ({ ...r })),
  }
}

/** A living clone's name, else a retired clone's; null for a clone that left no record. */
export const nameOf = (world: World, cloneId: CloneId): CloneName | null =>
  world.clones[cloneId]?.name ?? world.history.retired[cloneId]?.name ?? null
