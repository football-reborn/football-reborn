// (specs/game-ui-teletext.tsv UI-3000…UI-3007): the teletext pages on the phone (360×780, DPR 3) and the MatePad in landscape
// (1200×673). UI-3000…UI-3005 and UI-3006's second part resume season-saves.ts's `late` save (season 1's first matchday after the
// winter window); UI-3006 first walks New Career to the draft's intro; UI-3007 resumes its `draft` save (season 2's youth draft,
// the user's club on the clock) and finishes the youth draft to the summer window's day 1. `G286E_SHOTS=<folder>` saves the
// screenshots there as `<name>-<size>.png`; otherwise none are taken.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, closeMoments, drawAll, goKey, homeAfter, offlineGitHub, openSeed, openTransfers, resumeSave } from './flow.ts'
import { seasonSaves } from './season-saves.ts'
import { newChosenContext } from './context.ts'

const SHOTS = process.env.G286E_SHOTS
const SIZES = [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE]] as const

interface ReaderRow {
  key: string | null
  text: string
  /** The row's text with its `span[data-testid="name-key"]` children taken out. */
  withoutNames: string
  bar: boolean
  title: boolean
}

/** `text` escaped for a regular expression. */
const esc = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Runs of spaces read as one, trimmed. */
const norm = (text: string): string => text.replace(/\s+/g, ' ').trim()
/** An alternation of every club's whole name, longest first. */
const namePattern = (clubs: readonly { name: string }[]): string =>
  clubs.map((c) => c.name).sort((a, b) => b.length - a.length).map(esc).join('|')

/** with G286E_SHOTS set, the viewport (fullPage) saved there as `name` after page 100 is written; otherwise nothing. */
async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return
  // every teletext page on the screen written whole, so the picture shows its rows and not the frame still filling
  if (await page.locator('[data-testid^="tt-"] .tt-grid').count() > 0) {
    await expect(page.locator('[data-testid^="tt-"] .tt-wait')).toHaveCount(0, { timeout: 30_000 })
    await page.evaluate(() => Promise.all(document.getAnimations()
      .filter((a) => (a as CSSAnimation).animationName === 'tt-in')
      .map((a) => a.finished.catch(() => undefined))))
  }
  fs.mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: path.join(SHOTS, name), fullPage: true })
}

/** Page 100 on screen, its latest issue arrived (its masthead row in the reader). */
async function waitPage100(page: Page): Promise<void> {
  const term = page.getByTestId('tt-100')
  await expect(term).toBeVisible({ timeout: 120_000 })
  await expect(term.locator('.sr-only p[data-row="masthead"]')).toBeAttached({ timeout: 120_000 })
}

/** Page 100's reader rows, all written; `withoutNames` takes the name-key spans out, `bar`/`title` match the grid's rows. */
async function pageRows(page: Page): Promise<ReaderRow[]> {
  const term = page.getByTestId('tt-100')
  await waitPage100(page)
  if (await term.locator('.tt-wait').count() > 0) {
    await term.getByTestId('tt-scroll').tap()
    // a tap that lands on a name once the page finished writing opens that clone's card: close it
    const card = page.getByTestId('dialog-card')
    if (await card.isVisible().catch(() => false)) await page.getByTestId('btn-card-close').tap()
  }
  await expect(term.locator('.tt-wait')).toHaveCount(0, { timeout: 30_000 })
  return term.evaluate((el) => {
    const lines = [...el.querySelectorAll('.tt-grid .tt-row-line')]
    return [...el.querySelectorAll('.sr-only p')].map((p, i) => {
      const clone = p.cloneNode(true) as HTMLElement
      clone.querySelectorAll('span[data-testid="name-key"]').forEach((n) => n.remove())
      const line = lines[i]
      return {
        key: p.getAttribute('data-row'),
        text: p.textContent ?? '',
        withoutNames: clone.textContent ?? '',
        bar: !!line && line.classList.contains('tt-bar'),
        title: !!line && line.classList.contains('tt-title'),
      }
    })
  })
}

