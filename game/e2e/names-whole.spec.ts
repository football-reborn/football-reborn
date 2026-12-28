// A name breaks only between its words (specs/game-ui-friendlies.tsv UI-462). The runtime pack is served with every fictional
// club's first word and every person's first and known name taken from the real pack's five longest single words (the clubs' names
// and the players' known names, longest first, then in alphabetical order), so each screen draws its longest names. At each of the
// three screens of devices.ts, a career on seed e2e-1 runs from the club choice through the draft to Home, Transfers, the friendly
// of window day 5's pre-match, the match page with its line-ups, its full screen and its Changes sheet at a stoppage, the
// friendly's report in its four tabs, the day's friendlies and the newspaper after them; on each, no long word stands on two lines,
// runs out of its box, is cut by the box or ends in an ellipsis. The labels drawn on a pitch (the Changes sheet's places) keep
// their own cut: the list beside them names each clone whole. The screenshots are kept with the test's output and copied to
// FR_SHOTS when it is set.
import fs from 'node:fs'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, bootReady, goKey, homeAfter, homeSettled, newCareer, nextWindowDay, openTransfers, resumeStop, showSummary, transfersToHome } from './flow.ts'

const SEED = 'e2e-1'
const PACK = new URL('../../build/runtime-pack.json.gz', import.meta.url)
const FRAME = '[data-testid="match-frame"]'
const SOFT = process.env.NAMES_SOFT === '1'

interface Pack { fictionalClubs: { name: string }[]; people: { id: number; knownAs: string; firstName: string }[]; players: { person: number }[] }
const pack = JSON.parse(gunzipSync(fs.readFileSync(PACK)).toString('utf8')) as Pack

/** The five longest single words of `names`, longest first, then in alphabetical order. */
const longest = (names: readonly string[]): string[] =>
  [...new Set(names.flatMap((n) => n.split(/[\s-]+/)))].sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).slice(0, 5)
const playing = new Set(pack.players.map((p) => p.person))
/** The real pack's five longest words of the clubs' names, and of the players' known names. */
const CLUB_WORDS = longest(pack.fictionalClubs.map((c) => c.name))
const PLAYER_WORDS = longest(pack.people.filter((p) => playing.has(p.id)).map((p) => p.knownAs))
const LONG: readonly string[] = [...CLUB_WORDS, ...PLAYER_WORDS]

/**
 * The pack the game is served: each club's first word one of the clubs' five, in turn, and each person's first and known name one of
 * the players' five, so a clone's name holds it under Clones and a legend's under Legends.
 */
const LONG_PACK = (() => {
  const p = structuredClone(pack)
  p.fictionalClubs.forEach((c, i) => { c.name = [CLUB_WORDS[i % 5], ...c.name.split(' ').slice(1)].join(' ') })
  p.people.forEach((x, i) => { x.firstName = PLAYER_WORDS[i % 5]; x.knownAs = PLAYER_WORDS[(i + 2) % 5] })
  return JSON.stringify(p)
})()

/**
 * Where a long word is broken or cut under `root`: its letters on two lines; past the edge of the box it is laid out in; past the edge
 * of a box that clips it; past the viewport's edge; or shortened before an ellipsis.
 */
function broken(root: Element, words: readonly string[]): string[] {
  const out: string[] = []
  const doc = root.ownerDocument, win = doc.defaultView!
  const at = (el: Element) => `${el.closest('[data-testid]')?.getAttribute('data-testid') || el.id || el.className || el.tagName} ("${(el.textContent ?? '').trim().slice(0, 48)}")`
  const walk = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent ?? '', el = n.parentElement
    if (!el || !el.getClientRects().length) continue
    if (getComputedStyle(el).visibility === 'hidden' || el.closest('.sr-only, .sr, [data-testid="slot-name"]')) continue
    for (const w of words) {
      for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1)) {
        const r = doc.createRange()
        r.setStart(n, i); r.setEnd(n, i + w.length)
        const rects = [...r.getClientRects()].filter((x) => x.width > 0)
        if (!rects.length) continue
        if (new Set(rects.map((x) => Math.round(x.top))).size > 1) { out.push(`${w} on two lines in ${at(el)}`); continue }
        const q = rects[0]
        let box: Element | null = el
        while (box && getComputedStyle(box).display.startsWith('inline') && getComputedStyle(box).display !== 'inline-block') box = box.parentElement
        if (box) {
          const b = box.getBoundingClientRect()
          if (q.right > b.right + 1 || q.left < b.left - 1) { out.push(`${w} out of its box in ${at(el)}`); continue }
        }
        // a box that scrolls lets its words be reached, so neither it nor a box around it cuts them in that direction; a line cut
        // below is one whose middle the box hides (the glyphs' box reaches past a tight line's own height)
        let sx = false, sy = false
        for (let a: Element | null = el; a && a !== doc.body; a = a.parentElement) {
          const s = getComputedStyle(a), b = a.getBoundingClientRect()
          const x = !sx && (s.overflowX === 'hidden' || s.overflowX === 'clip'), y = !sy && (s.overflowY === 'hidden' || s.overflowY === 'clip')
          if ((x && (q.right > b.right + 1 || q.left < b.left - 1)) || (y && (q.top + q.bottom) / 2 > b.bottom + 1)) {
            out.push(`${w} cut in ${at(el)}`)
            break
          }
          sx ||= s.overflowX === 'auto' || s.overflowX === 'scroll'
          sy ||= s.overflowY === 'auto' || s.overflowY === 'scroll'
        }
        // the screen's own width: a page wider than the screen widens a phone's layout viewport with it
        if (q.right > Math.min(win.innerWidth, win.screen.width) + 1 || q.left < -1) out.push(`${w} past the screen in ${at(el)}`)
      }
    }
    for (const m of text.matchAll(/(\p{L}{2,})…/gu)) if (words.some((w) => w !== m[1] && w.startsWith(m[1]))) out.push(`${m[1]}… in ${at(el)}`)
  }
  return out
}

