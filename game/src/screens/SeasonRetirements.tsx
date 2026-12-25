// SeasonRetirements (WM-36, WM-40, WM-148): the clones who retired at the last rollover, each with his name through NameKey
// (DEC-25), his age, the clubs of his record, his seasons and goals, and the season his DNA returns to the draw.
import { useEffect, useState } from 'react'

import { request } from '../app/engine.ts'
import { useNav } from '../app/screens.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { NameKey } from '../components/NameKey.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { useClubName } from '../components/club-name.ts'
import { t } from '../i18n/t.ts'
import type { RetirementsView } from '../worker/protocol.ts'

export function SeasonRetirements() {
  const nav = useNav()
  const clubName = useClubName()
  const [view, setView] = useState<RetirementsView | null>(null)
  useEffect(() => {
    let live = true
    void request<RetirementsView>({ kind: 'query', body: { type: 'retirements' } }).then((v) => { if (live) setView(v) }, () => undefined)
    return () => { live = false }
  }, [])
  return (
    <ScreenFrame name="retirements" title={view?.season ? t('retirements.title', { season: view.season }) : t('retirements.open')} onBack={nav.back}>
      {view && view.rows.length === 0 && <EmptyState text={t('retirements.none')} />}
      {view && view.rows.length > 0 && (
        <ul className="rows m-0 list-none p-0 -mx-4" data-testid="retirements-list">
          {view.rows.map((r) => (
            <li key={r.cloneId} className="table-row flex flex-col gap-1 px-4 py-2" data-testid={`retired-${r.cloneId}`} data-returns={r.returnsSeason} data-age={r.age}>
              <span className="font-semibold" data-testid="retired-name">{r.name ? <NameKey cloneId={r.cloneId} name={r.name} /> : null}</span>
              <span className="t-data" data-testid="retired-record">{t('retirements.age', { age: r.age })} · {t('retirements.record', { seasons: t('retirements.seasons', { count: r.seasons }), goals: t('retirements.goals', { count: r.goals }) })}</span>
              {r.clubs.length > 0 && <span className="text-muted" data-testid="retired-clubs">{t('retirements.clubs', { clubs: r.clubs.map(clubName).filter(Boolean).join(', ') })}</span>}
              <span data-testid="retired-returns">{t('retirements.returns', { season: r.returnsSeason })}</span>
            </li>
          ))}
        </ul>
      )}
    </ScreenFrame>
  )
}
