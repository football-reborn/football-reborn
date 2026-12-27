// A renewal before the contract's last season (specs UI-542, UI-543, then "yes vai", UI-570, UI-571: "anche 5 stagioni possiamo
// rinnovarle, magari uno prova ad abbassare o alzare l'ingaggio"). One career on seed e2e-1 on an Android phone (360×780, DPR 3,
// touch) reaches Home after the draft, summer-window day 1. The clone one-renewal.ts names, whose contract runs to season 3, is
// opened from Squad's lineup: UI-542 reads his card's Renew contract and the terms sheet over it at the phone and the MatePad in
// landscape (1200×673) and in portrait (789×1084), the page resized on the same career; UI-543 offers 4 seasons at 1.25 times his
// demand on the phone, and on the next window day reads the new contract on his card. UI-570 renews him for 5 seasons, so his
// contract runs five seasons on, and reads the terms sheet at the three sizes again; UI-571 offers 5 seasons at a wage below his
// own, which he accepts, and reads the lower wage and the same last season on his card. A renewal may end in the contract's last
// season or later (later only). `G123_RED=1` marks the four as expected to fail, for the run on main's code. `G123_SHOTS=<folder>`
// saves the terms sheet as `renew-<size>.png` and `renew-five-<size>.png` and the card after the renewal as `renewed-phone.png`
// there.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { contractEnd } from '../src/i18n/t.ts'
import { MATCHDAYS, lengthAsk } from '../src/worker/protocol.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { homeOnSeed, homeSettled, nextWindowDay, openOwnSquad } from './flow.ts'
import { oneRenewal, type OneRenewal } from './one-renewal.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const RED = process.env.G123_RED === '1'
const SHOTS = process.env.G123_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k]))

/** The clone's card from Squad's lineup, read at the career's version. */
async function openCard(p: Page, id: number): Promise<void> {
  // a sheet or a card a row left open when it stopped is closed first
  if (await p.getByTestId('terms-sheet').isVisible()) await p.getByTestId('btn-terms-back').tap()
  if (await p.getByTestId('dialog-card').isVisible()) await p.getByTestId('btn-card-close').tap()
  await openOwnSquad(p)
  await p.getByTestId(`open-card-${id}`).scrollIntoViewIfNeeded()
  await p.getByTestId(`open-card-${id}`).tap()
  await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-clone', String(id))
  await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
}

/**
 * At one size: the clone's card has Renew contract; its terms sheet says the contract runs to the end of season `until`, disables
 * the lengths below `min`, which end before it, and starts at the longer of `min` and his preferred length, Offer enabled.
 */
