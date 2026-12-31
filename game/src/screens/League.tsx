// Competitions (runtime-design §12.1): the bottom tab Competitions holds three sections on one level, Leagues, National cups and
// International cups. Leagues shows any division of the world behind four panes, Table, Fixtures, Top scorers and Honours, under the
// season's progress; a rail of every division beside the panes at the tablet's landscape width. At the phone one selector in the
// heading opens a sheet of every league's divisions and every cup; the MatePad in landscape keeps the sections row and the rail.
// National cups lists each league's own cup, the user's first; International cups Calix Victorum and Calix Bellatorum; each shows
// the picked cup a step at a time (LeagueCups), its name on the competition label of its kind. The screen opens on the competition
// of the user's next match, or on the one a label or a key asked for (`open`). The route keeps the name `league`. Opened from the
// round's results' Table key, Back returns to them. A one-league world has no cups and shows Leagues alone.
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useNav, type CompetitionOpen } from '../app/screens.ts'
import { CompetitionSheet, type CompetitionChoice } from '../components/CompetitionSheet.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { cupCompetitionOf, cupKey, cupList, sameCup } from '../components/cup-steps.ts'
import { TabBar } from '../components/TabBar.tsx'
import { useRail } from '../components/useRail.ts'
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { COMPETITIONS_KEPT, useKept } from '../stores/kept.ts'
import { MATCHDAYS, useLeague } from '../stores/league.ts'
import type { CupId } from '../worker/protocol.ts'
import { cupName, divisionName, leagueName } from '../components/competition-names.ts'
import { LeagueCups } from './LeagueCups.tsx'
import { LeagueFixtures } from './LeagueFixtures.tsx'
import { LeagueHonours } from './LeagueHonours.tsx'
import { LeagueScorers } from './LeagueScorers.tsx'
import { SECTIONS, worldDivisions, cupSection, nextCompetition, type Section, type LeagueDivisions } from '../app/competitions.ts'
import { LeagueTable } from '../components/LeagueTable.tsx'

