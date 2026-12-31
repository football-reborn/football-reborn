// UI-253: the e2e career's first summer-window day on which the user's purchase of a listed clone whose club is at its squad
// minimum is agreed, waits for the seller's replacement and completes once the replacement has joined. An AI seller
// signs the best free agent of the clone's role at once, so the save is prepared on summer-window day 1 with every eligible free
// agent of one role (in no talks) moved by hand to AI clubs, leaving no replacement to find. The search plays the career the game's
// worker plays (the same runtime pack, seed, coach, first name, world draw and suggested club), the user's moves made as the e2e
// makes them: every bid for his clones walked away from, the fee offered at the market value, the dialog's default, and the
// personal terms offered at the clone's ask, the terms sheet's default. The wait may last from 1 to 10 days.
import { copyOf, e2eCareer } from './one-sale.ts'
import { careerOn } from './boards-saves.ts'
import { save, type Saved } from './season-saves.ts'
import {
  WM39, WM41, ageOf, applyCommand, buildDerived, encodeWorld, inTalks, managersOf, marketDay, pendingDecisions, saleKeepsSquad, setClub,
  validateWorld, type Clone, type CloneId, type ClubId, type Command, type Role, type Session, type World,
} from '../../packages/engine/src/index.ts'

const ROLES = ['P', 'D', 'M', 'F'] as const

export interface WaitingSale {
  day: number; cloneId: number; valueK: number; role: string; sellerId: number
  /** The days from the one the deal first waits to the one it completes. */
  waitDays: number
  /** The prepared summer-window day 1 save the browser test resumes. */
  saved: Saved
}

/** Walks away from every reply waiting for the user but the talks for `keep`, and signs the emergency fill, as answerDecisions does. */
function settle(s: Session, keep: number | null): void {
  const kept = (d: ReturnType<typeof pendingDecisions>[number]) =>
    d.kind === 'negotiation-reply' && s.world.market?.negotiations.find((n) => n.id === d.negotiationId)?.cloneId === keep
  for (let i = 0; i < 50; i++) {
    const d = pendingDecisions(s).find((x) => !kept(x))
    if (!d) return
    if (d.kind === 'negotiation-reply') applyCommand(s, { type: 'walk-away', negotiationId: d.negotiationId } as Command)
    else if (d.kind === 'squad-short') applyCommand(s, { type: 'auto-sign-emergency' } as Command)
    else return
  }
}

const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squadCount = (w: World, k: ClubId, role?: Role) =>
  Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c) && (role === undefined || c.role === role)).length

/** A clone moved by hand to club `k` on a two-season contract, as squad-place.spec.ts moves one. */
function join(w: World, c: Clone, k: ClubId): void {
  setClub(w, c, k)
  c.contract = { wageK: 10, untilSeason: w.season + 1, academy: false }
  c.freeSeasons = 0
}

/**
 * Moves every eligible free agent of `role` in no talks by hand to AI clubs with room (squad at most 31) and above the role's
 * minimum, so no seller finds a replacement. False when those clubs cannot hold them all.
 */
function clearFreeAgents(w: World, role: Role): boolean {
  const user = w.userClubId!
  const free = Object.values(w.clones)
    .filter((c) => c.clubId === null && c.role === role && eligible(w, c) && !inTalks(w, c.id))
    .sort((a, b) => a.id - b.id)
  if (free.length === 0) return true
  const targets = (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== user)
    .filter((k) => squadCount(w, k) <= 31 && squadCount(w, k, role) > WM41.roleMin[role])
    .sort((a, b) => a - b)
  let i = 0
  for (const c of free) {
    while (i < targets.length && squadCount(w, targets[i]) > 31) i++
    if (i >= targets.length) return false
    join(w, c, targets[i])
  }
  return true
}

/**
 * The user's purchase of `cloneId` from today: the days from the one it first waits to the one it completes, or null when it does
 * not wait or does not complete within 10 days.
 */
function waitsThenCompletes(base: Session, cloneId: number): number | null {
  const s = copyOf(base), w = s.world
  if (!applyCommand(s, { type: 'open-negotiation', cloneId, feeK: w.clones[cloneId as CloneId].marketValueK } as Command).ok) return null
  const n = w.market!.negotiations.at(-1)!
  const next = () => { settle(s, cloneId); applyCommand(s, { type: 'advance-window-day' } as Command) }
  // the next day the seller agrees the fee and the terms wait for the user, who offers the clone's ask
  next()
  if (n.status !== 'open' || n.stage !== 'terms' || n.turn !== 'buyer' || n.terms!.offerWageK != null) return null
  applyCommand(s, { type: 'counter', negotiationId: n.id, wageK: n.terms!.askWageK, years: n.terms!.offerYears ?? n.terms!.demandYears } as Command)
  // the day after the clone agrees and the deal waits; a later day, once the replacement has joined, it completes
  next()
  if (n.status !== 'open' || !n.waiting) return null
  for (let waitDays = 1; waitDays <= 10; waitDays++) {
    next()
    const status: string = n.status
    if (status === 'completed') return w.clones[cloneId as CloneId].clubId === w.userClubId ? waitDays : null
    if (status !== 'open' || !n.waiting) return null
  }
  return null
}

