// What the selling club asks (WM-93, WM-94, WM-310): its reservation price, the asking price and the bargains.
import { ageOf } from '../ageing.ts'
import { WM15, WM18, WM34, WM91, WM94, WM95, WM99, WM108, WM110, WM310 } from '../constants.ts'
import type { Derived } from '../derived.ts'
import { matchdayOf } from '../fixtures.ts'
import type { ClubId } from '../ids.ts'
import { ownerOf } from '../loans.ts'
import { exp, ln, pow } from '../math.ts'
import { stream } from '../rng.ts'
import { slotValue } from '../strength.ts'
import type { Clone, Lineup, World } from '../types.ts'
import { fundamentalValue } from '../valuation.ts'
import { marketDay, placeAt, unsettled, type MarketDay } from './market.ts'

/** WM-94: the slot value a starter's club loses when its best eligible non-starter takes the starter's slot. */
function lossOf(d: Derived, c: Clone, lineup: Lineup, i: number, squad: readonly Clone[]): number {
  const slot = WM18.formations[lineup.formation][i]
  let best = 0
  for (const x of squad) if (!lineup.starters.includes(x.id)) best = Math.max(best, slotValue(d, x.id, slot))
  return Math.max(0, slotValue(d, c.id, slot) - best)
}

/** WM-94: the age factor of a clone aged `age`. */
export function marketAgeFactor(age: number): number {
  for (const [under, f] of WM94.ages) if (age < under) return f
  return WM94.aged
}

/** WM-94: the window factor of the day: the window's last week, the winter window; 1 on a matchday. */
export function windowFactor(world: World): number {
  const p = world.phase
  if (p.kind !== 'summer-window' && p.kind !== 'winter-window') return 1
  const last = p.kind === 'summer-window' ? WM91.summer : WM91.winter
  return (p.kind === 'winter-window' ? WM94.winter : 1) * (p.day > last - WM94.weekDays ? WM94.deadlineWeek : 1)
}

/** WM-94: the selling club's money: an Accord sale order, a budget below 0, WM-95's heavy wage bill; the first that applies. */
export function moneyOf(world: World, k: ClubId, day: MarketDay): number {
  const f = world.clubs[k].finance
  if (f.saleOrder) return WM94.saleOrder
  if (f.budgetK < 0) return WM94.broke
  return WM34.matchdays * day.bill(k) > WM108.wageShare * f.expectedRevenueK ? WM94.heavy : 1
}

/**
 * WM-94 without the noise, the unsettled factor and the buyer's wealth: place × money × age × window × M. WM-94: for a
 * clone on loan the club is his owner, whose lineup lacks him, so his place is the one he would take in it: a starter where his slot
 * value beats the starter's, with the largest points he adds there, else a bench cover where he beats the bench cover, else neither.
 */
export function estimate(world: World, d: Derived, c: Clone, day: MarketDay): number {
  const k = ownerOf(c)!
  if (c.loan) {
    const lineup = day.lineup(k), there = placeAt(d, day, k, c)
    let place: number
    if (there === 2) {
      let loss = 0
      if (lineup) {
        const slots = WM18.formations[lineup.formation]
        for (let i = 0; i < slots.length; i++) loss = Math.max(loss, slotValue(d, c.id, slots[i]) - slotValue(d, lineup.starters[i], slots[i]))
      }
      place = WM94.starter * (1 + WM94.perLoss * loss)
    } else place = there === 1 ? WM94.cover : WM94.stands
    const ahead = day.squad(k).filter((x) => x.marketValueK > c.marketValueK || (x.marketValueK === c.marketValueK && x.id < c.id)).length
    if (ahead < WM94.topCount) place = Math.max(place, WM94.top)
    return c.marketValueK * place * moneyOf(world, k, day) * marketAgeFactor(ageOf(c, world.season)) * windowFactor(world)
  }
  const lineup = day.lineup(k)
  const i = lineup ? lineup.starters.indexOf(c.id) : -1
  const cover = i < 0 && (day.covers(k)?.has(c.id) ?? false)
  let place: number
  if (day.listed(c)) place = i >= 0 ? WM94.listedStarter : cover ? WM94.listedCover : WM94.listedStands
  else {
    place = i >= 0 ? WM94.starter * (1 + WM94.perLoss * lossOf(d, c, lineup!, i, day.squad(k))) : cover ? WM94.cover : WM94.stands
    if (day.top(k).has(c.id)) place = Math.max(place, WM94.top)
  }
  return c.marketValueK * place * moneyOf(world, k, day) * marketAgeFactor(ageOf(c, world.season)) * windowFactor(world)
}

