// Pitch (P8): the formation's eleven slots on a real pitch of 68 × 105, attack at the top. The pitch keeps its shape whatever the
// formation, its lines where a real pitch has them; each slot stands at its line's and lane's place (pitch-geometry.ts), so a
// formation change moves the shirts and never the pitch. Each slot is a shirt: on Squad the RoleShirt of the clone's level in that
// slot, red where he cannot play it (WM-19, WM-193), with his shirt number on it, his name under it, his condition (WM-79), the
// captain's mark and an injury mark; on Tactics and the Coach card a neutral shirt with the slot's position under it and no player
// (`shape`). On Squad each slot is a button that takes part in a swap, and below the tablet's landscape width the pitch lies across
// the screen, the goal on the left (`turn`). The fit is shown by the shirt alone, never by a number. The pitch is solid polygons:
// the grass, its bands and the lines, no gradient and no shadow.
import { memo, type CSSProperties } from 'react'

import { cloneNameText } from '../i18n/names.ts'
import { withShown } from '../i18n/row-label.ts'
import { positionName, t } from '../i18n/t.ts'
import { useNames } from '../stores/names.ts'
import type { Key } from '../i18n/en.ts'
import type { LineupStarterView, LineupView, Slot } from '../worker/protocol.ts'
import { ConditionBar } from './ConditionBar.tsx'
import { PITCH_L, PITCH_W, slotPlaces } from './pitch-geometry.ts'
import { PositionCode } from './PositionCode.tsx'
import { RoleShirt, SHIRT, ShirtMark, roleLabel } from './RoleShirt.tsx'
import { WholeWords } from './WholeWords.tsx'

export interface PitchSlot { slotIndex: number; slot: Slot; starter: LineupStarterView | null; problem: boolean }

/** The pitch's slots of a view: each slot of the formation with its starter and whether a problem names it. */
export function pitchSlots(view: LineupView): PitchSlot[] {
  if (!view.formation) return []
  const bySlot = new Map(view.starters.map((s) => [s.slotIndex, s]))
  const bad = new Set(view.problems.flatMap((p) => ('slotIndex' in p ? [p.slotIndex] : [])))
  return view.slots.map((slot, i) => ({ slotIndex: i, slot, starter: bySlot.get(i) ?? null, problem: bad.has(i) }))
}

/** How well a clone fits a role, in words: the shirt's level. */
export const fitText = roleLabel   // the band's word

/** The key under Squad's pitch: the four shirts in words, the red one a role the clone cannot play. */
export function ShirtKey() {
  return (
    <ul className="shirt-key-line m-0 list-none p-0 t-note text-muted" data-testid="shirt-key">
      {[4, 3, 2, 1].map((level) => (
        <li key={level} className="flex items-center gap-1" data-level={level}>
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><ShirtMark level={level} learned={null} x={12} y={12} size={24} placed /></svg>
          {t(`lineup.fit.${level}` as Key)}
        </li>
      ))}
    </ul>
  )
}

/** A line of the pitch, `w` units wide, round the rectangle (x0, y0)–(x1, y1), as one even-odd path. */
const frame = (x0: number, y0: number, x1: number, y1: number, w: number): string =>
  `M${x0},${y0}H${x1}V${y1}H${x0}Z M${x0 + w},${y0 + w}V${y1 - w}H${x1 - w}V${y0 + w}Z`
/** A ring of `r` round (cx, cy), 24 sides. */
const ring = (cx: number, cy: number, r: number, w: number): string => {
  const pts = (rad: number, dir: 1 | -1) => Array.from({ length: 24 }, (_, i) => {
    const a = (dir * i * Math.PI) / 12
    return `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`
  })
  return `M${pts(r, 1).join('L')}Z M${pts(r - w, -1).join('L')}Z`
}
const spot = (cx: number, cy: number, r: number): string => `M${cx - r},${cy}L${cx},${cy - r}L${cx + r},${cy}L${cx},${cy + r}Z`
const LW = 0.5
const MID = PITCH_W / 2
/** The lines of a real pitch at their true places (metres): the touch and goal lines, the halfway line, the centre circle and
 * spot, both penalty areas (40.32 × 16.5) with their spots and both goal areas (18.32 × 5.5). */
const MARKS = [
  frame(0, 0, PITCH_W, PITCH_L, LW),
  `M0,${PITCH_L / 2 - LW / 2}H${PITCH_W}V${PITCH_L / 2 + LW / 2}H0Z`,
  ring(MID, PITCH_L / 2, 9.15, LW), spot(MID, PITCH_L / 2, 0.7),
  frame(MID - 20.16, 0, MID + 20.16, 16.5, LW), frame(MID - 9.16, 0, MID + 9.16, 5.5, LW), spot(MID, 11, 0.5),
  frame(MID - 20.16, PITCH_L - 16.5, MID + 20.16, PITCH_L, LW), frame(MID - 9.16, PITCH_L - 5.5, MID + 9.16, PITCH_L, LW), spot(MID, PITCH_L - 11, 0.5),
].join(' ')

