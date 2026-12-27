// The worker protocol (runtime-design §11, DEC-13): the messages between the UI and the engine's worker. The UI imports this file
// and client.ts only; it holds types and constants, and takes from the engine its types alone (P3, DEC-14).
import type {
  AlmanacRecord, BoardReviewView, CareerView, CloneId, CoachListView, Command, EventView, LegendCareerView, LineupView, ManagerNameView, PhaseView, Query, QueryView, SimulateTarget,
  StandingsView, StopReason, TakerListView, UserBoardView, UserSackingView, WorldDrawView, WorldSizeView, WorldSizesView,
} from '@football-reborn/engine'

/** The engine's types the UI needs, so the UI reaches the engine through this file alone (runtime-design §2, §3). */
export type {
  ClubId, CloneNameView, ClubListView, ClubRowView, CoachRowView, Decision, DraftPickView, DraftPicksView, DraftView, DrawClubView, ManagerView, Role, SquadView,
  CategoryView, CloneCardView, CloneRowView, Slot, SquadFilter, SquadSort, SquadSortKey, VisibleCategory,
  FormationId, Level, Lineup, LineupProblem, LineupStarterView, LineupView, SlotCandidatesView, SliderLevel, Tactics,
  ProbableLineupView,   // the pre-match's opponent
  ClubKitsView,   // a club's home and away kits
  FriendliesView, UserFriendlyView,   // a club's friendlies and the user's on Home
} from '@football-reborn/engine'
/** The three lists of WM-173, in the order the lineup view gives them. */
export type TakerKind = TakerListView['kind']
export type TakerList = TakerListView
/** WM-257: a part of the user's club he may leave to his manager: the lineup, the captains and takers, or the tactics. */
export type DelegationPart = keyof LineupView['delegation']
/** the League tabs', the result screen's and the Season complete screen's views. */
export type { FixtureRowView, FixturesView, FriendlyResultView, MatchdayResultView, CupDayResultView, MatchResultView, ResultFixtureView, ScorerRowView, ScorersView, SeasonSummaryView, StandingRowView, StandingsView } from '@football-reborn/engine'
/** the season end's views. */
export type { FinancesView, HistoryView, RetirementsView, SeasonClubView, SquadProblem, YouthDraftView } from '@football-reborn/engine'
/** the followed match's view. */
export type {
  MatchEventView, MatchKitView, MatchLookView, MatchMinuteView, MatchNameView, MatchRecordView, MatchSideSheetView, MatchStopView, OtherMatchView, StopCloneView,
} from '@football-reborn/engine'
/** the Cups pane's view, the result screen's cup date and Home's next cup date. */
export type { CupId, CupMatchView, CupResultView, CupStageName, CupView, GoalView, NextCupView } from '@football-reborn/engine'
/** the Home's news. */
export type {
  AnswerView, MatchReportView, NewsClubView, NewsMissingView, NewsResultView, NewspaperView, NegotiationView, OwnDealView, RumourView, TransferItemView, TransfersView,
  LineupFillView,   // the Home's lineup fills
  NewsClubNameView, NewsDivisionRowView, NewsIssueView, NewsItemView, NewspaperArchiveView, NewspaperIssueView, RenewalPromptView, TopScorerView,
} from '@football-reborn/engine'
/** the Market tab's views. */
export type { MarketCountersView, MarketFilter, MarketTalksView, MarketView, MarketWindowView, NegotiationsView, ReleaseView, TalksMarkView } from '@football-reborn/engine'
/** the Market tab's Finances pane and its Contracts. */
export type { ContractRowView, ContractsView, FinancesLastView, LedgerView } from '@football-reborn/engine'
/** WM-270, WM-275: the user's club's loans in and out. */
export type { LoanRowView, LoansView } from '@football-reborn/engine'
/** WM-274, WM-275: how a clone the user listed for loan stands with the AI clubs. */
export type { LoanStandingKind, LoanStandingView } from '@football-reborn/engine'
/** the two Almanacs' views. */
export type { LegendCareerView, LegendCloneView, LegendCoachCloneView, LegendCoachView, LegendListView, LegendPageView, LegendPlayerView, LegendSpellView, LegendView, LegendWho, RetiredCloneView, WorldAlmanacView } from '@football-reborn/engine'
export type { CoachAlmanacView, RetiredCoachView } from '@football-reborn/engine'
export type { ClubManagerView, ManagerCardView, ManagerRecordView, ManagersView, RefereeCardView, RefereeMatchView } from '@football-reborn/engine'
// the board's objectives, terms and sacking reasons, which the board's words read
export type { BoardTerms, CupObjective, ObjectiveLevel, SackReason } from '@football-reborn/engine'
export type { AlmanacRecord, BoardReviewView, CareerView, CloneId, CoachListView, Command, EventView, ManagerNameView, PhaseView, Query, QueryView, SimulateTarget, StopReason, UserBoardView, UserSackingView, WorldDrawView }
export type { SizeAreaView, SizeNeedView, WorldSizeRowView, WorldSizeView, WorldSizesView } from '@football-reborn/engine'
export type { Moment, MomentKind } from '@football-reborn/engine'   // the season's moments of the user's club