/** The lowest WM-94 factor product, a bound from below on any estimate, for the cheap tests of WM-109's candidate searches. */
const ASK_LOW = WM94.listedStands * WM94.saleOrder * WM94.aged * WM94.poorest * WM94.winter

/**
 * WM-310 (2): the cut of an AI club's listed clone's asking price: `WM310.cut`, plus `WM310.cutStep` when the club's
 * WM-94 money factor is below 1, when his role holds more eligible clones at the club than WM-15's quota, or when he is in
 * WM-94's last age band (29 or more).
 */
export function askingCut(world: World, d: Derived, c: Clone, day: MarketDay = marketDay(world, d)): number {
  const k = c.clubId!
  let steps = 0
  if (moneyOf(world, k, day) < 1) steps++
  if (day.squad(k).filter((x) => x.role === c.role).length > WM15.quota[c.role]) steps++
  if (ageOf(c, world.season) >= WM94.ages[WM94.ages.length - 1][0]) steps++
  return Number((WM310.cut + steps * WM310.cutStep).toFixed(10))
}

/**
 * WM-310 (2): the window whose margin a clone's asking price carries: the open summer or winter window, else the next one
 * (WM-91; marketWindow's next). Returns its name and season.
 */
export function askingWindow(world: World): { window: 'summer' | 'winter'; season: number } {
  const p = world.phase
  if (p.kind === 'summer-window') return { window: 'summer', season: world.season }
  if (p.kind === 'winter-window') return { window: 'winter', season: world.season }
  if (p.kind === 'draft') return { window: 'summer', season: world.season }
  const md = matchdayOf(p)
  return md !== null && md <= WM91.winterAfterMatchday ? { window: 'winter', season: world.season } : { window: 'summer', season: world.season + 1 }
}

/**
 * WM-310 (2): the margin of an AI club's listed clone's announced price over its estimate:
 * `clamp(WM310.marginMid × exp(WM310.marginSpread × z), WM310.marginMin, WM310.marginMax)`, z a standard normal from
 * stream(seed, 'asking-margin', season, window, clone): the same for every buyer and within a window.
 */
export function askingMargin(world: World, c: Clone): number {
  const at = askingWindow(world)
  const z = stream(world.seed, 'asking-margin', at.season, at.window, c.id).normal()
  return Math.min(WM310.marginMax, Math.max(WM310.marginMin, WM310.marginMid * exp(WM310.marginSpread * z)))
}

/**
 * WM-310 (1), (2): a listed clone's asking price before the margin, before rounding: null for a free agent or an unlisted
 * clone, and for a user clone listed with no price (a world built by hand; the engine gives every listed clone a price, WM-95);
 * the user's asking price as he set it; an AI club's listed clone's estimate × (1 − cut)^unsold windows, at least WM310.floor ×
 * his market value (or the estimate when it is lower) and WM-99's fee minimum. The buyers' reading, the first bid and the price
 * ratio read this estimate, not the announced price.
 */
export function askingBase(world: World, d: Derived, c: Clone, day: MarketDay = marketDay(world, d)): number | null {
  if (c.clubId === null || !day.listed(c)) return null
  if (c.listed === true) return c.askingK ?? null
  return day.ask(c)   // the day's estimate × (1 − cut)^t with its floors, cached
}

