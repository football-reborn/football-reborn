// The AI's tactics sliders (WM-57; runtime-design §9.13): each slider with a fit set at d = clamp(round(1.5 × fit), −2, 2),
// halves rounded away from zero; passing style, which has no fit set (WM-54), at neutral.
import { WM53, WM57, WM234, WM301 } from '../constants.ts'
import type { SliderLevel, SliderMeans, Tactics } from '../types.ts'

/** WM-57: round half away from zero, then clamp to ±2; WM-234: `shift` is the manager's style, his level − 3, added before the rounding. */
const step = (fit: number, shift = 0): number => {
  const x = WM57.per * fit + shift, r = Math.sign(x) * Math.round(Math.abs(x))
  return Math.min(WM57.max, Math.max(-WM57.max, r)) + 0   // + 0 turns −0 into 0
}
const level = (fit: number, shift = 0) => (WM53.neutral + step(fit, shift)) as SliderLevel

/** WM-57: an AI club's sliders from its lineup's fit per slider; with a manager's style (WM-234) each shifted by his level and passing style at his; WM-300 mentality at his level, or neutral with none. */
export const aiTactics = (fit: SliderMeans, manager: Tactics | null = null): Tactics => {
  const style = WM234.shift ? manager : null
  const sh = (k: keyof Tactics) => (style ? style[k] - WM53.neutral : 0)
  return {
    tempo: level(fit.tempo, sh('tempo')), width: level(fit.width, sh('width')), pressing: level(fit.pressing, sh('pressing')),
    lineHeight: level(fit.lineHeight, sh('lineHeight')), passingStyle: style ? style.passingStyle : WM53.neutral,
    mentality: style ? style.mentality : WM53.neutral,
  }
}

/** WM-301: the mentality an AI side plays: its base level plus the score's term by minute band (to 60, 61–75, 76 on), clamped to 1–5; `behind` is the other side's goals minus its own. */
export function aiMentality(base: number, behind: number, minute: number): SliderLevel {
  const band = minute <= WM301.bands[0] ? 0 : minute <= WM301.bands[1] ? 1 : 2
  const row = behind >= 2 ? WM301.behind2 : behind === 1 ? WM301.behind1 : behind === 0 ? WM301.level : behind === -1 ? WM301.ahead1 : WM301.ahead2
  return Math.min(5, Math.max(1, base + row[band])) as SliderLevel
}
