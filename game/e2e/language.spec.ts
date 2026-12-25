// specs/game-ui-start.tsv UI-3419…UI-3422, UI-3426, UI-3427: the game's language. The first opening takes the device's language,
// the language flag at the bottom of Start opens a sheet that switches it, the screen's texts scramble as the Legends/Clones switch
// does, and a reload keeps the choice. UI-3419 opens Start in Italian on an Italian device and in English on a Japanese one;
// UI-3420 switches to Italian and back on the phone, checking the scramble and the focus; UI-3421 does it under reduced motion;
// UI-3422 checks Start in Italian at the phone, the short phone and the MatePad in both orientations. UI-3426 checks the intro's
// flag key and its menu, the scene rewritten in place and the language kept; UI-3427 checks the flag at the end of Home and the
// whole Home in Italian. UI-3423 and UI-3424 check the intro and the match page in Italian.
// UI-3433 checks the intro and Start in Spanish, Portuguese, French, German, Turkish, Polish and Dutch at 360×780.
import { expect, test, type Page } from '@playwright/test'

import { de } from '../src/i18n/de.ts'
import { es } from '../src/i18n/es.ts'
import { fr } from '../src/i18n/fr.ts'
import { nl } from '../src/i18n/nl.ts'
import { pl } from '../src/i18n/pl.ts'
import { pt } from '../src/i18n/pt.ts'
import { tr } from '../src/i18n/tr.ts'
import { newChosenContext } from './context.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerStop, bootReady, homeSettled, resumeSave, watchMatchday } from './flow.ts'
import { seasonSaves } from './season-saves.ts'

const SERVED = process.env.GAME_URL ?? 'http://127.0.0.1:2101'
const FIRST_EN = 'The summers grew longer for fifty-four centuries. By 7460 the planet was too hot to live in the open, and the last humans left Earth for colonies around other stars.'
const FIRST_IT = 'Per cinquantaquattro secoli le estati si allungarono. Nel 7460 il pianeta era troppo caldo per vivere all’aperto, e gli ultimi umani lasciarono la Terra per le colonie attorno ad altre stelle.'
const CATALOGUES = { es, pt, fr, de, tr, pl, nl }
const SKIP = { es: 'Saltar ›', pt: 'Pular ›', fr: 'Passer ›', de: 'Weiter ›', tr: 'Atla ›', pl: 'Pomiń ›', nl: 'Sla over ›' } as const
const CONTINUE = { es: 'Continuar', pt: 'Continuar', fr: 'Continuer', de: 'Weiter', tr: 'Devam', pl: 'Dalej', nl: 'Verder' } as const
const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const inside = (b: { x: number; y: number; width: number; height: number }, vp: { width: number; height: number }) =>
  b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= vp.width + 0.5 && b.y + b.height <= vp.height + 0.5

test('UI-3419: an Italian device opens Start in Italian with html lang it, a Japanese one in English', async ({ browser }) => {
  for (const [locale, lang, label, career] of [['it-IT', 'it', 'Lingua: Italiano', 'Nuova carriera'], ['ja-JP', 'en', 'Language: English', 'New career']] as const) {
    const context = await newChosenContext(browser, { ...PHONE, locale, baseURL: SERVED })
    try {
      const page = await context.newPage()
      await page.goto('/')
      await bootReady(page)
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      const key = page.getByTestId('btn-language')
      await expect(key.locator('svg[data-lang]')).toHaveAttribute('data-lang', lang)
      await expect(key).toHaveAttribute('aria-label', label)
      expect(((await key.textContent()) ?? '').trim(), 'the key is the flag alone').toBe('')
      await expect(page.getByTestId('btn-new-career')).toHaveText(career)
    } finally {
      await context.close()
    }
  }
})

