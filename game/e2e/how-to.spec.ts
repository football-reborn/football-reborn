// specs/game-ui-start.tsv UI-3484 and UI-3485: the How to play page opened from Start and from Home's foot. UI-3484 reads Start's
// two keys and two link keys, opens the page at the phone and the MatePad in both orientations, finds every section closed, each
// summary at least 44 px high with a visible chevron, opens each section and checks its text, points and picture stay inside the
// screen with no placeholder left over and no sideways scroll, then Back to Start. UI-3485 opens it from Home on seed e2e-2,
// audits the screen, tabs through every summary's focus mark and returns to Home with Back. No screenshots.
import { expect, test, type Page } from '@playwright/test'

import { HOW_TO_GROUPS, HOW_TO_PICTURES } from '../src/app/how-to.ts'
import { en } from '../src/i18n/en.ts'
import { auditScreen } from './a11y.ts'
import { newChosenContext } from './context.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { bootReady, homeOnSeed } from './flow.ts'

const CATALOGUE: Record<string, string> = en
const SECTIONS = HOW_TO_GROUPS.flatMap((group) => group.sections)
const SIZES = [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE], ['portrait', MATEPAD_PORTRAIT]] as const

/** The document and body have no sideways scroll. */
async function expectNoSideways(page: Page, tag: string): Promise<void> {
  const scroll = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, bodyWidth: document.body.scrollWidth, innerWidth }))
  expect(scroll.scrollWidth, `${tag}: no sideways scroll`).toBeLessThanOrEqual(scroll.innerWidth)
  expect(scroll.bodyWidth, `${tag}: body no sideways scroll`).toBeLessThanOrEqual(scroll.innerWidth)
}

interface ActiveInfo {
  skip: boolean; testid: string | null; tag: string; text: string; inViewport: boolean; underFoot: boolean; visual: boolean
}

/** The focused element with the keyboard checks' readings: in view, clear of the foot, and visibly changed by its focus mark. */
async function activeInfo(page: Page): Promise<ActiveInfo | null> {
  return page.evaluate(() => {
    const top = document.activeElement as HTMLElement | null
    if (!top) return null
    const el = top
    if (el === document.body || el === document.documentElement) return { skip: true, testid: null, tag: 'body', text: '', inViewport: true, underFoot: false, visual: false }
    const rect = el.getBoundingClientRect()
    const inViewport = rect.left >= -0.5 && rect.top >= -0.5 && rect.right <= window.innerWidth + 0.5 && rect.bottom <= window.innerHeight + 0.5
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
        if (rect.left < fr.right && rect.right > fr.left && rect.top < fr.bottom && rect.bottom > fr.top) { underFoot = true; break }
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
      tag: el.tagName.toLowerCase(),
      text: ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
      inViewport,
      underFoot,
      visual,
    }
  })
}

