// The lineup on Squad and the formation and sliders on Tactics (specs/game-ui.tsv UI-020…UI-027; specs/game-ui-lineup.tsv
// UI-150…UI-152, UI-166, UI-196 and UI-200…UI-202, UI-239): one career on seed e2e-1 at 390×844 reaches Home once, and the rows run
// on it in order. UI-022 compares the pitch after Auto-pick with `replay` of the same commands (game/e2e/replay-lineup.ts); UI-023
// then plays matchdays until a clone of the club is injured. P6 tests time the screens' taps at 4× CPU throttling, at 390 px and at
// the MatePad's landscape width.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { coachKnowing } from './coaches.ts'
import { bootReady, goKey, headTopWhenScrolled, homeSettled, labelsInRows, lineupAutoPick, newCareer, nextWindowDay, playMatchday, resumeSave } from './flow.ts'
import { matchdayOneSave } from './prepared-saves.ts'
import { expectWithinP6, measureTap, throttle, type Timing } from './p6.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const CONTEXT = { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' }
const REPLAY = fileURLToPath(new URL('./replay-lineup.ts', import.meta.url))
const SLIDERS = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality'] as const
const band = (l: number) => (l < 3 ? 'low' : l > 3 ? 'high' : 'mid')
const CATEGORIES = ['technical', 'physical', 'mental', 'tactical', 'goalkeeping'] as const

interface Started { clubId: number; coachId: number; firstName: string }

/** Start → the first coach (or the coach `coachId`) → his first name → Draw all → the suggested club → Start career → Auto-complete
 * → Home. */
async function toHome(page: Page, coachId?: number): Promise<Started> {
  await page.goto(`/?seed=${SEED}`)
  await bootReady(page)
  await newCareer(page)
  const coachRow = coachId === undefined ? page.locator('[data-testid^="row-coach-"]').first() : page.getByTestId(`row-coach-${coachId}`)
  const picked = Number((await coachRow.getAttribute('data-testid'))!.replace('row-coach-', ''))
  await coachRow.tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  const firstName = await page.getByTestId('input-first-name').inputValue()
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  const selected = page.locator('[data-testid^="row-club-"][aria-pressed="true"]')
  await expect(selected).toHaveCount(1)
  const clubId = Number((await selected.getAttribute('data-testid'))!.replace('row-club-', ''))
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  return { clubId, coachId: picked, firstName }
}

const slot = (page: Page, i: number) => page.getByTestId(`slot-${i}`)
/** The clones on the pitch in slot-index order (the pitch draws the attack first). */
const pitchClones = (page: Page) => page.locator('.pitch-slot').evaluateAll((els) => els
  .map((e) => [Number(e.getAttribute('data-testid')!.slice(5)), Number(e.getAttribute('data-clone'))])
  .sort((x, y) => x[0] - y[0]).map((x) => x[1]))
/** The clones of one section of Squad's lineup list, in its order. */
const sectionClones = (page: Page, section: 'starter' | 'bench' | 'stands' | 'unavailable' | 'academy') => page.locator(`[data-section="${section}"] [data-testid^="pick-"]`)
  .evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone'))))
const benchClones = (page: Page) => sectionClones(page, 'bench')
const pick = (page: Page, cloneId: number | string) => page.getByTestId(`pick-${cloneId}`)
const cands = (page: Page) => page.locator('[data-testid^="cand-"][data-level]')

async function openTactics(page: Page) {
  if (!(await page.getByTestId('screen-tactics').isVisible())) await page.getByTestId('tab-tactics').tap()
  await expect(page.getByTestId('tactics')).toHaveAttribute('data-ready', 'true')
}
/** The user's Squad, whose lineup holds the list, the pitch, Auto-pick, the captains and the takers. */
async function openLineup(page: Page) {
  if (!(await page.getByTestId('screen-squad').isVisible())) await page.getByTestId('tab-squad').tap()
  await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('section-stands').locator('[data-testid^="pick-"]').first()).toBeVisible()
}
const formation = (page: Page) => page.getByTestId('pitch').getAttribute('data-formation')
/** Waits until the lineup on the pitch is the saved one: no draft mark and every slot filled. */
async function settled(page: Page) {
  await expect(page.getByTestId('lineup')).toHaveAttribute('data-busy', 'false')
  await expect(page.getByTestId('tactics-unsaved')).toHaveCount(0)
  await expect(slot(page, 10)).toHaveAttribute('data-clone', /^\d+$/)
}
/** Selects clone `a` and then `b` in Squad's list (or `b` a slot of the pitch): the two swap. */
async function swap(page: Page, a: number | string, b: Locator) {
  await pick(page, a).tap()
  await expect(pick(page, a)).toHaveAttribute('aria-pressed', 'true')
  await b.tap()
  await expect(page.locator('[data-testid^="pick-"][aria-pressed="true"]')).toHaveCount(0)
}
/** From Home: window days and matchdays are played one by one until `done` holds or `max` matchdays are played. */
async function playUntil(page: Page, done: () => Promise<boolean>, max: number) {
  for (let played = 0; played < max && !(await done());) {
    await homeSettled(page, 60_000)
    const play = goKey(page, 'play-matchday')
    if (await play.isVisible()) {
      // Play matchday stays on the Home, whose news leads with the result
      await playMatchday(page); played++
    } else await nextWindowDay(page)
    await homeSettled(page, 180_000)
  }
}

let page: Page
let started: Started

