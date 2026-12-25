// A club's popularity moves with its results (WM-104): each league or cup match gives both clubs a step in
// thousandths held in popularityDue until the matchday's close, where the steps move the club once and leave a rest
// 0–999; there is no season-end step and no pull back toward heritage.
import { WM104 } from './constants.ts'
import type { ClubId } from './ids.ts'
import { clamp } from './math.ts'
import { resultOdds } from './odds.ts'
import type { Club, World } from './types.ts'


/**
 * WM-104: the two clubs' steps of a match in thousandths, home first: round(1000 × perMatch × (points − xp)), points 3, 1
 * or 0 by the goals at the end of the match (a tie settled on penalties is a draw), xp = 3 × p(win) + p(draw) from WM-27's
 * odds at WM-104's slope and base rates against the two sides' strengths.
 */
export function matchPopularitySteps(sHome: number, sAway: number, homeGoals: number, awayGoals: number, neutral: boolean): [number, number] {
  const [win, draw, away] = resultOdds(sHome, sAway, WM104.slope, neutral)
  const xh = 3 * win + draw, xa = 3 * away + draw
  const ph = homeGoals > awayGoals ? 3 : homeGoals === awayGoals ? 1 : 0
  const pa = awayGoals > homeGoals ? 3 : homeGoals === awayGoals ? 1 : 0
  return [Math.round(1000 * WM104.perMatch * (ph - xh)), Math.round(1000 * WM104.perMatch * (pa - xa))]
}

/**
 * WM-104: move a club by `thousandths`: t = rest + thousandths, popularity gains ⌊t / 1000⌋ within min–max, the rest
 * becomes t − 1000 × ⌊t / 1000⌋ (0–999).
 */
export function moveClubPopularity(club: Pick<Club, 'popularity' | 'popularityRest'>, thousandths: number): void {
  const t = (club.popularityRest ?? 0) + thousandths
  const moved = Math.floor(t / 1000)
  club.popularity = clamp(club.popularity + moved, WM104.min, WM104.max)
  club.popularityRest = t - 1000 * moved
}

/** WM-104: at the matchday's close, each club's held steps move its popularity and rest once and the due is cleared. */
export function applyDuePopularity(world: World): void {
  for (const club of Object.values(world.clubs)) {
    const due = club.popularityDue ?? 0
    if (due !== 0) moveClubPopularity(club, due)
    delete club.popularityDue
  }
}

/**
 * WM-104: record in each division's season state m₀, the mean popularity of its clubs present in the world when
 * its season is drawn; a division with no club present gets none.
 */
export function markPopularityStart(world: World): void {
  world.divisions.forEach((v, d) => {
    const st = world.seasonState.divisions[d]
    if (!st) return
    const clubs = v.clubIds.map((k) => world.clubs[k]).filter((c): c is Club => c !== undefined)
    if (clubs.length === 0) { delete st.popularityStart; return }
    st.popularityStart = clubs.reduce((t, c) => t + c.popularity, 0) / clubs.length
  })
}

/**
 * WM-104: after the summary's trophy steps, every club of a division moves by the same whole number,
 * shift = round(m₀ − m), within min–max, its rest unchanged; m₀ is the division's mean popularity when its season was
 * drawn, m its mean after the trophy steps. A season drawn without m₀, or a division with no club present, skips it.
 */
export function recentrePopularity(world: World, tables: readonly (readonly ClubId[])[]): void {
  tables.forEach((table, d) => {
    const m0 = world.seasonState.divisions[d]?.popularityStart
    if (m0 === undefined) return
    const clubs = table.map((k) => world.clubs[k]).filter((c): c is Club => c !== undefined)
    if (clubs.length === 0) return
    const m = clubs.reduce((t, c) => t + c.popularity, 0) / clubs.length
    const shift = Math.round(m0 - m)
    if (shift === 0) return
    for (const c of clubs) c.popularity = clamp(c.popularity + shift, WM104.min, WM104.max)
  })
}
