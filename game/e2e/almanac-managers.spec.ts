// The Almanac's managers at work (specs/game-ui-people.tsv UI-945…UI-949): one career on seed g219-a at the phone size on the
// two-league world, from Home after the draft to season 2's summer window. The Coaches list puts the user's manager first, then the
// other clubs' managers, then the retired coaches; each manager at work's row opens his page, and his card's key opens the same
// page, Back reopening the card over the screen it was opened from. The trophies are read from the row, never assumed. UI-949
// checks the list, his page and his card at the phone and the MatePad in landscape and takes their screenshots.
import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'

import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatCount } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { expectNoSideways, expectNoTextOutside, expectWhole, fill, openCoaches, screenshot, toHome, toSeason2Summer } from './almanac-help.ts'
import { newChosenContext } from './context.ts'

const SEED = 'g219-a'
const PACK = new URL('../../build/runtime-pack.json.gz', import.meta.url)
interface Pack { fictionalClubs: { id: number; name: string }[] }
const pack = JSON.parse(gunzipSync(fs.readFileSync(PACK)).toString('utf8')) as Pack
const CLUB_NAMES = new Map<number, string>(pack.fictionalClubs.map((c): [number, string] => [c.id, c.name]))
const clubNameOf = (id: number): string => {
  const name = CLUB_NAMES.get(id)
  if (!name) throw new Error(`no club ${id} in the pack`)
  return name
}

const y = (p: Page) => p.evaluate(() => Math.round(scrollY))

/** the count the Almanac shows for `noun`, with commas between thousands, as the app writes it. */
function countText(noun: 'players' | 'coaches', shown: number, total: number): string {
  const one = noun === 'players' ? 'player' : 'coach'
  return shown >= total
    ? (total === 1 ? `1 ${one}` : `${formatCount(total)} ${noun}`)
    : `Showing ${formatCount(shown)} of ${formatCount(total)} ${noun}`
}

/** Home from any screen: a tab when the screen has them, else Back until one does. */
async function toHomeScreen(p: Page): Promise<void> {
  for (let n = 0; n < 4 && !(await p.getByTestId('screen-home').isVisible()); n++) {
    if (await p.getByTestId('tab-home').isVisible()) {
      await p.getByTestId('tab-home').tap()
      await expect(p.getByTestId('screen-home')).toBeVisible()
    } else {
      await p.getByTestId('btn-back').tap()
    }
  }
  await expect(p.getByTestId('screen-home')).toBeVisible()
}

/** A manager at work's page: his name, whether he is the user's, his club at work, his clubs and seasons, his totals and trophies. */
async function expectManagerPage(p: Page, expected: {
  name: string; clubId: number; clubName: string; user: boolean; seasons: number; clubs: number; trophies: number
}): Promise<void> {
  await expect(p.getByTestId('screen-almanac-manager')).toBeVisible()
  await expect(p.getByTestId('coach-record-name')).toHaveText(expected.name)
  if (expected.user) await expect(p.getByTestId('coach-record-user')).toHaveText(en['almanac.your-manager'])
  else await expect(p.getByTestId('coach-record-user')).toHaveCount(0)
  await expect(p.getByTestId('coach-record-work')).toHaveText(fill(en['almanac.at-work'], { club: expected.clubName }))
  const clubRows = p.getByTestId('coach-record-club')
  await expect(p.locator('[data-testid="coach-record-club"]:not([data-club=""])')).toHaveCount(expected.clubs)
  const current = p.locator(`[data-testid="coach-record-club"][data-club="${expected.clubId}"]`)
  await expect(current).toHaveCount(1)
  await expect(current).toContainText(expected.clubName)
  const clubSeasons = await clubRows.evaluateAll((els) => els.map((e) => Number(/(\d+) season/.exec(e.textContent ?? '')?.[1] ?? NaN)))
  expect(clubSeasons.every(Number.isFinite), 'each club row names its seasons').toBe(true)
  expect(clubSeasons.reduce((a, b) => a + b, 0), 'the clubs\' seasons add up to the rows').toBe(expected.seasons)
  const totals = p.getByTestId('coach-record-totals-text')
  await expect(totals).toHaveAttribute('data-seasons', String(expected.seasons))
  await expect(totals).toHaveAttribute('data-clubs', String(expected.clubs))
  await expect(totals).toHaveAttribute('data-trophies', String(expected.trophies))
  const seasons = fill(en[expected.seasons === 1 ? 'almanac.seasons-count.one' : 'almanac.seasons-count.other'], { count: expected.seasons })
  const clubs = fill(en[expected.clubs === 1 ? 'almanac.clubs-count.one' : 'almanac.clubs-count.other'], { count: expected.clubs })
  const trophies = fill(en[expected.trophies === 1 ? 'almanac.trophies-count.one' : 'almanac.trophies-count.other'], { count: expected.trophies })
  await expect(totals).toHaveText(fill(en['almanac.coach-totals-now'], { seasons, clubs, trophies }))
  const seasonRows = p.getByTestId('coach-record-season')
  await expect(seasonRows).toHaveCount(expected.seasons)
  // G366: latest season first; the oldest finished season carries its place and division
  await expect(seasonRows.first()).toContainText(expected.clubName)
  if (expected.seasons > 1) {
    await expect(seasonRows.last().getByTestId('coach-record-place')).not.toBeEmpty()
    await expect(seasonRows.last().getByTestId('coach-record-division')).not.toBeEmpty()
  }
  await expect(p.getByTestId('coach-record-trophy')).toHaveCount(expected.trophies)
}

