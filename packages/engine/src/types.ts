// Engine domain types (runtime-design §5). Plain data only: no classes, Maps or Sets in world state.
import type { AlmanacClubs, Category } from '@football-reborn/contract'

import type { MatchContext, MatchObserver, MatchState } from './chain.ts'
import type { FollowedMatch } from './match.ts'
import type { FollowPoint, MatchdayEnd } from './season.ts'
import type { Derived } from './derived.ts'
import type { DraftState } from './draft.ts'
import type { EngineEvent } from './events.ts'
import type { CloneId, ClubId, CoachId, DnaId, FixtureIndex, Season } from './ids.ts'
import type { PackIndex } from './pack-index.ts'
import type { MatchRecord } from './report.ts'

export type Role = 'P' | 'D' | 'M' | 'F'
export type Slot = 'GK' | 'LDF' | 'CDF' | 'RDF' | 'LDM' | 'CDM' | 'RDM' | 'LMF' | 'CMF' | 'RMF'
  | 'LAM' | 'CAM' | 'RAM' | 'LFW' | 'CFW' | 'RFW' | 'LIB'   // LIB: the libero, on the DF line in the centre lane 
export type Foot = 'right' | 'left' | 'both'
export type Level = 1 | 2 | 3 | 4
export type VisibleCategory = Exclude<Category, 'intangibles'>
export type AgedCategory = VisibleCategory
export type Stars = number

/** WM-83: a wage in integer k per matchday and the last season it covers; `academy` for the WM-86 youth agreement. */
export interface Contract {
  wageK: number; untilSeason: Season; academy: boolean
  renewalWageK?: number   // WM-98: a renewal's agreed wage, paid from the next season; absent without a renewal
}
/** A club's money (WM-43: integer k; WM-90: may be negative). */
export interface Finance {
  budgetK: number
  expectedRevenueK: number   // WM-108: last season's revenue; in season 1, and at a club's entry, the WM-108 estimate
  season: Ledger             // the current season's flows; budgetK = startK + revenue − running − wages − feesOut + feesIn − release
  negativeMatchdays: number  // WM-119: consecutive matchdays with the budget below 0
  lastPoints: number[]       // WM-101: the points of the club's last 5 league matches, oldest first; the ticket form reads them
  debtMatchdays?: number     // WM-241: consecutive league matchdays with the budget below the Accord's line; absent at 0
  saleOrder?: SaleOrder      // WM-241: the Accord's open sale order; absent without one
}
/** WM-241: the Accord's order to sell, issued after league matchday `matchday` of `season`; `left` league matchdays before its sale. */
export interface SaleOrder { season: Season; matchday: number; left: number; cloneId: CloneId | null }   // cloneId: the user's choice
/** One season's money of a club, line by line (WM-87, WM-88, WM-100…WM-102), in k; attendance in spectators. */
export interface Ledger {
  startK: number; mediaEqualK: number; mediaPopularityK: number; mediaMeritK: number; ticketsK: number; runningK: number; wagesK: number
  feesInK: number; feesOutK: number; releaseK: number; attendance: number; homeMatches: number
  cupsK?: number             // WM-133: cup prize money; absent until the club's first prize of the season (the fixture plays no cup)
  sponsorK: number           // WM-239: the shirt sponsor's instalments and trophy bonuses
  commercialK?: number       // WM-309: the commercial income's instalments; absent in a save from an older version, read as 0
}
/** WM-239: a club's shirt sponsor contract: the sponsor (0…WM239.brands − 1, named by the game), its fee a season in k, its last season. */
export interface SponsorDeal { brand: number; feeK: number; until: Season }
/** WM-270: the share of a loanee's wage the borrower pays, in percent (0, 25, 50, 75 or 100). */
export type LoanShare = 0 | 25 | 50 | 75 | 100
/** WM-270: a loan of a clone to his current club (the borrower) from `ownerId`, with the borrower's share of his wage and his matches at his owner when he left. */
export interface Loan { ownerId: ClubId; share: number; ownerMatches: number | null }
/** WM-113: a move of a clone, kept in `World.news` and sent as a transfer-news event; the newspaper reads it. */
export interface TransferNews {
  // season: a renewal or a pre-agreement agreed on matchday `day`
  season: Season; window: 'summer' | 'winter' | 'season' | 'rollover'; day: number
  // discard: an academy clone released (WM-41); pre-agreement (WM-245): a purchase agreed outside a window, the clone still at the seller
  // fell-through: a sale of a clone of the user's club whose fee was agreed and that ended without the move, `end` saying
  // how; fromClubId the user's club, toClubId the buyer, feeK the fee agreed, wageK and years 0
  // taken-over: a club's personal terms for a clone ended when the seller agreed another club's fee; fromClubId the club whose
  // talks ended, toClubId the club whose fee was agreed, feeK that fee, wageK and years 0
  // chose-other: a club's personal terms for a clone ended when he agreed terms with another club; fromClubId the club whose
  // talks ended, toClubId the club he chose, feeK that club's agreed fee, wageK and years 0
  // pre-contract (WM-253): a pre-contract agreed in the winter window or on a matchday, fromClubId the clone's club, feeK 0;
  // his move at the rollover is a free-agent item with fromClubId his old club
  // WM-276: a completed loan (fee 0, length 0) and his return, both with the share; a return that ended early
  // carries paidK, a return at the rollover does not
  kind: 'purchase' | 'free-agent' | 'renewal' | 'release' | 'expiry' | 'upkeep' | 'discard' | 'pre-agreement' | 'fell-through' | 'taken-over' | 'chose-other' | 'pre-contract' | 'loan' | 'loan-return'
  cloneId: CloneId; fromClubId: ClubId | null; toClubId: ClubId | null; feeK: number; wageK: number; years: number
  name: CloneName | null     // on a discard only: that clone leaves no record (WM-148)
  share?: LoanShare          // WM-276: on a loan and a loan return
  paidK?: number             // on a loan-return that ended early, what the borrower paid the owner (thousands); absent when nothing or at the rollover, feeK stays 0
  // on a purchase (and a pre-agreement), the distinct clubs that opened a purchase of the clone in its window, or since the last window (≥ 1)
  bidders?: number
  joins?: PendingWindow      // on a pre-agreement (and a pre-contract), the window the clone joins his buyer in
  end?: NegotiationEnd       // on a fell-through, how the sale ended
  refusal?: 'place' | 'level' | 'wage' | 'stay'   // on a fell-through the clone refused, his main reason (WM-97)
  nextSeason?: true          // on a pre-agreement for a clone who joined his club this season, moving next summer
}
/**
 * WM-113: a move of an ended season as the career keeps it: the season, window and day, the clone, the club he left and the
 * club he joined (null for none), and the fee, a purchase's, else 0; so a move with both clubs is a purchase.
 * WM-276: a loan's or a return's move holds an eighth value, `loan` or `return`.
 */
export type TransferMove = [
  season: Season, transferWindow: TransferNews['window'], day: number, cloneId: CloneId, fromClubId: ClubId | null, toClubId: ClubId | null, feeK: number,
  loan?: 'loan' | 'return',
]
/**
 * WM-113: an answer of the other side, or
 * of the engine, that moved or ended a purchase or a free-agent signing the user's club opened as the buyer. `page` names the phase
 * whose Home reports it (`answerPage`): the window day of the answer, or the phase after the advance that gave it. `answer`:
 * `fee-agreed` the seller said yes to the user's bid and personal terms opened; `waiting` the clone agreed terms and the move waits
 * for the seller's replacement; `completed` the clone agreed terms and the deal is done (a pre-agreement on a matchday,
 * `joins` its window); `ended` the talks ended, `end` saying how and `refusal` the clone's main reason when he refused (WM-97).
 * `feeK` is the user's last bid on `fee-agreed` and on an end in the fee stage, the fee agreed after it, 0 for a free agent. The
 * user's own moves (his offers, accepts and walk-aways) are no answers, nor is a counter, which waits for him as a decision.
 */
