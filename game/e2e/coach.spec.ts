// Page 150's coaches (specs/game-ui.tsv UI-008): every coach shows the formation his clone plays, on one line at 360 px, and a tap
// opens his card with the legend's values under their own heading, his formations as a list and his peak year; the page has no copy
// about the list and the search field a magnifier icon. The card's four characteristics are numbers, and a tap on a formation draws
// it on the pitch (UI-159). The card names his nation (UI-185).
import { expect, test } from '@playwright/test'

import { COUNTRY_NAMES } from '../src/i18n/countries.ts'
import { newCareer, openSeed } from './flow.ts'
import { packPerson } from './pack-people.ts'
import { expectWithinP6, measureTap, throttle } from './p6.ts'

test('UI-008: page 150 shows every coach\'s formation on one line at 360 px, and his card his formation and characteristics', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await openSeed(page, 'g13c-coach')
  await newCareer(page, 'click')
  const rows = page.locator('[data-testid^="row-coach-"]')
  await expect(rows.first()).toBeVisible()
  // the rows drawn, and the six coaches below, each with a formation that fits its cell on one line
  const check = async () => {
    const cells = await page.getByTestId('coach-formation').evaluateAll((els) => els.map((e) => {
      const r = e.getBoundingClientRect(), lh = parseFloat(getComputedStyle(e).lineHeight) || 20
      return { text: e.textContent ?? '', oneLine: r.height < lh * 1.5, fits: e.scrollWidth <= e.clientWidth + 0.5, inside: r.right <= document.documentElement.clientWidth + 0.5 }
    }))
    expect(cells.length).toBeGreaterThan(0)
    for (const c of cells) expect(c, JSON.stringify(c)).toEqual({ text: expect.stringMatching(/^\d(-\d)+$/), oneLine: true, fits: true, inside: true })
  }
  await check()
  // six coaches with no formation of their own in the official almanac, by person id; their names come from the pack
  for (const name of [14, 45, 53, 76, 81, 83].map((id) => packPerson(id).knownAs)) {
    await page.getByTestId('input-coach-filter').fill(name)
    if (await rows.count()) await check()
  }
  // the longest formation, 1-3-3-1-2, fits the cell's width in its font
  const room = await page.getByTestId('coach-formation').first().evaluate((e) => {
    const probe = e.cloneNode() as HTMLElement
    probe.textContent = '1-3-3-1-2'; probe.style.minWidth = '0'; probe.style.position = 'absolute'
    e.parentElement!.append(probe)
    const need = probe.getBoundingClientRect().width; probe.remove()
    return { need, have: e.getBoundingClientRect().width }
  })
  expect(room.have).toBeGreaterThanOrEqual(room.need - 0.5)
  // the card of the first coach still listed
  await page.getByTestId('input-coach-filter').fill('')
  const formation = (await rows.first().getByTestId('coach-formation').innerText()).trim()
  await rows.first().click()
  const card = page.getByTestId('dialog-coach')
  await expect(card).toBeVisible()
  // the preferred apart from the others, the preferred being page 150's formation
  await expect(card.getByTestId('coach-card-preferred')).toHaveAttribute('data-formation', formation)
  await expect(card.getByTestId('coach-card-preferred')).toHaveText(`${formation} · preferred`)
  await expect(card.locator('[data-icon="star"], .stars')).toHaveCount(0)
  // one block under its heading, the preferred first and then the others in one row, with no side labels
  const block = card.getByTestId('coach-card-formations')
  await expect(block.getByRole('heading', { name: 'Formations he knows' })).toBeVisible()
  await expect(card.getByText('Preferred formation')).toHaveCount(0)
  await expect(card.getByText('Also knows')).toHaveCount(0)
  await expect(block.locator('li').first()).toHaveAttribute('data-testid', 'coach-card-preferred')
  await expect(block.getByTestId('coach-card-formation').filter({ hasText: formation })).toHaveCount(0)
  // the foot: Choose, the primary, at the dialog's right edge with Back to its left
  const sheet = (await card.boundingBox())!
  const choose = (await card.getByTestId('btn-choose-coach').boundingBox())!
  const back = (await card.getByTestId('btn-close-card').boundingBox())!
  expect(sheet.x + sheet.width - (choose.x + choose.width)).toBeLessThanOrEqual(20)
  expect(back.x + back.width).toBeLessThanOrEqual(choose.x)
  await expect(card.getByTestId('coach-card-legend-head')).toHaveText('His values (out of 7)')
  await expect(card.getByTestId('coach-card-legend-yours')).toContainText(/your manager takes these values/i)
  for (const id of ['coach-card-developing', 'coach-card-motivating', 'coach-card-discipline', 'coach-card-reading']) { await expect(card.getByTestId(id)).toHaveAttribute('data-value', /^\d(\.5)?$/); await expect(card.getByTestId(id)).toHaveText(/^\d\.[05]$/) }
  // his style, six sliders each at a level 1 to 5 (mentality the sixth)
  for (const k of ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality']) await expect(card.getByTestId(`coach-card-style-${k}`)).toHaveAttribute('data-value', /^[1-5]$/)
  await expect(card.getByTestId('coach-card-peak')).toHaveText(/^\d{4}$/)
  await expect(card).not.toContainText(/around/i)
  // page 150 says nothing about the list, and its search field carries the magnifier
  await expect(page.getByTestId('tt-150')).not.toContainText(/formation|tap a|\d+ coaches|order/i)
  await expect(page.locator('.search-field [data-icon="search"]')).toBeVisible()
  // the name switch shows its icon
  await expect(page.getByTestId('btn-name-switch').locator('[data-icon="switch"]')).toBeVisible()
})

