// The parts of the user's club he may leave to his manager (WM-257; specs/game-ui-manager.tsv UI-660…UI-666): the lineup's switch
// in Squad's Auto-pick sheet, the captains' and takers' under Set pieces and the tactics' on Tactics, each sending `delegate`;
// while one is on, its line and the manager's choice on screen, after a matchday too; a control of that part asks before acting,
// and Take it back turns the switch off and keeps his choice; the switches survive a save and a resume; the screens at the phone
// and the MatePad in landscape. One career on seed e2e-1 on the phone (360×780, DPR 3, an Android touch device). `G155_RED=1` marks
// every row as expected to fail, for the run on main's code. `G155_SHOTS=<folder>` saves the screens there.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady, homeOnSeed, openOwnSquad, simulateToMatchday } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const RED = process.env.G155_RED === '1'
const SHOTS = process.env.G155_SHOTS
const SIZES = [{ tag: 'phone', size: PHONE.viewport }, { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport }] as const
const PARTS = ['lineup', 'captains', 'tactics'] as const
type Part = typeof PARTS[number]
const SLIDERS = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle'] as const
const KINDS = ['penalty', 'freeKick', 'corner'] as const

interface Box { x: number; y: number; width: number; height: number }
const box = async (l: Locator): Promise<Box> => (await l.boundingBox())!
const bottom = (b: Box) => b.y + b.height

const switchOf = (p: Page, part: Part) => p.getByTestId(`switch-delegate-${part}`)
const lineOf = (p: Page, part: Part) => p.getByTestId(`delegated-${part}`)
const dialog = (p: Page) => p.getByTestId('dialog-take-back')

async function settled(p: Page): Promise<void> {
  await expect(p.getByTestId('lineup')).toHaveAttribute('data-busy', 'false')
}
async function openTactics(p: Page): Promise<void> {
  if (!(await p.getByTestId('screen-tactics').isVisible())) await p.getByTestId('tab-tactics').tap()
  await expect(p.getByTestId('tactics')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
}
async function openSheet(p: Page): Promise<Locator> {
  await p.getByTestId('btn-auto-open').tap()
  const sheet = p.getByTestId('auto-sheet')
  await expect(sheet).toBeVisible()
  return sheet
}
async function closeSheet(p: Page): Promise<void> {
  await p.getByTestId('btn-auto-cancel').tap()
  await expect(p.getByTestId('auto-sheet')).toHaveCount(0)
}
/** The clones on the pitch by slot index, the bench in its order and the formation: the lineup the screen shows. */
async function lineupShown(p: Page): Promise<{ formation: string; starters: number[]; bench: number[] }> {
  await settled(p)
  const starters = await p.locator('.lineup-pitch .pitch-slot').evaluateAll((els) => els
    .map((e) => [Number(e.getAttribute('data-testid')!.slice(5)), Number(e.getAttribute('data-clone'))] as const)
    .sort((a, b) => a[0] - b[0]).map(([, c]) => c))
  const bench = await p.locator('[data-testid="lineup-list"] li[data-section="bench"] [data-testid^="pick-"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone'))))
  return { formation: (await p.locator('.lineup-pitch [data-testid="pitch"]').getAttribute('data-formation'))!, starters, bench }
}
const listed = (p: Page, id: string) => p.locator(`[data-testid^="${id}-"][data-clone]`).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone'))))
async function setPiecesShown(p: Page): Promise<{ captains: number[]; takers: Record<string, number[]> }> {
  await expect(p.getByTestId('set-pieces')).toBeVisible()
  const takers: Record<string, number[]> = {}
  for (const k of KINDS) takers[k] = await listed(p, `taker-${k}`)
  return { captains: await listed(p, 'captain'), takers }
}
const slidersShown = async (p: Page): Promise<number[]> => Promise.all(SLIDERS.map(async (k) => Number(await p.getByTestId(`slider-${k}`).getAttribute('data-value'))))

