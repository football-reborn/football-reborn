// The official almanac as the game's data (`make runtime-pack`). game/official-almanac.json pins the official almanac's repo,
// commit and fingerprint, with its name, its release's tag and its manifest's description, which page 140 shows with no network.
// The build of that commit (`build/almanac.json`) is read with git from a clone: OFFICIAL_ALMANAC_DIR, else the first folder
// made-up-legends beside this repo or one of its parents, else a clone the script makes once in
// ~/.cache/football-reborn/made-up-legends (the network only then). Its fingerprint must be the pinned one, and its manifest's
// name and description the pin's. The contract's
// openAlmanacGame turns it into what the game loads, written under build/ (git-ignored):
//   build/official-almanac.json          the pinned build as read, for the tests and the e2e suite's community almanac
//   build/runtime-pack.json(.gz)         the runtime pack, minified and its gzip copy, which the game ships
//   build/almanac/                       each player's Almanac in blocks of 100 with its index, and clubs.json (WM-144)
//   build/official-almanac.stamp         the pin and the contract's code it was built from; equal, a rerun writes nothing
// Exit 1 with nothing replaced when the build cannot be read, its fingerprint, name or description differs or the contract refuses it.
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

import { ALMANAC_BLOCK_SIZE, ALMANAC_VERSION, openAlmanacGame, type AlmanacBlock, type AlmanacIndex } from '../packages/contract/src/index.ts'
import { writeAlmanac } from '../packages/contract/src/write.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const PIN_FILE = path.join(ROOT, 'game/official-almanac.json')
const BUILD = path.join(ROOT, 'build')
const BUILT_COPY = path.join(BUILD, 'official-almanac.json')
const STAMP = path.join(BUILD, 'official-almanac.stamp')

export interface OfficialPin { repo: string; commit: string; fingerprint: string; name: string; version: string; description: string; earlier?: string[] }

export const readPin = (): OfficialPin => JSON.parse(fs.readFileSync(PIN_FILE, 'utf8')) as OfficialPin

const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { maxBuffer: 256 * 1024 * 1024 })
const holds = (dir: string, commit: string) => {
  try {
    git(dir, 'cat-file', '-e', `${commit}^{commit}`)
    return true
  } catch {
    return false
  }
}

/** A clone that holds the commit (the pin's, or a release the next one starts from): OFFICIAL_ALMANAC_DIR, else one beside this repo or a parent, else the cache's. */
export function cloneWith(pin: Pick<OfficialPin, 'repo' | 'commit'>): string {
  const given = process.env.OFFICIAL_ALMANAC_DIR
  const candidates: string[] = given ? [path.resolve(given)] : []
  if (!given) for (let dir = path.dirname(ROOT); path.dirname(dir) !== dir; dir = path.dirname(dir)) candidates.push(path.join(dir, 'made-up-legends'))
  const cache = path.join(os.homedir(), '.cache/football-reborn/made-up-legends')
  candidates.push(cache)
  for (const dir of candidates) {
    if (!fs.existsSync(path.join(dir, '.git')) && !fs.existsSync(path.join(dir, 'HEAD'))) continue
    if (holds(dir, pin.commit)) return dir
    try {
      git(dir, 'fetch', '--quiet', 'origin', pin.commit)
      if (holds(dir, pin.commit)) return dir
    } catch { /* another candidate */ }
  }
  if (given) throw new Error(`${given} does not hold ${pin.repo} at ${pin.commit}`)
  fs.mkdirSync(path.dirname(cache), { recursive: true })
  execFileSync('git', ['clone', '--quiet', '--bare', `https://github.com/${pin.repo}.git`, cache], { stdio: 'inherit' })
  if (!holds(cache, pin.commit)) throw new Error(`${pin.repo} has no commit ${pin.commit}`)
  return cache
}

/** The contract's code the game data is built from, so a change to the reader or the runtime pack rebuilds it. */
function contractHash(): string {
  const dir = path.join(ROOT, 'packages/contract/src')
  const h = crypto.createHash('sha256')
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.ts')).sort()) h.update(f).update(fs.readFileSync(path.join(dir, f)))
  return h.digest('hex')
}

/** Writes `file` through a temporary file beside it, so a failed write never leaves half a file. */
function writeAtomic(file: string, body: Buffer | string): void {
  const tmp = `${file}.${process.pid}.tmp`
  try {
    fs.writeFileSync(tmp, body)
    fs.renameSync(tmp, file)
  } finally {
    fs.rmSync(tmp, { force: true })
  }
}

