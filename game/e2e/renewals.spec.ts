// specs/game-ui-renewals.tsv UI-3457…UI-3459, UI-3468: what the game says after a renewal fails, when a youth agreement is in
// its last season, when a renewal is refused for his place, and on a renewal's decision that names no replacement for his place.
// The four careers are played by the engine in Node and saved as the game saves them: `failed` is summer-window day 2 of e2e-1, a
// renewal of the last-season clone turned down in personal terms; `academy` is summer-window day 1, the only clone whose contract
// ends this season is on a youth agreement; `place` is winter-window day 1, a last-season clone who is unsettled; `counter` is
// summer-window day 2 of e2e-1, a starter's renewal opened at a share of his demand and left waiting for the user. Each test
// resumes its save at the phone (360×780) and the MatePad in landscape (1200×673).
import { expect, test, type Page } from '@playwright/test'

import {
  ATTR_INDEX, WM98, applyCommand, buildDerived, demand, harnessAnswer, managersOf, marketDay, nextStep, passDeadline, pendingDecisions, refuses, todaysFriendly, unsettled,
  type ClubId, type Clone, type Command, type Lineup, type Negotiation, type Session,
} from '../../packages/engine/src/index.ts'
import { en } from '../src/i18n/en.ts'
import { contractEnd, formatDate, positionCode, summerDayDate, winterDayDate } from '../src/i18n/t.ts'
import { MATCHDAYS } from '../src/worker/protocol.ts'
import { careerOn } from './boards-saves.ts'
import { firstSeed } from './career-seed.ts'
import { newChosenContext } from './context.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, expectFits, homeAfter, nextWindowDay, openOwnSquad, resumeSave } from './flow.ts'
import { save, type Saved } from './season-saves.ts'

const SEED = 'e2e-1'
/** The career whose club holds a clone with few starts on winter-window day 1. */
const PLACE_SEED = 'e2e-2'
const SIZES = [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE]] as const
const BASE = (baseURL?: string) => baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101'
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

interface RenewalSaves {
  failed: { saved: Saved; cloneId: number; season: number; opensDay: number }
  academy: { saved: Saved; cloneId: number; season: number; demandK: number; demandYears: number }
  place: { saved: Saved; cloneId: number; season: number; wageK: number; demandK: number; demandYears: number }
  counter: { saved: Saved; cloneId: number }
}

