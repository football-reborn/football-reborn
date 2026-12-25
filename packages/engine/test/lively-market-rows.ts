// Rows of WM-91…WM-95, WM-99, WM-109, WM-110, WM-113: competing bids for one clone, the rival's fee, the busy deadline
// day and the user's transfer list. Run by negotiation.test.ts, ai-market.test.ts, market-view.test.ts
// and by specs/adapters/{negotiation,market,news}.ts.
import assert from 'node:assert/strict'

import {
  WM39, WM91, WM93, WM109, aiBid, answerDraw, aiOpen, aiPlan, ageOf, ambitionZ, applyCommand, askEstimate, askingPrice, assertViewShape, buildPackIndex, buyAge, createCareer, feeAnswer,
  isListed, joinChance, limitBase, managersOf, marketDay, yesChance, newScan, openNegotiation, pendingDecisions, runQuery, setClub, slotValue, worldHash,
  type Clone, type CloneCardView, type CloneId, type ClubId, type EngineEvent, type MarketDay, type MarketNeed, type Negotiation, type NegotiationView,
  type NewspaperView, type Session, type SquadView, type World,
} from '../src/index.ts'
import { WM18, WM34, WM41, WM99 } from '../src/constants.ts'
import { NEWS_CAPS } from '../src/news.ts'
import { notKey } from './key-clones.ts'
import { ok, refused } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const UPGRADE: MarketNeed = { kind: 'squad-minimum' }

function summer(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squad = (w: World, k: ClubId | null) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c)).sort((a, b) => a.id - b.id)
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const bidsFor = (w: World, x: Clone) => w.market!.negotiations.filter((n) => n.cloneId === x.id && n.kind === 'purchase')
const negotiationsView = (s: Session) => {
  const v = runQuery(s, { type: 'negotiations' })
  assertViewShape(v)
  return v as { items: NegotiationView[]; ended: NegotiationView[] }
}
/** Rich AI clubs: every limit of WM-108 is far away, so only the rules under test decide. */
function enrich(w: World, ks: ClubId[]): void {
  for (const k of ks) Object.assign(w.clubs[k].finance, { budgetK: 5_000_000, expectedRevenueK: 5_000_000 })
}
/**
 * An AI club's settled clone whose sale keeps its club legal (more than its role's minimum and 22), with two other AI clubs as
 * buyers, all three rich; the seller is `ks[0]`.
 */
function contested(seed: string): { s: Session; x: Clone; seller: ClubId; a: ClubId; b: ClubId } {
  const s = summer(seed), w = s.world, ks = aiClubs(w)
  const seller = ks[0]
  const x = squad(w, seller).filter((c) => c.role === 'M' && ambitionZ(c) <= 0.5 && c.marketValueK >= 200).filter(notKey(w)).sort((p, q) => q.marketValueK - p.marketValueK || p.id - q.id)[0]
  assert.ok(x, 'a settled midfielder of value')
  const [a, b] = [ks[3], ks[5]]
  enrich(w, [a, b])
  return { s, x, seller, a, b }
}
/** Club `buyer`'s purchase of `x` at `feeK`, the seller's reservation price set to `R` and the buyer's limit to `limitK`. */
function bid(s: Session, buyer: ClubId, x: Clone, feeK: number, R: number, limitK = 10 * feeK): Negotiation {
  openNegotiation(s, buyer, x.id, { feeK }, { limitK, need: UPGRADE })
  const n = s.world.market!.negotiations.at(-1)!
  n.hidden.reservationK = R
  return n
}

/**
 * NEG-023 (WM-92, WM-93; before it, only the higher fee was agreed and the other bid closed outbid): two AI clubs bid for one
 * clone at or above the seller's reservation price, the seller's answers pinned to yes; the seller answers both as the day begins
 * and agrees both fees at their own offers, and both bids stay open in personal terms on the clone's turn; with equal offers both
 * are agreed at the same fee. No other bid for the clone stays open and none closes outbid.
 */
