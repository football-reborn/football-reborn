// Careers saved on the device (specs/game-ui-careers.tsv UI-060…UI-064): the start screen lists each saved career by its coach,
// club, season and matchday and the game's date; a row resumes its career with the table it was left on, Delete asks first, a save
// that cannot be read says why in its row, and Home's head key goes back to Start after saving. One career on seed e2e-1 at the
// phone size, its lineup the one the draft's auto-complete left, which needs no decision on this seed.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { PHONE } from './devices.ts'
import { bootReady, goKey, homeSettled, nextWindowDay, playCupDay, playMatchday, toNewCareer, watchMatchday } from './flow.ts'

test.use({ ...PHONE })

const SEED = 'e2e-1'
const MATCH_MS = 180_000
const COPY = 'career-900'   // ids are career-<n> (decode.ts)

interface Pointer { id: string; meta: { season: number; matchday: number; phase: string; clubName: string | null } }

/** The careers' pointers in the device's store, read from the page (the database the worker opens, created alike when missing). */
async function pointers(page: Page): Promise<Pointer[]> {
  return page.evaluate(() => new Promise<Pointer[]>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onupgradeneeded = () => { for (const s of ['snapshots', 'careers', 'counters']) req.result.createObjectStore(s) }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('careers'), store = tx.objectStore('careers')
      const keys = store.getAllKeys(), values = store.getAll()
      tx.oncomplete = () => { db.close(); resolve(keys.result.map((k, i) => ({ id: String(k), meta: (values.result[i] as Pointer).meta }))) }
      tx.onerror = () => reject(tx.error)
    }
  }))
}

/** Waits until the career's save holds matchday `played` played. */
async function savedAfter(page: Page, played: number): Promise<string> {
  let id = ''
  await expect.poll(async () => {
    const all = await pointers(page)
    const p = all.find((x) => x.meta.phase === 'matchday' && x.meta.matchday === played)
    id = p?.id ?? ''
    return p ? 'saved' : JSON.stringify(all.map((x) => x.meta))
  }, { timeout: 60_000 }).toBe('saved')
  return id
}

/** The page reloaded with the leave dialog accepted, on Start once the careers are listed. */
async function reloadToStart(page: Page): Promise<void> {
  const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
  page.on('dialog', accept)
  await page.reload()
  page.off('dialog', accept)
  await bootReady(page)
  await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
}

/** League › Table: each row's club, played and points, in order. */
async function table(page: Page): Promise<string[]> {
  await page.getByTestId('tab-league').tap()
  const rows = page.locator('[data-testid^="table-row-"]')
  await expect(rows).toHaveCount(20, { timeout: 30_000 })
  const out = await rows.evaluateAll((els) => els.map((e) => `${e.getAttribute('data-testid')}:${e.getAttribute('data-played')}:${e.getAttribute('data-points')}`))
  await page.getByTestId('tab-home').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible()
  return out
}

/** Next window day, the friendlies played by Result only, until the sixth tab plays matchday 1. */
async function toMatchday(page: Page): Promise<void> {
  for (let days = 0; days < 30; days++) {
    await homeSettled(page, 120_000)
    if (await goKey(page, 'play-matchday').isVisible()) return
    await nextWindowDay(page)
  }
  throw new Error('the summer window did not end in 30 days')
}

const matchdayOnHome = async (page: Page): Promise<number> => Number((await page.getByTestId('home-phase').innerText()).match(/Matchday (\d+)/)![1])

