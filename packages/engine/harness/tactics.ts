// The balance harness's tactics mode (WM-164; runtime-design §9.16): on each seed the fixture's career is played to matchday 1
// as the slider mode plays it, then its season. At every league match each side's lineup is placed against the other's by the
// coach's score, the goal difference of the chain's stationary ball on the engine's values of that match (WM-152, WM-154, WM-155,
// WM-232), and the match is played again from its own context with the placed lineup, then with each other formation the club can
// field. A match is a function of its context, its streams keyed by season, fixture and minute, so a replay is a paired comparison.
// A club-season's figure is its league points with the placed lineups less its points as played; a formation's, its points in that
// formation less its points as played. The seeds play in worker threads; the report does not depend on their order.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'

import { TACTICS_BANDS, type Band } from './bands.ts'
import { answer, apply } from './metrics.ts'
import { defaultWorkers, toMatchday1 } from './sliders.ts'
import * as C from '../src/chain.ts'
import {
  FIRST_CUP, FORMATION_IDS, PRIORS, WM151, WM152, WM154, WM155, WM232,
  buildPackIndex, formationLineup, nextStep, openSession, playMatch,
  type ClubId, type Derived, type Lineup, type PackIndex, type RuntimePack, type World,
} from '../src/index.ts'

/** One club-season: its league matches, the placement's points and the formations' points against the matches as played. */
export interface TacticsUnit {
  seed: number; clubId: ClubId
  games: number                        // league matches
  placement: number                    // points with the placed lineups less points as played, over the season
  moved: number                        // clones the placement moved, over the season
  changed: number                      // matches whose result the placement changed
  forms: Record<string, number>        // each other formation: points in it less points as played, over the matches it was fielded in
  formGames: Record<string, number>    // the matches each other formation could be fielded in
}

// ── the coach's score: the chain's stationary ball ─────────────────────────────────────────────────────────────────
const GKZ = WM151.zones, FRONT = GKZ - WM154.front, ACTIONS = 270
const ZONE_SLOT = Array.from({ length: GKZ }, (_, z) => `${['L', 'C', 'R'][z % 3]}${['DF', 'DM', 'MF', 'AM', 'FW'][Math.floor(z / 3)]}`)
const SHOT = ZONE_SLOT.map((s) => (WM155.chance as Record<string, number>)[s] ?? 0)
const CONV = ZONE_SLOT.map((s) => (WM155.c as Record<string, number>)[s] ?? 0)
const KEEP = [0, ...WM152.keep.map((p) => Math.log(p / (1 - p)))]
const sig = (x: number) => 1 / (1 + Math.exp(-x))

/**
 * The goal difference `home` expects against `away` over a match: the chain's 270 actions as a Markov chain on the zones of the
 * ball and the goalkeeper state of each side, with WM-152's contest (the pair and team terms and WM-232's matchup term), WM-154's
 * lean and `beat`, and WM-155's chances and goals; no live factor, home advantage or score term.
 */
export function coachScore(d: Derived, means: C.ChainMeans, home: Lineup, away: Lineup): number {
  const { sides: V, E, adv, gain } = C.kickOffSides(d, means, home, away)
  const N = 2 * (GKZ + 1), T = new Float64Array(N * N), goal = new Float64Array(N)
  for (let s = 0; s < 2; s++) {
    const S = V[s], O = V[1 - s], Ez = E[s], self = s * (GKZ + 1), other = (1 - s) * (GKZ + 1)
    const keep = new Float64Array(GKZ), beat = Float64Array.from(adv[s])
    for (let z = 0; z < GKZ; z++) {
      const matchup = z >= FRONT ? WM232.size * (gain[s] - gain[1 - s]) : 0
      keep[z] = sig(KEEP[C.ZLINE[z]] + WM152.gradient * (WM152.pair * adv[s][z] + WM152.team * (S.to - O.tr) + matchup))
    }
    let front = 0
    for (let z = FRONT; z < GKZ; z++) front += beat[z] / (GKZ - FRONT)
    for (let z = FRONT; z < GKZ; z++) beat[z] -= front
    for (let z = 0; z <= GKZ; z++) {
      const row = (self + z) * N, lm = z === GKZ ? PRIORS.lineMove[0] : C.moveRow(z), am = PRIORS.laneMove[C.ZLANE[z]]
      const p = z === GKZ ? 1 : keep[z], chance = z === GKZ ? 0 : Math.min(1, SHOT[z])
      T[row + self + GKZ] += p * (1 - chance) * lm[0]
      for (let nl = 1; nl <= 5; nl++) {
        const y = (nl - 1) * 3, t = am[0] * Ez[y] + am[1] * Ez[y + 1] + am[2] * Ez[y + 2]
        for (let k = 0; k < 3; k++) T[row + self + y + k] += (p * (1 - chance) * lm[nl] * am[k] * Ez[y + k]) / t
      }
      T[row + other + GKZ] += p * chance
      if (z === GKZ) continue
      goal[self + z] = (s ? -1 : 1) * p * chance * sig(CONV[z] + (S.fin - O.gk) + WM155.beat * beat[z])
      const lane = C.ZLANE[C.FACE[z]]
      PRIORS.lostLine[C.ZLINE[z]].forEach((q, nl) => { T[row + other + (nl === 0 ? GKZ : (nl - 1) * 3 + lane)] += (1 - p) * q })
    }
  }
  let pi = new Float64Array(N).fill(1 / N)
  for (let it = 0; it < 24; it++) {
    const nx = new Float64Array(N)
    for (let i = 0; i < N; i++) { const x = pi[i]; if (x) for (let j = 0; j < N; j++) nx[j] += x * T[i * N + j] }
    pi = nx
  }
  let g = 0
  for (let i = 0; i < N; i++) g += pi[i] * goal[i]
  return g * ACTIONS
}

