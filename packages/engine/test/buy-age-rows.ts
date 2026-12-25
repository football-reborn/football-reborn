// Rows of WM-109: in needs (3) and (4) a buyer stronger than a clone's club reads his gain with an age term
// `points(age) × clamp((λ buyer − λ owner) / per, 0, 1)`, with the points at 0 giving today's choice. Run by buy-age.test.ts
// and by specs/adapters/market-buy-age.ts.
import assert from 'node:assert/strict'

import {
  WM18, WM109, ageOf, aiOpen, applyCommand, benchCover, benchGain, benchNeedHolds, buildDerived, buildPackIndex, buyAge, createCareer,
  marketDay, managersOf, newScan, slotValue,
  type Clone, type CloneId, type ClubId, type Command, type Derived, type MarketDay, type MarketNeed, type Session, type Slot, type World,
} from '../src/index.ts'
import { slotValues } from '../src/strength.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const USER = pack.league.clubIds[0]
const RICH = 5_000_000
const club = (n: number): ClubId => n as ClubId
const clone = (n: number): CloneId => n as CloneId

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
/** The synthetic career after Auto-complete draft, every club rich. */
function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: USER, ...testUser(pack) })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  for (const k of Object.keys(s.world.clubs).map(Number) as ClubId[]) {
    Object.assign(s.world.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH })
  }
  return s
}
/** The market day of `w`, with no clone listed or marked, so a row tests the age term alone. */
function plainDay(w: World, d: Derived): MarketDay {
  const base = marketDay(w, d, false, managersOf(w, pack))
  return { ...base, listed: () => false, marked: () => false }
}
type BuyAge = { at: number[]; points: number[]; per: number }
/** Runs `f` with WM-109's `buyAge` set as given, then puts it back. */
function withBuyAge<T>(buy: Partial<BuyAge>, f: () => T): T {
  const rule = (WM109 as unknown as { buyAge: BuyAge }).buyAge
  const kept: BuyAge = { at: rule.at, points: rule.points, per: rule.per }
  if (buy.at !== undefined) rule.at = [...buy.at]
  if (buy.points !== undefined) rule.points = [...buy.points]
  if (buy.per !== undefined) rule.per = buy.per
  try { return f() } finally { rule.at = kept.at; rule.points = kept.points; rule.per = kept.per }
}
/** Runs `f` with WM-109's `upgradesFrom` set, then puts it back. */
function withUpgradesFrom<T>(from: number, f: () => T): T {
  const rule = WM109 as unknown as { upgradesFrom: number }
  const kept = rule.upgradesFrom
  rule.upgradesFrom = from
  try { return f() } finally { rule.upgradesFrom = kept }
}
/** The age points of `WM109.buyAge`, linear between `at` and flat outside. */
function pointAt(age: number, at: readonly number[], points: readonly number[]): number {
  if (age <= at[0]) return points[0]
  if (age >= at[at.length - 1]) return points[points.length - 1]
  for (let i = 1; i < at.length; i++) {
    if (age <= at[i]) return points[i - 1] + ((age - at[i - 1]) / (at[i] - at[i - 1])) * (points[i] - points[i - 1])
  }
  return points[points.length - 1]
}
/** Club `k`'s weakest starter (lowest slot value, ties to the lower id). */
function weakestStarter(d: Derived, day: MarketDay, k: ClubId): { id: CloneId; slot: Slot; v: number } {
  const lineup = day.lineup(k)
  assert.ok(lineup, `club ${k} fields a lineup`)
  const slots = WM18.formations[lineup.formation]
  return lineup.starters.map((id, i) => ({ id, slot: slots[i], v: slotValue(d, id, slots[i]) }))
    .sort((a, b) => a.v - b.v || a.id - b.id)[0]
}
/** Club `k`'s first need-(3) opening, every other need and clone refused or skipped. */
function upgradePick(w: World, d: Derived, k: ClubId, day: MarketDay, ids: readonly CloneId[]): { id: CloneId; gain: number; need: MarketNeed } | null {
  let out: { id: CloneId; gain: number; need: MarketNeed } | null = null
  withUpgradesFrom(1, () => {
    aiOpen(w, d, k, day, newScan(w), (x, need, gain) => {
      if (need.kind !== 'upgrade') return false
      out = { id: x.id, gain, need }
      return true
    }, undefined, { skip: (x) => !ids.includes(x.id) })
  })
  return out
}
/** Club `k`'s first need-(4) opening, every other need and clone refused or skipped. */
function benchPick(w: World, d: Derived, k: ClubId, day: MarketDay, ids: readonly CloneId[]): { id: CloneId; gain: number; need: MarketNeed } | null {
  let out: { id: CloneId; gain: number; need: MarketNeed } | null = null
  aiOpen(w, d, k, day, newScan(w), (x, need, gain) => {
    if (need.kind !== 'bench') return false
    out = { id: x.id, gain, need }
    return true
  }, undefined, { skip: (x) => !ids.includes(x.id) })
  return out
}

