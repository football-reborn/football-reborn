// The first loan rows (WM-270, WM-276, WM-87): the loan state on a clone, the wage split, the return at the rollover, the loan moves
// in the record and the world's validation. Run by loans.test.ts and by specs/adapters/loans.ts.
import assert from 'node:assert/strict'

import * as engine from '../src/index.ts'
import type {
  AnswerNews, Clone, CloneId, ClubId, Command, Derived, EngineEvent, LoanStandingView, MarketDay, Negotiation, NewspaperView, Query, Role, Scan, SeasonNews, Session, Slot, TransferMove,
  TransferNews, World, WorldError, WorldJson,
} from '../src/index.ts'
import { openReport } from '../src/manager-report.ts'
import { idleOf } from '../src/ai/market-score.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

// one namespace, so that on code without loans each row fails on its own rather than the module failing to link
const {
  WM15, WM18, WM39, WM41, WM91, WM92, WM97, WM108, WM109, WM111, WM271, WM272, WM273, WM274, WM275, ageOf, aiPlan, ambitionZ, applyCommand, assertViewShape, buildDerived,
  buildPackIndex, closeSeasonNews, completeDeal, createCareer, decodeWorld, draftScore, encodeWorld, endLoanCostK, endLoanKeepsSquad, inTalks, managersOf, marketDay, moveParts, movesOf, negotiationReplies, newScan,
  newsItem, openNegotiation, openWindowTransfers, pendingArrivals, pendingDecisions, pendingDepartures, pendingOf, pendingTransfers, phi, placeAt, publishNews, releaseKeepsSquad, renewalsDue, talksAllow, retireProbability,
  returnLoan, returnLoans, rollover, runQuery, saleCandidates, seasonTaste, setClub, signClone, slotValue, stream, validateWorld, wageBillK, worldHash,
} = engine as unknown as typeof engine & LoansApi
type Share = 0 | 25 | 50 | 75 | 100
type LoanPickResult = { cloneId: CloneId; share: Share; need: { kind: 'loan'; starterId: CloneId | null; role?: Role } }
/** The loan API; local so this file links on code without it. */
interface LoansApi {
  lendClone(world: World, c: Clone, borrowerId: ClubId, share: Share): void
  wagePartK(c: Clone, k: ClubId): number
  loansOut(world: World, k: ClubId): Clone[]
  loansIn(world: World, k: ClubId): Clone[]
  ownerYes(world: World, day: MarketDay, c: Clone, share: Share, listed: boolean): number
  loanScore(world: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, season: number, talks: number, listed: boolean): { score: number; reason: 'place' | 'level' | 'stay' }
  loanJoinChance(world: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, listed: boolean): number
  loanLevel(world: World, k: ClubId, c: Clone, z: number): number
  aiLoanList(world: World, k: ClubId, day: MarketDay): Set<CloneId>
  onLoanList(world: World, day: MarketDay, c: Clone): boolean
  openLoan(session: Session, borrowerId: ClubId, cloneId: CloneId, share: Share, need: unknown, day?: number): EngineEvent[]
  loanPick(world: World, d: Derived, day: MarketDay, k: ClubId, scan: Scan, probe?: { only: Clone; ignore?: 'share' | 'join' }): LoanPickResult | null
  loanStanding(world: World, d: Derived, day: MarketDay, c: Clone): { standing: string; clubs: number }
  loanDepthPick(world: World, d: Derived, day: MarketDay, k: ClubId, scan: Scan): LoanPickResult | null
  loanReservePick(world: World, d: Derived, day: MarketDay, k: ClubId, scan: Scan): LoanPickResult | null
  aiLoanFor(session: Session, k: ClubId, memo: MarketDay, scan: Scan, day: number, reserveOnly?: boolean): EngineEvent[]
  endLoanCostK(world: World, clone: Clone): number
  aiEndsLoan(world: World, k: ClubId, c: Clone, day: MarketDay): boolean
  WM271: { maxOffers: number }
  WM272: Record<string, number>
  WM273: { refuseBelow: number; levelW: number }
}
const {
  lendClone, wagePartK, loansOut, loansIn, ownerYes, loanScore, loanJoinChance, loanLevel, aiLoanList, onLoanList, openLoan, loanPick, loanDepthPick, loanReservePick, aiLoanFor, aiEndsLoan,
} = engine as unknown as LoansApi

interface LoanInfo { ownerId: ClubId; share: number; ownerMatches: number | null }
type LoanClone = Clone & { loan?: LoanInfo; loanListed?: true }
type LoanNews = Omit<TransferNews, 'kind'> & { kind: TransferNews['kind'] | 'loan' | 'loan-return'; share?: number }
type Move8 = [...TransferMove, 'loan' | 'return']
interface SeasonNewsLike { season: number; news?: LoanNews[]; transfers?: (TransferMove | Move8)[] }
type LoanMove = { season: number; window: TransferNews['window']; day: number; fromClubId: ClubId | null; toClubId: ClubId | null; feeK: number; loan: 'loan' | 'return' | null }
type LoanNegotiation = Omit<Negotiation, 'kind'> & { kind: Negotiation['kind'] | 'loan'; loan?: { round: number; offer: Share; counter: Share | null } }
type LoanAnswer = Omit<AnswerNews, 'kind'> & { kind: AnswerNews['kind'] | 'loan'; share?: number }

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const SEED = 'g130'
const SEED_002 = 'g130'   // LOAN-002's own seed; the board keeps the user (boardKeepsUser), so the sacking that moved it to g130-2 no longer ends the walk
const SEED_035 = 'g131'   // LOAN-035's own seed; its first day 2 has no AI bid waiting for the user, so only the row's own talks are in the replies

function ok(s: Session, cmd: unknown): EngineEvent[] {
  const r = applyCommand(s, cmd as Command)
  assert.ok(r.ok, `${(cmd as { type?: string }).type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
function refused(s: Session, cmd: unknown, code: string): void {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before, `${JSON.stringify(cmd)} changed the session`)
}
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} against ${b}`)
const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const ais = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)

