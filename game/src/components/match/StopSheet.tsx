// StopSheet (WM-160, WM-161, WM-53): the followed match's stop. Every clone of the user's on the pitch, injured, off and on the
// bench with his match rating, his condition and his form (the mean of his last five ratings and its direction); the formation on
// Squad's pitch, each place's shirt at his level for its slot; the six sliders, for this match only. The heading names the minute a
// substitution walks on in, the one after the last the engine played.
//
// A substitution is picked in either order, from the bench or from a place, and shows on the place before Confirm. Two places on
// the pitch swap their slots, the keeper's, the injured clone's and an empty one included, from the pitch or from two rows of the
// list tapped one after the other (WM-24). The formation picker carries the eleven onto another. The hint names the step left. With
// no substitution left the pitch rows stay enabled and the bench rows do not.
//
// At the user's own stop a change is made at the next stoppage of play (WM-161): it is listed under the count with Withdraw, and
// its clones take part in no other. At a stop of the match's own Confirm makes it at once, listed with Take back until play
// restarts.
//
// An injured clone waiting for his answer leads, selected, with his mark on his place; the notice at the top holds Play short, and
// Resume asks first, naming him. A preview that takes the last substitution says that he will then play short.
//
// UI-124, UI-265: the sheet opens at Stop's tap (`stop` null, `aria-busy`) with its frame, heading and keys, and keeps one height
// as the engine's stop fills it, so nothing on it moves; its heading takes the focus once. Its keys stand in a bar always in view:
// Cancel and Confirm while a preview is open, Resume otherwise.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import type { Key } from '../../i18n/en.ts'
import { cloneNameText } from '../../i18n/names.ts'
import { cloneRowLabel } from '../../i18n/row-label.ts'
import { positionCode, positionName, t } from '../../i18n/t.ts'
import { useCareer } from '../../stores/career.ts'
import { useMatch } from '../../stores/match.ts'
import { useNames } from '../../stores/names.ts'
import { useTactics } from '../../stores/tactics.ts'
import type { FormationId, MatchStopView, SliderLevel, Slot, StopCloneView, Tactics } from '../../worker/protocol.ts'
import { ConditionBar } from '../ConditionBar.tsx'
import { Pitch, ShirtKey, type PitchSlot } from '../Pitch.tsx'
import { RoleShirt, roleLabel, shownLevel } from '../RoleShirt.tsx'
import { RatingBadge, halfPoint } from '../RatingBadge.tsx'
import { SliderControl } from '../SliderControl.tsx'
import { useWholeNames } from '../useWholeNames.ts'
import { WholeWords } from '../WholeWords.tsx'
import { ConfirmDialog } from '../ConfirmDialog.tsx'
import { CardGlyph } from '../CardGlyph.tsx'
import { NameKey, lineWithKeys } from '../NameKey.tsx'
import { PositionCode, ReadAs } from '../PositionCode.tsx'
import { GROUP_LABEL, formationGroups } from '../formations.ts'
import { useCard } from '../../app/screens.ts'
import { ScorerList } from '../ScorerList.tsx'
import { CardMark } from '../MatchSummary.tsx'
import { minuteLabel, type MinuteAt } from './clock.ts'
import { NO_FACTS, type MatchFacts } from './facts.ts'

const SLIDERS: (keyof Tactics)[] = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality']
const TREND = { up: '↑', down: '↓', level: '→' } as const

function Form({ c }: { c: StopCloneView }) {
  if (c.lastMean === null) return <span className="t-data text-muted" data-testid="form" data-value="">{t('match.form-none')}</span>
  const text = halfPoint(c.lastMean), raw = (Math.round(c.lastMean * 2) / 2).toFixed(1)
  return (
    <span className="t-data" data-testid="form" data-value={raw} aria-label={t(`match.form-label-${c.trend ?? 'level'}` as Key, { value: text })}>
      {text}{c.trend && <span className="stop-trend">{TREND[c.trend]}</span>}
    </span>
  )
}

