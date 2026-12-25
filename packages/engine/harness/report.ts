// The balance reports in JSON and Markdown (runtime-design §9.16): one row per band with its value, its
// limits and PASS or FAIL, plus the share of single seasons inside the band and the lowest and highest
// season, which describe the season-to-season spread and decide nothing. A band that needs more seasons
// than the run holds is printed and not judged. Long mode adds the per-season means over the runs, the
// economy and market figures of WM-117…WM-122 among them, and the pooled facts of WM-77, WM-81, WM-82 and WM-150.
import { PRIORS, WM152, WM167, WM174, WM206, WM209, WM212 } from '../src/constants.ts'
import { COACH_ATTRIBUTE_BANDS, COACH_BANDS, CUP_BANDS, SECUNDA_BANDS, TIER_NAMES, evaluate, inside, type Band, type BandResult, type CupBand, type LongBand } from './bands.ts'
import { evaluateLong, longPass, pooledSummary, seasonMeans, type LongBandRow, type LongFacts } from './long.ts'
import {
  PLAY_CLASSES, coachAttributeFigures, coachMetrics, cupMetrics, meanMetrics, nextInControl, pooledChain, pooledFormationShares, scalarMetrics, type ChainSums, type ClubSeason, type ManagedClubSeason, type SeasonMetrics, type WorldSeason,
} from './metrics.ts'

export interface BandRow extends Band {
  value: number
  result: 'PASS' | 'FAIL'
  judged: boolean         // false when the band needs more seasons than the run holds
  seasonsInside: number   // share of single seasons inside the band
  lowest: number
  highest: number
}
/** WM-277: the run's loans, printed and not judged; absent when the seasons hold no loan facts. */
export interface LoansReport {
  total: number; perClub: number
  down: number; downShare: number | null
  loanStarts: number; borrowerStarts: number; loaneeStartShare: number | null
  byShare: Record<'0' | '25' | '50' | '75' | '100', { count: number; share: number }>
}
export interface SeasonReport {
  mode: 'season'
  seasons: number
  seed: number | null     // null when the seasons were read from a metrics file
  pack: string
  pass: boolean
  bands: BandRow[]
  formations: Record<string, number>
  goalMinutes: number[] | null   // the chain's share of goals by quarter of an hour, pooled (WM-167)
  perSeason: SeasonMetrics[]
  world?: WorldReport            // the four-league world (WORLD=1): the bands read perSeason, its Liga Prima division-seasons
  coachAttributes?: CoachAttributeRow[]   // WM-231; absent when a season holds no managed club-seasons
  loans?: LoansReport            // WM-277: absent when the seasons hold no loan facts (a metrics file written by an older version)
}

/**
 * A WM-231 band over the AI club-seasons with a manager, pooled: the fixture's seasons, or every division-season of the world. `value` is
 * the share on the manager's formation, or an effect's estimate over its standard error.
 */
export interface CoachAttributeRow extends Band { value: number; estimate: number; se: number; clubSeasons: number; result: 'PASS' | 'FAIL'; judged: boolean }

function coachAttributeRows(rows: readonly ManagedClubSeason[], world: boolean): CoachAttributeRow[] {
  const figures = coachAttributeFigures(rows)
  return COACH_ATTRIBUTE_BANDS.map(({ judgedInFixture, judgedInWorld, ...b }): CoachAttributeRow => {
    const { estimate, se } = figures[b.metric as keyof typeof figures]
    const value = b.metric === 'coachOnShare' ? estimate : estimate / se
    return { ...b, value, estimate, se, clubSeasons: rows.length, result: inside(value, b) ? 'PASS' : 'FAIL', judged: world ? judgedInWorld : judgedInFixture }
  })
}

/** A cup band over the world run's seasons pooled (CUP_BANDS). */
export interface CupRow extends CupBand { value: number; result: 'PASS' | 'FAIL' }

/** A coach band over every seed's coach facts at New Career (COACH_BANDS); every one is judged. */
export interface CoachRow extends Omit<BandResult, 'pass'> { result: 'PASS' | 'FAIL'; judged: true }

/**
 * A WM-138 band (SECUNDA_BANDS) on each Liga Secunda's mean over the seeds; it passes when all 4 lie inside. `value` and `division`
 * are the Liga Secunda closest to an edge or furthest past it, `lowest` and `highest` the 4 divisions' extremes; a row not judged
 * (DEC-74) is printed and decides nothing.
 */
export interface SecundaRow extends Band { value: number; division: number; result: 'PASS' | 'FAIL'; judged: boolean; lowest: number; highest: number }

/** WORLD=1: WM-126's gate, the Liga Secunda's division-seasons and WM-138's bands, every tier's means, the cup bands and the coach bands. */
export interface WorldReport {
  seeds: number
  gaps: { seed: string; leagues: number[] }[]   // WM-126: Liga Prima − Liga Secunda level at matchday 1, log units, per league
  lowestGap: number
  gapResult: 'PASS' | 'FAIL'                    // PASS when every league of every seed has its Liga Prima above (gap > 0)
  tiers: { tier: 'Liga Prima' | 'Liga Secunda'; seasons: number; means: Record<string, number>; formations: Record<string, number> }[]
  secunda: SeasonMetrics[]
  secundaBands: SecundaRow[]                    // WM-138 
  cups: CupRow[]                                // WM-140 and WM-141
  cupCounts: { crossTies: number; secundaWins: number; titles: number[][]; primeStarts: number; primeDates: number }   // titles[cup][league]
  coaches?: CoachRow[]                          // WM-225 and WM-137 at New Career; absent when a season holds no coach facts
}