/** Answers every decision but the replies to the negotiations in `keep`: walks away from a reply, the auto lineup, the emergency signing. */
function settle(s: Session, keep: ReadonlySet<number> = new Set()): void {
  for (;;) {
    const d = pendingDecisions(s).find((x) => !(x.kind === 'negotiation-reply' && keep.has(x.negotiationId)))
    if (!d) return
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else assert.fail(`unexpected decision ${d.kind}`)
  }
}
/** One move of the career: the next matchday played or the next window day, every other decision settled. */
function step(s: Session, keep: ReadonlySet<number> = new Set()): EngineEvent[] {
  settle(s, keep)
  return ok(s, { type: s.world.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
}
function copy(w: World): Session {
  const x = structuredClone(w)
  return { pack, world: x, derived: buildDerived(x), journal: [], version: 0, boardKeepsUser: true }
}
const isAt = (w: World, at: World['phase']) => JSON.stringify(w.phase) === JSON.stringify(at)
const worlds = new Map<string, World>()
/** The career on `seed` at phase `at` of season 1, every reply walked away from on the way; a fresh copy each call. */
function career(seed: string, at: World['phase']): Session {
  const key = `${seed}:${JSON.stringify(at)}`
  if (!worlds.has(key)) {
    const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    while (!isAt(s.world, at)) {
      assert.equal(s.world.season, 1, `${JSON.stringify(at)} not reached in season 1`)
      step(s)
    }
    worlds.set(key, s.world)
  }
  return copy(worlds.get(key)!)
}
/** Clone `c` stays in the world through the end of season `season` (WM-36's retirement draw). */
const staysOn = (w: World, c: Clone, season = w.season) =>
  stream(w.seed, 'retire', season, c.id).next() >= retireProbability(ageOf(c, season + 1), c.role, c.longevityShift)
/**
 * An eligible clone of club `A` to lend: under contract not on a youth agreement, at a wage and beyond the season, not in the club's
 * current auto-lineup, the highest id that `extra` accepts.
 */
function lendCandidate(s: Session, A: ClubId, extra: (c: Clone) => boolean = () => true): Clone {
  const w = s.world, starters = new Set(marketDay(w, s.derived).lineup(A)?.starters ?? [])
  const c = Object.values(w.clones)
    .filter((c) => c.clubId === A && !c.loan && eligible(w, c) && c.contract && !c.contract.academy && c.contract.wageK > 0 && c.contract.untilSeason > w.season && !starters.has(c.id) && extra(c))
    .sort((a, b) => b.id - a.id)[0]
  assert.ok(c, `club ${A}: a clone to lend`)
  return c
}

/**
 * LOAN-001 (WM-87, WM-270): a loan signs the clone at the borrower as an arrival and keeps his owner in the loan record; the borrower
 * pays his share of the wage each matchday, the owner the rest, in their wage bills, ledgers and wage rooms; the next season's bill
 * counts his whole wage at the owner and none at the borrower.
 */
export function loan001(): void {
  const s = career(SEED, { kind: 'matchday', next: 1 }), w = s.world
  const twin = copy(w)
  const [A, B] = ais(w)
  const C = ais(w).find((k) => k !== A && k !== B)!
  assert.ok(A !== undefined && B !== undefined && C !== undefined, 'three AI clubs')
  const c = lendCandidate(s, A)
  const id = c.id, beforeMatches = c.clubMatches, wage = c.contract!.wageK, part = Math.round((wage * 25) / 100)
  const billsTwin = { A: wageBillK(twin.world, A), B: wageBillK(twin.world, B) }
  const roomsTwin = { A: aiPlan(twin.world, A).wageRoomK, B: aiPlan(twin.world, B).wageRoomK }
  // the AI clubs' own loans of the summer window (WM-275) stay as they are; the new loan joins them
  const outBefore = loansOut(w, A), inBefore = loansIn(w, B)
  lendClone(w, c, B, 25)
  const lent = w.clones[id] as LoanClone
  assert.equal(lent.clubId, B)
  assert.deepEqual(lent.loan, { ownerId: A, share: 25, ownerMatches: beforeMatches })
  assert.equal(lent.joinedSeason, w.season)
  assert.equal(lent.clubMatches, 0)
  const byId = (xs: Clone[]) => [...xs].sort((x, y) => x.id - y.id)
  assert.deepEqual(loansOut(w, A), byId([...outBefore, lent]))
  assert.deepEqual(loansIn(w, B), byId([...inBefore, lent]))
  assert.equal(wagePartK(lent, B), part)
  assert.equal(wagePartK(lent, A), wage - part)
  assert.equal(wagePartK(lent, C), 0)
  assert.equal(wageBillK(w, A), billsTwin.A - part)
  assert.equal(wageBillK(w, B), billsTwin.B + part)
  near(aiPlan(w, B).wageRoomK, roomsTwin.B - 38 * part, 'B\'s wage room')
  near(aiPlan(w, A).wageRoomK, roomsTwin.A + 38 * part, 'A\'s wage room')
  // WM-87: a loan ends with its season, so the next season's bill counts his whole wage at his owner
  near(aiPlan(w, A, undefined, false, true).wageRoomK, aiPlan(twin.world, A, undefined, false, true).wageRoomK, 'A\'s next season room')
  near(aiPlan(w, B, undefined, false, true).wageRoomK, aiPlan(twin.world, B, undefined, false, true).wageRoomK, 'B\'s next season room')
  // one matchday on both: each club's ledger pays its part
  step(s)
  step(twin)
  assert.equal(s.world.clubs[A].finance.season.wagesK, twin.world.clubs[A].finance.season.wagesK - part)
  assert.equal(s.world.clubs[B].finance.season.wagesK, twin.world.clubs[B].finance.season.wagesK + part)
}

/**
 * LOAN-002 (WM-270, WM-276): at the rollover a loan ends: the clone returns to his owner with the matches he had there, no loan, no
 * shirt and the season he joined in, a loan-return item of the rollover from the borrower to the owner comes before the expiry items,
 * and the transfer record keeps it as a move; a clone lent in his last season expires from his owner.
 */
export function loan002(): void {
  const s = career(SEED_002, { kind: 'matchday', next: 38 }), w = s.world
  const busy = new Set<number>([
    ...(w.pendingTransfers ?? []).map((t) => t.cloneId),
    ...(w.market?.negotiations ?? []).map((n) => n.cloneId),
  ])
  // the first AI club with a clone in his last season to lend (the AI clubs renew theirs in the windows), and another AI club
  const last = (k: ClubId) => Object.values(w.clones)
    .filter((c) => c.clubId === k && !c.loan && c.contract && !c.contract.academy && c.contract.untilSeason === w.season && staysOn(w, c) && !busy.has(c.id) && c.joinedSeason !== w.season)
    .sort((a, b) => a.id - b.id)[0]
  const A = ais(w).find((k) => last(k) !== undefined), B = ais(w).find((k) => k !== A)
  assert.ok(A !== undefined && B !== undefined, 'an AI club with a clone in his last season to lend, and another AI club')
  // a clone with no move this season, so the return is his only move (the AI's matchday signings change who A bought)
  const c = lendCandidate(s, A, (x) => staysOn(w, x) && !busy.has(x.id) && movesOf(w, x.id).length === 0)
  const x = last(A)!
  const beforeMatches = c.clubMatches, wage = c.contract!.wageK
  lendClone(w, c, B, 50)
  lendClone(w, x, B, 50)
  assert.equal(w.clones[c.id].clubId, B)
  assert.equal(w.clones[x.id].clubId, B)
  // play the last matchday and stop at the season's end
  step(s)
  assert.deepEqual([w.season, w.phase], [1, { kind: 'season-end', stage: { name: 'summary' } }])
  // the shirt right after the rollover: call rollover directly at the season's end
  const end = copy(w)
  rollover(end)
  assert.equal((end.world.clones[c.id] as LoanClone).clubId, A, 'back at his owner right after the rollover')
  assert.equal((end.world.clones[c.id] as LoanClone).shirt, null, 'no shirt right after the rollover')
  // the normal rollover, youth draft and summer-window day 1
  ok(s, { type: 'continue' })
  while (w.phase.kind === 'season-end') ok(s, { type: 'auto-draft-youth' })
  assert.deepEqual([w.season, w.phase], [2, { kind: 'summer-window', day: 1 }])
  const back = w.clones[c.id] as LoanClone
  assert.equal(back.clubId, A)
  assert.equal(back.loan, undefined)
  assert.equal(back.clubMatches, beforeMatches)
  assert.equal(back.joinedSeason, 1)
  const news = (w.news ?? []) as LoanNews[]
  const returns = news.filter((n) => n.season === 2 && n.kind === 'loan-return' && n.cloneId === c.id)
  assert.equal(returns.length, 1, 'one loan-return item for the clone')
  assert.deepEqual(returns[0], {
    season: 2, window: 'rollover', day: 0, kind: 'loan-return', cloneId: c.id, fromClubId: B, toClubId: A,
    feeK: 0, wageK: wage, years: 0, name: null, share: 50,
  })
  const returnAt = news.indexOf(returns[0])
  const expiryAt = news.flatMap((n, i) => (n.season === 2 && n.kind === 'expiry' ? [i] : []))
  assert.ok(expiryAt.length > 0, 'an expiry item of season 2')
  assert.ok(expiryAt.every((i) => returnAt < i), 'the loan-return comes before every expiry item')
  const moves = movesOf(w, c.id) as unknown as LoanMove[]
  assert.equal(moves.length, 1, 'lendClone publishes no item, so the return is his only move')
  assert.deepEqual(moves.at(-1), { season: 2, window: 'rollover', day: 0, fromClubId: B, toClubId: A, feeK: 0, loan: 'return' })
  // the second clone, lent in his last season, expires from his owner
  const xNow = w.clones[x.id] as LoanClone
  assert.equal(xNow.clubId, null, 'a free agent')
  assert.equal(xNow.contract, null)
  const expired = news.find((n) => n.season === 2 && n.kind === 'expiry' && n.cloneId === x.id)
  assert.ok(expired, 'the expiry item of the second clone')
  assert.equal(expired.fromClubId, A, 'expiry from his owner')
}

/**
 * LOAN-003 (WM-276): a loan and its return are transfer-news kinds whose moves the record keeps as eight values, the eighth `loan` or
 * `return`; the world's validation accepts a loan, a loan listing and those moves, and refuses a share outside the five, a loan from
 * the clone's own club or from a club not in the world, and an eighth value other than loan or return.
 */
export function loan003(): void {
  const c1 = 11 as CloneId, c2 = 12 as CloneId, c3 = 13 as CloneId
  const k1 = 101 as ClubId, k2 = 102 as ClubId, k3 = 103 as ClubId
  const purchase: LoanNews = { season: 1, window: 'summer', day: 3, kind: 'purchase', cloneId: c1, fromClubId: k1, toClubId: k2, feeK: 300, wageK: 10, years: 2, name: null }
  const loan: LoanNews = { season: 1, window: 'summer', day: 3, kind: 'loan', cloneId: c2, fromClubId: k2, toClubId: k3, feeK: 0, wageK: 20, years: 0, name: null, share: 25 }
  const ret: LoanNews = { season: 1, window: 'summer', day: 3, kind: 'loan-return', cloneId: c3, fromClubId: k3, toClubId: k2, feeK: 0, wageK: 20, years: 0, name: null, share: 25 }
  const past: SeasonNewsLike = { season: 2, news: [purchase, loan, ret] }
  closeSeasonNews(past as unknown as SeasonNews)
  assert.deepEqual(past.transfers, [
    [1, 'summer', 3, purchase.cloneId, purchase.fromClubId, purchase.toClubId, 300],
    [1, 'summer', 3, loan.cloneId, loan.fromClubId, loan.toClubId, 0, 'loan'],
    [1, 'summer', 3, ret.cloneId, ret.fromClubId, ret.toClubId, 0, 'return'],
  ])
  const loansOf = (id: number) => (movesOf(past as unknown as SeasonNews, id) as unknown as LoanMove[]).map((m) => m.loan)
  assert.deepEqual(loansOf(purchase.cloneId), [null])
  assert.deepEqual(loansOf(loan.cloneId), ['loan'])
  assert.deepEqual(loansOf(ret.cloneId), ['return'])

  // the world's validation: a loan, a loan listing and an 8-value move are accepted
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world
  const [A, B] = ais(w)
  assert.ok(A !== undefined && B !== undefined, 'two AI clubs')
  const c = lendCandidate(s, A)
  const listed = Object.values(w.clones).find((x) => x.clubId === A && x.id !== c.id)
  assert.ok(listed, 'another clone of the owner')
  lendClone(w, c, B, 25)
  ;(listed as LoanClone).loanListed = true
  const json = structuredClone(encodeWorld(w))
  assert.deepEqual(validateWorld(json), [])
  const lentOf = (j: WorldJson) => (j.clones as unknown as Record<number, LoanClone>)[c.id]
  const broken = (change: (j: WorldJson) => void): WorldError[] => {
    const x = structuredClone(json)
    change(x)
    return validateWorld(x)
  }
  const hasPath = (errors: WorldError[], path: string, what: string) => {
    assert.ok(errors.length > 0, `${what}: no error`)
    assert.ok(errors.some((e) => e.path === path || e.path.endsWith(`.${path}`)), `${what}: no error at ${path} in ${JSON.stringify(errors.map((e) => [e.code, e.path]))}`)
  }
  hasPath(broken((j) => { lentOf(j).loan!.share = 30 }), `clones.${c.id}.loan.share`, 'a share of 30')
  hasPath(broken((j) => { lentOf(j).loan!.ownerId = lentOf(j).clubId! }), `clones.${c.id}.loan.ownerId`, 'a loan from the clone\'s own club')
  hasPath(broken((j) => { lentOf(j).loan!.ownerId = 9999 as ClubId }), `clones.${c.id}.loan.ownerId`, 'a loan from a club not in the world')
  const badMove = broken((j) => { (j as unknown as { transfers: unknown[] }).transfers = [[1, 'summer', 3, c.id, A, B, 0, 'x']] })
  assert.ok(badMove.length > 0, 'an eighth value other than loan or return')
  assert.ok(badMove.some((e) => e.path.startsWith('world.transfers.0') || e.path.startsWith('transfers.0')), JSON.stringify(badMove.map((e) => [e.code, e.path])))
}

// ---------- The loan negotiation (WM-271…WM-276) ----------

const RICH = 5_000_000
const rich = (w: World, ks: readonly ClubId[]) => {
  for (const k of ks) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH })
}
/** The lowest-id clone meeting `pred`; fails when none does. */
function lowest(w: World, pred: (c: Clone) => boolean): Clone {
  const c = Object.values(w.clones).filter(pred).sort((a, b) => a.id - b.id)[0]
  assert.ok(c, 'a clone matching the condition')
  return c
}
/** A subset of the fields of a news, answer or negotiation object. */
const pick = (o: unknown, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, (o as Record<string, unknown>)[k]]))
const within = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`)
const clubEligible = (w: World, c: Clone) => c.clubId !== null && c.contract !== null && !c.contract.academy && c.contract.untilSeason >= w.season && eligible(w, c)
const openLoanFor = (w: World, cloneId: CloneId): LoanNegotiation => {
  const n = (w.market?.negotiations ?? []).map((x) => x as unknown as LoanNegotiation).find((x) => x.kind === 'loan' && x.cloneId === cloneId && x.status === 'open')
  assert.ok(n, `an open loan negotiation for clone ${cloneId}`)
  return n
}
const anyLoanFor = (w: World, cloneId: CloneId): LoanNegotiation => {
  const n = (w.market?.negotiations ?? []).map((x) => x as unknown as LoanNegotiation).find((x) => x.kind === 'loan' && x.cloneId === cloneId)
  assert.ok(n, `a loan negotiation for clone ${cloneId}`)
  return n
}
const placeW = (age: number): number => (age <= WM97.placeAge.young ? WM97.placeAge.youngW : age >= WM97.placeAge.old ? WM97.placeAge.oldW : 1)
// WM-273's score of a loan with the taste of the talks given: place and past as WM-97's, the loan's own level (DEC-137)
function estimateLoanScore(w: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, talks: number, listed: boolean): number {
  const z = ambitionZ(c)
  const p = moveParts(w, d, day, k, c, z)
  const amb = WM97.weight * Math.min(2, Math.max(0, 1 + z))
  const ownerPlace = listed ? amb * placeW(ageOf(c, w.season)) * placeAt(d, day, c.clubId!, c) : 0
  const taste = WM97.tasteSeason * seasonTaste(w, c.id) + WM97.tasteTalks * talks
  return p.place + ownerPlace + loanLevel(w, k, c, z) + p.past + taste - 0.25
}
const shareList: readonly Share[] = [0, 25, 50, 75, 100]

/**
 * LOAN-004 (WM-271): the checks of a loan opening, in order, each refusing without moving the session: window-closed on a matchday,
 * unknown-clone, own-clone (the user's own and one he lent), not-loanable, academy, on-loan, clone-in-talks, lent-this-season,
 * negotiation-limit (WM92.maxOpenUser open talks, 12), invalid-amount (a share outside the five or not an integer), budget-negative (a share above 0
 * with the budget below 0, while 0 opens); 32 with pending arrivals and loans out no longer refuses a loan opening.
 */
export function loan004(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  const [A, B] = ais(w)
  assert.ok(A !== undefined && B !== undefined, 'two AI clubs')
  const own = lowest(w, (c) => c.clubId === user && eligible(w, c) && c.contract !== null && !c.contract.academy && !inTalks(w, c.id))
  const cmd = (cloneId: unknown, share: unknown = 50): Record<string, unknown> => ({ type: 'open-negotiation', cloneId, loanShare: share })

  // 1. window-closed: on a matchday
  const md = copy(w)
  md.world.phase = { kind: 'matchday', next: 1 }
  refused(md, cmd(own.id), 'window-closed')

  // 2. unknown-clone
  assert.ok(!Object.hasOwn(w.clones, 9_999_999))
  refused(s, cmd(9_999_999), 'unknown-clone')

  // 3. own-clone: the user's clone, and one the user lent
  refused(s, cmd(own.id), 'own-clone')
  const own2 = lowest(w, (c) => c.clubId === user && eligible(w, c) && c.contract !== null && !c.contract.academy && !inTalks(w, c.id) && c.id !== own.id)
  const csLent = copy(w)
  lendClone(csLent.world, csLent.world.clones[own2.id], A, 25)
  refused(csLent, cmd(own2.id), 'own-clone')

  // 4. not-loanable: a free agent
  const free = lowest(w, (c) => c.clubId === null && eligible(w, c))
  refused(s, cmd(free.id), 'not-loanable')

  // 5. academy: a clone aged 15 or less
  const academy = lowest(w, (c) => c.clubId !== null && c.clubId !== user && ageOf(c, w.season) < WM39.eligibleAge)
  refused(s, cmd(academy.id), 'academy')

  // 6. on-loan
  const loanable = lowest(w, (c) => c.clubId === A && clubEligible(w, c) && !inTalks(w, c.id) && c.joinedSeason !== w.season)
  const csOnLoan = copy(w)
  lendClone(csOnLoan.world, csOnLoan.world.clones[loanable.id], B, 25)
  refused(csOnLoan, cmd(loanable.id), 'on-loan')

  // 7. clone-in-talks: a clone in renewal talks with his club 
  const talked = lowest(w, (c) => c.clubId === A && clubEligible(w, c) && !inTalks(w, c.id) && c.joinedSeason !== w.season && c.id !== loanable.id)
  const csTalks = copy(w)
  openNegotiation(csTalks, A, talked.id, null)
  assert.ok(inTalks(csTalks.world, talked.id))
  refused(csTalks, cmd(talked.id), 'clone-in-talks')

  // 8. lent-this-season: a clone lent earlier this season and back 
  const lentBack = lowest(w, (c) => c.clubId === A && clubEligible(w, c) && !inTalks(w, c.id) && c.loan === undefined && c.lentSeason !== w.season && c.id !== loanable.id && c.id !== talked.id)
  const csLentBack = copy(w)
  csLentBack.world.clones[lentBack.id].lentSeason = w.season
  refused(csLentBack, cmd(lentBack.id), 'lent-this-season')

  // 9. negotiation-limit: WM92.maxOpenUser (12) open purchase/free-agent/pre-contract/loan talks of the user's club
  const target = lowest(w, (c) => c.clubId === A && clubEligible(w, c) && !inTalks(w, c.id) && c.lentSeason !== w.season && ![loanable.id, talked.id, lentBack.id].includes(c.id))
  const csLimit = copy(w)
  const talkers = Object.values(w.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && clubEligible(w, c) && !inTalks(w, c.id) && c.lentSeason !== w.season && c.id !== target.id)
    .sort((a, b) => a.id - b.id).slice(0, WM92.maxOpenUser)
  assert.equal(talkers.length, WM92.maxOpenUser, 'a clone for each of the user\'s open talks')
  for (const x of talkers) openNegotiation(csLimit, user, x.id, { feeK: 1 }, null)
  assert.equal((csLimit.world.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.buyerId === user && n.kind !== 'renewal').length, WM92.maxOpenUser)
  refused(csLimit, cmd(target.id), 'negotiation-limit')

  // 10. invalid-amount: a share outside the five or not an integer
  refused(s, cmd(target.id, 30), 'invalid-amount')
  refused(s, cmd(target.id, 2.5), 'invalid-amount')

  // 11. budget-negative: a share above 0 with the user's budget below 0, while share 0 opens
  const csBudget = copy(w)
  csBudget.world.clubs[user].finance.budgetK = -1
  refused(csBudget, cmd(target.id, 25), 'budget-negative')
  ok(csBudget, cmd(target.id, 0))
  const opened = openLoanFor(csBudget.world, target.id)
  assert.deepEqual([opened.kind, opened.buyerId, opened.sellerId, opened.stage, opened.fee, opened.terms, opened.turn, opened.loan],
    ['loan', user, target.clubId, 'fee', null, null, 'seller', { round: 1, offer: 0, counter: null }])

  // 12. The user's eligible clones + pending arrivals + loans out = 32 no longer refuses a loan opening
  const csFull = copy(w)
  const count = Object.values(csFull.world.clones).filter((c) => c.clubId === user && eligible(csFull.world, c)).length
    + (csFull.world.pendingTransfers ?? []).filter((p) => p.buyerId === user).length + loansOut(csFull.world, user).length
  const freeIds = Object.values(csFull.world.clones).filter((c) => c.clubId === null && eligible(csFull.world, c)).map((c) => c.id).slice(0, 32 - count)
  assert.equal(count + freeIds.length, 32, 'the user\'s squad filled to 32')
  ;(csFull.world.pendingTransfers ??= []).push(...freeIds.map((id) => ({
    cloneId: id, buyerId: user, sellerId: A, feeK: 0, wageK: 1, years: 1, agreedSeason: w.season, agreedMatchday: 1, window: 'summer' as const, season: w.season, bidders: 1,
  })))
  ok(csFull, cmd(target.id))
  const fullLoan = csFull.world.market!.negotiations.at(-1)!
  assert.deepEqual([fullLoan.kind, fullLoan.buyerId, fullLoan.cloneId, fullLoan.status], ['loan', user, target.id, 'open'])
}

/**
 * LOAN-005 (WM-272, WM-273, WM-276): the owner agrees and the clone joins. The user offers share 50 for an AI club's eligible
 * non-starter aged 24 or more not on a loan list; the owner's draw is 0 and the clone's taste +3; one window day later the loan is
 * completed: the clone is at the user's club with loan.share 50, the user's wage bill holds round(wage / 2) of him, one loan item
 * and one answer item are published, and no reply waits for him.
 */
export function loan005(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  const day = marketDay(w, s.derived)
  const c = lowest(w, (x) => x.clubId !== null && x.clubId !== user && clubEligible(w, x) && ageOf(x, w.season) >= 24 && !inTalks(w, x.id)
    && x.joinedSeason !== w.season && !(day.lineup(x.clubId)?.starters ?? []).includes(x.id))
  const owner = c.clubId!, wage = c.contract!.wageK
  assert.equal(onLoanList(w, day, c), false, 'the clone is not on a loan list')
  s.harness = {
    answerU: (n) => (n.kind === 'loan' && n.cloneId === c.id ? 0 : undefined),
    taste: (n) => (n.kind === 'loan' && n.cloneId === c.id ? 3 : undefined),
  }
  const billBefore = wageBillK(w, user)
  ok(s, { type: 'open-negotiation', cloneId: c.id, loanShare: 50 })
  const n = openLoanFor(w, c.id)
  assert.deepEqual([n.kind, n.buyerId, n.sellerId, n.stage, n.fee, n.terms, n.turn, n.loan],
    ['loan', user, owner, 'fee', null, null, 'seller', { round: 1, offer: 50, counter: null }])
  assert.ok(loanScore(w, s.derived, day, user, c, seasonTaste(w, c.id), 3, onLoanList(w, day, c)).score >= WM273.refuseBelow, 'the clone joins with taste +3')
  step(s)
  assert.deepEqual([n.status, w.phase], ['completed', { kind: 'summer-window', day: 3 }])
  const at = w.clones[c.id] as LoanClone
  assert.equal(at.clubId, user)
  assert.equal(at.loan?.ownerId, owner)
  assert.equal(at.loan?.share, 50)
  const part = Math.round((wage * 50) / 100)
  assert.equal(wagePartK(at, user), part)
  assert.equal(wageBillK(w, user), billBefore + part)
  const item = (w.news ?? []).find((x) => x.kind === 'loan' && x.cloneId === c.id)
  assert.ok(item, 'one loan news item')
  assert.deepEqual(pick(item, ['kind', 'season', 'window', 'day', 'cloneId', 'fromClubId', 'toClubId', 'feeK', 'wageK', 'years', 'name', 'share']), {
    kind: 'loan', season: 1, window: 'summer', day: 3, cloneId: c.id, fromClubId: owner, toClubId: user, feeK: 0, wageK: wage, years: 0, name: null, share: 50,
  })
  const ans = (w.answers ?? []).map((a) => a as unknown as LoanAnswer).find((a) => a.negotiationId === n.id)
  assert.ok(ans, 'an answer item for the completed loan')
  assert.deepEqual(pick(ans, ['kind', 'answer', 'share', 'end', 'cloneId', 'sellerId', 'negotiationId', 'feeK']), {
    kind: 'loan', answer: 'completed', share: 50, end: null, cloneId: c.id, sellerId: owner, negotiationId: n.id, feeK: 0,
  })
  for (const k of [user, owner]) {
    assert.ok(!negotiationReplies(w, k).some((d) => d.kind === 'negotiation-reply' && d.negotiationId === n.id), `no reply for ${k}`)
  }
}

/**
 * LOAN-006 (WM-271, WM-272, WM-273): the owner counters at the lowest share above the offer whose ownerYes is at least 0.5; the
 * user's counter not above his last offer fails invalid-amount, one below the counter is a new offer (round 2), and after the third
 * offer the owner's draw 0.999 ends the talks rejected with no counter. In a second copy accept completes at the counter's share;
 * in a third a new offer at or above the counter completes at once at the offered share.
 */
export function loan006(): void {
  assert.equal(WM271.maxOffers, 3)
  const base = career(SEED, { kind: 'summer-window', day: 2 }), w0 = base.world, user = w0.userClubId!
  rich(w0, [user, ...ais(w0)])
  const day0 = marketDay(w0, base.derived)
  const c = lowest(w0, (x) => x.clubId !== null && x.clubId !== user && clubEligible(w0, x) && ageOf(x, w0.season) >= 24 && !inTalks(w0, x.id)
    && x.joinedSeason !== w0.season && !(day0.lineup(x.clubId)?.starters ?? []).includes(x.id)
    && !onLoanList(w0, day0, x) && x.contract !== null && x.contract.untilSeason <= w0.season
    && ownerYes(w0, day0, x, 0, false) < 0.5 && ownerYes(w0, day0, x, 25, false) < 0.5
    && ownerYes(w0, day0, x, 50, false) < 0.5 && ownerYes(w0, day0, x, 100, false) >= 0.5)
  assert.equal(onLoanList(w0, day0, c), false, 'not on a loan list')
  assert.ok(ownerYes(w0, day0, c, 0, false) < 0.5, 'ownerYes at 0 below 0.5')
  assert.ok(ownerYes(w0, day0, c, 100, false) >= 0.5, 'ownerYes at 100 at least 0.5')
  const expectedCounter = (s: Session, offer: Share): Share => {
    const day = marketDay(s.world, s.derived)
    const x = s.world.clones[c.id]
    const sh = shareList.filter((v) => v > offer).find((v) => ownerYes(s.world, day, x, v, false) >= 0.5)
    assert.ok(sh !== undefined, `a counter above ${offer}`)
    return sh
  }
  const setup = (taste: number) => {
    const s = copy(w0)
    s.harness = {
      answerU: (n) => (n.kind === 'loan' && n.cloneId === c.id ? 0.999 : undefined),
      taste: (n) => (n.kind === 'loan' && n.cloneId === c.id ? taste : undefined),
    }
    ok(s, { type: 'open-negotiation', cloneId: c.id, loanShare: 0 })
    const n = openLoanFor(s.world, c.id)
    const first = expectedCounter(s, 0)
    step(s)
    assert.deepEqual([n.status, n.turn, n.loan?.counter], ['open', 'buyer', first])
    return { s, n, first }
  }

  // first copy: counter, invalid-amount, new offer 25, owner's second counter, third offer 50, rejected with no counter
  const one = setup(3)
  refused(one.s, { type: 'counter', negotiationId: one.n.id, loanShare: 0 }, 'invalid-amount')
  ok(one.s, { type: 'counter', negotiationId: one.n.id, loanShare: 25 })
  assert.deepEqual([one.n.loan?.round, one.n.loan?.offer, one.n.turn], [2, 25, 'seller'])
  const second = expectedCounter(one.s, 25)
  step(one.s)
  assert.deepEqual([one.n.status, one.n.turn, one.n.loan?.counter], ['open', 'buyer', second])
  ok(one.s, { type: 'counter', negotiationId: one.n.id, loanShare: 50 })
  assert.deepEqual([one.n.loan?.round, one.n.loan?.offer, one.n.turn], [3, 50, 'seller'])
  step(one.s)
  assert.deepEqual([one.n.status, one.n.end, one.n.loan?.counter], ['closed', 'rejected', null])

  // second copy: accept the counter completes the loan at the counter's share (taste +3)
  const two = setup(3)
  ok(two.s, { type: 'accept', negotiationId: two.n.id })
  assert.equal(two.n.status, 'completed')
  const twoClone = two.s.world.clones[c.id] as LoanClone
  assert.equal(twoClone.clubId, user)
  assert.equal(twoClone.loan?.share, two.first)
  const twoItem = (two.s.world.news ?? []).find((x) => x.kind === 'loan' && x.cloneId === c.id)
  assert.ok(twoItem)
  assert.equal(twoItem.share, two.first)

  // third copy: a new offer at or above the counter completes at once at the offered share
  const three = setup(3)
  ok(three.s, { type: 'counter', negotiationId: three.n.id, loanShare: 100 })
  assert.equal(three.n.status, 'completed')
  const threeClone = three.s.world.clones[c.id] as LoanClone
  assert.equal(threeClone.clubId, user)
  assert.equal(threeClone.loan?.share, 100)
  const threeItem = (three.s.world.news ?? []).find((x) => x.kind === 'loan' && x.cloneId === c.id)
  assert.ok(threeItem)
  assert.equal(threeItem.share, 100)
}

/**
 * LOAN-007 (WM-272, WM-273, WM-276): the owner's draw between p and the end bar ends the talks rejected with an answer item ended
 * rejected; in a second copy the owner agrees (draw 0) but the clone refuses with taste -3 a move to a less popular club with no
 * place there: end refused with his main reason, he stays at his club, and the answer item carries the refusal.
 */
export function loan007(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  const day = marketDay(w, s.derived)
  const c = lowest(w, (x) => x.clubId !== null && x.clubId !== user && clubEligible(w, x) && !inTalks(w, x.id) && x.joinedSeason !== w.season
    && !(day.lineup(x.clubId)?.starters ?? []).includes(x.id))
  const owner = c.clubId!, share: Share = 50
  const p = ownerYes(w, day, c, share, false)
  const u = p + (1 - p) * 0.1
  assert.ok(u > p && u < p + (1 - p) * 0.25, 'the draw sits between p and the end bar')
  s.harness = {
    answerU: (n) => (n.kind === 'loan' && n.cloneId === c.id ? u : undefined),
    taste: (n) => (n.kind === 'loan' && n.cloneId === c.id ? 3 : undefined),
  }
  ok(s, { type: 'open-negotiation', cloneId: c.id, loanShare: share })
  const n = openLoanFor(w, c.id)
  step(s)
  assert.deepEqual([n.status, n.end], ['closed', 'rejected'])
  assert.equal(w.clones[c.id].clubId, owner)
  assert.equal((w.clones[c.id] as LoanClone).loan, undefined)
  assert.equal((w.news ?? []).some((x) => x.kind === 'loan' && x.cloneId === c.id), false)
  const ans = (w.answers ?? []).map((a) => a as unknown as LoanAnswer).find((a) => a.negotiationId === n.id)
  assert.ok(ans, 'an answer item for the owner\'s end')
  assert.deepEqual(pick(ans, ['kind', 'answer', 'end', 'share', 'cloneId', 'sellerId', 'negotiationId', 'feeK']), {
    kind: 'loan', answer: 'ended', end: 'rejected', share, cloneId: c.id, sellerId: owner, negotiationId: n.id, feeK: 0,
  })

  // second copy: a less popular borrower with no place there, the clone refuses with taste -3
  const src = career(SEED, { kind: 'summer-window', day: 2 })
  rich(src.world, [user, ...ais(src.world)])
  src.world.clubs[user].popularity = 26
  const s2 = copy(src.world), w2 = s2.world, user2 = w2.userClubId!
  const d2 = s2.derived, day2 = marketDay(w2, d2)
  const c2 = lowest(w2, (x) => x.clubId !== null && x.clubId !== user2 && clubEligible(w2, x) && !inTalks(w2, x.id) && x.joinedSeason !== w2.season
    && placeAt(d2, day2, user2, x) === 0 && estimateLoanScore(w2, d2, day2, user2, x, -3, false) < WM273.refuseBelow)
  const owner2 = c2.clubId!
  assert.ok(w2.clubs[user2].popularity < w2.clubs[owner2].popularity, 'the borrower is less popular')
  assert.equal(placeAt(d2, day2, user2, c2), 0, 'no place at the borrower')
  assert.ok(loanScore(w2, d2, day2, user2, c2, seasonTaste(w2, c2.id), -3, onLoanList(w2, day2, c2)).score < WM273.refuseBelow, 'the clone refuses with taste -3')
  s2.harness = {
    answerU: (x) => (x.kind === 'loan' && x.cloneId === c2.id ? 0 : undefined),
    taste: (x) => (x.kind === 'loan' && x.cloneId === c2.id ? -3 : undefined),
  }
  ok(s2, { type: 'open-negotiation', cloneId: c2.id, loanShare: 50 })
  const n2 = openLoanFor(w2, c2.id)
  step(s2)
  assert.deepEqual([n2.status, n2.end], ['closed', 'refused'])
  assert.ok(n2.refusal !== undefined && ['place', 'level', 'stay'].includes(n2.refusal), `refusal ${n2.refusal}`)
  assert.equal(w2.clones[c2.id].clubId, owner2)
  assert.equal((w2.clones[c2.id] as LoanClone).loan, undefined)
  const ans2 = (w2.answers ?? []).map((a) => a as unknown as LoanAnswer).find((a) => a.negotiationId === n2.id)
  assert.ok(ans2, 'an answer item for the clone\'s refusal')
  assert.deepEqual(pick(ans2, ['kind', 'answer', 'end', 'share', 'refusal', 'cloneId', 'sellerId', 'negotiationId', 'feeK']), {
    kind: 'loan', answer: 'ended', end: 'refused', share: 50, refusal: n2.refusal, cloneId: c2.id, sellerId: owner2, negotiationId: n2.id, feeK: 0,
  })
}

/**
 * LOAN-008 (WM-271, WM-274, WM-276): the user as owner. He lists one of his eligible non-starters for loan, an AI club offers share
 * 25 (openLoan), the user has a reply decision, counter 25 fails invalid-amount and 50 is accepted (turn buyer); on the next window
 * day the rich borrower accepts and the loan waits agreed at 50 for the clone's answer, who joins him (taste +3) on the day after.
 * In a copy walk-away closes rejected; in another the user accepts 25 and the clone refuses (taste -3, a much less popular
 * borrower) on the next day, publishing a fell-through item with share 25 and fee 0.
 */
export function loan008(): void {
  const base = career(SEED, { kind: 'summer-window', day: 2 }), w0 = base.world, user = w0.userClubId!
  rich(w0, [user, ...ais(w0)])
  const B = ais(w0)[0]
  assert.ok(B !== undefined, 'an AI borrower')
  const W275 = WM275 as unknown as { joinStarter: number; joinCover: number; joinReserve: number }, was275 = { ...W275 }
  const holdLoans = (): void => { Object.assign(W275, { joinStarter: 2, joinCover: 2, joinReserve: 2 }) }
  const releaseLoans = (): void => { Object.assign(W275, was275) }
  const setup = (opts: { refuse?: boolean } = {}) => {
    const src = copy(w0), sw = src.world
    if (opts.refuse) {
      sw.clubs[B].popularity = 26
      src.derived = buildDerived(sw)
    }
    const w = src.world, d = src.derived, day = marketDay(w, d)
    const c = lowest(w, (x) => x.clubId === user && eligible(w, x) && x.contract !== null && !x.contract.academy
      && x.joinedSeason !== w.season && !inTalks(w, x.id) && !(day.lineup(user)?.starters ?? []).includes(x.id)
      && (!opts.refuse || (placeAt(d, day, B, x) === 0 && estimateLoanScore(w, d, day, B, x, -3, true) < WM273.refuseBelow)))
    ok(src, { type: 'set-loan-listed', cloneId: c.id, listed: true })
    assert.equal((w.clones[c.id] as LoanClone).loanListed, true)
    openLoan(src, B, c.id, 25, { kind: 'loan', starterId: null })
    const n = openLoanFor(w, c.id)
    assert.deepEqual([n.kind, n.buyerId, n.sellerId, n.cloneId, n.stage, n.fee, n.terms, n.turn, n.loan],
      ['loan', B, user, c.id, 'fee', null, null, 'seller', { round: 1, offer: 25, counter: null }])
    assert.ok(negotiationReplies(w, user).some((x) => x.kind === 'negotiation-reply' && x.negotiationId === n.id), 'the user has a reply decision')
    return { s: src, w, c, n, day, d }
  }

  // main: counter 50 accepted, the borrower accepts on the next day, the clone joins at 50 the day after
  const main = setup()
  const wage = main.c.contract!.wageK
  main.s.harness = { taste: (x) => (x.kind === 'loan' && x.cloneId === main.c.id ? 3 : undefined) }
  refused(main.s, { type: 'counter', negotiationId: main.n.id, loanShare: 25 }, 'invalid-amount')
  ok(main.s, { type: 'counter', negotiationId: main.n.id, loanShare: 50 })
  assert.deepEqual([main.n.turn, main.n.loan?.counter], ['buyer', 50])
  assert.ok(38 * Math.round((wage * 50) / 100) <= aiPlan(main.w, B).wageRoomK, 'the borrower\'s wage room fits the part')
  holdLoans()   // the AI's other loans held out of the days, else B borrows another clone first (WM-275) and the clone's place there goes
  try {
    step(main.s)
    assert.deepEqual([main.n.status, main.n.turn, main.n.loan?.agreed, main.w.phase], ['open', 'clone', 50, { kind: 'summer-window', day: 3 }])
    assert.equal(main.w.clones[main.c.id].clubId, user, 'the clone stays at the owner until he answers')
    step(main.s)
  } finally { releaseLoans() }
  assert.deepEqual([main.n.status, main.w.phase], ['completed', { kind: 'summer-window', day: 4 }])
  const at = main.w.clones[main.c.id] as LoanClone
  assert.equal(at.clubId, B)
  assert.equal(at.loan?.ownerId, user)
  assert.equal(at.loan?.share, 50)
  const item = (main.w.news ?? []).find((x) => x.kind === 'loan' && x.cloneId === main.c.id)
  assert.ok(item, 'one loan news item')
  assert.deepEqual(pick(item, ['kind', 'season', 'window', 'day', 'cloneId', 'fromClubId', 'toClubId', 'feeK', 'wageK', 'years', 'share']), {
    kind: 'loan', season: 1, window: 'summer', day: 4, cloneId: main.c.id, fromClubId: user, toClubId: B, feeK: 0, wageK: wage, years: 0, share: 50,
  })
  assert.ok(!negotiationReplies(main.w, user).some((x) => x.kind === 'negotiation-reply' && x.negotiationId === main.n.id))

  // walk-away closes the talks rejected
  const wa = setup()
  ok(wa.s, { type: 'walk-away', negotiationId: wa.n.id })
  assert.deepEqual([wa.n.status, wa.n.end], ['closed', 'rejected'])
  assert.equal(wa.w.clones[wa.c.id].clubId, user)
  assert.equal((wa.w.clones[wa.c.id] as LoanClone).loan, undefined)

  // the user accepts 25 and the clone refuses on the next day: a fell-through item with share 25 and fee 0
  const ref = setup({ refuse: true })
  assert.ok(ref.w.clubs[B].popularity < ref.w.clubs[user].popularity, 'the borrower is much less popular')
  ref.s.harness = { taste: (x) => (x.kind === 'loan' && x.cloneId === ref.c.id ? -3 : undefined) }
  ok(ref.s, { type: 'accept', negotiationId: ref.n.id })
  assert.deepEqual([ref.n.status, ref.n.turn, ref.n.loan?.agreed], ['open', 'clone', 25])
  assert.equal(ref.w.clones[ref.c.id].clubId, user, 'the clone stays at the owner until he answers')
  holdLoans()
  try { step(ref.s) } finally { releaseLoans() }
  assert.deepEqual([ref.n.status, ref.n.end], ['closed', 'refused'])
  assert.ok(ref.n.refusal !== undefined && ['place', 'level', 'stay'].includes(ref.n.refusal), `refusal ${ref.n.refusal}`)
  assert.equal(ref.w.clones[ref.c.id].clubId, user)
  assert.equal((ref.w.clones[ref.c.id] as LoanClone).loan, undefined)
  const ft = (ref.w.news ?? []).find((x) => x.kind === 'fell-through' && x.cloneId === ref.c.id)
  assert.ok(ft, 'a fell-through item')
  assert.deepEqual(pick(ft, ['kind', 'cloneId', 'fromClubId', 'toClubId', 'feeK', 'share', 'end']), {
    kind: 'fell-through', cloneId: ref.c.id, fromClubId: user, toClubId: B, feeK: 0, share: 25, end: 'refused',
  })
}

/**
 * LOAN-009 (WM-92, WM-270, WM-271, WM-274): the limits a loan puts on other talks. An AI clone lent to another AI club may be
 * bought by the user from his owner and (in the winter window, in his last season) pre-contracted; one of the user's clones lent
 * to an AI club may be renewed by the user (kind renewal) while release-clone fails release-not-allowed; an AI clone lent to the
 * user refuses release-clone, set-listed, the user's renewal and set-loan-listed on-loan. set-loan-listed's own order, its
 * unlisting and its drop when the clone is lent; and the user's squad-full check counts a loan out.
 */
export function loan009(): void {
  const base = career(SEED, { kind: 'summer-window', day: 2 }), w0 = base.world, user = w0.userClubId!
  rich(w0, [user, ...ais(w0)])
  const [A, B] = ais(w0)
  assert.ok(A !== undefined && B !== undefined, 'two AI clubs')

  // an AI clone lent to another AI club: the user buys him from his owner and, in the winter window of his last season, pre-contracts him
  const cAI = lowest(w0, (x) => x.clubId === A && clubEligible(w0, x) && !inTalks(w0, x.id) && x.joinedSeason !== w0.season)
  const sPur = copy(w0)
  lendClone(sPur.world, sPur.world.clones[cAI.id], B, 25)
  ok(sPur, { type: 'open-negotiation', cloneId: cAI.id, feeK: 100 })
  const pur = (sPur.world.market?.negotiations ?? []).map((x) => x as unknown as LoanNegotiation).find((x) => x.cloneId === cAI.id && x.buyerId === user && x.status === 'open')
  assert.ok(pur, 'the user\'s purchase of the loaned clone opened')
  assert.deepEqual([pur.kind, pur.buyerId, pur.sellerId], ['purchase', user, A])
  assert.equal(sPur.world.clones[cAI.id].clubId, B, 'the loaned clone stays at his borrower')
  const expAI = lowest(w0, (x) => x.clubId !== null && x.clubId !== user && clubEligible(w0, x) && x.contract!.untilSeason === w0.season && !inTalks(w0, x.id) && x.joinedSeason !== w0.season)
  const sPre = copy(w0)
  const lender = ais(w0).find((k) => k !== expAI.clubId)!
  lendClone(sPre.world, sPre.world.clones[expAI.id], lender, 25)
  sPre.world.phase = { kind: 'winter-window', day: 1 }
  sPre.derived = buildDerived(sPre.world)
  ok(sPre, { type: 'open-negotiation', cloneId: expAI.id, wageK: 100, years: 2, preContract: true })
  const pre = (sPre.world.market?.negotiations ?? []).map((x) => x as unknown as LoanNegotiation).find((x) => x.cloneId === expAI.id && x.buyerId === user && x.kind === 'pre-contract' && x.status === 'open')
  assert.ok(pre, 'the user\'s pre-contract with the loaned clone opened')
  assert.equal(sPre.world.clones[expAI.id].clubId, lender, 'the loaned clone stays at his borrower')

  // one of the user's clones lent to an AI club: his renewal opens as a renewal; release-clone fails release-not-allowed
  const uOwn = lowest(w0, (x) => x.clubId === user && eligible(w0, x) && x.contract !== null && !x.contract.academy && x.contract.renewalWageK === undefined && !inTalks(w0, x.id))
  const sRen = copy(w0)
  lendClone(sRen.world, sRen.world.clones[uOwn.id], A, 25)
  ok(sRen, { type: 'open-negotiation', cloneId: uOwn.id, wageK: 100, years: 5 })
  const ren = (sRen.world.market?.negotiations ?? []).map((x) => x as unknown as LoanNegotiation).find((x) => x.cloneId === uOwn.id && x.buyerId === user && x.status === 'open')
  assert.ok(ren, 'the owner\'s renewal opened')
  assert.equal(ren.kind, 'renewal')
  refused(sRen, { type: 'release-clone', cloneId: uOwn.id }, 'release-not-allowed')

  // an AI clone lent to the user: release-clone, set-listed, the user's renewal and set-loan-listed fail on-loan
  const cIn = lowest(w0, (x) => x.clubId === A && clubEligible(w0, x) && !inTalks(w0, x.id) && x.joinedSeason !== w0.season && x.contract!.renewalWageK === undefined)
  const sIn = copy(w0)
  lendClone(sIn.world, sIn.world.clones[cIn.id], user, 25)
  refused(sIn, { type: 'release-clone', cloneId: cIn.id }, 'on-loan')
  refused(sIn, { type: 'set-listed', cloneId: cIn.id, listed: true }, 'on-loan')
  refused(sIn, { type: 'open-negotiation', cloneId: cIn.id, wageK: 100, years: 5 }, 'on-loan')
  refused(sIn, { type: 'set-loan-listed', cloneId: cIn.id, listed: true }, 'on-loan')

  // set-loan-listed's own order
  const sList = copy(w0)
  const uValid = lowest(w0, (x) => x.clubId === user && eligible(w0, x) && x.contract !== null && !x.contract.academy && x.joinedSeason !== w0.season && !inTalks(w0, x.id))
  refused(sList, { type: 'set-loan-listed', cloneId: 1.5, listed: true }, 'invalid-command')
  refused(sList, { type: 'set-loan-listed', cloneId: uValid.id, listed: 'yes' }, 'invalid-command')
  refused(sList, { type: 'set-loan-listed', cloneId: 9_999_999, listed: true }, 'unknown-clone')
  refused(sList, { type: 'set-loan-listed', cloneId: cAI.id, listed: true }, 'not-your-clone')
  const free = lowest(w0, (x) => x.clubId === null && eligible(w0, x))
  refused(sList, { type: 'set-loan-listed', cloneId: free.id, listed: true }, 'not-your-clone')
  const sLent = copy(w0)
  const uLent = lowest(w0, (x) => x.clubId === user && eligible(w0, x) && x.contract !== null && !x.contract.academy && !inTalks(w0, x.id))
  lendClone(sLent.world, sLent.world.clones[uLent.id], A, 25)
  refused(sLent, { type: 'set-loan-listed', cloneId: uLent.id, listed: true }, 'not-your-clone')
  const uAcad = lowest(w0, (x) => x.clubId === user && ageOf(x, w0.season) < WM39.eligibleAge)
  refused(sList, { type: 'set-loan-listed', cloneId: uAcad.id, listed: true }, 'academy')
  const uLentBack = lowest(w0, (x) => x.clubId === user && eligible(w0, x) && x.contract !== null && !x.contract.academy && !inTalks(w0, x.id) && x.loan === undefined && x.lentSeason !== w0.season)
  const sLentBack = copy(w0)
  sLentBack.world.clones[uLentBack.id].lentSeason = w0.season
  refused(sLentBack, { type: 'set-loan-listed', cloneId: uLentBack.id, listed: true }, 'lent-this-season')

  // a listing may be dropped, and is dropped when the clone is lent
  const sDrop = copy(w0)
  const uDrop = lowest(w0, (x) => x.clubId === user && eligible(w0, x) && x.contract !== null && !x.contract.academy && !inTalks(w0, x.id))
  ok(sDrop, { type: 'set-loan-listed', cloneId: uDrop.id, listed: true })
  assert.equal((sDrop.world.clones[uDrop.id] as LoanClone).loanListed, true)
  ok(sDrop, { type: 'set-loan-listed', cloneId: uDrop.id, listed: false })
  assert.ok(!(sDrop.world.clones[uDrop.id] as LoanClone).loanListed, 'unlisted')
  ok(sDrop, { type: 'set-loan-listed', cloneId: uDrop.id, listed: true })
  lendClone(sDrop.world, sDrop.world.clones[uDrop.id], A, 25)
  assert.ok(!(sDrop.world.clones[uDrop.id] as LoanClone).loanListed, 'the listing is dropped when the clone is lent')

  // the loanee counts in the borrower's squad: the user's 32 counts a loan out (an opening at 32 is accepted)
  const sFull = copy(w0)
  const uOut = lowest(w0, (x) => x.clubId === user && eligible(w0, x) && x.contract !== null && !x.contract.academy && !inTalks(w0, x.id))
  lendClone(sFull.world, sFull.world.clones[uOut.id], A, 25)
  const target = lowest(w0, (x) => x.clubId === A && clubEligible(w0, x) && !inTalks(w0, x.id) && x.joinedSeason !== w0.season && x.id !== uOut.id && x.loan === undefined)
  const atClub = Object.values(sFull.world.clones).filter((c) => c.clubId === user && eligible(sFull.world, c)).length
  const pend = (sFull.world.pendingTransfers ?? []).filter((p) => p.buyerId === user).length
  const out = loansOut(sFull.world, user).length
  assert.equal(out, 1, 'one loan out of the user\'s club')
  const need = 32 - (atClub + pend + out)
  assert.ok(need > 0, 'room for pending arrivals')
  const freeIds = Object.values(sFull.world.clones).filter((c) => c.clubId === null && eligible(sFull.world, c)).map((c) => c.id).slice(0, need)
  assert.equal(freeIds.length, need)
  ;(sFull.world.pendingTransfers ??= []).push(...freeIds.map((id) => ({
    cloneId: id, buyerId: user, sellerId: A, feeK: 0, wageK: 1, years: 1, agreedSeason: w0.season, agreedMatchday: 1, window: 'summer' as const, season: w0.season, bidders: 1,
  })))
  assert.equal(atClub + pend + freeIds.length, 31, '31 without the loan out')
  assert.equal(atClub + pend + freeIds.length + out, 32, '32 with the loan out')
  ok(sFull, { type: 'open-negotiation', cloneId: target.id, loanShare: 25 })
  const fullLoan = sFull.world.market!.negotiations.at(-1)!
  assert.deepEqual([fullLoan.kind, fullLoan.buyerId, fullLoan.cloneId, fullLoan.status], ['loan', user, target.id, 'open'])
}

/**
 * LOAN-010 (WM-272, WM-273, WM-274): ownerYes reproduces WM-272's table within 0.005 with the owner rich; loanJoinChance
 * reproduces WM-273's stated rates at z = 0; aiLoanList of the lowest-id AI club with a non-empty list holds only its
 * eligible non-starters, aged 18 or under, or under a professional contract beyond the season and either of a role above WM-15's
 * quota or not a lineup slot's bench cover,
 * not on loan, not joined this season, in no talks and lendable within WM-41's minimums, and excludes a starter and one in
 * talks; finally a loan the user opened and left open closes deadline when the deadline day ends, with an answer item.
 */
export function loan010(): void {
  assert.ok(WM272 !== undefined && typeof WM272 === 'object', 'WM272 constants')
  assert.equal(WM273.refuseBelow, -0.5)
  assert.equal(WM274.youngTo, 18)
  const base = career(SEED, { kind: 'summer-window', day: 2 }), w0 = base.world, user = w0.userClubId!
  rich(w0, [user, ...ais(w0)])
  const owner = ais(w0)[0]
  const os = copy(w0), ow = os.world
  rich(ow, [owner])
  const d = os.derived, day = marketDay(ow, d)
  const lineup = day.lineup(owner)!, starters = new Set(lineup.starters), covers = day.covers(owner)!
  const nonStarterYoung = lowest(ow, (c) => c.clubId === owner && clubEligible(ow, c) && !starters.has(c.id) && !covers.has(c.id) && ageOf(c, ow.season) <= 21)
  const nonStarterOld = lowest(ow, (c) => c.clubId === owner && clubEligible(ow, c) && !starters.has(c.id) && !covers.has(c.id) && ageOf(c, ow.season) >= 24)
  const coverOld = lowest(ow, (c) => c.clubId === owner && clubEligible(ow, c) && !starters.has(c.id) && covers.has(c.id) && ageOf(c, ow.season) >= 24)
  const table: [Clone, boolean, number[]][] = [
    [nonStarterYoung, true, [0.50, 0.65, 0.77, 0.86, 0.92]],
    [nonStarterOld, true, [0.31, 0.45, 0.60, 0.73, 0.83]],
    [nonStarterOld, false, [0.14, 0.23, 0.35, 0.50, 0.65]],
    [coverOld, false, [0.06, 0.10, 0.17, 0.27, 0.40]],
  ]
  for (const [c, listed, expected] of table) {
    shareList.forEach((sh, i) => {
      const got = ownerYes(ow, day, c, sh, listed)
      within(got, expected[i], 0.005, `ownerYes(${listed ? 'listed' : 'unlisted'} clone ${c.id} at share ${sh})`)
    })
  }

  // WM-274: an AI club's derived loan list, of the lowest-id AI club with a non-empty list
  const k = ais(ow).find((j) => aiLoanList(ow, j, day).size > 0)
  assert.ok(k !== undefined, 'an AI club has clones on its loan list')
  const list = aiLoanList(ow, k, day)
  const startersK = new Set(day.lineup(k)!.starters)
  const squadK = Object.values(ow.clones).filter((c) => c.clubId === k && eligible(ow, c))
  const roleCount = (r: Role) => squadK.filter((c) => c.role === r).length
  const pendingOut = new Set((ow.pendingTransfers ?? []).filter((p) => p.sellerId === k).map((p) => p.cloneId))
  const lendableMin = (c: Clone) => {
    const rest = squadK.filter((x) => x.id !== c.id && !pendingOut.has(x.id))
    return rest.length >= WM41.min && rest.filter((x) => x.role === c.role).length >= WM41.roleMin[c.role]
  }
  for (const id of list) {
    const c = ow.clones[id]
    assert.ok(c && c.clubId === k, `member ${id} is at the club`)
    assert.ok(eligible(ow, c), `member ${id} is eligible`)
    assert.ok(!startersK.has(id), `member ${id} does not start`)
    const professional = c.contract !== null && !c.contract.academy && c.contract.untilSeason > ow.season
    const cover = day.covers(k)?.has(id) ?? false
    assert.ok(ageOf(c, ow.season) <= WM274.youngTo
      || (professional && (roleCount(c.role) > WM15.quota[c.role] || WM274.unusedCovers || !cover)),
    `member ${id} is young, or under a professional contract beyond the season and of a role above the quota or no bench cover`)
    assert.ok(!c.loan, `member ${id} is not on loan`)
    assert.ok(c.joinedSeason !== ow.season, `member ${id} did not join this season`)
    assert.ok(!inTalks(ow, id), `member ${id} is in no talks`)
    assert.ok(lendableMin(c), `member ${id} is lendable within WM-41's minimums`)
  }
  const aiClubs = new Set(ais(ow))
  const starter = lowest(ow, (c) => c.clubId !== null && aiClubs.has(c.clubId) && (day.lineup(c.clubId)?.starters.includes(c.id) ?? false)
    && eligible(ow, c) && c.contract !== null && !c.contract.academy && c.contract.untilSeason > ow.season && !inTalks(ow, c.id)
    && (ageOf(c, ow.season) <= WM274.youngTo
      || Object.values(ow.clones).filter((x) => x.clubId === c.clubId && eligible(ow, x) && x.role === c.role).length > WM15.quota[c.role]))
  assert.ok(!aiLoanList(ow, starter.clubId!, day).has(starter.id), 'a starter is not on the loan list')
  const member = ow.clones[[...list].sort((a, b) => a - b)[0]]
  const talksS = copy(ow)
  const buyer = ais(ow).find((j) => j !== k)!
  openNegotiation(talksS, buyer, member.id, { feeK: 100 }, null)
  assert.ok(aiLoanList(talksS.world, k, marketDay(talksS.world, talksS.derived)).has(member.id), 'a clone in another club\'s purchase talk stays on the loan list')
  // so does one in a loan talk, for another borrower and for his owner answering it
  const loanS = copy(ow)
  openLoan(loanS, buyer, member.id, 50, { kind: 'loan', starterId: null })
  const loanDay = marketDay(loanS.world, loanS.derived)
  assert.equal(onLoanList(loanS.world, loanDay, loanS.world.clones[member.id]), true, 'a clone in a loan talk stays on the loan list')

  // WM-273's stated rates at z = 0: a young clone who is no starter or cover at his owner
  const baseD = base.derived, baseDay = marketDay(w0, baseD)
  const noPlace = (() => {
    for (const c of Object.values(w0.clones).sort((a, b) => a.id - b.id)) {
      if (c.clubId === null || c.clubId === user || !clubEligible(w0, c) || ageOf(c, w0.season) > 23 || inTalks(w0, c.id)) continue
      const lu = baseDay.lineup(c.clubId)
      if (!lu || lu.starters.includes(c.id) || baseDay.covers(c.clubId)?.has(c.id)) continue
      const B = ais(w0).find((j) => j !== c.clubId && placeAt(baseD, baseDay, j, c) === 0)
      if (B !== undefined) return { c, B }
    }
    return null
  })()
  const startPlace = (() => {
    for (const c of Object.values(w0.clones).sort((a, b) => a.id - b.id)) {
      if (c.clubId === null || c.clubId === user || !clubEligible(w0, c) || ageOf(c, w0.season) > 23 || inTalks(w0, c.id)) continue
      const lu = baseDay.lineup(c.clubId)
      if (!lu || lu.starters.includes(c.id) || baseDay.covers(c.clubId)?.has(c.id)) continue
      const B = ais(w0).find((j) => j !== c.clubId && placeAt(baseD, baseDay, j, c) === 2)
      if (B !== undefined) return { c, B }
    }
    return null
  })()
  assert.ok(noPlace, 'a young non-starter with no place at another club')
  assert.ok(startPlace, 'a young non-starter who would start at another club')
  const chance = (pair: { c: Clone; B: ClubId }, diff: number, place: number, listed: boolean) => {
    const cs = copy(w0), cw = cs.world
    const ownerId = pair.c.clubId!
    const high = diff >= 204 ? 230 : 200
    cw.clubs[ownerId].popularity = high
    cw.clubs[pair.B].popularity = high - diff
    cs.derived = buildDerived(cw)
    const cd = cs.derived, cday = marketDay(cw, cd), cc = cw.clones[pair.c.id]
    assert.equal(placeAt(cd, cday, ownerId, cc), 0, 'no place at his owner')
    assert.equal(placeAt(cd, cday, pair.B, cc), place, `place ${place} at the borrower`)
    return loanJoinChance(cw, cd, cday, pair.B, cc, listed)
  }
  // off the loan list: refusal 33% / 60% / 83% with no place, and with a starting place almost never / 10% / 53%
  within(chance(noPlace!, 0, 0, false), 0.67, 0.01, 'no place, equal popularity (refusal 33%)')
  within(chance(noPlace!, 51, 0, false), 0.40, 0.01, 'no place, 51 below (refusal 60%)')
  within(chance(noPlace!, 102, 0, false), 0.17, 0.01, 'no place, 102 below (refusal 83%)')
  assert.ok(chance(startPlace!, 0, 2, false) > 0.98, 'a starting place at an equal club: almost never refuses')
  within(chance(startPlace!, 102, 2, false), 0.90, 0.01, 'a starting place, 102 below (refusal 10%)')
  within(chance(startPlace!, 204, 2, false), 0.47, 0.01, 'a starting place, 204 below (refusal 53%)')
  // on the loan list the negative level counts a quarter (WM-97): 33% / 40% / 47%, and almost never / 1% / 2%
  within(chance(noPlace!, 0, 0, true), 0.67, 0.01, 'listed, no place, equal popularity (refusal 33%)')
  within(chance(noPlace!, 51, 0, true), 0.60, 0.01, 'listed, no place, 51 below (refusal 40%)')
  within(chance(noPlace!, 102, 0, true), 0.53, 0.01, 'listed, no place, 102 below (refusal 47%)')
  assert.ok(chance(startPlace!, 0, 2, true) > 0.98, 'listed, a starting place at an equal club: almost never refuses')
  within(chance(startPlace!, 102, 2, true), 0.99, 0.01, 'listed, a starting place, 102 below (refusal 1%)')
  within(chance(startPlace!, 204, 2, true), 0.98, 0.01, 'listed, a starting place, 204 below (refusal 2%)')

  // the deadline: a loan the user opened and left open closes deadline when the deadline day ends, with an answer item
  const sD = copy(w0), dw = sD.world
  const cD = lowest(dw, (x) => x.clubId !== null && x.clubId !== user && clubEligible(dw, x) && !inTalks(dw, x.id) && x.joinedSeason !== dw.season
    && !(baseDay.lineup(x.clubId)?.starters ?? []).includes(x.id))
  ok(sD, { type: 'open-negotiation', cloneId: cD.id, loanShare: 50 })
  const nD = openLoanFor(dw, cD.id)
  assert.equal(nD.turn, 'seller')
  settle(sD)
  dw.phase = { kind: 'summer-window', day: WM91.summer }
  ok(sD, { type: 'advance-window-day' })
  assert.deepEqual([nD.status, nD.end], ['closed', 'deadline'])
  const ansD = (dw.answers ?? []).map((a) => a as unknown as LoanAnswer).find((a) => a.negotiationId === nD.id)
  assert.ok(ansD, 'an answer item when the deadline closes the loan')
  assert.deepEqual(pick(ansD, ['kind', 'answer', 'end', 'share', 'cloneId', 'sellerId', 'negotiationId']), {
    kind: 'loan', answer: 'ended', end: 'deadline', share: 50, cloneId: cD.id, sellerId: cD.clubId, negotiationId: nD.id,
  })
}

