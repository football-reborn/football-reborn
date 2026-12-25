// The balance harness's slider mode (WM-58; runtime-design §9.16, WM-300): on each seed the career is played to matchday 1 with the
// WM-114 policy, then every club in turn plays the season from there once at neutral sliders and once for each slider and
// value 1, 2, 4, 5 with the other sliders at 3, while every other club keeps its AI sliders (WM-57). The club's points per
// game against its own neutral season on the same seed is the value's change for that club-season; a value's figure is the
// mean change over every club-season, and a club-season's best choice is the value with the largest change, neutral when
// none gains, ties split equally. The club-seasons play in worker threads; the report does not depend on their order.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'

import { SLIDER_BANDS, type Band } from './bands.ts'
import { answer, apply, harnessCareer } from './metrics.ts'
import { defaultWorkers } from './threads.ts'
import {
  NEUTRAL_TACTICS, buildPackIndex, nextStep, openSession, schedule,
  type ClubId, type PackIndex, type RuntimePack, type SliderLevel, type Tactics, type World,
} from '../src/index.ts'

/** The six sliders: the five of WM-53, passing style with them (WM-207), and mentality (WM-300) the sixth, held for the match by the fixed tactics (WM-301); the values each is measured at against neutral. */
export const SLIDER_NAMES = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality'] as const satisfies readonly (keyof Tactics)[]
export type SliderName = (typeof SLIDER_NAMES)[number]
export const SLIDER_VALUES = [1, 2, 4, 5] as const satisfies readonly SliderLevel[]
/** Each setting a club plays beside neutral: `${slider} ${value}`, the other sliders at 3. */
export const SETTINGS: readonly { key: string; slider: SliderName; value: SliderLevel }[] =
  SLIDER_NAMES.flatMap((slider) => SLIDER_VALUES.map((value) => ({ key: `${slider} ${value}`, slider, value })))

/** One club-season: the club's points per game at neutral and each setting's change from it. */
export interface SliderUnit { seed: number; clubId: ClubId; neutral: number; deltas: Record<string, number> }

/** The career on `seed` with the WM-114 policy, the user's club under the whole AI rule, played to the kick-off of matchday 1. */
export function toMatchday1(pack: PackIndex, seed: string): World {
  const s = harnessCareer(pack, seed)
  s.harness = { userAi: true }
  for (;;) {
    const p = s.world.phase
    if (p.kind === 'matchday' && p.next === 1) return s.world
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') throw new Error(`seed ${seed}: the season ended before matchday 1`)
    apply(s, 'stop' in step ? answer(s) : step)
  }
}

/** The season from `world` (matchday 1, left untouched) to its last matchday, `clubId` on `tactics` in every match: its league points per game. */
export function sliderSeason(pack: PackIndex, world: World, clubId: ClubId, tactics: Tactics): number {
  const s = openSession(pack, structuredClone(world))
  s.harness = { userAi: true, tactics: { clubId, tactics } }
  while (s.world.phase.kind === 'matchday' || s.world.phase.kind === 'winter-window') {
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') break
    apply(s, 'stop' in step ? answer(s) : step)
  }
  const st = s.world.seasonState.divisions[0]
  let points = 0, games = 0
  for (const f of schedule(st.positions)) {
    const r = st.results[f.index]
    if (!r || (f.homeId !== clubId && f.awayId !== clubId)) continue
    const own = f.homeId === clubId ? r.homeGoals : r.awayGoals, opp = f.homeId === clubId ? r.awayGoals : r.homeGoals
    points += own > opp ? 3 : own === opp ? 1 : 0
    games++
  }
  if (games === 0) throw new Error(`club ${clubId} played no league match`)
  return points / games
}

