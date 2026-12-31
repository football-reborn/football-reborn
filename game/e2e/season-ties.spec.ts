// specs/game-ui-boards.tsv UI-3445 (G368): the season page of a career that ends level on points says with whom and what decided it.
// On seed e2e-6 season-saves.ts's summary has the user's club 10th on 56 points, level with the 9th, and other clubs level lower down. Each language
// of the game opens it on the phone (360×780) and the MatePad in landscape (1200×673). `FR_SHOTS=<folder>` saves each as
// `ties-<language>-<phone|landscape>.png`.
import { expect, test } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { newChosenContext } from './context.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady, openWorld } from './flow.ts'
import { atSizesOf, expectNoSidewaysScroll, expectShown } from './layout.ts'
import { place, seasonOneSaves } from './season-saves.ts'

const LANGUAGES = ['en', 'it', 'es', 'fr', 'de', 'pt', 'nl', 'pl', 'tr']
const atSizes = atSizesOf([{ tag: 'phone', size: PHONE.viewport }, { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport }], process.env.FR_SHOTS)

test('UI-3445: the season page names the club level on points with the user\'s and what decided it, and states the order for the other ties, in every language', async ({ browser, baseURL }) => {
  test.setTimeout(900_000)
  const saves = await seasonOneSaves('e2e-6')
  const open = async (lang: string): Promise<void> => {
    const context = await newChosenContext(browser, { ...PHONE, baseURL, locale: lang })
    try {
      const page = await context.newPage()
      await page.goto('/')
      await bootReady(page)
      await place(page, saves.summary)
      await page.reload()
      await bootReady(page)
      await page.getByTestId(`btn-resume-${saves.summary.careerId}`).tap()
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
      await openWorld(page)
      await page.getByTestId('btn-open-season').tap()
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(page.getByTestId('season-position')).toBeVisible({ timeout: 30_000 })
      const rows = await page.locator('[data-testid="league-table"] li.table-row').evaluateAll((els) => els.map((e) => ({
        clubId: (e as HTMLElement).dataset.testid!.replace('table-row-', ''), own: (e as HTMLElement).dataset.own === 'true',
        name: e.querySelector('.club-name > *')!.textContent!.trim(), points: Number(e.lastElementChild!.textContent),
      })))
      const at = rows.findIndex((r) => r.own), above = rows[at - 1]
      expect(above.points, 'the save has the user level on points with the club above').toBe(rows[at].points)
      const position = page.getByTestId('season-position'), note = page.getByTestId('season-ties-note')
      await expect(position).toHaveAttribute('data-tie-club', above.clubId)
      await expect(position).toHaveAttribute('data-tie', 'head-to-head')
      await expect(position).toContainText(above.name)
      if (lang === 'en') {
        await expect(position).toHaveText(`You finished ${at + 1} of ${rows.length}, level on points with ${above.name}: ${en['season.tie.head-to-head']}.`)
        await expect(note).toHaveText(en['season.ties-note'])
      }
      await atSizes(page, `ties-${lang}`, position, async () => {
        await expectNoSidewaysScroll(page)
        await expectShown(position, note)
      })
    } finally {
      await context.close()
    }
  }
  for (let i = 0; i < LANGUAGES.length; i += 3) await Promise.all(LANGUAGES.slice(i, i + 3).map(open))   // three pages at a time
})
