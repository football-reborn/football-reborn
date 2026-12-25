// a world without the coaches' season rows, trophy rows and records (WM-238), which no draw or result reads, so the hashes
// recorded without these records (golden.json, MAT-109) still pin the results.
import type { World } from '../src/index.ts'

export function withoutCoachRecords(w: World): World {
  const { history: { retiredCoaches: _, ...history }, coaches, userManager, retiredManager, ...rest } = w
  const bare = <T extends { seasons: unknown; trophies: unknown }>(c: T) => { const { seasons: _s, trophies: _t, ...k } = c; return k }
  return {
    ...rest, history,
    ...(coaches ? { coaches: Object.fromEntries(Object.entries(coaches).map(([id, c]) => [id, bare(c)])) } : {}),
    userManager: userManager ? bare(userManager) : null,
    ...(retiredManager ? { retiredManager: bare(retiredManager) } : {}),
  } as unknown as World
}
