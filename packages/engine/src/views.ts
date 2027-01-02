// P3-safe view models (runtime-design §10, DEC-14): the only shape in which a query result or an event leaves the engine.
// Abilities leave as half-step stars and star ranges, never as 0–255 values; money as integer k. SHAPES is the exact key
// set of every view, nested object and event payload, VIEW_KEYS its keys, and assertViewShape checks a value against it.
import { toStars, type RuntimePack } from '@football-reborn/contract'

import { ageOf, currentAttributes } from './ageing.ts'
import { ATTRS, CATEGORY_OF } from './attrs.ts'
import { shownForLoan } from './ai/loans.ts'
import type { LoanStandingKind } from './ai/loan-standing.ts'
import { askingPrice, listingRefusal, loanListingRefusal, marketDay, type MarketDay, type Refusal } from './ai/market.ts'
import { managersOf } from './coach.ts'
import { WM18, WM39, WM91, WM98 } from './constants.ts'
import { cupDayMatch } from './cups.ts'
import type { EngineEvent, RevealLevel } from './events.ts'
import type { Moment } from './moments.ts'
import { revealLevel, validateCommand } from './commands.ts'
import { wageBillK, wagePartK, wageRoomAtK } from './finance.ts'
import { matchdayOf } from './fixtures.ts'
import { averageTenths } from './history.ts'
import { LEAGUE, cardKey } from './lineup.ts'
import { endLoanCostK, ownerOf } from './loans.ts'
import type { CloneId, ClubId, DnaId } from './ids.ts'
import type { PackIndex } from './pack-index.ts'
import { SLOTS, learnedLevel, proficiency } from './positions.ts'
import { checkNegotiationCommand, closedTalk, lastDay, negotiations, placeFree, preContractEnding, preContractPeriod, renewalEnding, windowPhase } from './negotiation.ts'
import { committedK, pendingOf } from './pending.ts'
import { cyrb128 } from './rng.ts'
import { seasonByClub, splitSeasonClubs } from './season-clubs.ts'
import { slotValue } from './strength.ts'
import { movesOf, type CloneMove } from './transfer-record.ts'
import type {
  AlmanacRecord, Clone, CloneName, CupId, CupObjective, Decision, FormationId, Level, LevelReached, LineupPolicy, LineupProblem, LoanShare, MoveKind, Negotiation, NegotiationEnd,
  NegotiationKind, ObjectiveLevel, Phase, Role, Session, Slot, Stars, SeasonRow, SeasonStats, SquadProblem, Tactics, TransferNews, VisibleCategory, World, SackReason,
} from './types.ts'
import { VISIBLE_CATEGORIES, categoryStars } from './visible.ts'

// ── View types (runtime-design §10.1) ────────────────────────────────────────────────────────────────────────────────

/** A category's current stars, the precise value; no projected range or band reaches a view (DEC-88). */
export interface CategoryView { category: VisibleCategory; stars: Stars }
/** WM-145, WM-146, DEC-25, DEC-53: the clone's name and the DNA's; `dnaName` and `dnaPrimeYear` null when the pack lacks the DNA (DEC-12). */
export interface CloneNameView { firstName: string; dnaCode: string; generation: number; dnaName: string | null; dnaPrimeYear: number | null }
export interface CloneRowView {
  kind: 'clone-row'; cloneId: number; name: CloneNameView; shirt: number | null; role: Role; age: number
  mainPosition: Slot; categories: CategoryView[]; injuredFor: number
  academy: boolean; clubId: number | null; marketValueK: number
  wageK: number | null; contractEnd: number | null; listed: boolean   // WM-83, WM-95, WM-107
  askingK: number | null   // WM-310: the asking price of a listed clone, the user's or an AI club's; null when unlisted or a free agent
  condition: number                                                    // 0–100 (WM-79)
  suspendedFor: number   // WM-179: the matches he still owes in his club's next match's competition, 0 when he may play it
  notForSale?: boolean   // WM-95: marked Not for sale by his club, the user's or an AI club; the view never gives the floor of a bid
  loanListed?: boolean   // WM-274: on his club's loan list; false for a free agent
  loanOwnerId?: number | null   // WM-270: the owner while he is on loan; null otherwise
  // the position the query's filter names and the band (WM-20) he plays it at; absent with no position in the filter
  at?: { slot: Slot; band: 1 | 2 | 3 | 4 }
}
export interface SeasonStatsView {
  starts: number; goals: number; averageRating: number | null; won: number; drawn: number; lost: number
  clubs: { clubId: number; starts: number; goals: number; averageRating: number | null; won: number; drawn: number; lost: number }[]
}
/**
 * A finished season on the card and in a retired clone's record (WM-148). Its average rating to one decimal, null for a
 * season with no start and for a season with starts whose row is in a save from an older version. `clubs` splits the row
 * by club when he played league matches for more than one; empty otherwise.
 */
export interface CardSeasonView {
  season: number; clubId: number | null; starts: number; goals: number; averageRating: number | null
  clubs: { clubId: number; starts: number; goals: number; averageRating: number | null }[]
}
/** A career's starts and goals; its average rating to one decimal, null with no start or with a row of CardSeasonView's null. */
export interface CareerStatsView { starts: number; goals: number; averageRating: number | null }
export interface CardMoveView {
  season: number; window: TransferNews['window']; day: number; fromClubId: ClubId | null; toClubId: ClubId | null; feeK: number
  loan?: 'loan' | 'return'   // WM-276: on a loan's or a return's move alone
}
export interface CloneCardView {
  kind: 'clone-card'; row: CloneRowView
  subAttributes: { key: string; stars: Stars }[]   // the 50 visible sub-attributes (WM-9)
  popularity: Stars                               // WM-242: the clone's popularity 0–255 in stars
  proficiency: { slot: Slot; level: Level; learned: Level | null }[]   // the 17 slots (WM-19), each with the level learned there (WM-193)
  season: SeasonStatsView; career: CareerStatsView   // the career's average, the season in play's included
  seasons: CardSeasonView[]                        // each finished season, oldest first (WM-148), with its average 
  transfers: CardMoveView[]                       // WM-113: every move of the clone in the career, oldest first, the current season's included
  dnaId: number; look: number                      // the legend's page; the silhouette key, a 32-bit hash of seed and clone id
  nationality: string | null                       // WM-237: his DNA's three-letter code; null for a DNA the pack lacks (DEC-12)
  renewal: RenewalPromptView | null                // the user's clone whose renewal talks may open now, with his demand
  release: ReleaseView | null                      // the user's clone in a window: WM-88's cost and the minimum a refused release would break (GQ-2)
  signing: { demandWageK: number; demandYears: number } | null   // a free agent in a window: his demand (WM-96), which the terms sheet starts from
  // WM-253: another club's clone the user's club may offer a pre-contract now: his demand, which the terms sheet starts from
  preContract: { demandWageK: number; demandYears: number } | null
  // WM-253, WM-98: why another club's clone's pre-contract is barred now, and when it opens again; null when none is barred
  preContractBlock: PreContractBlockView | null
  listing: ListingView | null                      // the user's clone: whether List for sale applies, and why not; null for any other clone
  pending: PendingMarkView | null                  // WM-245: the clone's pending transfer; null with none
  talks: TalksMarkView | null                      // another club's clone or a free agent: the talks for him and why no offer opens; null with neither
  // WM-270: the loan of a clone on loan, `untilSeason` the season at whose end he returns; null otherwise
  // WM-87: at the user's club as borrower, `endCostK` what ending it now costs and `endRefusal` why end-loan would be
  // refused now; null on any other loan and outside the user's club
  loan: { ownerId: number; borrowerId: number; share: LoanShare; untilSeason: number; endCostK: number | null; endRefusal: string | null } | null
  // WM-274: the user's clone at his club: whether set-loan-listed applies, and why not; null for any other clone
  loanListing: { allowed: boolean; reason: 'academy' | 'on-loan' | 'lent-this-season' | null } | null
  // WM-274, WM-275, WM-271: another club's clone: whether he is on his club's loan list, and the refusal a loan ask
  // would get now (the engine's rejection code for open-negotiation with loanShare: 0), null when the ask would open; null otherwise
  loanOffer: { listed: boolean; refusal: string | null } | null
  renewalBlock: RenewalBlockView | null   // WM-98: the user's clone whose renewal ended and still bars, and when it opens again
}
/**
 * WM-92, WM-99: what the user sees of the talks for another club's clone or a free agent before an offer:
 * `others`, the other clubs' open purchases and free-agent talks for him; `agreed`, one of them has its fee agreed and is in
 * personal terms; `bar`, why no offer opens now: `move-agreed` (a pending transfer, WM-245, or a purchase agreed and waiting
 * for the seller's replacement, or a free-agent talk waiting for a place), `renewing` (his club's renewal); null when an
 * offer may open; WM-270: `on-loan` for the user's own clone lent out, before the other bars; WM-92, WM-245: `nextSeason`
 * true when he joined his club this season or is on loan and no bar applies, so an offer opens for next season. No answer of any party is
 * in it.
 */
export interface TalksMarkView { others: number; agreed: boolean; bar: 'move-agreed' | 'renewing' | 'on-loan' | null; nextSeason: boolean }
/** a market row's talks mark, by clone. */
export interface MarketTalksView extends TalksMarkView { cloneId: number }
/** WM-245: a window of a season. */
export interface PendingWindowView { window: 'summer' | 'winter'; season: number }
/**
 * WM-245: a clone's pending transfer on his card: `in` when the user's club bought him, `clubId` the selling club; `out`
 * otherwise, `clubId` the buying club; the window and season he moves in; WM-245: `clubId` null for a free agent's signing.
 */
export interface PendingMarkView { direction: 'in' | 'out'; window: 'summer' | 'winter'; season: number; clubId: ClubId | null; nextSeason: boolean }
/** WM-245: one of a club's pending transfers: the clone, the other club (null for a free agent's signing), the window he moves in, the agreed fee, wage a matchday and length. `nextSeason` true for a clone who joined his club this season. */
export interface PendingMoveView { cloneId: number; clubId: ClubId | null; window: 'summer' | 'winter'; season: number; feeK: number; wageK: number; years: number; nextSeason: boolean }
/** WM-245: a pending arrival, with the clone's row (still at his club, so not fieldable). `nextSeason` true for a clone who joined his club this season; `clubId` null for a free agent's signing. */
export interface PendingArrivalView { row: CloneRowView; clubId: ClubId | null; window: 'summer' | 'winter'; season: number; feeK: number; wageK: number; years: number; nextSeason: boolean }
/** WM-95: the user's clone may be listed or unlisted, or set-listed would be rejected `reason`; `row.listed` holds the listing. WM-271: `on-loan` for a loanee. `nextSeason` true when he joined the club this season. */
export interface ListingView { allowed: boolean; reason: 'academy' | 'on-loan' | 'lent-this-season' | null; nextSeason: boolean }
export interface ReleaseView { costK: number; blocked: 'squad-min' | 'role-min' | 'in-talks' | null }
export interface ManagerView { coachId: number; name: CloneNameView; age: number }
/** the manager of one club as every page names him: the coach clone on an AI club's bench (WM-222) or, at the user's club, the user's manager (WM-233). */
export interface ClubManagerView { clubId: number; name: CloneNameView; age: number; user: boolean }
/** every club's manager, in club id order; a club with an empty bench is not listed. */
export interface ManagersView { kind: 'managers'; managers: ClubManagerView[] }
/**
 * a manager's card: his name, age (WM-222) and nation (WM-237), the formations he knows, his preferred first (WM-227), the values
 * he manages with on WM-1's scale and his six sliders (WM-226, WM-234; null for a coach whose legend the pack lacks), his seasons at
 * the club, this one counted, the club's league record this season and the trophies the club won in his seasons there (WM-238).
 */
export interface ManagerCardView {
  kind: 'manager-card'; clubId: number; user: boolean; name: CloneNameView; age: number
  retireChance: number | null   // WM-223: the user's manager's chance of retiring at the season's end, from 56; null for a coach clone
  reputation: Stars   // WM-284: the manager's reputation in stars
  nationality: string | null; formations: FormationId[]
  values: { developing: Stars; motivating: Stars; discipline: Stars; reading: Stars; style: CoachStyleView } | null
  seasons: number; record: { played: number; won: number; drawn: number; lost: number }; trophies: { season: number; competition: number }[]
}
/** one match of the season a referee took (WM-236): the friendly's window day or the league matchday it is played after, the clubs, the score, the cards shown and the penalties scored; `matchday` is the league matchday, or a cup match's date (WM-136). */
export interface RefereeMatchView {
  competition: number; day: number | null; matchday: number | null; homeId: number; awayId: number; homeGoals: number; awayGoals: number
  yellow: number; red: number; penalties: number
}
/** a referee's card: his name and nation (WM-237) and the matches of the season he refereed, in the order they were played. */
export interface RefereeCardView { kind: 'referee-card'; code: string; name: CloneNameView; nationality: string | null; matches: RefereeMatchView[] }
/**
 * WM-233: the user's manager, the clone of pack coach `coachId`, with his age in the world's season; while the pick of the next
 * waits (`retired`), the manager who retired at the last rollover.
 */
export interface UserManagerView {
  coachId: number; name: CloneNameView; age: number; retired: boolean; formations: string[]; retireChance: number | null
  reputation: Stars   // WM-284: his reputation in stars
}
export interface ClubRowView {
  clubId: number; name: string; shortName: string; realName: string | null; league: number; division: number
  heritage: number; popularity: number; primaryColour: string; secondaryColour: string
}
export interface ClubListView { kind: 'club-list'; clubs: ClubRowView[] }
/**
 * Before a career: the pack's coaches for page 150 on a career's seed, most stars first, with no stars as a coach (WM-233,
 * DEC-81). Whether the pack stores a formation or WM-227 draws it is not in the view; `careerYear` the year his career centres on (WM-227).
 * `formations` lists the formations the clone knows, the preferred first (`userManagerFormations`); `legend` holds the legend's own
 * developing and motivating in stars (WM-226), shown as his and not the clone's, who reads 0 for both, never shown (WM-233).
 * his discipline and game reading in stars and his style on the six sliders (WM-234), his and not the clone's.
 */
export interface CoachRowView {
  coachId: number; knownAs: string; fullName: string; nationality: string; birthYear: number; dnaCode: string
  formations: string[]; careerYear: number | null
  legend: { developing: Stars; motivating: Stars; discipline: Stars; reading: Stars; style: CoachStyleView }
}
/** WM-53, WM-300: a legend's style on WM-53's six sliders, each 1–5 (WM-234). */
export interface CoachStyleView { tempo: number; width: number; pressing: number; lineHeight: number; passingStyle: number; mentality: number }
/** a formation's slots, goalkeeper first, then each line left to right (WM-18), for the card's pitch. */
export interface FormationSlotsView { formation: string; slots: string[] }
/** `free` the coaches the user may pick next in a career, those whose person lives as no clone (WM-14, WM-233), in ascending id; null before a career, where any may be picked. */
export interface CoachListView { kind: 'coach-list'; seed: string; coaches: CoachRowView[]; formationSlots: FormationSlotsView[]; free: number[] | null }
/** Page 151: the n-th first name offered for the clone of a coach on a seed (WM-233); `generation` the clone's, 1 at New Career and the next of his DNA for the next manager (WM-146). */
export interface ManagerNameView { kind: 'manager-name'; coachId: number; n: number; firstName: string; dnaCode: string; generation: number }
/**
 * Pages 200–204 and 300: the four-league world a seed draws, each division most heritage first (WM-124, WM-125); also
 * the club's popularity as it enters the world in stars of its 0–255 (WM-104, P7), its seats (WM-105) and its season-1
 * budget in k (WM-46).
 */
export interface DrawClubView {
  clubId: number; name: string; shortName: string; realName: string | null; heritage: number; popularity: Stars; seats: number; budgetK: number
  primaryColour: string; secondaryColour: string; crestPartition: string; crestCharge: string   // the crest's parts 
  kitShirt: string | null; kitSecond: string | null   // the home kit's shirt and second colour as #rrggbb, which the crest takes; null without
}
/**
 * WM-248, WM-249: New Career's world sizes for the almanac in force: the size in force, the suggested one (the largest the
 * almanac fills alone), the almanac's clubs with a legend in each WM-124 area, and each size of WORLD_SIZES with its areas (the
 * chosen ones for the size in force's league count, else the default ones), its clubs, whether the almanac fills it alone, and its
 * players, coaches and clubs as needed, held and generated.
 */
export interface WorldSizesView { kind: 'world-sizes'; chosen: WorldSizeView; suggested: WorldSizeView; areas: SizeAreaView[]; sizes: WorldSizeRowView[] }
export interface WorldSizeView { areas: number[]; secunda: boolean }
export interface SizeAreaView { area: number; clubs: number; name: string | null }
export interface WorldSizeRowView {
  leagues: number; secunda: boolean; areas: number[]; clubs: number; alone: boolean; players: SizeNeedView; coaches: SizeNeedView; generatedClubs: number
}
export interface SizeNeedView { need: number; have: number; generated: number }
export interface WorldDrawView {
  kind: 'world-draw'; seed: string; redraws: number[]; suggested: number
  leagues: { league: number; area: number; name: string | null; divisions: { division: number; clubs: DrawClubView[] }[] }[]   // area: the league's WM-124 area (WM-248); name: the almanac's own name for it, null without own areas
}
export interface PhaseView { name: 'draft' | 'summer-window' | 'matchday' | 'cup-day' | 'winter-window' | 'summary' | 'youth-draft'; day: number | null; matchday: number | null }
/** WM-280, WM-281, WM-286: the user's board at his club: objectives, confidence out of 100, terms, worry and the last review. */
export interface UserBoardView {
  season: number; league: ObjectiveLevel; place: number; cup: CupObjective | null; confidenceOutOf100: number
  terms: { results: number; place: number; fans: number; money: number }
  worried: boolean; review: BoardReviewView | null
}
/** WM-283: the board's review at the season's end, with the cup outcome, the money misses and the trophies won. */
export interface BoardReviewView { season: number; reached: LevelReached; delta: number; cup: 'met' | 'missed' | null; budget: boolean; wages: boolean; trophies: CupId[] }
/** WM-282, WM-283: the user's last sacking while he has no club, confidence out of 100. */
export interface UserSackingView { season: number; matchday: number | null; clubId: number; confidenceOutOf100: number; place: number; reasons: SackReason[] }
/** the Home's decisions: a lineup-invalid one also names the clones who left, so it need not find them among the club's rows. */
export type DecisionView =
  | Exclude<Decision, { kind: 'lineup-invalid' }>
  | (Extract<Decision, { kind: 'lineup-invalid' }> & { left: LineupLeftView[] })
