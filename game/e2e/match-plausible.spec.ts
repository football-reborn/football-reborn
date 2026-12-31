// seeded followed matches, played through game/pages/match/page.html at the phone frame by frame by the match scan's probe
// (scripts/match-scan-page.ts): UI-448 every ball on the ground leaves with a clone within reach; UI-451 no kept pass is drawn back
// from the FW line into the own half or across the own box to the far flank unless the engine played the move as a mistake
// (WM-247); UI-456 no chest control on a ball below the clone's waist; UI-476 the rules for a forward's pass back, a full-back's
// ball to the far full-back and a switch of play; UI-561 after a won dribble the carrier is drawn beyond the clone he beat and does
// not go back behind him in the same move; UI-1245 no forward's take-on ending in the box is followed by his side's pass back out
// of the box, and a forward laying the ball off backwards holds it with his marker goal-side. The matches are made by `node
// scripts/match-scan.ts pages` with the engine.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

import { LOSS_PROBE, PROBE, RULES, TAKEON_PROBE, ballJumps, dribblesBack, fastDeflected, fastPlaces, fwdBacks, implausiblePasses, layShieldsWrong, longFwdBacks, looseOuts, lostOuts, lostPasses, lowChests, nearLine, outOfReach, passOuts, pressedFbAcross, pressedFwdBacks, switchCounts, takeOnsBack, touchOuts, type ProbeLayShield, type ProbeLoss, type ProbeResult, type ProbeTakeOn, type ProbeTakeOns, type ProbeWoodworkEnd, unplayedBalls, woodworkEnds } from '../../scripts/match-scan-page.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { newChosenContext } from './context.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
/** The careers (seed:club index) whose first matchday the rows play, chosen by a rule fixed before any row ran on them: the first
 *  four in a row of the match scan's order (scan-1 with club index 0, scan-2 with 1, …, scan-60) whose matches together hold a ball off the
 *  woodwork and a blocked shot, which UI-900 needs. Whether the rows pass on them plays no part in the choice: a row that fails on
 *  them is a defect to fix. The careers before these, scan-1 to scan-13, hold no four in a row with
 *  both. The page draws each match from its place in this list too (hash(mi * 1000 + ri, …) in page3.html), so the order is
 *  the scan's. */
const SEEDS = 'scan-14:13,scan-15:14,scan-16:15,scan-17:16'
/** UI-476: the other careers of the scan's first twenty. A match holds about four switches of play, so the first four hold too few to tell their share:
 *  three in four go forward over 80 matches, and four matches in a row can still hold as many of the others. Twenty hold about 85. */
const SWITCH_SEEDS = Array.from({ length: 20 }, (_, k) => `scan-${k + 1}:${k}`).filter((x) => !SEEDS.split(',').includes(x)).join(',')

test.describe.configure({ mode: 'serial' })
const results: ProbeResult[] = []
/** The matches of SWITCH_SEEDS, read by UI-476's two shares alone: the switches and the passes back under pressure. */
const more: ProbeResult[] = []
let dir = ''
let moreDir = ''
/** in match i, the first moment of `what` — a goal kick lost with no winner named, struck on from where it stops by the clone of the
 *  other side sent there (its via), or a taker who picks the ball up beyond the line, as he lifts it — with the ball and that clone
 *  inside the canvas and clear of the page's overlays; false when the match has none. */
