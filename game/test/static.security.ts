// T5 and T6 (THREATS.md): no `dangerouslySetInnerHTML` in game/src; scripts/check-no-deploy.sh finds no hosting configuration, no
// workflow outside the test workflows that names a deploy, and no tracked game/dist, here and in a scratch repository where each
// is planted; scripts/game.sh refuses a local almanac for the deploy or the app, and on a host other than 127.0.0.1 or the one
// in LOCAL_ALMANAC_HOST.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const CHECK = path.join(ROOT, 'scripts/check-no-deploy.sh')
const FORBIDDEN = 'dangerouslySetInnerHTML'

/** The files under `dir` whose text holds `dangerouslySetInnerHTML`, relative to `dir`. */
function innerHtmlFiles(dir: string): string[] {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && fs.readFileSync(path.join(e.parentPath, e.name), 'utf8').includes(FORBIDDEN))
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)))
    .sort()
}

function scratch<T>(prefix: string, use: (dir: string) => T): T {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  try {
    return use(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const write = (dir: string, file: string, text = '') => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
  fs.writeFileSync(path.join(dir, file), text)
}

test('T5: game/src holds no dangerouslySetInnerHTML', () => {
  assert.deepEqual(innerHtmlFiles(path.join(ROOT, 'game/src')), [])
})

test('T5: the static check finds a planted dangerouslySetInnerHTML', () => {
  scratch('t5-', (dir) => {
    write(dir, 'screens/Name.tsx', `export const Name = ({ html }) => <span ${FORBIDDEN}={{ __html: html }} />\n`)
    write(dir, 'screens/Plain.tsx', 'export const Plain = ({ name }) => <span>{name}</span>\n')
    assert.deepEqual(innerHtmlFiles(dir), [path.join('screens', 'Name.tsx')])
  })
})

const deployCheck = (...args: string[]) => spawnSync('bash', [CHECK, ...args], { encoding: 'utf8' })

/** A scratch git repository with the repository's.gitignore, `plant` run in it, then `git add -A` and `forced`. */
function plantedRepo<T>(plant: (dir: string) => void, forced: string[], use: (dir: string) => T): T {
  return scratch('t6-', (dir) => {
    execFileSync('git', ['init', '-q', dir])
    fs.copyFileSync(path.join(ROOT, '.gitignore'), path.join(dir, '.gitignore'))
    write(dir, 'game/src/main.ts', 'export {}\n')
    plant(dir)
    execFileSync('git', ['-C', dir, 'add', '-A'])
    if (forced.length) execFileSync('git', ['-C', dir, 'add', '-f', ...forced])
    return use(dir)
  })
}

test('T6: check-no-deploy passes on the repository', () => {
  const r = deployCheck()
  assert.equal(r.status, 0, r.stderr)
})

test('T6: check-no-deploy fails on each hosting or workflow configuration and on a tracked game/dist', () => {
  const cases: { file: string; forced?: boolean; untracked?: boolean }[] = [
    { file: '.github/workflows/publish.yml' },
    { file: '.github/workflows/pages.yaml', untracked: true },
    { file: 'netlify.toml' },
    { file: 'game/vercel.json' },
    { file: 'firebase.json' },
    { file: 'infra/wrangler.toml' },
    { file: 'game/dist/index.html', forced: true },
    { file: 'game/dist-app/index.html', forced: true },
  ]
  for (const c of cases) {
    plantedRepo((dir) => { if (!c.untracked) write(dir, c.file, 'x\n') }, c.forced ? [c.file] : [], (dir) => {
      if (c.untracked) write(dir, c.file, 'x\n')
      const r = deployCheck(dir)
      assert.equal(r.status, 1, `${c.file}: ${r.stdout}${r.stderr}`)
      assert.match(r.stderr, new RegExp(c.file.replaceAll('.', '\\.')))
    })
  }
  plantedRepo(() => {}, [], (dir) => assert.equal(deployCheck(dir).status, 0))
})

test('T6: check-no-deploy passes on the test workflows and fails on one that names a deploy', () => {
  const tests = ['ci.yml', 'e2e.yml', 'balance.yml'].map((f) => `.github/workflows/${f}`)
  plantedRepo((dir) => {
    for (const f of tests) write(dir, f, 'jobs:\n  unit:\n    steps:\n      - run: bash run_tests.sh unit\n')
  }, [], (dir) => {
    const r = deployCheck(dir)
    assert.equal(r.status, 0, r.stderr)
  })
  plantedRepo((dir) => write(dir, tests[0], 'jobs:\n  x:\n    steps:\n      - run: npx wrangler pages deploy game/dist\n'), [], (dir) => {
    const r = deployCheck(dir)
    assert.equal(r.status, 1, `${tests[0]}: ${r.stdout}${r.stderr}`)
    assert.match(r.stderr, new RegExp(`${tests[0].replaceAll('.', '\\.')} \\(names a deploy\\)`))
  })
})

test('T6: game.sh refuses a local almanac for the app', () => {
  const r = spawnSync('bash', [path.join(ROOT, 'scripts/game.sh')], { encoding: 'utf8', env: { ...process.env, GAME_SERVE: 'app', LOCAL_ALMANAC_DIR: '/some/folder' } })
  assert.equal(r.status, 1, r.stdout)
  assert.match(r.stderr, /GAME_SERVE=app makes the app build/)
  assert.match(r.stderr, /a local almanac is served, never built in/)
})

test('T6: game.sh refuses a local almanac for the deploy', () => {
  const r = spawnSync('bash', [path.join(ROOT, 'scripts/game.sh')], { encoding: 'utf8', env: { ...process.env, GAME_SERVE: 'build', LOCAL_ALMANAC_DIR: '/some/folder' } })
  assert.equal(r.status, 1, r.stdout)
  assert.match(r.stderr, /GAME_SERVE=build makes the build that goes online/)
  assert.match(r.stderr, /a local almanac is served, never built in/)
})

test('T6: game.sh refuses a local editor for a published build', () => {
  for (const GAME_SERVE of ['build', 'app']) {
    const r = spawnSync('bash', [path.join(ROOT, 'scripts/game.sh')], { encoding: 'utf8', env: { ...process.env, GAME_SERVE, LOCAL_ALMANAC_DIR: '', LOCAL_EDITOR_ORIGIN: 'http://127.0.0.1:4700' } })
    assert.equal(r.status, 1, r.stdout)
    assert.match(r.stderr, /LOCAL_EDITOR_ORIGIN is for local tests/)
  }
})

test('T6: game.sh refuses the local almanac on another host or an every-interface LOCAL_ALMANAC_HOST', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-almanac-'))
  try {
    write(dir, 'build/almanac.json', '{}')
    const env = (extra: Record<string, string>): NodeJS.ProcessEnv => {
      const e: NodeJS.ProcessEnv = { ...process.env, LOCAL_ALMANAC_DIR: dir, ...extra }
      if (!('LOCAL_ALMANAC_HOST' in extra)) delete e.LOCAL_ALMANAC_HOST
      return e
    }
    const run = (extra: Record<string, string>) => spawnSync('bash', [path.join(ROOT, 'scripts/game.sh')], { encoding: 'utf8', env: env(extra) })
    const none = run({ HOST: '192.0.2.7' })
    assert.equal(none.status, 1, none.stdout)
    assert.match(none.stderr, /192\.0\.2\.7/)
    const other = run({ HOST: '192.0.2.7', LOCAL_ALMANAC_HOST: '192.0.2.8' })
    assert.equal(other.status, 1, other.stdout)
    assert.match(other.stderr, /192\.0\.2\.7/)
    const every = run({ LOCAL_ALMANAC_HOST: '0.0.0.0' })
    assert.equal(every.status, 1, every.stdout)
    assert.match(every.stderr, /0\.0\.0\.0/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('T6: check-no-deploy passes on an ignored, untracked game/dist', () => {
  plantedRepo((dir) => write(dir, 'game/dist/index.html', '<!doctype html>\n'), [], (dir) => {
    const r = deployCheck(dir)
    assert.equal(r.status, 0, r.stderr)
  })
})
