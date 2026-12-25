// Merges e2e.yml's shard reports (Playwright's JSON reporter) into the one report the game-ui adapter reads, and writes
// each file's seconds for the next run's split (e2e-shards.ts): from its first test's start to its last test's end, so the
// hooks a file's tests share (a career made once in a beforeAll) count, which the tests' own durations leave out.
//   node scripts/ci/e2e-merge.ts --shards <n> <dir of shard reports> <merged report> <durations.json>
// The merged report holds every shard's suites and errors and the summed counts. Prints the counts and each failed test; exit 1
// when a shard's report is missing, a test failed or a shard reported an error.
import fs from 'node:fs'
import path from 'node:path'

interface Result { status: string; duration: number; startTime?: string }
interface Test { status?: string; results: Result[] }
interface Spec { title: string; ok?: boolean; tests: Test[]; file?: string; line?: number }
interface Suite { title: string; file?: string; specs?: Spec[]; suites?: Suite[] }
interface Stats { expected: number; unexpected: number; flaky: number; skipped: number; duration: number }
interface Report { suites?: Suite[]; errors?: { message?: string }[]; stats?: Partial<Stats> }

const specsOf = (s: Suite): Spec[] => [...(s.specs ?? []), ...(s.suites ?? []).flatMap(specsOf)]

export function merge(reports: Report[]): { report: Required<Pick<Report, 'suites' | 'errors'>> & { stats: Stats }; durations: Record<string, number> } {
  const suites = reports.flatMap((r) => r.suites ?? [])
  const errors = reports.flatMap((r) => r.errors ?? [])
  const stats: Stats = { expected: 0, unexpected: 0, flaky: 0, skipped: 0, duration: 0 }
  for (const r of reports) {
    for (const k of ['expected', 'unexpected', 'flaky', 'skipped'] as const) stats[k] += r.stats?.[k] ?? 0
    stats.duration = Math.max(stats.duration, r.stats?.duration ?? 0)
  }
  const durations: Record<string, number> = {}
  for (const s of suites) {
    const ms = seconds(specsOf(s).flatMap((sp) => sp.tests.flatMap((t) => t.results))) * 1000
    const file = `e2e/${s.file ?? s.title}`
    durations[file] = Math.round(((durations[file] ?? 0) + ms / 1000) * 10) / 10
  }
  return { report: { suites, errors, stats }, durations }
}

/** A file's seconds: its first result's start to its last result's end; the sum of the durations when a result has no start. */
export function seconds(results: Result[]): number {
  if (results.length === 0) return 0
  const starts = results.map((r) => (r.startTime ? Date.parse(r.startTime) : NaN))
  if (starts.some(Number.isNaN)) return results.reduce((a, r) => a + r.duration, 0) / 1000
  return (Math.max(...results.map((r, i) => starts[i]! + r.duration)) - Math.min(...starts)) / 1000
}

/** Each failed test as `file › title`: its last attempt neither passed nor was skipped. */
export function failures(suites: Suite[]): string[] {
  return suites.flatMap((s) => specsOf(s).filter((sp) => sp.tests.some((t) => {
    const last = t.results.at(-1)
    return last && last.status !== 'passed' && last.status !== 'skipped'
  })).map((sp) => `${s.file ?? s.title} › ${sp.title}`))
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const at = args.indexOf('--shards')
  const shards = at >= 0 ? Number(args.splice(at, 2)[1]) : NaN
  const [dir, out, durationsOut] = args
  if (!Number.isInteger(shards) || !dir || !out || !durationsOut) {
    console.error('usage: node scripts/ci/e2e-merge.ts --shards <n> <dir of shard reports> <merged report> <durations.json>')
    process.exit(64)
  }
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : []
  const { report, durations } = merge(files.map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Report))
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, JSON.stringify(report))
  fs.writeFileSync(durationsOut, `${JSON.stringify(durations, null, 1)}\n`)
  const failed = failures(report.suites)
  const s = report.stats
  console.log(`e2e: ${files.length} of ${shards} shard reports, ${s.expected} passed, ${s.unexpected} failed, ${s.flaky} flaky, ${s.skipped} skipped`)
  for (const f of failed) console.log(`  FAIL ${f}`)
  for (const e of report.errors) console.log(`  ERROR ${(e.message ?? '').split('\n')[0]}`)
  process.exitCode = files.length < shards || s.unexpected > 0 || failed.length > 0 || report.errors.length > 0 ? 1 : 0
}
