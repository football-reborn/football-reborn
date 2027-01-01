// The steps the New Career specs share: boot on a seed and pass the intro, then Start → page 140 (the DNA bank) → page 150 → the
// first coach → his drawn first name → page 200 → Draw all, which opens page 300.
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test'

import { EDITOR_ORIGIN } from '../build-tools/origins.ts'
import { place, type Saved } from './season-saves.ts'

/**
 * taps Resume on the open stop sheet and waits for that stop to be gone, the sheet closed or showing another stop. A followed match
 * may stop again at once (a clone of the user's sent off just after the break), and the new sheet can open before a check for no
 * sheet looks; a loop that plays to full time takes the next stop as any other.
 */
export async function resumeStop(sheet: Locator): Promise<void> {
  const stopOf = () => sheet.evaluateAll((els) => els.map((e) => { const d = (e as HTMLElement).dataset; return `${d.cause}/${d.minute}/${d.plus}` }).join(','))
  const was = await stopOf()
  await sheet.getByTestId('btn-stop-resume').tap()
  await expect.poll(stopOf, { timeout: 30_000 }).not.toBe(was)
}

/** answers the open stop sheet: a stop that waits gets the first bench clone, or a man short; then Resume. */
export async function answerStop(page: Page): Promise<void> {
  const sheet = page.getByTestId('stop-sheet')
  await expect(sheet).toHaveAttribute('aria-busy', 'false')
  if (await sheet.getAttribute('data-waits') === 'true') {
    const bench = sheet.locator('[data-place="bench"]:enabled').first()
    if (await bench.count()) { await bench.tap(); await sheet.getByTestId('btn-substitute').tap() } else await sheet.getByTestId('btn-play-short').tap()
    await expect(sheet).toHaveAttribute('data-waits', 'false')
  }
  await sheet.getByTestId('btn-stop-resume').tap()
  // an injured clone no substitution can replace is played short through Resume's question
  if (await sheet.locator('[data-place="injured"]').count()) await page.getByTestId('btn-short-confirm').tap()
  await expect(sheet).toHaveCount(0)
}

/**
 * the game opens on the start mockup's intro, in its frame, at every load: Skip shows the title and Continue opens Start. Every
 * flow that loads the game passes it here.
 */
export async function passIntro(page: Page): Promise<void> {
  const intro = page.frameLocator('[data-testid="intro-frame"]')
  await intro.getByTestId('btn-intro-skip').click()
  await intro.getByTestId('btn-intro-continue').click()
  await expect(page.getByTestId('intro-frame')).toHaveCount(0)
}

/** The pack booted, and the intro of this load passed; the intro, there from the app's first render, is passed once. */
export async function bootReady(page: Page): Promise<void> {
  await closeMoments(page)
  await expect(page.locator('[data-boot="ready"]')).toBeAttached({ timeout: 60_000 })
  if (await page.getByTestId('intro-frame').count()) await passIntro(page)
}

