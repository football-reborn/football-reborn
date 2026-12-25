// The end of a legend's playing career, read from its Almanac entry. The runtime pack carries it as a fact
// (the year the last season ended, or that the legend still plays), and the engine turns it into the clone's
// longevity shift (WM-189). The rules are those of the career-end measurement: a comeback row is not part
// of the career; a legend still plays when it has a row of the season before the Almanac's year or later, or a stay
// with no end opened in the seven years before it; a last season known only as a period of a stay with no end leaves
// the end unknown.
import type { AlmanacLegend } from './almanac.ts'
import { seasonStart } from './seasons.ts'

/** `year`: the end year of the last season played (its start year + 1), or the Almanac's year for a legend still playing. */
export interface CareerEnd { year: number; playing: boolean }

/** Years before the Almanac's year: the last season that still counts as playing, the opening of a stay with no end that does. */
export const PLAYING_WITHIN = { season: 1, openStay: 7 } as const

const clubOf = (r: { club?: number; clubName?: string }) => r.club ?? r.clubName

/** The career end of `legend` in the Almanac built in `today`; null when it has no season or its last season has no known end. */
export function careerEnd(legend: AlmanacLegend | undefined, today: number): CareerEnd | null {
  if (!legend) return null
  const starts = legend.seasons.filter((r) => !r.comeback).map((r) => seasonStart(r.season))
  const last = starts.length ? Math.max(...starts) : null
  const openStay = legend.stays.some((t) => !t.review && t.from !== undefined && t.to === undefined && t.from >= today - PLAYING_WITHIN.openStay)
  if ((last !== null && last >= today - PLAYING_WITHIN.season) || openStay) return { year: today, playing: true }
  if (last === null) return null
  const lastRows = legend.seasons.filter((r) => seasonStart(r.season) === last)
  const unknown = lastRows.every((r) => r.source === 'period') && lastRows.some((r) =>
    legend.stays.some((t) => clubOf(t) === clubOf(r) && t.from !== undefined && t.to === undefined && Math.abs(t.from - last) <= 1))
  return unknown ? null : { year: last + 1, playing: false }
}