const SHOW = String.raw`(i, what) => {
  selectMatch(i); setPlaying(false);
  const ms = [];
  for (const sg of T.segs) {
    if (what === 'via' && sg.type === 'travel' && sg.via && sg.D && sg.act && sg.act.k === 'lost' && !sg.act.b) ms.push({ t: sg.t0 + (sg.vt || .3), ref: sg.D });
    if (what === 'lift' && sg.type === 'restart' && sg.pk) ms.push({ t: sg.t0 + sg.pk.t, ref: sg.by });
  }
  for (const { t, ref } of ms) {
    selectMatch(i); setPlaying(false);
    jump(Math.max(0, t - 4)); camSnap = true; updateCamera(1 / 60, 1);
    while (tau < t) { tau += 1 / 60; update(1 / 60); updateCamera(1 / 60, 1) }
    const f = fig(ref);
    if (!f) continue;
    const r = cv.getBoundingClientRect();
    let ok = true;
    for (const p of [proj(B.x, B.y, B.h), proj(f.x, f.y), proj(f.x, f.y, 0.9), proj(f.x, f.y, 1.8)]) {
      if (p.x < 12 || p.x > cssW - 12 || p.y < 12 || p.y > cssH - 12) { ok = false; break }
      if (document.elementFromPoint(r.left + p.x, r.top + p.y) !== cv) { ok = false; break }
    }
    if (ok) { dirty = 3; return true }
  }
  return false;
}`

test.beforeAll(async ({ browser }) => {
  test.setTimeout(30 * 60_000)
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'match-plausible-'))
  moreDir = fs.mkdtempSync(path.join(os.tmpdir(), 'match-switches-'))
  execFileSync('node', [path.join(ROOT, 'scripts/match-scan.ts'), 'pages', '--seeds', SEEDS, '--matchdays', '1', '--out', dir], { stdio: 'inherit' })
  const keys = JSON.parse(fs.readFileSync(path.join(dir, 'matches.json'), 'utf8')) as string[]
  const ctx = await newChosenContext(browser, { ...PHONE })
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`file://${path.join(dir, 'matches.html')}`)
  for (let i = 0; i < keys.length; i++) {
    const probe = await page.evaluate(`(${PROBE})(${i})`) as ProbeResult
    const losses = await page.evaluate(`(${LOSS_PROBE})(${i})`) as ProbeLoss[]
    const takeOns = await page.evaluate(`(${TAKEON_PROBE})(${i})`) as ProbeTakeOns
    results.push({ ...probe, key: keys[i], losses, takeOns })
  }
  execFileSync('node', [path.join(ROOT, 'scripts/match-scan.ts'), 'pages', '--seeds', SWITCH_SEEDS, '--matchdays', '1', '--out', moreDir], { stdio: 'inherit' })
  const moreKeys = JSON.parse(fs.readFileSync(path.join(moreDir, 'matches.json'), 'utf8')) as string[]
  await page.goto(`file://${path.join(moreDir, 'matches.html')}`)
  for (let i = 0; i < moreKeys.length; i++) more.push({ ...await page.evaluate(`(${PROBE})(${i})`) as ProbeResult, key: moreKeys[i] })
  await ctx.close()
  expect(errors).toEqual([])
})
test.afterAll(() => { for (const d of [dir, moreDir]) if (d) fs.rmSync(d, { recursive: true, force: true }) })

test('UI-448: every ball leaves with a clone of the side that plays it within reach of it, over seeded matches at the phone', async ({ browser }, info) => {
  expect(results.length).toBeGreaterThan(0)
  const bad = results.flatMap((r) => unplayedBalls(r).map((k) => `${r.key} ${k.t}' ${k.ev} ${k.seg} (from ${k.atSeg}), nearest of the side that plays it ${k.own ?? k.d} m`))
  expect(bad).toEqual([])
  // the moments fixed, at the phone and the MatePad in landscape: the first goal kick struck on from its via and the first taker
  // lifting the ball
  for (const [tag, dev] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE]] as const) {
    const ctx = await newChosenContext(browser, { ...dev })
    const page = await ctx.newPage()
    await page.goto(`file://${path.join(dir, 'matches.html')}`)
    for (const what of ['via', 'lift'] as const) {
      let seen = false
      for (let i = 0; i < results.length && !seen; i++) {
        seen = await page.evaluate(`(${SHOW})(${i}, '${what}')`) as boolean
        if (!seen) continue
        await page.evaluate('() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))')
        await page.screenshot({ path: info.outputPath(`g137-${what}-${tag}.png`) })
      }
      expect(seen, `${tag}: a ${what} moment with the ball and the clone who plays it in view`).toBe(true)
    }
    await ctx.close()
  }
})

