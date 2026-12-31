// the publisher's build settings, read from the environment by build-tools/settings.ts and written in by vite.config.ts at build
// time. Outside a Vite build (Node's tests) none is set, so every setting is ''.
export interface GameSettings {
  /** the address of the publisher's sponsors list; '' shows the build's own list alone */
  sponsorsUrl: string
  /** the address the game is served at, ending with /; '' leaves the page without og:url */
  playUrl: string
  /** the website's address, ending with /; '' hides page 140's guide line */
  siteUrl: string
  /** the picture of a shared link; '' leaves the page without og:image or twitter:card */
  shareImageUrl: string
  /** the website's Privacy policy; '' hides its link */
  privacyUrl: string
  /** the website's Cookie policy; '' hides its link */
  cookiesUrl: string
  /** the website's section that says where to send feedback; '' hides its link */
  feedbackUrl: string
  /** the shared cookie's domain; '' keeps the choice in the browser's storage */
  cookieDomain: string
  /** the address that receives the daily count; '' counts nothing */
  countUrl: string
  /** the site token of the analytics beacon; '' loads no beacon */
  analyticsToken: string
  /** the online apps.json the apps read; '' looks for no update */
  appsUrl: string
  /** the address the app download links start from, ending with /; '' looks for no update */
  appDownloadUrl: string
}

export const EMPTY_SETTINGS: GameSettings = {
  sponsorsUrl: '', playUrl: '', siteUrl: '', shareImageUrl: '', privacyUrl: '', cookiesUrl: '', feedbackUrl: '',
  cookieDomain: '', countUrl: '', analyticsToken: '', appsUrl: '', appDownloadUrl: '',
}

export const SETTINGS: GameSettings = typeof __GAME_SETTINGS__ === 'object' ? __GAME_SETTINGS__ : EMPTY_SETTINGS
/** the origin the game is served at, '' with no playUrl. */
export const PLAY_ORIGIN = SETTINGS.playUrl === '' ? '' : new URL(SETTINGS.playUrl).origin
