// specs/game-ui-contract-ends.tsv UI-1300…UI-1306: wherever the game writes a clone's contract end it reads as its last day and
// season ("30 June 7865 · season 2"), and page 100's head shows the current season beside the date. One career on seed e2e-1 on the
// Android phone reaches Home on summer-window day 1: UI-1300 reads the card of the first clone on a contract from Squad, UI-1301
// the Finances Contracts list at the phone and the MatePad in landscape, UI-1302 the contracts notice, UI-1303 the archive's
// summer-day-1 issue, UI-1304 the terms sheet of a renewal before the last season, UI-1305 the head at the phone and the MatePad in
// landscape and portrait, and UI-1306 renews the first clone the notice lists at 1.25 times his demand and reads the notice on day
// 2. `G256_RED=1` marks every row as expected to fail, for the run on main's code.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { contractEnd, formatStamp, summerDayDate } from '../src/i18n/t.ts'
import { pickVariant } from '../src/news/variant.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { homeOnSeed, homeSettled, nextWindowDay, openOwnSquad } from './flow.ts'
import { oneRenewal } from './one-renewal.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const RED = process.env.G256_RED === '1'
const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k]))
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const

/** Back on the Home at the phone, with any sheet, card or archive closed. */
async function toHome(p: Page): Promise<void> {
  await resize(p, PHONE.viewport)
  if (await p.getByTestId('terms-sheet').isVisible()) await p.getByTestId('btn-terms-back').tap()
  if (await p.getByTestId('dialog-card').isVisible()) await p.getByTestId('btn-card-close').tap()
  if (await p.getByTestId('screen-newspaper-issue').isVisible()) {
    await p.getByTestId('btn-back').tap()
    await expect(p.getByTestId('screen-newspaper-archive')).toBeVisible()
  }
  if (await p.getByTestId('screen-newspaper-archive').isVisible()) await p.getByTestId('btn-back').tap()
  await p.getByTestId('tab-home').tap()
  await expect(p.getByTestId('screen-home')).toBeVisible()
}

/** The text of the rows whose key starts with `prefix`, joined per item (a headline wraps over several rows). */
async function texts(p: Page, prefix: string, testId: string): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const rows = await p.getByTestId(testId).locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
  for (const r of rows) {
    if (!r.key?.startsWith(prefix)) continue
    const item = r.key.replace(/:\d+$/, '')
    out.set(item, `${out.get(item) ?? ''} ${r.text}`.trim())
  }
  return out
}

/**
 * the head's Contract ends label and each Contracts row's end sit on one line box inside their track of the list's `.dt-extra`
 * grid, at the size on screen.
 */
function untilLayout(): string[] {
  const out: string[] = []
  const check = (el: Element, name: string) => {
    const item = (el.closest('.dt-extra > *') ?? el) as HTMLElement
    const extra = item.parentElement as HTMLElement
    const tracks = getComputedStyle(extra).gridTemplateColumns.split(' ').map(parseFloat)
    const track = tracks[[...extra.children].indexOf(item)] ?? 0
    const r = item.getBoundingClientRect(), er = extra.getBoundingClientRect()
    const fs = parseFloat(getComputedStyle(item).fontSize)
    const rects: DOMRect[] = []
    const walk = document.createTreeWalker(item, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement?.closest('.sr-only') || !(n.textContent ?? '').trim() ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    })
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const range = document.createRange()
      range.selectNodeContents(n)
      for (const q of range.getClientRects()) if (q.width > 0 && q.height > 0) rects.push(q)
    }
    const ys = rects.map((q) => q.top).sort((a, b) => a - b)
    const lines = ys.filter((y, i) => i === 0 || y - ys[i - 1] > fs * 0.6).length
    if (lines !== 1) out.push(`${name}: ${lines} lines`)
    if (r.height > fs * 2) out.push(`${name}: height ${r.height.toFixed(1)} for ${fs}px type`)
    if (r.width > track + 0.5) out.push(`${name}: ${r.width.toFixed(1)} px wide in a ${track.toFixed(1)} px track`)
    if (r.left < er.left - 0.5 || r.right > er.right + 0.5) out.push(`${name}: outside the line`)
  }
  const head = document.querySelector<HTMLElement>('[data-testid="contracts-head"] [data-testid="head-extra-until"]')
  if (!head) out.push('no head-extra-until')
  else check(head, 'head label')
  for (const cell of document.querySelectorAll('[data-testid="finances-contracts"] [data-testid="contract-until"]')) {
    check(cell, `row ${cell.closest('[data-testid="contract-row"]')?.getAttribute('data-clone')}`)
  }
  return out
}

