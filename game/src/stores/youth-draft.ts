// useYouthRole: the role whose prospects the youth draft's board lists, All (null) at the start. The choice belongs to one draft,
// the user's club's in one season (`draft`), so it stays while the board is left and opened again, and the next draft starts on
// All. UI state over the view, never a game outcome (P1).
import { create } from 'zustand'

import type { Role } from '../worker/protocol.ts'

export interface YouthRole {
  role: Role | null
  /** The draft the choice was made in. */
  draft: string
  choose(role: Role | null, draft: string): void
}

export const useYouthRole = create<YouthRole>((set) => ({ role: null, draft: '', choose: (role, draft) => set({ role, draft }) }))

/** The role the board of draft `draft` lists: the one chosen in that draft, else All. */
export const roleOf = (s: Pick<YouthRole, 'role' | 'draft'>, draft: string): Role | null => (s.draft === draft ? s.role : null)