async function termsAt(p: Page, one: OneRenewal, s: (typeof SIZES)[number], min: number, until: number, shot: string): Promise<void> {
  await resize(p, s.size)
  await openCard(p, one.cloneId)
  await expect(p.getByTestId('btn-card-renew'), `${s.tag}: Renew contract`).toBeVisible()
  // both boxes in one reading, repeated until the card has taken its place at the new size
  await expect.poll(() => p.getByTestId('dialog-card').evaluate((card) => {
    const [release, renew] = ['release', 'renew'].map((k) => card.querySelector(`[data-testid="btn-card-${k}"]`)!.getBoundingClientRect())
    return { left: release.right <= renew.left + 1, line: Math.abs(release.top - renew.top) <= 1 }
  }), { message: `${s.tag}: Release stands left of Renew contract, on one line` }).toEqual({ left: true, line: true })
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/${shot}-keys-${s.tag}.png` })
  await p.getByTestId('btn-card-renew').tap()
  const sheet = p.getByTestId('terms-sheet')
  await expect(sheet).toBeVisible()
  await expect(p.getByTestId('terms-extends')).toHaveText(fill(en['terms.extends'], { end: contractEnd(until) }))
  await expect(p.getByTestId('terms-extends')).toHaveAttribute('data-min', String(min))
  for (let n = 1; n <= 5; n++) {
    const chip = p.getByTestId(`btn-terms-years-${n}`)
    if (n < min) await expect(chip, `${s.tag}: ${n} seasons end before season ${until}`).toBeDisabled()
    else await expect(chip, `${s.tag}: ${n} seasons`).toBeEnabled()
  }
  const start = Math.max(min, one.demandYears)
  const askK = (years: number) => String(lengthAsk(one.demandWageK, years, one.demandYears) * MATCHDAYS)
  await expect(p.getByTestId(`btn-terms-years-${start}`)).toHaveAttribute('aria-pressed', 'true')
  await expect(p.getByTestId('btn-terms-offer')).toHaveAttribute('data-years', String(start))
  await expect(p.getByTestId('btn-terms-offer')).toHaveAttribute('data-k', askK(start))
  await expect(p.getByTestId('btn-terms-offer')).toBeEnabled()
  await expect(p.getByTestId('terms-demand')).toHaveAttribute('data-years', String(start))
  await expect(p.getByTestId('terms-demand')).toHaveAttribute('data-k', askK(start))
  await expect(p.getByTestId('input-terms-wage')).toHaveValue(askK(start))
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/${shot}-${s.tag}.png` })
  const offer = p.getByTestId('btn-terms-offer'), demand = p.getByTestId('terms-demand'), input = p.getByTestId('input-terms-wage')
  // WM-97: choosing another length while the user has not edited the wage follows the clone's ask for it
  const other = [1, 2, 3, 4, 5].find((n) => n >= min && n !== start)
  if (other !== undefined) {
    await p.getByTestId(`btn-terms-years-${other}`).tap()
    await expect(demand).toHaveAttribute('data-years', String(other))
    await expect(demand).toHaveAttribute('data-k', askK(other))
    await expect(input).toHaveValue(askK(other))
    await expect(offer).toHaveAttribute('data-years', String(other))
    await expect(offer).toHaveAttribute('data-k', askK(other))
  }
  // one tap of − lowers Offer's data-k, and the stepped wage stays when another length is chosen
  const before = Number(await offer.getAttribute('data-k'))
  await p.getByTestId('btn-terms-less').tap()
  const stepped = Number(await offer.getAttribute('data-k'))
  expect(stepped, `${s.tag}: one tap of − lowers the offer`).toBeLessThan(before)
  expect(before - stepped, `${s.tag}: the offer falls by at least 1k`).toBeGreaterThanOrEqual(1)
  if (other !== undefined) {
    await p.getByTestId(`btn-terms-years-${start}`).tap()
    await expect(demand).toHaveAttribute('data-years', String(start))
    await expect(demand).toHaveAttribute('data-k', askK(start))
    await expect(input).toHaveValue(String(stepped))
    await expect(offer).toHaveAttribute('data-years', String(start))
    await expect(offer).toHaveAttribute('data-k', String(stepped))
  }
  await p.getByTestId('btn-terms-back').tap()
  await expect(sheet).toHaveCount(0)
  await p.getByTestId('btn-card-close').tap()
  await expect(p.getByTestId('dialog-card')).toHaveCount(0)
}
/** From the clone's card, Renew contract: `years` seasons at `wageK` a matchday, Offer; the card then has no Renew contract. */
async function offerRenewal(p: Page, one: OneRenewal, years: number, wageK: number): Promise<void> {
  await openCard(p, one.cloneId)
  await expect(p.getByTestId('btn-card-renew'), 'Renew contract').toBeVisible()
  await p.getByTestId('btn-card-renew').tap()
  await p.getByTestId(`btn-terms-years-${years}`).tap()
  await expect(p.getByTestId(`btn-terms-years-${years}`)).toHaveAttribute('aria-pressed', 'true')
  await p.getByTestId('input-terms-wage').fill(String(wageK * 38))
  await expect(p.getByTestId('btn-terms-offer')).toHaveAttribute('data-years', String(years))
  await expect(p.getByTestId('btn-terms-offer')).toHaveAttribute('data-k', String(wageK * 38))
  await p.getByTestId('btn-terms-offer').tap()
  await expect(p.getByTestId('terms-sheet')).toHaveCount(0)
  await expect(p.getByTestId('btn-card-renew')).toHaveCount(0)
  await p.getByTestId('btn-card-close').tap()
}
/** Home's Next window day, read as the phase line changing. */
async function nextDay(p: Page): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeSettled(p, 60_000)
  const day = await p.getByTestId('home-phase').innerText()
  await nextWindowDay(p)
  await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
}
/** The clone's card, Contract tab: the wage a season is `wageK` a matchday's, and the last season `until`. */
async function contractIs(p: Page, one: OneRenewal, wageK: number, until: number): Promise<void> {
  await openCard(p, one.cloneId)
  await p.getByTestId('tab-contract').tap()
  await expect(p.getByTestId('card-wage-season')).toHaveAttribute('data-k', String(wageK * 38))
  await expect(p.getByTestId('card-until')).toHaveText(contractEnd(until))
}

