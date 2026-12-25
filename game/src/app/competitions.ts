// The competitions of the world as Tables groups them: the leagues with their divisions, the national cups, the international cups.
import type { CompetitionOpen } from './screens.ts'
import type { CareerView, ClubRowView, CupId } from '../worker/protocol.ts'

export const SECTIONS = ['leagues', 'national', 'international'] as const
export type Section = (typeof SECTIONS)[number]

/** A league's divisions in ascending id, the Liga Prima first (runtime-design §19.1). */
export interface LeagueDivisions { league: number; divisions: number[] }

/** The world's leagues and their divisions, read from the club list, each in ascending id. */
export function worldDivisions(clubs: readonly ClubRowView[]): LeagueDivisions[] {
  const by = new Map<number, Set<number>>()
  for (const c of clubs) {
    const set = by.get(c.league) ?? new Set<number>()
    set.add(c.division)
    by.set(c.league, set)
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([league, d]) => ({ league, divisions: [...d].sort((a, b) => a - b) }))
}

/** A cup's section: a league's own cup is national, a continental cup international. */
export const cupSection = (cup: CupId): Section => (cup.kind === 'league' ? 'national' : 'international')

/**
 * the competition of the user's next match. His league matchday plays before the cup date that follows it (WM-136), so the next
 * match is a cup tie only when no league fixture comes before it; otherwise his division.
 */
export function nextCompetition(c: CareerView): CompetitionOpen {
  const cup = c.nextCup
  if (cup && (!c.nextFixture || cup.date < c.nextFixture.matchday)) return { section: cupSection(cup.cup) as 'national' | 'international', cup: cup.cup }
  return { section: 'leagues' }
}
