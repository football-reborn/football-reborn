// The Market tab's Finances pane (WM-43, WM-87, WM-100…WM-108): the season's opening budget, the money in by source and out, the
// change and the budget now, for this season and, once there is one, the last; with fees agreed for clones who join in the next
// window (WM-245), how much of the budget they commit.
//
// Then the club: its wage bill a season, the wage room WM-108's rule leaves it, popularity in stars (P7), capacity, the average
// home attendance and the shirt sponsor's contract (WM-239) with the logo and link of the list in force (runtime-design §12.10).
//
// Contracts is PlayerTable in the engine's order, the shortest contract first, with no head marked until one is tapped; the line
// under each row holds the last season, the wage a season and, in the last season, the demand. A youth agreement in its last season
// reads Academy · its end. A name opens the clone's card, where Renew contract opens the talks; a Renew key on the row opens them
// there. Loans lists the club's loans in and out, with the other club and the user's part of the wage.
import { useCallback, useMemo, useState } from 'react'

import { useNav } from '../app/screens.ts'
import { cloneNameText } from '../i18n/names.ts'
import { useClubName } from './club-name.ts'
import type { Key } from '../i18n/en.ts'
import { formatCount, formatFixed, formatStars, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useMarket } from '../stores/market.ts'
import { useNames } from '../stores/names.ts'
import type { ContractsView, FinancesView, LedgerView, LoanRowView, LoansView } from '../worker/protocol.ts'
import { ContractEndText } from './ContractEndText.tsx'
import { CardName } from './CardName.tsx'
import { PlayerTable, TableCells, type HeadExtra } from './PlayerTable.tsx'
import { nextSort, sortRows, type TableSort, type TableSortKey } from './player-table.ts'
import { Money } from './Money.tsx'
import { SponsorMark } from './SponsorMark.tsx'
import { TermsSheet } from './TermsSheet.tsx'
import { writeSquadView } from './LineupEditor.tsx'
import { seasonK, wageText } from './wage.ts'

type Line = keyof LedgerView
const IN: readonly Line[] = ['mediaEqualK', 'mediaPopularityK', 'mediaMeritK', 'ticketsK', 'cupsK', 'sponsorK', 'commercialK', 'feesInK']
const OUT: readonly Line[] = ['runningK', 'wagesK', 'feesOutK', 'releaseK']
const sum = (l: LedgerView, lines: readonly Line[]) => lines.reduce((a, k) => a + l[k], 0)