/** The reader rows of terminal `id` (pages other than page 100 are written whole at once). */
async function readerRows(page: Page, id: number): Promise<{ key: string | null; text: string }[]> {
  return page.getByTestId(`tt-${id}`).locator('.sr-only p').evaluateAll((els) => els.map((e) => ({
    key: e.getAttribute('data-row'), text: e.textContent ?? '',
  })))
}

/** Opens the archive from Home and waits for its terminal. */
async function openArchive(page: Page): Promise<void> {
  await page.getByTestId('btn-open-archive').tap()
  await expect(page.getByTestId('screen-newspaper-archive')).toBeVisible()
  await expect(page.getByTestId('tt-140')).toBeVisible()
}

/** Opens the archive's newest issue (its first row) and waits for page 141. */
async function openNewestIssue(page: Page): Promise<void> {
  const first = page.locator('[data-testid^="archive-issue-"]').first()
  await expect(first, 'the archive lists an issue').toBeVisible({ timeout: 60_000 })
  await first.tap()
  await expect(page.getByTestId('screen-newspaper-issue')).toBeVisible()
  await expect(page.getByTestId('tt-141')).toBeVisible()
}

/** Back twice: from the issue to the archive, then Home. */
async function backToHome(page: Page): Promise<void> {
  await page.getByTestId('btn-back').tap()
  await expect(page.getByTestId('screen-newspaper-archive')).toBeVisible()
  await page.getByTestId('btn-back').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible()
}

interface ScrollMetrics {
  scroll: number | null
  lastBottom: number | null
  glassBottom: number | null
  viewport: { width: number; height: number }
  box: { x: number; y: number; width: number; height: number } | null
}

/** page `id`'s scroll box, its last row against its glass, then its last row scrolled into view. */
async function scrollMetrics(page: Page, id: number): Promise<ScrollMetrics> {
  const term = page.getByTestId(`tt-${id}`)
  const metrics = await term.evaluate((el) => {
    const scroller = el.querySelector<HTMLElement>('[data-testid="tt-scroll"]')
    const glass = el.querySelector<HTMLElement>('.glass')
    const lines = [...el.querySelectorAll<HTMLElement>('.tt-grid .tt-row-line')]
    const last = lines[lines.length - 1]
    return {
      scroll: scroller ? scroller.scrollHeight - scroller.clientHeight : null,
      lastBottom: last ? last.getBoundingClientRect().bottom : null,
      glassBottom: glass ? glass.getBoundingClientRect().bottom : null,
    }
  })
  const lastRow = term.locator('.tt-grid .tt-row-line').last()
  await lastRow.scrollIntoViewIfNeeded()
  const box = await lastRow.boundingBox()
  return { ...metrics, viewport: page.viewportSize()!, box }
}

/** The reasons page `id`'s scroll measurements fail the row (empty when it passes). */
function scrollProblems(id: number, m: ScrollMetrics): string[] {
  const out: string[] = []
  if (m.scroll === null) out.push(`page ${id}: no tt-scroll`)
  else if (m.scroll > 1) out.push(`page ${id}: tt-scroll scrolls ${m.scroll}px of its own`)
  if (m.lastBottom === null || m.glassBottom === null) out.push(`page ${id}: no row or glass`)
  else if (m.lastBottom > m.glassBottom + 0.5) out.push(`page ${id}: last row bottom ${m.lastBottom} under glass bottom ${m.glassBottom}`)
  if (!m.box) out.push(`page ${id}: last row has no box`)
  else if (m.box.x < -0.5 || m.box.y < -0.5 || m.box.x + m.box.width > m.viewport.width + 0.5 || m.box.y + m.box.height > m.viewport.height + 0.5)
    out.push(`page ${id}: last row ${JSON.stringify(m.box)} outside viewport ${JSON.stringify(m.viewport)}`)
  return out
}

