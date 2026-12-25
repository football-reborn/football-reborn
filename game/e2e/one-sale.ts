// UI-328: on the e2e career, a bench clone of the user's club listed alone on summer-window day 1 who draws two or more bids on one
// window day; the user accepts the best, its fee is agreed and the other bids end, and that sale later falls through in personal
// terms. An AI club no longer bids for a clone who would refuse it (WM-97, WM-109), so the sale that falls through is one whose
// terms fail. A bid waits for the user's answer before the next day, so the bids for one clone meet on the day they open. Found by
// playing the career the game's worker plays (the same runtime pack, seed, coach, first name, world draw and suggested club), the
// user's moves made as the e2e makes them: the clone listed from his card on day 1, then each day every reply walked away from and
// the emergency signing made, as answerDecisions does, and Next window day; on the day found, the best bid accepted, then the days
// played the same way until that sale ends.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import { applyCommand, buildDerived, buildPackIndex, coachListView, createCareer, managerNameView, pendingDecisions, worldDrawView, type ClubId, type Command, type Negotiation, type PackIndex, type Session, type World } from '../../packages/engine/src/index.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')

/** The clone, the window day his bids meet, how many there are, and the window day the accepted sale ends and how. */
export interface OneSale { cloneId: number; day: number; bids: number; endDay: number; end: string }

/** Walks away from every reply waiting for the user and signs the emergency fill, as answerDecisions does. */
export function settle(s: Session): void {
  for (let i = 0; i < 50; i++) {
    const d = pendingDecisions(s)[0]
    if (!d) return
    if (d.kind === 'negotiation-reply') applyCommand(s, { type: 'walk-away', negotiationId: d.negotiationId } as Command)
    else if (d.kind === 'squad-short') applyCommand(s, { type: 'auto-sign-emergency' } as Command)
    else return
  }
}

/**
 * A fresh session of `s`'s pack on a copy of `w` (default `s.world`). WM-97: the copy carries `s`'s exPlayers link so its market is
 * the game's.
 */
export function copyOf(s: Session, w: World = s.world): Session {
  const world = structuredClone(w)
  return { pack: s.pack, world, derived: buildDerived(world), journal: [], version: 0, exPlayers: s.exPlayers }
}

/** The bids waiting for the user on clone `id`, as the Decisions block orders them: the best offer first, ties to the earlier bid. */
export const bidsOn = (w: World, id: number): Negotiation[] => (w.market?.negotiations ?? [])
  .filter((n) => n.status === 'open' && n.cloneId === id && n.sellerId === w.userClubId && n.stage === 'fee' && n.turn === 'seller')
  .sort((a, b) => b.fee!.offerK - a.fee!.offerK || a.id - b.id)

/** The career of the e2e at summer-window day 1, the draft completed. */
export function e2eCareer(seed: string): { pack: PackIndex; s: Session } {
  const runtime = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'build/runtime-pack.json.gz'))).toString('utf8')) as RuntimePack
  const pack = buildPackIndex(runtime, 'e2e')
  const clubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/almanac/clubs.json'), 'utf8')) as AlmanacClubs
  const coach = coachListView(pack, seed).coaches[0].coachId
  const firstName = managerNameView(pack, seed, coach, 0)!.firstName
  const draw = worldDrawView(pack, seed, [0, 0, 0, 0])
  const s = createCareer(pack, { seed, league: 0, userClubId: draw.suggested as ClubId, clubs, coach, firstName, redraws: [0, 0, 0, 0] }) as Session
  applyCommand(s, { type: 'auto-complete-draft' } as Command)
  return { pack, s }
}

/** The last window day looked at: a clone listed on day 1 draws his bids in the window's first days. */
export const LAST_DAY = 8

/** Accepts the best bid for `id`; the window day its sale ends without the move and how, or null when it completes or is not agreed. */
function fallsThrough(s: Session, id: number): { endDay: number; end: string } | null {
  const best = bidsOn(s.world, id)[0], market = s.world.market!
  applyCommand(s, { type: 'accept', negotiationId: best.id } as Command)
  const n = () => market.negotiations.find((x) => x.id === best.id)!
  if (n().status !== 'open' || n().stage !== 'terms') return null
  while (n().status === 'open' && s.world.phase.kind === 'summer-window') {
    settle(s)
    if (!applyCommand(s, { type: 'advance-window-day' } as Command).ok) return null
  }
  const end = n().end
  return end && s.world.phase.kind === 'summer-window' ? { endDay: s.world.phase.day, end } : null
}

/** The user's bench clones on summer-window day 1, the highest market value first. */
export function benchOf(w0: World) {
  const user = w0.userClubId!, starters = new Set(w0.clubs[user].lineup?.starters ?? [])
  return Object.values(w0.clones).filter((c) => c.clubId === user && !starters.has(c.id)).sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
}

