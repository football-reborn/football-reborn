// WM-255: at the kick-off of a league or cup match an AI club with no stored lineup chooses its formation with its
// opponent in view, from the club's WM-228 formation lineups and its opponent's WM-228 auto-lineup.
import { chainMeans, kickOffSides, sideValues } from './chain.ts'
import { knownFormations, type ManagerTerms, type Managers } from './coach.ts'
import { WM18, WM255, WM53 } from './constants.ts'
import type { Derived } from './derived.ts'
import { familiarityReader, familiarityWeight, type FamiliarityReader } from './familiarity.ts'
import type { ClubId } from './ids.ts'
import { bestLineup, formationLineups } from './lineup.ts'
import { clamp } from './math.ts'
import { clubStrength, teamPhases } from './strength.ts'
import type { Competition, FormationId, LeagueMeans, Lineup, LineupPolicy, Slot, Tactics, World } from './types.ts'

const DEF = new Set<Slot>(['LDF', 'CDF', 'RDF', 'LIB'])
const DM = new Set<Slot>(['LDM', 'CDM', 'RDM'])

/** WM-255: defenders (the libero included) plus half the DM slots, less 4.5, over 1.5, held within −1…1. */
export function shapeOf(formation: FormationId): number {
  let n = 0
  for (const slot of WM18.formations[formation]) {
    if (DEF.has(slot)) n += 1
    else if (DM.has(slot)) n += WM255.holding
  }
  return clamp((n - WM255.back) / WM255.backSpan, -1, 1)
}

/** WM-255: the manager's tempo, pressing and line height, each less 3, over 4, held within −1…1; 0 with no manager. */
function boldOf(style: Tactics | null | undefined): number {
  if (!style) return 0
  return clamp(((style.tempo - WM53.neutral) + (style.pressing - WM53.neutral) + (style.lineHeight - WM53.neutral)) / WM255.boldSpan, -1, 1)
}

/** WM-255's cover term: 0.04 × gap × shape × temper, gap over 0.12 held within −1…1, temper = 1 − 0.5 × sign(gap) × bold. */
export function coverTerm(gap: number, formation: FormationId, style: Tactics | null): number {
  const g = clamp(gap / WM255.gap, -1, 1)
  const temper = 1 - WM255.temper * Math.sign(gap) * boldOf(style)
  return WM255.cover * g * shapeOf(formation) * temper
}

/** WM-255's matchup weight: 0.5 × (1 + 0.25 × z_R). */
export const matchupWeight = (reading: number): number => WM255.matchup * (1 + WM255.reading * reading)

/**
 * WM-255: `clubId`'s lineup against its opponent's WM-228 auto-lineup, from the club's formation lineups, its WM-228
 * auto-lineup, the opponent's, the strength means, its manager and its familiarity reader. With one formation to choose
 * from it returns the club's auto-lineup at once; ties to the first in FORMATION_IDS order.
 */
export function againstOpponent(
  world: World, d: Derived, lineups: readonly Lineup[], ownAuto: Lineup, oppAuto: Lineup,
  means: LeagueMeans, manager: ManagerTerms | null, fam: FamiliarityReader,
): Lineup {
  const known = knownFormations(manager)
  const choices = lineups.filter((l) => known.includes(l.formation))
  if (choices.length === 1) return ownAuto
  const sOf = (l: Lineup) => clubStrength(teamPhases(world, d, l), means)
  const ownS = choices.map(sOf)
  const gap = sOf(oppAuto) - Math.max(...ownS)
  const cm = chainMeans(d, [ownAuto, oppAuto]), opp = sideValues(d, cm, oppAuto)
  const style = manager?.style ?? null, reading = manager?.reading ?? 0
  const matchup = matchupWeight(reading)
  let best = choices[0], bestScore = -Infinity
  for (let i = 0; i < choices.length; i++) {
    const l = choices[i]
    const { gain } = kickOffSides(d, cm, l, oppAuto, opp)
    const score = ownS[i] + familiarityWeight(fam(l.formation))
      + coverTerm(gap, l.formation, style)
      + matchup * (gain[0] - gain[1])
      + (manager && l.formation === manager.formations[0] ? WM255.preferred : 0)
    if (score > bestScore) { best = l; bestScore = score }
  }
  return best
}

/**
 * WM-255: the lineup `clubId` fields against `oppId` in a match of `competition` under `means`, from the two clubs'
 * WM-228 formation lineups and auto-lineups. Used by the probable-lineup query and by the user's manager (WM-257).
 * WM-313: `policy` is the policy of `clubId` alone, never of the opponent.
 */
export function fixtureLineup(
  world: World, d: Derived, clubId: ClubId, oppId: ClubId, means: LeagueMeans,
  managers: Managers, competition: Competition, policy?: LineupPolicy,
): Lineup {
  const own = managers(clubId), theirs = managers(oppId)
  const ownForms = formationLineups(world, d, clubId, { rotation: true, competition, manager: own, policy })
  const oppForms = formationLineups(world, d, oppId, { rotation: true, competition, manager: theirs })
  const ownAuto = bestLineup(world, d, ownForms, means, own, familiarityReader(world, clubId))
  const oppAuto = bestLineup(world, d, oppForms, means, theirs, familiarityReader(world, oppId))
  return againstOpponent(world, d, ownForms, ownAuto, oppAuto, means, own, familiarityReader(world, clubId))
}

/**
 * WM-255: the lineup `clubId` fields against `oppId` under `means`, from the clubs' WM-228 formation lineups and
 * auto-lineups. The readers give each club's lineups and auto-lineup, so the matchday keeps its first pass; used by
 * season.ts alone.
 */
export function opponentLineup(
  world: World, d: Derived, clubId: ClubId, oppId: ClubId, means: LeagueMeans,
  managers: Managers, formationsOf: (clubId: ClubId) => readonly Lineup[], autoOf: (clubId: ClubId) => Lineup,
): Lineup {
  const m = managers(clubId)
  return againstOpponent(world, d, formationsOf(clubId), autoOf(clubId), autoOf(oppId), means, m, familiarityReader(world, clubId))
}
