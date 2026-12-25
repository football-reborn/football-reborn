// UI-3175: after a transfer, loan or renewal answer, Home brings into view the next decision about the same clone, or the decision
// that now stands where the answered one stood (or the last one); with no decision left nothing scrolls. A save built through the
// engine holds three bids for X, two for Y and two for Z, all rich AI clubs, so the decisions list is taller than the screen. The
// user scrolls to X's last bid row and declines the bids one by one; X's card, then his single bid, then Y's card come into view;
// Negotiate on Y's best bid and Back leaves the scroll unchanged. On the phone (360×780) and the MatePad in landscape (1200×673).
// `G317_SHOTS=<folder>` saves the states as `<state>-<phone|landscape>.png`.
import { expect, test, type Page } from '@playwright/test'

import {
  applyCommand, marketDay, openNegotiation, pendingOf, saleKeepsSquad,
  type Clone, type ClubId, type Command, type MarketNeed, type Negotiation, type Session,
} from '../../packages/engine/src/index.ts'
import { careerOn } from './boards-saves.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady } from './flow.ts'
import { copyOf } from './one-sale.ts'
import { place, save, type Saved } from './season-saves.ts'
import { newChosenContext } from './context.ts'

const SHOTS = process.env.G317_SHOTS
const SIZES = [
  { tag: 'phone', device: PHONE },
  { tag: 'landscape', device: MATEPAD_LANDSCAPE },
] as const
const RICH = 500_000_000
const NEED: MarketNeed = { kind: 'squad-minimum' }

interface ScrollSave extends Saved {
  x: number
  y: number
}

