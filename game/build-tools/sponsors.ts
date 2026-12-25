// The source of the module that stands in for game/src/sponsors/bundled.ts when SPONSORS_DIR names a folder: the folder's
// list.json as LIST_TEXT and each logo it names imported with ?url, from the folder first else the game's own assets.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const LOGO_PATH = /^\/sponsors\/([A-Za-z0-9._-]+\.(?:svg|png))$/

/** A module exporting LIST_TEXT and LOGOS for the sponsors list in `dir`, its logos from `dir` else `ownLogos`. */
export function sponsorsModule(dir: string, ownLogos: string): string {
  const folder = path.resolve(ROOT, dir)
  const own = path.resolve(ROOT, ownLogos)
  const text = fs.readFileSync(path.join(folder, 'list.json'), 'utf8')
  const list = JSON.parse(text) as { sponsors?: unknown } | null
  const sponsors = list && typeof list === 'object' && Array.isArray(list.sponsors) ? list.sponsors : []
  const files = new Set<string>()
  for (const raw of sponsors) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const logo = (raw as { logo?: unknown }).logo
    if (typeof logo !== 'string') continue
    const file = LOGO_PATH.exec(logo)?.[1]
    if (file) files.add(file)
  }
  const names = [...files].sort()
  const imports: string[] = []
  const entries: string[] = []
  for (const [i, file] of names.entries()) {
    const from = fs.existsSync(path.join(folder, file)) ? folder : fs.existsSync(path.join(own, file)) ? own : null
    if (from === null) throw new Error(`sponsors: no logo file: ${file}`)
    imports.push(`import logo${i} from ${JSON.stringify(path.join(from, file) + '?url')}`)
    entries.push(`  ${JSON.stringify(file)}: logo${i},`)
  }
  return [
    ...imports,
    '',
    `export const LIST_TEXT: string = ${JSON.stringify(text)}`,
    'export const LOGOS: Record<string, string> = {',
    ...entries,
    '}',
    '',
  ].join('\n')
}
