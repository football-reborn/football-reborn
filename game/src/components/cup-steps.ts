// The Cups pane's steps (WM-131, WM-136): a league cup's six rounds, a continental cup's groups, semi-finals and final, each on the
// cup date after its league matchday. A round is drawn on its date (WM-131), so a step past the last drawn round holds no tie yet.
// The pane opens a cup on the step the user plays: the next cup date when it is in this cup, else the user's last step there, else
// the latest drawn step.
import { CUP_DATES, type CupId, type CupStageName, type CupView, type NextCupView } from '../worker/protocol.ts'

export interface CupStep { stage: CupStageName; date: number }

/** The six cups in the pane's order: the user's league cup, Calix Victorum, Calix Bellatorum, then the other league cups by league. */
export function cupList(userLeague: number, leagues: number): CupId[] {
  const others = Array.from({ length: leagues }, (_, l) => l).filter((l) => l !== userLeague)
  return [{ kind: 'league', league: userLeague }, { kind: 'continental', cup: 0 }, { kind: 'continental', cup: 1 }, ...others.map((league) => ({ kind: 'league', league }) as CupId)]
}

/** A cup's key in the store and in test ids: `league-<n>` or `continental-<n>`. */
export const cupKey = (cup: CupId): string => (cup.kind === 'league' ? `league-${cup.league}` : `continental-${cup.cup}`)

export const sameCup = (a: CupId, b: CupId): boolean => cupKey(a) === cupKey(b)

/** The competition number of a cup: its league's cup (the first cup competition is 8), or one of the two continental cups (12, 13). */
export const cupCompetitionOf = (cup: CupId): number =>
  cup.kind === 'league' ? 8 + cup.league : 12 + cup.cup

/** A cup's steps in calendar order; a continental cup's six group dates are one step, dated by its first. The final takes its stored round's date when there is one. */
export function cupSteps(cup: CupId, rounds: CupView['rounds'] = []): CupStep[] {
  const stored = rounds.find((r) => r.ties.some((t) => t.neutral))?.date
  if (cup.kind === 'league') {
    const stages: CupStageName[] = ['preliminary', 'last-32', 'last-16', 'quarter-final', 'semi-final', 'final']
    const final = stored ?? CUP_DATES.leagueCup[CUP_DATES.leagueCup.length - 1]
    return CUP_DATES.leagueCup.map((date, i) => ({ stage: stages[i], date: i === stages.length - 1 ? final : date }))
  }
  return [{ stage: 'group', date: CUP_DATES.groups[0] }, { stage: 'semi-final', date: CUP_DATES.semiFinals }, { stage: 'final', date: stored ?? CUP_DATES.final }]
}

/** The ties a knockout step drew, empty before its date; null for the group step. */
export function stepTies(view: CupView, step: CupStep): CupView['rounds'][number]['ties'] | null {
  if (step.stage === 'group') return null
  return view.rounds.find((r) => r.date === step.date)?.ties ?? []
}

/** The club a played tie went to: the side ahead after 90 or 120 minutes, else the penalty draw's (WM-131). */
function winnerOf(tie: CupView['rounds'][number]['ties'][number]): number | null {
  const r = tie.result
  if (!r) return null
  return r.homeGoals !== r.awayGoals ? (r.homeGoals > r.awayGoals ? tie.homeId : tie.awayId) : r.penaltiesWinner
}

/**
 * The step the pane opens a cup on: the user's next cup date when it is in this cup; else the step after the last tie the user won
 * there, or the last 32 of his own league cup when its preliminary round is drawn without him (a bye, WM-131); else his last step
 * there; else the latest drawn step.
 */
export function openingStep(view: CupView, user: number | null, next: NextCupView | null, ownLeagueCup = false): number {
  const steps = cupSteps(view.cup, view.rounds)
  if (next && sameCup(next.cup, view.cup)) {
    const at = steps.findIndex((s) => s.stage === next.stage && (s.stage === 'group' || s.date === next.date))
    if (at >= 0) return at
  }
  const drawn = steps.map((s) => (s.stage === 'group' ? view.groups.length > 0 : view.rounds.some((r) => r.date === s.date)))
  const mine = steps.map((s) => {
    if (user === null) return undefined
    if (s.stage === 'group') return view.groups.some((g) => g.clubIds.includes(user)) ? null : undefined
    return (stepTies(view, s) ?? []).find((t) => t.homeId === user || t.awayId === user)
  })
  const last = mine.findLastIndex((x) => x !== undefined)
  if (last >= 0) {
    const tie = mine[last]
    return tie && winnerOf(tie) === user && last + 1 < steps.length ? last + 1 : last
  }
  const latest = drawn.lastIndexOf(true)
  if (ownLeagueCup && view.cup.kind === 'league' && latest === 0) return 1
  return latest >= 0 ? latest : 0
}

/** How a played tie ended beyond 90 minutes: after extra time, and the club the penalty draw gave it to (WM-131). */
export function tieNote(result: { extraTime: boolean; penaltiesWinner: number | null } | null): { extraTime: boolean; penaltiesWinner: number | null } | null {
  if (!result || (!result.extraTime && result.penaltiesWinner === null)) return null
  return { extraTime: result.extraTime, penaltiesWinner: result.penaltiesWinner }
}
