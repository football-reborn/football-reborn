// UI-673: Transfers lists each heading's deals from the highest fee down, the deals with no fee after them by wage, and Show more
// goes on in the same order. season-saves.ts plays a career of seed e2e-1 to season 1's first matchday after the winter window and
// saves it as the game does; the spec places the save on the device of an Android phone (360×780, DPR 3, touch), resumes it from
// Start and opens Transfers from the Market's head. `G141_RED=1` marks the row as expected to fail, for the run on main's code.
// `G141_SHOTS=<folder>` saves the page as `transfers-phone.png` there.
import { expect, test, type Page } from '@playwright/test'

import { PHONE } from './devices.ts'
import { bootReady, openTransfers } from './flow.ts'
import { place, seasonSaves } from './season-saves.ts'
import { newChosenContext } from './context.ts'

const RED = process.env.G141_RED === '1'
const SHOTS = process.env.G141_SHOTS

/** A sum at the end of a row's text, in k: "21.1M" is 21,100, "941k" 941; null when the row ends in none. */
const sumAt = (text: string): number | null => {
  const m = /(?:^|\s)−?₵?(\d+(?:\.\d)?)([kM])$/.exec(text.trim())
  return m ? Number(m[1]) * (m[2] === 'M' ? 1000 : 1) : null
}
interface Deal { key: string; fee: number | null; wage: number | null }
/** The page's deals under each heading in order, each with the fee on its row's right and the wage a season of its terms row. */
async function dealsByHeading(p: Page): Promise<Map<string, Deal[]>> {
  const rows = await p.getByTestId('tt-120').locator('.sr-only p').evaluateAll((ps) => ps.map((x) => [x.getAttribute('data-row') ?? '', x.textContent ?? ''] as const))
  const out = new Map<string, Deal[]>()
  let deals: Deal[] | null = null
  for (const [key, text] of rows) {
    if (key === 'own-head' || key.startsWith('window:')) { out.set(key, deals = []); continue }
    if (!deals) continue
    const deal = /^deal:(\d+-\d+)$/.exec(key), terms = /^terms:(\d+-\d+)$/.exec(key)
    if (deal) deals.push({ key: deal[1], fee: sumAt(text), wage: null })
    else if (terms) { const d = deals.find((x) => x.key === terms[1]); if (d) d.wage = sumAt(text.split(' · ')[0]) }
  }
  return out
}
/** Under each heading: the deals with a fee first, their fees never rising; the deals with none after them, their wages never rising. */
function expectByFee(by: Map<string, Deal[]>, tag: string): void {
  for (const [head, deals] of by) {
    const firstFree = deals.findIndex((d) => d.fee === null)
    const fees = deals.slice(0, firstFree < 0 ? deals.length : firstFree).map((d) => d.fee!)
    expect.soft(deals.slice(fees.length).filter((d) => d.fee !== null).map((d) => d.key), `${tag}, ${head}: no deal with a fee after one with none`).toEqual([])
    expect.soft(fees, `${tag}, ${head}: the fees from the highest down`).toEqual([...fees].sort((a, b) => b - a))
    const wages = deals.slice(fees.length).flatMap((d) => (d.wage === null ? [] : [d.wage]))
    expect.soft(wages, `${tag}, ${head}: the deals with no fee from the highest wage down`).toEqual([...wages].sort((a, b) => b - a))
  }
}

test.describe('Transfers lists the deals from the highest fee down, on the phone', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(900_000)
    const saves = await seasonSaves()
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await p.goto('/')
    await bootReady(p)
    await place(p, saves.late)
    await p.reload()
    await bootReady(p)
    await p.getByTestId(`btn-resume-${saves.late.careerId}`).tap()
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  })
  test.afterAll(async () => { await p.context().close() })
  test.beforeEach(() => { test.fail(RED, 'red on main\'s code') })

  test('UI-673: on a late matchday of season 1 Transfers lists each heading\'s deals with a fee first, from the highest down, then the deals with none by wage; Show more goes on in the same order, the first page the same', async () => {
    test.setTimeout(300_000)
    await openTransfers(p)   // Transfers opens from the Market's head
    await expect(p.getByTestId('screen-transfers')).toBeVisible()
    await expect(p.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    const first = await dealsByHeading(p)
    const fees = [...first.values()].flat().filter((d) => d.fee !== null).length
    expect(fees, 'deals with a fee on the first page').toBeGreaterThan(25)
    expect(await p.getByTestId('btn-transfers-more').isVisible(), 'more deals than the first page holds').toBe(true)
    expectByFee(first, 'first page')
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/transfers-phone.png` })
    await p.getByTestId('btn-transfers-more').tap()
    await expect.poll(async () => [...(await dealsByHeading(p)).values()].flat().length).toBeGreaterThan([...first.values()].flat().length)
    const more = await dealsByHeading(p)
    expectByFee(more, 'after Show more')
    for (const [head, deals] of first) {
      expect.soft(more.get(head)?.slice(0, deals.length).map((d) => d.key), `${head}: the first page's deals lead, in their order`).toEqual(deals.map((d) => d.key))
    }
  })
})
