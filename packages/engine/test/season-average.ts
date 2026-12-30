// a world without the average rating a clone's season row keeps since WM-148 and without the per-club split of a row, which no draw or result reads, so the
// hashes recorded without the average (golden.json, MAT-109) still pin the results; LIF-037 pins the average.
import type { SeasonRow, World } from '../src/index.ts'

const bare = ({ ratingTenths: _r, clubs: _c, ...row }: SeasonRow): SeasonRow => row
const rows = <T extends { seasons: SeasonRow[] }>(c: T): T => ({ ...c, seasons: c.seasons.map(bare) })

export function withoutSeasonAverage(w: World): World {
  return {
    ...w,
    clones: Object.fromEntries(Object.entries(w.clones).map(([id, c]) => [id, rows(c)])),
    history: { ...w.history, retired: Object.fromEntries(Object.entries(w.history.retired).map(([id, r]) => [id, rows(r)])) },
  } as World
}
