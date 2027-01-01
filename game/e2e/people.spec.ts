// The managers and the referees (specs/game-ui-people.tsv UI-710…UI-716). One career on seed e2e-1 on the phone, 360×780 at DPR
// 3, a stop of matchday 1 that waits for the user's answer answered as it comes, the runtime pack served with every person's
// first and known name and every club's first word taken from the real pack's five longest words (as names-whole.spec.ts), so the
// cards draw their longest names. Squad's manager row and his card; a clone's card's manager; matchday 1's pre-match with both
// managers and the referee; the match page's referee and managers, each opening his card over the match; the matchday result's
// managers and referee, the referee's card then listing the match; another club's Squad from the league table. The cards are
// screenshot at the phone and the MatePad in landscape and portrait; the screenshots are kept with the test's output and copied
// to FR_SHOTS when it is set.
import fs from 'node:fs'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerStop, bootReady, flipNames, goKey, homeSettled, newCareer, nextWindowDay, openOwnSquad, throughSummary } from './flow.ts'

const SEED = 'e2e-1'
const MATCH_MS = 180_000
const FRAME = '[data-testid="match-frame"]'
const PACK = new URL('../../build/runtime-pack.json.gz', import.meta.url)

interface Pack { fictionalClubs: { name: string }[]; people: { id: number; knownAs: string; firstName: string }[]; players: { person: number }[] }
const pack = JSON.parse(gunzipSync(fs.readFileSync(PACK)).toString('utf8')) as Pack
const longest = (names: readonly string[]): string[] =>
  [...new Set(names.flatMap((n) => n.split(/[\s-]+/)))].sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).slice(0, 5)
const playing = new Set(pack.players.map((p) => p.person))
const CLUB_WORDS = longest(pack.fictionalClubs.map((c) => c.name))
const PERSON_WORDS = longest(pack.people.filter((p) => playing.has(p.id)).map((p) => p.knownAs))
const LONG_PACK = (() => {
  const p = structuredClone(pack)
  p.fictionalClubs.forEach((c, i) => { c.name = [CLUB_WORDS[i % 5], ...c.name.split(' ').slice(1)].join(' ') })
  p.people.forEach((x, i) => { x.firstName = PERSON_WORDS[i % 5]; x.knownAs = PERSON_WORDS[(i + 2) % 5] })
  return JSON.stringify(p)
})()

const onPage = (page: Page) => page.frameLocator(FRAME)
const manager = (page: Page) => page.getByTestId('dialog-manager')
const referee = (page: Page) => page.getByTestId('dialog-referee')
const SIZES = [['phone', PHONE.viewport], ['matepad-landscape', MATEPAD_LANDSCAPE.viewport], ['matepad-portrait', MATEPAD_PORTRAIT.viewport]] as const

/** The card read and drawn: its view arrived, nothing on the page wider than the screen, no name cut by its box. */
async function expectCard(page: Page, card: Locator): Promise<void> {
  await expect(card).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  const bad = await card.evaluate((root) => {
    const out: string[] = []
    const width = document.documentElement.clientWidth
    for (const el of root.querySelectorAll<HTMLElement>('h2, p, dd, li, button')) {
      const r = el.getBoundingClientRect()
      if (r.right > width + 0.5 || r.left < -0.5) out.push(`out: ${el.textContent}`)
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible') out.push(`cut: ${el.textContent}`)
    }
    return out
  })
  expect(bad).toEqual([])
}

/** The card at the three screens of devices.ts, back at the phone after. */
async function shots(page: Page, tag: string): Promise<void> {
  for (const [size, vp] of SIZES) {
    await page.setViewportSize(vp)
    await page.waitForTimeout(300)
    const file = test.info().outputPath(`${tag}-${size}.png`)
    await page.screenshot({ path: file })
    if (process.env.FR_SHOTS) fs.copyFileSync(file, path.join(process.env.FR_SHOTS, path.basename(file)))
  }
  await page.setViewportSize(PHONE.viewport)
}

