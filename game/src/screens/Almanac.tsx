// The Almanac (DEC-25, DEC-29): Home's head opens it, Back returns; one row of four tabs under the captions Legends and This
// career, each list one search field over its rows. Legends lists the pack's legends by their real names, the only screen beside a
// legend's page and the DNA view where those names show; World lists the career's retired clones, the last retired first, and under
// its Coaches filter the managers at work before the retired coaches (WM-238). Each list holds at most 50 rows and says how many
// match. A search waits for a pause in the typing before it asks the worker (P6). A legend's row reads his role, nationality and
// birth year under one head line that names them; World with no retired clone yet shows its empty state alone, with no search field
// and no count. Coaches always shows its search once the list is read, and a manager at work's row names his club under his name
// across the whole row. Legends opens with the almanac the career plays on, its version and its whole description, which page 140
// cuts to two lines. Legends filters Players and Coaches, one search text kept across them, and a row opens its legend on that
// filter's part.The count names its noun and the number shown and the total.
import { useEffect, useState } from 'react'

import { useNav } from '../app/screens.ts'
import { CloneName } from '../components/CloneName.tsx'
import { ReadAs } from '../components/PositionCode.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import { Icon } from '../components/Icon.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { TabBar } from '../components/TabBar.tsx'
import type { Key } from '../i18n/en.ts'
import { withShown } from '../i18n/row-label.ts'
import { almanacDescription, formatCount, t } from '../i18n/t.ts'
import { useAlmanac } from '../stores/almanac.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { recordName } from './Almanacs.tsx'
import { clubText } from './almanac-parts.tsx'
import { seasonYears } from '../app/phase.ts'

// the four tabs of the one row, in order: Legends' Players and Coaches, then This career's.
const TABS = [
  { tab: 'legends', who: 'players' },
  { tab: 'legends', who: 'coaches' },
  { tab: 'world', who: 'players' },
  { tab: 'world', who: 'coaches' },
] as const
/** The pause in the typing after which a search runs. */
export const SEARCH_DELAY_MS = 150

export function Almanac() {
  const tab = useAlmanac((s) => s.tab)
  const setTab = useAlmanac((s) => s.setTab)
  const legendsWho = useAlmanac((s) => s.legendsWho)
  const setLegendsWho = useAlmanac((s) => s.setLegendsWho)
  const worldFilter = useAlmanac((s) => s.worldFilter)
  const setWorldFilter = useAlmanac((s) => s.setWorldFilter)
  const back = useNav((n) => n.back)
  return (
    <ScreenFrame name="almanac" title={t('almanac.title')} onBack={back} tabs={<TabBar />}>
      {/* one row of four tabs under the captions Legends and This career, the captions the grid's first row and the tabs its second */}
      <div className="almanac-tabs-wrap">
        <span data-testid="almanac-caption-legends">{t('almanac.tab.legends')}</span>
        <span data-testid="almanac-caption-world">{t('almanac.tab.world')}</span>
        <div role="tablist" className="almanac-tabs" data-testid="almanac-tabs" aria-label={t('almanac.title')}>
          {TABS.map(({ tab: which, who }) => {
            const on = which === 'legends' ? tab === 'legends' && legendsWho === who : tab === 'world' && worldFilter === who
            return (
              <button
                key={`${which}-${who}`} type="button" role="tab" className={`btn btn-back px-1 ${on ? 'btn-primary' : ''}`}
                aria-selected={on} aria-label={withShown(t(`almanac.filter.${who}` as Key), t(`almanac.tab-label.${which}-${who}` as Key))} data-testid={`${which}-filter-${who}`}
                onClick={() => {
                  if (which === 'legends') { setTab('legends'); setLegendsWho(who) } else { setTab('world'); setWorldFilter(who) }
                }}
              >{t(`almanac.filter.${who}` as Key)}</button>
            )
          })}
        </div>
      </div>
      {tab === 'legends' ? <Legends /> : <World />}
    </ScreenFrame>
  )
}

