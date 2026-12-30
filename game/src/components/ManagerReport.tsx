// WM-259: the panel "While you were away" on the Home, the manager's report of a Season end run on autopilot, built like
// WaitsNotice. It lists the matches he picked the side for and his lines in four groups (Sales, Loans, Contracts, Squad), each
// clone's name a key to his card while he is in the world; a group longer than six lines shows six and a key that shows the rest,
// then the first six again. The clones shown have their cards read ahead as ContractsNotice does.
import { useEffect, useState } from 'react'

import type { Key } from '../i18n/en.ts'
import { cloneNameText } from '../i18n/names.ts'
import { useClubName } from './club-name.ts'
import { formatCredits, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { useSquad } from '../stores/squad.ts'
import { MATCHDAYS, type NewspaperView } from '../worker/protocol.ts'
import { lineWithName } from './CardName.tsx'

type Report = NonNullable<NewspaperView['report']>
type Line = Report['lines'][number]
type GroupId = 'sales' | 'loans' | 'contracts' | 'squad'

const GROUPS: { id: GroupId; title: Key; kinds: readonly Line['kind'][] }[] = [
  { id: 'sales', title: 'home.report.sales', kinds: ['bid', 'forced-sale'] },
  { id: 'loans', title: 'home.report.loans', kinds: ['loan-out', 'loan-in'] },
  { id: 'contracts', title: 'home.report.contracts', kinds: ['renewal', 'purchase', 'signing', 'pre-contract'] },
  { id: 'squad', title: 'home.report.squad', kinds: ['youth', 'squad-signing', 'promoted', 'released'] },
]

/** A line's sentence with the clone's name as `{name}` and the money as the screen writes it. */
function lineText(line: Line, name: string, club: (id: number | null) => string): string {
  const fee = (k: number | null) => formatCredits(k ?? 0)
  const wage = (k: number | null) => formatCredits((k ?? 0) * MATCHDAYS)
  const years = line.years === null ? '' : t('news.n-years', { count: line.years })
  switch (line.kind) {
    case 'bid':
      if (line.outcome === 'done') {
        const key: Key = line.joins ? (line.joins.window === 'winter' ? 'home.report.bid.done.winter' : 'home.report.bid.done.summer') : 'home.report.bid.done'
        return t(key, { name, club: club(line.clubId), fee: fee(line.feeK) })
      }
      if (line.outcome === 'refused') return t('home.report.bid.refused', { offer: fee(line.offerK), club: club(line.clubId), name })
      if (line.outcome === 'fell-through') return t('home.report.bid.fell-through', { fee: fee(line.feeK), club: club(line.clubId), name })
      return line.askK === null
        ? t('home.report.bid.lapsed', { offer: fee(line.offerK), club: club(line.clubId), name })
        : t('home.report.bid.no-deal', { club: club(line.clubId), ask: fee(line.askK), name, offer: fee(line.offerK) })
    case 'forced-sale':
      return t('home.report.forced-sale', { name, club: club(line.clubId), fee: fee(line.feeK) })
    case 'loan-out':
      if (line.outcome === 'done') return t('home.report.loan-out.done', { name, club: club(line.clubId), share: line.share ?? 0 })
      if (line.outcome === 'refused') return t('home.report.loan-out.refused', { name, club: club(line.clubId) })
      if (line.outcome === 'fell-through') return t('home.report.loan-out.fell-through', { name, club: club(line.clubId) })
      return t('home.report.loan-out.no-deal', { club: club(line.clubId), name })
    case 'loan-in':
      if (line.outcome === 'done') return t('home.report.loan-in.done', { name, club: club(line.clubId), share: line.share ?? 0 })
      if (line.outcome === 'fell-through') return t('home.report.loan-in.fell-through', { name, club: club(line.clubId) })
      return t('home.report.loan-in.no-deal', { club: club(line.clubId), name })
    case 'renewal':
      if (line.outcome === 'done') return t('home.report.renewal.done', { name, years, wage: wage(line.wageK) })
      if (line.refusal === 'place') return t('home.report.renewal.refused-place', { name })
      return line.askK !== null && line.offerK !== null && line.askK > line.offerK
        ? t('home.report.renewal.no-deal', { name, ask: wage(line.askK), offer: wage(line.offerK) })
        : t('home.report.renewal.refused', { name })
    case 'purchase':
      return line.outcome === 'done'
        ? t('home.report.purchase.done', { name, club: club(line.clubId), fee: fee(line.feeK), years, wage: wage(line.wageK) })
        : t('home.report.purchase.no-deal', { club: club(line.clubId), name })
    case 'signing':
      return line.outcome === 'done'
        ? t('home.report.signing.done', { name, years, wage: wage(line.wageK) })
        : t('home.report.signing.no-deal', { name })
    case 'pre-contract':
      return line.outcome === 'done'
        ? t('home.report.pre-contract.done', { name, club: club(line.clubId), years, wage: wage(line.wageK) })
        : t('home.report.pre-contract.no-deal', { name, club: club(line.clubId) })
    case 'youth': return t('home.report.youth', { name })
    case 'squad-signing': return t('home.report.squad-signing', { name })
    case 'promoted': return t('home.report.promoted', { name })
    case 'released': return t('home.report.released', { name })
  }
}

export function ManagerReport({ report }: { report: Report | null }) {
  const mode = useNames((s) => s.mode)
  const club = useClubName()
  const version = useCareer((s) => s.career?.version ?? -1)
  const [open, setOpen] = useState<Partial<Record<GroupId, boolean>>>({})
  const groups = (report ? GROUPS : []).map((g) => {
    const all = report ? report.lines.filter((l) => g.kinds.includes(l.kind)) : []
    // Sales and Loans: the done lines first, then the others in the report's order
    const lines = g.id === 'sales' || g.id === 'loans'
      ? [...all.filter((l) => l.outcome === 'done'), ...all.filter((l) => l.outcome !== 'done')]
      : all
    return { ...g, lines }
  }).filter((g) => g.lines.length > 0)
  const shown = groups.flatMap((g) => (open[g.id] ? g.lines : g.lines.slice(0, 6)))
  const ids = [...new Set(shown.filter((l) => l.inWorld && l.name).map((l) => l.cloneId))]
  const idKey = ids.join(',')
  useEffect(() => { if (version >= 0 && ids.length) void useSquad.getState().readAhead(ids, version) }, [idKey, version])
  if (!report) return null
  if (report.matches === 0 && report.lines.length === 0) return null
  return (
    <section className="panel" data-testid="manager-report" aria-labelledby="manager-report-title">
      <h2 id="manager-report-title" className="t-heading m-0 mb-2">{t('home.report.title')}</h2>
      {report.matches > 0 && (
        <p className="m-0 mb-2" data-testid="report-matches">{t('home.report.matches', { count: report.matches })}</p>
      )}
      {groups.map((g) => {
        const expanded = open[g.id] === true
        const lines = expanded ? g.lines : g.lines.slice(0, 6)
        return (
          <div key={g.id} className="mb-2 last:mb-0" data-testid={`report-group-${g.id}`}>
            <h3 className="t-label m-0 mb-1 text-muted">{t(g.title)}</h3>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {lines.map((line, i) => {
                const name = line.name ? cloneNameText(line.name, mode) : t('news.the-clone')
                const cardId = line.inWorld && line.name ? line.cloneId : null
                return (
                  <li key={`${g.id}-${i}-${line.kind}-${line.cloneId}`} data-testid="report-line" data-kind={line.kind} data-outcome={line.outcome} data-clone={line.cloneId}>
                    {lineWithName((x) => lineText(line, x, club), cardId, name)}
                  </li>
                )
              })}
            </ul>
            {g.lines.length > 6 && (
              <button
                type="button" className="btn-text" data-testid={`btn-report-all-${g.id}`} aria-expanded={expanded}
                onClick={() => setOpen((s) => ({ ...s, [g.id]: !s[g.id] }))}
              >{expanded ? t('home.report.fewer') : t('home.report.all', { count: g.lines.length })}</button>
            )}
          </div>
        )
      })}
    </section>
  )
}