/** WM-95: the least fee an AI club bids for a clone marked Not for sale, from his market value on the day, rounded up. */
export const notForSaleFloorK = (marketValueK: number): number =>
  Math.ceil(Math.max(WM95.floorTimes * marketValueK, marketValueK + WM95.floorPlusK))

/** WM-95, WM-310 (1): the asking price of a clone the user lists with none: his market value clamped to WM-99's fee range. */
export function defaultAskingK(marketValueK: number): number {
  return Math.min(WM99.fee.max, Math.max(WM99.fee.min, marketValueK))
}

/**
 * WM-310 (1), (2): a listed clone's announced asking price: the user's as set; an AI club's estimate raised by its
 * margin (askingMargin), rounded to the k and clamped to WM-99's fee range.
 */
export function askingPrice(world: World, d: Derived, c: Clone, day: MarketDay = marketDay(world, d)): number | null {
  const base = askingBase(world, d, c, day)
  if (base === null) return null
  if (c.listed === true) return base
  return Math.min(WM99.fee.max, Math.max(WM99.fee.min, Math.round(base * askingMargin(world, c))))
}

/** WM-310 (6): the daily chance that a clone of price ratio `x` and `t` unsold windows is a bargain. */
export function bargainChance(x: number, t: number): number {
  return WM310.bargainMax * (t + 1) / (t + 2) / (1 + exp(ln(x / WM310.bargainMid) / WM310.bargainSlope))
}

/** WM-310 (6): a listed clone's asking price against his market value at his age (WM-94's age factor capped at 1); null without a price. */
export function bargainRatio(world: World, d: Derived, c: Clone, day: MarketDay = marketDay(world, d)): number | null {
  const base = askingBase(world, d, c, day)
  if (base === null) return null
  return base / (c.marketValueK * Math.min(1, marketAgeFactor(ageOf(c, world.season))))
}

/**
 * WM-310: the lowest estimate clone `x` can have, a bound from below for the cheap tests of WM-109's candidate searches: his
 * asking price when the user set one, the AI price's largest cut over his unsold windows otherwise.
 */
export const askLow = (x: Clone): number =>
  x.listed === true && x.askingK !== undefined
    ? x.askingK
    : ASK_LOW * x.marketValueK * pow(1 - (WM310.cut + 3 * WM310.cutStep), x.listedWindows ?? 0)

/**
 * WM-94: the buyer's estimate of club clone `c`'s reservation price, without the noise and the unsettled factor (and for
 * buyer `buyer`'s wealth when given). WM-310 (4): a clone the user listed with an asking price reads it for every buyer;
 * an AI club's listed clone is read at its estimate (askingBase), without its announced price's margin.
 */
export const askEstimate = (world: World, d: Derived, c: Clone, day: MarketDay = marketDay(world, d), buyer?: ClubId): number =>
  c.listed === true && c.askingK !== undefined
    ? day.ask(c)
    : day.ask(c) * (buyer === undefined ? 1 : day.buyer(buyer))

/**
 * WM-94: the selling club's reservation price for its clone `c` asked of club `buyer`, `n` the negotiation's normal draw: the
 * estimate × the buyer's wealth × 0.85 for an unsettled clone × exp(0.3 × n).
 */
export function reservationPrice(world: World, c: Clone, day: MarketDay, n: number, buyer: ClubId): number {
  return day.ask(c) * day.buyer(buyer) * (unsettled(world, c) ? WM94.unsettled : 1) * exp(WM94.noise * n)
}

/** WM-110: the AI buyer's bid limit before its own view of the value: V* × (1 + 0.02 × gain) × WM-94's age, buyer and window factors. */
export function limitBase(world: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, gain: number): number {
  return fundamentalValue(world, d, c.id) * (1 + WM110.gainPremium * Math.max(0, gain)) * marketAgeFactor(ageOf(c, world.season)) * day.buyer(k) * windowFactor(world)
}
