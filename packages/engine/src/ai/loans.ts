// The loan market (WM-272, WM-273, WM-274): the owner's chance of saying yes to a borrower's share of the wage and its
// counter, the clone's score of the loan and the chance a club gives that he joins, and the AI clubs' loan lists. Nothing here
// draws: a negotiation's owner draw comes from its own 'loan-answer' stream (negotiation.ts); every choice is a pure function of
// the world, and every tie goes to the lower share or clone id.
import { ageOf } from '../ageing.ts'
import { clubIdsOf } from '../club-index.ts'
import { WM15, WM18, WM34, WM39, WM41, WM92, WM97, WM108, WM109, WM270, WM272, WM273, WM275 } from '../constants.ts'
import { ambitionZ, endLoanKeepsSquad } from '../contracts.ts'
import type { Derived } from '../derived.ts'
import type { CloneId, ClubId } from '../ids.ts'
import { exp, sqrt } from '../math.ts'
import { pendingArrivals, pendingDepartures, pendingOf, pendingTransfers, placesTaken } from '../pending.ts'
import { SLOT_INDEX } from '../positions.ts'
import { slotValue, slotValues } from '../strength.ts'
import type { Clone, Lineup, LoanShare, Negotiation, Role, Slot, World } from '../types.ts'
import { endLoanCostK, loansOut } from '../loans.ts'
import { ROLES } from '../world.ts'
import { aiPlan, loanParts, moveParts, phi, type LoanPool, type MarketDay, type Scan, talksAllow } from './market.ts'
import { idleOf } from './market-score.ts'

/**
 * WM-272: the owner's chance that it agrees to the borrower's offer of `share` of the wage, for clone `c` at its owner
 * `c.clubId`: L = base + place + age + share + listed + money and p = 1 / (1 + exp(−L)). Place is −3.5 for a starter of the
 * owner's current auto-lineup, −1.0 for a lineup slot's bench cover and 0 otherwise, and 0 for a clone on the owner's loan list
 * (`listed`), whom his club does not count on (for every club alike); age is +0.8 at 21 or under and +0.4 at
 * 22–23; the share term is 0.6 × (share − 50) / 25; listed is +1.0 on the owner's loan list; the money term, 0.4 × the same
 * step, applies when the owner's budget is below 0 or 38 × its wage bill exceeds WM-108's wage share of its expected revenue.
 */
export function ownerYes(world: World, day: MarketDay, c: Clone, share: LoanShare, listed: boolean): number {
  const owner = c.clubId!
  const starter = day.lineup(owner)?.starters.includes(c.id) ?? false
  const place = listed ? 0 : starter ? WM272.starter : day.covers(owner)?.has(c.id) ? WM272.cover : 0
  const age = ageOf(c, world.season)
  const ageTerm = age <= WM272.youngTo ? WM272.ageYoung : age <= WM272.midTo ? WM272.ageMid : 0
  const step = (share - WM272.shareMid) / WM272.shareStep
  const f = world.clubs[owner].finance
  const broke = f.budgetK < 0 || WM34.matchdays * day.bill(owner) > WM108.wageShare * f.expectedRevenueK
  const L = WM272.base + place + ageTerm + WM272.share * step + (listed ? WM272.listed : 0) + (broke ? WM272.money * step : 0)
  return 1 / (1 + exp(-L))
}

/** WM-272: the lowest share above `offer` whose ownerYes is at least the counter bar, or null when none is. */
export function loanCounter(world: World, day: MarketDay, c: Clone, offer: LoanShare, listed: boolean): LoanShare | null {
  for (const share of WM270.shares) if (share > offer && ownerYes(world, day, c, share, listed) >= WM272.counterBar) return share
  return null
}

/**
 * WM-273, DEC-137, WM-97: a loan's level for clone `c` at his owner going to club `k`, with z(ambition) `z`: WM-97's weight ×
 * clamp(1 + z, 0, 2) × WM-273's `levelW` × (k's popularity − his owner's) / WM-97's `levelPer`, at every age, with no λ or tier
 * part; when negative it is multiplied by 1 − WM-97's `idle.level` × `idle` (his own idle, unless given); 0 for a clone with
 * no club.
 */
