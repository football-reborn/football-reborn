// Conformance flow: executes the behaviour rows of the spec areas listed in specs/INDEX.tsv.
//   node scripts/conformance.ts --all          full conformance (every indexed area)
//   node scripts/conformance.ts <path>...      partial: the areas whose scope matches the paths
//   node scripts/conformance.ts --register     every area's rows and executors checked against each other, no row executed
//   --areas <glob>[,<glob>…]                   of those, only the areas whose name (the file's, less .tsv) a glob matches
//   --skip-areas <glob>[,<glob>…]              of those, leave out the areas whose name a glob matches
//   --list                                     print the IDs of the rows that would run, one a line, and run none
// With --areas or --skip-areas the empty-area, row-cap, index-count and duplicate-ID checks read every indexed area, so each part
// of a split run (e2e.yml: `--skip-areas 'game-ui*'` beside the Playwright shards, `--areas 'game-ui*'` after them) checks the
// whole index; a selection with no area exits 0.
// Each area `specs/<area>.tsv` is executed by `specs/adapters/<area>.ts`, which exports
// `rows: Record<id, (row) => void | Promise<void>>`. A row without an executor, an executor without
// a row, a duplicate ID, a stale index count or a failing assertion makes the run exit 1.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export interface SpecRow { id: string; when: string; expect: string; file: string; dec?: string }
export type RowExecutors = Record<string, (row: SpecRow) => void | Promise<void>>

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// The index convention caps an area file at 40 rows; split the file before it grows past that.
const MAX_ROWS = 40

function readTsvAt(root: string, rel: string, required: string[], optional: string[] = []): Record<string, string>[] {
  const lines = fs.readFileSync(path.join(root, rel), 'utf8').replace(/\n$/, '').split('\n')
  const header = lines[0].split('\t')
  const known = [...required, ...optional]
  if (!required.every((c) => header.includes(c)) || !header.every((c) => known.includes(c))) {
    throw new Error(`${rel}: header must be ${required.join(',')}${optional.length ? ` [+${optional.join(',')}]` : ''}`)
  }
  return lines.slice(1).map((line, i) => {
    const cells = line.split('\t')
    if (cells.length !== header.length) throw new Error(`${rel}:${i + 2}: ${cells.length} cells, header has ${header.length}`)
    return Object.fromEntries(header.map((c, j) => [c, cells[j]]))
  })
}

// fnmatchcase semantics: `*` crosses `/`, no implicit prefix match.
const globToRegExp = (glob: string) =>
  new RegExp(`^${glob.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`)
export const matchesScope = (scope: string, file: string) => scope.split(';').some((g) => globToRegExp(g).test(file))

const USAGE = 'usage: node scripts/conformance.ts --all | --register | <affected path>... [--areas <glob>,...] [--skip-areas <glob>,...] [--list]'

export interface Options { all: boolean; register: boolean; paths: string[]; areas: string[] | null; skipAreas: string[]; list: boolean }

