// UI-3280: one foul is one challenge and one fall. Over seeded matches, from a foul until its free kick or penalty is played, the
// player who fouled makes no second challenge, the player fouled does not go down again and no other foul is drawn. The matches are
// made by `node scripts/match-scan.ts pages` with the engine.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

import { FOUL_PROBE, type ProbeFoul } from '../../scripts/match-scan-page.ts'
import { PHONE } from './devices.ts'
import { newChosenContext } from './context.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const SEEDS = 'scan-9:9:4,scan-1:1:1,scan-2:2:1,scan-3:2:5,scan-2:1:1,scan-1:0:1,scan-7:6:1,scan-2:1:3'

test('UI-3280: a player who fouls makes one challenge and the player fouled goes down once before the free kick is played, over seeded matches', async ({ browser }) => {
  test.setTimeout(20 * 60_000)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'match-fouls-'))
  try {
    execFileSync('node', [path.join(ROOT, 'scripts/match-scan.ts'), 'pages', '--seeds', SEEDS, '--out', dir], { stdio: 'inherit' })
    const keys = JSON.parse(fs.readFileSync(path.join(dir, 'matches.json'), 'utf8')) as string[]
    const ctx = await newChosenContext(browser, { ...PHONE })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`file://${path.join(dir, 'matches.html')}`)
    const all: (ProbeFoul & { key: string })[] = []
    for (let i = 0; i < keys.length; i++) for (const f of await page.evaluate(`(${FOUL_PROBE})(${i})`) as ProbeFoul[]) all.push({ key: keys[i], ...f })
    await ctx.close()
    const bad = all.filter((f) => f.bad.length).map((f) => `${f.key} ${f.t}'${f.p ? '+' + f.p : ''} at ${f.at}: ${f.bad.join('; ')}`)
    const taken = all.filter((f) => f.taken && f.restart === 'free-kick'), hurt = all.filter((f) => f.hurt)
    console.log(`UI-3280: ${all.length} fouls, ${taken.length} free kicks whose action ends in a foul, ${hurt.length} players hurt by the foul, ${bad.length} with a second challenge, fall or foul before the kick`)
    expect(errors).toEqual([])
    expect(taken.length).toBeGreaterThan(0)
    expect(hurt.length).toBeGreaterThan(0)
    expect(all.filter((f) => f.restart && f.played === null).map((f) => `${f.key} ${f.t}' at ${f.at}`), 'every free kick and penalty is played').toEqual([])
    expect(bad).toEqual([])
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
