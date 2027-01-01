// HomeStarters (UI-036, GQ-6): before a matchday or, on the cup day, the cup match the Home lists the user's eleven from the lineup
// query, each with his slot, name and condition (WM-79), and an injury when he has one. Low condition is shown, never a reason to
// stop (GQ-6). It also reads the user's division's table ahead of the Tables tab. One head row names the condition column above the
// bars.
import { useEffect, useState } from 'react'

import { request } from '../app/engine.ts'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useLeague } from '../stores/league.ts'
import type { LineupView } from '../worker/protocol.ts'
import { ConditionBar } from './ConditionBar.tsx'
import { InjuryTag } from './InjuryTag.tsx'
import { NameKey } from './NameKey.tsx'
import { PositionCode } from './PositionCode.tsx'

export function HomeStarters() {
  const career = useCareer((s) => s.career)
  const [view, setView] = useState<LineupView | null>(null)
  const version = career?.version ?? -1, division = career?.division ?? -1
  const inMatch = career?.phase.name === 'matchday' || career?.phase.name === 'cup-day'
  useEffect(() => { if (inMatch) void request<LineupView>({ kind: 'query', body: { type: 'lineup' } }).then(setView, () => setView(null)) }, [version, inMatch])
  // the user's division's table is read at each new career version while Home shows, so the Tables tab opens on it at once (P6)
  useEffect(() => { if (version >= 0) void useLeague.getState().loadTable(version, division) }, [version, division])
  if (!inMatch || !view) return null
  return (
    <section className="panel" data-testid="home-starters">
      {/* the head names the condition column once, above the bars */}
      <div className="starter-cols mb-1" data-testid="home-starters-head">
        <h2 className="t-label col-span-2 m-0 text-muted">{t('home.starters')}</h2>
        {!view.auto && <span className="t-label justify-self-end text-muted">{t('card.condition')}</span>}
      </div>
      {view.auto
        ? <p className="m-0">{t('home.starters-auto')}</p>
        : (
            <ul className="m-0 list-none p-0">
              {view.starters.map((s) => (
                <li key={s.slotIndex} className="starter-cols py-1" data-testid={`starter-${s.cloneId}`} data-condition={s.condition}>
                  <span className="t-label text-muted"><PositionCode id={s.slot} /></span>
                  <span className="min-w-0"><NameKey cloneId={s.cloneId} name={s.name} /> <InjuryTag matchdays={s.injuredFor} /></span>
                  <ConditionBar value={s.condition} />
                </li>
              ))}
            </ul>
          )}
    </section>
  )
}
