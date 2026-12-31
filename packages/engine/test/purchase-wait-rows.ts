// Rows of WM-311: the user's purchases over the budget wait for the money and the user chooses who is bought, who is
// cancelled and for whom the seller is asked to wait; AI buyers ask the user as seller. Run by purchase-wait.test.ts.
import assert from 'node:assert/strict'

import {
  WM39, WM91, ageOf, applyCommand, buildDerived, buildPackIndex, completeDeal, createCareer, decodeWorld, encodeWorld, marketDay, matchdayTalks,
  negotiationReplies, openNegotiation, pendingDecisions, releaseKeepsSquad, saleKeepsSquad, settlePlaces, stepNegotiation, stream, validateWorld, windowDay, worldHash,
  type Clone, type CloneId, type ClubId, type EngineEvent, type Negotiation, type Session, type World,
} from '../src/index.ts'
import { purchaseWaitChance } from '../src/negotiation.ts'
import { committedK } from '../src/pending.ts'
import { notKey } from './key-clones.ts'
import { ok, refused } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000

const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const negs = (w: World): Negotiation[] => w.market?.negotiations ?? []
const lastNeg = (w: World): Negotiation => {
  const n = negs(w).at(-1)
  assert.ok(n, 'a negotiation')
  return n
}
const step = (s: Session, n: Negotiation, day = 1, deadline = false): EngineEvent[] =>
  stepNegotiation(s, n, deadline, day, marketDay(s.world, s.derived))
const rebase = (s: Session): void => { s.derived = buildDerived(s.world) }

/** A budget set by hand, keeping the season ledger its sum. */
function setBudget(w: World, k: ClubId, budgetK: number): void {
  const f = w.clubs[k].finance
  f.season.startK += budgetK - f.budgetK
  f.budgetK = budgetK
}
const rich = (w: World, ks: ClubId[]): void => {
  for (const k of ks) { setBudget(w, k, RICH); w.clubs[k].finance.expectedRevenueK = RICH }
}
function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
const harnessYes = (s: Session): void => { s.harness = { ...s.harness, answerU: () => 0, taste: () => 20 } }
/** An AI club's settled clone in no talks, not moved this season, whose sale keeps his club legal. */
function buyable(w: World, user: ClubId, exclude: readonly CloneId[] = []): Clone {
  const c = aiClubs(w).flatMap((k) => Object.values(w.clones).filter((x) => x.clubId === k))
    .filter((x) => x.clubId !== user && eligible(w, x) && !(w.market?.negotiations ?? []).some((n) => n.status === 'open' && n.cloneId === x.id)
      && !x.loan && x.contract !== null && !x.contract.academy && x.joinedSeason !== w.season && releaseKeepsSquad(w, x) && !exclude.includes(x.id))
    .filter(notKey(w)).sort((a, b) => a.id - b.id)[0]
  assert.ok(c, 'an AI club clone the user may buy')
  return c
}
/** One of the user's eligible clones in no talks, whose sale keeps his squad legal. */
function sellable(w: World, user: ClubId): Clone {
  const c = Object.values(w.clones)
    .filter((x) => x.clubId === user && eligible(w, x) && !(w.market?.negotiations ?? []).some((n) => n.status === 'open' && n.cloneId === x.id)
      && !x.loan && x.contract !== null && x.joinedSeason !== w.season && saleKeepsSquad(w, x))
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(c, 'a user clone the AI may buy')
  return c
}
/** A seed whose purchase-wait draw for `id` is below 0.1: yes whatever the chance (its floor is 0.1). */
function yesSeed(id = 1): string {
  for (let i = 0; i < 1000; i++) {
    const seed = `pw-yes-${i}`
    if (stream(seed, 'purchase-wait', 1, id).next() < 0.1) return seed
  }
  return assert.fail('no yes seed')
}
/** A seed whose purchase-wait draw for `id` is above 0.95: no whatever the chance (its ceiling is 0.95). */
function noSeed(id = 1): string {
  for (let i = 0; i < 1000; i++) {
    const seed = `pw-no-${i}`
    if (stream(seed, 'purchase-wait', 1, id).next() > 0.95) return seed
  }
  return assert.fail('no no seed')
}
/** A purchase opened at `feeK` and carried to personal terms with the clone's ask waiting for the user. */
function toTerms(s: Session, c: Clone, feeK: number): Negotiation {
  ok(s, { type: 'open-negotiation', cloneId: c.id, feeK })
  const n = lastNeg(s.world)
  assert.deepEqual([n.kind, n.cloneId, n.status], ['purchase', c.id, 'open'])
  step(s, n)
  assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'buyer'])
  return n
}
/** The user counters the clone's ask, leaving the clone's turn. */
function toCloneTurn(s: Session, n: Negotiation): Negotiation {
  const t = n.terms!
  ok(s, { type: 'counter', negotiationId: n.id, wageK: t.askWageK, years: t.offerYears ?? t.demandYears })
  assert.equal(n.turn, 'clone')
  return n
}
/** Two purchases of the user at personal terms on the clone's turn, each within the budget alone. */
function twoTerms(s: Session, feeK = 1000, budgetK = 1500): { x: Clone; y: Clone; nx: Negotiation; ny: Negotiation } {
  const w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  setBudget(w, user, budgetK)
  rebase(s)
  harnessYes(s)
  const x = buyable(w, user), y = buyable(w, user, [x.id])
  const nx = toCloneTurn(s, toTerms(s, x, feeK))
  const ny = toCloneTurn(s, toTerms(s, y, feeK))
  return { x, y, nx, ny }
}
/** Two purchases the user's budget covers together only partially, both waiting for the money. */
function twoAsks(s: Session, feeK = 1000, budgetK = 1500): { x: Clone; y: Clone; nx: Negotiation; ny: Negotiation } {
  const out = twoTerms(s, feeK, budgetK)
  step(s, out.nx)
  assert.equal(out.nx.waiting?.money, 'ask')
  step(s, out.ny)
  assert.equal(out.ny.waiting?.money, 'ask')
  return out
}
/** An AI buyer at personal terms with one of the user's clones, its fee over its budget, asking the user to wait. */
function aiBuyerAsk(s: Session, feeK = 1000): { m: Clone; j: ClubId; n: Negotiation } {
  const w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  rebase(s)
  s.harness = { ...s.harness, taste: () => 20 }
  const m = sellable(w, user)
  const j = aiClubs(w)[0]
  openNegotiation(s, j, m.id, { feeK }, { limitK: RICH, need: { kind: 'squad-minimum' } })
  const n = lastNeg(w)
  assert.deepEqual([n.kind, n.buyerId, n.sellerId, n.turn], ['purchase', j, user, 'seller'])
  ok(s, { type: 'accept', negotiationId: n.id })
  assert.deepEqual([n.stage, n.turn], ['terms', 'clone'])
  n.terms!.offerWageK = n.terms!.demandWageK
  setBudget(w, j, 0)
  rebase(s)
  step(s, n)
  assert.deepEqual([n.status, n.waiting?.money, n.turn], ['open', 'ask', 'seller'])
  return { m, j, n }
}

