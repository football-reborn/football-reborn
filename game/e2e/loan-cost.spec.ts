// G437: a loan asked in the winter window shows the user's part until the season's end, on the LoanSheet and on its own row while
// the offer waits (specs/game-ui-loans.tsv UI-3478). A career on seed e2e-1 on the two-league world is played in Node to the winter
// window's first day, where the loanable clone, his wage and the cost of 25% of it for the 19 matchdays left are found; the save
// `career-3478` is placed on an Android phone (360×780, DPR 3, touch), resumed, and his card's Offer sheet is checked at the phone
// and the MatePad in landscape (1200×673). `G433_SHOTS=<folder>` saves the sheet before the ask as
// `loan-choose-<size>.png` and while the offer waits as `loan-wait-<size>.png` there.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import { expect, test, type Locator, type Page } from '@playwright/test'
import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'

import {
  applyCommand, buildPackIndex, coachListView, createCareer, generateWorld, harnessAnswer, managerNameView, nextStep, passDeadline,
  pendingDecisions, runQuery, sizeNeeds, todaysFriendly, worldDrawView, worldSizesView,
  type AlmanacRecord, type ClubId, type Command, type Session,
} from '../../packages/engine/src/index.ts'
import { en } from '../src/i18n/en.ts'
import { formatMoney } from '../src/i18n/t.ts'
import { sizedFingerprint, type CareerStart } from '../src/persistence/envelope.ts'
import { MATCHDAYS, WINTER_AFTER_MATCHDAY } from '../src/worker/protocol.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady, resumeSave, toLoanTab } from './flow.ts'
import { copyOf } from './one-sale.ts'
import { save, type Saved } from './season-saves.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')
const SEED = 'e2e-1'
const SHOTS = process.env.G433_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

interface WinterLoan {
  saved: Saved
  cloneId: number
  code: string
  wageK: number
  share: number
  costK: number
  matchdays: number
}

