// RoleShirt (P8, WM-19, WM-20, WM-193): how good a clone is in a role now, as a flat shirt with no number, named by the band of his
// 0–255 value: 1 Awkward, 2 Competent, 3 Accomplished, 4 Natural. Level 2 is a yellow shirt, 3 a yellow-green one and 4 a full
// green one. Level 1 is not drawn where the shirt lists the roles a clone plays (the card); where he stands in a slot (`placed`:
// the pitch, a slot's sheet) it is a red shirt, the one colour of a role he cannot play. The colour is the level the clone has now,
// his WM-19 level or the higher whole level he has learned there by playing it; nothing marks which of the two it is. Every screen
// that shows how good a clone is in a role uses it.
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'

/** The shirt in a 24 × 24 box: the body, the sleeves and the cut of the collar, one polygon. */
export const SHIRT = '7,2.5 10,1.5 12,3.5 14,1.5 17,2.5 23,7.5 19.5,11.5 17.5,10 17.5,22.5 6.5,22.5 6.5,10 4.5,11.5 1,7.5'

/** The level the shirt shows: the learned whole level when the clone has reached one above his own. */
export const shownLevel = (level: number, learned: number | null): number => Math.max(level, learned ?? 0)

/** the band's word, Awkward, Competent, Accomplished or Natural (WM-20). */
export const roleLabel = (level: number, learned: number | null): string => t(`lineup.fit.${Math.min(4, Math.max(1, shownLevel(level, learned)))}` as Key)

/** The shirt as an SVG polygon at (x, y), `size` units wide, for a drawing that holds several (the card's pitch). */
export function ShirtMark({ level, learned = null, x, y, size, placed = false }: {
  level: number; learned?: number | null; x: number; y: number; size: number
  /** The clone stands in this slot: level 1 is drawn, in red. */
  placed?: boolean
}) {
  const shown = Math.max(1, shownLevel(level, learned))
  if (shown < 2 && !placed) return null
  return <polygon className={`role-shirt-${shown}`} points={SHIRT} transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`} />
}

export function RoleShirt({ level, learned = null, size = 18, placed = false }: {
  level: number; learned?: number | null
  /** The shirt's side in px; `fill` sizes it from CSS (the pitch's slots). */
  size?: number | 'fill'; placed?: boolean
}) {
  const px = size === 'fill' ? undefined : size
  return (
    <span className="role-shirt" role="img" aria-label={roleLabel(level, learned)} data-level={level} style={px === undefined ? undefined : { width: px, height: px }}>
      {(placed || shownLevel(level, learned) >= 2) && (
        <svg width={px ?? '100%'} height={px ?? '100%'} viewBox="0 0 24 24" aria-hidden="true">
          <ShirtMark level={level} learned={learned} x={12} y={12} size={24} placed={placed} />
        </svg>
      )}
    </span>
  )
}
