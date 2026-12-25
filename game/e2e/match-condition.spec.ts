// the match page's line-ups give each clone's condition of the minute out of 100 beside his rating, under a header row naming the
// two columns; below 75 in the warning colour. The match is e2e-1's followed match of matchday 7 (marks-ref.ts), played to its end
// in Node as the game plays it and sent to the page whole, as match-marks.spec.ts sends it; the page is moved to 1', 51' and 90'
// and read at the phone and the MatePad's two sizes. UI-724, UI-725, UI-726 and UI-727 (specs/game-ui-matchpage.tsv); the record's
// numbers are WM-159's by VIS-041 (specs/match-view.tsv).
import { expect, test, type Frame, type Page } from '@playwright/test'

import type { PageMatch } from '../src/components/match/record.ts'
import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { pageMatch } from './marks-ref.ts'
import { newChosenContext } from './context.ts'

const HOST_PATH = '/g138-host.html'
const HOST_HTML = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%;display:block}</style>
<script>addEventListener('message', (e) => { if (e.data && e.data.fr === 'ready') window.__ready = true })</script>
<iframe id="f" src="/match-page.html"></iframe>`
const MINUTES = [1, 51, 90] as const
/** The warning colour of docs/style-guide.md (--warning on the page). */
const WARNING = 'rgb(255, 138, 61)'

let match: PageMatch | null = null
const theMatch = (): PageMatch => (match ??= pageMatch('e2e-1', 7))

async function sendMatch(page: Page, m: PageMatch): Promise<Frame> {
  await page.route(`**${HOST_PATH}`, (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: HOST_HTML }))
  await page.goto(HOST_PATH)
  await expect.poll(() => page.evaluate('window.__ready === true'), { timeout: 60_000 }).toBe(true)
  await page.evaluate((msg) => (document.getElementById('f') as HTMLIFrameElement).contentWindow!.postMessage(msg, location.origin),
    { fr: 'match', match: m, end: true, hold: false, legends: false, pace: 2000, at: 0, again: false, watch: false })
  const frame = page.frames().find((f) => f.url().includes('/match-page.html'))!
  await expect.poll(() => frame.evaluate('!!T && T.built === m.rows.length'), { timeout: 60_000 }).toBe(true)
  await frame.evaluate('setPlaying(false)')
  return frame
}

/** Moves the page to the middle of the first row of minute `t` and waits until its line-ups show that minute. */
async function atMinute(frame: Frame, m: PageMatch, t: number): Promise<void> {
  const ri = m.rows.findIndex((r) => r.t === t)
  expect(ri, `the match has a row of ${t}'`).toBeGreaterThanOrEqual(0)
  // T is a binding of the page's script, not of its window: read by name, as match-marks.spec.ts reads it
  await frame.evaluate(`window.__seek((T.mstart[${ri}] + (T.mstart[${ri + 1}] ?? T.total)) / 2)`)
  await expect.poll(() => frame.evaluate('minuteNow()')).toBe(t)
  await expect.poll(() => frame.evaluate('XI.min')).toBe(t)
}

interface Box { left: number; right: number; top: number; bottom: number; width: number; height: number }
interface Line { key: number; cd: string; colour: string; lo: boolean; cdBox: Box; rtBox: Box; cdOver: boolean; rtOver: boolean; nmOver: boolean; whoOver: boolean; lineH: number }
interface Side { cdh: string; rth: string; cdhBox: Box; rthBox: Box; cdhOver: boolean; rthOver: boolean; lines: Line[] }

const READ = `(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } };
  const over = (e) => e.scrollWidth > e.clientWidth + 1;
  return [0, 1].map((s) => {
    const xi = document.getElementById('xi' + s), cdh = xi.querySelector('.xc .cdh'), rth = xi.querySelector('.xc .rth');
    return { cdh: cdh ? cdh.textContent : null, rth: rth ? rth.textContent : null, cdhBox: cdh && box(cdh), rthBox: rth && box(rth),
      cdhOver: !!cdh && over(cdh), rthOver: !!rth && over(rth),
      lines: [...xi.querySelectorAll('li[data-k]')].map((li) => { const cd = li.querySelector('.cd'), rt = li.querySelector('.rt'), nm = li.querySelector('.nm'), who = li.querySelector('.who');
        return { key: +li.dataset.k, cd: cd ? cd.textContent : null, colour: cd ? getComputedStyle(cd).color : '', lo: !!cd && cd.classList.contains('lo'),
          cdBox: cd && box(cd), rtBox: box(rt), cdOver: !!cd && over(cd), rtOver: over(rt), nmOver: over(nm), whoOver: over(who),
          lineH: parseFloat(getComputedStyle(rt).lineHeight) || parseFloat(getComputedStyle(rt).fontSize) * 1.5 } }) };
  });
})()`

