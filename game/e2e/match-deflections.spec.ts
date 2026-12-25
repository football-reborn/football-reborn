// UI-3153, UI-3151: a shot that wins a corner is drawn touched by a clone of the defending side, near the ball, the ball leaving
// over the goal line wide of the goal on the corner's side, and told as deflected; off the woodwork and at a penalty the goalkeeper
// gives the corner, and after he is gone round an opponent turns the ball behind where the dribble ends. Over seeded matches,
// played on the standalone match page at the phone by the deflection probe (scripts/match-scan-page.ts). The matches are made by
// `node scripts/match-scan.ts pages` with the engine. G295_SHOTS=<folder> saves the page at the touch (+0.08 s) and 0.7 s later of
// the first told deflection, at the phone and the MatePad in landscape.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

import { DEFLECT_PROBE, type ProbeDeflection } from '../../scripts/match-scan-page.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { newChosenContext } from './context.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const SEEDS = 'scan-1:0,scan-2:1,scan-3:2,scan-4:3'
const MATCHDAYS = 2

/** Select match `i`, jump to the touch of the first shot a row tells as deflected, in a row with no goal (its line waits for the goal): 0.08 s after the touch, or 0.7 s later. */
const JUMP_DEFLECTION = String.raw`(i, at) => {
  selectMatch(i); setPlaying(false);
  for (let ri = 0; ri < m.rows.length; ri++) {
    const row = m.rows[ri];
    for (let n = 0; n < row.acts.length; n++) {
      const a = row.acts[n];
      if (!(a.k === 'wide' && a.re === 'corner') || row.fa !== n || row.acts.some((x) => x.k === 'goal')) continue;
      const segs = T.segs.filter((s) => s.ri === ri && s.n === n);
      const blk = segs.find((s) => s.type === 'block' && s.out === 'corner');
      const touch = blk ? blk.t0 : null;
      if (touch === null) continue;
      jump(touch + (at === 'touch' ? 0.08 : 0.78));
      return true;
    }
  }
  return false;
}`

type Result = { key: string; deflections: ProbeDeflection[] }
test.describe.configure({ mode: 'serial' })
const plain: Result[] = []
const woodwork: Result[] = []
const penalty: Result[] = []
const round: Result[] = []
let dir = ''

test.beforeAll(async ({ browser }) => {
  test.setTimeout(20 * 60_000)
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'match-deflections-'))
  execFileSync('node', [path.join(ROOT, 'scripts/match-scan.ts'), 'pages', '--seeds', SEEDS, '--matchdays', String(MATCHDAYS), '--out', dir], { stdio: 'inherit' })
  const keys = JSON.parse(fs.readFileSync(path.join(dir, 'matches.json'), 'utf8')) as string[]
  const ctx = await newChosenContext(browser, { ...PHONE })
  const errors: string[] = []
  const run = async (force: string | null, into: Result[]) => {
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`file://${path.join(dir, 'matches.html')}`)
    for (let i = 0; i < keys.length; i++) {
      const deflections = await page.evaluate(`(${DEFLECT_PROBE})(${i}${force ? `, '${force}'` : ''})`) as ProbeDeflection[]
      into.push({ key: keys[i], deflections })
    }
    await page.close()
  }
  await run(null, plain)
  await run('woodwork', woodwork)
  await run('penalty', penalty)
  await run('round', round)
  await ctx.close()
  expect(errors).toEqual([])
})
test.afterAll(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }) })

const caseLine = (x: ProbeDeflection & { key: string }) => `${x.key} ${x.t}'${x.p ? '+' + x.p : ''} k ${x.k} ww ${x.ww} oo ${x.oo ?? 'none'} rd ${x.rd ?? 'none'} sp ${x.sp ?? 'none'} how ${x.how ?? 'none'} toucher ${x.toucher ?? 'none'} gk ${x.gk} side ${x.side ?? 'none'} d ${x.d ?? 'none'} cross ${x.cross ?? 'none'} sideOk ${x.sideOk} vmax ${x.vmax} told ${x.told} bad [${x.bad.join(', ')}] | ${x.text}`

test('UI-3153: a shot that wins a corner is last touched by the defending side, near its line, and leaves over the goal line wide of the goal on the corner\'s side, told as deflected, over seeded matches', async ({ browser }) => {
  const all = plain.flatMap((r) => r.deflections.map((x) => ({ key: r.key, ...x })))
  console.log(`UI-3153: ${all.length} shots given as a corner`)
  for (const x of all) console.log(`  ${caseLine(x)}`)
  expect(all.length, 'the matches hold shots that won a corner').toBeGreaterThan(0)
  const shots = process.env.G295_SHOTS
  if (shots) {
    fs.mkdirSync(shots, { recursive: true })
    for (const [tag, dev] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE]] as const) {
      const ctx = await newChosenContext(browser, { ...dev })
      const page = await ctx.newPage()
      await page.goto(`file://${path.join(dir, 'matches.html')}`)
      for (const at of ['touch', 'later'] as const) {
        let ok = false
        for (let i = 0; i < plain.length && !ok; i++) ok = await page.evaluate(`(${JUMP_DEFLECTION})(${i}, '${at}')`) as boolean
        if (!ok) { console.log(`UI-3153: no ${at} moment for the screenshot`); continue }
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
        await page.screenshot({ path: path.join(shots, `deflection-page-${at}-${tag}.png`) })
      }
      await ctx.close()
    }
  }
  const bad = all.filter((x) => x.bad.length > 0).map(caseLine)
  expect(bad, 'shots given as a corner with a fault').toEqual([])
})

test('UI-3151: off the woodwork and at a penalty the goalkeeper gives the corner, and after he is gone round an opponent on the ball does, over seeded matches whose corners are set to each case', async () => {
  const ww = woodwork.flatMap((r) => r.deflections.map((x) => ({ key: r.key, ...x })))
  const pen = penalty.flatMap((r) => r.deflections.map((x) => ({ key: r.key, ...x })))
  const all = [...ww, ...pen]
  console.log(`UI-3151: ${ww.length} shots set off the woodwork, ${pen.length} at a penalty`)
  for (const x of all) console.log(`  ${caseLine(x)}`)
  expect(all.length, 'the matches hold shots set off the woodwork or at a penalty').toBeGreaterThan(0)
  const bad = all.filter((x) => x.bad.length > 0).map(caseLine)
  expect(bad, 'shots set off the woodwork or at a penalty with a fault').toEqual([])
  const rnd = round.flatMap((r) => r.deflections.filter((x) => x.rd === 'corner').map((x) => ({ key: r.key, ...x })))
  console.log(`UI-3151: ${rnd.length} corners after the goalkeeper is gone round`)
  for (const x of rnd) console.log(`  ${caseLine(x)}`)
  expect(rnd.length, 'the matches hold corners set after the goalkeeper is gone round').toBeGreaterThan(0)
  expect(rnd.filter((x) => x.bad.length > 0).map(caseLine), 'corners after the goalkeeper is gone round with a fault').toEqual([])
})