export function neg023(): void {
  for (const tie of [false, true]) {
    const { s, x, a, b } = contested(`neg-023${tie ? '-tie' : ''}`), w = s.world
    // the clone's taste for these talks pinned so he joins either buyer; the seller's answers pinned to yes
    s.harness = { ...s.harness, answerU: (n) => (n.cloneId === x.id ? 0 : undefined), taste: (n) => (n.cloneId === x.id ? 10 : undefined) }
    const fa = 2 * x.marketValueK, fb = tie ? fa : 3 * x.marketValueK
    const na = bid(s, a, x, fa, x.marketValueK), nb = bid(s, b, x, fb, x.marketValueK)
    ok(s, { type: 'advance-window-day' })
    assert.equal(na.fee!.agreedK, fa, 'A\'s fee is agreed at its own offer')
    assert.equal(nb.fee!.agreedK, fb, 'B\'s fee is agreed at its own offer')
    assert.deepEqual([na.status, na.stage, na.turn, nb.status, nb.stage, nb.turn], ['open', 'terms', 'clone', 'open', 'terms', 'clone'], 'both bids move to personal terms on the clone\'s turn')
    assert.ok(!bidsFor(w, x).some((n) => n.status === 'open' && n !== na && n !== nb), 'no other bid stays open')
    assert.ok(!bidsFor(w, x).some((n) => n.end === 'outbid'), 'no bid closes outbid before the deadline day')
  }
}

/**
 * NEG-024 (WM-93, B3): the user and an AI club bid for one clone below the seller's reservation price; the seller counters both,
 * and the user's bid records the AI club's higher offer as rivalK, shown in its view with one other bid; the AI bid, the higher,
 * records none; the user counters above the rival.
 */
export function neg024(): void {
  const { s, x, a } = contested('neg-024'), w = s.world, user = w.userClubId!
  w.clubs[user].finance.budgetK = 5_000_000
  const fu = Math.ceil(0.6 * x.marketValueK), fa = Math.ceil(0.8 * x.marketValueK), R = 4 * x.marketValueK
  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: fu })
  const nu = bidsFor(w, x).find((n) => n.buyerId === user)!
  nu.hidden.reservationK = R
  const na = bid(s, a, x, fa, R)
  ok(s, { type: 'advance-window-day' })
  assert.equal(nu.turn, 'buyer', 'the seller countered the user')
  assert.equal(nu.fee!.rivalK, fa, 'the AI club\'s offer is the user\'s rival fee')
  assert.equal(na.fee!.rivalK, null, 'the higher bid has no rival above it')
  const v = negotiationsView(s).items.find((n) => n.negotiationId === nu.id)!
  assert.equal(v.fee!.rivalK, fa)
  assert.equal(v.otherBids, 1)
  assert.equal(v.deadlineAnswersLeft, null, 'no answers counted before the deadline day')
  ok(s, { type: 'counter', negotiationId: nu.id, feeK: fa + 1 })
  assert.deepEqual([nu.fee!.offerK, nu.turn], [fa + 1, 'seller'])
}

/**
 * NEG-025 (WM-110, B3): an AI buyer reads a counter that carries a rival fee: at or above its limit W it walks away, below W its
 * next offer is at least the rival + 1, capped at W; on a window day the walk-away happens as the seller counters, and the
 * scan's memory keeps the pair as failed.
 */
export function neg025(): void {
  const at = (rivalK: number | null, limitK = 120): Negotiation => ({
    id: 1, kind: 'purchase', buyerId: 1 as ClubId, sellerId: 2 as ClubId, cloneId: 7 as CloneId, openedDay: 1, status: 'open', end: null, stage: 'fee',
    turn: 'buyer', fee: { round: 1, offerK: 100, counterK: 150, agreedK: null, rivalK }, terms: null,
    hidden: { reservationK: null, reservationWageK: null, limitK, need: UPGRADE },
  })
  assert.deepEqual(aiBid(at(130), false), { close: 'walked-away' })
  assert.deepEqual(aiBid(at(120), false), { close: 'walked-away' })
  assert.deepEqual(aiBid(at(110), false), { counter: 111 })
  assert.deepEqual(aiBid(at(102), false), { counter: 110 })   // half the gap toward W is above the rival
  assert.deepEqual(aiBid(at(119.5 as number, 119.8), false), { counter: 119 })   // capped at W, rounded down
  assert.deepEqual(aiBid(at(null), false), { counter: 110 })
  const { s, x, a, b } = contested('neg-025'), w = s.world
  const R = 4 * x.marketValueK, fa = Math.ceil(0.6 * x.marketValueK), fb = Math.ceil(0.9 * x.marketValueK)
  const na = bid(s, a, x, fa, R, fb - 1), nb = bid(s, b, x, fb, R)
  s.harness = { answerU: () => 0.99 }   // the sellers' answer draws pinned to counters
  ok(s, { type: 'advance-window-day' })
  assert.deepEqual([na.status, na.end, na.fee!.rivalK], ['closed', 'walked-away', fb], 'the rival\'s fee is above the limit')
  assert.equal(nb.fee!.rivalK, null)
  assert.ok(newScan(w).failed.has(`${a}:${x.id}`), 'the walk-away is remembered for the window')
}