export const PROTOCOL_VERSION = 1
/** The longest seed `new-career` takes (§11.4). */
export const MAX_SEED_LENGTH = 64
/** the longest GitHub repository name (`owner/name`) `use-almanac` takes. */
export const MAX_REPO_LENGTH = 140
/** the longest name of an opened file `open-almanac` takes. */
export const MAX_FILE_NAME_LENGTH = 200
/** the GitHub topic a community DNA bank carries to be listed on page 140; page 140's (i) names it. */
export const ALMANAC_TOPIC = 'open-football-almanac'
/** The most seasons a `bench` request plays. */
export const MAX_BENCH_SEASONS = 30
/** The most leagues a `redraws` list counts, and the most Redraws of one league. */
export const MAX_REDRAW_LEAGUES = 4
export const MAX_REDRAWS = 9999
/** The longest first name of the user's manager `new-career` takes, in characters (WM-233); the engine checks the rest. */
export const MAX_FIRST_NAME_LENGTH = 20
/** a saved career's id, as the store gives it (`career-<n>`); the longest the decoder takes. */
export const MAX_CAREER_ID_LENGTH = 24
/** The most starters `set-lineup` may carry; the engine reports any count but 11 as a lineup problem. */
export const MAX_STARTERS = 32
/** WM-34: the league matchdays of a season; a wage is paid on each (WM-83), so a wage a season is the wage a matchday × 38. */
export const MATCHDAYS = 38
/** WM-136: the league matchdays a cup date follows: the league cups' six rounds, the continental groups' six dates, semi-finals and final. */
export const CUP_DATES = { leagueCup: [2, 6, 11, 17, 24, 38], groups: [3, 5, 8, 10, 13, 15], semiFinals: 28, final: 39 } as const
/** WM-99: the wage a negotiation command takes, in k a matchday, and the contract's length in years. */
export const WAGE_K = { min: 3, max: 1000000 } as const
export const CONTRACT_YEARS = { min: 1, max: 5 } as const
/**
 * WM-97: the clone's ask for an offered length, in whole k a matchday, as the engine's `lengthAsk`: 5% a season off the
 * preferred length, or 6% less a season beyond it when the preferred length is 2 or less and the offer is longer, at most 12%,
 * at least WM-96's minimum (WM99.wage.min). The UI reads this file alone (P3), so the formula is kept here and held equal to the
 * engine's by game/test/wage.test.ts.
 */
export const lengthAsk = (demandK: number, years: number, preferred: number): number => {
  const factor = preferred <= 2 && years > preferred
    ? 1 - Math.min(12, 6 * (years - preferred)) / 100
    : 1 + 0.05 * Math.abs(years - preferred)
  return Math.max(WAGE_K.min, Math.round(demandK * factor))
}
/** WM-91: the days of each window; the last is the deadline day. */
export const WINDOW_DAYS = { summer: 21, winter: 10 } as const
/** WM-214, DEC-69: the competition of the summer friendlies, after the six cups; a friendly's match view has matchday 0. */
export const FRIENDLY_COMPETITION = 14
/** WM-91: the league matchday after which the winter window opens. */
export const WINTER_AFTER_MATCHDAY = 19
/** WM-41: the eligible squad's size and each role's minimum, as the engine's WM41 holds them (22 to 32). */
export const WM41 = { min: 22, max: 32, roleMin: { P: 2, D: 6, M: 6, F: 4 } } as const
/** WM-39: the age from which a clone is eligible (another club's clone may be asked on loan from it, WM-274), as the engine's WM39
 *  holds it. */