// ---------- AI loans in, the loanee's limits and the loan views (WM-275) ----------

interface CloneRowLike {
  cloneId: number; clubId: number | null; loanListed: boolean; loanOwnerId: number | null
}
interface CloneCardLike {
  kind: 'clone-card'; row: CloneRowLike
  release: { costK: number; blocked: string | null } | null
  loan: { ownerId: number; borrowerId: number; share: number; untilSeason: number; endCostK: number | null; endRefusal: string | null } | null
  loanListing: { allowed: boolean; reason: 'academy' | 'on-loan' | 'lent-this-season' | null } | null
  loanOffer: { listed: boolean; refusal: string | null } | null
}
interface LoanRowLike { row: CloneRowLike; ownerId: number; borrowerId: number; share: number; partK: number; untilSeason: number }
interface LoansViewLike { kind: 'loans'; in: LoanRowLike[]; out: LoanRowLike[] }
interface NegotiationItemLike {
  negotiationId: number; kind: string; cloneId: number
  loan: { round: number; offer: number; counter: number | null } | null
  fee: unknown; terms: unknown
}
interface NegotiationsViewLike { kind: 'negotiations'; items: NegotiationItemLike[]; ended: NegotiationItemLike[] }
interface TalksMarkLike { cloneId: number; bar: string | null }
interface MarketViewLike { kind: 'market'; counters: { loansOut: number } | null; talks: TalksMarkLike[] }
interface AnswerViewLike { negotiationId: number; kind: string; share: number | null; cloneId: number; answer: string }
interface NewspaperViewLike { kind: 'newspaper'; answers: AnswerViewLike[] }
interface TransferItemLike { kind: string; cloneId: number; share?: number }
interface TransfersViewLike { kind: 'transfers'; items: TransferItemLike[] }

/** WM-275: the lowest share of the five whose ownerYes is at least WM-275's owner bar and whose part × 38 fits club `k`'s wage room; only 0 below 0. */
function loanShareFor(w: World, day: MarketDay, k: ClubId, c: Clone): Share | undefined {
  const shares: readonly Share[] = w.clubs[k].finance.budgetK < 0 ? [0] : shareList
  const wage = c.contract?.wageK ?? 0, room = aiPlan(w, k, day).wageRoomK
  return shares.find((share) => 38 * Math.round((wage * share) / 100) <= room && ownerYes(w, day, c, share, true) >= WM275.ownerBar)
}
/** WM-275: the candidates club `k` may borrow, ascending id. */
function loanCandidates(w: World, day: MarketDay, k: ClubId, scan: Scan): Clone[] {
  return Object.values(w.clones).filter((x) => x.clubId !== null && x.clubId !== k && onLoanList(w, day, x) && talksAllow(openOf(w, x.id), k, 'loan')
    && !scan.pending.has(x.id)
    && !(w.market?.negotiations ?? []).some((n) => n.kind === 'loan' && n.buyerId === k && n.cloneId === x.id && n.status === 'closed'))
    .sort((a, b) => a.id - b.id)
}
/** WM-275: the two weakest starters of club `k`'s current auto-lineup by slot value, ties to the lower id. */
function weakestStarters(d: Derived, day: MarketDay, k: ClubId) {
  const lineup = day.lineup(k)
  assert.ok(lineup, `club ${k} has a lineup`)
  const slots = WM18.formations[lineup.formation]
  const weak = lineup.starters.map((id, i) => ({ id, slot: slots[i], value: slotValue(d, id, slots[i]) }))
    .sort((a, b) => a.value - b.value || a.id - b.id).slice(0, WM109.weakest)
  return { lineup, slots, weak }
}

/**
 * LOAN-011 (WM-275): on summer-window day 2 of the career, loanPick over every AI club makes at least one pick; each pick is an
 * eligible clone at another club on his club's loan list, in no talks, with no pending transfer and not ended with the club in this
 * window; the need (1) is over the two weakest starters, gain at least 8 and join chance at least 0.35, or need (2) cover, at most
 * the starter and 8 above the cover with join chance at least 0.5, or need (3) depth (need role set) when needs (1) and (2) have
 * no candidate, as LOAN-016 checks; the share is the lowest whose ownerYes is at least WM-275's owner bar (0.5) and whose part × 38 fits the wage room
 * (0 alone below 0), every lower share failing one, and no other candidate has a larger gain (ties to the lower id). On copies,
 * 3 open purchase talks or 32 with loans out give no pick, and closing the opened pair as rejected stops the club picking that
 * clone again.
 */
export function loan011(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world
  const d = s.derived, day = marketDay(w, d), scan = newScan(w)
  const picks = ais(w).map((k) => ({ k, pick: loanPick(w, d, day, k, scan) })).filter((x): x is { k: ClubId; pick: LoanPickResult } => x.pick !== null)
  assert.ok(picks.length > 0, 'at least one AI club picks a loan')
  for (const { k, pick } of picks) {
    const c = w.clones[pick.cloneId]
    assert.ok(c, `pick ${pick.cloneId} is a clone`)
    assert.equal(pick.need.kind, 'loan')
    assert.ok(c.clubId !== null && c.clubId !== k, `club ${k} picks a clone of another club`)
    assert.equal(onLoanList(w, day, c), true, `club ${k}'s pick ${c.id} is on his club's loan list`)
    assert.ok(!(scan.bids.get(c.id) ?? []).some((n) => n.buyerId === k), `club ${k}'s pick ${c.id} is in no talks with it`)
    assert.ok(!scan.pending.has(c.id), `club ${k}'s pick ${c.id} has no pending transfer`)
    assert.ok(!(w.market?.negotiations ?? []).some((n) => n.kind === 'loan' && n.buyerId === k && n.cloneId === c.id && n.status === 'closed'),
      `club ${k}'s pick ${c.id} did not end a loan talk with it in this window`)
    const expectedShare = loanShareFor(w, day, k, c)
    assert.ok(expectedShare !== undefined, `club ${k}'s pick ${c.id} has a share`)
    assert.equal(pick.share, expectedShare, `club ${k}'s pick ${c.id} share`)
    assert.ok(c.contract !== null, `pick ${c.id} has a contract`)
    const wage = c.contract!.wageK, room = aiPlan(w, k, day).wageRoomK, budgetOk = w.clubs[k].finance.budgetK >= 0
    for (const share of shareList) {
      if (share >= pick.share) continue
      const fits = (budgetOk || share === 0) && 38 * Math.round((wage * share) / 100) <= room && ownerYes(w, day, c, share, true) >= WM275.ownerBar
      assert.equal(fits, false, `club ${k}'s pick ${c.id}: lower share ${share} fits`)
    }
    if (!budgetOk) assert.equal(pick.share, 0, `club ${k}'s pick ${c.id}: below 0 only share 0`)
    const { lineup, slots, weak } = weakestStarters(d, day, k)
    const candidates = loanCandidates(w, day, k, scan)
    const shareFits = (x: Clone) => loanShareFor(w, day, k, x) !== undefined
    const joins = (x: Clone, bar: number) => loanJoinChance(w, d, day, k, x, true) >= bar
    if (pick.need.starterId !== null) {
      const starter = weak.find((x) => x.id === pick.need.starterId)
      assert.ok(starter, `club ${k}'s pick ${c.id} is for one of the two weakest starters`)
      const gain = slotValue(d, c.id, starter.slot) - starter.value
      assert.ok(gain >= WM109.gainMin, `club ${k}'s pick ${c.id} gain ${gain} over starter ${starter.id}`)
      assert.ok(joins(c, WM109.joinBar.upgrade), `club ${k}'s pick ${c.id} join chance for a starter`)
      const pairs: { id: CloneId; gain: number }[] = []
      for (const st of weak) for (const x of candidates) {
        const g = slotValue(d, x.id, st.slot) - st.value
        if (g >= WM109.gainMin && joins(x, WM109.joinBar.upgrade) && shareFits(x)) pairs.push({ id: x.id, gain: g })
      }
      assert.ok(pairs.length > 0, 'need (1) has a candidate')
      const maxGain = Math.max(...pairs.map((p) => p.gain))
      assert.equal(gain, maxGain, `club ${k}'s pick ${c.id} has the largest gain for need (1)`)
      assert.equal(pick.cloneId, Math.min(...pairs.filter((p) => p.gain === maxGain).map((p) => p.id)), `club ${k}'s pick ${c.id} wins the need (1) tie on id`)
    } else if (pick.need.role !== undefined) {
      const cover = day.coverValues(k)
      assert.ok(cover, `club ${k} has cover values`)
      const cv = cover!
      const starterVals = lineup.starters.map((id, i) => slotValue(d, id, slots[i]))
      const gainOf = (x: Clone): number => {
        let best = -Infinity
        for (let i = 0; i < slots.length; i++) {
          const v = slotValue(d, x.id, slots[i])
          if (v <= starterVals[i] && v - cv[i] >= WM109.gainMin) best = Math.max(best, v - cv[i])
        }
        return best
      }
      const need1: { id: CloneId; gain: number }[] = []
      for (const st of weak) for (const x of candidates) {
        const g = slotValue(d, x.id, st.slot) - st.value
        if (g >= WM109.gainMin && joins(x, WM109.joinBar.upgrade) && shareFits(x)) need1.push({ id: x.id, gain: g })
      }
      assert.equal(need1.length, 0, `club ${k} has no need (1) candidate when it picks depth`)
      const need2: { id: CloneId; gain: number }[] = []
      for (const x of candidates) {
        const g = gainOf(x)
        if (g >= WM109.gainMin && joins(x, WM109.joinBar.bench) && shareFits(x)) need2.push({ id: x.id, gain: g })
      }
      assert.equal(need2.length, 0, `club ${k} has no need (2) candidate when it picks depth`)
      assert.deepEqual(pick, loanDepthPick(w, d, day, k, scan), `club ${k}'s pick ${c.id} is loanDepthPick's result`)
    } else if (loanNeedByHand(w, d, day, k, c, scan) !== 'cover' || !joins(c, WM275.joinCover)) {
      assert.deepEqual(pick, reserveByHand(w, d, day, k, scan), `club ${k}'s pick ${c.id} is the need (4) reserve`)
      for (const x of candidates) {
        const need = loanNeedByHand(w, d, day, k, x, scan)
        if (need !== null) assert.ok(!joins(x, need === 'starter' ? WM275.joinStarter : WM275.joinCover) || !shareFits(x), `club ${k} serves ${need} before a reserve`)
      }
    } else {
      assert.ok(joins(c, WM109.joinBar.bench), `club ${k}'s pick ${c.id} join chance for cover`)
      const cover = day.coverValues(k)
      assert.ok(cover, `club ${k} has cover values`)
      const cv = cover!
      const starterVals = lineup.starters.map((id, i) => slotValue(d, id, slots[i]))
      const gainOf = (x: Clone): number => {
        let best = -Infinity
        for (let i = 0; i < slots.length; i++) {
          const v = slotValue(d, x.id, slots[i])
          if (v <= starterVals[i] && v - cv[i] >= WM109.gainMin) best = Math.max(best, v - cv[i])
        }
        return best
      }
      const gain = gainOf(c)
      assert.ok(gain >= WM109.gainMin, `club ${k}'s pick ${c.id} covers a slot by ${gain}`)
      const need1: { id: CloneId; gain: number }[] = []
      for (const st of weak) for (const x of candidates) {
        const g = slotValue(d, x.id, st.slot) - st.value
        if (g >= WM109.gainMin && joins(x, WM109.joinBar.upgrade) && shareFits(x)) need1.push({ id: x.id, gain: g })
      }
      assert.equal(need1.length, 0, `club ${k} has no need (1) candidate when it picks cover`)
      const pairs: { id: CloneId; gain: number }[] = []
      for (const x of candidates) {
        const g = gainOf(x)
        if (g >= WM109.gainMin && joins(x, WM109.joinBar.bench) && shareFits(x)) pairs.push({ id: x.id, gain: g })
      }
      assert.ok(pairs.length > 0, 'need (2) has a candidate')
      const maxGain = Math.max(...pairs.map((p) => p.gain))
      assert.equal(gain, maxGain, `club ${k}'s pick ${c.id} has the largest gain for need (2)`)
      assert.equal(pick.cloneId, Math.min(...pairs.filter((p) => p.gain === maxGain).map((p) => p.id)), `club ${k}'s pick ${c.id} wins the need (2) tie on id`)
    }
  }

  const { k, pick } = picks[0]
  // 3 open purchase talks of club k
  const sTalks = copy(w), wT = sTalks.world, dT = sTalks.derived
  const openPurchases = (x: World) => (x.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.buyerId === k && n.kind === 'purchase')
  const needTalks = Math.max(0, WM92.maxOpen - openPurchases(wT).length)
  const talkTargets = Object.values(wT.clones).filter((x) => x.clubId !== null && x.clubId !== k && x.id !== pick.cloneId && clubEligible(wT, x)
    && !x.loan && !inTalks(wT, x.id)).sort((a, b) => a.id - b.id).slice(0, needTalks)
  assert.equal(talkTargets.length, needTalks, `enough clones for club ${k}'s open talks`)
  for (const x of talkTargets) openNegotiation(sTalks, k, x.id, { feeK: 1 }, null)
  assert.equal(openPurchases(wT).length, WM92.maxOpen, `club ${k} holds 3 open purchase talks`)
  assert.equal(loanPick(wT, dT, marketDay(wT, dT), k, newScan(wT)), null, `club ${k} with 3 open talks picks no loan`)

  // 32 eligible clones with open talks, pending arrivals and loans out
  const sFull = copy(w), wF = sFull.world, dF = sFull.derived
  const countK = (x: World, dd: Derived) => marketDay(x, dd).squad(k).length
    + (x.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.buyerId === k && n.kind !== 'renewal').length
    + pendingArrivals(x, k).length + loansOut(x, k).length
  let deficit = WM41.max - countK(wF, dF)
  assert.ok(deficit > 0, `club ${k} has room below 32`)
  const fromClubs = Object.values(wF.clones).filter((x) => x.clubId !== null && x.clubId !== k && eligible(wF, x) && !x.loan && !inTalks(wF, x.id)).sort((a, b) => a.id - b.id)
  for (const x of fromClubs) {
    if (deficit === 0) break
    lendClone(wF, x, k, 0)
    deficit--
  }
  if (deficit > 0) {
    const frees = Object.values(wF.clones).filter((x) => x.clubId === null && eligible(wF, x)).sort((a, b) => a.id - b.id).slice(0, deficit)
    assert.equal(frees.length, deficit, `enough free agents to fill club ${k} to 32`)
    for (const x of frees) signClone(wF, x, k)
  }
  assert.equal(countK(wF, dF), WM41.max, `club ${k} reaches 32 with its loans out`)
  assert.equal(loanPick(wF, dF, marketDay(wF, dF), k, newScan(wF)), null, `club ${k} at 32 picks no loan`)

  // the pair ended rejected earlier in the window is not picked again
  const sEnd = copy(w), wE = sEnd.world, dE = sEnd.derived
  const phase = wE.phase
  if (phase.kind !== 'summer-window' && phase.kind !== 'winter-window') assert.fail(`club ${k}: not in a window`)
  const memoE = marketDay(wE, dE), scanE = newScan(wE)
  const events = aiLoanFor(sEnd, k, memoE, scanE, phase.day)
  assert.ok(events.length > 0, `aiLoanFor opens club ${k}'s pick`)
  const nE = (wE.market?.negotiations ?? []).find((n) => n.kind === 'loan' && n.buyerId === k && n.cloneId === pick.cloneId && n.status === 'open')
  assert.ok(nE, `aiLoanFor opened club ${k}'s pick as a loan`)
  assert.deepEqual(nE.loan, { round: 1, offer: pick.share, counter: null })
  assert.deepEqual(nE.hidden.need, pick.need)
  nE.status = 'closed'
  nE.end = 'rejected'
  const after = loanPick(wE, dE, marketDay(wE, dE), k, newScan(wE))
  assert.ok(after === null || after.cloneId !== pick.cloneId, `club ${k} does not pick ${pick.cloneId} again after the pair ended rejected`)
}

/** WM-275, WM-276: the summer window on `seed` under the AI rule, its loan openings and completed loans; the loans opened on a purchase's day. */
function windowLoans(seed: string): number {
  const s = career(seed, { kind: 'summer-window', day: 1 })
  s.harness = { userAi: true }
  const w = s.world
  assert.deepEqual([w.season, w.phase], [1, { kind: 'summer-window', day: 1 }], `seed ${seed}: at summer-window day 1`)
  const clubs = (Object.keys(w.clubs).map(Number) as ClubId[]).sort((a, b) => a - b)
  // every negotiation of the window, read after each day (the market is deleted as the deadline day is left)
  const seen = new Map<number, { buyerId: ClubId; cloneId: CloneId; kind: Negotiation['kind']; openedDay: number; need: unknown }>()
  let beside = 0
  while (w.phase.kind === 'summer-window') {
    ok(s, { type: 'advance-window-day' })
    for (const n of w.market?.negotiations ?? []) if (!seen.has(n.id)) seen.set(n.id, { buyerId: n.buyerId, cloneId: n.cloneId, kind: n.kind, openedDay: n.openedDay, need: n.hidden.need })
  }
  // on each day before the deadline day (WM-91) an AI club opens one loan at most, and beside another negotiation only a young reserve's 
  for (let day = 1; day < WM91.summer; day++) {
    const opened = [...seen.values()].filter((n) => n.openedDay === day)
    for (const k of clubs) {
      const mine = opened.filter((n) => n.buyerId === k && n.kind !== 'renewal')
      const loans = mine.filter((n) => n.kind === 'loan')
      assert.ok(loans.length <= 1, `seed ${seed} day ${day} club ${k}: ${loans.length} loans opened that day`)
      if (loans.length > 0 && mine.length > 1) {
        beside++
        assert.deepEqual(loans[0].need, { kind: 'loan', starterId: null }, `seed ${seed} day ${day} club ${k}: a loan beside another opening is a reserve's`)
        assert.ok(ageOf(w.clones[loans[0].cloneId], w.season) <= WM275.reserveTo, `seed ${seed} day ${day} club ${k}: a young one's`)
      }
    }
  }
  assert.ok([...seen.values()].some((n) => n.kind === 'loan' && n.openedDay < WM91.summer), `seed ${seed}: a loan opens before the deadline day`)
  assert.deepEqual(w.phase, { kind: 'matchday', next: 1 }, `seed ${seed}: at matchday 1`)
  const d = buildDerived(w), day = marketDay(w, d, true)
  const loans = (w.news ?? []).filter((n) => n.kind === 'loan' && n.season === 1 && n.window === 'summer')
  assert.ok(loans.length > 0, `seed ${seed}: at least one loan completes in the summer window`)
  for (const item of loans) {
    const c = w.clones[item.cloneId]
    assert.ok(c, `seed ${seed}: loan item clone ${item.cloneId} is in the world`)
    assert.equal(c.clubId, item.toClubId, `seed ${seed}: loaned clone ${c.id} is at the borrower`)
    assert.ok(c.loan, `seed ${seed}: loaned clone ${c.id} is on loan`)
    assert.equal(c.loan.ownerId, item.fromClubId, `seed ${seed}: loaned clone ${c.id} owner`)
    assert.ok(item.share !== undefined, `seed ${seed}: loan item ${c.id} has a share`)
    assert.equal(c.loan.share, item.share, `seed ${seed}: loaned clone ${c.id} share`)
    assert.equal(onLoanList(w, day, c), false, `seed ${seed}: loaned clone ${c.id} is not on a loan list`)
  }
  return beside
}

/**
 * LOAN-012 (WM-275, WM-276): with the user's club under the AI rule, the summer window is advanced from day 1 to matchday 1,
 * reading the market's negotiations after each day: on each day before the deadline day, by the day each negotiation opened,
 * every club that opens a loan beside another non-renewal negotiation of that day opens it for a young reserve (WM-275's need
 * (4)), and some club does; no club opens two loans on one day, and a loan
 * opens on one of those days; at least one loan completes in the window, and each
 * loaned clone is at the borrower with his loan set and is on no loan list any more; the same on a second seed.
 */
export function loan012(): void {
  assert.ok(windowLoans(SEED) + windowLoans('g131') > 0, 'a club opens a reserve\'s loan on the day of a purchase')
}