export function loanLevel(world: World, k: ClubId, c: Clone, z: number, idle = idleOf(world, c)): number {
  if (c.clubId === null) return 0
  const amb = WM97.weight * Math.min(2, Math.max(0, 1 + z))
  const level = (amb * WM273.levelW * (world.clubs[k].popularity - world.clubs[c.clubId].popularity)) / WM97.levelPer
  return level < 0 ? level * (1 - WM97.idle.level * idle) : level
}

/**
 * WM-273: the clone's score of a loan to club `k`, WM-97's place and past with the loan's own level (`loanLevel`) and
 * no wage term, S = place + level + past + move + taste
 * (the move term WM-97's, the taste from the season draw and the talks draw), and the main reason against it: the most negative
 * of place, level and taste ('stay' for the taste and when none is negative). `listed`, a clone on his own club's loan list
 * reads his place there as 0, neither starter nor bench cover, and reads idle 1 in the level (WM-97).
 */
export function loanScore(
  world: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, season: number, talks: number, listed: boolean,
): { score: number; reason: 'place' | 'level' | 'stay' } {
  const z = ambitionZ(c)
  const p = moveParts(world, d, day, k, c, z, listed ? 0 : undefined)
  const level = loanLevel(world, k, c, z, listed ? 1 : idleOf(world, c))
  const taste = WM97.tasteSeason * season + WM97.tasteTalks * talks
  let reason: 'place' | 'level' | 'stay' = 'stay', worst = Math.min(0, taste)
  for (const [r, v] of [['place', p.place], ['level', level]] as const) if (v < worst) { worst = v; reason = r }
  return { score: p.place + level + p.past + WM97.move + taste, reason }
}

/**
 * WM-273: the chance club `k` gives that clone `c` joins on loan, Φ((place + level + past − 0.25 + 0.5) / σ) at z = 0 with
 * no taste, σ the spread of the two tastes as WM-273's stated rates read it (0.5 and 0.3); `listed` as in loanScore, idle 1 in the level included.
 */
export function loanJoinChance(world: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, listed: boolean): number {
  const p = loanParts(world, d, day, k, c, listed ? 0 : undefined)
  const sd = sqrt(WM97.tasteSeason * WM97.tasteSeason + WM97.tasteTalks * WM97.tasteTalks)
  return phi((p.place + loanLevel(world, k, c, 0, listed ? 1 : idleOf(world, c)) + p.past + WM97.move - WM273.refuseBelow) / sd)
}

/**
 * WM-274: club `k`'s loan list, filtered at the call: the cached eligible non-starters (MarketDay.loanList) with no pending
 * transfer (WM-245), whose open negotiations, if any, are clubs' loans, purchases and pre-contracts with none agreed and waiting (WM-92).
 */
export function aiLoanList(world: World, k: ClubId, day: MarketDay): Set<CloneId> {
  const closed = new Set((world.market?.negotiations ?? [])
    .filter((n) => n.status === 'open' && ((n.kind !== 'loan' && n.kind !== 'purchase' && n.kind !== 'pre-contract') || n.waiting)).map((n) => n.cloneId))
  const out = new Set<CloneId>()
  for (const id of day.loanList(k)) if (!closed.has(id) && pendingOf(world, id) === undefined) out.add(id)
  return out
}

/**
 * WM-274: whether clone `c` is on his club's loan list: an AI club's derived list, or the user's own listing.
 */
export function onLoanList(world: World, day: MarketDay, c: Clone): boolean {
  if (c.clubId === null) return false
  return day.isAi(c.clubId) ? aiLoanList(world, c.clubId, day).has(c.id) : c.loanListed === true
}

/**
 * WM-274: whether the screens show clone `c` for loan: his club's loan list with the clones in open talks kept, so a clone
 * the user asks for stays in the Market's list and keeps his mark until a deal is agreed.
 */
