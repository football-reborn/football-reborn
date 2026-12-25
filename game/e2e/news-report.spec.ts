// The newspaper's match report and the friendly day's band (specs/game-ui-news.tsv UI-457…UI-459). One career on the phone: on
// window day 6 page 100's Friendlies band holds the report of the user's friendly of day 5 and the four friendlies news-ref.ts
// picks (his matchday-1 opponent's first, then his division's clubs by last season's ranking), and its red key lists all the day's
// friendlies; then the Result band after the first matchday whose match of his has two goals or more, one a penalty or an own goal.
// Each report is compared with the results the world stores, replayed from the same commands by news-ref.ts. UI-459 runs a career
// at each of the three screens of devices.ts, keeps the screenshots (in FR_SHOTS too when it is set) and checks that no line of the
// band or of the report is cut. The seed is found by firstSeed: the first of e2e-1…e2e-24 whose news-ref.ts output has a marked
// match (matchday 5 or earlier preferred) with a sending-off and an injury between the friendly and that match.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { findNewsSeed, markedMatchday, type NewsRef as Ref, type NewsReport as Report } from './career-seed.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { homeSettled, nextWindowDay } from './flow.ts'
import { playMatchdays, toHome, type Started } from './news-flow.ts'

const REF = fileURLToPath(new URL('./news-ref.ts', import.meta.url))
const DAY = 5
/** The league matchdays the reference replays, among which the report's marked match is looked for. */
const REF_MATCHDAYS = 10
const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(p[k]))

let foundSeed = ''
const seed = (): string => foundSeed || (foundSeed = findNewsSeed().seed)

const windowDay = async (page: Page): Promise<number> => Number((await page.getByTestId('home-phase').innerText()).match(/day (\d+) of 21/)![1])

/** Next window day, the user's friendly played by Result only on its day, until the Home shows window day `day`. */
async function toDay(page: Page, day: number): Promise<void> {
  for (let n = 0; n < 25 && (await windowDay(page)) < day; n++) {
    await homeSettled(page, 60_000)
    await nextWindowDay(page)
    await homeSettled(page, 60_000)
  }
  expect(await windowDay(page)).toBe(day)
}

/** Page 100's rows as its reader gives them, every row written: [key, text]. */
async function newsLines(page: Page): Promise<[string, string][]> {
  const news = page.getByTestId('home-news')
  await news.getByTestId('tt-scroll').tap()   // a tap on page 100 writes the rows still to come at once
  const read = () => news.locator('.sr-only p').evaluateAll((els) => els.map((e) => [(e as HTMLElement).dataset.row ?? '', e.textContent ?? ''] as [string, string]))
  await expect.poll(async () => (await read()).length, { message: 'page 100 written' }).toBeGreaterThan(10)
  let last = -1, rows = await read()
  while (rows.length !== last) { last = rows.length; await page.waitForTimeout(300); rows = await read() }
  return rows
}

