// useFinances (runtime-design §12.2): the Market tab's Finances pane, the user's club's money (this season and the last,
// WM-100…WM-108) and its contracts, the shortest first. Both are read once per career version; the last answer to arrive wins only
// if it is the latest asked. The pane also reads the user's club's loans in and out, with the same three queries.
import { create } from 'zustand'

import { request } from '../app/engine.ts'
import type { ContractsView, FinancesView, LoansView } from '../worker/protocol.ts'

export interface Finances {
  finances: FinancesView | null
  contracts: ContractsView | null
  loans: LoansView | null
  version: number
  /** The user's finances and contracts at `version`, unless already held. */
  load(version: number): Promise<void>
}

let seq = 0

export const useFinances = create<Finances>((set, get) => ({
  finances: null, contracts: null, loans: null, version: -1,
  async load(version) {
    if (get().version === version && get().finances) return
    const mine = ++seq
    const [finances, contracts, loans] = await Promise.all([
      request<FinancesView>({ kind: 'query', body: { type: 'finances' } }),
      request<ContractsView>({ kind: 'query', body: { type: 'contracts' } }),
      request<LoansView>({ kind: 'query', body: { type: 'loans' } }),
    ])
    if (mine === seq) set({ finances, contracts, loans, version })
  },
}))