/**
 * LOAN-013 (WM-275, WM-270, WM-241): a loanee is out of his borrower's sale candidates and its renewals due, loanPick never
 * returns a clone on loan, and the market's talks mark of a loanee reads next season with no bar.
 */
export function loan013(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  const d = s.derived
  const eligibleAt = (k: ClubId) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c))
  const B = ais(w).slice().sort((a, b) => eligibleAt(b).length - eligibleAt(a).length || a - b)[0]!
  assert.ok(B !== undefined, 'an AI borrower')
  const squadB = eligibleAt(B), roleCountB = (r: Role) => squadB.filter((c) => c.role === r).length
  const scoresB = squadB.map((c) => draftScore(w, d, c.id)).sort((a, b) => a - b)
  const median = (arr: number[]) => (arr.length ? arr[Math.floor(arr.length / 2)] : 0)
  const c = lowest(w, (x) => x.clubId !== null && x.clubId !== user && x.clubId !== B && clubEligible(w, x)
    && x.contract !== null && x.contract.untilSeason > w.season && x.joinedSeason !== w.season && x.loan === undefined && !inTalks(w, x.id)
    && roleCountB(x.role) >= WM41.roleMin[x.role] && ageOf(x, w.season) <= WM111.youngAge
    && draftScore(w, d, x.id) >= median([...scoresB, draftScore(w, d, x.id)].sort((a, b) => a - b)))
  lendClone(w, c, B, 50)
  assert.equal(w.clones[c.id].clubId, B)
  assert.ok(w.clones[c.id].loan, 'the clone is on loan')
  assert.ok(!saleCandidates(s, B).some((x) => x.id === c.id), 'the Accord does not sell the loanee of the club he plays for')

  const sRen = copy(w)
  sRen.world.clones[c.id].contract!.untilSeason = w.season
  const talks = new Set<CloneId>((sRen.world.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.kind !== 'pre-contract').map((n) => n.cloneId))
  for (const p of pendingTransfers(sRen.world)) talks.add(p.cloneId)
  assert.ok(!renewalsDue(sRen.world, sRen.derived, B, marketDay(sRen.world, sRen.derived), talks).some((x) => x.id === c.id),
    'renewalsDue of the borrower leaves the loanee out')
  const sDue = copy(sRen.world)
  delete sDue.world.clones[c.id].loan
  assert.ok(renewalsDue(sDue.world, sDue.derived, B, marketDay(sDue.world, sDue.derived), talks).some((x) => x.id === c.id),
    'without the loan flag the clone would be due a renewal')

  const dayL = marketDay(w, d), scan = newScan(w)
  for (const k of ais(w)) {
    const pick = loanPick(w, d, dayL, k, scan)
    if (pick !== null) assert.equal(w.clones[pick.cloneId].loan, undefined, `club ${k} picks a clone on loan`)
    assert.ok(pick === null || pick.cloneId !== c.id, `club ${k} does not pick the loanee ${c.id}`)
  }

  const mv = runQuery(s, { type: 'market', filter: {} }) as unknown as MarketViewLike
  assert.equal(mv.kind, 'market')
  assertViewShape(mv)
  const mark = mv.talks.find((x) => x.cloneId === c.id)
  assert.ok(mark, 'the loanee has a talks mark')
  assert.deepEqual(mark, { cloneId: c.id, others: 0, agreed: false, bar: null, nextSeason: true })
}

/**
 * LOAN-014 (WM-270, WM-271, WM-274, WM-276): with one of the user's clones lent to an AI club and an AI clone lent to the user's
 * club, the loans query lists one in and one out with their parts of the wage; the cards carry loan, loanListing and loanOffer as
 * defined, the rows loanListed and loanOwnerId, the market counters count the loan out; a loan the user opens shows its loan terms
 * in the negotiations view, and once completed the newspaper's answer has its kind and share and the transfers item its share.
 */
export function loan014(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  const d = s.derived, day0 = marketDay(w, d)
  const starters0 = new Set(day0.lineup(user)?.starters ?? [])
  const uOut = lowest(w, (x) => x.clubId === user && eligible(w, x) && x.contract !== null && !x.contract.academy && x.contract.wageK > 0
    && x.contract.untilSeason > w.season && x.joinedSeason !== w.season && x.loan === undefined && !inTalks(w, x.id) && !starters0.has(x.id))
  const B = ais(w)[0]!
  assert.ok(B !== undefined, 'an AI borrower')
  const A = ais(w).find((k) => k !== B)!
  assert.ok(A !== undefined, 'another AI owner')
  const cIn = lowest(w, (x) => x.clubId === A && eligible(w, x) && x.contract !== null && !x.contract.academy && x.contract.wageK > 0
    && x.contract.untilSeason > w.season && x.joinedSeason !== w.season && x.loan === undefined && !inTalks(w, x.id))
  const shareOut: Share = 25, shareIn: Share = 50
  lendClone(w, w.clones[uOut.id], B, shareOut)
  lendClone(w, w.clones[cIn.id], user, shareIn)
  const day = marketDay(w, d)

  // loans query: one in, one out
  const loans = runQuery(s, { type: 'loans' } as unknown as Query) as unknown as LoansViewLike
  assert.equal(loans.kind, 'loans')
  assertViewShape(loans)
  assert.equal(loans.in.length, 1, 'one loan in')
  assert.equal(loans.out.length, 1, 'one loan out')
  const inRow = loans.in[0], outRow = loans.out[0]
  assert.equal(inRow.row.cloneId, cIn.id)
  assert.equal(inRow.ownerId, A)
  assert.equal(inRow.borrowerId, user)
  assert.equal(inRow.share, shareIn)
  assert.equal(inRow.untilSeason, w.season)
  const wageIn = w.clones[cIn.id].contract!.wageK
  assert.equal(inRow.partK, Math.round((wageIn * shareIn) / 100), 'the user\'s part of the borrowed clone\'s wage')
  assert.equal(inRow.partK, wagePartK(w.clones[cIn.id], user))
  assert.equal(inRow.row.loanOwnerId, A)
  assert.equal(inRow.row.loanListed, false)
  assert.equal(outRow.row.cloneId, uOut.id)
  assert.equal(outRow.ownerId, user)
  assert.equal(outRow.borrowerId, B)
  assert.equal(outRow.share, shareOut)
  assert.equal(outRow.untilSeason, w.season)
  const wageOut = w.clones[uOut.id].contract!.wageK
  assert.equal(outRow.partK, wageOut - Math.round((wageOut * shareOut) / 100), 'the user\'s part of the lent clone\'s wage')
  assert.equal(outRow.partK, wagePartK(w.clones[uOut.id], user))
  assert.equal(outRow.row.loanOwnerId, user)
  assert.equal(outRow.row.loanListed, false)

  const sNone = copy(w)
  sNone.world.userClubId = null
  const none = runQuery(sNone, { type: 'loans' } as unknown as Query) as unknown as LoansViewLike
  assert.equal(none.kind, 'loans')
  assertViewShape(none)
  assert.deepEqual([none.in, none.out], [[], []], 'no club: no loans in or out')

  // cards and rows
  const card = (id: CloneId): CloneCardLike => {
    const view = runQuery(s, { type: 'clone', cloneId: id }) as unknown as CloneCardLike
    assert.equal(view.kind, 'clone-card')
    assertViewShape(view)
    const c = w.clones[id]
    assert.equal(view.row.cloneId, id)
    assert.equal(view.row.loanListed, onLoanList(w, day, c), `row.loanListed of clone ${id}`)
    assert.equal(view.row.loanOwnerId, c.loan?.ownerId ?? null, `row.loanOwnerId of clone ${id}`)
    return view
  }
  const startersUser = new Set(day.lineup(user)?.starters ?? [])
  const uStay = lowest(w, (x) => x.clubId === user && eligible(w, x) && x.contract !== null && !x.contract.academy
    && x.joinedSeason !== w.season && x.loan === undefined && !inTalks(w, x.id) && !startersUser.has(x.id))
  const uAcad = lowest(w, (x) => x.clubId === user && (ageOf(x, w.season) < WM39.eligibleAge || x.contract?.academy === true))
  const otherClub = (x: Clone) => x.clubId !== null && x.clubId !== user
  const cListed = lowest(w, (x) => otherClub(x) && eligible(w, x) && x.contract !== null && !x.contract.academy && x.loan === undefined
    && !inTalks(w, x.id) && x.joinedSeason !== w.season && onLoanList(w, day, x))
  const cOff = lowest(w, (x) => otherClub(x) && eligible(w, x) && x.contract !== null && !x.contract.academy && x.loan === undefined
    && !inTalks(w, x.id) && x.joinedSeason !== w.season && !onLoanList(w, day, x))

  const uOutCard = card(uOut.id)
  assert.deepEqual(uOutCard.loan, { ownerId: user, borrowerId: B, share: shareOut, untilSeason: w.season, endCostK: null, endRefusal: null })
  assert.equal(uOutCard.loanOffer, null)
  assert.equal(uOutCard.loanListing, null)
  const cInCard = card(cIn.id)
  assert.deepEqual(cInCard.loan, { ownerId: A, borrowerId: user, share: shareIn, untilSeason: w.season, endCostK: Math.round((wageIn * shareIn) / 100) * 38, endRefusal: null })
  assert.equal(cInCard.loanOffer, null)
  assert.deepEqual(cInCard.loanListing, { allowed: false, reason: 'on-loan', nextSeason: true })
  const uStayCard = card(uStay.id)
  assert.equal(uStayCard.loan, null)
  assert.equal(uStayCard.loanOffer, null)
  assert.deepEqual(uStayCard.loanListing, { allowed: true, reason: null, nextSeason: false })
  const uAcadCard = card(uAcad.id)
  assert.deepEqual(uAcadCard.loanListing, { allowed: false, reason: 'academy', nextSeason: uAcad.joinedSeason === w.season })
  const cListedCard = card(cListed.id)
  assert.equal(cListedCard.loan, null)
  assert.equal(cListedCard.loanListing, null)
  assert.deepEqual(cListedCard.loanOffer, { listed: true, refusal: null })
  const cOffCard = card(cOff.id)
  assert.equal(cOffCard.loan, null)
  assert.equal(cOffCard.loanListing, null)
  assert.deepEqual(cOffCard.loanOffer, { listed: false, refusal: null })

  const market = runQuery(s, { type: 'market', filter: {} }) as unknown as MarketViewLike
  assert.equal(market.kind, 'market')
  assertViewShape(market)
  assert.ok(market.counters, 'market counters of the user\'s club')
  assert.equal(market.counters!.loansOut, 1)

  // a loan the user opens: its negotiation view, then completion's answer and transfer item
  const ownerT = (x: Clone) => x.clubId
  const cT = lowest(w, (x) => x.clubId !== null && x.clubId !== user && clubEligible(w, x) && !inTalks(w, x.id)
    && x.joinedSeason !== w.season && x.loan === undefined && releaseKeepsSquad(w, x)
    && loanScore(w, d, day, user, x, seasonTaste(w, x.id), 3, onLoanList(w, day, x)).score >= WM273.refuseBelow)
  const targetOwner = ownerT(cT)!
  const shareT: Share = 50
  s.harness = {
    answerU: (n) => (n.kind === 'loan' && n.cloneId === cT.id ? 0 : undefined),
    taste: (n) => (n.kind === 'loan' && n.cloneId === cT.id ? 3 : undefined),
  }
  ok(s, { type: 'open-negotiation', cloneId: cT.id, loanShare: shareT })
  const nT = openLoanFor(w, cT.id)
  assert.deepEqual([nT.kind, nT.buyerId, nT.sellerId, nT.cloneId], ['loan', user, targetOwner, cT.id])
  const negs = runQuery(s, { type: 'negotiations' }) as unknown as NegotiationsViewLike
  assert.equal(negs.kind, 'negotiations')
  assertViewShape(negs)
  const item = negs.items.find((x) => x.negotiationId === nT.id)
  assert.ok(item, 'the loan negotiation is in the negotiations view')
  assert.equal(item.kind, 'loan')
  assert.deepEqual(item.loan, { round: 1, offer: shareT, counter: null, agreed: null })
  assert.equal(item.fee, null)
  assert.equal(item.terms, null)

  step(s)
  assert.equal(nT.status, 'completed')
  const at = w.clones[cT.id] as LoanClone
  assert.equal(at.clubId, user)
  assert.equal(at.loan?.ownerId, targetOwner)
  assert.equal(at.loan?.share, shareT)
  const paper = runQuery(s, { type: 'newspaper' }) as unknown as NewspaperViewLike
  assert.equal(paper.kind, 'newspaper')
  assertViewShape(paper)
  const ans = paper.answers.find((x) => x.negotiationId === nT.id)
  assert.ok(ans, 'the newspaper carries the answer to the loan')
  assert.equal(ans.kind, 'loan')
  assert.equal(ans.share, shareT)
  const tr = runQuery(s, { type: 'transfers', season: 1, window: 'summer' }) as unknown as TransfersViewLike
  assert.equal(tr.kind, 'transfers')
  assertViewShape(tr)
  const deal = tr.items.find((x) => x.kind === 'loan' && x.cloneId === cT.id)
  assert.ok(deal, 'the transfers view holds the loan item')
  assert.equal(deal.share, shareT)
}

/**
 * LOAN-015 (WM-270, WM-271, WM-274): a young clone stays on his AI club's loan list in his contract's last season and on a youth
 * agreement; an older clone of a role above the quota is on it with a contract beyond the season and off it in his last season.
 * Another AI club's loan for the young clone on a youth agreement opens as a loan, and the user's opens with the share offered;
 * a clone aged 15 or less fails academy, while set-loan-listed lists the user's clone on a youth agreement and fails academy for
 * one aged 15 or less.
 */
export function loan015(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  const baseDay = marketDay(w, s.derived)
  const A = ais(w).find((k) => Object.values(w.clones).some((c) => c.clubId === k && eligible(w, c)
    && ageOf(c, w.season) <= WM274.youngTo && aiLoanList(w, k, baseDay).has(c.id)))
  assert.ok(A !== undefined, 'an AI club with a young clone on its loan list')
  const listA0 = aiLoanList(w, A, baseDay)
  const Y = lowest(w, (c) => c.clubId === A && eligible(w, c) && ageOf(c, w.season) <= WM274.youngTo && listA0.has(c.id))
  assert.ok(!(baseDay.lineup(A)?.starters ?? []).includes(Y.id), 'Y is a non-starter')
  assert.equal(aiLoanList(w, A, baseDay).has(Y.id), true, 'Y is on aiLoanList(A)')

  // Y's contract in its last season, and Y on a youth agreement
  const sLast = copy(w)
  sLast.world.clones[Y.id].contract!.untilSeason = sLast.world.season
  const dLast = buildDerived(sLast.world), dayLast = marketDay(sLast.world, dLast)
  assert.equal(aiLoanList(sLast.world, A, dayLast).has(Y.id), true, 'Y is on aiLoanList(A) in his contract\'s last season')
  const sYouth = copy(w)
  sYouth.world.clones[Y.id].contract = { wageK: 1, untilSeason: sYouth.world.season, academy: true }
  const dYouth = buildDerived(sYouth.world), dayYouth = marketDay(sYouth.world, dYouth)
  assert.equal(aiLoanList(sYouth.world, A, dayYouth).has(Y.id), true, 'Y is on aiLoanList(A) on a youth agreement')

  // a free agent aged 24 or more signed by A, so his role R holds more than WM-15's quota; O is an older non-starter of R on the list
  // (read with no limit to the list, which LOAN-037 checks)
  const cap = WM274 as unknown as { listMax: number }, wasCap = cap.listMax
  cap.listMax = 99
  try {
  const frees = Object.values(w.clones).filter((c) => c.clubId === null && eligible(w, c) && ageOf(c, w.season) >= 24)
    .sort((a, b) => a.id - b.id)
  let signed: { s: Session; d: Derived; day: MarketDay; R: Role; O: Clone } | null = null
  for (const fa of frees) {
    const cs = copy(w)
    signClone(cs.world, cs.world.clones[fa.id], A)
    const cd = buildDerived(cs.world), cday = marketDay(cs.world, cd)
    const R = fa.role
    if (cday.squad(A).filter((c) => c.role === R).length <= WM15.quota[R]) continue
    const listA = aiLoanList(cs.world, A, cday)
    const O = [...listA].map((id) => cs.world.clones[id])
      .filter((c) => c.role === R && ageOf(c, cs.world.season) >= 24)
      .sort((a, b) => a.id - b.id)[0]
    if (O === undefined) continue
    signed = { s: cs, d: cd, day: cday, R, O: cs.world.clones[O.id] }
    break
  }
  assert.ok(signed, 'a free agent signing that makes a role exceed the quota and puts an older non-starter on A\'s loan list')
  const listSigned = aiLoanList(signed.s.world, A, signed.day)
  assert.equal(listSigned.has(signed.O.id), true, 'O is on aiLoanList(A) after the signing')
  assert.ok(signed.O.contract !== null && !signed.O.contract.academy && signed.O.contract.untilSeason > signed.s.world.season,
    'O has a professional contract beyond the season')
  const sOLast = copy(signed.s.world)
  sOLast.world.clones[signed.O.id].contract!.untilSeason = sOLast.world.season
  const dO = buildDerived(sOLast.world), dayO = marketDay(sOLast.world, dO)
  assert.equal(aiLoanList(sOLast.world, A, dayO).has(signed.O.id), false, 'O is off aiLoanList(A) in his contract\'s last season')
  } finally { cap.listMax = wasCap }

  // B's loan for Y on the youth agreement, and the user's, on separate copies
  const B = ais(w).find((k) => k !== A)
  assert.ok(B !== undefined, 'another AI club')
  const sB = copy(sYouth.world)
  openLoan(sB, B, Y.id, 25, { kind: 'loan', starterId: null })
  const nB = openLoanFor(sB.world, Y.id)
  assert.equal(nB.kind, 'loan')
  assert.equal(nB.buyerId, B)
  assert.equal(nB.sellerId, A)
  assert.deepEqual(nB.loan, { round: 1, offer: 25, counter: null })
  const sUser = copy(sYouth.world)
  ok(sUser, { type: 'open-negotiation', cloneId: Y.id, loanShare: 25 })
  const nUser = openLoanFor(sUser.world, Y.id)
  assert.equal(nUser.kind, 'loan')
  assert.deepEqual(nUser.loan, { round: 1, offer: 25, counter: null })

  // a clone aged 15 or less fails academy
  const sAcad = copy(w)
  const youngOther = lowest(sAcad.world, (c) => c.clubId !== null && c.clubId !== user && ageOf(c, sAcad.world.season) < WM39.eligibleAge)
  refused(sAcad, { type: 'open-negotiation', cloneId: youngOther.id, loanShare: 25 }, 'academy')

  // set-loan-listed lists the user's clone on a youth agreement, and fails academy for a clone aged 15 or less
  const sList = copy(w)
  const uYouth = lowest(sList.world, (c) => c.clubId === user && eligible(sList.world, c) && c.loan === undefined && !inTalks(sList.world, c.id) && c.joinedSeason !== sList.world.season)
  sList.world.clones[uYouth.id].contract = { wageK: 1, untilSeason: sList.world.season, academy: true }
  sList.derived = buildDerived(sList.world)
  ok(sList, { type: 'set-loan-listed', cloneId: uYouth.id, listed: true })
  assert.equal((sList.world.clones[uYouth.id] as LoanClone).loanListed, true, 'set-loan-listed lists the user\'s clone on a youth agreement')
  const uYoung = lowest(sList.world, (c) => c.clubId === user && ageOf(c, sList.world.season) < WM39.eligibleAge)
  refused(sList, { type: 'set-loan-listed', cloneId: uYoung.id, listed: true }, 'academy')
}

/**
 * LOAN-016 (WM-275): need (3) depth. The lowest-id AI club k holding exactly WM-15's quota of every role, with no loans in or out,
 * no pending transfers and no open purchase, signing or loan talks, has no depth pick. On a copy where k's lowest-id non-starter D
 * moves for good to another AI club, leaving k one D short, loanDepthPick(k) picks the highest slot value in his main position D at another club on his
 * club's loan list, in no talks, with no pending transfer, join chance at least 0.5 and a share that fits (ties to the lower id),
 * at LOAN-011's share, with need role D; loanPick(k) is a need (1) or (2) pick when one has a candidate and otherwise
 * loanDepthPick's result. With a pending arrival of a D, an open loan talk for a D, or the non-starter lent out in place of the
 * move, loanDepthPick(k) is null.
 */
export function loan016(): void {
  // a seed of its own; on g130 every AI club at its quotas holds open talks at day 2, since a seller agrees several bids
  const s = career('loan-016-b', { kind: 'summer-window', day: 2 }), w0 = s.world, user = w0.userClubId!
  rich(w0, [user, ...ais(w0)])
  const roles: readonly Role[] = ['P', 'D', 'M', 'F']
  const d0 = buildDerived(w0), day0 = marketDay(w0, d0)
  const k = ais(w0).find((x) => {
    const squad = day0.squad(x)
    if (!roles.every((r) => squad.filter((c) => c.role === r).length === WM15.quota[r])) return false
    if (loansIn(w0, x).length > 0 || loansOut(w0, x).length > 0) return false
    if (pendingTransfers(w0).some((p) => p.buyerId === x || p.sellerId === x)) return false
    if ((w0.market?.negotiations ?? []).some((n) => n.status === 'open' && n.buyerId === x
      && (n.kind === 'purchase' || n.kind === 'free-agent' || n.kind === 'loan'))) return false
    return true
  })
  assert.ok(k !== undefined, 'an AI club at the WM-15 quota of every role with no loans, pending transfers or open talks')
  assert.equal(loanDepthPick(w0, d0, day0, k, newScan(w0)), null, 'k at its quota of every role has no depth pick')

  const startersK = new Set(day0.lineup(k)?.starters ?? [])
  const movedD = lowest(w0, (c) => c.clubId === k && c.role === 'D' && eligible(w0, c) && !startersK.has(c.id))
  const other = ais(w0).find((x) => x !== k)
  assert.ok(other !== undefined, 'another AI club')
  const sMoved = copy(w0)
  signClone(sMoved.world, sMoved.world.clones[movedD.id], other)
  const dMoved = buildDerived(sMoved.world), dayMoved = marketDay(sMoved.world, dMoved), scanMoved = newScan(sMoved.world)
  const dp = loanDepthPick(sMoved.world, dMoved, dayMoved, k, scanMoved)
  assert.ok(dp !== null, 'k one D short picks a depth loan')
  const c = sMoved.world.clones[dp.cloneId]
  assert.ok(c !== undefined, `pick ${dp.cloneId} is a clone`)
  assert.equal(c.role, 'D')
  assert.ok(c.clubId !== null && c.clubId !== k, 'the depth pick is at another club')
  assert.equal(onLoanList(sMoved.world, dayMoved, c), true, 'the depth pick is on his club\'s loan list')
  assert.equal(inTalks(sMoved.world, c.id), false, 'the depth pick is in no talks')
  assert.ok(!scanMoved.pending.has(c.id), 'the depth pick has no pending transfer')
  assert.ok(loanJoinChance(sMoved.world, dMoved, dayMoved, k, c, true) >= 0.5, 'the depth pick has join chance at least 0.5')
  const expectedShare = loanShareFor(sMoved.world, dayMoved, k, c)
  assert.ok(expectedShare !== undefined, 'the depth pick has a share')
  assert.equal(dp.share, expectedShare, 'the depth pick\'s share')
  assert.deepEqual(dp.need, { kind: 'loan', starterId: null, role: 'D' })
  const candidates = loanCandidates(sMoved.world, dayMoved, k, scanMoved)
  const passing = candidates.filter((x) => x.role === 'D' && loanJoinChance(sMoved.world, dMoved, dayMoved, k, x, true) >= 0.5
    && loanShareFor(sMoved.world, dayMoved, k, x) !== undefined)
  assert.ok(passing.length > 0, 'a passing D for depth')
  const scoreOf = (x: Clone) => slotValue(dMoved, x.id, x.mainPosition)
  const maxScore = Math.max(...passing.map(scoreOf))
  const bestId = Math.min(...passing.filter((x) => scoreOf(x) === maxScore).map((x) => x.id))
  assert.equal(dp.cloneId, bestId, 'the depth pick is the highest slot value in his main position, ties to the lower id')

  // loanPick takes need (1) or (2) when one has a candidate, else loanDepthPick's result
  const lp = loanPick(sMoved.world, dMoved, dayMoved, k, scanMoved)
  const { lineup, slots, weak } = weakestStarters(dMoved, dayMoved, k)
  const joins = (x: Clone, bar: number) => loanJoinChance(sMoved.world, dMoved, dayMoved, k, x, true) >= bar
  const shareFits = (x: Clone) => loanShareFor(sMoved.world, dayMoved, k, x) !== undefined
  const need1: CloneId[] = []
  for (const st of weak) for (const x of candidates) {
    const gain = slotValue(dMoved, x.id, st.slot) - st.value
    if (gain >= WM109.gainMin && joins(x, WM109.joinBar.upgrade) && shareFits(x)) need1.push(x.id)
  }
  const cover = dayMoved.coverValues(k)
  assert.ok(cover, `club ${k} has cover values`)
  const cv = cover!
  const starterVals = lineup.starters.map((id, i) => slotValue(dMoved, id, slots[i]))
  const gainOf = (x: Clone): number => {
    let best = -Infinity
    for (let i = 0; i < slots.length; i++) {
      const v = slotValue(dMoved, x.id, slots[i])
      if (v <= starterVals[i] && v - cv[i] >= WM109.gainMin) best = Math.max(best, v - cv[i])
    }
    return best
  }
  const need2: CloneId[] = []
  for (const x of candidates) {
    if (gainOf(x) >= WM109.gainMin && joins(x, WM109.joinBar.bench) && shareFits(x)) need2.push(x.id)
  }
  if (need1.length > 0) {
    assert.ok(lp !== null && lp.need.starterId !== null && lp.need.role === undefined, 'loanPick takes need (1) when it has a candidate')
  } else if (need2.length > 0) {
    assert.ok(lp !== null && lp.need.starterId === null && lp.need.role === undefined, 'loanPick takes need (2) when need (1) has no candidate')
  } else {
    assert.deepEqual(lp, dp, 'loanPick falls back to loanDepthPick when needs (1) and (2) have no candidate')
  }

  // a pending arrival of a D, an open loan talk for a D, or the D lent out still leaves no depth pick
  const sPend = copy(sMoved.world)
  const arrival = lowest(sPend.world, (x) => x.clubId !== null && x.clubId !== k && x.role === 'D' && eligible(sPend.world, x)
    && !x.loan && !inTalks(sPend.world, x.id) && x.id !== movedD.id)
  ;(sPend.world.pendingTransfers ??= []).push({
    cloneId: arrival.id, buyerId: k, sellerId: arrival.clubId!, feeK: 0, wageK: 1, years: 1,
    agreedSeason: sPend.world.season, agreedMatchday: 1, window: 'summer' as const, season: sPend.world.season, bidders: 1,
  })
  const dPend = buildDerived(sPend.world), dayPend = marketDay(sPend.world, dPend), scanPend = newScan(sPend.world)
  assert.equal(loanDepthPick(sPend.world, dPend, dayPend, k, scanPend), null, 'a pending D fills the short role')

  const sTalk = copy(sMoved.world)
  const talked = lowest(sTalk.world, (x) => x.clubId !== null && x.clubId !== k && x.role === 'D' && eligible(sTalk.world, x)
    && !x.loan && !inTalks(sTalk.world, x.id) && x.id !== movedD.id)
  openLoan(sTalk, k, talked.id, 25, { kind: 'loan', starterId: null })
  const dTalk = buildDerived(sTalk.world), dayTalk = marketDay(sTalk.world, dTalk), scanTalk = newScan(sTalk.world)
  assert.equal(loanDepthPick(sTalk.world, dTalk, dayTalk, k, scanTalk), null, 'an open loan talk for a D fills the short role')

  const sLoan = copy(w0)
  lendClone(sLoan.world, sLoan.world.clones[movedD.id], other, 25)
  const dLoan = buildDerived(sLoan.world), dayLoan = marketDay(sLoan.world, dLoan), scanLoan = newScan(sLoan.world)
  assert.equal(loanDepthPick(sLoan.world, dLoan, dayLoan, k, scanLoan), null, 'a D lent out still counts as k\'s own')
}

/**
 * LOAN-017 (WM-270, WM-88): the lowest-id eligible AI clone not on a youth agreement, under contract beyond the season at a wage,
 * not joined this season, not on loan and not in talks is lent to the user's club at share 50; his card at the borrower quotes no
 * release cost, while the user's own lowest-id eligible clone not on a youth agreement, not on loan and under contract has a
 * non-null release whose costK is an integer of 0 or more; both cards pass the view shape.
 */
export function loan017(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  const loanee = lowest(w, (x) => x.clubId !== null && x.clubId !== user && eligible(w, x) && x.contract !== null
    && !x.contract.academy && x.contract.untilSeason > w.season && x.contract.wageK > 0
    && x.joinedSeason !== w.season && x.loan === undefined && !inTalks(w, x.id))
  lendClone(w, w.clones[loanee.id], user, 50)
  const uOwn = lowest(w, (x) => x.clubId === user && eligible(w, x) && x.contract !== null && !x.contract.academy && x.loan === undefined)
  const card = (id: CloneId): CloneCardLike => {
    const view = runQuery(s, { type: 'clone', cloneId: id }) as unknown as CloneCardLike
    assert.equal(view.kind, 'clone-card')
    assertViewShape(view)
    return view
  }
  const loaneeCard = card(loanee.id)
  assert.equal(loaneeCard.release, null, 'a loanee\'s card at the borrower quotes no release cost')
  const ownCard = card(uOwn.id)
  assert.ok(ownCard.release !== null, 'the user\'s own clone\'s card quotes a release cost')
  assert.ok(Number.isInteger(ownCard.release!.costK) && ownCard.release!.costK >= 0, `the release costK is an integer of 0 or more: ${ownCard.release!.costK}`)
}

