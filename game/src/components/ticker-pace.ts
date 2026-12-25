// The draft ticker's pace: the gap in ms before each pick a playback shows. The draft's first picks play slowly enough to read each
// one, the club on the clock and then its clone, and each next gap is a fixed share of the one before, down to the steady pace: 250
// ms a pick when few clubs pick, the whole playback within BUDGET when many. A round whose first pick the playback holds plays that
// ramp from it, so the change of round shows; the picks of a round whose first pick it does not hold, the rest of the round after
// the user's pick, play at that pace from the start. Pure, with no clock (game/test/ticker-pace.test.ts).

/** At full speed a playback ends within this many ms. */
export const BUDGET = 3000
/** The gap between two picks at full speed when few clubs pick. */
export const SLOWEST = 250
/** A round's first picks, when a playback holds its first pick: the first pick's gap and the share of it each next pick's gap keeps. */
export const FIRST_RAMP = { start: 1000, ratio: 0.8 } as const

export interface PacedPick { round: number; pick: number }

/** The steady gap for a playback of `n` picks. */
export const fastGap = (n: number): number => Math.min(SLOWEST, BUDGET / Math.max(1, n))

/** The gap in whole ms before each pick of a playback, in its order: the ramp in a round the playback holds from its first pick, the
 *  steady pace for the rest of a round the playback joins after its first pick. */
export function pickGaps(picks: readonly PacedPick[]): number[] {
  const fast = fastGap(picks.length)
  const starts = new Set(picks.filter((p) => p.pick === 0).map((p) => p.round))
  return picks.map((p) => Math.round(starts.has(p.round) ? Math.max(fast, FIRST_RAMP.start * FIRST_RAMP.ratio ** p.pick) : fast))
}
