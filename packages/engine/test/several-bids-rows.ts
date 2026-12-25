// Rows of WM-92, WM-93, WM-97, WM-113: a club, the user's or an AI seller's, may agree the fee with several
// clubs that bid for one of its clones; the clone talks personal terms with each and chooses. Run by several-bids.test.ts and by
// specs/adapters/several-bids.ts.
import assert from 'node:assert/strict'

import {
  WM39, WM97, ageOf, ambitionZ, applyCommand, assertViewShape, buildDerived, buildPackIndex, createCareer, marketDay, openNegotiation, pendingDecisions,
  pendingOf, runQuery, saleKeepsSquad, stepNegotiation,
  type Clone, type ClubId, type Command, type EngineEvent, type MarketNeed, type Negotiation, type NegotiationView, type NegotiationsView, type Session, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testCoach } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000
const NEED: MarketNeed = { kind: 'squad-minimum' }
const JOINS = 20, REFUSES = -20

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const openOf = (w: World, id: number) => (w.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.cloneId === id)

/** Summer-window day 1 of a synthetic career, after Auto-complete draft. */
function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], coach: testCoach(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}

/** The user's first clone `x` (ascending id) whose sale keeps his squad legal and who is in no talks, and the first two AI clubs `a`, `b`, both rich. */
function mine(s: Session): { x: Clone; a: ClubId; b: ClubId } {
  const w = s.world, user = w.userClubId!
  const x = Object.values(w.clones).sort((p, q) => p.id - q.id).find((c) => c.clubId === user && c.role !== 'P'
    && c.contract !== null && !c.contract.academy && c.joinedSeason !== w.season && saleKeepsSquad(w, c)
    && openOf(w, c.id).length === 0 && pendingOf(w, c.id) === undefined)
  if (!x) throw new Error('no clone of the user\'s club to sell')
  const [a, b] = aiClubs(w)
  for (const k of [a, b]) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH })
  return { x, a, b }
}

/** Opens a purchase bid of `buyer` for `x` at `feeK`, rich, as the market does; returns it. */
function openBid(s: Session, buyer: ClubId, x: Clone, feeK: number): Negotiation {
  openNegotiation(s, buyer, x.id, { feeK }, { limitK: RICH, need: NEED }, marketDay(s.world, s.derived))
  const n = s.world.market!.negotiations.at(-1)!
  assert.deepEqual([n.buyerId, n.cloneId, n.stage, n.turn], [buyer, x.id, 'fee', 'seller'])
  return n
}
/** A rich AI club's bid for `x` at `feeK` for one of the user's clones: open in its fee stage, waiting for the user. */
function bid(s: Session, buyer: ClubId, x: Clone, feeK: number): Negotiation {
  const n = openBid(s, buyer, x, feeK)
  assert.deepEqual([n.buyerId, n.sellerId, n.cloneId, n.stage, n.turn], [buyer, s.world.userClubId, x.id, 'fee', 'seller'])
  return n
}

/** The clone's taste draw of each negotiation id in `t`, by the harness. */
function taste(s: Session, t: Record<number, number>): void {
  s.harness = { ...s.harness, taste: (n) => t[n.id] }
}
/** The open negotiation `id` as the negotiations view shows it. */
type TalksView = NegotiationView & { talking?: number }
const shaped = new WeakSet<Session>()
function negView(s: Session, id: number): TalksView {
  const v = runQuery(s, { type: 'negotiations' })
  if (!shaped.has(s)) { assertViewShape(v); shaped.add(s) }
  const n = (v as NegotiationsView).items.find((x) => x.negotiationId === id)
  assert.ok(n, `no open negotiation ${id} in the negotiations view`)
  return n
}
/** WM-97's wage term of an offer of `wageK` for `x` at his present club, without the move's −0.25. */
function wageTerm(w: World, x: Clone, wageK: number): number {
  const present = x.contract!.wageK
  const ln = present > 0 ? Math.min(WM97.wageCap, Math.max(-WM97.wageCap, Math.log(wageK / present))) : WM97.wageCap
  const age = ageOf(x, w.season)
  const a = age <= WM97.wageAge.young ? WM97.wageAge.youngW : age >= WM97.wageAge.old ? WM97.wageAge.oldW : 1
  return a * ln
}
/** The clone's score of the move in `n` with the wage `wageK` agreed in place of his demand. */
const agreedScore = (w: World, x: Clone, n: Negotiation, wageK: number): number =>
  n.hidden.score! + wageTerm(w, x, wageK) - wageTerm(w, x, n.terms!.demandWageK)

