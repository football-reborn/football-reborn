// The query entry point (runtime-design §8.6): each query reads the session and returns a view of views.ts, or a
// rejection with its code. Queries never write the world, the session or the derived values, and never draw randomness.
// Each query has its function in queries/, grouped by subject.
import type { CloneId, ClubId } from './ids.ts'
import type { ClubKitsView, MatchMinuteView, MatchRecordView } from './match-view.ts'
import type { CupId, DivisionId, FormationId, Lineup, Role, Session, Slot, TransferNews, VisibleCategory } from './types.ts'
import {
  viewContext, type CareerView, type CloneCardView, type ClubListView, type CoachAlmanacView, type CoachListView, type ContractsView, type CupDayResultView,
  type CupView, type DraftPicksView, type DraftView, type FinancesView, type FixturesView, type FriendliesView, type FriendlyResultView, type HistoryView,
  type HonoursTableView, type HonoursView,
  type LegendListView, type LegendPageView, type LegendWho, type LineupView, type LoanStandingView, type LoansView, type ManagerCardView, type ManagerNameView,
  type ManagerRecordView, type ManagersView, type MarketView, type MatchResultView, type MatchdayResultView, type NegotiationsView, type NewspaperArchiveView,
  type NewspaperIssueView, type NewspaperView, type ProbableLineupView, type QueryRejectedView, type RefereeCardView, type RetiredCloneView,
  type RetiredCoachView, type RetirementsView, type ScorersView, type SeasonSummaryView, type SlotCandidatesView, type SquadView, type StandingsView,
  type TransfersView, type UserSeasonsView, type WorldAlmanacView, type YouthDraftView,
} from './views.ts'
import { isObject, reject, type Answers, type Ask } from './queries/ask.ts'
import { careerQueries } from './queries/career.ts'
import { marketQueries } from './queries/market.ts'
import { resultsQueries } from './queries/results.ts'
import { seasonsQueries } from './queries/seasons.ts'
import { squadQueries } from './queries/squad.ts'

export { SQUAD_SORT_KEYS } from './queries/ask.ts'
export { takePacking } from './queries/results.ts'

/** §8.6: a squad sorts by age, condition, an economic figure or one visible category, never by an aggregate or a rating (P3). */
export type SquadSortKey = 'age' | 'condition' | 'marketValue' | 'wage' | 'contractEnd' | VisibleCategory

export interface SquadSort { key: SquadSortKey; dir: 'asc' | 'desc' }

/** The squad filters: role and position (a slot the clone lists, WM-19). */
export interface SquadFilter { role?: Role; position?: Slot }

/** The market filters: role, position, age range, one club or the free agents (`clubId: null`), maximum value and wage, and
 * Availability: `listedOnly` and `freeAgents` combine with OR (both give the listed clones and the free agents together). */
export interface MarketFilter {
  role?: Role; position?: Slot; minAge?: number; maxAge?: number; clubId?: ClubId | null; listedOnly?: boolean; freeAgents?: boolean; maxValueK?: number; maxWageK?: number
}

export type Query =
  | { type: 'clubs' }
  | { type: 'draft' }
  | { type: 'draft-picks' }   // every round's picks so far
  | { type: 'career' }
  | { type: 'squad'; clubId: ClubId; sort?: SquadSort; filter?: SquadFilter }
  | { type: 'clone'; cloneId: CloneId }
  | { type: 'lineup'; lineup?: Lineup }   // with a lineup, its view and problems, unsaved
  | { type: 'slot-candidates'; slotIndex: number; formation?: FormationId }
  | { type: 'probable-lineup'; clubId: ClubId }   // the eleven the club's auto-pick would field now
  | { type: 'club-kits'; clubId: ClubId }   // the club's home and away kits from the pack, as the open match's view gives them
  | { type: 'friendlies'; clubId: ClubId }   // a club's friendlies of the season, with their days and results
  | { type: 'standings'; division?: DivisionId }
  | { type: 'fixtures'; matchday?: number; division?: DivisionId }
  | { type: 'scorers'; division?: DivisionId }
  | { type: 'matchday-result'; matchday: number; division?: DivisionId }
  | { type: 'cup-day-result'; date: number }   // the cup day's results of `date`, the user's own in full
  | { type: 'match-result'; division: DivisionId; index: number }
  | { type: 'match-result'; cup: CupId; date: number; homeId: ClubId; awayId: ClubId }   // a played fixture's or cup tie's stored result
  | { type: 'friendly-result'; day: number }   // a friendly day's results, the user's friendly in full
  | { type: 'market'; filter: MarketFilter }
  | { type: 'negotiations' }
  | { type: 'transfers'; window?: TransferNews['window']; season?: number; clubId?: ClubId }
  | { type: 'loans' }   // WM-270, WM-275: the user's club's loans in and out
  | { type: 'loan-standing'; cloneId: number }   // WM-274, WM-275: how a clone the user listed for loan stands
  | { type: 'finances'; clubId?: ClubId }
  | { type: 'contracts' }
  | { type: 'season-summary'; division?: DivisionId }   // another division's final table, its merit shares and popularity
  | { type: 'retirements' }
  | { type: 'youth-draft' }
  | { type: 'history' }
  | { type: 'user-seasons' }   // the user's seasons by the managers he had
  | { type: 'honours'; competition: number }   // the roll of honour of one division or cup
  | { type: 'honours-table'; season: number; division: number }   // one past season's final table of a division
  | { type: 'cup'; cup: CupId }
  | { type: 'newspaper' }   // the Home's news (news.ts)
  | { type: 'newspaper-archive' }   // this season's issues and each earlier season's review issue
  | { type: 'newspaper-issue'; season: number; tag: string }   // one issue of the archive, read-only
  | { type: 'match-state'; from?: number; ended?: boolean }   // the open followed match (`ended`: the one that last ended), its record's events from index `from`
  | { type: 'match-record'; competition: number; fixture: number }   // a match's result in full and its record from kick-off, for its report
  | { type: 'legends'; text: string; who: LegendWho }   // the Almanac of the legends searched by name; the players or the coaches
  | { type: 'legend'; dnaId: number }   // a legend's page with the clones of its DNA
  | { type: 'world-almanac'; text: string }   // the career's retired clones searched by name
  | { type: 'retired-clone'; cloneId: CloneId }   // one retired clone's record (WM-148)
  | { type: 'coach-almanac'; text: string }   // the career's retired coaches searched by name
  | { type: 'retired-coach'; record: number }   // one retired coach's record (WM-238), by its place in history.retiredCoaches
  | { type: 'managers' }   // every club's manager
  | { type: 'manager-card'; clubId: ClubId }   // the card of a club's manager
  | { type: 'manager-record'; clubId: ClubId }   // the record of a club's manager at work
  | { type: 'referee-card'; code: string }   // the card of the referee clone of a DNA code (WM-236)
  | { type: 'pack-coaches' }   // page 150's coaches on the career's seed, with those the user may pick next (WM-233)
  | { type: 'next-manager-name'; coachId: number; n: number }   // the n-th first name offered for the next manager, while the pick waits (WM-233)