/** The coach's placement of `own` against `opp`: up to 8 rounds of the best swap of two outfield clones of one role by `coachScore`. */
export function placeLineup(world: World, d: Derived, means: C.ChainMeans, own: Lineup, opp: Lineup): Lineup {
  const st = [...own.starters], cur: Lineup = { ...own, starters: st }, role = st.map((id) => world.clones[id].role)
  let best = coachScore(d, means, cur, opp)
  for (let round = 0; round < 8; round++) {
    let bi = -1, bj = -1
    for (let i = 1; i < st.length; i++) {
      for (let j = i + 1; j < st.length; j++) {
        if (role[i] !== role[j]) continue
        ;[st[i], st[j]] = [st[j], st[i]]
        const sc = coachScore(d, means, cur, opp)
        if (sc > best + 1e-6) { best = sc; bi = i; bj = j }
        ;[st[i], st[j]] = [st[j], st[i]]
      }
    }
    if (bi < 0) break
    ;[st[bi], st[bj]] = [st[bj], st[bi]]; [role[bi], role[bj]] = [role[bj], role[bi]]
  }
  return cur
}

const points = (own: number, opp: number) => (own > opp ? 3 : own === opp ? 1 : 0)

/** The fixture's season on `seed` from matchday 1, each league match replayed with each side's placed lineup and other formations. */
export function tacticsSeason(pack: PackIndex, seed: number): TacticsUnit[] {
  const s = openSession(pack, structuredClone(toMatchday1(pack, String(seed))))
  const by = new Map<ClubId, TacticsUnit>()
  const unit = (clubId: ClubId) => {
    let u = by.get(clubId)
    if (!u) by.set(clubId, (u = { seed, clubId, games: 0, placement: 0, moved: 0, changed: 0, forms: {}, formGames: {} }))
    return u
  }
  s.harness = {
    userAi: true,
    observer: (m) => {
      const ctx = m.ctx
      if (ctx.competition >= FIRST_CUP) return
      const goals = [m.sides[0].goals, m.sides[1].goals]
      for (const side of [0, 1] as const) {
        const key = side === 0 ? 'home' : 'away', own = ctx[key], opp = ctx[side === 0 ? 'away' : 'home']
        const clubId = side === 0 ? ctx.fixture.homeId : ctx.fixture.awayId, u = unit(clubId), base = points(goals[side], goals[1 - side])
        const replay = (lineup: Lineup) => {
          const r = playMatch({ ...ctx, observer: undefined, reference: undefined, [key]: { ...own, lineup } })
          return side === 0 ? points(r.homeGoals, r.awayGoals) - base : points(r.awayGoals, r.homeGoals) - base
        }
        u.games++
        const placed = placeLineup(ctx.world, ctx.derived, ctx.means, own.lineup, opp.lineup)
        const moved = placed.starters.filter((id, i) => id !== own.lineup.starters[i]).length
        u.moved += moved
        if (moved) { const dp = replay(placed); u.placement += dp; if (dp) u.changed++ }
        for (const f of FORMATION_IDS) {
          if (f === own.lineup.formation) continue
          const l = formationLineup(ctx.world, ctx.derived, clubId, f, { rotation: true, competition: ctx.competition })
          if (!l || l.starters.length < 11) continue
          u.forms[f] = (u.forms[f] ?? 0) + replay(l); u.formGames[f] = (u.formGames[f] ?? 0) + 1
        }
      }
    },
  }
  while (s.world.phase.kind === 'matchday' || s.world.phase.kind === 'winter-window') {
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') break
    apply(s, 'stop' in step ? answer(s) : step)
  }
  return [...by.values()].sort((a, b) => a.clubId - b.clubId)
}

