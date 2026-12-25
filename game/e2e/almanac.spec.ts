// The Almanac (specs/game-ui-identity.tsv UI-174, UI-179, UI-181, UI-182): new careers on seed e2e-1 at 390×844. More opens the
// Almanac of the legends; a search finds a legend by part of its name without accents, and its page shows the real club, the
// palmarès and the real career. A clone's card opens its legend's page and Back returns to the card. No Almanac screen shows stars
// or stature. UI-175 and UI-180 need retired clones and run on matchdays.spec.ts's career after its season. The P6 row times a
// legend's page, the block read included, at 4× CPU throttling. The official almanac the game plays holds no full name and no
// honour, so UI-174 and UI-182 run on a career of an invented community almanac, the official build with a full name for three
// legends and an honour for one, served as GitHub's recorded answer (./github.ts); UI-179, UI-181 and P6 on the official. UI-485:
// the Legends tab opens with the almanac the career plays on, its version and its whole description.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test, type Browser, type Page } from '@playwright/test'

import { bootReady, lineupCards, newCareer, openOwnSquad, pastSize } from './flow.ts'
import { github } from './github.ts'
import { packPerson, partOfName } from './pack-people.ts'
import { expectWithinP6, measureTap, throttle } from './p6.ts'

const SEED = 'e2e-1'
/** The official almanac's pin: the invented almanac is its build, so it carries the pin's name and description. */
const PIN = JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../official-almanac.json'), 'utf8')) as { name: string; description: string }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
/** The invented community almanac's repository, from the recorded search. */
const NAMES_REPO = 'pitchside-archive/amateur-league-almanac'
/** The pack's person `id` with the full name the invented almanac gives him: his given name, an invented middle name, his family name. */
const withFullName = (id: number, middle: string) => {
  const p = packPerson(id)
  return { ...p, fullName: `${p.firstName} ${middle} ${p.lastName}` }
}
/** A legend with 20 seasons in his block and, in the invented almanac, a palmarès and a full name that differs from his known name.
 *  Names are read from the pack, so no name is written here but the invented middle names. Legend 55 on Made-Up Legends 1.0, whose
 *  block gives legend 58 19 seasons. */
const LEGEND = withFullName(55, 'Ardel')
/** two legends each with a full name that differs from his known name. */
const NAMED = [withFullName(66, 'Corvin'), withFullName(73, 'Maelis')]
/** A legend of the last block, for P6's page whose block no earlier page read. */
const P6_LEGEND = packPerson(10900)

/** The official build with LEGEND's and NAMED's full names and an honour of LEGEND's main club in his first season. */
function namesBuild(): string {
  const b = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/official-almanac.json'), 'utf8'))
  const keys = Object.keys(b.people)
  for (const p of [LEGEND, ...NAMED]) {
    const person = b.people[keys[p.id - 1]]
    if (person.name.known !== p.knownAs) throw new Error(`person ${p.id} of the build is not ${p.knownAs}`)
    person.name.full = p.fullName
  }
  const legend = b.people[keys[LEGEND.id - 1]].player
  legend.honours = [{ team: legend.mainClub, competition: 'Reborn League', season: legend.career[0].season }]
  return JSON.stringify(b)
}

/** Start → page 140 → the first coach → his first name → Draw all → the suggested club → Start career → Auto-complete → Home. */
async function toHome(page: Page, almanacRepo?: string): Promise<void> {
  await page.goto(`/?seed=${SEED}`)
  await bootReady(page)
  if (almanacRepo) {
    // New career opens page 140, where the community almanac is chosen and downloaded before page 150 opens
    await page.getByTestId('btn-new-career').tap()
    await page.getByTestId(`row-almanac-github-${almanacRepo}`).tap()
    await page.getByTestId('btn-almanac-continue').tap()
    await pastSize(page, 'tap', 180_000)   // page 145
    await expect(page.getByTestId('screen-coach')).toBeVisible({ timeout: 180_000 })
  } else {
    await newCareer(page)
  }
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
}

/** the Almanac opens from Home's head. */
async function openAlmanac(page: Page): Promise<void> {
  if (await page.getByTestId('screen-almanac').count()) return
  if (!(await page.getByTestId('screen-home').count())) await page.getByTestId('tab-home').tap()
  await page.getByTestId('btn-open-almanac').tap()
}

/** No star glyph, star rating or stature on the screen (P3, DEC-36). */
async function noStars(page: Page): Promise<void> {
  await expect(page.locator('[data-stars], [data-testid*="stature"], [data-testid*="stars"]')).toHaveCount(0)
  expect(await page.locator('main, [data-testid^="screen-"]').first().innerText()).not.toMatch(/★|stature/i)
}

