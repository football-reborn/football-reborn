// ErrorPanel: a protocol or engine error under the control that sent it, as `msg-rejection-<code>` (runtime-design §12.3, §12.7).
import type { Key } from '../i18n/en.ts'
import { hasCopy, t } from '../i18n/t.ts'
import { overBudget } from '../app/offer.ts'
import { OPEN_NEGOTIATIONS_MAX, type ProtocolError } from '../worker/protocol.ts'
import { BudgetOverText, type BudgetFigures } from './BudgetOver.tsx'

/** The copy of an error: its reason under `rejection.*` for a rejection, else under its code. */
export function errorText(e: ProtocolError): string {
  const key = (e.code === 'rejected' ? `rejection.${e.reason}` : `${e.code}.${e.reason}`) as Key
  return hasCopy(key) ? t(key, { max: OPEN_NEGOTIATIONS_MAX }) : t('fault.engine')   // negotiation-limit names WM-92's limit
}

/** `budget`, the figures of a fee above the budget, names them in place of the bare reason. */
export function ErrorPanel({ error, budget = null }: { error: ProtocolError | null; budget?: BudgetFigures | null }) {
  const named = error?.reason === 'insufficient-budget' && budget && overBudget(budget.spendK, budget.feeK) !== null
  // the live region is always here, before an error fills it: a screen reader announces text that replaces its content
  return (
    <div role="status" aria-live="polite" aria-atomic="true" data-testid="error-live">
      {error && (
        <p data-testid={`msg-rejection-${error.reason}`} className="panel panel-need text-danger">
          {named ? <BudgetOverText {...budget!} /> : errorText(error)}
        </p>
      )}
    </div>
  )
}