/** The Liga Prima division-seasons (DivisionId 2l), the Liga Secunda ones (2l + 1), and WM-126's gate over every league and seed. */
function worldReport(world: readonly WorldSeason[]): { prima: SeasonMetrics[]; report: WorldReport } {
  const tier = (t: number) => world.flatMap((w) => w.divisions.filter((_, k) => k % 2 === t))
  const prima = tier(0), secunda = tier(1)
  const lowestGap = Math.min(...world.flatMap((w) => w.gaps))
  const sum = (f: (w: WorldSeason) => number) => world.reduce((t, w) => t + f(w), 0)
  const { metrics, titles } = cupMetrics(world.map((w) => w.cups), world[0].gaps.length)
  const cupCounts = {
    crossTies: sum((w) => w.cups.crossTies), secundaWins: sum((w) => w.cups.secundaWins), titles,
    primeStarts: sum((w) => w.cups.primeStarts), primeDates: sum((w) => w.cups.primeDates),
  }
  const cups = CUP_BANDS.map((b): CupRow => ({ ...b, value: metrics[b.metric], result: inside(metrics[b.metric], b) ? 'PASS' : 'FAIL' }))
  const divisionMeans = world[0].divisions.map((_, d) => d).filter((d) => d % 2 === 1).map((d) => ({ d, m: meanMetrics(world.map((w) => w.divisions[d])) }))
  const secundaBands = SECUNDA_BANDS.map((b): SecundaRow => {
    const xs = divisionMeans.map(({ d, m }) => ({ d, x: m[b.metric] }))
    const worst = xs.reduce((a, c) => (Math.min(c.x - b.min, b.max - c.x) < Math.min(a.x - b.min, b.max - a.x) ? c : a))
    return {
      ...b, value: worst.x, division: worst.d, result: xs.every(({ x }) => inside(x, b)) ? 'PASS' : 'FAIL',
      lowest: Math.min(...xs.map(({ x }) => x)), highest: Math.max(...xs.map(({ x }) => x)),
    }
  })
  const facts = world.map((w) => w.coaches)
  const coaches = facts.every((c) => c !== undefined)
    ? evaluate(coachMetrics(facts), COACH_BANDS).map(({ pass, ...b }): CoachRow => ({ ...b, result: pass ? 'PASS' : 'FAIL', judged: true }))
    : undefined
  return {
    prima,
    report: {
      seeds: world.length, gaps: world.map((w) => ({ seed: w.seed, leagues: w.gaps })), lowestGap, gapResult: lowestGap > 0 ? 'PASS' : 'FAIL',
      tiers: ([['Liga Prima', prima], ['Liga Secunda', secunda]] as const).map(([name, rows]) => ({
        tier: name, seasons: rows.length, means: meanMetrics(rows), formations: pooledFormationShares(rows),
      })),
      secunda, secundaBands, cups, cupCounts, ...(coaches ? { coaches } : {}),
    },
  }
}

export function seasonReport(opts: { perSeason?: SeasonMetrics[]; world?: readonly WorldSeason[]; bands: readonly Band[]; seed: number | null; pack: string }): SeasonReport {
  const world = opts.world ? worldReport(opts.world) : null
  const perSeason = world ? world.prima : opts.perSeason!
  const singles = perSeason.map(scalarMetrics), seasons = perSeason.length
  const hasLoans = seasons > 0 && perSeason.every((s) => s.loans !== undefined)
  const judgedBands = hasLoans ? opts.bands : opts.bands.filter((b) => b.metric !== 'loansPerClub' && b.metric !== 'loanYoungShare')
  const bands = evaluate(meanMetrics(perSeason), judgedBands).map(({ pass, ...b }): BandRow => {
    const values = singles.map((m) => m[b.metric]).filter((v): v is number => typeof v === 'number')
    return {
      ...b, result: pass ? 'PASS' : 'FAIL', judged: seasons >= (b.minSeasons ?? 1),
      seasonsInside: values.length ? values.filter((v) => inside(v, b)).length / values.length : 0,
      lowest: values.length ? Math.min(...values) : b.value, highest: values.length ? Math.max(...values) : b.value,
    }
  })
  const loans = loansReport(perSeason)
  const chain = pooledChain(perSeason), binned = chain ? chain.goalBins.reduce((t, x) => t + x, 0) : 0
  const managedSeasons = opts.world ? opts.world.flatMap((w) => w.divisions) : perSeason
  const managed = managedSeasons.every((s) => s.managed) ? managedSeasons.flatMap((s) => s.managed!) : []
  const coachAttributes = managed.length ? coachAttributeRows(managed, !!opts.world) : undefined
  return {
    mode: 'season', seasons, seed: opts.seed, pack: opts.pack,
    pass: bands.every((b) => !b.judged || b.result === 'PASS')
      && (!world || (world.report.gapResult === 'PASS' && world.report.cups.every((b) => !b.judged || b.result === 'PASS')
        && world.report.secundaBands.every((b) => !b.judged || b.result === 'PASS')
        && (world.report.coaches ?? []).every((b) => b.result === 'PASS')))
      && (coachAttributes ?? []).every((b) => !b.judged || b.result === 'PASS'),
    bands, formations: pooledFormationShares(perSeason), goalMinutes: chain ? chain.goalBins.map((x) => x / binned) : null,
    perSeason, ...(world ? { world: world.report } : {}), ...(coachAttributes ? { coachAttributes } : {}), ...(loans ? { loans } : {}),
  }
}

