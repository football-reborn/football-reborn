// seeded followed matches played on game/pages/match/page.html at the phone: UI-981 breaks are drawn as runs up the pitch,
// UI-982 one-on-ones bring the keeper off his line and round the keeper with a dribble past him, UI-983 each side's height with the
// ball follows its mentality and UI-984 the statistics panel counts the counter-attacks. The matches are made by `node
// scripts/match-scan.ts pages` with the engine.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

import { PHONE } from './devices.ts'
import { newChosenContext } from './context.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
/** The careers (seed:club index) whose first matchday the rows play, and scan-12's 4th match alone, which holds a one-on-one
 *  that rounds the keeper. */
const SEEDS = 'scan-2:1,scan-5:4,scan-9:8,scan-14:13,scan-3:2,scan-10:9,scan-4:3,scan-12:11:4'

test.describe.configure({ mode: 'serial' })
let dir = ''
let page: Page
let keys: string[] = []
let close: () => Promise<void> = async () => {}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(20 * 60_000)
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'match-counter-'))
  execFileSync('node', [path.join(ROOT, 'scripts/match-scan.ts'), 'pages', '--seeds', SEEDS, '--matchdays', '1', '--out', dir], { stdio: 'inherit' })
  keys = JSON.parse(fs.readFileSync(path.join(dir, 'matches.json'), 'utf8')) as string[]
  const ctx = await newChosenContext(browser, { ...PHONE })
  page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`file://${path.join(dir, 'matches.html')}`)
  close = async () => {
    await ctx.close()
    expect(errors).toEqual([])
  }
})
test.afterAll(async () => {
  await close()
  if (dir) fs.rmSync(dir, { recursive: true, force: true })
})

const BREAKS = String.raw`() => {
  const KY = 105 / 95, DT = 1 / 60;
  const hypM = (p, q) => Math.hypot(p.x - q.x, (p.y - q.y) * KY);
  const out = [];
  for (let i = 0; i < M.length; i++) {
    const mm = M[i];
    const acts = mm.rows.flatMap((r) => r.acts);
    for (const a of acts) {
      if (a.cn !== true || a.k === 'lost' || a.k === 'offside') continue;
      const row = mm.rows.find((r) => r.acts.includes(a));
      selectMatch(i); setPlaying(false);
      const segs = T.segs.filter((sg) => sg.act === a);
      if (!segs.length) { out.push({ seed: i, t: row.t, p: row.p, k: a.k, bad: ['no action segments'] }); continue; }
      const t0 = segs[0].t0, lastT = segs[segs.length - 1].t1;
      jump(t0);
      const runner = fig(a.a), def = fig(a.b);
      const d0 = runner ? toFrame(a.s, runner).d : null;
      const def0 = def ? toFrame(1 - a.s, def).d : null;
      const lost = acts[acts.indexOf(a) - 1];
      // a runner who won the ball himself has it as the break starts: he receives it when the pass back to him ends
      // (read from the frame before that end, as a shot struck first time takes the ball from him in the next)
      const is = (r) => !!r && r[0] === a.a[0] && r[1] === a.a[1], won = !!lost && lost.k === 'lost' && is(lost.b);
      const back = won ? segs.find((sg) => is(sg.recv)) : null, from = won ? (back ? back.t1 - DT : Infinity) : t0;
      let receipt = -1, dR = null, dB = null, def1 = null;
      const limit = Math.min(T.total, lastT + 2);
      while (tau < limit - 1e-9) {
        tau = Math.min(limit, tau + DT); update(DT);
        if (tau >= from - 1e-6 && runner && hypM(runner, B) <= 1.5 && B.h < 0.5) {
          receipt = tau; dR = toFrame(a.s, runner).d; dB = toFrame(a.s, B).d;
          const d = fig(a.b); def1 = d ? toFrame(1 - a.s, d).d : null;
          break;
        }
      }
      const moves = T.segs.filter((sg) => sg.act === a && sg.t0 < (receipt >= 0 ? receipt : limit) - 1e-6 &&
        (sg.type === 'pass' || (sg.type === 'travel' && !sg.carry && !sg.out && sg.recv))).length;
      const relaxed = a.k === 'keep' || (a.k === 'foul' && a.ts === a.s);
      const bad = [];
      if (!runner) bad.push('no runner');
      if (receipt < 0) bad.push('ball never reaches the runner');
      if (moves < 1 || moves > 2) bad.push('moves ' + moves);
      if (receipt >= 0) {
        if (!(dB >= 0.6 - 1e-3)) bad.push('ball depth ' + dB.toFixed(3));
        if (!relaxed && !(dB >= 0.8 - 1e-3)) bad.push('ball depth ' + dB.toFixed(3) + ' under 0.8');
        if (!(dR > d0 + 1e-3)) bad.push('runner did not advance ' + d0 + ' -> ' + dR);
      }
      out.push({ seed: i, t: row.t, p: row.p, k: a.k, s: a.s, z: a.z, tz: a.tz, d0, dR, dB, def0, def1, moves, receipt, bad });
    }
  }
  return out;
}`