/** a side's scorers and cards under the score, one clone a line with his minutes, each name a key to his card. */
function SideFacts({ facts, side }: { facts: MatchFacts; side: 'home' | 'away' }) {
  return (
    <div data-testid={`stop-facts-${side}`}>
      <ScorerList goals={facts.goals} side={side} testId={`stop-scorers-${side}`} itemTestId="stop-scorer" minutes />
      <ul className="m-0 list-none p-0" data-testid={`stop-cards-${side}`}>
        {facts.cards.filter((c) => c.side === side && c.name).map((c, i) => (
          <li key={i} data-testid="stop-card-line" data-kind={c.kind} data-clone={c.cloneId}>
            <CardMark kind={c.kind} /> <NameKey cloneId={c.cloneId} name={c.name!} /> <span className="t-data text-muted">{minuteLabel(c.minute, c.plus)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** a clone's goals and last card beside his name on the sheet's rows; the lines under the score say them in words. */
function RowMarks({ facts, cloneId }: { facts: MatchFacts; cloneId: number }) {
  const goals = facts.goals.filter((g) => g.cloneId === cloneId).length
  const card = facts.cards.filter((c) => c.cloneId === cloneId).at(-1)
  if (!goals && !card) return null
  return (
    <span className="stop-marks" data-testid="row-marks" data-goals={goals} data-card={card?.kind ?? ''} aria-hidden="true">
      {goals > 0 && (
        <svg width="14" height="14" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="10" fill="var(--color-text)" />
          <polygon points="12,7 17,10.6 15.1,16.4 8.9,16.4 7,10.6" fill="var(--color-bg)" />
        </svg>
      )}
      {goals > 1 && <span className="t-data">{t('result.goal-count', { count: goals })}</span>}
      {card && <CardMark kind={card.kind} />}
    </span>
  )
}

/** The formations of WM-18 from the tactics view, read once the sheet holds its stop so that Stop's tap does nothing more than
 *  before; under Tactics' three labels, the manager's preferred, the others he knows, then the rest. */
function FormationPicker({ formation, busy, onPick }: { formation: FormationId; busy: boolean; onPick: (f: FormationId) => void }) {
  const formations = useTactics((s) => s.view?.formations) ?? []
  const known = useTactics((s) => s.view?.known) ?? []
  const all = formations.includes(formation) ? formations : [formation, ...formations]
  const option = (f: FormationId) => <option key={f} value={f}>{f}</option>
  const version = useCareer((s) => s.career?.version ?? 0)
  useEffect(() => { if (!useTactics.getState().view) void useTactics.getState().open(version, true) }, [version])
  return (
    <label className="flex items-center gap-3 mb-2">
      <span className="t-label text-muted">{t('match.formation')}</span>
      <select className="field flex-1" data-testid="stop-formation" value={formation} disabled={busy} onChange={(e) => onPick(e.target.value as FormationId)}>
        {known.length === 0 ? all.map(option) : formationGroups(all, known).filter(([, fs]) => fs.length > 0).map(([group, fs]) => (
          <optgroup key={group} label={t(GROUP_LABEL[group])} data-group={group}>{fs.map(option)}</optgroup>
        ))}
      </select>
    </label>
  )
}

/** A clone's level on a slot, as the card shows it (WM-19, WM-193). */
const levelAt = (c: StopCloneView, slot: Slot) => c.proficiency.find((p) => p.slot === slot) ?? { slot, level: 1, learned: null }
const onPlace = (c: StopCloneView) => (c.place === 'pitch' || c.place === 'injured') && c.slotIndex !== null
/** The injured clone on the pitch waiting for his answer, whose place the sheet opens selected. */
const waitingOf = (stop: MatchStopView | null) => (stop?.waits ? stop.clones.find((c) => c.place === 'injured' && c.slotIndex !== null) ?? null : null)

/** The formation on Squad's turned pitch with its key; drawn again only when its slots, its selection or its keys change. */
const StopPitch = memo(function StopPitch({ slots, formation, selected, sel, onSlot }: {
  slots: PitchSlot[]; formation: FormationId; selected: number | null; sel: number | null; onSlot: ((i: number) => void) | undefined
}) {
  // a name wider than its place is kept inside the pitch, shifted only as far as it sticks out past either edge
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = box.current
    if (!root) return
    let live = true
    const keep = () => {
      if (!live) return
      const pitch = root.querySelector<HTMLElement>('[data-testid="pitch"]')
      if (!pitch) return
      const pb = pitch.getBoundingClientRect()
      for (const n of root.querySelectorAll<HTMLElement>('[data-testid="slot-name"]')) {
        n.style.translate = ''
        const b = n.getBoundingClientRect()
        const dx = b.left < pb.left ? pb.left - b.left : b.right > pb.right ? pb.right - b.right : 0
        if (dx !== 0) n.style.translate = `${dx}px 0`
      }
    }
    keep()
    if (document.fonts && document.fonts.status !== 'loaded') void document.fonts.ready.then(keep)
    const seen = new ResizeObserver(keep)
    seen.observe(root)
    const pitch = root.querySelector<HTMLElement>('[data-testid="pitch"]')
    if (pitch) seen.observe(pitch)
    return () => { live = false; seen.disconnect() }
  }, [slots])
  return (
    <div ref={box} className="lineup-pitch stop-pitch mb-2" data-testid="stop-pitch" data-selected={sel ?? ''}>
      <Pitch slots={slots} captain={null} formation={formation} onOpen={onSlot} selected={selected} selectedSlot={sel} empties turn label={t('tactics.pitch', { formation })} />
      <ShirtKey />
    </div>
  )
})

type StopTab = 'changes' | 'tactics'
const STOP_TABS: readonly StopTab[] = ['changes', 'tactics']

export function StopSheet({ stop, from, busy, board, onResume }: {
  stop: MatchStopView | null; from: MinuteAt; busy: boolean; board: { home: string; away: string; goals: [number, number]; facts: MatchFacts } | null; onResume: () => void
}) {
  const mode = useNames((s) => s.mode)
  const { substitute, withdraw, takeBack, setTactics, setLineup } = useMatch()
  const openCard = useCard((s) => s.open)
  const [tab, setTab] = useState<StopTab>('changes')
  const tabRefs = { changes: useRef<HTMLButtonElement>(null), tactics: useRef<HTMLButtonElement>(null) }
  const selectTab = (next: StopTab) => { setTab(next); tabRefs[next].current?.focus() }
  const [sel, setSel] = useState<number | null>(waitingOf(stop)?.slotIndex ?? null)
  const [inn, setInn] = useState<number | null>(null)
  // Resume's question, open while an injured clone is on the sheet
  const [asking, setAsking] = useState(false)
  // opened at Stop's tap, the sheet fills when the engine's stop comes: an injury waiting for its answer then stands selected
  const [filled, setFilled] = useState(stop !== null)
  if (stop && !filled) { setFilled(true); setSel(waitingOf(stop)?.slotIndex ?? null) }
  // the sheet's first frame holds its frame, heading and bar; its heading takes the focus and its body fills from the frame after, in the
  // height the sheet already has. The focus waits for that frame, since it lays the page out before the frame would.
  const [painted, setPainted] = useState(false)
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    let timer = 0
    const frame = requestAnimationFrame(() => { timer = window.setTimeout(() => { head.current?.focus({ preventScroll: true }); setPainted(true) }) })
    return () => { cancelAnimationFrame(frame); clearTimeout(timer) }
  }, [])
  const full = stop !== null && painted
  // a row whose name holds a word wider than its column gives the name the row's width, its figures under their heads
  const body = useRef<HTMLDivElement>(null)
  useWholeNames(body, full ? `${mode}|${stop.minute}|${stop.plus}|${stop.clones.length}|${stop.substitutionsLeft}|${tab}` : null)
  const title = t('match.stop-title', { minute: minuteLabel(from.minute, from.plus) })
  const at = useMemo(() => new Map((stop?.clones ?? []).filter(onPlace).map((c) => [c.slotIndex!, c])), [stop])
  const out = sel !== null ? at.get(sel) ?? null : null
  const slot = stop && sel !== null ? stop.slots[sel] : null
  // the bench clone chosen, and the same clone shown on the place he would come into once that place holds a clone to go off
  const chosen = stop && inn !== null ? stop.clones.find((c) => c.cloneId === inn) ?? null : null
  // a clone already in a called change goes off in no other
  const incoming = chosen && out && !stop?.called.some((x) => x.outId === out.cloneId) ? chosen : null
  const slots = useMemo<PitchSlot[]>(() => (stop?.slots ?? []).map((x, i) => {
    const c = i === sel && incoming ? incoming : at.get(i)
    if (!c || !c.name) return { slotIndex: i, slot: x, starter: null, problem: false }
    const p = levelAt(c, x)
    return {
      slotIndex: i, slot: x, problem: false,
      starter: { slotIndex: i, slot: x, cloneId: c.cloneId, name: c.name, shirt: c.shirt, level: p.level, learned: p.learned, condition: c.condition, injuredFor: c.place === 'injured' ? 1 : 0 },
    }
  }), [stop, at, sel, incoming])
  // a place on the pitch: with a bench clone chosen, the place he comes into (one holding a clone to go off); otherwise it selects
  // the place, and a second place swaps the two places' slots when either holds a clone (the keeper's, the injured clone's and an
  // empty one included). One function for the sheet's life, reading the sheet as it stands, so the memoised pitch is not drawn
  // again for a new handler.
  const live = useRef({ stop, sel, at, inn })
  live.current = { stop, sel, at, inn }
  const onSlot = useCallback((i: number) => {
    const { stop: st, sel: on, at: by, inn: bench } = live.current
    if (!st) return
    if (bench !== null) { const c = by.get(i); if (c && !st.called.some((x) => x.outId === c.cloneId)) setSel(on === i ? null : i); return }
    if (on === null || on === i || (!by.get(on) && !by.get(i))) { setSel(on === i ? null : i); return }
    const next = [...st.slots]; [next[on], next[i]] = [next[i], next[on]]
    setSel(null)
    void setLineup(st.formation, next)
  }, [setLineup])
  const clear = () => { setSel(null); setInn(null) }
  const apply = async () => {
    if (out === null || inn === null) return
    if (await substitute(out.cloneId, inn)) clear()
  }
  const preview = incoming !== null && out !== null
  const bar = (
    <div className="stop-bar" data-testid="stop-bar">
      {preview ? (
        <>
          <button type="button" className="btn" data-testid="btn-sub-cancel" disabled={busy} onClick={() => setInn(null)}>{t('app.cancel')}</button>
          <button type="button" className="btn btn-primary ml-auto" data-testid="btn-substitute" disabled={busy} onClick={() => void apply()}>{t('match.confirm')}</button>
        </>
      ) : (
        <button
          type="button" className="btn btn-primary ml-auto" data-testid="btn-stop-resume" disabled={!full || busy}
          onClick={() => { if (stop?.clones.some((c) => c.place === 'injured')) setAsking(true); else onResume() }}
        >{t('match.resume')}</button>
      )}
    </div>
  )
  const heading = t(`match.stop-head.${stop?.cause ?? 'user'}` as Key)
  // at half-time the heading says the changes apply from 46', so the sheet names no cause
  const cause = stop?.cause === 'half-time' ? null : t(`match.stop.${stop?.cause ?? 'user'}` as Key)
  const facts = board?.facts ?? NO_FACTS
  const score = board && (<>
    <p
      className="stop-score" data-testid="stop-score" data-home={board.goals[0]} data-away={board.goals[1]}
      aria-label={t('match.stop-score', { home: board.home, away: board.away, goals: `${board.goals[0]}–${board.goals[1]}` })}
    >
      <span data-testid="stop-club-home"><WholeWords text={board.home} /></span>
      <span className="stop-goals t-data" data-testid="stop-goals">{board.goals[0]}–{board.goals[1]}</span>
      <span data-testid="stop-club-away"><WholeWords text={board.away} /></span>
    </p>
    {facts.goals.length + facts.cards.length > 0 && (
      <div className="stop-facts t-note" data-testid="stop-facts"><SideFacts facts={facts} side="home" /><SideFacts facts={facts} side="away" /></div>
    )}
  </>)
  const fromLine = (
    <p className="m-0 mb-2 t-note text-muted" data-testid="stop-from">
      <span>{title}</span>
      {full && stop && <>{' · '}<span data-testid="subs-left" data-count={stop.substitutionsLeft}>{t('match.subs-left', { count: stop.substitutionsLeft })}</span></>}
    </p>
  )
  if (!full) {
    return (
      <div className="sheet-backdrop" onKeyDown={(e) => { if (e.key === 'Escape' && inn !== null) { e.stopPropagation(); setInn(null) } }}>
        <div
          role="dialog" aria-modal="true" aria-labelledby="stop-title" aria-busy="true" className="sheet stop-sheet" data-testid="stop-sheet"
          data-cause={stop?.cause} data-minute={stop?.minute} data-plus={stop?.plus} data-waits={stop?.waits} data-from-minute={from.minute} data-from-plus={from.plus} data-tab={tab}
        >
          <div className="stop-body">
            <h2 id="stop-title" ref={head} tabIndex={-1} className="t-heading m-0 mb-1">{heading}</h2>
            {score}
            {fromLine}
            {cause && <p className="m-0 mb-2 text-muted">{cause}</p>}
          </div>
          {bar}
        </div>
      </div>
    )
  }
  const name = (c: StopCloneView) => (c.name ? cloneNameText(c.name, mode) : '')
  const cloneOf = (id: number) => stop.clones.find((c) => c.cloneId === id) ?? null
  const hurt = stop.clones.filter((c) => c.place === 'injured')
  const injured = hurt[0] ?? null
  const hurtNames = hurt.map(name).join(', ')
  // the sheet's sentences name each clone with a key to his card; its rows keep their own tap and card key
  const hurtPeople = hurt.map((c) => ({ cloneId: c.cloneId, name: c.name }))
  const goalId = stop.inGoal
  const inGoal = goalId === null ? null : cloneOf(goalId)
  // Play on short: each injured clone on the sheet leaves his side a clone short, then the match resumes
  const playShort = async () => {
    for (const c of hurt) if (!(await substitute(c.cloneId, null))) return
    setAsking(false)
    onResume()
  }
  // a preview for another clone that takes the last substitution while an injured clone waits
  const lastSub = stop.waits && injured !== null && stop.substitutionsLeft === 1 && out !== null && out.place !== 'injured'
  const groups: [StopCloneView['place'], StopCloneView[]][] = (['injured', 'pitch', 'bench', 'off'] as const).map((p) => [p, stop.clones.filter((c) => c.place === p)])
  const canSub = stop.substitutionsLeft > 0
  // the changes called at the user's own stops and not yet made; neither of their clones can be in another change
  const inCall = new Set(stop.called.flatMap((c) => [c.inId, c.outId]))
  // the step left: a place for the bench clone chosen, a substitute or a place for the clone selected, a clone for the empty place
  const hint = chosen ? (out ? 'sub-place' : 'sub') : sel === null ? 'pick' : out ? 'picked' : 'empty'
  const hintLine = chosen
    ? lineWithKeys((slot, name) => t(`match.hint-${hint}` as Key, { slot, name }), [{ cloneId: chosen.cloneId, name: chosen.name }], [<PositionCode id={slot ?? ''} />])
    : <ReadAs
        shown={t(`match.hint-${hint}` as Key, { slot: positionCode(slot ?? ''), name: '' })}
        said={t(`match.hint-${hint}` as Key, { slot: positionName(slot ?? ''), name: '' })}
      />
  // a bench row chooses the clone coming on (an empty place selected gives way, since nobody goes off there); a pitch row is a tap
  // on his place on the sheet's pitch: it selects the place, keeping the bench clone chosen (either order), or, with no bench clone
  // chosen and another place selected, swaps the two places' slots
  const pick = (c: StopCloneView) => {
    if (c.place === 'bench') { setInn(inn === c.cloneId ? null : c.cloneId); if (sel !== null && !out) setSel(null) }
    else if (onPlace(c) && !busy) onSlot(c.slotIndex as number)
  }
  const pickFormation = (f: FormationId) => { if (f !== stop.formation) { clear(); void setLineup(f) } }
  const slide = (key: keyof Tactics, level: SliderLevel) => void setTactics({ ...stop.tactics, [key]: level })
  return (
    <div className="sheet-backdrop" onKeyDown={(e) => { if (e.key === 'Escape' && inn !== null) { e.stopPropagation(); setInn(null) } }}>
      <div
        role="dialog" aria-modal="true" aria-labelledby="stop-title" aria-busy="false" className="sheet stop-sheet" data-testid="stop-sheet"
        data-cause={stop.cause} data-minute={stop.minute} data-plus={stop.plus} data-waits={stop.waits} data-from-minute={from.minute} data-from-plus={from.plus} data-tab={tab}
      >
        <div ref={body} className="stop-body">
          <h2 id="stop-title" ref={head} tabIndex={-1} className="t-heading m-0 mb-1">{heading}</h2>
          {score}
          {fromLine}
          {cause && <p className="m-0 mb-2 text-muted">{cause}</p>}
          {injured && (
            <div className="mb-2 panel panel-need flex flex-wrap items-center gap-3" data-testid="stop-injury" data-waits={stop.waits}>
              <p className="m-0 grow basis-48">
                {lineWithKeys((...names) => t(stop.waits ? 'match.injury-waits' : 'match.injury-none', { name: names.join(', ') }), hurtPeople)}
              </p>
              {stop.waits && <button type="button" className="btn shrink-0" data-testid="btn-play-short" disabled={busy} onClick={() => void substitute(injured.cloneId, null)}>{t('match.play-short')}</button>}
            </div>
          )}
          {goalId !== null && (   /* WM-256: an outfield clone went in goal for the keeper who left; a swap or a change undoes it */
            <p className="m-0 mb-2 panel" data-testid="stop-in-goal" data-clone={goalId}>
              {lineWithKeys((name) => t('match.in-goal', { name }), [{ cloneId: goalId, name: inGoal?.name ?? null }])}
            </p>
          )}
          <div role="tablist" aria-label={t('match.stop-tabs')} className="stop-tabs grid grid-cols-2 gap-1">
            {STOP_TABS.map((id) => (
              <button
                key={id} ref={tabRefs[id]} type="button" role="tab" id={`stop-tab-${id}`} aria-controls={`stop-panel-${id}`} aria-selected={id === tab}
                tabIndex={id === tab ? 0 : -1} data-testid={`stop-tab-${id}`} className={'btn btn-back px-1' + (id === tab ? ' btn-primary' : '')}
                onClick={() => setTab(id)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return
                  e.preventDefault()
                  if (e.key === 'Home') selectTab(STOP_TABS[0])
                  else if (e.key === 'End') selectTab(STOP_TABS[STOP_TABS.length - 1])
                  else selectTab(id === 'changes' ? 'tactics' : 'changes')
                }}
              >{t(id === 'changes' ? 'match.tab.changes' : 'match.tab.tactics')}</button>
            ))}
          </div>
          {tab === 'changes' ? (
            <div role="tabpanel" id="stop-panel-changes" aria-labelledby="stop-tab-changes">
              <FormationPicker formation={stop.formation} busy={busy} onPick={pickFormation} />
              <StopPitch slots={slots} formation={stop.formation} selected={incoming?.cloneId ?? out?.cloneId ?? null} sel={sel} onSlot={busy ? undefined : onSlot} />
              <p className="m-0 mb-2 t-note text-muted" data-testid="stop-hint" data-step={hint}>{hintLine}</p>
              {incoming && slot !== null && (
                <p className="m-0 mb-2 panel" data-testid="sub-preview" data-call={stop.cause === 'user'} data-clone={incoming.cloneId} data-slot={slot} data-level={levelAt(incoming, slot).level}>
                  {lineWithKeys((slotMark, ...names) => t(stop.cause === 'user' ? 'match.sub-preview-call' : 'match.sub-preview', {
                    name: names[0] ?? '', out: names[1] ?? '', slot: slotMark, fit: roleLabel(levelAt(incoming, slot).level, levelAt(incoming, slot).learned), condition: incoming.condition,
                  }), [
                    { cloneId: incoming.cloneId, name: incoming.name },
                    ...(out ? [{ cloneId: out.cloneId, name: out.name }] : []),
                  ], [<PositionCode id={slot} />])}
                </p>
              )}
              {incoming && lastSub && (
                <p className="m-0 mb-2 panel panel-need" data-testid="stop-last-sub">
                  {lineWithKeys((...names) => t('match.last-sub', { name: names.join(', ') }), hurtPeople)}
                </p>
              )}
              {/* the changes made and called stand under the pitch: over it they pushed it out of the MatePad's portrait view (UI-425) */}
              {stop.made.length > 0 && (
                <section className="mb-3" data-testid="stop-made">
                  <h3 className="t-label text-muted m-0 mb-1">{t('match.made')}</h3>
                  <ul className="m-0 list-none p-0 flex flex-col gap-2">
                    {stop.made.map((c) => {
                      const id = c.inId ?? c.outId
                      return (
                        <li key={id} className="panel flex items-center gap-3" data-testid={`made-${id}`} data-out={c.outId}>
                          <span className="grow min-w-0">
                            {c.inId === null
                              ? lineWithKeys((out) => t('match.made-short', { out }), [{ cloneId: c.outId, name: cloneOf(c.outId)?.name ?? null }])
                              : lineWithKeys((name, out) => t('match.called-row', { name, out }), [
                                { cloneId: c.inId, name: cloneOf(c.inId)?.name ?? null },
                                { cloneId: c.outId, name: cloneOf(c.outId)?.name ?? null },
                              ])}
                          </span>
                          <button type="button" className="btn shrink-0" data-testid={`btn-take-back-${id}`} disabled={busy} onClick={() => { clear(); void takeBack(id) }}>{t('match.take-back')}</button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}
              {stop.called.length > 0 && (
                <section className="mb-3" data-testid="stop-called">
                  <h3 className="t-label text-muted m-0 mb-1">{t('match.called')}</h3>
                  <ul className="m-0 list-none p-0 flex flex-col gap-2">
                    {stop.called.map((c) => (
                      <li key={c.inId} className="panel flex items-center gap-3" data-testid={`called-${c.inId}`} data-out={c.outId}>
                        <span className="grow min-w-0">
                          {lineWithKeys((name, out) => t('match.called-row', { name, out }), [
                            { cloneId: c.inId, name: cloneOf(c.inId)?.name ?? null },
                            { cloneId: c.outId, name: cloneOf(c.outId)?.name ?? null },
                          ])}
                        </span>
                        <button type="button" className="btn shrink-0" data-testid={`btn-withdraw-${c.inId}`} disabled={busy} onClick={() => void withdraw(c.inId)}>{t('match.withdraw')}</button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <div className="stop-head table-head t-label text-muted" data-testid="stop-head" aria-hidden="true">
                <span>{t('prematch.col.pos')}</span><span>{t('prematch.col.player')}</span><span>{t('match.col.rating')}</span><span>{t('match.col.condition')}</span><span>{t('match.col.form')}</span>
              </div>
              {groups.filter(([, cs]) => cs.length).map(([place, cs]) => (
                <section key={place} className="mb-3">
                  <h3 className="t-label text-muted m-0 mb-1">{t(`match.place.${place}` as Key)}</h3>
                  <ul className="rows m-0 list-none p-0 -mx-4">
                    {cs.map((c) => {
                      const chosen = (place === 'bench' ? inn : out?.cloneId) === c.cloneId
                      const fit = slot !== null && c.place !== 'off' ? levelAt(c, slot) : null
                      const goals = facts.goals.filter((g) => g.cloneId === c.cloneId).length
                      const card = facts.cards.filter((x) => x.cloneId === c.cloneId).at(-1)
                      const label = cloneRowLabel({
                        names: [name(c)], position: positionName(c.slot), fit: fit ? roleLabel(fit.level, fit.learned) : null,
                        rating: c.rating === null ? null : halfPoint(c.rating), condition: c.condition,
                        form: c.lastMean === null ? null : t(`match.form-label-${c.trend ?? 'level'}` as Key, { value: halfPoint(c.lastMean) }),
                        marks: [
                          goals > 0 && t('result.goal-count', { count: goals }),
                          card && (card.kind === 'second-yellow' ? t('result.second-yellow') : t(card.kind === 'red' ? 'report.stat.reds' : 'report.stat.yellows')),
                        ],
                      })
                      return (
                        <li key={c.cloneId} className="stop-li">
                          <button
                            type="button" className="row-btn stop-row" data-testid={`stop-clone-${c.cloneId}`} data-place={c.place} aria-pressed={chosen} data-fit=""
                            disabled={c.place === 'off' || (c.place === 'bench' && !canSub) || inCall.has(c.cloneId)} aria-label={label} onClick={() => pick(c)}
                          >
                            <span className="t-label text-muted stop-slot"><PositionCode id={c.slot} /></span>
                            <span className="stop-name" data-name="">
                              <WholeWords text={name(c)} />
                              <RowMarks facts={facts} cloneId={c.cloneId} />
                              {fit && (
                                <span className="block t-note text-muted" data-testid={place === 'bench' ? 'bench-fit' : undefined} data-level={fit.level}>
                                  <span className="inline-flex items-center gap-1 whitespace-nowrap" data-testid="row-fit" data-level={shownLevel(fit.level, fit.learned)}>
                                    <RoleShirt level={fit.level} learned={fit.learned} size={16} placed />
                                    {roleLabel(fit.level, fit.learned)}
                                  </span>
                                </span>
                              )}
                            </span>
                            {c.rating === null ? <span className="t-data text-muted" data-testid="rating" data-value="">{t('match.rating-none')}</span> : <RatingBadge value={c.rating} />}
                            <ConditionBar value={c.condition} />
                            <Form c={c} />
                          </button>
                          {/* his card over the sheet, which stays as it is under it */}
                          <button type="button" className="pick-card" data-testid={`stop-card-${c.cloneId}`} aria-label={t('squad.open', { name: name(c) })} onClick={() => openCard(c.cloneId)}>
                            <CardGlyph />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <div role="tabpanel" id="stop-panel-tactics" aria-labelledby="stop-tab-tactics">
              <section className="flex flex-col gap-3 mb-3" data-testid="stop-sliders">
                <h3 className="t-label text-muted m-0">{t('match.sliders')}</h3>
                {SLIDERS.map((k) => <SliderControl key={k} id={k} value={stop.tactics[k] as SliderLevel} onChange={(l) => slide(k, l)} />)}
              </section>
            </div>
          )}
        </div>
        {bar}
      </div>
      {asking && injured && (
        <ConfirmDialog
          id="short" title={t('match.short-title')} busy={busy} error={null} onCancel={() => setAsking(false)} onConfirm={() => void playShort()}
          text={t(stop.waits ? 'match.short-text' : 'match.short-text-none', { name: hurtNames })} confirm={t('match.short-confirm')}
        />
      )}
    </div>
  )
}