/**
 * NWS-027 (WM-113, B6): a purchase two clubs bid for completes with `bidders` 2 in its news item, its transfer-news event and
 * the transfers view; a non-purchase item carries none.
 */
export function nws027(): void {
  const { s, x, a, b } = contested('nws-027'), w = s.world
  bid(s, a, x, 2 * x.marketValueK, x.marketValueK)
  const nb = bid(s, b, x, 3 * x.marketValueK, x.marketValueK)
  const events: EngineEvent[] = []
  for (let day = 0; nb.status === 'open' && day < 6; day++) events.push(...advance(s))
  assert.equal(nb.status, 'completed', `the winning bid: ${nb.status} ${nb.end}`)
  const item = w.news!.find((n) => n.kind === 'purchase' && n.cloneId === x.id)!
  assert.equal(item.bidders, 2)
  const v = runQuery(s, { type: 'transfers' }) as { items: { cloneId: number; kind: string; bidders: number | null }[] }
  assertViewShape(v)
  assert.equal(v.items.find((n) => n.kind === 'purchase' && n.cloneId === x.id)!.bidders, 2)
  assert.ok(v.items.filter((n) => n.kind !== 'purchase').every((n) => n.bidders === null), 'only a purchase counts its bidders')
  assert.ok(v.items.filter((n) => n.kind === 'purchase').every((n) => n.bidders! >= 1))
}

/** One window day: the negotiations waiting for the user answered by walking away first (GQ-9). */
function advance(s: Session): EngineEvent[] {
  for (;;) {
    const r = applyCommand(s, { type: 'advance-window-day' })
    if (r.ok) return r.events
    assert.equal(r.rejection.code, 'pending-decisions', JSON.stringify(r.rejection))
    for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
  }
}
const answersLeft = (s: Session, n: Negotiation) => negotiationsView(s).items.find((v) => v.negotiationId === n.id)!.deadlineAnswersLeft

/**
 * NEG-026 (WM-91, WM-109): from window day 20 the advance opens the deadline day: AI clubs open negotiations that day, at most
 * WM-109's 2 each in each of its 3 waves, and the fast rounds leave no open negotiation waiting for an AI party with answers left; the user opens a
 * purchase that day and the AI seller answers it in the same command.
 */
export function neg026(): void {
  const s = summer('neg-026'), w = s.world, ks = aiClubs(w), user = w.userClubId!
  enrich(w, ks)
  // one AI club left with 1 goalkeeper, 5 defenders and 16 clones: below two role minimums and 22 (WM-41)
  const k = ks[1], keep = { P: 1, D: 5, M: 6, F: 4 } as const
  for (const r of ['P', 'D', 'M', 'F'] as const) {
    for (const c of squad(w, k).filter((x) => x.role === r).slice(keep[r])) { setClub(w, c, null); c.contract = null; c.freeSeasons = 0 }
  }
  w.phase = { kind: 'summer-window', day: WM91.summer - 1 }
  advance(s)
  assert.deepEqual(w.phase, { kind: 'summer-window', day: WM91.summer })
  const today = w.market!.negotiations.filter((n) => n.openedDay === WM91.summer)
  // Up to 2 a wave over WM-109's 3 waves
  const most = WM109.deadlineOpenings * WM109.deadlineWaves, short = today.filter((n) => n.buyerId === k).length
  assert.ok(short >= WM109.deadlineOpenings && short <= most, `the short club opens 2 in the first wave and at most ${most} that day, not ${short}`)
  for (const j of ks) assert.ok(today.filter((n) => n.buyerId === j).length <= most, `club ${j} opened more than ${most}`)
  for (const n of w.market!.negotiations) {
    if (n.status !== 'open') continue
    const party = n.turn === 'buyer' ? n.buyerId : n.turn === 'seller' ? n.sellerId : null
    if (party === user) continue
    assert.equal(n.deadlineAnswers?.[n.turn === 'buyer' ? 'buyer' : 'other'], WM91.deadlineAnswers, `negotiation ${n.id} waits for an AI party with answers left`)
  }
  w.clubs[user].finance.budgetK = 5_000_000
  const x = Object.values(w.clones).filter((c) => c.clubId !== null && c.clubId !== user && eligible(w, c) && c.joinedSeason !== w.season && c.marketValueK >= 100
    && squad(w, c.clubId).length > 22 && squad(w, c.clubId).filter((y) => y.role === c.role).length > 4
    && w.market!.negotiations.every((n) => n.cloneId !== c.id || n.status !== 'open')).sort((p, q) => p.id - q.id)[0]
  assert.ok(x, 'a clone in no talks')
  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: Math.ceil(0.6 * x.marketValueK) })
  const nu = bidsFor(w, x).find((n) => n.buyerId === user)!
  assert.equal(nu.openedDay, WM91.summer)
  assert.ok(nu.status === 'closed' || nu.fee!.counterK !== null || nu.fee!.agreedK !== null, 'the seller answered in the same command')
}

