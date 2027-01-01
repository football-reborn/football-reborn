// The decisions block (DEC-19): every decision the engine waits on, each with the actions that answer it on the Home. Every
// decision blocks the pacing actions until answered. An action sends an ordinary command, so the engine's checks apply unchanged; a
// sale takes a second tap (C-PREVENT).
//
// The lineup's problems name their clones, and Fix the lineup opens Squad, whose Back returns to the Home with focus on the block,
// or on the sixth tab when no decision is left. A contract in its last season is no decision; talks open from the player's card.
//
// A negotiation's reply, a renewal's included (DEC-89), shows the deal (DealFacts) and three keys: Walk away, Negotiate, which
// opens the NegotiationDialog or a renewal's terms sheet, and Accept, which names the amount it agrees.
//
// Two or more clubs' bids for one of the user's clones are one decision: each bid's row answers that club alone with Decline,
// Negotiate and Accept, and Decline all stands under the rows. The card's head names no club and no bid (DealFacts' `bids`).
//
// A loan's reply shows its facts, accepts the other side's share and opens the LoanSheet through the NegotiationDialog; loans never
// join the bids' grouping.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { waitsParams } from '../app/offer.ts'
import { useNav } from '../app/screens.ts'
import type { Key } from '../i18n/en.ts'
import { cloneNameText } from '../i18n/names.ts'
import { withShown } from '../i18n/row-label.ts'
import { useClubName } from './club-name.ts'
import { formatMoney, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useDecisionDone } from '../stores/decision-done.ts'
import { useNames } from '../stores/names.ts'
import { useNews } from '../stores/news.ts'
import type { CommandBody, Decision, NegotiationView } from '../worker/protocol.ts'
import { lineWithName } from './CardName.tsx'
import { AcceptRefused, acceptAmount, BidFacts, DealFacts, MARK, Wage, withNode } from './DealFacts.tsx'
import { decisionDone, type DecisionAnswer } from './decision-done.ts'
import { Money } from './Money.tsx'
import { PositionCode } from './PositionCode.tsx'
import { NegotiationDialog } from './NegotiationDialog.tsx'
import { decisionCards, isFeeBid, nextDecisionTarget, type AnsweredDecision } from './next-decision.ts'
import { offerFacts } from './offer-text.ts'
import { ProblemLine } from './ProblemLine.tsx'
import { RetiredManagerKey } from './RetiredManagerKey.tsx'
import { squadProblemText } from './lineup-text.ts'
import { TermsSheet } from './TermsSheet.tsx'


const decisionText = (d: Decision): string => t(`decision.${d.kind}` as Key, { round: 'round' in d ? d.round + 1 : 0 })

function Act({ id, label, run, primary = false, off = false, describedBy }: { id: string; label: ReactNode; run: () => void; primary?: boolean; off?: boolean; describedBy?: string }) {
  const busy = useCareer((s) => s.busy)
  return (
    <button type="button" className={`btn ${primary ? 'btn-primary' : ''}`} data-testid={`btn-${id}`} disabled={busy || off} aria-describedby={describedBy} onClick={run}>
      {label}
    </button>
  )
}

type PurchaseAction = 'buy' | 'wait' | 'drop'
const PURCHASE_ACTIONS: readonly PurchaseAction[] = ['buy', 'wait', 'drop']

