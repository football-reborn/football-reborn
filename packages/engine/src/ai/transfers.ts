// AI squad upkeep at rollover (WM-42; runtime-design §9.10 step 5, §9.13). A club signs free agents at their demand, with
// no fee, until the WM-41 role minima and the squad minimum hold, then releases its lowest-draftScore eligible clones above
// the maximum without breaking a role minimum, paying the WM-88 release cost. Every tie goes to the lower clone id (WM-10).
import { ageOf } from '../ageing.ts'
import { WM34, WM39, WM41, WM185 } from '../constants.ts'
import { academyContract, contractAtDemand, demand, matchdaysLeftAtRollover, newsItem, publishNews, releaseClone } from '../contracts.ts'
import { deriveClone, type Derived } from '../derived.ts'
import type { EngineEvent } from '../events.ts'
import { wageRoomK } from '../finance.ts'
import type { CloneId, ClubId } from '../ids.ts'
import { available } from '../lineup.ts'
import { reportLine } from '../manager-report.ts'
import { dueAt, moves, pendingOf } from '../pending.ts'
import { stream } from '../rng.ts'
import { setClub, signClone } from '../shirts.ts'
import type { Clone, Competition, Role, Session, TransferNews, World } from '../types.ts'
import { openValue } from '../valuation.ts'
import { ROLES, addClone, blockedDna, drawIntakeDna, freeAgents } from '../world.ts'
import { draftScore } from './draft.ts'

/** Free agents' demands, kept through one upkeep: neither the unsigned seasons nor the Derived change inside it. */
export type Demands = Map<CloneId, number>

/**
 * The free agent of `role` (any role when null) WM-42's upkeep signs for `clubId`: the highest draftScore whose demand × 38
 * fits the club's WM-108 wage room, else the lowest demand; ties to the lower clone id.
 */
function upkeepChoice(world: World, d: Derived, clubId: ClubId, role: Role | null, demands: Demands, pool: readonly Clone[] = freeAgents(world)): Clone | null {
  const room = wageRoomK(world, clubId)
  let fit: Clone | null = null, top = 0, cheap: Clone | null = null, low = 0
  for (const c of pool) {
    if (role !== null && c.role !== role) continue
    if (pendingOf(world, c.id)) continue   // WM-42, WM-245: a free agent with a pending signing is committed to his buyer
    let wage = demands.get(c.id)
    if (wage === undefined) { wage = demand(world, d, c.id).wageK; demands.set(c.id, wage) }
    if (wage * WM34.matchdays <= room) {
      const s = draftScore(world, d, c.id)
      if (fit === null || s > top || (s === top && c.id < fit.id)) { fit = c; top = s }
    }
    if (cheap === null || wage < low || (wage === low && c.id < cheap.id)) { cheap = c; low = wage }
  }
  return fit ?? cheap
}

/** A free agent joins `clubId` at its demand for its preferred length, with no fee (WM-42, WM-96). */
export function signAtDemand(world: World, d: Derived, c: Clone, clubId: ClubId, opts: { arrival?: boolean } = {}): void {
  const contract = contractAtDemand(world, d, c.id)   // asked as a free agent, before the signing
  signClone(world, c, clubId, opts)   // WM-195: its first matches at the new club
  c.contract = contract
}

/** WM-42 for one club: minimum fill from free agents at their demand, then releases above the maximum at the release cost. */
export function aiUpkeep(session: Session, clubId: ClubId, demands: Demands = new Map()): EngineEvent[] {
  const { world, derived } = session
  const items: TransferNews[] = []
  const score = (c: Clone) => draftScore(world, derived, c.id)
  // WM-41, WM-245: the upkeep runs before the summer window's pending transfers move, so the clones they take away leave
  // the minimums and the clones they bring count against WM41.max
  const due = dueAt(world, { window: 'summer', season: world.season }).filter((t) => moves(world, t))
  const leaving = new Set(due.filter((t) => t.sellerId === clubId).map((t) => t.cloneId))
  const arriving = due.filter((t) => t.buyerId === clubId).length
  // The club's eligible clones that stay, read once: until the releases only a signing, always of an eligible free agent, changes them.
  const eligible = Object.values(world.clones).filter((c) => c.clubId === clubId && ageOf(c, world.season) >= WM39.eligibleAge && !leaving.has(c.id))
  const count = (squad: readonly Clone[], role: Role) => squad.filter((c) => c.role === role).length

  const sign = (role: Role | null): boolean => {
    const best = upkeepChoice(world, derived, clubId, role, demands)
    if (!best) return false
    signAtDemand(world, derived, best, clubId)
    eligible.push(best)
    items.push(newsItem(world, 'upkeep', best, null, clubId, best.contract!.wageK, best.contract!.untilSeason - world.season + 1))
    return true
  }
  for (const role of ROLES) while (count(eligible, role) < WM41.roleMin[role] && sign(role));
  while (eligible.length < WM41.min && sign(null));

  const byScore = eligible.sort((a, b) => score(a) - score(b) || a.id - b.id)
  let squad = byScore.length + arriving
  const roles = Object.fromEntries(ROLES.map((r) => [r, count(byScore, r)])) as Record<Role, number>
  for (const c of byScore) {
    if (squad <= WM41.max) break
    if (roles[c.role] <= WM41.roleMin[c.role] || pendingOf(world, c.id)) continue   // a clone pending out moves as the window opens
    items.push(releaseClone(world, c, matchdaysLeftAtRollover(world, c), 'rollover', 0))   // WM-88
    squad--
    roles[c.role]--
  }
  return publishNews(world, items)
}

