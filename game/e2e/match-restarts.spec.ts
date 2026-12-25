// UI-1330: no restart is drawn back to its taker. Over seeded matches, the taker of a throw-in, a corner, a free kick, a goal kick,
// a penalty or a kick-off never plays the ball to himself and is never drawn playing it again before another player touches it
// (Laws 8, 13 and 15). The matches are made by `node scripts/match-scan.ts pages` with the engine.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

import { RESTART_PROBE, type ProbeRestart } from '../../scripts/match-scan-page.ts'
import { PHONE } from './devices.ts'
import { newChosenContext } from './context.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
// and the 5th match of scan-14 (club 13), whose kick-off at 52' after a goal starts a shot of the kicker's own
const SEEDS = 'scan-10:9,scan-6:5,scan-17:17,scan-23:3,scan-14:13:5'

test.describe.configure({ mode: 'serial' })
const results: { key: string; restarts: ProbeRestart[] }[] = []
let dir = ''

test.beforeAll(async ({ browser }) => {
  test.setTimeout(20 * 60_000)
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'match-restarts-'))
  execFileSync('node', [path.join(ROOT, 'scripts/match-scan.ts'), 'pages', '--seeds', SEEDS, '--matchdays', '1', '--out', dir], { stdio: 'inherit' })
  const keys = JSON.parse(fs.readFileSync(path.join(dir, 'matches.json'), 'utf8')) as string[]
  const ctx = await newChosenContext(browser, { ...PHONE })
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`file://${path.join(dir, 'matches.html')}`)
  for (let i = 0; i < keys.length; i++) {
    const restarts = await page.evaluate(`(${RESTART_PROBE})(${i})`) as ProbeRestart[]
    results.push({ key: keys[i], restarts })
  }
  await ctx.close()
  expect(errors).toEqual([])
})
test.afterAll(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }) })

test('UI-1330: no throw-in, corner, free kick, goal kick or kick-off is drawn back to its taker, nor its taker playing the ball again before another player touches it, over seeded matches', () => {
  const all = results.flatMap((r) => r.restarts.map((x) => ({ key: r.key, ...x })))
  const byKind: Record<string, number> = {}
  for (const r of all) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1
  const bad = all.filter((r) => r.bad).map((r) => `${r.key} ${r.t}'${r.p ? '+' + r.p : ''} ${r.kind} mode ${r.mode} ${r.slot} ${r.how} via ${r.seg} act ${r.act}`)
  console.log(`UI-1330: ${all.length} restarts (${JSON.stringify(byKind)}), ${bad.length} drawn back to the taker`)
  for (const k of ['throw-in', 'corner', 'free-kick', 'goal-kick', 'kick-off']) expect(byKind[k] ?? 0, k).toBeGreaterThan(0)
  expect(bad).toEqual([])
})
