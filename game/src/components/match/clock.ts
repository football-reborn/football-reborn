// The followed match's clock: the minute the next advance-match asks for, the minute played after another, and the minute label
// (45+2').
import type { MatchMinuteView } from '../../worker/protocol.ts'

/** A minute of the match and its added minute (0 outside the added time). */
export interface MinuteAt { minute: number; plus: number }

/**
 * The minute to play next: the same minute while its added minutes are not all played (WM-181 adds them at 45' and 90' only),
 * otherwise the next one, never past the match's last minute.
 */
export function nextMinute(v: Pick<MatchMinuteView, 'minute' | 'plus' | 'added' | 'lastMinute'>): number {
  const pending = v.minute === 45 ? v.added[0] : v.minute === 90 ? v.added[1] : 0
  return Math.min(v.plus < pending ? v.minute : v.minute + 1, v.lastMinute)
}

/** the minute (and added minute) the engine plays after `at`: a substitution made at a stop after `at` walks on in it. */
export function minuteAfter(at: MinuteAt, v: Pick<MatchMinuteView, 'added' | 'lastMinute'>): MinuteAt {
  const minute = nextMinute({ ...at, added: v.added, lastMinute: v.lastMinute })
  return { minute, plus: minute === at.minute ? at.plus + 1 : 0 }
}

export const minuteLabel = (minute: number, plus: number): string => (plus ? `${minute}+${plus}'` : `${minute}'`)