export interface AnswerNews {
  season: Season; page: string; negotiationId: number; kind: 'purchase' | 'free-agent' | 'pre-contract' | 'loan'; cloneId: CloneId; sellerId: ClubId | null
  answer: 'fee-agreed' | 'waiting' | 'completed' | 'ended'; end: NegotiationEnd | null; refusal?: 'place' | 'level' | 'wage' | 'stay'
  feeK: number; joins?: PendingWindow; share?: LoanShare   // WM-276: the share on a loan's answer
  place?: true   // WM-41: the move waits for a free place in the buyer's squad
  money?: 'ask' | 'held'   // the move waits for the money, asking the seller or with the seller agreed
  nextSeason?: true   // the completed move of a clone who joined his club this season, next summer
}
/** WM-245: a transfer window of a season. */
export interface PendingWindow { window: 'winter' | 'summer'; season: Season }
/**
 * WM-245: a purchase whose personal terms were agreed outside a window. The clone stays at the seller; the fee is
 * committed from the buyer's budget; as `window` of `season` opens the fee is paid and the clone moves on `wageK` for `years`
 * seasons from that season. `bidders` is the purchase news item's count.
 */
export interface PendingTransfer extends PendingWindow {
  cloneId: CloneId; buyerId: ClubId; sellerId: ClubId | null; feeK: number; wageK: number; years: number   // WM-245: sellerId is null for a free agent's signing agreed on a matchday
  agreedSeason: Season
  /** the matchday about to be played when agreed; 0 in the summer window and 19 in the winter one. */
  agreedMatchday: number
  bidders: number
  /**
   * WM-253: a pre-contract with a clone in his last season, fee 0: he moves at the rollover in WM-89's expiry, never as a
   * window opens; `agreedMatchday` the matchday about to be played, 19 for one agreed in the winter window.
   */
  preContract?: true
  /**
   * WM-92, WM-245: a purchase of a clone who joined a club this season, moving in the next season's summer window wherever
   * it was agreed; absent on every other pending transfer.
   */
  nextSeason?: true
}
export interface Development {
  growthYears: number      // WM-71
  declineDelay: number     // WM-72
  e30: number              // WM-190: WM-69 experience earned from age 30
  spared: WiseYears        // WM-190: years of WM-5 decline the seven sub-attributes skipped from age 30, per category
}
/** WM-190: the three categories that hold its seven sub-attributes. */
export interface WiseYears { technical: number; mental: number; tactical: number }
export interface SeasonStats { starts: number; goals: number; ratingHalves: number; won: number; drawn: number; lost: number }

/** A clone's name, fixed at creation and kept by value (WM-145, WM-146); renders as Zinedine BGG-1. */
export interface CloneName { firstName: string; dnaCode: string; generation: number }
/**
 * A coach clone (WM-222…WM-224): a clone of a coach of the almanac, named as a player clone (WM-145, WM-146), on an AI
 * club's bench or free. The match reads no coach in v0.2.
 */
/** WM-236: a referee clone, named as a coach clone is; he keeps his post for the whole career. */
export interface RefereeClone { dnaId: DnaId; name: CloneName }
export interface CoachClone {
  id: CoachId; dnaId: DnaId; name: CloneName; birthSeason: Season; clubId: ClubId | null
  seasons: CoachSeasonRow[]; trophies: TrophyRow[]   // WM-238: one row per finished season, one per competition his club won
  reputation?: number   // WM-284: 0–255, absent only in a save made before it
}
/**
 * The user's manager (WM-233): the clone of the pack coach `coachId` the user chose, named by value, aged from
 * `birthSeason` as a coach clone (WM-222), the formations he knows, his preferred first (WM-227, DEC-83), his legend's developing and motivating. Not a coach clone: he
 * retires by WM-223's table, and goes with the user on a job offer.
 */
export interface UserManager {
  coachId: number; dnaId: DnaId; name: CloneName; birthSeason: Season; formations: FormationId[]; develop: number; motivate: number
  seasons: CoachSeasonRow[]; trophies: TrophyRow[]   // WM-238, as a coach clone's
  reputation?: number   // WM-284: 0–255, absent only in a save made before it
}
/** WM-280: a league objective, 0 the title, 1 the top 3, 2 the top half, 3 staying up; a level reached may also be 4, below. */
export type ObjectiveLevel = 0 | 1 | 2 | 3
export type LevelReached = ObjectiveLevel | 4
/** WM-280: the league cup's round a board asks its club to reach. */
export type CupObjective = 'quarter-final' | 'semi-final'
/** WM-280: the season's objectives, set as the summer window opens. */
export interface BoardObjectives {
  season: Season
  league: ObjectiveLevel
  cup: CupObjective | null
  strength: number            // WM-17's club strength s at the objectives day, × 1000, rounded (WM-281's expected points)
}
/** WM-281's four terms, as last computed. */
export interface BoardTerms { results: number; place: number; fans: number; money: number }
/** WM-283: the last review's outcome; `objective`, `confidence` and `trophies` (the cups won this season, written only when not empty) are optional for old saves. */
export interface BoardReview { season: Season; reached: LevelReached; delta: number; objective?: ObjectiveLevel; confidence?: number; trophies?: CupId[] }
/** WM-280…WM-285: a club's board. */
export interface Board {
  objectives: BoardObjectives
  confidence: number          // 0–255 (WM-281)
  base: number                // the season's B (WM-281), 0–255
  form: number                // WM-281's f in hundredths, a whole number (may be negative)
  terms: BoardTerms
  matches: number             // league matches the current manager has led the club in, across seasons (WM-282's 10)
  worried?: Season            // WM-286: the season the user's board was first worried, at most once a season
  review?: BoardReview
  finishes?: number[]         // WM-280: the club's last three final league places, latest first, written at the season's review
  sacked: { coachId: CoachId | null; season: Season }[]   // managers it sacked (null: the user's), only those of this season or the one before
  asked: CoachId[]            // WM-285: coach clones asked for the current empty bench
  askedUser: boolean          // WM-285: whether the user was asked for it
}
/** WM-286: why a manager was sacked. */
export type SackReason =
  | { kind: 'results' | 'place' | 'fans' | 'money'; points: number }          // a WM-281 term below 0, its value
  | { kind: 'league-objective'; objective: ObjectiveLevel; reached: LevelReached }
  | { kind: 'relegated' }
  | { kind: 'cup-objective'; objective: CupObjective }
  | { kind: 'budget' } | { kind: 'wages' }
/** WM-286: one sacking in history. */
export interface SackingRecord {
  season: Season; matchday: number | null; clubId: ClubId; coachId: CoachId | null   // matchday null: at the review; coachId null: the user's manager
  confidence: number; place: number; matches: number; reasons: SackReason[]
}
/** managerOf: the coach clone on a club's bench, his age in the world's season. */
export interface Manager { id: CoachId; name: CloneName; age: number; dnaId: DnaId }
/** 0–7 a division, 8–11 a league cup by league, 12–13 a continental cup, 14 the friendlies (runtime-design §5.3). */
export type Competition = number
/** A division: 2 × league + tier, its league matches' competition (runtime-design §19.1); the 20-club fixture plays division 0 alone. */
export type DivisionId = number
/** A league: 0 Mare Nostrum, 1 Oceanus, 2 Septentrio, 3 Novus Orbis (WM-124); the 20-club fixture is league 0 alone. */
export type LeagueId = number
/** One club's share of a season row when the clone played league matches for more than one club. */
export interface ClubSeason { clubId: ClubId; starts: number; goals: number; ratingTenths?: number }
/**
 * WM-148: a finished season of a clone. A row with starts also keeps the season's average rating as the card shows it, in
 * tenths; a row with no start holds none, nor does a row in a save from an older version. `clubs` is written only when the
 * clone has starts or goals at a club other than the row's `clubId`.
 */
export interface SeasonRow { season: Season; clubId: ClubId | null; starts: number; goals: number; ratingTenths?: number; clubs?: ClubSeason[] }
export interface TrophyRow { season: Season; competition: Competition }                             // WM-148
export interface CoachSeasonRow { season: Season; clubId: ClubId | null; place?: number; division?: DivisionId }   // WM-238; G366: final place and division

