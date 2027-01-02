// The Home's news (DEC-19, DEC-61): what is happening in the user's division, read from the world at query time. The
// kick-off news of the user's next match (the two clubs' places, points and last results, the players each side misses), or on
// the cup day of his cup match of the day, the user's last match, the matchday's other results, the table round the user's
// club, the season's latest deals and the user's injured players. Derived, never stored: the view changes no state and draws no
// randomness (P1), and it carries no rating, condition or ability aggregate (P3).
import { WM34, WM91 } from './constants.ts'
import { cupDateMatches, cupDayMatch, cupStage, cupState, nextCupDate, tieWinner } from './cups.ts'
import { divisionOf, divisionTier, fixtureList, leagueDivisions, matchdayOf, nextLeagueMatchday, userDivision, userLeague } from './fixtures.ts'
import { plannedMoves } from './lifecycle.ts'
import type { CloneId, ClubId } from './ids.ts'
import { cardKey, isSuspended } from './lineup.ts'
import { answerPage, renewable } from './negotiation.ts'
import { refereeAt } from './people.ts'
import { standings } from './standings.ts'
import { recordSeason } from './history.ts'
import { lineupFillViews } from './lineup-fills.ts'
import { rumours } from './rumours.ts'
import { MOVE_ORDER, contractsEndingList, issueTag } from './press.ts'
import { goalsOf, matchReport, ratingsOf } from './queries/results.ts'
export { fillMatchday, lineupFillViews } from './lineup-fills.ts'   // WM-24
import type { AnswerNews, Clone, Competition, CupResult, CupTie, DivisionId, Friendly, IssueKey, IssueRecord, MatchResult, NewsItem, Session, TransferNews, World } from './types.ts'
import {
  coachNameView, nameById, nameView, negotiationView, realNameOf, transferView, viewContext, type NewsClubNameView, type NewsDivisionRowView, type NewsIssueView, type NewsItemView, type NewspaperArchiveView, type NewspaperView,
  type NegotiationWaitsView, type NewsClubView, type NewsMissingView, type NewsResultView, type OwnDealView, type RenewalPromptView, type ViewContext,
} from './views.ts'

/** The paper's caps: the table's top and bottom rows, the clubs on each side of the user's, the deals and the last results. */
export const NEWS_CAPS = { tableEdge: 3, tableAround: 1, deals: 5, last: 5, deadline: 5, friendlies: 4 } as const

/** The last league matchday played in the season, from the phase; null before matchday 1. */
export function lastPlayed(world: World): number | null {
  const p = world.phase
  if (p.kind === 'matchday') return p.next > 1 ? p.next - 1 : null
  if (p.kind === 'cup-day') return matchdayOf(p)
  if (p.kind === 'winter-window') return WM91.winterAfterMatchday
  if (p.kind === 'season-end') return WM34.matchdays
  return null
}

const outcome = (r: MatchResult, home: boolean): string => {
  const own = home ? r.homeGoals : r.awayGoals, other = home ? r.awayGoals : r.homeGoals
  return own > other ? 'W' : own < other ? 'L' : 'D'
}

/** The club's place, points and last league results, oldest first (WM-35). */
function clubLine(world: World, division: DivisionId, clubId: ClubId, upTo: number): NewsClubView {
  const rows = standings(world, upTo, division)
  const i = rows.findIndex((r) => r.clubId === clubId)
  const results = world.seasonState.divisions[division].results
  const last = fixtureList(world, division)
    .filter((f) => f.matchday <= upTo && results[f.index] && (f.homeId === clubId || f.awayId === clubId))
    .slice(-NEWS_CAPS.last).map((f) => outcome(results[f.index]!, f.homeId === clubId))
  return { clubId, position: i + 1, points: rows[i]?.points ?? 0, played: rows[i]?.played ?? 0, last }
}

/** The club's clones out of its next match: injured, or banned in `competition` (WM-24, WM-179), academy clones included, by id;
 * a banned clone with the matches he still owes in that competition. The cup's competition on the cup day. */
function missing(ctx: ViewContext, world: World, clubId: ClubId, competition: Competition): NewsMissingView[] {
  return Object.values(world.clones)
    .filter((c: Clone) => c.clubId === clubId && (c.injuredFor > 0 || isSuspended(c, competition)))
    .sort((a, b) => a.id - b.id)
    .map((c) => ({ cloneId: c.id, name: nameView(ctx.session.pack, c.name, c.dnaId), injuredFor: c.injuredFor, suspended: isSuspended(c, competition), suspendedFor: c.cards[cardKey(competition)]?.bans ?? 0 }))
}

/** which of the user's club's deals of the season a view lists. */
type DealCut = (n: TransferNews) => boolean

/**
 * the deals the Home's notice lists: on a window day from the second, the window's deals dated the day before or that
 * day; on matchday 1 the summer window's deadline day and after; on matchday 20 the winter window's deadline day and after;
 * otherwise the deals since the last league matchday played (all the season's when none is, and in the youth draft, which
 * comes after the rollover: the new season has played nothing).
 */
