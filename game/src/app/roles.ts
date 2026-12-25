// The roles and the slots in the order the lists show them, and a squad counted by role.
import type { Role, Slot } from '../worker/protocol.ts'

/** The squad's clones per role (WM-15). */
export const countByRole = (rows: { role: Role }[]): Record<Role, number> => {
  const n: Record<Role, number> = { P: 0, D: 0, M: 0, F: 0 }
  for (const r of rows) n[r.role]++
  return n
}

export const ROLES: readonly Role[] = ['P', 'D', 'M', 'F']

/** The slots in pitch order, goal to attack (WM-19). */
export const SLOT_ORDER: readonly Slot[] = ['GK', 'LIB', 'LDF', 'CDF', 'RDF', 'LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM', 'LFW', 'CFW', 'RFW']