/** Start → the first coach → his first name → Draw all → the suggested club → Start career → Auto-complete → Home. */
export async function toHome(p: Page, seed: string): Promise<void> {
  await p.goto(`/?seed=${seed}`)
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
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

/** Places a save on the device and resumes it from Start, as name-keys.spec.ts does. */
export async function resumeSave(page: Page, save: Saved, url = '/'): Promise<void> {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  await bootReady(page)
  await place(page, save)
  await page.reload()
  await bootReady(page)
  await page.getByTestId(`btn-resume-${save.careerId}`).tap()
  // Home, or the row's reason the career did not open, which the failure then names with any page error
  const failed = page.locator(`[data-testid="career-error-${save.careerId}"]`)
  await expect(page.locator(`[data-testid="screen-home"], [data-testid="career-error-${save.careerId}"]`).first()).toBeVisible({ timeout: 120_000 })
    .catch((e: Error) => { throw new Error(`${e.message}\npage errors: ${errors.join(' | ') || 'none'}`) })
  if (await failed.count()) throw new Error(`the resume failed: ${await failed.textContent()} ${errors.join(' | ')}`)
  // a save after the user's sacking opens the sheet on its own; the test that resumes it closes it
  if (await page.getByTestId('sacking-sheet').isVisible().catch(() => false)) return
  if (await page.getByTestId('btn-resumed-close').isVisible().catch(() => false)) await page.getByTestId('btn-resumed-close').tap()
}

const closing = new WeakSet<Page>()
/** the moment of the season on screen, which waits for a tap over any screen. */
export const momentCard = (page: Page) => page.getByTestId('moment')
/**
 * a season's moment (a title, a cup, a promotion, a relegation) waits for a tap over whatever screen is open; a flow that is not
 * about the moments closes each one as it shows, before its next action or assertion. Moments decided together show one after
 * another, so the handler closes each until none is on screen. Registered once a page.
 */
export async function closeMoments(page: Page): Promise<void> {
  if (closing.has(page)) return
  closing.add(page)
  await page.addLocatorHandler(momentCard(page), async (m) => {
    for (let n = 0; n < 12 && await m.isVisible(); n++) await m.getByTestId('btn-moment-close').click()
  })
}
/** the moments stay on screen until the test closes them, for the flows about them. */
export async function keepMoments(page: Page): Promise<void> {
  closing.delete(page)
  await page.removeLocatorHandler(momentCard(page))
}

/** the sheet of the board's sacking, which opens once over Home. */
export const sackingSheet = (page: Page) => page.getByTestId('sacking-sheet')

const closingSackings = new WeakSet<Page>()
/**
 * a flow on a career whose board sacks the user closes the sheet as it shows, before its next action or assertion. Registered once
 * a page.
 */
export async function closeSackings(page: Page): Promise<void> {
  if (closingSackings.has(page)) return
  closingSackings.add(page)
  await page.addLocatorHandler(sackingSheet(page), async (sheet) => {
    await sheet.getByTestId('btn-sacking-close').click()
  })
}

/** the first job offer that waits accepted, as a user who goes on managing does. */
export async function takeJobOffer(page: Page): Promise<boolean> {
  await closeSackings(page)
  const decision = page.locator('[data-testid="decision"][data-kind="job-offer"]').first()
  const accept = decision.locator('[data-testid^="btn-accept-offer-"]').first()
  if (!(await accept.isVisible())) return false
  console.log(`the board sacked the user; he takes the offer of club ${await decision.getAttribute('data-club')}`)
  await accept.tap()
  await expect(page.locator('[data-testid="decision"][data-kind="job-offer"]')).toHaveCount(0)
  return true
}

/** the Legends/Clones switch tapped and its names settled, their scramble (500 ms) over: the page carries data-names-morph while a
 * name morphs. */
export async function flipNames(page: Page): Promise<void> {
  await page.getByTestId('btn-name-switch').tap()
  await expect(page.locator('html[data-names-morph]')).toHaveCount(0, { timeout: 10_000 })
}

export async function openSeed(page: Page, seed: string): Promise<void> {
  await page.goto(`/?seed=${encodeURIComponent(seed)}`)
  await bootReady(page)
}

/** The pages and contexts whose GitHub a row routed itself (./github.ts); newCareer leaves their routes as they are. */
export const gitHubRouted = new WeakSet<Page | BrowserContext>()

/** GitHub answered as with no network on `page`, unless the row routed GitHub itself. */
export async function offlineGitHub(page: Page): Promise<void> {
  if (gitHubRouted.has(page) || gitHubRouted.has(page.context())) return
  await page.route('https://api.github.com/**', (route) => route.abort('internetdisconnected'))
  await page.route(`${EDITOR_ORIGIN}/**`, (route) => route.abort('internetdisconnected'))
  gitHubRouted.add(page)
}

/**
 * New career opens page 140, the DNA bank, and its Continue goes on to page 150 with the bank preselected. GitHub's search, which
 * page 140 sends at each opening, is answered as with no network unless the row routed GitHub itself, so no row reaches GitHub.
 */
export async function newCareer(page: Page, how: 'tap' | 'click' = 'tap'): Promise<void> {
  await closeMoments(page)
  await offlineGitHub(page)
  await page.getByTestId('btn-new-career')[how]()
  await page.getByTestId('btn-almanac-continue')[how]()
  await pastSize(page, how)
}

/** page 145 once it opens (after a download, `timeout`), past it on the suggested size. */
export async function pastSize(page: Page, how: 'tap' | 'click' = 'tap', timeout?: number): Promise<void> {
  await expect(page.getByTestId('btn-size-continue')).toBeEnabled(timeout ? { timeout } : {})
  await page.getByTestId('btn-size-continue')[how]()
}

/** From Start to page 200, waiting on each screen. */
export async function toDraw(page: Page): Promise<void> {
  await newCareer(page, 'click')
  await page.locator('[data-testid^="row-coach-"]').first().click()
  await page.getByTestId('btn-choose-coach').click()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  await page.getByTestId('btn-draw-world').click()
  await expect(page.getByTestId('draw-page-200')).toBeVisible()
}

/** Draw all from a page of the draw, retried while a Redraw's world is still on its way (its keys wait for it). */
export async function drawAll(page: Page): Promise<void> {
  await expect(async () => {
    await page.getByTestId('btn-draw-all').click()
    await expect(page.getByTestId('screen-new-career')).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 30_000 })
}

export async function toNewCareer(page: Page, seed: string): Promise<void> {
  await openSeed(page, seed)
  await toDraw(page)
  await drawAll(page)
}

/** Every club id page 300 lists, league by league, Liga Prima then Liga Secunda, in their order. */
export async function worldOnPage(page: Page): Promise<number[][]> {
  const out: number[][] = []
  for (let l = 0; l < 4; l++) {
    await page.getByTestId(`tab-league-${l}`).click()
    for (const d of [2 * l, 2 * l + 1]) {
      const rows = page.getByTestId(`division-${d}`).locator('[data-testid^="row-club-"]')
      await expect(rows).toHaveCount(20)
      out.push((await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).map((id) => Number(id!.replace('row-club-', ''))))
    }
  }
  return out
}

/**
 * every decision the Home waits on answered the plain way out (End talks or Decline, the emergency signing), so the pacing actions
 * unlock. The youth draft and the lineup are left to the caller. A contract in its last season is no decision. `keep`, a
 * negotiation of the caller's that is left waiting.
 */
export async function answerDecisions(page: Page, keep?: number): Promise<void> {
  const walk = keep === undefined ? '[data-testid^="btn-walk-away-"]' : `[data-testid^="btn-walk-away-"]:not([data-testid="btn-walk-away-${keep}"])`
  for (let n = 0; n < 30; n++) {
    // two or more bids for one clone are one decision, answered by Decline all; each bid's row has its own Decline, which comes
    // first in the page, so the bids are walked away from one by one in the order Decline all takes
    const out = page.locator(`${walk}, [data-testid^="btn-decline-all-"], [data-testid="btn-auto-sign"]`).first()
    if (await out.isVisible()) {
      const id = (await out.getAttribute('data-testid'))!
      // Decline all walks away from the group's bids one by one, and the last one left shows as a single bid with its own
      // Decline until its turn comes: every bid of the group is waited out before the next decision is read
      const group = id.startsWith('btn-decline-all-')
        ? await page.locator(`[data-kind="bids"][data-clone="${id.replace('btn-decline-all-', '')}"] [data-testid="bid-row"]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-negotiation')!))
        : []
      // after an answer the page scrolls to the next card, and a tap aimed before that scroll lands beside its key: a key still
      // there 5 s later is tapped again
      await expect(async () => {
        const key = page.getByTestId(id)
        // that stray tap may open a clone's card over the page: it is closed first
        const close = page.getByTestId('btn-card-close')
        if (await close.count()) await close.tap({ timeout: 5_000 })
        if (await key.count()) await key.tap({ timeout: 5_000 })
        await expect(key).toHaveCount(0, { timeout: 5_000 })
      }).toPass({ timeout: 30_000 })
      for (const n of group) await expect(page.getByTestId(`btn-walk-away-${n}`)).toHaveCount(0)
      continue
    }
    return
  }
}

/**
 * the sixth tab while the phase's action is `action`. Home has no key of its own for it; the tab runs it from any screen, and while
 * a decision, the lineup or the squad holds it, the tab opens Home at the decisions block instead. `watch` is the pre-match foot's
 * Watch (`btn-watch`), since the pre-match draws no tab bar.
 */
export const goKey = (page: Page, action: 'play-matchday' | 'play-cup-day' | 'play-friendly' | 'advance-window-day' | 'continue' | 'watch' | 'match') =>
  action === 'watch' ? page.getByTestId('btn-watch') : page.locator(`[data-testid="tab-continue"][data-action="${action}"]`)

/** the sixth tab acts on a summer or winter window day: Next day, or on a friendly day the user's friendly. */
export const inWindow = async (page: Page): Promise<boolean> =>
  ['advance-window-day', 'play-friendly'].includes(await page.getByTestId('tab-continue').getAttribute('data-action') ?? '')

/**
 * Next window day. On a friendly day the user's friendly is the sixth tab's action (it opens the friendly's pre-match), so the
 * pre-match's Result only plays it first, as a user who passes it by does (the Home's card holds no key), through its summary and
 * the day's friendlies; then the tab reads Next day again.
 */
export async function nextWindowDay(page: Page): Promise<void> {
  const tab = page.getByTestId('tab-continue')
  await expect(tab).toBeEnabled({ timeout: 60_000 })
  // on the cup day Next window day plays the cup match first
  if (await tab.getAttribute('data-action') === 'play-cup-day') { await playCupDay(page); return }
  if (await tab.getAttribute('data-action') === 'play-friendly') {
    await tab.tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await page.getByTestId('btn-result-only').tap()
    await throughSummary(page)   // the friendly's summary, then the day's friendlies
    await expect(goKey(page, 'advance-window-day')).toBeEnabled({ timeout: 60_000 })
  }
  await goKey(page, 'advance-window-day').tap()
}

/** the match report's Summary: at the phone its key, tapped; from 900 px of width the summary stands in the left column with no key,
 * whatever tab the right column shows. */
export async function showSummary(page: Page): Promise<void> {
  const key = page.getByTestId('report-tab-summary')
  if (await key.count() === 0) { await expect(page.getByTestId('summary')).toBeVisible(); return }
  await key.tap()
  await expect(page.getByTestId('match-report')).toHaveAttribute('data-tab', 'summary')
}

/**
 * a match of the user's ends on its summary (Matchday result, a friendly's or a cup match's), whose Continue opens the round's
 * results, whose Continue returns to the Home, or opens Season complete after the last matchday.
 */
export async function throughSummary(page: Page, timeout = 60_000): Promise<void> {
  await expect(page.locator('[data-testid="screen-matchday-result"], [data-testid="screen-friendly-result"], [data-testid="screen-cup-result"]').first()).toBeVisible({ timeout })
  await page.getByTestId('btn-result-continue').tap()
  await expect(page.getByTestId('screen-round-results')).toBeVisible()
  await page.getByTestId('btn-results-continue').tap()
  await expect(page.locator('[data-testid="screen-home"], [data-testid="screen-season-complete"]').first()).toBeVisible()
}

/**
 * A Simulate to run started from Home's sheet: Home's Simulate is off while it runs, under the run's results after it, or off for
 * the decision that stopped it. A tap's click can land after tap returns, so a wait for the run's end (`homeAfter`) checks this
 * first, or it can pass on the Home of before the run.
 */
export async function runStarted(page: Page): Promise<void> {
  await expect(page.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toHaveCount(0)
}

/** The Simulate sheet's switches: the manager's parts and whether he answers bids and talks (WM-259). */
export type SimulateSwitch = 'lineup' | 'captains' | 'tactics' | 'talks'
/** A Simulate to choice on Home's sheet: End of the window, Next window or Season end. */
export type SimulateChoice = 'window-end' | 'next-window' | 'season-end'

/**
 * The Simulate sheet's switches set as `set` says: the sheet must be open, and each switch is tapped only when its state differs.
 */
export async function setSimulateSwitches(page: Page, set: Partial<Record<SimulateSwitch, boolean>>): Promise<void> {
  await expect(page.getByTestId('dialog-simulate')).toBeVisible()
  for (const [part, on] of Object.entries(set) as [SimulateSwitch, boolean][]) {
    const sw = page.getByTestId(`switch-simulate-${part}`)
    if ((await sw.getAttribute('aria-checked')) !== String(on)) await sw.tap()
    await expect(sw).toHaveAttribute('aria-checked', String(on))
  }
}

/**
 * A Simulate to run started from Home's sheet, its switches set first when `set` is given: opens the sheet, sets them, taps
 * `target` and waits for the run to start. A run's stops are the caller's to walk through.
 */
export async function simulate(page: Page, target: SimulateChoice, set?: Partial<Record<SimulateSwitch, boolean>>): Promise<void> {
  await page.getByTestId('btn-simulate').tap()
  await expect(page.getByTestId('dialog-simulate')).toBeVisible()
  // a user without a club has no switches in the sheet: the run has no manager to leave parts to
  if (set && await page.getByTestId('switch-simulate-talks').count()) await setSimulateSwitches(page, set)
  await page.getByTestId(`btn-simulate-${target}`).tap()
  await runStarted(page)
}

/** What a step ends on, on Home: Simulate enabled or the decisions waiting. */
// at the season review Simulate to… is hidden, so Home's Season summary key ends the wait.
const ENDED = '[data-testid="btn-simulate"]:enabled:not([data-held]), [data-testid="btn-decisions-waiting"], [data-testid="btn-home-season-summary"]:enabled'

/**
 * the Home after a step that may have played a match of the user's (a Simulate to run, Next day, Continue): its summary and the
 * round's results walked through when it played one (a Simulate to run lands on the results; Result only and Watch on the summary),
 * then Simulate enabled or the decisions waiting. `also` is another screen the step may end on, such as Season complete.
 */
export async function homeAfter(page: Page, timeout: number, also?: string): Promise<void> {
  const end = also ? `${ENDED}, ${also}` : ENDED
  await expect(page.locator(`${end}, [data-testid="btn-result-continue"], [data-testid="btn-results-continue"]`).first()).toBeVisible({ timeout })
  if (await page.getByTestId('btn-result-continue').isVisible()) await throughSummary(page)
  else if (await page.getByTestId('btn-results-continue').isVisible()) await page.getByTestId('btn-results-continue').tap()
  await expect(page.locator(end).first()).toBeVisible({ timeout })
}

/** the sixth tab's Play on the cup day opens the cup match's pre-match; its Result only plays it, walked through with throughSummary. */
export async function playCupDay(page: Page): Promise<void> {
  const go = goKey(page, 'play-cup-day')
  await expect(go).toBeEnabled({ timeout: 60_000 })
  await go.tap()
  await expect(page.getByTestId('screen-pre-match')).toBeVisible()
  await page.getByTestId('btn-result-only').tap()
  await throughSummary(page)
}

/**
 * the sixth tab's Play on a matchday. With a match of the user's it opens the pre-match, whose Result only plays the matchday on
 * Home as Play did before; without one (no club, a date without his match) it plays at once. Result only then opens the match's
 * summary and the round's results, walked through to the Home.
 */
export async function playMatchday(page: Page): Promise<void> {
  const tab = page.getByTestId('tab-continue')
  await expect(tab).toBeEnabled({ timeout: 60_000 })
  // on the cup day, play the cup match first
  if (await tab.getAttribute('data-action') === 'play-cup-day') await playCupDay(page)
  const go = goKey(page, 'play-matchday')
  const opens = await go.getAttribute('data-opens') === 'pre-match'
  await go.tap()
  if (!opens) return
  await expect(page.getByTestId('screen-pre-match')).toBeVisible()
  await page.getByTestId('btn-result-only').tap()
  await throughSummary(page)
}

/** the sixth tab's Play opens the pre-match; its Watch opens the chronicle with the match playing. */
export async function watchMatchday(page: Page): Promise<void> {
  const tab = page.getByTestId('tab-continue')
  await expect(tab).toBeEnabled({ timeout: 60_000 })
  // on the cup day, play the cup match first
  if (await tab.getAttribute('data-action') === 'play-cup-day') await playCupDay(page)
  await goKey(page, 'play-matchday').tap()
  await expect(page.getByTestId('screen-pre-match')).toBeVisible()
  await goKey(page, 'watch').tap()
  await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
}

/** what holds the sixth tab's `action`: '' when the tab runs it now, else 'decisions', 'lineup' or 'squad'. */
export async function expectGoHold(page: Page, action: 'play-matchday' | 'advance-window-day' | 'continue', hold: '' | 'decisions' | 'lineup' | 'squad'): Promise<void> {
  await expect(goKey(page, action)).toHaveAttribute('data-hold', hold)
  if (hold === '') await expect(goKey(page, action)).toBeEnabled()
}

/** No text of `scope` is cut or runs out of the viewport or out of its panel, and the page has no sideways scroll. */
export async function expectFits(page: Page, scope: string): Promise<void> {
  const bad = await page.evaluate((sel) => {
    const width = document.documentElement.clientWidth
    const out: string[] = []
    if (document.documentElement.scrollWidth > width) out.push(`page ${document.documentElement.scrollWidth} > ${width}`)
    const root = document.querySelector<HTMLElement>(sel)
    if (!root) return [`no ${sel}`]
    const box = root.getBoundingClientRect()
    for (const el of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
      // text for screen readers alone (.sr-only) is clipped to one pixel by design
      if (!el.textContent?.trim() || el.getClientRects().length === 0 || el.closest('.sr-only')) continue
      const r = el.getBoundingClientRect()
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible') out.push(`cut: ${el.textContent}`)
      if (r.right > width + 0.5 || r.left < -0.5) out.push(`out of the page: ${el.textContent}`)
      if (el !== root && (r.right > box.right + 0.5 || r.left < box.left - 0.5)) out.push(`out of its panel: ${el.textContent}`)
    }
    return out
  }, scope)
  expect(bad).toEqual([])
}

/** the goals a list of scorer lines adds up to, one line per scorer with his count in `data-goals`. */
export const goalsOn = async (lines: Locator): Promise<number> =>
  (await lines.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-goals'))))).reduce((a, b) => a + b, 0)

/** The Home settled after a step: no simulation running, the summary of a match it played walked through, the waiting decisions
 * answered, Simulate enabled. */
export async function homeSettled(page: Page, timeout: number): Promise<void> {
  await homeAfter(page, timeout)
  await answerDecisions(page)
  await expect(page.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toHaveCount(1, { timeout })
}

/** below the desktop width a screen's filter panel is folded behind its Filters button; this opens it when it is folded. */
export async function openFilters(page: Page, id: 'market' | 'squad'): Promise<void> {
  const toggle = page.getByTestId(`btn-${id}-filters`), panel = page.getByTestId(`${id}-filters-panel`)
  // the screen may still be coming in when the button is looked for, so it is looked for again until the panel shows
  await expect(async () => {
    if (await toggle.isVisible() && (await toggle.getAttribute('aria-expanded')) === 'false') await toggle.tap()
    await expect(panel).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 30_000 })
}

/** the Market's filters stand in a sheet over the list, closed by its own key ("Show N clones"); a Squad's folded panel closes by
 * its toggle. Called before any tap outside the sheet once a filter in it is set; nothing happens when it is closed. */
export async function closeFilters(page: Page, id: 'market' | 'squad'): Promise<void> {
  const done = page.getByTestId(`btn-${id}-filters-done`), toggle = page.getByTestId(`btn-${id}-filters`), panel = page.getByTestId(`${id}-filters-panel`)
  if (await done.isVisible()) await done.tap()
  else if (await toggle.isVisible() && (await toggle.getAttribute('aria-expanded')) === 'true') await toggle.tap()
  else return
  await expect(panel).toBeHidden()
}

/** the fee field takes millions; fills it from an amount in k. */
export async function fillFee(scope: Page | Locator, feeK: number): Promise<void> {
  await scope.getByTestId('input-fee').fill(String(feeK / 1000))
}

/** Market › Negotiations shows its ended talks on the Ended chip. */
export async function openEnded(page: Page): Promise<void> {
  const ended = page.getByTestId('btn-negotiations-ended')
  if ((await ended.getAttribute('aria-pressed')) !== 'true') await ended.tap()
  await expect(ended).toHaveAttribute('aria-pressed', 'true')
}

/** the offer sheet is open on its Transfer tab, switching to it when it is on the Loan tab. */
export async function toTransfer(page: Page): Promise<void> {
  const sheet = page.getByTestId('offer-sheet')
  await expect(sheet).toBeVisible()
  if (await sheet.getAttribute('data-tab') !== 'transfer') await page.getByTestId('tab-offer-transfer').tap()
  await expect(sheet).toHaveAttribute('data-tab', 'transfer')
}

/** the offer sheet is open on its Loan tab, switching to it when it is on the Transfer tab. */
export async function toLoanTab(page: Page): Promise<void> {
  const sheet = page.getByTestId('offer-sheet')
  await expect(sheet).toBeVisible()
  if (await sheet.getAttribute('data-tab') !== 'loan') await page.getByTestId('tab-offer-loan').tap()
  await expect(sheet).toHaveAttribute('data-tab', 'loan')
}

/** the user's Squad is his lineup; each row of its lists (starters, bench, stands, academy) ends in the button of its card. */
// the clones joining in the next window are listed after the club's, not among them
export const lineupCards = (page: Page) => page.locator('[data-testid="lineup-list"] li:not([data-section="arrivals"]) [data-testid^="open-card-"]')

/** Squad's Auto-pick, Best or Balanced, from the key under the pitch and its sheet; returns once the sheet has closed. */
export async function lineupAutoPick(page: Page, rotation = false): Promise<void> {
  await page.getByTestId('btn-auto-open').tap()
  const sheet = page.getByTestId('auto-sheet')
  await sheet.getByTestId(rotation ? 'auto-policy-balanced' : 'auto-policy-best').tap()
  await sheet.getByTestId('btn-auto-now').tap()
  await expect(page.getByTestId('auto-sheet')).toHaveCount(0)
}

/** Squad from the pre-match: a fit stands clone who is no goalkeeper swapped with a starter of his role, else the last starter. */
export async function standsIntoEleven(page: Page): Promise<{ inId: number; outId: number }> {
  await page.getByTestId('btn-prematch-squad').tap()
  const lineup = page.getByTestId('lineup')
  await expect(lineup).toHaveAttribute('data-ready', 'true')
  const free = page.locator('[data-section="stands"] [data-testid^="pick-"]:not([disabled]):not([aria-disabled="true"]):not([data-role="GK"])').first()
  await expect(free).toBeVisible()
  const inId = Number(await free.getAttribute('data-clone')), role = (await free.getAttribute('data-role'))!
  const starters = page.locator('[data-section="starter"] [data-testid^="pick-"]')
  const same = starters.and(page.locator(`[data-role="${role}"]`))
  const out = (await same.count()) > 0 ? same.first() : starters.last()
  const outId = Number(await out.getAttribute('data-clone'))
  await free.scrollIntoViewIfNeeded()
  await free.tap()
  await expect(free).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId(`pick-${outId}`).scrollIntoViewIfNeeded()
  await page.getByTestId(`pick-${outId}`).tap()
  await expect(page.locator('[data-testid^="pick-"][aria-pressed="true"]')).toHaveCount(0)
  await expect(lineup).toHaveAttribute('data-busy', 'false')
  await expect(page.getByTestId('tactics-unsaved')).toHaveCount(0)
  await expect(page.locator(`[data-section="starter"] [data-testid="pick-${inId}"]`)).toHaveCount(1)
  await page.getByTestId('btn-back').tap()
  await expect(page.getByTestId('screen-pre-match')).toBeVisible()
  return { inId, outId }
}

/** the user's Squad from the tab bar, its lineup's rows drawn; returns the ids of every clone of his club, in the lists' order. */
export async function openOwnSquad(page: Page): Promise<number[]> {
  if (!(await page.getByTestId('lineup').isVisible())) await page.getByTestId('tab-squad').tap()
  await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
  // the lineup and the club's rows read at the career's version, not the ones held from the last visit
  await expect(page.getByTestId('lineup-list')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
  // the stands and the academy come with the club's rows, a moment after the eleven: every section's count drawn
  await expect.poll(async () => {
    const counts = await page.locator('[data-testid^="section-"]:not([data-testid="section-arrivals"]) .pick-head .text-muted').allInnerTexts()
    const n = await lineupCards(page).count()
    return n > 11 && n === counts.reduce((t, c) => t + Number(c), 0)
  }, { timeout: 30_000 }).toBe(true)
  return (await lineupCards(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!))).map((t) => Number(t.replace('open-card-', '')))
}

/**
 * a decision fits the screen's width: nothing on the page scrolls sideways, and its keys sit on one row, or Accept, the last, takes
 * a row of its own below at the keys' full width.
 */
export async function expectDecisionFits(page: Page, item: Locator): Promise<void> {
  const [scroll, client] = await page.evaluate(() => [document.scrollingElement!.scrollWidth, document.scrollingElement!.clientWidth])
  expect(scroll).toBeLessThanOrEqual(client)
  const box = (await item.boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  const keys = item.locator('.deal-keys')
  const row = (await keys.boundingBox())!
  const boxes = await Promise.all((await keys.locator('button').all()).map(async (b) => (await b.boundingBox())!))
  expect(boxes.length).toBe(3)
  for (const b of boxes) expect(b.x + b.width).toBeLessThanOrEqual(row.x + row.width + 0.5)
  const [walk, negotiate, accept] = boxes
  expect(Math.abs(negotiate.y - walk.y)).toBeLessThan(1)
  if (Math.abs(accept.y - walk.y) >= 1) {
    expect(accept.y).toBeGreaterThan(walk.y)
    expect(accept.width).toBeGreaterThanOrEqual(row.width - 1)
  }
}

/** a table's labels stand once, in its head. The texts of `rows` that equal a category's short label (TEC, PHY, MEN, TAC; GK is also
 * a position) — none in a table's rows. */
export async function labelsInRows(rows: Locator, labels: readonly string[]): Promise<string[]> {
  return rows.evaluateAll((els, ls) => els.flatMap((row) => [...row.querySelectorAll('*')]
    .filter((e) => e.children.length === 0 && ls.includes((e.textContent ?? '').trim())).map((e) => (e.textContent ?? '').trim())), labels)
}

/** Scrolls the page until `list`'s top is `by` px above the screen's top, and returns where its head stands then: a head that
 * stays at the top of the screen while its list scrolls stands at y 0. */
export async function headTopWhenScrolled(page: Page, list: Locator, head: Locator, by = 120): Promise<number> {
  await list.evaluate((el, d) => {
    let box: Element | null = el.parentElement
    while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement
    const scroller = box ?? document.scrollingElement!
    const top = box ? box.getBoundingClientRect().top : 0
    scroller.scrollTop += el.getBoundingClientRect().top - top + d
  }, by)
  await expect.poll(async () => (await list.boundingBox())!.y, { timeout: 3000 }).toBeLessThan(0)
  return (await head.boundingBox())!.y
}

/** On page 300, the first division's club with the lowest starting budget (WM-46) in place of the suggested one. */
export async function pickPoorest(p: Page): Promise<void> {
  const id = await p.getByTestId('division-0').locator('[data-testid^="row-club-"]').evaluateAll((els) => els
    .map((e) => ({ id: e.getAttribute('data-testid')!, m: Number(/₵([\d.]+)/.exec(e.textContent ?? '')![1]) }))
    .sort((a, b) => a.m - b.m)[0].id)
  await p.getByTestId(id).tap()
  await expect(p.getByTestId(id)).toHaveAttribute('aria-pressed', 'true')
}

/** start → the first coach (or the coach `coachId`) → his first name → Draw all → the suggested club → Start career → Auto-complete
 * → Home. `pace` is a match minute's length at 1× in ms, 40 by default; `poorest` takes the first division's club with the lowest starting budget in place of the suggested one. */
export async function homeOnSeed(p: Page, seed: string, coachId?: number, pace = 40, poorest = false): Promise<void> {
  await p.goto(`/?seed=${seed}&pace=${pace}`)
  await bootReady(p)
  await newCareer(p)
  if (coachId === undefined) await p.locator('[data-testid^="row-coach-"]').first().tap()
  else await p.getByTestId(`row-coach-${coachId}`).tap()
  await p.getByTestId('btn-choose-coach').tap()
  await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
  await p.getByTestId('btn-draw-world').tap()
  await p.getByTestId('btn-tt-continue').tap()
  await p.getByTestId('btn-draw-all').tap()
  await expect(p.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
  if (poorest) await pickPoorest(p)
  await p.getByTestId('btn-start-career').tap()
  await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

/**
 * Tables › Fixtures' Simulate to here on matchday `md`, run again after each decision that stops it, until `md` is next to play. On
 * the pack with the legends' sourced positions a bench clone of the user's draws a bid on every summer-window day, so the run stops
 * up to once a window day before matchday 1. `set` sets the sheet's switches at each run; without it the device's choices stand.
 */
export async function simulateToMatchday(p: Page, md: number, set?: Partial<Record<SimulateSwitch, boolean>>): Promise<void> {
  const fixtures = p.getByTestId('league-fixtures')
  const stop = p.getByTestId('simulate-stop')
  for (let n = 0; n < 40; n++) {
    await p.getByTestId('tab-league').tap()
    await p.getByTestId('tab-league-fixtures').tap()
    await expect(fixtures).toBeVisible()
    for (let m = Number(await fixtures.getAttribute('data-matchday')); m < md; m++) {
      await p.getByTestId('btn-matchday-next').tap()
      await expect(fixtures).toHaveAttribute('data-matchday', String(m + 1))
    }
    await p.getByTestId('btn-simulate-here').tap()
    if (set) await setSimulateSwitches(p, set)
    await p.getByTestId('btn-simulate-matchday').tap()
    await homeAfter(p, 600_000)   // the run's round results, then Home
    await expect(stop).toBeVisible()
    if (await stop.getAttribute('data-reason') === 'target-reached') return
    await answerDecisions(p)
    await homeSettled(p, 60_000)
  }
  throw new Error(`Simulate did not reach matchday ${md}`)
}

/** The careers' pointers in the device's store (season:phase:day each), as careers.spec.ts reads them: what a reload would resume. */
export async function savedPhase(p: Page): Promise<string> {
  return p.evaluate(() => new Promise<string>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onupgradeneeded = () => { for (const s of ['snapshots', 'careers', 'counters']) req.result.createObjectStore(s) }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('careers'), all = tx.objectStore('careers').getAll()
      tx.oncomplete = () => {
        db.close()
        resolve((all.result as { meta: { season: number; phase: string; day: number | null } }[]).map((x) => `${x.meta.season}:${x.meta.phase}:${x.meta.day}`).join(','))
      }
      tx.onerror = () => reject(tx.error)
    }
  }))
}

/** Transfers from Home: Home keeps only the present, so the season's transfer news opens from the Market's head. */
export async function openTransfers(page: Page): Promise<void> {
  await page.getByTestId('tab-market').tap()
  await expect(page.getByTestId('screen-market')).toBeVisible()
  await page.getByTestId('btn-open-transfers').tap()
}

/** from Transfers back to Home: Back returns to the Market, whose Home tab ends on Home. */
export async function transfersToHome(page: Page): Promise<void> {
  await page.getByTestId('btn-back').tap()
  await expect(page.getByTestId('screen-market')).toBeVisible()
  await page.getByTestId('tab-home').tap()
}

/** the Almanac's This career tab from Home, where the career's seasons stand: the season summary, History and Retirements. */
export async function openWorld(page: Page): Promise<void> {
  await page.getByTestId('btn-open-almanac').tap()
  await page.getByTestId('world-filter-players').tap()
  await expect(page.getByTestId('world-filter-players')).toHaveAttribute('aria-selected', 'true')
}

type CompSection = 'leagues' | 'national' | 'international'
const tablesReady = (page: Page) => expect(page.getByTestId('tables-division').or(page.getByTestId('cups-name')).first()).toBeVisible()

/** opens Tables' competition sheet at the phone and returns it. */
export async function openCompetitions(page: Page): Promise<Locator> {
  await tablesReady(page)
  await page.getByTestId('comp-select').tap()
  const sheet = page.getByTestId('comp-sheet')
  await expect(sheet).toBeVisible()
  return sheet
}

/** picks a competition on Tables by its key, `division-<d>`, `cup-league-<n>` or `cup-continental-<n>`: from the selector's sheet at
 * the phone, from its section's tab and the rail at the MatePad in landscape. */
export async function pickCompetition(page: Page, key: string): Promise<void> {
  await tablesReady(page)
  if (await page.getByTestId('comp-select').isVisible()) {
    const sheet = await openCompetitions(page)
    await sheet.getByTestId(`pick-${key}`).tap()
    await expect(sheet).toBeHidden()
    return
  }
  const section: CompSection = key.startsWith('division-') ? 'leagues' : key.startsWith('cup-league-') ? 'national' : 'international'
  const tab = page.getByTestId(`tab-section-${section}`)
  if (await tab.count() && await tab.getAttribute('aria-selected') !== 'true') await tab.tap()
  await page.getByTestId(`rail-${key}`).tap()
}

/** a section of Tables on the competition it keeps: its kept key in the sheet at the phone, its tab at the MatePad in landscape;
 * nothing in a world of one division, which has no other competition. */
export async function openSection(page: Page, section: CompSection): Promise<void> {
  await tablesReady(page)
  const select = page.getByTestId('comp-select')
  if (await select.isVisible()) {
    if (await select.getAttribute('data-section') === section) return
    const sheet = await openCompetitions(page)
    await sheet.locator(`[data-section="${section}"][data-kept="true"]`).tap()
    await expect(sheet).toBeHidden()
  } else if (await page.getByTestId('comp-sections').isVisible()) await page.getByTestId(`tab-section-${section}`).tap()
}

/** Tables shows `section`: the selector's at the phone, the selected tab at the MatePad in landscape. */
export async function expectSection(page: Page, section: CompSection): Promise<void> {
  await tablesReady(page)
  if (await page.getByTestId('comp-select').isVisible()) await expect(page.getByTestId('comp-select')).toHaveAttribute('data-section', section)
  else await expect(page.getByTestId(`tab-section-${section}`)).toHaveAttribute('aria-selected', 'true')
}

/** Back until Home, from a screen the Almanac's World tab opened (Back returns to the Almanac, whose Back returns home). */
export async function backHome(page: Page): Promise<void> {
  for (let n = 0; n < 3 && !(await page.getByTestId('screen-home').isVisible()); n++) {
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home').or(page.getByTestId('screen-almanac')).first()).toBeVisible()
  }
  await expect(page.getByTestId('screen-home')).toBeVisible()
}

/** Market › Search's list drawn from the filter fields `want`, read after the last command: a changed count alone does not say so, as
 *  two filters can hold as many clones. */
export async function marketShows(p: Page, want: Record<string, unknown>): Promise<void> {
  const rows = p.getByTestId('market-list')
  await expect.poll(async () => ({
    ...JSON.parse((await rows.getAttribute('data-filter')) || '{}') as Record<string, unknown>,
    current: await rows.getAttribute('data-current'),
  }), { timeout: 30_000 }).toMatchObject({ ...want, current: 'true' })
}
