// The clubs' money (WM-43, WM-46, WM-87, WM-90, WM-100…WM-105, WM-108, WM-119, WM-309; runtime-design §9.11). Every amount is an
// integer k: a ledger line is rounded to the k when it is paid, and every payment moves its line and `budgetK` together, so
// budgetK = startK + media + tickets + cup prizes + sponsor + commercial − running − wages − fees out + fees in − release costs at every step. Each
// division has its own pot and ticket price: the fixture's one division WM-100's Cr 476.0M and Cr 16, each Liga Prima and each
// Liga Secunda of the four-league world WM-130's; each club's season-1 budget is WM-46's rule (startBudgetK); cup matches pay
// WM-133's prize money and their tickets (cups.ts, payCupDate).
import { toStars } from '@football-reborn/contract'
import { clonesLentBy, clonesOfClub, clubIdsOf } from './club-index.ts'
import { CR_PER_K, K_PER_M, WM34, WM43, WM46, WM100, WM101, WM102, WM104, WM105, WM108, WM130, WM240, WM309 } from './constants.ts'
import type { EngineEvent } from './events.ts'
import { divisionOf, divisionTier, leagueDivisions, schedule } from './fixtures.ts'
import type { ClubId, FixtureIndex, Season } from './ids.ts'
import { clamp, sqrt } from './math.ts'
import { NEUTRAL_TACTICS } from './lineup.ts'
import { stream } from './rng.ts'
import { standings } from './standings.ts'
import type { Clone, Club, DivisionId, Finance, Ledger, Session, World } from './types.ts'

/** A division's media pot in k a season and its ticket price in Cr. */
export interface DivisionEconomy { potK: number; price: number }
const { fixture: FIXTURE_FACTOR, tier: TIER_FACTOR } = WM43.league
const FIXTURE_ECONOMY: DivisionEconomy = { potK: Math.round(WM100.potM * K_PER_M * FIXTURE_FACTOR), price: WM101.price * FIXTURE_FACTOR }
const TIER_ECONOMY: DivisionEconomy[] = WM130.potM.map((pot, t) => ({ potK: Math.round(pot * K_PER_M * TIER_FACTOR[t]), price: WM130.price[t] * TIER_FACTOR[t] }))

/**
 * WM-100, WM-130: a division's economy. In a league of two divisions its Liga Prima takes WM-130's first tier and its Liga
 * Secunda the second; a league of one division, the 20-club fixture, takes WM-100's pot and WM-101's price. The pot and the
 * price take WM-43's league revenue factor.
 */
export function divisionEconomy(world: World, division: DivisionId): DivisionEconomy {
  for (let l = 0; l < world.leagues.length; l++) {
    const divisions = leagueDivisions(world, l), tier = divisions.indexOf(division)
    if (tier >= 0) return divisions.length === 1 ? FIXTURE_ECONOMY : TIER_ECONOMY[tier]
  }
  throw new Error(`division ${division} is in no league`)
}

/** WM-315: a club's heritage weighted by the world's whole percentage: 0 for 0, else max(1, round(heritage × pct / 100)); absent `pct` counts 100. */
export const weightedHeritage = (heritage: number, pct = 100): number =>
  heritage === 0 ? 0 : Math.max(1, Math.round((heritage * pct) / 100))
/** WM-104: P₀ = clamp(round(51 + 15.3 × √heritage), 26, 230), on 0–255. */
export const startPopularity = (heritage: number): number =>
  clamp(Math.round(WM104.base + WM104.perSqrt * sqrt(heritage)), WM104.min, WM104.startMax)
/**
 * WM-46: a club's season-1 budget in k: K_PER_M × max(minM, ceil(stars² / starsDiv + heritage / heritageDiv + plusM) + e), the
 * last two by `tier` (divisionTier), stars its WM-104 popularity in stars and e one draw of
 * stream(seed, 'start-budget', clubId).int(−spread, spread). The sum is one division, so the ceil is exact.
 */
export function startBudgetK(seed: string, clubId: ClubId, heritage: number, tier: number): number {
  const stars = toStars(startPopularity(heritage))
  const e = stream(seed, 'start-budget', clubId).int(-WM46.spread, WM46.spread)
  const { heritageDiv, plusM } = WM46.tier[tier]
  const parts = (stars * stars * heritageDiv + heritage * WM46.starsDiv) / (WM46.starsDiv * heritageDiv)
  return K_PER_M * Math.max(WM46.minM, Math.ceil(parts) + plusM + e)
}
/** WM-105: 5,500 × √heritage seats, rounded to the nearest 100. */
export const capacityOf = (heritage: number): number => Math.round((WM105.perSqrt * sqrt(heritage)) / WM105.round) * WM105.round