function homeDealCut(world: World): DealCut {
  const p = world.phase
  if (p.kind === 'summer-window' && p.day >= 2) return (n) => n.window === 'summer' && (n.day === p.day - 1 || n.day === p.day)
  if (p.kind === 'winter-window' && p.day >= 2) return (n) => n.window === 'winter' && (n.day === p.day - 1 || n.day === p.day)
  if (p.kind === 'matchday' && p.next === 1) return (n) => n.window === 'summer' && n.day >= WM91.summer
  if (p.kind === 'matchday' && p.next === WM91.winterAfterMatchday + 1) return (n) => n.window === 'winter' && n.day >= WM91.winter
  const last = p.kind === 'season-end' && p.stage.name === 'youth-draft' ? null : lastPlayed(world)
  return (n) => last === null || (n.window === 'season' && n.day >= last) || (n.window === 'winter' && last <= WM91.winterAfterMatchday)
}

/**
 * the user's club's deals of the season that `cut` accepts, newest first: its purchases, free-agent and upkeep signings
 * and its pre-agreements and pre-contracts whose move is not listed with them, each with the clone's role. Its loans and
 * loan returns that ended early too (a return at the rollover is expected and left out). None without a user club.
 */
function clubDeals(ctx: ViewContext, world: World, cut: DealCut): OwnDealView[] {
  const user = world.userClubId
  if (user === null) return []
  const kinds = new Set<TransferNews['kind']>(['purchase', 'free-agent', 'upkeep', 'pre-agreement', 'pre-contract', 'loan', 'loan-return'])
  const items = (world.news ?? [])
    .filter((n) => n.season === world.season && kinds.has(n.kind) && (n.fromClubId === user || n.toClubId === user))
    .filter((n) => !(n.kind === 'loan-return' && n.window === 'rollover'))   // a loan that ran its course is expected
    .filter(cut)
  const moved = new Set(items.filter((n) => n.kind === 'purchase' || n.kind === 'free-agent').map((n) => `${n.cloneId}|${n.toClubId}`))
  return items
    .filter((n) => !((n.kind === 'pre-agreement' || n.kind === 'pre-contract') && moved.has(`${n.cloneId}|${n.toClubId}`)))
    .filter((n) => Object.hasOwn(world.clones, n.cloneId))
    .reverse()
    .map((n) => ({ ...transferView(ctx, n), role: world.clones[n.cloneId].role }))
}

/** the user's club's deals the Home's notice lists, newest first. */
function ownDeals(ctx: ViewContext, world: World): OwnDealView[] {
  return clubDeals(ctx, world, homeDealCut(world))
}

/** all the user's club's deals of the season, newest first, for the Market's Completed switch. */
export function completedDeals(ctx: ViewContext, world: World): OwnDealView[] {
  return clubDeals(ctx, world, () => true)
}