/** The ground, upright; across the screen the same drawing turned, the own goal on the left. */
function Ground({ across }: { across: boolean }) {
  return (
    <svg
      className={`pitch-ground ${across ? 'pitch-ground-across' : 'pitch-ground-up'}`} viewBox={across ? `0 0 ${PITCH_L} ${PITCH_W}` : `0 0 ${PITCH_W} ${PITCH_L}`}
      preserveAspectRatio="none" aria-hidden="true"
    >
      <g transform={across ? `matrix(0 1 -1 0 ${PITCH_L} 0)` : undefined}>
        <polygon points={`0,0 ${PITCH_W},0 ${PITCH_W},${PITCH_L} 0,${PITCH_L}`} className="pitch-grass" />
        {Array.from({ length: 5 }, (_, i) => <polygon key={i} points={`0,${i * 21} ${PITCH_W},${i * 21} ${PITCH_W},${i * 21 + 10.5} 0,${i * 21 + 10.5}`} className="pitch-band" />)}
        <path d={MARKS} className="pitch-mark" fillRule="evenodd" />
      </g>
    </svg>
  )
}

const SlotButton = memo(function SlotButton({ s, at, captain, selected, onOpen, empties }: {
  s: PitchSlot; at: [number, number]; captain: boolean; selected: boolean; onOpen?: (slotIndex: number) => void; empties: boolean
}) {
  const mode = useNames((m) => m.mode)
  const c = s.starter
  const place = { '--x': at[0], '--y': at[1] } as CSSProperties
  if (!c) {
    const inner = (
      <>
        <span className="pitch-kit" aria-hidden="true">
          <svg viewBox="0 0 24 24" className="pitch-kit-shirt"><polygon points={SHIRT} className="pitch-kit-neutral" /></svg>
        </span>
        <span className="pitch-name t-label"><PositionCode id={s.slot} /></span>
      </>
    )
    if (onOpen && empties) {
      return (
        <button
          type="button" className="pitch-slot pitch-slot-shape" style={place} data-testid={`slot-${s.slotIndex}`} data-slot={s.slot} data-clone=""
          aria-label={t('tactics.slot-empty', { slot: positionName(s.slot) })} aria-pressed={selected} onClick={() => onOpen(s.slotIndex)}
        >{inner}</button>
      )
    }
    return (
      <div role="group" className="pitch-slot pitch-slot-shown pitch-slot-shape" style={place} data-testid={`slot-${s.slotIndex}`} data-slot={s.slot} data-clone="" aria-label={positionName(s.slot)}>
        {inner}
      </div>
    )
  }
  const shownName = cloneNameText(c.name, mode, 'first-code')
  const label = `${withShown(shownName, t('tactics.slot-label', { slot: positionName(s.slot), name: cloneNameText(c.name, mode), shirt: c.shirt ?? '', fit: fitText(c.level, c.learned), condition: c.condition }))}${captain ? `, ${t('tactics.captain-mark')} ${t('tactics.captain-label')}` : ''}`
  const Tag = onOpen ? 'button' : 'div'
  return (
    <Tag
      {...(onOpen ? { type: 'button' as const, onClick: () => onOpen(s.slotIndex), 'aria-pressed': selected } : { role: 'group' })}
      className={`pitch-slot${s.problem ? ' pitch-slot-problem' : ''}${onOpen ? '' : ' pitch-slot-shown'}`} style={place}
      data-testid={`slot-${s.slotIndex}`} data-slot={s.slot} data-clone={c.cloneId} aria-label={label}
    >
      <span className="pitch-kit">
        <RoleShirt level={c.level} learned={c.learned} size="fill" placed />
        <span className="t-data pitch-shirt" aria-hidden="true">{c.shirt ?? ''}</span>
        {captain && <span className="pitch-captain" data-testid="captain-mark" aria-label={t('tactics.captain-label')}>{t('tactics.captain-mark')}</span>}
        {c.injuredFor > 0 && (
          <svg viewBox="0 0 24 24" className="pitch-injury injury" data-testid="slot-injured" aria-hidden="true" fill="currentColor">
            <polygon points="9,2 15,2 15,9 22,9 22,15 15,15 15,22 9,22 9,15 2,15 2,9 9,9" />
          </svg>
        )}
      </span>
      <span className="pitch-name pitch-name-clone" data-testid="slot-name"><span className="pitch-name-ink"><WholeWords text={cloneNameText(c.name, mode, 'first-code')} /></span></span>
      <ConditionBar value={c.condition} />
    </Tag>
  )
})

export function Pitch({ slots, captain, formation, onOpen, label, selected = null, selectedSlot = null, empties = false, turn = false, half = false }: {
  slots: PitchSlot[]; captain: number | null; formation: string; onOpen?: (slotIndex: number) => void; label: string
  /** The clone selected for a swap. */
  selected?: number | null
  /** the empty place selected (the stop sheet's move into it), and whether an empty place takes taps. */
  selectedSlot?: number | null
  empties?: boolean
  /** Below the tablet's landscape width the pitch lies across the screen, the goal on the left. */
  turn?: boolean
  /** the pitch at half its length, its places, lines and slots' boxes pressed with it (Tactics' shape on the phone). */
  half?: boolean
}) {
  const at = slotPlaces(slots.map((s) => s.slot))
  // read from the own goal forward, each line from left to right (UI-3481)
  const order = slots.map((_, i) => i).sort((a, b) => at[b][1] - at[a][1] || at[a][0] - at[b][0])
  return (
    <section className={`pitch${turn ? ' pitch-turn' : ''}${half ? ' pitch-half' : ''}`} aria-label={label} data-testid="pitch" data-formation={formation}>
      {turn && <Ground across />}
      <Ground across={false} />
      {order.map((i) => {
        const s = slots[i]
        return (
          <SlotButton
            key={s.slotIndex} s={s} at={at[i]} captain={captain !== null && s.starter?.cloneId === captain}
            selected={s.starter ? selected !== null && s.starter.cloneId === selected : selectedSlot === s.slotIndex} onOpen={onOpen} empties={empties}
          />
        )
      })}
    </section>
  )
}
