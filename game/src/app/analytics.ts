// Cloudflare Web Analytics' beacon, appended to the online web build on its own origin only and only once the player accepted
// analytics. The token is public, as every page that counts with it shows it; it is the site's token, not its tag (with the tag the
// report is refused by CORS). No other build loads this module.
import { consent } from './count.ts'
import { PLAY_ORIGIN, SETTINGS } from './settings.ts'
import { ONLINE } from '../worker/release.ts'

export const BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js'
export const BEACON_TOKEN = SETTINGS.analyticsToken

let loaded = false

/** Appends the beacon script once when this is the online build on its origin and consent is accepted. */
export function startAnalytics(): void {
  if (loaded || !ONLINE || BEACON_TOKEN === '' || PLAY_ORIGIN === '') return
  let origin = ''
  try {
    origin = (globalThis as { location?: { origin?: string } }).location?.origin ?? ''
  } catch {
    return
  }
  if (origin !== PLAY_ORIGIN || consent() !== 'accepted') return
  loaded = true
  const script = document.createElement('script')
  script.src = BEACON_SRC
  script.defer = true
  script.setAttribute('data-cf-beacon', JSON.stringify({ token: BEACON_TOKEN }))
  document.head.appendChild(script)
}
