// Rows of WM-41, WM-109: an eligible squad holds up to 32 clones. A purchase
// or a free-agent signing agreed at a full buyer's squad waits for a free place (place 1) instead of ending squad-full; an AI club
// opens talks with fewer than 32 eligible clones plus pending signings; the summer check names a squad outside 22 to 32.
// The rows assert 32 itself, never WM41.max, so they fail on an engine whose maximum is 30.
// Run by squad-32.test.ts and by specs/adapters/market.ts.
import assert from 'node:assert/strict'

import {
  WM39, aiOpen, ageOf, ambitionZ, buildPackIndex, createCareer, marketDay, newScan,
  pendingOf, releaseKeepsSquad, setClub, squadProblems,
  type Clone, type ClubId, type MarketNeed, type Negotiation, type PendingTransfer, type Role, type Session, type World,
} from '../src/index.ts'
import { copyOf, ok, settle } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const SEED = 'g17r'
const RICH = 5_000_000
/** WM-41's range as the engine sets it. */
const MIN = 22, MAX = 32
const ROLE_MIN: Record<Role, number> = { P: 2, D: 6, M: 6, F: 4 }

const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squad = (w: World, k: ClubId | null) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c)).sort((a, b) => a.id - b.id)
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const rich = (w: World, ks: ClubId[]) => { for (const k of ks) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH }) }
const negs = (w: World): Negotiation[] => w.market?.negotiations ?? []
const inTalks = (w: World, c: Clone) => negs(w).some((n) => n.status === 'open' && n.cloneId === c.id) || pendingOf(w, c.id) !== undefined

const advance = (s: Session, keep: ReadonlySet<number> = new Set()) => { settle(s, keep); return ok(s, { type: 'advance-window-day' }) }
const copy = (w: World): Session => copyOf(pack, w)
let day1: World | null = null
/** The career on SEED at summer-window day 1 of season 1, after Auto-complete draft. */
function career(): Session {
  if (!day1) {
    const s = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[0], ...testUser(pack) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    day1 = s.world
  }
  return copy(day1)
}
/** Clone `c` moved by hand to club `k` on a two-season contract. */
function join(w: World, c: Clone, k: ClubId): void {
  setClub(w, c, k)
  c.contract = { wageK: 10, untilSeason: w.season + 1, academy: false }
  c.freeSeasons = 0
}
/** A pending transfer made by hand, joining in this season's winter window. */
function pending(w: World, c: Clone, buyerId: ClubId): PendingTransfer {
  const p: PendingTransfer = {
    cloneId: c.id, buyerId, sellerId: c.clubId!, feeK: 1, wageK: 20, years: 2, agreedSeason: w.season, agreedMatchday: 1,
    window: 'winter', season: w.season, bidders: 1,
  }
  ;(w.pendingTransfers ??= []).push(p)
  return p
}
/**
 * Club `k` brought by hand to `n` eligible clones: outfield free agents join it, then outfield clones of other AI clubs (never
 * a club in `keep`, never a clone in talks), or its own outfield clones above their role's minimum leave to free agency.
 */
function fill(w: World, k: ClubId, n: number, keep: readonly ClubId[] = []): void {
  const donors = () => [
    ...squad(w, null),
    ...aiClubs(w).filter((x) => x !== k && !keep.includes(x)).flatMap((x) => squad(w, x)),
  ].filter((c) => c.role !== 'P' && !inTalks(w, c))
  while (squad(w, k).length < n) {
    const c = donors()[0]
    assert.ok(c, `a clone to bring club ${k} to ${n}`)
    join(w, c, k)
  }
  while (squad(w, k).length > n) {
    const c = squad(w, k).reverse().find((x) => x.role !== 'P' && squad(w, k).filter((y) => y.role === x.role).length > ROLE_MIN[x.role] && !inTalks(w, x))
    assert.ok(c, `a clone club ${k} can release to reach ${n}`)
    setClub(w, c, null)
    c.contract = null
  }
  assert.equal(squad(w, k).length, n)
}
/** An AI club's settled clone in no talks whose sale keeps its club legal, with its club; that club is made rich. */
function target(w: World): Clone {
  for (const k of aiClubs(w)) {
    const c = squad(w, k).find((x) => x.role !== 'P' && ambitionZ(x) <= 0.5 && x.joinedSeason !== w.season && !inTalks(w, x) && releaseKeepsSquad(w, x)
      && x.contract !== null && !x.contract.academy && squad(w, k).filter((y) => y.role === x.role).length > ROLE_MIN[x.role] + 1 && squad(w, k).length > MIN + 1)
    if (c) return c
  }
  throw new Error('no settled clone to buy')
}
/**
 * The user's purchase of `c` at its market value, the seller's reservation price set to it and its answer draw pinned to a yes,
 * so the seller agrees on its next answer, and the clone's taste for the move pinned high, so he talks terms.
 */
