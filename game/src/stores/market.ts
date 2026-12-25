// useMarket (runtime-design §12.2): the Market tab's search with its filter, and the user's negotiations of the window, open and
// ended. Each is read once per career version; the last answer to arrive wins only if it is the latest asked. The Home reads the
// negotiations ahead while it is on screen, so the Market tab and the card's Negotiate open without waiting (P6). The search's
// name, the text typed in the Name field, narrows the rows already read on the screen, with no new query. WM-274: the Loan-listed
// box asks the engine for every row and keeps the listed, free or loan-listed clones with OR. The Contract ending box does the same
// and keeps the clones at a club in the last season of their contract, not in the academy.
import { create } from 'zustand'

import { request } from '../app/engine.ts'
import { byFit } from '../components/player-table.ts'
import { MATCHDAYS, type CloneRowView, type MarketFilter, type MarketView, type NegotiationsView, type Role, type Slot } from '../worker/protocol.ts'
import { useCareer } from './career.ts'

/** The filter as the screen holds it; money in k, the wage a season (the query takes it a matchday). */
export interface MarketFilterUi {
  role: Role | null; position: Slot | null; minAge: number | null; maxAge: number | null
  /** free agents (another club's clones are on its Squad, from Tables). With `listedOnly` it adds to it: the two availability boxes
   *  combine with OR. `loanOnly` is a third box OR'd with them; when set, the engine is asked for neither availability box and
   *  `load` keeps the rows any of the three wants. `expiringOnly` is a fourth box OR'd with them, and keeps the clones at a club in
   *  their contract's last season. */
  freeOnly: boolean
  listedOnly: boolean
  loanOnly: boolean
  expiringOnly: boolean
  maxValueK: number | null; maxWageSeasonK: number | null
}
export const NO_MARKET_FILTER: MarketFilterUi = {
  role: null, position: null, minAge: null, maxAge: null, freeOnly: false, listedOnly: false, loanOnly: false, expiringOnly: false, maxValueK: null, maxWageSeasonK: null,
}

/** the positions of each role chip (WM-19's lines: the goalkeeper; the defence line with the libero; the three midfield lines; the
 *  forwards). */
export const ROLE_SLOTS: Readonly<Record<Role, readonly Slot[]>> = {
  P: ['GK'],
  D: ['LIB', 'LDF', 'CDF', 'RDF'],
  M: ['LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM'],
  F: ['LFW', 'CFW', 'RFW'],
}

/** whether `position` can be offered with the role chip `role` (every position with no chip). */
export const positionFits = (role: Role | null, position: Slot): boolean => role === null || ROLE_SLOTS[role].includes(position)

/** The engine's MarketFilter for `f`, with the wage a season turned to k a matchday (WM-83). */
export function marketFilter(f: MarketFilterUi): MarketFilter {
  return {
    ...(f.role ? { role: f.role } : {}), ...(f.position ? { position: f.position } : {}),
    ...(f.minAge !== null ? { minAge: f.minAge } : {}), ...(f.maxAge !== null ? { maxAge: f.maxAge } : {}),
    // with the loan or expiring box set the engine gets neither availability box, so no row the box wants is dropped; `load`
    // filters
    ...(f.loanOnly || f.expiringOnly ? {} : { ...(f.freeOnly ? { freeAgents: true } : {}), ...(f.listedOnly ? { listedOnly: true } : {}) }),
    ...(f.maxValueK !== null ? { maxValueK: Math.max(0, Math.floor(f.maxValueK)) } : {}),
    ...(f.maxWageSeasonK !== null ? { maxWageK: Math.max(0, Math.floor(f.maxWageSeasonK / MATCHDAYS)) } : {}),
  }
}

/** a clone in the last season of his contract, at a club and not in the academy; free agents never match. */
export const expiringRow = (row: CloneRowView, season: number): boolean =>
  row.clubId !== null && row.contractEnd === season && !row.academy

/** the rows the availability boxes want with OR, when the engine was asked for no availability box. */
export function availabilityRows(rows: readonly CloneRowView[], f: MarketFilterUi, season: number | null): readonly CloneRowView[] {
  if (!f.loanOnly && !f.expiringOnly) return rows
  return rows.filter((row) =>
    (f.listedOnly && row.listed)
    || (f.freeOnly && row.clubId === null)
    || (f.loanOnly && row.loanListed === true)
    || (f.expiringOnly && season !== null && expiringRow(row, season)))
}

/** `text` as the Name field compares it: accents and case dropped. */
export const nameKey = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export interface Market {
  filter: MarketFilterUi
  /** the Name field's text; the rows whose name, as shown, holds it stay (no query: the engine never sees it). */
  name: string
  setName(name: string): void
  view: MarketView | null
  version: number
  /** the filter `view` was read with, which the search's list names, so a reader waits for the rows of the filter it set. */
  shown: MarketFilterUi | null
  negotiations: NegotiationsView | null
  negotiationsVersion: number
  /** The search at `version` with the current filter, unless already held. */
  load(version: number): Promise<void>
  setFilter(f: Partial<MarketFilterUi>, version: number): Promise<void>
  /** The user's negotiations at `version`, unless already held. */
  loadNegotiations(version: number): Promise<void>
}

let seq = 0
let negSeq = 0

export const useMarket = create<Market>((set, get) => ({
  filter: NO_MARKET_FILTER, name: '', view: null, version: -1, shown: null, negotiations: null, negotiationsVersion: -1,
  setName: (name) => set({ name }),
  async load(version) {
    if (get().version === version && get().view) return
    const mine = ++seq
    const f = get().filter
    const read = await request<MarketView>({ kind: 'query', body: { type: 'market', filter: marketFilter(f) } })
    // with the loan or expiring box set the engine returned every row; the availability boxes are applied here with OR
    const rows = availabilityRows(read.rows, f, useCareer.getState().career?.season ?? null)
    // the most valuable first, sorted here so the tab's first frame does not (P6); with a position chosen, its main-position clones
    // lead
    const byValue = [...rows].sort((a, b) => b.marketValueK - a.marketValueK || a.cloneId - b.cloneId)
    const view = { ...read, rows: byFit(byValue) }
    if (mine === seq) set({ view, version, shown: f })
  },
  async setFilter(f, version) {
    const next = { ...get().filter, ...f }
    // a chip that leaves out the selected position sends the select back to "All positions"
    if (next.position && !positionFits(next.role, next.position)) next.position = null
    set({ filter: next, version: -1 })
    await get().load(version)
  },
  async loadNegotiations(version) {
    if (get().negotiationsVersion === version && get().negotiations) return
    const mine = ++negSeq
    const negotiations = await request<NegotiationsView>({ kind: 'query', body: { type: 'negotiations' } })
    if (mine === negSeq) set({ negotiations, negotiationsVersion: version })
  },
}))
