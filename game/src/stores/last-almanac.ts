// the DNA bank a career was last started from, kept on the device under `fr-almanac` beside the name switch's `fr-names`, so page
// 140 preselects it at the next New career. Only the choice is kept, never the almanac: a community one is asked of GitHub again
// when it is chosen, and one opened from a file is named by its fingerprint. The local almanac is kept as `local`;
// a choice saved before as `private` reads as it too. Reading and writing are each in try/catch, so a storage that refuses, or
// holds anything else, leaves the official almanac as the default.
import { LOCAL_COPY } from '../i18n/local-almanac.ts'
import type { AlmanacChoice } from '../worker/protocol.ts'

export const LAST_ALMANAC_KEY = 'fr-almanac'
export const OFFICIAL_CHOICE: AlmanacChoice = { kind: 'official' }
const FINGERPRINT = /^sha256:[0-9a-f]{64}$/
const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/

/**
 * The kept choice, else the official almanac. A kept local almanac reads as the official almanac in the build that goes online,
 * which knows no local almanac (`localCopy` false there, i18n/local-almanac.online.ts). A choice saved as `private` reads as the
 * local almanac, and a write keeps `local`.
 */
export function readLastAlmanac(storage: Pick<Storage, 'getItem'> | undefined, localCopy = LOCAL_COPY): AlmanacChoice {
  try {
    const v = JSON.parse(storage?.getItem(LAST_ALMANAC_KEY) ?? 'null') as { kind?: unknown; repo?: unknown; fingerprint?: unknown } | null
    if (v?.kind === 'local' || v?.kind === 'private') return localCopy ? { kind: 'local' } : OFFICIAL_CHOICE
    if (v?.kind === 'github' && typeof v.repo === 'string' && REPO.test(v.repo)) return { kind: 'github', repo: v.repo }
    if (v?.kind === 'file' && typeof v.fingerprint === 'string' && FINGERPRINT.test(v.fingerprint)) return { kind: 'file', fingerprint: v.fingerprint }
  } catch { /* storage refused or held no JSON */ }
  return OFFICIAL_CHOICE
}

/** Keeps the choice; a storage that refuses keeps nothing. */
export function writeLastAlmanac(storage: Pick<Storage, 'setItem'> | undefined, choice: AlmanacChoice): void {
  try {
    storage?.setItem(LAST_ALMANAC_KEY, JSON.stringify(choice))
  } catch { /* storage refused */ }
}

/** True when the two choices name the same almanac, a repository compared in lower case as GitHub does. */
export const sameChoice = (a: AlmanacChoice, b: AlmanacChoice): boolean =>
  a.kind === 'github' ? b.kind === 'github' && a.repo.toLowerCase() === b.repo.toLowerCase()
    : a.kind === 'file' ? b.kind === 'file' && a.fingerprint === b.fingerprint
      : a.kind === b.kind

export const deviceStorage = (): Storage | undefined => {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}