/**
 * NEG-044: a refusal ends one club's talks only, and the clone joins the other. With A's bid higher and first, the user accepts B:
 * B's fee is agreed, its first wage offer made, and A stays open in its fee stage waiting for the user, with a negotiation-reply
 * decision; the views show the clone talking to one club. Accepting A agrees its fee, which the clone refuses, publishing one
 * fell-through item to A while B's talks go on; B then completes the sale with a purchase item and no chose-other item.
 */
export function neg044(): void {
  const s = career('g263')
  const { x, a, b } = mine(s)
  const fee = Math.max(100, x.marketValueK)
  const nA = bid(s, a, x, fee + 300)
  const nB = bid(s, b, x, fee + 200)
  taste(s, { [nA.id]: REFUSES, [nB.id]: JOINS })

  ok(s, { type: 'accept', negotiationId: nB.id })
  assert.deepEqual([nB.status, nB.stage, nB.turn, nB.fee!.agreedK], ['open', 'terms', 'clone', fee + 200])
  assert.ok(nB.terms!.offerWageK !== null, 'B\'s first wage offer is made')
  assert.deepEqual([nA.status, nA.stage, nA.turn], ['open', 'fee', 'seller'], 'the other bid stays open after a fee is agreed')
  assert.ok(pendingDecisions(s).some((d) => d.kind === 'negotiation-reply' && d.negotiationId === nA.id), 'A waits for the user')

  assert.equal(negView(s, nB.id).talking, 1)
  assert.equal(negView(s, nA.id).talking, 1)

  ok(s, { type: 'accept', negotiationId: nA.id })
  assert.deepEqual([nA.status, nA.end, nA.fee!.agreedK], ['closed', 'refused', fee + 300])
  assert.deepEqual([nB.status, nB.stage], ['open', 'terms'])
  const fallen = (s.world.news ?? []).filter((n) => (n.kind as string) === 'fell-through' && n.toClubId === a)
  assert.equal(fallen.length, 1, 'one fell-through item for A')
  const f = fallen[0]
  assert.deepEqual(
    { kind: f.kind as string, cloneId: f.cloneId, fromClubId: f.fromClubId, toClubId: f.toClubId, feeK: f.feeK, end: f.end },
    { kind: 'fell-through', cloneId: x.id, fromClubId: s.world.userClubId, toClubId: a, feeK: fee + 300, end: 'refused' },
  )

  nB.hidden.reservationWageK = 1
  stepNegotiation(s, nB, false, 2, marketDay(s.world, s.derived))
  assert.equal(nB.status, 'completed')
  assert.equal(s.world.clones[x.id].clubId, b)
  assert.ok((s.world.news ?? []).some((n) => n.kind === 'purchase' && n.cloneId === x.id && n.fromClubId === s.world.userClubId
    && n.toClubId === b && n.feeK === fee + 200), 'the purchase item to B')
  assert.ok(!(s.world.news ?? []).some((n) => (n.kind as string) === 'chose-other'), 'no chose-other item')
}

/**
 * NEG-045: two terms agreed the same day, the clone takes the move he scores higher with the wage agreed. Both accepts leave both
 * bids in personal terms on the clone's turn, and the view shows the clone talking to two clubs. On a copy for each case, one step
 * answers both talks together: with B's score higher he joins B; mirrored, with A's higher he joins A; and with A offering twice
 * his demand, the wage agreed makes A the higher score although B leads at his demand, and he joins A. The other bid closes
 * chose-other with one chose-other news item, and no fell-through item for it.
 */
