// WM-41, WM-99: a full squad blocks no talks. At 32 eligible clones Market's Offer, the fee talks and the terms sheet still open
// and say the deal waits for a free place; an agreed purchase, signing or loan reads its waits-place line on Home's place notice,
// the news, Market › Negotiations, the terms and loan sheets and the player card; the buyer may withdraw from the deal, and a
// release completes the waiting deal while the squad stays at 32. Each state is checked at the phone (360×780) and at the MatePad
// in landscape (1200×673). `G302_SHOTS=<folder>` saves each state as `<name>-<phone|landscape>.png`.
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test'

import {
  WM39, ageOf, applyCommand, buildDerived, demand, harnessAnswer, inTalks, marketDay, nextStep, openNegotiation, releaseKeepsSquad, setClub, stepNegotiation,
  type Clone, type ClubId, type Command, type Negotiation, type Session,
} from '../../packages/engine/src/index.ts'
import { waitsParams } from '../src/app/offer.ts'
import { en } from '../src/i18n/en.ts'
import { careerOn } from './boards-saves.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady, expectFits, openOwnSquad } from './flow.ts'
import { place, save, type Saved } from './season-saves.ts'
import { newChosenContext } from './context.ts'

const MAX = 32
const SHOTS = process.env.G302_SHOTS
const PHONE_SIZE = PHONE.viewport
const LANDSCAPE = MATEPAD_LANDSCAPE.viewport
const DEVICES = [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE]] as const