function PurchaseRow({ n, choice, onChange }: { n: NegotiationView; choice: PurchaseAction; onChange: (action: PurchaseAction) => void }) {
  const mode = useNames((s) => s.mode)
  const refs = useRef<Partial<Record<PurchaseAction, HTMLButtonElement | null>>>({})
  const name = n.name ? cloneNameText(n.name, mode) : ''
  const row = n.facts?.row
  const fee = n.fee?.agreedK ?? 0
  const wage = n.terms?.offerWageK ?? n.terms?.askWageK ?? n.facts?.demandWageK ?? 0
  const move = (action: PurchaseAction) => {
    onChange(action)
    refs.current[action]?.focus()
  }
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, action: PurchaseAction) => {
    const at = PURCHASE_ACTIONS.indexOf(action)
    let next: PurchaseAction | null = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = PURCHASE_ACTIONS[(at + 1) % PURCHASE_ACTIONS.length]!
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = PURCHASE_ACTIONS[(at + PURCHASE_ACTIONS.length - 1) % PURCHASE_ACTIONS.length]!
    else if (e.key === 'Home') next = PURCHASE_ACTIONS[0]!
    else if (e.key === 'End') next = PURCHASE_ACTIONS[PURCHASE_ACTIONS.length - 1]!
    if (!next) return
    e.preventDefault()
    move(next)
  }
  return (
    <li className="py-1" data-testid="purchase-choice" data-clone={n.cloneId} data-negotiation={n.negotiationId}>
      <p className="m-0">
        {lineWithName((x) => x, n.cloneId, name)}
        {row && <span className="text-muted"> · <PositionCode id={row.mainPosition} /></span>}
        <span className="text-muted"> · <Money k={fee} /> · <Wage wageK={wage} /></span>
      </p>
      <div className="chips mt-1" role="radiogroup" aria-label={t('decision.purchases.choice', { name })}>
        {PURCHASE_ACTIONS.map((action) => (
          <button
            key={action} ref={(el) => { refs.current[action] = el }} type="button" role="radio"
            aria-checked={choice === action} tabIndex={choice === action ? 0 : -1}
            className={`btn chip${choice === action ? ' btn-primary' : ''}`}
            data-testid={`btn-purchase-${action}-${n.negotiationId}`}
            onClick={() => onChange(action)} onKeyDown={(e) => onKeyDown(e, action)}
          >
            {t(`decision.purchases.${action}` as Key)}
          </button>
        ))}
      </div>
    </li>
  )
}

function PurchaseWaitCard({ ids, negotiations, onConfirm }: { ids: number[]; negotiations: NegotiationView[]; onConfirm: (body: CommandBody) => void }) {
  const rows = ids.map((id) => negotiations.find((n) => n.negotiationId === id)).filter((n): n is NegotiationView => n !== undefined)
  const facts = rows.find((n) => n.facts)?.facts
  const budget = facts ? facts.budgetK - facts.committedK : 0
  // the user's own choices; a row he has not touched is bought while the budget covers it, oldest first, else asked to wait
  const [choices, setChoices] = useState<Record<number, PurchaseAction>>({})
  const first: Record<number, PurchaseAction> = {}
  let covered = 0
  for (const n of rows) {
    const fee = n.fee?.agreedK ?? 0, fits = covered + fee <= budget
    first[n.negotiationId] = fits ? 'buy' : 'wait'
    if (fits) covered += fee
  }
  const choiceOf = (id: number): PurchaseAction => choices[id] ?? first[id] ?? 'wait'
  if (!facts || rows.length < ids.length) return null   // Home's talks are still loading
  const total = rows.reduce((sum, n) => (choiceOf(n.negotiationId) === 'buy' ? sum + (n.fee?.agreedK ?? 0) : sum), 0)
  const over = total > budget
  const anyWait = rows.some((n) => choiceOf(n.negotiationId) === 'wait')
  const totalId = `purchase-total-${ids.join('-')}`
  const buy = rows.filter((n) => choiceOf(n.negotiationId) === 'buy').map((n) => n.negotiationId)
  const wait = rows.filter((n) => choiceOf(n.negotiationId) === 'wait').map((n) => n.negotiationId)
  return (
    <li tabIndex={-1} data-testid="decision" data-kind="purchases-over-budget" data-budget={budget}>
      <p className="m-0">{withNode(t('decision.purchases-over-budget', { budget: MARK }), <Money k={budget} />)}</p>
      <ul className="m-0 mt-2 list-none p-0" aria-label={t('decision.purchases.region')}>
        {rows.map((n) => (
          <PurchaseRow
            key={n.negotiationId} n={n} choice={choiceOf(n.negotiationId)}
            onChange={(action) => setChoices((old) => ({ ...old, [n.negotiationId]: action }))}
          />
        ))}
      </ul>
      <p id={totalId} className={`m-0 mt-2${over ? ' font-semibold text-danger' : ''}`} data-testid="purchase-total">
        {withNode(t('decision.purchases.total', { spent: MARK, budget: MARK }), <Money k={total} />, <Money k={budget} />)}
      </p>
      {anyWait && <p className="m-0 mt-1 text-muted" data-testid="purchase-note">{t('decision.purchases.note')}</p>}
      <div className="mt-2 flex justify-end">
        <Act
          id="purchases-confirm" label={t('decision.purchases.confirm')} primary off={over} describedBy={over ? totalId : undefined}
          run={() => onConfirm({ type: 'settle-purchases', buy, wait })}
        />
      </div>
    </li>
  )
}

