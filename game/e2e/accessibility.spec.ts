// G374's accessibility measure: axe-core and the voice-control checks on every screen at the phone and the MatePad in landscape.
// Each screen appends one JSON line to A11Y_OUT when it is set; the spec fails only when a screen cannot be reached, never because
// of what the audit finds.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Browser, type Page } from '@playwright/test'

import { auditScreen, controlNames, type AuditResult } from './a11y.ts'
import { heldSaves } from './boards-saves.ts'
import { newChosenContext } from './context.ts'
import { de } from '../src/i18n/de.ts'
import { en } from '../src/i18n/en.ts'
import { es } from '../src/i18n/es.ts'
import { fr } from '../src/i18n/fr.ts'
import { it } from '../src/i18n/it.ts'
import { nl } from '../src/i18n/nl.ts'
import { pl } from '../src/i18n/pl.ts'
import { pt } from '../src/i18n/pt.ts'
import { t } from '../src/i18n/t.ts'
import { tr } from '../src/i18n/tr.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import {
  answerDecisions, answerStop, bootReady, closeFilters, closeMoments, fillFee, goKey, homeAfter, homeOnSeed, homeSettled, lineupAutoPick, nextWindowDay, offlineGitHub,
  openFilters, openOwnSquad, passIntro, playMatchday, resumeSave, simulate, simulateToMatchday, toTransfer,
} from './flow.ts'
import { seasonSaves } from './season-saves.ts'

const OUT = process.env.A11Y_OUT
if (OUT) fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true })

/** Screens that intentionally show the game's own title and leave the focus where the app or its frame put it. */
const TITLE_AND_FOCUS_EXCEPTIONS = new Set(['start', 'intro', 'language-dialog', 'consent-notice'])

/**
 * Audit one screen, append its JSON line, and fail softly (so every screen of a long flow is still measured) with the first five
 * faults. A frame that is gone or navigating throws in auditScreen instead of being read as a clean screen.
 */
async function audit(page: Page, screen: string): Promise<AuditResult> {
  const result = await auditScreen(page, screen)
  if (OUT) fs.appendFileSync(OUT, `${JSON.stringify(result)}\n`)
  const faults: string[] = []
  const count = (name: string, items: readonly unknown[]) => { if (items.length > 0) faults.push(`${name}: ${items.length}`) }
  count('axe violations', result.violations)
  count('label mismatch', result.labelMismatch)
  count('unnamed controls', result.unnamed.controls)
  count('pointer-only rows', result.unnamed.pointerOnly)
  count('small targets', result.smallTargets)
  if (!TITLE_AND_FOCUS_EXCEPTIONS.has(screen)) {
    if (!result.title || result.title === 'Football Reborn') faults.push(`title: ${result.title || '(empty)'}`)
    if (result.focus === null || result.focus === 'body' || result.focus.endsWith('>>> body')) faults.push(`focus: ${result.focus ?? '(none)'}`)
  }
  expect.soft(faults, `${screen}: ${faults.slice(0, 5).join('; ')}`).toEqual([])
  return result
}

const LANGUAGE_CASES = [
  { lang: 'it', locale: 'it-IT', table: it },
  { lang: 'es', locale: 'es-ES', table: es },
  { lang: 'pt', locale: 'pt-PT', table: pt },
  { lang: 'fr', locale: 'fr-FR', table: fr },
  { lang: 'de', locale: 'de-DE', table: de },
  { lang: 'tr', locale: 'tr-TR', table: tr },
  { lang: 'pl', locale: 'pl-PL', table: pl },
  { lang: 'nl', locale: 'nl-NL', table: nl },
] as const

type LanguageCase = (typeof LANGUAGE_CASES)[number]
type EnglishMatcher = { key: string; value: string; exact?: string; pattern?: RegExp }
type TextMatcher = { exact?: string; pattern?: RegExp }
type TextMatchers = { exact: Set<string>; patterns: RegExp[]; values: { value: string; matcher: TextMatcher }[] }
const folded = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const longestWord = (s: string) => Math.max(0, ...(s.match(/\p{L}+/gu) ?? []).map((w) => w.length))
/** A text's matcher: exact, or a placeholder pattern only when the template has a word long enough to be a real label. */
function textMatcher(value: string): TextMatcher | null {
  const norm = folded(value)
  if (!/[\p{L}]/u.test(norm)) return null
  if (/\{[^}]+\}/.test(norm)) {
    if (longestWord(norm) < 3) return null
    const parts = norm.split(/\{[^}]+\}/).map(escapeRe)
    return { pattern: new RegExp(`^${parts.join('.+')}$`) }
  }
  return { exact: norm }
}
const matchesText = (matcher: TextMatcher, norm: string): boolean => (matcher.exact !== undefined ? norm === matcher.exact : matcher.pattern!.test(norm))
function textMatchers(values: string[]): TextMatchers {
  const out: TextMatchers = { exact: new Set(), patterns: [], values: [] }
  for (const value of values) {
    const matcher = textMatcher(value)
    if (!matcher) continue
    out.values.push({ value, matcher })
    if (matcher.exact !== undefined) out.exact.add(matcher.exact)
    else out.patterns.push(matcher.pattern!)
  }
  return out
}
const matchesAny = (set: TextMatchers, norm: string): boolean => set.exact.has(norm) || set.patterns.some((p) => p.test(norm))
/** Every English text a table translates differently, exact or with its placeholders as a pattern. */
function englishMatchers(table: Partial<Record<string, string>>): EnglishMatcher[] {
  const out: EnglishMatcher[] = []
  for (const [key, value] of Object.entries(en)) {
    if (typeof value !== 'string' || table[key as keyof typeof table] === value) continue
    const matcher = textMatcher(value)
    if (!matcher) continue
    out.push({ key, value, ...matcher })
  }
  return out
}
const ENGLISH_BY_LANG = new Map(LANGUAGE_CASES.map((c) => [c.lang, englishMatchers(c.table)]))
// words the target keeps unchanged from English (Home, in Italian) are its own text, not a missing translation
const TARGET_BY_LANG = new Map(LANGUAGE_CASES.map((c) => [c.lang, textMatchers(Object.entries(c.table).filter(([key, value]) => typeof value === 'string' && en[key as keyof typeof en] === value).map(([, value]) => value as string))]))

/** A control whose accessible name is still an English text of en.ts at a language that translates it differently. */
async function expectOwnLanguage(page: Page, screen: string, langCase: LanguageCase): Promise<void> {
  const names = await controlNames(page)
  const matchers = ENGLISH_BY_LANG.get(langCase.lang) ?? []
  const target = TARGET_BY_LANG.get(langCase.lang)
  const faults: { screen: string; selector: string; name: string; english: string }[] = []
  for (const { name, selector } of names) {
    const norm = folded(name)
    // a word the target language keeps (Home, in Italian) is its own text, even when another English key spells it differently
    if (target && matchesAny(target, norm)) continue
    for (const m of matchers) {
      if (matchesText(m, norm)) {
        faults.push({ screen, selector, name, english: m.value })
        break
      }
    }
  }
  expect.soft(faults.slice(0, 8), `${langCase.lang} ${screen}: English control names: ${faults.slice(0, 8).map((f) => `${f.selector} "${f.name}" (${f.english})`).join('; ')}`).toEqual([])
}

async function backHome(page: Page): Promise<void> {
  await page.getByTestId('tab-home').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
}

/** The first affordable club clone in the Market's Search with an Offer key, drawing more rows when needed. */
async function affordableOffer(page: Page, byKeyboard = false): Promise<{ id: number; value: number }> {
  const budget = Number(await page.getByTestId('market-budget').getAttribute('data-k'))
  const rows = page.locator('[data-testid="market-list"] > li')
  const more = page.getByTestId('btn-market-more')
  const pick = () => rows.evaluateAll((lis, cap) => {
    for (const li of lis) {
      const row = li.querySelector<HTMLElement>('[data-testid^="row-clone-"]')
      if (!row || !li.querySelector('[data-testid="row-club"]')) continue
      const id = Number(row.getAttribute('data-testid')!.replace('row-clone-', ''))
      const value = Number(row.getAttribute('data-value'))
      const key = li.querySelector<HTMLElement>(`[data-testid="btn-market-offer-${id}"]`)
      if (value <= cap && key && key.offsetParent !== null) return { id, value }
    }
    return null
  }, budget * 0.9)
  let target = await pick()
  for (let n = 0; n < 15 && !target && await more.isVisible(); n++) {
    const before = await rows.count()
    if (byKeyboard) {
      await tabTo(page, 'btn-market-more', { label: 'market more' })
      await pressEnter(page)
    } else await more.tap()
    await expect.poll(async () => rows.count(), { timeout: 10_000 }).toBeGreaterThan(before)
    target = await pick()
  }
  expect(target, 'an affordable club clone with an Offer key').not.toBeNull()
  return target!
}

