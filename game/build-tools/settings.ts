// The publisher's build settings, read from the environment by vite.config.ts and written into the bundle as __GAME_SETTINGS__
// (game/src/app/settings.ts). Each setting is a string, '' when its variable is unset or empty; a setting that is an address must be
// an absolute https: URL. Adding a setting adds a field to GameSettings and one line to SETTINGS.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { GameSettings } from '../src/app/settings.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const isHttpsUrl = (value: string): boolean => {
  if (!/^https:\/\/[^/\s?#]+/i.test(value)) return false
  try { return new URL(value).protocol === 'https:' } catch { return false }
}

/** An https address ending with /, with no query or fragment. */
const isHttpsFolder = (value: string): boolean => {
  if (!isHttpsUrl(value) || !value.endsWith('/')) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.search === '' && url.hash === '' && url.username === '' && url.password === ''
  } catch {
    return false
  }
}

/** An https address at the root, with the trailing slash and no path, query or fragment. */
const isSiteAddress = (value: string): boolean => {
  if (!isHttpsUrl(value) || !value.endsWith('/')) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.pathname === '/' && url.search === '' && url.hash === ''
      && url.username === '' && url.password === ''
  } catch {
    return false
  }
}

/** A lower-case bare host name with at least two labels, as a cookie domain. */
const isCookieDomain = (value: string): boolean => {
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(value)) return false
  return value.length <= 253 && value.split('.').every((label) => label.length <= 63)
}

/** Letters, digits, hyphens and underscores. */
const isAnalyticsToken = (value: string): boolean => /^[A-Za-z0-9_-]+$/.test(value)

const SETTINGS: readonly { key: keyof GameSettings; variable: string; check?: (value: string) => boolean; expectation?: string }[] = [
  { key: 'sponsorsUrl', variable: 'SPONSORS_URL', check: isHttpsUrl },
  { key: 'playUrl', variable: 'PLAY_URL', check: isSiteAddress, expectation: 'an https address ending with / at the root' },
  { key: 'siteUrl', variable: 'SITE_URL', check: isSiteAddress, expectation: 'an https address ending with / at the root' },
  { key: 'shareImageUrl', variable: 'SHARE_IMAGE_URL', check: isHttpsUrl },
  { key: 'privacyUrl', variable: 'PRIVACY_URL', check: isHttpsUrl },
  { key: 'cookiesUrl', variable: 'COOKIES_URL', check: isHttpsUrl },
  { key: 'feedbackUrl', variable: 'FEEDBACK_URL', check: isHttpsUrl },
  { key: 'cookieDomain', variable: 'COOKIE_DOMAIN', check: isCookieDomain, expectation: 'a lower-case host name' },
  { key: 'countUrl', variable: 'COUNT_URL', check: isHttpsUrl },
  { key: 'analyticsToken', variable: 'ANALYTICS_TOKEN', check: isAnalyticsToken, expectation: 'letters, digits, - and _' },
  { key: 'appsUrl', variable: 'APPS_URL', check: isHttpsUrl },
  { key: 'appDownloadUrl', variable: 'APP_DOWNLOAD_URL', check: isHttpsFolder, expectation: 'an https address ending with /' },
]

/** The publisher's settings from `env`: each trimmed, '' when unset; a value that fails its check throws naming its variable. */
export function readSettings(env: NodeJS.ProcessEnv = process.env): GameSettings {
  const settings = {} as GameSettings
  for (const s of SETTINGS) {
    const value = (env[s.variable] ?? '').trim()
    if (s.check && value && !s.check(value)) {
      throw new Error(`settings: ${s.variable} is not ${s.expectation ?? 'an https address'}: ${value}`)
    }
    settings[s.key] = value
  }
  return settings
}

/** BUILD_NUMBER_OFFSET as a whole number of 0 or more; unset or empty is 0, anything else throws naming it. */
export function buildNumberOffset(env: NodeJS.ProcessEnv = process.env): number {
  const value = (env.BUILD_NUMBER_OFFSET ?? '').trim()
  if (value === '') return 0
  if (!/^\d+$/.test(value)) throw new Error(`settings: BUILD_NUMBER_OFFSET is not a whole number of 0 or more: ${value}`)
  return Number(value)
}

/** SPONSORS_DIR resolved against the repository's root; null when unset, an Error naming it when the folder has no list.json. */
export function sponsorsDir(env: NodeJS.ProcessEnv = process.env): string | null {
  const value = (env.SPONSORS_DIR ?? '').trim()
  if (value === '') return null
  const dir = path.resolve(ROOT, value)
  if (!fs.existsSync(path.join(dir, 'list.json'))) throw new Error(`settings: SPONSORS_DIR has no list.json: ${dir}`)
  return dir
}

/**
 * The game's page with its build settings filled in: the play address in og:url, the share picture in og:image. An empty play
 * address drops the og:url line; an empty share picture drops every og:image line and twitter:card.
 */
export function pageSettings(html: string, settings: GameSettings): string {
  let out = html
  if (settings.playUrl === '') out = out.replace(/^[ \t]*<meta property="og:url"[^>]*>\r?\n?/m, '')
  else out = out.replaceAll('%PLAY_URL%', settings.playUrl)
  if (settings.shareImageUrl === '') {
    out = out.replace(/^[ \t]*<meta property="og:image(?::[^"]*)?"[^>]*>\r?\n?/gm, '')
    out = out.replace(/^[ \t]*<meta name="twitter:card"[^>]*>\r?\n?/m, '')
  } else {
    out = out.replaceAll('%SHARE_IMAGE_URL%', settings.shareImageUrl)
  }
  return out
}