export interface Clone {
  id: CloneId
  dnaId: DnaId
  name: CloneName
  shirt: number | null      // 1–99, unique in the club; null with no club (WM-147)
  clubId: ClubId | null
  contract: Contract | null
  marketValueK: number
  birthSeason: Season
  role: Role
  mainPosition: Slot
  otherPositions: { slot: Slot; level: Level }[]
  foot: Foot
  fidelity: number
  realisation: number
  devShift: number
  declineMult: number
  primeShift: number        // WM-188: years later the rising curves read, from the legend's prime age
  longevityShift: number    // WM-189: years later the decline starts and retirement reads its table, from the legend's career end
  potential: Uint8Array     // WM-191 lowers the physical values after a serious injury
  injuredFor: number
  freeSeasons: number
  joinedSeason: Season | null
  condition: number
  development: Development
  seasonStats: SeasonStats
  lastSeason: { starts: number; ratingHalves: number }
  careerStats: { starts: number; goals: number }
  seasons: SeasonRow[]      // one row per finished season (WM-148)
  trophies: TrophyRow[]     // one row per competition won (WM-148)
  form: number              // WM-158: hidden, 0 at creation
  lastRatings: number[]     // WM-160: the last 5 match ratings, oldest first
  cards: Partial<Record<Competition, CardCount>>   // WM-179: only competitions with a count or a suspension
  learned: Partial<Record<Slot, number>>   // WM-193: the value 0–255 reached by playing each outfield slot below level 3, outfield clones only
  clubMatches: number | null               // WM-195: matches at the club since a signing, counted to 10; null with no signing
  popularity: number                       // WM-242: an integer 0–255, shown in stars on the card
  listed?: true                            // WM-95: on the user's transfer list; dropped when unlisted, when the clone leaves the club or the user leaves it
  askingK?: number                         // WM-310: the asking price for a clone on the user's transfer list, k; a listed clone has one
  listedWindows?: number                   // WM-310: the windows the clone has stayed on his club's transfer list unsold, absent at 0
  loan?: Loan                              // WM-270: on loan at his club, the borrower; his owner, the borrower's share of his wage, his count of matches at his owner when he left
  lentSeason?: Season                      // WM-270: the season of his last loan: one loan a season, an ended one included
  loanListed?: true                        // WM-274: on the user's loan list
  notForSale?: true                        // WM-95: the user marked him Not for sale; never with `listed`; dropped as `listed` is
}

/** WM-179: a clone's yellow cards toward the next suspension in one competition, and the matches it must still serve. */
export interface CardCount { yellows: number; bans: number }

/** A clone's spell on the pitch in one match (WM-158, WM-159, WM-68, WM-169, WM-178); kept only while the match runs. */
export interface MatchClone {
  id: CloneId; slot: Slot; side: 0 | 1; i: number; role: Role; starter: boolean
  from: number; to: number           // the minutes it came on and left, −1 while on the pitch; added minutes keep their minute
  onAt: number; offAt: number        // minutes played by the match when it came on and left, added minutes included (WM-69)
  rating: number; goals: number      // WM-68, live
  cond0: number; perMin: number; drop: number   // WM-159: condition on entry, its loss a minute, the in-match drop over 90 minutes
  eps: number; day: number           // WM-158
  yc: number; off: boolean           // WM-169: yellow cards in this match, sent off
  nc: number; cm: number             // WM-178: non-contact risk a minute before condition, contact multiplier
  foulMult: number; holdMult: number // WM-168
}

export interface PhaseRatings { attack: number; midfield: number; defence: number; goalkeeping: number }

export interface Club {
  id: ClubId
  heritage: number        // WM-103: the pack's legends linked to the club, fixed for the career
  capacity: number        // WM-105: seats
  popularity: number      // WM-104: an integer 0–255, moved by its matches and the summary's trophies 
  popularityRest?: number // WM-104: the remainder 0–999 of its match steps; absent in a save from an older version, read as 0
  popularityDue?: number  // WM-104: the matchday's steps in thousandths held until its close; absent at 0
  finance: Finance        // WM-46, WM-87…WM-90, WM-100…WM-102, WM-108
  sponsor: SponsorDeal    // WM-239 
  lineup: Lineup | null   // the user's stored lineup; null plays the WM-24/WM-75 auto-lineup (AI clubs always)
  tactics: Tactics        // the user's sliders, set by `set-tactics` (WM-53); an AI club plays WM-57's at each kick-off instead
  takers?: Takers         // WM-173: the user's ordered takers, set by `set-takers`; absent until set, and at AI clubs always
  captainPlaces?: CloneId[]   // WM-194: the user's captains by place, kept while they differ from the lineup's captains (a captain left out of the eleven keeps his place)
  adaptation: number      // WM-240: 0–255, the club's adaptation to its manager; 255 at New Career, 51 when a manager arrives
  familiarity?: Partial<Record<FormationId, number>>   // WM-254: 38–255 by formation, a formation at 38 or under left out; a value under 38 of a save from an older version reads 38; absent only in a save from an older version
}
/** WM-173: a user's ordered takers, up to 3 clones of the club per list; a set piece goes to the first of its list on the pitch. */
export interface Takers { penalty: CloneId[]; freeKick: CloneId[]; corner: CloneId[] }

/** WM-24: one place the user's lineup fill gave: the clone who left the eleven, the one who took his slot and why. */
export interface LineupFill { season: Season; matchday: number; outId: CloneId; inId: CloneId; reason: 'injured' | 'suspended' | 'left' }
export interface World {
  worldVersion: 2
  seed: string
  season: Season
  userClubId: ClubId | null                           // null after a sacking until an offer is accepted (WM-134, WM-135)
  noClub?: NoClub                                     // present exactly while userClubId is null 
  clubs: Record<ClubId, Club>                         // every club of the divisions; the fixture's 20 fixed at career start (DEC-7)
  leagues: { clubIds: ClubId[] }[]                    // each league's clubs, ascending id (runtime-design §19.1); the fixture is one league
  areas?: number[]                                    // WM-248: each league's WM-124 area when the leagues are not the four areas in order
  heritagePct?: number                                // WM-315: the world's heritage weight in percent; absent when 100 or in an older career
  divisions: { clubIds: ClubId[] }[]                  // each division's clubs by DivisionId, ascending id; the fixture is division 0 alone
  rank: Record<ClubId, number>                        // place in its league's ranking at the last season end (WM-127); season 1 the heritage order (WM-126);
                                                      // the fixture's league of one division keeps its season-1 order, its youth draft reading the final table (WM-38)
  clones: Record<CloneId, Clone>                      // every living clone: squads, academies, free agents
  coaches?: Record<CoachId, CoachClone>               // every living coach clone of the four-league world; the fixture has none (decision 15)
  referees?: RefereeClone[]                          // WM-236: the referee clones in ascending person id; absent with no referee in the pack
  bank: {
    cooldownUntil: Record<DnaId, Season>              // WM-40; living DNA are derived from clones (WM-14)
    generations: Record<DnaId, number>                // clones created from each DNA in this career (WM-146)
  }
  seasonState: SeasonState
  phase: Phase                                        // the career calendar (runtime-design §7)
  history: History                                    // one record per finished season (§5.7)
  nextCloneId: number
  nextCoachId?: number                                // the next coach clone's id; present exactly with `coaches`
  userManager: UserManager | null                     // WM-233: the user's manager; null while the pick after his retirement is pending, and in createWorld's all-AI world
  retiredManager?: UserManager                        // WM-233: the manager who retired, present exactly while the user's pick of the next is pending
  market?: MarketState                                // the window's negotiations: from the first one opened to the end of the window
  pendingTransfers?: PendingTransfer[]                // WM-245: purchases agreed outside a window, in agreement order; absent when none
  news?: TransferNews[]                               // WM-113: the season's transfer news, oldest first; absent until the first item 
  transfers?: TransferMove[]                          // WM-113: the moves of the ended seasons, oldest first; absent until the first
  answers?: AnswerNews[]                              // WM-113: the season's answers to the user's own offers, oldest first; absent until the first
  press?: PressState                                  // the newspaper's issues of the season; a career has it from createCareer, createWorld's world none
  almanac?: AlmanacRecord                             // the almanac the career plays on, as New Career chose it; absent when the caller names none
  ownAreas?: true                                     // the career reads its almanac's own areas and leaves out the clubs it keeps out (WM-124); absent when the almanac has neither,
                                                      // and in a career begun before the game read them, which plays the clubs by country
  delegation?: Delegation                             // WM-257: the parts the user leaves to his manager; absent when none is switched on
  lineupPolicy?: LineupPolicy                         // WM-313: the user's lineup policy, stored by delegate's lineup part or auto-pick-lineup; absent reads as balanced
  simulation?: SimulationKeep                         // WM-259: a Simulate-to run's parts and the user's choices to give back at its end; absent without a run
  managerReport?: ManagerReport                       // WM-259: what the user's manager decided while Season end ran on autopilot; absent without a run
  boards?: Record<ClubId, Board>                      // WM-280…WM-285: every club's board; absent only before the first objectives day
  benchOfferId?: number                               // WM-285: the next bench offer id, from 1,000,000
  lineupFills?: LineupFill[]                          // WM-24: each place the user's lineup fill gave, for the Home's line; absent until the first
}
/**
 * WM-257: the parts of his club the user leaves to his manager, each present only while switched on: `lineup` the starters and
 * bench, `captains` the captains and the takers' lists, `tactics` the formation and the sliders.
 */
