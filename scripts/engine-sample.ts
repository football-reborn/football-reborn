// Where the engine moves the ball after a forward wins a contest in the FW line (MAT-183): over the scan sample of
// scripts/match-scan.ts (careers scan-1, scan-2, …, user club index c, `per` matchdays each), followed to the end, the contests won by
// the side with the ball in the FW line whose clone in control plays LFW, CFW or RFW, by zone (CFW, wide), and where the ball goes next
// (the move's line, a chance or a restart).
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

import type { RuntimePack } from '../packages/contract/src/index.ts'
import { buildPackIndex } from '../packages/engine/src/index.ts'
import type { PageMatch } from '../game/src/components/match/record.ts'
import { seededMatches } from './match-scan.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

interface Act {
  k: string; s: number; z: number; a: [number, number] | null; ts: number; tz: number
  sp?: string; out?: string; oo?: string; rd?: string; cn?: boolean; rs?: boolean; rb?: boolean
}
const FW_SLOTS = new Set(['LFW', 'CFW', 'RFW'])
const NO_CONTEST_SP = new Set(['penalty', 'corner', 'goal-kick'])
const CHANCE_KINDS = new Set(['goal', 'own-goal', 'save', 'wide', 'blocked'])
const RESTART_KINDS = new Set(['foul', 'throw-in', 'corner'])
const nextLineOf = (z: number) => (z === 15 ? 0 : Math.floor(z / 3) + 1)
export interface ZoneCounts { won: number; move: number; next: number[]; chance: number; restart: number }
export interface EngineAcc { matches: number; all: ZoneCounts; cfw: ZoneCounts; wide: ZoneCounts }
const newZoneCounts = (): ZoneCounts => ({ won: 0, move: 0, next: new Array(6).fill(0), chance: 0, restart: 0 })
const newEngineAcc = (): EngineAcc => ({ matches: 0, all: newZoneCounts(), cfw: newZoneCounts(), wide: newZoneCounts() })

function countEnginePage(page: PageMatch, acc: EngineAcc) {
  acc.matches++
  for (const row of page.rows) for (const a0 of row.acts) {
    const a = a0 as unknown as Act
    if (a.z < 12 || a.z > 14) continue
    if (a.cn || a.rs || a.rb) continue
    if (a.sp && NO_CONTEST_SP.has(a.sp)) continue
    if (a.sp === 'free-kick' && a.out !== 'pass') continue
    if (!a.a) continue
    const app = page.apps[a.s]?.[a.a[1]]
    if (!app || !FW_SLOTS.has(app.slot)) continue
    let ending: 'move' | 'chance' | 'restart' | null = null
    if (a.oo !== undefined || a.rd !== undefined || CHANCE_KINDS.has(a.k)) ending = 'chance'
    else if (a.k === 'keep') ending = 'move'
    else if (RESTART_KINDS.has(a.k) && a.ts === a.s) ending = 'restart'
    if (!ending) continue
    const zone = a.z === 13 ? 'cfw' : 'wide'
    for (const c of [acc.all, acc[zone]]) {
      c.won++
      if (ending === 'move') { c.move++; c.next[nextLineOf(a.tz)]++ }
      else if (ending === 'chance') c.chance++
      else c.restart++
    }
  }
}

function loadPack() {
  const json = gunzipSync(fs.readFileSync(path.join(ROOT, 'build/runtime-pack.json.gz')))
  return buildPackIndex(JSON.parse(json.toString('utf8')) as RuntimePack, createHash('sha256').update(json).digest('hex'))
}

/** The counts of the first `n` matches of the scan sample, `per` a career; MAT-183 reads them. */
export function engineSample(n = 200, per = 10): EngineAcc {
  const pack = loadPack(), acc = newEngineAcc()
  for (let c = 0; acc.matches < n; c++) {
    const want = Math.min(per, n - acc.matches)
    if (want <= 0) break
    const ms = seededMatches(pack, `scan-${c + 1}`, c, want)
    if (!ms.length) break
    for (const { page } of ms) countEnginePage(page, acc)
  }
  return acc
}
