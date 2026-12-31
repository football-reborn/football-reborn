// The clones an AI club lists for sale, marks as not for sale and lists for loan (WM-95, WM-274), and why the user's own clone cannot be listed.
import { ageOf } from '../ageing.ts'
import { WM15, WM34, WM39, WM41, WM91, WM95, WM108, WM274 } from '../constants.ts'
import { fairWage } from '../contracts.ts'
import type { Derived } from '../derived.ts'
import { matchdayOf } from '../fixtures.ts'
import type { CloneId, ClubId } from '../ids.ts'
import { loansOut } from '../loans.ts'
import { pendingDepartures, pendingOf } from '../pending.ts'
import { slotValue } from '../strength.ts'
import type { Clone, Lineup, Role, World } from '../types.ts'
import { ROLES } from '../world.ts'
import { draftScore } from './draft.ts'
import { freeBudgetK, marketDay, moneyOf, unsettled, type MarketDay } from './market.ts'

/** The median wage of a lineup's 11 starters; none without a lineup. */
function medianWage(world: World, lineup: Lineup | null): number {
  if (!lineup) return Infinity
  const wages = lineup.starters.map((id) => world.clones[id].contract?.wageK ?? 0).sort((a, b) => a - b)
  return wages[Math.floor(wages.length / 2)]
}

/**
 * WM-95, WM-112: the clones AI club `k` lists; the user's club lists the clones the user listed, and the AI rule's too when
 * the harness plays it. The AI rule lists no clone who joined his club this season; the user may list him, and a sale
 * then moves him in the next summer window.
 * WM-95: a club whose free budget carries the part of its wage bill above WM-108's line lists no starter for his wage.
 */
export function transferList(world: World, d: Derived, k: ClubId, day: MarketDay): Set<CloneId> {
  const squad = day.squad(k)
  const arrived = (c: Clone) => c.joinedSeason === world.season
  const out = new Set<CloneId>(squad.filter((c) => c.listed).map((c) => c.id))
  if (!day.isAi(k)) return out
  // WM-312: the clone an AI club named to sell is on its transfer list from the moment the fee is agreed
  for (const n of world.market?.negotiations ?? []) {
    if (n.status === 'open' && n.kind === 'purchase' && n.buyerId === k && n.stage === 'terms' && n.hidden.sellId !== undefined
      && world.clones[n.hidden.sellId]?.clubId === k) out.add(n.hidden.sellId)
  }
  const lineup = day.lineup(k), xi = new Set(lineup?.starters ?? [])
  const f = world.clubs[k].finance, broke = f.budgetK < 0, median = medianWage(world, lineup)
  const heavy = WM34.matchdays * day.bill(k) > WM108.wageShare * f.expectedRevenueK + freeBudgetK(world, k, (WM95.reservePct / 100) * f.expectedRevenueK)
  for (const c of squad) {
    if (arrived(c)) continue
    const wage = c.contract?.wageK ?? 0, old = ageOf(c, world.season) >= WM95.age
    const listed = xi.has(c.id)
      ? (heavy && wage > median) || (broke && old)
      : broke || (old && wage > WM95.overpaid * fairWage(world, d, c.id)) || unsettled(world, c) || wage > median
    if (listed) out.add(c.id)
  }
  if (!broke) {
    for (const r of ROLES) {
      const same = squad.filter((c) => c.role === r)
      if (same.length <= WM15.quota[r]) continue
      same.sort((a, b) => draftScore(world, d, a.id) - draftScore(world, d, b.id) || a.id - b.id)
      for (const c of same.slice(0, same.length - WM15.quota[r])) if (!xi.has(c.id) && !arrived(c)) out.add(c.id)
    }
  }
  return out
}

/**
 * WM-95: the clones AI club `k` marks Not for sale: of its `aiMarks` best
 * eligible clones aged `aiMarkAge` or less, by slot value in their main position, those it has no reason to part with: under a
 * professional contract beyond the season (or a renewal agreed), not on loan, not joined this season, not on its transfer or loan
 * list, not unsettled and with no transfer agreed; the next best takes no place left. A club whose WM-94 money factor is below 1 (a
 * sale order, a budget below 0, a heavy wage bill) marks none. Read from the world: nothing is stored and nothing is drawn.
 */
export function markedBy(world: World, d: Derived, k: ClubId, day: MarketDay): Set<CloneId> {
  const out = new Set<CloneId>()
  if (moneyOf(world, k, day) < 1) return out
  const level = (c: Clone) => slotValue(d, c.id, c.mainPosition)
  const best = day.squad(k).filter((c) => ageOf(c, world.season) <= WM95.aiMarkAge)
    .sort((a, b) => level(b) - level(a) || a.id - b.id).slice(0, WM95.aiMarks)
  for (const c of best) {
    const ends = !c.contract || c.contract.academy || (c.contract.untilSeason <= world.season && c.contract.renewalWageK === undefined)
    if (ends || c.loan || c.joinedSeason === world.season || unsettled(world, c) || pendingOf(world, c.id)) continue
    if (!day.listed(c) && !day.loanList(k).has(c.id)) out.add(c.id)
  }
  return out
}

