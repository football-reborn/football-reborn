// WM-259: Season end on autopilot, the user's manager answering his club's decisions by the rules an AI club's manager
// uses, his picks in the youth draft included. The run stops only at the season's summary and for what the user decides himself: the
// season-1 draft, the next manager's pick and a job offer. A match left open is finished first, and a user without a club takes
// nextStep's unmarked step.
import { nextStep, pendingDecisions, targetReached } from './career.ts'
import type { Command, Session, SimulateTarget, StopReason } from './types.ts'

/** WM-259: the next step toward `target`, marked on its first step, or why the run stops. */
export function autopilotStep(session: Session, first: boolean, target: SimulateTarget = 'season-end'): Command | { stop: StopReason } {
  if (session.match) return { type: 'finish-match' }
  if (session.world.userClubId === null) return nextStep(session, target)
  const phase = session.world.phase
  if (targetReached(session, target)) return { stop: 'target-reached' }
  const decisions = pendingDecisions(session)
  // WM-311: purchases-over-budget and wait-request do not stop the run; the window day or matchday settles them
  if (phase.kind === 'draft' || decisions.some((d) => d.kind === 'draft-pick' || d.kind === 'choose-coach' || d.kind === 'job-offer')) return { stop: 'decision' }
  const autopilot = first ? 'start' : 'on'
  if (phase.kind === 'season-end' && phase.stage.name === 'youth-draft') return { type: 'auto-draft-youth', autopilot }
  if (phase.kind === 'summer-window' || phase.kind === 'winter-window') return { type: 'advance-window-day', autopilot }
  if (phase.kind === 'matchday') return { type: 'play-matchday', autopilot }
  if (phase.kind === 'cup-day') return { type: 'play-cup-day', autopilot }
  return nextStep(session, target)
}
