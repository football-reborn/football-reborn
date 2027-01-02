// whether the user can make an offer for a clone that is not his, another club's or a free agent, and when not, why, as far as the
// UI holds the facts: WM-99's reasons the card and Market's search know, in WM-99's order. The talks that bar an offer (a deal
// agreed, a renewal, a loan) and a move this season are in the views too, so the row and the card say why; another club's
// purchase or signing talk bars none (WM-92, WM-97). A full squad and the budget are not in these views; the engine's rejection names them on the dialog.
// The deadline day opens talks as any window day does. WM-245: on a matchday an offer for another club's clone is open, and the
// deal agreed moves him on the first day of the next window. WM-92, WM-99, WM-245: a free agent's signing opens there too, and
// agreed on a matchday or cup day joins as the next window opens. WM-98: a failed renewal's card line names why and when it opens
// again, and whether he leaves for nothing at the season's end.
import type { Key } from '../i18n/en.ts'
import { formatDate, hasCopy, matchdayDate, summerDayDate, t, winterDayDate } from '../i18n/t.ts'
import { MATCHDAYS, OPEN_NEGOTIATIONS_MAX, WINTER_AFTER_MATCHDAY, WINDOW_DAYS, WM41, type CloneCardView, type NegotiationView, type PhaseView, type TalksMarkView } from '../worker/protocol.ts'

/**
 * Why no offer can be made: the user has no club, no window is open, an academy clone, the clone's talks or move bar it, or the
 * user's `OPEN_NEGOTIATIONS_MAX` talks are open (WM-92).
 */
export type OfferBlock = 'no-club' | 'window-closed' | 'academy' | NonNullable<TalksMarkView['bar']> | 'negotiation-limit'

export const inWindow = (phase: PhaseView | null | undefined): boolean => phase?.name === 'summer-window' || phase?.name === 'winter-window'
/** a phase of the season's matchdays: a league matchday or the cup day after it. */
export const inSeason = (phase: PhaseView | null | undefined): boolean => phase?.name === 'matchday' || phase?.name === 'cup-day'
/** the lineup and tactics are open in exactly these phases; at the season's end the engine refuses every lineup and tactics command. */
export const lineupOpen = (phase: PhaseView | null | undefined): boolean => inWindow(phase) || inSeason(phase)
/** WM-91: the window's deadline day, on which the other side answers at once. */
export const deadlineDay = (phase: PhaseView | null | undefined): boolean =>
  inWindow(phase) && phase!.day === (phase!.name === 'summer-window' ? WINDOW_DAYS.summer : WINDOW_DAYS.winter)

/** WM-91, WM-99: when the other side answers an offer sent now: at once on the deadline day, when the matchday or cup match is played in the season, else on the next window day. */
export type AnswerMoment = 'now' | 'cup-day' | 'matchday' | 'next-day'
export const answerMoment = (phase: PhaseView | null | undefined): AnswerMoment =>
  phase?.name === 'cup-day' ? 'cup-day' : phase?.name === 'matchday' ? 'matchday' : deadlineDay(phase) ? 'now' : 'next-day'

/** WM-97, WM-253: the talks a terms sheet may show the hearing line for: a pre-contract or a free agent's signing, open or about to open. */
export interface TermsHears {
  phase: PhaseView | null | undefined
  negotiation?: Pick<NegotiationView, 'kind'> | null
  preContract?: boolean
  freeAgent?: boolean
}
/** WM-97, WM-253: whether the clone hears other clubs before he answers: a pre-contract or a free agent's signing, except on the deadline day. */
export function termsHears(o: TermsHears): boolean {
  const pre = o.negotiation ? o.negotiation.kind === 'pre-contract' : o.preContract === true
  const signing = o.negotiation ? o.negotiation.kind === 'free-agent' : o.freeAgent === true
  return (pre || signing) && answerMoment(o.phase) !== 'now'
}
/** WM-97, WM-253: the terms sheet's line for the clone's answer, naming the hearing of other clubs when he waits for them. */
export function termsAnswerKey(o: TermsHears): Key {
  return termsHears(o) ? 'terms.answer-pre-contract' : `terms.answer-${answerMoment(o.phase)}` as Key
}
/** WM-97, WM-253: the terms sheet's line while the clone waits for his answer. */
export function termsWaitingKey(o: TermsHears): Key {
  if (termsHears(o)) return 'terms.answer-pre-contract'
  return o.phase?.name === 'cup-day' ? 'terms.waiting-cup-day' : inSeason(o.phase) ? 'terms.waiting-matchday' : 'terms.waiting'
}

/** The user's open purchase and free-agent talks as the buyer, by clone: WM-92's count, renewals left out. */
export function buyerTalks(items: readonly NegotiationView[] | null | undefined): Map<number, NegotiationView> {
  const out = new Map<number, NegotiationView>()
  for (const n of items ?? []) if (n.status === 'open' && n.side === 'buyer' && n.kind !== 'renewal') out.set(n.cloneId, n)
  return out
}

