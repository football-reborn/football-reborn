// WM-257: the user's manager choosing, before each match, the parts of his club the user leaves to him: the lineup and bench,
// the captains and takers, and the formation and sliders, by the rules an AI club's manager follows (WM-24, WM-75, WM-173, WM-180,
// WM-194, WM-228, WM-230, WM-254, WM-255, WM-57, WM-234): WM-255's formation against the opponent at a league or cup match, WM-228's
// at a friendly. Nothing is drawn here, so two careers on one seed with the same commands choose alike (P4).
import { aiTactics } from './ai/sliders.ts'
import { keepCaptainPlaces, keptLineup, pickBench } from './chain.ts'
import { managersOf } from './coach.ts'
import { WM24 } from './constants.ts'
import type { ClubId } from './ids.ts'
import { autoLineup, available, bestCaptains, bestTakers, carryLineup, formationLineup } from './lineup.ts'
import { fixtureLineup } from './opponent.ts'
import { fitSet } from './tactics.ts'
import type { Competition, DelegationPart, FormationId, LeagueMeans, Lineup, LineupPolicy, Session, SliderMeans } from './types.ts'

/** WM-257: the three parts the user may leave to his manager, in the order the screens list them. */
export const DELEGATION_PARTS: readonly DelegationPart[] = ['lineup', 'captains', 'tactics']

/** WM-313: the lineup policy in force for the user's club: the running simulation's when it is for his club, else the world's, else balanced. */
export function userPolicy(session: Pick<Session, 'world'>): LineupPolicy {
  const { world } = session
  const sim = world.simulation
  if (sim && sim.clubId === world.userClubId && sim.policy) return sim.policy
  return world.lineupPolicy ?? 'balanced'
}

/** WM-257, WM-259: the parts the user's manager chooses; a simulation's own parts, else all three under the autopilot, else the world's switches. */
export function delegatedParts(session: Pick<Session, 'world' | 'autopilot'>): Record<DelegationPart, boolean> {
  const sim = session.world.simulation
  if (sim && sim.clubId === session.world.userClubId) {
    return { lineup: sim.parts.lineup === true, captains: sim.parts.captains === true, tactics: sim.parts.tactics === true }
  }
  if (session.autopilot === true) return { lineup: true, captains: true, tactics: true }
  const d = session.world.delegation
  return { lineup: d?.lineup === true, captains: d?.captains === true, tactics: d?.tactics === true }
}

/**
 * WM-257: the match the user's manager chooses for; `opponent` null at a friendly, or with no fixture to come, where the choice
 * is WM-228's; `means` is read only when needed.
 */
export interface ManagerMatch { competition: Competition; opponent: ClubId | null; means: () => LeagueMeans }

/**
 * WM-257: the formation the user's manager chooses for `match`, by the same function an AI club's manager calls for the same
 * match: WM-255's choice against the opponent at a league or cup match, WM-228's at a friendly or against an opponent with fewer
 * than 11 clones able to play the competition, which WM-185 completes at the kick-off.
 */
export function managerFormation(session: Session, match: ManagerMatch): FormationId {
  const { world, derived: d } = session
  const k = world.userClubId!
  const managers = managersOf(world, session.pack), manager = managers(k)
  const policy = userPolicy(session)
  if (match.opponent === null || available(world, match.opponent, match.competition).length < WM24.size) {
    return autoLineup(world, d, k, match.means(), { rotation: true, competition: match.competition, manager, policy }).formation
  }
  return fixtureLineup(world, d, k, match.opponent, match.means(), managers, match.competition, policy).formation
}

/**
 * WM-257: the user's manager's choice of the parts switched on, for `match`, written on the user's club. The formation (tactics)
 * is managerFormation's against the match's means (read only when it is needed): WM-255's against the opponent at a league or cup
 * match, WM-228's at a friendly; the lineup is WM-24's assignment in the formation he holds with WM-75's rotation and WM-230's
 * youth bonus, and WM-180's bench; with the tactics his and the lineup the user's, the user's eleven are carried onto his formation
 * by WM-24's carry rule. With the captains delegated they are WM-194's auto-pick on the eleven that plays and the takers are
 * WM-173's; with the captains not delegated the user's captains keep their places as WM-194 says and his takers' lists stay as
 * they are. The sliders are WM-57's on that eleven's fit against `sliderMeans`, shifted by his style (WM-234): with the lineup
 * the user's, the eleven that plays is the one he holds with those who cannot play replaced as the kick-off replaces them, and
 * what he holds stays as it is, his captains chosen among its starters. With no part on, under the harness (WM-114) or with
 * no lineup held it writes nothing.
 */
export function managerChooses(session: Session, match: ManagerMatch, sliderMeans: SliderMeans | null): void {
  const { world, derived: d } = session
  const k = world.userClubId
  if (k === null || session.harness?.userAi === true) return
  const parts = delegatedParts(session)
  if (!parts.lineup && !parts.captains && !parts.tactics) return
  const held = world.clubs[k].lineup
  if (!held) return
  const manager = managersOf(world, session.pack)(k)
  const competition = match.competition
  const full = available(world, k, competition).length >= WM24.size
  let lineup: Lineup = held
  if ((parts.lineup || parts.tactics) && full) {
    const formation = parts.tactics ? managerFormation(session, match) : held.formation
    if (parts.lineup) {
      const chosen = formationLineup(world, d, k, formation, { rotation: true, competition, manager, policy: userPolicy(session) })
      lineup = { ...chosen, ...(held.captains ? { captains: [...held.captains] } : {}), bench: pickBench(world, d, k, chosen, competition) }
    } else if (formation !== held.formation) lineup = carryLineup(held, formation)
    // WM-24: every starter can play this competition, the bench holds 7 and the captains are starters
    if (lineup !== held) lineup = keptLineup(world, d, k, lineup, competition)
  }
  if (parts.captains) lineup = { ...lineup, captains: bestCaptains(d, lineup.starters) }
  if (JSON.stringify(lineup) !== JSON.stringify(held)) world.clubs[k].lineup = lineup
  if (parts.captains) {
    // WM-194: the manager's captains replace the user's places; a Simulate-to run with the captains delegated leaves them for its end
    const sim = world.simulation
    if (!(sim && sim.clubId === k && sim.parts.captains === true)) delete world.clubs[k].captainPlaces
  } else keepCaptainPlaces(world, k, held, lineup)
  const plays = full ? keptLineup(world, d, k, lineup, competition) : lineup
  if (parts.captains) world.clubs[k].takers = bestTakers(d, plays)
  if (parts.tactics) world.clubs[k].tactics = aiTactics(fitSet(d, plays, sliderMeans), manager?.style ?? null)
}