function apply(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

/** Opens a bid of `feeK` for `c` by the AI club `buyer`, rich only while it bids: the save checks each budget against its ledger. */
function bid(s: Session, memo: ReturnType<typeof marketDay>, buyer: ClubId, c: Clone, feeK: number): Negotiation {
  const w = s.world, finance = w.clubs[buyer].finance
  const purse = { budgetK: finance.budgetK, expectedRevenueK: finance.expectedRevenueK }
  Object.assign(finance, { budgetK: RICH, expectedRevenueK: RICH })
  openNegotiation(s, buyer, c.id, { feeK }, { limitK: RICH, need: NEED }, memo)
  Object.assign(finance, purse)
  const n = w.market!.negotiations.at(-1)!
  if (!(n.sellerId === w.userClubId && n.cloneId === c.id && n.stage === 'fee' && n.turn === 'seller')) {
    throw new Error(`bid for clone ${c.id} by club ${buyer} is not waiting for the user`)
  }
  return n
}

const base = (c: Clone) => Math.max(100, c.marketValueK)

/** The first `count` of `clubs` whose accepted bid for `c` goes on to his terms, read on a copy: he may refuse a club at once (WM-97),
 *  and then the accept leaves no line. */
function takers(s: Session, clubs: readonly ClubId[], c: Clone, count: number): ClubId[] {
  const t = copyOf(s), out: ClubId[] = []
  const memo = marketDay(t.world, t.derived)
  for (const k of clubs) {
    if (out.length === count) break
    const n = bid(t, memo, k, t.world.clones[c.id], base(c) + 100 * (count - 1))
    apply(t, { type: 'accept', negotiationId: n.id })
    if (n.status === 'open' && n.stage === 'terms') out.push(k)
  }
  return out
}

/** A day-1 summer-window save where rich AI clubs hold `counts` bids for X, Y and Z, by default three, two and two. Y is the first
 *  clone whom enough of the clubs that he does not refuse can bid for. */
async function scrollSave(counts: readonly [number, number, number] = [3, 2, 2]): Promise<ScrollSave> {
  const { s, start, fingerprint } = careerOn('e2e-1')
  apply(s, { type: 'auto-complete-draft' })
  const w = s.world, user = w.userClubId!
  const openOf = (id: number) => (w.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.cloneId === id)
  const clones = Object.values(w.clones)
    .filter((c) => c.clubId === user && c.role !== 'P' && c.contract !== null && !c.contract.academy && c.joinedSeason !== w.season
      && saleKeepsSquad(w, c) && openOf(c.id).length === 0 && pendingOf(w, c.id) === undefined)
    .sort((a, b) => a.id - b.id)
  if (clones.length < 3) throw new Error(`only ${clones.length} clones of the user's club can be sold`)
  const clubs = (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== user).sort((a, b) => a - b)
  if (clubs.length < 7) throw new Error(`only ${clubs.length} AI clubs`)
  let y: Clone | undefined, his: ClubId[] = []
  for (const c of clones) {
    his = takers(s, clubs, c, counts[1])
    if (his.length === counts[1]) { y = c; break }
  }
  if (!y) throw new Error(`no clone of the user's club takes ${counts[1]} AI clubs`)
  const [x, z] = clones.filter((c) => c !== y)
  const others = clubs.filter((k) => !his.includes(k))
  const memo = marketDay(w, s.derived)
  const buyers = [others.slice(0, counts[0]), his, others.slice(counts[0], counts[0] + counts[2])]
  for (const [i, c] of [x, y, z].entries()) {
    for (const [j, k] of buyers[i].entries()) bid(s, memo, k, c, base(c) + 100 * (counts[i] - 1 - j))
  }
  const saved = await save(s, 'career-3175', start, fingerprint)
  return { ...saved, x: x.id, y: y.id }
}

/** Places the save on the device and resumes it from Start. */
async function resume(p: Page, saved: Saved): Promise<void> {
  await p.goto('/')
  await bootReady(p)
  await place(p, saved)
  await p.reload()
  await bootReady(p)
  await p.getByTestId(`btn-resume-${saved.careerId}`).tap()
  await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  if (await p.getByTestId('btn-resumed-close').isVisible().catch(() => false)) await p.getByTestId('btn-resumed-close').tap()
}

/** The card is in view: fully above the sticky foot, or its top stands in the first 120 px, under the line of what the answer did. */
async function expectInView(p: Page, card: ReturnType<Page['locator']>, where: string): Promise<void> {
  await expect.poll(async () => {
    const box = await card.boundingBox().catch(() => null)
    if (!box) return false
    const foot = await p.locator('[data-screen-foot]').boundingBox().catch(() => null)
    const bottom = foot ? foot.y : (p.viewportSize()?.height ?? 0)
    const fully = box.y >= 0 && box.y + box.height <= bottom
    return fully || (box.y >= 0 && box.y <= 120)
  }, { timeout: 30_000, message: `${where}: the card is in view` }).toBe(true)
}

const shot = async (p: Page, name: string): Promise<void> => {
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` })
}

test('UI-3175: after an answer Home brings the next decision for the same clone into view, else the one in its place, on the phone and the MatePad in landscape', async ({ browser }) => {
  test.setTimeout(600_000)
  const saved = await scrollSave()
  for (const size of SIZES) {
    const context = await newChosenContext(browser, { ...size.device, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    const p = await context.newPage()
    try {
      await resume(p, saved)
      const xCard = p.locator(`[data-testid="decision"][data-kind="bids"][data-clone="${saved.x}"]`)
      const yCard = p.locator(`[data-testid="decision"][data-clone="${saved.y}"]`)
      await expect(xCard).toHaveAttribute('data-count', '3', { timeout: 60_000 })
      await expect(yCard).toHaveAttribute('data-count', '2', { timeout: 60_000 })
      const list = await p.getByTestId('home-decision-list').boundingBox()
      expect(list!.height, `${size.tag}: the decisions list is taller than the screen`).toBeGreaterThan(p.viewportSize()!.height)

      // the user scrolls to X's last bid row and declines it: X's card stays, now with two bids, and is brought into view
      const xRows = xCard.locator('[data-testid="bid-row"]')
      await expect(xRows).toHaveCount(3)
      const last = xRows.last()
      await last.evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      expect((await xCard.boundingBox())!.y, `${size.tag}: X's card starts above the screen before the answer`).toBeLessThan(0)
      const lastId = await last.getAttribute('data-negotiation')
      await last.getByTestId(`btn-walk-away-${lastId}`).tap()
      await expect(xCard).toHaveAttribute('data-count', '2', { timeout: 30_000 })
      await expect(xRows).toHaveCount(2)
      await expectInView(p, xCard, `${size.tag}: X's two bids`)
      // the line of what the answer did stays on screen, over no part of the card
      const done = p.getByTestId('decision-done')
      await expect(done).toBeInViewport({ ratio: 1 })
      const [line, next] = [await done.boundingBox(), await xCard.boundingBox()]
      expect(line!.y + line!.height, `${size.tag}: the line stands above the card`).toBeLessThanOrEqual(next!.y + 1)
      await shot(p, `two-bids-${size.tag}`)

      // decline another: X's single remaining bid is in view
      const remainingId = await xRows.first().getAttribute('data-negotiation')
      const second = xRows.last()
      await second.scrollIntoViewIfNeeded()
      const secondId = await second.getAttribute('data-negotiation')
      await second.getByTestId(`btn-walk-away-${secondId}`).tap()
      const xSingle = p.locator(`[data-testid="decision"][data-clone="${saved.x}"]`)
      await expect(xSingle).toHaveCount(1, { timeout: 30_000 })
      await expect(xSingle).toHaveAttribute('data-negotiation', remainingId!)
      await expectInView(p, xSingle, `${size.tag}: X's single bid`)
      await shot(p, `single-bid-${size.tag}`)

      // decline it: Y's card takes its place and is in view
      const decline = xSingle.getByTestId(`btn-walk-away-${remainingId}`)
      await decline.scrollIntoViewIfNeeded()
      await decline.tap()
      await expect(p.locator(`[data-testid="decision"][data-clone="${saved.x}"]`)).toHaveCount(0, { timeout: 30_000 })
      await expect(yCard).toHaveCount(1)
      await expect(yCard).toHaveAttribute('data-count', '2')
      await expectInView(p, yCard, `${size.tag}: Y's card`)
      await shot(p, `next-clone-${size.tag}`)

      // Negotiate on Y's best bid and Back: nothing was answered, so the scroll is unchanged
      const yBest = yCard.locator('[data-testid="bid-row"]').first()
      const bestId = await yBest.getAttribute('data-negotiation')
      await yBest.scrollIntoViewIfNeeded()
      const before = await p.evaluate(() => window.scrollY)
      await yCard.getByTestId(`btn-negotiate-n-${bestId}`).tap()
      await expect(p.getByTestId('negotiation-dialog')).toBeVisible()
      await p.getByTestId('btn-fee-back').tap()
      await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
      expect(await p.evaluate(() => window.scrollY), `${size.tag}: Back without an answer leaves the scroll`).toBe(before)
    } finally {
      await context.close()
    }
  }
})

