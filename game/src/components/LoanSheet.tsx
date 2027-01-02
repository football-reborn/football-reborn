// LoanSheet (WM-271, WM-274, WM-275): the talks on a loan of a clone, from another club or of the user's own. The user asks another
// club's clone on loan (open-negotiation with loanShare) or answers a club's loan offer, choosing the borrower's share of his wage
// from 0% to 100%; the owner asks the club to pay a share, the borrower offers his own. The sheet shows the other side's offer and
// counter, his wage a season, the user's part (a season in summer, until the season's end later) and the answer line, and sends counter, accept, walk-away or
// open-negotiation, so the engine's checks apply unchanged and a rejection's copy shows on the sheet. Drawn on the body like the
// fee sheet; opened from the player's card (`over`) it is drawn above it. Buying with a counter starts on the owner's counter;
// selling at an offer of 100 has no higher share to ask, so the picker gives way to a line saying so. Also drawn as the offer
// sheet's Loan tab panel, with a refusal line in place of its form.
import { useEffect, useRef, useState } from 'react'

import type { Key } from '../i18n/en.ts'
import { cloneNameText } from '../i18n/names.ts'
import { DealFrame } from './DealFrame.tsx'
import { useClubName } from './club-name.ts'
import { t } from '../i18n/t.ts'
import { answerMoment, inSeason, marketSquadFull, waitsParams } from '../app/offer.ts'
import { loanMatchdays, loanMayReturn } from '../app/pacing.ts'
import { useNav } from '../app/screens.ts'
import { useCareer } from '../stores/career.ts'
import { useFinances } from '../stores/finances.ts'
import { useMarket } from '../stores/market.ts'
import { useNames } from '../stores/names.ts'
import { useSquad } from '../stores/squad.ts'
import { LOAN_SHARES, MATCHDAYS, type CloneCardView, type CloneId, type CloneNameView, type NegotiationView } from '../worker/protocol.ts'
import { lineWithName } from './CardName.tsx'
import { AcceptRefused, DealFacts, MARK, withNode } from './DealFacts.tsx'
import { errorText } from './ErrorPanel.tsx'
import { Money } from './Money.tsx'
import { seasonK } from './wage.ts'

export interface LoanSheetProps {
  cloneId: number
  name: CloneNameView | null
  /** The open loan negotiation, when there is one; without it Ask on loan opens one. */
  negotiation: NegotiationView | null
  /** opened from the player's card, so drawn above it. */
  over?: boolean
  /** opened from a Home decision card, so the sheet holds only the counter. */
  counterOnly?: boolean
  onClose: () => void
  /** drawn as the offer sheet's Loan tab panel. */
  panel?: boolean
  /** the panel is not the selected tab, so hidden and inert. */
  hidden?: boolean
  /** why no loan can be asked now, in place of the form. */
  refusal?: { code: string; text: string } | null
}

