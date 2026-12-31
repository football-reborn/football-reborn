// the choices of Simulate to and the line under each one, which says what it plays and where it stops, from the phase alone.
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import { MATCHDAYS, WINDOW_DAYS, WINTER_AFTER_MATCHDAY, type PhaseView, type SimulateTarget } from '../worker/protocol.ts'

/** The next league matchday from the phase: on a matchday it, after a cup day the one after, 1 in the summer and 20 in the winter. */
function nextMatchday(phase: PhaseView): number {
  switch (phase.name) {
    case 'summer-window': return 1
    case 'winter-window': return WINTER_AFTER_MATCHDAY + 1
    case 'matchday': return phase.matchday ?? 1
    case 'cup-day': return (phase.matchday ?? 0) + 1
    default: return 1
  }
}

/** The window day count left, counting today: the window's last day is 1. */
function windowDaysLeft(phase: PhaseView): number {
  if (phase.name === 'summer-window') return WINDOW_DAYS.summer - (phase.day ?? 1) + 1
  if (phase.name === 'winter-window') return WINDOW_DAYS.winter - (phase.day ?? 1) + 1
  return 0
}

/** "a", "a and b", "a, b and c". */
function joinWhat(items: string[]): string {
  if (items.length === 0) return ''
  if (items.length === 1) return items[0]
  return t('simulate.and', { list: items.slice(0, -1).join(', '), last: items[items.length - 1] })
}

/** The matchdays from `from` to `to` inclusive, left out when there are none. */
function matchdaysWhat(from: number, to: number): string | null {
  const count = to - from + 1
  if (count <= 0) return null
  return t('simulate.what.matchdays', { count, matchday: from })
}

/** The choices Simulate to offers in `phase`: their target and the label key of the button. */
export function simulateChoices(phase: PhaseView, club: boolean): { target: 'window-end' | 'next-window' | 'season-end'; label: Key }[] {
  const seasonEnd = { target: 'season-end' as const, label: 'simulate.season-end' as const }
  if (phase.name === 'summer-window' || phase.name === 'winter-window') {
    return [{ target: 'window-end', label: 'simulate.window-end' }, seasonEnd]
  }
  if (nextMatchday(phase) <= WINTER_AFTER_MATCHDAY) {
    return [{ target: 'next-window', label: 'simulate.next-window' }, seasonEnd]
  }
  return [seasonEnd]
}

/** the line under a Simulate to choice, or null when the choice has none. */
export function simulateLine(target: SimulateTarget, phase: PhaseView, club: boolean): string | null {
  if (phase.name === 'draft' || phase.name === 'summary') return null
  if (target === 'next-decision') return null
  const matchdayTarget = typeof target === 'object' ? target.matchday : null
  if (phase.name === 'youth-draft') {
    if (target === 'window-end') return null
    if (target === 'season-end') return club ? t('simulate.line.season-end-youth') : t('simulate.line.youth-draft')
    return t('simulate.line.youth-draft')
  }
  const summer = phase.name === 'summer-window'
  const winter = phase.name === 'winter-window'
  const inWindow = summer || winter
  const cupDay = phase.name === 'cup-day'
  const next = nextMatchday(phase)
  const windowWhat = (): string => t('simulate.what.window', { count: windowDaysLeft(phase) })
  const cupWhat = (): string => t('simulate.what.cup-day')
  const winterWhat = (): string => t('simulate.what.winter')
  if (target === 'window-end') {
    if (!inWindow) return null
    return t('simulate.line.before-matchday', { what: joinWhat([windowWhat()]), matchday: next })
  }
  if (target === 'next-window') {
    if (inWindow || next > WINTER_AFTER_MATCHDAY) return null
    const items: string[] = []
    if (cupDay) items.push(cupWhat())
    const md = matchdaysWhat(next, WINTER_AFTER_MATCHDAY)
    if (md) items.push(md)
    return t('simulate.line.next-window', { what: joinWhat(items) })
  }
  if (target === 'season-end') {
    const items: string[] = []
    if (summer) {
      items.push(windowWhat())
      const md = matchdaysWhat(1, MATCHDAYS)
      if (md) items.push(md)
      items.push(winterWhat())
    } else if (winter) {
      items.push(windowWhat())
      const md = matchdaysWhat(WINTER_AFTER_MATCHDAY + 1, MATCHDAYS)
      if (md) items.push(md)
    } else {
      if (cupDay) items.push(cupWhat())
      const md = matchdaysWhat(next, MATCHDAYS)
      if (md) items.push(md)
      if (next <= WINTER_AFTER_MATCHDAY) items.push(winterWhat())
    }
    const what = joinWhat(items)
    return t('simulate.line.season-end', { what })
  }
  if (matchdayTarget !== null) {
    const items: string[] = []
    if (inWindow) items.push(windowWhat())
    if (cupDay) items.push(cupWhat())
    const md = matchdaysWhat(next, matchdayTarget - 1)
    if (md) items.push(md)
    if ((summer || next <= WINTER_AFTER_MATCHDAY) && matchdayTarget >= WINTER_AFTER_MATCHDAY + 1) items.push(winterWhat())
    return t('simulate.line.before-matchday', { what: joinWhat(items), matchday: matchdayTarget })
  }
  return null
}
