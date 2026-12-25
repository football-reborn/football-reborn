// Withdrawing an offer while the other side decides, and what the talks' keys say (specs UI-690…UI-694). One career on seed e2e-1
// on an Android phone (360×780, DPR 3, touch) reaches Home after the draft, summer-window day 1. UI-690 reads Market ▸ Search's
// Offer keys whole at the phone and the MatePad in landscape (1200×673) and portrait (789×1084), and, once it offers the market
// value for a club's clone, his row's Negotiate; UI-691 reads the dialog on the seller's turn at the three sizes (the waiting line,
// Back and Withdraw offer, no Counter or Accept, the wage line "Your wages a season if he joins"), then withdraws the offer; UI-692
// does the same with a free agent's terms sheet; UI-693 with the renewal of the clone one-renewal.ts names ("Your wages a season
// after"); UI-694 offers the market value for clubs' clones until, on a later window day, a seller's answer waits for the user, and
// reads End talks on Home's decision and in the dialog, with Counter. `G136_RED=1` marks the five as expected to fail, for the run
// on main's code. `G136_SHOTS=<folder>` saves the list, the dialogs on the other side's turn at the three sizes and the dialog on
// the user's turn at the phone there.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, closeFilters, fillFee, homeAfter, homeOnSeed, homeSettled, nextWindowDay, openEnded, openFilters, openOwnSquad, toTransfer } from './flow.ts'
import { oneRenewal } from './one-renewal.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const RED = process.env.G136_RED === '1'
const SHOTS = process.env.G136_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k]))
const rowIds = (p: Page) => p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]')
  .evaluateAll((rs) => rs.map((r) => Number(r.getAttribute('data-testid')!.replace('row-clone-', ''))))
const firstRow = (p: Page) => p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()

async function toSearch(p: Page): Promise<void> {
  for (const id of ['terms-sheet', 'negotiation-dialog']) if (await p.getByTestId(id).isVisible()) await p.locator('[data-testid="btn-fee-back"], [data-testid="btn-terms-back"]').first().tap()
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  await expect(firstRow(p)).toBeVisible()
}
/** The search's free-agents filter and maximum value, each set only when it differs, waiting for the list it answers. */
async function filters(p: Page, free: boolean, maxK: number): Promise<void> {
  const count = p.getByTestId('market-count')
  await openFilters(p, 'market')
  const check = p.getByTestId('check-market-free')
  if ((await check.isChecked()) !== free) {
    const before = await count.getAttribute('data-count')
    await check.tap()
    await expect(check).toBeChecked({ checked: free })
    await expect(count).not.toHaveAttribute('data-count', before!)
  }
  const max = p.getByTestId('input-market-max-value')
  // the highest value field takes millions
  if ((await max.inputValue()) !== String(maxK / 1000)) {
    const before = await count.getAttribute('data-count')
    await max.fill(String(maxK / 1000))
    await expect(count).not.toHaveAttribute('data-count', before!)
  }
  await closeFilters(p, 'market')
  await expect(firstRow(p)).toBeVisible()
}
/**
 * The key's label stands whole inside the key and the key inside the list and the page: the key's slant cuts its top-left and
 * bottom-right corners, so at the label's top its left edge stands `--slant` × (1 − the label's depth in the key) in, and at the
 * label's bottom its right edge `--slant` × the depth.
 */
async function keyWhole(key: Locator, what: string): Promise<void> {
  await key.scrollIntoViewIfNeeded()
  const m = await key.evaluate((el) => {
    const b = el.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(el)
    const l = range.getBoundingClientRect()
    const slant = parseFloat(getComputedStyle(el).getPropertyValue('--slant')) || 0
    const list = el.closest('.dt-list')!.getBoundingClientRect()
    return {
      label: [l.left, l.right], key: [b.left, b.right], list: [list.left, list.right], page: document.documentElement.clientWidth,
      leftAt: b.left + slant * (1 - (l.top - b.top) / b.height), rightAt: b.right - slant * ((l.bottom - b.top) / b.height),
    }
  })
  const at = JSON.stringify(m)
  expect(m.label[0], `${what}: the label's left inside the key's slant ${at}`).toBeGreaterThanOrEqual(m.leftAt - 0.5)
  expect(m.label[1], `${what}: the label's right inside the key's slant ${at}`).toBeLessThanOrEqual(m.rightAt + 0.5)
  expect(m.key[0], `${what}: the key inside the list ${at}`).toBeGreaterThanOrEqual(m.list[0] - 0.5)
  expect(m.key[1], `${what}: the key inside the list ${at}`).toBeLessThanOrEqual(Math.min(m.list[1], m.page) + 0.5)
}
/** The label of a deal-facts cell, read from the term over its value. */
const factLabel = (p: Page | Locator, id: string) => p.getByTestId(id).locator('xpath=preceding-sibling::dt[1]')

