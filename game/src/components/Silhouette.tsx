// Silhouette (style guide §5): the card's figure of a clone from the view's `look`, flat polygons whose tones the stylesheet
// colours from the style guide's tokens (`.figure` in styles/tactics.css), the kit from the club's two colours.
import { useMemo } from 'react'

import { FRAME, silhouette } from './silhouette.ts'

/** A club colour name of the pack (style guide §2) as its token; a free agent wears the interface's raised plate. */
const kitColour = (name: string | null): string => (name ? `var(--color-club-${name})` : 'var(--color-raised)')

export function Silhouette({ look, role, shirt = null, shorts = null }: { look: number; role: string; shirt?: string | null; shorts?: string | null }) {
  const drawing = useMemo(() => silhouette(look, role), [look, role])
  const style = { '--kit-shirt': kitColour(shirt), '--kit-shorts': kitColour(shorts ?? shirt) } as React.CSSProperties
  return (
    <svg
      className="figure" viewBox={`0 0 ${FRAME.width} ${FRAME.height}`} style={style} aria-hidden="true"
      data-testid="card-silhouette" data-pose={drawing.pose} data-look={look}
    >
      {drawing.polygons.map((p, i) => <polygon key={i} className={`fig-${p.tone}`} points={p.points} />)}
    </svg>
  )
}