test.describe('the lineup on Squad and the style on Tactics, on one career', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser }) => {
    const context = await newChosenContext(browser, CONTEXT)
    page = await context.newPage()
    started = await toHome(page)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-022: a new career starts with a full lineup; Auto-pick Best and Rotation fill it with the engine\'s auto-pick and keep the formation', async () => {
    await openTactics(page)
    await expect(page.getByTestId('pitch')).toBeVisible()
    await openLineup(page)
    const ref = (rotations: boolean[]) => JSON.parse(execFileSync('node', [
      REPLAY, SEED, '0', String(started.clubId), String(started.coachId), started.firstName, ...rotations.map(String),
    ], { encoding: 'utf8' })) as { formation: string; starters: number[]; bench?: number[]; captains?: number[]; clones: number[] }
    // the draft's end left the auto-pick's lineup: eleven, a bench of 7 and 3 captains
    const start = ref([])
    expect(await formation(page)).toBe(start.formation)
    expect(await pitchClones(page)).toEqual(start.starters)
    expect(await benchClones(page)).toEqual(start.bench)
    await expect(page.locator('[data-testid^="captain-"][data-clone]')).toHaveCount(3)
    await lineupAutoPick(page)
    await settled(page)
    const plain = ref([false])
    expect(plain.formation).toBe(start.formation)
    await expect.poll(() => pitchClones(page)).toEqual(plain.starters)
    expect(plain.bench).toHaveLength(7)
    await expect.poll(() => benchClones(page)).toEqual(plain.bench)
    await lineupAutoPick(page, true)
    const rotated = ref([false, true])
    expect(rotated.formation).toBe(start.formation)
    await expect.poll(() => pitchClones(page)).toEqual(rotated.starters)
    await expect.poll(() => benchClones(page)).toEqual(rotated.bench)
    await expect.poll(() => formation(page)).toBe(start.formation)
  })

  test('UI-152: Auto-pick\'s sheet offers the four lineup policies, each with its line, under the Auto-pick line; the captains and the takers are lists of 3 on Squad and not on Tactics; no None or Automatic anywhere', async () => {
    await openLineup(page)
    // the key under the pitch opens a sheet holding the catalogue's lines, each policy's on its option; Cancel closes it
    await page.getByTestId('btn-auto-open').tap()
    const sheet = page.getByTestId('auto-sheet')
    await expect(sheet.getByTestId('auto-pick-line')).toHaveText(en['lineup.auto-line'])
    await expect(sheet.locator('.auto-options').getByRole('radio')).toHaveCount(4)
    for (const policy of ['balanced', 'best', 'turnover', 'youth'] as const) {
      const option = sheet.getByTestId(`auto-policy-${policy}`)
      await expect(option.locator('.auto-option-name')).toHaveText(en[`lineup.policy.${policy}`], { ignoreCase: true })
      await expect(option.getByTestId(`policy-line-${policy}`)).toHaveText(en[`lineup.policy-line.${policy}`])
    }
    await expect(sheet.getByTestId('btn-auto-now')).toHaveText(en['lineup.auto-now'], { ignoreCase: true })
    await page.getByTestId('btn-auto-cancel').tap()
    await expect(sheet).toHaveCount(0)
    for (const id of ['captain', 'taker-penalty', 'taker-freeKick', 'taker-corner']) {
      await expect(page.getByTestId(`list-${id}`).getByRole('button')).toHaveCount(3)
    }
    const eleven = await pitchClones(page)
    const captains = await page.locator('[data-testid^="captain-"][data-clone]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone'))))
    expect(captains.every((c) => eleven.includes(c))).toBe(true)
    await expect(page.getByTestId('lineup')).not.toContainText(/\bNone\b|Automatic|Remove/)
    await expect(page.getByTestId('select-captain')).toHaveCount(0)
    // the captains' sheet lists the eleven only, and offers nothing that empties the place
    await page.getByTestId('captain-0').tap()
    await expect(page.getByTestId('slot-sheet')).toBeVisible()
    await expect(page.getByTestId('slot-sheet')).toHaveAttribute('data-full', 'true')   // the rows past the first view come a task later
    expect((await cands(page).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid')!.slice(5))))).sort()).toEqual([...eleven].sort())
    await expect(page.getByTestId('slot-sheet')).not.toContainText(/\bNone\b|Automatic|Remove/)
    await page.getByTestId('btn-sheet-close').tap()
    await openTactics(page)
    for (const id of ['set-pieces', 'btn-auto-open', 'auto-policy-balanced', 'auto-policy-best', 'auto-policy-turnover', 'auto-policy-youth', 'btn-auto-now', 'lineup-list']) await expect(page.getByTestId(id)).toHaveCount(0)
    await expect(page.getByTestId('sliders')).toBeVisible()
  })

  test('UI-021: Squad lists the starters in slot order with their slot, the bench of 7 and the stands; each row has a card button; no sideways scroll at 360 px', async () => {
    await openLineup(page)
    expect(await sectionClones(page, 'starter')).toEqual(await pitchClones(page))
    for (let i = 0; i < 11; i++) {
      const id = await slot(page, i).getAttribute('data-clone')
      await expect(pick(page, id!).locator('.pick-place [aria-hidden="true"]')).toHaveText((await slot(page, i).getAttribute('data-slot'))!)
      await expect(pick(page, id!).locator('.role-shirt')).toHaveCount(1)
    }
    expect(await benchClones(page)).toHaveLength(7)
    const stands = await sectionClones(page, 'stands')
    expect(stands.length).toBeGreaterThan(0)
    const all = [...await sectionClones(page, 'starter'), ...await benchClones(page), ...stands, ...await sectionClones(page, 'unavailable'), ...await sectionClones(page, 'academy')]
    expect(new Set(all).size).toBe(all.length)
    // the card button opens the clone's card; a row tap only selects
    const free = Number(await page.locator('[data-section="stands"] [data-testid^="pick-"]:not([disabled])').first().getAttribute('data-clone'))
    const card = page.getByTestId(`open-card-${stands[0]}`)
    const box = await card.boundingBox()
    expect(box!.width).toBeGreaterThanOrEqual(44)
    expect(box!.height).toBeGreaterThanOrEqual(44)
    await card.tap()
    await expect(page.getByTestId('card-name')).toBeVisible()
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('dialog-card')).toHaveCount(0)
    await pick(page, free).tap()
    await expect(pick(page, free)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('dialog-card')).toHaveCount(0)
    await pick(page, free).tap()
    await expect(pick(page, free)).toHaveAttribute('aria-pressed', 'false')
    // an injured clone out of the eleven and the bench cannot be selected for a place; an academy clone who is fit can. The injured
    // are the Unavailable section's, and the stands and the academy hold none
    await expect(page.locator('[data-section="stands"], [data-section="academy"]').filter({ has: page.getByTestId('injury-tag') })).toHaveCount(0)
    for (const row of await page.locator('[data-section="unavailable"]').filter({ has: page.getByTestId('injury-tag') }).locator('[data-testid^="pick-"]').all()) await expect(row).toBeDisabled()
    for (const row of await page.locator('[data-section="academy"]').filter({ hasNot: page.getByTestId('injury-tag') }).locator('[data-testid^="pick-"]').all()) await expect(row).toBeEnabled()
    // Squad and Tactics fit a 360 px phone with no sideways scroll, the pitch on top and across the screen
    await page.setViewportSize({ width: 360, height: 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    const [pitchBox, listBox] = [await page.getByTestId('pitch').boundingBox(), await page.getByTestId('lineup-list').boundingBox()]
    expect(pitchBox!.y).toBeLessThan(listBox!.y)
    expect(pitchBox!.width).toBeGreaterThan(pitchBox!.height)
    await openTactics(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    const select = await page.getByTestId('select-formation').boundingBox()
    expect(select!.height).toBeLessThan(60)
    await page.setViewportSize({ width: 390, height: 844 })
  })

  test('UI-151: each slot on Squad shows the RoleShirt of the role it stands in and no level number; the key names the shirts in words', async () => {
    await openLineup(page)
    for (let i = 0; i < 11; i++) {
      const s = slot(page, i)
      await expect(s.locator('.role-shirt')).toHaveCount(1)
      expect(await s.getAttribute('aria-label')).not.toMatch(/level|of 4/i)
      expect(await s.innerText()).not.toMatch(/of 4|level/i)
      // the shirt's label is the word of the band its colour shows
      const band = Number((await s.locator('.role-shirt polygon').getAttribute('class'))!.replace('role-shirt-', ''))
      await expect(s.locator('.role-shirt')).toHaveAttribute('aria-label', en[`lineup.fit.${band}` as 'lineup.fit.1'])
    }
    const key = page.getByTestId('shirt-key')
    for (const k of ['lineup.fit.4', 'lineup.fit.3', 'lineup.fit.2', 'lineup.fit.1'] as const) await expect(key).toContainText(en[k])
    await expect(key).toContainText(/Natural[\s\S]*Accomplished[\s\S]*Competent[\s\S]*Awkward/)
    for (const l of [4, 3, 2, 1]) await expect(key.locator(`[data-level="${l}"] .role-shirt-${l}`)).toHaveCount(1)
    await expect(key).not.toContainText(/\d/)
  })

  test('UI-025: the pitch and every row of the lineup list show the clone\'s condition', async () => {
    await page.setViewportSize({ width: 1200, height: 790 })   // the tablet's width: the pitch's slots carry the bar
    await openLineup(page)
    for (let i = 0; i < 11; i++) {
      const bar = slot(page, i).getByTestId('condition')
      const v = Number(await bar.getAttribute('data-value'))
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(100)
      await expect(bar).toContainText(String(v))
    }
    for (const row of await page.locator('[data-testid^="pick-"]').all()) await expect(row.getByTestId('condition')).toHaveAttribute('data-value', /^\d+$/)
    await page.setViewportSize({ width: 390, height: 844 })
  })

  test('UI-196: every row of the lineup list shows the clone\'s five values as on his card, the goalkeeping value dimmed for an outfielder; the values stand in columns under their heads\' labels, inside the row, under the name on the phone\'s widths and on the name\'s line from the list\'s one-line width, with no sideways scroll at 390, 312 and 1200 px', async () => {
    test.setTimeout(120_000)
    await openLineup(page)
    const rows = await page.locator('[data-section] [data-testid^="pick-"]').all()
    expect(rows.length).toBeGreaterThan(18)
    for (const row of rows) {
      const id = await row.getAttribute('data-clone')
      const cells = row.locator('[data-testid^="row-cat-"]')
      expect(await cells.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(CATEGORIES.map((c) => `row-cat-${c}`))
      const stars = await cells.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-stars'))))
      // the goalkeeping value dimmed for an outfielder, as on Squad's list (P3: five values, no aggregate)
      const dimmed = await row.getByTestId('row-cat-goalkeeping').evaluate((e) => e.classList.contains('text-muted'))
      expect(dimmed).toBe((await row.getAttribute('data-role')) !== 'P')
      // each value alone in its cell, its label in the head over it (the draft's table)
      for (const c of CATEGORIES) await expect(row.getByTestId(`row-cat-${c}`)).toHaveText(/^\d\.\d$/)
      // the card of the clone shows the same five values
      await page.getByTestId(`open-card-${id}`).tap()
      await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', id!)
      await expect(page.getByTestId('card-cat-goalkeeping')).toBeVisible()
      const card = await Promise.all(CATEGORIES.map(async (c) => Number(await page.getByTestId(`card-cat-${c}`).getAttribute('data-stars'))))
      expect(stars, `clone ${id}`).toEqual(card)
      await page.getByTestId('btn-card-close').tap()
      await expect(page.getByTestId('dialog-card')).toHaveCount(0)
    }
    for (const [width, height] of [[390, 844], [312, 675], [1200, 790]]) {
      await page.setViewportSize({ width, height })
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} px`).toBeLessThanOrEqual(width)
      const geo = await page.locator('[data-section] .pick-select').evaluateAll((btns) => btns.map((b) => {
        const box = (e: Element) => e.getBoundingClientRect()
        const cells = [...b.querySelectorAll('[data-testid^="row-cat-"]')].map(box)
        return { row: box(b), name: box(b.querySelector('.dt-name')!), cells: cells.map((c) => ({ top: c.top, right: c.right, mid: c.left + c.width / 2 })) }
      }))
      // a head a section on the same tracks; the stands' carries the sort keys
      const head = page.getByTestId('lineup-head-stands')
      await expect(head).toHaveText(new RegExp(CATEGORIES.map((c) => en[`cat.short.${c}` as 'cat.short.technical']).join('')))
      // numbers right-aligned under right-aligned labels; from the list's one-line width (the MatePad) the values on the name's
      // line
      const labels = await Promise.all(CATEGORIES.map(async (c) => { const b = (await head.getByTestId(`sort-${c}`).locator('[data-col]').boundingBox())!; return b.x + b.width }))
      const oneLine = await page.getByTestId('lineup-list').evaluate((el) => el.getBoundingClientRect().width >= parseFloat(getComputedStyle(el).getPropertyValue('--dt-one-line')))
      for (const g of geo) {
        // the values under the name and inside the row: no name wraps into them and none sticks out of the row
        for (const [k, c] of g.cells.entries()) {
          if (oneLine) expect(c.top, `${width} px: on the name's line`).toBeLessThan(g.name.bottom)
          else expect(c.top).toBeGreaterThanOrEqual(g.name.bottom - 1)
          expect(c.right).toBeLessThanOrEqual(g.row.right)
          expect(Math.abs(c.right - labels[k]), `${width} px: ${CATEGORIES[k]} under its label`).toBeLessThan(3)
        }
      }
      // fixed cells: each category's value at the same x in every row of the list
      for (let k = 0; k < 5; k++) expect(new Set(geo.map((g) => Math.round(g.cells[k].mid))).size, `${width} px, ${CATEGORIES[k]}`).toBe(1)
    }
    await page.setViewportSize({ width: 390, height: 844 })
  })

  test('UI-201: the user\'s Squad holds the lineup and no list of all his clones, with no role filter, position filter or sort of one; another club\'s Squad keeps its list', async () => {
    await openLineup(page)
    const screen = page.getByTestId('screen-squad')
    for (const id of ['squad-list', 'squad-count', 'select-sort', 'select-position', 'btn-role-all', 'btn-sort-dir']) await expect(screen.getByTestId(id)).toHaveCount(0)
    await expect(screen.getByRole('heading', { name: 'All clones' })).toHaveCount(0)
    await expect(page.getByTestId('section-academy')).toBeVisible()
    // the stands and the academy keep an order of their own: a tap on a key of the lineup's head sorts them on the position, the
    // name, the age or a category (the select went with its orders by condition and the economic figures; the stands' own head)
    await expect(page.getByTestId('lineup-sort')).toHaveCount(0)
    const stands = page.getByTestId('lineup-head-stands')
    const orders = await stands.locator('[data-testid^="sort-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice(5)))
    expect(orders).toEqual(['name', 'position', 'age', ...CATEGORIES])
    await stands.getByTestId('sort-age').tap()
    for (const section of ['stands', 'academy'] as const) {
      await expect.poll(async () => {
        const ages = await page.locator(`[data-section="${section}"] [data-testid^="pick-"]`).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-age'))))
        return ages.length > 0 && ages.every((a, i) => i === 0 || ages[i - 1] <= a)
      }).toBe(true)
    }
    await stands.getByTestId('sort-position').tap()
    await page.getByTestId('tab-home').tap()
    await page.getByTestId('btn-opponent-squad').tap()
    await expect(page.getByTestId('squad-list').locator('[data-testid^="row-clone-"]').first()).toBeVisible()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-202: every clone of the user\'s club, academy clones included, is a row of the lineup\'s lists, each once, and opens his card from it', async () => {
    test.setTimeout(180_000)
    await openLineup(page)
    const ref = JSON.parse(execFileSync('node', [REPLAY, SEED, '0', String(started.clubId), String(started.coachId), started.firstName], { encoding: 'utf8' })) as { clones: number[] }
    const sections = await Promise.all((['starter', 'bench', 'stands', 'unavailable', 'academy'] as const).map((s) => sectionClones(page, s)))
    const academy = sections[4]
    expect(academy.length).toBeGreaterThan(0)
    // the academy's rows read no Academy mark, which their section's head names
    for (const id of academy) await expect(pick(page, id).getByTestId('academy-tag')).toHaveCount(0)
    const all = sections.flat()
    expect(new Set(all).size).toBe(all.length)
    expect([...all].sort((a, b) => a - b)).toEqual(ref.clones)
    for (const id of all) {
      await page.getByTestId(`open-card-${id}`).tap()
      await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', String(id))
      await expect(page.getByTestId('card-name')).not.toBeEmpty()
      await page.getByTestId('btn-card-close').tap()
      await expect(page.getByTestId('dialog-card')).toHaveCount(0)
    }
  })

  test('UI-239: the lineup\'s lists are the draft\'s table: the starters in slot order and the bench in its order under a head over each section, a tap on a key of the stands\' head orders the stands and the academy and a second the other way, the condition at the end of the values\' line and the marks under the name', async () => {
    await openLineup(page)
    await expect(page.getByTestId('lineup-sort')).toHaveCount(0)
    // a head over each section, a label a column; the stands' keys order the stands and the academy
    const head = page.getByTestId('lineup-head-starter')
    await expect(head).toBeVisible()
    const sections = await page.getByTestId('lineup-list').locator('section[data-testid^="section-"]').count()
    await expect(page.getByTestId('lineup-list').locator('.dt-head')).toHaveCount(sections)
    const stands = page.getByTestId('lineup-head-stands')
    for (const k of ['position', 'name', 'age', ...CATEGORIES]) await expect(stands.getByTestId(`sort-${k}`)).toBeVisible()
    // a row: the position, the name and the age lead, the five values on one line under their labels, the condition at the end of
    // that line under the head's Cond.
    for (const [h, section, label] of [[head, 'starter', 'head'], [stands, 'stands', 'sort']] as const) {
      const row = page.locator(`[data-section="${section}"] [data-testid^="pick-"]`).first()
      await expect(row.getByTestId('row-position')).toBeVisible()
      await expect(row.getByTestId('row-age')).toHaveText(/^\d+$/)
      const ys: number[] = []
      for (const c of CATEGORIES) {
        // each value's right edge under its label's
        const l = (await h.getByTestId(`${label}-${c}`).locator('[data-col]').boundingBox())!
        const cell = (await row.getByTestId(`row-cat-${c}`).boundingBox())!
        expect(Math.abs(l.x + l.width - (cell.x + cell.width)), `${section}, ${c}`).toBeLessThan(3)
        ys.push(cell.y)
      }
      expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(2)
      const cond = row.getByTestId('condition')
      await expect(cond).toHaveAttribute('data-value', /^\d+$/)
      const [bar, named, cell] = [(await cond.boundingBox())!, (await h.getByTestId('head-extra-condition').boundingBox())!, (await row.getByTestId('row-cat-technical').boundingBox())!]
      expect(Math.abs(bar.y + bar.height / 2 - (cell.y + cell.height / 2)), `${section}: the condition on the values' line`).toBeLessThan(4)
      expect(named.x + named.width / 2, `${section}: Cond. over the bar`).toBeGreaterThanOrEqual(bar.x)
      expect(named.x + named.width / 2, `${section}: Cond. over the bar`).toBeLessThanOrEqual(bar.x + bar.width)
    }
    // a tap on a head of the stands orders the stands and the academy on it, a second the other way; the eleven and the bench keep their order
    const starters = await sectionClones(page, 'starter')
    const bench = await benchClones(page)
    const values = (section: string, attr: string) => page.locator(`[data-section="${section}"] [data-testid^="pick-"]`).evaluateAll((els, a) => els.map((e) => Number(
      a === 'age' ? e.getAttribute('data-age') : e.querySelector(`[data-testid="row-cat-${a}"]`)!.getAttribute('data-stars'))), attr)
    const ordered = (xs: number[], desc: boolean) => xs.length > 0 && xs.every((x, i) => i === 0 || (desc ? xs[i - 1] >= x : xs[i - 1] <= x))
    for (const [key, desc] of [['age', false], ['age', true], ['technical', true]] as const) {
      await stands.getByTestId(`sort-${key}`).tap()
      await expect(stands).toHaveAttribute('data-sort', key)
      await expect(stands).toHaveAttribute('data-desc', String(desc))
      for (const section of ['stands', 'academy']) await expect.poll(async () => ordered(await values(section, key), desc), `${section} by ${key}`).toBe(true)
      expect(await sectionClones(page, 'starter')).toEqual(starters)
      expect(await benchClones(page)).toEqual(bench)
    }
    expect(starters).toEqual(await pitchClones(page))
    await stands.getByTestId('sort-position').tap()
    await expect(stands).toHaveAttribute('data-sort', 'position')
  })

  test('UI-026: an outfield starter swapped into the goalkeeper slot is saved with no problem and wears the level-1 shirt there (GQ-5)', async () => {
    await openLineup(page)
    await expect(slot(page, 0)).toHaveAttribute('data-slot', 'GK')
    const keeper = (await slot(page, 0).getAttribute('data-clone'))!
    const outfielder = (await slot(page, 5).getAttribute('data-clone'))!
    await swap(page, outfielder, slot(page, 0))
    await expect(slot(page, 0)).toHaveAttribute('data-clone', outfielder)
    await expect(slot(page, 5)).toHaveAttribute('data-clone', keeper)
    await settled(page)
    await expect(slot(page, 0).locator('[data-level]')).toHaveAttribute('data-level', '1')
    await expect(page.getByTestId('tactics-problems')).toHaveCount(0)
    // the keeper goes back in goal: his row, then the goalkeeper slot
    await swap(page, keeper, slot(page, 0))
    await expect(slot(page, 0)).toHaveAttribute('data-clone', keeper)
    await expect(slot(page, 5)).toHaveAttribute('data-clone', outfielder)
    await settled(page)
  })

  test('UI-166: a clone swapped into a slot he cannot play wears the red shirt-1 there, on the pitch and on his row; one in his own role wears shirt-4', async () => {
    const fill = (l: Locator) => l.evaluate((e) => getComputedStyle(e).fill)
    await openLineup(page)
    await expect(slot(page, 0)).toHaveAttribute('data-slot', 'GK')
    const keeper = (await slot(page, 0).getAttribute('data-clone'))!
    await expect(slot(page, 0).locator('polygon.role-shirt-4')).toHaveCount(1)
    expect(await fill(slot(page, 0).locator('polygon'))).toBe('rgb(63, 174, 70)')
    const outfield = 10
    const other = (await slot(page, outfield).getAttribute('data-clone'))!
    await swap(page, keeper, slot(page, outfield))
    await expect(slot(page, outfield)).toHaveAttribute('data-clone', keeper)
    await settled(page)
    const red = slot(page, outfield).locator('polygon.role-shirt-1')
    await expect(red).toHaveCount(1)
    expect(await fill(red)).toBe('rgb(255, 75, 58)')
    await expect(pick(page, keeper).locator('polygon.role-shirt-1')).toHaveCount(1)
    // back in goal
    await swap(page, keeper, slot(page, 0))
    await expect(slot(page, 0)).toHaveAttribute('data-clone', keeper)
    await settled(page)
    await expect(slot(page, outfield)).toHaveAttribute('data-clone', other)
  })

  test('UI-024: each step of a slider shows its effect text from the catalogue under the slider tapped, and the slider tapped before it shows none', async () => {
    await openTactics(page)
    let before: string | null = null
    for (const k of SLIDERS) {
      for (const l of [1, 2, 4, 5, 3]) {
        await page.getByTestId(`btn-slider-${k}-${l}`).tap()
        await expect(page.getByTestId(`slider-${k}`)).toHaveAttribute('data-value', String(l))
        await expect(page.getByTestId(`slider-effect-${k}`)).toHaveText(en[`tactics.effect.${k}.${band(l)}` as keyof typeof en])
      }
      // one sentence, for the slider last tapped
      if (before) await expect(page.getByTestId(`slider-effect-${before}`)).toHaveCount(0)
      before = k
    }
  })

  test('UI-150: Tactics draws the formation\'s slots with their positions and no player; a formation set there shows on Squad with the same eleven, and Auto-pick keeps it', async () => {
    await openLineup(page)
    const eleven = await pitchClones(page)
    await openTactics(page)
    const known = await page.locator('[data-testid^="btn-formation-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-formation') ?? ''))
    expect(known.length).toBeGreaterThanOrEqual(1)
    // the first chip, the manager's preferred, says so in words and to a screen reader; no other does. It stands alone under its
    // label, the others he knows under theirs
    await expect(page.getByTestId('formation-preferred')).toHaveCount(1)
    await expect(page.getByTestId('formation-preferred')).toHaveText('Preferred by your manager')
    await expect(page.getByTestId('formations-preferred').locator('[data-testid^="btn-formation-"]')).toHaveCount(1)
    await expect(page.getByTestId(`btn-formation-${known[0]}`)).toHaveAttribute('aria-label', `${known[0]}, preferred`)
    await expect(page.locator('[aria-label$=", preferred"]')).toHaveCount(1)
    await expect(page.getByTestId('formations-known').locator('[data-testid^="btn-formation-"]')).toHaveCount(known.length - 1)
    const others = await page.getByTestId('select-formation').locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))
    expect(others.some((f) => known.includes(f))).toBe(false)
    expect(known.length + others.length).toBeGreaterThanOrEqual(22)
    // the pitch on Tactics: 11 slots, each a neutral shirt with its position, no clone, no name, no RoleShirt and no button
    const pitch = page.getByTestId('pitch')
    await expect(pitch.locator('.pitch-slot')).toHaveCount(11)
    for (const s of await pitch.locator('.pitch-slot').all()) {
      await expect(s).toHaveAttribute('data-clone', '')
      await expect(s.locator('.pitch-name [aria-hidden="true"]')).toHaveText((await s.getAttribute('data-slot'))!)
    }
    await expect(pitch.locator('button, .role-shirt, [data-testid="slot-name"]')).toHaveCount(0)
    const before = await formation(page)
    const target = known.find((f) => f !== before) ?? others.find((f) => f !== before)!
    if (known.includes(target)) await page.getByTestId(`btn-formation-${target}`).tap()
    else await page.getByTestId('select-formation').selectOption(target)
    await expect(pitch).toHaveAttribute('data-formation', target)
    await expect(page.getByTestId('formations')).toHaveAttribute('data-formation', target)
    if (known.includes(target)) await expect(page.getByTestId(`btn-formation-${target}`)).toHaveAttribute('aria-pressed', 'true')
    // Squad: the new formation with the same eleven, nobody dropped
    await openLineup(page)
    await expect(page.getByTestId('pitch')).toHaveAttribute('data-formation', target)
    await settled(page)
    expect([...await pitchClones(page)].sort()).toEqual([...eleven].sort())
    await expect(page.getByTestId('tactics-problems')).toHaveCount(0)
    // Auto-pick fills that formation and never changes it
    await lineupAutoPick(page)
    await settled(page)
    await expect(page.getByTestId('pitch')).toHaveAttribute('data-formation', target)
    await lineupAutoPick(page, true)
    await settled(page)
    await expect(page.getByTestId('pitch')).toHaveAttribute('data-formation', target)
  })

  test('UI-173: a clone of the stands selected, then a starter, swap: the stands clone takes the slot and the starter goes to the stands', async () => {
    await openLineup(page)
    await settled(page)
    const stands = await sectionClones(page, 'stands')
    const fit = page.locator('[data-section="stands"] [data-testid^="pick-"]:not([disabled])').first()
    const incoming = Number(await fit.getAttribute('data-clone'))
    expect(stands).toContain(incoming)
    const outgoing = Number(await slot(page, 7).getAttribute('data-clone'))
    await swap(page, incoming, pick(page, outgoing))
    await expect(slot(page, 7)).toHaveAttribute('data-clone', String(incoming))
    await settled(page)
    expect(await sectionClones(page, 'stands')).toContain(outgoing)
    expect(await sectionClones(page, 'starter')).toContain(incoming)
    // and back through the pitch: the starter selected in the stands, then the slot
    await swap(page, outgoing, slot(page, 7))
    await expect(slot(page, 7)).toHaveAttribute('data-clone', String(outgoing))
    await settled(page)
  })

  test('UI-188: for every formation the game offers, on Tactics and Squad at 390 px and 1200 × 790, the pitch keeps one shape and every slot lies inside it with no two overlapping', async () => {
    test.setTimeout(480_000)
    await openTactics(page)
    const start = (await formation(page))!
    const all = [
      ...await page.locator('[data-testid^="btn-formation-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-formation') ?? '')),
      ...await page.getByTestId('select-formation').locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value).filter(Boolean)),
    ]
    expect(all.length).toBeGreaterThanOrEqual(22)
    const set = async (f: string) => {
      await openTactics(page)
      if (await page.getByTestId(`btn-formation-${f}`).count()) await page.getByTestId(`btn-formation-${f}`).tap()
      else await page.getByTestId('select-formation').selectOption(f)
      await expect(page.getByTestId('pitch')).toHaveAttribute('data-formation', f)
    }
    /** The pitch's box and its 11 slots' boxes, read in one pass; the slots must lie inside and not overlap. */
    const check = async (where: string) => {
      const { pitch, slots } = await page.getByTestId('pitch').evaluate((el) => {
        const box = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
        return { pitch: box(el), slots: [...el.querySelectorAll('.pitch-slot')].map(box) }
      })
      expect(slots, where).toHaveLength(11)
      for (const [i, s] of slots.entries()) {
        expect(s.x, `${where} slot ${i} left`).toBeGreaterThanOrEqual(pitch.x - 0.5)
        expect(s.y, `${where} slot ${i} top`).toBeGreaterThanOrEqual(pitch.y - 0.5)
        expect(s.x + s.w, `${where} slot ${i} right`).toBeLessThanOrEqual(pitch.x + pitch.w + 0.5)
        expect(s.y + s.h, `${where} slot ${i} bottom`).toBeLessThanOrEqual(pitch.y + pitch.h + 0.5)
        for (const [j, o] of slots.entries()) {
          if (j <= i) continue
          const overlap = Math.min(s.x + s.w, o.x + o.w) - Math.max(s.x, o.x) > 0.5 && Math.min(s.y + s.h, o.y + o.h) - Math.max(s.y, o.y) > 0.5
          expect(overlap, `${where}: slots ${i} and ${j} overlap`).toBe(false)
        }
      }
      return pitch.w / pitch.h
    }
    for (const size of [{ width: 390, height: 844 }, { width: 1200, height: 790 }]) {
      await page.setViewportSize(size)
      const ratio: Record<string, { tactics: number; squad: number }> = {}
      for (const f of all) {
        await set(f)
        const tactics = await check(`${size.width} Tactics ${f}`)
        await openLineup(page)
        await expect(page.getByTestId('pitch')).toHaveAttribute('data-formation', f)
        await settled(page)
        ratio[f] = { tactics, squad: await check(`${size.width} Squad ${f}`) }
      }
      // one shape: Tactics upright everywhere, at half its length on a phone; Squad upright on the tablet and across the screen on
      // a phone
      for (const f of all) {
        expect(Math.abs(ratio[f].tactics / ratio['4-3-3'].tactics - 1), `${size.width} Tactics ${f}`).toBeLessThan(0.01)
        expect(Math.abs(ratio[f].squad / ratio['4-3-3'].squad - 1), `${size.width} Squad ${f}`).toBeLessThan(0.01)
      }
      expect(Math.abs(ratio['3-4-3'].tactics / ratio['4-3-3'].tactics - 1)).toBeLessThan(0.01)
      expect(Math.abs(ratio['4-3-3'].tactics - (size.width < 1000 ? 68 / 52.5 : 68 / 105))).toBeLessThan(0.01)
      expect(Math.abs(ratio['4-3-3'].squad - (size.width < 1000 ? 105 / 68 : 68 / 105))).toBeLessThan(0.02)
      // a slot is a 44 px target on Squad
      for (const b of await page.locator('[data-testid="pitch"] .pitch-slot').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))) {
        expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44)
      }
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await set(start)
  })

  test('UI-189: every slot is a shirt: on Squad the RoleShirt of the slot with the clone\'s name under it, on Tactics a neutral shirt with the position under it', async () => {
    for (const size of [{ width: 390, height: 844 }, { width: 1200, height: 790 }]) {
      await page.setViewportSize(size)
      await openLineup(page)
      await settled(page)
      for (let i = 0; i < 11; i++) {
        const s = slot(page, i)
        const [shirt, name] = [await s.locator('.role-shirt svg').boundingBox(), await s.getByTestId('slot-name').boundingBox()]
        expect(shirt!.height, `${size.width} slot ${i} shirt`).toBeGreaterThanOrEqual(16)
        expect(name!.y, `${size.width} slot ${i} name under the shirt`).toBeGreaterThanOrEqual(shirt!.y + shirt!.height - 1)
        await expect(s.getByTestId('slot-name')).not.toHaveText('')
      }
      await openTactics(page)
      const pitch = page.getByTestId('pitch')
      for (const s of await pitch.locator('.pitch-slot').all()) {
        const [shirt, label] = [await s.locator('polygon.pitch-kit-neutral').boundingBox(), await s.locator('.pitch-name').boundingBox()]
        expect(label!.y).toBeGreaterThanOrEqual(shirt!.y + shirt!.height - 1)
        await expect(s.locator('.pitch-name [aria-hidden="true"]')).toHaveText((await s.getAttribute('data-slot'))!)
      }
    }
    await page.setViewportSize({ width: 390, height: 844 })
  })

  test('UI-020: a changed formation, swapped clones, the bench, the captains reordered and pressing set high persist after leaving and reopening both screens', async () => {
    await openTactics(page)
    const others = await page.getByTestId('select-formation').locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))
    const chosen = others.find((f) => f === '4-3-3' || f === '4-4-2') ?? others[0]
    await page.getByTestId('select-formation').selectOption(chosen)
    await expect(page.getByTestId('pitch')).toHaveAttribute('data-formation', chosen)
    await page.getByTestId('btn-slider-pressing-5').tap()
    await expect(page.getByTestId('slider-pressing')).toHaveAttribute('data-value', '5')
    await openLineup(page)
    await settled(page)
    await expect(page.getByTestId('pitch')).toHaveAttribute('data-formation', chosen)
    // two starters swapped through their rows
    const [a, b] = [await slot(page, 2).getAttribute('data-clone'), await slot(page, 7).getAttribute('data-clone')]
    await swap(page, a!, pick(page, b!))
    await expect(slot(page, 2)).toHaveAttribute('data-clone', b!)
    await expect(slot(page, 7)).toHaveAttribute('data-clone', a!)
    await settled(page)
    // a bench clone onto slot 9: the starter there takes his bench place
    const [sub, starter] = [(await benchClones(page))[0], await slot(page, 9).getAttribute('data-clone')]
    await swap(page, sub, slot(page, 9))
    await expect(slot(page, 9)).toHaveAttribute('data-clone', String(sub))
    await expect.poll(() => benchClones(page)).toContain(Number(starter))
    await settled(page)
    // a clone of the stands onto the last bench place
    const last = (await benchClones(page))[6]
    const out = Number(await page.locator('[data-section="stands"] [data-testid^="pick-"]:not([disabled])').first().getAttribute('data-clone'))
    await swap(page, out, pick(page, last))
    await expect.poll(() => benchClones(page)).toContain(out)
    await settled(page)
    await expect(page.getByTestId('tactics-problems')).toHaveCount(0)
    // the captains: the third put first, the first taking his place
    const caps = () => page.locator('[data-testid^="captain-"][data-clone]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone'))))
    const [c0, c1, c2] = await caps()
    await page.getByTestId('captain-0').tap()
    await page.getByTestId(`cand-${c2}`).tap()
    await expect.poll(caps).toEqual([c2, c1, c0])
    const capSlot = (await pitchClones(page)).indexOf(c2)
    await expect(slot(page, capSlot).getByTestId('captain-mark')).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('[data-testid="captain-mark"]').length)).toBe(1)
    const before = await pitchClones(page)
    const benchBefore = await benchClones(page)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await openLineup(page)
    await expect(page.getByTestId('pitch')).toHaveAttribute('data-formation', chosen)
    expect(await pitchClones(page)).toEqual(before)
    expect(await benchClones(page)).toEqual(benchBefore)
    expect(await caps()).toEqual([c2, c1, c0])
    await expect(slot(page, capSlot).getByTestId('captain-mark')).toBeVisible()
    await openTactics(page)
    await expect(page.getByTestId('formations')).toHaveAttribute('data-formation', chosen)
    await expect(page.getByTestId('select-formation')).toHaveValue(chosen)
    await expect(page.getByTestId('slider-pressing')).toHaveAttribute('data-value', '5')
  })

  test('UI-027: the takers\' lists hold 3 each; a clone put first at penalties and the goalkeeper put first at corners persist after leaving and reopening Squad', async () => {
    await openLineup(page)
    for (const kind of ['penalty', 'freeKick', 'corner']) await expect(page.getByTestId(`list-taker-${kind}`).getByRole('button')).toHaveCount(3)
    const listed = (kind: string) => page.locator(`[data-testid^="taker-${kind}-"][data-clone]`).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone'))))
    const penalties = await listed('penalty')
    await page.getByTestId('taker-penalty-0').tap()
    await expect(page.getByTestId('slot-sheet')).toBeVisible()
    await expect(cands(page).first()).toBeVisible()
    const taker = Number((await cands(page).filter({ hasNot: page.getByTestId('cand-at') }).first().getAttribute('data-testid'))!.replace('cand-', ''))
    await page.getByTestId(`cand-${taker}`).tap()
    await expect(page.getByTestId('slot-sheet')).toHaveCount(0)
    await expect.poll(() => listed('penalty')).toEqual([taker, penalties[1], penalties[2]])
    const keeper = Number(await slot(page, 0).getAttribute('data-clone'))
    await page.getByTestId('taker-corner-0').tap()
    await page.getByTestId(`cand-${keeper}`).tap()
    await expect(page.getByTestId('taker-corner-0')).toHaveAttribute('data-clone', String(keeper))
    const freeKicks = await listed('freeKick')
    await expect(page.getByTestId('tactics-problems')).toHaveCount(0)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await openLineup(page)
    await expect.poll(() => listed('penalty')).toEqual([taker, penalties[1], penalties[2]])
    await expect(page.getByTestId('taker-corner-0')).toHaveAttribute('data-clone', String(keeper))
    expect(await listed('freeKick')).toEqual(freeKicks)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })

  test('UI-200: a fit academy clone tapped and then slot 10 takes the slot with no problem; he plays the next matchday and his card counts the start', async ({ browser }) => {
    test.setTimeout(600_000)
    const save = await matchdayOneSave()
    const context = await newChosenContext(browser, CONTEXT)
    const old = page
    page = await context.newPage()
    await old.context().close()
    await resumeSave(page, save)
    await openLineup(page)
    const kid = Number(await page.locator('[data-section="academy"] [data-testid^="pick-"]:not([disabled])').first().getAttribute('data-clone'))
    await swap(page, kid, slot(page, 10))
    await settled(page)
    await expect(slot(page, 10)).toHaveAttribute('data-clone', String(kid))
    await expect(page.getByTestId('tactics-problems')).toHaveCount(0)
    expect(await sectionClones(page, 'starter')).toContain(kid)
    await expect(pick(page, kid).getByTestId('academy-tag')).toBeVisible()
    // the next matchday: he stays in slot 10 and plays
    await page.getByTestId('tab-home').tap()
    await homeSettled(page, 60_000)
    await expect(page.getByTestId('home-lineup-problem')).toHaveCount(0)
    await playUntil(page, async () => false, 1)
    await openLineup(page)
    await page.getByTestId(`open-card-${kid}`).tap()
    await page.getByTestId('tab-seasons').tap()
    await expect(page.getByTestId('card-season-starts')).toHaveText('1')
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('dialog-card')).toHaveCount(0)
  })

  test('UI-023: a clone injured in a matchday raises no lineup problem; the lineup stays full with no injured clone in it and Play matchday stays enabled', async () => {
    test.setTimeout(600_000)
    const injured = page.locator('[data-section] [data-testid="injury-tag"]')
    let seen = false
    for (let n = 0; n < 30 && !seen; n++) {
      await page.getByTestId('tab-home').tap()
      await playUntil(page, async () => false, 1)
      await expect(page.getByTestId('home-lineup-problem')).toHaveCount(0)
      await openLineup(page)
      seen = await expect.poll(() => injured.count(), { timeout: 3000 }).toBeGreaterThan(0).then(() => true, () => false)
    }
    expect(seen).toBe(true)
    // the injured clone is under Unavailable (in the stands before); the eleven and the bench are full and fit
    await expect(page.locator('[data-section="starter"] [data-testid="injury-tag"], [data-section="bench"] [data-testid="injury-tag"]')).toHaveCount(0)
    expect(await sectionClones(page, 'starter')).toHaveLength(11)
    expect(await benchClones(page)).toHaveLength(7)
    await expect(page.getByTestId('tactics-problems')).toHaveCount(0)
    await page.getByTestId('tab-home').tap()
    await homeSettled(page, 60_000)
    await expect(page.getByTestId('home-lineup-problem')).toHaveCount(0)
  })

  test('UI-243: at 360 × 780 an injured clone\'s name shows in full under Unavailable and a listed clone\'s in the stands, and every name of the stands, the unavailable clones and the academy; the injury, For sale and Academy stand under the name, from its left edge', async () => {
    await page.setViewportSize({ width: 360, height: 780 })
    await openLineup(page)
    const injured = page.locator('[data-section="unavailable"]').filter({ has: page.getByTestId('injury-tag') }).locator('[data-testid^="pick-"]').first()
    const hurt = Number(await injured.getAttribute('data-clone'))
    // a fit clone of the stands listed from his card
    const fit = Number(await page.locator('[data-section="stands"] [data-testid^="pick-"]:not([disabled])').first().getAttribute('data-clone'))
    await page.getByTestId(`open-card-${fit}`).tap()
    await page.getByTestId('btn-card-list').tap()
    await expect(page.getByTestId('btn-card-list')).toHaveAttribute('data-listed', 'true')
    const names = new Map<number, string>()
    for (const id of [fit, hurt]) {
      if (id === hurt) await page.getByTestId(`open-card-${id}`).tap()
      await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', String(id))
      names.set(id, (await page.getByTestId('card-name').innerText()).trim())
      await page.getByTestId('btn-card-close').tap()
      await expect(page.getByTestId('dialog-card')).toHaveCount(0)
    }
    await expect(pick(page, fit).getByTestId('listed-tag')).toBeVisible()
    for (const [id, tag] of [[hurt, 'injury-tag'], [fit, 'listed-tag']] as const) {
      const name = pick(page, id).locator('.pick-name')
      await expect(name).toHaveText(names.get(id)!)
      // the marks under the name, starting at its left edge; never over the name, which shows whole
      const [mark, marks, nb] = [(await pick(page, id).getByTestId(tag).boundingBox())!, (await pick(page, id).locator('.dt-marks').boundingBox())!, (await name.boundingBox())!]
      expect(mark.y, `${tag} under the name`).toBeGreaterThanOrEqual(nb.y + nb.height - 1)
      expect(Math.abs(marks.x - nb.x), `${tag}'s line from the name's left edge`).toBeLessThanOrEqual(1)
    }
    // no name of the stands, the unavailable clones or the academy is cut: each shows whole in its cell
    const cut = await page.locator('[data-section="stands"] .pick-name, [data-section="unavailable"] .pick-name, [data-section="academy"] .pick-name').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))
    expect(cut).toEqual([])
    // the academy's rows carry no Academy mark under the name, which their section's head names
    for (const id of await sectionClones(page, 'academy')) await expect(pick(page, id).getByTestId('academy-tag')).toHaveCount(0)
    await page.setViewportSize({ width: 390, height: 844 })
  })

  test('UI-244: at 360 × 780 the lineup holds the labels in a head over each section, never on a row; each section\'s head stays at the top of the screen while its section scrolls under it', async () => {
    await page.setViewportSize({ width: 360, height: 780 })
    await openLineup(page)
    const labels = (['technical', 'physical', 'mental', 'tactical'] as const).map((c) => en[`cat.short.${c}`])
    expect(await labelsInRows(page.locator('[data-section]'), labels)).toEqual([])
    // a head over each section
    const sections = await page.getByTestId('lineup-list').locator('section[data-testid^="section-"]').count()
    await expect(page.getByTestId('lineup-list').locator('.dt-head')).toHaveCount(sections)
    for (const section of ['starter', 'bench', 'stands', 'academy'] as const) {
      const box = page.getByTestId(`section-${section}`)
      if (await box.count() === 0) continue
      const head = page.getByTestId(`lineup-head-${section}`)
      for (const c of CATEGORIES) await expect(head.locator(`[data-testid="head-${c}"], [data-testid="sort-${c}"]`)).toHaveText(new RegExp(`^${en[`cat.short.${c}`]}`))
      const rows = await box.locator('[data-section]').count()
      if (rows < 3) continue
      expect(Math.abs(await headTopWhenScrolled(page, box.locator('ul'), head, 60)), `the head at the screen's top over ${section}`).toBeLessThanOrEqual(1)
    }
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.setViewportSize({ width: 390, height: 844 })
  })
})

