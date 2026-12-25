// WM-24: the lineup fills the user's eleven records when a command makes it full, and the views that list the next match's.
import { WM34 } from './constants.ts'
import { nextLeagueMatchday } from './fixtures.ts'
import { nameById, type LineupFillView, type ViewContext } from './views.ts'
import type { World } from './types.ts'

/** WM-24: the league matchday a fill is for: the phase's next, or the cup day after the last matchday. */
export const fillMatchday = (world: World): number | null =>
  nextLeagueMatchday(world) ?? (world.phase.kind === 'cup-day' ? WM34.matchdays + 1 : null)

/** WM-24: the world's lineup fills of this season and the next league matchday whose taker is still in the user's held eleven. */
export function lineupFillViews(ctx: ViewContext): LineupFillView[] {
  const { world } = ctx
  const user = world.userClubId
  const md = fillMatchday(world)
  if (user === null || md === null) return []
  const lineup = world.clubs[user].lineup
  if (!lineup) return []
  const xi = new Set(lineup.starters)
  return (world.lineupFills ?? [])
    .filter((f) => f.season === world.season && f.matchday === md && xi.has(f.inId))
    .map((f) => ({
      season: f.season, matchday: f.matchday, outId: f.outId, inId: f.inId, reason: f.reason,
      outName: nameById(ctx, f.outId), inName: nameById(ctx, f.inId),
    }))
}
