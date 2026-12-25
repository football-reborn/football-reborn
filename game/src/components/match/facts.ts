// the match's goals and cards since kick-off, gathered by the store from each minute's events, which the stop sheet prints under
// its score and beside its clones' names.
import type { CloneNameView, GoalView, MatchMinuteView } from '../../worker/protocol.ts'
import type { MinuteAt } from './clock.ts'

export interface CardFact { cloneId: number; name: CloneNameView | null; side: 'home' | 'away'; kind: 'yellow' | 'second-yellow' | 'red'; minute: number; plus: number }
export interface MatchFacts { goals: GoalView[]; cards: CardFact[] }
export const NO_FACTS: MatchFacts = { goals: [], cards: [] }

/** The facts with those of the view's events added; the same object when the events hold none. */
export function addFacts(facts: MatchFacts, v: Pick<MatchMinuteView, 'events' | 'names'>): MatchFacts {
  const goals: GoalView[] = [], cards: CardFact[] = []
  const nameOf = (id: number | null) => (id === null ? null : v.names.find((n) => n.cloneId === id)?.name ?? null)
  for (const e of v.events) {
    const at = { side: e.side, minute: e.minute, plus: e.plus }
    if (e.act && (e.kind === 'goal' || e.kind === 'own-goal')) {
      const by = e.kind === 'goal' ? e.shooterId ?? e.cloneId : null
      goals.push({ ...at, cloneId: by, name: nameOf(by), penalty: e.penalty, ownBy: e.ownBy, ownName: nameOf(e.ownBy) })
    } else if ((e.kind === 'yellow' || e.kind === 'second-yellow' || e.kind === 'red') && e.cloneId !== null) {
      cards.push({ ...at, cloneId: e.cloneId, name: nameOf(e.cloneId), kind: e.kind })
    }
  }
  return goals.length || cards.length ? { goals: [...facts.goals, ...goals], cards: [...facts.cards, ...cards] } : facts
}

/** The facts the page has shown: the engine may be ahead of it, so the goals are those of the score shown and the cards those up to its minute. */
export function shownFacts(facts: MatchFacts, score: readonly number[], at: MinuteAt): MatchFacts {
  const left = { home: score[0], away: score[1] }
  return {
    goals: facts.goals.filter((g) => left[g.side]-- > 0),
    cards: facts.cards.filter((c) => c.minute < at.minute || (c.minute === at.minute && c.plus <= at.plus)),
  }
}