/**
 * The dialog of talks on the other side's turn: the waiting line, Back and Withdraw offer (the walk-away), no Counter, Accept,
 * offer field or length; the wage line `bill` over the facts. `fee`: the fee sheet, else the terms sheet.
 */
async function waitingDialog(p: Page, fee: boolean, bill: string, what: string): Promise<void> {
  const sheet = p.getByTestId(fee ? 'negotiation-dialog' : 'terms-sheet')
  await expect(sheet, what).toBeVisible()
  const k = fee ? 'fee' : 'terms'
  await expect(p.getByTestId(`${k}-waiting`), `${what}: the waiting line`).toBeVisible()
  await expect(p.getByTestId(`btn-${k}-back`), `${what}: Back`).toBeVisible()
  const withdraw = p.getByTestId(`btn-${k}-walk-away`)
  await expect(withdraw, `${what}: Withdraw offer`).toHaveText(en['terms.withdraw'], { ignoreCase: true })
  await expect(withdraw).toHaveAttribute('data-kind', 'withdraw')
  await expect(withdraw).toBeEnabled()
  for (const id of [`btn-${k}-counter`, `btn-${k}-accept`, fee ? 'input-fee' : 'input-terms-wage', 'btn-terms-years-1']) {
    await expect(p.getByTestId(id), `${what}: no ${id}`).toHaveCount(0)
  }
  await expect(factLabel(p, 'deal-bill-after'), `${what}: the wage line`).toHaveText(bill, { ignoreCase: true })
}
/** Withdraw offer on the open dialog: it closes, and Market ▸ Negotiations lists the talks as ended by a walk-away. */
async function withdraw(p: Page, fee: boolean, cloneId: number): Promise<void> {
  await p.getByTestId(fee ? 'btn-fee-walk-away' : 'btn-terms-walk-away').tap()
  await expect(p.getByTestId(fee ? 'negotiation-dialog' : 'terms-sheet')).toHaveCount(0)
  await p.getByTestId('tab-market').tap()
  await p.getByTestId('tab-market-negotiations').tap()
  await openEnded(p)
  await expect(p.locator(`[data-testid="negotiation-ended"][data-clone="${cloneId}"]`).first()).toHaveAttribute('data-end', 'walked-away')
}
/** At each size, the dialog `open` opens read by `check`, saved as `<shot>-<size>.png`; back at the phone. */
async function atSizes(p: Page, open: () => Promise<void>, check: (what: string) => Promise<void>, back: string, shot: string): Promise<void> {
  for (const s of SIZES) {
    await resize(p, s.size)
    await open()
    await check(s.tag)
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/${shot}-${s.tag}.png` })
    if (s.tag !== 'portrait') {
      await p.getByTestId(back).tap()
      await expect(p.getByTestId(back)).toHaveCount(0)
    }
  }
}
/** Home's Next window day, the day's decisions answered the plain way first, read as the phase line changing. */
async function nextDay(p: Page): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeSettled(p, 60_000)
  await answerDecisions(p)
  const day = await p.getByTestId('home-phase').innerText()
  await nextWindowDay(p)
  await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
  // homeSettled would walk away from the answers the new day brought
  await homeAfter(p, 60_000)
}

test.describe('the user withdraws an offer while the other side decides, on the phone and the MatePad', () => {
  // on main's code one row's failure would skip the rows after it in serial mode, so the red run runs each on its own
  test.describe.configure({ mode: RED ? 'default' : 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await homeOnSeed(p, SEED)
  })
  test.afterAll(async () => { await p.context().close() })

  // the clone UI-690 offers for, whose talks UI-691 reads
  let offered = 0
  test('UI-690: Market ▸ Search\'s keys: the Offer of clubs\' clones and, once an offer is made, his row\'s Negotiate, each whole inside the key and the list at the phone and the MatePad in landscape and in portrait', async () => {
    test.fail(RED, 'red on main\'s code')
    await toSearch(p)
    await filters(p, false, 3000)
    offered = (await rowIds(p))[0]
    await p.getByTestId(`btn-market-offer-${offered}`).tap()
    await toTransfer(p)
    await expect(p.getByTestId('negotiation-dialog')).toBeVisible()
    await fillFee(p, Number(await p.getByTestId('fee-value').getAttribute('data-k') ?? '0'))
    await p.getByTestId('btn-fee-offer').tap()
    await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
    for (const s of SIZES) {
      await resize(p, s.size)
      const keys = p.locator('[data-testid="market-list"] [data-testid^="btn-market-offer-"]')
      await expect(keys.first()).toBeVisible()
      for (let i = 0; i < Math.min(3, await keys.count()); i++) await keyWhole(keys.nth(i), `${s.tag}: Offer ${i + 1}`)
      const negotiate = p.getByTestId(`btn-market-negotiate-${offered}`)
      await expect(negotiate).toHaveText(en['decisions.negotiate'], { ignoreCase: true })
      await keyWhole(negotiate, `${s.tag}: Negotiate`)
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/list-${s.tag}.png` })
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-691: on the seller\'s turn the row\'s Negotiate opens the dialog with the waiting line, Back and Withdraw offer, no Counter or Accept, and "Your wages a season if he joins" at the three sizes; Withdraw offer ends the talks', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(240_000)
    expect(offered, 'UI-690\'s offer').toBeGreaterThan(0)
    await toSearch(p)
    const key = p.getByTestId(`btn-market-negotiate-${offered}`)
    await atSizes(p, async () => {
      await key.scrollIntoViewIfNeeded()
      await key.tap()
    }, (s) => waitingDialog(p, true, en['deal.bill-joins'], `${s}: the fee on the seller's turn`), 'btn-fee-back', 'fee-waiting')
    await resize(p, PHONE.viewport)
    await withdraw(p, true, offered)
  })

  test('UI-692: a free agent\'s terms offered at his demand, on his turn the terms sheet shows the waiting line, Back and Withdraw offer, no wage, length, Counter or Accept, at the three sizes; Withdraw offer ends the talks', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(240_000)
    await toSearch(p)
    await filters(p, true, 3000)
    // WM-97: a free agent with ambition who would not start refuses to talk; the offer goes to the next row
    let id = 0
    for (const x of (await rowIds(p)).slice(0, 5)) {
      await p.getByTestId(`btn-market-offer-${x}`).tap()
      await expect(p.getByTestId('terms-sheet')).toBeVisible()
      await p.getByTestId('btn-terms-offer').tap()
      // the sheet closes once he talks; a refusal stays on it as an alert
      const sheet = p.getByTestId('terms-sheet'), refused = sheet.locator('[data-testid^="terms-rejection-"]')
      await expect.poll(async () => (await sheet.isHidden()) || (await refused.count()) > 0, { timeout: 15_000 }).toBe(true)
      if (await sheet.isHidden()) { id = x; break }
      await p.getByTestId('btn-terms-back').tap()
      await expect(p.getByTestId('terms-sheet')).toHaveCount(0)
    }
    expect(id, 'a free agent who talks').toBeGreaterThan(0)
    const key = p.getByTestId(`btn-market-negotiate-${id}`)
    await atSizes(p, () => key.tap(), (s) => waitingDialog(p, false, en['deal.bill-joins'], `${s}: the terms on his turn`), 'btn-terms-back', 'terms-waiting')
    await resize(p, PHONE.viewport)
    await withdraw(p, false, id)
  })

  test('UI-693: a renewal offered at his demand, Market ▸ Negotiations\' Negotiate opens his terms on his turn with the waiting line, Back, Withdraw offer and "Your wages a season after"; Withdraw offer ends the talks and his card offers no Renew contract for the rest of the window', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(240_000)
    const one = oneRenewal(SEED)
    await openOwnSquad(p)
    await p.getByTestId(`open-card-${one.cloneId}`).scrollIntoViewIfNeeded()
    await p.getByTestId(`open-card-${one.cloneId}`).tap()
    await p.getByTestId('btn-card-renew').tap()
    await expect(p.getByTestId('terms-sheet')).toBeVisible()
    await p.getByTestId('btn-terms-offer').tap()
    await expect(p.getByTestId('terms-sheet')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await p.getByTestId('tab-market').tap()
    await p.getByTestId('tab-market-negotiations').tap()
    if ((await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-negotiations-open').tap()
    const row = p.locator(`[data-testid="negotiation"][data-clone="${one.cloneId}"][data-kind="renewal"]`)
    const nid = await row.getAttribute('data-negotiation')
    await waitingDialogOf(p, nid!)
    await withdraw(p, false, one.cloneId)
    await openOwnSquad(p)
    await p.getByTestId(`open-card-${one.cloneId}`).scrollIntoViewIfNeeded()
    await p.getByTestId(`open-card-${one.cloneId}`).tap()
    // talks that ended, withdrawn as any other way, leave no renewal for the rest of the window (UI-165, WM-98)
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-clone', String(one.cloneId))
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await expect(p.getByTestId('btn-card-renew')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
  })

  test('UI-694: offers at the market value for clubs\' clones until a seller\'s answer waits for the user on a later window day: Home\'s decision and the dialog read End talks, and the dialog has Counter or Accept; End talks ends the talks', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(240_000)
    const tried = new Set<number>()
    const reply = p.locator('[data-testid="decision"][data-kind="negotiation-reply"][data-side="buyer"]').first()
    for (let day = 0; day < 4 && !(await reply.isVisible()); day++) {
      await toSearch(p)
      // cheap clones, so that one accepted fee leaves the budget for the next offers; a free agent's Offer opens his terms, left with Back
      await filters(p, false, 1000)
      const open = await p.locator('[data-testid="market-list"] [data-testid^="btn-market-offer-"]:not(:disabled)')
        .evaluateAll((ks) => ks.map((k) => Number(k.getAttribute('data-testid')!.replace('btn-market-offer-', ''))))
      let offers = 0
      for (const id of open.filter((x) => !tried.has(x))) {
        if (offers === 3) break
        await p.getByTestId(`btn-market-offer-${id}`).tap()
        // a club clone's Offer opens the offer sheet, a free agent's his terms
        const offer = p.getByTestId('offer-sheet'), terms = p.getByTestId('terms-sheet')
        await expect(offer.or(terms)).toBeVisible()
        if (await terms.isVisible()) {
          await p.getByTestId('btn-terms-back').tap()
          await expect(terms).toHaveCount(0)
          continue
        }
        await toTransfer(p)
        tried.add(id)
        offers++
        await fillFee(p, Number(await p.getByTestId('fee-value').getAttribute('data-k') ?? '0'))
        await p.getByTestId('btn-fee-offer').tap()
        await expect(offer).toHaveCount(0)
      }
      await nextDay(p)
    }
    await expect(reply, `a seller's answer waiting for the user after ${tried.size} offers`).toBeVisible()
    const nid = await reply.getAttribute('data-negotiation')
    await expect(p.getByTestId(`btn-walk-away-${nid}`)).toHaveText(en['decisions.walk-away'], { ignoreCase: true })
    await p.getByTestId(`btn-negotiate-n-${nid}`).tap()
    const dialog = p.locator(`[data-negotiation="${nid}"][role="dialog"]`)
    await expect(dialog).toBeVisible()
    await p.locator('[data-testid="btn-fee-back"], [data-testid="btn-terms-back"]').first().tap()
    await expect(dialog).toHaveCount(0)
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    if ((await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-negotiations-open').tap()
    await p.getByTestId(`btn-negotiate-${nid}`).tap()
    await expect(dialog).toBeVisible()
    const end = p.locator('[data-testid="btn-fee-walk-away"], [data-testid="btn-terms-walk-away"]').first()
    await expect(end).toHaveText(en['terms.walk-away'], { ignoreCase: true })
    await expect(end).toHaveAttribute('data-kind', 'end')
    await expect(p.locator('[data-testid="btn-fee-counter"], [data-testid="btn-terms-counter"], [data-testid="btn-fee-accept"], [data-testid="btn-terms-accept"]').first()).toBeVisible()
    await expect(p.locator('[data-testid="fee-waiting"], [data-testid="terms-waiting"]')).toHaveCount(0)
    await expect(factLabel(dialog, 'deal-bill-after')).toHaveText(en['deal.bill-joins'], { ignoreCase: true })
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/your-turn-phone.png` })
    const clone = Number(await dialog.getAttribute('data-clone'))
    await end.tap()
    await expect(dialog).toHaveCount(0)
    await p.getByTestId('tab-market').tap()
    await p.getByTestId('tab-market-negotiations').tap()
    await openEnded(p)
    await expect(p.locator(`[data-testid="negotiation-ended"][data-negotiation="${nid}"]`)).toHaveAttribute('data-end', 'walked-away')
    expect(clone).toBeGreaterThan(0)
  })
})

/** UI-693: the renewal's terms from Market ▸ Negotiations at the three sizes, on his turn; left open at the phone. */
async function waitingDialogOf(p: Page, nid: string): Promise<void> {
  for (const s of [...SIZES.slice(1), SIZES[0]]) {
    await resize(p, s.size)
    await p.getByTestId(`btn-negotiate-${nid}`).tap()
    await waitingDialog(p, false, en['deal.bill-renewal'], `${s.tag}: the renewal on his turn`)
    await expect(p.getByTestId('terms-waiting')).toHaveText(fill(en['terms.waiting'], {}))
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/renewal-waiting-${s.tag}.png` })
    if (s.tag !== 'phone') {
      await p.getByTestId('btn-terms-back').tap()
      await expect(p.getByTestId('terms-sheet')).toHaveCount(0)
    }
  }
}