export const ELIGIBLE_AGE = 16
/** WM-92: the most open purchase and free-agent negotiations the user's club holds at once. */
export const OPEN_NEGOTIATIONS_MAX = 12
/** WM-99: the fee a negotiation command takes, in k. */
export const FEE_K = { min: 1, max: 1000000 } as const
/** WM-270: the shares of a loanee's wage a borrower may pay, in percent. */
export const LOAN_SHARES = [0, 25, 50, 75, 100] as const

/** A command's body: the engine's Command, the followed-match commands of runtime-design §8.2 included. */
export type CommandBody = Command

/**
 * The session's requests and New Career's before a career exists: the pack's coaches, the first name offered for a coach's clone on
 * a seed, the world a seed draws. Then the save requests, `legend-career` and `end-career` (§11.1).
 */
export type SessionRequest =
  | { type: 'pack-status' }
  // WM-233: the user's manager, any coach of the pack; `league` plays the four-league world with the user in that league, `redraws`
  // the Redraws of each league at New Career (WM-125)
  | { type: 'new-career'; clubId: number; seed: string | null; coachId: number; firstName?: string; league?: number; redraws?: number[] }
  | { type: 'simulate-to'; target: SimulateTarget }
  | { type: 'coaches'; seed: string }
  | { type: 'manager-name'; seed: string; coachId: number; n: number }
  | { type: 'world-draw'; seed: string; redraws?: number[] }
  // the bench page's run, a career of the four-league world on `seed` played `seasons` seasons by WM-114's user policy
  | { type: 'bench'; seed: string; seasons: number }
  // §4.5: one legend's real career, read from the one almanac block that holds it
  | { type: 'legend-career'; dnaId: number }
  // the draft's Restart; the host drops the career it holds and its window day computed ahead, and deletes its save
  | { type: 'end-career' }
  // WM-248: New Career's world sizes for the almanac in force, and the size the next draw and career take
  | { type: 'world-sizes'; size?: WorldSizeView }   // `size`: the rows of its league count on its areas, the size in force unchanged
  | { type: 'use-size'; size: WorldSizeView }
  // runtime-design §13.4: the saved careers, the last saved first; a career resumed from its save; a career's save deleted; the
  // career saved and dropped for the start screen; the career saved now (the app going to the background)
  | { type: 'list-careers' }
  // `download` when the player agreed to download the career's DNA bank, which this device does not hold
  | { type: 'resume-career'; careerId: string; download?: boolean }
  | { type: 'delete-career'; careerId: string }
  | { type: 'to-start' }
  | { type: 'save' }
  // export a stored career as a.frsave file (the snapshot's gzip bytes as stored); check an imported file's bytes and stage them in
  // memory; import the staged bytes as a new career; drop the staging
  | { type: 'export-career'; careerId: string }
  | { type: 'check-import'; bytes: Uint8Array }
  | { type: 'import-career' }
  | { type: 'drop-import' }
  // New Career's list of almanacs, and the almanac chosen from it
  | { type: 'almanac-list' }
  // the banks the build carries (the official one, the local almanac in a build that serves one), read before the pack
  | { type: 'almanac-officials' }
  | { type: 'use-almanac'; almanac: AlmanacChoice }
  // an almanac opened from a file of the player's, plain or gzipped, checked, kept on the device and put in force; the almanacs
  // kept so; one deleted, which does nothing while a career plays on it
  | { type: 'open-almanac'; file: Blob; name: string }
  | { type: 'almanac-files' }
  | { type: 'remove-almanac'; fingerprint: string }

/**
 * the almanac New Career plays on: the official one the build ships; a community almanac of GitHub's search, read at its latest
 * published release when chosen; the local almanac, one a developer serves from a folder of their own (LOCAL_ALMANAC_DIR); one
 * opened from a file and kept on the device, by its build's fingerprint.
 */
export type AlmanacChoice = { kind: 'official' } | { kind: 'github'; repo: string } | { kind: 'local' } | { kind: 'file'; fingerprint: string }

/**
 * one almanac of New Career's list: `repo` and `stars` for a community almanac of GitHub's search; `version`, the latest published
 * release's name or tag (the official almanac's from its pin; null when none could be read); `description`, the manifest's (the
 * official almanac's from its pin, a community one's at its release, else GitHub's description of the repository). `file`, for one
 * opened from a file: its fingerprint, when it was opened (an ISO time) and whether a saved career plays on it.
 */
