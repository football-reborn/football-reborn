// A legend's page in the Almanac (DEC-25, DEC-29): the legend's real name, then a part for each profile his person holds, Player
// with its prose, real club and palmarès, its real career season by season from packs/almanac/ with its national teams and awards,
// then the clones of its DNA in this career, living and retired, by generation; Coach in AlmanacLegendCoach. A person with both
// profiles has Player and Coach keys; the store keeps the part shown, and Back from a manager's or coach's page returns to it. No
// star, rating or stature (P3). A living clone's row opens its card, a retired clone's its record. Opened from a card, Back returns
// to that card.
import { useEffect } from 'react'

import { useCard, useNav } from '../app/screens.ts'
import { CloneName } from '../components/CloneName.tsx'
import { ReadAs } from '../components/PositionCode.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import type { Key } from '../i18n/en.ts'
import { positionCode, positionName, t } from '../i18n/t.ts'
import { useAlmanac } from '../stores/almanac.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import type { LegendCareerView, LegendPageView, LegendView } from '../worker/protocol.ts'
import { Panel, clubText, num } from './almanac-parts.tsx'
import { AlmanacLegendCoach } from './AlmanacLegendCoach.tsx'
import { fullName } from './legend-name.ts'

const PARTS: readonly ('player' | 'coach')[] = ['player', 'coach']

/** a national team's appearances or goals with the noun of its count, "1 app" or "12 apps"; a dash before the noun when unknown. */
const counted = (key: 'almanac.apps-count' | 'almanac.goals-count', x: number | null): string => t(key, { count: x ?? num(x) })

export function AlmanacLegend({ dnaId, fromCard }: { dnaId: number; fromCard?: number }) {
  const nav = useNav()
  const version = useCareer((s) => s.career?.version ?? 0)
  const page = useAlmanac((s) => s.pages[dnaId] ?? null)
  const career = useAlmanac((s) => s.careers[dnaId] ?? null)
  const storedPart = useAlmanac((s) => s.legendParts[dnaId])
  const setPart = useAlmanac((s) => s.setLegendPart)
  useEffect(() => { void useAlmanac.getState().openLegend(dnaId) }, [dnaId, version])
  const back = () => {
    nav.back()
    // the card again over the screen it was opened on, which Back is placing where the user left it
    if (fromCard !== undefined) useCard.getState().open(fromCard, useNav.getState().move.y)
  }
  // the part the opener or the keys chose, or the only one his page has
  const part = !page?.player ? 'coach' : !page.coach ? 'player' : storedPart ?? 'player'
  return (
    <ScreenFrame name="almanac-legend" title={t('almanac.legend-title')} onBack={back}>
      {page && page.legend.dnaId === dnaId && (
        <div>
          <Head legend={page.legend} />
          {page.player && page.coach && (
            <div role="tablist" className="my-3 grid grid-cols-2 gap-1" aria-label={t('almanac.parts')}>
              {PARTS.map((x) => (
                <button
                  key={x} type="button" role="tab" aria-selected={x === part} data-testid={`legend-part-${x}`}
                  className={`btn btn-back px-1 ${x === part ? 'btn-primary' : ''}`} onClick={() => setPart(dnaId, x)}
                >{t(`almanac.part.${x}` as Key)}</button>
              ))}
            </div>
          )}
          {part === 'player' && page.player && <PlayerPart page={page} career={career} />}
          {part === 'coach' && page.coach && <AlmanacLegendCoach legend={page.legend} coach={page.coach} />}
        </div>
      )}
    </ScreenFrame>
  )
}

function Head({ legend }: { legend: LegendView }) {
  return (
    <div>
      <h2 className="m-0 text-[22px] font-bold" data-testid="legend-name">{legend.knownAs}</h2>
      {fullName(legend) !== null && <p className="m-0" data-testid="legend-full-name">{fullName(legend)}</p>}
    </div>
  )
}

function PlayerPart({ page, career }: { page: LegendPageView; career: LegendCareerView | null }) {
  const l = page.legend, p = page.player!
  return (
    <section data-testid="legend-player" className="flex flex-col gap-3">
      <div>
        <p className="t-label m-0 text-muted" data-testid="legend-sub">
          <ReadAs
            shown={t('almanac.legend-facts', { position: positionCode(p.mainPosition), nationality: l.nationality, born: l.birthYear, prime: p.primeYear })}
            said={t('almanac.legend-facts', { position: positionName(p.mainPosition), nationality: l.nationality, born: l.birthYear, prime: p.primeYear })}
          />
        </p>
        {p.clubName && <p className="m-0 mt-1" data-testid="legend-club">{t('almanac.legend-club', { club: p.clubName })}</p>}
      </div>
      {(p.playingStyle || p.career) && (
        <Panel title={t('almanac.prose')} id="legend-prose">
          {p.playingStyle && <p className="m-0">{p.playingStyle}</p>}
          {p.career && <p className="m-0">{p.career}</p>}
        </Panel>
      )}
      <Panel title={t('almanac.palmares')} id="legend-palmares">
        {p.palmares.length > 0
          ? (
              <ul className="m-0 list-none p-0">
                {p.palmares.map((h) => (
                  <li key={h.competition} className="flex justify-between gap-3" data-testid="legend-honour">
                    <span>{h.competition}</span><span className="t-data">{t('almanac.times', { count: h.count })}</span>
                  </li>
                ))}
              </ul>
            )
          : <p className="m-0 text-muted">{t(p.noHonours ? 'almanac.no-honours' : 'almanac.honours-unknown')}</p>}
      </Panel>
      {career && <Career view={career} />}
      <Clones page={page} both={page.coach !== null} />
    </section>
  )
}