/**
 * NEG-027 (WM-91, WM-99): on the deadline day the user's opening is answered at once and leaves 3 answers; each of his answers
 * is answered at once and counts; after the third (a counter on terms) the clone's counter waits with 0 left: an accept or a
 * counter is rejected deadline with nothing changed, no decision holds the advance, and leaving the day closes it deadline.
 */
export function neg027(): void {
  const { s, x } = contested('neg-027'), w = s.world, user = w.userClubId!
  w.clubs[user].finance.budgetK = 5_000_000
  s.harness = { answerU: () => 0.99 }   // the seller's answer draws pinned to counters
  w.phase = { kind: 'summer-window', day: WM91.summer }
  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: Math.ceil(0.5 * x.marketValueK) })
  const n = bidsFor(w, x).find((b) => b.buyerId === user)!, R = n.hidden.reservationK!
  assert.ok(n.fee!.offerK * 100 < WM93.deadlineAcceptPct * R, 'the offer is below 90% of R')
  assert.deepEqual([n.turn, n.fee!.counterK, answersLeft(s, n)], ['buyer', Math.ceil(R), 3], 'the seller counters at R at once; the opening is no answer')
  ok(s, { type: 'counter', negotiationId: n.id, feeK: n.fee!.offerK + 1 })
  assert.deepEqual([n.turn, n.fee!.counterK, answersLeft(s, n)], ['buyer', Math.ceil(R), 2])
  ok(s, { type: 'accept', negotiationId: n.id })
  assert.deepEqual([n.stage, n.turn, n.fee!.agreedK, answersLeft(s, n)], ['terms', 'buyer', Math.ceil(R), 1])
  ok(s, { type: 'counter', negotiationId: n.id, wageK: Math.ceil(0.65 * n.terms!.demandWageK), years: n.terms!.demandYears })
  assert.deepEqual([n.status, n.turn, answersLeft(s, n)], ['open', 'buyer', 0], 'the clone counters at once')
  refused(s, { type: 'accept', negotiationId: n.id }, 'deadline')
  refused(s, { type: 'counter', negotiationId: n.id, wageK: n.terms!.askWageK, years: n.terms!.demandYears }, 'deadline')
  assert.ok(!pendingDecisions(s).some((d) => d.kind === 'negotiation-reply' && d.negotiationId === n.id), 'no answer left: no decision')
  advance(s)
  assert.deepEqual([n.status, n.end], ['closed', 'deadline'])
}

/**
 * NEG-028 (WM-93): on the deadline day an AI seller reads an offer against 90% of its reservation price, so an
 * offer of 90% of R draws the yes chance of an offer at R before the deadline day (one half), and its counter stays at R; before
 * the deadline day 90% of R draws a smaller yes chance; on the advance into the deadline day the user's bids at 90% of R and 1k
 * below it get the answers of their seeded draws.
 */