test('UI-3420: the language key opens a sheet, Italiano scrambles Start into Italian and keeps it on reload, and English back the same way', async ({ browser }) => {
  const context = await newChosenContext(browser, { ...PHONE, locale: 'en-US', baseURL: SERVED })
  try {
    const page = await context.newPage()
    await page.goto('/')
    await bootReady(page)
    await expect(page.getByTestId('screen-start')).toBeVisible()
    const key = page.getByTestId('btn-language')
    await expect(key.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'en')
    await expect(key).toHaveAttribute('aria-label', 'Language: English')
    await expect(key).toHaveAttribute('aria-haspopup', 'dialog')
    expect(((await key.textContent()) ?? '').trim(), 'the key is the flag alone').toBe('')
    await key.tap()
    const sheet = page.getByTestId('dialog-language')
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('role', 'dialog')
    const enRow = sheet.getByTestId('btn-lang-en'), itRow = sheet.getByTestId('btn-lang-it')
    await expect(enRow).toHaveAttribute('aria-current', 'true')
    await expect(itRow).not.toHaveAttribute('aria-current', 'true')
    await expect(enRow).toBeFocused()
    await expect(enRow.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'en')
    await expect(itRow.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'it')
    await expect(enRow.locator('[data-icon="tick"]')).toHaveCount(1)
    await expect(itRow.locator('[data-icon="tick"]')).toHaveCount(0)
    await expect(itRow).toContainText('Italiano')
    await expect(itRow).toHaveAttribute('lang', 'it')
    await expect(sheet.getByTestId('btn-language-cancel')).toHaveText('Cancel')
    // watch the change: the document carries data-names-morph while the texts morph
    await page.evaluate(() => {
      const w = window as unknown as { __g336: { morph: boolean }; __g336obs: MutationObserver }
      w.__g336 = { morph: false }
      const obs = new MutationObserver(() => { if (document.documentElement.hasAttribute('data-names-morph')) w.__g336.morph = true })
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-names-morph'], subtree: true })
      w.__g336obs = obs
    })
    await itRow.tap()
    await expect(sheet).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => (window as unknown as { __g336: { morph: boolean } }).__g336.morph)).toBe(true)
    await expect(page.locator('html[data-names-morph]')).toHaveCount(0, { timeout: 10_000 })
    await page.evaluate(() => { (window as unknown as { __g336obs: MutationObserver }).__g336obs.disconnect() })
    await expect(page.getByTestId('btn-new-career')).toHaveText('Nuova carriera')
    await expect(page.locator('html')).toHaveAttribute('lang', 'it')
    await expect(key.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'it')
    await expect(key).toHaveAttribute('aria-label', 'Lingua: Italiano')
    await expect(key).toBeFocused()
    // a reload keeps Italian
    await page.reload()
    await bootReady(page)
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await expect(page.getByTestId('btn-new-career')).toHaveText('Nuova carriera')
    await expect(page.locator('html')).toHaveAttribute('lang', 'it')
    await expect(key.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'it')
    await expect(key).toHaveAttribute('aria-label', 'Lingua: Italiano')
    // back to English the same way
    await key.tap()
    const again = page.getByTestId('dialog-language')
    await expect(again.getByTestId('btn-lang-it')).toHaveAttribute('aria-current', 'true')
    await expect(again.getByTestId('btn-lang-it')).toBeFocused()
    await expect(again.getByTestId('btn-lang-it').locator('[data-icon="tick"]')).toHaveCount(1)
    await again.getByTestId('btn-lang-en').tap()
    await expect(again).toHaveCount(0)
    await expect(page.locator('html[data-names-morph]')).toHaveCount(0, { timeout: 10_000 })
    await expect(page.getByTestId('btn-new-career')).toHaveText('New career')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(key.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'en')
    await expect(key).toHaveAttribute('aria-label', 'Language: English')
    await expect(key).toBeFocused()
    await page.reload()
    await bootReady(page)
    await expect(page.getByTestId('btn-new-career')).toHaveText('New career')
  } finally {
    await context.close()
  }
})

