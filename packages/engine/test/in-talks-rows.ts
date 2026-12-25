// Rows of WM-92, WM-93, WM-99, WM-109, DEC-111: a club may bid for a clone whose fee another club agreed; the seller answers
// that bid against the higher of its price and the agreed fee; a yes agrees the new buyer's fee and opens his personal terms
// while the first club's talks go on beside them (the first club's terms do not end `taken-over`: no transfer-news item
// reports them and, when the first club is the user's, no answer reaches his Home); an AI club joins those talks only under
// WM-109's rule for a listed clone; the cap of 3 bids a clone counts AI clubs' bids, and the bars that stay still refuse.
// Run by in-talks.test.ts and by specs/adapters/market.ts.
import assert from 'node:assert/strict'

import * as engine from '../src/index.ts'
import {
  WM39, ageOf, ambitionZ, buildPackIndex, createCareer, endChance, managersOf, marketDay, openNegotiation,
  pendingOf, saleKeepsSquad, stepNegotiation, yesChance,
  type Clone, type CloneId, type ClubId, type Negotiation, type PendingTransfer, type Session, type World,
} from '../src/index.ts'
import { talksMarks } from '../src/views.ts'
import { notKey } from './key-clones.ts'
import { copyOf, ok, refused, settle } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const SEED = 'g17u'
const RICH = 5_000_000
/** The pinned taste of a clone who joins any buyer, and of one who refuses (WM-97). */
const JOINS = 10, REFUSES = -10

const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squad = (w: World, k: ClubId | null) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c)).sort((a, b) => a.id - b.id)
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const negs = (w: World): Negotiation[] => w.market?.negotiations ?? []
const openOf = (w: World, c: Clone) => negs(w).filter((n) => n.status === 'open' && n.cloneId === c.id)
const copy = (w: World): Session => copyOf(pack, w)
let day1: World | null = null
/** The career on SEED at summer-window day 1 of season 1, after Auto-complete draft. */
function career(seed = SEED): Session {
  if (seed !== SEED) {
    const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    return s
  }
  if (!day1) {
    const s = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[0], ...testUser(pack) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    day1 = s.world
  }
  return copy(day1)
}

/**
 * The cast: `x` an AI club's settled clone in no talks whose sale keeps its club legal (so no deal waits for a replacement), of
 * club `seller`; `buyers` four other AI clubs; every one of them rich.
 */
function cast(s: Session): { x: Clone; seller: ClubId; buyers: ClubId[] } {
  const w = s.world, ordinary = notKey(w)
  for (const k of aiClubs(w)) {
    const x = squad(w, k).find((c) => ordinary(c) && c.role !== 'P' && ambitionZ(c) <= 0.5 && c.joinedSeason !== w.season && openOf(w, c).length === 0 && !pendingOf(w, c.id)
      && c.contract !== null && !c.contract.academy && saleKeepsSquad(w, c) && squad(w, k).filter((y) => y.role === c.role).length > 7)
    if (!x) continue
    const buyers = aiClubs(w).filter((b) => b !== k).slice(0, 4)
    for (const b of [k, ...buyers, w.userClubId!]) Object.assign(w.clubs[b].finance, { budgetK: RICH, expectedRevenueK: RICH })
    return { x, seller: k, buyers }
  }
  throw new Error('no settled clone to buy')
}
/** An AI club's bid for `x` at `feeK`, opened as WM-110 would, with a bid limit well above it. */
function aiBid(s: Session, buyer: ClubId, x: Clone, feeK: number): Negotiation {
  openNegotiation(s, buyer, x.id, { feeK }, { limitK: 3 * feeK, need: { kind: 'bench', cloneId: x.id } }, marketDay(s.world, s.derived))
  const n = negs(s.world).at(-1)!
  assert.deepEqual([n.buyerId, n.cloneId, n.stage, n.turn], [buyer, x.id, 'fee', 'seller'])
  return n
}
/** The seller's answer draws pinned per negotiation id (any other draw seeded), and the clone's taste for each talks. */
function pin(s: Session, u: Record<number, number>, taste: Record<number, number> = {}): void {
  s.harness = { ...s.harness, answerU: (n) => u[n.id], taste: (n) => taste[n.id] ?? JOINS }
}
/** One step of `n` as window day 2 begins (WM-91), with the day's memo. */
const step = (s: Session, n: Negotiation) => stepNegotiation(s, n, false, 2, marketDay(s.world, s.derived))
/** AI club `a`'s bid for `x` taken to personal terms at fee `agreedK`: the seller's yes pinned, the clone joins, A's first wage offer made. */
function agreed(s: Session, a: ClubId, x: Clone, agreedK: number): Negotiation {
  const n = aiBid(s, a, x, agreedK)
  pin(s, { [n.id]: 0 })
  step(s, n)
  assert.deepEqual([n.status, n.stage, n.turn, n.fee!.agreedK], ['open', 'terms', 'clone', agreedK], 'A agreed the fee and offered its terms')
  return n
}
const lastNeg = (w: World) => negs(w).at(-1)!

