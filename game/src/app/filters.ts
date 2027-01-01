// The folded filter panel: how many of the panel's filters are set and a one-line summary of them, for the Filters button that
// stands in for the panel below the desktop width. The role chips stay outside the panel: the role is not counted. Loan-listed
// joins the availability summary after Transfer-listed and Free agents. Contract ending after them.
import { formatCredits, positionCode, positionName, t } from '../i18n/t.ts'
import type { MarketFilterUi } from '../stores/market.ts'
import type { Slot } from '../worker/protocol.ts'

export interface Filters { count: number; summary: string; said: string }

const sum = (parts: string[], saidParts: string[]): Filters => ({
  count: parts.length,
  summary: parts.length ? parts.join(' · ') : t('filters.none'),
  said: saidParts.length ? saidParts.join(' · ') : t('filters.none'),
})

/** The Market search's panel: position, ages, highest value and wage, and the availability (transfer-listed, free agents, or both). */
export function marketFilters(f: MarketFilterUi): Filters {
  const parts: string[] = [], saidParts: string[] = []
  const add = (shown: string, said = shown) => { parts.push(shown); saidParts.push(said) }
  if (f.position) add(positionCode(f.position), positionName(f.position))
  if (f.minAge !== null && f.maxAge !== null) add(t('filters.ages', { min: f.minAge, max: f.maxAge }))
  else if (f.minAge !== null) add(t('filters.min-age', { min: f.minAge }))
  else if (f.maxAge !== null) add(t('filters.max-age', { max: f.maxAge }))
  const ages = f.minAge !== null && f.maxAge !== null ? 1 : 0
  if (f.maxValueK !== null) add(t('filters.max-value', { value: formatCredits(f.maxValueK) }))
  if (f.maxWageSeasonK !== null) add(t('filters.max-wage', { wage: formatCredits(f.maxWageSeasonK) }))
  // the availability boxes are one filter, Transfer-listed, Free agents, Loan-listed, Contract ending or any of them together
  const availability = [f.listedOnly ? t('market.listed') : '', f.freeOnly ? t('market.club.free') : '', f.loanOnly ? t('market.loan-listed') : '', f.expiringOnly ? t('market.expiring') : ''].filter(Boolean)
  if (availability.length) add(availability.join(', '))
  // the youngest and the oldest are two filters on one line of the summary
  return { ...sum(parts, saidParts), count: parts.length + ages }
}

/** The Squad's panel: the position, and the sort when it is not by name. */
export function squadFilters(position: Slot | null): Filters {
  return position ? sum([positionCode(position)], [positionName(position)]) : sum([], [])
}
