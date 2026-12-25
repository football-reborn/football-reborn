// A phase's date and name, as the Home, the coach, the newspaper and the transfers write them; and a season's years.
import type { Key } from '../i18n/en.ts'
import { cupDate, matchdayDate, summerDayDate, t, winterDayDate } from '../i18n/t.ts'
import type { CareerView } from '../worker/protocol.ts'

/** The phase's date line (runtime-design §12.9). The cup day's date is its cup match's. */
export function phaseDate(c: CareerView): Date | null {
  const p = c.phase
  if (p.name === 'summer-window' && p.day !== null) return summerDayDate(c.season, p.day)
  if (p.name === 'winter-window' && p.day !== null) return winterDayDate(c.season, p.day)
  if (p.name === 'matchday' && p.matchday !== null) return matchdayDate(c.season, p.matchday)
  if (p.name === 'cup-day') return c.nextCup ? cupDate(c.season, c.nextCup.date) : null
  return null
}

export const phaseText = (c: CareerView): string => t(`phase.${c.phase.name}` as Key, { day: c.phase.day ?? 0, matchday: c.phase.matchday ?? 0 })

/** Season s runs in the football year 7862 + s / 7863 + s (runtime-design §12.4). */
export const seasonYears = (s: number) => t('card.season-years', { from: 7862 + s, to: String((7863 + s) % 100).padStart(2, '0') })
