// The Open Football Almanac standard as this repo reads it, at the commit `scripts/open-football-almanac.commit` pins.
// The game's tests, `make almanac-export` and `make official-almanac` read the standard there, so a commit to the standard
// reaches them only through a commit here that moves the pin, and a change in the standard's repo never turns main red.
// - The pinned commit is extracted once, with `git archive` and without the reference editor, into the git-ignored
//   `.ofa/<commit>/` of this checkout, from OFA_REPO, else the standard's repo beside this one, which is fetched once when it
//   lacks the commit. Two processes extracting at once each write a folder of their own and keep the first renamed into place.
// - OFA_DIR names a folder to read as it is instead, such as the standard's working copy while a change to it is made.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** The file naming the standard's commit this repo reads. */
export const PIN_FILE = path.join(ROOT, 'scripts', 'open-football-almanac.commit')
/** Where the pinned commits are extracted, one folder each. */
export const CACHE_DIR = path.join(ROOT, '.ofa')

/** The commit the pin file names: one full commit id. */
export function pinnedCommit(file = PIN_FILE): string {
  const commit = fs.readFileSync(file, 'utf8').trim()
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`${file} must hold one full commit id, not ${JSON.stringify(commit)}`)
  return commit
}

/** The standard's repo: OFA_REPO, else the first folder named open-football-almanac beside this repo or one of its parents. */
export function standardRepo(): string {
  if (process.env.OFA_REPO) return path.resolve(process.env.OFA_REPO)
  for (let dir = ROOT; ; dir = path.dirname(dir)) {
    const candidate = path.join(path.dirname(dir), 'open-football-almanac')
    if (fs.existsSync(path.join(candidate, '.git'))) return candidate
    if (path.dirname(dir) === dir) throw new Error('the standard\'s repo open-football-almanac is not beside this repo: set OFA_REPO, or OFA_DIR to a folder to read as it is')
  }
}

function holds(repo: string, commit: string): boolean {
  try {
    execFileSync('git', ['-C', repo, 'cat-file', '-e', `${commit}^{commit}`], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/** The standard at `commit`, extracted from `repo` into `cache/<commit>` on the first call; later calls read that folder. */
export function checkoutStandard(commit: string, repo: string, cache = CACHE_DIR): string {
  const dir = path.join(cache, commit)
  if (fs.existsSync(dir)) return dir
  if (!holds(repo, commit)) {
    try { execFileSync('git', ['-C', repo, 'fetch', '--quiet', 'origin'], { stdio: 'ignore' }) } catch { /* the check below names the commit */ }
  }
  if (!holds(repo, commit)) throw new Error(`the standard's repo ${repo} does not hold commit ${commit}: fetch it there, or move the pin`)
  fs.mkdirSync(cache, { recursive: true })
  const own = fs.mkdtempSync(path.join(cache, `${commit}.part-`))
  try {
    const tar = execFileSync('git', ['-C', repo, 'archive', '--format=tar', commit, '--', '.', ':(exclude)editor'], { maxBuffer: 256 * 1024 * 1024 })
    execFileSync('tar', ['-x', '-C', own], { input: tar })
    try {
      fs.renameSync(own, dir)
    } catch (error) {
      if (!fs.existsSync(dir)) throw error
    }
  } finally {
    fs.rmSync(own, { recursive: true, force: true })
  }
  return dir
}

/** The folder the game reads the standard from: OFA_DIR as it is, else the pinned commit. */
export function standardDir(): string {
  if (process.env.OFA_DIR) return path.resolve(process.env.OFA_DIR)
  return checkoutStandard(pinnedCommit(), standardRepo())
}