/** the Home's news for the session as it stands. */
export function newspaperView(session: Session): NewspaperView {
  const { world } = session
  const ctx = viewContext(session)
  const user = world.userClubId
  const division = userDivision(world)
  const results = world.seasonState.divisions[division].results
  // The youth draft comes after the rollover; the new season has played nothing
  const played = world.phase.kind === 'season-end' && world.phase.stage.name === 'youth-draft' ? null : lastPlayed(world)
  const fixtures = fixtureList(world, division)

  const upTo = played ?? 0
  let kickoff: NewspaperView['kickoff'] = null
  if (world.phase.kind === 'cup-day') {
    // the cup match of the day, its clubs' own table rows and the bans of the cup's competition
    const phase = world.phase
    const match = user === null ? null : cupDayMatch(world, user)
    const cup = user === null ? null : nextCupDate(world, user, phase.date)
    if (user !== null && match && cup) {
      const opponent = match.homeId === user ? match.awayId : match.homeId
      kickoff = {
        matchday: matchdayOf(phase) ?? phase.date, home: match.homeId === user,
        own: clubLine(world, divisionOf(world, user), user, upTo), opponent: clubLine(world, divisionOf(world, opponent), opponent, upTo),
        ownMissing: missing(ctx, world, user, match.k), opponentMissing: missing(ctx, world, opponent, match.k),
        cup: { cup: cup.cup, stage: cup.stage, date: cup.date, neutral: match.neutral, referee: refereeAt(world, session.pack, match.k, match.index) },
      }
    }
  } else {
    const md = nextLeagueMatchday(world)
    const next = user === null || md === null ? undefined : fixtures.find((f) => f.matchday === md && (f.homeId === user || f.awayId === user))
    kickoff = next && user !== null ? {
      matchday: next.matchday, home: next.homeId === user,
      own: clubLine(world, division, user, upTo), opponent: clubLine(world, division, next.homeId === user ? next.awayId : next.homeId, upTo),
      ownMissing: missing(ctx, world, user, divisionOf(world, user)), opponentMissing: missing(ctx, world, next.homeId === user ? next.awayId : next.homeId, divisionOf(world, next.homeId === user ? next.awayId : next.homeId)),
      cup: null,
    } : null
  }

  const done = played === null ? [] : fixtures.filter((f) => f.matchday === played && results[f.index])
  // the user's match as its report, the round's other results as their scores
  const mine = done.find((f) => f.homeId === user || f.awayId === user)
  const result = mine ? matchReport(ctx, mine.homeId, mine.awayId, results[mine.index]!) : null
  const round = done.filter((f) => f !== mine).map((f) => {
    const r = results[f.index]!
    return { homeId: f.homeId, awayId: f.awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals, scorers: goalsOf(ctx, r) }
  })

  // the table round the user's club: the top and bottom three, the user's club with the clubs directly above and below it
  // From the rollover until the new season's first matchday is played, the season before's final table
  const prevRecord = played === null ? world.history.seasons.find((r) => r.season === world.season - 1) : undefined
  const tableSeason = played !== null ? world.season : prevRecord ? world.season - 1 : null
  const table = played !== null
    ? tableRows(standings(world, played, division), user)
    : prevRecord
      ? tableRows(prevRecord.table.map((r) => ({ clubId: r.clubId, played: WM34.matchdays, points: r.points })), user)
      : []

  // the season's deals between clubs (pre-agreements too; pre-contracts) and the user's club's moves, the newest first, the user's club's
  // all and NEWS_CAPS.deals others
  // the answers to the user's own talks this page reports; a deal they completed is told there, not again in the deals
  const page = answerPage(world.phase)
  const answers = (world.answers ?? []).filter((a) => a.season === world.season && a.page === page)
  const told = new Set(answers.filter((a) => a.answer === 'completed').map((a) => a.cloneId))
  // talks taken over are a deal story too; the user's own taken over, told among the answers, not again
  const over = new Set(answers.filter((a) => a.end === 'taken-over').map((a) => a.cloneId))
  // a club's personal terms ended because the clone chose another are a deal story too, the user's own when his club sold
  // the clone this season (a purchase or pre-agreement of his, fromClubId the user's club)
  const soldByUser = new Set((world.news ?? []).filter((n) => n.season === world.season && user !== null && n.fromClubId === user
    && (n.kind === 'purchase' || n.kind === 'pre-agreement')).map((n) => n.cloneId))
  const news = (world.news ?? []).filter((n) => n.season === world.season && (n.kind === 'purchase' || n.kind === 'free-agent' || n.kind === 'pre-agreement' || n.kind === 'pre-contract'
    || n.kind === 'taken-over' || n.kind === 'chose-other' || (user !== null && (n.fromClubId === user || n.toClubId === user) && n.kind !== 'upkeep' && n.kind !== 'renewal'))
    && !(told.has(n.cloneId) && n.toClubId === user) && !(n.kind === 'taken-over' && over.has(n.cloneId) && n.fromClubId === user))
  const own = news.filter((n) => user !== null && (n.fromClubId === user || n.toClubId === user || (n.kind === 'chose-other' && soldByUser.has(n.cloneId))))
  const others = news.filter((n) => !own.includes(n))
  const deals = [...own.slice(-NEWS_CAPS.deals).reverse(), ...others.slice(-NEWS_CAPS.deals).reverse()].map((n) => transferView(ctx, n))

  const negotiations = user === null ? [] : (world.market?.negotiations ?? [])
    .filter((n) => n.status === 'open' && (n.buyerId === user || n.sellerId === user)).map((n) => negotiationView(ctx, n, user))

  // the renewal notice's list computed from the world on every day of the season (WM-98): the summer window, every matchday,
  // the cup days and the winter window; empty in the draft and at the season's end; the issue keeps what it printed.
  const live = world.phase.kind === 'summer-window' || world.phase.kind === 'matchday' || world.phase.kind === 'cup-day' || world.phase.kind === 'winter-window'
  const contractsEndingLive = live
    ? contractsEndingList(world).flatMap((i) => {
      const v = resolveItem(ctx, i)
      return v && v.kind === 'contracts-ending' ? [v] : []
    })
    : []

  return {
    kind: 'newspaper', season: world.season, league: userLeague(world), division, played, kickoff, result, round, table, tableSeason, deals,
    ownDeals: ownDeals(ctx, world),
    injuries: user === null ? [] : missing(ctx, world, user, divisionOf(world, user)).filter((m) => m.injuredFor > 0), negotiations,
    issue: latestIssue(session), contractsEnding: contractsEndingLive, deadlineDay: deadlineStory(ctx), friendlies: friendlyResults(ctx, world, user),
    // WM-246: the talks are read, never moved, and the links come from their own stream
    rumours: rumours(world).map((r) => ({ cloneId: r.cloneId, name: nameById(ctx, r.cloneId), buyerId: r.buyerId, sellerId: r.sellerId })),
    answers: answers.map((a) => ({
      negotiationId: a.negotiationId, kind: a.kind, answer: a.answer, end: a.end, refusal: a.refusal ?? null, cloneId: a.cloneId,
      name: nameById(ctx, a.cloneId), sellerId: a.sellerId, feeK: a.feeK, joins: a.joins ? { window: a.joins.window, season: a.joins.season } : null, nextSeason: a.nextSeason === true,
      waits: answerWaits(world, a), share: a.share ?? null,
    })),
    lineupFills: lineupFillViews(ctx),
    // WM-259: the manager's report of a Season end run on autopilot, null without one
    report: world.managerReport ? {
      season: world.managerReport.season, matches: world.managerReport.matches,
      lines: world.managerReport.lines.map((l) => ({
        kind: l.kind, cloneId: l.cloneId, clubId: l.clubId, outcome: l.outcome, offerK: l.offerK, askK: l.askK, feeK: l.feeK, wageK: l.wageK, years: l.years,
        share: l.share ?? null, refusal: l.refusal ?? null,
        joins: l.joins ? { window: l.joins.window, season: l.joins.season } : null,
        name: nameById(ctx, l.cloneId), inWorld: Object.hasOwn(world.clones, l.cloneId),
      })),
    } : null,
  }
}

