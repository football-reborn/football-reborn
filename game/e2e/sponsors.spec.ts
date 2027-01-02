// specs/game-ui-sponsors.tsv UI-850…UI-852, UI-854, UI-856…UI-858, UI-861, UI-862, UI-1246, UI-3495; runtime-design §12.10: the shirt
// sponsors' names, logos and links come from the publisher's list (SPONSORS_URL of game/test/settings.env), answered here, never by
// the website. One career on seed e2e-1 on the phone (360×780, DPR 3): it reads a list that names every slot, with a logo and a
// link each (UI-850, UI-857), shows the kept list offline (UI-851), takes a list that renames its slot with a logo that is missing
// (UI-854), then the build's own list on the pre-match's shirts, where each club's sponsor's logo is printed across its chest, and
// on the match page's boards, with no sponsor in its head (UI-858), each place measured at the phone and the MatePad landscape
// (UI-861). A list that gives the user's club's slot a logo with transparency and a link prints the logo on its club's pre-match
// shirt in the print colour, the print opening its site in a new tab, while a slot with no logo and no link prints its name
// (UI-1246). The pre-match's first frame draws both shirts with their logos (UI-3495). Start reads the list again after an hour (UI-856); a career that never read a list shows the build's default
// (UI-852). A career on seed e2e-5, whose sponsor contract ends with season 1, is simulated to season 2, whose first issue puts
// the sponsor news on the Home, measured at both sizes (UI-862).
import { expect, test, type BrowserContext, type Page, type Request, type Route } from '@playwright/test'

import { TEST_ENV } from '../test/settings.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, bootReady, goKey, homeAfter, homeSettled, inWindow, newCareer, nextWindowDay, runStarted, setSimulateSwitches } from './flow.ts'
import { newChosenContext } from './context.ts'
import { buildLogo, buildSponsors } from './sponsors-list.ts'

const SEED = 'e2e-1'
/** UI-862: the seed whose user's club starts with a sponsor contract ending with season 1 (WM-239), slot 23, which has a logo and a link. */
const NOTICE_SEED = 'e2e-5'
const LIST_URL = TEST_ENV.SPONSORS_URL!
const ORIGIN = new URL(LIST_URL).origin
const DOMAIN = new URL(LIST_URL).hostname
const CACHE = 'fr-sponsors-v1'
const SLOTS = 48
const FRAME = '[data-testid="match-frame"]'
const SIZES = [{ name: 'phone', ...PHONE.viewport }, { name: 'matepad', ...MATEPAD_LANDSCAPE.viewport }]

interface Entry { slot: number; name: string; logo?: string; link?: string }
interface List { version: number; sponsors: Entry[] }

/** A list that names every slot, each with its own logo and link. */
const LIST_A: List = {
  version: 1,
  sponsors: Array.from({ length: SLOTS }, (_, slot) => ({ slot, name: `Testline ${slot}`, logo: `/sponsors/test-${slot}.svg`, link: `https://sponsor-${slot}.example/` })),
}
const testLogo = (label: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100"><rect width="400" height="100" fill="#1d1712"/><text x="200" y="66" font-family="sans-serif" font-size="44" text-anchor="middle" fill="#f2e8d8">${label}</text></svg>`
/** UI-1246: a transparent mark (no background rect), a triangle and a rounded bar in two colours, with no text. */
const markLogo = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100"><polygon points="40,80 90,20 140,80" fill="#1d1712"/><rect x="170" y="30" width="190" height="40" rx="8" fill="#c8452c"/></svg>'

/** What the website answers in a row: a list, or nothing at all (offline); the logos named in `missing` answer 404. */
interface Site { list: List | 'offline'; missing: Set<string>; logos: 'test' | 'default'; asked: Request[]; popups: Record<string, string>[] }

async function serveSite(context: BrowserContext, site: Site, gameOrigin: string): Promise<void> {
  const cors = { 'access-control-allow-origin': gameOrigin }
  await context.route(`${ORIGIN}/**`, async (route: Route) => {
    const path = new URL(route.request().url()).pathname
    if (site.list === 'offline') return route.abort('internetdisconnected')
    if (path === '/sponsors.json') return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(site.list) })
    if (path.startsWith('/sponsors/') && !site.missing.has(path)) {
      const file = path.slice('/sponsors/'.length)
      if (/^mark-\d+\.svg$/.test(file)) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/svg+xml' }, body: markLogo })
      if (site.logos === 'test' && /^test-\d+\.svg$/.test(file)) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/svg+xml' }, body: testLogo(file.replace(/\D/g, '')) })
      if (site.logos === 'default') {
        const body = buildLogo(file)
        if (body) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': file.endsWith('.png') ? 'image/png' : 'image/svg+xml' }, body })
      }
    }
    return route.fulfill({ status: 404, headers: cors, body: 'not found' })
  })
  // a sponsor's page, opened from its link: a blank page, its request's headers kept
  await context.route(/^https:\/\/sponsor-\d+\.example\//, async (route) => {
    site.popups.push(await route.request().allHeaders())
    return route.fulfill({ status: 200, headers: { 'content-type': 'text/html' }, body: '<!doctype html><title>sponsor</title>' })
  })
  context.on('request', (r) => { if (r.url().startsWith(`${ORIGIN}/`)) site.asked.push(r) })
}

