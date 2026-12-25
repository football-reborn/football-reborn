// useNames (runtime-design §10.4, §12.2, DEC-25): the name switch's mode, a preference of the app kept in localStorage and never
// sent to the worker. Reading and writing are each in try/catch, so a storage that throws leaves the default, `clone`. The device
// keeps it under `fr-names` as the match page and the start pages do (game/pages/shared/names-switch.js), 'legends' or 'clones', so a
// flip on either side holds on the other; the game kept 'dna' and 'clone' there before, read once and rewritten.
import { create } from 'zustand'

import type { NameMode } from '../i18n/names.ts'

export const NAMES_KEY = 'fr-names'
const KEPT: Record<NameMode, 'legends' | 'clones'> = { dna: 'legends', clone: 'clones' }

/** The kept mode: Legends for 'legends' (or the game's old 'dna'), else `clone`, also when the storage refuses. */
export function readMode(storage: Pick<Storage, 'getItem'> | undefined): NameMode {
  try {
    const v = storage?.getItem(NAMES_KEY)
    return v === 'legends' || v === 'dna' ? 'dna' : 'clone'
  } catch {
    return 'clone'
  }
}

/** Keeps the mode as 'legends' or 'clones'; a storage that refuses leaves the mode for this page only. */
export function writeMode(storage: Pick<Storage, 'setItem'> | undefined, mode: NameMode): void {
  try {
    storage?.setItem(NAMES_KEY, KEPT[mode])
  } catch { /* storage refused */ }
}

/** The mode a page opens with; an old value ('dna', 'clone') is rewritten as the match page reads it. */
export function openMode(storage: Pick<Storage, 'getItem' | 'setItem'> | undefined): NameMode {
  const mode = readMode(storage)
  try {
    const v = storage?.getItem(NAMES_KEY)
    if (v === 'dna' || v === 'clone') writeMode(storage, mode)
  } catch { /* storage refused */ }
  return mode
}

const storage = (): Storage | undefined => {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

export interface Names {
  mode: NameMode
  setMode(m: NameMode): void
}

export const useNames = create<Names>((set) => ({
  mode: openMode(storage()),
  setMode: (mode) => {
    writeMode(storage(), mode)
    set({ mode })
  },
}))