interface BreakRec { seed: number; t: number; p: number; k: string; d0: number | null; dR: number | null; dB: number | null; def0: number | null; def1: number | null; moves: number; bad?: string[] }

test('UI-981: a break carries the ball from where it is won to a runner up the pitch in one or two moves, over seeded matches', async () => {
  const recs = await page.evaluate(`(${BREAKS})()`) as BreakRec[]
  for (const r of recs) console.log(`UI-981 ${keys[r.seed]} ${r.t}'${r.p ? `+${r.p}` : ''} ${r.k}: runner ${r.d0?.toFixed(3)}→${r.dR?.toFixed(3)}, ball ${r.dB?.toFixed(3)}, moves ${r.moves}, defender ${r.def0?.toFixed(3)}→${r.def1?.toFixed(3)}`)
  expect(recs.length, 'breaks drawn').toBeGreaterThanOrEqual(3)
  const bad = recs.filter((r) => r.bad?.length).map((r) => `${keys[r.seed]} ${r.t}'${r.p ? `+${r.p}` : ''} ${r.k}: ${r.bad!.join('; ')}`)
  expect(bad).toEqual([])
  const withDef = recs.filter((r) => r.def0 != null && r.def1 != null)
  expect(withDef.length, 'breaks with a defender').toBeGreaterThan(0)
  const retreat = withDef.filter((r) => r.def1! < r.def0! - 1e-3).length
  expect(retreat / withDef.length, `defenders drawn back on ${retreat} of ${withDef.length} breaks`).toBeGreaterThanOrEqual(0.7)
})

