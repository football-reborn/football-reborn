// A suspended clone is marked in the lineup and cannot be picked (specs UI-404…UI-406). One career on the first seed that
// holds the moment on an Android phone (360×780, DPR 3, touch) reaches Home after the draft and is simulated from Tables ›
// Fixtures to the first league matchday a clone of the user's club misses suspended and after whose last matchday owed may
// play the user's next match on the screen the test opens then: the cup day's match when his club plays that week (WM-262,
// WM-263), else the league's (one-suspension.ts finds it on the same career in Node; its first two steps are flow.ts's
// homeOnSeed and simulateToMatchday). UI-404 reads Squad's lineup at the phone and the MatePad in landscape (1200×673) and in
// portrait (789×1084), the page resized on the same career; UI-405 the pre-match; UI-406 Squad's lineup once that matchday is
// played. UI-431 measures every out line of the lineup against its row's card key at the three sizes. `G13AE_RED=1` marks
// every row as expected to fail, for the run on main's code.
// `G13AE_SHOTS=<folder>` saves his lineup row at each size as `lineup-<size>.png` and `out-line-<size>.png`, the refused tap's hint
// line and the pre-match at the phone, there.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { firstSeed } from './career-seed.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, goKey, homeOnSeed, homeSettled, openOwnSquad, playMatchday, simulateToMatchday, throughSummary } from './flow.ts'
import { oneSuspension, type OneSuspension } from './one-suspension.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

/** The seed that held when this was last run; another is found when it no longer does (the board may sack the user first, WM-282, and
 *  the game's new-career cannot set boardKeepsUser). On e2e-4 the suspension is at matchday 5. */
const KNOWN_SEED = 'e2e-1'
const RED = process.env.G13AE_RED === '1'
const SHOTS = process.env.G13AE_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const outText = (n: number) => (n === 1 ? en['suspension.out.one'] : en['suspension.out.other'].replace('{count}', String(n)))

const sectionOf = (p: Page, id: number) => p.locator(`[data-testid="lineup-list"] li:has([data-testid="pick-${id}"])`).getAttribute('data-section')