test('UI-3176: after the user accepts a bid for the second clone of the list, Home stays on that clone\'s other bid and does not go back to the first clone, on the phone and the MatePad in landscape', async ({ browser }) => {
  test.setTimeout(600_000)
  const saved = await scrollSave()
  for (const size of SIZES) {
    const context = await newChosenContext(browser, { ...size.device, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    const p = await context.newPage()
    try {
      await resume(p, saved)
      const yCard = p.locator(`[data-testid="decision"][data-clone="${saved.y}"]`)
      await expect(yCard).toHaveAttribute('data-count', '2', { timeout: 60_000 })
      const [best, other] = await yCard.getByTestId('bid-row').evaluateAll((els) => els.map((e) => e.getAttribute('data-negotiation')!))
      // the first tap asks to confirm the sale, the second accepts the fee
      const accept = p.getByTestId(`btn-accept-${best}`)
      await accept.tap()
      await accept.tap()
      await expect(yCard).toHaveAttribute('data-negotiation', other, { timeout: 30_000 })
      await expect(p.getByTestId('decision-done')).toBeInViewport({ ratio: 1 })
      await expectInView(p, yCard, `${size.tag}: Y's other bid after the accept`)
      await expect(p.getByTestId(`btn-accept-${other}`), `${size.tag}: its Accept is on screen`).toBeInViewport({ ratio: 1 })
      await shot(p, `accepted-${size.tag}`)
    } finally {
      await context.close()
    }
  }
})

/** Waits until the page has not scrolled for 600 ms: a smooth scroll still running would pass a poll halfway. */
async function scrollEnds(p: Page): Promise<void> {
  await p.evaluate(() => new Promise<void>((done) => {
    let at = window.scrollY, since = performance.now()
    const tick = (): void => {
      if (window.scrollY !== at) { at = window.scrollY; since = performance.now() }
      if (performance.now() - since >= 600) done()
      else requestAnimationFrame(tick)
    }
    tick()
  }))
}

// Y is his A, the second clone of the list, X his B.
test('UI-3177: with two of the three bids for the second clone of the list accepted, the page ends on his third bid and not on the first clone, on the phone and the MatePad in landscape', async ({ browser }) => {
  test.setTimeout(600_000)
  const saved = await scrollSave([2, 3, 2])
  for (const size of SIZES) {
    for (const order of [[0, 0], [2, 1], [1, 0]] as const) {   // the rows accepted: the best twice, the worst twice, the middle then the best
      const where = `${size.tag}, rows ${order.join(' then ')}`
      const context = await newChosenContext(browser, { ...size.device, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
      const p = await context.newPage()
      try {
        await resume(p, saved)
        const yCard = p.locator(`[data-testid="decision"][data-clone="${saved.y}"]`)
        const done = p.getByTestId('decision-done')
        await expect(yCard).toHaveAttribute('data-count', '3', { timeout: 60_000 })
        const rows = yCard.getByTestId('bid-row')
        for (const [step, row] of order.entries()) {
          const id = await rows.nth(row).getAttribute('data-negotiation')
          // the page scrolls only as far as the tap needs; the first tap asks to confirm the sale, the second accepts the fee
          const accept = p.getByTestId(`btn-accept-${id}`)
          await accept.tap()
          await accept.tap()
          await expect(p.getByTestId(`btn-accept-${id}`)).toHaveCount(0, { timeout: 30_000 })
          await expect(done).toBeVisible()
          await scrollEnds(p)
          await shot(p, `third-${order.join('')}-${step + 1}-${size.tag}`)
          const [line, card] = [(await done.boundingBox())!, (await yCard.boundingBox())!]
          const foot = (await p.locator('[data-screen-foot]').boundingBox())!.y
          expect(card.y, `${where}, answer ${step + 1}: the head of Y's card stands under the line`).toBeGreaterThanOrEqual(line.y + line.height)
          const whole = card.y + card.height <= foot
          expect(whole || card.y <= 120, `${where}, answer ${step + 1}: Y's card is whole on screen, or its head at the top (${card.y}–${card.y + card.height}, foot ${foot})`).toBe(true)
        }
        await expect(yCard).toHaveCount(1)
        await expect(yCard).not.toHaveAttribute('data-count')
        await expect(yCard.locator('[data-testid^="btn-accept-"]'), `${where}: the third bid's Accept is on screen`).toBeInViewport({ ratio: 1 })
      } finally {
        await context.close()
      }
    }
  }
})
