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
import { HowTo } from '../screens/HowTo.tsx'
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
import { UserSeasons } from '../screens/UserSeasons.tsx'
import { warmCrests } from '../components/Crest.tsx'
import { useWarmShirts } from '../components/warm-shirts.ts'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { ConsentNotice } from '../components/ConsentNotice.tsx'
import { DraftReveal } from '../components/DraftReveal.tsx'
import { MomentCard } from '../components/MomentCard.tsx'
import { ErrorPanel } from '../components/ErrorPanel.tsx'
import { SimulateSaid } from '../components/SimulateSaid.tsx'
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

/**
 * One focus rule for every dialog in the document: its focus stays inside the topmost dialog while Tab moves, and closing it gives
 * the focus back to the control that opened it. ConsentNotice keeps its own trap (its layer is skipped here), and the match page's
 * own dialog lives in its frame and traps there.
 */
function useDialogFocus() {
  useEffect(() => {
    const DIALOG = '[role="dialog"], [role="alertdialog"]'
    interface Open { el: HTMLElement; opener: HTMLElement | null }
    let stack: Open[] = []
    let lastOutside: HTMLElement | null = null
    const visible = (el: HTMLElement): boolean => el.isConnected && !el.closest('[hidden], [inert], [aria-hidden="true"]')
      && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none'
    const dialogs = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(DIALOG)]
      .filter((el) => visible(el) && !el.closest('.notice-layer'))
    const top = (): HTMLElement | null => dialogs().at(-1) ?? null
    const focusables = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )].filter((el) => el.tabIndex >= 0 && visible(el) && !el.closest('[inert], [hidden], [aria-hidden="true"]'))
    const focusDialog = (dialog: HTMLElement, last = false) => {
      const list = focusables(dialog)
      const target = last ? list.at(-1) : list[0]
      if (target) { target.focus({ preventScroll: true }); return }
      if (dialog.tabIndex < 0) dialog.tabIndex = -1
      dialog.focus({ preventScroll: true })
    }
    const active = (): HTMLElement | null => {
      const el = document.activeElement as HTMLElement | null
      return el && el !== document.body && el !== document.documentElement ? el : null
    }
    let scheduled = false
    const sync = () => {
      if (scheduled) return
      scheduled = true
      requestAnimationFrame(() => {
        scheduled = false
        const now = dialogs()
        const before = stack.map((s) => s.el)
        const removed = stack.filter((s) => !now.includes(s.el))
        const next: Open[] = now.map((el) => stack.find((s) => s.el === el) ?? { el, opener: active() && !el.contains(active()) ? active() : lastOutside })
        stack = next
        const topNow = now.at(-1) ?? null
        const topBefore = before.at(-1) ?? null
        if (topNow && topNow !== topBefore && active() && !topNow.contains(active())) focusDialog(topNow)
        if (!topNow && topBefore) {
          const gone = removed.find((s) => s.el === topBefore) ?? removed.at(-1)
          const opener = gone?.opener
          // a screen that gave the focus back itself (a name's key, the match frame) has the last word
          if (!active() && opener?.isConnected && !opener.closest('[inert], [hidden], [aria-hidden="true"]')) opener.focus({ preventScroll: true })
        }
      })
    }
    const observer = new MutationObserver(sync)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'inert', 'aria-hidden', 'open'] })
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null
      if (el && !el.closest(DIALOG) && !el.closest('.notice-layer') && el !== document.body) lastOutside = el
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const dialog = top()
      if (!dialog) return
      const list = focusables(dialog)
      const el = active()
      if (list.length === 0) { e.preventDefault(); focusDialog(dialog); return }
      const first = list[0]!, last = list[list.length - 1]!
      if (!el || !dialog.contains(el) || !list.includes(el)) { e.preventDefault(); (e.shiftKey ? last : first).focus({ preventScroll: true }); return }
      if (e.shiftKey && el === first) { e.preventDefault(); last.focus({ preventScroll: true }) }
      else if (!e.shiftKey && el === last) { e.preventDefault(); first.focus({ preventScroll: true }) }
    }
    document.addEventListener('focusin', onFocusIn, true)
    document.addEventListener('keydown', onKey, true)
    sync()
    return () => {
      observer.disconnect()
      document.removeEventListener('focusin', onFocusIn, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [])
}

/** A focused control under the sticky foot is scrolled clear of it, so the focus mark is seen. */
function useFocusAboveFoot() {
  useEffect(() => {
    const keep = (el: HTMLElement, foot: HTMLElement) => {
      const fr = foot.getBoundingClientRect()
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0 || r.bottom <= fr.top - 8 || r.top >= fr.bottom) return
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null
      if (!el || el === document.body || el === document.documentElement) return
      // only keyboard focus moves the page; a tap's focus must not disturb the scroll the screen chose
      if (!el.matches(':focus-visible')) return
      const dialog = el.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]')
      if (dialog) {
        const foot = dialog.querySelector<HTMLElement>('.sheet-foot')
        if (foot) requestAnimationFrame(() => keep(el, foot))
        return
      }
      if (el.closest('[data-screen-foot]')) return
      requestAnimationFrame(() => {
        const foot = document.querySelector<HTMLElement>('[data-screen-foot]')
        if (foot) keep(el, foot)
      })
    }
    // the page keeps room for the foot only while Tab moves the focus: left there, it would move the scrolls a tap starts
    const root = document.documentElement
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Tab') root.dataset.keys = '' }
    const onPointer = () => { delete root.dataset.keys }
    document.addEventListener('focusin', onFocus, true)
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onPointer, true)
    return () => {
      document.removeEventListener('focusin', onFocus, true)
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onPointer, true)
      onPointer()
    }
  }, [])
}