export function shownForLoan(world: World, day: MarketDay, c: Clone): boolean {
  if (c.clubId === null) return false
  return day.isAi(c.clubId) ? day.loanList(c.clubId).has(c.id) && pendingOf(world, c.id) === undefined : c.loanListed === true
}

/**
 * WM-275: AI club `k`'s loan opening of the day, or null: it holds fewer than WM-92's 3 open non-renewal talks and fewer
 * than WM-41's 32 eligible clones with its pending arrivals and loans out, and has a lineup. Its candidates are clones at another
 * club on that club's loan list (WM-274), whose open talks let one more loan open (talksAllow), with no pending
 * transfer, not in a loan negotiation with `k` that ended in this window, and asked for by fewer than `WM275.askMax` AI clubs in it
 *. Need (1) is a starter: over the two weakest starters of the day's lineup by slot value (ties to the lower id),
 * a candidate whose slot value in that starter's slot is at least WM-109's `gainMin` above the starter's and whose chance of
 * joining (WM-273) is at least `WM275.joinStarter`. Need (2), only when need (1) has no pick, is bench cover: a candidate at most
 * a slot's starter and at least `gainMin` above the slot's bench cover, with chance of joining at least `WM275.joinCover`. Need
 * (3), only when needs (1) and (2) have no pick, is depth: a candidate of a role of which the club holds fewer clones than
 * WM-15's quota, counting its eligible clones, loans out, pending arrivals and clones of its open talks other than pre-contracts,
 * less its pending departures, with chance of joining at least `WM275.joinCover`. Need (4), with no other pick, is a young reserve
 * (reservePick). In need (1) and (2) the largest gain wins, in
 * need (3) the highest slot value in his main position, ties to the lower clone id, among candidates for whom a share fits: the lowest of WM-270's
 * shares (only 0 below a budget of 0) whose owner's yes (WM-272, listed, no draw) is at least `WM275.ownerBar` and whose part ×
 * 38 fits `aiPlan(world, k, day).wageRoomK`.
 */
export type LoanPickResult = { cloneId: CloneId; share: LoanShare; need: { kind: 'loan'; starterId: CloneId | null; role?: Role } }

/**
 * WM-274, WM-275: a probe of one club's loan pick with clone `only` as the one candidate, whatever the lists and talks
 * say, and without the open-talks gate; `ignore` lets every share fit (share 0) or lets the join chance and the share both pass.
 */
export interface LoanProbe { only: Clone; ignore?: 'share' | 'join' }

interface LoanSetup {
  mine: readonly Negotiation[]
  squad: readonly Clone[]
  /** The club's clones lent out, read once. */
  lent: readonly Clone[]
  lineup: Lineup
  pool: LoanPool
  /** Whether a clone of the pool is a candidate of the club. */
  candidate: (x: Clone) => boolean
  /** The AI clubs that asked for a clone on loan in this window. */
  asked: ReadonlyMap<CloneId, number>
  joinOf: (x: Clone) => number
  shareOf: (x: Clone) => LoanShare | undefined
}

/**
 * the clones on the clubs' loan lists (WM-274) with no pending transfer, for every borrower of the scan: ascending id, read
 * again only after a move or a new pending transfer. The talks are checked at the call (loanSetup).
 */
function loanPool(world: World, day: MarketDay, scan: Scan): LoanPool {
  const moves = day.moves(), pending = pendingTransfers(world).length
  if (scan.loans && scan.loans.moves === moves && scan.loans.pending === pending) return scan.loans
  const cs: Clone[] = [], waiting = new Set(pendingTransfers(world).map((p) => p.cloneId))
  const add = (x: Clone): void => { if (x.clubId !== null && !x.loan && !waiting.has(x.id)) cs.push(x) }
  // read from the clubs' lists, which are short, and not from every clone of the world
  for (const club of clubIdsOf(world)) {
    if (!day.isAi(club)) { for (const x of day.squad(club)) if (x.loanListed === true) add(x) }
    else for (const id of day.loanList(club)) add(world.clones[id])
  }
  cs.sort((a, b) => a.id - b.id)
  return (scan.loans = { moves, pending, cs, cols: new Map() })
}

