// Rows of WM-253; WM-89, WM-98, WM-109, WM-111, WM-113, WM-245: from the winter window to the season's last matchday a
// club may agree a pre-contract with another club's clone in his last season; he moves to it at the rollover with no fee. Run by
// pre-contract.test.ts and by specs/adapters/pre-contract.ts.
import assert from 'node:assert/strict'

import * as engine from '../src/index.ts'
import type {
  Clone, CloneCardView, ClubId, Command, EngineEvent, MarketNeed, Negotiation, NegotiationsView, NewspaperView, Session, SquadView, TransfersView, World,
} from '../src/index.ts'
import { copyOf, ok, refused, settle } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

// one namespace, so that on code without pre-contracts each row fails on its own rather than the module failing to link
const {
  WM18, WM34, WM39, WM41, WM91, WM97, WM98, WM99, WM108, WM110, WM253, ageOf, ambitionZ, assertViewShape, buildDerived, buildPackIndex, cloneScore, completeDeal, createCareer,
  demand, inTalks, joinChance, loansOut, marketDay, maxWage, newScan, openLoan, openNegotiation, pendingArrivals, preContractPeriod, preContractPick, preContractTime,
  preContractable, preContractCrowd, preContractEnded, releaseKeepsSquad, renewable, renewalPrompts, reservationWage, retireProbability, returnLoans, runQuery, saleCandidates, saleKeepsSquad, seasonTaste, negotiationDraws, slotValue,
  stream, talksAllow, renewalsDue, stepNegotiation, matchdayTalks, unsettled, lendClone,
} = engine
const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000
// the row's own seed g117; the board keeps the user (boardKeepsUser), so the sacking that moved it to g117-3 no longer ends the walk
const SEED = 'g117'
// PRC-009's own seed g117; the board keeps the user (boardKeepsUser) and its winter passes, so the re-pin to g117-4 no longer holds
// PRC-009 plays seed g117-1; seed g117's winter has every AI club's candidate below a clone of his role it keeps
const SEED_009 = 'g117-1'

