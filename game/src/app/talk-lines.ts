// The lines of a talk's card on Market › Negotiations: who the talks are with, the stage and its last moves, and an ended talk's
// reason. Each line is read from the user's side. On a sale (`side === 'seller'`) the buying club bids and the user asks, so the
// fee line names the club as the bidder, and a countered fee says who offered and who asked; an ended sale's reason names the
// buying club where it speaks of the buyer's budget or squad, and says the clone leaves where a purchase says he joins. A loan's
// lines name the club it is with, its two sides' shares of the wage and its own end (`loan-completed`, `loan-refused`). A renewal
// refused for his place has its own wording, never the purchase's.
import { seasonK, wageText } from '../components/wage.ts'
import { en, type Key } from '../i18n/en.ts'
import { formatCredits, formatCreditsPair, t } from '../i18n/t.ts'
import type { NegotiationView } from '../worker/protocol.ts'
import { waitsParams } from './offer.ts'

type ClubName = (id: number | null) => string

/** the state a Market row's status line names, for the user's purchase or loan of the clone. */
export type RowState = 'waiting' | 'counter' | 'terms' | 'agreed' | 'refused' | 'ended'
/** a Market row's one status line: its state, its text and the fee or wage in k the caller draws in it, if any. */
export interface RowStatus { state: RowState; text: string; moneyK: number | null }

/**
 * a Market row's one status line for the user's purchase or loan of the clone, read from the user's side: what the talks hold now,
 * or why they ended. `money` writes a fee or a wage in k in the text, so a caller can put its own node there.
 */
export function rowStatus(n: NegotiationView, clubName: ClubName, money: (k: number) => string = formatCredits): RowStatus {
  if (n.status !== 'open') {
    const end = endLine(n, clubName)
    // a clone's refusal names his reason when the talks kept one; a renewal refused for his place has its own wording
    const renewal = n.kind === 'renewal' && n.end === 'refused' ? refusalWhy(n, clubName) : null
    const why = n.end === 'refused' && n.refusal ? `news.answer.refused.${n.refusal}` : ''
    const reason = renewal ?? (why in en ? t(why as Key) : t(end.key, { club: end.club, ...(end.feeK !== null ? { fee: money(end.feeK) } : {}) }))
    const refused = n.end === 'rejected' || n.end === 'refused' || n.end === 'terms' || n.end === 'not-for-sale'
    return { state: refused ? 'refused' : 'ended', text: n.end === 'rejected' ? t('market.status.refused-offer') : t(refused ? 'market.status.refused' : 'market.status.ended', { reason }), moneyK: end.feeK }
  }
  if (n.kind === 'loan' && n.loan) {
    if (n.loan.agreed !== null && !n.waits) {
      return { state: 'agreed', text: t('negotiations.loan-agreed', { share: n.loan.agreed }), moneyK: null }
    }
    if (n.turn === n.side && n.loan.counter !== null) {
      return { state: 'counter', text: t('market.status.counter-loan', { share: n.loan.counter }), moneyK: null }
    }
    return { state: 'waiting', text: t('market.status.waiting-loan'), moneyK: null }
  }
  if (n.waits) {
    if (n.waits.money) {
      return { state: 'agreed', text: n.side === 'seller'
        ? t('market.status.waits-money-theirs', { club: clubName(n.buyerId) })
        : t('market.status.waits-money'), moneyK: null }
    }
    if (n.waits.place) {
      return { state: 'agreed', text: n.side === 'seller'
        ? t('market.status.waits-place-theirs', { club: clubName(n.buyerId) })
        : t('market.status.waits-place'), moneyK: null }
    }
    return { state: 'agreed', text: t('market.status.waits', { club: clubName(n.sellerId) }), moneyK: null }
  }
  if (n.stage === 'fee' && n.fee) {
    if (n.turn === n.side && n.fee.counterK !== null) {
      return { state: 'counter', text: t('market.status.counter', { fee: money(n.fee.counterK) }), moneyK: n.fee.counterK }
    }
    return { state: 'waiting', text: t('market.status.waiting', { fee: money(n.fee.offerK) }), moneyK: n.fee.offerK }
  }
  if (n.stage === 'terms') {
    const agreed = n.fee?.agreedK != null
    if (n.turn === 'clone' || !n.terms) {
      return { state: 'terms', text: t(agreed ? 'market.status.terms-waiting-agreed' : 'market.status.terms-waiting'), moneyK: null }
    }
    const askK = seasonK(n.terms.askWageK)
    return { state: 'terms', text: t(agreed ? 'market.status.terms-ask-agreed' : 'market.status.terms-ask', { ask: money(askK) }), moneyK: askK }
  }
  return { state: 'waiting', text: t('market.status.waiting', { fee: money(n.fee?.offerK ?? 0) }), moneyK: n.fee?.offerK ?? null }
}