/** the pool's slot values at slot index `j`, aligned with its clones. */
function poolCol(d: Derived, pool: LoanPool, j: number): Float64Array {
  let col = pool.cols.get(j)
  if (!col) pool.cols.set(j, (col = Float64Array.from(pool.cs, (c) => slotValues(d, c.id)[j])))
  return col
}

/** One pool clone that passes a need's slot test: its index in the pool, and what it is ranked by. */
interface Ranked { i: number; gain: number }
/** The largest gain first, ties to the lower clone id, the pool's order. */
const largest = (a: Ranked, b: Ranked): number => b.gain - a.gain || a.i - b.i

/** WM-275: the gates, candidates, join chance and share that loanPick and loanDepthPick share. A probe reads one candidate. */
function loanSetup(world: World, d: Derived, day: MarketDay, k: ClubId, scan: Scan, probe?: LoanProbe): LoanSetup | null {
  const mine = scan.open.get(k) ?? [], squad = day.squad(k)
  if (probe === undefined && mine.length >= WM92.maxOpen) return null
  if (squad.filter((c) => c.loan).length + mine.filter((n) => n.kind === 'loan').length >= WM275.loaneesMax) return null
  const lent = loansOut(world, k)
  if (placesTaken(world, k, squad.length) + mine.length >= WM41.max) return null
  const lineup = day.lineup(k)
  if (!lineup) return null
  const room = aiPlan(world, k, day).wageRoomK
  if (room < 0 && probe?.ignore === undefined) return null   // no share fits, not even 0
  // the candidates, read once: a clone at another club on that club's loan list, open to one more loan talk, asked for by fewer than
  // askMax AI clubs, with no pending transfer and not in a loan negotiation with k that ended in this window
  const asked = new Map<CloneId, number>(), ended = new Set<CloneId>()
  for (const n of world.market?.negotiations ?? []) if (n.kind === 'loan') {
    if (day.isAi(n.buyerId)) asked.set(n.cloneId, (asked.get(n.cloneId) ?? 0) + 1)
    if (n.buyerId === k && n.status !== 'open') ended.add(n.cloneId)
  }
  const pool: LoanPool = probe === undefined ? loanPool(world, day, scan) : { moves: 0, pending: 0, cs: [probe.only], cols: new Map() }
  const candidate = (x: Clone): boolean => probe !== undefined || (x.clubId !== k && (asked.get(x.id) ?? 0) < WM275.askMax
    && talksAllow(scan.bids.get(x.id) ?? [], k, 'loan', false, day.isAi) && !scan.pending.has(x.id) && !ended.has(x.id))
  // join chance and share are computed only for a candidate that qualifies, and once each
  const joins = new Map<CloneId, number>(), sharesOf = new Map<CloneId, LoanShare | null>()
  const joinOf = (x: Clone): number => {
    if (probe?.ignore === 'join') return 1
    let j = joins.get(x.id)
    if (j === undefined) joins.set(x.id, (j = loanJoinChance(world, d, day, k, x, true)))   // every candidate is on his club's loan list
    return j
  }
  const shares: readonly LoanShare[] = world.clubs[k].finance.budgetK < 0 ? [0] : WM270.shares
  const shareOf = (x: Clone): LoanShare | undefined => {
    if (probe?.ignore === 'share' || probe?.ignore === 'join') return 0
    if (sharesOf.has(x.id)) return sharesOf.get(x.id) ?? undefined
    const wage = x.contract?.wageK ?? 0
    let found: LoanShare | null = null
    for (const share of shares) {
      if (WM34.matchdays * Math.round((wage * share) / 100) > room) continue
      if (ownerYes(world, day, x, share, true) >= WM275.ownerBar) { found = share; break }
    }
    sharesOf.set(x.id, found)
    return found ?? undefined
  }
  return { mine, squad, lent, lineup, pool, candidate, asked, joinOf, shareOf }
}

