// NegotiationDialog (WM-92…WM-99): the talks on a transfer. The fee stage shows the deal's facts (DealFacts) once talks are open,
// the last moves, and a fee typed in k or stepped by 5% of the market value; it sends `open-negotiation`, `counter`, `accept` or
// `walk-away`, ordinary commands whose rejection's copy shows on the dialog. As the seller of a clone an AI club bids for, the user
// counters, accepts or declines.
//
// Nothing is said on the seller's price, the seller's situation or the clone's answer (DEC-109), and no offer is turned down on its
// size (WM-93, WM-94). A fee over the budget is said so; the budget is a sentence over the fee. An Accept the engine's command
// check refuses (the facts' `acceptRefused`) is disabled, with the reason under the keys.
//
// WM-99: on the user's turn the walk-away key reads End talks (Decline as the seller); on the other side's turn the sheet shows the
// waiting line, Back and Withdraw offer, with no Counter or Accept. WM-245: on a matchday the dialog says when the clone moves and
// when the other club answers.
//
// Once the fee is agreed the talks are the TermsSheet's; a loan's are the LoanSheet's. Drawn on the body, above the player's card
// when opened from it (`over`). FeeSheet is also the offer sheet's Transfer tab panel, with a refusal line in place of its form.
import { useEffect, useRef, useState } from 'react'

import type { Key } from '../i18n/en.ts'
import { cloneNameText } from '../i18n/names.ts'
import { DealFrame } from './DealFrame.tsx'
import { useClubName } from './club-name.ts'
import { formatCredits, t } from '../i18n/t.ts'
import { answerMoment, inSeason, marketSquadFull, nextWindow, overBudget, talksLine } from '../app/offer.ts'
import { useCareer } from '../stores/career.ts'
import { useFinances } from '../stores/finances.ts'
import { useMarket } from '../stores/market.ts'
import { useNames } from '../stores/names.ts'
import { useSquad } from '../stores/squad.ts'
import { FEE_K, type CloneId, type CloneNameView, type NegotiationView, type TalksMarkView } from '../worker/protocol.ts'
import { AmountField } from './AmountField.tsx'
import { lineWithName } from './CardName.tsx'
import { AcceptRefused, DealFacts, MARK, talksTitle, withNode } from './DealFacts.tsx'
import { errorText } from './ErrorPanel.tsx'
import { LoanSheet } from './LoanSheet.tsx'
import { Money } from './Money.tsx'
import { NextSeasonNote } from './NextSeasonNote.tsx'
import { TermsSheet } from './TermsSheet.tsx'

export interface NegotiationDialogProps {
  cloneId: number
  name: CloneNameView | null
  /** The clone's market value, which the fee starts from; null when the dialog opens on a negotiation without the card. */
  marketValueK: number | null
  /** The open negotiation, when there is one; without it Offer opens a purchase. */
  negotiation: NegotiationView | null
  over?: boolean
  /** opened from a Home decision card, so the sheet holds only the counter. */
  counterOnly?: boolean
  onClose: () => void
}

export interface FeeSheetProps extends NegotiationDialogProps {
  /** drawn as the offer sheet's Transfer tab panel. */
  panel?: boolean
  /** the panel is not the selected tab, so hidden and inert. */
  hidden?: boolean
  /** why no fee offer can be made now, in place of the form. */
  refusal?: { code: string; text: string } | null
}

/** The step of the − and + buttons: 5% of the market value, rounded to 100k from 1M up, else 10k, at least 10k. */
export const feeStep = (valueK: number): number => {
  const raw = valueK / 20
  return Math.max(10, raw >= 1000 ? Math.round(raw / 100) * 100 : Math.round(raw / 10) * 10)
}

export function NegotiationDialog(props: NegotiationDialogProps) {
  const n = props.negotiation
  if (n?.kind === 'loan') {
    return <LoanSheet cloneId={props.cloneId} name={props.name ?? n.name} negotiation={n} over={props.over} counterOnly={props.counterOnly} onClose={props.onClose} />
  }
  if (n && n.stage === 'terms' && n.terms) {
    return (
      <TermsSheet
        cloneId={props.cloneId} name={props.name ?? n.name} demandWageK={n.terms.demandWageK} demandYears={n.terms.demandYears}
        negotiation={n} over={props.over} onClose={props.onClose}
      />
    )
  }
  return <FeeSheet {...props} />
}

