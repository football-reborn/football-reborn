// a manager's name and a referee's name are keys that open their card, a sheet over the page as page 150's coach card. The
// manager's card: his name under the names switch, his DNA code, age and nation, the club with his seasons there, the club's league
// record this season and the trophies of his seasons, the formations he knows, his preferred first, his four values and his six
// sliders. The key beside Back opens his seasons and trophies in the Almanac, whose Back reopens the card; none while a followed
// match is open. The referee's card: his name, code and nation, and the season's matches he refereed with their cards and
// penalties. A referee clone has no age (WM-236), so his card shows none.
import { useEffect, useRef, useState } from 'react'

import { request } from '../app/engine.ts'
import { refereeMatchWhen } from '../app/referee.ts'
import { useNav } from '../app/screens.ts'
import { countryName } from '../i18n/countries.ts'
import { cloneNameText } from '../i18n/names.ts'
import { withShown } from '../i18n/row-label.ts'
import { formatFixed, formatStars, t } from '../i18n/t.ts'
import { useClubName } from './club-name.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { useManager, usePeople, type PersonCard } from '../stores/people.ts'
import type { CloneNameView, ManagerCardView, RefereeCardView, RefereeMatchView } from '../worker/protocol.ts'
import type { Key } from '../i18n/en.ts'
import { CloneName } from './CloneName.tsx'
import { seasonYears } from '../app/phase.ts'
import { STYLE_KEYS, StyleSteps } from './StyleSteps.tsx'
import { competitionText } from './competition-names.ts'

/** A name that opens a person's card: a 44 px tap target, underlined as the decisions' names. */
function PersonKey({ name, card, label, testId, data }: { name: CloneNameView; card: PersonCard; label: string; testId: string; data: Record<string, string | number> }) {
  const open = usePeople((s) => s.open)
  const shown = usePeople((s) => s.shown)
  const mode = useNames((s) => s.mode)
  const ref = useRef<HTMLButtonElement>(null)
  const opened = useRef(false)
  useEffect(() => { if (shown === null && opened.current) { opened.current = false; ref.current?.focus() } }, [shown])
  const attrs = Object.fromEntries(Object.entries(data).map(([k, v]) => [`data-${k}`, String(v)]))
  return (
    <button
      ref={ref} type="button" className="btn-text name-link person-key" data-testid={testId} aria-label={withShown(cloneNameText(name, mode), label)} {...attrs}
      onClick={() => { opened.current = true; open(card) }}
    ><CloneName name={name} /></button>
  )
}

/** the manager of `clubId` by name, a key to his card; nothing at a club with no manager, or `fallback` (Home's Manager row names
 *  him while the managers are read). `line` adds "Manager:" before it, `age` his age after it. */
export function ManagerKey({ clubId, testId = 'manager-key', line = false, age = false, fallback = null }: {
  clubId: number; testId?: string; line?: boolean; age?: boolean; fallback?: React.ReactNode
}) {
  const m = useManager(clubId)
  const mode = useNames((s) => s.mode)
  const club = useClubName()(clubId)
  if (!m) return <>{fallback}</>
  const name = cloneNameText(m.name, mode)
  const key = (
    <PersonKey
      name={m.name} card={{ kind: 'manager', clubId }} testId={testId} data={{ club: clubId, user: String(m.user) }}
      label={t('people.manager-open', { name, club })}
    />
  )
  if (!line) return key
  const [before, after] = t('people.manager', { name: '\u0000' }).split('\u0000')
  return <>{before}{key}{after}{age && <span className="t-data" data-testid="manager-age" data-age={m.age}> · {t('people.manager-age', { age: m.age })}</span>}</>
}

/** a match's referee by name, a key to his card, after "Referee:". */
export function RefereeKey({ name, testId = 'referee-key' }: { name: CloneNameView; testId?: string }) {
  const mode = useNames((s) => s.mode)
  const [before, after] = t('match.referee', { name: '\u0000' }).split('\u0000')
  return (
    <>{before}<PersonKey
      name={name} card={{ kind: 'referee', code: name.dnaCode }} testId={testId} data={{ code: name.dnaCode }}
      label={t('people.referee-open', { name: cloneNameText(name, mode) })}
    />{after}</>
  )
}

