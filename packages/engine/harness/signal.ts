// The balance harness's signal mode (WM-165, WM-166; runtime-design §6.3, §9.16): on each seed the fixture's career is played
// to matchday 1 as the tactics mode plays it, then its season. Every league match is played again from its own context to the end of
// minute 60 and forked (forkMatch). For each side, WM-165 reads whether its lowest-rated outfield starter on the pitch is on a bad day;
// WM-166 replaces that clone in one copy, and a random outfield starter in another, with an equal clone (same attributes, form 0, the
// condition it had at kick-off, a day ε of its own) and plays each copy and the untouched one to the end. A copy draws as the match
// draws until it differs, so each change is a paired comparison. The seeds play in worker threads; the report does not depend on their order.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'

import { SIGNAL_BANDS, type Band } from './bands.ts'
import { answer, apply } from './metrics.ts'
import { defaultWorkers, toMatchday1 } from './sliders.ts'
import * as C from '../src/chain.ts'
import {
  FIRST_CUP, WM68, WM165, WM166, buildPackIndex, halfRating, matchKey, nextStep, openSession, stream,
  type MatchClone, type PackIndex, type RuntimePack,
} from '../src/index.ts'

/** One seed's sides of league matches at minute 60. */
export interface SignalUnit {
  seed: number
  sides: number          // sides with an outfield starter on the pitch at minute 60
  lowBad: number         // sides whose lowest-rated outfield starter is on a bad day
  starters: number       // outfield starters on the pitch at minute 60
  anyBad: number         // of them, on a bad day
  gain: number           // points of the side with its lowest-rated outfield starter replaced, less as played, summed
  randomGain: number     // the same for a random outfield starter
}

const points = (own: number, opp: number) => (own > opp ? 3 : own === opp ? 1 : 0)
const bad = (m: C.MatchState, a: MatchClone) => a.eps < WM165.bad * C.daySpread(m.ctx.world.clones[a.id])

/** A copy of `m` whose clone `a` (by its place on the pitch) is replaced by an equal clone, played to the end; the side's points. */
function replaced(m: C.MatchState, s: 0 | 1, i: number, k: number): number {
  const f = C.forkMatch(m), a = f.sides[s].xi[i]!, c = f.ctx.world.clones[a.id]
  const eps = C.daySpread(c) * stream(f.ctx.seed, 'signal', f.ctx.season, matchKey(f.ctx.competition, f.ctx.fixture.index), s, k).normal()
  a.day += eps - a.eps - c.form   // form 0 and an ε of its own; the big-game and adaptation terms stay
  a.eps = eps; a.rating = WM68.base; a.onAt = f.elapsed   // the condition clock starts again from the kick-off's condition (WM-159)
  C.advanceMatch(f, 90)
  return points(f.sides[s].goals, f.sides[1 - s].goals)
}

/** The fixture's season on `seed` from matchday 1, every league match forked at minute 60. */
export function signalSeason(pack: PackIndex, seed: number): SignalUnit {
  const s = openSession(pack, structuredClone(toMatchday1(pack, String(seed))))
  const u: SignalUnit = { seed, sides: 0, lowBad: 0, starters: 0, anyBad: 0, gain: 0, randomGain: 0 }
  s.harness = {
    userAi: true,
    observer: (done) => {
      const ctx = done.ctx
      if (ctx.competition >= FIRST_CUP) return
      const m = C.openMatch({ ...ctx, observer: undefined, reference: undefined })
      C.advanceMatch(m, WM166.minute)
      const base = C.forkMatch(m)
      C.advanceMatch(base, 90)
      for (const side of [0, 1] as const) {
        const S = m.sides[side], out = S.xi.flatMap((a, i) => (a && a.starter && a.slot !== 'GK' ? [{ a, i }] : []))
        if (!out.length) continue
        const low = out.reduce((b, x) => (halfRating(x.a.rating) < halfRating(b.a.rating) || (halfRating(x.a.rating) === halfRating(b.a.rating) && x.a.rating < b.a.rating) ? x : b))
        const pick = out[stream(ctx.seed, 'signal-pick', ctx.season, matchKey(ctx.competition, ctx.fixture.index), side).int(0, out.length - 1)]
        const was = points(base.sides[side].goals, base.sides[1 - side].goals)
        u.sides++; if (bad(m, low.a)) u.lowBad++
        u.starters += out.length; u.anyBad += out.filter((x) => bad(m, x.a)).length
        u.gain += replaced(m, side, low.i, 0) - was
        u.randomGain += replaced(m, side, pick.i, 1) - was
      }
    },
  }
  while (s.world.phase.kind === 'matchday' || s.world.phase.kind === 'winter-window') {
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') break
    apply(s, 'stop' in step ? answer(s) : step)
  }
  return u
}

interface WorkerInput { signal: true; runtime: RuntimePack; fingerprint: string }