export interface AlmanacEntryView {
  kind: 'official' | 'github' | 'local' | 'file'; name: string; repo: string | null; version: string | null; description: string; stars: number | null
  file?: { fingerprint: string; opened: string; used: boolean }
}
/**
 * New Career's list: the official almanac first, the local almanac in a build that serves one, then GitHub's search by stars less the
 * blocklist; `search` says whether the search answered (`ok`), found no network (`offline`) or was refused (`refused`, the rate
 * limit); `blocked` the search's repositories the blocklist left out; `unreleased` those left out for having no published release;
 * `chosen` the record of the almanac in force.
 */
export interface AlmanacListView {
  entries: AlmanacEntryView[]; search: 'ok' | 'offline' | 'refused'; blocked: number; unreleased: number; chosen: AlmanacRecord | null
}

export type Request =
  | { v: 1; id: number; kind: 'session'; body: SessionRequest }
  | { v: 1; id: number; kind: 'command'; body: CommandBody }
  | { v: 1; id: number; kind: 'query'; body: Query }
  | { v: 1; id: number; kind: 'cancel' }

/** a saved career as the start screen lists it, from its save's meta, with no world read. */
export interface SavedCareerView {
  careerId: string; clubId: number | null; clubName: string | null; coach: { firstName: string; dnaCode: string; generation: number } | null
  season: number; matchday: number; phase: string; day: number | null; savedAt: string
  /** the DNA bank the career plays on, which a resume loads; null when no save of the career could be read to say. */
  bank: CareerBankView | null
}
/**
 * a career's DNA bank: the official one the game ships, the local almanac of a build that serves one, a community one on GitHub, or
 * one opened from a file;
 * `version` its release's name or tag, null when it records none.
 */
export interface CareerBankView { kind: AlmanacEntryView['kind']; name: string; version: string | null }
/**
 * a resumed career: `fellBack` when its last save failed its checks and the one before was opened, shown once. `almanac`, the
 * record of the DNA bank the career now plays on, its own (runtime-design §13.7), and `bank` its kind and name, so New Career's
 * page 140 marks it in use. `start`, what the career was started with, so New Career's views (the coach's list, the drawn world)
 * are read again on its seed.
 */
export interface ResumedView {
  careerId: string; fellBack: boolean; almanac: AlmanacRecord | null; bank: CareerBankView
  start: { seed: string; coachId: number; clubId: number; firstName: string | null; league: number | null; redraws: number[] | null }
}

/**
 * What a request answers: `pack-status` the pack ready; `end-career` that no career is held; `coaches`, `manager-name` and
 * `world-draw` their view; `new-career` and a command the events and the career; `simulate-to` why it stopped and the career;
 * `cancel` whether a simulation was running; a query its view. `list-careers` the saved careers; `resume-career` the career and
 * what its load found; `delete-career` the deletion; `to-start` and `save` whether a save was written.
 */
export type ResultView =
  | { pack: 'ready' }
  | { events: EventView[]; career: CareerView; careerId?: string | null }   // new-career carries the career's saved id, null without a store
  | { careers: SavedCareerView[] }
  | { resumed: ResumedView; career: CareerView }
  | { deleted: true }
  | { saved: boolean }
  | { exported: { bytes: Uint8Array; career: SavedCareerView } }
  | { staged: Omit<SavedCareerView, 'careerId'> }   // the checked file's career, held in memory until import or drop
  | { imported: { careerId: string } }
  | { dropped: true }
  | { stop: StopReason | 'cancelled'; career: CareerView }
  | { cancelled: boolean }
  | { ended: true }
  | Exclude<QueryView, { kind: 'query-rejected' }>
  | CoachListView | ManagerNameView | WorldDrawView | WorldSizesView | LegendCareerView
  | BenchResult
  | { almanacs: AlmanacListView }   // `almanac-list`
  | { almanac: AlmanacRecord }      // `use-almanac`, the almanac now in force
  | { officials: AlmanacEntryView[] }   // `almanac-officials`, the banks the build carries
  | { almanac: AlmanacRecord; files: AlmanacEntryView[] }   // `open-almanac`, the almanac now in force and those opened from a file
  | { files: AlmanacEntryView[] }   // `almanac-files` and `remove-almanac`

/** The operations a `bench` request times, each in ms of the worker's clock (runtime-design §19.8). */
export type BenchOp =
  | 'create-career' | 'matchday' | 'friendly-day' | 'window-day' | 'summer-window' | 'winter-window' | 'rollover' | 'season' | 'save' | 'save-hold' | 'lookahead-copy'
/**
 * What `bench` answers: every sample of each operation; the pack's load when this request loaded it, else null; the heap after the
 * run where the runtime reports it; the career's save at the end, its envelope's JSON and its gzip, in bytes.
 */
