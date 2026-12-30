// A season's league statistics split by the club the clone played for: one pass over every division's league results of
// the season in play. A clone's clubs sum to his seasonStats exactly; a clone whose sums differ is not split.
import { schedule } from './fixtures.ts'
import type { CloneId, ClubId } from './ids.ts'
import type { SeasonStats, World } from './types.ts'

/** A season's starts, goals, rating halves and results per club, only for the clubs of the clones in `ids`. */
export function seasonByClub(world: World, ids: ReadonlySet<CloneId>): Map<CloneId, Map<ClubId, SeasonStats>> {
  const out = new Map<CloneId, Map<ClubId, SeasonStats>>()
  const at = (cloneId: CloneId, clubId: ClubId): SeasonStats => {
    let byClub = out.get(cloneId)
    if (!byClub) { byClub = new Map(); out.set(cloneId, byClub) }
    let stats = byClub.get(clubId)
    if (!stats) { stats = { starts: 0, goals: 0, ratingHalves: 0, won: 0, drawn: 0, lost: 0 }; byClub.set(clubId, stats) }
    return stats
  }
  for (const ds of world.seasonState.divisions) {
    for (const f of schedule(ds.positions)) {
      const r = ds.results[f.index]
      if (!r) continue
      for (const side of ['home', 'away'] as const) {
        const clubId = side === 'home' ? f.homeId : f.awayId
        const starters = r.lineups[side].starters, ratings = r.ratings[side]
        const result = side === 'home' ? Math.sign(r.homeGoals - r.awayGoals) : Math.sign(r.awayGoals - r.homeGoals)
        for (let i = 0; i < starters.length; i++) {
          const cloneId = starters[i]
          if (!ids.has(cloneId)) continue
          const st = at(cloneId, clubId)
          st.starts++
          if (ratings[i] !== undefined) st.ratingHalves += ratings[i] * 2
          if (result > 0) st.won++
          else if (result === 0) st.drawn++
          else st.lost++
        }
      }
      for (const g of r.scorers) {
        if (g.cloneId === null || !ids.has(g.cloneId)) continue
        at(g.cloneId, g.side === 'home' ? f.homeId : f.awayId).goals++
      }
    }
  }
  for (const [cloneId, byClub] of out) {
    const want = world.clones[cloneId]?.seasonStats
    if (!want) { out.delete(cloneId); continue }
    const sum: SeasonStats = { starts: 0, goals: 0, ratingHalves: 0, won: 0, drawn: 0, lost: 0 }
    for (const s of byClub.values()) {
      sum.starts += s.starts; sum.goals += s.goals; sum.ratingHalves += s.ratingHalves
      sum.won += s.won; sum.drawn += s.drawn; sum.lost += s.lost
    }
    if (sum.starts !== want.starts || sum.goals !== want.goals || sum.ratingHalves !== want.ratingHalves
      || sum.won !== want.won || sum.drawn !== want.drawn || sum.lost !== want.lost) out.delete(cloneId)
  }
  return out
}

const zero = (): SeasonStats => ({ starts: 0, goals: 0, ratingHalves: 0, won: 0, drawn: 0, lost: 0 })

/**
 * A split season's clubs in the card's order: the present club first, always there even at 0; then each other club with a
 * start or a goal, within a division the latest first. Empty when the clone played for no other club.
 */
export function splitSeasonClubs(byClub: ReadonlyMap<ClubId, SeasonStats>, present: ClubId | null): { clubId: ClubId; stats: SeasonStats }[] {
  const entries = [...byClub.entries()]
  const others = entries.filter(([clubId, stats]) => clubId !== present && (stats.starts > 0 || stats.goals > 0))
  if (others.length === 0) return []
  const out: { clubId: ClubId; stats: SeasonStats }[] = []
  if (present !== null) out.push({ clubId: present, stats: byClub.get(present) ?? zero() })
  for (const [clubId, stats] of others.reverse()) out.push({ clubId, stats })
  return out
}