/** What the career's save on the device holds of the user's club: its lineup, takers, sliders and the world's switches. */
interface Saved { matchday: number; lineup: { formation: string; starters: number[]; bench?: number[]; captains?: number[] }; takers: Record<string, number[]>; tactics: Record<string, number>; delegation: Record<string, boolean> | null }
async function saved(p: Page): Promise<Saved> {
  return p.evaluate(() => new Promise<Saved>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction(['careers', 'snapshots']), careers = tx.objectStore('careers').getAll()
      tx.oncomplete = () => {
        const pointer = (careers.result as { current: string; meta: { matchday: number } }[])[0]
        const read = db.transaction('snapshots').objectStore('snapshots').get(pointer.current)
        read.onerror = () => reject(read.error)
        read.onsuccess = async () => {
          const bytes = (read.result as { bytes: Uint8Array }).bytes
          const text = await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
          const world = (JSON.parse(text) as { world: { userClubId: number; delegation?: Record<string, boolean>; clubs: Record<number, Saved & { lineup: Saved['lineup'] }> } }).world
          const club = world.clubs[world.userClubId]
          db.close()
          resolve({ matchday: pointer.meta.matchday, lineup: club.lineup, takers: club.takers, tactics: club.tactics, delegation: world.delegation ?? null })
        }
      }
    }
  }))
}

