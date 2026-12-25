// the v10 content pack holds each real person once, in `people`, and each player as a profile pointing at it.

/**
 * Each player of a v10 content pack joined to its person, in the v9 shape: the person's identity, appearance and
 * sources (provenance before v13) beside the profile, with `person` kept. The scripts that read legends from the pack read them through here.
 */
export function legendsOf(pack: { people?: Record<string, any>[]; players: Record<string, any>[] }): Record<string, any>[] {
  const people = new Map((pack.people ?? []).map((p) => [p.id, p]))
  return pack.players.map((player) => {
    const { id: _id, ...person } = people.get(player.person) ?? {}
    return { ...player, ...person, id: player.id, person: player.person }
  })
}
