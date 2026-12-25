// The harness user policy (WM-114): the balance harness, the reference simulation and the game's bench play the user's
// club with the AI rules. Here so the game's worker can play it too, which may import only the engine and the contract (DEC-17).
import type { AlmanacClubs } from '@football-reborn/contract'

import { aiUpkeep } from './ai/transfers.ts'
import { applyCommand } from './api.ts'
import { careerWorld, createCareer, pendingDecisions } from './career.ts'
import type { PackIndex } from './pack-index.ts'
import { stream } from './rng.ts'
import { startSeason } from './season.ts'
import type { ClubId } from './ids.ts'
import type { Command, Session, WorldSize } from './types.ts'
import { freeCoaches } from './user-manager.ts'
import type { WorldShape } from './world.ts'

/** WM-114: the league club with the highest heritage, ties to the lower id; in the four-league world `shape`, the Mare Nostrum club (league 0) with the most. */
export function harnessUserClub(pack: PackIndex, shape?: WorldShape): ClubId {
  const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
  return [...(shape ? shape.leagues[0].clubIds : pack.league.clubIds)].sort((a, b) => heritage(b) - heritage(a) || a - b)[0]
}

/**
 * the harness career's user manager, the pack coach at place ⌊u × n⌋ of the n in ascending id, u the first draw of
 * stream(seed, 'harness-user-coach').
 */
export function harnessUserCoach(pack: PackIndex, seed: string): { coach: number } {
  const all = pack.pack.coaches.map((c) => c.id).sort((a, b) => a - b)
  return { coach: all[Math.floor(all.length * stream(seed, 'harness-user-coach').next())] }
}

/**
 * the harness's pick after the user's manager retired, the free pack coach (no living clone of his person, WM-14) at place
 * ⌊u × n⌋ of the n in ascending id, u the first draw of stream(seed, 'harness-user-coach', season).
 */
function harnessNextCoach(session: Session): number {
  const { world } = session
  const free = freeCoaches(world, session.pack)
  return free[Math.floor(free.length * stream(world.seed, 'harness-user-coach', world.season).next())]
}

/** The harness career on `seed`: the 20-club fixture, or with `clubs` (the bank's clubs.json) the four-league world, the user in Mare Nostrum (WM-114). */
export function harnessCareer(pack: PackIndex, seed: string, clubs?: AlmanacClubs, size?: WorldSize): Session {
  const coach = harnessUserCoach(pack, seed)
  const session = clubs
    ? createCareer(pack, { seed, league: 0, userClubId: harnessUserClub(pack, careerWorld(pack, seed, [], size)), clubs, ...coach, ...(size ? { size } : {}) })
    : createCareer(pack, { seed, userClubId: harnessUserClub(pack), ...coach })
  if ('error' in session) throw new Error(`createCareer: ${session.error}`)
  return session
}

/**
 * The WM-114 answers to the decisions the engine waits on: the AI draft, the AI lineup, the AI youth pick, the first job offer
 * (WM-134), the next manager by seed and WM-185's emergency signing.
 */
export function harnessAnswer(session: Session): Command {
  const decision = pendingDecisions(session)[0]
  switch (decision?.kind) {
    case 'draft-pick': return { type: 'auto-complete-draft' }
    case 'lineup-invalid': return { type: 'auto-pick-lineup', rotation: true }
    case 'youth-pick': return { type: 'auto-draft-youth' }
    case 'job-offer': return { type: 'accept-offer', offerId: decision.offerId }
    case 'choose-coach': return { type: 'choose-coach', coachId: harnessNextCoach(session) }
    case 'squad-short': return { type: 'auto-sign-emergency' }   // WM-185's choice, raised only off the harness
    case 'sale-order': return { type: 'choose-forced-sale', cloneId: decision.cloneIds[0] }   // WM-241: raised only off the harness
    default: throw new Error(`the harness cannot answer ${decision?.kind ?? 'an empty decision list'}`)
  }
}

/**
 * WM-114 plays the user's club with the AI rules, and no AI club is held at the summer deadline: when
 * the user's squad still fails WM-41 on the last summer day (AI upkeep found no free agent of a needed
 * role), the harness opens matchday 1 as that day does, as the reference simulation does for club 0.
 * Returns whether it did; with a legal squad the career goes through `advance-window-day`.
 */
export function passDeadline(session: Session): boolean {
  if (pendingDecisions(session)[0]?.kind !== 'squad-illegal') return false
  startSeason(session)
  session.world.phase = { kind: 'matchday', next: 1 }
  return true
}

/**
 * After a rollover, on summer-window day 1: a sacked user accepts the first offer (WM-134), whose club already had the
 * engine's AI upkeep as every club had without a user club; otherwise the user's club gets AI upkeep (WM-114, GQ-3).
 * Returns whether the user was sacked.
 */
export function afterRollover(session: Session): boolean {
  const club = session.world.userClubId
  if (club !== null) {
    aiUpkeep(session, club)
    return false
  }
  const cmd = harnessAnswer(session), r = applyCommand(session, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
  return true
}
