// The checks a saved world passes before it loads (runtime-design §9.15; T2). First the shape: every field of every
// record of the world, its type and its range, with no field missing and none unknown. The schema below names every key of
// every world type, typed against the type itself, so a field added to the world fails the type-check here until the save
// carries it. Then, on a world of the right shape, the rules that tie its records together, each under its own code.
import { CATEGORY_GROUPS, FINGERPRINT_PATTERN } from '@football-reborn/contract'

import { ATTRS } from './attrs.ts'
import { WM2, WM6, WM7, WM8, WM18, WM38, WM53, WM91, WM99, WM136, WM188, WM189, WM285 } from './constants.ts'
import { cupDatesOf, cupGroupFixtures } from './cups.ts'
import { matchdayOf, roundRobin } from './fixtures.ts'
import type { CloneId, ClubId } from './ids.ts'
import type { CloneJson, WorldJson } from './codec.ts'
import type { DraftState } from './draft.ts'
import type {
  AlmanacRecord, AnswerNews, Board, BoardObjectives, BoardReview, BoardTerms, CardCount, ClubSeason, Delegation, CloneName, CoachClone, CoachRecord, CoachSeasonRow, Contract, CupGroup, CupId, CupResult, CupRound, CupState, CupTie,
  Development, DivisionSeason, Finance, Friendly, History, IssueKey, IssueRecord, JobOffer, Ledger, Lineup, Loan, ManagerReport, ManagerReportLine, MarketNeed, MarketState,
  MatchResult, Negotiation, NewsItem, NoClub, PendingTransfer, PendingWindow, Phase, PressState, RefereeClone, RetiredClone, SaleOrder, SackReason, SackingRecord,
  SeasonEndStage, SeasonRecord, SeasonRow, SeasonState, SeasonStats, SimulationKeep, Slot, SponsorDeal, Tactics, Takers, TransferMove, TransferNews, TrophyRow, UserManager,
  YouthDraftState, Club, CloneRecord, LineupFill,
} from './types.ts'

/** runtime-design §9.15: what a refused world breaks. */
export type WorldErrorCode =
  | 'shape' | 'version' | 'range' | 'unknown-club' | 'duplicate-dna' | 'clone-placement' | 'lineup' | 'phase' | 'ledger' | 'contract'
  | 'negotiation' | 'ids' | 'press' | 'identity' | 'transfers'
export interface WorldError { code: WorldErrorCode; path: string; detail: string }

const MAX_ERRORS = 50
class Full extends Error {}
class Report {
  readonly errors: WorldError[] = []
  add(code: WorldErrorCode, path: string, detail: string): void {
    this.errors.push({ code, path, detail })
    if (this.errors.length >= MAX_ERRORS) throw new Full()
  }
}

// ── the schema ────────────────────────────────────────────────────────────────────────────────────────────────────────────

type Check = (v: unknown, path: string, r: Report) => void
interface Opt { readonly opt: Check }
const opt = (c: Check): Opt => ({ opt: c })
type OptionalKeys<T> = { [K in keyof T]-?: {} extends Pick<T, K> ? K : never }[keyof T]
/** Every key of T: a check for a required one, `opt(check)` for an optional one. */
type Fields<T> = { [K in keyof T]-?: K extends OptionalKeys<T> ? Opt : Check }
type Variant<T, Tag extends keyof T, K> = T extends unknown ? (K extends T[Tag] ? T : never) : never

/** Paths are built only on the second run, which a world that fails the first makes to name its errors. */
let tracing = false
const at = (p: string, k: string | number): string => (tracing ? `${p}.${k}` : p)

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function obj<T>(fields: Fields<T>): Check {
  const entries = Object.entries(fields) as [string, Check | Opt][]
  const known = new Set(entries.map(([k]) => k))
  return (v, path, r) => {
    if (!isObj(v)) return r.add('shape', path, 'not an object')
    for (const [k, f] of entries) {
      const x = v[k]
      if (typeof f === 'function') {
        if (x === undefined) r.add('shape', at(path, k), 'missing')
        else f(x, at(path, k), r)
      } else if (x !== undefined) f.opt(x, at(path, k), r)
    }
    for (const k of Object.keys(v)) if (!known.has(k)) r.add('shape', at(path, k), 'unknown field')
  }
}
/** A union told apart by `tag`: one field list per tag value, the tag itself left out. */
function tagged<T, Tag extends keyof T & string>(tag: Tag, variants: { [K in T[Tag] & string]: Fields<Omit<Variant<T, Tag, K>, Tag>> }): Check {
  const checks = new Map(Object.entries(variants).map(([k, f]) => [k, obj({ ...(f as object), [tag]: str } as never)]))
  return (v, path, r) => {
    if (!isObj(v)) return r.add('shape', path, 'not an object')
    const c = typeof v[tag] === 'string' ? checks.get(v[tag]) : undefined
    if (!c) return r.add('shape', at(path, tag), `unknown ${tag} ${JSON.stringify(v[tag])}`)
    c(v, path, r)
  }
}
const str: Check = (v, p, r) => { if (typeof v !== 'string') r.add('shape', p, 'not a string') }
const bool: Check = (v, p, r) => { if (typeof v !== 'boolean') r.add('shape', p, 'not a boolean') }
const yes: Check = (v, p, r) => { if (v !== true) r.add('shape', p, 'not true') }
function numIn(lo = -Infinity, hi = Infinity): Check {
  return (v, p, r) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) r.add('shape', p, 'not a finite number')
    else if (v < lo || v > hi) r.add('range', p, `${v} outside ${lo}…${hi}`)
  }
}
function intIn(lo = -Infinity, hi = Infinity): Check {
  return (v, p, r) => {
    if (typeof v !== 'number' || !Number.isInteger(v)) r.add('shape', p, 'not an integer')
    else if (v < lo || v > hi) r.add('range', p, `${v} outside ${lo}…${hi}`)
  }
}
const num = numIn(), nnum = numIn(0), int = intIn(), nat = intIn(0), pos = intIn(1), byte = intIn(0, 255)
function oneOf<T extends string | number>(...values: T[]): Check {
  const set = new Set<unknown>(values)
  return (v, p, r) => { if (!set.has(v)) r.add('shape', p, `not one of ${values.join(', ')}`) }
}
function nullable(c: Check): Check { return (v, p, r) => { if (v !== null) c(v, p, r) } }
function arr(c: Check, max = Infinity): Check {
  return (v, p, r) => {
    if (!Array.isArray(v)) return r.add('shape', p, 'not an array')
    if (v.length > max) r.add('range', p, `${v.length} items, at most ${max}`)
    for (let i = 0; i < v.length; i++) c(v[i], at(p, i), r)
  }
}
function fixed(c: Check, length: number): Check {
  return (v, p, r) => {
    if (!Array.isArray(v) || v.length !== length) return r.add('shape', p, `not an array of ${length}`)
    for (let i = 0; i < v.length; i++) c(v[i], at(p, i), r)
  }
}
/** An array of exactly the checks' length, each value under its own check. */
function tuple(...checks: Check[]): Check {
  return (v, p, r) => {
    if (!Array.isArray(v) || v.length !== checks.length) return r.add('shape', p, `not an array of ${checks.length}`)
    checks.forEach((c, i) => c(v[i], at(p, i), r))
  }
}
const INT_KEY = /^(0|[1-9][0-9]*)$/
/** An object keyed by non-negative integers (ids), or by `keys` when given. */
function rec(c: Check, keys?: ReadonlySet<string>): Check {
  return (v, p, r) => {
    if (!isObj(v)) return r.add('shape', p, 'not an object')
    for (const k of Object.keys(v)) {
      if (keys ? !keys.has(k) : !INT_KEY.test(k)) r.add('shape', at(p, k), 'not a valid key')
      else c(v[k], at(p, k), r)
    }
  }
}

