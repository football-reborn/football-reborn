// G433: the four lineup policies on Auto-pick and Simulate to, and G435: a formation name on one line on the manager's card
// (specs/game-ui-manager.tsv UI-3476, UI-3477, UI-3479). One career on seed e2e-1 with the coach whose card holds many formations
// (5686), on an Android phone (360×780, DPR 3, touch), then at the MatePad in landscape (1200×673). `G433_SHOTS=<folder>` saves the
// open Auto-pick sheet as `sheet-<size>.png`, the Simulate dialog as `simulate-<size>.png` and the manager's card as
// `manager-card-<size>.png` there.
import fs from 'node:fs'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, bootReady, homeAfter, homeOnSeed, homeSettled, openOwnSquad } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const COACH = 5686
const SHOTS = process.env.G433_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const
const POLICIES = ['balanced', 'best', 'turnover', 'youth'] as const
type Policy = (typeof POLICIES)[number]

interface SaveState {
  snapshotKey: string
  matchday: number
  phase: string
  day: number | null
  next: number | null
  lineup: { formation: string; starters: number[]; bench?: number[] }
  delegation: { lineup?: true; captains?: true; tactics?: true } | null
  policy: Policy
}

/** What the career's save on the device holds: the snapshot key, the phase, the user's lineup, delegation and stored policy. */
async function savedWorld(p: Page): Promise<SaveState> {
  return p.evaluate(() => new Promise<SaveState>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction(['careers', 'snapshots']), careers = tx.objectStore('careers').getAll()
      tx.oncomplete = () => {
        const pointer = (careers.result as { current: string | null; meta: { matchday: number } }[])[0]
        if (!pointer?.current) { db.close(); reject(new Error('no saved career in the device store')); return }
        const read = db.transaction('snapshots').objectStore('snapshots').get(pointer.current)
        read.onerror = () => { db.close(); reject(read.error) }
        read.onsuccess = async () => {
          try {
            const bytes = (read.result as { bytes: Uint8Array } | undefined)?.bytes
            if (!bytes) throw new Error(`no snapshot ${pointer.current}`)
            const text = await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
            const world = (JSON.parse(text) as {
              world: {
                userClubId: number
                delegation?: Record<string, boolean>
                lineupPolicy?: string
                phase?: { kind: string; day?: number | null; next?: number | null }
                clubs: Record<number, { lineup: { formation: string; starters: number[]; bench?: number[] } }>
              }
            }).world
            const club = world.clubs[world.userClubId]
            db.close()
            resolve({
              snapshotKey: pointer.current!, matchday: pointer.meta.matchday,
              phase: world.phase?.kind ?? '', day: world.phase?.day ?? null, next: world.phase?.next ?? null,
              lineup: club.lineup, delegation: world.delegation ?? null, policy: (world.lineupPolicy ?? 'balanced') as Policy,
            })
          } catch (e) { db.close(); reject(e) }
        }
      }
      tx.onerror = () => { db.close(); reject(tx.error) }
    }
  }))
}

/** Waits for a save that satisfies `check`, returning it. */
async function waitSaved(p: Page, check: (s: SaveState) => boolean, message: string): Promise<SaveState> {
  let last: SaveState | null = null
  await expect.poll(async () => {
    last = await savedWorld(p)
    return check(last)
  }, { message, timeout: 60_000 }).toBe(true)
  return last!
}

/** At each size: `check` runs and, with G433_SHOTS, the screen is saved as `<name>-<size>.png`; the phone's size after. */
async function atSizes(p: Page, name: string, check: (tag: string) => Promise<void>): Promise<void> {
  for (const s of SIZES) {
    await resize(p, s.size)
    await test.step(`${name} at the ${s.tag}`, () => check(s.tag))
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true })
      await p.screenshot({ path: `${SHOTS}/${name}-${s.tag}.png` })
    }
  }
  await resize(p, PHONE.viewport)
}

