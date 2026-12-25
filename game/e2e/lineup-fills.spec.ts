// UI-2800…UI-2803; WM-24: the Home's panel "Changes to your eleven" lists each place the user's lineup fill gave when a starter
// left the club, was injured or was suspended until the next league matchday is played; the Squad pitch marks no taker.
// lineup-fills.ts plays a career of seed e2e-1 without the AI harness and saves it as the game does at two points: a matchday with
// a fill in the newspaper with both names (UI-2800, UI-2801, UI-2802), and the first matchday with no fill in the newspaper or the
// lineup (UI-2803). The spec places both saves on the device of an Android phone (360×780, DPR 3, touch), resumes them from Start
// and checks the Home and the Squad at the phone and the MatePad in landscape (1200×673). `G280_RED=1` marks UI-2800, UI-2801 and
// UI-2802 as expected to fail, for the run on main's code; UI-2803 asserts an absence main's code already satisfies.
// `G280_SHOTS=<folder>` saves the Home's panel as `lineup-fills-home-<phone|landscape>.png` and the Squad's pitch as
// `lineup-fills-pitch-<phone|landscape>.png` there, scrolled into view.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, bootReady, expectFits, playMatchday } from './flow.ts'
import { lineupFills, type FillLine, type LineupFills } from './lineup-fills.ts'
import { place, type Saved } from './season-saves.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const RED = process.env.G280_RED === '1'
const SHOTS = process.env.G280_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const
/** A copy key the app has not yet added. */
const text = (k: string) => (en as Record<string, string>)[k]

/** One line of the Home's panel, checked field by field against the recorded line. */
async function expectFillLine(li: Locator, l: FillLine, tag: string): Promise<void> {
  await expect.soft(li, `${tag}: the line`).toBeVisible()
  await expect.soft(li, `${tag}: data-reason`).toHaveAttribute('data-reason', l.reason)
  await expect.soft(li, `${tag}: data-out`).toHaveAttribute('data-out', String(l.outId))
  await expect.soft(li, `${tag}: data-in`).toHaveAttribute('data-in', String(l.inId))
  const outKey = li.locator(`[data-testid="btn-decision-card"][data-clone="${l.outId}"]`)
  const inKey = li.locator(`[data-testid="btn-decision-card"][data-clone="${l.inId}"]`)
  await expect.soft(outKey, `${tag}: the starter's key`).toBeVisible()
  await expect.soft(inKey, `${tag}: the taker's key`).toBeVisible()
  const outText = ((await outKey.allTextContents())[0] ?? '').trim()
  const inText = ((await inKey.allTextContents())[0] ?? '').trim()
  expect.soft(outText, `${tag}: the starter's name`).not.toBe('')
  expect.soft(inText, `${tag}: the taker's name`).not.toBe('')
  const template = text(`home.fills.${l.reason}`) ?? ''
  expect.soft(template, `${tag}: the reason's text`).not.toBe('')
  await expect.soft(li, `${tag}: the line's text`).toHaveText(template.replace('{in}', inText).replace('{out}', outText))
}

const pairsOf = (lines: readonly FillLine[]): string[] => lines.map((l) => `${l.outId}:${l.inId}`)

/** The panel's lines as data-out/data-in pairs, in the list's order. */
async function pagePairs(p: Page): Promise<string[]> {
  return p.getByTestId('lineup-fill').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-out')}:${e.getAttribute('data-in')}`))
}

