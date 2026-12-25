// The draft's Restart (specs/game-ui-draft.tsv UI-429, UI-430). UI-429 runs a career to the draft at each of the three screens of
// devices.ts, opens the sheet on the opening page and while the ticker plays, cancels it, and keeps the screenshots (in FR_SHOTS
// too when it is set). UI-430 restarts a career after a pick, while the ticker plays: the world draw opens on a new seed with the
// coach and the first name kept, Back walks the pages a career set up from Start walks, and the career made on the new seed is the
// one Start makes on it: the coach list, the name, the club, the draft's opening page, the squad after Auto-complete and the Home's
// page 100.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { newCareer, openOwnSquad, openSeed } from './flow.ts'

const SEED = 'g14l-restart'
const ROLES = ['P', 'D', 'M', 'F'] as const

interface Choices { coaches: string[]; coach: string; firstName: string; foot: string; club: string }

/** From the coach choice: the first coach, his first name, Draw all, the suggested club, Start career, the draft's opening page.
 *  The list draws only the rows near the view (`useWindow`), as many as the view had measured, so it is read as its length and
 *  its first twelve rows. */
async function fromCoach(page: Page): Promise<Choices> {
  await expect(page.getByTestId('screen-coach')).toBeVisible()
  const rows = page.locator('[data-testid^="row-coach-"]')
  await expect(rows.first()).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => rows.count()).toBeGreaterThanOrEqual(12)
  const ids = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!))
  const coaches = [`${await page.getByTestId('list-coaches').getAttribute('data-count')} coaches`, ...ids.slice(0, 12)]
  await rows.first().tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  const firstName = await page.getByTestId('input-first-name').inputValue()
  const foot = await page.getByTestId('name-foot').innerText()
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  const selected = page.locator('[data-testid^="row-club-"][aria-pressed="true"]')
  await expect(selected).toHaveCount(1)
  const club = (await selected.getAttribute('data-testid'))!
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('draft-intro')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled()
  return { coaches, coach: ids[0], firstName, foot, club }
}

async function toDraft(page: Page, seed = SEED): Promise<Choices> {
  await openSeed(page, seed)
  await newCareer(page)
  return fromCoach(page)
}

/** The draft's opening page as the user reads it: his club, each role's quota, his 18 and the open places. */
async function openingPage(page: Page): Promise<string[]> {
  const out = [await page.getByTestId('draft-club').innerText()]
  for (const r of ROLES) {
    const places = page.getByTestId(`places-${r}`)
    out.push(`${r} ${await page.getByTestId(`places-${r}-count`).innerText()}`)
    out.push(...await places.locator('[data-testid^="row-own-"], [data-testid^="open-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!)))
  }
  return out
}

/** Page 100's rows, every one written: the tap on the page writes the rows still to come at once. */
async function pageHundred(page: Page): Promise<string[]> {
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  await page.getByTestId('home-news').getByTestId('tt-scroll').tap()
  const rows = page.getByTestId('home-news').locator('.sr-only p')
  let last: string[] = []
  await expect.poll(async () => {
    const now = await rows.allTextContents()
    const same = now.length > 0 && now.join('\n') === last.join('\n')
    last = now
    return same
  }, { intervals: [1_000], timeout: 30_000 }).toBe(true)
  return last
}

const restartKey = (page: Page) => page.getByTestId('btn-draft-restart')
/** The key scrolled into view, once it is there (an absent key fails at the expect's timeout, not the test's). */
async function showKey(page: Page): Promise<void> {
  await expect(restartKey(page)).toBeAttached()
  await restartKey(page).scrollIntoViewIfNeeded()
}
const sheet = (page: Page) => page.getByTestId('dialog-restart')

/** The sheet's lines and keys. */
async function expectSheet(page: Page): Promise<void> {
  await expect(sheet(page)).toBeVisible()
  await expect(sheet(page).locator('#restart-title')).toHaveText(en['draft.restart-title'])
  await expect(sheet(page).getByTestId('restart-text')).toHaveText(en['draft.restart-text'])
  await expect(page.getByTestId('btn-restart-confirm')).toHaveText(en['draft.restart'])
  await expect(page.getByTestId('btn-restart-confirm')).toBeEnabled()
  await expect(page.getByTestId('btn-restart-cancel')).toHaveText(en['app.cancel'])
}

/** Restart is a secondary key under the screen's content: below the intro or the board, the foot bar's keys left as they are. */
async function expectKeyUnderList(page: Page, list: string): Promise<void> {
  await expect(restartKey(page)).toBeVisible()
  await expect(restartKey(page)).toHaveText(en['draft.restart'])
  await expect(restartKey(page)).toHaveClass(/\bbtn\b/)
  await expect(restartKey(page)).not.toHaveClass(/btn-primary/)
  const key = (await restartKey(page).boundingBox())!
  const above = (await page.getByTestId(list).boundingBox())!
  expect(key.y, 'Restart under the list').toBeGreaterThanOrEqual(above.y + above.height - 1)
}

/** No text of the key or the sheet is cut or runs out of the viewport, and the page has no sideways scroll. */
async function expectFits(page: Page): Promise<void> {
  const bad = await page.evaluate(() => {
    const width = document.documentElement.clientWidth
    const out: string[] = []
    if (document.documentElement.scrollWidth > width) out.push(`page ${document.documentElement.scrollWidth} > ${width}`)
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="btn-draft-restart"], [data-testid="dialog-restart"] *')) {
      if (!el.getClientRects().length) continue
      const r = el.getBoundingClientRect()
      if (el.scrollWidth > el.clientWidth + 1) out.push(`cut: ${el.textContent}`)
      if (r.right > width + 0.5 || r.left < -0.5) out.push(`out: ${el.textContent}`)
    }
    return out
  })
  expect(bad).toEqual([])
}

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

