// PlayerCard (runtime-design §12.1) from CloneCardView, as a popup over the screen it was opened from: a tap outside it, its close
// key, Escape or the system Back closes it, and the screen under it stays as it was. Its body is CardBody's, in two columns on the
// tablet's landscape width and one on a phone; a card read at an earlier career version is read again.
//
// This file holds the popup, its state and the foot's keys: an even grid at the foot of the card, clear of the phone's system bar,
// deal keys first and Release last, each refusal under its key.
//
// The user's clone: Renew contract when a renewal can extend his contract (the terms sheet); after a failed renewal a line names why
// Renew is missing and when it opens again (WM-98). In a window Release, with WM-88's cost and a confirmation, or the minimum it would
// break; an academy clone's release discards him (WM-40). The boxes that list him for sale (WM-95) and for loan are on the card's
// facts (TransferBoxes).
//
// His open talks (OwnTalks) stand on the card too, each with the key that opens its sheet.
//
// Another club's clone or a free agent: the offer, or the reason none can be made (app/offer.ts); Negotiate once talks are open;
// nothing for a clone with a pending transfer. WM-245: on a matchday the offer stands too, the deal moving him on the next window's
// first day. WM-253: from the winter window to the last matchday a clone in his last season may be offered a pre-contract, on the
// terms sheet; his club's renewal talks bar a purchase and leave it.
//
// A candidate of the draft: Pick, disabled as his row's is, with the reason beside it. One whose pick the ticker has not played yet
// shows as the free clone he was; a taken one names the club, with no key.
import { useEffect, useMemo, useRef, useState } from 'react'