/** One club-season of the slider mode on the matchday-1 world of `seed`. */
export function sliderUnit(pack: PackIndex, world: World, seed: number, clubId: ClubId): SliderUnit {
  const neutral = sliderSeason(pack, world, clubId, NEUTRAL_TACTICS)
  const deltas: Record<string, number> = {}
  for (const x of SETTINGS) deltas[x.key] = sliderSeason(pack, world, clubId, { ...NEUTRAL_TACTICS, [x.slider]: x.value }) - neutral
  return { seed, clubId, neutral, deltas }
}

interface Job { seed: number; clubId: ClubId }
interface WorkerInput { sliders: true; runtime: RuntimePack; fingerprint: string }

// A worker: rebuilds the pack index, plays each job it is sent and posts its unit back; it keeps the last matchday-1 world.
if (!isMainThread && (workerData as WorkerInput | null)?.sliders) {
  const input = workerData as WorkerInput, pack = buildPackIndex(input.runtime, input.fingerprint)
  let held: { seed: number; world: World } | null = null
  parentPort!.on('message', (job: Job | null) => {
    if (job === null) { parentPort!.close(); return }
    if (held?.seed !== job.seed) held = { seed: job.seed, world: toMatchday1(pack, String(job.seed)) }
    parentPort!.postMessage(sliderUnit(pack, held.world, job.seed, job.clubId))
  })
}

// The default worker count (up to 4, leaving two cores free) is every balance mode's.
export { defaultWorkers }

/** `seasons` seeds `seed`…`seed + seasons − 1`, every league club of each in turn, over `workers` threads; units by seed, then club id. */
export async function runSliders(opts: { pack: PackIndex; seasons: number; seed: number; workers?: number; onUnit?: (done: number, total: number) => void }): Promise<SliderUnit[]> {
  const clubs = [...opts.pack.league.clubIds].sort((a, b) => a - b)
  const jobs: Job[] = Array.from({ length: opts.seasons }, (_, i) => clubs.map((clubId) => ({ seed: opts.seed + i, clubId }))).flat()
  const units: SliderUnit[] = []
  const threads = Math.max(1, Math.min(opts.workers ?? defaultWorkers(), jobs.length))
  let next = 0
  await Promise.all(Array.from({ length: threads }, () => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { sliders: true, runtime: opts.pack.pack, fingerprint: opts.pack.fingerprint } satisfies WorkerInput })
    const send = () => w.postMessage(next < jobs.length ? jobs[next++] : null)
    w.on('message', (u: SliderUnit) => { units.push(u); opts.onUnit?.(units.length, jobs.length); send() })
    w.on('error', reject)
    w.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`a slider worker exited with code ${code}`))))
    send()
  })))
  return units.sort((a, b) => a.seed - b.seed || a.clubId - b.clubId)
}

// ── the report ───────────────────────────────────────────────────────────────────────────────────
export interface SliderRow extends Band { slider: SliderName; value: SliderLevel | 3; figure: number; result: 'PASS' | 'FAIL'; judged: boolean }
export interface SliderReport {
  mode: 'sliders'
  seasons: number
  seed: number
  pack: string
  units: number           // club-seasons
  pass: boolean
  rows: SliderRow[]       // per slider: each value's mean change and best-choice share, then neutral's share (printed)
  perUnit: SliderUnit[]
}

/** Each club-season's best value per slider: the values of the largest change, neutral (change 0) among them, each counted 1/n. */
export function bestShares(units: readonly SliderUnit[]): Record<string, number> {
  const share: Record<string, number> = {}
  for (const slider of SLIDER_NAMES) {
    for (const v of [...SLIDER_VALUES, 3]) share[`${slider} ${v}`] = 0
    for (const u of units) {
      const change = (v: number) => (v === 3 ? 0 : u.deltas[`${slider} ${v}`])
      const top = Math.max(...[...SLIDER_VALUES, 3].map(change)), best = [...SLIDER_VALUES, 3].filter((v) => change(v) === top)
      for (const v of best) share[`${slider} ${v}`] += 1 / best.length
    }
  }
  for (const key of Object.keys(share)) share[key] /= units.length
  return share
}

