// the Competitions tab, the competition label, the season's moments and a Home that holds only the present
// (specs/game-ui-competitions.tsv UI-652…UI-658). The first career (seed e2e-1, the phone at 360×780) walks the tab's three
// sections, the label on every screen that shows a match, and the keys that left the Home. The second opens the prepared save of
// game/e2e/prepared-saves.ts, a Mare Nostrum Liga Secunda club set to leave the world at the end of season 1, on the phone under
// reduced motion, and simulates to its summary: the sombre moment, once. The third takes a Liga Prima club whose season, played as
// the game's worker plays it, decides a moment to celebrate (celebration.ts) and plays that season. With G167_SHOTS set to a
// folder, each changed screen is saved at 360×780 and 1200×673. specs/game-ui-competitions.tsv UI-962: a tap anywhere on a top
// scorer's row opens his card, the list's name column headed Player.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { cupTag, leagueTag, type CompetitionTag } from '../src/components/competition-tag.ts'
import { en } from '../src/i18n/en.ts'
import { celebration } from './celebration.ts'
import { PHONE } from './devices.ts'
import { answerDecisions, bootReady, expectSection, goKey, homeAfter, homeOnSeed, keepMoments, momentCard, newCareer, openCompetitions, openSection, openWorld, passIntro, resumeSave, runStarted, savedPhase, simulateToMatchday } from './flow.ts'
import { leavingSave } from './prepared-saves.ts'
import { shots } from './shots.ts'
import { newChosenContext } from './context.ts'

const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
const FRAME = '[data-testid="match-frame"]'
const BASE = process.env.GAME_URL ?? 'http://127.0.0.1:2101'

/** the labels a match can carry: the longest round of each division, each league's cup and the two continental cups; the longest last. */
const LABELS: CompetitionTag[] = [
  ...Array.from({ length: 8 }, (_, d) => leagueTag(d, 38)),
  ...[0, 1, 2, 3].map((league) => cupTag({ kind: 'league', league }, 'preliminary')),
  ...([0, 1] as const).map((cup) => cupTag({ kind: 'continental', cup }, 'preliminary')),
].sort((a, b) => (a.name + a.round).length - (b.name + b.round).length)

/** A label's kind, its name and round as read ("Name · Round"), and its fill. */
async function label(l: Locator): Promise<{ kind: string; text: string; fill: string; glyph: number }> {
  return l.evaluate((e) => ({
    kind: e.getAttribute('data-kind') ?? '', text: (e.textContent ?? '').replace(/\s+/g, ' ').trim(),
    fill: getComputedStyle(e).backgroundColor, glyph: e.querySelectorAll('svg polygon').length,
  }))
}

