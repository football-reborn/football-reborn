// The pacing action: the sixth tab, Home's guards and Fixtures' Simulate to here read this one function (Home has no key of its own
// for the action). It names the phase's action, its label and the tab's short one, and what holds the action: a decision first,
// then the lineup or the short squad before a matchday, or the illegal squad before the window's deadline day passes (GQ-3). On a
// friendly day the user's friendly is the action until it is played.
import type { Key } from '../i18n/en.ts'
import { MATCHDAYS, WINTER_AFTER_MATCHDAY, type CareerView, type Decision, type NextCupView, type PhaseView, type UserFriendlyView } from '../worker/protocol.ts'
import type { Round } from './screens.ts'

export type PacingId = 'play-matchday' | 'play-cup-day' | 'play-friendly' | 'advance-window-day' | 'continue' | 'draft' | 'match'
/** What the user answers on Home before the action runs. */
export type Hold = 'decisions' | 'lineup' | 'squad' | null
export interface Pacing { id: PacingId; label: Key; short: Key; hold: Hold; waiting: number }

/** The lineup, the short squad and the illegal squad keep their own guards and lines; every other decision waits on the block. */
const OWN_GUARD: ReadonlySet<string> = new Set(['lineup-invalid', 'squad-short', 'squad-illegal'])
/** The decisions that wait on the block and hold every action. */
export const waitingOf = (c: CareerView): Decision[] => c.decisions.filter((d) => !OWN_GUARD.has(d.kind))

/** WM-259: the decisions only the user takes, which stop Season end's autopilot; the rest the manager answers on the way. */
const OWN_CHOICE: ReadonlySet<string> = new Set(['choose-coach', 'job-offer', 'draft-pick'])
export const ownChoice = (c: CareerView): boolean => c.decisions.some((d) => OWN_CHOICE.has(d.kind))

export function pacingOf(c: CareerView): Pacing {
  const phase = c.phase.name
  const has = (kind: string) => c.decisions.some((d) => d.kind === kind)
  const waiting = waitingOf(c).length
  // a followed match left midway is the action waiting; the engine takes no other change until it ends
  if (c.followed) return { id: 'match', label: 'home.match-open', short: 'tab.match', hold: null, waiting }
  // the season-1 draft is answered on its own screen
  if (phase === 'draft') return { id: 'draft', label: 'draft.title', short: 'tab.draft', hold: null, waiting }
  // on a friendly day with the user's friendly unplayed, the friendly is the action, held only by a decision waiting
  const [id, label, short]: [PacingId, Key, Key] = todaysFriendly(c) ? ['play-friendly', 'home.play-friendly', 'tab.play']
    : phase === 'summer-window' || phase === 'winter-window' ? ['advance-window-day', 'home.advance-window-day', 'tab.next-day']
      : phase === 'matchday' ? ['play-matchday', 'home.play-matchday', 'tab.play']
        : phase === 'cup-day' ? ['play-cup-day', 'home.play-cup-day', 'tab.play']
          // in the season review the key that leaves it starts the next season
          : phase === 'summary' ? ['continue', 'home.next-season', 'tab.next-season']
            : ['continue', 'home.continue', 'tab.continue']
  const match = id === 'play-matchday' || id === 'play-cup-day'
  const hold: Hold = waiting > 0 ? 'decisions'
    : match && has('lineup-invalid') ? 'lineup'
      : (match && has('squad-short')) || (id === 'advance-window-day' && has('squad-illegal')) ? 'squad' : null
  return { id, label, short, hold, waiting }
}

/**
 * whether a clone lent now may still be sent back in January: through the summer window, the matchdays up to and including 19 with
 * their cup days, and the winter window's first day.
 */
export function loanMayReturn(phase: PhaseView | null | undefined): boolean {
  if (phase === null || phase === undefined) return false
  if (phase.name === 'summer-window') return true
  if (phase.name === 'winter-window') return phase.day === 1
  if (phase.name === 'matchday' || phase.name === 'cup-day') return phase.matchday !== null && phase.matchday <= WINTER_AFTER_MATCHDAY
  return false
}

/**
 * WM-87: the league matchdays a loan agreed now is paid for: the whole season in the summer window, the second half in the winter
 * one, the matchdays still to play on a matchday or a cup day; none otherwise.
 */
export function loanMatchdays(phase: PhaseView | null | undefined): number {
  if (phase?.name === 'summer-window') return MATCHDAYS
  if (phase?.name === 'winter-window') return MATCHDAYS - WINTER_AFTER_MATCHDAY
  if ((phase?.name === 'matchday' || phase?.name === 'cup-day') && phase.matchday !== null) return Math.max(0, MATCHDAYS + 1 - phase.matchday)
  return 0
}