export interface Delegation { lineup?: true; captains?: true; tactics?: true }
export type DelegationPart = keyof Delegation
/** WM-313: the four ways the user's club picks its lineup: best, balanced (today's rotation), high turnover and developing the young. */
export type LineupPolicy = 'best' | 'balanced' | 'turnover' | 'youth'
/** WM-259: a Simulate-to run: the club it runs for, the parts its manager chooses during the run, and the user's own choices at its start (`lineup` null when he held none). */
export interface SimulationKeep { clubId: ClubId; parts: Delegation; lineup: Lineup | null; tactics: Tactics; takers: Takers; policy?: LineupPolicy }

/** WM-259: a command's autopilot mark: `start` opens a new manager report, `on` continues it. */
export type AutopilotMark = 'start' | 'on'
/**
 * WM-259: one decision. `bid` an offer for a clone of the club, `renewal`, `purchase`, `signing` (a free agent) and `pre-contract` the talks the club led as the
 * buyer, each listed when its talks end; WM-259, WM-276: `loan-out` a loan of a clone of the club another club asked for, `loan-in` a loan the club had asked for
 * and the manager carried on; `youth` a prospect picked; `squad-signing` a free agent signed because the squad was short (WM-185, WM-42), `promoted` an academy
 * clone called up, `released` one released by WM-42, `forced-sale` the Accord's sale (WM-241).
 */
export interface ManagerReportLine {
  kind: 'bid' | 'renewal' | 'purchase' | 'signing' | 'pre-contract' | 'youth' | 'squad-signing' | 'promoted' | 'released' | 'forced-sale' | 'loan-out' | 'loan-in'
  cloneId: CloneId
  clubId: ClubId | null       // bid and forced-sale: the buying club; purchase and pre-contract: the clone's club; loan-out: the borrower; loan-in: the owner; null otherwise
  outcome: 'done' | 'refused' | 'no-deal' | 'fell-through'   // refused: a bid ended by the club's own no before it asked for more, or a loan-out ended rejected or seller-minimum with no share agreed; fell-through: a fee was agreed and the move did not happen, or a loan share was agreed and the loan did not happen
  offerK: number | null       // the buyer's last offer: a fee (bid, purchase) or a wage a matchday (renewal, signing, pre-contract); null on loan lines
  askK: number | null         // the other side's last ask, in the same unit; null when it never asked
  feeK: number | null         // the fee agreed or paid; null on loan lines
  wageK: number | null        // the wage a matchday and the seasons agreed; null when no contract of the club's was agreed
  years: number | null        // null on loan lines
  joins?: PendingWindow       // a move agreed outside a window: the window it happens in (WM-245)
  share?: LoanShare           // WM-259, WM-276: a loan line's share of the wage the borrower pays: the share agreed, else the last offer; absent on every other kind
  refusal?: 'place' | 'level' | 'wage' | 'stay'   // a renewal line the clone refused: his main reason (WM-97)
}
/** WM-259: the report of a Season end run on autopilot, kept in the world until a new run or the user's own next move. */
export interface ManagerReport {
  season: Season
  /** The matches the manager picked the side for: the friendlies, league and cup matches of the user's club. */
  matches: number
  lines: ManagerReportLine[]
}

/**
 * the almanac a career plays on: its manifest's name, its GitHub repository and the commit it was downloaded at (both null for
 * the local almanac, one a developer serves from a folder of their own (LOCAL_ALMANAC_DIR); no repository, and its build's
 * fingerprint as the commit, for an almanac opened from a file), and its build's fingerprint
 * (`sha256:<64 hex>`); the version, its GitHub release's name or tag (null for the local almanac), and its manifest's description
 * ('' when it gives none).
 */
export interface AlmanacRecord { name: string; repo: string | null; commit: string | null; fingerprint: string; version: string | null; description: string }

// Runtime-design §9.17, §12.9): the newspaper, kept as ranked facts and references, never text. It shapes the paper only:
// no rule of the simulation reads it.
export type IssueKey =
  | { kind: 'draft'; season: Season }
  | { kind: 'window'; season: Season; window: 'summer' | 'winter'; day: number }
  | { kind: 'matchday'; season: Season; matchday: number }
  | { kind: 'review'; season: Season }
export type SectionId = 'match' | 'round' | 'table' | 'scorers' | 'season' | 'market' | 'injuries' | 'growth' | 'retirements' | 'records' | 'boards'
  | 'cups' | 'other-division' | 'other-leagues' | 'moves' | 'offers' | 'legend'   // the World sections of §19.7 sit after the user's own
export type MoveKind = 'promoted' | 'relegated' | 'left' | 'entered'
export type RecordKind = 'season-goals' | 'career-goals' | 'biggest-win' | 'unbeaten-run' | 'record-fee' | 'points'
export type NewsItem =
  // references, resolved at view time from records that never change once written
  | { kind: 'user-match'; division: DivisionId; fixture: FixtureIndex }
  | { kind: 'round'; division: DivisionId; matchday: number }
  | { kind: 'table'; division: DivisionId; afterMatchday: number }
  | { kind: 'transfer'; index: number }                                  // World.news[index] (WM-113)
  | { kind: 'more'; section: SectionId; count: number }
  | { kind: 'other-division'; division: DivisionId; afterMatchday: number; formerClubId: ClubId | null }   // §19.7
  | { kind: 'other-league'; league: LeagueId; matchday: number }
  | { kind: 'cup-match'; cup: CupId; date: number; index: number }      // the index-th match the cup played on the date after league matchday `date`
  // facts copied at publication, because later state changes them
  | { kind: 'title'; clubId: ClubId; points: number; matchdaysLeft: number }
  | { kind: 'draft-open' | 'window-open' | 'window-close'; count: number }
  | { kind: 'contracts-ending'; untilSeason: Season; cloneIds: CloneId[] }   // the user's clones whose contracts end with `untilSeason`
  | { kind: 'injury'; cloneId: CloneId; clubId: ClubId; matchdays: number; cause: 'match' | 'training' }
  | { kind: 'stars'; cloneId: CloneId; clubId: ClubId | null; age: number; changes: { category: VisibleCategory; from: Stars; to: Stars }[] }
  | { kind: 'youth-pick'; cloneId: CloneId; clubId: ClubId; round: number; pick: number }
  | { kind: 'retired'; cloneId: CloneId; dnaId: DnaId; clubId: ClubId | null; age: number; returnsSeason: Season }
  | { kind: 'record'; record: RecordKind; cloneId: CloneId | null; clubId: ClubId | null; value: number; previous: { value: number; season: Season } | null }
  | { kind: 'legend'; cloneId: CloneId; dnaId: DnaId; fact: 'palmares' | 'origin'; index: number }
  | { kind: 'move'; move: MoveKind; clubId: ClubId; league: LeagueId }   // a rollover's promotion, relegation, exit or entry (WM-127, WM-128)
  | { kind: 'job-offer'; offerId: number; clubId: ClubId }              // an open offer while the user has no club (WM-134)
  | { kind: 'user-sacked'; clubId: ClubId | null; matchday?: number | null; reasons?: SackReason[] }   // WM-134: the user's club left the world at the rollover; WM-286 adds the matchday and reasons
  // WM-286: a sacking and the board's worry
  | { kind: 'manager-sacked'; clubId: ClubId; coachId: CoachId; matchday: number | null; reasons: SackReason[] }
  | { kind: 'board-worried'; clubId: ClubId }
  // WM-233: the user's manager retired at the rollover; his record's place in History.retiredCoaches and the club he managed
  | { kind: 'manager-retired'; record: number; clubId: ClubId | null }
  | { kind: 'sponsor'; clubId: ClubId; brand: number; feeK: number; until: Season; renewal: boolean }   // the user's club signed with its sponsor (WM-239)
  // WM-241: the Accord's sale order for the user's club issued, lifted or ended by its sale of `cloneId` to `buyerId`
  | { kind: 'sale-order'; clubId: ClubId; stage: 'issued' | 'lifted' | 'sold'; matchdays: number; cloneId: CloneId | null; buyerId: ClubId | null; feeK: number }
