// The draft's player card has the Pick key (specs UI-422, UI-423). One career on seed e2e-4 (as draft.spec.ts) on an Android phone
// (360×780, DPR 3, touch) reaches the draft's board: UI-423 opens a candidate's card while the ticker plays the picks before the
// user's first turn, and a second career, whose draft view has the round's role made full on its way from the worker, opens a
// candidate's card there; UI-422 then picks from a candidate's card in rounds 1 to 3, the page resized to the phone, the MatePad in
// landscape (1200×673) and in portrait (789×1084). `G14K_RED=1` marks every row as expected to fail, for the run on main's code.
// `G14K_SHOTS=<folder>` saves the card with Pick at each size as `pick-<size>.png`, and the waiting and full cards at the phone,
// there.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { bootReady, newCareer } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-4'
const RED = process.env.G14K_RED === '1'
const SHOTS = process.env.G14K_SHOTS
const BASE = process.env.GAME_URL ?? 'http://127.0.0.1:2101'
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const

/** The worker's draft views as they reach the page: the round's picks, so the test knows those the ticker has still to play. */
const RECORD_PICKS = () => {
  const Native = Worker
  class Recording extends Native {
    set onmessage(cb: ((e: MessageEvent) => void) | null) {
      super.onmessage = cb && ((e: MessageEvent) => {
        const d = e.data as { ok?: boolean; result?: { kind?: string; picks?: unknown } }
        if (d?.ok && d.result?.kind === 'draft') (window as unknown as { __picks: unknown }).__picks = d.result.picks
        cb(e)
      })
    }
    get onmessage() { return super.onmessage }
  }
  ;(window as unknown as { Worker: typeof Worker }).Worker = Recording
}
type RecordedPick = { pick: number; clubId: number; cloneId: number }
const recordedPicks = (p: Page) => p.evaluate(() => (window as unknown as { __picks: RecordedPick[] }).__picks)

/** The draft view's quota of the round's role made full on its way from the worker, the state a club with a full role reaches. */
const FULL_QUOTA = () => {
  const Native = Worker
  class Patched extends Native {
    set onmessage(cb: ((e: MessageEvent) => void) | null) {
      super.onmessage = cb && ((e: MessageEvent) => {
        const d = e.data as { ok?: boolean; result?: { kind?: string; role?: string; quota?: Record<string, { have: number; need: number }> } }
        if (d?.ok && d.result?.kind === 'draft' && d.result.role && d.result.quota) d.result.quota[d.result.role].have = d.result.quota[d.result.role].need
        cb(e)
      })
    }
    get onmessage() { return super.onmessage }
  }
  ;(window as unknown as { Worker: typeof Worker }).Worker = Patched
}

/** Start → the first coach → his first name → Draw all → the suggested club → Start career → Play the draft. */
async function toBoard(p: Page): Promise<void> {
  await p.goto(`/?seed=${SEED}`)
  await bootReady(p)
  await newCareer(p)
  await p.locator('[data-testid^="row-coach-"]').first().tap()
  await p.getByTestId('btn-choose-coach').tap()
  await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
  await p.getByTestId('btn-draw-world').tap()
  await p.getByTestId('btn-tt-continue').tap()
  await p.getByTestId('btn-draw-all').tap()
  await expect(p.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
  await p.getByTestId('btn-start-career').tap()
  await expect(p.getByTestId('draft-intro')).toBeVisible({ timeout: 60_000 })
  await expect(p.getByTestId('btn-play-draft')).toBeEnabled()
  await p.getByTestId('btn-play-draft').tap()
  await expect(p.getByTestId('draft-board')).toBeVisible()
}

const candidates = (p: Page) => p.locator('[data-testid="draft-rows"] > li')
const candidateIds = async (p: Page) => candidates(p).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid')!.replace('row-clone-', ''))))
/** Skip to the user's turn, past a card left open and a reveal still playing. */
async function toTurn(p: Page): Promise<void> {
  if (await p.getByTestId('dialog-card').count()) await p.getByTestId('btn-card-close').tap()
  await expect(p.getByTestId('dialog-card')).toHaveCount(0)
  const reveal = p.getByTestId('draft-reveal')
  if (await reveal.count()) await reveal.tap()
  await expect(reveal).toHaveCount(0)
  const skip = p.getByTestId('btn-draft-skip')
  if (await skip.isVisible()) await skip.tap()
  await expect(p.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 60_000 })
}
/** From now on, the "→ club" line each candidate row shows when it turns taken; `takenRows` reads them back. */
const watchTaken = (p: Page) => p.evaluate(() => {
  const w = window as unknown as { __taken: Record<number, string> }
  w.__taken = {}
  const list = document.querySelector('[data-testid="draft-rows"]')!
  new MutationObserver((records) => {
    for (const r of records) {
      const el = r.target
      if (!(el instanceof Element) || !el.matches('li[data-testid^="row-clone-"]') || el.getAttribute('data-taken') !== 'true') continue
      w.__taken[Number(el.getAttribute('data-testid')!.replace('row-clone-', ''))] ??= el.querySelector('[data-testid="row-taken"]')?.textContent ?? ''
    }
  }).observe(list, { subtree: true, attributes: true, attributeFilter: ['data-taken'] })
})
const takenRows = (p: Page) => p.evaluate(() => (window as unknown as { __taken: Record<number, string> }).__taken)

