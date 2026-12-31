// Season end runs on autopilot and the manager's report on Home (specs/game-ui-season.tsv UI-910…UI-914, WM-259). One prepared
// career (game/e2e/prepared-saves.ts) at the phone size on the two-league world: the Simulate to sheet free and held, Season end
// from a waiting bid through the season to the matchday-38 round results and Season complete, the report "While you were away" on
// Home with its keys and card names, the same report after a reload and resume from Start, then Season end from the youth draft
// through season 2, the report's longer Contracts group, and the report gone after Next day in season 3.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, bootReady, goKey, homeAfter, nextWindowDay, offlineGitHub, resumeSave, runStarted, setSimulateSwitches, simulate } from './flow.ts'
import { autopilotSave, type AutopilotSave } from './prepared-saves.ts'
import { newChosenContext } from './context.ts'

// the career is prepared in Node by game/e2e/prepared-saves.ts (a clone of the bench listed at half his value, so that a bid comes
// before the first friendly; twelve contracts that end in season 2, so that its Contracts pass six lines; a board that keeps the
// user), and prepared-saves.ts plays both seasons first and saves the variant whose runs end on matchday 38's results.
const MATCH_MS = 600_000
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

let page: Page
let prepared: AutopilotSave
/** The clone whose bid waited on the summer window of season 1, and his name as Home wrote it. */
let bidClone = ''
let bidName = ''
/** The report lines on Home after season 1, to compare after the reload and in the youth draft. */
let season1Lines: string[] = []

/** A screenshot of the viewport at the phone and at 1200×673, scrolled to `target` when given, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(p: Page, info: TestInfo, name: string, target?: Locator): Promise<void> {
  const save = async (tag: string) => {
    await target?.evaluate((el: HTMLElement) => { el.style.scrollMarginTop = '80px'; el.scrollIntoView({ block: 'start' }); el.style.scrollMarginTop = '' })
    const file = info.outputPath(`${name}-${tag}.png`)
    await p.screenshot({ path: file })
    const dir = process.env.FR_SHOTS
    if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}-${tag}.png`)) }
  }
  await save('phone')
  await p.setViewportSize(MATEPAD_LANDSCAPE.viewport)
  await save('matepad-landscape')
  await p.setViewportSize(PHONE.viewport)
}

/** A decision waiting for the user's answer on a bid for one of his clones. */
const bidWaiting = (p: Page) => p.locator('[data-testid="decision"][data-side="seller"]')

/** Nothing in the Simulate to sheet is cut or wider than the screen. */
async function sheetFits(p: Page): Promise<void> {
  const dialog = p.getByTestId('dialog-simulate')
  await expect(dialog).toBeVisible()
  const fit = await dialog.evaluate((el) => {
    const vw = document.documentElement.clientWidth
    const r = el.getBoundingClientRect()
    const parts = [...el.querySelectorAll('h2, h3, p, button, .delegate-switch-label')].map((k) => {
      const b = k.getBoundingClientRect()
      return { text: (k.textContent ?? '').trim().slice(0, 60), left: b.left, right: b.right, sw: k.scrollWidth, cw: k.clientWidth }
    })
    return { left: r.left, right: r.right, sw: el.scrollWidth, cw: el.clientWidth, vw, docW: document.documentElement.scrollWidth, docCw: document.documentElement.clientWidth, parts }
  })
  expect(fit.docW).toBeLessThanOrEqual(fit.docCw)
  expect(fit.left).toBeGreaterThanOrEqual(-0.5)
  expect(fit.right).toBeLessThanOrEqual(fit.vw + 0.5)
  expect(fit.sw).toBeLessThanOrEqual(fit.cw + 1)
  for (const k of fit.parts) {
    expect(k.left, k.text).toBeGreaterThanOrEqual(-0.5)
    expect(k.right, k.text).toBeLessThanOrEqual(fit.vw + 0.5)
    expect(k.sw, k.text).toBeLessThanOrEqual(k.cw + 1)
  }
}