test('UI-3484: How to play opens from Start with every section closed, each opens inside the screen, and Back returns to Start at the phone and the MatePad', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  for (const [tag, device] of SIZES) {
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await page.goto('/')
      await bootReady(page)
      await expect(page.getByTestId('screen-start')).toBeVisible()

      for (const id of ['btn-new-career', 'btn-quick-start']) {
        const key = page.getByTestId(id)
        await expect(key, `${tag}: ${id} visible`).toBeVisible()
        await expect(key, `${tag}: ${id} is a btn`).toHaveClass(/(^|\s)btn(\s|$)/)
      }
      for (const id of ['btn-how-to', 'btn-start-intro', 'btn-import-career']) {
        const key = page.getByTestId(id)
        await expect(key, `${tag}: ${id} visible`).toBeVisible()
        await expect(key, `${tag}: ${id} is a link key`).toHaveClass(/(^|\s)link-key(\s|$)/)
        await expect(key, `${tag}: ${id} is not a btn`).not.toHaveClass(/(^|\s)btn(\s|$)/)
      }
      // the three links one under the other on the phone, on one row on the MatePad, in German, the longest, and in English
      for (const lang of ['de', 'en']) {
        await page.evaluate((l) => localStorage.setItem('fr-lang', l), lang)
        await page.reload()
        await bootReady(page)
        await expect(page.locator('html')).toHaveAttribute('lang', lang)
        const links = await Promise.all(['btn-how-to', 'btn-start-intro', 'btn-import-career'].map(async (id) => (await page.getByTestId(id).boundingBox())!))
        for (let i = 1; i < links.length; i++) {
          if (tag === 'phone') expect(links[i]!.y, `${tag} ${lang}: link ${i} under the one before`).toBeGreaterThanOrEqual(links[i - 1]!.y + links[i - 1]!.height - 0.5)
          else expect(Math.abs(links[i]!.y - links[0]!.y), `${tag} ${lang}: link ${i} on the first's row`).toBeLessThanOrEqual(1)
        }
      }
      await expectNoSideways(page, tag)

      await page.getByTestId('btn-how-to').tap()
      await expect(page.getByTestId('screen-how-to')).toBeVisible()
      await expect(page.getByTestId('screen-how-to').locator('h1')).toHaveText(CATALOGUE['how.title']!)
      await expect(page.locator('details[data-testid^="how-"]')).toHaveCount(SECTIONS.length)

      for (const section of SECTIONS) {
        const details = page.getByTestId(`how-${section.id}`)
        await expect(details, `${tag} ${section.id}: closed at first`).toHaveJSProperty('open', false)
        const summary = page.getByTestId(`how-${section.id}-summary`)
        await expect(summary.locator('h3'), `${tag} ${section.id}: heading`).toHaveText(CATALOGUE[section.title]!)
        const box = await summary.boundingBox()
        expect(box, `${tag} ${section.id}: summary box`).not.toBeNull()
        expect(box!.height, `${tag} ${section.id}: summary at least 44 px`).toBeGreaterThanOrEqual(44)
        const mark = summary.locator('.how-mark')
        await expect(mark, `${tag} ${section.id}: chevron visible`).toBeVisible()
        const markBox = await mark.boundingBox()
        expect(markBox && markBox.width > 0 && markBox.height > 0, `${tag} ${section.id}: chevron has a box`).toBe(true)
      }

      for (const section of SECTIONS) {
        const details = page.getByTestId(`how-${section.id}`)
        const summary = page.getByTestId(`how-${section.id}-summary`)
        await summary.tap()
        await expect(details, `${tag} ${section.id}: open after tap`).toHaveJSProperty('open', true)
        await expect(details.locator('.how-body'), `${tag} ${section.id}: body visible`).toBeVisible()
        await expect(page.locator('.how-section[open]'), `${tag} ${section.id}: the only one open`).toHaveCount(1)
        // the title at the top of the screen, or the page at its end
        await expect.poll(async () => summary.evaluate((el) => {
          const y = el.getBoundingClientRect().top, root = document.documentElement
          return y >= 0 && (y <= 12 || (root.scrollTop + window.innerHeight >= root.scrollHeight - 1 && y < window.innerHeight))
        }), { message: `${tag} ${section.id}: the title at the top` }).toBe(true)
        if (section.text) await expect(details.locator('.how-text'), `${tag} ${section.id}: text`).toHaveCount(1)
        if (section.points) await expect(details.locator('.how-points li'), `${tag} ${section.id}: points`).toHaveCount(section.points.length)
        expect(await details.innerText(), `${tag} ${section.id}: no placeholder left`).not.toMatch(/\{[A-Za-z]\w*\}/)
        const overflow = await details.evaluate((node) => {
          const vw = window.innerWidth
          const bad: string[] = []
          for (const child of node.querySelectorAll<HTMLElement>('.how-text, .how-points, .how-points li, .how-pic')) {
            const r = child.getBoundingClientRect()
            if (r.left < -0.5 || r.right > vw + 0.5) bad.push(`${child.className} ${r.left.toFixed(1)}..${r.right.toFixed(1)}`)
          }
          return bad
        })
        expect(overflow, `${tag} ${section.id}: content inside the screen`).toEqual([])
        if (section.picture) {
          const picture = details.getByTestId(`how-pic-${section.picture}`)
          await expect(picture, `${tag} ${section.id}: picture visible`).toBeVisible()
          await expect(picture, `${tag} ${section.id}: picture role`).toHaveAttribute('role', 'img')
          await expect(picture, `${tag} ${section.id}: picture label`).toHaveAttribute('aria-label', CATALOGUE[HOW_TO_PICTURES[section.picture]]!)
          const box = await picture.boundingBox()
          expect(box, `${tag} ${section.id}: picture box`).not.toBeNull()
          expect(box!.width, `${tag} ${section.id}: picture at most 420 px`).toBeLessThanOrEqual(420.5)
          expect(box!.x, `${tag} ${section.id}: picture inside the left edge`).toBeGreaterThanOrEqual(-0.5)
          expect(box!.x + box!.width, `${tag} ${section.id}: picture inside the right edge`).toBeLessThanOrEqual(device.viewport.width + 0.5)
        } else {
          await expect(details.locator('.how-pic'), `${tag} ${section.id}: no picture`).toHaveCount(0)
        }
      }
      await expectNoSideways(page, tag)

      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-start')).toBeVisible()
    } finally {
      await context.close()
    }
  }
})

