// the key that opens a played match's report from a row of Fixtures or of a cup, the same key and words RoundResults' ResultRow
// gives its rows.
import type { ReactNode } from 'react'

import { t } from '../i18n/t.ts'

export function ReportOpen({ home, away, homeGoals, awayGoals, onOpen, children }: {
  home: string; away: string; homeGoals: number; awayGoals: number; onOpen: () => void; children: ReactNode
}) {
  return (
    <button
      type="button" className="round-open" data-testid="btn-open-report" onClick={onOpen}
      aria-label={t('report.open-row', { home, away, score: t('league.score', { home: homeGoals, away: awayGoals }) })}
    >{children}</button>
  )
}
