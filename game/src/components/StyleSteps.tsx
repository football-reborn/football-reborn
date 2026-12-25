// StyleSteps: one slider of a coach's style, read only.
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'

export const STYLE_KEYS = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality'] as const

/** one slider of the legend's style, read only: five flat steps with his marked, the end he leans to named (WM-234). Mentality's
 *  ends read Very defensive and Very attacking, so its steps 2 and 4 take a word of their own, Defensive and Attacking. */
export function StyleSteps({ id, level }: { id: (typeof STYLE_KEYS)[number]; level: number }) {
  const name = t(`tactics.slider.${id}` as Key)
  const end = id === 'mentality' && level === 2 ? t('coach.card.mentality-2') : id === 'mentality' && level === 4 ? t('coach.card.mentality-4')
    : level < 3 ? t(`tactics.low.${id}` as Key) : level > 3 ? t(`tactics.high.${id}` as Key) : t('coach.card.style-mid')
  return (
    <span className="style-steps" role="img" aria-label={t('tactics.slider-step', { slider: name, level })} data-testid={`coach-card-style-${id}`} data-value={level}>
      {[1, 2, 3, 4, 5].map((l) => <span key={l} className={l === level ? 'style-step style-step-on' : 'style-step'} />)}
      <span className="t-label text-muted style-end">{end}</span>
    </span>
  )
}
