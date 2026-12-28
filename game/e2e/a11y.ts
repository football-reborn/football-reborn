// The accessibility measure for the game's screens (G374): axe-core on the screen and its visible same-origin frames, plus the
// checks the device's voice control depends on: a control's accessible name holding the text it shows, a control with no name, a
// pointer that is no control, and touch targets under 24 px. It only reports; a caller decides what to do with the findings.
import { createRequire } from 'node:module'

import type { Frame, Page } from '@playwright/test'

const require = createRequire(import.meta.url)
const AXE_PATH = require.resolve('axe-core/axe.min.js')

export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] as const

export interface AxeNode {
  target: string
  html: string
  summary: string
}

export interface AxeViolation {
  id: string
  impact: string | null
  help: string
  count: number
  nodes: AxeNode[]
}

export interface LabelMismatch {
  selector: string
  text: string
  ariaLabel: string
}

export interface UnnamedControl {
  selector: string
  html: string
}

export interface PointerOnly {
  selector: string
  html: string
  text?: string
}

export interface SmallTarget {
  selector: string
  width: number
  height: number
  html: string
}

export interface AuditResult {
  screen: string
  size: string
  title: string
  h1: string[]
  focus: string | null
  violations: AxeViolation[]
  labelMismatch: LabelMismatch[]
  unnamed: { controls: UnnamedControl[]; pointerOnly: PointerOnly[] }
  smallTargets: SmallTarget[]
}

/** A short description of the document's focused element, including the active element inside a same-origin frame. */
async function focusOf(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const selectorOf = (el: Element): string => {
      const own = el.getAttribute('data-testid')
      if (own) return `[data-testid="${own}"]`
      const anc = el.closest('[data-testid]')
      const prefix = anc ? `[data-testid="${anc.getAttribute('data-testid')}"] ` : ''
      if (el.id) return `${prefix}#${CSS.escape(el.id)}`
      const tag = el.tagName.toLowerCase()
      const classes = [...el.classList].filter((c) => c && !c.startsWith('sc-')).slice(0, 2)
      return `${prefix}${tag}${classes.map((c) => `.${CSS.escape(c)}`).join('')}`
    }
    const describe = (el: Element | null): string => {
      if (!el || el === document.body) return 'body'
      if (el === document.documentElement) return 'html'
      const text = ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
      return `${selectorOf(el)}${text ? ` "${text}"` : ''}`
    }
    const active = document.activeElement
    if (!active) return null
    if (active.tagName === 'IFRAME') {
      const inner = (active as HTMLIFrameElement).contentDocument?.activeElement ?? null
      return `${selectorOf(active)} >>> ${describe(inner)}`
    }
    return describe(active)
  })
}

/** Wait for fonts, finite animations (capped at 2.5 s) and two frames, so the screen is at rest before the audit. */
async function settle(frame: Frame): Promise<void> {
  await frame.evaluate(async () => {
    const timeout = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
    if (document.fonts?.ready) await Promise.race([document.fonts.ready.then(() => undefined), timeout(2500)])
    const finite = (document.getAnimations?.() ?? []).filter((a) => {
      const timing = a.effect?.getComputedTiming()
      return timing && Number.isFinite(timing.endTime as number)
    })
    if (finite.length > 0) {
      await Promise.race([Promise.all(finite.map((a) => a.finished.catch(() => undefined))), timeout(2500)])
    }
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  })
}

interface FrameInfo { frame: Frame; label: string }

/** The main frame and the visible, same-origin child frames (the intro and match frames, never a hidden or cross-origin one). */
async function visibleFrames(page: Page): Promise<FrameInfo[]> {
  const main = page.mainFrame()
  const origin = (() => { try { return new URL(page.url()).origin } catch { return '' } })()
  const out: FrameInfo[] = [{ frame: main, label: '' }]
  for (const frame of page.frames()) {
    if (frame === main) continue
    let label = ''
    let hidden = true
    // a frame that is gone or navigating while the audit reads it is an audit fault, never a screen with nothing to report
    const handle = await frame.frameElement()
    const info = await handle.evaluate((el) => {
      const f = el as HTMLIFrameElement
      const rect = f.getBoundingClientRect()
      const style = getComputedStyle(f)
      const h = f.hidden || f.inert || f.getAttribute('aria-hidden') === 'true'
        || f.closest('[hidden], [inert], [aria-hidden="true"]') !== null
        || style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse'
        || rect.width <= 0 || rect.height <= 0
      return { hidden: h, label: f.dataset.testid || f.id || f.name || 'frame' }
    })
    await handle.dispose()
    hidden = info.hidden
    label = info.label
    if (hidden) continue
    let sameOrigin = false
    try { sameOrigin = new URL(frame.url()).origin === origin } catch { sameOrigin = false }
    if (!sameOrigin) continue
    out.push({ frame, label })
  }
  return out
}