/** The names of the answers the game keeps in its sponsors' cache. */
const kept = (page: Page): Promise<string[]> =>
  page.evaluate(async (name) => (await (await caches.open(name)).keys()).map((r) => r.url), CACHE)

/** The kept list's name for `slot`, read from the cache. */
const keptName = (page: Page, slot: number): Promise<string | null> =>
  page.evaluate(async ([name, url, s]) => {
    const r = await (await caches.open(name as string)).match(url as string)
    if (!r) return null
    const list = await r.json() as List
    return list.sponsors.find((e) => e.slot === s)?.name ?? null
  }, [CACHE, LIST_URL, slot] as const)

/** Start → the first coach → Draw all → the suggested club → Start career → Auto-complete → Home on summer-window day 1. */
async function toHome(page: Page): Promise<void> {
  await newCareer(page)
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

/** The phases of the careers saved on the device (runtime-design §13: the draft's end is saved once the window day ahead is computed). */
const savedPhases = (page: Page): Promise<string[]> =>
  page.evaluate(() => new Promise<string[]>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onupgradeneeded = () => { for (const s of ['snapshots', 'careers', 'counters']) req.result.createObjectStore(s) }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('careers'), all = tx.objectStore('careers').getAll()
      tx.oncomplete = () => { db.close(); resolve((all.result as { meta: { phase: string } }[]).map((p) => p.meta.phase)) }
      tx.onerror = () => reject(tx.error)
    }
  }))

/** The page loaded again (its leave dialog accepted) once the career is saved past its draft, and the career opened from Start's list. */
async function reloadCareer(page: Page): Promise<void> {
  await expect.poll(async () => (await savedPhases(page)).some((p) => p !== 'draft'), { timeout: 60_000 }).toBe(true)
  await page.reload()
  await bootReady(page)
  await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
  await page.locator('[data-testid^="btn-resume-"]').first().tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

/** Home's matchday card: the pre-match on matchday 1, advancing the window day by day until it is offered. */
async function toMatchday(page: Page): Promise<void> {
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) break
    await nextWindowDay(page)
  }
}

/** The Home's next matchday, then its pre-match, ready. */
async function toPreMatch(page: Page): Promise<void> {
  await toMatchday(page)
  await goKey(page, 'play-matchday').tap()
  await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true')
}

/** Market ▸ Finances, the sponsor's contract on screen. */
async function openFinances(page: Page): Promise<void> {
  await page.getByTestId('tab-market').tap()
  await page.getByTestId('tab-market-finances').tap()
  await expect(page.getByTestId('finances-sponsor')).toBeVisible()
}

/** An image shown and drawn: loaded, with a width. */
const drawn = (img: ReturnType<Page['getByTestId']>) => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)

/** What runs out of the viewport at the current size: the page wider than the window, or a sponsor's mark outside it. */
async function overflow(page: Page, where: string, frame = false): Promise<string[]> {
  const measure = (sel: string) => {
    const width = document.documentElement.clientWidth
    const out: string[] = []
    if (document.documentElement.scrollWidth > width) out.push(`page ${document.documentElement.scrollWidth} > ${width}`)
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect()
      if (r.width === 0) continue
      if (r.right > width + 0.5 || r.left < -0.5) out.push(`${el.dataset.testid ?? el.className}: ${Math.round(r.left)}…${Math.round(r.right)} of ${width}`)
    }
    return out
  }
  const sel = '[data-brand]'
  const inFrame = frame ? await (await page.locator(FRAME).elementHandle())?.contentFrame() : null
  const found = inFrame ? await inFrame.evaluate(measure, sel) : await page.evaluate(measure, sel)
  if (frame && !inFrame) found.push('the match page is not open')
  return found.map((f) => `${where}: ${f}`)
}