/** Who the talks are with: a purchase from a club, a free agent's signing, a pre-contract, a renewal, or a sale to a club. */
export function talkLine(n: NegotiationView, name: string, clubName: ClubName): string {
  if (n.kind === 'loan') {
    return n.side === 'seller'
      ? t('negotiations.loan-out', { name, club: clubName(n.buyerId) })
      : t('negotiations.loan-in', { name, club: clubName(n.sellerId) })
  }
  if (n.side === 'seller') return t('negotiations.sale', { name, club: clubName(n.buyerId) })
  if (n.kind === 'purchase') return t('negotiations.purchase', { name, club: clubName(n.sellerId) })
  if (n.kind === 'pre-contract') return t('negotiations.pre-contract', { name })   // WM-253
  return t(n.kind === 'renewal' ? 'negotiations.renewal' : 'negotiations.free-agent', { name })
}

/**
 * WM-97: on an open sale whose fee is agreed and whose clone is now in personal terms with no waiting, the club he is talking to;
 * null on any other talk.
 */
export function talkingLine(n: NegotiationView, clubName: ClubName): string | null {
  if (n.side !== 'seller' || n.kind !== 'purchase' || n.status !== 'open' || n.stage !== 'terms' || n.waits !== null) return null
  return t('negotiations.talking', { club: clubName(n.buyerId) })
}

/**
 * The stage and its last moves: the fee offered and countered, or the wage offered and asked; a deal agreed that waits for its
 * seller's replacement. On a sale the fee is the club's bid and the counter the user's ask.
 */
export function stageLine(n: NegotiationView, clubName: ClubName): string {
  if (n.kind === 'loan' && n.loan) {
    const { offer, counter, agreed } = n.loan
    if (agreed !== null && !n.waits) return `${t('negotiations.loan-agreed', { share: agreed })}. ${t('negotiations.loan-he-answers')}`
    if (n.side === 'seller') {
      return counter !== null
        ? t('negotiations.loan-bid-countered', { offer, counter })
        : t('negotiations.loan-bid', { club: clubName(n.buyerId), offer })
    }
    return counter !== null
      ? t('negotiations.loan-countered', { offer, counter })
      : t('negotiations.loan-offered', { offer })
  }
  if (n.waits) {
    if (n.waits.money) return n.side === 'seller' ? t('market.status.waits-money-theirs', { club: clubName(n.buyerId) }) : t('market.status.waits-money')
    if (n.waits.place) {
      return n.side === 'seller'
        ? t('negotiations.waits-place-theirs', { club: clubName(n.buyerId), until: waitsParams(n.waits).until })
        : t('negotiations.waits-place', waitsParams(n.waits))
    }
    return n.side === 'seller' ? t('negotiations.waits-yours', waitsParams(n.waits)) : t('negotiations.waits', { club: clubName(n.sellerId), ...waitsParams(n.waits) })
  }
  if (n.stage === 'fee' && n.fee) {
    const offer = formatCredits(n.fee.offerK)
    if (n.side === 'seller') {
      return n.fee.counterK !== null
        ? t('negotiations.fee-bid-countered', { offer, counter: formatCredits(n.fee.counterK) })
        : t('negotiations.fee-bid', { club: clubName(n.buyerId), offer })
    }
    return n.fee.counterK !== null
      ? t('negotiations.fee-countered', { offer, counter: formatCredits(n.fee.counterK) })
      : t('negotiations.fee-offered', { offer })
  }
  if (n.terms) {
    if (n.terms.offerWageK !== null) {
      const [offer, ask] = formatCreditsPair(seasonK(n.terms.offerWageK), seasonK(n.terms.askWageK)).map((x) => `${x} ${t('money.a-season')}`)
      return t('negotiations.terms-offered', { offer: offer!, ask: ask! })
    }
    return t('negotiations.terms-open', { ask: wageText(n.terms.askWageK) })
  }
  return ''
}

