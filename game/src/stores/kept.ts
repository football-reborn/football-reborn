// useKept: a list screen's own state as the user left it, so a screen pushed over it (a card's legend page in the Almanac) and its
// Back find the list as it was: the sort, the pane, the filter panel's fold and the rows drawn. The filters and the Name field are
// the screen's own store's (useMarket, useSquad); the window's scroll is the navigation stack's. One entry a list: the Market's,
// and each other club's Squad by its club. Cleared when the screen stack is reset (useNav.reset: a tab, Home after a step), since
// no Back returns to a list then, and with the career (forgetCareer), so a new or resumed career starts plain.
import { create } from 'zustand'

import type { TableSort } from '../components/player-table.ts'
import type { CupId } from '../worker/protocol.ts'

/** Competitions' entry in useKept. */
export const COMPETITIONS_KEPT = 'competitions'
/** the Market's entry in useKept. */
export const MARKET_KEPT = 'market'

export type TransfersScope = 'club' | 'league' | 'all'

export interface KeptList {
  sort?: TableSort | null
  /** The Market's Within your reach: the clones the budget cannot pay are left out; absent is on. */
  reach?: boolean
  pane?: string
  /** the Market's Negotiations switch: open talks, the window's ended talks or the season's completed moves. */
  negotiationsView?: 'open' | 'ended' | 'completed'
  /** The filter panel unfolded (FilterFold below the desktop width). */
  fold?: boolean
  /** The rows the list drew when it was left, Show more's pages included. */
  shown?: number
  /** Competitions' section, picked division, the cups picked in each section, the Fixtures matchday and the cup step. */
  section?: 'leagues' | 'national' | 'international'
  division?: number | null
  cups?: { national: CupId | null; international: CupId | null }
  matchday?: number
  cupStep?: { key: string; at: number } | null
  /** a match report's open tab, so Back from an Almanac page reopens it there. */
  tab?: string
  /** a teletext page's scrollTop before a name left for an Almanac page, so Back starts the page there. */
  top?: number
}

export interface Kept {
  lists: Record<string, KeptList>
  /** Transfers' scope chip, kept for the career: a tab clears the lists above, never this. */
  transfersScope: TransfersScope
  keep(id: string, part: KeptList): void
}

export const useKept = create<Kept>((set) => ({
  lists: {},
  transfersScope: 'all',
  keep: (id, part) => set((k) => ({ lists: { ...k.lists, [id]: { ...k.lists[id], ...part } } })),
}))