/**
 * MKT-026 (WM-92, WM-93; before it, the yes ended A's personal terms taken-over): while AI club A negotiates personal terms
 * for `x`, its fee A agreed, the user's bid opens; the seller, its price R set to half of A, answers the user's offer F = 0.9 A
 * against max(R, A): with a draw between the yes and the end chances of F / max(R, A) (a yes against R alone) it counters at the
 * larger of R and 10% above max(F, A), telling A as the rival fee; with a draw under the yes chance it agrees F and the user's
 * personal terms open beside A's, which stay open. With the counter standing, A's personal terms complete, X joins A, and the
 * user's bid closes outbid.
 */
export function mkt026(): void {
  const base = career(), w0 = base.world
  const { x, buyers: [a] } = cast(base)
  const A = Math.max(100, x.marketValueK)
  const nA = agreed(base, a, x, A)
  const F = Math.floor(0.9 * A), R = Math.floor(A / 2)
  ok(base, { type: 'open-negotiation', cloneId: x.id, feeK: F })
  const nU = lastNeg(base.world)
  assert.deepEqual([nU.buyerId, nU.cloneId, nU.stage, nU.turn, nU.status], [w0.userClubId, x.id, 'fee', 'seller', 'open'], 'the user\'s bid opened during A\'s terms')
  nU.hidden.reservationK = R
  const P = Math.max(R, A), yes = yesChance(F / P), end = endChance(F / P)
  const uCounter = (yes + (1 - yes) * end + 1) / 2
  assert.ok(uCounter < yesChance(F / R), 'the counter\'s draw would be a yes against R alone')
  // the counter
  const s1 = copy(base.world)
  const u1 = s1.world.market!.negotiations.find((n) => n.id === nU.id)!, a1 = s1.world.market!.negotiations.find((n) => n.id === nA.id)!
  pin(s1, { [nU.id]: uCounter })
  step(s1, u1)
  assert.deepEqual([u1.status, u1.stage, u1.turn], ['open', 'fee', 'buyer'], 'the seller countered')
  assert.equal(u1.fee!.counterK, Math.ceil(Math.max(R, 1.1 * Math.max(F, A))), 'the counter: 10% above the agreed fee')
  assert.equal(u1.fee!.rivalK, A, 'the counter names the fee A agreed as the rival fee')
  assert.deepEqual([a1.status, a1.stage], ['open', 'terms'], 'A\'s terms go on')
  // A's terms complete: X joins A and the user's bid closes outbid
  a1.hidden.reservationWageK = 1
  step(s1, a1)
  assert.equal(a1.status, 'completed', 'the clone agreed A\'s terms')
  assert.equal(s1.world.clones[x.id].clubId, a, 'X joined A')
  assert.deepEqual([u1.status, u1.end], ['closed', 'outbid'], 'the user\'s bid closed outbid as A completed')
  // the yes
  const s2 = copy(base.world)
  const u2 = s2.world.market!.negotiations.find((n) => n.id === nU.id)!, a2 = s2.world.market!.negotiations.find((n) => n.id === nA.id)!
  pin(s2, { [nU.id]: yes / 2 })
  step(s2, u2)
  assert.deepEqual([u2.status, u2.stage, u2.fee!.agreedK], ['open', 'terms', F], 'the seller agreed the user\'s fee')
  assert.deepEqual([a2.status, a2.stage, a2.fee!.agreedK], ['open', 'terms', A], 'A\'s personal terms stay open beside the user\'s')
}

