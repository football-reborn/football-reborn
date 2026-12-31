// Rows of WM-312: an AI club that strongly wants a clone it cannot pay names one of its own to sell and waits for the sale's
// money. Run by sell-to-buy.test.ts and by specs/adapters/sell-to-buy.ts.
import assert from 'node:assert/strict'

import {
  WM18, WM39, WM91, WM99, WM109, WM110, WM312, ageOf, applyCommand, askEstimate, askingBase, askingBidFactor, buildDerived, buildPackIndex, createCareer, decodeWorld,
  encodeWorld, isListed, limitBase, marketDay, managersOf, maxWage, newScan, openNegotiation, saleKeepsSquad, settlePlaces,
  slotValue, stream, validateWorld, valueView, worldHash,
  type Clone, type CloneId, type ClubId, type MarketDay, type Negotiation, type Session, type Slot, type World,
} from '../src/index.ts'
import { aiPlan, chasePick, freeBudgetK } from '../src/ai/market.ts'
import { ok } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000
const CHASER = 102 as ClubId
const RICH_CLUB = 104 as ClubId
const clubIds = (w: World): ClubId[] => (Object.keys(w.clubs).map(Number) as ClubId[]).sort((a, b) => a - b)

/** A budget set by hand, keeping the season ledger its sum. */
function setBudget(w: World, k: ClubId, budgetK: number): void {
  const f = w.clubs[k].finance
  f.season.startK += budgetK - f.budgetK
  f.budgetK = budgetK
}
function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
const rebase = (s: Session): void => { s.derived = buildDerived(s.world) }
const dayOf = (s: Session): MarketDay => marketDay(s.world, s.derived, false, managersOf(s.world, pack))
const harnessYes = (s: Session): void => { s.harness = { ...s.harness, answerU: () => 0, taste: () => 20 } }
const chaseNeg = (w: World): Negotiation | undefined => (w.market?.negotiations ?? []).find((n) => n.hidden.sellId !== undefined)

/** Sets clone `c`'s market value so `askEstimate` without a buyer reads `est` (iterated, as a top-three place may change). */
function setEstimate(s: Session, c: Clone, est: number): void {
  const w = s.world
  c.marketValueK = 1000
  rebase(s)
  for (let i = 0; i < 4; i++) {
    const now = askEstimate(w, s.derived, c, dayOf(s))
    assert.ok(now > 0, `no estimate for clone ${c.id}`)
    c.marketValueK *= est / now
    rebase(s)
  }
}
/** Sets clone `c`'s market value so buyer `k`'s `askEstimate` reads `fee`. */
function setFee(s: Session, c: Clone, k: ClubId, fee: number): void {
  const w = s.world
  c.marketValueK = 1000
  rebase(s)
  for (let i = 0; i < 4; i++) {
    const now = askEstimate(w, s.derived, c, dayOf(s), k)
    assert.ok(now > 0, `no fee estimate for clone ${c.id}`)
    c.marketValueK *= fee / now
    rebase(s)
  }
}
function highestOtherFeeLimit(w: World, day: MarketDay, k: ClubId): number {
  return Math.max(0, ...clubIds(w).filter((j) => j !== k && j !== w.userClubId).map((j) => aiPlan(w, j, day).feeLimitK))
}

interface Controlled {
  s: Session; w: World; k: ClubId; rich: ClubId; target: Clone; sell: Clone
  starter: { id: CloneId; slot: Slot; v: number }; day: MarketDay
}
/**
 * A synthetic career at season `season` (2 by default), summer window day `day`: only CHASER has a budget (16000) and
 * RICH_CLUB a fee limit, so only the chaser may chase. The target is another AI club's best eligible clone in the chaser's
 * weakest starter's slot; the sell clone is the chaser's lowest-id eligible clone lower in that slot whose sale keeps WM-41's
 * minimums. The target's fee and the sale's estimate are scaled to `targetFee` and `sellEst` by market value, all other values at 1.
 */