/**
 * MKT-047 (WM-109): WM109.buyAge has the documented points and per; buyAge reads 0 for a free agent, a buyer no stronger
 * than his club, or either club without a lineup; otherwise it is the age's point × clamp((λ buyer − λ owner) / per, 0, 1),
 * linear between the ages and flat outside, read from the constant at each call.
 */
export function mkt047(): void {
  assert.deepEqual(WM109.buyAge, { at: [21, 30, 35], points: [0, 0, -45], per: 0.05 })
  const s = career('mkt-047'), w = s.world
  const d = buildDerived(w), base = marketDay(w, d, false, managersOf(w, pack))
  const rated = (Object.keys(w.clubs).map(Number) as ClubId[])
    .map((k) => ({ k, level: base.level(k) }))
    .filter((x): x is { k: ClubId; level: number } => x.level !== null)
    .sort((a, b) => b.level - a.level || a.k - b.k)
  assert.ok(rated.length >= 2, 'two clubs with lineups')
  const strong = rated[0], weak = rated[rated.length - 1]
  assert.ok(strong.level > weak.level, `the strongest club has a higher λ: ${strong.level} against ${weak.level}`)
  const x0 = Object.values(w.clones).find((c) => c.clubId === weak.k && ageOf(c, w.season) >= 16)
  assert.ok(x0, 'the weakest club has an eligible clone')
  const at = (age: number, clubId: ClubId | null): Clone => ({ ...x0, clubId, loan: undefined, birthSeason: w.season - age })
  const delta = strong.level - weak.level

  withBuyAge({ points: [10, 0, -20], per: 0.1 }, () => {
    assert.equal(buyAge(w, base, strong.k, at(21, null)), 0, 'a free agent reads 0')
    assert.equal(buyAge(w, base, weak.k, at(21, weak.k)), 0, 'the owner itself is no stronger')
    assert.equal(buyAge(w, base, weak.k, at(21, strong.k)), 0, 'a buyer no stronger than his club reads 0')
    const noBuyer: MarketDay = { ...base, level: (k) => (k === strong.k ? null : base.level(k)) }
    const noOwner: MarketDay = { ...base, level: (k) => (k === weak.k ? null : base.level(k)) }
    assert.equal(buyAge(w, noBuyer, strong.k, at(21, weak.k)), 0, 'a buyer without a lineup reads 0')
    assert.equal(buyAge(w, noOwner, strong.k, at(21, weak.k)), 0, 'an owner without a lineup reads 0')
    for (const [age, per] of [[18, 0.1], [21, 0.1], [23, 0.1], [26, 0.1], [30, 0.1], [35, 0.1], [40, 0.1], [21, 2 * delta], [35, 2 * delta]] as const) {
      const expected = pointAt(age, [21, 30, 35], [10, 0, -20]) * Math.min(1, Math.max(0, delta / per))
      const got = withBuyAge({ per }, () => buyAge(w, base, strong.k, at(age, weak.k)))
      assert.ok(Math.abs(got - expected) < 1e-9, `buyAge at age ${age}, per ${per}: ${got} against ${expected}`)
    }
    assert.equal(buyAge(w, base, strong.k, at(30, weak.k)), 0, 'age 30 has point 0 and reads 0')
  })
  assert.equal(buyAge(w, base, strong.k, at(21, weak.k)), 0, 'with the points at 0 buyAge reads 0')
  withBuyAge({ points: [5, 0, 0] }, () => {
    assert.ok(buyAge(w, base, strong.k, at(21, weak.k)) > 0, 'a point above 0 reads > 0')
  })
  assert.equal(buyAge(w, base, strong.k, at(21, weak.k)), 0, 'the restored points read 0')
}

