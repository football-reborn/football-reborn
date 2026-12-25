/// <reference path="../vite-env.d.ts" />
// the release the page runs and the address of a fixed-name file of its own release. The build that goes online (GAME_SERVE=build)
// names its release by the build's commit; every fixed-name address the game asks for carries it as `?v=<commit>`, so the service
// worker serves the page only files of its own release. Every other build, and a build with no commit, asks for each address as it
// is. The app build asks for the extensionless pages with.html, because Capacitor's local server does not map them.

export const ONLINE: boolean = typeof __GAME_ONLINE__ === 'boolean' ? __GAME_ONLINE__ : false
export const APP: boolean = typeof __GAME_APP__ === 'boolean' ? __GAME_APP__ : false
/** The online editor's origin, the only one whose almanac the game takes (stores/editor-almanac.ts); '' where it takes none. */
export const EDITOR_ORIGIN: string = typeof __GAME_EDITOR_ORIGIN__ === 'string' ? __GAME_EDITOR_ORIGIN__ : ''
/** The origin whose `/shelf` page lists the editor's almanacs (stores/editor-shelf.ts); '' where the build lists none. */
export const SHELF_ORIGIN: string = typeof __GAME_SHELF_ORIGIN__ === 'string' ? __GAME_SHELF_ORIGIN__ : ''

const COMMIT: string = typeof __GAME_BUILD__ === 'object' ? __GAME_BUILD__.commit : ''

/** The address of a fixed-name file of this build's release, unchanged when the build does not go online or has no commit. */
export function ownFile(path: string): string {
  return ONLINE && COMMIT ? `${path}?v=${COMMIT}` : path
}

/** the address of one of the three extensionless pages; the app asks for its.html file. */
export function ownPage(path: string): string {
  return APP ? `${path}.html` : ownFile(path)
}