const PANES = ['table', 'fixtures', 'scorers', 'honours'] as const
type Pane = (typeof PANES)[number]
/** a cup's panes: a continental cup's four, a league cup's three (it is knockout from the first round, WM-131). */
const CUP_PANES: Record<Exclude<Section, 'leagues'>, readonly Pane[]> = {
  national: ['fixtures', 'scorers', 'honours'], international: ['table', 'fixtures', 'scorers', 'honours'],
}
/** the tab row's columns: four tabs in two rows on a phone and one row from sm, three in one row. */
const tabCols = (n: number) => (n === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3')
/** the history entry the open competition sheet adds, so the system Back closes it. */
const COMP_SHEET = 'fr-comp-sheet'

export function League({ open }: { open?: CompetitionOpen }) {
  const rail = useRail()
  const career = useCareer((s) => s.career)
  const clubs = useCareer((s) => s.clubs)
  const loadHome = useCareer((s) => s.loadHome)
  // opened by the round's results' Table key, Back returns to them
  const overResults = useNav((n) => n.stack.length > 1 && n.stack[n.stack.length - 2].name === 'round-results')
  const [first] = useState<CompetitionOpen | null>(() => open ?? (career ? nextCompetition(career) : null))
  // Back from a played match's report opens Competitions at the place it was left
  const [restored] = useState(() => (useNav.getState().move.back ? useKept.getState().lists[COMPETITIONS_KEPT] ?? null : null))
  const [section, setSection] = useState<Section>(() => restored?.section ?? first?.section ?? 'leagues')
  // a cup opened from Home opens on Fixtures, at its match's step; the pane chosen stays across sections and cups
  const [pane, setPane] = useState<Pane>(() => (restored?.pane && PANES.includes(restored.pane as Pane)
    ? restored.pane as Pane : first?.section && first.section !== 'leagues' ? 'fixtures' : 'table'))
  const table = useLeague((s) => s.table), tableAt = useLeague((s) => s.version)
  const [picked, setPicked] = useState<number | null>(() => (restored && restored.division !== undefined
    ? restored.division : first?.section === 'leagues' ? first.division ?? null : null))
  const [pickedCup, setPickedCup] = useState<Record<'national' | 'international', CupId | null>>(() => ({
    national: restored?.cups?.national ?? (first?.section === 'national' ? first.cup : null),
    international: restored?.cups?.international ?? (first?.section === 'international' ? first.cup : null),
  }))
  useEffect(() => { void loadHome() }, [loadHome])
  useEffect(() => { useKept.getState().keep(COMPETITIONS_KEPT, { section, division: picked, pane, cups: pickedCup }) }, [section, picked, pane, pickedCup])
  const world = useMemo(() => worldDivisions(clubs?.clubs ?? []), [clubs])
  const division = picked ?? career?.division ?? 0
  const league = world.find((l) => l.divisions.includes(division)) ?? null
  const shown = table?.division === division ? table : null
  const played = shown ? Math.max(0, ...shown.rows.map((r) => r.played)) : 0
  const start = career?.phase.matchday ?? Math.min(MATCHDAYS, Math.max(1, played))
  // the division's table, fixtures and scorers are read together on opening and on each pick, so a pane shows at once (P6). The
  // Fixtures pane on screen reads the matchday it shows, so the next one is read here only while another pane is open
  const onFixtures = section === 'leagues' && pane === 'fixtures'
  useEffect(() => {
    if (!career) return
    const store = useLeague.getState()
    void store.loadTable(career.version, division)
    if (!onFixtures) void store.loadFixtures(start, career.version, division)
    void store.loadScorers(career.version, division)
  }, [career, start, division, onFixtures])
  const all = useMemo(() => (career && world.length > 1 ? cupList(career.league, world.length) : []), [career, world])
  const national = all.filter((c) => c.kind === 'league')
  const international = all.filter((c) => c.kind === 'continental')
  const sectionCups = section === 'national' ? national : section === 'international' ? international : []
  // a cup section opens on the user's next cup when it is there, else on his own league cup or Calix Victorum
  const keptCup = (s: 'national' | 'international'): CupId | null => {
    const list = s === 'national' ? national : international
    const next = career?.nextCup && cupSection(career.nextCup.cup) === s ? career.nextCup.cup : null
    return pickedCup[s] ?? next ?? list[0] ?? null
  }
  const cup = section === 'leagues' ? null : keptCup(section)
  const panes = section === 'leagues' ? PANES : CUP_PANES[section]
  const activePane: Pane = section !== 'leagues' && !panes.includes(pane) ? 'fixtures' : pane
  // the cup the section opens on is read at once; the section's other cups once it is on screen (P6)
  useEffect(() => { if (career && cup) void useLeague.getState().loadCup(cup, career.version) }, [career, cup])
  useEffect(() => {
    if (!career || section === 'leagues') return
    const timer = setTimeout(() => { for (const c of sectionCups) void useLeague.getState().loadCup(c, career.version) }, 400)
    return () => clearTimeout(timer)
  }, [career, section, sectionCups.length])
  // the competition sheet, open from the heading at the phone; opening it adds a history entry, so Back closes it
  const [sheet, setSheet] = useState(false)
  const openSheet = useCallback(() => {
    try { history.pushState({ [COMP_SHEET]: true }, '') } catch { /* no history: Cancel and a tap outside still close it */ }
    setSheet(true)
  }, [])
  const closeSheet = useCallback(() => {
    const state: unknown = history.state
    if (state && typeof state === 'object' && COMP_SHEET in state) history.back()   // the popstate below closes it
    else setSheet(false)
  }, [])
  useEffect(() => {
    if (!sheet) return
    const onPop = () => setSheet(false)
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [sheet])
  if (!career) return null
  const own = career.division
  const tier = (l: LeagueDivisions, d: number) => l.divisions.indexOf(d)
  const divisionTitle = league ? divisionName(league.league, tier(league, division)) : ''
  const many = world.length > 1 || (world[0]?.divisions.length ?? 0) > 1
  const pickCup = (c: CupId) => setPickedCup((p) => ({ ...p, [section]: c }))
  const ownCup = (c: CupId) => c.kind === 'league' && c.league === career.league && career.userClubId !== null
  const pick = (c: CompetitionChoice) => {
    setSection(c.section)
    if (c.section === 'leagues') setPicked(c.division!)
    else setPickedCup((p) => ({ ...p, [c.section]: c.cup! }))
    closeSheet()
  }
  const shownChoice: CompetitionChoice = section === 'leagues'
    ? { section, division }
    : { section, ...(cup ? { cup } : {}) }
  return (
    <ScreenFrame name="league" title={t('tables.title')} onBack={overResults ? () => useNav.getState().back() : undefined} tabs={<TabBar current="league" />} wide view={section}>
      {rail && all.length > 0 && (
        <div role="tablist" className="comp-sections mb-4 grid grid-cols-3 gap-1" aria-label={t('comp.sections')} data-testid="comp-sections">
          {SECTIONS.map((s) => (
            <button
              key={s} type="button" role="tab" aria-selected={s === section} data-testid={`tab-section-${s}`} data-section={s}
              className={`btn btn-back btn-pick ${s === section ? 'btn-primary' : ''}`} onClick={() => setSection(s)}
            >{t(`comp.section.${s}` as Key)}</button>
          ))}
        </div>
      )}
      <div className="tables-board" data-section={section}>
        {section !== 'leagues' && cup && (
          <nav className="tables-rail" aria-label={t(section === 'national' ? 'comp.national-picker' : 'comp.international-picker')} data-testid="cups-rail">
            {sectionCups.map((c) => (
              <button
                key={cupKey(c)} type="button" className="row-btn tables-rail-division" data-testid={`rail-cup-${cupKey(c)}`}
                data-own={ownCup(c)} aria-pressed={sameCup(c, cup)} onClick={() => pickCup(c)}
              >
                <span className="min-w-0 wrap-anywhere">{cupName(c)}</span>
                {ownCup(c) && <span className="tag tag-own">{t('league.you')}</span>}
              </button>
            ))}
          </nav>
        )}
        {section === 'leagues' && many && (
          <nav className="tables-rail" aria-label={t('tables.picker')} data-testid="tables-rail">
            {world.map((l) => (
              <div key={l.league} className="tables-rail-league">
                <h2 className="t-label m-0 text-muted wrap-anywhere">{leagueName(l.league)}</h2>
                {l.divisions.map((d) => (
                  <button
                    key={d} type="button" className="row-btn tables-rail-division" data-testid={`rail-division-${d}`}
                    data-own={d === own} aria-pressed={d === division} onClick={() => setPicked(d)}
                  >
                    <span>{t(`tables.tier.${tier(l, d)}` as Key)}</span>
                    {d === own && <span className="tag tag-own">{t('league.you')}</span>}
                  </button>
                ))}
              </div>
            ))}
          </nav>
        )}
        <div className="tables-main">
          {section !== 'leagues' && cup ? (
            <h2 className="t-heading m-0 mt-3 wrap-anywhere" data-testid="cups-name" data-cup={cupKey(cup)}>
              {!rail && (many || all.length > 0) ? (
                <button
                  type="button" className="comp-select" data-testid="comp-select" data-section={section}
                  aria-haspopup="dialog" aria-expanded={sheet} onClick={openSheet}
                >
                  <span className="min-w-0">{cupName(cup)}</span>
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><polygon points="2,5 12,5 7,11" /></svg>
                </button>
              ) : cupName(cup)}
            </h2>
          ) : (
            <h2 className="t-heading m-0 mt-3 wrap-anywhere" data-testid="tables-division" data-division={division} data-current={shown !== null && tableAt === career?.version}>
              {!rail && (many || all.length > 0) ? (
                <button
                  type="button" className="comp-select" data-testid="comp-select" data-section={section}
                  aria-haspopup="dialog" aria-expanded={sheet} onClick={openSheet}
                >
                  <span className="min-w-0">{divisionTitle}</span>
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><polygon points="2,5 12,5 7,11" /></svg>
                </button>
              ) : divisionTitle}
            </h2>
          )}
          {/* the league's count names no cup's progress; the cup's pager names its step and its date */}
          {section !== 'leagues' && cup
            ? <div className="mb-3" />
            : <p className="t-label m-0 mb-3 mt-1 text-muted" data-testid="league-progress" data-played={played}>{t('league.progress', { played, total: MATCHDAYS })}</p>}
          {section === 'leagues' && (
            <div role="tablist" className={`mb-4 grid ${tabCols(PANES.length)} gap-1`} aria-label={t('comp.section.leagues')}>
              {PANES.map((p) => (
                <button
                  key={p} type="button" role="tab" aria-selected={p === pane} data-testid={`tab-league-${p}`}
                  className={`btn btn-back px-1 ${p === pane ? 'btn-primary' : ''}`} onClick={() => setPane(p)}
                >{t(`league.tab.${p}` as Key)}</button>
              ))}
            </div>
          )}
          {section !== 'leagues' && cup && (
            <div role="tablist" className={`mb-4 grid ${tabCols(panes.length)} gap-1`} aria-label={t(`comp.section.${section}` as Key)}>
              {panes.map((p) => (
                <button
                  key={p} type="button" role="tab" aria-selected={p === activePane} data-testid={`tab-cup-${p}`}
                  className={`btn btn-back px-1 ${p === activePane ? 'btn-primary' : ''}`} onClick={() => setPane(p)}
                >{t(`league.tab.${p}` as Key)}</button>
              ))}
            </div>
          )}
          {section === 'leagues' && pane === 'table' && shown && <LeagueTable rows={shown.rows} division={division} />}
          {section === 'leagues' && pane === 'fixtures' && <LeagueFixtures start={start} division={division} />}
          {section === 'leagues' && pane === 'scorers' && <LeagueScorers division={division} />}
          {section === 'leagues' && pane === 'honours' && (
            <LeagueHonours key={division} competition={division} title={divisionTitle} />
          )}
          {section !== 'leagues' && cup && activePane === 'honours' && (
            <LeagueHonours key={cupKey(cup)} competition={cupCompetitionOf(cup)} title={cupName(cup)} />
          )}
          {section !== 'leagues' && cup && activePane !== 'honours' && (
            <LeagueCups key={cupKey(cup)} cup={cup} pane={activePane} />
          )}
        </div>
      </div>
      {sheet && (
        <CompetitionSheet
          world={world} national={national} international={international} own={own} ownCup={ownCup}
          shown={shownChoice} kept={{ leagues: division, national: keptCup('national'), international: keptCup('international') }}
          onPick={pick} onClose={closeSheet}
        />
      )}
    </ScreenFrame>
  )
}