export function FeeSheet({ cloneId, name, marketValueK, negotiation, over = false, counterOnly = false, onClose, panel = false, hidden = false, refusal = null }: FeeSheetProps) {
  const mode = useNames((s) => s.mode)
  const clubOf = useClubName()
  const user = useCareer((s) => s.career?.userClubId ?? null)
  const { busy, error, command } = useCareer()
  const counters = useMarket((s) => s.view?.counters ?? null)
  // on a matchday or cup day the deal waits for the next window, and the other side answers when the match is played
  const career = useCareer.getState().career
  const matchday = inSeason(career?.phase)
  const cupDay = career?.phase.name === 'cup-day'
  const joins = career && matchday ? nextWindow(career.phase, career.season) : null
  const fee = negotiation?.fee ?? null
  const seller = negotiation?.side === 'seller'
  const mine = negotiation === null || negotiation.turn === negotiation.side
  // the other side's last move the user answers: the seller's counter, or the buyer's bid when the user sells
  const theirs = seller ? fee?.offerK ?? null : fee?.counterK ?? null
  const value = marketValueK ?? theirs ?? fee?.offerK ?? 0
  const [feeK, setFeeK] = useState(() => (seller ? (fee?.counterK ?? Math.max(value, fee?.offerK ?? 0)) : theirs ?? fee?.offerK ?? value))
  // the fee sent, which a rejection on the budget names
  const [sent, setSent] = useState<number | null>(null)
  // whether the user changed the fee, so the asking price read later does not overwrite his figure
  const touched = useRef(false)
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (!panel) back.current?.focus() }, [panel])
  // the budget and the fees committed, read as the Market reads them; the card opens the dialog without the Market
  const fin = useFinances((s) => s.finances)
  useEffect(() => {
    const v = useCareer.getState().career?.version ?? -1
    if (v >= 0) void useFinances.getState().load(v)
  }, [])
  // the Listed mark, from the clone's card at this version; and the other clubs in talks for him; his asking price
  const [listed, setListed] = useState(false)
  const [askingK, setAskingK] = useState<number | null>(null)
  const [notForSale, setNotForSale] = useState(false)   // WM-95: his club marks him Not for sale
  const [talks, setTalks] = useState<TalksMarkView | null>(null)
  // a deal for a clone who moved this season moves him next summer, whether agreed in a window or before talks open
  const next = negotiation?.nextSeason === true || (negotiation === null && talks?.nextSeason === true)
  // WM-41: an offer that joins next season needs no free place today, so the full-squad line does not show for it
  const joinsNext = next || (joins !== null && career != null && joins.season > career.season)
  const squadFull = negotiation
    ? (negotiation.facts?.squadFull === true && !negotiation.waits && !joinsNext)
    : !joinsNext && marketSquadFull(counters)
  // his club, from his card, which a first offer's heading names as the Loan tab's does; his owner's when he is on loan here
  const [ownerId, setOwnerId] = useState<number | null>(null)
  const [cardLoaned, setCardLoaned] = useState(false)
  const [cardLentTo, setCardLentTo] = useState<number | null>(null)
  useEffect(() => {
    const v = useCareer.getState().career?.version ?? -1
    if (v < 0) return
    let live = true
    void useSquad.getState().refresh(cloneId, v).then((card) => {
      if (live) {
        const borrower = card.loan?.borrowerId ?? null
        setListed(card.row.listed); setNotForSale(card.row.notForSale === true); setAskingK(card.row.askingK); setTalks(card.talks); setOwnerId(card.loan?.ownerId ?? card.row.clubId ?? null)
        setCardLoaned(borrower !== null && borrower === user); setCardLentTo(borrower !== null && borrower !== user ? borrower : null)
        // a new offer for a clone listed with an asking price starts at that price, not at his market value
        if (negotiation === null && !touched.current && card.row.askingK !== null && card.row.askingK > 0) setFeeK(card.row.askingK)
      }
    }, () => {})
    return () => { live = false }
  }, [cloneId])
  const step = feeStep(value)
  const send = async (body: Parameters<typeof command>[0], k: number) => {
    setSent(k)
    if (await command(body)) onClose()
  }
  const spendK = fin ? fin.budgetK - fin.committedK : null
  const rejection = sent !== null && error ? (error.reason === 'insufficient-budget' ? t('fee.over-your-budget') : errorText(error)) : null
  const who = name ? cloneNameText(name, mode) : ''
  const other = clubOf(seller ? negotiation!.buyerId : negotiation?.sellerId ?? ownerId)
  const amount = Number.isFinite(feeK) ? Math.round(feeK) : 0
  const valid = amount >= FEE_K.min && amount <= FEE_K.max
  // a purchase fee above the budget less the committed fees is refused by the engine (WM-99, WM-245): said under the offer
  const above = !seller && spendK !== null && overBudget(spendK, amount) !== null
  const after = spendK === null ? null : spendK + (seller ? amount : -amount)
  const backKey = <button ref={back} type="button" className="btn btn-back" data-testid="btn-fee-back" onClick={onClose}>{t('app.back')}</button>
  const content = (
    <>
      <h2 id="fee-title" className={`t-heading m-0 mb-3${counterOnly ? ' truncate' : ''}`}>
        {counterOnly
          ? t(seller ? 'fee.title-counter-bid' : 'fee.title-counter-ask', { club: other })
          : lineWithName((x) => { const title = talksTitle(negotiation, 'fee', other); return t(title.key, { name: x, club: title.club }) }, cloneId, who)}
      </h2>
      {refusal ? (
        <>
          <p className="m-0 mb-3" data-testid="fee-refusal" data-reason={refusal.code}>{refusal.text}</p>
          <div className="flex flex-wrap justify-end gap-2">{backKey}</div>
        </>
      ) : (
        <>
          {counterOnly && theirs !== null && (
            <p className="m-0 mb-3" data-testid="fee-counter" data-k={theirs}>
              {withNode(t(seller ? 'fee.their-bid-line' : 'fee.their-ask-line', { fee: MARK, name: who }), <Money k={theirs} />)}
            </p>
          )}
          {!counterOnly && <>
            {/* the Listed mark under the name, as on the card; WM-310: his asking price beside it */}
            {listed && (seller || !negotiation?.facts) && (
              <p className="m-0 mb-3">
                <span className="tag t-label" data-testid="fee-listed">{t('card.listed')}</span>
                {askingK !== null && <> <Money k={askingK} testId="fee-asking" /></>}
              </p>
            )}
            {/* the mark is said before the user bids, never the fee it asks for */}
            {notForSale && !seller && !negotiation?.facts && (
              <p className="m-0 mb-3"><span className="tag t-label" data-testid="fee-not-for-sale">{t('squad.not-for-sale')}</span></p>
            )}
            {/* before an offer, how many other clubs are in talks for him and whether one agreed a fee; no club, no answer */}
            {talks !== null && talks.others > 0 && !seller && !negotiation?.facts && (
              <p className="m-0 mb-3" data-testid="fee-talks" data-others={talks.others} data-agreed={talks.agreed}>{talksLine(talks.others, talks.agreed)}</p>
            )}
            {negotiation?.facts && <DealFacts n={negotiation} head />}
            {next
              ? <NextSeasonNote testId="fee-next-season" club={seller ? other : undefined} loaned={negotiation === null ? cardLoaned : negotiation.loaned} lentTo={negotiation?.lentTo != null ? clubOf(negotiation.lentTo) : negotiation === null && cardLentTo !== null ? clubOf(cardLentTo) : undefined} />
              : joins && (
                <p className="m-0 mb-3 font-semibold" data-testid="fee-joins" data-window={joins.window} data-season={joins.season}>
                  {t(`fee.${seller ? 'leaves' : 'joins'}.${joins.window}` as Key)}
                </p>
              )}
            <dl className="contract-facts m-0 mb-3">
              {marketValueK !== null && !negotiation?.facts && <>
                <dt className="t-label text-muted">{t('fee.value')}</dt>
                <dd className="m-0" data-testid="fee-value" data-k={marketValueK}><Money k={marketValueK} /></dd>
              </>}
              {fee && <>
                <dt className="t-label text-muted">{t(seller ? 'fee.their-bid' : 'fee.your-offer', { club: other })}</dt>
                <dd className="m-0" data-testid="fee-offer" data-k={fee.offerK}><Money k={fee.offerK} /></dd>
              </>}
              {fee?.counterK != null && <>
                <dt className="t-label text-muted">{t(seller ? 'fee.your-counter' : 'fee.their-counter', { club: other })}</dt>
                <dd className="m-0" data-testid="fee-counter" data-k={fee.counterK}><Money k={fee.counterK} /></dd>
              </>}
            </dl>
          </>}
          {mine ? <>
            <label className="t-label text-muted" htmlFor="fee-amount">{t('fee.amount')}</label>
            <AmountField
              id="fee-amount" value={Number.isFinite(feeK) ? String(feeK / 1000) : ''} stepK={step} busy={busy}
              onText={(text) => { touched.current = true; setFeeK(text === '' ? 0 : Math.round(Number(text) * 1000)) }}
              onStep={(dir) => { touched.current = true; setFeeK((x) => (dir < 0 ? Math.max(0, x - step) : x + step)) }}
              testIds={{ less: 'btn-fee-less', input: 'input-fee', more: 'btn-fee-more' }}
              labels={{ less: t('fee.less', { step: formatCredits(step) }), more: t('fee.more', { step: formatCredits(step) }) }}
            />
            {/* one grey sentence */}
            {fin && !seller && (
              <p className="m-0 mb-3 text-muted" data-testid="fee-budget" data-k={fin.budgetK}>
                {fin.committedK > 0
                  ? withNode(t('fee.budget-committed', { budget: MARK, committed: MARK }), <Money k={fin.budgetK} />, <Money k={fin.committedK} testId="fee-committed" />)
                  : withNode(t('fee.budget', { budget: MARK }), <Money k={fin.budgetK} />)}
              </p>
            )}
            {!counterOnly && <p className="m-0" data-testid="fee-sends" data-k={amount}>{withNode(t(seller ? 'fee.sends-ask' : 'fee.sends', { fee: MARK }), <Money k={amount} />)}</p>}
            {/* above the budget the line naming it stands alone, in place of a budget after the fee below zero */}
            {after !== null && !above && (
              <p className="m-0" data-testid="fee-budget-after" data-k={after}>
                {withNode(t('fee.budget-after', { budget: MARK }), <Money k={after} />)}
              </p>
            )}
            {above && (
              <p id="fee-over-budget" className="m-0 mb-1 font-semibold text-danger" data-testid="fee-over-budget" data-budget={spendK!} data-over={amount - spendK!}>
                {t('fee.over-your-budget')}
              </p>
            )}
            <p className="m-0 mb-2 text-muted" data-testid="fee-answer">
              {t(`fee.answer-${answerMoment(career?.phase)}`)}
            </p>
          </> : <>
            {fin && !seller && (
              <p className="m-0 mb-3 text-muted" data-testid="fee-budget" data-k={fin.budgetK}>
                {fin.committedK > 0
                  ? withNode(t('fee.budget-committed', { budget: MARK, committed: MARK }), <Money k={fin.budgetK} />, <Money k={fin.committedK} testId="fee-committed" />)
                  : withNode(t('fee.budget', { budget: MARK }), <Money k={fin.budgetK} />)}
              </p>
            )}
            <p className="m-0 mb-2" data-testid="fee-waiting">{t(cupDay ? 'fee.waiting-cup-day' : matchday ? 'fee.waiting-matchday' : 'fee.waiting', { club: other })}</p>
          </>}
          <div role="alert" aria-live="assertive" aria-atomic="true" data-testid="fee-alert">
            {rejection && error && <p className="m-0 mb-2 text-danger" data-testid={`fee-rejection-${error.reason}`}>{rejection}</p>}
          </div>
          {squadFull && (
            <p className="m-0 mb-3 font-semibold" data-testid="deal-squad-full">{t('deal.squad-full')}</p>
          )}
          <div className="sheet-foot">
            <div className="flex flex-wrap justify-end gap-2">
              {backKey}
              {!counterOnly && negotiation && (
                <button type="button" className="btn" data-testid="btn-fee-walk-away" data-kind={mine ? 'end' : 'withdraw'} disabled={busy}
                  onClick={() => void send({ type: 'walk-away', negotiationId: negotiation.negotiationId }, 0)}>{t(!mine ? 'terms.withdraw' : seller ? 'decisions.decline-bid' : 'terms.walk-away')}</button>
              )}
              {!counterOnly && negotiation && mine && theirs !== null && (
                <button type="button" className="btn" data-testid="btn-fee-accept" disabled={busy || !!negotiation.facts?.acceptRefused}
                  aria-describedby={negotiation.facts?.acceptRefused ? 'fee-accept-refused' : undefined}
                  onClick={() => void send({ type: 'accept', negotiationId: negotiation.negotiationId }, theirs)}>{withNode(t('fee.accept', { fee: MARK }), <Money k={theirs} />)}</button>
              )}
              {negotiation
                ? mine && <button type="button" className="btn btn-primary" data-testid="btn-fee-counter" disabled={busy || !valid || above}
                    aria-describedby={above ? 'fee-over-budget' : undefined}
                    onClick={() => void send({ type: 'counter', negotiationId: negotiation.negotiationId, feeK: amount }, amount)}>{t(counterOnly ? 'fee.send-counter' : 'terms.counter')}</button>
                : <button type="button" className="btn btn-primary" data-testid="btn-fee-offer" disabled={busy || !valid || above}
                    aria-describedby={above ? 'fee-over-budget' : undefined}
                    onClick={() => void send({ type: 'open-negotiation', cloneId: cloneId as CloneId, feeK: amount }, amount)}>{t('terms.offer')}</button>}
            </div>
            {!counterOnly && negotiation && mine && theirs !== null && (
              <AcceptRefused n={negotiation} id="fee-accept-refused" testId="fee-accept-refused"
                onAskWait={() => void send({ type: 'accept', negotiationId: negotiation.negotiationId, wait: true }, theirs)} />
            )}
          </div>
        </>
      )}
    </>
  )
  return (
    <DealFrame
      tab="transfer" titleId="fee-title" testId="negotiation-dialog" panel={panel} hidden={hidden} refusal={!!refusal} over={over} onClose={onClose}
      data={{ 'data-clone': cloneId, 'data-negotiation': negotiation?.negotiationId ?? '', 'data-side': negotiation?.side ?? 'buyer', 'data-turn': mine ? 'user' : 'other' }}
    >
      {content}
    </DealFrame>
  )
}