function controlled(seed: string, opts: { season?: number; day?: number; targetFee?: number; sellEst?: number; userTarget?: boolean; targetId?: number; sellId?: number; chaserBudget?: number } = {}): Controlled {
  const s = career(seed), w = s.world, user = w.userClubId!
  w.season = opts.season ?? 2
  w.phase = { kind: 'summer-window', day: opts.day ?? 2 }
  for (const c of clubIds(w)) if (c !== CHASER && c !== RICH_CLUB) setBudget(w, c, -1)
  w.clubs[RICH_CLUB].finance.expectedRevenueK = RICH
  setBudget(w, RICH_CLUB, RICH)
  if (opts.chaserBudget !== undefined) setBudget(w, CHASER, opts.chaserBudget)
  w.clubs[CHASER].popularity = 255
  rebase(s)
  let day = dayOf(s)
  const lineup = day.lineup(CHASER)
  assert.ok(lineup, 'the chaser fields a lineup')
  const slots = WM18.formations[lineup.formation]
  const starter = lineup.starters.map((id, i) => ({ id, slot: slots[i], v: slotValue(s.derived, id, slots[i]) }))
    .sort((a, b) => a.v - b.v || a.id - b.id)[0]
  const eligible = (c: Clone) => c.clubId !== null && ageOf(c, w.season) >= WM39.eligibleAge && !c.loan && c.joinedSeason !== w.season
    && c.contract !== null && !c.contract.academy && c.contract.untilSeason > w.season
  const target = opts.targetId !== undefined ? w.clones[opts.targetId as CloneId] : day.clubClones()
    .filter((c) => eligible(c) && (opts.userTarget ? c.clubId === user : c.clubId !== CHASER && c.clubId !== RICH_CLUB && c.clubId !== user))
    .sort((a, b) => slotValue(s.derived, b.id, starter.slot) - slotValue(s.derived, a.id, starter.slot) || a.id - b.id)[0]
  assert.ok(target, 'a target')
  const sells = day.squad(CHASER)
    .filter((c) => eligible(c) && slotValue(s.derived, c.id, starter.slot) < slotValue(s.derived, target.id, starter.slot) && saleKeepsSquad(w, c))
    .sort((a, b) => a.id - b.id)
  const sell = opts.sellId !== undefined ? w.clones[opts.sellId as CloneId] : sells.find((c) => !isListed(w, s.derived, c.id, day)) ?? sells[0]
  assert.ok(sell, 'a clone to sell')
  for (const c of Object.values(w.clones)) if (c.id !== target.id && c.id !== sell.id) c.marketValueK = 1
  target.marketValueK = 1000
  sell.marketValueK = 1000
  rebase(s)
  setFee(s, target, CHASER, opts.targetFee ?? 50_000)
  setEstimate(s, sell, opts.sellEst ?? 50_000)
  if (target.clubId !== null) w.clubs[target.clubId].popularity = 0
  rebase(s)
  day = dayOf(s)
  return { s, w, k: CHASER, rich: RICH_CLUB, target, sell, starter, day }
}
/** Runs `f` with WM312.chance set, then restores it. */
function withChance<T>(chance: number, f: () => T): T {
  const rule = WM312 as unknown as { chance: number }
  const kept = rule.chance
  rule.chance = chance
  try { return f() } finally { rule.chance = kept }
}
/** A world with only `target` and `sell` valued, at the given fee and sale estimate. */
function onlyTarget(s: Session, target: Clone, sell: Clone, targetFee: number, sellEst: number): MarketDay {
  const w = s.world
  for (const c of Object.values(w.clones)) if (c.id !== target.id && c.id !== sell.id) c.marketValueK = 1
  target.marketValueK = 1000
  sell.marketValueK = 1000
  rebase(s)
  setFee(s, target, CHASER, targetFee)
  setEstimate(s, sell, sellEst)
  if (target.clubId !== null) w.clubs[target.clubId].popularity = 0
  rebase(s)
  return dayOf(s)
}

/**
 * MONEY-012: WM-312's chase is open in a window and up to 4 days before its last, with a budget of 0 or more,
 * a yes draw and no chase yet this window; a no draw, a negative budget, another day and an earlier chase close it.
 */
export function money012(): void {
  const { s, w, k, target, sell, starter } = controlled('stb-yes-17')
  const pick = (): ReturnType<typeof chasePick> => chasePick(w, s.derived, k, dayOf(s), newScan(w))
  assert.ok(pick(), 'the baseline chase')
  w.season = 1; rebase(s)
  assert.ok(withChance(1, pick), 'season 1')
  w.season = 2; rebase(s)
  const phase = w.phase
  w.phase = { kind: 'matchday', next: 1 }; rebase(s)
  assert.equal(pick(), null, 'outside a window')
  w.phase = { kind: 'summer-window', day: WM91.summer - WM312.lastDays + 1 }; rebase(s)
  assert.equal(pick(), null, 'fewer than lastDays before the last')
  w.phase = { kind: 'summer-window', day: WM91.summer - WM312.lastDays }; rebase(s)
  assert.ok(pick(), 'exactly lastDays before the last')
  w.phase = phase; rebase(s)
  const budget = w.clubs[k].finance.budgetK
  setBudget(w, k, -1); rebase(s)
  assert.equal(pick(), null, 'a budget below 0')
  setBudget(w, k, budget); rebase(s)
  assert.equal(withChance(0.01, pick), null, 'the draw is above the chance')
  assert.ok(withChance(0.02, pick), 'the draw is below the chance')
  openNegotiation(s, k, target.id, { feeK: 100 }, { limitK: 100_000, need: { kind: 'upgrade', starterId: starter.id } })
  w.market!.negotiations.at(-1)!.hidden.sellId = sell.id
  assert.equal(pick(), null, 'a chase already opened this window')
}

