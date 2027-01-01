// Home's main action: the sixth tab runs it from any screen, opening Home first, so the action's progress and the news it writes
// show there; what holds the action opens Home at the decisions block. Home has no key of its own for it, and Simulate to, from
// Home's Next row or from Fixtures, runs on Home the same way. On a matchday with a match of the user's the tab opens the
// pre-match, whose foot holds Watch (the chronicle) and Result only (the matchday played and its result opened); a followed match
// left midway makes the tab read Match and return to it. On a friendly day the tab opens the friendly's pre-match, whose Result
// only plays the friendly to its result (the Home's Next games card holds no key). The pre-match draws no tab bar. Every match of
// the user's played by Result only or Watch opens its summary over Home, whose Continue opens the round's results. A Simulate to
// run that played matches of his opens the round's results of the last one directly over Home; a run that played several opens the
// last one's. On the cup day the tab plays the cup match and opens its pre-match as on a matchday.
import { useCareer } from '../stores/career.ts'
import { useHeld } from '../stores/held.ts'
import { useLeague } from '../stores/league.ts'
import { simulatePartsOf, useSimulateParts } from '../stores/simulate-parts.ts'
import type { EventView, LineupPolicy, SimulateTarget } from '../worker/protocol.ts'
import { lastPlayed, opensPreMatch, pacingOf } from './pacing.ts'
import { currentScreen, summaryOf, useNav, type Nav, type Round } from './screens.ts'

/** The matchday whose result useLeague holds or is reading; Home's Result key reads it again only for another matchday. */
export const result: { read: number | null } = { read: null }

/** Reads the results of the user's match of `round`; `events` are the matchday's, which carry the attendance of a home match. */
async function readRound(round: Round, events: EventView[] = []): Promise<void> {
  if (round.kind === 'league') {
    result.read = round.matchday
    // the career of before (the new one is stored after this callback), whose division holds the user's match even when the step's
    // board sacked him
    const before = useCareer.getState().career
    await useLeague.getState().played(round.matchday, events, before?.userClubId ?? null, before?.division)
  } else if (round.kind === 'cup') await useLeague.getState().playedCup(round.date, events, useCareer.getState().career?.userClubId ?? null)
  else await useLeague.getState().loadFriendly(round.day)
}

/**
 * the summary of the user's match of `round` over Home, so Back returns to Home; its results are read first, so the screen opens
 * ready (P6).
 */
export async function openSummary(round: Round, events: EventView[] = []): Promise<void> {
  await readRound(round, events)
  const nav = useNav.getState()
  nav.reset({ name: 'home' })
  nav.push(summaryOf(round))
}

/**
 * Home's Result key: the summary of the last league matchday. The one just played was read with its events (the attendance);
 * another is read without them, but for a run that ended on the week's cup match, whose events hold Sunday's attendance.
 */
export function openResult(matchday: number): void {
  if (result.read !== matchday) {
    result.read = matchday
    const { played, runEvents } = useLeague.getState()
    void played(matchday, runEvents().filter((e) => e.type === 'attendance'), useCareer.getState().career?.userClubId ?? null)
  }
  useNav.getState().push({ name: 'matchday-result', matchday })
}

/** The phase's action under Home's guards; whether the engine took it. A match of the user's it played opens its summary. */
export async function runPacing(): Promise<boolean> {
  const { career, busy, command } = useCareer.getState()
  if (!career || busy) return false
  const p = pacingOf(career)
  if (p.hold || p.id === 'draft' || p.id === 'match') return false
  // the stop line says where the last simulation stopped, so any action that moves on takes it away (a match alone did)
  useLeague.getState().clearStop()
  return command({ type: p.id }, async (before, after, events) => {
    const round = lastPlayed(before, after)
    if (round) await openSummary(round, events)
    else if (p.id === 'play-matchday') {
      const md = before.phase.matchday ?? 0
      result.read = md
      void useLeague.getState().played(md, events, before.userClubId)
    }
  })
}

/** Moves the focus, and so the scroll, to the decisions block on Home. */
export function focusDecisions(): void {
  const block = document.querySelector<HTMLElement>('[data-testid="decisions-block"]')
  block?.scrollIntoView({ block: 'nearest' })
  block?.focus()
}