test.describe.serial('careers on the device', () => {
  let page: Page
  let careerId = ''
  let before: string[] = []

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    page = await browser.newPage({ ...PHONE })
    await toNewCareer(page, SEED)
    await page.getByTestId('btn-start-career').tap()
    await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
    await page.getByTestId('btn-auto-complete').tap()
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    await toMatchday(page)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-061: after a played matchday the list holds one row for the career, showing the new matchday', async () => {
    test.setTimeout(MATCH_MS * 2)
    expect(await matchdayOnHome(page)).toBe(1)
    await playMatchday(page)
    await expect(page.getByTestId('home-phase')).toContainText('Matchday 2', { timeout: MATCH_MS })
    careerId = await savedAfter(page, 1)
    await reloadToStart(page)
    const rows = page.locator('[data-testid^="career-row-"]')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toHaveAttribute('data-testid', `career-row-${careerId}`)
    await expect(rows.first()).toHaveAttribute('data-matchday', '2')
    await expect(rows.first().getByTestId('career-phase')).toContainText('Matchday 2')
  })

  test('UI-060: after 2 played matchdays and a page reload, the career\'s row resumes it with the identical table', async () => {
    test.setTimeout(MATCH_MS * 2)
    await page.getByTestId(`btn-resume-${careerId}`).tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await homeSettled(page, 60_000)
    expect(await matchdayOnHome(page)).toBe(2)
    await playMatchday(page)
    await expect(page.getByTestId('home-phase')).toContainText('Matchday 3', { timeout: MATCH_MS })
    await homeSettled(page, 60_000)
    before = await table(page)
    expect(before.every((r) => /:2:\d+$/.test(r)), 'every club has played 2').toBe(true)
    await savedAfter(page, 2)
    await reloadToStart(page)
    await expect(page.locator('[data-testid^="career-row-"]')).toHaveCount(1)
    await page.getByTestId(`btn-resume-${careerId}`).tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await homeSettled(page, 60_000)
    expect(await matchdayOnHome(page)).toBe(3)
    expect(await table(page)).toEqual(before)
  })

  test('UI-064: a row shows the coach\'s name, the club, the season and matchday and the game\'s date; Delete asks for confirmation, and Cancel keeps the career', async () => {
    const [p] = (await pointers(page)).filter((x) => x.id === careerId)
    await page.getByTestId('btn-to-start').tap()
    const row = page.getByTestId(`career-row-${careerId}`)
    await expect(row).toBeVisible({ timeout: 30_000 })
    await expect(row.getByTestId('career-coach')).toHaveText(/^\S.* [A-Z]{3}-\d+$/)
    await expect(row.getByTestId('career-club')).toHaveText(p!.meta.clubName!)
    await expect(row.getByTestId('career-phase')).toHaveText(`Season 1 · Matchday 3`)
    await expect(row.getByTestId('career-date')).toHaveText(/^\w+ \d+ \w+ \d{4}$/)
    await expect(row).not.toContainText(/slot/i)
    await row.getByTestId(`btn-delete-${careerId}`).tap()
    const dialog = page.getByTestId('dialog-delete-career')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText(p!.meta.clubName!)
    await page.getByTestId('btn-delete-career-cancel').tap()
    await expect(dialog).toHaveCount(0)
    await expect(row).toBeVisible()
    expect((await pointers(page)).map((x) => x.id)).toContain(careerId)
  })

  test('UI-062: the button back to the start screen saves and shows the list; it is not shown during a followed match, and a page closed mid-match resumes at the pre-match', async () => {
    test.setTimeout(MATCH_MS * 2)
    await page.getByTestId(`btn-resume-${careerId}`).tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await homeSettled(page, 60_000)
    await expect(page.getByTestId('btn-to-start')).toBeVisible()
    const md = await matchdayOnHome(page)
    await watchMatchday(page)
    await expect(page.getByTestId('btn-to-start')).toHaveCount(0)
    await reloadToStart(page)
    await expect(page.getByTestId(`career-row-${careerId}`)).toHaveAttribute('data-matchday', String(md))
    await page.getByTestId(`btn-resume-${careerId}`).tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await homeSettled(page, 60_000)
    expect(await matchdayOnHome(page)).toBe(md)
    await expect(goKey(page, 'play-matchday')).toBeVisible()
    // the way back saves first: the matchday played since is in the save
    await playMatchday(page)
    // matchday 3 on a cup week leaves the Home on the cup day; play the cup match to reach matchday 4
    if (await page.getByTestId('tab-continue').getAttribute('data-action') === 'play-cup-day') await playCupDay(page)
    await expect(page.getByTestId('home-phase')).toContainText(`Matchday ${md + 1}`, { timeout: MATCH_MS })
    await page.getByTestId('btn-to-start').tap()
    await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId(`career-row-${careerId}`)).toHaveAttribute('data-matchday', String(md + 1))
    expect((await pointers(page)).find((x) => x.id === careerId)!.meta.matchday).toBe(md)
  })

  test('UI-063: a garbled save in the store shows its reason in plain words in its row, and the other careers still resume', async () => {
    test.setTimeout(MATCH_MS)
    // a second career: the first one's records copied under another id; then both snapshots of the first garbled
    await page.evaluate(({ id, copy }) => new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('football-reborn', 1)
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result, tx = db.transaction(['careers', 'snapshots'], 'readwrite')
        const careers = tx.objectStore('careers'), snapshots = tx.objectStore('snapshots')
        const read = careers.get(id)
        read.onsuccess = () => {
          const p = read.result as { current: string; previous: string | null; meta: { savedAt: string } }
          const keys = [p.current, p.previous].filter((k): k is string => k !== null)
          careers.put({ ...p, current: `${p.current}-copy`, previous: p.previous ? `${p.previous}-copy` : null, meta: { ...p.meta, savedAt: new Date(Date.parse(p.meta.savedAt) - 60_000).toISOString() } }, copy)
          for (const key of keys) {
            const snap = snapshots.get(key)
            snap.onsuccess = () => {
              const rec = snap.result as { careerId: string; bytes: Uint8Array }
              snapshots.put({ ...rec, careerId: copy, bytes: new Uint8Array(rec.bytes) }, `${key}-copy`)
              const garbled = new Uint8Array(rec.bytes)
              for (let i = 20; i < garbled.length; i += 97) garbled[i] ^= 0x5a
              snapshots.put({ ...rec, bytes: garbled }, key)
            }
          }
        }
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => reject(tx.error)
      }
    }), { id: careerId, copy: COPY })
    await page.reload()
    await bootReady(page)
    await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 60_000 })
    await expect(page.locator('[data-testid^="career-row-"]')).toHaveCount(2)
    await page.getByTestId(`btn-resume-${careerId}`).tap()
    await expect(page.getByTestId(`career-error-${careerId}`)).toHaveText(en['save.garbled'])
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await page.getByTestId(`btn-resume-${COPY}`).tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await homeSettled(page, 60_000)
    // Delete, confirmed, removes the career and only it
    await page.getByTestId('btn-to-start').tap()
    await page.getByTestId(`btn-delete-${careerId}`).tap()
    await page.getByTestId('btn-delete-career-confirm').tap()
    await expect(page.getByTestId(`career-row-${careerId}`)).toHaveCount(0)
    await expect(page.getByTestId(`career-row-${COPY}`)).toBeVisible()
    expect((await pointers(page)).map((x) => x.id)).toEqual([COPY])
  })
})