/**
 * MONEY-013: the target beats a weakest starter by WM-312's 12 (not WM-109's 8), its fee is over WM-108's limit, the user's
 * clones are targets too; the sale is lower in the slot, under a professional contract beyond the season, not on loan or
 * joined this season, in no talks or pending transfer and keeps WM-41's minimums; the expected price is 0.9 × the lower of
 * its estimate and the highest other fee limit; the lowest price covering the shortfall wins, ties to the lower id; limitK is
 * the free budget plus that price.
 */
export function money013(): void {
  const { s, w, k, target, sell, starter, day } = controlled('stb-yes-17')
  const pick = chasePick(w, s.derived, k, day, newScan(w))
  assert.ok(pick)
  assert.deepEqual([pick.x.id, pick.sellId], [target.id, sell.id])
  assert.ok(slotValue(s.derived, target.id, starter.slot) - starter.v >= WM312.gainMin, 'the target gains at least 12')
  assert.ok(askEstimate(w, s.derived, target, day, k) > aiPlan(w, k, day).feeLimitK, 'the fee is over the fee limit')
  const other = highestOtherFeeLimit(w, day, k)
  const price = WM312.price * Math.min(askEstimate(w, s.derived, sell, day), other)
  assert.ok(Math.abs(pick.limitK - (freeBudgetK(w, k) + price)) < 1e-9, 'limitK is the free budget plus the expected price')
  assert.ok(!sell.loan && sell.contract !== null && !sell.contract.academy && sell.contract.untilSeason > w.season)
  assert.notEqual(sell.joinedSeason, w.season)
  assert.ok(slotValue(s.derived, sell.id, starter.slot) < slotValue(s.derived, target.id, starter.slot), 'the sale is lower in the slot')
  assert.ok(saleKeepsSquad(w, sell), 'the sale keeps WM-41 minimums')
  assert.ok(!(w.market?.negotiations ?? []).some((n) => n.cloneId === sell.id), 'the sale is in no talks')
  // WM-312's 12: a clone 8..12 above the weakest starter is no target, even with a fee over the limit and a sale that covers it
  const almost = w.clones[204 as CloneId]
  const gain = slotValue(s.derived, almost.id, starter.slot) - starter.v
  assert.ok(gain >= 8 && gain < WM312.gainMin, `clone 204 gains ${gain}`)
  onlyTarget(s, almost, sell, 50_000, 50_000)
  assert.equal(chasePick(w, s.derived, k, dayOf(s), newScan(w)), null, 'a gain between 8 and 12 is no target')
  // a fee at or below the fee limit is no target either
  onlyTarget(s, target, sell, 7_000, 50_000)
  assert.equal(chasePick(w, s.derived, k, dayOf(s), newScan(w)), null, 'a fee within the fee limit')
  // the user's clones are targets
  const user = controlled('stb-yes-17', { userTarget: true })
  const userPick = chasePick(user.w, user.s.derived, user.k, user.day, newScan(user.w))
  assert.ok(userPick && userPick.x.clubId === user.w.userClubId, 'the user\'s clone is a target')
  // the cheapest sale covering the shortfall wins; ties to the lower id
  const p = controlled('stb-yes-17', { targetFee: 30_000, sellEst: 30_000 })
  const pDay = dayOf(p.s)
  const sells = pDay.squad(p.k).filter((c) => !c.loan && c.contract !== null && !c.contract.academy && c.contract.untilSeason > p.w.season
    && c.joinedSeason !== p.w.season && slotValue(p.s.derived, c.id, p.starter.slot) < slotValue(p.s.derived, p.target.id, p.starter.slot) && saleKeepsSquad(p.w, c))
    .sort((a, b) => a.id - b.id)
  const [a, b] = sells
  assert.ok(a && b && a.id < b.id, 'two sale candidates')
  setEstimate(p.s, a, 30_000); setEstimate(p.s, b, 26_000); rebase(p.s)
  assert.equal(chasePick(p.w, p.s.derived, p.k, dayOf(p.s), newScan(p.w))?.sellId, b.id, 'the lower price wins')
  setEstimate(p.s, b, 10_000); rebase(p.s)
  assert.equal(chasePick(p.w, p.s.derived, p.k, dayOf(p.s), newScan(p.w))?.sellId, a.id, 'a sale short of the shortfall is passed over')
  setEstimate(p.s, a, 30_000); setEstimate(p.s, b, 30_000); rebase(p.s)
  assert.equal(chasePick(p.w, p.s.derived, p.k, dayOf(p.s), newScan(p.w))?.sellId, a.id, 'a tie goes to the lower id')
}

