// Contracts (WM-83…WM-86, WM-88, WM-89, WM-96; runtime-design §9.11): the fair wage and a clone's demand, the season-1
// contracts and the academy's youth agreements, expiry at the rollover and the release cost. A contract's `untilSeason` is
// the last season it covers; a new one for `years` seasons signed in season s runs to s + years − 1.
import { clonesOfClub, clubsChanged } from './club-index.ts'
import { ageOf } from './ageing.ts'
import { ATTR_INDEX } from './attrs.ts'
import { cloneZ } from './clone.ts'
import { WM34, WM39, WM40, WM41, WM84, WM85, WM86, WM88, WM91, WM96 } from './constants.ts'
import type { Derived } from './derived.ts'
import type { EngineEvent } from './events.ts'
import { payRelease, wageRoomK } from './finance.ts'
import type { CloneId, ClubId } from './ids.ts'
import { clamp, pow } from './math.ts'
import { ownerOf, pendingOf, pendingTransfers } from './pending.ts'
import { popularityFactor, signingGain } from './popularity.ts'
import { roleFactor } from './positions.ts'
import { stream } from './rng.ts'
import { setClub, signClone } from './shirts.ts'
import { slotValue } from './strength.ts'
import type { Clone, Contract, PendingTransfer, Session, TransferNews, World } from './types.ts'


/** WM-84: the fair wage at slot value `sv`, max(100, 625 × role × (sv / 150)^7) k a season / 38, in k per matchday, unrounded; role 1 is a forward's. */
export const fairWageOf = (sv: number, role = 1): number => Math.max(WM84.minSeason, WM84.base * role * pow(sv / WM84.ref, WM84.exp)) / WM34.matchdays

/** WM-84: a clone's fair wage, from its current slot value in its main position and that position's line, k per matchday, unrounded. */
export function fairWage(world: World, d: Derived, cloneId: CloneId): number {
  const c = world.clones[cloneId]
  return fairWageOf(slotValue(d, cloneId, c.mainPosition), roleFactor(c))
}

/** WM-96: the length a clone asks for at `age`: 4 seasons up to 25, 3 at 26–30, 2 at 31–32, 1 from 33. */
export const preferredYears = (age: number): number => WM96.prefer.find((p) => age <= p.toAge)?.years ?? WM96.preferOld

/** WM-96: z(ambition) from the clone's own potential on the clones' scale; the clone's own answers read it (WM-97, WM-10). */
export const ambitionZ = (c: Clone): number => cloneZ(c.potential[ATTR_INDEX.ambition], WM96.ambMean, WM96.ambSd)

/** WM-96: the factor of the years on a veteran's demand: 1 up to 31, 5% less for each year past it, never under 0.3 (from 45). */
export const veteranFactor = (age: number): number => Math.max(WM96.oldFloor, 1 - WM96.oldPer * Math.max(0, age - WM96.oldAfter))

/**
 * WM-96: the wage a clone asks for, round(max(3, fairWage × clamp(1 + 0.15 × z(ambition), 0.8, 1.25) × free × old)) k per
 * matchday, the same at every club, and its preferred length; `free` = max(0.7, 1 − 0.15 × unsigned seasons) for a free agent,
 * `old` his veteranFactor.
 */
export function demand(world: World, d: Derived, cloneId: CloneId): { wageK: number; years: number } {
  const c = world.clones[cloneId]
  const z = ambitionZ(c), age = ageOf(c, world.season)
  const free = c.clubId === null ? Math.max(WM96.freeFloor, 1 - WM96.freePer * c.freeSeasons) : 1
  const wageK = Math.round(Math.max(WM96.min, fairWage(world, d, cloneId) * clamp(1 + WM96.ambPerZ * z, WM96.lo, WM96.hi) * free * veteranFactor(age) * popularityFactor(c.popularity)))   // WM-244
  return { wageK, years: preferredYears(age) }
}

/** A contract at the clone's demand for its preferred length from the current season (WM-42, WM-90, WM-128). */
export function contractAtDemand(world: World, d: Derived, cloneId: CloneId): Contract {
  const { wageK, years } = demand(world, d, cloneId)
  return { wageK, untilSeason: world.season + years - 1, academy: false }
}

/** WM-86: the youth agreement, 1k per matchday until the end of the season in which the clone turns 18. */
export const academyContract = (world: World, cloneId: CloneId): Contract =>
  ({ wageK: WM86.wage, untilSeason: world.clones[cloneId].birthSeason + WM86.toAge, academy: true })