const SLOT_SET: Record<Slot, true> = {
  GK: true, LDF: true, CDF: true, RDF: true, LDM: true, CDM: true, RDM: true, LMF: true, CMF: true, RMF: true,
  LAM: true, CAM: true, RAM: true, LFW: true, CFW: true, RFW: true, LIB: true,
}
const SLOTS = Object.keys(SLOT_SET) as Slot[]
const slot = oneOf(...SLOTS)
const role = oneOf('P', 'D', 'M', 'F')
const formation = oneOf(...Object.keys(WM18.formations))
const slider = intIn(WM53.min, WM53.max)
const side = oneOf('home', 'away')
const ids = arr(nat)
const NEGOTIATION_ENDS = [
  'rejected', 'refused', 'terms', 'walked-away', 'deadline', 'budget-negative', 'insufficient-budget', 'squad-full', 'seller-minimum',
  'outbid', 'taken-over', 'chose-other', 'lent', 'sold', 'no-replacement', 'renewed', 'signed-elsewhere', 'not-for-sale',
] as const
const negotiationEnd = oneOf(...NEGOTIATION_ENDS)
const refusal = oneOf('place', 'level', 'wage', 'stay')
const loanShare = oneOf(0, 25, 50, 75, 100)
const SECTIONS = [
  'match', 'round', 'table', 'scorers', 'season', 'market', 'injuries', 'growth', 'retirements', 'records', 'boards', 'cups', 'other-division',
  'other-leagues', 'moves', 'offers', 'legend',
] as const

const cloneName = obj<CloneName>({ firstName: str, dnaCode: str, generation: int })
const clubSeason = obj<ClubSeason>({ clubId: nat, starts: nat, goals: nat, ratingTenths: opt(nat) })
const seasonRowFields = obj<SeasonRow>({ season: int, clubId: nullable(nat), starts: nat, goals: nat, ratingTenths: opt(nat), clubs: opt(arr(clubSeason)) })
/** a row with no start holds no average (a row with starts in a save from an older version holds none either). */
const seasonRow: Check = (v, p, r) => {
  seasonRowFields(v, p, r)
  if (!isObj(v)) return
  if (v.starts === 0 && v.ratingTenths !== undefined) r.add('shape', p, 'an average on a season with no start')
  if (Array.isArray(v.clubs)) {
    const clubs = v.clubs.filter(isObj)
    const starts = clubs.reduce((n, c) => n + (typeof c.starts === 'number' ? c.starts : 0), 0)
    const goals = clubs.reduce((n, c) => n + (typeof c.goals === 'number' ? c.goals : 0), 0)
    if (starts !== v.starts) r.add('shape', at(p, 'clubs'), `starts ${starts} do not sum to ${v.starts}`)
    if (goals !== v.goals) r.add('shape', at(p, 'clubs'), `goals ${goals} do not sum to ${v.goals}`)
  }
}
const trophyRow = obj<TrophyRow>({ season: int, competition: int })
const coachSeasonRow = obj<CoachSeasonRow>({ season: int, clubId: nullable(nat), place: opt(pos), division: opt(nat) })
const contract = obj<Contract>({ wageK: numIn(Number.MIN_VALUE), untilSeason: int, academy: bool, renewalWageK: opt(numIn(Number.MIN_VALUE)) })
const development = obj<Development>({
  growthYears: num, declineDelay: nnum, e30: nnum, spared: obj<Development['spared']>({ technical: nnum, mental: nnum, tactical: nnum }),
})
const seasonStats = obj<SeasonStats>({ starts: nat, goals: nat, ratingHalves: nnum, won: nat, drawn: nat, lost: nat })
const cardCount = obj<CardCount>({ yellows: nat, bans: nat })

const cloneCheck = obj<CloneJson>({
  id: pos, dnaId: nat, name: cloneName, shirt: nullable(int), clubId: nullable(nat), contract: nullable(contract), marketValueK: nnum,
  birthSeason: int, role, mainPosition: slot, otherPositions: arr(obj<CloneJson['otherPositions'][number]>({ slot, level: intIn(1, 4) })),
  foot: oneOf('right', 'left', 'both'),
  fidelity: numIn(WM2.min, WM2.max), realisation: numIn(WM6.min, WM6.max), devShift: numIn(-WM7.max, WM7.max), declineMult: numIn(WM8.min, WM8.max),
  primeShift: numIn(-WM188.max, WM188.max), longevityShift: numIn(-WM189.max, WM189.max),
  potential: fixed(intIn(1, 255), ATTRS.length), injuredFor: nat, freeSeasons: nat, joinedSeason: nullable(int), condition: numIn(0, 100),
  development, seasonStats, lastSeason: obj<CloneJson['lastSeason']>({ starts: nat, ratingHalves: nnum }),
  careerStats: obj<CloneJson['careerStats']>({ starts: nat, goals: nat }), seasons: arr(seasonRow), trophies: arr(trophyRow),
  form: num, lastRatings: arr(num, 5), cards: rec(cardCount), learned: rec(byte, new Set(SLOTS)), clubMatches: nullable(nat), popularity: byte,
  listed: opt(yes), askingK: opt(intIn(WM99.fee.min, WM99.fee.max)), listedWindows: opt(nat),
  loan: opt(obj<Loan>({ ownerId: nat, share: loanShare, ownerMatches: nullable(nat) })), lentSeason: opt(int), loanListed: opt(yes), notForSale: opt(yes),
})

const ledger = obj<Ledger>({
  startK: int, mediaEqualK: nat, mediaPopularityK: nat, mediaMeritK: nat, ticketsK: nat, runningK: nat, wagesK: nat, feesInK: nat, feesOutK: nat,
  releaseK: nat, attendance: nat, homeMatches: nat, cupsK: opt(nat), sponsorK: nat, commercialK: opt(nat),
})
const finance = obj<Finance>({
  budgetK: int, expectedRevenueK: nnum, season: ledger, negativeMatchdays: nat, lastPoints: arr(intIn(0, 3), 5), debtMatchdays: opt(nat),
  saleOrder: opt(obj<SaleOrder>({ season: int, matchday: nat, left: int, cloneId: nullable(nat) })),
})
const lineup = obj<Lineup>({ formation, starters: ids, captains: opt(ids), bench: opt(ids) })
const tactics = obj<Tactics>({ tempo: slider, width: slider, pressing: slider, lineHeight: slider, passingStyle: slider, mentality: slider })
const takers = obj<Takers>({ penalty: ids, freeKick: ids, corner: ids })
const clubCheck = obj<Club>({
  id: nat, heritage: nat, capacity: nat, popularity: byte, popularityRest: opt(intIn(0, 999)), popularityDue: opt(int), finance, sponsor: obj<SponsorDeal>({ brand: intIn(-1), feeK: nnum, until: int }),
  lineup: nullable(lineup), tactics, takers: opt(takers), captainPlaces: opt(ids), adaptation: byte,
  familiarity: opt(rec(intIn(1, 255), new Set(Object.keys(WM18.formations)))),   // WM-254: absent only in a save made before it; a value under 38 of a save from an older version reads 38
})