/**
 * the replacement a move to the user's club waits for, or lacked when it ended no-replacement: the clone's role and the window
 * whose end closes (closed) it, read from the page that tells the answer: a window day names its window; a matchday page tells a wait
 * the winter window closes up to matchday 19 and the season's last matchday after it; an end told on matchday 1's page closed the summer
 * window, one told up to matchday 20's the winter window, one told later or at the season's end the season's last matchday (WM-99).
 */
function answerWaits(world: World, a: AnswerNews): NegotiationWaitsView | null {
  const clone = world.clones[a.cloneId]
  if (!clone || !(a.answer === 'waiting' || a.end === 'no-replacement')) return null
  const [where, day] = a.page.split('-')
  const at = a.page.startsWith('m') ? Number(a.page.slice(1)) : null
  const closes: 'summer' | 'winter' | null = day !== undefined && (where === 'summer' || where === 'winter') ? where
    : at === null ? null
    : a.answer === 'waiting' ? (at <= WM91.winterAfterMatchday ? 'winter' : null)
    : at <= 1 ? 'summer' : at <= WM91.winterAfterMatchday + 1 ? 'winter' : null
  return { role: clone.role, window: closes, season: a.season, place: a.place === true, money: a.money ?? null }
}

/**
 * WM-218: through the summer window, the last friendly day played. The user's friendly as its report, then at most NEWS_CAPS.friendlies others: his next
 * league opponent's first, then those of his division's clubs in the order of last season's table (WM-127's rank; season 1 the
 * heritage order); `count` is how many friendlies of his league's clubs the day's results page lists.
 */
function friendlyResults(ctx: ViewContext, world: World, user: ClubId | null): NewspaperView['friendlies'] {
  const phase = world.phase, all = world.seasonState.friendlies ?? []
  if (phase.kind !== 'summer-window') return null
  const day = Math.max(0, ...all.filter((f) => f.result !== null && f.day <= phase.day).map((f) => f.day))
  if (!day) return null
  const league = new Set(world.leagues[userLeague(world)].clubIds)
  const played = all.filter((f) => f.day === day && f.result !== null)
  const of = (k: ClubId) => played.find((f) => f.homeId === k || f.awayId === k)
  const mine = user === null ? undefined : of(user)
  const division = userDivision(world)
  const md = nextLeagueMatchday(world)
  const next = user === null || md === null ? undefined : fixtureList(world, division).find((f) => f.matchday === md && (f.homeId === user || f.awayId === user))
  const opponent = next ? (next.homeId === user ? next.awayId : next.homeId) : null
  const clubs = [...world.divisions[division].clubIds].sort((a, b) => world.rank[a] - world.rank[b])
  const picked: Friendly[] = []
  for (const k of [...(opponent === null ? [] : [opponent]), ...clubs]) {
    const f = k === user ? undefined : of(k)
    if (f && f !== mine && !picked.includes(f)) picked.push(f)
    if (picked.length === NEWS_CAPS.friendlies) break
  }
  return {
    day, own: mine ? matchReport(ctx, mine.homeId, mine.awayId, mine.result!) : null,
    results: picked.map((f) => ({ homeId: f.homeId, awayId: f.awayId, homeGoals: f.result!.homeGoals, awayGoals: f.result!.awayGoals, scorers: goalsOf(ctx, f.result!) })),
    count: played.filter((f) => league.has(f.homeId) || league.has(f.awayId)).length,
  }
}

/**
 * WM-91, WM-113: on a window's deadline
 * day and on the first day after it, the deadline day's purchases and free-agent signings, the biggest fee first, ties to the
 * lower clone id, NEWS_CAPS.deadline of them, with their count; null any other day.
 */
function deadlineStory(ctx: ViewContext): NewspaperView['deadlineDay'] {
  const { world } = ctx, p = world.phase
  const which = (p.kind === 'summer-window' && p.day === WM91.summer) || (p.kind === 'matchday' && p.next === 1) ? 'summer'
    : (p.kind === 'winter-window' && p.day === WM91.winter) || (p.kind === 'matchday' && p.next === WM91.winterAfterMatchday + 1) ? 'winter' : null
  if (!which) return null
  const last = which === 'summer' ? WM91.summer : WM91.winter
  const items = (world.news ?? []).filter((n) => n.season === world.season && n.window === which && n.day === last && (n.kind === 'purchase' || n.kind === 'free-agent'))
    .sort((a, b) => b.feeK - a.feeK || a.cloneId - b.cloneId)
  return { window: which, count: items.length, deals: items.slice(0, NEWS_CAPS.deadline).map((n) => transferView(ctx, n)) }
}

// ---- The stored issues, resolved for the app (runtime-design §9.17 5, §12.9) ----

/** The issue's masthead facts. */
function masthead(key: IssueKey): Pick<NewsIssueView, 'issue' | 'season' | 'tag' | 'window' | 'day' | 'matchday'> {
  return {
    issue: key.kind, season: key.season, tag: issueTag(key), window: key.kind === 'window' ? key.window : null, day: key.kind === 'window' ? key.day : null,
    matchday: key.kind === 'matchday' ? key.matchday : null,
  }
}

