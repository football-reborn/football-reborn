// WM-93, WM-97, WM-113. A career on an Android phone (360×780, DPR 3): a bench clone listed from his card on day 1 draws two or
// more bids on one window day (several-bids.ts). The accept of the best agrees its fee and leaves the other bid's Accept; accepted
// from Market › Negotiations too, both clubs' fees are agreed, each sale's card says the club the clone is talking to and the list
// says he is talking to 2 clubs (UI-2504). On the day the clone joins one club, Home's page 100 says where he went and that the
// other club's talks ended because he chose it, and Market › Negotiations lists the other talks as ended chose-other (UI-2505).
// Each screen is saved at the phone and the MatePad in landscape (1200×673); `G263_SHOTS=<folder>` saves each also as `<name>.png`.
import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, homeAfter, nextWindowDay, openEnded, openOwnSquad, toHome } from './flow.ts'
import { severalBids, type SeveralBids } from './several-bids.ts'
import { newChosenContext } from './context.ts'

/** The seeds tried in order, the one whose summer window holds a clone joining one of two agreed clubs first. */
const SEEDS = ['e2e-1', 'e2e-4', 'e2e-2']
let seed = SEEDS[0]
const SHOTS = process.env.G263_SHOTS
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

/** Page 100's deal lines of `prefix`, newest first, each line's wrapped rows joined. */
async function dealLines(p: Page, prefix: string): Promise<string[]> {
  const rows = await p.getByTestId('tt-100').locator(`.sr-only p[data-row^="${prefix}"]`)
    .evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row')!, text: (e.textContent ?? '').trim() })))
  const lines = new Map<string, string[]>()
  for (const r of rows) {
    const k = r.key.replace(/:\d+$/, '')
    lines.set(k, [...(lines.get(k) ?? []), r.text])
  }
  return [...lines.values()].map((l) => l.join(' '))
}