/**
 * MONEY-001: two purchases each within the budget alone ask together, buy nothing, pay no fee, commit nothing, and raise
 * one purchases-over-budget decision that holds the calendar and is not a negotiation-reply.
 */
export function money001(): void {
  const s = career('pw-001'), w = s.world, user = w.userClubId!
  const { x, y, nx, ny } = twoAsks(s)
  assert.deepEqual([nx.status, nx.waiting?.money, nx.turn], ['open', 'ask', 'buyer'])
  assert.deepEqual([ny.status, ny.waiting?.money, ny.turn], ['open', 'ask', 'buyer'])
  assert.equal(nx.held, undefined)
  assert.equal(w.clones[x.id].clubId, x.clubId)
  assert.equal(w.clones[y.id].clubId, y.clubId)
  assert.equal(w.clubs[user].finance.season.feesOutK, 0, 'no fee is paid')
  assert.equal(committedK(w, user), 0, 'a money wait is not committed')
  const decisions = pendingDecisions(s)
  const group = decisions.find((d) => d.kind === 'purchases-over-budget')
  assert.ok(group && group.kind === 'purchases-over-budget')
  assert.deepEqual(group.negotiationIds, [nx.id, ny.id])
  assert.ok(!negotiationReplies(w, user).some((d) => d.kind === 'negotiation-reply' && (d.negotiationId === nx.id || d.negotiationId === ny.id)))
  refused(s, { type: 'advance-window-day' }, 'pending-decisions')
  for (const n of [nx, ny]) {
    refused(s, { type: 'accept', negotiationId: n.id }, 'not-your-turn')
    refused(s, { type: 'counter', negotiationId: n.id, wageK: 10, years: 1 }, 'not-your-turn')
    refused(s, { type: 'walk-away', negotiationId: n.id }, 'not-your-turn')
  }
}

/**
 * MONEY-002: settle-purchases buys one and cancels the other walked-away; ids not in the group or repeated are
 * unknown-negotiation and a sum over available is insufficient-budget.
 */
