// WM-95: the clones an AI club may mark Not for sale, for the fixtures that buy one at an ordinary price: a bid under the
// floor for a marked clone ends the talks, so those fixtures take another.
import { WM95 } from '../src/constants.ts'
import { ageOf, buildDerived, slotValue, type Clone, type World } from '../src/index.ts'

/** Whether a clone is outside his club's `aiMarks` best of `aiMarkAge` or less, whatever the club's money, lists and contracts say. */
export function notKey(w: World): (c: Clone) => boolean {
  const d = buildDerived(w), best = new Map<number, Set<number>>()
  const level = (c: Clone) => slotValue(d, c.id, c.mainPosition)
  return (c) => {
    if (c.clubId === null) return true
    let ids = best.get(c.clubId)
    if (!ids) {
      const squad = Object.values(w.clones).filter((x) => x.clubId === c.clubId && ageOf(x, w.season) <= WM95.aiMarkAge)
      ids = new Set(squad.sort((a, b) => level(b) - level(a) || a.id - b.id).slice(0, WM95.aiMarks).map((x) => x.id))
      best.set(c.clubId, ids)
    }
    return !ids.has(c.id)
  }
}
