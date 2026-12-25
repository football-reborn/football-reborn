// the service worker of the build that goes online (game/build-tools/offline.ts) is registered after the window has loaded and 3
// seconds have passed, so the first visit is not held up and a browser that refuses storage plays as today.
import { ONLINE, ownFile } from '../worker/release.ts'

export function registerOffline(): void {
  if (!ONLINE || !('serviceWorker' in navigator)) return
  const register = () => {
    setTimeout(() => {
      try {
        navigator.serviceWorker.register(ownFile('/sw.js'), { updateViaCache: 'none' }).catch(() => {})
      } catch { /* storage refused: the game plays as today */ }
    }, 3000)
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}
