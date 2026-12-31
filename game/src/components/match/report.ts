// the match report's commentary and statistics, built from the match's record (the engine's match-record) as the match page builds
// them from the followed match's views (record.ts, game/pages/match/page.html): the same commentary seed and the same rows,
// so a watched match's report tells the lines the page told, kick-off first; and the page's Stats panel's statistics at the end.
import { createCommentary } from '../../i18n/commentary.ts'
import { formatDecimal } from '../../i18n/t.ts'
import type { Key } from '../../i18n/en.ts'
import type { CloneNameView, GoalView, MatchMinuteView, ResultFixtureView } from '../../worker/protocol.ts'
import { PitchFeed, type PageRow } from './record.ts'

/**
 * The record's rows with their lines, as the page built them minute by minute: the views are cut after each stop, where a followed
 * match's view ended, so the changes made at a stop open the next minute's row as on the page (WM-161).
 * The user's own stop comes after the page has told the minute, so it is a part of its own and that minute's line does not tell it.
 */
export function reportRows(v: MatchMinuteView, season: number): PageRow[] {
  const feed = new PitchFeed(createCommentary(`${season}-${v.competition}-${v.fixture}`))
  const parts: MatchMinuteView['events'][] = []
  let from = 0
  v.events.forEach((e, i) => {
    if (e.kind !== 'stop') return
    if (e.stop === 'user' && i > from) { parts.push(v.events.slice(from, i)); from = i }
    parts.push(v.events.slice(from, i + 1)); from = i + 1
  })
  parts.push(v.events.slice(from))
  parts.forEach((events, k) => feed.add({ ...v, events }, k === parts.length - 1))
  return feed.rows
}

/** One line of the commentary: its minute, its text in the page's name tokens, and what it tells (a goal, a change, a line after the minute). */
export interface ReportLine { minute: number; plus: number; text: string; kind: 'goal' | 'sub' | 'post' | '' }

/**
 * The lines in the page's order, kick-off first: each minute's sentence opening a half, then its line (the rest of it), then the lines
 * after it (the score at half-time and at the end). A minute that tells nothing has no line.
 */
export function reportLines(rows: readonly PageRow[]): ReportLine[] {
  const out: ReportLine[] = []
  for (const r of rows) {
    const at = { minute: r.t, plus: r.p }
    if (r.ko) out.push({ ...at, text: r.ko, kind: '' })
    const text = r.ko ? r.text.slice(r.ko.length).trim() : r.text
    if (text) out.push({ ...at, text, kind: kindOf(r) })
    for (const p of r.post) out.push({ ...at, text: p, kind: 'post' })
  }
  return out
}

const kindOf = (r: PageRow): ReportLine['kind'] =>
  r.acts.some((a) => a.k === 'goal' || a.k === 'own-goal') ? 'goal'
    : r.ev.some((e) => e.k === 'sub' || e.k === 'injury-sub' || e.k === 'short' || e.k === 'injury') ? 'sub' : ''

/** The page's Stats panel (STAT_ROWS): each statistic's label, its key in the record's `statKeys`, and how it shows. */
export const STAT_ROWS: readonly { label: Key; key: string; how?: 'share' | 'done'; of?: string }[] = [
  { label: 'report.stat.possession', key: 'possession', how: 'share' }, { label: 'report.stat.goals', key: 'goals' },
  { label: 'report.stat.shots', key: 'shots' }, { label: 'report.stat.on-target', key: 'onTarget' }, { label: 'report.stat.off-target', key: 'offTarget' },
  { label: 'report.stat.blocked', key: 'blocked' }, { label: 'report.stat.woodwork', key: 'woodwork' }, { label: 'report.stat.saves', key: 'saves' },
  { label: 'report.stat.passes', key: 'passes' }, { label: 'report.stat.passes-completed', key: 'passesCompleted', how: 'done', of: 'passes' },
  { label: 'report.stat.long-passes', key: 'longPasses' }, { label: 'report.stat.long-passes-completed', key: 'longPassesCompleted' },
  { label: 'report.stat.dribbles', key: 'takeOns' }, { label: 'report.stat.dribbles-completed', key: 'takeOnsWon' },
  { label: 'report.stat.corners', key: 'corners' }, { label: 'report.stat.fouls', key: 'fouls' }, { label: 'report.stat.yellows', key: 'yellows' },
  { label: 'report.stat.reds', key: 'reds' }, { label: 'report.stat.offsides', key: 'offsides' },
  { label: 'report.stat.counters', key: 'counters' },
]

/** A statistic's two values as the page shows them: a count, a side's share of the two in %, or a count with its share of the attempts. */
export interface StatValue { label: Key; key: string; values: [number, number]; shown: [string, string]; shares: [number | null, number | null] }

