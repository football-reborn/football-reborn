// A balance run's reports, cached by every input the harness reads (`make balance-baseline`). The key is the sha256 of:
// the trees of packages/engine and packages/contract at the ref, the pin of the official almanac (game/official-almanac.json)
// and the script that builds its runtime pack (scripts/official-almanac.ts), the built runtime pack's and clubs.json's sha256,
// Node's version and the balance flags. The engine and the contract read no environment and no other file, and the thread
// count leaves the reports byte-identical, so --workers is left out of the key. A key already in
// ~/.cache/football-reborn/balance-baseline/<key>/ is reused and nothing runs: a branch whose engine, contract and pin are
// main's takes main's reports. Otherwise the ref's committed code plays, exported with git archive (uncommitted changes are
// not played), through scripts/capped.sh, and its reports are stored under the key.
//   node scripts/balance-baseline.ts [--ref REF] [--out DIR] -- <balance.ts flags, as make balance gives them>
// Prints whether it reused or ran, and where the reports are; --out copies them there. Exits with the balance run's code
// (0 pass, 1 a FAIL), 2 when it cannot run. FR_BALANCE_BASELINE_DIR moves the cache; OFFICIAL_ALMANAC_DIR names the clone
// the runtime pack is read from (else a made-up-legends folder beside this repo or one of its parents).
import { execFileSync, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const CACHE = process.env.FR_BALANCE_BASELINE_DIR ?? path.join(os.homedir(), '.cache/football-reborn/balance-baseline')

/** The committed paths whose content the harness reads, each a line of the key (a tree or a blob id). */
export const KEY_PATHS = ['packages/engine', 'packages/contract', 'game/official-almanac.json', 'scripts/official-almanac.ts'] as const

const git = (repo: string, ...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 64 * 2 ** 20 }).trim()
const objectId = (repo: string, sha: string, p: string): string => {
  try {
    return git(repo, 'rev-parse', `${sha}:${p}`)
  } catch {
    return 'absent'
  }
}
export const sha256 = (bytes: string | Buffer) => crypto.createHash('sha256').update(bytes).digest('hex')

