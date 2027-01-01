// Match experience and development after every matchday (WM-69…WM-74, WM-123, WM-190; runtime-design §9.9a). No
// randomness: experience comes from the match facts, and the growth Intangibles act only inside the engine.
import { ageOf, seasonPoint, spareDecline } from './ageing.ts'
import { growthZ } from './clone.ts'
import { managersOf } from './coach.ts'
import { WM39, WM69, WM70, WM71, WM72, WM73, WM75, WM190, WM314 } from './constants.ts'
import { buildDerived } from './derived.ts'
import type { EngineEvent } from './events.ts'
import type { CloneId } from './ids.ts'
import { clamp } from './math.ts'
import type { Session } from './types.ts'
import { VISIBLE_CATEGORIES, categoryStars } from './visible.ts'


/** WM-69: experience of a full match from its rating, both lineups' strength s and the result (+1, 0, −1); settleMatch scales it by minutes. */
export const matchExperience = (rating: number, sOwn: number, sOpp: number, result: number): number =>
  clamp(WM69.base + WM69.perRatingPoint * (rating - WM69.ratingRef) + WM69.opponent * sOpp + WM69.teammates * sOwn
    + WM69.result * result, WM69.min, WM69.max)

const baselineShare = (age: number) => age >= WM70.adultFrom ? WM70.adultShare : WM70.shares.find((b) => age <= b.to)!.share
const growthRate = (age: number) => WM71.rates.find((b) => age <= b.to)?.rate ?? 0

/**
 * WM-70…WM-73 for every eligible clone (squads and free agents) and every academy clone with experience on the matchday (one
 * the user fielded, or one WM-24's shortage rule fielded) at the whole age of the season, from the matchday's experience (0 without
 * a start); from 30 the experience is added to E30 and
 * the decline years of the matchday are cut by its factor (WM-190); then Derived is rebuilt at the new
 * season point (WM-74, WM-123) and one stars-changed event is returned per clone and visible category
 * whose stars moved, in clone id then category order.
 */
export function applyDevelopment(session: Session, xp: ReadonlyMap<CloneId, number>): EngineEvent[] {
  const { world } = session
  const was = session.derived.point, now = seasonPoint(world)
  const managerAt = managersOf(world, session.pack)
  for (const c of Object.values(world.clones)) {
    const age = ageOf(c, world.season)
    if (age < WM39.eligibleAge && !xp.has(c.id)) continue
    const dev = c.development
    const u = ((xp.get(c.id) ?? 0) - baselineShare(age)) / WM70.matchdays
    const conversion = clamp(1 + Math.sign(u) * WM73.perZ * growthZ(c.potential), WM73.min, WM73.max)
    // WM-314: the manager of the club he belongs to, whoever picks the lineup; an average one changes nothing
    const develop = age <= WM75.youthMaxAge && c.clubId !== null ? managerAt(c.clubId)?.develop ?? 0 : 0
    dev.growthYears = clamp(dev.growthYears + growthRate(age) * conversion * (1 + Math.sign(u) * WM314.perZ * develop) * u, -WM71.min, WM71.max)
    if (age >= WM72.fromAge && u > 0) dev.declineDelay = Math.min(WM72.max, dev.declineDelay + WM72.perUnit * conversion * u)
    if (age >= WM190.fromAge) {
      dev.e30 += xp.get(c.id) ?? 0
      spareDecline(dev, was - c.birthSeason, now - c.birthSeason, dev.declineDelay + c.longevityShift)
    }
  }
  const before = session.derived
  session.derived = buildDerived(world)
  const events: EngineEvent[] = []
  for (const [cloneId, now] of session.derived.clones) {
    const was = before.clones.get(cloneId)
    if (!was) continue
    for (const category of VISIBLE_CATEGORIES) {
      const from = categoryStars(was.current, category), to = categoryStars(now.current, category)
      if (from !== to) events.push({ type: 'stars-changed', cloneId, clubId: world.clones[cloneId].clubId, category, from, to })
    }
  }
  return events
}