export function neg045(): void {
  const s = career('g263-b')
  const { x, a, b } = mine(s)
  const xId = x.id
  const fee = Math.max(100, x.marketValueK)
  const nA = bid(s, a, x, fee + 300)
  const nB = bid(s, b, x, fee + 200)
  taste(s, { [nA.id]: JOINS, [nB.id]: JOINS })
  ok(s, { type: 'accept', negotiationId: nA.id })
  ok(s, { type: 'accept', negotiationId: nB.id })
  assert.deepEqual(
    [nA.status, nA.stage, nA.turn, nB.status, nB.stage, nB.turn], ['open', 'terms', 'clone', 'open', 'terms', 'clone'],
    'both fees agreed, the clone in personal terms with both',
  )
  assert.equal(negView(s, nA.id).talking, 2)

  const base = structuredClone(s.world)
  const copy = (): Session => {
    const world = structuredClone(base)
    return { pack, world, derived: buildDerived(world), journal: [], version: 0, harness: s.harness }
  }
  const find = (s2: Session, id: number): Negotiation => s2.world.market!.negotiations.find((n) => n.id === id)!
  const firstOf = (p: Negotiation, q: Negotiation): Negotiation => (p.id < q.id ? p : q)
  const step = (s2: Session, p: Negotiation, q: Negotiation): void => {
    p.hidden.reservationWageK = 1
    q.hidden.reservationWageK = 1
    stepNegotiation(s2, firstOf(p, q), false, 2, marketDay(s2.world, s2.derived))
  }
  const choseItem = (w: World): Record<string, unknown> => {
    const items = (w.news ?? []).filter((n) => (n.kind as string) === 'chose-other')
    assert.equal(items.length, 1, 'one chose-other item')
    const n = items[0]
    return { kind: n.kind as string, cloneId: n.cloneId, fromClubId: n.fromClubId, toClubId: n.toClubId, feeK: n.feeK, wageK: n.wageK, years: n.years }
  }

  // case 1: B has the higher S
  {
    const s2 = copy(), w = s2.world
    const a2 = find(s2, nA.id), b2 = find(s2, nB.id)
    a2.hidden.score = 0.5
    b2.hidden.score = 1.5
    step(s2, a2, b2)
    assert.equal(b2.status, 'completed')
    assert.equal(w.clones[xId].clubId, b)
    assert.deepEqual([a2.status, a2.end], ['closed', 'chose-other'])
    assert.deepEqual(choseItem(w), { kind: 'chose-other', cloneId: xId, fromClubId: a, toClubId: b, feeK: fee + 200, wageK: 0, years: 0 })
    assert.ok(!(w.news ?? []).some((n) => (n.kind as string) === 'fell-through' && n.toClubId === a), 'no fell-through item for A')
  }

  // case 2: mirrored, A has the higher S
  {
    const s2 = copy(), w = s2.world
    const a2 = find(s2, nA.id), b2 = find(s2, nB.id)
    a2.hidden.score = 1.5
    b2.hidden.score = 0.5
    step(s2, a2, b2)
    assert.equal(a2.status, 'completed')
    assert.equal(w.clones[xId].clubId, a)
    assert.deepEqual([b2.status, b2.end], ['closed', 'chose-other'])
    assert.deepEqual(choseItem(w), { kind: 'chose-other', cloneId: xId, fromClubId: b, toClubId: a, feeK: fee + 300, wageK: 0, years: 0 })
  }

  // case 3: the wage agreed counts
  {
    const s2 = copy(), w = s2.world, x2 = w.clones[xId]
    const a2 = find(s2, nA.id), b2 = find(s2, nB.id)
    a2.terms!.offerWageK = 2 * a2.terms!.demandWageK
    const dA = wageTerm(w, x2, a2.terms!.offerWageK) - wageTerm(w, x2, a2.terms!.demandWageK)
    const dB = wageTerm(w, x2, b2.terms!.offerWageK!) - wageTerm(w, x2, b2.terms!.demandWageK)
    assert.ok(dA - dB > 0.05, `the precondition dA - dB > 0.05 fails: ${dA - dB}`)
    b2.hidden.score = 1
    a2.hidden.score = 1 - (dA - dB) / 2
    assert.ok(
      agreedScore(w, x2, a2, a2.terms!.offerWageK!) > agreedScore(w, x2, b2, b2.terms!.offerWageK!),
      'A scores higher with the wage agreed than B',
    )
    step(s2, a2, b2)
    assert.equal(a2.status, 'completed')
    assert.equal(w.clones[xId].clubId, a)
    assert.deepEqual([b2.status, b2.end], ['closed', 'chose-other'])
  }
}

