// Conformance's area selectors, on a scratch index of three areas: a split run executes the rows of one whole run, each
// once; with a selector the index-count and duplicate-ID checks read every area; a selection with no area passes.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, beforeEach, type TestContext } from 'node:test'

import { keepsArea, main, parseOptions } from './conformance.ts'

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'conformance-'))
after(() => fs.rmSync(scratch, { recursive: true, force: true }))

const ran = (): string[] => ((globalThis as { __conformanceRan?: string[] }).__conformanceRan ??= [])
beforeEach(() => { ran().length = 0 })

/** A root with specs/INDEX.tsv and one area a row list: { area: [scope, ids, indexed count] }. */
function root(name: string, areas: Record<string, [string, string[], number?]>): string {
  const dir = path.join(scratch, name)
  fs.mkdirSync(path.join(dir, 'specs/adapters'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}\n')
  fs.writeFileSync(path.join(dir, 'DECISIONS.md'), '# Decisions\n')
  fs.writeFileSync(path.join(dir, 'x.ts'), '')
  const index = ['path\tscope\trows']
  for (const [area, [scope, ids, count]] of Object.entries(areas)) {
    index.push(`specs/${area}.tsv\t${scope}\t${count ?? ids.length}`)
    fs.writeFileSync(path.join(dir, `specs/${area}.tsv`), ['id\twhen\texpect\tfile', ...ids.map((id) => `${id}\tw\te\tx.ts`)].join('\n') + '\n')
    const executors = [...new Set(ids)].map((id) => `  '${id}': () => { (globalThis.__conformanceRan ??= []).push('${id}') },`)
    fs.writeFileSync(path.join(dir, `specs/adapters/${area}.ts`), `export const rows = {\n${executors.join('\n')}\n}\n`)
  }
  fs.writeFileSync(path.join(dir, 'specs/INDEX.tsv'), index.join('\n') + '\n')
  return dir
}

/** main() with its console captured: the exit code, the lines it printed and those it wrote to stderr. */
async function run(t: TestContext, dir: string, args: string[]): Promise<{ code: number; out: string[]; err: string[] }> {
  const out: string[] = [], err: string[] = []
  t.mock.method(console, 'log', (s: string) => { out.push(s) })
  t.mock.method(console, 'error', (s: string) => { err.push(s) })
  const code = await main(args, dir)
  t.mock.restoreAll()
  return { code, out, err }
}

test('the options take --all or paths, the area globs comma-separated or repeated, and --list', () => {
  assert.deepEqual(parseOptions(['--all', '--skip-areas', 'game-ui*,save']), { all: true, register: false, paths: [], areas: null, skipAreas: ['game-ui*', 'save'], list: false })
  assert.deepEqual(parseOptions(['game/src/a.ts', '--areas=game-ui*', '--areas', 'save', '--list']),
    { all: false, register: false, paths: ['game/src/a.ts'], areas: ['game-ui*', 'save'], skipAreas: [], list: true })
  assert.throws(() => parseOptions([]), /--all, --register or the affected paths/)
  assert.throws(() => parseOptions(['--all', 'game/src/a.ts']), /--all takes no path/)
  assert.deepEqual(parseOptions(['--register']), { all: true, register: true, paths: [], areas: null, skipAreas: [], list: false })
  assert.throws(() => parseOptions(['--register', 'game/src/a.ts']), /--register takes no path/)
  assert.throws(() => parseOptions(['--all', '--areas']), /--areas needs one glob/)
  assert.throws(() => parseOptions(['--all', '--area', 'x']), /unknown option --area/)
})

test('an area is kept when an --areas glob matches its name and no --skip-areas glob does', () => {
  const split = { areas: null, skipAreas: ['game-ui*'] }
  assert.equal(keepsArea(split, 'game-ui'), false)
  assert.equal(keepsArea(split, 'game-ui-matchdays'), false)
  assert.equal(keepsArea(split, 'save'), true)
  assert.equal(keepsArea({ areas: ['game-ui*'], skipAreas: [] }, 'game-ui-news'), true)
  assert.equal(keepsArea({ areas: ['game-ui*'], skipAreas: [] }, 'news'), false)
  assert.equal(keepsArea({ areas: ['game-ui*'], skipAreas: ['game-ui-news'] }, 'game-ui-news'), false)
})

test('the two parts of a split run execute the rows of one whole run, each once', async (t) => {
  const dir = root('split', { engine: ['packages/*', ['ENG-1', 'ENG-2']], 'game-ui': ['game/*', ['UI-1', 'UI-2']], 'game-ui-news': ['game/*', ['UI-3']], save: ['packages/*;game/*', ['SAV-1']] })
  const whole = await run(t, dir, ['--all'])
  assert.equal(whole.code, 0, whole.err.join('\n'))
  const all = [...ran()]
  ran().length = 0
  const engine = await run(t, dir, ['--all', '--skip-areas', 'game-ui*'])
  const engineRan = [...ran()]
  ran().length = 0
  const ui = await run(t, dir, ['--all', '--areas', 'game-ui*'])
  assert.deepEqual([engine.code, ui.code], [0, 0])
  assert.deepEqual(engineRan, ['ENG-1', 'ENG-2', 'SAV-1'])
  assert.deepEqual([...engineRan, ...ran()].sort(), [...all].sort())
  const listed = await run(t, dir, ['--all', '--list'])
  assert.deepEqual(listed.out, all, '--list names the rows a run executes')
  assert.equal(ran().length, 3, '--list runs no row')
  ran().length = 0
  const branch = await run(t, dir, ['game/src/App.tsx', '--skip-areas', 'game-ui*'])
  assert.deepEqual([branch.code, ran()], [0, ['SAV-1']], 'a branch\'s paths, less the game-ui areas')
})

test('with a selector the index counts and duplicate IDs of every area are checked', async (t) => {
  const dir = root('checks', { engine: ['packages/*', ['ENG-1'], 2], 'game-ui': ['game/*', ['UI-1', 'ENG-1']] })
  const ui = await run(t, dir, ['--all', '--areas', 'game-ui'])
  assert.equal(ui.code, 1)
  assert.ok(ui.err.some((e) => e.includes('specs/engine.tsv: index says 2 rows, file has 1')), ui.err.join('\n'))
  assert.ok(ui.err.some((e) => e.includes('ENG-1: duplicate spec ID')), ui.err.join('\n'))
  assert.deepEqual(ran(), ['UI-1'], 'the duplicate does not run')
  ran().length = 0
  const engine = await run(t, dir, ['packages/a.ts'])
  assert.equal(engine.code, 1)
  assert.ok(!engine.err.some((e) => e.includes('duplicate')), 'without a selector only the selected areas are read')
})

test('a selection with no area passes', async (t) => {
  const dir = root('empty', { engine: ['packages/*', ['ENG-1']], 'game-ui': ['game/*', ['UI-1']] })
  const none = await run(t, dir, ['game/src/App.tsx', '--skip-areas', 'game-ui*'])
  assert.deepEqual([none.code, ran()], [0, []])
  assert.match(none.out.at(-1)!, /"selected":\[\]/)
})

test('--register checks every area\'s rows against its executors and runs none', async (t) => {
  const good = await run(t, root('register', { engine: ['packages/*', ['ENG-1']], 'game-ui': ['game/*', ['UI-1', 'UI-2']] }), ['--register'])
  assert.deepEqual([good.code, ran(), good.out], [0, [], ['conformance register: 3 rows in 2 areas, 0 errors']])
  const dir = root('register-bad', { engine: ['packages/*', ['ENG-1']], 'game-ui': ['game/*', ['UI-1'], 2] })
  fs.writeFileSync(path.join(dir, 'specs/adapters/engine.ts'), "export const rows = { 'ENG-2': () => {} }\n")
  const bad = await run(t, dir, ['--register'])
  assert.equal(bad.code, 1)
  assert.ok(bad.err.some((e) => e.includes('ENG-1: unknown spec ID')), bad.err.join('\n'))
  assert.ok(bad.err.some((e) => e.includes('ENG-2: adapter executes an ID with no spec row')), bad.err.join('\n'))
  assert.ok(bad.err.some((e) => e.includes('index says 2 rows, file has 1')), bad.err.join('\n'))
})
