// UI-2650…UI-2654; WM-92, WM-97, WM-99, WM-245: a free agent may be signed on a matchday and joins as the next window opens. The save
// `early` is season 1's matchday 5, where the spec signs the planned free agent: his Search row and card say he joins in the winter
// window, his terms sheet says he hears other clubs too before he answers, and as matchday 6 is played his ended talk, Search row,
// card, Squad arrival, Home notice and newspaper answer show the pending signing. The save `late` is season 1's matchday 20 (after
// the winter window), where a signing agreed now joins next summer. Every screen is checked at the phone (360×780) and the MatePad
// in landscape (1200×673) with no sideways scroll; `G250_SHOTS=<folder>` saves each as `<screen>-<phone|landscape>.png`.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatDayMonth, winterDayDate } from '../src/i18n/t.ts'
import { seasonK } from '../src/components/wage.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import {
  answerDecisions, bootReady, closeFilters, goKey, homeAfter, homeSettled, lineupAutoPick, openEnded, openFilters, openOwnSquad, playCupDay, playMatchday,
} from './flow.ts'
import { freeSigningSaves, type FreeSigningSaves } from './free-signing-plan.ts'
import { place } from './season-saves.ts'
import { newChosenContext } from './context.ts'
import { atSizesOf, expectNoSidewaysScroll, expectShown, expectKeys } from './layout.ts'

const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const
const SHOTS = process.env.G250_SHOTS
/** A catalogue key's text. */
const T = (key: string): string => (en as Record<string, string>)[key]
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

const atSizes = atSizesOf(SIZES, SHOTS)

/** The Market's Search pane. */
async function toMarketSearch(p: Page): Promise<void> {
  if (!(await p.getByTestId('screen-market').isVisible())) await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible({ timeout: 60_000 })
}

/** the search's Free agents switch, waits for the list it answers, and closes the filters' sheet. */
async function freeAgents(p: Page, on: boolean): Promise<void> {
  await openFilters(p, 'market')
  const check = p.getByTestId('check-market-free')
  if ((await check.isChecked()) !== on) await check.tap()
  await expect(check).toBeChecked({ checked: on })
  await expect.poll(async () => ({
    current: await p.getByTestId('market-list').getAttribute('data-current'),
    freeOnly: (JSON.parse((await p.getByTestId('market-list').getAttribute('data-filter')) || '{}') as Record<string, unknown>).freeOnly,
  })).toMatchObject({ current: 'true', freeOnly: on })
  await closeFilters(p, 'market')
}

/** A clone's row in Search, tapping Show more until the list holds it. */
async function findRow(p: Page, id: number): Promise<Locator> {
  const row = p.getByTestId(`row-clone-${id}`)
  for (let i = 0; i < 60 && !(await row.count()); i++) {
    const more = p.getByTestId('btn-market-more')
    if (await more.isVisible()) await more.tap()
    else await p.waitForTimeout(250)
  }
  await expect(row).toHaveCount(1)
  await row.scrollIntoViewIfNeeded()
  return row
}

/** The rows of a teletext page whose key starts with `prefix`, joined over their wrapped rows, keyed by the deal's key. */
async function deals(p: Page, testId: string, prefix: string): Promise<Map<string, string>> {
  const rows = await p.getByTestId(testId).locator(`.sr-only p[data-row^="${prefix}"]`)
    .evaluateAll((els) => els.map((e) => [e.getAttribute('data-row')!, e.textContent ?? ''] as const))
  const out = new Map<string, string>()
  for (const [key, text] of rows) {
    const deal = key.replace(/:\d+$/, '')
    out.set(deal, `${out.get(deal) ?? ''} ${text}`.replace(/\s+/g, ' ').trim())
  }
  return out
}