test.describe.serial('the Almanac of an almanac with full names and an honour', () => {
  let page: Page

  test.beforeAll(async ({ browser }: { browser: Browser }) => {
    test.setTimeout(420_000)
    page = await browser.newPage()
    await github(page, 'recorded', { [NAMES_REPO]: { body: namesBuild() } })
    await toHome(page, NAMES_REPO)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-174: searching part of a legend\'s name lists it, and its row opens the page with the real club, the palmarès and the career table', async () => {
    await openAlmanac(page)
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect(page.getByTestId('almanac-count')).toHaveAttribute('data-total', /^\d{4,}$/)
    await expect(page.locator('[data-testid^="legend-row-"]')).toHaveCount(50)
    const search = partOfName(LEGEND)
    await page.getByTestId('input-almanac-legends').fill(search)
    await expect(page.getByTestId(`legend-row-${LEGEND.id}`)).toBeVisible()
    await page.getByTestId(`legend-row-${LEGEND.id}`).tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(page.getByTestId('legend-name')).toHaveText(LEGEND.knownAs)
    expect(LEGEND.fullName).not.toBe(LEGEND.knownAs)
    await expect(page.getByTestId('legend-full-name')).toHaveText(LEGEND.fullName!)
    await expect(page.getByTestId('legend-club')).not.toBeEmpty()
    await expect(page.getByTestId('legend-honour').first()).toBeVisible()
    await expect(page.getByTestId('legend-career-row')).toHaveCount(20)
    await noStars(page)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect(page.getByTestId('input-almanac-legends')).toHaveValue(search)
  })

  test('UI-182: a legend\'s page shows the full name his page gives under the name he is known by', async () => {
    for (const p of NAMED) {
      const search = partOfName(p)
      await openAlmanac(page)
      await page.getByTestId('input-almanac-legends').fill(search)
      await page.getByTestId(`legend-row-${p.id}`).tap()
      await expect(page.getByTestId('legend-name')).toHaveText(p.knownAs)
      expect(p.fullName).not.toBe(p.knownAs)
      await expect(page.getByTestId('legend-full-name')).toHaveText(p.fullName!)
      await page.getByTestId('btn-back').tap()
    }
  })

  test('UI-485: the Legends tab opens with the almanac the career plays on, its release\'s version and its whole description', async () => {
    await openAlmanac(page)
    await expect(page.getByTestId('almanac-source')).toBeVisible()
    await expect(page.getByTestId('almanac-source-name')).toHaveText(PIN.name)
    await expect(page.getByTestId('almanac-source-version')).toHaveText('Amateur League 2.1')
    await expect(page.getByTestId('almanac-source-description')).toHaveText(PIN.description)
  })
})

test.describe.serial('the Almanac', () => {
  let page: Page

  test.beforeAll(async ({ browser }: { browser: Browser }) => {
    test.setTimeout(300_000)
    page = await browser.newPage()
    await toHome(page)
  })
  test.afterAll(async () => { await page.close() })


  test('UI-179: a clone\'s card opens its legend\'s page, and Back returns to the card', async () => {
    await openOwnSquad(page)
    const row = lineupCards(page).first()
    const cloneId = (await row.getAttribute('data-testid'))!.replace('open-card-', '')
    await row.tap()
    await expect(page.getByTestId('card-name')).toBeVisible()
    const name = await page.getByTestId('card-name').innerText()
    await page.getByTestId('btn-card-legend').tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(page.getByTestId('card-name')).toHaveCount(0)
    await expect(page.getByTestId(`legend-clone-${cloneId}`)).toHaveAttribute('data-living', 'true')
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('card-name')).toHaveText(name)
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await page.getByTestId('btn-card-close').tap()
  })

  test('UI-181: no Almanac screen shows stars or stature, and in the DNA mode of the switch the generation column tells the clones of a legend apart', async () => {
    await openAlmanac(page)
    await noStars(page)
    await page.getByTestId('world-filter-players').tap()
    await expect(page.getByTestId('almanac-world')).toBeVisible()
    await noStars(page)
    await page.getByTestId('legends-filter-players').tap()
    // a legend's page from a card: every clone row carries its generation, shown in its own column
    await openOwnSquad(page)
    await lineupCards(page).first().tap()
    await page.getByTestId('btn-card-legend').tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await page.getByTestId('btn-name-switch').tap()
    await expect(page.getByTestId('btn-name-switch')).toHaveAttribute('aria-pressed', 'true')
    const clones = page.locator('[data-testid^="legend-clone-"][data-generation]')
    expect(await clones.count()).toBeGreaterThan(0)
    for (const c of await clones.all()) {
      await expect(c.getByTestId('clone-generation')).toHaveText(String(await c.getAttribute('data-generation')))
    }
    await noStars(page)
    await page.getByTestId('btn-name-switch').tap()
    await expect(page.getByTestId('btn-name-switch')).toHaveAttribute('aria-pressed', 'false')
    await page.getByTestId('btn-back').tap()
    await page.getByTestId('btn-card-close').tap()
  })

  test('P6: Home\'s Almanac, a search and a legend\'s page, its block read included, answer within 100 ms and show within 200 ms at 4× CPU throttling', async ({}, info) => {
    test.info().annotations.push({ type: 'cpu-throttle', description: '4' })
    await page.getByTestId('tab-home').tap()
    await throttle(page)
    const timings = []
    await page.waitForTimeout(500)
    timings.push(await measureTap(page, info, 'Home → Almanac', page.getByTestId('btn-open-almanac'), '[data-testid^="legend-row-"]'))
    await page.getByTestId('input-almanac-legends').fill(partOfName(P6_LEGEND))
    await expect(page.getByTestId(`legend-row-${P6_LEGEND.id}`)).toBeVisible()
    await page.waitForTimeout(500)
    // a legend of the last block, which no earlier page read: the page's time holds the fetch and the check of one block
    timings.push(await measureTap(page, info, 'Legends → a legend\'s page', page.getByTestId(`legend-row-${P6_LEGEND.id}`), '[data-testid="legend-career"]'))
    await expect(page.getByTestId('legend-career')).toBeVisible()
    await throttle(page, 1)
    for (const t of timings) expectWithinP6(t)
  })
})
