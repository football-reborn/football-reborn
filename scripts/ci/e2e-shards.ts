// Splits the game's Playwright files into shards of similar duration, for e2e.yml's matrix.
//   node scripts/ci/e2e-shards.ts <shards> <durations.json> [file…]
// Prints two lines for $GITHUB_OUTPUT: `matrix=[{"shard":1,"files":"e2e/a.spec.ts e2e/b.spec.ts"},…]` and `count=<n>`.
// The files are the ones given (`boot`, `boot.spec.ts`, `e2e/boot.spec.ts` or `game/e2e/boot.spec.ts`), else every
// game/e2e/*.spec.ts. A file weighs its seconds in durations.json (written by e2e-merge.ts from the last full run, which
// e2e.yml keeps in its cache), or in scripts/ci/e2e-durations.json (a full run's, committed for a ref with no cached run),
// else the median of the known files, else 1. The heaviest file goes first onto the lightest shard; there are
// never more shards than files.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const E2E = path.join(ROOT, 'game/e2e')

/** A file named on the command line as Playwright reads it from game/: `e2e/<name>.spec.ts`. */
export function specOf(arg: string): string {
  const base = path.basename(arg).replace(/\.spec\.ts$/, '')
  const file = `e2e/${base}.spec.ts`
  if (!fs.existsSync(path.join(ROOT, 'game', file))) throw new Error(`no Playwright file game/${file} (from ${JSON.stringify(arg)})`)
  return file
}

export interface Shard { shard: number; files: string; seconds: number }

/** The files split into at most `count` shards, the heaviest first onto the lightest. */
export function split(files: string[], durations: Record<string, number>, count: number): Shard[] {
  const known = files.map((f) => durations[f]).filter((d): d is number => typeof d === 'number' && d > 0).sort((a, b) => a - b)
  const fallback = known.length ? known[Math.floor(known.length / 2)] : 1
  const weighted = files.map((f) => ({ f, w: durations[f] > 0 ? durations[f] : fallback }))
    .sort((a, b) => b.w - a.w || a.f.localeCompare(b.f))
  const shards = Array.from({ length: Math.max(1, Math.min(count, files.length)) }, () => ({ files: [] as string[], seconds: 0 }))
  for (const { f, w } of weighted) {
    const lightest = shards.reduce((best, s) => (s.seconds < best.seconds ? s : best))
    lightest.files.push(f)
    lightest.seconds += w
  }
  return shards.map((s, i) => ({ shard: i + 1, files: s.files.sort().join(' '), seconds: Math.round(s.seconds) }))
}

if (import.meta.main) {
  const [countArg, durationsFile, ...args] = process.argv.slice(2)
  const count = Number(countArg)
  if (!Number.isInteger(count) || count < 1 || !durationsFile) {
    console.error('usage: node scripts/ci/e2e-shards.ts <shards> <durations.json> [file…]')
    process.exit(64)
  }
  const files = args.length ? [...new Set(args.map(specOf))] : fs.readdirSync(E2E).filter((f) => f.endsWith('.spec.ts')).sort().map((f) => `e2e/${f}`)
  const known = [durationsFile, path.join(ROOT, 'scripts/ci/e2e-durations.json')].find((f) => fs.existsSync(f))
  const durations = known ? JSON.parse(fs.readFileSync(known, 'utf8')) as Record<string, number> : {}
  const shards = split(files, durations, count)
  for (const s of shards) console.error(`shard ${s.shard}: ${s.seconds} s, ${s.files.split(' ').length} files`)
  console.log(`matrix=${JSON.stringify(shards.map(({ shard, files }) => ({ shard, files })))}`)
  console.log(`count=${shards.length}`)
}
