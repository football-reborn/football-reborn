// The player card's tabs: the attributes by category, the positions he can play, the statistics of his seasons and his contract.
import { Fragment, useState } from 'react'
import { ContractEndText } from '../ContractEndText.tsx'
import { Money } from '../Money.tsx'
import { seasonK } from '../wage.ts'
import { halfPoint } from '../RatingBadge.tsx'
import { ShirtMark, roleLabel, shownLevel } from '../RoleShirt.tsx'
import type { Key } from '../../i18n/en.ts'
import { useClubName } from '../club-name.ts'
import { CATEGORY_ORDER } from '../../i18n/profile.ts'
import { withShown } from '../../i18n/row-label.ts'
import { formatDecimal, formatFixed, positionName, t } from '../../i18n/t.ts'
import type { CloneCardView, Slot, VisibleCategory } from '../../worker/protocol.ts'
import { seasonYears } from '../../app/phase.ts'

/** Each visible category's 10 sub-attributes, in the pack's order (packages/contract CATEGORY_GROUPS). */
const ATTRS_OF: Record<string, string[]> = {
  technical: ['ballControl', 'dribbling', 'finishing', 'longShots', 'shortPassing', 'longPassing', 'crossing', 'heading', 'tackling', 'sliding'],
  physical: ['pace', 'acceleration', 'agility', 'balance', 'strength', 'stamina', 'elevation', 'reactions', 'flexibility', 'robustness'],
  mental: ['composure', 'workRate', 'leadership', 'flair', 'determination', 'aggression', 'bravery', 'stability', 'concentration', 'thinkingSpeed'],
  tactical: ['positioning', 'marking', 'offTheBall', 'anticipation', 'vision', 'decisions', 'communication', 'gameReading', 'tacticalDiscipline', 'gameManagement'],
  goalkeeping: ['reflexes', 'shotStopping', 'handling', 'parrying', 'aerialCommand', 'oneOnOnes', 'gkPositioning', 'distribution', 'sweeping', 'penaltySaving'],
}

/** Where each slot stands on the card's pitch (68 × 105, attack at the top). */
const X = { L: 14, C: 34, R: 54 } as const
const Y = { FW: 13, AM: 29, MF: 46, DM: 62, DF: 78 } as const

const AT: Record<Slot, [number, number]> = Object.fromEntries([
  ...(['FW', 'AM', 'MF', 'DM', 'DF'] as const).flatMap((line) => (['L', 'C', 'R'] as const).map((side) => [`${side}${line}`, [X[side], Y[line]]])),
  ['LIB', [34, 89]], ['GK', [34, 99]],
]) as Record<Slot, [number, number]>

export function Section({ title, id, children }: { title: string; id: string; children: React.ReactNode }) {
  return (
    <section className="panel flex flex-col gap-2" data-testid={`card-${id}`} aria-labelledby={`card-${id}-h`}>
      <h3 id={`card-${id}-h`} className="t-label m-0 text-muted">{title}</h3>
      {children}
    </section>
  )
}

type Tab = VisibleCategory | 'seasons' | 'contract'
const TABS: readonly Tab[] = [...CATEGORY_ORDER, 'seasons', 'contract']
const tabName = (tab: Tab): string => (tab === 'seasons' ? t('card.stats') : tab === 'contract' ? t('card.contract') : t(`cat.short.${tab}` as Key))
const tabLabel = (tab: Tab): string => (tab === 'seasons' ? t('card.stats') : tab === 'contract' ? t('card.contract') : t(`cat.${tab}` as Key))

