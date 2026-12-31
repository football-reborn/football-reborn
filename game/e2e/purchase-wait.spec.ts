// Two agreed purchases over the budget ask the user who to buy now and who to ask to wait; a wait the seller
// accepts holds the deal until the money is there, an AI buyer short of money asks the user as seller, and an
// accept refused for want of money offers the seller the same question. Each state is checked at the phone
// (360×780) and at the MatePad in landscape (1200×673). `G415_SHOTS=<folder>` saves each state as
// `<name>-<phone|landscape>.png` after a 1.5 s settle; `G415_LANG=it` runs the checks in Italian.
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test'

import {
  WM39, ageOf, applyCommand, buildDerived, encodeWorld, marketDay, openNegotiation, pendingDecisions, releaseKeepsSquad,
  saleKeepsSquad, stepNegotiation, stream, validateWorld,
  type Clone, type ClubId, type Command, type Negotiation, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { notKey } from '../../packages/engine/test/key-clones.ts'
import { waitsParams } from '../src/app/offer.ts'
import { en } from '../src/i18n/en.ts'
import { it } from '../src/i18n/it.ts'
import { applyTexts, loadTexts } from '../src/i18n/lang.ts'
import { formatCredits, formatMoney } from '../src/i18n/t.ts'
import { careerOn } from './boards-saves.ts'
import { newChosenContext } from './context.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { expectFits, openOwnSquad, resumeSave } from './flow.ts'
import { save, type Saved } from './season-saves.ts'

const SHOTS = process.env.G415_SHOTS
const ITALIAN = process.env.G415_LANG === 'it'
const SERVED = process.env.GAME_URL ?? 'http://127.0.0.1:2101'
const LOCALE = ITALIAN ? 'it-IT' : 'en-US'
const DEVICES = [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE]] as const
const RICH = 5_000_000
const EN = en as Record<string, string>
const TABLE: Record<string, string> = ITALIAN ? it as unknown as Record<string, string> : EN
const text = (key: string): string => TABLE[key] ?? EN[key] ?? ''
const fmt = (template: string, params: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
const norm = (value: string): string => value.replace(/\s+/g, ' ').trim()

/** The last day a wait for the money in the summer window of season 1 names. */
const untilOf = (role: Clone['role']): string =>
  waitsParams({ role, window: 'summer', season: 1, place: false, money: 'ask' }).until

interface Target {
  cloneId: number
  /** The code and generation the Market's Name field finds, as `card-moves.ts` searches it. */
  code: string
  /** The name the sheets and Home print: first name and code with the generation. */
  display: string
  role: Clone['role']
  clubId: number | null
  clubName: string
}
interface TwoSave extends Saved {
  x: Target
  y: Target
  nxId: number
  nyId: number
  budget: number
}
interface WaitRequestSave extends Saved {
  clone: Target
  buyerId: number
  buyerName: string
  negotiationId: number
  feeK: number
}
interface AskWaitSave extends Saved {
  clone: Target
  negotiationId: number
  feeK: number
  budgetK: number
}
interface Saves { two: TwoSave; waitRequest: WaitRequestSave; askWait: AskWaitSave }

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${JSON.stringify(r.rejection)}`)
}
const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const lastNeg = (w: World): Negotiation => {
  const n = w.market?.negotiations.at(-1)
  if (!n) throw new Error('no negotiation was opened')
  return n
}
const step = (s: Session, n: Negotiation) => stepNegotiation(s, n, false, 1, marketDay(s.world, s.derived))
const rebase = (s: Session): void => { s.derived = buildDerived(s.world) }
/** A budget set by hand, keeping the season ledger its sum. */
function setBudget(w: World, k: ClubId, budgetK: number): void {
  const f = w.clubs[k].finance
  f.season.startK += budgetK - f.budgetK
  f.budgetK = budgetK
}
function rich(w: World, ks: ClubId[]): void {
  for (const k of ks) { setBudget(w, k, RICH); w.clubs[k].finance.expectedRevenueK = RICH }
}
const harnessYes = (s: Session): void => { s.harness = { ...s.harness, answerU: () => 0, taste: () => 20 } }

/** An AI club's settled clone in no talks, not moved this season, whose sale keeps his club legal. */
function buyable(w: World, user: ClubId, exclude: readonly number[] = []): Clone {
  const c = aiClubs(w).flatMap((k) => Object.values(w.clones).filter((x) => x.clubId === k))
    .filter((x) => x.clubId !== user && eligible(w, x) && !(w.market?.negotiations ?? []).some((n) => n.status === 'open' && n.cloneId === x.id)
      && !x.loan && x.contract !== null && !x.contract.academy && x.joinedSeason !== w.season && releaseKeepsSquad(w, x) && !exclude.includes(x.id))
    .filter(notKey(w)).sort((a, b) => a.id - b.id)[0]
  if (!c) throw new Error('no AI club clone the user may buy')
  return c
}
/** One of the user's eligible clones in no talks, whose sale keeps his squad legal. */
function sellable(w: World, user: ClubId): Clone {
  const c = Object.values(w.clones)
    .filter((x) => x.clubId === user && eligible(w, x) && !(w.market?.negotiations ?? []).some((n) => n.status === 'open' && n.cloneId === x.id)
      && !x.loan && x.contract !== null && x.joinedSeason !== w.season && saleKeepsSquad(w, x))
    .sort((a, b) => a.id - b.id)[0]
  if (!c) throw new Error('no user clone the AI may buy')
  return c
}
/** A seed whose purchase-wait draw for `id` is below 0.1: yes whatever the chance (its floor is 0.1). */
function yesSeed(id = 1): string {
  for (let i = 0; i < 1000; i++) {
    const seed = `pw-yes-${i}`
    if (stream(seed, 'purchase-wait', 1, id).next() < 0.1) return seed
  }
  throw new Error('no yes seed')
}
/** A purchase opened at `feeK` and carried to personal terms with the clone's ask waiting for the user. */
function toTerms(s: Session, c: Clone, feeK: number): Negotiation {
  ok(s, { type: 'open-negotiation', cloneId: c.id, feeK })
  const n = lastNeg(s.world)
  step(s, n)
  return n
}
/** The user counters the clone's ask, leaving the clone's turn. */
function toCloneTurn(s: Session, n: Negotiation): Negotiation {
  const t = n.terms!
  ok(s, { type: 'counter', negotiationId: n.id, wageK: t.askWageK, years: t.offerYears ?? t.demandYears })
  return n
}
function base(seed: string): { s: Session; start: Parameters<typeof save>[2]; fingerprint: string; w: World; user: ClubId } {
  const { s, start, fingerprint } = careerOn(seed)
  ok(s, { type: 'auto-complete-draft' })
  const w = s.world, user = w.userClubId!
  return { s, start, fingerprint, w, user }
}
/** Two purchases the user's budget covers together only partially, both waiting for the money. */
function twoAsks(s: Session): { x: Clone; y: Clone; nx: Negotiation; ny: Negotiation } {
  const w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  setBudget(w, user, 1500)
  rebase(s)
  harnessYes(s)
  const x = buyable(w, user), y = buyable(w, user, [x.id])
  const nx = toCloneTurn(s, toTerms(s, x, 1000))
  const ny = toCloneTurn(s, toTerms(s, y, 1000))
  step(s, nx)
  step(s, ny)
  if (nx.waiting?.money !== 'ask' || ny.waiting?.money !== 'ask') throw new Error('the purchases do not wait for the money')
  return { x, y, nx, ny }
}
/** An AI buyer at personal terms with one of the user's clones, its fee over its budget, asking the user to wait. */
function aiBuyerAsk(s: Session): { m: Clone; j: ClubId; n: Negotiation } {
  const w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  rebase(s)
  s.harness = { ...s.harness, taste: () => 20 }
  const m = sellable(w, user)
  const j = aiClubs(w)[0]!
  openNegotiation(s, j, m.id, { feeK: 1000 }, { limitK: RICH, need: { kind: 'squad-minimum' } })
  const n = lastNeg(w)
  ok(s, { type: 'accept', negotiationId: n.id })
  n.terms!.offerWageK = n.terms!.demandWageK
  setBudget(w, j, 0)
  rebase(s)
  step(s, n)
  if (n.waiting?.money !== 'ask') throw new Error('the AI buyer does not ask to wait')
  return { m, j, n }
}
function targetOf(s: Session, c: Clone): Target {
  const n = c.name
  return {
    cloneId: c.id, code: `${n.dnaCode}-${n.generation}`, display: `${n.firstName} ${n.dnaCode}-${n.generation}`,
    role: c.role, clubId: c.clubId, clubName: c.clubId === null ? '' : s.pack.clubById.get(c.clubId)?.name ?? '',
  }
}
function assertValid(s: Session, what: string): void {
  const errors = validateWorld(encodeWorld(s.world))
  if (errors.length) throw new Error(`${what}: ${JSON.stringify(errors)}`)
}

async function buildTwo(): Promise<TwoSave> {
  const { s, start, fingerprint, w, user } = base(yesSeed(2))
  const { x, y, nx, ny } = twoAsks(s)
  assertValid(s, 'two purchases waiting for the money')
  const d = pendingDecisions(s)
  if (d.length !== 1 || d[0]!.kind !== 'purchases-over-budget') throw new Error(`two purchases: decisions ${JSON.stringify(d)}`)
  const saved = await save(s, 'career-4151', start, fingerprint)
  return { ...saved, x: targetOf(s, x), y: targetOf(s, y), nxId: nx.id, nyId: ny.id, budget: w.clubs[user].finance.budgetK }
}

async function buildWaitRequest(): Promise<WaitRequestSave> {
  const { s, start, fingerprint } = base('e2e-1')
  const { m, j, n } = aiBuyerAsk(s)
  assertValid(s, 'AI buyer waiting for the money')
  const d = pendingDecisions(s)
  if (d.length !== 1 || d[0]!.kind !== 'wait-request') throw new Error(`wait request: decisions ${JSON.stringify(d)}`)
  const saved = await save(s, 'career-4152', start, fingerprint)
  return { ...saved, clone: targetOf(s, m), buyerId: j, buyerName: s.pack.clubById.get(j)?.name ?? '', negotiationId: n.id, feeK: n.fee!.agreedK ?? 0 }
}

async function buildAskWait(): Promise<AskWaitSave> {
  const { s, start, fingerprint, w, user } = base(yesSeed(1))
  rich(w, [user, ...aiClubs(w)])
  setBudget(w, user, 2000)
  rebase(s)
  harnessYes(s)
  const c = buyable(w, user)
  const n = toTerms(s, c, 1000)
  setBudget(w, user, 500)
  rebase(s)
  assertValid(s, 'terms ask over the budget')
  const d = pendingDecisions(s)
  if (d.length !== 1 || d[0]!.kind !== 'negotiation-reply') throw new Error(`terms ask: decisions ${JSON.stringify(d)}`)
  const saved = await save(s, 'career-4153', start, fingerprint)
  return { ...saved, clone: targetOf(s, c), negotiationId: n.id, feeK: 1000, budgetK: w.clubs[user].finance.budgetK }
}

let saves: Saves
test.beforeAll(async () => {
  test.setTimeout(300_000)
  if (ITALIAN) applyTexts('it', await loadTexts('it'))
  saves = { two: await buildTwo(), waitRequest: await buildWaitRequest(), askWait: await buildAskWait() }
})
test.afterAll(async () => {
  if (ITALIAN) applyTexts('en', await loadTexts('en'))
})

async function openSave(browser: Browser, baseURL: string | undefined, saved: Saved, device: typeof PHONE): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await newChosenContext(browser, { ...device, locale: LOCALE, baseURL: baseURL ?? SERVED })
  const page = await ctx.newPage()
  await resumeSave(page, saved)
  return { ctx, page }
}

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

async function expectTapHeight(locator: Locator, where: string): Promise<void> {
  const b = await locator.boundingBox()
  expect(b, `${where}: box`).not.toBeNull()
  expect.soft(b!.height, `${where}: at least 44 px tall`).toBeGreaterThanOrEqual(44)
}

async function toMarket(page: Page): Promise<void> {
  if (!(await page.getByTestId('screen-market').isVisible().catch(() => false))) await page.getByTestId('tab-market').tap()
  await expect(page.getByTestId('screen-market')).toBeVisible()
}

async function findTarget(page: Page, target: Target): Promise<void> {
  await toMarket(page)
  await page.getByTestId('tab-market-search').tap()
  await expect(page.getByTestId('market-search')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
  await page.getByTestId('input-market-name').fill(target.code.toLowerCase())
  await expect(page.getByTestId('market-count')).toHaveAttribute('data-count', '1', { timeout: 10_000 })
  await expect(page.getByTestId(`row-clone-${target.cloneId}`)).toBeVisible()
}

async function openNegotiations(page: Page): Promise<void> {
  await toMarket(page)
  await page.getByTestId('tab-market-negotiations').tap()
  await expect(page.getByTestId('market-negotiations')).toBeVisible()
}

/** The Home money notice's row for `negotiationId`, with its line read as plain text. */
async function moneyNoticeLine(page: Page, negotiationId: number, side: 'buyer' | 'seller', expected: string, tag: string): Promise<Locator> {
  const notice = page.getByTestId('money-notice')
  await expect(notice).toBeVisible({ timeout: 60_000 })
  const deal = notice.locator(`[data-testid="money-notice-deal"][data-negotiation="${negotiationId}"]`)
  await expect(deal).toBeVisible()
  await expect(deal).toHaveAttribute('data-side', side)
  expect.soft(norm(await deal.innerText()), `${tag}: the money notice line`).toContain(expected)
  return deal
}

test('UI-3473: two agreed purchases over the budget let the user choose who to buy now and who to ask to wait, and the held deal reads on Home and Market and cancels from Home, at both sizes', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const { x, y, nxId, nyId, budget } = saves.two
  const feeK = 1000
  for (const [tag, device] of DEVICES) {
    const { ctx, page } = await openSave(browser, baseURL, saves.two, device)
    try {
      const decision = page.locator('[data-testid="decision"][data-kind="purchases-over-budget"]')
      await expect(decision).toBeVisible({ timeout: 60_000 })
      await expect(decision).toHaveAttribute('data-budget', String(budget))
      const rows = decision.getByTestId('purchase-choice')
      await expect(rows).toHaveCount(2)
      const first = rows.nth(0), second = rows.nth(1)
      await expect(first).toHaveAttribute('data-negotiation', String(nxId))
      await expect(first).toHaveAttribute('data-clone', String(x.cloneId))
      await expect(second).toHaveAttribute('data-negotiation', String(nyId))
      await expect(second).toHaveAttribute('data-clone', String(y.cloneId))
      await expect(first.getByTestId('btn-decision-card')).toHaveText(x.display)
      await expect(second.getByTestId('btn-decision-card')).toHaveText(y.display)
      await expect(first.getByRole('radiogroup')).toHaveAttribute('aria-label', fmt(text('decision.purchases.choice'), { name: x.display }))
      await expect(second.getByRole('radiogroup')).toHaveAttribute('aria-label', fmt(text('decision.purchases.choice'), { name: y.display }))
      const head = decision.locator(':scope > p').first()
      expect.soft(norm(await head.innerText()), `${tag}: the budget line`).toBe(fmt(text('decision.purchases-over-budget'), { budget: formatMoney(budget) }))

      const radio = (row: Locator, action: 'buy' | 'wait' | 'drop', id: number) => row.getByTestId(`btn-purchase-${action}-${id}`)
      const buy1 = radio(first, 'buy', nxId), wait1 = radio(first, 'wait', nxId), drop1 = radio(first, 'drop', nxId)
      const buy2 = radio(second, 'buy', nyId), wait2 = radio(second, 'wait', nyId), drop2 = radio(second, 'drop', nyId)
      const initial = {
        buy1: await buy1.getAttribute('aria-checked'), wait1: await wait1.getAttribute('aria-checked'), drop1: await drop1.getAttribute('aria-checked'),
        buy2: await buy2.getAttribute('aria-checked'), wait2: await wait2.getAttribute('aria-checked'), drop2: await drop2.getAttribute('aria-checked'),
      }
      expect.soft(initial, `${tag}: the first purchase starts on Buy now and the second on Ask to wait`).toEqual({
        buy1: 'true', wait1: 'false', drop1: 'false', buy2: 'false', wait2: 'true', drop2: 'false',
      })
      await expect(buy1).toHaveAttribute('aria-checked', 'true')
      await expect(wait1).toHaveAttribute('aria-checked', 'false')
      await expect(drop1).toHaveAttribute('aria-checked', 'false')
      await expect(buy2).toHaveAttribute('aria-checked', 'false')
      await expect(wait2).toHaveAttribute('aria-checked', 'true')
      await expect(drop2).toHaveAttribute('aria-checked', 'false')
      await expect(buy1).toHaveText(text('decision.purchases.buy'))
      await expect(wait1).toHaveText(text('decision.purchases.wait'))
      await expect(drop1).toHaveText(text('decision.purchases.drop'))
      await expect(buy2).toHaveText(text('decision.purchases.buy'))
      await expect(wait2).toHaveText(text('decision.purchases.wait'))
      await expect(drop2).toHaveText(text('decision.purchases.drop'))

      const total = decision.getByTestId('purchase-total')
      const totalText = (spent: number) => fmt(text('decision.purchases.total'), { spent: formatMoney(spent), budget: formatMoney(budget) })
      expect.soft(norm(await total.innerText()), `${tag}: the total with the first bought and the second waiting`).toBe(totalText(feeK))
      await expect(total).not.toHaveClass(/text-danger/)
      const confirm = decision.getByTestId('btn-purchases-confirm')
      await expect(confirm).toBeEnabled()
      await expect(confirm).toHaveText(text('decision.purchases.confirm'))
      const note = decision.getByTestId('purchase-note')
      await expect(note).toHaveText(text('decision.purchases.note'))
      for (const r of await decision.locator('[role="radio"]').all()) await expectTapHeight(r, `${tag}: purchase choice`)
      await expectFits(page, '[data-testid="screen-home"]')
      await decision.scrollIntoViewIfNeeded()
      await shot(page, `purchases-decision-${tag}`)

      // Both bought now: the total goes over the budget and Confirm is disabled.
      await buy2.tap()
      await expect(buy2).toHaveAttribute('aria-checked', 'true')
      await expect(wait2).toHaveAttribute('aria-checked', 'false')
      expect.soft(norm(await total.innerText()), `${tag}: the total over the budget`).toBe(totalText(2 * feeK))
      await expect(total).toHaveClass(/text-danger/)
      await expect(total).toHaveClass(/font-semibold/)
      await expect(confirm).toBeDisabled()
      await expect(confirm).toHaveAttribute('aria-describedby', `purchase-total-${nxId}-${nyId}`)
      await expect(decision.getByTestId('purchase-note')).toHaveCount(0)
      await shot(page, `purchases-over-budget-${tag}`)

      // Back to the second asked to wait.
      await wait2.tap()
      await expect(wait2).toHaveAttribute('aria-checked', 'true')
      await expect(buy2).toHaveAttribute('aria-checked', 'false')
      expect.soft(norm(await total.innerText()), `${tag}: the total back within the budget`).toBe(totalText(feeK))
      await expect(total).not.toHaveClass(/text-danger/)
      await expect(confirm).toBeEnabled()
      await expect(note).toBeVisible()

      // Arrow keys move the first row's choice and keep focus on the selected key.
      await buy1.focus()
      await page.keyboard.press('ArrowRight')
      await expect(wait1).toHaveAttribute('aria-checked', 'true')
      await expect(buy1).toHaveAttribute('aria-checked', 'false')
      await expect(wait1).toBeFocused()
      await page.keyboard.press('ArrowLeft')
      await expect(buy1).toHaveAttribute('aria-checked', 'true')
      await expect(wait1).toHaveAttribute('aria-checked', 'false')
      await expect(buy1).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await expect(wait1).toHaveAttribute('aria-checked', 'true')
      await expect(wait1).toBeFocused()
      await page.keyboard.press('ArrowUp')
      await expect(buy1).toHaveAttribute('aria-checked', 'true')
      await expect(buy1).toBeFocused()
      expect.soft(norm(await total.innerText()), `${tag}: the total after the arrow keys`).toBe(totalText(feeK))
      await expect(confirm).toBeEnabled()
      await expect(note).toBeVisible()

      // Confirm buys the first now and asks the seller to wait for the second.
      await confirm.tap()
      await expect(decision).toHaveCount(0, { timeout: 60_000 })

      const ids = await openOwnSquad(page)
      expect(ids, `${tag}: the bought clone joins the squad`).toContain(x.cloneId)
      expect(ids, `${tag}: the waiting clone stays at his club`).not.toContain(y.cloneId)

      await page.getByTestId('tab-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const notice = page.getByTestId('money-notice')
      await expect(notice).toBeVisible({ timeout: 60_000 })
      expect.soft(norm((await notice.textContent()) ?? ''), `${tag}: the money notice title`).toContain(text('home.money.title'))
      const line = fmt(text('home.money.line'), { name: y.display, club: y.clubName, fee: formatCredits(feeK), until: untilOf(y.role) })
      const deal = await moneyNoticeLine(page, nyId, 'buyer', line, tag)
      await expect(deal).toHaveAttribute('data-clone', String(y.cloneId))
      const cancel = deal.getByTestId(`btn-money-cancel-${nyId}`)
      await expect(cancel).toHaveText(text('home.money.cancel'))
      await expectTapHeight(cancel, `${tag}: btn-money-cancel`)
      await expect(notice.getByTestId('money-notice-deal')).toHaveCount(1)
      await expectFits(page, '[data-testid="screen-home"]')
      await shot(page, `purchases-home-${tag}`)

      // Market shows the held deal: the Search row says it waits for the money and the talks keep it open.
      await findTarget(page, y)
      const row = page.locator('[data-testid="market-list"] > li').filter({ has: page.getByTestId(`row-clone-${y.cloneId}`) })
      const status = row.getByTestId('row-status')
      await expect(status).toHaveAttribute('data-state', 'agreed')
      await expect(status).toHaveText(text('market.status.waits-money'))
      await openNegotiations(page)
      const card = page.locator(`[data-testid="negotiation"][data-negotiation="${nyId}"]`)
      await expect(card).toBeVisible({ timeout: 60_000 })
      await expect(card).toHaveAttribute('data-side', 'buyer')
      await expect(card.getByTestId('negotiation-stage')).toHaveText(text('market.status.waits-money'))
      await shot(page, `purchases-market-${tag}`)

      // Cancel the held deal from Home: the notice goes.
      await page.getByTestId('tab-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await expect(page.getByTestId('money-notice')).toBeVisible()
      await page.getByTestId(`btn-money-cancel-${nyId}`).tap()
      await expect(page.getByTestId('money-notice')).toHaveCount(0, { timeout: 60_000 })
      await expect(page.getByTestId('money-notice-deal')).toHaveCount(0)
      await shot(page, `purchases-cancelled-${tag}`)
    } finally { await ctx.close() }
  }
})

test('UI-3474: an AI buyer short of money asks the user to wait, Wait holds the deal without Cancel and Refuse leaves no notice, at both sizes', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const { clone, buyerName, negotiationId, feeK } = saves.waitRequest
  const until = untilOf(clone.role)
  const requestText = fmt(text('decision.wait-request'), { club: buyerName, fee: formatMoney(feeK), name: clone.display, until })
  for (const [tag, device] of DEVICES) {
    const held = await openSave(browser, baseURL, saves.waitRequest, device)
    try {
      const page = held.page
      const decision = page.locator(`[data-testid="decision"][data-kind="wait-request"][data-negotiation="${negotiationId}"]`)
      await expect(decision).toBeVisible({ timeout: 60_000 })
      const line = decision.locator(':scope > p').first()
      expect.soft(norm(await line.innerText()), `${tag}: the wait request names the club, fee, clone and end`).toBe(requestText)
      const yes = decision.getByTestId(`btn-wait-yes-${negotiationId}`)
      const no = decision.getByTestId(`btn-wait-no-${negotiationId}`)
      await expect(yes).toHaveText(text('decision.wait-request.yes'))
      await expect(no).toHaveText(text('decision.wait-request.no'))
      await expectTapHeight(yes, `${tag}: btn-wait-yes`)
      await expectTapHeight(no, `${tag}: btn-wait-no`)
      await expectFits(page, '[data-testid="screen-home"]')
      await shot(page, `wait-request-${tag}`)

      await yes.tap()
      await expect(decision).toHaveCount(0, { timeout: 60_000 })
      const expected = fmt(text('home.money.line-theirs'), { name: clone.display, club: buyerName, fee: formatCredits(feeK), until })
      const deal = await moneyNoticeLine(page, negotiationId, 'seller', expected, tag)
      await expect(deal).toHaveAttribute('data-clone', String(clone.cloneId))
      await expect(deal.getByTestId(`btn-money-cancel-${negotiationId}`)).toHaveCount(0)
      await expect(page.getByTestId('money-notice').locator('[data-testid^="btn-money-cancel-"]')).toHaveCount(0)
      await expectFits(page, '[data-testid="screen-home"]')
      await shot(page, `wait-held-${tag}`)
    } finally { await held.ctx.close() }

    // The same save on a second page: Refuse ends the talks with no held notice.
    const refused = await openSave(browser, baseURL, saves.waitRequest, device)
    try {
      const page = refused.page
      const decision = page.locator(`[data-testid="decision"][data-kind="wait-request"][data-negotiation="${negotiationId}"]`)
      await expect(decision).toBeVisible({ timeout: 60_000 })
      await decision.getByTestId(`btn-wait-no-${negotiationId}`).tap()
      await expect(decision).toHaveCount(0, { timeout: 60_000 })
      await expect(page.getByTestId('money-notice')).toHaveCount(0)
      await expect(page.getByTestId('money-notice-deal')).toHaveCount(0)
      await expectFits(page, '[data-testid="screen-home"]')
      await shot(page, `wait-refused-${tag}`)
    } finally { await refused.ctx.close() }
  }
})

test('UI-3475: a purchase whose ask is above the budget refuses Accept and offers to ask the seller to wait on Home and in the terms sheet, holding the deal on a yes, at both sizes', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const { clone, negotiationId, feeK, budgetK } = saves.askWait
  const until = untilOf(clone.role)
  const refusedText = fmt(text('deal.accept-refused.insufficient-budget'), { fee: formatMoney(feeK), budget: formatMoney(budgetK) })
  for (const [tag, device] of DEVICES) {
    const { ctx, page } = await openSave(browser, baseURL, saves.askWait, device)
    try {
      const decision = page.locator(`[data-testid="decision"][data-kind="negotiation-reply"][data-negotiation="${negotiationId}"]`)
      await expect(decision).toBeVisible({ timeout: 60_000 })
      await expect(decision).toHaveAttribute('data-side', 'buyer')
      await expect(decision).toHaveAttribute('data-deal', 'purchase')
      await expect(decision).toHaveAttribute('data-clone', String(clone.cloneId))
      await expect(decision.getByTestId('deal-facts')).toHaveAttribute('data-stage', 'terms')
      const accept = decision.getByTestId(`btn-accept-${negotiationId}`)
      await expect(accept).toBeDisabled()
      await expect(accept).toHaveAttribute('aria-describedby', `accept-refused-${negotiationId}`)
      const refused = decision.getByTestId('deal-accept-refused')
      await expect(refused).toBeVisible()
      await expect(refused).toHaveAttribute('data-code', 'insufficient-budget')
      await expect(refused).toHaveAttribute('data-fee', String(feeK))
      await expect(refused).toHaveAttribute('data-budget', String(budgetK))
      await expect(refused).toHaveAttribute('data-committed', '0')
      expect.soft(norm(await refused.innerText()), `${tag}: Home Accept refusal`).toBe(refusedText)
      const homeAsk = decision.getByTestId(`btn-ask-wait-${negotiationId}`)
      await expect(homeAsk).toBeVisible()
      await expect(homeAsk).toBeEnabled()
      await expect(homeAsk).toHaveText(text('deal.ask-wait'))
      await expectTapHeight(homeAsk, `${tag}: Home btn-ask-wait`)
      await expectFits(page, '[data-testid="screen-home"]')
      await shot(page, `ask-wait-home-${tag}`)

      await decision.getByTestId(`btn-negotiate-n-${negotiationId}`).tap()
      const sheet = page.getByTestId('terms-sheet')
      await expect(sheet).toBeVisible()
      await expect(sheet).toHaveAttribute('data-negotiation', String(negotiationId))
      await expect(sheet).toHaveAttribute('data-turn', 'user')
      const sheetAccept = sheet.getByTestId('btn-terms-accept')
      await expect(sheetAccept).toBeDisabled()
      await expect(sheetAccept).toHaveAttribute('aria-describedby', 'terms-accept-refused')
      const sheetRefused = sheet.getByTestId('terms-accept-refused')
      await expect(sheetRefused).toBeVisible()
      await expect(sheetRefused).toHaveAttribute('data-code', 'insufficient-budget')
      await expect(sheetRefused).toHaveAttribute('data-fee', String(feeK))
      await expect(sheetRefused).toHaveAttribute('data-budget', String(budgetK))
      await expect(sheetRefused).toHaveAttribute('data-committed', '0')
      expect.soft(norm(await sheetRefused.innerText()), `${tag}: sheet Accept refusal`).toBe(refusedText)
      const sheetAsk = sheet.getByTestId(`btn-ask-wait-${negotiationId}`)
      await expect(sheetAsk).toBeVisible()
      await expect(sheetAsk).toBeEnabled()
      await expect(sheetAsk).toHaveText(text('deal.ask-wait'))
      await expectTapHeight(sheetAsk, `${tag}: sheet btn-ask-wait`)
      await expectFits(page, '[data-testid="terms-sheet"]')
      await shot(page, `ask-wait-sheet-${tag}`)

      // The sheet's key asks from the sheet on the phone; the Home key asks after closing the sheet in landscape.
      if (tag === 'phone') await sheetAsk.tap()
      else {
        await page.getByTestId('btn-terms-back').tap()
        await expect(sheet).toHaveCount(0)
        await homeAsk.tap()
      }
      await expect(page.getByTestId('terms-sheet')).toHaveCount(0)
      await expect(decision).toHaveCount(0, { timeout: 60_000 })
      const expected = fmt(text('home.money.line'), { name: clone.display, club: clone.clubName, fee: formatCredits(feeK), until })
      const deal = await moneyNoticeLine(page, negotiationId, 'buyer', expected, tag)
      await expect(deal).toHaveAttribute('data-clone', String(clone.cloneId))
      const cancel = deal.getByTestId(`btn-money-cancel-${negotiationId}`)
      await expect(cancel).toBeVisible()
      await expect(cancel).toHaveText(text('home.money.cancel'))
      await expectTapHeight(cancel, `${tag}: btn-money-cancel`)
      await expectFits(page, '[data-testid="screen-home"]')
      await shot(page, `ask-wait-held-${tag}`)
    } finally { await ctx.close() }
  }
})