const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} against ${b}`)
const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squad = (w: World, k: ClubId | null) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c)).sort((a, b) => a.id - b.id)
const ais = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const rich = (w: World, ks: readonly ClubId[]) => { for (const k of ks) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH }) }
const view = <T>(s: Session, q: Record<string, unknown>): T => {
  const v = runQuery(s, q as Parameters<typeof runQuery>[1])
  assertViewShape(v)
  return v as T
}
const NEED = (starterId: Clone['id']): MarketNeed => ({ kind: 'pre-contract', starterId })

// ---------- careers ----------

/** One move of the career: the next matchday played or the next window day, every other decision settled. */
function step(s: Session, keep: ReadonlySet<number> = new Set()): EngineEvent[] {
  settle(s, keep)
  return ok(s, { type: s.world.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
}
const copy = (w: World): Session => copyOf(pack, w, { boardKeepsUser: true })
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
const WINTER_1 = { kind: 'winter-window', day: 1 } as const
const atWinter = () => career(SEED, WINTER_1)

/** Clone `c` stays in the world through the end of season `season` (WM-36's retirement draw). */
const staysOn = (w: World, c: Clone, season = w.season) => stream(w.seed, 'retire', season, c.id).next() >= retireProbability(ageOf(c, season + 1), c.role, c.longevityShift)
/** The AI clubs' clones another club may approach now, settled, not retiring at the season's end; most valuable first. */
function expiring(w: World): Clone[] {
  return ais(w).flatMap((k) => squad(w, k))
    .filter((c) => preContractable(w, c) && !unsettled(w, c) && staysOn(w, c))
    .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
}
const last = (w: World): Negotiation => w.market!.negotiations[w.market!.negotiations.length - 1]
/** The clone's answer of `n` pinned to a yes at his ask: his score of the move 0 and his reservation wage 1, since both hold draws (WM-97). */
function yes(n: Negotiation): void {
  n.hidden.score = 0
  delete n.refusal
  n.hidden.reservationWageK = 1
}
/** The clone's answer of `n` pinned to a counter: a reservation wage no offer reaches. */
function counters(n: Negotiation): void {
  n.hidden.score = 0
  delete n.refusal
  n.hidden.reservationWageK = 1e9
}
/** G363 isolation: bars every AI club not already in pre-contract talks with `cloneId` from opening one in this test world. */
function barAiPreContracts(w: World, cloneId: Clone['id'], keep: readonly ClubId[] = []): void {
  const market = (w.market ??= { negotiations: [], nextNegotiationId: 1 })
  for (const k of ais(w)) {
    if (keep.includes(k) || market.negotiations.some((n) => n.kind === 'pre-contract' && n.buyerId === k && n.cloneId === cloneId)) continue
    market.negotiations.push({
      id: market.nextNegotiationId++, kind: 'pre-contract', buyerId: k, sellerId: null, cloneId, openedDay: 1, status: 'closed', end: 'deadline',
      stage: 'terms', turn: 'clone', fee: null, terms: null, hidden: { reservationK: null, reservationWageK: null, limitK: null, need: null },
    })
  }
}
/** G363 isolation: bars `c`'s club from renewing him in this window, as barAiPreContracts bars pre-contracts: a closed renewal with no endedDay bars the whole window (WM-98). */
function barRenewal(w: World, c: Clone): void {
  const market = (w.market ??= { negotiations: [], nextNegotiationId: 1 })
  if (market.negotiations.some((n) => n.kind === 'renewal' && n.buyerId === c.clubId && n.cloneId === c.id)) return
  market.negotiations.push({
    id: market.nextNegotiationId++, kind: 'renewal', buyerId: c.clubId!, sellerId: null, cloneId: c.id, openedDay: 1, status: 'closed', end: 'deadline',
    stage: 'terms', turn: 'clone', fee: null, terms: null, hidden: { reservationK: null, reservationWageK: null, limitK: null, need: null },
  })
}
/** G363: opens a pre-contract directly, with an explicit offer, and pins it to a chosen score and an acceptance. */
function openPre(s: Session, buyer: ClubId, c: Clone, day: number, wageK: number, years: number): Negotiation {
  openNegotiation(s, buyer, c.id, { wageK, years }, { limitK: null, need: NEED(c.id) }, undefined, day, true)
  const n = last(s.world)
  n.terms!.offerWageK = wageK
  n.terms!.offerYears = years
  return n
}
/** G363: pins a talk's score and reservation wage, so its answer and its choice among rivals are deterministic. */
function pin(n: Negotiation, score: number, reservationWageK = 1): void {
  n.hidden.score = score
  delete n.refusal
  n.hidden.reservationWageK = reservationWageK
}
const preTalks = (w: World, cloneId: Clone['id']): Negotiation[] =>
  (w.market?.negotiations ?? []).filter((n) => n.kind === 'pre-contract' && n.cloneId === cloneId)
/** Every open negotiation for `cloneId`, of any kind. */
const openTalks = (w: World, cloneId: Clone['id']): Negotiation[] =>
  (w.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.cloneId === cloneId)
/** An expiring AI clone meeting `pred`, with his club's renewal barred for the window. */
function expiringWhere(w: World, pred: (c: Clone) => boolean): Clone {
  const x = expiring(w).find(pred)
  assert.ok(x, 'an expiring AI clone meeting the row\'s condition')
  barRenewal(w, x)
  return x
}
/** Opens a purchase of `c` by `buyer` directly, for rows about other talks beside it. */
function openPurchase(s: Session, buyer: ClubId, c: Clone, feeK = c.marketValueK): Negotiation {
  openNegotiation(s, buyer, c.id, { feeK }, null, undefined, 1)
  return last(s.world)
}
/** Opens a loan of `c` by `borrower` directly, for rows about other talks beside it. */
function openBorrow(s: Session, borrower: ClubId, c: Clone, share: 50 | 0 | 25 | 75 | 100 = 50, day = 1): Negotiation {
  openLoan(s, borrower, c.id, share, null, day)
  return last(s.world)
}
/** An AI club's expiring clone whose club does not renew him on any window day the row advances (its renewal is barred for the window). */
function expiringNotRenewed(w: World, s: Session): Clone {
  const day = marketDay(w, s.derived)
  const due = (c: Clone) => renewalsDue(w, s.derived, c.clubId!, day, new Set()).some((x) => x.id === c.id)
  const all = expiring(w)
  const x = all.find((c) => c.joinedSeason !== w.season && !due(c)) ?? all.find((c) => !due(c)) ?? all[0]
  assert.ok(x, 'an AI club clone in his last season')
  barRenewal(w, x)
  return x
}
/** An AI club (not the clone's) with a free place in its squad (WM41.max places taken by its squad, pending arrivals and loans out). */
function roomFor(w: World, k: ClubId): boolean {
  return squad(w, k).length + pendingArrivals(w, k).length + loansOut(w, k).length < WM41.max
}
/** An AI club (not the clone's) with room in its squad for a pre-contract. */
function aiWithRoom(w: World, c: Clone): ClubId {
  return ais(w).find((k) => k !== c.clubId && roomFor(w, k))!
}

/**
 * The user's pre-contract of winter-window day 1 of season 1: an AI club's clone in his last season, offered twice his demand for
 * his preferred length, his answer pinned to a yes; the window day advanced. Kept with what each step showed.
 */
interface Signed {
  s: Session; x: Clone; seller: ClubId; user: ClubId; wageK: number; years: number; n: Negotiation
  opened: { kind: string; sellerId: number | null; stage: string; turn: string; offer: number | null; years: number | null; score: number | undefined; card: CloneCardView['preContract'] }
  after: { clubId: number | null; contract: Clone['contract']; news: World['news']; answers: World['answers'] }
}
let signed: Signed | null = null
function signedDeal(): Signed {
  if (signed) return signed
  const s = atWinter(), w = s.world, user = w.userClubId!
  rich(w, [user])
  const x = expiringNotRenewed(w, s)
  assert.ok(x, 'an AI club clone in his last season')
  const seller = x.clubId!, dem = demand(w, s.derived, x.id), wageK = 2 * dem.wageK, years = dem.years
  const card = view<CloneCardView>(s, { type: 'clone', cloneId: x.id }).preContract
  ok(s, { type: 'open-negotiation', cloneId: x.id, wageK, years, preContract: true })
  const n = last(w)
  const opened = { kind: n.kind, sellerId: n.sellerId, stage: n.stage, turn: n.turn, offer: n.terms!.offerWageK, years: n.terms!.offerYears, score: n.hidden.score, card }
  yes(n)
  barAiPreContracts(w, x.id)
  step(s, new Set([n.id]))
  assert.equal(n.status, 'open', 'a pre-contract waits two days before the clone answers')
  step(s, new Set([n.id]))
  signed = { s, x, seller, user, wageK, years, n, opened, after: { clubId: w.clones[x.id].clubId, contract: structuredClone(w.clones[x.id].contract), news: structuredClone(w.news), answers: structuredClone(w.answers) } }
  return signed
}
/** The signed deal carried over the rollover into summer-window day 1 of season 2, the season's other pending transfers left out. */
let rolled: { s: Session; feesOutK: number } | null = null
function rolledDeal() {
  if (rolled) return rolled
  const d = signedDeal(), s = copy(d.s.world), w = s.world
  w.pendingTransfers = w.pendingTransfers!.filter((p) => p.cloneId === d.x.id)
  w.phase = { kind: 'matchday', next: WM34.matchdays } as World['phase']
  delete w.market
  step(s)
  ok(s, { type: 'continue' })
  while (w.phase.kind === 'season-end') ok(s, { type: 'auto-draft-youth' })
  assert.deepEqual([w.phase, w.season], [{ kind: 'summer-window', day: 1 }, 2])
  rolled = { s, feesOutK: w.clubs[d.user].finance.season.feesOutK }
  return rolled
}

/**
 * PRC-001 (WM-253, WM-245, WM-89): the user's pre-contract on winter-window day 1 is personal terms with the clone alone; his yes
 * on day 2 is a pending transfer with no fee for the next summer window: he stays at his club; at the rollover he signs for the
 * user on the agreed wage for the agreed length from season 2, and no fee moves.
 */
export function prc001(): void {
  const d = signedDeal(), w = d.s.world
  assert.deepEqual(d.opened.card, { demandWageK: demand(atWinter().world, atWinter().derived, d.x.id).wageK, demandYears: d.years }, 'the card offers the pre-contract at his demand')
  assert.deepEqual([d.opened.kind, d.opened.sellerId, d.opened.stage, d.opened.turn, d.opened.offer, d.opened.years], ['pre-contract', null, 'terms', 'clone', d.wageK, d.years])
  assert.equal(typeof d.opened.score, 'number', 'the clone scored the move as the talks opened')
  assert.deepEqual([d.n.status, d.n.end], ['completed', null])
  assert.deepEqual([d.after.clubId, d.after.contract!.untilSeason], [d.seller, 1], 'he stays at his club on his contract')
  assert.deepEqual(w.pendingTransfers!.find((p) => p.cloneId === d.x.id), {
    cloneId: d.x.id, buyerId: d.user, sellerId: d.seller, feeK: 0, wageK: d.wageK, years: d.years, agreedSeason: 1, agreedMatchday: WM91.winterAfterMatchday,
    window: 'summer', season: 2, bidders: 1, preContract: true,
  })
  assert.equal(inTalks(w, d.x.id), true, 'a pre-contracted clone is in no other talks')
  // the winter window opens no pending pre-contract: it waits for the rollover
  const r = rolledDeal(), rw = r.s.world, x = rw.clones[d.x.id]
  assert.equal(x.clubId, d.user)
  assert.deepEqual(x.contract, { wageK: d.wageK, untilSeason: 2 + d.years - 1, academy: false })
  assert.equal(x.joinedSeason, 2)
  assert.equal(r.feesOutK, 0, 'no fee for the move')
  assert.equal(rw.pendingTransfers, undefined)
}

/**
 * PRC-002 (WM-98, WM-253, WM-111): before the clone signs another club's pre-contract his club renews him, also while those talks
 * are open, and a renewal agreed first ends them `renewed`; a pre-contract agreed first ends his club's renewal `signed-elsewhere`;
 * after he signs he is not renewed, bought, force-sold or released.
 */
export function prc002(): void {
  const base = atWinter(), w0 = base.world, user = w0.userClubId!
  const mine = squad(w0, user).filter((c) => c.contract && !c.contract.academy && !unsettled(w0, c) && staysOn(w0, c))
    .sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
  const u0 = mine[Math.floor(mine.length / 2)]
  const k = ais(w0).find((j) => squad(w0, j).length < 30)!
  /** A copy with the user's clone `u` in his last season and club `k`'s pre-contract with him open, its clone's answer `pin`. */
  const setup = (pin: (n: Negotiation) => void) => {
    const s = copy(w0), w = s.world, u = w.clones[u0.id]
    rich(w, [user, k])
    u.contract!.untilSeason = w.season
    delete u.contract!.renewalWageK
    openNegotiation(s, k, u.id, null, { limitK: null, need: NEED(u.id) }, undefined, 1, true)
    const pre = last(w)
    barAiPreContracts(w, u.id)
    pin(pre)
    assert.deepEqual([pre.kind, pre.buyerId, pre.sellerId], ['pre-contract', k, null])
    assert.ok(renewable(w, user).some((c) => c.id === u.id), 'his renewal may open beside the pre-contract talks')
    assert.ok(renewalPrompts(s, u.id).length === 1)
    const dem = demand(w, s.derived, u.id)
    ok(s, { type: 'open-negotiation', cloneId: u.id, wageK: 2 * dem.wageK, years: dem.years })
    const ren = last(w)
    assert.equal(ren.kind, 'renewal')
    return { s, w, u, pre, ren, dem }
  }

  // the renewal agreed first ends the pre-contract talks
  const a = setup(counters)
  yes(a.ren)
  step(a.s, new Set([a.pre.id, a.ren.id]))
  assert.deepEqual([a.ren.status, a.pre.status, a.pre.end], ['completed', 'closed', 'renewed'])
  assert.deepEqual([a.u.contract!.untilSeason, a.u.contract!.renewalWageK], [1 + a.dem.years, 2 * a.dem.wageK])
  assert.equal((a.w.pendingTransfers ?? []).some((p) => p.cloneId === a.u.id), false)

  // the pre-contract agreed first ends the renewal; after it nothing moves him but the rollover
  const b = setup(yes)
  counters(b.ren)
  step(b.s, new Set([b.pre.id, b.ren.id]))
  assert.equal(b.pre.status, 'open', 'the pre-contract waits two days')
  assert.deepEqual([b.ren.status, b.ren.turn], ['open', 'buyer'])
  ok(b.s, { type: 'counter', negotiationId: b.ren.id, wageK: 2 * b.dem.wageK + 1, years: b.dem.years })
  step(b.s, new Set([b.pre.id, b.ren.id]))
  assert.deepEqual([b.pre.status, b.ren.status, b.ren.end], ['completed', 'closed', 'signed-elsewhere'])
  const p = b.w.pendingTransfers!.find((t) => t.cloneId === b.u.id)!
  assert.deepEqual([p.buyerId, p.sellerId, p.feeK, p.preContract, p.window, p.season], [k, user, 0, true, 'summer', 2])
  assert.equal(b.u.contract!.untilSeason, 1)
  assert.equal(renewable(b.w, user).some((c) => c.id === b.u.id), false)
  assert.equal(renewalPrompts(b.s, b.u.id).length, 0)
  refused(b.s, { type: 'open-negotiation', cloneId: b.u.id, wageK: 3 * b.dem.wageK, years: 2 }, 'clone-in-talks')
  refused(b.s, { type: 'release-clone', cloneId: b.u.id }, 'release-not-allowed')
  assert.equal(saleCandidates(b.s, user).some((c) => c.id === b.u.id), false, 'the Accord does not sell him')
  b.u.listed = true
  const day = marketDay(b.w, b.s.derived)
  assert.equal(preContractable(b.w, b.u), false, 'no other club approaches him')
  for (const j of ais(b.w)) assert.notEqual(preContractPick(b.w, b.s.derived, j, day, newScan(b.w), 0, (x) => preContractable(b.w, x), () => false)?.x.id, b.u.id)
}

/** The rest of season 1 from winter-window day 1, every reply walked away from, with each AI pre-contract as it opened. */
interface Season { w: World; opened: { n: Negotiation; at: World['phase']; demandWageK: number }[] }
let season: Season | null = null
function restOfSeason(): Season {
  if (season) return season
  const s = atWinter(), w = s.world, user = w.userClubId!
  const opened: Season['opened'] = [], seen = new Set<number>()
  while (w.season === 1 && w.phase.kind !== 'season-end') {
    const at = structuredClone(w.phase)
    step(s)
    for (const n of w.market?.negotiations ?? []) {
      if (n.kind !== 'pre-contract' || seen.has(n.id) || n.buyerId === user) continue
      seen.add(n.id)
      opened.push({ n: structuredClone(n), at, demandWageK: n.terms!.demandWageK })
    }
  }
  season = { w, opened }
  return season
}

/**
 * PRC-003 (WM-253): the AI clubs make pre-contracts: on the winter window's days before the deadline day and on matchdays 20–37
 * when the club's id + m is a multiple of 4, one at a time, for next season's lineup, at WM-110's first wage offer; each agreed
 * one is a pre-contract item and a pending transfer with no fee for the next summer.
 */
export function prc003(): void {
  const { w, opened } = restOfSeason()
  assert.ok(opened.length > 0, 'the AI clubs opened pre-contracts')
  for (const { n, at, demandWageK } of opened) {
    if (at.kind === 'winter-window') assert.ok(n.openedDay === at.day && at.day < WM91.winter, `opened on day ${n.openedDay}`)
    else {
      assert.equal(at.kind, 'matchday')
      const m = (at as { next: number }).next
      assert.ok(m >= WM253.fromMatchday && m < WM34.matchdays && n.openedDay === m, `opened on matchday ${m}`)
      assert.equal((n.buyerId + m) % WM253.matchdayEvery, 0, 'on the club\'s turn')
    }
    assert.equal(n.hidden.need?.kind, 'pre-contract')
    assert.deepEqual([n.sellerId, n.stage], [null, 'terms'])
    assert.equal(n.terms!.offerWageK, Math.max(WM99.wage.min, Math.floor(WM110.firstWage * demandWageK)), 'WM-110\'s first wage offer')
    assert.equal(n.terms!.offerYears, n.terms!.demandYears)
  }
  const items = (w.news ?? []).filter((i) => i.kind === 'pre-contract' && i.season === 1)
  assert.ok(items.some((i) => i.toClubId !== w.userClubId && i.fromClubId !== w.userClubId), 'an AI–AI pre-contract agreed')
  for (const i of items) {
    assert.ok(i.window === 'winter' || (i.window === 'season' && i.day > WM91.winterAfterMatchday), `${i.window} ${i.day}`)
    assert.deepEqual([i.feeK, i.joins], [0, { window: 'summer', season: 2 }])
    const p = (w.pendingTransfers ?? []).find((t) => t.cloneId === i.cloneId)
    assert.ok(p && p.preContract && p.feeK === 0 && p.buyerId === i.toClubId && p.sellerId === i.fromClubId, `the pending pre-contract of ${i.cloneId}`)
  }
}

/**
 * PRC-004 (WM-253, WM-39, WM-245): no club approaches a clone on a youth agreement or under the eligible age, a clone with a
 * pending transfer or in a deal waiting for a place or the seller's replacement, a clone not in his last season, the user's own
 * clone, or a clone whose pre-contract with the club ended in this period; the user's command is refused with the reason and
 * the AI pick never takes him.
 */
export function prc004(): void {
  const s = atWinter(), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  const [x, y, z, v] = expiring(w)
  const offer = (c: Clone): Command => ({ type: 'open-negotiation', cloneId: c.id, wageK: 100, years: 2, preContract: true })
  // a youth agreement, and a clone under the eligible age
  const young = Object.values(w.clones).find((c) => c.clubId !== null && c.clubId !== user && !eligible(w, c))!
  refused(s, offer(young), 'academy')
  const academy = structuredClone(x.contract!)
  x.contract!.academy = true
  refused(s, offer(x), 'academy')
  assert.equal(preContractable(w, x), false)
  x.contract = academy
  // a pending transfer, and another club's purchase talks waiting for the seller's replacement
  ;(w.pendingTransfers ??= []).push({ cloneId: y.id, buyerId: ais(w).find((k) => k !== y.clubId)!, sellerId: y.clubId!, feeK: 10, wageK: 10, years: 1, agreedSeason: 1, agreedMatchday: 19, window: 'summer', season: 2, bidders: 1 })
  refused(s, offer(y), 'clone-in-talks')
  const purchase = openPurchase(s, ais(w).find((k) => k !== z.clubId)!, z)
  purchase.waiting = { wageK: 10, years: 2 }
  refused(s, offer(z), 'clone-in-talks')
  // a contract beyond the season, a renewal agreed, a free agent, the user's own clone
  const later = squad(w, ais(w)[0]).find((c) => c.contract && !c.contract.academy && c.contract.untilSeason > w.season)!
  refused(s, offer(later), 'not-expiring')
  const free = Object.values(w.clones).find((c) => c.clubId === null && eligible(w, c))
  if (free) refused(s, offer(free), 'not-expiring')
  refused(s, offer(squad(w, user)[0]), 'own-clone')
  // the user's talks, countered on the next day and walked away from: not again in this period (the first of v and the clones
  // after him whose club does not renew him that day, since a renewal ends the talks)
  const talked = (c: Clone): Session | null => {
    const e = atWinter()
    rich(e.world, [user])
    ok(e, offer(c))
    const id = last(e.world).id
    counters(last(e.world))
    barAiPreContracts(e.world, c.id)
    step(e, new Set([id]))
    let back = e.world.market!.negotiations.find((n) => n.id === id)!
    if (back.status !== 'open') return assert.equal(back.end, 'renewed'), null
    if (back.turn !== 'buyer') step(e, new Set([id]))
    back = e.world.market!.negotiations.find((n) => n.id === id)!
    if (back.status !== 'open') return assert.equal(back.end, 'renewed'), null
    assert.equal(back.turn, 'buyer')
    ok(e, { type: 'walk-away', negotiationId: id })
    return e
  }
  let ev: Clone | undefined, e: Session | null = null
  for (const c of expiring(w).slice(expiring(w).indexOf(v))) if ((e = talked(c))) { ev = c; break }
  assert.ok(ev && e, 'a clone whose club does not renew him on day 2')
  refused(e, offer(ev), 'pre-contract-ended')
  assert.equal(view<CloneCardView>(e, { type: 'clone', cloneId: ev.id }).preContract, null)
  // WM-99: the wage and the length, then below 0
  const fresh = expiring(w).find((c) => preContractable(w, c) && c.id !== v.id)!
  refused(s, { ...offer(fresh), wageK: 0 }, 'invalid-amount')
  refused(s, { ...offer(fresh), years: 6 }, 'invalid-length')
  w.clubs[user].finance.budgetK = -1
  refused(s, offer(fresh), 'budget-negative')
  // the AI pick: none of them
  const day = marketDay(w, s.derived), banned = new Set([young.id, y.id, z.id])
  x.contract!.academy = true
  banned.add(x.id)
  for (const k of ais(w)) {
    const pick = preContractPick(w, s.derived, k, day, newScan(w), 0, (c) => preContractable(w, c), () => false)
    assert.ok(!pick || !banned.has(pick.x.id), `club ${k} picked ${pick?.x.id}`)
  }
}

/**
 * PRC-005 (WM-253): outside the winter window and the matchdays from 20 no club approaches anyone: the user's command is refused
 * `pre-contract-closed` (`window-closed` after the season's last matchday), the card offers none, and the AI clubs open none.
 */
export function prc005(): void {
  const md = career(SEED, { kind: 'matchday', next: WM91.winterAfterMatchday }), w = md.world, user = w.userClubId!
  rich(w, [user])
  const x = expiring(w)[0]
  const offer: Command = { type: 'open-negotiation', cloneId: x.id, wageK: 100, years: 2, preContract: true }
  assert.equal(preContractPeriod(w), false)
  refused(md, offer, 'pre-contract-closed')
  assert.equal(view<CloneCardView>(md, { type: 'clone', cloneId: x.id }).preContract, null)
  w.phase = { kind: 'summer-window', day: 5 }
  refused(md, offer, 'pre-contract-closed')
  assert.equal(view<CloneCardView>(md, { type: 'clone', cloneId: x.id }).preContract, null)
  for (const [phase, inside] of [[{ kind: 'winter-window', day: 10 }, true], [{ kind: 'matchday', next: 20 }, true], [{ kind: 'matchday', next: 38 }, true], [{ kind: 'matchday', next: 1 }, false]] as const) {
    w.phase = phase as World['phase']
    assert.equal(preContractPeriod(w), inside, JSON.stringify(phase))
  }
  const win = atWinter()
  assert.notEqual(view<CloneCardView>(win, { type: 'clone', cloneId: x.id }).preContract, null, 'the card offers it in the winter window')
  // the AI clubs opened none before the winter window, and none on its deadline day
  const all = restOfSeason().w.news ?? []
  assert.equal(all.some((i) => i.kind === 'pre-contract' && (i.window === 'summer' || (i.window === 'season' && i.day <= WM91.winterAfterMatchday))), false)
  assert.equal(restOfSeason().opened.some((o) => o.at.kind === 'winter-window' && o.at.day === WM91.winter), false)
  const before = career(SEED, { kind: 'matchday', next: WM91.winterAfterMatchday }).world
  assert.equal((before.news ?? []).some((i) => i.kind === 'pre-contract'), false)
  // after the last matchday
  const end = copy(restOfSeason().w)
  assert.equal(end.world.phase.kind, 'season-end')
  refused(end, offer, 'window-closed')
}

/**
 * PRC-006 (WM-113, WM-253): the move is in the news: a pre-contract item as he signs (the window and day, his club, the buyer, no
 * fee, the wage, the length and the summer he joins in), the user's answer, the newspaper's deals, the transfers view, and at the
 * rollover a free-agent item from his club with no fee.
 */
export function prc006(): void {
  const d = signedDeal()
  const item = d.after.news!.find((i) => i.kind === 'pre-contract' && i.cloneId === d.x.id)
  assert.deepEqual(item, {
    season: 1, window: 'winter', day: 3, kind: 'pre-contract', cloneId: d.x.id, fromClubId: d.seller, toClubId: d.user, feeK: 0, wageK: d.wageK, years: d.years,
    name: null, joins: { window: 'summer', season: 2 },
  })
  const answer = d.after.answers!.find((a) => a.negotiationId === d.n.id)
  assert.deepEqual(answer, {
    season: 1, page: 'winter-3', negotiationId: d.n.id, kind: 'pre-contract', cloneId: d.x.id, sellerId: d.seller, answer: 'completed', end: null, feeK: 0,
    joins: { window: 'summer', season: 2 },
  })
  const s = d.s
  const paper = view<NewspaperView>(s, { type: 'newspaper' })
  assert.ok(paper.answers.some((a) => a.kind === 'pre-contract' && a.cloneId === d.x.id && a.answer === 'completed'))
  const t1 = view<TransfersView>(s, { type: 'transfers', season: 1 })
  assert.deepEqual(t1.items.filter((i) => i.cloneId === d.x.id && i.kind === 'pre-contract').map((i) => [i.kind, i.fromClubId, i.toClubId, i.feeK, i.joins]),
    [['pre-contract', d.seller, d.user, 0, { window: 'summer', season: 2 }]])
  // another club's pre-contract is among the newspaper's deals
  const other = restOfSeason().w.news!.find((i) => i.kind === 'pre-contract' && i.toClubId !== d.user && i.fromClubId !== d.user)!
  const s2 = copy(restOfSeason().w)
  s2.world.phase = { kind: 'matchday', next: 38 }
  s2.world.news = s2.world.news!.filter((i) => i.kind === 'pre-contract' && i.cloneId === other.cloneId)
  assert.ok(view<NewspaperView>(s2, { type: 'newspaper' }).deals.some((x) => x.kind === 'pre-contract' && x.cloneId === other.cloneId))
  // the rollover's move
  const r = rolledDeal()
  const moved = r.s.world.news!.filter((i) => i.season === 2 && i.cloneId === d.x.id)
  assert.deepEqual(moved, [{ season: 2, window: 'rollover', day: 0, kind: 'free-agent', cloneId: d.x.id, fromClubId: d.seller, toClubId: d.user, feeK: 0, wageK: d.wageK, years: d.years, name: null }])
  const t2 = view<TransfersView>(r.s, { type: 'transfers', season: 2 })
  assert.ok(t2.items.some((i) => i.kind === 'free-agent' && i.cloneId === d.x.id && i.fromClubId === d.seller && i.toClubId === d.user && i.feeK === 0))
}

/**
 * PRC-007 (WM-253, WM-97): the clone scores a pre-contract as WM-97's move plus the time term timeMax × (m − 19) / 19, 0 in the
 * winter window and 0.5 × 11/19 on matchday 30; his reservation wage moves × floorFactor(age, z) × clamp(1 − 0.1 × score, 0.85,
 * 1.2), floorFactor from the age cut and no place; a club's chance that he joins adds the same term.
 */
export function prc007(): void {
  for (const [phase, time] of [[WINTER_1, 0], [{ kind: 'matchday', next: 30 }, WM253.timeMax * 11 / 19], [{ kind: 'matchday', next: 38 }, WM253.timeMax]] as const) {
    const s = atWinter(), w = s.world, user = w.userClubId!
    w.phase = phase as World['phase']
    near(preContractTime(w), time, JSON.stringify(phase))
    rich(w, [user])
    // the day the talks read, the session's memo with its managers (negotiation.ts's memoOf); without them the clubs' lineups differ
    const x = expiring(w)[0], day = marketDay(w, s.derived, s.harness?.userAi === true, engine.managersOf(w, s.pack), s.exPlayers)
    const draws = negotiationDraws(w, user, x.id)
    const base = cloneScore(w, s.derived, day, user, x, seasonTaste(w, x.id), draws.t).score
    openNegotiation(s, user, x.id, { wageK: 100, years: 2 }, null, undefined, 1, true)
    const n = last(w), score = base + time
    near(n.hidden.score!, score, 'the score')
    const dem = demand(w, s.derived, x.id)
    const floor = engine.floorFactor(ageOf(x, w.season), ambitionZ(x), null)
    near(n.hidden.reservationWageK!, reservationWage(dem.wageK, draws.u) * floor * Math.min(WM97.rwMax, Math.max(WM97.rwMin, 1 - WM97.rwPer * score)), 'the reservation wage')
    assert.equal(n.refusal !== undefined, score < WM97.refuseBelow)
    assert.ok(joinChance(w, s.derived, day, user, x, time) >= joinChance(w, s.derived, day, user, x), 'the chance rises with the term')
  }
}

/**
 * PRC-008 (WM-253, WM-245): the views: the card's pre-contract demand; another club's clone in a third club's pre-contract
 * talks barred `signing` with no rival bid counted; the user's pre-contracted departure and arrival in the squad view with no fee
 * and next summer's window; the completed talks' joins in the negotiations view.
 */
export function prc008(): void {
  const d = signedDeal(), s = copy(d.s.world), w = s.world, user = d.user
  const arrival = view<SquadView>(s, { type: 'squad', clubId: user }).arrivals.find((a) => a.row.cloneId === d.x.id)!
  assert.deepEqual({ ...arrival, row: arrival.row.cloneId }, { row: d.x.id, clubId: d.seller, window: 'summer', season: 2, feeK: 0, wageK: d.wageK, years: d.years, nextSeason: false })
  const dep = view<SquadView>(s, { type: 'squad', clubId: d.seller }).departures.find((p) => p.cloneId === d.x.id)!
  assert.deepEqual(dep, { cloneId: d.x.id, clubId: user, window: 'summer', season: 2, feeK: 0, wageK: d.wageK, years: d.years, nextSeason: false })
  assert.deepEqual(view<CloneCardView>(s, { type: 'clone', cloneId: d.x.id }).pending, { direction: 'in', window: 'summer', season: 2, clubId: d.seller, nextSeason: false })
  const negs = view<NegotiationsView>(s, { type: 'negotiations' })
  const ended = negs.ended.find((n) => n.negotiationId === d.n.id)!
  assert.deepEqual([ended.kind, ended.status, ended.joins], ['pre-contract', 'completed', { window: 'summer', season: 2 }])
  // a third club's pre-contract talks with another clone: a bar, no rival bid
  const y = expiring(w).find((c) => c.id !== d.x.id && c.joinedSeason !== w.season && preContractable(w, c))!
  const k = ais(w).find((j) => j !== y.clubId)!
  openNegotiation(s, k, y.id, null, { limitK: null, need: NEED(y.id) }, undefined, 2, true)
  const card = view<CloneCardView>(s, { type: 'clone', cloneId: y.id })
  assert.deepEqual(card.talks, { others: 1, agreed: false, bar: null, nextSeason: false })
  const yDemand = demand(w, s.derived, y.id)
  assert.deepEqual(card.preContract, { demandWageK: yDemand.wageK, demandYears: yDemand.years })
}


/**
 * PRC-010 (WM-253, WM-92, WM-97, WM-113): several clubs hold pre-contract talks with one expiring clone; the clone answers
 * them together on the third day, takes the highest agreed score and closes the others chose-other with their news item; the
 * views name the rivals.
 */
export function prc010(): void {
  const s = atWinter(), w = s.world, user = w.userClubId!
  const x = expiringNotRenewed(w, s)
  const [ai1, ai2] = ais(w).filter((k) => k !== x.clubId && roomFor(w, k))
  rich(w, [user, ai1, ai2])
  for (const k of ais(w)) if (k !== ai1 && k !== ai2 && k !== x.clubId) w.clubs[k].finance.budgetK = -1
  const dem = demand(w, s.derived, x.id), wageK = 2 * dem.wageK, years = dem.years
  const a1 = openPre(s, ai1, x, 1, wageK, years), a2 = openPre(s, ai2, x, 1, wageK, years)
  pin(a1, 1); pin(a2, 0)
  barAiPreContracts(w, x.id)
  ok(s, { type: 'open-negotiation', cloneId: x.id, wageK, years, preContract: true })
  const mine = last(w)
  pin(mine, 2)
  const ids = new Set([a1.id, a2.id, mine.id])
  step(s, ids)
  assert.deepEqual([a1.status, a2.status, mine.status], ['open', 'open', 'open'])
  assert.ok([a1, a2, mine].every((n) => n.turn === 'clone'))
  assert.equal(w.phase.kind === 'winter-window' && w.phase.day, 2)
  assert.equal((w.news ?? []).some((i) => i.kind === 'pre-contract' && i.cloneId === x.id), false, 'nobody signs on day 2')
  const neg = view<NegotiationsView>(s, { type: 'negotiations' }).items.find((n) => n.negotiationId === mine.id)!
  assert.deepEqual([neg.otherBids, neg.otherAgreed, neg.talking], [2, false, 3], 'the talks name the rivals')
  const card = view<CloneCardView>(s, { type: 'clone', cloneId: x.id })
  assert.deepEqual(card.talks, { others: 2, agreed: false, bar: null, nextSeason: false })
  assert.equal(card.preContract, null, 'the user already holds a pre-contract talk with him')
  step(s, ids)
  assert.deepEqual([mine.status, a1.status, a1.end, a2.status, a2.end], ['completed', 'closed', 'chose-other', 'closed', 'chose-other'])
  assert.equal(w.phase.kind === 'winter-window' && w.phase.day, 3)
  const pending = w.pendingTransfers!.filter((p) => p.cloneId === x.id)
  assert.deepEqual(pending.map((p) => [p.buyerId, p.sellerId, p.feeK, p.preContract, p.window, p.season, p.wageK, p.years]), [[user, x.clubId, 0, true, 'summer', 2, wageK, years]])
  const chose = (w.news ?? []).filter((i) => i.kind === 'chose-other' && i.cloneId === x.id)
  assert.deepEqual(chose, [
    { season: 1, window: 'winter', day: 3, kind: 'chose-other', cloneId: x.id, fromClubId: ai1, toClubId: user, feeK: 0, wageK: 0, years: 0, name: null },
    { season: 1, window: 'winter', day: 3, kind: 'chose-other', cloneId: x.id, fromClubId: ai2, toClubId: user, feeK: 0, wageK: 0, years: 0, name: null },
  ])
  const answer = w.answers!.find((a) => a.negotiationId === mine.id)!
  assert.deepEqual(answer, {
    season: 1, page: 'winter-3', negotiationId: mine.id, kind: 'pre-contract', cloneId: x.id, sellerId: x.clubId, answer: 'completed', end: null, feeK: 0,
    joins: { window: 'summer', season: 2 },
  })
}

/**
 * PRC-011 (WM-253, WM-92): three AI clubs' pre-contract talks bar a fourth AI club and the same club's second talk; the user's
 * club is held back by no other club and is not counted in the AI clubs' three; the AI pick does not take him.
 */
export function prc011(): void {
  const s = atWinter(), w = s.world, user = w.userClubId!
  const x = expiringNotRenewed(w, s)
  const [ai1, ai2, ai3, k4] = ais(w).filter((k) => k !== x.clubId)
  rich(w, [user, ai1, ai2, ai3, k4])
  for (const k of ais(w)) if (k !== ai1 && k !== ai2 && k !== ai3 && k !== k4 && k !== x.clubId) w.clubs[k].finance.budgetK = -1
  const dem = demand(w, s.derived, x.id), wageK = 2 * dem.wageK, years = dem.years
  const a = openPre(s, ai1, x, 1, wageK, years), b = openPre(s, ai2, x, 1, wageK, years), c = openPre(s, ai3, x, 1, wageK, years)
  pin(a, 2); pin(b, 1); pin(c, 0)
  barAiPreContracts(w, x.id)
  assert.equal(preContractable(w, x), true, 'rivals leave the clone open to pre-contracts')
  const open1 = preTalks(w, x.id)
  assert.equal(talksAllow(open1, k4, 'pre-contract', false, () => true), false, 'three AI clubs bar a fourth')
  assert.equal(talksAllow(open1, ai1, 'pre-contract', false, () => true), false, 'a club holds one pre-contract with him')
  assert.equal(talksAllow(open1, user, 'pre-contract', true), true, 'the user is held back by no other club')
  ok(s, { type: 'open-negotiation', cloneId: x.id, wageK, years, preContract: true })
  const mine = last(w)
  pin(mine, 0)
  const all = preTalks(w, x.id)
  assert.equal(talksAllow(all, k4, 'pre-contract', false, (k) => k !== user), false, 'the user is not counted in the AI cap')
  assert.equal(talksAllow(all, user, 'pre-contract', true), false, 'the user holds one pre-contract with him')
  refused(s, { type: 'open-negotiation', cloneId: x.id, wageK, years, preContract: true }, 'clone-in-talks')
  const day = marketDay(w, s.derived), scan = newScan(w)
  const pick = preContractPick(w, s.derived, k4, day, scan, preContractTime(w), (clone) => preContractable(w, clone, scan.bids.get(clone.id) ?? []), () => false)
  assert.notEqual(pick?.x.id, x.id, 'the fourth AI club does not pick him')
  const twoAiAndUser = all.filter((n) => n.buyerId === ai1 || n.buyerId === ai2 || n.buyerId === user)
  assert.equal(talksAllow(twoAiAndUser, ai3, 'pre-contract', false, (k) => k !== user), true, 'the user does not count among the three AI clubs')
}

/**
 * PRC-012 (WM-253, WM-97): the clone signs no sooner than two days after the first still-open pre-contract opened, or one
 * matchday later; the wait restarts after a walk-away; the deadline day and the last matchday answer at once; a refusal may
 * end the talks at once.
 */
export function prc012(): void {
  // a rival opens on day 2 while the user's day-1 talk is still open: both answer on day 3
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    const x = expiringNotRenewed(w, s), ai = aiWithRoom(w, x)
    rich(w, [user]); w.clubs[ai].finance.budgetK = -1
    for (const k of ais(w)) if (k !== ai && k !== x.clubId) w.clubs[k].finance.budgetK = -1
    const dem = demand(w, s.derived, x.id), wageK = 2 * dem.wageK, years = dem.years
    openNegotiation(s, user, x.id, { wageK, years }, null, undefined, 1, true)
    const mine = last(w); pin(mine, 2)
    barAiPreContracts(w, x.id, [ai])
    step(s, new Set([mine.id]))
    assert.deepEqual([mine.status, mine.turn, w.phase.kind === 'winter-window' && w.phase.day], ['open', 'clone', 2])
    assert.equal((w.news ?? []).some((i) => i.kind === 'pre-contract' && i.cloneId === x.id), false)
    w.clubs[ai].finance.budgetK = RICH
    const rival = openPre(s, ai, x, 2, wageK, years); pin(rival, 1)
    step(s, new Set([mine.id, rival.id]))
    assert.deepEqual([mine.status, rival.status, rival.end, w.phase.kind === 'winter-window' && w.phase.day], ['completed', 'closed', 'chose-other', 3])
  }
  // a walk-away leaves no open talk: the first still-open one, opened on day 2, waits two days
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    const x = expiringNotRenewed(w, s), ai = aiWithRoom(w, x)
    rich(w, [user]); w.clubs[ai].finance.budgetK = -1
    for (const k of ais(w)) if (k !== ai && k !== x.clubId) w.clubs[k].finance.budgetK = -1
    const dem = demand(w, s.derived, x.id), wageK = 2 * dem.wageK, years = dem.years
    openNegotiation(s, user, x.id, { wageK, years }, null, undefined, 1, true)
    const mine = last(w); pin(mine, 0)
    barAiPreContracts(w, x.id, [ai])
    step(s, new Set([mine.id]))
    ok(s, { type: 'walk-away', negotiationId: mine.id })
    assert.deepEqual([mine.status, mine.end], ['closed', 'walked-away'])
    w.clubs[ai].finance.budgetK = RICH
    const rival = openPre(s, ai, x, 2, wageK, years); pin(rival, 1)
    step(s, new Set([rival.id]))
    assert.deepEqual([rival.status, w.phase.kind === 'winter-window' && w.phase.day], ['open', 3])
    step(s, new Set([rival.id]))
    assert.deepEqual([rival.status, w.phase.kind === 'winter-window' && w.phase.day], ['completed', 4])
  }
  // the winter window's deadline day answers at once
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    const x = expiringNotRenewed(w, s), dem = demand(w, s.derived, x.id)
    rich(w, [user])
    w.phase = { kind: 'winter-window', day: WM91.winter }
    openNegotiation(s, user, x.id, { wageK: 2 * dem.wageK, years: dem.years }, null, undefined, WM91.winter, true)
    const n = last(w); pin(n, 1)
    stepNegotiation(s, n, true, WM91.winter, marketDay(w, s.derived))
    assert.deepEqual([n.status, w.phase.kind === 'winter-window' && w.phase.day], ['completed', WM91.winter])
    assert.ok((w.news ?? []).some((i) => i.kind === 'pre-contract' && i.cloneId === x.id && i.day === WM91.winter))
  }
  // matchday m -> m+1, and the last matchday at once
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    const x = expiringNotRenewed(w, s), dem = demand(w, s.derived, x.id)
    rich(w, [user]); for (const k of ais(w)) w.clubs[k].finance.budgetK = -1
    w.phase = { kind: 'matchday', next: 20 }
    openNegotiation(s, user, x.id, { wageK: 2 * dem.wageK, years: dem.years }, null, undefined, 20, true)
    const n = last(w); pin(n, 1)
    matchdayTalks(s, 20, false)
    assert.deepEqual([n.status, n.turn], ['open', 'clone'])
    w.phase = { kind: 'matchday', next: 21 }
    matchdayTalks(s, 21, false)
    assert.equal(n.status, 'completed')
    assert.equal(w.pendingTransfers!.find((p) => p.cloneId === x.id)!.agreedMatchday, 21)
  }
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    const x = expiringNotRenewed(w, s), dem = demand(w, s.derived, x.id)
    rich(w, [user]); for (const k of ais(w)) w.clubs[k].finance.budgetK = -1
    w.phase = { kind: 'matchday', next: WM34.matchdays }
    openNegotiation(s, user, x.id, { wageK: 2 * dem.wageK, years: dem.years }, null, undefined, WM34.matchdays, true)
    const n = last(w); pin(n, 1)
    matchdayTalks(s, WM34.matchdays, true)
    assert.equal(n.status, 'completed')
    assert.equal(w.pendingTransfers!.find((p) => p.cloneId === x.id)!.agreedMatchday, WM34.matchdays)
  }
  // a refusal may end a pre-contract at once, before the two days pass
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    const x = expiringNotRenewed(w, s), dem = demand(w, s.derived, x.id)
    rich(w, [user])
    openNegotiation(s, user, x.id, { wageK: 2 * dem.wageK, years: dem.years }, null, undefined, 1, true)
    const n = last(w); n.hidden.score = -2; n.refusal = 'stay'; n.hidden.reservationWageK = 1
    stepNegotiation(s, n, false, 2, marketDay(w, s.derived))
    assert.deepEqual([n.status, n.end], ['closed', 'refused'])
    assert.equal((w.news ?? []).some((i) => i.kind === 'pre-contract' && i.cloneId === x.id), false)
  }
}

/**
 * PRC-013 (WM-253, WM-98): a renewal agreed first ends every open pre-contract with the clone renewed; a pre-contract agreed
 * first ends his club's renewal signed-elsewhere and the other pre-contract talks chose-other.
 */
export function prc013(): void {
  const setup = (pinPre: (a: Negotiation, b: Negotiation) => void, pinRenewal: (n: Negotiation) => void) => {
    const s = atWinter(), w = s.world, user = w.userClubId!
    const mine = squad(w, user).filter((c) => c.contract && !c.contract.academy && !unsettled(w, c) && staysOn(w, c))
      .sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
    const u0 = mine[Math.floor(mine.length / 2)]
    const [k1, k2] = ais(w).filter((k) => squad(w, k).length < 30)
    rich(w, [user, k1, k2])
    for (const k of ais(w)) if (k !== k1 && k !== k2) w.clubs[k].finance.budgetK = -1
    const u = w.clones[u0.id]
    u.contract!.untilSeason = w.season
    delete u.contract!.renewalWageK
    const dem = demand(w, s.derived, u.id)
    const a = openPre(s, k1, u, 1, dem.wageK, dem.years), b = openPre(s, k2, u, 1, dem.wageK, dem.years)
    pinPre(a, b)
    barAiPreContracts(w, u.id)
    ok(s, { type: 'open-negotiation', cloneId: u.id, wageK: 2 * dem.wageK, years: dem.years })
    const ren = last(w)
    assert.equal(ren.kind, 'renewal')
    pinRenewal(ren)
    return { s, w, u, k1, k2, a, b, ren, dem }
  }
  // the renewal agreed first ends both pre-contract talks
  const a = setup((p, q) => { counters(p); counters(q) }, yes)
  step(a.s, new Set([a.a.id, a.b.id, a.ren.id]))
  assert.deepEqual([a.ren.status, a.a.status, a.a.end, a.b.status, a.b.end], ['completed', 'closed', 'renewed', 'closed', 'renewed'])
  assert.equal((a.w.pendingTransfers ?? []).some((p) => p.cloneId === a.u.id), false)
  assert.deepEqual([a.u.contract!.untilSeason, a.u.contract!.renewalWageK], [1 + a.dem.years, 2 * a.dem.wageK])
  // the pre-contract agreed first ends the renewal and the other pre-contract
  const b = setup((p, q) => { pin(p, 2); pin(q, 1) }, counters)
  step(b.s, new Set([b.a.id, b.b.id, b.ren.id]))
  assert.deepEqual([b.a.status, b.b.status, b.ren.status, b.ren.turn], ['open', 'open', 'open', 'buyer'])
  ok(b.s, { type: 'counter', negotiationId: b.ren.id, wageK: 2 * b.dem.wageK + 1, years: b.dem.years })
  step(b.s, new Set([b.a.id, b.b.id, b.ren.id]))
  assert.deepEqual([b.a.status, b.b.status, b.b.end, b.ren.status, b.ren.end], ['completed', 'closed', 'chose-other', 'closed', 'signed-elsewhere'])
  assert.equal(b.w.pendingTransfers!.find((p) => p.cloneId === b.u.id)!.buyerId, b.k1)
}

/**
 * PRC-014 (WM-253, WM-97, WM-113): the user's pre-contract is waiting for his counter when the clone agrees with an AI club;
 * he ends chose-other, with a chose-other item from the user's club to the club he chose and the user's answer ended.
 */
export function prc014(): void {
  const s = atWinter(), w = s.world, user = w.userClubId!
  const x = expiringNotRenewed(w, s)
  const [ai1, ai2] = ais(w).filter((k) => k !== x.clubId && roomFor(w, k))
  rich(w, [user, ai1, ai2])
  for (const k of ais(w)) if (k !== ai1 && k !== ai2 && k !== x.clubId) w.clubs[k].finance.budgetK = -1
  const dem = demand(w, s.derived, x.id), wageK = 2 * dem.wageK, years = dem.years
  const a1 = openPre(s, ai1, x, 1, wageK, years), a2 = openPre(s, ai2, x, 1, wageK, years)
  pin(a1, 2); pin(a2, 1)
  barAiPreContracts(w, x.id)
  ok(s, { type: 'open-negotiation', cloneId: x.id, wageK, years, preContract: true })
  const mine = last(w); counters(mine)
  const ids = new Set([a1.id, a2.id, mine.id])
  step(s, ids)
  assert.deepEqual([a1.status, a2.status, mine.status], ['open', 'open', 'open'])
  step(s, ids)
  assert.deepEqual([a1.status, a2.status, a2.end, mine.status, mine.end, mine.turn], ['completed', 'closed', 'chose-other', 'closed', 'chose-other', 'buyer'])
  assert.equal(w.pendingTransfers!.find((p) => p.cloneId === x.id)!.buyerId, ai1)
  const chose = (w.news ?? []).filter((i) => i.kind === 'chose-other' && i.cloneId === x.id)
  assert.ok(chose.some((i) => i.fromClubId === user && i.toClubId === ai1 && i.feeK === 0 && i.wageK === 0 && i.years === 0 && i.window === 'winter' && i.day === 3))
  const answer = w.answers!.find((a) => a.negotiationId === mine.id)!
  assert.deepEqual(answer, {
    season: 1, page: 'winter-3', negotiationId: mine.id, kind: 'pre-contract', cloneId: x.id, sellerId: x.clubId, answer: 'ended', end: 'chose-other', feeK: 0,
  })
}

/**
 * PRC-015 (WM-253, WM-97): with 2 pre-contracts signed a club's score is whole; each one more takes 0.75 from it, so with 4 signed
 * a clone who scores the user 1 and an AI club 0 chooses the AI club, and with 5 signed one at 1 and no rival refuses, for `place`.
 */
export function prc015(): void {
  const signed = (w: World, k: ClubId, count: number, but: Clone['id']) => {
    for (const c of expiring(w).filter((x) => x.clubId !== k && x.id !== but).slice(0, count)) {
      (w.pendingTransfers ??= []).push({
        cloneId: c.id, buyerId: k, sellerId: c.clubId!, feeK: 0, wageK: 1, years: 2, agreedSeason: w.season, agreedMatchday: WM91.winterAfterMatchday,
        window: 'summer', season: w.season + 1, bidders: 1, preContract: true,
      })
    }
  }
  const run = (count: number, rival: boolean) => {
    const s = atWinter(), w = s.world, user = w.userClubId!
    const x = expiringNotRenewed(w, s), ai = aiWithRoom(w, x), dem = demand(w, s.derived, x.id)
    rich(w, [user, ai])
    signed(w, user, count, x.id)
    near(preContractCrowd(w, user), 0.75 * Math.max(0, count - 2), `the crowd of ${count} signed`)
    assert.equal(preContractCrowd(w, ai), 0)
    const theirs = rival ? openPre(s, ai, x, 1, 2 * dem.wageK, dem.years) : null
    if (theirs) pin(theirs, 0)
    openNegotiation(s, user, x.id, { wageK: 2 * dem.wageK, years: dem.years }, null, undefined, 1, true)
    const mine = last(w); pin(mine, 1)
    stepNegotiation(s, mine, false, 3, marketDay(w, s.derived))
    return [mine.status, mine.end, mine.refusal ?? null, theirs?.status ?? null]
  }
  assert.deepEqual(run(2, true), ['completed', null, null, 'closed'])
  assert.deepEqual(run(3, true), ['completed', null, null, 'closed'])
  assert.deepEqual(run(4, true), ['closed', 'chose-other', null, 'completed'])
  assert.deepEqual(run(4, false), ['completed', null, null, null])
  assert.deepEqual(run(5, false), ['closed', 'refused', 'place', null])
}

/**
 * PRC-016 (WM-92, WM-253): an expiring AI clone in another club's purchase talks is open to the user's pre-contract: his card
 * offers it and the command opens; a purchase waiting for the seller's replacement, or the user's own purchase of him, still
 * bars it.
 */
export function prc016(): void {
  const s = atWinter(), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  const x = expiringNotRenewed(w, s)
  const ai = ais(w).find((k) => k !== x.clubId)!
  openPurchase(s, ai, x)
  const dem = demand(w, s.derived, x.id)
  assert.equal(preContractable(w, x), true, 'another club\'s purchase talks leave him open to a pre-contract')
  assert.equal(talksAllow(openTalks(w, x.id), user, 'pre-contract', true), true)
  assert.deepEqual(view<CloneCardView>(s, { type: 'clone', cloneId: x.id }).preContract, { demandWageK: dem.wageK, demandYears: dem.years })
  ok(s, { type: 'open-negotiation', cloneId: x.id, wageK: 2 * dem.wageK, years: dem.years, preContract: true })
  assert.deepEqual([last(w).kind, last(w).buyerId, last(w).sellerId], ['pre-contract', user, null])
  assert.equal(openTalks(w, x.id).length, 2, 'the purchase and the pre-contract are open together')
  // the user's own purchase bars his pre-contract: one club holds one talk with a clone
  const b = atWinter(), bw = b.world, bu = bw.userClubId!
  rich(bw, [bu, ...ais(bw)])
  const y = expiringNotRenewed(bw, b)
  ok(b, { type: 'open-negotiation', cloneId: y.id, feeK: y.marketValueK })
  const yDem = demand(bw, b.derived, y.id)
  assert.equal(view<CloneCardView>(b, { type: 'clone', cloneId: y.id }).preContract, null)
  refused(b, { type: 'open-negotiation', cloneId: y.id, wageK: 2 * yDem.wageK, years: yDem.years, preContract: true }, 'clone-in-talks')
  // a purchase waiting for the seller's replacement bars it
  const c = atWinter(), cw = c.world, cu = cw.userClubId!
  rich(cw, [cu, ...ais(cw)])
  const z = expiringNotRenewed(cw, c)
  const purchase = openPurchase(c, ais(cw).find((k) => k !== z.clubId)!, z)
  purchase.waiting = { wageK: 10, years: 2 }
  const zDem = demand(cw, c.derived, z.id)
  assert.equal(preContractable(cw, z), false)
  assert.equal(view<CloneCardView>(c, { type: 'clone', cloneId: z.id }).preContract, null)
  refused(c, { type: 'open-negotiation', cloneId: z.id, wageK: 2 * zDem.wageK, years: zDem.years, preContract: true }, 'clone-in-talks')
}

/**
 * PRC-017 (WM-92, WM-253): another club's pre-contract leaves an expiring clone open to the user's purchase and loan; one club
 * still holds one talk with a clone, so his pre-contract is refused beside his own purchase or loan.
 */
export function prc017(): void {
  const base = atWinter(), w0 = base.world, user = w0.userClubId!
  rich(w0, [user, ...ais(w0)])
  const x = expiringWhere(w0, (c) => c.lentSeason !== w0.season)
  const preBuyer = ais(w0).find((k) => k !== x.clubId)!
  const dem = demand(w0, base.derived, x.id)
  openPre(base, preBuyer, x, 1, 2 * dem.wageK, dem.years)
  barAiPreContracts(w0, x.id, [preBuyer])
  const otherAi = ais(w0).find((k) => k !== x.clubId && k !== preBuyer)!
  assert.equal(talksAllow(openTalks(w0, x.id), user, 'purchase', true), true, 'the user may buy beside another club\'s pre-contract')
  assert.equal(talksAllow(openTalks(w0, x.id), user, 'loan', true), true, 'the user may borrow beside another club\'s pre-contract')
  assert.equal(talksAllow(openTalks(w0, x.id), otherAi, 'purchase', false, () => true), true, 'another AI club may bid beside it')
  assert.equal(talksAllow(openTalks(w0, x.id), preBuyer, 'purchase', false, () => true), false, 'a club holds one talk with him')
  // purchase
  const buy = copy(w0), bw = buy.world
  ok(buy, { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK })
  assert.deepEqual([last(bw).kind, last(bw).buyerId], ['purchase', user])
  assert.equal(view<CloneCardView>(buy, { type: 'clone', cloneId: x.id }).preContract, null)
  refused(buy, { type: 'open-negotiation', cloneId: x.id, wageK: 2 * dem.wageK, years: dem.years, preContract: true }, 'clone-in-talks')
  // loan
  const loan = copy(w0), lw = loan.world
  ok(loan, { type: 'open-negotiation', cloneId: x.id, loanShare: 50 })
  assert.deepEqual([last(lw).kind, last(lw).buyerId, last(lw).sellerId], ['loan', user, x.clubId])
  assert.equal(view<CloneCardView>(loan, { type: 'clone', cloneId: x.id }).preContract, null)
  refused(loan, { type: 'open-negotiation', cloneId: x.id, wageK: 2 * dem.wageK, years: dem.years, preContract: true }, 'clone-in-talks')
}

/**
 * PRC-018 (WM-92, WM-253): a purchase, a loan and a pre-contract of three different clubs are open on one expiring clone; the
 * pre-contract agreed first ends the purchase and the loan signed-elsewhere, leaving one pending transfer.
 */
export function prc018(): void {
  const s = atWinter(), w = s.world, user = w.userClubId!
  const x = expiringNotRenewed(w, s)
  const clubs = ais(w).filter((k) => k !== x.clubId)
  const preBuyer = clubs.find((k) => roomFor(w, k))!
  const [purchaseBuyer, loanBuyer] = clubs.filter((k) => k !== preBuyer)
  rich(w, [user, preBuyer, purchaseBuyer, loanBuyer])
  const dem = demand(w, s.derived, x.id), wageK = 2 * dem.wageK, years = dem.years
  const purchase = openPurchase(s, purchaseBuyer, x)
  const loan = openBorrow(s, loanBuyer, x, 50, 1)
  const pre = openPre(s, preBuyer, x, 1, wageK, years)
  pin(pre, 0)
  assert.deepEqual(openTalks(w, x.id).map((n) => n.kind).sort(), ['loan', 'pre-contract', 'purchase'])
  assert.equal(preContractable(w, x), true, 'all three open beside each other')
  w.phase = { kind: 'winter-window', day: 3 }
  stepNegotiation(s, pre, false, 3, marketDay(w, s.derived))
  assert.deepEqual([pre.status, purchase.status, purchase.end, loan.status, loan.end], ['completed', 'closed', 'signed-elsewhere', 'closed', 'signed-elsewhere'])
  const pending = w.pendingTransfers!.filter((p) => p.cloneId === x.id)
  assert.deepEqual(pending.map((p) => [p.buyerId, p.sellerId, p.feeK, p.preContract, p.window, p.season, p.wageK, p.years]), [[preBuyer, x.clubId, 0, true, 'summer', 2, wageK, years]])
  assert.equal(openTalks(w, x.id).length, 0)
}

/**
 * PRC-019 (WM-92, WM-253): a purchase or a loan agreed first ends the clone's open pre-contract: the purchase chose-other with
 * one item from the pre-contract's club to the buyer at the agreed fee, the loan lent; the pre-contract never completes.
 */
export function prc019(): void {
  // purchase first
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    const x = expiringWhere(w, (c) => saleKeepsSquad(w, c) && c.joinedSeason !== w.season)
    const buyer = ais(w).find((k) => k !== x.clubId && roomFor(w, k))!
    const preBuyer = ais(w).find((k) => k !== x.clubId && k !== buyer)!
    rich(w, [user, buyer, preBuyer])
    const dem = demand(w, s.derived, x.id), wageK = 2 * dem.wageK, years = dem.years
    const purchase = openPurchase(s, buyer, x, x.marketValueK)
    purchase.fee!.agreedK = x.marketValueK
    const pre = openPre(s, preBuyer, x, 1, wageK, years)
    assert.deepEqual(openTalks(w, x.id).map((n) => n.kind).sort(), ['pre-contract', 'purchase'])
    completeDeal(s, purchase, dem.wageK, years, 3)
    assert.deepEqual([purchase.status, pre.status, pre.end], ['completed', 'closed', 'chose-other'])
    assert.equal(w.clones[x.id].clubId, buyer)
    assert.equal((w.pendingTransfers ?? []).some((p) => p.cloneId === x.id), false)
    const chose = (w.news ?? []).filter((i) => i.kind === 'chose-other' && i.cloneId === x.id)
    assert.deepEqual(chose, [{
      season: 1, window: 'winter', day: 3, kind: 'chose-other', cloneId: x.id, fromClubId: preBuyer, toClubId: buyer,
      feeK: x.marketValueK, wageK: 0, years: 0, name: null,
    }])
    assert.equal((w.news ?? []).some((i) => i.kind === 'pre-contract' && i.cloneId === x.id), false, 'the pre-contract never completes')
  }
  // loan first
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    const x = expiringWhere(w, (c) => releaseKeepsSquad(w, c))
    const owner = x.clubId!
    const borrower = aiWithRoom(w, x)
    const preBuyer = ais(w).find((k) => k !== owner && k !== borrower)!
    rich(w, [user, borrower, preBuyer])
    const dem = demand(w, s.derived, x.id), wageK = 2 * dem.wageK, years = dem.years
    const loan = openBorrow(s, borrower, x, 50, 1)
    loan.waiting = { wageK: 0, years: 0, place: 1, share: 50 }
    const pre = openPre(s, preBuyer, x, 1, wageK, years)
    assert.deepEqual(openTalks(w, x.id).map((n) => n.kind).sort(), ['loan', 'pre-contract'])
    stepNegotiation(s, loan, false, 3, marketDay(w, s.derived))
    assert.deepEqual([loan.status, pre.status, pre.end], ['completed', 'closed', 'lent'])
    assert.equal(w.clones[x.id].clubId, borrower)
    assert.deepEqual([w.clones[x.id].loan?.ownerId, w.clones[x.id].loan?.share], [owner, 50])
    assert.equal((w.pendingTransfers ?? []).some((p) => p.cloneId === x.id), false)
    assert.equal((w.news ?? []).some((i) => i.kind === 'pre-contract' && i.cloneId === x.id), false, 'the pre-contract never completes')
  }
}

/**
 * PRC-020 (WM-253, WM-98): a pre-contract that ended without agreement on winter-window day 2 bars its club until day 5
 * (WM98.retryDays); the card's preContractBlock names the day it opens again and the command is refused pre-contract-ended
 * before it. An ended talk near the deadline gives after-window; outside a window the next matchday's talks drop it, and an
 * AI club's pick follows the same bar.
 */
export function prc020(): void {
  const s = atWinter(), w = s.world, user = w.userClubId!
  rich(w, [user])
  const x = expiringNotRenewed(w, s)
  barAiPreContracts(w, x.id)
  const dem = demand(w, s.derived, x.id)
  const offer: Command = { type: 'open-negotiation', cloneId: x.id, wageK: 2 * dem.wageK, years: dem.years, preContract: true }
  ok(s, offer)
  const n = last(w)
  pin(n, 0, 1e9)
  step(s, new Set([n.id]))
  assert.deepEqual(w.phase, { kind: 'winter-window', day: 2 })
  assert.equal(n.status, 'open', 'the clone hears other clubs for two days')
  ok(s, { type: 'walk-away', negotiationId: n.id })
  assert.deepEqual([n.status, n.end, n.endedDay], ['closed', 'walked-away', 2])
  assert.equal(preContractEnded(w, user, x.id), true)
  const card = () => view<CloneCardView>(s, { type: 'clone', cloneId: x.id })
  assert.equal(card().preContract, null)
  assert.deepEqual(card().preContractBlock, { reason: 'ended', opens: { kind: 'day', day: 2 + WM98.retryDays, days: WM98.retryDays } })
  for (const day of [3, 4]) {
    step(s)
    assert.deepEqual(w.phase, { kind: 'winter-window', day })
    refused(s, offer, 'pre-contract-ended')
    assert.equal(card().preContract, null)
    assert.deepEqual(card().preContractBlock, { reason: 'ended', opens: { kind: 'day', day: 2 + WM98.retryDays, days: 5 - day } })
  }
  // outside a window, the next matchday's talks drop the closed pre-contract
  const m = copy(w), mw = m.world
  mw.phase = { kind: 'matchday', next: 20 }
  assert.equal(preContractEnded(mw, user, x.id), true, 'on the matchday before the drop it still bars')
  matchdayTalks(m, 20, false)
  assert.equal(preContractEnded(mw, user, x.id), false, 'the next matchday\'s talks drop it')
  assert.equal((mw.market?.negotiations ?? []).some((t) => t.id === n.id), false)
  // day 5 opens again, with the card's pre-contract back
  step(s)
  assert.deepEqual(w.phase, { kind: 'winter-window', day: 5 })
  assert.equal(preContractEnded(w, user, x.id), false)
  assert.ok(card().preContract)
  assert.equal(card().preContractBlock, null)
  ok(s, offer)
  assert.equal(last(w).kind, 'pre-contract')
  // an ending near the deadline opens after the window
  const late = atWinter(), lw = late.world, lu = lw.userClubId!
  rich(lw, [lu])
  const y = expiringNotRenewed(lw, late)
  barAiPreContracts(lw, y.id)
  const dy = demand(lw, late.derived, y.id)
  lw.phase = { kind: 'winter-window', day: 9 }
  ok(late, { type: 'open-negotiation', cloneId: y.id, wageK: 2 * dy.wageK, years: dy.years, preContract: true })
  const ln = last(lw)
  ok(late, { type: 'walk-away', negotiationId: ln.id })
  assert.equal(ln.endedDay, 9)
  assert.deepEqual(view<CloneCardView>(late, { type: 'clone', cloneId: y.id }).preContractBlock, { reason: 'ended', opens: { kind: 'after-window' } })
  // an AI club's pick follows the same bar
  const a = atWinter(), aw = a.world
  rich(aw, ais(aw))
  let found: { k: ClubId; x: Clone } | null = null
  for (const k of ais(aw)) {
    const p = preContractPick(aw, a.derived, k, marketDay(aw, a.derived), newScan(aw), 0, (c) => preContractable(aw, c), () => false)
    if (p) { found = { k, x: p.x }; break }
  }
  assert.ok(found, 'some AI club picks an expiring clone')
  const { k, x: z } = found
  const dz = demand(aw, a.derived, z.id)
  const pre = openPre(a, k, z, 1, 2 * dz.wageK, dz.years)
  pin(pre, 0, 1e9)
  pre.hidden.score = -2
  pre.refusal = 'stay'
  pre.hidden.reservationWageK = 1
  stepNegotiation(a, pre, false, 2, marketDay(aw, a.derived))
  assert.deepEqual([pre.status, pre.end, pre.endedDay], ['closed', 'refused', 2])
  const pick = () => {
    const scan = newScan(aw)
    return preContractPick(aw, a.derived, k, marketDay(aw, a.derived), scan, 0, (c) => preContractable(aw, c, scan.bids.get(c.id) ?? []), (c) => preContractEnded(aw, k, c.id))
  }
  assert.notEqual(pick()?.x.id, z.id, 'the AI club does not pick a clone its ended pre-contract still bars')
  aw.phase = { kind: 'winter-window', day: 5 }
  assert.equal(preContractEnded(aw, k, z.id), false)
  assert.equal(pick()?.x.id, z.id, 'on day 5 the AI club picks him again')
}

/**
 * PRC-021 (WM-253, WM-98, WM-92, WM-270): the card's preContractBlock names why a pre-contract is barred: another club's waiting
 * deal (`agreed`) or the user's own ended pre-contract (`ended`); it is null when he is not expiring, outside the period, or the
 * user holds an open talk with him, and a clone on loan (at another club or at the user's) is offered a pre-contract with no
 * block.
 */
export function prc021(): void {
  const blockOf = (s: Session, cloneId: Clone['id']) => view<CloneCardView>(s, { type: 'clone', cloneId }).preContractBlock
  // agreed: another club's open deal waiting for its seller's replacement
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    rich(w, [user, ...ais(w)])
    const x = expiringNotRenewed(w, s)
    const purchase = openPurchase(s, ais(w).find((k) => k !== x.clubId)!, x)
    purchase.waiting = { wageK: 10, years: 2 }
    assert.deepEqual(blockOf(s, x.id), { reason: 'agreed', opens: null })
    assert.equal(view<CloneCardView>(s, { type: 'clone', cloneId: x.id }).preContract, null)
    refused(s, { type: 'open-negotiation', cloneId: x.id, wageK: 100, years: 2, preContract: true }, 'clone-in-talks')
  }
  // a loan elsewhere: the user may sign him on a pre-contract, with no block
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    rich(w, [user, ...ais(w)])
    const x = expiringNotRenewed(w, s), borrower = ais(w).find((k) => k !== x.clubId)!
    lendClone(w, x, borrower, 50)
    s.derived = buildDerived(w)
    assert.equal(blockOf(s, x.id), null)
    assert.ok(view<CloneCardView>(s, { type: 'clone', cloneId: x.id }).preContract, 'the card offers a pre-contract')
    const dem = demand(w, s.derived, x.id)
    ok(s, { type: 'open-negotiation', cloneId: x.id, wageK: 2 * dem.wageK, years: dem.years, preContract: true })
    assert.equal(last(w).kind, 'pre-contract')
  }
  // a loan at the user's club: the user may sign his loanee on a pre-contract, with no block
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    rich(w, [user, ...ais(w)])
    const x = expiringNotRenewed(w, s)
    lendClone(w, x, user, 50)
    s.derived = buildDerived(w)
    assert.equal(blockOf(s, x.id), null)
    assert.ok(view<CloneCardView>(s, { type: 'clone', cloneId: x.id }).preContract, 'the card offers a pre-contract')
    const dem = demand(w, s.derived, x.id)
    ok(s, { type: 'open-negotiation', cloneId: x.id, wageK: 2 * dem.wageK, years: dem.years, preContract: true })
    assert.equal(last(w).kind, 'pre-contract')
  }
  // ended: the user's pre-contract with him ended in the window and still bars
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    rich(w, [user])
    const x = expiringNotRenewed(w, s)
    barAiPreContracts(w, x.id)
    const dem = demand(w, s.derived, x.id)
    ok(s, { type: 'open-negotiation', cloneId: x.id, wageK: 2 * dem.wageK, years: dem.years, preContract: true })
    const n = last(w)
    ok(s, { type: 'walk-away', negotiationId: n.id })
    assert.deepEqual(blockOf(s, x.id), { reason: 'ended', opens: { kind: 'day', day: 1 + WM98.retryDays, days: WM98.retryDays } })
  }
  // null: not expiring, outside the period, and while the user holds an open talk with him
  {
    const s = atWinter(), w = s.world, user = w.userClubId!
    rich(w, [user])
    const x = expiringNotRenewed(w, s)
    barAiPreContracts(w, x.id)
    const later = Object.values(w.clones).find((c) => c.clubId !== null && c.clubId !== user && c.contract && !c.contract.academy && c.contract.untilSeason > w.season)!
    assert.equal(blockOf(s, later.id), null, 'not expiring')
    const before = copy(w)
    before.world.phase = { kind: 'matchday', next: 19 }
    assert.equal(blockOf(before, x.id), null, 'outside the pre-contract period')
    const dem = demand(w, s.derived, x.id)
    ok(s, { type: 'open-negotiation', cloneId: x.id, wageK: 2 * dem.wageK, years: dem.years, preContract: true })
    assert.equal(blockOf(s, x.id), null, 'the user holds an open talk with him')
  }
}

// ---------- The AI's wage bill of a pre-contract (unit tests, no spec rows) ----------

/** A negotiation of AI club `k` for clone `cloneId` as maxWage reads it: its kind, buyer, clone and need. */
const talksOf = (kind: Negotiation['kind'], k: ClubId, cloneId: Clone['id'], need: MarketNeed | null): Negotiation => ({
  id: 0, kind, buyerId: k, sellerId: null, cloneId, openedDay: 1, status: 'open', end: null, stage: 'terms', turn: 'clone', fee: null, terms: null,
  hidden: { reservationK: null, reservationWageK: null, limitK: null, need },
})

/**
 * WM-253, WM-108: a signed pre-contract's agreed wage starts with the next season. In the winter window it stays out of the
 * buyer's bill for this season's purchases and renewals and counts in the next season's bill of its pre-contracts; a purchase's
 * pending arrival counts in both, as before.
 */
export function preContractWageNextSeason(): void {
  const s = atWinter(), w = s.world, d = s.derived
  const ownOf = (j: ClubId) => squad(w, j).find((c) => c.contract && !c.contract.academy && c.contract.untilSeason === w.season)
  const k = ais(w).find((j) => ownOf(j))!
  rich(w, [k])
  const others = expiring(w).filter((c) => c.clubId !== k)
  const own = ownOf(k)!
  assert.ok(others.length >= 3 && own, 'three expiring clones elsewhere and one of the club\'s')
  const purchase = talksOf('purchase', k, others[0].id, NEED(others[0].id))
  const renewal = talksOf('renewal', k, own.id, { kind: 'renewal' })
  const pre = talksOf('pre-contract', k, others[1].id, NEED(others[1].id))
  const rooms = () => { const day = marketDay(w, d); return [purchase, renewal, pre].map((n) => maxWage(w, n, day)) }
  const before = rooms()
  // a pre-contract signed with the third: 50 a matchday from the next season
  ;(w.pendingTransfers ??= []).push({
    cloneId: others[2].id, buyerId: k, sellerId: others[2].clubId!, feeK: 0, wageK: 50, years: 2, agreedSeason: 1, agreedMatchday: WM91.winterAfterMatchday,
    window: 'summer', season: 2, bidders: 1, preContract: true,
  })
  const signedPre = rooms()
  near(signedPre[0], before[0], 'a purchase\'s room this season')
  near(signedPre[1], before[1], 'a renewal\'s room this season')
  near(signedPre[2], before[2] - 50, 'a pre-contract\'s room next season')
  // a purchase's pending arrival at 30 a matchday with a fee of 200: in every bill, its fee out of the free budget
  const y = expiring(w).find((c) => c.clubId !== k && !others.slice(0, 3).includes(c))!
  w.pendingTransfers!.push({ cloneId: y.id, buyerId: k, sellerId: y.clubId!, feeK: 200, wageK: 30, years: 2, agreedSeason: 1, agreedMatchday: 21, window: 'summer', season: 2, bidders: 1 })
  const fee = WM108.fromBudget * 200 / WM34.matchdays
  rooms().forEach((r, i) => near(r, signedPre[i] - 30 - fee, `${['purchase', 'renewal', 'pre-contract'][i]} with a pending purchase`))
}

/**
 * WM-253, WM-111: an AI club's starter in open renewal talks with it stays in next season's lineup as its pre-contracts read it,
 * and the wage he asks there counts in the next season's bill of their wage room. The club's other starters run beyond the
 * season and its bench ends with it, so the expiring starter's slot is worth 0 next season while he is leaving.
 */
export function renewalTalksStay(): void {
  const s = atWinter(), w = s.world
  // WM-270: every loan ended, so that every starter of the club is its own and stays on with the contracts below
  returnLoans(w)
  const d = s.derived = buildDerived(w)
  const k = ais(w).find((j) => marketDay(w, d).lineup(j) !== null)!
  rich(w, [k])
  const lineup = marketDay(w, d).lineup(k)!, slots = WM18.formations[lineup.formation], xi = new Set(lineup.starters)
  const best = lineup.starters.map((id, i) => ({ id, v: slotValue(d, id, slots[i]) })).sort((a, b) => b.v - a.v || a.id - b.id)[0].id
  for (const c of Object.values(w.clones)) {
    if (c.clubId !== k || !c.contract || c.contract.academy) continue
    delete c.contract.renewalWageK
    c.contract.untilSeason = xi.has(c.id) && c.id !== best ? w.season + 2 : w.season
  }
  const starter = w.clones[best]
  const pick = () => {
    const scan = newScan(w)
    return preContractPick(w, d, k, marketDay(w, d), scan, 0, (x) => preContractable(w, x, scan.bids.get(x.id) ?? []), () => false)
  }
  const pre = (x: Clone) => talksOf('pre-contract', k, x.id, NEED(best))
  const leaving = pick()
  assert.ok(leaving, 'a pre-contract picked while the best starter is leaving')
  assert.equal((leaving.need as { starterId: number }).starterId, best, 'his slot is worth 0 next season')
  const roomBefore = maxWage(w, pre(leaving.x), marketDay(w, d))
  // the club opens his renewal at WM-110's first offer
  openNegotiation(s, k, best, null, { limitK: null, need: { kind: 'renewal' } }, marketDay(w, d))
  const n = last(w)
  assert.deepEqual([n.kind, n.cloneId, n.status], ['renewal', best, 'open'])
  assert.equal(starter.contract!.renewalWageK, undefined, 'no renewal agreed yet')
  const staying = pick()
  assert.ok(staying === null || (staying.need as { starterId: number }).starterId !== best, 'in renewal talks he stays')
  near(maxWage(w, pre(leaving.x), marketDay(w, d)), roomBefore - n.terms!.askWageK, 'his ask in the next season\'s bill')
}

/**
 * PRC-009 (WM-253): over a slot whose starter leaves at the season's end the AI's
 * pre-contract replaces him; over a slot whose starter stays it strengthens, at most once a season for the club, and only with a
 * candidate above every clone of his role who stays at the club next season or is coming to it.
 */
export function prc009(): void {
  const s = career(SEED_009, WINTER_1), w = s.world
  // WM-270: every loan ended, so that every clone at an AI club is its own and stays on with the contracts below
  returnLoans(w)
  const d = s.derived = buildDerived(w)
  rich(w, ais(w))
  const pick = (k: ClubId) => {
    const scan = newScan(w)
    return preContractPick(w, d, k, marketDay(w, d), scan, 0, (x) => preContractable(w, x, scan.bids.get(x.id) ?? []), () => false)
  }
  type PreNeed = { kind: 'pre-contract'; starterId: Clone['id']; strengthen?: true }
  // every clone of every AI club staying on: a pick strengthens
  for (const c of Object.values(w.clones)) if (c.clubId !== null && c.clubId !== w.userClubId && c.contract && !c.contract.academy) c.contract.untilSeason = Math.max(c.contract.untilSeason, w.season + 1)
  const staysOn = (k: ClubId) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c))
  let strong: { k: ClubId; x: Clone; need: PreNeed } | null = null
  for (const k of ais(w)) {
    const p = pick(k)
    if (!p) continue
    const need = p.need as PreNeed
    assert.equal(need.strengthen, true, `club ${k}: every starter stays, so the pick strengthens`)
    const slot = WM18.formations[marketDay(w, d).lineup(k)!.formation][marketDay(w, d).lineup(k)!.starters.indexOf(need.starterId)]
    const v = slotValue(d, p.x.id, slot)
    for (const c of staysOn(k)) if (c.role === p.x.role) assert.ok(slotValue(d, c.id, slot) < v, `club ${k}: ${p.x.id} above ${c.id} at ${slot}`)
    strong ??= { k, x: p.x, need }
  }
  assert.ok(strong, 'some AI club strengthens')
  const { k } = strong
  // its strengthening pre-contract opened: no second one this season
  openNegotiation(s, k, strong.x.id, null, { limitK: null, need: strong.need }, marketDay(w, d), undefined, true)
  const n = last(w)
  assert.deepEqual([n.kind, n.buyerId, n.status, (n.hidden.need as PreNeed).strengthen], ['pre-contract', k, 'open', true])
  n.status = 'completed'
  assert.equal(pick(k), null, 'one strengthening pre-contract a season')
  // a starter of the club leaving at the season's end: the pick replaces him, the strengthening one notwithstanding. Every clone
  // off the eleven leaves too, so no bench cover holds the slot above the two weakest (with familiarity in the lineups)
  const xi = marketDay(w, d).lineup(k)!.starters
  const off = staysOn(k).filter((c) => !xi.includes(c.id) && c.contract && !c.contract.academy).map((c) => [c, c.contract!.untilSeason] as const)
  for (const [c] of off) c.contract!.untilSeason = w.season
  let replaced = 0
  for (const id of xi) {
    const until = w.clones[id].contract!.untilSeason
    w.clones[id].contract!.untilSeason = w.season
    const replace = pick(k)
    if (replace) {
      replaced++
      assert.deepEqual([(replace.need as PreNeed).starterId, (replace.need as PreNeed).strengthen], [id, undefined], `${id} leaving: the pick replaces him`)
    }
    w.clones[id].contract!.untilSeason = until
  }
  assert.ok(replaced > 0, 'a replacement picked for a leaving starter')
  for (const [c, until] of off) c.contract!.untilSeason = until
  // a strengthening pre-contract that ends unsigned leaves the club free to strengthen again
  n.status = 'closed'
  assert.equal((pick(k)?.need as PreNeed | undefined)?.strengthen, true, 'the closed one does not count')
}
