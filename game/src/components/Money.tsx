// Money (P8, WM-43): an amount in credits, the credits glyph beside the figure. The glyph is drawn once here: a C cut with straight
// edges and one upright bar through it, flat polygons in the text's colour.
import { formatMoney, t } from '../i18n/t.ts'

const C = '4,1 12,1 14.5,3.5 14.5,5.5 11,5.5 11,4.5 5.5,4.5 5.5,11.5 11,11.5 11,10.5 14.5,10.5 14.5,12.5 12,15 4,15 2,13 2,3'
const BAR = '7.3,0 8.9,0 8.9,16 7.3,16'

export function Credits() {
  return (
    <svg className="credits" width="0.8em" height="0.8em" viewBox="0 0 16 16" role="img" aria-label={t('money.credits')}>
      <polygon points={C} />
      <polygon points={BAR} />
    </svg>
  )
}

/** `k` thousands as the glyph and `4.2M` or `850k`; a negative amount (and with `signed` a positive one) leads with its sign, before
 *  the glyph and with no space ("−₵5.0M", "+₵1.2M"). */
export function Money({ k, testId, signed = false }: { k: number; testId?: string; signed?: boolean }) {
  const sign = k < 0 ? '−' : signed ? '+' : ''
  return <span className="money" data-testid={testId} data-k={k}>{sign && <span className="money-sign">{sign}</span>}<Credits />{formatMoney(Math.abs(k))}</span>
}