/** An AI club `k`'s settled clone `x` with more than 7 of his role there, and the first two other AI clubs `a`, `b`; all rich. */
function theirs(s: Session): { x: Clone; a: ClubId; b: ClubId } {
  const w = s.world
  const squad = (k: ClubId) => Object.values(w.clones).filter((c) => c.clubId === k && ageOf(c, w.season) >= WM39.eligibleAge).sort((p, q) => p.id - q.id)
  for (const k of aiClubs(w)) {
    const x = squad(k).find((c) => c.role !== 'P' && ambitionZ(c) <= 0.5 && c.joinedSeason !== w.season
      && openOf(w, c.id).length === 0 && pendingOf(w, c.id) === undefined && c.contract !== null && !c.contract.academy
      && saleKeepsSquad(w, c) && squad(k).filter((y) => y.role === c.role).length > 7)
    if (!x) continue
    const [a, b] = aiClubs(w).filter((k2) => k2 !== k)
    for (const c of [k, a, b, w.userClubId!]) Object.assign(w.clubs[c].finance, { budgetK: RICH, expectedRevenueK: RICH })
    return { x, a, b }
  }
  throw new Error('no settled clone of an AI club to buy')
}

/**
 * NEG-046 (before it, an AI seller still agreed one bid, the highest): an AI seller agrees every bid its draw says yes to and
 * leaves the choice to the clone. Part 1, an AI seller: with three bids (A's highest, B's, the user's), the seller's yes pinned to
 * every bid, all three fees are agreed at their own offers and all three are open in personal terms; A and B, AI buyers, make their
 * first wage offer and wait on the clone's turn, the user's waits on his own buyer's turn, and his Home has a fee-agreed answer for
 * his bid and none outbid. Part 2, the user's club under the autopilot (it answers for him as an AI seller): with two bids, both
 * fees are agreed and both are open in personal terms on the clone's turn.
 */
