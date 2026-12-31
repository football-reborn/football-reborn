// The roll of honour and the past final tables of the career's competitions (runtime-design §5.7, §9.14): the
// winners, top scorers and final tables of finished seasons, a division's or a cup's roll of honour, and the all-time
// scorers of a division or a cup. Nothing here changes the world or draws randomness.
import { cupCompetition, cupOfCompetition, cupScorers, cupState } from './cups.ts'
import type { CloneId, ClubId } from './ids.ts'
import { FIRST_CUP } from './lineup.ts'
import { scorers } from './standings.ts'
import type { Competition, DivisionId, SeasonRecord, SeasonRow, World } from './types.ts'

/** One season's winner and top scorers in a competition, as the roll of honour shows it. */
export interface HonourSeason {
  season: number
  winnerId: ClubId
  best: { cloneId: CloneId; clubId: ClubId | null; goals: number }[]
  table: boolean
}
/** One row of a past season's final table. */
export interface HonourTableRow { clubId: ClubId; points: number; goalDifference: number; goalsFor: number }
/** A club's titles in a competition: the count and the season of its last win. */
export interface HonourTitle { clubId: ClubId; titles: number; last: number }

const isDivision = (competition: Competition): boolean => competition < FIRST_CUP

/**
 * The division whose champion is a club of the record's table: an older record keeps only the user's table, so its
 * champion names the division that table belongs to; null when champions is absent.
 */
function recordUserDivision(record: SeasonRecord): DivisionId | null {
  if (!record.champions) return null
  const clubs = new Set(record.table.map((r) => r.clubId))
  const division = record.champions.findIndex((clubId) => clubs.has(clubId))
  return division < 0 ? null : division
}

/**
 * The final table of `division` in `record`: the record's own table for the division when it holds one, else the user's
 * table of an older record; null when the record holds neither.
 */
export function finalTable(record: SeasonRecord, division: DivisionId): HonourTableRow[] | null {
  const table = record.tables?.[division]
  if (table) return table.map(([clubId, points, goalDifference, goalsFor]) => ({ clubId, points, goalDifference, goalsFor }))
  if (division === recordUserDivision(record)) return record.table.map((r) => ({ ...r }))
  return null
}

/** The winner of a competition in a record; null when the record does not know it. */
function winnerOf(record: SeasonRecord, competition: Competition): ClubId | null {
  if (isDivision(competition)) return record.champions?.[competition] ?? null
  return record.cups?.find((c) => cupCompetition(c.cup) === competition)?.winnerId ?? null
}

/**
 * The top scorers of a competition in a record: from the record's `scorers`, or from the user's `topScorers` for an older
 * record's user division; empty when the record has neither.
 */
function bestOf(record: SeasonRecord, competition: Competition): { cloneId: CloneId; clubId: ClubId | null; goals: number }[] {
  const entry = record.scorers?.find((s) => s.competition === competition)
  if (entry) return entry.best.map((b) => ({ cloneId: b.cloneId, clubId: b.clubId, goals: entry.goals }))
  if (!record.scorers && isDivision(competition) && competition === recordUserDivision(record)) {
    return record.topScorers.map((t) => ({ cloneId: t.cloneId, clubId: t.clubId, goals: t.goals }))
  }
  return []
}

/** The roll of honour of a division or a cup: every finished season that knows its winner, newest first. */
export function honourSeasons(world: World, competition: Competition): HonourSeason[] {
  const out: HonourSeason[] = []
  for (const record of [...world.history.seasons].sort((a, b) => b.season - a.season)) {
    const winnerId = winnerOf(record, competition)
    if (winnerId === null) continue
    out.push({
      season: record.season,
      winnerId,
      best: bestOf(record, competition),
      table: isDivision(competition) && finalTable(record, competition) !== null,
    })
  }
  return out
}

/** A competition's titles by club: most titles first, then the most recent win, then club id. */
export function titles(world: World, competition: Competition): HonourTitle[] {
  const byClub = new Map<ClubId, { titles: number; last: number }>()
  for (const season of honourSeasons(world, competition)) {
    const entry = byClub.get(season.winnerId) ?? { titles: 0, last: season.season }
    entry.titles++
    entry.last = Math.max(entry.last, season.season)
    byClub.set(season.winnerId, entry)
  }
  return [...byClub].map(([clubId, entry]) => ({ clubId, titles: entry.titles, last: entry.last }))
    .sort((a, b) => b.titles - a.titles || b.last - a.last || a.clubId - b.clubId)
}

/**
 * The all-time scorers of a division or a cup, goals above zero, most goals first then clone id. A division's goals are
 * its clones' season rows at the clubs of that division's final table, each season's clubs read once; a cup's come from
 * `history.cupGoals`. The season in play adds its goals until it has a record.
 */
export function allTimeScorers(world: World, competition: Competition): { cloneId: CloneId; goals: number }[] {
  const totals = new Map<CloneId, number>()
  const add = (cloneId: CloneId, goals: number) => { if (goals > 0) totals.set(cloneId, (totals.get(cloneId) ?? 0) + goals) }
  const hasRecord = world.history.seasons.some((r) => r.season === world.seasonState.season)
  if (isDivision(competition)) {
    const clubsBySeason = new Map<number, Set<ClubId>>()
    for (const record of world.history.seasons) {
      const table = finalTable(record, competition)
      clubsBySeason.set(record.season, new Set((table ?? []).map((r) => r.clubId)))
    }
    const addRows = (cloneId: CloneId, rows: readonly SeasonRow[]) => {
      for (const row of rows) {
        const clubs = clubsBySeason.get(row.season)
        if (!clubs) continue
        if (row.clubs) {
          for (const entry of row.clubs) if (clubs.has(entry.clubId)) add(cloneId, entry.goals)
        } else if (row.clubId !== null && clubs.has(row.clubId)) add(cloneId, row.goals)
      }
    }
    for (const c of Object.values(world.clones)) addRows(c.id, c.seasons)
    for (const r of Object.values(world.history.retired)) addRows(r.cloneId, r.seasons)
    if (!hasRecord) for (const s of scorers(world, competition)) add(s.cloneId, s.goals)
  } else {
    for (const [id, goals] of Object.entries(world.history.cupGoals?.[competition] ?? {})) add(Number(id) as CloneId, goals)
    if (!hasRecord) {
      const state = cupState(world, cupOfCompetition(competition))
      if (state) for (const s of cupScorers(state)) add(s.cloneId, s.goals)
    }
  }
  return [...totals].map(([cloneId, goals]) => ({ cloneId, goals }))
    .filter((s) => s.goals > 0)
    .sort((a, b) => b.goals - a.goals || a.cloneId - b.cloneId)
}