/** The page reloaded with the leave dialog accepted, on Start once the careers are listed. */
async function reloadToStart(p: Page): Promise<void> {
  const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
  p.on('dialog', accept)
  await p.reload()
  p.off('dialog', accept)
  await bootReady(p)
  await expect(p.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
}

/** A switch at 44 px each way at least, its sentence shown whole beside it, nothing past the screen's right edge. */
async function switchFits(p: Page, part: Part, where: string): Promise<void> {
  const row = p.getByTestId(`delegate-${part}`)
  await expect(row, `${where}: the ${part} switch`).toBeVisible()
  await expect(row.locator('.delegate-switch-label')).toHaveText(en[`delegation.switch.${part}`])
  const key = await box(switchOf(p, part))
  expect.soft(Math.min(key.width, key.height), `${where}: the ${part} switch's touch area`).toBeGreaterThanOrEqual(44)
  const fit = await row.locator('.delegate-switch-label').evaluate((el) => [el.scrollWidth, el.clientWidth, el.getBoundingClientRect().right, document.documentElement.clientWidth])
  expect.soft(fit[0] <= fit[1] + 1 && fit[2] <= fit[3] + 0.5, `${where}: the ${part} switch's sentence whole (${fit.join(' ')})`).toBe(true)
  expect.soft(bottom(key) <= bottom(await box(row)) + 0.5 && key.x + key.width <= fit[3] + 0.5, `${where}: the ${part} switch inside its row and the screen`).toBe(true)
}
async function lineFits(p: Page, part: Part, where: string): Promise<void> {
  await expect(lineOf(p, part), `${where}: the ${part} line`).toBeVisible()
  await expect(lineOf(p, part), `${where}: the ${part} line`).toHaveText(en[`delegation.line.${part}`])
  const fit = await lineOf(p, part).evaluate((el) => [el.scrollWidth, el.clientWidth, el.getBoundingClientRect().right, document.documentElement.clientWidth])
  expect.soft(fit[0] <= fit[1] + 1 && fit[2] <= fit[3] + 0.5, `${where}: the ${part} line whole (${fit.join(' ')})`).toBe(true)
}
const noSideways = async (p: Page, where: string) =>
  expect.soft(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${where}: nothing scrolls sideways`).toBeLessThanOrEqual(0)

/** The take-back question of `part` open: its title, its sentence and its two keys, Take it back the rightmost. */
async function asks(p: Page, part: Part, where: string): Promise<void> {
  const d = dialog(p)
  await expect(d, `${where}: the question`).toBeVisible()
  await expect(d.locator('h2')).toHaveText(en[`delegation.take-back.${part}`])
  await expect(d.getByTestId('take-back-text')).toHaveText(en['delegation.take-back-text'])
  await expect(d.getByTestId('btn-take-back-confirm')).toHaveText(en['delegation.take-back'], { ignoreCase: true })
  await expect(d.getByTestId('btn-take-back-cancel')).toHaveText(en['app.cancel'], { ignoreCase: true })
  const [cancel, take] = [await box(d.getByTestId('btn-take-back-cancel')), await box(d.getByTestId('btn-take-back-confirm'))]
  expect.soft(take.x, `${where}: Take it back right of Cancel`).toBeGreaterThan(cancel.x)
}
async function cancelled(p: Page): Promise<void> {
  await dialog(p).getByTestId('btn-take-back-cancel').tap()
  await expect(dialog(p)).toHaveCount(0)
}

test.describe('The user leaves the lineup, the captains and takers and the tactics to his manager, and takes them back', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await homeOnSeed(p, SEED)
    // on main's code a control the rows look for is missing: each row then fails at its own first look, and the serial rows go on
    if (RED) p.setDefaultTimeout(15_000)
  })
  test.afterAll(async () => { await p.context().close() })
  test.beforeEach(async () => {
    test.fail(RED, 'red on main\'s code')
    // on main's code a row stops where its control is missing, perhaps with Auto-pick's sheet open or on Start: the next row starts
    // with the sheet closed and the career resumed
    if (RED && await p.getByTestId('auto-sheet').count()) await closeSheet(p)
    if (RED && await p.getByTestId('careers-list').count()) {
      await p.locator('[data-testid^="btn-resume-"]').first().tap()
      await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    }
  })

  test('UI-660: the Auto-pick sheet holds the lineup\'s switch, off at New Career; on, it sends delegate and Squad shows the manager\'s lineup at once and its line; a second tap turns it off with no question', async () => {
    test.setTimeout(180_000)
    await openOwnSquad(p)
    await expect(lineOf(p, 'lineup')).toHaveCount(0)
    // the user's lineup, one no manager picks: an outfielder from the stands in goal
    const keeper = Number(await p.getByTestId('slot-0').getAttribute('data-clone'))
    const outfielder = p.locator('[data-testid="lineup-list"] li[data-section="stands"] [data-testid^="pick-"]:not([data-role="P"]):not([disabled])').first()
    await expect(outfielder).toBeVisible({ timeout: 5_000 })
    const field = Number(await outfielder.getAttribute('data-clone'))
    await p.getByTestId(`pick-${keeper}`).tap()
    await expect(p.getByTestId(`pick-${keeper}`)).toHaveAttribute('aria-pressed', 'true')
    await p.getByTestId(`pick-${field}`).tap()
    await expect(p.getByTestId('slot-0')).toHaveAttribute('data-clone', String(field))
    await settled(p)
    await expect(p.getByTestId('tactics-unsaved')).toHaveCount(0)
    const sheet = await openSheet(p)
    await expect(sheet.getByTestId('delegate-lineup')).toBeVisible()
    await expect(switchOf(p, 'lineup')).toHaveAttribute('aria-checked', 'false')
    await expect(switchOf(p, 'lineup')).toHaveText(en['delegation.off'], { ignoreCase: true })
    await switchOf(p, 'lineup').tap()
    await expect(switchOf(p, 'lineup')).toHaveAttribute('aria-checked', 'true')
    await expect(switchOf(p, 'lineup')).toHaveText(en['delegation.on'], { ignoreCase: true })
    await expect(sheet, 'the sheet stays open').toBeVisible()
    await closeSheet(p)
    await settled(p)
    await expect(lineOf(p, 'lineup')).toHaveText(en['delegation.line.lineup'])
    await expect(p.getByTestId('swap-hint'), 'a tap asks to take the lineup back, so the hint names no swap').toHaveText(en['lineup.swap-hint-delegated'])
    // the manager's eleven: a goalkeeper in goal, the outfielder out of it
    const inGoal = await p.getByTestId('slot-0').getAttribute('data-clone')
    expect(Number(inGoal)).not.toBe(field)
    await expect(p.getByTestId(`pick-${inGoal}`)).toHaveAttribute('data-role', 'P')
    // off with no question, the manager's eleven kept; then on again for the rows that follow
    const his = await lineupShown(p)
    await openSheet(p)
    await switchOf(p, 'lineup').tap()
    await expect(switchOf(p, 'lineup')).toHaveAttribute('aria-checked', 'false')
    await expect(dialog(p)).toHaveCount(0)
    await closeSheet(p)
    await expect(lineOf(p, 'lineup')).toHaveCount(0)
    await expect(p.getByTestId('swap-hint')).toHaveText(en['lineup.swap-hint'])
    expect(await lineupShown(p)).toEqual(his)
    await openSheet(p)
    await switchOf(p, 'lineup').tap()
    await expect(switchOf(p, 'lineup')).toHaveAttribute('aria-checked', 'true')
    await closeSheet(p)
    await expect(lineOf(p, 'lineup')).toBeVisible()
  })

  test('UI-661: Set pieces holds the captains\' and takers\' switch under its heading, off at New Career; on, it sends delegate, its line shows and the takers are the manager\'s at once', async () => {
    test.setTimeout(120_000)
    await openOwnSquad(p)
    const block = p.getByTestId('set-pieces')
    await expect(block.getByTestId('delegate-captains')).toBeVisible()
    await expect(switchOf(p, 'captains')).toHaveAttribute('aria-checked', 'false')
    await expect(lineOf(p, 'captains')).toHaveCount(0)
    // the user's takers, a list no manager makes: the goalkeeper first at penalties (WM-173 lists outfield starters alone)
    const keeper = Number(await p.getByTestId('slot-0').getAttribute('data-clone'))
    await p.getByTestId('taker-penalty-0').tap()
    await p.getByTestId(`cand-${keeper}`).tap()
    await expect(p.getByTestId('slot-sheet')).toHaveCount(0)
    await expect(p.getByTestId('taker-penalty-0')).toHaveAttribute('data-clone', String(keeper))
    // with the lineup the manager's, the captains are still the user's: the third put first, the first taking his place
    const [c0, c1, c2] = await listed(p, 'captain')
    await p.getByTestId('captain-0').tap()
    await expect(dialog(p)).toHaveCount(0)
    await p.getByTestId(`cand-${c2}`).tap()
    await expect.poll(() => listed(p, 'captain')).toEqual([c2, c1, c0])
    await settled(p)
    await expect(p.locator('[data-testid^="msg-rejection-"]')).toHaveCount(0)
    await switchOf(p, 'captains').tap()
    await expect(switchOf(p, 'captains')).toHaveAttribute('aria-checked', 'true')
    await expect(dialog(p)).toHaveCount(0)
    await expect(lineOf(p, 'captains')).toHaveText(en['delegation.line.captains'])
    await settled(p)
    await expect.poll(async () => (await setPiecesShown(p)).takers.penalty).not.toContain(keeper)
    const shown = await setPiecesShown(p)
    expect(shown.captains).toHaveLength(3)
    for (const k of KINDS) { expect(shown.takers[k], k).toHaveLength(3); expect(shown.takers[k], k).not.toContain(keeper) }
  })

  test('UI-662: Tactics holds the tactics\' switch, off at New Career; on, it sends delegate, its line shows and the formation and sliders are the manager\'s at once', async () => {
    test.setTimeout(120_000)
    await openTactics(p)
    await expect(p.getByTestId('tactics-delegation').getByTestId('delegate-tactics')).toBeVisible()
    await expect(switchOf(p, 'tactics')).toHaveAttribute('aria-checked', 'false')
    await expect(lineOf(p, 'tactics')).toHaveCount(0)
    // the user's tactics, ones no manager picks: a formation he does not know and every slider at 1
    const other = (await p.getByTestId('select-formation').locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value))).filter(Boolean)[0]
    await p.getByTestId('select-formation').selectOption(other)
    await expect(p.getByTestId('formations')).toHaveAttribute('data-formation', other)
    for (const k of SLIDERS) {
      await p.getByTestId(`btn-slider-${k}-1`).tap()
      await expect(p.getByTestId(`slider-${k}`)).toHaveAttribute('data-value', '1')
    }
    await switchOf(p, 'tactics').tap()
    await expect(switchOf(p, 'tactics')).toHaveAttribute('aria-checked', 'true')
    await expect(dialog(p)).toHaveCount(0)
    await expect(lineOf(p, 'tactics')).toHaveText(en['delegation.line.tactics'])
    // a formation he knows, on its key, and his sliders
    await expect(p.getByTestId('select-formation')).toHaveValue('')
    await expect(p.locator('[data-testid^="btn-formation-"][aria-pressed="true"]')).toHaveCount(1)
    await expect.poll(() => slidersShown(p)).not.toEqual([1, 1, 1, 1, 1])
  })

  test('UI-663: with the three switches on, the window days to matchday 1 and matchday 1 played, Squad and Tactics show their lines and what the career\'s save holds: the manager\'s eleven, bench, captains, takers, formation and sliders', async () => {
    test.setTimeout(900_000)
    await openOwnSquad(p)
    await expect(lineOf(p, 'lineup')).toBeVisible()
    await expect(lineOf(p, 'captains')).toBeVisible()
    await simulateToMatchday(p, 2)
    await expect.poll(async () => (await saved(p)).matchday, { timeout: 60_000 }).toBeGreaterThanOrEqual(1)
    const save = await saved(p)
    expect(save.delegation).toEqual({ lineup: true, captains: true, tactics: true })
    await openOwnSquad(p)
    await expect(lineOf(p, 'lineup')).toHaveText(en['delegation.line.lineup'])
    await expect(lineOf(p, 'captains')).toHaveText(en['delegation.line.captains'])
    expect(await lineupShown(p)).toEqual({ formation: save.lineup.formation, starters: save.lineup.starters, bench: save.lineup.bench ?? [] })
    expect(await setPiecesShown(p)).toEqual({ captains: save.lineup.captains ?? [], takers: { penalty: save.takers.penalty, freeKick: save.takers.freeKick, corner: save.takers.corner } })
    await openTactics(p)
    await expect(lineOf(p, 'tactics')).toHaveText(en['delegation.line.tactics'])
    await expect(p.getByTestId('formations')).toHaveAttribute('data-formation', save.lineup.formation)
    expect(await slidersShown(p)).toEqual(SLIDERS.map((k) => save.tactics[k]))
  })

  test('UI-666: at the phone and the MatePad in landscape the three switches are 44 px keys with their whole sentence, the lines whole, nothing sideways, Squad\'s Auto-pick key and Tactics\' pitch above the tab bar on the tablet, and the question within the screen', async () => {
    test.setTimeout(240_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openOwnSquad(p)
      await p.evaluate(() => window.scrollTo(0, 0))
      await lineFits(p, 'lineup', s.tag)
      await noSideways(p, s.tag)
      if (s.tag === 'landscape') {
        const tabs = await box(p.getByTestId('tab-squad').locator('xpath=ancestor::*[contains(@class,"foot-bar")][1]'))
        expect.soft(bottom(await box(p.getByTestId('btn-auto-open'))), `${s.tag}: the Auto-pick key above the tab bar`).toBeLessThanOrEqual(tabs.y + 0.5)
        const line = await box(lineOf(p, 'lineup')), list = await box(p.getByTestId('lineup-list')), pitch = await box(p.locator('.lineup-pitch'))
        expect.soft(bottom(line), `${s.tag}: the line over the list`).toBeLessThanOrEqual(list.y + 0.5)
        expect.soft(line.x + line.width, `${s.tag}: the line left of the pitch`).toBeLessThanOrEqual(pitch.x + 0.5)
      } else {
        const line = await box(lineOf(p, 'lineup')), pitch = await box(p.locator('.lineup-pitch [data-testid="pitch"]'))
        expect.soft(bottom(line), `${s.tag}: the line over the pitch`).toBeLessThanOrEqual(pitch.y + 0.5)
      }
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/squad-${s.tag}.png` })
      const sheet = await openSheet(p)
      await switchFits(p, 'lineup', s.tag)
      const [sw, panel] = [await box(switchOf(p, 'lineup')), await box(sheet)]
      expect.soft(bottom(sw), `${s.tag}: the switch inside the sheet`).toBeLessThanOrEqual(bottom(panel) + 0.5)
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/sheet-${s.tag}.png` })
      await closeSheet(p)
      await p.getByTestId('set-pieces').scrollIntoViewIfNeeded()
      await switchFits(p, 'captains', s.tag)
      await lineFits(p, 'captains', s.tag)
      if (SHOTS) await p.getByTestId('set-pieces').screenshot({ path: `${SHOTS}/set-pieces-${s.tag}.png` })
      await openTactics(p)
      await p.evaluate(() => { window.scrollTo(0, 0); for (const e of document.querySelectorAll('*')) if (e.scrollTop) e.scrollTop = 0 })
      await switchFits(p, 'tactics', s.tag)
      await lineFits(p, 'tactics', s.tag)
      await noSideways(p, s.tag)
      if (s.tag === 'landscape') {
        const tabs = await box(p.getByTestId('tab-tactics').locator('xpath=ancestor::*[contains(@class,"foot-bar")][1]'))
        expect.soft(bottom(await box(p.getByTestId('pitch'))), `${s.tag}: Tactics' pitch above the tab bar`).toBeLessThanOrEqual(tabs.y + 0.5)
        expect.soft((await box(p.getByTestId('sliders'))).y, `${s.tag}: the sliders start above the tab bar`).toBeLessThan(tabs.y)
      }
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/tactics-${s.tag}.png` })
      await p.getByTestId(`btn-slider-${SLIDERS[0]}-${(await slidersShown(p))[0] === 1 ? 2 : 1}`).tap()
      await asks(p, 'tactics', s.tag)
      const d = await box(dialog(p)), vw = s.size.width, vh = s.size.height
      expect.soft(d.x >= -0.5 && d.y >= -0.5 && d.x + d.width <= vw + 0.5 && bottom(d) <= vh + 0.5, `${s.tag}: the question within the screen`).toBe(true)
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/take-back-${s.tag}.png` })
      await cancelled(p)
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-665: the career saved with the three switches on, the page reloaded and the career resumed: each switch reads on and each line shows', async () => {
    test.setTimeout(180_000)
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await p.getByTestId('btn-to-start').tap()
    await expect(p.locator('[data-testid^="career-row-"]')).toHaveCount(1, { timeout: 30_000 })
    expect((await saved(p)).delegation).toEqual({ lineup: true, captains: true, tactics: true })
    await reloadToStart(p)
    await p.locator('[data-testid^="btn-resume-"]').first().tap()
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await openOwnSquad(p)
    await expect(lineOf(p, 'lineup')).toBeVisible()
    await expect(lineOf(p, 'captains')).toBeVisible()
    await expect(switchOf(p, 'captains')).toHaveAttribute('aria-checked', 'true')
    await openSheet(p)
    await expect(switchOf(p, 'lineup')).toHaveAttribute('aria-checked', 'true')
    await closeSheet(p)
    await openTactics(p)
    await expect(lineOf(p, 'tactics')).toBeVisible()
    await expect(switchOf(p, 'tactics')).toHaveAttribute('aria-checked', 'true')
  })

  test('UI-664: while a part is the manager\'s, a touch on any of its controls asks "Take back …?" and Cancel changes nothing; Take it back turns its switch off, keeps his choice on screen, and the control then acts', async () => {
    test.setTimeout(240_000)
    // the lineup: a starter, a slot, a bench place, a clone in the stands; the Auto-pick sheet's policies ask nothing and Pick now closes the sheet
    await openOwnSquad(p)
    const before = await lineupShown(p)
    const row = (section: string) => p.locator(`[data-testid="lineup-list"] li[data-section="${section}"] [data-testid^="pick-"]:not([disabled])`).first()
    for (const [what, control] of [['a starter', row('starter')], ['slot 3', p.getByTestId('slot-3')], ['a bench place', row('bench')], ['a clone in the stands', row('stands')]] as const) {
      await control.tap()
      await asks(p, 'lineup', what)
      await cancelled(p)
      await expect(p.locator('[data-testid^="pick-"][aria-pressed="true"], .pitch-slot[aria-pressed="true"]'), `${what}: nobody selected`).toHaveCount(0)
    }
    const sheet = await openSheet(p)
    await expect(sheet.getByTestId('btn-auto-now')).toBeEnabled()
    for (const policy of ['best', 'balanced'] as const) {
      await sheet.getByTestId(`auto-policy-${policy}`).tap()
      await expect(sheet.getByTestId(`auto-policy-${policy}`), `${policy}: the chosen policy`).toHaveAttribute('aria-checked', 'true')
      await expect(dialog(p), `${policy}: no take-back question`).toHaveCount(0)
      await expect(sheet, `${policy}: the sheet still open`).toBeVisible()
      await settled(p)
    }
    await sheet.getByTestId('btn-auto-now').tap()
    await expect(sheet).toHaveCount(0)
    await settled(p)
    expect(await lineupShown(p)).toEqual(before)
    // the captains and takers: a captain's place and a taker's
    const pieces = await setPiecesShown(p)
    for (const id of ['captain-0', 'taker-corner-1']) {
      await p.getByTestId(id).tap()
      await asks(p, 'captains', id)
      await cancelled(p)
      await expect(p.getByTestId('slot-sheet')).toHaveCount(0)
    }
    expect(await setPiecesShown(p)).toEqual(pieces)
    // the tactics: a formation key, the select and a slider's step
    await openTactics(p)
    const formation = (await p.getByTestId('formations').getAttribute('data-formation'))!
    const sliders = await slidersShown(p)
    const otherKey = p.locator('[data-testid^="btn-formation-"][aria-pressed="false"]').first()
    if (await otherKey.count()) { await otherKey.tap(); await asks(p, 'tactics', 'a formation key'); await cancelled(p) }
    const other = (await p.getByTestId('select-formation').locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value))).filter(Boolean)[0]
    await p.getByTestId('select-formation').selectOption(other)
    await asks(p, 'tactics', 'the select')
    await cancelled(p)
    await expect(p.getByTestId('select-formation')).toHaveValue('')
    const step = sliders[0] === 1 ? 2 : 1
    await p.getByTestId(`btn-slider-${SLIDERS[0]}-${step}`).tap()
    await asks(p, 'tactics', 'a slider step')
    await cancelled(p)
    await expect(p.getByTestId('formations')).toHaveAttribute('data-formation', formation)
    expect(await slidersShown(p)).toEqual(sliders)
    // Take it back: the switch off, the line gone, his tactics kept, and the step then acts
    await p.getByTestId(`btn-slider-${SLIDERS[0]}-${step}`).tap()
    await asks(p, 'tactics', 'a slider step')
    await dialog(p).getByTestId('btn-take-back-confirm').tap()
    await expect(dialog(p)).toHaveCount(0)
    await expect(switchOf(p, 'tactics')).toHaveAttribute('aria-checked', 'false')
    await expect(lineOf(p, 'tactics')).toHaveCount(0)
    await expect(p.getByTestId('formations')).toHaveAttribute('data-formation', formation)
    expect(await slidersShown(p)).toEqual(sliders)
    await p.getByTestId(`btn-slider-${SLIDERS[0]}-${step}`).tap()
    await expect(dialog(p)).toHaveCount(0)
    await expect(p.getByTestId(`slider-${SLIDERS[0]}`)).toHaveAttribute('data-value', String(step))
    // the lineup taken back from a starter's row: his eleven kept, and the row then selects
    await openOwnSquad(p)
    await row('starter').tap()
    await asks(p, 'lineup', 'a starter')
    await dialog(p).getByTestId('btn-take-back-confirm').tap()
    await expect(dialog(p)).toHaveCount(0)
    await expect(lineOf(p, 'lineup')).toHaveCount(0)
    expect(await lineupShown(p)).toEqual(before)
    await row('starter').tap()
    await expect(dialog(p)).toHaveCount(0)
    await expect(row('starter')).toHaveAttribute('aria-pressed', 'true')
    await row('starter').tap()
    await openSheet(p)
    await expect(switchOf(p, 'lineup')).toHaveAttribute('aria-checked', 'false')
    await closeSheet(p)
    // the captains and takers taken back from a captain's place: his lists kept, and the place then opens its sheet
    await p.getByTestId('captain-0').tap()
    await asks(p, 'captains', 'captain-0')
    await dialog(p).getByTestId('btn-take-back-confirm').tap()
    await expect(dialog(p)).toHaveCount(0)
    await expect(switchOf(p, 'captains')).toHaveAttribute('aria-checked', 'false')
    await expect(lineOf(p, 'captains')).toHaveCount(0)
    expect(await setPiecesShown(p)).toEqual(pieces)
    await p.getByTestId('captain-0').tap()
    await expect(p.getByTestId('slot-sheet')).toBeVisible()
    await p.getByTestId('btn-sheet-close').tap()
    await expect(p.getByTestId('slot-sheet')).toHaveCount(0)
  })
})
