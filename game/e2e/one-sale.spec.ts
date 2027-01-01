// UI-328, WM-93, WM-97, WM-113. A career on an Android phone (360×780, DPR 3): a bench clone listed from his card on day 1 draws
// several bids on one window day (one-sale.ts). The accepted bid agrees the fee and the other bids for him keep their Accept, so
// the clone has one sale in progress; when that sale falls through in personal terms, Home's page 100 says so in one line, the
// buyer and the reason named, and the clone stays at the user's club. WM-97, WM-109: no AI club bids for a clone who would refuse
// it. The career is the first seed of SEEDS whose summer window holds one, e2e-22 today.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { answerDecisions, homeAfter, nextWindowDay, openOwnSquad, toHome } from './flow.ts'
import { oneSale, type OneSale } from './one-sale.ts'
import { newChosenContext } from './context.ts'

/** The seeds tried in order, the one that held the sale last first. */
const SEEDS = ['e2e-22', 'e2e-14', 'e2e-4', 'e2e-1', 'e2e-2', 'e2e-3', 'e2e-5', 'e2e-6']
let seed = SEEDS[0]
const ANDROID = {
  viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
}
/** The MatePad in landscape, its browser's bars drawn (tactics-layout.spec.ts). */
const MATEPAD_LANDSCAPE = { width: 1200, height: 673 }
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

/** Home's Next window day, every reply walked away from first. */
async function nextDay(p: Page): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 60_000)
  await answerDecisions(p)
  const day = await p.getByTestId('home-phase').innerText()
  await nextWindowDay(p)
  await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
}

/** Page 100's fell-through lines for clone `id`, newest first, each line's wrapped rows joined. */
async function fellThrough(p: Page, id: number): Promise<string[]> {
  const rows = await p.getByTestId('tt-100').locator(`.sr-only p[data-row^="deal:fell-through-${id}-"]`)
    .evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row')!, text: (e.textContent ?? '').trim() })))
  const lines = new Map<string, string[]>()
  for (const r of rows) {
    const k = r.key.replace(/:\d+$/, '')
    lines.set(k, [...(lines.get(k) ?? []), r.text])
  }
  return [...lines.values()].map((l) => l.join(' '))
}

test.describe('several bids for one of the user\'s clones on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let sale: OneSale
  test.beforeAll(async ({ browser }) => {
    // oneSale plays careers in Node; on a CI runner the search can run past 600 s
    test.setTimeout(1_200_000)
    let found: OneSale | undefined
    for (const s of SEEDS) {
      try { found = oneSale(s); seed = s; break } catch { /* no such sale on this seed: the next one */ }
    }
    if (!found) throw new Error(`one-sale.ts: no seed of ${SEEDS.join(', ')} holds the sale`)
    sale = found
    const context = await newChosenContext(browser, { ...ANDROID, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, seed)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-328: the accepted bid agrees the fee and the other bids for him keep their Accept; when that sale falls through Home\'s page 100 says so in one line, the buyer and the reason named, and he is still the user\'s', async ({}, info) => {
    test.setTimeout(600_000)
    // the bench clone listed from his card on day 1
    await openOwnSquad(p)
    await p.getByTestId(`open-card-${sale.cloneId}`).first().tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('btn-card-list').tap()
    await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
    await p.getByTestId('btn-card-close').tap()
    for (let d = 1; d < sale.day; d++) await nextDay(p)
    // the day his bids meet: one group in the Decisions block, the best first
    await p.getByTestId('tab-home').tap()
    const group = p.locator(`[data-testid="decision"][data-kind="bids"][data-clone="${sale.cloneId}"]`)
    await expect(group).toHaveAttribute('data-count', String(sale.bids), { timeout: 60_000 })
    await group.scrollIntoViewIfNeeded()
    await p.screenshot({ path: info.outputPath('one-sale-phone.png') })
    // the best bid: Accept, then Confirm the sale
    const ids = await group.locator('[data-testid="bid-row"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-negotiation'))))
    const row = group.locator('[data-testid="bid-row"]').first()
    const id = Number(await row.getAttribute('data-negotiation')), buyer = Number(await row.getAttribute('data-club'))
    const accept = p.getByTestId(`btn-accept-${id}`)
    await accept.tap()
    await expect(accept).toHaveText(new RegExp(`^${fill(en['decisions.confirm-sale-amount'], { amount: '' }).trim()}`))
    await accept.tap()
    await expect(accept).toHaveCount(0)
    // the fee agreed, the other bids for him keep their Accept; nothing has fallen through yet
    for (const other of ids.filter((x) => x !== id)) await expect(p.getByTestId(`btn-accept-${other}`), 'the other bids keep their Accept').toBeVisible()
    expect(await fellThrough(p, sale.cloneId)).toEqual([])
    // the days to the one the sale ends: page 100 leads its market with it, the buyer named and the reason; the page draws its
    // rows one after another, so the line is read once it has its last row
    for (let d = sale.day; d < sale.endDay; d++) await nextDay(p)
    const reason = en[`news.fell-through.${sale.end}` as keyof typeof en]
    await expect.poll(async () => {
      const lines = await fellThrough(p, sale.cloneId)
      return lines.length === 1 && lines[0].endsWith(`fell through: ${reason}`)
    }, { timeout: 30_000 }).toBe(true)
    const [line] = await fellThrough(p, sale.cloneId)
    const m = /^(.+)'s deal for (.+) fell through: (.+)$/.exec(line)
    expect(m, line).not.toBeNull()
    expect(m![3]).toBe(reason)
    expect(await p.locator(`[data-testid="bid-row"][data-club="${buyer}"][data-negotiation="${id}"]`).count()).toBe(0)
    await p.setViewportSize(MATEPAD_LANDSCAPE)
    await p.getByTestId('tt-100').scrollIntoViewIfNeeded()
    await p.screenshot({ path: info.outputPath('one-sale-landscape.png') })
    await p.setViewportSize(ANDROID.viewport)
    // he is still the user's, listed
    await openOwnSquad(p)
    await expect(p.locator(`li:has([data-testid="pick-${sale.cloneId}"]) [data-testid="listed-tag"]`)).toHaveText(en['squad.listed'])
  })
})