/** the cup match of the cup day, while the user has a club; null on any other day. */
export function cupToday(c: CareerView): NextCupView | null {
  return c.phase.name === 'cup-day' && c.userClubId !== null ? c.nextCup : null
}

/** WM-218: the user's friendly of today's summer window day while it is unplayed; otherwise null. */
export function todaysFriendly(c: CareerView): UserFriendlyView | null {
  if (c.phase.name !== 'summer-window' || c.userClubId === null) return null
  return c.friendlies.find((f) => f.day === c.phase.day && f.homeGoals === null) ?? null
}

/**
 * Play on a matchday with a match of the user's opens the pre-match of that match, also when the lineup or the short squad holds it
 * (the pre-match names it, with the key that fixes it); a decision waiting opens Home's block. On a friendly day it opens the
 * friendly's pre-match the same way.
 */
export function opensPreMatch(c: CareerView): boolean {
  const p = pacingOf(c)
  if (p.id === 'play-friendly') return p.hold !== 'decisions'
  // on the cup day the cup match of the day opens its pre-match, unless a decision waits or the user has no club
  if (p.id === 'play-cup-day') return p.hold !== 'decisions' && cupToday(c) !== null
  return p.id === 'play-matchday' && p.hold !== 'decisions' && c.userClubId !== null && c.nextFixture !== null && c.nextFixture.matchday === c.phase.matchday
}

/** today's opponent: the friendly's, the cup match's on the cup day, else the league fixture's; null when none is known. */
export function nextOpponentId(c: CareerView): number | null {
  return todaysFriendly(c)?.opponentId ?? cupToday(c)?.opponentId ?? c.nextFixture?.opponentId ?? null
}

/**
 * the first league matchday Fixtures offers to simulate to: the one after the next to play, or in a window the first after it,
 * whose days the run passes; none in the draft or once the season's matchdays are over. On a cup day it is the matchday after it.
 */
export function simulateFrom(c: CareerView): number | null {
  const p = c.phase
  if (p.name === 'matchday' || p.name === 'cup-day') return p.matchday !== null && p.matchday < MATCHDAYS ? p.matchday + 1 : null
  if (p.name === 'summer-window') return 1
  if (p.name === 'winter-window') return WINTER_AFTER_MATCHDAY + 1
  return null
}

/**
 * the league matchdays of the career's season played so far. The season summary's Continue runs the rollover, so the youth draft is
 * the next season's, with none played.
 */
const matchdaysPlayed = (c: CareerView): number =>
  c.phase.name === 'matchday' ? (c.phase.matchday ?? 1) - 1
    : c.phase.name === 'cup-day' ? c.phase.matchday ?? 0
      : c.phase.name === 'winter-window' ? WINTER_AFTER_MATCHDAY : c.phase.name === 'summary' ? MATCHDAYS : 0

/** WM-282: the club whose league match of `matchday` was the user's; without a club, the one that sacked him after it. */
export function matchClubOf(career: CareerView, matchday: number): number | null {
  if (career.userClubId !== null) return career.userClubId
  const s = career.sacking
  return s !== null && s.season === career.season && s.matchday === matchday ? s.clubId : null
}

/**
 * the last of the user's matches played between `before` and `after`: the last cup match of the season played (a cup match of its
 * own date), else the last league matchday played (every club plays each one), else the last friendly day whose friendly of his was
 * played; null without a club, but for the matchday after which his board sacked him. When his cup match closed that matchday, the
 * summary of the cup match.
 */
export function lastPlayed(before: CareerView, after: CareerView): Round | null {
  if (after.userClubId === null) {
    const s = after.sacking
    if (before.userClubId === null || s === null || s.season !== after.season || before.season !== after.season || s.matchday === null) return null
    if (before.nextCup !== null && before.nextCup.date === s.matchday && s.matchday >= matchdaysPlayed(before)) return { kind: 'cup', date: s.matchday }
    if (s.matchday <= matchdaysPlayed(before)) return null
    return { kind: 'league', matchday: s.matchday }
  }
  const same = before.season === after.season
  const md = matchdaysPlayed(after)
  const cup = after.lastCup
  if (cup !== null && (!same || cup !== before.lastCup) && cup >= md) return { kind: 'cup', date: cup }
  if (md > (same ? matchdaysPlayed(before) : 0)) return { kind: 'league', matchday: md }
  const had = new Set(same ? before.friendlies.filter((f) => f.homeGoals !== null).map((f) => f.day) : [])
  const days = after.friendlies.filter((f) => f.homeGoals !== null && !had.has(f.day)).map((f) => f.day)
  return days.length ? { kind: 'friendly', day: Math.max(...days) } : null
}