/**
 * MKT-027 (WM-93, WM-113; before it, a yes to B ended the user's talks taken-over with a news item and a Home answer): the
 * user's bid for `x` agreed and his personal terms open; AI club B bids 1.2 times his fee and the seller says yes: B agrees its fee
 * and talks terms, the user's talks stay open beside them with no answer on his Home, no taken-over item and no fell-through item.
 * Had the clone refused B, the user's terms would go on and B's talks end refused. With AI clubs on both sides the first club's
 * talks stay open and no item is published.
 */
export function mkt027(): void {
  const base = career()
  const { x, buyers: [, b] } = cast(base)
  const U = Math.max(100, x.marketValueK)
  ok(base, { type: 'open-negotiation', cloneId: x.id, feeK: U })
  const nU = lastNeg(base.world)
  pin(base, { [nU.id]: 0 })
  step(base, nU)
  assert.deepEqual([nU.status, nU.stage, nU.turn, nU.fee!.agreedK], ['open', 'terms', 'buyer', U], 'the user\'s fee agreed, his terms open')
  const B = Math.ceil(1.2 * U)
  const nB = aiBid(base, b, x, B)
  // the clone refuses B: the user's terms go on
  const s0 = copy(base.world)
  pin(s0, { [nB.id]: 0 }, { [nB.id]: REFUSES })
  step(s0, s0.world.market!.negotiations.find((n) => n.id === nB.id)!)
  const r0 = s0.world.market!.negotiations
  assert.deepEqual([r0.find((n) => n.id === nB.id)!.end, r0.find((n) => n.id === nU.id)!.status], ['refused', 'open'], 'the clone refused B and the user\'s terms go on')
  // the seller's yes to B opens B's terms beside the user's (before it, the clone was taken over)
  const s1 = copy(base.world)
  const news0 = (s1.world.news ?? []).length, answers0 = (s1.world.answers ?? []).length
  pin(s1, { [nB.id]: 0 })
  const b1 = s1.world.market!.negotiations.find((n) => n.id === nB.id)!, u1 = s1.world.market!.negotiations.find((n) => n.id === nU.id)!
  const events = step(s1, b1)
  assert.deepEqual([b1.status, b1.stage, b1.fee!.agreedK], ['open', 'terms', B], 'B agreed its fee and talks terms')
  assert.deepEqual([u1.status, u1.stage, u1.turn, u1.fee!.agreedK], ['open', 'terms', 'buyer', U], 'the user\'s terms stay open beside B\'s')
  assert.ok(!events.some((e) => e.type === 'negotiation-updated' && e.negotiationId === nU.id && e.status === 'closed'), 'no closed event for the user\'s terms')
  const answers = (s1.world.answers ?? []).slice(answers0)
  assert.equal(answers.length, 0, 'no answer on the user\'s Home')
  const items = (s1.world.news ?? []).slice(news0)
  assert.equal(items.length, 0, 'no taken-over item and no fell-through item')
  // AI clubs on both sides: the first club's talks stay open and no item is published
  const s2 = career()
  const c2 = cast(s2)
  const n2 = agreed(s2, c2.buyers[0], c2.x, U)
  const m2 = aiBid(s2, c2.buyers[1], c2.x, B)
  const answers2 = (s2.world.answers ?? []).length, news2 = (s2.world.news ?? []).length
  pin(s2, { [m2.id]: 0 })
  step(s2, m2)
  assert.deepEqual([n2.status, n2.stage, n2.fee!.agreedK], ['open', 'terms', U], 'A\'s talks stay open beside B\'s')
  assert.equal((s2.world.answers ?? []).length, answers2)
  assert.equal((s2.world.news ?? []).length, news2, 'no taken-over item between AI clubs')
}