/** Copy read as a plain string, so this file typechecks before the keys the code step adds exist. */
const text = (key: string): string => (en as Record<string, string>)[key] ?? ''
const fmt = (template: string, params: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
const norm = (value: string): string => value.replace(/\s+/g, ' ').trim()

/** The last day a wait for a place in the summer window of season 1 names. */
const untilOf = (role: Clone['role']): string => waitsParams({ role, window: 'summer', season: 1, place: true }).until
const newsWaitLine = (name: string, role: Clone['role']): string =>
  `${name} agrees terms. Your squad is full, so the move waits for a free place. By ${untilOf(role)}, or the deal falls through.`

interface Target {
  cloneId: number
  /** The code and generation the Market's Name field finds, as `card-moves.ts` searches it. */
  code: string
  /** The name the sheets and Home print: first name and code with the generation. */
  display: string
  /** The name the news prints: first name and code. */
  short: string
  role: Clone['role']
  clubId: number | null
  clubName: string
}
interface BeforeSave extends Saved {
  terms: Target
  termsNegotiationId: number
  fee: Target
  feeNegotiationId: number
  offer: Target
}
interface WaitingSave extends Saved {
  purchase: Target
  purchaseNegotiationId: number
  free: Target
  freeNegotiationId: number
  releasableId: number
}
interface LoanSave extends Saved {
  loan: Target
  loanNegotiationId: number
}
interface NextSave extends Saved {
  free: Target
  signed: Target
}
interface PlaceSaves { before: BeforeSave; waiting: WaitingSave; loan: LoanSave; next: NextSave }

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${JSON.stringify(r.rejection)}`)
}
const eligible = (w: Session['world'], c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squad = (w: Session['world'], k: ClubId | null) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c)).sort((a, b) => a.id - b.id)
const aiClubs = (w: Session['world']) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const lastNeg = (w: Session['world']): Negotiation => {
  const n = w.market?.negotiations.at(-1)
  if (!n) throw new Error('no negotiation was opened')
  return n
}
const step = (s: Session, n: Negotiation, day = 1) => stepNegotiation(s, n, false, day, marketDay(s.world, s.derived))

function join(w: Session['world'], c: Clone, k: ClubId): void {
  setClub(w, c, k)
  c.contract = { wageK: 10, untilSeason: w.season + 1, academy: false }
  c.freeSeasons = 0
}
/** The user's club brought by hand to 32 eligible clones, free agents first, then outfield clones of other AI clubs. */
function fill(w: Session['world'], k: ClubId): void {
  const donors = () => [
    ...squad(w, null),
    ...aiClubs(w).filter((x) => x !== k).flatMap((x) => squad(w, x)),
  ].filter((c) => c.role !== 'P' && !inTalks(w, c.id) && !c.loan && !c.contract?.academy && (c.clubId === null || releaseKeepsSquad(w, c)))
  while (squad(w, k).length < MAX) {
    const c = donors()[0]
    if (!c) throw new Error(`no clone to bring club ${k} to ${MAX}`)
    join(w, c, k)
  }
  if (squad(w, k).length !== MAX) throw new Error(`club ${k} has ${squad(w, k).length} clones`)
}
function buyable(w: Session['world'], user: ClubId, exclude: number[] = []): Clone {
  const c = aiClubs(w).flatMap((k) => squad(w, k)).filter((x) => x.clubId !== user && !inTalks(w, x.id) && !x.loan && x.contract !== null
    && !x.contract.academy && x.joinedSeason !== w.season && releaseKeepsSquad(w, x) && !exclude.includes(x.id)).sort((a, b) => a.id - b.id)[0]
  if (!c) throw new Error('no AI club clone the user may buy')
  return c
}
function expiringFor(w: Session['world'], exclude: number[] = []): Clone {
  const c = aiClubs(w).flatMap((k) => squad(w, k)).filter((x) => x.role !== 'P' && x.clubId !== w.userClubId && !inTalks(w, x.id) && !x.loan
    && x.contract !== null && !x.contract.academy && x.joinedSeason !== w.season && !exclude.includes(x.id)).sort((a, b) => a.id - b.id)[0]
  if (!c) throw new Error('no expiring AI clone')
  c.contract = { wageK: c.contract!.wageK, untilSeason: w.season, academy: false }
  return c
}
function freeAgentFor(w: Session['world'], exclude: number[] = []): Clone {
  const c = squad(w, null).filter((x) => x.role !== 'P' && !inTalks(w, x.id) && !exclude.includes(x.id))[0]
  if (!c) throw new Error('no outfield free agent')
  return c
}
function loanableFor(w: Session['world'], user: ClubId, exclude: number[] = []): Clone {
  const c = aiClubs(w).flatMap((k) => squad(w, k)).filter((x) => x.role !== 'P' && x.clubId !== user && !inTalks(w, x.id) && !x.loan && x.contract !== null
    && !x.contract.academy && x.joinedSeason !== w.season && releaseKeepsSquad(w, x) && !exclude.includes(x.id)).sort((a, b) => a.id - b.id)[0]
  if (!c) throw new Error('no AI club clone the user may loan')
  return c
}
function releasableFor(w: Session['world'], user: ClubId): Clone {
  const c = squad(w, user).filter((x) => !inTalks(w, x.id) && !x.loan && releaseKeepsSquad(w, x))[0]
  if (!c) throw new Error('no user clone he may release')
  return c
}
function targetOf(s: Session, c: Clone): Target {
  const n = c.name
  return {
    cloneId: c.id, code: `${n.dnaCode}-${n.generation}`, display: `${n.firstName} ${n.dnaCode}-${n.generation}`, short: `${n.firstName} ${n.dnaCode}`,
    role: c.role, clubId: c.clubId, clubName: c.clubId === null ? '' : s.pack.clubById.get(c.clubId)?.name ?? '',
  }
}
function base(seed: string): { s: Session; start: Parameters<typeof save>[2]; fingerprint: string; w: Session['world']; user: ClubId } {
  const { s, start, fingerprint } = careerOn(seed)
  ok(s, { type: 'auto-complete-draft' })
  const w = s.world, user = w.userClubId!
  // the seller and the clone answer yes, so a purchase reaches its waiting state in one command
  s.harness = { ...s.harness, answerU: () => 0, taste: () => 20 }
  return { s, start, fingerprint, w, user }
}
/** A purchase opened at the user's 32 and carried to personal terms with the clone's ask waiting for the user. */
function toTerms(s: Session, user: ClubId, c: Clone): Negotiation {
  openNegotiation(s, user, c.id, { feeK: Math.max(1, c.marketValueK) }, null, marketDay(s.world, s.derived), 1)
  const n = lastNeg(s.world)
  step(s, n)
  return n
}

async function buildBefore(): Promise<BeforeSave> {
  const { s, start, fingerprint, w, user } = base('e2e-1')
  fill(w, user)
  s.derived = buildDerived(w)
  const a = buyable(w, user)
  const b = buyable(w, user, [a.id])
  const c = buyable(w, user, [a.id, b.id])
  const nA = toTerms(s, user, a)
  openNegotiation(s, user, c.id, { feeK: Math.max(1, c.marketValueK) }, null, marketDay(w, s.derived), 1)
  const nC = lastNeg(w)
  const saved = await save(s, 'career-3160', start, fingerprint)
  return { ...saved, terms: targetOf(s, a), termsNegotiationId: nA.id, fee: targetOf(s, c), feeNegotiationId: nC.id, offer: targetOf(s, b) }
}

async function buildWaiting(): Promise<WaitingSave> {
  const { s, start, fingerprint, w, user } = base('e2e-1')
  fill(w, user)
  s.derived = buildDerived(w)
  const p = buyable(w, user)
  const f = freeAgentFor(w, [p.id])
  const n = toTerms(s, user, p)
  ok(s, { type: 'accept', negotiationId: n.id })
  const d = demand(w, s.derived, f.id)
  ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: d.wageK, years: d.years })
  const nf = lastNeg(w)
  step(s, nf, 3)   // WM-97: a free agent answers two window days after the opening
  w.phase = { kind: 'summer-window', day: 3 }   // the answer is told on the page of day 3, as advancing there would
  const rel = releasableFor(w, user)
  const saved = await save(s, 'career-3161', start, fingerprint)
  return { ...saved, purchase: targetOf(s, p), purchaseNegotiationId: n.id, free: targetOf(s, f), freeNegotiationId: nf.id, releasableId: rel.id }
}

async function buildLoan(): Promise<LoanSave> {
  const { s, start, fingerprint, w, user } = base('e2e-1')
  fill(w, user)
  s.derived = buildDerived(w)
  const l = loanableFor(w, user)
  ok(s, { type: 'open-negotiation', cloneId: l.id, loanShare: 25 })
  const nl = lastNeg(w)
  step(s, nl)
  const saved = await save(s, 'career-3164', start, fingerprint)
  return { ...saved, loan: targetOf(s, l), loanNegotiationId: nl.id }
}

/** The career played by the engine, the user's club by the AI rule, to the first day of the winter window. */
function playToWinter(s: Session): void {
  const w = s.world, own = s.harness
  s.harness = { userAi: true }
  for (let n = 0; w.phase.kind !== 'winter-window'; n++) {
    if (n > 2000 || w.phase.kind === 'season-end') throw new Error('season 1 did not reach its winter window')
    const next = nextStep(s, 'season-end')
    if ('stop' in next && next.stop !== 'decision') throw new Error(`stopped: ${next.stop}`)
    ok(s, 'stop' in next ? harnessAnswer(s) : next)
  }
  s.harness = own
}

/** A save at winter-window day 1 with 32 eligible clones, an expiring AI clone for the Free in summer panel and a pending pre-contract arrival. */
async function buildNext(): Promise<NextSave> {
  const { s, start, fingerprint, w, user } = base('e2e-1')
  playToWinter(s)
  fill(w, user)
  s.derived = buildDerived(w)
  const a = expiringFor(w)
  const b = expiringFor(w, [a.id])
  ;(w.pendingTransfers ??= []).push({
    cloneId: b.id, buyerId: user, sellerId: b.clubId!, feeK: 0, wageK: 100, years: 2, agreedSeason: w.season,
    agreedMatchday: 19, window: 'summer', season: w.season + 1, bidders: 1, preContract: true,
  })
  const saved = await save(s, 'career-3490', start, fingerprint)
  return { ...saved, free: targetOf(s, a), signed: targetOf(s, b) }
}

let saves: PlaceSaves
test.beforeAll(async () => {
  test.setTimeout(300_000)
  saves = { before: await buildBefore(), waiting: await buildWaiting(), loan: await buildLoan(), next: await buildNext() }
})

/** Places a save on the device and resumes it from Start, as home-g286.spec.ts does. */
async function resumeSave(page: Page, saved: Saved): Promise<void> {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await bootReady(page)
  await place(page, saved)
  await page.reload()
  await bootReady(page)
  await page.getByTestId(`btn-resume-${saved.careerId}`).tap()
  const failed = page.locator(`[data-testid="career-error-${saved.careerId}"]`)
  await expect(page.locator('[data-testid="screen-home"], [data-testid="career-error-' + saved.careerId + '"]').first()).toBeVisible({ timeout: 120_000 })
    .catch((e: Error) => { throw new Error(`${e.message}\npage errors: ${errors.join(' | ') || 'none'}`) })
  if (await failed.count()) throw new Error(`the resume failed: ${await failed.textContent()} ${errors.join(' | ')}`)
  if (await page.getByTestId('sacking-sheet').isVisible().catch(() => false)) return
  if (await page.getByTestId('btn-resumed-close').isVisible().catch(() => false)) await page.getByTestId('btn-resumed-close').tap()
}

async function openSave(browser: Browser, baseURL: string | undefined, saved: Saved, device: typeof PHONE): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await newChosenContext(browser, { ...device, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
  const page = await ctx.newPage()
  await resumeSave(page, saved)
  return { ctx, page }
}

const shot = async (page: Page, name: string): Promise<void> => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

async function atBoth(page: Page, name: string, fn: (tag: 'phone' | 'landscape') => Promise<void>): Promise<void> {
  for (const [tag, size] of [['phone', PHONE_SIZE], ['landscape', LANDSCAPE]] as const) {
    await page.setViewportSize(size)
    await page.waitForTimeout(300)
    await fn(tag)
    await shot(page, `${name}-${tag}`)
  }
  await page.setViewportSize(PHONE_SIZE)
  await page.waitForTimeout(300)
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
  const field = page.getByTestId('input-market-name')
  await field.fill(target.code.toLowerCase())
  await expect(page.getByTestId('market-count')).toHaveAttribute('data-count', '1', { timeout: 10_000 })
  await expect(page.getByTestId(`row-clone-${target.cloneId}`)).toBeVisible()
}

async function openNegotiations(page: Page): Promise<void> {
  await toMarket(page)
  await page.getByTestId('tab-market-negotiations').tap()
  await expect(page.getByTestId('market-negotiations')).toBeVisible()
}

async function openTermsFromMarket(page: Page, negotiationId: number): Promise<Locator> {
  await openNegotiations(page)
  const card = page.locator(`[data-testid="negotiation"][data-negotiation="${negotiationId}"]`)
  await expect(card).toBeVisible({ timeout: 60_000 })
  await card.getByTestId(`btn-negotiate-${negotiationId}`).tap()
  const sheet = page.getByTestId('terms-sheet')
  await expect(sheet).toBeVisible()
  return sheet
}

async function openCardBySearch(page: Page, target: Target): Promise<Locator> {
  await findTarget(page, target)
  await page.getByTestId(`row-clone-${target.cloneId}`).tap()
  const card = page.getByTestId('dialog-card')
  await expect(card).toBeVisible()
  await expect(card).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
  return card
}

/** Page 100's rows as the reader gives them, all written. */
async function newsText(page: Page): Promise<string> {
  const tt = page.getByTestId('tt-100')
  await expect(tt).toBeVisible({ timeout: 60_000 })
  const scroll = tt.getByTestId('tt-scroll')
  if (await scroll.isVisible().catch(() => false)) await scroll.tap()
  const rows = tt.locator('.sr-only p')
  await expect.poll(async () => rows.count(), { timeout: 30_000 }).toBeGreaterThan(0)
  return norm((await rows.allTextContents()).join(' '))
}

const homePlaceLine = (t: Target): string =>
  t.clubId === null ? `${t.display} joins when you have a free place, by ${untilOf(t.role)}.` : `${t.display} from ${t.clubName} joins when you have a free place, by ${untilOf(t.role)}.`

test('UI-3160: at 32 the Offer sheet, the fee talks and the terms sheet open and show the full-squad line, with no accept refusal, at both sizes', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const { ctx, page } = await openSave(browser, baseURL, saves.before, PHONE)
  try {
    await atBoth(page, 'before', async (tag) => {
      await expect(page.getByTestId('place-notice'), `${tag}: no place notice before any deal waits`).toHaveCount(0)

      // A first offer's sheet at 32: the Offer key is open and the sheet names the full squad.
      await findTarget(page, saves.before.offer)
      await expect(page.getByTestId('market-squad')).toHaveAttribute('data-count', '32')
      const offerKey = page.getByTestId(`btn-market-offer-${saves.before.offer.cloneId}`)
      await expect(offerKey).toBeEnabled()
      await offerKey.tap()
      const offer = page.getByTestId('offer-sheet')
      await expect(offer).toBeVisible()
      // the sheet opens on Loan for a clone listed for loan alone
      await offer.getByTestId('tab-offer-transfer').tap()
      const offerPanel = offer.getByTestId('negotiation-dialog')
      const offerLine = offerPanel.getByTestId('deal-squad-full')
      await expect(offerLine).toBeVisible()
      expect.soft(norm(await offerLine.innerText()), `${tag}: Offer sheet full-squad line`).toBe(fmt(text('deal.squad-full'), {}))
      await expect(offerPanel.getByTestId('fee-accept-refused')).toHaveCount(0)
      await expectFits(page, '[data-testid="offer-sheet"]')
      await shot(page, `offer-${tag}`)
      await page.getByTestId('btn-fee-back').tap()
      await expect(offer).toHaveCount(0)

      // The terms sheet of a fee agreed at 32: the line stands above the keys, and Accept is not refused.
      const terms = await openTermsFromMarket(page, saves.before.termsNegotiationId)
      const termsLine = terms.getByTestId('deal-squad-full')
      await expect(termsLine).toBeVisible()
      expect.soft(norm(await termsLine.innerText()), `${tag}: terms sheet full-squad line`).toBe(fmt(text('deal.squad-full'), {}))
      await expect(terms.getByTestId('btn-terms-accept')).toBeEnabled()
      await expect(terms.getByTestId('terms-accept-refused')).toHaveCount(0)
      await expectFits(page, '[data-testid="terms-sheet"]')
      await page.getByTestId('btn-terms-back').tap()

      // An open fee negotiation at 32: the same line in the negotiation dialog.
      await openNegotiations(page)
      const feeCard = page.locator(`[data-testid="negotiation"][data-negotiation="${saves.before.feeNegotiationId}"]`)
      await expect(feeCard).toBeVisible({ timeout: 60_000 })
      await feeCard.getByTestId(`btn-negotiate-${saves.before.feeNegotiationId}`).tap()
      const dialog = page.getByTestId('negotiation-dialog')
      await expect(dialog).toBeVisible()
      const dialogLine = dialog.getByTestId('deal-squad-full')
      await expect(dialogLine).toBeVisible()
      expect.soft(norm(await dialogLine.innerText()), `${tag}: fee dialog full-squad line`).toBe(fmt(text('deal.squad-full'), {}))
      await expect(dialog.getByTestId('fee-accept-refused')).toHaveCount(0)
      await expectFits(page, '[data-testid="negotiation-dialog"]')
      await page.getByTestId('btn-fee-back').tap()
      await expect(dialog).toHaveCount(0)
    })
  } finally { await ctx.close() }
})

test('UI-3161: an agreed purchase waiting for a place reads its line on Home, the news, Market, the terms sheet and the card, at both sizes', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const { purchase, free, purchaseNegotiationId } = saves.waiting
  const { ctx, page } = await openSave(browser, baseURL, saves.waiting, PHONE)
  try {
    await atBoth(page, 'waiting', async (tag) => {
      await page.getByTestId('tab-home').tap()
      const notice = page.getByTestId('place-notice')
      await expect(notice).toBeVisible()
      // the heading is written in capitals by the stylesheet
      expect.soft(norm((await notice.textContent()) ?? ''), `${tag}: Home place notice`).toContain(text('home.place.title'))
      expect.soft(norm(await notice.innerText()), `${tag}: the purchase's place line`).toContain(homePlaceLine(purchase))
      expect.soft(norm(await notice.innerText()), `${tag}: the free agent's place line`).toContain(homePlaceLine(free))
      const squadKey = notice.getByTestId('btn-place-squad')
      await expect(squadKey).toHaveText('Go to Squad')
      await expectTapHeight(squadKey, `${tag}: btn-place-squad`)
      await expectFits(page, '[data-testid="screen-home"]')
      await notice.scrollIntoViewIfNeeded()
      await shot(page, `home-${tag}`)

      const news = await newsText(page)
      // the user accepted the purchase's terms himself, so the clone's answer in the news is the free agent's alone
      expect.soft(news, `${tag}: news answer for the free agent`).toContain(newsWaitLine(free.short, free.role))

      await findTarget(page, purchase)
      const row = page.locator('[data-testid="market-list"] > li').filter({ has: page.getByTestId(`row-clone-${purchase.cloneId}`) })
      const status = row.getByTestId('row-status')
      await expect(status).toHaveAttribute('data-state', 'agreed')
      await expect(status).toHaveText('Agreed · waits for a place in your squad')

      await openNegotiations(page)
      const card = page.locator(`[data-testid="negotiation"][data-negotiation="${purchaseNegotiationId}"]`)
      await expect(card).toBeVisible({ timeout: 60_000 })
      await expect(card.getByTestId('negotiation-stage')).toHaveText(`Agreed. Waits for a place in your squad, by ${untilOf(purchase.role)}`)

      const terms = await openTermsFromMarket(page, purchaseNegotiationId)
      const line = terms.getByTestId('terms-waits')
      await expect(line).toBeVisible()
      expect.soft(norm(await line.innerText()), `${tag}: terms sheet waits-place line`).toBe(fmt(text('terms.waits-place'), { name: purchase.display, until: untilOf(purchase.role) }))
      const walk = terms.getByTestId('btn-terms-walk-away'), toSquad = terms.getByTestId('btn-terms-to-squad')
      await expect(walk).toHaveText('Withdraw from the deal')
      await expect(toSquad).toHaveText('Go to Squad')
      await expect(terms.getByTestId('btn-terms-accept')).toHaveCount(0)
      await expect(terms.getByTestId('btn-terms-counter')).toHaveCount(0)
      await expectTapHeight(walk, `${tag}: btn-terms-walk-away`)
      await expectTapHeight(toSquad, `${tag}: btn-terms-to-squad`)
      await expectFits(page, '[data-testid="terms-sheet"]')
      await shot(page, `terms-${tag}`)
      await page.getByTestId('btn-terms-back').tap()

      const player = await openCardBySearch(page, purchase)
      const waits = player.getByTestId('card-waits')
      await expect(waits).toBeVisible()
      expect.soft(norm(await waits.innerText()), `${tag}: player card waits-place line`).toBe(`Agreed. Joins when you have a free place, by ${untilOf(purchase.role)}.`)
      await expectFits(page, '[data-testid="dialog-card"]')
      await page.getByTestId('btn-card-close').tap()
      await expect(player).toHaveCount(0)
    })
  } finally { await ctx.close() }
})

