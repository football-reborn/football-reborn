// UI-349, UI-350, WM-246 to printing the AI clubs' talks as rumours. One career, on the first seed from e2e-1 whose window
// rumours-ref.ts finds a rumoured purchase in, on an Android phone (360×780, DPR 3, touch), at Home after the draft, walking the
// summer window with every bid for his clones walked away from: page 100 prints the day's rumours under a band of their own, each a
// report with "is" after the club, and a rumoured purchase that completes is reported among the deals on a later day.
// `G17O_SHOTS=<folder>` saves both papers at the phone and the MatePad in landscape (1200×673) and portrait (789×1084) as
// `<screen>-<phone|landscape|portrait>.png`.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, bootReady, newCareer, nextWindowDay } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

// the seeds tried in turn; the first whose summer window reports a rumoured purchase (rumours-ref.ts) is the career
const SEEDS = ['e2e-1', 'e2e-2', 'e2e-3', 'e2e-4', 'e2e-5', 'e2e-6']
const REF = fileURLToPath(new URL('./rumours-ref.ts', import.meta.url))
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const SHOTS = process.env.G17O_SHOTS
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Each rumour template as a pattern whose first group is the buyer's name. */
const TEMPLATES = Object.entries(en).filter(([k]) => /^news\.rumour\.\d+$/.test(k))
  .map(([, v]) => new RegExp(`^${escape(v).replace('\\{buyer\\}', '(.+?)').replace(/\\\{(seller|name)\\\}/g, '.+')}$`))

/** For each seed in turn: Start → the first coach → his first name → Draw all → the suggested club; on the first seed whose career
 *  rumours-ref.ts gives a rumoured purchase reported by the window's last day, Start career → Auto-complete → Home. */
async function toHome(p: Page): Promise<void> {
  for (const seed of SEEDS) {
    await p.goto(`/?seed=${seed}`)
    await bootReady(p)
    await newCareer(p)
    const coachRow = p.locator('[data-testid^="row-coach-"]').first()
    const coachId = (await coachRow.getAttribute('data-testid'))!.replace('row-coach-', '')
    await coachRow.tap()
    await p.getByTestId('btn-choose-coach').tap()
    await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
    const firstName = await p.getByTestId('input-first-name').inputValue()
    await p.getByTestId('btn-draw-world').tap()
    await p.getByTestId('btn-tt-continue').tap()
    await p.getByTestId('btn-draw-all').tap()
    const club = p.locator('[data-testid^="row-club-"][aria-pressed="true"]')
    await expect(club).toHaveCount(1)
    const clubId = (await club.getAttribute('data-testid'))!.replace('row-club-', '')
    const out = execFileSync('node', [REF, seed, '0', clubId, coachId, firstName], { encoding: 'utf8' }).trim().split('\n').at(-1)!
    if (JSON.parse(out) === null) continue
    await p.getByTestId('btn-start-career').tap()
    await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
    await p.getByTestId('btn-auto-complete').tap()
    await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    return
  }
  throw new Error(`rumours-ref.ts: no seed of ${SEEDS.join(', ')} whose summer window reports a rumoured purchase by its rumoured buyer`)
}

/** Page 100's rows as its reader gives them, all written. */
async function pageRows(p: Page): Promise<{ key: string | null; text: string }[]> {
  // a tap on page 100 writes the rows still to come at once
  await p.getByTestId('tt-100').getByTestId('tt-scroll').tap()
  return p.getByTestId('tt-100').locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
}
/** Each item whose key starts with `prefix`: its text joined over its rows and the index of its first row. */
function items(rows: { key: string | null; text: string }[], prefix: string): Map<string, { text: string; row: number }> {
  const out = new Map<string, { text: string; row: number }>()
  rows.forEach((r, i) => {
    if (!r.key?.startsWith(prefix)) return
    const item = r.key.replace(/:\d+$/, ''), was = out.get(item)
    out.set(item, { text: `${was?.text ?? ''} ${r.text}`.trim(), row: was?.row ?? i })
  })
  return out
}

/** With G17O_SHOTS, Home at each size with page 100's row `row` brought to the centre; back to the phone after. */
async function shots(p: Page, screen: string, row: number): Promise<void> {
  if (!SHOTS) return
  for (const s of SIZES) {
    await resize(p, s.size)
    await p.getByTestId('tt-100').locator(`.tt-grid > div:nth-child(${row + 1})`).evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(150)
    await p.screenshot({ path: `${SHOTS}/${screen}-${s.tag}.png` })
  }
  await resize(p, PHONE.viewport)
}