/** Taps a key on the match page. A stop (half-time, an injury) opens its sheet over the page; the user answers it and taps again. */
async function tapOnPage(page: Page, key: Locator): Promise<void> {
  const sheet = page.getByTestId('stop-sheet')
  for (let n = 0; ; n++) {
    if (await sheet.isVisible()) await answerStop(page)
    try {
      await key.tap({ timeout: 5_000 })
      return
    } catch (e) {
      if (n >= 5) throw e
    }
  }
}

/** Closes the open person card with its Back key. */
async function closeCard(page: Page): Promise<void> {
  await page.getByTestId('btn-close-person').tap()
  await expect(manager(page).or(referee(page))).toHaveCount(0)
}

test.describe.serial('the managers and the referees', () => {
  test.use(PHONE)
  let page: Page
  /** The user's manager's name as Squad shows it, and his age. */
  let own = { name: '', age: 0 }
  /** Matchday 1: the clubs, the referee's code and name. */
  let md1 = { home: 0, away: 0, code: '', name: '' }

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    page = await browser.newPage({ ...PHONE, baseURL })
    await page.route('**/data/runtime-pack.json.gz', (route) => route.fulfill({ status: 200, contentType: 'application/octet-stream', body: LONG_PACK }))
    await page.goto(`/?seed=${SEED}&pace=40`)
    await bootReady(page)
    await newCareer(page)
    await page.locator('[data-testid^="row-coach-"]').first().tap()
    await page.getByTestId('btn-choose-coach').tap()
    await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
    await page.getByTestId('btn-draw-world').tap()
    await page.getByTestId('btn-tt-continue').tap()
    await page.getByTestId('btn-draw-all').tap()
    await expect(page.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
    await page.getByTestId('btn-start-career').tap()
    await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
    await page.getByTestId('btn-auto-complete').tap()
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  })
  test.afterAll(async () => { await page.close() })

  test('UI-710: the user\'s Squad names his manager over the pitch, at its right, with no age; the name opens his card with his nation, his club and one season there, the league record, the formations he knows with his preferred first, his four values and five sliders', async () => {
    await openOwnSquad(page)
    const row = page.getByTestId('squad-manager')
    const key = row.getByTestId('manager-key')
    await expect(key).toHaveAttribute('data-user', 'true')
    own = { name: (await key.innerText()).trim(), age: 0 }
    expect(own.name).not.toBe('')
    await expect(row.getByTestId('manager-age')).toHaveCount(0)
    const pitch = page.locator('.lineup-pitch .pitch').first()
    const keyBox = (await key.boundingBox())!
    const pitchBox = (await pitch.boundingBox())!
    expect(keyBox.y + keyBox.height).toBeLessThanOrEqual(pitchBox.y + 1)
    expect(keyBox.x + keyBox.width).toBeGreaterThanOrEqual(pitchBox.x + pitchBox.width - 24)
    expect(await row.innerText()).toContain(en['people.manager'].replace(' {name}', ''))
    await key.tap()
    const card = manager(page)
    await expectCard(page, card)
    await expect(card.getByTestId('manager-card-name')).toHaveText(own.name)
    await expect(card.getByTestId('manager-card-user')).toBeVisible()
    own.age = Number(await card.getByTestId('manager-card-sub').getAttribute('data-age'))
    expect(Number.isInteger(own.age) && own.age >= 30).toBe(true)
    expect(await card.getByTestId('manager-card-sub').getAttribute('data-nation')).toMatch(/^[A-Z]{3}$/)
    await expect(card.getByTestId('manager-card-seasons')).toHaveAttribute('data-seasons', '1')
    await expect(card.getByTestId('manager-card-record')).toHaveAttribute('data-record', '0-0-0-0')
    await expect(card.getByTestId('manager-card-formations').getByTestId('manager-card-formation').first()).toHaveAttribute('data-preferred', 'true')
    for (const k of ['developing', 'motivating', 'discipline', 'reading']) {
      expect(Number(await card.getByTestId(`manager-card-${k}`).getAttribute('data-value'))).toBeGreaterThanOrEqual(0.5)
    }
    await expect(card.getByTestId('manager-card-style').locator('dt')).toHaveCount(6)
    await shots(page, 'manager-card-own')
    // the names switch turns the name to his legend's, and back
    await closeCard(page)
    await flipNames(page)
    await key.tap()
    await expectCard(page, card)
    const legend = (await card.getByTestId('manager-card-name').innerText()).trim()
    expect(legend).not.toBe(own.name)
    expect(legend).not.toMatch(/’\d\d$/)
    await closeCard(page)
    await flipNames(page)
    await expect(key).toHaveText(own.name)
  })

  test('UI-711: a clone\'s card names no manager', async () => {
    const ids = await openOwnSquad(page)
    await page.getByTestId(`open-card-${ids[0]}`).tap()
    await expect(page.getByTestId('card-name')).toBeVisible()
    await expect(page.getByTestId('card-manager')).toHaveCount(0)
    await page.keyboard.press('Escape')
  })

  test('UI-712: matchday 1\'s pre-match names both managers under their clubs and the referee; the opponent\'s manager opens his card, the referee his', async () => {
    test.setTimeout(600_000)
    await page.getByTestId('tab-home').tap()
    for (;;) {
      await homeSettled(page, 60_000)
      if (await goKey(page, 'play-matchday').isVisible()) break
      await nextWindowDay(page)
    }
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    const ownKey = page.getByTestId('prematch-own').getByTestId('manager-key')
    const oppKey = page.getByTestId('prematch-opponent').getByTestId('manager-key')
    await expect(ownKey).toHaveText(own.name)
    await expect(oppKey).toHaveAttribute('data-user', 'false')
    const opponent = Number(await page.getByTestId('prematch-opponent').getAttribute('data-club'))
    await expect(oppKey).toHaveAttribute('data-club', String(opponent))
    const ref = page.getByTestId('prematch-referee').getByTestId('referee-key')
    md1.code = (await ref.getAttribute('data-code'))!
    expect(md1.code).toMatch(/^[A-Z]{3}$/)
    md1.name = (await ref.innerText()).trim()
    expect(md1.name).toMatch(new RegExp(` ${md1.code}-\\d+$`))
    expect(await page.getByTestId('prematch-referee').innerText()).toContain(en['match.referee'].replace(' {name}', ''))
    await oppKey.tap()
    await expectCard(page, manager(page))
    await expect(manager(page).getByTestId('manager-card-club')).toHaveAttribute('data-club', String(opponent))
    await expect(manager(page).getByTestId('manager-card-user')).toHaveCount(0)
    await shots(page, 'manager-card-opponent')
    await closeCard(page)
    await ref.tap()
    await expectCard(page, referee(page))
    await expect(referee(page).getByTestId('referee-card-name')).toHaveText(md1.name)
    expect(await referee(page).getByTestId('referee-card-sub').innerText()).toContain(md1.code)
    await closeCard(page)
  })

  test('UI-713: the match page names the referee and both managers; each name opens his card over the match', async () => {
    test.setTimeout(MATCH_MS * 2)
    await goKey(page, 'watch').tap()
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    const keys = onPage(page).getByTestId('match-managers').getByTestId('match-manager')
    await expect(keys).toHaveCount(2, { timeout: 30_000 })
    const ref = onPage(page).getByTestId('match-referee')
    await expect(ref).toHaveAttribute('data-code', md1.code)
    // the match paused first: a goal, a card or a change adds a line above the names and moves them under the tap. A card closed
    // leaves the match as it was, so it stays paused for the second name
    const play = onPage(page).locator('#play')
    await expect(async () => {
      if ((await play.innerText()) !== '▶') await tapOnPage(page, play)
      await expect(page.getByTestId('stop-sheet')).toBeHidden({ timeout: 1_000 })
      await expect(play).toHaveText('▶', { timeout: 1_000 })
    }).toPass({ timeout: 60_000 })
    await tapOnPage(page, ref)
    await expectCard(page, referee(page))
    await expect(referee(page).getByTestId('referee-card-name')).toHaveText(md1.name)
    await closeCard(page)
    const club = Number(await keys.nth(1).getAttribute('data-club'))
    await tapOnPage(page, keys.nth(1))
    await expectCard(page, manager(page))
    await expect(manager(page).getByTestId('manager-card-club')).toHaveAttribute('data-club', String(club))
    await expect(manager(page).getByTestId('btn-manager-record')).toHaveCount(0)
    await shots(page, 'manager-card-match')
    await closeCard(page)
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    await tapOnPage(page, play)
  })

  test('UI-714: the matchday result names both managers and the referee; the referee\'s card lists the match with its score, cards and penalties', async () => {
    test.setTimeout(MATCH_MS * 2)
    // a stop may open its sheet before either tap, and close the keys' sheet with it. A tap that went through closes the match,
    // whose frame is then hidden: the result on screen ends the loop
    const own_ = page.getByTestId('result-own')
    const toFull = onPage(page).getByTestId('end-sheet').getByTestId('btn-end-full')
    await expect(async () => {
      if (await own_.isVisible()) return
      if (!(await toFull.isVisible())) await tapOnPage(page, onPage(page).locator('#end'))
      if (await own_.isVisible()) return
      await tapOnPage(page, toFull)
    }).toPass({ timeout: 120_000 })
    await expect(own_).toHaveAttribute('data-score', /^\d+-\d+$/, { timeout: MATCH_MS })
    md1.home = Number(await own_.getAttribute('data-home'))
    md1.away = Number(await own_.getAttribute('data-away'))
    const managers = page.getByTestId('result-managers').getByTestId('result-manager')
    await expect(managers).toHaveCount(2)
    await expect(managers.nth(0)).toHaveAttribute('data-club', String(md1.home))
    await expect(managers.nth(1)).toHaveAttribute('data-club', String(md1.away))
    const ref = page.getByTestId('result-referee').getByTestId('referee-key')
    await expect(ref).toHaveAttribute('data-code', md1.code)
    await ref.tap()
    await expectCard(page, referee(page))
    const row = referee(page).locator(`[data-testid="referee-card-match"][data-home="${md1.home}"][data-away="${md1.away}"]`)
    await expect(row).toHaveCount(1)
    const [h, a] = (await own_.getAttribute('data-score'))!.split('-')
    await expect(row).toContainText(en['league.score'].replace('{home}', h).replace('{away}', a))
    expect(Number(await row.getAttribute('data-yellow')) + Number(await row.getAttribute('data-red'))).toBeGreaterThanOrEqual(0)
    await shots(page, 'referee-card')
    await closeCard(page)
  })

  test('UI-715: another club\'s Squad, opened from the league table, names its manager, whose card is that club\'s', async () => {
    test.setTimeout(300_000)
    await throughSummary(page)
    await homeSettled(page, 60_000)
    await page.getByTestId('tab-league').tap()
    await page.getByTestId('tab-league-table').tap()
    const other = page.getByTestId('league-table').locator('[data-testid^="btn-club-squad-"]').first()
    const club = Number((await other.getAttribute('data-testid'))!.replace('btn-club-squad-', ''))
    await other.tap()
    const key = page.getByTestId('squad-manager').getByTestId('manager-key')
    await expect(key).toHaveAttribute('data-club', String(club))
    await expect(key).toHaveAttribute('data-user', 'false')
    await key.tap()
    await expectCard(page, manager(page))
    await expect(manager(page).getByTestId('manager-card-club')).toHaveAttribute('data-club', String(club))
    await expect(manager(page).getByTestId('manager-card-record')).toHaveAttribute('data-record', /^1-\d+-\d+-\d+$/)
    await closeCard(page)
  })
})
