// specs/game-ui-deal-sheets.tsv UI-3400…UI-3403: the panel Home shows over the decisions for the user's own talks that ended
// without a deal, and Market › Negotiations › Ended's reason and earlier talks. UI-3400: one refused talk on the phone (360×780)
// and the MatePad in landscape (1200×673) and portrait (789×1084), the line above the decisions, its name following the names
// switch and opening his card, Close and the name 44 px high, nothing cut. UI-3401: on the phone the line stays across two more
// days, a reload and a Simulate to matchday 1, the talk moves to Ended earlier once the window's list drops it, and Close ends the
// panel for good. UI-3402: seven talks end, the five newest stand on Home with a key saying 2 more, which opens Market ›
// Negotiations › Ended listing all seven and the refused one's reason. UI-3403: a career whose device kept no ended talks shows no
// panel. `G320_SHOTS=<folder>` saves `one-<size>.png`, `many-<size>.png` and `ended-<size>.png`; otherwise none.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import type { NegotiationView } from '../../packages/engine/src/index.ts'
import { en } from '../src/i18n/en.ts'
import { cloneNameText, type NameMode } from '../src/i18n/names.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { endedSaves } from './ended-talks-saves.ts'
import { answerDecisions, bootReady, expectFits, flipNames, homeAfter, nextWindowDay, openEnded, savedPhase, simulateToMatchday, resumeSave } from './flow.ts'
import { newChosenContext } from './context.ts'

const SHOTS = process.env.G320_SHOTS
const SIZES = [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE], ['portrait', MATEPAD_PORTRAIT]] as const

const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

/** The clone a talk ended, with his name as the switch shows him. */
function nameOf(talk: NegotiationView) {
  if (!talk.name) throw new Error(`the ended talk ${talk.negotiationId} names no clone`)
  return talk.name
}

/** The clone's main reason in page 100's words. */
function reasonOf(talk: NegotiationView): string {
  if (!talk.refusal) throw new Error(`the refused talk ${talk.negotiationId} gives no reason`)
  return en[`news.answer.refused.${talk.refusal}` as 'news.answer.refused.stay']
}