test('UI-3421: under reduced motion the language changes at once, with no data-names-morph', async ({ browser }) => {
  const context = await newChosenContext(browser, { ...PHONE, locale: 'en-US', baseURL: SERVED })
  try {
    const page = await context.newPage()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await bootReady(page)
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await page.getByTestId('btn-language').tap()
    await page.getByTestId('btn-lang-it').tap()
    await expect(page.getByTestId('dialog-language')).toHaveCount(0)
    await expect(page.getByTestId('btn-new-career')).toHaveText('Nuova carriera')
    await expect(page.getByTestId('btn-language').locator('svg[data-lang]')).toHaveAttribute('data-lang', 'it')
    await expect(page.locator('html[data-names-morph]')).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('UI-3422: in Italian at 360×780, 360×560, 1200×673 and 789×1084 Start has no sideways scroll and the footer key is whole on screen and 44 px square', async ({ browser }) => {
  const sizes = [
    { tag: 'phone', use: PHONE },
    { tag: 'short', use: { ...PHONE, viewport: { width: 360, height: 560 } } },
    { tag: 'landscape', use: MATEPAD_LANDSCAPE },
    { tag: 'portrait', use: MATEPAD_PORTRAIT },
  ] as const
  for (const s of sizes) {
    const context = await newChosenContext(browser, { ...s.use, locale: 'it-IT', baseURL: SERVED })
    try {
      const page = await context.newPage()
      await page.goto('/')
      await bootReady(page)
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expect(page.getByTestId('btn-new-career')).toHaveText('Nuova carriera')
      const vp = page.viewportSize()!
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(sideways, `${s.tag}: no sideways scroll`).toBeLessThanOrEqual(0)
      const key = page.getByTestId('btn-language')
      await expect(key.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'it')
      await expect(key).toHaveAttribute('aria-label', 'Lingua: Italiano')
      expect(((await key.textContent()) ?? '').trim(), `${s.tag}: the key is the flag alone`).toBe('')
      const box = (await key.boundingBox())!
      const footer = (await page.getByTestId('start-footer').boundingBox())!
      expect(box.x, `${s.tag}: key left on screen`).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width, `${s.tag}: key right on screen`).toBeLessThanOrEqual(vp.width + 0.5)
      expect(box.y, `${s.tag}: key top on screen`).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height, `${s.tag}: key bottom on screen`).toBeLessThanOrEqual(vp.height + 0.5)
      expect(box.height, `${s.tag}: key at least 44 px high`).toBeGreaterThanOrEqual(44)
      expect(box.width, `${s.tag}: key at least 44 px wide`).toBeGreaterThanOrEqual(44)
      expect(box.y, `${s.tag}: key in the footer`).toBeGreaterThanOrEqual(footer.y - 0.5)
      expect(box.y + box.height, `${s.tag}: key in the footer`).toBeLessThanOrEqual(footer.y + footer.height + 0.5)
    } finally {
      await context.close()
    }
  }
})

test('UI-3423: the intro speaks Italian on an Italian device at 360×780 and 1200×673, its first sentence and keys whole', async ({ browser }) => {
  const sizes = [{ tag: 'phone', use: PHONE }, { tag: 'tablet', use: MATEPAD_LANDSCAPE }] as const
  for (const s of sizes) {
    const context = await newChosenContext(browser, { ...s.use, locale: 'it-IT', reducedMotion: 'reduce', baseURL: SERVED })
    try {
      const page = await context.newPage()
      await page.goto('/')
      const intro = page.frameLocator('[data-testid="intro-frame"]')
      await expect(intro.getByTestId('screen-intro')).toBeVisible({ timeout: 60_000 })
      await expect(intro.locator('html')).toHaveAttribute('lang', 'it')
      await expect.poll(async () => ((await intro.locator('#ixText').textContent()) ?? '').replace(/\s+/g, ' ').trim(), { timeout: 30_000 }).toBe(FIRST_IT)
      await expect(intro.getByTestId('btn-intro-skip')).toHaveText('Salta ›')
      await expect(intro.getByTestId('btn-intro-skip')).toHaveAttribute('aria-label', 'Salta l’intro')
      await expect(intro.getByTestId('btn-sound')).toHaveAttribute('aria-label', 'Audio spento')
      await expect(intro.getByTestId('btn-sound')).toHaveAttribute('title', 'Audio')
      const fit = await intro.locator('#ixText').evaluate((el) => {
        const r = el.getBoundingClientRect()
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight, over: el.scrollWidth - el.clientWidth, cut: el.scrollHeight - el.clientHeight }
      })
      expect(fit.left, `${s.tag}: text left on screen`).toBeGreaterThanOrEqual(-0.5)
      expect(fit.right, `${s.tag}: text right on screen`).toBeLessThanOrEqual(fit.vw + 0.5)
      expect(fit.top, `${s.tag}: text top on screen`).toBeGreaterThanOrEqual(-0.5)
      expect(fit.bottom, `${s.tag}: text bottom on screen`).toBeLessThanOrEqual(fit.vh + 0.5)
      expect(fit.over, `${s.tag}: text not cut across`).toBeLessThanOrEqual(1)
      expect(fit.cut, `${s.tag}: text not cut down`).toBeLessThanOrEqual(1)
      await intro.getByTestId('btn-intro-skip').tap()
      await expect(intro.getByTestId('btn-intro-continue')).toHaveText('Continua')
      await expect(intro.getByTestId('btn-intro-continue')).toBeInViewport()
    } finally {
      await context.close()
    }
  }
})

