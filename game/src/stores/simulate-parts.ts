// useSimulateParts (WM-259): the Simulate sheet's four switches, a preference of the app kept in localStorage and never sent to the
// worker. Reading and writing are each in try/catch, so a storage that throws leaves the defaults: the manager takes the lineup, the
// captains and the tactics, and answers no bids or talks. The device keeps them under `fr-simulate` as a JSON object of the four
// booleans; any malformed value gives the defaults. WM-313: the lineup policy last chosen in the sheet is kept beside them under
// `fr-simulate-policy`, null until one is chosen; `simulatePartsOf` carries it for the run, and `simulateBody` sends it only while the
// lineup is left to the manager.
import { create } from 'zustand'

import type { DelegationPart, LineupPolicy, SimulateTarget } from '../worker/protocol.ts'

export const SIMULATE_KEY = 'fr-simulate'
export const SIMULATE_POLICY_KEY = 'fr-simulate-policy'
const POLICIES: readonly LineupPolicy[] = ['balanced', 'best', 'turnover', 'youth']
export const SIMULATE_PARTS = ['lineup', 'captains', 'tactics', 'talks'] as const
export type SimulatePart = (typeof SIMULATE_PARTS)[number]
export type SimulateParts = Record<SimulatePart, boolean>
export const DEFAULT_SIMULATE_PARTS: SimulateParts = { lineup: true, captains: true, tactics: true, talks: false }

/** The kept switches: the defaults when nothing is kept, the storage refuses, or the value is not the four booleans. */
export function readSimulateParts(storage: Pick<Storage, 'getItem'> | undefined): SimulateParts {
  try {
    const raw = storage?.getItem(SIMULATE_KEY)
    if (raw === null || raw === undefined) return { ...DEFAULT_SIMULATE_PARTS }
    const v: unknown = JSON.parse(raw)
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return { ...DEFAULT_SIMULATE_PARTS }
    const o = v as Record<string, unknown>, keys = Object.keys(o)
    if (keys.length !== SIMULATE_PARTS.length || keys.some((k) => !(SIMULATE_PARTS as readonly string[]).includes(k))) return { ...DEFAULT_SIMULATE_PARTS }
    const out = { ...DEFAULT_SIMULATE_PARTS }
    for (const part of SIMULATE_PARTS) {
      const value = o[part]
      if (typeof value !== 'boolean') return { ...DEFAULT_SIMULATE_PARTS }
      out[part] = value
    }
    return out
  } catch {
    return { ...DEFAULT_SIMULATE_PARTS }
  }
}

/** Keeps the switches under `fr-simulate`; a storage that refuses leaves them for this page only. */
export function writeSimulateParts(storage: Pick<Storage, 'setItem'> | undefined, parts: SimulateParts): void {
  try {
    storage?.setItem(SIMULATE_KEY, JSON.stringify({ lineup: parts.lineup, captains: parts.captains, tactics: parts.tactics, talks: parts.talks }))
  } catch { /* storage refused */ }
}

/** The lineup policy last chosen in the sheet; null when none is kept, the value is not a policy, or the storage refuses. */
export function readSimulatePolicy(storage: Pick<Storage, 'getItem'> | undefined): LineupPolicy | null {
  try {
    const raw = storage?.getItem(SIMULATE_POLICY_KEY)
    return POLICIES.find((p) => p === raw) ?? null
  } catch {
    return null
  }
}

/** Keeps the policy under `fr-simulate-policy`; a storage that refuses leaves it for this page only. */
export function writeSimulatePolicy(storage: Pick<Storage, 'setItem'> | undefined, policy: LineupPolicy): void {
  try {
    storage?.setItem(SIMULATE_POLICY_KEY, policy)
  } catch { /* storage refused */ }
}

const storage = (): Storage | undefined => {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

export interface SimulateChoices { parts: DelegationPart[]; talks: boolean; policy?: LineupPolicy }
/** The request's fields for the switches: the parts left to the manager, whether he answers bids and talks, and the run's lineup
 *  policy when one is given (WM-313). */
export function simulatePartsOf(p: SimulateParts, policy?: LineupPolicy): SimulateChoices {
  const parts = (['lineup', 'captains', 'tactics'] as const).filter((part) => p[part])
  return { parts, talks: p.talks, ...(policy !== undefined ? { policy } : {}) }
}
/** WM-313: the `simulate-to` request's body: the target, the switches, and the lineup policy only while the lineup part is on. */
export function simulateBody(target: SimulateTarget, choices: SimulateChoices): { type: 'simulate-to'; target: SimulateTarget; parts: DelegationPart[]; talks: boolean; policy?: LineupPolicy } {
  const { policy, ...rest } = choices
  return { type: 'simulate-to', target, ...rest, ...(policy !== undefined && choices.parts.includes('lineup') ? { policy } : {}) }
}

export interface SimulatePartsStore extends SimulateParts {
  /** the lineup policy last chosen in the sheet, null before the first choice. */
  policy: LineupPolicy | null
  setPart(part: SimulatePart, on: boolean): void
  setPolicy(policy: LineupPolicy): void
}

export const useSimulateParts = create<SimulatePartsStore>((set, get) => ({
  ...readSimulateParts(storage()),
  policy: readSimulatePolicy(storage()),
  setPart: (part, on) => {
    const next: SimulateParts = { lineup: get().lineup, captains: get().captains, tactics: get().tactics, talks: get().talks, [part]: on }
    writeSimulateParts(storage(), next)
    set({ [part]: on } as Partial<SimulatePartsStore>)
  },
  setPolicy: (policy) => {
    writeSimulatePolicy(storage(), policy)
    set({ policy })
  },
}))
