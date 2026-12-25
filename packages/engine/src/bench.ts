// WM-285: the empty bench. In each bench round every club with no manager asks its nearest free candidate.
import { arrive, benchAcceptChance, boardOf, clubManager } from './board.ts'
import { clubIdsOf } from './club-index.ts'
import { WM240, WM285 } from './constants.ts'
import type { EngineEvent } from './events.ts'
import { divisionTier, hasSecunda } from './fixtures.ts'
import type { ClubId, CoachId } from './ids.ts'
import { stream } from './rng.ts'
import type { CoachClone, Session } from './types.ts'

type Candidate = { kind: 'coach'; coach: CoachClone; reputation: number } | { kind: 'user'; reputation: number }

/** WM-285: one bench round, `key` its stream key (`m10`, `s1`, `w2`, `r`). The user is asked only when `opts.user`. */
export function benchRound(session: Session, key: string, opts: { user: boolean }): EngineEvent[] {
  const { world } = session
  const events: EngineEvent[] = []
  const clubs = clubIdsOf(world)
  const place = (k: ClubId): [number, number, number] => {
    const d = world.divisions.findIndex((v) => v.clubIds.includes(k))
    return [divisionTier(world, d), world.rank[k], hasSecunda(world) ? Math.floor(d / 2) : d]
  }
  const empty = clubs.filter((k) => k !== world.userClubId && clubManager(world, k) === null)
    .map((k) => ({ k, at: place(k) }))
    .sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1] || a.at[2] - b.at[2])
  const localAsked = new Map<ClubId, CoachId[]>()
  const localAskedUser = new Map<ClubId, boolean>()
  for (const { k } of empty) {
    if (world.noClub?.offers.some((o) => o.bench === true && o.clubId === k)) continue
    const board = boardOf(world, k)
    const asked = board ? board.asked : (localAsked.get(k) ?? [])
    const askedUser = board ? board.askedUser : (localAskedUser.get(k) ?? false)
    const sacked = board ? board.sacked.filter((x) => x.season >= world.season - 1) : []
    const pop = world.clubs[k].popularity
    const cands: Candidate[] = []
    for (const c of Object.values(world.coaches ?? {})) {
      if (c.clubId !== null) continue
      if (asked.includes(c.id) || sacked.some((x) => x.coachId === c.id)) continue
      cands.push({ kind: 'coach', coach: c, reputation: c.reputation ?? 0 })
    }
    if (opts.user && world.userClubId === null && !askedUser && !sacked.some((x) => x.coachId === null)) {
      cands.push({ kind: 'user', reputation: world.userManager?.reputation ?? 0 })
    }
    if (cands.length === 0) continue
    cands.sort((a, b) => {
      const da = Math.abs(a.reputation - pop), db = Math.abs(b.reputation - pop)
      if (da !== db) return da - db
      if (a.reputation !== b.reputation) return b.reputation - a.reputation
      if (a.kind !== b.kind) return a.kind === 'coach' ? -1 : 1
      return a.kind === 'coach' && b.kind === 'coach' ? a.coach.id - b.coach.id : 0
    })
    const first = cands[0]
    if (first.kind === 'coach') {
      const c = first.coach
      const draw = stream(world.seed, 'bench', world.season, key, k).next()
      if (draw < benchAcceptChance(first.reputation, pop)) {
        c.clubId = k
        world.clubs[k].adaptation = WM240.arrival
        arrive(world, k)
        events.push({ type: 'coach-appointed', coachId: c.id, clubId: k })
      } else if (board) {
        board.asked.push(c.id)
      } else {
        const list = localAsked.get(k) ?? []
        list.push(c.id)
        localAsked.set(k, list)
      }
    } else {
      if (board) board.askedUser = true
      else localAskedUser.set(k, true)
      const none = world.noClub
      if (!none) continue
      const offerId = world.benchOfferId ?? WM285.offerBase
      world.benchOfferId = offerId + 1
      none.offers.push({ offerId, clubId: k, bench: true })
      events.push({ type: 'job-offer', offerId })
    }
  }
  return events
}
