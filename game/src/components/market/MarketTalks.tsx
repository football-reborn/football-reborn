// MarketTalks: the Market's pane of the club's negotiations. Open lists the talks waiting for the user first, then those waiting for
// the other side, each with its stage and a Negotiate key; Ended lists the talks that ended, each with its reason, the earlier
// windows' after them; Completed lists the club's moves.
import { Fragment, type ReactNode } from 'react'

import { openClone } from '../../app/open-clone.ts'
import { stageLine, talkLine, talkingLine } from '../../app/talk-lines.ts'
import { CardName, lineWithName } from '../CardName.tsx'
import { Money } from '../Money.tsx'
import { endText } from '../ended-end.tsx'
import { MovesList } from '../TransfersNotice.tsx'
import type { Key } from '../../i18n/en.ts'
import { cloneNameText, type NameMode } from '../../i18n/names.ts'
import { useClubName } from '../club-name.ts'
import { t } from '../../i18n/t.ts'
import { useEndedTalks } from '../../stores/ended-talks.ts'
import { MARKET_KEPT, useKept } from '../../stores/kept.ts'
import { useNames } from '../../stores/names.ts'
import type { NegotiationsView, NegotiationView } from '../../worker/protocol.ts'

export function MarketTalks({ negotiations, userClubId, steady, hidden, onNegotiate }: {
  negotiations: NegotiationsView | null; userClubId: number | null
  /** The class that keeps the panes invisible until the counters over them stand. */
  steady: string
  hidden: boolean
  onNegotiate: (negotiationId: number) => void
}) {
  const clubName = useClubName()
  const mode = useNames((s) => s.mode)
  const keptTalks = useEndedTalks((s) => s.talks)
  const kept = useKept((k) => k.lists[MARKET_KEPT])
  const negotiationsView = kept?.negotiationsView ?? 'open'
  const setNegotiationsView = (v: 'open' | 'ended' | 'completed') => useKept.getState().keep(MARKET_KEPT, { negotiationsView: v })
  const items = negotiations?.items ?? []
  // WM-97: each clone of the user's club talking personal terms with two or more clubs, and the largest count, ascending clone id
  const talkingBy = new Map<number, { name: NegotiationView['name']; count: number }>()
  for (const n of items) {
    if (n.side !== 'seller' || n.talking < 2) continue
    const cur = talkingBy.get(n.cloneId)
    if (!cur) talkingBy.set(n.cloneId, { name: n.name, count: n.talking })
    else if (n.talking > cur.count) cur.count = n.talking
  }
  const talkingMany = [...talkingBy.entries()].sort(([a], [b]) => a - b)
  const waiting = items.filter((n) => n.turn === n.side)
  const theirs = items.filter((n) => n.turn !== n.side)
  const ended = negotiations?.ended ?? []
  // the kept ended talks of the user's present club that this window's ended list no longer holds
  const heldEnded = new Set(ended.map((n) => `${n.negotiationId}:${n.cloneId}:${n.openedDay}`))
  const earlier = keptTalks
    .filter(({ talk }) => talk.buyerId === userClubId && !heldEnded.has(`${talk.negotiationId}:${talk.cloneId}:${talk.openedDay}`))
    .map(({ talk }) => talk)
  // Ended lines of one clone stand together, first appearance order after the newest-first reversal.
  const endedGroups = (() => {
    const m = new Map<number, NegotiationView[]>()
    for (const n of [...ended].reverse()) {
      const list = m.get(n.cloneId)
      if (list) list.push(n); else m.set(n.cloneId, [n])
    }
    return [...m.values()]
  })()
  const completed = negotiations?.completed ?? []
  return (
    <div className={`flex flex-col gap-4${steady}`} data-testid="market-negotiations" hidden={hidden}>
        <div className="chips" role="group" aria-label={t('negotiations.view')} data-testid="negotiations-view-switch">
          {(['open', 'ended', 'completed'] as const).map((v) => (
            <button
              key={v} type="button" className="btn chip" data-testid={`btn-negotiations-${v}`} aria-pressed={negotiationsView === v}
              onClick={() => setNegotiationsView(v)}
            >{t(`negotiations.view.${v}` as Key)}</button>
          ))}
        </div>
        {negotiationsView === 'completed' ? (
          completed.length > 0
            ? <MovesList deals={completed} testId="negotiations-completed" />
            : <p className="m-0 text-muted" data-testid="negotiations-completed-none">{t('negotiations.completed-none')}</p>
        ) : negotiationsView === 'ended' ? (
          <>
            {ended.length > 0 ? (
              <section aria-labelledby="neg-ended">
                <h2 id="neg-ended" className="t-label m-0 mb-2 text-muted">{t('negotiations.ended')}</h2>
                <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="negotiations-ended">
                  {endedGroups.map((group) => group.map((n) => (
                    <li key={n.negotiationId} data-testid="negotiation-ended" data-negotiation={n.negotiationId} data-clone={n.cloneId} data-end={n.end ?? n.status} data-side={n.side}>
                      {endedHead(n, mode, clubName)}
                      {' · '}<span data-testid="negotiation-end" data-joins={n.joins?.window} data-next={n.nextSeason ? 'true' : undefined}>
                        {endText(n, clubName)}
                      </span>
                    </li>
                  )))}
                </ul>
              </section>
            ) : (
              <p className="m-0 text-muted" data-testid="negotiations-ended-none">{t('negotiations.ended-none')}</p>
            )}
            {earlier.length > 0 && (
              <section aria-labelledby="neg-ended-earlier">
                <h2 id="neg-ended-earlier" className="t-label m-0 mb-2 text-muted">{t('negotiations.ended-earlier')}</h2>
                <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="negotiations-ended-earlier">
                  {earlier.map((n) => (
                    <li
                      key={`${n.negotiationId}-${n.cloneId}-${n.openedDay}`} data-testid="negotiation-ended-earlier"
                      data-negotiation={n.negotiationId} data-clone={n.cloneId} data-end={n.end ?? n.status} data-side={n.side}
                    >
                      {endedHead(n, mode, clubName, openClone)}
                      {' · '}<span data-testid="negotiation-end" data-joins={n.joins?.window} data-next={n.nextSeason ? 'true' : undefined}>
                        {endText(n, clubName)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        ) : (
          <>
            {!items.length && <p className="m-0 text-muted" data-testid="negotiations-none">{t('negotiations.none')}</p>}
            {talkingMany.length > 0 && (
              <div className="flex flex-col gap-1">
                {talkingMany.map(([cloneId, g]) => (
                  <p key={cloneId} className="m-0 font-semibold" data-testid="negotiations-talking" data-clone={cloneId} data-count={g.count}>
                    {lineWithName((x) => t('negotiations.talking-count', { name: x, count: g.count }), cloneId, g.name ? cloneNameText(g.name, mode) : '')}
                  </p>
                ))}
              </div>
            )}
            {[['waiting', waiting], ['theirs', theirs]].map(([id, list]) => (list as NegotiationView[]).length > 0 && (
              <section key={id as string} aria-labelledby={`neg-${id as string}`}>
                <h2 id={`neg-${id as string}`} className="t-label m-0 mb-2 text-muted">{t(`negotiations.${id as string}` as Key)}</h2>
                <ul className="m-0 flex list-none flex-col gap-3 p-0" data-testid={`negotiations-${id as string}`}>
                  {(list as NegotiationView[]).map((n) => {
                    const terms = talkingLine(n, clubName)
                    return (
                      <li key={n.negotiationId} className="panel m-0" data-testid="negotiation" data-negotiation={n.negotiationId} data-clone={n.cloneId} data-kind={n.kind} data-stage={n.stage} data-side={n.side}>
                        <p className="m-0">{lineWithName((x) => talkLine(n, x, clubName), n.cloneId, n.name ? cloneNameText(n.name, mode) : '')}</p>
                        {n.nextSeason && (
                          <p className="m-0 mt-1"><span className="tag t-label" data-testid="negotiation-next-season">{t('market.next-season')}</span></p>
                        )}
                        <p className="m-0 text-muted" data-testid="negotiation-stage" data-waits={n.waits?.role}>{stageLine(n, clubName)}</p>
                        {terms !== null && <p className="m-0" data-testid="negotiation-talking" data-club={n.buyerId}>{terms}</p>}
                        <div className="mt-2 flex justify-end">
                          <button type="button" className={`btn ${id === 'waiting' ? 'btn-primary' : ''}`} data-testid={`btn-negotiate-${n.negotiationId}`} onClick={() => onNegotiate(n.negotiationId)}>
                            {t('decisions.negotiate')}
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </>
        )}
    </div>
  )
}

/** An ended talk's first line: a purchase with a fee names the fee and the other club, else the talk's own line. */
function endedHead(n: NegotiationView, mode: NameMode, clubName: (id: number | null) => string, open?: (cloneId: number) => unknown): ReactNode {
  const feeK = n.kind === 'purchase' ? n.fee?.agreedK ?? n.fee?.offerK ?? null : null
  if (feeK === null) return lineWithName((x) => talkLine(n, x, clubName), n.cloneId, n.name ? cloneNameText(n.name, mode) : '', open)
  const buyer = n.side === 'buyer'
  const key = buyer ? 'negotiations.ended-offered' : 'negotiations.ended-bid'
  const club = clubName(buyer ? n.sellerId : n.buyerId)
  const name = n.name ? cloneNameText(n.name, mode) : ''
  const parts = t(key, { fee: '\u0000', name: '\u0001', club }).split('\u0000')
  return parts.map((p, i) => {
    const segs = p.split('\u0001')
    return (
      <Fragment key={i}>
        {segs.map((s, j) => (
          <Fragment key={j}>
            {s}
            {j < segs.length - 1 && (name ? <CardName cloneId={n.cloneId} name={name} open={open} /> : name)}
          </Fragment>
        ))}
        {i < parts.length - 1 && <Money k={feeK} />}
      </Fragment>
    )
  })
}
