// (specs/game-ui-start.tsv UI-2970, UI-2971, UI-2972, UI-2973): Start and Home's head on the phone (360×780, DPR 3) and on the
// MatePad in landscape (1200×673). UI-2970 checks a saved career's row: its text is not a key, Delete, Export and Continue stand on
// one line, under the text on the phone and beside it on the MatePad, and Continue opens the career on Home; UI-2971 Home's Careers
// key and the head's one line; UI-2972 the empty Start's about line, its one key and the notice over the footer; UI-2973 New
// career's accent plate and own focus rim. `G286G_SHOTS=<folder>` saves the screenshots there as `<name>-<size>.png`; otherwise
// none are taken.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { applyCommand } from '../../packages/engine/src/index.ts'
import { careerOn } from './boards-saves.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady } from './flow.ts'
import { place, save, type Saved } from './season-saves.ts'

const SHOTS = process.env.G286G_SHOTS
const SIZES = [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE]] as const
const CAREER_ID = 'career-2970'
const ACCENT = 'rgb(255, 174, 46)'
const OWN = 'rgb(47, 232, 242)'
const START_ABOUT = 'A football manager whose players are clones of football’s legends.'

/** A career on seed e2e-1, its draft auto-completed and saved as the game saves it. */
async function play(): Promise<Saved> {
  const { s, start, fingerprint } = careerOn('e2e-1')
  const r = applyCommand(s, { type: 'auto-complete-draft' })
  if (!r.ok) throw new Error(`auto-complete-draft rejected: ${r.rejection.code}`)
  return save(s, CAREER_ID, start, fingerprint)
}

let careerSave: Promise<Saved> | null = null
/** The cached career save, played once a run. */
const savedCareer = (): Promise<Saved> => (careerSave ??= play())

/** A new device with the cached career placed on it, Start showing its row. */
async function startWithCareer(page: Page): Promise<void> {
  const saved = await savedCareer()
  await page.goto('/')
  await bootReady(page)
  await place(page, saved)
  await page.reload()
  await bootReady(page)
  await expect(page.getByTestId(`career-row-${CAREER_ID}`)).toBeVisible({ timeout: 60_000 })
}

/** A key's plate colour, read from its::before pseudo-element. */
const plate = (el: Locator): Promise<string> => el.evaluate((node) => getComputedStyle(node, '::before').backgroundColor)

/** An element's box in viewport coordinates, with its vertical centre. */
async function box(el: Locator): Promise<{ top: number; bottom: number; left: number; right: number; height: number; centre: number }> {
  const b = await el.boundingBox()
  if (!b) throw new Error('element has no box')
  return { top: b.y, bottom: b.y + b.height, left: b.x, right: b.x + b.width, height: b.height, centre: b.y + b.height / 2 }
}

/** with G286G_SHOTS set, the page saved there as `<name>-<size>.png`; otherwise nothing. */
async function shot(page: Page, name: string, size: string): Promise<void> {
  if (!SHOTS) return
  fs.mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: path.join(SHOTS, `${name}-${size}.png`) })
}

/** New career's plate and focus, as the intro leaves it, after a tap on empty space and after Tab. */
async function expectNewCareerFocus(page: Page, tag: string, withCareer: boolean): Promise<void> {
  const newCareer = page.getByTestId('btn-new-career')
  await expect(newCareer).toBeFocused()
  expect(await plate(newCareer)).toBe(ACCENT)
  const focused = await newCareer.evaluate((el) => ({
    focusVisible: el.matches(':focus-visible'),
    rim: getComputedStyle(el).backgroundColor,
    top: getComputedStyle(el, '::before').top,
  }))
  if (focused.focusVisible) {
    expect(focused.rim, 'the focus rim is own').toBe(OWN)
    expect(focused.top, 'the focus rim lifts the plate 3 px').toBe('3px')
  }

  await page.touchscreen.tap(4, 4)
  expect(await newCareer.evaluate((el) => document.activeElement === el), 'the tap leaves New career').toBe(false)
  expect(await plate(newCareer)).toBe(ACCENT)

  for (let i = 0; i < 12 && !(await newCareer.evaluate((el) => document.activeElement === el)); i++) {
    await page.keyboard.press('Tab')
  }
  await expect(newCareer).toBeFocused()
  expect(await newCareer.evaluate((el) => el.matches(':focus-visible')), 'Tab focuses New career visibly').toBe(true)
  expect(await plate(newCareer)).toBe(ACCENT)
  const afterTab = await newCareer.evaluate((el) => ({
    rim: getComputedStyle(el).backgroundColor,
    top: getComputedStyle(el, '::before').top,
  }))
  expect(afterTab.rim, 'the focus rim is own').toBe(OWN)
  expect(afterTab.top, 'the focus rim lifts the plate 3 px').toBe('3px')
  await shot(page, withCareer ? 'start-focus-career' : 'start-focus', tag)
}