async function openCupSection(page: Page, section: 'national' | 'international'): Promise<void> {
  const tab = page.getByTestId(`tab-section-${section}`)
  if (await tab.isVisible().catch(() => false)) {
    await tab.tap()
  } else {
    await page.getByTestId('comp-select').tap()
    const sheet = page.getByTestId('comp-sheet')
    await expect(sheet).toBeVisible()
    await audit(page, 'competition-sheet')
    const pick = sheet.locator(`[data-testid^="pick-cup-"][data-section="${section}"]`).first()
    await expect(pick).toBeVisible({ timeout: 30_000 })
    await pick.tap()
    await expect(sheet).toBeHidden()
  }
  await expect(page.getByTestId('league-cups').or(page.getByTestId('cups-none'))).toBeVisible({ timeout: 60_000 })
  await audit(page, `league-${section}-cup`)
  if (!(await page.getByTestId('league-cups').isVisible().catch(() => false))) return
  for (const pane of ['table', 'fixtures', 'scorers']) {
    const key = page.getByTestId(`tab-cup-${pane}`)
    if (await key.isVisible().catch(() => false)) {
      await key.tap()
      await audit(page, `league-${section}-cup-${pane}`)
    }
  }
  const report = page.getByTestId('league-cups').getByTestId('btn-open-report').first()
  if (await report.isVisible().catch(() => false)) {
    await report.tap()
    await expect(page.getByTestId('screen-played-match')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('report-label')).toBeVisible({ timeout: 60_000 })
    await audit(page, 'played-match')
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
  }
}

async function prepareMatchday(page: Page): Promise<void> {
  await homeSettled(page, 120_000)
  for (let n = 0; n < 30 && !(await goKey(page, 'play-matchday').isVisible()); n++) {
    await nextWindowDay(page)
    await homeSettled(page, 120_000)
  }
  if (await goKey(page, 'play-matchday').getAttribute('data-hold') === 'lineup') {
    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    await lineupAutoPick(page)
    await page.getByTestId('tab-home').tap()
  }
  await expect(goKey(page, 'play-matchday')).toHaveAttribute('data-hold', '')
}

async function closeSackingSheet(page: Page): Promise<void> {
  const sheet = page.getByTestId('sacking-sheet')
  await expect(sheet).toBeVisible({ timeout: 60_000 })
  await sheet.getByTestId('btn-sacking-close').tap()
  await expect(sheet).toHaveCount(0)
  if (await page.getByTestId('btn-resumed-close').isVisible().catch(() => false)) await page.getByTestId('btn-resumed-close').tap()
}

interface ActiveInfo {
  skip: boolean
  testid: string | null
  id: string | null
  tag: string
  text: string
  inViewport: boolean
  box: string
  underFoot: boolean
  visual: boolean
  data: { formation: string | null; action: string | null; hold: string | null; pressed: string | null; role: string | null }
}

/** The focused element, inside a same-origin frame when the frame holds it, with what the keyboard checks need. */
async function activeInfo(page: Page): Promise<ActiveInfo | null> {
  return page.evaluate(() => {
    const none = (tag: string): ActiveInfo => ({ skip: true, testid: null, id: null, tag, text: '', inViewport: true, box: '', underFoot: false, visual: false, data: { formation: null, action: null, hold: null, pressed: null, role: null } })
    const top = document.activeElement as HTMLElement | null
    if (!top) return null
    let el: HTMLElement = top
    let offsetX = 0
    let offsetY = 0
    if (top.tagName === 'IFRAME') {
      const frame = top as HTMLIFrameElement
      const inner = frame.contentDocument?.activeElement as HTMLElement | null
      if (!inner || inner === frame.contentDocument?.body || inner === frame.contentDocument?.documentElement) return none('iframe')
      el = inner
      const fr = frame.getBoundingClientRect()
      offsetX = fr.left
      offsetY = fr.top
    }
    if (el === document.body || el === document.documentElement) return none('body')
    const rect = el.getBoundingClientRect()
    const r = { left: rect.left + offsetX, top: rect.top + offsetY, right: rect.right + offsetX, bottom: rect.bottom + offsetY }
    const inViewport = r.left >= -0.5 && r.top >= -0.5 && r.right <= window.innerWidth + 0.5 && r.bottom <= window.innerHeight + 0.5
    const feet = [...document.querySelectorAll<HTMLElement>('[data-screen-foot], .sheet-foot')].filter((foot) => {
      if (foot.closest('[hidden], [inert], [aria-hidden="true"]')) return false
      const fr = foot.getBoundingClientRect()
      const cs = getComputedStyle(foot)
      return fr.width > 0 && fr.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'
    })
    let underFoot = false
    if (!el.closest('[data-screen-foot], .sheet-foot')) {
      for (const foot of feet) {
        const fr = foot.getBoundingClientRect()
        if (r.left < fr.right && r.right > fr.left && r.top < fr.bottom && r.bottom > fr.top) { underFoot = true; break }
      }
    }
    const props = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color', 'outline-style', 'outline-width', 'outline-offset', 'box-shadow', 'text-decoration-color', 'content']
    const pseudoProps = [...props, 'inset', 'left', 'right', 'top', 'bottom', 'width', 'height', 'visibility', 'transform', 'opacity']
    const differs = (a: CSSStyleDeclaration, b: CSSStyleDeclaration, names: string[]) => names.some((name) => a.getPropertyValue(name) !== b.getPropertyValue(name))
    let visual = false
    try {
      const clone = el.cloneNode(true) as HTMLElement
      clone.removeAttribute('id')
      clone.removeAttribute('data-testid')
      clone.setAttribute('tabindex', '-1')
      clone.setAttribute('aria-hidden', 'true')
      clone.style.pointerEvents = 'none'
      el.parentElement?.appendChild(clone)
      visual = differs(getComputedStyle(el), getComputedStyle(clone), props)
        || differs(getComputedStyle(el, '::before'), getComputedStyle(clone, '::before'), pseudoProps)
        || differs(getComputedStyle(el, '::after'), getComputedStyle(clone, '::after'), pseudoProps)
      clone.remove()
    } catch { visual = false }
    visual = visual && el.matches(':focus-visible')
    return {
      skip: false,
      testid: el.getAttribute('data-testid'),
      id: el.id || null,
      tag: el.tagName.toLowerCase(),
      text: ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
      inViewport,
      box: `${Math.round(r.left)},${Math.round(r.top)}–${Math.round(r.right)},${Math.round(r.bottom)} of ${innerWidth}×${innerHeight}`,
      underFoot,
      visual,
      data: {
        formation: el.getAttribute('data-formation'),
        action: el.getAttribute('data-action'),
        hold: el.getAttribute('data-hold'),
        pressed: el.getAttribute('aria-pressed'),
        role: el.getAttribute('role'),
      },
    }
  })
}

function focusFaults(info: ActiveInfo): string[] {
  const out: string[] = []
  if (!info.inViewport) out.push(`outside the viewport (${info.box})`)
  if (info.underFoot) out.push('under the sticky foot')
  if (!info.visual) out.push('no visible focus mark')
  return out
}

/** Tab (or Shift+Tab) until the target test id or id, checking every stop the keyboard lands on. */
async function tabTo(page: Page, target: string | ((info: ActiveInfo) => boolean), opts: { shift?: boolean; max?: number; label?: string } = {}): Promise<ActiveInfo> {
  const max = opts.max ?? 150
  for (let n = 1; n <= max; n++) {
    await page.keyboard.press(opts.shift ? 'Shift+Tab' : 'Tab')
    let info = await activeInfo(page)
    if (info && !info.skip) {
      let faults = focusFaults(info)
      if (faults.length) { // rows drawn after the focus landed move it: the same stop, reached again on the page once it is drawn
        await page.waitForTimeout(300)
        await page.keyboard.press(opts.shift ? 'Tab' : 'Shift+Tab')
        await page.keyboard.press(opts.shift ? 'Shift+Tab' : 'Tab')
        info = await activeInfo(page) ?? info
        faults = info.skip ? [] : focusFaults(info)
      }
      expect.soft(faults, `${opts.label ?? 'keyboard'} stop ${n}: ${info.tag} ${info.testid ?? info.id ?? ''} "${info.text}": ${faults.join(', ')}`).toEqual([])
    }
    if (!info) continue
    if (typeof target === 'string' ? info.testid === target || info.id === target : target(info)) return info
  }
  throw new Error(`${opts.label ?? 'Tab'} did not reach ${typeof target === 'string' ? target : 'the target'} in ${max} presses`)
}

async function pressEnter(page: Page): Promise<void> {
  await page.keyboard.press('Enter')
}

async function keyboardAnswerDecisions(page: Page): Promise<void> {
  const selector = '[data-testid^="btn-walk-away-"], [data-testid^="btn-decline-all-"], [data-testid="btn-auto-sign"]'
  for (let n = 0; n < 30; n++) {
    const out = page.locator(selector).first()
    if (!(await out.isVisible().catch(() => false))) return
    const id = await out.getAttribute('data-testid')
    if (!id) return
    await tabTo(page, id, { label: 'decision' })
    await pressEnter(page)
    await expect(page.getByTestId(id)).toHaveCount(0, { timeout: 15_000 })
  }
}