/** What differs from the rule at minute `t`: the header row, each line's condition against the record's, its colour, its columns. */
function offRule(m: PageMatch, sides: Side[], t: number, at: string, phone: boolean): string[] {
  const bad: string[] = []
  const inside = (a: Box, b: Box) => a.left >= b.left - 1 && a.right <= b.right + 1
  sides.forEach((x, s) => {
    if (x.cdh !== en['match.col.condition'] || x.rth !== en['match.col.rating']) bad.push(`${at}, side ${s}: the header row reads ${x.cdh} / ${x.rth}`)
    if (x.cdhOver || x.rthOver) bad.push(`${at}, side ${s}: a head of the header row is cut`)
    if (!x.lines.length) bad.push(`${at}, side ${s}: no line`)
    for (const l of x.lines) {
      const ap = m.apps[Math.floor(l.key / 100)][l.key % 100], who = `${at}: ${ap.c}`
      const want = ap.cd[Math.max(0, Math.min(ap.cd.length - 1, t - ap.from))]
      if (l.cd !== String(want)) bad.push(`${who} (${ap.st ? 'starter' : `on at ${ap.from}'`}${ap.to >= 0 && ap.to < t ? `, off at ${ap.to}'` : ''}): condition ${l.cd}, the record's ${want}`)
      if ((want < 75) !== (l.colour === WARNING) || (want < 75) !== l.lo) bad.push(`${who}: condition ${want} in ${l.colour}`)
      if (!x.cdhBox || !inside(l.cdBox, x.cdhBox)) bad.push(`${who}: the condition outside its column`)
      if (!x.rthBox || !inside(l.rtBox, x.rthBox)) bad.push(`${who}: the rating outside its column`)
      if (phone) {
        if (l.cdOver || l.rtOver || l.nmOver || l.whoOver) bad.push(`${who}: a cell of the line is cut`)
        if (l.cdBox.height > l.lineH * 1.5 || l.rtBox.height > l.lineH * 1.5) bad.push(`${who}: the condition or the rating wraps`)
        if (l.cdBox.right > l.rtBox.left + .5) bad.push(`${who}: the condition runs into the rating`)
      }
    }
  })
  return bad
}

for (const [tag, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
  const phone = tag === 'phone'
  test(`${phone ? 'UI-724, UI-725, UI-726, UI-727' : 'UI-724, UI-725, UI-726'}: at the ${tag} (${device.viewport.width}×${device.viewport.height}), at 1', 51' and 90' each line-up's header row names the condition and the rating, each line shows the clone's condition of the minute as the record gives it, a substitute's from the minute he came on, below 75 in the warning colour${phone ? ', on one line' : ''}`, async ({ browser, baseURL }, info) => {
    test.setTimeout(300_000)
    const m = theMatch()
    expect(m.apps.flat().some((a) => !a.st), 'the match has a substitute').toBe(true)
    const ctx = await newChosenContext(browser, { ...device, baseURL })
    const page = await ctx.newPage(), frame = await sendMatch(page, m)
    const bad: string[] = []
    let low = 0, sub = 0
    for (const t of MINUTES) {
      await atMinute(frame, m, t)
      await page.waitForTimeout(200)
      const sides = await frame.evaluate(READ) as Side[]
      bad.push(...offRule(m, sides, t, `${t}'`, phone))
      for (const l of sides.flatMap((x) => x.lines)) { if (l.lo) low++; if (!m.apps[Math.floor(l.key / 100)][l.key % 100].st) sub++ }
      await frame.locator('#xi').screenshot({ path: info.outputPath(`g138-${tag}-${t}.png`), timeout: 30_000 })
    }
    await ctx.close()
    expect(low, 'a line below 75 was read').toBeGreaterThan(0)
    expect(sub, 'a substitute\'s line was read').toBeGreaterThan(0)
    expect(bad, 'the header row, each line\'s condition, its colour and its columns').toEqual([])
  })
}
