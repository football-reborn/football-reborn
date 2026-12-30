// Rows of WM-310: a clone on a transfer list may carry an asking price, an AI club's listed clone's price falls
// with each unsold window, a low price draws bids, and a bargain bid is withdrawn only for its fee. Run by
// asking-price.test.ts and by specs/adapters/asking-price.ts.
import assert from 'node:assert/strict'

import {
  WM15, WM34, WM39, WM91, WM93, WM94, WM99, WM106, WM108, WM109, WM310,
  ageOf, aiOpen, managersOf, aiOpenFor, applyCommand, askingBidFactor, askingCut, askingPrice, askEstimate, askingBase, bargainChance, bargainRatio, buildPackIndex,
  committedK, completeDeal, createCareer, dayBargains, demand, feeAnswer, fundamentalValue, isListed, listingRefusal, marketAgeFactor, marketDay, newScan, negotiationDraws,
  openNegotiation, pendingDecisions, reservationPrice, runQuery, setClub, unsettled, windowDay, worldHash, yesChance,
  type Clone, type CloneCardView, type CloneId, type CloneRowView, type ClubId, type Command, type MarketDay, type MarketNeed, type MarketView,
  type Negotiation, type OpenOptions, type Session, type SquadView, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000
const USER = pack.league.clubIds[0]

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
function refused(s: Session, cmd: unknown, code: string): void {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before, `${JSON.stringify(cmd)} changed the session`)
}
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const rich = (w: World) => { for (const k of aiClubs(w)) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH }) }
/** Answers every decision: walks away from a reply, accepts a job offer, the auto lineup, the emergency signing. */
function settle(s: Session): void {
  for (;;) {
    const d = pendingDecisions(s)[0]
    if (!d) return
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else if (d.kind === 'job-offer') ok(s, { type: 'accept-offer', offerId: d.offerId })
    else assert.fail(`unexpected decision ${d.kind}`)
  }
}
/** The career on `seed` after Auto-complete draft at summer-window day 1. */
function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: USER, ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  settle(s)
  return s
}
const listable = (w: World, user: ClubId): Clone[] =>
  Object.values(w.clones).filter((c) => c.clubId === user && listingRefusal(w, user, c) === null).sort((a, b) => a.id - b.id)
function stepDay(s: Session): void {
  const p = s.world.phase
  if (p.kind === 'summer-window' || p.kind === 'winter-window') ok(s, { type: 'advance-window-day' })
  else if (p.kind === 'matchday') ok(s, { type: 'play-matchday' })
  else if (p.kind === 'cup-day') ok(s, { type: 'play-cup-day' })
  else if (p.kind === 'season-end') ok(s, { type: 'continue' })
  else assert.fail(`unexpected phase ${p.kind}`)
}
const atWindow = (s: Session, kind: 'summer-window' | 'winter-window', day: number): boolean => {
  const p = s.world.phase
  return p.kind === kind && p.day === day
}
type Pick = { x: Clone; need: MarketNeed; gain: number }
/** Club `k`'s first opening for the need `accept` names, with `opts` given to aiOpen. */
function firstTry(s: Session, k: ClubId, day: MarketDay, accept: (n: MarketNeed) => boolean, opts: OpenOptions = {}): Pick | null {
  let out: Pick | null = null
  aiOpen(s.world, s.derived, k, day, newScan(s.world), (x, need, gain) => {
    if (!accept(need)) return false
    out = { x, need, gain }
    return true
  }, undefined, opts)
  return out
}
const median = (xs: number[]): number => {
  const a = [...xs].sort((x, y) => x - y), m = a.length >> 1
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2
}
const close = (got: number, expected: number, label: string): void => {
  assert.ok(Math.abs(got - expected) <= 1e-9 * Math.max(1, Math.abs(expected)), `${label}: ${got} vs ${expected}`)
}
const feeClamp = (k: number): number => Math.min(WM99.fee.max, Math.max(WM99.fee.min, k))
/** WM-310 (2): the bounds an AI listed clone's askingPrice may take over its estimate `base`, rounding and the fee range included. */
const marginRange = (base: number): [number, number] => [
  Math.min(WM99.fee.max, Math.max(WM99.fee.min, Math.floor(base * WM310.marginMin))),
  Math.min(WM99.fee.max, Math.max(WM99.fee.min, Math.ceil(base * WM310.marginMax))),
]

/**
 * MKT-050 (WM-95, WM-310 (1)): a clone the user lists always has an asking price: the first listing with no askingK sent gives
 * his marketValueK clamped to WM99.fee.min..max, then the user lists u at 500, changes it to 300, keeps 300 with no askingK sent,
 * and unlists him; askingK null and each other invalid askingK are rejected invalid-command with the session unchanged and u
 * still listed at 300.
 */
export function mkt050(): void {
  const seed = 'mkt-050'
  const s = career(seed), w = s.world, user = w.userClubId!
  const u = listable(w, user)[0]
  assert.ok(u, `${seed}: a listable clone`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true })
  assert.deepEqual([u.listed, u.askingK], [true, feeClamp(u.marketValueK)], `${seed}: first listing with no askingK gives marketValueK`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: 500 })
  assert.deepEqual([u.listed, u.askingK], [true, 500], `${seed}: listed at 500`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: 300 })
  assert.deepEqual([u.listed, u.askingK], [true, 300], `${seed}: changed to 300`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true })
  assert.deepEqual([u.listed, u.askingK], [true, 300], `${seed}: no askingK sent keeps 300`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: 400 })
  assert.deepEqual([u.listed, u.askingK], [true, 400], `${seed}: changed to 400`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: false })
  assert.equal(u.listed, undefined, `${seed}: unlisted`)
  assert.equal(u.askingK, undefined, `${seed}: no price after unlisting`)
  assert.equal(u.listedWindows, undefined, `${seed}: no unsold windows after unlisting`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: 300 })
  assert.deepEqual([u.listed, u.askingK], [true, 300], `${seed}: listed again at 300`)
  for (const askingK of [0, -5, 1.5, '300', NaN, WM99.fee.max + 1, null]) {
    refused(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK }, 'invalid-command')
  }
  refused(s, { type: 'set-listed', cloneId: u.id, listed: false, askingK: 300 }, 'invalid-command')
  assert.deepEqual([u.listed, u.askingK], [true, 300], `${seed}: each invalid command leaves u listed at 300`)
}

/**
 * MKT-051 (WM-310 (1), (3)): a move to another club clears a clone's listing, asking price and unsold windows, and so does
 * the user's unlisting.
 */
export function mkt051(): void {
  const seed = 'mkt-051'
  const s = career(seed), w = s.world, user = w.userClubId!, ks = aiClubs(w)
  const [u, v] = listable(w, user)
  assert.ok(u && v, `${seed}: two listable clones`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: 400 })
  u.listedWindows = 2
  setClub(w, u, ks[0])
  assert.equal(u.clubId, ks[0], `${seed}: u moved to an AI club`)
  assert.equal(u.listed, undefined, `${seed}: u has no listing after the move`)
  assert.equal(u.askingK, undefined, `${seed}: u has no asking price after the move`)
  assert.equal(u.listedWindows, undefined, `${seed}: u has no unsold windows after the move`)
  ok(s, { type: 'set-listed', cloneId: v.id, listed: true, askingK: 400 })
  v.listedWindows = 2
  ok(s, { type: 'set-listed', cloneId: v.id, listed: false })
  assert.equal(v.listed, undefined, `${seed}: v has no listing after unlisting`)
  assert.equal(v.askingK, undefined, `${seed}: v has no asking price after unlisting`)
  assert.equal(v.listedWindows, undefined, `${seed}: v has no unsold windows after unlisting`)
}

/**
 * MKT-052 (WM-310 (3)): leaving a window's deadline day counts one unsold window for every eligible club clone on its club's
 * transfer list and clears every other count; leaving the winter deadline day counts a second for u, and unlisting clears it.
 */
