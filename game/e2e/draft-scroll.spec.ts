// Where the draft's screen stands as it plays (specs/game-ui-draft.tsv UI-452, UI-453). At each of the three screens of devices.ts,
// a career on seed e2e-1 runs to the draft's opening page, the page is scrolled to its foot and Play the draft is tapped: the
// ticker stands whole within the screen while its first picks play; a candidate's card opened while they play keeps the page under
// it where it is, the user's turn coming under the card, and once it is closed the candidates' head and their first three rows are
// in view (UI-452). Then, the candidates scrolled to their middle, a pick of the user's, and later an Auto-pick and Skip: while the
// other clubs pick the screen is at the page's top, or as near it as shows the ticker whole, and at the user's next turn the
// candidates' head and their first three rows are in view (UI-453). The screenshots, after Play the draft (the screen under the
// card, the card hidden for the shot) and after a pick of the user's, are kept with the test's output and copied to FR_SHOTS when
// it is set.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { toNewCareer } from './flow.ts'

const SEED = 'e2e-1'

/** Where the ticker and the candidates stand in the viewport, the bottom of the part the screen's sticky foot leaves free, and the
 *  ticker's state: the ticker from its head to its list's end, the candidates from their head to their third row's end. */
interface Where { free: number; playing: boolean; tickerTop: number; tickerBottom: number; listTop: number; thirdBottom: number; y: number; foot: number }
const where = (page: Page): Promise<Where> => page.evaluate(() => {
  const box = (q: string) => document.querySelector(q)?.getBoundingClientRect()
  const foot = document.querySelector('[data-screen-foot]')?.getBoundingClientRect().height ?? 0
  const third = document.querySelectorAll('[data-testid="draft-rows"] > li')[2]?.getBoundingClientRect()
  return {
    free: innerHeight - foot, playing: document.querySelector('[data-testid="draft-picks"]')?.getAttribute('data-playing') === 'true',
    tickerTop: box('#draft-picks-h')?.top ?? NaN, tickerBottom: box('[data-testid="ticker-rows"]')?.bottom ?? NaN,
    listTop: box('[data-testid="draft-list"]')?.top ?? NaN, thirdBottom: third?.bottom ?? NaN,
    y: Math.round(scrollY), foot: Math.max(0, document.documentElement.scrollHeight - innerHeight),
  }
})
const tickerInView = (w: Where) => w.tickerTop >= 0 && w.tickerBottom <= w.free + 1
const listInView = (w: Where) => w.listTop >= 0 && w.thirdBottom <= w.free + 1

/** Reads where the screen stands until `done` holds or `ms` pass; the last reading. */
async function until(page: Page, done: (w: Where) => boolean, ms = 5_000): Promise<Where> {
  const end = Date.now() + ms
  let w = await where(page)
  while (!done(w) && Date.now() < end) { await page.waitForTimeout(50); w = await where(page) }
  return w
}

/** The screen at the page's top, or, where the ticker would not stand whole above the screen's foot from there, as near the top as
 *  shows it whole: the ticker's end just above the foot. */
const atPageTop = (w: Where) => w.y <= 1 || w.tickerBottom >= w.free - 14

/** While the other clubs' picks play, the ticker comes whole within the screen before they have all played, after a pick of the
 *  user's (`fromTop`) from the page's top; the picks start to play once the user's command is back from the worker. */
async function expectTickerWhilePlaying(page: Page, what: string, fromTop = false): Promise<void> {
  await expect(page.getByTestId('draft-picks'), `${what}: the other clubs' picks play`).toHaveAttribute('data-playing', 'true', { timeout: 60_000 })
  const shown = (x: Where) => tickerInView(x) && (!fromTop || atPageTop(x))
  const w = await until(page, (x) => shown(x) || !x.playing)
  expect(w.playing, `${what}: the ticker still plays when it stands within the screen ${JSON.stringify(w)}`).toBe(true)
  expect(tickerInView(w), `${what}: the ticker within the screen ${JSON.stringify(w)}`).toBe(true)
  if (fromTop) expect(atPageTop(w), `${what}: the screen at the page's top ${JSON.stringify(w)}`).toBe(true)
}