test.describe('contract ends and the Home\'s season, on seed e2e-1', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await homeOnSeed(p, SEED)
    await homeSettled(p, 60_000)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-1300: the card of the first clone on a contract, from Squad on the phone, reads Contract ends and his contract\'s last day and season', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(300_000)
    await toHome(p)
    const ids = await openOwnSquad(p)
    let id = -1
    for (const x of ids) {
      await p.getByTestId(`open-card-${x}`).scrollIntoViewIfNeeded()
      await p.getByTestId(`open-card-${x}`).tap()
      await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-clone', String(x))
      await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
      await p.getByTestId('tab-contract').tap()
      if (await p.getByTestId('card-until').count()) { id = x; break }
      await p.getByTestId('btn-card-close').tap()
      await expect(p.getByTestId('dialog-card')).toHaveCount(0)
    }
    expect(id, 'a clone on a contract in the squad').toBeGreaterThanOrEqual(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(p.getByTestId('dialog-card')).toHaveCount(0)
    // his contract's last season, the row's data-until on Finances (Contracts lists only the contracts ending this season or next,
    // so a clone whose contract runs longer is read from the first row of that list instead)
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-finances').tap()
    await expect(p.getByTestId('finances-wage-room')).toBeVisible()
    let row = p.locator(`[data-testid="contract-row"][data-clone="${id}"]`)
    if (!(await row.count())) {
      row = p.getByTestId('finances-contracts').getByTestId('contract-row').first()
      await expect(row).toBeVisible()
      id = Number(await row.getAttribute('data-clone'))
    }
    await expect(row).toBeVisible()
    const s = Number(await row.getAttribute('data-until'))
    expect(s).toBeGreaterThan(0)
    // his card again from Squad, Contract tab
    await openOwnSquad(p)
    await p.getByTestId(`open-card-${id}`).scrollIntoViewIfNeeded()
    await p.getByTestId(`open-card-${id}`).tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-clone', String(id))
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('tab-contract').tap()
    await expect(p.getByTestId('card-contract').locator('.t-label', { hasText: en['card.until'] })).toHaveText(en['card.until'])
    await expect(p.getByTestId('card-until')).toHaveText(contractEnd(s, 1))
    await p.getByTestId('btn-card-close').tap()
    await expect(p.getByTestId('dialog-card')).toHaveCount(0)
  })

  test('UI-1301: Finances Contracts heads the end Contract ends, each row writes its last day and season (a youth agreement in his last season reads Academy · the end) and stays on one line inside its track at the phone and the MatePad in landscape', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(300_000)
    await toHome(p)
    const squad = (await openOwnSquad(p)).length
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-finances').tap()
    const head = p.getByTestId('contracts-head')
    const rows = p.getByTestId('finances-contracts').getByTestId('contract-row')
    await expect(rows.first()).toBeVisible()
    await expect.poll(() => rows.count(), { timeout: 10_000 }).toBeGreaterThan(0)
    expect(await rows.count(), 'only the contracts ending this season or next').toBeLessThanOrEqual(squad)
    const season = Number(await p.getByTestId('finances-contracts-table').getAttribute('data-season'))
    for (const row of await rows.all()) {
      expect(Number(await row.getAttribute('data-until')), 'a contract ending this season or next').toBeLessThanOrEqual(season + 1)
    }
    for (const s of [{ tag: 'phone', size: PHONE.viewport }, { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport }]) {
      await resize(p, s.size)
      await expect(head.getByTestId('head-extra-until').locator('[data-col="until"]'), `${s.tag}: the head label`).toHaveText(en['table.extra.until'])
      for (const row of await rows.all()) {
        const u = await row.getAttribute('data-until')
        const text = await row.getByTestId('contract-until').innerText()
        expect(text, `${s.tag}: clone ${await row.getAttribute('data-clone')}`).toBe(!u ? en['card.academy'] : (await row.getAttribute('data-academy')) ? `${en['card.academy']} · ${contractEnd(Number(u), season)}` : contractEnd(Number(u), season))
      }
      expect(await p.evaluate(untilLayout), `${s.tag}: the end on one line inside its track`).toEqual([])
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-1302: each list of the contracts notice on summer-window day 1 is headed with its end, Ending 30 June <7863 + s> · season <s>', async () => {
    test.fail(RED, 'red on main\'s code')
    await toHome(p)
    const notice = p.getByTestId('contracts-notice')
    await expect(notice).toBeVisible()
    const lists = notice.getByTestId('contracts-notice-season')
    await expect(lists.first()).toBeVisible()
    const n = await lists.count()
    expect(n).toBeGreaterThan(0)
    for (let i = 0; i < n; i++) {
      const list = lists.nth(i)
      const s = Number(await list.getAttribute('data-season'))
      expect(s).toBeGreaterThan(0)
      await expect(list.locator('p').first(), `season ${s}`).toHaveText(fill(en['home.contracts.season'], { end: contractEnd(s) }))
    }
  })

  test('UI-1303: the archive\'s summer-day-1 newspaper writes the contracts-ending item with the contract\'s last day and season', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(300_000)
    await toHome(p)
    const notice = p.getByTestId('contracts-notice')
    await expect(notice).toBeVisible()
    const s = Number(await notice.getByTestId('contracts-notice-season').first().getAttribute('data-season'))
    expect(s).toBeGreaterThan(0)
    await p.getByTestId('btn-open-archive').tap()
    await expect(p.getByTestId('screen-newspaper-archive')).toBeVisible()
    await p.getByTestId('archive-issue-1-s1').tap()
    await expect(p.getByTestId('screen-newspaper-issue')).toBeVisible()
    const rows = await texts(p, 'hl:contracts-ending', 'tt-141')
    expect([...rows.keys()]).toEqual([`hl:contracts-ending:${s}`])
    const item = rows.get(`hl:contracts-ending:${s}`)!
    const variant = pickVariant(1, 's1', `contracts-ending:${s}`, 3) + 1
    const template = en[`news.contracts-ending.${variant}` as keyof typeof en]
    const pattern = template.split(/(\{end\}|\{names\})/)
      .map((part) => (part === '{end}' ? escapeRe(contractEnd(s)) : part === '{names}' ? '.+' : escapeRe(part))).join('')
    expect(item).toMatch(new RegExp(`^${pattern}$`, 'i'))
    expect(item).toContain(contractEnd(s))
    await p.getByTestId('btn-back').tap()
    await p.getByTestId('btn-back').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-1304: the terms sheet of a renewal before the last season says his contract runs to 30 June <7863 + s> · season <s>, s his data-until, and the new one must run to that date or later', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(300_000)
    await toHome(p)
    const one = oneRenewal(SEED)
    expect(one.until).toBeGreaterThan(1)
    await openOwnSquad(p)
    await p.getByTestId(`open-card-${one.cloneId}`).scrollIntoViewIfNeeded()
    await p.getByTestId(`open-card-${one.cloneId}`).tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-clone', String(one.cloneId))
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('btn-card-renew').tap()
    const sheet = p.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    const line = p.getByTestId('terms-extends')
    await expect(line).toBeVisible()
    const s = Number(await line.getAttribute('data-until'))
    expect(s).toBe(one.until)
    await expect(line).toHaveText(fill(en['terms.extends'], { end: contractEnd(s) }))
    await expect(line).toContainText(contractEnd(s))
    await p.getByTestId('btn-terms-back').tap()
    await expect(sheet).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(p.getByTestId('dialog-card')).toHaveCount(0)
  })

  test('UI-1305: page 100\'s head shows SEASON 1 · before the date stamp on its one 40-column row at the phone and the MatePad in landscape and in portrait', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(300_000)
    await toHome(p)
    const stamp = formatStamp(summerDayDate(1, 1))
    const want = fill(en['home.stamp'], { season: 1, stamp })
    for (const s of SIZES) {
      await resize(p, s.size)
      const headText = await p.getByTestId('tt-100').locator('.sr-only p').first().textContent() ?? ''
      expect(headText, `${s.tag}: the head`).toContain(want)
      expect(headText.endsWith(want), `${s.tag}: the season before the stamp`).toBe(true)
      const head = await p.getByTestId('tt-100').locator('.tt-row-line').first().evaluate((el) => {
        const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2
        return { text: el.textContent ?? '', height: r.height, lh }
      })
      expect([...head.text].length, `${s.tag}: 40 columns`).toBe(40)
      expect(head.height, `${s.tag}: one row`).toBeLessThanOrEqual(head.lh * 1.5 + 1)
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-1306: renewing the first clone the notice lists at 1.25 times his demand for his demanded length leaves the notice on day 2 while it still lists the others', async () => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(300_000)
    await toHome(p)
    const notice = p.getByTestId('contracts-notice')
    await expect(notice).toBeVisible()
    const listed = () => notice.locator('li[data-clone]').evaluateAll((els) => els.map((e) => e.getAttribute('data-clone')!))
    const before = await listed()
    expect(before.length, 'the notice lists the first clone and others').toBeGreaterThan(1)
    const [first, ...others] = before
    await notice.locator(`li[data-clone="${first}"]`).getByTestId('btn-decision-card').tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-clone', first)
    await p.getByTestId('btn-card-renew').tap()
    const sheet = p.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    const demand = p.getByTestId('terms-demand')
    const demandSeason = Number(await demand.getAttribute('data-k'))
    const years = Number(await demand.getAttribute('data-years'))
    const offerSeason = Math.ceil(demandSeason * 1.25)
    await expect(p.getByTestId(`btn-terms-years-${years}`)).toHaveAttribute('aria-pressed', 'true')
    await p.getByTestId('input-terms-wage').fill(String(offerSeason))
    await expect(p.getByTestId('btn-terms-offer')).toHaveAttribute('data-years', String(years))
    await p.getByTestId('btn-terms-offer').tap()
    await expect(sheet).toHaveCount(0)
    await expect(p.getByTestId('btn-card-renew')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(p.getByTestId('dialog-card')).toHaveCount(0)
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await nextWindowDay(p)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 2 }))
    await homeSettled(p, 60_000)
    await expect(notice.locator(`li[data-clone="${first}"]`), `clone ${first} no longer listed`).toHaveCount(0)
    for (const id of others) await expect(notice.locator(`li[data-clone="${id}"]`), `clone ${id} still listed`).toHaveCount(1)
  })
})