export interface CareerView {
  kind: 'career'; season: number; phase: PhaseView; userClubId: number | null; league: number; division: number; budgetK: number | null
  nextFixture: { matchday: number; opponentId: number; home: boolean; referee: CloneNameView | null } | null   // the referee WM-236 gives the match
  nextCup: NextCupView | null   // the user's next cup date, played after league matchday `date`
  lastCup: number | null   // the date of the last cup match the user's club played this season; null before its first
  decisions: DecisionView[]; offers: { offerId: number; clubId: number; division: number; budgetK: number; squadStars: number; bench: boolean }[]; version: number   // WM-285: bench, an empty-bench offer
  squadProblems: SquadProblem[]   // WM-41, GQ-3: the user's squad against the rules through the summer window, before the deadline day raises it
  followed: boolean   // a followed match is open, and every other change waits until it ends
  friendlies: UserFriendlyView[]   // WM-214: the user's friendlies of the season in day order; none without a club or in a one-league world
  areas: number[]   // WM-248: each league's WM-124 area, which names it
  areaNames: string[]   // parallel to `areas`: the almanac's own name for it, '' without own areas
  secunda: boolean   // WM-248: the leagues keep their Liga Secunda, so a division's tier is its id's parity; without, every division is a Liga Prima
  almanac: AlmanacRecord | null   // the almanac the career plays on, its repository, commit, fingerprint, version and description; null when the career was started without one
  manager: UserManagerView | null   // WM-233: the user's manager, or the one who retired while the pick of the next waits
  board: UserBoardView | null   // WM-280, WM-281, WM-286: the user's board at his club; null without a club or a board
  sacking: UserSackingView | null   // WM-282, WM-283: his last sacking while he has no club; null with a club or with none
  moments: Moment[]   // the user's club's moments decided by the last league matchday played, in decision order; none before matchday 1 and without a club
  lineupPolicy: LineupPolicy   // WM-313: the stored lineup policy, else balanced
}
/** one of the user's friendlies: the window day, the opponent, the venue and, once played, the score, the home side's goals first. */
export interface UserFriendlyView { day: number; opponentId: number; home: boolean; homeGoals: number | null; awayGoals: number | null; referee: CloneNameView | null }   // WM-236's referee
/** WM-218: a club's friendlies of the season in day order, each with its two sides and, once played, its score. */
export interface FriendliesView { kind: 'friendlies'; season: number; clubId: number; rows: FriendlyRowView[] }
/**
 * One friendly of a club's list; `index` its place in the season's list, as watch-friendly takes it, and `watch` whether it can be
 * watched now (`open`), after the user's own friendly of today (`after-own`), or not (null); `report` whether its match report opens now.
 */
export interface FriendlyRowView { day: number; homeId: number; awayId: number; homeGoals: number | null; awayGoals: number | null; index: number; watch: 'open' | 'after-own' | null; report: boolean }
/** WM-245: `departures` the club's clones pending out, among its rows; `arrivals` the clones pending in, not among them. */
export interface SquadView {
  kind: 'squad'; clubId: number; rows: CloneRowView[]; manager: ManagerView | null; departures: PendingMoveView[]; arrivals: PendingArrivalView[]
}
export interface LineupStarterView {
  slotIndex: number; slot: Slot; cloneId: number; name: CloneNameView; shirt: number | null; level: Level; learned: Level | null; condition: number; injuredFor: number
}
/** WM-24: one place the user's lineup fill gave, with the next league matchday, the reason and both clones' names. */
export interface LineupFillView { season: number; matchday: number; outId: CloneId; inId: CloneId; reason: 'injured' | 'suspended' | 'left'; outName: CloneNameView | null; inName: CloneNameView | null }
/** a clone a lineup's `not-in-club` problem names, with the name the world or its retired record holds. */
export interface LineupLeftView { cloneId: number; name: CloneNameView }
export interface LineupView {
  kind: 'lineup'; formation: FormationId | null; auto: boolean; starters: LineupStarterView[]
  captains: number[]          // WM-194: the user's listed captains in order, up to 3 starters
  problems: LineupProblem[]; left: LineupLeftView[]; tactics: Tactics
  slots: Slot[]               // the formation's 11 slots, GK first (WM-18); none while the lineup is automatic
  formations: FormationId[]   // WM-18's, in FORMATION_IDS order 
  known: FormationId[]        // the formations the user's manager knows, his preferred first (WM-227); empty with no manager
  familiarity: number[]       // WM-254: the club's familiarity with each formation of `formations`, in its order, 38–255
  draft: boolean              // the view of a lineup the query carried, not the one saved
  bench: { benchIndex: number; row: CloneRowView }[]   // WM-180: the named bench's own clones, in its order; empty when none is named
  takers: TakerListView[]     // WM-173: the penalty, free-kick and corner lists in that order, up to 3 clones each; a list the user left empty, or all of them at a club that never set any, is empty
  delegation: DelegationView  // WM-257: the parts the user left to his manager, who chooses them before every match
  fills: LineupFillView[]     // WM-24: the lineup fills of the next match whose taker is still in the eleven
}
/** WM-257: each switch of the user's delegation, true while his manager chooses that part (`captains`: the captains and takers); WM-313: `policy` the stored lineup policy, else balanced. */
export interface DelegationView { lineup: boolean; captains: boolean; tactics: boolean; policy: LineupPolicy }
export interface TakerListView { kind: 'penalty' | 'freeKick' | 'corner'; clones: { cloneId: number; name: CloneNameView }[] }
/** the eleven a club's auto-pick would field now (its held lineup for a club that holds one), each starter on his slot; no formation and no starter when it cannot field eleven before its kick-off signings (WM-185). */
export interface ProbableLineupView { kind: 'probable-lineup'; clubId: number; formation: FormationId | null; starters: { slotIndex: number; slot: Slot; cloneId: number; name: CloneNameView; shirt: number | null }[]
  bench: { benchIndex: number; pos: Slot; cloneId: number; name: CloneNameView; shirt: number | null }[] }   // the bench the club takes to the kick-off
export interface SlotCandidatesView { kind: 'slot-candidates'; formation: FormationId; slotIndex: number; slot: Slot; candidates: { row: CloneRowView; level: Level; learned: Level | null }[] }
export interface StandingRowView { position: number; clubId: number; played: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; points: number }
export interface StandingsView { kind: 'standings'; season: number; division: number; rows: StandingRowView[] }
export interface FixtureRowView { index: number; matchday: number; homeId: number; awayId: number; homeGoals: number | null; awayGoals: number | null }
export interface FixturesView { kind: 'fixtures'; season: number; division: number; matchday: number | null; fixtures: FixtureRowView[] }
export interface ScorerRowView { cloneId: number; name: CloneNameView | null; clubId: number | null; goals: number }
export interface ScorersView { kind: 'scorers'; season: number; division: number; rows: ScorerRowView[] }
/** A goal: its scorer (an own goal has no clone, WM-28), his side, its minute (`plus` numbers an added minute, WM-181), the penalty
 * mark and, an own goal's author (`ownBy`) and his name (`ownName`); null on a goal and on an own goal of a match in a save from an older version. */
export interface GoalView { cloneId: number | null; name: CloneNameView | null; side: 'home' | 'away'; minute: number; plus: number; penalty: boolean; ownBy: number | null; ownName: CloneNameView | null }
/** the user's next cup match; the opponent and `home` stay null until WM-131 fixes them, `home` also at a neutral venue. */
export interface NextCupView { cup: CupId; stage: CupStageName; date: number; opponentId: number | null; home: boolean | null; neutral: boolean }
export type CupStageName = 'preliminary' | 'last-32' | 'last-16' | 'quarter-final' | 'semi-final' | 'final' | 'group'
/** a cup match played on the date after a league matchday. */
export interface CupMatchView { homeId: number; awayId: number; neutral: boolean; knockout: boolean; homeGoals: number; awayGoals: number; extraTime: boolean; penaltiesWinner: number | null; scorers: GoalView[] }
export interface MatchdayResultView {
  kind: 'matchday-result'; matchday: number; division: number
  fixtures: ResultFixtureView[]
  // on the cup day, for its matchday, the attendance of the user's home league match, which the close's event gives later; null at any other time
  gate: { fixture: number; clubId: number; attendance: number; capacity: number } | null
}
/** the cup day's results of `date`: the matches of that date alone in the user's league cup and the two continental cups, and the user's own in full. */
export interface CupDayResultView {
  kind: 'cup-day-result'; date: number
  cups: { cup: CupId; stage: CupStageName; matches: CupMatchView[] }[]
  own: ResultFixtureView | null   // the user's cup match of the date in full; null when he played none
}
/** one played league fixture or cup match in full, for its report, with the competition, round and ground it was played at. */
export interface MatchResultView {
  kind: 'match-result'; fixture: ResultFixtureView
  division: number | null; cup: CupId | null   // the league's division, or the cup; the other is null
  matchday: number   // the fixture's matchday, or a cup date's league matchday
  stage: CupStageName | null   // a cup date's stage; null for a league match
  neutral: boolean; extraTime: boolean; penaltiesWinner: number | null   // a cup tie's ground and how it ended beyond 90 minutes
}
/**
 * One played match in full: the score, the scorers, each side's ratings (WM-68), WM-178's injuries, WM-169's cards and
 * WM-161's changes, each of the last three with its minute and added minute (WM-181).
 */
/**
 * a played match's report: the score, each goal in the order scored, and the cards, the changes and the injuries with their
 * minutes. The newspaper prints the goals, the sendings-off and the injuries only; the results page prints all of it.
 */
export interface MatchReportView {
  homeId: number; awayId: number; homeGoals: number; awayGoals: number; scorers: GoalView[]
  cards: { cloneId: number; name: CloneNameView | null; side: 'home' | 'away'; kind: 'yellow' | 'second-yellow' | 'red'; minute: number; plus: number }[]
  changes: { side: 'home' | 'away'; outId: number; outName: CloneNameView | null; inId: number; inName: CloneNameView | null; minute: number; plus: number }[]
  injuries: { cloneId: number; name: CloneNameView | null; side: 'home' | 'away'; matchdays: number; minute: number; plus: number }[]
}
export interface ResultFixtureView extends MatchReportView {
  competition: number; fixture: number; report: boolean   // as match-record takes them (−1 unknown); whether its record opens now
  referee: CloneNameView | null   // WM-236: the referee stored with the result; null in a world with none
  ratings: { cloneId: number; name: CloneNameView | null; side: 'home' | 'away'; slot: Slot; rating: number }[]
}
/**
 * WM-218: a friendly day's results: the user's friendly of `day` in full, null when he played none that day, and the day's
 * friendlies of the user's league's clubs, his own first, then those of his division and of the league's other division, each in the
 * draw's order, as the newspaper's Friendlies section lists them.
 */
export interface FriendlyResultView {
  kind: 'friendly-result'; season: number; day: number; own: ResultFixtureView | null
  results: { homeId: number; awayId: number; homeGoals: number; awayGoals: number; index: number; watch: boolean; report: boolean }[]   // as FriendlyRowView, watchable now; its report opens
}
/** the open window with its day and deadline day (WM-91); outside the windows, the next one. */
export interface MarketWindowView { window: 'summer' | 'winter'; day: number; lastDay: number; deadline: boolean }
/**
 * the user's budget, wage bill a matchday, eligible squad of WM-41's maximum (32) and open purchase and free-agent negotiations of
 * WM92.maxOpenUser; WM-245: the fees committed to his pending arrivals and how many they are, which count against WM41.max.
 */
export interface MarketCountersView {
  budgetK: number; wageBillK: number; squad: number; squadMax: number; open: number; openMax: number; committedK: number; pendingArrivals: number
  nextSeason: number   // WM-41: how many of pendingArrivals are for next season, which take no place this season
  loansOut?: number   // WM-275: the user's clones lent out, which count against his 32 with `squad`; absent at 0
}
export interface MarketView {
  kind: 'market'; rows: CloneRowView[]; window: MarketWindowView | null; next: { window: 'summer' | 'winter'; season: number } | null
  counters: MarketCountersView | null   // none without a club
  // WM-245: on a matchday, offers for club clones are open and a purchase agreed now moves the clone in this window; null otherwise
  joins: PendingWindowView | null
  talks: MarketTalksView[]   // the rows' clones with another club's talks or a bar, ascending clone id
}
export interface NegotiationView {
  negotiationId: number; kind: NegotiationKind; cloneId: number; name: CloneNameView | null; buyerId: number; sellerId: number | null
  side: 'buyer' | 'seller'; stage: 'fee' | 'terms'; turn: 'buyer' | 'seller' | 'clone'; status: 'open' | 'completed' | 'closed'; end: NegotiationEnd | null
  refusal: Refusal | null   // WM-97: the clone's main reason when he refused (a renewal's unsettled refusal is `place`); else null
  openedDay: number
  // WM-93: rivalK, the best rival offer above this bid at the seller's last counter, else null
  fee: { round: number; offerK: number; counterK: number | null; agreedK: number | null; rivalK: number | null } | null
  terms: { round: number; demandWageK: number; demandYears: number; offerWageK: number | null; offerYears: number | null; askWageK: number } | null
  facts: NegotiationFactsView | null   // while the negotiation is open; null once it has ended
  // the other clubs' open bids for the clone while this one is open (WM-92); on the deadline day, the user's answers left
  // in it (WM-91), else null
  otherBids: number; deadlineAnswersLeft: number | null
  otherAgreed: boolean   // one of the other bids has its fee agreed and is in personal terms
  // WM-97: the clubs in personal terms with the clone now: his open purchases in the terms stage with no waiting, this
  // one included when it is one; 0 when this negotiation is not open
  talking: number
  joins: PendingWindowView | null   // WM-245: a purchase that ended in a pre-agreement, the window the clone moves in; else null
  nextSeason: boolean   // WM-92, WM-245: an open purchase of a clone who joined his club this season, or a completed one whose pending transfer is marked next season
  loaned: boolean   // WM-92, WM-270: an open purchase, or one completed with its pending transfer waiting, of a clone on loan at the buyer
  lentTo: ClubId | null   // WM-92, WM-270: the borrower's id when the clone of an open or pre-agreed purchase or pre-contract is on loan at a club that is not the buyer
  waits: NegotiationWaitsView | null   // while a purchase waits for the seller's replacement; else null
  loan?: { round: number; offer: LoanShare; counter: LoanShare | null; agreed: LoanShare | null } | null   // WM-271: a loan negotiation's shares; null on other kinds
}
/**
 * WM-99: an agreed purchase waiting for the seller's replacement: the role of the clone sold, and the window whose end closes
 * it no-replacement, of `season`; `window` null when the season's last matchday closes it (a deal waiting after matchday 19).
 * WM-41: `place` true when the move waits for a free place in the buyer's squad (it closes squad-full).
 * `money` says a deal waits for the money, asking the seller (`ask`) or with the seller agreed (`held`); else null.
 */
export interface NegotiationWaitsView { role: Role; window: 'summer' | 'winter' | null; season: number; place: boolean; money?: 'ask' | 'held' | null }
/**
 * what the user decides
 * an open negotiation on. `row` the clone as the lists show him (role, position, age, the five categories, market value, contract);
 * his demand (WM-96) in k a matchday and years; for the user's own clone, sold or renewed, `own`: his slot in the user's lineup
 * (the one set, else the auto-pick the market reads, WM-24) or null when he does not start, and `cover`, the eligible clone of the
 * squad not in the eleven and not injured with the highest slot value there, ties to the lower id; null for another club's clone
 * or a free agent. The user's budget and wage bill a matchday now (WM-83, WM-87). `committedK` the fees
 * committed to his pending arrivals (WM-245), and `acceptRefused` the reason the engine's own command check gives now for
 * refusing his accept (WM-90, WM-99), null when it would take it or when the turn is not his. `wageRoomAfterK` the WM-108 wage
 * room a season of the user's club with the budget and the wage bill the deal leaves (the fee agreed, else the other side's last
 * move, else the user's, in or out; the wage he asks joins, his wage leaves, a renewal swaps them, a loan moves the borrower's
 * share), rounded.
 */
export interface NegotiationFactsView {
  row: CloneRowView
  demandWageK: number; demandYears: number
  own: { slot: Slot | null; cover: { cloneId: number; name: CloneNameView } | null } | null
  budgetK: number; wageBillK: number; wageRoomAfterK: number
  committedK: number; squadFull: boolean; acceptRefused: 'budget-negative' | 'insufficient-budget' | null
}
/** `items` the user's open negotiations; `ended` those of this window, or of this period of talks, that ended, with how;
 * `completed` all the user's club's deals of the season, newest first. */
export interface NegotiationsView { kind: 'negotiations'; items: NegotiationView[]; ended: NegotiationView[]; completed: OwnDealView[] }
/**
 * `bidders` on a purchase (and a pre-agreement), the distinct clubs that bid for the clone in its window; null on any
 * other item. `joins` on a pre-agreement, the window the clone moves in; null on any other item.
 */
export type TransferItemView = Omit<TransferNews, 'name' | 'bidders' | 'joins' | 'end' | 'refusal' | 'nextSeason' | 'share' | 'paidK'> & {
  name: CloneNameView | null; fromName: string | null; toName: string | null; bidders: number | null; joins: PendingWindowView | null
  end: NegotiationEnd | null   // on a fell-through, how the sale ended; null on any other item
  refusal: Refusal | null      // on a fell-through the clone refused, his main reason (WM-97); null on any other item
  waits: NegotiationWaitsView | null   // on a fell-through no-replacement, the role and the window whose end closed it; else null
  nextSeason: boolean   // WM-92, WM-245: a pre-agreement for a clone who joined his club this season, moving next summer
  share?: LoanShare     // WM-276: on a loan and a loan return
  paidK?: number        // on a loan-return that ended early, what the borrower paid the owner (thousands)
}
/**
 * a deal of the user's club the Home's notice lists, with the clone's role: a transfer item plus the role of the clone it
 * names.
 */
export type OwnDealView = TransferItemView & { role: Role }
export interface TransfersView { kind: 'transfers'; items: TransferItemView[] }
/**
 * WM-270, WM-275: one of the user's club's loans, in or out: the clone's row, his owner and borrower, the borrower's share,
 * the user's club's part of his wage a matchday (`wagePartK`) and the season the loan ends.
 */
export interface LoanRowView { row: CloneRowView; ownerId: number; borrowerId: number; share: LoanShare; partK: number; untilSeason: number }
export interface LoansView { kind: 'loans'; in: LoanRowView[]; out: LoanRowView[] }
/**
 * WM-274, WM-275: how a clone the user listed for loan stands, by the AI clubs' own conditions: `standing` null (and
 * `clubs` 0) when the clone is not his, on loan, not listed, in an open negotiation but other clubs' purchases (none waiting), has a pending transfer, or had a loan
 * negotiation in this window; else the kind and, for `open`, the number of AI clubs that would take him.
 */
