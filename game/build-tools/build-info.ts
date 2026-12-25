// the game's version and build, which vite.config.ts writes into the bundle at build time and Start's footer shows. The version
// is game/package.json's. The build is the short commit and its date: in CI the commit GitHub names (GITHUB_SHA), read with git
// elsewhere. A checkout of another commit than GITHUB_SHA (deploy.yml's workflow_run checks out the tested commit while GITHUB_SHA
// names main's newest) is named by its own HEAD, so the label is always the code that was built.
// the build number is the count of commits up to HEAD, 0 when unknown or in a shallow checkout, so the app and the online game
// share one number whoever builds them.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildNumberOffset } from './settings.ts'

export interface BuildInfo {
  /** game/package.json's version, as 0.6.0 */
  version: string
  /** the commit's first 7 hex digits, '' when neither CI nor git names one */
  commit: string
  /** the commit's date, YYYY-MM-DD, '' with no commit */
  date: string
  /** the count of commits up to HEAD, 0 when unknown or in a shallow checkout */
  build: number
}

const git = (cwd: string, ...args: string[]): string => {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

/** The commit the build is made of: GITHUB_SHA in CI unless the checkout is another commit, else the checkout's HEAD. */
export function buildCommit(gameDir: string, env: NodeJS.ProcessEnv = process.env): string {
  const head = git(gameDir, 'rev-parse', 'HEAD')
  const ci = /^[0-9a-f]{40}$/.test(env.GITHUB_SHA ?? '') ? env.GITHUB_SHA! : ''
  return ci && (head === '' || head === ci) ? ci : head
}

/**
 * the count of commits up to HEAD plus BUILD_NUMBER_OFFSET; 0 when the count is unknown or in a shallow checkout (whose
 * count would be short), the offset never added to it.
 */
export function buildNumber(gameDir: string, env: NodeJS.ProcessEnv = process.env): number {
  const offset = buildNumberOffset(env)
  if (git(gameDir, 'rev-parse', '--is-shallow-repository') !== 'false') return 0
  const count = git(gameDir, 'rev-list', '--count', 'HEAD')
  if (!/^\d+$/.test(count)) return 0
  return Number(count) + offset
}

export function buildInfo(gameDir: string, env: NodeJS.ProcessEnv = process.env): BuildInfo {
  const { version } = JSON.parse(readFileSync(path.join(gameDir, 'package.json'), 'utf8')) as { version: string }
  const commit = buildCommit(gameDir, env)
  const date = commit ? git(gameDir, 'show', '-s', '--format=%cs', commit) : ''
  return { version, commit: commit.slice(0, 7), date, build: buildNumber(gameDir, env) }
}

if (import.meta.main) console.log(buildNumber(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')))
