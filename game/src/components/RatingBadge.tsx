// RatingBadge (WM-68, DEC-87): a clone's match rating, 3.0–9.5 in half-steps, as its number with one decimal; the tone marks a
// rating of 7 or more and one under 6, and the number carries the value either way. Every rating and form shown is on the
// half-point, a mean or a rating in play rounded to the nearest.
import { formatFixed, t } from '../i18n/t.ts'

/** A rating or a mean of ratings on the nearest half-point, with one decimal (6.25 → "6.5", 5.7 → "5.5"). */
export const halfPoint = (value: number): string => formatFixed(Math.round(value * 2) / 2, 1)

export function RatingBadge({ value: raw }: { value: number }) {
  const value = Math.round(raw * 2) / 2
  const text = formatFixed(value, 1)
  const tone = value >= 7 ? ' rating-high' : value < 6 ? ' rating-low' : ''
  return (
    <span className={`rating t-data${tone}`} data-testid="rating" data-value={value.toFixed(1)} aria-label={t('rating.label', { value: text })}>
      {t('rating.value', { value: text })}
    </span>
  )
}
