// what Start's footer and the consent notice say about the game: its version and build (written in by vite.config.ts at build
// time), the website's Privacy and Cookie policies, the game's own Licences page, and the keys the player's analytics choice is
// kept under (fr-notice in localStorage outside the shared domain; fr-consent in a cookie of the shared domain on it). The
// Licences address carries the release's commit in the build that goes online.
import { APP, ownPage } from '../worker/release.ts'
import { SETTINGS } from './settings.ts'

/** game/package.json's version and the build's short commit, date and number; outside a Vite build (Node's tests) none is known. */
export const GAME_VERSION: string = typeof __GAME_VERSION__ === 'string' ? __GAME_VERSION__ : ''
export const GAME_BUILD: { commit: string; date: string; build: number } = typeof __GAME_BUILD__ === 'object' ? __GAME_BUILD__ : { commit: '', date: '', build: 0 }

export const PRIVACY_URL = SETTINGS.privacyUrl
export const COOKIES_URL = SETTINGS.cookiesUrl
export const FEEDBACK_URL = SETTINGS.feedbackUrl
// the address without.html, as the frames ask for theirs (Cloudflare Pages answers /licences.html with a 308 to it). The app opens
// the page on the website, so the phone's browser shows it instead of replacing the game's only window.
export const LICENCES_URL = APP ? (SETTINGS.playUrl ? `${SETTINGS.playUrl}licences` : '/licences.html') : ownPage('/licences')

export const NOTICE_KEY = 'fr-notice'
/** the choice shared by the website and the game. */
export const CONSENT_COOKIE = 'fr-consent'
/** A year on the shared domain and all its subdomains; the language's cookie takes them too. */
const COOKIE_DOMAIN = SETTINGS.cookieDomain
export const CONSENT_COOKIE_ATTRS = `${COOKIE_DOMAIN ? `Domain=${COOKIE_DOMAIN}; ` : ''}Path=/; Max-Age=31536000; SameSite=Lax; Secure`
/** Whether this build can count or measure, and so asks for a choice. */
export const ASKS_CONSENT = SETTINGS.countUrl !== '' || (!APP && SETTINGS.analyticsToken !== '')