/** The P6 run of the lineup on Squad and of Tactics on one viewport: the taps timed at 4× throttling. */
async function timeScreens(p: Page, info: Parameters<typeof measureTap>[1]) {
  // the first coach knows one formation only, and the timed "formation" tap needs another key to tap
  await toHome(p, coachKnowing(SEED, (f) => f.length >= 2))
  await openLineup(p)
  await settled(p)
  await p.getByTestId('tab-home').tap()
  await expect(p.getByTestId('screen-home')).toBeVisible()
  await p.waitForTimeout(2000)   // the Home reads the lineup ahead; the clones and the candidates were read on Squad
  await throttle(p)
  const timings: Timing[] = []
  const tap = async (name: string, target: Locator, ready: string) => { await p.waitForTimeout(500); timings.push(await measureTap(p, info, name, target, ready)) }
  await tap('Home → Squad', p.getByTestId('tab-squad'), '[data-testid="slot-10"][data-clone]')
  await p.waitForTimeout(2000)   // the candidates of the eleven slots, read in the background
  const out = p.locator('[data-section="stands"] [data-testid^="pick-"]:not([disabled])').first()
  const id = await out.getAttribute('data-clone')
  await tap('select a clone', out, `[data-testid="pick-${id}"][aria-pressed="true"]`)
  await tap('swap onto a slot', slot(p, 9), `[data-testid="slot-9"][data-clone="${id}"]`)
  await tap('Squad → Tactics', p.getByTestId('tab-tactics'), '[data-testid="slot-10"]')
  await tap('formation', p.locator('[data-testid^="btn-formation-"][aria-pressed="false"]').first(), '[data-testid^="btn-formation-"][aria-pressed="true"]')
  await tap('slider', p.getByTestId('btn-slider-tempo-4'), '[data-testid="slider-tempo"][data-value="4"]')
  await tap('Tactics → Home', p.getByTestId('tab-home'), '[data-testid="home-facts"]')
  await throttle(p, 1)
  console.log(timings.map((t) => `${t.name}: ${t.response} ms / ${t.ready} ms`).join('\n'))
  for (const t of timings) expectWithinP6(t)
}