/** Each place at the phone and the MatePad landscape: what runs out, and a screenshot in the row's output folder. */
async function measured(page: Page, where: string, frame = false): Promise<string[]> {
  const out: string[] = []
  for (const size of SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.waitForTimeout(400)
    out.push(...await overflow(page, `${where} ${size.width}×${size.height}`, frame))
    await page.screenshot({ path: test.info().outputPath(`${where}-${size.name}.png`) })
  }
  await page.setViewportSize(PHONE.viewport)
  return out
}

test.describe.serial('a career that reads, keeps and shows the sponsors list', () => {
  let context: BrowserContext
  let page: Page
  let brand = -1
  let fee = -1
  const site: Site = { list: LIST_A, missing: new Set(), logos: 'test', asked: [], popups: [] }
  const outside: string[] = []

  test.beforeAll(async ({ browser, baseURL }) => {
    context = await newChosenContext(browser, { ...PHONE, baseURL })
    await serveSite(context, site, new URL(baseURL!).origin)
    // a cookie the list's site could have set: the list's request must not carry it
    await context.addCookies([{ name: 'probe', value: '1', domain: DOMAIN, path: '/', secure: true, sameSite: 'None' }])
    page = await context.newPage()
    page.on('dialog', (d) => { void d.accept() })
    const own = new URL(baseURL!).origin
    page.on('request', (r) => {
      const u = new URL(r.url())
      if (!['http:', 'https:'].includes(u.protocol) || u.origin === own || u.origin === ORIGIN || u.hostname === 'api.github.com') return
      outside.push(r.url())
    })
  })
  test.afterAll(async () => { await context.close() })

  test('UI-850: the game reads the list once at its opening with no cookie and nothing about the player, reads its logos, shows the list\'s name and logo for the user\'s sponsor and keeps both', async () => {
    test.setTimeout(300_000)
    await page.goto(`/?seed=${SEED}&pace=40`)
    await bootReady(page)
    await toHome(page)
    await openFinances(page)
    const sponsor = page.getByTestId('finances-sponsor')
    brand = Number(await sponsor.getAttribute('data-brand'))
    fee = Number(await page.getByTestId('finances-sponsor-fee').getAttribute('data-k'))
    expect(brand).toBeGreaterThanOrEqual(0)
    expect(brand).toBeLessThan(SLOTS)
    await expect(sponsor).toHaveAttribute('data-name', `Testline ${brand}`)
    const logo = sponsor.getByTestId('sponsor-logo')
    await expect(logo).toBeVisible()
    await expect(logo).toHaveAttribute('alt', `Testline ${brand}`)
    await expect.poll(() => drawn(logo)).toBe(true)
    // one GET for the list and one for each logo, to our domain only, with no query, no cookie and no referrer
    const lists = site.asked.filter((r) => new URL(r.url()).pathname === '/sponsors.json')
    expect(lists.map((r) => r.url())).toEqual([LIST_URL])
    const logos = site.asked.filter((r) => new URL(r.url()).pathname.startsWith('/sponsors/')).map((r) => new URL(r.url()).pathname).sort()
    expect(logos).toEqual(LIST_A.sponsors.map((e) => e.logo!).sort())
    for (const r of site.asked) {
      expect(r.method()).toBe('GET')
      expect(new URL(r.url()).search).toBe('')
      const headers = await r.allHeaders()
      expect(headers.cookie, r.url()).toBeUndefined()
      expect(headers.referer, r.url()).toBeUndefined()
    }
    expect(outside).toEqual([])
    // the list and the logo kept
    const keys = await kept(page)
    expect(keys).toContain(LIST_URL)
    expect(keys).toContain(`${ORIGIN}/sponsors/test-${brand}.svg`)
  })

  test('UI-857: the sponsor\'s link opens its home page in a new tab, with no opener and no referrer, rel sponsored, and no word beside it says the link is paid', async () => {
    const sponsor = page.getByTestId('finances-sponsor')
    const link = sponsor.getByTestId('sponsor-link')
    await expect(link).toHaveAttribute('href', `https://sponsor-${brand}.example/`)
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'sponsored noopener noreferrer')
    await expect(sponsor).not.toContainText(/sponsored/i)
    const [popup] = await Promise.all([context.waitForEvent('page'), link.click()])
    await popup.waitForLoadState()
    expect(popup.url()).toBe(`https://sponsor-${brand}.example/`)
    expect(await popup.evaluate(() => window.opener)).toBeNull()
    expect(site.popups.at(-1)?.referer).toBeUndefined()
    await popup.close()
    await expect(page.getByTestId('finances-sponsor')).toBeVisible()
  })

  test('UI-851: offline, the career opened again shows the kept list\'s name and logo', async () => {
    test.setTimeout(180_000)
    site.list = 'offline'
    await reloadCareer(page)
    await openFinances(page)
    const sponsor = page.getByTestId('finances-sponsor')
    await expect(sponsor).toHaveAttribute('data-brand', String(brand))
    await expect(sponsor).toHaveAttribute('data-name', `Testline ${brand}`)
    await expect.poll(() => drawn(sponsor.getByTestId('sponsor-logo'))).toBe(true)
  })

  test('UI-854: a list that renames the slot with a logo that answers 404 shows the new name in text, with the same brand and fee, and keeps no answer for the logo', async () => {
    test.setTimeout(180_000)
    const gone = `/sponsors/gone-${brand}.svg`
    site.list = { version: 1, sponsors: LIST_A.sponsors.map((e) => (e.slot === brand ? { slot: e.slot, name: `Renamed ${brand}`, logo: gone } : e)) }
    site.missing.add(gone)
    await reloadCareer(page)
    await openFinances(page)
    const sponsor = page.getByTestId('finances-sponsor')
    await expect(sponsor).toHaveAttribute('data-name', `Renamed ${brand}`)
    await expect(sponsor).toHaveAttribute('data-brand', String(brand))
    await expect(page.getByTestId('finances-sponsor-fee')).toHaveAttribute('data-k', String(fee))
    await expect(sponsor.getByTestId('sponsor-name')).toHaveText(`Renamed ${brand}`)
    await expect(sponsor.getByTestId('sponsor-logo')).toHaveCount(0)
    await expect(sponsor.getByTestId('sponsor-link')).toHaveCount(0)
    await expect.poll(async () => (await kept(page)).includes(`${ORIGIN}${gone}`)).toBe(false)
    await expect.poll(async () => (await kept(page)).includes(`${ORIGIN}/sponsors/test-${brand}.svg`)).toBe(false)
    expect(await kept(page)).toContain(LIST_URL)
  })

  const layout: string[] = []

  test('UI-1246: a sponsor the list gives a logo with transparency and a link is printed on its club\'s pre-match shirt as its logo in the print colour, the print opening its site in a new tab; a sponsor with no logo and no link is printed as its name, with no link', async () => {
    test.setTimeout(600_000)
    site.list = {
      version: 1,
      sponsors: Array.from({ length: SLOTS }, (_, slot) => (slot === brand
        ? { slot, name: `Markline ${slot}`, logo: `/sponsors/mark-${slot}.svg`, link: `https://sponsor-${slot}.example/` }
        : { slot, name: `Plainline ${slot}` })),
    }
    site.missing.clear()
    await reloadCareer(page)
    await toPreMatch(page)
    const own = page.getByTestId('prematch-own').getByTestId('prematch-shirt')
    await expect(own).toBeVisible()
    await expect(own).toHaveAttribute('data-brand', String(brand))
    await expect(own).toHaveAttribute('data-name', `Markline ${brand}`)
    await expect.poll(() => own.locator('svg[role="img"]').getAttribute('aria-label')).toContain(`Markline ${brand}`)
    const ownBox = (await own.boundingBox())!
    const print = own.getByTestId('prematch-shirt-print')
    await expect(print).toBeVisible()
    await expect(print).toHaveAttribute('data-logo', 'mask')
    const logo = print.getByTestId('prematch-shirt-logo')
    await expect(logo).toBeVisible()
    const logoBox = (await logo.boundingBox())!
    expect(logoBox.x).toBeGreaterThanOrEqual(ownBox.x - 1)
    expect(logoBox.y).toBeGreaterThanOrEqual(ownBox.y - 1)
    expect(logoBox.x + logoBox.width).toBeLessThanOrEqual(ownBox.x + ownBox.width + 1)
    expect(logoBox.y + logoBox.height).toBeLessThanOrEqual(ownBox.y + ownBox.height + 1)
    await expect(print.locator('text')).toHaveCount(0)
    const printColour = (await print.getAttribute('data-print'))!
    await expect(print.locator('feFlood')).toHaveAttribute('flood-color', printColour)
    const link = own.getByTestId('prematch-shirt-link')
    await expect(link).toHaveAttribute('href', `https://sponsor-${brand}.example/`)
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'sponsored noopener noreferrer')
    await expect.poll(() => link.getAttribute('aria-label')).toContain(`Markline ${brand}`)
    const linkBox = (await link.boundingBox())!
    expect(linkBox.height).toBeGreaterThanOrEqual(23.5)
    expect(linkBox.x).toBeLessThanOrEqual(logoBox.x + 1)
    expect(linkBox.x + linkBox.width).toBeGreaterThanOrEqual(logoBox.x + logoBox.width - 1)
    expect(linkBox.y).toBeLessThanOrEqual(logoBox.y + 1)
    expect(linkBox.y + linkBox.height).toBeGreaterThanOrEqual(logoBox.y + logoBox.height - 1)
    expect(linkBox.x).toBeGreaterThanOrEqual(ownBox.x - 1)
    expect(linkBox.x + linkBox.width).toBeLessThanOrEqual(ownBox.x + ownBox.width + 1)
    const [popup] = await Promise.all([context.waitForEvent('page'), link.click()])
    await popup.waitForLoadState()
    expect(popup.url()).toBe(`https://sponsor-${brand}.example/`)
    expect(await popup.evaluate(() => window.opener)).toBeNull()
    expect(site.popups.at(-1)?.referer).toBeUndefined()
    await popup.close()
    await expect(page.getByTestId('prematch')).toBeVisible()
    const other = page.getByTestId('prematch-opponent').getByTestId('prematch-shirt')
    await expect(other).toBeVisible()
    const oBrand = await other.getAttribute('data-brand')
    await expect(other).toHaveAttribute('data-name', `Plainline ${oBrand}`)
    const otherPrint = other.getByTestId('prematch-shirt-print')
    await expect(otherPrint).toBeVisible()
    expect(await otherPrint.getAttribute('data-logo')).toBeNull()
    await expect.poll(async () => (await otherPrint.locator('text').allTextContents()).map((t) => t.trim()).join(' ')).toBe(`Plainline ${oBrand}`)
    await expect(other.getByTestId('prematch-shirt-logo')).toHaveCount(0)
    await expect(other.locator('a')).toHaveCount(0)
  })

  test('UI-3495: the pre-match opened from the Home draws both clubs\' shirts with their sponsors\' logos from its first frame', async () => {
    test.setTimeout(600_000)
    site.list = LIST_A
    site.missing.clear()
    await reloadCareer(page)
    await toMatchday(page)
    await page.waitForTimeout(1500)   // the time a player takes to reach Play: the shirts are read meanwhile
    // what stands on the page as the pre-match is first put there, before the browser paints it
    await page.evaluate(() => {
      const w = window as unknown as { firstShirts?: { shirts: number; logos: number } }
      const seen = new MutationObserver(() => {
        if (!document.querySelector('[data-testid="prematch-own"]')) return
        seen.disconnect()
        w.firstShirts = {
          shirts: document.querySelectorAll('[data-testid="prematch-shirt"]').length,
          logos: document.querySelectorAll('[data-testid="prematch-shirt-logo"]').length,
        }
      })
      seen.observe(document.body, { childList: true, subtree: true })
    })
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true')
    expect(await page.evaluate(() => (window as unknown as { firstShirts?: unknown }).firstShirts)).toEqual({ shirts: 2, logos: 2 })
  })

  test('UI-858: the pre-match shows each club\'s shirt with its sponsor\'s logo printed across the chest and no sponsor\'s box, the match page\'s head shows no sponsor, and the boards round the pitch carry the home club\'s sponsor, the away club\'s, then the league\'s others', async () => {
    test.setTimeout(600_000)
    // the build's own list from here on, served by the website as it stands
    site.list = buildSponsors()
    site.logos = 'default'
    site.missing.clear()
    await reloadCareer(page)
    await openFinances(page)
    const list = buildSponsors()
    await expect(page.getByTestId('finances-sponsor')).toHaveAttribute('data-name', list.sponsors.find((e) => e.slot === brand)!.name)
    layout.push(...await measured(page, 'finances'))
    await page.getByTestId('tab-home').tap()
    await toPreMatch(page)
    await expect(page.getByTestId('prematch-sponsor')).toHaveCount(0)
    const shirts: Record<'home' | 'away', { shirt: string; brand: number }> = { home: { shirt: '', brand: -1 }, away: { shirt: '', brand: -1 } }
    let homeCount = 0
    for (const side of ['own', 'opponent'] as const) {
      const section = page.getByTestId(`prematch-${side}`)
      const shirt = section.getByTestId('prematch-shirt')
      await expect(shirt).toBeVisible()
      // under its club's name, filling the column
      const name = await section.locator('h2').boundingBox()
      const box = await shirt.boundingBox()
      expect(box!.y).toBeGreaterThanOrEqual(name!.y + name!.height - 1)
      const hex = await shirt.getAttribute('data-shirt')
      expect(hex).toMatch(/^#[0-9a-f]{6}$/i)
      const sBrand = Number(await shirt.getAttribute('data-brand'))
      const sName = (await shirt.getAttribute('data-name'))!
      const entry = list.sponsors.find((e) => e.slot === sBrand)!
      await expect(shirt.locator('a')).toHaveCount(entry.link ? 1 : 0)
      if (entry.link) await expect(shirt.getByTestId('prematch-shirt-link')).toHaveAttribute('href', entry.link)
      await expect(shirt.locator('img')).toHaveCount(0)
      // the sponsor's logo printed inside the shirt in place of its name
      const print = shirt.getByTestId('prematch-shirt-print')
      await expect(print).toBeVisible()
      const printBox = await print.boundingBox()
      expect(printBox!.x).toBeGreaterThanOrEqual(box!.x - 1)
      expect(printBox!.y).toBeGreaterThanOrEqual(box!.y - 1)
      expect(printBox!.x + printBox!.width).toBeLessThanOrEqual(box!.x + box!.width + 1)
      expect(printBox!.y + printBox!.height).toBeLessThanOrEqual(box!.y + box!.height + 1)
      await expect(print.locator('text')).toHaveCount(0)
      await expect.poll(() => print.getAttribute('data-logo')).toMatch(/^(own|mask)$/)
      const logo = print.getByTestId('prematch-shirt-logo')
      await expect(logo).toBeVisible()
      const logoBox = await logo.boundingBox()
      expect(logoBox!.x).toBeGreaterThanOrEqual(box!.x - 1)
      expect(logoBox!.y).toBeGreaterThanOrEqual(box!.y - 1)
      expect(logoBox!.x + logoBox!.width).toBeLessThanOrEqual(box!.x + box!.width + 1)
      expect(logoBox!.y + logoBox!.height).toBeLessThanOrEqual(box!.y + box!.height + 1)
      await expect.poll(() => shirt.locator('svg[role="img"]').getAttribute('aria-label')).toContain(sName)
      if (side === 'own') {
        expect(sBrand).toBe(brand)
        expect(sName).toBe(list.sponsors.find((e) => e.slot === brand)!.name)
      } else {
        expect(Number.isInteger(sBrand)).toBe(true)
        expect(sBrand).toBeGreaterThanOrEqual(0)
        expect(sBrand).toBeLessThan(SLOTS)
        expect(sBrand).not.toBe(brand)
        expect(sName).toBe(list.sponsors.find((e) => e.slot === sBrand)!.name)
      }
      const home = await shirt.getAttribute('data-home')
      expect(['true', 'false']).toContain(home)
      if (home === 'true') homeCount++
      shirts[home === 'true' ? 'home' : 'away'] = { shirt: hex!, brand: sBrand }
    }
    expect(homeCount).toBe(1)
    layout.push(...await measured(page, 'prematch'))
    await goKey(page, 'watch').tap()
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    const frame = page.frameLocator(FRAME)
    await expect(frame.getByTestId('match-sponsors')).toHaveCount(0)
    await expect(frame.getByTestId('match-sponsor-home')).toHaveCount(0)
    await expect(frame.getByTestId('match-sponsor-away')).toHaveCount(0)
    await expect(frame.locator('header [data-brand]')).toHaveCount(0)
    const rgb = (hex: string) => {
      const n = parseInt(hex.slice(1), 16)
      return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
    }
    await expect.poll(() => frame.locator('#hc').evaluate((e) => (e as HTMLElement).style.background)).toContain(rgb(shirts.home.shirt))
    await expect.poll(() => frame.locator('#ac').evaluate((e) => (e as HTMLElement).style.background)).toContain(rgb(shirts.away.shirt))
    const boards = async () => ((await frame.locator('#cv').getAttribute('data-boards')) ?? '').split(',').filter(Boolean).map(Number)
    await expect.poll(async () => (await boards()).length).toBeGreaterThan(2)
    const brands = await boards()
    expect(brands.slice(0, 2)).toEqual([shirts.home.brand, shirts.away.brand])
    expect(new Set(brands).size).toBe(brands.length)
    for (const b of brands) { expect(b).toBeGreaterThanOrEqual(0); expect(b).toBeLessThan(SLOTS) }
  })

  test('UI-861: Finances, the pre-match and the match page keep every sponsor inside the viewport, with no sideways scroll, at 360×780 and 1200×673', async () => {
    test.setTimeout(120_000)
    layout.push(...await measured(page, 'match', true))
    expect(layout).toEqual([])
  })
})

