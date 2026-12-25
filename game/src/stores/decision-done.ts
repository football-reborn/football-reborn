// the short line an answer to a negotiation decision leaves where its card was, with the career version it was written at, so the
// next command takes it away.
import { create } from 'zustand'

interface DecisionDone {
  text: string | null
  version: number
  set(text: string | null, version: number): void
  clear(): void
}

export const useDecisionDone = create<DecisionDone>((set) => ({
  text: null, version: -1,
  set: (text, version) => set({ text, version }),
  clear: () => set({ text: null, version: -1 }),
}))