/** The user on the clock again: the candidates' head and first three rows in view, and the screen not at its foot. */
async function expectListAtTurn(page: Page, what: string): Promise<void> {
  await page.keyboard.press('Escape')   // a legend's reveal, if the pick took one
  await expect(page.getByTestId('draft-reveal')).toHaveCount(0)
  await expect(page.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 60_000 })
  const w = await until(page, listInView)
  expect(listInView(w), `${what}: the candidates in view ${JSON.stringify(w)}`).toBe(true)
  expect(w.foot === 0 || w.y < w.foot, `${what}: the screen not at its foot ${JSON.stringify(w)}`).toBe(true)
}

/** The candidates scrolled until their twelfth row is in the middle of the viewport, as the user's thumb would. */
async function toMiddle(page: Page): Promise<void> {
  const row = page.locator('[data-testid="draft-rows"] > li').nth(11)
  await expect(row).toBeAttached()
  await row.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  expect(tickerInView(await where(page))).toBe(false)
}

/** The test id of the first candidate row whole within the screen below the ticker, once the candidates are drawn. */
async function rowInView(page: Page): Promise<string | null> {
  const find = () => page.evaluate(() => {
    const free = innerHeight - (document.querySelector('[data-screen-foot]')?.getBoundingClientRect().height ?? 0)
    const rows = [...document.querySelectorAll('[data-testid="draft-rows"] > li')]
    return rows.find((r) => { const b = r.getBoundingClientRect(); return b.top >= 120 && b.bottom <= free - 20 })?.getAttribute('data-testid') ?? null
  })
  const end = Date.now() + 5_000
  let row = await find()
  while (row === null && Date.now() < end) { await page.waitForTimeout(50); row = await find() }
  return row
}

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set; `style` applies while it is
 *  taken. */
async function shot(page: Page, info: TestInfo, name: string, style?: string): Promise<void> {
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file, style })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
  const at = `${name}-${device.viewport.width}x${device.viewport.height}`
  // not serial: a row that fails leaves the next to a new worker, whose beforeAll makes a new career
  test.describe(`the draft's scroll at the ${name}`, () => {
    let page: Page

    test.beforeAll(async ({ browser }) => {
      test.setTimeout(300_000)
      page = await browser.newPage(device)
      await toNewCareer(page, SEED)
      await page.getByTestId('btn-start-career').tap()
      await expect(page.getByTestId('btn-play-draft')).toBeEnabled({ timeout: 60_000 })
    })
    test.afterAll(async () => { await page.close() })

    test(`UI-452: Play the draft from the foot of the page leaves the ticker whole within the screen while its first picks play, a card opened meanwhile keeps the page under it, and the candidates are in view at the user's turn, at the ${name}`, async ({}, info) => {
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
      await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBeGreaterThan(0)
      await page.getByTestId('btn-play-draft').tap()
      await expect(page.getByTestId('draft-board')).toBeVisible()
      await expectTickerWhilePlaying(page, 'Play the draft')
      // a candidate's card opened at once from a row in view, while the first picks play (about 3 s before the user's turn at
      // seed e2e-1): the user's turn comes under it, the page stays
      const row = await rowInView(page)
      expect(row, 'a candidate row in view under the ticker').not.toBeNull()
      await page.getByTestId(row!).getByTestId('btn-open').tap()
      await expect(page.getByTestId('dialog-card')).toBeVisible()
      const under = await where(page)
      expect(under.playing, `the card opened while the first picks play ${JSON.stringify(under)}`).toBe(true)
      // the screenshot once the ticker lists its first picks: the screen under the card, where Play the draft put it
      await expect.poll(() => page.getByTestId('draft-picks').getAttribute('data-played').then(Number), { timeout: 15_000, intervals: [50] }).toBeGreaterThanOrEqual(3)
      await shot(page, info, `draft-play-${at}`, '[data-testid="card-backdrop"] { visibility: hidden !important }')
      await expect(page.getByTestId('draft-picks')).toHaveAttribute('data-playing', 'false', { timeout: 60_000 })
      await page.waitForTimeout(800)
      expect(Math.abs((await where(page)).y - under.y), 'the page under the card where the card was opened').toBeLessThanOrEqual(1)
      await page.getByTestId('btn-card-close').tap()
      await expect(page.getByTestId('dialog-card')).toHaveCount(0)
      await expectListAtTurn(page, 'the first turn, the card closed')
    })

    test(`UI-453: after a pick of the user's and after Auto-pick and Skip, the screen is at the page's top with the ticker whole while the other clubs pick and the candidates are in view at his next turn, at the ${name}`, async ({}, info) => {
      test.setTimeout(240_000)
      // on a career of its own (UI-452 failed before it), the board at the user's first turn
      if (!(await page.getByTestId('draft-board').isVisible())) {
        await page.getByTestId('btn-play-draft').tap()
        const skip = page.getByTestId('btn-draft-skip')
        if (await skip.isVisible()) await skip.tap().catch(() => undefined)
      }
      await expect(page.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 60_000 })
      await toMiddle(page)
      // a candidate with Pick enabled near the middle of the list, a pick from where the user's thumb is
      const pick = page.locator('[data-testid="draft-rows"] > li').filter({ has: page.locator('[data-testid="btn-pick"]:enabled') }).nth(8).getByTestId('btn-pick')
      await pick.tap()
      await expectTickerWhilePlaying(page, 'a pick', true)
      await shot(page, info, `draft-pick-${at}`)
      await expectListAtTurn(page, 'after a pick')
      await toMiddle(page)
      await page.getByTestId('btn-auto-pick').tap()
      await expectTickerWhilePlaying(page, 'Auto-pick', true)
      const skip = page.getByTestId('btn-draft-skip')
      if (await skip.isVisible()) await skip.tap().catch(() => undefined)
      await expectListAtTurn(page, 'after Skip')
    })
  })
}