const minute = { minute: nat, plus: nat }
const matchFields: Fields<MatchResult> = {
  fixture: nat, homeGoals: nat, awayGoals: nat,
  scorers: arr(obj<MatchResult['scorers'][number]>({ side, cloneId: nullable(nat), penalty: opt(yes), ownBy: opt(nat) })),
  goalMinutes: arr(obj<MatchResult['goalMinutes'][number]>(minute)),
  injuries: arr(obj<MatchResult['injuries'][number]>({ side, cloneId: nat, matchdays: nat, ...minute })),
  ratings: obj<MatchResult['ratings']>({ home: arr(num), away: arr(num) }),
  lineups: obj<MatchResult['lineups']>({ home: lineup, away: lineup }),
  substitutions: arr(obj<MatchResult['substitutions'][number]>({ side, outId: nat, inId: nat, ...minute })),
  cards: arr(obj<MatchResult['cards'][number]>({ side, cloneId: nat, kind: oneOf('yellow', 'second-yellow', 'red'), ...minute })),
  added: fixed(nat, 2), shootout: bool, referee: opt(cloneName),
}
const matchResult = obj<MatchResult>(matchFields)
const cupResult = obj<CupResult>({ ...matchFields, extraTime: bool, penaltiesWinner: opt(nat) })
const cupId = tagged<CupId, 'kind'>('kind', { league: { league: nat }, continental: { cup: oneOf(0, 1) } })
const cupState = obj<CupState>({
  cup: cupId,
  rounds: arr(obj<CupRound>({ date: nat, ties: arr(obj<CupTie>({ homeId: nat, awayId: nat, neutral: bool, result: nullable(cupResult) })) })),
  groups: opt(arr(obj<CupGroup>({ clubIds: ids, results: arr(nullable(matchResult)) }))),
})
const seasonState = obj<SeasonState>({
  season: pos,
  divisions: arr(obj<DivisionSeason>({
    positions: ids, results: arr(nullable(matchResult)),
    leagueMeans: nullable(obj<NonNullable<DivisionSeason['leagueMeans']>>({ offence: num, resistance: num })),
    sliderMeans: nullable(obj<NonNullable<DivisionSeason['sliderMeans']>>({ tempo: num, width: num, pressing: num, lineHeight: num })),
    popularityStart: opt(nnum),
  })),
  trainingInjuries: arr(obj<SeasonState['trainingInjuries'][number]>({ matchday: nat, cloneId: nat, matchdays: nat })),
  friendlies: opt(arr(obj<Friendly>({ day: nat, homeId: nat, awayId: nat, result: nullable(matchResult) }))),
  friendlyXp: opt(rec(nnum)), cupDay: opt(obj<NonNullable<SeasonState['cupDay']>>({ xp: rec(nnum) })), cups: opt(arr(cupState)),
})

const youthDraft = obj<YouthDraftState>({ order: ids, round: nat, pick: nat, prospects: ids })
const draftState = obj<DraftState>({
  order: arr(ids), cursor: obj<DraftState['cursor']>({ round: nat, turn: nat }), done: bool, redraws: opt(nat), picks: opt(arr(ids)),
})
const phase = tagged<Phase, 'kind'>('kind', {
  draft: { draft: draftState },
  'summer-window': { day: intIn(1, WM91.summer) },
  matchday: { next: pos },
  'cup-day': { date: pos },
  'winter-window': { day: intIn(1, WM91.winter) },
  'season-end': { stage: tagged<SeasonEndStage, 'name'>('name', { summary: {}, 'youth-draft': { draft: youthDraft } }) },
})

const cloneRecord = obj<CloneRecord>({
  cloneId: pos, dnaId: nat, name: cloneName, birthSeason: int, retiredSeason: int, seasons: arr(seasonRow), trophies: arr(trophyRow),
})
const coachRecord = obj<CoachRecord>({
  dnaId: nat, name: cloneName, birthSeason: int, retiredSeason: int, user: bool, seasons: arr(coachSeasonRow), trophies: arr(trophyRow),
})
const retiredClone = obj<RetiredClone>({ cloneId: pos, dnaId: nat, clubId: nullable(nat), age: nat, returnsSeason: int })
const objectiveLevel = oneOf(0, 1, 2, 3)
const levelReached = oneOf(0, 1, 2, 3, 4)
const cupObjective = oneOf('quarter-final', 'semi-final')
const sackReason = tagged<SackReason, 'kind'>('kind', {
  results: { points: int }, place: { points: int }, fans: { points: int }, money: { points: int },
  'league-objective': { objective: objectiveLevel, reached: levelReached },
  relegated: {}, 'cup-objective': { objective: cupObjective }, budget: {}, wages: {},
})
const boardObjectives = obj<BoardObjectives>({ season: nat, league: objectiveLevel, cup: nullable(cupObjective), strength: int })
const boardTerms = obj<BoardTerms>({ results: int, place: int, fans: int, money: int })
const boardReview = obj<BoardReview>({ season: nat, reached: levelReached, delta: int, objective: opt(objectiveLevel), confidence: opt(byte), trophies: opt(arr(cupId)) })
const boardCheck = obj<Board>({
  objectives: boardObjectives, confidence: byte, base: byte, form: int, terms: boardTerms, matches: nat,
  worried: opt(nat), review: opt(boardReview), finishes: opt(arr(pos, 3)),
  sacked: arr(obj<Board['sacked'][number]>({ coachId: nullable(nat), season: nat })),
  asked: arr(nat), askedUser: bool,
})
const sackingRecord = obj<SackingRecord>({
  season: nat, matchday: nullable(nat), clubId: nat, coachId: nullable(nat), confidence: byte, place: nat, matches: nat, reasons: arr(sackReason),
})
const history = obj<History>({
  seasons: arr(obj<SeasonRecord>({
    season: pos,
    table: arr(obj<SeasonRecord['table'][number]>({ clubId: nat, points: nat, goalDifference: int, goalsFor: nat })),
    topScorers: arr(obj<SeasonRecord['topScorers'][number]>({ cloneId: nat, dnaId: nat, clubId: nullable(nat), goals: nat })),
    userClubId: nullable(nat),
    cups: opt(arr(obj<NonNullable<SeasonRecord['cups']>[number]>({ cup: cupId, winnerId: nat }))),
    champions: opt(ids),
    finances: arr(obj<SeasonRecord['finances'][number]>({ clubId: nat, ledger, budgetK: int, popularity: nat })),
    tables: opt(arr(arr(tuple(nat, nat, int, nat)))),
    scorers: opt(arr(obj<NonNullable<SeasonRecord['scorers']>[number]>({
      competition: nat, goals: nat,
      best: arr(obj<NonNullable<SeasonRecord['scorers']>[number]['best'][number]>({ cloneId: nat, clubId: nullable(nat) })),
    }))),
  })),
  lastRollover: nullable(obj<NonNullable<History['lastRollover']>>({ season: pos, retired: arr(retiredClone) })),
  retired: rec(cloneRecord),
  retiredCoaches: arr(coachRecord),
  sackings: opt(arr(sackingRecord)),
  cupGoals: opt(rec(rec(nat))),
})

const coachClone = obj<CoachClone>({
  id: pos, dnaId: nat, name: cloneName, birthSeason: int, clubId: nullable(nat), seasons: arr(coachSeasonRow), trophies: arr(trophyRow),
  reputation: opt(byte),
})
const userManager = obj<UserManager>({
  coachId: nat, dnaId: nat, name: cloneName, birthSeason: int, formations: arr(formation), develop: num, motivate: num,
  seasons: arr(coachSeasonRow), trophies: arr(trophyRow), reputation: opt(byte),
})