test('UI-856: Start reads the list at its opening, not again before an hour, and again after an hour, keeping the new answer', async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const site: Site = { list: LIST_A, missing: new Set(), logos: 'test', asked: [], popups: [] }
  await serveSite(context, site, new URL(baseURL!).origin)
  const page = await context.newPage()
  const reads = () => site.asked.filter((r) => new URL(r.url()).pathname === '/sponsors.json').length
  await page.clock.install()
  await page.goto(`/?seed=${SEED}`)
  await bootReady(page)
  await expect.poll(reads).toBe(1)
  await expect.poll(() => keptName(page, 0)).toBe('Testline 0')
  await page.clock.fastForward('59:00')
  await page.waitForTimeout(1000)
  expect(reads()).toBe(1)
  site.list = { version: 1, sponsors: LIST_A.sponsors.map((e) => (e.slot === 0 ? { ...e, name: 'Hourline 0' } : e)) }
  await page.clock.fastForward('02:00')
  await expect.poll(reads).toBe(2)
  await expect.poll(() => keptName(page, 0)).toBe('Hourline 0')
  await context.close()
})

test('UI-852: with the list unreachable and nothing kept, a new career shows the build\'s default list: the name, the logo and the link it gives', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const site: Site = { list: 'offline', missing: new Set(), logos: 'test', asked: [], popups: [] }
  await serveSite(context, site, new URL(baseURL!).origin)
  const page = await context.newPage()
  await page.goto(`/?seed=${SEED}&pace=40`)
  await bootReady(page)
  await toHome(page)
  await openFinances(page)
  const sponsor = page.getByTestId('finances-sponsor')
  const b = Number(await sponsor.getAttribute('data-brand'))
  const entry = buildSponsors().sponsors.find((e) => e.slot === b)!
  await expect(sponsor).toHaveAttribute('data-name', entry.name)
  await expect(sponsor.getByTestId('sponsor-logo')).toHaveAttribute('alt', entry.name)
  await expect.poll(() => drawn(sponsor.getByTestId('sponsor-logo'))).toBe(true)
  if (entry.link) await expect(sponsor.getByTestId('sponsor-link')).toHaveAttribute('href', entry.link)
  else await expect(sponsor.getByTestId('sponsor-link')).toHaveCount(0)
  expect(await kept(page)).toEqual([])
  await context.close()
})