test('UI-3162: Withdraw from the deal closes a purchase waiting for a place, keeps the squad at 32 and removes its Home line, at both sizes', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const { purchase, free, purchaseNegotiationId } = saves.waiting
  for (const [tag, device] of DEVICES) {
    const { ctx, page } = await openSave(browser, baseURL, saves.waiting, device)
    try {
      const terms = await openTermsFromMarket(page, purchaseNegotiationId)
      const walk = terms.getByTestId('btn-terms-walk-away'), toSquad = terms.getByTestId('btn-terms-to-squad')
      await expect(terms.getByTestId('terms-waits')).toHaveText(fmt(text('terms.waits-place'), { name: purchase.display, until: untilOf(purchase.role) }))
      await expect(walk).toHaveText('Withdraw from the deal')
      await expect(toSquad).toHaveText('Go to Squad')
      await expectTapHeight(walk, `${tag}: btn-terms-walk-away`)
      await expectTapHeight(toSquad, `${tag}: btn-terms-to-squad`)
      await expectFits(page, '[data-testid="terms-sheet"]')
      await walk.tap()
      await expect(terms).toHaveCount(0)
      await expect(page.locator(`[data-testid="negotiation"][data-negotiation="${purchaseNegotiationId}"]`)).toHaveCount(0)

      await page.getByTestId('btn-negotiations-ended').tap()
      const ended = page.locator(`[data-testid="negotiation-ended"][data-negotiation="${purchaseNegotiationId}"]`)
      await expect(ended).toBeVisible({ timeout: 30_000 })
      await expect(ended).toHaveAttribute('data-end', 'walked-away')
      await expect(page.getByTestId('market-squad')).toHaveAttribute('data-count', '32')

      await page.getByTestId('tab-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const notice = page.getByTestId('place-notice')
      await expect(notice).toBeVisible()
      await expect(notice).not.toContainText(purchase.display)
      await expect(notice).toContainText(free.display)
      await expectFits(page, '[data-testid="screen-home"]')
    } finally { await ctx.close() }
  }
})