test.describe.serial('Competitions, the competition label and a Home of the present', () => {
  let page: Page
  let division = ''

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: BASE })
    page = await context.newPage()
    await homeOnSeed(page, 'e2e-1')
    division = await page.getByTestId('home-league').innerText()
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-655: Home holds only the present: no Transfers, Season, History or Retirements key; Transfers opens from the Market\'s head', async () => {
    for (const id of ['btn-open-transfers', 'btn-open-season', 'btn-open-history', 'btn-open-retirements']) await expect(page.getByTestId(id)).toHaveCount(0)
    await page.getByTestId('tab-market').tap()
    await expect(page.getByTestId('screen-market')).toBeVisible()
    await expect(page.getByTestId('btn-open-transfers')).toHaveText(en['market.transfers'])
    await shots(page, 'market-head')
    await page.getByTestId('btn-open-transfers').tap()
    await expect(page.getByTestId('screen-transfers')).toBeVisible()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-market')).toBeVisible()
    // before season 1's summary the Almanac's World tab has no season keys yet
    await page.getByTestId('tab-home').tap()
    await openWorld(page)
    await expect(page.getByTestId('almanac-world-keys')).toHaveCount(0)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-652: the Tables tab opens Competitions, its sections the groups of the selector\'s sheet, on the user\'s division', async () => {
    await expect(page.getByTestId('tab-league')).toHaveText(en['tab.league'])
    await page.getByTestId('tab-league').tap()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(en['tables.title'])
    const sheet = await openCompetitions(page)
    await expect(sheet.getByTestId('comp-group-leagues')).toContainText(en['comp.section.leagues'])
    await expect(sheet.getByTestId('comp-group-national')).toContainText(en['comp.section.national'])
    await expect(sheet.getByTestId('comp-group-international')).toContainText(en['comp.section.international'])
    await page.getByTestId('btn-comp-cancel').tap()
    await expect(sheet).toBeHidden()
    await expectSection(page, 'leagues')
    await expect(page.getByTestId('tables-division')).toContainText(division)
    await expect(page.getByTestId('tab-league-table')).toBeVisible()
    await shots(page, 'competitions-leagues')
    // National cups: the four league cups, the user's first and picked; the cups are drawn when the season starts, so before
    // matchday 1 the section says so
    await openSection(page, 'national')
    await expect(page.getByTestId('cups-none')).toHaveText(en['cups.none'])
    const nationalSheet = await openCompetitions(page)
    const nationalCups = nationalSheet.getByTestId('comp-group-national').locator('[data-testid^="pick-cup-league-"]')
    await expect(nationalCups).toHaveCount(4)
    await expect(nationalCups.first()).toHaveAttribute('data-own', 'true')
    await expect(nationalCups.first()).toHaveAttribute('data-kept', 'true')
    await expect(nationalCups.first()).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('btn-comp-cancel').tap()
    await expect(nationalSheet).toBeHidden()
    // International cups: Calix Victorum and Calix Bellatorum
    await openSection(page, 'international')
    await expect(page.getByTestId('cups-none')).toHaveText(en['cups.none'])
    const internationalSheet = await openCompetitions(page)
    const internationalCups = internationalSheet.getByTestId('comp-group-international').locator('[data-testid^="pick-cup-continental-"]')
    await expect(internationalCups).toHaveCount(2)
    await expect(internationalCups.nth(0)).toHaveAttribute('data-testid', 'pick-cup-continental-0')
    await expect(internationalCups.nth(1)).toHaveAttribute('data-testid', 'pick-cup-continental-1')
    await page.getByTestId('btn-comp-cancel').tap()
    await expect(internationalSheet).toBeHidden()
    // the tab opened again starts on the user's next match's competition, his league before matchday 1
    await page.getByTestId('tab-home').tap()
    await page.getByTestId('tab-league').tap()
    await expectSection(page, 'leagues')
  })

  test('UI-653: one label a competition, in one colour and glyph a kind: friendly and league on Next games, the league cup on Home, the division on Fixtures, each cup section\'s cup', async () => {
    test.setTimeout(900_000)
    const seen = new Map<string, string>()
    const keep = (l: { kind: string; fill: string; glyph: number }) => {
      expect(l.glyph, `${l.kind}: its glyph`).toBeGreaterThan(0)
      if (seen.has(l.kind)) expect(l.fill, `${l.kind}: one fill`).toBe(seen.get(l.kind))
      seen.set(l.kind, l.fill)
    }
    await page.getByTestId('tab-home').tap()
    const games = page.getByTestId('card-next-games').locator('.next-game')
    for (const g of await games.all()) {
      const l = await label(g.getByTestId('comp-label'))
      const kind = await g.getAttribute('data-kind')
      const at = Number(await g.getAttribute('data-at'))
      if (kind === 'friendly') expect(l.text).toBe(`${en['comp.friendly']} · ${fill(en['comp.window-day'], { day: at })}`)
      if (kind === 'league') expect(l.text).toBe(`${division} · ${fill(en['comp.matchday'], { matchday: at })}`)
      expect(l.kind).toBe(kind === 'cup' ? l.kind : kind)
      keep(l)
    }
    await shots(page, 'home-labels', page.getByTestId('card-next-games'))
    await page.getByTestId('tab-league').tap()
    await openSection(page, 'leagues')
    await page.getByTestId('tab-league-fixtures').tap()
    const fx = await label(page.getByTestId('fixtures-label'))
    await shots(page, 'competitions-fixtures')
    expect(fx).toMatchObject({ kind: 'league', text: `${division} · ${fill(en['comp.matchday'], { matchday: 1 })}` })
    keep(fx)
    // the season's cups are drawn when it starts: at matchday 1, the user's next cup on Home and each cup section's cup
    await simulateToMatchday(page, 1)
    await homeAfter(page, 60_000)
    await answerDecisions(page)
    const cup = await label(page.getByTestId('home-next-cup-label'))
    expect(['national', 'international']).toContain(cup.kind)
    expect(cup.text).toMatch(/^.+ · .+$/)
    keep(cup)
    // the label is a key to that cup's section, on that cup
    await page.getByTestId('btn-next-cup-label').tap()
    await expectSection(page, cup.kind as 'national' | 'international')
    await expect(page.getByTestId('cups-name')).toHaveText(cup.text.split(' · ')[0])
    await openSection(page, 'national')
    const national = await label(page.getByTestId('cups-label'))
    expect(national.kind).toBe('national')
    keep(national)
    await shots(page, 'competitions-national')
    await openSection(page, 'international')
    const international = await label(page.getByTestId('cups-label'))
    expect(international.kind).toBe('international')
    keep(international)
    await shots(page, 'competitions-international')
    // four kinds, four fills
    expect([...seen.keys()].sort()).toEqual(['friendly', 'international', 'league', 'national'])
    expect(new Set(seen.values()).size).toBe(4)
    await page.getByTestId('tab-home').tap()
  })

  test('UI-654: matchday 1 carries its label on the pre-match, the match page\'s head, the result, the round\'s results and the Home\'s news', async () => {
    test.setTimeout(900_000)
    // UI-653 left the career at matchday 1, on Home
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await answerDecisions(page)
    const want = `${division} · ${fill(en['comp.matchday'], { matchday: 1 })}`
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    expect(await label(page.getByTestId('prematch-label'))).toMatchObject({ kind: 'league', text: want })
    await shots(page, 'prematch')
    await playShortAtStops(page)
    await goKey(page, 'watch').tap()
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    const head = page.frameLocator(FRAME).getByTestId('match-comp')
    await expect(head).toBeVisible({ timeout: 60_000 })
    await expect(head).toHaveAttribute('data-kind', 'league')
    await expect(head).toContainText(division)
    await expect(head).toContainText(fill(en['comp.matchday'], { matchday: 1 }))
    await shots(page, 'match-page-head')
    // the label is read whole at the phone, today's and each of the game's longest; all in one read, so the match does not end
    // meanwhile
    const cut = await head.evaluate((e, tags) => {
      const whole = () => {
        const box = e.getBoundingClientRect(), parts = [...e.children].map((x) => x.getBoundingClientRect())
        return parts.length === 3 && e.scrollWidth <= e.clientWidth && box.left >= 0 && box.right <= innerWidth
          && parts.every((x) => x.width > 0 && x.right <= box.right + .5 && x.bottom <= box.bottom + .5)
      }
      const out = whole() ? [] : ['today']
      const [, name, round] = e.children
      for (const x of tags) { name.textContent = x.name; round.textContent = x.round; if (!whole()) out.push(`${x.name} · ${x.round}`) }
      return out
    }, LABELS)
    expect(cut).toEqual([])
    await shots(page, 'match-page-head-longest')
    await page.frameLocator(FRAME).locator('#end').tap()
    await page.frameLocator(FRAME).getByTestId('end-sheet').getByTestId('btn-end-full').tap()
    await expect(page.getByTestId('screen-matchday-result')).toBeVisible({ timeout: 300_000 })
    await page.removeLocatorHandler(stopSheet(page))
    expect(await label(page.getByTestId('result-label'))).toMatchObject({ kind: 'league', text: want })
    await shots(page, 'result')
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('screen-round-results')).toBeVisible()
    expect(await label(page.getByTestId('round-league-label'))).toMatchObject({ kind: 'league', text: want })
    await shots(page, 'round-results')
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    // page 100: under the result bar, the label in the league's ink (it may wrap over rows)
    const row = page.getByTestId('tt-100').locator('.tt-comp-league').first()
    const labelRows = page.getByTestId('tt-100').locator('.sr-only p[data-row="result-label"], .sr-only p[data-row^="result-label:"]')
    await expect(labelRows.first(), 'page 100 carries the result\'s label').toBeAttached()
    const labelText = async () => (await labelRows.allTextContents()).map((t) => t.trim()).join(' ')
    await expect.poll(labelText, { message: 'page 100\'s result label names the division' }).toContain(division.toUpperCase())
    await expect.poll(labelText, { message: 'page 100\'s result label names the matchday' }).toContain(fill(en['comp.matchday'], { matchday: 1 }).toUpperCase())
    await shots(page, 'home-news-label', row)
  })

  test('UI-962: a tap anywhere on a top scorer\'s row opens his card, and closing it returns to the list', async () => {
    // UI-654 left the career on Home after matchday 1
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await page.getByTestId('tab-league').tap()
    await openSection(page, 'leagues')
    await page.getByTestId('tab-league-scorers').tap()
    const list = page.getByTestId('league-scorers')
    await expect(list).toBeVisible()
    const head = list.locator('li[aria-hidden="true"]')
    await expect(head.locator('span').nth(1)).toHaveText(en['prematch.col.player'])
    const rows = list.locator('li[data-testid^="scorer-"]')
    await expect(rows.first()).toBeVisible()
    expect(await rows.count(), 'three scorers listed').toBeGreaterThanOrEqual(3)
    // every row is at least 44 px high and its key is named as opening that scorer's card
    for (const h of await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
      expect(h, 'a scorer row is 44 px tall').toBeGreaterThanOrEqual(44)
    }
    const rowInfo = await rows.evaluateAll((els) => els.map((e) => ({
      id: (e.getAttribute('data-testid') ?? '').replace('scorer-', ''),
      name: (e.querySelector('[data-testid="scorer-name"]')?.textContent ?? '').trim(),
    })))
    const keyOf = (name: string) => list.getByRole('button', { name: fill(en['decisions.open-card'], { name }), exact: true })
    for (const { id, name } of rowInfo) {
      expect(id, 'the row carries its clone id').toMatch(/^\d+$/)
      expect(name, `scorer ${id} has a name`).not.toBe('')
      await expect(keyOf(name), `scorer ${id}'s key`).toHaveCount(1)
      await expect(keyOf(name)).toHaveAccessibleName(fill(en['decisions.open-card'], { name }))
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'no sideways scroll').toBeLessThanOrEqual(0)
    await shots(page, 'top-scorers')
    const openAndClose = async (index: number, side: 'left' | 'right') => {
      const row = rows.nth(index)
      const { id, name } = rowInfo[index]
      const box = (await row.boundingBox())!
      const cell = side === 'left' ? row.locator('span').first() : row.locator('span').last()
      const at = (await cell.boundingBox())!
      await row.tap({ position: { x: at.x - box.x + at.width / 2, y: at.y - box.y + at.height / 2 } })
      const card = page.getByTestId('dialog-card')
      await expect(card).toBeVisible()
      await expect(card).toHaveAttribute('data-clone', id)
      await expect(card.getByTestId('card-name')).toHaveText(name)
      await page.getByTestId('btn-card-close').tap()
      await expect(card).toHaveCount(0)
      await expect(list).toBeVisible()
      await expect(page.getByTestId('tab-league-scorers')).toHaveAttribute('aria-selected', 'true')
      await expect(keyOf(name), `focus returns to scorer ${id}'s key`).toBeFocused()
    }
    await openAndClose(0, 'right')
    await openAndClose(2, 'right')
    await openAndClose(1, 'left')
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })
})

