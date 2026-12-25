// Market (runtime-design §12.1, WM-91…WM-99): the transfer windows' surface. Its head shows the window and its day, or outside the
// windows the next one, and the counters (MarketCounters). Three panes: Search (MarketSearch), Negotiations (MarketTalks) and
// Finances (FinancesPane).
//
// The stores keep the last career version's search, talks and finances until the new ones arrive, so a pane marks whether what it
// shows is the current version's (data-current). The pane, the sort, the filters, the Name field and the rows drawn are kept
// (useKept, useMarket) while a Back can return to the Market, so a card's legend page and its Back find the search as it was left,
// scrolled where it was; a tab opens the Market in the value's order.
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useCard, useNav } from '../app/screens.ts'
import { buyerTalks, offerBlock, offerBlockText } from '../app/offer.ts'
import { FinancesPane } from '../components/FinancesPane.tsx'
import { NegotiationDialog } from '../components/NegotiationDialog.tsx'
import { OfferSheet } from '../components/OfferSheet.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { TabBar } from '../components/TabBar.tsx'
import { TermsSheet } from '../components/TermsSheet.tsx'
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useFinances } from '../stores/finances.ts'
import { MARKET_KEPT, useKept } from '../stores/kept.ts'
import { useMarket } from '../stores/market.ts'
import { useSquad } from '../stores/squad.ts'
import { MarketCounters } from '../components/market/MarketCounters.tsx'
import { MarketFilters, MarketTable, useMarketSearch } from '../components/market/MarketSearch.tsx'
import { MarketTalks } from '../components/market/MarketTalks.tsx'

const PANES = ['search', 'negotiations', 'finances'] as const
type Pane = (typeof PANES)[number]

