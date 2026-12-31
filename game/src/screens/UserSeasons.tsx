// G418: the user's seasons by the managers he had: the manager at work first, then his retired managers newest first, each with
// his seasons, trophies and best league finish; under each manager his finished seasons newest first with club, league, final
// place and the trophies won that season. Reads what the career already keeps (WM-238), so a running career shows past seasons.
import { useEffect, useState } from 'react'

import { request } from '../app/engine.ts'
import { useNav } from '../app/screens.ts'
import { CloneName } from '../components/CloneName.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { competitionText, divisionText } from '../components/competition-names.ts'
import { formatOrdinal, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import type { UserSeasonsView } from '../worker/protocol.ts'
import { clubText } from './almanac-parts.tsx'

export function UserSeasons() {
  const nav = useNav()
  const clubs = useCareer((s) => s.clubs?.clubs ?? [])
  const mode = useNames((s) => s.mode)
  const [view, setView] = useState<UserSeasonsView | null>(null)
  useEffect(() => {
    let live = true
    void request<UserSeasonsView>({ kind: 'query', body: { type: 'user-seasons' } }).then((v) => { if (live) setView(v) }, () => undefined)
    return () => { live = false }
  }, [])
  const managers = view?.managers ?? []
  return (
    <ScreenFrame name="user-seasons" title={t('seasons.title')} onBack={nav.back} wide="split">
      {view && managers.length === 0 && <EmptyState text={t('history.none')} testId="user-seasons-none" />}
      <div className={`grid gap-4${managers.length > 1 ? ' min-[900px]:grid-cols-2' : ''}`}>
        {managers.map((m) => (
          <section
            key={`${m.name.dnaCode}-${m.name.generation}-${m.retiredSeason ?? 'now'}`} className="panel m-0"
            data-testid="user-seasons-manager" data-seasons={m.seasons.length} data-trophies={m.trophies}
          >
            <h2 className="m-0 text-[22px] font-bold"><CloneName name={m.name} /></h2>
            <p className="t-label m-0 mt-1 text-muted" data-testid="user-seasons-summary">
              {[
                t('almanac.seasons-count', { count: m.seasons.length }),
                t('almanac.trophies-count', { count: m.trophies }),
                ...(m.best ? [t('seasons.best', { place: formatOrdinal(m.best.place), league: divisionText(m.best.division) })] : []),
              ].join(' · ')}
            </p>
            <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
              {m.seasons.map((s) => (
                <li key={s.season} className="flex min-w-0 flex-col gap-0.5" data-testid="user-season" data-season={s.season} data-place={s.place ?? ''} data-division={s.division ?? ''}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 font-semibold wrap-anywhere">{s.clubId === null ? t('history.finish-none') : clubText(clubs, s.clubId, mode)}</span>
                    {s.place !== null && <span className="t-data shrink-0" data-testid="user-season-place">{formatOrdinal(s.place)}</span>}
                  </div>
                  <span className="t-label wrap-anywhere text-muted">
                    {t('history.season', { season: s.season })}
                    {s.division !== null && <>{' · '}<span data-testid="user-season-division">{divisionText(s.division)}</span></>}
                  </span>
                  {s.trophies.length > 0 && (
                    <span className="t-label wrap-anywhere text-accent" data-testid="user-season-trophies">
                      {t('almanac.trophies')}:{' '}
                      {s.trophies.map((competition, i) => (
                        <span key={`${competition}-${i}`} data-testid="user-season-trophy">{i > 0 ? ' · ' : ''}{competitionText(clubs, competition)}</span>
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </ScreenFrame>
  )
}