function buy(s: Session, c: Clone): Negotiation {
  ok(s, { type: 'open-negotiation', cloneId: c.id, feeK: c.marketValueK })
  const n = negs(s.world).at(-1)!
  assert.equal(n.cloneId, c.id)
  n.hidden.reservationK = c.marketValueK
  s.harness = { ...s.harness, answerU: (m) => (m.id === n.id ? 0 : undefined), taste: (m) => (m.id === n.id ? 10 : undefined) }
  return n
}
/** The user's purchase of `c` taken to personal terms with the clone's ask waiting for the user. */
function toTerms(s: Session, c: Clone): Negotiation {
  const n = buy(s, c)
  advance(s, new Set([n.id]))
  assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'buyer'], 'the seller agreed and the clone asks his terms')
  return n
}

/**
 * MKT-023 (WM-41, WM-99, WM-245): a purchase that brings the buyer to 32 eligible clones completes; one that would bring it
 * to 33, its pending arrivals counted, waits for a free place instead of being refused: the user at 31 buys and holds 32; at 30
 * with one pending arrival he buys; at 31 with one pending arrival, and at 32, his opening is accepted; a purchase agreed at 31
 * whose clone has his counter to answer waits with place 1 when a pending arrival has come in before the clone accepts.
 */
export function mkt023(): void {
  const base = career(), w0 = base.world, u = w0.userClubId!
  const t = target(w0), seller = t.clubId!
  // at 31: the purchase completes and the squad holds 32
  {
    const s = copy(w0), w = s.world
    rich(w, [u, seller])
    fill(w, u, MAX - 1, [seller])
    const n = toTerms(s, w.clones[t.id])
    ok(s, { type: 'accept', negotiationId: n.id })
    assert.equal(n.status, 'completed')
    assert.equal(w.clones[t.id].clubId, u)
    assert.equal(squad(w, u).length, MAX)
  }
  // at 30 with one pending arrival: it completes, 31 eligible and the arrival making 32
  {
    const s = copy(w0), w = s.world
    rich(w, [u, seller])
    fill(w, u, MAX - 2, [seller])
    const other = squad(w, aiClubs(w).find((k) => k !== seller)!).find((c) => c.role !== 'P' && !inTalks(w, c))!
    pending(w, other, u)
    const n = toTerms(s, w.clones[t.id])
    ok(s, { type: 'accept', negotiationId: n.id })
    assert.equal(n.status, 'completed')
    assert.equal(squad(w, u).length + 1, MAX)
  }
  // at 31 with one pending arrival, and at 32: the opening is accepted, not refused squad-full
  {
    const s = copy(w0), w = s.world
    rich(w, [u, seller])
    fill(w, u, MAX - 1, [seller])
    const other = squad(w, aiClubs(w).find((k) => k !== seller)!).find((c) => c.role !== 'P' && !inTalks(w, c))!
    pending(w, other, u)
    ok(s, { type: 'open-negotiation', cloneId: t.id, feeK: t.marketValueK })
    const first = s.world.market!.negotiations.at(-1)!
    assert.deepEqual([first.kind, first.cloneId, first.status], ['purchase', t.id, 'open'])
    ok(s, { type: 'walk-away', negotiationId: first.id })
    w.pendingTransfers!.pop()
    fill(w, u, MAX, [seller])
    ok(s, { type: 'open-negotiation', cloneId: t.id, feeK: t.marketValueK })
    const second = s.world.market!.negotiations.at(-1)!
    assert.deepEqual([second.kind, second.cloneId, second.status], ['purchase', t.id, 'open'])
  }
  // agreed at 31, the user's counter at the clone's ask waiting for him; a pending arrival comes in; the clone's yes waits place 1
  {
    const s = copy(w0), w = s.world
    rich(w, [u, seller])
    fill(w, u, MAX - 1, [seller])
    const n = toTerms(s, w.clones[t.id])
    ok(s, { type: 'counter', negotiationId: n.id, wageK: n.terms!.askWageK, years: n.terms!.offerYears ?? n.terms!.demandYears })
    assert.equal(n.turn, 'clone')
    const other = squad(w, aiClubs(w).find((k) => k !== seller)!).find((c) => c.role !== 'P' && !inTalks(w, c))!
    pending(w, other, u)
    advance(s, new Set([n.id]))
    assert.deepEqual([n.status, n.turn, n.waiting?.place], ['open', 'clone', 1])
    assert.equal(w.clones[t.id].clubId, seller)
    assert.equal(squad(w, u).length, MAX - 1)
  }
}

