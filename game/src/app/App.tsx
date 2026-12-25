// The app (runtime-design §12.1): boots the worker and the pack on mount, shows PackError when the pack fails, and otherwise the
// screen on top of the navigation stack, with the player card's popup over it. The stack opens on the intro, which the pack boots
// under. Start career shows Loading while new-career creates the world, then the draft. A deal of the user's for a legend of
// stature 6 or more plays the draft's reveal over every screen.
import { useEffect, useLayoutEffect, useRef } from 'react'

import { Almanac } from '../screens/Almanac.tsx'
import { AlmanacClone } from '../screens/AlmanacClone.tsx'
import { AlmanacCoach, AlmanacManager } from '../screens/AlmanacCoach.tsx'
import { AlmanacLegend } from '../screens/AlmanacLegend.tsx'
import { Almanacs } from '../screens/Almanacs.tsx'
import { Board } from '../screens/Board.tsx'
import { Coach } from '../screens/Coach.tsx'
import { WorldSize } from '../screens/WorldSize.tsx'
import { Draft } from '../screens/Draft.tsx'
import { Draw } from '../screens/Draw.tsx'
import { FirstName } from '../screens/FirstName.tsx'
import { Home } from '../screens/Home.tsx'
import { Intro } from '../screens/Intro.tsx'
import { League } from '../screens/League.tsx'
import { MatchChronicle } from '../screens/MatchChronicle.tsx'
import { PreMatch } from '../screens/PreMatch.tsx'
import { CupDayResult, FriendlyResult, MatchdayResult, MatchReportScreen, PlayedMatchScreen } from '../screens/MatchdayResult.tsx'
import { RoundResults } from '../screens/RoundResults.tsx'
import { SeasonComplete } from '../screens/SeasonComplete.tsx'
import { SeasonHistory } from '../screens/SeasonHistory.tsx'
import { SeasonRetirements } from '../screens/SeasonRetirements.tsx'
import { SeasonYouthDraft } from '../screens/SeasonYouthDraft.tsx'
import { Loading } from '../screens/Loading.tsx'
import { Market } from '../screens/Market.tsx'
import { NewCareer } from '../screens/NewCareer.tsx'
import { NewspaperArchive } from '../screens/NewspaperArchive.tsx'
import { NewspaperIssue } from '../screens/NewspaperIssue.tsx'
import { NoClub } from '../screens/NoClub.tsx'
import { PackError } from '../screens/PackError.tsx'
import { PlayerCard } from '../screens/PlayerCard.tsx'
import { PersonCardHost } from '../components/PersonCard.tsx'
import { Squad } from '../screens/Squad.tsx'
import { Start } from '../screens/Start.tsx'
import { Tactics } from '../screens/Tactics.tsx'
import { Transfers } from '../screens/Transfers.tsx'
import { warmCrests } from '../components/Crest.tsx'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { ConsentNotice } from '../components/ConsentNotice.tsx'
import { DraftReveal } from '../components/DraftReveal.tsx'
import { MomentCard } from '../components/MomentCard.tsx'
import { ErrorPanel } from '../components/ErrorPanel.tsx'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useLang } from '../stores/lang.ts'
import { listenDealReveals, useDealReveal } from '../stores/deal-reveal.ts'
import { listenEndedTalks } from '../stores/ended-talks.ts'
import { listenMoments, useMoments } from '../stores/moments.ts'
import { useEditorAlmanac } from '../stores/editor-almanac.ts'
import { useNotice } from '../stores/notice.ts'
import { useSession } from '../stores/session.ts'
import { currentScreen, useCard, useNav } from './screens.ts'
import { momentKey } from './moments.ts'
import { openAtAnchor, restoreTo } from './scroll.ts'

/** while a career exists the browser asks before a reload, a close or a leave (the career lives in the worker's memory). */
let leaving = false
/** The reload after an engine fault is the user's own tap and the career is already gone: it does not ask. */
const reloadAfterFault = () => { leaving = true; location.reload() }

