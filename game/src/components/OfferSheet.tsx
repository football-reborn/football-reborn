// OfferSheet: the one Offer key's sheet on another club's clone, with Transfer and Loan tabs, opened on Loan when he is only
// loan-listed and on Transfer otherwise: the fee offer on one, the loan ask on the other, and the refusal line in place of a form
// when the engine would refuse it now. With a pre-contract in a window the tabs are Buy now, Free in summer and Loan; on a matchday
// or cup day only the Free in summer panel, with no tab row; the sheet waits for the card so the tabs do not change under the
// finger, and after the winter window a clone in his last season says why he is only signed on a free.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import type { Key } from '../i18n/en.ts'
import { loanRefusalText, offerTabs, preContractRefusalText, type OfferTab } from '../app/offer.ts'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useSquad } from '../stores/squad.ts'
import { WINTER_AFTER_MATCHDAY, type CloneCardView, type CloneNameView } from '../worker/protocol.ts'
import { FeeSheet } from './NegotiationDialog.tsx'
import { LoanSheet } from './LoanSheet.tsx'
import { TermsSheet } from './TermsSheet.tsx'

export interface OfferSheetProps {
  cloneId: number
  name: CloneNameView | null
  marketValueK: number | null
  /** on his club's loan list and not for sale, so the sheet opens on Loan. */
  loanFirst: boolean
  /** why no fee offer can be made now, in place of the Transfer form. */
  transferRefusal?: { code: string; text: string } | null
  /** opened from the player's card, so drawn above it. */
  over?: boolean
  onClose: () => void
}

export function OfferSheet({ cloneId, name, marketValueK, loanFirst, transferRefusal = null, over = false, onClose }: OfferSheetProps) {
  const season = useCareer((s) => s.career?.season ?? 1)
  const phase = useCareer((s) => s.career?.phase ?? null)
  const version = useCareer((s) => s.career?.version ?? -1)
  const user = useCareer((s) => s.career?.userClubId ?? null)
  const [card, setCard] = useState<CloneCardView | null>(() => useSquad.getState().cardAt(cloneId, version))
  useEffect(() => {
    if (version < 0) return
    const held = useSquad.getState().cardAt(cloneId, version)
    if (held) { setCard(held); return }
    let live = true
    void useSquad.getState().refresh(cloneId, version).then((c) => { if (live) setCard(c) }, () => {
      if (!live) return
      const stale = useSquad.getState().cards.get(cloneId) ?? null
      if (stale) setCard(stale)
    })
    return () => { live = false }
  }, [cloneId, version])
  const [tab, setTab] = useState<OfferTab | null>(null)
  const tabs = card ? offerTabs({ preContract: card.preContract !== null, preContractBlock: card.preContractBlock, phase }) : []
  const initial: OfferTab = tabs.includes('loan') && loanFirst ? 'loan' : (tabs[0] ?? 'transfer')
  const active: OfferTab = tab !== null && tabs.includes(tab) ? tab : initial
  const refs = { transfer: useRef<HTMLButtonElement>(null), free: useRef<HTMLButtonElement>(null), loan: useRef<HTMLButtonElement>(null) }
  useEffect(() => { if (card) refs[active].current?.focus() }, [card !== null])
  const select = (next: OfferTab) => {
    setTab(next)
    refs[next].current?.focus()
  }
  if (card === null) return null
  // a clone already on loan at the user's club cannot be asked on loan again
  const refusalCode = card.loan?.borrowerId === user && user !== null ? 'on-loan-here'
    : card.loanOffer ? card.loanOffer.refusal : 'not-loanable'
  const loanRefusal = phase === null ? undefined
    : refusalCode === null ? null : { code: refusalCode, text: loanRefusalText(refusalCode, phase, season) }
  // after the winter window a clone in his contract's last season is only signed on a free for next season, a loan at a third club too
  const freeInSummer = card.preContract === null && card.preContractBlock === null && card.row.clubId !== null && !card.row.academy
    && card.row.contractEnd === season && phase !== null && phase.matchday !== null && phase.matchday > WINTER_AFTER_MATCHDAY
  const refusal = freeInSummer ? { code: 'free-in-summer', text: t('rejection.free-in-summer') } : transferRefusal
  const label: Record<OfferTab, Key> = {
    // a loaned clone's purchase brings him next season, so it is not a buy for now
    transfer: (card.preContract || card.preContractBlock) && card.loan === null ? 'offer.tab.buy-now' : 'offer.tab.transfer',
    free: 'offer.tab.free',
    loan: 'offer.tab.loan',
  }
  const titleId = active === 'transfer' ? 'fee-title' : active === 'free' ? 'terms-title' : 'loan-title'
  return createPortal(
    <div className={`sheet-backdrop${over ? ' sheet-over-card' : ''}`} onClick={onClose} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div
        role="dialog" aria-modal="true" aria-labelledby={titleId} className="sheet" data-testid="offer-sheet"
        data-clone={cloneId} data-tab={active} onClick={(e) => e.stopPropagation()}
      >
        {tabs.length > 1 && (
          <div role="tablist" aria-label={t('offer.tabs')} className={`mb-3 grid gap-1 ${tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {tabs.map((id) => (
              <button
                key={id} ref={refs[id]} type="button" role="tab" id={`offer-tab-${id}`} aria-controls={`offer-panel-${id}`} aria-selected={id === active}
                tabIndex={id === active ? 0 : -1} data-testid={`tab-offer-${id}`} className={'btn btn-back px-1' + (id === active ? ' btn-primary' : '')}
                onClick={() => select(id)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return
                  e.preventDefault()
                  const i = tabs.indexOf(id)
                  if (e.key === 'Home') select(tabs[0])
                  else if (e.key === 'End') select(tabs[tabs.length - 1])
                  else select(tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length])
                }}
              >{t(label[id])}</button>
            ))}
          </div>
        )}
        <div className="offer-panels">
          {tabs.includes('transfer') && (
            <FeeSheet panel hidden={active !== 'transfer'} cloneId={cloneId} name={name} marketValueK={marketValueK} negotiation={null} refusal={refusal} onClose={onClose} />
          )}
          {tabs.includes('free') && (card.preContract || card.preContractBlock) && (
            <TermsSheet
              panel hidden={active !== 'free'} cloneId={cloneId} name={name}
              demandWageK={card.preContract?.demandWageK ?? 0} demandYears={card.preContract?.demandYears ?? 0}
              negotiation={null} row={card.row} preContract onClose={onClose}
              refusal={card.preContractBlock && phase ? { code: card.preContractBlock.reason, text: preContractRefusalText(card.preContractBlock, phase, season) } : null}
            />
          )}
          {tabs.includes('loan') && loanRefusal !== undefined && (
            <LoanSheet panel hidden={active !== 'loan'} cloneId={cloneId} name={name} negotiation={null} refusal={loanRefusal} onClose={onClose} />
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