test('UI-3486: in How to play a section opened below the open one scrolls smoothly to its title without a jump first, and at once under reduced motion', async ({ browser, baseURL }) => {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    const context = await newChosenContext(browser, { ...PHONE, baseURL, reducedMotion })
    const page = await context.newPage()
    try {
      await page.goto('/')
      await bootReady(page)
      await page.getByTestId('btn-how-to').tap()
      const first = page.getByTestId(`how-${SECTIONS[2]!.id}-summary`), next = page.getByTestId(`how-${SECTIONS[3]!.id}-summary`)
      await first.tap()
      const top = () => next.evaluate((el) => el.getBoundingClientRect().top)
      await next.scrollIntoViewIfNeeded()
      await expect.poll(async () => { const a = await top(); await page.waitForTimeout(150); return Math.abs(await top() - a) }).toBeLessThan(1)
      // the title's place at each frame of the second after the tap
      const way = await next.evaluate((el: HTMLElement) => new Promise<number[]>((done) => {
        const at = [el.getBoundingClientRect().top], t0 = performance.now()
        const frame = () => { at.push(el.getBoundingClientRect().top); if (performance.now() - t0 > 1500) done(at); else requestAnimationFrame(frame) }
        el.click()
        requestAnimationFrame(frame)
      }))
      const from = way[0]!, places = new Set(way.map((y) => Math.round(y))).size
      expect(from, `${reducedMotion}: the title starts away from the top`).toBeGreaterThan(150)
      expect(Math.abs(way.at(-1)! - 8), `${reducedMotion}: the title ends at the top`).toBeLessThanOrEqual(4)
      if (reducedMotion === 'reduce') expect(places, 'reduced motion: one move').toBeLessThanOrEqual(2)
      else {
        expect(places, 'smooth: many places on the way').toBeGreaterThan(6)
        expect(from - way[1]!, 'no jump in the first frame').toBeLessThan(60)
        expect(Math.min(...way), 'never above its final place').toBeGreaterThanOrEqual(4)
        for (let i = 1; i < way.length; i++) expect(way[i]!, `frame ${i}: always upwards`).toBeLessThanOrEqual(way[i - 1]! + 1)
      }
    } finally {
      await context.close()
    }
  }
})

test('UI-3485: How to play opens from Home\'s foot under Feedback, passes the screen audit, shows a focus mark on every summary, and Back returns to Home', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await homeOnSeed(page, 'e2e-2')
    await expect(page.getByTestId('screen-home')).toBeVisible()
    const foot = page.getByTestId('home-language')
    const link = foot.getByTestId('link-how-to')
    await expect(link).toBeVisible()
    await expect(link).toHaveText(CATALOGUE['how.title']!)
    const underFeedback = await foot.evaluate((el) => {
      const how = el.querySelector('[data-testid="link-how-to"]')
      const feedback = el.querySelector('[data-testid="link-feedback"]')
      if (!how || !feedback) return null
      return !!(feedback.compareDocumentPosition(how) & Node.DOCUMENT_POSITION_FOLLOWING)
    })
    if (underFeedback !== null) expect(underFeedback, 'How to play under Feedback').toBe(true)

    await link.tap()
    await expect(page.getByTestId('screen-how-to')).toBeVisible()
    const result = await auditScreen(page, 'how-to')
    expect(result.violations, 'axe violations').toEqual([])
    expect(result.labelMismatch, 'label mismatch').toEqual([])
    expect(result.unnamed.controls, 'unnamed controls').toEqual([])
    expect(result.unnamed.pointerOnly, 'pointer-only rows').toEqual([])
    expect(result.smallTargets, 'small targets').toEqual([])
    expect(result.h1.length, 'one h1').toBe(1)
    expect(result.h1[0]!.toLowerCase(), 'h1 is the page title').toBe(CATALOGUE['how.title']!.toLowerCase())
    expect(result.title).toBe(`${CATALOGUE['how.title']!} · ${CATALOGUE['app.title']!}`)
    expect(result.focus, 'focus off the body').not.toBeNull()
    expect(result.focus).not.toBe('body')

    for (let i = 0; i < SECTIONS.length; i++) {
      const section = SECTIONS[i]!
      await page.keyboard.press('Tab')
      const info = await activeInfo(page)
      expect(info, `focus stop ${i + 1}`).not.toBeNull()
      expect(info!.skip, `focus stop ${i + 1} is not the body`).toBe(false)
      expect(info!.testid, `focus stop ${i + 1} is the ${section.id} summary`).toBe(`how-${section.id}-summary`)
      expect(info!.inViewport, `focus stop ${i + 1} in view`).toBe(true)
      expect(info!.underFoot, `focus stop ${i + 1} clear of the foot`).toBe(false)
      expect(info!.visual, `focus stop ${i + 1} has a visible focus mark`).toBe(true)
    }

    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  } finally {
    await context.close()
  }
})