/** The search field of a tab: its text kept in the store, the search run after SEARCH_DELAY_MS without a key. */
function Search({ text, onSearch, label, testId }: { text: string; onSearch: (text: string) => void; label: string; testId: string }) {
  const [value, setValue] = useState(text)
  useEffect(() => {
    if (value === text) return undefined
    const timer = setTimeout(() => onSearch(value), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [value])
  return (
    <label className="search-field mb-2">
      <Icon name="search" className="text-muted" />
      <input
        className="field" type="search" data-testid={testId} aria-label={label} placeholder={label} maxLength={60}
        value={value} onChange={(e) => setValue(e.target.value)}
      />
    </label>
  )
}

/** The almanac the career plays on: its name, its version and its whole description; nothing for a career started without one. */
function Source() {
  const almanac = useCareer((s) => s.career?.almanac ?? null)
  if (!almanac) return null
  return (
    <div className="mb-3" data-testid="almanac-source">
      <p className="m-0 wrap-anywhere">
        <span data-testid="almanac-source-name">{recordName(almanac)}</span>
        {almanac.version && <span className="t-data text-muted" data-testid="almanac-source-version"> {almanac.version}</span>}
      </p>
      {almanac.description && <p className="m-0 mt-1 text-muted wrap-anywhere" data-testid="almanac-source-description">{almanacDescription(almanac.description)}</p>}
    </div>
  )
}

type CountNoun = 'players' | 'coaches' | 'clones'

// the count names its noun; when every row shows it gives the total alone, else how many of the total show, both with commas
function Count({ shown, total, noun }: { shown: number; total: number; noun: CountNoun }) {
  const text = shown >= total
    ? t(`almanac.count.${noun}` as Key, { count: total, total: formatCount(total) })
    : t(`almanac.count.some.${noun}` as Key, { shown: formatCount(shown), total: formatCount(total) })
  return <p className="t-label almanac-count m-0 mb-2 text-muted" data-testid="almanac-count" data-total={total}>{text}</p>
}

function Legends() {
  const nav = useNav()
  const text = useAlmanac((s) => s.legendsText)
  const who = useAlmanac((s) => s.legendsWho)
  const list = useAlmanac((s) => s.legends)
  const search = useAlmanac((s) => s.searchLegends)
  const setPart = useAlmanac((s) => s.setLegendPart)
  useEffect(() => { if (!useAlmanac.getState().legends) void search(useAlmanac.getState().legendsText) }, [search])
  const shown = list && list.who === who ? list : null
  return (
    <section data-testid="almanac-legends">
      <Source />
      <Search text={text} onSearch={(x) => void search(x)} label={t('almanac.search-legends')} testId="input-almanac-legends" />
      {shown && <Count shown={shown.rows.length} total={shown.total} noun={who} />}
      {shown && shown.total === 0 && <EmptyState text={t('almanac.none-legends')} />}
      {shown && shown.rows.length > 0 && (
        <p className="t-label m-0 mb-1 text-muted" data-testid="almanac-legends-head">
          {t(who === 'coaches' ? 'almanac.legends-head-coaches' : 'almanac.legends-head')}
        </p>
      )}
      {shown && shown.rows.length > 0 && (
        <ul className="rows m-0 list-none p-0 -mx-4">
          {shown.rows.map((r) => (
            <li key={r.dnaId}>
              <button
                type="button" className="row-btn" data-testid={`legend-row-${r.dnaId}`}
                onClick={() => {
                  setPart(r.dnaId, who === 'coaches' ? 'coach' : 'player')
                  nav.push({ name: 'almanac-legend', dnaId: r.dnaId })
                }}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold" data-testid="legend-list-name">{r.knownAs}</span>
                  <span className="t-label text-muted">
                    {who === 'coaches'
                      ? t('almanac.legend-sub-coach', { nationality: r.nationality, born: r.birthYear })
                      : (
                        <ReadAs
                          shown={t('almanac.legend-sub', { role: t(`squad.role.${r.role}` as Key), nationality: r.nationality, born: r.birthYear })}
                          said={t('almanac.legend-sub', { role: t(`role-name.${r.role}` as Key), nationality: r.nationality, born: r.birthYear })}
                        />
                      )}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * the career's seasons moved from Home to the World tab's head: the season summary while the season-end summary stands, History
 * once a season has ended, and Retirements from the first youth draft, once the season's clones have retired.
 */
function CareerKeys() {
  const career = useCareer((s) => s.career)
  const push = useNav((n) => n.push)
  if (!career) return null
  const summary = career.phase.name === 'summary'
  const keys = [
    ...(summary ? [<button key="season" type="button" className="btn" data-testid="btn-open-season" onClick={() => push({ name: 'season-complete' })}>{t('season.open')}</button>] : []),
    ...(summary || career.season > 1 ? [<button key="history" type="button" className="btn" data-testid="btn-open-history" onClick={() => push({ name: 'history' })}>{t('history.open')}</button>] : []),
    ...(summary || career.season > 1 ? [<button key="user-seasons" type="button" className="btn" data-testid="btn-open-user-seasons" onClick={() => push({ name: 'user-seasons' })}>{t('seasons.title')}</button>] : []),
    ...(career.phase.name === 'youth-draft' || career.season > 1 ? [<button key="retirements" type="button" className="btn" data-testid="btn-open-retirements" onClick={() => push({ name: 'retirements' })}>{t('retirements.open')}</button>] : []),
  ]
  if (!keys.length) return null
  return (
    <nav className="mb-4 flex flex-wrap gap-2" aria-label={t('almanac.world.keys')} data-testid="almanac-world-keys">{keys}</nav>
  )
}

/** The World tab: the career's seasons, then the retired clones or the retired coaches. */
function World() {
  const filter = useAlmanac((s) => s.worldFilter)
  return (
    <>
      <CareerKeys />
      {filter === 'players' ? <WorldClones /> : <WorldCoaches />}
    </>
  )
}

/** the managers at work, the user's first, then the career's retired coaches, the last retired first; each row opens his record. */
function WorldCoaches() {
  const nav = useNav()
  const version = useCareer((s) => s.career?.version ?? 0)
  const clubs = useCareer((s) => s.clubs?.clubs ?? [])
  const mode = useNames((s) => s.mode)
  const text = useAlmanac((s) => s.coachText)
  const list = useAlmanac((s) => s.coaches)
  const search = useAlmanac((s) => s.searchCoaches)
  useEffect(() => { void search(useAlmanac.getState().coachText) }, [search, version])
  const shown = list ? list.working.length + list.rows.length : 0
  return (
    <section data-testid="almanac-coaches">
      {list && <Search text={text} onSearch={(x) => void search(x)} label={t('almanac.search-coaches')} testId="input-almanac-coaches" />}
      {list && (list.total > 0 || text) && <Count shown={shown} total={list.total} noun="coaches" />}
      {list && list.total === 0 && <EmptyState text={t('almanac.none-coaches')} />}
      {list && shown > 0 && (
        <ul className="rows m-0 list-none p-0 -mx-4">
          <li className="almanac-cols table-head t-label text-muted" aria-hidden="true">
            <span>{t('almanac.head.coach')}</span><span>{t('almanac.head.retired')}</span><span>{t('almanac.head.seasons')}</span>
            <span>{t('almanac.head.clubs')}</span><span>{t('almanac.head.trophies')}</span>
          </li>
          {list.working.map((r) => (
            <li key={`manager-${r.clubId}`}>
              <button
                type="button" className="row-btn almanac-cols" data-testid={`manager-row-${r.clubId}`} data-club={r.clubId} data-user={r.user}
                data-seasons={r.seasons} data-clubs={r.clubs} data-trophies={r.trophies}
                onClick={() => nav.push({ name: 'almanac-manager', clubId: r.clubId })}
              >
                <span className="col-span-2 min-w-0 font-semibold wrap-anywhere" data-testid="manager-list-name"><CloneName name={r.name} /></span>
                <span className="t-data">{r.seasons}</span>
                <span className="t-data">{r.clubs}</span>
                <span className="t-data">{r.trophies}</span>
                <span className="almanac-wide t-label text-muted wrap-anywhere" data-testid="manager-list-line">
                  {r.user ? `${t('almanac.your-manager')} · ` : ''}{t('almanac.at-work', { club: clubText(clubs, r.clubId, mode) })}
                </span>
              </button>
            </li>
          ))}
          {list.rows.map((r) => (
            <li key={r.record}>
              <button
                type="button" className="row-btn almanac-cols" data-testid={`coach-row-${r.record}`} data-seasons={r.seasons} data-clubs={r.clubs} data-trophies={r.trophies}
                onClick={() => nav.push({ name: 'almanac-coach', record: r.record })}
              >
                <span className="min-w-0 truncate font-semibold" data-testid="coach-list-name"><CloneName name={r.name} /></span>
                <span className="t-data">{seasonYears(r.retiredSeason).slice(0, 4)}</span>
                <span className="t-data">{r.seasons}</span>
                <span className="t-data">{r.clubs}</span>
                <span className="t-data">{r.trophies}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function WorldClones() {
  const nav = useNav()
  const version = useCareer((s) => s.career?.version ?? 0)
  const text = useAlmanac((s) => s.worldText)
  const list = useAlmanac((s) => s.world)
  const search = useAlmanac((s) => s.searchWorld)
  // the list is the career's: read again when the career moves
  useEffect(() => { void search(useAlmanac.getState().worldText) }, [search, version])
  return (
    <section data-testid="almanac-world">
      {!(list && list.total === 0 && !text) && <Search text={text} onSearch={(x) => void search(x)} label={t('almanac.search-world')} testId="input-almanac-world" />}
      {list && (list.total > 0 || text) && <Count shown={list.rows.length} total={list.total} noun="clones" />}
      {list && list.total === 0 && <EmptyState text={t(text ? 'almanac.none-world' : 'almanac.empty-world')} />}
      {list && list.rows.length > 0 && (
        <ul className="rows m-0 list-none p-0 -mx-4">
          <li className="almanac-cols table-head t-label text-muted" aria-hidden="true">
            <span>{t('almanac.head.clone')}</span><span>{t('almanac.head.retired')}</span><span>{t('almanac.head.seasons')}</span>
            <span>{t('almanac.head.goals')}</span><span>{t('almanac.head.trophies')}</span>
          </li>
          {list.rows.map((r) => (
            <li key={r.cloneId}>
              <button
                type="button" className="row-btn almanac-cols" data-testid={`world-row-${r.cloneId}`} data-seasons={r.seasons} data-goals={r.goals} data-trophies={r.trophies}
                onClick={() => nav.push({ name: 'almanac-clone', cloneId: r.cloneId })}
              >
                <span className="min-w-0 truncate font-semibold" data-testid="world-list-name"><CloneName name={r.name} /></span>
                <span className="t-data">{seasonYears(r.retiredSeason).slice(0, 4)}</span>
                <span className="t-data">{r.seasons}</span>
                <span className="t-data">{r.goals}</span>
                <span className="t-data">{r.trophies}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
