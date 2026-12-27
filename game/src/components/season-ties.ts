// Whether a table has a tie on points beyond the user's own pair (game/src/components/season-ties.ts, G368): the
// season-position line already names the user's tie, so the note above the table is for any other two clubs level on points.

/** True when two clubs of `table` are level on points other than only the pair {`userClubId`, `userTie.clubId`}. */
export function otherTies(
  table: readonly { clubId: number; points: number }[],
  userTie: { clubId: number } | null,
  userClubId: number | null,
): boolean {
  const byPoints = new Map<number, number[]>()
  for (const row of table) {
    const group = byPoints.get(row.points) ?? []
    group.push(row.clubId)
    byPoints.set(row.points, group)
  }
  for (const group of byPoints.values()) {
    if (group.length < 2) continue
    if (userTie !== null && userClubId !== null && group.length === 2 && group.includes(userClubId) && group.includes(userTie.clubId)) continue
    return true
  }
  return false
}
