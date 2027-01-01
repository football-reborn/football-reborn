/// <reference path="../vite-env.d.ts" />
// the apps' update notice. An installed app reads the online apps.json when Start opens, and offers the new version when its build
// number is higher than its own and apps.json holds a file for it. Pure helpers, so Node's tests run them; the web build asks for
// nothing. The Update link goes to the website's counted download address for the app's file, which counts the update and redirects
// to the file.
import { getLang } from '../i18n/lang.ts'
import { appFile, type AppFile } from './shell.ts'
import { SETTINGS } from './settings.ts'

export const APPS_URL = SETTINGS.appsUrl
export const DOWNLOAD_URL = SETTINGS.appDownloadUrl
export const UPDATE_TIMEOUT_MS = 5000

const VERSION = /^\d+\.\d+\.\d+$/

export interface NewerVersion { version: string }

/** the counted download address of `file`'s app, with the game's language for the website's page, or '' when there is no app file or download address. */
export function updateUrl(file: AppFile | null = appFile(), base: string = DOWNLOAD_URL): string {
  return file === null || base === '' ? '' : `${base}${file}?from=app&lang=${getLang()}`
}

/** the version an online apps.json offers when it is newer than `ownBuild` and has an entry for `file`; null otherwise. */
export function newer(raw: unknown, ownBuild: number, file: AppFile | null = appFile()): NewerVersion | null {
  if (!Number.isInteger(ownBuild) || ownBuild <= 0) return null
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const { version, build, files } = raw as { version?: unknown; build?: unknown; files?: unknown }
  if (typeof version !== 'string' || !VERSION.test(version)) return null
  if (typeof build !== 'number' || !Number.isInteger(build) || build <= ownBuild) return null
  if (file === null || !files || typeof files !== 'object' || Array.isArray(files)) return null
  const entry = (files as Record<string, unknown>)[file]
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null
  return { version }
}

const app = (): boolean => (typeof __GAME_APP__ === 'boolean' ? __GAME_APP__ : false)
const ownBuild = (): number =>
  typeof __GAME_BUILD__ === 'object' && typeof __GAME_BUILD__.build === 'number' ? __GAME_BUILD__.build : 0

let later = false
/** Later on the notice: no more asked or shown until the app opens again. */
export const putOffUpdate = (): void => { later = true }

/** asks the website for apps.json with no cache and a 5 s timeout; null in the web build, after Later or on any failure. */
export async function checkUpdate(): Promise<NewerVersion | null> {
  if (!app() || later || APPS_URL === '' || DOWNLOAD_URL === '') return null
  try {
    const res = await fetch(APPS_URL, { cache: 'no-store', signal: AbortSignal.timeout(UPDATE_TIMEOUT_MS) })
    if (!res.ok) return null
    return newer(await res.json(), ownBuild())
  } catch {
    return null
  }
}