const marketNeed = tagged<MarketNeed, 'kind'>('kind', {
  'role-minimum': { role }, 'squad-minimum': {}, upgrade: { starterId: nat }, renewal: {}, bench: { cloneId: nat }, replacement: { role },
  'pre-contract': { starterId: nat, strengthen: opt(yes) },   // WM-253: `strengthen`, a strengthening pre-contract
  loan: { starterId: nullable(nat), role: opt(role) },   // WM-275: a starter's slot, null for bench cover; role for depth
  bargain: { cloneId: nat },   // WM-310: need (5)
})
const negotiation = obj<Negotiation>({
  id: pos, kind: oneOf('purchase', 'free-agent', 'renewal', 'pre-contract', 'loan'), buyerId: nat, sellerId: nullable(nat), cloneId: nat, openedDay: nat,
  status: oneOf('open', 'completed', 'closed'), end: nullable(negotiationEnd), stage: oneOf('fee', 'terms'), turn: oneOf('buyer', 'seller', 'clone'),
  fee: nullable(obj<NonNullable<Negotiation['fee']>>({ round: nat, offerK: nnum, counterK: nullable(nnum), agreedK: nullable(nnum), rivalK: nullable(nnum) })),
  terms: nullable(obj<NonNullable<Negotiation['terms']>>({
    round: nat, demandWageK: nnum, demandYears: nat, offerWageK: nullable(nnum), offerYears: nullable(nat), askWageK: nnum,
  })),
  loan: opt(obj<NonNullable<Negotiation['loan']>>({ round: pos, offer: loanShare, counter: nullable(loanShare), agreed: opt(loanShare) })),   // WM-271
  hidden: obj<Negotiation['hidden']>({
    reservationK: nullable(num), reservationWageK: nullable(num), limitK: nullable(num), need: nullable(marketNeed), score: opt(num), leastPct: opt(num), notForSale: opt(yes), floorK: opt(num), sellId: opt(nat),
  }),
  refusal: opt(refusal), endedDay: opt(nat), deadlineAnswers: opt(obj<NonNullable<Negotiation['deadlineAnswers']>>({ buyer: nat, other: nat })),
  openedOnMatchday: opt(yes), held: opt(yes), waiting: opt(obj<NonNullable<Negotiation['waiting']>>({ wageK: nnum, years: nat, place: opt(pos), share: opt(loanShare), money: opt(oneOf('ask', 'held')) })),
})
const pendingWindow = obj<PendingWindow>({ window: oneOf('winter', 'summer'), season: int })
const transferNews = obj<TransferNews>({
  season: int, window: oneOf('summer', 'winter', 'season', 'rollover'), day: nat,
  kind: oneOf('purchase', 'free-agent', 'renewal', 'release', 'expiry', 'upkeep', 'discard', 'pre-agreement', 'fell-through', 'taken-over', 'chose-other', 'pre-contract', 'loan', 'loan-return'),
  cloneId: nat, fromClubId: nullable(nat), toClubId: nullable(nat), feeK: nnum, wageK: nnum, years: nat, name: nullable(cloneName),
  bidders: opt(nat), joins: opt(pendingWindow), end: opt(negotiationEnd), refusal: opt(refusal), share: opt(loanShare), paidK: opt(nnum), nextSeason: opt(yes),
})
/** WM-113: a move of an ended season, [season, window, day, clone, club left, club joined, fee]; WM-276: a loan's or a return's move adds an eighth value, `loan` or `return`. */
const transferMoveBase = tuple(pos, oneOf<TransferMove[1]>('summer', 'winter', 'season', 'rollover'), nat, nat, nullable(nat), nullable(nat), nnum)
const transferMove: Check = (v, p, r) => {
  if (!Array.isArray(v) || v.length !== 8) return transferMoveBase(v, p, r)
  transferMoveBase(v.slice(0, 7), p, r)
  if (v[7] !== 'loan' && v[7] !== 'return') r.add('shape', at(p, 7), `not a loan or a return, ${JSON.stringify(v[7])}`)
}
const answerNews = obj<AnswerNews>({
  season: int, page: str, negotiationId: pos, kind: oneOf('purchase', 'free-agent', 'pre-contract', 'loan'), cloneId: nat, sellerId: nullable(nat),
  answer: oneOf('fee-agreed', 'waiting', 'completed', 'ended'), end: nullable(negotiationEnd), refusal: opt(refusal), feeK: nnum,
  joins: opt(pendingWindow), share: opt(loanShare), place: opt(yes), money: opt(oneOf('ask', 'held')), nextSeason: opt(yes),
})
const pendingTransfer = obj<PendingTransfer>({
  window: oneOf('winter', 'summer'), season: int, cloneId: nat, buyerId: nat, sellerId: nullable(nat), feeK: nnum, wageK: nnum, years: nat,
  agreedSeason: int, agreedMatchday: nat, bidders: nat, preContract: opt(yes), nextSeason: opt(yes),
})

const count = { count: nat }
const newsItem = tagged<NewsItem, 'kind'>('kind', {
  'user-match': { division: nat, fixture: nat },
  round: { division: nat, matchday: nat },
  table: { division: nat, afterMatchday: nat },
  transfer: { index: nat },
  more: { section: oneOf(...SECTIONS), count: nat },
  'other-division': { division: nat, afterMatchday: nat, formerClubId: nullable(nat) },
  'other-league': { league: nat, matchday: nat },
  'cup-match': { cup: cupId, date: nat, index: nat },
  title: { clubId: nat, points: nat, matchdaysLeft: nat },
  'draft-open': count, 'window-open': count, 'window-close': count,
  'contracts-ending': { untilSeason: int, cloneIds: ids },
  injury: { cloneId: nat, clubId: nat, matchdays: nat, cause: oneOf('match', 'training') },
  stars: {
    cloneId: nat, clubId: nullable(nat), age: nat,
    changes: arr(obj<Extract<NewsItem, { kind: 'stars' }>['changes'][number]>({
      category: oneOf(...Object.keys(CATEGORY_GROUPS).filter((c) => c !== 'intangibles')), from: num, to: num,
    })),
  },
  'youth-pick': { cloneId: nat, clubId: nat, round: nat, pick: nat },
  retired: { cloneId: nat, dnaId: nat, clubId: nullable(nat), age: nat, returnsSeason: int },
  record: {
    record: oneOf('season-goals', 'career-goals', 'biggest-win', 'unbeaten-run', 'record-fee', 'points'), cloneId: nullable(nat),
    clubId: nullable(nat), value: num, previous: nullable(obj<{ value: number; season: number }>({ value: num, season: int })),
  },
  legend: { cloneId: nat, dnaId: nat, fact: oneOf('palmares', 'origin'), index: nat },
  move: { move: oneOf('promoted', 'relegated', 'left', 'entered'), clubId: nat, league: nat },
  'job-offer': { offerId: nat, clubId: nat },
  'user-sacked': { clubId: nullable(nat), matchday: opt(nullable(nat)), reasons: opt(arr(sackReason)) },
  'manager-sacked': { clubId: nat, coachId: nat, matchday: nullable(nat), reasons: arr(sackReason) },
  'board-worried': { clubId: nat },
  'manager-retired': { record: nat, clubId: nullable(nat) },
  sponsor: { clubId: nat, brand: nat, feeK: nnum, until: int, renewal: bool },
  'sale-order': {
    clubId: nat, stage: oneOf('issued', 'lifted', 'sold'), matchdays: nat, cloneId: nullable(nat), buyerId: nullable(nat), feeK: nnum,
  },
})
const issueKey = tagged<IssueKey, 'kind'>('kind', {
  draft: { season: int },
  window: { season: int, window: oneOf('summer', 'winter'), day: nat },
  matchday: { season: int, matchday: nat },
  review: { season: int },
})
const press = obj<PressState>({
  issues: arr(obj<IssueRecord>({
    key: issueKey, number: nat, lead: nullable(newsItem),
    sections: arr(obj<IssueRecord['sections'][number]>({ id: oneOf(...SECTIONS), items: arr(newsItem) })),
  })),
  pending: arr(newsItem),
  newsCursor: nat,
})