export interface LoanStandingView { kind: 'loan-standing'; cloneId: number; standing: LoanStandingKind | null; clubs: number }
export interface LedgerView {
  startK: number; mediaEqualK: number; mediaPopularityK: number; mediaMeritK: number; ticketsK: number; cupsK: number; sponsorK: number; commercialK: number
  runningK: number; wagesK: number; feesInK: number; feesOutK: number; releaseK: number
}
/** a club's money of the season before, from the history: its closing budget and popularity and that season's ledger. */
export interface FinancesLastView { season: number; budgetK: number; popularity: Stars; ledger: LedgerView; attendance: number; homeMatches: number }
/** WM-239: a club's shirt sponsor contract: the sponsor (0…47, named by the game), its fee a season in k and its last season. */
export interface SponsorView { brand: number; feeK: number; until: number }
/**
 * `last` is null in season 1; `wageRoomK` is WM-108's annual wage room of the user's own club, null for another club (WM-9);
 * `sponsor` is the club's shirt sponsor contract (WM-239), null for a club that holds none.
 */
export interface FinancesView {
  kind: 'finances'; clubId: number; season: number; budgetK: number; ledger: LedgerView; wageBillK: number
  popularity: Stars; capacity: number; attendance: number; homeMatches: number; wageRoomK: number | null; last: FinancesLastView | null
  sponsor: SponsorView | null
  committedK: number   // WM-245: the fees committed to the club's pending arrivals, paid as their window opens
}
export interface ContractRowView { row: CloneRowView; lastSeason: boolean; demandWageK: number | null; demandYears: number | null; renewalWageK: number | null }
export interface ContractsView { kind: 'contracts'; rows: ContractRowView[] }
/** a club in the kick-off news: its place and points after the last matchday and its last league results, oldest first. */
export interface NewsClubView { clubId: number; position: number; points: number; played: number; last: string[] }
/** a clone out of the next match, injured for `injuredFor` matchdays or banned in its competition. */
export interface NewsMissingView { cloneId: number; name: CloneNameView | null; injuredFor: number; suspended: boolean; suspendedFor: number }   // the matches of that competition a banned clone still owes
export interface NewsResultView { homeId: number; awayId: number; homeGoals: number; awayGoals: number; scorers: GoalView[] }
/** DEC-19, DEC-61: the Home's news, derived from the world at query time (news.ts). */
export interface NewspaperView {
  kind: 'newspaper'; season: number; league: number; division: number; played: number | null
  kickoff: {
    matchday: number; home: boolean; own: NewsClubView; opponent: NewsClubView; ownMissing: NewsMissingView[]; opponentMissing: NewsMissingView[]
    // on the cup day the cup match of the day, its competition, date, ground and referee; null on any other day
    cup: { cup: CupId; stage: CupStageName; date: number; neutral: boolean; referee: CloneNameView | null } | null
  } | null
  result: MatchReportView | null; round: NewsResultView[]   // the user's match as its report
  table: { position: number; clubId: number; played: number; points: number }[]
  tableSeason: number | null   // the season of the table; the season before's final table from the rollover until the new season's first matchday is played
  deals: TransferItemView[]
  // the user's club's deals since the last league matchday played, newest first (news.ts)
  ownDeals: OwnDealView[]
  injuries: NewsMissingView[]; negotiations: NegotiationView[]
  issue: NewsIssueView | null            // the latest issue: the stored one, or the review issue from the summary to the end of the youth draft
  contractsEnding: Extract<NewsItemView, { kind: 'contracts-ending' }>[]   // the user's contracts ending this season, computed live from the world on every day of the season (WM-98)
  // on a window's deadline day and the first day after it, that day's purchases and signings, the biggest fee first (news.ts)
  deadlineDay: { window: 'summer' | 'winter'; count: number; deals: TransferItemView[] } | null
  // WM-218: through the summer window, the last friendly day played. The user's friendly as its report, at most
  // NEWS_CAPS.friendlies others (his next league opponent's, then his division's clubs' by last season's table), and how many
  // friendlies of his league's clubs the day's results page lists
  friendlies: { day: number; own: MatchReportView | null; results: NewsResultView[]; count: number } | null
  // WM-246: on a window day, the day's transfer rumours, the most valuable clone first; a report of talks and a link look alike
  rumours: RumourView[]
  // WM-113: the answers to the user's own purchase and signing talks that this page reports, the oldest first (news.ts)
  answers: AnswerView[]
  // WM-259: what the user's manager decided while Season end ran on autopilot, null without a run
  report: ManagerReportView | null
  lineupFills: LineupFillView[]   // WM-24: the lineup fills of the next match whose taker is still in the eleven
}
/**
 * WM-259: one line of the manager's report as the newspaper carries it, with the clone's name and whether he is still in the
 * world. WM-259, WM-276: `loan-out` and `loan-in` lines carry `share`, the wage share agreed or last offered (null on every other kind).
 */
export interface ManagerReportLineView {
  kind: 'bid' | 'renewal' | 'purchase' | 'signing' | 'pre-contract' | 'youth' | 'squad-signing' | 'promoted' | 'released' | 'forced-sale' | 'loan-out' | 'loan-in'
  cloneId: number
  clubId: number | null
  outcome: 'done' | 'refused' | 'no-deal' | 'fell-through'
  offerK: number | null
  askK: number | null
  feeK: number | null
  wageK: number | null
  years: number | null
  share: number | null
  refusal: 'place' | 'level' | 'wage' | 'stay' | null   // a renewal line: the clone's main reason when he refused (WM-97)
  joins: PendingWindowView | null
  name: CloneNameView | null
  inWorld: boolean
}
/** WM-259: the report of a Season end run on autopilot: the matches the manager picked the side for and his lines. */
export interface ManagerReportView { season: number; matches: number; lines: ManagerReportLineView[] }
/**
 * WM-113: an answer that moved or ended the user's purchase or free-agent talks for `cloneId` (of `sellerId`, null for a
 * free agent): the seller agreed the fee, the move waits for the seller's replacement, the deal completed (`joins`: a
 * pre-agreement's window), or the talks ended `end` (`refusal`: the clone's main reason). `feeK` is the fee agreed, else the
 * last offered (0 for a signing).
 */
export interface AnswerView {
  negotiationId: number; kind: 'purchase' | 'free-agent' | 'pre-contract' | 'loan'; answer: 'fee-agreed' | 'waiting' | 'completed' | 'ended'; end: string | null
  refusal: string | null; cloneId: number; name: CloneNameView | null; sellerId: number | null; feeK: number; joins: PendingWindowView | null
  waits: NegotiationWaitsView | null   // on a move waiting for the seller's replacement, or ended no-replacement, its role and window; else null
  share?: LoanShare | null   // WM-276: on a loan answer, the share agreed or last offered; null on other kinds
  nextSeason: boolean   // WM-92, WM-245: a completed move of a clone who joined his club this season, next summer
}
/** WM-246: a rumour: `buyerId` is in talks with, or said to want, the clone of `sellerId`. */
export interface RumourView { cloneId: number; name: CloneNameView | null; buyerId: number; sellerId: number }
/** a clone whose renewal talks may open now, with his demand, which the terms sheet starts from (WM-98). */
export interface RenewalPromptView { cloneId: number; name: CloneNameView; role: Role; demandWageK: number; demandYears: number }
/** WM-98: why the user's clone's renewal is barred now, and when it opens again: a window day, the next matchday, or after the window. */
export interface RenewalBlockView { reason: 'place' | 'refused' | 'terms' | 'walked-away'; opens: { kind: 'day'; day: number; days: number } | { kind: 'matchday' } | { kind: 'after-window' }; leaves: boolean /* his contract ends this season and no renewal is agreed */ }
/** WM-253, WM-98: why another club's clone's pre-contract is barred now, and when it opens again; `opens` null for a loan or a deal agreed. */
export interface PreContractBlockView { reason: 'agreed' | 'ended'; opens: RenewalBlockView['opens'] | null }
/** §12.9: one item of an issue, resolved; `key` feeds the variant hash and `case` names the template's case. */
export type NewsItemView =
  | { kind: 'user-match'; key: string; case: 'win' | 'draw' | 'loss' | 'big-win' | 'big-loss'; homeId: number; awayId: number; homeGoals: number; awayGoals: number
      scorers: GoalView[]; ratings: MatchdayResultView['fixtures'][number]['ratings'] }
  | { kind: 'round'; key: string; matchday: number; results: NewsResultView[] }
  | { kind: 'table'; key: string; afterMatchday: number; rows: { position: number; clubId: number; played: number; points: number }[] }
  | { kind: 'transfer'; key: string; case: TransferNews['kind']; item: TransferItemView }
  | { kind: 'more'; key: string; section: string; count: number }
  | { kind: 'title'; key: string; clubId: number; points: number; matchdaysLeft: number }
  | { kind: 'draft-open' | 'window-open' | 'window-close'; key: string; count: number }
  | { kind: 'contracts-ending'; key: string; untilSeason: number; clones: { cloneId: number; name: CloneNameView | null; academy: boolean }[] }
  | { kind: 'injury'; key: string; case: 'match' | 'training' | 'long'; cloneId: number; name: CloneNameView | null; clubId: number; matchdays: number }
  | { kind: 'stars'; key: string; case: 'up' | 'down'; cloneId: number; name: CloneNameView | null; clubId: number | null; age: number
      changes: { category: VisibleCategory; from: number; to: number }[] }
  | { kind: 'youth-pick'; key: string; cloneId: number; name: CloneNameView | null; clubId: number; round: number; pick: number }
  | { kind: 'retired'; key: string; case: 'honours' | 'plain'; cloneId: number; name: CloneNameView | null; clubId: number | null; age: number; returnsSeason: number
      clubs: number[]; seasons: number; starts: number; goals: number; trophies: number }
  | { kind: 'record'; key: string; case: string; cloneId: number | null; name: CloneNameView | null; clubId: number | null; value: number
      previousValue: number | null; previousSeason: number | null }
  | { kind: 'legend'; key: string; case: 'palmares' | 'origin'; cloneId: number; name: CloneNameView | null
      competition: string | null; count: number | null; nationality: string | null; birthYear: number | null; primeYear: number | null }
  | { kind: 'champion'; key: string; clubId: number; points: number }
  | { kind: 'scorers'; key: string; rows: TopScorerView[] }
  | { kind: 'season'; key: string; clubId: number | null; position: number | null }
  // §19.7: the World sections
  | { kind: 'other-division'; key: string; division: number; afterMatchday: number; rows: NewsDivisionRowView[] }
  | { kind: 'other-league'; key: string; league: number; matchday: number; leader: { clubId: number; played: number; points: number } | null; win: NewsResultView | null }
  | { kind: 'cup-match'; key: string; case: 'user' | 'upset' | 'tie'; cup: CupId; stage: string; homeId: number; awayId: number; homeGoals: number; awayGoals: number
      extraTime: boolean; penaltiesWinner: number | null }
  | { kind: 'move'; key: string; case: MoveKind; clubId: number; league: number; club: NewsClubNameView | null }
  // WM-239: the user's club signed with its shirt sponsor (new) or signed again (renewal) at the rollover
  | { kind: 'sponsor'; key: string; case: 'renewal' | 'new'; clubId: number; brand: number; feeK: number; until: number }
  // WM-241: the Accord's sale order for the user's club: issued (`matchdays` to sell), lifted, or ended by its sale
  | { kind: 'sale-order'; key: string; case: 'issued' | 'lifted' | 'sold'; clubId: number; matchdays: number; cloneId: number | null; name: CloneNameView | null; buyerId: number | null; feeK: number }
  | { kind: 'job-offer'; key: string; offerId: number; clubId: number; division: number | null; club: NewsClubNameView | null }
  | { kind: 'user-sacked'; key: string; clubId: number | null; club: NewsClubNameView | null; matchday?: number | null; reasons?: SackReason[] }
  // WM-286: a sacking of a club's manager and the user's board's worry
  | { kind: 'manager-sacked'; key: string; clubId: number; club: NewsClubNameView | null; coachId: number; coach: CloneNameView | null; matchday: number | null; reasons: SackReason[] }
  | { kind: 'board-worried'; key: string; clubId: number; club: NewsClubNameView | null }
  // WM-233: the user's manager retired at the rollover: his name, the club he left, his age, his seasons there and their trophies
  | { kind: 'manager-retired'; key: string; case: 'honours' | 'plain'; name: CloneNameView; clubId: number; club: NewsClubNameView | null; age: number; seasons: number; trophies: number }
/** a row of the other-division item: its place, the line it stands on and whether it is the user's former club. */
export interface NewsDivisionRowView { position: number; clubId: number; played: number; points: number; mark: 'promotion' | 'exit' | 'relegation' | null; former: boolean }
/** a club's names carried by the item, for a club that may have left the world since. */
export interface NewsClubNameView { name: string; shortName: string; realName: string | null }
/** §12.9: an issue as the app reads it: its masthead facts, the lead and the sections in their fixed order. */
export interface NewsIssueView {
  issue: 'draft' | 'window' | 'matchday' | 'review'; season: number; tag: string; number: number; window: 'summer' | 'winter' | null; day: number | null; matchday: number | null
  lead: NewsItemView | null; sections: { id: string; items: NewsItemView[] }[]
}
/** the archive: this season's issues newest first, then the review issue of each earlier season, newest first. */
export interface NewspaperArchiveView { kind: 'newspaper-archive'; season: number; issues: NewsIssueView[] }
/** one archived issue, read-only. */
export interface NewspaperIssueView { kind: 'newspaper-issue'; issue: NewsIssueView }
export interface TopScorerView { cloneId: number; name: CloneNameView | null; clubId: number | null; goals: number }
/** the club the user's club is level on points with, and the criterion that separates the two (G368). */
export interface SeasonTieView { clubId: number; by: 'head-to-head' | 'goal-difference' | 'goals-scored' | 'lots' }
export interface SeasonSummaryView {
  kind: 'season-summary'; season: number; division: number; table: StandingRowView[]; championId: number; userClubId: number | null
  userPosition: number | null; userTie: SeasonTieView | null; topScorers: TopScorerView[]; cups: { cup: CupId; winnerId: number }[]
  clubs: SeasonClubView[]   // each club of the division in table order, its merit and popularity shares (WM-100) and popularity at the season's start and after its WM-104 steps 
}
/** a club's season end: the merit share and, the popularity share of the season in k, and its popularity in stars (P7) at the season's start and after the season's WM-104 steps, its matches' and the trophies'. */
export interface SeasonClubView { clubId: number; meritK: number; popularityShareK: number; popularityFrom: Stars; popularityTo: Stars }
export interface RetirementsView {
  kind: 'retirements'; season: number | null
  rows: { cloneId: number; name: CloneNameView | null; dnaId: number; clubId: number | null; age: number; returnsSeason: number; clubs: number[]; seasons: number; goals: number }[]
}
export interface YouthDraftView { kind: 'youth-draft'; round: number; pick: number; onTheClock: number | null; prospects: CloneRowView[] }
export interface HistoryView {
  kind: 'history'
  seasons: {
    season: number; userClubId: number | null; userPosition: number | null; championId: number; topScorers: TopScorerView[]; cups: { cup: CupId; winnerId: number }[]
    champions: { division: number; clubId: number }[]   // each division's champion; none in a season recorded by an older version, whose championId stays
  }[]
}
/** an all-time scorer of a competition: his club now (null when he has none or has retired) and whether he is in history.retired. */
export type HonourScorerView = ScorerRowView & { retired: boolean }
/** a division's or a cup's roll of honour: every finished season's winner and top scorers newest first, the clubs' titles and the all-time scorers. */
export interface HonoursView {
  kind: 'honours'; competition: number
  seasons: { season: number; winnerId: number; best: TopScorerView[]; table: boolean }[]
  titles: { clubId: number; titles: number }[]
  scorers: HonourScorerView[]
}
/** one past season's final table of a division. */
export interface HonoursTableView {
  kind: 'honours-table'; season: number; division: number
  rows: { clubId: number; position: number; points: number; goalDifference: number; goalsFor: number }[]
}
/** One pick of the round on the clock: its place in the round from 0, the club and the clone it took. */
export interface DraftPickView { pick: number; clubId: number; cloneId: number; name: CloneNameView }
export interface DraftView {
  kind: 'draft'; round: number; rounds: number; role: Role; onTheClock: number | null
  pick: number; turns: number; picks: DraftPickView[]   // the turn on the clock and the round's turns, from 0; the round's picks so far 
  pickedRows: CloneRowView[]   // the rows of `picks`' clones, in pick order, so the screen lists them until the ticker plays their pick
  candidates: CloneRowView[]; quota: Record<Role, { have: number; need: number }>; squad: CloneRowView[]   // current stars only (DEC-64)
}
/** every round's picks so far, in pick order, round 0 first; a screen resumed mid-draft reads it once. */
export interface DraftPicksView { kind: 'draft-picks'; rounds: DraftPickView[][] }
export interface CupResultView { homeGoals: number; awayGoals: number; extraTime: boolean; penaltiesWinner: number | null; scorers: GoalView[] }
export interface CupView {
  kind: 'cup'; cup: CupId
  rounds: { date: number; ties: { homeId: number; awayId: number; neutral: boolean; result: CupResultView | null }[] }[]
  groups: { clubIds: number[]; table: StandingRowView[]; fixtures: FixtureRowView[] }[]
  scorers: ScorerRowView[]   // the cup's goals, knockout and group matches together, own goals excluded
}
/** the Almanac's legends who played or who coached; a person who did both is in both lists. */
export type LegendWho = 'players' | 'coaches'
/** DEC-25, DEC-29: a legend of the pack as the Almanac shows it, its real name, no rating, stars or stature (P3). `look` the silhouette key, the DNA id. */
export interface LegendView { dnaId: number; knownAs: string; firstName: string; lastName: string; fullName: string | null; nationality: string; birthYear: number; look: number }
/** A clone of a legend's DNA in this career, living or retired, with its career totals (WM-148); `clubId` its club now, or its last. */
export interface LegendCloneView { cloneId: number; name: CloneNameView; living: boolean; clubId: number | null; seasons: number; starts: number; goals: number; trophies: number }
/** the player part of a legend's page: his prose, real club, palmarès and the clones of its DNA by generation. */
export interface LegendPlayerView {
  primeYear: number; role: Role; mainPosition: string; playingStyle: string | null; career: string | null
  palmares: { competition: string; count: number }[]; noHonours: boolean; clubName: string | null; clones: LegendCloneView[]
}
/** a spell of a coach's real career, with the pack club's name or his team name, or his nation's code. */
export interface LegendSpellView { team: string | null; nation: string | null; from: number | null; to: number | null; caretaker: boolean }
/** a coach clone of the DNA in this career: at work or without a club, or a retired record's index. */
export interface LegendCoachCloneView { name: CloneNameView; user: boolean; clubId: number | null; record: number | null; seasons: number; clubs: number; trophies: number }
/**
 * the coach part of a legend's page: his real spells and honours, his style's sixth level (mentality, 1–5, from his
 * bank; 3 with a five-level style or none) and the coach clones of its DNA by generation.
 */
