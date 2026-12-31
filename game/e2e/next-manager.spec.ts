// The user's manager retires and the next is chosen from Home (specs/game-ui-manager.tsv UI-601…UI-609; WM-233, WM-223). Seed
// g145-h at the phone size on the two-league world: the manager drawn at New Career is 67, so at the end of season 1 he is 68 and
// WM-223's 14.1% lies above the seed's draw (0.056); he retires, and season 2's summer window waits for the pick of the next. The
// decision's Choose key opens page 150 for the next manager, its card's Choose page 151, whose Appoint sends choose-coach; the
// window then moves on and the next matchday is played. The save taken while the pick waits resumes with the pick still waiting.
// The squad a goalkeeper short of WM-41's two signs a free-agent goalkeeper from Market's search before the window ends, and the
// bids for its clones are walked away from. Home's Manager row opens his card, with his retirement line from 56, and season 2's
// first issue leads with his retirement. Page 150 lists only the coaches with no living clone and none whose clone has just
// retired, and its head counts them. The retired manager's name on Home and in the decision is a key to his Almanac page, and Back
// returns to the waiting pick.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, bootReady, closeFilters, expectGoHold, goKey, homeAfter, homeSettled, nextWindowDay, offlineGitHub, openFilters, pickPoorest, playMatchday, savedPhase, simulate, takeJobOffer } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'g145-h'
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

let page: Page
/** The manager's name as Home's summary row shows it at New Career, "First CODE-1". */
let managerName = ''
/** The next manager's code on page 151, "CODE-n". */
let nextCode = ''
/** Simulate to Season end with the manager taking care of everything (all four switches on). */
const toSeasonEnd = (p: Page) => simulate(p, 'season-end', { lineup: true, captains: true, tactics: true, talks: true })