test.describe('the draft\'s player card has the Pick key, on the phone and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: BASE })
    await context.addInitScript(RECORD_PICKS)
    p = await context.newPage()
    await toBoard(p)
  })
  test.afterAll(async () => { await p.context().close() })
  test.beforeEach(() => { test.fail(RED, 'red on main\'s code') })

  test('UI-423: while the ticker plays, a candidate\'s card has Pick disabled with its reason, and once his pick plays it reads Taken by the club with no Pick; a candidate of a full role has Pick disabled with the row\'s reason', async ({ browser }) => {
    test.setTimeout(300_000)
    // the ticker plays the picks before the user's first turn: a candidate picked later in it, among the first 40 rows
    const ticker = p.getByTestId('draft-picks')
    await p.getByTestId('sort-name').tap()
    await expect(candidates(p)).toHaveCount(40)
    const picks = await recordedPicks(p)
    const drawn = new Set(await candidateIds(p))
    const played = Number(await ticker.getAttribute('data-played'))
    const later = picks.filter((x) => x.pick > played + 5 && x.pick < picks.length - 3 && drawn.has(x.cloneId)).at(-1)
    expect(later, 'a clone picked later in the round among the first 40 rows').toBeDefined()
    await p.getByTestId(`row-clone-${later!.cloneId}`).getByTestId('btn-open').tap()
    await expect(p.getByTestId('card-name')).toBeVisible()
    expect(Number(await ticker.getAttribute('data-played'))).toBeLessThan(later!.pick)
    const key = p.getByTestId('dialog-card').getByTestId('btn-card-pick')
    await expect(key, 'Pick on the card while the ticker plays').toBeVisible({ timeout: 5_000 })
    await expect(key).toBeDisabled()
    await expect(key).toHaveText(en['draft.pick'])
    await expect(p.getByTestId('card-pick-reason')).toHaveText(en['card.pick-wait'])
    // the club the ticker has not shown yet takes no offer for him, and no clone has a market value in the draft
    await expect(p.getByTestId('btn-card-offer')).toHaveCount(0)
    await expect(p.getByTestId('card-value-line')).toHaveCount(0)
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/waiting-phone.png` })
    // his pick plays under the card: Taken by the club, and no Pick
    await expect(p.getByTestId(`pick-0-${later!.pick}`)).toBeAttached({ timeout: 15_000 })
    const club = await p.getByTestId(`pick-0-${later!.pick}`).locator('.ticker-club').innerText()
    await expect(p.getByTestId('card-taken')).toHaveText(`Taken by ${club}`)
    await expect(key).toHaveCount(0)
    await expect(p.getByTestId('card-pick-reason')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(p.getByTestId('dialog-card')).toHaveCount(0)

    // a career whose round's role is full: the card's Pick is disabled with the reason its row names
    const full = await newChosenContext(browser, { ...PHONE, baseURL: BASE })
    await full.addInitScript(FULL_QUOTA)
    const q = await full.newPage()
    await toBoard(q)
    await toTurn(q)
    const first = candidates(q).first()
    await expect(first).toHaveAttribute('data-full', 'true')
    const reason = (await first.getByTestId('row-full').textContent())!
    await first.getByTestId('btn-open').tap()
    await expect(q.getByTestId('card-name')).toBeVisible()
    await expect(q.getByTestId('btn-card-pick'), 'Pick on a full role\'s card').toBeDisabled({ timeout: 5_000 })
    await expect(q.getByTestId('card-pick-reason')).toHaveText(reason)
    if (SHOTS) await q.screenshot({ path: `${SHOTS}/full-phone.png` })
    await full.close()
  })

  test('UI-422: at the user\'s turn Pick in a free candidate\'s card picks him, closes the card, and the list shows him taken by the user\'s club, at the phone and the MatePad in landscape and in portrait', async () => {
    test.setTimeout(300_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await toTurn(p)
      const row = p.locator('[data-testid="draft-rows"] > li[data-full="false"][data-taken="false"]').first()
      const id = Number((await row.getAttribute('data-testid'))!.replace('row-clone-', ''))
      await row.getByTestId('btn-open').tap()
      await expect(p.getByTestId('card-name')).toBeVisible()
      const key = p.getByTestId('dialog-card').getByTestId('btn-card-pick')
      await expect(key, `${s.tag}: Pick on the card`).toBeEnabled({ timeout: 5_000 })
      await expect(key).toHaveClass(/btn-primary/)
      await expect(key).toBeInViewport({ ratio: 1 })
      await expect(p.getByTestId('card-pick-reason')).toHaveCount(0)
      await expect(p.getByTestId('card-actions').locator('button')).toHaveCount(1)
      await expect(p.getByTestId('card-value-line')).toHaveCount(0)
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/pick-${s.tag}.png` })
      await watchTaken(p)
      await key.tap()
      await expect(p.getByTestId('dialog-card'), `${s.tag}: the card closes`).toHaveCount(0)
      await expect.poll(async () => (await takenRows(p))[id], { message: `${s.tag}: his row taken by the user's club`, timeout: 30_000 })
        .toBe(en['draft.taken-to'].replace('{club}', en['draft.you']))
      await expect(p.getByTestId('draft-squad').getByTestId(`row-own-${id}`), `${s.tag}: the squad's column lists him`).toBeAttached({ timeout: 30_000 })
    }
    await resize(p, PHONE.viewport)
  })
})