function apply(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

/** The winter-window day 1 career on the two-league world, its loanable clone and the 25% cost for the matchdays left. */
async function prepareWinterLoan(): Promise<WinterLoan> {
  const runtime = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'build/runtime-pack.json.gz'))).toString('utf8')) as RuntimePack
  const clubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/almanac/clubs.json'), 'utf8')) as AlmanacClubs
  const pin = JSON.parse(fs.readFileSync(path.join(ROOT, 'game/official-almanac.json'), 'utf8')) as Record<string, string>
  const almanac: AlmanacRecord = {
    name: pin.name, repo: pin.repo, commit: pin.commit, fingerprint: pin.fingerprint, version: pin.version ?? null, description: pin.description ?? '',
  }
  let pack = buildPackIndex(runtime, pin.fingerprint)
  const sizeRow = worldSizesView(pack.pack, null).sizes.find((r) => r.leagues === 2 && !r.secunda)
  if (!sizeRow) throw new Error('no two-league size without Liga Secunda')
  const size = { areas: [...sizeRow.areas], secunda: sizeRow.secunda }
  const needs = sizeNeeds(pack.pack, size)
  const lacks = Object.values(needs.players).some((r) => r.generated > 0) || needs.coaches.generated > 0 || needs.clubs.some((c) => c.generated > 0)
  let worldClubs = clubs, fingerprint = pin.fingerprint, generated: CareerStart['generated'] | undefined
  if (lacks) {
    const g = generateWorld({ almanac: runtime, almanacClubs: clubs, official: runtime, officialClubs: clubs, size, seed: SEED })
    fingerprint = sizedFingerprint(pin.fingerprint, size, SEED)
    pack = buildPackIndex(g.pack, fingerprint)
    worldClubs = g.clubs
    generated = g.added
  }
  const redraws = Array.from({ length: size.areas.length }, () => 0)
  const draw = worldDrawView(pack, SEED, redraws, size)
  const coach = coachListView(pack, SEED).coaches[0].coachId
  const firstName = managerNameView(pack, SEED, coach, 0)!.firstName
  const start: CareerStart = {
    seed: SEED, userClubId: draw.suggested, coach, firstName, league: 0, redraws,
    size: { areas: [...size.areas], secunda: size.secunda }, ...(generated ? { generated } : {}),
  }
  const s = createCareer(pack, {
    seed: SEED, league: 0, userClubId: draw.suggested as ClubId, clubs: worldClubs, coach, firstName, redraws, size, almanac,
  })
  if ('error' in s) throw new Error(`${SEED}: ${s.error}`)
  apply(s, { type: 'auto-complete-draft' })
  s.harness = { userAi: true }
  const w = s.world
  for (let n = 0; n < 100000; n++) {
    if (w.phase.kind === 'winter-window') break
    if (w.phase.kind === 'season-end') throw new Error('the season ended before the winter window')
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') throw new Error(`stopped: ${step.stop} before the winter window`)
    if ('stop' in step && passDeadline(s)) continue
    const cmd = 'stop' in step ? harnessAnswer(s) : step
    if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply(s, { type: 'play-friendly' })
    apply(s, cmd)
  }
  if (w.phase.kind !== 'winter-window' || w.phase.day !== 1) throw new Error(`not on winter-window day 1: ${JSON.stringify(w.phase)}`)
  delete s.harness
  for (let n = 0; n < 50 && pendingDecisions(s).length > 0; n++) apply(s, harnessAnswer(s))
  if (pendingDecisions(s).length > 0) throw new Error(`a ${pendingDecisions(s)[0].kind} decision waits in the winter window`)
  const user = w.userClubId as ClubId
  const share = 25
  const matchdays = MATCHDAYS - WINTER_AFTER_MATCHDAY
  const clones = Object.values(w.clones)
    .filter((c) => c && c.clubId !== null && c.clubId !== user && c.contract && c.contract.wageK > 0)
    .sort((a, b) => a.id - b.id)
  for (const c of clones) {
    const card = runQuery(s, { type: 'clone', cloneId: c.id })
    if (card.kind !== 'clone-card') continue
    if (card.loan !== null || card.loanOffer?.refusal !== null || card.talks?.bar != null) continue
    if (card.row.wageK === null || card.row.wageK <= 0) continue
    const copy = copyOf(s)
    if (!applyCommand(copy, { type: 'open-negotiation', cloneId: c.id, loanShare: share }).ok) continue
    const wageK = card.row.wageK
    const costK = Math.round((wageK * share) / 100) * matchdays
    const saved = await save(s, 'career-3478', start, fingerprint)
    return { saved, cloneId: c.id, code: `${c.name.dnaCode}-${c.name.generation}`, wageK, share, costK, matchdays }
  }
  throw new Error('no loanable clone of another club in the winter window')
}

let played: Promise<WinterLoan> | null = null
/** The career's winter loan, played once a run. */
const winterLoan = (): Promise<WinterLoan> => (played ??= prepareWinterLoan())

/** At each size: `at` brought to the centre, `check` run and, with G433_SHOTS, the screen saved as `<screen>-<size>.png`; the
 *  phone's size after. */
async function atSizes(p: Page, screen: string, at: Locator, check: () => Promise<void>): Promise<void> {
  for (const s of SIZES) {
    await resize(p, s.size)
    await at.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(150)
    await test.step(`${screen} at the ${s.tag}`, check)
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true })
      await p.screenshot({ path: `${SHOTS}/${screen}-${s.tag}.png` })
    }
  }
  await resize(p, PHONE.viewport)
}

