// UI-2501: an own goal is drawn as the author's touch of a cross or a pass into his own net, and the banner, the panel and the
// scorers under the score name him with (o.g.). Over seeded matches, played on the standalone match page at the phone by the
// own-goal probe (scripts/match-scan-page.ts). The matches are made by `node scripts/match-scan.ts pages` with the engine.
// G262_SHOTS=<folder> saves the page at the touch and at the banner of the first own goal, at the phone and the MatePad in
// landscape.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

import { OG_PROBE, type ProbeOwnGoal } from '../../scripts/match-scan-page.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { newChosenContext } from './context.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
/** The matches (seed:club index:matchday) of the match scan's sample (scan-N, club N − 1) that hold an own goal: in open play
 *  (scan-3, scan-18), from a free kick passed in, with a team-mate running to the same spot (scan-1), with a header (scan-14), with a
 *  header from a corner (scan-13) and from a throw-in (scan-20), and off a long ball (scan-6). */
const SEEDS = 'scan-6:5:4,scan-3:2:3,scan-14:13:1,scan-20:19:1,scan-13:12:7,scan-18:17:1,scan-1:0:2'
/** Matches whose goals from play are made own goals of the marker, each with one scored one on one with the keeper: round him (scan-3,
 *  scan-8) or with a shot (scan-11, scan-9). */
const MADE = 'scan-3:2:5,scan-8:7:2,scan-11:10:3,scan-9:8:5'

/** Select match `i`, jump to `at`: 0.1 s after the own goal's touch starts, or 0.6 s into its goal segment. */
const JUMP_OWN_GOAL = String.raw`(i, at) => {
  selectMatch(i); setPlaying(false);
  let j = -1;
  for (let q = 0; q < T.segs.length; q++) { const sg = T.segs[q]; if (sg && sg.type === 'goal' && sg.act && sg.act.k === 'own-goal') { j = q; break } }
  if (j < 0) return false;
  const goal = T.segs[j];
  let touch = null;
  for (let q = 0; q < j; q++) { const sg = T.segs[q]; if (sg && sg.ri === goal.ri && sg.n === goal.n && sg.type === 'shot') touch = sg }
  if (!touch) return false;
  jump(at === 'touch' ? touch.t0 + 0.1 : goal.t0 + 0.6);
  return true;
}`

test.describe.configure({ mode: 'serial' })
const results: { key: string; ownGoals: ProbeOwnGoal[] }[] = []
let dir = ''

test.beforeAll(async ({ browser }) => {
  test.setTimeout(20 * 60_000)
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'match-own-goals-'))
  const ctx = await newChosenContext(browser, { ...PHONE })
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  for (const [sub, seeds, flags] of [['real', SEEDS, []], ['made', MADE, ['--goals-as-own']]] as const) {
    const out = path.join(dir, sub)
    execFileSync('node', [path.join(ROOT, 'scripts/match-scan.ts'), 'pages', '--seeds', seeds, '--out', out, ...flags], { stdio: 'inherit' })
    const keys = JSON.parse(fs.readFileSync(path.join(out, 'matches.json'), 'utf8')) as string[]
    await page.goto(`file://${path.join(out, 'matches.html')}`)
    for (let i = 0; i < keys.length; i++) {
      const ownGoals = await page.evaluate(`(${OG_PROBE})(${i})`) as ProbeOwnGoal[]
      results.push({ key: keys[i], ownGoals })
    }
  }
  await ctx.close()
  expect(errors).toEqual([])
})
test.afterAll(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }) })

test('UI-2501: an own goal is drawn as the author\'s touch of a cross or a pass into his own net, and the banner, the panel and the scorers name him with (o.g.), over seeded matches', async ({ browser }) => {
  const all = results.flatMap((r) => r.ownGoals.map((x) => ({ key: r.key, ...x })))
  const caseLine = (x: ProbeOwnGoal & { key: string }) => `${x.key} ${x.t}'${x.p ? '+' + x.p : ''} how ${x.how ?? 'none'} side ${x.side} author ${x.author ?? 'none'} touch ${x.touch ?? 'none'} dTouch ${x.dTouch ?? 'none'} bad [${x.bad.join(', ')}]`
  console.log(`UI-2501: ${all.length} own goals`)
  for (const x of all) console.log(`  ${caseLine(x)}`)
  expect(results.filter((r) => r.ownGoals.length === 0).map((r) => r.key), 'matches with no own goal').toEqual([])
  const shots = process.env.G262_SHOTS
  if (shots) {
    const firstIdx = results.findIndex((r) => r.ownGoals.length > 0)
    fs.mkdirSync(shots, { recursive: true })
    for (const [tag, dev] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE]] as const) {
      const ctx = await newChosenContext(browser, { ...dev })
      const page = await ctx.newPage()
      await page.goto(`file://${path.join(dir, 'real', 'matches.html')}`)
      for (const at of ['touch', 'banner'] as const) {
        const ok = await page.evaluate(`(${JUMP_OWN_GOAL})(${firstIdx}, '${at}')`) as boolean
        if (!ok) { console.log(`UI-2501: no ${at} moment for the screenshot`); continue }
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
        await page.screenshot({ path: path.join(shots, `own-goal-page-${at}-${tag}.png`) })
      }
      await ctx.close()
    }
  }
  const bad = all.filter((x) => x.bad.length > 0).map(caseLine)
  expect(bad, 'own goals with a fault').toEqual([])
})
