// a context made by browser.newContext does not take the suite's declined consent choice when it names its own origin (the offline
// server, a build served at another origin) or its own storageState. Every e2e context but the notice's own starts with the notice
// already declined, for the origin its baseURL names.
import type { Browser, BrowserContext, BrowserContextOptions } from '@playwright/test'

const SERVED = process.env.GAME_URL ?? 'http://127.0.0.1:2101'
const originOf = (baseURL: string | undefined): string => {
  try {
    const url = new URL(baseURL ?? SERVED)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : new URL(SERVED).origin
  } catch {
    return new URL(SERVED).origin
  }
}
export const chosenStorage = (origin = originOf(undefined)) => ({
  cookies: [],
  origins: [{ origin, localStorage: [{ name: 'fr-notice', value: 'declined' }] }],
})
export function newChosenContext(browser: Browser, options: BrowserContextOptions = {}): Promise<BrowserContext> {
  return browser.newContext({ ...options, storageState: options.storageState ?? chosenStorage(originOf(options.baseURL)) })
}