/** Every key of the report measures at least 44 × 44 px and no line is wider than the panel. */
async function reportFits(p: Page): Promise<void> {
  const panel = p.getByTestId('manager-report')
  await expect(panel).toBeVisible()
  const fit = await panel.evaluate((el) => {
    const pr = el.getBoundingClientRect()
    const vw = document.documentElement.clientWidth
    const keys = [...el.querySelectorAll('button')].map((b) => {
      const r = b.getBoundingClientRect()
      return { text: (b.textContent ?? '').trim().slice(0, 50), w: r.width, h: r.height, left: r.left, right: r.right }
    })
    const lines = [...el.querySelectorAll('[data-testid="report-line"]')].map((l) => {
      const r = l.getBoundingClientRect()
      return { text: (l.textContent ?? '').trim().slice(0, 50), left: r.left, right: r.right, sw: l.scrollWidth, cw: l.clientWidth }
    })
    return { prLeft: pr.left, prRight: pr.right, psw: el.scrollWidth, pcw: el.clientWidth, vw, keys, lines }
  })
  expect(fit.prLeft).toBeGreaterThanOrEqual(-0.5)
  expect(fit.prRight).toBeLessThanOrEqual(fit.vw + 0.5)
  expect(fit.psw).toBeLessThanOrEqual(fit.pcw + 1)
  expect(fit.keys.length).toBeGreaterThan(0)
  for (const k of fit.keys) {
    expect(k.w, k.text).toBeGreaterThanOrEqual(44)
    expect(k.h, k.text).toBeGreaterThanOrEqual(44)
    expect(k.left, k.text).toBeGreaterThanOrEqual(0)
    expect(k.right, k.text).toBeLessThanOrEqual(fit.vw + 0.5)
  }
  for (const l of fit.lines) {
    expect(l.left, l.text).toBeGreaterThanOrEqual(fit.prLeft - 0.5)
    expect(l.right, l.text).toBeLessThanOrEqual(fit.prRight + 0.5)
    expect(l.sw, l.text).toBeLessThanOrEqual(l.cw + 1)
  }
}

/** The report lines as Home renders them now, in order, with their kind, outcome, clone and text. */
async function reportLines(p: Page): Promise<string[]> {
  return p.getByTestId('manager-report').getByTestId('report-line').evaluateAll((els) => els.map((e) =>
    `${e.getAttribute('data-kind')}|${e.getAttribute('data-outcome')}|${e.getAttribute('data-clone')}|${(e.textContent ?? '').trim()}`))
}

interface Pointer { id: string; meta: { season: number; phase: string; matchday: number } }
/** The careers' pointers in the device's store, as careers.spec.ts reads them. */
async function pointers(p: Page): Promise<Pointer[]> {
  return p.evaluate(() => new Promise<Pointer[]>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onupgradeneeded = () => { for (const s of ['snapshots', 'careers', 'counters']) req.result.createObjectStore(s) }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('careers'), store = tx.objectStore('careers')
      const keys = store.getAllKeys(), values = store.getAll()
      tx.oncomplete = () => { db.close(); resolve(keys.result.map((k, i) => ({ id: String(k), meta: (values.result[i] as Pointer).meta }))) }
      tx.onerror = () => reject(tx.error)
    }
  }))
}