export function FinancesPane({ finances, contracts, loans }: { finances: FinancesView | null; contracts: ContractsView | null; loans: LoansView | null }) {
  if (!finances) return null
  const f = finances, last = f.last
  const row = (label: string, line: Line) => (
    <tr key={line} data-testid={`finances-${line}`} data-k={f.ledger[line]} data-last={last ? last.ledger[line] : undefined}>
      <th scope="row" className="stats-club">{label}</th><td><Money k={f.ledger[line]} /></td>{last && <td><Money k={last.ledger[line]} /></td>}
    </tr>
  )
  const total = (id: string, label: string, now: number, before: number | null, signed = false) => (
    <tr data-testid={`finances-${id}`} data-k={now} data-last={before ?? undefined}>
      <th scope="row" className="stats-club">{label}</th>
      <td className={signed && now < 0 ? 'text-danger' : undefined}><Money k={now} signed={signed} /></td>
      {before !== null && <td className={signed && before < 0 ? 'text-danger' : undefined}><Money k={before} signed={signed} /></td>}
    </tr>
  )
  const cols = last ? 3 : 2
  const average = (attendance: number, matches: number) => (matches > 0 ? formatCount(attendance / matches) : '—')
  // before any money has moved in the first season, the empty line stands in the table's place
  const empty = !last && IN.every((k) => f.ledger[k] === 0) && OUT.every((k) => f.ledger[k] === 0)
  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="fin-flows">
        <h2 id="fin-flows" className="t-label m-0 mb-2 text-muted">{t('finances.flows')}</h2>
        {empty ? (
          <p className="m-0 text-muted" data-testid="finances-empty">{t('finances.empty')}</p>
        ) : (
          <div className="stats-scroll">
            <table className="stats-table" data-testid="finances-table">
              <thead>
                <tr>
                  <th scope="col">{t('finances.line')}</th>
                  <th scope="col" className="stats-now">{t('finances.season', { season: f.season })}</th>
                  {last && <th scope="col">{t('finances.season', { season: last.season })}</th>}
                </tr>
              </thead>
              <tbody>
                {total('opening-row', t('finances.opening'), f.ledger.startK, last ? last.ledger.startK : null)}
                <tr><th scope="rowgroup" colSpan={cols} className="stats-club text-muted">{t('finances.in')}</th></tr>
                {IN.map((k) => row(t(`finances.${k}` as Key), k))}
                {total('in', t('finances.total-in'), sum(f.ledger, IN), last ? sum(last.ledger, IN) : null)}
                <tr><th scope="rowgroup" colSpan={cols} className="stats-club text-muted">{t('finances.out')}</th></tr>
                {OUT.map((k) => row(t(`finances.${k}` as Key), k))}
                {total('out', t('finances.total-out'), sum(f.ledger, OUT), last ? sum(last.ledger, OUT) : null)}
              </tbody>
              <tfoot>
                {total('closing', t('finances.closing'), f.budgetK, last ? last.budgetK : null)}
                {total('change', t('finances.change'), f.budgetK - f.ledger.startK, last ? last.budgetK - last.ledger.startK : null, true)}
              </tfoot>
            </table>
          </div>
        )}
      </section>
      <section className="panel m-0" aria-labelledby="fin-club">
        <h2 id="fin-club" className="t-label m-0 mb-2 text-muted">{t('finances.club')}</h2>
        <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-1 min-[700px]:grid-cols-3">
          <div className="col-span-full"><dt className="t-label text-muted">{t('market.wage-bill')}</dt><dd className="m-0"><Money k={seasonK(f.wageBillK)} testId="finances-wage-bill" /></dd></div>
          {f.wageRoomK !== null && (
            <>
              <div className="col-span-full">
                <dt className="t-label text-muted">{t('finances.wage-budget')}</dt>
                <dd className="m-0 t-data" data-testid="finances-wage-budget" data-k={seasonK(f.wageBillK) + f.wageRoomK}><Money k={seasonK(f.wageBillK) + f.wageRoomK} /></dd>
              </div>
              <div className="col-span-full">
                <dt className="t-label text-muted">{t('finances.wage-room')}</dt>
                <dd className={`m-0 t-data ${f.wageRoomK < 0 ? 'text-danger' : ''}`} data-testid="finances-wage-room" data-k={f.wageRoomK}><Money k={f.wageRoomK} signed /></dd>
                <dd className="t-note m-0 text-muted" data-testid="finances-wage-room-how">{t('finances.wage-room-how')}</dd>
              </div>
            </>
          )}
          <div><dt className="t-label text-muted">{t('finances.popularity')}</dt><dd className="m-0 t-data" data-testid="finances-popularity" aria-label={`${t('finances.popularity')} ${formatStars(f.popularity).label}`}>{formatFixed(f.popularity, 1)}</dd></div>
          <div><dt className="t-label text-muted">{t('finances.capacity')}</dt><dd className="m-0 t-data" data-testid="finances-capacity">{formatCount(f.capacity)}</dd></div>
          <div>
            <dt className="t-label text-muted">{t('finances.attendance')}</dt>
            <dd className="m-0 t-data" data-testid="finances-attendance">{average(f.attendance, f.homeMatches)}</dd>
          </div>
          {f.sponsor && (
            <>
              <div>
                <dt className="t-label text-muted">{t('finances.sponsor')}</dt>
                <dd className="m-0 min-w-0"><SponsorMark brand={f.sponsor.brand} testId="finances-sponsor" link /></dd>
              </div>
              <div><dt className="t-label text-muted">{t('finances.sponsor-fee')}</dt><dd className="m-0"><Money k={f.sponsor.feeK} testId="finances-sponsor-fee" /></dd></div>
              <div>
                <dt className="t-label text-muted">{t('finances.sponsor-until')}</dt>
                <dd className="m-0 t-data" data-testid="finances-sponsor-until" data-season={f.sponsor.until}>{t('finances.sponsor-season', { season: f.sponsor.until })}</dd>
              </div>
            </>
          )}
        </dl>
      </section>
      {loans && (loans.in.length > 0 || loans.out.length > 0) && <LoansTable loans={loans} />}
      <ContractsTable contracts={contracts} loans={loans} />
    </div>
  )
}

