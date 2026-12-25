// with G167_SHOTS set to a folder, a test saves the screen it reached at the phone's size (360×780) and the MatePad's in landscape
// (1200×673), each as <name>-phone.png and <name>-tablet.png; unset, nothing is saved.
import fs from 'node:fs'

import type { Locator, Page } from '@playwright/test'

import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'

const SHOTS = process.env.G167_SHOTS ?? ''
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true })
const SIZES = [{ tag: 'phone', size: PHONE.viewport }, { tag: 'tablet', size: MATEPAD_LANDSCAPE.viewport }] as const

/** The screen at both sizes, `at` scrolled to the centre first; the page is left at the phone's size. */
export async function shots(p: Page, name: string, at?: Locator): Promise<void> {
  if (!SHOTS) return
  for (const s of SIZES) {
    await p.setViewportSize(s.size)
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    if (at && await at.count()) await at.first().evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(300)
    await p.screenshot({ path: `${SHOTS}/${name}-${s.tag}.png` })
  }
  await p.setViewportSize(PHONE.viewport)
}
