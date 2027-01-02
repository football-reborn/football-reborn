// TermsSheet (DEC-89, WM-97): the personal terms of a renewal, a purchase once its fee is agreed, a free agent's signing or a
// pre-contract. It shows the clone's contract now, his demand, the user's last offer and the clone's last counter, a wage a season typed in k or
// stepped by max(1, round(2% of the demand)) k a matchday, and the length from 1 to 5 years; the demand and the
// wage field stay as they are whatever length is chosen, which weighs in his answer (WM-97). Offer, Counter, Accept and the walk-away send ordinary commands,
// so a rejection's copy shows on the sheet; Offer and Counter carry what they send in `data-k` and `data-years`.
//
// WM-99: on the user's turn the walk-away key reads End talks; on the other side's turn the sheet shows the waiting line, Back and
// Withdraw offer, with no wage, length, Counter or Accept. On a sale the terms are the buying club's and the clone's: the sheet
// names the club's last offer and says the user waits for them. A deal that waits for the seller's replacement offers only Back,
// with the role and the end that closes it.
//
// WM-98: a renewal starts at once and may not end before the season the contract ends in: the shorter lengths are disabled, and a
// line says so. WM-245: on a matchday a purchase and a free agent's signing say when the clone joins. WM-253: a pre-contract
// (`preContract`) says that no fee is paid and that he joins at the start of next season.
//
// Drawn on the body, so the clipped panel it opens from and the sticky tab bar stay under it, and above the player's card when
// opened from it (`over`); the clone's name opens his card over the sheet, which keeps its figures. Also the offer sheet's Free in
// summer tab panel, with no backdrop or portal of its own.
import { useEffect, useRef, useState } from 'react'

import type { Key } from '../i18n/en.ts'
import { cloneNameText } from '../i18n/names.ts'
import { DealFrame } from './DealFrame.tsx'
import { useClubName } from './club-name.ts'
import { contractEnd, formatCredits, t } from '../i18n/t.ts'
import { answerMoment, inSeason, marketSquadFull, signingJoins, waitsParams } from '../app/offer.ts'
import { useNav } from '../app/screens.ts'
import { useCareer } from '../stores/career.ts'
import { useMarket } from '../stores/market.ts'
import { useNames } from '../stores/names.ts'
import { CONTRACT_YEARS, WAGE_K, type CloneId, type CloneNameView, type CloneRowView, type NegotiationView } from '../worker/protocol.ts'
import { lineWithName } from './CardName.tsx'
import { ContractEndText } from './ContractEndText.tsx'
import { AcceptRefused, DealFacts, talksTitle } from './DealFacts.tsx'
import { errorText } from './ErrorPanel.tsx'
import { NextSeasonNote } from './NextSeasonNote.tsx'
import { matchdayK, openingWageK, seasonK, wageStep, wageText } from './wage.ts'

const YEARS = Array.from({ length: CONTRACT_YEARS.max - CONTRACT_YEARS.min + 1 }, (_, i) => CONTRACT_YEARS.min + i)

export interface TermsSheetProps {
  cloneId: number
  name: CloneNameView | null
  demandWageK: number
  demandYears: number
  /** The open negotiation on these terms, when there is one; without it Offer opens one. */
  negotiation: NegotiationView | null
  /** opened from the player's card, so drawn above it. */
  over?: boolean
  /** a renewal opened from the card, the last season of the contract it extends; an open renewal reads its facts' row. */
  renewsUntil?: number | null
  /** with no negotiation open, the clone's row, for the contract he has now; an open negotiation reads its facts' row. */
  row?: Pick<CloneRowView, 'wageK' | 'contractEnd'> | null
  /** with no negotiation open, Offer opens a pre-contract (WM-253) rather than a free agent's signing or a renewal. */
  preContract?: boolean
  /** WM-245: with no negotiation open, Offer opens a free agent's signing (WM-96). */
  freeAgent?: boolean
  onClose: () => void
  /** drawn as the offer sheet's Free in summer tab panel. */
  panel?: boolean
  /** the panel is not the selected tab, so hidden and inert. */
  hidden?: boolean
  /** WM-253: the pre-contract is barred now, and why; the panel holds only the refusal and Back. */
  refusal?: { code: string; text: string } | null
}