export interface LegendCoachView {
  spells: LegendSpellView[]; honours: { competition: string; seasons: string[] }[]
  mentality: number   // WM-234, WM-300: his style's sixth level, 1–5; 3 with a five-level style or none
  clones: LegendCoachCloneView[]
}
/** a legend's page: his identity, and a part for each profile his person holds. */
export interface LegendPageView { kind: 'legend-page'; legend: LegendView; player: LegendPlayerView | null; coach: LegendCoachView | null }
/** the Almanac of the legends searched by a folded fragment of the name, the first ALMANAC_ROWS matches by knownAs, and how many match. */
export interface LegendListView {
  kind: 'legend-list'; who: LegendWho; text: string; total: number
  rows: { dnaId: number; knownAs: string; role: Role | null; nationality: string; birthYear: number }[]
}
/**
 * §4.5: one legend's career from the bank's almanac, null when the block is missing or invalid. The rows carry the
 * numbers and the clubs only: the Almanac's provenance (`source`, `review`) never reaches a view.
 */
export interface LegendCareerView {
  kind: 'legend-career'; dnaId: number
  career: {
    seasons: { season: string; clubName: string | null; apps: number | null; goals: number | null; conceded: number | null }[]
    national: { team: string; from: number | null; to: number | null; apps: number | null; goals: number | null }[]
    awards: { name: string; season: string; team: string | null }[]
  } | null
}
/** the Almanac of the world, the career's retired clones searched by a folded fragment of the name, the last retired first. */
export interface WorldAlmanacView {
  kind: 'world-almanac'; text: string; total: number
  rows: { cloneId: number; name: CloneNameView; retiredSeason: number; seasons: number; starts: number; goals: number; trophies: number }[]
}
/** WM-148: a retired clone's record, its clubs, seasons, trophies, totals, best season and top-scorer seasons derived from it. */
export interface RetiredCloneView {
  kind: 'retired-clone'; cloneId: number; dnaId: number; name: CloneNameView; birthSeason: number; retiredSeason: number
  clubs: { clubId: number | null; seasons: number }[]
  seasons: CardSeasonView[]                                    // each with its average
  trophies: { season: number; competition: number }[]
  totals: CareerStatsView                                      // the career's average
  best: { season: number; starts: number; goals: number } | null
  topScorerSeasons: number[]
}
/**
 * WM-238: the career's retired coaches, searched by name; `record` is the record's place in history.retiredCoaches.
 * `working` lists the managers at work whose name, code or person matches, the user's first, then most trophies, most seasons, by name.
 */
export interface CoachAlmanacView {
  kind: 'coach-almanac'; text: string; total: number
  working: { clubId: number; name: CloneNameView; user: boolean; seasons: number; clubs: number; trophies: number }[]
  rows: { record: number; name: CloneNameView; user: boolean; retiredSeason: number; seasons: number; clubs: number; trophies: number }[]
}
/** G366: a coach's finished season with its final league place, division and trophies; the season in play has no place, division or trophy. */
export interface CoachSeasonView {
  season: number; clubId: number | null; place: number | null; division: number | null; trophies: number[]
}
/** WM-238: a retired coach's record, his clubs with the seasons at each, his seasons and trophies. */
export interface RetiredCoachView {
  kind: 'retired-coach'; record: number; dnaId: number; name: CloneNameView; user: boolean; birthSeason: number; retiredSeason: number
  clubs: { clubId: number | null; seasons: number }[]
  seasons: CoachSeasonView[]
  trophies: { season: number; competition: number }[]
}
/**
 * WM-238: a manager at work's record, by his club: his clubs with the seasons at each, his season rows with the one in play
 * last at his club, his trophies, his birth season and whether he is the user's.
 */
export interface ManagerRecordView {
  kind: 'manager-record'; clubId: number; name: CloneNameView; user: boolean; birthSeason: number
  clubs: { clubId: number | null; seasons: number }[]
  seasons: CoachSeasonView[]
  trophies: { season: number; competition: number }[]
}
/**
 * G418: the user's seasons by the managers he had: the manager at work first, then the user's retired managers newest first;
 * `seasons` his finished seasons newest first, `trophies` the count of his trophy rows, `best` the best finish by division
 * tier (0 the top league) then place, null when no season has both a place and a division.
 */
export interface UserSeasonsView {
  kind: 'user-seasons'
  managers: {
    name: CloneNameView; retiredSeason: number | null; trophies: number
    best: { place: number; division: number } | null; seasons: CoachSeasonView[]
  }[]
}
export type QueryRejectionCode =
  | 'unknown-query' | 'no-club' | 'wrong-phase' | 'unknown-clone' | 'unknown-club' | 'unknown-division' | 'unknown-matchday' | 'unknown-cup'
  | 'invalid-slot' | 'invalid-sort' | 'invalid-filter' | 'invalid-lineup' | 'unknown-issue' | 'no-open-match' | 'unknown-legend' | 'unknown-coach' | 'no-manager' | 'unknown-referee'
  | 'unknown-day'   // a friendly-result day that is not one of WM-214's friendly days
  | 'no-record'   // a match whose record the session does not hold
  | 'not-played'   // a match-result of a fixture or cup tie that has not been played, or whose arguments name none
export interface QueryRejectedView { kind: 'query-rejected'; code: QueryRejectionCode }

/** An engine event as it may leave the engine: ids and match facts, the phase flattened, a transfer's clone named (§8.5). */
export type EventView =
  | Exclude<EngineEvent, { type: 'phase-changed' } | { type: 'transfer-news' } | { type: 'negotiation-updated' }>
  | { type: 'phase-changed'; phase: PhaseView }
  | { type: 'transfer-news'; item: TransferItemView; reveal: 0 | RevealLevel }   // G367: reveal when a later-joining deal's clone arrives
  // DEC-37: reveal, the level of the clone's legend on the completion of a purchase or free-agent signing of the user's, 0 on
  // every other update and below stature 6
  // talk, the user's talks a `closed` update ended, also when the step that closed them deleted the market; null on every other
  // update and on talks his club is no party to
  | (Extract<EngineEvent, { type: 'negotiation-updated' }> & { reveal: 0 | RevealLevel; talk: NegotiationView | null })

// ── Allow-list (runtime-design §10.2) ────────────────────────────────────────────────────────────────────────────────

/**
 * A field: `int`, `num`, `str`, `bool`, `stars` (a half-step from 0.5 to 7.0), `@shape` a nested object, `|union` one of a
 * union's shapes by its discriminator; `[]` before it an array of it, `?` after it null allowed, `?` before it the key may be absent.
 */
