// Rows of WM-245; WM-41, WM-90, WM-92, WM-98, WM-99, WM-109, WM-113, WM-241: a purchase agreed outside a window is a
// pending transfer; the fee is committed at agreement and paid, and the clone moves, as the next window opens. Run by
// pre-agreement.test.ts and by specs/adapters/{negotiation,market,news,views}.ts.
import assert from 'node:assert/strict'

import {
  WM39, WM41, WM108, WM109, aiOpen, aiPlan, ageOf, ambitionZ, assertViewShape, buildPackIndex, committedK, completeDeal,
  createCareer, expireContracts, freeAgents, inTalks, marketDay, newScan, openNegotiation, openWindowTransfers, pendingDecisions, pendingOf, releaseKeepsSquad, renewalPrompts, retireProbability, runQuery,
  saleCandidates, setClub, stream, userBidsOpen,
  type Clone, type CloneCardView, type ClubId, type EngineEvent, type FinancesView, type MarketNeed, type MarketView, type Negotiation,
  type NegotiationsView, type PendingTransfer, type Session, type SquadView, type TransfersView, type World,
} from '../src/index.ts'
import { WM147 } from '../src/constants.ts'
import { notKey } from './key-clones.ts'
import { copyOf, ok, refused, settle } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const UPGRADE: MarketNeed = { kind: 'squad-minimum' }
const RICH = 5_000_000