export function mkt052(): void {
  mkt052At('mkt-052')
}

export function mkt052At(seed: string): void {
  const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!
  rich(w)
  const u = listable(w, user)[0]
  assert.ok(u, `${seed}: a listable clone`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: WM99.fee.max })
  while (!atWindow(s, 'summer-window', WM91.summer)) { settle(s); stepDay(s) }
  settle(s)
  const deadlineDay = marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers)   // the market's own day, with the managers
  const L = Object.values(w.clones).filter((c) => c.clubId !== null && isListed(w, d, c.id, deadlineDay)).map((c) => c.id).sort((a, b) => a - b)
  assert.ok(L.includes(u.id), `${seed}: u is on the list at the summer deadline day`)
  ok(s, { type: 'advance-window-day' })
  const counted = Object.values(w.clones).filter((c) => c.listedWindows === 1).map((c) => c.id).sort((a, b) => a - b)
  assert.deepEqual(counted, L, `${seed}: one step past the summer deadline day the clones with listedWindows 1 are exactly L`)
  assert.ok(Object.values(w.clones).every((c) => (c.listedWindows ?? 0) <= 1), `${seed}: no clone has more than one unsold window`)
  while (!atWindow(s, 'winter-window', WM91.winter)) { settle(s); stepDay(s) }
  settle(s)
  assert.equal(w.userClubId, user, `${seed}: the user still holds his club in the winter window`)
  ok(s, { type: 'advance-window-day' })
  assert.equal(u.listedWindows, 2, `${seed}: u has two unsold windows past the winter deadline day`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: false })
  assert.equal(u.listed, undefined, `${seed}: u unlisted`)
  assert.equal(u.askingK, undefined, `${seed}: no asking price after unlisting`)
  assert.equal(u.listedWindows, undefined, `${seed}: no unsold windows after unlisting`)
}

/**
 * MKT-053 (WM-310 (2)): askingCut adds 0.05 for a club's money factor below 1, for his role above WM-15's quota and for age 29
 * or more; askingBase falls by (1 - cut)^listedWindows and is null for an unlisted clone, and askingPrice is that estimate raised
 * by the margin within the fee range; a user clone listed with no askingK sent has askingPrice his marketValueK clamped to
 * WM99.fee.min..max.
 */
export function mkt053(): void {
  const seed = 'mkt-053'
  const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!
  rich(w)
  const day0 = marketDay(w, d)
  const moneyOne = (k: ClubId) => {
    const f = w.clubs[k].finance
    return !f.saleOrder && f.budgetK >= 0 && WM34.matchdays * day0.bill(k) <= WM108.wageShare * f.expectedRevenueK
  }
  const a = Object.values(w.clones).filter((c) => c.clubId !== null && c.clubId !== user && isListed(w, d, c.id, day0)
    && ageOf(c, w.season) < 29 && !(day0.lineup(c.clubId)?.starters.includes(c.id) ?? false)
    && day0.squad(c.clubId).filter((x) => x.role === c.role).length <= WM15.quota[c.role] && moneyOne(c.clubId))
    .sort((x, y) => x.id - y.id)[0]
  assert.ok(a, `${seed}: a listed AI clone under 29, a non-starter, within his role quota, at a club with money factor 1`)
  const club = a.clubId!
  assert.equal(askingCut(w, d, a, marketDay(w, d)), 0.10, `${seed}: base cut`)
  w.clubs[club].finance.budgetK = -1
  assert.equal(askingCut(w, d, a, marketDay(w, d)), 0.15, `${seed}: budget below 0 adds 0.05`)
  a.birthSeason = w.season - 29
  assert.equal(ageOf(a, w.season), 29, `${seed}: a is 29`)
  assert.equal(askingCut(w, d, a, marketDay(w, d)), 0.20, `${seed}: age 29 adds 0.05`)
  const free = Object.values(w.clones).filter((c) => c.clubId === null && c.role === a.role && ageOf(c, w.season) >= WM39.eligibleAge)
    .sort((x, y) => x.id - y.id)[0]
  assert.ok(free, `${seed}: a free agent of a's role`)
  setClub(w, free, club)
  const dayFinal = marketDay(w, d)
  assert.ok(dayFinal.squad(club).filter((x) => x.role === a.role).length > WM15.quota[a.role], `${seed}: a's role is above its quota`)
  assert.equal(askingCut(w, d, a, dayFinal), 0.25, `${seed}: surplus role adds 0.05`)
  const cut = askingCut(w, d, a, dayFinal)
  const base = askingBase(w, d, a, dayFinal)
  assert.ok(base !== null, `${seed}: a has an askingBase`)
  const price = askingPrice(w, d, a, dayFinal)
  assert.ok(price !== null, `${seed}: a has an askingPrice`)
  const [lo, hi] = marginRange(base)
  assert.ok(price >= lo && price <= hi, `${seed}: askingPrice ${price} is askingBase ${base} raised by the margin within the fee range`)
  a.listedWindows = 1
  const dayOne = marketDay(w, d)
  const one = askingBase(w, d, a, dayOne)
  assert.ok(one !== null, `${seed}: a still has an askingBase after one unsold window`)
  close(one, base * (1 - cut), `${seed}: askingBase at listedWindows 1`)
  assert.ok(one > WM310.floor * a.marketValueK, `${seed}: after one window a's estimate ${one} is above WM310.floor × M`)
  const priceOne = askingPrice(w, d, a, dayOne)
  assert.ok(priceOne !== null, `${seed}: a still has an askingPrice after one unsold window`)
  const [lo1, hi1] = marginRange(one)
  assert.ok(priceOne >= lo1 && priceOne <= hi1, `${seed}: askingPrice at listedWindows 1 is askingBase raised by the margin`)
  // WM-310 (2): the second cut would take it under WM310.floor × M, where it stops
  a.listedWindows = 2
  const dayTwo = marketDay(w, d)
  const two = askingBase(w, d, a, dayTwo)
  assert.ok(two !== null, `${seed}: a still has an askingBase after two unsold windows`)
  assert.ok(base * (1 - cut) * (1 - cut) < WM310.floor * a.marketValueK, `${seed}: two cuts take a's estimate under WM310.floor × M`)
  close(two, WM310.floor * a.marketValueK, `${seed}: askingBase at listedWindows 2 is WM310.floor × M`)
  const priced = askingPrice(w, d, a, dayTwo)
  assert.ok(priced !== null, `${seed}: a still has an askingPrice after two unsold windows`)
  const [lo2, hi2] = marginRange(two)
  assert.ok(priced >= lo2 && priced <= hi2, `${seed}: askingPrice at listedWindows 2 is askingBase raised by the margin within the fee range`)
  const unlisted = Object.values(w.clones).filter((c) => c.clubId !== null && !isListed(w, d, c.id, dayTwo)).sort((x, y) => x.id - y.id)[0]
  assert.ok(unlisted, `${seed}: an unlisted clone`)
  assert.equal(askingPrice(w, d, unlisted, dayTwo), null, `${seed}: an unlisted clone has no asking price`)
  const u = listable(w, user)[0]
  assert.ok(u, `${seed}: a user clone`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true })
  assert.equal(askingPrice(w, d, u, marketDay(w, d)), feeClamp(u.marketValueK), `${seed}: a user clone listed with no askingK sent has askingPrice his marketValueK`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: 650 })
  assert.equal(askingPrice(w, d, u, marketDay(w, d)), 650, `${seed}: a user clone listed at 650 has 650`)
}

/**
 * MKT-054 (WM-94, WM-310 (4)): a buyer reads a user clone's asking price at it for every buyer; a user clone listed with no
 * askingK sent has askingPrice his marketValueK clamped; a user clone's reservation price keeps the buyer, unsettled and noise
 * factors, and an AI club's listed clone's reservation price falls by (1 - cut)^listedWindows.
 */