test.describe('the user renews a clone before his contract\'s last season, on the phone and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let one: OneRenewal
  // the wage a matchday of his contract after UI-543's renewal
  let raised = 0
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    one = oneRenewal(SEED)
    raised = Math.round(Math.round(1.25 * one.demandWageK * 38) / 38)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await homeOnSeed(p, SEED)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-542: the card of a clone whose contract runs to season 3 has Renew contract; its terms sheet disables the length of 1 season, which ends before season 3, starts at the longer of 2 and his preferred length and says the new contract must run to season 3 or later and replaces the old one at once, at the phone and the MatePad in landscape and in portrait', async () => {
    test.fail(RED, 'red on main\'s code')
    const min = one.until - one.season
    expect(min, 'a contract that runs past next season').toBeGreaterThan(1)
    for (const s of SIZES) await termsAt(p, one, s, min, one.until, 'renew')
    await resize(p, PHONE.viewport)
  })

  test('UI-543: an offer of 4 seasons at 1.25 times his demand is agreed on the next window day: the card shows the offered wage at once and season 5 as the last, and Renew contract again with the lengths of 4 and 5 seasons open', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(300_000)
    expect(raised).not.toBe(one.wageK)
    await offerRenewal(p, one, 4, raised)
    await nextDay(p)
    await contractIs(p, one, raised, one.season + 4)
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/renewed-phone.png` })
    await p.getByTestId('btn-card-renew').tap()
    for (let n = 1; n <= 3; n++) await expect(p.getByTestId(`btn-terms-years-${n}`)).toBeDisabled()
    for (const n of [4, 5]) await expect(p.getByTestId(`btn-terms-years-${n}`)).toBeEnabled()
    await expect(p.getByTestId(`btn-terms-years-${Math.max(4, one.demandYears)}`)).toHaveAttribute('aria-pressed', 'true')
    const ask5 = String(lengthAsk(one.demandWageK, 5, one.demandYears) * MATCHDAYS)
    await p.getByTestId('btn-terms-years-5').tap()
    await expect(p.getByTestId('terms-demand')).toHaveAttribute('data-years', '5')
    await expect(p.getByTestId('terms-demand')).toHaveAttribute('data-k', ask5)
    await expect(p.getByTestId('input-terms-wage')).toHaveValue(ask5)
    await p.getByTestId('btn-terms-back').tap()
    await p.getByTestId('btn-card-close').tap()
  })

  test('UI-570: renewed for 5 seasons on window day 2, his contract runs five seasons on, to season 6; on window day 3 his card has Renew contract and its terms sheet disables the lengths of 1 to 4 seasons, starts at 5 and says the new contract must run to season 6 or later, at the phone and the MatePad in landscape and in portrait', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(300_000)
    await offerRenewal(p, one, 5, raised)
    await nextDay(p)
    const until = one.season + 5
    await contractIs(p, one, raised, until)
    for (const s of SIZES) await termsAt(p, one, s, 5, until, 'renew-five')
    await resize(p, PHONE.viewport)
  })

  test('UI-571: 5 seasons at a wage below his own, at or above his reservation wage, are agreed on the next window day: the card shows the lower wage at once and season 6 still as the last', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(300_000)
    await openCard(p, one.cloneId)
    await expect(p.getByTestId('btn-card-renew'), 'Renew contract').toBeVisible()
    await p.getByTestId('btn-card-renew').tap()
    // the sheet opens at his demand for 5 seasons; WM-97: the field shows lengthAsk, and he accepts at or above the whole floor
    const demandK = one.demandWageK
    await expect(p.getByTestId('input-terms-wage')).toHaveValue(String(lengthAsk(demandK, 5, one.demandYears) * MATCHDAYS))
    await p.getByTestId('btn-terms-back').tap()
    await p.getByTestId('btn-card-close').tap()
    const cut = Math.min(10, 2 * Math.max(0, one.age - 30 + 1)) + (one.starter ? 5 : one.age >= 30 ? 5 : 0)
    const factor = 1 - (one.ambition > 0.5 ? cut / 2 : cut) / 100
    const length = one.demandYears <= 2 && 5 > one.demandYears ? 1 - Math.min(12, 6 * (5 - one.demandYears)) / 100 : 1 + 0.05 * Math.abs(5 - one.demandYears)
    const rw0 = demandK * 0.95 * factor
    const W = raised, until = one.season + 5
    const raisedDemand = demandK > W && rw0 > W
    const share = (until === one.season ? 0.25 : 0.5) * (one.ambition > 0.5 ? 0.5 : 1)
    const rw = raisedDemand ? rw0 - share * (rw0 - W) : rw0
    const leastPct = raisedDemand ? 60 : 70
    const lower = Math.max(Math.floor(rw * length), Math.ceil((leastPct / 100) * demandK), 3)
    expect(lower, 'a wage below his own').toBeLessThan(raised)
    await offerRenewal(p, one, 5, lower)
    await nextDay(p)
    await contractIs(p, one, lower, one.season + 5)
    await p.getByTestId('btn-card-close').tap()
  })
})
