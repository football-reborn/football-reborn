// a world without the penalty marks of its results' goals, which the newspaper's match report reads and no draw or result
// does, so the hashes recorded without the marks (golden.json, MAT-109) still pin the results; match-report.test.ts pins the marks.
// and without the own goal's author, which the reports, the newspaper and the match page read and no draw or result does.
import type { MatchResult, World } from '../src/index.ts'

const bare = <R extends MatchResult | null>(r: R): R =>
  (r && r.scorers.some((g) => g.penalty || g.ownBy !== undefined)
    ? { ...r, scorers: r.scorers.map(({ penalty: _, ownBy: __, ...g }) => g) }
    : r)

export function withoutPenaltyMarks(w: World): World {
  const s = w.seasonState
  return {
    ...w,
    seasonState: {
      ...s,
      divisions: s.divisions.map((d) => ({ ...d, results: d.results.map(bare) })),
      ...(s.friendlies ? { friendlies: s.friendlies.map((f) => ({ ...f, result: bare(f.result) })) } : {}),
      ...(s.cups ? {
        cups: s.cups.map((c) => ({
          ...c,
          rounds: c.rounds.map((r) => ({ ...r, ties: r.ties.map((t) => ({ ...t, result: bare(t.result) })) })),
          ...(c.groups ? { groups: c.groups.map((g) => ({ ...g, results: g.results.map(bare) })) } : {}),
        })),
      } : {}),
    },
  }
}
