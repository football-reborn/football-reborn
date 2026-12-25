// UI-728, WM-256: an outfield clone who goes in goal for the keeper who left is drawn in goal, in the keeper's kit, from the moment
// the keeper starts to leave to the end of the match. The match is the first matchday of the career scan-2 (club 2) with the
// opponent's keeper hurt at 20' and its three changes made (`node scripts/match-scan.ts pages --keeper-lost 20`), played on the
// standalone match page frame by frame at the phone and at the MatePad in landscape; a screenshot at each, at a moment with the
// ball near his goal and him in view.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { newChosenContext } from './context.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

/** What the page draws for the side that lost its keeper, read frame by frame at 1x (60 frames a second). */
interface KeeperRead {
  /** the time the keeper starts to leave, in the page's seconds */
  swap: number
  /** frames in which the figures drawn in goal for that side, on the pitch, are not exactly the keeper before `swap` or the clone after it */
  wrong: { t: number; inGoal: string[] }[]
  frames: number
  /** the kits drawPose was given for the clone, before and after `swap`: 'gk' for the keeper's kit, 'field' for the outfield one */
  kits: { before: string[]; after: string[] }
  /** the clone's median distance from his own goal line after `swap`, in metres */
  depthAfter: number
  /** moments after `swap` with the ball within 20 m of that goal, one a second of play, for the screenshot */
  near: number[]
}

const READ = String.raw`() => {
  selectMatch(0); setPlaying(false);
  const m = M[0], e = m.rows.flatMap((r) => r.ev).find((x) => x.k === 'in-goal');
  if (!e) return { swap: -1, wrong: [], frames: 0, kits: { before: [], after: [] }, depthAfter: 99, near: [] };
  const mover = T.byKey.get(e.a[0] * 100 + e.a[1]), keeper = T.byKey.get(e.b[0] * 100 + e.b[1]), s = mover.s, swap = keeper.exitStart;
  const name = (f) => (f === mover ? 'clone' : f === keeper ? 'keeper' : 'other ' + f.k);
  let cur = null; const kits = { before: [], after: [] };
  const fig0 = drawFigure, pose0 = drawPose;
  drawFigure = (f) => { cur = f; try { fig0(f) } finally { cur = null } };
  drawPose = (c, kit, ...rest) => { if (cur === mover) (tau < swap ? kits.before : kits.after).push(kit === m.kit[s].gk ? 'gk' : 'field'); return pose0(c, kit, ...rest) };
  const wrong = [], depths = [], near = []; let frames = 0, nearSec = -1;
  tau = 0; settleTo(0);
  while (tau < T.total - 1e-9) {
    tau = Math.min(T.total, tau + 1 / 60); update(1 / 60); frames++;
    const on = T.figs.filter((f) => f.s === s && onPitch(f, tau) && tau < f.exitStart && inGoal(f)).map(name);
    const want = tau < swap ? ['keeper'] : tau >= mover.exitStart ? [] : ['clone'];
    if (on.join() !== want.join()) wrong.push({ t: +tau.toFixed(2), inGoal: on });
    if (tau >= swap + 3 && tau < mover.exitStart) {
      depths.push(Math.abs(mover.y - ownGoalY(s)) * 105 / H);
      if (nearSec !== Math.floor(tau) && Math.abs(B.y - ownGoalY(s)) * 105 / H < 20) { near.push(tau); nearSec = Math.floor(tau) }
    }
    if (frames % 30 === 0) draw();
  }
  drawFigure = fig0; drawPose = pose0;
  depths.sort((a, b) => a - b);
  return { swap, wrong: wrong.slice(0, 20), frames, kits, depthAfter: +(depths[Math.floor(depths.length / 2)] ?? 99).toFixed(1), near };
}`

/** Whether the clone in goal is in view: feet, waist and head inside the pitch's canvas, with no key or panel over them. */
const SEEN = String.raw`() => {
  const m = M[0], e = m.rows.flatMap((r) => r.ev).find((x) => x.k === 'in-goal');
  if (!e) return false;
  const f = T.byKey.get(e.a[0] * 100 + e.a[1]);
  if (!f) return false;
  const r = cv.getBoundingClientRect();
  for (const p of [proj(f.x, f.y), proj(f.x, f.y, 0.9), proj(f.x, f.y, 1.8)]) {
    if (p.x < 12 || p.x > cssW - 12 || p.y < 12 || p.y > cssH - 12) return false;
    if (document.elementFromPoint(r.left + p.x, r.top + p.y) !== cv) return false;
  }
  return true;
}`

test('UI-728: an outfield clone who goes in goal for the keeper who left is drawn in goal in the keeper\'s kit from that moment', async ({ browser }, info) => {
  test.setTimeout(15 * 60_000)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'match-keeper-'))
  execFileSync('node', [path.join(ROOT, 'scripts/match-scan.ts'), 'pages', '--seeds', 'scan-2:1', '--matchdays', '1', '--keeper-lost', '20', '--out', dir], { stdio: 'inherit' })
  for (const [tag, dev] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE]] as const) {
    const ctx = await newChosenContext(browser, { ...dev })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`file://${path.join(dir, 'matches.html')}`)
    const r = await page.evaluate(`(${READ})()`) as KeeperRead
    expect(r.swap, `${tag}: an outfield clone goes in goal for the keeper who left`).toBeGreaterThan(0)
    expect(r.frames, tag).toBeGreaterThan(0)
    expect(r.wrong, `${tag}: frames whose figure in goal is not the keeper, then the clone`).toEqual([])
    expect(r.kits.after.length, `${tag}: the clone drawn after the keeper left`).toBeGreaterThan(0)
    expect(new Set(r.kits.after), `${tag}: the clone's kit after the keeper left`).toEqual(new Set(['gk']))
    expect(new Set(r.kits.before), `${tag}: the clone's kit before`).toEqual(new Set(['field']))
    expect(r.depthAfter, `${tag}: the clone's median distance from his goal line in goal`).toBeLessThan(11)
    expect(r.near.length, `${tag}: a ball near his goal after the keeper left`).toBeGreaterThan(0)
    let seen = false
    for (const t of r.near) {
      await page.evaluate(`jump(${t})`)
      await page.waitForTimeout(400)
      if (await page.evaluate(`(${SEEN})()`) as boolean) { seen = true; break }
    }
    expect(seen, `${tag}: a moment with the ball near his goal and him in view`).toBe(true)
    await page.screenshot({ path: info.outputPath(`g139-${tag}.png`) })
    expect(errors).toEqual([])
    await ctx.close()
  }
  fs.rmSync(dir, { recursive: true, force: true })
})