/** The screen saved as `<name>.png` in the test's output, and under G263_SHOTS in its folder too. */
async function shot(p: Page, name: string, info: TestInfo): Promise<void> {
  await p.screenshot({ path: info.outputPath(`${name}.png`) })
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` })
}

test.describe('several agreed bids for one of the user\'s clones on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let found: SeveralBids
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    let full: { seed: string; found: SeveralBids } | undefined
    let fallback: { seed: string; found: SeveralBids } | undefined
    for (const s of SEEDS) {
      try {
        const r = severalBids(s)
        if (r.endDay !== null) { full = { seed: s, found: r }; break }
        fallback ??= { seed: s, found: r }
      } catch { /* no such outcome on this seed: the next one */ }
    }
    const pick = full ?? fallback
    if (!pick) throw new Error(`several-bids.ts: no seed of ${SEEDS.join(', ')} draws two bids`)
    seed = pick.seed
    found = pick.found
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, seed)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-2504: after the best bid\'s fee is agreed the other bid keeps its Accept; accepted from Market › Negotiations it is agreed too, each sale\'s card says he is talking to its club and the list says he is talking to 2 clubs', async ({}, info) => {
    test.setTimeout(600_000)
    // the bench clone listed from his card on day 1
    await openOwnSquad(p)
    await p.getByTestId(`open-card-${found.cloneId}`).first().tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('btn-card-list').tap()
    await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
    await p.getByTestId('btn-card-close').tap()
    for (let d = 1; d < found.day; d++) await nextDay(p)
    // the day his bids meet: one group in the Decisions block, as many as the engine counts
    await p.getByTestId('tab-home').tap()
    const group = p.locator(`[data-testid="decision"][data-kind="bids"][data-clone="${found.cloneId}"]`)
    await expect(group).toHaveAttribute('data-count', String(found.bids), { timeout: 60_000 })
    // the best bid: Accept, then Confirm the sale; it goes, and the other bid keeps its Accept
    const accept = p.getByTestId(`btn-accept-${found.first}`)
    await accept.tap()
    await expect(accept).toHaveText(new RegExp(`^${fill(en['decisions.confirm-sale-amount'], { amount: '' }).trim()}`))
    await accept.tap()
    await expect(accept).toHaveCount(0)
    // a line on the Home says what the answer did, then goes
    const done = p.getByTestId('decision-done')
    await expect(done).toHaveText(/^Fee agreed for .+: ₵.+/)
    await expect(done, 'the line is whole on screen').toBeInViewport({ ratio: 1 })
    await expect(done).toHaveCount(0, { timeout: 10_000 })
    // Market › Negotiations: the first sale says he is talking to its club, the other bid waits for the user
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    const firstCard = p.locator(`[data-testid="negotiation"][data-negotiation="${found.first}"]`)
    const secondCard = p.locator(`[data-testid="negotiation"][data-negotiation="${found.second}"]`)
    const firstTalking = firstCard.getByTestId('negotiation-talking')
    await expect(firstTalking).toHaveAttribute('data-club', String(found.firstClub), { timeout: 60_000 })
    // the label's case is the stylesheet's, so the line is read as written
    const talkingPrefix = en['negotiations.talking'].split('{club}')[0].trim()
    const talkingText = ((await firstTalking.textContent()) ?? '').trim()
    expect(talkingText.startsWith(talkingPrefix), `the card says he is talking to the club: ${talkingText}`).toBe(true)
    await expect(p.locator(`[data-testid="negotiations-waiting"] [data-testid="negotiation"][data-negotiation="${found.second}"]`)).toBeVisible()
    // back on the Home, read after the accept: the other bid keeps its Accept
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId(`btn-accept-${found.second}`), 'the other bid keeps its Accept').toBeVisible({ timeout: 30_000 })
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    // accept the second bid from its dialog
    await p.getByTestId(`btn-negotiate-${found.second}`).tap()
    const feeAccept = p.getByTestId('btn-fee-accept')
    await expect(feeAccept).toBeEnabled()
    await feeAccept.tap()
    await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
    // both sales' cards name the club the clone is talking to, and the list says he is talking to 2 clubs
    await expect(secondCard.getByTestId('negotiation-talking')).toHaveAttribute('data-club', String(found.secondClub), { timeout: 60_000 })
    const count = p.locator(`[data-testid="negotiations-talking"][data-clone="${found.cloneId}"]`)
    await expect(count).toHaveAttribute('data-count', '2')
    await expect(count).toContainText('is talking to 2 clubs')
    // the screens at the phone and the MatePad in landscape
    await count.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(150)
    await shot(p, 'negotiations-phone', info)
    // the two sales' cards, each with the club he is talking to
    const sales = p.getByTestId('negotiations-theirs')
    await sales.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(150)
    await shot(p, 'talking-phone', info)
    await p.setViewportSize(MATEPAD_LANDSCAPE.viewport)
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await count.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(150)
    await shot(p, 'negotiations-landscape', info)
    await sales.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(150)
    await shot(p, 'talking-landscape', info)
    await p.setViewportSize(PHONE.viewport)
  })

  test('UI-2505: on the day he moves the Home\'s newspaper says where he went, the purchase to the club he joined and the other club\'s talks ended because he chose it, and Market › Negotiations\' ended list says he agreed terms with another club', async ({}, info) => {
    test.setTimeout(600_000)
    expect(found.endDay, 'the engine finds the clone joining one of the two clubs').not.toBeNull()
    const endDay = found.endDay!
    for (let d = found.day; d < endDay; d++) await nextDay(p)
    // Home's page 100: where he went, and the other club's talks ended because he chose it
    await p.getByTestId('tab-home').tap()
    await expect.poll(async () => {
      const lines = await dealLines(p, `deal:chose-other-${found.cloneId}-`)
      return lines.length === 1 && lines[0].includes('chooses') && lines[0].endsWith('talks end')
    }, { timeout: 30_000 }).toBe(true)
    const [chose] = await dealLines(p, `deal:chose-other-${found.cloneId}-`)
    expect(chose).toContain('chooses')
    expect(chose.endsWith('talks end')).toBe(true)
    await expect.poll(async () => (await dealLines(p, `deal:purchase-${found.cloneId}-`)).length, { timeout: 30_000 }).toBe(1)
    await p.getByTestId('tt-100').scrollIntoViewIfNeeded()
    await shot(p, 'home-phone', info)
    await p.setViewportSize(MATEPAD_LANDSCAPE.viewport)
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await p.getByTestId('tt-100').scrollIntoViewIfNeeded()
    await shot(p, 'home-landscape', info)
    await p.setViewportSize(PHONE.viewport)
    // Market › Negotiations: the losing club's talks ended chose-other
    const loser = found.firstClub === found.joined ? found.second : found.first
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    await openEnded(p)
    const ended = p.locator(`[data-testid="negotiation-ended"][data-negotiation="${loser}"][data-clone="${found.cloneId}"]`)
    await expect(ended).toHaveAttribute('data-end', 'chose-other', { timeout: 60_000 })
    await expect(ended.getByTestId('negotiation-end')).toHaveText(en['negotiations.end.chose-other'])
  })
})