export function neg028(): void {
  const at = (offerK: number): Negotiation => ({
    id: 1, kind: 'purchase', buyerId: 1 as ClubId, sellerId: 2 as ClubId, cloneId: 7 as CloneId, openedDay: 1, status: 'open', end: null, stage: 'fee',
    turn: 'seller', fee: { round: 1, offerK, counterK: null, agreedK: null, rivalK: null }, terms: null,
    hidden: { reservationK: 110, reservationWageK: null, limitK: null, need: null },
  })
  assert.deepEqual(feeAnswer(at(99), true, yesChance(1) - 0.01), { agree: 99 })
  assert.deepEqual(feeAnswer(at(99), true, 0.99), { counter: 110 })
  assert.ok(yesChance(99 / 110) < yesChance(1), 'before the deadline day 90% of R is less likely to be agreed')
  assert.deepEqual(feeAnswer(at(99), false, yesChance(1) - 0.01), { counter: 110 })
  const { s, x, seller } = contested('neg-028'), w = s.world, user = w.userClubId!
  w.clubs[user].finance.budgetK = 5_000_000
  const y = aiClubs(w).filter((k) => k !== seller).map((k) => squad(w, k).filter((c) => c.role === 'M' && c.marketValueK >= 200)
    .filter(notKey(w)).sort((p, q) => q.marketValueK - p.marketValueK || p.id - q.id)[0]).find(Boolean)!
  w.phase = { kind: 'summer-window', day: WM91.summer - 1 }
  const Rx = 10 * Math.ceil(x.marketValueK / 10), Ry = 10 * Math.ceil(y.marketValueK / 10)
  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: (9 * Rx) / 10 })
  ok(s, { type: 'open-negotiation', cloneId: y.id, feeK: (9 * Ry) / 10 - 1 })
  const nx = bidsFor(w, x).find((n) => n.buyerId === user)!, ny = bidsFor(w, y).find((n) => n.buyerId === user)!
  nx.hidden.reservationK = Rx
  ny.hidden.reservationK = Ry
  // each answer as feeAnswer gives it for the bid's own seeded draw, read on the deadline day
  const memo = marketDay(w, s.derived, s.harness?.userAi === true, managersOf(w, s.pack), s.exPlayers)
  const want = [nx, ny].map((n) => feeAnswer(structuredClone(n), true, answerDraw(w, n), null, askingPrice(w, s.derived, w.clones[n.cloneId], memo)))
  advance(s)
  for (const [n, a, R] of [[nx, want[0], Rx], [ny, want[1], Ry]] as const) {
    if ('agree' in a) assert.equal(n.fee!.agreedK, a.agree, 'a yes agrees the bid')
    else if ('close' in a) assert.deepEqual([n.status, n.end], ['closed', 'rejected'], 'the talks end')
    else assert.deepEqual([n.fee!.agreedK, n.fee!.counterK, n.turn], [null, R, 'buyer'], 'a counter at R')
  }
}

/**
 * NWS-028 (WM-113): the newspaper's deadline-day story: none before the deadline day; on it and on the first day after the
 * window, the deadline day's purchases and signings, the biggest fee first (ties to the lower clone id), with their count; gone
 * once matchday 1 is played.
 */
export function nws028(): void {
  const { s, x, a, b } = contested('nws-028'), w = s.world
  const paper = () => {
    const v = runQuery(s, { type: 'newspaper' })
    assertViewShape(v)
    return (v as NewspaperView).deadlineDay
  }
  w.phase = { kind: 'summer-window', day: WM91.summer - 1 }
  assert.equal(paper(), null, 'no story before the deadline day')
  const fee = 3 * x.marketValueK   // market values move with each window day (WM-107)
  bid(s, a, x, 2 * x.marketValueK, x.marketValueK)
  const nb = bid(s, b, x, fee, x.marketValueK)
  advance(s)
  assert.equal(nb.status, 'completed', `the winning bid completes on the deadline day: ${nb.status} ${nb.end}`)
  const items = (w.news ?? []).filter((n) => n.season === w.season && n.window === 'summer' && n.day === WM91.summer && (n.kind === 'purchase' || n.kind === 'free-agent'))
    .sort((p, q) => q.feeK - p.feeK || p.cloneId - q.cloneId)
  const want = { window: 'summer', count: items.length, deals: items.slice(0, NEWS_CAPS.deadline).map((n) => [n.cloneId, n.feeK]) }
  const story = (v: NonNullable<NewspaperView['deadlineDay']>) => ({ window: v.window, count: v.count, deals: v.deals.map((n) => [n.cloneId, n.feeK]) })
  assert.ok(items.some((n) => n.cloneId === x.id && n.feeK === fee))
  assert.deepEqual(story(paper()!), want)
  advance(s)
  assert.deepEqual(w.phase, { kind: 'matchday', next: 1 })
  assert.deepEqual(story(paper()!), want, 'the first day after the window keeps the story')
  ok(s, { type: 'play-matchday' })
  assert.equal(paper(), null)
}

