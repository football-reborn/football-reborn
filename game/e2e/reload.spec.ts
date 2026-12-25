// A reload never loses the career by mistake (specs/game-ui-reload.tsv UI-167…UI-169): with a career the browser asks before a
// reload and dismissing keeps the career, without one it does not ask, and no scroller lets Android's pull-to-refresh through; a
// list inside a page hands its swipe to the page, whose html and body refuse it, and a sideways table holds no vertical swipe.
import { expect, test, type Dialog, type Page } from '@playwright/test'

import { bootReady, openSeed, toNewCareer } from './flow.ts'

const SEED = 'g13k-reload'
/** the lists inside a scrolling page that scroll themselves first and then hand the swipe to the page, whose html and body refuse
 *  the pull-to-refresh: the draft's ticker. The news panel passes it through a rule with no overflow of its own. */
const NESTED = ['.ticker-list']

async function startCareer(page: Page): Promise<void> {
  await toNewCareer(page, SEED)
  await page.getByTestId('btn-start-career').click()
  await expect(page.getByTestId('screen-draft')).toBeVisible({ timeout: 60_000 })
}

test('UI-167: with a career a reload raises the leave dialog, dismissing it keeps the career and accepting it reloads to Start', async ({ page }) => {
  test.setTimeout(240_000)
  await startCareer(page)
  const dialogs: Dialog[] = []
  let accept = false
  page.on('dialog', (d) => { dialogs.push(d); void (accept ? d.accept() : d.dismiss()) })
  void page.reload().catch(() => { /* a dismissed reload is cancelled */ })
  await expect.poll(() => dialogs.length).toBe(1)
  expect(dialogs[0]!.type()).toBe('beforeunload')
  await expect(page.getByTestId('screen-draft')).toBeVisible()
  accept = true
  await page.reload()
  expect(dialogs.length).toBe(2)
  await bootReady(page)
  await expect(page.getByTestId('btn-new-career')).toBeVisible()
})

test('UI-168: without a career a reload raises no dialog', async ({ page }) => {
  const dialogs: Dialog[] = []
  page.on('dialog', (d) => { dialogs.push(d); void d.dismiss() })
  await openSeed(page, SEED)
  await page.reload()
  await bootReady(page)
  expect(dialogs.length).toBe(0)
})

test('UI-169: html and body refuse the pull-to-refresh, every page scroller contains its overscroll and no sideways table holds a vertical swipe', async ({ page }) => {
  await openSeed(page, SEED)
  const overscroll = await page.evaluate((nested) => {
    const rules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).filter((r): r is CSSStyleRule => r instanceof CSSStyleRule)
    const scrolls = (v: string) => /^(auto|scroll)$/.test(v)
    return {
      html: getComputedStyle(document.documentElement).overscrollBehaviorY,
      body: getComputedStyle(document.body).overscrollBehaviorY,
      open: rules.filter((r) => scrolls(r.style.overflowY || r.style.overflow) && !nested.includes(r.selectorText))
        .filter((r) => !/^(none|contain)$/.test(r.style.overscrollBehaviorY))
        .map((r) => r.selectorText),
      // a box that scrolls only sideways contains only its own axis, so a vertical swipe on it moves the page
      sideways: rules.filter((r) => scrolls(r.style.overflowX) && !r.style.overflowY && !r.style.overflow && /^(none|contain)$/.test(r.style.overscrollBehaviorY))
        .map((r) => r.selectorText),
    }
  }, NESTED)
  expect(overscroll.html).toBe('none')
  expect(overscroll.body).toBe('none')
  expect(overscroll.open, 'scrolling rules that let the overscroll through').toEqual([])
  expect(overscroll.sideways, 'sideways scrollers that hold a vertical swipe').toEqual([])
})