/** The open person card, over every screen and the match page; read again when the career moves while it is open. */
export function PersonCardHost() {
  const shown = usePeople((s) => s.shown)
  const close = usePeople((s) => s.close)
  const version = useCareer((s) => s.career?.version ?? -1)
  const followed = useCareer((s) => s.career?.followed ?? false)
  const push = useNav((n) => n.push)
  const [read, setRead] = useState<{ key: string; view: ManagerCardView | RefereeCardView | 'gone' } | null>(null)
  const key = shown ? `${version}:${shown.kind}:${shown.kind === 'manager' ? shown.clubId : shown.code}` : ''
  useEffect(() => {
    if (!shown) return
    let live = true
    const body = shown.kind === 'manager' ? { type: 'manager-card' as const, clubId: shown.clubId as never } : { type: 'referee-card' as const, code: shown.code }
    void request<ManagerCardView | RefereeCardView>({ kind: 'query', body }).then(
      (view) => { if (live) setRead({ key, view }) },
      () => { if (live) setRead({ key, view: 'gone' }) },
    )
    return () => { live = false }
  }, [key, shown])
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!shown) return
    back.current?.focus()
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [shown, close])
  if (!shown) return null
  const view = read?.key === key ? read.view : null
  return (
    <div className="sheet-backdrop sheet-person" onClick={close}>
      <div
        role="dialog" aria-modal="true" aria-labelledby="person-card-name" className="sheet" data-testid={`dialog-${shown.kind}`}
        data-ready={view && view !== 'gone' ? 'true' : 'false'} onClick={(e) => e.stopPropagation()}
      >
        {view && view !== 'gone' && view.kind === 'manager-card' && <ManagerCard card={view} />}
        {view && view !== 'gone' && view.kind === 'referee-card' && <RefereeCard card={view} />}
        <div className="sheet-foot mt-6 flex justify-end gap-3">
          {view && view !== 'gone' && view.kind === 'manager-card' && !followed && (
            <button
              type="button" className="btn mr-auto" data-testid="btn-manager-record"
              onClick={() => { close(); push({ name: 'almanac-manager', clubId: view.clubId, fromCard: true }) }}
            >{t('people.card.record-key')}</button>
          )}
          <button ref={back} type="button" className="btn" data-testid="btn-close-person" onClick={close}>{t('app.back')}</button>
        </div>
      </div>
    </div>
  )
}

