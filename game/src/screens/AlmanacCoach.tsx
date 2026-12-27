// A coach's record in the Almanac of the world (WM-238, G366), a retired coach's or a manager at work's: his clubs with the seasons at
// each, his totals, then every season with the club he managed, its final league place and division, and the trophies he won that
// season under it. A record of the user's own manager says so; a manager at work's also names his club and totals his seasons so far.
// The retired record never changes once written; no star or attribute (P3). From his card, Back reopens the card over the screen it
// was opened on.
import { useEffect, useState } from 'react'

import { request } from '../app/engine.ts'
import { useNav } from '../app/screens.ts'
import { CloneName } from '../components/CloneName.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { t, formatOrdinal } from '../i18n/t.ts'
import { useAlmanac } from '../stores/almanac.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { usePeople } from '../stores/people.ts'
import type { ClubId, ManagerRecordView, RetiredCoachView } from '../worker/protocol.ts'
import { Panel, clubText } from './almanac-parts.tsx'
import { seasonYears } from '../app/phase.ts'
import { competitionText, divisionText } from '../components/competition-names.ts'

export function AlmanacCoach({ record }: { record: number }) {
  const nav = useNav()
  const r = useAlmanac((s) => s.coachRecords[record] ?? null)
  useEffect(() => { void useAlmanac.getState().openCoachRecord(record) }, [record])
  return (
    <ScreenFrame name="almanac-coach" title={t('almanac.coach-title')} onBack={nav.back}>
      {r && (
        <RecordBody
          r={r}
          sub={t('almanac.record-sub', { code: `${r.name.dnaCode}-${r.name.generation}`, born: seasonYears(r.birthSeason), retired: seasonYears(r.retiredSeason) })}
          work={null}
          totalsKey="almanac.coach-totals"
        />
      )}
    </ScreenFrame>
  )
}

/** a manager at work's record, read by his club as the person card reads it; from a card, Back reopens the card. */
export function AlmanacManager({ clubId, fromCard }: { clubId: number; fromCard?: true }) {
  const nav = useNav()
  const version = useCareer((s) => s.career?.version ?? -1)
  const clubs = useCareer((s) => s.clubs?.clubs ?? [])
  const mode = useNames((s) => s.mode)
  const [read, setRead] = useState<{ key: string; view: ManagerRecordView | 'gone' } | null>(null)
  const key = `${version}:${clubId}`
  useEffect(() => {
    let live = true
    void request<ManagerRecordView>({ kind: 'query', body: { type: 'manager-record', clubId: clubId as ClubId } }).then(
      (view) => { if (live) setRead({ key, view }) },
      () => { if (live) setRead({ key, view: 'gone' }) },
    )
    return () => { live = false }
  }, [key, clubId])
  const r = read?.key === key && read.view !== 'gone' ? read.view : null
  const back = () => {
    nav.back()
    if (fromCard) usePeople.getState().open({ kind: 'manager', clubId })
  }
  return (
    <ScreenFrame name="almanac-manager" title={t('almanac.manager-title')} onBack={back}>
      {r && (
        <RecordBody
          r={r}
          sub={t('almanac.manager-sub', { code: `${r.name.dnaCode}-${r.name.generation}`, born: seasonYears(r.birthSeason) })}
          work={t('almanac.at-work', { club: clubText(clubs, r.clubId, mode) })}
          totalsKey="almanac.coach-totals-now"
        />
      )}
    </ScreenFrame>
  )
}

function RecordBody({ r, sub, work, totalsKey }: {
  r: RetiredCoachView | ManagerRecordView
  sub: string
  work: string | null
  totalsKey: 'almanac.coach-totals' | 'almanac.coach-totals-now'
}) {
  const clubs = useCareer((s) => s.clubs?.clubs ?? [])
  const mode = useNames((s) => s.mode)
  const clubCount = r.clubs.filter((c) => c.clubId !== null).length
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2 className="m-0 text-[22px] font-bold" data-testid="coach-record-name"><CloneName name={r.name} /></h2>
        <p className="t-label m-0 text-muted" data-testid="coach-record-sub">{sub}</p>
        {r.user && <p className="t-label m-0 mt-1" data-testid="coach-record-user">{t('almanac.your-manager')}</p>}
        {work !== null && <p className="t-label m-0 mt-1 text-muted" data-testid="coach-record-work">{work}</p>}
      </div>
      <Panel title={t('almanac.clubs')} id="coach-record-clubs">
        <ul className="m-0 list-none p-0">
          {r.clubs.map((c) => (
            <li key={c.clubId ?? 'none'} className="flex justify-between gap-3" data-testid="coach-record-club" data-club={c.clubId ?? ''}>
              <span>{clubText(clubs, c.clubId, mode)}</span><span className="t-data">{t('almanac.seasons-count', { count: c.seasons })}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title={t('almanac.totals')} id="coach-record-totals">
        <p className="m-0" data-testid="coach-record-totals-text" data-seasons={r.seasons.length} data-clubs={clubCount} data-trophies={r.trophies.length}>
          {t(totalsKey, {
            seasons: t('almanac.seasons-count', { count: r.seasons.length }),
            clubs: t('almanac.clubs-count', { count: clubCount }),
            trophies: t('almanac.trophies-count', { count: r.trophies.length }),
          })}
        </p>
      </Panel>
      <Panel title={t('almanac.seasons')} id="coach-record-seasons">
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {[...r.seasons].reverse().map((s) => (
            <li key={s.season} className="flex min-w-0 flex-col gap-0.5" data-testid="coach-record-season" data-season={s.season} data-place={s.place ?? ''} data-division={s.division ?? ''}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 wrap-anywhere">
                  <span className="t-data">{seasonYears(s.season)}</span>{' '}
                  <span>{clubText(clubs, s.clubId, mode)}</span>
                </span>
                {s.place !== null && <span className="t-data shrink-0" data-testid="coach-record-place">{formatOrdinal(s.place)}</span>}
              </div>
              {s.division !== null && <span className="t-label wrap-anywhere text-muted" data-testid="coach-record-division">{divisionText(s.division)}</span>}
              {s.trophies.length > 0 && (
                <span className="t-label wrap-anywhere text-accent" data-testid="coach-record-season-trophies">
                  {t('almanac.trophies')}:{' '}
                  {s.trophies.map((competition, i) => (
                    <span key={`${competition}-${i}`} data-testid="coach-record-trophy">{i > 0 ? ' · ' : ''}{competitionText(clubs, competition)}</span>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  )
}
