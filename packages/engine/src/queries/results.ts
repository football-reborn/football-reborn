// The queries on what was played: tables, fixtures, scorers, results, cups and match reports.
import { WM18, WM34, WM136, WM214 } from '../constants.ts'
import { cupDateMatches, cupGroupFixtures, cupGroupTable, cupScorers, cupStage, cupState } from '../cups.ts'
import { matchAttendance } from '../finance.ts'
import { fixtureList, matchdayOf, userDivision, userLeague } from '../fixtures.ts'
import { watchState } from '../friendlies.ts'
import type { CloneId, ClubId } from '../ids.ts'
import { FIRST_CUP, FRIENDLY } from '../lineup.ts'
import { matchStateView, recordView, type MatchRecordView } from '../match-view.ts'
import { refereeView } from '../people.ts'
import type { ViewOf } from '../queries.ts'
import { hasReport, matchRecord } from '../report.ts'
import { scorers, standings } from '../standings.ts'
import type { CupId, CupState, DivisionId, Friendly, MatchResult, Session, Slot, StandingRow, World } from '../types.ts'
import {
  nameById, viewContext, type FixtureRowView, type FriendlyResultView, type GoalView, type MatchdayResultView, type MatchReportView, type QueryRejectedView,
  type ResultFixtureView, type ScorerRowView, type StandingRowView, type ViewContext,
} from '../views.ts'
import { isInt, isObject, optional, reject, type Answers, type Ask, type Asked } from './ask.ts'
import { sackedAfter } from './career.ts'

export const positioned = (rows: StandingRow[]): StandingRowView[] => rows.map((r, i) => ({ position: i + 1, ...r }))

/** A scorers count as rows: the clone's name and today's club; the one mapping of a scorers view and of a cup's top scorers. */
export const scorerRows = (ctx: ViewContext, world: World, rows: { cloneId: CloneId; goals: number }[]): ScorerRowView[] =>
  rows.map((s) => ({ cloneId: s.cloneId, name: nameById(ctx, s.cloneId), clubId: world.clones[s.cloneId]?.clubId ?? null, goals: s.goals }))

/** A result's goals in the order scored, each with its scorer, minute and penalty mark; the one place a goal's view is built. */
export function goalsOf(ctx: ViewContext, r: MatchResult): GoalView[] {
  return r.scorers.map((g, i) => ({
    cloneId: g.cloneId, name: g.cloneId === null ? null : nameById(ctx, g.cloneId), side: g.side,
    minute: r.goalMinutes[i]?.minute ?? 0, plus: r.goalMinutes[i]?.plus ?? 0, penalty: g.penalty === true,
    ownBy: g.ownBy ?? null, ownName: g.ownBy === undefined ? null : nameById(ctx, g.ownBy),
  }))
}

/** Each side's ratings (WM-68): the starters on their formation slots, then the substitutes on the slot of the clone they replaced. */
export function ratingsOf(ctx: ViewContext, r: MatchResult): MatchdayResultView['fixtures'][number]['ratings'] {
  const out: MatchdayResultView['fixtures'][number]['ratings'] = []
  for (const side of ['home', 'away'] as const) {
    const lineup = r.lineups[side], slots = WM18.formations[lineup.formation], slotOf = new Map<CloneId, Slot>()
    const ids = [...lineup.starters]
    lineup.starters.forEach((id, i) => slotOf.set(id, slots[i]))
    for (const s of r.substitutions) {
      if (s.side !== side) continue
      ids.push(s.inId)
      slotOf.set(s.inId, slotOf.get(s.outId)!)
    }
    r.ratings[side].forEach((rating, i) => {
      const cloneId = ids[i]
      out.push({ cloneId, name: nameById(ctx, cloneId), side, slot: slotOf.get(cloneId)!, rating })
    })
  }
  return out
}

/** a played match's report: the score, each goal in the order scored, and the cards, the changes and the injuries with their minutes. */
export function matchReport(ctx: ViewContext, homeId: ClubId, awayId: ClubId, r: MatchResult): MatchReportView {
  return {
    homeId, awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals, scorers: goalsOf(ctx, r),
    cards: r.cards.map((c) => ({ cloneId: c.cloneId, name: nameById(ctx, c.cloneId), side: c.side, kind: c.kind, minute: c.minute, plus: c.plus })),
    changes: r.substitutions.map((c) => ({
      side: c.side, outId: c.outId, outName: nameById(ctx, c.outId), inId: c.inId, inName: nameById(ctx, c.inId), minute: c.minute, plus: c.plus,
    })),
    injuries: r.injuries.map((i) => ({ cloneId: i.cloneId, name: nameById(ctx, i.cloneId), side: i.side, matchdays: i.matchdays, minute: i.minute, plus: i.plus })),
  }
}