export interface IssueRecord { key: IssueKey; number: number; lead: NewsItem | null; sections: { id: SectionId; items: NewsItem[] }[] }
export interface PressState {
  issues: IssueRecord[]   // the current season's published issues, oldest first; emptied at the rollover (by closeSeasonNews)
  pending: NewsItem[]     // facts collected since the last issue: injuries, star changes, youth picks
  newsCursor: number      // length of World.news at the last publication
}

/** WM-92: the kinds of negotiation; a purchase runs a fee stage with the selling club, then personal terms with the clone. */
/** WM-253: a pre-contract, personal terms with another club's clone in his last season; no fee and no selling party. */
/** WM-271: a loan, the borrower (buyer) and the owner (seller) bargaining over the borrower's share of the wage. */
export type NegotiationKind = 'purchase' | 'free-agent' | 'renewal' | 'pre-contract' | 'loan'
/** Why a negotiation closed without a deal (WM-90, WM-91, WM-93, WM-97, WM-99). */
export type NegotiationEnd =
  | 'rejected' | 'refused' | 'terms' | 'walked-away' | 'deadline' | 'budget-negative' | 'insufficient-budget' | 'squad-full'
  | 'seller-minimum'                  // from an older version, kept for saved worlds: a completion that left the seller under a WM-41 minimum
  | 'outbid'                          // the seller agreed another club's fee for the clone (WM-93)
  | 'taken-over'                      // in personal terms, the seller agreed another club's fee for the clone (WM-93)
  | 'lent'                            // another club's loan of the clone was agreed first (WM-93, WM-253)
  | 'sold'                            // another club's purchase of the clone was agreed first, for a loan talk (WM-93)
  | 'chose-other'                     // in personal terms, the clone agreed terms with another club whose fee the seller agreed (WM-97); WM-253: a pre-contract ended by another club's purchase
  | 'no-replacement'                  // a deal waiting for the seller's replacement when its window (or the season's matchdays) ended
  | 'renewed'                         // WM-253: pre-contract talks ended by the clone's renewal at his club
  | 'signed-elsewhere'                // WM-253: a renewal, purchase or loan ended by the clone's pre-contract with another club
  | 'not-for-sale'                    // WM-93, WM-95: the seller turned down at once a bid under the floor of a clone it marked
/** One negotiation (WM-92…WM-99, runtime-design §5.6). `hidden` is the AI side's own and enters no view, event or decision (§10). */
export interface Negotiation {
  id: number                          // from 1 in each window, in the order opened
  kind: NegotiationKind
  buyerId: ClubId                     // the club that opened it
  sellerId: ClubId | null             // a purchase's selling club; null for a free-agent signing and a renewal
  cloneId: CloneId
  openedDay: number
  status: 'open' | 'completed' | 'closed'
  end: NegotiationEnd | null          // set when closed
  stage: 'fee' | 'terms'
  turn: 'buyer' | 'seller' | 'clone'  // the party that answers next
  // round: the buyer's offers so far (WM-93); rivalK: at the seller's last counter, the highest offer of the clone's other
  // open fee-stage bids when above this one's, else null; shown to the buyer
  fee: { round: number; offerK: number; counterK: number | null; agreedK: number | null; rivalK: number | null } | null
  terms: {                            // round: the buyer's wage offers so far (WM-97); the ask is the clone's demand, then its counters
    round: number; demandWageK: number; demandYears: number; offerWageK: number | null; offerYears: number | null; askWageK: number
  } | null
  // WM-271: on a loan negotiation alone; round: the borrower's offers so far, offer: his last, counter: the owner's last,
  // agreed: the share the owner agreed while the clone answers or the loan waits for a place (open loans only)
  loan?: { round: number; offer: LoanShare; counter: LoanShare | null; agreed?: LoanShare }
  hidden: {                           // WM-94 R; WM-97 rw at the preferred length; WM-110 an AI buyer's bid limit W (null for a renewal
    reservationK: number | null       // and for the user's); the WM-109 need an AI buyer serves (null for the user's)
    reservationWageK: number | null
    limitK: number | null
    need: MarketNeed | null
    score?: number                    // WM-97: the clone's score of the move, set as personal terms open (not for a renewal)
    leastPct?: number                 // WM-97: the renewal's floor limit in percent of the demand (WM97.walkPct); absent reads WM97.leastPct
    notForSale?: true                 // WM-95: the bid opened on a clone marked Not for sale, so its raises keep his floor
    floorK?: number                   // WM-93: with notForSale, his floor on the day the bid opened, under which an AI seller ends the talks
    sellId?: CloneId                  // WM-312: the clone the buyer sells to pay
  }
  // WM-97: on a negotiation the clone refused, the part of his score that weighed most against the move
  refusal?: 'place' | 'level' | 'wage' | 'stay'
  endedDay?: number                   // WM-98, WM-253: a renewal or pre-contract that ended in a window, the window day it ended; absent for one ended outside one or in an old save
  deadlineAnswers?: { buyer: number; other: number }   // WM-91: each side's answers on the deadline day, set only that day
  openedOnMatchday?: true             // a purchase opened on a matchday, outside the windows; `openedDay` is then that matchday
  // WM-99: the terms agreed of a purchase that waits for the seller's replacement; the negotiation stays open, turn clone,
  // until it completes or closes no-replacement, and keeps them once completed. WM-41: a deal agreed at a full buyer's squad
  // waits for a free place (`place`, its order in the queue, and `share` on a loan) until it completes or closes squad-full.
  // WM-311: a purchase waits for the money, asking the seller (`ask`) or with the seller agreed (`held`).
  waiting?: { wageK: number; years: number; place?: number; share?: LoanShare; money?: 'ask' | 'held' }
  held?: true                          // WM-311: the seller agreed to wait for the money of this purchase
}
/** WM-109, WM-111: the need an AI buyer's negotiation serves, kept in `hidden` (runtime-design §5.6, §10). */
export type MarketNeed =
  | { kind: 'role-minimum'; role: Role } | { kind: 'squad-minimum' } | { kind: 'upgrade'; starterId: CloneId } | { kind: 'renewal' }
  | { kind: 'bench'; cloneId: CloneId }    // need (4), another club's surplus clone that beats the club's bench cover
  | { kind: 'replacement'; role: Role }     // need (0), a seller's replacement for a clone whose sale would break a WM-41 minimum
  // WM-253: next season's place of the starter, the slot of the lowest next-season value; `strengthen` when
  // the starter stays, one a season
  | { kind: 'pre-contract'; starterId: CloneId; strengthen?: true }
  // WM-275: a loan need, a starter's slot (null for bench cover); `role` for need (3) depth, absent for needs (1) and (2)
  | { kind: 'loan'; starterId: CloneId | null; role?: Role }
  | { kind: 'bargain'; cloneId: CloneId }    // need (5), a listed clone priced as a bargain, WM-310
/** The window's negotiations, ascending id (WM-91: each window day steps them oldest first). */
export interface MarketState { negotiations: Negotiation[]; nextNegotiationId: number }

/** A user without a club (WM-135, runtime-design §19.4): the league of the last club managed and the open job offers. */
export interface NoClub { league: LeagueId; offers: JobOffer[] }
/** WM-134: a Liga Secunda club's offer to the user; it stays open until accepted or declined. WM-285 adds a bench offer. */
export interface JobOffer { offerId: number; clubId: ClubId; bench?: true }

