// a world without the lineup fills (WM-24), which no draw or result reads, so the hashes recorded without the fills still pin the results.
import type { World } from '../src/index.ts'

export function withoutLineupFills(w: World): World {
  const { lineupFills: _, ...rest } = w
  return rest as World
}