/**
 * MKT-028 (WM-92, WM-109): over the summer window of season 1 on the seeds, the user walking away from every reply: AI clubs open
 * bids for clones whose fee another club agreed (at least one in all), each for a clone on its club's transfer list (WM-95) and
 * for an upgrade or bench cover, never for a role or squad minimum or a replacement; no AI club opens a bid for an unlisted clone
 * in another club's talks, for a clone with a deal agreed and waiting or a pending transfer, and no clone ever holds more than 3
 * AI clubs' open bids.
 */
export function mkt028(): void {
  let joined = 0
  for (const seed of [SEED, 'g17u-2', 'g17u-3']) {
    const s = career(seed), w = s.world, user = w.userClubId!
    for (;;) {
      const p = w.phase
      if (p.kind !== 'summer-window') break
      settle(s)
      // the clones in talks as the day's openings see them
      const memo = marketDay(w, s.derived, false, managersOf(w, s.pack))
      const terms = new Map<CloneId, ClubId>(), talks = new Map<CloneId, Set<ClubId>>(), barred = new Set<CloneId>()
      for (const n of negs(w)) {
        if (n.status !== 'open') continue
        if (!talks.has(n.cloneId)) talks.set(n.cloneId, new Set())
        talks.get(n.cloneId)!.add(n.buyerId)
        if (n.kind === 'purchase' && n.stage === 'terms' && !n.waiting) terms.set(n.cloneId, n.buyerId)
        if (n.waiting || n.kind !== 'purchase') barred.add(n.cloneId)
      }
      for (const t of w.pendingTransfers ?? []) barred.add(t.cloneId)
      const listed = new Map<CloneId, boolean>()
      for (const id of talks.keys()) if (w.clones[id].clubId !== null) listed.set(id, memo.listed(w.clones[id]))
      const top = negs(w).reduce((m, n) => Math.max(m, n.id), 0), today = p.day
      const open = new Set(negs(w).filter((n) => n.status === 'open').map((n) => n.id))
      ok(s, { type: 'advance-window-day' })
      // WM-258: before the deadline day, the talks an AI buyer walked away from ended before the day's openings
      if (today < engine.WM91.summer) {
        for (const n of negs(w)) {
          if (!open.has(n.id) || n.status !== 'closed' || n.end !== 'walked-away' || n.buyerId === user) continue
          talks.get(n.cloneId)?.delete(n.buyerId)
          if (terms.get(n.cloneId) === n.buyerId) terms.delete(n.cloneId)
        }
      }
      for (const n of negs(w)) {
        if (n.id <= top || n.kind !== 'purchase' || n.buyerId === user || n.openedDay !== today || n.openedOnMatchday) continue
        const others = [...(talks.get(n.cloneId) ?? [])].filter((k) => k !== n.buyerId)
        if (others.length === 0) continue
        assert.ok(!barred.has(n.cloneId), `bid ${n.id}: a clone in a renewal, a waiting deal or a pending transfer`)
        assert.ok(listed.get(n.cloneId), `bid ${n.id}: an unlisted clone in another club's talks`)
        if (terms.has(n.cloneId) && terms.get(n.cloneId) !== n.buyerId) {
          joined++
          assert.ok(n.hidden.need?.kind === 'upgrade' || n.hidden.need?.kind === 'bench', `bid ${n.id} joined personal terms for need ${n.hidden.need?.kind}`)
        }
      }
      const ai = new Map<CloneId, number>()
      for (const n of negs(w)) if (n.status === 'open' && n.kind === 'purchase' && n.buyerId !== user) ai.set(n.cloneId, (ai.get(n.cloneId) ?? 0) + 1)
      for (const [id, count] of ai) assert.ok(count <= 3, `clone ${id} holds ${count} AI bids`)
    }
  }
  assert.ok(joined >= 1, 'an AI club joined another club\'s personal terms')
}

