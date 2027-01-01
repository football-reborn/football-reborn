// Squad, Market and the match screens say each thing once (specs UI-284…UI-299 but UI-288), with one two-line head over Squad's
// list (UI-300…UI-302). One career on seed e2e-2 on the phone (360×780 at DPR 3, an Android browser, touch) from the season-1 draft
// through summer window day 1 to matchday 1, followed on the chronicle to its result (UI-299 then plays on by Result). Every check
// is soft and comes after the steps the next row needs, so the serial career reaches each row; `G13V_RED=1` marks every row as
// expected to fail, for the run on main's code.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import { expect, test, type Frame, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { bootReady, closeFilters, goKey, homeSettled, lineupAutoPick, newCareer, nextWindowDay, openFilters, openTransfers, playCupDay, playMatchday, resumeStop, transfersToHome } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-3'
const MATCH_MS = 180_000
const H = 780
const ANDROID = {
  viewport: { width: 360, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
}
const FRAME = '[data-testid="match-frame"]'
const RED = process.env.G13V_RED === '1'
/** `G13X_RED=1` marks the rows of the two-line head (UI-284, UI-300…UI-302) as expected to fail, for the run on the code before it. */
const RED_X = process.env.G13X_RED === '1'
/** The name of every fictional club of the runtime pack, as Tables prints it under Clones. */
const CLUB_NAMES: string[] = (() => {
  const pack = JSON.parse(gunzipSync(readFileSync(new URL('../../build/runtime-pack.json.gz', import.meta.url))).toString('utf8'))
  return (pack.fictionalClubs as { name: string }[]).map((c) => c.name)
})()
/** A club named as Tables prints it, whole (never cut with an ellipsis). */
const named = (club: string) => CLUB_NAMES.includes(club)

/** The lines an element takes: its text's height over its line height, or with `items` its children's boxes grouped where they overlap in height. */
const linesOf = (l: Locator, items = false): Promise<number> => l.evaluate((el, kids) => {
  if (!kids) {
    const cs = getComputedStyle(el)
    const lh = cs.lineHeight === 'normal' ? parseFloat(cs.fontSize) * 1.25 : parseFloat(cs.lineHeight)
    return Math.round((el.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) / lh)
  }
  let lines = 0, bottom = -Infinity
  for (const b of [...el.children].map((c) => c.getBoundingClientRect()).filter((x) => x.width > 0 && x.height > 0).sort((a, b) => a.top - b.top)) {
    if (b.top >= bottom - 1) { lines++; bottom = b.bottom } else bottom = Math.max(bottom, b.bottom)
  }
  return lines
}, items)
/** Where a thing's top stands on the 780 px screen, as a share of it. */
const share = async (l: Locator): Promise<number> => (await l.boundingBox())!.y / H
/** A page's rows as its reader gives them, all written. */
const pageRows = (p: Page, page: number) =>
  p.getByTestId(`tt-${page}`).locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
const count = (text: string, re: RegExp) => (text.match(new RegExp(re.source, `${re.flags.replace('g', '')}g`)) ?? []).length

test.describe('Squad, Market and the match screens say each thing once, on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...ANDROID, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await p.goto(`/?seed=${SEED}&pace=40`)
    await bootReady(p)
    await newCareer(p)
    await p.locator('[data-testid^="row-coach-"]').first().tap()
    await p.getByTestId('btn-choose-coach').tap()
    await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
    await p.getByTestId('btn-draw-world').tap()
    await p.getByTestId('btn-tt-continue').tap()
    await p.getByTestId('btn-draw-all').tap()
    await expect(p.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
    await p.getByTestId('btn-start-career').tap()
    await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  })
  test.afterAll(async () => { await p.context().close() })
  test.beforeEach(({}, info) => {
    test.fail(RED, 'red on main\'s code')
    test.fail(RED_X && /^UI-(284|30[0-2]):/.test(info.title), 'red on the code before the change')
  })

  test('UI-298: the draft board says "Round 1 of 7" once and "On the clock" once', async () => {
    await p.getByTestId('btn-play-draft').tap()
    await expect(p.getByTestId('draft-picks')).toHaveAttribute('data-playing', 'false', { timeout: 60_000 })
    await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
    const text = [...(await pageRows(p, 500)).map((r) => r.text), await p.getByTestId('draft-picks').innerText()].join('\n')
    const round = count(text, /round 1 of 7/i), clock = count(text, new RegExp(en['draft.on-clock'], 'i'))
    await p.getByTestId('btn-auto-complete').tap()
    await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    expect.soft(round, 'Round 1 of 7').toBe(1)
    expect.soft(clock, 'On the clock').toBe(1)
  })

  test('UI-284: Squad\'s fit key and its swap instruction take one line each; the first starter row stands at or above 88.4% of the screen', async () => {
    await p.getByTestId('tab-squad').tap()
    await expect(p.getByTestId('lineup')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    const first = p.locator('[data-testid="lineup-list"] li[data-section="starter"]').first()
    await expect(first).toBeVisible()
    await p.evaluate(() => window.scrollTo(0, 0))
    const key = await linesOf(p.getByTestId('shirt-key'), true), hint = await linesOf(p.getByTestId('swap-hint')), top = await share(first)
    console.log(`UI-284: key ${key} lines, hint ${hint} lines, first starter row at ${(top * 100).toFixed(1)}%`)
    expect.soft(key, 'the fit key\'s lines').toBe(1)
    expect.soft(hint, 'the swap instruction\'s lines').toBe(1)
    // the one head in two lines, the starters' head under their title and Auto-pick one key under the pitch put the row at 63.7%
    expect.soft(top, 'the first starter row').toBeGreaterThanOrEqual(0.6)
    expect.soft(top, 'the first starter row').toBeLessThanOrEqual(0.884)
  })

  test('UI-300: the starters\' column head takes at most two lines, and "Cond." stands on a line with other labels', async () => {
    const { labels } = await headAndRow(p)
    const lines = new Set(Object.values(labels).map((l) => l.line))
    const cond = labels.condition
    const beside = Object.entries(labels).filter(([k, l]) => k !== 'condition' && l.line === cond?.line).map(([k]) => k)
    console.log(`UI-300: the head in ${lines.size} lines, ${(await p.getByTestId('lineup-head-starter').boundingBox())!.height.toFixed(1)} px; Cond. beside ${beside.join(', ') || 'nothing'}`)
    expect.soft(lines.size, 'the head\'s lines').toBeLessThanOrEqual(2)
    expect.soft(beside.length, 'labels on Cond.\'s line').toBeGreaterThan(0)
  })

  test('UI-301: each label of the starters\' column head stands over the figure it names in the first starter row, on the line where the row shows it; the condition stands on the values\' line, under "Cond."', async () => {
    const { labels, figures } = await headAndRow(p)
    for (const k of HEAD_KEYS) {
      const l = labels[k], f = figures[k]
      expect.soft(l && f, `${k}: a label and a figure`).toBeTruthy()
      if (!l || !f) continue
      expect.soft(l.line, `${k}: the label's line is the figure's`).toBe(f.line)
      expect.soft(l.mid, `${k}: the label over the figure`).toBeGreaterThanOrEqual(f.left - 1)
      expect.soft(l.mid, `${k}: the label over the figure`).toBeLessThanOrEqual(f.right + 1)
    }
    expect.soft(figures.condition?.line, 'the condition on the values\' line').toBe(figures.age?.line)
  })

  test('UI-302: no empty band between Squad\'s swap note, the starters\' title and their column head: the title starts within 10 px of the note\'s foot and the head\'s first label within 10 px of the title\'s', async () => {
    const { labels } = await headAndRow(p)
    const hint = (await p.getByTestId('swap-hint').boundingBox())!
    // the starters' title stands between the note and their head
    const title = (await p.getByTestId('section-starter').locator('.pick-head').boundingBox())!
    const [toTitle, toHead] = [title.y - (hint.y + hint.height), Math.min(...Object.values(labels).map((l) => l.top)) - (title.y + title.height)]
    console.log(`UI-302: the starters' title ${toTitle.toFixed(1)} px under the swap note, the head's first label ${toHead.toFixed(1)} px under the title`)
    expect.soft(toTitle, 'from the swap note to the starters\' title').toBeLessThanOrEqual(10)
    expect.soft(toHead, 'from the starters\' title to the head\'s first label').toBeLessThanOrEqual(10)
  })

  test('UI-285: a column head over each of the starters, the bench, the stands and the academy; the stands\' at the top of the screen while the stands scroll; its key orders the stands and the academy', async () => {
    const list = p.getByTestId('lineup-list')
    await expect(list.locator('li[data-section="stands"]').first()).toBeVisible()
    // a head a section
    const [heads, sections] = [await list.locator('.dt-head').count(), await list.locator('section[data-testid^="section-"]').count()]
    const head = p.getByTestId('lineup-head-stands')
    const y = await headTopWhenScrolledSoft(p, p.getByTestId('section-stands').locator('ul'), head)
    await head.getByTestId('sort-age').tap({ timeout: 5_000 }).catch(() => {})
    const stands = p.getByTestId('section-stands').locator('ul')
    const sorted = await stands.getAttribute('data-sort')
    const ages = (await stands.locator('[data-testid="row-age"]').allInnerTexts()).map(Number)
    const keeper = await list.locator('li[data-section="starter"] [data-testid="row-position"] .pick-place [aria-hidden="true"]').first().innerText()
    await p.evaluate(() => window.scrollTo(0, 0))
    expect.soft(heads, 'column heads in the lineup, one a section').toBe(sections)
    expect.soft(Math.abs(y), 'the head at the screen\'s top').toBeLessThanOrEqual(1)
    expect.soft(sorted, 'the stands\' order').toBe('age')
    expect.soft(ages, 'the stands by age').toEqual([...ages].sort((a, b) => a - b))
    expect.soft(keeper.trim(), 'the starters keep their slot order').toBe('GK')
  })

  test('UI-286: no row of the academy reads "Academy", which its section names; each column head names the condition once', async () => {
    const academy = p.locator('[data-testid="lineup-list"] li[data-section="academy"]')
    await expect(academy.first()).toBeVisible()
    const tags = await academy.getByTestId('academy-tag').count()
    // the label in the number labels' type, capitals drawn by the style
    const cond = await p.getByTestId('lineup-list').getByTestId('head-extra-condition').allTextContents()
    const heads = await p.getByTestId('lineup-list').locator('.dt-head').count()
    expect.soft(tags, 'Academy on the academy\'s rows').toBe(0)
    expect.soft(cond, 'the condition named once in each head').toEqual(Array(heads).fill('Cond.'))
  })

  test('UI-287: Tables › Fixtures lists the user\'s match first', async () => {
    await p.getByTestId('tab-league').tap()
    await p.getByTestId('tab-league-fixtures').tap()
    const rows = p.getByTestId('league-fixtures').locator('li')
    await expect.poll(() => rows.count()).toBeGreaterThan(5)
    expect.soft(await rows.first().getAttribute('data-own'), 'the first fixture is the user\'s').toBe('true')
  })

  test('UI-289: Search\'s filters summary shows while the panel is folded and goes while it is open', async () => {
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await expect(p.getByTestId('market-list').locator('[data-testid^="row-clone-"]').first()).toBeVisible()
    await openFilters(p, 'market')
    // the highest value field takes millions
    await p.getByTestId('input-market-max-value').fill('2.5')
    await expect(p.getByTestId('market-filters-count')).toHaveText('1')
    const open = await p.getByTestId('market-filters-summary').isVisible()
    await closeFilters(p, 'market')
    await expect(p.getByTestId('btn-market-filters')).toHaveAttribute('aria-expanded', 'false')
    const folded = await p.getByTestId('market-filters-summary').innerText({ timeout: 5_000 }).catch(() => '')
    await openFilters(p, 'market')
    await p.getByTestId('btn-market-filters-reset').tap()
    await expect(p.getByTestId('market-filters-count')).toHaveCount(0)
    await closeFilters(p, 'market')
    expect.soft(open, 'the summary with the sheet open').toBe(false)
    expect.soft(folded, 'the summary with the sheet closed').not.toBe('')
  })

  test('UI-290: Finances in season 1 holds no Balance block, shows the empty line before money moves, shows the budget now in the counters and, once money moves, ends its table on the season\'s change and has no last season\'s column', async () => {
    await p.getByTestId('tab-market-finances').tap()
    await expect(p.getByTestId('finances-wage-room')).toBeVisible()
    const balance = await p.locator('#fin-balance').count()
    const budget = await p.getByTestId('market-budget').getAttribute('data-k')
    const shown = await p.getByTestId('finances-budget').count()
    expect.soft(balance, 'the Balance block').toBe(0)
    expect.soft(shown, 'the budget now in a block of its own').toBe(0)
    const table = p.getByTestId('finances-table')
    if (await p.getByTestId('finances-empty').count()) {
      expect.soft(await p.getByTestId('finances-empty').isVisible(), 'the empty line before money moves').toBe(true)
      expect.soft(await table.count(), 'no table of zeros').toBe(0)
      return
    }
    await expect(table).toBeVisible()
    const last = table.locator('tr').last()
    const lastId = await last.getAttribute('data-testid')
    const lastLabel = await last.locator('th').innerText()
    const closing = await p.getByTestId('finances-closing').getAttribute('data-k')
    const columns = await table.locator('thead th').count()
    expect.soft(lastId, 'the table\'s last row').toBe('finances-change')
    expect.soft(lastLabel.toLowerCase(), 'the table\'s last row').toBe(en['finances.change'].toLowerCase())
    expect.soft(closing, 'the closing row holds the budget now').toBe(budget)
    expect.soft(columns, 'the table\'s columns in season 1').toBe(2)
  })

  test('UI-291: Finances\' wage-room explanation takes one line', async () => {
    const how = p.getByText(en['finances.wage-room-how'])
    await expect(how).toBeVisible()
    expect.soft(await linesOf(how), 'the wage-room explanation\'s lines').toBe(1)
  })

  test('UI-296: the Almanac\'s legend rows read no "born", named once in a head line; World with no retired clone shows no search box and no count', async () => {
    await p.getByTestId('tab-home').tap()
    await p.getByTestId('btn-open-almanac').tap()
    const rows = p.locator('[data-testid^="legend-row-"]')
    await expect(rows.first()).toBeVisible()
    const born = (await rows.allInnerTexts()).filter((x) => /\bborn\b/i.test(x)).length
    const head = await p.getByTestId('almanac-legends-head').innerText({ timeout: 5_000 }).catch(() => '')
    await p.getByTestId('world-filter-players').tap()
    await expect(p.getByText(en['almanac.empty-world'])).toBeVisible()
    const clones = [await p.getByTestId('input-almanac-world').count(), await p.getByTestId('almanac-count').count()]
    await p.getByTestId('legends-filter-players').tap()
    await p.getByTestId('btn-back').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    expect.soft(born, 'legend rows reading born').toBe(0)
    expect.soft(head, 'the legends\' head line').toMatch(/born/i)
    expect.soft(clones, 'World › Players: the search box and the count').toEqual([0, 0])
  })

  test('UI-297: Transfers holds no title repeating the screen\'s and no story line; its deal rows read no WAGE or LENGTH label, each terms row says its wage a season and its seasons, and one head line names the fee', async () => {
    for (;;) {
      await homeSettled(p, 60_000)
      if (await goKey(p, 'play-matchday').isVisible()) break
      await nextWindowDay(p)
    }
    await openTransfers(p)
    await expect(p.getByTestId('screen-transfers')).toBeVisible()
    const rows = await pageRows(p, 120)
    await transfersToHome(p)
    await expect(p.getByTestId('screen-home')).toBeVisible()
    const heads = rows.filter((r) => r.key === 'terms-head')
    const rest = rows.filter((r) => r.key !== 'terms-head')
    expect.soft(rows.filter((r) => r.key?.startsWith('deal:')).length, 'deals on the page').toBeGreaterThan(5)
    expect.soft(rest.filter((r) => r.text.toLowerCase() === en['transfers.title'].toLowerCase()).length, 'the page\'s title').toBe(0)
    expect.soft(rest.filter((r) => /every deal of the season/i.test(r.text)).length, 'the story line').toBe(0)
    expect.soft(rest.filter((r) => /\bwage\b|\blength\b/i.test(r.text)).map((r) => r.text), 'rows labelled wage or length').toEqual([])
    const terms = rest.filter((r) => r.key?.startsWith('terms:'))
    expect.soft(terms.length, 'terms rows').toBeGreaterThan(5)
    expect.soft(terms.filter((r) => !/^₵\d+(\.\d)?[Mk] a season for \d+ seasons?$/.test(r.text.trim())).map((r) => r.text), 'terms rows that do not say the wage and the seasons').toEqual([])
    expect.soft(heads.length, 'the head line').toBe(1)
    expect.soft(heads[0]?.text ?? '', 'the head line').toMatch(/^\s*fee\s*$/i)
  })

  test('UI-292: the pre-match of matchday 1 reads no "No match played yet" and its subtitle names no matchday', async () => {
    await goKey(p, 'play-matchday').tap()
    await expect(p.getByTestId('screen-pre-match')).toBeVisible()
    await expect(p.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    const none = await p.getByText('No match played yet').count()
    const where = await p.getByTestId('prematch-where').innerText()
    expect.soft(none, 'No match played yet').toBe(0)
    expect.soft(where, 'the subtitle').not.toMatch(/matchday/i)
  })

  let frame: Frame
  test('UI-295: the chronicle\'s line-ups name each club as Tables prints it, whole, wrapping only between its words', async () => {
    await goKey(p, 'watch').tap()
    await expect(p.getByTestId('screen-match-chronicle')).toBeVisible()
    frame = (await p.locator(FRAME).elementHandle().then((h) => h!.contentFrame()))!
    const heads = p.frameLocator(FRAME).locator('#xi0 .xh b, #xi1 .xh b')
    await expect.poll(() => heads.count(), { timeout: 60_000 }).toBe(2)
    const texts = (await heads.allTextContents()).map((s) => s.trim())
    // a head's name wraps between its words, so no word runs out of the head
    const over = await Promise.all([0, 1].map((i) => heads.nth(i).evaluate((b) => b.parentElement!.scrollWidth - b.parentElement!.clientWidth)))
    console.log(`UI-295: ${texts.join(' | ')}`)
    expect.soft(texts.filter((x) => /^[A-Z]{3}$/.test(x)), 'three-letter codes').toEqual([])
    expect.soft(texts.filter((x) => !named(x)), 'names not as Tables prints them').toEqual([])
    expect.soft(over.filter((x) => x > 1), 'a head\'s name past its box').toEqual([])
  })

  const said = new Set<string>()
  let meta = ''
  test('UI-293: the Stop sheet at half-time repeats no half-time line; its fit key and instruction take one line each; its first player row stands within 65–75% of the screen', async () => {
    test.setTimeout(MATCH_MS + 60_000)
    meta = await p.frameLocator(FRAME).locator('#meta').innerText()
    const sheet = p.getByTestId('stop-sheet'), result = p.getByTestId('screen-matchday-result')
    const eight = p.frameLocator(FRAME).locator('#speed button[data-v="8"]')
    let half: { cause: boolean; key: number; hint: number; top: number } | null = null
    for (;;) {
      await expect(sheet.or(result).or(p.getByTestId('match-minute')).first()).toBeVisible({ timeout: MATCH_MS })
      if (await result.isVisible()) break
      if (await sheet.isVisible()) {
        await expect(sheet).toHaveAttribute('aria-busy', 'false')
        if (!half && await sheet.getAttribute('data-cause') === 'half-time') {
          half = {
            cause: /changed now/i.test(await sheet.innerText()),
            key: await linesOf(sheet.getByTestId('shirt-key'), true),
            hint: await linesOf(sheet.getByTestId('stop-hint')),
            // the scorers' and cards' lines under the score, as many as the match has, are left out
            top: await share(sheet.locator('[data-testid^="stop-clone-"]').first()) - await sheet.evaluate((el) => {
              const facts = el.querySelector<HTMLElement>('[data-testid="stop-facts"]')
              return facts ? (facts.offsetHeight + parseFloat(getComputedStyle(facts).marginBottom)) / innerHeight : 0
            }),
          }
        }
        if (await sheet.getAttribute('data-waits') === 'true') {
          const bench = sheet.locator('[data-place="bench"]:enabled').first()
          if (await bench.count()) { await bench.tap(); await sheet.getByTestId('btn-substitute').tap() } else await sheet.getByTestId('btn-play-short').tap()
          await expect(sheet).toHaveAttribute('data-waits', 'false')
        }
        await resumeStop(sheet)
        continue
      }
      for (const line of await frame.locator('#list li').allTextContents().catch(() => [] as string[])) said.add(line.trim())
      if (!(await eight.evaluate((b) => b.classList.contains('on')).catch(() => true))) await eight.tap({ timeout: 2_000 }).catch(() => {})
      await p.waitForTimeout(300)
    }
    console.log(`UI-293: ${JSON.stringify(half)}`)
    expect.soft(half, 'a stop at half-time').not.toBeNull()
    expect.soft(half?.cause, 'the half-time line').toBe(false)
    expect.soft(half?.key, 'the fit key\'s lines').toBe(1)
    expect.soft(half?.hint, 'the instruction\'s lines').toBe(1)
    expect.soft(half?.top ?? 1, 'the first player row').toBeGreaterThanOrEqual(0.65)
    expect.soft(half?.top ?? 1, 'the first player row').toBeLessThanOrEqual(0.75)
  })

  test('UI-294: the chronicle\'s goal lines end with no score in brackets; no caption under the line-ups says how the lines appear', async () => {
    const lines = [...said]
    expect.soft(lines.filter((x) => /GOAL/.test(x)).length, 'goal lines read').toBeGreaterThan(0)
    expect.soft(lines.filter((x) => /\(\d+-\d+\)/.test(x)), 'lines with a score in brackets').toEqual([])
    expect.soft(meta, 'the caption under the line-ups').not.toMatch(/lines appear/i)
  })

  test('UI-299: the result screen writes a scorer\'s name once with each of his goals\' minutes after it; the counts add up to the side\'s goals', async () => {
    // with the AI clubs opening no deal for a clone who would refuse them, matchday 1 of this career ends 2–1 with no scorer of two
    // or more; the screen of each next matchday, played by Result, is read until one holds such a scorer, matchday 20 at most
    let many = 0
    for (let md = 1; ; md++) {
      const [home, away] = (await p.getByTestId('result-score').innerText()).split(/\D+/).filter(Boolean).map(Number)
      for (const [side, goals] of [['home', home], ['away', away]] as const) {
        const lines = p.getByTestId(`scorers-${side}`).getByTestId('scorer')
        const counts = await lines.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-goals') ?? '1')))
        expect.soft(counts.reduce((a, b) => a + b, 0), `matchday ${md}, ${side}`).toBe(goals)
        for (const [i, n] of counts.entries()) {
          if (n < 2) continue
          many++
          // the minute of each of his goals, "19', 39'", in place of "×n"
          expect.soft((await lines.nth(i).getByTestId('scorer-minutes').innerText()).split(', ').length, `matchday ${md}, ${side} scorer ${i + 1}`).toBe(n)
        }
      }
      if (many > 0 || md === 20) break
      await p.getByTestId('btn-result-continue').tap()
      await homeSettled(p, 60_000)
      const tab = p.getByTestId('tab-continue')
      // on the cup day the cup match is played first; a lineup the fill cannot mend is picked again before each of the two
      for (let day = true; day;) {
        if (await tab.getAttribute('data-hold') === 'lineup') {
          await p.getByTestId('tab-squad').tap()
          await expect(p.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
          await lineupAutoPick(p)
          await expect(p.getByTestId('tactics-unsaved')).toHaveCount(0)
          await p.getByTestId('tab-home').tap()
        }
        day = await tab.getAttribute('data-action') === 'play-cup-day'
        if (day) { await playCupDay(p); await homeSettled(p, 60_000) }
      }
      await playMatchday(p)
      await expect(p.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toBeVisible({ timeout: MATCH_MS })
      await p.getByTestId('btn-open-result').tap()
      await expect(p.getByTestId('result-own')).toBeVisible({ timeout: MATCH_MS })
      await expect(p.getByTestId('screen-matchday-result')).toContainText(String(md + 1))
    }
    expect.soft(many, 'scorers of two or more').toBeGreaterThan(0)
  })
})

/** The labels of Squad's column head, by the key they name, and the figures of the first starter row, as the boxes of their text: a
 * label's or figure's line is its rank among the lines its head or row takes, from the top. */
const HEAD_KEYS = ['position', 'name', 'age', 'technical', 'physical', 'mental', 'tactical', 'goalkeeping', 'condition'] as const
type Placed = { line: number; top: number; left: number; right: number; mid: number }
async function headAndRow(page: Page): Promise<{ labels: Record<string, Placed>; figures: Record<string, Placed> }> {
  await page.evaluate(() => window.scrollTo(0, 0))
  return page.evaluate((keys) => {
    const text = (el: Element | null) => {
      if (!el) return null
      const r = document.createRange()
      r.selectNodeContents(el)
      const b = r.getBoundingClientRect()
      return b.width > 0 && b.height > 0 ? b : el.getBoundingClientRect()
    }
    // a box whose middle height falls inside the line so far joins it, else it starts the next one
    const place = (boxes: Record<string, DOMRect | null>) => {
      const found = Object.entries(boxes).filter((e): e is [string, DOMRect] => e[1] !== null).sort((a, b) => a[1].top - b[1].top)
      const out: Record<string, { line: number; top: number; left: number; right: number; mid: number }> = {}
      let line = 0, bottom = -Infinity
      for (const [k, b] of found) {
        if (b.top + b.height / 2 > bottom) { line++; bottom = b.bottom } else bottom = Math.max(bottom, b.bottom)
        out[k] = { line, top: b.top, left: b.left, right: b.right, mid: b.left + b.width / 2 }
      }
      return out
    }
    // the starters' own head
    const head = document.querySelector('[data-testid="lineup-head-starter"]')!
    const row = document.querySelector('[data-testid="lineup-list"] li[data-section="starter"] .pick-select')!
    const label = (k: string) => head.querySelector(k === 'condition' ? '[data-testid="head-extra-condition"]' : `[data-testid="sort-${k}"], [data-testid="head-${k}"]`)
    const figure = (k: string) => row.querySelector(k === 'condition' ? '[data-testid="condition"]' : k === 'name' ? '.dt-name' : `[data-col="${k}"]`)
    return {
      labels: place(Object.fromEntries(keys.map((k) => [k, text(label(k))]))),
      figures: place(Object.fromEntries(keys.map((k) => [k, figure(k)?.getBoundingClientRect() ?? null]))),
    }
  }, [...HEAD_KEYS])
}

/** flow.ts's headTopWhenScrolled, returning the head's place even when the page cannot scroll the list above the screen's top. */
async function headTopWhenScrolledSoft(page: Page, list: Locator, head: Locator, by = 60): Promise<number> {
  await list.evaluate((el, d) => {
    let box: Element | null = el.parentElement
    while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement
    const scroller = box ?? document.scrollingElement!
    const top = box ? box.getBoundingClientRect().top : 0
    scroller.scrollTop += el.getBoundingClientRect().top - top + d
  }, by)
  await page.waitForTimeout(200)
  return (await head.boundingBox())?.y ?? Number.NaN
}
