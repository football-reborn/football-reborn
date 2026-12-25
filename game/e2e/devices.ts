// The screens the game is checked on. The phone: an Android phone at 360×780, DPR 3. The MatePad: his screenshots are 2800×1840 px
// in landscape with Brave's bars 270 px tall; at 1200 CSS px across (DPR 7/3, the width Tactics' P6 row already uses) the page
// under the bars is 1200×673, and in portrait 789×1084. Tactics' P6 row keeps its 1200×790, the whole screen without the bars.
import { devices } from '@playwright/test'

const ANDROID_PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
/** Brave on an Android tablet reports Chrome's tablet agent: no "Mobile". */
const ANDROID_TABLET_UA = devices['Galaxy Tab S4'].userAgent.replace(/Chrome\/[\d.]+/, 'Chrome/131.0.0.0')

export const PHONE = { viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: ANDROID_PHONE_UA }
export const MATEPAD_LANDSCAPE = { viewport: { width: 1200, height: 673 }, deviceScaleFactor: 7 / 3, isMobile: true, hasTouch: true, userAgent: ANDROID_TABLET_UA }
export const MATEPAD_PORTRAIT = { viewport: { width: 789, height: 1084 }, deviceScaleFactor: 7 / 3, isMobile: true, hasTouch: true, userAgent: ANDROID_TABLET_UA }
