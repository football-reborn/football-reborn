// The teletext's names as keys (specs/game-ui-people.tsv UI-971 and UI-972). On the phone of devices.ts: UI-971, on seed e2e-2 at
// Home on matchday 1, the names on the news page, Transfers and an archived issue open each clone's card once the page is written
// whole, a tap on the page while it is being written writes the rest, and every row keeps its 40 characters and its height; UI-972,
// on the end-of-season save, a retired clone's name in the news opens his Almanac page and Back returns to the page written whole,
// at the same line.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, bootReady, goKey, homeAfter, homeOnSeed, homeSettled, nextWindowDay, openTransfers, transfersToHome } from './flow.ts'
import { place, seasonSaves, type Saved } from './season-saves.ts'

const SEED = 'e2e-2'

/** Home on matchday 1, the summer window's days moved on. */
async function toMatchday(page: Page): Promise<void> {
  await page.getByTestId('tab-home').tap()
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) return
    await nextWindowDay(page)
  }
}

/** Places a save on the device and resumes it from Start. */
async function resumeSave(page: Page, save: Saved): Promise<void> {
  await page.goto('/')
  await bootReady(page)
  await place(page, save)
  await page.reload()
  await bootReady(page)
  await page.getByTestId(`btn-resume-${save.careerId}`).tap()
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  if (await page.getByTestId('btn-resumed-close').isVisible().catch(() => false)) await page.getByTestId('btn-resumed-close').tap()
}

/** The teletext scroll box of page `id`. */
const scrollerOf = (page: Page, id: 100 | 120 | 141): Locator => page.getByTestId(`tt-${id}`).locator('[data-testid="tt-scroll"]')

/** The window's scroll position, in CSS px. */
async function pageScroll(page: Page): Promise<number> {
  return page.evaluate(() => Math.round(scrollY))
}

/** Scrolls the page so a name in the grid sits in the middle of the viewport above the screen's foot and returns the centre of its text's rectangle. */
async function scrollNameToMiddle(name: Locator): Promise<{ x: number; y: number }> {
  return name.evaluate((el) => {
    const textRect = (): DOMRect => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getBoundingClientRect()
    }
    const foot = document.querySelector('[data-screen-foot]')?.getBoundingClientRect().top ?? innerHeight
    const before = textRect()
    window.scrollBy(0, (before.top + before.height / 2) - Math.min(foot, innerHeight) / 2)
    const rect = textRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })
}

/** Taps at `point`, expects the clone's card, closes it, and expects no card left. */
async function tapNameAndClose(page: Page, point: { x: number; y: number }, clone: string, what: string): Promise<void> {
  await page.touchscreen.tap(point.x, point.y)
  const card = page.getByTestId('dialog-card')
  await expect(card, `${what} opens the card of clone ${clone}`).toHaveAttribute('data-clone', clone)
  await page.getByTestId('btn-card-close').tap()
  await expect(card, `the card of clone ${clone} closes`).toHaveCount(0)
}

/** Focus is on the reader's name-key of the news row `key`, for `clone`. */
async function expectReaderFocus(page: Page, key: string, clone: string): Promise<void> {
  await expect.poll(async () => page.evaluate(({ key, clone }) => {
    const term = document.querySelector<HTMLElement>('[data-testid="tt-100"]')
    if (!term) return false
    const row = [...term.querySelectorAll<HTMLElement>('.sr-only p')].find((el) => el.getAttribute('data-row') === key)
    const active = document.activeElement
    if (!row || !active) return false
    const keyEl = row.querySelector<HTMLElement>('[data-testid="name-key"]')
    return keyEl === active && keyEl.getAttribute('data-clone') === clone
  }, { key, clone }), { message: `focus returns to the reader's name-key of row ${key}`, timeout: 5_000 }).toBe(true)
}

/** Copies a screenshot to FR_SHOTS when it is set. */
function copyShot(file: string): void {
  const dir = process.env.FR_SHOTS
  if (dir) {
    fs.mkdirSync(dir, { recursive: true })
    fs.copyFileSync(file, path.join(dir, path.basename(file)))
  }
}