test.describe('Season end runs on autopilot and Home lists what the manager decided', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(1_500_000)
    const save = await autopilotSave()
    prepared = save
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await offlineGitHub(page)
    await resumeSave(page, save, '/?pace=40')
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-910: with nothing waiting the sheet offers the switches and End of the window and Season end; while a bid waits it opens held with both targets off until Bids and talks is on, and Close leaves the bid and the day as they were', async ({}, info) => {
    test.setTimeout(300_000)
    await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    await expect(page.getByTestId('btn-simulate')).toBeEnabled()
    expect(await page.getByTestId('btn-simulate').getAttribute('data-held')).toBeNull()
    await page.getByTestId('btn-simulate').tap()
    await expect(page.getByTestId('dialog-simulate')).toBeVisible()
    for (const [part, on] of [['lineup', true], ['captains', true], ['tactics', true], ['talks', false]] as const) {
      await expect(page.getByTestId(`switch-simulate-${part}`)).toHaveAttribute('aria-checked', String(on))
    }
    for (const target of ['window-end', 'season-end']) await expect(page.getByTestId(`btn-simulate-${target}`)).toBeEnabled()
    await expect(page.getByTestId('btn-simulate-next-decision')).toHaveCount(0)
    await expect(page.getByTestId('btn-simulate-window-end')).toBeFocused()
    await expect(page.getByTestId('simulate-held')).toHaveCount(0)
    const endLine = page.getByTestId('simulate-line-season-end')
    await expect(endLine).toHaveText(fill(en['simulate.line.season-end'], { what: 'the window’s 21 days left, 38 matchdays and the winter window' }))
    await expect(endLine).not.toContainText('Your manager picks')
    await expect(page.getByTestId('btn-simulate-season-end')).toHaveAttribute('aria-describedby', 'simulate-line-season-end')
    const [endBox, lineBox] = [(await page.getByTestId('btn-simulate-season-end').boundingBox())!, (await endLine.boundingBox())!]
    expect(lineBox.y).toBeGreaterThanOrEqual(endBox.y + endBox.height - 0.5)
    await sheetFits(page)
    await shot(page, info, 'g149-sheet-free')
    await page.setViewportSize(MATEPAD_LANDSCAPE.viewport)
    await sheetFits(page)
    await page.setViewportSize(PHONE.viewport)
    await page.getByTestId('btn-simulate-close').tap()
    await expect(page.getByTestId('dialog-simulate')).toHaveCount(0)

    // the days pass until a bid for one of the user's clones waits
    for (let n = 0; n < 21; n++) {
      await homeAfter(page, 60_000)
      if (await bidWaiting(page).count()) break
      await nextWindowDay(page)
    }
    await homeAfter(page, 60_000)
    const bid = bidWaiting(page).first()
    await expect(bid).toBeVisible()
    bidClone = (await bid.getAttribute('data-clone'))!
    expect(bidClone).toBe(String(prepared.bidClone))
    const nameKey = bid.getByTestId('btn-decision-card').first()
    bidName = (await nameKey.count()) ? (await nameKey.innerText()).trim() : ''
    await expect(goKey(page, 'advance-window-day')).toHaveAttribute('data-hold', 'decisions')
    await expect(page.getByTestId('btn-simulate')).toBeEnabled()
    await expect(page.getByTestId('btn-simulate')).toHaveAttribute('data-held', 'true')
    const day = await page.getByTestId('home-phase').innerText()
    await page.getByTestId('btn-simulate').tap()
    await expect(page.getByTestId('dialog-simulate')).toBeVisible()
    await expect(page.getByTestId('simulate-held')).toHaveText(en['simulate.held'])
    await expect(page.getByTestId('btn-simulate-window-end')).toBeDisabled()
    await expect(page.getByTestId('btn-simulate-season-end')).toBeDisabled()
    await expect(page.getByTestId('switch-simulate-talks')).toBeFocused()
    await expect(page.getByTestId('btn-simulate-next-decision')).toHaveCount(0)
    await setSimulateSwitches(page, { talks: true })
    await expect(page.getByTestId('btn-simulate-window-end')).toBeEnabled()
    await expect(page.getByTestId('btn-simulate-season-end')).toBeEnabled()
    await setSimulateSwitches(page, { talks: false })
    await expect(page.getByTestId('btn-simulate-window-end')).toBeDisabled()
    await expect(page.getByTestId('btn-simulate-season-end')).toBeDisabled()
    await sheetFits(page)
    await shot(page, info, 'g149-sheet-held')
    await page.setViewportSize(MATEPAD_LANDSCAPE.viewport)
    await sheetFits(page)
    await page.setViewportSize(PHONE.viewport)
    await page.getByTestId('btn-simulate-close').tap()
    await expect(page.getByTestId('dialog-simulate')).toHaveCount(0)
    expect(await bidWaiting(page).count()).toBeGreaterThan(0)
    await expect(page.getByTestId('home-phase')).toHaveText(day)
  })

  test('UI-911: all four switches on, Season end from the waiting bid runs to matchday 38\'s round results with no stop on the way, whose Continue opens Season complete; back on Home the panel says the matches and Sales name a bid for that clone, and no negotiation waits', async () => {
    test.setTimeout(MATCH_MS * 2)
    expect(await bidWaiting(page).count()).toBeGreaterThan(0)
    await simulate(page, 'season-end', { lineup: true, captains: true, tactics: true, talks: true })
    // the run ends on matchday 38's round results
    await expect(page.getByTestId('screen-round-results')).toBeVisible({ timeout: MATCH_MS })
    await expect(page.getByTestId('screen-matchday-result')).toHaveCount(0)
    await expect(page.getByTestId('round-league')).toHaveAttribute('data-matchday', '38')
    // results' Continue opens Season complete
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-season-complete')).toBeVisible()
    await page.getByTestId('btn-season-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('simulate-stop')).toHaveAttribute('data-reason', 'target-reached')
    const panel = page.getByTestId('manager-report')
    await expect(panel).toBeVisible({ timeout: 60_000 })
    await expect(panel).toContainText(en['home.report.title'])
    const matches = page.getByTestId('report-matches')
    await expect(matches).toBeVisible()
    const text = await matches.innerText()
    const count = Number(text.match(/(\d+)/)?.[1] ?? 0)
    expect(count).toBeGreaterThanOrEqual(38)
    expect(text).toBe(fill(en[count === 1 ? 'home.report.matches.one' : 'home.report.matches.other'], { count }))
    // its Sales name a bid for the clone whose bid waited; he can have several bid lines (a no-deal ask, then a sale), one names him
    const salesLine = page.getByTestId('report-group-sales').locator(`[data-testid="report-line"][data-kind="bid"][data-clone="${bidClone}"]`)
    const named = bidName ? salesLine.filter({ hasText: bidName }) : salesLine
    if (await named.count() === 0) {
      const all = page.getByTestId('btn-report-all-sales')
      await expect(all).toBeVisible()
      await all.tap()
      await expect(named.first()).toBeVisible()
      await all.tap()
      await expect(all).toHaveAttribute('aria-expanded', 'false')
    } else {
      await expect(named.first()).toBeVisible()
    }
    // no negotiation waits
    await expect(page.locator('[data-testid="decision"][data-kind="negotiation-reply"], [data-testid="decision"][data-kind="bids"]')).toHaveCount(0)
    await expect(page.getByTestId('decisions-block')).toHaveCount(0)
  })

  test('UI-912: a clone\'s name in the panel opens his card and Close gives the focus back to the name; every key is at least 44 × 44 px and no line is wider than the panel, at the phone and at 1200×673', async ({}, info) => {
    test.setTimeout(300_000)
    const panel = page.getByTestId('manager-report')
    await expect(panel).toBeVisible()
    await shot(page, info, 'g149-report-season-1', panel)
    await reportFits(page)
    await page.setViewportSize(MATEPAD_LANDSCAPE.viewport)
    await reportFits(page)
    await page.setViewportSize(PHONE.viewport)
    const name = panel.locator('[data-testid="report-line"] [data-testid="btn-decision-card"]').first()
    await expect(name).toBeVisible()
    const cloneId = (await name.getAttribute('data-clone'))!
    await name.tap()
    await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', cloneId)
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('dialog-card')).toHaveCount(0)
    await expect(name).toBeFocused()
    season1Lines = await reportLines(page)
  })

  test('UI-913: the page reloaded and the career resumed from Start shows the same panel with the same lines', async () => {
    test.setTimeout(300_000)
    await expect.poll(async () => {
      const all = await pointers(page)
      return all.some((x) => x.meta.season === 1 && x.meta.phase === 'season-end')
    }, { timeout: 60_000 }).toBe(true)
    await page.reload()
    await bootReady(page)
    await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
    const resume = page.locator('[data-testid^="btn-resume-"]').first()
    await expect(resume).toBeVisible()
    await resume.tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    await expect(page.getByTestId('manager-report')).toBeVisible({ timeout: 60_000 })
    await expect.poll(async () => reportLines(page), { timeout: 30_000 }).toEqual(season1Lines)
  })

  test('UI-1290: in the season review the sixth tab reads Next season and the Home\'s key Start the next season', async () => {
    const tab = page.getByTestId('tab-continue')
    await expect(tab).toHaveText(en['tab.next-season'])
    await expect(tab).toHaveAttribute('data-action', 'continue')
    const homeKey = goKey(page, 'continue')
    await expect(homeKey).toBeVisible()
    await expect(homeKey).toHaveAttribute('title', en['home.next-season'])
    await expect(homeKey).toHaveAccessibleName(en['tab.next-season'])
    await expect(homeKey).toHaveAccessibleDescription(en['home.next-season'])
  })

  test('UI-914: from the youth draft Season end with all four switches on runs through the picks and season 2 to its round results; the panel\'s Squad names the picks and its longer Contracts shows six and after Show all as many as the key counted; after Next day in season 3 the panel is gone', async ({}, info) => {
    test.setTimeout(MATCH_MS * 3)
    await goKey(page, 'continue').tap()
    await expect(page.getByTestId('home-phase')).toContainText('Season 2', { timeout: 120_000 })
    await expect(page.getByTestId('home-phase')).toContainText(en['phase.youth-draft'])
    // in the youth draft the panel of season 1 still shows
    await expect(page.getByTestId('manager-report')).toBeVisible()
    expect(await reportLines(page)).toEqual(season1Lines)
    await expect(page.locator('[data-testid="decision"][data-kind="youth-pick"]')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('btn-simulate')).toBeEnabled()
    await expect(page.getByTestId('btn-simulate')).toHaveAttribute('data-held', 'true')
    await page.getByTestId('btn-simulate').tap()
    await expect(page.getByTestId('dialog-simulate')).toBeVisible()
    await expect(page.getByTestId('simulate-held')).toHaveText(en['simulate.held'])
    await setSimulateSwitches(page, { lineup: true, captains: true, tactics: true, talks: true })
    await expect(page.getByTestId('btn-simulate-next-window')).toBeEnabled()
    await expect(page.getByTestId('btn-simulate-season-end')).toBeEnabled()
    await expect(page.getByTestId('btn-simulate-next-decision')).toHaveCount(0)
    await page.getByTestId('btn-simulate-season-end').tap()
    await runStarted(page)
    // the run passes the user's picks and season 2 and ends on its round results
    await expect(page.getByTestId('screen-round-results')).toBeVisible({ timeout: MATCH_MS * 2 })
    await expect(page.getByTestId('screen-matchday-result')).toHaveCount(0)
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-season-complete')).toBeVisible()
    await page.getByTestId('btn-season-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('home-phase')).toContainText('Season 2')
    const panel = page.getByTestId('manager-report')
    await expect(panel).toBeVisible({ timeout: 60_000 })
    await shot(page, info, 'g149-report-season-2', panel)
    // the panel's Squad names the prospects picked
    const squad = page.getByTestId('report-group-squad')
    await expect(squad).toBeVisible()
    const youth = squad.locator('[data-testid="report-line"][data-kind="youth"]')
    const youthCount = await youth.count()
    expect(youthCount).toBeGreaterThan(0)
    for (const line of await youth.all()) {
      const text = (await line.innerText()).trim()
      expect(text).toMatch(/^Picked .+ in the youth draft\.$/)
    }
    // its Contracts, longer than 6 lines, shows 6 and after Show all as many as the key counted
    const contracts = page.getByTestId('report-group-contracts')
    const contractLines = contracts.getByTestId('report-line')
    const all = page.getByTestId('btn-report-all-contracts')
    await expect(all).toBeVisible()
    await expect(all).toHaveAttribute('aria-expanded', 'false')
    const label = (await all.innerText()).trim()
    const m = label.match(/^Show all \((\d+)\)$/)
    expect(m, label).not.toBeNull()
    const total = Number(m![1])
    expect(total).toBeGreaterThan(6)
    await expect(contractLines).toHaveCount(6)
    await all.tap()
    await expect(all).toHaveAttribute('aria-expanded', 'true')
    await expect(contractLines).toHaveCount(total)
    await expect(all).toHaveText(en['home.report.fewer'])
    await shot(page, info, 'g149-report-all-contracts', contracts)
    // Continue, the youth draft by Auto-pick and Next day in season 3: the panel is gone
    await goKey(page, 'continue').tap()
    await expect(page.getByTestId('home-phase')).toContainText('Season 3', { timeout: 120_000 })
    for (let n = 0; n < 20; n++) {
      await homeAfter(page, 120_000)
      if (await page.getByTestId('btn-auto-youth').isVisible()) { await page.getByTestId('btn-auto-youth').tap(); continue }
      if (await goKey(page, 'advance-window-day').isVisible()) break
      await answerDecisions(page)
    }
    await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    await nextWindowDay(page)
    await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 2 }), { timeout: 120_000 })
    await expect(page.getByTestId('manager-report')).toHaveCount(0)
  })
})