test('UI-3424: a career’s first match followed in Italian shows the page’s keys, tabs, stats and commentary in Italian at 360×780 and 1200×673, with no sideways scroll', async ({ browser }) => {
  test.setTimeout(300_000)
  const context = await newChosenContext(browser, { ...PHONE, locale: 'it-IT', baseURL: SERVED })
  try {
    const page = await context.newPage()
    const saves = await seasonSaves()
    await resumeSave(page, saves.late)
    await homeSettled(page, 60_000)
    await watchMatchday(page)
    const frame = page.frameLocator('[data-testid="match-frame"]')
    await expect(frame.locator('#say')).not.toHaveText('', { timeout: 60_000 })
    const firstLine = ((await frame.locator('#say').textContent()) ?? '').trim()
    expect(firstLine).toMatch(/chiede il cambio|indossa la maglia da portiere|infortunio per|calcio d’inizio|Si parte|primo pallone/i)
    expect(firstLine).not.toMatch(/kicks off|Kick-off|under way|asks to come off|injury/i)
    // an injury can stop the match while the page is read, and its sheet covers the tabs: it is answered and the check goes on
    await page.addLocatorHandler(page.getByTestId('stop-sheet'), () => answerStop(page))
    const check = async (tag: string) => {
      await expect(frame.locator('#snd')).toHaveAttribute('title', 'Audio')
      await expect(frame.locator('#snd')).toHaveAttribute('aria-label', /Audio (acceso|spento)/)
      await expect(frame.locator('#namesT')).toHaveText(/^(Cloni|Leggende)$/)
      await expect(frame.getByTestId('tab-commentary')).toHaveText('Cronaca')
      await expect(frame.getByTestId('tab-stats')).toHaveText('Statistiche')
      await expect(frame.locator('#xiHead')).toHaveText('Formazioni e voti')
      await expect(frame.getByTestId('btn-match-end')).toHaveText('Vai a…')
      await expect(frame.locator('#stop')).toHaveText('Cambi')
      await expect(frame.locator('#zone')).toHaveText(/^(Nascondi zone|Mostra zone)$/)
      await expect(frame.locator('#full')).toHaveAttribute('title', 'Schermo intero')
      await expect(frame.locator('#play')).toHaveAttribute('aria-label', /^(Avvia|Pausa)$/)
      await expect(frame.locator('#prev')).toHaveText('−1 min')
      const sideways = await frame.locator('html').evaluate((el) => el.scrollWidth - el.clientWidth)
      expect(sideways, `${tag}: no sideways scroll in the match page`).toBeLessThanOrEqual(0)
      await frame.getByTestId('tab-stats').tap()
      await expect(frame.getByTestId('panel-stats')).toBeVisible()
      await expect(frame.getByTestId('btn-stats-all')).toHaveText('Tutte le statistiche')
      await expect(frame.locator('#statList')).toContainText('Possesso palla')
      await expect(frame.locator('#statList')).toContainText('Tiri')
      await frame.getByTestId('tab-commentary').tap()
      await expect(frame.getByTestId('tab-commentary')).toHaveAttribute('aria-selected', 'true')
    }
    await check('phone 360×780')
    await page.setViewportSize({ width: 1200, height: 673 })
    await page.waitForTimeout(500)
    await check('tablet 1200×673')
  } finally {
    await context.close()
  }
})

