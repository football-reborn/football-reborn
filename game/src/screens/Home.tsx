// The Home (runtime-design §12.1; DEC-19, DEC-61): page 100 is the news of what is happening, written row by row in a panel of
// fixed height that scrolls inside; beside it the decisions block answers what the engine waits on, the notices tell what blocks
// nothing (contracts, the club's market, waiting sales, the lineup's fills), the Next games card lists the user's next four matches
// and the facts name the club, its league, the season, the phase, the manager, the squad and the next fixture.
//
// Home has no action bar: the sixth tab runs the phase's action (app/advance.ts), and the Next row's Simulate to… opens the shared
// dialog. While a run is on, the body gives way to the live panel, and the progress and Stop show over the tabs. A matchday played
// stays on the Home, whose news then leads with the result.
//
// While a decision waits the tab opens the decisions block, and the page's head says how many wait in one line that moves the focus
// to it; one negotiation alone is named there. The engine refuses the advance too (pending-decisions). Simulate is disabled only by
// a decision only the user takes. On a window's deadline day the page's head says so (WM-91).
import { useEffect, useRef, useState } from 'react'

import { momentKey } from '../app/moments.ts'
import { nextGames } from '../app/next-games.ts'
import { focusDecisions, heldFocus, openResult } from '../app/advance.ts'
import { cupToday, nextOpponentId, opensPreMatch, ownChoice, pacingOf, waitingOf } from '../app/pacing.ts'
import { useNav } from '../app/screens.ts'
import { reveal } from '../app/scroll.ts'
import { CompetitionLabel, cupTag } from '../components/CompetitionLabel.tsx'
import { CloneName } from '../components/CloneName.tsx'
import { ContractsNotice } from '../components/ContractsNotice.tsx'
import { EndedTalks } from '../components/EndedTalks.tsx'
import { TransfersNotice } from '../components/TransfersNotice.tsx'
import { SponsorNotice } from '../components/SponsorNotice.tsx'
import { MoneyNotice, PlaceNotice, WaitsNotice } from '../components/WaitsNotice.tsx'
import { DecisionsBlock } from '../components/DecisionsBlock.tsx'
import { DecisionDone } from '../components/DecisionDone.tsx'
import { squadProblemText } from '../components/lineup-text.ts'
import { useBudgetRejection } from '../components/BudgetOver.tsx'
import { ErrorPanel } from '../components/ErrorPanel.tsx'
import { ClubFriendlies, NextGamesCard, useSeasonFixtures } from '../components/FriendliesCard.tsx'
import { HomeStarters } from '../components/HomeStarters.tsx'
import { LineupFillsNotice } from '../components/LineupFillsNotice.tsx'
import { LiveRun } from '../components/LiveRun.tsx'
import { LanguageKey } from '../components/LanguageKey.tsx'
import { ManagerKey } from '../components/PersonCard.tsx'
import { ManagerReport } from '../components/ManagerReport.tsx'
import { RetiredManagerKey } from '../components/RetiredManagerKey.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { SimulateBar } from '../components/SimulateBar.tsx'
import { SimulateDialog } from '../components/SimulateDialog.tsx'
import { SimulateStop } from '../components/SimulateStop.tsx'
import { TabBar } from '../components/TabBar.tsx'
import { NewsTerminal } from '../components/NewsTerminal.tsx'
import { type TtKey } from '../components/Terminal.tsx'
import { gap, header, title } from '../components/terminal.ts'
import { cloneNameText, clubNameText } from '../i18n/names.ts'
import { FEEDBACK_URL } from '../app/publisher.ts'
import { formatDate, formatStamp, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useHeld } from '../stores/held.ts'
import { useMoments } from '../stores/moments.ts'
import { useCareers } from '../stores/careers.ts'
import { useLeague } from '../stores/league.ts'
import { useMarket } from '../stores/market.ts'
import { useNews } from '../stores/news.ts'
import { useSponsors } from '../sponsors/store.ts'
import { usePreMatch } from '../stores/prematch.ts'
import { cupDayLeadRows, homeIssueRows, leadRows, mastheadRows, momentRows, newsRows } from '../components/news-page.ts'
import { boardObjectiveRows, confidenceText, seasonObjectivesText } from '../components/board-text.ts'
import { SackingSheet } from '../components/SackingSheet.tsx'
import { stageMatchPage } from '../components/match/pageFrame.ts'
import { useNames } from '../stores/names.ts'
import { firstNameOf, useSession } from '../stores/session.ts'
import { useTactics } from '../stores/tactics.ts'
import { WINDOW_DAYS, type CareerView, type CloneNameView, type Role } from '../worker/protocol.ts'
import { divisionName, leagueName } from '../components/competition-names.ts'
import { divisionTier } from '../app/world-shape.ts'
import { phaseDate, phaseText } from '../app/phase.ts'
import { countByRole } from '../app/roles.ts'
/** The window day whose market the Home last read ahead. */
let readAhead = ''

