/// <reference types="vite/client" />

/** game/package.json's version, written in by vite.config.ts at build time. */
declare const __GAME_VERSION__: string
/** the build's short commit and its date (YYYY-MM-DD), each '' when the build had no commit to name. The build number. */
declare const __GAME_BUILD__: { commit: string; date: string; build: number }
/** whether this build is the one that goes online (GAME_SERVE=build), false in the dev server and every other build. */
declare const __GAME_ONLINE__: boolean
/** whether this build is the Android app's web bundle (GAME_SERVE=app), false in the dev server and every other build. */
declare const __GAME_APP__: boolean
/** the online editor's origin (build-tools/origins.ts editorOrigin), '' in the app build. */
declare const __GAME_EDITOR_ORIGIN__: string
/** the origin of the editor's `/shelf` page (build-tools/origins.ts shelfOrigin), '' outside the online build and local editor. */
declare const __GAME_SHELF_ORIGIN__: string
/** the publisher's build settings (build-tools/settings.ts), written in by vite.config.ts at build time. */
declare const __GAME_SETTINGS__: import('./app/settings.ts').GameSettings

interface Window {
  frShell?: import('./app/shell.ts').ShellInfo
  frClose?: () => Promise<import('./app/device-save.ts').CloseQuestion | null>
}
