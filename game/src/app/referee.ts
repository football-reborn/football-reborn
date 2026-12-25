// WM-262, WM-264: the line naming when a referee took a match on his card. A friendly is named by its window day, a league match by
// its matchday, and a cup match by its cup and its display date.
import { cupDate, formatDate, t } from '../i18n/t.ts'
import type { RefereeMatchView } from '../worker/protocol.ts'

export function refereeMatchWhen(m: RefereeMatchView, season: number, competition: string): string {
  if (m.day !== null) return t('people.ref.friendly', { day: m.day })
  if (m.competition >= 8) return t('people.ref.cup', { cup: competition, date: formatDate(cupDate(season, m.matchday ?? 0)) })
  return t('people.ref.matchday', { matchday: m.matchday ?? 0 })
}