/**
 * MKT-048 (WM-109): in need (3) a stronger club with a negative point at 35 passes over a veteran of slightly higher raw
 * gain for a younger clone; with all points 0 it takes the veteran as before; a club no stronger than his club still takes the
 * veteran with the negative point active. The gain passed to open stays the raw gain on the pitch.
 */
export function mkt048(): void {
  {
    const s = career('mkt-048'), w = s.world
    const buyer = club(117), owner = club(105), V = clone(418), Y = clone(402)
    w.clones[V].birthSeason = w.season - 35
    w.clones[Y].birthSeason = w.season - 22
    w.clones[V].marketValueK = 100
    w.clones[Y].marketValueK = 100
    w.clubs[buyer].popularity = 255
    w.clubs[owner].popularity = 0
    const d = buildDerived(w), day = plainDay(w, d)
    assert.ok((day.level(buyer) ?? -Infinity) > (day.level(owner) ?? Infinity), 'the buyer is stronger than the clone\'s club')
    const st = weakestStarter(d, day, buyer)
    const gV = slotValue(d, V, st.slot) - st.v, gY = slotValue(d, Y, st.slot) - st.v
    assert.ok(gV >= WM109.gainMin && gY >= WM109.gainMin && gV > gY && gV - gY < 20, `raw gains: veteran ${gV}, youngster ${gY}`)
    const raw = withBuyAge({ points: [0, 0, 0] }, () => upgradePick(w, d, buyer, day, [V, Y]))
    assert.equal(raw?.id, V, 'with the points at 0 the larger raw gain wins')
    assert.ok(raw && Math.abs(raw.gain - gV) < 1e-9, 'open reads the raw gain')
    withBuyAge({ points: [0, 0, -20], per: 0.1 }, () => {
      const v = buyAge(w, day, buyer, w.clones[V]), y = buyAge(w, day, buyer, w.clones[Y])
      assert.ok(Math.abs(v + 20) < 1e-9, `the veteran's age term: ${v}`)
      assert.equal(y, 0, 'the youngster at 22 reads 0')
      const pick = upgradePick(w, d, buyer, day, [V, Y])
      assert.equal(pick?.id, Y, 'with a negative point at 35 the stronger club passes over the veteran for the younger clone')
      assert.ok(pick && Math.abs(pick.gain - gY) < 1e-9, 'open keeps the raw gain on the pitch')
    })
  }
  {
    const s = career('mkt-048'), w = s.world
    const buyer = club(112), owner = club(109), V = clone(157), Y = clone(350)
    w.clones[V].birthSeason = w.season - 35
    w.clones[Y].birthSeason = w.season - 22
    w.clones[V].marketValueK = 100
    w.clones[Y].marketValueK = 100
    w.clubs[buyer].popularity = 255
    w.clubs[owner].popularity = 0
    const d = buildDerived(w), day = plainDay(w, d)
    assert.ok((day.level(buyer) ?? Infinity) < (day.level(owner) ?? -Infinity), 'the buyer is no stronger than the clone\'s club')
    const st = weakestStarter(d, day, buyer)
    const gV = slotValue(d, V, st.slot) - st.v, gY = slotValue(d, Y, st.slot) - st.v
    assert.ok(gV >= WM109.gainMin && gY >= WM109.gainMin && gV > gY && gV - gY < 20, `raw gains: veteran ${gV}, youngster ${gY}`)
    withBuyAge({ points: [0, 0, -20], per: 0.1 }, () => {
      assert.equal(buyAge(w, day, buyer, w.clones[V]), 0, 'a buyer no stronger reads no age term')
      const pick = upgradePick(w, d, buyer, day, [V, Y])
      assert.equal(pick?.id, V, 'a club no stronger than the veteran\'s still takes him')
      assert.ok(pick && Math.abs(pick.gain - gV) < 1e-9, 'open reads the raw gain')
    })
  }
}