/** WM-58 on the club-seasons: each value's mean change in points per game, each value's best-choice share, neutral's share printed. */
export function sliderReport(opts: { units: readonly SliderUnit[]; seasons: number; seed: number; pack: string }): SliderReport {
  const { units } = opts
  if (units.length === 0) throw new Error('the slider report needs at least one club-season')
  const shares = bestShares(units), [mean, best] = SLIDER_BANDS
  const rows: SliderRow[] = SLIDER_NAMES.flatMap((slider) => [
    ...SLIDER_VALUES.flatMap((value) => {
      const change = units.reduce((t, u) => t + u.deltas[`${slider} ${value}`], 0) / units.length, share = shares[`${slider} ${value}`]
      return [
        { ...mean, slider, value, figure: change, result: change >= mean.min && change <= mean.max ? 'PASS' : 'FAIL', judged: true },
        { ...best, slider, value, figure: share, result: share >= best.min && share <= best.max ? 'PASS' : 'FAIL', judged: true },
      ] satisfies SliderRow[]
    }),
    { ...best, slider, value: 3, figure: shares[`${slider} 3`], result: 'PASS', judged: false },
  ])
  return { mode: 'sliders', seasons: opts.seasons, seed: opts.seed, pack: opts.pack, units: units.length, pass: rows.every((r) => !r.judged || r.result === 'PASS'), rows, perUnit: [...units] }
}

export const slidersJson = (r: SliderReport): string => `${JSON.stringify(r, null, 2)}\n`

const LABEL: Record<SliderName, string> = { tempo: 'tempo', width: 'width', pressing: 'pressing', lineHeight: 'line height', passingStyle: 'passing style', mentality: 'mentality' }
const show = (r: SliderRow) => (r.metric === 'ppgChange' ? `${r.figure >= 0 ? '+' : '−'}${Math.abs(r.figure).toFixed(3)}` : `${(100 * r.figure).toFixed(1)}%`)
const limits = (r: SliderRow) => (r.metric === 'ppgChange' ? `−${r.max.toFixed(2)}…+${r.max.toFixed(2)}` : `≤ ${(100 * r.max).toFixed(0)}%`)

export function slidersMarkdown(r: SliderReport): string {
  const row = (slider: SliderName, v: number) => {
    const m = r.rows.find((x) => x.slider === slider && x.value === v && x.metric === 'ppgChange'), b = r.rows.find((x) => x.slider === slider && x.value === v && x.metric === 'bestShare')!
    return m
      ? `| ${LABEL[slider]} | ${v} | ${show(m)} | ${m.result} | ${show(b)} | ${b.result} |`
      : `| ${LABEL[slider]} | 3 (neutral) | — | — | ${show(b)} | printed |`
  }
  return [
    '# Balance report: slider mode',
    '',
    `${r.seasons} seed${r.seasons === 1 ? '' : 's'} (${r.seed}…${r.seed + r.seasons - 1}) × ${r.units / r.seasons} clubs, ${r.units} club-seasons; pack ${r.pack}. Each club plays the season from matchday 1 at neutral sliders and once for each slider and value with the other sliders at 3, every other club on its AI sliders; a value's change is the club's points per game against its neutral season on the same seed. WM-58: each mean change within ${limits(r.rows[0])} points per game, and no value the best choice for more than ${(100 * r.rows[1].max).toFixed(0)}% of club-seasons (neutral when no value gains, ties split).`,
    '',
    '| slider | value | mean change, points per game | result | best choice for | result |',
    '| --- | ---: | ---: | --- | ---: | --- |',
    ...SLIDER_NAMES.flatMap((slider) => [...SLIDER_VALUES, 3].map((v) => row(slider, v))),
    '',
    `${r.rows.filter((x) => x.judged && x.result === 'PASS').length} of ${r.rows.filter((x) => x.judged).length} judged rows pass.`,
    '',
  ].join('\n')
}
