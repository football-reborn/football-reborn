// WM-246: a window day's transfer rumours.
// The newspaper reports the purchase talks AI clubs opened since the day before for notable clones, and adds links with no talks
// behind them, drawn among plausible fits. A rumour is read from the window's market as the paper is read: talks still open
// print, talks that ended before the paper went to press do not, and a purchase already completed prints as a deal. A rumour
// is never withdrawn when its talks fail later. Derived, never stored: reading changes no state, and the links come from
// stream(seed, 'rumour-link', season, window, day), which no other draw reads, so the market, the results and the balance do
// not move.
import { ageOf } from './ageing.ts'
import { feeRoomK } from './ai/market.ts'
import { clubIdsOf } from './club-index.ts'
import { WM39, WM91, WM246 } from './constants.ts'
import { userLeague } from './fixtures.ts'
import type { CloneId, ClubId } from './ids.ts'
import { pendingOf } from './pending.ts'
import { stream, type Rng } from './rng.ts'
import type { Clone, Negotiation, Slot, World } from './types.ts'

/** One rumour: `buyerId` is in talks with, or said to want, `cloneId` of `sellerId`; `talks` tells a report of talks from a link. */
export interface Rumour { cloneId: CloneId; buyerId: ClubId; sellerId: ClubId; talks: boolean }

const byValue = (a: Clone, b: Clone) => b.marketValueK - a.marketValueK || a.id - b.id

/** What one pass over the eligible club clones gives: the notable clones (WM-246) and each club's best market value at each main position. */
interface Survey { notable: Set<CloneId>; best: Map<ClubId, Map<Slot, number>> }

/**
 * WM-246: the clones the newspaper follows: each club of the user's league's `starters` most valuable eligible clones, the world's
 * `top` most valuable club clones, and every clone the user's club opened a purchase of in the market. One pass over the clones,
 * the world's top kept by insertion, so the newspaper query stays a few milliseconds on the four-league world (P6).
 */
function survey(world: World): Survey {
  const league = new Set(world.leagues[userLeague(world)].clubIds)
  const squads = new Map<ClubId, Clone[]>(), top: Clone[] = [], best = new Map<ClubId, Map<Slot, number>>()
  for (const c of Object.values(world.clones)) {
    if (c.clubId === null || ageOf(c, world.season) < WM39.eligibleAge) continue
    if (league.has(c.clubId)) {
      let s = squads.get(c.clubId)
      if (!s) squads.set(c.clubId, (s = []))
      s.push(c)
    }
    if (top.length < WM246.top || byValue(c, top[top.length - 1]) < 0) {
      let i = top.length
      while (i > 0 && byValue(c, top[i - 1]) < 0) i--
      top.splice(i, 0, c)
      if (top.length > WM246.top) top.pop()
    }
    let m = best.get(c.clubId)
    if (!m) best.set(c.clubId, (m = new Map()))
    const was = m.get(c.mainPosition)
    if (was === undefined || was < c.marketValueK) m.set(c.mainPosition, c.marketValueK)
  }
  const notable = new Set<CloneId>()
  for (const s of squads.values()) for (const c of s.sort(byValue).slice(0, WM246.starters)) notable.add(c.id)
  for (const c of top) notable.add(c.id)
  for (const n of world.market?.negotiations ?? []) if (n.kind === 'purchase' && n.buyerId === world.userClubId) notable.add(n.cloneId)
  return { notable, best }
}

/**
 * WM-246: the rumours of the window day the world is on, at most `cap`, the most valuable clone first; none outside the windows.
 * Talks: the first purchase talks of an AI club (not the user's) for a notable clone in the window, opened in the advance into
 * this day (on the deadline day also the deadline's openings) and still open, one a clone, a clone the user's club bid for
 * first, then by value; a purchase already completed is left to the deals. Links: about `linkShare` of the day's rumours, each a notable clone at an AI
 * club, not the user's, not in a pending transfer, with a buyer the stream draws among the AI clubs with a need at his position
 * (none of its eligible clones there worth as much as he is) and the budget for him (WM-108's fee room at least his market value),
 * neither in talks for him in the window. A day with no talks prints no link, so it reads no clone.
 */