export function mkt054(): void {
  const seed = 'mkt-054'
  const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!
  rich(w)
  const ks = aiClubs(w), [b1, b2] = ks
  assert.ok(b1 !== undefined && b2 !== undefined, `${seed}: two AI buyers`)
  const u = listable(w, user)[0]
  assert.ok(u, `${seed}: a user clone`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true })
  const dayNo = marketDay(w, d)
  for (const b of [b1, b2]) assert.equal(askEstimate(w, d, u, dayNo, b), feeClamp(u.marketValueK), `${seed}: askEstimate of u listed with no askingK sent, buyer ${b}`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: 777 })
  const day777 = marketDay(w, d)
  for (const b of [b1, b2]) assert.equal(askEstimate(w, d, u, day777, b), 777, `${seed}: askEstimate of u at 777 for buyer ${b}`)
  const unsettledFactor = unsettled(w, u) ? WM94.unsettled : 1
  for (const b of [b1, b2]) for (const n of [-1, 0, 1]) {
    close(reservationPrice(w, u, day777, n, b), 777 * day777.buyer(b) * unsettledFactor * Math.exp(WM94.noise * n), `${seed}: reservationPrice u buyer ${b} draw ${n}`)
  }
  refused(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: null }, 'invalid-command')
  const dayNull = marketDay(w, d)
  for (const b of [b1, b2]) assert.equal(askEstimate(w, d, u, dayNull, b), 777, `${seed}: askEstimate after askingK null rejected, buyer ${b}`)
  const dayA = marketDay(w, d)
  const a = Object.values(w.clones).filter((c) => c.clubId !== null && c.clubId !== user && isListed(w, d, c.id, dayA)).sort((x, y) => x.id - y.id)[0]
  assert.ok(a, `${seed}: an AI club's listed clone`)
  assert.equal(a.listedWindows, undefined, `${seed}: a has no unsold window`)
  const base = new Map<string, number>()
  for (const b of [b1, b2]) for (const n of [-1, 0, 1]) base.set(`${b}:${n}`, reservationPrice(w, a, dayA, n, b))
  a.listedWindows = 2
  const dayA2 = marketDay(w, d)
  const cut = askingCut(w, d, a, dayA2)
  for (const b of [b1, b2]) for (const n of [-1, 0, 1]) {
    close(reservationPrice(w, a, dayA2, n, b), base.get(`${b}:${n}`)! * (1 - cut) ** 2, `${seed}: reservationPrice a buyer ${b} draw ${n}`)
  }
}

/**
 * MKT-055 (WM-310 (5)): askingBidFactor is in (0, 1), falls with each unsold window and has the stated medians; every first fee
 * offer for a user clone listed at half his value is below his asking price, and at least three bids open over the six seeds.
 */
export function mkt055(): void {
  const s = career('mkt-055'), w = s.world, ks = aiClubs(w)
  const clones = Object.values(w.clones).filter((c) => c.clubId !== null).sort((a, b) => a.id - b.id)
  assert.ok(clones.length > 0, 'mkt-055: club clones')
  const f0: number[] = [], f3: number[] = []
  for (const k of ks) for (const c of clones) {
    const fs = [0, 1, 2, 3].map((t) => askingBidFactor(w, k, c.id, t))
    for (const f of fs) assert.ok(f > 0 && f < 1, `mkt-055: askingBidFactor(${k}, ${c.id}) in (0, 1): ${f}`)
    for (let t = 1; t < fs.length; t++) assert.ok(fs[t] < fs[t - 1], `mkt-055: askingBidFactor(${k}, ${c.id}) falls from t ${t - 1} to ${t}`)
    f0.push(fs[0])
    f3.push(fs[3])
  }
  const m0 = median(f0), m3 = median(f3)
  assert.ok(m0 >= 0.88 && m0 <= 0.92, `mkt-055: median askingBidFactor at t 0 is ${m0}`)
  assert.ok(m3 >= 0.75 && m3 <= 0.83, `mkt-055: median askingBidFactor at t 3 is ${m3}`)
  let bids = 0
  for (const seed of ['mkt-055', 'mkt-055-1', 'mkt-055-2', 'mkt-055-3', 'mkt-055-4', 'mkt-055-5']) {
    const ss = career(seed); rich(ss.world)
    const ww = ss.world, user = ww.userClubId!
    const own = Object.values(ww.clones).filter((c) => c.clubId === user && listingRefusal(ww, user, c) === null)
      .sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
    const u = own[(own.length - 1) >> 1]
    assert.ok(u, `${seed}: a listable clone of median market value`)
    const ask = Math.round(0.5 * u.marketValueK)
    ok(ss, { type: 'set-listed', cloneId: u.id, listed: true, askingK: ask })
    const seen = new Set<number>()
    const capture = () => {
      for (const n of ww.market?.negotiations ?? []) {
        if (n.cloneId !== u.id || n.kind !== 'purchase' || seen.has(n.id)) continue
        seen.add(n.id)
        assert.ok(n.fee, `${seed}: bid ${n.id} has a fee offer`)
        assert.ok(n.fee.offerK < ask, `${seed}: club ${n.buyerId}'s first fee offer ${n.fee.offerK} is below the asking price ${ask}`)
        bids++
      }
    }
    capture()
    while (ww.phase.kind === 'summer-window') {
      settle(ss)
      ok(ss, { type: 'advance-window-day' })
      capture()
    }
  }
  assert.ok(bids >= 3, `mkt-055: first fee offers for the listed clone over the seeds: ${bids}`)
}

/**
 * MKT-056 (WM-310 (6)): bargainChance is a smooth curve: its stated values, falling in x, growing in t, and no step over 0.002
 * between neighbouring x.
 */
export function mkt056(): void {
  assert.ok(WM310, 'WM310 constants')
  const xs = Array.from({ length: 1951 }, (_, i) => Number((0.05 + i * 0.001).toFixed(3)))
  const ts = [0, 1, 2, 5]
  for (const t of ts) {
    let prev: number | null = null
    for (const x of xs) {
      const v = bargainChance(x, t)
      assert.ok(v > 0 && v < 1, `bargainChance(${x}, ${t}) in (0, 1): ${v}`)
      if (prev !== null) {
        assert.ok(v < prev, `bargainChance falls as x grows at t ${t}: x ${x}`)
        assert.ok(prev - v <= 0.002 + 1e-12, `bargainChance step at t ${t} x ${x}: ${prev - v}`)
      }
      prev = v
    }
  }
  for (const x of xs) {
    const vals = ts.map((t) => bargainChance(x, t))
    for (let i = 1; i < vals.length; i++) assert.ok(vals[i] > vals[i - 1], `bargainChance grows with t at x ${x}`)
  }
  assert.ok(Math.abs(bargainChance(0.5, 0) - 0.0625) <= 1e-12, `bargainChance(0.5, 0) is ${bargainChance(0.5, 0)}`)
  assert.ok(Math.abs(bargainChance(0.5, 1) - 0.0833) <= 0.00005, `bargainChance(0.5, 1) is ${bargainChance(0.5, 1)}`)
  const at06 = bargainChance(0.6, 0)
  assert.ok(at06 >= 0.0116 && at06 <= 0.0117, `bargainChance(0.6, 0) is ${at06}`)
  assert.ok(bargainChance(1, 0) < 0.0001, `bargainChance(1, 0) is ${bargainChance(1, 0)}`)
}

/**
 * MKT-057 (WM-109 need (5), WM-310 (6)): with the day's bargains given, an AI club tries u for a bargain need; with none it tries
 * nothing; with a bid open for u no club tries u; with no wage room no club tries u; and with an AI club's listed clone given as
 * the bargain, some other AI club tries him and his own club never does.
 */
