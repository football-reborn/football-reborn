// The chronicle screen (runtime-design §9.8, §10.1): the followed match on the chronicle's own page
// (game/pages/match/page.html in its hosted mode, /match-page.html), in a frame of the game's origin that fills the screen.
// Home stages the frame (components/match/pageFrame.ts), so the screen shows a page already loaded.
//
// The screen sends the page the match and each minute the engine plays (stores/match.ts); the page says which minute it shows and
// how many it wants, and the store plays them a minute ahead. The page's Stop pauses it at the tap and stops the engine after the
// minute it has played; the stop sheet opens at once and fills with the engine's stop. A stop of the match's own (half-time, an
// injury, a sending-off) opens the sheet once the page has shown the action that caused it. A change of places builds the page
// again where it stands (`again`), so nothing it has shown is drawn twice.
//
// The page has no Result and no Back: the match plays to its end, which opens the result screen, a friendly's its summary. The
// screen keeps a history entry, so the phone's back gesture leaves the match on screen. A match open after a reload shows as the
// sixth tab, Match, and plays on from the row the page showed. The device's screen stays on while the match is open.
//
// The page asks the screen for the whole screen (its full-screen key), for a clone's, a manager's or the referee's card (HOST.ask,
// which pauses it until `{ fr: 'card' }`), and uses the game's names switch. The screen sends it the two clubs' sponsors and the
// boards' (`{ fr: 'sponsors' }`, runtime-design §12.10).
//
// A fault in the page (`fault`) or in the store shows a panel whose Reload loads the page again and sends it the match from the row
// it showed, so a match never waits silently for a minute that cannot come.
import { useEffect, useMemo, useRef, useState } from 'react'

import { summaryOf, useCard, useNav } from '../app/screens.ts'
import { openClone } from '../app/open-clone.ts'
import { keepAwake } from '../app/awake.ts'
import { ErrorPanel } from '../components/ErrorPanel.tsx'
import { minuteAfter, minuteLabel } from '../components/match/clock.ts'
import { hideMatchPage, matchFrame, matchPageLeaving, matchPageReady, onMatchPageReady, reloadMatchPage, showMatchPage } from '../components/match/pageFrame.ts'
import type { PageMatch } from '../components/match/record.ts'
import { shownFacts } from '../components/match/facts.ts'
import { StopSheet } from '../components/match/StopSheet.tsx'
import { clubNameText } from '../i18n/names.ts'
import { t } from '../i18n/t.ts'
import { useBrands, loadBrands } from '../stores/brands.ts'
import { useCareer } from '../stores/career.ts'
import { halfOpen, matchTitle, paceMs, useMatch } from '../stores/match.ts'
import { useNames } from '../stores/names.ts'
import { usePeople } from '../stores/people.ts'
import { sponsorShown, useSponsors } from '../sponsors/store.ts'

/** What the page last said: the row it shows, that row's minute, the score shown, and whether it waits for the next minute. */
interface Shown { ri: number; t: number; p: number; g: number[]; wait: boolean }
type FromPage = ({ fr: 'at'; want: number; id: number } & Shown) | { fr: 'stop' } | { fr: 'names'; legends: boolean } | { fr: 'full'; on: boolean; auto: boolean }
  | { fr: 'fault'; reason: string } | { fr: 'end'; to: 'half' | 'full' } | { fr: 'manager'; clubId: number } | { fr: 'referee'; code: string }
  | { fr: 'clone'; cloneId: number }

/** the history entry the screen keeps while it is open, so that the phone's back gesture leaves the match on screen. */
const MATCH_STATE = 'frMatch'
const onMatchEntry = () => { const st: unknown = history.state; return !!st && typeof st === 'object' && MATCH_STATE in st }
function keepEntry() { if (!onMatchEntry()) { try { history.pushState({ [MATCH_STATE]: 1 }, '') } catch { /* no history: nothing to keep */ } } }

/** the whole game over the screen, so the stop sheet shows over the pitch. Asked only at the page's key, a tap: the page's own full
 *  screen on a phone held in landscape covers the frame and asks the browser for nothing. No orientation is locked, so the full
 *  screen turns with the device and the page lays it out for each shape. */
