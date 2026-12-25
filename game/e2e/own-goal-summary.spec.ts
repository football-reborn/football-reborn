// UI-2503: the match summary names an own goal's author with (o.g.), at the phone and the MatePad in landscape. A career of the
// seed findOwnGoalSeed finds is played by Result only up to the first matchday whose match of the user's has an own goal; the
// summary's goal rows hold one (o.g.) mark per own goal of the reference's report, in the author's row, and no row reads Own goal.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import { findOwnGoalSeed } from './career-seed.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { goKey, homeSettled, nextWindowDay, playCupDay } from './flow.ts'
import { playMatchdays, toHome } from './news-flow.ts'
import { newChosenContext } from './context.ts'

/** The Home settled on the matchday, its Play tapped by Result only, up to the matchday's result screen and its summary. */
async function toMatchdayResult(page: Page): Promise<void> {
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) break
    await nextWindowDay(page)
  }
  await homeSettled(page, 60_000)
  if (await page.getByTestId('tab-continue').getAttribute('data-action') === 'play-cup-day') {
    await playCupDay(page)
    await homeSettled(page, 60_000)
  }
  const go = goKey(page, 'play-matchday')
  const opens = await go.getAttribute('data-opens') === 'pre-match'
  await go.tap()
  if (opens) {
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await page.getByTestId('btn-result-only').tap()
  }
  await expect(page.getByTestId('screen-matchday-result')).toBeVisible({ timeout: 120_000 })
  await expect(page.getByTestId('match-report')).toHaveAttribute('data-tab', 'summary')
}

test('UI-2503: the match summary names an own goal\'s author with (o.g.), at the phone and the MatePad', async ({ browser }, info) => {
  test.setTimeout(3 * 900_000)
  const found = findOwnGoalSeed()
  const report = found.ref.league.find((m) => m.matchday === found.matchday)?.report
  expect(report, `the reference report of matchday ${found.matchday}`).toBeDefined()
  const ownGoals = report!.goals.filter((g) => g.og === true || g.name === null)
  expect(ownGoals.length, `own goals in the match of matchday ${found.matchday}`).toBeGreaterThan(0)
  for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE]] as const) {
    await test.step(name, async () => {
      const ctx = await newChosenContext(browser, { ...device })
      const page = await ctx.newPage()
      await page.emulateMedia({ reducedMotion: 'reduce' })
      try {
        await toHome(page, found.seed)
        await playMatchdays(page, found.matchday - 1)
        await toMatchdayResult(page)
        // check the screen first: the mark is what the current screens lack
        const goalOg = page.getByTestId('goal-og')
        await expect(goalOg, `one (o.g.) mark per own goal of the reference`).toHaveCount(ownGoals.length)
        // the mark's text as written; its label style shows it in capitals, as (PEN)
        for (const text of await goalOg.allTextContents()) expect(text.trim(), 'the own-goal mark').toBe('(o.g.)')
        const rows = await page.getByTestId('goal-row').evaluateAll((els) => els.map((e) => ({
          scorer: (e.querySelector('[data-testid="goal-scorer"]')?.textContent ?? '').trim(),
          og: [...e.querySelectorAll('[data-testid="goal-og"]')].map((x) => (x.textContent ?? '').trim()),
          text: (e.textContent ?? '').trim(),
        })))
        for (const g of ownGoals) {
          expect(g.name, `the reference gives the own goal at ${g.at} an author`).not.toBeNull()
          const matching = rows.filter((r) => r.scorer.includes(g.name!))
          expect(matching.length, `a goal row whose scorer holds ${g.name}`).toBeGreaterThan(0)
          for (const r of matching) expect(r.og, `the own-goal mark of ${g.name} at ${g.at}`).toEqual(['(o.g.)'])
        }
        for (const r of rows) expect(r.text, `the row of ${r.scorer}: no Own goal`).not.toContain('Own goal')
        const file = info.outputPath(`own-goal-summary-${name}.png`)
        await page.screenshot({ path: file })
        const shots = process.env.G262_SHOTS
        if (shots) { fs.mkdirSync(shots, { recursive: true }); fs.copyFileSync(file, path.join(shots, `own-goal-summary-${name}.png`)) }
      } finally { await ctx.close() }
    })
  }
})