test('UI-3426: the intro flag key opens its menu, Italiano rewrites the scene in place, the choice holds into Start and on reload, and the keys fit at four sizes', async ({ browser }) => {
  test.setTimeout(240_000)
  const introFrame = (page: Page) => {
    const f = page.frames().find((x) => /\/intro-page(\.html)?$/.test(x.url()))
    if (!f) throw new Error('no intro frame')
    return f
  }
  const context = await newChosenContext(browser, { ...PHONE, locale: 'en-US', baseURL: SERVED })
  try {
    const page = await context.newPage()
    await page.goto('/')
    const intro = page.frameLocator('[data-testid="intro-frame"]')
    await expect(intro.getByTestId('screen-intro')).toBeVisible({ timeout: 60_000 })
    const key = intro.getByTestId('btn-intro-lang')
    await expect(key).toBeVisible()
    await expect(key.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'en')
    await expect(key).toHaveAttribute('aria-label', 'Language: English')
    await expect(key).toHaveAttribute('aria-haspopup', 'menu')
    await expect(key).toHaveAttribute('aria-expanded', 'false')
    const keyBox = (await key.boundingBox())!
    expect(keyBox.width, 'the intro flag key is 44 px wide').toBeGreaterThanOrEqual(44)
    expect(keyBox.height, 'the intro flag key is 44 px high').toBeGreaterThanOrEqual(44)
    const menu = intro.getByTestId('intro-lang-menu')
    await expect(menu).toBeHidden()
    // a tap opens the menu upward, the current row focused
    await key.tap()
    await expect(menu).toBeVisible()
    await expect(menu).toHaveAttribute('role', 'menu')
    await expect(key).toHaveAttribute('aria-expanded', 'true')
    const enRow = menu.getByTestId('btn-intro-lang-en'), itRow = menu.getByTestId('btn-intro-lang-it')
    await expect(enRow).toHaveAttribute('role', 'menuitemradio')
    await expect(enRow).toHaveAttribute('aria-checked', 'true')
    await expect(enRow).toBeFocused()
    await expect(itRow).toHaveAttribute('aria-checked', 'false')
    await expect(enRow.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'en')
    await expect(itRow.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'it')
    await expect(enRow).toContainText('English')
    await expect(itRow).toContainText('Italiano')
    await expect(itRow).toHaveAttribute('lang', 'it')
    for (const r of await menu.getByRole('menuitemradio').all()) expect((await r.boundingBox())!.height, 'a language row is 44 px high').toBeGreaterThanOrEqual(44)
    const menuBox = (await menu.boundingBox())!
    expect(menuBox.y + menuBox.height, 'the menu opens upward').toBeLessThanOrEqual(keyBox.y + 0.5)
    // a tap outside closes it and never advances the scene
    await intro.locator('#ixStage').tap({ position: { x: 180, y: 80 } })
    await expect(menu).toBeHidden()
    await expect(key).toHaveAttribute('aria-expanded', 'false')
    await expect(intro.getByTestId('screen-intro')).toHaveAttribute('data-scene', '0')
    // Escape closes it, does not skip, and gives the focus back to the key
    await key.tap()
    await expect(menu).toBeVisible()
    await expect(enRow).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(intro.getByTestId('screen-intro')).toHaveAttribute('data-scene', '0')
    await expect(key).toBeFocused()
    // Enter opens it and focuses the current row; Escape closes it again
    await page.keyboard.press('Enter')
    await expect(menu).toBeVisible()
    await expect(enRow).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(key).toBeFocused()
    // no reload while the language changes
    await page.evaluate(() => { (window as unknown as { __g340: number }).__g340 = 1 })
    // tap Italiano: same scene, text rewritten in Italian, page in Italian, fr-lang kept
    await key.tap()
    await itRow.tap()
    await expect(menu).toBeHidden()
    await expect.poll(() => introFrame(page).evaluate(() => document.documentElement.lang)).toBe('it')
    await expect(key.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'it')
    await expect(key).toHaveAttribute('aria-label', 'Lingua: Italiano')
    await expect(intro.getByTestId('screen-intro')).toHaveAttribute('data-scene', '0')
    await expect.poll(async () => ((await intro.locator('#ixText').textContent()) ?? '').replace(/\s+/g, ' ').trim()).toBe(FIRST_IT)
    await expect(intro.getByTestId('btn-intro-skip')).toHaveText('Salta ›')
    await expect(intro.getByTestId('btn-intro-skip')).toHaveAttribute('aria-label', 'Salta l’intro')
    await expect(intro.getByTestId('btn-sound')).toHaveAttribute('aria-label', 'Audio spento')
    await expect(intro.getByTestId('btn-sound')).toHaveAttribute('title', 'Audio')
    expect(await page.evaluate(() => localStorage.getItem('fr-lang'))).toBe('it')
    expect(await page.evaluate(() => (window as unknown as { __g340: number }).__g340)).toBe(1)
    // the language in force does nothing
    await key.tap()
    await expect(itRow).toHaveAttribute('aria-checked', 'true')
    await expect(itRow).toBeFocused()
    await itRow.tap()
    await expect(menu).toBeHidden()
    await expect(intro.getByTestId('screen-intro')).toHaveAttribute('data-scene', '0')
    await expect(key).toHaveAttribute('aria-label', 'Lingua: Italiano')
    // the title keeps the flag, clear of Continue, and Continue opens Start in Italian
    await intro.getByTestId('btn-intro-skip').tap()
    await expect(intro.getByTestId('screen-intro')).toHaveAttribute('data-scene', '6')
    await expect(intro.getByTestId('btn-intro-skip')).toBeHidden()
    await expect(key).toBeVisible()
    await expect(intro.getByTestId('btn-intro-continue')).toHaveText('Continua')
    expect(overlaps((await key.boundingBox())!, (await intro.getByTestId('btn-intro-continue').boundingBox())!), 'the flag clears Continue').toBe(false)
    await intro.getByTestId('btn-intro-continue').tap()
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await expect(page.getByTestId('btn-new-career')).toHaveText('Nuova carriera')
    await expect(page.getByTestId('btn-language').locator('svg[data-lang]')).toHaveAttribute('data-lang', 'it')
    await expect(page.getByTestId('btn-language')).toHaveAttribute('aria-label', 'Lingua: Italiano')
    // a reload keeps Italian; Tab reaches the flag key, Enter opens the menu on Italiano, Shift+Tab reaches English and Space chooses it
    await page.reload()
    const intro2 = page.frameLocator('[data-testid="intro-frame"]')
    await expect(intro2.getByTestId('screen-intro')).toBeVisible({ timeout: 60_000 })
    await expect(intro2.locator('html')).toHaveAttribute('lang', 'it')
    const key2 = intro2.getByTestId('btn-intro-lang')
    await expect(key2.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'it')
    await expect(key2).toHaveAttribute('aria-label', 'Lingua: Italiano')
    await expect(intro2.getByTestId('btn-intro-skip')).toHaveText('Salta ›')
    await expect.poll(() => introFrame(page).evaluate(() => document.hasFocus())).toBe(true)
    let reached = false
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab')
      if (await introFrame(page).evaluate(() => document.activeElement?.getAttribute('data-testid')) === 'btn-intro-lang') { reached = true; break }
    }
    expect(reached, 'the language key is reachable with Tab').toBe(true)
    await page.keyboard.press('Enter')
    const menu2 = intro2.getByTestId('intro-lang-menu')
    await expect(menu2).toBeVisible()
    await expect(menu2.getByTestId('btn-intro-lang-it')).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(menu2.getByTestId('btn-intro-lang-en')).toBeFocused()
    await page.keyboard.press('Space')
    await expect(menu2).toBeHidden()
    await expect(key2.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'en')
    await expect(key2).toHaveAttribute('aria-label', 'Language: English')
    await expect(intro2.getByTestId('screen-intro')).toHaveAttribute('data-scene', '0')
    await expect.poll(async () => ((await intro2.locator('#ixText').textContent()) ?? '').replace(/\s+/g, ' ').trim()).toBe(FIRST_EN)
    await expect(key2).toBeFocused()
    expect(await page.evaluate(() => localStorage.getItem('fr-lang'))).toBe('en')
    await intro2.getByTestId('btn-intro-skip').tap()
    await expect(intro2.getByTestId('btn-intro-continue')).toHaveText('Continue')
    await intro2.getByTestId('btn-intro-continue').tap()
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await expect(page.getByTestId('btn-new-career')).toHaveText('New career')
  } finally {
    await context.close()
  }
  // the four sizes: the flag key, Skip, the text and Continue lie inside the screen and never overlap
  for (const [tag, use] of [['360×560', { ...PHONE, viewport: { width: 360, height: 560 } }], ['360×780', PHONE], ['789×1084', MATEPAD_PORTRAIT], ['1200×673', MATEPAD_LANDSCAPE]] as const) {
    const ctx = await newChosenContext(browser, { ...use, locale: 'en-US', reducedMotion: 'reduce', baseURL: SERVED })
    try {
      const page = await ctx.newPage()
      const vp = page.viewportSize()!
      await page.goto('/')
      const intro = page.frameLocator('[data-testid="intro-frame"]')
      await expect(intro.getByTestId('screen-intro')).toBeVisible({ timeout: 60_000 })
      await expect.poll(async () => ((await intro.locator('#ixText').textContent()) ?? '').trim().length).toBeGreaterThan(0)
      const key = intro.getByTestId('btn-intro-lang'), skip = intro.getByTestId('btn-intro-skip'), text = intro.locator('#ixText')
      const keyBox = (await key.boundingBox())!, skipBox = (await skip.boundingBox())!, textBox = (await text.boundingBox())!
      for (const [name, b] of [['the flag key', keyBox], ['Skip', skipBox], ['the text', textBox]] as const) expect(inside(b, vp), `${tag}: ${name} inside the screen`).toBe(true)
      expect(overlaps(keyBox, skipBox), `${tag}: the flag key clears Skip`).toBe(false)
      expect(vp.width - keyBox.x - keyBox.width, `${tag}: the flag key at the bottom right`).toBeLessThanOrEqual(8.5)
      expect(vp.height - keyBox.y - keyBox.height, `${tag}: the flag key at the page's bottom`).toBeLessThanOrEqual(8.5)
      expect(keyBox.y, `${tag}: the flag key under the text`).toBeGreaterThanOrEqual(textBox.y + textBox.height - 0.5)
      expect(overlaps(keyBox, textBox), `${tag}: the flag key clears the text`).toBe(false)
      expect(overlaps(skipBox, textBox), `${tag}: Skip clears the text`).toBe(false)
      expect(keyBox.width, `${tag}: the flag key is 44 px wide`).toBeGreaterThanOrEqual(44)
      expect(keyBox.height, `${tag}: the flag key is 44 px high`).toBeGreaterThanOrEqual(44)
      await key.tap()
      const menu = intro.getByTestId('intro-lang-menu')
      await expect(menu).toBeVisible()
      expect(inside((await menu.boundingBox())!, vp), `${tag}: the menu inside the screen`).toBe(true)
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await skip.tap()
      await expect(intro.getByTestId('btn-intro-continue')).toBeVisible()
      const titleKey = (await key.boundingBox())!, cont = (await intro.getByTestId('btn-intro-continue').boundingBox())!
      expect(inside(titleKey, vp), `${tag}: the flag key on the title inside the screen`).toBe(true)
      expect(inside(cont, vp), `${tag}: Continue inside the screen`).toBe(true)
      expect(overlaps(titleKey, cont), `${tag}: the flag key clears Continue`).toBe(false)
    } finally {
      await ctx.close()
    }
  }
})