// Season history (runtime-design §5.7, §9.14).
export interface History {
  seasons: SeasonRecord[]
  lastRollover: { season: Season; retired: RetiredClone[] } | null   // the season just ended and its retirements
  retired: Record<CloneId, CloneRecord>                              // every retired clone of the career, never changed (WM-148)
  retiredCoaches: CoachRecord[]                                      // every retired coach clone and user's manager, in retirement order, never changed (WM-238)
  sackings?: SackingRecord[]                                         // WM-286: every sacking, in order
  cupGoals?: Record<number, Record<CloneId, number>>                 // by cup competition: the goals each clone scored in finished seasons counted since this field exists; absent in a save from an older version
}
export interface SeasonRecord {
  season: Season
  table: { clubId: ClubId; points: number; goalDifference: number; goalsFor: number }[]   // final order (WM-35)
  topScorers: { cloneId: CloneId; dnaId: DnaId; clubId: ClubId | null; goals: number }[]  // every clone tied on top (GQ-8)
  userClubId: ClubId | null   // null for a season the user ended without a club (WM-135)
  cups?: { cup: CupId; winnerId: ClubId }[]   // WM-131: the winner of each of the season's cups; absent in a one-league world
  champions?: ClubId[]   // each division's champion by DivisionId; absent in a season recorded by an older version
  finances: { clubId: ClubId; ledger: Ledger; budgetK: number; popularity: number }[]   // every club's money and popularity at the season's end 
  tables?: [clubId: ClubId, points: number, goalDifference: number, goalsFor: number][][]   // by DivisionId, final order; absent in a season recorded by an older version
  scorers?: { competition: Competition; goals: number; best: { cloneId: CloneId; clubId: ClubId | null }[] }[]   // every clone tied on top of each division and cup, competitions without a goal left out; absent in a season recorded by an older version
}
export interface RetiredClone { cloneId: CloneId; dnaId: DnaId; clubId: ClubId | null; age: number; returnsSeason: Season }
/** What the career keeps of a retired clone (WM-148): no stars, rating or stature. */
export interface CloneRecord {
  cloneId: CloneId; dnaId: DnaId; name: CloneName; birthSeason: Season; retiredSeason: Season
  seasons: SeasonRow[]; trophies: TrophyRow[]
}

/** What the career keeps of a retired coach clone or user's manager (WM-238): no stars and no attribute; `user` for the user's manager. */
export interface CoachRecord {
  dnaId: DnaId; name: CloneName; birthSeason: Season; retiredSeason: Season; user: boolean
  seasons: CoachSeasonRow[]; trophies: TrophyRow[]
}

/** createCareer's options (runtime-design §8.1, §19.5): the 20-club fixture, or the four-league world with the user's league and the Almanac's clubs.json; `redraws` counts each league's Redraws at New Career (WM-125). */
export type CareerOptions =
  | ({ seed: string; userClubId: ClubId } & UserCoachOptions & TestCareerOptions)
  | ({ seed: string; league: LeagueId; userClubId: ClubId; clubs: AlmanacClubs; redraws?: readonly number[]; size?: WorldSize } & UserCoachOptions & TestCareerOptions)
/**
 * what only a test sets when it creates a career; the game never passes it, and no save, save import or address carries it.
 * `boardKeepsUser`: the user's board never sacks him (WM-282's in-season check and WM-283's review skip his club), every other board
 * rule running as in play; kept on the session, never saved.
 */
export interface TestCareerOptions { boardKeepsUser?: boolean }
/** WM-248: a world's size, the WM-124 areas its leagues play in, 2 to 4 in ascending order, and whether every league keeps its Liga Secunda. */
export interface WorldSize { areas: readonly number[]; secunda: boolean }
/**
 * WM-233: the pack coach the user chooses, any of the pack, and the first name he types; with no first name the first offered one.
 * `almanac`, the almanac the pack was read from, which the world records.
 */
export interface UserCoachOptions { coach: number; firstName?: string; almanac?: AlmanacRecord }
export type CareerError = 'unknown-club' | 'unknown-league' | 'unknown-coach' | 'invalid-first-name'

/** The engine-owned session: never serialized as a whole; Derived is rebuilt at load and at each development point. */
export interface Session {
  pack: PackIndex
  world: World
  derived: Derived
  journal: Command[]   // accepted commands since career start (§8.4)
  version: number      // increments on every accepted command
  /** The four-league world: each club's WM-144 candidates, which `redraw-squad` draws the user's ex-players from and WM-97's `past` reads; absent in the fixture. */
  exPlayers?: ReadonlyMap<ClubId, readonly DnaId[]>
  /**
   * The balance harness only: its match observer (WM-163, WM-167, WM-182, WM-183, WM-186, WM-197), the user's club under the whole AI
   * rule (WM-114), and one club that plays fixed sliders in every match (the slider mode, WM-58). For tests: `answerU`, the
   * uniform draw of an AI seller's fee answer to negotiation n (WM-93), and `taste`, the clone's taste draw of its talks (WM-97), in
   * place of the seeded ones when they give one.
   */
  harness?: { observer?: MatchObserver; userAi?: boolean; tactics?: { clubId: ClubId; tactics: Tactics }; answerU?: (n: Negotiation) => number | undefined; taste?: (n: Negotiation) => number | undefined }
  /** the match the user follows, while it is open; never saved, rebuilt by replaying the journal (runtime-design §9.15). */
  match?: OpenMatch
  /** the followed match that last ended, so the chronicle reads its last minute; never saved, replaced by the next one. */
  ended?: OpenMatch
  /**
   * the friendly day the user played or simulated: its matches at kick-off on a copy of the world and the derived values as they
   * stood then, so that each can be watched until the day ends; never saved, rebuilt by replaying the journal, dropped as the day ends.
   */
  watchable?: { season: number; day: number; contexts: MatchContext[] }
  /**
   * the last date's matches whose report the game opens (the user's division's league fixtures, his cup match, his friendly
   * followed), each recorded from kick-off with the result it stored (report.ts); never saved, rebuilt by replaying the journal,
   * replaced as the next date is played.
   */
  records?: MatchRecord[]
  /**
   * the reports of the user's club's matches of this season, kept past their date and saved in the envelope (runtime-design
   * §13.1); each `data` is the `match-record` view's JSON, gzipped and base64-encoded by the host, opaque to the engine. Dropped at
   * the first season change.
   */
  reports?: KeptReport[]
  /**
   * the records of the date just played that the host has yet to pack into `reports`, pushed by `keepRecord` while `keepOwn`
   * is set; never saved, emptied by `takePacking` (queries.ts).
   */
  packing?: MatchRecord[]
  /** the host sets it so the engine keeps the user's club's matches for `packing`; never saved. */
  keepOwn?: true
  /** createCareer's `boardKeepsUser`, which only tests pass: his board never sacks the user; never saved. */
  boardKeepsUser?: true
  /**
   * WM-259: set by applyCommand while it runs a command marked autopilot, which leaves all three parts of WM-257 to the
   * user's manager, lets the day's and matchday's talks answer for his club and passes the decisions the manager answers; never saved.
   */
  autopilot?: true
}

/** a kept match report: its season, competition and fixture, and the `match-record` view's JSON gzipped as base64 text. */
export interface KeptReport { season: Season; competition: Competition; fixture: FixtureIndex; data: string }
/**
 * Runtime-design §7.2: the open followed match: the matchday's steps suspended at its kick-off, the match, the date's other
 * matches played to their end, and the matchday it belongs to. `watch`, another club's friendly watched, which takes no command
 * of the user's but the exit.
 */
export interface OpenMatch { steps: Generator<FollowPoint, EngineEvent[] | MatchdayEnd, void>; f: FollowedMatch; others: MatchState[]; matchday: number; watch?: true }

/** The youth draft (WM-38): the reverse final table, the round and pick on the clock, the undrafted prospects by id. */
export interface YouthDraftState { order: ClubId[]; round: number; pick: number; prospects: CloneId[] }
export type SeasonEndStage = { name: 'summary' } | { name: 'youth-draft'; draft: YouthDraftState }

// The career calendar (runtime-design §7.1).
export type Phase =
  | { kind: 'draft'; draft: DraftState }        // season-1 draft by role, the user picks on its turns (WM-16)
  | { kind: 'summer-window'; day: number }      // 1…21, the last the deadline day (WM-91)
  | { kind: 'matchday'; next: number }          // ready to play matchday `next`
  | { kind: 'cup-day'; date: number }           // WM-262: the day of the user's cup match, the cup date after its league matchday (39 for the continental finals)
  | { kind: 'winter-window'; day: number }      // 1…10, after matchday 19 (WM-91)
  | { kind: 'season-end'; stage: SeasonEndStage }

