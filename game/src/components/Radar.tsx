// Radar (P7, P8): the five visible categories on five axes, top first and clockwise, each value in stars 0.5–7 at its distance from
// the centre. Flat polygons only: the rings at 7, 5, 3 and 1 stars as solid pentagons in two tones, the current values in amber.
// Each axis carries its short name and the precise number; no range or projection (DEC-88).
import { memo } from 'react'

import type { Key } from '../i18n/en.ts'
import { formatDecimal, formatFixed, t } from '../i18n/t.ts'
import type { CategoryView } from '../worker/protocol.ts'

const W = 360, H = 260, CX = 180, CY = 132, R = 80
const RINGS = [7, 5, 3, 1]

const point = (k: number, stars: number): [number, number] => {
  const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5
  return [CX + (R * stars / 7) * Math.cos(a), CY + (R * stars / 7) * Math.sin(a)]
}
const shape = (values: number[]) => values.map((v, k) => point(k, v).map((n) => n.toFixed(1)).join(',')).join(' ')

export const Radar = memo(function Radar({ categories, keeper }: { categories: CategoryView[]; keeper: boolean }) {
  const label = categories.map((c) => `${t(`cat.${c.category}` as Key)} ${t('stars.label', { stars: formatDecimal(c.stars) })}`).join(', ')
  return (
    <svg className="radar" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} data-testid="card-radar">
      {RINGS.map((r, i) => <polygon key={r} className={i % 2 ? 'radar-ring-b' : 'radar-ring-a'} points={shape([r, r, r, r, r])} />)}
      <polygon className="radar-value" points={shape(categories.map((c) => c.stars))} />
      {categories.map((c, k) => {
        const [x, y] = point(k, 8.6)
        const dim = !keeper && c.category === 'goalkeeping'
        const anchor = Math.abs(x - CX) < 4 ? 'middle' : x < CX ? 'end' : 'start'
        return (
          <text
            key={c.category} x={x} y={k === 0 ? y - 6 : y} textAnchor={anchor} className={`radar-label${dim ? ' radar-dim' : ''}`}
            data-testid={`card-cat-${c.category}`} data-stars={c.stars}
          >
            <tspan className="radar-cat">{t(`cat.short.${c.category}` as Key)}</tspan>
            <tspan className="radar-num" dx="6">{t('stars.value', { stars: formatFixed(c.stars, 1) })}</tspan>
          </text>
        )
      })}
    </svg>
  )
})