/** The sheet a stop of the followed match opens, once it holds the engine's stop. */
const stopSheet = (p: Page) => p.locator('[data-testid="stop-sheet"][aria-busy="false"]')

/** An injury of the user's stops the followed match on some careers: he plays a man short, and at every stop the match resumes. */
async function playShortAtStops(p: Page): Promise<void> {
  await p.addLocatorHandler(stopSheet(p), async (sheet) => {
    if (await sheet.getAttribute('data-waits') === 'true') await sheet.getByTestId('btn-play-short').tap()
    await sheet.getByTestId('btn-stop-resume').tap()
  })
}

/** What the moment on screen showed, read before its tap closes it. */
interface Shown { kind: string; tone: string; head: string; line: string; signAfterBand: boolean; shards: number; flat: boolean; duration: string }

/**
 * Each moment that shows on `p` is read, saved at both sizes with G167_SHOTS, then closed by a tap on it; the list fills as they show.
 * The handler stands in for flow.ts's own, which closes them unread.
 */
async function recordMoments(p: Page, name: string): Promise<Shown[]> {
  const shown: Shown[] = []
  await keepMoments(p)
  await p.addLocatorHandler(momentCard(p), async (card) => {
    // moments decided together show one after another: each is read and closed until none is on screen
    for (let n = 0; n < 12 && await card.isVisible(); n++) await recordOne(card)
  })
  async function recordOne(card: Locator): Promise<void> {
    shown.push(await card.evaluate((e) => {
      const band = e.querySelector('.moment-band')!, sign = e.querySelector('.moment-sign')!
      const flat = [e, ...e.querySelectorAll('*')].every((x) => {
        const s = getComputedStyle(x)
        return !s.backgroundImage.includes('gradient') && s.boxShadow === 'none' && (s.filter === 'none' || s.filter === '')
      })
      return {
        kind: e.getAttribute('data-kind') ?? '', tone: e.getAttribute('data-tone') ?? '',
        head: e.querySelector('[data-testid="moment-head"]')?.textContent ?? '', line: e.querySelector('[data-testid="moment-line"]')?.textContent ?? '',
        signAfterBand: !!(band.compareDocumentPosition(sign) & Node.DOCUMENT_POSITION_FOLLOWING), shards: e.querySelectorAll('.moment-shards polygon').length,
        flat, duration: getComputedStyle(band).animationDuration,
      }
    }))
    await shots(p, `${name}-${shown.length}`)
    await card.getByTestId('btn-moment-close').tap()
  }
  return shown
}

