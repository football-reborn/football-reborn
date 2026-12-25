// UI-253: the e2e career's first summer-window day on which the user's purchase of a listed clone whose club is at its squad
// minimum is agreed, waits for the seller's replacement and completes once the replacement has joined. Found by playing the career
// the game's worker plays (the same runtime pack, seed, coach, first name, world draw and suggested club), the user's moves made as
// the e2e makes them: every bid for his clones walked away from, the fee offered at the market value, the dialog's default, and the
// personal terms offered at the clone's ask, the terms sheet's default.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import { copyOf, e2eCareer } from './one-sale.ts'
import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import {
  WM41, applyCommand, buildPackIndex, coachListView, createCareer, managerNameView, managersOf, marketDay, pendingDecisions, saleKeepsSquad,
  worldDrawView, type CloneId, type ClubId, type Command, type Session,
} from '../../packages/engine/src/index.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')

export interface WaitingSale { day: number; cloneId: number; valueK: number; role: string; sellerId: number }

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

/** The user's purchase of `cloneId` from today: true when it waits one day after its terms are agreed, then completes. */
function waitsThenCompletes(base: Session, cloneId: number): boolean {
  const s = copyOf(base), w = s.world
  if (!applyCommand(s, { type: 'open-negotiation', cloneId, feeK: w.clones[cloneId as CloneId].marketValueK } as Command).ok) return false
  const n = w.market!.negotiations.at(-1)!
  const next = () => { settle(s, cloneId); applyCommand(s, { type: 'advance-window-day' } as Command) }
  // the next day the seller agrees the fee and the terms wait for the user, who offers the clone's ask
  next()
  if (n.status !== 'open' || n.stage !== 'terms' || n.turn !== 'buyer' || n.terms!.offerWageK != null) return false
  applyCommand(s, { type: 'counter', negotiationId: n.id, wageK: n.terms!.askWageK, years: n.terms!.offerYears ?? n.terms!.demandYears } as Command)
  // the day after the clone agrees and the deal waits; the day after that the replacement has joined and the deal completes
  next()
  if (n.status !== 'open' || !n.waiting) return false
  next()
  const status: string = n.status
  return status === 'completed' && w.clones[cloneId as CloneId].clubId === w.userClubId
}

export function waitingSale(seed: string): WaitingSale {
  const runtime = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'build/runtime-pack.json.gz'))).toString('utf8')) as RuntimePack
  const pack = buildPackIndex(runtime, 'e2e')
  const clubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/almanac/clubs.json'), 'utf8')) as AlmanacClubs
  const coach = coachListView(pack, seed).coaches[0].coachId
  const firstName = managerNameView(pack, seed, coach, 0)!.firstName
  const draw = worldDrawView(pack, seed, [0, 0, 0, 0])
  const s = createCareer(pack, { seed, league: 0, userClubId: draw.suggested as ClubId, clubs, coach, firstName, redraws: [0, 0, 0, 0] }) as Session
  applyCommand(s, { type: 'auto-complete-draft' } as Command)
  const w = s.world, user = w.userClubId!
  while (w.phase.kind === 'summer-window') {
    // the day as the game's views read it, each club's manager choosing its lineup and so its list (without them the replay took a
    // clone the Search does not list, once WM-310's prices moved the market)
    const day = marketDay(w, s.derived, false, managersOf(w, s.pack)), budget = w.clubs[user].finance.budgetK
    const at = Object.values(w.clones)
      // the club's list last: it builds the club's lineups, and only the clubs at their minimum need it
      .filter((c) => c.clubId !== null && c.clubId !== user && c.joinedSeason !== w.season && c.marketValueK <= budget && !saleKeepsSquad(w, c) && day.listed(c))
      .sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
    for (const c of at.slice(0, 4)) if (waitsThenCompletes(s, c.id)) return { day: w.phase.day, cloneId: c.id, valueK: c.marketValueK, role: c.role, sellerId: c.clubId! }
    settle(s, null)
    applyCommand(s, { type: 'advance-window-day' } as Command)
  }
  throw new Error(`no summer-window day of seed ${seed} has a listed clone at its club's minimum whose purchase waits, then completes`)
}

/**
 * UI-659: a clone of the user's club listed on day 1, the window day his club's bid is accepted, the clones of his role `released`
 * that day after it (in that order; `academy` for an academy clone, whose card closes on his release, WM-40), and the day his sale
 * waits.
 */
export interface UserWaitingSale {
  cloneId: number; bidDay: number; released: { id: number; academy: boolean }[]; waitDay: number; role: string; buyerId: number
}

const ROLES = ['P', 'D', 'M', 'F'] as const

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