/** One stored item as the app reads it: references resolved, names joined from the clone or its record (§13.7). */
function resolveItem(ctx: ViewContext, item: NewsItem): NewsItemView | null {
  const { world, pack } = ctx
  const user = world.userClubId
  switch (item.kind) {
    case 'user-match': {
      const r = world.seasonState.divisions[item.division]?.results[item.fixture]
      const f = r ? fixtureList(world, item.division).find((x) => x.index === item.fixture) : undefined
      if (!r || !f) return null
      const home = user === null || f.homeId === user
      const own = home ? r.homeGoals : r.awayGoals, other = home ? r.awayGoals : r.homeGoals
      const c = own - other >= 3 ? 'big-win' : other - own >= 3 ? 'big-loss' : own > other ? 'win' : own < other ? 'loss' : 'draw'
      const side = home ? 'home' : 'away', starters = new Set(r.lineups[side].starters)
      return {
        kind: 'user-match', key: 'user-match', case: c, homeId: f.homeId, awayId: f.awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals, scorers: goalsOf(ctx, r),
        ratings: ratingsOf(ctx, r).filter((x) => x.side === side && starters.has(x.cloneId as CloneId)),
      }
    }
    case 'round': {
      const results = world.seasonState.divisions[item.division]?.results ?? []
      const out = fixtureList(world, item.division).filter((f) => f.matchday === item.matchday && results[f.index] && f.homeId !== user && f.awayId !== user)
        .map((f) => { const r = results[f.index]!; return { homeId: f.homeId, awayId: f.awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals, scorers: goalsOf(ctx, r) } })
      return { kind: 'round', key: `round:${item.matchday}`, matchday: item.matchday, results: out }
    }
    case 'table': {
      const rows = standings(world, item.afterMatchday, item.division)
      return { kind: 'table', key: `table:${item.afterMatchday}`, afterMatchday: item.afterMatchday, rows: tableRows(rows, user) }
    }
    case 'transfer': {
      const n = world.news?.[item.index]
      return n ? { kind: 'transfer', key: `transfer:${item.index}`, case: n.kind, item: transferView(ctx, n) } : null
    }
    case 'more': return { kind: 'more', key: `more:${item.section}`, section: item.section, count: item.count }
    case 'title': return { kind: 'title', key: 'title', clubId: item.clubId, points: item.points, matchdaysLeft: item.matchdaysLeft }
    case 'draft-open': case 'window-open': case 'window-close': return { kind: item.kind, key: item.kind, count: item.count }
    case 'contracts-ending':   // WM-98: the clone's name as it is, or as his record keeps it once he left; `academy` marks a youth agreement
      return { kind: 'contracts-ending', key: `contracts-ending:${item.untilSeason}`, untilSeason: item.untilSeason,
        clones: item.cloneIds.map((id) => ({ cloneId: id, name: nameById(ctx, id), academy: world.clones[id]?.contract?.academy === true })) }
    case 'injury':
      return { kind: 'injury', key: `injury:${item.cloneId}`, case: item.matchdays >= 8 ? 'long' : item.cause, cloneId: item.cloneId, name: nameById(ctx, item.cloneId),
        clubId: item.clubId, matchdays: item.matchdays }
    case 'stars':
      return { kind: 'stars', key: `stars:${item.cloneId}`, case: item.changes.some((c) => c.to > c.from) ? 'up' : 'down', cloneId: item.cloneId,
        name: nameById(ctx, item.cloneId), clubId: item.clubId, age: item.age, changes: item.changes.map((c) => ({ ...c })) }
    case 'youth-pick':
      return { kind: 'youth-pick', key: `youth-pick:${item.cloneId}`, cloneId: item.cloneId, name: nameById(ctx, item.cloneId), clubId: item.clubId, round: item.round, pick: item.pick }
    case 'retired': {
      // WM-149: the farewell joins the clone's record, which never changes once written
      const rec = world.history.retired[item.cloneId]
      const rows = rec?.seasons ?? []
      const clubs = [...new Set(rows.flatMap((r) => (r.clubId === null ? [] : [r.clubId])))]
      return {
        kind: 'retired', key: `retired:${item.cloneId}`, case: rec && rec.trophies.length ? 'honours' : 'plain', cloneId: item.cloneId, name: nameById(ctx, item.cloneId),
        clubId: item.clubId, age: item.age, returnsSeason: item.returnsSeason, clubs, seasons: rows.length, starts: rows.reduce((s, r) => s + r.starts, 0),
        goals: rows.reduce((s, r) => s + r.goals, 0), trophies: rec?.trophies.length ?? 0,
      }
    }
    case 'record':
      return { kind: 'record', key: `record:${item.record}:${item.cloneId ?? item.clubId ?? 0}`, case: item.record, cloneId: item.cloneId,
        name: item.cloneId === null ? null : nameById(ctx, item.cloneId), clubId: item.clubId, value: item.value,
        previousValue: item.previous?.value ?? null, previousSeason: item.previous?.season ?? null }
    case 'other-division': {
      // §19.7: the leader, the line of promotion or relegation, the first exit place and the user's former club
      const rows = standings(world, item.afterMatchday, item.division)
      const secunda = divisionTier(world, item.division) === 1, n = rows.length
      const places = secunda ? [1, OTHER_LINES.promotion, n - OTHER_LINES.exits + 1] : [1, n - OTHER_LINES.relegation, n - OTHER_LINES.relegation + 1]
      const keep = rows.flatMap((r, i): NewsDivisionRowView[] => (places.includes(i + 1) || r.clubId === item.formerClubId ? [{
        position: i + 1, clubId: r.clubId, played: r.played, points: r.points, former: r.clubId === item.formerClubId,
        mark: secunda ? (i + 1 <= OTHER_LINES.promotion ? 'promotion' : i + 1 > n - OTHER_LINES.exits ? 'exit' : null) : i + 1 > n - OTHER_LINES.relegation ? 'relegation' : null,
      }] : []))
      return { kind: 'other-division', key: `other-division:${item.afterMatchday}`, division: item.division, afterMatchday: item.afterMatchday, rows: keep }
    }
    case 'other-league': {
      const divisions = leagueDivisions(world, item.league)
      const top = standings(world, item.matchday, divisions[0])[0]
      let win: NewsResultView | null = null, margin = 0
      for (const d of divisions) {
        const results = world.seasonState.divisions[d].results
        for (const f of fixtureList(world, d)) {
          const r = f.matchday === item.matchday ? results[f.index] : null
          if (!r || Math.abs(r.homeGoals - r.awayGoals) <= margin) continue
          margin = Math.abs(r.homeGoals - r.awayGoals)
          win = { homeId: f.homeId, awayId: f.awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals, scorers: goalsOf(ctx, r) }
        }
      }
      return { kind: 'other-league', key: `other-league:${item.league}`, league: item.league, matchday: item.matchday,
        leader: top ? { clubId: top.clubId, played: top.played, points: top.points } : null, win }
    }
    case 'cup-match': {
      const st = cupState(world, item.cup), m = st ? cupDateMatches(st, item.date)[item.index] : undefined
      if (!m || !m.result) return null
      const r = m.result as CupResult
      const mine = user !== null && (m.homeId === user || m.awayId === user)
      const w = m.knockout ? tieWinner(m as CupTie) : null
      const up = w !== null && divisionTier(world, divisionOf(world, w)) === 1 && divisionTier(world, divisionOf(world, w === m.homeId ? m.awayId : m.homeId)) === 0
      return {
        kind: 'cup-match', key: `cup:${item.cup.kind === 'league' ? item.cup.league : 4 + item.cup.cup}:${item.date}:${item.index}`, case: mine ? 'user' : up ? 'upset' : 'tie',
        cup: { ...item.cup }, stage: cupStage(item.cup, item.date), homeId: m.homeId, awayId: m.awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals,
        extraTime: r.extraTime ?? false, penaltiesWinner: r.penaltiesWinner ?? null,
      }
    }
    case 'sponsor':   // WM-239 
      return { kind: 'sponsor', key: `sponsor:${item.clubId}`, case: item.renewal ? 'renewal' : 'new', clubId: item.clubId, brand: item.brand, feeK: item.feeK, until: item.until }
    case 'sale-order':   // WM-241: the clone's name as it is, or as his record keeps it
      return {
        kind: 'sale-order', key: `sale-order:${item.stage}:${item.cloneId ?? ''}`, case: item.stage, clubId: item.clubId, matchdays: item.matchdays,
        cloneId: item.cloneId, name: item.cloneId === null ? null : nameById(ctx, item.cloneId), buyerId: item.buyerId, feeK: item.feeK,
      }
    case 'move': return { kind: 'move', key: `move:${item.clubId}`, case: item.move, clubId: item.clubId, league: item.league, club: clubName(ctx, item.clubId) }
    case 'job-offer': {
      const d = world.divisions.findIndex((v) => v.clubIds.includes(item.clubId))
      return { kind: 'job-offer', key: `job-offer:${item.offerId}`, offerId: item.offerId, clubId: item.clubId, division: d < 0 ? null : d, club: clubName(ctx, item.clubId) }
    }
    case 'user-sacked':
      // WM-286: the mid-season sacking carries its matchday and reasons; the rollover's leaves them out
      return {
        kind: 'user-sacked', key: 'user-sacked', clubId: item.clubId, club: item.clubId === null ? null : clubName(ctx, item.clubId),
        ...(item.matchday !== undefined ? { matchday: item.matchday } : {}),
        ...(item.reasons !== undefined ? { reasons: item.reasons.map((r) => ({ ...r })) } : {}),
      }
    case 'manager-sacked': {
      // WM-286: a club's sacked manager, his club and his name as the coach views give it
      const c = world.coaches?.[item.coachId]
      return {
        kind: 'manager-sacked', key: `manager-sacked:${item.clubId}:${item.coachId}`, clubId: item.clubId, club: clubName(ctx, item.clubId),
        coachId: item.coachId, coach: c ? coachNameView(pack, c.name, c.dnaId) : null, matchday: item.matchday,
        reasons: item.reasons.map((r) => ({ ...r })),
      }
    }
    case 'board-worried':   // WM-286: the user's board is worried
      return { kind: 'board-worried', key: `board-worried:${item.clubId}`, clubId: item.clubId, club: clubName(ctx, item.clubId) }
    case 'manager-retired': {
      // WM-233, WM-238: the user's manager's farewell from his record: his age after ageing, the seasons at the club he left and
      // the trophies of those seasons; dropped for a manager who left no record or managed no club in his last season
      const r = world.history.retiredCoaches[item.record]
      if (!r || !r.user || item.clubId === null) return null
      const here = new Set(r.seasons.filter((x) => x.clubId === item.clubId).map((x) => x.season))
      const trophies = r.trophies.filter((x) => here.has(x.season)).length
      return {
        kind: 'manager-retired', key: 'manager-retired', case: trophies ? 'honours' : 'plain', name: coachNameView(pack, r.name, r.dnaId), clubId: item.clubId,
        club: clubName(ctx, item.clubId), age: r.retiredSeason + 1 - r.birthSeason, seasons: here.size, trophies,
      }
    }
    case 'legend': {
      // DEC-12: a DNA missing from the pack drops the item
      const player = pack.dnaById.get(item.dnaId), person = pack.personById.get(item.dnaId)
      if (!player || !person) return null
      const pal = item.fact === 'palmares' ? player.palmares?.[item.index] : undefined
      if (item.fact === 'palmares' && !pal) return null
      return {
        kind: 'legend', key: `legend:${item.cloneId}`, case: item.fact, cloneId: item.cloneId, name: nameById(ctx, item.cloneId),
        competition: pal ? String(pal.competition) : null, count: pal ? pal.count : null,
        nationality: item.fact === 'origin' ? person.nationality ?? null : null, birthYear: item.fact === 'origin' ? person.birthYear ?? null : null,
        primeYear: item.fact === 'origin' ? player.primeYear ?? null : null,
      }
    }
  }
}