import { useCard } from '../app/screens.ts'
import { AmountField } from '../components/AmountField.tsx'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { useClubLabel } from '../components/DraftTicker.tsx'
import { errorText } from '../components/ErrorPanel.tsx'
import { NegotiationDialog, feeStep } from '../components/NegotiationDialog.tsx'
import { OfferSheet } from '../components/OfferSheet.tsx'
import { MARK, withNode } from '../components/DealFacts.tsx'
import { Money } from '../components/Money.tsx'
import { NextSeasonNote } from '../components/NextSeasonNote.tsx'
import { useStaged } from '../components/staged.ts'
import { buyerTalks, offerBlock, offerBlockText, renewalBlockText, signingJoins } from '../app/offer.ts'
import { request } from '../app/engine.ts'
import type { Key } from '../i18n/en.ts'
import { cloneNameText } from '../i18n/names.ts'
import { formatCredits, lowerNoun, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { pickState, useDraft } from '../stores/draft.ts'
import { useNames } from '../stores/names.ts'
import { TermsSheet } from '../components/TermsSheet.tsx'
import { useMarket } from '../stores/market.ts'
import { useSquad } from '../stores/squad.ts'
import { FEE_K, type CloneId, type LoanStandingKind, type LoanStandingView } from '../worker/protocol.ts'
import { standingText, defaultAsking } from '../components/card/TransferBoxes.tsx'
import { Card } from '../components/card/CardBody.tsx'
import { OwnTalks } from '../components/card/OwnTalks.tsx'

export function PlayerCard({ cloneId }: { cloneId: number }) {
  const close = useCard((s) => s.close)
  const held = useSquad((s) => s.cards.get(cloneId) ?? null)
  // the card opened from a stop of the followed match, which takes no other change until it ends, offers none
  const followed = useCareer((s) => s.career?.followed ?? false)
  const refresh = useSquad((s) => s.refresh)
  const version = useCareer((s) => s.career?.version ?? -1)
  const [error, setError] = useState(false)
  const [renewing, setRenewing] = useState(false)
  const [offering, setOffering] = useState(false)
  const [releasing, setReleasing] = useState(false)
  // the open talks for the user's own clone whose sheet is open, by negotiation
  const [ownTalk, setOwnTalk] = useState<number | null>(null)
  const [released, setReleased] = useState(false)
  const [releaseTried, setReleaseTried] = useState(false)
  // ending the user's loan of a loanee at his club, the confirmation and the owner he returns to
  const [endingLoan, setEndingLoan] = useState(false)
  const [endLoanTried, setEndLoanTried] = useState(false)
  const [loanEnded, setLoanEnded] = useState<string | null>(null)
  // the standing of a clone listed for loan, read after the card's body has painted and again at each career version
  const [loanStanding, setLoanStanding] = useState<{ cloneId: number; standing: LoanStandingKind; clubs: number } | null>(null)
  // WM-310: the asking price form on the user's listed clone
  const [pricing, setPricing] = useState(false)
  const [priceInput, setPriceInput] = useState('')
  // on the phone the open price form fills the card's body, so the value line and the form stay in view above it
  const cardBody = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!pricing) return
    const frame = requestAnimationFrame(() => {
      const body = cardBody.current
      const valueLine = body?.querySelector('[data-testid="card-value-line"]')
      const save = body?.querySelector('[data-testid="btn-price-save"]')
      if (!body || !valueLine || !save) return
      const b = body.getBoundingClientRect(), v = valueLine.getBoundingClientRect(), s = save.getBoundingClientRect()
      if (v.top < b.top || s.bottom > b.bottom) body.scrollTop += v.top - b.top - 8
    })
    return () => cancelAnimationFrame(frame)
  }, [pricing])
  const career = useCareer((s) => s.career)
  const { busy, error: failed, command } = useCareer()
  const mode = useNames((s) => s.mode)
  const negotiations = useMarket((s) => s.negotiations)
  // the open talks for the user's own clone: other clubs' bids and loan offers, and his renewal
  const ownTalks = (negotiations?.items ?? []).filter((n) => n.cloneId === cloneId && n.status === 'open' && (n.side === 'seller' || n.kind === 'renewal'))
  const ownTalkOpen = ownTalks.find((n) => n.negotiationId === ownTalk) ?? null
  // the tap draws the card's frame, and its body a task later, so the card a screen read ahead does not render whole inside the tap
  // (P6)
  const body = useStaged(cloneId)
  useEffect(() => { if (version >= 0) void useMarket.getState().loadNegotiations(version) }, [version])
  // the career version the card was last read at: until it is the current one, the held card may be a step behind the engine
  const [readAt, setReadAt] = useState(-2)
  const sheetOpen = useRef(false)
  sheetOpen.current = renewing || offering || releasing || endingLoan || ownTalkOpen !== null
  const closeKey = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    refresh(cloneId, version).then(() => setReadAt(version), () => { if (!useSquad.getState().cards.has(cloneId)) setError(true) })
  }, [cloneId, version, refresh])
  // WM-274, WM-275: the loan standing is read by its own query after the first frame of the card's body, again at each career
  // version; the last answer for the same clone stays until the new one arrives, and a failed query shows no line
  const loanListed = held?.row.loanListed === true && !held?.loan
  useEffect(() => {
    if (!body || !loanListed || version < 0) return
    let cancelled = false, frame = 0, timer = 0
    frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        request<LoanStandingView>({ kind: 'query', body: { type: 'loan-standing', cloneId: cloneId as CloneId } }).then((v) => {
          if (cancelled) return
          setLoanStanding(v.standing === null ? null : { cloneId, standing: v.standing, clubs: v.clubs })
        }, () => { if (!cancelled) setLoanStanding(null) })
      }, 0)
    })
    return () => { cancelled = true; cancelAnimationFrame(frame); clearTimeout(timer) }
  }, [cloneId, version, loanListed, body])
  useEffect(() => {
    // Escape on the terms sheet closes the sheet only
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !sheetOpen.current) close() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [close])
  useEffect(() => {
    // the screen under the popup takes no focus or tap while it is open nor a sheet drawn on the body that it was opened from (the
    // terms sheet), which keeps its state under the card. The focus and the inert screen wait for the first frame of the card's
    // body, so the style and layout they force on the whole screen are not done before the card is drawn (P6); the backdrop takes
    // the taps meanwhile. The elements under the card are the ones there when its body is drawn; a sheet the card opens before the
    // first frame (Renew contract tapped at once) stays live and keeps the focus, where the deferred query made it inert under the
    // card
    if (!body) return
    const found = [...document.querySelectorAll<HTMLElement>('[data-screen-root], .sheet-backdrop')]
    let under: HTMLElement[] = []
    let timer = 0
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        if (!sheetOpen.current) closeKey.current?.focus()
        under = found
        for (const u of under) u.inert = true
      }, 0)
    })
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); for (const u of under) u.inert = false }
  }, [body])
  const renewal = held?.renewal ?? null
  // the talks opened, or the clone is no longer one whose talks may open: the sheet closes
  useEffect(() => { if (renewing && !renewal) setRenewing(false) }, [renewing, renewal])
  const row = held?.row ?? null
  // the price form closes when the clone is no longer listed
  useEffect(() => { if (row && !row.listed) setPricing(false) }, [row?.listed])
  const user = career?.userClubId ?? null
  // the clone's pick in the draft's ticker; until it plays the card shows him free, as the list does
  const inDraft = career?.phase.name === 'draft'
  const draftPick = useDraft((s) => (inDraft ? pickState(s, cloneId) : null))
  const clubLabel = useClubLabel(user)
  const shown = useMemo(() => (held && draftPick === 'pending'
    ? { ...held, row: { ...held.row, clubId: null, shirt: null, wageK: null, contractEnd: null } } : held), [held, draftPick])
  const takenBy = typeof draftPick === 'number' && draftPick !== user ? clubLabel(draftPick) : null
  // a candidate still free has Pick on the bar, disabled when his row's is (his role full, or the ticker still playing the other
  // clubs' picks, each with its reason beside it) and while a command runs or another club is on the clock
  const draftView = useDraft((s) => (inDraft ? s.view : null))
  const tickerPlaying = useDraft((s) => s.played < s.log.length)
  const candidate = draftView !== null && shown !== null && shown.row.clubId === null && takenBy === null && draftPick !== user
  const quota = candidate ? draftView.quota[shown.row.role] : null
  const pickBlock = quota === null ? null
    : quota.have >= quota.need ? t('draft.full', { role: lowerNoun(t(`role.${shown!.row.role}` as Key)), have: quota.have, need: quota.need })
    : tickerPlaying ? t('card.pick-wait') : null
  const canPick = candidate && pickBlock === null && !busy && draftView.onTheClock === user
  const pick = () => { close(); void useDraft.getState().act({ type: 'draft-pick', cloneId: cloneId as CloneId }, 'pick') }
  // the user's open purchase and free-agent talks as buyer, and those on this clone
  const mine = buyerTalks(negotiations?.items)
  const talks = mine.get(cloneId) ?? null
  // a clone that is not the user's, another club's or a free agent, has the offer on the bar or the reason none can be made. A
  // clone with a pending transfer takes no offer, reason or listing; the talks or the move that bar an offer are its reason
  const pending = held?.pending ?? null
  // a clone on loan at the user's club is the other side's (his owner's) to sell, so his card offers too
  const ownLoanee = held?.loan?.borrowerId === user
  const lentTo = held?.loan && user !== null && held.loan.borrowerId !== user ? clubLabel(held.loan.borrowerId) : undefined
  const other = career !== null && row !== null && pending === null && (user === null || row.clubId !== user || ownLoanee)
  const blocked = other && !inDraft
    ? offerBlock({ user, phase: career.phase, academy: row.academy, talks: talks !== null, open: mine.size, bar: held?.talks?.bar }) : null
  const buyable = other && row.clubId !== null
  const signable = held?.signing ?? null
  // no offer in the draft, where a candidate the ticker has not played yet already belongs to the club that took him
  const canOffer = other && !inDraft && blocked === null && (talks !== null || buyable || signable !== null)
  // WM-245: a free agent's card says the window a signing agreed now joins in
  const signingWindow = career !== null && canOffer && row?.clubId === null ? signingJoins(career.phase, career.season) : null
  // the pre-contract the engine offers on this clone; his club's renewal talks bar a purchase but not a pre-contract
  const preContract = other && !inDraft && talks === null && (blocked === null || blocked === 'renewing') ? held?.preContract ?? null : null
  // why his pre-contract is barred now, shown in the Free in summer panel; null when the user has an open talk with him
  const preContractBlock = other && !inDraft && talks === null ? held?.preContractBlock ?? null : null
  // WM-271: the engine refuses to release a clone on loan (`on-loan`), so his card has no Release key
  const release = held?.loan ? null : held?.release ?? null
  // a loanee at the user's club may end his loan now, with the cost and any refusal the engine gives
  const endLoan = !followed && held?.loan && held.loan.endCostK !== null ? held.loan : null
  const endLoanShown = endLoan !== null && endLoan.endCostK !== null
  useEffect(() => { if (endingLoan && !endLoanShown) setEndingLoan(false) }, [endingLoan, endLoanShown])
  // every refusal shows on the card, academy and on-loan included
  const listing = held?.listing && pending === null ? held.listing : null
  const loanListing = held?.loanListing && pending === null ? held.loanListing : null
  const loanOpen = buyable && !inDraft && talks === null && held?.loanOffer?.refusal === null
  const offerKey = canOffer || preContract !== null || preContractBlock !== null || (loanOpen && blocked !== null && blocked !== 'no-club')
  // WM-92: said only beside the key that opens the offer, so a clone nobody can buy now never reads as one on his way
  const next = other && offerKey && !inDraft && pending === null && row?.clubId !== null && held?.talks?.nextSeason === true
  // WM-98: a renewal that ended and still bars, shown when no Renew key and no open talks with him
  const renewalBlock = held?.renewalBlock ?? null
  const openWithHim = (negotiations?.items ?? []).some((n) => n.cloneId === cloneId && n.status === 'open')
  const renewalBlockShown = renewalBlock !== null && renewal === null && !openWithHim
  const name = row ? cloneNameText(row.name, mode) : ''
  // WM-310: the price form, its input's value in millions and the price it would send
  const priceText = priceInput.trim()
  const priceRawK = priceText === '' ? null : Number(priceText) * 1000
  const priceNumber = priceRawK !== null && Number.isFinite(priceRawK) && Math.abs(priceRawK - Math.round(priceRawK)) <= 1e-6 ? Math.round(priceRawK) : null
  const priceValid = priceNumber !== null && priceNumber >= FEE_K.min && priceNumber <= FEE_K.max
  const priceStep = feeStep(row?.marketValueK ?? 0)
  const openPrice = (current: number | null) => { setPriceInput(current === null ? '' : String(current / 1000)); setPricing(true) }
  const stepPrice = (dir: 1 | -1) => {
    const n = priceText === '' ? 0 : Number(priceText) * 1000
    if (!Number.isFinite(n)) return
    const next = Math.max(FEE_K.min, Math.min(FEE_K.max, Math.round(n) + dir * priceStep))
    setPriceInput(String(next / 1000))
  }
  const toggleList = async () => {
    if (!row) return
    if (row.listed) {
      setPricing(false)
      await command({ type: 'set-listed', cloneId: cloneId as CloneId, listed: false })
    } else if (await command({ type: 'set-listed', cloneId: cloneId as CloneId, listed: true })) openPrice(defaultAsking(row.marketValueK))
  }
  const savePrice = async () => {
    if (!priceValid || priceNumber === null) return
    if (await command({ type: 'set-listed', cloneId: cloneId as CloneId, listed: true, askingK: priceNumber })) setPricing(false)
  }
  // WM-310: the asking-price form, shown under the Asking price line while it is open
  const priceForm = listing && row ? (
    <div className="card-price-form" data-testid="card-price-form">
      <label className="t-label text-muted" htmlFor="card-asking-price">{t('card.price')}</label>
      <AmountField
        id="card-asking-price" value={priceInput} stepK={priceStep} busy={busy}
        onText={setPriceInput} onStep={stepPrice}
        testIds={{ less: 'btn-price-less', input: 'input-asking-price', more: 'btn-price-more' }}
        labels={{ less: t('card.price-less', { step: formatCredits(priceStep) }), more: t('card.price-more', { step: formatCredits(priceStep) }) }}
      />
      {priceNumber !== null && (
        <p className="m-0" data-testid="card-price-sends" data-k={priceNumber}>
          {withNode(t('card.price-sends', { price: MARK }), <Money k={priceNumber} />)}
        </p>
      )}
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn" data-testid="btn-price-cancel" onClick={() => setPricing(false)}>{t('card.price-cancel')}</button>
        <button type="button" className="btn btn-primary" data-testid="btn-price-save" disabled={busy || !priceValid} onClick={() => void savePrice()}>
          {t('card.price-save')}
        </button>
      </div>
    </div>
  ) : null
  const lists = !followed && row && (listing || loanListing) ? {
    sale: listing, loan: loanListing, busy,
    saleNextSeason: listing?.allowed === true && listing.nextSeason,
    onSale: () => void toggleList(),
    onLoan: (listed: boolean) => void command({ type: 'set-loan-listed', cloneId: cloneId as CloneId, listed }),
    onNotForSale: (marked: boolean) => { setPricing(false); void command({ type: 'set-not-for-sale', cloneId: cloneId as CloneId, marked }) },
    pricing,
    onPrice: () => openPrice(row.askingK ?? defaultAsking(row.marketValueK)),
    priceForm,
    standing: loanStanding !== null && career !== null
      ? { cloneId: loanStanding.cloneId, kind: loanStanding.standing, clubs: loanStanding.clubs, text: standingText(loanStanding.standing, loanStanding.clubs, career.phase, career.season) }
      : null,
  } : null
  const doRelease = async () => {
    setReleaseTried(true)
    const academy = row?.academy ?? false
    if (await command({ type: 'release-clone', cloneId: cloneId as CloneId })) { setReleasing(false); if (academy) close(); else setReleased(true) }
  }
  const doEndLoan = async () => {
    setEndLoanTried(true)
    const owner = endLoan ? clubLabel(endLoan.ownerId) : ''
    if (await command({ type: 'end-loan', cloneId: cloneId as CloneId })) { setEndingLoan(false); setLoanEnded(owner) }
  }
  return (
    <div className="card-backdrop" data-testid="card-backdrop" onClick={close}>
      <div
        role="dialog" aria-modal="true" aria-labelledby="card-title" className="card-pop" data-testid="dialog-card" data-clone={cloneId}
        data-current={readAt === version}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="card-pop-head">
          <h2 id="card-title" className="t-heading m-0 flex-1">{t('card.title')}</h2>
          <button ref={closeKey} type="button" className="btn btn-back" data-testid="btn-card-close" onClick={close}>{t('app.close')}</button>
        </div>
        <div ref={cardBody} className="card-pop-body">
          {shown && body && <Card card={shown} lists={lists} talks={!followed && ownTalks.length > 0 ? <OwnTalks talks={ownTalks} onOpen={setOwnTalk} /> : null} />}
          {error && <p className="m-0" data-testid="card-error">{t('rejection.unknown-clone')}</p>}
        </div>
        {released && <p className="m-0 px-4 py-2" role="status" data-testid="card-released">{t('card.released', { name })}</p>}
        {loanEnded !== null && <p className="m-0 px-4 py-2" role="status" data-testid="card-loan-ended">{t('card.loan-ended', { name, owner: loanEnded })}</p>}
        {takenBy !== null && <p className="m-0 px-4 py-2 font-semibold" role="status" data-testid="card-taken">{t('draft.taken-by', { club: takenBy })}</p>}
        {!followed && (renewal || offerKey || release || endLoanShown || blocked || candidate || next || renewalBlockShown) && (
          <div className="card-pop-foot" data-testid="card-actions">
            {next && <NextSeasonNote testId="card-next-season" loaned={ownLoanee} lentTo={lentTo} />}
            {blocked && career && (
              <p className="m-0 text-muted" data-testid="card-offer-reason" data-reason={blocked}>{offerBlockText(blocked, career.phase, career.season)}</p>
            )}
            {signingWindow && (
              <p className="m-0" data-testid="card-signing-joins" data-window={signingWindow.window}>
                {t(`signing.joins.${signingWindow.window}` as Key)}
              </p>
            )}
            {renewalBlockShown && renewalBlock && career && (
              <p className="m-0 font-semibold" data-testid="card-renewal-block" data-reason={renewalBlock.reason} data-opens={renewalBlock.opens.kind}>
                {renewalBlockText(renewalBlock, career.phase, career.season)}
              </p>
            )}
            {(offerKey || renewal || release || endLoanShown || candidate) && (
              <div className="card-keys" data-testid="card-keys">
                {endLoanShown && endLoan && <div className="card-key">
                  <button type="button" className="btn" data-testid="btn-card-end-loan" disabled={endLoan.endRefusal !== null} onClick={() => { setEndLoanTried(false); setEndingLoan(true) }}>{t('card.end-loan')}</button>
                  {endLoan.endRefusal !== null && (
                    <p className="t-note m-0 text-muted" data-testid="card-end-loan-blocked" data-reason={endLoan.endRefusal}>
                      {t(`card.end-loan-blocked.${endLoan.endRefusal}` as Key, { cost: formatCredits(endLoan.endCostK ?? 0) })}
                    </p>
                  )}
                </div>}
                {offerKey && <div className="card-key">
                  <button type="button" className="btn btn-primary" data-testid={talks ? 'btn-card-negotiate' : buyable ? 'btn-card-offer' : 'btn-card-sign'} onClick={() => setOffering(true)}>
                    {t(talks ? 'decisions.negotiate' : buyable ? (next ? 'card.offer-next' : 'card.offer') : 'card.sign')}
                  </button>
                </div>}
                {/* the main key on the right */}
                {release && <div className="card-key">
                  <button type="button" className="btn" data-testid="btn-card-release" disabled={release.blocked !== null} onClick={() => { setReleaseTried(false); setReleasing(true) }}>{t('card.release')}</button>
                  {release.blocked && (
                    <p className="t-note m-0 text-muted" data-testid="card-release-blocked" data-reason={release.blocked}>
                      {t(`card.release-blocked.${release.blocked}` as Key, { role: lowerNoun(t(`role.${row?.role ?? 'P'}` as Key)) })}
                    </p>
                  )}
                </div>}
                {renewal && <div className="card-key">
                  <button type="button" className="btn btn-primary" data-testid="btn-card-renew" onClick={() => setRenewing(true)}>{t('card.renew')}</button>
                </div>}
                {candidate && <div className="card-key">
                  <button type="button" className="btn btn-primary" data-testid="btn-card-pick" disabled={!canPick} onClick={pick}>{t('draft.pick')}</button>
                  {pickBlock && <p className="t-note m-0 text-muted" data-testid="card-pick-reason">{pickBlock}</p>}
                </div>}
              </div>
            )}
          </div>
        )}
      </div>
      {ownTalkOpen && row && (
        <div onClick={(e) => e.stopPropagation()}>
          <NegotiationDialog cloneId={cloneId} name={row.name} marketValueK={row.marketValueK} negotiation={ownTalkOpen} over onClose={() => setOwnTalk(null)} />
        </div>
      )}
      {offering && row && (
        <div onClick={(e) => e.stopPropagation()}>
          {talks
            ? <NegotiationDialog cloneId={cloneId} name={row.name} marketValueK={row.marketValueK} negotiation={talks} over onClose={() => setOffering(false)} />
            : signable
              ? <TermsSheet cloneId={cloneId} name={row.name} demandWageK={signable.demandWageK} demandYears={signable.demandYears} negotiation={null} freeAgent over onClose={() => setOffering(false)} />
              : <OfferSheet over cloneId={cloneId} name={row.name} marketValueK={row.marketValueK} loanFirst={held?.loanOffer?.listed === true && !row.listed} transferRefusal={blocked && career ? { code: blocked, text: offerBlockText(blocked, career.phase, career.season) } : null} onClose={() => setOffering(false)} />}
        </div>
      )}
      {releasing && release && (
        <div onClick={(e) => e.stopPropagation()}>
          <ConfirmDialog
            id="release" title={t('release.title', { name })} text={row?.academy ? t('release.text-academy') : t('release.text', { cost: formatCredits(release.costK) })} confirm={t('card.release')}
            busy={busy} error={releaseTried && failed ? errorText(failed) : null} onConfirm={() => void doRelease()} onCancel={() => setReleasing(false)}
          />
        </div>
      )}
      {endingLoan && endLoan && endLoan.endCostK !== null && (
        <div onClick={(e) => e.stopPropagation()}>
          <ConfirmDialog
            id="end-loan" title={t('end-loan.title', { name })}
            text={endLoan.endCostK > 0
              ? t('end-loan.text', { owner: clubLabel(endLoan.ownerId), cost: formatCredits(endLoan.endCostK), left: formatCredits((career?.budgetK ?? 0) - endLoan.endCostK) })
              : t('end-loan.text-free', { owner: clubLabel(endLoan.ownerId) })}
            confirm={t('card.end-loan')} busy={busy} error={endLoanTried && failed ? errorText(failed) : null}
            onConfirm={() => void doEndLoan()} onCancel={() => setEndingLoan(false)}
          />
        </div>
      )}
      {renewing && renewal && (
        <div onClick={(e) => e.stopPropagation()}>
          <TermsSheet
            cloneId={renewal.cloneId} name={renewal.name} demandWageK={renewal.demandWageK} demandYears={renewal.demandYears} negotiation={null}
            renewsUntil={row?.contractEnd ?? null} row={row} over onClose={() => setRenewing(false)}
          />
        </div>
      )}
    </div>
  )
}