export function Market() {
  const career = useCareer((s) => s.career)
  const loadHome = useCareer((s) => s.loadHome)
  const { view, negotiations, load, loadNegotiations, version: viewVersion } = useMarket()
  const kept = useKept((k) => k.lists[MARKET_KEPT])
  // the Market pushed from the Home's notice of the club's moves has a Back to it; from its tab the stack is the Market alone
  const back = useNav((n) => (n.stack.length > 1 ? n.back : undefined))
  const pane = (kept?.pane ?? 'search') as Pane
  const search = useMarketSearch(pane === 'search')
  const setPane = (p: Pane) => useKept.getState().keep(MARKET_KEPT, { pane: p })
  const [talks, setTalks] = useState<number | null>(null)
  // the clone whose offer a row's key opened, with a free agent's demand read from his card
  const [offer, setOffer] = useState<{ cloneId: number; signing: { demandWageK: number; demandYears: number } | null } | null>(null)
  const finances = useFinances()
  const version = career?.version ?? -1
  useEffect(() => { void loadHome() }, [loadHome])
  useEffect(() => { if (version >= 0) { void load(version); void loadNegotiations(version) } }, [version, load, loadNegotiations])
  // read with the Market, so the Finances pane opens without waiting (P6)
  useEffect(() => { if (version >= 0) void finances.load(version) }, [version, finances.load])
  const mine = useMemo(() => buyerTalks(negotiations?.items), [negotiations])
  // a row's key, read from the stores so the rows keep one callback (P6): talks open go on in the dialog; another club's clone
  // opens the fee stage at once; a free agent's terms sheet waits for his card, which carries his demand (WM-96)
  const onOffer = useCallback((cloneId: number) => {
    const m = useMarket.getState()
    const row = m.view?.rows.find((r) => r.cloneId === cloneId)
    if (!row) return
    if (row.clubId !== null || buyerTalks(m.negotiations?.items).has(cloneId)) { setOffer({ cloneId, signing: null }); return }
    void useSquad.getState().refresh(cloneId, useCareer.getState().career?.version ?? -1)
      .then((card) => card.signing ? setOffer({ cloneId, signing: card.signing }) : useCard.getState().open(cloneId), () => useCard.getState().open(cloneId))
  }, [])
  if (!career) return null
  const items = negotiations?.items ?? []
  const waiting = items.filter((n) => n.turn === n.side)
  const talking = talks === null ? null : items.find((n) => n.negotiationId === talks) ?? null
  const w = view?.window ?? null
  // the tabs and their panes wait for the panel above them to hold the career's window day (none on a matchday), so no key moves
  // under a tap; the same day read again, after an offer, leaves them on screen
  const day = career.phase.name === 'summer-window' || career.phase.name === 'winter-window' ? career.phase.day ?? null : null
  const steady = view !== null && (viewVersion === version || (w?.day ?? null) === day) ? '' : ' invisible'
  // in a window each row offers; with the user's 12 talks open the offers wait (Negotiate goes on), and the line says why; WM-92,
  // WM-99: on a matchday or cup day the rows of clones at a club and of free agents offer alike
  const block = offerBlock({ user: career.userClubId, phase: career.phase, academy: false, talks: false, open: mine.size })
  const offerRow = offer === null ? null : view?.rows.find((r) => r.cloneId === offer.cloneId) ?? null
  const offerTalks = offer === null ? null : mine.get(offer.cloneId) ?? null
  return (
    <ScreenFrame
      name="market" title={t('market.title')} onBack={back} tabs={<TabBar current="market" />} wide="full"
      // the season's transfer news, moved here from Home
      action={<button type="button" className="btn btn-back t-label" data-testid="btn-open-transfers" onClick={() => useNav.getState().push({ name: 'transfers' })}>{t('market.transfers')}</button>}
    >
      <div className="market-board">
      <div className="market-rail">
      <MarketCounters view={view} wageRoomK={finances.finances?.wageRoomK ?? null} />
      <div role="tablist" className={`mb-4 grid grid-cols-3 gap-1 market-tabs${steady}`} aria-label={t('market.title')}>
        {PANES.map((p) => (
          <button
            key={p} type="button" role="tab" aria-selected={p === pane} data-testid={`tab-market-${p}`}
            className={`btn btn-back px-1 ${p === pane ? 'btn-primary' : ''}`} onClick={() => setPane(p)}
          >{p === 'negotiations' && waiting.length ? t('market.tab.negotiations-waiting', { count: waiting.length }) : t(`market.tab.${p}` as Key)}</button>
        ))}
      </div>
      <MarketFilters search={search} steady={steady} hidden={pane !== 'search'} limit={block === 'negotiation-limit' ? offerBlockText(block, career.phase, career.season) : null} />
      </div>
      <div className="market-main">
      <MarketTable search={search} career={career} mine={mine} steady={steady} hidden={pane !== 'search'} limited={block === 'negotiation-limit'} closed={block === 'no-club' || block === 'window-closed'} onOffer={onOffer} />
      <MarketTalks negotiations={negotiations} userClubId={career.userClubId} steady={steady} hidden={pane !== 'negotiations'} onNegotiate={setTalks} />
      <div className={steady} data-testid="market-finances" hidden={pane !== 'finances'} data-current={finances.finances !== null && finances.version === version}>
        {pane === 'finances' && <FinancesPane finances={finances.finances} contracts={finances.contracts} loans={finances.loans} />}
      </div>
      </div>
      </div>
      {talking && (
        <NegotiationDialog cloneId={talking.cloneId} name={talking.name} marketValueK={view?.rows.find((r) => r.cloneId === talking.cloneId)?.marketValueK ?? null}
          negotiation={talking} onClose={() => setTalks(null)} />
      )}
      {offer && offerRow && (offerTalks
        ? <NegotiationDialog cloneId={offer.cloneId} name={offerRow.name} marketValueK={offerRow.marketValueK} negotiation={offerTalks} onClose={() => setOffer(null)} />
        : offer.signing
          ? <TermsSheet cloneId={offer.cloneId} name={offerRow.name} demandWageK={offer.signing.demandWageK} demandYears={offer.signing.demandYears}
              negotiation={null} freeAgent onClose={() => setOffer(null)} />
          : <OfferSheet cloneId={offer.cloneId} name={offerRow.name} marketValueK={offerRow.marketValueK} loanFirst={offerRow.loanListed === true && !offerRow.listed} onClose={() => setOffer(null)} />)}
    </ScreenFrame>
  )
}