export interface BenchResult {
  bench: { seed: string; seasons: number }
  packLoadMs: number | null
  ops: Record<BenchOp, number[]>
  heapBytes: number | null
  saveJsonBytes: number
  saveGzipBytes: number
}

/**
 * `protocol` a message the decoder refused (reason `version`, `unknown-type`, `shape`, `invalid-field`); `rejected` a request the
 * engine refused (reason a RejectionCode, a QueryRejectionCode, a CareerError, `no-session` or `unknown-career`); `pack` the
 * runtime pack (`unreadable`, `invalid`); `engine-fault` an exception inside the engine; `busy` a mutation while `simulate-to`
 * runs; `save` a saved career that could not be opened (the reason of runtime-design §13.6, SAVE_ERROR_REASONS); `almanac` a chosen
 * almanac refused.
 */
export type ProtocolErrorCode = 'protocol' | 'rejected' | 'pack' | 'engine-fault' | 'busy' | 'save' | 'almanac'
/** why a save could not be opened or written, in the order its checks run (runtime-design §13.6). */
export const SAVE_ERROR_REASONS = [
  'missing', 'store', 'oversized', 'truncated', 'garbled', 'too-large', 'format', 'future-version', 'gap', 'invalid-world', 'fingerprint',
] as const
export interface ProtocolError {
  code: ProtocolErrorCode
  reason: string
  details?: { cloneId?: number; problems?: unknown[]; message?: string }
}
/**
 * why a chosen almanac was refused (code `almanac`, its first problem in `details.message`): `unreachable` (no network, or GitHub
 * answered an error), `missing` (no committed build/almanac.json, or no such branch), `too-large` (over 100 MiB), `not-json`,
 * `format` (not a built almanac of format 1.x), `invalid` (a check of the contract fails), `local` (this build serves no local
 * almanac). An almanac too small for the four-league world is taken, and the game generates what its size lacks.
 */
// `changed`, a career's community bank whose build at the recorded commit no longer carries its fingerprint; `not-on-device`, a
// career's community bank this device does not hold, which a resume with `download` fetches; `no-file`, a bank opened from a file
// that this device does not hold; `not-kept`, an opened file the device could not store
export type AlmanacRefusal = 'unreachable' | 'no-release' | 'missing' | 'too-large' | 'not-json' | 'format' | 'invalid' | 'local' | 'changed'
  | 'not-on-device' | 'no-file' | 'not-kept'

export type Response =
  | { v: 1; id: number; ok: true; result: ResultView }
  | { v: 1; id: number; ok: false; error: ProtocolError }

export type PackStage = 'fetch' | 'decompress' | 'parse' | 'index'
/**
 * the user's division as a step of `simulate-to` left it, for the Home's live panel: its table as the standings query gives it, the
 * scores of its last matchday played as the matchday-result query gives them (null before the season's first), and each table row's
 * places gained since the table of the matchday before, in the table's order (0 on matchday 1 and before it). The scores alone,
 * without the match reports the query carries: 2 KB a step in place of 84 KB.
 */
export interface LiveRoundView { table: StandingsView; result: LiveResultView | null; moves: number[] }
export interface LiveResultView { matchday: number; division: number; fixtures: { homeId: number; awayId: number; homeGoals: number; awayGoals: number }[] }
export type Push =
  | { v: 1; push: 'pack-progress'; stage: PackStage; done: boolean }
  | { v: 1; push: 'event'; event: EventView }
  // `passed` is the day the step played: the matchday, or the cup day
  | { v: 1; push: 'simulate-progress'; matchday: number; phase: PhaseView; passed: PhaseView; round: LiveRoundView | null }
  // a step of `simulate-to` that played no matchday and no cup day (a window day, a stage of the season's end), with the day it
  // passed
  | { v: 1; push: 'simulate-day'; passed: PhaseView; round: LiveRoundView | null }
  | { v: 1; push: 'fault'; error: ProtocolError }
  // a season of a `bench` run played, with every sample so far, so the page shows the table after each season
  | { v: 1; push: 'bench-progress'; season: number; seasons: number; packLoadMs: number | null; ops: Record<BenchOp, number[]> }
  // a career's DNA bank downloaded at a resume, the bytes received so far, then checked
  | { v: 1; push: 'bank-progress'; stage: 'download' | 'check'; received: number }

/** True for a decoder's or the host's error, false for a decoded request. */
export const isProtocolError = (x: Request | ProtocolError): x is ProtocolError => 'code' in x
