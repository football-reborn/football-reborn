// The bench's report: each operation of runtime-design §19.8 that a `bench` run times, with its count, median, p90 and maximum
// against its tablet budget, then the heap and the save size, as rows for the page's table and as plain text for the clipboard.
import type { BenchOp, BenchResult } from '../worker/protocol.ts'

/** The rows of the report in order: the pack's load (§14.2's tablet budget), then §19.8's operations and the bench's extras. */
export const REPORT_OPS: readonly { op: BenchOp | 'pack-load'; label: string; budgetMs: number | null }[] = [
  { op: 'pack-load', label: 'Pack load: fetch, gunzip, digest, parse, index', budgetMs: 1_500 },
  { op: 'create-career', label: 'createCareer with the 160-club draft', budgetMs: 8_000 },
  { op: 'matchday', label: 'Matchday of 8 divisions with its cup date', budgetMs: 1_200 },
  { op: 'friendly-day', label: "Friendly day, every club's friendly", budgetMs: 1_200 },   // a matchday's budget
  { op: 'window-day', label: 'Window day, 159 AI clubs', budgetMs: 2_000 },
  { op: 'summer-window', label: 'Summer window (21 days)', budgetMs: 40_000 },
  { op: 'winter-window', label: 'Winter window (10 days)', budgetMs: null },
  { op: 'rollover', label: 'Rollover with the drafts and intakes', budgetMs: 4_800 },
  { op: 'season', label: 'Full season with windows and rollover', budgetMs: 64_000 },
  { op: 'save', label: 'Save: encode, gzip and the atomic write with its read-back', budgetMs: null },   // 4 s in Node; the tablet's budget is set with the APK
  { op: 'save-hold', label: "Save: the envelope's JSON, which holds the worker without a pause", budgetMs: null },
  { op: 'lookahead-copy', label: 'Lookahead copy of the world', budgetMs: null },
]
/** §19.8: the save at season 30, gzip, and the worker's heap after a 30-season career. */
export const SAVE_BUDGET_BYTES = 5 * 1024 * 1024
export const HEAP_BUDGET_BYTES = 384 * 1024 * 1024

export interface ReportRow {
  op: string; label: string; count: number
  median: number | null; p90: number | null; max: number | null
  budgetMs: number | null
  /** Whether the maximum is within the tablet budget; null with no budget or no sample. */
  withinBudget: boolean | null
}

/** The value at rank ⌈q × n⌉ of the sorted samples (nearest rank); null for no sample. */
export function quantile(samples: readonly number[], q: number): number | null {
  if (!samples.length) return null
  const sorted = [...samples].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length, Math.max(1, Math.ceil(q * sorted.length))) - 1]
}

/** What a run holds after a season: the samples so far, without the heap and the save, which the end measures. */
export type BenchPartial = Pick<BenchResult, 'bench' | 'packLoadMs' | 'ops'>

export function reportRows(r: BenchPartial): ReportRow[] {
  return REPORT_OPS.map(({ op, label, budgetMs }) => {
    const samples = op === 'pack-load' ? (r.packLoadMs === null ? [] : [r.packLoadMs]) : r.ops[op]
    const max = samples.length ? Math.max(...samples) : null
    return {
      op, label, count: samples.length, median: quantile(samples, 0.5), p90: quantile(samples, 0.9), max, budgetMs,
      withinBudget: budgetMs === null || max === null ? null : max <= budgetMs,
    }
  })
}

/** Milliseconds as text: one decimal under 100 ms, whole above, with thousands separated by commas. */
export function formatMs(ms: number | null): string {
  if (ms === null) return 'n/a'
  return ms < 100 ? ms.toFixed(1) : Math.round(ms).toLocaleString('en-US')
}
/** Bytes as KB or MB with one decimal. */
export function formatBytes(bytes: number | null): string {
  if (bytes === null) return 'n/a'
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
const yesNo = (b: boolean | null) => (b === null ? '-' : b ? 'yes' : 'no')

export interface ReportEnv {
  device?: string; date?: string; cores?: number
  /** Why the run cannot be trusted (the screen went off, the page left the foreground); the report opens with it. */
  invalid?: readonly string[]
  /** Seasons played, for a report taken before the end. */
  played?: number
}

/** The report as plain text, one operation per line, for the clipboard. */
export function reportText(r: BenchResult | BenchPartial, env: ReportEnv = {}): string {
  const invalid = env.invalid ?? []
  const head = [
    'Football Reborn engine bench',
    ...(invalid.length ? ['INVALID RUN, restart it with the page in front and the screen on: ' + invalid.join('; ')] : []),
    ...(env.played !== undefined && env.played < r.bench.seasons ? [`Partial report: ${env.played} of ${r.bench.seasons} seasons played`] : []),
    `Seed ${r.bench.seed}, ${r.bench.seasons} season${r.bench.seasons === 1 ? '' : 's'} of the four-league world, WM-114 user policy`,
    ...(env.date ? [`Date: ${env.date}`] : []),
    ...(env.device ? [`Device: ${env.device}`] : []),
    ...(env.cores ? [`Cores: ${env.cores}`] : []),
    '',
    'Operation | count | median ms | p90 ms | max ms | tablet budget ms | max within budget',
  ]
  const rows = reportRows(r).map((x) =>
    `${x.label} | ${x.count} | ${formatMs(x.median)} | ${formatMs(x.p90)} | ${formatMs(x.max)} | ${x.budgetMs === null ? '-' : formatMs(x.budgetMs)} | ${yesNo(x.withinBudget)}`)
  if (!('saveJsonBytes' in r)) return [...head, ...rows].join('\n')
  const tail = [
    '',
    `Worker heap after the run: ${formatBytes(r.heapBytes)} (budget after 30 seasons: ${formatBytes(HEAP_BUDGET_BYTES)})`,
    `Save at season ${r.bench.seasons}: ${formatBytes(r.saveJsonBytes)} JSON, ${formatBytes(r.saveGzipBytes)} gzip (budget at season 30: ${formatBytes(SAVE_BUDGET_BYTES)} gzip)`,
  ]
  return [...head, ...rows, ...tail].join('\n')
}
