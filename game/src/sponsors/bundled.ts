// The build's own sponsors list and its logos, by file name. vite.config.ts replaces this module with the publisher's folder
// when SPONSORS_DIR is set (build-tools/sponsors.ts).
import listText from './default-list.json?raw'

export const LIST_TEXT: string = listText
/** The build's logos, by file name: each logo named in the build's list is looked up here. */
export const LOGOS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob('../assets/sponsors/*', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)
    .map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]),
)