/** The view of clone `id`'s card, its shape checked. */
function card(s: Session, id: CloneId): CloneCardView {
  const v = runQuery(s, { type: 'clone', cloneId: id })
  assertViewShape(v)
  return v as CloneCardView
}
/** The squad view's row of clone `id`, the view's shape checked. */
function squadRow(s: Session, k: ClubId, id: CloneId) {
  const v = runQuery(s, { type: 'squad', clubId: k })
  assertViewShape(v)
  return (v as SquadView).rows.find((r) => r.cloneId === id)!
}
/** The user's eligible clones outside the academy, highest market value first, ties to the lower id. */
const sellableOwn = (w: World) => squad(w, w.userClubId).filter((c) => !c.contract?.academy).sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)

/**
 * WM-109's need (4) for AI club `k`, worked out from the rule's text: of the surplus clones of other clubs (outside their club's
 * auto-lineup, a starter only on the user's own list, and listed or no lineup slot's bench cover there) that joined no club this
 * season and whose sale keeps their club legal (no club below 0 in these fixtures), the listed clones first, then in each
 * group the one with the largest gain of slot value over the bench cover of one of k's lineup slots (its best eligible
 * non-starter there, the starter with no bench): a clone on the user's list with a gain above 0, starting there or not,
 * another club's surplus with a gain of 8 or more and starting in none of k's slots; whose estimate fits k's fee limit and
 * WM-110's bid limit at no gain (V*) and whose demand × 38 fits k's wage room; ties to the lower fee + 38 × demand, then the lower
 * id.
 */
function listedPick(s: Session, k: ClubId, day: MarketDay): { x: Clone; g: number } | null {
  const w = s.world, d = s.derived, lineup = day.lineup(k)!, slots = WM18.formations[lineup.formation], plan = aiPlan(w, k, day)
  const bench = day.squad(k).filter((c) => !lineup.starters.includes(c.id))
  const cover = slots.map((slot, i) => (bench.length ? Math.max(...bench.map((b) => slotValue(d, b.id, slot))) : slotValue(d, lineup.starters[i], slot)))
  let best: { x: Clone; g: number; gain: number; cost: number } | null = null
  const surplus = (x: Clone) => {
    const own = day.lineup(x.clubId!)!, mates = day.squad(x.clubId!).filter((c) => !own.starters.includes(c.id))
    if (own.starters.includes(x.id)) return x.listed === true
    if (day.listed(x)) return true
    return !WM18.formations[own.formation].some((slot) => {
      let top: Clone | null = null
      for (const c of mates) if (top === null || slotValue(d, c.id, slot) > slotValue(d, top.id, slot)) top = c
      return top === x
    })
  }
  for (const x of day.clubClones()) {
    if (x.clubId === k || x.joinedSeason === w.season || !surplus(x)) continue
    const sq = day.squad(x.clubId!)
    if (sq.length <= WM41.min || sq.filter((c) => c.role === x.role).length <= WM41.roleMin[x.role]) continue
    // a clone on the user's list wherever he beats a slot's cover, starting there or not; another club's surplus above no
    // starter and 8 or more over a slot's cover 
    const starts = slots.some((slot, i) => slotValue(d, x.id, slot) > slotValue(d, lineup.starters[i], slot))
    // the buyer's age term joins the gain as aiOpen's need (4) reads it
    const gain = Math.max(...slots.map((slot, i) => slotValue(d, x.id, slot) - cover[i])) + buyAge(w, day, k, x)
    if (x.listed === true ? gain <= 0 : starts || gain < WM109.gainMin) continue
    const wages = WM34.matchdays * day.demand(x.id).wageK, fee = askEstimate(w, d, x, day, k)
    if (wages > plan.wageRoomK || fee > plan.feeLimitK || fee > limitBase(w, d, day, k, x, 0)) continue
    // No ambitious clone is skipped; the club bids when the join chance it sees passes the bench bar (WM-109)
    if (joinChance(w, d, day, k, x) < WM109.joinBar.bench) continue
    const cost = fee + wages, listed = day.listed(x)
    const better = !best || (listed !== day.listed(best.x) ? listed : gain > best.gain || (gain === best.gain && (cost < best.cost || (cost === best.cost && x.id < best.x.id))))
    if (better) best = { x, g: 0, gain, cost }
  }
  return best && { x: best.x, g: best.g }
}
/** Club `k`'s openings tried by aiOpen with every need but (4) failing: the need-(4) tries as clone, need and gain. */
function listedTries(s: Session, k: ClubId, day: MarketDay = marketDay(s.world, s.derived)): { id: CloneId; need: MarketNeed; gain: number }[] {
  const tries: { id: CloneId; need: MarketNeed; gain: number }[] = []
  aiOpen(s.world, s.derived, k, day, newScan(s.world), (x, need, gain) => {
    if (need.kind !== 'bench') return false
    tries.push({ id: x.id, need, gain })
    return true
  })
  return tries
}

