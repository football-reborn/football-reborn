// The player card's transfer boxes: for sale with its price form, for loan with its standing, not for sale; and the line of a loan.
import type { ReactNode } from 'react'
import { loanMayReturn } from '../../app/pacing.ts'
import { Money } from '../Money.tsx'
import { loanRefusalText } from '../../app/offer.ts'
import type { Key } from '../../i18n/en.ts'
import { t } from '../../i18n/t.ts'
import { useCareer } from '../../stores/career.ts'
import { FEE_K, type CloneCardView, type LoanStandingKind, type PhaseView } from '../../worker/protocol.ts'

/** the one line under the boxes saying how a loan-listed clone stands, in the copy of his kind. */
export function standingText(kind: LoanStandingKind, clubs: number, phase: PhaseView, season: number): string {
  switch (kind) {
    case 'window-closed': return loanRefusalText('window-closed', phase, season)
    case 'squad-minimum': return t('card.loan-standing.squad-minimum')
    case 'open': return t('card.loan-standing.open', { count: clubs })
    case 'no-place': return t('card.loan-standing.no-place')
    case 'not-keen': return t('card.loan-standing.not-keen')
    case 'wage': return t('card.loan-standing.wage')
    case 'either': return t('card.loan-standing.either')
  }
}

interface StandingLine { cloneId: number; kind: LoanStandingKind; clubs: number; text: string }

export interface CardLists {
  sale: CloneCardView['listing']
  loan: CloneCardView['loanListing']
  /** a sale this season leaves next summer. */
  saleNextSeason: boolean
  busy: boolean
  onSale: (listed: boolean) => void
  onLoan: (listed: boolean) => void
  onNotForSale: (marked: boolean) => void
  pricing: boolean
  onPrice: () => void
  priceForm: ReactNode
  standing: StandingLine | null
}

/** the user's clone's Transfer status on the card's facts: the For sale and For loan boxes on one line, each refusal under them (or
 *  one line for both), the Asking price line under them and the price form while it is open. The Not for sale box after them,
 *  disabled as For sale is, with a line on what it does; the fee it asks for is never told. */