type Field = string
const SHAPES = {
  // nested objects
  'clone-name': { firstName: 'str', dnaCode: 'str', generation: 'int', dnaName: 'str?', dnaPrimeYear: 'int?' },
  category: { category: 'str', stars: 'stars' },
  'season-stats': { starts: 'int', goals: 'int', averageRating: 'num?', won: 'int', drawn: 'int', lost: 'int', clubs: '[]@season-stats-club' },
  'season-stats-club': { clubId: 'int', starts: 'int', goals: 'int', averageRating: 'num?', won: 'int', drawn: 'int', lost: 'int' },
  'career-stats': { starts: 'int', goals: 'int', averageRating: 'num?' },
  'card-season': { season: 'int', clubId: 'int?', starts: 'int', goals: 'int', averageRating: 'num?', clubs: '[]@card-season-club' },
  'card-season-club': { clubId: 'int', starts: 'int', goals: 'int', averageRating: 'num?' },
  'card-move': { season: 'int', window: 'str', day: 'int', fromClubId: 'int?', toClubId: 'int?', feeK: 'int', loan: '?str?' },
  'sub-attribute': { key: 'str', stars: 'stars' },
  'slot-level': { slot: 'str', level: 'int', learned: 'int?' },
  'clone-at': { slot: 'str', band: 'int' },   // the filter's position and the band he plays it at
  manager: { coachId: 'int', name: '@clone-name', age: 'int' },
  'user-manager': { coachId: 'int', name: '@clone-name', age: 'int', retired: 'bool', formations: '[]str', retireChance: 'num?', reputation: 'stars' },   // WM-284
  'user-board': { season: 'int', league: 'int', place: 'int', cup: 'str?', confidenceOutOf100: 'int', terms: '@board-terms', worried: 'bool', review: '@board-review?' },   // WM-280, WM-281, WM-286
  'board-terms': { results: 'int', place: 'int', fans: 'int', money: 'int' },
  'board-review': { season: 'int', reached: 'int', delta: 'int', cup: 'str?', budget: 'bool', wages: 'bool', trophies: '[]|cup-id' },   // WM-283
  'user-sacking': { season: 'int', matchday: 'int?', clubId: 'int', confidenceOutOf100: 'int', place: 'int', reasons: '[]|sack-reason' },   // WM-282, WM-283
  'club-row': {
    clubId: 'int', name: 'str', shortName: 'str', realName: 'str?', league: 'int', division: 'int', heritage: 'int', popularity: 'int',
    primaryColour: 'str', secondaryColour: 'str',
  },
  'coach-row': {
    coachId: 'int', knownAs: 'str', fullName: 'str', nationality: 'str', birthYear: 'int', dnaCode: 'str', formations: '[]str',
    careerYear: 'int?', legend: '@coach-legend',
  },
  'coach-legend': { developing: 'stars', motivating: 'stars', discipline: 'stars', reading: 'stars', style: '@coach-style' },
  'formation-slots': { formation: 'str', slots: '[]str' },
  'coach-style': { tempo: 'int', width: 'int', pressing: 'int', lineHeight: 'int', passingStyle: 'int', mentality: 'int' },
  'draw-league': { league: 'int', area: 'int', name: 'str?', divisions: '[]@draw-division' },
  'draw-division': { division: 'int', clubs: '[]@draw-club' },
  'draw-club': { clubId: 'int', name: 'str', shortName: 'str', realName: 'str?', heritage: 'int', popularity: 'stars', seats: 'int', budgetK: 'int', primaryColour: 'str', secondaryColour: 'str', crestPartition: 'str', crestCharge: 'str', kitShirt: 'str?', kitSecond: 'str?' },
  phase: { name: 'str', day: 'int?', matchday: 'int?' },
  'next-fixture': { matchday: 'int', opponentId: 'int', home: 'bool', referee: '@clone-name?' },   // referee
  'next-cup': { cup: '|cup-id', stage: 'str', date: 'int', opponentId: 'int?', home: 'bool?', neutral: 'bool' },
  gate: { fixture: 'int', clubId: 'int', attendance: 'int', capacity: 'int' },   // the cup day's gate of the user's home league match
  'result-cup': { cup: '|cup-id', stage: 'str', matches: '[]@result-cup-match' },
  'result-cup-match': {
    homeId: 'int', awayId: 'int', neutral: 'bool', knockout: 'bool', homeGoals: 'int', awayGoals: 'int', extraTime: 'bool', penaltiesWinner: 'int?', scorers: '[]@goal',
  },
  offer: { offerId: 'int', clubId: 'int', division: 'int', budgetK: 'int', squadStars: 'stars', bench: 'bool' },   // bench (WM-285)
  'decision:draft-pick': { kind: 'str', round: 'int', role: 'str', pick: 'int' },
  'decision:lineup-invalid': { kind: 'str', problems: '[]|lineup-problem', left: '[]@lineup-left' },
  'decision:squad-illegal': { kind: 'str', problems: '[]|squad-problem' },
  'decision:youth-pick': { kind: 'str', round: 'int', pick: 'int' },
  'decision:job-offer': { kind: 'str', offerId: 'int' },
  'decision:negotiation-reply': { kind: 'str', negotiationId: 'int' },
  'decision:purchases-over-budget': { kind: 'str', negotiationIds: '[]int' },   // WM-311
  'decision:wait-request': { kind: 'str', negotiationId: 'int' },   // WM-311
  'decision:choose-coach': { kind: 'str' },
  'decision:squad-short': { kind: 'str', role: 'str', short: 'int' },
  'decision:sale-order': { kind: 'str', matchdaysLeft: 'int', cloneIds: '[]int' },   // WM-241 
  'lineup-problem:count': { code: 'str', count: 'int' },
  'lineup-problem:formation': { code: 'str', formation: 'str' },
  'lineup-problem:slot': { code: 'str', cloneId: 'int', slotIndex: 'int' },
  'lineup-problem:captain': { code: 'str', cloneId: 'int' },
  'lineup-problem:bench': { code: 'str', reason: 'str', cloneId: 'int', benchIndex: 'int' },
  'squad-problem:size': { code: 'str', count: 'int' },
  'squad-problem:role': { code: 'str', role: 'str', count: 'int' },
  // WM-286: why a manager was sacked
  'sack-reason:term': { kind: 'str', points: 'int' },
  'sack-reason:league-objective': { kind: 'str', objective: 'int', reached: 'int' },
  'sack-reason:relegated': { kind: 'str' },
  'sack-reason:cup-objective': { kind: 'str', objective: 'str' },
  'sack-reason:budget': { kind: 'str' },
  'sack-reason:wages': { kind: 'str' },
  tactics: { tempo: 'int', width: 'int', pressing: 'int', lineHeight: 'int', passingStyle: 'int', mentality: 'int' },
  'lineup-starter': { slotIndex: 'int', slot: 'str', cloneId: 'int', name: '@clone-name', shirt: 'int?', level: 'int', learned: 'int?', condition: 'int', injuredFor: 'int' },
  'lineup-left': { cloneId: 'int', name: '@clone-name' },
  'slot-candidate': { row: '@clone-row', level: 'int', learned: 'int?' },
  'probable-starter': { slotIndex: 'int', slot: 'str', cloneId: 'int', name: '@clone-name', shirt: 'int?' },
  'probable-bench': { benchIndex: 'int', pos: 'str', cloneId: 'int', name: '@clone-name', shirt: 'int?' },
  'bench-row': { benchIndex: 'int', row: '@clone-row' },
  'taker-clone': { cloneId: 'int', name: '@clone-name' },
  'taker-list': { kind: 'str', clones: '[]@taker-clone' },
  'standing-row': { position: 'int', clubId: 'int', played: 'int', won: 'int', drawn: 'int', lost: 'int', goalsFor: 'int', goalsAgainst: 'int', points: 'int' },
  'fixture-row': { index: 'int', matchday: 'int', homeId: 'int', awayId: 'int', homeGoals: 'int?', awayGoals: 'int?' },
  'scorer-row': { cloneId: 'int', name: '@clone-name?', clubId: 'int?', goals: 'int' },
  goal: { cloneId: 'int?', name: '@clone-name?', side: 'str', minute: 'int', plus: 'int', penalty: 'bool', ownBy: 'int?', ownName: '@clone-name?' },   // minute, plus, penalty; ownBy, ownName
  'rating-row': { cloneId: 'int', name: '@clone-name?', side: 'str', slot: 'str', rating: 'num' },
  'result-fixture': {
    competition: 'int', fixture: 'int', report: 'bool',
    homeId: 'int', awayId: 'int', homeGoals: 'int', awayGoals: 'int', scorers: '[]@goal', ratings: '[]@rating-row', injuries: '[]@result-injury',
    cards: '[]@result-card', changes: '[]@result-change',
    referee: '@clone-name?',
  },
  'result-injury': { cloneId: 'int', name: '@clone-name?', side: 'str', matchdays: 'int', minute: 'int', plus: 'int' },
  'result-card': { cloneId: 'int', name: '@clone-name?', side: 'str', kind: 'str', minute: 'int', plus: 'int' },
  'result-change': { side: 'str', outId: 'int', outName: '@clone-name?', inId: 'int', inName: '@clone-name?', minute: 'int', plus: 'int' },
  'lineup-fill': { season: 'int', matchday: 'int', outId: 'int', inId: 'int', reason: 'str', outName: '@clone-name?', inName: '@clone-name?' },   // WM-24
  'friendly-result': { kind: 'str', season: 'int', day: 'int', own: '@result-fixture?', results: '[]@friendly-score' },
  'friendly-score': { homeId: 'int', awayId: 'int', homeGoals: 'int', awayGoals: 'int', index: 'int', watch: 'bool', report: 'bool' },   // its place in the season's list, watchable now
  'transfer-item': {
    season: 'int', window: 'str', day: 'int', kind: 'str', cloneId: 'int', fromClubId: 'int?', toClubId: 'int?', feeK: 'int', wageK: 'int', years: 'int',
    name: '@clone-name?', fromName: 'str?', toName: 'str?', bidders: 'int?', joins: '@pending-window?', end: 'str?', refusal: 'str?',
    share: '?int', paidK: '?int', waits: '@negotiation-waits?', nextSeason: 'bool',
  },
  // a transfer item with the clone's role
  'own-deal': {
    season: 'int', window: 'str', day: 'int', kind: 'str', cloneId: 'int', fromClubId: 'int?', toClubId: 'int?', feeK: 'int', wageK: 'int', years: 'int',
    name: '@clone-name?', fromName: 'str?', toName: 'str?', bidders: 'int?', joins: '@pending-window?', end: 'str?', refusal: 'str?',
    share: '?int', paidK: '?int', waits: '@negotiation-waits?', nextSeason: 'bool', role: 'str',   // nextSeason, as on a transfer item
  },
  negotiation: {
    negotiationId: 'int', kind: 'str', cloneId: 'int', name: '@clone-name?', buyerId: 'int', sellerId: 'int?', side: 'str', stage: 'str', turn: 'str',
    status: 'str', end: 'str?', refusal: 'str?', openedDay: 'int', fee: '@fee-stage?', terms: '@terms-stage?', facts: '@negotiation-facts?',
    otherBids: 'int', deadlineAnswersLeft: 'int?', otherAgreed: 'bool', talking: 'int', joins: '@pending-window?', nextSeason: 'bool', loaned: 'bool', lentTo: 'int?', waits: '@negotiation-waits?', loan: '@loan-stage?',
  },
  'loan-stage': { round: 'int', offer: 'int', counter: 'int?', agreed: 'int?' },
  'negotiation-waits': { role: 'str', window: 'str?', season: 'int', place: 'bool', money: 'str?' },
  'negotiation-facts': {
    row: '@clone-row', demandWageK: 'int', demandYears: 'int', own: '@negotiation-own?', budgetK: 'int', wageBillK: 'int', wageRoomAfterK: 'int', committedK: 'int', squadFull: 'bool', acceptRefused: 'str?',
  },
  'negotiation-own': { slot: 'str?', cover: '@negotiation-cover?' },
  'negotiation-cover': { cloneId: 'int', name: '@clone-name' },
  'fee-stage': { round: 'int', offerK: 'int', counterK: 'int?', agreedK: 'int?', rivalK: 'int?' },
  'terms-stage': { round: 'int', demandWageK: 'int', demandYears: 'int', offerWageK: 'int?', offerYears: 'int?', askWageK: 'int' },
  ledger: {
    startK: 'int', mediaEqualK: 'int', mediaPopularityK: 'int', mediaMeritK: 'int', ticketsK: 'int', cupsK: 'int', sponsorK: 'int', commercialK: 'int', runningK: 'int', wagesK: 'int',
    feesInK: 'int', feesOutK: 'int', releaseK: 'int',
  },
  'contract-row': { row: '@clone-row', lastSeason: 'bool', demandWageK: 'int?', demandYears: 'int?', renewalWageK: 'int?' },
  'role-quota': { P: '@quota', D: '@quota', M: '@quota', F: '@quota' },
  quota: { have: 'int', need: 'int' },
  'cup-id:league': { kind: 'str', league: 'int' },
  'cup-id:continental': { kind: 'str', cup: 'int' },
  'cup-winner': { cup: '|cup-id', winnerId: 'int' },
  'top-scorer': { cloneId: 'int', name: '@clone-name?', clubId: 'int?', goals: 'int' },
  'honour-season': { season: 'int', winnerId: 'int', best: '[]@top-scorer', table: 'bool' },
  'honour-title': { clubId: 'int', titles: 'int' },
  'honour-scorer': { cloneId: 'int', name: '@clone-name?', clubId: 'int?', goals: 'int', retired: 'bool' },
  'honour-table-row': { clubId: 'int', position: 'int', points: 'int', goalDifference: 'int', goalsFor: 'int' },
  'history-season': {
    season: 'int', userClubId: 'int?', userPosition: 'int?', championId: 'int', topScorers: '[]@top-scorer', cups: '[]@cup-winner', champions: '[]@division-champion',
  },
  'division-champion': { division: 'int', clubId: 'int' },
  'season-club': { clubId: 'int', meritK: 'int', popularityShareK: 'int', popularityFrom: 'stars', popularityTo: 'stars' },
  'season-tie': { clubId: 'int', by: 'str' },
  retirement: { cloneId: 'int', name: '@clone-name?', dnaId: 'int', clubId: 'int?', age: 'int', returnsSeason: 'int', clubs: '[]int', seasons: 'int', goals: 'int' },
  'cup-round': { date: 'int', ties: '[]@cup-tie' },
  'cup-tie': { homeId: 'int', awayId: 'int', neutral: 'bool', result: '@cup-result?' },
  'cup-result': { homeGoals: 'int', awayGoals: 'int', extraTime: 'bool', penaltiesWinner: 'int?', scorers: '[]@goal' },
  'cup-group': { clubIds: '[]int', table: '[]@standing-row', fixtures: '[]@fixture-row' },
  // the Almanacs
  legend: { dnaId: 'int', knownAs: 'str', firstName: 'str', lastName: 'str', fullName: 'str?', nationality: 'str', birthYear: 'int', look: 'int' },
  'legend-player': {
    primeYear: 'int', role: 'str', mainPosition: 'str', playingStyle: 'str?', career: 'str?', palmares: '[]@palmares-row', noHonours: 'bool', clubName: 'str?',
    clones: '[]@legend-clone',
  },
  'palmares-row': { competition: 'str', count: 'int' },
  'legend-row': { dnaId: 'int', knownAs: 'str', role: 'str?', nationality: 'str', birthYear: 'int' },
  'legend-clone': { cloneId: 'int', name: '@clone-name', living: 'bool', clubId: 'int?', seasons: 'int', starts: 'int', goals: 'int', trophies: 'int' },
  'legend-spell': { team: 'str?', nation: 'str?', from: 'int?', to: 'int?', caretaker: 'bool' },
  'legend-coach-honour': { competition: 'str', seasons: '[]str' },
  'legend-coach-clone': { name: '@clone-name', user: 'bool', clubId: 'int?', record: 'int?', seasons: 'int', clubs: 'int', trophies: 'int' },
  'legend-coach': { spells: '[]@legend-spell', honours: '[]@legend-coach-honour', mentality: 'int', clones: '[]@legend-coach-clone' },
  'almanac-career': { seasons: '[]@almanac-season', national: '[]@almanac-national', awards: '[]@almanac-award' },
  'almanac-season': { season: 'str', clubName: 'str?', apps: 'int?', goals: 'int?', conceded: 'int?' },
  'almanac-national': { team: 'str', from: 'int?', to: 'int?', apps: 'int?', goals: 'int?' },
  'almanac-award': { name: 'str', season: 'str', team: 'str?' },
  'world-almanac-row': { cloneId: 'int', name: '@clone-name', retiredSeason: 'int', seasons: 'int', starts: 'int', goals: 'int', trophies: 'int' },
  'retired-club': { clubId: 'int?', seasons: 'int' },
  'coach-almanac-row': { record: 'int', name: '@clone-name', user: 'bool', retiredSeason: 'int', seasons: 'int', clubs: 'int', trophies: 'int' },
  'working-coach-row': { clubId: 'int', name: '@clone-name', user: 'bool', seasons: 'int', clubs: 'int', trophies: 'int' },
  'coach-season': { season: 'int', clubId: 'int?', place: 'int?', division: 'int?', trophies: '[]int' },
  'best-finish': { place: 'int', division: 'int' },
  'user-seasons-manager': { name: '@clone-name', retiredSeason: 'int?', trophies: 'int', best: '@best-finish?', seasons: '[]@coach-season' },
  'trophy-row': { season: 'int', competition: 'int' },
  'best-season': { season: 'int', starts: 'int', goals: 'int' },
  // views: the value of `kind` names the shape
  'club-list': { kind: 'str', clubs: '[]@club-row' },
  'coach-list': { kind: 'str', seed: 'str', coaches: '[]@coach-row', formationSlots: '[]@formation-slots', free: '[]int?' },   // free
  'manager-name': { kind: 'str', coachId: 'int', n: 'int', firstName: 'str', dnaCode: 'str', generation: 'int' },
  'world-draw': { kind: 'str', seed: 'str', redraws: '[]int', suggested: 'int', leagues: '[]@draw-league' },
  'world-sizes': { kind: 'str', chosen: '@world-size', suggested: '@world-size', areas: '[]@size-area', sizes: '[]@world-size-row' },
  'world-size': { areas: '[]int', secunda: 'bool' },
  'size-area': { area: 'int', clubs: 'int', name: 'str?' },
  'world-size-row': { leagues: 'int', secunda: 'bool', areas: '[]int', clubs: 'int', alone: 'bool', players: '@size-need', coaches: '@size-need', generatedClubs: 'int' },
  'size-need': { need: 'int', have: 'int', generated: 'int' },
  career: {
    kind: 'str', season: 'int', phase: '@phase', userClubId: 'int?', league: 'int', division: 'int', budgetK: 'int?', nextFixture: '@next-fixture?', nextCup: '@next-cup?', lastCup: 'int?',
    decisions: '[]|decision', offers: '[]@offer', version: 'int', squadProblems: '[]|squad-problem', followed: 'bool', friendlies: '[]@user-friendly',
    areas: '[]int', areaNames: '[]str', secunda: 'bool', almanac: '@almanac-record?',
    manager: '@user-manager?',
    board: '@user-board?', sacking: '@user-sacking?',   // WM-280…WM-286
    moments: '[]@moment', lineupPolicy: 'str',   // WM-313
  },
  moment: { kind: 'str', season: 'int', clubId: 'int', division: 'int', matchday: 'int', date: 'int?', cup: '|cup-id?' },   // date: the calendar day
  'almanac-record': { name: 'str', repo: 'str?', commit: 'str?', fingerprint: 'str', version: 'str?', description: 'str' },
  'user-friendly': { day: 'int', opponentId: 'int', home: 'bool', homeGoals: 'int?', awayGoals: 'int?', referee: '@clone-name?' },   // referee
  friendlies: { kind: 'str', season: 'int', clubId: 'int', rows: '[]@friendly-row' },
  'friendly-row': { day: 'int', homeId: 'int', awayId: 'int', homeGoals: 'int?', awayGoals: 'int?', index: 'int', watch: 'str?', report: 'bool' },   // its place, open or after-own
  squad: { kind: 'str', clubId: 'int', rows: '[]@clone-row', manager: '@manager?', departures: '[]@pending-move', arrivals: '[]@pending-arrival' },
  'pending-window': { window: 'str', season: 'int' },
  'pending-mark': { direction: 'str', window: 'str', season: 'int', clubId: 'int?', nextSeason: 'bool' },
  'pending-move': { cloneId: 'int', clubId: 'int?', window: 'str', season: 'int', feeK: 'int', wageK: 'int', years: 'int', nextSeason: 'bool' },
  'pending-arrival': { row: '@clone-row', clubId: 'int?', window: 'str', season: 'int', feeK: 'int', wageK: 'int', years: 'int', nextSeason: 'bool' },
  'clone-row': {
    kind: 'str', cloneId: 'int', name: '@clone-name', shirt: 'int?', role: 'str', age: 'int', mainPosition: 'str', categories: '[]@category',
    injuredFor: 'int', academy: 'bool', clubId: 'int?', marketValueK: 'int', wageK: 'int?', contractEnd: 'int?', listed: 'bool', askingK: 'int?', condition: 'int',
    suspendedFor: 'int', loanListed: '?bool', notForSale: '?bool', loanOwnerId: '?int?', at: '?@clone-at',   // absent with no position in the filter
  },
  'clone-card': {
    kind: 'str', row: '@clone-row', subAttributes: '[]@sub-attribute', proficiency: '[]@slot-level', season: '@season-stats', career: '@career-stats',
    popularity: 'stars', seasons: '[]@card-season', transfers: '[]@card-move', dnaId: 'int', look: 'int', nationality: 'str?', renewal: '@renewal-prompt?', release: '@release?', signing: '@signing?',
    listing: '@listing?', pending: '@pending-mark?', talks: '@talks-mark?', preContract: '@signing?', preContractBlock: '@pre-contract-block?', loan: '?@card-loan?', loanListing: '?@listing?', loanOffer: '?@loan-offer?', renewalBlock: '@renewal-block?',
  },
  'card-loan': { ownerId: 'int', borrowerId: 'int', share: 'int', untilSeason: 'int', endCostK: 'int?', endRefusal: 'str?' },
  'loan-offer': { listed: 'bool', refusal: 'str?' },
  'talks-mark': { others: 'int', agreed: 'bool', bar: 'str?', nextSeason: 'bool' },
  'renewal-block': { reason: 'str', opens: '|renewal-opens', leaves: 'bool' },
  'pre-contract-block': { reason: 'str', opens: '|renewal-opens?' },
  'renewal-opens:day': { kind: 'str', day: 'int', days: 'int' },
  'renewal-opens:matchday': { kind: 'str' },
  'renewal-opens:after-window': { kind: 'str' },
  'market-talks': { cloneId: 'int', others: 'int', agreed: 'bool', bar: 'str?', nextSeason: 'bool' },
  signing: { demandWageK: 'int', demandYears: 'int' },
  release: { costK: 'int', blocked: 'str?' },
  listing: { allowed: 'bool', reason: 'str?', nextSeason: 'bool' },
  lineup: {
    familiarity: '[]int',
    kind: 'str', formation: 'str?', auto: 'bool', starters: '[]@lineup-starter', captains: '[]int', problems: '[]|lineup-problem', left: '[]@lineup-left', tactics: '@tactics',
    slots: '[]str', formations: '[]str', known: '[]str', draft: 'bool', bench: '[]@bench-row', takers: '[]@taker-list', delegation: '@delegation', fills: '[]@lineup-fill',   // WM-24
  },
  delegation: { lineup: 'bool', captains: 'bool', tactics: 'bool', policy: 'str' },
  'slot-candidates': { kind: 'str', formation: 'str', slotIndex: 'int', slot: 'str', candidates: '[]@slot-candidate' },
  'probable-lineup': { kind: 'str', clubId: 'int', formation: 'str?', starters: '[]@probable-starter', bench: '[]@probable-bench' },
  'club-kits': { kind: 'str', clubId: 'int', home: '@match-kit?', away: '@match-kit?' },
  standings: { kind: 'str', season: 'int', division: 'int', rows: '[]@standing-row' },
  fixtures: { kind: 'str', season: 'int', division: 'int', matchday: 'int?', fixtures: '[]@fixture-row' },
  scorers: { kind: 'str', season: 'int', division: 'int', rows: '[]@scorer-row' },
  'matchday-result': { kind: 'str', matchday: 'int', division: 'int', fixtures: '[]@result-fixture', gate: '@gate?' },
  'cup-day-result': { kind: 'str', date: 'int', cups: '[]@result-cup', own: '@result-fixture?' },
  'match-result': { kind: 'str', fixture: '@result-fixture', division: 'int?', cup: '|cup-id?', matchday: 'int', stage: 'str?', neutral: 'bool', extraTime: 'bool', penaltiesWinner: 'int?' },
  market: {
    kind: 'str', rows: '[]@clone-row', window: '@market-window?', next: '@market-next?', counters: '@market-counters?', joins: '@pending-window?',
    talks: '[]@market-talks',
  },
  'market-window': { window: 'str', day: 'int', lastDay: 'int', deadline: 'bool' },
  'market-next': { window: 'str', season: 'int' },
  'market-counters': { budgetK: 'int', wageBillK: 'int', squad: 'int', squadMax: 'int', open: 'int', openMax: 'int', committedK: 'int', pendingArrivals: 'int', nextSeason: 'int', loansOut: '?int' },
  negotiations: { kind: 'str', items: '[]@negotiation', ended: '[]@negotiation', completed: '[]@own-deal' },
  transfers: { kind: 'str', items: '[]@transfer-item' },
  loans: { kind: 'str', in: '[]@loan-row', out: '[]@loan-row' },
  'loan-row': { row: '@clone-row', ownerId: 'int', borrowerId: 'int', share: 'int', partK: 'int', untilSeason: 'int' },
  'loan-standing': { kind: 'str', cloneId: 'int', standing: 'str?', clubs: 'int' },
  finances: {
    kind: 'str', clubId: 'int', season: 'int', budgetK: 'int', ledger: '@ledger', wageBillK: 'int', popularity: 'stars', capacity: 'int', attendance: 'int',
    homeMatches: 'int', wageRoomK: 'int?', last: '@finances-last?', sponsor: '@sponsor?', committedK: 'int',
  },
  sponsor: { brand: 'int', feeK: 'int', until: 'int' },
  'finances-last': { season: 'int', budgetK: 'int', popularity: 'stars', ledger: '@ledger', attendance: 'int', homeMatches: 'int' },
  contracts: { kind: 'str', rows: '[]@contract-row' },
  'season-summary': {
    kind: 'str', season: 'int', division: 'int', table: '[]@standing-row', championId: 'int', userClubId: 'int?', userPosition: 'int?',
    userTie: '@season-tie?', topScorers: '[]@top-scorer', cups: '[]@cup-winner', clubs: '[]@season-club',
  },
  retirements: { kind: 'str', season: 'int?', rows: '[]@retirement' },
  'youth-draft': { kind: 'str', round: 'int', pick: 'int', onTheClock: 'int?', prospects: '[]@clone-row' },
  history: { kind: 'str', seasons: '[]@history-season' },
  honours: { kind: 'str', competition: 'int', seasons: '[]@honour-season', titles: '[]@honour-title', scorers: '[]@honour-scorer' },
  'honours-table': { kind: 'str', season: 'int', division: 'int', rows: '[]@honour-table-row' },
  draft: {
    kind: 'str', round: 'int', rounds: 'int', role: 'str', onTheClock: 'int?', pick: 'int', turns: 'int', picks: '[]@draft-pick-row',
    candidates: '[]@clone-row', quota: '@role-quota', squad: '[]@clone-row', pickedRows: '[]@clone-row',
  },
  'draft-picks': { kind: 'str', rounds: '[][]@draft-pick-row' },
  'legend-list': { kind: 'str', who: 'str', text: 'str', total: 'int', rows: '[]@legend-row' },
  'legend-page': { kind: 'str', legend: '@legend', player: '@legend-player?', coach: '@legend-coach?' },
  'legend-career': { kind: 'str', dnaId: 'int', career: '@almanac-career?' },
  'world-almanac': { kind: 'str', text: 'str', total: 'int', rows: '[]@world-almanac-row' },
  'retired-clone': {
    kind: 'str', cloneId: 'int', dnaId: 'int', name: '@clone-name', birthSeason: 'int', retiredSeason: 'int', clubs: '[]@retired-club', seasons: '[]@card-season',
    trophies: '[]@trophy-row', totals: '@career-stats', best: '@best-season?', topScorerSeasons: '[]int',
  },
  'coach-almanac': { kind: 'str', text: 'str', total: 'int', working: '[]@working-coach-row', rows: '[]@coach-almanac-row' },
  'retired-coach': {
    kind: 'str', record: 'int', dnaId: 'int', name: '@clone-name', user: 'bool', birthSeason: 'int', retiredSeason: 'int', clubs: '[]@retired-club',
    seasons: '[]@coach-season', trophies: '[]@trophy-row',
  },
  'manager-record': {
    kind: 'str', clubId: 'int', name: '@clone-name', user: 'bool', birthSeason: 'int', clubs: '[]@retired-club',
    seasons: '[]@coach-season', trophies: '[]@trophy-row',
  },
  'user-seasons': { kind: 'str', managers: '[]@user-seasons-manager' },
  'draft-pick-row': { pick: 'int', clubId: 'int', cloneId: 'int', name: '@clone-name' },
  // the managers and the referees on every page that shows a club or a match, and their cards
  managers: { kind: 'str', managers: '[]@club-manager' },
  'club-manager': { clubId: 'int', name: '@clone-name', age: 'int', user: 'bool' },
  'manager-card': {
    kind: 'str', clubId: 'int', user: 'bool', name: '@clone-name', age: 'int', retireChance: 'num?', reputation: 'stars', nationality: 'str?', formations: '[]str', values: '@coach-legend?',
    seasons: 'int', record: '@manager-card-record', trophies: '[]@trophy-row',
  },
  'manager-card-record': { played: 'int', won: 'int', drawn: 'int', lost: 'int' },
  'referee-card': { kind: 'str', code: 'str', name: '@clone-name', nationality: 'str?', matches: '[]@referee-match' },
  'referee-match': {
    competition: 'int', day: 'int?', matchday: 'int?', homeId: 'int', awayId: 'int', homeGoals: 'int', awayGoals: 'int', yellow: 'int', red: 'int', penalties: 'int',
  },
  cup: { kind: 'str', cup: '|cup-id', rounds: '[]@cup-round', groups: '[]@cup-group', scorers: '[]@scorer-row' },
  newspaper: {
    kind: 'str', season: 'int', league: 'int', division: 'int', played: 'int?', kickoff: '@news-kickoff?', result: '@match-report?', round: '[]@news-result',
    table: '[]@news-table-row', tableSeason: 'int?', deals: '[]@transfer-item', ownDeals: '[]@own-deal', injuries: '[]@news-missing', negotiations: '[]@negotiation',
    issue: '@news-issue?', contractsEnding: '[]@news-item:contracts-ending', deadlineDay: '@deadline-day?', friendlies: '@news-friendlies?', rumours: '[]@rumour', answers: '[]@answer',
    report: '@manager-report?',   // WM-259
    lineupFills: '[]@lineup-fill',   // WM-24
  },
  'manager-report': { season: 'int', matches: 'int', lines: '[]@manager-report-line' },
  'manager-report-line': {
    kind: 'str', cloneId: 'int', clubId: 'int?', outcome: 'str', offerK: 'int?', askK: 'int?', feeK: 'int?', wageK: 'int?', years: 'int?',
    share: 'int?', refusal: 'str?', joins: '@pending-window?', name: '@clone-name?', inWorld: 'bool',
  },
  answer: {
    negotiationId: 'int', kind: 'str', answer: 'str', end: 'str?', refusal: 'str?', cloneId: 'int', name: '@clone-name?', sellerId: 'int?', feeK: 'int',
    joins: '@pending-window?', waits: '@negotiation-waits?', share: 'int?', nextSeason: 'bool',
  },
  'deadline-day': { window: 'str', count: 'int', deals: '[]@transfer-item' },
  rumour: { cloneId: 'int', name: '@clone-name?', buyerId: 'int', sellerId: 'int' },
  'renewal-prompt': { cloneId: 'int', name: '@clone-name', role: 'str', demandWageK: 'int', demandYears: 'int' },
  'news-issue': {
    issue: 'str', season: 'int', tag: 'str', number: 'int', window: 'str?', day: 'int?', matchday: 'int?', lead: '|news-item?', sections: '[]@news-section',
  },
  'news-section': { id: 'str', items: '[]|news-item' },
  'news-star-change': { category: 'str', from: 'stars', to: 'stars' },
  'news-item:user-match': {
    kind: 'str', key: 'str', case: 'str', homeId: 'int', awayId: 'int', homeGoals: 'int', awayGoals: 'int', scorers: '[]@goal', ratings: '[]@rating-row',
  },
  'news-item:round': { kind: 'str', key: 'str', matchday: 'int', results: '[]@news-result' },
  'news-item:table': { kind: 'str', key: 'str', afterMatchday: 'int', rows: '[]@news-table-row' },
  'news-item:transfer': { kind: 'str', key: 'str', case: 'str', item: '@transfer-item' },
  'news-item:more': { kind: 'str', key: 'str', section: 'str', count: 'int' },
  'news-item:title': { kind: 'str', key: 'str', clubId: 'int', points: 'int', matchdaysLeft: 'int' },
  'news-item:count': { kind: 'str', key: 'str', count: 'int' },
  'news-item:contracts-ending': { kind: 'str', key: 'str', untilSeason: 'int', clones: '[]@news-clone' },
  'news-clone': { cloneId: 'int', name: '@clone-name?', academy: 'bool' },
  'news-item:injury': { kind: 'str', key: 'str', case: 'str', cloneId: 'int', name: '@clone-name?', clubId: 'int', matchdays: 'int' },
  'news-item:stars': { kind: 'str', key: 'str', case: 'str', cloneId: 'int', name: '@clone-name?', clubId: 'int?', age: 'int', changes: '[]@news-star-change' },
  'news-item:youth-pick': { kind: 'str', key: 'str', cloneId: 'int', name: '@clone-name?', clubId: 'int', round: 'int', pick: 'int' },
  'news-item:retired': {
    kind: 'str', key: 'str', case: 'str', cloneId: 'int', name: '@clone-name?', clubId: 'int?', age: 'int', returnsSeason: 'int', clubs: '[]int', seasons: 'int',
    starts: 'int', goals: 'int', trophies: 'int',
  },
  'news-item:record': {
    kind: 'str', key: 'str', case: 'str', cloneId: 'int?', name: '@clone-name?', clubId: 'int?', value: 'int', previousValue: 'int?', previousSeason: 'int?',
  },
  'news-item:legend': {
    kind: 'str', key: 'str', case: 'str', cloneId: 'int', name: '@clone-name?', competition: 'str?', count: 'int?', nationality: 'str?',
    birthYear: 'int?', primeYear: 'int?',
  },
  'news-item:champion': { kind: 'str', key: 'str', clubId: 'int', points: 'int' },
  'news-item:scorers': { kind: 'str', key: 'str', rows: '[]@top-scorer' },
  'news-item:season': { kind: 'str', key: 'str', clubId: 'int?', position: 'int?' },
  'news-item:other-division': { kind: 'str', key: 'str', division: 'int', afterMatchday: 'int', rows: '[]@news-division-row' },
  'news-division-row': { position: 'int', clubId: 'int', played: 'int', points: 'int', mark: 'str?', former: 'bool' },
  'news-item:other-league': { kind: 'str', key: 'str', league: 'int', matchday: 'int', leader: '@news-leader?', win: '@news-result?' },
  'news-leader': { clubId: 'int', played: 'int', points: 'int' },
  'news-item:cup-match': {
    kind: 'str', key: 'str', case: 'str', cup: '|cup-id', stage: 'str', homeId: 'int', awayId: 'int', homeGoals: 'int', awayGoals: 'int', extraTime: 'bool',
    penaltiesWinner: 'int?',
  },
  'news-item:sponsor': { kind: 'str', key: 'str', case: 'str', clubId: 'int', brand: 'int', feeK: 'int', until: 'int' },
  'news-item:sale-order': { kind: 'str', key: 'str', case: 'str', clubId: 'int', matchdays: 'int', cloneId: 'int?', name: '@clone-name?', buyerId: 'int?', feeK: 'int' },   // WM-241 
  'news-item:move': { kind: 'str', key: 'str', case: 'str', clubId: 'int', league: 'int', club: '@news-club-name?' },
  'news-item:job-offer': { kind: 'str', key: 'str', offerId: 'int', clubId: 'int', division: 'int?', club: '@news-club-name?' },
  'news-item:user-sacked': { kind: 'str', key: 'str', clubId: 'int?', club: '@news-club-name?', matchday: '?int?', reasons: '?[]|sack-reason' },
  'news-item:manager-sacked': {   // WM-286
    kind: 'str', key: 'str', clubId: 'int', club: '@news-club-name?', coachId: 'int', coach: '@clone-name?', matchday: 'int?', reasons: '[]|sack-reason',
  },
  'news-item:board-worried': { kind: 'str', key: 'str', clubId: 'int', club: '@news-club-name?' },   // WM-286
  'news-item:manager-retired': {
    kind: 'str', key: 'str', case: 'str', name: '@clone-name', clubId: 'int', club: '@news-club-name?', age: 'int', seasons: 'int', trophies: 'int',
  },
  'news-club-name': { name: 'str', shortName: 'str', realName: 'str?' },
  'newspaper-archive': { kind: 'str', season: 'int', issues: '[]@news-issue' },
  'newspaper-issue': { kind: 'str', issue: '@news-issue' },
  'news-kickoff': {
    matchday: 'int', home: 'bool', own: '@news-club', opponent: '@news-club', ownMissing: '[]@news-missing', opponentMissing: '[]@news-missing',
    cup: '@news-kickoff-cup?',
  },
  'news-kickoff-cup': { cup: '|cup-id', stage: 'str', date: 'int', neutral: 'bool', referee: '@clone-name?' },
  'news-club': { clubId: 'int', position: 'int', points: 'int', played: 'int', last: '[]str' },
  'news-missing': { cloneId: 'int', name: '@clone-name?', injuredFor: 'int', suspended: 'bool', suspendedFor: 'int' },
  'news-result': { homeId: 'int', awayId: 'int', homeGoals: 'int', awayGoals: 'int', scorers: '[]@goal' },
  'news-friendlies': { day: 'int', own: '@match-report?', results: '[]@news-result', count: 'int' },   // own, count
  'match-report': { homeId: 'int', awayId: 'int', homeGoals: 'int', awayGoals: 'int', scorers: '[]@goal', cards: '[]@result-card', changes: '[]@result-change', injuries: '[]@result-injury' },   // with the injuries
  'news-table-row': { position: 'int', clubId: 'int', played: 'int', points: 'int' },
  'query-rejected': { kind: 'str', code: 'str' },
  // the followed match (match-view.ts)
  'match-record': { kind: 'str', competition: 'int', fixture: 'int', result: '@result-fixture', record: '@match-state' },
  'match-state': {
    kind: 'str', competition: 'int', cup: 'bool', fixture: 'int', matchday: 'int', homeId: 'int', awayId: 'int', userSide: 'str', extra: 'bool', watch: 'bool',
    minute: 'int', plus: 'int', score: '[]int', ball: 'str', zone: 'int', controlId: 'int?', lastMinute: 'int', added: '[]int', midMinute: 'bool', referee: '@clone-name?',
    from: 'int', next: 'int', events: '[]@match-event', names: '[]@match-name', others: '[]@other-match', stop: '@match-stop?',
    sheet: '[]@match-side-sheet', statKeys: '[]str',
    kits: '[]@match-kits',
  },
  'match-event': {
    minute: 'int', plus: 'int', act: 'bool', place: 'int', kind: 'str', side: 'str', zone: 'int', cloneId: 'int?', otherId: 'int?', toSide: 'str?', toZone: 'int?',
    shooterId: 'int?', makerId: 'int?', keeperId: 'int?', takerId: 'int?', setPiece: 'str?', shot: 'str?', freeKick: 'str?', restart: 'str?', ownBy: 'int?',
    injury: 'str?', stop: 'str?', woodwork: 'bool', penalty: 'bool', minutes: 'int?', score: '[]int', ratings: '[]@match-rating',
    delivery: 'str?', cause: 'str?', rebound: 'bool', afterWoodwork: 'bool', stats: '[][]int', freeKickZone: 'int?', slide: 'bool', mistake: 'str?',   // WM-247
    counter: 'bool', oneOnOne: 'str?', rounded: 'str?', mentality: '[]int',
  },
  'match-side-sheet': { formation: 'str', slots: '[]str', formationSlots: '[]str', apps: '[]@match-app' },
  'match-app': { cloneId: 'int', slot: 'str', i: 'int', from: 'int', to: 'int', starter: 'bool', yellows: 'int', sentOff: 'bool', foot: 'str', look: '@match-look?', conditions: '[]int' },
  // each club's real kits and each legend's look, which the followed match draws
  'match-kits': { home: '@match-kit?', away: '@match-kit?' },
  'match-kit': { shirt: 'str', pattern: 'str', patternColour: 'str?', trim: 'str', shorts: 'str', socks: 'str', description: 'str' },
  'match-look': { hairStyle: 'str?', hairColour: 'str?', beardStyle: 'str?', beardColour: 'str?', skinTone: 'str?' },
  'match-rating': { cloneId: 'int', rating: 'num' },
  'match-name': { cloneId: 'int', name: '@clone-name?' },
  'other-match': { homeId: 'int', awayId: 'int', goals: '[]@other-goal' },
  'other-goal': { minute: 'int', plus: 'int', side: 'str' },
  'match-stop': {
    minute: 'int', plus: 'int', cause: 'str', cloneId: 'int?', waits: 'bool', substitutionsLeft: 'int', tactics: '@tactics', clones: '[]@stop-clone',
    formation: 'str', slots: '[]str',
    called: '[]@stop-call',
    made: '[]@stop-made',
    inGoal: 'int?',   // WM-256 
  },
  'stop-call': { outId: 'int', inId: 'int' },   // a change called at the user's stop and not yet made
  'stop-made': { outId: 'int', inId: 'int?' },   // a change made at once at this stop, which the user can take back
  'stop-clone': {
    cloneId: 'int', name: '@clone-name?', slot: 'str', place: 'str', rating: 'num?', condition: 'int', lastRatings: '[]num', lastMean: 'num?', trend: 'str?',
    slotIndex: 'int?', shirt: 'int?', proficiency: '[]@slot-level',
  },
  // event payloads: the value of `type` names the shape, after `event:`
  'event:phase-changed': { type: 'str', phase: '@phase' },
  'event:decision-required': { type: 'str', decision: '|decision' },
  'event:season-ended': { type: 'str', season: 'int', championId: 'int' },
  'event:draft-picked': { type: 'str', cloneId: 'int', clubId: 'int', round: 'int', pick: 'int', reveal: 'int?' },   // reveal: DEC-37
  'event:squad-redrawn': { type: 'str', clubId: 'int', cloneIds: '[]int' },
  'event:matchday-played': { type: 'str', season: 'int', matchday: 'int', division: 'int', fixtures: '[]int' },
  'event:injury': { type: 'str', cloneId: 'int', clubId: 'int', matchdays: 'int', cause: 'str' },
  'event:match-opened': { type: 'str', competition: 'int', fixture: 'int' },
  'event:match-stopped': { type: 'str', competition: 'int', fixture: 'int', minute: 'int', plus: 'int', cause: 'str', cloneId: 'int?' },
  'event:match-ended': { type: 'str', competition: 'int', fixture: 'int' },
  'event:friendly-played': { type: 'str', season: 'int', day: 'int', opponentId: 'int', home: 'bool' },
  'event:cup-result': { type: 'str', cup: '|cup-id', date: 'int' },
  'event:moment': { type: 'str', moment: '@moment' },
  'event:stars-changed': { type: 'str', cloneId: 'int', clubId: 'int?', category: 'str', from: 'stars', to: 'stars' },
  'event:clone-retired': { type: 'str', cloneId: 'int', dnaId: 'int', returnsSeason: 'int' },
  'event:youth-drafted': { type: 'str', cloneId: 'int', clubId: 'int', round: 'int', pick: 'int' },
  'event:promoted': { type: 'str', clubId: 'int', league: 'int' },
  'event:relegated': { type: 'str', clubId: 'int', league: 'int' },
  'event:club-left': { type: 'str', clubId: 'int', league: 'int' },
  'event:club-entered': { type: 'str', clubId: 'int', league: 'int' },
  'event:user-sacked': { type: 'str', clubId: '?int', matchday: '?int?', reasons: '?[]|sack-reason' },
  'event:manager-sacked': { type: 'str', clubId: 'int', coachId: 'int?', matchday: 'int?', reasons: '[]|sack-reason' },   // WM-286
  'event:board-worried': { type: 'str', clubId: 'int' },   // WM-286
  'event:job-offer': { type: 'str', offerId: 'int' },
  'event:entry-drafted': { type: 'str', cloneId: 'int', clubId: 'int', round: 'int', pick: 'int' },
  'event:coach-retired': { type: 'str', coachId: 'int', dnaId: 'int', clubId: 'int?', returnsSeason: 'int' },
  'event:coach-freed': { type: 'str', coachId: 'int', clubId: 'int' },
  'event:coach-appointed': { type: 'str', coachId: 'int', clubId: 'int' },
  'event:user-manager-retired': { type: 'str', coachId: 'int', dnaId: 'int', returnsSeason: 'int' },
  'event:user-manager-chosen': { type: 'str', coachId: 'int', dnaId: 'int' },
  'event:transfer-news': { type: 'str', item: '@transfer-item', reveal: 'int' },   // reveal: G367
  'event:negotiation-updated': { type: 'str', negotiationId: 'int', status: 'str', reveal: 'int', talk: '@negotiation?' },   // reveal: DEC-37
  'event:issue-published': { type: 'str', season: 'int', number: 'int' },
  'event:merit-paid': { type: 'str', clubId: 'int', amountK: 'int' },
  'event:sponsor-signed': { type: 'str', clubId: 'int', brand: 'int', feeK: 'int', until: 'int', renewal: 'bool' },   // WM-239 
  'event:sponsor-bonus': { type: 'str', clubId: 'int', amountK: 'int', trophies: 'int' },   // WM-239 
  'event:sale-order': { type: 'str', clubId: 'int', stage: 'str', matchdays: 'int', cloneId: 'int?', buyerId: 'int?', feeK: 'int' },   // WM-241 
  'event:attendance': { type: 'str', fixture: 'int', clubId: 'int', attendance: 'int', capacity: 'int' },
} as const satisfies Record<string, Record<string, Field>>