/** WM-277: the run's loan figures over the seasons that hold loan facts; null when none does. */
function loansReport(perSeason: readonly SeasonMetrics[]): LoansReport | null {
  const xs = perSeason.map((s) => s.loans).filter((x): x is NonNullable<SeasonMetrics['loans']> => x !== undefined)
  if (!xs.length) return null
  const total = xs.reduce((t, x) => t + x.total, 0)
  const down = xs.reduce((t, x) => t + x.down, 0)
  const loanStarts = xs.reduce((t, x) => t + x.loanStarts, 0)
  const borrowerStarts = xs.reduce((t, x) => t + x.borrowerStarts, 0)
  const keys = ['0', '25', '50', '75', '100'] as const
  const byShare = Object.fromEntries(keys.map((k) => {
    const count = xs.reduce((t, x) => t + x.byShare[k], 0)
    return [k, { count, share: total ? count / total : 0 }]
  })) as LoansReport['byShare']
  return {
    total, perClub: xs.reduce((t, x) => t + x.perClub, 0) / xs.length,
    down, downShare: total ? down / total : null,
    loanStarts, borrowerStarts, loaneeStartShare: borrowerStarts ? loanStarts / borrowerStarts : null, byShare,
  }
}

export const toJson = (r: SeasonReport): string => `${JSON.stringify(r, null, 2)}\n`

const PCT_METRICS = new Set([
  'homeShare', 'drawShare', 'awayShare', 'nilShare', 'longInjuryShare', 'formationMaxShare', 'ratingHighShare',
  'conversion', 'onTargetShare', 'possessionSd', 'defenderGoalShare', 'ownGoalShare', 'woodworkInPlay',
  'oneOneShare', 'twoOneShare', 'sevenPlusShare', 'byThreeShare', 'byFiveShare', 'firstScorerWins', 'halfBehindDraws', 'changedLate',
  'clubTopShare', 'clubTopTwoShare', 'benchGoalShare', 'passCompletion', 'takeOnSuccess', 'loanYoungShare',
])
const POINT_METRICS = new Set(['homeGap', 'drawGap', 'awayGap'])   // differences of two shares, in percentage points
const DIGITS: Record<string, number> = {
  pointsSd: 2,
  strengthSd: 4, spearman: 3, goalsPerMatch: 2, ratingMean: 2, ratingSd: 2, goalsGap: 2, slope: 3,
  fouls: 2, firstYellows: 2, sendingsOff: 3, freeKicks: 2, penalties: 3, corners: 2, throwIns: 2, goalKicks: 2, offsides: 2, headedShots: 2,
  addedFirst: 2, addedSecond: 2, woodwork: 2, takeOnsPerMatch: 2,
}
function show(metric: string, x: number): string {
  if (PCT_METRICS.has(metric)) return `${(100 * x).toFixed(1)}%`
  if (POINT_METRICS.has(metric)) return `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)} pts`
  return x.toFixed(DIGITS[metric] ?? 1)
}
const pct = (x: number) => `${Math.round(100 * x)}%`

export function toMarkdown(r: SeasonReport): string {
  const source = r.world
    ? `Four-league world, season 1 of ${r.world.seeds} careers, seeds ${r.seed}…${r.seed! + r.world.seeds - 1}, the user's club the Mare Nostrum club with the most heritage (WM-114); the bands read the ${r.seasons} division-seasons of the 4 Liga Prima`
    : r.seed === null ? `${r.seasons} seasons read from a metrics file` : `${r.seasons} seasons, seeds ${r.seed}…${r.seed + r.seasons - 1}`
  const lines = [
    r.world ? '# Balance report: season mode, four-league world' : '# Balance report: season mode',
    '',
    `${source}; pack ${r.pack}. Each band is judged on the mean over the seasons; the WM-163, WM-167, WM-182, WM-183, WM-186, WM-197, WM-213 and WM-307 bands on every match and club-season pooled. A band that needs more seasons than this run holds is printed and not judged. The last three columns describe single seasons and decide nothing.`,
    '',
    '| band | value | limits | result | judged | seasons inside | lowest season | highest season |',
    '| --- | ---: | --- | --- | --- | ---: | ---: | ---: |',
    ...r.bands.map((b) => `| ${b.id}${b.label ? ` ${b.label}` : ''} | ${show(b.metric, b.value)} | ${show(b.metric, b.min)}–${show(b.metric, b.max)} | ${b.result} | ${b.judged ? 'yes' : `no, needs ${b.minSeasons} seasons`} | ${pct(b.seasonsInside)} | ${show(b.metric, b.lowest)} | ${show(b.metric, b.highest)} |`),
    '',
    `${r.bands.filter((b) => b.judged && b.result === 'PASS').length} of ${r.bands.filter((b) => b.judged).length} judged bands pass.`,
    '',
    ...loansTable(r.loans),
    '| formation chosen at matchday 1 | share of club-seasons |',
    '| --- | ---: |',
    ...Object.entries(r.formations).map(([f, x]) => `| ${f} | ${(100 * x).toFixed(1)}% |`),
    '',
    ...(r.goalMinutes ? [
      '| goal minutes | 1–15 | 16–30 | 31–45+ | 46–60 | 61–75 | 76–90+ |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
      `| share of goals | ${r.goalMinutes.map((x) => `${(100 * x).toFixed(1)}%`).join(' | ')} |`,
      `| Wyscout (WM-167) | ${WM167.quarterPct.map((x) => `${x.toFixed(1)}%`).join(' | ')} |`,
      '',
    ] : []),
    ...playTables(pooledChain(r.perSeason)),
    ...strengthTables(r.perSeason),
    ...(r.world ? worldTables(r.world) : []),
    ...(r.coachAttributes ? coachAttributeTable(r.coachAttributes) : []),
  ]
  return lines.join('\n')
}