/**
 * MKT-014 (WM-94, WM-95, WM-109 need (4)): a clone the user lists is on the transfer list and, listed with no askingK sent,
 * has asking price his marketValueK clamped to WM99.fee.min..max, which a buyer's estimate reads; an AI club with a budget of
 * 0 or more and nothing opened that day bids for the listed clone that beats its bench cover the most and whose join chance
 * passes the bench bar, the user's among them, and gives up need (4) after any opening that day or below 0.
 */
export function mkt014(): void {
  const s = summer('mkt-014'), w = s.world, ks = aiClubs(w)
  enrich(w, ks)
  assert.ok(Object.values(w.clubs).every((c) => c.finance.budgetK >= 0), 'no club below 0')
  // the user's most valuable clone that some AI club would take under need (4) once listed
  let found: { x: Clone; k: ClubId; g: number } | null = null
  for (const x of sellableOwn(w)) {
    assert.ok(!isListed(w, s.derived, x.id), 'the user\'s club lists nothing by itself')
    ok(s, { type: 'set-listed', cloneId: x.id, listed: true })
    const day = marketDay(w, s.derived)
    assert.ok(day.listed(x))
    const marketAsk = Math.min(WM99.fee.max, Math.max(WM99.fee.min, x.marketValueK))
    assert.deepEqual([x.listed, x.askingK], [true, marketAsk], 'the listing defaults the asking price to his market value')
    assert.equal(askEstimate(w, s.derived, x, day), marketAsk, 'a buyer reads the user\'s asking price')
    const k = ks.find((k) => listedPick(s, k, day)?.x === x)
    if (k !== undefined) { found = { x, k, g: listedPick(s, k, day)!.g }; break }
    ok(s, { type: 'set-listed', cloneId: x.id, listed: false })
  }
  assert.ok(found, 'a listed user clone some AI club bids for under need (4)')
  const { x, k, g } = found
  assert.deepEqual(listedTries(s, k), [{ id: x.id, need: { kind: 'bench', cloneId: x.id }, gain: g }], 'one need-(4) bid, for the user\'s listed clone')
  // every AI club's need-(4) try is the rule's pick
  const day = marketDay(w, s.derived)
  for (const j of ks) {
    const want = listedPick(s, j, day)
    assert.deepEqual(listedTries(s, j, day), want ? [{ id: want.x.id, need: { kind: 'bench', cloneId: want.x.id }, gain: want.g }] : [], `club ${j}`)
  }
  // unlisted, the user's clone is a need-(4) candidate only as his club's surplus
  ok(s, { type: 'set-listed', cloneId: x.id, listed: false })
  assert.equal(listedTries(s, k).some((t) => t.id === x.id), listedPick(s, k, marketDay(w, s.derived))?.x === x)
  ok(s, { type: 'set-listed', cloneId: x.id, listed: true })
  // a club below 0 and a club that opened a negotiation today try no need-(4) bid
  const budget = w.clubs[k].finance.budgetK
  w.clubs[k].finance.budgetK = -1
  assert.deepEqual(listedTries(s, k), [])
  w.clubs[k].finance.budgetK = budget
  const free = squad(w, null)[0]
  openNegotiation(s, k, free.id, null, { limitK: null, need: UPGRADE })
  assert.equal(w.market!.negotiations.at(-1)!.openedDay, 1)
  assert.deepEqual(listedTries(s, k), [], 'nothing after an opening the same day')
}

/**
 * MKT-015 (D1): set-listed lists and unlists one of the user's eligible clones in any phase he manages a club, in talks or not;
 * the listing is on the world (worldHash) until removed or the clone leaves the club; another club's clone, a free agent, an
 * academy clone and malformed payloads are rejected in order with the session unchanged.
 */