export type SquadProblem = { code: 'squad-size'; count: number } | { code: 'role-minimum'; role: Role; count: number }   // WM-41
export type Decision =                          // derived from state, never stored (§7.3)
  | { kind: 'draft-pick'; round: number; role: Role; pick: number }   // round from 0, its role, the pick within the round from 0 (WM-16)
  | { kind: 'lineup-invalid'; problems: LineupProblem[] }
  | { kind: 'squad-illegal'; problems: SquadProblem[] }
  | { kind: 'youth-pick'; round: number; pick: number }
  | { kind: 'job-offer'; offerId: number }       // WM-134, WM-135: one per open offer
  | { kind: 'negotiation-reply'; negotiationId: number }   // WM-92, GQ-9: one per negotiation waiting for the user, oldest first
  | { kind: 'purchases-over-budget'; negotiationIds: number[] }   // WM-311: the user's purchases waiting for money, one for the group
  | { kind: 'wait-request'; negotiationId: number }   // WM-311: an AI buyer's purchase of the user's clone asks him to wait for the money
  | { kind: 'choose-coach' }                     // WM-233: the user's manager retired; the season waits for the next
  | { kind: 'squad-short'; role: Role; short: number }   // WM-185: the user signs a free agent of `role`, `short` places to fill
  | { kind: 'sale-order'; matchdaysLeft: number; cloneIds: CloneId[] }   // WM-241: the user picks the clone the Accord sells, by value

export type Command =                           // runtime-design §8.2; later milestones add theirs
  | { type: 'draft-pick'; cloneId: CloneId }
  | { type: 'auto-draft-pick' }
  | { type: 'auto-complete-draft' }
  | { type: 'redraw-squad' }                      // WM-220: the user's 18 drawn again, before his first pick
  | { type: 'set-lineup'; lineup: Lineup }
  | { type: 'auto-pick-lineup'; rotation: boolean; policy?: LineupPolicy }   // WM-313: a policy given is stored with the career, as delegate's lineup part does
  | { type: 'set-formation'; formation: FormationId }   // WM-24: the user's formation, his eleven carried onto its slots
  | { type: 'set-tactics'; tactics: Tactics }
  | { type: 'play-matchday'; autopilot?: AutopilotMark }
  | { type: 'play-cup-day'; autopilot?: AutopilotMark }
  | { type: 'advance-window-day'; autopilot?: AutopilotMark }
  | { type: 'play-friendly' }                     // WM-218: today's friendlies, the user's among them, simulated to their results 
  | { type: 'continue' }                          // season-end summary → rollover, intake, youth draft 
  | { type: 'draft-youth'; cloneId: CloneId }
  | { type: 'auto-draft-youth'; autopilot?: AutopilotMark }
  | { type: 'accept-offer'; offerId: number }     // WM-134, WM-135 
  | { type: 'decline-offer'; offerId: number }
  | { type: 'release-clone'; cloneId: CloneId }   // on a window day, WM-41 (GQ-2), cost WM-88
  | { type: 'end-loan'; cloneId: CloneId }        // WM-270, WM-87: the borrower ends a loan early, paying the owner the matchdays left
  | { type: 'set-listed'; cloneId: CloneId; listed: boolean; askingK?: number }   // WM-95: the user's transfer list, in any phase with a club; WM-310: askingK sets or changes the asking price; absent keeps it or gives his market value
  // WM-92…WM-99: a purchase opens with a fee, a free-agent signing and a renewal with a wage and a length
  // WM-253: `preContract` opens a pre-contract with another club's clone in his last season, with a wage and a length
  // WM-271: `loanShare` opens a loan with the borrower's share of the wage; `set-loan-listed` is the user's loan list
  | { type: 'open-negotiation'; cloneId: CloneId; feeK?: number; wageK?: number; years?: number; preContract?: boolean; loanShare?: number }
  | { type: 'counter'; negotiationId: number; feeK?: number; wageK?: number; years?: number; loanShare?: number }   // a fee in the fee stage, a wage and length in terms, a loan share in a loan
  | { type: 'set-loan-listed'; cloneId: CloneId; listed: boolean }
  | { type: 'set-not-for-sale'; cloneId: CloneId; marked: boolean }   // WM-95: marks or unmarks the user's clone Not for sale
  | { type: 'accept'; negotiationId: number; wait?: boolean }      // the other party's last counter; WM-311: wait asks the seller to wait for the money
  | { type: 'walk-away'; negotiationId: number }
  | { type: 'settle-purchases'; buy: number[]; wait: number[] }   // WM-311: the user's purchases over the budget
  | { type: 'answer-wait'; negotiationId: number; yes: boolean }   // WM-311: the user as seller answers an AI buyer's wait request
  | { type: 'choose-coach'; coachId: number; firstName?: string }   // WM-233: the next manager, after the user's retired
  // WM-160, WM-161: the followed match
  | { type: 'open-match' }                        // the date's other matches played, the user's at kick-off
  | { type: 'advance-match'; toMinute: number }   // to the end of that minute and its added minutes, or to the next stop
  | { type: 'stop-match' }                        // a stop at the current minute
  | { type: 'substitute'; outId: CloneId; inId: CloneId | null }   // at a stop; inId null: an injured clone's side plays short
  | { type: 'withdraw-substitution'; inId: CloneId }   // at a stop, a change called and not yet made, named by its substitute
  | { type: 'take-back-change'; cloneId: CloneId }   // at a stop, a change made at once there, named by its substitute or the clone played short
  | { type: 'set-match-lineup'; formation: FormationId; slots?: Slot[] }   // at a stop, the user's formation and each place's slot, from the next minute
  | { type: 'finish-match' }                      // the rest with no stops, as result only
  | { type: 'finish-half' }                       // the rest of the first half as a simulated match plays it, then the half-time stop
  | { type: 'watch-friendly'; index: number }     // another club's friendly of today (its place in the season's list), after the user's, from its kick-off
  // WM-173, WM-185: the user's set-piece takers and emergency signings
  | { type: 'set-takers'; takers: Takers }
  | { type: 'delegate'; part: DelegationPart; on: boolean; policy?: LineupPolicy }   // WM-257: a part left to the user's manager, or taken back; WM-313: the lineup policy with the lineup part on
  | { type: 'simulation-start'; parts: DelegationPart[]; policy?: LineupPolicy }   // WM-259: a Simulate-to run leaves these parts to the manager for the run alone; WM-313: its policy
  | { type: 'simulation-end' }                               // WM-259: gives the user's choices back and ends the run
  | { type: 'sign-emergency'; cloneId: CloneId }  // a free agent of the missing role, at its demand and with no fee
  | { type: 'auto-sign-emergency' }               // WM-185's choice for one place
  | { type: 'choose-forced-sale'; cloneId: CloneId }   // WM-241: the clone the Accord sells if the order runs out
export type RejectionCode =
  | 'invalid-command' | 'wrong-phase' | 'lineup-invalid' | 'invalid-tactics'
  | 'not-in-round' | 'not-your-turn' | 'squad-illegal' | 'not-a-prospect'
  | 'no-club' | 'unknown-offer' | 'pending-decisions'   // (runtime-design §19.5, GQ-9)
  | 'release-not-allowed'                                // GQ-2
  | 'window-closed' | 'deadline' | 'unknown-negotiation' | 'negotiation-closed' | 'unknown-clone' | 'own-clone' | 'academy' | 'clone-in-talks'
  | 'renewal-ended'                                    // a renewal that ended without agreement, again in the same window (WM-98)
  | 'pre-contract-closed' | 'not-expiring' | 'pre-contract-ended' | 'free-in-summer'   // WM-253: outside the period, a clone not in his last season, a pair whose talks ended
  | 'lent-this-season' | 'negotiation-limit' | 'invalid-amount' | 'invalid-length' | 'budget-negative' | 'insufficient-budget'   // WM-99's reasons in its order, with not-your-turn; seller-minimum gone
  | 'not-loanable' | 'on-loan' | 'not-on-loan-here'     // WM-271: a loan of a free agent, or of a clone on loan; a clone not at the user's club on loan
  | 'unknown-coach' | 'coach-alive' | 'invalid-first-name'   // choose-coach (WM-14, WM-233)
  | 'just-retired'   // choose-coach of a coach a clone of whom retired at the season's end just passed (WM-233)
  | 'match-open' | 'no-open-match' | 'minute-behind' | 'minute-past-end' | 'not-in-a-stop' | 'substitution-invalid'
  | 'match-lineup-invalid'
  | 'withdrawal-invalid'
  | 'take-back-invalid'
  | 'already-stopped' | 'injury-waits'                   // a stop-match during a stop; an advance while an injury stop waits
  | 'takers-invalid' | 'squad-short' | 'not-a-free-agent' | 'not-missing-role'   // set-takers; the matchday waits for a signing; sign-emergency
  | 'no-sale-order' | 'not-for-sale'                    // choose-forced-sale without an order, or a clone the order cannot sell (WM-241)
  | 'not-your-clone'                                     // set-listed for a clone outside the user's club (WM-95)
  | 'own-friendly-first' | 'not-watchable' | 'watch-only'   // watch-friendly before the user's friendly, or of no friendly to watch; a change while watching
  | 'delegated'                                          // WM-257: a change to a part the user left to his manager