/** The unions nested in views: the discriminating key and the shape of each of its values. */
const UNIONS: Record<string, { key: string; cases: Record<string, string> }> = {
  decision: {
    key: 'kind',
    cases: Object.fromEntries(['draft-pick', 'lineup-invalid', 'squad-illegal', 'youth-pick', 'job-offer', 'negotiation-reply', 'purchases-over-budget', 'wait-request', 'choose-coach', 'squad-short', 'sale-order'].map((k) => [k, `decision:${k}`])),
  },
  'lineup-problem': {
    key: 'code',
    cases: {
      size: 'lineup-problem:count', formation: 'lineup-problem:formation', captain: 'lineup-problem:captain',
      'bench-size': 'lineup-problem:count', bench: 'lineup-problem:bench',   // WM-180 
      ...Object.fromEntries(['not-in-club', 'duplicate', 'injured', 'suspended', 'academy'].map((k) => [k, 'lineup-problem:slot'])),
    },
  },
  'squad-problem': { key: 'code', cases: { 'squad-size': 'squad-problem:size', 'role-minimum': 'squad-problem:role' } },
  'sack-reason': {
    key: 'kind',
    cases: {
      results: 'sack-reason:term', place: 'sack-reason:term', fans: 'sack-reason:term', money: 'sack-reason:term',
      'league-objective': 'sack-reason:league-objective', relegated: 'sack-reason:relegated', 'cup-objective': 'sack-reason:cup-objective',
      budget: 'sack-reason:budget', wages: 'sack-reason:wages',
    },
  },
  'cup-id': { key: 'kind', cases: { league: 'cup-id:league', continental: 'cup-id:continental' } },
  'renewal-opens': { key: 'kind', cases: { day: 'renewal-opens:day', matchday: 'renewal-opens:matchday', 'after-window': 'renewal-opens:after-window' } },
  'news-item': {
    key: 'kind',
    cases: {
      ...Object.fromEntries(['user-match', 'round', 'table', 'transfer', 'more', 'title', 'injury', 'stars', 'youth-pick', 'retired', 'record', 'legend', 'champion', 'scorers', 'season',
        'other-division', 'other-league', 'cup-match', 'move', 'job-offer', 'user-sacked', 'manager-sacked', 'board-worried', 'manager-retired', 'contracts-ending', 'sponsor', 'sale-order']
        .map((k) => [k, `news-item:${k}`])),
      'draft-open': 'news-item:count', 'window-open': 'news-item:count', 'window-close': 'news-item:count',
    },
  },
}