/**
 * WM-274: the part of club `k`'s loan list that does not change within a day: its eligible non-starters, not on loan, not
 * lent already this season and under contract, whose loan keeps the club at 22 eligible clones and every WM-41 role minimum: a clone
 * aged WM-274's `youngTo` or under on any contract or youth agreement, his contract's last season included, or one older under a
 * professional contract beyond the season, of a role above WM-15's quota or unused (not a lineup slot's bench cover unless
 * WM-274's `unusedCovers`). The open talks and pending transfers are checked at the call.
 */
export function loanList(world: World, d: Derived, k: ClubId, day: MarketDay): Set<CloneId> {
  const squad = day.squad(k), xi = new Set(day.lineup(k)?.starters ?? []), fit: Clone[] = []
  const roleCount = (r: Role) => squad.filter((c) => c.role === r).length
  // releaseKeepsSquad for a clone of this squad, its counts read once for them all 
  const leaving = new Set(pendingDepartures(world, k).map((p) => p.cloneId))
  const staying = squad.filter((c) => c.clubId === k && !leaving.has(c.id))
  const keeps = (c: Clone): boolean => {
    const own = leaving.has(c.id) ? 0 : 1
    return staying.length - own >= WM41.min && staying.filter((x) => x.role === c.role).length - own >= WM41.roleMin[c.role]
  }
  for (const c of squad) {
    if (xi.has(c.id) || c.loan || c.lentSeason === world.season || !c.contract) continue
    const age = ageOf(c, world.season)
    if (age > WM274.youngTo) {
      if (c.contract.academy || c.contract.untilSeason <= world.season) continue
      const surplus = roleCount(c.role) > WM15.quota[c.role]
      const unused = WM274.unusedCovers || !(day.covers(k)?.has(c.id) ?? false)
      if (!surplus && !unused) continue
    }
    if (keeps(c)) fit.push(c)
  }
  // the strongest in their main position, ties to the lower id, as many as `listMax` leaves beside the clones it has lent
  const value = new Map(fit.map((c) => [c.id, slotValue(d, c.id, c.mainPosition)]))
  fit.sort((a, b) => value.get(b.id)! - value.get(a.id)! || a.id - b.id)
  return new Set(fit.slice(0, Math.max(0, WM274.listMax - loansOut(world, k).length)).map((c) => c.id))
}

/**
 * WM-95: why the user may not list or unlist clone `c`: another club's clone or a free agent (`not-your-clone`), a clone
 * under WM-39's eligible age or on a youth agreement (`academy`), a clone on loan (`on-loan`, WM-271); null when the user may, a clone who
 * joined his club this season included.
 */
export function listingRefusal(world: World, user: ClubId, c: Clone): 'not-your-clone' | 'academy' | 'on-loan' | null {
  if (c.clubId !== user) return 'not-your-clone'
  if (ageOf(c, world.season) < WM39.eligibleAge || c.contract?.academy) return 'academy'
  return c.loan ? 'on-loan' : null
}

/**
 * WM-271, WM-274: why the user may not list or unlist clone `c` for loan: as listingRefusal, but `academy` reads his age
 * alone, so a clone on a youth agreement may be listed (WM-270).
 */
export function loanListingRefusal(world: World, user: ClubId, c: Clone): 'not-your-clone' | 'academy' | 'on-loan' | 'lent-this-season' | null {
  if (c.clubId !== user) return 'not-your-clone'
  if (ageOf(c, world.season) < WM39.eligibleAge) return 'academy'
  if (c.loan) return 'on-loan'
  return c.lentSeason === world.season ? 'lent-this-season' : null
}

/**
 * WM-92, WM-253: on the matchdays after the winter window a clone in the last season of a professional contract, not on
 * loan, is not bought: a deal agreed then would move him next summer, when he leaves his club for nothing, so a club signs him on
 * a pre-contract. A renewal agreed has already moved his last season.
 */
export const freeInSummer = (world: World, c: Clone): boolean =>
  (matchdayOf(world.phase) ?? 0) > WM91.winterAfterMatchday && c.clubId !== null && !c.loan
  && c.contract !== null && !c.contract.academy && c.contract.untilSeason === world.season

/** WM-95: whether club clone `cloneId` is on its club's transfer list (the user's: listed by the user). */
export const isListed = (world: World, d: Derived, cloneId: CloneId, day: MarketDay = marketDay(world, d)): boolean => day.listed(world.clones[cloneId])
