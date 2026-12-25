// Lookup indexes over a runtime pack (§4.3). The engine never mutates the pack (P2, DEC-3).
import type { RuntimeCoach, RuntimeCompetition, RuntimeFictionalClub, RuntimePack, RuntimePerson, RuntimePlayer } from '@football-reborn/contract'
import type { ClubId, DnaId } from './ids.ts'
import type { Role } from './types.ts'

export interface PackIndex {
  readonly pack: RuntimePack
  readonly fingerprint: string
  readonly personById: ReadonlyMap<DnaId, RuntimePerson>         // every person of the pack, by id
  readonly dnaById: ReadonlyMap<DnaId, RuntimePlayer>              // each player profile, by its person: a DNA is a person 
  readonly dnaIds: readonly DnaId[]                                 // ascending person id of the people with a player profile: the WM-145 first-name draw
  readonly dnaIdsByRole: Readonly<Record<Role, readonly DnaId[]>>   // ascending person id: the sampling order
  readonly coachByPerson: ReadonlyMap<DnaId, RuntimeCoach>         // each coach profile, by its person 
  readonly coachDnaIds: readonly DnaId[]                            // ascending person id of the people with a coach profile: the WM-222 draw
  readonly refereeDnaIds: readonly DnaId[]                          // ascending person id of the people with a referee profile alone: WM-236's clones
  readonly clubById: ReadonlyMap<ClubId, RuntimeFictionalClub>   // club ids in the world are fictional-club ids
  readonly league: { readonly competition: RuntimeCompetition; readonly clubIds: readonly ClubId[] }
}

export function buildPackIndex(pack: RuntimePack, fingerprint: string): PackIndex {
  const byId = (a: { id: number }, b: { id: number }) => a.id - b.id
  const players = [...pack.players].sort((a, b) => a.person - b.person)
  const dnaIdsByRole: Record<Role, DnaId[]> = { P: [], D: [], M: [], F: [] }
  for (const p of players) dnaIdsByRole[p.role as Role]?.push(p.person as DnaId)
  const coaches = [...(pack.coaches ?? [])].sort((a, b) => a.person - b.person)
  const competition = pack.competitions[0]
  return {
    pack,
    fingerprint,
    personById: new Map(pack.people.map((p) => [p.id as DnaId, p])),
    dnaById: new Map(players.map((p) => [p.person as DnaId, p])),
    dnaIds: players.map((p) => p.person as DnaId),
    dnaIdsByRole,
    coachByPerson: new Map(coaches.map((c) => [c.person as DnaId, c])),
    coachDnaIds: coaches.map((c) => c.person as DnaId),
    refereeDnaIds: [...new Set((pack.referees ?? []).map((r) => r.person as DnaId))]
      .filter((p) => !players.some((d) => d.person === p) && !coaches.some((c) => c.person === p)).sort((a, b) => a - b),
    clubById: new Map(pack.fictionalClubs.map((c) => [c.id as ClubId, c])),
    league: {
      competition,
      clubIds: pack.fictionalClubs.filter((c) => c.competition === competition.id).sort(byId).map((c) => c.id as ClubId),
    },
  }
}