export function neg046(): void {
  // part 1: an AI seller
  {
    const s = career('g263-c')
    const { x, a, b } = theirs(s)
    const F = Math.max(100, x.marketValueK)
    const nA = openBid(s, a, x, F + 200)
    const nB = openBid(s, b, x, F + 100)
    ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: F })
    const nU = s.world.market!.negotiations.at(-1)!
    assert.deepEqual([nU.buyerId, nU.cloneId, nU.stage, nU.turn], [s.world.userClubId, x.id, 'fee', 'seller'])
    s.harness = { answerU: () => 0, taste: () => JOINS }
    stepNegotiation(s, nA, false, 2, marketDay(s.world, s.derived))
    assert.deepEqual([nA.status, nA.stage, nA.turn, nA.fee!.agreedK], ['open', 'terms', 'clone', F + 200], 'A\'s fee is agreed at its own offer')
    assert.ok(nA.terms!.offerWageK !== null, 'A\'s first wage offer is made')
    assert.deepEqual([nB.status, nB.stage, nB.turn, nB.fee!.agreedK], ['open', 'terms', 'clone', F + 100], 'B\'s fee is agreed too and waits on the clone\'s turn')
    assert.ok(nB.terms!.offerWageK !== null, 'B\'s first wage offer is made')
    assert.deepEqual([nU.status, nU.stage, nU.turn, nU.fee!.agreedK], ['open', 'terms', 'buyer', F], 'the user\'s fee is agreed too and waits on his own turn')
    const answer = (s.world.answers ?? []).find((item) => item.negotiationId === nU.id)
    assert.ok(answer, 'the user\'s Home has an answer for his bid')
    assert.deepEqual([answer.answer, answer.end], ['fee-agreed', null], 'the answer says fee-agreed')
    assert.ok(!(s.world.answers ?? []).some((item) => item.end === 'outbid'), 'no answer says outbid')
    assert.ok(![nA, nB, nU].some((n) => n.end === 'outbid'), 'no bid closes outbid')
  }

  // part 2: the user's club under the autopilot
  {
    const s = career('g263-d')
    const { x, a, b } = mine(s)
    const fee = Math.max(100, x.marketValueK)
    const nA = bid(s, a, x, fee + 200)
    const nB = bid(s, b, x, fee + 100)
    s.autopilot = true
    nA.hidden.reservationK = fee
    nB.hidden.reservationK = fee
    s.harness = { answerU: () => 0, taste: () => JOINS }
    stepNegotiation(s, nA, false, 2, marketDay(s.world, s.derived))
    assert.deepEqual([nA.status, nA.stage, nA.turn, nA.fee!.agreedK], ['open', 'terms', 'clone', fee + 200], 'the autopilot agrees A\'s fee')
    assert.deepEqual([nB.status, nB.stage, nB.turn, nB.fee!.agreedK], ['open', 'terms', 'clone', fee + 100], 'the autopilot agrees B\'s fee too')
  }
}

/**
 * NEG-048: an AI seller agrees both bids of one day and the clone chooses between the two clubs, even at the lower fee. With
 * bids of A at the higher fee and B at the lower, both draws a yes, both fees are agreed and both are open in personal terms on the
 * clone's turn. With the reservation wages set to 1 and B's score above A's, one step makes him join B at B's lower fee; A closes
 * chose-other with one chose-other news item naming both clubs and the chosen fee.
 */
export function neg048(): void {
  const s = career('g264-a')
  const { x, a, b } = theirs(s)
  const xId = x.id
  const F = Math.max(100, x.marketValueK)
  const nA = openBid(s, a, x, F + 200)
  const nB = openBid(s, b, x, F + 100)
  s.harness = { answerU: () => 0, taste: () => JOINS }
  stepNegotiation(s, nA, false, 2, marketDay(s.world, s.derived))
  assert.deepEqual([nA.status, nA.stage, nA.turn, nA.fee!.agreedK], ['open', 'terms', 'clone', F + 200], 'A\'s fee is agreed')
  assert.deepEqual([nB.status, nB.stage, nB.turn, nB.fee!.agreedK], ['open', 'terms', 'clone', F + 100], 'B\'s lower fee is agreed too')
  nA.hidden.reservationWageK = 1
  nB.hidden.reservationWageK = 1
  nA.hidden.score = 0.5
  nB.hidden.score = 1.5
  const first = nA.id < nB.id ? nA : nB
  stepNegotiation(s, first, false, 2, marketDay(s.world, s.derived))
  assert.equal(nB.status, 'completed')
  assert.equal(s.world.clones[xId].clubId, b, 'the clone joins the club he scores higher, the lower fee')
  assert.deepEqual([nA.status, nA.end], ['closed', 'chose-other'])
  const items = (s.world.news ?? []).filter((n) => (n.kind as string) === 'chose-other')
  assert.equal(items.length, 1, 'one chose-other item')
  const item = items[0]
  assert.deepEqual(
    { kind: item.kind as string, cloneId: item.cloneId, fromClubId: item.fromClubId, toClubId: item.toClubId, feeK: item.feeK, wageK: item.wageK, years: item.years },
    { kind: 'chose-other', cloneId: xId, fromClubId: a, toClubId: b, feeK: F + 100, wageK: 0, years: 0 },
  )
}

