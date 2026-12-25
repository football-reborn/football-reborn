// WM-27's odds of a match from the two sides' strengths: the shared score count and the normalised result
// probabilities, one place for the board's expected points and WM-104's club popularity step.
import { WM25, WM27, WM104 } from './constants.ts'
import { exp } from './math.ts'

/** WM-27's win, draw and away-win probabilities from two expected goals, shared count κ = `shared` × min(λh, λa), Poisson to `maxGoals`. */
export function poissonOdds(lh: number, la: number, shared: number, maxGoals: number): [number, number, number] {
  const s = shared * Math.min(lh, la)
  const pois = (l: number): number[] => {
    const p = [exp(-l)]
    for (let k = 1; k <= maxGoals; k++) p[k] = (p[k - 1] * l) / k
    return p
  }
  const x = pois(lh - s), y = pois(la - s)
  let H = 0, D = 0, A = 0
  for (let i = 0; i <= maxGoals; i++) for (let j = 0; j <= maxGoals; j++) {
    const q = x[i] * y[j]
    if (i > j) H += q
    else if (i === j) D += q
    else A += q
  }
  const t = H + D + A
  return [H / t, D / t, A / t]
}

/**
 * WM-27, WM-104: the win, draw and away-win probabilities from two strengths at `slope` on the gap, WM-25's home and away
 * base rates (WM-104's neutral one for both when `neutral`), WM-27's shared count and WM-104's Poisson limit.
 */
export function resultOdds(sHome: number, sAway: number, slope: number, neutral = false): [number, number, number] {
  const d = sHome - sAway
  const lh = (neutral ? WM104.neutralBase : WM25.home) * exp(slope * d)
  const la = (neutral ? WM104.neutralBase : WM25.away) * exp(-slope * d)
  return poissonOdds(lh, la, WM27.shared, WM104.poissonMax)
}