type ContractRow = ContractsView['rows'][number]

/** Contracts' line under the rows, named once in the head; in the engine's order, the shortest contract first, the contract's end
 *  carries the sort's mark. */
/** the heads are read when the table is drawn, so a language change renames them. */
const contractsExtra = (): readonly HeadExtra[] => [{ key: 'until', label: t('table.extra.until') }, { key: 'wage', label: t('table.extra.wage') }]

/** Contracts on the draft's table; the rows keep the engine's order until a head is tapped. Only the contracts ending this season or
 *  next, with the season on the table, a Renew key at his demand and All contracts under it. */
function ContractsTable({ contracts, loans }: { contracts: ContractsView | null; loans: LoansView | null }) {
  const mode = useNames((s) => s.mode)
  const season = useCareer((s) => s.career?.season ?? 1)
  const openIds = new Set((useMarket((s) => s.negotiations?.items) ?? []).map((n) => n.cloneId))
  const [sort, setSort] = useState<TableSort | null>(null)
  const [renewing, setRenewing] = useState<ContractRow | null>(null)
  const onSort = useCallback((key: TableSortKey) => setSort((x) => nextSort(x ?? { key: key === 'name' ? 'age' : 'name', desc: false }, key)), [])
  // a clone here on loan is left out: his contract is his owner's
  const rows = useMemo(() => {
    const borrowed = new Set((loans?.in ?? []).map((l) => l.row.cloneId))
    return (contracts?.rows ?? []).filter((r) => r.row.contractEnd !== null && r.row.contractEnd <= season + 1 && !borrowed.has(r.row.cloneId))
  }, [contracts, loans, season])
  const byClone = new Map(rows.map((r) => [r.row.cloneId, r]))
  const shown = useMemo(() => (sort ? sortRows(rows.map((r) => r.row), sort, mode).map((r) => byClone.get(r.cloneId)!) : rows), [rows, sort, mode])
  const extra = contractsExtra()
  const extraByEnd: readonly HeadExtra[] = [{ ...extra[0], sorted: 'asc' }, extra[1]]
  return (
    <div data-testid="finances-contracts-table" data-season={season}>
      <h2 id="fin-contracts" className="t-label m-0 mb-2 text-muted">{t('finances.contracts')}</h2>
      {contracts !== null && rows.length === 0
        ? <p className="m-0 text-muted" data-testid="finances-contracts-none">{t('finances.contracts-none')}</p>
        : (
          <PlayerTable
            rows={shown.map((r) => r.row)} sort={sort} onSort={onSort} pageKey={shown} action
            ids={{ section: 'finances-contracts-list', head: 'contracts-head', rows: 'finances-contracts', more: 'btn-contracts-more' }} label={{ by: 'fin-contracts' }}
            extra={sort ? extra : extraByEnd}
            renderRow={(row) => <ContractLine key={row.cloneId} r={byClone.get(row.cloneId)!} name={cloneNameText(row.name, mode)} season={season} canRenew={!openIds.has(row.cloneId)} onRenew={setRenewing} />}
          />
        )}
      <button
        type="button" className="btn mt-2" data-testid="btn-all-contracts"
        onClick={() => { writeSquadView('contract'); useNav.getState().reset({ name: 'squad' }) }}
      >{t('finances.all-contracts')}</button>
      {renewing && renewing.demandWageK !== null && renewing.demandYears !== null && (
        <TermsSheet
          cloneId={renewing.row.cloneId} name={renewing.row.name} demandWageK={renewing.demandWageK} demandYears={renewing.demandYears}
          negotiation={null} renewsUntil={renewing.row.contractEnd} row={renewing.row} onClose={() => setRenewing(null)}
        />
      )}
    </div>
  )
}