test('UI-3163: Go to Squad opens the squad, and a Release completes the waiting purchase while the squad stays at 32, at both sizes', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const { purchase, free, releasableId } = saves.waiting
  for (const [tag, device] of DEVICES) {
    const { ctx, page } = await openSave(browser, baseURL, saves.waiting, device)
    try {
      const notice = page.getByTestId('place-notice')
      await expect(notice).toBeVisible()
      const squadKey = notice.getByTestId('btn-place-squad')
      await expect(squadKey).toHaveText('Go to Squad')
      await expectTapHeight(squadKey, `${tag}: btn-place-squad`)
      await squadKey.tap()
      await expect(page.getByTestId('screen-squad')).toBeVisible()
      const ids = await openOwnSquad(page)
      expect(ids, `${tag}: the releasable clone is in the squad list`).toContain(releasableId)
      await page.getByTestId(`open-card-${releasableId}`).tap()
      const card = page.getByTestId('dialog-card')
      await expect(card).toBeVisible()
      await expect(card).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
      await card.getByTestId('btn-card-release').tap()
      const confirm = page.getByTestId('dialog-release')
      await expect(confirm).toBeVisible()
      await confirm.getByTestId('btn-release-confirm').tap()
      await expect(card.getByTestId('card-released')).toBeVisible({ timeout: 60_000 })
      await card.getByTestId('btn-card-close').tap()

      await page.getByTestId('tab-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const after = page.getByTestId('place-notice')
      await expect(after).toBeVisible()
      await expect(after).not.toContainText(purchase.display)
      await expect(after).toContainText(free.display)
      await expectFits(page, '[data-testid="screen-home"]')

      await openNegotiations(page)
      await expect(page.getByTestId('market-squad')).toHaveAttribute('data-count', '32')
      await page.getByTestId('btn-negotiations-completed').tap()
      const done = page.getByTestId('negotiations-completed').locator(`[data-testid="club-move"][data-clone="${purchase.cloneId}"]`)
      await expect(done).toBeVisible({ timeout: 30_000 })
    } finally { await ctx.close() }
  }
})