export function useLeaveGuard() {
  const hasCareer = useCareer((s) => s.career !== null)
  useEffect(() => {
    if (!hasCareer) return
    const guard = (e: BeforeUnloadEvent) => { if (leaving) return; e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [hasCareer])
}

/** The player card's popup over the screen it was opened from; closed, the screen under it is at the spot it was. */
function CardHost() {
  const cloneId = useCard((s) => s.cloneId)
  const under = useRef<{ y: number; n: number } | null>(null)
  useLayoutEffect(() => {
    if (cloneId !== null) { under.current = useCard.getState().under; return }
    const was = under.current
    under.current = null
    // the card closed on the screen it opened on (not on a legend page it led to): that screen at the same spot, checked in the
    // frame after the close, so the close's answer is drawn without a layout read first (P6)
    if (was && was.n === useNav.getState().move.n) {
      requestAnimationFrame(() => { if (was.n === useNav.getState().move.n && Math.abs(scrollY - was.y) > 1) scrollTo(0, was.y) })
    }
  }, [cloneId])
  return cloneId === null ? null : <PlayerCard key={cloneId} cloneId={cloneId} />
}

/** the reveal of a purchase or a signing of the user's agreed by every party, one at a time, over the screen it was agreed on. */
function DealRevealHost() {
  const head = useDealReveal((s) => s.queue[0] ?? null)
  const done = useDealReveal((s) => s.done)
  useEffect(listenDealReveals, [])
  return head === null ? null : <DraftReveal key={head.key} level={head.level} name={head.name} onDone={done} />
}

/**
 * the season's moments of the user's club, one at a time, each closed by a tap. One waits while a reveal plays, while the followed
 * match is on screen and while the game moves on, so it opens on the result or the Home that follows.
 */
function MomentHost() {
  const head = useMoments((s) => s.queue[0] ?? null)
  const done = useMoments((s) => s.done)
  const revealing = useDealReveal((s) => s.queue.length > 0)
  const busy = useCareer((s) => s.busy)
  const watching = useNav((n) => n.stack[n.stack.length - 1]?.name === 'match-chronicle')
  useEffect(listenMoments, [])
  return head === null || revealing || busy || watching ? null : <MomentCard key={momentKey(head)} moment={head} onDone={done} />
}

/** the question on an almanac the online editor hands over. */
function EditorAlmanacHost() {
  const offer = useEditorAlmanac((s) => s.offer)
  const { accept, decline } = useEditorAlmanac.getState()
  return offer && (
    <ConfirmDialog
      id="editor-almanac" title={t('almanacs.editor-title')} text={t('almanacs.editor-text', { name: offer.name })} confirm={t('almanacs.editor-open')}
      busy={false} error={null} onConfirm={() => void accept()} onCancel={decline}
    />
  )
}

/** the scroll after each move of the navigation: a screen opened at its anchor (the push or the reset already put the window at the
 *  top), Back at the place it was left. */
function useScrollRule() {
  const move = useNav((n) => n.move)
  useLayoutEffect(() => {
    if (move.n === 0) return
    if (move.back) restoreTo(move.y)
    else openAtAnchor()
  }, [move])
}

export function App() {
  const boot = useSession((s) => s.boot)
  const fault = useSession((s) => s.fault)
  const seed = useSession((s) => s.seed)
  const screen = useNav(currentScreen)
  const nav = useNav()
  const draw = useSession((s) => s.draw)
  const noticeOpen = useNotice((s) => s.open)
  useLang((s) => s.lang)   // a language change re-renders the whole tree
  // the consent dialog blocks every screen and overlay under it; the intro before Start is not blocked
  const blocked = noticeOpen && screen.name !== 'intro'
  // a user without a club has no squad, tactics or market of his own
  const noClub = useCareer((s) => s.career !== null && s.career.userClubId === null)
  useLeaveGuard()
  useScrollRule()
  useEffect(() => { useSession.getState().start() }, [])
  useEffect(() => { listenEndedTalks(() => useCareer.getState().career?.season ?? 0) }, [])
  useEffect(() => { if (draw) warmCrests(draw.leagues.flatMap((l) => l.divisions.flatMap((d) => d.clubs))) }, [draw])
  const startCareer = async () => {
    nav.push({ name: 'loading' })
    if (await useCareer.getState().create()) nav.reset({ name: 'draft' })
    else nav.back()
  }
  if (boot === 'pack-error') return <PackError />
  return (
    <div data-boot={boot} data-seed={seed}>
      <div data-app-content="" inert={blocked || undefined}>
      <div data-screen-root="">
      {fault && (
        // over the chronicle's frame and its layer as well, so an engine fault during a match is seen
        <div className="column px-4 pt-2 relative z-[12]">
          <ErrorPanel error={fault} />
          <button type="button" className="btn" data-testid="btn-fault-reload" onClick={reloadAfterFault}>{t('fault.reload')}</button>
        </div>
      )}
      {screen.name === 'intro' && <Intro />}
      {screen.name === 'start' && <Start />}
      {screen.name === 'world-size' && <WorldSize />}
      {screen.name === 'almanacs' && <Almanacs />}
      {screen.name === 'coach' && <Coach next={screen.next === true} />}
      {screen.name === 'first-name' && <FirstName next={screen.next === true} />}
      {screen.name === 'draw' && <Draw />}
      {screen.name === 'new-career' && <NewCareer onStart={() => void startCareer()} />}
      {screen.name === 'loading' && <Loading task="world" />}
      {screen.name === 'draft' && <Draft />}
      {screen.name === 'home' && <Home />}
      {screen.name === 'board' && <Board />}
      {screen.name === 'squad' && (noClub && screen.clubId == null ? <NoClub tab="squad" /> : <Squad clubId={screen.clubId ?? null} />)}
      {screen.name === 'tactics' && (noClub ? <NoClub tab="tactics" /> : <Tactics />)}
      {screen.name === 'league' && <League key={JSON.stringify(screen.open ?? null)} open={screen.open} />}
      {screen.name === 'matchday-result' && <MatchdayResult matchday={screen.matchday} />}
      {screen.name === 'cup-result' && <CupDayResult date={screen.date} />}
      {screen.name === 'friendly-result' && <FriendlyResult day={screen.day} />}
      {screen.name === 'round-results' && <RoundResults round={screen.round} />}
      {screen.name === 'match-report' && <MatchReportScreen competition={screen.competition} fixture={screen.fixture} round={screen.round} />}
      {screen.name === 'played-match' && <PlayedMatchScreen key={JSON.stringify(screen.match)} match={screen.match} />}
      {screen.name === 'pre-match' && <PreMatch />}
      {screen.name === 'match-chronicle' && <MatchChronicle />}
      {screen.name === 'season-complete' && <SeasonComplete />}
      {screen.name === 'newspaper-archive' && <NewspaperArchive />}
      {screen.name === 'newspaper-issue' && <NewspaperIssue key={`${screen.season}-${screen.tag}`} season={screen.season} tag={screen.tag} />}
      {screen.name === 'transfers' && <Transfers />}
      {screen.name === 'market' && (noClub ? <NoClub tab="market" /> : <Market />)}
      {screen.name === 'almanac' && <Almanac />}
      {screen.name === 'almanac-legend' && <AlmanacLegend key={screen.dnaId} dnaId={screen.dnaId} fromCard={screen.fromCard} />}
      {screen.name === 'almanac-clone' && <AlmanacClone key={screen.cloneId} cloneId={screen.cloneId} />}
      {screen.name === 'almanac-coach' && <AlmanacCoach key={screen.record} record={screen.record} />}
      {screen.name === 'almanac-manager' && <AlmanacManager key={screen.clubId} clubId={screen.clubId} fromCard={screen.fromCard} />}
      {screen.name === 'youth-draft' && <SeasonYouthDraft />}
      {screen.name === 'retirements' && <SeasonRetirements />}
      {screen.name === 'history' && <SeasonHistory />}
      </div>
      <CardHost />
      <PersonCardHost />
      <DealRevealHost />
      <MomentHost />
      </div>
      {/* the consent dialog stands above every screen and overlay from Start on; the intro does not show it */}
      {screen.name !== 'intro' && <ConsentNotice />}
      {screen.name !== 'intro' && !noticeOpen && <EditorAlmanacHost />}
    </div>
  )
}