/**
 * The record of the career's almanac (§13.7): a repository and the commit it was read at, both null for the local almanac; no
 * repository and the build's fingerprint as the commit for one opened from a file; the
 * build's fingerprint `sha256:<64 hex>`, which the save's pack carries too (the envelope checks that).
 */
const COMMIT = /^[0-9a-f]{40}$/
const almanacFields = obj<AlmanacRecord>({ name: str, repo: nullable(str), commit: nullable(str), fingerprint: str, version: nullable(str), description: str })
const almanacRecord: Check = (v, p, r) => {
  const before = r.errors.length
  almanacFields(v, p, r)
  if (r.errors.length > before || !isObj(v)) return
  const fromFile = v.repo === null && v.commit === v.fingerprint
  if (!fromFile && (v.repo === null) !== (v.commit === null)) r.add('shape', at(p, 'commit'), 'a repository and its commit are both set or both null')
  if (!fromFile && typeof v.commit === 'string' && !COMMIT.test(v.commit)) r.add('shape', at(p, 'commit'), 'not a commit of 40 hex')
  if (!FINGERPRINT_PATTERN.test(v.fingerprint as string)) r.add('shape', at(p, 'fingerprint'), 'not sha256:<64 hex>')
}

const managerReportLine = obj<ManagerReportLine>({
  kind: oneOf('bid', 'renewal', 'purchase', 'signing', 'pre-contract', 'youth', 'squad-signing', 'promoted', 'released', 'forced-sale', 'loan-out', 'loan-in'),
  cloneId: nat, clubId: nullable(nat), outcome: oneOf('done', 'refused', 'no-deal', 'fell-through'),
  offerK: nullable(nnum), askK: nullable(nnum), feeK: nullable(nnum), wageK: nullable(nnum), years: nullable(pos), joins: opt(pendingWindow),
  share: opt(loanShare), refusal: opt(refusal),   // WM-259, WM-276: a loan line's share; a renewal line's refusal reason
})
const managerReport = obj<ManagerReport>({ season: pos, matches: nat, lines: arr(managerReportLine) })
// WM-313: the four lineup policies; both optional fields accept only them.
const lineupPolicy = oneOf('best', 'balanced', 'turnover', 'youth')
const simulation = obj<SimulationKeep>({
  clubId: nat, parts: obj<Delegation>({ lineup: opt(yes), captains: opt(yes), tactics: opt(yes) }), lineup: nullable(lineup), tactics, takers, policy: opt(lineupPolicy),
})
// WM-24: the user's lineup fills; a clone who left may be gone, so none is checked against the world.
const lineupFill = obj<LineupFill>({ season: pos, matchday: pos, outId: nat, inId: nat, reason: oneOf('injured', 'suspended', 'left') })

const worldVersion: Check = (v, p, r) => { if (v !== 2) r.add('version', p, `worldVersion ${JSON.stringify(v)}, expected 2`) }
const worldCheck = obj<WorldJson>({
  worldVersion, seed: str, season: pos, userClubId: nullable(nat),
  noClub: opt(obj<NoClub>({ league: nat, offers: arr(obj<JobOffer>({ offerId: nat, clubId: nat, bench: opt(yes) })) })),
  clubs: rec(clubCheck), leagues: arr(obj<WorldJson['leagues'][number]>({ clubIds: ids })), areas: opt(arr(nat)), heritagePct: opt(pos),
  divisions: arr(obj<WorldJson['divisions'][number]>({ clubIds: ids })), rank: rec(nat), clones: rec(cloneCheck),
  coaches: opt(rec(coachClone)), referees: opt(arr(obj<RefereeClone>({ dnaId: nat, name: cloneName }))),
  bank: obj<WorldJson['bank']>({ cooldownUntil: rec(int), generations: rec(pos) }),
  seasonState, phase, history, nextCloneId: pos, nextCoachId: opt(pos), userManager: nullable(userManager), retiredManager: opt(userManager),
  market: opt(obj<MarketState>({ negotiations: arr(negotiation), nextNegotiationId: pos })), pendingTransfers: opt(arr(pendingTransfer)),
  news: opt(arr(transferNews)), transfers: opt(arr(transferMove)), answers: opt(arr(answerNews)), press: opt(press), almanac: opt(almanacRecord),
  ownAreas: opt(yes),
  delegation: opt(obj<Delegation>({ lineup: opt(yes), captains: opt(yes), tactics: opt(yes) })),   // WM-257: absent in a save made before it
  lineupPolicy: opt(lineupPolicy),   // WM-313: absent in a save made before it
  simulation: opt(simulation),   // WM-259: absent without a run
  managerReport: opt(managerReport),   // WM-259: absent without a run
  boards: opt(rec(boardCheck)),   // WM-280…WM-285: absent only before the first objectives day
  benchOfferId: opt(intIn(WM285.offerBase)),   // WM-285
  lineupFills: opt(arr(lineupFill)),   // WM-24
})

// ── the rules between records ─────────────────────────────────────────────────────────────────────────────────────────────

const CODE = /^[A-Z]{3}$/
/** Competitions a trophy row may name: the divisions 0–7, the league cups 8–11 and the continental cups 12–13. */
const LAST_TROPHY = 13

/** WM-262: whether the cup matches of `date` give `club` a match with no result yet (cups.ts cupMatchesOn). */
function unplayedCupMatch(w: WorldJson, club: ClubId, date: number): boolean {
  const cups = w.seasonState.cups
  if (!cups) return false
  const group = (WM136.groups as readonly number[]).indexOf(date)
  for (const [i, st] of cups.entries()) {
    if (i >= w.leagues.length && group >= 0) {
      for (const g of st.groups ?? []) {
        for (const f of cupGroupFixtures(g)) {
          if (f.matchday === group + 1 && (f.homeId === club || f.awayId === club)) return g.results[f.index] === null
        }
      }
      continue
    }
    const round = st.rounds.find((x) => x.date === date)
    if (round?.ties.some((t) => (t.homeId === club || t.awayId === club) && t.result === null)) return true
  }
  return false
}