/**
 * one played match in full: its report, with the injuries' minutes, and the ratings. `at`, its competition and
 * fixture, as match-record takes them (−1 each when unknown), and whether its record opens now.
 */
export function resultFixture(ctx: ViewContext, homeId: ClubId, awayId: ClubId, r: MatchResult, at: { competition: number; fixture: number } | null): ResultFixtureView {
  const { scorers, cards, changes, injuries } = matchReport(ctx, homeId, awayId, r)
  return {
    competition: at?.competition ?? -1, fixture: at?.fixture ?? -1, report: at !== null && hasReport(ctx.session, at.competition, at.fixture),
    homeId, awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals, scorers, ratings: ratingsOf(ctx, r), injuries, cards, changes,
    referee: refereeView(ctx.pack, r.referee),
  }
}

/**
 * WM-218: the friendlies of `day` played so far: the user's in full, and those of the user's league's clubs, his own first,
 * then his division's, then the league's other division's, each in the draw's order (the newspaper's Friendlies section's order).
 */
function friendlyResult(ctx: ViewContext, day: number): FriendlyResultView {
  const { world } = ctx, user = world.userClubId, all = world.seasonState.friendlies ?? []
  const league = new Set(world.leagues[userLeague(world)].clubIds), division = new Set(world.divisions[userDivision(world)].clubIds)
  const rank = (f: Friendly) => (f.homeId === user || f.awayId === user ? 0 : division.has(f.homeId) || division.has(f.awayId) ? 1 : 2)
  const played = all.map((f, index) => ({ f, index })).filter(({ f }) => f.day === day && f.result !== null)
  const mine = user === null ? undefined : played.find(({ f }) => f.homeId === user || f.awayId === user)
  const results = played.filter(({ f }) => league.has(f.homeId) || league.has(f.awayId))
    .sort((a, b) => rank(a.f) - rank(b.f) || a.index - b.index)
    .map(({ f, index }) => ({ homeId: f.homeId, awayId: f.awayId, homeGoals: f.result!.homeGoals, awayGoals: f.result!.awayGoals, index, watch: watchState(ctx.session, index) === 'open', report: hasReport(ctx.session, FRIENDLY, index) }))
  const own = mine ? resultFixture(ctx, mine.f.homeId, mine.f.awayId, mine.f.result!, { competition: FRIENDLY, fixture: mine.index }) : null
  return { kind: 'friendly-result', season: world.season, day, own, results }
}

function fixtureRows(world: World, division: DivisionId, matchday: number | null): FixtureRowView[] {
  const results = world.seasonState.divisions[division].results
  return fixtureList(world, division).filter((f) => matchday === null || f.matchday === matchday).map((f) => ({
    index: f.index, matchday: f.matchday, homeId: f.homeId, awayId: f.awayId,
    homeGoals: results[f.index]?.homeGoals ?? null, awayGoals: results[f.index]?.awayGoals ?? null,
  }))
}

/** The division a query names, the user's by default; null for one the world does not hold. */
export function divisionArg(world: World, x: unknown): DivisionId | null {
  if (x === undefined) return userDivision(world)
  return isInt(x) && x >= 0 && x < world.divisions.length ? x : null
}

function cupArg(world: World, x: unknown): CupState | null {
  if (!isObject(x)) return null
  if (x.kind === 'league' && isInt(x.league) && x.league >= 0 && x.league < world.leagues.length) return cupState(world, { kind: 'league', league: x.league })
  if (x.kind === 'continental' && (x.cup === 0 || x.cup === 1)) return cupState(world, { kind: 'continental', cup: x.cup })
  return null
}

/** the record the session kept of a cup result, as match-record takes it; null when none is kept. A kept report of the cup match counts too. */
function cupRecordOf(session: Session, result: MatchResult, at?: { competition: number; fixture: number }): { competition: number; fixture: number } | null {
  const kept = session.records?.find((r) => r.competition >= FIRST_CUP && r.competition < FRIENDLY && r.result === result)
  if (kept) return { competition: kept.competition, fixture: kept.fixture }
  if (at && session.reports?.some((r) => r.season === session.world.season && r.competition === at.competition && r.fixture === at.fixture)) return at
  return null
}

/**
 * the records of the date just played that wait in `packing` as the `match-record` query gives them, and empties `packing`.
 * The host calls it synchronously after a date and packs each view into `reports`.
 */
export function takePacking(session: Session): MatchRecordView[] {
  const records = session.packing ?? []
  session.packing = []
  if (!records.length) return []
  const ctx = viewContext(session)
  return records.map((r) => {
    const { homeId, awayId } = r.m.ctx.fixture
    return {
      kind: 'match-record' as const, competition: r.competition, fixture: r.fixture,
      result: resultFixture(ctx, homeId, awayId, r.result, { competition: r.competition, fixture: r.fixture }), record: recordView(ctx, r),
    }
  })
}

