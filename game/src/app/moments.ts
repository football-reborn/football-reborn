// The season's moments in words (runtime-design §12.1): the headline and the line of each moment of the user's club, its tone for
// the full-screen moment (the sombre one for a relegation and for leaving the world), and its key. Plain TypeScript, so the news
// page and the node tests read it.
import { cupName, divisionText } from '../components/competition-names.ts'
import { cupKey } from '../components/cup-steps.ts'
import { cupDate, formatDate, t } from '../i18n/t.ts'
import type { Moment } from '../worker/protocol.ts'
import { divisionTier } from './world-shape.ts'

/** The moment's look: a celebration in the colour of what was won, or the sombre look of a fall. */
export type MomentTone = 'title' | 'promoted' | 'qualified' | 'cup-national' | 'cup-international' | 'relegated'

/** One moment's key in its season: its kind and, for a cup won or a continental place, the cup. */
export const momentKey = (m: Moment): string => `${m.season}:${m.kind}:${m.cup ? cupKey(m.cup) : '-'}`

/** WM-128: a relegation from a Liga Secunda takes the club out of the world. */
const leaves = (m: Moment): boolean => m.kind === 'relegated' && divisionTier(m.division) === 1

export function momentTone(m: Moment): MomentTone {
  if (m.kind === 'cup-won') return m.cup?.kind === 'league' ? 'cup-national' : 'cup-international'
  return m.kind
}

/** The moment's headline: what the club won or where it goes. */
export function momentHeadline(m: Moment): string {
  switch (m.kind) {
    case 'title': return t('moment.title', { division: divisionText(m.division) })
    // §19.1: a league's Liga Prima and Liga Secunda are its two divisions, the Liga Prima first
    case 'promoted': return t('moment.promoted', { division: divisionText(m.division - 1) })
    case 'relegated': return leaves(m) ? t('moment.leaves', { division: divisionText(m.division) }) : t('moment.relegated', { division: divisionText(m.division + 1) })
    case 'qualified': return m.cup ? t('moment.qualified', { cup: cupName(m.cup) }) : t('moment.qualified-open')
    case 'cup-won': return m.cup ? t('moment.cup-won', { cup: cupName(m.cup) }) : ''
  }
}

/** The line under the headline: when it was decided, and what follows when that is not plain. */
export function momentLine(m: Moment): string {
  if (m.kind === 'cup-won') return t('moment.decided-cup', { date: formatDate(cupDate(m.season, m.date ?? m.matchday)) })
  const decided = t('moment.decided', { matchday: m.matchday })
  if (leaves(m)) return `${decided}. ${t('moment.leaves-line')}`
  if (m.kind === 'qualified' && !m.cup) return `${decided}. ${t('moment.qualified-open-line')}`
  return decided
}