/** The first summer-window day of `s` whose listed clone of `role` at its club's minimum waits, then completes within 10 days. */
function findWaitingSale(s: Session, role: Role): Omit<WaitingSale, 'saved'> | null {
  const w = s.world, user = w.userClubId!
  while (w.phase.kind === 'summer-window') {
    // the day as the game's views read it, each club's manager choosing its lineup and so its list (without them the replay took a
    // clone the Search does not list, once WM-310's prices moved the market)
    const day = marketDay(w, s.derived, false, managersOf(w, s.pack)), budget = w.clubs[user].finance.budgetK
    const at = Object.values(w.clones)
      // the club's list last: it builds the club's lineups, and only the clubs at their minimum need it
      .filter((c) => c.clubId !== null && c.clubId !== user && c.role === role && c.joinedSeason !== w.season && c.marketValueK <= budget && !saleKeepsSquad(w, c) && day.listed(c))
      .sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
    for (const c of at.slice(0, 4)) {
      const waitDays = waitsThenCompletes(s, c.id)
      if (waitDays !== null) return { day: w.phase.day, cloneId: c.id, valueK: c.marketValueK, role: c.role, sellerId: c.clubId!, waitDays }
    }
    settle(s, null)
    applyCommand(s, { type: 'advance-window-day' } as Command)
  }
  return null
}

export async function waitingSale(seed: string): Promise<WaitingSale> {
  const { s: base, start, fingerprint } = careerOn(seed)
  applyCommand(base, { type: 'auto-complete-draft' } as Command)
  const w0 = base.world
  for (const role of ROLES) {
    const prepared = copyOf(base, w0), w = prepared.world
    prepared.journal = [...base.journal]
    if (!clearFreeAgents(w, role)) continue
    prepared.derived = buildDerived(w)
    const errors = validateWorld(encodeWorld(w))
    if (errors.length) throw new Error(`waiting-sale.ts: prepared role ${role} of seed ${seed} is invalid: ${JSON.stringify(errors)}`)
    const found = findWaitingSale(copyOf(prepared), role)
    if (!found) continue
    const saved = await save(prepared, 'career-253', start, fingerprint)
    return { ...found, saved }
  }
  throw new Error(`waiting-sale.ts: no role of seed ${seed} has a listed clone at its club's minimum whose purchase waits, then completes within 10 days once its free agents are gone`)
}

/**
 * UI-659: a clone of the user's club listed on day 1, the window day his club's bid is accepted, the clones of his role `released`
 * that day after it (in that order; `academy` for an academy clone, whose card closes on his release, WM-40), and the day his sale
 * waits.
 */
export interface UserWaitingSale {
  cloneId: number; bidDay: number; released: { id: number; academy: boolean }[]; waitDay: number; role: string; buyerId: number
}

/**
 * UI-659: the user's own sale that waits for his replacement. An AI club bids only for a clone whose sale keeps his club legal
 * (WM-41), so the clone is listed alone on summer-window day 1 and, on the first day an AI club's bid for him waits, its best is
 * accepted and the cheapest other clones of his role released until the role stands at its minimum with him: the sale would leave
 * it under. Each day every reply is walked away from and the emergency signing made, as answerDecisions does, until the deal agreed
 * waits for the user's replacement. Roles are tried from the one nearest its minimum, each role's dearest clones first. Found by
 * playing the career the game's worker plays.
 */
export function userWaitingSale(seed: string): UserWaitingSale {
  const { s: base } = e2eCareer(seed)
  const w0 = base.world, user = w0.userClubId!
  const mine = Object.values(w0.clones).filter((c) => c.clubId === user)
  const of = (role: string) => mine.filter((c) => c.role === role)
  const roles = [...ROLES].sort((a, b) => (of(a).length - WM41.roleMin[a]) - (of(b).length - WM41.roleMin[b]) || ROLES.indexOf(a) - ROLES.indexOf(b))
  for (const role of roles) {
    const all = of(role), surplus = all.length - WM41.roleMin[role]
    for (const c of [...all].sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id).slice(0, 4)) {
      const released = all.filter((x) => x.id !== c.id).sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id).slice(0, surplus)
        .map((x) => ({ id: x.id, academy: x.contract?.academy ?? false }))
      const s = copyOf(base, w0), w = s.world
      if (!applyCommand(s, { type: 'set-listed', cloneId: c.id, listed: true } as Command).ok) continue
      while (w.phase.kind === 'summer-window' && w.phase.day <= 8) {
        const bids = (w.market?.negotiations ?? [])
          .filter((n) => n.status === 'open' && n.cloneId === c.id && n.sellerId === user && n.stage === 'fee' && n.turn === 'seller')
          .sort((a, b) => b.fee!.offerK - a.fee!.offerK || a.id - b.id)
        if (bids.length) {
          const bidDay = w.phase.day, t = copyOf(s), tw = t.world
          applyCommand(t, { type: 'accept', negotiationId: bids[0].id } as Command)
          const n = () => tw.market!.negotiations.find((x) => x.id === bids[0].id)!
          if (n().status !== 'open' || !released.every((r) => applyCommand(t, { type: 'release-clone', cloneId: r.id } as Command).ok)) break
          while (n().status === 'open' && !n().waiting && tw.phase.kind === 'summer-window') {
            settle(t, null)
            if (!applyCommand(t, { type: 'advance-window-day' } as Command).ok) break
          }
          if (n().status === 'open' && n().waiting && tw.phase.kind === 'summer-window') {
            return { cloneId: c.id, bidDay, released, waitDay: tw.phase.day, role: c.role, buyerId: bids[0].buyerId }
          }
          break
        }
        settle(s, null)
        if (!applyCommand(s, { type: 'advance-window-day' } as Command).ok) break
      }
    }
  }
  throw new Error(`no clone of the user's club on seed ${seed}, listed alone on summer-window day 1, has a sale that waits for his replacement once his role is down to its minimum`)
}