// WM-277: the run's loans, printed and not judged.
function loansTable(x: LoansReport | undefined): string[] {
  if (!x) return []
  const p1 = (v: number) => `${(100 * v).toFixed(1)}%`
  const keys = ['0', '25', '50', '75', '100'] as const
  return [
    '| Loans (WM-277), printed and not judged | value |',
    '| --- | ---: |',
    `| loans in the run | ${x.total} |`,
    `| loans per club a season | ${x.perClub.toFixed(2)} |`,
    `| loans to a less popular club | ${x.down} (${x.downShare === null ? '–' : p1(x.downShare)}) |`,
    `| loanees' share of the borrowers' league starts | ${x.loaneeStartShare === null ? '–' : p1(x.loaneeStartShare)} (${x.loanStarts} of ${x.borrowerStarts}) |`,
    ...keys.map((k) => `| loans at ${k}% of the wage | ${x.byShare[k].count} (${p1(x.byShare[k].share)}) |`),
    '',
  ]
}

const LEAGUE_NAMES = ['Mare Nostrum', 'Oceanus', 'Septentrio', 'Novus Orbis']
const TIER_METRICS = ['strengthSd', 'goalsPerMatch', 'homeShare', 'drawShare', 'awayShare', 'nilShare', 'championPoints', 'lastPoints', 'spearman', 'formationMaxShare'] as const

// WORLD=1: WM-126's gap per league (mean, lowest, the seed of the lowest) and its gate, then each tier's means over its division-seasons.
function worldTables(w: WorldReport): string[] {
  const at = (l: number) => w.gaps.map((g) => g.leagues[l])
  const lowestSeed = (l: number) => w.gaps.reduce((a, g) => (g.leagues[l] < a.leagues[l] ? g : a)).seed
  const mean = (xs: readonly number[]) => xs.reduce((t, x) => t + x, 0) / xs.length
  return [
    '| WM-126, Liga Prima − Liga Secunda level at matchday 1 (log units, 4-4-2 auto-lineups) | mean over the seeds | lowest | seed of the lowest |',
    '| --- | ---: | ---: | --- |',
    ...LEAGUE_NAMES.map((name, l) => `| ${name} | ${mean(at(l)).toFixed(4)} | ${Math.min(...at(l)).toFixed(4)} | ${lowestSeed(l)} |`),
    '',
    `WM-126: ${w.gapResult}, the lowest gap of every league and seed is ${w.lowestGap.toFixed(4)} (PASS above 0).`,
    '',
    '| mean over the division-seasons | Liga Prima | Liga Secunda |',
    '| --- | ---: | ---: |',
    `| division-seasons | ${w.tiers[0].seasons} | ${w.tiers[1].seasons} |`,
    ...TIER_METRICS.map((m) => `| ${m} | ${show(m, w.tiers[0].means[m])} | ${show(m, w.tiers[1].means[m])} |`),
    '',
    '| cup band, every season pooled | value | limits | result | judged |',
    '| --- | ---: | --- | --- | --- |',
    ...w.cups.map((b) => `| ${b.id} ${b.label} | ${(100 * b.value).toFixed(1)}% | ${(100 * b.min).toFixed(0)}–${(100 * b.max).toFixed(0)}% | ${b.result} | ${b.judged ? 'yes' : 'no'} |`),
    '',
    '| Liga Secunda band, each Liga Secunda\'s mean over the seeds | value | Liga Secunda | limits | result | judged | lowest | highest |',
    '| --- | ---: | --- | --- | --- | --- | ---: | ---: |',
    ...w.secundaBands.map((b) => `| ${b.id} ${b.label} | ${show(b.metric, b.value)} | ${LEAGUE_NAMES[(b.division - 1) / 2]} | ${show(b.metric, b.min)}–${show(b.metric, b.max)} | ${b.result} | ${b.judged ? 'yes' : 'no'} | ${show(b.metric, b.lowest)} | ${show(b.metric, b.highest)} |`),
    '',
    `Cross-division league-cup ties: ${w.cupCounts.crossTies}, won by the Liga Secunda club: ${w.cupCounts.secundaWins}. Continental titles by league (${LEAGUE_NAMES.join(', ')}): Calix Victorum ${w.cupCounts.titles[0].join(', ')}; Calix Bellatorum ${w.cupCounts.titles[1].join(', ')}. Starts of the continental clubs' matchday-1 starters aged 24–29: ${w.cupCounts.primeStarts} of ${w.cupCounts.primeDates} club match dates.`,
    '',
    ...(w.coaches ? coachTable(w.coaches) : []),
  ]
}

// WM-231's rows over the AI club-seasons with a manager at matchday 1, pooled; the estimates in young starts or points.
function coachAttributeTable(rows: readonly CoachAttributeRow[]): string[] {
  const p1 = (x: number) => `${(100 * x).toFixed(1)}%`
  return [
    `| WM-231 band, the ${rows[0].clubSeasons} AI club-seasons with a manager at matchday 1 pooled | value | limits | estimate | standard error | result | judged |`,
    '| --- | ---: | --- | ---: | ---: | --- | --- |',
    ...rows.map((b) => (b.metric === 'coachOnShare'
      ? `| ${b.id} ${b.label} | ${p1(b.value)} | ${p1(b.min)}–${p1(b.max)} | ${p1(b.estimate)} | ${p1(b.se)} | ${b.result} | ${b.judged ? 'yes' : 'no'} |`
      : `| ${b.id} ${b.label} | ${b.value.toFixed(2)} | ≥ ${b.min} | ${b.estimate.toFixed(3)} | ${b.se.toFixed(3)} | ${b.result} | ${b.judged ? 'yes' : 'no'} |`)),
    '',
  ]
}

// the coach bands at New Career, each the figure over every seed that lies closest to an edge.
function coachTable(rows: readonly CoachRow[]): string[] {
  const shown = (x: number, metric: string) => (metric.includes('Free') ? `${(100 * x).toFixed(1)}%` : String(x))
  const limits = (b: CoachRow) => b.max === Infinity ? `≥ ${shown(b.min, b.metric)}` : b.min === b.max ? shown(b.min, b.metric) : `${shown(b.min, b.metric)}–${shown(b.max, b.metric)}`
  return [
    '| coach band at New Career, every seed | value | limits | result |',
    '| --- | ---: | --- | --- |',
    ...rows.map((b) => `| ${b.id} ${b.label} | ${shown(b.value, b.metric)} | ${limits(b)} | ${b.result} |`),
    '',
  ]
}

