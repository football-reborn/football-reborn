// useNews: the Home's news, read once per career version, and behind it the archive and the season's transfers, read ahead after
// the news so the Archive, an archived issue and Transfers open without waiting (P6). The last views stay while the next are read,
// so the Home never shows an empty page between two commands.
import { create } from 'zustand'

import { request } from '../app/engine.ts'
import type { NewspaperArchiveView, NewspaperView, TransfersView } from '../worker/protocol.ts'

export interface News {
  view: NewspaperView | null
  version: number
  archive: NewspaperArchiveView | null
  transfers: TransfersView | null
  /** The career version the archive and the transfers were read at. */
  aheadVersion: number
  load(version: number): Promise<void>
  /** The archive and this season's transfers at `version`, unless already held. */
  loadAhead(version: number): Promise<void>
}

export const useNews = create<News>((set, get) => ({
  view: null, version: -1, archive: null, transfers: null, aheadVersion: -1,
  async load(version) {
    if (get().version === version && get().view) return
    const view = await request<NewspaperView>({ kind: 'query', body: { type: 'newspaper' } })
    if (version >= get().version) set({ view, version })
    void get().loadAhead(version)
  },
  async loadAhead(version) {
    if (get().aheadVersion === version && get().archive && get().transfers) return
    const [archive, transfers] = await Promise.all([
      request<NewspaperArchiveView>({ kind: 'query', body: { type: 'newspaper-archive' } }),
      request<TransfersView>({ kind: 'query', body: { type: 'transfers' } }),
    ])
    if (version >= get().aheadVersion) set({ archive, transfers, aheadVersion: version })
  },
}))