export function rumours(world: World): Rumour[] {
  const p = world.phase
  if (p.kind !== 'summer-window' && p.kind !== 'winter-window') return []
  const period = p.kind === 'summer-window' ? 'summer' : 'winter', last = period === 'summer' ? WM91.summer : WM91.winter, day = p.day
  const user = world.userClubId
  const market = world.market?.negotiations ?? []

  // the talks: the window's first purchase talks of each buyer for each clone, opened in the advance into this day and still open
  const first = new Map<string, Negotiation>()
  for (const n of market) {
    if (n.kind !== 'purchase' || n.openedOnMatchday === true) continue
    const key = `${n.buyerId}:${n.cloneId}`, f = first.get(key)
    if (!f || n.openedDay < f.openedDay || (n.openedDay === f.openedDay && n.id < f.id)) first.set(key, n)
  }
  const from = day - 1, to = day === last ? day : day - 1
  const open = [...first.values()]
    .filter((n) => n.buyerId !== user && n.sellerId !== null && n.status === 'open' && n.openedDay >= from && n.openedDay <= to)
  if (!open.length) return []
  const { notable, best } = survey(world)
  const bidByUser = new Set(market.filter((n) => n.kind === 'purchase' && n.buyerId === user).map((n) => n.cloneId))
  const value = (id: CloneId) => world.clones[id]?.marketValueK ?? 0
  const today = open.filter((n) => notable.has(n.cloneId))
    .sort((a, b) => Number(bidByUser.has(b.cloneId)) - Number(bidByUser.has(a.cloneId)) || value(b.cloneId) - value(a.cloneId) || a.id - b.id)
  const talks: Rumour[] = [], named = new Set<CloneId>()
  for (const n of today) {
    if (named.has(n.cloneId)) continue
    named.add(n.cloneId)
    talks.push({ cloneId: n.cloneId, buyerId: n.buyerId, sellerId: n.sellerId!, talks: true })
  }
  if (!talks.length) return []

  // the links' count: about linkShare of the rumours, rounded by the day's draw; the cap shared in the same proportion
  const rng = stream(world.seed, 'rumour-link', world.season, period, day)
  const wanted = Math.floor((talks.length * WM246.linkShare) / (1 - WM246.linkShare) + rng.next())
  const total = Math.min(WM246.cap, talks.length + wanted)
  const linkCount = wanted === 0 ? 0 : Math.round((total * wanted) / (talks.length + wanted))
  const links = linkCount ? drawLinks(world, best, notable, named, linkCount, rng) : []
  return [...talks.slice(0, total - links.length), ...links]
    .sort((a, b) => value(b.cloneId) - value(a.cloneId) || a.cloneId - b.cloneId)
}

/** WM-246: up to `count` links, the candidates shuffled by the day's stream, one a clone, the buyer drawn among the fits. */
function drawLinks(
  world: World, best: ReadonlyMap<ClubId, ReadonlyMap<Slot, number>>, notable: ReadonlySet<CloneId>, named: ReadonlySet<CloneId>, count: number, rng: Rng,
): Rumour[] {
  const user = world.userClubId
  const inTalks = new Set((world.market?.negotiations ?? []).filter((n) => n.kind === 'purchase').map((n) => `${n.buyerId}:${n.cloneId}`))
  // each club's fee room, read once
  const room = new Map<ClubId, number>()
  const roomOf = (k: ClubId) => { let r = room.get(k); if (r === undefined) room.set(k, (r = feeRoomK(world, k))); return r }
  const clubs = clubIdsOf(world).filter((k) => k !== user)
  const candidates = [...notable].sort((a, b) => a - b).map((id) => world.clones[id])
    .filter((c) => c && c.clubId !== null && c.clubId !== user && !named.has(c.id) && !pendingOf(world, c.id))
  rng.shuffle(candidates)
  const out: Rumour[] = []
  for (const c of candidates) {
    if (out.length >= count) break
    const fits = clubs.filter((k) => k !== c.clubId && !inTalks.has(`${k}:${c.id}`) && (best.get(k)?.get(c.mainPosition) ?? 0) < c.marketValueK && roomOf(k) >= c.marketValueK)
    if (fits.length) out.push({ cloneId: c.id, buyerId: fits[rng.int(0, fits.length - 1)], sellerId: c.clubId!, talks: false })
  }
  return out
}