function rules(w: WorldJson, r: Report): void {
  const clones = Object.values(w.clones), clubs = Object.values(w.clubs)
  const clubIds = new Set(clubs.map((c) => c.id))
  const club = (id: number | null, path: string, code: 'unknown-club' | 'negotiation' = 'unknown-club') => {
    if (id !== null && !clubIds.has(id as ClubId)) r.add(code, path, `club ${id} is not in the world`)
  }

  // ids: records under their own ids, counters above every id given
  for (const [k, c] of Object.entries(w.clubs)) if (Number(k) !== c.id) r.add('ids', `clubs.${k}`, `holds club ${c.id}`)
  for (const [k, c] of Object.entries(w.clones)) if (Number(k) !== c.id) r.add('ids', `clones.${k}`, `holds clone ${c.id}`)
  for (const [k, c] of Object.entries(w.history.retired)) if (Number(k) !== c.cloneId) r.add('ids', `history.retired.${k}`, `holds clone ${c.cloneId}`)
  const topClone = Math.max(0, ...clones.map((c) => c.id), ...Object.keys(w.history.retired).map(Number))
  if (w.nextCloneId <= topClone) r.add('ids', 'nextCloneId', `${w.nextCloneId} is not above clone ${topClone}`)
  if ((w.coaches === undefined) !== (w.nextCoachId === undefined)) r.add('ids', 'nextCoachId', 'present without coaches, or coaches without it')
  if (w.coaches) {
    for (const [k, c] of Object.entries(w.coaches)) {
      if (Number(k) !== c.id) r.add('ids', `coaches.${k}`, `holds coach ${c.id}`)
      if (c.id >= w.nextCoachId!) r.add('ids', `coaches.${k}`, `coach ${c.id} is not below nextCoachId ${w.nextCoachId}`)
    }
  }
  if (w.market) {
    let last = 0
    w.market.negotiations.forEach((n, i) => {
      if (n.id <= last || n.id >= w.market!.nextNegotiationId) r.add('ids', `market.negotiations.${i}`, `id ${n.id} out of order or not below ${w.market!.nextNegotiationId}`)
      last = n.id
    })
  }

  // range (WM-248): a smaller world names each league's area, 2 to 4 of the areas 0–3 in ascending order, and holds one
  // division a league, or two with Liga Secunda; a world whose league l plays area l holds no `areas`
  if (w.areas !== undefined) {
    const a = w.areas
    if (a.length !== w.leagues.length) r.add('range', 'areas', `${a.length} areas for ${w.leagues.length} leagues`)
    if (a.length < 2 || a.some((x, i) => x > 3 || (i > 0 && x <= a[i - 1]))) r.add('range', 'areas', `${JSON.stringify(a)} is not 2 to 4 of the areas 0–3 in order`)
    else if (a.every((x, i) => x === i)) r.add('range', 'areas', `league l plays area l, which is held as no areas`)
  }
  if (w.divisions.length !== w.leagues.length && w.divisions.length !== 2 * w.leagues.length && !(w.leagues.length === 0 && w.divisions.length === 1)) {
    r.add('range', 'divisions', `${w.divisions.length} divisions for ${w.leagues.length} leagues`)
  }
  // unknown-club: every club in one division of one league, every club reference in the world
  const inDivision = new Map<number, number>()
  w.divisions.forEach((d, k) => d.clubIds.forEach((id, i) => {
    club(id, `divisions.${k}.clubIds.${i}`)
    if (inDivision.has(id)) r.add('unknown-club', `divisions.${k}.clubIds.${i}`, `club ${id} is in two divisions`)
    inDivision.set(id, k)
  }))
  const inLeague = new Set<number>()
  w.leagues.forEach((l, k) => l.clubIds.forEach((id, i) => {
    club(id, `leagues.${k}.clubIds.${i}`)
    if (inLeague.has(id)) r.add('unknown-club', `leagues.${k}.clubIds.${i}`, `club ${id} is in two leagues`)
    inLeague.add(id)
  }))
  for (const c of clubs) {
    if (!inDivision.has(c.id)) r.add('unknown-club', `clubs.${c.id}`, 'in no division')
    if (!inLeague.has(c.id)) r.add('unknown-club', `clubs.${c.id}`, 'in no league')
    if (w.rank[c.id] === undefined) r.add('unknown-club', `rank.${c.id}`, 'no rank')
  }
  for (const k of Object.keys(w.rank)) club(Number(k), `rank.${k}`)
  club(w.userClubId, 'userClubId')
  if ((w.userClubId === null) !== (w.noClub !== undefined)) r.add('unknown-club', 'noClub', 'present exactly while the user has no club')
  w.noClub?.offers.forEach((o, i) => club(o.clubId, `noClub.offers.${i}.clubId`))
  for (const c of clones) {
    club(c.clubId, `clones.${c.id}.clubId`)
    if (c.loan) {
      club(c.loan.ownerId, `clones.${c.id}.loan.ownerId`)
      if (c.clubId === null) r.add('clone-placement', `clones.${c.id}.loan`, `loan of clone ${c.id} with no club`)
      else if (c.loan.ownerId === c.clubId) r.add('unknown-club', `clones.${c.id}.loan.ownerId`, `club ${c.loan.ownerId} owns and holds clone ${c.id}`)
    }
  }
  for (const c of Object.values(w.coaches ?? {})) club(c.clubId, `coaches.${c.id}.clubId`)
  for (const k of Object.keys(w.boards ?? {})) club(Number(k), `boards.${k}`)
  for (const [k, b] of Object.entries(w.boards ?? {})) {
    b.sacked.forEach((x, i) => {
      if (x.coachId !== null && !w.coaches?.[x.coachId]) r.add('ids', `boards.${k}.sacked.${i}.coachId`, `coach ${x.coachId} is not in the world`)
    })
    b.asked.forEach((id, i) => {
      if (!w.coaches?.[id]) r.add('ids', `boards.${k}.asked.${i}`, `coach ${id} is not in the world`)
    })
  }

  // duplicate-dna: one living clone per DNA (WM-14)
  const byDna = new Map<number, number>()
  for (const c of clones) {
    if (byDna.has(c.dnaId)) r.add('duplicate-dna', `clones.${c.id}.dnaId`, `DNA ${c.dnaId} also lives in clone ${byDna.get(c.dnaId)}`)
    byDna.set(c.dnaId, c.id)
  }

  // clone-placement: the youth draft's prospects are distinct living free agents. A pre-agreed purchase is not checked: one
  // whose clone left the seller, retired, or whose club left the world lapses as its window opens (`moves` in pending.ts).
  if (w.phase.kind === 'season-end' && w.phase.stage.name === 'youth-draft') {
    const seen = new Set<number>()
    w.phase.stage.draft.prospects.forEach((id, i) => {
      const c = w.clones[id], path = `phase.stage.draft.prospects.${i}`
      if (!c) r.add('clone-placement', path, `prospect ${id} is not a living clone`)
      else if (c.clubId !== null) r.add('clone-placement', path, `prospect ${id} is at club ${c.clubId}`)
      if (seen.has(id)) r.add('clone-placement', path, `prospect ${id} listed twice`)
      seen.add(id)
    })
  }

  // lineup: a club's stored lineup names 11 starters and no clone twice, its captains among its starters, and every clone of
  // it and of its takers' lists is one of the world, living or retired. A clone who left stays in the user's held lineup until
  // the next squad phase refills it (keepUserLineup), so the rollover's departures sit in it through the youth draft.
  for (const k of clubs) {
    const own = (id: CloneId, path: string) => {
      if (!(id in w.clones) && !(id in w.history.retired)) r.add('lineup', path, `clone ${id} is not a clone of the world`)
    }
    if (k.lineup) {
      const l = k.lineup, path = `clubs.${k.id}.lineup`
      if (l.starters.length !== 11) r.add('lineup', `${path}.starters`, `${l.starters.length} starters`)
      const named = [...l.starters, ...(l.bench ?? [])]
      if (new Set(named).size !== named.length) r.add('lineup', path, 'a clone named twice')
      named.forEach((id) => own(id, path))
      for (const id of l.captains ?? []) if (!l.starters.includes(id)) r.add('lineup', `${path}.captains`, `captain ${id} is not a starter`)
    }
    if (k.takers) for (const [list, members] of Object.entries(k.takers) as [string, CloneId[]][]) members.forEach((id) => own(id, `clubs.${k.id}.takers.${list}`))
    if (k.captainPlaces) k.captainPlaces.forEach((id, i) => own(id, `clubs.${k.id}.captainPlaces.${i}`))
  }

  // phase: the calendar, the season state and the results played agree
  const s = w.seasonState, p = w.phase
  if (s.season !== w.season) r.add('phase', 'seasonState.season', `season ${s.season} in a world at season ${w.season}`)
  if (s.divisions.length !== w.divisions.length) r.add('phase', 'seasonState.divisions', `${s.divisions.length} for ${w.divisions.length} divisions`)
  if (p.kind === 'draft') {
    const d = p.draft
    if (w.season !== 1) r.add('phase', 'phase', `the draft in season ${w.season}`)
    if (!d.done && (d.cursor.round >= d.order.length || d.cursor.turn >= d.order[d.cursor.round].length)) r.add('phase', 'phase.draft.cursor', 'outside the order')
    d.order.forEach((round, i) => round.forEach((id, j) => club(id, `phase.draft.order.${i}.${j}`, 'unknown-club')))
  }
  if (p.kind === 'season-end' && p.stage.name === 'youth-draft') {
    const d = p.stage.draft
    d.order.forEach((id, i) => club(id, `phase.stage.draft.order.${i}`))
    if (d.round >= WM38.rounds || d.pick >= d.order.length) r.add('phase', 'phase.stage.draft', `round ${d.round}, pick ${d.pick} outside the draft`)
  }
  s.divisions.forEach((d, k) => {
    const path = `seasonState.divisions.${k}`, members = w.divisions[k]?.clubIds ?? []
    if (d.positions.length !== members.length || new Set(d.positions).size !== members.length || d.positions.some((id) => !members.includes(id))) {
      return r.add('phase', `${path}.positions`, 'not the division\'s clubs')
    }
    if (d.positions.length < 2 || d.positions.length % 2) return r.add('phase', `${path}.positions`, `${d.positions.length} clubs`)
    const fixtures = roundRobin(d.positions), last = Math.max(...fixtures.map((f) => f.matchday))
    if (d.results.length > fixtures.length) r.add('phase', `${path}.results`, `${d.results.length} results for ${fixtures.length} fixtures`)
    d.results.forEach((m, i) => { if (m && m.fixture !== i) r.add('phase', `${path}.results.${i}`, `holds fixture ${m.fixture}`) })
    // the matchdays that must have been played, and those that must not, at this point of the calendar
    // the youth draft runs after the rollover, on the new season's state (season.ts)
    const md = matchdayOf(p)
    const [played, unplayed] = p.kind === 'draft' || p.kind === 'summer-window' || (p.kind === 'season-end' && p.stage.name === 'youth-draft') ? [0, 1]
      : p.kind === 'winter-window' ? [WM91.winterAfterMatchday, WM91.winterAfterMatchday + 1]
      : p.kind === 'matchday' ? [p.next - 1, p.next + 1]
      : p.kind === 'cup-day' && md !== null ? [md, md + 1]
      : [last, last + 1]
    if (p.kind === 'matchday' && p.next > last) r.add('phase', 'phase.next', `matchday ${p.next} of ${last}`)
    for (const f of fixtures) {
      const has = (d.results[f.index] ?? null) !== null
      if (f.matchday <= played && !has) return r.add('phase', `${path}.results.${f.index}`, `matchday ${f.matchday} not played`)
      if (f.matchday >= unplayed && has) return r.add('phase', `${path}.results.${f.index}`, `matchday ${f.matchday} already played`)
    }
  })

  // WM-262: cupDay is held exactly on a cup day, which the user's club plays on a cup date of its matchday
  if ((p.kind === 'cup-day') !== (s.cupDay !== undefined)) {
    r.add('phase', 'seasonState.cupDay', p.kind === 'cup-day' ? 'a cup day with no cupDay' : `cupDay held on ${p.kind}`)
  }
  if (p.kind === 'cup-day') {
    const md = matchdayOf(p)
    if (md === null || !cupDatesOf(md).includes(p.date)) r.add('phase', 'phase.date', `date ${p.date} is not a cup date of its matchday`)
    if (w.userClubId === null) r.add('phase', 'userClubId', 'a cup day with no user club')
    else if (!unplayedCupMatch(w, w.userClubId, p.date)) r.add('phase', 'userClubId', `club ${w.userClubId} has no unplayed cup match on date ${p.date}`)
  }

  // ledger: every club's budget is its season ledger's sum (finance.ts)
  for (const c of clubs) {
    const l = c.finance.season
    const sum = l.startK + l.mediaEqualK + l.mediaPopularityK + l.mediaMeritK + l.ticketsK + (l.cupsK ?? 0) + l.sponsorK + (l.commercialK ?? 0) + l.feesInK
      - l.runningK - l.wagesK - l.feesOutK - l.releaseK
    if (sum !== c.finance.budgetK) r.add('ledger', `clubs.${c.id}.finance`, `budget ${c.finance.budgetK}, ledger sums to ${sum}`)
  }

  // contract: a contract exactly at a club once the season-1 draft has ended (seasonOneContracts), running to this season or
  // later but for a clone of a pre-agreed purchase, whose contract runs on until he moves (expireContracts, WM-245)
  const moving = new Set((w.pendingTransfers ?? []).map((t) => t.cloneId))
  for (const c of clones) {
    const path = `clones.${c.id}.contract`
    if (c.clubId === null ? c.contract !== null : c.contract === null && p.kind !== 'draft') {
      r.add('contract', path, c.clubId === null ? 'a contract with no club' : `no contract at club ${c.clubId}`)
    }
    else if (c.contract && c.contract.untilSeason < w.season && !moving.has(c.id)) r.add('contract', path, `ended with season ${c.contract.untilSeason}`)
  }

  // negotiation: an open negotiation names its clubs and its clone where they are, with a turn of its stage
  const openPairs = new Set<string>()
  w.market?.negotiations.forEach((n, i) => {
    const path = `market.negotiations.${i}`
    if ((n.status === 'closed') !== (n.end !== null)) r.add('negotiation', `${path}.end`, `${n.status} with end ${n.end}`)
    if (n.status !== 'open') return
    club(n.buyerId, `${path}.buyerId`, 'negotiation')
    if ((n.kind === 'purchase' || n.kind === 'loan') !== (n.sellerId !== null)) r.add('negotiation', `${path}.sellerId`, `a ${n.kind} with seller ${n.sellerId}`)
    club(n.sellerId, `${path}.sellerId`, 'negotiation')
    const c = w.clones[n.cloneId]
    const where = n.kind === 'purchase' || n.kind === 'loan' ? n.sellerId : n.kind === 'renewal' ? n.buyerId : null
    const owner = c?.loan ? c.loan.ownerId : c?.clubId ?? null
    if (!c) r.add('negotiation', `${path}.cloneId`, `clone ${n.cloneId} is not a living clone`)
    // WM-253: a pre-contract's clone has an owner other than the buyer (his borrower may be the buyer); WM-271: a renewal's clone
    // is at the buyer or lent by it; WM-92, WM-270: a purchase's clone is at its seller or on loan from its seller at any club
    else if (n.kind === 'pre-contract' ? c.clubId === null || owner === n.buyerId
      : n.kind === 'renewal' ? !(c.clubId === n.buyerId || c.loan?.ownerId === n.buyerId)
      : n.kind === 'purchase' ? !(c.clubId === n.sellerId || c.loan?.ownerId === n.sellerId)
      : c.clubId !== where) {
      r.add('negotiation', `${path}.cloneId`, `a ${n.kind} of clone ${n.cloneId}, which is at club ${c.clubId}`)
    }
    // WM-271: a loan holds its loan state, no fee and no terms, and turns between the buyer and the seller; WM-41: one
    // agreed that waits for a place in the borrower's squad is on the clone's turn; WM-271: one agreed by the user's club as
    // owner waits for the clone's answer (`loan.agreed`) on his turn too; WM-311: an AI buyer's request to wait for the money
    // is on the seller's turn
    if (n.kind === 'loan') {
      const agreed = n.loan?.agreed
      if (!n.loan || n.fee !== null || n.terms !== null || (n.turn === 'clone' && n.waiting?.place === undefined && agreed === undefined)) {
        r.add('negotiation', `${path}.loan`, `a loan with ${n.loan ? '' : 'no loan state, '}fee ${n.fee}, terms ${n.terms}, turn ${n.turn}`)
      } else if (agreed !== undefined && n.turn !== 'clone') {
        r.add('negotiation', `${path}.loan`, `a loan agreed at share ${agreed} on the ${n.turn} turn`)
      }
    } else if (n.stage === 'fee' ? !n.fee || n.turn === 'clone' : !n.terms || (n.turn === 'seller' && n.waiting?.money !== 'ask')) r.add('negotiation', `${path}.turn`, `turn ${n.turn} in the ${n.stage} stage`)
    const pair = `${n.buyerId}:${n.cloneId}`
    if (openPairs.has(pair)) r.add('negotiation', path, `club ${n.buyerId} has two open negotiations for clone ${n.cloneId}`)
    openPairs.add(pair)
  })

  // transfers (WM-113): the ended seasons' moves, oldest first, and the moves recorded at the season's rollover (WM-128), each
  // with a club and a fee only on a purchase; the news the season's
  const matchdays = 2 * (Math.max(2, ...w.divisions.map((d) => d.clubIds.length)) - 1)
  let lastSeason = 1
  w.transfers?.forEach(([season, win, day, cloneId, from, to, feeK], i) => {
    const path = `transfers.${i}`
    if (season < lastSeason) r.add('transfers', `${path}.0`, `season ${season} after a move of season ${lastSeason}`)
    if (season > w.season || (season === w.season && win !== 'rollover')) r.add('transfers', `${path}.0`, `a move of season ${season}'s ${win} in season ${w.season}`)
    lastSeason = Math.max(lastSeason, season)
    const top = win === 'summer' ? WM91.summer : win === 'winter' ? WM91.winter : win === 'season' ? matchdays : 0
    if (day > top || (win !== 'rollover' && day < 1)) r.add('transfers', `${path}.2`, `day ${day} outside the ${win}`)
    if (cloneId >= w.nextCloneId) r.add('transfers', `${path}.3`, `clone ${cloneId} is not below nextCloneId ${w.nextCloneId}`)
    if (from === null && to === null) r.add('transfers', path, 'a move with neither club')
    else if (feeK !== 0 && (from === null || to === null)) r.add('transfers', `${path}.6`, `a fee of ${feeK} on a move with one club`)
  })
  w.news?.forEach((n, i) => { if (n.season !== w.season) r.add('transfers', `news.${i}.season`, `an item of season ${n.season} in season ${w.season}`) })

  // press: this season's issues in order, references that resolve (§9.17)
  if (w.press) {
    const news = w.news?.length ?? 0
    if (w.press.newsCursor > news) r.add('press', 'press.newsCursor', `${w.press.newsCursor} beyond ${news} news items`)
    let number = -1
    w.press.issues.forEach((issue, i) => {
      const path = `press.issues.${i}`
      if (issue.key.season !== w.season) r.add('press', `${path}.key.season`, `an issue of season ${issue.key.season} in season ${w.season}`)
      if (issue.number <= number) r.add('press', `${path}.number`, `No. ${issue.number} after No. ${number}`)
      number = issue.number
      const items = [...(issue.lead ? [issue.lead] : []), ...issue.sections.flatMap((x) => x.items)]
      items.forEach((item) => reference(w, item, path, r))
    })
    w.press.pending.forEach((item, i) => reference(w, item, `press.pending.${i}`, r))
  }

  // identity: names, generations, shirts, rows (WM-145…WM-148)
  const generations = w.bank.generations as Record<number, number>
  const named = (n: CloneName, dnaId: number | null, path: string) => {
    if (n.firstName.trim() === '') r.add('identity', `${path}.firstName`, 'empty')
    if (!CODE.test(n.dnaCode)) r.add('identity', `${path}.dnaCode`, `${JSON.stringify(n.dnaCode)} is not three capitals`)
    const top = dnaId === null ? Infinity : generations[dnaId] ?? 0
    if (n.generation < 1 || n.generation > top) r.add('identity', `${path}.generation`, `generation ${n.generation} of DNA ${dnaId}, counted ${top}`)
  }
  const rows = (seasons: readonly { season: number }[], trophies: readonly TrophyRow[], path: string) => {
    seasons.forEach((x, i) => { if (i > 0 && x.season <= seasons[i - 1].season) r.add('identity', `${path}.seasons.${i}`, 'seasons out of order') })
    trophies.forEach((t, i) => { if (t.competition < 0 || t.competition > LAST_TROPHY) r.add('identity', `${path}.trophies.${i}`, `competition ${t.competition}`) })
  }
  const shirts = new Map<string, number>()
  for (const c of clones) {
    const path = `clones.${c.id}`
    named(c.name, c.dnaId, `${path}.name`)
    rows(c.seasons, c.trophies, path)
    if (c.shirt !== null) {
      if (c.clubId === null) r.add('identity', `${path}.shirt`, `number ${c.shirt} with no club`)
      if (c.shirt < 1 || c.shirt > 99) r.add('identity', `${path}.shirt`, `number ${c.shirt}`)
      const key = `${c.clubId}:${c.shirt}`
      if (shirts.has(key)) r.add('identity', `${path}.shirt`, `number ${c.shirt} also worn by clone ${shirts.get(key)} at club ${c.clubId}`)
      shirts.set(key, c.id)
    }
    if (w.history.retired[c.id]) r.add('identity', path, `clone ${c.id} is living and retired`)
  }
  for (const c of Object.values(w.history.retired)) { named(c.name, c.dnaId, `history.retired.${c.cloneId}.name`); rows(c.seasons, c.trophies, `history.retired.${c.cloneId}`) }
  for (const c of Object.values(w.coaches ?? {})) { named(c.name, c.dnaId, `coaches.${c.id}.name`); rows(c.seasons, c.trophies, `coaches.${c.id}`) }
  w.history.retiredCoaches.forEach((c, i) => { named(c.name, c.dnaId, `history.retiredCoaches.${i}.name`); rows(c.seasons, c.trophies, `history.retiredCoaches.${i}`) })
  w.referees?.forEach((x, i) => named(x.name, x.dnaId, `referees.${i}.name`))
  for (const [m, path] of [[w.userManager, 'userManager'], [w.retiredManager ?? null, 'retiredManager']] as const) {
    if (m) { named(m.name, m.dnaId, `${path}.name`); rows(m.seasons, m.trophies, path) }
  }
  w.news?.forEach((n, i) => { if (n.name) named(n.name, null, `news.${i}.name`) })
}

