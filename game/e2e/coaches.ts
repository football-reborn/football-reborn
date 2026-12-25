// page 150's coaches no longer all know two formations or more, so a spec that needs one asks for the first whose formations fit
// rather than taking the first row.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import type { RuntimePack } from '@football-reborn/contract'
import { buildPackIndex, coachListView } from '../../packages/engine/src/index.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')

/** The `coachId` of the first coach page 150 lists on `seed` whose formations fit; throws when none does. */
export function coachKnowing(seed: string, fits: (formations: readonly string[]) => boolean): number {
  const runtime = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'build/runtime-pack.json.gz'))).toString('utf8')) as RuntimePack
  const pack = buildPackIndex(runtime, 'e2e')
  const coach = coachListView(pack, seed).coaches.find((c) => fits(c.formations))
  if (!coach) throw new Error(`no coach of seed ${seed} knows a formation that fits`)
  return coach.coachId
}