/** A season's ledger opening at `startK`, every flow 0; the cups line appears with a club's first prize money (WM-133). */
export const newLedger = (startK: number): Ledger => ({
  startK, mediaEqualK: 0, mediaPopularityK: 0, mediaMeritK: 0, ticketsK: 0, runningK: 0, wagesK: 0, feesInK: 0, feesOutK: 0, releaseK: 0,
  attendance: 0, homeMatches: 0, sponsorK: 0, commercialK: 0,
})

/** The media rights, tickets, cup prize money, sponsor and commercial money of a ledger: the revenue WM-108 expects again next season. */
export const revenueK = (l: Ledger): number =>
  l.mediaEqualK + l.mediaPopularityK + l.mediaMeritK + l.ticketsK + (l.cupsK ?? 0) + l.sponsorK + (l.commercialK ?? 0)

/**
 * A club as it enters the world (WM-46, WM-103…WM-105, WM-315): its pack heritage unweighted, popularity and capacity from
 * its weighted heritage (`pct`, absent 100), no league match yet, no lineup and neutral tactics. Its budget and expected
 * revenue wait for openFinances.
 */
export function newClub(id: ClubId, heritage: number, pct?: number): Club {
  const finance: Finance = { budgetK: 0, expectedRevenueK: 0, season: newLedger(0), negativeMatchdays: 0, lastPoints: [] }
  const weighted = weightedHeritage(heritage, pct)
  // WM-239: the sponsor is signed once the club has a division (openSponsors, enterSponsor)
  return { id, heritage, capacity: capacityOf(weighted), popularity: startPopularity(weighted), popularityRest: 0, finance, sponsor: { brand: -1, feeK: 0, until: 0 as Season }, lineup: null, tactics: { ...NEUTRAL_TACTICS }, adaptation: WM240.start, familiarity: {} }
}

/** WM-101: a home match's attendance before rounding, at ticket `form` against a visitor of `visitorPopularity`. */
export function attendanceOf(world: World, clubId: ClubId, form: number, visitorPopularity: number): number {
  const club = world.clubs[clubId]
  const appeal = WM101.appealBase + (WM101.appealPer * visitorPopularity) / WM101.appealScale
  return Math.min(club.capacity, WM101.perPopularity * club.popularity * form * appeal)
}

/** WM-101: 0.85 + 0.1 × points per game over the club's last 5 league matches, 1.5 before its first. */
export function ticketForm(finance: Finance): number {
  const p = finance.lastPoints
  return WM101.formBase + WM101.formPer * (p.length ? p.reduce((a, b) => a + b, 0) / p.length : WM101.formStart)
}

/** WM-101: the attendance of one league match at `homeId`'s ground against `awayId`, rounded to the spectator; the one place both the matchday's money and the cup day's gate read it. */
export const matchAttendance = (world: World, homeId: ClubId, awayId: ClubId): number =>
  Math.round(attendanceOf(world, homeId, ticketForm(world.clubs[homeId].finance), world.clubs[awayId].popularity))

const popularityOf = (world: World, clubIds: readonly ClubId[]) => clubIds.reduce((t, k) => t + world.clubs[k].popularity, 0)

/** WM-309: a popularity raised to its power by repeated multiplication, as the rule does. */
export function popularityWeight(popularity: number): number {
  let r = 1
  for (let i = 0; i < WM309.power; i++) r *= popularity
  return r
}

/**
 * WM-309: the club's share of its division's commercial pot, unrounded: pot × 50% × P² / ΣP² over the division's
 * clubs at their popularity then, on top of the media pot (WM-100, WM-130).
 */
export function commercialShareK(world: World, clubId: ClubId): number {
  const d = divisionOf(world, clubId), division = world.divisions[d].clubIds
  let sum = 0
  for (const k of division) sum += popularityWeight(world.clubs[k].popularity)
  return (divisionEconomy(world, d).potK * (WM309.pct / 100) * popularityWeight(world.clubs[clubId].popularity)) / sum
}