/** the places the other-division item shows (§19.7): the Liga Secunda's last promotion place and its exit places, the Liga Prima's relegation places. */
const OTHER_LINES = { promotion: 3, exits: 3, relegation: 3 } as const

/** A club's names from the pack, for an item whose club may have left the world. */
function clubName(ctx: ViewContext, clubId: number): NewsClubNameView | null {
  const fc = ctx.pack.clubById.get(clubId as ClubId)
  return fc ? { name: fc.name, shortName: fc.shortName, realName: realNameOf(ctx.pack, clubId as ClubId) } : null
}

/**
 * §19.7: the moves of the rollover that ends `season`, every league in turn: in that season's summary the moves the rollover
 * will make (plannedMoves); after it, the moves it made, from the facts collected for the summer day-1 issue, then from that issue.
 * Null for an earlier season, whose issues are gone.
 */
function seasonMoves(session: Session, season: number): NewsItem[] | null {
  const { world } = session
  let items: NewsItem[] | null = null
  if (world.season === season) {
    if (world.phase.kind === 'season-end') items = plannedMoves(session).map((m): NewsItem => ({ kind: 'move', ...m }))
  } else if (world.season === season + 1 && world.press) {
    const stored = world.press.issues.find((i) => i.key.kind === 'window' && i.key.window === 'summer' && i.key.day === 1)?.sections.find((s) => s.id === 'moves')?.items
    const pending = world.press.pending.filter((p) => p.kind === 'move')
    items = stored ?? (pending.length ? pending : null)
  }
  const moves = (items ?? []).filter((i): i is Extract<NewsItem, { kind: 'move' }> => i.kind === 'move')
  return moves.length ? moves.sort((a, b) => a.league - b.league || MOVE_ORDER.indexOf(a.move) - MOVE_ORDER.indexOf(b.move)) : null
}