interface WorkerInput { tactics: true; runtime: RuntimePack; fingerprint: string }

// A worker: rebuilds the pack index, plays each seed it is sent and posts its club-seasons back.
if (!isMainThread && (workerData as WorkerInput | null)?.tactics) {
  const input = workerData as WorkerInput, pack = buildPackIndex(input.runtime, input.fingerprint)
  parentPort!.on('message', (seed: number | null) => {
    if (seed === null) { parentPort!.close(); return }
    parentPort!.postMessage(tacticsSeason(pack, seed))
  })
}

/** `seasons` seeds `seed`…`seed + seasons − 1` over `workers` threads; club-seasons by seed, then club id. */
export async function runTactics(opts: { pack: PackIndex; seasons: number; seed: number; workers?: number; onSeed?: (done: number, total: number) => void }): Promise<TacticsUnit[]> {
  const seeds = Array.from({ length: opts.seasons }, (_, i) => opts.seed + i), units: TacticsUnit[] = []
  const threads = Math.max(1, Math.min(opts.workers ?? defaultWorkers(), seeds.length))
  let next = 0, done = 0
  await Promise.all(Array.from({ length: threads }, () => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { tactics: true, runtime: opts.pack.pack, fingerprint: opts.pack.fingerprint } satisfies WorkerInput })
    const send = () => w.postMessage(next < seeds.length ? seeds[next++] : null)
    w.on('message', (us: TacticsUnit[]) => { units.push(...us); opts.onSeed?.(++done, seeds.length); send() })
    w.on('error', reject)
    w.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`a tactics worker exited with code ${code}`))))
    send()
  })))
  return units.sort((a, b) => a.seed - b.seed || a.clubId - b.clubId)
}

// ── the report ───────────────────────────────────────────────────────────────────────────────────────────────────────
export interface TacticsRow extends Band { formation?: string; figure: number; se?: number; result: 'PASS' | 'FAIL'; judged: boolean }
export interface TacticsReport {
  mode: 'tactics'
  seasons: number
  seed: number
  pack: string
  units: number          // club-seasons
  moved: number          // clones the placement moves a match
  changed: number        // share of the league matches whose result the placement changed
  bestGain: number       // each club-season's best formation's points a season over the one played, mean over club-seasons, 0 where it is the best
  bestMean: { formation: string; change: number }   // the other formation with the largest mean change a season against the one played
  pass: boolean
  rows: TacticsRow[]     // WM-164's gain; each formation's best-choice share, the one played first; each other formation's mean change (printed)
  perUnit: TacticsUnit[]
}

/** A club-season's change a season in each other formation it could field, scaled from the matches it was fielded in to the season. */
const formChanges = (u: TacticsUnit): Record<string, number> =>
  Object.fromEntries(Object.keys(u.formGames).filter((f) => u.formGames[f] > 0).map((f) => [f, (u.forms[f] * u.games) / u.formGames[f]]))