/**
 * MKT-029 (WM-92, WM-99, WM-245): with 3 AI clubs' bids open for `x`, the user's bid opens and a 4th AI club's would not; the
 * user's second bid for `x` is rejected clone-in-talks; the bars that stay still refuse him: an AI club's renewal (clone-in-talks),
 * a deal agreed and waiting for the seller's replacement (clone-in-talks) and a pending transfer (clone-in-talks), each rejection
 * leaving worldHash, journal and version unchanged; a clone moved this season opens, marked for next season.
 */
export function mkt029(): void {
  const s = career(), w = s.world, user = w.userClubId!
  const { x, seller, buyers } = cast(s)
  for (const b of buyers.slice(0, 3)) aiBid(s, b, x, x.marketValueK)
  assert.equal(openOf(w, x).length, 3)
  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK })
  assert.deepEqual([lastNeg(w).buyerId, openOf(w, x).length], [user, 4], 'the user\'s bid opened beside 3 AI bids')
  const allow = (engine as Record<string, unknown>).talksAllow as ((open: readonly Negotiation[], buyer: ClubId, kind: string, human?: boolean, ai?: (k: ClubId) => boolean) => boolean) | undefined
  assert.equal(typeof allow, 'function', 'talksAllow is exported')
  const isAi = (k: ClubId) => k !== user
  assert.equal(allow!(openOf(w, x), buyers[3], 'purchase', false, isAi), false, 'a 4th AI club may not bid')
  assert.equal(allow!(openOf(w, x).filter((n) => n.buyerId !== buyers[0]), buyers[3], 'purchase', false, isAi), true, 'with 2 AI bids and the user\'s, a 3rd AI club may')
  refused(s, { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK + 1 }, 'clone-in-talks')
  // the bars that stay, each on another clone of the seller
  const others = squad(w, seller).filter((c) => c.id !== x.id && c.role !== 'P' && openOf(w, c).length === 0 && !c.contract?.academy && c.joinedSeason !== w.season)
  assert.ok(others.length >= 4)
  const [r, wait, pend, moved] = others
  r.contract = { ...r.contract!, untilSeason: w.season }
  openNegotiation(s, seller, r.id, null, { limitK: null, need: { kind: 'renewal' } }, marketDay(w, s.derived))
  assert.equal(lastNeg(w).kind, 'renewal')
  refused(s, { type: 'open-negotiation', cloneId: r.id, feeK: r.marketValueK }, 'clone-in-talks')
  const nW = aiBid(s, buyers[0] === lastNeg(w).buyerId ? buyers[1] : buyers[3], wait, wait.marketValueK)
  nW.stage = 'terms'
  nW.fee!.agreedK = wait.marketValueK
  nW.terms = { round: 1, demandWageK: 50, demandYears: 2, offerWageK: 50, offerYears: 2, askWageK: 50 }
  nW.turn = 'clone'
  nW.waiting = { wageK: 50, years: 2 }
  refused(s, { type: 'open-negotiation', cloneId: wait.id, feeK: wait.marketValueK }, 'clone-in-talks')
  const t: PendingTransfer = {
    cloneId: pend.id, buyerId: buyers[2], sellerId: seller, feeK: 1, wageK: 20, years: 2, agreedSeason: w.season, agreedMatchday: 1,
    window: 'winter', season: w.season, bidders: 1,
  }
  ;(w.pendingTransfers ??= []).push(t)
  refused(s, { type: 'open-negotiation', cloneId: pend.id, feeK: pend.marketValueK }, 'clone-in-talks')
  moved.joinedSeason = w.season
  ok(s, { type: 'open-negotiation', cloneId: moved.id, feeK: moved.marketValueK })
  assert.deepEqual(talksMarks(w, [moved]).get(moved.id), { others: 0, agreed: false, bar: null, nextSeason: true })
}

