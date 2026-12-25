// The ★ scale shared by the editor and the game: 0–255 values shown as half-stars 0.5–7.0
// (WM-1, the editor's valueToStars), and the rubric §2 midpoint stored for each half-star.

const MIDPOINTS = [7, 23, 42, 61, 80, 99, 118, 137, 156, 175, 194, 213, 232, 250]

/** Half-stars for a 0–255 value: clamp(ceil(x / 19 + 0.3) / 2, 0.5, 7). */
export function toStars(x: number): number {
  return Math.min(7, Math.max(0.5, Math.ceil(x / 19 + 0.3) / 2))
}

/** The rubric §2 value stored for a half-star from 0.5 to 7.0. */
export function starMidpoint(stars: number): number {
  const i = stars * 2 - 1
  if (!Number.isInteger(i) || i < 0 || i >= MIDPOINTS.length) throw new RangeError(`not a half-star from 0.5 to 7: ${stars}`)
  return MIDPOINTS[i]
}