/**
 * WM-108, WM-129: the equal, popularity and mid-table merit shares of the club's division's pot, unrounded: pot × (53% / clubs
 * + 17% × its popularity share among the division's clubs + 30% / clubs).
 */
function mediaEstimateK(world: World, clubId: ClubId): number {
  const d = divisionOf(world, clubId), division = world.divisions[d].clubIds
  const total = popularityOf(world, division)
  const n = division.length
  return divisionEconomy(world, d).potK * (WM100.equalPct / 100 / n + (WM100.popularityPct / 100) * (world.clubs[clubId].popularity / total) + WM100.meritPct / 100 / n)
}

/**
 * WM-108's season-1 estimate, rounded to the k: the media shares at mid-table merit (mediaEstimateK), the commercial share
 * (WM-309), 19 home matches at form 1.0 against the division's mean popularity, at the division's ticket price (WM-130), and
 * the sponsor's fee (WM-239).
 */
export function seasonOneRevenueK(world: World, clubId: ClubId): number {
  const d = divisionOf(world, clubId), division = world.divisions[d].clubIds
  const total = popularityOf(world, division)
  const n = division.length
  return Math.round(mediaEstimateK(world, clubId) + commercialShareK(world, clubId) + (WM108.homeMatches * attendanceOf(world, clubId, 1, total / n) * divisionEconomy(world, d).price) / CR_PER_K) + world.clubs[clubId].sponsor.feeK
}

/**
 * Each of `clubIds` (every club by default) starts with `startK`, by default its WM-46 starting budget (startBudgetK) from the
 * world seed, its heritage and its division's tier, its season ledger opening there, and expects WM-108's season-1 revenue in its division.
 */
export function openFinances(world: World, clubIds: readonly ClubId[] = clubIdsOf(world), startK?: number): void {
  for (const k of clubIds) {
    const f = world.clubs[k].finance
    f.budgetK = startK ?? startBudgetK(world.seed, k, weightedHeritage(world.clubs[k].heritage, world.heritagePct), divisionTier(world, divisionOf(world, k)))
    f.season = newLedger(f.budgetK)
    f.expectedRevenueK = seasonOneRevenueK(world, k)
  }
}

/**
 * WM-129 after the rollover's moves: each club of `before` (its division and its tickets in the season just ended) that now
 * plays in another division expects the media shares of its new division at mid-table merit (mediaEstimateK), its commercial
 * income in the new division at its popularity then (WM-309) and those tickets at the new division's price, rounded to the k,
 * and its sponsor's fee (WM-239, renewSponsors first); its budget stays.
 */
export function expectAfterMoves(world: World, before: ReadonlyMap<ClubId, { division: DivisionId; ticketsK: number }>): void {
  for (const [k, was] of before) {
    if (!(k in world.clubs)) continue
    const d = divisionOf(world, k)
    if (d === was.division) continue
    const price = divisionEconomy(world, d).price, oldPrice = divisionEconomy(world, was.division).price
    world.clubs[k].finance.expectedRevenueK = Math.round(mediaEstimateK(world, k) + commercialShareK(world, k) + (was.ticketsK * price) / oldPrice) + world.clubs[k].sponsor.feeK
  }
}

/** The matchday instalment of a season's `totalK`: the rounded cumulative share, so 38 instalments sum to round(totalK). */
const instalment = (totalK: number, matchday: number) =>
  Math.round((totalK * matchday) / WM34.matchdays) - Math.round((totalK * (matchday - 1)) / WM34.matchdays)

/**
 * WM-87, WM-270: the part of `c`'s wage club `clubId` pays a matchday: a loanee's borrower pays `round(wage × share / 100)`
 * and his owner the rest; any other clone's whole wage is his club's and 0 at every other club.
 */
export function wagePartK(c: Clone, clubId: ClubId): number {
  if (!c.contract) return 0
  const wage = c.contract.wageK
  if (!c.loan) return c.clubId === clubId ? wage : 0
  const part = Math.round((wage * c.loan.share) / 100)
  return clubId === c.clubId ? part : clubId === c.loan.ownerId ? wage - part : 0
}

/** The per-matchday wage bill of a club's contracts and youth agreements, in k (WM-87); a loanee's split with his owner. */
export function wageBillK(world: World, clubId: ClubId): number {
  let bill = 0
  for (const c of clonesOfClub(world, clubId)) bill += wagePartK(c, clubId)
  for (const c of clonesLentBy(world, clubId)) bill += wagePartK(c, clubId)   // every other clone's part is 0
  return bill
}