/** No long word broken or cut on the screen. */
async function expectWhole(scope: Locator, what: string): Promise<void> {
  const found = await scope.evaluate(broken, LONG)
  if (found.length) console.log(`NAMES ${what}: ${JSON.stringify([...new Set(found)])}`)
  if (SOFT) expect.soft(found, what).toEqual([])
  else expect(found, what).toEqual([])
}

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

/** The summer window's day on Home. */
const windowDay = async (page: Page): Promise<number> => Number((await page.getByTestId('home-phase').innerText()).match(/day (\d+) of 21/)![1])

for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
  const at = `${name}-${device.viewport.width}x${device.viewport.height}`
  test(`UI-462: the pack's five longest words stand whole on the club choice, the draft, Home, Transfers, the friendly's pre-match, the match page and its full screen, Changes, the report's four tabs, the day's friendlies and the newspaper, at the ${name}`, async ({ browser }, info) => {
    test.setTimeout(900_000)
    const page = await browser.newPage(device)
    await page.route('**/data/runtime-pack.json.gz', (route) => route.fulfill({ status: 200, contentType: 'application/octet-stream', body: LONG_PACK }))
    const body = page.locator('body')
    await page.goto(`/?seed=${SEED}&pace=40`)
    await bootReady(page)
    await newCareer(page)
    await page.locator('[data-testid^="row-coach-"]').first().tap()
    await page.getByTestId('btn-choose-coach').tap()
    await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
    await page.getByTestId('btn-draw-world').tap()
    await page.getByTestId('btn-tt-continue').tap()
    await page.getByTestId('btn-draw-all').tap()
    await expect(page.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
    await expectWhole(body, 'the club choice')
    await shot(page, info, `names-clubs-${at}`)

    // the draft at the user's first turn, the other clubs' picks taken in the list
    await page.getByTestId('btn-start-career').tap()
    await page.getByTestId('btn-play-draft').tap()
    const skip = page.getByTestId('btn-draft-skip')
    if (await skip.isVisible()) await skip.tap().catch(() => undefined)
    await expect(page.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 60_000 })
    await page.keyboard.press('Escape')
    await expectWhole(body, 'the draft')
    const taken = page.getByTestId('row-taken')
    if (await taken.count()) await taken.first().evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await shot(page, info, `names-draft-${at}`)

    await page.getByTestId('btn-auto-complete').tap()
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    await homeSettled(page, 60_000)

    // window day 5 before the friendly: Home's newspaper with its Market band, and Transfers
    for (let n = 0; n < 6 && (await windowDay(page)) < 5; n++) { await nextWindowDay(page); await homeSettled(page, 60_000) }
    await expectWhole(body, 'Home')
    await page.getByTestId('tt-100').evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await shot(page, info, `names-home-${at}`)
    await openTransfers(page)
    await expect(page.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true')
    await expectWhole(body, 'Transfers')
    await shot(page, info, `names-transfers-${at}`)
    await transfersToHome(page)
    await homeSettled(page, 60_000)

    // the friendly's pre-match
    await goKey(page, 'play-friendly').tap()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    await expectWhole(body, 'the pre-match')
    // a long word never puts the two sides one under the other
    const own = (await page.getByTestId('prematch-own').boundingBox())!, other = (await page.getByTestId('prematch-opponent').boundingBox())!
    expect(Math.abs(own.y - other.y), 'the two sides start on one line').toBeLessThanOrEqual(1)
    expect(Math.abs(own.x - other.x), 'the two sides stand side by side').toBeGreaterThan(100)
    // a manager's name on two lines keeps under its label
    for (const m of await page.getByTestId('prematch-manager').all()) {
      const [label, name] = await m.evaluate((p) => {
        const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), t: Node[] = []
        while (w.nextNode()) if (w.currentNode.textContent!.trim()) t.push(w.currentNode)
        const last = t.at(-1)!, was = last.textContent
        last.textContent += ' Konstantopoulos'
        const tops = [t[0], last].map((n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().top })
        last.textContent = was
        return tops
      })
      expect(name - label, 'the name starts a line under its label').toBeGreaterThanOrEqual(18)
    }
    await shot(page, info, `names-prematch-${at}`)

    // the match page: its head and line-ups, then its full screen; Changes at a stoppage; the summary; the day's friendlies
    await goKey(page, 'watch').tap()
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
    const frame = page.frameLocator(FRAME)
    await expect(frame.locator('#xi li').first()).toBeAttached({ timeout: 30_000 })
    // the page paused while its line-ups and its full screen are read, so no stop's sheet comes over them meanwhile
    const play = frame.locator('#play')
    await play.evaluate((b) => { if (b.getAttribute('aria-label') === 'Pause') (b as HTMLElement).click() })
    await expectWhole(frame.locator('body'), 'the match page')
    await frame.locator('#xi').evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await shot(page, info, `names-match-${at}`)
    await frame.locator('#full').tap({ timeout: 30_000 })
    await expect.poll(() => frame.locator('body').evaluate((b) => b.classList.contains('full'))).toBe(true)
    await page.waitForTimeout(500)
    await expectWhole(frame.locator('.top'), 'the full screen')
    await shot(page, info, `names-full-${at}`)
    await frame.locator('#full').tap({ timeout: 30_000 })
    await expect.poll(() => frame.locator('body').evaluate((b) => b.classList.contains('full'))).toBe(false)
    // played on at 8×, each stop's sheet resumed; the first is read and drawn
    await play.evaluate((b) => { if (b.getAttribute('aria-label') === 'Play') (b as HTMLElement).click() })
    const sheet = page.getByTestId('stop-sheet'), end = page.getByTestId('screen-friendly-result'), eight = frame.locator('#speed button[data-v="8"]')
    let changes = false
    for (;;) {
      await expect(sheet.or(end).or(page.getByTestId('match-minute')).first()).toBeVisible({ timeout: 180_000 })
      if (await end.isVisible()) break
      if (await sheet.isVisible()) {
        await expect(sheet).toHaveAttribute('aria-busy', 'false')
        if (!changes) {
          changes = true
          await expectWhole(sheet, 'Changes')
          await shot(page, info, `names-changes-${at}`)
          await expectWhole(frame.locator('#xi'), 'the line-ups at a stoppage')
        }
        if (await sheet.getAttribute('data-waits') === 'true') await sheet.getByTestId('btn-play-short').tap()
        await resumeStop(sheet)
        continue
      }
      // a tap that a sheet coming up beats is tried again on the next turn
      if (!(await eight.evaluate((b) => b.classList.contains('on')).catch(() => true))) await eight.tap({ timeout: 2_000 }).catch(() => {})
      await page.waitForTimeout(300)
    }
    // the friendly's report: its Summary, Ratings, Statistics and Commentary tabs
    const report = page.getByTestId('match-report')
    await expect(report).toHaveAttribute('data-tab', 'summary', { timeout: 30_000 })
    await expectWhole(body, 'the summary')
    await shot(page, info, `names-summary-${at}`)
    for (const [tab, shown] of [['ratings', 'result-ratings'], ['stats', 'report-stats'], ['commentary', 'report-commentary']] as const) {
      await page.getByTestId(`report-tab-${tab}`).tap()
      await expect(report).toHaveAttribute('data-tab', tab)
      await expect(page.getByTestId(shown)).toBeVisible({ timeout: 30_000 })
      await expectWhole(body, `the report's ${tab}`)
      await shot(page, info, `names-report-${tab}-${at}`)
    }
    await showSummary(page)
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('round-friendly').first()).toBeVisible()
    await expectWhole(body, "the day's friendlies")
    await shot(page, info, `names-friendlies-${at}`)
    await page.getByTestId('btn-results-continue').tap()
    await homeAfter(page, 60_000)
    await answerDecisions(page)
    await expectWhole(body, 'the newspaper after the friendly')
    await page.getByTestId('tt-100').evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await shot(page, info, `names-news-${at}`)
    await page.close()
  })
}