export function money002(): void {
  const s = career('pw-002'), w = s.world, user = w.userClubId!
  const { x, y, nx, ny } = twoAsks(s)
  refused(s, { type: 'settle-purchases', buy: [nx.id, nx.id], wait: [] }, 'unknown-negotiation')
  refused(s, { type: 'settle-purchases', buy: [999], wait: [] }, 'unknown-negotiation')
  refused(s, { type: 'settle-purchases', buy: [nx.id, ny.id], wait: [] }, 'insufficient-budget')
  ok(s, { type: 'settle-purchases', buy: [nx.id], wait: [] })
  assert.equal(nx.status, 'completed')
  assert.equal(w.clones[x.id].clubId, user)
  assert.equal(w.clones[y.id].clubId, y.clubId, 'the cancelled clone stays at his club')
  assert.deepEqual([ny.status, ny.end], ['closed', 'walked-away'])
  assert.equal(w.clubs[user].finance.season.feesOutK, nx.fee!.agreedK)
  assert.ok(!pendingDecisions(s).some((d) => d.kind === 'purchases-over-budget'))
}

/**
 * MONEY-003: settle-purchases asking the seller to wait, a yes holds the deal with rivals closed, and the held purchase
 * completes by itself as the budget grows.
 */
export function money003(): void {
  const s = career(yesSeed()), w = s.world, user = w.userClubId!
  const { x, y, nx, ny } = twoAsks(s)
  ok(s, { type: 'settle-purchases', buy: [], wait: [nx.id] })
  assert.equal(nx.held, true)
  assert.deepEqual([nx.status, nx.waiting?.money, nx.turn], ['open', 'held', 'clone'])
  assert.equal(w.clones[x.id].clubId, x.clubId, 'the held clone stays at the seller')
  assert.deepEqual([ny.status, ny.end], ['closed', 'walked-away'])
  assert.equal(w.clones[y.id].clubId, y.clubId)
  assert.equal(w.clubs[user].finance.season.feesOutK, 0, 'no fee is paid while held')
  assert.ok(!pendingDecisions(s).some((d) => d.kind === 'purchases-over-budget'))
  setBudget(w, user, 2000)
  rebase(s)
  ok(s, { type: 'advance-window-day' })
  assert.equal(nx.status, 'completed', 'the held purchase completes once the budget covers it')
  assert.equal(w.clones[x.id].clubId, user)
  assert.equal(w.clubs[user].finance.season.feesOutK, nx.fee!.agreedK)
}

/** MONEY-004: a no to the seller ends the purchase insufficient-budget and pays nothing. */
export function money004(): void {
  const s = career(noSeed()), w = s.world, user = w.userClubId!
  const { x, y, nx, ny } = twoAsks(s)
  ok(s, { type: 'settle-purchases', buy: [], wait: [nx.id] })
  assert.deepEqual([nx.status, nx.end], ['closed', 'insufficient-budget'])
  assert.equal(w.clones[x.id].clubId, x.clubId)
  assert.deepEqual([ny.status, ny.end], ['closed', 'walked-away'])
  assert.equal(w.clones[y.id].clubId, y.clubId)
  assert.equal(w.clubs[user].finance.season.feesOutK, 0)
}

/** MONEY-005: the seller's chance of waiting is higher when the clone is listed and lower with a rival and with more days left. */
export function money005(): void {
  const s = career('pw-005'), w = s.world, user = w.userClubId!
  const { x, nx } = twoAsks(s)
  const base = purchaseWaitChance(s, nx, 1)
  x.listed = true
  const listed = purchaseWaitChance(s, nx, 1)
  assert.ok(listed > base, `listed ${listed} not above ${base}`)
  delete x.listed
  const rivalClub = aiClubs(w).find((k) => k !== x.clubId)!
  openNegotiation(s, rivalClub, x.id, { feeK: 100 }, { limitK: RICH, need: { kind: 'squad-minimum' } })
  const rival = lastNeg(w)
  const withRival = purchaseWaitChance(s, nx, 1)
  assert.ok(withRival < base, `rival ${withRival} not below ${base}`)
  rival.status = 'closed'
  rival.end = 'walked-away'
  const later = purchaseWaitChance(s, nx, WM91.summer - 1)
  assert.ok(later > base, `later ${later} not above ${base}`)
}