export type ViewKind = keyof typeof SHAPES
/** The exact key set of every view, nested object and event payload (`event:<type>`). */
export const VIEW_KEYS = Object.fromEntries(Object.entries(SHAPES).map(([k, s]) => [k, Object.keys(s)])) as unknown as Record<ViewKind, readonly string[]>
/** The views whose `kind` names their shape at the top of a query result. */
const TOP_VIEWS = new Set([
  'club-list', 'coach-list', 'manager-name', 'world-draw', 'world-sizes', 'career', 'squad', 'clone-row', 'clone-card', 'lineup', 'slot-candidates', 'probable-lineup', 'club-kits', 'friendlies', 'standings', 'fixtures', 'scorers', 'matchday-result', 'cup-day-result', 'match-result', 'friendly-result', 'market',
  'negotiations', 'transfers', 'loans', 'loan-standing', 'finances', 'contracts', 'season-summary', 'retirements', 'youth-draft', 'history', 'user-seasons', 'honours', 'honours-table', 'draft', 'draft-picks', 'cup', 'newspaper', 'newspaper-archive',
  'newspaper-issue', 'match-state', 'match-record', 'query-rejected', 'legend-list', 'legend-page', 'legend-career', 'world-almanac', 'retired-clone',
  'coach-almanac', 'retired-coach', 'manager-record', 'managers', 'manager-card', 'referee-card',
])

const INTANGIBLES: readonly string[] = ATTRS.filter((a) => CATEGORY_OF[a] === 'intangibles')
/**
 * Keys no view may carry (§10.2): stature, the Intangibles, the clone's hidden numbers, the ability aggregates, the AI's limits;
 * and the hidden values of WM-9 that §10.2's list leaves out (WM-158's form, WM-188…WM-190).
 */
export const FORBIDDEN_KEYS: readonly string[] = [
  'statureScore', ...INTANGIBLES, 'potential', 'current', 'fidelity', 'realisation', 'devShift', 'declineMult', 'growthYears', 'declineDelay',
  'experience', 'load', 'matchFactor', 'centre', 'truePeak', 'draftScore', 'slotValue', 'strength', 'offence', 'resistance', 'phases',
  'fundamentalValue', 'reservationK', 'reservationWageK', 'limitK', 'hidden', 'primeShift', 'longevityShift', 'e30', 'form', 'reveal',
]
/**
 * The shapes that may carry a key of FORBIDDEN_KEYS or a rating: the reveal's level on the pick's event (DEC-37) and on a deal's
 * completion, ratings in a
 * match and a season. No view carries stature (DEC-88).
 */
const ALLOWED_HERE: Record<string, readonly string[]> = {
  reveal: ['event:draft-picked', 'event:transfer-news', 'event:negotiation-updated'], rating: ['rating-row', 'match-rating', 'stop-clone'], averageRating: ['season-stats', 'season-stats-club', 'card-season', 'card-season-club', 'career-stats'],   // a past season's and the career's average too; rating-row: a match's ratings, and the user-match item's
}
for (const [shape, fields] of Object.entries(SHAPES)) {
  for (const key of Object.keys(fields)) {
    if ((FORBIDDEN_KEYS.includes(key) || key in ALLOWED_HERE) && !(ALLOWED_HERE[key] ?? []).includes(shape)) throw new Error(`views: ${shape} declares ${key}`)
  }
}

const isStars = (x: unknown): boolean => typeof x === 'number' && x >= 0.5 && x <= 7 && Number.isInteger(x * 2)
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

function checkField(field: Field, value: unknown, at: string): void {
  if (field.endsWith('?')) {
    if (value !== null) checkField(field.slice(0, -1), value, at)
    return
  }
  if (field.startsWith('[]')) {
    if (!Array.isArray(value)) throw new Error(`${at}: not an array`)
    value.forEach((v, i) => checkField(field.slice(2), v, `${at}[${i}]`))
    return
  }
  if (field.startsWith('@')) return checkShape(field.slice(1), value, at)
  if (field.startsWith('|')) {
    const u = UNIONS[field.slice(1)]
    const tag = isObject(value) ? value[u.key] : undefined
    const shape = typeof tag === 'string' ? u.cases[tag] : undefined
    if (!shape) throw new Error(`${at}: unknown ${field.slice(1)} ${String(tag)}`)
    return checkShape(shape, value, at)
  }
  const ok = field === 'int' ? Number.isInteger(value) : field === 'num' ? Number.isFinite(value) : field === 'str' ? typeof value === 'string'
    : field === 'bool' ? typeof value === 'boolean' : field === 'stars' ? isStars(value) : false
  if (!ok) throw new Error(`${at}: ${JSON.stringify(value)} is not ${field === 'stars' ? 'a half-step star from 0.5 to 7.0' : `a ${field}`}`)
}

function checkShape(shape: string, value: unknown, at: string): void {
  const fields = (SHAPES as Record<string, Record<string, Field>>)[shape]
  if (!isObject(value)) throw new Error(`${at}: ${shape} is not an object`)
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.includes(key) && !(ALLOWED_HERE[key] ?? []).includes(shape)) throw new Error(`${at}.${key}: forbidden key`)
    if (!(key in fields)) throw new Error(`${at}.${key}: not a key of ${shape}`)
  }
  for (const [key, field] of Object.entries(fields)) {
    if (!(key in value)) {
      if (field.startsWith('?')) continue
      throw new Error(`${at}.${key}: missing from ${shape}`)
    }
    checkField(field.startsWith('?') ? field.slice(1) : field, value[key], `${at}.${key}`)
  }
  if (shape === 'clone-at' && ![1, 2, 3, 4].includes(value.band as number)) throw new Error(`${at}.band: ${JSON.stringify(value.band)} is not 1, 2, 3 or 4`)
  if ((shape === 'user-board' || shape === 'user-sacking') && ((value.confidenceOutOf100 as number) < 0 || (value.confidenceOutOf100 as number) > 100)) throw new Error(`${at}.confidenceOutOf100: ${JSON.stringify(value.confidenceOutOf100)} is not a whole number from 0 to 100`)
  if (shape === 'event:draft-picked' && ![1, 2, 3, null].includes(value.reveal as number | null)) throw new Error(`${at}.reveal: ${JSON.stringify(value.reveal)} is not 1, 2, 3 or null`)
  if ((shape === 'event:transfer-news' || shape === 'event:negotiation-updated') && ![0, 1, 2, 3].includes(value.reveal as number)) throw new Error(`${at}.reveal: ${JSON.stringify(value.reveal)} is not 0, 1, 2 or 3`)
}

/**
 * Throws unless `value` is a view (its `kind` names a view) or an event payload (its `type` names an event) whose keys at
 * every depth are exactly those of its shape, with no forbidden key and every star a half-step from 0.5 to 7.0 (§10.2).
 */
export function assertViewShape(value: unknown): void {
  if (!isObject(value)) throw new Error('view: not an object')
  if ('kind' in value && typeof value.kind === 'string' && TOP_VIEWS.has(value.kind)) return checkShape(value.kind, value, value.kind)
  if ('type' in value && typeof value.type === 'string' && `event:${value.type}` in SHAPES) return checkShape(`event:${value.type}`, value, value.type)
  throw new Error(`view: unknown kind ${JSON.stringify(value.kind ?? value.type)}`)
}

// ── Projections ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a query reads, with the AI's market day (the transfer-list flags) built on first use. */
export interface ViewContext {
  session: Session
  world: World
  pack: PackIndex
  market(): MarketDay
}
/** WM-281: a board's confidence 0–255 as the number out of 100 the game shows. */
export const confidenceOutOf100 = (confidence: number): number => Math.round(confidence * 100 / 255)
export function viewContext(session: Session): ViewContext {
  let day: MarketDay | null = null
  return { session, world: session.world, pack: session.pack, market: () => (day ??= marketDay(session.world, session.derived, session.harness?.userAi ?? false, managersOf(session.world, session.pack))) }
}

const personByCode = new WeakMap<PackIndex, Map<string, DnaId>>()
/** WM-145, DEC-12, DEC-53: the clone's name beside its DNA's `knownAs` and `primeYear`, null for a DNA the pack lacks. */
export function nameView(pack: PackIndex, name: CloneName, dnaId: DnaId | null): CloneNameView {
  if (dnaId === null) {
    let codes = personByCode.get(pack)
    if (!codes) personByCode.set(pack, (codes = new Map(pack.pack.people.map((p) => [p.dnaCode, p.id as DnaId]))))
    dnaId = codes.get(name.dnaCode) ?? null
  }
  const person = dnaId === null ? undefined : pack.personById.get(dnaId)
  return {
    firstName: name.firstName, dnaCode: name.dnaCode, generation: name.generation,
    dnaName: person?.knownAs ?? null, dnaPrimeYear: (person && pack.dnaById.get(dnaId!)?.primeYear) ?? null,
  }
}
/** a manager's or coach's name view; his legend name carries no prime year, which is his playing profile's. */
export function coachNameView(pack: PackIndex, name: CloneName, dnaId: DnaId | null): CloneNameView {
  return { ...nameView(pack, name, dnaId), dnaPrimeYear: null }
}
/** A living or retired clone's name view; null for a clone that left no record (WM-148). */
export function nameById(ctx: ViewContext, cloneId: CloneId): CloneNameView | null {
  const c = ctx.world.clones[cloneId] ?? ctx.world.history.retired[cloneId]
  return c ? nameView(ctx.pack, c.name, c.dnaId) : null
}
/** the clones a lineup's `not-in-club` problems name (starter or bench), once each, in the problems' order, named by nameById. */
export function lineupLeft(ctx: ViewContext, problems: readonly LineupProblem[]): LineupLeftView[] {
  const out: LineupLeftView[] = [], seen = new Set<CloneId>()
  for (const p of problems) {
    if (!(p.code === 'not-in-club' || (p.code === 'bench' && p.reason === 'not-in-club')) || seen.has(p.cloneId)) continue
    seen.add(p.cloneId)
    const name = nameById(ctx, p.cloneId)
    if (name) out.push({ cloneId: p.cloneId, name })
  }
  return out
}
/** Lists sort by the clone's name: first name, then code, then generation (§10.1). */
export function byName(a: CloneName, b: CloneName): number {
  if (a.firstName !== b.firstName) return a.firstName < b.firstName ? -1 : 1
  if (a.dnaCode !== b.dnaCode) return a.dnaCode < b.dnaCode ? -1 : 1
  return a.generation - b.generation
}

const currentOf = (ctx: ViewContext, c: Clone): Uint8Array =>
  ctx.session.derived.clones.get(c.id)?.current ?? currentAttributes(c, ctx.session.derived.point)

/** CloneRowView: the current stars per visible category, never a projected range (DEC-64, DEC-88). */
export function rowView(ctx: ViewContext, c: Clone): CloneRowView {
  const { world } = ctx, day = ctx.market()
  const current = currentOf(ctx, c)
  return {
    kind: 'clone-row', cloneId: c.id, name: nameView(ctx.pack, c.name, c.dnaId), shirt: c.shirt, role: c.role, age: ageOf(c, world.season),
    mainPosition: c.mainPosition,
    categories: VISIBLE_CATEGORIES.map((category) => ({
      category, stars: categoryStars(current, category),
    })),
    injuredFor: c.injuredFor, academy: c.contract?.academy ?? false, clubId: c.clubId, marketValueK: c.marketValueK,
    wageK: c.contract?.wageK ?? null, contractEnd: c.contract?.untilSeason ?? null,
    listed: c.clubId !== null && day.listed(c), askingK: c.clubId === null ? null : askingPrice(world, ctx.session.derived, c, day),
    condition: Math.round(c.condition), suspendedFor: suspendedFor(ctx, c),
    loanListed: shownForLoan(world, day, c), notForSale: day.marked(c), loanOwnerId: c.loan?.ownerId ?? null,
  }
}

/**
 * WM-179: the matches a clone still owes in the competition of his club's next match: the followed match's while one of his
 * club is open, else the league's, where every lineup the user sets is judged (career.ts clubDecisions), or the cup's for a club
 * that plays on the cup day (WM-262). A clone suspended only in a cup owes none before a league match, and one suspended only in
 * the league none before a cup match.
 */
function suspendedFor(ctx: ViewContext, c: Clone): number {
  if (c.clubId === null) return 0
  const open = ctx.session.match?.f.m.ctx
  const competition = open && (open.fixture.homeId === c.clubId || open.fixture.awayId === c.clubId) ? open.competition
    : cupDayMatch(ctx.world, c.clubId)?.k ?? LEAGUE
  return c.cards[cardKey(competition)]?.bans ?? 0
}

const VISIBLE_ATTRS = ATTRS.map((a, k) => [a, k] as const).filter(([a]) => CATEGORY_OF[a] !== 'intangibles')

/** a finished season as the card shows it, its average from the row's tenths; see CardSeasonView. */
export function cardSeason(r: SeasonRow): CardSeasonView {
  return {
    season: r.season, clubId: r.clubId, starts: r.starts, goals: r.goals, averageRating: r.ratingTenths === undefined ? null : r.ratingTenths / 10,
    clubs: (r.clubs ?? []).map((c) => ({
      clubId: c.clubId, starts: c.starts, goals: c.goals, averageRating: c.ratingTenths === undefined ? null : c.ratingTenths / 10,
    })),
  }
}
/**
 * a career's average over the rows of the seasons before `before` and `current`, the stats of the season in play (none for a
 * retired clone): each season's average as the card shows it, weighted by its starts, to one decimal; null with no start, and
 * null when a row with starts is in a save from an older version.
 */
export function careerAverage(rows: readonly SeasonRow[], current: SeasonStats | null, before = Infinity): number | null {
  let tenths = 0, starts = 0
  for (const r of rows) {
    if (r.season >= before || r.starts === 0) continue
    if (r.ratingTenths === undefined) return null
    tenths += r.ratingTenths * r.starts; starts += r.starts
  }
  if (current?.starts) { tenths += averageTenths(current.ratingHalves, current.starts) * current.starts; starts += current.starts }
  return starts ? Math.round(tenths / starts) / 10 : null
}
/** WM-276: a card move keeps `loan` on a loan's or a return's move alone; any other move carries none. */
const cardMove = (m: CloneMove): CardMoveView => {
  const base = { season: m.season, window: m.window, day: m.day, fromClubId: m.fromClubId, toClubId: m.toClubId, feeK: m.feeK }
  return m.loan === null ? base : { ...base, loan: m.loan }
}

/** WM-98, WM-253: when a closed talk `n` opens again: a window day, the next matchday, or after the window. */
function retryOpens(world: World, n: Negotiation): RenewalBlockView['opens'] {
  const p = windowPhase(world)
  if (!p) return { kind: 'matchday' }
  if (n.endedDay === undefined || n.endedDay + WM98.retryDays > lastDay(p)) return { kind: 'after-window' }
  const day = n.endedDay + WM98.retryDays
  return { kind: 'day', day, days: Math.max(1, day - p.day) }
}

/** WM-98: why the user's clone's renewal is barred now, and when it opens again; null for any other clone or one not barred. */
function renewalBlockOf(world: World, c: Clone): RenewalBlockView | null {
  const user = world.userClubId
  if (user === null || ownerOf(c) !== user) return null
  const n = renewalEnding(world, user, c.id)
  if (!n) return null
  const reason: RenewalBlockView['reason'] = n.end === 'refused' && n.refusal === 'place' ? 'place'
    : n.end === 'refused' || n.end === 'terms' ? 'refused'
    : n.end === 'walked-away' ? 'walked-away' : 'terms'
  const leaves = c.contract !== null && c.contract.untilSeason === world.season && c.contract.renewalWageK === undefined
  return { reason, opens: retryOpens(world, n), leaves }
}

/**
 * WM-253, WM-98: why another club's clone's pre-contract is barred now, and when it opens again; null when none is barred, the
 * clone is not one the user could sign on a pre-contract, or the user has an open talk with him.
 */
function preContractBlockOf(world: World, c: Clone, preContract: CloneCardView['preContract']): PreContractBlockView | null {
  const user = world.userClubId
  if (user === null || c.clubId === null || preContract !== null) return null
  // another club's clone, or the user's loanee at his club; the user's own clone and his own clone lent out are not
  if (c.clubId === user && !c.loan) return null
  if (ownerOf(c) === user) return null
  if (ageOf(c, world.season) < WM39.eligibleAge || c.contract?.academy) return null
  if (!c.contract || c.contract.untilSeason !== world.season) return null
  if (!preContractPeriod(world)) return null
  if (pendingOf(world, c.id) !== undefined) return null
  const open = negotiations(world).filter((n) => n.status === 'open' && n.cloneId === c.id)
  if (open.some((n) => n.buyerId === user || n.sellerId === user)) return null
  if (open.some((n) => n.kind !== 'renewal' && n.kind !== 'free-agent' && n.buyerId !== user && n.waiting !== undefined)) return { reason: 'agreed', opens: null }
  const ended = preContractEnding(world, user, c.id)
  if (ended) return { reason: 'ended', opens: retryOpens(world, ended) }
  return null
}

/** CloneCardView (WM-9, WM-19): no stature on any card (DEC-88, superseding DEC-36). */
export function cardView(ctx: ViewContext, c: Clone, renewal: RenewalPromptView | null = null, release: ReleaseView | null = null,
  signing: CloneCardView['signing'] = null, preContract: CloneCardView['preContract'] = null): CloneCardView {
  const { world } = ctx
  const current = currentOf(ctx, c)
  const st = c.seasonStats
  const ownLoan = c.loan !== undefined && c.clubId !== null && c.clubId === world.userClubId
  const endCheck = ownLoan ? validateCommand(ctx.session, { type: 'end-loan', cloneId: c.id }) : null
  const moves = movesOf(world, c.id)
  const talks = talksMarks(ctx.world, [c]).get(c.id) ?? null
  const byClub = moves.some((m) => m.season === world.season) ? seasonByClub(world, new Set([c.id])).get(c.id) : undefined
  const clubs = byClub
    ? splitSeasonClubs(byClub, c.clubId).map(({ clubId, stats }) => ({
        clubId, starts: stats.starts, goals: stats.goals,
        averageRating: stats.starts ? averageTenths(stats.ratingHalves, stats.starts) / 10 : null,
        won: stats.won, drawn: stats.drawn, lost: stats.lost,
      }))
    : []
  return {
    kind: 'clone-card', row: rowView(ctx, c),
    subAttributes: VISIBLE_ATTRS.map(([key, k]) => ({ key, stars: toStars(current[k]) })),
    popularity: toStars(c.popularity),
    proficiency: SLOTS.map((slot) => ({ slot, level: proficiency(c, slot), learned: learnedLevel(c, slot) })),
    season: {
      starts: st.starts, goals: st.goals, averageRating: st.starts ? averageTenths(st.ratingHalves, st.starts) / 10 : null,
      won: st.won, drawn: st.drawn, lost: st.lost, clubs,
    },
    career: { starts: c.careerStats.starts, goals: c.careerStats.goals, averageRating: careerAverage(c.seasons, st, world.season) },
    seasons: c.seasons.map(cardSeason), transfers: moves.map(cardMove),
    dnaId: c.dnaId, look: cyrb128(`${world.seed}\u0000look\u0000${c.id}`)[0] >>> 0, nationality: ctx.pack.personById.get(c.dnaId)?.nationality ?? null,
    renewal, release, signing, listing: listingView(ctx, c), pending: pendingMark(ctx, c), talks, preContract,
    preContractBlock: preContractBlockOf(world, c, preContract),
    loan: c.loan ? {
      ownerId: c.loan.ownerId, borrowerId: c.clubId!, share: c.loan.share as LoanShare, untilSeason: world.season,
      endCostK: ownLoan ? endLoanCostK(world, c) : null,
      endRefusal: endCheck && 'code' in endCheck ? endCheck.code : null,
    } : null,
    loanListing: loanListingView(ctx, c), loanOffer: loanOfferView(ctx, c), renewalBlock: renewalBlockOf(world, c),
  }
}