/** The command line: --all, --register (every area, no row executed) or the paths, the area selectors (globs over area names, comma-separated) and --list. */
export function parseOptions(args: string[]): Options {
  const o: Options = { all: false, register: false, paths: [], areas: null, skipAreas: [], list: false }
  const globs = (v: string | undefined, flag: string) => {
    const gs = (v ?? '').split(',').map((g) => g.trim()).filter(Boolean)
    if (gs.length === 0) throw new Error(`${flag} needs one glob or more`)
    return gs
  }
  for (let i = 0; i < args.length; i++) {
    const a = args[i], [flag, inline] = a.startsWith('--') && a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, undefined]
    if (flag === '--all' && inline === undefined) o.all = true
    else if (flag === '--register' && inline === undefined) o.all = o.register = true
    else if (flag === '--list' && inline === undefined) o.list = true
    else if (flag === '--areas') o.areas = [...(o.areas ?? []), ...globs(inline ?? args[++i], flag)]
    else if (flag === '--skip-areas') o.skipAreas.push(...globs(inline ?? args[++i], flag))
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`)
    else o.paths.push(a)
  }
  if (o.all === (o.paths.length > 0)) throw new Error(o.all ? `${o.register ? '--register' : '--all'} takes no path` : 'give --all, --register or the affected paths')
  return o
}

/** An area's name: its file's, less .tsv (specs/game-ui-matchdays.tsv is game-ui-matchdays). */
export const areaName = (file: string) => path.basename(file, '.tsv')

/** Whether an area of this name is kept by the selectors. */
export const keepsArea = (o: Pick<Options, 'areas' | 'skipAreas'>, name: string) =>
  (o.areas === null || o.areas.some((g) => globToRegExp(g).test(name))) && !o.skipAreas.some((g) => globToRegExp(g).test(name))

export async function main(args: string[], root = ROOT): Promise<number> {
  let opts: Options
  try {
    opts = parseOptions(args)
  } catch (e) {
    console.error(`conformance: ${(e as Error).message}`)
    console.error(USAGE)
    return 1
  }
  const readTsv = (rel: string, required: string[], optional: string[] = []) => readTsvAt(root, rel, required, optional)
  const full = opts.all, selector = opts.areas !== null || opts.skipAreas.length > 0
  const index = readTsv('specs/INDEX.tsv', ['path', 'scope', 'rows'])
  if (index.length === 0) throw new Error('specs/INDEX.tsv lists no area')
  const paths = index.map((e) => e.path)
  if (new Set(paths).size !== paths.length) throw new Error('specs/INDEX.tsv lists an area twice')
  if (!full) {
    const unmatched = opts.paths.filter((a) => !index.some((e) => matchesScope(e.scope, a)))
    if (unmatched.length) throw new Error(`no spec area covers: ${unmatched.join(', ')}`)
  }
  const selected = index.filter((e) => (full || opts.paths.some((a) => matchesScope(e.scope, a))) && keepsArea(opts, areaName(e.path)))
  const decisions = new Set(fs.readFileSync(path.join(root, 'DECISIONS.md'), 'utf8').match(/^## (DEC-\d+):/gm)?.map((h) => h.slice(3, -1)))

  const failures: string[] = []
  const executed: string[] = []
  // The checks that read only the area files, over every area with a selector, else over the selected ones; a row whose ID an
  // earlier row of these areas holds is a duplicate and does not run.
  const rowsOf = new Map<string, SpecRow[]>()
  const duplicates = new Set<SpecRow>()
  const seen = new Set<string>()
  for (const entry of selector ? index : selected) {
    const rows = readTsv(entry.path, ['id', 'when', 'expect', 'file'], ['dec']) as unknown as SpecRow[]
    rowsOf.set(entry.path, rows)
    if (rows.length === 0) failures.push(`${entry.path}: empty area`)
    if (rows.length > MAX_ROWS) failures.push(`${entry.path}: ${rows.length} rows, split it before ${MAX_ROWS}`)
    if (rows.length !== Number(entry.rows)) failures.push(`${entry.path}: index says ${entry.rows} rows, file has ${rows.length}`)
    for (const row of rows) {
      if (seen.has(row.id)) { failures.push(`${row.id}: duplicate spec ID`); duplicates.add(row) } else seen.add(row.id)
    }
  }
  if (opts.list) {
    for (const entry of selected) for (const row of rowsOf.get(entry.path)!) if (!duplicates.has(row)) console.log(row.id)
    for (const f of failures) console.error(`  ${f}`)
    return failures.length === 0 ? 0 : 1
  }
  for (const entry of selected) {
    const rows = rowsOf.get(entry.path)!

    const adapter = path.join(root, 'specs/adapters', `${areaName(entry.path)}.ts`)
    if (!fs.existsSync(adapter)) { failures.push(`${entry.path}: no adapter at ${path.relative(root, adapter)}`); continue }
    const executors: RowExecutors = (await import(pathToFileURL(adapter).href)).rows
    for (const id of Object.keys(executors)) {
      if (!rows.some((r) => r.id === id)) failures.push(`${id}: adapter executes an ID with no spec row`)
    }
    for (const row of rows) {
      if (duplicates.has(row)) continue
      if (!fs.existsSync(path.join(root, row.file))) { failures.push(`${row.id}: file ${row.file} does not exist`); continue }
      if (row.dec && !decisions.has(row.dec)) { failures.push(`${row.id}: ${row.dec} is not in DECISIONS.md`); continue }
      const run = executors[row.id]
      if (!run) { failures.push(`${row.id}: unknown spec ID (no executor in ${path.relative(root, adapter)})`); continue }
      if (opts.register) continue
      try {
        await run(row)
        executed.push(row.id)
        console.log(`  PASS ${row.id}`)
      } catch (e) {
        failures.push(`${row.id}: ${(e as Error).message.split('\n')[0]}`)
        console.log(`  FAIL ${row.id}`)
      }
    }
  }
  for (const f of failures) console.error(`  ${f}`)
  if (opts.register) {
    console.log(`conformance register: ${seen.size} rows in ${selected.length} areas, ${failures.length} errors`)
    return failures.length === 0 ? 0 : 1
  }
  console.log(JSON.stringify({
    flow: 'conformance',
    scope: full ? 'full' : 'partial',
    selected: selected.map((e) => e.path),
    remaining: paths.filter((p) => !selected.some((e) => e.path === p)),
    executed: executed.length,
    failed: failures.length,
  }))
  if (selector && selected.length === 0) return failures.length === 0 ? 0 : 1
  return failures.length === 0 && executed.length > 0 ? 0 : 1
}

if (import.meta.main) {
  try {
    process.exitCode = await main(process.argv.slice(2))
  } catch (e) {
    console.error(`conformance: ${(e as Error).message}`)
    process.exitCode = 1
  }
}