/** The real career: one row a season, a dash where the Almanac holds no number; then the national teams and the awards. */
function Career({ view }: { view: LegendCareerView }) {
  const c = view.career
  if (!c) return null
  const keeper = c.seasons.some((s) => s.conceded !== null)
  return (
    <>
      {c.seasons.length > 0 && (
        <Panel title={t('almanac.career')} id="legend-career">
          <div className="stats-scroll -mx-1">
            <table className="stats-table">
              <thead>
                <tr>
                  <th scope="col">{t('almanac.head.season')}</th><th scope="col" className="stats-club">{t('almanac.head.club')}</th>
                  <th scope="col">{t('almanac.head.apps')}</th><th scope="col">{t('almanac.head.goals')}</th>
                  {keeper && <th scope="col">{t('almanac.head.conceded')}</th>}
                </tr>
              </thead>
              <tbody>
                {c.seasons.map((s, i) => (
                  <tr key={i} data-testid="legend-career-row">
                    <th scope="row">{s.season}</th><td className="stats-club">{s.clubName ?? ''}</td><td>{num(s.apps)}</td><td>{num(s.goals)}</td>
                    {keeper && <td>{num(s.conceded)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {c.national.length > 0 && (
        <Panel title={t('almanac.national')} id="legend-national">
          <ul className="m-0 list-none p-0">
            {c.national.map((n) => (
              <li key={n.team} className="flex justify-between gap-3">
                <span>{n.team}{n.from !== null ? ` ${n.from}–${n.to ?? ''}` : ''}</span>
                <span className="t-data">{t('almanac.apps-goals', { apps: counted('almanac.apps-count', n.apps), goals: counted('almanac.goals-count', n.goals) })}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {c.awards.length > 0 && (
        <Panel title={t('almanac.awards')} id="legend-awards">
          <ul className="m-0 list-none p-0">
            {c.awards.map((a, i) => <li key={i}>{a.season} {a.name}{a.team ? `, ${a.team}` : ''}</li>)}
          </ul>
        </Panel>
      )}
    </>
  )
}

function Clones({ page, both }: { page: LegendPageView; both: boolean }) {
  const nav = useNav()
  const openCard = useCard((s) => s.open)
  const clubs = useCareer((s) => s.clubs?.clubs ?? [])
  const mode = useNames((s) => s.mode)
  const clones = page.player?.clones ?? []
  return (
    <Panel title={t('almanac.clones')} id="legend-clones">
      {clones.length === 0
        ? <p className="m-0 text-muted">{t(both ? 'almanac.no-clones-player' : 'almanac.no-clones')}</p>
        : (
            <ul className="rows m-0 list-none p-0 -mx-4">
              <li className="legend-clone-cols table-head t-label text-muted" aria-hidden="true">
                <span>{t('almanac.head.generation')}</span><span>{t('almanac.head.clone')}</span><span>{t('almanac.head.seasons')}</span>
                <span>{t('almanac.head.starts')}</span><span>{t('almanac.head.goals')}</span>
              </li>
              {clones.map((c) => (
                <li key={c.cloneId}>
                  <button
                    type="button" className="row-btn legend-clone-cols" data-testid={`legend-clone-${c.cloneId}`} data-living={c.living} data-generation={c.name.generation}
                    onClick={() => (c.living ? openCard(c.cloneId) : nav.push({ name: 'almanac-clone', cloneId: c.cloneId }))}
                  >
                    <span className="t-data" data-testid="clone-generation">{c.name.generation}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold" data-testid="clone-name-cell"><CloneName name={c.name} /></span>
                      <span className="t-label text-muted">
                        {c.living ? clubText(clubs, c.clubId, mode) : t('almanac.retired-tag')}
                        {c.trophies > 0 ? ` · ${t('almanac.trophies-count', { count: c.trophies })}` : ''}
                      </span>
                    </span>
                    <span className="t-data">{c.seasons}</span><span className="t-data">{c.starts}</span><span className="t-data">{c.goals}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
    </Panel>
  )
}