/** Simulate to `target` from Home's sheet, then its end on Home or on Season complete; a decision that stops the run answered the plain way out. */
async function simulateTo(page: Page, target: 'next-window' | 'season-end'): Promise<void> {
  await page.getByTestId('btn-simulate').tap()
  await expect(page.getByTestId('dialog-simulate')).toBeVisible()
  // Season end hands everything to the manager; Next window keeps the talks off so a bid stops the run and is walked away from
  if (await page.getByTestId('switch-simulate-talks').count()) {
    await setSimulateSwitches(page, target === 'season-end'
      ? { lineup: true, captains: true, tactics: true, talks: true }
      : { talks: false })
  }
  await page.getByTestId(`btn-simulate-${target}`).tap()
  await runStarted(page)
  await homeAfter(page, 600_000, '[data-testid="screen-season-complete"]')
  if (await page.getByTestId('screen-season-complete').isVisible()) return
  await answerDecisions(page)
}

/**
 * From the Home after the draft to season 2's summer window, day 1: the summer window's days, Simulate to season end, Season complete
 * back to Home, the youth draft's turns by Auto-pick, Continue, and Simulate to the next window between them.
 */
async function toSeasonTwo(page: Page): Promise<void> {
  while (await inWindow(page)) { await nextWindowDay(page); await homeSettled(page, 60_000) }
  for (let runs = 0; !(await page.getByTestId('screen-season-complete').isVisible()); runs++) {
    if (runs === 20) throw new Error('Simulate to season end stopped 20 times')
    await simulateTo(page, 'season-end')
  }
  await page.getByTestId('btn-season-home').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible()
  for (let n = 0; n < 60; n++) {
    await homeAfter(page, 600_000)
    if (await goKey(page, 'advance-window-day').isVisible()) return
    await answerDecisions(page)
    if (await page.getByTestId('btn-auto-youth').isVisible()) await page.getByTestId('btn-auto-youth').tap()
    else if (await goKey(page, 'continue').isVisible()) await goKey(page, 'continue').tap()
    else await simulateTo(page, 'next-window')
  }
  throw new Error('season 2\'s summer window not reached')
}