export function mkt057(): void {
  const seed = 'mkt-057'
  const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!, ks = aiClubs(w)
  rich(w)
  assert.equal(WM109.joinBar.bargain, 0.35, `${seed}: WM-109's join bar for a bargain`)
  const u = listable(w, user)[0]
  assert.ok(u, `${seed}: a listable clone`)
  const ask = Math.round(0.4 * u.marketValueK)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: ask })
  const accept = (n: MarketNeed) => n.kind === 'bargain'
  let tries = 0
  for (const k of ks) {
    const got = firstTry(s, k, marketDay(w, d), accept, { bargains: [u.id] })
    if (!got) continue
    assert.equal(got.x.id, u.id, `${seed}: club ${k} tries u for a bargain, not ${got.x.id}`)
    assert.deepEqual(got.need, { kind: 'bargain', cloneId: u.id }, `${seed}: club ${k}'s bargain need`)
    tries++
  }
  assert.ok(tries >= 1, `${seed}: at least one AI club tries u as a bargain`)
  for (const k of ks) {
    assert.equal(firstTry(s, k, marketDay(w, d), accept), null, `${seed}: club ${k} with no bargains given`)
    assert.equal(firstTry(s, k, marketDay(w, d), accept, { bargains: [] }), null, `${seed}: club ${k} with no bargains`)
  }
  openNegotiation(s, ks[0], u.id, { feeK: Math.max(WM99.fee.min, Math.floor(ask * 0.9)) }, { limitK: ask * 2, need: { kind: 'bargain', cloneId: u.id } })
  const bid = w.market!.negotiations.at(-1)!
  assert.deepEqual([bid.buyerId, bid.cloneId, bid.status], [ks[0], u.id, 'open'], `${seed}: a bid for u is open`)
  for (const k of ks) {
    assert.equal(firstTry(s, k, marketDay(w, d), accept, { bargains: [u.id] }), null, `${seed}: with a bid open for u, club ${k} tries no bargain`)
  }
  ok(s, { type: 'walk-away', negotiationId: bid.id })
  // Expected revenue 1k leaves the wage room positive while the rich budget's 15% is free; budget 0 makes it negative.
  for (const k of ks) Object.assign(w.clubs[k].finance, { expectedRevenueK: 1, budgetK: 0 })
  for (const k of ks) {
    assert.equal(firstTry(s, k, marketDay(w, d), accept, { bargains: [u.id] }), null, `${seed}: with no wage room, club ${k} tries no bargain`)
  }
  rich(w)
  const dayA = marketDay(w, d)
  const a = Object.values(w.clones).filter((c) => c.clubId !== null && c.clubId !== user && isListed(w, d, c.id, dayA)).sort((x, y) => x.id - y.id)[0]
  assert.ok(a, `${seed}: an AI club's listed clone`)
  let others = 0
  for (const k of ks) {
    const got = firstTry(s, k, marketDay(w, d), accept, { bargains: [a.id] })
    if (k === a.clubId) assert.equal(got, null, `${seed}: a's own club ${k} never tries a for a bargain`)
    else if (got) {
      assert.equal(got.x.id, a.id, `${seed}: club ${k} tries a, not ${got.x.id}`)
      assert.deepEqual(got.need, { kind: 'bargain', cloneId: a.id }, `${seed}: club ${k}'s bargain need for a`)
      others++
    }
  }
  assert.ok(others >= 1, `${seed}: some other AI club tries a for a bargain`)
}

/**
 * MKT-058 (WM-310 (6)): dayBargains never holds u listed at his value, holds w listed at 40% of his value on at least one day in
 * at least 16 of 20 summer windows, lists only club clones with an asking price in ascending price ratio (ties to the lower id),
 * and is empty on a matchday.
 */
export function mkt058(): void {
  const seed = 'mkt-058'
  const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!
  rich(w)
  const own = listable(w, user)
  const u = own[0]
  assert.ok(u, `${seed}: a user listable clone`)
  const other = own.find((c) => c.id !== u.id && ageOf(c, w.season) >= 29)
  assert.ok(other, `${seed}: another user listable clone aged 29 or more`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: u.marketValueK })
  const otherAsk = Math.round(0.4 * other.marketValueK * Math.min(1, marketAgeFactor(ageOf(other, w.season))))
  ok(s, { type: 'set-listed', cloneId: other.id, listed: true, askingK: otherAsk })
  const season0 = w.season, phase0 = w.phase
  let summerWindows = 0
  for (let season = 1; season <= 20; season++) {
    w.season = season
    let found = false
    for (const [kind, last] of [['summer-window', WM91.summer], ['winter-window', WM91.winter]] as const) {
      for (let day = 1; day <= last; day++) {
        w.phase = { kind, day }
        const dayObj = marketDay(w, d)
        const bargains = dayBargains(w, d, dayObj)
        assert.ok(!bargains.includes(u.id), `${seed}: season ${season} ${kind} day ${day}: u listed at his value is no bargain`)
        if (kind === 'summer-window' && bargains.includes(other.id)) found = true
        let prev: { id: number; ratio: number } | null = null
        for (const id of bargains) {
          const c = w.clones[id]
          assert.ok(c, `${seed}: bargain ${id} is a clone`)
          assert.ok(c.clubId !== null, `${seed}: bargain ${id} is a club clone`)
          assert.notEqual(askingPrice(w, d, c, dayObj), null, `${seed}: bargain ${id} has an asking price`)
          const ratio = askEstimate(w, d, c, dayObj) / (c.marketValueK * Math.min(1, marketAgeFactor(ageOf(c, w.season))))
          if (prev) assert.ok(ratio > prev.ratio || (ratio === prev.ratio && id > prev.id), `${seed}: season ${season} ${kind} day ${day}: bargain ${prev.id} before ${id}`)
          prev = { id, ratio }
        }
      }
    }
    if (found) summerWindows++
  }
  w.season = season0
  w.phase = { kind: 'matchday', next: 1 }
  assert.deepEqual(dayBargains(w, d, marketDay(w, d)), [], `${seed}: no bargains on a matchday`)
  w.phase = phase0
  assert.ok(summerWindows >= 16, `${seed}: w is a bargain in ${summerWindows} of 20 summer windows`)
}

/**
 * MKT-059 (WM-258 (2), WM-310 (6)): an AI club's bargain bid stays open after the club signs a free agent of the same role, and
 * the next day is withdrawn walked-away once its fee is no longer covered by its budget less committed fees.
 */
export function mkt059(): void {
  const seed = 'mkt-059'
  const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!, ks = aiClubs(w)
  rich(w)
  const u = listable(w, user)[0]
  assert.ok(u, `${seed}: a listable clone`)
  const ask = Math.round(0.4 * u.marketValueK)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: ask })
  const opts: OpenOptions = { bargains: [u.id], skip: (x) => x.id !== u.id }
  let bid: Negotiation | null = null, k: ClubId | null = null
  for (const club of ks) {
    const before = w.market?.negotiations.length ?? 0
    aiOpenFor(s, club, marketDay(w, d), newScan(w), 1, opts)
    const opened = (w.market?.negotiations ?? []).slice(before).find((n) => n.cloneId === u.id && n.buyerId === club)
    if (opened) { bid = opened; k = club; break }
  }
  assert.ok(bid, `${seed}: an AI club opens a bargain bid for u`)
  assert.ok(k !== null, `${seed}: the opening club`)
  assert.deepEqual(bid.hidden.need, { kind: 'bargain', cloneId: u.id }, `${seed}: the bid's need`)
  assert.equal(bid.status, 'open', `${seed}: the bid is open`)
  const free = Object.values(w.clones).filter((c) => c.clubId === null && c.role === u.role && ageOf(c, w.season) >= WM39.eligibleAge)
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(free, `${seed}: a free agent of u's role`)
  openNegotiation(s, k, free.id, null, { limitK: null, need: { kind: 'role-minimum', role: u.role } })
  const sign = w.market!.negotiations.at(-1)!
  const wants = demand(w, d, free.id)
  completeDeal(s, sign, wants.wageK, wants.years, 1)
  assert.deepEqual([sign.status, w.clones[free.id].clubId], ['completed', k], `${seed}: k signs the free agent`)
  // The bid waits for the user's reply, so the advance command would reject pending-decisions: run the window day and set the next day.
  const beginNextDay = () => {
    const p = w.phase
    assert.ok(p.kind === 'summer-window' && p.day < WM91.summer, `${seed}: a window day before the deadline`)
    windowDay(s)
    w.phase = { kind: 'summer-window', day: p.day + 1 }
  }
  beginNextDay()
  assert.equal(bid.status, 'open', `${seed}: the bargain bid stays open after the signing`)
  assert.equal(bid.end, null, `${seed}: the bargain bid has not ended`)
  const fee = bid.fee!.offerK
  w.clubs[k].finance.budgetK = fee - committedK(w, k) - 1
  assert.ok(w.clubs[k].finance.budgetK >= 0, `${seed}: the budget stays 0 or more`)
  beginNextDay()
  assert.deepEqual([bid.status, bid.end], ['closed', 'walked-away'], `${seed}: the bargain bid is withdrawn walked-away once its fee is not covered`)
}

