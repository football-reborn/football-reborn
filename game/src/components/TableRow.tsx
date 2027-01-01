// TableRow: a clone's row in the shared table, on the squad's list and on the Market's search.
import { memo, type ReactNode } from 'react'
import { CloneName } from './CloneName.tsx'
import { InjuryTag } from './InjuryTag.tsx'
import { Money } from './Money.tsx'
import { PositionCode, ReadAs } from './PositionCode.tsx'
import { SaleMark } from './SaleMark.tsx'
import { TableCells } from './PlayerTable.tsx'
import type { Key } from '../i18n/en.ts'
import { cloneNameText } from '../i18n/names.ts'
import { cloneRowLabel, withShown } from '../i18n/row-label.ts'
import { formatFixed, formatMoney, positionCode, positionName, t } from '../i18n/t.ts'
import { useNames } from '../stores/names.ts'
import type { CloneRowView, TalksMarkView } from '../worker/protocol.ts'

/** a Market row's own key: an offer for another club's clone, a contract for a free agent, or Negotiate once talks are open. */
export type RowAction = 'offer' | 'sign' | 'negotiate'

interface RowProps {
  row: CloneRowView; onOpen: (cloneId: number) => void; club?: string
  action?: RowAction | null; actionDisabled?: boolean; onAction?: (cloneId: number) => void
  /** a tag for the row, as the user's pending arrival on the Market's search. */
  note?: string
  /** on the Market's search, another club's purchase is open for the clone (beside Listed), and why the row offers no key. */
  inTalks?: boolean; bar?: TalksMarkView['bar']
  /** the key of an offer for a clone who moved this season. */
  next?: boolean
  /** WM-245: on the Market's search, a free agent's signing agreed on a matchday joins as this window opens. */
  joins?: 'winter' | 'summer'
  /** Search's rows show no shirt number. */
  shirt?: boolean
  /** in a table whose rows end in a key, a row with none keeps the key's room, so its value stays in the column. */
  keyGap?: boolean
  /** the row's one status line, drawn as its first mark, with its state. */
  status?: { state: string; node: ReactNode; text: string; /** the line already says he is not for sale, so the row draws no tag. */ notForSale?: boolean } | null
  /** the row's line under the numbers holds the value alone, with no club or Free agent. */
  noClub?: boolean
  /** on the Market's search, a clone at a club in the last season of his contract. */
  expiring?: boolean
}

/** a clone's row in the shared table: the shirt and the name the switch shows lead, the list's own figures on the line under it (the
 *  club or free agent, cut first when the line is short, and the value, named once in the head (`SQUAD_EXTRA`, Search's in
 *  `Market.tsx`); then Academy, For sale, In talks and why no offer opens, an injury and a deal waiting for a window; the wage and
 *  the contract's end are on the card), and the row's key at its end, as the draft's Pick. Another club's clone shows no condition.
 *  One key; Offer opens the offer sheet. */