/**
 * WM-87 after each league matchday, division by division: every club pays its wage bill and receives its media instalment
 * (1/38 of its equal and popularity shares, popularity as it stands), the home club its tickets (WM-101: attendance at the
 * form before the match, rounded to the spectator, Cr 20 each), its sponsor's instalment (WM-239), its commercial instalment
 * (WM-309: the rounded cumulative share at the popularity before the matchday's steps), and 30% of that revenue goes to
 * running costs (WM-102); then each club's points join its form, and its count of consecutive matchdays below 0 moves (WM-90, WM-119).
 */
export function payMatchday(session: Session, matchday: number): { fixture: FixtureIndex; homeId: ClubId; attendance: number }[] {
  const { world } = session
  const gates: { fixture: FixtureIndex; homeId: ClubId; attendance: number }[] = []
  const bills = new Map<ClubId, number>()
  for (const c of Object.values(world.clones)) {
    if (c.clubId === null || !c.contract) continue
    const wage = c.contract.wageK
    if (c.loan) {
      const part = Math.round((wage * c.loan.share) / 100)
      bills.set(c.clubId, (bills.get(c.clubId) ?? 0) + part)
      bills.set(c.loan.ownerId, (bills.get(c.loan.ownerId) ?? 0) + (wage - part))
    } else bills.set(c.clubId, (bills.get(c.clubId) ?? 0) + wage)
  }
  world.seasonState.divisions.forEach((st, division) => {
    const clubIds = world.divisions[division].clubIds
    const total = popularityOf(world, clubIds)
    const { potK, price } = divisionEconomy(world, division)
    const equalK = (potK * WM100.equalPct) / 100 / clubIds.length
    let commercialTotal = 0
    for (const k of clubIds) commercialTotal += popularityWeight(world.clubs[k].popularity)
    const tickets = new Map<ClubId, number>(), points = new Map<ClubId, number>()
    for (const f of schedule(st.positions)) {
      if (f.matchday !== matchday) continue
      const r = st.results[f.index]
      if (!r) throw new Error(`fixture ${f.index} of matchday ${matchday} is not played`)
      const home = world.clubs[f.homeId].finance
      const attendance = matchAttendance(world, f.homeId, f.awayId)
      home.season.attendance += attendance
      home.season.homeMatches++
      gates.push({ fixture: f.index, homeId: f.homeId, attendance })
      tickets.set(f.homeId, Math.round((attendance * price) / CR_PER_K))
      points.set(f.homeId, r.homeGoals > r.awayGoals ? 3 : r.homeGoals === r.awayGoals ? 1 : 0)
      points.set(f.awayId, r.awayGoals > r.homeGoals ? 3 : r.homeGoals === r.awayGoals ? 1 : 0)
    }
    for (const k of clubIds) {
      const f = world.clubs[k].finance, l = f.season
      const equal = instalment(equalK, matchday)
      const popularity = instalment((potK * WM100.popularityPct * world.clubs[k].popularity) / 100 / total, matchday)
      const ticketsK = tickets.get(k) ?? 0
      const sponsor = instalment(world.clubs[k].sponsor.feeK, matchday)   // WM-239
      const commercial = instalment((potK * (WM309.pct / 100) * popularityWeight(world.clubs[k].popularity)) / commercialTotal, matchday)   // WM-309
      const running = Math.round(((equal + popularity + ticketsK + sponsor + commercial) * WM102.pct) / 100)
      const wages = bills.get(k) ?? 0
      l.mediaEqualK += equal
      l.mediaPopularityK += popularity
      l.ticketsK += ticketsK
      l.sponsorK += sponsor
      l.commercialK = (l.commercialK ?? 0) + commercial
      l.runningK += running
      l.wagesK += wages
      f.budgetK += equal + popularity + ticketsK + sponsor + commercial - running - wages
      if (points.has(k)) { f.lastPoints.push(points.get(k)!); if (f.lastPoints.length > WM101.formGames) f.lastPoints.shift() }
      f.negativeMatchdays = f.budgetK < 0 ? f.negativeMatchdays + 1 : 0
    }
  })
  return gates
}