interface WorkingRow { name: string; line: string; seasons: number; clubs: number; trophies: number }

test.describe('the Almanac\'s managers at work', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  let userClubId = 0
  let userClubName = ''
  let managerName = ''
  let managerCode = ''
  const working = new Map<number, WorkingRow>()

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    const started = await toHome(page, SEED)
    userClubId = started.clubId
    userClubName = started.clubName
    const key = page.getByTestId('home-manager-key')
    await expect(key).toHaveText(/\b[A-Z]{3}-\d+\b/, { timeout: 30_000 })
    managerName = (await key.innerText()).trim()
    managerCode = /\b([A-Z]{3})-\d+\b/.exec(managerName)![1]
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-945: the Coaches list puts the user\'s manager first, then the other managers at work, each at work with his club, 1 season, 1 club and no trophy; the code finds him, "zzzz" finds none and the empty search restores the list', async () => {
    test.setTimeout(120_000)
    await openCoaches(page)
    const managers = page.locator('[data-testid^="manager-row-"]')
    const retired = page.locator('[data-testid^="coach-row-"]')
    await expect(managers.first()).toBeVisible()
    await expect(managers.first()).toHaveAttribute('data-testid', `manager-row-${userClubId}`)
    const rows = await managers.all()
    expect(rows.length).toBeGreaterThan(1)
    expect(rows.length).toBeLessThanOrEqual(50)
    await expect(retired).toHaveCount(0)
    for (const [i, row] of rows.entries()) {
      const clubId = Number(await row.getAttribute('data-club'))
      const name = (await row.getByTestId('manager-list-name').innerText()).trim()
      const line = (await row.getByTestId('manager-list-line').innerText()).trim()
      const seasons = Number(await row.getAttribute('data-seasons'))
      const clubs = Number(await row.getAttribute('data-clubs'))
      const trophies = Number(await row.getAttribute('data-trophies'))
      working.set(clubId, { name, line, seasons, clubs, trophies })
      if (i === 0) {
        await expect(row).toHaveAttribute('data-user', 'true')
        await expect(row).toHaveAttribute('data-club', String(userClubId))
        await expect(row.getByTestId('manager-list-name')).toHaveText(managerName)
        await expect(row.getByTestId('manager-list-line')).toContainText(fill(en['almanac.at-work'], { club: userClubName }))
        await expect(row).toContainText(en['almanac.your-manager'])
      } else {
        await expect(row).toHaveAttribute('data-user', 'false')
        expect(clubId).not.toBe(userClubId)
        await expect(row.getByTestId('manager-list-name')).not.toBeEmpty()
        await expect(row.getByTestId('manager-list-line')).toContainText(fill(en['almanac.at-work'], { club: clubNameOf(clubId) }))
        await expect(row).not.toContainText(en['almanac.your-manager'])
      }
      expect({ seasons, clubs, trophies }).toEqual({ seasons: 1, clubs: 1, trophies: 0 })
    }
    const shown = rows.length + await retired.count()
    const total = Number(await page.getByTestId('almanac-count').getAttribute('data-total'))
    expect(total).toBeGreaterThanOrEqual(shown)
    await expect(page.getByTestId('almanac-count')).toHaveText(countText('coaches', shown, total))
    const search = page.getByTestId('input-almanac-coaches')
    await search.fill(managerCode)
    await expect(managers).toHaveCount(1)
    await expect(page.getByTestId(`manager-row-${userClubId}`).getByTestId('manager-list-name')).toHaveText(managerName)
    await search.fill('zzzz')
    await expect(page.getByText(en['almanac.none-coaches'])).toBeVisible()
    await expect(managers).toHaveCount(0)
    await search.fill('')
    await expect(managers).toHaveCount(rows.length)
    await expect(managers.first()).toHaveAttribute('data-testid', `manager-row-${userClubId}`)
    await expect(page.getByText(en['almanac.none-coaches'])).toHaveCount(0)
    await expect(page.getByTestId('almanac-count')).toHaveText(countText('coaches', shown, total))
  })

  test('UI-946: his row and a manager further down open their pages, with his name, club, seasons and trophies, and Back returns to the Coaches list at the place it was left', async () => {
    test.setTimeout(120_000)
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect(page.getByTestId('almanac-coaches')).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, 0))
    const own = working.get(userClubId)!
    await page.getByTestId(`manager-row-${userClubId}`).tap()
    await expectManagerPage(page, { name: own.name, clubId: userClubId, clubName: userClubName, user: true, seasons: own.seasons, clubs: own.clubs, trophies: own.trophies })
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect(page.getByTestId('almanac-coaches')).toBeVisible()
    await expect.poll(() => y(page)).toBe(0)

    const rows = page.locator('[data-testid^="manager-row-"]')
    // the list is drawn again after Back: its last rows make the page long enough to scroll
    await expect(rows).toHaveCount(working.size)
    const further = rows.nth(Math.min(20, (await rows.count()) - 1))
    const clubId = Number(await further.getAttribute('data-club'))
    const stored = working.get(clubId)!
    await further.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await expect.poll(() => y(page)).toBeGreaterThan(0)
    const at = await y(page)
    await further.tap()
    await expectManagerPage(page, { name: stored.name, clubId, clubName: clubNameOf(clubId), user: false, seasons: stored.seasons, clubs: stored.clubs, trophies: stored.trophies })
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect(page.getByTestId('almanac-coaches')).toBeVisible()
    await expect.poll(() => y(page)).toBe(at)
  })

  test('UI-947: the card\'s key opens the page the list opens for his manager and another club\'s, and Back returns to the screen with the card over it at the same scroll', async () => {
    test.setTimeout(120_000)
    await toHomeScreen(page)
    const key = page.getByTestId('home-manager-key')
    await expect(key).toHaveText(managerName)
    await key.evaluate((e) => e.scrollIntoView({ block: 'start' }))
    const homeAt = await y(page)
    expect(homeAt).toBeGreaterThan(0)
    await key.tap()
    const card = page.getByTestId('dialog-manager')
    await expect(card).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await expect(card.getByTestId('manager-card-name')).toHaveText(managerName)
    await expect(card.getByTestId('btn-manager-record')).toHaveText(en['people.card.record-key'])
    await card.getByTestId('btn-manager-record').tap()
    const own = working.get(userClubId)!
    await expectManagerPage(page, { name: own.name, clubId: userClubId, clubName: userClubName, user: true, seasons: own.seasons, clubs: own.clubs, trophies: own.trophies })
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(card).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await expect.poll(() => y(page)).toBe(homeAt)
    await page.getByTestId('btn-close-person').tap()
    await expect(card).toHaveCount(0)
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect.poll(() => y(page)).toBe(homeAt)

    await page.getByTestId('tab-league').tap()
    await page.getByTestId('tab-league-table').tap()
    const other = page.getByTestId('league-table').locator('li.table-row[data-own="false"] [data-testid^="btn-club-squad-"]').first()
    const otherClubId = Number((await other.getAttribute('data-testid'))!.replace('btn-club-squad-', ''))
    const otherClubName = (await other.innerText()).trim()
    await other.tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    const otherKey = page.getByTestId('squad-manager').getByTestId('manager-key')
    const otherStored = working.get(otherClubId)!
    await expect(otherKey).toHaveAttribute('data-club', String(otherClubId))
    await expect(otherKey).toHaveAttribute('data-user', 'false')
    await expect(otherKey).toHaveText(otherStored.name)
    // his line is drawn before the club's rows, which make the page tall enough to scroll
    await expect(page.getByTestId('squad-list')).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    await expect(page.getByTestId('squad-list').locator('li').nth(11)).toBeAttached({ timeout: 30_000 })
    await otherKey.evaluate((e) => e.scrollIntoView({ block: 'start' }))
    const squadAt = await y(page)
    expect(squadAt).toBeGreaterThan(0)
    await otherKey.tap()
    await expect(card).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await expect(card.getByTestId('manager-card-name')).toHaveText(otherStored.name)
    await expect(card.getByTestId('manager-card-club')).toHaveAttribute('data-club', String(otherClubId))
    await expect(card.getByTestId('manager-card-user')).toHaveCount(0)
    await expect(card.getByTestId('btn-manager-record')).toHaveText(en['people.card.record-key'])
    await card.getByTestId('btn-manager-record').tap()
    await expectManagerPage(page, { name: otherStored.name, clubId: otherClubId, clubName: otherClubName, user: false, seasons: otherStored.seasons, clubs: otherStored.clubs, trophies: otherStored.trophies })
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await expect(card).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await expect.poll(() => y(page)).toBe(squadAt)
    await page.getByTestId('btn-close-person').tap()
    await expect(card).toHaveCount(0)
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await expect.poll(() => y(page)).toBe(squadAt)
  })

  test('UI-948: in season 2 the managers at work come first, his row has 2 seasons and his page matches it, then the retired coaches open their pages with their season', async () => {
    test.setTimeout(1_500_000)
    await toHomeScreen(page)
    await toSeason2Summer(page)
    await openCoaches(page)
    const managers = page.locator('[data-testid^="manager-row-"]')
    const retired = page.locator('[data-testid^="coach-row-"]')
    await expect(managers.first()).toBeVisible()
    await expect(retired.first()).toBeVisible()
    const order = await page.locator('[data-testid^="manager-row-"], [data-testid^="coach-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!))
    const firstRetired = order.findIndex((id) => id.startsWith('coach-row-'))
    expect(firstRetired, 'a retired coach follows the managers at work').toBeGreaterThan(0)
    expect(order.slice(firstRetired).every((id) => id.startsWith('coach-row-')), 'the managers at work come first').toBe(true)
    // a board that sacks him in season 1 sends him to the club whose offer he takes (flow.ts' takeJobOffer); his row is the one
    // marked as the user's, at the club he manages now
    const his = page.locator('[data-testid^="manager-row-"][data-user="true"]')
    await expect(his).toHaveCount(1)
    const hisClubId = Number(await his.getAttribute('data-club'))
    const hisClubName = hisClubId === userClubId ? userClubName : CLUB_NAMES.get(hisClubId)!
    await expect(his).toHaveAttribute('data-seasons', '2')
    const own = {
      name: (await his.getByTestId('manager-list-name').innerText()).trim(),
      seasons: Number(await his.getAttribute('data-seasons')), clubs: Number(await his.getAttribute('data-clubs')), trophies: Number(await his.getAttribute('data-trophies')),
    }
    await his.tap()
    await expectManagerPage(page, { name: own.name, clubId: hisClubId, clubName: hisClubName, user: true, seasons: own.seasons, clubs: own.clubs, trophies: own.trophies })
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('almanac-coaches')).toBeVisible()

    for (const row of await retired.all()) {
      await expect(row).toHaveAttribute('data-seasons', /\d+/)
      await expect(row).toHaveAttribute('data-clubs', /\d+/)
      await expect(row).toHaveAttribute('data-trophies', /\d+/)
      expect(/\b\d{4}\b/.test(await row.innerText()), 'a retired row names its season').toBe(true)
    }
    const row = retired.first()
    const seasons = await row.getAttribute('data-seasons'), clubs = await row.getAttribute('data-clubs'), trophies = await row.getAttribute('data-trophies')
    const year = /\b\d{4}\b/.exec(await row.innerText())![0]
    await row.tap()
    await expect(page.getByTestId('screen-almanac-coach')).toBeVisible()
    await expect(page.getByTestId('coach-record-name')).not.toBeEmpty()
    await expect(page.getByTestId('coach-record-sub')).toContainText(year)
    await expect(page.getByTestId('coach-record-work')).toHaveCount(0)
    await expect(page.locator('[data-testid="coach-record-club"]:not([data-club=""])')).toHaveCount(Number(clubs))
    await expect(page.getByTestId('coach-record-season')).toHaveCount(Number(seasons))
    await expect(page.getByTestId('coach-record-trophy')).toHaveCount(Number(trophies))
  })

  test('UI-949: the list, his page and his card fit the phone and the MatePad in landscape, with 44 px rows and card key, no sideways scroll and no cut name; screenshots at both sizes', async ({}, info) => {
    test.setTimeout(300_000)
    await toHomeScreen(page)
    await openCoaches(page)
    const SIZES = [['phone', PHONE.viewport], ['matepad-landscape', MATEPAD_LANDSCAPE.viewport]] as const
    const checkList = async (tag: string) => {
      const list = page.getByTestId('almanac-coaches')
      await expect(list).toBeVisible()
      await expectNoSideways(page, `${tag}: the list`)
      await expectNoTextOutside(page, list, `${tag}: the list`)
      const rows = page.locator('[data-testid^="manager-row-"], [data-testid^="coach-row-"]')
      await expect(rows.first()).toBeVisible()
      const heights = await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
      for (const h of heights) expect(h, `${tag}: a row's height`).toBeGreaterThanOrEqual(44)
      const workingRows = page.locator('[data-testid^="manager-row-"]')
      await expectWhole(workingRows.getByTestId('manager-list-name'), `${tag}: manager names`)
      await expectWhole(workingRows.getByTestId('manager-list-line'), `${tag}: manager clubs`)
    }
    const checkPage = async (tag: string) => {
      const screen = page.getByTestId('screen-almanac-manager')
      await expect(screen).toBeVisible()
      await expectNoSideways(page, `${tag}: his page`)
      await expectNoTextOutside(page, screen, `${tag}: his page`)
      await expectWhole(screen.getByTestId('coach-record-name'), `${tag}: his name`)
      await expectWhole(screen.getByTestId('coach-record-work'), `${tag}: his club line`)
      await expectWhole(screen.getByTestId('coach-record-club'), `${tag}: his clubs`)
    }
    const checkCard = async (tag: string) => {
      const card = page.getByTestId('dialog-manager')
      await expect(card).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
      await expectNoSideways(page, `${tag}: his card`)
      await expectNoTextOutside(page, card, `${tag}: his card`)
      await expectWhole(card.getByTestId('manager-card-name'), `${tag}: his name on the card`)
      await expectWhole(card.getByTestId('manager-card-club'), `${tag}: his club on the card`)
      const key = card.getByTestId('btn-manager-record')
      await expect(key).toHaveText(en['people.card.record-key'])
      const box = await key.boundingBox()
      expect(box!.height, `${tag}: the card key's height`).toBeGreaterThanOrEqual(44)
      const back = await card.getByTestId('btn-close-person').boundingBox()
      expect(Math.abs(back!.y - box!.y), `${tag}: the card key on Back's line`).toBeLessThanOrEqual(1)
      expect(back!.x, `${tag}: Back right of the card key`).toBeGreaterThan(box!.x + box!.width)
      await expectWhole(key, `${tag}: the card key`)
    }
    for (const [tag, viewport] of SIZES) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(150)
      await page.evaluate(() => window.scrollTo(0, 0))
      await checkList(tag)
      await screenshot(page, info, 'g219-list', tag)
    }
    await page.setViewportSize(PHONE.viewport)
    await page.getByTestId(`manager-row-${userClubId}`).tap()
    await expect(page.getByTestId('screen-almanac-manager')).toBeVisible()
    await expect(page.getByTestId('coach-record-season')).toHaveCount(2)
    for (const [tag, viewport] of SIZES) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(150)
      await page.evaluate(() => window.scrollTo(0, 0))
      await checkPage(tag)
      await screenshot(page, info, 'g219-manager-page', tag)
    }
    await page.setViewportSize(PHONE.viewport)
    await toHomeScreen(page)
    const managerKey = page.getByTestId('home-manager-key')
    await managerKey.scrollIntoViewIfNeeded()
    await managerKey.tap()
    const card = page.getByTestId('dialog-manager')
    await expect(card).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await expect(card.getByTestId('btn-manager-record')).toHaveText(en['people.card.record-key'])
    for (const [tag, viewport] of SIZES) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(150)
      await checkCard(tag)
      await screenshot(page, info, 'g219-manager-card', tag)
    }
    await page.setViewportSize(PHONE.viewport)
  })
})