/** page `pageNo` of `screen` opens with its header and no title row repeats the screen's h1. */
async function checkScreen(page: Page, screen: string, pageNo: number): Promise<string[]> {
  const screenEl = page.getByTestId(`screen-${screen}`)
  await expect(screenEl).toBeVisible()
  const term = page.getByTestId(`tt-${pageNo}`)
  await expect(term).toBeVisible()
  const problems: string[] = []
  const reader = await term.locator('.sr-only p').evaluateAll((els) => els.map((e) => e.textContent ?? ''))
  if (reader.length === 0) problems.push(`page ${pageNo}: no reader rows`)
  else if (!new RegExp(`^\\s*${pageNo}\\s+\\S`).test(reader[0])) problems.push(`page ${pageNo}: first reader row "${reader[0].trim()}" does not start with its page number`)
  const h1 = screenEl.locator('h1:not(.sr-only)')   // a heading only a screen reader hears is no title above the page
  if (await h1.count() > 0) {
    const title = (await h1.first().textContent() ?? '').trim().toUpperCase()
    const titles = await term.locator('.tt-grid .tt-title').evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim().toUpperCase()))
    for (const t of titles) if (t.includes(title)) problems.push(`page ${pageNo}: title row "${t}" repeats the screen title "${title}"`)
  }
  return problems
}

/** page 100's final table and the reasons it is not season 1's final table. */
function finalTable(rows: ReaderRow[], where: string, anyTableAfter: boolean): { problems: string[]; tableRows: { club: string; points: number }[] } {
  const problems: string[] = []
  const texts = rows.map((r) => norm(r.text))
  const bandIdx = texts.findIndex((t) => t === 'FINAL TABLE · SEASON 1')
  if (bandIdx < 0) problems.push(`${where}: no row reads FINAL TABLE · SEASON 1`)
  const after = anyTableAfter ? 'TABLE AFTER MATCHDAY' : 'TABLE AFTER MATCHDAY 38'
  if (texts.some((t) => t.includes(after))) problems.push(`${where}: a row reads ${after}`)
  const tableRows: { club: string; points: number }[] = []
  if (bandIdx >= 0) {
    for (let i = bandIdx + 1; i < texts.length; i++) {
      const m = /^\s*(\d+)\s+(.+?)\s+(\d+)$/.exec(texts[i])
      if (m) tableRows.push({ club: m[2], points: Number(m[3]) })
    }
    // the top and bottom three and the clubs beside the user's: six rows when he finished in the first two or the last two
    if (tableRows.length < 6) problems.push(`${where}: the table has ${tableRows.length} rows, fewer than 6`)
    if (tableRows.length > 0) {
      if (tableRows.every((r) => r.points === 0)) problems.push(`${where}: every club is on 0 points`)
      if (tableRows[0].points < tableRows[tableRows.length - 1].points)
        problems.push(`${where}: the first club's ${tableRows[0].points} points are under the last's ${tableRows[tableRows.length - 1].points}`)
    }
  }
  return { problems, tableRows }
}

