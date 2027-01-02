// DealFacts: what a decision on a transfer, a signing, a renewal or a loan needs, read from the negotiation's facts
// (NegotiationFactsView) and the career's phase. The direction of the deal; the clone (position, age and the five categories; for
// the user's own clone his slot in the eleven and who covers it); the money (the stage, the other side's latest move, the user's
// last offer, the market value, the wage, the budget now and after, the wages after); the deadline, on the last window day.
//
// On Home's decisions block it shows all of it. At the head of the NegotiationDialog and the terms sheet (`head`) it leaves out the
// first line, which their title says (`talksTitle`), and the moves those sheets list under it.
//
// On Home's card of several bids for one clone (`bids`) the head counts the clubs, and a fact that differs between the bids is said
// on each bid's row (`BidFacts`), one they share once in the head.
//
// WM-245: on a matchday a purchase, a sale and a free agent's signing on Home's block say that a deal agreed now takes effect on
// the first day of the next window. An Accept the engine's command check refuses (the facts' `acceptRefused`) is disabled, and
// `AcceptRefused` says why under the keys. A loan's facts are its direction, the two sides' shares of his wage, the user's part a
// season and the wages after, with no fee and no budget after.
import { Fragment, type ReactNode } from 'react'

import { inSeason, nextWindow, talksLine } from '../app/offer.ts'
import type { Key } from '../i18n/en.ts'
import { cloneNameText } from '../i18n/names.ts'
import { useClubName } from './club-name.ts'
import { formatMoney, positionCode, positionName, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { WINDOW_DAYS, type NegotiationView } from '../worker/protocol.ts'
import { lineWithName } from './CardName.tsx'
import { lineWithKeys } from './NameKey.tsx'
import { Money } from './Money.tsx'
import { NextSeasonNote } from './NextSeasonNote.tsx'
import { PositionCode, ReadAs } from './PositionCode.tsx'
import { CatValue } from './Stars.tsx'
import { seasonK } from './wage.ts'

export const MARK = '\u0000'
/** A catalogue line with `nodes` in place of its placeholders filled with MARK, in the order the line writes them. */
export function withNode(line: string, ...nodes: ReactNode[]): ReactNode {
  return <>{line.split(MARK).map((part, i) => <Fragment key={i}>{part}{nodes[i]}</Fragment>)}</>
}

/** A wage of `wageK` k a matchday a season, with the credits glyph: `684k a season`. */
export const Wage = ({ wageK }: { wageK: number }) => <><Money k={seasonK(wageK)} /> {t('money.a-season')}</>

/** The other side's last fee: the seller's counter when the user buys, the bid when he sells. */
const theirFee = (n: NegotiationView): number | null => (n.side === 'seller' ? n.fee?.offerK ?? null : n.fee?.counterK ?? null)

/** The user's last fee: his ask when he sells, his offer when he buys; none in the personal terms. */
const myFee = (n: NegotiationView): number | null => (n.stage === 'terms' ? null : n.side === 'seller' ? n.fee?.counterK ?? null : n.fee?.offerK ?? null)

/** the other side's last share of a loan: the club's offer when the user sells, the owner's counter when he buys. */
const theirLoanShare = (n: NegotiationView): number | null => (n.side === 'seller' ? n.loan?.offer ?? null : n.loan?.counter ?? null)

/** the user's last share of a loan: his ask when he sells, his offer when he buys. */
const myLoanShare = (n: NegotiationView): number | null => (n.side === 'seller' ? n.loan?.counter ?? null : n.loan?.offer ?? null)

/** The transfer budget after the deal: the fee agreed, else the other side's last move, else the user's offer, in or out. */
export function budgetAfterOf(n: NegotiationView): number {
  const fee = n.kind === 'purchase' && n.fee ? n.fee.agreedK ?? theirFee(n) ?? n.fee.offerK : 0
  return (n.facts?.budgetK ?? 0) + (n.side === 'seller' ? fee : -fee)
}

/** The deadline day's answers left in these talks, in words. */
const answersLeft = (count: number): string => (count === 0 ? t('deal.no-answers-left') : count === 1 ? t('deal.answer-left') : t('deal.answers-left', { count }))

/**
 * the facts of a card of several bids that read differently between the bids, each said on the bids' rows and not in the head;
 * amounts compare as they are written, so two budgets that both read ₵18.7M are one fact.
 */
function bidsDiffer(bids: NegotiationView[]): { ask: boolean; budget: boolean; answers: boolean } {
  const differ = (f: (n: NegotiationView) => string | number | null) => bids.some((b) => f(b) !== f(bids[0]))
  const written = (k: number | null) => (k === null ? null : formatMoney(k))
  return { ask: differ((b) => written(myFee(b))), budget: differ((b) => written(budgetAfterOf(b))), answers: differ((b) => b.deadlineAnswersLeft) }
}

/** on a card of several bids, a bid row's facts that differ between the bids: the budget after it, the user's last ask. */
export function BidFacts({ n, bids }: { n: NegotiationView; bids: NegotiationView[] }) {
  const differ = bidsDiffer(bids)
  const after = budgetAfterOf(n), mine = myFee(n)
  const parts: ReactNode[] = []
  if (differ.budget) {
    parts.push(<span key="budget" data-testid="bid-budget-after" data-k={after} className={after < 0 ? 'text-danger' : undefined}>
      {t('deal.budget-after')} <Money k={after} />
    </span>)
  }
  if (differ.ask && mine !== null) parts.push(<span key="ask" data-testid="bid-mine" data-k={mine}>{t('fee.your-counter')} <Money k={mine} /></span>)
  if (differ.answers && n.deadlineAnswersLeft !== null) {
    parts.push(<span key="answers" className="font-semibold text-danger" data-testid="bid-answers-left" data-count={n.deadlineAnswersLeft}>
      {answersLeft(n.deadlineAnswersLeft)}
    </span>)
  }
  if (!parts.length) return null
  return <p className="m-0 text-muted" data-testid="bid-facts">{parts.map((x, i) => <Fragment key={i}>{i > 0 && ' · '}{x}</Fragment>)}</p>
}

/** the fee an Accept of `n` pays: the seller's counter in the fee stage, the fee agreed in the personal terms. */
const acceptFeeOf = (n: NegotiationView): number => (n.stage === 'terms' ? n.fee?.agreedK ?? 0 : n.fee?.counterK ?? 0)

/**
 * why the engine refuses the user's Accept of `n` now, under the keys, with the budget, the fees committed and the fee; null when
 * it takes it. `id` names the line for the key's aria-describedby.
 */
export function AcceptRefused({ n, id, testId = 'deal-accept-refused', onAskWait }: { n: NegotiationView; id?: string; testId?: string; onAskWait?: () => void }) {
  const busy = useCareer((s) => s.busy)
  const command = useCareer((s) => s.command)
  const f = n.facts
  if (!f?.acceptRefused) return null
  const why = f.acceptRefused
  const budget = <Money k={f.budgetK} />, fee = acceptFeeOf(n)
  const text = why === 'insufficient-budget'
    ? f.committedK > 0
      ? withNode(t('deal.accept-refused.insufficient-budget-committed', { fee: MARK, budget: MARK, committed: MARK }), <Money k={fee} />, budget, <Money k={f.committedK} />)
      : withNode(t('deal.accept-refused.insufficient-budget', { fee: MARK, budget: MARK }), <Money k={fee} />, budget)
    : why === 'budget-negative' ? withNode(t(`deal.accept-refused.budget-negative.${n.kind}` as Key, { budget: MARK }), budget)
      : ''
  const canAskWait = why === 'insufficient-budget' && n.kind === 'purchase' && n.side === 'buyer'
  return (
    <>
      <p id={id} className="m-0 mt-2 font-semibold text-danger" data-testid={testId} data-code={why} data-budget={f.budgetK} data-committed={f.committedK} data-fee={fee}>
        {text}
      </p>
      {canAskWait && (
        <button type="button" className="btn mt-2" data-testid={`btn-ask-wait-${n.negotiationId}`} disabled={busy}
          onClick={() => { if (onAskWait) onAskWait(); else void command({ type: 'accept', negotiationId: n.negotiationId, wait: true }) }}>{t('deal.ask-wait')}</button>
      )}
    </>
  )
}

/** What Accept agrees: the other side's fee, or the clone's ask a season in the personal terms; null with nothing to accept. */
export function acceptAmount(n: NegotiationView): ReactNode | null {
  if (n.kind === 'loan') {
    const share = theirLoanShare(n)
    return share === null ? null : t('loan.percent', { share })
  }
  if (n.stage === 'terms' && n.terms) return <Wage wageK={n.terms.askWageK} />
  const k = theirFee(n)
  return k === null ? null : <Money k={k} />
}

/**
 * the talks' title, naming the deal's direction and the other club, which the head's first line said: a purchase's fee or terms
 * from the seller, a bid from the buyer, a renewal, a free agent's signing. With no talks open yet, the sheet's own title.
 */
export function talksTitle(n: NegotiationView | null | undefined, sheet: 'fee' | 'terms', club: string): { key: Key; club: string } {
  if (n?.kind === 'loan') return { key: n.side === 'seller' ? 'loan.title-out' : club ? 'loan.title-from' : 'loan.title', club }
  const plain: Key = sheet === 'fee' ? (n?.side === 'seller' ? 'fee.title-sale' : 'fee.title') : 'terms.title'
  // a first offer names the seller from the clone's card, as the Loan tab does
  if (!n?.facts) return { key: sheet === 'fee' && n?.side !== 'seller' && club ? 'fee.title-from' : plain, club }
  if (n.kind === 'renewal') return { key: 'terms.title-renewal', club }
  if (n.kind === 'free-agent') return { key: 'terms.title-signing', club }
  if (n.kind === 'pre-contract') return { key: 'terms.title-pre-contract', club }   // WM-253
  if (!club) return { key: plain, club }
  if (n.side === 'seller') return { key: 'fee.title-sale-from', club }
  return { key: sheet === 'fee' ? 'fee.title-from' : 'terms.title-from', club }
}

export function DealFacts({ n, head = false, bids }: { n: NegotiationView; head?: boolean; bids?: NegotiationView[] }) {
  const mode = useNames((s) => s.mode)
  const club = useClubName()
  const phase = useCareer((s) => s.career?.phase ?? null)
  const season = useCareer((s) => s.career?.season ?? 1)
  const f = n.facts
  if (!f) return null
  const name = n.name ? cloneNameText(n.name, mode) : ''
  const seller = n.side === 'seller'
  const other = club(seller ? n.buyerId : n.sellerId)
  const direction = n.kind === 'renewal' ? 'renewal' : n.kind === 'free-agent' ? 'signing' : n.kind === 'pre-contract' ? 'pre-contract'
    : n.kind === 'loan' ? (seller ? 'loan-out' : 'loan-in') : seller ? 'sale' : 'purchase'
  const key: Key = `deal.${direction}`
  // on a card of several bids the first line counts the clubs and names none; each bid's row names its club and its bid
  const several = bids !== undefined && bids.length > 1
  const differ = several ? bidsDiffer(bids) : { ask: false, budget: false, answers: false }
  // the dialog's title already links the clone's card; on Home the name in the first line opens it
  const first = several
    ? lineWithName((x) => t('deal.sale-bids', { count: bids.length, name: x }), n.cloneId, name)
    : lineWithName((x) => t(key, { club: other, name: x }), n.cloneId, name)
  const row = f.row
  const own = f.own
  const marks = [row.listed && t('squad.listed'), row.loanListed && t('squad.loan-listed'), row.notForSale && t('squad.not-for-sale')].filter((x) => x !== false && x !== undefined)
  const ownSlot = own?.slot ?? null
  const stays = n.kind === 'renewal'   // his slot stays his, so no one is named for it
  const ownCover = stays ? null : own?.cover ?? null
  const terms = n.stage === 'terms' ? n.terms : null
  const years = (count: number) => t('news.n-years', { count })
  // a wage in a cell whose label says "a season": the amount and the years
  const wageFor = (wageK: number, count: number) => withNode(t('terms.wage-for', { wage: MARK, years: years(count) }), <Money k={seasonK(wageK)} />)
  const budgetAfter = budgetAfterOf(n)
  // the wage bill a matchday after: a signing adds the wage he asks, a sale takes his wage off; a renewal swaps his wage for the
  // one he asks; each said from the user's side. A loan moves the borrower's part of his wage, the other side's last share when
  // there is one, else the user's.
  const asked = terms ? terms.askWageK : f.demandWageK
  const loanAt = n.kind === 'loan' ? theirLoanShare(n) ?? myLoanShare(n) : null
  const loanPart = loanAt === null ? 0 : Math.round(((row.wageK ?? 0) * loanAt) / 100)
  const userPart = seller ? (row.wageK ?? 0) - loanPart : loanPart
  const billAfter = n.kind === 'loan' ? (seller ? f.wageBillK - loanPart : f.wageBillK + loanPart)
    : n.kind === 'renewal' ? f.wageBillK - (row.wageK ?? 0) + asked : seller ? f.wageBillK - (row.wageK ?? 0) : f.wageBillK + asked
  const billKey: Key = n.kind === 'renewal' ? 'deal.bill-renewal' : seller ? 'deal.bill-leaves' : 'deal.bill-joins'
  const days = phase?.name === 'summer-window' ? WINDOW_DAYS.summer : phase?.name === 'winter-window' ? WINDOW_DAYS.winter : null
  const theirs = terms || several ? null : theirFee(n)
  const mine = differ.ask ? null : myFee(n)
  const cell = (label: string, value: ReactNode, testId: string, k: number, strong = false, warn = false) => (
    <div>
      <dt className="t-label text-muted">{label}</dt>
      <dd className={`m-0${strong ? ' font-semibold' : ''}${warn ? ' text-danger' : ''}`} data-testid={testId} data-k={k}>{value}</dd>
    </div>
  )
  return (
    <div className={`deal${head ? ' mb-3' : ''}`} data-testid="deal-facts" data-direction={direction} data-stage={n.stage}>
      {/* the talks' title names the deal's direction and the other club (talksTitle), so their head leaves this line out */}
      {!head && <p className="m-0 font-semibold" data-testid="deal-direction" data-club={several ? '' : (seller ? n.buyerId : n.sellerId) ?? ''}>{first}</p>}
      <p className="m-0 text-muted" data-testid="deal-player" data-role={row.role} data-position={row.mainPosition} data-age={row.age}>
        <ReadAs
          shown={t('deal.player', { position: positionCode(row.mainPosition), age: row.age })}
          said={t('deal.player', { position: positionName(row.mainPosition), age: row.age })}
        />
      </p>
      <p className="deal-cats m-0" data-testid="deal-cats">
        {row.categories.map((c) => (
          <span key={c.category} className="deal-cat">
            <span className="t-label text-muted"><ReadAs shown={t(`cat.short.${c.category}` as Key)} said={t(`cat.${c.category}` as Key)} /></span>
            <CatValue stars={c.stars} dim={row.role !== 'P' && c.category === 'goalkeeping'} testId={`deal-cat-${c.category}`} />
          </span>
        ))}
      </p>
      {own && (
        <p className="m-0" data-testid="deal-own" data-starter={ownSlot ? 'true' : 'false'} data-slot={ownSlot ?? ''} data-cover={ownCover?.cloneId ?? ''}>
          {/* the cover is a key to his card, inline so the line keeps its height */}
          {!ownSlot ? t('deal.not-starter')
            : stays ? <ReadAs shown={t('deal.starter-stays', { slot: positionCode(ownSlot) })} said={t('deal.starter-stays', { slot: positionName(ownSlot) })} />
            : ownCover ? lineWithKeys((slot, cover) => t('deal.starter', { slot, cover }), [{ cloneId: ownCover.cloneId, name: ownCover.name }], [<PositionCode id={ownSlot} />])
              : <ReadAs shown={t('deal.starter-alone', { slot: positionCode(ownSlot) })} said={t('deal.starter-alone', { slot: positionName(ownSlot) })} />}
        </p>
      )}
      {/* the user's clone's marks as his card words them; the talks' sheets show them in their own head */}
      {!head && own && (
        <p className="m-0" data-testid="deal-status">
          <span className="text-muted">{t('card.transfer-status')}: </span>
          {marks.length ? <span className="text-accent">{marks.join(' · ')}</span> : t('card.not-listed')}
        </p>
      )}
      {/* WM-310: the asking price of a listed clone, on the user's sale and on his purchase talks */}
      {row.askingK !== null && (
        <p className="m-0 text-muted" data-testid="deal-asking" data-k={row.askingK}>
          {withNode(t('deal.asking', { price: MARK }), <Money k={row.askingK} />)}
        </p>
      )}
      <dl className="deal-money m-0" data-testid="deal-money">
        {!head && <>
          <div>
            <dt className="t-label text-muted">{t('deal.stage')}</dt>
            <dd className="m-0" data-testid="deal-stage">{t(n.kind === 'loan' ? 'deal.stage.loan' : terms ? 'deal.stage.terms' : 'deal.stage.fee')}</dd>
          </div>
          {theirs !== null && cell(t(seller ? 'deal.they-bid' : 'deal.they-ask'), <Money k={theirs} />, 'deal-theirs', theirs, true)}
          {mine !== null && cell(t(seller ? 'fee.your-counter' : 'fee.your-offer'), <Money k={mine} />, 'deal-mine', mine)}
          {n.kind === 'loan' && theirLoanShare(n) !== null && (
            <div>
              <dt className="t-label text-muted">{t(seller ? 'deal.loan-they-offer' : 'deal.loan-they-ask')}</dt>
              <dd className="m-0 font-semibold" data-testid="deal-theirs" data-share={theirLoanShare(n)!}>{t('loan.percent', { share: theirLoanShare(n)! })}</dd>
            </div>
          )}
          {n.kind === 'loan' && myLoanShare(n) !== null && (
            <div>
              <dt className="t-label text-muted">{t(seller ? 'loan.your-counter' : 'loan.your-offer')}</dt>
              <dd className="m-0" data-testid="deal-mine" data-share={myLoanShare(n)!}>{t('loan.percent', { share: myLoanShare(n)! })}</dd>
            </div>
          )}
          {terms && n.fee?.agreedK != null && cell(t('deal.fee-agreed'), <Money k={n.fee.agreedK} />, 'deal-fee-agreed', n.fee.agreedK)}
          {terms && cell(t('deal.he-asks'), wageFor(terms.askWageK, terms.offerYears ?? terms.demandYears), 'deal-theirs', seasonK(terms.askWageK), true)}
          {terms && terms.offerWageK !== null && terms.offerYears !== null
            && cell(t('deal.your-wage'), wageFor(terms.offerWageK, terms.offerYears), 'deal-mine', seasonK(terms.offerWageK))}
          {!terms && !seller && n.kind !== 'loan' && cell(t('deal.demand'), wageFor(f.demandWageK, f.demandYears), 'deal-demand', seasonK(f.demandWageK))}
        </>}
        {/* the loan sheet lists his wage and the user's part of it under its head, the part following the share picked */}
        {(seller || n.kind === 'loan') && !(head && n.kind === 'loan') && row.wageK !== null
          && cell(t('deal.his-wage'), <Money k={seasonK(row.wageK)} />, 'deal-wage', seasonK(row.wageK))}
        {n.kind === 'loan' && !head && row.wageK !== null && cell(t('deal.you-pay'), <Money k={seasonK(userPart)} />, 'deal-you-pay', seasonK(userPart))}
        {cell(t('fee.value'), <Money k={row.marketValueK} />, 'deal-value', row.marketValueK)}
        {cell(t(billKey), <Money k={seasonK(billAfter)} />, 'deal-bill-after', seasonK(billAfter))}
      </dl>
      {/* the fee stage's head leaves the budget to the stage, which reads it with the fee typed. The budget now, as the Market
          screen's, beside the budget after, the two on a row of their own over the keys */}
      {!head && (
        <dl className="deal-money m-0" data-testid="deal-budget">
          {cell(t('deal.budget-now'), <Money k={f.budgetK} />, 'deal-budget-now', f.budgetK, false, f.budgetK < 0)}
          {n.kind !== 'loan' && !differ.budget && cell(t('deal.budget-after'), <Money k={budgetAfter} />, 'deal-budget-after', budgetAfter, false, budgetAfter < 0)}
          {n.kind !== 'loan' && !differ.budget && cell(t('deal.wage-room-after'), <Money k={f.wageRoomAfterK} />, 'deal-wage-room-after', f.wageRoomAfterK, false, f.wageRoomAfterK < 0)}
        </dl>
      )}
      {!seller && n.fee?.rivalK != null && n.stage === 'fee' && (
        <p className="m-0 font-semibold" data-testid="deal-rival" data-k={n.fee.rivalK}>{withNode(t('deal.rival', { fee: MARK }), <Money k={n.fee.rivalK} />)}</p>
      )}
      {n.otherBids > 0 && !several && (
        <p className="m-0" data-testid="deal-other-bids" data-count={n.otherBids} data-agreed={n.otherAgreed}>{talksLine(n.otherBids, n.otherAgreed)}</p>
      )}
      {/* Home's Phase row names the window day; the deal names it only on the last, when the talks end tonight */}
      {days !== null && phase?.day != null && phase.day >= days && (
        <p className="m-0 text-danger" data-testid="deal-deadline" data-day={phase.day} data-days={days}>{t('deal.last-day', { day: phase.day, days })}</p>
      )}
      {!head && n.nextSeason && <NextSeasonNote testId="deal-next-season" club={seller ? other : undefined} loaned={n.loaned} lentTo={n.lentTo != null ? club(n.lentTo) : undefined} />}
      {/* WM-245: a purchase or a free agent's signing agreed on a matchday or cup day joins as the next window opens */}
      {!head && (n.kind === 'purchase' || n.kind === 'free-agent') && !n.nextSeason && phase && inSeason(phase) && (
        <p className="m-0 font-semibold" data-testid="deal-joins" data-window={nextWindow(phase, season).window}>
          {t(`deal.joins.${nextWindow(phase, season).window}` as Key)}
        </p>
      )}
      {/* WM-253: a pre-contract moves him at the rollover, with no fee */}
      {!head && n.kind === 'pre-contract' && (
        <p className="m-0 font-semibold" data-testid="deal-joins" data-window="rollover">{t('deal.joins.pre-contract')}</p>
      )}
      {n.deadlineAnswersLeft !== null && !differ.answers && (
        <p className="m-0 font-semibold text-danger" data-testid="deal-answers-left" data-count={n.deadlineAnswersLeft}>{answersLeft(n.deadlineAnswersLeft)}</p>
      )}
    </div>
  )
}
