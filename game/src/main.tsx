// The game's entry: the styles, the terminal's face and the app into #root.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './styles/index.css'
import { App } from './app/App.tsx'
import { loadedTexts, pickLang } from './i18n/lang.ts'
import { keptLang, useLang } from './stores/lang.ts'
import { startCounting } from './app/count.ts'
import { currentScreen, useNav } from './app/screens.ts'
import { persistStorage, saveWhenHidden } from './app/device-save.ts'
import { registerOffline } from './app/offline.ts'
import { ONLINE } from './worker/release.ts'
import { useEditorAlmanac } from './stores/editor-almanac.ts'
import { startSponsors } from './sponsors/load.ts'

// The faces are fetched and decoded while Start is on screen, so page 150 opens with it (P6).
// The Latin Extended subsets are asked for too: the coaches' and clubs' names need them.
try {
  for (const face of ['500 16px "IBM Plex Mono"', '600 16px "IBM Plex Mono"', '500 16px Saira', '700 16px Saira']) {
    void document.fonts.load(face, 'Aa\u0105\u0151\u0142\u015f')
  }
} catch { /* no font loading API */ }

// the careers' storage kept by the browser, and the career saved when the app goes to the background
void persistStorage()
saveWhenHidden()

// the shirt sponsors' list, the build's own at once, then the kept one and our website's
startSponsors()

// the build that goes online keeps its release for opening with no connection
registerOffline()

// the app's native Back button, loaded only in the app build so the web bundles carry no Capacitor code
// the constant is read here, not through APP: only so does the bundler leave the native modules out of the web build
if (typeof __GAME_APP__ === 'boolean' && __GAME_APP__) void import('./app/native.ts').then((m) => m.initNative())

// an almanac the online editor hands over, when it opened this page for that
useEditorAlmanac.getState().listen()

// before the first render the kept or device language is put in force; English needs no wait, and a chunk that cannot be loaded
// leaves English. The rest of the boot keeps its order and is not delayed.
const lang = pickLang(keptLang(), navigator.languages?.length ? navigator.languages : [navigator.language])
const render = () => createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
if (loadedTexts(lang)) { void useLang.getState().boot(lang); render() }
else void useLang.getState().boot(lang).then(render)

// the daily count of devices and the careers and seasons played; it sends nothing in a local build and never delays Start. The
// listeners are installed before the choice and each checks consent; the analytics script loads only after Accept all
if (ONLINE) void import('./app/analytics.ts').then((m) => m.startAnalytics())
startCounting({ matchRunning: () => currentScreen(useNav.getState()).name === 'match-chronicle' })