/** the ends whose reason a sale words from the seller's side, the buying club named or the clone leaving. */
const SALE_ENDS = new Set<string>(['rejected', 'walked-away', 'budget-negative', 'insufficient-budget', 'squad-full', 'seller-minimum', 'outbid', 'lent', 'sold', 'signed-elsewhere'])

/**
 * An ended talk's reason: its key, the club it names and, for a fee a budget fell short of, that fee in k, which the caller draws
 * in its place. A deal whose seller's replacement did not join in time names the seller.
 */
export function endLine(n: NegotiationView, clubName: ClubName): { key: Key; club: string; feeK: number | null } {
  const sale = n.side === 'seller'
  const club = clubName(sale ? n.buyerId : n.sellerId)
  if (n.status === 'completed') {
    const done = n.kind === 'loan' ? 'loan-completed' : n.joins ? (n.nextSeason ? 'pre-agreed.next' : `pre-agreed.${n.joins.window}`) : 'completed'
    return { key: `negotiations.end${sale ? '-sale' : ''}.${done}` as Key, club, feeK: null }
  }
  const end = n.end ?? 'deadline'
  if (n.kind === 'loan' && end === 'refused') return { key: 'negotiations.end.loan-refused', club, feeK: null }
  if (end === 'no-replacement') return { key: sale ? 'negotiations.end.no-replacement-yours' : 'negotiations.end.no-replacement', club, feeK: null }
  // a bid rejected after the user's counter was ended by the buyer on the deadline day or withdrawn by the user (WM-99, WM-110)
  if (sale && end === 'rejected' && n.kind === 'purchase' && n.turn === 'buyer') return { key: 'negotiations.end-sale.no-agreement', club, feeK: null }
  const prefix = sale && SALE_ENDS.has(end) ? 'negotiations.end-sale' : 'negotiations.end'
  if (end === 'insufficient-budget' && n.fee) {
    return { key: `${prefix}.insufficient-budget-fee` as Key, club, feeK: n.fee.agreedK ?? n.fee.counterK ?? n.fee.offerK }
  }
  return { key: `${prefix}.${end}` as Key, club, feeK: null }
}

/**
 * the clone's reason on an ended talk that he refused, in the Ended list's words: `he will not join you: …` (a loan: `he refused
 * the loan: …`) on the buyer's side, or `he would not join {club}: …` on a sale's; a renewal refused for his place says so. Null
 * when the talk has no refusal or the world kept no reason.
 */
export function refusalWhy(n: NegotiationView, clubName: ClubName): string | null {
  if (n.end !== 'refused' || !n.refusal) return null
  if (n.kind === 'renewal' && n.refusal === 'place') return t('negotiations.end.renewal-refused-place')
  if (n.side === 'seller') {
    const why = `news.fell-through.refused.${n.refusal}`
    if (!(why in en)) return null
    return t('negotiations.end-sale.refused-why', { club: clubName(n.buyerId), reason: t(why as Key) })
  }
  const why = `news.answer.refused.${n.refusal}`
  if (!(why in en)) return null
  return t(n.kind === 'loan' ? 'negotiations.end.loan-refused-why' : 'negotiations.end.refused-why', { reason: t(why as Key) })
}