function ManagerCard({ card }: { card: ManagerCardView }) {
  const club = useClubName()(card.clubId)
  const clubs = useCareer((s) => s.clubs?.clubs ?? [])
  const nation = card.nationality === null ? null : countryName(card.nationality)
  const code = `${card.name.dnaCode}-${card.name.generation}`
  const r = card.record
  const reputation = formatStars(card.reputation)
  return (
    <>
      <h2 id="person-card-name" className="t-heading m-0" data-testid="manager-card-name"><CloneName name={card.name} /></h2>
      <p className="t-label m-0 text-muted" data-testid="manager-card-sub" data-age={card.age} data-nation={card.nationality ?? ''}>
        {nation === null ? t('people.card.sub-no-nation', { code, age: card.age }) : t('people.card.sub', { code, age: card.age, nation })}
      </p>
      {card.user && <p className="t-label m-0 mt-1 text-own" data-testid="manager-card-user">{t('people.card.your')}</p>}
      {/* WM-223: from 56, that he may retire at the season's end, the line Home's Manager row shows, with no chance */}
      {card.retireChance !== null && (
        <p className="t-label m-0 mt-1 text-muted" data-testid="manager-card-retire">
          {t('home.manager-may-retire')}
        </p>
      )}
      <dl className="mt-4 grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2">
        <dt className="t-label text-muted">{t('people.card.club')}</dt>
        <dd className="m-0" data-testid="manager-card-club" data-club={card.clubId}>
          {club} <span className="text-muted" data-testid="manager-card-seasons" data-seasons={card.seasons}>· {t('people.card.seasons', { count: card.seasons })}</span>
        </dd>
        {/* WM-284: the manager's reputation in stars */}
        <dt className="t-label text-muted">{t('people.card.reputation')}</dt>
        <dd className="m-0" data-testid="manager-card-reputation" data-stars={card.reputation} aria-label={reputation.label}>{reputation.text}</dd>
        <dt className="t-label text-muted">{t('people.card.record')}</dt>
        <dd className="m-0" data-testid="manager-card-record" data-record={`${r.played}-${r.won}-${r.drawn}-${r.lost}`}>{t('people.card.record-text', r)}</dd>
        <dt className="t-label text-muted">{t('people.card.trophies')}</dt>
        <dd className="m-0" data-testid="manager-card-trophies" data-count={card.trophies.length}>
          {card.trophies.length === 0 ? <span className="text-muted">{t('people.card.no-trophies')}</span> : (
            <ul className="m-0 list-none p-0">
              {card.trophies.map((x) => <li key={`${x.season}-${x.competition}`} className="wrap-anywhere" data-testid="manager-card-trophy"><span className="t-data">{seasonYears(x.season)}</span> {competitionText(clubs, x.competition)}</li>)}
            </ul>
          )}
        </dd>
        <dt className="t-label text-muted">{t('people.card.formations')}</dt>
        <dd className="m-0" data-testid="manager-card-formations">
          {card.formations.map((f, i) => (
            <span key={f} data-testid="manager-card-formation" data-formation={f} data-preferred={i === 0 ? 'true' : undefined}>
              {i > 0 && ', '}<span className={i === 0 ? 't-data whitespace-nowrap text-own' : 't-data whitespace-nowrap'}>{f}</span>{i === 0 && <span className="text-muted"> ({t('tactics.formation.preferred')})</span>}
            </span>
          ))}
        </dd>
      </dl>
      <h3 className="t-label m-0 mt-4 text-muted">{t('people.card.values')}</h3>
      {card.values === null ? <p className="m-0 mt-1 text-muted" data-testid="manager-card-no-values">{t('people.card.no-values')}</p> : (
        <>
          <dl className="mt-1 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1" data-testid="manager-card-values">
            {(['developing', 'motivating', 'discipline', 'reading'] as const).map((k) => (
              <div key={k} className="contents">
                <dt>{t(`coach.card.${k}`)}</dt>
                <dd className="t-data m-0" data-testid={`manager-card-${k}`} data-value={card.values![k]}>{t('people.card.value', { value: formatFixed(card.values![k], 1) })}</dd>
              </div>
            ))}
          </dl>
          <h3 className="t-label m-0 mt-3 text-muted">{t('coach.card.style')}</h3>
          <dl className="mt-1 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1" data-testid="manager-card-style">
            {STYLE_KEYS.map((k) => (
              <div key={k} className="contents">
                <dt>{t(`tactics.slider.${k}` as Key)}</dt>
                <dd className="m-0"><StyleSteps id={k} level={card.values!.style[k]} /></dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </>
  )
}

function RefereeCard({ card }: { card: RefereeCardView }) {
  const nation = card.nationality === null ? null : countryName(card.nationality)
  return (
    <>
      <h2 id="person-card-name" className="t-heading m-0" data-testid="referee-card-name"><CloneName name={card.name} /></h2>
      <p className="t-label m-0 text-muted" data-testid="referee-card-sub" data-nation={card.nationality ?? ''}>
        {nation === null ? t('people.ref.sub-no-nation', { code: card.code }) : t('people.ref.sub', { code: card.code, nation })}
      </p>
      <h3 className="t-label m-0 mt-4 text-muted">{t('people.ref.matches')}</h3>
      {card.matches.length === 0 ? <p className="m-0 mt-1 text-muted" data-testid="referee-card-none">{t('people.ref.none')}</p> : (
        <ul className="rows m-0 mt-1 list-none p-0" data-testid="referee-card-matches" data-count={card.matches.length}>
          {card.matches.map((m, i) => <RefereeMatch key={i} m={m} />)}
        </ul>
      )}
    </>
  )
}

function RefereeMatch({ m }: { m: RefereeMatchView }) {
  const name = useClubName()
  const clubs = useCareer((s) => s.clubs?.clubs ?? [])
  const season = useCareer((s) => s.career?.season ?? 1)
  // a friendly's competition (14) names no cup, so the competition's name is read for a league or cup match only
  const when = refereeMatchWhen(m, season, m.day === null ? competitionText(clubs, m.competition) : '')
  return (
    <li className="py-1" data-testid="referee-card-match" data-competition={m.competition} data-home={m.homeId} data-away={m.awayId} data-yellow={m.yellow} data-red={m.red} data-penalties={m.penalties}>
      <span className="t-label block text-muted wrap-anywhere">{when}</span>
      <span className="block">{name(m.homeId)} {t('league.score', { home: m.homeGoals, away: m.awayGoals })} {name(m.awayId)}</span>
      <span className="t-data block text-muted">{t('people.ref.cards', { yellow: m.yellow, red: m.red, penalties: m.penalties })}</span>
    </li>
  )
}
