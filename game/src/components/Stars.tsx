// A star value of 0.5…7.0 shown as its number with one decimal (P7, WM-1); no star is drawn anywhere.
import { formatFixed, formatStars, t } from '../i18n/t.ts'

/** A star value in a list, as its number with no star symbol (lists show numbers, stars only where one value is drawn large). */
export function CatValue({ stars, dim = false, testId }: { stars: number; dim?: boolean; testId?: string }) {
  return (
    <span className={`t-data${dim ? ' text-muted' : ''}`} aria-label={formatStars(stars).label} data-testid={testId} data-stars={stars}>
      {t('stars.value', { stars: formatFixed(stars, 1) })}
    </span>
  )
}
