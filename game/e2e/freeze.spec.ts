// a watched match whose first half ends on a corner or free kick headed clear, or on a goal kick won by the other side (the last
// action before the half-time stop, which the hosted page builds with no next action known), stopped at 45' and opened again, is
// not an empty page: specs/game-ui-match.tsv UI-419…UI-421. The career of seed e2e-4 in the fourth league, with the first club of
// its first division, the known one first, that has such a match within its first three matchdays (freeze-ref.ts finds
// the club and the matchday), on the phone, a minute every 40 ms. The first career follows that match through half-time to its
// result; the second makes the page fail midway (a minute it cannot build) and reloads it from the panel, then makes it fail again
// and takes the phone's back gesture: the match stays on screen with its panel, whose Reload plays it on.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

import { PHONE } from './devices.ts'
import { answerDecisions, bootReady, goKey, homeSettled, newCareer, nextWindowDay, playMatchday, watchMatchday } from './flow.ts'

// club 641 has such a half-time at matchday 2; it is tried first, and the others after it when the bank or the rules change
const SEED = 'e2e-4'
const KNOWN_CLUB = '641'
const LEAGUE = 3
const REF = fileURLToPath(new URL('./freeze-ref.ts', import.meta.url))
const MATCH_MS = 120_000
const FRAME = '[data-testid="match-frame"]'

const onPage = (page: Page) => page.frameLocator(FRAME)
const sheet = (page: Page) => page.getByTestId('stop-sheet')
const result = (page: Page) => page.getByTestId('screen-matchday-result')
const shownMinute = async (page: Page) => Number(await page.getByTestId('match-minute').getAttribute('data-minute'))

interface Ref { clubId: number; matchday: number; minute: number; plus: number }

/** Start → the first coach → his first name → Draw all → the club of the fourth league's first division freeze-ref.ts names → Start
 *  career → Auto-complete → Home; then Result only up to the matchday it names, whose Play the sixth tab then shows. */
async function toFrozenMatchday(page: Page): Promise<Ref> {
  await page.goto(`/?seed=${SEED}&pace=40`)
  await bootReady(page)
  await newCareer(page)
  const coachRow = page.locator('[data-testid^="row-coach-"]').first()
  const coachId = (await coachRow.getAttribute('data-testid'))!.replace('row-coach-', '')
  await coachRow.tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  const firstName = await page.getByTestId('input-first-name').inputValue()
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  await page.getByTestId(`tab-league-${LEAGUE}`).tap()
  // the known club, then the division's clubs in table order from the fourth; freeze-ref.ts names the first whose career has such a match
  // within its first three matchdays
  const rows = page.getByTestId(`division-${2 * LEAGUE}`).locator('[data-testid^="row-club-"]')
  const ids = (await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('row-club-', ''))))
  const order = [...ids.filter((id) => id === KNOWN_CLUB), ...[...ids.slice(3), ...ids.slice(0, 3)].filter((id) => id !== KNOWN_CLUB)]
  const out = execFileSync('node', [REF, SEED, String(LEAGUE), order.join(','), coachId, firstName], { encoding: 'utf8' }).trim().split('\n').at(-1)!
  const ref = JSON.parse(out) as Ref | null
  if (!ref) throw new Error('freeze-ref.ts: no club of the division with a matchday within 3 whose first half ends on an action the page built with no next one')
  const club = page.getByTestId(`row-club-${ref.clubId}`)
  await club.tap()
  await expect(club).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  for (let md = 1; md <= ref.matchday; md++) {
    for (;;) {   // the window days, each friendly simulated, then the matchday; each bid declined as freeze-ref.ts declines it
      await homeSettled(page, 60_000)
      await answerDecisions(page)
      if (await goKey(page, 'play-matchday').isVisible()) break
      await nextWindowDay(page)
    }
    if (md < ref.matchday) await playMatchday(page)
  }
  return ref
}

/** Answers the sheet once it holds the engine's stop: a stop that waits gets the first bench clone, or a man short; then Resume. */
async function answerStop(page: Page): Promise<void> {
  await expect(sheet(page)).toHaveAttribute('aria-busy', 'false')
  if (await sheet(page).getAttribute('data-waits') === 'true') {
    const bench = sheet(page).locator('[data-place="bench"]:enabled').first()
    if (await bench.count()) { await bench.tap(); await sheet(page).getByTestId('btn-substitute').tap() } else await sheet(page).getByTestId('btn-play-short').tap()
    await expect(sheet(page)).toHaveAttribute('data-waits', 'false')
  }
  await sheet(page).getByTestId('btn-stop-resume').tap()
  await expect(sheet(page)).toHaveCount(0)
}

/** The page's minute at n or later, each sheet met on the way answered (the career freeze-ref.ts names may stop before it). */
async function toMinute(page: Page, n: number): Promise<void> {
  await expect.poll(async () => {
    if (await sheet(page).isVisible()) await answerStop(page)
    return shownMinute(page)
  }, { timeout: MATCH_MS }).toBeGreaterThanOrEqual(n)
}