test.describe(() => {
  test.describe.configure({ retries: 2 })
  test('P6: Squad\'s lineup, a selection, a swap, Tactics, a formation, a slider and Home answer within 100 ms and show within 200 ms at 4× CPU throttling', async ({ page: p }, info) => {
    test.setTimeout(240_000)
    await timeScreens(p, info)
  })
  test('P6: the same taps at the MatePad\'s landscape width, with the pitch beside the list and beside the sliders', async ({ browser: b }, info) => {
    test.setTimeout(240_000)
    const ctx = await newChosenContext(b, { viewport: { width: 1200, height: 790 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    const p = await ctx.newPage()
    await timeScreens(p, info)
    // the list and the pitch stand side by side on Squad, the pitch upright; the pitch beside the choices on Tactics
    await p.getByTestId('tab-squad').tap()
    await openLineup(p)
    expect(await p.locator('.lineup-grid').evaluate((e) => getComputedStyle(e).display)).toBe('grid')
    const [list, pitch] = [await p.getByTestId('lineup-list').boundingBox(), await p.getByTestId('pitch').boundingBox()]
    expect(pitch!.x).toBeGreaterThan(list!.x + list!.width - 1)
    expect(pitch!.height).toBeGreaterThan(pitch!.width)
    await p.getByTestId('tab-tactics').tap()
    expect(await p.locator('.two-cols').first().evaluate((e) => getComputedStyle(e).display)).toBe('grid')
    await ctx.close()
  })
})