const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} against ${b}`)
const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squad = (w: World, k: ClubId | null) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c)).sort((a, b) => a.id - b.id)
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const rich = (w: World, ks: ClubId[]) => { for (const k of ks) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH }) }
const view = <T>(s: Session, q: Record<string, unknown>): T => {
  const v = runQuery(s, q as Parameters<typeof runQuery>[1])
  assertViewShape(v)
  return v as T
}

// ---------- careers ----------

/** Advances the window days, every decision settled, up to the next matchday. */
function toMatchday(s: Session): void {
  while (s.world.phase.kind !== 'matchday') {
    settle(s)
    ok(s, { type: 'advance-window-day' })
  }
}
/** play-matchday after settling every other decision. */
function play(s: Session, keep: ReadonlySet<number> = new Set()): EngineEvent[] {
  settle(s, keep)
  return ok(s, { type: 'play-matchday' })
}
const worlds = new Map<string, World>()
const copy = (w: World): Session => copyOf(pack, w, { boardKeepsUser: true })
/** The career on `seed` at the phase of matchday `n` of season 1, every reply walked away from on the way; a fresh copy each call. */
function atMatchday(seed: string, n: number): Session {
  const key = `${seed}:${n}`
  if (!worlds.has(key)) {
    const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    while (!(s.world.phase.kind === 'matchday' && s.world.phase.next === n)) {
      settle(s)
      ok(s, { type: s.world.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
    }
    worlds.set(key, s.world)
  }
  return copy(worlds.get(key)!)
}
// the rows' own seed g17e; the board keeps the user (boardKeepsUser), so the sacking that moved it to g17e-50 no longer
// ends the walk. MKT-018 uses g17e-1 (its seller has no other sale on summer-window day 1 with the starting budgets of
// WM-46); MKT-020 uses g17e-5 (g17e-1's open matchdays draw no bid, g17e-5's matchday 6 draws one).
const SEED = 'g17e'
const SEED_018 = 'g17e-1'
const SEED_020 = 'g17e-5'
const MD = 17

/** AI clubs' settled clones (no refusal, WM-97) in no talks, not moved this season, whose sale keeps their club legal; by market value highest first. */
function targets(w: World): Clone[] {
  return aiClubs(w).flatMap((k) => squad(w, k))
    .filter((c) => ambitionZ(c) <= 0.5 && c.joinedSeason !== w.season && !inTalks(w, c.id) && releaseKeepsSquad(w, c) && c.contract !== null && !c.contract.academy)
    .filter(notKey(w))
    .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
}
/** A pending transfer made by hand. */
function pending(w: World, c: Clone, buyerId: ClubId, feeK: number, joins: { window: 'winter' | 'summer'; season: number }, wageK = 20, years = 2): PendingTransfer {
  const p: PendingTransfer = {
    cloneId: c.id, buyerId, sellerId: c.clubId!, feeK, wageK, years, agreedSeason: w.season, agreedMatchday: w.phase.kind === 'matchday' ? w.phase.next : 1,
    window: joins.window, season: joins.season, bidders: 1,
  }
  ;(w.pendingTransfers ??= []).push(p)
  return p
}
const lastNegotiation = (w: World): Negotiation => w.market!.negotiations.at(-1)!
const WINTER = { window: 'winter', season: 1 } as const

/**
 * The user's purchase agreed on matchday 18 of season 1: on matchday 17 he bids an AI club's settled starter's market value, the
 * seller's reservation price set to it; matchday 17 is played; he accepts the clone's ask. Kept with what each step showed.
 */
interface Deal {
  s: Session; x: Clone; seller: ClubId; user: ClubId; feeK: number; wageK: number; years: number; n: Negotiation
  afterAccept: { phase: World['phase']; clubId: ClubId | null; budgetK: number; feesOutK: number; sellerBudgetK: number; news: World['news'] }
  agreed: { budgetK: number; feesOutK: number }
  startsBefore18: number
}
let deal: Deal | null = null
function agreedDeal(): Deal {
  if (deal) return deal
  // the seller's starters on matchday 18, read on a copy: the user's talks move no clone, so the seller fields the same eleven
  const probe = atMatchday(SEED, MD)
  play(probe)
  const before = new Map(Object.values(probe.world.clones).map((c) => [c.id, c.seasonStats.starts]))
  play(probe)
  const started = new Set(Object.values(probe.world.clones).filter((c) => c.seasonStats.starts > (before.get(c.id) ?? 0)).map((c) => c.id))

  const s = atMatchday(SEED, MD), w = s.world, user = w.userClubId!
  rich(w, [user])
  const x = targets(w).find((c) => started.has(c.id))
  assert.ok(x, 'an AI club starter on matchday 18 that the user may buy')
  const seller = x.clubId!, feeK = x.marketValueK
  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK })
  const n = lastNegotiation(w)
  assert.deepEqual([n.kind, n.buyerId, n.sellerId, n.openedDay, n.openedOnMatchday, n.turn], ['purchase', user, seller, MD, true, 'seller'])
  n.hidden.reservationK = feeK
  s.harness = { answerU: (m) => (m.id === n.id ? 0 : undefined) }   // the seller's answer draw pinned to a yes
  // no step before the matchday: the seller answers as matchday 17 is played
  assert.deepEqual([n.stage, n.turn], ['fee', 'seller'])
  play(s, new Set([n.id]))
  assert.deepEqual([n.status, n.stage, n.turn, n.fee!.agreedK], ['open', 'terms', 'buyer', feeK], 'the seller agreed the fee as matchday 17 was played')
  assert.ok(pendingDecisions(s).some((d) => d.kind === 'negotiation-reply' && d.negotiationId === n.id), 'the clone\'s ask waits for the user')
  refused(s, { type: 'play-matchday' }, 'pending-decisions')
  const agreed = { budgetK: w.clubs[user].finance.budgetK, feesOutK: w.clubs[user].finance.season.feesOutK }
  const wageK = n.terms!.askWageK, years = n.terms!.offerYears ?? n.terms!.demandYears
  ok(s, { type: 'accept', negotiationId: n.id })
  const afterAccept = {
    phase: structuredClone(w.phase), clubId: x.clubId, budgetK: w.clubs[user].finance.budgetK, feesOutK: w.clubs[user].finance.season.feesOutK,
    sellerBudgetK: w.clubs[seller].finance.budgetK, news: structuredClone(w.news),
  }
  const startsBefore18 = x.seasonStats.starts
  deal = { s, x, seller, user, feeK, wageK, years, n, afterAccept, agreed, startsBefore18 }
  return deal
}
/** The agreed deal carried to winter-window day 1. */
let moved: { s: Session; feesOutK: number; sellerFeesInK: number; before: { feesOutK: number; sellerFeesInK: number }; due: PendingTransfer[] } | null = null
function movedDeal() {
  if (moved) return moved
  const d = agreedDeal(), s = copy(d.s.world), w = s.world
  play(s)   // matchday 18: the seller fields him
  assert.equal(w.clones[d.x.id].clubId, d.seller)
  assert.equal(w.clones[d.x.id].seasonStats.starts, d.startsBefore18 + 1, 'the seller fielded him on matchday 18')
  const before = { feesOutK: w.clubs[d.user].finance.season.feesOutK, sellerFeesInK: w.clubs[d.seller].finance.season.feesInK }
  play(s)   // matchday 19, into the winter window
  const due = (w.news ?? []).filter((t) => t.kind === 'pre-agreement' && t.joins?.window === 'winter' && t.joins.season === 1)
    .map((t) => ({ cloneId: t.cloneId, buyerId: t.toClubId!, sellerId: t.fromClubId!, feeK: t.feeK } as PendingTransfer))
  moved = { s, feesOutK: w.clubs[d.user].finance.season.feesOutK, sellerFeesInK: w.clubs[d.seller].finance.season.feesInK, before, due }
  return moved
}

/**
 * NEG-029 (WM-245, WM-91, WM-92): the user's purchase agreed on a matchday is a pending transfer: the clone stays at the seller,
 * no money moves and the negotiation ends completed; the seller fields him on the next matchday; as winter-window day 1 begins
 * he is at the buyer on the agreed terms, and the fee is paid then.
 */
export function neg029(): void {
  const d = agreedDeal(), w = d.s.world
  assert.deepEqual(d.afterAccept.phase, { kind: 'matchday', next: MD + 1 })
  assert.deepEqual([d.n.status, d.n.end], ['completed', null])
  assert.equal(d.afterAccept.clubId, d.seller, 'he stays at the selling club')
  assert.deepEqual([d.afterAccept.budgetK, d.afterAccept.feesOutK], [d.agreed.budgetK, d.agreed.feesOutK], 'no money moves at agreement')
  assert.deepEqual(w.pendingTransfers!.find((p) => p.cloneId === d.x.id), {
    cloneId: d.x.id, buyerId: d.user, sellerId: d.seller, feeK: d.feeK, wageK: d.wageK, years: d.years, agreedSeason: 1, agreedMatchday: MD + 1,
    window: 'winter', season: 1, bidders: 1,
  })
  assert.equal(inTalks(w, d.x.id), true, 'a pending clone is in no other talks')

  const m = movedDeal(), mw = m.s.world, x = mw.clones[d.x.id]
  assert.deepEqual(mw.phase, { kind: 'winter-window', day: 1 })
  assert.equal(x.clubId, d.user)
  assert.deepEqual(x.contract, { wageK: d.wageK, untilSeason: 1 + d.years - 1, academy: false })
  assert.equal(x.joinedSeason, 1)
  assert.equal('listed' in x, false)
  assert.equal(m.feesOutK - m.before.feesOutK, d.feeK, 'the buyer pays the fee as the window opens')
  const sold = m.due.filter((p) => p.sellerId === d.seller).reduce((t, p) => t + p.feeK, 0)
  assert.equal(m.sellerFeesInK - m.before.sellerFeesInK, sold, 'the seller receives the fees of its pending departures as the window opens')
  assert.equal(mw.pendingTransfers, undefined, 'every winter transfer completed')
  assert.ok((mw.market?.negotiations ?? []).every((n) => n.status === 'open'), 'the closed talks of the matchdays left the market as the window opened')
}

/**
 * NEG-030 (WM-245, WM-99, WM-108): the fee of a pending arrival is committed: an offer above the budget less the committed fees
 * is rejected insufficient-budget, at the budget less them it opens; an accept that the commitment no longer covers is rejected,
 * and a deal the AI completes is closed insufficient-budget; the AI's fee limit and wage room count the pending arrivals.
 */
export function neg030(): void {
  const s = atMatchday(SEED, MD), w = s.world, user = w.userClubId!
  const [x, y, z] = targets(w)
  const F = 1000, B = x.marketValueK + F
  w.clubs[user].finance.budgetK = B
  pending(w, y, user, F, WINTER)
  assert.equal(committedK(w, user), F)
  refused(s, { type: 'open-negotiation', cloneId: x.id, feeK: B - F + 1 }, 'insufficient-budget')
  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: B - F })
  const n = lastNegotiation(w)
  n.hidden.reservationK = B - F
  s.harness = { answerU: (m) => (m.id === n.id ? 0 : undefined) }   // the seller's answer draw pinned to a yes
  play(s, new Set([n.id]))
  assert.deepEqual([n.stage, n.turn], ['terms', 'buyer'])
  // one more committed k: the accept no longer fits (the budget set again after the matchday's money)
  pending(w, z, user, 1, WINTER)
  w.clubs[user].finance.budgetK = B
  refused(s, { type: 'accept', negotiationId: n.id }, 'insufficient-budget')
  // the AI's completion checks the committed budget and closes the negotiation
  const k = aiClubs(w).find((j) => ![x.clubId, y.clubId, z.clubId].includes(j))!
  const [t, v] = targets(w).filter((c) => c.clubId !== k)
  w.clubs[k].finance.budgetK = t.marketValueK
  openNegotiation(s, k, t.id, { feeK: t.marketValueK }, { limitK: 10 * t.marketValueK, need: UPGRADE })
  const m = lastNegotiation(w)
  Object.assign(m, { stage: 'terms', turn: 'clone', terms: { round: 1, demandWageK: 10, demandYears: 2, offerWageK: 10, offerYears: 2, askWageK: 10 } })
  m.fee!.agreedK = t.marketValueK
  pending(w, v, k, 1, WINTER)
  completeDeal(s, m, 10, 2, MD)
  assert.deepEqual([m.status, m.end, w.clones[t.id].clubId === k], ['closed', 'insufficient-budget', false])
  assert.equal(w.pendingTransfers!.some((p) => p.cloneId === t.id), false)
  // the AI's plan: the fee limit and the wage room less the pending arrivals' fees and wages
  const j = aiClubs(w).find((c) => c !== k && c !== x.clubId)!
  rich(w, [j])
  const before = aiPlan(w, j)
  const q = targets(w).find((c) => c.clubId !== j)!
  pending(w, q, j, 2000, WINTER, 30)
  const after = aiPlan(w, j)
  near(after.feeLimitK, before.feeLimitK - WM108.feeShare * 2000, 'the fee limit')
  near(after.wageRoomK, before.wageRoomK - WM108.fromBudget * 2000 - 38 * 30, 'the wage room')
}

/**
 * MKT-016 (WM-41, WM-245): the buyer's squad counts its pending arrivals against the 32: at 32 with them a purchase still
 * opens (no longer rejected squad-full), at 31 it opens too; the seller's minimums discount its pending departures: a sale
 * that its role's minimum allows alone breaks it once another clone of the role is pending out; the purchase still opens,
 * and waits once agreed.
 */
export function mkt016(): void {
  const s = atMatchday(SEED, MD), w = s.world, user = w.userClubId!
  rich(w, [user])
  const ts = targets(w)
  const room = WM41.max - squad(w, user).length
  assert.ok(room >= 1 && ts.length > room + 1)
  const x = ts[room]
  for (const c of ts.slice(0, room)) pending(w, c, user, 1, WINTER)
  // at 32 with the pending arrivals the purchase still opens (no longer refused squad-full)
  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK })
  const first = s.world.market!.negotiations.at(-1)!
  assert.deepEqual([first.kind, first.cloneId, first.status], ['purchase', x.id, 'open'])
  ok(s, { type: 'walk-away', negotiationId: first.id })
  w.pendingTransfers!.pop()
  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK })

  // a seller one clone above a role's minimum, its budget at or above 0 (no WM-90 replacement)
  const t = copy(w), tw = t.world
  delete tw.pendingTransfers
  delete tw.market
  let found: { a: Clone; b: Clone } | null = null
  for (const k of aiClubs(tw)) {
    for (const r of ['P', 'D', 'M', 'F'] as const) {
      const of = squad(tw, k).filter((c) => c.role === r && ambitionZ(c) <= 0.5 && c.joinedSeason !== tw.season)
      if (squad(tw, k).filter((c) => c.role === r).length === WM41.roleMin[r] + 1 && squad(tw, k).length > WM41.min + 1 && of.length >= 2) { found = { a: of[0], b: of[1] }; break }
    }
    if (found) break
  }
  assert.ok(found, 'a club one clone above a role minimum')
  const { a, b } = found
  tw.clubs[a.clubId!].finance.budgetK = Math.max(0, tw.clubs[a.clubId!].finance.budgetK)
  assert.equal(releaseKeepsSquad(tw, b), true)
  const buyer = aiClubs(tw).find((k) => k !== a.clubId)!
  pending(tw, a, buyer, 1, WINTER)
  assert.equal(releaseKeepsSquad(tw, b), false, 'the pending departure counts against the role minimum')
  ok(t, { type: 'open-negotiation', cloneId: b.id, feeK: b.marketValueK })
}

/**
 * MKT-017 (WM-245, WM-92, WM-98, WM-109, WM-241, WM-89): a clone with a pending transfer is in no other talks: a purchase of him
 * and the selling user's renewal are rejected clone-in-talks, he leaves the renewal prompts, no AI club's opening picks him, the
 * Accord's sale never does, release-clone refuses him in a window, and the rollover's contract expiry skips him.
 */
export function mkt017(): void {
  const s = atMatchday(SEED, MD), w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  const [x] = targets(w)
  const buyer = aiClubs(w).find((k) => k !== x.clubId)!
  pending(w, x, buyer, 1, WINTER)
  refused(s, { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK }, 'clone-in-talks')
  assert.equal(saleCandidates(s, x.clubId!).some((c) => c.id === x.id), false, 'the Accord does not sell him')

  // the user's own clone, in the last season of his contract and on his list, pending out to an AI club
  const mine = squad(w, user).filter((c) => c.contract && !c.contract.academy).sort((p, q) => p.marketValueK - q.marketValueK || p.id - q.id)
  const u = mine[Math.floor(mine.length / 2)]
  u.contract!.untilSeason = w.season
  assert.ok(renewalPrompts(s).some((p) => p.cloneId === u.id))
  // WM-109: with every clone of the user listed, the AI clubs that would bid for him
  for (const c of mine) c.listed = true
  const tried = (session: Session): Set<number> => {
    const out = new Set<number>(), ww = session.world, day = marketDay(ww, session.derived), scan = newScan(ww)
    for (const k of aiClubs(ww)) aiOpen(ww, session.derived, k, day, scan, (c) => { out.add(c.id); return false })
    return out
  }
  const free = tried(copy(w))
  const v = mine.find((c) => free.has(c.id) && c.id !== u.id) ?? u
  assert.ok(free.has(v.id), 'an AI club would bid for one of the user\'s listed clones')
  pending(w, u, buyer, 1, { window: 'summer', season: 2 })
  if (v.id !== u.id) pending(w, v, buyer, 1, { window: 'summer', season: 2 })
  assert.equal(tried(copy(w)).has(v.id), false, 'no AI club opens for a pending clone')
  refused(s, { type: 'open-negotiation', cloneId: u.id, wageK: u.contract!.wageK, years: 2 }, 'clone-in-talks')
  assert.equal(renewalPrompts(s).some((p) => p.cloneId === u.id), false)
  // release-clone in a window refuses him
  const phase = w.phase
  w.phase = { kind: 'winter-window', day: 2 }
  refused(s, { type: 'release-clone', cloneId: u.id }, 'release-not-allowed')
  w.phase = phase
  // the rollover's expiry skips him and ends another contract of the season
  const other = mine.find((c) => c.id !== u.id && c.id !== v.id)!
  other.contract!.untilSeason = w.season
  w.season += 1
  const items = expireContracts(w)
  assert.equal(items.some((i) => i.cloneId === u.id), false)
  assert.deepEqual([u.clubId, u.contract?.untilSeason], [user, w.season - 1], 'his contract waits for the move')
  assert.ok(items.some((i) => i.cloneId === other.id && i.kind === 'expiry'))
}

/**
 * MKT-018 (WM-245, WM-36, WM-89): transfers pending for the summer window: as summer-window day 1 of season 2 opens, the one whose
 * clone retired at the rollover and the one whose clone left the selling club lapse with no fee; the one whose contract ended
 * with season 1 skipped the expiry and completes on the agreed terms, the fee paid then; none is left.
 */
export function mkt018(): void {
  const s = atMatchday(SEED_018, MD), w = s.world
  delete w.pendingTransfers   // the AI clubs' own pre-agreements of matchdays 1-16 stay out of the count
  const ks = aiClubs(w)
  const young = targets(w).filter((x) => ageOf(x, w.season) < 27 && x.role !== 'P')
  // a clone whose retirement draw at the end of season 1 is below the table's last value, 95% for an outfield clone of 48 or more
  const a = young.find((x) => stream(w.seed, 'retire', 1, x.id).next() < retireProbability(61, x.role, x.longevityShift))!
  const [b, c] = young.filter((x) => x !== a && x.clubId !== a.clubId)
  const sellerOf = (x: Clone) => x.clubId!
  const buyers = ks.filter((k) => ![a, b, c].some((x) => x.clubId === k)).slice(0, 3)
  rich(w, buyers)
  const summer = { window: 'summer', season: 2 } as const
  a.birthSeason = w.season + 1 - 61   // 61 after the rollover's ageing: he retires (WM-36)
  b.contract!.untilSeason = w.season
  const [sa, sb, sc] = [sellerOf(a), sellerOf(b), sellerOf(c)]
  pending(w, a, buyers[0], 700, summer)
  pending(w, b, buyers[1], 800, summer, 25, 3)
  pending(w, c, buyers[2], 900, summer)
  setClub(w, c, ks.find((k) => ![sc, ...buyers].includes(k))!)   // he leaves the selling club before the window
  w.phase = { kind: 'matchday', next: 38 } as World['phase']
  play(s)
  ok(s, { type: 'continue' })
  assert.ok(w.history.retired[a.id], 'he retired at the rollover')
  assert.equal((w.news ?? []).some((i) => i.season === 2 && i.kind === 'expiry' && i.cloneId === b.id), false, 'the expiry skipped him')
  while (w.phase.kind === 'season-end') ok(s, { type: 'auto-draft-youth' })
  assert.deepEqual([w.phase, w.season], [{ kind: 'summer-window', day: 1 }, 2])
  const fin = (k: ClubId) => w.clubs[k].finance.season
  // a club's fees of season 2 are its own purchases and sales of the window's day 1 (the sellers sell other clones there), none for a or c
  const bought = (w.news ?? []).filter((i) => i.season === 2 && i.kind === 'purchase')
  const fees = (k: ClubId) => [bought.filter((i) => i.toClubId === k), bought.filter((i) => i.fromClubId === k)].map((l) => l.reduce((t, i) => t + i.feeK, 0))
  assert.equal(bought.some((i) => i.cloneId === a.id || i.cloneId === c.id), false, 'neither lapsed deal completed')
  assert.deepEqual([fin(buyers[0]).feesOutK, fin(sa).feesInK], [fees(buyers[0])[0], fees(sa)[1]], 'the retired clone\'s deal lapsed with no fee')
  assert.deepEqual([fin(buyers[2]).feesOutK, fin(sc).feesInK], [fees(buyers[2])[0], fees(sc)[1]], 'the deal of the clone who left lapsed with no fee')
  assert.deepEqual([fin(buyers[1]).feesOutK, fin(sb).feesInK], [800, 800])
  const bb = w.clones[b.id]
  assert.deepEqual([bb.clubId, bb.contract], [buyers[1], { wageK: 25, untilSeason: 2 + 3 - 1, academy: false }])
  assert.notEqual(w.clones[c.id].clubId, buyers[2])
  const item = w.news!.find((i) => i.season === 2 && i.kind === 'purchase' && i.cloneId === b.id)!
  assert.deepEqual([item.window, item.day, item.fromClubId, item.toClubId, item.feeK], ['summer', 1, sb, buyers[1], 800])
  assert.equal(w.pendingTransfers, undefined)
}

/**
 * MKT-019 (WM-109, WM-245): on matchdays an AI club opens at most one negotiation, a purchase, on the matchdays m with
 * (m + club id) % 4 = 0, for an upgrade or bench cover only; a club below a role minimum opens nothing for it and no free agent
 * is signed between the windows. A seller's replacement, need (0), opens off the club's turn, as WM-109 allows ("an AI club with
 * a sale of one of its clones waiting for its replacement takes a turn for need (0) alone on every other matchday"; NEG-032
 * and MKT-022 test it), so the turn and the need are checked on the other openings; a club whose upgrade talks of its turn ended
 * with no deal may open on a matchday after (WM-109, MKT-036); at most one a club a matchday on all of them.
 */
export function mkt019(): void {
  const s = atMatchday(SEED, MD), w = s.world
  const ks = aiClubs(w)
  const k = ks.find((j) => (MD + j) % WM109.matchdayEvery === 0)!
  const gks = squad(w, k).filter((c) => c.role === 'P')
  for (const g of gks.slice(1)) setClub(w, g, null)   // below WM-41's 2 goalkeepers
  play(s)
  play(s)
  const opened = (w.market?.negotiations ?? []).filter((n) => n.openedOnMatchday && n.buyerId !== w.userClubId)
  assert.ok(opened.length >= 1, 'AI clubs open negotiations on matchdays')
  const seen = new Set<string>()
  for (const n of opened) {
    assert.equal(n.kind, 'purchase')
    if (n.hidden.need?.kind !== 'replacement') {
      // off its turn a club opens only after the upgrade talks of its last turn ended with no deal
      const turn = (n.openedDay + n.buyerId) % WM109.matchdayEvery === 0
      const again = opened.some((x) => x.buyerId === n.buyerId && x.openedDay < n.openedDay && n.openedDay - x.openedDay < WM109.matchdayEvery
        && (x.openedDay + x.buyerId) % WM109.matchdayEvery === 0 && x.hidden.need?.kind === 'upgrade' && x.status === 'closed')
      assert.ok(turn || again, `club ${n.buyerId} on matchday ${n.openedDay}`)
      assert.ok(n.hidden.need?.kind === 'upgrade' || n.hidden.need?.kind === 'bench', JSON.stringify(n.hidden.need))
    }
    const key = `${n.buyerId}:${n.openedDay}`
    assert.equal(seen.has(key), false, `two openings of club ${n.buyerId} on matchday ${n.openedDay}`)
    seen.add(key)
  }
  assert.equal(opened.some((n) => n.buyerId === k && n.hidden.need?.kind === 'role-minimum'), false)
  assert.equal((w.market?.negotiations ?? []).some((n) => n.kind === 'free-agent'), false)
}

/**
 * MKT-020 (WM-109, WM-245): bids for the user's clones between the windows: on matchday m they may open only when the draw of
 * stream(seed, 'user-bids', season, m) is below 1/4, about a quarter of the matchdays; then at most one opens, and none while an
 * AI bid for a user's clone opened on a matchday is still open; on a matchday the draw closes, none.
 */
export function mkt020(): void {
  let open = 0, all = 0
  for (let season = 1; season <= 40; season++) for (let m = 1; m <= 37; m++) { all++; if (userBidsOpen('mkt-020', season, m)) open++ }
  assert.ok(Math.abs(open / all - 1 / WM109.userBidEvery) < 0.04, `${open} of ${all}`)

  // a slider with no stored row reads 3, so the synthetic pack's matches changed and g17e's matchdays 17–24 drew no bid
  // for the user's clones; seed g17e-3's matchdays 5–12 drew one. A sale at its seller's minimum waits for the seller's
  // replacement, which changes the summer window's deals, and g17e-3's matchdays 5–12 draw none; seed g17e-1's draw one. An
  // AI club bids for no clone who would refuse it (WM-97), which changes the summer window's deals again; g17e-1's open matchdays
  // draw none, g17e-10's matchday 7 draws one (on main's code 4 bids over the open matchdays 5–12 of 12 seeds, now 3). The
  // sellers' and the clones' draws change the deals again; g17e-10's open matchdays draw none, g17e-1's draw one (seeds g17e-1 to
  // g17e-16: 4 bids over 3 seeds). The starting budgets of WM-46 change the summer's deals once more; g17e-1's open matchdays
  // draw none, g17e-5's matchday 6 draws one.
  const md = 5, base = atMatchday(SEED_020, md), bw = base.world, user = bw.userClubId!
  rich(bw, aiClubs(bw))
  for (const c of squad(bw, user)) c.listed = true
  const gate = (m: number) => userBidsOpen(bw.seed, bw.season, m)
  const bidsOn = (w: World, m: number) => (w.market?.negotiations ?? []).filter((n) => n.sellerId === user && n.openedDay === m && n.openedOnMatchday && n.buyerId !== user)
  const opens = [md, md + 1, md + 2, md + 3, md + 4, md + 5, md + 6, md + 7].filter(gate)
  const shut = [md, md + 1, md + 2, md + 3].find((m) => !gate(m))!
  assert.ok(opens.length >= 1 && shut !== undefined)
  // on the open matchdays, at most one bid each, and at least one over them
  const s = copy(bw)
  let total = 0
  for (;;) {
    const p = s.world.phase
    if (p.kind !== 'matchday') { toMatchday(s); continue }   // the winter window after matchday 19
    if (p.next > opens.at(-1)!) break
    const m = p.next
    play(s)
    const n = bidsOn(s.world, m).length
    if (opens.includes(m)) { assert.ok(n <= 1, `${n} bids on matchday ${m}`); total += n } else assert.equal(n, 0, `bids on matchday ${m} with the draw closed`)
  }
  assert.ok(total >= 1, 'an AI club bid for a user\'s clone on an open matchday')
  // none while one is open: a bid opened on the matchday before, countered by the user so that it waits for the AI buyer
  const t = copy(bw), tw = t.world, m0 = opens[0]
  for (;;) {
    if (tw.phase.kind !== 'matchday') toMatchday(t)
    else if (tw.phase.next < m0) play(t)
    else break
  }
  const k = aiClubs(tw)[0], u = squad(tw, user).sort((p, q) => q.marketValueK - p.marketValueK)[0]
  openNegotiation(t, k, u.id, { feeK: u.marketValueK }, { limitK: u.marketValueK, need: UPGRADE })
  const held = lastNegotiation(tw)
  assert.equal(held.openedOnMatchday, true)
  ok(t, { type: 'counter', negotiationId: held.id, feeK: 10 * u.marketValueK })
  play(t, new Set([held.id]))
  assert.equal(held.status, 'open')
  assert.deepEqual(bidsOn(tw, m0).filter((n) => n.id !== held.id), [], 'no new bid while one is open')
}

/**
 * NWS-029 (WM-113, WM-245): a purchase agreed on a matchday publishes a pre-agreement item (window season, the matchday, the
 * clubs, fee, wage, length, bidders and the window he joins in); as that window opens a purchase item with the window's name,
 * day 1 and bidders; the Home's news lists the pre-agreement among the season's deals.
 */
export function nws029(): void {
  const d = agreedDeal()
  const pre = d.afterAccept.news!.at(-1)!
  assert.deepEqual(pre, {
    season: 1, window: 'season', day: MD + 1, kind: 'pre-agreement', cloneId: d.x.id, fromClubId: d.seller, toClubId: d.user, feeK: d.feeK, wageK: d.wageK,
    years: d.years, name: null, bidders: 1, joins: WINTER,
  })
  const m = movedDeal(), item = m.s.world.news!.find((i) => i.kind === 'purchase' && i.cloneId === d.x.id)!
  assert.deepEqual(item, {
    season: 1, window: 'winter', day: 1, kind: 'purchase', cloneId: d.x.id, fromClubId: d.seller, toClubId: d.user, feeK: d.feeK, wageK: d.wageK,
    years: d.years, name: null, bidders: 1,
  })
  const transfers = view<TransfersView>(d.s, { type: 'transfers' })
  const shown = transfers.items.find((i) => i.kind === 'pre-agreement' && i.cloneId === d.x.id)!
  assert.deepEqual([shown.joins, shown.bidders], [WINTER, 1])
  assert.ok(transfers.items.filter((i) => i.kind !== 'pre-agreement').every((i) => i.joins === null))
  const home = runQuery(d.s, { type: 'newspaper' }) as { deals: { kind: string; cloneId: number }[] }
  assert.ok(home.deals.some((i) => i.kind === 'pre-agreement' && i.cloneId === d.x.id))
}

/**
 * VIS-031 (WM-245): the views of pending transfers: the market's counters carry the committed fees and the pending arrivals and
 * its `joins` the window a purchase agreed now joins in (null in a window); finances carry the committed fees; the clone card a
 * pending mark (in, out, null); the squad view the club's pending departures and arrivals; the negotiations view the
 * pre-agreement's window; every view passes assertViewShape.
 */
export function vis031(): void {
  const d = agreedDeal(), s = copy(d.s.world), w = s.world, user = d.user
  const mine = squad(w, user).filter((c) => c.contract && !c.contract.academy)
  const u = mine[0], k = aiClubs(w).find((j) => j !== d.seller && !(w.pendingTransfers ?? []).some((p) => p.buyerId === j))!
  const out = pending(w, u, k, 300, WINTER, 15, 1)
  const market = view<MarketView>(s, { type: 'market', filter: {} })
  assert.deepEqual([market.counters!.committedK, market.counters!.pendingArrivals, market.counters!.squad], [d.feeK, 1, squad(w, user).length])
  assert.deepEqual(market.joins, WINTER)
  const fin = view<FinancesView>(s, { type: 'finances' })
  assert.equal(fin.committedK, d.feeK)
  assert.equal(view<FinancesView>(s, { type: 'finances', clubId: k }).committedK, 300)
  assert.deepEqual(view<CloneCardView>(s, { type: 'clone', cloneId: d.x.id }).pending, { direction: 'in', window: 'winter', season: 1, clubId: d.seller, nextSeason: false })
  assert.deepEqual(view<CloneCardView>(s, { type: 'clone', cloneId: u.id }).pending, { direction: 'out', window: 'winter', season: 1, clubId: k, nextSeason: false })
  assert.equal(view<CloneCardView>(s, { type: 'clone', cloneId: mine[1].id }).pending, null)
  const sq = view<SquadView>(s, { type: 'squad', clubId: user })
  assert.deepEqual(sq.departures, [{ cloneId: u.id, clubId: k, window: 'winter', season: 1, feeK: 300, wageK: out.wageK, years: 1, nextSeason: false }])
  assert.equal(sq.arrivals.length, 1)
  assert.deepEqual({ ...sq.arrivals[0], row: sq.arrivals[0].row.cloneId }, {
    row: d.x.id, clubId: d.seller, window: 'winter', season: 1, feeK: d.feeK, wageK: d.wageK, years: d.years, nextSeason: false,
  })
  assert.equal(sq.rows.some((r) => r.cloneId === d.x.id), false, 'an arrival is not in the squad yet')
  const negs = view<NegotiationsView>(s, { type: 'negotiations' })
  const ended = negs.ended.find((n) => n.negotiationId === d.n.id)!
  assert.deepEqual([ended.status, ended.joins], ['completed', WINTER])
  for (const n of [...negs.items, ...negs.ended.filter((x) => x !== ended)]) assert.equal(n.joins, null)
  // in a window there is no matchday purchase to join a later window
  w.phase = { kind: 'winter-window', day: 2 }
  assert.equal(view<MarketView>(s, { type: 'market', filter: {} }).joins, null)
}

/**
 * MKT-021 (WM-41, WM-42, WM-245): the rollover's AI upkeep runs before the summer window's pending transfers move, so it counts a
 * club's arrivals due then against its 30 and leaves its departures due then out of its minimums: a buyer at 29 eligible with one
 * summer arrival and two academy clones turning 16 trims to 29 of its own, and a seller at a role's minimum with that minimum's
 * clone pending out signs one of the role, so on summer-window day 1 both clubs are inside WM-41.
 */
export function mkt021(): void {
  const s = atMatchday(SEED, MD), w = s.world
  delete w.pendingTransfers   // the AI clubs' own pre-agreements of matchdays 1-16 stay out of the count
  delete w.market
  const ks = aiClubs(w)
  const academy = (k: ClubId) => Object.values(w.clones).filter((c) => c.clubId === k && !eligible(w, c)).sort((a, b) => a.id - b.id)
  const buyer = ks.find((k) => academy(k).length >= 2)!
  assert.ok(buyer, 'an AI club with two academy clones')
  // the seller: another AI club, its defenders cut to WM-41's minimum, one of them pending out to the buyer
  const seller = ks.find((k) => k !== buyer && squad(w, k).filter((c) => c.role === 'D').length >= WM41.roleMin.D && squad(w, k).length - squad(w, k).filter((c) => c.role === 'D').length + WM41.roleMin.D > WM41.min)!
  // a clone on loan at either club becomes its own, as he would go back to his owner at the rollover
  for (const k of [buyer, seller]) for (const c of squad(w, k)) delete c.loan
  for (const c of squad(w, seller).filter((x) => x.role === 'D').slice(WM41.roleMin.D)) { setClub(w, c, null); c.contract = null }
  const x = squad(w, seller).find((c) => c.role === 'D')!
  // the buyer at 29 eligible: free agents in, or its own clones out
  const free = Object.values(w.clones).filter((c) => c.clubId === null && eligible(w, c) && c.id !== x.id).sort((a, b) => a.id - b.id)
  while (squad(w, buyer).length < WM41.max - 1) { const f = free.pop()!; setClub(w, f, buyer); f.contract = { wageK: 1, untilSeason: w.season + 2, academy: false } }
  while (squad(w, buyer).length > WM41.max - 1) { const c = squad(w, buyer).at(-1)!; setClub(w, c, null); c.contract = null }
  // no retirement and no expiry at the rollover at either club; two of the buyer's academy clones turn 16 with season 2
  for (const k of [buyer, seller]) {
    for (const c of squad(w, k)) { c.birthSeason = w.season - 24; if (c.contract) c.contract.untilSeason = w.season + 2 }
  }
  for (const c of academy(buyer).slice(0, 2)) c.birthSeason = w.season + 1 - WM39.eligibleAge
  rich(w, [buyer])
  pending(w, x, buyer, 1, { window: 'summer', season: 2 })
  assert.equal(squad(w, buyer).length + 1, WM41.max, 'the arrival fills the buyer\'s 30')
  assert.equal(squad(w, seller).filter((c) => c.role === 'D').length, WM41.roleMin.D, 'the departing defender is one of the seller\'s minimum')
  w.phase = { kind: 'matchday', next: 38 } as World['phase']
  play(s)
  ok(s, { type: 'continue' })
  while (w.phase.kind === 'season-end') ok(s, { type: 'auto-draft-youth' })
  assert.deepEqual([w.phase, w.season], [{ kind: 'summer-window', day: 1 }, 2])
  assert.equal(w.clones[x.id].clubId, buyer, 'the pending transfer moved')
  assert.ok(squad(w, buyer).length <= WM41.max, `the buyer holds ${squad(w, buyer).length} eligible clones`)
  for (const r of ['P', 'D', 'M', 'F'] as const) {
    assert.ok(squad(w, seller).filter((c) => c.role === r).length >= WM41.roleMin[r], `the seller holds its ${r} minimum`)
  }
  assert.ok(squad(w, seller).length >= WM41.min, `the seller holds ${squad(w, seller).length} eligible clones`)
}

/**
 * WM-147, WM-245: a free agent an AI club agrees on a matchday joins as the next window opens (a pending transfer
 * with no seller and no fee) and wears from his arrival a number his new club leaves free: the first free number of his slot's row,
 * else the lowest free number from 12.
 */
export function matchdayFreeAgentNumber(): void {
  const s = atMatchday(SEED, MD), w = s.world, user = w.userClubId!
  const k = aiClubs(w)[0], fa = freeAgents(w).sort((a, b) => a.id - b.id)[0]
  assert.ok(fa, 'a free agent on matchday 17')
  rich(w, [k])
  openNegotiation(s, k, fa.id, null, { limitK: null, need: UPGRADE })
  const m = lastNegotiation(w)
  assert.equal(m.kind, 'free-agent')
  Object.assign(m, { stage: 'terms', turn: 'clone', terms: { round: 1, demandWageK: 10, demandYears: 2, offerWageK: 10, offerYears: 2, askWageK: 10 } })
  const held = new Set(Object.values(w.clones).filter((c) => c.clubId === k).map((c) => c.shirt))
  const row: readonly number[] = (WM147.classic as Partial<Record<string, readonly number[]>>)[fa.mainPosition] ?? []
  let free = row.find((n) => !held.has(n)) ?? WM147.rest
  while (held.has(free)) free++
  completeDeal(s, m, 10, 2, MD)
  assert.equal(w.clones[fa.id].clubId, null, 'the free agent stays a free agent until the window opens')
  assert.equal(w.clones[fa.id].shirt, null, 'no shirt until he joins')
  const p = pendingOf(w, fa.id)
  assert.ok(p, 'the deal is a pending signing')
  assert.deepEqual([p.buyerId, p.sellerId, p.feeK, p.window, p.season], [k, null, 0, 'winter', w.season])
  w.pendingTransfers = w.pendingTransfers!.filter((x) => x.cloneId === fa.id)
  w.phase = { kind: 'winter-window', day: 1 } as World['phase']
  openWindowTransfers(s)
  assert.deepEqual([w.clones[fa.id].clubId, w.clones[fa.id].shirt], [k, free])
  assert.notEqual(k, user)
}