export function TransferBoxes({ row, lists }: { row: CloneCardView['row']; lists: CardLists }) {
  const { sale, loan } = lists
  const same = sale && loan && !sale.allowed && !loan.allowed && sale.reason !== null && sale.reason === loan.reason ? sale.reason : null
  return (
    <>
      <div className="card-transfer" data-testid="card-transfer">
        <span className="t-label text-muted" data-testid="card-transfer-label">{t('card.transfer-status')}</span>
        <div className="card-transfer-boxes" data-testid="card-transfer-boxes">
          {sale && (
            <label className="card-box-row" data-testid="card-sale-row">
              <span className={`t-label ${row.listed ? 'text-accent' : 'text-muted'}`} data-testid={row.listed ? 'card-listed' : undefined}>{t('squad.listed')}</span>
              <span className="card-box-hit">
                <input
                  type="checkbox" className="card-box" data-testid="btn-card-list" data-listed={row.listed} checked={row.listed}
                  disabled={lists.busy || !sale.allowed} onChange={() => lists.onSale(!row.listed)}
                />
                <span className="card-box-mark" aria-hidden="true" />
              </span>
            </label>
          )}
          {loan && (
            <label className="card-box-row" data-testid="card-loan-row">
              <span className={`t-label ${row.loanListed ? 'text-accent' : 'text-muted'}`} data-testid={row.loanListed ? 'card-loan-listed' : undefined}>{t('squad.loan-listed')}</span>
              <span className="card-box-hit">
                <input
                  type="checkbox" className="card-box" data-testid="btn-card-loan-list" data-listed={row.loanListed === true} checked={row.loanListed === true}
                  disabled={lists.busy || !loan.allowed} onChange={() => lists.onLoan(!row.loanListed)}
                />
                <span className="card-box-mark" aria-hidden="true" />
              </span>
            </label>
          )}
          {sale && (
            <label className="card-box-row" data-testid="card-not-for-sale-row">
              <span className={`t-label ${row.notForSale ? 'text-accent' : 'text-muted'}`} data-testid={row.notForSale ? 'card-not-for-sale' : undefined}>{t('squad.not-for-sale')}</span>
              <span className="card-box-hit">
                <input
                  type="checkbox" className="card-box" data-testid="btn-card-not-for-sale" checked={row.notForSale === true}
                  disabled={lists.busy || !sale.allowed} onChange={() => lists.onNotForSale(!row.notForSale)}
                />
                <span className="card-box-mark" aria-hidden="true" />
              </span>
            </label>
          )}
        </div>
        {sale?.allowed && <p className="card-fact-reason t-note text-muted" data-testid="card-not-for-sale-note">{t('card.not-for-sale-note')}</p>}
        {sale?.allowed && lists.saleNextSeason && (
          <p className="card-fact-reason t-note text-muted" data-testid="card-sale-next-season">{t('card.sale-next-season')}</p>
        )}
        {sale && !sale.allowed && sale.reason && same === null && (
          <p className="card-fact-reason t-note text-muted" data-testid="card-list-blocked" data-reason={sale.reason}>{t(`card.list-blocked.${sale.reason}` as Key)}</p>
        )}
        {loan && !loan.allowed && loan.reason && same === null && (
          <p className="card-fact-reason t-note text-muted" data-testid="card-loan-list-blocked" data-reason={loan.reason}>{t(`card.loan-list-blocked.${loan.reason}` as Key)}</p>
        )}
        {same !== null && (
          <p className="card-fact-reason t-note text-muted" data-testid="card-list-blocked" data-reason={same}>{t(`card.lists-blocked.${same}` as Key)}</p>
        )}
        {row.loanListed && lists.standing && lists.standing.cloneId === row.cloneId && (
          <p className="card-fact-reason t-note text-muted" data-testid="card-loan-standing" data-standing={lists.standing.kind}>
            {lists.standing.text}
          </p>
        )}
      </div>
      {row.listed && (
        <div className="card-fact card-asking-line" data-testid="card-asking-line">
          <span className="t-label text-muted">{t('card.asking')}</span>
          <span className="card-asking-figure">
            <Money k={row.askingK ?? defaultAsking(row.marketValueK)} testId="card-asking" />
            {!lists.pricing && (
              <button type="button" className="btn btn-back" data-testid="btn-card-price" disabled={lists.busy} onClick={lists.onPrice}>
                {t('card.price-change')}
              </button>
            )}
          </span>
        </div>
      )}
      {row.listed && lists.pricing && lists.priceForm}
    </>
  )
}

/** a clone on loan cannot be listed: Transfer status names his loan in place of the For sale and For loan boxes, and for one here on
 *  loan the reason. */
export function LoanStatus({ loan, lists, clubNameOf }: { loan: NonNullable<CloneCardView['loan']>; lists: CardLists | null; clubNameOf: (id: number) => string }) {
  const onLoanHere = lists?.sale?.reason === 'on-loan' || lists?.loan?.reason === 'on-loan'
  const user = useCareer((s) => s.career?.userClubId ?? null)
  const phase = useCareer((s) => s.career?.phase ?? null)
  const mayReturn = loan.ownerId === user && loanMayReturn(phase)
  return (
    <div className="card-transfer" data-testid="card-transfer">
      <span className="t-label text-muted" data-testid="card-transfer-label">{t('card.transfer-status')}</span>
      <p className="m-0 card-loan" data-testid="card-loan" data-owner={loan.ownerId} data-borrower={loan.borrowerId} data-share={loan.share} data-until={loan.untilSeason}>
        <span>{t('card.loan', { borrower: clubNameOf(loan.borrowerId), owner: clubNameOf(loan.ownerId), season: loan.untilSeason })}</span>
        <span>{t('card.loan.wage', { borrower: clubNameOf(loan.borrowerId), owner: clubNameOf(loan.ownerId), share: loan.share, rest: 100 - loan.share })}</span>
        {mayReturn && <span className="text-muted" data-testid="loan-may-return">{t('loan.may-return')}</span>}
      </p>
      {onLoanHere && <p className="card-fact-reason t-note text-muted" data-testid="card-list-blocked" data-reason="on-loan">{t('card.lists-blocked.on-loan')}</p>}
    </div>
  )
}

/** the asking price the engine gives a clone just listed: his market value clamped to WM-99's fee range. */
export const defaultAsking = (marketValueK: number) => Math.min(FEE_K.max, Math.max(FEE_K.min, marketValueK))