/** `text` holds `name`, or its start cut with an ellipsis. */
const named = (text: string, name: string): boolean => {
  if (text.includes(name)) return true
  const cut = text.match(/(\S[^…]*)…/)?.[1]
  return !!cut && name.startsWith(cut.split(/\d+(?:\+\d+)?' /).pop()!)
}

/** The report rows `at`:* against the reference: the clubs and goals, each goal's minute, scorer, penalty mark and club, the
 *  sendings-off and the injuries. An item's wrapped rows are joined before checking it. */
function expectReport(lines: [string, string][], at: string, r: Report): void {
  const of = (key: string) => lines.find(([k]) => k === key)?.[1].trim() ?? ''
  expect(of(`${at}:home`), `${at}: the home club's goals`).toMatch(new RegExp(`\\s${r.homeGoals}$`))
  expect(of(`${at}:away`), `${at}: the away club's goals`).toMatch(new RegExp(`\\s${r.awayGoals}$`))
  const grouped = (prefix: string): string[] => {
    const base = lines.filter(([k]) => k.startsWith(prefix) && /^\d+$/.test(k.slice(prefix.length))).map(([k]) => k)
    return base.map((k) => lines.filter(([key]) => key === k || key.startsWith(`${k}:`)).map(([, t]) => t.trim()).join(' '))
  }
  const goals = grouped(`${at}:goal:`)
  expect(goals, `${at}: one line a goal`).toHaveLength(r.goals.length)
  r.goals.forEach((g, i) => {
    const text = goals[i]
    expect(text.startsWith(`${g.at} `), `${at} goal ${i}: the minute ${g.at} in ${text}`).toBe(true)
    expect(text.endsWith(` ${g.club}`), `${at} goal ${i}: the club ${g.club} in ${text}`).toBe(true)
    const ogMark = (en as Record<string, string>)['news.og'] ?? '(o.g.)'
    if (g.og) {
      expect(g.name, `${at} goal ${i}: the own goal's author`).not.toBeNull()
      expect(named(text, g.name!), `${at} goal ${i}: the own goal's author ${g.name} in ${text}`).toBe(true)
      expect(text.includes(ogMark), `${at} goal ${i}: the own-goal mark in ${text}`).toBe(true)
    } else {
      expect(named(text, g.name ?? en['result.own-goal']), `${at} goal ${i}: the scorer ${g.name} in ${text}`).toBe(true)
      expect(text.includes(ogMark), `${at} goal ${i}: no own-goal mark in ${text}`).toBe(false)
    }
    expect(text.includes(en['news.pen']), `${at} goal ${i}: the penalty mark in ${text}`).toBe(g.pen)
  })
  const off = grouped(`${at}:card:`)
  expect(off, `${at}: one line a sending-off, no yellow card`).toHaveLength(r.off.length)
  r.off.forEach((c, i) => {
    const text = off[i]
    expect(text.startsWith(`${c.at} `) && text.endsWith(` ${c.club}`), `${at} sending-off ${i}: ${c.at} ${c.club} in ${text}`).toBe(true)
    expect(named(text, c.name ?? ''), `${at} sending-off ${i}: ${c.name} in ${text}`).toBe(true)
    expect(text.includes(` · ${en[`news.card.${c.kind}`]} `), `${at} sending-off ${i}: ${c.kind} in ${text}`).toBe(true)
  })
  expect(lines.some(([k]) => k === `${at}:sent-off`), `${at}: the Sent off head`).toBe(r.off.length > 0)
  const injuries = grouped(`${at}:injury:`)
  expect(injuries, `${at}: one line an injury`).toHaveLength(r.injuries.length)
  r.injuries.forEach((c, i) => {
    const text = injuries[i]
    expect(text.startsWith(`${c.at} `) && text.endsWith(` ${c.club}`), `${at} injury ${i}: ${c.at} ${c.club} in ${text}`).toBe(true)
    expect(named(text, c.name ?? ''), `${at} injury ${i}: ${c.name} in ${text}`).toBe(true)
  })
  expect(lines.some(([k]) => k === `${at}:injuries`), `${at}: the Injuries head`).toBe(r.injuries.length > 0)
  expect(lines.filter(([k]) => k.startsWith(`${at}:change`)), `${at}: no change`).toEqual([])
}

const refOf = (s: Started, n: number): Ref =>
  JSON.parse(execFileSync('node', [REF, seed(), '0', String(s.clubId), String(s.coachId), s.firstName, String(DAY), String(n)], { encoding: 'utf8', maxBuffer: 1 << 24 })) as Ref

const marked = (ref: Ref): number => {
  const md = markedMatchday(ref)
  expect(md, `a match of the user's with a penalty or an own goal among matchdays 1–${REF_MATCHDAYS}`).toBeDefined()
  return md!
}

test.describe.serial('the match report', () => {
  let page: Page
  let started: Started
  let ref: Ref
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    page = await browser.newPage(PHONE)
    started = await toHome(page, seed())
    ref = refOf(started, REF_MATCHDAYS)
    await toDay(page, DAY + 1)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-458: after a friendly day the Friendlies band holds the user\'s report, then at most four other friendlies, his next league opponent\'s first, then his division\'s clubs by the table, and its key lists all the day\'s friendlies', async () => {
    const lines = await newsLines(page)
    const keys = lines.map(([k]) => k)
    const head = keys.indexOf('friendlies')
    expect(head, 'the Friendlies band').toBeGreaterThan(0)
    expect(lines[head][1]).toContain(fill(en['news.friendlies'], { day: DAY }).toUpperCase())
    // the friendly's competition label heads the user's report
    expect(keys.slice(head + 1, head + 3), 'the user\'s report first, under its label').toEqual(['friendly-label', 'friendly:home'])
    const band = keys.filter((k) => /^friendly:\d+-\d+$/.test(k)).map((k) => k.slice('friendly:'.length))
    expect(band).toEqual(ref.friendly.band)
    expect(band[0].split('-').map(Number), 'the next league opponent\'s friendly first').toContain(ref.friendly.opponent)
    const all = keys.indexOf('friendlies-all')
    expect(all, 'the line naming the key, closing the band').toBeGreaterThan(keys.lastIndexOf(`friendly:${band.at(-1)}`))
    expect(lines[all][1].trim()).toBe(fill(en['news.friendlies-all.other'], { count: ref.friendly.count }))
    await page.getByTestId('btn-open-friendlies').tap()
    await expect(page.getByTestId('round-friendlies')).toHaveAttribute('data-day', String(DAY))
    await expect(page.getByTestId('round-friendly')).toHaveCount(ref.friendly.count)
    await expect(page.getByTestId('round-friendly').first()).toHaveAttribute('data-own', 'true')
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-457: after a friendly and after a league match of the user\'s with several goals, the newspaper lists each goal with its minute, scorer and club in the order scored, a penalty marked, then the sendings-off and the injuries with their minutes, and no yellow card or change', async () => {
    test.setTimeout(900_000)
    const md = marked(ref)
    const both = [ref.friendly.report, ref.league[md - 1].report]
    expect(both.some((r) => r.off.length > 0), 'a sending-off in the friendly or the marked match').toBe(true)
    expect(both.some((r) => r.injuries.length > 0), 'an injury in the friendly or the marked match').toBe(true)
    expectReport(await newsLines(page), 'friendly', ref.friendly.report)
    await playMatchdays(page, md)
    const lines = await newsLines(page)
    expect(lines.find(([k]) => k === 'result')?.[1]).toContain(fill(en['news.result'], { matchday: md }).toUpperCase())
    expectReport(lines, 'result', ref.league[md - 1].report)
  })
})

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

/** Page 100 scrolled so the row `key` is at the top of the page. */
async function showRow(page: Page, key: string): Promise<void> {
  const news = page.getByTestId('home-news')
  await news.scrollIntoViewIfNeeded()
  await news.evaluate((root, k) => {
    const i = [...root.querySelectorAll('.sr-only p')].findIndex((p) => (p as HTMLElement).dataset.row === k)
    const row = root.querySelectorAll('.tt-grid .tt-row-line')[i] as HTMLElement | undefined
    if (row) window.scrollBy(0, row.getBoundingClientRect().top)
  }, key)
}

/** Every row of the band `head` up to the next band: its text whole (no ellipsis) and its line inside the page and its box. */
async function expectWhole(page: Page, head: string, at: string): Promise<void> {
  const lines = await newsLines(page)
  const from = lines.findIndex(([k]) => k === head)
  expect(from, head).toBeGreaterThan(0)
  const rows = lines.slice(from + 1).filter(([k]) => k.startsWith(`${at}:`) || (head === 'friendlies' && (k.startsWith('friendly:') || k === 'friendlies-all')))
  expect(rows.filter(([k]) => /:(goal|card|injury):/.test(k)).length, `${head}: the report's minute lines`).toBeGreaterThan(0)
  for (const [k, text] of rows) expect(text.includes('…'), `${k}: ${text}`).toBe(false)
  const bad = await page.getByTestId('home-news').evaluate((root, keys) => {
    const width = document.documentElement.clientWidth
    const readers = [...root.querySelectorAll('.sr-only p')] as HTMLElement[]
    const lines = root.querySelectorAll('.tt-grid .tt-row-line')
    const out: string[] = []
    if (document.documentElement.scrollWidth > width) out.push(`page ${document.documentElement.scrollWidth} > ${width}`)
    readers.forEach((p, i) => {
      if (!keys.includes(p.dataset.row ?? '')) return
      const el = lines[i] as HTMLElement | undefined
      if (!el) { out.push(`no line: ${p.dataset.row}`); return }
      const r = el.getBoundingClientRect()
      if (el.scrollWidth > el.clientWidth + 1) out.push(`cut: ${p.textContent}`)
      if (r.right > width + 0.5 || r.left < -0.5) out.push(`out: ${p.textContent}`)
    })
    return out
  }, rows.map(([k]) => k))
  expect(bad).toEqual([])
}

test.describe('the match report at each screen', () => {
  // one test for the row (the adapter takes one test an ID), the three screens one after the other, each on a career of its own
  test('UI-459: at the phone and the MatePad in landscape and in portrait, no line of the user\'s report or of the Friendlies band is cut, after a friendly and after a league match', async ({ browser }, info) => {
    test.setTimeout(3 * 900_000)
    for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
      await test.step(name, async () => {
        const page = await browser.newPage(device)
        await page.emulateMedia({ reducedMotion: 'reduce' })
        try {
          const at = `${name}-${device.viewport.width}x${device.viewport.height}`
          const started = await toHome(page, seed())
          await toDay(page, DAY + 1)
          await expectWhole(page, 'friendlies', 'friendly')
          await showRow(page, 'friendlies')
          await shot(page, info, `news-friendly-${at}`)
          const md = marked(refOf(started, REF_MATCHDAYS))
          await playMatchdays(page, md)
          await expectWhole(page, 'result', 'result')
          await showRow(page, 'result')
          await shot(page, info, `news-league-${at}`)
        } finally { await page.close() }
      })
    }
  })
})
