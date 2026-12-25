// the record a match report reads, its events from kick-off to the end. A date's
// matches whose report the game opens record their events as they are played, as a followed match does: the user's division's league
// fixtures, his cup match and his friendly, followed or not. The records stay in the session until the next matchday or
// friendly day is played; a cup day adds its own to its matchday's (WM-262). Another club's friendly of today is played again from
// The copy of the day at kick-off, which gives the result the day wrote (FRI-016).
// Recording reads the chain and draws nothing, so a recorded match ends as an unrecorded one (MAT-113, FRI-016).
import { advanceMatch, openMatch, type MatchContext, type MatchState } from './chain.ts'
import { FIRST_CUP, FRIENDLY } from './lineup.ts'
import type { MatchResult, Session } from './types.ts'


/** A match's record: the match played from kick-off with its events, the result it stored, and the user's side (0 when he has none). */
export interface MatchRecord {
  season: number; competition: number; fixture: number; matchday: number
  m: MatchState; extra: boolean; side: 0 | 1; result: MatchResult
}

const userIn = (session: Session, ctx: MatchContext): boolean =>
  ctx.fixture.homeId === session.world.userClubId || ctx.fixture.awayId === session.world.userClubId

/** Whether the date's match `ctx` keeps its record: a match of the user's, and a league fixture of his division. Never in the harness. */
export function keepsRecord(session: Session, ctx: MatchContext): boolean {
  const { world } = session, user = world.userClubId
  if (user === null || session.harness) return false
  if (userIn(session, ctx)) return true
  return ctx.competition === world.divisions.findIndex((d) => d.clubIds.includes(user))
}

/** `ctx` opened at kick-off, recording its events when its report is kept. */
export function openRecorded(session: Session, ctx: MatchContext): MatchState {
  const m = openMatch(ctx)
  if (keepsRecord(session, ctx)) m.trace = []
  return m
}

/** A date begins: the records of the date before are dropped. */
export function clearRecords(session: Session): void {
  session.records = []
}

/** The match `m` ended with `result`: its record is kept when it recorded its events. The user's club's matches also wait in `packing` for the host, when it set `keepOwn`. */
export function keepRecord(session: Session, m: MatchState, result: MatchResult, matchday: number, extra = false): void {
  if (!m.trace) return
  const { ctx } = m, user = session.world.userClubId
  const record: MatchRecord = {
    season: ctx.season, competition: ctx.competition, fixture: ctx.fixture.index, matchday, m, extra,
    side: ctx.fixture.awayId === user ? 1 : 0, result,
  }
  ;(session.records ??= []).push(record)
  if (session.keepOwn && user !== null && (ctx.fixture.homeId === user || ctx.fixture.awayId === user)) (session.packing ??= []).push(record)
}

/** the result a cup holds for the match of `competition` at fixture `fixture`, from its groups or knockout rounds; null when none. */
function cupStoredResult(session: Session, competition: number, fixture: number): MatchResult | null {
  const cups = session.world.seasonState.cups
  if (!cups) return null
  const cup = cups.find((c) => (c.cup.kind === 'league' ? FIRST_CUP + c.cup.league : FIRST_CUP + 4 + c.cup.cup) === competition)
  if (!cup) return null
  const groups = cup.groups ?? [], per = groups[0]?.results.length ?? 0, groupFixtures = per * groups.length
  if (fixture < groupFixtures) {
    if (per === 0) return null
    return groups[Math.floor(fixture / per)]?.results[fixture % per] ?? null
  }
  let at = fixture - groupFixtures
  for (const round of cup.rounds) {
    if (at < round.ties.length) return round.ties[at]?.result ?? null
    at -= round.ties.length
  }
  return null
}

/** The result the world holds for a match of this season, to tell a kept record from one a later date replaced. */
function storedResult(session: Session, competition: number, fixture: number): MatchResult | null {
  const st = session.world.seasonState
  if (competition === FRIENDLY) return st.friendlies?.[fixture]?.result ?? null
  if (competition >= FIRST_CUP && competition < FRIENDLY) return cupStoredResult(session, competition, fixture)
  return st.divisions[competition]?.results[fixture] ?? null
}

/** The kept record of a match, without playing anything; null when the session holds none. */
function keptRecord(session: Session, competition: number, fixture: number): MatchRecord | null {
  const r = session.records?.find((x) => x.competition === competition && x.fixture === fixture && x.season === session.world.season)
  if (!r) return null
  if (competition < FRIENDLY && storedResult(session, competition, fixture) !== r.result) return null
  return r
}

/** whether `reports` keeps a report of this season's match whose result the world still holds. */
function keptReport(session: Session, competition: number, fixture: number): boolean {
  const r = session.reports?.find((x) => x.season === session.world.season && x.competition === competition && x.fixture === fixture)
  return r !== undefined && storedResult(session, competition, fixture) !== null
}

/** Today's kept friendly `index`, from the copy of the day: its context at kick-off, null once the day has ended. */
function keptFriendly(session: Session, index: number): MatchContext | null {
  const { world } = session, kept = session.watchable, phase = world.phase
  if (!kept || phase.kind !== 'summer-window' || kept.season !== world.season || kept.day !== phase.day) return null
  if (!world.seasonState.friendlies?.[index]?.result) return null
  return kept.contexts.find((c) => c.fixture.index === index) ?? null
}

/** Whether the match has a report now: a kept record, today's friendly in the day's copy, or the kept report while the world holds its result. */
export function hasReport(session: Session, competition: number, fixture: number): boolean {
  return keptRecord(session, competition, fixture) !== null || (competition === FRIENDLY && keptFriendly(session, fixture) !== null)
    || keptReport(session, competition, fixture)
}

/**
 * The record a match's report reads: the kept one, or today's friendly played again from the day's copy at kick-off to the result
 * the day wrote. The copy is only read, so the session is left as it was.
 */
export function matchRecord(session: Session, competition: number, fixture: number): MatchRecord | null {
  const kept = keptRecord(session, competition, fixture)
  if (kept) return kept
  if (competition !== FRIENDLY) return null
  const ctx = keptFriendly(session, fixture), result = storedResult(session, competition, fixture)
  if (!ctx || !result) return null
  const m = openMatch(ctx)
  m.trace = []
  advanceMatch(m, 90)
  return { season: ctx.season, competition, fixture, matchday: 0, m, extra: false, side: ctx.fixture.awayId === session.world.userClubId ? 1 : 0, result }
}