/** Set when the tab opens Home at what holds the action; Home's first render after it moves the focus there. */
export const heldFocus = { pending: false }

/** Home is the screen, with nothing pushed over it. */
const onHome = (nav: Nav): boolean => currentScreen(nav).name === 'home' && nav.stack.length === 1

/** Home under `screen`, so that Back from it returns to Home. */
function overHome(screen: 'pre-match' | 'match-chronicle'): void {
  const nav = useNav.getState()
  nav.reset({ name: 'home' })
  nav.push({ name: screen })
}

/** The pre-match over Home, so that Back from it returns to Home. */
export function openPreMatch(): void {
  overHome('pre-match')
}

/** the pre-match's Watch: the chronicle with the user's match playing, under the matchday's guards. */
export function watchMatch(): void {
  const career = useCareer.getState().career
  if (!career || useCareer.getState().busy || pacingOf(career).hold) return
  useLeague.getState().clearStop()
  if (pacingOf(career).id === 'play-matchday') result.read = career.phase.matchday ?? 0
  overHome('match-chronicle')
}

/** the pre-match's Result only: the matchday played as Play played it before the pre-match; then the match's summary over Home, and
 *  the round's results after it. The pre-match stays on screen while the engine plays, so the summary follows it with no Home
 *  between; a run that opens no summary leaves it for Home, and one that fails stays on it with the error. */
export async function resultOnly(): Promise<boolean> {
  const career = useCareer.getState().career
  if (!career || useCareer.getState().busy || pacingOf(career).hold) return false
  const ran = await runPacing()
  const nav = useNav.getState()
  if (ran && currentScreen(nav).name === 'pre-match') nav.reset({ name: 'home' })
  return ran
}

/** The sixth tab: Home's action from any screen, or Home at what holds it. */
export function continueFromTab(): void {
  const career = useCareer.getState().career
  if (!career || useCareer.getState().busy) return
  const nav = useNav.getState()
  const p = pacingOf(career)
  if (p.id === 'draft') { nav.reset({ name: 'draft' }); return }
  // back to a followed match left midway; the pre-match of the user's match
  if (p.id === 'match') { overHome('match-chronicle'); return }
  if (opensPreMatch(career)) { overHome('pre-match'); return }
  if (p.hold) {
    // Home shows a line over the tabs while the career is still at this version and decisions wait
    useHeld.getState().set(career.version)
    if (onHome(nav)) focusDecisions()
    else { heldFocus.pending = true; nav.reset({ name: 'home' }) }
    return
  }
  if (!onHome(nav)) nav.reset({ name: 'home' })
  void runPacing()
}

/**
 * Simulate to `target` on Home, from any screen; a run that stops on the season's summary opens Season complete (whatever its
 * target). A run that played a match of the user's ends on the round's results of the last one over Home, whose Continue then leads
 * to Home or, after the last matchday, Season complete. Next decision plays none of his matches; its stop before one opens that
 * match's pre-match over Home, as Play does, where Watch or Result only plays it. WM-313: `policy` is the lineup policy for this
 * run alone; without one the engine uses the career's stored policy.
 */
export async function simulateTo(target: SimulateTarget, policy?: LineupPolicy): Promise<boolean> {
  const { career, busy, simulate } = useCareer.getState()
  if (!career || busy) return false
  const nav = useNav.getState()
  if (!onHome(nav)) nav.reset({ name: 'home' })
  let opened = false
  const choices = career.userClubId !== null ? simulatePartsOf(useSimulateParts.getState(), policy) : undefined
  const ran = await simulate(target, async (before, after) => {
    const round = lastPlayed(before, after)
    if (!round) return
    await readRound(round, round.kind === 'friendly' ? [] : useLeague.getState().runEvents())
    const nav = useNav.getState()
    nav.reset({ name: 'home' })
    nav.push({ name: 'round-results', round })
    opened = true
  }, choices)
  if (ran && !opened && useCareer.getState().career?.phase.name === 'summary') useNav.getState().reset({ name: 'season-complete' })
  const after = useCareer.getState().career
  if (ran && !opened && useLeague.getState().stop?.reason === 'match' && after && opensPreMatch(after)) overHome('pre-match')
  return ran
}