/** The table round the user's club: the top and bottom three, the user's club with the clubs directly above and below it. */
function tableRows(rows: readonly { clubId: number; played: number; points: number }[], user: number | null) {
  const at = rows.findIndex((r) => r.clubId === user)
  return rows.flatMap((r, i) => (i < NEWS_CAPS.tableEdge || i >= rows.length - NEWS_CAPS.tableEdge || (at >= 0 && Math.abs(i - at) <= NEWS_CAPS.tableAround)
    ? [{ position: i + 1, clubId: r.clubId, played: r.played, points: r.points }] : []))
}

// The season's issues are numbered from 1 in the order they came out; the stored number keeps the season-1 draft issue's 0.
function issueView(ctx: ViewContext, issue: IssueRecord, number: number): NewsIssueView {
  const lead = issue.lead ? resolveItem(ctx, issue.lead) : null
  const sections = issue.sections.map((s) => ({ id: s.id, items: s.items.flatMap((i) => { const v = resolveItem(ctx, i); return v ? [v] : [] }) }))
    .filter((s) => s.items.length)
  return { ...masthead(issue.key), number, lead, sections }
}

/** WM-286: the league a club played in, or null for a club that has left the world. */
function leagueInWorld(world: World, clubId: ClubId): number | null {
  const l = world.leagues.findIndex((v) => v.clubIds.includes(clubId))
  return l < 0 ? null : l
}