test.describe('the Home says who took an injured, suspended or departed starter\'s place, and the Squad pitch marks nobody', () => {
  // each row resumes its own save, so a failing row leaves the others to run (a new worker places the saves again)
  let p: Page
  let career: LineupFills

  /** Loads the Start screen and resumes the save, waiting for its Home and its newspaper. */
  async function resume(careerId: string, restore?: Saved): Promise<void> {
    await p.goto('/')
    await bootReady(p)
    if (restore) {
      await place(p, restore)
      await p.reload()
      await bootReady(p)
    }
    await p.getByTestId(`btn-resume-${careerId}`).tap()
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    await expect(p.getByTestId('home-news')).toHaveAttribute('data-issue', /\S+/, { timeout: 120_000 })
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(900_000)
    career = await lineupFills()
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await p.goto('/')
    await bootReady(p)
    await place(p, career.none)
    await place(p, career.fills)
    await p.reload()
    await bootReady(p)
  })
  test.afterAll(async () => { await p.context().close() })
  // UI-2803 asserts an absence, which main's code, with no panel or mark at all, already satisfies
  test.beforeEach(() => { test.fail(RED && !test.info().title.startsWith('UI-2803'), 'red on main\'s code') })

  test('UI-2800: the Home holds the panel "Changes to your eleven" with one line per fill in the list\'s order, each naming the taker and the starter who opens his card, whole inside its column, on the phone and the MatePad', async () => {
    test.setTimeout(300_000)
    const lines = career.fills.lines
    expect(lines.length, 'a lineup fill in the fills save').toBeGreaterThan(0)
    await resume(career.fills.careerId, career.fills)
    for (const s of SIZES) {
      await resize(p, s.size)
      const panel = p.getByTestId('lineup-fills')
      await expect(panel, `${s.tag}: the panel`).toBeVisible()
      await expect.soft(panel.locator('h2'), `${s.tag}: the title`).toHaveText(text('home.fills.title'))
      const items = panel.getByTestId('lineup-fill')
      await expect.soft(items, `${s.tag}: one line per fill`).toHaveCount(lines.length)
      for (let i = 0; i < lines.length; i++) await expectFillLine(items.nth(i), lines[i], `${s.tag}, line ${i}`)
      await expectFits(p, '[data-testid="lineup-fills"]')
      if (SHOTS) {
        await panel.evaluate((el) => el.scrollIntoView({ block: 'start' }))
        await p.screenshot({ path: `${SHOTS}/lineup-fills-home-${s.tag}.png` })
      }
    }
    await resize(p, PHONE.viewport)
    const first = lines[0]
    const li = p.getByTestId('lineup-fills').getByTestId('lineup-fill').first()
    for (const id of [first.inId, first.outId]) {
      await li.locator(`[data-testid="btn-decision-card"][data-clone="${id}"]`).tap()
      const card = p.getByTestId('dialog-card')
      await expect(card).toBeVisible()
      await expect.soft(card).toHaveAttribute('data-clone', String(id))
      await p.getByTestId('btn-card-close').tap()
      await expect(p.getByTestId('dialog-card')).toHaveCount(0)
    }
  })

  test('UI-2801: the Home lists the recorded fills until the next matchday is played, then only the fills of the matchday after it, and no panel when there are none', async () => {
    test.setTimeout(300_000)
    const recorded = new Set(pairsOf(career.fills.lines))
    const want = pairsOf(career.fills.after)
    await resize(p, PHONE.viewport)
    await resume(career.fills.careerId, career.fills)
    await expect.poll(() => pagePairs(p), { message: 'the recorded lines before the matchday', timeout: 60_000 }).toEqual(pairsOf(career.fills.lines))
    await answerDecisions(p)
    await playMatchday(p)
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await expect.poll(async () => {
      const issue = (await p.getByTestId('home-news').getAttribute('data-issue')) ?? ''
      if (issue === '') return false
      if (want.length === 0 && (await p.getByTestId('lineup-fills').count()) !== 0) return false
      return JSON.stringify(await pagePairs(p)) === JSON.stringify(want)
    }, { message: 'the lineup fills after the matchday', timeout: 120_000 }).toBe(true)
    const shown = await pagePairs(p)
    expect(shown.filter((x) => recorded.has(x)), 'no recorded line is listed after its matchday').toEqual([])
  })

  test('UI-2802: the Squad pitch shows each recorded taker in his slot with no mark on his shirt, on the phone and the MatePad', async () => {
    test.setTimeout(300_000)
    const takers = [...new Set(career.fills.lines.map((l) => l.inId))].map(String)
    await resize(p, PHONE.viewport)
    await resume(career.fills.careerId, career.fills)
    await p.getByTestId('tab-squad').tap()
    const lineup = p.getByTestId('lineup')
    await expect(lineup, 'the lineup').toBeVisible()
    await expect(lineup, 'the lineup ready').toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    for (const s of SIZES) {
      await resize(p, s.size)
      const pitch = p.getByTestId('pitch')
      await expect(pitch, `${s.tag}: the pitch`).toBeVisible()
      for (const id of takers) {
        await expect.soft(pitch.locator(`[data-testid^="slot-"][data-clone="${id}"]`), `${s.tag}: the taker ${id}'s slot`).toHaveCount(1)
      }
      await expect.soft(pitch.getByTestId('slot-filled'), `${s.tag}: no mark`).toHaveCount(0)
      if (SHOTS) {
        await pitch.evaluate((el) => el.scrollIntoView({ block: 'start' }))
        await p.screenshot({ path: `${SHOTS}/lineup-fills-pitch-${s.tag}.png` })
      }
    }
  })

  test('UI-2803: with no lineup fill the Home holds no panel and the Squad pitch holds no mark', async () => {
    test.setTimeout(300_000)
    await resize(p, PHONE.viewport)
    await resume(career.none.careerId)
    await expect(p.getByTestId('lineup-fills')).toHaveCount(0)
    await p.getByTestId('tab-squad').tap()
    await expect(p.getByTestId('lineup')).toBeVisible()
    await expect(p.getByTestId('lineup')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    await expect(p.getByTestId('pitch')).toBeVisible()
    await expect(p.getByTestId('pitch').getByTestId('slot-filled')).toHaveCount(0)
  })
})
