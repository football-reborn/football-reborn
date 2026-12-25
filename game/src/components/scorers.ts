// a side's scorers one line each, a clone who scored twice named once with his count, in the order of each scorer's first goal; an
// own goal names its author as a line of his own marked `own`, and an own goal recorded without its author keeps one line of its
// own with no author.
import type { CloneNameView, GoalView } from '../worker/protocol.ts'

export interface ScorerLine { cloneId: number | null; name: CloneNameView | null; goals: number; own: boolean; minutes: { minute: number; plus: number }[] }

export function scorerLines(goals: readonly GoalView[], side: 'home' | 'away'): ScorerLine[] {
  const lines: ScorerLine[] = []
  for (const g of goals) {
    if (g.side !== side) continue
    const line = g.ownBy !== null
      ? { cloneId: g.ownBy, name: g.ownName, own: true }
      : g.cloneId === null ? { cloneId: null, name: null, own: true } : { cloneId: g.cloneId, name: g.name, own: false }
    const found = lines.find((l) => l.cloneId === line.cloneId && l.own === line.own)
    if (found) { found.goals++; found.minutes.push({ minute: g.minute, plus: g.plus }) }
    else lines.push({ ...line, goals: 1, minutes: [{ minute: g.minute, plus: g.plus }] })
  }
  return lines
}