/** The sheets met before half-time answered, until half-time's own sheet is open. */
async function toHalfTime(page: Page, ref: Ref): Promise<void> {
  for (;;) {
    await expect(sheet(page)).toBeVisible({ timeout: MATCH_MS })
    if (await sheet(page).getAttribute('data-cause') === 'half-time') break
    await answerStop(page)
  }
  await expect(sheet(page)).toHaveAttribute('data-minute', String(ref.minute))
  await expect(sheet(page)).toHaveAttribute('data-plus', String(ref.plus))
}

/** The page plays at a twentieth of its pace until it is loaded again. At a minute every 40 ms a stop's sheet (club 652's injury at
 *  18', a sending-off at 26') could open between the minute read and the break, its bar then over the panel's Reload. */
async function slowPage(page: Page): Promise<void> {
  const frame = (await (await page.locator(FRAME).elementHandle())!.contentFrame())!
  await frame.evaluate('HOST.k = HOST.k / 20')
}

/** The page takes a minute it cannot build, so an exception is thrown in the page. */
async function breakPage(page: Page): Promise<void> {
  const frame = (await (await page.locator(FRAME).elementHandle())!.contentFrame())!
  await frame.evaluate('setTimeout(() => HOST.take({ fr: "rows", rows: [null], apps: [[], []], end: false, hold: true }))')
}

/** Each sheet answered until the result screen opens. */
async function toResult(page: Page): Promise<void> {
  for (;;) {
    await expect(sheet(page).or(result(page)).first()).toBeVisible({ timeout: MATCH_MS })
    if (await result(page).isVisible()) return
    await answerStop(page)
  }
}

test.describe.serial('a first half that ends on a goal kick won by the other side', () => {
  let page: Page
  let ref: Ref
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(MATCH_MS * 4)
    page = await browser.newPage(PHONE)
    ref = await toFrozenMatchday(page)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-419: the followed match whose first half ends on a corner or free kick headed clear or a goal kick won by the other side opens the half-time sheet at its minute once the page has shown it, and Resume plays it to the result', async () => {
    test.setTimeout(MATCH_MS * 2)
    await watchMatchday(page)
    await toHalfTime(page, ref)
    expect(await shownMinute(page)).toBe(ref.minute)
    await answerStop(page)
    await toResult(page)
  })
})

test.describe.serial('a page that fails, and a match opened again after it failed', () => {
  let page: Page
  let ref: Ref
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(MATCH_MS * 4)
    page = await browser.newPage(PHONE)
    ref = await toFrozenMatchday(page)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-421: an exception in the match page (a minute it cannot build) opens a panel on the chronicle screen that names it; its Reload loads the page again, which shows the match from the minute it showed and plays on', async () => {
    test.setTimeout(MATCH_MS * 2)
    await watchMatchday(page)
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: MATCH_MS })
    await slowPage(page)
    await toMinute(page, 10)
    await breakPage(page)
    const panel = page.getByTestId('match-fault')
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('The match stopped on an error')
    const at = await shownMinute(page)
    // the new page comes half a second late, and the old one fails once more meanwhile
    const old = (await (await page.locator(FRAME).elementHandle())!.contentFrame())!
    await page.route('**/match-page*', async (route) => { await new Promise((done) => setTimeout(done, 500)); await route.continue() }, { times: 1 })
    await old.evaluate(() => { parent.document.querySelector('[data-testid="btn-match-reload"]')!.addEventListener('click', () => setTimeout(() => dispatchEvent(new ErrorEvent('error', { message: 'late' })), 100)) })
    await panel.getByTestId('btn-match-reload').tap()
    await expect(panel).toHaveCount(0)
    await expect(onPage(page).locator('#hn')).not.toHaveText('')
    await expect.poll(() => shownMinute(page), { timeout: MATCH_MS }).toBeGreaterThan(at)
  })

  test('UI-420: the match whose page failed again, after the phone\'s back gesture, stays on the chronicle screen with its panel; Reload shows the clubs and plays on from the minute it showed to the half-time sheet, and Resume plays it to the result', async () => {
    test.setTimeout(MATCH_MS * 2)
    await slowPage(page)
    await toMinute(page, 20)
    await breakPage(page)
    const panel = page.getByTestId('match-fault')
    await expect(panel).toBeVisible()
    const at = await shownMinute(page)
    // the page has no Back; the phone's back gesture leaves the match and its panel on screen
    await page.goBack()
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    await expect(panel).toBeVisible()
    await panel.getByTestId('btn-match-reload').tap()
    await expect(panel).toHaveCount(0)
    await expect(onPage(page).locator('#hn')).not.toHaveText('', { timeout: MATCH_MS })
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: MATCH_MS })
    expect(await shownMinute(page)).toBeGreaterThanOrEqual(at)
    await toHalfTime(page, ref)
    expect(await shownMinute(page)).toBe(ref.minute)
    await answerStop(page)
    await toResult(page)
  })
})
