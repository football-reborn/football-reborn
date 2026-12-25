// ChangeMark: a change or an injury on a line of the ratings after the match, with its minute, drawn as the match page's line-ups
// draw them (game/pages/match/ui.js `MARK`): a green arrow up for the clone brought on, a red arrow down for the one
// taken off, a red cross for an injury; flat polygons in the style guide's fixed colours (P8).
import { minuteLabel } from './match/clock.ts'
import type { RatingMark } from './match/report.ts'
import { t } from '../i18n/t.ts'

const SHAPE: Record<RatingMark['kind'], { points: string; fill: string }> = {
  on: { points: '5,0 10,5 6.5,5 6.5,10 3.5,10 3.5,5 0,5', fill: 'var(--color-success)' },
  off: { points: '3.5,0 6.5,0 6.5,5 10,5 5,10 0,5 3.5,5', fill: 'var(--color-danger)' },
  injury: { points: '3.5,0 6.5,0 6.5,3.5 10,3.5 10,6.5 6.5,6.5 6.5,10 3.5,10 3.5,6.5 0,6.5 0,3.5 3.5,3.5', fill: 'var(--color-danger)' },
}

/** the arrow alone of a change row, before the clone brought on or taken off, with its word for a screen reader. */
export function ChangeArrow({ kind }: { kind: 'on' | 'off' }) {
  const shape = SHAPE[kind]
  return (
    <span className="change-arrow" data-testid="change-arrow" data-kind={kind}>
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><polygon points={shape.points} fill={shape.fill} /></svg>
      <span className="sr-only">{t(`result.change-${kind}`)}</span>
    </span>
  )
}

export function ChangeMark({ mark }: { mark: RatingMark }) {
  const shape = SHAPE[mark.kind], minute = minuteLabel(mark.minute, mark.plus)
  return (
    <span
      className="change-mark t-data" data-testid="change-mark" data-kind={mark.kind} data-minute={mark.minute} data-plus={mark.plus}
      title={t(`mark.${mark.kind}`, { minute })}
    >
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><polygon points={shape.points} fill={shape.fill} /></svg>
      <span className="sr-only">{t(`mark.${mark.kind}`, { minute })}</span>
      <span aria-hidden="true">{minute}</span>
    </span>
  )
}