export function mkt015(): void {
  const s = summer('mkt-015'), w = s.world, user = w.userClubId!, ks = aiClubs(w)
  const [x, y, z] = sellableOwn(w)
  const h0 = worldHash(w)
  ok(s, { type: 'set-listed', cloneId: x.id, listed: true })
  assert.equal(x.listed, true)
  assert.notEqual(worldHash(w), h0, 'the listing is part of the world')
  ok(s, { type: 'set-listed', cloneId: x.id, listed: true })
  assert.equal(x.listed, true, 'listing twice keeps one listing')
  ok(s, { type: 'set-listed', cloneId: x.id, listed: false })
  assert.equal('listed' in x, false)
  assert.equal(worldHash(w), h0, 'unlisting restores the world')
  // a clone in talks takes and keeps a listing
  enrich(w, [ks[0]])
  bid(s, ks[0], y, y.marketValueK, y.marketValueK)
  ok(s, { type: 'set-listed', cloneId: y.id, listed: true })
  assert.equal(y.listed, true)
  // any phase with a club: a matchday
  const phase = w.phase
  w.phase = { kind: 'matchday', next: 3 }
  ok(s, { type: 'set-listed', cloneId: x.id, listed: true })
  w.phase = phase
  // the rejections, in order
  const other = squad(w, ks[1])[0], free = squad(w, null)[0]
  const academy = Object.values(w.clones).find((c) => c.clubId === user && ageOf(c, w.season) < WM39.eligibleAge)!
  refused(s, { type: 'set-listed', cloneId: 1.5, listed: true }, 'invalid-command')
  refused(s, { type: 'set-listed', cloneId: '1', listed: true }, 'invalid-command')
  refused(s, { type: 'set-listed', cloneId: x.id, listed: 'yes' }, 'invalid-command')
  refused(s, { type: 'set-listed', cloneId: x.id }, 'invalid-command')
  refused(s, { type: 'set-listed', cloneId: 999999, listed: true }, 'unknown-clone')
  refused(s, { type: 'set-listed', cloneId: other.id, listed: true }, 'not-your-clone')
  refused(s, { type: 'set-listed', cloneId: other.id, listed: false }, 'not-your-clone')
  refused(s, { type: 'set-listed', cloneId: free.id, listed: true }, 'not-your-clone')
  refused(s, { type: 'set-listed', cloneId: academy.id, listed: true }, 'academy')
  // an eligible clone on a youth agreement, made by hand
  z.contract!.academy = true
  refused(s, { type: 'set-listed', cloneId: z.id, listed: true }, 'academy')
  z.contract!.academy = false
  // the clone leaves the club: the listing ends
  setClub(w, x, ks[1])
  assert.equal('listed' in x, false)
  // without a club, set-listed is rejected no-club
  const k0 = w.userClubId
  w.userClubId = null
  w.noClub = { league: 0, offers: [] }
  refused(s, { type: 'set-listed', cloneId: y.id, listed: false }, 'no-club')
  w.userClubId = k0
  delete w.noClub
}

/**
 * VIS-030 (D4): the user's clone's card carries listing, allowed with no reason for an eligible clone and refused academy for an
 * academy clone, null for another club's clone and a free agent; the squad view's row and the card's row show the listing.
 */
export function vis030(): void {
  const s = summer('vis-029'), w = s.world, user = w.userClubId!
  const [x] = sellableOwn(w)
  const academy = Object.values(w.clones).find((c) => c.clubId === user && ageOf(c, w.season) < WM39.eligibleAge)!
  assert.deepEqual(card(s, x.id).listing, { allowed: true, reason: null, nextSeason: false })
  assert.equal(card(s, x.id).row.listed, false)
  assert.equal(squadRow(s, user, x.id).listed, false)
  ok(s, { type: 'set-listed', cloneId: x.id, listed: true })
  assert.deepEqual(card(s, x.id).listing, { allowed: true, reason: null, nextSeason: false })
  assert.equal(card(s, x.id).row.listed, true)
  assert.equal(squadRow(s, user, x.id).listed, true)
  assert.deepEqual(card(s, academy.id).listing, { allowed: false, reason: 'academy', nextSeason: false })
  assert.equal(card(s, squad(w, aiClubs(w)[0])[0].id).listing, null)
  assert.equal(card(s, squad(w, null)[0].id).listing, null)
  ok(s, { type: 'set-listed', cloneId: x.id, listed: false })
  assert.equal(squadRow(s, user, x.id).listed, false)
}