const ONEONONE = String.raw`() => {
  const DT = 1 / 60;
  const refEq = (r, q) => !!r && !!q && r[0] === q[0] && r[1] === q[1];
  const ROUND_RD = new Set(['goal', 'shot', 'goal-kick', 'corner', 'throw-in', 'keep', 'recovered']);
  const out = [];
  for (let i = 0; i < M.length; i++) {
    const mm = M[i];
    const acts = mm.rows.flatMap((r) => r.acts);
    for (const a of acts) {
      if (!a.oo) continue;
      const row = mm.rows.find((r) => r.acts.includes(a));
      selectMatch(i); setPlaying(false);
      const segs = T.segs.filter((sg) => sg.act === a);
      if (!segs.length) { out.push({ seed: i, t: row.t, p: row.p, oo: a.oo, rd: a.rd, k: a.k, bad: ['no action segments'] }); continue; }
      const tBase = segs[0].t0;
      const targetSeg = segs.find((sg) => sg.type === 'shot' || sg.type === 'drib') || segs[segs.length - 1];
      const tTarget = targetSeg.t0;
      jump(tBase);
      const gk0 = keeperOf(1 - a.s, tau);
      // a pass of the forward's cut out: the ball is gone to the side, and the keeper has come at the forward who played it
      const cut = a.k === 'lost' && segs.some((sg) => sg.type === 'contest' && (sg.anim === 'interception' || sg.anim === 'anticipate')) ? fig(a.sh ?? a.a) : null;
      const dist0 = gk0 ? hyp(gk0, cut || B) : null;
      while (tau < tTarget - 1e-9) { const dt = Math.min(DT, tTarget - tau); tau += dt; update(dt); }
      const gk = keeperOf(1 - a.s, tau);
      const dist1 = gk ? hyp(gk, cut || B) : null;
      const bad = [];
      if (!gk) bad.push('no keeper');
      else {
        const off = toFrame(1 - a.s, gk).d * 105;
        if (!(off >= 3 - 1e-6)) bad.push('keeper off line ' + off.toFixed(2) + ' m');
        if (dist0 === null || dist1 === null || !(dist1 < dist0 - 1e-6)) bad.push('keeper not nearer ' + dist0 + ' -> ' + dist1);
      }
      if (a.oo === 'round' && ROUND_RD.has(a.rd)) {
        const fwd = a.sh ?? a.a, kp = a.gk;
        const idx = segs.findIndex((sg) => sg.type === 'drib' && refEq(sg.A, fwd) && refEq(sg.D, kp));
        if (idx < 0) bad.push('no drib segment with the forward and the keeper');
        else if (idx >= segs.length - 1) bad.push('drib segment is the last');
      }
      if (a.rd === 'goal') {
        let crossed = false, down = false;
        const limit = Math.min(T.total, segs[segs.length - 1].t1 + 1);
        while (tau < limit - 1e-9) {
          tau = Math.min(limit, tau + DT); update(DT);
          if (toFrame(a.s, B).d >= 1 - 1e-6) {
            crossed = true;
            const k2 = keeperOf(1 - a.s, tau);
            down = !!k2 && (k2.diveT > 0 || k2.lying);
            break;
          }
        }
        if (!crossed) bad.push('ball never crossed the goal line');
        else if (!down) bad.push('keeper not down when the ball crossed');
      }
      out.push({ seed: i, t: row.t, p: row.p, oo: a.oo, rd: a.rd, k: a.k, s: a.s, bad });
    }
  }
  return out;
}`

interface OneOnOneRec { seed: number; t: number; p: number; oo: string; rd: string | null; k: string; s: number; bad: string[] }

test('UI-982: a one-on-one brings the keeper off his line, and rounding him is drawn as a dribble past the keeper, over seeded matches', async () => {
  const recs = await page.evaluate(`(${ONEONONE})()`) as OneOnOneRec[]
  expect(recs.length, 'one-on-ones drawn').toBeGreaterThanOrEqual(3)
  expect(recs.filter((r) => r.oo === 'round').length, 'one-on-ones round the keeper').toBeGreaterThan(0)
  const bad = recs.filter((r) => r.bad.length).map((r) => `${keys[r.seed]} ${r.t}'${r.p ? `+${r.p}` : ''} ${r.k} ${r.oo}${r.rd ? `/${r.rd}` : ''}: ${r.bad.join('; ')}`)
  expect(bad).toEqual([])
})

