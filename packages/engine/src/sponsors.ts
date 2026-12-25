// WM-239: shirt sponsors. Every club holds one contract: a sponsor of the setting (an index the game names), a fee a
// season set by 85% of its division's media pot over its clubs and its popularity against its division's mean, and a last season. The fee
// is paid with the league matchdays (finance.ts, payMatchday); each trophy of the season pays a bonus on entering the
// summary; at the rollover an ended contract, or a club in another division, signs again with its sponsor for three seasons,
// and an entering club draws a sponsor its league's clubs do not hold.
import { clubIdsOf } from './club-index.ts'
import { WM102, WM239 } from './constants.ts'
import { cupWinner } from './cups.ts'
import type { EngineEvent } from './events.ts'
import { divisionEconomy } from './finance.ts'
import { divisionOf, leagueOf } from './fixtures.ts'
import type { ClubId, Season } from './ids.ts'
import { pow } from './math.ts'
import { stream } from './rng.ts'
import { standings } from './standings.ts'
import type { DivisionId, SponsorDeal, World } from './types.ts'

/** WM-239: round(0.18 × 85% of the division's pot over its clubs × (popularity / the division's mean popularity)^2.5) k a season. */
export function sponsorFeeK(world: World, clubId: ClubId): number {
  const d = divisionOf(world, clubId), clubIds = world.divisions[d].clubIds
  const equalK = (divisionEconomy(world, d).potK * WM239.equalPct) / 100 / clubIds.length
  const mean = clubIds.reduce((t, k) => t + world.clubs[k].popularity, 0) / clubIds.length
  return Math.round(WM239.base * equalK * pow(world.clubs[clubId].popularity / mean, WM239.exp))
}

/** WM-239: the sponsor at place ⌊u × n⌋ of the n sponsors no other club of the club's league holds, ascending. */
function drawBrand(world: World, clubId: ClubId, u: number): number {
  const held = new Set<number>()
  for (const k of world.leagues[leagueOf(world, clubId)].clubIds) if (k !== clubId && world.clubs[k]) held.add(world.clubs[k].sponsor.brand)
  const free: number[] = []
  for (let b = 0; b < WM239.brands; b++) if (!held.has(b)) free.push(b)
  return free[Math.floor(u * free.length)]
}

/**
 * WM-239 at world creation: each club, in ascending id, draws its sponsor and its first contract's last season, 1…3, both from
 * stream(seed, 'sponsor', 1, club), at the fee its starting popularity gives.
 */
export function openSponsors(world: World): void {
  const ids = clubIdsOf(world)
  for (const k of ids) {
    const rng = stream(world.seed, 'sponsor', world.season, k)
    const brand = drawBrand(world, k, rng.next())
    world.clubs[k].sponsor = { brand, feeK: sponsorFeeK(world, k), until: world.season + rng.int(0, WM239.firstMax - 1) }
  }
}

/** WM-239: a club that enters the league draws a sponsor from stream(seed, 'sponsor', season, club) for three seasons. */
export function enterSponsor(world: World, clubId: ClubId): EngineEvent {
  const brand = drawBrand(world, clubId, stream(world.seed, 'sponsor', world.season, clubId).next())
  const deal: SponsorDeal = { brand, feeK: sponsorFeeK(world, clubId), until: world.season + WM239.years - 1 }
  world.clubs[clubId].sponsor = deal
  return { type: 'sponsor-signed', clubId, ...deal, renewal: false }
}

/**
 * WM-239 at the rollover, after the moves: each club whose contract ended with the season before, or that plays in another
 * division than in `before`, signs again with its sponsor for three seasons at the fee its popularity gives now; clubs in
 * ascending id. A club absent from `before` entered this rollover and signed already (enterSponsor).
 */
export function renewSponsors(world: World, before: ReadonlyMap<ClubId, { division: DivisionId }>): EngineEvent[] {
  const events: EngineEvent[] = []
  for (const k of clubIdsOf(world)) {
    const was = before.get(k), club = world.clubs[k]
    if (!was || (club.sponsor.until >= world.season && was.division === divisionOf(world, k))) continue
    club.sponsor = { brand: club.sponsor.brand, feeK: sponsorFeeK(world, k), until: (world.season + WM239.years - 1) as Season }
    events.push({ type: 'sponsor-signed', clubId: k, ...club.sponsor, renewal: true })
  }
  return events
}

/**
 * WM-239 on entering the summary, before the merit share: each club pays itself 25% of its fee, rounded to the k, for each trophy
 * of the season (its division's title, a cup won), on the sponsor line, 30% of it to running costs (WM-102).
 */
export function paySponsorBonuses(world: World): EngineEvent[] {
  const trophies = new Map<ClubId, number>()
  const add = (k: ClubId) => trophies.set(k, (trophies.get(k) ?? 0) + 1)
  world.divisions.forEach((_, d) => add(standings(world, Infinity, d)[0].clubId))
  for (const st of world.seasonState.cups ?? []) { const w = cupWinner(st); if (w !== null) add(w) }
  const events: EngineEvent[] = []
  for (const [k, n] of [...trophies].sort((a, b) => a[0] - b[0])) {
    const f = world.clubs[k].finance
    const bonus = n * Math.round((world.clubs[k].sponsor.feeK * WM239.bonusPct) / 100), running = Math.round((bonus * WM102.pct) / 100)
    f.season.sponsorK += bonus
    f.season.runningK += running
    f.budgetK += bonus - running
    events.push({ type: 'sponsor-bonus', clubId: k, amountK: bonus, trophies: n })
  }
  return events
}
