// SeasonHistory: every finished season, newest first: each division's champion, each cup's winner, the user's club and finish, and
// the top scorers named through NameKey, so a clone who has retired keeps his name (DEC-25, §10.4).
import { useEffect, useState } from 'react'

import { request } from '../app/engine.ts'
import { useNav } from '../app/screens.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { NameKey } from '../components/NameKey.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { useClubName } from '../components/club-name.ts'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import type { HistoryView } from '../worker/protocol.ts'
import { cupName, divisionName, leagueName } from '../components/competition-names.ts'
import { divisionTier } from '../app/world-shape.ts'

export function SeasonHistory() {
  const nav = useNav()
  const clubs = useCareer((s) => s.clubs)
  const clubName = useClubName()
  const [view, setView] = useState<HistoryView | null>(null)
  useEffect(() => {
    let live = true
    void request<HistoryView>({ kind: 'query', body: { type: 'history' } }).then((v) => { if (live) setView(v) }, () => undefined)
    return () => { live = false }
  }, [])
  const division = (d: number) => {
    const c = clubs?.clubs.find((x) => x.division === d)
    return c ? `${leagueName(c.league)}, ${divisionName(c.league, divisionTier(d))}` : ''
  }
  const seasons = view ? [...view.seasons].sort((a, b) => b.season - a.season) : []
  return (
    <ScreenFrame name="history" title={t('history.title')} onBack={nav.back}>
      {view && seasons.length === 0 && <EmptyState text={t('history.none')} />}
      <div className="flex flex-col gap-4">
        {seasons.map((s) => (
          <section key={s.season} className="panel m-0" data-testid={`history-season-${s.season}`} data-champion={s.championId} data-position={s.userPosition ?? ''}>
            <h2 className="t-heading m-0 mb-2">{t('history.season', { season: s.season })}</h2>
            <p className="m-0 mb-2" data-testid="history-finish">
              {s.userClubId === null || s.userPosition === null ? t('history.finish-none') : t('history.finish', { position: s.userPosition, club: clubName(s.userClubId) })}
            </p>
            <h3 className="t-label m-0 mb-1 text-muted">{t('history.champions')}</h3>
            <dl className="m-0 mb-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              {(s.champions.length ? s.champions : [{ division: -1, clubId: s.championId }]).map((c) => (
                <div key={c.division} className="contents">
                  <dt className="text-muted">{c.division < 0 ? '' : division(c.division)}</dt>
                  <dd className="m-0" data-testid="history-champion" data-division={c.division} data-club={c.clubId}>{clubName(c.clubId)}</dd>
                </div>
              ))}
            </dl>
            {s.cups.length > 0 && (
              <>
                <h3 className="t-label m-0 mb-1 text-muted">{t('history.cups')}</h3>
                <dl className="m-0 mb-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                  {s.cups.map((c) => (
                    <div key={JSON.stringify(c.cup)} className="contents">
                      <dt className="text-muted">{cupName(c.cup)}</dt>
                      <dd className="m-0" data-testid="history-cup-winner" data-club={c.winnerId}>{clubName(c.winnerId)}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
            {s.topScorers.length > 0 && (
              <p className="m-0" data-testid="history-scorers">
                {t('history.scorers', { names: '' })}
                {s.topScorers.map((x, i) => <span key={x.cloneId}>{i > 0 ? ', ' : ''}{x.name ? <NameKey cloneId={x.cloneId} name={x.name} /> : null} ({x.goals})</span>)}
              </p>
            )}
          </section>
        ))}
      </div>
    </ScreenFrame>
  )
}