/** A cup revenue of `amountK` on the club's tickets or cups line, 30% of it rounded to running costs (WM-102, WM-133). */
export function earnK(world: World, clubId: ClubId, line: 'ticketsK' | 'cupsK', amountK: number): void {
  const f = world.clubs[clubId].finance, running = Math.round((amountK * WM102.pct) / 100)
  f.season[line] = (f.season[line] ?? 0) + amountK
  f.season.runningK += running
  f.budgetK += amountK - running
}

/**
 * WM-133: a cup match at the home club's ground sells its tickets as a league match does (WM-101: attendance at the home
 * club's form as it stands against the visitor's popularity, rounded to the spectator), at the price of the home club's
 * division (WM-130); the match counts in its attendance and home matches.
 */
export function payCupTickets(world: World, homeId: ClubId, awayId: ClubId): void {
  const home = world.clubs[homeId].finance
  const attendance = matchAttendance(world, homeId, awayId)
  home.season.attendance += attendance
  home.season.homeMatches++
  earnK(world, homeId, 'ticketsK', Math.round((attendance * divisionEconomy(world, divisionOf(world, homeId)).price) / CR_PER_K))
}

/** Each division's final table (WM-35), by DivisionId. */
export const finalTables = (world: World): ClubId[][] => world.divisions.map((_, d) => standings(world, Infinity, d).map((r) => r.clubId))

/**
 * WM-100 on entering the summary: each club's merit share of its division's pot, (n + 1 − position) / (n (n + 1) / 2) of
 * 30%, rounded to the k, 30% of it to running costs (WM-102); one merit-paid event per club, division by division in table
 * order. Then each club expects the season's revenue again (WM-108).
 */
export function payMerit(session: Session, tables: readonly (readonly ClubId[])[] = finalTables(session.world)): EngineEvent[] {
  const { world } = session
  const events: EngineEvent[] = []
  tables.forEach((table, division) => {
    const n = table.length, sum = (n * (n + 1)) / 2, { potK } = divisionEconomy(world, division)
    table.forEach((k, i) => {
      const f = world.clubs[k].finance
      const merit = Math.round((potK * WM100.meritPct * (n - i)) / 100 / sum)
      const running = Math.round((merit * WM102.pct) / 100)
      f.season.mediaMeritK += merit
      f.season.runningK += running
      f.budgetK += merit - running
      f.expectedRevenueK = revenueK(f.season)
      events.push({ type: 'merit-paid', clubId: k, amountK: merit })
    })
  })
  return events
}

/** At the rollover each club's new season ledger opens at its budget. */
export function openLedgers(world: World): void {
  for (const club of Object.values(world.clubs)) club.finance.season = newLedger(club.finance.budgetK)
}

/** WM-108: reserve = 10% of expected revenue. */
export const reserveK = (world: World, clubId: ClubId): number => (WM108.reservePct / 100) * world.clubs[clubId].finance.expectedRevenueK

/** WM-108: annual wage room = 0.68 × expected revenue + 0.15 × max(0, budget − reserve) − 38 × wage bill, in k, on `budgetK` and `wageBillK`. */
export function wageRoomAtK(world: World, clubId: ClubId, budgetK: number, wageBillK: number): number {
  return WM108.wageShare * world.clubs[clubId].finance.expectedRevenueK + WM108.fromBudget * Math.max(0, budgetK - reserveK(world, clubId)) - WM34.matchdays * wageBillK
}

/** WM-108: annual wage room = 0.68 × expected revenue + 0.15 × max(0, budget − reserve) − 38 × wage bill, in k. */
export function wageRoomK(world: World, clubId: ClubId): number {
  const f = world.clubs[clubId].finance
  return wageRoomAtK(world, clubId, f.budgetK, wageBillK(world, clubId))
}

/** A release cost or another one-off payment out of the budget, on the release line (WM-88). */
export function payRelease(world: World, clubId: ClubId, amountK: number): void {
  const f = world.clubs[clubId].finance
  f.season.releaseK += amountK
  f.budgetK -= amountK
}

/** WM-87: a transfer fee leaves the buyer's budget on its feesOut line and reaches the seller's on its feesIn line. */
export function payFee(world: World, buyerId: ClubId, sellerId: ClubId, feeK: number): void {
  const b = world.clubs[buyerId].finance, s = world.clubs[sellerId].finance
  b.season.feesOutK += feeK
  b.budgetK -= feeK
  s.season.feesInK += feeK
  s.budgetK += feeK
}
