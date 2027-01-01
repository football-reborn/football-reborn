// A retired clone's record in the Almanac of the world (WM-148): its clubs with the seasons at each, its totals, the best season,
// its trophies and the seasons it topped the scorers, then every season with its starts, goals and average rating, and the career's
// in the table's foot. Its legend's row opens the legend's page on its Player part. The record never changes once written; no star
// or stature (P3), and of the ratings only the averages.
import { useEffect } from 'react'

import { useNav } from '../app/screens.ts'
import { CloneName } from '../components/CloneName.tsx'
import { halfPoint } from '../components/RatingBadge.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { t } from '../i18n/t.ts'
import { useAlmanac } from '../stores/almanac.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { Panel, clubText } from './almanac-parts.tsx'
import { seasonYears } from '../app/phase.ts'
import { competitionText } from '../components/competition-names.ts'

export function AlmanacClone({ cloneId }: { cloneId: number }) {
  const nav = useNav()
  const record = useAlmanac((s) => s.records[cloneId] ?? null)
  const clubs = useCareer((s) => s.clubs?.clubs ?? [])
  const mode = useNames((s) => s.mode)
  useEffect(() => { void useAlmanac.getState().openRecord(cloneId) }, [cloneId])
  const r = record
  // a dash for an average the record does not hold: a season with no start, a season an old save wrote, a career holding one
  const rating = (value: number | null) => (value === null ? t('card.no-rating') : t('card.rating', { value: halfPoint(value) }))
  return (
    <ScreenFrame name="almanac-clone" title={t('almanac.record-title')} onBack={nav.back}>
      {r && (
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="m-0 text-[22px] font-bold" data-testid="record-name"><CloneName name={r.name} /></h2>
            <p className="t-label m-0 text-muted" data-testid="record-sub">
              {t('almanac.record-sub', { code: `${r.name.dnaCode}-${r.name.generation}`, born: seasonYears(r.birthSeason), retired: seasonYears(r.retiredSeason) })}
            </p>
            {r.name.dnaName !== null && (
              <button
                type="button" className="btn btn-back mt-2" data-testid="btn-record-legend"
                onClick={() => { useAlmanac.getState().setLegendPart(r.dnaId, 'player'); nav.push({ name: 'almanac-legend', dnaId: r.dnaId }) }}
              >
                {t('almanac.open-legend')}
              </button>
            )}
          </div>
          <Panel title={t('almanac.clubs')} id="record-clubs">
            <ul className="m-0 list-none p-0">
              {r.clubs.map((c) => (
                <li key={c.clubId ?? 'none'} className="flex justify-between gap-3" data-testid="record-club" data-club={c.clubId ?? ''}>
                  <span>{clubText(clubs, c.clubId, mode)}</span><span className="t-data">{t('almanac.seasons-count', { count: c.seasons })}</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title={t('almanac.totals')} id="record-totals">
            <p className="m-0" data-testid="record-totals-text" data-starts={r.totals.starts} data-goals={r.totals.goals} data-seasons={r.seasons.length}>
              {t('almanac.totals-text', {
                seasons: t('almanac.seasons-count', { count: r.seasons.length }),
                starts: t('almanac.starts-count', { count: r.totals.starts }),
                goals: t('almanac.goals-count', { count: r.totals.goals }),
              })}
            </p>
            {r.best && (
              <p className="m-0" data-testid="record-best">
                {t('almanac.best', {
                  season: seasonYears(r.best.season),
                  starts: t('almanac.starts-count', { count: r.best.starts }),
                  goals: t('almanac.goals-count', { count: r.best.goals }),
                })}
              </p>
            )}
            {r.topScorerSeasons.length > 0 && <p className="m-0" data-testid="record-top-scorer">{t('almanac.top-scorer', { seasons: r.topScorerSeasons.map(seasonYears).join(', ') })}</p>}
          </Panel>
          <Panel title={t('almanac.trophies')} id="record-trophies">
            {r.trophies.length === 0
              ? <p className="m-0 text-muted">{t('almanac.no-trophies')}</p>
              : (
                  <ul className="m-0 list-none p-0" data-count={r.trophies.length}>
                    {r.trophies.map((x, i) => <li key={i} className="wrap-anywhere" data-testid="record-trophy">{seasonYears(x.season)} {competitionText(clubs, x.competition)}</li>)}
                  </ul>
                )}
          </Panel>
          <Panel title={t('almanac.seasons')} id="record-seasons">
            <div className="stats-scroll -mx-1">
              <table className="stats-table" data-testid="record-table">
                <thead>
                  <tr>
                    <th scope="col">{t('almanac.head.season')}</th><th scope="col" className="stats-club">{t('almanac.head.club')}</th>
                    <th scope="col">{t('almanac.head.starts')}</th><th scope="col">{t('almanac.head.goals')}</th>
                    <th scope="col" title={t('card.average')}>{t('card.col.average')}</th>
                  </tr>
                </thead>
                <tbody>
                  {r.seasons.map((s) => (
                    s.clubs.length
                      ? s.clubs.map((c, i) => (
                          <tr key={`${s.season}-${c.clubId}`} className={i < s.clubs.length - 1 ? 'stats-moved' : undefined}
                            data-testid={i === 0 ? 'record-season' : `card-past-${s.season}-club-${c.clubId}`} data-season={i === 0 ? s.season : undefined} data-club={c.clubId}>
                            {i === 0 ? <th scope="row">{seasonYears(s.season)}</th> : <th scope="row"><span className="sr-only">{seasonYears(s.season)}</span></th>}
                            <td className="stats-club">{clubText(clubs, c.clubId, mode)}</td><td>{c.starts}</td><td>{c.goals}</td>
                            <td data-testid={i === 0 ? 'record-season-average' : undefined}>{rating(c.averageRating)}</td>
                          </tr>
                        ))
                      : (
                          <tr key={s.season} data-testid="record-season" data-season={s.season}>
                            <th scope="row">{seasonYears(s.season)}</th><td className="stats-club">{clubText(clubs, s.clubId, mode)}</td><td>{s.starts}</td><td>{s.goals}</td>
                            <td data-testid="record-season-average">{rating(s.averageRating)}</td>
                          </tr>
                        )
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">{t('card.career')}</th><td />
                    <td>{r.totals.starts}</td><td>{r.totals.goals}</td>
                    <td data-testid="record-career-average">{rating(r.totals.averageRating)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Panel>
        </div>
      )}
    </ScreenFrame>
  )
}
