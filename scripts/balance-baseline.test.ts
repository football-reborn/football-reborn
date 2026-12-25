// The balance baseline's key changes with each input the harness reads, and a ref whose key is another's reuses its reports.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

import { baseline, keyFlags, keyLines, keyOf, type PackBuilder, type Runner } from './balance-baseline.ts'

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-baseline-'))
after(() => fs.rmSync(scratch, { recursive: true, force: true }))

const repo = path.join(scratch, 'repo')
const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim()
const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
  fs.writeFileSync(path.join(repo, file), text)
}
const commit = (file: string, text: string) => {
  write(file, text)
  git('add', '-A')
  git('commit', '-qm', `change ${file}`)
  return git('rev-parse', 'HEAD')
}

fs.mkdirSync(repo)
git('init', '-q', '-b', 'main')
git('config', 'user.email', 'test@example.invalid')
git('config', 'user.name', 'test')
for (const [file, text] of Object.entries({
  'package.json': '{}\n',
  'packages/engine/src/index.ts': 'export const a = 1\n',
  'packages/contract/src/index.ts': 'export const b = 1\n',
  'game/official-almanac.json': '{"commit":"1"}\n',
  'scripts/official-almanac.ts': '// builder\n',
  'game/src/app.ts': 'export const c = 1\n',
})) write(file, text)
git('add', '-A')
git('commit', '-qm', 'start')
const base = git('rev-parse', 'HEAD')

const pack = { runtime: 'r1', clubs: 'c1' }
const keyAt = (sha: string, args: string[] = ['--seasons', '100', '--seed', '1'], p: typeof pack = pack, node = 'v24.13.1') => keyOf(keyLines(repo, sha, args, p, node))

test('the key changes with each input the harness reads, and not with a file it does not read', () => {
  const k0 = keyAt(base)
  const seen = new Map<string, string>([['start', k0]])
  const differs = (what: string, k: string) => {
    for (const [other, key] of seen) assert.notEqual(k, key, `${what} gives the key of ${other}`)
    seen.set(what, k)
  }
  differs('the engine', keyAt(commit('packages/engine/src/index.ts', 'export const a = 2\n')))
  differs('the contract', keyAt(commit('packages/contract/src/index.ts', 'export const b = 2\n')))
  differs('the pin', keyAt(commit('game/official-almanac.json', '{"commit":"2"}\n')))
  differs('the pack builder', keyAt(commit('scripts/official-almanac.ts', '// builder 2\n')))
  const head = git('rev-parse', 'HEAD'), kHead = keyAt(head)
  differs('the runtime pack', keyAt(head, undefined, { runtime: 'r2', clubs: 'c1' }))
  differs('clubs.json', keyAt(head, undefined, { runtime: 'r1', clubs: 'c2' }))
  differs('Node', keyAt(head, undefined, pack, 'v24.14.0'))
  differs('the seasons', keyAt(head, ['--seasons', '20', '--seed', '1']))
  differs('the seed', keyAt(head, ['--seasons', '100', '--seed', '2']))
  differs('the world', keyAt(head, ['--seasons', '100', '--seed', '1', '--world']))
  assert.equal(keyAt(head), kHead)

  const before = git('rev-parse', 'HEAD')
  const after = commit('game/src/app.ts', 'export const c = 2\n')
  assert.equal(keyAt(after), keyAt(before), 'a file the harness does not read leaves the key')
  assert.equal(keyAt(after, ['--seasons', '100', '--seed', '1', '--workers', '4']), keyAt(before), 'the thread count leaves the key')
  assert.throws(() => keyFlags(['--seasons', '1', '--out', 'x']), /--out/)
  assert.throws(() => keyFlags(['--seasons', '1', '--pack=x']), /--pack/)
})

test('a ref whose key equals another\'s reuses its reports and runs nothing', () => {
  const cache = path.join(scratch, 'cache')
  let builds = 0, runs = 0
  const build: PackBuilder = (_repo, _sha, dir) => {
    builds++
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'runtime-pack.json'), '{"pack":1}')
    fs.writeFileSync(path.join(dir, 'clubs.json'), '{"clubs":1}')
  }
  const run: Runner = (work, args, out) => {
    runs++
    assert.ok(fs.existsSync(path.join(work, 'packages/engine/src/index.ts')), 'the ref\'s engine is exported')
    assert.ok(fs.existsSync(path.join(work, 'node_modules/@football-reborn/contract/src/index.ts')), 'the contract resolves')
    assert.ok(fs.existsSync(path.join(work, 'build/runtime-pack.json')), 'the pack is in build/')
    assert.deepEqual(args, ['--seasons', '100', '--seed', '1'], 'the thread count is not passed to the ref\'s code')
    fs.writeFileSync(path.join(out, 'latest.json'), `{"run":${runs}}`)
    return 1
  }
  git('checkout', '-qb', 'branch')
  const mainRun = baseline({ repo, ref: 'main', args: ['--seasons', '100', '--seed', '1'], cache, node: 'v24.13.1', build, run })
  assert.deepEqual([mainRun.reused, mainRun.code, runs, builds], [false, 1, 1, 1])
  commit('game/src/app.ts', 'export const c = 3\n')
  const branchRun = baseline({ repo, ref: 'branch', args: ['--seasons', '100', '--seed', '1', '--workers', '2'], cache, node: 'v24.13.1', build, run })
  assert.deepEqual([branchRun.reused, branchRun.key, branchRun.dir, branchRun.code, runs, builds], [true, mainRun.key, mainRun.dir, 1, 1, 1])
  assert.equal(fs.readFileSync(path.join(branchRun.dir, 'latest.json'), 'utf8'), '{"run":1}', 'main\'s report')
  commit('packages/engine/src/index.ts', 'export const a = 9\n')
  const changed = baseline({ repo, ref: 'branch', args: ['--seasons', '100', '--seed', '1'], cache, node: 'v24.13.1', build, run })
  assert.deepEqual([changed.reused, runs], [false, 2], 'an engine change runs')
  assert.notEqual(changed.key, mainRun.key)
  assert.deepEqual(fs.readdirSync(path.join(cache, 'work')), [], 'the exported trees are removed')
})
