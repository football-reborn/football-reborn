// The game's Playwright suite (runtime-design §12.7): the phone viewport, one worker, the JSON report the game-ui adapter
// reads. scripts/e2e-game.sh serves the build and sets GAME_URL.
import { defineConfig, devices } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

// the Chromium shell of this Playwright version lives in the user's shared browser cache, where another project's
// Playwright can remove it. A run started here installs it when it is missing, as scripts/e2e-game.sh does for the suite,
// and starts no install when it is there, because every install also removes the browsers no link in the cache names.
function browserCache(): string {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Caches', 'ms-playwright')
  if (process.platform === 'win32') return join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'ms-playwright')
  return join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'ms-playwright')
}
if (!process.env.CI && process.env.PLAYWRIGHT_BROWSERS_PATH !== '0') {
  const core = dirname(createRequire(import.meta.url).resolve('playwright-core/package.json'))
  const { browsers } = JSON.parse(readFileSync(join(core, 'browsers.json'), 'utf8')) as { browsers: { name: string; revision: string }[] }
  const shell = browsers.find((b) => b.name === 'chromium-headless-shell')
  if (shell && !existsSync(join(browserCache(), `chromium_headless_shell-${shell.revision}`, 'INSTALLATION_COMPLETE')))
    execFileSync(process.execPath, [join(core, 'cli.js'), 'install', '--only-shell', 'chromium'], { stdio: 'inherit' })
}

// every test but the notice's own starts from a device that already chose "only technical cookies", so the consent notice
// does not cover the screens' feet and tabs. The notice's own tests set an empty storageState.
const SERVED = process.env.GAME_URL ?? 'http://127.0.0.1:2101'
const CHOSEN = { cookies: [], origins: [{ origin: new URL(SERVED).origin, localStorage: [{ name: 'fr-notice', value: 'declined' }] }] }

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  outputDir: './test-results',
  reporter: [['list'], ['json', { outputFile: '../reports/e2e/playwright.json' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: SERVED,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    storageState: CHOSEN,
  },
})
