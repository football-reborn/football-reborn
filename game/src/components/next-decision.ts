// the identity of each card in Home's Decisions block, and which card comes into view after one is answered. A clone's fee bids are
// one card (`bids-<cloneId>`); every other decision is one card keyed by its kind and id or index.

/** A decision as the Decisions block reads it. */
export interface DecisionLike {
  kind: string
  negotiationId?: number
  offerId?: number
}
/** A negotiation as the Decisions block reads it. */
export interface NegotiationLike {
  negotiationId: number
  cloneId: number
  side: string
  kind: string
  stage: string
  fee?: unknown
}
/** One card of the Decisions block, in render order. */
export interface DecisionCard {
  key: string
  cloneId: number | null
  /** The index in the decisions list of the card's decision (the first bid of a group). */
  decisionIndex: number
}
/** The clone and the card index of the decision the user just answered. */
export interface AnsweredDecision {
  cloneId: number | null
  index: number
}

/** Whether a negotiation is one of the fee bids the Decisions block groups into one card for the user's clone. */
export function isFeeBid(n: NegotiationLike | null | undefined): boolean {
  return !!n && n.side === 'seller' && n.kind === 'purchase' && n.stage === 'fee' && !!n.fee
}

/** The Decisions block's cards in render order: two or more fee bids for one clone are one card. */
export function decisionCards(decisions: readonly DecisionLike[], negotiations: readonly NegotiationLike[]): DecisionCard[] {
  const byId = new Map(negotiations.map((n) => [n.negotiationId, n]))
  const bidCounts = new Map<number, number>()
  for (const d of decisions) {
    if (d.kind !== 'negotiation-reply' || d.negotiationId === undefined) continue
    const n = byId.get(d.negotiationId)
    if (isFeeBid(n)) bidCounts.set(n!.cloneId, (bidCounts.get(n!.cloneId) ?? 0) + 1)
  }
  const grouped = new Set<number>()
  const cards: DecisionCard[] = []
  decisions.forEach((d, decisionIndex) => {
    if (d.kind === 'negotiation-reply' && d.negotiationId !== undefined) {
      const n = byId.get(d.negotiationId)
      if (isFeeBid(n) && (bidCounts.get(n!.cloneId) ?? 0) > 1) {
        if (grouped.has(n!.cloneId)) return
        grouped.add(n!.cloneId)
        cards.push({ key: `bids-${n!.cloneId}`, cloneId: n!.cloneId, decisionIndex })
        return
      }
      cards.push({ key: `negotiation-${d.negotiationId}`, cloneId: n?.cloneId ?? null, decisionIndex })
      return
    }
    const id = d.offerId
    cards.push({ key: id === undefined ? `${d.kind}-${decisionIndex}` : `${d.kind}-${id}`, cloneId: null, decisionIndex })
  })
  return cards
}

/**
 * The card to bring into view after answering `answered`: the next card for the same clone, else the card now at the answered
 * card's index (or the last one); null when no card is left.
 */
export function nextDecisionTarget(cards: readonly Pick<DecisionCard, 'cloneId'>[], answered: AnsweredDecision): number | null {
  if (cards.length === 0) return null
  if (answered.cloneId !== null) {
    let before = -1
    for (let i = 0; i < cards.length; i++) {
      if (cards[i].cloneId !== answered.cloneId) continue
      if (i >= answered.index) return i
      before = i
    }
    if (before >= 0) return before
  }
  return Math.min(Math.max(answered.index, 0), cards.length - 1)
}