/** A panel's line: the clone, his club in brackets or `, renewal`, then the end in the Ended list's words. */
function lineOf(talk: NegotiationView, end: string, mode: NameMode = 'clone'): RegExp {
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^${esc(cloneNameText(nameOf(talk), mode))}${talk.kind === 'renewal' ? ', renewal' : ' \\([^()]+\\)'} · ${esc(end)}$`)
}
/** A refused talk's line: a renewal refused for his place says so, every other refusal keeps the buyer's wording. */
const refusalText = (talk: NegotiationView): string =>
  talk.kind === 'renewal' && talk.refusal === 'place' ? en['negotiations.end.renewal-refused-place'] : `he will not join you: ${reasonOf(talk)}`
const refusalLine = (talk: NegotiationView, mode: NameMode = 'clone'): RegExp => lineOf(talk, refusalText(talk), mode)

/** The window day's phase line as Home's facts read it. */
const phaseLine = (phase: string, day: number): string =>
  fill(phase === 'summer-window' ? en['phase.summer-window'] : en['phase.winter-window'], { day })

/** The page reloaded with the leave dialog accepted, on Start once the careers are listed. */
async function reloadToStart(page: Page): Promise<void> {
  const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
  page.on('dialog', accept)
  await page.reload()
  page.off('dialog', accept)
  await bootReady(page)
  await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
}

/** Reloads with the leave dialog accepted and resumes `careerId` from Start. */
async function resumeFromStart(page: Page, careerId: string): Promise<void> {
  await reloadToStart(page)
  await page.getByTestId(`btn-resume-${careerId}`).tap()
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  if (await page.getByTestId('btn-resumed-close').isVisible().catch(() => false)) await page.getByTestId('btn-resumed-close').tap()
}

/** Home with its career read and its issue written. */
async function homeLoaded(page: Page): Promise<void> {
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  await expect(page.getByTestId('home-news')).toHaveAttribute('data-issue', /\S+/, { timeout: 120_000 })
}

/** Home's Next window day, the day's decisions answered the plain way before and after. */
async function nextDay(page: Page): Promise<void> {
  await homeAfter(page, 60_000)
  await answerDecisions(page)
  const before = await page.getByTestId('home-phase').innerText()
  await nextWindowDay(page)
  await expect(page.getByTestId('home-phase')).not.toHaveText(before, { timeout: 60_000 })
  await homeAfter(page, 60_000)
}

/** With G320_SHOTS set, the viewport saved there as `name`; otherwise nothing. */
async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return
  fs.mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: path.join(SHOTS, name) })
}

/** With G320_SHOTS set, the top of Home's viewport saved there as `name`; otherwise nothing. */
async function homeShot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await shot(page, name)
}

for (const [name, device] of SIZES) {
  test(`UI-3400: Home tells a refused bid in an ended-talks panel above the decisions, its name following the switch and opening the card (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(900_000)
    const context = await newChosenContext(browser, { ...device, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    const page = await context.newPage()
    try {
      const one = (await endedSaves()).one
      const talk = one.talks[0]
      expect(talk.end).toBe('refused')
      const cloneId = String(talk.cloneId)
      const cloneText = cloneNameText(nameOf(talk), 'clone')
      const dnaText = cloneNameText(nameOf(talk), 'dna')
      const meta = one.pointer.meta
      const startDay = meta.day
      if (startDay === null) throw new Error('the save is not on a window day')

      await resumeSave(page, one)
      await expect(page.getByTestId('home-phase')).toContainText(phaseLine(meta.phase, startDay))
      await expect(page.getByTestId('ended-talks')).toHaveCount(0)

      await nextWindowDay(page)
      const panel = page.getByTestId('ended-talks')
      await expect(panel).toBeVisible({ timeout: 60_000 })
      await expect(panel.getByTestId('ended-talk')).toHaveCount(1)
      const line = panel.getByTestId('ended-talk').first()
      await expect(line).toHaveAttribute('data-clone', cloneId)
      await expect(line).toHaveAttribute('data-end', 'refused')
      await expect(line).toHaveText(refusalLine(talk))
      await expect(panel.getByTestId('btn-ended-talks-more')).toHaveCount(0)

      // a section of home-first directly before the decisions block, above it when the day has one
      const placement = await panel.evaluate((el) => {
        const first = document.querySelector('[data-testid="home-first"]')
        const block = document.querySelector('[data-testid="decisions-block"]')
        let next = el.nextElementSibling
        while (next?.matches('[role="status"]:empty')) next = next.nextElementSibling // the place where an answer is announced, nothing drawn
        return { inFirst: !!first && first.contains(el), beforeBlock: block === null ? null : next === block }
      })
      expect(placement.inFirst, `${name}: the panel stands inside home-first`).toBe(true)
      if (placement.beforeBlock !== null) expect(placement.beforeBlock, `${name}: the panel stands directly before the decisions block`).toBe(true)
      // both boxes in one reading: the page may still be scrolling
      const boxes = await panel.evaluate((el) => {
        const block = document.querySelector('[data-testid="decisions-block"]')
        return block && { foot: el.getBoundingClientRect().bottom, top: block.getBoundingClientRect().top }
      })
      if (boxes) expect(boxes.foot, `${name}: the panel stands above the decisions block`).toBeLessThanOrEqual(boxes.top + 0.5)
      await expectFits(page, '[data-testid="screen-home"]')
      await homeShot(page, `one-${name}.png`)

      const close = panel.getByTestId('btn-ended-talks-close')
      const nameKey = line.getByTestId('btn-decision-card')
      await expect(nameKey).toHaveText(cloneText)
      for (const [what, key] of [['Close', close], ['the row', line]] as const) {
        const box = await key.boundingBox()
        expect(box, `${name}: ${what} has a box`).toBeTruthy()
        expect(box!.height, `${name}: ${what} is at least 44 px high`).toBeGreaterThanOrEqual(44 - 0.5)
      }

      await flipNames(page)
      await expect(nameKey).toHaveText(dnaText)
      await expect(line).toHaveText(refusalLine(talk, 'dna'))

      // a tap at the row's far end, off the name, opens his card
      const row = (await line.boundingBox())!
      await line.tap({ position: { x: row.width - 6, y: row.height - 6 } })
      const card = page.getByTestId('dialog-card')
      await expect(card).toHaveAttribute('data-clone', cloneId)
      await page.getByTestId('btn-card-close').tap()
      await expect(card).toHaveCount(0)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await expect(panel).toBeVisible()
      await expect(panel.getByTestId('ended-talk')).toHaveCount(1)
    } finally {
      await context.close()
    }
  })
}

test('UI-3401: the ended talk stays through days, a reload and Simulate, lists under Ended earlier once the window drops it, and Close ends it for good (phone)', async ({ browser, baseURL }) => {
  test.setTimeout(1_200_000)
  const context = await newChosenContext(browser, { ...PHONE, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
  const page = await context.newPage()
  try {
    const one = (await endedSaves()).one
    const talk = one.talks[0]
    const cloneId = String(talk.cloneId)
    const meta = one.pointer.meta
    const startDay = meta.day
    if (startDay === null) throw new Error('the save is not on a window day')

    await resumeSave(page, one)
    await nextWindowDay(page)
    const panel = page.getByTestId('ended-talks')
    const line = panel.getByTestId('ended-talk').first()
    await expect(panel).toBeVisible({ timeout: 60_000 })
    await expect(line).toHaveAttribute('data-clone', cloneId)
    await expect(line).toHaveAttribute('data-end', 'refused')

    // two more window days, the decisions answered the plain way
    for (let i = 0; i < 2; i++) {
      await nextDay(page)
      await expect(panel).toBeVisible()
      await expect(panel.getByTestId('ended-talk')).toHaveCount(1)
      await expect(line).toHaveAttribute('data-clone', cloneId)
    }
    await expect.poll(() => savedPhase(page), { timeout: 120_000 }).toBe(`${meta.season}:${meta.phase}:${startDay + 3}`)

    // the page reloaded and the career resumed from its autosave keeps the line
    await resumeFromStart(page, one.careerId)
    await expect(panel).toBeVisible({ timeout: 60_000 })
    await expect(line).toHaveAttribute('data-clone', cloneId)
    await expect(line).toHaveAttribute('data-end', 'refused')

    // Simulate to matchday 1 past the window's end keeps it; the engine no longer lists the talk, so Ended holds it under earlier
    await homeAfter(page, 60_000)
    await answerDecisions(page)
    await simulateToMatchday(page, 1)
    await expect(panel).toBeVisible({ timeout: 60_000 })
    await expect(line).toHaveAttribute('data-clone', cloneId)
    await expect(line).toHaveAttribute('data-end', 'refused')
    await page.getByTestId('tab-market').tap()
    await expect(page.getByTestId('screen-market')).toBeVisible()
    await page.getByTestId('tab-market-negotiations').tap()
    await expect(page.getByTestId('market-negotiations')).toBeVisible()
    await openEnded(page)
    const earlier = page.getByTestId('negotiations-ended-earlier')
    await expect(earlier).toBeVisible()
    await expect(earlier.locator(`[data-testid="negotiation-ended-earlier"][data-clone="${cloneId}"][data-end="refused"]`)).toHaveCount(1)

    // back on Home, Close ends the panel and a reload and resume keep it closed
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(panel).toBeVisible()
    await panel.getByTestId('btn-ended-talks-close').tap()
    await expect(page.getByTestId('ended-talks')).toHaveCount(0)
    await expect.poll(() => savedPhase(page), { timeout: 120_000 }).toMatch(new RegExp(`^${meta.season}:matchday:`))
    await resumeFromStart(page, one.careerId)
    await homeLoaded(page)
    await expect(page.getByTestId('ended-talks')).toHaveCount(0)
    await expect(page.getByTestId('ended-talk')).toHaveCount(0)
  } finally {
    await context.close()
  }
})

for (const [name, device] of SIZES) {
  test(`UI-3402: Home shows the five newest ended talks and a key for the rest, which opens Market › Negotiations › Ended with all seven and the refused one's reason (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(900_000)
    const context = await newChosenContext(browser, { ...device, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    const page = await context.newPage()
    try {
      const many = (await endedSaves()).many
      const expected = [...many.talks].reverse()
      expect(expected[0].kind, 'the newest talk is the renewal').toBe('renewal')

      await resumeSave(page, many)
      await nextWindowDay(page)
      const panel = page.getByTestId('ended-talks')
      await expect(panel).toBeVisible({ timeout: 60_000 })
      const lines = panel.getByTestId('ended-talk')
      await expect(lines).toHaveCount(5)
      const shown = await lines.evaluateAll((els) => els.map((e) => ({ clone: e.getAttribute('data-clone'), end: e.getAttribute('data-end') })))
      expect(shown, `${name}: the five newest talks, newest first`).toEqual(expected.slice(0, 5).map((t) => ({ clone: String(t.cloneId), end: t.end })))
      await expect(lines.first()).toHaveText(lineOf(expected[0], en['negotiations.end.terms']))
      const more = panel.getByTestId('btn-ended-talks-more')
      await expect(more).toBeVisible()
      await expect(more).toHaveAttribute('data-count', '2')
      const at = await panel.evaluate((el) => {
        const textLeft = (e: Element) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().left }
        const rows = [...el.querySelectorAll('[data-testid="ended-talk"]')]
        const texts = rows.map((r) => r.querySelector('p')!.getBoundingClientRect())
        const block = document.querySelector('[data-testid="decisions-block"]')
        return {
          lefts: [...rows.map((r) => textLeft(r.querySelector('[data-testid="btn-decision-card"]')!)), textLeft(el.querySelector('h2')!), textLeft(el.querySelector('[data-testid="btn-ended-talks-more"]')!)],
          gaps: texts.slice(1).map((t, i) => t.top - texts[i]!.bottom),
          heights: rows.map((r) => r.getBoundingClientRect().height),
          lines: texts.map((t) => Math.round(t.height / 20)),
          decision: block && block.getBoundingClientRect().top + scrollY,
          foot: document.querySelector('[data-testid="tab-home"]')!.getBoundingClientRect().top,
        }
      })
      for (const x of at.lefts) expect(Math.abs(x - at.lefts[0]!), `${name}: the names, the title and the key share one left edge: ${at.lefts}`).toBeLessThanOrEqual(0.5)
      for (const g of at.gaps) expect(Math.abs(g - at.gaps[0]!), `${name}: equal gaps between the rows: ${at.gaps}`).toBeLessThanOrEqual(0.5)
      for (const h of at.heights) expect(h, `${name}: a row is 44 px high or more`).toBeGreaterThanOrEqual(43.5)
      for (const l of at.lines) expect(l, `${name}: lines a row takes: ${at.lines}`).toBeLessThanOrEqual(2)
      if (name === 'phone') {
        expect(at.decision, 'the many save has a decision').not.toBeNull()
        expect(at.decision! + 90, 'phone: the first decision shows under the panel').toBeLessThanOrEqual(at.foot)
      }
      await homeShot(page, `many-${name}.png`)

      await more.tap()
      await expect(page.getByTestId('screen-market')).toBeVisible()
      await expect(page.getByTestId('market-negotiations')).toBeVisible()
      await expect(page.getByTestId('btn-negotiations-ended')).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByTestId('negotiations-ended')).toBeVisible()
      for (const talk of many.talks) {
        await expect(page.locator(`[data-testid="negotiation-ended"][data-clone="${talk.cloneId}"]`).first(), `${name}: clone ${talk.cloneId} in Ended`).toBeVisible()
      }
      const refused = many.talks.filter((t) => t.end === 'refused' && t.refusal !== null)
      expect(refused.length, `${name}: a refused talk with its reason`).toBeGreaterThan(0)
      for (const talk of refused) {
        const row = page.locator(`[data-testid="negotiation-ended"][data-clone="${talk.cloneId}"][data-end="refused"]`).first()
        await expect(row).toBeVisible()
        await expect(row.getByTestId('negotiation-end')).toHaveText(refusalText(talk))
      }
      if (SHOTS) {
        await page.getByTestId('negotiations-ended').scrollIntoViewIfNeeded()
        await shot(page, `ended-${name}.png`)
      }
    } finally {
      await context.close()
    }
  })
}

test('UI-3403: a career whose device kept no ended talks starts with no panel, though the day\'s talks ended (phone)', async ({ browser, baseURL }) => {
  test.setTimeout(900_000)
  const context = await newChosenContext(browser, { ...PHONE, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
  const page = await context.newPage()
  try {
    const one = (await endedSaves()).one
    const meta = one.pointer.meta
    const startDay = meta.day
    if (startDay === null) throw new Error('the save is not on a window day')

    await resumeSave(page, one)
    await nextWindowDay(page)
    await expect(page.getByTestId('ended-talks')).toBeVisible({ timeout: 60_000 })
    await expect.poll(() => savedPhase(page), { timeout: 120_000 }).toBe(`${meta.season}:${meta.phase}:${startDay + 1}`)
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage)) if (key.startsWith('fr-ended-talks')) localStorage.removeItem(key)
    })
    await resumeFromStart(page, one.careerId)
    await expect(page.getByTestId('home-phase')).toContainText(phaseLine(meta.phase, startDay + 1))
    await homeLoaded(page)
    await expect(page.getByTestId('ended-talks')).toHaveCount(0)
    await expect(page.getByTestId('ended-talk')).toHaveCount(0)
  } finally {
    await context.close()
  }
})