/**
 * MKT-060 (WM-310 (1), (2)): CloneRowView.askingK reads 650 for a user clone listed at 650, his marketValueK clamped for a user
 * clone listed with no askingK sent, an AI club's listed clone's askingPrice, and null for an unlisted clone; the AI clone's card
 * reads the same price.
 */
export function mkt060(): void {
  const seed = 'mkt-060'
  const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!
  const own = listable(w, user)
  const [uA, uB] = own
  assert.ok(uA && uB, `${seed}: two user listable clones`)
  ok(s, { type: 'set-listed', cloneId: uA.id, listed: true, askingK: 650 })
  ok(s, { type: 'set-listed', cloneId: uB.id, listed: true })
  const day = marketDay(w, d)
  const clubClones = day.clubClones().filter((c) => c.clubId !== user && !c.contract?.academy).sort((a, b) => a.id - b.id)
  const listedAi = clubClones.find((c) => day.listed(c))
  assert.ok(listedAi, `${seed}: an AI club's listed clone`)
  const unlisted = clubClones.find((c) => !day.listed(c))
  assert.ok(unlisted, `${seed}: an unlisted AI club clone`)
  const expected = askingPrice(w, d, listedAi, day)
  assert.ok(expected !== null, `${seed}: the AI listed clone has an asking price`)
  assert.equal(askingPrice(w, d, unlisted, day), null, `${seed}: the unlisted clone has no asking price`)
  const rowOf = (rows: readonly CloneRowView[], id: number) => {
    const row = rows.find((r) => r.cloneId === id)
    assert.ok(row, `${seed}: row of clone ${id}`)
    return row
  }
  const squad = runQuery(s, { type: 'squad', clubId: user }) as SquadView
  assert.equal(squad.kind, 'squad', `${seed}: squad view`)
  assert.equal(rowOf(squad.rows, uA.id).askingK, 650, `${seed}: user clone listed at 650`)
  assert.equal(rowOf(squad.rows, uB.id).askingK, feeClamp(uB.marketValueK), `${seed}: user clone listed with no askingK sent reads his marketValueK`)
  const market = runQuery(s, { type: 'market', filter: {} }) as MarketView
  assert.equal(market.kind, 'market', `${seed}: market view`)
  assert.equal(rowOf(market.rows, listedAi.id).askingK, expected, `${seed}: AI listed clone's row asking price`)
  assert.equal(rowOf(market.rows, unlisted.id).askingK, null, `${seed}: unlisted clone's row`)
  const card = runQuery(s, { type: 'clone', cloneId: listedAi.id }) as CloneCardView
  assert.equal(card.kind, 'clone-card', `${seed}: clone card`)
  assert.equal(card.row.askingK, expected, `${seed}: AI listed clone's card asking price`)
}

/**
 * MKT-061 (WM-310 (2)): an AI club's asking price stops at WM310.floor × his market value, never below it: with no unsold
 * window a's askingBase is above that floor; after one window it is the price with none × (1 − askingCut); after 400 windows
 * every AI listed clone's askingBase is max(WM-99's fee minimum, min(its price with none, WM310.floor × its value)) and its
 * askingPrice is that estimate raised by the margin within the fee range; for a, askEstimate with no buyer reads the floor, the
 * seller's reservation price starts from it times the buyer's factor (times WM-94's unsettled factor when he is unsettled) and
 * his price ratio is the floor over his value times WM-94's age factor capped at 1.
 */
export function mkt061(): void {
  const seed = 'mkt-061'
  const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!
  const day0 = marketDay(w, d)
  const listedAi = day0.clubClones()
    .filter((c) => c.clubId !== null && c.clubId !== user && !c.contract?.academy && day0.listed(c))
    .sort((x, y) => x.id - y.id)
  const a = listedAi[0]
  assert.ok(a, `${seed}: an AI club's listed clone`)
  const none = new Map<number, number>()
  for (const c of listedAi) {
    assert.equal(c.listedWindows, undefined, `${seed}: clone ${c.id} has no unsold window`)
    const base = askingBase(w, d, c, day0)
    assert.ok(base !== null, `${seed}: clone ${c.id} has an asking price`)
    none.set(c.id, base)
  }
  assert.ok(none.get(a.id)! > WM310.floor * a.marketValueK,
    `${seed}: a's price with no unsold window ${none.get(a.id)} is above WM310.floor × M ${WM310.floor * a.marketValueK}`)
  a.listedWindows = 1
  const day1 = marketDay(w, d)
  const one = askingBase(w, d, a, day1)
  assert.ok(one !== null, `${seed}: a has an asking price after one window`)
  close(one, none.get(a.id)! * (1 - askingCut(w, d, a, day1)), `${seed}: after one window a's askingBase`)
  for (const c of listedAi) c.listedWindows = 400
  const day400 = marketDay(w, d)
  for (const c of listedAi) {
    const floor = WM310.floor * c.marketValueK
    const expected = Math.max(WM99.fee.min, Math.min(none.get(c.id)!, floor))
    const base = askingBase(w, d, c, day400)
    assert.ok(base !== null, `${seed}: clone ${c.id} has an asking price after 400 windows`)
    close(base, expected, `${seed}: clone ${c.id}'s askingBase after 400 windows`)
    const price = askingPrice(w, d, c, day400)
    assert.ok(price !== null, `${seed}: clone ${c.id} has an askingPrice after 400 windows`)
    const [lo, hi] = marginRange(base)
    assert.ok(price >= lo && price <= hi, `${seed}: clone ${c.id}'s askingPrice after 400 windows is askingBase raised by the margin within the fee range`)
  }
  const floorA = WM310.floor * a.marketValueK
  close(askEstimate(w, d, a, day400), floorA, `${seed}: askEstimate of a with no buyer`)
  const buyer = aiClubs(w).find((k) => k !== a.clubId)!
  const rExpected = floorA * day400.buyer(buyer) * (unsettled(w, a) ? WM94.unsettled : 1)
  close(reservationPrice(w, a, day400, 0, buyer), rExpected, `${seed}: reservationPrice of a for club ${buyer}`)
  const ratio = bargainRatio(w, d, a, day400)
  assert.ok(ratio !== null, `${seed}: a has a price ratio`)
  close(ratio, floorA / (a.marketValueK * Math.min(1, marketAgeFactor(ageOf(a, w.season)))), `${seed}: bargainRatio of a`)
}

/**
 * MKT-062 (WM-310 (5)): a first fee offer for a user clone listed at WM-99's fee minimum is never under it: over the three
 * seeds every AI club's first fee offer for u, the user's listable clone of median market value, is WM-99's fee minimum, and at
 * least one such bid opens.
 */