/** The candidates AI club `k`'s window opening tries, in order, each refused, with the need it serves. */
function tries(s: Session, k: ClubId): { x: Clone; need: MarketNeed }[] {
  const w = s.world, day = marketDay(w, s.derived), got: { x: Clone; need: MarketNeed }[] = []
  aiOpen(w, s.derived, k, day, newScan(w), (x, need) => { got.push({ x, need }); return true })
  return got
}
/** AI club `k` cut to one goalkeeper (the others freed), so its first need is WM-41's goalkeeper minimum, and made rich. */
function oneKeeper(w: World, k: ClubId): void {
  for (const c of squad(w, k).filter((x) => x.role === 'P').slice(1)) { setClub(w, c, null); c.contract = null; c.freeSeasons = 0 }
  for (const n of negs(w)) if (n.buyerId === k && n.status === 'open' && n.kind !== 'renewal') Object.assign(n, { status: 'closed', end: 'walked-away' })
  rich(w, [k])
}

/**
 * MKT-024 (WM-109, WM-41): an AI club with fewer than 32 eligible clones plus pending signings opens talks, one with 32 does
 * not: a club one goalkeeper short of WM-41's minimum, at 31 eligible clones, tries a goalkeeper for that minimum; at 32 it
 * tries none; at 30 with one pending arrival it tries, at 31 with one it tries none; at 30 with one purchase of its own open it
 * tries, at 31 with one it tries none.
 */
export function mkt024(): void {
  const base = career(), w0 = base.world
  const k = aiClubs(w0)[0]
  const at = (n: number, extra: 'none' | 'pending' | 'talks'): { x: Clone; need: MarketNeed }[] => {
    const s = copy(w0), w = s.world
    oneKeeper(w, k)
    fill(w, k, n)
    if (extra === 'pending') pending(w, squad(w, aiClubs(w).find((x) => x !== k)!).find((c) => c.role !== 'P' && !inTalks(w, c))!, k)
    if (extra === 'talks') {
      const c = squad(w, aiClubs(w).find((x) => x !== k)!).find((x) => x.role !== 'P' && !inTalks(w, x))!
      const n: Negotiation = {
        id: Math.max(0, ...negs(w).map((x) => x.id)) + 1, kind: 'purchase', buyerId: k, sellerId: c.clubId, cloneId: c.id, openedDay: 1, status: 'open',
        end: null, stage: 'fee', turn: 'seller', fee: { round: 1, offerK: 1, counterK: null, agreedK: null, rivalK: null }, terms: null,
        hidden: { reservationK: null, reservationWageK: null, limitK: 1, need: { kind: 'squad-minimum' } },
      }
      ;(w.market ??= { negotiations: [], nextNegotiationId: 1 }).negotiations.push(n)
    }
    return tries(s, k)
  }
  const first = at(MAX - 1, 'none')
  assert.ok(first.length > 0, 'at 31 the club tries a candidate')
  assert.deepEqual([first[0].x.role, first[0].need], ['P', { kind: 'role-minimum', role: 'P' }])
  assert.deepEqual(at(MAX, 'none'), [], 'at 32 the club opens nothing')
  assert.ok(at(MAX - 2, 'pending').length > 0, 'at 30 with one pending arrival the club tries a candidate')
  assert.deepEqual(at(MAX - 1, 'pending'), [], 'at 31 with one pending arrival the club opens nothing')
  assert.ok(at(MAX - 2, 'talks').length > 0, 'at 30 with one purchase open the club tries a candidate')
  assert.deepEqual(at(MAX - 1, 'talks'), [], 'at 31 with one purchase open the club opens nothing')
}

/**
 * MKT-025 (WM-41, WM-91): through the summer window the user's squad problem names a squad outside 22 to 32: at 21 and at 33
 * eligible clones a squad-size problem with that count, at 22 and at 32 none.
 */
export function mkt025(): void {
  const s = career(), w = s.world, u = w.userClubId!
  const sizeProblems = (n: number) => { fill(w, u, n); return squadProblems(w, u).filter((p) => p.code === 'squad-size') }
  assert.deepEqual(sizeProblems(MIN - 1), [{ code: 'squad-size', count: MIN - 1 }])
  assert.deepEqual(sizeProblems(MIN), [])
  assert.deepEqual(sizeProblems(MAX), [])
  assert.deepEqual(sizeProblems(MAX + 1), [{ code: 'squad-size', count: MAX + 1 }])
}
