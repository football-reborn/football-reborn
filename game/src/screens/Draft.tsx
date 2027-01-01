// The season-1 draft (runtime-design §12.1, WM-16, DEC-64, the start mockup's page 500). It opens on the user's 18 by role with the
// open places and the round that fills each, with Play the draft and Auto-complete (DEC-32). The board shows the user's squad by
// role with its open places, the round's candidates as one table (DraftList) with Pick, and the ticker of the picks (DraftTicker);
// from the tablet's landscape width the three stand side by side, on the phone in one column, the ticker first. The AI clubs pick
// inside the user's command; the ticker then plays their picks one by one, and the user is on the clock when it ends or on Skip.
// Auto-pick makes this pick and Auto-complete the rest of the draft. A pick of a legend of stature 6, 6.5 or 7 plays the reveal
// (DEC-37), and the ticker waits for it; after the last pick, and the reveal, the app opens Home. The user's club and its division
// head the page. While the ticker plays, the candidates its picks took stay listed until their pick plays, then turn grey with the
// picking club's name; each leaves the list a second after his pick plays, and the count of free clones drops as it plays. A
// candidate's card has Pick too; both send the pick through the draft store's `act`. Restart, under the list for the whole draft,
// asks first, then drops the career and opens the coach choice (app/restart.ts).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { restartCareer } from '../app/restart.ts'
import { useCard, useNav } from '../app/screens.ts'
import { openAtAnchor, reveal as bringIntoView } from '../app/scroll.ts'
import { CloneName } from '../components/CloneName.tsx'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { DraftList } from '../components/DraftList.tsx'
import { DraftTicker, useClubLabel, useTickerPlayback } from '../components/DraftTicker.tsx'
import { DraftReveal } from '../components/DraftReveal.tsx'
import { ErrorPanel } from '../components/ErrorPanel.tsx'
import { PositionCode } from '../components/PositionCode.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { useStaged } from '../components/staged.ts'
import { Spinner } from '../components/Spinner.tsx'
import { Terminal } from '../components/Terminal.tsx'
import { useWholeNames } from '../components/useWholeNames.ts'
import { bar, header, story, title } from '../components/terminal.ts'
import type { Key } from '../i18n/en.ts'
import { clubNameText } from '../i18n/names.ts'
import { formatStamp, summerDayDate, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { LINGER, boardCandidates, heldCandidates, leftAt, useDraft, type DraftSort, type DraftSortKey } from '../stores/draft.ts'
import { useNames } from '../stores/names.ts'
import type { CloneId, CloneRowView, DraftView, Role } from '../worker/protocol.ts'
import { useSession } from '../stores/session.ts'
import { divisionName } from '../components/competition-names.ts'
import { divisionTier } from '../app/world-shape.ts'

const ROLES: Role[] = ['P', 'D', 'M', 'F']
/** WM-16: the role each of the seven rounds drafts. */
const ROUND_ROLES: Role[] = ['P', 'D', 'D', 'M', 'M', 'F', 'F']

/** The rounds, from 1, that fill the role's open places, in order; a round already past fills none. */
function openRounds(view: DraftView, role: Role): number[] {
  const open = view.quota[role].need - view.quota[role].have
  return ROUND_ROLES.map((r, k) => (r === role ? k + 1 : 0)).filter((k) => k > 0 && k > view.round).slice(-open)
}

/** The user's clones of `role` and its open places, the next one lit on the board when this round fills it. */
function RolePlaces({ view, role, lit, onOpen }: { view: DraftView; role: Role; lit: boolean; onOpen: (cloneId: number) => void }) {
  const rows = view.squad.filter((r) => r.role === role)
  const q = view.quota[role]
  const mode = useNames((m) => m.mode)
  const list = useRef<HTMLUListElement>(null)
  useWholeNames(list, `${rows.map((r) => r.cloneId).join(',')}-${mode}`)
  return (
    <section data-testid={`places-${role}`} aria-labelledby={`places-${role}-h`}>
      <h3 id={`places-${role}-h`} className="role-band t-label m-0">
        <span>{t(`role.${role}` as Key)}</span><span className="t-data" data-testid={`places-${role}-count`}>{t('draft.quota', { have: q.have, need: q.need })}</span>
      </h3>
      <ul ref={list} className="m-0 list-none p-0">
        {rows.map((r) => (
          <li key={r.cloneId}>
            <button type="button" className="row-btn draft-place places-cols w-full" data-testid={`row-own-${r.cloneId}`} data-fit="" onClick={() => onOpen(r.cloneId)}>
              <span className="t-data text-muted"><PositionCode id={r.mainPosition} /></span>
              <span className="min-w-0 text-left" data-name=""><CloneName name={r.name} /></span>
              <span className="t-data text-muted" data-testid="place-age">{r.age}</span>
            </button>
          </li>
        ))}
        {openRounds(view, role).map((round, k) => (
          <li key={`open-${round}`} className={`draft-place ${lit && k === 0 && round === view.round + 1 ? 'draft-place-lit' : 'draft-place-open'}`} data-testid={`open-${role}-${round}`}>
            <span>{t('draft.open-place')}</span><span className="t-label">{t('draft.open-round', { round })}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** the places' columns named once, over the four roles, as a table's head. */
function PlacesHead() {
  return (
    <p className="draft-place places-cols t-label m-0 text-muted" data-testid="places-head">
      <span>{t('draft.sort.position')}</span><span>{t('draft.sort.name')}</span><span>{t('draft.sort.age')}</span>
    </p>
  )
}

type Turn = null | 'play' | 'turn' | 'wait'

/**
 * what a turn of the draft brings into view, by the scroll rule's `reveal`. After the user's pick, while the other clubs' picks
 * play: the page's top, where the role's page, the club and the ticker's head stand, or as near it as shows the ticker whole above
 * the screen's foot. At the user's turn: the candidates' head and first three rows. Reads the layout: called in a frame.
 */
function showTurn(turn: 'play' | 'turn'): void {
  if (turn === 'play') { bringIntoView(document.querySelector('[data-testid="draft-picks"]'), 'page-top'); return }
  const list = document.querySelector('[data-testid="draft-list"]')
  const third = list?.querySelectorAll('[data-testid="draft-rows"] > li')[2]
  bringIntoView(list, 'nearest', list && third ? third.getBoundingClientRect().bottom - list.getBoundingClientRect().top : Infinity)
}

/**
 * a turn's scroll held while a card was open, run once the card is closed, in the frame after the card host puts the screen back at
 * the card's spot, unless a newer turn has come. A component of its own, so the card's opening and closing do not draw the draft's
 * screen again (P6).
 */
function HeldTurn({ held, last }: { held: { current: Turn }; last: { current: Turn } }) {
  const cardOpen = useCard((s) => s.cloneId !== null)
  useEffect(() => {
    const was = held.current
    if (cardOpen || was === null || was === 'wait' || was !== last.current) return
    held.current = null
    const id = requestAnimationFrame(() => showTurn(was))
    return () => cancelAnimationFrame(id)
  }, [cardOpen, held, last])
  return null
}

/** moves the store's `left` on as each played pick's linger ends; under prefers-reduced-motion a played pick leaves at once. */
function useLeaving() {
  const { played, left, shownAt } = useDraft(useShallow((s) => ({ played: s.played, left: s.left, shownAt: s.shownAt })))
  const linger = useMemo(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : LINGER), [])
  useEffect(() => {
    if (left >= played) return
    let id = 0
    // a timer may fire a fraction of a millisecond early: it then waits again rather than leave the row taken
    const tick = () => {
      const now = performance.now()
      const to = leftAt(shownAt, left, played, now, linger)
      if (to > left) useDraft.getState().leave(to)
      else id = window.setTimeout(tick, Math.ceil(shownAt[left] + linger - now) + 1)
    }
    tick()
    return () => clearTimeout(id)
  }, [played, left, shownAt, linger])
}

/**
 * The candidates' table: while the ticker plays, the pool as it was before the picks not yet played; a clone whose pick has played
 * shows taken with the picking club's name for a second, then leaves, and the count of free clones drops as his pick plays. Once
 * every pick has played and left, the view's free clones. Only this part follows the ticker's count, and the table keeps its sorted
 * pool and filters it, so a played pick re-renders the rows whose state changed and not the screen.
 */
function Candidates({ view, userClubId, sort, onSort, onPick, onOpen, disabled }: {
  view: DraftView; userClubId: number | null; sort: DraftSort; onSort: (key: DraftSortKey) => void
  onPick: (row: CloneRowView) => void; onOpen: (cloneId: number) => void; disabled: boolean
}) {
  const { log, played, playFrom, held, left } = useDraft(useShallow((s) => ({ log: s.log, played: s.played, playFrom: s.playFrom, held: s.held, left: s.left })))
  useLeaving()
  const playing = played < log.length
  const settled = !playing && left >= played
  const club = useClubLabel(userClubId)
  const pool = useMemo(() => (settled ? view.candidates : heldCandidates(view, log, playFrom, held)), [settled, view, log, playFrom, held])
  const board = useMemo(() => boardCandidates(pool, log, playFrom, played, left), [pool, log, playFrom, played, left])
  const taken = useMemo(() => (board.taken.size ? new Map([...board.taken].map(([id, c]) => [id, club(c)])) : undefined), [board.taken, club])
  return (
    <DraftList candidates={pool} quota={view.quota} sort={sort} onSort={onSort} onPick={onPick} onOpen={onOpen} disabled={disabled} waiting={playing}
      taken={taken} gone={board.gone} free={board.free} />
  )
}

/** said by a screen reader once the other clubs' picks have played; the picks themselves are not read out. It is written a moment
 *  after the turn comes, so the tap on Skip answers first (P6). */
function TurnLine({ text }: { text: string }) {
  const [said, setSaid] = useState('')
  useEffect(() => {
    const id = setTimeout(() => setSaid(text), text ? 300 : 0)
    return () => clearTimeout(id)
  }, [text])
  return <p className="sr-only" role="status" data-testid="draft-your-turn">{said}</p>
}

export function Draft() {
  const { view, started, sort, reveal, playing, picksLeft, pending, act, load, start, setSort, skip, clearReveal, reset } = useDraft(useShallow((s) => ({
    view: s.view, started: s.started, sort: s.sort, reveal: s.reveal, playing: s.played < s.log.length, picksLeft: s.log.length - s.played,
    pending: s.pending, act: s.act, load: s.load, start: s.start, setSort: s.setSort, skip: s.skip, clearReveal: s.clearReveal, reset: s.reset,
  })))
  const { career, busy, error, loadClubs } = useCareer(useShallow((s) => ({
    career: s.career, busy: s.busy, error: s.error, loadClubs: s.loadClubs,
  })))
  const draw = useSession((s) => s.draw)
  const mode = useNames((m) => m.mode)
  // the user's club as the drawn world lists it, so the draft names it before the world's clubs are read
  const club = draw?.leagues.flatMap((l) => l.divisions.flatMap((d) => d.clubs.map((c) => ({ c, league: l.league, tier: divisionTier(d.division) }))))
    .find((x) => x.c.clubId === career?.userClubId)
  const nav = useNav()
  const inDraft = career?.phase.name === 'draft'
  const userClubId = career?.userClubId ?? null
  useEffect(() => { void loadClubs() }, [loadClubs])
  useEffect(() => { if (inDraft) void load(career!.version) }, [inDraft, career?.version, load])
  // the draft is over: Home, once the reveal of the last pick has played
  useEffect(() => { if (career && !inDraft && !reveal) { reset(); nav.reset({ name: 'home' }) } }, [career, inDraft, reveal, reset, nav])
  const openCard = useCard((s) => s.open)
  // the Restart sheet open, and the restart on its way (false when the worker refused it)
  const [asking, setAsking] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const [restartFailed, setRestartFailed] = useState(false)
  const restart = useCallback(async () => {
    setRestarting(true)
    setRestartFailed(false)
    if (!(await restartCareer())) { setRestarting(false); setRestartFailed(true) }
  }, [])
  const onRevealDone = useCallback(() => clearReveal(), [clearReveal])

  // stable, so a busy render leaves the candidate rows as they are (P6)
  const pick = useCallback((row: CloneRowView) => void act({ type: 'draft-pick', cloneId: row.cloneId as CloneId }, 'pick'), [act])

  useTickerPlayback(reveal !== null)
  // the board read since the last command; before it the clock is still the one the user's own pick was made on
  const fresh = useDraft((s) => s.version) === career?.version
  const onClock = view && view.onTheClock === userClubId && !busy && !playing
  // Play the draft: the board drawn in place of the intro opens at its anchor, the ticker's top at the top of the screen, kept
  // while the board draws (the candidates and the squad a task later) with the browser's scroll anchoring off (it would follow the
  // page's foot as the list grows). Each turn after it: the page's top with the ticker whole while the other clubs' picks play
  // after the user's pick, and at the user's turn the candidates' head and first three rows (`showTurn`). Those read the layout in
  // the next frame, so the tap's answer is drawn without a layout read first (P6). A card open over the board keeps the page under
  // it where it is: the turn's scroll waits for the card to close (`HeldTurn`).
  const turn: Turn = !started || !view ? null : playing ? 'play' : onClock ? 'turn' : 'wait'
  const lastTurn = useRef<Turn>(null)
  const held = useRef<Turn>(null)
  useEffect(() => {
    const was = lastTurn.current
    lastTurn.current = turn
    held.current = null
    if (turn === null || turn === was) return
    if (was === null) { openAtAnchor(); return }
    if (turn === 'wait') return
    const id = requestAnimationFrame(() => { if (useCard.getState().cloneId !== null) held.current = turn; else showTurn(turn) })
    // a turn that changes before its frame (Skip at once) gives its scroll to the next one
    return () => cancelAnimationFrame(id)
  }, [turn])
  // the squad's column draws a task after the board, so the tap on Play the draft answers first (P6)
  const squadDrawn = useStaged(started)
  const rows = [header(500, formatStamp(summerDayDate(1, 1)))]
  if (!started || !view) {
    rows.push(...(view ? [bar(t('draft.round', { round: view.round + 1, rounds: view.rounds }))] : []), ...story(t('draft.story.intro')))
  } else {
    // the round and the club on the clock are the ticker's, said once; the page names the role
    rows.push(title(t(`draft.role-title.${view.role}` as Key)), ...story(t(`draft.story.${view.role}` as Key, { pick: view.pick + 1, turns: view.turns })))
  }

  // while the other clubs' picks play, the foot says how many picks are left before the user's turn.
  const foot = busy
    ? <p className="m-0 flex items-center gap-3" role="status" data-testid="draft-busy">
        <Spinner label={pending === 'pick' ? t('draft.picking') : t('draft.auto-completing')} />{pending === 'pick' ? t('draft.picking') : t('draft.auto-completing')}
      </p>
    : <>
        {started && playing && view?.onTheClock === userClubId && picksLeft > 0 && (
          <p className="m-0 basis-full t-data text-muted md:basis-auto" data-testid="draft-turn-in" data-picks={picksLeft}>
            {t('draft.turn-in', { count: picksLeft })}
          </p>
        )}
        {started && !playing && <button type="button" className="btn" data-testid="btn-auto-pick" disabled={!onClock} onClick={() => void act({ type: 'auto-draft-pick' }, 'pick')}>{t('draft.auto-pick')}</button>}
        <button type="button" className={`btn ${started && !playing ? 'btn-primary ml-auto' : ''}`} data-testid="btn-auto-complete" disabled={!view} onClick={() => void act({ type: 'auto-complete-draft' }, 'complete')}>{t('draft.auto-complete')}</button>
        {!started && <button type="button" className="btn btn-primary ml-auto" data-testid="btn-play-draft" disabled={!view} onClick={start}>{t('draft.play')}</button>}
        {started && playing && <button type="button" className="btn btn-primary ml-auto" data-testid="btn-draft-skip" onClick={skip}>{t('draft.skip')}</button>}
      </>

  const clubLine = club && (
    <p className="m-0 wrap-anywhere" data-testid="draft-club">
      <span className="font-bold text-own" data-testid="draft-club-name">{clubNameText(club.c, mode)}</span>
      <span className="text-muted">{t('draft.club-division', { division: divisionName(club.league, club.tier) })}</span>
    </p>
  )

  return (
    <ScreenFrame name="draft" title={t('draft.title')} foot={foot} wide="full" view={started ? 'board' : 'intro'}>
      {(!started || !view) && (
        <div data-testid="draft-intro" className="draft-intro">
          <div className="draft-intro-head flex flex-col gap-4">
            <Terminal page={500} rows={rows} />
            <ErrorPanel error={error} />
            {clubLine}
          </div>
          {view && (
            <section className="draft-intro-squad" data-testid="draft-squad" aria-label={t('draft.squad')}>
              <h2 className="sr-only">{t('draft.squad')}</h2>
              {/* Goalkeepers and Defenders, then Midfielders and Forwards, each column under its head on the tablet */}
              {[ROLES.slice(0, 2), ROLES.slice(2)].map((col, i) => (
                <div key={i} className={`places-col places-col-${i + 1}`}>
                  <PlacesHead />
                  {col.map((r) => <RolePlaces key={r} view={view} role={r} lit={false} onOpen={openCard} />)}
                </div>
              ))}
            </section>
          )}
        </div>
      )}
      {started && view && (
        <div data-testid="draft-board" className="draft-board">
          <div className="draft-side flex flex-col gap-4">
            <Terminal page={500} rows={rows} />
            <ErrorPanel error={error} />
            {clubLine}
            <DraftTicker view={view} userClubId={userClubId} />
          </div>
          <div className="draft-main">
            <Candidates view={view} userClubId={userClubId} sort={sort} onSort={setSort} onPick={pick} onOpen={openCard} disabled={busy || view.onTheClock !== userClubId} />
          </div>
          <section className="draft-squad flex flex-col gap-3" data-testid="draft-squad" aria-label={t('draft.squad')}>
            <h2 className="t-label m-0 text-muted">{t('draft.squad')}</h2>
            {squadDrawn && <PlacesHead />}
            {squadDrawn && ROLES.map((r) => <RolePlaces key={r} view={view} role={r} lit={r === view.role} onOpen={openCard} />)}
          </section>
        </div>
      )}
      {/* a secondary key under the list */}
      <div className="draft-restart">
        <button type="button" className="btn" data-testid="btn-draft-restart" disabled={busy || restarting} onClick={() => setAsking(true)}>{t('draft.restart')}</button>
      </div>
      {asking && (
        <ConfirmDialog
          id="restart" title={t('draft.restart-title')} text={t('draft.restart-text')} confirm={t('draft.restart')} busy={busy || restarting}
          error={restartFailed ? t('draft.restart-failed') : null} onConfirm={() => void restart()} onCancel={() => { setAsking(false); setRestartFailed(false) }}
        />
      )}
      {reveal && <DraftReveal level={reveal.level} name={reveal.name} onDone={onRevealDone} />}
      <HeldTurn held={held} last={lastTurn} />
      <TurnLine text={turn === 'turn' && fresh && view && !reveal ? t(`draft.your-turn.${view.role}` as Key) : ''} />
    </ScreenFrame>
  )
}