/** New Career's page 150: the first coach's row (the one chosen), his name as the row shows it, and the list's count. */
let firstCoach = { testId: '', name: '', count: 0 }

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set; with `tablet`, also at the MatePad in landscape. */
async function shot(p: Page, info: TestInfo, name: string, tablet = true): Promise<void> {
  const save = async (tag: string) => {
    await p.waitForFunction(() => document.getAnimations().every((a) => !(a instanceof CSSAnimation) || a.animationName !== 'tt-in' || a.playState === 'finished'))
    const file = info.outputPath(`${name}-${tag}.png`)
    await p.screenshot({ path: file })
    const dir = process.env.FR_SHOTS
    if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}-${tag}.png`)) }
  }
  await save('phone')
  if (!tablet) return
  await p.setViewportSize(MATEPAD_LANDSCAPE.viewport)
  await save('matepad-landscape')
  await p.setViewportSize(PHONE.viewport)
}

/** Start → the two-league world → the first coach → his first name → Draw all → the club with the lowest starting budget → Auto-complete → Home. */
async function toHome(p: Page): Promise<void> {
  await p.goto(`/?seed=${SEED}&pace=40`)
  await bootReady(p)
  await offlineGitHub(p)
  await p.getByTestId('btn-new-career').tap()
  await p.getByTestId('btn-almanac-continue').tap()
  await p.getByTestId('row-size-2').tap()
  await expect(p.getByTestId('size-foot')).toHaveAttribute('data-size', '2')
  await expect(p.getByTestId('btn-size-continue')).toBeEnabled()
  await p.getByTestId('btn-size-continue').tap()
  const first = p.locator('[data-testid^="row-coach-"]').first()
  await expect(p.getByTestId('list-coaches')).toHaveAttribute('data-mode', 'new')
  firstCoach = {
    testId: (await first.getAttribute('data-testid'))!, name: (await first.locator('span').first().textContent())!.trim(),
    count: Number(await p.getByTestId('list-coaches').getAttribute('data-count')),
  }
  await first.tap()
  await p.getByTestId('btn-choose-coach').tap()
  await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
  await p.getByTestId('btn-draw-world').tap()
  await p.getByTestId('btn-tt-continue').tap()
  await p.getByTestId('btn-draw-all').tap()
  await expect(p.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
  await pickPoorest(p)   // the suggested club's board sacks him before the season ends, and the pick never comes
  await p.getByTestId('btn-start-career').tap()
  await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

const pick = (p: Page) => p.locator('[data-testid="decision"][data-kind="choose-coach"]')
const managerRow = (p: Page) => p.getByTestId('home-manager')
const managerKey = (p: Page) => p.getByTestId('home-manager-key')
const card = (p: Page) => p.getByTestId('dialog-manager')
const escape = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Home's line that the squad is a goalkeeper short of WM-41's two, on the panel or the deadline day's decision. */
const keeperShort = (p: Page) => p.locator('[data-testid="home-squad-problem"][data-code="role-minimum"]').filter({ hasText: `${en['role.P']}:` })

/** Signs a free-agent goalkeeper from Market's search: his card's Sign, Offer at his demand, then back to Home. */
async function signKeeper(p: Page): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  const count = p.getByTestId('market-count')
  const role = p.getByTestId('btn-market-role-P')
  // the role chips stand outside the sheet, so tap the chip before opening it
  if ((await role.getAttribute('aria-pressed')) !== 'true') {
    const before = await count.getAttribute('data-count')
    await role.tap()
    await expect(role).toHaveAttribute('aria-pressed', 'true')
    await expect(count).not.toHaveAttribute('data-count', before!, { timeout: 30_000 })
  }
  await openFilters(p, 'market')
  const check = p.getByTestId('check-market-free')
  if (!(await check.isChecked())) {
    const before = await count.getAttribute('data-count')
    await check.tap()
    await expect(check).toBeChecked()
    await expect(count).not.toHaveAttribute('data-count', before!, { timeout: 30_000 })
  }
  await closeFilters(p, 'market')
  const rows = p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]')
  await expect(rows.first()).toBeVisible()
  let signed = false
  for (let n = 0; n < 10 && !signed; n++) {
    const row = rows.nth(n)
    if (!(await row.count())) break
    await row.tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    if (await p.getByTestId('btn-card-sign').isVisible()) {
      await p.getByTestId('btn-card-sign').tap()
      const sheet = p.getByTestId('terms-sheet')
      await expect(sheet).toBeVisible()
      await p.getByTestId('btn-terms-offer').tap()
      await expect(sheet).toHaveCount(0)
      await p.getByTestId('btn-card-close').tap()
      await expect(p.getByTestId('dialog-card')).toHaveCount(0)
      signed = true
    } else {
      await p.getByTestId('btn-card-close').tap()
      await expect(p.getByTestId('dialog-card')).toHaveCount(0)
    }
  }
  expect(signed, 'no free-agent goalkeeper offered Sign').toBe(true)
  await p.getByTestId('tab-home').tap()
  await expect(p.getByTestId('screen-home')).toBeVisible()
}

/** Page 100's rows whose key starts with `prefix`, joined per item (a headline wraps over several rows), as newspaper.spec.ts reads them. */
async function leadTexts(p: Page, prefix: string): Promise<string[]> {
  await p.getByTestId('tt-100').getByTestId('tt-scroll').tap()
  const rows = await p.getByTestId('tt-100').locator('.sr-only p')
    .evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
  const out = new Map<string, string>()
  for (const r of rows) {
    if (!r.key?.startsWith(prefix)) continue
    const item = r.key.replace(/:\d+$/, '')
    out.set(item, `${out.get(item) ?? ''} ${r.text}`.trim())
  }
  return [...out.values()]
}
/** The variants of a template base, each a pattern with the given placeholders filled and the others free. */
function variants(base: string, params: Record<string, string>): RegExp[] {
  return Object.entries(en).filter(([k]) => new RegExp(`^${escape(base)}\\.\\d+$`).test(k))
    .map(([, v]) => new RegExp(`^${escape(v).replace(/\\\{(\w+)\\\}/g, (_, k: string) => (k in params ? escape(params[k]) : '.+'))}$`, 'i'))
}

/** Taps Home's Manager key and waits for his card. */
async function openCard(p: Page): Promise<void> {
  await managerKey(p).tap()
  await expect(card(p)).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
}

test.describe('the user\'s manager retires and the next is chosen from Home', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await toHome(page)
    managerName = (await managerRow(page).locator('span').first().textContent())!.trim()
    expect(managerName).toMatch(/^\S.* [A-Z]{3}-1$/)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-605: at New Career Home\'s Manager row reads the manager\'s age, 67, and that he may retire at the season\'s end, with no chance shown', async ({}, info) => {
    await expect(managerRow(page)).toContainText(`${managerName} · ${fill(en['home.manager-age'], { age: 67 })} · `)
    // from 56 (WM-223's knee), with no percentage
    await expect(page.getByTestId('home-manager-warning')).toHaveText(en['home.manager-may-retire'])
    await managerRow(page).scrollIntoViewIfNeeded()
    await shot(page, info, 'g145-home-warning')
  })

  test('UI-607: at New Career the Manager row\'s name opens his card with his age, 67, and the retirement line of Home\'s row; Back leaves the focus on the name', async ({}, info) => {
    await expect(managerKey(page)).toHaveText(managerName)
    await expect(managerKey(page)).toHaveAttribute('data-user', 'true')
    await openCard(page)
    await expect(card(page).getByTestId('manager-card-name')).toHaveText(managerName)
    await expect(card(page).getByTestId('manager-card-sub')).toHaveAttribute('data-age', '67')
    await expect(card(page).getByTestId('manager-card-user')).toHaveText(en['people.card.your'])
    const line = card(page).getByTestId('manager-card-retire')
    await expect(line).toHaveText(en['home.manager-may-retire'])
    await expect(line).toHaveText((await page.getByTestId('home-manager-warning').textContent())!)
    // the retirement line is the muted grey, not the danger red, on the card and on Home's row
    const colors = (id: string) => page.evaluate((testId) => {
      const el = document.querySelector(`[data-testid="${testId}"]`)!
      const probe = (cls: string) => {
        const s = document.createElement('span')
        s.className = cls
        document.body.appendChild(s)
        const c = getComputedStyle(s).color
        s.remove()
        return c
      }
      return { line: getComputedStyle(el).color, muted: probe('text-muted'), danger: probe('text-danger') }
    }, id)
    for (const id of ['manager-card-retire', 'home-manager-warning']) {
      const c = await colors(id)
      expect(c.line, id).toBe(c.muted)
      expect(c.line, id).not.toBe(c.danger)
    }
    await shot(page, info, 'g145-manager-card')
    await page.getByTestId('btn-close-person').tap()
    await expect(card(page)).toHaveCount(0)
    await expect(managerKey(page)).toBeFocused()
  })

  test('UI-601: at season 2 the decision names the manager who retired with a Choose key, Home\'s summary reads him retired, and Next day waits naming the pick', async ({}, info) => {
    test.setTimeout(1_500_000)
    for (let n = 0; n < 60; n++) {
      await homeAfter(page, 900_000, '[data-testid="screen-season-complete"]')
      if (await page.getByTestId('screen-season-complete').isVisible()) break
      await answerDecisions(page)
      if (await goKey(page, 'continue').isVisible()) break
      await toSeasonEnd(page)
    }
    if (await page.getByTestId('screen-season-complete').isVisible()) {
      // the summary fits the phone's width whatever font draws its stars: a page wider than the phone zooms out and its taps miss
      await expect(page.getByTestId('season-clubs')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.viewport.width)
      await page.getByTestId('season-clubs').scrollIntoViewIfNeeded()
      await shot(page, info, 'ui601-season-clubs')
      await page.getByTestId('btn-season-home').tap()
    }
    await expect(page.getByTestId('screen-home')).toBeVisible()
    // Continue and the youth draft, to the summer window's first day
    for (let n = 0; n < 60; n++) {
      await homeAfter(page, 600_000)
      if (await page.getByTestId('btn-auto-youth').isVisible()) { await page.getByTestId('btn-auto-youth').tap(); continue }
      if (await goKey(page, 'advance-window-day').isVisible()) break
      await answerDecisions(page)
      if (await goKey(page, 'continue').isVisible()) await goKey(page, 'continue').tap()
    }
    await expect(page.getByTestId('home-phase')).toContainText('Season 2')
    await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    await answerDecisions(page)
    // a season under its objective may end with the sack: the first club that calls is his, and the pick still waits
    await takeJobOffer(page)
    await expect(pick(page)).toHaveCount(1)
    await expect(pick(page)).toContainText(fill(en['decision.choose-coach.retired'], { name: managerName }))
    await expect(pick(page).getByTestId('btn-choose-next-coach')).toHaveText(en['decisions.choose-coach'])
    await expect(pick(page).getByTestId('btn-choose-next-coach')).toHaveClass(/btn-primary/)
    await expect(managerRow(page)).toHaveText(`${managerName} · ${en['home.manager-retired']}`)
    // Next day waits on the pick and says so; Simulate is off
    await expectGoHold(page, 'advance-window-day', 'decisions')
    await expect(page.getByTestId('btn-decisions-waiting')).toHaveText(en['home.waiting-coach'])
    await expect(page.getByTestId('btn-simulate')).toBeDisabled()
    await goKey(page, 'advance-window-day').tap()
    await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    await expect(page.getByTestId('decisions-block')).toBeFocused()
    await pick(page).scrollIntoViewIfNeeded()
    await shot(page, info, 'g145-home-retired')
  })

  test('UI-968: the manager who retired is named on Home and in the decision with the key to his Almanac page, and Back returns to Home', async () => {
    test.setTimeout(120_000)
    await expect(pick(page)).toHaveCount(1)
    await expect(managerRow(page)).toHaveText(`${managerName} · ${en['home.manager-retired']}`)
    await expect(pick(page)).toContainText(fill(en['decision.choose-coach.retired'], { name: managerName }))
    const keys = [
      ['Home', managerRow(page).getByTestId('name-key')],
      ['the decision', pick(page).getByTestId('name-key')],
    ] as const
    for (const [where, key] of keys) {
      await expect(key, `${where} holds one key`).toHaveCount(1)
      await expect(key, `${where} names the manager`).toHaveText(managerName)
      await key.tap()
      await expect(page.getByTestId('screen-almanac-coach')).toBeVisible({ timeout: 30_000 })
      await expect(page.getByTestId('coach-record-name')).toHaveText(managerName)
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await expect(pick(page)).toHaveCount(1)
      await expect(managerRow(page)).toHaveText(`${managerName} · ${en['home.manager-retired']}`)
      await expect(pick(page)).toContainText(fill(en['decision.choose-coach.retired'], { name: managerName }))
      await expect(page.getByTestId('btn-decisions-waiting')).toHaveText(en['home.waiting-coach'])
    }
  })

  test('UI-608: season 2\'s first issue leads with his retirement, his name, 1 season and his age, 68; while the pick waits his name on Home opens no manager\'s card', async ({}, info) => {
    const head = await leadTexts(page, 'hl:lead:manager-retired')
    const stand = await leadTexts(page, 'sf:lead:manager-retired')
    expect(head).toHaveLength(1)
    expect(stand).toHaveLength(1)
    // the newspaper names a clone "First CODE", without his generation
    const name = managerName.replace(/-\d+$/, ''), seasons = fill(en['news.n-seasons.one'], { count: 1 })
    const heads = [...variants('news.manager-retired.honours', { name, seasons }), ...variants('news.manager-retired.plain', { name, seasons })]
    expect(heads.some((r) => r.test(head[0])), head[0]).toBe(true)
    const stands = [...variants('news.manager-retired.honours.standfirst', { name, age: '68' }), ...variants('news.manager-retired.plain.standfirst', { name, age: '68' })]
    expect(stands.some((r) => r.test(stand[0])), stand[0]).toBe(true)
    await expect(managerKey(page)).toHaveCount(0)
    await page.getByTestId('tt-100').scrollIntoViewIfNeeded()
    await shot(page, info, 'g145-retirement-story')
  })

  test('UI-604: the career saved while the pick waits resumes from Start with the decision and its Choose key', async () => {
    test.setTimeout(240_000)
    await expect.poll(() => savedPhase(page), { timeout: 60_000 }).toBe('2:summer-window:1')
    const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
    page.on('dialog', accept)
    await page.reload()
    page.off('dialog', accept)
    await bootReady(page)
    await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
    await page.locator('[data-testid^="btn-resume-"]').first().tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    if (await page.getByTestId('btn-resumed-close').isVisible()) await page.getByTestId('btn-resumed-close').tap()
    // the reload may come before the save of the offer just taken: the career then resumes with the offers open
    await takeJobOffer(page)
    await expect(pick(page)).toContainText(fill(en['decision.choose-coach.retired'], { name: managerName }))
    await expect(managerRow(page)).toHaveText(`${managerName} · ${en['home.manager-retired']}`)
    await expect(page.getByTestId('btn-decisions-waiting')).toHaveText(en['home.waiting-coach'])
  })

  test('UI-602: Choose opens page 150 for the next manager, its card leads to page 151 with his generation, and Appoint sends choose-coach', async ({}, info) => {
    test.setTimeout(240_000)
    await pick(page).getByTestId('btn-choose-next-coach').tap()
    await expect(page.getByTestId('screen-coach')).toBeVisible()
    // the terminal wraps its story at 39 columns, between words: its rows read as one text; the screen's h1 names the next manager
    await expect(page.getByTestId('screen-coach').locator('h1'), 'page 150\'s screen title names the next manager').toHaveText(en['coach.next.title'])
    const head = async () => (await page.getByTestId('tt-150').innerText()).replace(/\s+/g, ' ').toLowerCase()
    await expect.poll(head).toContain(fill(en['decision.choose-coach.retired'], { name: managerName }).toLowerCase())
    const list = page.getByTestId('list-coaches')
    await expect(list).toHaveAttribute('data-mode', 'next')
    await expect(page.locator('[data-testid^="row-coach-"]').first()).toBeVisible()
    // the head counts the coaches listed; the one who just retired is not among them, and New Career listed more
    const count = Number(await list.getAttribute('data-count'))
    expect(count).toBeGreaterThan(0)
    expect(count).toBeLessThan(firstCoach.count)
    await expect.poll(head).toContain(fill(en['coach.next.story.other'], { count }).toLowerCase())
    await expect(page.locator('[data-testid^="row-coach-"]').first()).not.toHaveAttribute('data-testid', firstCoach.testId)
    await page.getByTestId('input-coach-filter').fill(firstCoach.name)
    await expect(page.getByTestId(firstCoach.testId)).toHaveCount(0)
    await page.getByTestId('input-coach-filter').fill('')
    await expect(list).toHaveAttribute('data-count', String(count))
    await shot(page, info, 'g145-coach-next')
    await page.locator('[data-testid^="row-coach-"]').first().tap()
    await page.getByTestId('btn-choose-coach').tap()
    await expect(page.getByTestId('screen-first-name')).toBeVisible()
    await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
    const tag = page.getByTestId('name-tag')
    await expect(tag).toHaveText(/^[A-Z]{3}-\d+$/)
    const drawn = await page.getByTestId('input-first-name').inputValue()
    await page.getByTestId('btn-another-name').tap()
    await expect(page.getByTestId('input-first-name')).not.toHaveValue(drawn)
    await expect(page.getByTestId('btn-draw-world')).toHaveCount(0)
    await page.getByTestId('input-first-name').fill('Ernesto')
    await expect(page.getByTestId('btn-appoint')).toBeEnabled()
    await shot(page, info, 'g145-name-next')
    const code = (nextCode = (await tag.textContent())!)
    await page.getByTestId('btn-appoint').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(pick(page)).toHaveCount(0)
    await expect(managerRow(page)).toContainText(`Ernesto ${code} · age `)
    await expect(managerRow(page)).not.toContainText(en['home.manager-retired'])
    await shot(page, info, 'g145-home-appointed')
  })

  test('UI-609: after the pick the Manager row\'s name opens the new manager\'s card, his age as the row reads it and the retirement line only from 56', async ({}, info) => {
    await expect(managerKey(page)).toHaveText(`Ernesto ${nextCode}`)
    const age = Number(/· age (\d+) ·/.exec((await managerRow(page).textContent())!)![1])
    await openCard(page)
    await expect(card(page).getByTestId('manager-card-name')).toHaveText(`Ernesto ${nextCode}`)
    await expect(card(page).getByTestId('manager-card-sub')).toHaveAttribute('data-age', String(age))
    await expect(card(page).getByTestId('manager-card-user')).toBeVisible()
    if (age >= 56) await expect(card(page).getByTestId('manager-card-retire')).toHaveText((await page.getByTestId('home-manager-warning').textContent())!)
    else {
      await expect(card(page).getByTestId('manager-card-retire')).toHaveCount(0)
      await expect(page.getByTestId('home-manager-warning')).toHaveCount(0)
    }
    await shot(page, info, 'g145-manager-card-next')
    await page.getByTestId('btn-close-person').tap()
    await expect(managerKey(page)).toBeFocused()
  })

  test('UI-603: after the pick the window moves on and the next matchday is played', async () => {
    test.setTimeout(900_000)
    await homeSettled(page, 120_000)
    await expectGoHold(page, 'advance-window-day', '')
    await nextWindowDay(page)
    await homeAfter(page, 120_000)
    await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 2 }))
    for (let n = 0; n < 40; n++) {
      await homeSettled(page, 120_000)
      if (await goKey(page, 'play-matchday').isVisible()) break
      await answerDecisions(page)
      if (await keeperShort(page).count()) {
        await signKeeper(page)
        await homeSettled(page, 120_000)
      }
      await nextWindowDay(page)
    }
    await playMatchday(page)
    await homeSettled(page, 180_000)
    await expect(page.getByTestId('home-phase')).toContainText('Matchday 2')
  })
})