test('UI-159: a tap on a formation of the coach card draws it on the pitch, eleven slots with their positions and no players, within P6 at 390 px', async ({ page }, info) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await openSeed(page, 'g13c-coach')
  await newCareer(page, 'click')
  const rows = page.locator('[data-testid^="row-coach-"]')
  await expect(rows.first()).toBeVisible()
  await rows.first().click()
  const card = page.getByTestId('dialog-coach')
  await expect(card).toBeVisible()
  const preferred = card.getByTestId('coach-card-preferred')
  const formation = (await preferred.getAttribute('data-formation'))!
  const tap = card.getByTestId('btn-formation-preferred')
  // every formation chip is a tap target of 44 px or more at 390 px and on the tablet
  for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(size)
    for (const box of await card.locator('[data-testid^="btn-formation-"]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(card.getByTestId('coach-card-pitch')).toHaveCount(0)
  await throttle(page)
  expectWithinP6(await measureTap(page, info, '390: coach card, tap on the preferred formation', tap, '[data-testid="coach-card-pitch"]'))
  await throttle(page, 1)
  const pitch = card.getByTestId('coach-card-pitch')
  await expect(pitch.getByTestId('coach-card-pitch-name')).toHaveText(formation)
  await expect(pitch.locator('.pitch-slot')).toHaveCount(11)
  await expect(pitch.locator('.pitch-slot[data-slot]')).toHaveCount(11)
  await expect(pitch.locator('.pitch-slot [data-testid="slot-name"]:not(:empty)')).toHaveCount(0)
  // the others he knows, when he knows more, open the same way; Back closes the pitch and leaves the card
  const others = card.getByTestId('coach-card-formation')
  if (await others.count()) {
    const name = (await others.first().getAttribute('data-formation'))!
    await others.first().getByRole('button').click()
    await expect(pitch.getByTestId('coach-card-pitch-name')).toHaveText(name)
    await expect(pitch.locator('.pitch-slot')).toHaveCount(11)
  }
  await pitch.getByTestId('btn-close-pitch').click()
  await expect(card.getByTestId('coach-card-pitch')).toHaveCount(0)
  await expect(card).toBeVisible()
})

// UI-185: the coach card names his nation by the country's name; the row keeps the code, so it stays on one line.
test('UI-185: page 150\'s coach card names the coach\'s nation by its country name at 390 × 844 and at 1200 × 790', async ({ page }) => {
  for (const [width, height] of [[390, 844], [1200, 790]] as const) {
    await page.setViewportSize({ width, height })
    await openSeed(page, 'g15f-coach')
    await newCareer(page, 'click')
    const rows = page.locator('[data-testid^="row-coach-"]')
    await expect(rows.first()).toBeVisible()
    for (const i of [0, 1, 2]) {
      const row = rows.nth(i)
      const code = (await row.locator('span.t-data.text-muted').innerText()).trim()
      expect(code).toMatch(/^[A-Z]{3}$/)
      await row.click()
      const nation = page.getByTestId('dialog-coach').getByTestId('coach-card-nation')
      await expect(nation).toHaveAttribute('data-code', code)
      await expect(nation).toHaveText(COUNTRY_NAMES[code])
      expect(await nation.evaluate((e) => e.getBoundingClientRect().right <= document.documentElement.clientWidth + 0.5), `${width}: inside`).toBe(true)
      await page.getByTestId('btn-close-card').click()
      await expect(page.getByTestId('dialog-coach')).toHaveCount(0)
    }
  }
})