export interface Rejection { code: RejectionCode; cloneId?: CloneId; problems?: (LineupProblem | SquadProblem)[] }
export type CommandResult = { ok: true; events: EngineEvent[] } | { ok: false; rejection: Rejection }
/** `{ matchday }` stops with that league matchday next to play, before it is played. */
export type SimulateTarget = 'next-window' | 'window-end' | 'season-end' | 'next-decision' | { matchday: number }
export type StopReason = 'decision' | 'target-reached' | 'end' | 'match'   // 'match', Next decision before a match of the user's club

/** WM-18's 25 formations (DEC-86), in `WM18.formations`' order. */
export type FormationId =
  | '4-4-2' | '4-3-3' | '4-2-3-1' | '4-1-2-1-2' | '3-5-2' | '5-3-2'
  | '4-4-1-1' | '4-1-4-1' | '4-5-1' | '4-3-1-2' | '4-3-2-1' | '4-2-2-2' | '4-6-0'
  | '3-4-3' | '3-4-2-1' | '3-4-1-2' | '3-3-1-3' | '5-4-1' | '2-3-5' | '3-2-2-3' | '2-3-2-3' | '4-2-4'
  | '1-3-3-3' | '1-3-3-1-2' | '1-2-5-2'
/**
 * starters[i] plays the formation's slot i; WM-194: the user's ordered captains, up to 3 distinct starters, the first on the pitch
 * wearing the armband. WM-180: the user's named bench, 7 clones or
 * as many as the club can name; absent, the match names the WM-180 bench at kick-off (AI clubs always).
 */
export interface Lineup { formation: FormationId; starters: CloneId[]; captains?: CloneId[]; bench?: CloneId[] }
export type SliderLevel = 1 | 2 | 3 | 4 | 5
export interface Tactics {
  tempo: SliderLevel; width: SliderLevel; pressing: SliderLevel; lineHeight: SliderLevel; passingStyle: SliderLevel
  /** WM-300: the side's mentality, 1 very defensive … 5 very attacking, 3 neutral. */
  mentality: SliderLevel
}   // WM-53; passingStyle 1 short … 5 direct (WM-207)
export type LineupProblem =
  | { code: 'size'; count: number }
  | { code: 'formation'; formation: string }
  | { code: 'not-in-club' | 'duplicate' | 'injured' | 'suspended' | 'academy'; cloneId: CloneId; slotIndex: number }
  | { code: 'captain'; cloneId: CloneId }   // WM-194: a listed captain is not one of the starters, or is listed twice
  | { code: 'bench-size'; count: number }   // WM-180: a named bench of other than 7, or than every clone the club can name below 7
  | { code: 'bench'; reason: BenchReason; cloneId: CloneId; benchIndex: number }   // WM-180: a named bench clone that cannot sit there
/** WM-180: why a clone cannot sit on the named bench. */
export type BenchReason = 'not-in-club' | 'duplicate' | 'starter' | 'academy' | 'injured' | 'suspended'
export interface LeagueMeans { offence: number; resistance: number }
export type SliderMeans = Record<'tempo' | 'width' | 'pressing' | 'lineHeight', number>

export interface Fixture { index: FixtureIndex; matchday: number; homeId: ClubId; awayId: ClubId }
export interface MatchResult {
  fixture: FixtureIndex
  homeGoals: number
  awayGoals: number
  scorers: { side: 'home' | 'away'; cloneId: CloneId | null; penalty?: true; ownBy?: CloneId }[]   // in order of the goals; null: own goal (WM-28); penalty: from the spot; ownBy, an own goal's author
  goalMinutes: { minute: number; plus: number }[]                 // beside scorers; plus numbers an added minute (WM-181)
  injuries: { side: 'home' | 'away'; cloneId: CloneId; matchdays: number; minute: number; plus: number }[]   // WM-178
  ratings: { home: number[]; away: number[] }                     // starters in lineup order, then substitutes in order of entry (WM-68)
  lineups: { home: Lineup; away: Lineup }
  substitutions: { side: 'home' | 'away'; outId: CloneId; inId: CloneId; minute: number; plus: number }[]   // WM-161
  cards: { side: 'home' | 'away'; cloneId: CloneId; kind: 'yellow' | 'second-yellow' | 'red'; minute: number; plus: number }[]   // WM-169
  added: [number, number]                                         // each half's added time (WM-181)
  shootout: boolean                                               // a tie settled on penalties (WM-131, DEC-56; drawn)
  referee?: CloneName                                             // WM-236: the match's referee; absent in a world with none
}
export interface SeasonState {
  season: Season
  divisions: DivisionSeason[]             // one per division of the world, by DivisionId (runtime-design §19.1)
  trainingInjuries: { matchday: number; cloneId: CloneId; matchdays: number }[]   // WM-30, every division's clones
  friendlies?: Friendly[]                 // WM-214, WM-218: every club's summer friendlies by day, drawn when the window opens; a friendly's fixture index is its place; absent in a one-league world
  friendlyXp?: Record<CloneId, number>    // WM-219: the friendlies' WM-69 experience, converted with the next matchday's
  cupDay?: { xp: Record<CloneId, number> }   // WM-262: on a cup day, Sunday's WM-69 experience, converted at the close; absent on any other phase
  cups?: CupState[]                       // WM-131: the season's six cups, competitions 8–13 in order, opened at matchday 1; absent in a one-league world
}
/** A cup (runtime-design §19.1): competition 8 + league for a league cup, 12 Calix Victorum, 13 Calix Bellatorum. */
export type CupId = { kind: 'league'; league: LeagueId } | { kind: 'continental'; cup: 0 | 1 }
/** A knockout tie's result (WM-131): extra time when level after 90 minutes, the penalty draw's winner when level after 120. */
export interface CupResult extends MatchResult { extraTime: boolean; penaltiesWinner?: ClubId }
export interface CupTie { homeId: ClubId; awayId: ClubId; neutral: boolean; result: CupResult | null }
/** A knockout round: the league matchday its date follows (WM-136) and its ties, drawn when the date is played. */
export interface CupRound { date: number; ties: CupTie[] }
/** A continental group (WM-131): its four clubs in their drawn positions and the 12 results of its fixtures (cupGroupFixtures). */
export interface CupGroup { clubIds: ClubId[]; results: (MatchResult | null)[] }
export interface CupState {
  cup: CupId
  rounds: CupRound[]                      // draws and results, appended as the dates are played
  groups?: CupGroup[]                     // continental: two groups of four
}
/** WM-214, WM-218: one summer friendly: its window day, the two clubs, the home side first, and, once played, its result. */
export interface Friendly { day: number; homeId: ClubId; awayId: ClubId; result: MatchResult | null }
/** One division's season: its fixtures, results and the means its matches are measured against, on its own 20 clubs. */
export interface DivisionSeason {
  positions: ClubId[]                     // WM-34 positions 0–19 after the seeded shuffle; fixtures derive from it
  results: (MatchResult | null)[]         // indexed by FixtureIndex
  leagueMeans: LeagueMeans | null         // WM-17 strength means of the division's clubs, fixed when matchday 1 starts
  sliderMeans: SliderMeans | null         // WM-54 slider means of the division's clubs, fixed when matchday 1 starts
  popularityStart?: number                // WM-104: the mean popularity of the division's clubs when its season was drawn; absent in a season drawn before the re-centre
}
export interface StandingRow {
  clubId: ClubId; played: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; points: number
}
