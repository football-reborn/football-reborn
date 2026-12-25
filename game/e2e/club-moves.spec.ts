// UI-2480…UI-2486, UI-1310, UI-1311: the Home's notice "Your club's market" lists the user's club's moves of the cut, newest first,
// and goes away after the next matchday while Market › Transfers keeps its lines. club-moves.ts plays a career of seed e2e-2 and
// saves it as the game does at five points: summer-window day 1 before any move of the user's club (UI-2486), a window day of
// season 1 with a sale, a purchase and a free signing in the cut, made on a copy of the first through the game's own commands
// (UI-2480, UI-2481, UI-2482, UI-2485), the first matchday after a pre-agreement of the user's club (UI-2483, UI-2484), a window
// day with an earlier move outside the cut and a recent one inside it (UI-1310, UI-1311), and a winter-window day with a loan ended
// early by the borrower and paid to the user's club (UI-3414). The spec places the saves on the device of an Android phone
// (360×780, DPR 3, touch), resumes them from Start and checks the notice at the phone and the MatePad in landscape (1200×673), and
// the returned loan at the MatePad in portrait (789×1084) too. `G248_RED=1` marks the rows as expected to fail, for the run on
// main's code, all but UI-2486, whose absence main's code already shows. `G248_SHOTS=<folder>` saves the notice as
// `club-moves-<size>.png` there, scrolled into view.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatMoney, matchdayDate, summerDayDate, winterDayDate } from '../src/i18n/t.ts'
import { clubMoves, type ClubMoves, type Line } from './club-moves.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, bootReady, expectFits, openTransfers, playMatchday } from './flow.ts'
import { place } from './season-saves.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const RED = process.env.G248_RED === '1'
const SHOTS = process.env.G248_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const
const RETURNED_SIZES = [
  ...SIZES,
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
/** A copy key the app has not yet added. */
const text = (k: string) => (en as Record<string, string>)[k]

const dateText = (d: Date): string => `${d.getUTCDate()} ${text(`month.${d.getUTCMonth()}`)}`

/** The line's date as the notice shows it. */
function lineDate(l: Line): string {
  if (l.kind === 'agreed' && l.joins) {
    const d = l.joins.window === 'winter' ? winterDayDate(l.joins.season, 1) : summerDayDate(l.joins.season, 1)
    return text('home.moves.moves-on').replace('{date}', dateText(d))
  }
  const d = l.window === 'summer' ? summerDayDate(l.season, l.day)
    : l.window === 'winter' ? winterDayDate(l.season, l.day)
    : l.window === 'season' ? matchdayDate(l.season, l.day)
    : summerDayDate(l.season, 1)
  return dateText(d)
}

/** One line of the notice at its place in the list, checked field by field. */
async function expectLine(scope: Locator, l: Line, index: number, tag: string): Promise<void> {
  const li = scope.getByTestId('club-move').nth(index)
  await expect.soft(li, `${tag}: the line`).toBeVisible()
  await expect.soft(li, `${tag}: data-kind`).toHaveAttribute('data-kind', l.kind)
  await expect.soft(li, `${tag}: data-clone`).toHaveAttribute('data-clone', String(l.cloneId))
  await expect.soft(li, `${tag}: data-club`).toHaveAttribute('data-club', l.club === null ? '' : String(l.club))
  await expect.soft(li, `${tag}: data-out`).toHaveAttribute('data-out', l.out ? 'true' : 'false')
  await expect.soft(li.getByTestId('club-move-tag'), `${tag}: the tag`).toHaveText(text(`home.moves.${l.kind}`))
  await expect.soft(li.locator(`[data-testid="btn-decision-card"][data-clone="${l.cloneId}"]`), `${tag}: the clone's name`).toBeVisible()
  await expect.soft(li.getByTestId('club-move-role'), `${tag}: the role`).toHaveText(text(`waits.role.${l.role}`))
  let clubName = ''
  if (l.club === null) {
    await expect.soft(li.getByTestId('club-move-free-agent'), `${tag}: a free agent`).toHaveText(text('home.moves.free-agent'))
  } else {
    const club = li.getByTestId(`btn-move-club-${l.club}`)
    await expect.soft(club, `${tag}: the club`).toBeVisible()
    clubName = ((await club.allTextContents())[0] ?? '').trim()
    const label = (l.out ? text('home.moves.to') : text('home.moves.from')).replace('{club}', clubName)
    await expect.soft(li, `${tag}: the club's line`).toContainText(label)
  }
  if (l.item === 'loan') {
    const share = l.share ?? 0
    const shareEl = li.getByTestId('club-move-share')
    await expect.soft(shareEl, `${tag}: the wage share`).toHaveAttribute('data-share', String(share))
    const shareText = (l.out ? text('home.moves.lent-share') : text('home.moves.borrowed-share'))
      .replace('{share}', String(share))
    await expect.soft(shareEl, `${tag}: the wage share's line`).toHaveText(shareText)
    await expect.soft(li.getByTestId('club-move-fee'), `${tag}: no fee on a loan`).toHaveCount(0)
  } else if (l.item === 'loan-return') {
    const paid = li.getByTestId('club-move-paid')
    if (l.paidK === undefined) {
      await expect.soft(paid, `${tag}: nothing paid`).toHaveCount(0)
    } else {
      await expect.soft(paid, `${tag}: what was paid`).toHaveAttribute('data-k', String(l.paidK))
      const paidText = l.kind === 'returned'
        ? text('home.moves.returned-paid').replace('{amount}', formatMoney(l.paidK))
        : text('home.moves.sent-back-paid').replace('{amount}', formatMoney(l.paidK))
      await expect.soft(paid, `${tag}: who paid whom`).toHaveText(paidText)
    }
    await expect.soft(li.getByTestId('club-move-fee'), `${tag}: no fee on a return`).toHaveCount(0)
    if (l.kind === 'returned') await expect.soft(li.getByTestId('club-move-not-playing'), `${tag}: why he returned`).toHaveText(text('home.moves.not-playing'))
    else await expect.soft(li.getByTestId('club-move-not-playing'), `${tag}: no note when sent back`).toHaveCount(0)
  } else {
    const fee = li.getByTestId('club-move-fee')
    await expect.soft(fee, `${tag}: the fee`).toHaveAttribute('data-k', String(l.feeK))
    if (l.feeK === 0) await expect.soft(fee, `${tag}: free`).toHaveText(text('news.free'))
  }
  await expect.soft(li.getByTestId('club-move-date'), `${tag}: the date`).toHaveText(lineDate(l))
}

test.describe('the Home holds the club\'s market notice of its moves since the last matchday, on the phone and the MatePad', () => {
  // each row resumes its own save, so a failing row leaves the others to run (a new worker places the saves again)
  let p: Page
  let career: ClubMoves

  /** Loads the Start screen and resumes the save, waiting for its Home and its newspaper. */
  async function resume(careerId: string): Promise<void> {
    await p.goto('/')
    await bootReady(p)
    await p.getByTestId(`btn-resume-${careerId}`).tap()
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    await expect(p.getByTestId('home-news')).toHaveAttribute('data-issue', /\S+/, { timeout: 120_000 })
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(900_000)
    career = await clubMoves()
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await p.goto('/')
    await bootReady(p)
    await place(p, career.quiet)
    await place(p, career.agreed)
    await place(p, career.window)
    await place(p, career.cut)
    await place(p, career.returned)
    await p.reload()
    await bootReady(p)
  })
  test.afterAll(async () => { await p.context().close() })
  // UI-2486 asserts an absence, which main's code, with no notice at all, already satisfies
  test.beforeEach(() => { test.fail(RED && !test.info().title.startsWith('UI-2486'), 'red on main\'s code') })

  test('UI-2486: the Home holds no notice of the club\'s market before any move of the user\'s club', async () => {
    test.setTimeout(300_000)
    await resize(p, PHONE.viewport)
    await resume(career.quiet.careerId)
    await expect(p.getByTestId('club-moves')).toHaveCount(0)
  })

  test('UI-2480: the Home holds the notice "Your club\'s market" with the sale\'s line newest first, whole inside its column, on the phone and the MatePad', async () => {
    test.setTimeout(300_000)
    const lines = career.window.lines
    const soldIndex = lines.findIndex((l) => l.kind === 'sold')
    expect(soldIndex, 'a sale in the window save').toBeGreaterThanOrEqual(0)
    await resume(career.window.careerId)
    for (const s of SIZES) {
      await resize(p, s.size)
      const notice = p.getByTestId('club-moves')
      await expect(notice, `${s.tag}: the notice`).toBeVisible()
      await expect.soft(notice.locator('h2'), `${s.tag}: the title`).toHaveText(text('home.moves.title'))
      const items = notice.getByTestId('club-move')
      await expect.soft(items, `${s.tag}: one line per move`).toHaveCount(lines.length)
      const clones = await items.evaluateAll((els) => els.map((e) => e.getAttribute('data-clone')))
      expect.soft(clones, `${s.tag}: the newest first`).toEqual(lines.map((l) => String(l.cloneId)))
      await expectLine(notice, lines[soldIndex], soldIndex, `${s.tag}, the sale`)
      await expectFits(p, '[data-testid="club-moves"]')
      if (SHOTS) {
        await notice.evaluate((el) => el.scrollIntoView({ block: 'start' }))
        await p.screenshot({ path: `${SHOTS}/club-moves-${s.tag}.png` })
      }
    }
  })

  test('UI-2481: the purchase\'s line shows the Signed tag, the clone\'s name and role, from the selling club, the fee and the date', async () => {
    test.setTimeout(300_000)
    const lines = career.window.lines
    const index = lines.findIndex((l) => l.kind === 'signed' && l.item === 'purchase')
    expect(index, 'a purchase in the window save').toBeGreaterThanOrEqual(0)
    const line = lines[index]
    expect(line.feeK, 'the purchase has a fee').toBeGreaterThan(0)
    await resume(career.window.careerId)
    for (const s of SIZES) {
      await resize(p, s.size)
      await expect(p.getByTestId('club-moves'), `${s.tag}: the notice`).toBeVisible()
      await expectLine(p.getByTestId('club-moves'), line, index, `${s.tag}, the purchase`)
    }
  })

  test('UI-2482: the free signing\'s line shows the Signed tag, the clone\'s name and role, a free agent, free and the date', async () => {
    test.setTimeout(300_000)
    const lines = career.window.lines
    const index = lines.findIndex((l) => l.kind === 'signed' && l.item === 'free-agent')
    expect(index, 'a free signing in the window save').toBeGreaterThanOrEqual(0)
    const line = lines[index]
    expect(line.club, 'a free agent has no club').toBeNull()
    expect(line.feeK, 'a free signing has no fee').toBe(0)
    await resume(career.window.careerId)
    for (const s of SIZES) {
      await resize(p, s.size)
      await expect(p.getByTestId('club-moves'), `${s.tag}: the notice`).toBeVisible()
      await expectLine(p.getByTestId('club-moves'), line, index, `${s.tag}, the free signing`)
    }
  })

  test('UI-2485: the sold clone\'s name opens his card, his buying club\'s name opens its squad, and Back returns to the Home with the notice', async () => {
    test.setTimeout(300_000)
    const lines = career.window.lines
    const index = lines.findIndex((l) => l.kind === 'sold')
    expect(index, 'a sale in the window save').toBeGreaterThanOrEqual(0)
    const line = lines[index]
    expect(line.club, 'the sale has a buying club').not.toBeNull()
    const clubId = line.club!
    await resize(p, PHONE.viewport)
    await resume(career.window.careerId)
    await expect(p.getByTestId('club-moves'), 'the notice').toBeVisible()
    const li = p.getByTestId('club-moves').getByTestId('club-move').nth(index)
    await li.locator(`[data-testid="btn-decision-card"][data-clone="${line.cloneId}"]`).tap()
    const card = p.getByTestId('dialog-card')
    await expect(card).toBeVisible()
    await expect.soft(card).toHaveAttribute('data-clone', String(line.cloneId))
    await p.getByTestId('btn-card-close').tap()
    await expect(p.getByTestId('dialog-card')).toHaveCount(0)
    const club = li.getByTestId(`btn-move-club-${clubId}`)
    const clubName = ((await club.allTextContents())[0] ?? '').trim()
    await club.tap()
    await expect(p.getByTestId('screen-squad')).toBeVisible()
    await expect.soft(p.getByTestId('screen-squad').locator('h1'), 'the club\'s squad title').toHaveText(clubName)
    await p.getByTestId('btn-back').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await expect(p.getByTestId('club-moves')).toBeVisible()
  })

  test('UI-2483: the pre-agreement is listed as Agreed with the clone\'s name and role, from the selling club, the fee and the day he moves on', async () => {
    test.setTimeout(300_000)
    const lines = career.agreed.lines
    const index = lines.findIndex((l) => l.kind === 'agreed')
    expect(index, 'a pre-agreement in the agreed save').toBeGreaterThanOrEqual(0)
    const line = lines[index]
    await resize(p, PHONE.viewport)
    await resume(career.agreed.careerId)
    await expect(p.getByTestId('club-moves'), 'the notice').toBeVisible()
    await expectLine(p.getByTestId('club-moves'), line, index, 'the agreed line')
  })

  test('UI-2484: the notice goes away after the next matchday while Transfers still lists the pre-agreement', async () => {
    test.setTimeout(300_000)
    const line = career.agreed.lines.find((l) => l.kind === 'agreed')
    expect(line, 'a pre-agreement in the agreed save').toBeDefined()
    await resize(p, PHONE.viewport)
    await resume(career.agreed.careerId)
    await expect(p.getByTestId('club-moves'), 'the notice before the matchday').toBeVisible()
    const issue = (await p.getByTestId('home-news').getAttribute('data-issue')) ?? ''
    expect(issue, 'the newspaper loaded').not.toBe('')
    await answerDecisions(p)
    await playMatchday(p)
    await expect(p.getByTestId('screen-home')).toBeVisible()
    // the issue tag cannot be the signal: a cup day can follow the matchday, and the matchday's issue is published when the cup day ends
    await expect.poll(async () => ((await p.getByTestId('home-news').getAttribute('data-issue')) ?? '') !== ''
      && (await p.getByTestId('club-moves').count()) === 0, { message: 'no notice after the next matchday', timeout: 120_000 }).toBe(true)
    await openTransfers(p)
    await expect(p.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    const keys = p.locator('[data-testid="tt-120"] .sr-only p[data-row^="deal:"]')
    await expect.poll(async () => (await keys.evaluateAll((els) => els.map((e) => e.getAttribute('data-row') ?? '')))
      .some((k) => k.endsWith(`-${line!.cloneId}`)), { message: 'the pre-agreement on Transfers', timeout: 60_000 }).toBe(true)
  })

  test('UI-1310: the notice lists only the cut\'s moves and its key below the list opens all this season\'s moves, on the phone and the MatePad', async () => {
    test.setTimeout(300_000)
    const lines = career.cut.lines
    const all = career.cut.all
    expect(lines.length, 'a recent move in the cut').toBeGreaterThan(0)
    expect(all.length, 'an earlier move outside the cut').toBeGreaterThan(lines.length)
    const earlier = all.find((l) => !lines.some((x) => JSON.stringify(x) === JSON.stringify(l)))
    expect(earlier, 'an earlier move of the season').toBeDefined()
    await resume(career.cut.careerId)
    for (const s of SIZES) {
      await resize(p, s.size)
      const notice = p.getByTestId('club-moves')
      await expect(notice, `${s.tag}: the notice`).toBeVisible()
      await expect.soft(notice.locator('h2'), `${s.tag}: the title`).toHaveText(text('home.moves.title'))
      const items = notice.getByTestId('club-move')
      await expect.soft(items, `${s.tag}: one line per move of the cut`).toHaveCount(lines.length)
      const clones = await items.evaluateAll((els) => els.map((e) => e.getAttribute('data-clone')))
      expect.soft(clones, `${s.tag}: the newest first`).toEqual(lines.map((l) => String(l.cloneId)))
      await expectLine(notice, lines[0], 0, `${s.tag}, the first move`)
      const key = notice.getByTestId('btn-moves-all')
      await expect.soft(key, `${s.tag}: the key`).toBeVisible()
      await expect.soft(key, `${s.tag}: the key's text`).toHaveText(text('home.moves.all'))
      const list = notice.locator('ul.moves-list')
      const listBox = await list.boundingBox(), keyBox = await key.boundingBox()
      expect.soft(listBox && keyBox && keyBox.y >= listBox.y + listBox.height - 1, `${s.tag}: the key below the list`).toBe(true)
      await expectFits(p, '[data-testid="club-moves"]')
      if (SHOTS) {
        await notice.evaluate((el) => el.scrollIntoView({ block: 'start' }))
        await p.screenshot({ path: `${SHOTS}/club-moves-${s.tag}.png` })
      }
    }
  })

  test('UI-1311: the key opens Market › Negotiations on Completed with all the season\'s moves, Open switches back and Back returns to the notice', async () => {
    test.setTimeout(300_000)
    const all = career.cut.all
    await resize(p, PHONE.viewport)
    await resume(career.cut.careerId)
    await expect(p.getByTestId('club-moves'), 'the notice').toBeVisible()
    await p.getByTestId('btn-moves-all').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await expect(p.getByTestId('tab-market-negotiations')).toHaveAttribute('aria-selected', 'true')
    const completedBtn = p.getByTestId('btn-negotiations-completed')
    await expect(completedBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(p.getByTestId('btn-negotiations-open')).toHaveAttribute('aria-pressed', 'false')
    const list = p.getByTestId('negotiations-completed')
    await expect(list).toBeVisible()
    await expect(list.getByTestId('club-move')).toHaveCount(all.length)
    const clones = await list.getByTestId('club-move').evaluateAll((els) => els.map((e) => e.getAttribute('data-clone')))
    expect(clones, 'all the season\'s moves, newest first').toEqual(all.map((l) => String(l.cloneId)))
    for (let i = 0; i < all.length; i++) await expectLine(list, all[i], i, `completed line ${i}`)
    await p.getByTestId('btn-negotiations-open').tap()
    await expect(p.getByTestId('btn-negotiations-open')).toHaveAttribute('aria-pressed', 'true')
    await expect(completedBtn).toHaveAttribute('aria-pressed', 'false')
    await expect(p.getByTestId('negotiations-completed')).toHaveCount(0)
    await expect(p.locator('[data-testid="negotiations-none"], [data-testid="negotiations-waiting"], [data-testid="negotiations-theirs"], [data-testid="negotiations-ended"]').first()).toBeVisible()
    await p.getByTestId('btn-back').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await expect(p.getByTestId('club-moves')).toBeVisible()
  })

  test('UI-3414: the Home lists a loan ended early by the borrower as Back from loan, with the borrower, why he was sent back and the money paid, at the phone and the MatePad in landscape and portrait', async () => {
    test.setTimeout(300_000)
    const lines = career.returned.lines
    const index = lines.findIndex((l) => l.kind === 'returned')
    expect(index, 'a loan-return to the user\'s club in the returned save').toBeGreaterThanOrEqual(0)
    const line = lines[index]
    expect(line.club, 'the borrower').not.toBeNull()
    expect(line.paidK, 'what the borrower paid').toBeGreaterThan(0)
    await resume(career.returned.careerId)
    for (const s of RETURNED_SIZES) {
      await resize(p, s.size)
      const notice = p.getByTestId('club-moves')
      await expect(notice, `${s.tag}: the notice`).toBeVisible()
      await expectLine(notice, line, index, `${s.tag}, the return`)
      const li = notice.getByTestId('club-move').nth(index)
      await expect.soft(li.getByTestId('club-move-tag'), `${s.tag}: the tag`).toHaveText(text('home.moves.returned'))
      await expect.soft(li.getByTestId(`btn-move-club-${line.club}`), `${s.tag}: the borrower`).toBeVisible()
      await expect.soft(li.getByTestId('club-move-not-playing'), `${s.tag}: why he returned`).toHaveText(text('home.moves.not-playing'))
      await expect.soft(li, `${s.tag}: the money paid`).toContainText(formatMoney(line.paidK!))
      await expectFits(p, '[data-testid="club-moves"]')
      if (SHOTS) {
        await notice.evaluate((el) => el.scrollIntoView({ block: 'start' }))
        await p.screenshot({ path: `${SHOTS}/returned-${s.tag}.png` })
      }
    }
  })
})