/**
 * LOAN-018 (WM-274): the first AI club A in id order holding an older unused non-starter O on a professional contract beyond the
 * season, of a role at most WM-15's quota, not on loan, not joined this season, not in talks and with no pending transfer, whose
 * loan keeps A's squad and role minimums, has O on aiLoanList(A); on a copy where O's contract ends this season he is off it. A
 * lowest-id AI clone C meeting every condition of O except that he is a non-starter in his club's covers is on his club's list
 * exactly when WM-274's unused-covers flag is true.
 */
export function loan018(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  const d = s.derived, day = marketDay(w, d)
  const conditions = (c: Clone, k: ClubId, cover: 'not' | 'is'): boolean => {
    if (c.clubId !== k) return false
    const starters = new Set(day.lineup(k)?.starters ?? [])
    const covers = day.covers(k)
    const inCovers = covers?.has(c.id) ?? false
    if (starters.has(c.id)) return false
    if (cover === 'not' ? inCovers : !inCovers) return false
    return eligible(w, c) && ageOf(c, w.season) > WM274.youngTo
      && day.squad(k).filter((x) => x.role === c.role).length <= WM15.quota[c.role]
      && c.contract !== null && !c.contract.academy && c.contract.untilSeason > w.season
      && c.loan === undefined && c.joinedSeason !== w.season
      && !inTalks(w, c.id) && !pendingTransfers(w).some((p) => p.cloneId === c.id)
      && releaseKeepsSquad(w, c)
  }
  let found: { A: ClubId; O: Clone } | null = null
  for (const k of ais(w)) {
    const O = Object.values(w.clones).filter((c) => conditions(c, k, 'not')).sort((a, b) => a.id - b.id)[0]
    if (O) { found = { A: k, O }; break }
  }
  assert.ok(found, 'an AI club with an older unused non-starter under a professional contract beyond the season')
  const { A, O } = found
  assert.equal(aiLoanList(w, A, day).has(O.id), true, 'O is on aiLoanList(A)')

  const sLast = copy(w)
  sLast.world.clones[O.id].contract!.untilSeason = sLast.world.season
  const dLast = buildDerived(sLast.world), dayLast = marketDay(sLast.world, dLast)
  assert.equal(aiLoanList(sLast.world, A, dayLast).has(O.id), false, 'O is off aiLoanList(A) in his contract\'s last season')

  const unusedCovers = (WM274 as unknown as { unusedCovers?: boolean }).unusedCovers
  const C = Object.values(w.clones).filter((c) => {
    const k = c.clubId
    return k !== null && ais(w).includes(k) && conditions(c, k, 'is')
  }).sort((a, b) => a.id - b.id)[0]
  if (C !== undefined) {
    assert.equal(aiLoanList(w, C.clubId!, day).has(C.id), Boolean(unusedCovers),
      'a bench cover is on his club\'s loan list exactly when WM-274\'s unused-covers flag is true')
  }
}

/**
 * LOAN-019 (WM-271): the card's loanOffer of any other club's clone carries the refusal a loan ask would get now
 */
export function loan019(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  const [A, B] = ais(w)
  assert.ok(A !== undefined && B !== undefined, 'two AI clubs')
  rich(w, [user, ...ais(w)])
  const card = (session: Session, id: CloneId): CloneCardLike['loanOffer'] => {
    const view = runQuery(session, { type: 'clone', cloneId: id }) as unknown as CloneCardLike
    assert.equal(view.kind, 'clone-card')
    assertViewShape(view)
    return view.loanOffer
  }
  const ask = (id: CloneId) => ({ type: 'open-negotiation', cloneId: id, loanShare: 0 })
  const refusedCase = (session: Session, id: CloneId, code: string, what: string): void => {
    const offer = card(session, id)
    assert.ok(offer, `${what}: loanOffer present`)
    assert.equal(offer.refusal, code, `${what}: refusal`)
    refused(session, ask(id), code)
  }
  const base = lowest(w, (c) => c.clubId === A && clubEligible(w, c) && !inTalks(w, c.id) && c.joinedSeason !== w.season && c.loan === undefined)

  // a. no refusal: the loan ask opens
  const ca = copy(w)
  const offerA = card(ca, base.id)
  assert.ok(offerA, 'a: loanOffer present')
  assert.equal(offerA.refusal, null, 'a: an eligible clone of another club in a window has no refusal')
  ok(ca, ask(base.id))

  // b. window-closed on a matchday
  const md = copy(w)
  md.world.phase = { kind: 'matchday', next: 1 }
  refusedCase(md, base.id, 'window-closed', 'b: matchday')

  // c. joined this season: allowed 
  const csJoined = copy(w)
  csJoined.world.clones[base.id].joinedSeason = csJoined.world.season
  assert.equal(card(csJoined, base.id)?.refusal, null, 'c: joined this season has no refusal')
  ok(csJoined, ask(base.id))

  // d. lent-this-season
  const csLent = copy(w)
  csLent.world.clones[base.id].lentSeason = csLent.world.season
  refusedCase(csLent, base.id, 'lent-this-season', 'd: lent this season')

  // e. on-loan
  const csLoan = copy(w)
  lendClone(csLoan.world, csLoan.world.clones[base.id], B, 25)
  refusedCase(csLoan, base.id, 'on-loan', 'e: on loan')

  // f. clone-in-talks
  const csTalks = copy(w)
  openNegotiation(csTalks, A, base.id, null)
  refusedCase(csTalks, base.id, 'clone-in-talks', 'f: in renewal talks')
  const csBid = copy(w)   // another club's purchase talks leave him open to a loan
  openNegotiation(csBid, B, base.id, { feeK: 1 }, null)
  const bid = runQuery(csBid, { type: 'clone', cloneId: base.id })
  assert.ok(bid.kind === 'clone-card')
  assert.equal(bid.loanOffer?.refusal, null, 'f: in another club\'s purchase talks')

  // g. academy
  const academy = lowest(w, (c) => c.clubId !== null && c.clubId !== user && ageOf(c, w.season) < WM39.eligibleAge)
  refusedCase(s, academy.id, 'academy', 'g: academy')

  // h. null: a free agent, the user's own clone, a user clone lent to an AI club
  const free = lowest(w, (c) => c.clubId === null && eligible(w, c))
  assert.equal(card(s, free.id), null, 'h: a free agent has no loan offer')
  const own = lowest(w, (c) => c.clubId === user && eligible(w, c) && c.contract !== null && !c.contract.academy && c.loan === undefined && !inTalks(w, c.id))
  assert.equal(card(s, own.id), null, 'h: the user\'s own clone has no loan offer')
  const csLentOut = copy(w)
  lendClone(csLentOut.world, csLentOut.world.clones[own.id], A, 25)
  assert.equal(card(csLentOut, own.id), null, 'h: a user clone lent to an AI club has no loan offer')
}

/**
 * LOAN-040 (WM-274): a clone the Market shows for loan is still shown for loan while the user, or another club, talks about him
 */
export function loan040(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  const rows = (session: Session): Map<number, { cloneId: number; loanListed: boolean }> => {
    const view = runQuery(session, { type: 'market', filter: {} } as unknown as Query) as unknown as { rows: { cloneId: number; loanListed: boolean }[] }
    return new Map(view.rows.map((r) => [r.cloneId, r]))
  }
  const cardListed = (session: Session, id: CloneId) => (runQuery(session, { type: 'clone', cloneId: id }) as unknown as CloneCardLike).loanOffer?.listed
  const before = rows(s)
  const x = lowest(w, (c) => c.clubId !== null && c.clubId !== user && before.get(c.id)?.loanListed === true && !inTalks(w, c.id))
  const cases: [string, (c: Session) => void][] = [
    ['his loan asked by the user', (c) => ok(c, { type: 'open-negotiation', cloneId: x.id, loanShare: 50 })],
    ['a bid of the user', (c) => ok(c, { type: 'open-negotiation', cloneId: x.id, feeK: Math.max(1, x.marketValueK) })],
    ['a bid of another club', (c) => { openNegotiation(c, ais(w).find((k) => k !== x.clubId)!, x.id, { feeK: 1 }, null) }],
  ]
  for (const [what, open] of cases) {
    const c = copy(w)
    open(c)
    assert.ok(inTalks(c.world, x.id), `${what}: in talks`)
    assert.equal(rows(c).get(x.id)?.loanListed, true, `${what}: the Market row still reads for loan`)
    assert.equal(cardListed(c, x.id), true, `${what}: the card still reads for loan`)
    assert.ok(aiLoanList(c.world, x.clubId!, marketDay(c.world, c.derived)).has(x.id), `${what}: AI clubs may ask for him meanwhile`)
  }
}

/**
 * LOAN-041: a clone who joined his club this season may be listed for loan, asked for on loan and put on his AI club's loan
 * list; once lent, even ended the same day, lentSeason refuses a new listing and a new ask and keeps him off the loan list; the
 * season after, both are allowed again; a world with lentSeason passes validate-world.
 */
export function loan041(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  for (const k of [user, ...ais(w)]) {
    fund(w, k, RICH)
    w.clubs[k].finance.expectedRevenueK = RICH
  }
  s.derived = buildDerived(w)
  const day = marketDay(w, s.derived)
  const starters = new Set(day.lineup(user)?.starters ?? [])
  const u = lowest(w, (c) => c.clubId === user && eligible(w, c) && c.contract !== null && !c.contract.academy && c.loan === undefined && !starters.has(c.id))
  u.joinedSeason = w.season
  let ai: { k: ClubId; c: Clone } | null = null
  for (const k of ais(w)) {
    const list = aiLoanList(w, k, day)
    for (const id of [...list].sort((a, b) => a - b)) {
      const c = w.clones[id]
      if (!ai || c.id < ai.c.id) ai = { k, c }
    }
  }
  assert.ok(ai, 'an AI club clone that fits its loan list')
  const { k, c } = ai
  c.joinedSeason = w.season
  s.derived = buildDerived(w)
  const day0 = marketDay(w, s.derived)
  // set-loan-listed is accepted and the loan ask opens; the AI club's loan list holds its clone 
  ok(s, { type: 'set-loan-listed', cloneId: u.id, listed: true })
  assert.equal((u as LoanClone).loanListed, true, 'set-loan-listed lists the user\'s clone who joined this season')
  ok(s, { type: 'open-negotiation', cloneId: c.id, loanShare: 0 })
  const ask = openLoanFor(w, c.id)
  assert.deepEqual([ask.kind, ask.buyerId, ask.sellerId, ask.cloneId, ask.loan], ['loan', user, k, c.id, { round: 1, offer: 0, counter: null }])
  assert.equal(aiLoanList(w, k, day0).has(c.id), true, 'the AI club\'s loan list holds its clone who joined this season')
  ok(s, { type: 'walk-away', negotiationId: ask.id })
  // each lent by hand and his loan ended early the same day
  lendClone(w, u, ais(w)[0]!, 25)
  lendClone(w, c, user, 25)
  assert.equal(u.lentSeason, w.season, 'u\'s loan sets lentSeason')
  assert.equal(c.lentSeason, w.season, 'c\'s loan sets lentSeason')
  returnLoan(w, u, 'summer', 2, true)
  returnLoan(w, c, 'summer', 2, true)
  s.derived = buildDerived(w)
  assert.equal(u.lentSeason, w.season, 'u\'s lentSeason is kept when the loan ends')
  assert.equal(c.lentSeason, w.season, 'c\'s lentSeason is kept when the loan ends')
  // after it set-loan-listed and the ask are refused lent-this-season and the AI club's loan list does not hold him
  refused(s, { type: 'set-loan-listed', cloneId: u.id, listed: true }, 'lent-this-season')
  refused(s, { type: 'open-negotiation', cloneId: c.id, loanShare: 0 }, 'lent-this-season')
  const day1 = marketDay(w, s.derived)
  assert.equal(aiLoanList(w, k, day1).has(c.id), false, 'the AI club\'s loan list drops a clone lent this season')
  // with the season one later both are allowed again
  const sNext = copy(w)
  sNext.world.season += 1
  sNext.derived = buildDerived(sNext.world)
  ok(sNext, { type: 'set-loan-listed', cloneId: u.id, listed: true })
  ok(sNext, { type: 'open-negotiation', cloneId: c.id, loanShare: 0 })
  // a world with lentSeason passes validate-world
  assert.deepEqual(validateWorld(structuredClone(encodeWorld(w))), [])
}

/** WM-272's age term of a clone at his owner, from the constants. */
const ageTermOf = (w: World, c: Clone): number => {
  const age = ageOf(c, w.season)
  return age <= WM272.youngTo ? WM272.ageYoung : age <= WM272.midTo ? WM272.ageMid : 0
}
/** WM-272's ownerYes from the constants: the place term is 0 for a listed clone, else starter, cover or 0. */
const ownerYesOracle = (w: World, day: MarketDay, c: Clone, share: Share, listed: boolean): number => {
  const owner = c.clubId!
  const starter = day.lineup(owner)?.starters.includes(c.id) ?? false
  const place = listed ? 0 : starter ? WM272.starter : (day.covers(owner)?.has(c.id) ?? false) ? WM272.cover : 0
  const step = (share - WM272.shareMid) / WM272.shareStep
  const L = WM272.base + place + ageTermOf(w, c) + WM272.share * step + (listed ? WM272.listed : 0)
  return 1 / (1 + Math.exp(-L))
}
/** The owner's money term is 0: its budget is not below 0 and 38 matchdays of its bill fit WM-108's wage share of expected revenue. */
const assertRich = (w: World, day: MarketDay, owner: ClubId): void => {
  const f = w.clubs[owner].finance
  assert.ok(!(f.budgetK < 0 || 38 * day.bill(owner) > WM108.wageShare * f.expectedRevenueK),
    `owner ${owner} is rich: the money term is 0`)
}
/** WM-273's loanJoinChance at z = 0 from the constants, with `ownerPlace` his place at his owner. */
const joinChanceOracle = (w: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, ownerPlace: number): number => {
  const there = placeAt(d, day, k, c)
  const past = moveParts(w, d, day, k, c, 0).past
  const sd = Math.sqrt(WM97.tasteSeason * WM97.tasteSeason + WM97.tasteTalks * WM97.tasteTalks)
  return phi((WM97.weight * placeW(ageOf(c, w.season)) * (there - ownerPlace) + loanLevel(w, k, c, 0) + past + WM97.move - WM273.refuseBelow) / sd)
}
/** WM-273's loanScore from the constants, with `ownerPlace` his place at his owner. */
const scoreOracle = (w: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, season: number, talks: number, ownerPlace: number): number => {
  const z = ambitionZ(c)
  const amb = WM97.weight * Math.min(2, Math.max(0, 1 + z))
  const there = placeAt(d, day, k, c)
  const past = moveParts(w, d, day, k, c, z).past
  return amb * placeW(ageOf(c, w.season)) * (there - ownerPlace) + loanLevel(w, k, c, z) + past + WM97.move
    + WM97.tasteSeason * season + WM97.tasteTalks * talks
}

/**
 * LOAN-020 (WM-272, WM-273): S, the lowest-id starter of the user's auto-lineup who is eligible, under a contract not on a youth
 * agreement, not joined this season and not in talks, is put on the user's loan list; with or without the transfer list ownerYes
 * reads no place term at the five shares and matches the WM-272 oracle within 1e-9, while unlisted it has the starter term and
 * reads his place 2 at his owner. loanJoinChance and loanScore of S for the lowest-id AI club B match the WM-273 oracles with his
 * place at his owner 0 listed and 2 unlisted; in a talk B opens at share 50 and the user accepts, the clone's score held on the
 * negotiation is the listed loanScore at the moment he answers, and the listed and unlisted scores differ.
 */
export function loan020(): void {
  const base = career(SEED, { kind: 'summer-window', day: 2 }), user = base.world.userClubId!
  rich(base.world, [user, ...ais(base.world)])
  const s = copy(base.world), w = s.world, d = s.derived, day = marketDay(w, d)
  const starters = new Set(day.lineup(user)?.starters ?? [])
  const S = lowest(w, (x) => x.clubId === user && starters.has(x.id) && eligible(w, x)
    && x.contract !== null && !x.contract.academy && x.joinedSeason !== w.season && !inTalks(w, x.id))
  const B = ais(w)[0]
  assert.ok(B !== undefined, 'the lowest-id AI club')
  assert.equal(placeAt(d, day, user, S), 2, `placeAt of S (clone ${S.id}) at his owner`)
  ok(s, { type: 'set-loan-listed', cloneId: S.id, listed: true })
  assert.equal((w.clones[S.id] as LoanClone).loanListed, true, `S (clone ${S.id}) is on the user's loan list`)
  assertRich(w, day, user)

  // listed: the owner reads no place term, at the five shares
  for (const share of shareList) {
    within(ownerYes(w, day, S, share, true), ownerYesOracle(w, day, S, share, true), 1e-9,
      `ownerYes listed clone ${S.id} at share ${share} against the WM-272 oracle`)
  }
  // also on the transfer list
  const sT = copy(w)
  const tr = applyCommand(sT, { type: 'set-listed', cloneId: S.id, listed: true })
  assert.ok(tr.ok, `set-listed refused: ${tr.ok ? '' : JSON.stringify(tr.rejection)}`)
  const dayT = marketDay(sT.world, sT.derived)
  assertRich(sT.world, dayT, user)
  for (const share of shareList) {
    within(ownerYes(sT.world, dayT, sT.world.clones[S.id], share, true),
      ownerYesOracle(sT.world, dayT, sT.world.clones[S.id], share, true), 1e-9,
      `ownerYes listed and transfer-listed clone ${S.id} at share ${share} against the WM-272 oracle`)
  }
  // the clone's score and join chance at B, listed: his place at his owner is 0
  const season = seasonTaste(w, S.id)
  within(loanJoinChance(w, d, day, B, S, true), joinChanceOracle(w, d, day, B, S, 0), 1e-9,
    `loanJoinChance listed clone ${S.id} against the WM-273 oracle`)
  within(loanScore(w, d, day, B, S, season, 0, true).score, scoreOracle(w, d, day, B, S, season, 0, 0), 1e-9,
    `loanScore listed clone ${S.id} against the WM-273 oracle`)

  // unlisted: his place at his owner is 2 (the starter term)
  const sU = copy(w)
  ok(sU, { type: 'set-loan-listed', cloneId: S.id, listed: false })
  assert.ok(!(sU.world.clones[S.id] as LoanClone).loanListed, `S (clone ${S.id}) is off the user's loan list`)
  const wU = sU.world, dU = sU.derived, dayU = marketDay(wU, dU), SU = wU.clones[S.id]
  assertRich(wU, dayU, user)
  for (const share of shareList) {
    within(ownerYes(wU, dayU, SU, share, false), ownerYesOracle(wU, dayU, SU, share, false), 1e-9,
      `ownerYes unlisted clone ${S.id} at share ${share} against the WM-272 oracle`)
  }
  const ownerPlaceU = placeAt(dU, dayU, user, SU)
  assert.equal(ownerPlaceU, 2, `placeAt of unlisted clone ${S.id} at his owner`)
  within(loanJoinChance(wU, dU, dayU, B, SU, false), joinChanceOracle(wU, dU, dayU, B, SU, ownerPlaceU), 1e-9,
    `loanJoinChance unlisted clone ${S.id} against the WM-273 oracle`)
  within(loanScore(wU, dU, dayU, B, SU, seasonTaste(wU, S.id), 0, false).score,
    scoreOracle(wU, dU, dayU, B, SU, seasonTaste(wU, S.id), 0, ownerPlaceU), 1e-9,
    `loanScore unlisted clone ${S.id} against the WM-273 oracle`)

  // the talk: B opens at share 50, the user accepts, the clone's answer reads the listed score
  const sTalk = copy(w)
  const wTalk = sTalk.world
  openLoan(sTalk, B, S.id, 50, { kind: 'loan', starterId: null })
  const n = openLoanFor(wTalk, S.id)
  let ran = 0
  let listedScore: number | undefined, unlistedScore: number | undefined
  sTalk.harness = {
    taste: (x) => {
      if (x.kind !== 'loan' || x.cloneId !== S.id) return undefined
      ran++
      const dayH = marketDay(sTalk.world, sTalk.derived)
      const c = sTalk.world.clones[S.id]
      const seasonH = seasonTaste(sTalk.world, S.id)
      listedScore = loanScore(sTalk.world, sTalk.derived, dayH, B, c, seasonH, 0, true).score
      unlistedScore = loanScore(sTalk.world, sTalk.derived, dayH, B, c, seasonH, 0, false).score
      return 0
    },
  }
  ok(sTalk, { type: 'accept', negotiationId: n.id })
  assert.deepEqual([n.status, n.turn, n.loan?.agreed], ['open', 'clone', 50])
  assert.equal(ran, 0, `the taste hook waits for the clone's answer to clone ${S.id}`)
  const W275 = WM275 as unknown as { joinStarter: number; joinCover: number; joinReserve: number }, was275 = { ...W275 }
  Object.assign(W275, { joinStarter: 2, joinCover: 2, joinReserve: 2 })   // the AI's other loans held out of the day
  try { step(sTalk) } finally { Object.assign(W275, was275) }
  assert.equal(ran, 1, `the taste hook ran for the loan of clone ${S.id}`)
  assert.ok(listedScore !== undefined && unlistedScore !== undefined, 'the hook computed both scores')
  const held = n.hidden.score
  assert.ok(typeof held === 'number', `the negotiation of clone ${S.id} holds the clone's score`)
  within(held, listedScore!, 1e-9, `the negotiation's hidden.score against the listed loanScore of clone ${S.id}`)
  assert.ok(Math.abs(listedScore! - unlistedScore!) > 0.1,
    `listed and unlisted loanScore of clone ${S.id} differ: ${listedScore} against ${unlistedScore}`)
}

/**
 * LOAN-021 (WM-272, WM-273, WM-274): X, the lowest-id bench cover on the loan list of the lowest-id AI club whose list holds one
 * of its covers, is on onLoanList while T, the lowest-id starter of an AI auto-lineup who is eligible, under a contract not on a
 * youth agreement and not in talks, is not. ownerYes of X matches the WM-272 oracle at the five shares with no place term listed
 * and the cover term unlisted; loanJoinChance and loanScore of X for the lowest-id AI club B other than X's and T's match the
 * WM-273 oracles with his place at his owner 0 listed and 1 unlisted; ownerYes of T unlisted has the starter term and
 * loanJoinChance of T has his place 2 at his owner. In a talk B opens for X at share 50, the owner's draw 0 and the clone's talks
 * taste 0, one window day later the clone's score held on the negotiation is the listed loanScore at the moment he answers.
 */
export function loan021(): void {
  const base = career(SEED, { kind: 'summer-window', day: 2 }), user = base.world.userClubId!
  rich(base.world, [user, ...ais(base.world)])
  const s = copy(base.world), w = s.world, d = s.derived, day = marketDay(w, d)
  const found = ais(w).find((k) => {
    const covers = day.covers(k)
    return covers !== null && [...aiLoanList(w, k, day)].some((id) => covers.has(id) && !(day.lineup(k)?.starters.includes(id) ?? false))
  })
  assert.ok(found !== undefined, 'an AI club whose loan list holds one of its bench covers')
  const ownerX = found
  const X = lowest(w, (c) => c.clubId === ownerX && aiLoanList(w, ownerX, day).has(c.id) && (day.covers(ownerX)?.has(c.id) ?? false))
  const T = lowest(w, (c) => c.clubId !== null && ais(w).includes(c.clubId)
    && (day.lineup(c.clubId)?.starters.includes(c.id) ?? false)
    && eligible(w, c) && c.contract !== null && !c.contract.academy && !inTalks(w, c.id))
  const ownerT = T.clubId!
  const foundB = ais(w).find((k) => k !== ownerX && k !== ownerT)
  assert.ok(foundB !== undefined, 'an AI club other than X\'s and T\'s')
  const B = foundB
  assert.equal(onLoanList(w, day, X), true, `X (clone ${X.id}) is on his club's loan list`)
  assert.equal(onLoanList(w, day, T), false, `T (clone ${T.id}) is not on his club's loan list`)

  // X is a bench cover of his owner: ownerYes reads no place listed and the cover term unlisted
  assert.equal(day.covers(ownerX)?.has(X.id), true, `X (clone ${X.id}) is a bench cover of his owner`)
  assert.ok(!(day.lineup(ownerX)?.starters.includes(X.id) ?? false), `X (clone ${X.id}) is not a starter of his owner`)
  assertRich(w, day, ownerX)
  for (const share of shareList) {
    within(ownerYes(w, day, X, share, true), ownerYesOracle(w, day, X, share, true), 1e-9,
      `ownerYes listed clone ${X.id} at share ${share} against the WM-272 oracle`)
  }
  for (const share of shareList) {
    within(ownerYes(w, day, X, share, false), ownerYesOracle(w, day, X, share, false), 1e-9,
      `ownerYes unlisted cover clone ${X.id} at share ${share} against the WM-272 oracle`)
  }
  assert.equal(placeAt(d, day, ownerX, X), 1, `placeAt of X (clone ${X.id}) at his owner`)
  const seasonX = seasonTaste(w, X.id)
  within(loanJoinChance(w, d, day, B, X, true), joinChanceOracle(w, d, day, B, X, 0), 1e-9,
    `loanJoinChance listed clone ${X.id} against the WM-273 oracle`)
  within(loanScore(w, d, day, B, X, seasonX, 0, true).score, scoreOracle(w, d, day, B, X, seasonX, 0, 0), 1e-9,
    `loanScore listed clone ${X.id} against the WM-273 oracle`)
  within(loanJoinChance(w, d, day, B, X, false), joinChanceOracle(w, d, day, B, X, 1), 1e-9,
    `loanJoinChance unlisted clone ${X.id} against the WM-273 oracle`)
  within(loanScore(w, d, day, B, X, seasonX, 0, false).score, scoreOracle(w, d, day, B, X, seasonX, 0, 1), 1e-9,
    `loanScore unlisted clone ${X.id} against the WM-273 oracle`)

  // T is a starter of his owner: ownerYes reads the starter term unlisted and loanJoinChance his place 2 there
  assertRich(w, day, ownerT)
  assert.equal(placeAt(d, day, ownerT, T), 2, `placeAt of T (clone ${T.id}) at his owner`)
  for (const share of shareList) {
    within(ownerYes(w, day, T, share, false), ownerYesOracle(w, day, T, share, false), 1e-9,
      `ownerYes unlisted starter clone ${T.id} at share ${share} against the WM-272 oracle`)
  }
  within(loanJoinChance(w, d, day, B, T, false), joinChanceOracle(w, d, day, B, T, 2), 1e-9,
    `loanJoinChance unlisted starter clone ${T.id} against the WM-273 oracle`)

  // the talk: B opens at share 50, the owner agrees, one window day later the clone answers with the listed score
  const sTalk = copy(w)
  const wTalk = sTalk.world
  openLoan(sTalk, B, X.id, 50, { kind: 'loan', starterId: null })
  const n = openLoanFor(wTalk, X.id)
  let ran = 0
  let listedScore: number | undefined, unlistedScore: number | undefined
  sTalk.harness = {
    answerU: (x) => (x.kind === 'loan' && x.cloneId === X.id ? 0 : undefined),
    taste: (x) => {
      if (x.kind !== 'loan' || x.cloneId !== X.id) return undefined
      ran++
      const dayH = marketDay(sTalk.world, sTalk.derived, false, managersOf(sTalk.world, pack))   // with the managers, as the engine's day
      const c = sTalk.world.clones[X.id]
      const seasonH = seasonTaste(sTalk.world, X.id)
      listedScore = loanScore(sTalk.world, sTalk.derived, dayH, B, c, seasonH, 0, true).score
      unlistedScore = loanScore(sTalk.world, sTalk.derived, dayH, B, c, seasonH, 0, false).score
      return 0
    },
  }
  const W275 = WM275 as unknown as { joinStarter: number; joinCover: number; joinReserve: number }, was275 = { ...W275 }
  Object.assign(W275, { joinStarter: 2, joinCover: 2, joinReserve: 2 })   // hold the AI's other loans out of the day, as LOAN-008 does (WM-275)
  try { step(sTalk) } finally { Object.assign(W275, was275) }
  assert.equal(ran, 1, `the taste hook ran for the loan of clone ${X.id}`)
  assert.ok(listedScore !== undefined && unlistedScore !== undefined, 'the hook computed both scores')
  const held = n.hidden.score
  assert.ok(typeof held === 'number', `the negotiation of clone ${X.id} holds the clone's score`)
  within(held, listedScore!, 1e-9, `the negotiation's hidden.score against the listed loanScore of clone ${X.id}`)
  assert.ok(Math.abs(listedScore! - unlistedScore!) > 0.1,
    `listed and unlisted loanScore of clone ${X.id} differ: ${listedScore} against ${unlistedScore}`)
}

// ---------- Ending a loan early ----------

const newsOf = (events: readonly EngineEvent[]): TransferNews[] =>
  events.flatMap((e) => (e.type === 'transfer-news' ? [e.item as TransferNews] : []))
/** Sets club `k`'s budget to `budgetK`, keeping its season ledger's sum equal to the budget (validate-world's ledger check). */
function fund(w: World, k: ClubId, budgetK: number): void {
  const f = w.clubs[k].finance
  f.season.startK += budgetK - f.budgetK
  f.budgetK = budgetK
}
/** Lends an AI club's candidate to the user at `share`, rebuilds the derived data, and returns the clone and his split. */
function lendToUser(s: Session, share: Share = 50, extra: (c: Clone) => boolean = () => true): { id: CloneId; owner: ClubId; wage: number; part: number } {
  const w = s.world, user = w.userClubId!, A = ais(w)[0]!
  const c = lendCandidate(s, A, extra)
  const owner = c.clubId!, wage = c.contract!.wageK, part = Math.round((wage * share) / 100)
  lendClone(w, c, user, share)
  s.derived = buildDerived(w)
  return { id: c.id, owner, wage, part }
}
/** Lends an AI club's candidate of `role` to the user at `share`, or null when no AI club has one. */
function lendRoleToUser(s: Session, role: Role, share: Share = 50): { id: CloneId; owner: ClubId; wage: number; part: number } | null {
  const w = s.world, user = w.userClubId!, day = marketDay(w, s.derived)
  for (const A of ais(w)) {
    const starters = new Set(day.lineup(A)?.starters ?? [])
    const c = Object.values(w.clones).filter((x) => x.clubId === A && !x.loan && eligible(w, x) && x.role === role && x.contract !== null
      && !x.contract.academy && x.contract.wageK > 0 && x.contract.untilSeason > w.season && !starters.has(x.id)).sort((a, b) => b.id - a.id)[0]
    if (!c) continue
    const owner = c.clubId!, wage = c.contract!.wageK, part = Math.round((wage * share) / 100)
    lendClone(w, c, user, share)
    s.derived = buildDerived(w)
    return { id: c.id, owner, wage, part }
  }
  return null
}