/**
 * MKT-049 (WM-109): a positive point at 21 lifts a club clone just under gainMin over it in need (3), and a user's surplus
 * clone just under gainMin in need (4), where benchNeedHolds agrees and the marked filter lets him through; a listed user clone's
 * negative term takes his gain under listedGainOver in need (4), and benchNeedHolds agrees; with all points 0 none of these moves.
 */
export function mkt049(): void {
  {
    const s = career('mkt-049'), w = s.world
    const buyer = club(118), owner = club(104), x = clone(196)
    w.clones[x].birthSeason = w.season - 21
    w.clones[x].marketValueK = 100
    w.clubs[buyer].popularity = 255
    w.clubs[owner].popularity = 0
    const d = buildDerived(w), day = plainDay(w, d)
    const st = weakestStarter(d, day, buyer)
    const g = slotValue(d, x, st.slot) - st.v
    assert.ok(g > 0 && g < WM109.gainMin, `the raw gain is just under gainMin: ${g}`)
    assert.equal(upgradePick(w, d, buyer, day, [x]), null, 'with the points at 0 the under-gain clone opens nothing')
    withBuyAge({ points: [5, 0, 0], per: 0.1 }, () => {
      const pick = upgradePick(w, d, buyer, day, [x])
      assert.equal(pick?.id, x, 'with a positive point at 21 the club opens for the under-gain youngster')
      assert.ok(pick && Math.abs(pick.gain - g) < 1e-9, 'open reads the raw gain')
    })
  }
  {
    const s = career('mkt-049'), w = s.world
    const buyer = club(109), owner = club(USER), x = clone(33)
    w.clones[x].birthSeason = w.season - 21
    w.clones[x].marketValueK = 100
    w.clubs[buyer].popularity = 255
    w.clubs[owner].popularity = 0
    const d = buildDerived(w), day = plainDay(w, d)
    const cover = benchCover(d, day, buyer)!
    const g = benchGain(slotValues(d, x), false, cover).gain
    assert.ok(g > 0 && g < WM109.gainMin, `the raw bench gain is just under gainMin: ${g}`)
    assert.equal(benchPick(w, d, buyer, day, [x]), null, 'with the points at 0 the under-gain clone opens no bench bid')
    assert.equal(benchNeedHolds(w, d, day, buyer, w.clones[x], []), false, 'with the points at 0 the bench need does not hold')
    withBuyAge({ points: [5, 0, 0], per: 0.1 }, () => {
      const pick = benchPick(w, d, buyer, day, [x])
      assert.equal(pick?.id, x, 'with a positive point at 21 the club opens a bench bid for the under-gain youngster')
      assert.equal(benchNeedHolds(w, d, day, buyer, w.clones[x], []), true, 'the bench need holds with the positive term')
    })
  }
  {
    const s = career('mkt-049'), w = s.world
    const buyer = club(108), owner = club(USER), x = clone(260)
    w.clones[x].birthSeason = w.season - 30
    w.clones[x].marketValueK = 100
    w.clones[x].listed = true
    w.clones[x].contract!.wageK = 1
    w.clubs[buyer].popularity = 255
    w.clubs[owner].popularity = 0
    const d = buildDerived(w), base = marketDay(w, d, false, managersOf(w, pack))
    const day: MarketDay = { ...base, listed: (c) => c.id === x || base.listed(c), marked: () => false }
    const cover = benchCover(d, day, buyer)!
    const g = benchGain(slotValues(d, x), true, cover).gain
    assert.ok(g > WM109.listedGainOver, `the raw listed gain is above listedGainOver: ${g}`)
    assert.equal(benchPick(w, d, buyer, day, [x])?.id, x, 'with the points at 0 the listed clone draws a bench bid')
    assert.equal(benchNeedHolds(w, d, day, buyer, w.clones[x], []), true, 'with the points at 0 the bench need holds')
    withBuyAge({ points: [0, -30, 0], per: 0.1 }, () => {
      const term = buyAge(w, day, buyer, w.clones[x])
      assert.ok(term < -g, `the negative age term takes the listed gain under listedGainOver: ${term}`)
      assert.equal(benchPick(w, d, buyer, day, [x]), null, 'with the negative term the listed clone is no bench candidate')
      assert.equal(benchNeedHolds(w, d, day, buyer, w.clones[x], []), false, 'the bench need no longer holds')
    })
  }
}