test.describe('a suspended clone is marked in the lineup and cannot be picked, on the phone and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let sus: OneSuspension
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(900_000)
    const seed = firstSeed('a clone of the user\'s suspended, then back while the user keeps his club', (x) => { sus = oneSuspension(x); return true }, KNOWN_SEED)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await homeOnSeed(p, seed)
    await simulateToMatchday(p, sus.matchday, { lineup: false, captains: false, tactics: false })   // as oneSuspension's walk plays
    await expect(p.getByTestId('home-phase')).toContainText(`Matchday ${sus.matchday}`)
  })
  test.afterAll(async () => { await p.context().close() })
  test.beforeEach(() => { test.fail(RED, 'red on main\'s code') })

  test('UI-404: a clone suspended for the next league match is listed under Unavailable with the red card and the matches he owes, and a tap on him selects and swaps nothing, with the reason in the hint line, at the phone and the MatePad in landscape and in portrait', async () => {
    test.setTimeout(300_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openOwnSquad(p)
      const pick = p.getByTestId(`pick-${sus.cloneId}`)
      expect(await sectionOf(p, sus.cloneId), `${s.tag}: his section`).toBe('unavailable')   // out of the stands
      const tag = pick.getByTestId('suspended-tag')
      await expect.soft(tag, `${s.tag}: the red card on his row`).toBeVisible({ timeout: 5_000 })
      await expect.soft(tag).toHaveText(outText(sus.bans))
      await expect.soft(tag.locator('svg polygon'), `${s.tag}: the card's flat polygon`).toHaveCount(1)
      await pick.scrollIntoViewIfNeeded()
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/lineup-${s.tag}.png` })
      // a tap on him: nothing selected, the reason in the hint line. His row is aria-disabled, which Playwright's actionability
      // check reads as disabled, so the tap is forced: the browser still delivers it, as it does a finger's
      await expect(pick).toHaveAttribute('aria-disabled', 'true')
      const name = (await pick.locator('.pick-name').textContent())!.trim()
      const hint = p.getByTestId('swap-hint')
      await pick.tap({ force: true })
      await expect(pick).toHaveAttribute('aria-pressed', 'false')
      await expect(hint, `${s.tag}: the reason`).toHaveAttribute('data-refused', 'true', { timeout: 5_000 })
      await expect(hint).toHaveText(en['lineup.suspended-tap.one'].replace('{name}', name).replace('is suspended for the next match', sus.bans === 1 ? 'is suspended for the next match' : `is suspended for the next ${sus.bans} matches`))
      if (SHOTS && s.tag === 'phone') { await hint.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/hint-phone.png` }) }
      // his name in the hint is the key to his card, and the hint is still there when the card closes
      const key = hint.getByTestId('name-key')
      await expect(key, `${s.tag}: his name in the hint`).toHaveAttribute('data-clone', String(sus.cloneId))
      await key.tap()
      await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-clone', String(sus.cloneId))
      await p.getByTestId('btn-card-close').tap()
      await expect(p.getByTestId('dialog-card')).toHaveCount(0)
      await expect(hint).toHaveAttribute('data-refused', 'true')
      // a starter selected, then a tap on him: nothing swaps, the starter stays selected
      const starter = p.locator('[data-testid="lineup-list"] li[data-section="starter"] [data-testid^="pick-"]').first()
      const starterId = Number((await starter.getAttribute('data-clone'))!)
      await starter.tap()
      await expect(starter).toHaveAttribute('aria-pressed', 'true')
      await expect(hint).toHaveAttribute('data-refused', 'false')
      await pick.tap({ force: true })
      await expect(hint).toHaveAttribute('data-refused', 'true')
      await expect(p.getByTestId('lineup')).toHaveAttribute('data-busy', 'false')
      expect(await sectionOf(p, starterId), `${s.tag}: the starter after the tap`).toBe('starter')
      expect(await sectionOf(p, sus.cloneId), `${s.tag}: he after the tap`).toBe('unavailable')
      await expect(p.getByTestId(`pick-${starterId}`)).toHaveAttribute('aria-pressed', 'true')
      await p.getByTestId(`pick-${starterId}`).tap()
      await expect(p.getByTestId(`pick-${starterId}`)).toHaveAttribute('aria-pressed', 'false')
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-431: on Squad\'s lineup each out line, a red card\'s or an injury\'s, stays clear of its row\'s card key at the phone and the MatePad in landscape and in portrait', async () => {
    for (const s of SIZES) {
      await resize(p, s.size)
      await openOwnSquad(p)
      await p.getByTestId(`pick-${sus.cloneId}`).scrollIntoViewIfNeeded()
      // the line's box, its text's own extent included (text that cannot wrap runs past its box), against the key's box
      const lines = await p.locator('[data-testid="lineup-list"] li.pick-row').evaluateAll((rows) => rows.flatMap((li) => {
        const key = li.querySelector('[data-testid^="open-card-"]')!.getBoundingClientRect()
        return [...li.querySelectorAll('[data-testid="suspended-tag"], [data-testid="injury-tag"]')].map((tag) => {
          const range = document.createRange()
          range.selectNodeContents(tag)
          const a = range.getBoundingClientRect(), b = tag.getBoundingClientRect()
          const box = { left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) }
          const overlap = box.right > key.left + 0.5 && box.left < key.right - 0.5 && box.bottom > key.top + 0.5 && box.top < key.bottom - 0.5
          return { line: (tag.textContent ?? '').trim(), right: Math.round(box.right * 10) / 10, key: Math.round(key.left * 10) / 10, overlap }
        })
      }))
      expect(lines.length, `${s.tag}: out lines on the lineup`).toBeGreaterThan(0)
      expect(lines.filter((l) => l.overlap), `${s.tag}: lines over their row's card key`).toEqual([])
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/out-line-${s.tag}.png` })
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-405: the pre-match lists him under Unavailable with the same red card and matches, and neither its eleven nor its bench holds him', async () => {
    test.setTimeout(300_000)
    await p.getByTestId('tab-home').tap()
    await expect(goKey(p, 'play-matchday')).toHaveAttribute('data-opens', 'pre-match')
    await goKey(p, 'play-matchday').tap()
    const own = p.getByTestId('prematch-own')
    await expect(p.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    const out = own.locator(`[data-testid="prematch-missing"][data-clone="${sus.cloneId}"]`)
    await expect(out).toBeVisible()
    await expect(out.getByTestId('suspended-tag')).toHaveText(outText(sus.bans))
    await expect(out.getByTestId('suspended-tag').locator('svg polygon')).toHaveCount(1)
    await expect(own.locator(`[data-testid="prematch-player"][data-clone="${sus.cloneId}"]`)).toHaveCount(0)
    if (SHOTS) { await out.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/prematch-phone.png` }) }
    // the pre-match has no tab bar: Back leaves it
    await p.getByTestId('btn-back').tap()
    await expect(p.getByTestId('tab-squad')).toBeVisible()
  })

  test('UI-406: his row is marked until that matchday is played, then has no red card, a tap selects him and a tap on a starter of his role puts him in the eleven', async () => {
    test.setTimeout(300_000)
    await openOwnSquad(p)
    const pick = p.getByTestId(`pick-${sus.cloneId}`)
    await expect(pick, 'marked before the matchday').toHaveAttribute('data-suspended', String(sus.bans), { timeout: 5_000 })
    await p.getByTestId('tab-home').tap()
    await goKey(p, 'play-matchday').tap()
    await p.getByTestId('btn-result-only').tap()
    await throughSummary(p)   // the match's summary and the round's results, then Home
    await homeSettled(p, 60_000)
    await answerDecisions(p)
    // a longer suspension: the matchdays left, played as the pre-match plays them, a cup day between played first
    for (let left = sus.bans - 1; left > 0; left--) {
      await playMatchday(p)
      await homeSettled(p, 60_000)
      await answerDecisions(p)
    }
    await openOwnSquad(p)
    await expect(pick.getByTestId('suspended-tag')).toHaveCount(0)
    await expect(pick).not.toHaveAttribute('data-suspended')
    await expect(pick).not.toHaveAttribute('aria-disabled')
    const role = (await pick.getAttribute('data-role'))!
    await pick.tap()
    await expect(pick).toHaveAttribute('aria-pressed', 'true')
    await expect(p.getByTestId('swap-hint')).toHaveText(en['lineup.swap-hint'])
    await p.locator(`[data-testid="lineup-list"] li[data-section="starter"] [data-role="${role}"]`).first().tap()
    await expect.poll(() => sectionOf(p, sus.cloneId), { timeout: 30_000 }).toBe('starter')
  })
})
