// ConditionBar (WM-79, DEC-87, UI-017): condition 0–100 as a bar with its number beside it, so it reads without colour.
import { t } from '../i18n/t.ts'

/** Below this the bar turns to the warning tone; the number carries the state either way. */
const LOW = 60

export function ConditionBar({ value }: { value: number }) {
  return (
    <span className={`condition${value < LOW ? ' condition-low' : ''}`} data-testid="condition" data-value={value}>
      <span className="condition-track" aria-hidden="true"><span className="condition-fill block" style={{ width: `${value}%` }} /></span>
      <span className="t-data" aria-label={t('condition.label', { value })}>{t('condition.value', { value })}</span>
    </span>
  )
}