/** the first of `ranked`, the largest gain first, who is a candidate, joins with a chance of `bar` or more and fits a share; null without one. */
function firstOf(base: LoanSetup, ranked: Ranked[], bar: number): { i: number; x: Clone; share: LoanShare } | null {
  for (const { i } of ranked.sort(largest)) {
    const x = base.pool.cs[i]
    if (!base.candidate(x) || base.joinOf(x) < bar) continue
    const share = base.shareOf(x)
    if (share !== undefined) return { i, x, share }
  }
  return null
}

/** WM-275: AI club `k`'s need (4) loan pick, a young reserve, or null: the one a club may add to a day's purchase. */
export function loanReservePick(world: World, d: Derived, day: MarketDay, k: ClubId, scan: Scan): LoanPickResult | null {
  const base = loanSetup(world, d, day, k, scan)
  return base === null ? null : reservePick(world, d, base)
}

/** WM-275: need (3) depth from a loanSetup's candidates: a short role, join chance and share, highest slot value in his main position. */
function depthPick(world: World, d: Derived, k: ClubId, base: LoanSetup): LoanPickResult | null {
  if (base.pool.cs.length === 0) return null
  const { mine, squad, lent, pool } = base
  const count = (r: Role): number => {
    let n = 0
    for (const c of squad) if (c.role === r) n++
    for (const c of lent) if (c.role === r) n++
    for (const p of pendingArrivals(world, k)) if (world.clones[p.cloneId]?.role === r) n++
    for (const t of mine) if (t.kind !== 'pre-contract' && world.clones[t.cloneId]?.role === r) n++
    for (const p of pendingDepartures(world, k)) if (world.clones[p.cloneId]?.role === r) n--
    return n
  }
  const short = new Set<Role>()
  for (const r of ROLES) if (count(r) < WM15.quota[r]) short.add(r)
  if (short.size === 0) return null
  const ranked: Ranked[] = []
  pool.cs.forEach((x, i) => { if (short.has(x.role)) ranked.push({ i, gain: slotValue(d, x.id, x.mainPosition) }) })
  const pick = firstOf(base, ranked, WM275.joinCover)
  return pick && { cloneId: pick.x.id, share: pick.share, need: { kind: 'loan', starterId: null, role: pick.x.role } }
}

/** WM-275: AI club `k`'s need (3) depth loan pick, or null. */
export function loanDepthPick(world: World, d: Derived, day: MarketDay, k: ClubId, scan: Scan): LoanPickResult | null {
  const base = loanSetup(world, d, day, k, scan)
  return base === null ? null : depthPick(world, d, k, base)
}

export function loanPick(world: World, d: Derived, day: MarketDay, k: ClubId, scan: Scan, probe?: LoanProbe): LoanPickResult | null {
  const base = loanSetup(world, d, day, k, scan, probe)
  if (base === null || base.pool.cs.length === 0) return null
  const { lineup, pool } = base, n = pool.cs.length
  const slots = WM18.formations[lineup.formation]
  // need (1): a starter: the two weakest starters by slot value, ties to the lower id
  const weak = lineup.starters.map((id, i) => ({ id, slot: slots[i], v: slotValue(d, id, slots[i]) }))
    .sort((a, b) => a.v - b.v || a.id - b.id).slice(0, WM109.weakest)
  // each clone's largest gain over them, ties to the weaker starter, and whose slot gives it (from the pool's columns)
  const gains = new Float64Array(n).fill(-Infinity), over = new Uint8Array(n)
  weak.forEach((s, w) => {
    const col = poolCol(d, pool, SLOT_INDEX[s.slot])
    for (let i = 0; i < n; i++) if (col[i] - s.v > gains[i]) { gains[i] = col[i] - s.v; over[i] = w }
  })
  const atLeast = (): Ranked[] => {
    const ranked: Ranked[] = []
    for (let i = 0; i < n; i++) if (gains[i] >= WM109.gainMin) ranked.push({ i, gain: gains[i] })
    return ranked
  }
  const pick = firstOf(base, atLeast(), WM275.joinStarter)
  if (pick) return { cloneId: pick.x.id, share: pick.share, need: { kind: 'loan', starterId: weak[over[pick.i]].id } }
  // need (2): bench cover: above a slot's bench cover and at most that slot's starter
  const cover = day.coverValues(k)!
  gains.fill(-Infinity)
  slots.forEach((slot, s) => {
    const col = poolCol(d, pool, SLOT_INDEX[slot]), held = slotValue(d, lineup.starters[s], slot), least = cover[s]
    for (let i = 0; i < n; i++) if (col[i] <= held && col[i] - least > gains[i]) gains[i] = col[i] - least
  })
  const covers = firstOf(base, atLeast(), WM275.joinCover)
  if (covers) return { cloneId: covers.x.id, share: covers.share, need: { kind: 'loan', starterId: null } }
  return depthPick(world, d, k, base) ?? reservePick(world, d, base)
}