/**
 * LOAN-022 (WM-270, WM-87, WM-276): in the summer window the user, borrower of a clone on loan at share 50, ends the loan:
 * he pays the owner round(wage × 50 / 100) × 38 on the fees ledger lines and both budgets move by it; the clone returns to his
 * owner at once with his matches there as he left them, no loan, a shirt, a `loan-return` item of the window's day and a move in
 * the record; the user's stored eleven no longer holds him; the card's loan block quoted the cost and no refusal and is null after;
 * the world validates and a save round trip keeps its hash.
 */
export function loan022(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  fund(w, user, 5_000_000)
  const A = ais(w)[0]!
  const old = w.clubs[user].lineup
  assert.ok(old, 'the user\'s stored lineup')
  const slots: readonly Slot[] = WM18.formations[old.formation]
  const c0 = lendCandidate(s, A, (x) => {
    const i = slots.indexOf(x.mainPosition)
    return i >= 0 && old.starters[i] !== undefined
  })
  const owner = c0.clubId!, beforeMatches = c0.clubMatches, wage = c0.contract!.wageK, part = Math.round((wage * 50) / 100), cost = part * 38
  lendClone(w, c0, user, 50)
  const i = slots.indexOf(c0.mainPosition)
  w.clubs[user].lineup = { ...old, starters: old.starters.map((id, j) => (j === i ? c0.id : id)), captains: undefined, bench: undefined }
  s.derived = buildDerived(w)
  const c = w.clones[c0.id]
  assert.equal(c.clubId, user)
  assert.equal(endLoanCostK(w, c), cost, 'the cost of ending the loan in the summer window')
  const beforeCard = runQuery(s, { type: 'clone', cloneId: c.id }) as unknown as CloneCardLike
  assert.equal(beforeCard.kind, 'clone-card')
  assertViewShape(beforeCard)
  assert.deepEqual(beforeCard.loan, { ownerId: owner, borrowerId: user, share: 50, untilSeason: 1, endCostK: cost, endRefusal: null })
  const budget = { user: w.clubs[user].finance.budgetK, owner: w.clubs[owner].finance.budgetK }
  const fees = { user: w.clubs[user].finance.season.feesOutK, owner: w.clubs[owner].finance.season.feesInK }
  const events = ok(s, { type: 'end-loan', cloneId: c.id })
  const items = newsOf(events)
  assert.equal(items.length, 1, 'one loan-return item')
  assert.deepEqual(items[0], {
    season: 1, window: 'summer', day: 2, kind: 'loan-return', cloneId: c.id, fromClubId: user, toClubId: owner,
    feeK: 0, wageK: wage, years: 0, name: null, share: 50, paidK: cost,
  })
  assert.equal(c.clubId, owner)
  assert.equal(c.loan, undefined)
  assert.equal(c.clubMatches, beforeMatches, 'his matches at his owner as they stood when he left')
  assert.equal(c.joinedSeason, 1, 'the loan stays his one move of the season')
  assert.ok(c.shirt !== null, 'a shirt at his owner')
  assert.deepEqual([w.clubs[user].finance.budgetK, w.clubs[owner].finance.budgetK], [budget.user - cost, budget.owner + cost])
  assert.deepEqual([w.clubs[user].finance.season.feesOutK, w.clubs[owner].finance.season.feesInK], [fees.user + cost, fees.owner + cost])
  const lineup = w.clubs[user].lineup!
  assert.ok(!lineup.starters.includes(c.id) && !(lineup.bench ?? []).includes(c.id) && !(lineup.captains ?? []).includes(c.id), 'the user\'s eleven no longer holds him')
  const afterCard = runQuery(s, { type: 'clone', cloneId: c.id }) as unknown as CloneCardLike
  assertViewShape(afterCard)
  assert.equal(afterCard.loan, null)
  const moves = movesOf(w, c.id) as unknown as LoanMove[]
  assert.deepEqual(moves.at(-1), { season: 1, window: 'summer', day: 2, fromClubId: user, toClubId: owner, feeK: 0, loan: 'return' })
  assert.deepEqual(validateWorld(encodeWorld(w)), [])
  const read = decodeWorld(structuredClone(encodeWorld(w)))
  assert.ok('world' in read, JSON.stringify('errors' in read ? read.errors.slice(0, 3) : []))
  assert.equal(worldHash(read.world), worldHash(w))
}

/**
 * LOAN-023 (WM-87, WM-276): on matchday 11 (ten played, 28 league matchdays left) the user ends a share-50 loan: the cost
 * is round(wage × 50 / 100) × 28, the `loan-return` item is of window `season` and day 11, and on matchday 11 the user's wages
 * ledger pays his share less than a twin where the loan continues while the owner pays that share more.
 */
export function loan023(): void {
  const s = career(SEED, { kind: 'matchday', next: 11 }), w = s.world, user = w.userClubId!
  fund(w, user, 5_000_000)
  const A = ais(w)[0]!
  const c0 = lendCandidate(s, A)
  const owner = c0.clubId!, wage = c0.contract!.wageK, part = Math.round((wage * 50) / 100), cost = part * 28
  lendClone(w, c0, user, 50)
  s.derived = buildDerived(w)
  const c = w.clones[c0.id]
  const twin = copy(w)
  assert.equal(endLoanCostK(w, c), cost, 'the cost with 28 matchdays left')
  const events = ok(s, { type: 'end-loan', cloneId: c.id })
  const item = newsOf(events)[0]
  assert.deepEqual([item.kind, item.window, item.day, item.fromClubId, item.toClubId, item.share], ['loan-return', 'season', 11, user, owner, 50])
  assert.equal(c.clubId, owner)
  assert.equal(c.loan, undefined)
  const before = { user: w.clubs[user].finance.season.wagesK, owner: w.clubs[owner].finance.season.wagesK }
  const twinBefore = { user: twin.world.clubs[user].finance.season.wagesK, owner: twin.world.clubs[owner].finance.season.wagesK }
  step(s)
  step(twin)
  const paid = { user: w.clubs[user].finance.season.wagesK - before.user, owner: w.clubs[owner].finance.season.wagesK - before.owner }
  const twinPaid = { user: twin.world.clubs[user].finance.season.wagesK - twinBefore.user, owner: twin.world.clubs[owner].finance.season.wagesK - twinBefore.owner }
  assert.equal(paid.user, twinPaid.user - part, 'the borrower no longer pays his part')
  assert.equal(paid.owner, twinPaid.owner + part, 'the owner pays the whole wage')
  assert.deepEqual(validateWorld(encodeWorld(w)), [])
}

/**
 * LOAN-024: the cost of ending a loan counts the league matchdays still to be paid: 38 in either window's day and on
 * matchday 1, 28 on matchday 11, 1 on matchday 38 and on a cup day of date 38 or 39 (matchday 38's pay comes at the cup day's
 * close), 19 on winter-window day 1 and on a cup day of date 20; 0 outside those phases and for a clone not on loan; and each
 * share gives round(wage × share / 100) × matchdays.
 */
export function loan024(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world
  const { id, wage, part } = lendToUser(s, 50)
  const costAt = (phase: World['phase'], share: Share = 50): number => {
    const x = copy(w)
    x.world.phase = phase
    x.world.clones[id].loan!.share = share
    return endLoanCostK(x.world, x.world.clones[id])
  }
  assert.equal(costAt({ kind: 'summer-window', day: 21 }), part * 38)
  assert.equal(costAt({ kind: 'winter-window', day: 1 }), part * 19)
  assert.equal(costAt({ kind: 'matchday', next: 1 }), part * 38)
  assert.equal(costAt({ kind: 'matchday', next: 11 }), part * 28)
  assert.equal(costAt({ kind: 'matchday', next: 38 }), part)
  assert.equal(costAt({ kind: 'cup-day', date: 20 }), part * 19)
  assert.equal(costAt({ kind: 'cup-day', date: 38 }), part)
  assert.equal(costAt({ kind: 'cup-day', date: 39 }), part)
  assert.equal(costAt({ kind: 'season-end', stage: { name: 'summary' } }), 0)
  for (const share of shareList) assert.equal(costAt({ kind: 'summer-window', day: 1 }, share), Math.round((wage * share) / 100) * 38)
  const other = lowest(w, (x) => x.id !== id && x.clubId !== null && !x.loan)
  assert.equal(endLoanCostK(w, other), 0)
  assert.equal(endLoanCostK(w, w.clones[lowest(w, (x) => x.clubId === null).id]), 0)
}

/**
 * LOAN-025 (WM-41): `end-loan` refuses, in order and without moving the session: wrong-phase in the draft and at the
 * season's summary, invalid-command, unknown-clone, not-on-loan-here for an own clone, a free agent, a loanee at another club
 * and one of the user's clones lent out; release-not-allowed when the borrower would fall below 22 eligible clones or below a
 * role minimum; insufficient-budget when the payment is above the budget. A card of the borrower's loanee carries the cost and
 * the refusal, and another club's loanee or one of the user's clones lent out carries null for both.
 */
export function loan025(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  fund(w, user, 5_000_000)
  const { id, owner, part } = lendToUser(s, 50)
  const cost = part * 38
  const draft = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in draft))
  refused(draft, { type: 'end-loan', cloneId: id }, 'wrong-phase')
  const summary = copy(w)
  summary.world.phase = { kind: 'season-end', stage: { name: 'summary' } }
  refused(summary, { type: 'end-loan', cloneId: id }, 'wrong-phase')
  for (const cloneId of [1.5, 'x', null, undefined, Number.NaN, {}]) refused(s, { type: 'end-loan', cloneId }, 'invalid-command')
  refused(s, { type: 'end-loan', cloneId: 9_999_999 }, 'unknown-clone')
  refused(s, { type: 'end-loan', cloneId: lowest(w, (x) => x.clubId === user && !x.loan && eligible(w, x)).id }, 'not-on-loan-here')
  refused(s, { type: 'end-loan', cloneId: lowest(w, (x) => x.clubId === null).id }, 'not-on-loan-here')
  const B = ais(w).find((k) => k !== owner)!
  const other = copy(w)
  const otherLoan = lendCandidate(other, ais(w).find((k) => k !== owner && k !== B)!)
  const otherOwner = otherLoan.clubId!
  lendClone(other.world, otherLoan, B, 25)
  refused(other, { type: 'end-loan', cloneId: otherLoan.id }, 'not-on-loan-here')
  const otherCard = runQuery(other, { type: 'clone', cloneId: otherLoan.id }) as unknown as CloneCardLike
  assertViewShape(otherCard)
  assert.deepEqual(otherCard.loan, { ownerId: otherOwner, borrowerId: B, share: 25, untilSeason: 1, endCostK: null, endRefusal: null })
  const lent = copy(w)
  const ownLent = lendCandidate(lent, user)
  lendClone(lent.world, lent.world.clones[ownLent.id], B, 25)
  refused(lent, { type: 'end-loan', cloneId: ownLent.id }, 'not-on-loan-here')
  const lentCard = runQuery(lent, { type: 'clone', cloneId: ownLent.id }) as unknown as CloneCardLike
  assertViewShape(lentCard)
  assert.deepEqual(lentCard.loan, { ownerId: user, borrowerId: B, share: 25, untilSeason: 1, endCostK: null, endRefusal: null })

  // squad minimum: release own clones until the borrower's 22 eligible clones include the loanee
  const sq = copy(w)
  for (;;) {
    const count = Object.values(sq.world.clones).filter((x) => x.clubId === user && eligible(sq.world, x)).length
    if (count <= 22) break
    const out = lowest(sq.world, (x) => x.clubId === user && x.id !== id && eligible(sq.world, x) && !x.loan && !inTalks(sq.world, x.id)
      && x.contract !== null && !x.contract.academy && releaseKeepsSquad(sq.world, x))
    ok(sq, { type: 'release-clone', cloneId: out.id })
  }
  assert.equal(Object.values(sq.world.clones).filter((x) => x.clubId === user && eligible(sq.world, x)).length, 22)
  refused(sq, { type: 'end-loan', cloneId: id }, 'release-not-allowed')
  const sqCard = runQuery(sq, { type: 'clone', cloneId: id }) as unknown as CloneCardLike
  assertViewShape(sqCard)
  assert.deepEqual(sqCard.loan, { ownerId: owner, borrowerId: user, share: 50, untilSeason: 1, endCostK: cost, endRefusal: 'release-not-allowed' })

  // role minimum: a fresh career, a loanee of the role with the fewest surplus own clones, own clones of his role released to its minimum
  const rbase = career(SEED, { kind: 'summer-window', day: 2 })
  fund(rbase.world, user, 5_000_000)
  const ownRole = (role: Role) => Object.values(rbase.world.clones).filter((x) => x.clubId === user && eligible(rbase.world, x) && x.role === role).length
  const roles = (['P', 'D', 'M', 'F'] as Role[]).sort((a, b) => (ownRole(a) - WM41.roleMin[a]) - (ownRole(b) - WM41.roleMin[b]) || a.localeCompare(b))
  let rm: Session | null = null, rmLoan: { id: CloneId; part: number } | null = null
  for (const role of roles) {
    const trial = copy(rbase.world)
    const l = lendRoleToUser(trial, role, 50)
    if (!l) continue
    rm = trial
    rmLoan = { id: l.id, part: l.part }
    break
  }
  assert.ok(rm && rmLoan, 'a role with an AI loanee')
  const role = rm.world.clones[rmLoan.id].role
  for (;;) {
    const count = Object.values(rm.world.clones).filter((x) => x.clubId === user && eligible(rm.world, x) && x.role === role).length
    if (count <= WM41.roleMin[role]) break
    const out = lowest(rm.world, (x) => x.clubId === user && x.id !== rmLoan.id && eligible(rm.world, x) && x.role === role && !x.loan
      && !inTalks(rm.world, x.id) && x.contract !== null && !x.contract.academy && releaseKeepsSquad(rm.world, x))
    ok(rm, { type: 'release-clone', cloneId: out.id })
  }
  assert.equal(Object.values(rm.world.clones).filter((x) => x.clubId === user && eligible(rm.world, x) && x.role === role).length, WM41.roleMin[role])
  assert.ok(Object.values(rm.world.clones).filter((x) => x.clubId === user && eligible(rm.world, x)).length > 22, 'the squad minimum is not what breaks')
  refused(rm, { type: 'end-loan', cloneId: rmLoan.id }, 'release-not-allowed')

  // budget: one k short refuses, the card reads the reason, and exactly the cost leaves the budget at zero
  const bud = copy(w)
  fund(bud.world, user, cost - 1)
  refused(bud, { type: 'end-loan', cloneId: id }, 'insufficient-budget')
  const budCard = runQuery(bud, { type: 'clone', cloneId: id }) as unknown as CloneCardLike
  assertViewShape(budCard)
  assert.deepEqual(budCard.loan, { ownerId: owner, borrowerId: user, share: 50, untilSeason: 1, endCostK: cost, endRefusal: 'insufficient-budget' })
  fund(bud.world, user, cost)
  ok(bud, { type: 'end-loan', cloneId: id })
  assert.equal(bud.world.clubs[user].finance.budgetK, 0)
}

/**
 * LOAN-026 (WM-87): at share 0 ending a loan costs nothing and is allowed with the borrower's budget below zero: no money
 * or ledger line moves and the clone still returns with a share-0 `loan-return`; at share 50 a budget exactly equal to the cost
 * is allowed and leaves zero.
 */
export function loan026(): void {
  const base = career(SEED, { kind: 'summer-window', day: 2 }), w0 = base.world, user = w0.userClubId!
  fund(w0, user, 5_000_000)
  const zero = copy(w0)
  const z = lendToUser(zero, 0)
  assert.equal(endLoanCostK(zero.world, zero.world.clones[z.id]), 0)
  fund(zero.world, user, -1)
  const budgets = { user: -1, owner: zero.world.clubs[z.owner].finance.budgetK }
  const fees = { user: zero.world.clubs[user].finance.season.feesOutK, owner: zero.world.clubs[z.owner].finance.season.feesInK }
  const events = ok(zero, { type: 'end-loan', cloneId: z.id })
  assert.deepEqual([zero.world.clubs[user].finance.budgetK, zero.world.clubs[z.owner].finance.budgetK], [budgets.user, budgets.owner])
  assert.deepEqual([zero.world.clubs[user].finance.season.feesOutK, zero.world.clubs[z.owner].finance.season.feesInK], [fees.user, fees.owner])
  assert.equal(zero.world.clones[z.id].clubId, z.owner)
  assert.equal(zero.world.clones[z.id].loan, undefined)
  assert.equal(newsOf(events)[0].share, 0)
  assert.equal(Object.hasOwn(newsOf(events)[0], 'paidK'), false, 'no paidK when nothing was paid')
  assert.deepEqual(validateWorld(encodeWorld(zero.world)), [])

  const exact = copy(w0)
  const e = lendToUser(exact, 50)
  const cost = e.part * 38
  fund(exact.world, user, cost)
  const ownerBudget = exact.world.clubs[e.owner].finance.budgetK
  ok(exact, { type: 'end-loan', cloneId: e.id })
  assert.deepEqual([exact.world.clubs[user].finance.budgetK, exact.world.clubs[e.owner].finance.budgetK], [0, ownerBudget + cost])
  assert.deepEqual(validateWorld(encodeWorld(exact.world)), [])
}

/**
 * LOAN-027 (WM-92, WM-245): the user's purchase talks for his loanee go on after he ends the loan: the fee is
 * agreed, the loan ends, the terms stage still waits for the user, and accepting makes a pending transfer for next season's
 * summer window with the clone back at his owner; no loan of his remains to return, and the pending purchase moves him to the user
 * when that window opens.
 */
export function loan027(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  fund(w, user, 5_000_000)
  const c0 = lowest(w, (x) => x.clubId !== null && x.clubId !== user && eligible(w, x) && x.contract !== null && !x.contract.academy
    && x.joinedSeason !== w.season && !inTalks(w, x.id) && releaseKeepsSquad(w, x) && ambitionZ(x) <= 0.5)
  const owner = c0.clubId!, feeK = c0.marketValueK
  lendClone(w, c0, user, 50)
  s.derived = buildDerived(w)
  const c = w.clones[c0.id]
  ok(s, { type: 'open-negotiation', cloneId: c.id, feeK })
  const n = w.market!.negotiations.at(-1)!
  assert.deepEqual([n.kind, n.buyerId, n.sellerId, n.stage, n.turn], ['purchase', user, owner, 'fee', 'seller'])
  n.hidden.reservationK = feeK
  s.harness = { answerU: (m) => (m.id === n.id ? 0 : undefined) }
  settle(s, new Set([n.id]))
  ok(s, { type: 'advance-window-day' })
  assert.deepEqual([n.stage, n.turn, n.fee!.agreedK], ['terms', 'buyer', feeK])
  const cost = endLoanCostK(w, c)
  ok(s, { type: 'end-loan', cloneId: c.id })
  assert.equal(c.clubId, owner)
  assert.equal(c.loan, undefined)
  assert.equal(n.status, 'open')
  assert.deepEqual([n.stage, n.turn, n.buyerId, n.sellerId], ['terms', 'buyer', user, owner])
  assert.ok(inTalks(w, c.id), 'the purchase talks are still open')
  n.hidden.score = 0
  const wageK = n.terms!.askWageK, years = n.terms!.offerYears ?? n.terms!.demandYears
  ok(s, { type: 'accept', negotiationId: n.id })
  assert.equal(n.status, 'completed')
  const p = pendingOf(w, c.id)!
  assert.deepEqual([p.buyerId, p.sellerId, p.feeK, p.wageK, p.years, p.window, p.season, p.nextSeason], [user, owner, feeK, wageK, years, 'summer', 2, true])
  assert.equal(c.clubId, owner)
  assert.equal(cost, Math.round((c.contract!.wageK * 50) / 100) * 38)
  const nxt = copy(w)
  nxt.world.season = 2
  nxt.world.phase = { kind: 'summer-window', day: 1 }
  nxt.derived = buildDerived(nxt.world)
  assert.ok(!returnLoans(nxt.world).some((m) => m.cloneId === c.id), 'no loan of his remains to return')
  const events = openWindowTransfers(nxt)
  assert.ok(events.some((e) => e.type === 'transfer-news' && e.item.kind === 'purchase' && e.item.cloneId === c.id), 'the pending purchase completes')
  assert.equal(nxt.world.clones[c.id].clubId, user)
  assert.equal(pendingOf(nxt.world, c.id), undefined)
}


// ---------- An AI borrower ends a loan it does not use ----------

/** Lends a clone of another club to `k` at `share` when `want` holds of the trial world after the loan; rebuilds the derived. */
function lendMatching(
  s: Session, k: ClubId, share: Share, want: (day: MarketDay, c: Clone, trial: Session) => boolean, extra: (c: Clone) => boolean = () => true,
): { id: CloneId; owner: ClubId; wage: number; part: number } {
  const w = s.world
  const cands = Object.values(w.clones)
    .filter((x) => x.clubId !== null && x.clubId !== k && !x.loan && eligible(w, x) && x.contract !== null && !x.contract.academy
      && x.contract.wageK > 0 && !inTalks(w, x.id) && !pendingOf(w, x.id) && extra(x))
    .sort((a, b) => a.id - b.id)
  for (const c0 of cands) {
    const trial = copy(w)
    const c = trial.world.clones[c0.id]
    lendClone(trial.world, c, k, share)
    trial.derived = buildDerived(trial.world)
    const day = marketDay(trial.world, trial.derived)
    if (!want(day, c, trial)) continue
    const owner = c0.clubId!, wage = c0.contract!.wageK, part = Math.round((wage * share) / 100)
    lendClone(w, w.clones[c0.id], k, share)
    s.derived = buildDerived(w)
    return { id: c0.id, owner, wage, part }
  }
  assert.fail(`club ${k}: a clone to lend`)
}
/** Lends an AI club's unused clone to `k` at `share`; `keeps` also asks that ending the loan keeps `k`'s minimums. */
function lendUnused(s: Session, k: ClubId, share: Share = 50, extra: (c: Clone) => boolean = () => true, keeps = true): { id: CloneId; owner: ClubId; wage: number; part: number } {
  return lendMatching(s, k, share, (day, c, trial) => {
    const lu = day.lineup(k)
    return !!lu && !lu.starters.includes(c.id) && !(day.covers(k)?.has(c.id) ?? false) && (!keeps || endLoanKeepsSquad(trial.world, c))
  }, extra)
}

/**
 * LOAN-028 (WM-270, WM-87, WM-276): on the winter window's first day an AI borrower ends the loan of a clone it neither
 * starts nor covers: the borrower pays the owner its share for the 19 league matchdays left on the fees ledger lines, the clone
 * returns at once with his matches at his owner, a shirt and no loan, and the `loan-return` item of winter day 1 is published;
 * aiEndsLoan is true before the day and false for a clone not on loan.
 */
export function loan028(): void {
  const s = career(SEED, { kind: 'winter-window', day: 1 }), w = s.world, user = w.userClubId!
  const k = ais(w)[0]!
  fund(w, k, RICH)
  const loan = lendUnused(s, k, 50, (x) => x.clubId !== user)
  const c = w.clones[loan.id], owner = loan.owner, cost = loan.part * 19
  assert.ok(c.loan, 'the clone is on loan')
  const beforeMatches = c.loan!.ownerMatches
  const day = marketDay(w, s.derived)
  assert.equal(aiEndsLoan(w, k, c, day), true, 'an unused loanee of an AI borrower is ended')
  assert.equal(aiEndsLoan(w, k, w.clones[lowest(w, (x) => x.clubId !== null && !x.loan).id], day), false, 'not on loan')
  const budget = { k: w.clubs[k].finance.budgetK, owner: w.clubs[owner].finance.budgetK }
  const fees = {
    kOut: w.clubs[k].finance.season.feesOutK, kIn: w.clubs[k].finance.season.feesInK,
    ownerOut: w.clubs[owner].finance.season.feesOutK, ownerIn: w.clubs[owner].finance.season.feesInK,
  }
  const events = step(s)
  assert.deepEqual(w.phase, { kind: 'winter-window', day: 2 })
  const returns = newsOf(events).filter((n) => n.kind === 'loan-return' && n.cloneId === c.id)
  assert.equal(returns.length, 1, 'one loan-return item for the clone')
  assert.deepEqual(returns[0], {
    season: 1, window: 'winter', day: 1, kind: 'loan-return', cloneId: c.id, fromClubId: k, toClubId: owner,
    feeK: 0, wageK: loan.wage, years: 0, name: null, share: 50, paidK: cost,
  })
  assert.equal(c.clubId, owner)
  assert.equal(c.loan, undefined)
  assert.equal(c.clubMatches, beforeMatches, 'his matches at his owner as they stood when he left')
  assert.equal(c.joinedSeason, 1, 'the loan stays his one move of the season')
  assert.ok(c.shirt !== null, 'a shirt at his owner')
  // every fee movement of the day is a purchase item or a loan-return item's payment
  const items = newsOf(events)
  const returnCost = (n: LoanNews) => Math.round((n.wageK * (n.share ?? 0)) / 100) * 19
  const flows = (club: ClubId) => ({
    out: items.reduce((t, n) => t + (n.kind === 'purchase' && n.toClubId === club ? n.feeK : 0) + (n.kind === 'loan-return' && n.fromClubId === club ? returnCost(n) : 0), 0),
    in: items.reduce((t, n) => t + (n.kind === 'purchase' && n.fromClubId === club ? n.feeK : 0) + (n.kind === 'loan-return' && n.toClubId === club ? returnCost(n) : 0), 0),
  })
  const kf = flows(k), of = flows(owner)
  assert.ok(kf.out >= cost, 'the borrower paid the loan cost among its fees')
  assert.equal(w.clubs[k].finance.budgetK, budget.k - kf.out + kf.in)
  assert.equal(w.clubs[owner].finance.budgetK, budget.owner - of.out + of.in)
  assert.equal(w.clubs[k].finance.season.feesOutK, fees.kOut + kf.out)
  assert.equal(w.clubs[k].finance.season.feesInK, fees.kIn + kf.in)
  assert.equal(w.clubs[owner].finance.season.feesOutK, fees.ownerOut + of.out)
  assert.equal(w.clubs[owner].finance.season.feesInK, fees.ownerIn + of.in)
  assert.deepEqual(validateWorld(encodeWorld(w)), [])
}

/**
 * LOAN-029 (WM-270): on the winter window's first day a loanee who starts in his AI borrower's lineup and one who is a
 * slot's bench cover stay on loan; aiEndsLoan is false for each, and no loan-return item is published for them.
 */
export function loan029(): void {
  for (const kind of ['starter', 'cover'] as const) {
    const s = career(SEED, { kind: 'winter-window', day: 1 }), w = s.world, user = w.userClubId!
    const k = ais(w)[0]!
    fund(w, k, RICH)
    const loan = lendMatching(s, k, 50, (day, c, trial) => {
      const lu = day.lineup(k)
      if (!lu) return false
      const starter = lu.starters.includes(c.id)
      const cover = day.covers(k)?.has(c.id) ?? false
      return (kind === 'starter' ? starter : !starter && cover) && endLoanKeepsSquad(trial.world, c)
    }, (x) => x.clubId !== user)
    const c = w.clones[loan.id]
    assert.equal(aiEndsLoan(w, k, c, marketDay(w, s.derived)), false, `${kind} stays`)
    const events = step(s)
    assert.equal(c.clubId, k, `${kind} stays at the borrower`)
    assert.ok(c.loan, `${kind} is still on loan`)
    assert.equal(newsOf(events).some((n) => n.kind === 'loan-return' && n.cloneId === c.id), false, `${kind}: no return item`)
  }
}

/**
 * LOAN-030 (WM-270, WM-41): on the winter window's first day an AI borrower keeps a loanee whose return would leave it 21
 * eligible clones, one whose payment is above its budget, and one it has an open or an agreed purchase of; with two unused
 * loanees at 23 eligible clones the lower id returns and the other stays at 22.
 */