/** MONEY-006: the window's last day and the season's last matchday close a money wait insufficient-budget with nothing paid. */
export function money006(): void {
  {
    const s = career('pw-006a'), w = s.world, user = w.userClubId!
    const { x, y, nx, ny } = twoAsks(s)
    w.phase = { kind: 'summer-window', day: WM91.summer }
    windowDay(s)
    for (const n of [nx, ny]) assert.deepEqual([n.status, n.end], ['closed', 'insufficient-budget'])
    assert.equal(w.clones[x.id].clubId, x.clubId)
    assert.equal(w.clones[y.id].clubId, y.clubId)
    assert.equal(w.clubs[user].finance.season.feesOutK, 0)
  }
  {
    const s = career('pw-006b'), w = s.world, user = w.userClubId!
    const { x, y, nx, ny } = twoAsks(s)
    w.phase = { kind: 'matchday', next: 38 }
    matchdayTalks(s, 38, true)
    for (const n of [nx, ny]) assert.deepEqual([n.status, n.end], ['closed', 'insufficient-budget'])
    assert.equal(w.clones[x.id].clubId, x.clubId)
    assert.equal(w.clones[y.id].clubId, y.clubId)
    assert.equal(w.clubs[user].finance.season.feesOutK, 0)
  }
}

/** MONEY-007: accept with wait asks the seller in the fee stage and the terms stage; a covered fee rejects invalid-amount. */
export function money007(): void {
  {
    const s = career(yesSeed(1)), w = s.world, user = w.userClubId!
    rich(w, [user, ...aiClubs(w)])
    setBudget(w, user, 2000)
    rebase(s)
    harnessYes(s)
    const c = buyable(w, user)
    ok(s, { type: 'open-negotiation', cloneId: c.id, feeK: 1000 })
    const n = lastNeg(w)
    n.fee!.counterK = 1000
    n.turn = 'buyer'
    refused(s, { type: 'accept', negotiationId: n.id, wait: true }, 'invalid-amount')
    setBudget(w, user, 500)
    rebase(s)
    refused(s, { type: 'accept', negotiationId: n.id }, 'insufficient-budget')
    ok(s, { type: 'accept', negotiationId: n.id, wait: true })
    assert.deepEqual([n.status, n.stage, n.held], ['open', 'terms', true])
    assert.equal(n.fee!.agreedK, 1000)
  }
  {
    const s = career(yesSeed(1)), w = s.world, user = w.userClubId!
    rich(w, [user, ...aiClubs(w)])
    setBudget(w, user, 2000)
    rebase(s)
    harnessYes(s)
    const c = buyable(w, user)
    const n = toTerms(s, c, 1000)
    setBudget(w, user, 500)
    rebase(s)
    ok(s, { type: 'accept', negotiationId: n.id, wait: true })
    assert.equal(n.held, true)
    assert.deepEqual([n.status, n.waiting?.money, n.turn], ['open', 'held', 'clone'])
    assert.equal(w.clones[c.id].clubId, c.clubId, 'the held clone stays at the seller')
    assert.equal(w.clubs[user].finance.season.feesOutK, 0)
    ok(s, { type: 'walk-away', negotiationId: n.id })
    assert.deepEqual([n.status, n.end], ['closed', 'walked-away'])
  }
}

/** MONEY-008: within the budget the purchases complete at once with no waiting and no decision. */
export function money008(): void {
  const s = career('pw-008'), w = s.world, user = w.userClubId!
  const { x, y, nx, ny } = twoTerms(s, 1000, 2500)
  step(s, nx)
  step(s, ny)
  assert.equal(nx.status, 'completed')
  assert.equal(ny.status, 'completed')
  assert.equal(nx.waiting, undefined)
  assert.equal(ny.waiting, undefined)
  assert.equal(w.clones[x.id].clubId, user)
  assert.equal(w.clones[y.id].clubId, user)
  assert.equal(w.clubs[user].finance.season.feesOutK, 2000)
  assert.ok(!pendingDecisions(s).some((d) => d.kind === 'purchases-over-budget'))
}