test.describe('the draft\'s Restart', () => {
  test('UI-429: Restart under the draft\'s list opens the confirm sheet on the opening page and while the ticker plays; Cancel leaves the draft as it was, at the phone and the MatePad in landscape and portrait', async ({ browser }, info) => {
    test.setTimeout(3 * 300_000)
    for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
      await test.step(name, async () => {
        const page = await browser.newPage(device)
        try {
          const at = `${name}-${device.viewport.width}x${device.viewport.height}`
          await toDraft(page)
          // the opening page
          const before = await openingPage(page)
          await showKey(page)
          await expectKeyUnderList(page, 'draft-intro')
          await expectFits(page)
          await shot(page, info, `restart-key-opening-${at}`)
          await restartKey(page).tap()
          await expectSheet(page)
          await expectFits(page)
          await shot(page, info, `restart-sheet-opening-${at}`)
          await page.getByTestId('btn-restart-cancel').tap()
          await expect(sheet(page)).toHaveCount(0)
          await expect(page.getByTestId('draft-intro')).toBeVisible()
          expect(await openingPage(page)).toEqual(before)
          await expect(page.getByTestId('btn-play-draft')).toBeEnabled()
          // the ticker playing: the sheet over it, the picks going on under it, Cancel and the ticker on to the user's turn
          await page.getByTestId('btn-play-draft').tap()
          const picks = page.getByTestId('draft-picks')
          await expect(picks).toHaveAttribute('data-playing', 'true')
          await showKey(page)
          await expectKeyUnderList(page, 'draft-board')
          await expect(page.getByTestId('btn-draft-skip')).toBeVisible()
          const played = Number(await picks.getAttribute('data-played'))
          await restartKey(page).tap()
          await expectSheet(page)
          await expectFits(page)
          await shot(page, info, `restart-sheet-ticker-${at}`)
          await expect.poll(async () => Number(await picks.getAttribute('data-played')), { message: 'the ticker plays on under the sheet' }).toBeGreaterThan(played)
          await page.getByTestId('btn-restart-cancel').tap()
          await expect(sheet(page)).toHaveCount(0)
          await expect(picks).toHaveAttribute('data-playing', 'false', { timeout: 60_000 })
          await expect(page.getByTestId('btn-auto-pick')).toBeEnabled()
          await showKey(page)
          await expectKeyUnderList(page, 'draft-board')
          await expectFits(page)
          await shot(page, info, `restart-key-board-${at}`)
        } finally {
          await page.close()
        }
      })
    }
  })

  test('UI-430: the sheet\'s Restart opens the world draw on a new seed, the coach and the name kept; the career made on that seed is the one Start makes on it, none of the old picks in it', async ({ browser }, info) => {
    test.setTimeout(900_000)
    const page = await browser.newPage(PHONE)
    const fresh = await browser.newPage(PHONE)
    try {
      const old = await toDraft(page)
      // a pick, then Restart while the ticker plays the next clubs' picks
      await page.getByTestId('btn-play-draft').tap()
      await page.getByTestId('btn-draft-skip').tap()
      await expect(page.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 60_000 })
      await page.getByTestId('btn-auto-pick').tap()
      // a legend's reveal first when the pick is one: a tap skips it and the ticker plays on
      const reveal = page.getByTestId('draft-reveal')
      const playing = page.locator('[data-testid="draft-picks"][data-playing="true"]')
      await expect(reveal.or(playing).first()).toBeVisible({ timeout: 60_000 })
      if (await reveal.isVisible()) await reveal.tap()
      await expect(playing).toBeVisible({ timeout: 30_000 })
      await showKey(page)
      await restartKey(page).tap()
      await expectSheet(page)
      await shot(page, info, 'restart-sheet-phone-360x780')
      await page.getByTestId('btn-restart-confirm').tap()
      // the world draw's page 200 on a new seed, playing its blocs from the start
      await expect(page.getByTestId('draw-page-200')).toBeVisible({ timeout: 30_000 })
      await expect(sheet(page)).toHaveCount(0)
      const seed = (await page.locator('[data-boot]').getAttribute('data-seed'))!
      expect(seed).not.toBe(SEED)
      await expect(page.getByTestId('btn-new-draw')).toBeVisible()
      await shot(page, info, 'restart-draw-phone-360x780')
      // Back: page 151 with the coach and the first name of the old career, then page 150, page 145, page 140 and Start
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('input-first-name')).toHaveValue(old.firstName)
      await expect(page.getByTestId('name-foot')).toHaveText(old.foot)
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-coach')).toBeVisible()
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-world-size')).toBeVisible()
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-almanacs')).toBeVisible()
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expect(page.locator('[data-boot]')).toHaveAttribute('data-seed', seed)
      await newCareer(page)
      const again = await fromCoach(page)
      const opening = await openingPage(page)
      expect(opening.filter((id) => id.startsWith('open-')), 'every open place still open').toHaveLength(7)
      await page.getByTestId('btn-auto-complete').tap()
      const news = await pageHundred(page)
      const squad = await openOwnSquad(page)

      // the same choices from Start on a fresh page opened on that seed
      const ref = await toDraft(fresh, seed)
      expect(again).toEqual(ref)
      expect(opening).toEqual(await openingPage(fresh))
      await fresh.getByTestId('btn-auto-complete').tap()
      expect(news).toEqual(await pageHundred(fresh))
      expect(squad).toEqual(await openOwnSquad(fresh))
    } finally {
      await page.close()
      await fresh.close()
    }
  })
})