function standingsQuery(q: Asked<'standings'>, { world }: Ask): ViewOf['standings'] | QueryRejectedView {
  const division = divisionArg(world, q.division)
  if (division === null) return reject('unknown-division')
  return { kind: 'standings', season: world.seasonState.season, division, rows: positioned(standings(world, Infinity, division)) }
}

function fixturesQuery(q: Asked<'fixtures'>, { world }: Ask): ViewOf['fixtures'] | QueryRejectedView {
  const division = divisionArg(world, q.division)
  if (division === null) return reject('unknown-division')
  if (!optional(q.matchday, (m) => isInt(m) && m >= 1 && m <= WM34.matchdays)) return reject('unknown-matchday')
  return { kind: 'fixtures', season: world.seasonState.season, division, matchday: q.matchday ?? null, fixtures: fixtureRows(world, division, q.matchday ?? null) }
}

function scorersQuery(q: Asked<'scorers'>, { world, ctx }: Ask): ViewOf['scorers'] | QueryRejectedView {
  const division = divisionArg(world, q.division)
  if (division === null) return reject('unknown-division')
  const rows = scorerRows(ctx, world, scorers(world, division))
  return { kind: 'scorers', season: world.seasonState.season, division, rows }
}

function matchdayResultQuery(q: Asked<'matchday-result'>, { world, user, ctx }: Ask): ViewOf['matchday-result'] | QueryRejectedView {
  const division = divisionArg(world, q.division)
  if (division === null) return reject('unknown-division')
  if (!isInt(q.matchday) || q.matchday < 1 || q.matchday > WM34.matchdays) return reject('unknown-matchday')
  const results = world.seasonState.divisions[division].results
  const fixtures = fixtureList(world, division).filter((f) => f.matchday === q.matchday && results[f.index])
    .map((f) => resultFixture(ctx, f.homeId, f.awayId, results[f.index]!, { competition: division, fixture: f.index }))
  // on the cup day, the attendance of the user's home league match of its matchday, whose event comes with the close
  let gate: MatchdayResultView['gate'] = null
  // (a step run alone leaves the phase on the day once the cup day's field is gone, CUP-017)
  if (world.phase.kind === 'cup-day' && world.seasonState.cupDay !== undefined && matchdayOf(world.phase) === q.matchday) {
    const f = fixtureList(world, division).find((x) => x.matchday === q.matchday && x.homeId === user && results[x.index])
    if (f) gate = { fixture: f.index, clubId: f.homeId, attendance: matchAttendance(world, f.homeId, f.awayId), capacity: world.clubs[f.homeId].capacity }
  }
  return { kind: 'matchday-result', matchday: q.matchday, division, fixtures, gate }
}

/** the cup day's results of `date`, in the user's league cup and the two continental cups, his own in full */
function cupDayResultQuery(q: Asked<'cup-day-result'>, { session, world, user, ctx }: Ask): ViewOf['cup-day-result'] | QueryRejectedView {
  if (!isInt(q.date) || q.date < 1 || q.date > WM136.final) return reject('unknown-matchday')
  const date = q.date
  const club = user ?? sackedAfter(world, date)
  const cups = [{ kind: 'league', league: userLeague(world) } as CupId, { kind: 'continental', cup: 0 } as CupId, { kind: 'continental', cup: 1 } as CupId]
  let own: ResultFixtureView | null = null
  const rows = cups.flatMap((cup) => {
    const st = cupState(world, cup)
    const played = st ? cupDateMatches(st, date).flatMap((m) => (m.result ? [{ m, result: m.result }] : [])) : []
    // the user's cup match of the date in full, for its summary
    const mine = played.find(({ m }) => club !== null && (m.homeId === club || m.awayId === club))
    // the user's cup match's report, from the record the date kept of it
    if (mine) own = resultFixture(ctx, mine.m.homeId, mine.m.awayId, mine.result, cupRecordOf(session, mine.result, { competition: mine.m.k, fixture: mine.m.index }))
    const matches = played.map(({ m, result }) => ({
      homeId: m.homeId, awayId: m.awayId, neutral: m.neutral, knockout: m.knockout, homeGoals: result.homeGoals, awayGoals: result.awayGoals,
      extraTime: 'extraTime' in result ? result.extraTime : false, penaltiesWinner: ('penaltiesWinner' in result ? result.penaltiesWinner : null) ?? null,
      scorers: goalsOf(ctx, result),
    }))
    return matches.length ? [{ cup: structuredClone(cup), stage: cupStage(cup, date), matches }] : []
  })
  return { kind: 'cup-day-result', date, cups: rows, own }
}