// WM-282, WM-283: the sacking sheet opens once on its own for each sacking, and the No club row opens it again
const shownSackings = new Set<string>()
const sackKeyOf = (s: { season: number; matchday: number | null; clubId: number }): string => `${s.season}:${s.matchday ?? 'review'}:${s.clubId}`
const shouldOpenSacking = (c: CareerView | null, busy: boolean): boolean => !!c?.sacking && !busy && !shownSackings.has(sackKeyOf(c.sacking))
/** the squad by role, "2 goalkeepers, 6 defenders, 7 midfielders, 5 forwards", each count with its own noun. */
function squadText(rows: { role: Role }[]): string {
  const n = countByRole(rows)
  return t('home.squad-text', {
    P: t('home.squad-goalkeepers', { count: n.P }), D: t('home.squad-defenders', { count: n.D }),
    M: t('home.squad-midfielders', { count: n.M }), F: t('home.squad-forwards', { count: n.F }),
  })
}

/** The issue on the Home's page: a new one (a window day passed, a matchday played) starts the page again from the top. */
const issueOf = (c: CareerView, news: ReturnType<typeof useNews.getState>['view']) =>
  `${c.season}-${c.phase.name}-${c.phase.day ?? ''}-${news?.played ?? ''}-${news?.issue?.tag ?? ''}`

/** a resumed career whose last save could not be read, said once on its Home; it opens on its own DNA bank, so no notice names
 *  another. */
function ResumedNotice() {
  const r = useCareers((s) => s.resumed)
  if (!r) return null
  const lines = r.fellBack ? [t('home.resumed-fell-back')] : []
  return (
    <div className="mb-4 flex flex-col items-start gap-2" data-testid="home-resumed" role="status">
      {lines.map((l) => <p key={l} className="m-0"><span className="tag">{t('home.resumed')}</span> {l}</p>)}
      <button
        type="button" className="btn-text" data-testid="btn-resumed-close"
        onClick={() => {
          useCareers.getState().seenResumed()
          const heading = document.querySelector<HTMLElement>('[data-screen-root] h1')
          if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }) }
        }}
      >{t('app.close')}</button>
    </div>
  )
}