/** New career on `seed` with Mare Nostrum's club picked by `pick` from its `division` rows, to the Home after Auto-complete. */
async function careerWith(p: Page, seed: string, division: 0 | 1, pick: (clubs: { id: number; heritage: number }[]) => number): Promise<number> {
  await p.goto(`/?seed=${seed}`)
  await bootReady(p)
  await newCareer(p)
  await p.locator('[data-testid^="row-coach-"]').first().tap()
  await p.getByTestId('btn-choose-coach').tap()
  await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
  await p.getByTestId('btn-draw-world').tap()
  await p.getByTestId('btn-tt-continue').tap()
  await p.getByTestId('btn-draw-all').tap()
  await p.getByTestId('tab-league-0').tap()
  const rows = p.getByTestId(`division-${division}`).locator('[data-testid^="row-club-"]')
  await expect(rows).toHaveCount(20)
  const clubs = await rows.evaluateAll((els) => els.map((e) => ({
    id: Number(e.getAttribute('data-testid')!.replace('row-club-', '')), heritage: Number(e.querySelector('[data-testid="club-heritage"]')!.textContent),
  })))
  const id = pick(clubs)
  await p.getByTestId(`row-club-${id}`).tap()
  await expect(p.getByTestId(`row-club-${id}`)).toHaveAttribute('aria-pressed', 'true')
  await p.getByTestId('btn-start-career').tap()
  await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  return id
}