/** WM-185: the role a club short of 11 signs for next: a goalkeeper with none available, else the outfield role furthest below its WM-41 minimum, ties D, M, F. */
export function emergencyRole(av: readonly Clone[]): Role {
  if (!av.some((c) => c.role === 'P')) return 'P'
  const short = (r: Role) => WM41.roleMin[r] - av.filter((c) => c.role === r).length
  return (['D', 'M', 'F'] as const).reduce((x, y) => (short(y) > short(x) ? y : x))
}

/**
 * WM-185 for one place: the role the club signs for and how many places it is short; null when 11 clones are available for the
 * competition, academy included.
 */
export function emergencyNeed(world: World, clubId: ClubId, competition: Competition): { role: Role; short: number } | null {
  const av = available(world, clubId, competition)
  return av.length >= WM185.available ? null : { role: emergencyRole(av), short: WM185.available - av.length }
}

/**
 * WM-185, WM-245: the free agents WM-185 may sign: in no open talks and with no pending transfer.
 */
export function emergencyFree(world: World): Clone[] {
  const open = new Set((world.market?.negotiations ?? []).filter((n) => n.status === 'open').map((n) => n.cloneId))
  return freeAgents(world).filter((c) => !open.has(c.id) && pendingOf(world, c.id) === undefined)
}

/** WM-185's choice for one place: the free agent of the role upkeep would sign, else of any role by the same choice; null with none. */
export function emergencyChoice(world: World, d: Derived, clubId: ClubId, role: Role): Clone | null {
  const demands: Demands = new Map(), free = emergencyFree(world)
  return upkeepChoice(world, d, clubId, role, demands, free) ?? upkeepChoice(world, d, clubId, null, demands, free)
}

/**
 * WM-185 (DEC-49): before a match, a club with fewer than 11 clones available for the competition, academy included,
 * signs free agents until 11 are: a goalkeeper when none is available, otherwise the outfield role furthest below its
 * WM-41 minimum, ties D, M, F; of that role the free agent upkeep would sign, at its demand, else of any role by the same
 * choice. The clone takes a number of his role on arrival (WM-147). Returns the clones signed, in order.
 */
export function emergencySign(world: World, d: Derived, clubId: ClubId, competition: Competition): CloneId[] {
  const signed: CloneId[] = []
  for (let need = emergencyNeed(world, clubId, competition); need; need = emergencyNeed(world, clubId, competition)) {
    const c = emergencyChoice(world, d, clubId, need.role)
    if (!c) break
    signAtDemand(world, d, c, clubId, { arrival: true })   // WM-195
    signed.push(c.id)
  }
  return signed
}

/**
 * WM-185: the user's club cannot sign a free
 * agent when its budget is below 0 (WM-90) or no free agent is left; WM-185, WM-245: only the free agents WM-185 may sign count.
 */
export const marketBlocked = (world: World, clubId: ClubId): boolean => world.clubs[clubId].finance.budgetK < 0 || emergencyFree(world).length === 0

/**
 * WM-185: with its market blocked, the user's club short of 11 promotes a new academy clone for each place: of the role WM-185
 * names, aged 15, its DNA drawn as WM-37's intake draws (drawIntakeDna: a stature from the role's bank spread, then an unused
 * DNA of that stature, no living or cooling DNA) from stream(seed, 'promotion', season, club, its clone id), on the WM-86 youth
 * agreement, its number a number of his role (WM-147). Returns the clones promoted, in order.
 */
export function promoteAcademy(session: Session, clubId: ClubId, competition: Competition): CloneId[] {
  const { world, pack, derived } = session
  const promoted: CloneId[] = []
  for (let need = emergencyNeed(world, clubId, competition); need; need = emergencyNeed(world, clubId, competition)) {
    const rng = stream(world.seed, 'promotion', world.season, clubId, world.nextCloneId)
    let dna
    try { dna = drawIntakeDna(pack, need.role, 1, rng, blockedDna(world))[0] } catch { break }   // no DNA of the role left to draw
    const c = addClone(world, pack, dna, WM39.to)
    setClub(world, c, clubId, { arrival: true })
    c.contract = academyContract(world, c.id)   // WM-86
    deriveClone(world, derived, c.id)
    openValue(world, derived, c.id)   // WM-107: a new clone starts at M = V*
    promoted.push(c.id)
  }
  return promoted
}

/**
 * WM-185 before a match: every club fields 11. The user's club, unless the harness plays it (WM-114), promotes academy clones while
 * its market is blocked; otherwise it signs WM-185's choice, the auto answer of a match that no command can stop before (a cup date).
 */
export function fieldEleven(session: Session, clubId: ClubId, competition: Competition): CloneId[] {
  const { world } = session
  const user = clubId === world.userClubId && session.harness?.userAi !== true
  // with no DNA of the role left to draw, a place still short is signed as WM-185 says
  const promoted = user && emergencyNeed(world, clubId, competition) && marketBlocked(world, clubId) ? promoteAcademy(session, clubId, competition) : []
  const signed = emergencySign(world, session.derived, clubId, competition)
  // WM-259: the user's manager's call-ups and emergency signings are report lines
  if (session.autopilot === true && clubId === world.userClubId) {
    for (const id of promoted) reportLine(session, { kind: 'promoted', cloneId: id })
    for (const id of signed) {
      const c = world.clones[id]
      reportLine(session, { kind: 'squad-signing', cloneId: id, wageK: c.contract!.wageK, years: c.contract!.untilSeason - world.season + 1 })
    }
  }
  return [...promoted, ...signed]
}