function must(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

/** Plays the summer window and season 1 to the winter window's first day under the AI rule, then takes the harness off. */
function toWinterDay1(s: Session): void {
  s.harness = { userAi: true }
  try {
    for (let n = 0; n < 2000; n++) {
      const w = s.world
      if (w.phase.kind === 'winter-window' && w.phase.day === 1) return
      const step = nextStep(s, 'season-end')
      if ('stop' in step && step.stop !== 'decision') {
        if (w.phase.kind === 'season-end') continue
        throw new Error(`stopped before winter-window day 1: ${step.stop}`)
      }
      if ('stop' in step && passDeadline(s)) continue
      const cmd = 'stop' in step ? harnessAnswer(s) : step
      if (cmd.type === 'advance-window-day' && todaysFriendly(w)) must(s, { type: 'play-friendly' })
      must(s, cmd)
    }
    throw new Error('the winter window did not open')
  } finally {
    delete s.harness
  }
}

/** The user's club's effective eleven: his stored lineup, else the auto-picked one the negotiation facts read. */
function lineupOf(s: Session): Lineup | null {
  const user = s.world.userClubId as ClubId
  return s.world.clubs[user].lineup ?? marketDay(s.world, s.derived, false, managersOf(s.world, s.pack)).lineup(user)
}

/** A fresh career on `SEED` where a starter's renewal at `pct`% of his demand is open in personal terms waiting for the user and he still starts. */
async function findCounter(): Promise<{ saved: Saved; cloneId: number }> {
  for (const pct of [80, 85, 90, 75]) {
    const { s, start, fingerprint } = careerOn(SEED)
    must(s, { type: 'auto-complete-draft' })
    const w = s.world, user = w.userClubId as ClubId
    const lineup = lineupOf(s)
    if (!lineup) continue
    const starters = new Set(lineup.starters)
    const clones = Object.values(w.clones)
      .filter((c) => c.clubId === user && starters.has(c.id) && c.contract && !c.contract.academy)
      .sort((a, b) => a.id - b.id)
    for (const c of clones) {
      const d = demand(w, s.derived, c.id)
      const wageK = Math.max(3, Math.round((d.wageK * pct) / 100))
      applyCommand(s, { type: 'open-negotiation', cloneId: c.id, wageK, years: d.years })
    }
    if (todaysFriendly(w)) must(s, { type: 'play-friendly' })
    must(s, { type: 'advance-window-day' })
    const after = lineupOf(s)
    for (const c of clones) {
      const n = (w.market?.negotiations ?? []).find((x) => x.kind === 'renewal' && x.cloneId === c.id && x.buyerId === user)
      if (!n || n.status !== 'open' || n.stage !== 'terms' || n.turn !== 'buyer') continue
      if (!pendingDecisions(s).some((d) => d.kind === 'negotiation-reply' && d.negotiationId === n.id)) continue
      if (!after || !after.starters.includes(c.id)) continue
      const saved = await save(s, 'career-3468', start, fingerprint)
      return { saved, cloneId: c.id }
    }
  }
  throw new Error(`${SEED}: no starter's renewal is open in personal terms waiting for the user at 80, 85, 90 or 75% of his demand`)
}

async function play(): Promise<RenewalSaves> {
  // a last-season clone whose renewal ends in personal terms on day 2
  const failed = careerOn(SEED)
  must(failed.s, { type: 'auto-complete-draft' })
  const failedClone = Object.values(failed.s.world.clones)
    .filter((c) => c.clubId === failed.s.world.userClubId && c.contract && c.contract.untilSeason === failed.s.world.season && !c.contract.academy)
    .sort((a, b) => a.id - b.id)[0]
  if (!failedClone) throw new Error(`${SEED}: no professional clone in his last season on summer-window day 1`)
  must(failed.s, { type: 'open-negotiation', cloneId: failedClone.id, wageK: 3, years: 3 })
  if (todaysFriendly(failed.s.world)) must(failed.s, { type: 'play-friendly' })
  must(failed.s, { type: 'advance-window-day' })
  const failedTalk = failed.s.world.market?.negotiations.find((n) => n.kind === 'renewal' && n.cloneId === failedClone.id)
  if (!failedTalk || failedTalk.status !== 'closed' || failedTalk.end !== 'terms') throw new Error(`${SEED}: the low renewal offer did not end in terms`)
  if (failed.s.world.phase.kind !== 'summer-window' || failed.s.world.phase.day !== 2) throw new Error(`${SEED}: the failed renewal is not on summer-window day 2`)
  const failedSave = await save(failed.s, 'career-3457', failed.start, failed.fingerprint)

  // an academy clone in his last season, with no professional clone ending with him
  const academy = careerOn(SEED)
  must(academy.s, { type: 'auto-complete-draft' })
  const user = academy.s.world.userClubId as ClubId
  const own = Object.values(academy.s.world.clones).filter((c) => c.clubId === user && c.contract)
  const kid = own.filter((c) => c.contract!.academy).sort((a, b) => a.id - b.id)[0]
  if (!kid) throw new Error(`${SEED}: the user's club holds no academy clone`)
  for (const c of own) if (c.contract!.untilSeason === academy.s.world.season && c.id !== kid.id) c.contract!.untilSeason = academy.s.world.season + 1
  kid.contract!.untilSeason = academy.s.world.season
  academy.s.derived = buildDerived(academy.s.world)
  const kidDemand = demand(academy.s.world, academy.s.derived, kid.id)
  const academySave = await save(academy.s, 'career-3458', academy.start, academy.fingerprint)

  // a clone made ambitious and in his last season, aged 20 or more and with few starts, who refuses a renewal for his place on winter-window day 2
  let place!: ReturnType<typeof careerOn>, unsettledClone!: Clone
  firstSeed('a clone with few starts on winter-window day 1', (seed) => {
    place = careerOn(seed)
    must(place.s, { type: 'auto-complete-draft' })
    toWinterDay1(place.s)
    const { world } = place.s
    const few = (c: Clone): boolean => {
      const potential = c.potential.slice()
      potential[ATTR_INDEX.ambition] = 250
      return unsettled(world, { ...c, potential })
    }
    unsettledClone = Object.values(world.clones)
      .filter((c) => c.clubId === world.userClubId && c.contract && !c.contract.academy && !c.loan && c.contract.renewalWageK === undefined && few(c))
      .sort((a, b) => a.contract!.untilSeason - b.contract!.untilSeason || a.id - b.id)[0]
    return world.userClubId !== null && !!unsettledClone
  }, PLACE_SEED)
  unsettledClone.potential[ATTR_INDEX.ambition] = 250
  unsettledClone.contract!.untilSeason = place.s.world.season
  place.s.derived = buildDerived(place.s.world)
  if (!unsettled(place.s.world, unsettledClone)) throw new Error(`${SEED}: the clone is not unsettled`)
  // WM-97: he refuses most talks, not all: the next talks are ones he refuses
  const market = (place.s.world.market ??= { negotiations: [], nextNegotiationId: 1 })
  while (!refuses(place.s.world, { id: market.nextNegotiationId, kind: 'renewal', cloneId: unsettledClone.id } as Negotiation)) market.nextNegotiationId++
  const placeDemand = demand(place.s.world, place.s.derived, unsettledClone.id)
  const placeSave = await save(place.s, 'career-3459', place.start, place.fingerprint)

  const counter = await findCounter()

  return {
    failed: { saved: failedSave, cloneId: failedClone.id, season: failed.s.world.season, opensDay: (failedTalk.endedDay ?? 2) + WM98.retryDays },
    academy: { saved: academySave, cloneId: kid.id, season: academy.s.world.season, demandK: kidDemand.wageK, demandYears: kidDemand.years },
    place: { saved: placeSave, cloneId: unsettledClone.id, season: place.s.world.season, wageK: unsettledClone.contract!.wageK, demandK: placeDemand.wageK, demandYears: placeDemand.years },
    counter,
  }
}

let played: Promise<RenewalSaves> | null = null
const saves = (): Promise<RenewalSaves> => (played ??= play())

/** The clone's card from Squad's lineup, closing a sheet or card left open first. */
async function openCard(page: Page, id: number): Promise<void> {
  if (await page.getByTestId('terms-sheet').isVisible()) await page.getByTestId('btn-terms-back').tap()
  if (await page.getByTestId('dialog-card').isVisible()) await page.getByTestId('btn-card-close').tap()
  await openOwnSquad(page)
  await page.getByTestId(`open-card-${id}`).scrollIntoViewIfNeeded()
  await page.getByTestId(`open-card-${id}`).tap()
  await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', String(id))
}

/** Home's Next window day, the day's decisions answered the plain way before and after. */
async function nextDay(page: Page): Promise<void> {
  await homeAfter(page, 60_000)
  await answerDecisions(page)
  const before = await page.getByTestId('home-phase').innerText()
  await nextWindowDay(page)
  await expect(page.getByTestId('home-phase')).not.toHaveText(before, { timeout: 60_000 })
  await homeAfter(page, 60_000)
}

test('UI-3457: a failed renewal says why Renew is missing and when it opens again, and Renew returns after three window days, at the phone and the MatePad in landscape', async ({ browser, baseURL }) => {
  test.setTimeout(900_000)
  const s = await saves()
  for (const [name, device] of SIZES) {
    const context = await newChosenContext(browser, { ...device, baseURL: BASE(baseURL) })
    const page = await context.newPage()
    try {
      await resumeSave(page, s.failed.saved)
      await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 2 }))
      await openCard(page, s.failed.cloneId)
      const block = page.getByTestId('card-renewal-block')
      await expect(block, `${name}: the failed renewal line`).toBeVisible()
      await expect(block).toHaveAttribute('data-reason', 'refused')
      await expect(block).toHaveAttribute('data-opens', 'day')
      const expected = `${en['card.renewal-block.refused']} ${fill(en['card.renewal-opens.day.other'], { count: s.failed.opensDay - 2, date: formatDate(summerDayDate(s.failed.season, s.failed.opensDay)) })} ${en['card.renewal-leaves']}`
      await expect(block).toHaveText(expected)
      await expect(page.getByTestId('btn-card-renew')).toHaveCount(0)
      await expectFits(page, '[data-testid="dialog-card"]')
      await page.getByTestId('btn-card-close').tap()
      await expect(page.getByTestId('dialog-card')).toHaveCount(0)

      await page.getByTestId('tab-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      for (let i = 0; i < WM98.retryDays; i++) await nextDay(page)
      await openCard(page, s.failed.cloneId)
      await expect(page.getByTestId('btn-card-renew'), `${name}: Renew is back on day ${s.failed.opensDay}`).toBeVisible()
      await expect(page.getByTestId('card-renewal-block')).toHaveCount(0)
      await expectFits(page, '[data-testid="dialog-card"]')
    } finally {
      await context.close()
    }
  }
})