test('UI-451: no kept pass goes back from the FW line, nor across the own box with an opponent near, unless the engine played it as a mistake, over seeded matches', () => {
  expect(results.length).toBeGreaterThan(0)
  const bad = results.flatMap((r) => implausiblePasses(r).map((p) => `${r.key} ${p.t}' ${p.type} depth ${p.fromDepth}→${p.toDepth} x ${p.from.x}→${p.to.x}`))
  expect(bad).toEqual([])
})

test('UI-456: no chest control starts, is full or is held while the ball is below the clone\'s waist, over seeded matches', () => {
  expect(results.length).toBeGreaterThan(0)
  const bad = results.flatMap((r) => lowChests(r).map((c) => `${r.key} ${c.t}' start ${c.start}, full ${c.full}, lowest held ${c.minHeld} against a waist of ${r.WAIST}`))
  expect(bad).toEqual([])
})

test('UI-476: a forward\'s pass back goes short to a free team-mate outside the last line, a full-back\'s ball to the far one goes only when free, most switches go forward on a diagonal', () => {
  expect(results.length).toBeGreaterThan(0)
  const line = (r: ProbeResult) => (p: ProbeResult['passes'][number]) => `${r.key} ${p.t}' ${p.type} ${p.bySlot}→${p.recvSlot} ${p.len} m, opponent ${p.oppOnEnd0} m from its end`
  expect(results.flatMap((r) => longFwdBacks(r).map(line(r)))).toEqual([])
  // over the twenty matches: four hold about 25 of these passes, where one more or less crosses the one in ten (17 of 382 over 60 matches)
  expect(more).toHaveLength(16)
  const twenty = [...results, ...more]
  const all = twenty.flatMap((r) => fwdBacks(r)).length, pressed = twenty.flatMap((r) => pressedFwdBacks(r).map(line(r)))
  console.log(`UI-476: ${pressed.length} of ${all} passes back pressed over ${twenty.length} matches`)
  expect(all).toBeGreaterThan(0)
  expect(pressed.length, `pressed of ${all}: ${pressed.join('; ')}`).toBeLessThanOrEqual(Math.floor(all * RULES.PRESSED_SHARE))
  const fb = results.flatMap((r) => pressedFbAcross(r).map((p) => `${r.key} ${p.t}' ${p.type} ${p.bySlot}→${p.recvSlot}, opponent ${p.oppOnBy} m from him, ${p.oppOnPath} m from the path`))
  expect(fb).toEqual([])
  const sw = switchCounts(twenty)
  console.log(`UI-476: switches over ${twenty.length} matches ${JSON.stringify(sw)}`)
  expect(sw.forward, `switches over ${RULES.SW_DEG}° forward, square, backward: ${JSON.stringify(sw)}`).toBeGreaterThan(sw.square + sw.backward)
})

test('UI-561: after a won dribble the carrier is drawn beyond the clone he beat and does not go back behind him in the same move, over seeded matches', () => {
  expect(results.length).toBeGreaterThan(0)
  expect(results.flatMap((r) => r.dribs).length).toBeGreaterThan(0)
  const bad = results.flatMap((r) => dribblesBack(r).map((d) => `${r.key} ${d.t}' ${d.act ? `${d.act.k} ${d.act.z}→${d.act.tz}` : ''}: ${d.gap0} m beyond him at the end` +
    (d.retreat ? `, behind him ${d.retreat.after} s later in ${d.retreat.seg} after going ${d.retreat.back} m back` : '')))
  expect(bad).toEqual([])
})