/**
 * UI-356…UI-359: the bench clone listed alone on summer-window day 1 and the first window day he draws exactly two bids, however
 * the sale then ends. WM-92: other clubs may bid while one club's personal terms are open.
 */
export function twoBids(seed: string): { cloneId: number; day: number; bids: number } {
  const { s: base } = e2eCareer(seed)
  for (const c of benchOf(base.world)) {
    const s = copyOf(base), w = s.world
    if (!applyCommand(s, { type: 'set-listed', cloneId: c.id, listed: true } as Command).ok) continue
    while (w.phase.kind === 'summer-window' && w.phase.day <= LAST_DAY) {
      if (bidsOn(w, c.id).length === 2) return { cloneId: c.id, day: w.phase.day, bids: 2 }
      settle(s)
      const r = applyCommand(s, { type: 'advance-window-day' } as Command)
      if (!r.ok) throw new Error(`clone ${c.id}, day ${w.phase.day}: ${JSON.stringify(r.rejection)}`)
    }
  }
  throw new Error(`no bench clone of seed ${seed} listed alone on summer-window day 1 draws two bids on one day by day ${LAST_DAY}`)
}

/** the seeds tried in order for a career whose user's bench clone draws two bids; e2e-1 holds none once clubs borrow cover. */
export const BID_SEEDS = ['e2e-1', 'e2e-4', 'e2e-2', 'e2e-3', 'e2e-5', 'e2e-6'] as const
/** `find`'s result on the first of BID_SEEDS that has one, with its seed. */
export function onBidSeed<T extends object>(find: (seed: string) => T): T & { seed: string } {
  let last: unknown
  for (const seed of BID_SEEDS) {
    try { return { ...find(seed), seed } } catch (e) { last = e }
  }
  throw last
}

export function oneSale(seed: string): OneSale {
  const { s: base } = e2eCareer(seed)
  const w0 = base.world
  for (const c of benchOf(w0)) {
    const s = copyOf(base), w = s.world
    if (!applyCommand(s, { type: 'set-listed', cloneId: c.id, listed: true } as Command).ok) continue
    while (w.phase.kind === 'summer-window' && w.phase.day <= LAST_DAY) {
      const bids = bidsOn(w, c.id).length
      if (bids >= 2) {
        const ended = fallsThrough(copyOf(s), c.id)
        if (ended) return { cloneId: c.id, day: w.phase.day, bids, ...ended }
      }
      settle(s)
      const r = applyCommand(s, { type: 'advance-window-day' } as Command)
      if (!r.ok) throw new Error(`clone ${c.id}, day ${w.phase.day}: ${JSON.stringify(r.rejection)}`)
    }
  }
  throw new Error(`no bench clone of seed ${seed} listed alone on summer-window day 1 draws two bids on one day whose best, accepted, falls through`)
}

/** UI-343: the clone, the window day of the bid accepted, how many bids wait that day, and his main reason for refusing it. */
export interface OneRefusal { cloneId: number; day: number; bids: number; refusal: string }

/**
 * WM-97: a bench clone of the user's club listed alone on summer-window day 1 whose best bid, accepted, he refuses at once, the fee
 * agreed: no AI club knows his answer before it bids, so Home's page 100 names his main reason in its fell-through line. The days
 * before are played as `oneSale` plays them.
 */
export function oneRefusal(seed: string): OneRefusal {
  const { s: base } = e2eCareer(seed)
  const w0 = base.world, user = w0.userClubId!
  const starters = new Set(w0.clubs[user].lineup?.starters ?? [])
  const mine = Object.values(w0.clones).filter((c) => c.clubId === user && !starters.has(c.id)).sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
  for (const c of mine) {
    const s = copyOf(base, w0), w = s.world
    if (!applyCommand(s, { type: 'set-listed', cloneId: c.id, listed: true } as Command).ok) continue
    while (w.phase.kind === 'summer-window' && w.phase.day <= LAST_DAY) {
      const bids = bidsOn(w, c.id).length
      if (bids >= 1) {
        const t = copyOf(s), best = bidsOn(t.world, c.id)[0]
        applyCommand(t, { type: 'accept', negotiationId: best.id } as Command)
        const n = t.world.market!.negotiations.find((x) => x.id === best.id)!
        if (n.end === 'refused' && n.refusal) return { cloneId: c.id, day: w.phase.day, bids, refusal: n.refusal }
      }
      settle(s)
      const r = applyCommand(s, { type: 'advance-window-day' } as Command)
      if (!r.ok) throw new Error(`clone ${c.id}, day ${w.phase.day}: ${JSON.stringify(r.rejection)}`)
    }
  }
  throw new Error(`no bench clone of seed ${seed} listed alone on summer-window day 1 refuses his best bid, accepted, by day ${LAST_DAY}`)
}

if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(process.argv[3] === 'refusal' ? oneRefusal(process.argv[2] ?? 'e2e-1') : oneSale(process.argv[2] ?? 'e2e-1')))