test('UI-3458: a youth agreement in his last season is marked Academy in the notice and shows his demand and Renew on Finances, whose key opens the terms sheet, at the phone and the MatePad in landscape', async ({ browser, baseURL }) => {
  test.setTimeout(900_000)
  const s = await saves()
  for (const [name, device] of SIZES) {
    const context = await newChosenContext(browser, { ...device, baseURL: BASE(baseURL) })
    const page = await context.newPage()
    try {
      await resumeSave(page, s.academy.saved)
      const notice = page.getByTestId('contracts-notice')
      await expect(notice, `${name}: the contracts notice`).toBeVisible()
      const line = notice.locator(`li[data-clone="${s.academy.cloneId}"]`)
      await expect(line).toBeVisible()
      await expect(line.getByTestId('contracts-notice-academy')).toHaveText(` · ${en['home.contracts.academy']}`)
      await expect(line).toContainText(` · ${en['home.contracts.academy']}`)
      await expect(notice.getByTestId('contracts-notice-pre-contract'), `${name}: no pre-contract sentence for academy contracts alone`).toHaveCount(0)
      await expectFits(page, '[data-testid="screen-home"]')

      await page.getByTestId('tab-market').tap()
      await expect(page.getByTestId('screen-market')).toBeVisible()
      await page.getByTestId('tab-market-finances').tap()
      const row = page.locator(`[data-testid="contract-row"][data-clone="${s.academy.cloneId}"]`)
      await expect(row, `${name}: the academy contract row`).toBeVisible()
      await expect(row).toHaveAttribute('data-last-season', 'true')
      await expect(row).toHaveAttribute('data-until', String(s.academy.season))
      await expect(row.getByTestId('contract-until')).toHaveText(`${en['card.academy']} · ${contractEnd(s.academy.season, s.academy.season)}`)
      const demand = row.getByTestId('contract-demand')
      await expect(demand).toBeVisible()
      await expect(demand).toHaveAttribute('data-k', String(s.academy.demandK * MATCHDAYS))
      await expectFits(page, '[data-testid="screen-market"]')

      await row.getByTestId(`btn-contract-renew-${s.academy.cloneId}`).tap()
      await expect(page.getByTestId('terms-sheet'), `${name}: Renew opens the terms sheet`).toBeVisible()
      await expect(page.getByTestId('terms-demand')).toHaveAttribute('data-k', String(s.academy.demandK * MATCHDAYS))
      await expect(page.getByTestId('terms-demand')).toHaveAttribute('data-years', String(s.academy.demandYears))
    } finally {
      await context.close()
    }
  }
})