/** Set by a link that leaves the Home (Fix the lineup, a job offer's club); the Home's next mount moves the focus back to the block. */
export const returnFocus = { pending: false }

export function DecisionsBlock({ negotiations }: { negotiations: NegotiationView[] }) {
  const { career, squad, command } = useCareer()
  const club = useClubName()
  const mode = useNames((s) => s.mode)
  const [selling, setSelling] = useState<number | null>(null)
  // the clone picked for the Accord's sale, waiting for the second tap
  const [forced, setForced] = useState<number | null>(null)
  // the personal-terms sheet: an open renewal's negotiation
  const [talks, setTalks] = useState<{ cloneId: number; negotiationId: number } | null>(null)
  // a transfer's talks in the NegotiationDialog
  const [deal, setDeal] = useState<number | null>(null)
  // the answered card's clone and index, waiting for the new decisions to render; and the card of the open sheet
  const [pending, setPending] = useState<AnsweredDecision | null>(null)
  const sheetAt = useRef<{ negotiationId: number; cloneId: number; index: number; version: number } | null>(null)
  const decisionList = useRef<HTMLUListElement>(null)
  const newsVersion = useNews((s) => s.version)
  const cards = decisionCards(career?.decisions ?? [], negotiations)
  const cardAt = new Map(cards.map((card, i) => [card.decisionIndex, i]))
  const block = useRef<HTMLElement>(null)
  const count = career?.decisions.length ?? 0
  useEffect(() => {
    if (!returnFocus.pending || !career) return
    returnFocus.pending = false
    if (block.current) block.current.focus()
    else document.querySelector<HTMLElement>('[data-testid="tab-continue"]')?.focus()
  }, [career])
  // once the new decisions and their talks are rendered, bring the target card into view
  useEffect(() => {
    if (!pending || !career || newsVersion !== career.version) return
    const target = nextDecisionTarget(cards, pending)
    setPending(null)
    if (target === null) return
    const el = decisionList.current?.children[target] as HTMLElement | undefined
    if (!el) return
    const r = el.getBoundingClientRect()
    const foot = document.querySelector('[data-screen-foot]')?.getBoundingClientRect().top ?? window.innerHeight
    // the line of what the answer did sticks to the top of the screen (.decision-done), so the card stands under it
    const line = document.querySelector('[data-testid="decision-done"]')?.getBoundingClientRect().height ?? 0
    const top = line > 0 ? line + 16 : 0
    if (!(r.top >= top && r.bottom <= foot)) window.scrollTo({ top: window.scrollY + r.top - Math.max(top, 12), behavior: 'auto' })
    if (document.activeElement === document.body) el.focus({ preventScroll: true })
  }, [pending, career?.version, newsVersion])
  // a sheet's answer is one that changed the career and left its negotiation no longer waiting for the user
  const closeSheet = (clear: () => void) => {
    const at = sheetAt.current
    sheetAt.current = null
    if (at) {
      const c = useCareer.getState().career
      const stillWaiting = c?.decisions.some((d) => d.kind === 'negotiation-reply' && d.negotiationId === at.negotiationId) ?? false
      if (c && c.version !== at.version && !stillWaiting) setPending({ cloneId: at.cloneId, index: at.index })
    }
    clear()
  }
  const closeTalks = () => closeSheet(() => setTalks(null))
  const closeDeal = () => closeSheet(() => setDeal(null))
  const talking = talks && negotiations.find((n) => n.negotiationId === talks.negotiationId && n.status === 'open')
  // the negotiation is gone (an offer sent, a walk-away, a refusal): the sheet closes
  useEffect(() => { if (talks && !talking) closeTalks() }, [talks, talking])
  const dealing = deal === null ? null : negotiations.find((n) => n.negotiationId === deal && n.status === 'open') ?? null
  useEffect(() => { if (deal !== null && !dealing) closeDeal() }, [deal, dealing])
  if (!career || count === 0) return null
  const openTalks = (cloneId: number, negotiationId: number, index: number) => {
    sheetAt.current = { negotiationId, cloneId, index, version: career.version }
    setTalks({ cloneId, negotiationId })
  }
  const openDeal = (cloneId: number, negotiationId: number, index: number) => {
    sheetAt.current = { negotiationId, cloneId, index, version: career.version }
    setDeal(negotiationId)
  }
  const left = career.decisions.flatMap((d) => (d.kind === 'lineup-invalid' ? d.left ?? [] : []))
  const nameOf = (cloneId: number) => squad?.rows.find((r) => r.cloneId === cloneId)?.name ?? left.find((l) => l.cloneId === cloneId)?.name ?? null
  const send = (body: CommandBody) => void command(body)
  // a negotiation answer leaves the line of what it did where the card was; the next command takes it away
  const answerCommand = async (body: CommandBody, answer: DecisionAnswer, n: NegotiationView | null, target?: AnsweredDecision): Promise<boolean> => {
    if (!(await command(body))) return false
    const now = useCareer.getState()
    if (!now.career) return true
    const text = decisionDone(now.events, answer, n, now.career.userClubId, (name) => (name ? cloneNameText(name, mode) : ''), club, formatMoney)
    useDecisionDone.getState().set(text, now.career.version)
    if (target) setPending(target)
    return true
  }
  const short = career.decisions.some((d) => d.kind === 'squad-short')
  // the fee bids waiting for the user on each of his clones, the best first, ties to the earlier bid
  const bids = new Map<number, NegotiationView[]>()
  for (const d of career.decisions) {
    if (d.kind !== 'negotiation-reply') continue
    const n = negotiations.find((x) => x.negotiationId === d.negotiationId)
    if (!n || !isFeeBid(n)) continue
    const list = bids.get(n.cloneId) ?? []
    list.push(n)
    bids.set(n.cloneId, list)
  }
  for (const list of bids.values()) list.sort((a, b) => b.fee!.offerK - a.fee!.offerK || a.negotiationId - b.negotiationId)
  const grouped = new Set<number>()
  const declineAll = async (group: NegotiationView[], target: AnsweredDecision) => {
    setSelling(null)
    let answered = false
    for (const b of group) if (await answerCommand({ type: 'walk-away', negotiationId: b.negotiationId }, 'decline-all', b)) answered = true
    if (answered) setPending(target)
  }
  return (
    <section ref={block} tabIndex={-1} className="panel panel-need m-0" role="region" aria-label={t('decisions.region', { count })} data-testid="decisions-block">
      <h2 className="t-label m-0 mb-2 text-muted">{t('decisions.title')}</h2>
      <ul ref={decisionList} className="decision-list m-0 flex list-none flex-col gap-3 p-0" data-testid="home-decision-list">
        {career.decisions.map((d, i) => {
          const cardIndex = cardAt.get(i)
          const key = cardIndex === undefined ? `${d.kind}-${i}` : cards[cardIndex].key
          switch (d.kind) {
            case 'lineup-invalid':
              return (
                <li key={key} tabIndex={-1} data-testid="decision" data-kind={d.kind}>
                  {decisionText(d)}
                  <ul className="m-0 list-none p-0">
                    {d.problems.map((p, j) => <li key={j} data-testid="home-lineup-problem" data-code={p.code}><ProblemLine p={p} nameOf={nameOf} /></li>)}
                  </ul>
                  {!short && (
                    <div className="mt-2 flex flex-wrap justify-end gap-2">
                      <button type="button" className="btn" data-testid="btn-fix-lineup" onClick={() => { returnFocus.pending = true; useNav.getState().push({ name: 'squad' }) }}>{t('home.lineup-fix')}</button>
                      <Act id="auto-lineup" label={t('decisions.auto-lineup')} primary run={() => send({ type: 'auto-pick-lineup', rotation: false })} />
                    </div>
                  )}
                </li>
              )
            case 'squad-short':
              return (
                <li key={key} tabIndex={-1} data-testid="decision" data-kind={d.kind}>
                  {decisionText(d)}
                  <div className="mt-2 flex justify-end"><Act id="auto-sign" label={t('home.auto-sign', { role: t(`role.${d.role}` as Key), count: d.short })} primary run={() => send({ type: 'auto-sign-emergency' })} /></div>
                </li>
              )
            case 'job-offer': {
              const offer = career.offers.find((o) => o.offerId === d.offerId)
              return (
                <li key={key} tabIndex={-1} data-testid="decision" data-kind={d.kind} data-club={offer?.clubId} data-bench={offer?.bench ? 'true' : undefined}>
                  {offer ? withNode(t(offer.bench ? 'decisions.offer-bench' : 'decisions.offer', { club: MARK }), (
                    <button
                      type="button" className="btn-text name-link -ml-1" data-testid={`btn-offer-club-${offer.clubId}`}
                      aria-label={t('league.open-squad', { club: club(offer.clubId) })} onClick={() => { returnFocus.pending = true; useNav.getState().push({ name: 'squad', clubId: offer.clubId }) }}
                    >{club(offer.clubId)}</button>
                  )) : decisionText(d)}
                  {offer && <p className="m-0 text-muted wrap-anywhere" data-testid="offer-facts" data-stars={offer.squadStars}>{offerFacts(offer)}</p>}
                  <div className="mt-2 flex flex-wrap justify-end gap-2">
                    <Act id={`decline-offer-${d.offerId}`} label={t('decisions.decline-offer')} run={() => send({ type: 'decline-offer', offerId: d.offerId })} />
                    <Act id={`accept-offer-${d.offerId}`} label={t('decisions.accept-offer')} primary run={() => send({ type: 'accept-offer', offerId: d.offerId })} />
                  </div>
                </li>
              )
            }
            case 'negotiation-reply': {
              // the deal's facts, then Walk away, Negotiate and Accept with the amount it agrees; a sale takes a second tap
              const n = negotiations.find((x) => x.negotiationId === d.negotiationId)
              const group = n ? bids.get(n.cloneId) ?? [] : []
              if (n && group.length > 1) {
                if (grouped.has(n.cloneId)) return null
                grouped.add(n.cloneId)
                const best = group[0]
                const at = cardIndex!
                return (
                  <li key={key} tabIndex={-1} data-testid="decision" data-kind="bids" data-clone={n.cloneId} data-count={group.length} data-side="seller">
                    <DealFacts n={best} bids={group} />
                    <ul className="bid-list m-0 mt-2 list-none p-0" aria-label={t('deal.bids-title', { name: best.name ? cloneNameText(best.name, mode) : '' })} data-testid="bid-list">
                      {group.map((b) => {
                        const confirming = selling === b.negotiationId
                        return (
                          <li key={b.negotiationId} className="bid-row" data-testid="bid-row" data-negotiation={b.negotiationId} data-club={b.buyerId} data-k={b.fee!.offerK}>
                            <div className="bid-club">
                              <p className="m-0 font-semibold" data-testid="bid-club">{t('deal.bid-row', { club: club(b.buyerId) })} <Money k={b.fee!.offerK} /></p>
                              <BidFacts n={b} bids={group} />
                            </div>
                            <div className="deal-keys bid-keys">
                              <Act id={`walk-away-${b.negotiationId}`} label={t('decisions.decline-bid')} run={() => { setSelling(null); void answerCommand({ type: 'walk-away', negotiationId: b.negotiationId }, 'walk-away', b, { cloneId: b.cloneId, index: at }) }} />
                              <Act id={`negotiate-n-${b.negotiationId}`} label={t('decisions.negotiate')} run={() => { setSelling(null); openDeal(b.cloneId, b.negotiationId, at) }} />
                              <Act
                                id={`accept-${b.negotiationId}`} primary
                                label={withNode(t(confirming ? 'decisions.confirm-sale-amount' : 'decisions.accept-amount', { amount: MARK }), <Money k={b.fee!.offerK} />)}
                                run={() => { if (!confirming) setSelling(b.negotiationId); else { setSelling(null); void answerCommand({ type: 'accept', negotiationId: b.negotiationId }, 'accept', b, { cloneId: b.cloneId, index: at }) } }}
                              />
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                    <div className="deal-keys mt-2">
                      <Act id={`decline-all-${n.cloneId}`} label={t('deal.decline-all')} run={() => void declineAll(group, { cloneId: n.cloneId, index: at })} />
                    </div>
                  </li>
                )
              }
              const sale = n?.side === 'seller'
              const confirming = selling === d.negotiationId
              const amount = n ? acceptAmount(n) : null
              // a loan accepts the other side's share; as the owner the first tap confirms the loan
              const loanShare = n?.kind === 'loan' ? (sale ? n.loan?.offer : n.loan?.counter) ?? null : null
              const accept = n?.kind === 'loan'
                ? t(sale ? (confirming ? 'decisions.confirm-loan' : 'loan.accept-out') : 'loan.accept-in', { share: loanShare ?? 0 })
                : amount === null ? t(sale && confirming ? 'decisions.confirm-sale' : 'decisions.accept')
                  : withNode(t(sale && confirming ? 'decisions.confirm-sale-amount' : 'decisions.accept-amount', { amount: MARK }), amount)
              const renewal = n?.kind === 'renewal' && n.stage === 'terms' && n.terms !== null
              const at = cardIndex!
              return (
                <li
                  key={key} tabIndex={-1} data-testid="decision" data-kind={d.kind} data-negotiation={d.negotiationId} data-clone={n?.cloneId} data-side={n?.side}
                  data-deal={n?.kind} data-ask={renewal ? n.terms!.askWageK : undefined}
                >
                  {n?.facts ? <DealFacts n={n} /> : decisionText(d)}
                  <div className="deal-keys mt-2">
                    <Act id={`walk-away-${d.negotiationId}`} label={t(sale ? 'decisions.decline-bid' : 'decisions.walk-away')} run={() => { setSelling(null); void answerCommand({ type: 'walk-away', negotiationId: d.negotiationId }, 'walk-away', n ?? null, { cloneId: n?.cloneId ?? null, index: at }) }} />
                    {n && <Act id={`negotiate-n-${d.negotiationId}`} label={t('decisions.negotiate')} run={() => {
                      setSelling(null)
                      if (renewal) openTalks(n.cloneId, n.negotiationId, at)
                      else openDeal(n.cloneId, d.negotiationId, at)
                    }} />}
                    {/* an Accept the engine's command check refuses is disabled, the line under the keys saying why */}
                    <Act
                      id={`accept-${d.negotiationId}`} primary label={accept} off={!!n?.facts?.acceptRefused}
                      describedBy={n?.facts?.acceptRefused ? `accept-refused-${d.negotiationId}` : undefined}
                      run={() => { if (sale && !confirming) setSelling(d.negotiationId); else { setSelling(null); void answerCommand({ type: 'accept', negotiationId: d.negotiationId }, 'accept', n ?? null, { cloneId: n?.cloneId ?? null, index: at }) } }}
                    />
                  </div>
                  {n && <AcceptRefused n={n} id={`accept-refused-${d.negotiationId}`} />}
                </li>
              )
            }
            case 'purchases-over-budget':
              return <PurchaseWaitCard key={key} ids={d.negotiationIds} negotiations={negotiations} onConfirm={send} />
            case 'wait-request': {
              const n = negotiations.find((x) => x.negotiationId === d.negotiationId)
              const fee = n?.fee?.agreedK ?? n?.fee?.offerK ?? 0
              const until = n?.waits ? waitsParams(n.waits).until : ''
              const name = n?.name ? cloneNameText(n.name, mode) : ''
              const clubName = n ? club(n.buyerId) : ''
              return (
                <li key={key} tabIndex={-1} data-testid="decision" data-kind={d.kind} data-negotiation={d.negotiationId}>
                  <p className="m-0">{withNode(t('decision.wait-request', { club: clubName, fee: MARK, name, until }), <Money k={fee} />)}</p>
                  <div className="deal-keys mt-2">
                    <Act id={`wait-no-${d.negotiationId}`} label={t('decision.wait-request.no')} run={() => send({ type: 'answer-wait', negotiationId: d.negotiationId, yes: false })} />
                    <Act id={`wait-yes-${d.negotiationId}`} label={t('decision.wait-request.yes')} primary run={() => send({ type: 'answer-wait', negotiationId: d.negotiationId, yes: true })} />
                  </div>
                </li>
              )
            }
            case 'draft-pick':
              return (
                <li key={key} tabIndex={-1} data-testid="decision" data-kind={d.kind}>
                  {decisionText(d)}
                  <div className="mt-2 flex flex-wrap justify-end gap-2">
                    <Act id="auto-complete-draft" label={t('decisions.auto-complete')} run={() => send({ type: 'auto-complete-draft' })} />
                    <Act id="auto-draft" label={t('decisions.auto-draft')} primary run={() => send({ type: 'auto-draft-pick' })} />
                  </div>
                </li>
              )
            case 'youth-pick':
              return (
                <li key={key} tabIndex={-1} data-testid="decision" data-kind={d.kind}>
                  {decisionText(d)}
                  <div className="mt-2 flex flex-wrap justify-end gap-2">
                    <button type="button" className="btn" data-testid="btn-open-youth-draft" onClick={() => useNav.getState().push({ name: 'youth-draft' })}>{t('youth.open')}</button>
                    <Act id="auto-youth" label={t('decisions.auto-youth')} primary run={() => send({ type: 'auto-draft-youth' })} />
                  </div>
                </li>
              )
            case 'sale-order':   // WM-241: the user picks the clone the Accord sells; the pick takes a second tap (C-PREVENT)
              return (
                <li key={key} tabIndex={-1} data-testid="decision" data-kind={d.kind}>
                  {t('decision.sale-order', { matchdays: t('news.n-matchdays', { count: d.matchdaysLeft }) })}
                  <ul className="m-0 mt-2 list-none p-0" aria-label={t('decision.sale-order.region')}>
                    {d.cloneIds.map((id) => {
                      const row = squad?.rows.find((r) => r.cloneId === id)
                      const name = row ? cloneNameText(row.name, mode) : ''
                      return (
                        <li key={id} className="flex items-center justify-between gap-2 py-1" data-testid="sale-candidate" data-clone={id}>
                          <span className="min-w-0 truncate">
                            {lineWithName((x) => x, id, name)}
                            {row && <span className="text-muted"> · <PositionCode id={row.mainPosition} /> · <Money k={row.marketValueK} /></span>}
                          </span>
                          <Act
                            id={`forced-sale-${id}`} primary={forced === id}
                            label={t(forced === id ? 'decision.sale-order.confirm' : 'decision.sale-order.choose')}
                            run={() => { if (forced !== id) setForced(id); else { setForced(null); send({ type: 'choose-forced-sale', cloneId: id }) } }}
                          />
                        </li>
                      )
                    })}
                  </ul>
                </li>
              )
            case 'squad-illegal':
              return (
                <li key={key} tabIndex={-1} data-testid="decision" data-kind={d.kind}>
                  {decisionText(d)}
                  <ul className="m-0 list-none p-0">
                    {d.problems.map((p, j) => <li key={j} data-testid="home-squad-problem" data-code={p.code}>{squadProblemText(p)}</li>)}
                  </ul>
                </li>
              )
            case 'choose-coach': {   // WM-233: the user's manager retired; Choose opens page 150 for the next. His name is a key to his Almanac page
              const gone = career.manager?.retired ? career.manager.name : null
              return (
                <li key={key} tabIndex={-1} data-testid="decision" data-kind={d.kind}>
                  {gone ? withNode(t('decision.choose-coach.retired', { name: MARK }), <RetiredManagerKey name={gone} />) : decisionText(d)}
                  <div className="mt-2 flex flex-wrap justify-end gap-2">
                    <button type="button" className="btn btn-primary" data-testid="btn-choose-next-coach" aria-label={withShown(t('decisions.choose-coach'), t('decision.choose-coach'))} onClick={() => useNav.getState().push({ name: 'coach', next: true })}>{t('decisions.choose-coach')}</button>
                  </div>
                </li>
              )
            }
            default: {   // every kind has its case; a kind a later engine adds shows its line
              const other = d as Decision
              return <li key={key} tabIndex={-1} data-testid="decision" data-kind={other.kind}>{decisionText(other)}</li>
            }
          }
        })}
      </ul>
      {talks && talking && <TermsSheet
        cloneId={talking.cloneId} name={talking.name} demandWageK={talking.terms!.demandWageK} demandYears={talking.terms!.demandYears}
        negotiation={talking} onClose={closeTalks}
      />}
      {dealing && <NegotiationDialog cloneId={dealing.cloneId} name={dealing.name} marketValueK={null} negotiation={dealing} counterOnly onClose={closeDeal} />}
    </section>
  )
}