/** The season review issue, built from the season's record and never stored (§12.9): the champion, the final table, scorers, the user's finish. */
export function reviewIssue(session: Session, season: number): NewsIssueView | null {
  const { world } = session, ctx = viewContext(session)
  const inSummary = world.phase.kind === 'season-end' && world.phase.stage.name === 'summary' && world.season === season
  const rec = inSummary ? recordSeason(session) : world.history.seasons.find((s) => s.season === season)
  if (!rec || !rec.table.length) return null
  const user = rec.userClubId
  const at = rec.table.findIndex((r) => r.clubId === user)
  const best = Math.max(0, ...world.history.seasons.filter((s) => s.season < season).map((s) => s.table[0]?.points ?? 0))
  const prev = world.history.seasons.filter((s) => s.season < season).find((s) => (s.table[0]?.points ?? 0) === best)
  const champion = rec.table[0]
  const sections: NewsIssueView['sections'] = [
    { id: 'table', items: [{ kind: 'table', key: 'table:final', afterMatchday: WM34.matchdays, rows: tableRows(rec.table.map((r) => ({ clubId: r.clubId, played: WM34.matchdays, points: r.points })), user) }] },
    ...(rec.topScorers.length ? [{ id: 'scorers', items: [{ kind: 'scorers' as const, key: 'scorers', rows: rec.topScorers.map((s) => ({ cloneId: s.cloneId, name: nameById(ctx, s.cloneId), clubId: s.clubId, goals: s.goals })) }] }] : []),
    { id: 'season', items: [{ kind: 'season', key: 'season', clubId: user, position: at >= 0 ? at + 1 : null }] },
    ...(prev && champion.points > best ? [{ id: 'records', items: [{ kind: 'record' as const, key: 'record:points', case: 'points', cloneId: null, name: null, clubId: champion.clubId,
      value: champion.points, previousValue: best, previousSeason: prev.season }] }] : []),
  ]
  // WM-286: the season's review sackings of coach clones in the user's league, in record order
  const league = (user !== null ? leagueInWorld(world, user) : null) ?? world.noClub?.league ?? (world.userClubId !== null ? leagueInWorld(world, world.userClubId) : null)
  const sackings = league === null ? [] : (world.history.sackings ?? [])
    .filter((r) => r.season === season && r.matchday === null && r.coachId !== null && leagueInWorld(world, r.clubId) === league)
    .flatMap((r) => {
      const v = resolveItem(ctx, { kind: 'manager-sacked', clubId: r.clubId, coachId: r.coachId!, matchday: r.matchday, reasons: r.reasons })
      return v ? [v] : []
    })
  if (sackings.length) sections.push({ id: 'boards', items: sackings })
  const moves = (seasonMoves(session, season) ?? []).flatMap((i) => { const v = resolveItem(ctx, i); return v ? [v] : [] })
  if (moves.length) sections.push({ id: 'moves', items: moves })
  return { ...masthead({ kind: 'review', season }), number: 0, lead: { kind: 'champion', key: 'champion', clubId: champion.clubId, points: champion.points }, sections }
}

/** The latest issue: the review from the summary to the end of the youth draft, otherwise the last one stored. */
export function latestIssue(session: Session): NewsIssueView | null {
  const { world } = session
  if (world.phase.kind === 'season-end') return reviewIssue(session, world.phase.stage.name === 'summary' ? world.season : world.season - 1)
  const issues = world.press?.issues ?? []
  return issues.length ? issueView(viewContext(session), issues[issues.length - 1], issues.length) : null
}

/** The archive (§12.9): this season's issues newest first, then each earlier season's review issue, newest first. */
export function archiveView(session: Session): NewspaperArchiveView {
  const { world } = session, ctx = viewContext(session)
  const current = (world.press?.issues ?? []).map((i, n) => issueView(ctx, i, n + 1)).reverse()
  const reviews = world.history.seasons.map((s) => s.season).filter((s) => s < world.season || world.phase.kind !== 'season-end')
    .sort((a, b) => b - a).flatMap((s) => { const r = reviewIssue(session, s); return r ? [r] : [] })
  const live = world.phase.kind === 'season-end' && world.phase.stage.name === 'summary' ? [reviewIssue(session, world.season)].filter((x): x is NewsIssueView => x !== null) : []
  return { kind: 'newspaper-archive', season: world.season, issues: [...live, ...current, ...reviews.filter((r) => !live.some((l) => l.season === r.season))] }
}

/** One issue of the archive by its season and tag, or null. */
export function archivedIssue(session: Session, season: number, tag: string): NewsIssueView | null {
  return archiveView(session).issues.find((i) => i.season === season && i.tag === tag) ?? null
}

/**
 * WM-98: the user's clones whose renewal talks may open now, in a window or on a matchday, each with his demand, by role
 * then id; `only` keeps one clone. They are no decision: the player card's Renew contract opens the terms sheet on one.
 */
export function renewalPrompts(session: Session, only?: CloneId): RenewalPromptView[] {
  const { world } = session, user = world.userClubId, ctx = viewContext(session)
  if (user === null || session.harness?.userAi) return []
  return renewable(world, user).filter((c) => only === undefined || c.id === only).flatMap((c) => {
    const d = ctx.market().demand(c.id)
    return d ? [{ cloneId: c.id, name: nameView(session.pack, c.name, c.dnaId), role: c.role, demandWageK: d.wageK, demandYears: d.years }] : []
  })
}