export type QueryView =
  | ClubListView | DraftView | DraftPicksView | CareerView | SquadView | CloneCardView | LineupView | SlotCandidatesView | ProbableLineupView | ClubKitsView | FriendliesView | StandingsView | FixturesView | ScorersView
  | MatchdayResultView | CupDayResultView | MatchResultView | FriendlyResultView | MarketView | NegotiationsView | TransfersView | LoansView | LoanStandingView | FinancesView | ContractsView | SeasonSummaryView | RetirementsView
  | YouthDraftView | HistoryView | UserSeasonsView | HonoursView | HonoursTableView | CupView | NewspaperView | NewspaperArchiveView | NewspaperIssueView | MatchMinuteView | MatchRecordView | QueryRejectedView
  | LegendListView | LegendPageView | WorldAlmanacView | RetiredCloneView | CoachAlmanacView | RetiredCoachView | CoachListView | ManagerNameView
  | ManagersView | ManagerCardView | ManagerRecordView | RefereeCardView

/** The view each query returns. */
export interface ViewOf {
  clubs: ClubListView; draft: DraftView; 'draft-picks': DraftPicksView; career: CareerView; squad: SquadView; clone: CloneCardView; lineup: LineupView; 'slot-candidates': SlotCandidatesView; 'probable-lineup': ProbableLineupView; 'club-kits': ClubKitsView; friendlies: FriendliesView
  standings: StandingsView; fixtures: FixturesView; scorers: ScorersView; 'matchday-result': MatchdayResultView; 'cup-day-result': CupDayResultView; 'match-result': MatchResultView; 'friendly-result': FriendlyResultView; market: MarketView; negotiations: NegotiationsView
  transfers: TransfersView; loans: LoansView; 'loan-standing': LoanStandingView; finances: FinancesView; contracts: ContractsView; 'season-summary': SeasonSummaryView; retirements: RetirementsView
  'youth-draft': YouthDraftView; history: HistoryView; 'user-seasons': UserSeasonsView; honours: HonoursView; 'honours-table': HonoursTableView; cup: CupView; newspaper: NewspaperView
  'newspaper-archive': NewspaperArchiveView; 'newspaper-issue': NewspaperIssueView; 'match-state': MatchMinuteView; 'match-record': MatchRecordView
  legends: LegendListView; legend: LegendPageView; 'world-almanac': WorldAlmanacView; 'retired-clone': RetiredCloneView
  'coach-almanac': CoachAlmanacView; 'retired-coach': RetiredCoachView; 'pack-coaches': CoachListView; 'next-manager-name': ManagerNameView
  managers: ManagersView; 'manager-card': ManagerCardView; 'manager-record': ManagerRecordView; 'referee-card': RefereeCardView
}

export type QueryResult<Q extends Query> = ViewOf[Q['type']] | QueryRejectedView

/** Every query's function; a type outside the table is refused. */
const ANSWERS: Answers = { ...careerQueries, ...squadQueries, ...resultsQueries, ...marketQueries, ...seasonsQueries }

/** runtime-design §8.6: a query's view, or `query-rejected` with the reason; the session is left as it was. */
export function runQuery<Q extends Query>(session: Session, query: Q): QueryResult<Q> {
  if (!isObject(query) || typeof query.type !== 'string' || !Object.hasOwn(ANSWERS, query.type)) return reject('unknown-query')
  const answer = ANSWERS[query.type] as (q: Q, ask: Ask) => QueryResult<Q>
  return answer(query, { session, ctx: viewContext(session), world: session.world, user: session.world.userClubId })
}