function AttributeList({ card, keeper, cat }: { card: CloneCardView; keeper: boolean; cat: VisibleCategory }) {
  const stars = new Map(card.subAttributes.map((a) => [a.key, a.stars]))
  return (
    <ul id="card-attr-panel" className="attr-list m-0 list-none p-0" data-category={cat} aria-label={t(`cat.${cat}` as Key)}>
      {ATTRS_OF[cat].map((key) => {
        const v = stars.get(key) ?? 0.5
        return (
          <li key={key} className="attr-row">
            <span>{t(`attr.${key}` as Key)}</span>
            <span className={`t-data${!keeper && cat === 'goalkeeping' ? ' text-muted' : ''}`} data-testid={`card-attr-${key}`} data-stars={v}
              aria-label={t('stars.label', { stars: formatDecimal(v) })}>{t('stars.value', { stars: formatFixed(v, 1) })}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** The second column's tabs: the five categories' attributes, the seasons and the contract, one panel at a time. */
export function Details({ card, keeper, season }: { card: CloneCardView; keeper: boolean; season: number }) {
  const [tab, setTab] = useState<Tab>(keeper ? 'goalkeeping' : 'technical')
  return (
    <section className="panel card-details flex flex-col gap-2" data-testid="card-details" aria-label={t('card.details')}>
      <div className="card-tabs" role="tablist" aria-label={t('card.details')}>
        {TABS.map((c) => (
          <button
            key={c} type="button" role="tab" id={`card-tab-${c}`} className={`card-tab t-label${c === 'seasons' || c === 'contract' ? ' card-tab-wide' : ''}`}
            data-testid={c === 'seasons' || c === 'contract' ? `tab-${c}` : `tab-attr-${c}`} aria-selected={c === tab}
            aria-controls="card-tab-panel" aria-label={withShown(tabName(c), tabLabel(c))} onClick={() => setTab(c)}
          >{tabName(c)}</button>
        ))}
      </div>
      <div id="card-tab-panel" role="tabpanel" aria-labelledby={`card-tab-${tab}`} data-tab={tab}>
        {tab === 'seasons' ? <Stats card={card} season={season} /> : tab === 'contract' ? <Contract card={card} /> : <AttributeList card={card} keeper={keeper} cat={tab} />}
      </div>
    </section>
  )
}

export function Positions({ card }: { card: CloneCardView }) {
  const shown = card.proficiency.map((p) => ({ slot: p.slot, level: shownLevel(p.level, p.learned) })).filter((p) => p.level >= 2)
  return (
    <Section title={t('card.positions')} id="positions">
      <div className="card-positions">
        <svg className="card-pitch" viewBox="0 0 68 105" role="img" aria-label={shown.map((p) => `${positionName(p.slot)} ${roleLabel(p.level, null)}`).join(', ')}>
          <polygon points="0,0 68,0 68,105 0,105" className="pitch-grass" />
          {Array.from({ length: 5 }, (_, i) => <polygon key={i} points={`0,${i * 21} 68,${i * 21} 68,${i * 21 + 10.5} 0,${i * 21 + 10.5}`} className="pitch-band" />)}
          <polygon points="2,52.1 66,52.1 66,52.9 2,52.9" className="pitch-mark" />
          <polygon points="14,86.5 54,86.5 54,87.3 14,87.3" className="pitch-mark" />
          <polygon points="14,17.7 54,17.7 54,18.5 14,18.5" className="pitch-mark" />
          {shown.map((p) => (
            <g key={p.slot} data-testid={`card-slot-${p.slot}`} data-level={p.level}>
              <ShirtMark level={p.level} x={AT[p.slot][0]} y={AT[p.slot][1]} size={12} />
            </g>
          ))}
        </svg>
        <ul className="shirt-key m-0 list-none p-0 t-label text-muted">
          {[4, 3, 2].map((level) => (
            <li key={level} className="flex items-center gap-2">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><ShirtMark level={level} x={12} y={12} size={24} /></svg>
              {t(`card.shirt-key.${level}` as Key)}
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}

function Stats({ card, season }: { card: CloneCardView; season: number }) {
  const clubName = useClubName()
  const clubOf = (id: number | null) => clubName(id) || t('card.no-club')
  const dash = t('card.no-rating'), s = card.season
  const num = (value: number) => t('card.number', { value })
  // WM-148: the average of the season in play, of a past season and of the career; a dash with no start, or for a past row an old
  // save wrote. A past season keeps no won, drawn or lost, so its row shows a dash there
  const rating = (value: number | null) => (value === null ? dash : t('card.rating', { value: halfPoint(value) }))
  // WM-113: each move under the row of its season, oldest first, the club left and the club joined and the fee or free
  const bySeason = new Map<number, CloneCardView['transfers']>()
  for (const m of card.transfers) bySeason.set(m.season, [...(bySeason.get(m.season) ?? []), m])
  const moved = (n: number) => (bySeason.has(n) ? ' stats-moved' : '')
  const splitClass = (n: number, i: number, count: number) => (i < count - 1 || bySeason.has(n) ? ' stats-moved' : '')
  const moves = (n: number) => (bySeason.get(n) ?? []).map((m, i, all) => (
    <tr key={`move-${i}`} className={`stats-move${i === all.length - 1 ? ' stats-move-last' : ''}`} data-testid={`card-move-${n}-${i}`}
      data-from={m.fromClubId ?? ''} data-to={m.toClubId ?? ''} data-fee={m.feeK} data-loan={m.loan}>
      <td />
      <td colSpan={7}><div className="stats-move-line">
        {t('card.move', { from: clubOf(m.fromClubId), to: clubOf(m.toClubId) })}{' · '}
        {m.loan
          ? <span data-testid={`card-move-${n}-${i}-fee`}>{t(m.loan === 'loan' ? 'card.move.loan' : 'card.move.loan-return')}</span>
          : m.feeK ? <Money k={m.feeK} testId={`card-move-${n}-${i}-fee`} /> : <span data-testid={`card-move-${n}-${i}-fee`}>{t('card.move.free')}</span>}
      </div></td>
    </tr>
  ))
  const seasonRow = s.clubs.length
    ? s.clubs.map((c, i) => (
        <tr key={c.clubId} className={`stats-now${splitClass(season, i, s.clubs.length)}`}
          data-testid={i === 0 ? 'card-season' : `card-season-club-${c.clubId}`} data-club={c.clubId}>
          {i === 0 ? <th scope="row">{seasonYears(season)}</th> : <th scope="row"><span className="sr-only">{seasonYears(season)}</span></th>}
          <td className="stats-club">{clubOf(c.clubId)}</td>
          <td data-testid={i === 0 ? 'card-season-starts' : undefined}>{num(c.starts)}</td>
          <td data-testid={i === 0 ? 'card-season-goals' : undefined}>{num(c.goals)}</td>
          <td data-testid={i === 0 ? 'card-season-average' : undefined}>{rating(c.averageRating)}</td>
          <td data-testid={i === 0 ? 'card-season-won' : undefined}>{num(c.won)}</td>
          <td data-testid={i === 0 ? 'card-season-drawn' : undefined}>{num(c.drawn)}</td>
          <td data-testid={i === 0 ? 'card-season-lost' : undefined}>{num(c.lost)}</td>
        </tr>
      ))
    : (
        <tr className={`stats-now${moved(season)}`} data-testid="card-season">
          <th scope="row">{seasonYears(season)}</th><td className="stats-club">{clubOf(card.row.clubId)}</td>
          <td data-testid="card-season-starts">{num(s.starts)}</td><td data-testid="card-season-goals">{num(s.goals)}</td>
          <td data-testid="card-season-average">{rating(s.averageRating)}</td>
          <td data-testid="card-season-won">{num(s.won)}</td><td data-testid="card-season-drawn">{num(s.drawn)}</td><td data-testid="card-season-lost">{num(s.lost)}</td>
        </tr>
      )
  return (
    <div className="stats-scroll -mx-1" data-testid="card-stats">
        <table className="stats-table t-data">
          <thead className="t-label text-muted">
            <tr>
              <th scope="col">{t('card.col.season')}</th><th scope="col">{t('card.col.club')}</th>
              <th scope="col" title={t('card.starts')}>{t('card.col.starts')}</th><th scope="col" title={t('card.goals')}>{t('card.col.goals')}</th>
              <th scope="col" title={t('card.average')}>{t('card.col.average')}</th>
              <th scope="col" title={t('card.won')}>{t('card.col.won')}</th><th scope="col" title={t('card.drawn')}>{t('card.col.drawn')}</th>
              <th scope="col" title={t('card.lost')}>{t('card.col.lost')}</th>
            </tr>
          </thead>
          <tbody>
            {seasonRow}
            {moves(season)}
            {/* a season just finished is already among the past ones until the next begins: its row above, with won, drawn and lost, stands alone */}
            {card.seasons.filter((r) => r.season !== season).reverse().map((r) => (
              <Fragment key={r.season}>
                {r.clubs.length
                  ? r.clubs.map((c, i) => (
                      <tr key={c.clubId} className={splitClass(r.season, i, r.clubs.length).trim() || undefined}
                        data-testid={i === 0 ? `card-past-${r.season}` : `card-past-${r.season}-club-${c.clubId}`} data-club={c.clubId}>
                        {i === 0 ? <th scope="row">{seasonYears(r.season)}</th> : <th scope="row"><span className="sr-only">{seasonYears(r.season)}</span></th>}
                        <td className="stats-club">{clubOf(c.clubId)}</td>
                        <td>{num(c.starts)}</td><td>{num(c.goals)}</td>
                        <td data-testid={i === 0 ? `card-past-${r.season}-average` : undefined}>{rating(c.averageRating)}</td>
                        <td>{dash}</td><td>{dash}</td><td>{dash}</td>
                      </tr>
                    ))
                  : (
                      <tr className={moved(r.season).trim() || undefined} data-testid={`card-past-${r.season}`}>
                        <th scope="row">{seasonYears(r.season)}</th><td className="stats-club">{clubOf(r.clubId)}</td>
                        <td>{num(r.starts)}</td><td>{num(r.goals)}</td>
                        <td data-testid={`card-past-${r.season}-average`}>{rating(r.averageRating)}</td><td>{dash}</td><td>{dash}</td><td>{dash}</td>
                      </tr>
                    )}
                {moves(r.season)}
              </Fragment>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t('card.career')}</th><td />
              <td data-testid="card-career-starts">{num(card.career.starts)}</td><td data-testid="card-career-goals">{num(card.career.goals)}</td>
              <td data-testid="card-career-average">{rating(card.career.averageRating)}</td><td /><td /><td />
            </tr>
          </tfoot>
        </table>
    </div>
  )
}

function Contract({ card }: { card: CloneCardView }) {
  const row = card.row
  return (
    <div className="flex flex-col gap-2" data-testid="card-contract">
      {/* the market value is under the name, in the card's first column; the tab holds the contract alone */}
      <div className="contract-facts">
        {row.wageK !== null && row.contractEnd !== null && <>
          <span className="t-label text-muted">{t('card.wage')}</span>
          <span data-testid="card-wage" className="flex flex-wrap gap-x-2">
            <span><Money k={seasonK(row.wageK)} testId="card-wage-season" /> {t('money.a-season')}</span>
          </span>
          <span className="t-label text-muted">{t('card.until')}</span>
          <span className="t-data" data-testid="card-until"><ContractEndText season={row.contractEnd} /></span>
        </>}
      </div>
      {(row.wageK === null || row.contractEnd === null) && <p className="m-0" data-testid="card-free">{row.academy ? t('card.academy') : t('card.free')}</p>}
    </div>
  )
}
