// WM-248: the shape of the world on screen, each league's WM-124 area and whether the leagues keep their Liga Secunda. A league's
// name is its area's; a division's tier and league come from its id, 2l + tier with Liga Secunda and l without. The career's view
// gives the shape once the career exists, New Career's drawn world before it, and today's four-league world otherwise.
import { useCareer } from '../stores/career.ts'
import { useSession } from '../stores/session.ts'

export interface Shape { areas: readonly number[]; names: readonly (string | null)[]; secunda: boolean }

const FOUR: Shape = { areas: [0, 1, 2, 3], names: [null, null, null, null], secunda: true }

export function worldShape(): Shape {
  const career = useCareer.getState().career
  if (career) return { areas: career.areas, names: (career.areaNames ?? []).map((n) => (n === '' ? null : n)), secunda: career.secunda }
  const draw = useSession.getState().draw
  if (draw && draw.leagues.length > 0) return { areas: draw.leagues.map((l) => l.area), names: draw.leagues.map((l) => l.name ?? null), secunda: draw.leagues[0].divisions.length === 2 }
  return FOUR
}

/** The WM-124 area of league `league`, which names it. */
export const leagueArea = (league: number): number => worldShape().areas[league] ?? league
/** The almanac's own name for league `league`, or null when the almanac has none. */
export const leagueOwnName = (league: number): string | null => worldShape().names[league] ?? null
/** The tier of a division: 0 the Liga Prima, 1 the Liga Secunda; every division is a Liga Prima in a world without Liga Secunda. */
export const divisionTier = (division: number): number => (worldShape().secunda ? division % 2 : 0)
/** The league a division belongs to. */
export const divisionLeague = (division: number): number => (worldShape().secunda ? Math.floor(division / 2) : division)
