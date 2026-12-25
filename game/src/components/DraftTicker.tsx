// DraftTicker: the other clubs' picks, played one by one before the user's turn. The AI clubs pick inside the user's command, so
// the engine never waits on the ticker: it plays the picks the command recorded, and stops while the reveal shows.
//
// The pace is `ticker-pace.ts`'s: a pick slower than a frame waits its whole gap after the one before, and faster picks play
// several an update. Each row carries its gap and the time it played. Skip plays the rest at once, and under prefers-reduced-motion
// the picks show whole (style guide §7).
//
// A round switch above the list follows the round in play until the user moves to another; Current round brings it back. The
// round's picks show in order in a panel of fixed height that scrolls inside. Only the chosen round's rows are drawn, each a memo,
// and a switch draws a few rows first and the rest a task later (P6).
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { clubNameOf } from './club-name.ts'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useDraft, type TickerPick } from '../stores/draft.ts'
import { useNames } from '../stores/names.ts'
import type { CloneNameView, DraftView } from '../worker/protocol.ts'
import { useWholeNames } from './useWholeNames.ts'
import { NameKey } from './NameKey.tsx'
import { pickGaps } from './ticker-pace.ts'

/** The shortest gap between two updates of the screen; a faster pace plays several picks an update. */
const FRAME = 50
/** The rows a round shows on the render that switches to it; the rest a task later, so the tap answers first (P6). */
const FIRST_ROWS = 12

/** Plays the ticker's waiting picks while `paused` is false. */
export function useTickerPlayback(paused: boolean) {
  const total = useDraft((s) => s.log.length)
  useEffect(() => {
    const from = useDraft.getState().played
    if (paused || from >= total) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { useDraft.getState().skip(); return }
    const gaps = pickGaps(useDraft.getState().log.slice(from, total))
    // the time the pick before the next one was due, or the playback began; a pick shows once its gap has passed since then
    let anchor = performance.now()
    useDraft.getState().plan(from, gaps, anchor)
    let id = 0
    const tick = () => {
      const s = useDraft.getState()
      const i = s.played - from   // the next pick of this playback; past the end once Skip has played them
      if (i >= gaps.length) return
      const now = performance.now()
      let left = now - anchor
      let n = 0
      while (i + n < gaps.length && gaps[i + n] <= left) { left -= gaps[i + n]; n++ }
      if (n > 0) {
        s.advance(n, now)
        // a next pick slower than a frame waits its whole gap from now; faster ones keep the time left over, so they keep their pace
        anchor = i + n < gaps.length && gaps[i + n] >= FRAME ? now : now - left
      }
      if (i + n < gaps.length) id = window.setTimeout(tick, Math.max(FRAME, anchor + gaps[i + n] - now))
    }
    id = window.setTimeout(tick, Math.max(FRAME, gaps[0]))
    return () => clearTimeout(id)
  }, [total, paused])
}

/** A club's name as the ticker shows it: "You" for the user's club, else the club's name in the names' mode (DEC-25). */
export function useClubLabel(userClubId: number | null): (clubId: number) => string {
  const clubs = useCareer((s) => s.clubs)
  const mode = useNames((s) => s.mode)
  return useCallback((id: number) => {
    return id === userClubId ? t('draft.you') : clubNameOf(clubs?.clubs, id, mode)
  }, [clubs, mode, userClubId])
}

// each pick's name is a key to his card; the ticker's clock and its following of the last pick stay as they are while a card is
// open.
const PickRow = memo(function PickRow({ p, club, name, fresh, own, gap, at }: {
  p: TickerPick; club: string; name: CloneNameView | null; fresh: boolean; own: boolean; gap: number | undefined; at: number | undefined
}) {
  return (
    <li className={`ticker-row ${fresh ? 'ticker-new' : ''} ${own ? 'ticker-own' : ''}`}
      data-testid={`pick-${p.round}-${p.pick}`} data-clone={p.cloneId} data-club={p.clubId} data-gap={gap} data-at={at === undefined ? undefined : at.toFixed(1)} data-fit="">
      <span className="t-data text-muted">{t('draft.ticker-pick', { round: p.round + 1, pick: p.pick + 1 })}</span>
      <span className="ticker-club" data-name="">{club}</span>
      <span className="ticker-name" data-name="">{name && <NameKey cloneId={p.cloneId} name={name} />}</span>
    </li>
  )
})