export function loan030(): void {
  // 21 clones: trim an AI club to 21 eligible own clones, keeping role minimums, then lend an unused one
  const trim = career(SEED, { kind: 'winter-window', day: 1 }), tw = trim.world, tuser = tw.userClubId!
  const tk = ais(tw)[0]!, donor = ais(tw).find((j) => j !== tk)!
  fund(tw, tk, RICH)
  for (;;) {
    const own = Object.values(tw.clones).filter((x) => x.clubId === tk && eligible(tw, x))
    if (own.length <= 21) break
    const roleCount = (r: Role) => own.filter((x) => x.role === r).length
    const out = own.filter((x) => !x.loan && !inTalks(tw, x.id) && !pendingOf(tw, x.id) && roleCount(x.role) > WM41.roleMin[x.role])
      .sort((a, b) => a.id - b.id)[0]
    assert.ok(out, 'an eligible clone of a surplus role to move out')
    setClub(tw, out, donor)
  }
  assert.equal(Object.values(tw.clones).filter((x) => x.clubId === tk && eligible(tw, x)).length, 21)
  trim.derived = buildDerived(tw)
  const minLoan = lendUnused(trim, tk, 50, (x) => x.clubId !== tuser, false)
  const mc = tw.clones[minLoan.id]
  assert.equal(endLoanKeepsSquad(tw, mc), false, 'his return leaves 21 clones')
  assert.equal(aiEndsLoan(tw, tk, mc, marketDay(tw, trim.derived)), false)
  const minEvents = step(trim)
  assert.equal(mc.clubId, tk, 'the loanee stays at 21')
  assert.ok(mc.loan)
  assert.equal(newsOf(minEvents).some((n) => n.kind === 'loan-return' && n.cloneId === mc.id), false)

  // budget one k under the payment
  const bud = career(SEED, { kind: 'winter-window', day: 1 }), bw = bud.world, buser = bw.userClubId!
  const bk = ais(bw)[0]!
  fund(bw, bk, RICH)
  const bl = lendUnused(bud, bk, 50, (x) => x.clubId !== buser)
  const bc = bw.clones[bl.id], bcost = bl.part * 19
  assert.ok(bcost > 0, 'the payment is above zero')
  fund(bw, bk, bcost - 1)
  assert.equal(aiEndsLoan(bw, bk, bc, marketDay(bw, bud.derived)), false)
  const budEvents = step(bud)
  assert.equal(bc.clubId, bk, 'the borrower cannot pay: the loanee stays')
  assert.ok(bc.loan)
  assert.equal(newsOf(budEvents).some((n) => n.kind === 'loan-return' && n.cloneId === bc.id), false)

  // an open purchase by the borrower
  const open = career(SEED, { kind: 'winter-window', day: 1 }), ow = open.world, ouser = ow.userClubId!
  const ok = ais(ow)[0]!
  fund(ow, ok, RICH)
  const ol = lendUnused(open, ok, 50, (x) => x.clubId !== ouser)
  const oc = ow.clones[ol.id]
  openNegotiation(open, ok, oc.id, { feeK: 1 }, null)
  assert.equal(aiEndsLoan(ow, ok, oc, marketDay(ow, open.derived)), false, 'an open purchase keeps him')
  const openEvents = step(open)
  assert.equal(oc.clubId, ok, 'the borrower is buying: the loanee stays')
  assert.ok(oc.loan)
  assert.equal(newsOf(openEvents).some((n) => n.kind === 'loan-return' && n.cloneId === oc.id), false)

  // an agreed purchase (pending transfer)
  const agreed = career(SEED, { kind: 'winter-window', day: 1 }), aw = agreed.world, auser = aw.userClubId!
  const ak = ais(aw)[0]!
  fund(aw, ak, RICH)
  const al = lendUnused(agreed, ak, 50, (x) => x.clubId !== auser)
  const ac = aw.clones[al.id]
  ;(aw.pendingTransfers ??= []).push({
    cloneId: ac.id, buyerId: ak, sellerId: al.owner, feeK: 1, wageK: al.wage, years: 1, agreedSeason: aw.season,
    agreedMatchday: WM91.winterAfterMatchday, window: 'summer', season: aw.season + 1, bidders: 1, nextSeason: true,
  })
  assert.equal(aiEndsLoan(aw, ak, ac, marketDay(aw, agreed.derived)), false, 'an agreed purchase keeps him')
  const agreedEvents = step(agreed)
  assert.equal(ac.clubId, ak, 'the borrower agreed to buy: the loanee stays')
  assert.ok(ac.loan)
  assert.equal(newsOf(agreedEvents).some((n) => n.kind === 'loan-return' && n.cloneId === ac.id), false)

  // two unused loanees at 23 eligible clones: the lower id returns, the other stays at 22
  const two = career(SEED, { kind: 'winter-window', day: 1 }), twoW = two.world, twoUser = twoW.userClubId!
  const twoK = ais(twoW)[0]!, twoDonor = ais(twoW).find((j) => j !== twoK)!
  fund(twoW, twoK, RICH)
  for (;;) {
    const own = Object.values(twoW.clones).filter((x) => x.clubId === twoK && eligible(twoW, x))
    if (own.length <= 21) break
    const roleCount = (r: Role) => own.filter((x) => x.role === r).length
    const out = own.filter((x) => !x.loan && !inTalks(twoW, x.id) && !pendingOf(twoW, x.id) && roleCount(x.role) > WM41.roleMin[x.role])
      .sort((a, b) => a.id - b.id)[0]
    assert.ok(out, 'an eligible clone of a surplus role to move out')
    setClub(twoW, out, twoDonor)
  }
  two.derived = buildDerived(twoW)
  const l1 = lendUnused(two, twoK, 50, (x) => x.clubId !== twoUser, false)
  const l2 = lendMatching(two, twoK, 50, (day, c) => {
    const lu = day.lineup(twoK), covers = day.covers(twoK)
    if (!lu || !covers) return false
    return !lu.starters.includes(c.id) && !covers.has(c.id) && !lu.starters.includes(l1.id) && !covers.has(l1.id)
  }, (x) => x.clubId !== twoUser && x.id !== l1.id)
  const first = twoW.clones[Math.min(l1.id, l2.id) as CloneId], second = twoW.clones[Math.max(l1.id, l2.id) as CloneId]
  assert.equal(endLoanKeepsSquad(twoW, first), true, 'the first return leaves 22')
  assert.equal(endLoanKeepsSquad(twoW, second), true, 'both are returnable before the first goes')
  const twoEvents = step(two)
  assert.equal(first.clubId, l1.id === first.id ? l1.owner : l2.owner, 'the lower id returned')
  assert.equal(first.loan, undefined)
  assert.equal(second.clubId, twoK, 'the higher id stays at 22')
  assert.ok(second.loan)
  assert.equal(newsOf(twoEvents).filter((n) => n.kind === 'loan-return' && (n.cloneId === first.id || n.cloneId === second.id)).length, 1)
}

/**
 * LOAN-031 (WM-270, WM-276): an unused loanee at an AI club stays on the summer window's first day and on winter day 2; on
 * winter day 1, when the user's club owns the clone, the `loan-return` event reaches the user; and a loanee at the user's club
 * under the autopilot stays, since only an `isAi` club ends a loan.
 */
export function loan031(): void {
  const phases: World['phase'][] = [{ kind: 'summer-window', day: 1 }, { kind: 'winter-window', day: 2 }]
  for (const at of phases) {
    const s = career(SEED, at), w = s.world, user = w.userClubId!
    const k = ais(w)[0]!
    fund(w, k, RICH)
    const loan = lendUnused(s, k, 50, (x) => x.clubId !== user)
    const c = w.clones[loan.id]
    const events = step(s)
    assert.equal(c.clubId, k, `${JSON.stringify(at)}: the loanee stays`)
    assert.ok(c.loan, `${JSON.stringify(at)}: still on loan`)
    assert.equal(newsOf(events).some((n) => n.kind === 'loan-return' && n.cloneId === c.id), false, `${JSON.stringify(at)}: no return item`)
  }

  // the user as owner gets the event on winter day 1
  const s = career(SEED, { kind: 'winter-window', day: 1 }), w = s.world, user = w.userClubId!
  const k = ais(w)[0]!
  fund(w, k, RICH)
  const loan = lendUnused(s, k, 50, (x) => x.clubId === user)
  const c = w.clones[loan.id]
  assert.equal(loan.owner, user)
  const events = step(s)
  const item = newsOf(events).find((n) => n.kind === 'loan-return' && n.cloneId === c.id)
  assert.ok(item, 'the loan-return event reaches the user')
  assert.deepEqual([item.kind, item.window, item.day, item.fromClubId, item.toClubId, item.share], ['loan-return', 'winter', 1, k, user, 50])
  assert.equal(c.clubId, user)
  assert.equal(c.loan, undefined)
  assert.ok((w.news ?? []).some((n) => n.kind === 'loan-return' && n.cloneId === c.id), 'the news item is in the feed')

  // the user's club under the autopilot is not an isAi club, so its loanee stays
  const a = career(SEED, { kind: 'winter-window', day: 1 }), aw = a.world, auser = aw.userClubId!
  const ak = ais(aw)[0]!
  const al = lendMatching(a, auser, 50, (day, x, trial) => {
    const lu = day.lineup(auser)
    return !!lu && !lu.starters.includes(x.id) && !(day.covers(auser)?.has(x.id) ?? false) && endLoanKeepsSquad(trial.world, x)
  }, (x) => x.clubId === ak)
  const ac = aw.clones[al.id]
  a.autopilot = true
  const autoEvents = step(a)
  assert.equal(ac.clubId, auser, 'the autopilot\'s user club keeps the loan')
  assert.ok(ac.loan)
  assert.equal(newsOf(autoEvents).some((n) => n.kind === 'loan-return' && n.cloneId === ac.id), false)
}

/**
 * LOAN-032 (WM-259, WM-276): under the autopilot the manager's report lists loan talks. A loan request of an AI club for
 * the user's loan-listed clone is a `loan-out` line: `done` with the share agreed and the clone at the borrower when the owner's
 * draw is low and the clone's taste high; `refused` with the offered share when the draw ends the talks rejected or the user's
 * squad is at its minimum; `fell-through` with the share agreed when the owner agrees and the clone's taste is very low. Without
 * the autopilot mark no line is written. The newspaper query carries the line's share and every world validates.
 */
export function loan032(): void {
  const offer: Share = 25
  const setup = (opts: { atMinimum?: boolean; answerU?: (p: number) => number; taste?: number } = {}) => {
    const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
    for (const k of [user, ...ais(w)]) fund(w, k, RICH)
    const B = ais(w)[0]!
    const day0 = marketDay(w, s.derived)
    const c = lowest(w, (x) => x.clubId === user && eligible(w, x) && x.contract !== null && !x.contract.academy
      && x.joinedSeason !== w.season && !inTalks(w, x.id) && !(day0.lineup(user)?.starters ?? []).includes(x.id))
    ok(s, { type: 'set-loan-listed', cloneId: c.id, listed: true })
    if (opts.atMinimum) {
      const other = ais(w).find((k) => k !== B)!
      const starters = new Set(day0.lineup(user)?.starters ?? [])
      const extra = Object.values(w.clones)
        .filter((x) => x.clubId === user && x.id !== c.id && eligible(w, x) && !starters.has(x.id))
        .sort((a, b) => b.id - a.id)
      const count = () => Object.values(w.clones).filter((x) => x.clubId === user && eligible(w, x)).length
      for (const x of extra) {
        if (count() <= WM41.min) break
        setClub(w, x, other)
      }
      assert.equal(count(), WM41.min, 'the user\'s eligible squad is at the minimum')
      assert.equal(releaseKeepsSquad(w, c), false, 'lending c breaks the squad minimum')
      s.derived = buildDerived(w)
    }
    const day = marketDay(w, s.derived, false, managersOf(w, pack))
    const p = ownerYes(w, day, c, offer, true)
    openLoan(s, B, c.id, offer, { kind: 'loan', starterId: null })
    const n = openLoanFor(w, c.id)
    s.harness = {
      answerU: (x) => (x.kind === 'loan' && x.cloneId === c.id ? (opts.answerU ? opts.answerU(p) : 0) : undefined),
      taste: (x) => (x.kind === 'loan' && x.cloneId === c.id ? (opts.taste ?? 100) : undefined),
    }
    return { s, w, user, B, c, n, p }
  }
  const loanOutLines = (w: World) => (w.managerReport?.lines ?? []).filter((l) => l.kind === 'loan-out')
  const line = (cloneId: CloneId, B: ClubId, outcome: 'done' | 'refused' | 'fell-through') => ({
    kind: 'loan-out', cloneId, clubId: B, outcome, offerK: null, askK: null, feeK: null, wageK: null, years: null, share: offer,
  })
  const autopilot = (ctx: ReturnType<typeof setup>) => {
    ctx.s.autopilot = true
    openReport(ctx.w)
    ok(ctx.s, { type: 'advance-window-day', autopilot: 'on' })
    assert.deepEqual(validateWorld(encodeWorld(ctx.w)), [])
  }

  // done: the owner's draw low and the clone's taste high
  const done = setup({ answerU: () => 0, taste: 100 })
  assert.equal(releaseKeepsSquad(done.w, done.c), true, 'lending c keeps the squad')
  autopilot(done)
  assert.deepEqual(loanOutLines(done.w), [line(done.c.id, done.B, 'done')])
  assert.equal(done.w.clones[done.c.id].clubId, done.B, 'the clone is at the borrower')
  const view = runQuery(done.s, { type: 'newspaper' }) as NewspaperView
  assert.ok(view.report, 'the newspaper carries the report')
  const viewLine = view.report!.lines.find((l) => l.kind === 'loan-out' && l.cloneId === done.c.id)
  assert.ok(viewLine, 'the newspaper report carries the loan-out line')
  assert.equal(viewLine!.share, offer, 'the view line carries the share')

  // rejected by the owner's draw: refused with the borrower's offered share
  const rejected = setup({ answerU: (p) => p + (1 - p) * 0.1, taste: 100 })
  assert.equal(releaseKeepsSquad(rejected.w, rejected.c), true, 'lending c keeps the squad')
  autopilot(rejected)
  assert.deepEqual(loanOutLines(rejected.w), [line(rejected.c.id, rejected.B, 'refused')])
  assert.equal(rejected.w.clones[rejected.c.id].clubId, rejected.user, 'the clone stays at the owner')

  // the user's squad at the minimum: refused
  const minimum = setup({ atMinimum: true })
  autopilot(minimum)
  assert.deepEqual(loanOutLines(minimum.w), [line(minimum.c.id, minimum.B, 'refused')])
  assert.equal(minimum.w.clones[minimum.c.id].clubId, minimum.user, 'the clone stays at the owner')

  // the owner agrees but the clone's taste is very low: fell-through with the share agreed
  const fell = setup({ answerU: () => 0, taste: -100 })
  autopilot(fell)
  assert.deepEqual(loanOutLines(fell.w), [line(fell.c.id, fell.B, 'fell-through')])
  assert.equal(fell.w.clones[fell.c.id].clubId, fell.user, 'the clone stays at the owner')

  // the same first case with no autopilot mark: no report line
  const plain = setup({ answerU: () => 0, taste: 100 })
  openReport(plain.w)
  ok(plain.s, { type: 'accept', negotiationId: plain.n.id })
  assert.deepEqual([plain.n.status, plain.n.turn, plain.n.loan?.agreed], ['open', 'clone', 25])
  assert.equal(plain.w.clones[plain.c.id].clubId, plain.user, 'the clone stays at the owner until he answers')
  const W275 = WM275 as unknown as { joinStarter: number; joinCover: number; joinReserve: number }, was275 = { ...W275 }
  Object.assign(W275, { joinStarter: 2, joinCover: 2, joinReserve: 2 })   // the AI's other loans held out of the day
  try { step(plain.s) } finally { Object.assign(W275, was275) }
  assert.equal(plain.w.clones[plain.c.id].clubId, plain.B, 'the clone is at the borrower')
  assert.equal(loanOutLines(plain.w).length, 0, 'no loan-out line without the autopilot mark')
  assert.deepEqual(validateWorld(encodeWorld(plain.w)), [])
}

// ---------- How a loan-listed clone stands (WM-274, WM-275) ----------

/** club `k`'s clones of role `r` counted as WM-275 need (3) counts them, read by hand. */
function roleCountByHand(world: World, day: MarketDay, k: ClubId, r: Role, scan: Scan): number {
  const mine = scan.open.get(k) ?? [], squad = day.squad(k)
  let n = 0
  for (const x of squad) if (x.role === r) n++
  for (const x of loansOut(world, k)) if (x.role === r) n++
  for (const p of pendingArrivals(world, k)) if (world.clones[p.cloneId]?.role === r) n++
  for (const t of mine) if (t.kind !== 'pre-contract' && world.clones[t.cloneId]?.role === r) n++
  for (const p of pendingDepartures(world, k)) if (world.clones[p.cloneId]?.role === r) n--
  return n
}

/** the WM-275 need club `k` has for clone `c` as its only candidate, by hand: starter, cover, depth or none. */
function loanNeedByHand(world: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, scan: Scan): 'starter' | 'cover' | 'depth' | null {
  const mine = scan.open.get(k) ?? [], squad = day.squad(k)
  if (loaneesByHand(day, k, scan) >= 4) return null
  if (squad.length + mine.length + pendingArrivals(world, k).filter((p) => world.clones[p.cloneId]?.clubId !== k).length + loansOut(world, k).length >= WM41.max) return null
  const lineup = day.lineup(k)
  if (!lineup) return null
  const { slots, weak } = weakestStarters(d, day, k)
  for (const st of weak) if (slotValue(d, c.id, st.slot) - st.value >= WM109.gainMin) return 'starter'
  const cover = day.coverValues(k)
  if (cover) {
    const starterVals = lineup.starters.map((id, i) => slotValue(d, id, slots[i]))
    for (let i = 0; i < slots.length; i++) {
      const v = slotValue(d, c.id, slots[i])
      if (v <= starterVals[i] && v - cover[i] >= WM109.gainMin) return 'cover'
    }
  }
  return roleCountByHand(world, day, k, c.role, scan) < WM15.quota[c.role] ? 'depth' : null
}

/** WM-275: club `k`'s loanees and open loan talks. */
const loaneesByHand = (day: MarketDay, k: ClubId, scan: Scan): number =>
  day.squad(k).filter((x) => x.loan).length + (scan.open.get(k) ?? []).filter((n) => n.kind === 'loan').length

/** WM-275: how far clone `c` is above club `k`'s best non-starter of his role by slot value in his main position; 0 without one. */
function aboveReserves(d: Derived, day: MarketDay, k: ClubId, c: Clone): number {
  const values = day.squad(k).filter((x) => x.role === c.role && !(day.lineup(k)?.starters ?? []).includes(x.id)).map((x) => slotValue(d, x.id, c.mainPosition))
  return values.length ? slotValue(d, c.id, c.mainPosition) - Math.max(...values) : 0
}

/** WM-275: whether clone `c` serves club `k`'s need (4), read by hand: 25 or younger, its first reserve, fewer than 4 loanees. */
function reserveFits(world: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, scan: Scan): boolean {
  const joining = pendingArrivals(world, k).length + (scan.open.get(k) ?? []).length + loansOut(world, k).length
  if (loaneesByHand(day, k, scan) >= 4 || ageOf(c, world.season) > 25 || day.squad(k).length + joining >= WM41.max || !day.lineup(k)) return false
  const without = !day.squad(k).some((x) => x.role === c.role && !day.lineup(k)!.starters.includes(x.id))
  return without || aboveReserves(d, day, k, c) > 0
}

/** WM-275: club `k`'s need (4) pick by hand: the clone asked for least, then the nearest to its best reserve, then the lower id. */
function reserveByHand(world: World, d: Derived, day: MarketDay, k: ClubId, scan: Scan): LoanPickResult | null {
  const asked = (c: Clone) => (world.market?.negotiations ?? []).filter((n) => n.kind === 'loan' && n.cloneId === c.id && day.isAi(n.buyerId)).length
  const best = loanCandidates(world, day, k, scan).filter((c) => asked(c) < 3 && reserveFits(world, d, day, k, c, scan)
    && loanJoinChance(world, d, day, k, c, true) >= 0.35 && loanShareFor(world, day, k, c) !== undefined)
    .sort((a, b) => asked(a) - asked(b) || aboveReserves(d, day, k, a) - aboveReserves(d, day, k, b) || a.id - b.id)[0]
  return best ? { cloneId: best.id, share: loanShareFor(world, day, k, best)!, need: { kind: 'loan', starterId: null } } : null
}

/** whether a probe of club `k` for clone `c` takes him, read by hand from WM-275 (not through loanStanding). */
function probeTakesByHand(world: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, scan: Scan, ignore?: 'share' | 'join'): boolean {
  const need = loanNeedByHand(world, d, day, k, c, scan), reserve = reserveFits(world, d, day, k, c, scan)
  if (need === null && !reserve) return false
  if (ignore !== 'join') {
    const join = loanJoinChance(world, d, day, k, c, true)
    const bars = [...(need === null ? [] : [need === 'starter' ? WM275.joinStarter : WM275.joinCover]), ...(reserve ? [WM275.joinReserve] : [])]
    if (join < Math.min(...bars)) return false
  }
  if (ignore === 'share' || ignore === 'join') return true
  return loanShareFor(world, day, k, c) !== undefined
}

/** the standing of clone `c`, read by hand from WM-275 over the AI clubs. */
function standingByHand(world: World, d: Derived, day: MarketDay, c: Clone): { standing: string; clubs: number } {
  const scan = newScan(world)
  let clubs = 0, wage = false, join = false
  for (const k of Object.keys(world.clubs).map(Number) as ClubId[]) {
    if (!day.isAi(k) || k === c.clubId) continue
    if (probeTakesByHand(world, d, day, k, c, scan)) clubs++
    else if (probeTakesByHand(world, d, day, k, c, scan, 'share')) wage = true
    else if (probeTakesByHand(world, d, day, k, c, scan, 'join')) join = true
  }
  if (clubs > 0) return { standing: 'open', clubs }
  if (wage && join) return { standing: 'either', clubs: 0 }
  if (wage) return { standing: 'wage', clubs: 0 }
  if (join) return { standing: 'not-keen', clubs: 0 }
  return { standing: 'no-place', clubs: 0 }
}

/** the day the loan-standing query reads, as the views build it (the user's AI rule and the managers). */
const standingDay = (s: Session): MarketDay => marketDay(s.world, s.derived, s.harness?.userAi ?? false, managersOf(s.world, s.pack))

const standingOf = (s: Session, cloneId: CloneId): LoanStandingView =>
  runQuery(s, { type: 'loan-standing', cloneId }) as LoanStandingView

/**
 * LOAN-033 (WM-274, WM-275): on summer-window day 2 a non-starter of the user's club on his loan list stands `open` with
 * `clubs` equal to the AI clubs whose loanPick, with him as the only candidate, takes him (recounted by hand from WM-275), whatever
 * open talks they hold; on matchday 1 `window-closed`; with the user's squad at 22 `squad-minimum`; with him too weak to serve a
 * need and no role short `no-place`; with every need-serving club stopped by the share `wage`, by the join chance `not-keen`, and
 * with one of each `either`; null with a loan talk open or ended in this window, for a clone not listed and for another club's
 * clone; an unknown id is rejected `unknown-clone`; the query moves nothing and `loanPick` without a probe gives the same picks
 * before and after it.
 */
export function loan033(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  const day0 = standingDay(s)
  const candidates = Object.values(w.clones)
    .filter((x) => x.clubId === user && !x.loan && eligible(w, x) && x.contract !== null && !x.contract.academy
      && x.joinedSeason !== w.season && !inTalks(w, x.id) && !(day0.lineup(user)?.starters ?? []).includes(x.id))
    .sort((a, b) => a.id - b.id)
  // a clone with at least two AI clubs needing him, all of them taking him as he stands, and a role no AI club is short of
  let c: Clone | null = null
  let day = day0
  for (const x of candidates) {
    const r = applyCommand(s, { type: 'set-loan-listed', cloneId: x.id, listed: true })
    if (!r.ok) continue
    const dd = standingDay(s), scan = newScan(w)
    const needs = ais(w).filter((k) => dd.isAi(k) && probeTakesByHand(w, s.derived, dd, k, x, scan, 'join'))
    const allTake = needs.every((k) => probeTakesByHand(w, s.derived, dd, k, x, scan))
    const noShort = ais(w).every((k) => roleCountByHand(w, dd, k, x.role, scan) >= WM15.quota[x.role])
    const kinds = needs.map((k) => loanNeedByHand(w, s.derived, dd, k, x, scan))
    if (needs.length >= 2 && allTake && noShort && kinds.some((k) => k !== 'starter')) { c = x; day = dd; break }
    ok(s, { type: 'set-loan-listed', cloneId: x.id, listed: false })
  }
  assert.ok(c, 'a non-starter of the user\'s club with at least two AI clubs needing him and no short role')
  const id = c!.id

  // the world as it stands: open, recounted independently; nothing moves; the picks without a probe are unchanged
  const before = [worldHash(w), s.version, s.journal.length]
  const picksBefore = ais(w).map((k) => loanPick(w, s.derived, day, k, newScan(w)))
  const view = standingOf(s, id)
  assertViewShape(view)
  assert.deepEqual([worldHash(w), s.version, s.journal.length], before, 'the loan-standing query moves nothing')
  assert.deepEqual(ais(w).map((k) => loanPick(w, s.derived, day, k, newScan(w))), picksBefore, 'loanPick without a probe is unchanged')
  const hand = standingByHand(w, s.derived, day, c!)
  assert.equal(view.kind, 'loan-standing')
  assert.equal(view.cloneId, id)
  assert.equal(view.standing, 'open')
  assert.equal(hand.standing, 'open')
  assert.equal(view.clubs, hand.clubs)
  assert.equal(view.clubs, ais(w).filter((k) => day.isAi(k) && probeTakesByHand(w, s.derived, day, k, c!, newScan(w))).length)
  assert.ok(view.clubs >= 2, `open with ${view.clubs} clubs`)
  for (const k of ais(w)) {
    assert.equal(loanPick(w, s.derived, day, k, newScan(w), { only: c! }) !== null,
      probeTakesByHand(w, s.derived, day, k, c!, newScan(w)), `club ${k}: loanPick probe matches WM-275 by hand`)
  }

  // marked Not for sale he stays on the loan list, with the same standing and the same loans asked
  const sMark = copy(w)
  ok(sMark, { type: 'set-not-for-sale', cloneId: id, marked: true })
  assert.equal(sMark.world.clones[id].notForSale, true)
  assert.equal(sMark.world.clones[id].loanListed, true, 'the mark leaves him on the loan list')
  assert.deepEqual(standingOf(sMark, id), view, 'the mark leaves his standing')
  const dMark = standingDay(sMark)
  assert.deepEqual(ais(w).map((k) => loanPick(sMark.world, sMark.derived, dMark, k, newScan(sMark.world))?.cloneId ?? null),
    picksBefore.map((x) => x?.cloneId ?? null), 'the mark leaves every club\'s loan pick')

  // whatever open talks the need-serving clubs hold: the maxOpen gate is skipped
  const needClubs = ais(w).filter((k) => day.isAi(k) && probeTakesByHand(w, s.derived, day, k, c!, newScan(w), 'join'))
  const sOpen = copy(w), wOpen = sOpen.world
  for (const k of needClubs) {
    let open = (wOpen.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.buyerId === k).length
    const targets = Object.values(wOpen.clones)
      .filter((x) => x.clubId !== null && x.clubId !== k && x.id !== id && x.role !== c!.role && !x.loan && !inTalks(wOpen, x.id)
        && ageOf(x, wOpen.season) >= WM39.eligibleAge)
      .sort((a, b) => a.id - b.id)
    for (const x of targets) {
      if (open >= WM92.maxOpen) break
      openNegotiation(sOpen, k, x.id, { feeK: 1 }, null)
      open++
    }
    assert.equal((wOpen.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.buyerId === k).length, WM92.maxOpen,
      `club ${k} holds ${WM92.maxOpen} open talks`)
  }
  const viewOpen = standingOf(sOpen, id)
  assertViewShape(viewOpen)
  assert.equal(viewOpen.standing, 'open')
  assert.equal(viewOpen.clubs, view.clubs, 'open talks do not change the standing')

  // matchday 1: window-closed
  const sm = career(SEED, { kind: 'matchday', next: 1 }), wm = sm.world, um = wm.userClubId!
  const daym = standingDay(sm)
  const cm = lowest(wm, (x) => x.clubId === um && !x.loan && eligible(wm, x) && x.joinedSeason !== wm.season && !inTalks(wm, x.id)
    && !(daym.lineup(um)?.starters ?? []).includes(x.id))
  ok(sm, { type: 'set-loan-listed', cloneId: cm.id, listed: true })
  const vm = standingOf(sm, cm.id)
  assertViewShape(vm)
  assert.deepEqual(vm, { kind: 'loan-standing', cloneId: cm.id, standing: 'window-closed', clubs: 0 })

  // the user's squad at 22: squad-minimum
  const sMin = copy(w), wMin = sMin.world, cMin = wMin.clones[id]
  const other = ais(wMin).find((k) => k !== cMin.clubId)!
  const starters = new Set(standingDay(sMin).lineup(user)?.starters ?? [])
  const extras = Object.values(wMin.clones)
    .filter((x) => x.clubId === user && x.id !== id && eligible(wMin, x) && !starters.has(x.id))
    .sort((a, b) => b.id - a.id)
  const eligibleAtUser = () => Object.values(wMin.clones).filter((x) => x.clubId === user && eligible(wMin, x)).length
  for (const x of extras) {
    if (eligibleAtUser() <= WM41.min) break
    setClub(wMin, x, other)
  }
  assert.equal(eligibleAtUser(), WM41.min, 'the user\'s eligible squad is at the minimum')
  sMin.derived = buildDerived(wMin)
  assert.equal(releaseKeepsSquad(wMin, cMin), false, 'lending him breaks the squad minimum')
  const vMin = standingOf(sMin, id)
  assertViewShape(vMin)
  assert.deepEqual(vMin, { kind: 'loan-standing', cloneId: id, standing: 'squad-minimum', clubs: 0 })

  // weaker than every bench cover and no role short: no-place
  const sNo = copy(w), wNo = sNo.world, cNo = wNo.clones[id]
  cNo.potential.fill(1)
  cNo.birthSeason = wNo.season - 30   // too old for need (4), which takes a young clone of any level where a role has no second reserve
  sNo.derived = buildDerived(wNo)
  assert.equal(standingByHand(wNo, sNo.derived, standingDay(sNo), cNo).standing, 'no-place')
  const vNo = standingOf(sNo, id)
  assertViewShape(vNo)
  assert.deepEqual(vNo, { kind: 'loan-standing', cloneId: id, standing: 'no-place', clubs: 0 })

  // every need-serving club stopped by the share: wage
  const sWage = copy(w), wWage = sWage.world, cWage = wWage.clones[id]
  if (cWage.contract) cWage.contract.wageK *= 100
  for (const k of ais(w)) { wWage.clubs[k].finance.budgetK = -1; wWage.clubs[k].finance.expectedRevenueK = 0 }
  const dayWage = standingDay(sWage)
  assert.equal(standingByHand(wWage, sWage.derived, dayWage, wWage.clones[id]).standing, 'wage')
  const vWage = standingOf(sWage, id)
  assertViewShape(vWage)
  assert.deepEqual(vWage, { kind: 'loan-standing', cloneId: id, standing: 'wage', clubs: 0 })

  // every need-serving club stopped by the join chance: not-keen
  const sKeen = copy(w), wKeen = sKeen.world
  wKeen.clubs[user].popularity = 2000   // beyond the scale: on the loan list the level counts a quarter (WM-97), so 255 stops no club
  for (const k of ais(w)) wKeen.clubs[k].popularity = 0
  const dayKeen = standingDay(sKeen)
  assert.equal(standingByHand(wKeen, sKeen.derived, dayKeen, wKeen.clones[id]).standing, 'not-keen')
  const vKeen = standingOf(sKeen, id)
  assertViewShape(vKeen)
  assert.deepEqual(vKeen, { kind: 'loan-standing', cloneId: id, standing: 'not-keen', clubs: 0 })

  // one need-serving club stopped by the share and another by the join chance: either
  const sEither = copy(w), wEither = sEither.world
  assert.ok(needClubs.length >= 2, 'two need-serving clubs')
  const joinFail = needClubs.find((k) => loanNeedByHand(w, s.derived, day, k, c!, newScan(w)) !== 'starter')
  assert.ok(joinFail !== undefined, 'a need-serving club whose need bar the join chance can fail')
  for (const k of needClubs) {
    if (k === joinFail) wEither.clubs[k].popularity = -2000
    else { wEither.clubs[k].finance.budgetK = -1; wEither.clubs[k].finance.expectedRevenueK = 0 }
  }
  const dayEither = standingDay(sEither)
  assert.equal(standingByHand(wEither, sEither.derived, dayEither, wEither.clones[id]).standing, 'either')
  const vEither = standingOf(sEither, id)
  assertViewShape(vEither)
  assert.deepEqual(vEither, { kind: 'loan-standing', cloneId: id, standing: 'either', clubs: 0 })

  // null: not listed, another club's clone, a loan talk open and one ended in this window
  const nullView = { kind: 'loan-standing', cloneId: id, standing: null, clubs: 0 }
  const sUnlisted = copy(w)
  delete sUnlisted.world.clones[id].loanListed
  const vUnlisted = standingOf(sUnlisted, id)
  assertViewShape(vUnlisted)
  assert.deepEqual(vUnlisted, nullView, 'not loan-listed')
  const otherClone = lowest(w, (x) => x.clubId !== null && x.clubId !== user)
  const vOther = standingOf(copy(w), otherClone.id)
  assertViewShape(vOther)
  assert.deepEqual(vOther, { kind: 'loan-standing', cloneId: otherClone.id, standing: null, clubs: 0 }, 'another club\'s clone')
  const B = ais(w)[0]!
  const sTalk = copy(w)
  openLoan(sTalk, B, id, 25, { kind: 'loan', starterId: null })
  const vTalk = standingOf(sTalk, id)
  assertViewShape(vTalk)
  assert.deepEqual(vTalk, nullView, 'a loan talk open')
  const sEnded = copy(w)
  openLoan(sEnded, B, id, 25, { kind: 'loan', starterId: null })
  const ended = anyLoanFor(sEnded.world, id)
  ended.status = 'closed'
  ended.end = 'rejected'
  const vEnded = standingOf(sEnded, id)
  assertViewShape(vEnded)
  assert.deepEqual(vEnded, nullView, 'a loan talk ended in this window')

  // an unknown id is rejected as the clone query is
  assert.deepEqual(runQuery(s, { type: 'loan-standing', cloneId: 9999999 as CloneId }), { kind: 'query-rejected', code: 'unknown-clone' })
}