export function Home() {
  const { career, clubs, manager, squad, busy, error, loadHome } = useCareer()
  const leaving = useCareers((s) => s.leaving)
  const waitingMoments = useMoments((s) => s.queue)
  const mode = useNames((s) => s.mode)
  const coach = useSession((s) => s.coaches?.coaches.find((c) => c.coachId === s.coachId) ?? null)
  const firstName = useSession(firstNameOf)
  const [sheet, setSheet] = useState(false)
  const [sackingOpen, setSackingOpen] = useState(() => shouldOpenSacking(career, busy))
  const push = useNav((n) => n.push)
  useEffect(() => {
    if (!career?.sacking || busy) return
    const key = sackKeyOf(career.sacking)
    if (shownSackings.has(key)) return
    shownSackings.add(key)
    setSackingOpen(true)
  }, [career, busy])
  useEffect(() => { void loadHome() }, [loadHome, career?.version])
  // on a matchday the chronicle page loads once, hidden, while Home is idle, so Watch shows it at once; the opponent's probable
  // lineup is read ahead too, so the pre-match opens with it drawn (P6)
  const follows = !!career && opensPreMatch(career)
  useEffect(() => (follows ? stageMatchPage() : undefined), [follows])
  // the friendly's, the cup match's or the league fixture's opponent
  useEffect(() => {
    const opponentId = career ? nextOpponentId(career) : null
    if (follows && career && opponentId !== null) void usePreMatch.getState().load(career.version, opponentId)
  }, [follows, career])
  // the sixth tab opened Home at what holds the action
  useEffect(() => { if (heldFocus.pending && career) { heldFocus.pending = false; focusDecisions() } }, [career])
  const news = useNews((n) => n.view)
  const live = useLeague((s) => s.live)
  // the next games list, so page 100's kick-off block names the match only while Next games does not
  const fixtures = useSeasonFixtures(career)
  useSponsors((s) => s.version)   // page 100 names a sponsor as the list in force does
  const budget = useBudgetRejection(error, news?.negotiations ?? [])
  useEffect(() => { if (career && career.phase.name !== 'draft') void useNews.getState().load(career.version) }, [career])
  // the friendly day's results the newspaper's Friendlies key opens, read while the Home is on screen (P6)
  const friendlyDay = news?.friendlies?.day ?? null
  useEffect(() => {
    if (!career || friendlyDay === null) return
    const read = useLeague.getState().friendly
    if (!read || read.day !== friendlyDay || read.season !== career.season) void useLeague.getState().loadFriendly(friendlyDay)
  }, [career, friendlyDay])
  // the Tactics tab opens on a lineup read while the Home is on screen (P6)
  useEffect(() => { if (career && career.userClubId !== null && career.phase.name !== 'draft') void useTactics.getState().open(career.version, true) }, [career])
  // in a window the Market tab opens on a search and negotiations read while the Home is on screen (P6), once a window day: a
  // lineup or a tactic changed on the day leaves the market as it was, and the Market tab reads it again when opened. Outside the
  // windows the Market reads them when opened, so the matchdays' screens carry no read of the whole market
  useEffect(() => {
    if (!career || career.userClubId === null || (career.phase.name !== 'summer-window' && career.phase.name !== 'winter-window')) return
    const day = `${career.season}-${career.phase.name}-${career.phase.day ?? 0}`
    if (readAhead === day) return
    readAhead = day
    const m = useMarket.getState()
    void m.loadNegotiations(career.version).then(() => m.load(career.version))
  }, [career])
  // the action's result shown where the user looks. A new issue (a day passed, a matchday played, a simulation stopped) brings the
  // stop line or the news into view; a decision answered with others still waiting brings the next one into view.
  const page = useRef<HTMLDivElement>(null)
  // (the news read for the first time on this visit is not a new issue)
  const issueNow = career && news ? issueOf(career, news) : ''
  const waitingNow = career ? waitingOf(career).length : 0
  // a negotiation answered is placed by the Decisions block; a second, smooth scroll to the block's head ran on when the clone's
  // next bid was already whole on screen, and ended on the first clone of the list
  const talksNow = career ? waitingOf(career).filter((d) => d.kind === 'negotiation-reply').length : 0
  const shown = useRef({ issue: issueNow, waiting: waitingNow, talks: talksNow })
  useEffect(() => {
    const was = shown.current
    shown.current = { issue: issueNow, waiting: waitingNow, talks: talksNow }
    if (issueNow !== was.issue && was.issue !== '' && issueNow !== '') reveal(document.querySelector('[data-testid="simulate-stop"]') ?? page.current)
    else if (waitingNow > 0 && waitingNow < was.waiting && talksNow >= was.talks) reveal(document.querySelector('[data-testid="decisions-block"]'))
  }, [issueNow, waitingNow, talksNow])
  if (!career) return null
  const club = clubs?.clubs.find((c) => c.clubId === career.userClubId) ?? null
  // WM-135: without a club the offers come first, the facts say so and nothing acts for a club
  const noClub = career.userClubId === null
  // UI-090: the Opponent key opens the club the kick-off band names, the league fixture's or on the cup day the cup match's; a
  // friendly's opponent only preloads the pre-match (above)
  const opponentId = cupToday(career)?.opponentId ?? career.nextFixture?.opponentId ?? null
  const opponent = opponentId !== null ? clubs?.clubs.find((c) => c.clubId === opponentId) ?? null : null
  const date = phaseDate(career)
  // the user's manager is the clone chosen on pages 150 and 151, or the next after his retired; the career view names him
  const um = career.manager
  const managerName: CloneNameView | null = um?.name ?? manager?.name
    ?? (coach ? { firstName, dnaCode: coach.dnaCode, generation: 1, dnaName: coach.knownAs, dnaPrimeYear: null } : null)
  const managerFormation = um ? um.formations[0] : coach?.formations[0]
  const phase = career.phase.name
  const showLive = busy && phase !== 'draft' && live !== null
  const intro = career.userClubId === null ? t('news.no-club') : phase === 'summary' ? t('news.season-over')
    : phase === 'summer-window' && career.phase.day === 1 && !news?.deals.length ? t('home.story.window') : phaseText(career)
  const ctx = clubs ? { clubs: clubs.clubs, mode, userClubId: career.userClubId } : null
  const games = nextGames(career, fixtures)
  const kickoffListed = !!news?.kickoff && games.some((g) => news.kickoff!.cup ? g.kind === 'cup' : g.kind === 'league' && g.matchday === news.kickoff!.matchday)
  const latest = news?.issue ?? null
  // on the cup day the latest issue is the one before Sunday's match, so page 100 leads with the match of the day and never with
  // that issue's lead, also while the newspaper of the day is still being read
  const lead = phase === 'cup-day'
    ? (ctx && news?.kickoff ? cupDayLeadRows(ctx, news.kickoff) : [])
    : (latest && ctx ? leadRows(ctx, latest, false) : [])
  const queued = new Set(waitingMoments.map(momentKey))
  const board = career.board
  const rows = [
    header(100, date ? t('home.stamp', { season: career.season, stamp: formatStamp(date) }) : t('home.stamp-season', { season: career.season })),
    ...(club ? [{ ...title(clubNameText(club, mode)), key: 'club' }] : []),
    ...(latest && ctx ? [...mastheadRows(leagueName(career.league), latest, false), ...lead, gap()] : []),
    ...(news && ctx ? newsRows(ctx, news, intro, kickoffListed) : []),
    // WM-280: page 100's Board band on every day of the summer window, drawn from the career view
    ...(phase === 'summer-window' && board && board.season === career.season ? boardObjectiveRows(board, career.division) : []),
    // the season's moments, each once it has played full screen
    ...(ctx ? momentRows(career.moments.filter((m) => !queued.has(momentKey(m)))) : []),
    ...(latest && ctx ? homeIssueRows(ctx, latest) : []),
  ]
  // a new issue (a matchday played, a window day passed) starts its page again from the top, row by row
  const issue = issueOf(career, news)
  // the phase's action and its guards, shared with the sixth tab, which runs it
  const pacing = pacingOf(career)
  // GQ-3: the deadline day does not pass while the squad breaks WM-41
  const illegal = career.decisions.some((d) => d.kind === 'squad-illegal')
  // the lineup, the short squad and the illegal squad keep their own guards and lines
  const waiting = pacing.waiting
  const waits = waitingOf(career)
  // GQ-9: one negotiation waiting for the user is named
  const talk = waiting === 1 && waits[0].kind === 'negotiation-reply' ? news?.negotiations.find((n) => n.negotiationId === (waits[0] as { negotiationId: number }).negotiationId) ?? null : null
  // the pick of the next manager alone is named, so Next day's refusal says what it waits for
  const waitingText = talk?.name ? t('home.waiting-talks', { name: cloneNameText(talk.name, mode) })
    : waiting === 1 && waits[0].kind === 'choose-coach' ? t('home.waiting-coach') : t('home.waiting', { count: waiting })
  // the sixth tab refused by waiting decisions leaves a line over the tabs, with a key that brings the block into view; it names a
  // single talk or the manager's pick as the waiting line does, and goes with the next command
  const heldAt = useHeld((s) => s.at)
  const held = !busy && heldAt === career.version && waiting > 0
  const heldText = talk?.name ? t('home.waiting-talks', { name: cloneNameText(talk.name, mode) })
    : waiting === 1 && waits[0].kind === 'choose-coach' ? t('home.waiting-coach') : t('home.held', { count: waiting })
  const deadline = (phase === 'summer-window' && career.phase.day === WINDOW_DAYS.summer) || (phase === 'winter-window' && career.phase.day === WINDOW_DAYS.winter)
  // page 100's title names the club and its masthead the bloc, so the facts name the club only when there is none, the division
  // alone, and the season in the phase's line
  const phaseLine = [t('home.season-text', { season: career.season }), phaseText(career), ...(date ? [formatDate(date)] : [])].join(' · ')
  const facts: [string, string, React.ReactNode, Record<string, string | number>?][] = [
    ...(noClub ? [['club', t('home.club'), career.sacking ? (
      <button type="button" className="btn-text" data-testid="btn-open-sacking" onClick={() => setSackingOpen(true)}>{t('home.no-club-sacked')}</button>
    ) : t('home.no-club')] as [string, string, React.ReactNode]] : []),
    ['league', t('home.league'), divisionName(career.league, divisionTier(career.division))],
    ['phase', t('home.phase'), phaseLine],
    // his age, and from 56 the chance he retires at the season's end (WM-223); his name opens his card, except while the pick of
    // the next waits, and when retired a key to his Almanac page
    ['manager', t('home.manager'), managerName ? (
      <>
        {um && !um.retired && career.userClubId !== null
          ? <ManagerKey clubId={career.userClubId} testId="home-manager-key" fallback={<CloneName name={managerName} />} />
          : um?.retired ? <RetiredManagerKey name={managerName} /> : <CloneName name={managerName} />}
        {um?.retired ? ` · ${t('home.manager-retired')}` : um ? ` · ${t('home.manager-age', { age: um.age })}` : ''}
        {/* a formation stays whole ("4-3-3", never "4-" at a line's end) */}
        {!um?.retired && managerFormation && <> · <span className="whitespace-nowrap" data-testid="home-manager-formation">{managerFormation}</span></>}
        {um?.retireChance != null && <span className="block text-muted" data-testid="home-manager-warning">{t('home.manager-may-retire')}</span>}
      </>
    ) : ''],
    // the board's confidence as a number out of 100, its key opening the Board page, and the season's league and cup objectives on
    // one row
    ...(board ? [
      ['board', t('home.board'), (
        <>
          <button
            type="button" className="btn-text name-link" data-testid="btn-open-board" data-confidence={board.confidenceOutOf100}
            aria-label={confidenceText(board.confidenceOutOf100).label} onClick={() => push({ name: 'board' })}
          >{confidenceText(board.confidenceOutOf100).text}</button>
          {career.season > 1 || phase === 'summary' ? (
            <>
              {' '}
              <span className="block min-[600px]:inline">
                <button
                  type="button" className="btn-text name-link" data-testid="btn-home-user-seasons"
                  onClick={() => push({ name: 'user-seasons' })}
                >{t('seasons.title')}</button>
              </span>
            </>
          ) : null}
          {board.worried && <span className="block text-muted" data-testid="home-board-worried">{t('home.board-worried')}</span>}
        </>
      )] as [string, string, React.ReactNode],
      ['objectives', t('home.objectives'), (
        <span>{seasonObjectivesText(board, career.division)}</span>
      ), { 'data-league': board.league, 'data-place': board.place, 'data-cup': board.cup ?? 'none' }] as [string, string, React.ReactNode, Record<string, string | number>],
    ] : []),
    ...(noClub ? [] : [['squad', t('home.squad'), squad ? squadText(squad.rows) : ''] as [string, string, React.ReactNode]]),
    ['next', t('home.next'), (
      <div className="flex flex-col items-start gap-2">
        {phase === 'summary' ? (
          <span data-testid="home-next-fixture">{t('home.next-youth-draft')}</span>
        ) : (
          <>
            {/* page 100's kick-off band names the next match, and its Opponent key opens the opponent's squad */}
            {!opponent && <span data-testid="home-next-fixture">{t(noClub ? 'home.next-no-club' : 'home.next-none')}</span>}
            {/* the next fixture's keys; Simulate to… opens the shared dialog (no Follow match; the sixth tab opens the pre-match) */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="home-next-keys">
              <button
                type="button" className="btn-text" data-testid="btn-simulate" data-held={waiting > 0 ? 'true' : undefined}
                disabled={busy || career.followed || ownChoice(career)} onClick={() => setSheet(true)}
              >{t('home.simulate')}</button>
            </div>
          </>
        )}
      </div>
    )],
    ...(career.nextCup ? [['next-cup', t('home.next-cup'), (
      // the cup and its round on the label of its kind, which opens the cup under Competitions
      <span key="cup" className="flex flex-col items-start gap-1" data-date={career.nextCup.date}>
        <button
          type="button" className="comp-label-key" data-testid="btn-next-cup-label"
          onClick={() => push({ name: 'league', open: { section: career.nextCup!.cup.kind === 'league' ? 'national' : 'international', cup: career.nextCup!.cup } })}
        ><CompetitionLabel tag={cupTag(career.nextCup.cup, career.nextCup.stage)} testId="home-next-cup-label" className="comp-flow" /></button>
      </span>
    )] as [string, string, React.ReactNode]] : []),
    ['decisions', t('home.decisions'), career.decisions.length ? t('home.decisions-count', { count: career.decisions.length }) : t('home.decisions-none')],
  ]
  const keys: TtKey[] = [
    ...(news?.result && news.played !== null
      ? [{ id: 'open-result', label: t('news.key.result'), colour: 'red' as const, quarter: 0 as const, onPress: () => openResult(news.played!) }]
      // on a friendly day the red key lists all the day's friendlies, on the results page where Watch stands
      : news?.friendlies ? [{ id: 'open-friendlies', label: t('news.key.friendlies'), colour: 'red' as const, quarter: 0 as const, onPress: () => openFriendlies(news.friendlies!.day) }] : []),
    { id: 'open-table', label: t('news.key.table'), colour: 'green', quarter: 1, onPress: () => push({ name: 'league', open: { section: 'leagues' } }) },
    ...(opponent
      ? [{ id: 'opponent-squad', label: t('news.key.opponent'), colour: 'yellow' as const, quarter: 2 as const, onPress: () => push({ name: 'squad', clubId: opponent.clubId }) }] : []),
    { id: 'open-archive', label: t('news.key.archive'), colour: 'cyan', quarter: 3, onPress: () => push({ name: 'newspaper-archive' }) },
  ]
  const openFriendlies = (day: number) => {
    const read = useLeague.getState().friendly
    if (!read || read.day !== day || read.season !== career.season) void useLeague.getState().loadFriendly(day)
    push({ name: 'round-results', round: { kind: 'friendly', day } })
  }
  // no action bar; while the game moves on, the progress and Stop over the tabs. While a refused tab's decisions wait, a line over
  // the tabs says so with a key that shows them
  const foot = busy && phase !== 'draft' ? <SimulateBar /> : held ? (
    <p data-testid="home-held" role="alert" className="m-0 flex min-w-0 flex-1 items-center gap-2">
      <span className="min-w-0 flex-1">{heldText}</span>
      <button type="button" className="btn-text shrink-0 whitespace-nowrap" data-testid="btn-held-show" onClick={focusDecisions}>{t('home.held-show')}</button>
    </p>
  ) : null
  return (
    <ScreenFrame
      name="home" title={t('home.title')} foot={foot} tabs={<TabBar current="home" />} wide
      action={<>
        {/* back to Start, the career saved first; not while the game moves on or a followed match is open */}
        {!busy && !career.followed && (
          <button type="button" className="btn btn-back t-label" data-testid="btn-to-start" disabled={leaving} title={t('home.to-start-label')} onClick={() => { void useCareers.getState().toStart() }}>{t('home.to-start')}</button>
        )}
        <button type="button" className="btn btn-back t-label" data-testid="btn-open-almanac" onClick={() => push({ name: 'almanac' })}>{t('home.almanac')}</button>
      </>}
    >
      <div hidden={showLive}>
        <ResumedNotice />
        {!busy && (deadline || waiting > 0) && (
          // the lines the action bar held, at the page's head: the deadline day (WM-91) and what waits on the decisions block
          <div className="mb-4 flex flex-col gap-2" data-testid="home-status">
            {deadline && <p className="m-0" data-testid="home-deadline"><span className="tag">{t('market.deadline')}</span> {t('home.deadline')}</p>}
            {waiting > 0 && (
              <p className="m-0">
                <button type="button" className="btn-text" data-testid="btn-decisions-waiting" data-count={waiting} onClick={focusDecisions}>{waitingText}</button>
              </p>
            )}
          </div>
        )}
        {/* below 1000 px the grid is one column, the decisions first; from 1000 px they lead the side column beside page 100 */}
        <div className="grid gap-4 min-[1000px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] min-[1000px]:grid-rows-[auto_1fr] min-[1000px]:gap-y-0">
          <div data-testid="home-first" className="flex flex-col gap-4 empty:hidden min-[1000px]:col-start-2 min-[1000px]:row-start-1 min-[1000px]:mb-4">
            {/* at the season review Home opens the season summary, NEXT reads Youth draft and Simulate is hidden */}
            {phase === 'summary' && (
              <section className="panel m-0 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2" data-testid="home-season-review">
                <h2 className="t-label m-0">{t('season.title', { season: career.season })}</h2>
                <button type="button" className="btn-text" data-testid="btn-home-season-summary" disabled={busy} onClick={() => push({ name: 'season-complete' })}>{t('season.open')}</button>
              </section>
            )}
            <ErrorPanel error={error} budget={budget} />
            <SimulateStop />
            <EndedTalks />
            <DecisionDone />
            <DecisionsBlock negotiations={news?.negotiations ?? []} />
            {/* the club's market notice stands right under the decisions, before the facts */}
            <TransfersNotice deals={news?.ownDeals ?? []} />
            {/* the summary panel under the decisions */}
            {/* each label stands on its value's first baseline, so a key's 44 px tap area leaves its text level with the label */}
            <dl className="home-facts panel m-0 grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2" data-testid="home-facts">
              {facts.map(([id, term, value, ddAttrs]) => (
                <div key={id} className="contents">
                  <dt className="t-label text-muted" data-testid={`home-${id}-term`}>{term}</dt>
                  <dd className={`m-0${id === 'league' ? ' min-w-0 wrap-anywhere' : ''}`} data-testid={`home-${id}`} {...ddAttrs}>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div ref={page} className="flex flex-col gap-2 min-[1000px]:col-start-1 min-[1000px]:row-start-1 min-[1000px]:row-span-2" data-testid="home-news" data-issue={latest?.tag ?? ''}>
            {/* the transfers moved under the Market, the season summary, History and Retirements under the Almanac's World tab */}
            <NewsTerminal key={issue} rows={rows} keys={keys} />
          </div>
          <div className={`flex flex-col gap-4 min-[1000px]:col-start-2 min-[1000px]:row-start-2${noClub ? ' order-first' : ''}`} data-testid="home-side">
            <ManagerReport report={news?.report ?? null} />
            {career.squadProblems.length > 0 && !illegal && (
              // WM-41, GQ-3: the shortfall named from the window's first day; the deadline day raises it as a decision
              <section className="panel panel-need m-0" data-testid="home-squad-problems">
                <ul className="m-0 list-none p-0">
                  {career.squadProblems.map((p, i) => <li key={i} data-testid="home-squad-problem" data-code={p.code}>{squadProblemText(p)}</li>)}
                </ul>
              </section>
            )}
            <LineupFillsNotice fills={news?.lineupFills ?? []} />
            <ContractsNotice lists={news?.contractsEnding ?? []} />
            <SponsorNotice issue={news?.issue ?? null} />
            <WaitsNotice negotiations={news?.negotiations ?? []} />
            <PlaceNotice negotiations={news?.negotiations ?? []} />
            <MoneyNotice negotiations={news?.negotiations ?? []} />
            <NextGamesCard career={career} />
            <HomeStarters />
            {/* the user's club's friendlies played this season, at the Home's foot through the summer window, the only one with
                friendlies (WM-214); gone from matchday 1 */}
            {career.userClubId !== null && phase === 'summer-window' && <ClubFriendlies clubId={career.userClubId} played />}
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-4" data-testid="home-language">
          <div className="flex min-w-0 flex-wrap gap-x-4">
            {/* the intro again; its Continue comes back here */}
            <button type="button" className="btn-text name-link" data-testid="btn-home-intro" onClick={() => push({ name: 'intro' })}>{t('home.intro')}</button>
            {FEEDBACK_URL !== '' && <a className="btn-text name-link" href={FEEDBACK_URL} target="_blank" rel="noopener" data-testid="link-feedback">{t('home.feedback')}</a>}
          </div>
          <LanguageKey />
        </div>
      </div>
      {showLive && <LiveRun live={live} />}
      {sheet && <SimulateDialog season={career.season} phase={career.phase} held={waiting > 0} club={!noClub} onClose={() => setSheet(false)} />}
      {sackingOpen && career.sacking && <SackingSheet sacking={career.sacking} onClose={() => setSackingOpen(false)} />}
    </ScreenFrame>
  )
}