function ContractLine({ r, name, season, canRenew, onRenew }: { r: ContractRow; name: string; season: number; canRenew: boolean; onRenew: (r: ContractRow) => void }) {
  return (
    <li className="dt-row" data-testid="contract-row" data-clone={r.row.cloneId} data-until={r.row.contractEnd ?? undefined} data-last-season={r.lastSeason} data-academy={r.row.academy || undefined}>
      <div className="dt-cells">
        <TableCells
          row={r.row}
          name={<span className="dt-dna font-semibold"><CardName cloneId={r.row.cloneId} name={name} /></span>}
          cols={[
            { key: 'until', node: <span data-testid="contract-until">{r.row.academy && r.lastSeason
              ? <>{t('card.academy')}{' · '}<ContractEndText season={season} /></>
              : r.row.contractEnd === null ? t('card.academy') : <ContractEndText season={r.row.contractEnd} />}</span> },
            { key: 'wage', node: r.row.wageK !== null && <Money k={seasonK(r.row.wageK)} testId="contract-wage" /> },
          ]}
          marks={[
            r.demandWageK !== null && r.demandYears !== null && (
              <span key="demand" className="text-accent" data-testid="contract-demand" data-k={seasonK(r.demandWageK)}>
                {t('finances.demand', { wage: wageText(r.demandWageK), years: r.demandYears, count: r.demandYears })}
              </span>
            ),
          ]}
        />
      </div>
      {r.lastSeason && canRenew
        ? <button type="button" className="btn dt-pick" data-testid={`btn-contract-renew-${r.row.cloneId}`} onClick={() => onRenew(r)}>{t('finances.renew')}</button>
        : <span className="dt-pick-gap" />}
    </li>
  )
}

type LoanItem = { loan: LoanRowView; direction: 'in' | 'out' }

/** the club's loans, in first then out, in the engine's order; no sort beyond it. */
function LoansTable({ loans }: { loans: LoansView }) {
  const mode = useNames((s) => s.mode)
  const clubName = useClubName()
  const items: LoanItem[] = [
    ...loans.in.map((loan) => ({ loan, direction: 'in' as const })),
    ...loans.out.map((loan) => ({ loan, direction: 'out' as const })),
  ]
  const byClone = new Map(items.map((i) => [i.loan.row.cloneId, i]))
  /** Loans' line under the rows, named once in the head: the other club and the user's part of the wage a season. */
  const extra: readonly HeadExtra[] = [{ key: 'club', label: t('table.extra.club') }, { key: 'your-part', label: t('table.extra.your-part') }]
  return (
    <PlayerTable
      rows={items.map((i) => i.loan.row)} sort={null} pageKey={loans}
      ids={{ section: 'finances-loans-table', head: 'loans-head', rows: 'finances-loans', more: 'btn-loans-more' }} label={{ by: 'fin-loans' }}
      heading={<h2 id="fin-loans" className="t-label m-0 text-muted">{t('finances.loans')}</h2>} extra={extra}
      renderRow={(row) => {
        const item = byClone.get(row.cloneId)!
        const otherId = item.direction === 'in' ? item.loan.ownerId : item.loan.borrowerId
        return (
          <LoanLine key={`${item.direction}-${row.cloneId}`} l={item.loan} direction={item.direction}
            otherName={clubName(otherId)} name={cloneNameText(row.name, mode)} />
        )
      }}
    />
  )
}

function LoanLine({ l, direction, otherName, name }: { l: LoanRowView; direction: 'in' | 'out'; otherName: string; name: string }) {
  return (
    <li
      className="dt-row" data-testid="loan-row" data-clone={l.row.cloneId} data-direction={direction} data-share={l.share}
      data-owner={l.ownerId} data-borrower={l.borrowerId} data-until={l.untilSeason}
    >
      <div className="dt-cells">
        <TableCells
          row={l.row}
          name={<span className="dt-dna font-semibold"><CardName cloneId={l.row.cloneId} name={name} /></span>}
          cols={[
            { key: 'club', node: <span>{otherName}</span> },
            { key: 'your-part', node: <Money k={seasonK(l.partK)} testId="loan-part" /> },
          ]}
          marks={[
            <span className="text-accent" key="loan">
              {t(direction === 'in' ? 'finances.loan-in' : 'finances.loan-out', { club: otherName, share: l.share })}
            </span>,
          ]}
        />
      </div>
    </li>
  )
}