/**
 * WM-92, WM-99: the talks marks of `clones`, each another club's clone or a free agent, with other clubs' talks or a bar,
 * or (WM-92, WM-245) a clone who joined his club this season, marked for next season; the bar in WM-99's order (a deal
 * agreed, a renewal, on loan).
 */
export function talksMarks(world: World, clones: readonly Clone[]): Map<CloneId, TalksMarkView> {
  const user = world.userClubId, out = new Map<CloneId, TalksMarkView>()
  const open = new Map<CloneId, Negotiation[]>()
  for (const n of world.market?.negotiations ?? []) {
    if (n.status !== 'open') continue
    const held = open.get(n.cloneId)
    if (held) held.push(n)
    else open.set(n.cloneId, [n])
  }
  for (const c of clones) {
    // WM-92, WM-270: the user's own loanee is included: his borrower may buy him from the user for next season
    if (user !== null && c.clubId === user && !c.loan) continue
    const talks = open.get(c.id) ?? []
    let others = 0, agreed = false, waiting = false, renewing = false
    for (const n of talks) {
      if (n.kind === 'renewal') renewing = true
      // WM-253, WM-97, WM-92: another club's pre-contract and free-agent talks count as rivals, not as a signing bar; one waiting bars move-agreed
      else if (n.buyerId !== user) {
        others++
        if (n.waiting) waiting = true
        else if (n.kind === 'purchase' && n.stage === 'terms') agreed = true
      }
    }
    // WM-270, WM-271: the user's own clone lent out is barred on-loan before the other bars; another club's clone on loan, his
    // loanee at the user's club included, reads the other bars; WM-92, WM-245: a clone who joined his club this season or is on
    // loan can be bought for next season when no bar applies
    const ownLent = user !== null && c.loan !== undefined && c.loan.ownerId === user
    const bar = ownLent ? 'on-loan' : waiting || pendingOf(world, c.id) ? 'move-agreed' : renewing ? 'renewing' : null
    const nextSeason = c.clubId !== null && (c.joinedSeason === world.season || c.loan !== undefined) && bar === null
    if (others > 0 || bar !== null || nextSeason) out.set(c.id, { others, agreed, bar, nextSeason })
  }
  return out
}

/** WM-245: the clone's pending transfer on his card, in when the user's club is the buyer, out otherwise. */
function pendingMark(ctx: ViewContext, c: Clone): PendingMarkView | null {
  const p = pendingOf(ctx.world, c.id)
  if (!p) return null
  const incoming = p.buyerId === ctx.world.userClubId
  return { direction: incoming ? 'in' : 'out', window: p.window, season: p.season, clubId: incoming ? p.sellerId : p.buyerId, nextSeason: p.nextSeason === true }
}

/** List for sale on the card of the user's clone; null for any other clone. */
function listingView(ctx: ViewContext, c: Clone): ListingView | null {
  const user = ctx.world.userClubId
  if (user === null || c.clubId !== user) return null
  const reason = listingRefusal(ctx.world, user, c)
  return { allowed: reason === null, reason: reason === 'not-your-clone' ? null : reason, nextSeason: c.joinedSeason === ctx.world.season }
}

/** WM-274: List for loan on the card of the user's clone; null for any other clone. */
function loanListingView(ctx: ViewContext, c: Clone): ListingView | null {
  const user = ctx.world.userClubId
  if (user === null || c.clubId !== user) return null
  const reason = loanListingRefusal(ctx.world, user, c)
  return { allowed: reason === null, reason: reason === 'not-your-clone' ? null : reason, nextSeason: c.joinedSeason === ctx.world.season }
}

/**
 * WM-274, WM-275, WM-271: another club's clone: whether he is on his club's loan list, and the refusal a loan ask
 * would get now, read from the command's check and never applied.
 */
function loanOfferView(ctx: ViewContext, c: Clone): { listed: boolean; refusal: string | null } | null {
  const { world } = ctx, user = world.userClubId
  if (user === null || c.clubId === null || c.clubId === user || c.loan?.ownerId === user) return null
  const check = checkNegotiationCommand(ctx.session, { type: 'open-negotiation', cloneId: c.id, loanShare: 0 })
  return { listed: shownForLoan(world, ctx.market(), c), refusal: 'code' in check ? check.code : null }
}

/** The club's real counterpart's name (DEC-55), from the pack's first original; null when the pack lacks it. */
const realNames = new WeakMap<RuntimePack, Map<number, string>>()
export function realNameOf(pack: PackIndex, clubId: ClubId): string | null {
  let names = realNames.get(pack.pack)
  if (!names) realNames.set(pack.pack, (names = new Map(pack.pack.clubs.map((c) => [c.id, c.name]))))
  const original = pack.clubById.get(clubId)?.originals[0]
  return original === undefined ? null : names.get(original) ?? null
}
export const clubNameOf = (pack: PackIndex, clubId: ClubId | null): string | null => (clubId === null ? null : pack.clubById.get(clubId)?.name ?? null)

export const phaseView = (p: Phase): PhaseView => {
  switch (p.kind) {
    case 'draft': return { name: 'draft', day: null, matchday: null }
    case 'summer-window':
    case 'winter-window': return { name: p.kind, day: p.day, matchday: null }
    case 'matchday': return { name: 'matchday', day: null, matchday: p.next }
    case 'cup-day': return { name: 'cup-day', day: null, matchday: matchdayOf(p) }
    case 'season-end': return { name: p.stage.name, day: null, matchday: null }
  }
}

/** A transfer-news item with its clone and clubs named (WM-113, §10.1). */
export function transferView(ctx: ViewContext, item: TransferNews): TransferItemView {
  const { name, bidders, joins, end, refusal, nextSeason, share, paidK, ...rest } = item
  return {
    ...rest, name: name ? nameView(ctx.pack, name, null) : nameById(ctx, item.cloneId),
    fromName: clubNameOf(ctx.pack, item.fromClubId), toName: clubNameOf(ctx.pack, item.toClubId),
    bidders: item.kind === 'purchase' || item.kind === 'pre-agreement' ? bidders ?? 1 : null,
    joins: joins ? { window: joins.window, season: joins.season } : null,
    end: end ?? null,   // on a fell-through, how the sale ended
    refusal: refusal ?? null,   // and the clone's main reason when he refused
    // a sale that fell through for want of the user's replacement names the role and the window whose end closed it
    waits: end === 'no-replacement' && ctx.world.clones[item.cloneId]
      ? { role: ctx.world.clones[item.cloneId].role, window: item.window === 'summer' || item.window === 'winter' ? item.window : null, season: item.season, place: false, money: null }
      : null,
    nextSeason: nextSeason === true,   // a pre-agreement for a clone who joined his club this season
    ...(share !== undefined ? { share } : {}),   // WM-276: on a loan and a loan return
    ...(paidK !== undefined ? { paidK } : {}),   // on a loan-return that ended early
  }
}

/** A negotiation's public part (WM-9, §10): never its `hidden` side. */
export function negotiationView(ctx: ViewContext, n: Negotiation, user: ClubId): NegotiationView {
  const open = n.status === 'open', p = ctx.world.phase
  const deadline = open && ((p.kind === 'summer-window' && p.day === WM91.summer) || (p.kind === 'winter-window' && p.day === WM91.winter))
  const others = open ? (ctx.world.market?.negotiations ?? []).filter((x) => x !== n && x.status === 'open' && x.cloneId === n.cloneId
    && (x.kind === 'purchase' || x.kind === 'loan' || x.kind === 'pre-contract' || x.kind === 'free-agent')).length : 0   // loans, pre-contract and free-agent rivals too
  // WM-97, WM-253: the clubs in personal terms with the clone now, this negotiation included when it is one
  const talking = open ? (ctx.world.market?.negotiations ?? []).filter((x) => x.status === 'open' && x.cloneId === n.cloneId
    && (x.kind === 'purchase' || x.kind === 'pre-contract' || x.kind === 'free-agent') && x.stage === 'terms' && !x.waiting).length : 0
  const mine = n.deadlineAnswers?.[n.buyerId === user ? 'buyer' : 'other'] ?? 0
  // a completed purchase whose clone waits to move to its buyer ended in a pre-agreement; WM-245: so did a free-agent signing agreed on a matchday
  const pend = n.status === 'completed' && (n.kind === 'purchase' || n.kind === 'pre-contract' || n.kind === 'free-agent') ? pendingOf(ctx.world, n.cloneId) : undefined
  const preAgreed = pend && pend.buyerId === n.buyerId ? pend : undefined
  const c = ctx.world.clones[n.cloneId]
  // WM-92, WM-245: an open purchase of a clone who joined his club this season, or a completed one marked next season
  const nextSeason = n.kind === 'purchase' && (open ? c !== undefined && c.clubId !== null && c.joinedSeason === ctx.world.season : preAgreed?.nextSeason === true)
  // WM-92, WM-270: a purchase of a clone on loan at the buyer, open or completed with its pending transfer waiting
  const loaned = n.kind === 'purchase' && c !== undefined && c.loan !== undefined && c.clubId === n.buyerId && (open || preAgreed !== undefined)
  // WM-92, WM-270: a purchase or pre-contract of a clone on loan at a club other than the buyer, open or pre-agreed
  const lentTo = (n.kind === 'purchase' || n.kind === 'pre-contract') && c !== undefined && c.loan !== undefined && c.clubId !== null
    && c.clubId !== n.buyerId && (open || preAgreed !== undefined) ? c.clubId : null
  return {
    negotiationId: n.id, kind: n.kind, cloneId: n.cloneId, name: nameById(ctx, n.cloneId), buyerId: n.buyerId, sellerId: n.sellerId,
    side: n.buyerId === user ? 'buyer' : 'seller', stage: n.stage, turn: n.turn, status: n.status, end: n.end,
    refusal: n.end === 'refused' ? n.refusal ?? null : null, openedDay: n.openedDay,
    fee: n.fee ? { round: n.fee.round, offerK: n.fee.offerK, counterK: n.fee.counterK, agreedK: n.fee.agreedK, rivalK: n.fee.rivalK } : null,
    terms: n.terms ? {
      round: n.terms.round, demandWageK: n.terms.demandWageK, demandYears: n.terms.demandYears, offerWageK: n.terms.offerWageK,
      offerYears: n.terms.offerYears, askWageK: n.terms.askWageK,
    } : null,
    facts: n.status === 'open' ? negotiationFacts(ctx, n, user) : null,
    otherBids: others, deadlineAnswersLeft: deadline ? Math.max(0, WM91.deadlineAnswers - mine) : null,
    otherAgreed: open && (ctx.world.market?.negotiations ?? []).some((x) => x !== n && x.status === 'open' && x.cloneId === n.cloneId && x.kind === 'purchase' && x.stage === 'terms' && !x.waiting),
    talking,
    joins: preAgreed ? { window: preAgreed.window, season: preAgreed.season } : null,
    nextSeason, loaned, lentTo,
    waits: open && n.waiting ? { role: ctx.world.clones[n.cloneId].role, window: waitsUntil(p), season: ctx.world.season, place: n.waiting.money === undefined && n.waiting.place !== undefined, money: n.waiting.money ?? null } : null,
    loan: n.loan ? { round: n.loan.round, offer: n.loan.offer, counter: n.loan.counter, agreed: n.loan.agreed ?? null } : null,
  }
}
/** the window whose end closes a deal waiting now: the open one, the winter one up to matchday 19, else none (the season's last matchday). */
const waitsUntil = (p: World['phase']): 'summer' | 'winter' | null => {
  const md = matchdayOf(p)
  return p.kind === 'summer-window' ? 'summer' : p.kind === 'winter-window' || (md !== null && md <= WM91.winterAfterMatchday) ? 'winter' : null
}

/** NegotiationFactsView of open negotiation `n` of the user's club `user`. */
function negotiationFacts(ctx: ViewContext, n: Negotiation, user: ClubId): NegotiationFactsView {
  const { world } = ctx, d = ctx.session.derived, day = ctx.market()
  const c = world.clones[n.cloneId], dem = day.demand(c.id)
  let own: NegotiationFactsView['own'] = null
  // WM-92, WM-270: a loanee bought by his borrower has no own facts
  if (c.clubId === user && !c.loan) {
    const lineup = world.clubs[user].lineup ?? day.lineup(user)
    const i = lineup ? lineup.starters.indexOf(c.id) : -1
    if (i < 0) own = { slot: null, cover: null }
    else {
      const slot = WM18.formations[lineup!.formation][i], xi = new Set(lineup!.starters)
      let best: Clone | null = null, bestValue = -Infinity
      for (const x of day.squad(user)) {
        if (xi.has(x.id) || x.injuredFor > 0) continue
        const v = slotValue(d, x.id, slot)
        if (v > bestValue || (v === bestValue && best !== null && x.id < best.id)) { best = x; bestValue = v }
      }
      own = { slot, cover: best ? { cloneId: best.id, name: nameView(ctx.pack, best.name, best.dnaId) } : null }
    }
  }
  const seller = n.buyerId !== user
  const fee = n.kind === 'purchase' && n.fee ? (n.fee.agreedK ?? (seller ? n.fee.offerK : n.fee.counterK) ?? n.fee.offerK) : 0
  const budgetAfter = world.clubs[user].finance.budgetK + (seller ? fee : -fee)
  const wage = c.contract?.wageK ?? 0
  const part = wagePartK(c, user)
  const asked = n.stage === 'terms' && n.terms ? n.terms.askWageK : dem.wageK
  const bill = wageBillK(world, user)
  let billAfter: number
  if (n.kind === 'loan') {
    const share = seller ? (n.loan?.offer ?? n.loan?.counter) : (n.loan?.counter ?? n.loan?.offer)
    const sharePart = Math.round((wage * (share ?? 0)) / 100)
    billAfter = seller ? bill - sharePart : bill + sharePart
  } else if (n.kind === 'renewal') {
    billAfter = bill - wage + asked
  } else if (seller) {
    billAfter = bill - part
  } else {
    billAfter = bill - part + asked
  }
  return {
    row: rowView(ctx, c), demandWageK: dem.wageK, demandYears: dem.years, own,
    budgetK: world.clubs[user].finance.budgetK, wageBillK: bill, wageRoomAfterK: Math.round(wageRoomAtK(world, user, budgetAfter, billAfter)),
    committedK: committedK(world, user), squadFull: n.buyerId === user && n.kind !== 'renewal' && !placeFree(world, n), acceptRefused: acceptRefused(ctx, n, user),
  }
}
/** what the engine's command check says now to the user's accept of `n` when the turn is his, read, never applied. */
function acceptRefused(ctx: ViewContext, n: Negotiation, user: ClubId): NegotiationFactsView['acceptRefused'] {
  if (n.turn !== (n.buyerId === user ? 'buyer' : 'seller')) return null
  const check = checkNegotiationCommand(ctx.session, { type: 'accept', negotiationId: n.id })
  return 'code' in check && (check.code === 'budget-negative' || check.code === 'insufficient-budget') ? check.code : null
}

/**
 * An engine event as it leaves the engine (§8.5): the phase flattened, a transfer's clone and clubs named; a negotiation's update
 * with its reveal level, read from `before`, the event the engine sent just before it.
 */
export function eventView(session: Session, e: EngineEvent, before?: EngineEvent): EventView {
  if (e.type === 'phase-changed') return { type: 'phase-changed', phase: phaseView(e.phase) }
  if (e.type === 'transfer-news') return { type: 'transfer-news', item: transferView(viewContext(session), e.item), reveal: arrivalReveal(session, e) }
  if (e.type === 'negotiation-updated') {
    const n = closedTalk(e), user = session.world.userClubId
    return {
      ...e, reveal: e.status === 'completed' ? dealReveal(session, before) : 0,
      talk: n && user !== null && (n.buyerId === user || n.sellerId === user) ? negotiationView(viewContext(session), n, user) : null,
    }
  }
  return structuredClone(e)
}
/** The events of one command or advance as they leave the engine, in order (eventView), with the session the command left. */
export const eventViews = (session: Session, events: readonly EngineEvent[]): EventView[] => events.map((e, i) => eventView(session, e, events[i - 1]))

/** G367: the deals whose arrival plays the reveal for the user's club: a later purchase or a free agent joining. */
const ARRIVED: ReadonlySet<TransferNews['kind']> = new Set(['purchase', 'free-agent'])
/** G367: the reveal's level of a later-joining deal when its clone reaches the user's club, 0 on every other transfer-news event. */
function arrivalReveal(session: Session, e: Extract<EngineEvent, { type: 'transfer-news' }>): 0 | RevealLevel {
  if (e.arrival !== true) return 0
  const { world } = session, item = e.item
  if (item.toClubId === null || item.toClubId !== world.userClubId || !ARRIVED.has(item.kind) || !Object.hasOwn(world.clones, item.cloneId)) return 0
  return revealLevel(session.pack.dnaById.get(world.clones[item.cloneId].dnaId)?.statureScore ?? 0) ?? 0
}
/** The deals whose immediate completion plays the reveal for the user's club: a purchase or a free agent signed on a window day. */
const REVEALED: ReadonlySet<TransferNews['kind']> = new Set(['purchase', 'free-agent'])
/**
 * DEC-37: the reveal's level
 * of a deal just completed. A completion is sent right after the transfer-news item of its own deal (completeDeal), so
 * `before` names the clone and the clubs: the level of the clone's legend (stature 6, 6.5 or 7) when the item brings him to the
 * user's club as a purchase or a free-agent signing; 0 otherwise. A later-joining deal reveals when he arrives (arrivalReveal).
 * It reads the pack's stature only: no draw and no state, so the market and every result stay as they were.
 */
function dealReveal(session: Session, before: EngineEvent | undefined): 0 | RevealLevel {
  if (before?.type !== 'transfer-news') return 0
  const { world } = session, item = before.item
  if (item.toClubId === null || item.toClubId !== world.userClubId || !REVEALED.has(item.kind) || !Object.hasOwn(world.clones, item.cloneId)) return 0
  return revealLevel(session.pack.dnaById.get(world.clones[item.cloneId].dnaId)?.statureScore ?? 0) ?? 0
}

export type { Decision, LineupProblem, SquadProblem }