/** A newspaper item that points into the world's records: its division, league, result, news item or cup exists (§9.17). */
function reference(w: WorldJson, item: NewsItem, path: string, r: Report): void {
  const division = (d: number) => { if (d >= w.divisions.length) r.add('press', path, `${item.kind} of division ${d}`) }
  switch (item.kind) {
    case 'user-match':
      division(item.division)
      if (!w.seasonState.divisions[item.division]?.results[item.fixture]) r.add('press', path, `user-match of fixture ${item.fixture}, not played`)
      break
    case 'round': case 'table': case 'other-division': division(item.division); break
    case 'transfer': if (item.index >= (w.news?.length ?? 0)) r.add('press', path, `transfer ${item.index} beyond the news`); break
    case 'other-league': if (item.league >= w.leagues.length) r.add('press', path, `other-league of league ${item.league}`); break
    case 'cup-match':
      if (!w.seasonState.cups?.some((c) => JSON.stringify(c.cup) === JSON.stringify(item.cup))) r.add('press', path, `cup-match of a cup not played`)
      break
  }
}

/** Every error of the world's shape, or, on a world of the right shape, of its rules; none for a world that loads. */
export function validateWorld(json: unknown): WorldError[] {
  const run = (): WorldError[] => {
    const r = new Report()
    try {
      worldCheck(json, 'world', r)
      if (r.errors.length === 0) rules(json as WorldJson, r)
    } catch (e) {
      if (!(e instanceof Full)) throw e
    }
    return r.errors
  }
  if (run().length === 0) return []
  tracing = true
  try {
    return run()
  } finally {
    tracing = false
  }
}