async function injectAxe(frame: Frame): Promise<void> {
  const present = await frame.evaluate(() => typeof (window as unknown as { axe?: unknown }).axe !== 'undefined')
  if (!present) await frame.addScriptTag({ path: AXE_PATH })
}

interface FrameAxe {
  id: string
  impact: string | null
  help: string
  nodes: { target: string; html: string; summary: string }[]
}

async function axeFrame(frame: Frame): Promise<FrameAxe[]> {
  await injectAxe(frame)
  return await frame.evaluate(async (tags) => {
    const axe = (window as unknown as { axe: { run: (ctx: Document, opts: unknown) => Promise<{ violations: unknown[] }> } }).axe
    const result = await axe.run(document, { runOnly: { type: 'tag', values: tags }, iframes: false, resultTypes: ['violations'], rules: { 'label-content-name-mismatch': { enabled: false } } })
    const violations = result.violations as {
      id: string; impact: string | null; help: string
      nodes: { target: unknown; html: string; failureSummary?: string; any?: { message?: string }[] }[]
    }[]
    // a row under the sticky foot or a sheet's bar is reached by scrolling: only a target small by itself is a fault
    const inView = (v: (typeof violations)[number]) => ({ ...v, nodes: v.nodes.filter((n) => v.id !== 'target-size' || !/obscured/.test(n.failureSummary ?? '')) })
    return violations.map(inView).filter((v) => v.nodes.length > 0).map((v) => ({
      id: v.id, impact: v.impact, help: v.help,
      nodes: v.nodes.map((n) => {
        const target = Array.isArray(n.target)
          ? n.target.map((t) => (Array.isArray(t) ? t.join(' ') : String(t))).join(' ')
          : String(n.target)
        return {
          target,
          html: n.html.slice(0, 200),
          summary: (n.failureSummary ?? n.any?.[0]?.message ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
        }
      }),
    }))
  }, [...AXE_TAGS])
}

interface FrameCustom {
  h1: string[]
  labelMismatch: LabelMismatch[]
  unnamed: { controls: UnnamedControl[]; pointerOnly: PointerOnly[] }
  smallTargets: SmallTarget[]
}

async function customFrame(frame: Frame): Promise<FrameCustom> {
  return frame.evaluate(() => {
    const CONTROL = 'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"], [role="link"], [role="menuitem"], [role="combobox"], [role="slider"]'
    const selectorOf = (el: Element): string => {
      const own = el.getAttribute('data-testid')
      if (own) return `[data-testid="${own}"]`
      const anc = el.closest('[data-testid]')
      const prefix = anc ? `[data-testid="${anc.getAttribute('data-testid')}"] ` : ''
      if (el.id) return `${prefix}#${CSS.escape(el.id)}`
      const tag = el.tagName.toLowerCase()
      const classes = [...el.classList].filter((c) => c && !c.startsWith('sc-')).slice(0, 2)
      return `${prefix}${tag}${classes.map((c) => `.${CSS.escape(c)}`).join('')}`
    }
    const visible = (el: Element): boolean => {
      if (el.closest('[hidden], [inert], [aria-hidden="true"], .sr-only')) return false
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) return false
      const cs = getComputedStyle(el)
      return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.visibility !== 'collapse' && cs.opacity !== '0'
    }
    const htmlOf = (el: Element) => el.outerHTML.replace(/\s+/g, ' ').trim().slice(0, 200)
    const fold = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()
    /** The texts a control shows, in order, without the drawn signs that hold no letter or digit. */
    const shownTexts = (el: Element): string[] => {
      const out: string[] = []
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const text = (n.textContent ?? '').replace(/\s+/g, ' ').trim()
        if (/[\p{L}\p{N}]/u.test(text) && n.parentElement && (n.parentElement === el || visible(n.parentElement))) out.push(text)
      }
      return out
    }
    const labelledBy = (el: Element): string => {
      const ids = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
      if (ids.length === 0) return ''
      return ids.map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim()
    }
    const visibleText = (el: Element): string => {
      if (el instanceof HTMLInputElement) return ['button', 'submit', 'reset'].includes(el.type) ? el.value : ''
      if (el instanceof HTMLTextAreaElement) return ''
      if (el instanceof HTMLSelectElement) return ''
      return ((el as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim()
    }
    const accessibleName = (el: Element): string => {
      const axe = (window as unknown as { axe?: { commons?: { text?: { accessibleText?: (el: Element) => string } } } }).axe
      try {
        const name = axe?.commons?.text?.accessibleText?.(el)
        if (typeof name === 'string' && name.trim()) return name.trim()
      } catch { /* fall through */ }
      const label = (el.getAttribute('aria-label') ?? '').trim()
      if (label) return label
      const by = labelledBy(el)
      if (by) return by
      if (el instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(el.type)) return el.value.trim()
      if (el instanceof HTMLInputElement && el.type !== 'hidden') {
        const labels = (el.labels ? [...el.labels].map((l) => l.textContent ?? '').join(' ') : '').replace(/\s+/g, ' ').trim()
        if (labels) return labels
        if (el.placeholder.trim()) return el.placeholder.trim()
      }
      return ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim()
    }
    const controls = [...document.querySelectorAll<HTMLElement>(CONTROL)].filter(visible)
    const labelMismatch: { selector: string; text: string; ariaLabel: string }[] = []
    const unnamedControls: { selector: string; html: string }[] = []
    const smallTargets: { selector: string; width: number; height: number; html: string }[] = []
    for (const el of controls) {
      const text = visibleText(el)
      const ariaLabel = (el.getAttribute('aria-label') ?? '').trim()
      const by = labelledBy(el)
      const label = ariaLabel || by
      // the name holds every text the control shows, so that it is read out and can be said; it starts with the first word of them
      // (a shirt number, an amount or a sign may come later)
      const plain = (t: string) => fold(t).replace(/[^\p{L}\p{N}.,:%/\s-]/gu, ' ').replace(/\s+/g, ' ').trim()
      const name = plain(label)
      const shown = label && text ? shownTexts(el).map(plain) : []
      // a switch shows only its state: its name leads with what it switches. A one-letter position code may lead the row when
      // the name starts with it; otherwise the first word of two letters or more is the lead (a one-letter captain's mark is not).
      const firstAlpha = shown.find((t) => /\p{L}/u.test(t))
      const lead = el.getAttribute('role') === 'switch' ? undefined
        : firstAlpha && name.startsWith(firstAlpha) ? firstAlpha : shown.find((t) => /\p{L}{2}/u.test(t))
      const missing = shown.filter((t) => (t === lead ? !name.startsWith(t) : !name.includes(t)))
      if (missing.length > 0) labelMismatch.push({ selector: selectorOf(el), text: missing.join(' | '), ariaLabel: label })
      if (!accessibleName(el)) unnamedControls.push({ selector: selectorOf(el), html: htmlOf(el) })
      const r = el.getBoundingClientRect()
      if (r.width < 24 || r.height < 24) {
        smallTargets.push({ selector: selectorOf(el), width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10, html: htmlOf(el) })
      }
    }
    const pointerCandidates: HTMLElement[] = []
    for (const el of document.querySelectorAll<HTMLElement>('*')) {
      if (el === document.documentElement || el === document.body) continue
      if (!visible(el)) continue
      if (el.closest(CONTROL)) continue
      if (el.querySelector(CONTROL)) continue
      const label = el.closest('label')
      if (label?.querySelector(CONTROL)) continue
      if (getComputedStyle(el).cursor !== 'pointer') continue
      pointerCandidates.push(el)
    }
    const pointerOnly = pointerCandidates
      .filter((el) => !pointerCandidates.some((other) => other !== el && other.contains(el)))
      .map((el) => {
        const text = ((el as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
        return { selector: selectorOf(el), html: htmlOf(el), ...(text ? { text } : {}) }
      })
    const h1 = [...document.querySelectorAll('h1')]
      .map((el) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
    return { h1, labelMismatch, unnamed: { controls: unnamedControls, pointerOnly }, smallTargets }
  })
}

/** The accessible name of every visible control in the page and its visible same-origin frames. */
export async function controlNames(page: Page): Promise<{ name: string; selector: string }[]> {
  const out: { name: string; selector: string }[] = []
  for (const { frame, label } of await visibleFrames(page)) {
    await injectAxe(frame)
    const names = await frame.evaluate(() => {
      const CONTROL = 'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"], [role="link"], [role="menuitem"], [role="combobox"], [role="slider"]'
      const selectorOf = (el: Element): string => {
        const own = el.getAttribute('data-testid')
        if (own) return `[data-testid="${own}"]`
        if (el.id) return `#${CSS.escape(el.id)}`
        return el.tagName.toLowerCase()
      }
      const visible = (el: Element): boolean => {
        if (el.closest('[hidden], [inert], [aria-hidden="true"], .sr-only')) return false
        const r = el.getBoundingClientRect()
        if (r.width <= 0 || r.height <= 0) return false
        const cs = getComputedStyle(el)
        return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.visibility !== 'collapse' && cs.opacity !== '0'
      }
      const labelledBy = (el: Element): string => {
        const ids = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
        if (ids.length === 0) return ''
        return ids.map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim()
      }
      const accessibleName = (el: Element): string => {
        const axe = (window as unknown as { axe?: { commons?: { text?: { accessibleText?: (el: Element) => string } } } }).axe
        try {
          const name = axe?.commons?.text?.accessibleText?.(el)
          if (typeof name === 'string' && name.trim()) return name.trim()
        } catch { /* fall through */ }
        const label = (el.getAttribute('aria-label') ?? '').trim()
        if (label) return label
        const by = labelledBy(el)
        if (by) return by
        if (el instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(el.type)) return el.value.trim()
        if (el instanceof HTMLInputElement && el.type !== 'hidden') {
          const labels = (el.labels ? [...el.labels].map((l) => l.textContent ?? '').join(' ') : '').replace(/\s+/g, ' ').trim()
          if (labels) return labels
          if (el.placeholder.trim()) return el.placeholder.trim()
        }
        return ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim()
      }
      return [...document.querySelectorAll<HTMLElement>(CONTROL)].filter(visible)
        .map((el) => ({ name: accessibleName(el), selector: selectorOf(el) }))
        .filter((x) => x.name)
    })
    for (const n of names) out.push({ name: n.name, selector: label ? `${label} >>> ${n.selector}` : n.selector })
  }
  return out
}

/** Audit one screen at the page's current size and return what axe and the custom checks found. */
export async function auditScreen(page: Page, screen: string): Promise<AuditResult> {
  // the heading takes the focus just after the screen is painted
  await page.waitForFunction(() => document.activeElement !== null && document.activeElement !== document.body, undefined, { timeout: 1_500 }).catch(() => {})
  const focus = await focusOf(page)
  const size = (() => {
    const vp = page.viewportSize()
    return vp ? `${vp.width}x${vp.height}` : ''
  })()
  const title = await page.title()
  const frames = await visibleFrames(page)
  const violations = new Map<string, AxeViolation>()
  const h1: string[] = []
  const labelMismatch: LabelMismatch[] = []
  const unnamed = { controls: [] as UnnamedControl[], pointerOnly: [] as PointerOnly[] }
  const smallTargets: SmallTarget[] = []
  const prefixed = (label: string, selector: string) => (label ? `${label} >>> ${selector}` : selector)
  for (const { frame, label } of frames) {
    await settle(frame)
    const axe = await axeFrame(frame)
    for (const v of axe) {
      let entry = violations.get(v.id)
      if (!entry) {
        entry = { id: v.id, impact: v.impact, help: v.help, count: 0, nodes: [] }
        violations.set(v.id, entry)
      }
      entry.count += v.nodes.length
      for (const n of v.nodes) {
        if (entry.nodes.length >= 5) break
        entry.nodes.push({ target: prefixed(label, n.target), html: n.html, summary: n.summary })
      }
    }
    const custom = await customFrame(frame)
    for (const t of custom.h1) if (!h1.includes(t)) h1.push(t)
    for (const m of custom.labelMismatch) labelMismatch.push({ ...m, selector: prefixed(label, m.selector) })
    for (const c of custom.unnamed.controls) unnamed.controls.push({ ...c, selector: prefixed(label, c.selector) })
    for (const p of custom.unnamed.pointerOnly) unnamed.pointerOnly.push({ ...p, selector: prefixed(label, p.selector) })
    for (const s of custom.smallTargets) smallTargets.push({ ...s, selector: prefixed(label, s.selector) })
  }
  return {
    screen,
    size,
    title,
    h1,
    focus,
    violations: [...violations.values()].sort((a, b) => a.id.localeCompare(b.id)),
    labelMismatch,
    unnamed,
    smallTargets,
  }
}
