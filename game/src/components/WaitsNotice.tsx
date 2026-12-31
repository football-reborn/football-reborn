// WM-41, WM-99: the notice on the Home for the user's clones whose sale an AI club agreed while it would leave the user's club
// under its squad minimum: each deal waits for the user's replacement of the role, until the end that closes it. It is news, not a
// decision: the move completes once the replacement has joined. Each name opens his card. Each line names the role, the squad's
// count and WM-41's minimum, says the sale cannot go through until the user signs one, the last day as a date, and that the deal
// then falls through and the clone stays; its key opens the Market on that role.
import { waitsParams } from '../app/offer.ts'
import { cloneNameText } from '../i18n/names.ts'
import { useClubName } from './club-name.ts'
import { formatCredits, t } from '../i18n/t.ts'
import { useNav } from '../app/screens.ts'
import { useCareer } from '../stores/career.ts'
import { NO_MARKET_FILTER, useMarket } from '../stores/market.ts'
import { useNames } from '../stores/names.ts'
import type { NegotiationView, Role } from '../worker/protocol.ts'
import { lineWithName } from './CardName.tsx'

export function WaitsNotice({ negotiations }: { negotiations: NegotiationView[] }) {
  const mode = useNames((s) => s.mode)
  const club = useClubName()
  const squad = useCareer((s) => s.squad)
  const version = useCareer((s) => s.career?.version ?? -1)
  const push = useNav((n) => n.push)
  const waiting = negotiations.filter((n) => n.side === 'seller' && n.waits && !n.waits.place && !n.waits.money)
  if (!waiting.length) return null
  // the Market on the role of the replacement: the filter reset to that role alone, then the screen (its closed state outside a window)
  const find = (role: Role) => { void useMarket.getState().setFilter({ ...NO_MARKET_FILTER, role }, version); push({ name: 'market' }) }
  const held = (role: Role) => squad?.rows.filter((r) => r.role === role).length ?? null
  return (
    <section className="panel" data-testid="waits-notice" aria-labelledby="waits-notice-title">
      <h2 id="waits-notice-title" className="t-heading m-0 mb-2">{t('home.waits.title')}</h2>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {waiting.map((n) => (
          <li key={n.negotiationId} data-testid="waits-notice-deal" data-negotiation={n.negotiationId} data-clone={n.cloneId} data-role={n.waits!.role}>
            {lineWithName((x) => {
              const p = waitsParams(n.waits!)
              const count = held(n.waits!.role)
              return count !== null
                ? t('home.waits.line', { club: club(n.buyerId), name: x, count, ...p })
                : t('home.waits.line-no-count', { club: club(n.buyerId), name: x, ...p })
            }, n.cloneId, n.name ? cloneNameText(n.name, mode) : '')}
            {' '}
            <button type="button" className="btn" data-testid={`btn-waits-find-${n.negotiationId}`} onClick={() => find(n.waits!.role)}>
              {t('home.waits.find', { role: waitsParams(n.waits!).role })}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** WM-41: the Home's notice of the user's own deals waiting for a free place in his squad. */
export function PlaceNotice({ negotiations }: { negotiations: NegotiationView[] }) {
  const mode = useNames((s) => s.mode)
  const club = useClubName()
  const push = useNav((n) => n.push)
  const waiting = negotiations.filter((n) => n.side === 'buyer' && n.waits?.place)
  if (!waiting.length) return null
  return (
    <section className="panel" data-testid="place-notice" aria-labelledby="place-notice-title">
      <h2 id="place-notice-title" className="t-heading m-0 mb-2">{t('home.place.title')}</h2>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {waiting.map((n) => (
          <li key={n.negotiationId} data-testid="place-notice-deal" data-negotiation={n.negotiationId} data-clone={n.cloneId} data-role={n.waits!.role}>
            {lineWithName((x) => {
              const from = club(n.sellerId)
              const until = waitsParams(n.waits!).until
              return from ? t('home.place.line', { club: from, name: x, until }) : t('home.place.line-free', { name: x, until })
            }, n.cloneId, n.name ? cloneNameText(n.name, mode) : '')}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex justify-end">
        <button type="button" className="btn" data-testid="btn-place-squad" onClick={() => push({ name: 'squad' })}>{t('home.place.squad')}</button>
      </div>
    </section>
  )
}

/** Held deals waiting for the money: the user's purchases with Cancel, and his sales without. */
export function MoneyNotice({ negotiations }: { negotiations: NegotiationView[] }) {
  const mode = useNames((s) => s.mode)
  const club = useClubName()
  const command = useCareer((s) => s.command)
  const busy = useCareer((s) => s.busy)
  const waiting = negotiations.filter((n) => n.waits?.money === 'held')
  if (!waiting.length) return null
  return (
    <section className="panel" data-testid="money-notice" aria-labelledby="money-notice-title">
      <h2 id="money-notice-title" className="t-heading m-0 mb-2">{t('home.money.title')}</h2>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {waiting.map((n) => {
          const feeK = n.fee?.agreedK ?? 0
          const until = waitsParams(n.waits!).until
          const other = club(n.side === 'buyer' ? n.sellerId : n.buyerId)
          return (
            <li key={n.negotiationId} className="flex flex-wrap items-center justify-between gap-2" data-testid="money-notice-deal" data-negotiation={n.negotiationId} data-clone={n.cloneId} data-side={n.side}>
              <span className="min-w-0">
                {lineWithName((x) => (n.side === 'buyer'
                  ? t('home.money.line', { name: x, club: other, fee: formatCredits(feeK), until })
                  : t('home.money.line-theirs', { name: x, club: other, fee: formatCredits(feeK), until })),
                  n.cloneId, n.name ? cloneNameText(n.name, mode) : '')}
              </span>
              {n.side === 'buyer' && (
                <button type="button" className="btn" data-testid={`btn-money-cancel-${n.negotiationId}`} disabled={busy}
                  onClick={() => void command({ type: 'walk-away', negotiationId: n.negotiationId })}>{t('home.money.cancel')}</button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