test('UI-3427: Home of a saved career shows the flag at the end of the page, Italiano turns Home into Italian, and a reload keeps it', async ({ browser }) => {
  test.setTimeout(300_000)
  const context = await newChosenContext(browser, { ...PHONE, locale: 'en-US', baseURL: SERVED })
  try {
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const saves = await seasonSaves()
    await resumeSave(page, saves.late)
    await homeSettled(page, 60_000)
    const checkHome = async (tag: string) => {
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const wrap = page.getByTestId('home-language')
      await expect(wrap).toBeVisible()
      const key = wrap.getByTestId('btn-language')
      await key.scrollIntoViewIfNeeded()
      await expect(key).toBeVisible()
      const vp = page.viewportSize()!
      const keyBox = (await key.boundingBox())!, wrapBox = (await wrap.boundingBox())!
      expect(inside(keyBox, vp), `${tag}: the flag key inside the screen`).toBe(true)
      expect(keyBox.width, `${tag}: the flag key 44 px wide`).toBeGreaterThanOrEqual(44)
      expect(keyBox.height, `${tag}: the flag key 44 px high`).toBeGreaterThanOrEqual(44)
      const flagBox = (await key.locator('svg').boundingBox())!
      expect(Math.abs(flagBox.x + flagBox.width - wrapBox.x - wrapBox.width), `${tag}: the flag at the right`).toBeLessThanOrEqual(1.5)
      expect(await wrap.evaluate((el) => el.closest('.panel')), `${tag}: the flag key not in a panel`).toBeNull()
      expect(await wrap.evaluate((el) => el.previousElementSibling?.classList.contains('grid')), `${tag}: the flag key after the page's content`).toBe(true)
      expect(overlaps(keyBox, (await page.getByTestId('tab-home').boundingBox())!), `${tag}: the flag key clears the tabs`).toBe(false)
    }
    await checkHome('phone 360×780')
    const key = page.getByTestId('home-language').getByTestId('btn-language')
    await expect(key.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'en')
    await expect(key).toHaveAttribute('aria-label', 'Language: English')
    await key.tap()
    const sheet = page.getByTestId('dialog-language')
    await expect(sheet).toBeVisible()
    await expect(sheet.getByTestId('btn-lang-it').locator('svg[data-lang]')).toHaveAttribute('data-lang', 'it')
    await expect(sheet.getByTestId('btn-lang-it')).toContainText('Italiano')
    await sheet.getByTestId('btn-lang-it').tap()
    await expect(sheet).toHaveCount(0)
    await expect(page.locator('html[data-names-morph]')).toHaveCount(0, { timeout: 10_000 })
    await expect(page.getByTestId('tab-squad')).toHaveText('Rosa')
    await expect(page.getByTestId('btn-open-almanac')).toHaveText('Almanacco')
    await expect(key.locator('svg[data-lang]')).toHaveAttribute('data-lang', 'it')
    await expect(key).toHaveAttribute('aria-label', 'Lingua: Italiano')
    expect(await page.evaluate(() => localStorage.getItem('fr-lang'))).toBe('it')
    await page.setViewportSize({ width: 1200, height: 673 })
    await page.waitForTimeout(300)
    await checkHome('tablet 1200×673')
    // a reload keeps Italian on Start and on the resumed Home
    await page.reload()
    await bootReady(page)
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await expect(page.getByTestId('btn-new-career')).toHaveText('Nuova carriera')
    await page.getByTestId(`btn-resume-${saves.late.careerId}`).tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    await homeSettled(page, 60_000)
    if (await page.getByTestId('btn-resumed-close').isVisible().catch(() => false)) await page.getByTestId('btn-resumed-close').tap()
    await expect(page.getByTestId('tab-squad')).toHaveText('Rosa')
    await expect(page.getByTestId('btn-open-almanac')).toHaveText('Almanacco')
    await checkHome('reloaded tablet 1200×673')
    await expect(page.getByTestId('home-language').getByTestId('btn-language').locator('svg[data-lang]')).toHaveAttribute('data-lang', 'it')
    await expect(page.getByTestId('home-language').getByTestId('btn-language')).toHaveAttribute('aria-label', 'Lingua: Italiano')
    expect(errors, 'no page errors').toEqual([])
  } finally {
    await context.close()
  }
})

