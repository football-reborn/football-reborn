// the notice on the Home for the user's club's deals since the last league matchday played, newest first, read from the newspaper's
// ownDeals. It is news, not a decision: each line names the clone (his name opens his card), his role, the other club (its name
// opens his squad), the fee and the day; a pre-agreement or a pre-contract is Agreed, with the day he moves on. Its line list is
// shared with the Market's Completed switch, and its key opens that switch. The newspaper keeps its lines. A deal with `nextSeason`
// is tagged Joins next season or Leaves next season, in the notice and in the Completed list. Loans are tagged On loan (lent or
// borrowed) and early returns Back from loan or Sent back, with the wage share or what the borrower paid in place of a fee; a
// returned loan says he was not playing there.
import { useEffect } from 'react'

import { useNav } from '../app/screens.ts'
import { cloneNameText } from '../i18n/names.ts'
import { useClubName } from './club-name.ts'
import { formatDayMonth, matchdayDate, summerDayDate, t, winterDayDate } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { MARKET_KEPT, useKept } from '../stores/kept.ts'
import { useNames } from '../stores/names.ts'
import { useSquad } from '../stores/squad.ts'
import type { OwnDealView } from '../worker/protocol.ts'
import { CardName } from './CardName.tsx'
import { MARK, withNode } from './DealFacts.tsx'
import { Money } from './Money.tsx'

/** The display date of a deal's window day. */
const dealDate = (d: OwnDealView): Date =>
  d.window === 'summer' ? summerDayDate(d.season, d.day)
    : d.window === 'winter' ? winterDayDate(d.season, d.day)
      : d.window === 'season' ? matchdayDate(d.season, d.day)
        : summerDayDate(d.season, 1)

/** one line per deal, newest first; the Home's notice and the Market's Completed switch both draw this list. */
export function MovesList({ deals, testId }: { deals: OwnDealView[]; testId?: string }) {
  const mode = useNames((s) => s.mode)
  const club = useClubName()
  const user = useCareer((s) => s.career?.userClubId ?? null)
  const version = useCareer((s) => s.career?.version ?? -1)
  const push = useNav((n) => n.push)
  const named = deals.map((d) => d.cloneId).join(',')
  useEffect(() => { if (version >= 0 && named) void useSquad.getState().readAhead(named.split(',').map(Number), version) }, [named, version])
  return (
    <ul className="moves-list m-0 flex list-none flex-col gap-3 p-0" data-testid={testId}>
      {deals.map((d, i) => {
        const agreed = d.kind === 'pre-agreement' || d.kind === 'pre-contract'
        const out = user !== null && d.fromClubId === user
        const kind: 'agreed' | 'sold' | 'signed' | 'lent' | 'borrowed' | 'returned' | 'sent-back' =
          d.kind === 'loan' ? (out ? 'lent' : 'borrowed')
            : d.kind === 'loan-return' ? (out ? 'sent-back' : 'returned')
              : agreed ? 'agreed' : out ? 'sold' : 'signed'
        const loan = d.kind === 'loan' || d.kind === 'loan-return'
        const otherId = out ? d.toClubId : d.fromClubId
        const otherName = club(otherId) || (out ? d.toName : d.fromName) || ''
        const day = agreed && d.joins
          ? t('home.moves.moves-on', { date: formatDayMonth(d.joins.window === 'winter' ? winterDayDate(d.joins.season, 1) : summerDayDate(d.joins.season, 1)) })
          : formatDayMonth(dealDate(d))
        return (
          <li
            key={`${d.cloneId}-${i}`} data-testid="club-move" data-kind={kind} data-out={out ? 'true' : 'false'}
            data-clone={d.cloneId} data-club={otherId ?? ''} data-next={d.nextSeason ? 'true' : undefined}
          >
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="tag" data-testid="club-move-tag">{t(`home.moves.${kind}`)}</span>
              {/* a deal for a clone who moved this season moves him next summer, tagged as the Squad tags him */}
              {d.nextSeason && <span className="tag" data-testid="club-move-next">{t(out ? 'lineup.leaves.next' : 'lineup.joins.next')}</span>}
              <CardName cloneId={d.cloneId} name={d.name ? cloneNameText(d.name, mode) : ''} />
              <span className="text-muted" data-testid="club-move-role">{t(`waits.role.${d.role}`)}</span>
              <span className="ml-auto whitespace-nowrap text-muted" data-testid="club-move-date">{day}</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 text-muted">
              {otherId !== null ? (
                <span>
                  {withNode(t(out ? 'home.moves.to' : 'home.moves.from', { club: MARK }), (
                    <button
                      type="button" className="btn-text name-link" data-testid={`btn-move-club-${otherId}`}
                      aria-label={t('league.open-squad', { club: otherName })} onClick={() => push({ name: 'squad', clubId: otherId })}
                    >{otherName}</button>
                  ))}
                </span>
              ) : <span data-testid="club-move-free-agent">{t('home.moves.free-agent')}</span>}
              {!loan && (
                <>
                  <span aria-hidden="true">·</span>
                  {d.feeK > 0
                    ? <Money k={d.feeK} testId="club-move-fee" />
                    : <span data-testid="club-move-fee" data-k={0}>{t('news.free')}</span>}
                </>
              )}
            </div>
            {/* a loan's terms on a line of their own, so no separator is left hanging where a phone's line wraps */}
            {d.kind === 'loan' && (
              <p className="m-0 text-muted" data-testid="club-move-share" data-share={d.share ?? 0}>
                {t(out ? 'home.moves.lent-share' : 'home.moves.borrowed-share', { share: d.share ?? 0 })}
              </p>
            )}
            {d.kind === 'loan-return' && (d.paidK !== undefined || kind === 'returned') && (
              <p className="m-0 text-muted">
                {d.paidK !== undefined && (
                  <span data-testid="club-move-paid" data-k={d.paidK}>
                    {withNode(t(out ? 'home.moves.sent-back-paid' : 'home.moves.returned-paid', { amount: MARK }), <Money k={d.paidK} />)}
                  </span>
                )}
                {kind === 'returned' && <>{d.paidK !== undefined && ' '}<span data-testid="club-move-not-playing">{t('home.moves.not-playing')}</span></>}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export function TransfersNotice({ deals }: { deals: OwnDealView[] }) {
  const push = useNav((n) => n.push)
  if (!deals.length) return null
  const openAll = () => {
    useKept.getState().keep(MARKET_KEPT, { pane: 'negotiations', negotiationsView: 'completed' })
    push({ name: 'market' })
  }
  return (
    <section className="panel" data-testid="club-moves" aria-labelledby="club-moves-title">
      <h2 id="club-moves-title" className="t-heading m-0 mb-2">{t('home.moves.title')}</h2>
      <MovesList deals={deals} />
      <div className="mt-2 flex justify-end">
        <button type="button" className="btn-text" data-testid="btn-moves-all" onClick={openAll}>{t('home.moves.all')}</button>
      </div>
    </section>
  )
}