/**
 * Printed and not judged: where the ball goes after a contest won against WM-153's row and the share of passers under pressure
 * against WM-206's; the causes of a ball lost in play (C1) and out of play (C2) against WM-209's tables; balls lost and the switch.
 * the passes and take-ons of a match against Wyscout's (WM-212). After a move, the next clone of the side in control by the
 * mover's class against the classes Wyscout's passes reach (WM-211).
 */
function playTables(chain: ChainSums | null): string[] {
  if (!chain || !chain.matches) return []
  const N = (k: string) => chain.counts[k] ?? 0, LINES = ['DF', 'DM', 'MF', 'AM', 'FW'], sum = (xs: readonly number[]) => xs.reduce((t, x) => t + x, 0)
  const p1 = (x: number) => `${(100 * x).toFixed(1)}%`, cell = (x: number, y: number) => `${p1(x)} (${p1(y)})`
  const out = [
    '| a contest won, the next line: engine (WM-153\'s row) | back | same line | one line up | two lines or more up | passer under pressure: engine (WM-206) |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...LINES.map((name, k) => {
      const l = k + 1, c = [0, 1, 2, 3, 4, 5].map((nl) => N(`pass${l}-${nl}`)), t = sum(c), row = PRIORS.lineMove[l]
      const part = (xs: readonly number[], f: (nl: number) => boolean) => sum(xs.filter((_, nl) => f(nl)))
      const sh = (f: (nl: number) => boolean) => cell(part(c, f) / t, part(row, f))
      return `| ${name} | ${sh((nl) => nl < l)} | ${sh((nl) => nl === l)} | ${sh((nl) => nl === l + 1)} | ${sh((nl) => nl >= l + 2)} | ${cell(N(`pressed${l}`) / t, WM206.share[k])} |`
    }),
    '',
  ]
  for (const [kind, tab, title] of [['lost', WM209.inPlay, 'a ball lost in play (C1)'], ['out', WM209.out, 'a ball out of play off the side (C2)']] as const) {
    const causes = Object.keys(tab) as (keyof typeof tab)[], tot = LINES.map((_, k) => sum(causes.map((c) => N(`${kind}${k + 1}-${c}`))))
    const data = LINES.map((_, k) => sum(causes.map((c) => (tab as Record<string, readonly number[]>)[c][k])))
    out.push(`| ${title}: engine (Wyscout) | ${LINES.join(' | ')} |`, `| --- |${LINES.map(() => ' ---: ').join('|')}|`,
      ...causes.map((c) => `| ${c} | ${LINES.map((_, k) => cell(N(`${kind}${k + 1}-${c}`) / tot[k], (tab as Record<string, readonly number[]>)[c][k] / data[k])).join(' | ')} |`), '')
  }
  const lane = (k: number, kind: string) => {
    const c = N(`lane${kind}${k + 1}-c`), w = N(`lane${kind}${k + 1}-w`)
    return { c, w, total: c + w }
  }
  out.push('| a ball lost over the touchline (WM-174): engine | DF | DM | MF | AM | FW |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    `| throw-ins to the other side a match | ${LINES.map((_, k) => (lane(k, 'Out').total / chain.matches).toFixed(2)).join(' | ')} |`,
    `| at the rate of the line alone | ${LINES.map((_, k) => (WM174.t2[k] * WM174.scale / (1 - WM152.keep[k]) * lane(k, 'Lost').total / chain.matches).toFixed(2)).join(' | ')} |`,
    `| centre lane's share: engine (Wyscout) | ${LINES.map((_, k) => cell(lane(k, 'Out').c / lane(k, 'Out').total, WYSCOUT_CENTRE_LANE[k])).join(' | ')} |`,
    `| lost contests in the centre lane | ${LINES.map((_, k) => p1(lane(k, 'Lost').c / lane(k, 'Lost').total)).join(' | ')} |`, '')
  const all = (kind: string, tab: object) => sum(Object.keys(tab).flatMap((c) => LINES.map((_, k) => N(`${kind}${k + 1}-${c}`))))
  out.push('| Per match | engine | Wyscout |', '| --- | ---: | ---: |',
    `| balls lost in play | ${(all('lost', WM209.inPlay) / chain.matches).toFixed(1)} | 179.5 |`,
    `| balls out of play off the side with the ball | ${(all('out', WM209.out) / chain.matches).toFixed(1)} | 39.6 |`,
    `| from a wide lane, to the far wide lane (WM-154's row ${p1(WM154LANE)}) | ${p1(N('passSwitch') / N('passWide'))} | — |`, '')
  const perMatch = (k: string) => (N(k) / chain.matches).toFixed(1), share = (a: string, b: string) => p1(N(a) / N(b))
  out.push('| Per match, both sides (WM-212) | engine | Wyscout |', '| --- | ---: | ---: |',
    `| passes | ${perMatch('passes')} | 857.3 |`,
    `| passes completed | ${share('passesCompleted', 'passes')} | 82.8% |`,
    `| long passes, share of passes | ${share('longPasses', 'passes')} | ${p1(WM212.long)} |`,
    `| long passes completed | ${share('longPassesCompleted', 'longPasses')} | 55.9% |`,
    `| other passes completed | ${p1((N('passesCompleted') - N('longPassesCompleted')) / (N('passes') - N('longPasses')))} | 86.0% |`,
    `| take-ons | ${perMatch('takeOns')} | 27.5 |`,
    `| take-ons won | ${share('takeOnsWon', 'takeOns')} | 60.1% |`, '')
  const next = nextInControl(chain.counts), shown = (x: number) => (Number.isNaN(x) ? '—' : p1(x))
  out.push(`| after a move by: engine (Wyscout, WM-211) | moves | the mover again | ${PLAY_CLASSES.map((c) => `to ${c}`).join(' | ')} | to a defender |`,
    `| --- |${' ---: |'.repeat(PLAY_CLASSES.length + 3)}`,
    ...PLAY_CLASSES.map((c) => {
      const r = next[c], w = WYSCOUT_NEXT[c], both = (x: number, y: number) => `${shown(x)} (${p1(y / 100)})`
      return `| ${c} | ${r.moves} | ${shown(r.self)} | ${r.to.map((x, k) => both(x, w[k])).join(' | ')} | ${both(r.defender, w[5])} |`
    }), '')
  return out
}
const WM154LANE = PRIORS.laneMove[0][2]
const WYSCOUT_CENTRE_LANE = [0.256, 0.123, 0.158, 0.070, 0.035]   // Wyscout 2017-18 through the chain's lanes