export function mkt062(): void {
  let bids = 0
  for (const seed of ['mkt-062', 'mkt-062-1', 'mkt-062-2']) {
    const ss = career(seed); rich(ss.world)
    const ww = ss.world, user = ww.userClubId!
    const own = Object.values(ww.clones).filter((c) => c.clubId === user && listingRefusal(ww, user, c) === null)
      .sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
    const u = own[(own.length - 1) >> 1]
    assert.ok(u, `${seed}: a listable clone of median market value`)
    ok(ss, { type: 'set-listed', cloneId: u.id, listed: true, askingK: WM99.fee.min })
    const seen = new Set<number>()
    const capture = () => {
      for (const n of ww.market?.negotiations ?? []) {
        if (n.cloneId !== u.id || n.kind !== 'purchase' || seen.has(n.id)) continue
        seen.add(n.id)
        assert.ok(n.fee, `${seed}: club ${n.buyerId}'s bid ${n.id} has a fee offer`)
        assert.equal(n.fee.offerK, WM99.fee.min, `${seed}: club ${n.buyerId}'s first fee offer ${n.fee.offerK} is WM-99's fee minimum`)
        bids++
      }
    }
    capture()
    while (ww.phase.kind === 'summer-window') {
      settle(ss)
      ok(ss, { type: 'advance-window-day' })
      capture()
    }
  }
  assert.ok(bids >= 1, `mkt-062: first fee offers for the listed clone over the seeds: ${bids}`)
}

/**
 * MKT-063 (WM-93, WM-94, WM-310): for a listed AI clone with asking price A, over six seeds the user opens purchases at 60% of A
 * with the seller's draw pinned to a counter: every counter is an integer at most A read at the answer, at least one hidden
 * reservation price drawn today exceeds A, and at least 40 purchases open; then offers at exactly A, with the draw pinned at
 * 0.999, are agreed.
 */
export function mkt063(): void {
  const seeds = ['mkt-063', 'mkt-063-1', 'mkt-063-2', 'mkt-063-3', 'mkt-063-4', 'mkt-063-5']
  let opened = 0, counters = 0, judged = 0, resAbove = 0, offersAtA = 0
  for (const seed of seeds) {
    const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!
    rich(w)
    const day = marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers)
    const listed = Object.values(w.clones)
      .filter((c) => c.clubId !== null && c.clubId !== user && !c.loan && day.listed(c))
      .sort((a, b) => a.id - b.id)
    const atSixty: { n: Negotiation; c: Clone; A: number }[] = []
    for (const c of listed) {
      const A = askingPrice(w, d, c, day)
      assert.ok(A !== null, `${seed}: listed clone ${c.id} has an asking price`)
      if (A <= WM99.fee.min) continue
      const feeK = Math.max(WM99.fee.min, Math.floor(0.6 * A))
      assert.ok(feeK < A, `${seed}: offer ${feeK} below A ${A}`)
      const r = applyCommand(s, { type: 'open-negotiation', cloneId: c.id, feeK })
      if (!r.ok) continue
      const n = w.market!.negotiations.at(-1)!
      opened++
      if (n.hidden.reservationK !== null && n.hidden.reservationK > A) resAbove++
      atSixty.push({ n, c, A })
    }
    s.harness = { ...s.harness, answerU: (n) => n.buyerId === user && n.kind === 'purchase' && n.stage === 'fee' ? 0.999 : undefined }
    ok(s, { type: 'advance-window-day' })
    const answerDay = marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers)
    for (const { n, c } of atSixty) {
      if (n.fee?.counterK == null) continue
      counters++
      const A = askingPrice(w, d, c, answerDay)
      if (A === null) continue   // his club took him off its list on the same day, after its answer
      judged++
      assert.ok(Number.isInteger(n.fee.counterK), `${seed}: counter of ${c.id} is an integer: ${n.fee.counterK}`)
      assert.ok(n.fee.counterK <= A, `${seed}: counter of ${c.id} ${n.fee.counterK} is at most A ${A}`)
    }
    settle(s)
    const dayA = marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers)
    const busy = new Set((w.market?.negotiations ?? []).filter((n) => n.status === 'open').map((n) => n.cloneId))
    const listedA = Object.values(w.clones)
      .filter((c) => c.clubId !== null && c.clubId !== user && !c.loan && dayA.listed(c) && !busy.has(c.id))
      .sort((a, b) => a.id - b.id)
    const atA: { n: Negotiation; A: number }[] = []
    for (const c of listedA) {
      const A = askingPrice(w, d, c, dayA)
      assert.ok(A !== null, `${seed}: listed clone ${c.id} has an asking price`)
      const r = applyCommand(s, { type: 'open-negotiation', cloneId: c.id, feeK: A })
      if (!r.ok) continue
      const n = w.market!.negotiations.at(-1)!
      offersAtA++
      atA.push({ n, A })
    }
    s.harness = { ...s.harness, answerU: (n) => n.kind === 'purchase' && n.stage === 'fee' ? 0.999 : undefined }
    ok(s, { type: 'advance-window-day' })
    for (const { n, A } of atA) {
      assert.equal(n.fee?.agreedK, A, `${seed}: offer at A ${A} is agreed: ${JSON.stringify(n.fee)}`)
    }
  }
  assert.ok(opened >= 40, `mkt-063: ${opened} purchases opened at 60% of A over ${seeds.length} seeds`)
  assert.ok(counters > 0, 'mkt-063: the seller countered')
  assert.ok(judged >= 0.9 * counters, `mkt-063: ${judged} of ${counters} counters read against a price`)
  assert.ok(resAbove > 0, 'mkt-063: at least one hidden reservation price drawn today exceeds A')
  assert.ok(offersAtA > 0, 'mkt-063: offers at A opened')
}

/**
 * MKT-064 (WM-93, WM-94, WM-310): when another club's fee G above A is already agreed for a listed clone, the seller counters
 * above G even above A as today; an unlisted clone is unchanged.
 */