/** The world's faults but the ledgers', which `rich` breaks by hand. */
const faults = (w: World) => validateWorld(encodeWorld(w)).filter((x) => x.code !== 'ledger')
/** The open negotiations for clone `id`, oldest first. */
const openOf = (w: World, id: CloneId) => (w.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.cloneId === id)
/** Clubs `ks` each open a loan talk at share 50 for clone `id`. */
const loansOf = (s: Session, id: CloneId, ks: readonly ClubId[]) => { for (const k of ks) openLoan(s, k, id, 50, { kind: 'loan', starterId: null }) }

/**
 * LOAN-034 (WM-92, WM-271, WM-274, WM-275): who may ask for a clone other clubs hold talks for. Beside another club's loan or
 * purchase talk, in either stage, the user's loan ask and purchase offer open and the clone stays on his club's loan list; an AI
 * club's loan opens beside fewer than 3 AI loan talks, the bids not counted, and its purchase beside any number of loan talks;
 * a club opens no second talk for him; renewal talks, a loan waiting for a place and a pending transfer close him. loanPick still
 * takes the clone it would take with another club's loan talk open on him.
 */
export function loan034(): void {
  const base = career(SEED, { kind: 'summer-window', day: 2 }), w0 = base.world, user = w0.userClubId!
  rich(w0, [user, ...ais(w0)])
  const day0 = marketDay(w0, base.derived)
  const free = (id: CloneId) => openOf(w0, id).length === 0
  const owner = ais(w0).find((k) => [...aiLoanList(w0, k, day0)].some(free))!
  const id = [...aiLoanList(w0, owner, day0)].filter(free).sort((a, b) => a - b)[0]
  const [A, B, C, D] = ais(w0).filter((k) => k !== owner)
  const allowed = (s: Session, k: ClubId, kind: 'loan' | 'purchase') => talksAllow(openOf(s.world, id), k, kind)
  const listed = (s: Session) => aiLoanList(s.world, owner, marketDay(s.world, s.derived)).has(id)
  const loanAsk = { type: 'open-negotiation', cloneId: id, loanShare: 0 }, offer = { type: 'open-negotiation', cloneId: id, feeK: 5000 }
  const open = (s: Session, what: string) => {
    assert.ok(listed(s), `${what}: on his club's loan list`)
    ok(copy(s.world), loanAsk)
    const bought = copy(s.world)
    ok(bought, offer)
    assert.deepEqual(faults(bought.world), [], what)
    assert.equal(allowed(s, A, 'loan'), false, `${what}: no second talk of A's`)
    assert.equal(allowed(s, A, 'purchase'), false, `${what}: no second talk of A's`)
  }
  const one = copy(w0)
  loansOf(one, id, [A])
  open(one, 'one loan talk')
  assert.deepEqual([allowed(one, D, 'loan'), allowed(one, D, 'purchase')], [true, true])
  const two = copy(w0)
  loansOf(two, id, [A, B])
  assert.equal(allowed(two, D, 'loan'), true)
  const three = copy(w0)
  loansOf(three, id, [A, B, C])
  open(three, 'three loan talks')
  assert.deepEqual([allowed(three, D, 'loan'), allowed(three, D, 'purchase')], [false, true])
  const bid = copy(w0)
  openNegotiation(bid, A, id, { feeK: 5000 })
  open(bid, 'a purchase talk')
  loansOf(bid, id, [B, C])
  assert.equal(allowed(bid, D, 'loan'), true, 'the bid is not counted among the loans')
  const terms = copy(w0)
  openNegotiation(terms, A, id, { feeK: 5000 })
  const n = openOf(terms.world, id)[0]
  n.fee!.agreedK = 5000
  n.stage = 'terms'
  n.terms = { round: 0, demandWageK: 1, demandYears: 2, offerWageK: null, offerYears: null, askWageK: 1 } as unknown as Negotiation['terms']
  assert.ok(listed(terms))
  assert.deepEqual([allowed(terms, D, 'loan'), allowed(terms, D, 'purchase'), allowed(terms, A, 'loan')], [true, true, false])
  ok(terms, loanAsk)

  const closed = (s: Session, what: string) => {
    assert.ok(!listed(s), `${what}: off the list`)
    refused(s, loanAsk, 'clone-in-talks')
    refused(s, offer, 'clone-in-talks')
  }
  const renewal = copy(w0)
  openNegotiation(renewal, owner, id, null)
  assert.equal(allowed(renewal, D, 'loan'), false)
  closed(renewal, 'renewal talks')
  const waiting = copy(w0)
  loansOf(waiting, id, [A])
  openOf(waiting.world, id)[0].waiting = { wageK: 0, years: 0, place: 1, share: 50 }
  assert.equal(allowed(waiting, D, 'loan'), false)
  closed(waiting, 'a loan waiting for a place')
  const pending = copy(w0)
  ;(pending.world.pendingTransfers ??= []).push({
    cloneId: id, buyerId: A, sellerId: owner, feeK: 1, wageK: 1, years: 1, agreedSeason: 1, agreedMatchday: 0, window: 'winter', season: 1, bidders: 1,
  })
  closed(pending, 'a pending transfer')

  const picker = ais(w0).map((k) => ({ k, got: loanPick(w0, base.derived, day0, k, newScan(w0)) })).find((x) => x.got !== null && free(x.got.cloneId))!
  const s = copy(w0), rival = ais(w0).find((k) => k !== picker.k && k !== w0.clones[picker.got!.cloneId].clubId)!
  loansOf(s, picker.got!.cloneId, [rival])
  assert.equal(loanPick(s.world, s.derived, marketDay(s.world, s.derived), picker.k, newScan(s.world))?.cloneId, picker.got!.cloneId, 'another club\'s loan talk does not keep him away')
}

/**
 * LOAN-035 (WM-92, WM-93, WM-271): the first deal agreed ends the others. The user reads the talks for a clone in a row, each
 * counting the other clubs; a refusal leaves the others open; a loan completed or waiting for a place ends the rest `lent` with no
 * fell-through item; an agreed fee ends no loan talk and the signing ends them `sold`. An AI owner answers its requests oldest first.
 */
export function loan035(): void {
  const base = career(SEED_035, { kind: 'summer-window', day: 2 }), w0 = base.world, user = w0.userClubId!
  rich(w0, [user, ...ais(w0)])
  const day = marketDay(w0, base.derived), [A, B, C] = ais(w0)
  const mine = Object.values(w0.clones).filter((x) => x.clubId === user && clubEligible(w0, x) && x.joinedSeason !== 1 && !x.loan && !inTalks(w0, x.id)
    && releaseKeepsSquad(w0, x) && !(day.lineup(user)?.starters ?? []).includes(x.id)).sort((a, b) => a.id - b.id)
  const [u1, u2] = [mine[0].id, mine[1].id]
  const taste = (over: Record<ClubId, number>) => ({ taste: (n: Negotiation) => over[n.buyerId] ?? 20 })
  const setup = () => {
    const s = copy(w0)
    s.world.market!.negotiations = []   // only the talks this case opens, so no older one settles on the day
    for (const id of [u1, u2]) ok(s, { type: 'set-loan-listed', cloneId: id, listed: true })
    loansOf(s, u1, [A])
    loansOf(s, u2, [A])
    loansOf(s, u1, [B])
    openNegotiation(s, C, u1, { feeK: 5000 }, { limitK: 100000, need: { kind: 'squad-minimum' } })
    s.harness = taste({ [A]: -20 })
    const at = (k: ClubId) => s.world.market!.negotiations.find((n) => n.cloneId === u1 && n.buyerId === k)!
    return { s, w: s.world, a: at(A), b: at(B), c: at(C) }
  }
  const settled = (w: World) => {
    assert.deepEqual(openOf(w, u1).filter((n) => !n.waiting), [], 'no other open talk for him')
    assert.deepEqual(faults(w), [])
  }

  const m = setup()
  const replies = negotiationReplies(m.w, user).flatMap((d) => (d.kind === 'negotiation-reply' ? [m.w.market!.negotiations.find((n) => n.id === d.negotiationId)!] : []))
  assert.deepEqual(replies.map((n) => [n.cloneId, n.buyerId]), [[u1, A], [u1, B], [u1, C], [u2, A]])
  const view = runQuery(m.s, { type: 'negotiations' })
  assert.ok(view.kind === 'negotiations')
  assert.deepEqual(view.items.filter((n) => n.cloneId === u1).map((n) => n.otherBids), [2, 2, 2])
  ok(m.s, { type: 'accept', negotiationId: m.a.id })
  assert.deepEqual([m.a.status, m.a.turn, m.a.loan?.agreed, m.b.status, m.c.status], ['open', 'clone', 50, 'open', 'open'])
  ok(m.s, { type: 'accept', negotiationId: m.b.id })
  assert.deepEqual([m.b.status, m.b.turn, m.b.loan?.agreed, m.c.status], ['open', 'clone', 50, 'open'])
  ok(m.s, { type: 'counter', negotiationId: m.c.id, feeK: 6000 })   // C's bid stays open for B's completion to end it lent
  step(m.s)
  assert.deepEqual([m.a.status, m.a.end, m.b.status, m.c.status, m.c.end, m.w.clones[u1].clubId], ['closed', 'refused', 'completed', 'closed', 'lent', B])
  assert.deepEqual((m.w.news ?? []).filter((x) => x.kind === 'fell-through' && x.cloneId === u1).map((x) => x.toClubId), [A])
  assert.equal((m.w.news ?? []).filter((x) => x.kind === 'loan' && x.cloneId === u1).length, 1)
  settled(m.w)

  // B's squad full: the agreed loan waits for its place and the others end
  const f = setup()
  const held = Object.values(f.w.clones).filter((x) => x.clubId === B && eligible(f.w, x)).length + pendingArrivals(f.w, B).length + loansOut(f.w, B).length
  const freeAgents = Object.values(f.w.clones).filter((x) => x.clubId === null && eligible(f.w, x) && openOf(f.w, x.id).length === 0).slice(0, WM41.max - held)
  for (const x of freeAgents) {
    signClone(f.w, x, B)
    x.contract = { wageK: 1, untilSeason: 2, academy: false }
  }
  ok(f.s, { type: 'accept', negotiationId: f.b.id })
  assert.deepEqual([f.b.status, f.b.turn, f.b.loan?.agreed], ['open', 'clone', 50])
  ok(f.s, { type: 'counter', negotiationId: f.a.id, loanShare: 75 })   // A's loan talk stays open for B's completion to end it lent
  ok(f.s, { type: 'counter', negotiationId: f.c.id, feeK: 6000 })   // C's bid stays open too
  settle(f.s)
  assert.equal(engine.placeFree(f.w, f.b), false, 'B has no free place before the advance')
  ok(f.s, { type: 'advance-window-day' })
  assert.deepEqual([f.b.status, f.b.waiting?.share, f.a.end, f.c.end, f.w.clones[u1].clubId], ['open', 50, 'lent', 'lent', user])
  settled(f.w)

  // C's agreed fee ends no loan talk; his signing does
  const p = setup()
  ok(p.s, { type: 'accept', negotiationId: p.c.id })
  assert.deepEqual([p.c.stage, p.a.status, p.b.status], ['terms', 'open', 'open'])
  completeDeal(p.s, p.c, p.c.terms!.demandWageK, 2, 2)   // the clone signs while both requests wait for the user
  assert.deepEqual([p.c.status, p.a.end, p.b.end, p.w.clones[u1].clubId], ['completed', 'sold', 'sold', C])
  settled(p.w)

  // an AI owner answers its requests together and the clone joins the one he scores highest, and the user reads why his ended
  const x = lowest(w0, (c) => c.clubId === C && clubEligible(w0, c) && !inTalks(w0, c.id) && c.joinedSeason !== 1 && releaseKeepsSquad(w0, c)
    && day.loanList(C).has(c.id)).id
  const o = copy(w0)
  loansOf(o, x, [A])
  ok(o, { type: 'open-negotiation', cloneId: x, loanShare: 50 })
  const [first, own] = openOf(o.world, x)
  o.harness = { answerU: (n) => (n.kind === 'loan' && n.cloneId === x ? 0 : undefined), taste: (n) => (n.cloneId === x ? 20 : undefined) }
  const dayO = marketDay(o.world, o.derived), xc = o.world.clones[x]
  const scoreOf = (k: ClubId) => loanScore(o.world, o.derived, dayO, k, xc, seasonTaste(o.world, x), 20, onLoanList(o.world, dayO, xc)).score
  const winner = scoreOf(A) >= scoreOf(user) ? A : user   // ties go to the earlier talk
  step(o)
  assert.equal(o.world.clones[x].clubId, winner)
  if (winner === A) {
    assert.deepEqual([first.status, own.status, own.end], ['completed', 'closed', 'lent'])
    assert.deepEqual((o.world.answers ?? []).filter((a) => a.negotiationId === own.id).map((a) => [a.answer, a.end]), [['ended', 'lent']])
  } else {
    assert.deepEqual([first.status, first.end, own.status], ['closed', 'lent', 'completed'])
    assert.deepEqual((o.world.answers ?? []).filter((a) => a.negotiationId === own.id).map((a) => [a.answer, a.end]), [['completed', null]])
  }
  assert.deepEqual(openOf(o.world, x), [])
  assert.deepEqual(faults(o.world), [])
}

/**
 * LOAN-036 (WM-275): the young reserve and the limit on requests. An AI club none of whose other needs a listed clone serves
 * takes the reserve reserveByHand gives; with 4 loanees it asks for no loan at all; a clone 3 AI clubs asked
 * for in the window, their talks open or ended, is left alone for every need, and a user's own ask is not counted.
 */
export function loan036(): void {
  assert.deepEqual([WM275.askMax, WM275.reserveTo, WM275.joinReserve, WM275.loaneesMax], [3, 25, 0.35, 4])
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  const day = marketDay(w, s.derived), scan = newScan(w)
  const got: { k: ClubId; pick: LoanPickResult }[] = []
  for (const k of ais(w)) {
    const pick = loanReservePick(w, s.derived, day, k, scan)
    assert.deepEqual(pick, reserveByHand(w, s.derived, day, k, scan), `club ${k}`)
    if (pick) got.push({ k, pick })
  }
  assert.ok(got.length > 0, 'an AI club has a young reserve to ask for')
  const { k, pick } = got[0], id = pick.cloneId

  // with 4 loanees the club asks for no loan, whatever the need
  const full = copy(w)
  const lent = Object.values(full.world.clones).filter((x) => x.clubId !== null && x.clubId !== k && eligible(full.world, x) && !x.loan && !inTalks(full.world, x.id)).sort((a, b) => a.id - b.id)
  for (const x of lent.slice(0, 4 - day.squad(k).filter((c) => c.loan).length)) lendClone(full.world, x, k, 0)
  const fullDay = marketDay(full.world, full.derived)
  assert.equal(loanPick(full.world, full.derived, fullDay, k, newScan(full.world)), null, 'no loan with 4 loanees')
  assert.equal(loanReservePick(full.world, full.derived, fullDay, k, newScan(full.world)), null, 'no reserve with 4 loanees')

  // the clone asked for by two AI clubs and the user stays a candidate; the third AI club's request closes him, its talks ended or not
  const others = ais(w).filter((x) => x !== k && x !== w.clones[id].clubId).slice(0, 3)
  const only = (sess: Session) => { for (const c of Object.values(sess.world.clones)) if (c.clubId === user) delete c.loanListed }
  const two = copy(w)
  only(two)
  for (const b of others.slice(0, 2)) openLoan(two, b, id, 50, { kind: 'loan', starterId: null })
  ok(two, { type: 'open-negotiation', cloneId: id, loanShare: 50 })
  const cands = (sess: Session): boolean => {
    // the clone alone on the clubs' lists
    const dd = marketDay(sess.world, sess.derived), alone: MarketDay = { ...dd, loanList: (c) => new Set([...dd.loanList(c)].filter((x) => x === id)) }
    return loanReservePick(sess.world, sess.derived, alone, k, newScan(sess.world))?.cloneId === id
  }
  assert.equal(cands(two), true, 'two AI requests and the user\'s leave him open')
  for (const n of openOf(two.world, id)) { n.status = 'closed'; n.end = 'rejected' }
  assert.equal(cands(two), true, 'ended talks count the same')
  openLoan(two, others[2], id, 50, { kind: 'loan', starterId: null })
  assert.equal(cands(two), false, 'the third AI request closes him')
  const third = openOf(two.world, id)[0]
  third.status = 'closed'
  third.end = 'rejected'
  assert.equal(cands(two), false, 'and he stays closed when it ends')
}

/**
 * LOAN-037 (WM-274): an AI club's loan list is short: with the clones it has lent it holds at most WM274.listMax, the strongest
 * in their main position of those WM-274 allows, and a clone lent leaves one place fewer. The user's own list has no limit.
 */
export function loan037(): void {
  const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!, d = s.derived
  const day = marketDay(w, d), value = (id: CloneId) => slotValue(d, id, w.clones[id].mainPosition)
  const wide = WM274 as unknown as { listMax: number }, was = wide.listMax
  let full: Map<ClubId, CloneId[]>
  try {
    wide.listMax = 99
    const open = marketDay(w, d)
    full = new Map(ais(w).map((k) => [k, [...open.loanList(k)].sort((a, b) => value(b) - value(a) || a - b)]))
  } finally { wide.listMax = was }
  assert.ok([...full.values()].some((l) => l.length > was), 'a club with more clones to lend than the limit')
  for (const [k, l] of full) assert.deepEqual([...day.loanList(k)].sort((a, b) => a - b), l.slice(0, Math.max(0, was - loansOut(w, k).length)).sort((a, b) => a - b), `club ${k}`)
  const [k, l] = [...full].find(([x, y]) => y.length > was && loansOut(w, x).length === 0)!
  const lent = copy(w)
  lendClone(lent.world, lent.world.clones[l[0]], ais(w).find((x) => x !== k)!, 0)
  assert.equal(marketDay(lent.world, lent.derived).loanList(k).size, was - 1)

  const own = Object.values(w.clones).filter((x) => x.clubId === user && clubEligible(w, x) && x.joinedSeason !== w.season && !x.loan).slice(0, was + 3)
  assert.ok(own.length > was)
  for (const x of own) ok(s, { type: 'set-loan-listed', cloneId: x.id, listed: true })
  const after = marketDay(w, d)
  for (const x of own) assert.equal(onLoanList(w, after, x), true)
}

/**
 * LOAN-038: the user's club's moves list its loans and the loan returns that ended early, not a return at the rollover.
 * A clone lent out is listed from the user's club, a clone borrowed is listed to it, an early return carries paidK equal to
 * endLoanCostK computed before it and feeK 0, and a rollover return is left out of ownDeals and completed.
 */
export function loan038(): void {
  // (a) and (b): a loan out and a loan in of the user's club
  {
    const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
    const [A, B] = ais(w)
    assert.ok(A !== undefined && B !== undefined, 'two AI clubs')
    const outC = lendCandidate(s, user)
    lendClone(w, outC, B, 25)
    const inC = lendCandidate(s, A, (x) => x.id !== outC.id)
    lendClone(w, inC, user, 50)
    publishNews(w, [
      { ...newsItem(w, 'loan', outC, user, B, outC.contract!.wageK, 0), window: 'summer', day: 2, share: 25 },
      { ...newsItem(w, 'loan', inC, A, user, inC.contract!.wageK, 0), window: 'summer', day: 2, share: 50 },
    ])
    s.derived = buildDerived(w)
    const paper = runQuery(s, { type: 'newspaper' }) as NewspaperView
    assertViewShape(paper)
    const dOut = paper.ownDeals.find((d) => d.cloneId === outC.id && d.kind === 'loan')
    assert.ok(dOut, 'the loan out is listed')
    assert.deepEqual([dOut.kind, dOut.fromClubId, dOut.toClubId, dOut.share], ['loan', user, B, 25])
    const dIn = paper.ownDeals.find((d) => d.cloneId === inC.id && d.kind === 'loan')
    assert.ok(dIn, 'the loan in is listed')
    assert.deepEqual([dIn.kind, dIn.fromClubId, dIn.toClubId, dIn.share], ['loan', A, user, 50])
    const negs = runQuery(s, { type: 'negotiations' }) as unknown as { completed: { kind: string; cloneId: number; fromClubId: number | null; toClubId: number | null }[] }
    assert.ok(negs.completed.some((d) => d.kind === 'loan' && d.cloneId === outC.id && d.fromClubId === user))
    assert.ok(negs.completed.some((d) => d.kind === 'loan' && d.cloneId === inC.id && d.toClubId === user))
  }

  // (c): an early return by the user, borrower, carries paidK the cost computed before it and feeK 0
  {
    const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
    fund(w, user, RICH)
    const { id, owner, part } = lendToUser(s, 50)
    const cost = endLoanCostK(w, w.clones[id])
    assert.ok(cost > 0, 'a cost to pay')
    assert.equal(cost, part * 38)
    const events = ok(s, { type: 'end-loan', cloneId: id })
    const item = newsOf(events).find((n) => n.kind === 'loan-return' && n.cloneId === id)
    assert.ok(item, 'a loan-return item')
    assert.deepEqual([item.paidK, item.feeK, item.window, item.day, item.fromClubId, item.toClubId, item.share], [cost, 0, 'summer', 2, user, owner, 50])
    const paper = runQuery(s, { type: 'newspaper' }) as NewspaperView
    assertViewShape(paper)
    const deal = paper.ownDeals.find((d) => d.cloneId === id && d.kind === 'loan-return')
    assert.ok(deal, 'the early return is listed')
    assert.deepEqual([deal.paidK, deal.feeK, deal.share, deal.fromClubId, deal.toClubId], [cost, 0, 50, user, owner])
  }

  // (d): a return at the rollover is not listed
  {
    const s = career(SEED, { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
    const B = ais(w)[0]!
    const c = lendCandidate(s, user)
    lendClone(w, c, B, 50)
    const item = returnLoan(w, c, 'rollover', 0)
    assert.equal(item.window, 'rollover')
    publishNews(w, [item])
    s.derived = buildDerived(w)
    const paper = runQuery(s, { type: 'newspaper' }) as NewspaperView
    assertViewShape(paper)
    assert.equal(paper.ownDeals.some((d) => d.kind === 'loan-return' && d.cloneId === c.id), false, 'the rollover return is not listed')
    const negs = runQuery(s, { type: 'negotiations' }) as unknown as { completed: { kind: string; cloneId: number }[] }
    assert.equal(negs.completed.some((d) => d.kind === 'loan-return' && d.cloneId === c.id), false, 'nor in completed')
  }
}

/**
 * LOAN-042 (WM-97, WM-273): at winter-window day 1 a club clone with a place at his owner and a less popular borrower reads the
 * loan's place and level by WM-97's idle rule in loanScore and loanJoinChance: with idle 0 (19 starts), idle 1 (0 starts) and
 * on his club's loan list (19 starts), his place at his owner counts × (1 − idle), 0 listed, and a negative level × (1 − 0.75 ×
 * idle); a listed clone reads idle 1 in loanScore's level while loanJoinChance reads his real idle.
 */
export function loan042(): void {
  const base = career(SEED, { kind: 'summer-window', day: 2 }), user = base.world.userClubId!
  rich(base.world, [user, ...ais(base.world)])
  const s = copy(base.world), w = s.world
  w.phase = { kind: 'winter-window', day: 1 }
  const d = s.derived, day = marketDay(w, d)
  let x: Clone | undefined, owner: ClubId | undefined, B: ClubId | undefined
  for (const A of ais(w)) {
    for (const c of Object.values(w.clones).filter((y) => y.clubId === A && eligible(w, y) && y.contract !== null && !y.contract.academy
      && y.joinedSeason !== w.season && !y.loan && !inTalks(w, y.id)).sort((a, b) => a.id - b.id)) {
      const k = ais(w).find((j) => j !== A && w.clubs[j].popularity < w.clubs[A].popularity)
      if (k !== undefined && placeAt(d, day, A, c) > 0 && ambitionZ(c) > -1) {
        w.clubs[k].popularity = Math.max(0, w.clubs[A].popularity - 50)
        x = c; owner = A; B = k; break
      }
    }
    if (x) break
  }
  assert.ok(x && owner !== undefined && B !== undefined, 'a club clone with a place at his owner and a less popular borrower')
  const age = ageOf(x, w.season), ownerPlace = placeAt(d, day, owner, x), there = placeAt(d, day, B, x)
  const z = ambitionZ(x), season = seasonTaste(w, x.id), talks = 0.25
  const past = moveParts(w, d, day, B, x, z).past
  const taste = WM97.tasteSeason * season + WM97.tasteTalks * talks
  const amb = (v: number) => WM97.weight * Math.min(2, Math.max(0, 1 + v))
  const raw = (v: number) => (amb(v) * WM273.levelW * (w.clubs[B!].popularity - w.clubs[owner!].popularity)) / WM97.levelPer
  assert.ok(raw(z) < 0 && raw(0) < 0, 'a negative loan level at the less popular borrower')
  const levelOf = (v: number, idle: number) => { const r = raw(v); return r < 0 ? r * (1 - WM97.idle.level * idle) : r }
  const placeOf = (v: number, idle: number, listed: boolean) => amb(v) * placeW(age) * (there - (listed ? 0 : ownerPlace * (1 - idle)))
  const scoreOf = (idle: number, listed: boolean) => placeOf(z, idle, listed) + levelOf(z, listed ? 1 : idle) + past + WM97.move + taste
  const chanceOf = (idle: number, listed: boolean) => {
    const sd = Math.sqrt(WM97.tasteSeason * WM97.tasteSeason + WM97.tasteTalks * WM97.tasteTalks)
    return phi((placeOf(0, idle, listed) + levelOf(0, listed ? 1 : idle) + past + WM97.move - WM273.refuseBelow) / sd)
  }
  const check = (starts: number, listed: boolean, idle: number, what: string) => {
    x!.seasonStats.starts = starts
    near(idleOf(w, x!), idle, `${what}: idle`)
    near(loanScore(w, d, day, B!, x!, season, talks, listed).score, scoreOf(idle, listed), `${what}: loanScore`)
    near(loanJoinChance(w, d, day, B!, x!, listed), chanceOf(idle, listed), `${what}: loanJoinChance`)
  }
  // idle 0, idle 1, and listed with real idle 0 (the level reads idle 1 in the score and in the chance)
  check(WM91.winterAfterMatchday, false, 0, 'idle 0')
  check(0, false, 1, 'idle 1')
  check(WM91.winterAfterMatchday, true, 0, 'listed')
}