test('UI-3459: a renewal refused for his place says why on the card and in the ended-talks panel, at the phone and the MatePad in landscape', async ({ browser, baseURL }) => {
  test.setTimeout(900_000)
  const s = await saves()
  for (const [name, device] of SIZES) {
    const context = await newChosenContext(browser, { ...device, baseURL: BASE(baseURL) })
    const page = await context.newPage()
    try {
      await resumeSave(page, s.place.saved)
      await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.winter-window'], { day: 1 }))
      await expect(page.getByTestId('ended-talks')).toHaveCount(0)
      await openCard(page, s.place.cloneId)
      await expect(page.getByTestId('card-renewal-block')).toHaveCount(0)
      await page.getByTestId('btn-card-renew').tap()
      await expect(page.getByTestId('terms-sheet')).toBeVisible()
      await expect(page.getByTestId('terms-demand')).toHaveAttribute('data-k', String(s.place.demandK * MATCHDAYS))
      const current = page.getByTestId('terms-current')
      await expect(current, `${name}: the contract he has now`).toHaveAttribute('data-k', String(s.place.wageK * MATCHDAYS))
      await expect(current).toContainText(contractEnd(s.place.season, s.place.season))
      if (process.env.G413_SHOTS) {
        await page.waitForTimeout(1500)
        await page.screenshot({ path: `${process.env.G413_SHOTS}/terms-${name}.png` })
      }
      await page.getByTestId('btn-terms-offer').tap()
      await expect(page.getByTestId('terms-sheet')).toHaveCount(0)
      await expect(page.getByTestId('btn-card-renew')).toHaveCount(0)
      await page.getByTestId('btn-card-close').tap()
      await expect(page.getByTestId('dialog-card')).toHaveCount(0)
      await page.getByTestId('tab-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await expect(page.getByTestId('ended-talks')).toHaveCount(0)

      await nextDay(page)
      const panel = page.getByTestId('ended-talks')
      await expect(panel, `${name}: the ended-talks panel`).toBeVisible({ timeout: 60_000 })
      await expect(panel.getByTestId('ended-talk')).toHaveCount(1)
      const line = panel.getByTestId('ended-talk').first()
      await expect(line).toHaveAttribute('data-clone', String(s.place.cloneId))
      await expect(line).toHaveAttribute('data-end', 'refused')
      await expect(line).toContainText(', renewal')
      await expect(line.getByTestId('ended-talk-end')).toHaveText(en['negotiations.end.renewal-refused-place'])
      await expectFits(page, '[data-testid="screen-home"]')

      await line.getByTestId('btn-decision-card').tap()
      await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', String(s.place.cloneId))
      const block = page.getByTestId('card-renewal-block')
      await expect(block, `${name}: the refused renewal line`).toBeVisible()
      await expect(block).toHaveAttribute('data-reason', 'place')
      await expect(block).toHaveAttribute('data-opens', 'day')
      const expected = `${en['card.renewal-block.place']} ${fill(en['card.renewal-opens.day.other'], { count: WM98.retryDays, date: formatDate(winterDayDate(s.place.season, 2 + WM98.retryDays)) })} ${en['card.renewal-leaves']}`
      await expect(block).toHaveText(expected)
      await expect(page.getByTestId('btn-card-renew')).toHaveCount(0)
      await expectFits(page, '[data-testid="dialog-card"]')
    } finally {
      await context.close()
    }
  }
})

test('UI-3468: a renewal\'s decision says where the clone starts and names no replacement, at the phone and the MatePad in landscape', async ({ browser, baseURL }) => {
  test.setTimeout(900_000)
  const s = await saves()
  for (const [name, device] of SIZES) {
    const context = await newChosenContext(browser, { ...device, baseURL: BASE(baseURL) })
    const page = await context.newPage()
    try {
      await resumeSave(page, s.counter.saved)
      const decision = page.locator(`[data-testid="decision"][data-clone="${s.counter.cloneId}"]`)
      await expect(decision, `${name}: the renewal decision`).toBeVisible({ timeout: 60_000 })
      const own = decision.getByTestId('deal-own')
      await expect(own, `${name}: the starter line`).toHaveAttribute('data-starter', 'true')
      await expect(own).toHaveAttribute('data-cover', '')
      const slot = await own.getAttribute('data-slot')
      expect(slot, `${name}: his slot`).toBeTruthy()
      await expect(own.locator('[aria-hidden="true"]'), `${name}: the line names only his slot`).toHaveText(fill(en['deal.starter-stays'], { slot: positionCode(slot!) }))
      await decision.scrollIntoViewIfNeeded()
      if (process.env.G414_SHOTS) {
        await page.waitForTimeout(1500)
        await page.screenshot({ path: `${process.env.G414_SHOTS}/renewal-${name}.png` })
      }
    } finally {
      await context.close()
    }
  }
})
