// The one module that knows which system the game runs on and loads the native code it needs. The web build carries no Capacitor
// code: every dynamic import of a native module reads __GAME_APP__ at its own site, so the bundler leaves it out of the web build.
export type System = 'web' | 'android' | 'windows' | 'linux'
export type DesktopFile = 'windows' | 'deb' | 'appimage'
export type AppFile = 'android' | DesktopFile

export interface ShellInfo { platform: 'windows' | 'linux'; file: DesktopFile }

export interface Awake { stop(): void }
export type KeepAwakeModule = { KeepAwake: { keepAwake(): Promise<void>; allowSleep(): Promise<void> } }

type NativeModule = {
  initNative(): void
  shareFile(name: string, bytes: Uint8Array): Promise<void>
}

/** web when this is not the app build; the desktop's platform from window.frShell; android otherwise. */
export function system(win: unknown = typeof window === 'undefined' ? undefined : window): System {
  if (!(typeof __GAME_APP__ === 'boolean' && __GAME_APP__)) return 'web'
  const platform = (win as { frShell?: Partial<ShellInfo> } | undefined)?.frShell?.platform
  return platform === 'windows' || platform === 'linux' ? platform : 'android'
}

/** android in the Android app, the desktop file in the shell, and null in the web build. */
export function appFile(win: unknown = typeof window === 'undefined' ? undefined : window): AppFile | null {
  const sys = system(win)
  if (sys === 'web') return null
  if (sys === 'android') return 'android'
  const file = (win as { frShell?: Partial<ShellInfo> } | undefined)?.frShell?.file
  return file === 'windows' || file === 'deb' || file === 'appimage' ? file : null
}

// the constant is read here, at the import site, not through system(): only so does the bundler leave the native modules out of the
// web build
const loadNative = (): Promise<NativeModule> =>
  typeof __GAME_APP__ === 'boolean' && __GAME_APP__ ? import('./native.ts') : Promise.reject(new Error('the web build has no native modules'))

/** starts the system Back button listener: only Android has one. */
export async function startBackListener(load: () => Promise<NativeModule> = loadNative, sys: System = system()): Promise<void> {
  if (sys !== 'android') return
  const native = await load()
  native.initNative()
}

/** hands a career's file to Android's share sheet; false when the caller saves it as a browser download. */
export async function shareCareerFile(
  name: string, bytes: Uint8Array, load: () => Promise<NativeModule> = loadNative, sys: System = system(),
): Promise<boolean> {
  if (sys !== 'android') return false
  const native = await load()
  await native.shareFile(name, bytes)
  return true
}

// the constant is read here, at the import site, not through system(): only so does the bundler leave the plugin out of the web build
const loadKeepAwake = (): Promise<KeepAwakeModule> =>
  typeof __GAME_APP__ === 'boolean' && __GAME_APP__ ? import('@capacitor-community/keep-awake') : Promise.reject(new Error('the web build has no keep-awake plugin'))

/** a promise must never resolve to the plugin itself: Capacitor's plugin answers every name, `then` included, so the promise takes
 *  it for another promise, calls KeepAwake.then and never settles. The module that holds it is passed on instead. */
export function nativeAwake(load: () => Promise<KeepAwakeModule> = loadKeepAwake): Awake {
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

/** keeps the screen on with the Android keep-awake plugin; null when the browser's wake lock is used instead. */
export function keepScreenOn(load: () => Promise<KeepAwakeModule> = loadKeepAwake, sys: System = system()): Awake | null {
  if (sys !== 'android') return null
  return nativeAwake(load)
}