/** The keyboard-only way to the next match: answer decisions, pass window days, and open the pre-match. */
async function keyboardToNextMatch(page: Page): Promise<string> {
  for (let n = 0; n < 40; n++) {
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await keyboardAnswerDecisions(page)
    const tab = page.getByTestId('tab-continue')
    await expect(tab).toBeEnabled({ timeout: 60_000 })
    const action = (await tab.getAttribute('data-action')) ?? ''
    if (action === 'play-matchday' || action === 'play-friendly' || action === 'play-cup-day') {
      await tabTo(page, 'tab-continue', { label: 'continue to match' })
      await pressEnter(page)
      return action
    }
    if (action === 'advance-window-day') {
      const before = (await page.getByTestId('home-phase').textContent()) ?? ''
      await tabTo(page, 'tab-continue', { label: 'advance window day' })
      await pressEnter(page)
      await expect.poll(async () => (await page.getByTestId('home-phase').textContent()) ?? '', { timeout: 60_000 }).not.toBe(before)
      await expect(tab).toBeEnabled({ timeout: 60_000 })
      continue
    }
    throw new Error(`the keyboard reached a continue tab it cannot pass: ${action}`)
  }
  throw new Error('the keyboard did not reach a match in 40 steps')
}

/** Doubles every element's computed text size (a 200% text setting), resetting a previous application first. */
async function doubleText(page: Page): Promise<void> {
  for (const frame of page.frames()) {
    let sameOrigin = false
    try { sameOrigin = new URL(frame.url()).origin === new URL(page.url()).origin } catch { sameOrigin = false }
    if (!sameOrigin) continue
    await frame.evaluate(() => {
      for (const el of document.querySelectorAll<HTMLElement>('[data-text200]')) {
        el.style.removeProperty('font-size')
        el.style.removeProperty('line-height')
        el.removeAttribute('data-text200')
      }
      const skip = new Set(['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'HEAD', 'NOSCRIPT', 'BASE'])
      const snaps = [...document.querySelectorAll<HTMLElement>('*')].filter((el) => !skip.has(el.tagName)).map((el) => {
        const cs = getComputedStyle(el)
        return { el, size: parseFloat(cs.fontSize), line: parseFloat(cs.lineHeight), lineRaw: cs.lineHeight }
      })
      for (const { el, size, line, lineRaw } of snaps) {
        if (Number.isFinite(size) && size > 0) el.style.setProperty('font-size', `${size * 2}px`, 'important')
        if (lineRaw !== 'normal' && Number.isFinite(line) && line > 0) el.style.setProperty('line-height', `${line * 2}px`, 'important')
        el.setAttribute('data-text200', '1')
      }
    })
  }
}

/** No horizontal scroll and no control cut off at the page's current text size, in every visible same-origin frame. */
async function layoutFaults(page: Page): Promise<string[]> {
  const out: string[] = []
  for (const frame of page.frames()) {
    let visible = false
    try {
      const handle = await frame.frameElement()
      visible = await handle.evaluate((el) => {
        const f = el as HTMLIFrameElement
        const rect = f.getBoundingClientRect()
        const cs = getComputedStyle(f)
        return !f.hidden && !f.inert && f.getAttribute('aria-hidden') !== 'true' && cs.display !== 'none' && cs.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
      })
      await handle.dispose()
    } catch { visible = false }
    if (!visible) continue
    let sameOrigin = false
    try { sameOrigin = new URL(frame.url()).origin === new URL(page.url()).origin } catch { sameOrigin = false }
    if (!sameOrigin) continue
    const faults = await frame.evaluate(() => {
      const found: string[] = []
      const vw = window.innerWidth
      if (document.documentElement.scrollWidth > vw + 1) found.push(`horizontal scroll ${document.documentElement.scrollWidth} > ${vw}`)
      const CONTROL = 'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"], [role="link"], [role="menuitem"], [role="combobox"], [role="slider"]'
      const selectorOf = (el: Element) => el.getAttribute('data-testid') ? `[data-testid="${el.getAttribute('data-testid')}"]` : (el.id ? `#${el.id}` : el.tagName.toLowerCase())
      for (const el of document.querySelectorAll<HTMLElement>(CONTROL)) {
        if (el.closest('[hidden], [inert], [aria-hidden="true"], .sr-only')) continue
        const r = el.getBoundingClientRect()
        if (r.width <= 0 || r.height <= 0) continue
        const cs = getComputedStyle(el)
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue
        if (r.left < -0.5 || r.right > vw + 0.5) found.push(`${selectorOf(el)} outside horizontally (${Math.round(r.left)}..${Math.round(r.right)} of ${vw})`)
        for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
          const acs = getComputedStyle(a)
          if (!['hidden', 'clip', 'auto', 'scroll'].includes(acs.overflowX)) continue
          const ar = a.getBoundingClientRect()
          if (r.left < ar.left - 0.5 || r.right > ar.right + 0.5) { found.push(`${selectorOf(el)} clipped by ${selectorOf(a)}`); break }
        }
      }
      return found.slice(0, 8)
    })
    for (const f of faults) out.push(frame === page.mainFrame() ? f : `${frame.parentFrame()?.url() ?? 'frame'} >>> ${f}`)
  }
  return out
}

const SIZES = [
  { tag: 'phone', use: PHONE },
  { tag: 'landscape', use: MATEPAD_LANDSCAPE },
] as const

type Size = (typeof SIZES)[number]

async function withPage(browser: Browser, baseURL: string | undefined, size: Size, fn: (page: Page) => Promise<void>): Promise<void> {
  const context = await newChosenContext(browser, { ...size.use, baseURL })
  const page = await context.newPage()
  try {
    await closeMoments(page)
    await fn(page)
  } finally {
    await context.close()
  }
}

for (const size of SIZES) {
  const suffix = `(${size.tag})`

  test(`UI-3447: new career: intro, start and its dialogs, the DNA bank, the draw, the draft, Home and a friendly ${suffix}`, async ({ browser, baseURL }) => {
    test.setTimeout(1_500_000)
    await withPage(browser, baseURL, size, async (page) => {
      await page.goto('/?seed=e2e-2&pace=40')
      await expect(page.locator('[data-boot="ready"]')).toBeAttached({ timeout: 60_000 })
      await expect(page.getByTestId('intro-frame')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'intro')
      await passIntro(page)
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await audit(page, 'start')

      await page.getByTestId('btn-language').tap()
      await expect(page.getByTestId('dialog-language')).toBeVisible()
      await audit(page, 'language-dialog')
      await page.getByTestId('btn-language-cancel').tap()
      await expect(page.getByTestId('dialog-language')).toHaveCount(0)

      await page.getByTestId('btn-privacy-settings').tap()
      await expect(page.getByTestId('notice')).toBeVisible()
      await audit(page, 'consent-notice')
      await page.getByTestId('btn-notice-accept').tap()
      await expect(page.getByTestId('notice')).toHaveCount(0)

      await offlineGitHub(page)
      await page.getByTestId('btn-new-career').tap()
      await expect(page.getByTestId('screen-almanacs')).toBeVisible()
      await expect(page.getByTestId('list-almanacs')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'almanacs-dna-bank')
      if (await page.getByTestId('almanacs-editor').isVisible().catch(() => false)) await audit(page, 'almanacs-editor-shelf')
      const info = page.getByTestId('btn-almanacs-info')
      if (await info.isVisible().catch(() => false)) {
        await info.tap()
        await expect(page.getByTestId('almanacs-info-sheet')).toBeVisible()
        await audit(page, 'almanacs-info')
        await page.getByTestId('btn-almanacs-info-ok').tap()
        await expect(page.getByTestId('almanacs-info-sheet')).toHaveCount(0)
      }
      await page.getByTestId('btn-almanac-continue').tap()
      await expect(page.getByTestId('screen-world-size')).toBeVisible()
      await audit(page, 'world-size')
      await page.getByTestId('row-size-2').tap()
      await expect(page.getByTestId('size-foot')).toHaveAttribute('data-size', '2')
      await page.getByTestId('btn-size-continue').tap()
      await expect(page.getByTestId('screen-coach')).toBeVisible()
      const coachRow = page.locator('[data-testid^="row-coach-"]').first()
      await expect(coachRow).toBeVisible({ timeout: 60_000 })
      await audit(page, 'coach')
      await coachRow.tap()
      await expect(page.getByTestId('dialog-coach')).toBeVisible()
      await audit(page, 'coach-card')
      const formation = page.getByTestId('btn-formation-preferred')
      if (await formation.isVisible().catch(() => false)) {
        await formation.tap()
        await expect(page.getByTestId('coach-card-pitch')).toBeVisible()
        await audit(page, 'coach-card-pitch')
        await page.getByTestId('btn-close-pitch').tap()
      }
      await page.getByTestId('btn-choose-coach').tap()
      await expect(page.getByTestId('screen-first-name')).toBeVisible()
      await audit(page, 'first-name')
      await page.getByTestId('btn-draw-world').tap()
      await expect(page.getByTestId('screen-draw')).toBeVisible()
      await expect(page.getByTestId('draw-page-200')).toBeVisible()
      await audit(page, 'draw')
      await page.getByTestId('btn-tt-continue').tap()
      await expect(page.getByTestId('draw-page-201')).toBeVisible()
      await audit(page, 'draw-bloc')
      await page.getByTestId('btn-draw-all').tap()
      await expect(page.getByTestId('screen-new-career')).toBeVisible()
      await expect(page.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
      await audit(page, 'new-career')
      const newDraw = page.getByTestId('btn-new-draw')
      if (await newDraw.isVisible().catch(() => false)) {
        await newDraw.tap()
        await expect(page.getByTestId('dialog-new-draw')).toBeVisible()
        await audit(page, 'new-draw-dialog')
        await page.getByTestId('btn-new-draw-cancel').tap()
        await expect(page.getByTestId('dialog-new-draw')).toHaveCount(0)
      }
      await page.getByTestId('btn-start-career').tap()
      await expect(page.getByTestId('screen-draft')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
      await audit(page, 'draft')
      await page.getByTestId('btn-auto-complete').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
      await audit(page, 'home')

      const simulate = page.getByTestId('btn-simulate')
      if (await simulate.isEnabled().catch(() => false)) {
        await simulate.tap()
        await expect(page.getByTestId('dialog-simulate')).toBeVisible()
        await audit(page, 'simulate-dialog')
        await page.getByTestId('btn-simulate-close').tap()
        await expect(page.getByTestId('dialog-simulate')).toHaveCount(0)
      }
      const board = page.getByTestId('btn-open-board')
      if (await board.isVisible().catch(() => false)) {
        await board.tap()
        await expect(page.getByTestId('screen-board')).toBeVisible()
        await audit(page, 'board')
        await page.getByTestId('btn-back').tap()
        await expect(page.getByTestId('screen-home')).toBeVisible()
      }
      await page.getByTestId('btn-open-archive').tap()
      await expect(page.getByTestId('screen-newspaper-archive')).toBeVisible()
      await expect(page.getByTestId('archive-list')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'newspaper-archive')
      const issue = page.locator('[data-testid^="archive-issue-"]').first()
      if (await issue.isVisible().catch(() => false)) {
        await issue.tap()
        await expect(page.getByTestId('screen-newspaper-issue')).toBeVisible()
        await expect(page.getByTestId('tt-141')).toBeVisible({ timeout: 60_000 })
        await audit(page, 'newspaper-issue')
        await page.getByTestId('btn-back').tap()
        await expect(page.getByTestId('screen-newspaper-archive')).toBeVisible()
      }
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()

      for (let n = 0; n < 10 && !(await goKey(page, 'play-friendly').isVisible().catch(() => false)); n++) {
        await answerDecisions(page)
        await nextWindowDay(page)
        await homeSettled(page, 120_000)
      }
      await expect(goKey(page, 'play-friendly')).toBeVisible({ timeout: 60_000 })
      await goKey(page, 'play-friendly').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
      await page.getByTestId('btn-result-only').tap()
      await expect(page.getByTestId('screen-friendly-result')).toBeVisible({ timeout: 120_000 })
      await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', /^\d+-\d+$/, { timeout: 120_000 })
      await audit(page, 'friendly-result')
      await page.getByTestId('btn-result-continue').tap()
      await expect(page.getByTestId('screen-round-results')).toBeVisible()
      await expect(page.getByTestId('round-friendlies')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'round-results-friendly')
      await page.getByTestId('btn-results-continue').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    })
  })

  test(`UI-3448: the club screens: squad, player card, tactics, market, transfers and tables ${suffix}`, async ({ browser, baseURL }) => {
    test.setTimeout(1_200_000)
    await withPage(browser, baseURL, size, async (page) => {
      await homeOnSeed(page, 'e2e-2')
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
      const ids = await openOwnSquad(page)
      await audit(page, 'squad')
      await page.getByTestId('btn-auto-open').tap()
      await expect(page.getByTestId('auto-sheet')).toBeVisible()
      await audit(page, 'auto-sheet')
      await page.getByTestId('btn-auto-cancel').tap()
      await expect(page.getByTestId('auto-sheet')).toHaveCount(0)
      const viewSwitch = page.getByTestId('btn-view-switch')
      if (await viewSwitch.isVisible().catch(() => false)) {
        await viewSwitch.tap()
        await audit(page, 'squad-contract-view')
        await viewSwitch.tap()
      }
      const openCard = page.getByTestId(`open-card-${ids[0]}`)
      await openCard.scrollIntoViewIfNeeded()
      await openCard.tap()
      const card = page.getByTestId('dialog-card')
      await expect(card).toBeVisible()
      await expect(card).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
      await expect(card.getByTestId('card-name')).toBeVisible()
      await audit(page, 'player-card')
      for (const tab of ['technical', 'physical', 'mental', 'tactical', 'goalkeeping', 'seasons', 'contract']) {
        const key = page.getByTestId(tab === 'seasons' || tab === 'contract' ? `tab-${tab}` : `tab-attr-${tab}`)
        if (await key.isVisible().catch(() => false)) {
          await key.tap()
          await audit(page, `player-card-${tab}`)
        }
      }
      const renew = card.getByTestId('btn-card-renew')
      if (await renew.isVisible().catch(() => false)) {
        await renew.tap()
        await expect(page.getByTestId('terms-sheet')).toBeVisible()
        await audit(page, 'terms-sheet')
        const back = page.getByTestId('terms-sheet').getByTestId('btn-terms-back')
        if (await back.isVisible().catch(() => false)) await back.tap()
        else await page.getByTestId('terms-sheet').getByTestId('btn-terms-walk-away').tap()
        await expect(page.getByTestId('terms-sheet')).toHaveCount(0)
      }
      const release = card.getByTestId('btn-card-release')
      if (await release.isVisible().catch(() => false) && await release.isEnabled().catch(() => false)) {
        await release.tap()
        await expect(page.getByTestId('dialog-release')).toBeVisible()
        await audit(page, 'release-confirm')
        await page.getByTestId('btn-release-cancel').tap()
        await expect(page.getByTestId('dialog-release')).toHaveCount(0)
      }
      await card.getByTestId('btn-card-close').tap()
      await expect(card).toHaveCount(0)

      await page.getByTestId('tab-tactics').tap()
      await expect(page.getByTestId('screen-tactics')).toBeVisible()
      await expect(page.getByTestId('tactics')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
      await audit(page, 'tactics')

      await page.getByTestId('tab-market').tap()
      await expect(page.getByTestId('screen-market')).toBeVisible()
      await expect(page.getByTestId('market-list')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
      await audit(page, 'market-search')
      await openFilters(page, 'market')
      await audit(page, 'market-filters')
      await closeFilters(page, 'market')
      await page.getByTestId('tab-market-negotiations').tap()
      await expect(page.getByTestId('market-negotiations')).toBeVisible()
      await audit(page, 'market-negotiations')
      await page.getByTestId('tab-market-finances').tap()
      await expect(page.getByTestId('market-finances')).toBeVisible()
      await audit(page, 'market-finances')
      await page.getByTestId('tab-market-search').tap()
      await expect(page.getByTestId('market-search')).toBeVisible()

      const target = await affordableOffer(page)
      await page.getByTestId(`btn-market-offer-${target.id}`).tap()
      await toTransfer(page)
      await expect(page.getByTestId('offer-sheet')).toBeVisible()
      await audit(page, 'offer-sheet-transfer')
      const loanTab = page.getByTestId('tab-offer-loan')
      if (await loanTab.isVisible().catch(() => false)) {
        await loanTab.tap()
        await expect(page.getByTestId('offer-sheet')).toHaveAttribute('data-tab', 'loan')
        await audit(page, 'offer-sheet-loan')
        await page.getByTestId('tab-offer-transfer').tap()
        await expect(page.getByTestId('offer-sheet')).toHaveAttribute('data-tab', 'transfer')
      }
      await fillFee(page, target.value)
      await page.getByTestId('btn-fee-offer').tap()
      const dismissed = async (): Promise<boolean> => {
        const sheet = page.getByTestId('offer-sheet'), dialog = page.getByTestId('negotiation-dialog')
        return (await sheet.count() === 0 || await sheet.isHidden()) && (await dialog.count() === 0 || await dialog.isHidden())
      }
      try {
        await expect.poll(dismissed, { timeout: 30_000 }).toBe(true)
      } catch {
        const back = page.locator('[data-testid="btn-fee-back"]:visible').first()
        if (await back.count()) await back.tap()
        await expect.poll(dismissed, { timeout: 30_000 }).toBe(true)
      }
      const negotiate = page.getByTestId(`btn-market-negotiate-${target.id}`)
      await expect(negotiate).toBeVisible({ timeout: 30_000 })
      await negotiate.tap()
      const negotiation = page.getByTestId('negotiation-dialog')
      await expect(negotiation).toBeVisible()
      await audit(page, 'negotiation-dialog')
      await negotiation.getByTestId('btn-fee-back').tap()
      await expect(negotiation).toHaveCount(0)

      await page.getByTestId('btn-open-transfers').tap()
      await expect(page.getByTestId('screen-transfers')).toBeVisible()
      await expect(page.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
      await audit(page, 'transfers')
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-market')).toBeVisible()

      await page.getByTestId('tab-league').tap()
      await expect(page.getByTestId('screen-league')).toBeVisible()
      await expect(page.getByTestId('tables-division')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'league-table')
      await page.getByTestId('tab-league-fixtures').tap()
      await expect(page.getByTestId('league-fixtures')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'league-fixtures')
      await page.getByTestId('tab-league-scorers').tap()
      await expect(page.getByTestId('league-scorers').or(page.getByTestId('empty-state'))).toBeVisible({ timeout: 60_000 })
      await audit(page, 'league-scorers')
      await openCupSection(page, 'national')
      await openCupSection(page, 'international')
      await backHome(page)
    })
  })

  test(`UI-3449: a cup match: its summary and the cup date results ${suffix}`, async ({ browser, baseURL }) => {
    test.setTimeout(1_800_000)
    await withPage(browser, baseURL, size, async (page) => {
      await homeOnSeed(page, 'e2e-2')
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
      await simulateToMatchday(page, 8)
      await answerDecisions(page)
      await prepareMatchday(page)
      await playMatchday(page)
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
      await expect(goKey(page, 'play-cup-day')).toBeVisible({ timeout: 60_000 })
      await goKey(page, 'play-cup-day').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
      await page.getByTestId('btn-result-only').tap()
      await expect(page.getByTestId('screen-cup-result')).toBeVisible({ timeout: 120_000 })
      await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', /^\d+-\d+$/, { timeout: 120_000 })
      await audit(page, 'cup-result')
      await page.getByTestId('btn-result-continue').tap()
      await expect(page.getByTestId('screen-round-results')).toBeVisible()
      await expect(page.getByTestId('round-cups')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'round-results-cup')
      await page.getByTestId('btn-results-continue').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    })
  })

  test(`UI-3450: the Almanac: legends, a legend with both parts, the World and a manager ${suffix}`, async ({ browser, baseURL }) => {
    test.setTimeout(1_200_000)
    await withPage(browser, baseURL, size, async (page) => {
      const save = (await seasonSaves()).late
      await resumeSave(page, save)
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
      await page.getByTestId('btn-open-almanac').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()
      await expect(page.getByTestId('almanac-legends')).toBeVisible()
      await expect(page.locator('[data-testid^="legend-row-"]').first()).toBeVisible({ timeout: 60_000 })
      await audit(page, 'almanac-legends-players')
      await page.getByTestId('legends-filter-coaches').tap()
      await expect(page.locator('[data-testid^="legend-row-"]').first()).toBeVisible({ timeout: 60_000 })
      await audit(page, 'almanac-legends-coaches')

      let both = false
      for (let i = 0; i < 12; i++) {
        const row = page.locator('[data-testid^="legend-row-"]').nth(i)
        if (!(await row.count())) break
        await row.tap()
        await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
        await expect(page.getByTestId('legend-name')).toBeVisible({ timeout: 30_000 })
        if (await page.getByTestId('legend-part-coach').isVisible().catch(() => false)) {
          await audit(page, 'almanac-legend-coach')
          await page.getByTestId('legend-part-player').tap()
          await audit(page, 'almanac-legend-player')
          both = true
          break
        }
        await page.getByTestId('btn-back').tap()
        await expect(page.getByTestId('screen-almanac')).toBeVisible()
      }
      if (!both) {
        const row = page.locator('[data-testid^="legend-row-"]').first()
        if (await row.isVisible().catch(() => false)) {
          await row.tap()
          await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
          await expect(page.getByTestId('legend-name')).toBeVisible({ timeout: 30_000 })
          await audit(page, 'almanac-legend')
        }
      }
      if (await page.getByTestId('screen-almanac-legend').isVisible().catch(() => false)) {
        await page.getByTestId('btn-back').tap()
        await expect(page.getByTestId('screen-almanac')).toBeVisible()
      }
      await page.getByTestId('world-filter-players').tap()
      await expect(page.getByTestId('almanac-world')).toBeVisible()
      await audit(page, 'almanac-world-players')
      await page.getByTestId('world-filter-coaches').tap()
      await expect(page.getByTestId('almanac-coaches')).toBeVisible()
      await expect(page.locator('[data-testid^="manager-row-"]').first()).toBeVisible({ timeout: 60_000 })
      await audit(page, 'almanac-world-coaches')
      await page.locator('[data-testid^="manager-row-"]').first().tap()
      await expect(page.getByTestId('screen-almanac-manager')).toBeVisible()
      await expect(page.getByTestId('coach-record-name')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'almanac-manager')
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()
    })
  })

  test(`UI-3451: a matchday: opponent, pre-match, live match, stop and end sheets, result, report and round ${suffix}`, async ({ browser, baseURL }) => {
    test.setTimeout(1_500_000)
    await withPage(browser, baseURL, size, async (page) => {
      const save = (await seasonSaves()).late
      await resumeSave(page, save)
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
      await audit(page, 'home-matchday')
      const opponent = page.getByTestId('btn-opponent-squad')
      if (await opponent.isVisible().catch(() => false)) {
        await opponent.tap()
        await expect(page.getByTestId('screen-squad')).toBeVisible()
        await expect(page.getByTestId('squad-list')).toBeVisible({ timeout: 60_000 })
        await audit(page, 'squad-opponent')
        await openFilters(page, 'squad')
        await audit(page, 'squad-opponent-filters')
        await closeFilters(page, 'squad')
        await page.getByTestId('btn-back').tap()
        await expect(page.getByTestId('screen-home')).toBeVisible()
      }
      await prepareMatchday(page)
      await goKey(page, 'play-matchday').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
      await audit(page, 'pre-match')
      await goKey(page, 'watch').tap()
      await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
      await expect(page.getByTestId('match-frame')).toBeVisible()
      await page.waitForTimeout(1_000)
      await audit(page, 'live-match')

      const match = page.frameLocator('[data-testid="match-frame"]')
      const sheet = page.getByTestId('stop-sheet')
      await expect(async () => {
        if (!(await sheet.isVisible())) await match.locator('#stop').tap({ timeout: 2_000 })
        await expect(sheet).toHaveAttribute('aria-busy', 'false', { timeout: 10_000 })
        const cause = await sheet.getAttribute('data-cause', { timeout: 2_000 })
        if (cause === 'user') return
        if (cause === 'half-time') throw new Error('half-time came before the user stop')
        await answerStop(page)
        await page.waitForTimeout(1_500)
        throw new Error(`a stop of the match's own (${cause}) came first`)
      }).toPass({ timeout: 120_000 })
      await expect(sheet).toHaveAttribute('data-cause', 'user')
      await audit(page, 'stop-sheet')
      await sheet.getByTestId('btn-stop-resume').tap()
      await expect(sheet).toHaveCount(0)

      await match.locator('#end').tap()
      const endSheet = match.getByTestId('end-sheet')
      await expect(endSheet).toBeVisible()
      await audit(page, 'end-sheet')
      await endSheet.getByTestId('btn-end-full').tap()
      await expect(page.getByTestId('screen-matchday-result')).toBeVisible({ timeout: 120_000 })
      await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', /^\d+-\d+$/, { timeout: 120_000 })
      await audit(page, 'matchday-result')
      for (const tab of ['ratings', 'stats', 'commentary']) {
        const key = page.getByTestId(`report-tab-${tab}`)
        if (await key.isVisible().catch(() => false)) {
          await key.tap()
          await audit(page, `matchday-result-${tab}`)
        }
      }
      await page.getByTestId('btn-result-continue').tap()
      await expect(page.getByTestId('screen-round-results')).toBeVisible()
      await expect(page.getByTestId('round-league')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'round-results')
      const report = page.getByTestId('btn-open-report').first()
      if (await report.isVisible().catch(() => false)) {
        await report.tap()
        await expect(page.getByTestId('screen-match-report')).toBeVisible()
        await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', /^\d+-\d+$/, { timeout: 60_000 })
        await audit(page, 'match-report')
        await page.getByTestId('btn-back').tap()
        await expect(page.getByTestId('screen-round-results')).toBeVisible()
      }
      await page.getByTestId('btn-results-continue').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })

      await page.getByTestId('tab-league').tap()
      await expect(page.getByTestId('screen-league')).toBeVisible()
      await expect(page.getByTestId('tables-division')).toBeVisible({ timeout: 60_000 })
      await page.getByTestId('tab-league-fixtures').tap()
      const fixtures = page.getByTestId('league-fixtures')
      await expect(fixtures).toBeVisible({ timeout: 60_000 })
      const previous = page.getByTestId('btn-matchday-previous')
      if (await previous.isEnabled().catch(() => false)) await previous.tap()
      const played = fixtures.getByTestId('btn-open-report').first()
      await expect(played).toBeVisible({ timeout: 60_000 })
      await played.tap()
      await expect(page.getByTestId('screen-played-match')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId('report-label')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'played-match')
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-league')).toBeVisible()
      await backHome(page)
    })
  })

  test(`UI-3452: the season end: summary, history and the youth draft ${suffix}`, async ({ browser, baseURL }) => {
    test.setTimeout(1_200_000)
    await withPage(browser, baseURL, size, async (page) => {
      const saves = await seasonSaves()
      await resumeSave(page, saves.summary)
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
      await audit(page, 'home-season-review')
      await page.getByTestId('btn-open-almanac').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()
      await page.getByTestId('world-filter-players').tap()
      await expect(page.getByTestId('almanac-world')).toBeVisible()
      await expect(page.getByTestId('btn-open-season')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'almanac-world-season-review')
      await page.getByTestId('btn-open-season').tap()
      await expect(page.getByTestId('screen-season-complete')).toBeVisible()
      await expect(page.getByTestId('season-summary')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'season-complete')
      await page.getByTestId('btn-season-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await page.getByTestId('btn-open-almanac').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()
      await page.getByTestId('world-filter-players').tap()
      await expect(page.getByTestId('btn-open-history')).toBeVisible({ timeout: 60_000 })
      await page.getByTestId('btn-open-history').tap()
      await expect(page.getByTestId('screen-history')).toBeVisible()
      await expect(page.getByTestId('history-season-1')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'history')
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()

      await resumeSave(page, saves.draft)
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
      await expect(page.getByTestId('btn-open-youth-draft')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'home-youth-draft')
      await page.getByTestId('btn-open-youth-draft').tap()
      await expect(page.getByTestId('screen-youth-draft')).toBeVisible()
      await expect(page.getByTestId('youth-clock')).toHaveAttribute('data-own', 'true', { timeout: 60_000 })
      await audit(page, 'youth-draft')
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await page.getByTestId('btn-open-almanac').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()
      await page.getByTestId('world-filter-players').tap()
      await expect(page.getByTestId('almanac-world')).toBeVisible()
      await expect(page.locator('[data-testid^="world-row-"]').first()).toBeVisible({ timeout: 60_000 })
      await audit(page, 'almanac-world-clones')
      await page.locator('[data-testid^="world-row-"]').first().tap()
      await expect(page.getByTestId('screen-almanac-clone')).toBeVisible()
      await expect(page.getByTestId('record-name')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'almanac-clone')
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()
      await page.getByTestId('world-filter-coaches').tap()
      await expect(page.getByTestId('almanac-coaches')).toBeVisible()
      const coach = page.locator('[data-testid^="coach-row-"]').first()
      if (await coach.isVisible().catch(() => false)) {
        await coach.tap()
        await expect(page.getByTestId('screen-almanac-coach')).toBeVisible()
        await expect(page.getByTestId('coach-record-name')).toBeVisible({ timeout: 60_000 })
        await audit(page, 'almanac-coach')
        await page.getByTestId('btn-back').tap()
        await expect(page.getByTestId('screen-almanac')).toBeVisible()
      }
      const retirements = page.getByTestId('btn-open-retirements')
      if (await retirements.isVisible().catch(() => false)) {
        await retirements.tap()
        await expect(page.getByTestId('screen-retirements')).toBeVisible()
        await expect(page.getByTestId('retirements-list')).toBeVisible({ timeout: 60_000 })
        await audit(page, 'retirements')
        await page.getByTestId('btn-back').tap()
        await expect(page.getByTestId('screen-almanac')).toBeVisible()
      }
      const history = page.getByTestId('btn-open-history')
      if (await history.isVisible().catch(() => false)) {
        await history.tap()
        await expect(page.getByTestId('screen-history')).toBeVisible()
        await expect(page.getByTestId('history-season-1')).toBeVisible({ timeout: 60_000 })
        await audit(page, 'history')
        await page.getByTestId('btn-back').tap()
        await expect(page.getByTestId('screen-almanac')).toBeVisible()
      }
    })
  })

  test(`UI-3453: no club: sacking sheet, Home and the club tabs ${suffix}`, async ({ browser, baseURL }) => {
    test.setTimeout(1_800_000)
    await withPage(browser, baseURL, size, async (page) => {
      const held = await heldSaves()
      await resumeSave(page, held.benchOffer)
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
      await expect(page.getByTestId('sacking-sheet')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'sacking-sheet')
      await closeSackingSheet(page)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await audit(page, 'home-no-club')
      await page.getByTestId('tab-squad').tap()
      await expect(page.getByTestId('no-club')).toBeVisible()
      await audit(page, 'no-club-squad')
      await page.getByTestId('tab-tactics').tap()
      await expect(page.getByTestId('no-club')).toBeVisible()
      await audit(page, 'no-club-tactics')
      await page.getByTestId('tab-market').tap()
      await expect(page.getByTestId('no-club')).toBeVisible()
      await audit(page, 'no-club-market')
    })
  })
}


for (const langCase of LANGUAGE_CASES) {
  test(`UI-3454: ${langCase.lang} names every screen and control in its own language at the phone`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { ...PHONE, locale: langCase.locale, baseURL })
    const page = await context.newPage()
    try {
      await closeMoments(page)
      await page.goto('/')
      await bootReady(page)
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('lang', langCase.lang)
      await audit(page, 'start')
      await expectOwnLanguage(page, 'start', langCase)

      await offlineGitHub(page)
      await page.getByTestId('btn-new-career').tap()
      await expect(page.getByTestId('screen-almanacs')).toBeVisible()
      await expect(page.getByTestId('list-almanacs')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'almanacs-dna-bank')
      await expectOwnLanguage(page, 'almanacs-dna-bank', langCase)
      await page.getByTestId('btn-almanac-continue').tap()
      await expect(page.getByTestId('screen-world-size')).toBeVisible()
      await audit(page, 'world-size')
      await expectOwnLanguage(page, 'world-size', langCase)

      const save = (await seasonSaves()).late
      await resumeSave(page, save)
      await expect(page.locator('html')).toHaveAttribute('lang', langCase.lang)
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
      await homeSettled(page, 60_000)
      await audit(page, 'home')
      await expectOwnLanguage(page, 'home', langCase)

      const ids = await openOwnSquad(page)
      await audit(page, 'squad')
      await expectOwnLanguage(page, 'squad', langCase)
      const openCard = page.getByTestId(`open-card-${ids[0]}`)
      await openCard.scrollIntoViewIfNeeded()
      await openCard.tap()
      const card = page.getByTestId('dialog-card')
      await expect(card).toBeVisible()
      await expect(card).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
      await audit(page, 'player-card')
      await expectOwnLanguage(page, 'player-card', langCase)
      await card.getByTestId('btn-card-close').tap()
      await expect(card).toHaveCount(0)

      await page.getByTestId('tab-tactics').tap()
      await expect(page.getByTestId('screen-tactics')).toBeVisible()
      await expect(page.getByTestId('tactics')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
      await audit(page, 'tactics')
      await expectOwnLanguage(page, 'tactics', langCase)

      await page.getByTestId('tab-market').tap()
      await expect(page.getByTestId('screen-market')).toBeVisible()
      await expect(page.getByTestId('market-list')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
      await audit(page, 'market-search')
      await expectOwnLanguage(page, 'market-search', langCase)
      const target = await affordableOffer(page)
      await page.getByTestId(`btn-market-offer-${target.id}`).tap()
      await toTransfer(page)
      await expect(page.getByTestId('offer-sheet')).toBeVisible()
      await audit(page, 'offer-sheet')
      await expectOwnLanguage(page, 'offer-sheet', langCase)
      await page.getByTestId('offer-sheet').getByTestId('btn-fee-back').tap()
      await expect(page.getByTestId('offer-sheet')).toHaveCount(0)

      await page.getByTestId('tab-league').tap()
      await expect(page.getByTestId('screen-league')).toBeVisible()
      await expect(page.getByTestId('tables-division')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'league-table')
      await expectOwnLanguage(page, 'league-table', langCase)

      await backHome(page)
      await prepareMatchday(page)
      await goKey(page, 'play-matchday').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
      await goKey(page, 'watch').tap()
      await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
      await expect(page.getByTestId('match-frame')).toBeVisible()
      await page.waitForTimeout(1_000)
      await audit(page, 'live-match')
      await expectOwnLanguage(page, 'live-match', langCase)

      const match = page.frameLocator('[data-testid="match-frame"]')
      const sheet = page.getByTestId('stop-sheet')
      await expect(async () => {
        if (!(await sheet.isVisible())) await match.locator('#stop').tap({ timeout: 2_000 })
        await expect(sheet).toHaveAttribute('aria-busy', 'false', { timeout: 10_000 })
        const cause = await sheet.getAttribute('data-cause', { timeout: 2_000 })
        if (cause === 'user') return
        if (cause === 'half-time') throw new Error('half-time came before the user stop')
        await answerStop(page)
        await page.waitForTimeout(1_500)
        throw new Error(`a stop of the match's own (${cause}) came first`)
      }).toPass({ timeout: 120_000 })
      await expect(sheet).toHaveAttribute('data-cause', 'user')
      await audit(page, 'stop-sheet')
      await expectOwnLanguage(page, 'stop-sheet', langCase)
    } finally {
      await context.close()
    }
  })
}


test('UI-3455: a career can be played with the keyboard alone', async ({ browser, baseURL }) => {
  test.setTimeout(1_200_000)
  const context = await newChosenContext(browser, { ...MATEPAD_LANDSCAPE, viewport: { width: 1200, height: 673 }, hasTouch: false, isMobile: false, baseURL })
  const page = await context.newPage()
  const checkInside = async (selector: string, label: string): Promise<void> => {
    for (let n = 1; n <= 8; n++) {
      await page.keyboard.press('Tab')
      const info = await activeInfo(page)
      expect(info && !info.skip, `${label}: Tab ${n} stays on a control`).toBe(true)
      const faults = info ? focusFaults(info) : ['no focus']
      expect.soft(faults, `${label} Tab ${n}: ${info?.testid ?? info?.tag ?? ''}: ${faults.join(', ')}`).toEqual([])
      const inside = await page.evaluate((sel) => !!document.activeElement?.closest(sel), selector)
      expect(inside, `${label}: Tab ${n} stays inside`).toBe(true)
    }
  }
  try {
    await closeMoments(page)
    await page.goto('/?seed=e2e-2&pace=40')
    await expect(page.locator('[data-boot="ready"]')).toBeAttached({ timeout: 60_000 })
    await expect(page.getByTestId('intro-frame')).toBeVisible({ timeout: 60_000 })
    await tabTo(page, 'btn-intro-skip', { label: 'intro skip' })
    await pressEnter(page)
    await tabTo(page, 'btn-intro-continue', { label: 'intro continue' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-start')).toBeVisible({ timeout: 60_000 })

    await tabTo(page, 'btn-new-career', { label: 'new career' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-almanacs')).toBeVisible()
    await expect(page.getByTestId('list-almanacs')).toBeVisible({ timeout: 60_000 })
    await tabTo(page, 'btn-almanac-continue', { label: 'DNA bank continue' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-world-size')).toBeVisible()
    await tabTo(page, 'row-size-2', { label: 'world size' })
    await pressEnter(page)
    await expect(page.getByTestId('size-foot')).toHaveAttribute('data-size', '2')
    await tabTo(page, 'btn-size-continue', { label: 'size continue' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-coach')).toBeVisible()
    const coach = await tabTo(page, (info) => info.testid?.startsWith('row-coach-') === true, { label: 'coach row' })
    expect(coach.testid).toMatch(/^row-coach-/)
    await pressEnter(page)
    await expect(page.getByTestId('dialog-coach')).toBeVisible()
    await tabTo(page, 'btn-choose-coach', { label: 'choose coach' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-first-name')).toBeVisible()
    await tabTo(page, 'btn-draw-world', { label: 'draw world' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-draw')).toBeVisible()
    await expect(page.getByTestId('draw-page-200')).toBeVisible()
    await tabTo(page, 'btn-tt-continue', { label: 'draw continue' })
    await pressEnter(page)
    await expect(page.getByTestId('draw-page-201')).toBeVisible()
    await tabTo(page, 'btn-draw-all', { label: 'draw all' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-new-career')).toBeVisible()
    await expect(page.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
    await tabTo(page, 'btn-start-career', { label: 'start career' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-draft')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
    await tabTo(page, 'btn-auto-complete', { label: 'draft auto-complete' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    await keyboardAnswerDecisions(page)

    // Squad: Auto-pick's dialog traps Tab, Escape closes it and returns focus to its key; Best changes the lineup
    await tabTo(page, 'tab-squad', { label: 'squad tab' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    await expect(page.getByTestId('lineup')).toHaveAttribute('data-busy', 'false', { timeout: 60_000 })
    await tabTo(page, 'btn-auto-open', { label: 'auto-pick key' })
    await pressEnter(page)
    await expect(page.getByTestId('auto-sheet')).toBeVisible()
    await checkInside('[data-testid="auto-sheet"]', 'auto-pick dialog')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('auto-sheet')).toHaveCount(0)
    await expect.poll(async () => (await activeInfo(page))?.testid ?? null, { timeout: 10_000 }).toBe('btn-auto-open')
    const back = await activeInfo(page)
    expect(back ? focusFaults(back) : ['no focus'], 'focus returns visibly to the Auto-pick key').toEqual([])
    await pressEnter(page)
    await expect(page.getByTestId('auto-sheet')).toBeVisible()
    await tabTo(page, 'auto-policy-balanced', { label: 'auto-pick Balanced' })
    await pressEnter(page)
    await tabTo(page, 'btn-auto-now', { label: 'auto-pick Pick now' })
    await pressEnter(page)
    await expect(page.getByTestId('auto-sheet')).toHaveCount(0)
    await expect(page.getByTestId('lineup')).toHaveAttribute('data-busy', 'false', { timeout: 60_000 })

    // Tactics: a formation key changes the formation
    await tabTo(page, 'tab-tactics', { label: 'tactics tab' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-tactics')).toBeVisible()
    await expect(page.getByTestId('tactics')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    await expect(page.getByTestId('tactics')).toHaveAttribute('data-busy', 'false', { timeout: 60_000 })
    const beforeFormation = await page.getByTestId('formations').getAttribute('data-formation')
    await tabTo(page, 'select-formation', { label: 'formation select' })
    const tacticsFormationSelect = page.getByTestId('select-formation')
    const tacticsFormationOptions = await tacticsFormationSelect.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean))
    const tacticsCurrentFormation = await tacticsFormationSelect.inputValue()
    const tacticsCurrentFormationIndex = tacticsFormationOptions.indexOf(tacticsCurrentFormation)
    const tacticsNextFormation = tacticsFormationOptions.find((f) => f !== tacticsCurrentFormation)
    expect(tacticsNextFormation, 'the Tactics screen offers another formation').toBeTruthy()
    const tacticsNextFormationIndex = tacticsFormationOptions.indexOf(tacticsNextFormation!)
    if (tacticsCurrentFormationIndex < 0) await page.keyboard.press('ArrowDown')
    else {
      const key = tacticsNextFormationIndex > tacticsCurrentFormationIndex ? 'ArrowDown' : 'ArrowUp'
      for (let n = 0; n < Math.abs(tacticsNextFormationIndex - tacticsCurrentFormationIndex); n++) await page.keyboard.press(key)
    }
    await expect(tacticsFormationSelect).toHaveValue(tacticsNextFormation!, { timeout: 30_000 })
    await expect(page.getByTestId('formations')).toHaveAttribute('data-formation', tacticsNextFormation!, { timeout: 30_000 })
    expect(tacticsNextFormation).not.toBe(beforeFormation)
    await expect(page.getByTestId('tactics')).toHaveAttribute('data-busy', 'false', { timeout: 60_000 })

    // Market: the Offer sheet traps Tab, Escape closes it and returns focus; an offer is submitted with the keyboard
    await tabTo(page, 'tab-market', { label: 'market tab' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-market')).toBeVisible()
    await expect(page.getByTestId('market-list')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    const target = await affordableOffer(page, true)
    const offerId = `btn-market-offer-${target.id}`
    await tabTo(page, offerId, { label: 'market offer key' })
    await pressEnter(page)
    await expect(page.getByTestId('offer-sheet')).toBeVisible()
    await checkInside('[data-testid="offer-sheet"]', 'offer sheet')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('offer-sheet')).toHaveCount(0)
    await expect.poll(async () => (await activeInfo(page))?.testid ?? null, { timeout: 10_000 }).toBe(offerId)
    const offerBack = await activeInfo(page)
    expect(offerBack ? focusFaults(offerBack) : ['no focus'], 'focus returns visibly to the Offer key').toEqual([])
    await pressEnter(page)
    await expect(page.getByTestId('offer-sheet')).toBeVisible()
    if (await page.getByTestId('offer-sheet').getAttribute('data-tab') !== 'transfer') {
      await tabTo(page, 'tab-offer-transfer', { label: 'offer transfer tab' })
      await pressEnter(page)
      await expect(page.getByTestId('offer-sheet')).toHaveAttribute('data-tab', 'transfer')
    }
    await tabTo(page, 'input-fee', { label: 'fee field' })
    await page.keyboard.press('Control+A')
    await page.keyboard.type(String(target.value / 1000))
    await tabTo(page, 'btn-fee-offer', { label: 'offer key' })
    await pressEnter(page)
    const dismissed = async (): Promise<boolean> => {
      const sheet = page.getByTestId('offer-sheet')
      const dialog = page.getByTestId('negotiation-dialog')
      return (!(await sheet.isVisible().catch(() => false))) && (!(await dialog.isVisible().catch(() => false)))
    }
    try {
      await expect.poll(dismissed, { timeout: 30_000 }).toBe(true)
    } catch {
      await page.keyboard.press('Escape')
      await expect.poll(dismissed, { timeout: 30_000 }).toBe(true)
    }

    // Home and the next match, opened, paused, changed and played to its result
    await tabTo(page, 'tab-home', { label: 'home tab' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    const action = await keyboardToNextMatch(page)
    expect(['play-matchday', 'play-friendly', 'play-cup-day']).toContain(action)
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    await tabTo(page, 'btn-watch', { label: 'watch key' })
    await pressEnter(page)
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    await expect(page.getByTestId('match-frame')).toBeVisible()
    const match = page.frameLocator('[data-testid="match-frame"]')
    await expect(match.locator('#stop')).toBeVisible({ timeout: 60_000 })
    const sheet = page.getByTestId('stop-sheet')
    let userStop = false
    for (let attempt = 0; attempt < 4 && !userStop; attempt++) {
      if (!(await sheet.isVisible().catch(() => false))) {
        await tabTo(page, 'stop', { label: 'match stop key' })
        await pressEnter(page)
      }
      await expect(sheet).toBeVisible({ timeout: 30_000 })
      await expect(sheet).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 })
      const cause = await sheet.getAttribute('data-cause')
      if (cause === 'user') { userStop = true; break }
      const resume = sheet.getByTestId('btn-stop-resume')
      if (!(await resume.isEnabled().catch(() => false))) throw new Error(`a stop of the match's own (${cause}) needs a change`)
      await tabTo(page, 'btn-stop-resume', { label: 'resume own stop' })
      await pressEnter(page)
      await expect(sheet).toHaveCount(0, { timeout: 30_000 })
    }
    expect(userStop, 'the user stops the match with the keyboard').toBe(true)
    await expect(sheet).toHaveAttribute('data-cause', 'user')
    const formationSelect = page.getByTestId('stop-formation')
    await tabTo(page, 'stop-formation', { label: 'stop formation' })
    const currentFormation = await formationSelect.inputValue()
    const options = await formationSelect.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean))
    const currentIndex = options.indexOf(currentFormation)
    const nextFormation = currentIndex < 0 ? options[0] : options[(currentIndex + 1) % options.length]
    expect(nextFormation && nextFormation !== currentFormation, 'the stop sheet offers another formation').toBeTruthy()
    const nextIndex = options.indexOf(nextFormation!)
    if (currentIndex < 0) await page.keyboard.press('ArrowDown')
    else {
      const key = nextIndex > currentIndex ? 'ArrowDown' : 'ArrowUp'
      for (let n = 0; n < Math.abs(nextIndex - currentIndex); n++) await page.keyboard.press(key)
    }
    await expect(formationSelect).toHaveValue(nextFormation!, { timeout: 30_000 })
    await expect(sheet).toHaveAttribute('aria-busy', 'false', { timeout: 60_000 })
    await tabTo(page, 'btn-stop-resume', { label: 'resume match' })
    await pressEnter(page)
    await expect(sheet).toHaveCount(0, { timeout: 30_000 })

    // the match may reach half-time (or a stop of its own) while the keyboard walks to End: resume it and try End again
    let endOpen = false
    for (let attempt = 0; attempt < 4 && !endOpen; attempt++) {
      if (await sheet.isVisible().catch(() => false)) {
        await expect(sheet).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 })
        const resume = sheet.getByTestId('btn-stop-resume')
        if (!(await resume.isEnabled().catch(() => false))) throw new Error('a stop of the match\'s own needs a change before End')
        await tabTo(page, 'btn-stop-resume', { label: 'resume own stop before end' })
        await pressEnter(page)
        await expect(sheet).toHaveCount(0, { timeout: 30_000 })
        continue
      }
      await tabTo(page, 'end', { label: 'match end key' })
      await page.keyboard.press('Space')
      endOpen = await match.getByTestId('end-sheet').isVisible().catch(() => false)
    }
    await expect(match.getByTestId('end-sheet')).toBeVisible({ timeout: 30_000 })
    await tabTo(page, 'btn-end-full', { label: 'end full-time' })
    await pressEnter(page)
    await expect(page.locator('[data-testid="screen-matchday-result"], [data-testid="screen-friendly-result"], [data-testid="screen-cup-result"]').first()).toBeVisible({ timeout: 120_000 })
    await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', /^\d+-\d+$/, { timeout: 120_000 })
  } finally {
    await context.close()
  }
})


test('UI-3456: 200% text has no horizontal scroll and cuts no control off', async ({ browser, baseURL }) => {
  test.setTimeout(900_000)
  const context = await newChosenContext(browser, { ...MATEPAD_LANDSCAPE, viewport: { width: 640, height: 450 }, baseURL })
  const page = await context.newPage()
  try {
    await closeMoments(page)
    await page.goto('/')
    await bootReady(page)
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await doubleText(page)
    expect(await layoutFaults(page), 'start at 200% text').toEqual([])

    const save = (await seasonSaves()).late
    await resumeSave(page, save)
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    await homeSettled(page, 60_000)
    await doubleText(page)
    expect(await layoutFaults(page), 'home at 200% text').toEqual([])

    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    await doubleText(page)
    expect(await layoutFaults(page), 'squad at 200% text').toEqual([])

    await page.getByTestId('tab-market').tap()
    await expect(page.getByTestId('screen-market')).toBeVisible()
    await expect(page.getByTestId('market-list')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    await doubleText(page)
    expect(await layoutFaults(page), 'market at 200% text').toEqual([])

    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    await expect(page.getByTestId('tables-division')).toBeVisible({ timeout: 60_000 })
    await doubleText(page)
    expect(await layoutFaults(page), 'league table at 200% text').toEqual([])

    await backHome(page)
    await prepareMatchday(page)
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    await goKey(page, 'watch').tap()
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    await expect(page.getByTestId('match-frame')).toBeVisible()
    await page.waitForTimeout(1_000)
    await doubleText(page)
    expect(await layoutFaults(page), 'live match at 200% text').toEqual([])
  } finally {
    await context.close()
  }
})

test('UI-3491: simulate-said says the run start once, then the stop line with the user\'s tally and position, and the visible stop line has no live role', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const save = (await seasonSaves()).late
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  const rowOf = async (): Promise<{ position: number; played: number; won: number; drawn: number; lost: number }> => {
    const row = page.getByTestId('league-table').locator('li[data-own="true"]')
    await expect(row).toBeVisible({ timeout: 60_000 })
    return row.evaluate((el) => {
      const cells = [...el.querySelectorAll<HTMLElement>(':scope > span')].map((s) => (s.textContent ?? '').trim())
      return {
        position: Number(el.getAttribute('data-position')),
        played: Number(el.getAttribute('data-played')),
        won: Number(cells[3]),
        drawn: Number(cells[4]),
        lost: Number(cells[5]),
      }
    })
  }
  try {
    await resumeSave(page, save)
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    await homeSettled(page, 120_000)
    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    await expect(page.getByTestId('tables-division')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    const before = await rowOf()
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('btn-simulate')).toBeEnabled()

    const said = page.getByTestId('simulate-said')
    await expect(said).toHaveText('')
    await simulate(page, 'season-end', { lineup: true, captains: true, tactics: true, talks: true })
    await expect(said).toHaveText(t('simulate.said.start'))
    // the run goes on and the line keeps the start text
    const live = page.getByTestId('live-run')
    await expect(live).toBeVisible({ timeout: 60_000 })
    await expect.poll(async () => Number(await live.getAttribute('data-matchday') ?? 0), { timeout: 120_000 }).toBeGreaterThanOrEqual(1)
    await expect(said).toHaveText(t('simulate.said.start'))
    await expect(page.getByTestId('btn-cancel')).toBeVisible()
    await page.getByTestId('btn-cancel').tap()
    await homeAfter(page, 120_000)
    await expect(page.getByTestId('screen-home')).toBeVisible()
    const stopLine = page.getByTestId('simulate-stop')
    await expect(stopLine).toBeVisible()
    const stopLineText = (await stopLine.innerText()).trim()
    // the visible stop line is not a live region of its own
    await expect(page.getByTestId('simulate-stop-live')).not.toHaveAttribute('role')
    await expect(page.getByTestId('simulate-stop-live')).not.toHaveAttribute('aria-live')
    await expect(page.getByTestId('simulate-stop-live')).not.toHaveAttribute('aria-atomic')
    await expect(stopLine).not.toHaveAttribute('role')

    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    await expect(page.getByTestId('tables-division')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    const after = await rowOf()
    const matchdays = after.played - before.played
    const won = after.won - before.won
    const drawn = after.drawn - before.drawn
    const lost = after.lost - before.lost
    expect(matchdays, 'the run played at least one league matchday').toBeGreaterThanOrEqual(1)
    expect(won + drawn + lost).toBe(matchdays)
    const summary = t('simulate.said.summary', {
      matchdays: t('simulate.said.matchdays', { count: matchdays }),
      won: t('simulate.said.won', { count: won }),
      drawn: t('simulate.said.drawn', { count: drawn }),
      lost: t('simulate.said.lost', { count: lost }),
    })
    const places = t('simulate.said.places').split(',')
    const position = t('simulate.said.position', { place: places[after.position - 1] })
    await expect(said).toHaveText(`${stopLineText} ${summary} ${position}`)
  } finally {
    await context.close()
  }
})
