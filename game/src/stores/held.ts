// the career version at which the sixth tab was refused by waiting decisions. Home shows a line over the tabs while the career is
// still at that version and decisions wait, with a key that brings the decisions block into view; any command changes the version,
// so the line goes with the next command.
import { create } from 'zustand'

interface Held {
  at: number | null
  set(at: number | null): void
}

export const useHeld = create<Held>((set) => ({
  at: null,
  set: (at) => set({ at }),
}))