for (const [name, device] of SIZES) {
  test(`UI-3000: page 100 names every club in full and never by its short name (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      const saves = await seasonSaves()
      await resumeSave(page, saves.late)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const rows = await pageRows(page)
      await shot(page, `home-${name}.png`)
      const alt = namePattern(saves.clubs)

      // a. the round's results read "<home name> <goals>–<goals> <away name>", a wrapped pair joined
      const clubRe = new RegExp(`^(${alt}) \\d+–\\d+ (${alt})$`)
      const groups = new Map<string, string[]>()
      for (const r of rows) {
        const m = /^round-(\d+)(?::|$)/.exec(r.key ?? '')
        if (!m) continue
        const base = `round-${m[1]}`
        groups.set(base, [...(groups.get(base) ?? []), r.text])
      }
      expect(groups.size, 'page 100 carries the round\'s results').toBeGreaterThan(0)
      const roundBad: string[] = []
      for (const [key, texts] of groups) {
        const joined = norm(texts.join(' '))
        if (!clubRe.test(joined)) roundBad.push(`${key}: "${joined}"`)
      }
      expect(roundBad, 'each round result reads "<home name> <goals>–<goals> <away name>"').toEqual([])

      // b. each goal, sending-off and injury ends with its club's whole name
      const itemKeys = rows.flatMap((r) => {
        const m = /^(result:(?:goal|card|injury):\d+)$/.exec(r.key ?? '')
        return m ? [m[1]] : []
      })
      const nameEnd = new RegExp(` (${alt})$`)
      const reportBad: string[] = []
      for (const itemKey of itemKeys) {
        const joined = norm(rows.filter((r) => r.key === itemKey || (r.key ?? '').startsWith(`${itemKey}:`)).map((r) => r.text).join(' '))
        if (!nameEnd.test(joined)) reportBad.push(`${itemKey}: "${joined}"`)
      }
      expect(reportBad, 'each goal, sending-off and injury ends with its club\'s whole name').toEqual([])

      // c. once the names are taken out, no row but a band or a title holds a club's short name as a word
      const shortBad: string[] = []
      rows.forEach((r, i) => {
        if (r.bar || r.title) return
        for (const c of saves.clubs) {
          if (new RegExp(`(^|[^A-Za-z])${esc(c.shortName)}([^A-Za-z]|$)`).test(r.withoutNames)) shortBad.push(`row ${i} (${r.key ?? ''}): ${c.shortName}`)
        }
      })
      expect(shortBad, 'no row of page 100 holds a club\'s short name as a word once names are taken out').toEqual([])

      // d. no club name ends in an ellipsis
      const ellipsisBad: string[] = []
      for (const r of rows) {
        const text = norm(r.text)
        for (const c of saves.clubs) {
          if (text.includes(`${c.name}…`)) ellipsisBad.push(`row ${r.key ?? ''}: ${c.name}…`)
          for (const word of c.name.split(/\s+/)) {
            if (word && text.endsWith(`${word}…`)) ellipsisBad.push(`row ${r.key ?? ''}: ends with ${word}…`)
          }
        }
      }
      expect(ellipsisBad, 'no club name ends in an ellipsis').toEqual([])
    } finally {
      await context.close()
    }
  })

  test(`UI-3001: page 100's kick-off block reads in words (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      const saves = await seasonSaves()
      await resumeSave(page, saves.late)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const rows = await pageRows(page)
      await shot(page, `kickoff-${name}.png`)
      const texts = rows.map((r) => norm(r.text))
      const at = texts.findIndex((t) => t.startsWith('KICK-OFF'))
      expect(at, 'page 100 carries the kick-off band').toBeGreaterThanOrEqual(0)
      let end = rows.length
      for (let i = at + 1; i < rows.length; i++) {
        if (rows[i].bar || texts[i] === '') { end = i; break }
      }
      // a long club name carries its line onto a second row: a line's rows, `<key>:<n>`, read as one
      const lines = new Map<string, string>()
      for (let i = at + 1; i < end; i++) {
        const key = (rows[i].key ?? String(i)).replace(/:\d+$/, '')
        lines.set(key, `${lines.get(key) ?? ''} ${texts[i]}`.trim())
      }
      const block = [...lines.values()]
      const alt = namePattern(saves.clubs)
      const placeRe = new RegExp(`^(${alt}) is \\d+(st|nd|rd|th) with \\d+ points?$`)
      const places = block.map((t, i) => ({ t, i, m: placeRe.exec(t) })).filter((x) => x.m)
      expect(places.length, 'the kick-off block gives each club\'s place in words').toBeGreaterThanOrEqual(2)
      const userClub = saves.clubs.find((c) => c.clubId === saves.userClubId)?.name
      expect(places[0]?.m?.[1], 'the user\'s club comes first').toBe(userClub)
      const lastBad: string[] = []
      for (const p of places) {
        const next = block[p.i + 1] ?? ''
        if (!/^Last( \d+ matches| match): /.test(next)) lastBad.push(`after "${p.t}": "${next}" does not start with Last ...:`)
        else {
          const rest = next.replace(/^Last( \d+ matches| match): /, '')
          if (!/^\d+ (won|drawn|lost)(, \d+ (won|drawn|lost))*$/.test(rest)) lastBad.push(`after "${p.t}": "${next}" has words other than won, drawn, lost`)
        }
      }
      expect(lastBad, 'under each place reads the club\'s last results in words').toEqual([])
      const missing = block.some((t) => t === 'No one injured or suspended')
        || block.some((t) => / is injured for \d+ matchdays?$/.test(t))
        || block.some((t) => / is banned for \d+ match(es)?$/.test(t))
      expect(missing, 'the block names the user\'s missing players in words, or says no one is missing').toBe(true)
      const missRe = new RegExp(`^(${alt}) misses \\d+ players?$`)
      const missBad = block.filter((t) => / misses \d+ players?$/.test(t)).filter((t) => !missRe.test(t))
      expect(missBad, 'a club that misses players starts the row with its whole name').toEqual([])
      const forbidden = /^\s*YOU\b|^\s*OUT\b|\bpts\b|\b\d+ md\b/
      const badRows = rows.filter((r) => forbidden.test(r.text)).map((r) => `${r.key ?? ''}: "${r.text.trim()}"`)
      expect(badRows, 'no row of page 100 reads YOU, OUT, pts or md').toEqual([])
    } finally {
      await context.close()
    }
  })

  test(`UI-3002: each teletext header holds its page number and the date, with no ACCORD, and the mastheads read "<league> NEWS" (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      const saves = await seasonSaves()
      await resumeSave(page, saves.late)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const home = await pageRows(page)
      await shot(page, `home-${name}.png`)

      await openArchive(page)
      const firstIssue = page.locator('[data-testid^="archive-issue-"]').first()
      await expect(firstIssue, 'the archive lists an issue').toBeVisible({ timeout: 60_000 })
      const archiveRows = await readerRows(page, 140)
      const archiveTexts = await page.locator('[data-testid^="archive-issue-"]').evaluateAll((els) => els.map((e) => e.textContent ?? ''))
      await shot(page, `archive-${name}.png`)
      await firstIssue.tap()
      await expect(page.getByTestId('screen-newspaper-issue')).toBeVisible()
      await expect(page.getByTestId('tt-141')).toBeVisible()
      const issueRows = await readerRows(page, 141)
      const issueH1 = (await page.getByTestId('screen-newspaper-issue').locator('h1').textContent() ?? '').trim()
      await shot(page, `issue-${name}.png`)
      await backToHome(page)
      await openTransfers(page)
      await expect(page.getByTestId('screen-transfers')).toBeVisible()
      await expect(page.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
      await expect(page.getByTestId('tt-120')).toBeVisible()
      const transferRows = await readerRows(page, 120)
      await shot(page, `transfers-${name}.png`)

      const pages = [
        { page: 100, rows: home },
        { page: 140, rows: archiveRows },
        { page: 141, rows: issueRows },
        { page: 120, rows: transferRows },
      ]
      const headerBad: string[] = []
      for (const p of pages) {
        const first = p.rows[0]
        if (!first) headerBad.push(`page ${p.page}: no reader rows`)
        else {
          if (!new RegExp(`^\\s*${p.page}\\s+\\S`).test(first.text)) headerBad.push(`page ${p.page}: header "${first.text.trim()}" does not start with its page number and date`)
          if (first.text.includes('ACCORD')) headerBad.push(`page ${p.page}: header "${first.text.trim()}" carries ACCORD`)
        }
      }
      expect(headerBad, 'each page\'s header holds its page number and the date, ACCORD left out').toEqual([])
      const masthead = home.find((r) => r.key === 'masthead')
      expect(masthead, 'page 100 carries a masthead row').toBeTruthy()
      expect(norm(masthead?.text ?? ''), 'page 100\'s masthead reads "<LEAGUE> NEWS · ISSUE <n>"').toMatch(/^[A-Z]+(?: [A-Z]+)* NEWS · ISSUE \d+$/)
      const masthead141 = issueRows.find((r) => r.key === 'masthead')
      expect(masthead141, 'page 141 carries a masthead row').toBeTruthy()
      expect(norm(masthead141?.text ?? ''), 'page 141\'s masthead reads "<LEAGUE> NEWS"').toMatch(/^[A-Z]+(?: [A-Z]+)* NEWS$/)
      expect(issueH1, 'page 141\'s screen title names the issue number').toMatch(/^Issue \d+$/)
      const noBad: string[] = []
      for (const t of archiveTexts) if (t.includes('No.')) noBad.push(`archive row: "${t.trim()}"`)
      for (const p of pages) for (const r of p.rows) if (r.text.includes('No.')) noBad.push(`page ${p.page} row: "${r.text.trim()}"`)
      expect(noBad, 'no page or archive row reads "No."').toEqual([])
    } finally {
      await context.close()
    }
  })

  test(`UI-3003: the teletext pages grow with their rows and page 100 holds its height (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      const saves = await seasonSaves()
      await resumeSave(page, saves.late)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const tt100 = page.getByTestId('tt-100')
      await expect(tt100).toBeVisible({ timeout: 120_000 })
      await page.waitForFunction(() => {
        const t = document.querySelector('[data-testid="tt-100"]')
        if (!t) return false
        return t.querySelectorAll('.tt-wait').length > 0 && t.querySelectorAll('.sr-only p').length >= 12
      }, undefined, { timeout: 60_000, polling: 30 })
      const firstHeight = await tt100.evaluate((el) => el.getBoundingClientRect().height)
      await tt100.getByTestId('tt-scroll').tap()
      const card = page.getByTestId('dialog-card')
      if (await card.isVisible().catch(() => false)) await page.getByTestId('btn-card-close').tap()
      await expect(tt100.locator('.tt-wait')).toHaveCount(0, { timeout: 30_000 })
      const secondHeight = await tt100.evaluate((el) => el.getBoundingClientRect().height)
      await shot(page, `home-${name}.png`)
      const homeM = await scrollMetrics(page, 100)

      await openArchive(page)
      await openNewestIssue(page)
      const issueM = await scrollMetrics(page, 141)
      await shot(page, `issue-${name}.png`)
      await backToHome(page)
      await openTransfers(page)
      await expect(page.getByTestId('screen-transfers')).toBeVisible()
      await expect(page.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
      await expect(page.getByTestId('tt-120')).toBeVisible()
      const transferM = await scrollMetrics(page, 120)
      await shot(page, `transfers-${name}.png`)

      expect(Math.abs(secondHeight - firstHeight), 'page 100 holds its full height while it is written and after the tap').toBeLessThanOrEqual(1)
      const problems = [
        ...scrollProblems(100, homeM),
        ...scrollProblems(141, issueM),
        ...scrollProblems(120, transferM),
      ]
      expect(problems, 'each page holds every row with no scroll of its own, its last row whole inside its frame, and scrolls to it').toEqual([])
    } finally {
      await context.close()
    }
  })

  test(`UI-3004: every competition label stands inside its own row and reads whole (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      const saves = await seasonSaves()
      await resumeSave(page, saves.late)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const rows = await pageRows(page)
      await shot(page, `home-${name}.png`)
      const term = page.getByTestId('tt-100')
      const comps = await term.locator('.tt-grid .tt-comp').evaluateAll((spans) => spans.map((span) => {
        const row = span.closest('.tt-row-line')
        const prev = row?.previousElementSibling ?? null
        const next = row?.nextElementSibling ?? null
        const rect = span.getBoundingClientRect()
        const prevRect = prev && prev.classList.contains('tt-row-line') ? prev.getBoundingClientRect() : null
        const nextRect = next && next.classList.contains('tt-row-line') ? next.getBoundingClientRect() : null
        return {
          rowText: row?.textContent ?? '',
          top: rect.top,
          bottom: rect.bottom,
          prevBottom: prevRect ? prevRect.bottom : null,
          nextTop: nextRect ? nextRect.top : null,
        }
      }))
      expect(comps.length, 'page 100 carries a competition label').toBeGreaterThan(0)
      const geomBad = comps.flatMap((c, i) => {
        const out: string[] = []
        if ([...c.rowText].length > 40) out.push(`label ${i}: row text has ${[...c.rowText].length} characters`)
        if (c.prevBottom !== null && c.top < c.prevBottom - 0.5) out.push(`label ${i}: top ${c.top} above previous row bottom ${c.prevBottom}`)
        if (c.nextTop !== null && c.bottom > c.nextTop + 0.5) out.push(`label ${i}: bottom ${c.bottom} below next row top ${c.nextTop}`)
        return out
      })
      expect(geomBad, 'every competition label stands inside its own row, clear of the rows above and below').toEqual([])

      const resultBand = rows.find((r) => r.key === 'result')
      expect(resultBand, 'page 100 carries the result band').toBeTruthy()
      const md = /\d+/.exec(resultBand?.text ?? '')
      expect(md, 'the result band names its matchday').not.toBeNull()
      const n = md?.[0] ?? ''
      const labelRows = rows.filter((r) => r.key === 'result-label' || (r.key ?? '').startsWith('result-label:'))
      expect(labelRows.length, 'page 100 carries the result\'s competition label').toBeGreaterThan(0)
      const labels = labelRows.map((r) => norm(r.text))
      const joined = labels.join(' ')
      const single = labels.length === 1 && labels[0].includes(' · MATCHDAY')
      const division = single ? labels[0].slice(0, labels[0].indexOf(' · MATCHDAY')) : labels.slice(0, -1).join(' ')
      const labelBad: string[] = []
      if (joined.includes('…')) labelBad.push(`the label holds an ellipsis: "${joined}"`)
      if (division.length === 0) labelBad.push('no division name before MATCHDAY')
      if (division !== division.toUpperCase()) labelBad.push(`the division name is not in capitals: "${division}"`)
      if (!new RegExp(`MATCHDAY ${n}$`).test(joined)) labelBad.push(`the label does not end with MATCHDAY ${n}: "${joined}"`)
      expect(labelBad, 'the result\'s label reads the division\'s name and MATCHDAY <n> whole').toEqual([])
    } finally {
      await context.close()
    }
  })

  test(`UI-3005: the archive's season-1 issues read Issue <n> down to Issue 1 and the oldest opens Issue 1 (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      const saves = await seasonSaves()
      await resumeSave(page, saves.late)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await openArchive(page)
      const season1 = page.locator('[data-testid^="archive-issue-1-"]')
      await expect(season1.first(), 'the archive lists season 1\'s issues').toBeVisible({ timeout: 60_000 })
      const numbers = await season1.evaluateAll((els) => els.map((e) => (e.querySelector('span')?.textContent ?? '').trim()))
      await shot(page, `archive-${name}.png`)
      await season1.last().tap()
      await expect(page.getByTestId('screen-newspaper-issue')).toBeVisible()
      await expect(page.getByTestId('tt-141')).toBeVisible()
      const h1 = (await page.getByTestId('screen-newspaper-issue').locator('h1').textContent() ?? '').trim()
      await shot(page, `issue-${name}.png`)
      const expected = numbers.map((_, i) => `Issue ${numbers.length - i}`)
      expect(numbers, 'season 1\'s archive rows read Issue n down to Issue 1, each number once and none 0').toEqual(expected)
      expect(numbers, 'no season-1 archive row reads Issue 0').not.toContain('Issue 0')
      expect(h1, 'the oldest issue opens with the screen title Issue 1').toBe('Issue 1')
    } finally {
      await context.close()
    }
  })

  test(`UI-3006: New Career's teletext pages and the archive repeat no screen title and open with their header (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      const problems: string[] = []
      await openSeed(page, 'e2e-1')
      await offlineGitHub(page)
      await closeMoments(page)

      await page.getByTestId('btn-new-career').tap()
      problems.push(...await checkScreen(page, 'almanacs', 140))
      await shot(page, `newcareer-almanacs-${name}.png`)
      await page.getByTestId('btn-almanac-continue').tap()
      await expect(page.getByTestId('screen-world-size')).toBeVisible()
      await expect(page.getByTestId('btn-size-continue')).toBeEnabled()
      problems.push(...await checkScreen(page, 'world-size', 145))
      await shot(page, `newcareer-world-size-${name}.png`)
      await page.getByTestId('btn-size-continue').tap()
      await expect(page.getByTestId('screen-coach')).toBeVisible()
      await expect(page.locator('[data-testid^="row-coach-"]').first()).toBeVisible({ timeout: 60_000 })
      problems.push(...await checkScreen(page, 'coach', 150))
      await shot(page, `newcareer-coach-${name}.png`)
      await page.locator('[data-testid^="row-coach-"]').first().tap()
      await expect(page.getByTestId('btn-choose-coach')).toBeVisible()
      await page.getByTestId('btn-choose-coach').tap()
      await expect(page.getByTestId('screen-first-name')).toBeVisible()
      await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
      problems.push(...await checkScreen(page, 'first-name', 151))
      await shot(page, `newcareer-first-name-${name}.png`)
      await page.getByTestId('btn-draw-world').tap()
      await expect(page.getByTestId('draw-page-200')).toBeVisible()
      await expect(page.getByTestId('tt-200')).toBeVisible()
      problems.push(...await checkScreen(page, 'draw', 200))
      await shot(page, `newcareer-draw-${name}.png`)
      await drawAll(page)
      await expect(page.getByTestId('screen-new-career')).toBeVisible()
      problems.push(...await checkScreen(page, 'new-career', 300))
      await shot(page, `newcareer-club-${name}.png`)
      await page.getByTestId('btn-start-career').tap()
      await expect(page.getByTestId('screen-draft')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId('tt-500')).toBeVisible()
      await expect(page.getByTestId('draft-intro')).toBeVisible()
      problems.push(...await checkScreen(page, 'draft', 500))
      await shot(page, `newcareer-draft-${name}.png`)

      const saves = await seasonSaves()
      await resumeSave(page, saves.late)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await openArchive(page)
      problems.push(...await checkScreen(page, 'newspaper-archive', 140))
      await shot(page, `archive-${name}.png`)
      const firstIssue = page.locator('[data-testid^="archive-issue-"]').first()
      await expect(firstIssue, 'the archive lists an issue').toBeVisible({ timeout: 60_000 })
      await firstIssue.tap()
      await expect(page.getByTestId('screen-newspaper-issue')).toBeVisible()
      await expect(page.getByTestId('tt-141')).toBeVisible()
      problems.push(...await checkScreen(page, 'newspaper-issue', 141))
      await shot(page, `issue-${name}.png`)
      expect(problems, 'no teletext page repeats its screen title and every page opens with its header').toEqual([])
    } finally {
      await context.close()
    }
  })

  test(`UI-3007: page 100 shows season 1's final table at the youth draft and on the summer window's first day (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      const saves = await seasonSaves()
      await resumeSave(page, saves.draft)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const beforeRows = await pageRows(page)
      await shot(page, `draft-home-${name}.png`)
      const before = finalTable(beforeRows, 'at the youth draft', false)

      // finish the youth draft as name-keys-teletext.spec.ts does, until the summer window's day 1
      for (let n = 0; n < 60; n++) {
        await homeAfter(page, 60_000)
        const auto = page.getByTestId('btn-auto-youth')
        if (await auto.isVisible()) {
          await auto.tap()
          continue
        }
        if (await goKey(page, 'advance-window-day').isVisible()) break
        await answerDecisions(page)
        if (await goKey(page, 'continue').isVisible()) await goKey(page, 'continue').tap()
      }
      await expect(goKey(page, 'advance-window-day'), 'the new season opens on summer day 1').toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId('home-news')).toHaveAttribute('data-issue', 's1', { timeout: 120_000 })
      const afterRows = await pageRows(page)
      await shot(page, `draft-summer-${name}.png`)
      const after = finalTable(afterRows, 'on the summer window\'s first day', true)

      const problems = [...before.problems, ...after.problems]
      if (before.tableRows.length > 0 && JSON.stringify(before.tableRows) !== JSON.stringify(after.tableRows))
        problems.push(`the final table changed on the summer window's first day: ${JSON.stringify(before.tableRows)} -> ${JSON.stringify(after.tableRows)}`)
      expect(problems, 'page 100 shows season 1\'s final table under FINAL TABLE · SEASON 1, unchanged on the summer window\'s first day').toEqual([])
    } finally {
      await context.close()
    }
  })
}