/**
 * The title and focus each screen announces: the window title names the screen's heading, and a screen change moves focus to that
 * heading once, after the screen that focused one of its own keys has had its chance. A dialog keeps the focus, and a redraw of the
 * same screen (the draft's board, a heading whose data arrives later) moves neither title nor focus unless its view changed.
 */
function useScreenAnnouncement(screen: ReturnType<typeof currentScreen>, move: number, lang: string) {
  const last = useRef<string | null>(null)
  const pending = useRef(false)
  const hadDialog = useRef(false)
  const screenRef = useRef(screen)
  const moveRef = useRef(move)
  screenRef.current = screen
  moveRef.current = move
  useEffect(() => {
    let frame = 0
    let timer = 0
    // focus lays the page out at once: it waits for the screen to be painted, so a tap answers as soon as before (P6)
    const focusHeading = () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      frame = requestAnimationFrame(() => { timer = window.setTimeout(focusNow) })
    }
    const focusNow = () => {
      if (document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]')) return
      const active = document.activeElement as HTMLElement | null
      // a match frame on the screen holds the focus the user gave it; hidden, it is inert and its focus is none to keep
      const usable = active && active !== document.body && active !== document.documentElement && active.isConnected
        && !active.closest('[inert], [hidden], [aria-hidden="true"]')
      if (usable) return
      const current = document.querySelector<HTMLElement>('[data-screen-root] h1')
      if (!current?.isConnected) return
      if (current.tabIndex < 0) current.tabIndex = -1
      current.focus({ preventScroll: true })
    }
    const sync = () => {
      const root = document.querySelector('[data-screen-root]')
      const heading = root?.querySelector<HTMLElement>('h1') ?? null
      const text = (heading?.textContent ?? '').replace(/\s+/g, ' ').trim()
      const title = text ? `${text} · ${t('app.title')}` : t('app.title')
      if (document.title !== title) document.title = title
      const shown = root?.querySelector<HTMLElement>('[data-testid^="screen-"]')
      const view = shown?.getAttribute('data-view') ?? ''
      const id = `${moveRef.current}:${JSON.stringify(screenRef.current)}:${shown?.getAttribute('data-testid') ?? ''}:${view}`
      const dialog = !!document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]')
      if (id === last.current) {
        if (pending.current && heading) { pending.current = false; focusHeading() }
        else if (hadDialog.current && !dialog && heading) focusHeading()
        hadDialog.current = dialog
        return
      }
      const first = last.current === null
      last.current = id
      pending.current = !first && !heading
      hadDialog.current = dialog
      if (!first && heading) focusHeading()
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-view'] })
    return () => observer.disconnect()
  }, [screen, move, lang])
}

export function App() {
  const boot = useSession((s) => s.boot)
  const fault = useSession((s) => s.fault)
  const seed = useSession((s) => s.seed)
  const screen = useNav(currentScreen)
  const nav = useNav()
  const draw = useSession((s) => s.draw)
  const noticeOpen = useNotice((s) => s.open)
  const lang = useLang((s) => s.lang)   // a language change re-renders the whole tree
  // the consent dialog blocks every screen and overlay under it; the intro before Start is not blocked
  const blocked = noticeOpen && screen.name !== 'intro'
  // a user without a club has no squad, tactics or market of his own
  const noClub = useCareer((s) => s.career !== null && s.career.userClubId === null)
  useLeaveGuard()
  useScrollRule()
  useScreenAnnouncement(screen, nav.move.n, lang)
  useDialogFocus()
  useFocusAboveFoot()
  useWarmShirts()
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
      {screen.name === 'how-to' && <HowTo />}
      {screen.name === 'world-size' && <WorldSize />}
      {screen.name === 'almanacs' && <Almanacs />}
      {screen.name === 'coach' && <Coach next={screen.next === true} />}
      {screen.name === 'first-name' && <FirstName next={screen.next === true} />}
      {screen.name === 'draw' && <Draw />}
      {screen.name === 'new-career' && <NewCareer onStart={() => void startCareer()} />}
      {screen.name === 'loading' && <Loading task="world" quick={screen.quick} />}
      {screen.name === 'draft' && <Draft />}
      {screen.name === 'home' && <Home />}
      {screen.name === 'board' && <Board />}
      {screen.name === 'squad' && (noClub && screen.clubId == null ? <NoClub tab="squad" /> : <Squad key={screen.clubId ?? 'own'} clubId={screen.clubId ?? null} fromCard={screen.fromCard} />)}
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
      {screen.name === 'user-seasons' && <UserSeasons />}
      </div>
      <CardHost />
      <PersonCardHost />
      <DealRevealHost />
      <MomentHost />
      </div>
      <SimulateSaid />
      {/* the consent dialog stands above every screen and overlay from Start on; the intro does not show it */}
      {screen.name !== 'intro' && <ConsentNotice />}
      {screen.name !== 'intro' && !noticeOpen && <EditorAlmanacHost />}
    </div>
  )
}
