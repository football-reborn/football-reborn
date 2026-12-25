// The standard is read at the pinned commit, whatever its repo's working copy and later commits hold.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

import { checkoutStandard, pinnedCommit } from './ofa-standard.ts'

const made: string[] = []
const temp = (prefix: string) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); made.push(dir); return dir }
after(() => { for (const dir of made) fs.rmSync(dir, { recursive: true, force: true }) })
const git = (repo: string, ...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim()
const write = (repo: string, file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
  fs.writeFileSync(path.join(repo, file), text)
}

/** A standard's repo of two commits, the working copy changed after the second. */
function standard(): { repo: string; first: string; second: string } {
  const repo = temp('ofa-standard-')
  git(repo, 'init', '--quiet')
  const commit = (message: string) => git(repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '--quiet', '-m', message)
  write(repo, 'src/index.ts', 'export const version = 1\n')
  write(repo, 'editor/page.ts', 'export {}\n')
  git(repo, 'add', '.')
  commit('first')
  const first = git(repo, 'rev-parse', 'HEAD')
  write(repo, 'src/index.ts', 'export const version = 2\n')
  git(repo, 'add', '.')
  commit('second')
  write(repo, 'src/index.ts', 'export const version = 3\n')
  return { repo, first, second: git(repo, 'rev-parse', 'HEAD') }
}

test('the pinned commit is read as it was committed, without the editor, whatever the repo holds since', () => {
  const { repo, first, second } = standard()
  const cache = temp('ofa-cache-')
  const dir = checkoutStandard(first, repo, cache)
  assert.equal(dir, path.join(cache, first))
  assert.equal(fs.readFileSync(path.join(dir, 'src/index.ts'), 'utf8'), 'export const version = 1\n')
  assert.equal(fs.existsSync(path.join(dir, 'editor')), false)
  assert.equal(fs.readFileSync(path.join(checkoutStandard(second, repo, cache), 'src/index.ts'), 'utf8'), 'export const version = 2\n')
  // A second call reads the folder already extracted, and leaves no partial folder behind.
  fs.writeFileSync(path.join(dir, 'marker'), '')
  assert.equal(checkoutStandard(first, repo, cache), dir)
  assert.ok(fs.existsSync(path.join(dir, 'marker')))
  assert.deepEqual(fs.readdirSync(cache).sort(), [first, second].sort())
})

test('a commit the repo does not hold is refused by name, and a pin file holds one full commit id', () => {
  const { repo } = standard()
  const cache = temp('ofa-cache-')
  const missing = '0'.repeat(40)
  assert.throws(() => checkoutStandard(missing, repo, cache), new RegExp(`does not hold commit ${missing}`))
  const pin = path.join(cache, 'pin')
  fs.writeFileSync(pin, 'abc123\n')
  assert.throws(() => pinnedCommit(pin), /one full commit id/)
  fs.writeFileSync(pin, `${'a'.repeat(40)}\n`)
  assert.equal(pinnedCommit(pin), 'a'.repeat(40))
  assert.match(pinnedCommit(), /^[0-9a-f]{40}$/)
})