/** MONEY-009: an AI buyer's purchase of the user's clone over its budget asks him; yes holds and completes, no ends rejected. */
export function money009(): void {
  {
    const s = career(yesSeed(1)), w = s.world, user = w.userClubId!
    const { m, j, n } = aiBuyerAsk(s)
    const decisions = pendingDecisions(s)
    assert.ok(decisions.some((d) => d.kind === 'wait-request' && d.negotiationId === n.id))
    assert.ok(!negotiationReplies(w, user).some((d) => d.kind === 'negotiation-reply' && d.negotiationId === n.id))
    refused(s, { type: 'accept', negotiationId: n.id }, 'not-your-turn')
    refused(s, { type: 'counter', negotiationId: n.id, feeK: 1200 }, 'not-your-turn')
    refused(s, { type: 'walk-away', negotiationId: n.id }, 'not-your-turn')
    ok(s, { type: 'answer-wait', negotiationId: n.id, yes: true })
    assert.equal(n.held, true)
    assert.deepEqual([n.status, n.waiting?.money, n.turn], ['open', 'held', 'clone'])
    assert.equal(w.clones[m.id].clubId, user)
    assert.equal(w.clubs[user].finance.season.feesInK, 0)
    setBudget(w, j, 2000)
    rebase(s)
    settlePlaces(s, 1)
    assert.equal(n.status, 'completed')
    assert.equal(w.clones[m.id].clubId, j)
    assert.equal(w.clubs[user].finance.season.feesInK, 1000)
  }
  {
    const s = career(noSeed(1)), w = s.world, user = w.userClubId!
    const { m, n } = aiBuyerAsk(s)
    ok(s, { type: 'answer-wait', negotiationId: n.id, yes: false })
    assert.deepEqual([n.status, n.end], ['closed', 'rejected'])
    assert.equal(w.clones[m.id].clubId, user)
    assert.equal(w.clubs[user].finance.season.feesInK, 0)
  }
}

/**
 * MONEY-010: under the autopilot the decisions do not hold the calendar; the step completes covered ask deals oldest
 * first, ends the others insufficient-budget and answers an AI buyer's request yes; under the harness the user's club
 * stays as today and an over-budget purchase ends insufficient-budget.
 */
export function money010(): void {
  {
    const s = career('pw-010a'), w = s.world, user = w.userClubId!
    const { x, nx, ny } = twoAsks(s)
    assert.ok(pendingDecisions(s).some((d) => d.kind === 'purchases-over-budget'))
    ok(s, { type: 'advance-window-day', autopilot: 'start' })
    assert.equal(nx.status, 'completed', 'the oldest ask deal covered completes under the autopilot')
    assert.equal(w.clones[x.id].clubId, user)
    assert.deepEqual([ny.status, ny.end], ['closed', 'insufficient-budget'])
    assert.ok(!pendingDecisions(s).some((d) => d.kind === 'purchases-over-budget'))
  }
  {
    const s = career('pw-010b'), w = s.world, user = w.userClubId!
    const { m, n } = aiBuyerAsk(s)
    assert.ok(pendingDecisions(s).some((d) => d.kind === 'wait-request'))
    ok(s, { type: 'advance-window-day', autopilot: 'start' })
    assert.equal(n.held, true, 'the autopilot answers an AI buyer\'s request yes')
    assert.deepEqual([n.status, n.waiting?.money, n.turn], ['open', 'held', 'clone'])
    assert.equal(w.clones[m.id].clubId, user)
  }
  {
    const s = career('pw-010c'), w = s.world, user = w.userClubId!
    rich(w, [user, ...aiClubs(w)])
    setBudget(w, user, 2000)
    rebase(s)
    harnessYes(s)
    const c = buyable(w, user)
    const n = toTerms(s, c, 1000)
    setBudget(w, user, 500)
    rebase(s)
    s.harness = { ...s.harness, userAi: true }
    completeDeal(s, n, n.terms!.askWageK, n.terms!.offerYears ?? n.terms!.demandYears, 1)
    assert.deepEqual([n.status, n.end], ['closed', 'insufficient-budget'])
    assert.equal(n.waiting, undefined)
  }
}

/** MONEY-011: a world with money waits and held fields passes validateWorld and round-trips a save; an unknown money is refused. */
export function money011(): void {
  {
    const s = career('pw-011a')
    twoAsks(s)
    const json = encodeWorld(s.world)
    assert.deepEqual(validateWorld(json), [])
    const back = decodeWorld(json)
    assert.ok('world' in back)
    assert.equal(worldHash(back.world), worldHash(s.world))
  }
  {
    const s = career('pw-011b')
    aiBuyerAsk(s)
    assert.deepEqual(validateWorld(encodeWorld(s.world)), [], 'an AI buyer asking the user to wait')
  }
  {
    const s = career(yesSeed(1))
    const { nx } = twoAsks(s)
    ok(s, { type: 'settle-purchases', buy: [], wait: [nx.id] })
    const json = encodeWorld(s.world)
    assert.deepEqual(validateWorld(json), [])
    const back = decodeWorld(json)
    assert.ok('world' in back)
    assert.equal(worldHash(back.world), worldHash(s.world))
    const bad = structuredClone(json) as unknown as { market: { negotiations: { waiting?: { money?: string } }[] } }
    bad.market.negotiations.find((n) => n.waiting)!.waiting!.money = 'later'
    assert.ok(validateWorld(bad).some((e) => e.detail.includes('ask, held')))
  }
}