test.describe('the teletext names as keys to their cards', () => {
  test.use(PHONE)

  test('UI-971: on the news page, an archived issue and Transfers each clone\'s name on its line is a key to his card once the page is written; a tap while it is being written writes it whole; no line changes its length', async ({ page }) => {
    test.setTimeout(600_000)
    await homeOnSeed(page, SEED)
    await toMatchday(page)

    // a. the page starts again when Home is opened anew; a tap while rows still wait writes the rest and opens no card
    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    const tt100 = page.getByTestId('tt-100')
    await expect(tt100, 'the news page is on screen').toBeVisible()
    // Home's summary panel stands above page 100 on the phone, so the page's middle may lie under the tab bar: the page is brought
    // into view as a player scrolls to it
    await scrollerOf(page, 100).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const waiting = tt100.locator('.tt-wait')
    await expect(waiting.first(), 'the news page is still being written').toBeAttached({ timeout: 10_000 })
    const box = await scrollerOf(page, 100).boundingBox()
    expect(box, 'the news page scroll box').not.toBeNull()
    const foot = await page.getByTestId('screen-home').locator('[data-screen-foot]').boundingBox()
    const top = Math.max(box!.y, 0), bottom = Math.min(box!.y + box!.height, foot ? foot.y : await page.evaluate(() => innerHeight))
    await page.touchscreen.tap(box!.x + box!.width / 2, Math.round((top + bottom) / 2))
    await expect(waiting, 'no row waits after a tap on the page being written').toHaveCount(0)
    await expect(page.getByTestId('dialog-card'), 'a tap on the page while it is written opens no card').toHaveCount(0)

    // b. every row but the title's has 40 characters and the same height; each day or deal row in the reader holds one name-key
    // found and measured in one step: a row the page replaces between the two would read 0 px
    const gridRows = await tt100.evaluate((term) => [...term.querySelectorAll('.tt-grid .tt-row-line:not(.tt-title)')].map((el) => ({
      text: el.textContent ?? '',
      height: el.getBoundingClientRect().height,
    })))
    expect(gridRows.length, 'the news page rows but the title').toBeGreaterThan(0)
    const badLengths = gridRows.flatMap((r, i) => ([...r.text].length === 40 ? [] : [`row ${i}: ${[...r.text].length} characters`]))
    expect(badLengths, 'every news row but the title has 40 characters').toEqual([])
    const heights = gridRows.map((r) => r.height)
    expect(Math.max(...heights) - Math.min(...heights), 'every news row but the title has the same height within 0.5 px').toBeLessThanOrEqual(0.5)

    const reader = await tt100.locator('.sr-only p').evaluateAll((ps) => ps.map((p) => ({
      key: p.getAttribute('data-row') ?? '',
      keys: [...p.querySelectorAll<HTMLElement>('[data-testid="name-key"]')].map((k) => ({
        clone: k.getAttribute('data-clone') ?? '',
        role: k.getAttribute('role') ?? '',
      })),
    })))
    const dealRows = reader.filter((r) => /^(?:day|deal):/.test(r.key) && !/:\d+$/.test(r.key))
    expect(dealRows.length, 'day and deal rows on the news page').toBeGreaterThanOrEqual(5)
    for (const row of dealRows) {
      const m = /-(\d+)-(?:summer|winter|season)-\d+(?:-\d+)?$/.exec(row.key)
      expect(m, `row ${row.key} names a clone id`).not.toBeNull()
      const clone = m![1]
      expect(row.keys.length, `row ${row.key} holds one name-key`).toBe(1)
      expect(row.keys[0].clone, `row ${row.key} name-key opens clone ${clone}`).toBe(clone)
      expect(row.keys[0].role, `row ${row.key} name-key has role button`).toBe('button')
    }

    // c. two day rows one under the other whose names start at the row's left: the centre, 5 px down and 11 px down
    const pair = await page.evaluate(() => {
      const term = document.querySelector<HTMLElement>('[data-testid="tt-100"]')
      if (!term) return null
      const ps = [...term.querySelectorAll<HTMLElement>('.sr-only p')]
      const rows = [...term.querySelectorAll<HTMLElement>('.tt-grid .tt-row-line')]
      const keys = ps.map((p) => p.getAttribute('data-row') ?? '')
      const isDay = (key: string): boolean => /^day:/.test(key) && !/:\d+$/.test(key)
      for (let i = 0; i + 1 < rows.length; i++) {
        if (!isDay(keys[i] ?? '') || !isDay(keys[i + 1] ?? '')) continue
        const found = [rows[i], rows[i + 1]].map((row) => {
          const span = row.querySelector<HTMLElement>('[data-testid="tt-name"]')
          if (!span) return null
          const clone = span.getAttribute('data-clone') ?? ''
          const name = span.textContent ?? ''
          const whole = row.textContent ?? ''
          const at = whole.indexOf(name)
          if (!/^\d+$/.test(clone) || name.trim() === '' || at < 0 || whole.slice(0, at).trim() !== '') return null
          return clone
        })
        if (found[0] && found[1] && found[0] !== found[1]) {
          return { index: i, firstKey: keys[i]!, secondKey: keys[i + 1]!, firstClone: found[0], secondClone: found[1] }
        }
      }
      return null
    })
    expect(pair, 'two day rows one under the other whose names start at the row\'s left').not.toBeNull()
    if (!pair) throw new Error('no pair of day rows whose names start at the row\'s left')
    const firstName = tt100.locator('.tt-grid .tt-row-line').nth(pair.index).locator(`[data-testid="tt-name"][data-clone="${pair.firstClone}"]`).first()
    await expect(firstName, `the first day row names clone ${pair.firstClone}`).toBeAttached()
    const base = await scrollNameToMiddle(firstName)
    const scrollBefore = await pageScroll(page)
    for (const step of [
      { dy: 0, clone: pair.firstClone, key: pair.firstKey, what: 'the centre of the first name' },
      { dy: 5, clone: pair.firstClone, key: pair.firstKey, what: '5 px below the centre of the first name' },
      { dy: 11, clone: pair.secondClone, key: pair.secondKey, what: '11 px below the centre of the first name' },
    ] as const) {
      await tapNameAndClose(page, { x: base.x, y: base.y + step.dy }, step.clone, step.what)
      await expectReaderFocus(page, step.key, step.clone)
      await expect.poll(async () => pageScroll(page), { message: `the page keeps its scroll after ${step.what}` }).toBe(scrollBefore)
    }

    // d. a tap on a row's fee at the right edge, more than 22 px from every name, opens nothing
    const feePoint = await page.evaluate(() => {
      const term = document.querySelector<HTMLElement>('[data-testid="tt-100"]')
      if (!term) return null
      const visibleBottom = () => Math.min(document.querySelector('[data-screen-foot]')?.getBoundingClientRect().top ?? innerHeight, innerHeight)
      const rows = [...term.querySelectorAll<HTMLElement>('.tt-grid .tt-row-line')]
      for (const row of rows) {
        const names = [...row.querySelectorAll<HTMLElement>('[data-testid="tt-name"]')]
        if (!names.length) continue
        const spans = [...row.querySelectorAll<HTMLElement>(':scope > span')]
        const fee = [...spans].reverse().find((s) => (s.textContent ?? '').trim() !== '' && !names.some((n) => n === s || s.contains(n) || n.contains(s)))
        if (!fee) continue
        const beforeRow = row.getBoundingClientRect()
        const cell = beforeRow.width / 40
        const feeRange = document.createRange()
        feeRange.selectNodeContents(fee)
        const feeBefore = feeRange.getBoundingClientRect()
        const namesBefore = names.every((n) => {
          const range = document.createRange()
          range.selectNodeContents(n)
          return range.getBoundingClientRect().right < feeBefore.left
        })
        if (!namesBefore || feeBefore.right < beforeRow.right - cell * 2) continue
        const rowBox = row.getBoundingClientRect()
        window.scrollBy(0, (rowBox.top + rowBox.height / 2) - visibleBottom() / 2)
        const range = document.createRange()
        range.selectNodeContents(fee)
        const feeRect = range.getBoundingClientRect()
        const x = feeRect.right - 1
        const y = feeRect.top + feeRect.height / 2
        let nearest = Infinity
        for (const n of names) {
          const nr = document.createRange()
          nr.selectNodeContents(n)
          for (const rect of [...nr.getClientRects()]) {
            const dx = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0
            const dy = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0
            nearest = Math.min(nearest, Math.hypot(dx, dy))
          }
        }
        if (nearest <= 22 || y < 0 || y > visibleBottom() || x < 0 || x > document.documentElement.clientWidth) continue
        return { x, y }
      }
      return null
    })
    expect(feePoint, 'a fee at a row\'s right edge more than 22 px from every name').not.toBeNull()
    if (!feePoint) throw new Error('no fee far from every name')
    await page.touchscreen.tap(feePoint.x, feePoint.y)
    await page.waitForTimeout(700)
    await expect(page.getByTestId('dialog-card'), 'a tap on a row\'s fee opens no card').toHaveCount(0)

    // e. at the phone and at the MatePad in landscape: no sideways scroll and a screenshot copied to FR_SHOTS
    for (const [tag, viewport] of [['phone', PHONE.viewport], ['tablet', MATEPAD_LANDSCAPE.viewport]] as const) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(300)
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(sideways, `the page at the ${tag} does not scroll sideways`).toBeLessThanOrEqual(0)
      const file = test.info().outputPath(`teletext-${tag}.png`)
      await page.screenshot({ path: file })
      copyShot(file)
    }
    await page.setViewportSize(PHONE.viewport)
    await page.waitForTimeout(300)

    // f. Transfers: every deal row in the reader holds one name-key with its clone id; the second deal's name in the grid opens his card
    await openTransfers(page)
    await expect(page.getByTestId('screen-transfers')).toBeVisible()
    await expect(page.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    const tt120 = page.getByTestId('tt-120')
    await expect(tt120.locator('.sr-only p[data-row^="deal:"]').first(), 'Transfers lists deals').toBeAttached({ timeout: 30_000 })
    const transfersReader = await tt120.locator('.sr-only p').evaluateAll((ps) => ps.map((p, index) => ({
      index,
      key: p.getAttribute('data-row') ?? '',
      keys: [...p.querySelectorAll<HTMLElement>('[data-testid="name-key"]')].map((k) => k.getAttribute('data-clone') ?? ''),
    })))
    const transfersDeals = transfersReader.filter((r) => /^deal:\d+-\d+$/.test(r.key))
    expect(transfersDeals.length, 'deal rows on Transfers').toBeGreaterThanOrEqual(2)
    for (const row of transfersDeals) {
      const m = /^deal:\d+-(\d+)$/.exec(row.key)
      expect(m, `row ${row.key} names a clone id`).not.toBeNull()
      const clone = m![1]
      expect(row.keys.length, `row ${row.key} holds one name-key`).toBe(1)
      expect(row.keys[0], `row ${row.key} name-key opens clone ${clone}`).toBe(clone)
    }
    const secondDeal = transfersDeals[1]
    const secondClone = /^deal:\d+-(\d+)$/.exec(secondDeal.key)![1]
    const secondName = tt120.locator('.tt-grid .tt-row-line').nth(secondDeal.index).locator(`[data-testid="tt-name"][data-clone="${secondClone}"]`).first()
    await expect(secondName, `Transfers' grid names clone ${secondClone}`).toBeAttached()
    await tapNameAndClose(page, await scrollNameToMiddle(secondName), secondClone, 'the tap on the second deal\'s name in the grid')

    // g. the archive: the first issue's page 141 names clones, and the first name opens its clone's card
    await transfersToHome(page)
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await page.getByTestId('btn-open-archive').tap()
    await expect(page.getByTestId('screen-newspaper-archive')).toBeVisible()
    const firstIssue = page.locator('[data-testid^="archive-issue-"]').first()
    await expect(firstIssue, 'the archive lists an issue').toBeVisible({ timeout: 60_000 })
    await firstIssue.tap()
    const tt141 = page.getByTestId('tt-141')
    await expect(tt141).toBeVisible()
    const first141 = tt141.locator('.tt-grid [data-testid="tt-name"]').first()
    await expect(first141, 'the archived issue names a clone').toBeAttached({ timeout: 60_000 })
    const clone141 = (await first141.getAttribute('data-clone')) ?? ''
    expect(clone141, 'the archived issue name names a clone').toMatch(/^\d+$/)
    await tapNameAndClose(page, await scrollNameToMiddle(first141), clone141, 'the tap on the first name of the archived issue')
  })

  test('UI-972: a retired clone\'s name on the news page opens his Almanac page, and Back returns to the page written whole, at the same line', async ({ page }) => {
    test.setTimeout(600_000)
    const saves = await seasonSaves()
    await resumeSave(page, saves.draft)
    // finish the youth draft so Home shows the new season's first issue, whose retirements name the retired clones
    for (let n = 0; n < 60; n++) {
      await homeAfter(page, 60_000)
      const auto = page.getByTestId('btn-auto-youth')
      if (await auto.isVisible()) {
        await auto.tap()
        continue
      }
      if (await goKey(page, 'advance-window-day').isVisible()) break
      await answerDecisions(page)
      if (await goKey(page, 'continue').isVisible()) await goKey(page, 'continue').tap()
    }
    await expect(goKey(page, 'advance-window-day'), 'the new season opens on summer day 1').toBeVisible({ timeout: 60_000 })

    const tt100 = page.getByTestId('tt-100')
    await expect(tt100.locator('.sr-only p[data-row^="hl:retired"]').first(), 'the new season issue names retired clones').toBeAttached({ timeout: 120_000 })
    await expect(tt100.locator('.tt-wait'), 'the news page is written whole').toHaveCount(0, { timeout: 120_000 })

    const target = await page.evaluate(() => {
      const term = document.querySelector<HTMLElement>('[data-testid="tt-100"]')
      if (!term) return null
      const ps = [...term.querySelectorAll<HTMLElement>('.sr-only p')]
      const rows = [...term.querySelectorAll<HTMLElement>('.tt-grid .tt-row-line')]
      for (let i = 0; i < ps.length && i < rows.length; i++) {
        const key = ps[i].getAttribute('data-row') ?? ''
        if (!key.startsWith('hl:retired')) continue
        const span = rows[i].querySelector<HTMLElement>('[data-testid="tt-name"][data-clone]')
        if (!span) continue
        return { index: i, key, clone: span.getAttribute('data-clone') ?? '' }
      }
      return null
    })
    expect(target, 'the retirements section names a retired clone').not.toBeNull()
    if (!target) throw new Error('no retired clone in the news page')
    const retiredName = tt100.locator('.tt-grid .tt-row-line').nth(target.index).locator(`[data-testid="tt-name"][data-clone="${target.clone}"]`).first()
    await expect(retiredName, `the retirements section names clone ${target.clone}`).toBeAttached()
    const point = await scrollNameToMiddle(retiredName)
    const scrollBefore = await pageScroll(page)
    await page.touchscreen.tap(point.x, point.y)
    await expect(page.getByTestId('screen-almanac-clone'), 'the retired clone\'s name opens his Almanac page').toBeVisible({ timeout: 60_000 })
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await expect(tt100, 'the news page is back').toBeVisible()
    await expect(tt100.locator('.tt-grid .tt-row-line').first(), 'the news page rows are drawn').toBeAttached()
    const waiting = await tt100.locator('.tt-wait').count()
    expect(waiting, 'no row of the news page waits when Back returns to it').toBe(0)
    await expect.poll(async () => Math.abs((await pageScroll(page)) - scrollBefore), { message: 'the page stays at the same scroll after Back', timeout: 5_000 }).toBeLessThanOrEqual(2)
  })
})