/**
 * NEG-049: each bid of a day gets its own answer. On an AI seller's clone before the deadline, with A's draw a yes and B's a
 * counter, A's fee is agreed and its personal terms open while B stays open in the fee stage with its counter (or its buyer's reply).
 * The same pair with both draws a yes, stepped with the deadline flag true: only the highest fee is agreed and the other fee-stage
 * bid closes outbid.
 */
export function neg049(): void {
  // part 1: before the deadline, one yes and one counter
  {
    const s = career('g264-b')
    const { x, a, b } = theirs(s)
    const F = Math.max(100, x.marketValueK)
    const nA = openBid(s, a, x, F + 200)
    const nB = openBid(s, b, x, F + 100)
    nB.hidden.reservationK = 3 * F
    nB.hidden.limitK = 10 * F
    s.harness = { answerU: (n) => (n.id === nA.id ? 0 : 1 - 1e-12), taste: () => JOINS }
    stepNegotiation(s, nA, false, 2, marketDay(s.world, s.derived))
    assert.deepEqual([nA.status, nA.stage, nA.turn, nA.fee!.agreedK], ['open', 'terms', 'clone', F + 200], 'A\'s yes opens personal terms')
    assert.ok(nA.terms!.offerWageK !== null, 'A\'s first wage offer is made')
    assert.deepEqual([nB.status, nB.stage], ['open', 'fee'], 'B stays open in its fee stage')
    assert.ok(nB.fee!.counterK !== null || nB.fee!.offerK > F + 100, 'B has its counter, or its buyer\'s reply')
  }
  // part 2: the deadline day, both draws a yes
  {
    const s = career('g264-c')
    const { x, a, b } = theirs(s)
    const F = Math.max(100, x.marketValueK)
    const nA = openBid(s, a, x, F + 200)
    const nB = openBid(s, b, x, F + 100)
    s.harness = { answerU: () => 0, taste: () => JOINS }
    stepNegotiation(s, nA, true, 20, marketDay(s.world, s.derived))
    assert.equal(nA.fee!.agreedK, F + 200, 'the highest fee is agreed')
    assert.equal(nB.fee!.agreedK, null, 'the other bid\'s fee is not agreed')
    assert.deepEqual([nB.status, nB.end], ['closed', 'outbid'], 'the other fee-stage bid closes outbid')
  }
}

/**
 * NEG-047: the replies waiting for the user go clone by clone. Three clubs bid for X with a bid for Y in between: X's three
 * come first, then Y's; with X's oldest bid declined his other two still come before Y's.
 */
export function neg047(): void {
  const s = career('g291-a'), w = s.world
  const { x, a, b } = mine(s)
  const y = Object.values(w.clones).sort((p, q) => p.id - q.id).find((c) => c !== x && c.clubId === w.userClubId && c.role !== 'P'
    && c.contract !== null && !c.contract.academy && c.joinedSeason !== w.season && saleKeepsSquad(w, c)
    && openOf(w, c.id).length === 0 && pendingOf(w, c.id) === undefined)
  assert.ok(y)
  const c = aiClubs(w)[2]
  w.clubs[c].finance.budgetK = w.clubs[c].finance.expectedRevenueK = RICH
  const x1 = bid(s, a, x, x.marketValueK), y1 = bid(s, a, y, y.marketValueK)
  const x2 = bid(s, b, x, x.marketValueK + 100), x3 = bid(s, c, x, x.marketValueK + 200)
  const ids = new Set([x1.id, x2.id, x3.id, y1.id])
  const waiting = () => pendingDecisions(s).flatMap((d) => (d.kind === 'negotiation-reply' && ids.has(d.negotiationId) ? [d.negotiationId] : []))
  assert.deepEqual(waiting(), [x1.id, x2.id, x3.id, y1.id])
  ok(s, { type: 'walk-away', negotiationId: x1.id })
  assert.deepEqual(waiting(), [x2.id, x3.id, y1.id])
}
