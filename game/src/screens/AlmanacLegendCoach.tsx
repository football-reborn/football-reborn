// the coach part of a legend's page in the Almanac: his real spells and honours from the pack, then the coach clones of his DNA in
// this career, at work, without a club or retired, by generation. A clone at work's row opens his manager's page, a retired one his
// record, one without a club is plain text. No star or attribute (P3).
import { useNav } from '../app/screens.ts'
import { CloneName } from '../components/CloneName.tsx'
import { countryName } from '../i18n/countries.ts'
import { formatDecimal, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import type { LegendCoachCloneView, LegendCoachView, LegendSpellView, LegendView } from '../worker/protocol.ts'
import { Panel, clubText } from './almanac-parts.tsx'
import { StyleSteps } from '../components/StyleSteps.tsx'

export function AlmanacLegendCoach({ legend, coach }: { legend: LegendView; coach: LegendCoachView }) {
  return (
    <section data-testid="legend-coach" className="flex flex-col gap-3">
      <p className="t-label m-0 text-muted" data-testid="legend-sub">
        {t('almanac.legend-facts-coach', { nationality: legend.nationality, born: legend.birthYear })}
      </p>
      {coach.spells.length > 0 && <Spells spells={coach.spells} />}
      {coach.honours.length > 0 && <Honours honours={coach.honours} />}
      <Style mentality={coach.mentality} />
      <CoachClones clones={coach.clones} />
    </section>
  )
}

const spellTeam = (s: LegendSpellView): string => {
  const team = s.team ?? (s.nation !== null ? countryName(s.nation) : '')
  return s.caretaker ? t('almanac.spell-caretaker', { team }) : team
}

const spellYears = (s: LegendSpellView): string | null => {
  if (s.from !== null) {
    if (s.to === null) return `${formatDecimal(s.from)}–`
    return s.from === s.to ? formatDecimal(s.from) : `${formatDecimal(s.from)}–${formatDecimal(s.to)}`
  }
  return s.to === null ? null : `–${formatDecimal(s.to)}`
}

function Spells({ spells }: { spells: LegendSpellView[] }) {
  return (
    <Panel title={t('almanac.teams-coached')} id="legend-spells">
      <ul className="m-0 list-none p-0">
        {spells.map((s, i) => {
          const years = spellYears(s)
          return (
            <li key={i} className="flex justify-between gap-3" data-testid="legend-spell">
              <span className="min-w-0 flex-1 wrap-anywhere" data-testid="legend-spell-team">{spellTeam(s)}</span>
              {years !== null && <span className="t-data shrink-0 whitespace-nowrap" data-testid="legend-spell-years">{years}</span>}
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

function Honours({ honours }: { honours: LegendCoachView['honours'] }) {
  return (
    <Panel title={t('almanac.palmares')} id="legend-coach-honours">
      <ul className="m-0 list-none p-0">
        {honours.map((h) => (
          <li key={h.competition} data-testid="legend-coach-honour">
            <div className="flex justify-between gap-3">
              <span className="min-w-0 wrap-anywhere">{h.competition}</span>
              <span className="t-data shrink-0">{t('almanac.times', { count: h.seasons.length })}</span>
            </div>
            <p className="t-label m-0 text-muted wrap-anywhere" data-testid="legend-honour-seasons">{h.seasons.join(', ')}</p>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function Style({ mentality }: { mentality: number }) {
  return (
    <Panel title={t('coach.card.style')} id="legend-coach-style">
      <dl className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1">
        <dt>{t('tactics.slider.mentality')}</dt>
        <dd className="m-0"><StyleSteps id="mentality" level={mentality} /></dd>
      </dl>
    </Panel>
  )
}

function CoachClones({ clones }: { clones: LegendCoachCloneView[] }) {
  const nav = useNav()
  const clubs = useCareer((s) => s.clubs?.clubs ?? [])
  const mode = useNames((s) => s.mode)
  const line = (c: LegendCoachCloneView): string => {
    const where = c.record !== null ? t('almanac.retired-tag') : clubText(clubs, c.clubId, mode)
    return c.user ? `${t('almanac.your-manager')} · ${where}` : where
  }
  return (
    <Panel title={t('almanac.clones')} id="legend-coach-clones">
      {clones.length === 0
        ? <p className="m-0 text-muted">{t('almanac.no-clones-coach')}</p>
        : (
            <ul className="rows m-0 list-none p-0 -mx-4">
              <li className="legend-clone-cols table-head t-label text-muted" aria-hidden="true">
                <span>{t('almanac.head.generation')}</span><span>{t('almanac.head.clone')}</span><span>{t('almanac.head.seasons')}</span>
                <span>{t('almanac.head.clubs')}</span><span>{t('almanac.head.trophies')}</span>
              </li>
              {clones.map((c) => {
                const attrs = {
                  'data-testid': `legend-coach-clone-${c.name.generation}`,
                  'data-generation': c.name.generation,
                  'data-user': c.user,
                  'data-club': c.clubId ?? '',
                  'data-record': c.record ?? '',
                  'data-seasons': c.seasons,
                  'data-clubs': c.clubs,
                  'data-trophies': c.trophies,
                }
                const content = (
                  <>
                    <span className="t-data" data-testid="clone-generation">{c.name.generation}</span>
                    <span className="min-w-0">
                      <span className="block font-semibold wrap-anywhere" data-testid="clone-name-cell"><CloneName name={c.name} /></span>
                      <span className="t-label block text-muted wrap-anywhere" data-testid="clone-line">{line(c)}</span>
                    </span>
                    <span className="t-data">{c.seasons}</span>
                    <span className="t-data">{c.clubs}</span>
                    <span className="t-data">{c.trophies}</span>
                  </>
                )
                const { record, clubId } = c
                const to = record !== null ? { name: 'almanac-coach', record } as const : clubId !== null ? { name: 'almanac-manager', clubId } as const : null
                return (
                  <li key={c.name.generation}>
                    {to
                      ? <button type="button" className="row-btn legend-clone-cols" {...attrs} onClick={() => nav.push(to)}>{content}</button>
                      : <div className="row-btn legend-clone-cols" style={{ cursor: 'default' }} {...attrs}>{content}</div>}
                  </li>
                )
              })}
            </ul>
          )}
    </Panel>
  )
}