export function DraftTicker({ view, userClubId }: { view: DraftView; userClubId: number | null }) {
  const { log, played, gaps, shownAt, playStart } = useDraft(useShallow((s) => ({ log: s.log, played: s.played, gaps: s.gaps, shownAt: s.shownAt, playStart: s.playStart })))
  const club = useClubLabel(userClubId)
  const named = useMemo(() => new Map(view.picks.map((p) => [p.cloneId, p.name])), [view.picks])
  const playing = played < log.length
  const next = playing ? log[played] : null
  // the round in play: the next pick's while the ticker plays, else the view's
  const live = next ? next.round : view.round
  const [chosen, setChosen] = useState<number | null>(null)
  const round = chosen !== null && chosen < live ? chosen : live
  const go = (r: number) => setChosen(r >= live ? null : r)
  // the first log index of each round; the log is in pick order, so a round's picks are one run of it
  const starts = useMemo(() => {
    const at: number[] = []
    log.forEach((p, i) => { if (at[p.round] === undefined) at[p.round] = i })
    return at
  }, [log])
  const from = starts[round] ?? played
  let to = from
  while (to < played && log[to].round === round) to++
  const [whole, setWhole] = useState(round)
  useEffect(() => {
    if (whole === round) return
    const id = setTimeout(() => setWhole(round), 0)
    return () => clearTimeout(id)
  }, [whole, round])
  const shown = log.slice(from, whole === round ? to : Math.min(to, from + FIRST_ROWS))
  const listRef = useRef<HTMLOListElement>(null)
  const following = round === live
  useEffect(() => { const el = listRef.current; if (el && following) el.scrollTop = el.scrollHeight }, [following, to, round, whole])
  useEffect(() => { if (listRef.current && !following) listRef.current.scrollTop = 0 }, [following, round])
  // a pick whose club or clone does not fit its column on one line takes two lines, each name across both columns
  const mode = useNames((s) => s.mode)
  useWholeNames(listRef, `${round}-${from}-${shown.length}-${mode}`)
  return (
    <section className="ticker flex flex-col gap-1" aria-labelledby="draft-picks-h" data-testid="draft-picks" data-scroll-anchor="" data-playing={playing ? 'true' : 'false'} data-played={played} data-play-start={playStart.toFixed(1)}>
      <h2 id="draft-picks-h" className="t-label m-0 text-muted">{t('draft.picks')}</h2>
      <p className={`ticker-clock m-0 ${playing ? 'text-accent' : 'text-own'}`} data-testid="ticker-clock" aria-live="off">
        <span className="t-label">{t('draft.on-clock')}</span>
        <span className="font-semibold">{next ? club(next.clubId) : t('draft.on-clock-you')}</span>
        {next && <span className="t-data text-muted">{t('draft.ticker-pick', { round: next.round + 1, pick: next.pick + 1 })}</span>}
      </p>
      <div className="ticker-rounds" data-testid="ticker-rounds" data-round={round + 1} data-live={live + 1}>
        <button type="button" className="ticker-arrow" data-testid="btn-round-prev" disabled={round === 0} aria-label={t('draft.round-prev')} onClick={() => go(round - 1)}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><polygon points="11,2 11,14 4,8" fill="currentColor" /></svg>
        </button>
        <span className="ticker-round t-label" data-testid="ticker-round" aria-live="polite">{t('draft.round', { round: round + 1, rounds: view.rounds })}</span>
        <button type="button" className="ticker-arrow" data-testid="btn-round-next" disabled={round >= live} aria-label={t('draft.round-next')} onClick={() => go(round + 1)}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><polygon points="5,2 5,14 12,8" fill="currentColor" /></svg>
        </button>
        {!following && <button type="button" className="btn ticker-current" data-testid="btn-round-current" onClick={() => setChosen(null)}>{t('draft.round-current')}</button>}
      </div>
      {shown.length === 0 && <p className="m-0 text-muted" data-testid="ticker-none">{t('draft.picks-none')}</p>}
      <ol ref={listRef} className="ticker-list m-0 list-none p-0" data-testid="ticker-rows" data-round={round + 1}>
        {shown.map((p, k) => (
          <PickRow key={`${p.round}-${p.pick}`} p={p} club={club(p.clubId)} name={p.name ?? named.get(p.cloneId) ?? null}
            fresh={following && playing && k === shown.length - 1} own={p.clubId === userClubId} gap={gaps[from + k]} at={shownAt[from + k]} />
        ))}
      </ol>
    </section>
  )
}