/** WM-245: whether an offer for a clone is open now: in a window, or on a matchday or cup day, when a purchase or a signing waits
 *  for the next window. */
export const purchaseOpen = (phase: PhaseView | null | undefined): boolean => inWindow(phase) || inSeason(phase)

/**
 * The first reason that stops an offer for a clone that is not the user's: `user` his club, no offer open now (a club clone and a
 * free agent alike open in a window and on a matchday or cup day), an academy clone, `talks` whether he already talks about this
 * clone (then Negotiate goes on), `open` his open purchase and free-agent talks, `bar` what his talks or move bar. Null when an
 * offer can be made.
 */
export function offerBlock(o: {
  user: number | null; phase: PhaseView | null | undefined; academy: boolean; talks: boolean; open: number; bar?: TalksMarkView['bar']
}): OfferBlock | null {
  if (o.user === null) return 'no-club'
  if (!purchaseOpen(o.phase)) return 'window-closed'
  if (o.academy) return 'academy'
  if (!o.talks && o.bar) return o.bar
  if (!o.talks && o.open >= OPEN_NEGOTIATIONS_MAX) return 'negotiation-limit'
  return null
}

/** WM-91, outside the windows: the summer window of the season before it opens, the winter one up to matchday 19, else next season's summer. */
export function nextWindow(phase: PhaseView, season: number): { window: 'summer' | 'winter'; season: number } {
  if (phase.name === 'draft') return { window: 'summer', season }
  if (inSeason(phase) && phase.matchday !== null && phase.matchday <= WINTER_AFTER_MATCHDAY) return { window: 'winter', season }
  return { window: 'summer', season: season + 1 }
}

/** WM-245: the window a signing agreed now joins in: on a matchday or cup day the next window; null in a window and outside them. */
export function signingJoins(phase: PhaseView | null | undefined, season: number): { window: 'summer' | 'winter'; season: number } | null {
  return phase && inSeason(phase) ? nextWindow(phase, season) : null
}

/** The reason in one line: outside the windows it names the window that opens next, in season `season`. */
export function offerBlockText(block: OfferBlock, phase: PhaseView, season: number): string {
  switch (block) {
    case 'no-club': return t('card.offer-reason.no-club')
    case 'academy': return t('card.offer-reason.academy')
    case 'negotiation-limit': return t('card.offer-reason.negotiation-limit', { max: OPEN_NEGOTIATIONS_MAX })
    case 'move-agreed': case 'renewing': case 'on-loan': return t(`card.offer-reason.${block}` as Key)
    case 'window-closed': {
      const next = nextWindow(phase, season)
      return next.window === 'winter'
        ? t('card.offer-reason.window-closed.winter', { matchday: WINTER_AFTER_MATCHDAY })
        : t('card.offer-reason.window-closed.summer', { season: next.season })
    }
  }
}

/** the Offer sheet's tabs: with a pre-contract in a window, Buy now, Free in summer and Loan; on a matchday or cup day only Free in
 *  summer; without one, Transfer and Loan. A barred pre-contract keeps the Free in summer tab, which holds its refusal. */
export type OfferTab = 'transfer' | 'free' | 'loan'
export function offerTabs(o: { preContract: boolean; preContractBlock?: CloneCardView['preContractBlock']; phase: PhaseView | null | undefined }): readonly OfferTab[] {
  if (!o.preContract && !o.preContractBlock) return ['transfer', 'loan']
  return inWindow(o.phase) ? ['transfer', 'free', 'loan'] : ['free']
}

/**
 * why no loan can be asked for another club's clone now, as the engine's code says, in one line: outside the windows the window
 * that opens next, with its first day's date, and any other refusal its own copy, or the general one when the catalogue has none.
 * `lent-this-season` in place of `moved-this-season`.
 */
export function loanRefusalText(code: string, phase: PhaseView, season: number): string {
  switch (code) {
    case 'window-closed': {
      const next = nextWindow(phase, season)
      const date = formatDate(next.window === 'winter' ? winterDayDate(next.season, 1) : summerDayDate(next.season, 1))
      return next.window === 'winter'
        ? t('offer.loan-refusal.window-closed.winter', { date, matchday: WINTER_AFTER_MATCHDAY })
        : t('offer.loan-refusal.window-closed.summer', { date, season: next.season })
    }
    case 'lent-this-season': case 'on-loan': case 'on-loan-here': case 'academy':
      return t(`offer.loan-refusal.${code}` as Key)
    default:
      return hasCopy(`rejection.${code}`) ? t(`rejection.${code}` as Key, { max: OPEN_NEGOTIATIONS_MAX }) : t('rejection.not-loanable')
  }
}