export function mkt064(): void {
  {
    const seed = 'mkt-064'
    const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!
    rich(w)
    w.clubs[user].finance.budgetK = RICH
    const day = marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers)
    let x: Clone | null = null, A = 0
    for (const c of Object.values(w.clones)
      .filter((c) => c.clubId !== null && c.clubId !== user && !c.loan && day.listed(c))
      .sort((a, b) => a.id - b.id)) {
      const a = askingPrice(w, d, c, day)
      if (a !== null && a > WM99.fee.min && a < WM99.fee.max) { x = c; A = a; break }
    }
    assert.ok(x, `${seed}: a listed AI clone with an asking price inside WM-99's fee range`)
    const feeK = Math.max(WM99.fee.min, Math.floor(0.6 * A))
    assert.ok(feeK < A, `${seed}: offer ${feeK} below A ${A}`)
    ok(s, { type: 'open-negotiation', cloneId: x.id, feeK })
    const nU = w.market!.negotiations.at(-1)!
    const R = nU.hidden.reservationK!
    const G = Math.min(WM99.fee.max, Math.max(A, Math.ceil(R)) + 1000)
    assert.ok(G > A && G > R, `${seed}: agreed fee G ${G} above A ${A} and R ${R}`)
    const other = aiClubs(w).find((k) => k !== x!.clubId)!
    openNegotiation(s, other, x.id, { feeK: G }, null)
    const nO = w.market!.negotiations.at(-1)!
    Object.assign(nO, { stage: 'terms', turn: 'clone' })
    nO.fee!.agreedK = G
    nO.hidden.score = -10
    nO.hidden.reservationWageK = 100
    nO.terms = { round: 1, demandWageK: 100, demandYears: 2, offerWageK: 100, offerYears: 2, askWageK: 100 }
    s.harness = { ...s.harness, answerU: (n) => n.kind === 'purchase' && n.stage === 'fee' ? 0.999 : undefined }
    ok(s, { type: 'advance-window-day' })
    const expected = Math.ceil((G * (100 + WM93.counterPct)) / 100)
    assert.equal(nU.fee?.agreedK, null, `${seed}: the user's offer is not agreed`)
    assert.equal(nU.fee?.counterK, expected, `${seed}: the seller counters above the agreed fee G ${G}`)
    assert.ok(nU.fee!.counterK! > G && nU.fee!.counterK! > A, `${seed}: counter above G and A`)
  }
  {
    const seed = 'mkt-064-unlisted'
    const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!
    rich(w)
    w.clubs[user].finance.budgetK = RICH
    const day = marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers)
    let y: Clone | null = null, R = 0
    for (const c of Object.values(w.clones)
      .filter((c) => c.clubId !== null && c.clubId !== user && !c.loan && !day.listed(c))
      .sort((a, b) => a.id - b.id)) {
      const r = reservationPrice(w, c, day, negotiationDraws(w, user, c.id).n, user)
      if (r > WM99.fee.min * 2 && Math.ceil(1.1 * r) <= WM99.fee.max) { y = c; R = r; break }
    }
    assert.ok(y, `${seed}: an unlisted AI clone with a reservation price above WM-99's fee minimum`)
    assert.equal(askingPrice(w, d, y, day), null, `${seed}: an unlisted clone has no asking price`)
    const feeK = Math.max(WM99.fee.min, Math.ceil(1.1 * R))
    assert.ok(feeK > R && feeK <= WM99.fee.max, `${seed}: offer ${feeK} above R ${R} within WM-99's fee range`)
    ok(s, { type: 'open-negotiation', cloneId: y.id, feeK })
    const n = w.market!.negotiations.at(-1)!
    const stored = n.hidden.reservationK!
    s.harness = { ...s.harness, answerU: (m) => m.kind === 'purchase' && m.stage === 'fee' ? 0.999 : undefined }
    ok(s, { type: 'advance-window-day' })
    assert.equal(n.fee?.agreedK, null, `${seed}: an offer above an unlisted clone's reservation price is not agreed on the high draw`)
    assert.equal(n.fee?.counterK, Math.ceil(Math.max(stored, (feeK * (100 + WM93.counterPct)) / 100)), `${seed}: the seller counters as before`)
    assert.ok(n.fee!.counterK! > feeK, `${seed}: the counter is above the offer`)
  }
}

/**
 * MKT-065 (WM-310 (2)): over several seeds every AI listed clone's askingPrice is its askingBase raised by the margin, within
 * [1.05, 2.2] × askingBase up to rounding and the fee range; between two days of a window the ratio askingPrice / askingBase
 * is unchanged up to rounding; the median ratio is 1.2–1.4; some price is at least 1.5 × the clone's market value; and
 * bargainRatio is the estimate over the value, unchanged by the margin.
 */
export function mkt065(): void {
  const seeds = ['mkt-065', 'mkt-065-1', 'mkt-065-2', 'mkt-065-3', 'mkt-065-4', 'mkt-065-5']
  const ratios: number[] = []
  let highValue = 0, compared = 0
  for (const seed of seeds) {
    const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!
    rich(w)
    const day1 = marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers)
    const listed = Object.values(w.clones)
      .filter((c) => c.clubId !== null && c.clubId !== user && !c.loan && day1.listed(c))
      .sort((a, b) => a.id - b.id)
    assert.ok(listed.length > 0, `${seed}: AI listed clones`)
    const before = new Map<number, { B: number; A: number; ratio: number }>()
    for (const c of listed) {
      const B = askingBase(w, d, c, day1), A = askingPrice(w, d, c, day1)
      assert.ok(B !== null && A !== null, `${seed}: clone ${c.id} has an askingBase and an askingPrice`)
      const [lo, hi] = marginRange(B)
      assert.ok(A >= lo && A <= hi, `${seed}: clone ${c.id}'s askingPrice ${A} is in [1.05, 2.2] × askingBase ${B} up to rounding and the fee range`)
      const ratio = A / B
      ratios.push(ratio)
      before.set(c.id, { B, A, ratio })
      const br = bargainRatio(w, d, c, day1)
      assert.ok(br !== null, `${seed}: clone ${c.id} has a bargain ratio`)
      close(br, B / (c.marketValueK * Math.min(1, marketAgeFactor(ageOf(c, w.season)))),
        `${seed}: clone ${c.id}'s bargainRatio is its askingBase over its value, not its askingPrice`)
      if (A >= 1.5 * c.marketValueK) highValue++
    }
    settle(s)
    ok(s, { type: 'advance-window-day' })
    settle(s)
    const day2 = marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers)
    for (const c of listed) {
      const b = before.get(c.id)!
      const B2 = askingBase(w, d, c, day2), A2 = askingPrice(w, d, c, day2)
      if (B2 === null || A2 === null) continue   // moved or unlisted as the day passed
      const [lo, hi] = marginRange(B2)
      assert.ok(A2 >= lo && A2 <= hi, `${seed}: clone ${c.id}'s askingPrice on day 2 is in [1.05, 2.2] × askingBase`)
      if (b.A <= WM99.fee.min || b.A >= WM99.fee.max || A2 <= WM99.fee.min || A2 >= WM99.fee.max) continue
      const ratio2 = A2 / B2
      assert.ok(Math.abs(ratio2 - b.ratio) <= 0.5 / b.B + 0.5 / B2 + 1e-9,
        `${seed}: clone ${c.id}'s askingPrice / askingBase ${b.ratio} on day 1 is ${ratio2} on day 2`)
      compared++
    }
  }
  const m = median(ratios)
  assert.ok(m >= 1.2 && m <= 1.4, `mkt-065: median askingPrice / askingBase is ${m}`)
  assert.ok(highValue > 0, 'mkt-065: some askingPrice is at least 1.5 × the clone\'s market value')
  assert.ok(compared > 0, `mkt-065: ${compared} listed clones compared across two days of a window`)
}

/**
 * MKT-066 (WM-93, WM-310 (2), (4)): a seller's counter waiting for the buyer above the clone's asking price after the day's
 * value step is lowered to the new price; a counter whose clone has another club's agreed fee above that price stays.
 */
