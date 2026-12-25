/// <reference path="../vite-env.d.ts" />
// the Android app's update notice. An installed app reads the online version.json when Start opens, and offers the new APK when its
// build number is higher than its own. Pure helpers, so Node's tests run them; the web build asks for nothing. The Update link goes
// to the website's counted download address, which counts the update and redirects to the APK.
import { SETTINGS } from './settings.ts'

export const VERSION_URL = SETTINGS.androidVersionUrl
export const UPDATE_URL = SETTINGS.androidDownloadUrl
export const UPDATE_TIMEOUT_MS = 5000

const VERSION = /^\d+\.\d+\.\d+$/

export interface NewerVersion { version: string }

/** the version an online version.json offers when it is newer than `ownBuild`; null for a bad shape, build 0 or older. */
export function newer(raw: unknown, ownBuild: number): NewerVersion | null {
  if (!Number.isInteger(ownBuild) || ownBuild <= 0) return null
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const { version, build } = raw as { version?: unknown; build?: unknown }
  if (typeof version !== 'string' || !VERSION.test(version)) return null
  if (typeof build !== 'number' || !Number.isInteger(build) || build <= ownBuild) return null
  return { version }
}

const app = (): boolean => (typeof __GAME_APP__ === 'boolean' ? __GAME_APP__ : false)
const ownBuild = (): number =>
  typeof __GAME_BUILD__ === 'object' && typeof __GAME_BUILD__.build === 'number' ? __GAME_BUILD__.build : 0

let later = false
/** Later on the notice: no more asked or shown until the app opens again. */
export const putOffUpdate = (): void => { later = true }

/** asks the website for version.json with no cache and a 5 s timeout; null in the web build, after Later or on any failure. */
export async function checkUpdate(): Promise<NewerVersion | null> {
  if (!app() || later || VERSION_URL === '' || UPDATE_URL === '') return null
  try {
    const res = await fetch(VERSION_URL, { cache: 'no-store', signal: AbortSignal.timeout(UPDATE_TIMEOUT_MS) })
    if (!res.ok) return null
    return newer(await res.json(), ownBuild())
  } catch {
    return null
  }
}