const WOOD_BACK = new Set(['rebound', 'attack', 'defend', 'gather', 'throw-in', 'offside', 'foul', 'whistle'])
const WOOD_RE = [...WOOD_BACK, 'goal-kick', 'corner'], WALL_RE = ['attack', 'corner', 'throw-in', 'defend']
const face = (z: number) => (z === 15 ? 15 : (5 - (Math.floor(z / 3) + 1)) * 3 + 2 - (z % 3))
/** What the record says must follow a shot off the woodwork or the wall, and where the page drew the ball. */
function badWoodworkEnd(e: ProbeWoodworkEnd): string | null {
  const tag = `${e.ww ? 'woodwork' : 'wall'} ${e.t}' ${e.k} re=${e.re ?? 'none'}`
  if (e.re === null) return `${tag}: no re`
  if (!(e.ww ? WOOD_RE : WALL_RE).includes(e.re)) return `${tag}: unknown re`
  // after a wall block the page (page3.html) draws the ball beyond the line for a corner or a throw-in, and back in play only for
  // attack or defend
  const back = e.ww ? WOOD_BACK.has(e.re) : e.re === 'attack' || e.re === 'defend'
  if (e.drawnBack !== back || e.drawnOut !== !back) return `${tag}: drawn back=${e.drawnBack} out=${e.drawnOut}`
  if (e.inside !== back) return `${tag}: landing ${JSON.stringify(e.landing)} inside=${e.inside}`
  if (e.halfOver) return null // what the record sends it to is never played
  if (!e.next) return `${tag}: no next act`
  const n = e.next
  if (n.s !== e.ts || n.z !== e.tz) return `${tag}: next ${n.k} side ${n.s} zone ${n.z}, record ${e.ts}/${e.tz}`
  if (e.re === 'rebound' && !n.rb) return `${tag}: next act is not a rebound part`
  if (['attack', 'defend', 'gather', 'whistle'].includes(e.re) && (n.rs || n.rb)) return `${tag}: next act is a part`
  if ((e.re === 'gather' || e.re === 'whistle') && (n.z !== 15 || n.sp !== null)) return `${tag}: next is not the keeper state`
  if ((e.re === 'goal-kick' || e.re === 'corner') && (n.sp !== e.re || n.rs)) return `${tag}: next is not the ${e.re}`
  if (e.re === 'throw-in' && e.ww && (!n.rs || n.k !== 'throw-in' || !n.a || !n.b || n.a[0] === n.b[0])) return `${tag}: next is not the throw-in's further action`
  if (e.re === 'throw-in' && !e.ww && (n.rs || n.sp !== 'throw-in')) return `${tag}: next is not the wall throw-in`
  if ((e.re === 'offside' || e.re === 'foul') && (!n.rs || n.k !== e.re || !n.a || !n.b || n.a[0] === n.b[0])) return `${tag}: next is not the ${e.re}'s further action`
  if (!e.ww && e.re === 'attack' && e.tz !== e.z) return `${tag}: wall attack moved from zone ${e.z}`
  if (!e.ww && e.re === 'defend' && e.tz !== face(e.z)) return `${tag}: wall defend zone ${e.tz}, facing ${face(e.z)}`
  return null
}

test('UI-900: the ball never jumps after the woodwork or the wall and lands where the record sends it, over seeded matches', () => {
  expect(results.length).toBeGreaterThan(0)
  const jumps = results.flatMap((r) => ballJumps(r).map((j) => `${r.key} ${j.t}' ${j.seg} after ${j.prevSeg}: ${j.d} m in ${j.gap} s, ${JSON.stringify(j.from)} → ${JSON.stringify(j.to)}`))
  expect(jumps).toEqual([])
  const ends = results.flatMap((r) => woodworkEnds(r).flatMap((e) => { const bad = badWoodworkEnd(e); return bad ? [`${r.key} ${bad}`] : [] }))
  expect(ends).toEqual([])
  const all = results.flatMap((r) => woodworkEnds(r))
  expect(all.some((e) => e.ww)).toBe(true)
  expect(all.some((e) => !e.ww && e.k === 'blocked')).toBe(true)
})