/** WM-85: a season-1 contract's length, one int of stream(seed, 'contract', cloneId) in its age band. */
export function seasonOneYears(world: World, c: Clone): number {
  const age = ageOf(c, world.season)
  const band = age <= WM85.young.toAge ? WM85.young : age <= WM85.prime.toAge ? WM85.prime : WM85.old
  return stream(world.seed, 'contract', c.id).int(band.min, band.max)
}

/**
 * WM-85, WM-86 at the end of the season-1 draft: every eligible clone at a club signs at its demand for its WM-85 length,
 * every academy clone holds its youth agreement; free agents hold none. Then each club whose wage bill leaves a negative
 * WM-108 wage room scales its senior wages by one factor f = (wage room before the contracts − 38 × its youth bill) / (38 ×
 * its senior bill), each wage floor(wage × f) and at least WM-96's 3k, so its room is about 0.
 */
export function seasonOneContracts(world: World, d: Derived): void {
  for (const c of Object.values(world.clones)) {
    if (c.clubId === null) continue
    c.contract = ageOf(c, world.season) <= WM39.to
      ? academyContract(world, c.id)
      : { wageK: demand(world, d, c.id).wageK, untilSeason: world.season + seasonOneYears(world, c) - 1, academy: false }
  }
  const senior = new Map<ClubId, Contract[]>(), youth = new Map<ClubId, number>()
  for (const c of Object.values(world.clones)) {
    if (c.clubId === null || !c.contract) continue
    if (c.contract.academy) youth.set(c.clubId, (youth.get(c.clubId) ?? 0) + c.contract.wageK)
    else senior.set(c.clubId, [...(senior.get(c.clubId) ?? []), c.contract])
  }
  for (const [k, contracts] of senior) scaleToRoom(world, k, contracts)
}

/**
 * WM-85, WM-128: when club `k`'s WM-108 wage room is negative, its senior `contracts` scale by one factor
 * f = (room + 38 × S) / (38 × S), S their wages summed, each wage floor(wage × f) and at least WM-96's 3k, so its room is about 0.
 */
export function scaleToRoom(world: World, k: ClubId, contracts: readonly Contract[]): void {
  const room = wageRoomK(world, k)
  if (room >= 0 || !contracts.length) return
  const bill = contracts.reduce((t, c) => t + c.wageK, 0)
  const f = (room + WM34.matchdays * bill) / (WM34.matchdays * bill)
  for (const c of contracts) c.wageK = Math.max(WM96.min, Math.floor(c.wageK * f))
}

/**
 * WM-89 at the rollover, the new season already set: every contract and youth agreement whose last season is the season
 * just played ends, in clone id order; the clone becomes a free agent with 0 unsigned seasons. One expiry item each. A
 * contract renewed in the season just played (WM-98) takes its new wage instead and runs on. WM-245: a clone with a
 * pending transfer is skipped; his new contract starts when he moves.
 */
export function expireContracts(world: World, arrivals?: TransferNews[]): TransferNews[] {
  const news = preContractMoves(world, arrivals)
  for (const c of Object.values(world.clones).sort((a, b) => a.id - b.id)) {
    if (pendingOf(world, c.id)) continue
    const item = expireContract(world, c)
    if (item) news.push(item)
  }
  return news
}
/**
 * WM-253, WM-89, WM-41: at the rollover, before the contracts end, each pre-contract in agreement order leaves the pending
 * transfers: the clone, still at his club with both clubs in the world, signs for the buyer (WM-195, WM-244) on the agreed wage
 * for the agreed length from the new season when the buyer has a place, with one free-agent item of the rollover from his old
 * club and no fee. The buyer's place counts his eligible clones of the new season that stay (not those whose contract ends in
 * this expiry, nor those pending out) and the pre-contract arrivals already moved. With no place the clone's contract ends as
 * WM-89 does and the pending transfer stays as a pending signing for the new season's summer window, with no seller. One whose
 * clone retired lapses, and one whose buyer left the world lapses with the clone left to WM-89's expiry.
 */
