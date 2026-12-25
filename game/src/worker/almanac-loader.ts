// A legend's real career from packs/almanac/ (runtime-design §4.5, DEC-29), served under /data/almanac/ (scripts/game.sh). The
// first page reads index.json; each page reads the one block almanacBlockFile names, checks it with validateAlmanacBlock and keeps
// the last block in memory, so a second legend of the same block reads nothing (P6). A missing or invalid index or block gives null
// and is tried again on the next page; no other block is ever fetched.
import { almanacBlockFile, validateAlmanacBlock, validateAlmanacIndex, type AlmanacIndex, type AlmanacLegend } from '@football-reborn/contract'

import { ownFile } from './release.ts'

/** Fetches and parses one JSON file at `url`; throws when it cannot. */
export type FetchJson = (url: string) => Promise<unknown>

export const fetchJson: FetchJson = async (url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

/** `loadAlmanacBlock(legendId)`: the legend's entry of its block, or null when the index, the block or the entry is missing or invalid. */
export function createAlmanacLoader(base: string, get: FetchJson = fetchJson): (legendId: number) => Promise<AlmanacLegend | null> {
  let index: Promise<AlmanacIndex | null> | null = null
  let held: { file: string; legends: Map<number, AlmanacLegend> } | null = null
  const indexLoaded = () => (index ??= get(ownFile(`${base}/index.json`)).then(
    (x) => (validateAlmanacIndex(x).length ? null : (x as AlmanacIndex)),
    () => null,
  ).then((x) => { if (!x) index = null; return x }))
  return async (legendId) => {
    const ix = await indexLoaded()
    const file = ix && almanacBlockFile(ix, legendId)
    if (!file) return null
    if (held?.file !== file) {
      let block: unknown
      try {
        block = await get(ownFile(`${base}/${file}`))
      } catch {
        return null
      }
      if (validateAlmanacBlock(block).length) return null
      held = { file, legends: new Map((block as { legends: AlmanacLegend[] }).legends.map((l) => [l.id, l])) }
    }
    return held.legends.get(legendId) ?? null
  }
}