if (!isMainThread && (workerData as WorkerInput | null)?.signal) {
  const input = workerData as WorkerInput, pack = buildPackIndex(input.runtime, input.fingerprint)
  parentPort!.on('message', (seed: number | null) => {
    if (seed === null) { parentPort!.close(); return }
    parentPort!.postMessage(signalSeason(pack, seed))
  })
}

/** `seasons` seeds `seed`…`seed + seasons − 1` over `workers` threads, by seed. */
export async function runSignal(opts: { pack: PackIndex; seasons: number; seed: number; workers?: number; onSeed?: (done: number, total: number) => void }): Promise<SignalUnit[]> {
  const seeds = Array.from({ length: opts.seasons }, (_, i) => opts.seed + i), units: SignalUnit[] = []
  const threads = Math.max(1, Math.min(opts.workers ?? defaultWorkers(), seeds.length))
  let next = 0, done = 0
  await Promise.all(Array.from({ length: threads }, () => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { signal: true, runtime: opts.pack.pack, fingerprint: opts.pack.fingerprint } satisfies WorkerInput })
    const send = () => w.postMessage(next < seeds.length ? seeds[next++] : null)
    w.on('message', (x: SignalUnit) => { units.push(x); opts.onSeed?.(++done, seeds.length); send() })
    w.on('error', reject)
    w.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`a signal worker exited with code ${code}`))))
    send()
  })))
  return units.sort((a, b) => a.seed - b.seed)
}

// ── the report ───────────────────────────────────────────────────────────────────────────────────────────────────────
export interface SignalRow extends Band { figure: number; result: 'PASS' | 'FAIL'; judged: boolean }
export interface SignalReport { mode: 'signal'; seasons: number; seed: number; pack: string; sides: number; pass: boolean; rows: SignalRow[]; perSeed: SignalUnit[] }

/** WM-165 and WM-166 on the seeds' sides: the bad-day share of the lowest-rated starter and the gain of replacing it, beside a random starter's. */
export function signalReport(opts: { units: readonly SignalUnit[]; seasons: number; seed: number; pack: string }): SignalReport {
  const t = (k: keyof SignalUnit) => opts.units.reduce((x, u) => x + u[k], 0)
  const sides = t('sides')
  if (!sides) throw new Error('the signal report needs at least one side at minute 60')
  const metrics: Record<string, number> = {
    lowBad: t('lowBad') / sides, anyBad: t('anyBad') / t('starters'), gain: t('gain') / sides, randomGain: t('randomGain') / sides,
  }
  metrics.gainOverRandom = metrics.gain - metrics.randomGain
  const judge = (x: number, b: Band) => (x >= b.min && x <= b.max ? 'PASS' : 'FAIL') as 'PASS' | 'FAIL'
  const rows: SignalRow[] = SIGNAL_BANDS.map((b) => ({ ...b, figure: metrics[b.metric], result: judge(metrics[b.metric], b), judged: b.min > -Infinity || b.max < Infinity }))
  return { mode: 'signal', seasons: opts.seasons, seed: opts.seed, pack: opts.pack, sides, pass: rows.every((r) => !r.judged || r.result === 'PASS'), rows, perSeed: [...opts.units] }
}

export const signalJson = (r: SignalReport): string => `${JSON.stringify(r, (_, v) => (v === Infinity ? 'Infinity' : v === -Infinity ? '-Infinity' : v), 2)}\n`

export function signalMarkdown(r: SignalReport): string {
  const fmt = (x: SignalRow) => (x.metric.endsWith('Bad') ? `${(100 * x.figure).toFixed(1)}%` : x.figure.toFixed(3))
  const band = (x: SignalRow) => (!x.judged ? '—' : x.metric.endsWith('Bad') ? `${(100 * x.min).toFixed(0)}–${(100 * x.max).toFixed(0)}%` : x.max === Infinity ? `> ${x.min}` : `${x.min}–${x.max}`)
  return [
    '# Balance report: signal mode',
    '',
    `${r.seasons} seed${r.seasons === 1 ? '' : 's'} (${r.seed}…${r.seed + r.seasons - 1}), ${r.sides} sides of league matches at minute ${WM166.minute}; pack ${r.pack}. Each match is forked at minute ${WM166.minute}; one copy replaces the side's lowest-rated outfield starter, another a random outfield starter, with an equal clone (same attributes, form 0, the condition at kick-off), and each plays to the end beside the untouched copy.`,
    '',
    '| band | figure | band | result |',
    '| --- | ---: | ---: | --- |',
    ...r.rows.map((x) => `| ${x.id} ${x.label} | ${fmt(x)} | ${band(x)} | ${x.judged ? x.result : 'printed'} |`),
    '',
    `${r.rows.filter((x) => x.judged && x.result === 'PASS').length} of ${r.rows.filter((x) => x.judged).length} judged rows pass.`,
    '',
  ].join('\n')
}
