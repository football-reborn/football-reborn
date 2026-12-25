// the formations as the user's pickers offer them, at a stop and on Tactics, in three groups under the same labels: his manager's
// preferred, the others he knows (WM-227), then the rest of WM-18's, each group in its own order.
import type { FormationId } from '../worker/protocol.ts'

export type FormationGroup = 'preferred' | 'known' | 'other'

export const GROUP_LABEL = {
  preferred: 'tactics.formation.preferred-group', known: 'tactics.formation.known', other: 'tactics.formation.other',
} as const satisfies Record<FormationGroup, string>

/** The formations `all` in the three groups; with no manager (`known` empty) every formation is in the last. */
export function formationGroups(all: readonly FormationId[], known: readonly FormationId[]): [FormationGroup, FormationId[]][] {
  const mine = known.filter((f) => all.includes(f))
  return [['preferred', mine.slice(0, 1)], ['known', mine.slice(1)], ['other', all.filter((f) => !mine.includes(f))]]
}