/**
 * WM-275: need (4) a reserve: a candidate aged `WM275.reserveTo` or under better in his main position than every non-starter
 * of his role. The clone the fewest clubs have asked for comes first, then the one nearest to the club's best non-starter of his
 * role, ties to the lower id.
 */
function reservePick(world: World, d: Derived, base: LoanSetup): LoanPickResult | null {
  const { squad, lineup, pool, candidate, asked, joinOf, shareOf } = base
  const xi = new Set(lineup.starters), held = new Map<Slot, number>()
  // the club's best non-starter of the role by slot value in the clone's main position, -Infinity without one, read once a position
  const bestReserve = (x: Clone): number => {
    let v = held.get(x.mainPosition)
    if (v === undefined) {
      v = -Infinity
      for (const c of squad) if (c.role === x.role && !xi.has(c.id)) v = Math.max(v, slotValue(d, c.id, x.mainPosition))
      held.set(x.mainPosition, v)
    }
    return v
  }
  const rows: { x: Clone; n: number; gap: number }[] = []
  for (const [i, x] of pool.cs.entries()) {
    if (ageOf(x, world.season) > WM275.reserveTo) continue
    const v = poolCol(d, pool, SLOT_INDEX[x.mainPosition])[i], best = bestReserve(x)
    if (v > best) rows.push({ x, n: asked.get(x.id) ?? 0, gap: best === -Infinity ? 0 : v - best })
  }
  rows.sort((a, b) => a.n - b.n || a.gap - b.gap || a.x.id - b.x.id)
  for (const { x } of rows) {
    if (!candidate(x) || joinOf(x) < WM275.joinReserve) continue
    const share = shareOf(x)
    if (share !== undefined) return { cloneId: x.id, share, need: { kind: 'loan', starterId: null } }
  }
  return null
}


/**
 * WM-270: whether AI borrower `k` ends `c`'s loan on the winter window's first day: `k` is an AI club with a lineup,
 * `c` is on loan at `k` and is neither a starter nor a slot's bench cover, the borrower keeps its WM-41 minimums once he goes
 * (or he is under the eligible age), the payment is within `k`'s budget, and `k` has no open or agreed purchase of him.
 */
export function aiEndsLoan(world: World, k: ClubId, c: Clone, day: MarketDay): boolean {
  if (!day.isAi(k) || !c.loan || c.clubId !== k) return false
  const lineup = day.lineup(k)
  if (!lineup || lineup.starters.includes(c.id) || (day.covers(k)?.has(c.id) ?? false)) return false
  if (ageOf(c, world.season) >= WM39.eligibleAge && !endLoanKeepsSquad(world, c)) return false
  const costK = endLoanCostK(world, c)
  if (costK > 0 && costK > world.clubs[k].finance.budgetK) return false
  if ((world.market?.negotiations ?? []).some((n) => n.kind === 'purchase' && n.status === 'open' && n.buyerId === k && n.cloneId === c.id)) return false
  if (pendingTransfers(world).some((p) => p.buyerId === k && p.cloneId === c.id)) return false
  return true
}
