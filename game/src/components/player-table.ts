// The order of a table of clones (the draft's, shared by every list of clones): a tap on a column's head sorts on it, a second tap
// the other way. The columns are the lead (the name, the main position, the age) and the five visible categories, never an
// aggregate (P3) nor a figure of the row's extra line.
import { cloneNameText, type NameMode } from '../i18n/names.ts'
import type { CloneRowView, Role, Slot } from '../worker/protocol.ts'

export const TABLE_SORT_KEYS = ['name', 'position', 'age', 'technical', 'physical', 'mental', 'tactical', 'goalkeeping'] as const
/** the contract view's columns, in the order its head shows them. */
export const CONTRACT_SORT_KEYS = ['name', 'position', 'age', 'value', 'wage', 'until'] as const
/** Search's Price column: not in either list, so no other list gets the key. */
export const PRICE_SORT_KEY = 'price' as const
export type TableSortKey = (typeof TABLE_SORT_KEYS)[number] | (typeof CONTRACT_SORT_KEYS)[number] | typeof PRICE_SORT_KEY
export interface TableSort { key: TableSortKey; desc: boolean }
/** A column's first direction: a category, a value or a wage from the best down, the rest ascending. */
export const firstDesc = (key: TableSortKey): boolean => key !== 'name' && key !== 'position' && key !== 'age' && key !== 'until' && key !== PRICE_SORT_KEY
/** The sort after a tap on `key`'s head: the same column the other way, another column in its first direction. */
export const nextSort = (sort: TableSort, key: TableSortKey): TableSort => (sort.key === key ? { key, desc: !sort.desc } : { key, desc: firstDesc(key) })
export const DEFAULT_SORT: TableSort = { key: 'position', desc: false }

const SLOT_RANK = new Map<Slot, number>((['GK', 'LIB', 'LDF', 'CDF', 'RDF', 'LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM', 'LFW', 'CFW', 'RFW'] as Slot[]).map((s, i) => [s, i]))
const ROLE_ORDER: Record<Role, number> = { P: 0, D: 1, M: 2, F: 3 }
const collator = new Intl.Collator('en')

/** rows with `at` whose main position is `at.slot` first, then the others by band descending; rows without `at` keep their order. */
export function byFit<R extends CloneRowView>(rows: readonly R[]): R[] {
  const withAt: { r: R; i: number; main: number; band: number }[] = []
  const without: R[] = []
  rows.forEach((r, i) => {
    if (r.at) withAt.push({ r, i, main: r.mainPosition === r.at.slot ? 0 : 1, band: r.at.band })
    else without.push(r)
  })
  withAt.sort((a, b) => a.main - b.main || b.band - a.band || a.i - b.i)
  return [...withAt.map((x) => x.r), ...without]
}
/** the Market's Within your reach: a free agent or a loan-listed clone needs no fee; a club's clone stays when his asking price (or
 *  his market value, with none) is within `roomK` (a value equal to it counts as within); a clone in `always` stays, and so does one
 *  `signsFree` holds: he can be signed with no fee for next season (WM-253). Input order kept. */
export function withinReach<R extends CloneRowView>(rows: readonly R[], roomK: number, always?: ReadonlySet<number>, signsFree?: (r: R) => boolean): R[] {
  return rows.filter((r) => always?.has(r.cloneId) || signsFree?.(r) === true || r.clubId === null || r.loanListed === true || (r.askingK ?? r.marketValueK) <= roomK)
}
/** rows with `at` whose main position is not `at.slot` after every other row; each group keeps the input order. */
export function inPositionFirst<R extends CloneRowView>(rows: readonly R[]): R[] {
  const first: R[] = []
  const out: R[] = []
  for (const r of rows) (r.at && r.mainPosition !== r.at.slot ? out : first).push(r)
  return [...first, ...out]
}
/** the fit's rank in the ascending position sort: main-position rows first, then band 4 down to 1. */
const fitRank = (r: CloneRowView): number => (r.at ? (r.mainPosition === r.at.slot ? 0 : 5 - r.at.band) : 5)

/** The rows in the sort's order; ties keep the order they came in. The name sorts on the name the row leads with: the DNA's in the
 *  draft (DEC-25), the name the switch shows elsewhere (`mode`). One pass of keys, then one sort, so 1500 rows sort in a few ms. */
export function sortRows<R extends CloneRowView>(rows: readonly R[], sort: TableSort, mode: NameMode = 'dna'): R[] {
  const { key } = sort
  const sign = sort.desc ? -1 : 1
  const withAt = key === 'position' && rows.some((r) => r.at)
  const at = rows.map((r, i) => ({ r, i, n: key === 'name' ? cloneNameText(r.name, mode) : '', v: value(r, key), fit: withAt ? fitRank(r) : 0 }))
  at.sort(key === 'name'
    ? (a, b) => sign * collator.compare(a.n, b.n) || a.i - b.i
    : withAt
      ? (a, b) => sign * (a.fit - b.fit) || sign * (a.v - b.v) || a.i - b.i
      : (a, b) => sign * (a.v - b.v) || a.i - b.i)
  return at.map((x) => x.r)
}

function value(r: CloneRowView, key: TableSortKey): number {
  if (key === 'name') return 0
  if (key === 'position') return ROLE_ORDER[r.role] * 100 + (SLOT_RANK.get(r.mainPosition) ?? 0)
  if (key === 'age') return r.age
  if (key === PRICE_SORT_KEY) return r.askingK ?? r.marketValueK
  if (key === 'value') return r.marketValueK
  if (key === 'wage') return r.wageK ?? 0
  if (key === 'until') return typeof r.loanOwnerId === 'number' ? 0 : r.contractEnd ?? 0   // a clone here on loan leaves this season
  return r.categories.find((c) => c.category === key)?.stars ?? 0
}