export function TermsSheet({ cloneId, name, demandWageK, demandYears, negotiation, over = false, renewsUntil = null, row = null, preContract = false, freeAgent = false, onClose, panel = false, hidden = false, refusal = null }: TermsSheetProps) {
  const mode = useNames((s) => s.mode)
  const { busy, error, command } = useCareer()
  const push = useNav((n) => n.push)
  const counters = useMarket((s) => s.view?.counters ?? null)
  const clubName = useClubName()
  const seller = clubName(negotiation?.sellerId)
  const buyer = clubName(negotiation?.buyerId)
  const waits = negotiation?.waits ?? null
  // WM-245: a purchase or a free agent's signing agreed on a matchday or cup day moves the clone on the next window's first day
  const career = useCareer.getState().career
  const phase = career?.phase
  const joins = career && (negotiation?.kind === 'purchase'
    || (negotiation === null && freeAgent && !preContract)
    || (negotiation?.status === 'open' && negotiation.kind === 'free-agent'))
    ? signingJoins(career.phase, career.season) : null
  // a deal for a clone who moved this season moves him next summer
  const next = negotiation?.nextSeason === true
  // WM-41: an offer that joins next season needs no free place today, so the full-squad line does not show for it
  const joinsNext = preContract || negotiation?.kind === 'pre-contract' || next || (joins !== null && career != null && joins.season > career.season)
  const squadFull = negotiation
    ? (negotiation.kind !== 'renewal' && negotiation.facts?.squadFull === true && !negotiation.waits && !joinsNext)
    : renewsUntil === null && !joinsNext && marketSquadFull(counters)   // a renewal takes no place
  const terms = negotiation?.terms ?? null
  // the terms wait for the user, the buyer: a purchase's fee agreed with no offer yet, or the clone's counter
  const mine = negotiation !== null && negotiation.status === 'open' && negotiation.stage === 'terms' && negotiation.side === 'buyer'
    && negotiation.turn === 'buyer' && terms !== null
  // the user sells; the terms are the buying club's and the clone's
  const sale = negotiation?.side === 'seller'
  // the user's offer waits for the other side's answer (the clone's, or a purchase's buying club's first wage offer)
  const waiting = negotiation !== null && negotiation.status === 'open' && !mine && !waits && !sale
  // the clone has countered: his ask waits for the user's answer
  const countered = mine && terms.offerWageK !== null
  // his ask is shown once it differs from his demand: after his counter, or on the deadline day (WM-91)
  const asks = mine && (countered || terms.askWageK !== terms.demandWageK)
  // a renewal before the contract's last season ends in that season or later, so its length is at least the seasons to that one
  const now = useCareer.getState().career?.season ?? null
  const until = negotiation ? (negotiation.kind === 'renewal' ? negotiation.facts?.row.contractEnd ?? null : null) : renewsUntil
  const early = until !== null && now !== null && until > now
  // the contract he has now, beside his demand; a sale's head already gives his wage (DealFacts)
  const held = sale ? null : negotiation ? negotiation.facts?.row ?? null : row
  const minYears = early ? Math.max(CONTRACT_YEARS.min, until - now) : CONTRACT_YEARS.min
  const initYears = Math.max(terms?.offerYears ?? demandYears, minYears)
  const [season, setSeason] = useState(() => seasonK(openingWageK(terms, asks, demandWageK)))
  const [years, setYears] = useState(() => initYears)
  const [sent, setSent] = useState(false)
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (!panel) back.current?.focus() }, [panel])
  const step = wageStep(demandWageK)
  const wageK = matchdayK(season)
  const send = async (body: Parameters<typeof command>[0], close: boolean) => {
    setSent(true)
    if (await command(body) && close) onClose()
  }
  const rejection = sent && error ? errorText(error) : null
  const who = name ? cloneNameText(name, mode) : ''
  // the other club, which the title names (talksTitle)
  const other = negotiation?.side === 'seller' ? buyer : seller
  const yearsText = (n: number) => t('news.n-years', { count: n })
  // on the cup day the clone answers after the cup match
  // WM-253: a pre-contract's first answer waits for the other clubs, except on the deadline day
  const pre = negotiation ? negotiation.kind === 'pre-contract' : preContract
  const moment = answerMoment(phase)
  const hears = pre && moment !== 'now'
  const waitingKey: Key = hears ? 'terms.answer-pre-contract' : phase?.name === 'cup-day' ? 'terms.waiting-cup-day' : inSeason(phase) ? 'terms.waiting-matchday' : 'terms.waiting'
  const content = (
    <>
        <h2 id="terms-title" className="t-heading m-0 mb-3">{lineWithName((x) => {
          const title = !negotiation && pre ? { key: 'terms.title-pre-contract' as Key, club: '' } : talksTitle(negotiation, 'terms', other)
          return t(title.key, { name: x, club: title.club })
        }, cloneId, who)}</h2>
        {refusal ? (
          <>
            <p className="m-0 mb-3" data-testid="terms-refusal" data-reason={refusal.code}>{refusal.text}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button ref={back} type="button" className="btn btn-back" data-testid="btn-terms-back" onClick={onClose}>{t('app.back')}</button>
            </div>
          </>
        ) : (
          <>
        {negotiation?.facts && <DealFacts n={negotiation} head />}
        {next
          ? <NextSeasonNote testId="terms-next-season" club={negotiation?.side === 'seller' ? other : undefined} loaned={negotiation?.loaned === true} />
          : joins && (
            <p className="m-0 mb-3 font-semibold" data-testid="terms-joins" data-window={joins.window} data-season={joins.season}>
              {t(`fee.${negotiation?.side === 'seller' ? 'leaves' : 'joins'}.${joins.window}` as Key)}
            </p>
          )}
        {pre && <p className="m-0 mb-3" data-testid="terms-pre-contract">{t('terms.pre-contract')}</p>}
        <dl className="contract-facts m-0 mb-3">
          {held !== null && held.wageK !== null && held.contractEnd !== null && <>
            <dt className="t-label text-muted">{t('terms.current')}</dt>
            <dd className="m-0" data-testid="terms-current" data-k={seasonK(held.wageK)} data-until={held.contractEnd}>{wageText(held.wageK)}{' · '}<ContractEndText season={held.contractEnd} /></dd>
          </>}
          <dt className="t-label text-muted">{t('terms.demand')}</dt>
          <dd className="m-0" data-testid="terms-demand" data-k={seasonK(demandWageK)} data-years={demandYears}>{t('terms.wage-for', { wage: wageText(demandWageK), years: yearsText(demandYears) })}</dd>
          {terms?.offerWageK != null && terms.offerYears != null && <>
            <dt className="t-label text-muted">{t(sale ? 'terms.their-offer' : 'terms.your-offer', { club: other })}</dt>
            <dd className="m-0" data-testid="terms-offer" data-k={seasonK(terms.offerWageK)}>{t('terms.wage-for', { wage: wageText(terms.offerWageK), years: yearsText(terms.offerYears) })}</dd>
          </>}
          {asks && <>
            <dt className="t-label text-muted">{t('terms.his-ask')}</dt>
            <dd className="m-0" data-testid="terms-ask" data-k={seasonK(terms.askWageK)}>{wageText(terms.askWageK)}</dd>
          </>}
        </dl>
        {waits && (
          <p className="m-0 mb-3 font-semibold" data-testid="terms-waits" data-role={waits.role} data-window={waits.window ?? 'season'} data-place={waits.place ? 'true' : undefined}>
            {waits.money
              ? t(negotiation!.side === 'seller' ? 'home.money.line-theirs' : 'home.money.line', { name: who, club: negotiation!.side === 'seller' ? buyer : seller, fee: formatCredits(negotiation!.fee?.agreedK ?? 0), until: waitsParams(waits).until })
              : waits.place
              ? negotiation!.side === 'seller'
                ? t('terms.waits-place-theirs', { club: buyer, until: waitsParams(waits).until })
                : t('terms.waits-place', { name: who, until: waitsParams(waits).until })
              : negotiation!.side === 'seller'
                ? t('terms.waits-yours', waitsParams(waits))
                : t('terms.waits', { club: seller, ...waitsParams(waits) })}
          </p>
        )}
        {sale && !waits && <p className="m-0 mb-3" data-testid="terms-waiting-sale">{t('terms.waiting-sale', { club: other })}</p>}
        {waiting && <p className="m-0 mb-2" data-testid="terms-waiting">{t(waitingKey)}</p>}
        {!waits && !sale && !waiting && <>
        <label className="t-label text-muted" htmlFor="terms-wage">{t('terms.wage')}</label>
        <div className="mb-1 mt-1 flex items-center gap-2">
          <button type="button" className="btn" data-testid="btn-terms-less" aria-label={t('terms.wage-less')} disabled={busy} onClick={() => setSeason((s) => Math.max(seasonK(WAGE_K.min), s - step))}>−</button>
          <input
            id="terms-wage" className="field t-data min-w-0 flex-1" data-testid="input-terms-wage" type="number" inputMode="numeric" min={0} step={10}
            value={Number.isFinite(season) ? season : ''} onChange={(e) => setSeason(e.target.value === '' ? 0 : Number(e.target.value))}
          />
          <button type="button" className="btn" data-testid="btn-terms-more" aria-label={t('terms.wage-more')} disabled={busy} onClick={() => setSeason((s) => s + step)}>+</button>
        </div>
        <p className="t-label m-0 mb-1 text-muted" id="terms-years-label">{t('terms.years')}</p>
        <div className="chips mb-3" role="group" aria-labelledby="terms-years-label">
          {YEARS.map((n) => (
            <button key={n} type="button" className="btn chip" data-testid={`btn-terms-years-${n}`} aria-pressed={years === n} aria-label={yearsText(n)}
              disabled={n < minYears} aria-describedby={early ? 'terms-extends' : undefined} onClick={() => setYears(n)}>{n}</button>
          ))}
        </div>
        {early && (
          <p className="t-label m-0 mb-2" id="terms-extends" data-testid="terms-extends" data-until={until ?? ''} data-min={minYears}>{t('terms.extends', { end: contractEnd(until ?? 0) })}</p>
        )}
        <p className="m-0 mb-2 text-muted" data-testid="terms-answer">{t(`terms.answer-${hears ? 'pre-contract' : moment}`)}</p>
        </>}
        <div role="alert" aria-live="assertive" aria-atomic="true" data-testid="terms-alert">
          {rejection && error && <p className="m-0 mb-2 text-danger" data-testid={`terms-rejection-${error.reason}`}>{rejection}</p>}
        </div>
        {squadFull && (
          <p className="m-0 mb-3 font-semibold" data-testid="deal-squad-full">{t('deal.squad-full')}</p>
        )}
        <div className="sheet-foot">
          <div className="flex flex-wrap justify-end gap-2">
            <button ref={back} type="button" className="btn btn-back" data-testid="btn-terms-back" onClick={onClose}>{t('app.back')}</button>
            {negotiation && !waits && !sale && (
              <button type="button" className="btn" data-testid="btn-terms-walk-away" data-kind={mine ? 'end' : 'withdraw'} disabled={busy}
                onClick={() => void send({ type: 'walk-away', negotiationId: negotiation.negotiationId }, true)}>{t(mine ? 'terms.walk-away' : 'terms.withdraw')}</button>
            )}
            {waits?.place && negotiation?.side === 'buyer' && (
              <>
                <button type="button" className="btn" data-testid="btn-terms-walk-away" data-kind="withdraw" disabled={busy}
                  onClick={() => void send({ type: 'walk-away', negotiationId: negotiation.negotiationId }, true)}>{t('terms.withdraw-deal')}</button>
                <button type="button" className="btn" data-testid="btn-terms-to-squad" disabled={busy}
                  onClick={() => { onClose(); push({ name: 'squad' }) }}>{t('terms.to-squad')}</button>
              </>
            )}
            {mine && !waits && (
              <button type="button" className="btn" data-testid="btn-terms-accept" disabled={busy || !!negotiation.facts?.acceptRefused}
                aria-describedby={negotiation.facts?.acceptRefused ? 'terms-accept-refused' : undefined}
                onClick={() => void send({ type: 'accept', negotiationId: negotiation.negotiationId }, true)}>
                {t('terms.accept', { terms: t('terms.wage-for', { wage: wageText(terms.askWageK), years: yearsText(terms.offerYears ?? terms.demandYears) }) })}
              </button>
            )}
            {waits || sale || waiting ? null : negotiation
              ? <button type="button" className="btn btn-primary" data-testid="btn-terms-counter" data-k={seasonK(wageK)} data-years={years} disabled={busy || !mine || years < minYears}
                  onClick={() => void send({ type: 'counter', negotiationId: negotiation.negotiationId, wageK, years }, true)}>{t(terms?.offerWageK != null ? 'terms.counter' : 'terms.offer')}</button>
              : <button type="button" className="btn btn-primary" data-testid="btn-terms-offer" data-k={seasonK(wageK)} data-years={years} disabled={busy || years < minYears}
                  onClick={() => void send({ type: 'open-negotiation', cloneId: cloneId as CloneId, wageK, years, ...(preContract ? { preContract: true } : {}) }, true)}>{t('terms.offer')}</button>}
          </div>
          {/* why the engine refuses the Accept, under the keys */}
          {mine && (
            <AcceptRefused n={negotiation} id="terms-accept-refused" testId="terms-accept-refused"
              onAskWait={() => void send({ type: 'accept', negotiationId: negotiation.negotiationId, wait: true }, true)} />
          )}
        </div>
          </>
        )}
    </>
  )
  return (
    <DealFrame
      tab="free" titleId="terms-title" testId="terms-sheet" panel={panel} hidden={hidden} refusal={refusal !== null} over={over} onClose={onClose}
      data={{ 'data-clone': cloneId, 'data-negotiation': negotiation?.negotiationId ?? '', 'data-countered': countered ? 'true' : 'false', 'data-turn': mine ? 'user' : 'other' }}
    >
      {content}
    </DealFrame>
  )
}