const MENTALITY = String.raw`() => {
  selectMatch(0); setPlaying(false);
  const seg = T.segs.find((sg) => {
    if (sg.type !== 'contest' || !sg.act) return false;
    const p = playAt(sg, 0.5);
    return !p.kick && p.poss === 0;
  });
  if (!seg) return { error: 'no contest with side 0 in possession' };
  jump((seg.t0 + seg.t1) / 2);
  const acts = [...new Set(T.segs.map((sg) => sg.act).filter(Boolean))];
  const saved = acts.map((act) => ({ act, has: Object.prototype.hasOwnProperty.call(act, 'mt'), mt: act.mt }));
  const setMt = (v) => { for (const act of acts) act.mt = [v, v]; };
  const figs = T.figs.filter((f) => f.s === 0 && f.vis && tau < f.exitStart && onPitch(f, tau) && !inGoal(f));
  const recs = [];
  try {
    for (const f of figs) {
      setMt(3); const d3 = toFrame(0, shapeTarget(f, B, 0, false, tau)).d;
      setMt(5); const d5 = toFrame(0, shapeTarget(f, B, 0, false, tau)).d;
      setMt(1); const d1 = toFrame(0, shapeTarget(f, B, 0, false, tau)).d;
      const top = 0.95 - f.jy / H, bot = 0.06 - f.jy / H;
      const skip = [d1, d3, d5].some((d) => Math.abs(d - top) < 1e-6 || Math.abs(d - bot) < 1e-6);   // a target on the clamp at any of the three
      recs.push({ k: f.k, slot: m.slots[0][f.slot], d3, d5, d1, top, bot, skip });
    }
  } finally {
    for (const { act, has, mt } of saved) { if (has) act.mt = mt; else delete act.mt; }
  }
  return { recs };
}`

interface MentRec { k: number; slot: string; d3: number; d5: number; d1: number; top: number; bot: number; skip: boolean }

test('UI-983: with the ball a side\'s outfield clones stand higher on a higher mentality and lower on a lower one, over seeded matches', async () => {
  const res = await page.evaluate(`(${MENTALITY})()`) as { error?: string; recs?: MentRec[] }
  expect(res.error).toBeUndefined()
  const recs = res.recs ?? []
  const checked = recs.filter((r) => !r.skip)
  expect(checked.length, `outfield clones checked (${recs.length} visible, ${recs.length - checked.length} on the clamp boundary)`).toBeGreaterThan(0)
  const bad = checked.flatMap((r) => {
    const up = r.d5 - r.d3, down = r.d1 - r.d3
    return Math.abs(up - 0.04) <= 0.002 && Math.abs(down + 0.04) <= 0.002 ? [] : [`${r.slot} ${r.k}: ${up.toFixed(4)} up, ${down.toFixed(4)} down`]
  })
  expect(bad).toEqual([])
})

const STATS = String.raw`() => {
  const out = [];
  for (let i = 0; i < M.length; i++) {
    selectMatch(i); setPlaying(false); sayTab(false); jump(T.total); sayTab(true);
    const lis = [...document.querySelectorAll('#statList li')];
    const last = lis[lis.length - 1];
    const label = last ? (last.querySelector('.l')?.textContent ?? null) : null;
    const values = last ? [...last.querySelectorAll('.v')].map((x) => x.textContent) : [];
    const acts = M[i].rows.flatMap((r) => r.acts);
    const lastAct = [...acts].reverse().find((a) => Array.isArray(a.st) && a.st.length === 2);
    const idx = M[i].statKeys.indexOf('counters');
    const want = lastAct && idx >= 0 ? [String(lastAct.st[0][idx] ?? 0), String(lastAct.st[1][idx] ?? 0)] : null;
    out.push({ seed: i, n: lis.length, label, values, want, idx });
  }
  return out;
}`

interface StatRec { seed: number; n: number; label: string | null; values: string[]; want: string[] | null; idx: number }

test('UI-984: the statistics panel lists Counter-attacks last with each side\'s count, over seeded matches', async () => {
  const recs = await page.evaluate(`(${STATS})()`) as StatRec[]
  expect(recs.length).toBeGreaterThan(0)
  const bad = recs.flatMap((r) => {
    const e: string[] = []
    if (r.label !== 'Counter-attacks') e.push(`label ${JSON.stringify(r.label)}`)
    if (r.idx < 0) e.push('statKeys has no counters')
    if (!r.want) e.push('no counters value in the record')
    else if (r.values[0] !== r.want[0] || r.values[1] !== r.want[1]) e.push(`values ${JSON.stringify(r.values)} want ${JSON.stringify(r.want)}`)
    return e.length ? [`${keys[r.seed]}: ${e.join('; ')}`] : []
  })
  expect(bad).toEqual([])
})
