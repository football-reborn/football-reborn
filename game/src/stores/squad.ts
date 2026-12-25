// useSquad (runtime-design §12.2): the SquadView on screen with its filter and sort, and the cards of its clones. The list opens
// from the view the Home already holds, so the tab shows no loading state (P6); the cards of the list are read in the background
// once it is on screen, so a row opens its card at once.
import { create } from 'zustand'

import { request } from '../app/engine.ts'
import { silhouette } from '../components/silhouette.ts'
import type { CloneCardView, CloneId, ClubId, Role, Slot, SquadSort, SquadView } from '../worker/protocol.ts'

export interface SquadFilterUi { role: Role | null; position: Slot | null }
/** The filter that emptied a list: the role alone, or the position (with the role, when one is set). */
export type Emptied = 'role' | 'position' | null

export interface Squad {
  clubId: number | null
  view: SquadView | null
  /** The career version `view` was read at; the list carries `data-current` while it equals the career's. */
  viewAt: number
  filter: SquadFilterUi
  sort: SquadSort | null
  emptied: Emptied
  /** The role filter `view` answers, which the list carries as `data-role` once it is on screen. */
  shownRole: Role | null
  cards: Map<number, CloneCardView>
  /** The career version the cards were read at; a new version reads them again. */
  version: number
  open(clubId: number, seed: SquadView | null, version: number): Promise<void>
  setFilter(f: Partial<SquadFilterUi>): Promise<void>
  setSort(s: SquadSort | null): Promise<void>
  card(cloneId: number): Promise<CloneCardView>
  /** the card held for `cloneId` when it was read at `version`, else null. */
  cardAt(cloneId: number, version: number): CloneCardView | null
  /** the card read again when it was read at another career version, so its Renew contract follows the engine. */
  refresh(cloneId: number, version: number): Promise<CloneCardView>
  /** the cards of clones a screen names, read at `version` one at a time while it is on screen and their figures drawn, so a name
   *  opens its card at once (P6). */
  readAhead(cloneIds: readonly number[], version: number): Promise<void>
}

const NO_FILTER: SquadFilterUi = { role: null, position: null }
let seq = 0
/** the career version a card was read again at by refresh; a card without one was read at the list's version. */
const cardsAt = new Map<number, number>()
/** the draft's Restart forgets the old career's card versions with its store (app/restart.ts). */
export const forgetCardVersions = (): void => { cardsAt.clear() }

const query = (clubId: number, filter: SquadFilterUi, sort: SquadSort | null) => request<SquadView>({
  kind: 'query',
  body: {
    type: 'squad', clubId: clubId as ClubId,
    ...(filter.role || filter.position ? { filter: { ...(filter.role ? { role: filter.role } : {}), ...(filter.position ? { position: filter.position } : {}) } } : {}),
    ...(sort ? { sort } : {}),
  },
})

export const useSquad = create<Squad>((set, get) => {
  /** The list for the current club, filter and sort; the last answer to arrive wins only if it is the latest asked. */
  async function load() {
    const { clubId, filter, sort, version } = get()
    if (clubId === null) return
    const mine = ++seq
    const view = await query(clubId, filter, sort)
    let emptied: Emptied = null
    if (!view.rows.length && (filter.role || filter.position)) {
      emptied = filter.position && (!filter.role || (await query(clubId, { role: filter.role, position: null }, null)).rows.length) ? 'position' : 'role'
    }
    if (mine === seq) set({ view, viewAt: version, emptied, shownRole: filter.role })
    void prefetch(view)
  }
  /** Each card of the list not yet held, one at a time so a tap's own request is never queued behind many. */
  async function prefetch(view: SquadView) {
    for (const r of view.rows) {
      if (get().cards.has(r.cloneId)) continue
      try { await get().card(r.cloneId) } catch { return }
    }
  }
  return {
    clubId: null, view: null, viewAt: -1, filter: NO_FILTER, sort: null, emptied: null, shownRole: null, cards: new Map(), version: -1,

    async open(clubId, seed, version) {
      const fresh = version !== get().version
      const club = clubId === get().clubId
      const same = club && !fresh
      // a new career version on the same club (a release, a signing) reads the list again under the filter and sort shown
      const seeded = !club && seed !== null && seed.clubId === clubId
      set({
        clubId, version, ...(fresh ? (cardsAt.clear(), { cards: new Map() }) : {}),
        ...(club ? {} : { filter: NO_FILTER, sort: null, emptied: null, shownRole: null, view: seeded ? seed : null, viewAt: seeded ? version : -1 }),
      })
      // the Home's view is this list unfiltered and unsorted, so only its cards are read; a known list is kept as it is
      const view = get().view
      if (seeded || (same && view)) await prefetch(view!)
      else await load()
    },
    async setFilter(f) {
      set({ filter: { ...get().filter, ...f } })
      await load()
    },
    async setSort(sort) {
      set({ sort })
      await load()
    },
    async card(cloneId) {
      const held = get().cards.get(cloneId)
      if (held) return held
      const view = await request<CloneCardView>({ kind: 'query', body: { type: 'clone', cloneId: cloneId as CloneId } })
      set({ cards: new Map(get().cards).set(cloneId, view) })
      return view
    },
    cardAt(cloneId, version) {
      const held = get().cards.get(cloneId)
      return held && (cardsAt.get(cloneId) ?? get().version) === version ? held : null
    },
    async refresh(cloneId, version) {
      const held = get().cards.get(cloneId)
      if (held && (cardsAt.get(cloneId) ?? get().version) === version) return held
      const view = await request<CloneCardView>({ kind: 'query', body: { type: 'clone', cloneId: cloneId as CloneId } })
      cardsAt.set(cloneId, version)
      set({ cards: new Map(get().cards).set(cloneId, view) })
      return view
    },
    async readAhead(cloneIds, version) {
      for (const id of cloneIds) {
        let card: CloneCardView
        try { card = await get().refresh(id, version) } catch { return }
        silhouette(card.look, card.row.role)
      }
    },
  }
})