/** Picks the lineup again when the fill cannot mend it, as the Home's Play holds it. */
async function fixLineup(p: Page): Promise<void> {
  const go = p.locator('[data-testid="tab-continue"]')
  if (await go.getAttribute('data-hold') === 'lineup') {
    await p.getByTestId('tab-squad').tap()
    await expect(p.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
    await lineupAutoPick(p)
    await expect(p.getByTestId('tactics-unsaved')).toHaveCount(0)
    await p.getByTestId('tab-home').tap()
  }
}

test.describe('a free agent signed on a matchday joins as the next window opens', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let p2: Page
  let plan: FreeSigningSaves
  let negId = 0
  let newsName = ''

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(1_800_000)
    plan = await freeSigningSaves()
    const baseURL = process.env.GAME_URL ?? 'http://127.0.0.1:2101'
    const ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    p = await ctx.newPage()
    await p.goto('/')
    await bootReady(p)
    await place(p, plan.early)
    await p.reload()
    await bootReady(p)
    await p.getByTestId(`btn-resume-${plan.early.careerId}`).tap()
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    const ctx2 = await newChosenContext(browser, { ...PHONE, baseURL })
    p2 = await ctx2.newPage()
    await p2.goto('/')
    await bootReady(p2)
    await place(p2, plan.late)
    await p2.reload()
    await bootReady(p2)
    await p2.getByTestId(`btn-resume-${plan.late.careerId}`).tap()
    await expect(p2.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  })

  test.afterAll(async () => {
    await p?.context().close()
    await p2?.context().close()
  })

  test('UI-2650: on matchday 5 the Market says signings agreed now take effect in the winter window, and a free agent\'s row and card offer him with the window he would join in, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(900_000)
    await toMarketSearch(p)
    await freeAgents(p, true)
    const row = await findRow(p, plan.cloneId)
    newsName = (await row.getByTestId('row-name').innerText()).trim().replace(/-\d+$/, '')
    const joins = row.getByTestId('row-joins')
    await expect(joins).toHaveAttribute('data-window', 'winter')
    await expect(joins).toHaveText(T('signing.joins.winter'))
    const key = p.getByTestId(`btn-market-offer-${plan.cloneId}`)
    await expect(key).toHaveAttribute('data-kind', 'sign')
    // with the window closed the sentence stands under the Why key
    await p.getByTestId('btn-market-why').tap()
    await expect(p.getByTestId('market-joins')).toBeVisible()
    await expect(p.getByTestId('market-joins')).toHaveText(fill(T('market.joins.winter'), { season: 1 }))
    await atSizes(p, 'row', row, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(row, row.getByTestId('row-name'), key, joins)
      await expectKeys(key, 'free-signing row key')
    })
    await row.tap()
    const card = p.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-clone', String(plan.cloneId))
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    const sign = card.getByTestId('btn-card-sign')
    const cardJoins = card.getByTestId('card-signing-joins')
    await expect(cardJoins).toHaveAttribute('data-window', 'winter')
    await expect(cardJoins).toHaveText(T('signing.joins.winter'))
    await expect(card.getByTestId('card-offer-reason')).toHaveCount(0)
    await atSizes(p, 'card', cardJoins, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(cardJoins, card.getByTestId('card-name'), sign)
      await expectKeys(sign, 'free-signing card key')
    })
  })

  test('UI-2651: his terms sheet says he joins in the winter window and hears other clubs before he answers; an offer at the plan\'s wage and length leaves the open talk listed, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(900_000)
    const card = p.getByTestId('dialog-card')
    await card.getByTestId('btn-card-sign').tap()
    const sheet = p.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    const joins = sheet.getByTestId('terms-joins')
    await expect(joins).toHaveAttribute('data-window', 'winter')
    await expect(joins).toHaveText(T('fee.joins.winter'))
    await expect(sheet.getByTestId('terms-answer')).toHaveText(T('terms.answer-pre-contract'))
    const wage = seasonK(plan.wageK)
    await sheet.getByTestId('input-terms-wage').fill(String(wage))
    await sheet.getByTestId(`btn-terms-years-${plan.years}`).tap()
    await expect(sheet.getByTestId(`btn-terms-years-${plan.years}`)).toHaveAttribute('aria-pressed', 'true')
    const offer = sheet.getByTestId('btn-terms-offer')
    await expect(offer).toHaveAttribute('data-k', String(wage))
    await expect(offer).toHaveAttribute('data-years', String(plan.years))
    await atSizes(p, 'terms', joins, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(joins, sheet.getByTestId('terms-demand'), offer)
      await expectKeys(offer, 'terms offer key')
    })
    await offer.tap()
    await expect(sheet).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)

    await p.getByTestId('tab-market-negotiations').tap()
    const talk = p.locator(`[data-testid="negotiation"][data-clone="${plan.cloneId}"][data-side="buyer"]`)
    await expect(talk).toBeVisible()
    await expect(talk).toHaveAttribute('data-kind', 'free-agent')
    negId = Number(await talk.getAttribute('data-negotiation'))
    await talk.getByTestId(`btn-negotiate-${negId}`).tap()
    const open = p.getByTestId('terms-sheet')
    await expect(open).toBeVisible()
    const openJoins = open.getByTestId('terms-joins')
    await expect(openJoins).toHaveAttribute('data-window', 'winter')
    await expect(openJoins).toHaveText(T('fee.joins.winter'))
    const waiting = open.getByTestId('terms-waiting')
    await expect(waiting).toHaveText(T('terms.answer-pre-contract'))
    await atSizes(p, 'open-talk', waiting, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(openJoins, waiting, open.getByTestId('terms-demand'))
      await expectKeys(open.getByTestId('btn-terms-back'), 'open talk back key')
    })
    await open.getByTestId('btn-terms-back').tap()
    await expect(open).toHaveCount(0)
    await atSizes(p, 'negotiations', talk, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(talk, talk.getByTestId('negotiation-stage'))
    })
  })

  test('UI-2652: as the next matchday is played the talk ends pre-agreed for the winter window and his row, card and the Market counter show the pending signing, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(900_000)
    // a signing opened on matchday 5 is answered as matchday 6 is played
    for (let n = 0; n < 2; n++) {
      await p.getByTestId('tab-home').tap()
      await expect(p.getByTestId('screen-home')).toBeVisible()
      await homeAfter(p, 600_000)
      await answerDecisions(p, negId)
      await fixLineup(p)
      await expect(goKey(p, 'play-matchday')).toBeEnabled({ timeout: 60_000 })
      await playMatchday(p)
      await homeAfter(p, 600_000)
      await answerDecisions(p, negId)
      await fixLineup(p)
      // a matchday in a cup week stops at its cup day
      if (await goKey(p, 'play-cup-day').isVisible()) {
        await expect(goKey(p, 'play-cup-day')).toBeEnabled({ timeout: 60_000 })
        await playCupDay(p)
        await homeAfter(p, 600_000)
        await answerDecisions(p, negId)
        await fixLineup(p)
      }
    }

    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    await openEnded(p)
    const ended = p.locator(`[data-testid="negotiation-ended"][data-clone="${plan.cloneId}"]`)
    await expect(ended).toBeVisible({ timeout: 60_000 })
    await expect(ended).toHaveAttribute('data-end', 'completed')
    const end = ended.getByTestId('negotiation-end')
    await expect(end).toHaveAttribute('data-joins', 'winter')
    await expect(end).toHaveText(T('negotiations.end.pre-agreed.winter'))
    await atSizes(p, 'ended', ended, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(ended, end)
    })

    await p.getByTestId('tab-market-search').tap()
    await expect(p.getByTestId('market-list')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    await freeAgents(p, true)
    const row = await findRow(p, plan.cloneId)
    await expect(row.getByTestId('row-pending')).toHaveText(T('market.pending.winter'))
    await expect(p.getByTestId(`btn-market-offer-${plan.cloneId}`)).toHaveCount(0)
    await expect(p.getByTestId(`btn-market-negotiate-${plan.cloneId}`)).toHaveCount(0)
    await atSizes(p, 'pending-row', row, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(row, row.getByTestId('row-name'), row.getByTestId('row-pending'))
    })
    await row.tap()
    const card = p.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-clone', String(plan.cloneId))
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    const pending = card.getByTestId('card-pending')
    await expect(pending).toHaveAttribute('data-direction', 'in')
    await expect(pending).toHaveAttribute('data-window', 'winter')
    expect(await pending.getAttribute('data-club') ?? '').toBe('')
    await expect(pending).toHaveText(T('card.pending.in-free.winter'))
    await expect(card.locator('[data-testid="btn-card-offer"], [data-testid="btn-card-sign"], [data-testid="btn-card-negotiate"], [data-testid="card-offer-reason"]')).toHaveCount(0)
    await atSizes(p, 'pending-card', pending, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(pending, card.getByTestId('card-name'))
    })
    await p.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)
    await expect(p.getByTestId('market-squad')).toHaveAttribute('data-joining', '1')
    await expect(p.getByTestId('market-joining')).toContainText(fill(T('market.joining'), { count: 1 }))
    await atSizes(p, 'counters', p.getByTestId('market-squad'), async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(p.getByTestId('market-squad'), p.getByTestId('market-joining'))
    })
  })

  test('UI-2653: Squad lists him joining in the winter window, Home\'s notice tags the agreed free signing and Home\'s newspaper tells his answer, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(900_000)
    const squad = await openOwnSquad(p)
    expect(squad).not.toContain(plan.cloneId)
    const pick = p.getByTestId('section-arrivals').getByTestId(`pick-${plan.cloneId}`)
    await expect(pick).toBeDisabled()
    const joins = pick.getByTestId('joins-tag')
    await expect(joins).toHaveAttribute('data-window', 'winter')
    expect(await joins.getAttribute('data-free')).toBeNull()
    await expect(joins).toHaveText(T('lineup.joins.winter'))
    await atSizes(p, 'squad', joins, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(joins, pick)
    })

    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await homeSettled(p, 60_000)
    const line = p.getByTestId('club-moves').locator(`[data-testid="club-move"][data-clone="${plan.cloneId}"]`)
    await expect(line).toBeVisible()
    await expect(line).toHaveAttribute('data-kind', 'agreed')
    const tag = line.getByTestId('club-move-tag')
    await expect(tag).toHaveText(T('home.moves.agreed'))
    const free = line.getByTestId('club-move-free-agent')
    await expect(free).toHaveText(T('home.moves.free-agent'))
    const fee = line.getByTestId('club-move-fee')
    await expect(fee).toHaveText(T('news.free'))
    const date = line.getByTestId('club-move-date')
    await expect(date).toHaveText(fill(T('home.moves.moves-on'), { date: formatDayMonth(winterDayDate(1, 1)) }))
    await atSizes(p, 'moves-notice', line, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(line, tag, free, fee, date)
    })

    await p.getByTestId('tt-100').getByTestId('tt-scroll').tap()
    const expected = fill(T('news.answer.completed.free-agent.winter'), { name: newsName })
    const home = await deals(p, 'tt-100', 'answer:')
    const answer = [...home].find(([k]) => k.startsWith(`answer:${negId}-completed`))
    expect(answer, 'Home newspaper lists his answer').toBeDefined()
    const plain = (text: string) => text.replace(T('news.free'), '').replace(/\s+/g, ' ').trim()
    expect(plain(answer![1])).toBe(expected)
    expect(answer![1]).toContain(T('news.free'))
    const idx = await p.getByTestId('tt-100').locator('.sr-only p').evaluateAll(
      (els, key) => els.findIndex((e) => (e.getAttribute('data-row') ?? '').startsWith(key)), `answer:${negId}-completed`)
    expect(idx, 'the answer line is drawn on the page').toBeGreaterThanOrEqual(0)
    const drawn = p.getByTestId('tt-100').locator('.tt-row-line').nth(idx)
    await expect(drawn).toBeVisible()
    await atSizes(p, 'news', drawn, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(drawn)
    })
  })

  test('UI-2654: on matchday 20 a free agent\'s row, card and terms sheet say he joins next summer, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(900_000)
    await toMarketSearch(p2)
    await freeAgents(p2, true)
    const row = p2.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()
    await expect(row).toBeVisible()
    const id = Number((await row.getAttribute('data-testid'))!.replace('row-clone-', ''))
    const joins = row.getByTestId('row-joins')
    await expect(joins).toHaveAttribute('data-window', 'summer')
    await expect(joins).toHaveText(T('signing.joins.summer'))
    const key = p2.getByTestId(`btn-market-offer-${id}`)
    await expect(key).toHaveAttribute('data-kind', 'sign')
    await atSizes(p2, 'summer-row', row, async () => {
      await expectNoSidewaysScroll(p2)
      await expectShown(row, row.getByTestId('row-name'), key, joins)
      await expectKeys(key, 'late free-signing row key')
    })
    await row.tap()
    const card = p2.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-clone', String(id))
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    const cardJoins = card.getByTestId('card-signing-joins')
    await expect(cardJoins).toHaveAttribute('data-window', 'summer')
    await expect(cardJoins).toHaveText(T('signing.joins.summer'))
    await expect(card.getByTestId('card-offer-reason')).toHaveCount(0)
    const sign = card.getByTestId('btn-card-sign')
    await atSizes(p2, 'summer-card', cardJoins, async () => {
      await expectNoSidewaysScroll(p2)
      await expectShown(cardJoins, card.getByTestId('card-name'), sign)
      await expectKeys(sign, 'late free-signing card key')
    })
    await sign.tap()
    const sheet = p2.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    const termsJoins = sheet.getByTestId('terms-joins')
    await expect(termsJoins).toHaveAttribute('data-window', 'summer')
    await expect(termsJoins).toHaveText(T('fee.joins.summer'))
    await atSizes(p2, 'summer-terms', termsJoins, async () => {
      await expectNoSidewaysScroll(p2)
      await expectShown(termsJoins, sheet.getByTestId('terms-demand'), sheet.getByTestId('btn-terms-offer'))
    })
  })
})