test.describe('a loan asked in the winter window shows what the user would pay until the season\'s end', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let loan: WinterLoan

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    loan = await winterLoan()
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await p.goto('/')
    await bootReady(p)
    await resumeSave(p, loan.saved)
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.winter-window'], { day: 1 }))
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-3478: the LoanSheet says the user pays his share until the season\'s end for the 19 matchdays left, and while the offer waits it shows the cost on its own row, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(300_000)
    // Market › Search narrowed to the loanable clone by his code
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-search').tap()
    await expect(p.getByTestId('market-search')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    const field = p.getByTestId('input-market-name')
    await field.fill('', { timeout: 10_000 })
    await field.pressSequentially(loan.code.toLowerCase())
    await expect(p.getByTestId('market-count')).toHaveAttribute('data-count', '1', { timeout: 10_000 })
    const row = p.getByTestId(`row-clone-${loan.cloneId}`)
    await expect(row).toHaveCount(1)
    await row.scrollIntoViewIfNeeded()
    await row.tap()
    const card = p.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-clone', String(loan.cloneId))
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    await expect(card.getByTestId('card-name')).toBeVisible()
    await card.getByTestId('btn-card-offer').tap()
    await toLoanTab(p)
    const sheet = p.getByTestId('loan-dialog')
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('data-clone', String(loan.cloneId))
    await expect(sheet).toHaveAttribute('data-side', 'buyer')
    await expect(sheet).toHaveAttribute('data-turn', 'user')
    await expect(sheet.getByTestId('loan-until')).toHaveText(fill(en['loan.until-in'], { season: 1 }))
    await expect(sheet.getByTestId('loan-until')).toHaveAttribute('data-season', '1')
    await expect(sheet.getByTestId('loan-wage')).toHaveAttribute('data-k', String(loan.wageK * MATCHDAYS))
    await sheet.getByTestId(`loan-share-${loan.share}`).tap()
    await expect(sheet.getByTestId(`loan-share-${loan.share}`)).toHaveAttribute('aria-pressed', 'true')
    const sends = sheet.getByTestId('loan-sends')
    const youPay = sheet.getByTestId('loan-you-pay')
    const expected = fill(en['loan.sends-left'], { share: loan.share, pay: formatMoney(loan.costK) })
    await expect(sends).toHaveAttribute('data-share', String(loan.share))
    await expect(sends).toHaveText(expected)
    await expect(youPay).toHaveAttribute('data-k', String(loan.costK))
    await expect(youPay).toHaveText(formatMoney(loan.costK))
    await expect(sends.getByTestId('loan-you-pay')).toHaveCount(1)
    await expect(youPay.locator('svg.credits')).toHaveCount(1)
    await expect(sheet.getByTestId('loan-cost-left')).toHaveCount(0)
    await atSizes(p, 'loan-choose', sends, async () => {
      await expect(sends).toHaveAttribute('data-share', String(loan.share))
      await expect(sends).toHaveText(expected)
      await expect(youPay).toHaveAttribute('data-k', String(loan.costK))
      await expect(youPay).toHaveText(formatMoney(loan.costK))
      await expect(sheet.getByTestId('loan-cost-left')).toHaveCount(0)
    })
    // send the ask; the card's Offer becomes Negotiate and opens the waiting LoanSheet with the cost on its own row
    await sheet.getByTestId('btn-loan-ask').tap()
    await expect(sheet).toHaveCount(0)
    const negotiate = card.getByTestId('btn-card-negotiate')
    await expect(negotiate).toBeVisible({ timeout: 30_000 })
    await expect(negotiate).toHaveText(en['decisions.negotiate'])
    await negotiate.tap()
    const waiting = p.getByTestId('loan-dialog')
    await expect(waiting).toBeVisible()
    await expect(waiting).toHaveAttribute('data-clone', String(loan.cloneId))
    await expect(waiting).toHaveAttribute('data-side', 'buyer')
    await expect(waiting).toHaveAttribute('data-turn', 'other')
    await expect(waiting.getByTestId('loan-offer')).toHaveAttribute('data-share', String(loan.share))
    await expect(waiting.getByTestId('loan-sends')).toHaveCount(0)
    const costLeft = waiting.getByTestId('loan-cost-left')
    const label = waiting.locator('dt').filter({ hasText: en['loan.cost-left'] })
    await expect(label).toHaveCount(1)
    await expect(costLeft).toHaveAttribute('data-k', String(loan.costK))
    await expect(costLeft).toHaveText(formatMoney(loan.costK))
    await atSizes(p, 'loan-wait', costLeft, async () => {
      await expect(label).toBeVisible()
      await expect(costLeft).toBeVisible()
      await expect(costLeft).toHaveAttribute('data-k', String(loan.costK))
      await expect(costLeft).toHaveText(formatMoney(loan.costK))
    })
  })
})