/** WM-99, WM-245: how far a purchase fee is above the budget less the fees committed to the buyer's pending arrivals, the figure the
 *  engine checks; null when the fee is within it. */
export const overBudget = (spendK: number, feeK: number): number | null => (feeK > spendK ? feeK - spendK : null)

/** WM-92, WM-270: the next-season note's key and its `{club}`: a buyer's note names the borrower when the clone is on loan at a
 *  third club, a seller's names the buyer; a loan at the user's club keeps the loan-buy and loan-sell lines. */
export interface NextSeasonNoteInput { club?: string; loaned?: boolean; lentTo?: string }
export function nextSeasonNoteKey(o: NextSeasonNoteInput): { key: Key; club?: string } {
  if (o.club === undefined) {
    if (o.lentTo !== undefined) return { key: 'deal.next-season.buy-lent', club: o.lentTo }
    return { key: o.loaned ? 'deal.next-season.buy-loan' : 'deal.next-season.buy' }
  }
  if (o.lentTo !== undefined) return { key: 'deal.next-season.sell-lent', club: o.club }
  return { key: o.loaned ? 'deal.next-season.sell-loan' : 'deal.next-season.sell', club: o.club }
}

/** WM-253: whether another club's clone in the last season of his contract can sign for next season now: the winter window and
 *  the matchdays after it. */
export const preContractTime = (phase: PhaseView | undefined): boolean =>
  phase?.name === 'winter-window' || (inSeason(phase) && phase?.matchday != null && phase.matchday > WINTER_AFTER_MATCHDAY)

/** WM-41: whether the Market's squad counter leaves no free place: eligible clones, this season's pending arrivals and loans out at the maximum. */
export const marketSquadFull = (c: { squad: number; squadMax: number; pendingArrivals: number; nextSeason?: number; loansOut?: number } | null | undefined): boolean =>
  !!c && c.squad + (c.pendingArrivals - (c.nextSeason ?? 0)) + (c.loansOut ?? 0) >= c.squadMax

/**
 * WM-41, WM-99: a deal waiting for its replacement: the role (singular), its minimum in a squad (WM-41) and the last day, as a
 * date: the window's last day, or the season's last league matchday when the deal waits after matchday 19.
 */
export const waitsParams = (w: NonNullable<NegotiationView['waits']>): { role: string; min: number; until: string } => ({
  role: t(`waits.role.${w.role}` as Key),
  min: WM41.roleMin[w.role],
  until: formatDate(w.window === 'summer' ? summerDayDate(w.season, WINDOW_DAYS.summer)
    : w.window === 'winter' ? winterDayDate(w.season, WINDOW_DAYS.winter) : matchdayDate(w.season, MATCHDAYS)),
})

/**
 * WM-92: the other clubs in talks for a clone, `others` their count and `agreed` whether one has its fee agreed; no club named and
 * no answer given.
 */
export const talksLine = (others: number, agreed: boolean): string =>
  others === 1 ? t(agreed ? 'talks.one-agreed' : 'talks.one') : t(agreed ? 'talks.many-agreed' : 'talks.many', { count: others })

/** WM-98, WM-253: when a barred talk opens again: a window day's date in the current window and season, the next matchday, or after the window. */
function opensText(opens: NonNullable<CloneCardView['renewalBlock']>['opens'], phase: PhaseView | null | undefined, season: number): string {
  return opens.kind === 'day'
    ? t('card.renewal-opens.day', { count: opens.days, date: formatDate(phase?.name === 'winter-window' ? winterDayDate(season, opens.day) : summerDayDate(season, opens.day)) })
    : t(`card.renewal-opens.${opens.kind}` as Key)
}

/**
 * WM-98: why the user's clone's renewal is barred now, when it opens again, and whether he leaves without a new contract: the
 * reason, the opening sentence (a window day's date in the current window and season) and the leaving sentence, separated by spaces.
 */
export function renewalBlockText(block: NonNullable<CloneCardView['renewalBlock']>, phase: PhaseView | null | undefined, season: number): string {
  return [t(`card.renewal-block.${block.reason}` as Key), opensText(block.opens, phase, season), ...(block.leaves ? [t('card.renewal-leaves')] : [])].join(' ')
}

/**
 * WM-253, WM-98: why another club's clone's pre-contract is barred now, in one line: a deal agreed or the user's last pre-contract
 * talks failed, with when it opens again for the latter.
 */
export function preContractRefusalText(block: NonNullable<CloneCardView['preContractBlock']>, phase: PhaseView | null | undefined, season: number): string {
  const reason = t(`offer.free-refusal.${block.reason}` as Key)
  return block.opens === null ? reason : `${reason} ${opensText(block.opens, phase, season)}`
}