test.describe('the draft read by a screen reader', () => {
  test.use(PHONE)
  test('UI-3487: the line for a screen reader is empty while the other clubs\' picks play and names the round\'s role at each of the user\'s turns', async ({ page }) => {
    test.setTimeout(240_000)
    await toNewCareer(page, SEED)
    await page.getByTestId('btn-start-career').tap()
    const play = page.getByTestId('btn-play-draft')
    await expect(play).toBeEnabled({ timeout: 120_000 })
    const line = page.getByTestId('draft-your-turn'), picks = page.getByTestId('draft-picks')
    await expect(line).toHaveAttribute('role', 'status')
    await expect(line).toHaveText('')
    const roles: Record<string, string> = { Goalkeepers: 'goalkeeper', Defenders: 'defender', Midfielders: 'midfielder', Forwards: 'forward' }
    // every text the line takes, with whether the other clubs' picks played then
    await line.evaluate((el) => {
      const said: { text: string; playing: boolean }[] = []
      Object.assign(window, { said })
      new MutationObserver(() => said.push({ text: el.textContent ?? '', playing: document.querySelector('[data-testid="draft-picks"]')?.getAttribute('data-playing') === 'true' }))
        .observe(el, { childList: true, characterData: true, subtree: true })
    })
    await play.tap()
    const turns = 3
    for (let i = 0; i < turns; i++) {
      await expect(page.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 60_000 })
      await expect(picks).toHaveAttribute('data-playing', 'false')
      await expect(line).toHaveText(/^Your turn: pick a (goalkeeper|defender|midfielder|forward)\.$/)
      const title = await page.getByTestId('screen-draft').evaluate((el, names) => names.find((n) => (el.querySelector('.draft-side')?.textContent ?? '').toLowerCase().includes(n.toLowerCase())), Object.keys(roles))
      expect(title, `turn ${i + 1}: the round's role on the page`).toBeDefined()
      await expect(line, `turn ${i + 1}: the round's role`).toHaveText(`Your turn: pick a ${roles[title!]}.`)
      const box = (await line.boundingBox())!
      expect(box.width <= 1 && box.height <= 1, 'the line takes no room on the screen').toBe(true)
      if (i === turns - 1) break
      await page.getByTestId('btn-auto-pick').tap()
      await expect(line, `after pick ${i + 1}: nothing to say`).toHaveText('')
      await page.keyboard.press('Escape')   // a legend's reveal, if the pick took one
    }
    const said = await page.evaluate(() => (window as unknown as { said: { text: string; playing: boolean }[] }).said)
    const spoken = said.filter((x) => x.text !== '')
    expect(spoken.length, `one line a turn ${JSON.stringify(said)}`).toBe(turns)
    expect(spoken.every((x) => !x.playing), 'never while the picks play').toBe(true)
  })
})