test('UI-862: a career whose sponsor contract ends with season 1 opens season 2 with the sponsor news on the Home, its logo and its link, no word saying the link is paid, inside the viewport with no sideways scroll at 360×780 and 1200×673', async ({ browser, baseURL }) => {
  test.setTimeout(900_000)
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const site: Site = { list: 'offline', missing: new Set(), logos: 'test', asked: [], popups: [] }
  await serveSite(context, site, new URL(baseURL!).origin)
  const page = await context.newPage()
  await page.goto(`/?seed=${NOTICE_SEED}`)
  await bootReady(page)
  await toHome(page)
  await openFinances(page)
  const b = Number(await page.getByTestId('finances-sponsor').getAttribute('data-brand'))
  await expect(page.getByTestId('finances-sponsor-until')).toHaveAttribute('data-season', '1')
  const entry = buildSponsors().sponsors.find((e) => e.slot === b)!
  expect(entry.logo && entry.link).toBeTruthy()
  await page.getByTestId('tab-home').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible()
  await toSeasonTwo(page)
  await expect(page.getByTestId('home-phase')).toContainText('Season 2')
  const notice = page.getByTestId('sponsor-notice')
  await expect(notice).toBeVisible()
  await expect(notice).toHaveAttribute('data-brand', String(b))
  await expect(notice).toHaveAttribute('data-name', entry.name)
  const logo = notice.getByTestId('sponsor-logo')
  await expect(logo).toHaveAttribute('alt', entry.name)
  await expect.poll(() => drawn(logo)).toBe(true)
  const link = notice.getByTestId('sponsor-link')
  await expect(link).toHaveAttribute('href', entry.link!)
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'sponsored noopener noreferrer')
  await expect(notice).not.toContainText(/sponsored/i)
  const out: string[] = [], boxes: string[] = []
  for (const size of SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height })
    await notice.scrollIntoViewIfNeeded()
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))))
    out.push(...await overflow(page, `sponsor-notice ${size.width}×${size.height}`))
    const box = (l: ReturnType<Page['getByTestId']>) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.left)}…${Math.round(r.right)}×${Math.round(r.height)}` })
    boxes.push(`${size.width}×${size.height}: notice ${await box(notice)}, logo ${await box(logo)}, page ${await page.evaluate(() => `${document.documentElement.scrollWidth}/${document.documentElement.clientWidth}`)}`)
    await page.screenshot({ path: test.info().outputPath(`sponsor-notice-${size.name}.png`) })
  }
  test.info().annotations.push({ type: 'measured', description: boxes.join('; ') })
  expect(out).toEqual([])
  await context.close()
})