test('UI-902: a ball lost out of play leaves with an opponent on the clone who loses it and, when it is a heavy touch, a lost duel or a clearance behind, from near the line, with no run faster than the page allows, over seeded matches', () => {
  expect(results.length).toBeGreaterThan(0)
  const all = results.flatMap((r) => lostOuts(r).map((o) => ({ r, o })))
  const open = all.filter(({ o }) => !o.restart)
  const near = results.flatMap((r) => nearLine(r))
  const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null }
  const oppBad = open.filter(({ o }) => o.opp > 2.5 && !outOfReach(o, 'out')).length
  const heldBad = open.filter(({ o }) => o.held < 0.6 && !outOfReach(o, 'held')).length
  const lenBad = near.filter((o) => o.len > 16 && (o.mate === null || o.mate > 4)).length
  const mateBad = all.filter(({ o }) => o.restart && o.line > 9.15 && (o.mate === null || o.mate > 4 || o.mateOpp === null || o.mateOpp > 2.5)).length
  const outOfReachN = open.filter(({ o }) => (o.opp > 2.5 || o.held < 0.6) && outOfReach(o, 'held')).length
  console.log(`UI-902: ${all.length} balls out; break: opp ${oppBad}, held ${heldBad}, len ${lenBad}, restart ${mateBad}; open-play median opp ${med(open.map(({ o }) => o.opp))}, held ${med(open.map(({ o }) => o.held))}, len ${med(open.map(({ o }) => o.len))}; fastest run ${Math.max(...all.map(({ o }) => o.fast))} m/s; after a restart ${all.length - open.length}; out of reach after the side's own restart ${outOfReachN}; per match ${results.map((r) => `${r.key} ${lostOuts(r).length} balls, ${r.total} s`).join('; ')}`)
  const loose = results.flatMap((r) => looseOuts(r).map((o) => `${r.key} ${o.t}' ${o.kind} ${o.cause ?? 'none'} restart=${o.restart} opp ${o.opp} held ${o.held} len ${o.len} line ${o.line} front ${o.front} fast ${o.fast} sameSide ${o.sameSide} mate ${o.mate} mateOpp ${o.mateOpp}`))
  expect(loose).toEqual([])
  expect(results.flatMap((r) => fastDeflected(r).map((q) => `${r.key} ${q.t}' ${q.v} units/s`))).toEqual([])
  expect(results.flatMap((r) => r.deflected ?? []).length).toBeGreaterThan(0)
  expect(near.length).toBeGreaterThan(0)
  expect(near.filter((o) => o.len <= 8).length).toBeGreaterThanOrEqual(near.length / 2)
})

test('UI-960: no clone on his way to a place, as out of the circle of a free kick, into its wall or to a duel about to start, runs faster than the page allows, over seeded matches', () => {
  expect(results.length).toBeGreaterThan(0)
  const runs = results.reduce((s, r) => s + (r.places?.n ?? 0), 0)
  expect(runs).toBeGreaterThan(0)
  console.log(`UI-960: ${runs} runs; per match ${results.map((r) => `${r.key} ${r.places?.n ?? 0} runs, fastest ${r.places?.fast ?? 0} m/s`).join('; ')}`)
  const fast = results.flatMap((r) => fastPlaces(r).map((o) => `${r.key} ${o.t}' ${o.seg} at ${o.tau} s: ${o.v} m/s`))
  expect(fast).toEqual([])
})

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null }

test('UI-1160: a ball lost into touch in open play crosses the near touchline, and a pass or a clearance goes out upfield of where it leaves the clone, over seeded matches', () => {
  expect(results.length).toBeGreaterThan(0)
  const touch = results.flatMap((r) => touchOuts(r).map((o) => ({ r, o })))
  const pass = results.flatMap((r) => passOuts(r).map((o) => ({ r, o })))
  const wide = results.reduce((n, r) => n + touchOuts(r).filter((o) => o.across > 15 && Math.abs(o.fwd) < 10).length, 0)
  const medFwd = median(pass.map(({ o }) => o.fwd))
  console.log(`UI-1160: ${touch.length} touch outs, ${pass.length} pass outs, median fwd ${medFwd} m; wide-short ${(wide / results.length).toFixed(2)} a match (across > 15 m, |fwd| < 10 m); per match ${results.map((r) => `${r.key} ${touchOuts(r).length} touch, ${passOuts(r).length} pass`).join('; ')}`)
  const far = touch.filter(({ o }) => o.far).map(({ r, o }) => `${r.key} ${o.t}' ${o.kind} ${o.cause ?? 'none'} across ${o.across} fwd ${o.fwd}`)
  expect(far).toEqual([])
  const back = pass.filter(({ o }) => o.fwd < -2.5).map(({ r, o }) => `${r.key} ${o.t}' ${o.kind} ${o.cause ?? 'none'} across ${o.across} fwd ${o.fwd}`)
  expect(back).toEqual([])
  expect(pass.length).toBeGreaterThan(0)
  expect(medFwd ?? -Infinity, `median fwd of ${pass.length} pass outs`).toBeGreaterThanOrEqual(4)
  expect(wide / results.length, `wide-short ${(wide / results.length).toFixed(2)} a match, Wyscout's 3.65`).toBeLessThanOrEqual(5)
})