// Wyscout's five leagues of 2017-18 by fifths of the 98 club-seasons cut by points a match, weakest first: possession share, passes per minute of possession (mean over club-seasons) and take-ons won (pooled).
const WYSCOUT_FIFTHS = { possession: [47.3, 46.9, 49.1, 51.5, 55.6], passRate: [8.4, 8.3, 8.5, 9.3, 10.2], takeOnsWon: [59.4, 59.1, 59.6, 60.1, 61.8] }

/**
 * WM-212, WM-221, printed and not judged: the club-seasons of every season pooled and cut into fifths, weakest first, by their WM-17
 * strength at matchday 1 and by their points a match, as `scripts/g29-measure.ts` cuts Wyscout's 98 club-seasons by points a match: possession,
 * passes per minute of possession (mean over the club-seasons of their mean over matches, ± 1.96 standard errors) and take-ons won (pooled),
 * against Wyscout's fifths. Then WM-152's team term at kick-off, the strength WM-221 reads: its sd over the side-matches and within a club-season,
 * the edges between the fifths of the club-seasons' mean terms, and its correlation with WM-17's strength.
 */
function strengthTables(seasons: readonly SeasonMetrics[]): string[] {
  if (!seasons.length || seasons.some((x) => !x.clubs)) return []
  const all = seasons.flatMap((x) => x.clubs!), mean = (xs: readonly number[]) => xs.reduce((t, x) => t + x, 0) / xs.length
  const sdOf = (xs: readonly number[]) => { const m = mean(xs); return Math.sqrt(xs.reduce((t, x) => t + (x - m) ** 2, 0) / (xs.length - 1)) }
  const fifths = (key: (c: ClubSeason) => number) => {
    const sorted = [...all].sort((a, b) => key(a) - key(b))
    return [0, 1, 2, 3, 4].map((q) => sorted.filter((_, i) => Math.min(4, Math.floor((i * 5) / sorted.length)) === q))
  }
  const p1 = (x: number) => `${(100 * x).toFixed(1)}%`
  const table = (title: string, key: (c: ClubSeason) => number, range: (c: ClubSeason) => string) => [
    `| ${title} | club-seasons | range | possession: engine (Wyscout) | passes per minute of possession: engine (Wyscout) | take-ons won: engine (Wyscout) |`,
    '| --- | ---: | --- | ---: | ---: | ---: |',
    ...fifths(key).map((T, q) => {
      const rates = T.map((c) => c.rateSum / c.matches), won = T.reduce((t, c) => t + c.takeOnsWon, 0), tried = T.reduce((t, c) => t + c.takeOns, 0)
      return `| ${q + 1} | ${T.length} | ${range(T[0])}–${range(T[T.length - 1])} | ${p1(mean(T.map((c) => c.held / (c.held + c.heldAgainst))))} (${WYSCOUT_FIFTHS.possession[q].toFixed(1)}%) | `
        + `${mean(rates).toFixed(2)} ± ${((1.96 * sdOf(rates)) / Math.sqrt(rates.length)).toFixed(2)} (${WYSCOUT_FIFTHS.passRate[q].toFixed(1)}) | ${p1(won / tried)} (${WYSCOUT_FIFTHS.takeOnsWon[q].toFixed(1)}%) |`
    }),
    '',
  ]
  const n = all.reduce((t, c) => t + c.matches, 0), sum = (f: (c: ClubSeason) => number) => all.reduce((t, c) => t + f(c), 0)
  const termMean = sum((c) => c.termSum) / n, sideSd = Math.sqrt(sum((c) => c.termSq) / n - termMean * termMean)
  const withinSd = Math.sqrt(sum((c) => c.termSq - (c.termSum * c.termSum) / c.matches) / n)
  const byTerm = fifths((c) => c.termSum / c.matches), edges = [1, 2, 3, 4].map((q) => (byTerm[q - 1].at(-1)!.termSum / byTerm[q - 1].at(-1)!.matches + byTerm[q][0].termSum / byTerm[q][0].matches) / 2)
  const xs = all.map((c) => c.strength), ys = all.map((c) => c.termSum / c.matches), mx = mean(xs), my = mean(ys)
  const r = xs.reduce((t, x, i) => t + (x - mx) * (ys[i] - my), 0) / Math.sqrt(xs.reduce((t, x) => t + (x - mx) ** 2, 0) * ys.reduce((t, y) => t + (y - my) ** 2, 0))
  return [
    ...table('fifth of the club-seasons by WM-17 strength at matchday 1 (Wyscout: by points a match)', (c) => c.strength, (c) => c.strength.toFixed(3)),
    ...table('fifth of the club-seasons by points a match', (c) => c.points / c.matches, (c) => (c.points / c.matches).toFixed(2)),
    '| WM-152\'s team term at kick-off, log units (WM-221) | value |', '| --- | ---: |',
    `| mean over the side-matches | ${termMean.toFixed(4)} |`, `| sd over the side-matches | ${sideSd.toFixed(4)} |`,
    `| sd within a club-season | ${withinSd.toFixed(4)} |`, `| sd of the club-seasons' means | ${sdOf(ys).toFixed(4)} |`,
    `| edges between the fifths of the club-seasons' means | ${edges.map((e) => e.toFixed(4)).join(', ')} |`,
    `| correlation of a club-season's mean with its WM-17 strength | ${r.toFixed(3)} |`, '',
  ]
}
// by passer class, the share (%) of accurate passes in open play in Wyscout's matches reaching GK, CB, FB, MF, FW and a defender
// (CB or FB), printed beside the engine's next clone in control.
const WYSCOUT_NEXT: Readonly<Record<(typeof PLAY_CLASSES)[number], readonly number[]>> = {
  GK: [0.0, 46.5, 17.7, 25.2, 10.6, 64.3], CB: [9.0, 23.5, 19.4, 38.4, 9.7, 42.9], FB: [4.0, 21.4, 4.0, 49.8, 20.8, 25.4],
  MF: [1.5, 20.6, 20.9, 39.2, 17.8, 41.5], FW: [0.5, 9.9, 19.6, 50.5, 19.4, 29.5],
}