function fullScreen(on: boolean, auto: boolean) {
  const el = document.documentElement
  try {
    if (on && !auto && !document.fullscreenElement) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})
    else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {})
  } catch { /* a browser with no full screen: the page's own covers the frame */ }
}

export function MatchChronicle() {
  const { view, pitch, facts, rows, ended, skipped, stopAsked, stopFrom, fault: storeFault, land, open, ahead, stop, end: endRun, resume, close } = useMatch()
  const { busy, error } = useCareer()
  const mode = useNames((s) => s.mode)
  const nav = useNav()
  const frame = useRef<HTMLIFrameElement | null>(null)
  const [ready, setReady] = useState(matchPageReady)
  const [shown, setShown] = useState<Shown | null>(null)
  /** what the page said went wrong; the panel shows it, or the store's. */
  const [pageFault, setPageFault] = useState<string | null>(null)
  /** the row the page shows, kept for the store when the screen closes midway; the row to play on from until the page says one. */
  const shownRow = useRef(useMatch.getState().resumeAt)
  /** The match the page has, how many of its rows, and whether it was told of the end and of a stop holding the engine. `id` numbers
   *  each match sent (a rebuild of the same match keeps it), and the page says it with each minute it shows. */
  const sent = useRef<{ match: PageMatch | null; rows: number; end: boolean; hold: boolean; half: boolean; land: number; id: number }>(
    { match: null, rows: 0, end: false, hold: false, half: true, land: useMatch.getState().land, id: 0 })
  useEffect(() => {
    void open()
    const awake = keepAwake()
    return () => { awake.stop(); close(shownRow.current) }
  }, [open, close])
  const title = view ? matchTitle(view) : t('match.title-none')
  // the staged frame shown while the screen is open; a page loaded again (after a reload) is sent the match from the start
  useEffect(() => {
    frame.current = showMatchPage(title)
    const off = onMatchPageReady(() => { sent.current = { match: null, rows: 0, end: false, hold: false, half: true, land: useMatch.getState().land, id: sent.current.id }; setReady(true) })
    setReady(matchPageReady())
    return () => { off(); hideMatchPage(); frame.current = null }
  }, [])
  useEffect(() => { if (frame.current) frame.current.title = title }, [title])

  const post = (msg: unknown) => frame.current?.contentWindow?.postMessage(msg, location.origin)
  // a clone's card or a person's card open over the match; the page waits for it to close
  const cloneCard = useCard((s) => s.cloneId !== null)
  const personCard = usePeople((s) => s.shown !== null)
  const cardOpen = cloneCard || personCard
  const wasCardOpen = useRef(false)
  useEffect(() => {
    if (wasCardOpen.current && !cardOpen) post({ fr: 'card' })
    wasCardOpen.current = cardOpen
  }, [cardOpen])
  // the page's messages, an event on its frame read in the page's own task (Stop's sheet opens before the next frame is drawn)
  useEffect(() => {
    const f = matchFrame()
    const on = (e: Event) => {
      const d = (e as CustomEvent<FromPage>).detail
      // a page that failed can fail once more after Reload, before the new one takes its place
      if (!d?.fr || matchPageLeaving()) return
      // the minutes the page wants are counted on the match it holds, so they ask the engine for nothing while the store holds a
      // match the page has not taken yet
      if (d.fr === 'at' && d.id === sent.current.id) {
        shownRow.current = d.ri; setShown({ ri: d.ri, t: d.t, p: d.p, g: [d.g[0], d.g[1]], wait: d.wait })
        if (sent.current.match?.rows === useMatch.getState().pitch?.rows) void ahead(d.want)
      }
      else if (d.fr === 'stop') void stop().then((held) => { if (!held) post({ fr: 'resume' }) })   // no stop holds: the page plays on
      else if (d.fr === 'full') fullScreen(d.on, d.auto)
      else if (d.fr === 'names') useNames.getState().setMode(d.legends ? 'dna' : 'clone')
      else if (d.fr === 'fault') setPageFault(d.reason)
      else if (d.fr === 'end') void endRun(d.to)
      // a manager's or the referee's name tapped on the page opens his card over the match
      else if (d.fr === 'manager') usePeople.getState().open({ kind: 'manager', clubId: d.clubId })
      else if (d.fr === 'referee') usePeople.getState().open({ kind: 'referee', code: d.code })
      // a clone's name tapped on the page opens his card over the match; the page resumes when it cannot open
      else if (d.fr === 'clone') void openClone(d.cloneId).then((opened) => { if (!opened) post({ fr: 'card' }) }, () => post({ fr: 'card' }))
    }
    f.addEventListener('fr-page', on)
    return () => f.removeEventListener('fr-page', on)
  }, [ahead, stop, endRun])
  // the back gesture pops the screen's history entry, which is put back, so the match stays on screen; the browser's full screen
  // left (the back gesture again) leaves the page's; the screen closing takes its entry and the full screen away
  useEffect(() => {
    keepEntry()
    const pop = () => keepEntry()
    const fs = () => { if (!document.fullscreenElement) post({ fr: 'full', on: false }) }
    addEventListener('popstate', pop)
    document.addEventListener('fullscreenchange', fs)
    return () => {
      removeEventListener('popstate', pop); document.removeEventListener('fullscreenchange', fs)
      if (onMatchEntry()) history.back()
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [])
  // the match once it has two minutes (the page builds a minute once it holds the next), then each minute played, to the page.
  // `half` says whether End may still play to half-time; `land`, after End's run, has the page stand where the run stopped
  const end = ended !== null, hold = !!view?.stop, half = !view || halfOpen(view)
  useEffect(() => {
    if (!ready || !pitch || !(rows >= 2 || (rows && (end || hold)))) return
    const s = sent.current
    if (s.match !== pitch) {
      // a match left midway plays on from the row the page showed; a change of places at a stop gives the same match a new record
      // over the same rows (the store's `setLineup`), and the page rebuilds it where it stands; another match starts afresh
      const again = s.match?.rows === pitch.rows, at = again ? shownRow.current : useMatch.getState().resumeAt, id = again ? s.id : s.id + 1
      post({ fr: 'match', match: pitch, end, hold, half, legends: useNames.getState().mode === 'dna', pace: paceMs(), at, again, id })
      if (!again && at) useMatch.setState({ resumeAt: 0 })
      sent.current = { match: pitch, rows: pitch.rows.length, end, hold, half, land: again ? s.land : land, id }
      if (!again) setShown(null)
    } else if (rows > s.rows || end !== s.end || hold !== s.hold || half !== s.half || land !== s.land) {
      post({ fr: 'rows', rows: pitch.rows.slice(s.rows, rows), apps: pitch.apps, end, hold, half, ...(land !== s.land ? { land: true } : {}) })
      Object.assign(s, { rows, end, hold, half, land })
    }
  }, [ready, pitch, rows, end, hold, half, land])
  useEffect(() => { if (ready) post({ fr: 'names', legends: mode === 'dna' }) }, [ready, mode])
  // the two clubs' shirt sponsors and its boards: the home club's, the away club's, then the other clubs of the home club's league;
  // each a brand, the name and the logo the list in force gives, with no link (the page's head shows none)
  const homeId = view?.homeId ?? null, awayId = view?.awayId ?? null
  const clubs = useCareer((s) => s.clubs)
  const brands = useBrands((s) => s.brands)
  const listed = useSponsors((s) => s.version)
  const league = useMemo(() => {
    const home = clubs?.clubs.find((c) => c.clubId === homeId)
    return home ? clubs!.clubs.filter((c) => c.league === home.league && c.clubId !== homeId && c.clubId !== awayId).map((c) => c.clubId) : []
  }, [clubs, homeId, awayId])
  useEffect(() => { if (homeId !== null && awayId !== null) void loadBrands([homeId, awayId, ...league]) }, [homeId, awayId, league])
  useEffect(() => {
    if (!ready) return
    const h = homeId === null ? undefined : brands[homeId], a = awayId === null ? undefined : brands[awayId]
    if (h === undefined || a === undefined) { post({ fr: 'sponsors', head: [], boards: [] }); return }
    const mark = (brand: number) => { const { name, logo } = sponsorShown(brand); return { brand, name, logo } }
    const seq = [...new Set([h, a, ...league.map((id) => brands[id])].filter((b): b is number => typeof b === 'number'))]
    post({ fr: 'sponsors', head: [h, a].map((b) => (b === null ? null : mark(b))), boards: seq.map(mark) })
  }, [ready, homeId, awayId, league, brands, listed])

  // the page has shown the last minute played: the stop's sheet, or the end's result
  const atEnd = shown !== null && shown.wait && shown.ri >= rows - 1
  useEffect(() => {
    if (cardOpen || ended === null || !(skipped || atEnd)) return
    const stack = nav.stack.filter((s) => s.name !== 'match-chronicle')
    // a friendly's end opens its summary, as a league match's opens the matchday's; a cup match's opens the cup day's
    useNav.setState({ stack: [...stack, summaryOf(ended)] })
  }, [ended, skipped, atEnd, nav.stack, cardOpen])
  // the user's stop opens the sheet at once, the engine's stop filling it when it comes; a stop of the match's own waits for the
  // page. The sheet the user's Stop opened stays mounted as it fills (its key stays `asked`), so its frame and keys do not move
  const sheet = view?.stop && (stopAsked || atEnd) ? view.stop : null
  const from = sheet && view ? (view.midMinute ? { minute: sheet.minute, plus: sheet.plus } : minuteAfter(sheet, view)) : stopFrom
  const homeClub = view ? clubs?.clubs.find((c) => c.clubId === view.homeId) : undefined
  const awayClub = view ? clubs?.clubs.find((c) => c.clubId === view.awayId) : undefined
  const goals = shown?.g ?? view?.score ?? [0, 0]
  const board = view && homeClub && awayClub
    ? { home: clubNameText(homeClub, mode), away: clubNameText(awayClub, mode), goals: [goals[0], goals[1]] as [number, number],
      facts: shownFacts(facts, goals, shown ? { minute: shown.t, plus: shown.p } : view) }
    : null
  const onResume = () => { void resume().then(() => post({ fr: 'resume' })) }
  const fault = pageFault ?? storeFault
  // the page loaded again is sent the match from the row it showed (the ready page's `resumeAt`), and the store tries again
  const onReload = () => {
    useMatch.setState({ resumeAt: shownRow.current, fault: null })
    setPageFault(null)
    setReady(false)
    reloadMatchPage()
    void ahead(0)
  }

  // the screen's layer lies over the frame and lets its taps through; the error panel and the stop sheet take theirs
  return (
    <main data-testid="screen-match-chronicle" className="fixed inset-0 z-[11] pointer-events-none">
      <h1 className="sr-only">{title}</h1>
      {shown && (
        <p className="sr-only" aria-live="off">
          <span data-testid="match-minute" data-minute={shown.t} data-plus={shown.p}>{minuteLabel(shown.t, shown.p)}</span>{' '}
          <span data-testid="match-score" data-home={shown.g[0]} data-away={shown.g[1]}>{shown.g[0]}–{shown.g[1]}</span>
        </p>
      )}
      <div className="pointer-events-auto">
        <ErrorPanel error={error} />
        {from && (sheet || stopAsked) && (
          <StopSheet key={stopAsked || !sheet ? 'asked' : `${sheet.minute}-${sheet.plus}-${sheet.cause}`} stop={sheet} from={from} busy={busy} board={board} onResume={onResume} />
        )}
      </div>
      {fault && (
        <div className="pointer-events-auto absolute inset-x-3 bottom-3">
          <div role="alert" data-testid="match-fault" className="panel panel-need flex flex-col gap-2">
            <p className="text-danger">{t('match.fault', { reason: fault })}</p>
            <button type="button" className="btn btn-primary" data-testid="btn-match-reload" onClick={onReload}>{t('match.fault-reload')}</button>
          </div>
        </div>
      )}
    </main>
  )
}