export function mkt066(): void {
  {
    const seed = 'mkt-066'
    const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!
    rich(w)
    w.clubs[user].finance.budgetK = RICH
    const day0 = marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers)
    const listed = Object.values(w.clones)
      .filter((c) => c.clubId !== null && c.clubId !== user && !c.loan && day0.listed(c))
      .sort((a, b) => a.id - b.id)
    let x: Clone | null = null, A0 = 0
    for (const c of listed) {
      const fv = fundamentalValue(w, d, c.id)
      if (!(fv > 0) || fv * 4 > WM106.max) continue
      const old = c.marketValueK
      c.marketValueK = Math.round(fv * 4)
      const day = marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers)
      const A = askingPrice(w, d, c, day)
      if (A !== null && A > WM99.fee.min * 2 && A < WM99.fee.max / 2) { x = c; A0 = A; break }
      c.marketValueK = old
    }
    assert.ok(x, `${seed}: a listed AI clone whose value falls after the day's value step`)
    const feeK = Math.max(WM99.fee.min, Math.floor(0.6 * A0))
    assert.ok(feeK < A0, `${seed}: offer ${feeK} below asking price ${A0}`)
    ok(s, { type: 'open-negotiation', cloneId: x.id, feeK })
    const n = w.market!.negotiations.at(-1)!
    assert.equal(n.cloneId, x.id, `${seed}: the user's purchase opened`)
    n.hidden.reservationK = A0 * 2   // the seller counters at A0, capped by the asking price
    s.harness = { ...s.harness, answerU: (m) => m.buyerId === user && m.kind === 'purchase' && m.stage === 'fee' ? 0.999 : undefined }
    ok(s, { type: 'advance-window-day' })
    const A1 = askingPrice(w, d, x, marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers))
    assert.ok(A1 !== null, `${seed}: the clone still has an asking price after the day`)
    assert.ok(A1 < A0, `${seed}: the day's value step lowered the asking price from ${A0} to ${A1}`)
    assert.equal(n.status, 'open', `${seed}: the counter still waits for the buyer`)
    assert.equal(n.turn, 'buyer', `${seed}: the buyer's turn`)
    assert.equal(n.fee?.counterK, A1, `${seed}: the counter ${n.fee?.counterK} is lowered to the new asking price ${A1}`)
  }
  {
    const seed = 'mkt-066-agreed'
    const s = career(seed), w = s.world, d = s.derived, user = w.userClubId!
    rich(w)
    w.clubs[user].finance.budgetK = RICH
    const day0 = marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers)
    const listed = Object.values(w.clones)
      .filter((c) => c.clubId !== null && c.clubId !== user && !c.loan && day0.listed(c))
      .sort((a, b) => a.id - b.id)
    let y: Clone | null = null, A0 = 0
    for (const c of listed) {
      const fv = fundamentalValue(w, d, c.id)
      if (!(fv > 0) || fv * 4 > WM106.max) continue
      const old = c.marketValueK
      c.marketValueK = Math.round(fv * 4)
      const day = marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers)
      const A = askingPrice(w, d, c, day)
      if (A !== null && A > WM99.fee.min * 2 && A < WM99.fee.max / 2) { y = c; A0 = A; break }
      c.marketValueK = old
    }
    assert.ok(y, `${seed}: a listed AI clone whose value falls after the day's value step`)
    const feeK = Math.max(WM99.fee.min, Math.floor(0.6 * A0))
    assert.ok(feeK < A0, `${seed}: offer ${feeK} below asking price ${A0}`)
    ok(s, { type: 'open-negotiation', cloneId: y.id, feeK })
    const nU = w.market!.negotiations.at(-1)!
    nU.hidden.reservationK = WM99.fee.min
    const G = Math.min(WM99.fee.max, A0 + Math.max(1000, Math.floor(0.1 * A0)))
    assert.ok(G > A0, `${seed}: agreed fee G ${G} above asking price ${A0}`)
    const other = aiClubs(w).find((k) => k !== y!.clubId)!
    openNegotiation(s, other, y.id, { feeK: G }, null)
    const nO = w.market!.negotiations.at(-1)!
    Object.assign(nO, { stage: 'terms', turn: 'buyer' })
    nO.fee!.agreedK = G
    nO.terms = { round: 1, demandWageK: 100, demandYears: 2, offerWageK: 100, offerYears: 2, askWageK: WM99.wage.max }
    s.harness = { ...s.harness, answerU: (m) => m.buyerId === user && m.kind === 'purchase' && m.stage === 'fee' ? 0.999 : undefined }
    ok(s, { type: 'advance-window-day' })
    const A1 = askingPrice(w, d, y, marketDay(w, d, false, managersOf(w, s.pack), s.exPlayers))
    assert.ok(A1 !== null, `${seed}: the clone still has an asking price after the day`)
    assert.ok(A1 < A0, `${seed}: the day's value step lowered the asking price from ${A0} to ${A1}`)
    const expected = Math.ceil((G * (100 + WM93.counterPct)) / 100)
    assert.equal(nU.fee?.counterK, expected, `${seed}: the counter above the agreed fee G stays`)
    assert.ok(expected > G && expected > A1, `${seed}: the counter ${expected} stays above G ${G} and the new asking price ${A1}`)
  }
}

/**
 * MKT-080 (WM-93, WM-310): on a listed clone with asking price A and reservation price R below A, the seller reads an offer
 * against P = max(hold × A, min(R, A)): the chance of a yes rises smoothly with the offer, a counter is ceil(max(P, 1.1 × F))
 * capped at A, an offer at A is agreed with no draw, and a clone with no asking price answers against R alone.
 */
export function mkt080(): void {
  const A = 50_000, R = 28_000
  const neg = (round: number, offerK: number, reservationK = R): Negotiation => ({
    id: 1, kind: 'purchase', buyerId: 1 as ClubId, sellerId: 2 as ClubId, cloneId: 1 as CloneId, openedDay: 1,
    status: 'open', end: null, stage: 'fee', turn: 'seller',
    fee: { round, offerK, counterK: null, agreedK: null, rivalK: null },
    terms: null,
    hidden: { reservationK, reservationWageK: null, limitK: null, need: null },
  })
  const yesAt = (n: Negotiation, askingK: number | null): number => {
    let lo = 0, hi = 1
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2
      if ('agree' in feeAnswer(n, false, mid, null, askingK)) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }
  const P = (round: number, reservationK = R): number =>
    Math.max(WM310.hold[Math.min(round, 3) - 1] * A, Math.min(reservationK, A))
  for (const round of [1, 2, 3]) {
    let prev: number | null = null
    for (let f = 0.3 * A; f <= 0.99 * A + 1e-9; f += 0.01 * A) {
      const n = neg(round, f)
      const chance = yesAt(n, A)
      assert.ok(chance > 0, `round ${round} offer ${f}: chance ${chance} above 0`)
      close(chance, yesChance(f / P(round), WM310.holdSlope), `round ${round} offer ${f}: chance of a yes`)
      assert.ok('agree' in feeAnswer(n, false, chance - 1e-6, null, A), `round ${round} offer ${f}: agree below the chance`)
      assert.ok(!('agree' in feeAnswer(n, false, chance + 1e-6, null, A)), `round ${round} offer ${f}: not agree above the chance`)
      if (prev !== null) {
        assert.ok(chance > prev, `round ${round} offer ${f}: chance rises`)
        assert.ok(chance - prev <= 0.05, `round ${round} offer ${f}: step ${chance - prev}`)
      }
      prev = chance
    }
  }
  const at30 = [1, 2, 3].map((round) => yesAt(neg(round, 30_000), A))
  assert.ok(at30[0] < 0.10, `round 1 at 30,000k: ${at30[0]}`)
  assert.ok(at30[1] > at30[0] && at30[2] > at30[1], `chance at 30,000k rises by round: ${at30.join(', ')}`)
  assert.deepEqual(feeAnswer(neg(1, A), false, 0.999999, null, A), { agree: A }, 'an offer at A is agreed with no draw')
  assert.deepEqual([1, 2, 3].map((round) => feeAnswer(neg(round, 30_000), false, 0.999999, null, A)),
    [{ counter: 47_500 }, { counter: 44_000 }, { counter: 40_000 }], 'a counter at 30,000k by round')
  assert.deepEqual(feeAnswer(neg(7, 30_000), false, 0.999999, null, A), { counter: 40_000 }, 'round 7 counters as round 3')
  close(yesAt(neg(7, 30_000), A), at30[2], 'round 7 chance as round 3')
  const highR = 49_000
  close(yesAt(neg(1, 30_000, highR), A), yesChance(30_000 / highR, WM310.holdSlope), 'an R above hold × A is used as it is')
  assert.deepEqual(feeAnswer(neg(1, 30_000, highR), false, 0.999999, null, A), { counter: 49_000 }, 'a counter at an R above hold × A')
  close(yesAt(neg(1, 30_000, 60_000), A), yesChance(30_000 / A, WM310.holdSlope), 'an R above A is capped at A')
  const unlisted = neg(1, 30_000)
  close(yesAt(unlisted, null), yesChance(30_000 / R, WM93.yesSlope), 'with askingK null the chance is against R alone')
  assert.deepEqual(feeAnswer(unlisted, false, 0.999999, null, null), { counter: 33_000 }, 'with askingK null the counter is max(R, 1.1 × F)')
  assert.deepEqual(feeAnswer(neg(1, A), false, 0.999999, null, null), { counter: 55_000 }, 'with askingK null an offer at A is not agreed with no draw')
  close(yesAt(neg(1, A), null), yesChance(A / R, WM93.yesSlope), 'with askingK null the chance at A is against R alone')
}