test('UI-1161: a pass lost in open play is played towards a team-mate and cut out at a pass\'s length by an opponent who steps into its way, over seeded matches', () => {
  expect(results.length).toBeGreaterThan(0)
  const all = results.flatMap((r) => lostPasses(r).filter((l) => l.kick).map((l) => ({ r, l })))
  const taken = all.filter(({ l }) => l.len !== null)
  const byAnim: Record<string, number> = {}
  for (const { l } of all) byAnim[l.anim] = (byAnim[l.anim] ?? 0) + 1
  const medLen = median(taken.map(({ l }) => l.len!))
  const short = taken.filter(({ l }) => l.len! < 6).length
  const noMate = all.filter(({ l }) => l.mateAhead === null).length
  console.log(`UI-1161: ${all.length} lost passes with a kick (${JSON.stringify(byAnim)}), ${taken.length} with a take, median len ${medLen} m, ${short} under 6 m (${taken.length ? (100 * short / taken.length).toFixed(1) : 0}%), ${noMate} with no mate ahead`)
  const fmt = (r: ProbeResult, l: ProbeLoss) => `${r.key} ${l.t}' ${l.anim} len ${l.len ?? 'none'} move ${l.takerMove ?? 'none'} mate ${l.mateAhead ?? 'none'}`
  expect(all.length).toBeGreaterThan(0)
  expect(all.filter(({ l }) => l.mateAhead === null).map(({ r, l }) => fmt(r, l))).toEqual([])
  const cut = taken.filter(({ l }) => (l.anim === 'interception' || l.anim === 'anticipate') && (l.len! < 8 || (l.takerMove ?? Infinity) < 2))
  expect(cut.map(({ r, l }) => fmt(r, l))).toEqual([])
  expect(short, `${short} of ${taken.length} taken passes under 6 m`).toBeLessThanOrEqual(taken.length * 0.1)
})

test('UI-1245: no take-on drawn by a forward and ending in the box is followed by his side\'s pass back out of the box before a shot, a loss or a stop, and a forward laying the ball off backwards holds it with his marker goal-side, over seeded matches', () => {
  expect(results.length).toBeGreaterThan(0)
  const takeOns = results.flatMap((r) => r.takeOns?.takeOns ?? [])
  const shields = results.flatMap((r) => r.takeOns?.shields ?? [])
  const byWhat: Record<string, number> = {}
  for (const x of takeOns) byWhat[x.what] = (byWhat[x.what] ?? 0) + 1
  console.log(`UI-1245: ${takeOns.length} take-ons by forwards ending in the box (${JSON.stringify(byWhat)}), ${shields.length} shields before laying the ball off backwards`)
  expect(takeOns.length).toBeGreaterThan(0)
  const back = results.flatMap((r) => takeOnsBack(r).map((x: ProbeTakeOn) => `${r.key} ${x.t}'${x.p ? '+' + x.p : ''} ${x.slot}: take-on ends ${x.endU} m out, pass back ${x.from}→${x.to} m`))
  expect(back).toEqual([])
  expect(shields.length).toBeGreaterThan(0)
  const wrong = results.flatMap((r) => layShieldsWrong(r).map((x: ProbeLayShield) => `${r.key} ${x.t}'${x.p ? '+' + x.p : ''} ${x.slot}: marker goal-side ${x.goalSide} m, gap ${x.gap} m`))
  expect(wrong).toEqual([])
})