for (const [locale, lang] of [['es-ES', 'es'], ['pt-BR', 'pt'], ['fr-FR', 'fr'], ['de-DE', 'de'], ['tr-TR', 'tr'], ['pl-PL', 'pl'], ['nl-NL', 'nl']] as const) {
  test(`UI-3433: ${lang} opens the intro and Start at 360×780, with the Skip and Continue keys and the footer links whole`, async ({ browser }) => {
    const context = await newChosenContext(browser, { ...PHONE, locale, reducedMotion: 'reduce', baseURL: SERVED })
    try {
      const page = await context.newPage()
      const vp = page.viewportSize()!
      await page.goto('/')
      const intro = page.frameLocator('[data-testid="intro-frame"]')
      await expect(intro.getByTestId('screen-intro')).toBeVisible({ timeout: 60_000 })
      await expect(intro.locator('html')).toHaveAttribute('lang', lang)
      await expect.poll(async () => ((await intro.locator('#ixText').textContent()) ?? '').replace(/\s+/g, ' ').trim().length, { timeout: 30_000 }).toBeGreaterThan(0)
      const skip = intro.getByTestId('btn-intro-skip')
      await expect(skip).toHaveText(SKIP[lang])
      for (const [name, box] of [['Skip', await skip.boundingBox()], ['the text', await intro.locator('#ixText').boundingBox()]] as const) {
        expect(box, `${lang}: ${name} has a box`).not.toBeNull()
        expect(inside(box!, vp), `${lang}: ${name} inside the screen`).toBe(true)
      }
      await skip.tap()
      const cont = intro.getByTestId('btn-intro-continue')
      await expect(cont).toHaveText(CONTINUE[lang])
      const contBox = (await cont.boundingBox())!
      expect(inside(contBox, vp), `${lang}: Continue inside the screen`).toBe(true)
      await cont.tap()
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(page.getByTestId('btn-language').locator('svg[data-lang]')).toHaveAttribute('data-lang', lang)
      await expect(page.getByTestId('btn-new-career')).toHaveText(CATALOGUES[lang]['start.new-career']!)
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(sideways, `${lang}: no sideways scroll`).toBeLessThanOrEqual(0)
      const ids = ['link-privacy', 'link-cookies', 'link-licences', 'btn-privacy-settings']
      const boxes: { x: number; y: number; width: number; height: number }[] = []
      for (const id of ids) {
        const link = page.getByTestId(id)
        boxes.push((await link.boundingBox())!)
        const cut = await link.evaluate((el) => el.scrollWidth - el.clientWidth)
        expect(cut, `${lang}: ${id} label not cut`).toBeLessThanOrEqual(1)
      }
      for (let i = 1; i < boxes.length; i++) expect(Math.abs(boxes[i]!.y - boxes[0]!.y), `${lang}: ${ids[i]} same top`).toBeLessThanOrEqual(1)
    } finally {
      await context.close()
    }
  })
}