export const TableRow = memo(function TableRow({ row, onOpen, club, action = null, actionDisabled = false, onAction, note, inTalks = false, bar = null, next = false, joins, shirt = true, keyGap = false, status = null, noClub = false, expiring = false }: RowProps) {
  const mode = useNames((s) => s.mode)
  const name = cloneNameText(row.name, mode)
  const at = row.at && row.at.slot !== row.mainPosition ? row.at : null
  const shownClub = noClub ? null : club !== undefined || row.clubId === null ? club ?? t('squad.free') : null
  const marks = [
    status?.text,
    at && t('squad.at', { position: positionName(at.slot), level: t(`lineup.fit.${at.band}` as Key) }),
    row.academy && t('squad.academy'),
    row.listed && (row.askingK === null ? t('squad.listed') : t('squad.listed-asking', { sale: t('squad.listed'), price: formatMoney(row.askingK) })),
    row.loanListed && t('squad.loan-listed'),
    expiring && t('market.expiring'),
    row.notForSale && !status?.notForSale && t('squad.not-for-sale'),
    inTalks && t('market.in-talks'),
    bar && t(`market.bar.${bar}` as Key),
    joins && t(`signing.joins.${joins}`),
    row.injuredFor > 0 && t('injury.out', { count: row.injuredFor }),
    note,
  ]
  const label = cloneRowLabel({
    names: [name], shirt: shirt && row.shirt !== null ? row.shirt : null, position: positionName(row.mainPosition), age: row.age,
    categories: row.categories.map((c) => ({ category: c.category, value: formatFixed(c.stars, 1) })),
    club: shownClub, value: formatMoney(row.marketValueK), marks,
  })
  const actionText = action ? t(action === 'negotiate' ? 'decisions.negotiate' : action === 'sign' ? 'market.row-sign' : next ? 'market.row-offer-next' : 'market.row-offer') : ''
  const actionLabel = action ? t((action === 'offer' && next ? 'market.row-offer-next-label' : `market.row-${action}-label`) as Key, { name }) : ''
  return (
    <li className="dt-row">
      <button
        type="button" className="row-btn dt-cells" data-testid={`row-clone-${row.cloneId}`} data-role={row.role} data-position={row.mainPosition}
        data-age={row.age} data-shirt={row.shirt ?? ''} data-academy={row.academy} data-value={row.marketValueK} aria-label={label}
        onClick={() => onOpen(row.cloneId)}
      >
        <TableCells
          row={row}
          name={<>
            {shirt && <span className="shirt t-data" data-testid="row-shirt">{row.shirt === null ? t('card.no-rating') : t('card.number', { value: row.shirt })}</span>}
            <span className="dt-dna font-semibold" data-testid="row-name"><CloneName name={row.name} /></span>
          </>}
          // Search's club and value under their labels; another club's value in the last cell of the numbers' line
          cols={noClub
            ? [{ key: 'value', node: <Money k={row.marketValueK} testId="row-value" /> }]
            : club !== undefined || row.clubId === null
              ? [{ key: 'club', node: club ? <span data-testid="row-club">{club}</span> : t('squad.free') }, { key: 'value', node: <Money k={row.marketValueK} testId="row-value" /> }]
              : undefined}
          cell={!noClub && club === undefined && row.clubId !== null ? <Money k={row.marketValueK} testId="row-value" /> : undefined} cellKey="value"
          marks={[
            status && <span className="row-status" data-testid="row-status" data-state={status.state}>{status.node}</span>,
            at && <span data-testid="row-at" data-band={at.band}><ReadAs shown={t('squad.at', { position: positionCode(at.slot), level: t(`lineup.fit.${at.band}` as Key) })} said={t('squad.at', { position: positionName(at.slot), level: t(`lineup.fit.${at.band}` as Key) })} /></span>,
            row.academy && t('squad.academy'),
            row.listed && <SaleMark askingK={row.askingK} markId="row-sale-mark" wordId="row-listed" priceId="row-asking" />,
            row.loanListed && <span className="text-accent" data-testid="row-loan-listed">{t('squad.loan-listed')}</span>,
            expiring && <span className="text-muted" data-testid="expiring-mark">{t('market.expiring')}</span>,
            row.notForSale && !status?.notForSale && <span className="text-muted" data-testid="row-not-for-sale">{t('squad.not-for-sale')}</span>,
            inTalks && <span className="tag tag-quiet" data-testid="row-in-talks">{t('market.in-talks')}</span>,
            bar && <span className="text-muted" data-testid="row-bar" data-bar={bar}>{t(`market.bar.${bar}` as Key)}</span>,
            joins && <span className="text-muted" data-testid="row-joins" data-window={joins}>{t(`signing.joins.${joins}`)}</span>,
            row.injuredFor > 0 && <InjuryTag matchdays={row.injuredFor} plain />,
            note && <span className="text-accent" data-testid="row-pending">{note}</span>,
          ]}
        />
      </button>
      {action && onAction && (
        <button
          type="button" className="btn dt-pick" data-testid={`btn-market-${action === 'negotiate' ? 'negotiate' : 'offer'}-${row.cloneId}`} data-kind={action}
          data-next={action === 'offer' && next ? 'true' : undefined}
          aria-label={withShown(actionText, actionLabel)} disabled={actionDisabled} onClick={() => onAction(row.cloneId)}
        >{actionText}</button>
      )}
      {!(action && onAction) && keyGap && <span className="dt-pick-gap" />}
    </li>
  )
})