/** The statistics at the end of the record: each side's after the last action, as the page's panel shows them at full time. */
export function reportStats(v: MatchMinuteView): StatValue[] {
  const last = v.events.findLast((e) => e.stats.length === 2)
  const val = (s: 0 | 1, k: string) => (last ? last.stats[s][v.statKeys.indexOf(k)] ?? 0 : 0)
  return STAT_ROWS.map(({ label, key, how, of }) => {
    const values: [number, number] = [val(0, key), val(1, key)]
    if (how === 'share') {
      const sum = values[0] + values[1], p0 = sum ? Math.round(100 * values[0] / sum) : 50
      return { label, key, values, shown: [`${p0}%`, `${100 - p0}%`], shares: [p0, 100 - p0] }
    }
    if (how === 'done') {
      const n = [val(0, of!), val(1, of!)], p = n.map((x, s) => (x ? Math.round(100 * values[s] / x) : null)) as [number | null, number | null]
      return { label, key, values, shown: [formatDecimal(values[0]), formatDecimal(values[1])], shares: p }
    }
    return { label, key, values, shown: [formatDecimal(values[0]), formatDecimal(values[1])], shares: [null, null] }
  })
}

/**
 * : each goal's assist on the report's Summary, read as the match page's marks read it: a goal's scorer is its shooter, else its
 * clone, and its assist the clone who made it when he is not the scorer; an own goal has neither. One entry a goal of `scorers`, in
 * the order scored, with the maker's clone id and name (the name is a key to his card); null when the record's goals are not the
 * result's (another match's record), so no assist is guessed.
 */
export function goalAssists(v: MatchMinuteView, scorers: readonly GoalView[]): ({ cloneId: number; name: CloneNameView } | null)[] | null {
  const names = new Map(v.names.map((n) => [n.cloneId, n.name]))
  const goals = v.events.filter((e) => e.act && (e.kind === 'goal' || e.kind === 'own-goal'))
  if (goals.length !== scorers.length) return null
  const out: ({ cloneId: number; name: CloneNameView } | null)[] = []
  for (const [i, e] of goals.entries()) {
    const g = scorers[i]
    const by = e.kind === 'goal' ? e.shooterId ?? e.cloneId : null
    if (e.side !== g.side || by !== g.cloneId) return null
    const maker = e.makerId
    const name = maker !== null ? names.get(maker) ?? null : null
    out.push(by !== null && maker !== null && maker !== by && name !== null ? { cloneId: maker, name } : null)
  }
  return out
}

/** a change or an injury on a line of the ratings after the match, with its minute: the in arrow, the out arrow, the cross. */
export interface RatingMark { kind: 'on' | 'off' | 'injury'; minute: number; plus: number }
type Ratings = ResultFixtureView['ratings']
/** one line of a side's ratings after the match: the clone, his slot and rating, his changes and injury, and the clone he replaced. */
export interface RatingLine {
  cloneId: number; name: CloneNameView | null; slot: Ratings[number]['slot']; rating: number; marks: RatingMark[]
  /** the clone who went off, his id and name, so the name is a key to his card; null when he has no name. */
  replaced: { cloneId: number; name: CloneNameView } | null
}

/** Marks in the order they happened; at one minute the injury before the change it causes, and a substitute's in arrow before his out arrow. */
const MARK_ORDER = { injury: 0, on: 1, off: 2 } as const
const byTime = (a: RatingMark, b: RatingMark) => a.minute - b.minute || a.plus - b.plus || MARK_ORDER[a.kind] - MARK_ORDER[b.kind]

/**
 * a side's ratings after the match, the starting eleven in their formation's order (the engine's lineup order, WM-68), then the
 * substitutes in the order they came on (WM-161), each line with its in and out arrows and its injury cross and their minutes, and
 * a substitute's line with the clone he replaced. A side down to ten after an injury with no change left has the injured clone's
 * cross and no substitute for him.
 */
export function ratingLines(f: Pick<ResultFixtureView, 'ratings' | 'changes' | 'injuries'>, side: 'home' | 'away'): { starters: RatingLine[]; subs: RatingLine[] } {
  const changes = f.changes.filter((c) => c.side === side)
  const cameOn = new Set(changes.map((c) => c.inId))
  const marks = new Map<number, RatingMark[]>()
  const mark = (cloneId: number, m: RatingMark) => { const xs = marks.get(cloneId) ?? []; xs.push(m); marks.set(cloneId, xs) }
  for (const c of changes) { mark(c.outId, { kind: 'off', minute: c.minute, plus: c.plus }); mark(c.inId, { kind: 'on', minute: c.minute, plus: c.plus }) }
  for (const i of f.injuries) if (i.side === side) mark(i.cloneId, { kind: 'injury', minute: i.minute, plus: i.plus })
  const line = (r: Ratings[number], replaced: RatingLine['replaced']): RatingLine => (
    { cloneId: r.cloneId, name: r.name, slot: r.slot, rating: r.rating, marks: (marks.get(r.cloneId) ?? []).sort(byTime), replaced }
  )
  const own = f.ratings.filter((r) => r.side === side)
  const starters = own.filter((r) => !cameOn.has(r.cloneId)).map((r) => line(r, null))
  const subs = changes.flatMap((c) => { const r = own.find((x) => x.cloneId === c.inId); return r ? [line(r, c.outName ? { cloneId: c.outId, name: c.outName } : null)] : [] })
  return { starters, subs }
}