/**
 * MONEY-014: windowDay opens the chase at WM-110's first offer with W = min(limitBase × its view, the chase's limitK) and
 * hidden.sellId; the named clone joins the transfer list from the moment the fee is agreed, and no bid opens when W is under
 * the target's estimated fee.
 */
export function money014(): void {
  const { s, w, k, target, sell, starter, day } = controlled('stb-yes-17')
  const pick = chasePick(w, s.derived, k, day, newScan(w))
  assert.ok(pick)
  assert.equal(isListed(w, s.derived, sell.id, day), false, 'not on the list before the fee is agreed')
  const view = valueView(w, k, target.id), fee = askEstimate(w, s.derived, target, day, k)
  const expectedW = Math.min(limitBase(w, s.derived, day, k, target, pick.gain) * view, pick.limitK)
  const base = askingBase(w, s.derived, target, day)
  const expectedOffer = Math.floor(Math.min(expectedW, base !== null
    ? Math.max(WM99.fee.min, base * askingBidFactor(w, k, target.id, target.listedWindows ?? 0))
    : WM110.firstOffer * fee * view))
  harnessYes(s)
  ok(s, { type: 'advance-window-day' })
  const n = chaseNeg(w)
  assert.ok(n)
  assert.deepEqual([n.kind, n.buyerId, n.sellerId, n.cloneId, n.hidden.sellId], ['purchase', k, target.clubId, target.id, sell.id])
  assert.deepEqual(n.hidden.need, { kind: 'upgrade', starterId: starter.id })
  assert.equal(n.hidden.limitK, expectedW)
  assert.equal(n.fee!.offerK, expectedOffer)
  assert.equal(n.fee!.agreedK, expectedOffer)
  assert.deepEqual([n.stage, n.turn], ['terms', 'clone'])
  assert.equal(isListed(w, s.derived, sell.id, dayOf(s)), true, 'on the list from the fee agreed')
  // W under the estimated fee opens no bid and leaves the club to its normal openings
  const under = controlled('stb-yes-17', { targetFee: 1_000_000, sellEst: 1_200_000 })
  assert.equal(chasePick(under.w, under.s.derived, under.k, under.day, newScan(under.w)), null)
  harnessYes(under.s)
  ok(under.s, { type: 'advance-window-day' })
  assert.ok(!(under.w.market?.negotiations ?? []).some((x) => x.buyerId === under.k && x.cloneId === under.target.id), 'no bid opens under W')
}

/**
 * MONEY-015: an over-budget chase asks the AI seller to wait; a yes holds it and it completes when the budget covers the fee,
 * paying it and moving the target; a no closes it insufficient-budget with nothing paid; WM-258 (2) does not withdraw it.
 */