/** a played league fixture or cup match in full */
function matchResultQuery(q: Asked<'match-result'>, { session, world, ctx }: Ask): ViewOf['match-result'] | QueryRejectedView {
  if (q.cup !== undefined) {
    const st = cupArg(world, q.cup)
    if (!st) return reject('unknown-cup')
    if (!isInt(q.date) || !isInt(q.homeId) || !isInt(q.awayId)) return reject('not-played')
    const m = cupDateMatches(st, q.date).find((x) => x.homeId === q.homeId && x.awayId === q.awayId && x.result !== null)
    if (!m) return reject('not-played')
    const r = m.result!
    return {
      kind: 'match-result', fixture: resultFixture(ctx, m.homeId, m.awayId, r, cupRecordOf(session, r, { competition: m.k, fixture: m.index })),
      division: null, cup: structuredClone(st.cup), matchday: q.date, stage: cupStage(st.cup, q.date),
      neutral: m.neutral, extraTime: 'extraTime' in r ? r.extraTime : false,
      penaltiesWinner: ('penaltiesWinner' in r ? r.penaltiesWinner : null) ?? null,
    }
  }
  if (!isInt(q.division)) return reject('unknown-division')
  const division = divisionArg(world, q.division)
  if (division === null) return reject('unknown-division')
  if (!isInt(q.index)) return reject('not-played')
  const f = fixtureList(world, division).find((x) => x.index === q.index)
  const r = world.seasonState.divisions[division].results[q.index]
  if (!f || !r) return reject('not-played')
  return {
    kind: 'match-result', fixture: resultFixture(ctx, f.homeId, f.awayId, r, { competition: division, fixture: f.index }),
    division, cup: null, matchday: f.matchday, stage: null, neutral: false, extraTime: false, penaltiesWinner: null,
  }
}

function friendlyResultQuery(q: Asked<'friendly-result'>, { ctx }: Ask): ViewOf['friendly-result'] | QueryRejectedView {
  if (!isInt(q.day) || !(WM214.days as readonly number[]).includes(q.day)) return reject('unknown-day')
  return friendlyResult(ctx, q.day)
}

function cupQuery(q: Asked<'cup'>, { world, ctx }: Ask): ViewOf['cup'] | QueryRejectedView {
  const st = cupArg(world, q.cup)
  if (!st) return reject('unknown-cup')
  const k = st.cup
  return {
    kind: 'cup', cup: structuredClone(k),
    rounds: st.rounds.map((r) => ({
      date: r.date,
      ties: r.ties.map((t) => ({
        homeId: t.homeId, awayId: t.awayId, neutral: t.neutral,
        result: t.result ? {
          homeGoals: t.result.homeGoals, awayGoals: t.result.awayGoals, extraTime: t.result.extraTime,
          penaltiesWinner: t.result.penaltiesWinner ?? null, scorers: goalsOf(ctx, t.result),
        } : null,
      })),
    })),
    groups: (st.groups ?? []).map((g, gi) => ({
      clubIds: [...g.clubIds], table: positioned(cupGroupTable(world, k, gi)),
      fixtures: cupGroupFixtures(g).map((f, i) => ({
        index: f.index, matchday: f.matchday, homeId: f.homeId, awayId: f.awayId, homeGoals: g.results[i]?.homeGoals ?? null, awayGoals: g.results[i]?.awayGoals ?? null,
      })),
    })),
    scorers: scorerRows(ctx, world, cupScorers(st)),
  }
}

function matchStateQuery(q: Asked<'match-state'>, { session, ctx }: Ask): ViewOf['match-state'] | QueryRejectedView {
  if (!optional(q.from, (x) => isInt(x) && x >= 0) || !optional(q.ended, (x) => typeof x === 'boolean')) return reject('unknown-query')
  const { from = 0, ended = false } = q as { from?: number; ended?: boolean }
  return matchStateView(ctx, session, from, ended) ?? reject('no-open-match')
}

function matchRecordQuery(q: Asked<'match-record'>, { session, ctx }: Ask): ViewOf['match-record'] | QueryRejectedView {
  if (!isInt(q.competition) || !isInt(q.fixture)) return reject('unknown-query')
  const r = matchRecord(session, q.competition, q.fixture)
  if (!r) return reject('no-record')
  const { homeId, awayId } = r.m.ctx.fixture
  return {
    kind: 'match-record', competition: q.competition, fixture: q.fixture,
    result: resultFixture(ctx, homeId, awayId, r.result, { competition: q.competition, fixture: q.fixture }), record: recordView(ctx, r),
  }
}

/** The queries of this file, by type. */
export const resultsQueries = {
  standings: standingsQuery,
  fixtures: fixturesQuery,
  scorers: scorersQuery,
  'matchday-result': matchdayResultQuery,
  'cup-day-result': cupDayResultQuery,
  'match-result': matchResultQuery,
  'friendly-result': friendlyResultQuery,
  cup: cupQuery,
  'match-state': matchStateQuery,
  'match-record': matchRecordQuery,
} satisfies Partial<Answers>
