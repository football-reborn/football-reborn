// An ended talk's reason, drawn the same by Market › Negotiations › Ended and Home's ended-talks panel.
import type { ReactNode } from 'react'

import { endLine, refusalWhy } from '../app/talk-lines.ts'
import { t } from '../i18n/t.ts'
import type { NegotiationView } from '../worker/protocol.ts'
import { MARK, withNode } from './DealFacts.tsx'
import { Money } from './Money.tsx'

/** An ended talk's reason (a sale's from the seller's side); the fee a budget fell short of, named; the clone's refusal reason in
 *  the clone's words. */
export function endText(n: NegotiationView, clubName: (id: number | null) => string): ReactNode {
  const why = refusalWhy(n, clubName)
  if (why !== null) return why
  const end = endLine(n, clubName)
  return end.feeK === null ? t(end.key, { club: end.club }) : withNode(t(end.key, { club: end.club, fee: MARK }), <Money k={end.feeK} />)
}