function preContractMoves(world: World, arrivals?: TransferNews[]): TransferNews[] {
  const all = pendingTransfers(world), pre = all.filter((t) => t.preContract)
  if (pre.length === 0) return []
  const news: TransferNews[] = []
  const pendingOut = new Set<CloneId>(all.filter((t) => t.sellerId !== null).map((t) => t.cloneId))
  const stays = (c: Clone): boolean => {
    if (c.clubId === null || ageOf(c, world.season) < WM39.eligibleAge || pendingOut.has(c.id)) return false
    const contract = c.contract
    return !(contract && contract.renewalWageK === undefined && contract.untilSeason < world.season)
  }
  const out: PendingTransfer[] = []
  for (const t of all) {
    if (!t.preContract) { out.push(t); continue }
    const c = Object.hasOwn(world.clones, t.cloneId) ? world.clones[t.cloneId] : undefined
    if (!c || t.sellerId === null || c.clubId !== t.sellerId || !Object.hasOwn(world.clubs, t.buyerId) || !Object.hasOwn(world.clubs, t.sellerId)) {
      pendingOut.delete(t.cloneId)
      continue
    }
    const held = Object.values(world.clones).filter((x) => x.clubId === t.buyerId && stays(x)).length
    if (held < WM41.max) {
      pendingOut.delete(t.cloneId)
      signClone(world, c, t.buyerId)
      signingGain(world, c, t.buyerId)
      c.contract = { wageK: t.wageK, untilSeason: world.season + t.years - 1, academy: false }
      const item = newsItem(world, 'free-agent', c, t.sellerId, t.buyerId, t.wageK, t.years)
      news.push(item)
      arrivals?.push(item)
    } else {
      pendingOut.delete(t.cloneId)
      const expired = expireContract(world, c)
      if (expired) news.push(expired)
      const { preContract: _pre, ...rest } = t
      out.push({ ...rest, sellerId: null })
    }
  }
  if (out.length) world.pendingTransfers = out
  else delete world.pendingTransfers
  return news
}
/** WM-89, WM-98 for one clone at a club: a renewed contract takes its new wage, an ended one makes him a free agent (its expiry item). */
export function expireContract(world: World, c: Clone): TransferNews | null {
  if (c.clubId === null || !c.contract) return null
  if (c.contract.renewalWageK !== undefined) {   // WM-98: a renewal's contract starts with the new season
    c.contract = { wageK: c.contract.renewalWageK, untilSeason: c.contract.untilSeason, academy: false }
    return null
  }
  if (c.contract.untilSeason >= world.season) return null
  const item = newsItem(world, 'expiry', c, c.clubId, null, c.contract.wageK, 0)
  setClub(world, c, null)
  c.contract = null
  c.freeSeasons = 0
  return item
}

/** WM-88: 50% of the wages left, round(0.5 × wage × matchdays left) k. */
export function releaseCost(world: World, cloneId: CloneId, matchdaysLeft: number): number {
  const c = world.clones[cloneId].contract
  return c ? Math.round(WM88.share * c.wageK * matchdaysLeft) : 0
}

/** The matchdays a contract still covers at a rollover: 38 for each season left, the new one included (WM-88). */
export const matchdaysLeftAtRollover = (world: World, c: Clone): number =>
  c.contract ? WM88.perSeason * Math.max(0, c.contract.untilSeason - world.season + 1) : 0

/**
 * A club releases a clone (WM-88): it pays the release cost on `matchdaysLeft` from its budget, and the clone leaves to free
 * agency with no contract and no unsigned season. Returns its release item.
 */
export function releaseClone(world: World, c: Clone, matchdaysLeft: number, when: TransferNews['window'], day: number): TransferNews {
  const clubId = c.clubId!
  const cost = releaseCost(world, c.id, matchdaysLeft)
  payRelease(world, clubId, cost)
  const item = { ...newsItem(world, 'release', c, clubId, null, c.contract?.wageK ?? 0, 0), window: when, day, feeK: cost }
  setClub(world, c, null)
  c.contract = null
  c.freeSeasons = 0
  return item
}

/**
 * WM-41 (GQ-2): whether the club of eligible clone `c` keeps 22 eligible clones and its role's minimum without it; WM-245:
 * its pending departures already count as gone; WM-92, WM-270: `c`'s club is his owner while he is on loan, and a pending
 * arrival already at that club counts once, in its squad.
 */
export const releaseKeepsSquad = (world: World, c: Clone): boolean => keepsSquad(world, c, ownerOf(c), false)
/**
 * WM-41, WM-99: whether the club of eligible clone `c` keeps its minimums once he is sold: releaseKeepsSquad with the
 * club's pending arrivals counted, so a replacement pre-agreed on a matchday lets a waiting sale go through.
 */
export const saleKeepsSquad = (world: World, c: Clone): boolean => keepsSquad(world, c, ownerOf(c), true)
/**
 * WM-41: whether the borrower of loanee `c` keeps its minimums once the loan ends early: `c` leaves the borrower's
 * squad, its pending departures already gone, as releaseKeepsSquad checks his own club.
 */