export function money015(): void {
  {
    const { s, w, k, target, sell, starter } = controlled('stb-yes-17')
    harnessYes(s)
    ok(s, { type: 'advance-window-day' })
    const n = chaseNeg(w)
    assert.ok(n)
    const fee = n.fee!.agreedK!
    const seller = target.clubId!
    assert.ok(fee > w.clubs[k].finance.budgetK, `fee ${fee} over budget ${w.clubs[k].finance.budgetK}`)
    // the fee is agreed and over the budget, yet WM-258 (2) leaves the chase open to ask the seller
    ok(s, { type: 'advance-window-day' })
    assert.equal(n.status, 'open')
    assert.equal(n.held, true)
    assert.deepEqual([n.waiting?.money, n.turn], ['held', 'clone'])
    assert.equal(w.clones[target.id].clubId, seller)
    assert.equal(w.clubs[k].finance.season.feesOutK, 0, 'nothing paid while held')
    assert.equal(isListed(w, s.derived, sell.id, dayOf(s)), true)
    ok(s, { type: 'advance-window-day' })
    assert.deepEqual([n.status, n.held, n.waiting?.money], ['open', true, 'held'], 'not withdrawn while short')
    setBudget(w, k, fee)
    rebase(s)
    const feesOut = w.clubs[k].finance.season.feesOutK, feesIn = w.clubs[seller].finance.season.feesInK
    const phase = w.phase
    assert.equal(phase.kind, 'summer-window')
    settlePlaces(s, phase.day)
    assert.equal(n.status, 'completed')
    assert.equal(w.clones[target.id].clubId, k)
    assert.equal(w.clones[sell.id].clubId, k, 'the named clone stays at the buyer without a sale')
    assert.equal(w.clubs[k].finance.season.feesOutK - feesOut, fee)
    assert.equal(w.clubs[seller].finance.season.feesInK - feesIn, fee)
    assert.equal(isListed(w, s.derived, sell.id, dayOf(s)), false, 'the named clone leaves the list')
  }
  {
    // stb-43's purchase-wait draw for negotiation 1 is 0.75, above the seller's 0.32 with the target unlisted
    const { s, w, k, target, sell } = controlled('stb-43', { targetFee: 30_000, sellEst: 40_000, chaserBudget: 5_000 })
    harnessYes(s)
    ok(s, { type: 'advance-window-day' })
    const n = chaseNeg(w)
    assert.ok(n)
    const seller = target.clubId!
    assert.ok(n.fee!.agreedK! > w.clubs[k].finance.budgetK, 'fee over the budget')
    const feesOut = w.clubs[k].finance.season.feesOutK
    ok(s, { type: 'advance-window-day' })
    assert.deepEqual([n.status, n.end], ['closed', 'insufficient-budget'])
    assert.equal(w.clones[target.id].clubId, seller)
    assert.equal(w.clubs[k].finance.season.feesOutK, feesOut)
    assert.equal(isListed(w, s.derived, sell.id, dayOf(s)), false)
  }
}

/**
 * MONEY-016: a held chase whose money never comes closes insufficient-budget at the end of the talks, nothing is paid and
 * the named clone leaves the list; a budget that falls still does not withdraw it.
 */
export function money016(): void {
  const { s, w, k, target, sell } = controlled('stb-yes-17')
  harnessYes(s)
  ok(s, { type: 'advance-window-day' })
  const n = chaseNeg(w)
  assert.ok(n)
  const seller = target.clubId!
  ok(s, { type: 'advance-window-day' })
  assert.deepEqual([n.held, n.waiting?.money], [true, 'held'])
  setBudget(w, k, 0)
  rebase(s)
  ok(s, { type: 'advance-window-day' })
  assert.deepEqual([n.status, n.held, n.waiting?.money], ['open', true, 'held'], 'a budget that falls does not withdraw it')
  const feesOut = w.clubs[k].finance.season.feesOutK
  w.phase = { kind: 'summer-window', day: WM91.summer }
  rebase(s)
  ok(s, { type: 'advance-window-day' })
  assert.deepEqual([n.status, n.end], ['closed', 'insufficient-budget'])
  assert.equal(w.clones[target.id].clubId, seller)
  assert.equal(w.clubs[k].finance.season.feesOutK, feesOut)
  assert.equal(w.market, undefined)
  assert.equal(isListed(w, s.derived, sell.id, dayOf(s)), false, 'the named clone leaves the list')
}

/**
 * MONEY-017: a world with a chase negotiation carrying hidden.sellId validates and round-trips a save, and a sellId that is
 * not a non-negative integer is refused.
 */
export function money017(): void {
  // a season-1 world is already valid after the draft; WM-312's draw is forced for the chase
  const { s, w } = controlled('stb-yes-17', { season: 1 })
  harnessYes(s)
  withChance(1, () => { ok(s, { type: 'advance-window-day' }) })
  const n = chaseNeg(w)
  assert.ok(n && typeof n.hidden.sellId === 'number')
  const json = encodeWorld(w)
  assert.deepEqual(validateWorld(json), [])
  const back = decodeWorld(json)
  assert.ok('world' in back)
  assert.equal(worldHash(back.world), worldHash(w))
  const bad = structuredClone(json) as unknown as { market: { negotiations: { hidden: { sellId?: unknown } }[] } }
  bad.market.negotiations.find((x) => x.hidden.sellId !== undefined)!.hidden.sellId = -1
  assert.ok(validateWorld(bad).some((e) => e.path.includes('sellId')), 'a negative sellId is refused')
  const badType = structuredClone(json) as unknown as { market: { negotiations: { hidden: { sellId?: unknown } }[] } }
  badType.market.negotiations.find((x) => x.hidden.sellId !== undefined)!.hidden.sellId = '1'
  assert.ok(validateWorld(badType).some((e) => e.path.includes('sellId')), 'a string sellId is refused')
}