/** Season 1 simulated to its end, each decision answered the plain way; the season summary opens by itself. */
async function toSummary(p: Page): Promise<void> {
  for (let n = 0; n < 60; n++) {
    await homeAfter(p, 900_000, '[data-testid="screen-season-complete"]')
    if (await p.getByTestId('screen-season-complete').isVisible()) return
    await answerDecisions(p)
    await p.getByTestId('btn-simulate').tap()
    await p.getByTestId('btn-simulate-season-end').tap()
    await runStarted(p)
  }
  throw new Error('season 1 did not end')
}

/** Home's page 100 at the season's summary: the band of the season's moments and each moment's row under it. */
async function newsKeeps(p: Page, heads: string[]): Promise<void> {
  const page100 = p.getByTestId('tt-100')
  await expect(page100).toContainText(en['moment.news-band'].toUpperCase(), { ignoreCase: true })
  for (const h of heads) await expect(page100).toContainText(h.split(' ')[0])
}

test.describe.serial('the season\'s moments', () => {
  let page: Page
  let fell: Shown[] = []

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(900_000)
    const save = await leavingSave()
    const context = await newChosenContext(browser, { ...PHONE, baseURL: BASE, reducedMotion: 'reduce' })
    page = await context.newPage()
    await resumeSave(page, save)
    await keepMoments(page)
    fell = await recordMoments(page, 'moment-relegated')
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-656: a club leaving the world from its Liga Secunda sees one sombre full-screen moment, flat and still under reduced motion, closed by a tap and never again; the summary opens by itself and page 100 keeps it', async () => {
    test.setTimeout(1_800_000)
    await toSummary(page)
    // one moment, at the matchday that decided it: the fall out of the world, sombre, the sign under the band, no shards, no
    // gradient, shadow or glow, and its entry at its last frame under reduced motion
    expect(fell).toHaveLength(1)
    const [m] = fell
    expect(m).toMatchObject({ kind: 'relegated', tone: 'relegated', signAfterBand: true, shards: 0, flat: true })
    expect(m.head).toMatch(new RegExp(`^${fill(en['moment.leaves'], { division: 'Liga Secunda' }).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
    expect(m.line).toMatch(/\d/)
    expect(Number.parseFloat(m.duration)).toBeLessThanOrEqual(0.01)
    await expect(momentCard(page)).toHaveCount(0)
    // the summary opened by itself; its Home keeps the moment in the news
    await expect(page.getByTestId('screen-season-complete')).toBeVisible()
    await page.getByTestId('btn-season-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await newsKeeps(page, [m.head])
    await shots(page, 'home-news-moments', page.getByTestId('tt-100').getByText(en['moment.news-band'], { exact: false }))
    // the career resumed after a reload does not show it again (flow.ts's own handler stays off, so none would be closed unread); the
    // reload waits for the summary's save, which a fast run can leave behind
    await expect.poll(() => savedPhase(page), { timeout: 120_000 }).toMatch(/^1:season-end:/)
    await page.reload()
    await expect(page.locator('[data-boot="ready"]')).toBeAttached({ timeout: 60_000 })
    if (await page.getByTestId('intro-frame').count()) await passIntro(page)
    await page.locator('[data-testid^="btn-resume-"]').first().tap()
    await expect(page.locator('[data-testid="screen-home"], [data-testid="screen-season-complete"]').first()).toBeVisible({ timeout: 120_000 })
    await page.waitForTimeout(2000)
    await expect(momentCard(page)).toHaveCount(0)
    expect(fell).toHaveLength(1)
    if (await page.getByTestId('screen-season-complete').isVisible()) await page.getByTestId('btn-season-home').tap()
  })

  test('UI-657: at the season\'s summary the Almanac\'s World tab holds the season summary and the history, each opening its screen', async () => {
    await page.getByTestId('tab-home').tap()
    await openWorld(page)
    const keys = page.getByTestId('almanac-world-keys')
    await expect(keys).toBeVisible()
    await shots(page, 'almanac-world-keys', keys)
    await keys.getByTestId('btn-open-season').tap()
    await expect(page.getByTestId('screen-season-complete')).toBeVisible()
    await page.getByTestId('btn-back').tap()
    await expect(keys).toBeVisible()
    await keys.getByTestId('btn-open-history').tap()
    await expect(page.getByTestId('screen-history')).toBeVisible()
  })

  test('UI-658: a club of Mare Nostrum\'s Liga Prima whose first season decides a moment to celebrate, taken in a new career of the same seed, sees it: its shards and sign over the band in flat colours, closed by a tap', async ({ browser }) => {
    test.setTimeout(1_800_000)
    // the club found by playing the career as the game's worker plays it (celebration.ts): the clubs of the highest heritage first
    const { clubId } = celebration('g18c-x')
    const context = await newChosenContext(browser, { ...PHONE, baseURL: BASE })
    const p = await context.newPage()
    try {
      await careerWith(p, 'g18c-x', 0, () => clubId)
      const won = await recordMoments(p, 'moment-celebration')
      await toSummary(p)
      const glad = won.filter((m) => m.tone !== 'relegated')
      expect(glad.length, 'a moment to celebrate').toBeGreaterThan(0)
      for (const m of glad) {
        expect(m).toMatchObject({ signAfterBand: false, flat: true })
        expect(m.shards).toBeGreaterThan(0)
        expect(['title', 'qualified', 'cup-won', 'promoted']).toContain(m.kind)
      }
      expect(new Set(won.map((m) => `${m.kind}:${m.head}`)).size, 'each moment once').toBe(won.length)
      await expect(momentCard(p)).toHaveCount(0)
      await p.getByTestId('btn-season-home').tap()
      await expect(p.getByTestId('screen-home')).toBeVisible()
      await newsKeeps(p, glad.map((m) => m.head))
    } finally {
      await context.close()
    }
  })
})