/** The balance flags the key reads: --workers (it does not change the reports) taken out. --out and --pack are refused. */
export function keyFlags(args: readonly string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--out' || a === '--pack' || a.startsWith('--out=') || a.startsWith('--pack=')) throw new Error(`${a.split('=')[0]} is the baseline's to set`)
    if (a === '--workers') { i++; continue }
    if (a.startsWith('--workers=')) continue
    out.push(a)
  }
  return out
}

/** The key's lines for `sha`: each input the harness reads, the pack's files' sha256 given by the caller. */
export function keyLines(repo: string, sha: string, args: readonly string[], pack: { runtime: string; clubs: string }, node = process.version): string[] {
  const lines = KEY_PATHS.map((p) => `${p} ${objectId(repo, sha, p)}`)
  lines.push(`runtime-pack ${pack.runtime}`, `clubs ${pack.clubs}`)
  lines.push(`node ${node}`, `flags ${JSON.stringify(keyFlags(args))}`)
  return lines
}

export const keyOf = (lines: readonly string[]) => sha256(lines.join('\n') + '\n').slice(0, 16)

/** Extracts `paths` of `sha` (those it holds) into `dest`. */
function exportTree(repo: string, sha: string, paths: readonly string[], dest: string): void {
  const present = paths.filter((p) => objectId(repo, sha, p) !== 'absent')
  fs.mkdirSync(dest, { recursive: true })
  execFileSync('bash', ['-c', 'set -o pipefail; git -C "$1" archive "$2" -- "${@:4}" | tar -x -C "$3"', '_', repo, sha, dest, ...present])
}

/** A made-up-legends clone for the pack's builder: OFFICIAL_ALMANAC_DIR, else one beside this repo or a parent; undefined lets it clone. */
function almanacClone(): string | undefined {
  if (process.env.OFFICIAL_ALMANAC_DIR) return process.env.OFFICIAL_ALMANAC_DIR
  for (let dir = path.dirname(ROOT); path.dirname(dir) !== dir; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'made-up-legends/.git'))) return path.join(dir, 'made-up-legends')
  }
  return undefined
}

export interface PackFiles { runtime: string; clubs: string }
export type PackBuilder = (repo: string, sha: string, dir: string) => void
export type Runner = (work: string, args: readonly string[], out: string, log: string) => number

/** Builds the ref's runtime pack with the ref's own builder, contract and pin into `dir` (runtime-pack.json, clubs.json). */
export const buildPack: PackBuilder = (repo, sha, dir) => {
  const work = `${dir}.work-${process.pid}`
  try {
    exportTree(repo, sha, ['package.json', 'packages/contract', 'game/official-almanac.json', 'scripts/official-almanac.ts'], work)
    const clone = almanacClone()
    const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/official-almanac.ts'], {
      cwd: work, stdio: 'inherit', env: { ...process.env, ...(clone ? { OFFICIAL_ALMANAC_DIR: clone } : {}) },
    })
    if (r.status !== 0) throw new Error(`the runtime pack of ${sha.slice(0, 7)} could not be built`)
    fs.mkdirSync(`${dir}.tmp`, { recursive: true })
    fs.copyFileSync(path.join(work, 'build/runtime-pack.json'), path.join(`${dir}.tmp`, 'runtime-pack.json'))
    fs.copyFileSync(path.join(work, 'build/almanac/clubs.json'), path.join(`${dir}.tmp`, 'clubs.json'))
    fs.renameSync(`${dir}.tmp`, dir)
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
    fs.rmSync(`${dir}.tmp`, { recursive: true, force: true })
  }
}

/** Plays the exported engine's balance.ts under scripts/capped.sh, its output in `log`. */
export const runBalance: Runner = (work, args, out, log) => {
  const fd = fs.openSync(log, 'w')
  try {
    const r = spawnSync('bash', [path.join(ROOT, 'scripts/capped.sh'), process.execPath, path.join(work, 'packages/engine/bin/balance.ts'), ...args, '--out', out], {
      cwd: work, stdio: ['ignore', fd, fd],
    })
    return r.status ?? 1
  } finally {
    fs.closeSync(fd)
  }
}

export interface Baseline { key: string; dir: string; reused: boolean; code: number; sha: string }

/** The reports of the balance run `args` at `ref`: the cached ones when the key is in `cache`, else a run's, stored there. */
export function baseline(opts: { repo: string; ref: string; args: readonly string[]; cache?: string; node?: string; build?: PackBuilder; run?: Runner }): Baseline {
  const cache = opts.cache ?? CACHE
  const sha = git(opts.repo, 'rev-parse', '--verify', `${opts.ref}^{commit}`)
  const packKey = keyOf([...KEY_PATHS.slice(1).map((p) => `${p} ${objectId(opts.repo, sha, p)}`), `node ${opts.node ?? process.version}`])
  const packDir = path.join(cache, 'packs', packKey)
  if (!fs.existsSync(packDir)) (opts.build ?? buildPack)(opts.repo, sha, packDir)
  const pack: PackFiles = { runtime: path.join(packDir, 'runtime-pack.json'), clubs: path.join(packDir, 'clubs.json') }
  const lines = keyLines(opts.repo, sha, opts.args, { runtime: sha256(fs.readFileSync(pack.runtime)), clubs: sha256(fs.readFileSync(pack.clubs)) }, opts.node)
  const key = keyOf(lines)
  const dir = path.join(cache, key)
  const done = path.join(dir, 'exit-code')
  if (fs.existsSync(done)) return { key, dir, reused: true, code: Number(fs.readFileSync(done, 'utf8')), sha }

  const work = path.join(cache, 'work', `${key}-${process.pid}`)
  const staging = `${dir}.tmp-${process.pid}`
  try {
    exportTree(opts.repo, sha, ['package.json', 'packages/engine', 'packages/contract'], work)
    for (const name of ['engine', 'contract']) {
      fs.mkdirSync(path.join(work, 'node_modules/@football-reborn'), { recursive: true })
      fs.symlinkSync(`../../packages/${name}`, path.join(work, 'node_modules/@football-reborn', name))
    }
    fs.mkdirSync(path.join(work, 'build/almanac'), { recursive: true })
    fs.copyFileSync(pack.runtime, path.join(work, 'build/runtime-pack.json'))
    fs.copyFileSync(pack.clubs, path.join(work, 'build/almanac/clubs.json'))
    fs.mkdirSync(staging, { recursive: true })
    const flags = opts.args.filter((_, i) => opts.args[i] !== '--workers' && opts.args[i - 1] !== '--workers' && !opts.args[i].startsWith('--workers='))
    const code = (opts.run ?? runBalance)(work, flags, staging, path.join(staging, 'balance.log'))
    if (code !== 0 && code !== 1) throw new Error(`the balance run of ${sha.slice(0, 7)} exited ${code}: see ${path.join(staging, 'balance.log')}`)
    fs.writeFileSync(path.join(staging, 'key.txt'), `${opts.ref} ${sha}\n${lines.join('\n')}\n`)
    fs.writeFileSync(path.join(staging, 'exit-code'), String(code))
    if (fs.existsSync(dir)) fs.rmSync(staging, { recursive: true, force: true })
    else fs.renameSync(staging, dir)
    return { key, dir, reused: false, code, sha }
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}

const USAGE = 'usage: balance-baseline.ts [--ref REF] [--out DIR] -- <balance.ts flags>'

export function main(argv: readonly string[]): number {
  const cut = argv.indexOf('--')
  const own = cut < 0 ? argv : argv.slice(0, cut), args = cut < 0 ? [] : argv.slice(cut + 1)
  let ref = 'HEAD', out: string | undefined
  for (let i = 0; i < own.length; i++) {
    if (own[i] === '--ref' && own[i + 1]) ref = own[++i]
    else if (own[i] === '--out' && own[i + 1]) out = own[++i]
    else { console.error(USAGE); return 2 }
  }
  if (args.length === 0) { console.error(USAGE); return 2 }
  try {
    keyFlags(args)
    const head = git(ROOT, 'rev-parse', 'HEAD')
    const dirty = git(ROOT, 'status', '--porcelain', '--', ...KEY_PATHS)
    const started = Date.now()
    const b = baseline({ repo: ROOT, ref, args })
    if (b.sha === head && dirty) console.warn(`balance-baseline: uncommitted changes under ${[...KEY_PATHS].join(', ')} are not played`)
    const wall = ((Date.now() - started) / 1000).toFixed(1)
    console.log(`balance-baseline: ${ref} (${b.sha.slice(0, 7)}) key ${b.key}: ${b.reused ? 'reused' : `ran in ${wall} s wall`}, exit ${b.code}; reports in ${b.dir}`)
    if (out) {
      fs.mkdirSync(out, { recursive: true })
      for (const f of fs.readdirSync(b.dir)) fs.copyFileSync(path.join(b.dir, f), path.join(out, f))
      console.log(`balance-baseline: copied to ${out}`)
    }
    return b.code
  } catch (e) {
    console.error(`balance-baseline: ${(e as Error).message}`)
    return 2
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2))
