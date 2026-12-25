// WM-274, WM-275: how a clone the user listed for loan stands with the AI clubs, by the very conditions of loanPick.
// Pure: reads the world and the day, draws nothing.
import { clubIdsOf } from '../club-index.ts'
import { releaseKeepsSquad } from '../contracts.ts'
import type { Derived } from '../derived.ts'
import type { Clone, World } from '../types.ts'
import { loanPick } from './loans.ts'
import { newScan, type MarketDay } from './market.ts'

/** the standing of a loan-listed clone: outside the windows, his squad at its minimum, or how many AI clubs would take him. */
export type LoanStandingKind = 'window-closed' | 'squad-minimum' | 'open' | 'no-place' | 'not-keen' | 'wage' | 'either'

/**
 * WM-274, WM-275: the standing of clone `c` at his club and `clubs`, the AI clubs that would take him on loan now (0 unless
 * `open`). Outside the summer and winter windows it is `window-closed`; when the user's club could not lend him, `squad-minimum`;
 * else over the AI clubs other than his, loanPick with him as the one candidate counts `open`; with none, a club the wage alone
 * stopped sets `wage`, one the join chance stopped sets `not-keen`, both `either`, and none `no-place`.
 */
export function loanStanding(world: World, d: Derived, day: MarketDay, c: Clone): { standing: LoanStandingKind; clubs: number } {
  const p = world.phase
  if (p.kind !== 'summer-window' && p.kind !== 'winter-window') return { standing: 'window-closed', clubs: 0 }
  if (!releaseKeepsSquad(world, c)) return { standing: 'squad-minimum', clubs: 0 }
  const scan = newScan(world)
  let clubs = 0, wage = false, join = false
  for (const k of clubIdsOf(world)) {
    if (!day.isAi(k) || k === c.clubId) continue
    if (loanPick(world, d, day, k, scan, { only: c }) !== null) clubs++
    else if (loanPick(world, d, day, k, scan, { only: c, ignore: 'share' }) !== null) wage = true
    else if (loanPick(world, d, day, k, scan, { only: c, ignore: 'join' }) !== null) join = true
  }
  if (clubs > 0) return { standing: 'open', clubs }
  if (wage && join) return { standing: 'either', clubs: 0 }
  if (wage) return { standing: 'wage', clubs: 0 }
  if (join) return { standing: 'not-keen', clubs: 0 }
  return { standing: 'no-place', clubs: 0 }
}