/** WM-164 on the club-seasons: the placement's mean gain a season, each formation's best-choice share (ties split), each one's mean change. */
export function tacticsReport(opts: { units: readonly TacticsUnit[]; seasons: number; seed: number; pack: string }): TacticsReport {
  const { units } = opts, n = units.length
  if (n === 0) throw new Error('the tactics report needs at least one club-season')
  const [gainBand, shareBand] = TACTICS_BANDS
  const mean = units.reduce((t, u) => t + u.placement, 0) / n
  const sd = n > 1 ? Math.sqrt(units.reduce((t, u) => t + (u.placement - mean) ** 2, 0) / (n - 1)) : 0
  const forms = [...new Set(units.flatMap((u) => Object.keys(formChanges(u))))].sort()
  const share: Record<string, number> = Object.fromEntries(['played', ...forms].map((f) => [f, 0]))
  let bestGain = 0
  for (const u of units) {
    const vals: Record<string, number> = { played: 0, ...formChanges(u) }, top = Math.max(...Object.values(vals))
    const best = Object.keys(vals).filter((f) => vals[f] === top)
    for (const f of best) share[f] += 1 / best.length
    bestGain += top
  }
  for (const f of Object.keys(share)) share[f] /= n
  bestGain /= n
  const judge = (x: number, b: Band) => (x >= b.min && x <= b.max ? 'PASS' : 'FAIL') as 'PASS' | 'FAIL'
  const rows: TacticsRow[] = [
    { ...gainBand, figure: mean, se: sd / Math.sqrt(n), result: judge(mean, gainBand), judged: true },
    ...['played', ...forms].map((f) => ({ ...shareBand, formation: f, figure: share[f], result: judge(share[f], shareBand), judged: true })),
    ...forms.map((f) => {
      const xs = units.map(formChanges).filter((c) => f in c).map((c) => c[f])
      return { id: 'WM-164', label: 'mean change in points a season against the formation played', metric: 'change', min: -Infinity, max: Infinity, formation: f, figure: xs.reduce((t, x) => t + x, 0) / xs.length, result: 'PASS' as const, judged: false }
    }),
  ]
  const games = units.reduce((t, u) => t + u.games, 0)
  const bestMean = rows.filter((r) => r.metric === 'change').reduce((b, r) => (r.figure > b.change ? { formation: r.formation!, change: r.figure } : b), { formation: '', change: -Infinity })
  return {
    mode: 'tactics', seasons: opts.seasons, seed: opts.seed, pack: opts.pack, units: n,
    moved: units.reduce((t, u) => t + u.moved, 0) / games, changed: units.reduce((t, u) => t + u.changed, 0) / games, bestGain, bestMean,
    pass: rows.every((r) => !r.judged || r.result === 'PASS'), rows, perUnit: [...units],
  }
}

export const tacticsJson = (r: TacticsReport): string => `${JSON.stringify(r, (_, v) => (v === Infinity ? 'Infinity' : v === -Infinity ? '-Infinity' : v), 2)}\n`

const signed = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(2)}`

export function tacticsMarkdown(r: TacticsReport): string {
  const g = r.rows.find((x) => x.metric === 'gain')!, shares = r.rows.filter((x) => x.metric === 'bestShare')
  const change = (f: string) => r.rows.find((x) => x.metric === 'change' && x.formation === f)
  return [
    '# Balance report: tactics mode',
    '',
    `${r.seasons} seed${r.seasons === 1 ? '' : 's'} (${r.seed}…${r.seed + r.seasons - 1}) × ${r.units / r.seasons} clubs, ${r.units} club-seasons; pack ${r.pack}. At every league match each side's lineup is placed against the other's by the coach's score (the chain's stationary ball) and the match is played again with it, then with each other formation the club can field. WM-164: placing clones gains ${g.min}–${g.max} points a season, and no formation, the one played included, is the best for more than ${(100 * shares[0].max).toFixed(0)}% of club-seasons (ties split).`,
    '',
    '| WM-164 | figure | band | result |',
    '| --- | ---: | ---: | --- |',
    `| points a season gained by placing clones | ${g.figure.toFixed(2)} ± ${(g.se ?? 0).toFixed(2)} | ${g.min}–${g.max} | ${g.result} |`,
    '',
    `The placement moves ${r.moved.toFixed(2)} clones a match and changes the result of ${(100 * r.changed).toFixed(1)}% of the league matches.`,
    '',
    '| formation | best choice for | result | mean change a season against the one played |',
    '| --- | ---: | --- | ---: |',
    ...shares.map((x) => `| ${x.formation === 'played' ? 'the one played' : x.formation} | ${(100 * x.figure).toFixed(1)}% | ${x.result} | ${x.formation === 'played' ? '—' : signed(change(x.formation!)!.figure)} |`),
    '',
    `On the mean over club-seasons the best other formation is ${r.bestMean.formation || '—'}, at ${signed(r.bestMean.change)} points a season against the one played; each club-season's best formation gains ${r.bestGain.toFixed(2)} points a season over the one played (0 where the one played is the best), a figure that also holds the season's luck of the replays.`,
    '',
    `${r.rows.filter((x) => x.judged && x.result === 'PASS').length} of ${r.rows.filter((x) => x.judged).length} judged rows pass.`,
    '',
  ].join('\n')
}
