// Keeps the screen on, for the bench and the followed match, as the intro mockup does: a Screen Wake Lock where the browser offers
// one (https and localhost), otherwise a muted, invisible looping video drawn from a canvas, which is what plain http on the
// tailnet gets. The lock is dropped while the page is hidden and taken again when it comes back. The app uses the native keep-awake
// plugin instead, loaded only there, and tolerates stop before it has loaded.
import { APP } from '../worker/release.ts'

export interface Awake { stop(): void }

type KeepAwakeModule = { KeepAwake: { keepAwake(): Promise<void>; allowSleep(): Promise<void> } }

// the constant is read here, not through APP: only so does the bundler leave the plugin out of the web build
const plugin = (): Promise<KeepAwakeModule> =>
  typeof __GAME_APP__ === 'boolean' && __GAME_APP__ ? import('@capacitor-community/keep-awake') : Promise.reject(new Error('the web build has no keep-awake plugin'))

/** a promise must never resolve to the plugin itself: Capacitor's plugin answers every name, `then` included, so the promise takes
 *  it for another promise, calls KeepAwake.then and never settles. The module that holds it is passed on instead. */
export function nativeAwake(load: () => Promise<KeepAwakeModule> = plugin): Awake {
  let on = true
  let kept = false
  const loaded = load()
  void loaded.then((m) => {
    if (!on) return
    kept = true
    return m.KeepAwake.keepAwake()
  }).catch(() => {})
  return {
    stop() {
      if (!on) return
      on = false
      if (kept) void loaded.then((m) => m.KeepAwake.allowSleep()).catch(() => {})
    },
  }
}

export function keepAwake(): Awake {
  if (APP) return nativeAwake()
  let on = true
  let lock: WakeLockSentinel | null = null
  let asking = false
  let video: HTMLVideoElement | null = null
  let canvas: HTMLCanvasElement | null = null
  let timer = 0
  let n = 0

  const paint = () => { const x = canvas?.getContext('2d'); if (x) { x.fillStyle = n++ & 1 ? '#000' : '#010101'; x.fillRect(0, 0, 2, 2) } }
  function startVideo(): void {
    if (!video) {
      const c = document.createElement('canvas')
      if (!c.captureStream) return
      c.width = c.height = 2
      canvas = c
      paint()
      const v = document.createElement('video')
      v.muted = true; v.loop = true; v.playsInline = true; v.disablePictureInPicture = true; v.tabIndex = -1
      for (const a of ['muted', 'loop', 'playsinline']) v.setAttribute(a, '')
      v.setAttribute('aria-hidden', 'true')
      // as large as the screen, so the browser counts it as a video being watched
      v.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;opacity:0;pointer-events:none;z-index:-1'
      v.srcObject = c.captureStream(1)
      document.body.appendChild(v)
      video = v
    }
    clearInterval(timer)
    video.play().catch(() => {})
    timer = window.setInterval(paint, 1000)   // a new frame each second keeps the stream going
  }
  function acquire(): void {
    if (!on || document.hidden) return
    if (!navigator.wakeLock || video) { startVideo(); return }
    if (lock || asking) return
    asking = true
    navigator.wakeLock.request('screen').then((l) => {
      asking = false
      if (!on || document.hidden) { l.release().catch(() => {}); return }
      lock = l
      l.addEventListener('release', () => { if (lock === l) lock = null })
    }, () => { asking = false; startVideo() })   // refused (power saving, a policy): the video instead
  }
  const onVisible = () => { if (!document.hidden) acquire() }
  document.addEventListener('visibilitychange', onVisible)
  acquire()
  return {
    stop() {
      on = false
      document.removeEventListener('visibilitychange', onVisible)
      lock?.release().catch(() => {}); lock = null
      clearInterval(timer)
      video?.pause(); video?.remove(); video = null
    },
  }
}
