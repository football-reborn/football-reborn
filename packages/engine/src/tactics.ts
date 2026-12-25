// The tactics sliders in the match (WM-53…WM-57, WM-78; runtime-design §9.12): each side's squad fit per slider against the
// slider means fixed at matchday 1, the goal multipliers the chain applies to the chance rate after strength, the injury
// multiplier, and the tactics a club plays a match with. At neutral sliders every multiplier is exactly 1, so a match with
// neutral tactics plays as one with no sliders (MAT-101); strength and the auto-lineup never read tactics (WM-56).
import { aiTactics } from './ai/sliders.ts'
import { ATTR_INDEX } from './attrs.ts'
import { WM18, WM53, WM54, WM55 } from './constants.ts'
import type { Derived } from './derived.ts'
import type { ClubId } from './ids.ts'
import { clamp } from './math.ts'
import { slotLine, slotSide } from './positions.ts'
import type { Lineup, Slot, SliderMeans, Tactics } from './types.ts'

/** The four sliders with a fit set (WM-54); passing style has none (WM-207). */
export type Slider = keyof SliderMeans
/** A lineup's fit per slider, −1…+1 (WM-54). */
export type FitSet = SliderMeans
export const SLIDERS: readonly Slider[] = ['tempo', 'width', 'pressing', 'lineHeight']
export const NEUTRAL_FIT: FitSet = { tempo: 0, width: 0, pressing: 0, lineHeight: 0 }

const WHO: Record<(typeof WM54)[Slider]['who'], (s: Slot) => boolean> = {
  outfield: (s) => s !== 'GK',
  wide: (s) => s !== 'GK' && slotSide(s) !== 'C',
  defence: (s) => slotLine(s) === 1,
}

/** WM-54: over the starters the slider reads, the mean of each one's mean of its sub-attributes (current values); NaN with none. */
export function squadMean(d: Derived, lineup: Lineup, slider: Slider): number {
  const set = WM54[slider], slots = WM18.formations[lineup.formation], who = WHO[set.who]
  let sum = 0, n = 0
  lineup.starters.forEach((id, i) => {
    if (!who(slots[i])) return
    const cur = d.clones.get(id)!.current
    let x = 0
    for (const a of set.attrs) x += cur[ATTR_INDEX[a]]
    sum += x / set.attrs.length
    n++
  })
  return n ? sum / n : Number.NaN
}

/** WM-54: the league's slider means, over the clubs' matchday-1 auto-lineups that have starters the slider reads. */
export function sliderMeans(d: Derived, lineups: readonly Lineup[]): SliderMeans {
  const mean = (slider: Slider) => {
    const xs = lineups.map((l) => squadMean(d, l, slider)).filter((x) => !Number.isNaN(x))
    return xs.reduce((s, x) => s + x, 0) / xs.length
  }
  return { tempo: mean('tempo'), width: mean('width'), pressing: mean('pressing'), lineHeight: mean('lineHeight') }
}

/** WM-54: clamp((squad mean − league mean) / 25, −1, 1); width with no wide starter −1; with no league means (a summer friendly) 0. */
export function sliderFit(d: Derived, lineup: Lineup, slider: Slider, means: SliderMeans | null): number {
  const x = squadMean(d, lineup, slider)
  if (Number.isNaN(x)) return slider === 'width' ? WM54.noWide : 0
  return means ? clamp((x - means[slider]) / WM54.scale, -1, 1) : 0
}

/** WM-54: the fit of a lineup on every slider. */
export const fitSet = (d: Derived, lineup: Lineup, means: SliderMeans | null): FitSet => ({
  tempo: sliderFit(d, lineup, 'tempo', means), width: sliderFit(d, lineup, 'width', means),
  pressing: sliderFit(d, lineup, 'pressing', means), lineHeight: sliderFit(d, lineup, 'lineHeight', means),
})

/** WM-55: the product over the sliders of a side's term on its own expected goals, 1 + a·d + b·d·fit. */
const ownTerm = (t: Tactics, fit: FitSet) =>
  SLIDERS.reduce((p, n) => { const d = t[n] - WM53.neutral; return d === 0 ? p : p * (1 + WM55[n].a * d + WM55[n].b * d * fit[n]) }, 1)
/** WM-55: the product over the sliders of a side's term on the opponent's expected goals, 1 + a·d − c·d·fit. */
const oppTerm = (t: Tactics, fit: FitSet) =>
  SLIDERS.reduce((p, n) => { const d = t[n] - WM53.neutral; return d === 0 ? p : p * (1 + WM55[n].a * d - WM55[n].c * d * fit[n]) }, 1)

/** WM-55, WM-56: the multipliers on the own side's and the opponent's chance rate, each the side's own terms times the other's. */
export function goalMultipliers(own: Tactics, ownFit: FitSet, opp: Tactics, oppFit: FitSet): { own: number; opp: number } {
  return { own: ownTerm(own, ownFit) * oppTerm(opp, oppFit), opp: ownTerm(opp, oppFit) * oppTerm(own, ownFit) }
}

/** WM-55, WM-56: the side's injury multiplier, the product of 1 + k·d over the sliders stepped up (WM-29's sliderMult). */
export const injuryMultiplier = (t: Tactics): number =>
  SLIDERS.reduce((p, n) => { const d = t[n] - WM53.neutral; return d > 0 && WM55[n].k ? p * (1 + WM55[n].k * d) : p }, 1)

/** WM-55's pressing row: the multiplier on the other side's probability of losing a contest, by the pressing level 1…5. */
export const pressLost = (pressing: number): number => WM55.pressing.lost[pressing - 1]

/**
 * WM-57: the tactics and fit a side plays a match with. An AI side sets its sliders from the fit of the lineup it fields, at every
 * kick-off, and keeps them for the match; the user's side plays its own (`own`, the club's stored sliders). `fixed` is the
 * harness's setting for one club (WM-58), which plays it whatever the rule. `delegated` is the user's club with its tactics left to
 * his manager (WM-257), which plays WM-301's rule; `aiMentality` says whether the side plays it. Nothing is written to the world.
 */
export function matchTactics(d: Derived, clubId: ClubId, lineup: Lineup, means: SliderMeans | null, ai: boolean, own: Tactics,
  fixed?: { clubId: ClubId; tactics: Tactics }, style: Tactics | null = null, delegated = false): { tactics: Tactics; fit: FitSet; aiMentality: boolean } {
  const fit = fitSet(d, lineup, means)
  return {
    tactics: fixed?.clubId === clubId ? fixed.tactics : ai ? aiTactics(fit, style) : own, fit,
    aiMentality: fixed?.clubId === clubId ? false : ai || delegated,
  }
}
