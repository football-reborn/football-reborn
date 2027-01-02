// the short line an answer to a negotiation decision leaves where its card was, read from the command's events. A transfer-news
// item for the answered clone says what the move did; else the negotiation's update says the fee was agreed or the deal agreed;
// else a walk-away says the offer was declined (a bid for the user's clone, fee stage) or the talks ended, and Decline all says the
// offers were declined. No line for anything else.
import { formatDayMonth, summerDayDate, t, winterDayDate } from '../i18n/t.ts'
import type { CloneNameView, EventView, NegotiationView } from '../worker/protocol.ts'

export type DecisionAnswer = 'walk-away' | 'accept' | 'decline-all'

type TransferEvent = Extract<EventView, { type: 'transfer-news' }>
type UpdateEvent = Extract<EventView, { type: 'negotiation-updated' }>

const DEAL_KINDS = new Set<TransferEvent['item']['kind']>(['purchase', 'free-agent', 'pre-agreement', 'pre-contract', 'renewal'])

/**
 * The line for `answer` to negotiation `n` of the user's club `userClubId`, from the events of its command; `nameText` names a
 * clone, `clubText` a club by id and `moneyText` an amount in k without the credits glyph (formatMoney). Null when the answer
 * leaves no line.
 */
export function decisionDone(
  events: readonly EventView[],
  answer: DecisionAnswer,
  n: NegotiationView | null,
  userClubId: number | null,
  nameText: (name: CloneNameView | null) => string,
  clubText: (id: number | null) => string,
  moneyText: (k: number) => string,
): string | null {
  if (!n) return null
  const money = (k: number) => `₵${moneyText(k)}`
  const who = (name: CloneNameView | null) => nameText(name ?? n.name)
  const move = events.find((e): e is TransferEvent =>
    e.type === 'transfer-news' && e.item.cloneId === n.cloneId && DEAL_KINDS.has(e.item.kind))
  if (move) {
    const item = move.item, name = who(item.name)
    if (item.kind === 'renewal') return t('decisions.done.renewed', { name })
    if (item.kind === 'pre-agreement' || item.kind === 'pre-contract') {
      if (item.joins && userClubId !== null && item.toClubId === userClubId) {
        const date = formatDayMonth(item.joins.window === 'winter' ? winterDayDate(item.joins.season, 1) : summerDayDate(item.joins.season, 1))
        return t('decisions.done.joins', { name, date })
      }
      return t('decisions.done.agreed', { name })
    }
    if (userClubId !== null && item.fromClubId === userClubId) return t('decisions.done.sold', { name, club: clubText(item.toClubId), fee: money(item.feeK) })
    if (item.kind === 'free-agent' && item.toClubId === userClubId) return t('decisions.done.signed-free', { name })
    if (item.kind === 'purchase' && item.toClubId === userClubId) return t('decisions.done.signed', { name, fee: money(item.feeK) })
  }
  const update = events.find((e): e is UpdateEvent =>
    e.type === 'negotiation-updated' && e.negotiationId === n.negotiationId && (e.status === 'agreed-fee' || e.status === 'agreed-loan' || e.status === 'completed' || e.status === 'waiting'))
  if (update) {
    if (update.status === 'agreed-fee') {
      // the fee the user accepted: the other side's last move (the buyer's bid when he sells, the seller's counter when he buys)
      const fee = n.side === 'seller' ? n.fee?.offerK : n.fee?.counterK
      return t('decisions.done.fee-agreed', { name: who(null), fee: money(fee ?? 0) })
    }
    if (update.status === 'agreed-loan') return t('decisions.done.loan-agreed', { name: who(null), club: clubText(n.buyerId) })
    return t('decisions.done.agreed', { name: who(null) })
  }
  if (answer === 'decline-all') return t('decisions.done.declined-all', { name: who(null) })
  if (answer === 'walk-away') {
    const club = n.side === 'seller' ? clubText(n.buyerId) : n.kind === 'purchase' || n.kind === 'loan' ? clubText(n.sellerId) : ''
    // a renewal, a free agent's signing and a pre-contract are talks with the clone alone
    if (!club) return t('decisions.done.ended-own', { name: who(null) })
    return t(n.side === 'seller' && n.stage === 'fee' ? 'decisions.done.declined' : 'decisions.done.ended', { club, name: who(null) })
  }
  return null
}