/** The Almanac's blocks of 100 players in id order and their index. */
export function blocksOf(legends: { id: number }[], generatedAt: string): { blocks: AlmanacBlock[]; index: AlmanacIndex } {
  const sorted = [...legends].sort((a, b) => a.id - b.id) as AlmanacBlock['legends']
  const blocks: AlmanacBlock[] = []
  for (let i = 0; i < sorted.length; i += ALMANAC_BLOCK_SIZE) {
    blocks.push({ almanacVersion: ALMANAC_VERSION, block: String(blocks.length).padStart(3, '0'), legends: sorted.slice(i, i + ALMANAC_BLOCK_SIZE) })
  }
  return {
    blocks,
    index: { almanacVersion: ALMANAC_VERSION, sourceGeneratedAt: generatedAt, legends: sorted.length, blocks: blocks.map((b) => ({ block: b.block, first: b.legends[0].id, last: b.legends.at(-1)!.id })) },
  }
}

/** The game data's files under build/, which the tests, the bench and the balance read. */
export const GAME_DATA = {
  built: BUILT_COPY,
  runtime: path.join(BUILD, 'runtime-pack.json'),
  runtimeGz: path.join(BUILD, 'runtime-pack.json.gz'),
  almanac: path.join(BUILD, 'almanac'),
  clubs: path.join(BUILD, 'almanac/clubs.json'),
} as const

/** Builds the game data when build/ lacks it or holds another pin's (a no-op otherwise) and returns its files. */
export function ensureGameData(): typeof GAME_DATA {
  if (main(true) !== 0) throw new Error('the official almanac\'s game data could not be built: run make runtime-pack')
  return GAME_DATA
}

export function main(quiet = false): number {
  const pin = readPin()
  const stamp = `${pin.repo} ${pin.commit} ${pin.fingerprint} ${JSON.stringify([pin.name, pin.description])} ${contractHash()}\n`
  const outputs = [BUILT_COPY, path.join(BUILD, 'runtime-pack.json'), path.join(BUILD, 'runtime-pack.json.gz'), path.join(BUILD, 'almanac/clubs.json'), path.join(BUILD, 'almanac/index.json')]
  if (fs.existsSync(STAMP) && fs.readFileSync(STAMP, 'utf8') === stamp && outputs.every((f) => fs.existsSync(f))) {
    if (!quiet) console.log(`official almanac: ${pin.repo} at ${pin.commit.slice(0, 7)} already built`)
    return 0
  }
  const dir = cloneWith(pin)
  const bytes = git(dir, 'show', `${pin.commit}:build/almanac.json`)
  const built = JSON.parse(bytes.toString('utf8')) as { fingerprint?: string; manifest?: { name?: unknown; description?: unknown } }
  if (built.fingerprint !== pin.fingerprint) {
    console.error(`official almanac NOT built: the build at ${pin.commit} has fingerprint ${built.fingerprint}, the pin ${pin.fingerprint}`)
    return 1
  }
  for (const field of ['name', 'description'] as const) {
    const value = built.manifest?.[field] ?? ''
    if (value !== pin[field]) {
      console.error(`official almanac NOT built: the build at ${pin.commit} has the ${field} ${JSON.stringify(value)}, the pin ${JSON.stringify(pin[field])}`)
      return 1
    }
  }
  const result = openAlmanacGame(built)
  if (!result.ok) {
    console.error(`official almanac NOT built: ${result.reason}: ${result.message}`)
    return 1
  }
  const { game } = result
  const { blocks, index } = blocksOf([...game.legends.values()], game.read.pack.generatedAt)
  fs.mkdirSync(BUILD, { recursive: true })
  const written = writeAlmanac(path.join(BUILD, 'almanac'), blocks, index, new Set<number>(game.read.pack.clubs.map((c) => c.id as number)), game.clubs)
  if (!written.ok) {
    console.error(`official almanac NOT built: ${written.errors[0].message}`)
    return 1
  }
  const runtime = Buffer.from(JSON.stringify(game.runtime))
  const gzip = gzipSync(runtime, { level: 9 })
  writeAtomic(path.join(BUILD, 'runtime-pack.json'), runtime)
  writeAtomic(path.join(BUILD, 'runtime-pack.json.gz'), gzip)
  writeAtomic(BUILT_COPY, bytes)
  writeAtomic(STAMP, stamp)
  console.log(`official almanac: ${pin.repo} at ${pin.commit.slice(0, 7)} (${(bytes.length / 2 ** 20).toFixed(1)} MiB) → runtime pack ${runtime.length} bytes, ${gzip.length} gzip; Almanac ${blocks.length} blocks, ${written.bytes} bytes, ${written.gzipBytes} gzip`)
  return 0
}

if (import.meta.main) {
  try {
    process.exitCode = main()
  } catch (e) {
    console.error(`official almanac NOT built: ${(e as Error).message}`)
    process.exitCode = 1
  }
}
