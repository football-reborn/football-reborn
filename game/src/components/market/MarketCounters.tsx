// MarketCounters: the state of the Market over its panes. The window and its day, the deadline day (WM-91), or outside the windows
// the next one, with a Why key that shows the sentences on purchases agreed now and on free agents; and the club's counters: the
// budget, the wage room, the wage bill a season, the squad (WM-41) and the open negotiations (WM-92).
import { useState } from 'react'

import { Money } from '../Money.tsx'
import { seasonK } from '../wage.ts'
import type { Key } from '../../i18n/en.ts'
import { t } from '../../i18n/t.ts'
import type { FinancesView, MarketView } from '../../worker/protocol.ts'

/** `finances` gives both wage figures: the budget is the bill and the room added, so the two come from one read. */
export function MarketCounters({ view, finances }: { view: MarketView | null; finances: FinancesView | null }) {
  const wageRoomK = finances?.wageRoomK ?? null
  const wageBudgetK = finances === null || wageRoomK === null ? null : seasonK(finances.wageBillK) + wageRoomK
  const [why, setWhy] = useState(false)
  const w = view?.window ?? null
  const c = view?.counters ?? null
  return (
    <section className="panel m-0 mb-4 flex flex-col gap-2" aria-label={t('market.state')} data-testid="market-state">
      {view && (w
        ? <p className="m-0" data-testid="market-window" data-window={w.window} data-day={w.day} data-deadline={w.deadline}>
            {t(`market.window.${w.window}` as Key, { day: w.day, last: w.lastDay })}
            {w.deadline && <> · <span className="tag" data-testid="market-deadline">{t('market.deadline')}</span></>}
          </p>
        : view.next && (
          <>
            <p className="m-0" data-testid="market-closed" data-next={view.next.window} data-season={view.next.season}>
              <span>{t(`market.closed-line.${view.next.window}` as Key, { season: view.next.season })}</span>
              {/* at the season's end no purchase can be agreed, so there is nothing to tell */}
              {view.joins && <>{' '}<button type="button" className="btn-text" data-testid="btn-market-why" aria-expanded={why} aria-controls="market-why" onClick={() => setWhy(!why)}>{t('market.why')}</button></>}
            </p>
            {view.joins && (
              <div id="market-why" data-testid="market-why" hidden={!why}>
                <p className="m-0" data-testid="market-joins" data-window={view.joins.window} data-season={view.joins.season}>
                  {t(`market.joins.${view.joins.window}` as Key, { season: view.joins.season })}
                </p>
              </div>
            )}
          </>
        ))}
      {w?.deadline && <p className="t-label m-0 text-muted" data-testid="market-deadline-text">{t('market.deadline-text')}</p>}
      {!view?.next && view?.joins && (
        <p className="m-0" data-testid="market-joins" data-window={view.joins.window} data-season={view.joins.season}>
          {t(`market.joins.${view.joins.window}` as Key, { season: view.joins.season })}
        </p>
      )}
      {c && (
        <dl className="m-0 grid gap-x-4 gap-y-1 market-counters" data-testid="market-counters">
          <div>
            <dt className="t-label text-muted">{t('market.budget')}</dt>
            <dd className="m-0" data-testid="market-budget" data-k={c.budgetK}>
              <Money k={c.budgetK} />
              {c.committedK > 0 && <span className="t-label text-muted" data-testid="market-committed" data-k={c.committedK}> ({t('money.committed')} <Money k={c.committedK} />)</span>}
            </dd>
          </div>
          {/* the rows stand from the first frame, their amounts empty until the finances are read, so the tabs under them never move */}
          <div>
            <dt className="t-label text-muted">{t('finances.wage-budget')}</dt>
            {wageBudgetK === null ? <dd className="invisible m-0" aria-hidden="true"><Money k={0} /></dd>
              : <dd className="m-0" data-testid="market-wage-budget" data-k={wageBudgetK}><Money k={wageBudgetK} /></dd>}
          </div>
          <div>
            <dt className="t-label text-muted">{t('finances.wage-room')}</dt>
            {wageRoomK === null ? <dd className="invisible m-0" aria-hidden="true"><Money k={0} /></dd>
              : <dd className={`m-0${wageRoomK < 0 ? ' text-danger' : ''}`} data-testid="market-wage-room" data-k={wageRoomK}><Money k={wageRoomK} /></dd>}
          </div>
          <div>
            <dt className="t-label text-muted">{t('market.squad')}</dt>
            <dd className="m-0" data-testid="market-squad" data-count={c.squad} data-joining={c.pendingArrivals}>
              {t('market.of', { count: c.squad, max: c.squadMax })}
              {c.pendingArrivals > 0 && <span className="t-label text-muted" data-testid="market-joining"> ({t('market.joining', { count: c.pendingArrivals })})</span>}
              {(c.loansOut ?? 0) > 0 && <span className="t-label text-muted" data-testid="market-loans-out" data-count={c.loansOut}> ({t('market.loans-out', { count: c.loansOut! })})</span>}
            </dd>
          </div>
          <div><dt className="t-label text-muted">{t('market.open')}</dt><dd className="m-0" data-testid="market-open" data-count={c.open}>{t('market.of', { count: c.open, max: c.openMax })}</dd></div>
        </dl>
      )}
    </section>
  )
}