/** Every bid for the user's clones walked away from, then the next window day (a friendly day's friendly simulated first), settled. */
async function nextDay(p: Page, day: number): Promise<void> {
  await answerDecisions(p)
  await nextWindowDay(p)
  await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day }), { timeout: 60_000 })
  await expect(p.locator([
    '[data-testid="tab-continue"][data-action="advance-window-day"][data-hold=""]:enabled',
    '[data-testid="tab-continue"][data-action="play-friendly"][data-hold=""]:enabled',
    '[data-testid="btn-decisions-waiting"]',
  ].join(', ')).first()).toBeVisible({ timeout: 60_000 })
}

test.describe('the summer window\'s rumours on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  /** Each rumour printed so far, by clone: the day, the buyer's name and the item's key. */
  const printed = new Map<string, { day: number; buyer: string; key: string }>()
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(900_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-349: on a summer window day after the first, page 100 prints at most 4 rumours under a Rumours band of their own after the deals, each a report with "is" after the buying club, and none on day 1', async () => {
    test.setTimeout(300_000)
    const band = en['news.rumours'].toUpperCase()
    expect(items(await pageRows(p), 'rumour:').size, 'no rumour on the window\'s first day').toBe(0)
    let day = 1, rows: { key: string | null; text: string }[] = []
    // the first day that prints rumours, within the window's first week
    while (day < 7) {
      await nextDay(p, ++day)
      rows = await pageRows(p)
      if (items(rows, 'rumour:').size) break
    }
    const rumours = items(rows, 'rumour:')
    expect(rumours.size, `rumours by day ${day}`).toBeGreaterThan(0)
    expect(rumours.size).toBeLessThanOrEqual(4)
    const texts = rows.map((r) => r.text.trim())
    const at = texts.indexOf(band), market = texts.indexOf(en['news.market'].toUpperCase())
    expect(at, 'the Rumours band').toBeGreaterThan(0)
    if (market >= 0) expect(at, 'the rumours come after the deals').toBeGreaterThan(market)
    for (const [key, r] of rumours) {
      expect(r.row, `${key} under the band`).toBeGreaterThan(at)
      const m = TEMPLATES.map((t) => r.text.match(t)).find(Boolean)
      expect(m, `${key} reads as a report: ${r.text}`).toBeTruthy()
      expect(r.text.slice(m![1].length).startsWith(' is '), `${key}: "is" after the club`).toBe(true)
      const [clone] = key.replace('rumour:', '').split('-')
      printed.set(clone, { day, buyer: m![1], key })
    }
    await shots(p, 'rumours', at)
  })

  test('UI-350: a rumoured purchase that completes is reported among page 100\'s deals on a later day, naming the clone and the rumoured buyer', async () => {
    test.setTimeout(600_000)
    let day = Math.max(...[...printed.values()].map((r) => r.day))
    let found: { key: string; row: number } | null = null
    while (!found && day < 21) {
      await nextDay(p, ++day)
      const rows = await pageRows(p)
      for (const [key, r] of items(rows, 'rumour:')) {
        const m = TEMPLATES.map((t) => r.text.match(t)).find(Boolean)
        const [clone] = key.replace('rumour:', '').split('-')
        if (m && !printed.has(clone)) printed.set(clone, { day, buyer: m[1], key })
      }
      for (const [key, d] of [...items(rows, 'deal:'), ...items(rows, 'day:')]) {
        const hit = key.match(/^(?:deal|day):purchase-(\d+)-summer-(\d+)$/)
        const rumour = hit ? printed.get(hit[1]) : undefined
        if (!rumour || rumour.day >= day) continue
        // the deal reads "<clone> to <club>" with its fee; a club's name longer than the row goes on to the next row, whole
        const to = d.text.includes(' to ') ? d.text.slice(d.text.indexOf(' to ') + 4).split(/\s+/) : []
        if (to.length && rumour.buyer.split(' ').every((w) => to.includes(w))) found = { key, row: d.row }
      }
    }
    expect(found, `a rumoured purchase reported by day ${day}`).not.toBeNull()
    await shots(p, 'came-true', found!.row)
  })
})