// ── long mode ──────────────────────────────────────────────────────────────────────────────────────
export interface LongReport {
  mode: 'long'
  runs: number
  years: number
  seed: number
  pack: string
  judged: 'lifecycle' | 'all'
  pass: boolean
  bands: LongBandRow[]
  perSeason: Record<string, number>[]      // each season's mean over the runs; in the four-league world over its 4 Liga Prima
  tiers?: { tier: (typeof TIER_NAMES)[number]; perSeason: Record<string, number>[] }[]   // the four-league world: each tier's season means
  pooled: ReturnType<typeof pooledSummary>
  world?: true                             // the four-league world (WORLD=1)
  sackings?: { sackings: number; rollovers: number }   // the four-league world: the harness's club sacked at a rollover (WM-134)
}

export function longReport(opts: { facts: LongFacts; bands: readonly LongBand[]; judged: 'lifecycle' | 'all'; runs: number; years: number; seed: number; pack: string; world?: boolean }): LongReport {
  const bands = evaluateLong(opts.facts, opts.bands, opts.judged)
  return {
    mode: 'long', runs: opts.runs, years: opts.years, seed: opts.seed, pack: opts.pack, judged: opts.judged, pass: longPass(bands),
    bands, perSeason: seasonMeans(opts.facts, opts.world ? 0 : undefined), pooled: pooledSummary(opts.facts.pooled),
    ...(opts.world ? {
      world: true as const, tiers: ([0, 1] as const).map((t) => ({ tier: TIER_NAMES[t], perSeason: seasonMeans(opts.facts, t) })),
      sackings: { sackings: opts.facts.sackings ?? 0, rollovers: opts.runs * (opts.years - 1) },
    } : {}),
  }
}

export const longJson = (r: LongReport): string => `${JSON.stringify(r, null, 2)}\n`

const LONG_PCT = new Set([
  'talentTop3', 'homeShare', 'drawShare', 'awayShare', 'devSpread', 'veteranRatio', 'fatigueCost', 'coachDnaFreeMin', 'dnaFreePMin', 'dnaFreeDMin', 'dnaFreeMMin', 'dnaFreeFMin',
  'wageRevenue', 'aiShare', 'valueDev', 'worldAiShare', 'lowestGap', 'promotedRelegated', 'enteredLeaving', 'secundaTieShare', 'victorumTopLeague', 'bellatorumTopLeague', 'primeStartShare',
])
const LONG_DIGITS: Record<string, number> = {
  leagueStrength: 4, strengthSd: 4, goalsPerMatch: 2, repeatedNames: 0, repeatedCodes: 0, twoLiving: 0, shirtClashes: 0, shirtOutside: 0,
  coachesMin: 0, coachesMax: 0, benchlessMax: 0, retiredSd: 2,
  negativeRun: 0, debtRun: 0, revenueTop: 2, signings: 2, purchases: 2, valueCorr: 3, expiries: 2, freeAgents: 0, revenueRatio: 2, lowestGap: 4, promotedPlace: 1,
}
const showLong = (metric: string, x: number | null): string => {
  if (x === null || Number.isNaN(x)) return '—'
  if (LONG_PCT.has(metric)) return `${(100 * x).toFixed(1)}%`
  return x.toFixed(LONG_DIGITS[metric] ?? 1)
}
const limits = (b: LongBand) => b.min === -Infinity ? `≤ ${showLong(b.metric, b.max)}` : b.max === Infinity ? `≥ ${showLong(b.metric, b.min)}`
  : `${showLong(b.metric, b.min)}–${showLong(b.metric, b.max)}`