test('UI-3164: a loan waiting for a place reads its line and keys on the loan sheet, opens Squad and may be withdrawn, at both sizes', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const { loan, loanNegotiationId } = saves.loan
  for (const [tag, device] of DEVICES) {
    const { ctx, page } = await openSave(browser, baseURL, saves.loan, device)
    try {
      const notice = page.getByTestId('place-notice')
      await expect(notice).toBeVisible()
      await expect(notice).toContainText(homePlaceLine(loan))
      const news = await newsText(page)
      expect.soft(news, `${tag}: news answer for the loan`).toContain(newsWaitLine(loan.short, loan.role))

      await openNegotiations(page)
      const card = page.locator(`[data-testid="negotiation"][data-negotiation="${loanNegotiationId}"]`)
      await expect(card).toBeVisible({ timeout: 60_000 })
      await card.getByTestId(`btn-negotiate-${loanNegotiationId}`).tap()
      const sheet = page.getByTestId('loan-dialog')
      await expect(sheet).toBeVisible()
      const line = sheet.getByTestId('loan-waits')
      await expect(line).toBeVisible()
      expect.soft(norm(await line.innerText()), `${tag}: loan sheet waits-place line`).toBe(fmt(text('terms.waits-place'), { name: loan.display, until: untilOf(loan.role) }))
      const walk = sheet.getByTestId('btn-loan-walk-away'), toSquad = sheet.getByTestId('btn-loan-to-squad')
      await expect(walk).toHaveText('Withdraw from the deal')
      await expect(toSquad).toHaveText('Go to Squad')
      await expect(sheet.getByTestId('btn-loan-accept')).toHaveCount(0)
      await expect(sheet.getByTestId('btn-loan-counter')).toHaveCount(0)
      await expect(sheet.getByTestId('btn-loan-ask')).toHaveCount(0)
      await expectTapHeight(walk, `${tag}: btn-loan-walk-away`)
      await expectTapHeight(toSquad, `${tag}: btn-loan-to-squad`)
      await expectFits(page, '[data-testid="loan-dialog"]')
      await toSquad.tap()
      await expect(sheet).toHaveCount(0)
      await expect(page.getByTestId('screen-squad')).toBeVisible()
    } finally { await ctx.close() }
  }

  // The same loan's Withdraw from the deal closes it and leaves the squad at 32.
  const { ctx, page } = await openSave(browser, baseURL, saves.loan, PHONE)
  try {
    await openNegotiations(page)
    const card = page.locator(`[data-testid="negotiation"][data-negotiation="${loanNegotiationId}"]`)
    await expect(card).toBeVisible({ timeout: 60_000 })
    await card.getByTestId(`btn-negotiate-${loanNegotiationId}`).tap()
    const sheet = page.getByTestId('loan-dialog')
    await expect(sheet).toBeVisible()
    await sheet.getByTestId('btn-loan-walk-away').tap()
    await expect(sheet).toHaveCount(0)
    await expect(page.locator(`[data-testid="negotiation"][data-negotiation="${loanNegotiationId}"]`)).toHaveCount(0)
    await expect(page.getByTestId('market-squad')).toHaveAttribute('data-count', '32')
  } finally { await ctx.close() }
})