/** The page reloaded on Start once the career is saved. */
async function reloadToStart(p: Page): Promise<void> {
  const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
  p.on('dialog', accept)
  await p.reload()
  p.off('dialog', accept)
  await bootReady(p)
  await expect(p.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
}

/** The four policies of a PolicyChoice: their order, names and (with lines) their whole lines, and which one is checked. */
async function expectPolicies(scope: Locator, checked: Policy, lines: boolean): Promise<void> {
  const options = scope.locator('[data-testid^="auto-policy-"]')
  await expect(options).toHaveCount(POLICIES.length)
  expect(await options.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(POLICIES.map((x) => `auto-policy-${x}`))
  for (const policy of POLICIES) {
    const option = scope.getByTestId(`auto-policy-${policy}`)
    await expect(option).toHaveAttribute('role', 'radio')
    await expect(option).toHaveAttribute('aria-checked', String(policy === checked))
    await expect(option.locator('.auto-option-name')).toHaveText(en[`lineup.policy.${policy}`], { ignoreCase: true })
    if (lines) await expect(option.getByTestId(`policy-line-${policy}`)).toHaveText(en[`lineup.policy-line.${policy}`])
    else await expect(option.getByTestId(`policy-line-${policy}`)).toHaveCount(0)
  }
}

/** The formation names of the manager's card, each as one line of text inside the card. */
async function formationLines(card: Locator): Promise<{ formation: string; text: string; rects: number; height: number; fontSize: number; whiteSpace: string; inside: boolean }[]> {
  return card.getByTestId('manager-card-formation').evaluateAll((els) => els.map((el) => {
    const name = el.querySelector<HTMLElement>('.t-data')!
    const range = document.createRange()
    range.selectNodeContents(name)
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
    const cs = getComputedStyle(name), box = name.getBoundingClientRect()
    const card = el.closest('[data-testid="dialog-manager"]')!.getBoundingClientRect()
    return {
      formation: el.getAttribute('data-formation') ?? '', text: (name.textContent ?? '').trim(),
      rects: rects.length, height: box.height, fontSize: parseFloat(cs.fontSize), whiteSpace: cs.whiteSpace,
      inside: box.left >= card.left - 0.5 && box.right <= card.right + 0.5,
    }
  }))
}

test.describe('the four lineup policies in Auto-pick and Simulate to, and a manager card formation on one line', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await homeOnSeed(p, SEED, COACH)
    await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-3476: Auto-pick offers the four policies in order with their lines as one radio group, its keyboard moves the choice; with the switch off Pick now fills the lineup and stores the policy, while with the switch on a choice is saved and survives a resume', async () => {
    test.setTimeout(300_000)
    await openOwnSquad(p)
    const sheet = p.getByTestId('auto-sheet')
    const open = async () => {
      await p.getByTestId('btn-auto-open').tap()
      await expect(sheet).toBeVisible({ timeout: 10_000 })
    }
    const close = async () => {
      await p.getByTestId('btn-auto-cancel').tap()
      await expect(sheet).toHaveCount(0)
    }
    const takersShown = () => p.locator('[data-testid^="taker-"][data-clone]').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-testid')}:${e.getAttribute('data-clone')}`))
    const elevenShown = () => p.locator('.pitch-slot').evaluateAll((els) => els.map((e) => e.textContent))
    await open()
    await expectPolicies(sheet, 'balanced', true)
    // one tab stop: only the checked option is tabbable
    for (const policy of POLICIES) await expect(sheet.getByTestId(`auto-policy-${policy}`)).toHaveAttribute('tabindex', policy === 'balanced' ? '0' : '-1')
    // the arrow keys wrap and choose, Home and End go to the first and last
    const focused = async (policy: Policy) => {
      await sheet.getByTestId(`auto-policy-${policy}`).focus()
      await expect(sheet.getByTestId(`auto-policy-${policy}`)).toBeFocused()
    }
    const press = async (key: string, policy: Policy) => {
      await p.keyboard.press(key)
      await expect(sheet.getByTestId(`auto-policy-${policy}`)).toHaveAttribute('aria-checked', 'true')
      await expect(sheet.getByTestId(`auto-policy-${policy}`)).toBeFocused()
      for (const other of POLICIES.filter((x) => x !== policy)) await expect(sheet.getByTestId(`auto-policy-${other}`)).toHaveAttribute('aria-checked', 'false')
    }
    await focused('balanced')
    await press('ArrowRight', 'best')
    await press('ArrowDown', 'turnover')
    await press('ArrowLeft', 'best')
    await press('End', 'youth')
    await press('Home', 'balanced')
    // with the switch off, a choice only selects; Pick now fills the lineup with it, stores it and leaves the takers alone
    await sheet.getByTestId('auto-policy-youth').tap()
    await expect(sheet.getByTestId('auto-policy-youth')).toHaveAttribute('aria-checked', 'true')
    await expect(sheet.getByTestId('switch-delegate-lineup')).toHaveAttribute('aria-checked', 'false')
    await expect(sheet.getByTestId('btn-auto-now')).toBeEnabled()
    const takers = await takersShown()
    await sheet.getByTestId('btn-auto-now').tap()
    await expect(sheet).toHaveCount(0)
    await expect(p.getByTestId('lineup')).toHaveAttribute('data-busy', 'false')
    await expect(p.getByTestId('tactics-unsaved')).toHaveCount(0)
    // leaving for Start writes the save: the lineup is filled and its policy stored, the lineup still the user's
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await p.getByTestId('btn-to-start').tap()
    await expect(p.locator('[data-testid^="career-row-"]')).toHaveCount(1, { timeout: 30_000 })
    const afterPick = await waitSaved(p, (s) => s.lineup.starters.length === 11 && s.policy === 'youth' && s.delegation === null,
      'Pick now saved the lineup and the policy chosen')
    expect(afterPick.lineup.starters).toHaveLength(11)
    await p.locator('[data-testid^="btn-resume-"]').first().tap()
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    // the sheet opens again on the policy Pick now used
    await openOwnSquad(p)
    expect(await takersShown(), 'Pick now leaves the takers alone').toEqual(takers)
    await open()
    await expectPolicies(sheet, 'youth', true)
    // turning the switch on sends delegate with it; Pick now stays on
    await sheet.getByTestId('switch-delegate-lineup').tap()
    await expect(sheet.getByTestId('switch-delegate-lineup')).toHaveAttribute('aria-checked', 'true')
    await expect(sheet.getByTestId('switch-delegate-lineup')).toHaveText(en['delegation.on'], { ignoreCase: true })
    await expect(sheet).toBeVisible()
    await expect(sheet.getByTestId('btn-auto-now')).toBeEnabled()
    await close()
    await expect(p.getByTestId('delegated-lineup')).toHaveText(en['delegation.line.lineup'])
    // Start writes the save: the switch on stored youth with the lineup delegated, and it survives a resume
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await p.getByTestId('btn-to-start').tap()
    await expect(p.locator('[data-testid^="career-row-"]')).toHaveCount(1, { timeout: 30_000 })
    await waitSaved(p, (s) => s.policy === 'youth' && s.delegation?.lineup === true, 'the switch on saved the lineup policy youth')
    await p.locator('[data-testid^="btn-resume-"]').first().tap()
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await openOwnSquad(p)
    await open()
    await expect(sheet.getByTestId('switch-delegate-lineup')).toHaveAttribute('aria-checked', 'true')
    await expectPolicies(sheet, 'youth', true)
    // while the switch is on, choosing High rotation sends delegate with the new policy at once
    await sheet.getByTestId('auto-policy-turnover').tap()
    await expect(sheet.getByTestId('auto-policy-turnover')).toHaveAttribute('aria-checked', 'true')
    await expect(sheet.getByTestId('auto-policy-youth')).toHaveAttribute('aria-checked', 'false')
    await atSizes(p, 'sheet', async (tag) => {
      await expect(sheet, `${tag}: the sheet`).toBeVisible()
      await expect(sheet.getByTestId('switch-delegate-lineup'), `${tag}: the switch`).toHaveAttribute('aria-checked', 'true')
      await expectPolicies(sheet, 'turnover', true)
      await expect(sheet.getByTestId('btn-auto-now'), `${tag}: Pick now`).toBeEnabled()
    })
    // the eleven already follow the choice: Pick now closes the sheet on them
    await expect(p.getByTestId('lineup')).toHaveAttribute('data-busy', 'false')
    const eleven = await elevenShown()
    await sheet.getByTestId('btn-auto-now').tap()
    await expect(sheet).toHaveCount(0)
    await expect(p.getByTestId('lineup')).toHaveAttribute('data-busy', 'false')
    expect(await elevenShown(), 'Pick now with the switch on').toEqual(eleven)
    expect(await takersShown(), 'the switch leaves the takers alone').toEqual(takers)
    await expect(p.getByTestId('delegated-lineup')).toHaveText(en['delegation.line.lineup'])
    // Start writes the save with turnover, and a reload and resume show it again
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await p.getByTestId('btn-to-start').tap()
    await expect(p.locator('[data-testid^="career-row-"]')).toHaveCount(1, { timeout: 30_000 })
    const afterTurnover = await waitSaved(p, (s) => s.policy === 'turnover' && s.delegation?.lineup === true, 'the choice while delegated saved turnover')
    expect(afterTurnover.policy).toBe('turnover')
    await reloadToStart(p)
    await p.locator('[data-testid^="btn-resume-"]').first().tap()
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await openOwnSquad(p)
    await expect(p.getByTestId('delegated-lineup')).toHaveText(en['delegation.line.lineup'])
    await open()
    await expect(sheet.getByTestId('switch-delegate-lineup')).toHaveAttribute('aria-checked', 'true')
    await expectPolicies(sheet, 'turnover', true)
    await expect(sheet.getByTestId('btn-auto-now')).toBeEnabled()
    await close()
  })

  test('UI-3477: Simulate to shows the four policies under Starters and bench when it is on, starting from the career\'s stored turnover; changing to Best holds for that run alone, and Home\'s Simulate starts from turnover again', async () => {
    test.setTimeout(900_000)
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await homeSettled(p, 60_000)
    const fixtures = p.getByTestId('league-fixtures')
    const stop = p.getByTestId('simulate-stop')
    const openFixtures = async (): Promise<void> => {
      await p.getByTestId('tab-league').tap()
      await p.getByTestId('tab-league-fixtures').tap()
      await expect(fixtures).toBeVisible()
      for (let m = Number(await fixtures.getAttribute('data-matchday')); m < 2; m++) {
        await p.getByTestId('btn-matchday-next').tap()
        await expect(fixtures).toHaveAttribute('data-matchday', String(m + 1))
      }
      await p.getByTestId('btn-simulate-here').tap()
      await expect(p.getByTestId('dialog-simulate')).toBeVisible()
    }
    const chooseBestAndRun = async (dialog: Locator): Promise<void> => {
      const sw = dialog.getByTestId('switch-simulate-lineup')
      if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.tap()
      await expect(sw).toHaveAttribute('aria-checked', 'true')
      await expectPolicies(dialog, 'turnover', false)
      await dialog.getByTestId('auto-policy-best').tap()
      await expect(dialog.getByTestId('auto-policy-best')).toHaveAttribute('aria-checked', 'true')
      await dialog.getByTestId('btn-simulate-matchday').tap()
      await expect(dialog).toHaveCount(0)
    }
    await openFixtures()
    const dialog = p.getByTestId('dialog-simulate')
    await expect(dialog.getByTestId('switch-simulate-lineup')).toHaveAttribute('aria-checked', 'true')
    await expectPolicies(dialog, 'turnover', false)
    // the switch off hides the policy choice; on again shows the dialog's choice still at turnover
    await dialog.getByTestId('switch-simulate-lineup').tap()
    await expect(dialog.getByTestId('switch-simulate-lineup')).toHaveAttribute('aria-checked', 'false')
    await expect(dialog.locator('[data-testid^="auto-policy-"]')).toHaveCount(0)
    await dialog.getByTestId('switch-simulate-lineup').tap()
    await expect(dialog.getByTestId('switch-simulate-lineup')).toHaveAttribute('aria-checked', 'true')
    await expectPolicies(dialog, 'turnover', false)
    await expect(dialog.getByTestId('btn-simulate-matchday')).toHaveAttribute('data-matchday', '2')
    // one primary key: the matchday's from Fixtures
    const primary = (d: Locator) => d.locator('[data-testid^="btn-simulate-"].btn-primary').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
    expect(await primary(dialog)).toEqual(['btn-simulate-matchday'])
    await atSizes(p, 'simulate', async (tag) => {
      await expect(dialog, `${tag}: the Simulate dialog`).toBeVisible()
      await expect(dialog.getByTestId('switch-simulate-lineup'), `${tag}: the lineup switch`).toHaveAttribute('aria-checked', 'true')
      await expectPolicies(dialog, 'turnover', false)
      await expect(dialog.getByTestId('btn-simulate-matchday'), `${tag}: the matchday target`).toBeEnabled()
    })
    await dialog.getByTestId('auto-policy-best').tap()
    await expect(dialog.getByTestId('auto-policy-best')).toHaveAttribute('aria-checked', 'true')
    const beforeRun = await savedWorld(p)
    expect(beforeRun.policy).toBe('turnover')
    await dialog.getByTestId('btn-simulate-matchday').tap()
    await expect(dialog).toHaveCount(0)
    // play to matchday 2, answering every decision stop and choosing Best again for each leg of the run
    let reached = false
    for (let n = 0; n < 40 && !reached; n++) {
      await homeAfter(p, 600_000)
      await expect(stop).toBeVisible({ timeout: 60_000 })
      if (await stop.getAttribute('data-reason') === 'target-reached') { reached = true; break }
      await answerDecisions(p)
      await homeSettled(p, 60_000)
      await openFixtures()
      const next = p.getByTestId('dialog-simulate')
      await chooseBestAndRun(next)
    }
    expect(reached, 'Simulate reached matchday 2').toBe(true)
    const afterRun = await waitSaved(p, (s) => s.phase === 'matchday' && s.next === 2 && s.policy === 'turnover' && s.delegation?.lineup === true,
      'the run left the stored policy turnover')
    expect(afterRun.policy).toBe('turnover')
    // Home's Simulate opens the choice from the career's stored policy again, not from the run's Best
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await expect(p.getByTestId('btn-simulate')).toBeEnabled({ timeout: 60_000 })
    await p.getByTestId('btn-simulate').tap()
    const homeDialog = p.getByTestId('dialog-simulate')
    await expect(homeDialog).toBeVisible()
    await expect(homeDialog.getByTestId('switch-simulate-lineup')).toHaveAttribute('aria-checked', 'true')
    await expectPolicies(homeDialog, 'turnover', false)
    // and the first target from Home
    await atSizes(p, 'simulate-home', async (tag) => {
      await homeDialog.locator('[data-testid^="btn-simulate-"]').first().scrollIntoViewIfNeeded()
      expect(await primary(homeDialog), `${tag}: the primary key`).toEqual(['btn-simulate-next-window'])
    })
    await homeDialog.getByTestId('btn-simulate-close').tap()
    await expect(homeDialog).toHaveCount(0)
  })

  test('UI-3479: each formation name on the manager\'s card stays on one line, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(180_000)
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await p.getByTestId('home-manager-key').tap()
    const card = p.getByTestId('dialog-manager')
    await expect(card).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await expect(card.getByTestId('manager-card-formation').first()).toHaveAttribute('data-preferred', 'true')
    expect(await card.getByTestId('manager-card-formation').count(), 'the coach knows more than one formation').toBeGreaterThan(1)
    await atSizes(p, 'manager-card', async (tag) => {
      const lines = await formationLines(card)
      expect(lines.length, `${tag}: every formation`).toBeGreaterThan(1)
      for (const l of lines) {
        expect.soft(l.text, `${tag}: ${l.formation} has a name`).not.toBe('')
        expect.soft(l.rects, `${tag}: ${l.text} on one line`).toBe(1)
        expect.soft(l.height, `${tag}: ${l.text} is one line high`).toBeLessThanOrEqual(l.fontSize * 1.8)
        expect.soft(l.inside, `${tag}: ${l.text} inside the card`).toBe(true)
      }
      await card.getByTestId('manager-card-formations').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    })
    await p.getByTestId('btn-close-person').tap()
    await expect(card).toHaveCount(0)
  })
})