// The two per-season tables of long.md, one row per season; `tier` names the world's tier in the first column's head, and `world`
// adds WM-143's world AI-to-AI share and, on the Liga Prima, WM-142's revenue ratio.
function perSeasonTables(rows: readonly Record<string, number>[], tier: string, world: boolean): string[] {
  const eco = ['wageRevenue', 'revenueTop', 'signings', 'purchases', 'aiShare', 'expiries', 'freeAgents', 'popularitySd', 'valueCorr', 'valueDev']
  const extra = world ? ['worldAiShare', ...(rows.some((s) => s.revenueRatio !== undefined) ? ['revenueRatio'] : [])] : []
  const head: Record<string, string> = { worldAiShare: 'AI-to-AI purchases of the world', revenueRatio: 'median revenue / Liga Secunda median' }
  return [
    `| season${tier} | league strength | mean age | smallest squad | largest squad | top-3 share of top 50 | strength sd | goals per match | home | draw | away | champion points | 20th-place points |`,
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...rows.map((s) => `| ${s.season} | ${s.leagueStrength.toFixed(4)} | ${s.meanAge.toFixed(1)} | ${s.minSquad.toFixed(1)} | ${s.maxSquad.toFixed(1)} | ${pct(s.talentTop3)} | ${s.strengthSd.toFixed(4)} | ${s.goalsPerMatch.toFixed(2)} | ${(100 * s.homeShare).toFixed(1)}% | ${(100 * s.drawShare).toFixed(1)}% | ${(100 * s.awayShare).toFixed(1)}% | ${s.championPoints.toFixed(1)} | ${s.lastPoints.toFixed(1)} |`),
    '',
    `| season${tier} | wages / revenue | richest revenue / median | signings per club | purchases per club | AI-to-AI purchases | expiries per club | free agents at the summer window | popularity sd | corr(ln M, ln V*) | median \\|M / V* − 1\\| |${extra.map((m) => ` ${head[m]} |`).join('')}`,
    `| ---: |${' ---: |'.repeat(eco.length + extra.length)}`,
    ...rows.map((s) => `| ${s.season} | ${[...eco, ...extra].map((m) => showLong(m, s[m])).join(' | ')} |`),
    '',
  ]
}

export function longMarkdown(r: LongReport): string {
  const judgedNote = r.judged === 'lifecycle' ? 'Only the lifecycle bands are judged; the market bands are printed.' : 'Every band is judged.'
  const P = r.pooled
  return [
    r.world ? '# Balance report: long mode, four-league world' : '# Balance report: long mode',
    '',
    `${r.runs} runs × ${r.years} seasons, seeds ${r.seed}…${r.seed + r.runs - 1}${r.world ? ', the four-league world: a band of a tier reads its 4 divisions of every run, a band of the world every club; WM-126 the lowest season mean of a league\'s gap, WM-139 the promotions and entries of every season pooled, WM-140 and WM-141 every season\'s cups' : ''}; pack ${r.pack}. A season band holds when every season's mean over the runs lies inside it; its value is the season mean closest to an edge or furthest past it. WM-118 and WM-122 read the seasons from season 2. WM-77, WM-81 and WM-82 read the facts pooled over every run, and WM-119's run below Cr 0 is the longest of any club in any run. ${judgedNote} The last three columns describe single run-seasons and decide nothing.`,
    '',
    '| band | value | limits | result | judged | worst season | run-seasons inside | lowest run-season | highest run-season |',
    '| --- | ---: | --- | --- | --- | ---: | ---: | ---: | ---: |',
    ...r.bands.map((b) => `| ${b.id} ${b.label.replaceAll('|', '\\|')} | ${showLong(b.metric, b.value)} | ${limits(b)} | ${b.result} | ${b.judged ? 'yes' : 'no'} | ${b.worstSeason ?? '—'} | ${b.runSeasonsInside === null ? '—' : pct(b.runSeasonsInside)} | ${showLong(b.metric, b.lowest)} | ${showLong(b.metric, b.highest)} |`),
    '',
    `${r.bands.filter((b) => b.judged && b.result === 'PASS').length} of ${r.bands.filter((b) => b.judged).length} judged bands pass.`,
    '',
    ...(r.tiers ? r.tiers.flatMap((t) => perSeasonTables(t.perSeason, ` (${t.tier})`, true)) : perSeasonTables(r.perSeason, '', false)),
    '| pooled facts | value |',
    '| --- | ---: |',
    `| outfield clones at 23 starting ≥ 60% at 18–22: clones, mean share above the base curve | ${P.developmentRegular.clones}, ${(100 * P.developmentRegular.meanShare).toFixed(1)}% |`,
    `| outfield clones at 23 starting ≤ 15% at 18–22: clones, mean share above the base curve | ${P.developmentRare.clones}, ${(100 * P.developmentRare.meanShare).toFixed(1)}% |`,
    `| start share of matchday-1 starters aged 24–29 / aged 33 or more | ${(100 * P.startShare.prime).toFixed(1)}% / ${(100 * P.startShare.old).toFixed(1)}% |`,
    `| matchday-1 starters aged 34: clones, body load, recovery rate | ${P.age34.clones}, ${P.age34.load.toFixed(3)}, ${P.age34.recovery.toFixed(3)} |`,
    `| their condition multiplier per start, rotated / starting every matchday | ${P.age34.rotated.toFixed(4)} / ${P.age34.always.toFixed(4)} |`,
    `| clones created; living at the end; retired with a record (WM-150) | ${P.clones.created}; ${P.clones.living}; ${P.clones.retired} |`,
    `| eligible squads counted after each window; those where two clones share a first name | ${P.firstNames.squads}; ${P.firstNames.shared} (${(100 * P.firstNames.shared / P.firstNames.squads).toFixed(1)}%) |`,
    `| eligible squads after each window outside WM-41's 22–30; the smallest and the largest | ${P.squadSizes.outside}; ${P.squadSizes.min}–${P.squadSizes.max} |`,
    ...(r.sackings ? [`| rollovers at which the harness's club left the world and it took the first offer (WM-134) | ${r.sackings.sackings} of ${r.sackings.rollovers} |`] : []),
    ...(P.coaches ? [`| coaches retired over the rollovers; the count the coach table expects at their ages (WM-223) | ${P.coaches.retired}; ${P.coaches.expected.toFixed(1)} |`] : []),
    ...(P.moves ? [`| promoted clubs and entering clubs counted in their first season (WM-139); seasons of cups (WM-140, WM-141) | ${P.moves.promoted}; ${P.moves.entered}; ${P.moves.cupSeasons} |`] : []),
    '',
  ].join('\n')
}