test('UI-3490: at 32 in the winter window the Free in summer panel shows no full-squad line, and a signed pre-contract shows in Squad arrivals', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const { ctx, page } = await openSave(browser, baseURL, saves.next, PHONE)
  try {
    const card = await openCardBySearch(page, saves.next.free)
    const offerKey = page.getByTestId('btn-card-offer')
    await expect(offerKey).toBeEnabled()
    await offerKey.tap()
    const offer = page.getByTestId('offer-sheet')
    await expect(offer).toBeVisible()
    await offer.getByTestId('tab-offer-free').tap()
    const terms = page.getByTestId('terms-sheet')
    await expect(terms).toBeVisible()
    await expect(terms.getByTestId('terms-pre-contract')).toHaveText(en['terms.pre-contract'])
    await expect(terms.getByTestId('deal-squad-full')).toHaveCount(0)
    await expect(terms.getByTestId('btn-terms-offer')).toBeEnabled()
    await expectFits(page, '[data-testid="offer-sheet"]')
    await terms.getByTestId('btn-terms-back').tap()
    await expect(offer).toHaveCount(0)
    await page.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)

    await openOwnSquad(page)
    const arrivals = page.getByTestId('section-arrivals')
    const tag = arrivals.getByTestId(`pick-${saves.next.signed.cloneId}`).getByTestId('joins-tag')
    await expect(tag).toHaveText(en['lineup.joins.free'])
    await expect(tag).toHaveAttribute('data-free', 'true')
    await expect(tag).toHaveAttribute('data-window', 'summer')
    await expect(arrivals.getByTestId(`pick-${saves.next.signed.cloneId}`)).toBeDisabled()
  } finally { await ctx.close() }
})