export function LoanSheet({ cloneId, name, negotiation, over = false, counterOnly = false, onClose, panel = false, hidden = false, refusal = null }: LoanSheetProps) {
  const mode = useNames((s) => s.mode)
  const clubOf = useClubName()
  const season = useCareer((s) => s.career?.season ?? 1)
  const phase = useCareer((s) => s.career?.phase ?? null)
  const { busy, error, command } = useCareer()
  const push = useNav((n) => n.push)
  const counters = useMarket((s) => s.view?.counters ?? null)
  const fin = useFinances((s) => s.finances)
  useEffect(() => {
    const v = useCareer.getState().career?.version ?? -1
    if (v >= 0) void useFinances.getState().load(v)
  }, [])
  // the clone's card at this version, for his wage and his club's loan list, as the fee sheet reads the Listed mark
  const [card, setCard] = useState<CloneCardView | null>(() => useSquad.getState().cards.get(cloneId) ?? null)
  useEffect(() => {
    const v = useCareer.getState().career?.version ?? -1
    if (v < 0) return
    let live = true
    void useSquad.getState().refresh(cloneId, v).then((c) => { if (live) setCard(c) }, () => {})
    return () => { live = false }
  }, [cloneId])
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (!panel) back.current?.focus() }, [panel])
  const selling = negotiation?.side === 'seller'
  const mine = negotiation === null || negotiation.turn === negotiation.side
  const loan = negotiation?.loan ?? null
  const waits = negotiation?.waits ?? null
  const placeWait = waits?.place === true
  // WM-271: the user's club as owner agreed the loan and the clone has yet to answer
  const agreed = negotiation?.status === 'open' && loan?.agreed != null && !waits
  const squadFull = negotiation ? (negotiation.facts?.squadFull === true && !negotiation.waits) : marketSquadFull(counters)
  // WM-271: below zero the engine refuses the borrower a share above 0, when the talks open and on each counter; a counter is a
  // share above the last offer (the user's as the borrower, the club's as the owner)
  const negative = !selling && fin !== null && fin.budgetK < 0
  const allowed = (s: number): boolean => {
    if (negative && s > 0) return false
    return negotiation === null || loan === null || s > loan.offer
  }
  const anyAllowed = LOAN_SHARES.some(allowed)
  const [share, setShare] = useState<number>(() => {
    if (negotiation && !selling && loan?.counter != null) return loan.counter
    return LOAN_SHARES.find(allowed) ?? loan?.offer ?? 0
  })
  const [sent, setSent] = useState(false)
  const send = async (body: Parameters<typeof command>[0]) => {
    setSent(true)
    if (await command(body)) onClose()
  }
  const rejection = sent && error ? errorText(error) : null
  const who = name ? cloneNameText(name, mode) : ''
  const owner = clubOf(negotiation ? negotiation.sellerId : card?.loan?.ownerId ?? card?.row.clubId ?? null)
  const buyer = clubOf(negotiation?.buyerId ?? null)
  const other = selling ? buyer : owner
  const titleKey: Key = selling ? 'loan.title-out' : owner ? 'loan.title-from' : 'loan.title'
  const listed = !selling && card?.loanOffer?.listed === true
  const wageK = card?.row.wageK ?? 0
  // the user's part until the season's end: the whole season's in summer, what is left of it once matchdays have been played
  const matchdays = loanMatchdays(phase)
  const userPartK = (at: number): number => {
    const borrowerPartK = Math.round((wageK * at) / 100)
    return selling ? wageK - borrowerPartK : borrowerPartK
  }
  const late = matchdays > 0 && matchdays < MATCHDAYS
  const userPayK = late ? userPartK(share) * matchdays : seasonK(userPartK(share))
  const waitingShare = loan !== null && !mine ? (loan.agreed ?? (selling ? loan.counter ?? loan.offer : loan.offer)) : null
  const acceptShare = selling ? loan?.offer ?? null : loan?.counter ?? null
  const matchday = inSeason(phase)
  const cupDay = phase?.name === 'cup-day'
  const answerKey: Key = `fee.answer-${answerMoment(phase)}`
  const waitingKey: Key = cupDay ? 'fee.waiting-cup-day' : matchday ? 'fee.waiting-matchday' : 'fee.waiting'
  const backKey = <button ref={back} type="button" className="btn btn-back" data-testid="btn-loan-back" onClick={onClose}>{t('app.back')}</button>
  const content = (
    <>
      <h2 id="loan-title" className="t-heading m-0 mb-3">
        {lineWithName((x) => t(titleKey, { name: x, club: selling ? buyer : owner }), cloneId, who)}
      </h2>
      {refusal ? (
        <>
          <p className="m-0 mb-3" data-testid="loan-refusal" data-reason={refusal.code}>{refusal.text}</p>
          <div className="flex flex-wrap justify-end gap-2">{backKey}</div>
        </>
      ) : (
        <>
          {listed && (
            <p className="m-0 mb-3"><span className="tag t-label" data-testid="loan-listed">{t('squad.loan-listed')}</span></p>
          )}
          {!counterOnly && negotiation?.facts && <DealFacts n={negotiation} head />}
          <p className="m-0 mb-3" data-testid="loan-until" data-season={season}>
            {t(selling ? 'loan.until-out' : 'loan.until-in', { season })}
          </p>
          {selling && loanMayReturn(phase) && (
            <p className="m-0 mb-3 text-muted" data-testid="loan-may-return">{t('loan.may-return')}</p>
          )}
          <dl className="contract-facts m-0 mb-3">
            <dt className="t-label text-muted">{t('deal.his-wage')}</dt>
            <dd className="m-0" data-testid="loan-wage" data-k={seasonK(wageK)}><Money k={seasonK(wageK)} /></dd>
            {loan && (selling ? <>
              <dt className="t-label text-muted">{t('loan.their-offer', { club: buyer })}</dt>
              <dd className="m-0" data-testid="loan-offer" data-share={loan.offer}>{t('loan.percent', { share: loan.offer })}</dd>
              {loan.counter != null && <>
                <dt className="t-label text-muted">{t('loan.your-counter')}</dt>
                <dd className="m-0" data-testid="loan-counter" data-share={loan.counter}>{t('loan.percent', { share: loan.counter })}</dd>
              </>}
            </> : <>
              <dt className="t-label text-muted">{t('loan.your-offer')}</dt>
              <dd className="m-0" data-testid="loan-offer" data-share={loan.offer}>{t('loan.percent', { share: loan.offer })}</dd>
              {loan.counter != null && <>
                <dt className="t-label text-muted">{t('loan.their-counter', { club: owner })}</dt>
                <dd className="m-0" data-testid="loan-counter" data-share={loan.counter}>{t('loan.percent', { share: loan.counter })}</dd>
              </>}
            </>)}
            {waitingShare !== null && matchdays > 0 && <>
              <dt className="t-label text-muted">{t('loan.cost-left')}</dt>
              <dd className="m-0" data-testid="loan-cost-left" data-k={userPartK(waitingShare) * matchdays}><Money k={userPartK(waitingShare) * matchdays} /></dd>
            </>}
          </dl>
          {placeWait && (
            <p className="m-0 mb-3 font-semibold" data-testid="loan-waits" data-role={waits!.role} data-window={waits!.window ?? 'season'} data-place="true">
              {negotiation!.side === 'seller'
                ? t('terms.waits-place-theirs', { club: buyer, until: waitsParams(waits!).until })
                : t('terms.waits-place', { name: who, until: waitsParams(waits!).until })}
            </p>
          )}
          {!placeWait && (mine ? <>
            {selling && loan?.offer === 100 ? (
              <p className="m-0 mb-2" data-testid="loan-no-higher">{t('loan.no-higher')}</p>
            ) : <>
              <p className="t-label m-0 mb-1 text-muted" id="loan-share-label">{t(selling ? 'loan.share-out' : 'loan.share-in')}</p>
              <div className="chips mb-2" role="group" aria-labelledby="loan-share-label">
                {LOAN_SHARES.map((n) => (
                  <button
                    key={n} type="button" className="btn chip" data-testid={`loan-share-${n}`} aria-pressed={share === n}
                    disabled={!allowed(n)} onClick={() => setShare(n)}
                  >{t('loan.percent', { share: n })}</button>
                ))}
              </div>
              {negative && <p className="t-label m-0 mb-2" data-testid="loan-budget-negative">{t('loan.budget-negative')}</p>}
            </>}
            <p className="m-0 mb-1" data-testid="loan-sends" data-share={share}>
              {withNode(
                t(selling ? (late ? 'loan.sends-ask-left' : 'loan.sends-ask') : late ? 'loan.sends-left' : 'loan.sends', { club: buyer, share, pay: MARK }),
                <span data-testid="loan-you-pay" data-k={userPayK}><Money k={userPayK} /></span>,
              )}
            </p>
            <p className="m-0 mb-2 text-muted" data-testid="loan-answer">{t(answerKey)}</p>
          </> : (
            agreed
              ? <p className="m-0 mb-2 font-semibold" data-testid="loan-agreed" data-share={loan!.agreed!}>{`${t('negotiations.loan-agreed', { share: loan!.agreed! })}. ${t('negotiations.loan-he-answers')}`}</p>
              : <p className="m-0 mb-2" data-testid="loan-waiting">{t(waitingKey, { club: other })}</p>
          ))}
          <div role="alert" aria-live="assertive" aria-atomic="true" data-testid="loan-alert">
            {rejection && error && <p className="m-0 mb-2 text-danger" data-testid={`loan-rejection-${error.reason}`}>{rejection}</p>}
          </div>
          {squadFull && (
            <p className="m-0 mb-3 font-semibold" data-testid="deal-squad-full">{t('deal.squad-full')}</p>
          )}
          <div className="sheet-foot">
            <div className="flex flex-wrap justify-end gap-2">
              {backKey}
              {placeWait ? (
                negotiation?.side === 'buyer' && (
                  <>
                    <button type="button" className="btn" data-testid="btn-loan-walk-away" data-kind="withdraw" disabled={busy}
                      onClick={() => void send({ type: 'walk-away', negotiationId: negotiation.negotiationId })}>
                      {t('terms.withdraw-deal')}
                    </button>
                    <button type="button" className="btn" data-testid="btn-loan-to-squad" disabled={busy}
                      onClick={() => { onClose(); push({ name: 'squad' }) }}>{t('terms.to-squad')}</button>
                  </>
                )
              ) : (
                <>
                  {!counterOnly && negotiation && (
                    <button type="button" className="btn" data-testid="btn-loan-walk-away" data-kind={mine ? 'end' : 'withdraw'} disabled={busy}
                      onClick={() => void send({ type: 'walk-away', negotiationId: negotiation.negotiationId })}>
                      {t(!mine ? 'terms.withdraw' : selling ? 'decisions.decline-bid' : 'terms.walk-away')}
                    </button>
                  )}
                  {!counterOnly && negotiation && mine && acceptShare !== null && (
                    <button type="button" className="btn" data-testid="btn-loan-accept" disabled={busy || !!negotiation.facts?.acceptRefused}
                      aria-describedby={negotiation.facts?.acceptRefused ? 'loan-accept-refused' : undefined}
                      onClick={() => void send({ type: 'accept', negotiationId: negotiation.negotiationId })}>
                      {t(selling ? 'loan.accept-out' : 'loan.accept-in', { share: acceptShare })}
                    </button>
                  )}
                  {negotiation
                    ? mine && anyAllowed && (
                      <button type="button" className="btn btn-primary" data-testid="btn-loan-counter" disabled={busy || !allowed(share)}
                        onClick={() => void send({ type: 'counter', negotiationId: negotiation.negotiationId, loanShare: share })}>
                        {t(counterOnly ? 'fee.send-counter' : 'terms.counter')}
                      </button>
                    )
                    : (
                      <button type="button" className="btn btn-primary" data-testid="btn-loan-ask" disabled={busy || !allowed(share)}
                        onClick={() => void send({ type: 'open-negotiation', cloneId: cloneId as CloneId, loanShare: share })}>
                        {t('card.loan-ask')}
                      </button>
                    )}
                </>
              )}
            </div>
            {!placeWait && !counterOnly && negotiation && mine && acceptShare !== null && <AcceptRefused n={negotiation} id="loan-accept-refused" testId="loan-accept-refused" />}
          </div>
        </>
      )}
    </>
  )
  return (
    <DealFrame
      tab="loan" titleId="loan-title" testId="loan-dialog" panel={panel} hidden={hidden} refusal={!!refusal} over={over} onClose={onClose}
      data={{ 'data-clone': cloneId, 'data-negotiation': negotiation?.negotiationId ?? '', 'data-side': negotiation?.side ?? 'buyer', 'data-turn': mine ? 'user' : 'other' }}
    >
      {content}
    </DealFrame>
  )
}
