// a purchase fee above the budget less the fees committed to the user's pending arrivals (WM-99, WM-245) is said with its two
// figures, how far the fee is above it and that budget, each with the credits glyph, in the rejection of a decision on Home. The
// talks' dialog shows the budget a line above and says only that the fee is over it (`fee.over-your-budget`).
import { useEffect } from 'react'
import { overBudget } from '../app/offer.ts'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useFinances } from '../stores/finances.ts'
import type { NegotiationView, ProtocolError } from '../worker/protocol.ts'
import { MARK, withNode } from './DealFacts.tsx'
import { Money } from './Money.tsx'

/** The budget less the committed fees, and the fee held against it. */
export interface BudgetFigures { spendK: number; feeK: number }

/** The line naming how far `feeK` is above `spendK`, or null within it. */
export function BudgetOverText({ spendK, feeK }: BudgetFigures) {
  const over = overBudget(spendK, feeK)
  return over === null ? null : <>{withNode(t('fee.over-budget', { over: MARK, budget: MARK }), <Money k={over} />, <Money k={spendK} />)}</>
}

/** The figures of an `insufficient-budget` rejection of an Accept sent from Home: the deal among `negotiations`, its fee, and the
 *  budget less the committed fees, read from the Finances store once the rejection shows. */
export function useBudgetRejection(error: ProtocolError | null, negotiations: NegotiationView[]): BudgetFigures | null {
  const failed = useCareer((s) => s.failed)
  const version = useCareer((s) => s.career?.version ?? -1)
  const fin = useFinances((s) => s.finances)
  const over = error?.reason === 'insufficient-budget'
  useEffect(() => { if (over && version >= 0) void useFinances.getState().load(version) }, [over, version])
  if (!over || !fin || failed?.type !== 'accept') return null
  const n = negotiations.find((x) => x.negotiationId === failed.negotiationId)
  const feeK = n?.fee ? n.fee.agreedK ?? n.fee.counterK ?? n.fee.offerK : null
  return feeK === null ? null : { spendK: fin.budgetK - fin.committedK, feeK }
}
