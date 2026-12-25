import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capped.sh')
const run = (args: string[], env: Record<string, string> = {}) =>
  spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, FR_CAPPED: '', ...env } })
const ownCgroup = () => fs.readFileSync('/proc/self/cgroup', 'utf8').trim()
const scopeAvailable = spawnSync('systemd-run', ['--user', '--scope', '--quiet', '--collect', 'true']).status === 0

test('the command\'s output and exit code pass through', () => {
  const r = run(['bash', '-c', 'echo out; echo err >&2; exit 3'])
  assert.equal(r.status, 3)
  assert.equal(r.stdout, 'out\n')
  assert.match(r.stderr, /^err$/m)
})

test('with FR_CAPPED=1 the command runs directly, in the caller\'s cgroup', () => {
  const r = run(['cat', '/proc/self/cgroup'], { FR_CAPPED: '1' })
  assert.equal(r.status, 0)
  assert.equal(r.stdout.trim(), ownCgroup())
  assert.doesNotMatch(r.stderr, /capped:/)
})

test('on a host with a user systemd, the command runs in a capped scope of its own and its peak is reported', { skip: !scopeAvailable && 'no user systemd' }, () => {
  const r = run(['bash', '-c', 'cg=/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup); cat /proc/self/cgroup; cat $cg/memory.max; echo "nested=$FR_CAPPED"'],
    { FR_MEM_MAX: '1G', FR_MEM_HIGH: '900M', FR_SWAP_MAX: '256M' })
  assert.equal(r.status, 0, r.stderr)
  const [cgroup, max, nested] = r.stdout.trim().split('\n')
  assert.notEqual(cgroup, ownCgroup())
  assert.match(cgroup, /\.scope$/)
  assert.equal(max, String(1024 ** 3))
  assert.equal(nested, 'nested=1')
  assert.match(r.stderr, /^capped: peak memory \d+ MB, peak swap \d+ MB, limit 1G memory \+ 256M swap$/m)
})

test('where no scope can start, the command runs directly and is marked, so a script that wraps itself does not loop', () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'capped-'))
  fs.writeFileSync(path.join(bin, 'systemd-run'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
  const r = run(['bash', '-c', 'cat /proc/self/cgroup; echo "marked=$FR_CAPPED"'], { PATH: `${bin}:${process.env.PATH}` })
  fs.rmSync(bin, { recursive: true })
  assert.equal(r.status, 0)
  const [cgroup, marked] = r.stdout.trim().split('\n')
  assert.equal(cgroup, ownCgroup())
  assert.equal(marked, 'marked=1')
  assert.doesNotMatch(r.stderr, /capped:/)
})