export const endLoanKeepsSquad = (world: World, c: Clone): boolean => keepsSquad(world, c, c.clubId ?? ownerOf(c), false)
function keepsSquad(world: World, c: Clone, k: ClubId | null, arrivals: boolean): boolean {
  if (k === null) return false
  const { squad, role } = squadWithout(world, c, k, arrivals)
  return squad >= WM41.min && role >= WM41.roleMin[c.role]
}
/**
 * WM-41: club `k`'s eligible clones without `c`, all of them and those of his role, its pending departures already gone (WM-245);
 * with `arrivals` its pending arrivals count too.
 */
function squadWithout(world: World, c: Clone, k: ClubId, arrivals: boolean): { squad: number; role: number } {
  let squad = 0, role = 0
  const eligible = (x: Clone) => ageOf(x, world.season) >= WM39.eligibleAge
  const count = (x: Clone) => { squad++; if (x.role === c.role) role++ }
  const leaving = new Set(pendingTransfers(world).filter((p) => p.sellerId === k).map((p) => p.cloneId))
  for (const x of clonesOfClub(world, k)) if (x.id !== c.id && !leaving.has(x.id) && eligible(x)) count(x)
  if (arrivals) for (const p of pendingTransfers(world)) if (p.buyerId === k && Object.hasOwn(world.clones, p.cloneId) && world.clones[p.cloneId].clubId !== k && eligible(world.clones[p.cloneId])) count(world.clones[p.cloneId])
  return { squad, role }
}

/**
 * GQ-2: what releasing the user's clone `c` on day of window `kind` would cost (WM-88, as userRelease pays it), and the
 * minimum a refused release would break, counted as releaseKeepsSquad counts it: the 22 eligible clones, the role's minimum, or the
 * clone being in talks.
 */
export function releaseQuote(world: World, c: Clone, kind: 'summer' | 'winter', inTalks: boolean): { costK: number; blocked: 'squad-min' | 'role-min' | 'in-talks' | null } {
  const thisSeason = kind === 'summer' ? WM34.matchdays : WM34.matchdays - WM91.winterAfterMatchday
  const left = c.contract ? thisSeason + WM88.perSeason * (c.contract.untilSeason - world.season) : 0
  const costK = releaseCost(world, c.id, left)
  if (inTalks) return { costK, blocked: 'in-talks' }
  if (ageOf(c, world.season) < WM39.eligibleAge || c.clubId === null) return { costK, blocked: null }
  const { squad, role } = squadWithout(world, c, c.clubId, false)
  return { costK, blocked: squad < WM41.min ? 'squad-min' : role < WM41.roleMin[c.role] ? 'role-min' : null }
}

/**
 * The user's release-clone on day `day` of window `kind` (GQ-2): the club pays WM-88's cost on the matchdays its contract
 * still covers, 38 in the summer window and 19 in the winter one plus 38 for each later season; an eligible clone becomes a
 * free agent with a release item, an academy clone leaves the world with no record and its DNA cools down until the
 * current season + WM-40's 3 seasons, its item a discard carrying its name (WM-148).
 */
export function userRelease(session: Session, c: Clone, kind: 'summer' | 'winter', day: number): EngineEvent[] {
  const { world, derived } = session
  const thisSeason = kind === 'summer' ? WM34.matchdays : WM34.matchdays - WM91.winterAfterMatchday
  const left = c.contract ? thisSeason + WM88.perSeason * (c.contract.untilSeason - world.season) : 0
  const item = releaseClone(world, c, left, kind, day)
  if (ageOf(c, world.season) < WM39.eligibleAge) {
    item.kind = 'discard'
    item.name = { ...c.name }
    world.bank.cooldownUntil[c.dnaId] = world.season + WM40.seasons
    delete world.clones[c.id]
    clubsChanged(world)
    derived.clones.delete(c.id)
    derived.scores.delete(c.id)
  }
  return publishNews(world, [item])
}

/** A transfer-news item of the rollover; the caller sets the window and day of one made elsewhere. */
export function newsItem(world: World, kind: TransferNews['kind'], c: Clone, from: ClubId | null, to: ClubId | null, wageK: number, years: number): TransferNews {
  return { season: world.season, window: 'rollover', day: 0, kind, cloneId: c.id, fromClubId: from, toClubId: to, feeK: 0, wageK, years, name: null }
}

/**
 * WM-113: the one way a transfer-news item enters the career. Each item joins `world.news`, the season's feed oldest 
 * first (absent until the first item, so a career without one keeps its hash), and goes out as a transfer-news event.
 */
export function publishNews(world: World, items: readonly TransferNews[], arrivals?: readonly TransferNews[]): EngineEvent[] {
  if (items.length) (world.news ??= []).push(...items)
  const arriving = arrivals ? new Set(arrivals) : null
  return items.map((item) => ({ type: 'transfer-news' as const, item, ...(arriving?.has(item) ? { arrival: true as const } : {}) }))
}