for (const [tag, device] of SIZES) {
  test.describe(tag, () => {
    test.use(device)

    test(`UI-2970: a saved career's row holds its text outside any key, with Delete, Export and Continue on one line (${tag})`, async ({ page }) => {
      test.setTimeout(120_000)
      await startWithCareer(page)
      const row = page.getByTestId(`career-row-${CAREER_ID}`)
      await expect(row).toBeVisible()

      const texts = ['career-coach', 'career-club', 'career-phase', 'career-date', `career-bank-${CAREER_ID}`]
      for (const tid of texts) await expect(row.getByTestId(tid)).toBeVisible()
      const inButton = await row.evaluate((el, id) => {
        const ids = ['career-coach', 'career-club', 'career-phase', 'career-date', `career-bank-${id}`]
        return ids.filter((tid) => el.querySelector(`[data-testid="${tid}"]`)?.closest('button') != null)
      }, CAREER_ID)
      expect(inButton, 'no career text is inside a key').toEqual([])

      const del = row.getByTestId(`btn-delete-${CAREER_ID}`)
      const exp = row.getByTestId(`btn-export-${CAREER_ID}`)
      const cont = row.getByTestId(`btn-resume-${CAREER_ID}`)
      await expect(del).toBeVisible()
      await expect(exp).toBeVisible()
      await expect(cont).toBeVisible()
      await expect(del).toHaveClass(/(^|\s)btn(\s|$)/)
      await expect(del).not.toHaveClass(/(^|\s)btn-primary(\s|$)/)
      await expect(exp).toHaveClass(/(^|\s)btn(\s|$)/)
      await expect(exp).not.toHaveClass(/(^|\s)btn-primary(\s|$)/)
      await expect(cont).toHaveClass(/(^|\s)btn(\s|$)/)
      await expect(cont).toHaveClass(/(^|\s)btn-primary(\s|$)/)
      expect(((await cont.textContent()) ?? '').trim(), 'Continue\'s visible text').toBe('Continue')

      const coach = ((await row.getByTestId('career-coach').textContent()) ?? '').trim()
      const club = ((await row.getByTestId('career-club').textContent()) ?? '').trim()
      await expect(cont).toHaveAttribute('aria-label', `Continue the career of ${coach} at ${club}`)

      const textBox = await box(row.getByTestId(`career-text-${CAREER_ID}`))
      const delBox = await box(del)
      const expBox = await box(exp)
      const contBox = await box(cont)
      const width = page.viewportSize()!.width
      if (width <= 480) {
        expect(delBox.top, 'Delete stands under the row text').toBeGreaterThanOrEqual(textBox.bottom - 0.5)
        expect(expBox.top, 'Export stands under the row text').toBeGreaterThanOrEqual(textBox.bottom - 0.5)
        expect(contBox.top, 'Continue stands under the row text').toBeGreaterThanOrEqual(textBox.bottom - 0.5)
      } else {
        expect(delBox.left, 'Delete stands beside the row text').toBeGreaterThanOrEqual(textBox.right - 0.5)
        expect(expBox.left, 'Export stands beside the row text').toBeGreaterThanOrEqual(textBox.right - 0.5)
        expect(contBox.left, 'Continue stands beside the row text').toBeGreaterThanOrEqual(textBox.right - 0.5)
      }
      expect(Math.abs(delBox.centre - expBox.centre), 'Delete and Export stand on one line').toBeLessThanOrEqual(2)
      expect(Math.abs(delBox.centre - contBox.centre), 'Delete and Continue stand on one line').toBeLessThanOrEqual(2)
      expect(delBox.right, 'Delete stands left of Export').toBeLessThanOrEqual(expBox.left)
      expect(expBox.right, 'Export stands left of Continue').toBeLessThanOrEqual(contBox.left)
      expect(delBox.height, 'Delete is 44 px high').toBeGreaterThanOrEqual(44)
      expect(expBox.height, 'Export is 44 px high').toBeGreaterThanOrEqual(44)
      expect(contBox.height, 'Continue is 44 px high').toBeGreaterThanOrEqual(44)
      for (const [name, b] of [['Delete', delBox], ['Export', expBox], ['Continue', contBox]] as const) {
        expect(b.left, `${name} inside the viewport`).toBeGreaterThanOrEqual(0)
        expect(b.right, `${name} inside the viewport`).toBeLessThanOrEqual(width + 0.5)
      }
      expect(await plate(cont), 'Continue wears the accent plate').toBe(ACCENT)
      expect(await plate(del), 'Delete does not wear the accent plate').not.toBe(ACCENT)
      await shot(page, 'start-career', tag)

      await del.tap()
      const dialog = page.getByTestId('dialog-delete-career')
      await expect(dialog).toBeVisible()
      await expect(page.getByTestId('delete-career-text')).toContainText(club)
      await shot(page, 'start-delete', tag)
      await page.getByTestId('btn-delete-career-cancel').tap()
      await expect(dialog).toHaveCount(0)
      await expect(row).toBeVisible()

      await cont.tap()
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    })

    test(`UI-2971: Home's head key reads Careers and leads back to Start, and the head's title and keys stand on one line (${tag})`, async ({ page }) => {
      test.setTimeout(120_000)
      await startWithCareer(page)
      await page.getByTestId(`btn-resume-${CAREER_ID}`).tap()
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })

      const head = page.locator('header.screen-head')
      await expect(head).toBeVisible()
      const key = head.getByTestId('btn-to-start')
      await expect(key).toBeVisible()
      expect(((await key.textContent()) ?? '').trim(), 'the key reads Careers').toBe('Careers')
      await expect(key).toHaveAttribute('title', 'Save the career and go back to the list of careers')
      const starts = await head.locator('button').evaluateAll((els) => els
        .map((e) => (e.textContent ?? '').trim())
        .filter((text) => text.toLowerCase() === 'start'))
      expect(starts, 'no key of the head reads Start').toEqual([])

      const parts = await head.locator('h1, button').evaluateAll((els) => els.map((e) => {
        const r = e.getBoundingClientRect()
        return { tag: e.tagName, text: (e.textContent ?? '').trim().slice(0, 40), centre: r.top + r.height / 2, height: r.height, left: r.left, right: r.right }
      }))
      const title = parts.find((p) => p.tag === 'H1')
      expect(title, 'the head has its title').toBeTruthy()
      const width = page.viewportSize()!.width
      for (const part of parts) {
        expect(Math.abs(part.centre - title!.centre), `the head's ${part.tag} "${part.text}" stands on the title's line`).toBeLessThanOrEqual(2)
        if (part.tag === 'BUTTON') expect(part.height, `the head's key "${part.text}" is one line high`).toBeLessThanOrEqual(50)
        expect(part.left, `${part.tag} "${part.text}" inside the viewport`).toBeGreaterThanOrEqual(0)
        expect(part.right, `${part.tag} "${part.text}" inside the viewport`).toBeLessThanOrEqual(width + 0.5)
      }
      // the name switch shows its two arrows whole beside its label, in both of its states, and each label stays inside its key
      const names = head.getByTestId('btn-name-switch')
      for (let flip = 0; flip < 2; flip++) {
        const icon = (await names.locator('[data-icon="switch"]').boundingBox())!
        const plate = (await names.boundingBox())!
        expect(icon.width, 'the switch symbol keeps its 16 px').toBeCloseTo(16, 0)
        expect(icon.x, 'the switch symbol starts inside its key').toBeGreaterThanOrEqual(plate.x + 6)
        const spill = await head.locator('button').evaluateAll((els) => els.filter((e) => {
          const range = document.createRange()
          range.selectNodeContents(e)
          const text = range.getBoundingClientRect(), box = e.getBoundingClientRect()
          return text.left < box.left + 6 || text.right > box.right - 6
        }).map((e) => e.textContent))
        expect(spill, 'keys whose content leaves the plate').toEqual([])
        await shot(page, `home-head-${flip}`, tag)
        await names.tap()
        await page.waitForTimeout(700)
      }
      await shot(page, 'home-head', tag)

      await key.tap()
      await expect(page.getByTestId('screen-start')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId(`career-row-${CAREER_ID}`)).toBeVisible({ timeout: 60_000 })
    })

    test(`UI-2972: the empty Start reads its about line above New career, with the consent dialog centred and the footer in place (${tag})`, async ({ page }) => {
      // the notice's own test starts from an empty device, not the suite's declined one
      await page.addInitScript(() => localStorage.removeItem('fr-notice'))
      await page.goto('/')
      await bootReady(page)
      await expect(page.getByTestId('screen-start')).toBeVisible()

      const about = page.getByTestId('start-about')
      await expect(about).toHaveText(START_ABOUT)
      const wordmark = page.locator('[data-testid="screen-start"] h1 img')
      const newCareer = page.getByTestId('btn-new-career')
      const wordmarkBox = await box(wordmark)
      const aboutBox = await box(about)
      const newBox = await box(newCareer)
      expect(aboutBox.top, 'the about line stands under the wordmark').toBeGreaterThanOrEqual(wordmarkBox.bottom - 0.5)
      expect(aboutBox.bottom, 'the about line stands above New career').toBeLessThanOrEqual(newBox.top + 0.5)

      await expect(page.getByTestId('careers-list')).toHaveCount(0)
      await expect(page.getByText('No career is saved')).toHaveCount(0)
      const primaries = page.locator('[data-testid="screen-start"] main .btn-primary')
      await expect(primaries).toHaveCount(1)
      await expect(primaries.first()).toBeVisible()

      const notice = page.getByTestId('notice')
      await expect(notice).toBeVisible()
      await expect(page.getByTestId('notice-title')).toHaveText('Football Reborn uses cookies')
      await expect(page.getByTestId('switch-notice-analytics')).toHaveAttribute('aria-checked', 'true')
      await expect(page.getByTestId('btn-notice-accept')).toHaveText('Accept')
      const rect = (selector: string) => page.locator(selector).evaluate((el) => {
        const r = el.getBoundingClientRect()
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }
      })
      const footer = await rect('[data-testid="start-footer"]')
      const plate = await rect('[data-testid="notice"]')
      const view = page.viewportSize()!
      expect(footer.left, 'the footer inside the viewport').toBeGreaterThanOrEqual(0)
      expect(footer.right, 'the footer inside the viewport').toBeLessThanOrEqual(view.width + 0.5)
      expect(footer.top, 'the footer inside the viewport').toBeGreaterThanOrEqual(0)
      expect(footer.bottom, 'the footer inside the viewport').toBeLessThanOrEqual(view.height + 0.5)
      expect(Math.abs((plate.left + plate.width / 2) - view.width / 2), 'the dialog is centred across').toBeLessThanOrEqual(2)
      expect(Math.abs((plate.top + plate.height / 2) - view.height / 2), 'the dialog is centred down').toBeLessThanOrEqual(2)
      await shot(page, 'start-empty-notice', tag)

      await page.getByTestId('btn-notice-accept').tap()
      await expect(notice).toHaveCount(0)
      const footerAfter = await rect('[data-testid="start-footer"]')
      expect(footerAfter.bottom, 'All does not move the footer').toBe(footer.bottom)
      expect(footerAfter.top, 'All does not move the footer').toBe(footer.top)
      for (const id of ['start-publisher', 'start-version', 'link-privacy', 'link-cookies', 'link-licences']) {
        await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 })
      }
      expect(Math.abs(footerAfter.bottom - (view.height - 16)), `the footer's bottom ${footerAfter.bottom} against ${view.height - 16}`).toBeLessThanOrEqual(1)
      await shot(page, 'start-empty', tag)
    })

    for (const withCareer of [false, true]) {
      test(`UI-2973: New career keeps its accent plate and shows its own focus rim ${withCareer ? 'with one career' : 'with no career'} (${tag})`, async ({ page }) => {
        test.setTimeout(120_000)
        if (withCareer) await startWithCareer(page)
        else {
          await page.goto('/')
          await bootReady(page)
          await expect(page.getByTestId('screen-start')).toBeVisible()
        }
        await expectNewCareerFocus(page, tag, withCareer)
      })
    }
  })
}
