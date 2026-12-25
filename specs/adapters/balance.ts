// Executes specs/balance.tsv against packages/engine/harness and bin/balance.ts. Band limits come from
// constants.ts through the band table; the hand-built season's expected figures are worked out by hand
// below, never read back from the harness.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { main } from '../../packages/engine/bin/balance.ts'
import { BOARD_LONG_BANDS, LONG_BANDS, SEASON_BANDS, WORLD_LONG_BANDS, WORLD_LONG_TABLE, evaluate, inside, type LongBand } from '../../packages/engine/harness/bands.ts'
import {
  auditFirstNames, evaluateLong, longPass, noIdentityFacts, playCareer, pooledSummary, type IdentityFacts, type LongBandRow, type LongFacts, type LongPooled, type LongSeason,
} from '../../packages/engine/harness/long.ts'
import {
  PLAY_CLASSES, RESULT_METRICS, answer, apply, harnessCareer, harnessUserClub, meanMetrics, nextInControl, playSeason, scalarMetrics, seasonMetrics, type ChainMatch, type ChainSums, type ClubSeason, type ResultFigures,
  type CoachFacts, type ManagedClubSeason, type SeasonFacts, type SeasonMetrics, type WorldSeason,
} from '../../packages/engine/harness/metrics.ts'
import { longJson, longMarkdown, longReport, seasonReport, toMarkdown } from '../../packages/engine/harness/report.ts'
import {
  SETTINGS, SLIDER_NAMES, SLIDER_VALUES, sliderReport, sliderSeason, slidersJson, slidersMarkdown, toMatchday1, type SliderUnit,
} from '../../packages/engine/harness/sliders.ts'
import {
  WM17, WM39, WM50, WM59, WM60, WM62, WM63, WM65, WM66, WM76, WM115, WM116, WM138, WM142, WM143, WM117, WM118, WM119, WM120, WM121, WM122, WM163, WM167, WM182, WM183, WM186, WM197, WM200, WM201, WM202, WM213, WM231, WM235, WM307,
  NEUTRAL_TACTICS, WM58, aiTactics, fitSet, managersOf, nextStep, openSession, schedule, worldHash, type Tactics,
  applyCommand, buildPackIndex, careerWorld, createWorld, freeAgents, fundamentalValue, matchdayLineups, offence, resistance, revenueK, teamPhases, type CloneId, type ClubId, type Session,
} from '../../packages/engine/src/index.ts'
import type { RuntimePack } from '../../packages/contract/src/index.ts'
import { syntheticRuntimePack } from '../../packages/engine/test/synthetic-pack.ts'
import * as K from '../../packages/engine/src/constants.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const BIN = path.join(ROOT, 'packages/engine/bin/balance.ts')
const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} vs ${b}`)
const made: string[] = []
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bal-')); made.push(d); return d }
// The rows run inside the conformance process, which has no after hook; every folder goes when it ends.
process.on('exit', () => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }) })

// The WM-117…WM-122 fields of BAL-006's hand-built long seasons, which it does not judge (BAL-007 does).
const ECONOMY = {
  wageRevenue: 0.67, revenueTop: 1.0, signings: 6.5, purchases: 4, aiShare: 0.875, popularitySd: 44.6, valueCorr: 0.975, valueDev: 0.09, expiries: 2.25, freeAgents: 100,
} as const

// The rows of the report, as WM-n plus the metric's label.
const LISTED = [
  'WM-17', 'WM-59', 'WM-60 home', 'WM-60 draw', 'WM-60 away', 'WM-61', 'WM-62', 'WM-63', 'WM-64',
  'WM-65 lost', 'WM-65 injuries', 'WM-65 long', 'WM-66', 'WM-76 mean', 'WM-76 sd', 'WM-76 ≥ 8.0',
  'WM-163 goals per match, chain − WM-25', 'WM-163 home wins, chain − WM-27', 'WM-163 draws, chain − WM-27', 'WM-163 away wins, chain − WM-27',
  'WM-163 slope of club points on expected points',
  'WM-167 shots per match', 'WM-167 conversion', 'WM-167 shots on target', 'WM-167 possession sd over matches',
  'WM-167 largest gap of a quarter hour\'s goal share to Wyscout, points',
  'WM-182 defenders\' share of goals', 'WM-182 own goals\' share of goals',
  'WM-183 fouls per match', 'WM-183 first yellow cards per match', 'WM-183 sendings-off per match', 'WM-183 free kicks per match',
  'WM-183 penalties per match', 'WM-183 corners per match', 'WM-183 throw-ins per match', 'WM-183 goal kicks per match',
  'WM-183 offsides per match', 'WM-183 headed shots per match', 'WM-183 added minutes, first half', 'WM-183 added minutes, second half',
  'WM-186 woodwork per match', 'WM-197 woodwork back in play',
  'WM-213 passes per match', 'WM-213 passes completed', 'WM-213 take-ons per match', 'WM-213 take-ons won',
  'WM-307 shots from breaks per match', 'WM-307 goals from breaks per match', 'WM-307 breaks\' conversion over all shots\' conversion',
  'WM-307 one-on-ones per match', 'WM-307 one-on-ones scored', 'WM-307 goalkeepers gone round per match',
  'WM-200 0-0', 'WM-200 1-1', 'WM-200 2-1', 'WM-200 seven goals or more', 'WM-200 won by three or more',
  'WM-201 won by five or more', 'WM-201 the first scorer wins', 'WM-201 the side behind at half-time draws', 'WM-201 the result changed after 80\'',
  'WM-201 points\' sd over the clubs', 'WM-201 the champion\'s points',
  'WM-202 hat-tricks every 380 matches', 'WM-202 the league\'s top scorer, goals', 'WM-202 a club\'s top scorer, share of its goals',
  'WM-202 a club\'s top two scorers, share of its goals', 'WM-202 goals by clones off the bench',
]

// 100 matches on the centre of every chain band: goals equal WM-25's, results WM-27's, goal minutes Wyscout's, slope 1, passes and take-ons WM-213's.
const passingChain = (): ChainSums => ({
  matches: 100, goals: 280, lambda: 280, home: 44, draw: 25, away: 31, expH: 44, expD: 25, expA: 31,
  shots: 2550, onTarget: 918, possSum: 50, possSq: 100 * (0.25 + 0.075 ** 2), goalBins: WM167.quarterPct.map((x) => 2.8 * x),
  counts: {
    goalsD: 2.8 * WM182.defendersPct, goalsOwn: 2.8 * WM182.ownPct,
    fouls: 100 * WM183.counts.fouls, yellows: 100 * WM183.counts.firstYellows, secondYellows: 50 * WM183.counts.sendingsOff,
    reds: 50 * WM183.counts.sendingsOff, freeKicks: 100 * WM183.counts.freeKicks, penalties: 100 * WM183.counts.penalties, corners: 100 * WM183.counts.corners,
    throwIns: 100 * WM183.counts.throwIns, goalKicks: 100 * WM183.counts.goalKicks, offsides: 100 * WM183.counts.offsides, headers: 100 * WM183.counts.headedShots,
    woodwork: 50 * (WM186.perMatch.min + WM186.perMatch.max),
    reboundsIn: 50 * (WM186.perMatch.min + WM186.perMatch.max) * (WM197.inPlay.min + WM197.inPlay.max) / 2,
    passes: 100 * WM213.passes, passesCompleted: WM213.passes * WM213.completed, takeOns: 100 * WM213.takeOns, takeOnsWon: WM213.takeOns * WM213.won,
    breakShots: 120, breakOneOnOneShots: 25, breakGoals: 22, oneOnOnes: 130, oneOnOneGoals: 30, rounds: 21,
  },
  added: [100 * WM183.added[0], 100 * WM183.added[1]], fit: { n: 3, x: 150, y: 150, xx: 7700, xy: 7700 },
})

// A season whose every metric sits at the middle of its band; `n` shifts it slightly so the seasons differ.
function passingSeason(n: number): SeasonMetrics {
  const mid = (metric: string) => {
    const b = SEASON_BANDS.find((x) => x.metric === metric)!
    return (Math.max(b.min, 0) + b.max) / 2 + (n % 3) * 1e-4
  }
  return {
    seed: String(n), goalsPerMatch: mid('goalsPerMatch'), homeShare: 0.44, drawShare: 0.25, awayShare: 0.31,
    nilShare: mid('nilShare'), championPoints: mid('championPoints'), lastPoints: mid('lastPoints'), spearman: mid('spearman'),
    strengthSd: mid('strengthSd'), injuriesPerClub: mid('injuriesPerClub'), lostPerClub: mid('lostPerClub'),
    longInjuryShare: mid('longInjuryShare'), ratingMean: mid('ratingMean'), ratingSd: mid('ratingSd'),
    ratingHighShare: mid('ratingHighShare'), formationShares: { '4-4-2': 0.35, '4-3-3': 0.35, '3-5-2': 0.3 },
    results: Object.fromEntries(RESULT_METRICS.map((k) => [k, mid(k)])) as ResultFigures, chain: passingChain(),
  }
}

// Pooled four-league facts that pass every run band of the world's long table (BAL-020, BAL-022, BAL-023).
function worldPooled(world: Partial<NonNullable<LongPooled['world']>> = {}): LongPooled {
  const coach: CoachFacts = { coaches: 200, benchless: 0, tierGap: 0.5, freeGap: 0, minAge: 35, maxAge: 70, coachDnaFree: 0.5, dnaFree: { P: 0.2, D: 0.3, M: 0.4, F: 0.5 } }
  return {
    negativeRun: 10, debtRun: 0, valueTop: [60, 90], development: { regular: [0.05, 0.07], rare: [-0.04] }, workload: { prime: [0.8, 0.9], old: [0.6, 0.6] },
    fatigue: [{ load: 1.4, recovery: 0.34, rotated: 0.99 }, { load: 1.6, recovery: 0.30, rotated: 0.97 }], identity: [noIdentityFacts()],
    world: {
      md1: [coach], draws: [coach.dnaFree], retired: 36, expected: 36,
      gaps: [{ season: 1, gaps: [0.1, 0.1, 0.1, 0.1] }], promoted: [18, 12, 15], entered: [10],
      cups: [{ crossTies: 40, secundaWins: 10, titleLeagues: [0, 1], primeStarts: 80, primeDates: 100 }, { crossTies: 40, secundaWins: 10, titleLeagues: [1, 2], primeStarts: 80, primeDates: 100 }],
      boards: [{ season: 1, clubs: [80, 80], inSeason: [32, 48], review: [2, 3], firstHalf: 44, lastThird: 56, bottom: [12, 12], bottomSacked: [8, 10], tenure: [1.5] }],
      ...world,
    },
  }
}

// Four hand-built chain matches of clubs 1–4 (BAL-013); the figures they give are worked out by hand in the row.
const handMatch = (
  homeId: number, awayId: number, homeGoals: number, awayGoals: number, chain: ChainMatch,
): SeasonFacts['matches'][number] => ({ homeId: homeId as ClubId, awayId: awayId as ClubId, homeGoals, awayGoals, chain })
function handSeason(shots = 1): SeasonFacts {
  return {
    seed: 'hand',
    matches: [
      handMatch(1, 2, 2, 1, { lambda: [1.5, 1.0], odds: [0.5, 0.3, 0.2], shots: 20 * shots, onTarget: 8, possession: 0.6, goalMinutes: [10, 45, 80],
        counts: { fouls: 20, yellows: 3, reds: 1, goalsD: 1, freeKicks: 25, penalties: 1, corners: 10, throwIns: 20, goalKicks: 15, offsides: 4, headers: 3, woodwork: 1, reboundsIn: 1 }, added: [1, 4] }),
      handMatch(3, 4, 0, 0, { lambda: [1.2, 1.2], odds: [0.4, 0.3, 0.3], shots: 24 * shots, onTarget: 6, possession: 0.5, goalMinutes: [],
        counts: { fouls: 30, yellows: 5, secondYellows: 1, freeKicks: 32, corners: 8, throwIns: 30, goalKicks: 18, offsides: 3, headers: 4 }, added: [2, 3] }),
      handMatch(2, 3, 1, 3, { lambda: [1.0, 1.4], odds: [0.3, 0.3, 0.4], shots: 26 * shots, onTarget: 10, possession: 0.4, goalMinutes: [16, 46, 90, 61],
        counts: { fouls: 25, yellows: 4, goalsOwn: 1, goalsD: 1, freeKicks: 28, corners: 12, throwIns: 25, goalKicks: 16, offsides: 5, headers: 4, woodwork: 2, reboundsIn: 1 }, added: [1, 4] }),
      handMatch(4, 1, 1, 1, { lambda: [1.1, 1.3], odds: [0.35, 0.3, 0.35], shots: 22 * shots, onTarget: 8, possession: 0.5, goalMinutes: [31, 76],
        counts: { fouls: 28, yellows: 4, freeKicks: 30, penalties: 1, corners: 10, throwIns: 25, goalKicks: 17, offsides: 4, headers: 3 }, added: [1, 3] }),
    ],
    ratings: [6], injuries: [1],
    strength: { 1: 0.1, 2: -0.1, 3: 0.05, 4: -0.05 } as Record<ClubId, number>,
    formations: { 1: '4-4-2', 2: '4-4-2', 3: '4-3-3', 4: '3-5-2' } as SeasonFacts['formations'],
  }
}
const passing = () => Array.from({ length: 20 }, (_, n) => passingSeason(n))
function writeMetrics(seasons: SeasonMetrics[]): string {
  const file = path.join(tmp(), 'metrics.json')
  fs.writeFileSync(file, JSON.stringify({ perSeason: seasons }))
  return file
}

export const rows: RowExecutors = {
  'BAL-001'() {
    assert.ok(SEASON_BANDS.length > 0)
    for (const band of SEASON_BANDS) {
      const limits = [band.min, band.max].filter(Number.isFinite)
      for (const v of limits) assert.equal(evaluate({ [band.metric]: v }, [band])[0].pass, true, `${band.id} ${band.metric} at ${v}`)
      if (Number.isFinite(band.min)) assert.equal(evaluate({ [band.metric]: band.min - 1e-9 }, [band])[0].pass, false, `${band.id} below`)
      if (Number.isFinite(band.max)) assert.equal(evaluate({ [band.metric]: band.max + 1e-9 }, [band])[0].pass, false, `${band.id} above`)
    }
  },

  async 'BAL-002'() {
    const out = tmp()
    assert.equal(await main(['--metrics', writeMetrics(passing()), '--out', out]), 0)
    const json = JSON.parse(fs.readFileSync(path.join(out, 'latest.json'), 'utf8'))
    const md = fs.readFileSync(path.join(out, 'latest.md'), 'utf8')
    assert.deepEqual(json.bands.map((b: { id: string; label: string }) => `${b.id}${b.label ? ` ${b.label}` : ''}`), LISTED)
    for (const b of json.bands) {
      for (const k of ['value', 'min', 'max', 'seasonsInside', 'lowest', 'highest']) assert.equal(typeof b[k], 'number', `${b.id} ${k}`)
      assert.equal(b.result, 'PASS')
      assert.equal(b.seasonsInside, 1)
      const row = md.split('\n').find((l) => l.startsWith(`| ${b.id}${b.label ? ` ${b.label}` : ''} |`))
      assert.ok(row, `${b.id} ${b.label} missing from latest.md`)
      assert.match(row, /\| PASS \|/)
      assert.match(row, /100% \|/)
    }
  },

  'BAL-003'() {
    const out = tmp()
    const run = (file: string) => spawnSync(process.execPath, [BIN, '--metrics', file, '--out', out], { encoding: 'utf8' })
    const good = run(writeMetrics(passing()))
    assert.equal(good.status, 0, good.stderr)
    for (const f of ['latest.json', 'latest.md']) assert.ok(fs.existsSync(path.join(out, f)), f)
    fs.rmSync(path.join(out, 'latest.json'))
    const bad = run(writeMetrics(passing().map((s) => ({ ...s, lastPoints: 40 }))))
    assert.equal(bad.status, 1, bad.stderr)
    assert.match(bad.stdout + bad.stderr, /FAIL WM-63/)
    assert.ok(fs.existsSync(path.join(out, 'latest.json')))
    fs.rmSync(path.join(out, 'latest.json'))
    const nil = run(writeMetrics(passing().map((s) => ({ ...s, nilShare: 0.11 }))))
    assert.equal(nil.status, 0, nil.stderr)
    assert.match(nil.stdout, /FAIL WM-61: .*\[printed, not judged\]/)
    assert.match(nil.stdout, /FAIL WM-200 0-0: .*\[printed, not judged\]/)
    assert.ok(fs.existsSync(path.join(out, 'latest.json')))
  },

  'BAL-004'() {
    // Clubs 1–4; 12 matches, each pair twice with venues swapped.
    const scores: [number, number, number, number][] = [
      [1, 2, 2, 0], [3, 4, 1, 1], [1, 3, 0, 0], [2, 4, 3, 1], [1, 4, 1, 2], [2, 3, 0, 1],
      [2, 1, 1, 1], [4, 3, 0, 0], [3, 1, 2, 2], [4, 2, 0, 2], [4, 1, 0, 1], [3, 2, 1, 0],
    ]
    const facts: SeasonFacts = {
      seed: 'hand',
      matches: scores.map(([h, a, hg, ag]) => ({ homeId: h as ClubId, awayId: a as ClubId, homeGoals: hg, awayGoals: ag })),
      ratings: [6, 7, 8, 5.5, 8.5, 6],
      injuries: [1, 5, 2, 9, 3],
      strength: { 1: 0.10, 2: -0.02, 3: 0.05, 4: -0.13 } as Record<ClubId, number>,
      formations: { 1: '4-4-2', 2: '4-3-3', 3: '4-4-2', 4: '3-5-2' } as SeasonFacts['formations'],
    }
    const m = seasonMetrics(facts)
    // Points: club 1 W D L D D W = 9, club 2 L W L D W L = 7, club 3 D D W D D W = 10, club 4 D L W D L L = 5.
    // Goals 22 in 12 matches; home wins 3 (2-0, 3-1, 1-0), away wins 4, draws 5, two 0-0.
    close(m.goalsPerMatch, 22 / 12, 'goals per match')
    close(m.homeShare, 3 / 12, 'home'); close(m.drawShare, 5 / 12, 'draw'); close(m.awayShare, 4 / 12, 'away')
    close(m.nilShare, 2 / 12, '0-0')
    assert.equal(m.championPoints, 10); assert.equal(m.lastPoints, 5)
    // Strength ranks (low to high) 4, 2, 3, 1; points ranks 4, 2, 1, 3: d² = 1 + 1 → 1 − 6 × 2 / (4 × 15).
    close(m.spearman, 0.8, 'spearman')
    close(m.strengthSd, Math.sqrt((0.01 + 0.0004 + 0.0025 + 0.0169) / 4), 'strength sd')
    close(m.injuriesPerClub, 5 / 4, 'injuries'); close(m.lostPerClub, 20 / 4, 'lost'); close(m.longInjuryShare, 2 / 5, 'long')
    close(m.ratingMean, 41 / 6, 'rating mean')
    close(m.ratingSd, Math.sqrt(22 / 3 / 6), 'rating sd')   // Σ(x − mean)² = 287.5 − 6 × (41/6)² = 22/3
    close(m.ratingHighShare, 2 / 6, 'ratings ≥ 8.0')
    assert.deepEqual(m.formationShares, { '4-4-2': 0.5, '4-3-3': 0.25, '3-5-2': 0.25 })
  },

  async 'BAL-005'() {
    const dir = tmp()
    const packFile = path.join(dir, 'synthetic-runtime-pack.json')
    fs.writeFileSync(packFile, JSON.stringify(syntheticRuntimePack()))
    const [a, b] = [path.join(dir, 'a'), path.join(dir, 'b')]
    for (const out of [a, b]) await main(['--pack', packFile, '--seasons', '1', '--seed', '7', '--out', out])
    for (const f of ['latest.json', 'latest.md']) {
      assert.equal(fs.readFileSync(path.join(a, f), 'utf8'), fs.readFileSync(path.join(b, f), 'utf8'), f)
    }
    assert.equal(JSON.parse(fs.readFileSync(path.join(a, 'latest.json'), 'utf8')).perSeason.length, 1)
  },

  'BAL-006'() {
    // 2 runs × 3 seasons; every figure mid-band except season 2's mean age over the runs (22.5) and run 1's goals in season 3.
    const mid = (metric: string) => { const b = LONG_BANDS.find((x) => x.metric === metric)!; return (b.min + b.max) / 2 }
    const season = (run: number, n: number, over: Partial<LongSeason> = {}): LongSeason => ({
      run, season: n, leagueStrength: 0, meanAge: 25, minSquad: 24, maxSquad: 28, talentTop3: mid('talentTop3'), strengthSd: mid('strengthSd'),
      goalsPerMatch: mid('goalsPerMatch'), homeShare: 0.44, drawShare: 0.25, awayShare: 0.31, championPoints: 88, lastPoints: 22, ...ECONOMY, ...over,
    })
    const seasons = [
      season(1, 1), season(1, 2, { meanAge: 22.0 }), season(1, 3, { goalsPerMatch: 3.9 }),
      season(2, 1), season(2, 2, { meanAge: 23.0 }), season(2, 3),
    ]
    const pooled: LongPooled = {
      negativeRun: 0, debtRun: 0, valueTop: [60, 90],
      development: { regular: [0.05, 0.07], rare: [-0.04] },
      workload: { prime: [0.8, 0.9], old: [0.6, 0.6] },
      fatigue: [{ load: 1.4, recovery: 0.34, rotated: 0.99 }, { load: 1.6, recovery: 0.30, rotated: 0.97 }],
      identity: [],
    }
    const facts: LongFacts = { seasons, pooled }
    const rows = evaluateLong(facts, LONG_BANDS, 'lifecycle')
    const row = (id: string, label: string) => rows.find((r) => r.id === id && r.label === label)!
    const age = row('WM-67', 'mean age')
    close(age.value, 22.5, 'worst season mean age'); assert.equal(age.worstSeason, 2); assert.equal(age.result, 'FAIL'); assert.equal(age.judged, true)
    close(age.runSeasonsInside!, 5 / 6, 'run-seasons inside')
    // Development spread: mean(0.05, 0.07) − (−0.04) = 0.10. Workload: 0.6 / 0.85.
    close(row('WM-77', 'development spread').value, 0.10, 'development spread')
    close(row('WM-81', 'veteran workload').value, 0.6 / 0.85, 'veteran workload')
    // Fatigue: a clone with mean load 1.5 and recovery 0.32 starting all 38 matchdays, against 0.98 per start rotated.
    let c = 100, f = 0
    for (let md = 1; md <= 38; md++) {
      f += 1 - (0.20 * Math.max(0, 75 - c)) / 75
      c = Math.max(0, c - 15 * 1.5)
      c += 0.32 * (100 - c)
      if (md === 19) c += 0.5 * (100 - c)
    }
    close(row('WM-82', 'fatigue cost').value, 1 - f / 38 / 0.98, 'fatigue cost')
    const goals = row('WM-115', 'goals per match')
    assert.equal(goals.result, 'FAIL'); assert.equal(goals.judged, false); assert.equal(goals.worstSeason, 3)
    assert.equal(longPass(rows), false)
    const fixed = { seasons: seasons.map((x) => ({ ...x, meanAge: 25 })), pooled }
    assert.equal(longPass(evaluateLong(fixed, LONG_BANDS, 'lifecycle')), true, 'lifecycle mode ignores the market band')
    assert.equal(longPass(evaluateLong(fixed, LONG_BANDS, 'all')), false, 'all mode judges the market band')

    // A synthetic career of 2 seasons: the figures are those of matchday 1 of each season.
    const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
    const seen: { season: number; meanAge: number; minSquad: number; maxSquad: number }[] = []
    const run = playCareer(pack, 'bal-006', 2, 1, (session) => {
      const w = session.world
      assert.deepEqual(w.phase, { kind: 'matchday', next: 1 })
      const squads = pack.league.clubIds.map((k) => Object.values(w.clones).filter((x) => x.clubId === k && w.season - x.birthSeason >= 16))
      const all = squads.flat()
      seen.push({ season: w.season, meanAge: all.reduce((t, x) => t + w.season - x.birthSeason, 0) / all.length,
        minSquad: Math.min(...squads.map((q) => q.length)), maxSquad: Math.max(...squads.map((q) => q.length)) })
    })
    assert.deepEqual(run.seasons.map((x) => x.season), [1, 2])
    assert.equal(run.seasons[0].leagueStrength, 0)
    seen.forEach((x, i) => {
      close(run.seasons[i].meanAge, x.meanAge, `season ${x.season} mean age`)
      assert.deepEqual([run.seasons[i].minSquad, run.seasons[i].maxSquad], [x.minSquad, x.maxSquad])
    })
  },

  'BAL-007'() {
    assert.equal(WM119.revenueRatio, 13.8, 'WM-119 revenue ceiling is 13.8')
    // The table: WM-50 and WM-115…WM-122 are market bands with their limits from constants.ts; WM-118 and WM-122 read the
    // seasons from season 2, WM-119's run below Cr 0 is a run band.
    const want: [string, string, number, number, LongBand['scope'], number | undefined][] = [
      ['WM-50', 'talentTop3', WM50.sharePct.min / 100, WM50.sharePct.max / 100, 'season', undefined],
      ['WM-115', 'goalsPerMatch', WM59.min, WM59.max, 'season', undefined],
      ['WM-115', 'homeShare', WM60.homePct.min / 100, WM60.homePct.max / 100, 'season', undefined],
      ['WM-115', 'drawShare', WM115.drawPctMin / 100, WM60.drawPct.max / 100, 'season', undefined],
      ['WM-115', 'awayShare', WM60.awayPct.min / 100, WM60.awayPct.max / 100, 'season', undefined],
      ['WM-115', 'championPoints', WM115.championMin, WM62.max, 'season', undefined],
      ['WM-115', 'lastPoints', WM63.min, WM63.max, 'season', undefined],
      ['WM-116', 'strengthSd', WM17.min, WM17.max, 'season', undefined],
      ['WM-117', 'wageRevenue', WM117.wagePct.min / 100, WM117.wagePct.max / 100, 'season', undefined],
      ['WM-118', 'signings', WM118.signings.min, WM118.signings.max, 'season', WM118.fromSeason],
      ['WM-118', 'aiShare', WM118.aiPct.min / 100, WM118.aiPct.max / 100, 'season', WM118.fromSeason],
      ['WM-119', 'negativeRun', -Infinity, WM119.negativeMatchdays, 'run', undefined],
      ['WM-119', 'revenueTop', -Infinity, WM119.revenueRatio, 'season', undefined],
      ['WM-120', 'popularitySd', WM120.sd.min, WM120.sd.max, 'season', undefined],
      ['WM-121', 'valueCorr', WM121.corr, Infinity, 'season', undefined],
      ['WM-121', 'valueDev', WM121.devPct.min / 100, WM121.devPct.max / 100, 'season', undefined],
      ['WM-122', 'expiries', WM122.expiries.min, WM122.expiries.max, 'season', WM122.fromSeason],
      ['WM-122', 'freeAgents', WM122.freeAgents.min, WM122.freeAgents.max, 'season', WM122.fromSeason],
      ['WM-235', 'valueTopLow', WM235.topLowM, Infinity, 'run', undefined],
      ['WM-235', 'valueTopHigh', -Infinity, WM235.topHighM, 'run', undefined],
    ]
    const ids = new Set(want.map((x) => x[0]))
    const table = LONG_BANDS.filter((b) => ids.has(b.id))
    assert.deepEqual(table.map((b) => [b.id, b.metric, b.min, b.max, b.scope, b.fromSeason]), want)
    assert.ok(table.every((b) => b.group === 'market'), 'every one a market band')

    // 2 runs × 3 seasons, every market figure inside its band: the middle of a two-sided band, half a ceiling, halfway from a floor to 1.
    const market = LONG_BANDS.filter((b) => b.group === 'market')
    const inner = (b: LongBand) => (Number.isFinite(b.min) && Number.isFinite(b.max) ? (b.min + b.max) / 2 : Number.isFinite(b.max) ? b.max / 2 : (b.min + 1) / 2)
    const at: Record<string, number> = Object.fromEntries(market.filter((b) => b.scope === 'season').map((b) => [b.metric, inner(b)]))
    const season = (run: number, n: number, over: Partial<LongSeason> = {}): LongSeason =>
      ({ ...at, run, season: n, meanAge: 25, minSquad: 24, maxSquad: 28, purchases: 4, ...over }) as LongSeason
    const facts = (seasons: number[], over: Record<number, Partial<LongSeason>[]> = {}, negativeRun = WM119.negativeMatchdays / 2, valueTop = [60, 90]): LongFacts => ({
      seasons: [1, 2].flatMap((r) => seasons.map((n) => season(r, n, over[n]?.[r - 1]))),
      pooled: {
        negativeRun, debtRun: 0, valueTop, development: { regular: [0.05, 0.07], rare: [-0.04] }, workload: { prime: [0.8, 0.9], old: [0.6, 0.6] },
        fatigue: [{ load: 1.4, recovery: 0.34, rotated: 0.99 }, { load: 1.6, recovery: 0.30, rotated: 0.97 }], identity: [],
      },
    })
    const row = (rows: LongBandRow[], metric: string) => rows.find((r) => r.metric === metric)!
    const base = evaluateLong(facts([1, 2, 3]), market, 'all')
    assert.ok(base.every((r) => r.result === 'PASS' && r.judged), 'every market band passes')
    assert.ok(longPass(evaluateLong(facts([1, 2, 3]), LONG_BANDS, 'all')), 'every band of the table passes')

    // One season outside each new band: run 1 three steps past the edge, run 2 one step, so the season's mean is two steps past.
    const outside: [metric: string, season: number, edge: 'min' | 'max', step: number, inside: number][] = [
      ['wageRevenue', 3, 'max', 0.01, 4 / 6], ['signings', 2, 'min', 0.25, 2 / 4], ['aiShare', 3, 'max', 0.01, 2 / 4],
      ['revenueTop', 2, 'max', 0.1, 4 / 6], ['popularitySd', 1, 'min', 1.3, 4 / 6], ['valueCorr', 3, 'min', 0.005, 4 / 6],
      ['valueDev', 2, 'max', 0.01, 4 / 6], ['expiries', 3, 'min', 0.05, 2 / 4], ['freeAgents', 2, 'max', 5, 2 / 4],
    ]
    for (const [metric, n, edge, step, share] of outside) {
      const b = row(base, metric), sign = edge === 'max' ? 1 : -1
      const f = facts([1, 2, 3], { [n]: [{ [metric]: b[edge] + 3 * sign * step }, { [metric]: b[edge] + sign * step }] as Partial<LongSeason>[] })
      const rows = evaluateLong(f, market, 'all')
      assert.deepEqual(rows.filter((r) => r.result === 'FAIL').map((r) => r.metric), [metric], `${metric}: only its band fails`)
      const r = row(rows, metric)
      close(r.value, b[edge] + 2 * sign * step, `${metric} worst season's mean`)
      assert.deepEqual([r.worstSeason, r.judged], [n, true], metric)
      close(r.runSeasonsInside!, share, `${metric} run-seasons inside`)
      assert.equal(longPass(rows), false, metric)
      assert.equal(longPass(evaluateLong(f, LONG_BANDS, 'lifecycle')), true, `${metric}: lifecycle mode ignores the market band`)
    }
    // WM-119's run band: the longest run below Cr 0 at the limit passes, one matchday more fails.
    for (const [n, result] of [[WM119.negativeMatchdays, 'PASS'], [WM119.negativeMatchdays + 1, 'FAIL']] as const) {
      const r = row(evaluateLong(facts([1, 2, 3], {}, n), market, 'all'), 'negativeRun')
      assert.deepEqual([r.value, r.result, r.judged, r.worstSeason], [n, result, true, null], `negative run ${n}`)
    }
    // WM-235's run bands: the most valuable clone of each season end in Cr M; the lowest season at the floor and the highest
    // at the ceiling pass, a season below the floor fails the first alone and one at Cr 100.0M the second alone.
    const top = (valueTop: number[]) => evaluateLong(facts([1, 2, 3], {}, undefined, valueTop), market, 'all')
    for (const [valueTop, failing] of [
      [[WM235.topLowM, WM235.topHighM], []], [[WM235.topLowM - 0.1, 80], ['valueTopLow']], [[60, 100], ['valueTopHigh']],
    ] as const) {
      const rows = top([...valueTop])
      assert.deepEqual(rows.filter((r) => r.result === 'FAIL').map((r) => r.metric), failing, `value tops ${valueTop}`)
      assert.deepEqual([row(rows, 'valueTopLow').value, row(rows, 'valueTopHigh').value], [Math.min(...valueTop), Math.max(...valueTop)])
    }
    // Season 1 as a career's first season reads it (no signings, every purchase AI-to-AI, no expiries, free agents past the ceiling):
    // the from-season-2 bands pass on seasons 2 and 3; with season 1 alone they are printed and not judged.
    const first = { signings: 0, aiShare: 1, expiries: 0, freeAgents: WM122.freeAgents.max + 40 }
    const early = evaluateLong(facts([1, 2, 3], { 1: [first, first] }), market, 'all')
    for (const m of Object.keys(first)) {
      const r = row(early, m)
      assert.deepEqual([r.result, r.judged, r.runSeasonsInside, r.lowest, r.highest], ['PASS', true, 1, at[m], at[m]], m)
      assert.notEqual(r.worstSeason, 1, m)
    }
    const one = evaluateLong(facts([1], { 1: [first, first] }), market, 'all')
    assert.deepEqual(one.filter((r) => !r.judged).map((r) => r.metric), Object.keys(first))
    assert.ok(one.filter((r) => r.judged).every((r) => r.result === 'PASS') && longPass(one))

    // The report: the JSON's per-season means carry the new figures; the Markdown prints the new bands and a per-season table of them.
    const rep = longReport({ facts: facts([1, 2, 3], { 3: [{ wageRevenue: 0.6 }, { wageRevenue: 0.7 }] }), bands: LONG_BANDS, judged: 'all', runs: 2, years: 3, seed: 1, pack: 'hand-built' })
    const json = JSON.parse(longJson(rep)) as { perSeason: Record<string, number>[] }
    for (const k of Object.keys(ECONOMY)) close(json.perSeason[0][k], k === 'purchases' ? 4 : at[k], `season 1 ${k}`)
    close(json.perSeason[2].wageRevenue, 0.65, 'season 3 wages / revenue, the mean of 60% and 70%')
    const md = longMarkdown(rep).split('\n')
    for (const b of table.filter((x) => Number(x.id.slice(3)) >= 117)) {
      assert.ok(md.some((l) => l.startsWith(`| ${b.id} ${b.label.replaceAll('|', '\\|')} | `) && l.includes(' | PASS | yes | ')), `the report lacks ${b.id} ${b.label}`)
    }
    assert.ok(md.some((l) => l.startsWith('| season | wages / revenue | richest revenue / median | signings per club |')))
    assert.ok(md.some((l) => l.startsWith('| 3 | 65.0% | ')), 'season 3 of the per-season table')

    // A synthetic career of 1 season: its row equals the figures recounted from the world at season end, its free agents those
    // of summer-window day 1 after the draft.
    const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
    const box: { s?: Session } = {}
    const career = playCareer(pack, 'bal-007', 1, 1, (s) => { box.s = s })
    const r1 = career.seasons[0]
    const { world, derived } = box.s!
    assert.equal(world.phase.kind, 'season-end')
    const clubs = pack.league.clubIds, n = clubs.length
    const ledgers = clubs.map((k) => world.clubs[k].finance.season), revenue = ledgers.map(revenueK)
    close(r1.wageRevenue, ledgers.reduce((t, l) => t + l.wagesK, 0) / revenue.reduce((t, x) => t + x, 0), 'wages / revenue')
    const sorted = [...revenue].sort((a, b) => a - b)
    close(r1.revenueTop, sorted[n - 1] / ((sorted[n / 2 - 1] + sorted[n / 2]) / 2), 'richest revenue / median')
    const pop = clubs.map((k) => world.clubs[k].popularity), pm = pop.reduce((t, x) => t + x, 0) / n
    close(r1.popularitySd, Math.sqrt(pop.reduce((t, x) => t + (x - pm) ** 2, 0) / n), 'popularity sd')
    const held = Object.values(world.clones).filter((c) => c.clubId !== null && clubs.includes(c.clubId) && world.season - c.birthSeason >= WM39.eligibleAge)
    const lm = held.map((c) => Math.log(c.marketValueK)), lv = held.map((c) => Math.log(fundamentalValue(world, derived, c.id)))
    const mm = lm.reduce((t, x) => t + x, 0) / held.length, mv = lv.reduce((t, x) => t + x, 0) / held.length
    const sxy = lm.reduce((t, x, i) => t + (x - mm) * (lv[i] - mv), 0)
    close(r1.valueCorr, sxy / Math.sqrt(lm.reduce((t, x) => t + (x - mm) ** 2, 0) * lv.reduce((t, x) => t + (x - mv) ** 2, 0)), 'corr(ln M, ln V*)')
    const dev = held.map((_, i) => Math.abs(lm[i] - lv[i])).sort((a, b) => a - b)
    close(r1.valueDev, Math.exp(dev[Math.floor(held.length / 2)]) - 1, 'median |M / V* − 1|')
    assert.deepEqual(career.pooled.valueTop, [Math.max(...held.map((c) => c.marketValueK)) / 1000], 'WM-235: the most valuable clone at season end, Cr M')
    const start = harnessCareer(pack, 'bal-007')
    start.harness = { userAi: true }
    assert.ok(applyCommand(start, { type: 'auto-complete-draft' }).ok)
    assert.deepEqual(start.world.phase, { kind: 'summer-window', day: 1 })
    close(r1.freeAgents, freeAgents(start.world).length, 'free agents at summer-window day 1, 20 clubs')
  },

  'BAL-010'() {
    const band = (metric: string) => { const b = SEASON_BANDS.find((x) => x.metric === metric); assert.ok(b, `no band on ${metric}`); return b }
    const limits = (metric: string, min: number, max: number, minSeasons?: number) => {
      const b = band(metric)
      close(b.min, min, `${metric} min`); close(b.max, max, `${metric} max`)
      assert.equal(b.minSeasons, minSeasons, `${metric} judged from`)
    }
    const r = WM163.resultPts / 100
    limits('goalsGap', -WM163.goals, WM163.goals); limits('homeGap', -r, r, 100); limits('drawGap', -r, r, 100); limits('awayGap', -r, r, 100)
    limits('slope', WM163.slope.min, WM163.slope.max, 100)
    limits('shotsPerMatch', WM167.shots.min, WM167.shots.max)
    limits('conversion', WM167.conversionPct.min / 100, WM167.conversionPct.max / 100)
    limits('onTargetShare', WM167.onTargetPct.min / 100, WM167.onTargetPct.max / 100)
    limits('possessionSd', WM167.possessionSdPts.min / 100, WM167.possessionSdPts.max / 100)
    limits('quarterGap', 0, WM167.quarterPts)
    limits('defenderGoalShare', (WM182.defendersPct - WM182.defendersPts) / 100, (WM182.defendersPct + WM182.defendersPts) / 100)
    limits('ownGoalShare', (WM182.ownPct - WM182.ownPts) / 100, (WM182.ownPct + WM182.ownPts) / 100)
    for (const [metric, x] of Object.entries(WM183.counts)) limits(metric, x * (1 - WM183.countPct / 100), x * (1 + WM183.countPct / 100))
    limits('addedFirst', WM183.added[0] - WM183.addedMinutes, WM183.added[0] + WM183.addedMinutes)
    limits('addedSecond', WM183.added[1] - WM183.addedMinutes, WM183.added[1] + WM183.addedMinutes)
    limits('woodwork', WM186.perMatch.min, WM186.perMatch.max)
    limits('woodworkInPlay', WM197.inPlay.min, WM197.inPlay.max)
    limits('passesPerMatch', WM213.passes * (1 - WM213.countPct / 100), WM213.passes * (1 + WM213.countPct / 100))
    limits('passCompletion', (WM213.completed - WM213.sharePts) / 100, (WM213.completed + WM213.sharePts) / 100)
    limits('takeOnsPerMatch', WM213.takeOns * (1 - WM213.countPct / 100), WM213.takeOns * (1 + WM213.countPct / 100))
    limits('takeOnSuccess', (WM213.won - WM213.sharePts) / 100, (WM213.won + WM213.sharePts) / 100)
    assert.deepEqual([WM213.passes, WM213.takeOns, WM213.countPct, WM213.completed, WM213.won, WM213.sharePts], [857.3, 27.5, 10, 82.8, 60.1, 2.5])
    limits('breakShotsPerMatch', WM307.breakShots.min, WM307.breakShots.max)
    limits('breakGoalsPerMatch', WM307.breakGoals.min, WM307.breakGoals.max)
    limits('breakConversionRatio', WM307.breakRatio.min, WM307.breakRatio.max)
    limits('oneOnOnesPerMatch', WM307.oneOnOnes.min, WM307.oneOnOnes.max)
    limits('oneOnOneScored', WM307.oneOnOneScored.min, WM307.oneOnOneScored.max)
    limits('roundsPerMatch', WM307.rounds.min, WM307.rounds.max)
    assert.deepEqual(WM307, {
      breakShots: { min: 1.0, max: 1.9 }, breakGoals: { min: 0.14, max: 0.30 }, breakRatio: { min: 1.2, max: 1.6 },
      oneOnOnes: { min: 1.1, max: 1.5 }, oneOnOneScored: { min: 0.19, max: 0.27 }, rounds: { min: 0.16, max: 0.26 },
    })
    limits('ratingMean', WM76.mean.min, WM76.mean.max); limits('ratingSd', WM76.sd.min, WM76.sd.max)
    limits('ratingHighShare', WM76.highPct.min / 100, WM76.highPct.max / 100)
    const at = (id: string, metric: string, min: number, max: number) => {
      const b = SEASON_BANDS.find((x) => x.id === id && x.metric === metric)
      assert.ok(b, `no ${id} band on ${metric}`)
      close(b.min, min, `${id} ${metric} min`); close(b.max, max, `${id} ${metric} max`)
      assert.equal(b.minSeasons, 100, `${id} ${metric} judged from`)
    }
    const share = (x: { min: number; max: number }) => [x.min / 100, x.max / 100] as const
    at('WM-200', 'nilShare', ...share(WM200.nil)); at('WM-200', 'oneOneShare', ...share(WM200.oneOne)); at('WM-200', 'twoOneShare', ...share(WM200.twoOne))
    at('WM-200', 'sevenPlusShare', ...share(WM200.sevenPlus)); at('WM-200', 'byThreeShare', ...share(WM200.byThree))
    at('WM-201', 'byFiveShare', ...share(WM201.byFive)); at('WM-201', 'firstScorerWins', ...share(WM201.firstWins))
    at('WM-201', 'halfBehindDraws', ...share(WM201.halfDraws)); at('WM-201', 'changedLate', ...share(WM201.changed))
    at('WM-201', 'pointsSd', WM201.pointsSd.min, WM201.pointsSd.max); at('WM-201', 'championPoints', WM201.champion.min, WM201.champion.max)
    at('WM-202', 'hatTricks', WM202.hatTricks.min, WM202.hatTricks.max); at('WM-202', 'topScorer', WM202.topScorer.min, WM202.topScorer.max)
    at('WM-202', 'clubTopShare', ...share(WM202.topShare)); at('WM-202', 'clubTopTwoShare', ...share(WM202.topTwoShare))
    at('WM-202', 'benchGoalShare', ...share(WM202.bench))
    const ids = (id: string) => SEASON_BANDS.filter((b) => b.id === id).length
    assert.deepEqual(
      [ids('WM-163'), ids('WM-167'), ids('WM-182'), ids('WM-183'), ids('WM-186'), ids('WM-197'), ids('WM-76'), ids('WM-200'), ids('WM-201'), ids('WM-202'), ids('WM-213'), ids('WM-307')],
      [5, 5, 2, 12, 1, 1, 3, 5, 6, 5, 4, 6],
    )
  },

  'BAL-011'() {
    const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
    assert.equal(pack.league.clubIds.length, 20)
    const watched = playSeason(pack, 'bal-011'), plain = playSeason(pack, 'bal-011', { observe: false })
    assert.deepEqual({ ...watched, matches: watched.matches.map(({ chain: _, ...m }) => m) }, plain, 'the observer changes no result')
    assert.ok(plain.matches.every((m) => !('chain' in m)))
    for (const m of watched.matches) {
      const c = m.chain!
      assert.ok(c.lambda[0] > 0 && c.lambda[1] > 0, 'WM-25 expected goals of both sides')
      close(c.odds[0] + c.odds[1] + c.odds[2], 1, 'WM-27 odds')
    }
    const chain = seasonMetrics(watched).chain!
    assert.deepEqual([chain.matches, chain.fit.n], [watched.matches.length, 20])
    // WM-231: the 19 AI clubs' managers at matchday 1, each club's young starts, and the managed club-seasons
    const managers = Object.keys(watched.managers ?? {}).map(Number)
    assert.equal(managers.length, 19, 'a manager at every AI club')
    assert.ok(!managers.includes(harnessUserClub(pack)), "none at the user's club")
    assert.equal(Object.keys(watched.youngStarts ?? {}).length, 20, 'young starts of every club')
    const young = Object.values(watched.youngStarts!).reduce((t, x) => t + x, 0)
    assert.ok(young > 0 && young < 11 * watched.matches.length * 2, `young starts ${young}`)
    const managed = seasonMetrics(watched).managed!
    assert.equal(managed.length, 19)
    for (const [i, k] of managers.sort((a, b) => a - b).entries()) {
      const m = watched.managers![k as ClubId], row = managed[i]
      assert.deepEqual([row.develop, row.motivate, row.on, row.youngStarts], [m.develop, m.motivate, watched.formations[k as ClubId] === m.formations[0], watched.youngStarts![k as ClubId]])
      assert.ok(row.expected > 0 && row.points >= 0)
    }
    assert.equal(seasonMetrics(plain).managed, null, 'without the observer there are no expected points')
  },

  'BAL-013'() {
    const m = scalarMetrics(seasonMetrics(handSeason()))
    // Points: club 1 W D = 4, club 2 L L = 0, club 3 D W = 4, club 4 D D = 2. Expected points 3H + D (home) and 3A + D (away):
    // club 1 1.8 + 1.35 = 3.15, club 2 0.9 + 1.2 = 2.1, club 3 1.5 + 1.5 = 3.0, club 4 1.2 + 1.35 = 2.55. Means 2.7 and 2.5;
    // Σ dx·dy = 0.675 + 1.5 + 0.45 + 0.075 = 2.7 and Σ dx² = 0.2025 + 0.36 + 0.09 + 0.0225 = 0.675, so the slope is 4.
    close(m.slope, 4, 'slope')
    close(m.goalsGap, (9 - 9.7) / 4, 'goals − λ')
    close(m.homeGap, (1 - 1.55) / 4, 'home'); close(m.drawGap, (2 - 1.2) / 4, 'draw'); close(m.awayGap, (1 - 1.25) / 4, 'away')
    close(m.shotsPerMatch, 23, 'shots'); close(m.conversion, 9 / 92, 'conversion'); close(m.onTargetShare, 32 / 92, 'on target')
    close(m.possessionSd, Math.sqrt(0.005), 'possession sd')
    // Goal minutes 10, 45, 80, 16, 46, 90, 61, 31, 76 by quarter of an hour: 1, 1, 2, 1, 1, 3; the last is 33.3% against 22.6%.
    close(m.quarterGap, 300 / 9 - WM167.quarterPct[5], 'largest quarter-hour gap')
    close(m.defenderGoalShare, 2 / 9, 'defenders'); close(m.ownGoalShare, 1 / 9, 'own goals')
    const counts = { fouls: 25.75, firstYellows: 4, sendingsOff: 0.5, freeKicks: 28.75, penalties: 0.5, corners: 10, throwIns: 25, goalKicks: 16.5, offsides: 4, headedShots: 3.5 }
    for (const [k, x] of Object.entries(counts)) close(m[k], x, k)
    close(m.addedFirst, 1.25, 'added, first half'); close(m.addedSecond, 3.5, 'added, second half')
    close(m.woodwork, 3 / 4, 'woodwork per match'); close(m.woodworkInPlay, 2 / 3, 'woodwork back in play')
    // Two seasons pool their matches: the same season with twice the shots gives 18 goals of 276 shots, not the mean of 9/92 and 9/184.
    const pooled = meanMetrics([seasonMetrics(handSeason()), seasonMetrics(handSeason(2))])
    close(pooled.conversion, 18 / 276, 'pooled conversion')
    close(pooled.slope, 4, 'pooled slope')
  },

  'BAL-014'() {
    const g = (side: 0 | 1, minute: number, cloneId: number | null, bench = false) => ({ side, minute, cloneId: cloneId as CloneId | null, bench })
    const match = (homeId: number, awayId: number, goals: ReturnType<typeof g>[]): SeasonFacts['matches'][number] => ({
      homeId: homeId as ClubId, awayId: awayId as ClubId, goals,
      homeGoals: goals.filter((x) => x.side === 0).length, awayGoals: goals.filter((x) => x.side === 1).length,
    })
    const f: SeasonFacts = {
      seed: 'hand', ratings: [6], injuries: [1], strength: { 1: 0, 2: 0 } as Record<ClubId, number>, formations: { 1: '4-4-2', 2: '4-4-2' } as SeasonFacts['formations'],
      matches: [
        match(1, 2, [g(0, 10, 11), g(1, 40, 21), g(0, 85, 12, true)]),
        match(2, 1, [g(0, 30, 21), g(1, 70, null)]),
        match(2, 1, [g(1, 5, 11), g(1, 15, 11), g(1, 25, 11), g(1, 50, 13), g(1, 60, 13), g(1, 70, 12, true), g(1, 90, 14)]),
        match(1, 2, []),
      ],
    }
    const r = seasonMetrics(f).results!
    assert.deepEqual([r.oneOneShare, r.twoOneShare, r.sevenPlusShare, r.byThreeShare, r.byFiveShare], [0.25, 0.25, 0.25, 0.25, 0.25])
    assert.deepEqual([r.firstScorerWins, r.halfBehindDraws, r.changedLate], [2 / 3, 1 / 2, 1 / 4])
    assert.deepEqual([r.hatTricks, r.topScorer, r.pointsSd, r.benchGoalShare], [95, 4, 3, 2 / 11])
    close(r.clubTopShare, (4 / 10 + 2 / 2) / 2, 'top share'); close(r.clubTopTwoShare, (6 / 10 + 2 / 2) / 2, 'top-two share')
    assert.equal(seasonMetrics({ ...f, matches: f.matches.map(({ goals: _, ...x }) => x) }).results, null)
  },

  'BAL-015'() {
    const counts = {
      'passTo-FW-GK': 1, 'passTo-FW-CB': 6, 'passTo-FW-FB': 13, 'passTo-FW-MF': 40, 'passTo-FW-FW': 40, 'passTo-FW-self': 50,
      'passTo-MF-CB': 10, 'passTo-MF-FB': 10, 'passTo-MF-MF': 20, 'passTo-MF-FW': 10,
    }
    const n = nextInControl(counts)
    assert.equal(n.FW.moves, 150); close(n.FW.self, 50 / 150, 'a forward to himself')
    ;[0.01, 0.06, 0.13, 0.4, 0.4].forEach((x, k) => close(n.FW.to[k], x, `a forward to ${PLAY_CLASSES[k]}`))
    close(n.FW.defender, 0.19, 'a forward to a defender')
    assert.equal(n.MF.moves, 50); close(n.MF.self, 0, 'a midfielder to himself'); close(n.MF.defender, 0.4, 'a midfielder to a defender')
    for (const c of ['GK', 'CB', 'FB'] as const) {
      assert.equal(n[c].moves, 0)
      assert.ok([n[c].self, n[c].defender, ...n[c].to].every(Number.isNaN), `${c}: no share`)
    }
    // The report's rows, Wyscout's shares written out from the measure (scripts/g62-measure.ts, section 9).
    const season = passingSeason(0)
    season.chain = { ...season.chain!, counts: { ...season.chain!.counts, ...counts } }
    const md = toMarkdown(seasonReport({ perSeason: [season], bands: SEASON_BANDS, seed: 1, pack: 'hand' }))
    for (const row of [
      '| GK | 0 | — | — (0.0%) | — (46.5%) | — (17.7%) | — (25.2%) | — (10.6%) | — (64.3%) |',
      '| CB | 0 | — | — (9.0%) | — (23.5%) | — (19.4%) | — (38.4%) | — (9.7%) | — (42.9%) |',
      '| FB | 0 | — | — (4.0%) | — (21.4%) | — (4.0%) | — (49.8%) | — (20.8%) | — (25.4%) |',
      '| MF | 50 | 0.0% | 0.0% (1.5%) | 20.0% (20.6%) | 20.0% (20.9%) | 40.0% (39.2%) | 20.0% (17.8%) | 40.0% (41.5%) |',
      '| FW | 150 | 33.3% | 1.0% (0.5%) | 6.0% (9.9%) | 13.0% (19.6%) | 40.0% (50.5%) | 40.0% (19.4%) | 19.0% (29.5%) |',
    ]) assert.ok(md.split('\n').includes(row), `latest.md lacks ${row}`)
  },

  'BAL-016'() {
    // The four matches of BAL-013, each with its passes, completed, long, long completed, take-ons and take-ons won.
    const plays = [[850, 700, 90, 50, 30, 18], [900, 760, 100, 55, 25, 15], [800, 650, 80, 45, 28, 17], [880, 730, 95, 52, 27, 16]]
    const keys = ['passes', 'passesCompleted', 'longPasses', 'longPassesCompleted', 'takeOns', 'takeOnsWon']
    const hand = handSeason()
    hand.matches = hand.matches.map((x, k) => ({ ...x, chain: { ...x.chain!, counts: { ...x.chain!.counts, ...Object.fromEntries(keys.map((key, q) => [key, plays[k][q]])) } } }))
    const season = seasonMetrics(hand), m = scalarMetrics(season)
    // 3,430 passes and 2,840 completed, 110 take-ons and 66 won, in 4 matches.
    close(m.passesPerMatch, 857.5, 'passes per match'); close(m.passCompletion, 2840 / 3430, 'passes completed')
    close(m.takeOnsPerMatch, 27.5, 'take-ons per match'); close(m.takeOnSuccess, 66 / 110, 'take-ons won')
    // Long 365 of 3,430 (10.6%), 202 of them completed (55.3%); the other 3,065 passes 2,638 completed (86.1%). The report reads
    // these four matches as the chain of a season whose other figures sit mid-band.
    const shown = { ...passingSeason(0), chain: season.chain }
    const md = toMarkdown(seasonReport({ perSeason: [shown], bands: SEASON_BANDS, seed: 1, pack: 'hand' })).split('\n')
    for (const row of [
      '| Per match, both sides (WM-212) | engine | Wyscout |', '| passes | 857.5 | 857.3 |', '| passes completed | 82.8% | 82.8% |',
      '| long passes, share of passes | 10.6% | 10.6% |', '| long passes completed | 55.3% | 55.9% |', '| other passes completed | 86.1% | 86.0% |',
      '| take-ons | 27.5 | 27.5 |', '| take-ons won | 60.0% | 60.1% |',
    ]) assert.ok(md.includes(row), `latest.md lacks ${row}`)
    const none = scalarMetrics(seasonMetrics(handSeason()))
    assert.deepEqual([none.passesPerMatch, none.passCompletion, none.takeOnsPerMatch, none.takeOnSuccess], [0, 0, 0, 0])
  },

  'BAL-008'() {
    // Five club-seasons where every value loses 0.05 points per game against neutral, so neutral is each one's best choice.
    const units = (): SliderUnit[] => [1.0, 1.2, 1.4, 1.6, 1.8].map((neutral, i) => ({
      seed: 1, clubId: (101 + i) as ClubId, neutral, deltas: Object.fromEntries(SETTINGS.map((x) => [x.key, -0.05])),
    }))
    const row = (us: SliderUnit[], key: string, metric: 'ppgChange' | 'bestShare') => {
      const [slider, v] = key.split(' '), r = sliderReport({ units: us, seasons: 1, seed: 1, pack: 'hand' })
      return r.rows.find((x) => x.slider === slider && x.value === Number(v) && x.metric === metric)!
    }
    const base = sliderReport({ units: units(), seasons: 1, seed: 1, pack: 'hand' })
    assert.equal(base.rows.length, SLIDER_NAMES.length * (2 * SLIDER_VALUES.length + 1))
    for (const slider of SLIDER_NAMES) {
      for (const v of SLIDER_VALUES) {
        const m = row(units(), `${slider} ${v}`, 'ppgChange'), b = row(units(), `${slider} ${v}`, 'bestShare')
        close(m.figure, -0.05, `${slider} ${v} mean`)
        assert.deepEqual([m.min, m.max, b.min, b.max, m.judged, b.judged], [-WM58.ppg, WM58.ppg, 0, WM58.maxPct / 100, true, true])
        assert.deepEqual([m.result, b.result, b.figure], ['PASS', 'PASS', 0])
      }
      const n = row(units(), `${slider} 3`, 'bestShare')
      assert.deepEqual([n.figure, n.judged], [1, false], `${slider}: neutral is every club-season's best when every value loses`)
    }
    assert.ok(base.pass)
    // Tempo 5's mean on the limit, then past it.
    for (const [x, want] of [[WM58.ppg, 'PASS'], [0.16, 'FAIL']] as const) {
      const us = units(); for (const u of us) u.deltas['tempo 5'] = x
      const m = row(us, 'tempo 5', 'ppgChange')
      close(m.figure, x, 'tempo 5 mean'); assert.equal(m.result, want, `tempo 5 at ${x}`)
    }
    // Pressing 1 the largest gain in 3 of 5 club-seasons, then in 4.
    for (const [n, want] of [[3, 'PASS'], [4, 'FAIL']] as const) {
      const us = units(); for (const u of us.slice(0, n)) u.deltas['pressing 1'] = 0.1
      const b = row(us, 'pressing 1', 'bestShare'), r = sliderReport({ units: us, seasons: 1, seed: 1, pack: 'hand' })
      close(b.figure, n / 5, 'pressing 1 share'); assert.equal(b.result, want, `pressing 1 best in ${n} of 5`)
      assert.equal(r.pass, want === 'PASS')
      close(row(us, 'pressing 3', 'bestShare').figure, (5 - n) / 5, 'neutral share')
    }
    // A tie at the top splits the club-season.
    const tie = units(); tie[0].deltas['width 4'] = 0.1; tie[0].deltas['width 5'] = 0.1
    for (const [key, x] of [['width 4', 0.1], ['width 5', 0.1], ['width 3', 0.8], ['width 1', 0]] as const) close(row(tie, key, 'bestShare').figure, x, `${key} share`)
    // The JSON and the Markdown list every row.
    const json = JSON.parse(slidersJson(base)) as typeof base, md = slidersMarkdown(base)
    assert.deepEqual(json.rows, base.rows)
    for (const slider of SLIDER_NAMES) for (const v of [...SLIDER_VALUES, 3]) {
      const label = slider === 'lineHeight' ? 'line height' : slider === 'passingStyle' ? 'passing style' : slider
      assert.ok(md.split('\n').some((l) => l.startsWith(`| ${label} | ${v}`)), `markdown row ${slider} ${v}`)
    }

    // A slider season on the synthetic pack: the club on fixed sliders in each of its matches, every other club on WM-57's.
    const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
    const world = toMatchday1(pack, 'bal-008'), hash = worldHash(world)
    assert.deepEqual([world.phase.kind, (world.phase as { next: number }).next], ['matchday', 1])
    const k = [...pack.league.clubIds].sort((a, b) => a - b)[0]
    for (const tactics of [NEUTRAL_TACTICS, { ...NEUTRAL_TACTICS, pressing: 5 } as Tactics]) {
      const got = sliderSeason(pack, world, k, tactics)
      const s = openSession(pack, structuredClone(world)), means = s.world.seasonState.divisions[0].sliderMeans!, managers = managersOf(s.world, pack)
      let own = 0
      s.harness = {
        userAi: true, tactics: { clubId: k, tactics },
        observer: (m) => {
          for (const [side, c] of [[m.ctx.home, m.ctx.fixture.homeId], [m.ctx.away, m.ctx.fixture.awayId]] as const) {
            if (c === k) { own++; assert.deepEqual(side.tactics, tactics, `club ${k}'s sliders`) } else assert.deepEqual(side.tactics, aiTactics(fitSet(s.derived, side.lineup, means), managers(c)?.style ?? null), `club ${c}'s sliders`)   // his manager's style
          }
        },
      }
      while (s.world.phase.kind === 'matchday' || s.world.phase.kind === 'winter-window') {
        const step = nextStep(s, 'season-end')
        if ('stop' in step && step.stop !== 'decision') break
        apply(s, 'stop' in step ? answer(s) : step)
      }
      const st = s.world.seasonState.divisions[0]
      let points = 0, games = 0
      for (const f of schedule(st.positions)) {
        if (f.homeId !== k && f.awayId !== k) continue
        const r = st.results[f.index]!, diff = (f.homeId === k ? 1 : -1) * (r.homeGoals - r.awayGoals)
        points += diff > 0 ? 3 : diff === 0 ? 1 : 0
        games++
      }
      assert.deepEqual([games, own], [38, 38])
      close(got, points / 38, `points per game on ${JSON.stringify(tactics)}`)
    }
    assert.equal(worldHash(world), hash, 'the matchday-1 world is left unchanged')
  },

  'BAL-009'(row) {
    const years = Number(/playCareer of (\d+) seasons/.exec(row.when)?.[1])
    const seed = /seed=([^;]+)/.exec(row.when)?.[1]
    assert.ok(years > 0 && seed, `unrecognised when: ${row.when}`)
    const counts: Record<string, keyof IdentityFacts> = {
      'repeated names': 'repeatedNames', 'repeated code and generation': 'repeatedCodes', 'DNA with two living clones': 'twoLiving',
      'repeated shirts in a club': 'shirtClashes', 'shirts outside 1–99 or held with no club': 'shirtOutside',
    }
    const table = LONG_BANDS.filter((b) => b.id === 'WM-150')
    assert.deepEqual(table.map((b) => [b.label, b.metric]), Object.entries(counts))
    for (const b of table) assert.deepEqual([b.min, b.max, b.scope, b.group], [0, 0, 'run', 'lifecycle'], b.label)

    const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
    let session: Session | null = null
    const facts = playCareer(pack, seed, years, 1, (s) => { session = s })
    assert.equal(facts.seasons.length, years)
    assert.equal(facts.pooled.identity.length, 1)
    const [run] = facts.pooled.identity
    const world = (session as Session | null)!.world
    assert.equal(run.created, world.nextCloneId - 1)
    assert.deepEqual([run.living, run.retired], [Object.keys(world.clones).length, Object.keys(world.history.retired).length])
    assert.equal(run.living + run.retired, run.created, 'every clone the run created is counted')
    const rows = evaluateLong(facts, table, 'all')
    for (const r of rows) assert.deepEqual([r.label, r.value, r.result], [r.label, 0, 'PASS'])

    const base = facts.seasons
    for (const [label, metric] of Object.entries(counts)) {
      const broken: LongFacts = { seasons: base, pooled: { ...facts.pooled, identity: [run, { ...noIdentityFacts(), [metric]: 1 }] } }
      const failed = evaluateLong(broken, table, 'all').filter((r) => r.result === 'FAIL').map((r) => r.label)
      assert.deepEqual(failed, [label], `one violation of ${metric}`)
    }
  },

  'BAL-012'(row) {
    const years = Number(/playCareer of (\d+) seasons/.exec(row.when)?.[1])
    const seed = /seed=([^;]+)/.exec(row.when)?.[1]
    assert.ok(years > 0 && seed && row.when.includes('first name is Synthetic'), `unrecognised when: ${row.when}`)
    const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
    const clubs = pack.league.clubIds
    const w = createWorld(pack, { seed, userClubId: clubs[0] })
    for (const c of Object.values(w.clones)) c.name = { ...c.name, firstName: `N${c.id}` }
    const audit = () => { const f = noIdentityFacts(); auditFirstNames(w, f); return [f.squads, f.sharedFirstNames] }
    assert.deepEqual(audit(), [clubs.length, 0])
    const squad = (club: ClubId, academy: boolean) => Object.values(w.clones)
      .filter((c) => c.clubId === club && (w.season - c.birthSeason < WM39.eligibleAge) === academy).sort((a, b) => a.id - b.id)
    const [a, b, c] = squad(clubs[0], false)
    b.name.firstName = a.name.firstName
    assert.deepEqual(audit(), [clubs.length, 1], 'two clones of one first name')
    c.name.firstName = a.name.firstName
    squad(clubs[1], true)[0].name.firstName = squad(clubs[1], false)[0].name.firstName
    assert.deepEqual(audit(), [clubs.length, 1], 'a third clone, and an academy clone of the second club')

    const facts = playCareer(pack, seed, years, 1)
    const { firstNames } = pooledSummary(facts.pooled)
    assert.deepEqual(firstNames, { squads: 2 * clubs.length * years, shared: 2 * clubs.length * years })
    for (const band of LONG_BANDS) assert.ok(!['squads', 'sharedFirstNames'].includes(band.metric), `${band.id} ${band.label}`)
  },
  'BAL-017'(row) {
    assert.match(row.when, /two hand-built WorldSeasons of 8 division-seasons/)
    // Even DivisionIds are the Liga Prima, odd the Liga Secunda (runtime-design §19.1); the Secunda's 20th place takes 40 points.
    const world = (seed: string, gaps: number[]): WorldSeason => ({
      seed, gaps, divisions: Array.from({ length: 8 }, (_, k) => (k % 2 === 0 ? passingSeason(k) : { ...passingSeason(k), lastPoints: 40 })),
      cups: { crossTies: 40, secundaWins: 10, titleLeagues: [Number(seed) % 4, (Number(seed) + 1) % 4], primeStarts: 80, primeDates: 100 },
    })
    const good = [world('1', [0.1, 0.15, 0.2, 0.12]), world('2', [0.2, 0.1, 0.14, 0.18])]
    const prima = good.flatMap((w) => w.divisions.filter((_, k) => k % 2 === 0))
    const secunda = good.flatMap((w) => w.divisions.filter((_, k) => k % 2 === 1))
    const r = seasonReport({ world: good, bands: SEASON_BANDS, seed: 1, pack: 'hand' })
    assert.equal(r.seasons, 8)
    assert.deepEqual(r.perSeason, prima)
    assert.deepEqual(r.bands, seasonReport({ perSeason: prima, bands: SEASON_BANDS, seed: 1, pack: 'hand' }).bands, 'the bands read the Liga Prima alone')
    assert.ok(!seasonReport({ perSeason: secunda, bands: SEASON_BANDS, seed: 1, pack: 'hand' }).pass, 'the Liga Secunda seasons alone pass')
    assert.ok(r.pass)
    assert.equal(r.world?.gapResult, 'PASS')
    const md = toMarkdown(r).split('\n')
    for (const name of ['Mare Nostrum', 'Oceanus', 'Septentrio', 'Novus Orbis']) assert.ok(md.some((l) => l.startsWith(`| ${name} | `)), `latest.md lacks ${name}`)
    assert.ok(md.some((l) => l.startsWith('WM-126: PASS')))

    const bad = [good[0], { ...good[1], gaps: [0.2, 0, 0.14, 0.18] }]
    const f = seasonReport({ world: bad, bands: SEASON_BANDS, seed: 1, pack: 'hand' })
    assert.equal(f.pass, false)
    assert.equal(f.world?.gapResult, 'FAIL')
    assert.deepEqual(f.bands, r.bands)
    assert.ok(toMarkdown(f).split('\n').some((l) => l.startsWith('WM-126: FAIL')))

    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
    const runtime = JSON.parse(fs.readFileSync(path.join(root, 'build/runtime-pack.json'), 'utf8')) as RuntimePack
    const pack = buildPackIndex(runtime, 'official')
    const shape = careerWorld(pack, /careerWorld\(official pack, '([^']+)'\)/.exec(row.when)![1])
    const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
    const best = shape.leagues[0].clubIds.reduce((m, k) => (heritage(k) > heritage(m) || (heritage(k) === heritage(m) && k < m) ? k : m))
    assert.equal(harnessUserClub(pack, shape), best)
  },
  'BAL-019'() {
    const world = (seed: string, cups: WorldSeason['cups']): WorldSeason => ({
      seed, gaps: [0.1, 0.15, 0.2, 0.12], divisions: Array.from({ length: 8 }, (_, k) => passingSeason(k)), cups,
    })
    const report = (a: WorldSeason['cups'], b: WorldSeason['cups']) => seasonReport({ world: [world('1', a), world('2', b)], bands: SEASON_BANDS, seed: 1, pack: 'hand' })
    const one = { crossTies: 40, secundaWins: 12, titleLeagues: [0, 1], primeStarts: 80, primeDates: 100 }
    const two = { crossTies: 40, secundaWins: 8, titleLeagues: [1, 2], primeStarts: 75, primeDates: 100 }
    const r = report(one, two)
    const row = (rep: typeof r, label: RegExp) => rep.world!.cups.find((b) => label.test(b.label))!
    assert.deepEqual(r.world!.cups.map((b) => [b.id, b.judged]), [['WM-140', true], ['WM-140', true], ['WM-140', true], ['WM-141', true]])
    assert.deepEqual([row(r, /league-cup ties/).value, row(r, /Victorum/).value, row(r, /Bellatorum/).value, row(r, /aged 24–29/).value], [0.25, 0.5, 0.5, 0.775])
    assert.ok(r.world!.cups.every((b) => b.result === 'PASS') && r.pass)
    const md = toMarkdown(r).split('\n')
    for (const b of r.world!.cups) assert.ok(md.some((l) => l.startsWith(`| ${b.id} ${b.label} |`) && l.includes('| PASS | yes |')), `latest.md prints ${b.id} ${b.label} as judged`)
    const victorum = report(one, { ...two, titleLeagues: [0, 2] })
    assert.deepEqual([row(victorum, /Victorum/).value, row(victorum, /Victorum/).result, victorum.pass], [1, 'FAIL', false])
    assert.deepEqual(victorum.bands, r.bands)
    const f = report({ ...one, primeStarts: 50 }, { ...two, primeStarts: 50 })
    assert.deepEqual([row(f, /aged 24–29/).value, row(f, /aged 24–29/).result, f.pass], [0.5, 'FAIL', false])
    assert.deepEqual(f.bands, r.bands)
  },
  'BAL-021'() {
    const world = (seed: string, over: (k: number) => Partial<SeasonMetrics> = () => ({})): WorldSeason => ({
      seed, gaps: [0.1, 0.15, 0.2, 0.12], divisions: Array.from({ length: 8 }, (_, k) => ({ ...passingSeason(k), ...(k % 2 === 1 ? over(k) : {}) })),
      cups: { crossTies: 40, secundaWins: 10, titleLeagues: [Number(seed) % 4, (Number(seed) + 1) % 4], primeStarts: 80, primeDates: 100 },
    })
    const report = (over?: (k: number) => Partial<SeasonMetrics>) => seasonReport({ world: [world('1', over), world('2', over)], bands: SEASON_BANDS, seed: 1, pack: 'hand' })
    const r = report()
    const rows = r.world!.secundaBands ?? []
    const want: [string, string, number, number][] = [
      ['goals per match', 'goalsPerMatch', WM138.goals.min, WM138.goals.max],
      ['home wins', 'homeShare', WM138.homePct.min / 100, WM138.homePct.max / 100],
      ['draws', 'drawShare', WM138.drawPct.min / 100, WM138.drawPct.max / 100],
      ['away wins', 'awayShare', WM138.awayPct.min / 100, WM138.awayPct.max / 100],
      ['0-0', 'nilShare', WM138.nilPct.min / 100, WM138.nilPct.max / 100],
      ['champion points', 'championPoints', WM138.champion.min, WM138.champion.max],
      ['20th-place points', 'lastPoints', WM138.last.min, WM138.last.max],
      ['Spearman correlation of matchday-1 strength and points', 'spearman', WM138.spearman.min, WM138.spearman.max],
      ['matchdays lost per club', 'lostPerClub', WM65.lost.min, WM65.lost.max],
      ['injuries per club', 'injuriesPerClub', WM65.injuries.min, WM65.injuries.max],
      ['injuries of 5 matchdays or more', 'longInjuryShare', WM65.longPct.min / 100, WM65.longPct.max / 100],
      ['most chosen formation', 'formationMaxShare', 0, WM66.maxPct / 100],
    ]
    assert.deepEqual(rows.map((b) => [b.label, b.metric, b.min, b.max]), want, 'the WM-138 rows')
    // DEC-76: the formation row is judged since the build, like the others.
    assert.deepEqual(rows.filter((b) => !b.judged).map((b) => b.metric), [], 'every row judged')
    assert.ok(rows.every((b) => b.id === 'WM-138' && b.result === 'PASS') && r.pass)
    const md = toMarkdown(r).split('\n')
    for (const b of rows) {
      assert.ok(md.some((l) => l.startsWith(`| WM-138 ${b.label} |`) && l.includes(`| PASS | ${b.judged ? 'yes' : 'no'} |`)), `latest.md lacks WM-138 ${b.label}`)
    }

    const goals = report((k) => (k === 3 ? { goalsPerMatch: 3.4 } : {}))
    const g = goals.world!.secundaBands.find((b) => b.metric === 'goalsPerMatch')!
    close(g.value, 3.4, 'the goals of DivisionId 3')
    assert.deepEqual([g.division, g.result, goals.pass], [3, 'FAIL', false])
    assert.ok(goals.world!.secundaBands.filter((b) => b !== g).every((b) => b.result === 'PASS'), 'only the goals row fails')
    assert.deepEqual(goals.bands, r.bands, 'the Liga Prima bands are the same')
    const edges = report(() => ({ championPoints: WM138.champion.min, lastPoints: WM138.last.max }))
    assert.ok(edges.world!.secundaBands.every((b) => b.result === 'PASS') && edges.pass, 'on the limits')
  },
  'BAL-025'() {
    const world = (seed: string): WorldSeason => ({
      seed, gaps: [0.1, 0.15, 0.2, 0.12],
      divisions: Array.from({ length: 8 }, (_, k) => ({ ...passingSeason(k), ...(k % 2 === 1 ? { formationShares: { '4-4-2': 0.6, '4-3-3': 0.25, '3-5-2': 0.15 } } : {}) })),
      cups: { crossTies: 40, secundaWins: 10, titleLeagues: [Number(seed) % 4, (Number(seed) + 1) % 4], primeStarts: 80, primeDates: 100 },
    })
    const r = seasonReport({ world: [world('1'), world('2')], bands: SEASON_BANDS, seed: 1, pack: 'hand' })
    const f = r.world!.secundaBands.find((b) => b.metric === 'formationMaxShare')!
    close(f.value, 0.6, 'the most chosen formation')
    assert.deepEqual([f.result, f.judged, r.pass], ['FAIL', true, false], 'the formation row fails, judged, and the report fails')
    assert.ok(r.world!.secundaBands.filter((b) => b !== f).every((b) => b.result === 'PASS'), 'every other WM-138 row passes')
    assert.ok(toMarkdown(r).split('\n').some((l) => l.startsWith('| WM-138 most chosen formation | 60.0% |') && l.includes('| FAIL | yes |')), 'latest.md prints it judged')
  },
  'BAL-024'() {
    // 100 AI club-seasons with a manager. z_D = z_M = x and a residual e orthogonal to x and to the constant over each block of 4, so
    // that OLS returns the slope as built, with residual sd sqrt(sum e² / (n − 2)); being on the formation (the first `on` rows,
    // a multiple of 4 in the slope cases) is orthogonal to both, so it moves neither slope.
    const n = 100, X = [-1, -1, 1, 1], E = [1, -1, -1, 1]
    const slopeSe = (extra: number) => Math.sqrt((n + extra) / (n - 2)) / Math.sqrt(n)   // s / sqrt(Sxx), Sxx = n
    const rows = (bD: number, bM: number, d: number, on = 60): ManagedClubSeason[] => Array.from({ length: n }, (_, i) => {
      const x = X[i % 4], e = E[i % 4], isOn = i < on
      return { develop: x, motivate: x, on: isOn, youngStarts: 10 + bD * x + e, points: 50 + bM * x + e + d * ((isOn ? 1 : 0) - on / n), expected: 50 }
    })
    // the standard errors as built: the developing slope's residuals are e; the motivating slope's are e + d (on − 0.6), whose
    // squares add d² × 24 (60 × 0.4² + 40 × 0.6²); the difference's groups have sample variance (b_M² + 1) × n_g / (n_g − 1).
    const seD = slopeSe(0), seM = (d: number) => slopeSe(d * d * 24), seK = (bM: number) => Math.sqrt((bM * bM + 1) * (1 / 59 + 1 / 39))
    // b_M's error reads d and d's reads b_M: both at t standard errors is the fixed point, reached by iterating
    const at = (t: number) => {
      let bM = t * seD, d = 0
      for (let k = 0; k < 200; k++) { d = t * seK(bM); bM = t * seM(d) }
      return { bD: t * seD, bM, d }
    }
    const base = at(5)
    const fixture = (r: ManagedClubSeason[]) => seasonReport({
      perSeason: Array.from({ length: 20 }, (_, k) => ({ ...passingSeason(k), managed: r.slice(5 * k, 5 * k + 5) })), bands: SEASON_BANDS, seed: 1, pack: 'hand',
    })
    const world = (r: ManagedClubSeason[]) => seasonReport({
      world: ['1', '2'].map((seed, w): WorldSeason => ({
        seed, gaps: [0.1, 0.15, 0.2, 0.12],
        divisions: Array.from({ length: 8 }, (_, k) => ({ ...passingSeason(k), managed: r.filter((_, i) => i % 16 === 8 * w + k) })),
        cups: { crossTies: 40, secundaWins: 10, titleLeagues: [w, w + 1], primeStarts: 80, primeDates: 100 },
      })),
      bands: SEASON_BANDS, seed: 1, pack: 'hand',
    })
    const metrics = ['coachOnShare', 'developSlope', 'motivateSlope', 'formationGain']
    const read = (rep: ReturnType<typeof seasonReport>) => {
      const got = rep.coachAttributes!
      assert.deepEqual(got.map((b) => [b.id, b.metric]), metrics.map((m) => ['WM-231', m]), 'the four WM-231 rows')
      return Object.fromEntries(got.map((b) => [b.metric, b]))
    }
    for (const [name, make] of [['fixture', fixture], ['world', world]] as const) {
      const judged = name === 'world'
      // the share on the preferred formation within 45–70%, and the gain on it printed and not judged in either report
      const judgedOf = (m: string) => m === 'formationGain' ? false : judged
      const r = make(rows(base.bD, base.bM, base.d, 100)), b0 = read(r)
      close(b0.coachOnShare.value, 1, `${name}: every club-season on`)
      assert.ok(b0.coachOnShare.judged && b0.coachOnShare.result === 'FAIL' && !r.pass, `${name}: 100% on fails the report`)
      assert.ok(!b0.formationGain.judged && Number.isNaN(b0.formationGain.value), `${name}: no club-season off, the gain NaN, printed and not judged`)
      const b = read(make(rows(base.bD, base.bM, base.d)))
      close(b.coachOnShare.value, 0.6, `${name}: the share on`)
      assert.deepEqual([b.coachOnShare.min, b.coachOnShare.max], [WM231.onMin / 100, WM231.onMax / 100])
      assert.deepEqual([WM231.onMin, WM231.onMax], [45, 70], "WM-231's band on the preferred formation")
      close(b.developSlope.estimate, base.bD, `${name}: the developing slope`); close(b.developSlope.se, seD, `${name}: its standard error`)
      close(b.motivateSlope.estimate, base.bM, `${name}: the motivating slope`); close(b.motivateSlope.se, seM(base.d), `${name}: its standard error`)
      close(b.formationGain.estimate, base.d, `${name}: the difference`); close(b.formationGain.se, seK(base.bM), `${name}: its standard error`)
      for (const m of metrics.slice(1)) {
        close(b[m].value, 5, `${name}: ${m} in standard errors`)
        assert.deepEqual([b[m].min, b[m].max, b[m].judged, b[m].result], [WM231.se, Infinity, judgedOf(m), 'PASS'], `${name}: ${m}'s limits and judging`)
      }
      for (const [on, result] of [[100, 'FAIL'], [72, 'FAIL'], [68, 'PASS'], [60, 'PASS'], [44, 'FAIL'], [0, 'FAIL']] as const) {
        const x = make(rows(base.bD, base.bM, base.d, on)), share = read(x).coachOnShare
        close(share.value, on / 100, `${name}: ${on} on`)
        assert.deepEqual([share.result, x.pass], [result, result === 'PASS'], `${name}: ${on} on`)
      }
      for (const [m, side] of [['developSlope', 'bD'], ['motivateSlope', 'bM'], ['formationGain', 'd']] as const) {
        for (const [dt, result] of [[1e-6, 'PASS'], [-1e-6, 'FAIL']] as const) {
          const edge = at(WM231.se + dt), built = { ...base, [side]: edge[side] }
          // the motivating slope's error reads d, the difference's reads b_M: rebuild the one under test on the values it reads
          if (side === 'bM') built.bM = (WM231.se + dt) * seM(base.d)
          if (side === 'd') built.d = (WM231.se + dt) * seK(base.bM)
          const row = read(make(rows(built.bD, built.bM, built.d)))[m]
          close(row.value, WM231.se + dt, `${name}: ${m} at ${dt}`)
          assert.deepEqual([row.result, row.judged], [result, judgedOf(m)], `${name}: ${m} at ${dt}`)
          if (side === 'd') continue
          // with d at 0 the slope alone decides the report: the formation no longer moves the points, so b_M's error is seD
          const all = make(rows(side === 'bD' ? built.bD : base.bD, side === 'bM' ? (WM231.se + dt) * seD : base.bM, 0)), one = read(all)[m]
          close(one.value, WM231.se + dt, `${name}: ${m} at ${dt}, d at 0`)
          assert.deepEqual([one.result, all.pass], [result, result === 'PASS' || !judged], `${name}: ${m} at ${dt}, d at 0`)
        }
      }
      const md = toMarkdown(r).split('\n')
      for (const row of Object.values(b0)) {
        assert.ok(md.some((l) => l.startsWith(`| WM-231 ${row.label} |`) && l.includes(`| ${row.result} | ${row.judged ? 'yes' : 'no'} |`)), `${name}: latest.md lacks WM-231 ${row.label}`)
      }
    }
    assert.equal(seasonReport({ perSeason: passing(), bands: SEASON_BANDS, seed: 1, pack: 'hand' }).coachAttributes, undefined, 'no facts, no WM-231 rows')
  },
  'BAL-020'() {
    const facts = (over: Partial<CoachFacts> = {}): CoachFacts => ({
      coaches: 200, benchless: 0, tierGap: 0.5, freeGap: 0, minAge: 35, maxAge: 70, coachDnaFree: 0.5, dnaFree: { P: 0.2, D: 0.3, M: 0.4, F: 0.5 }, ...over,
    })
    const world = (seed: string, coaches?: CoachFacts): WorldSeason => ({
      seed, gaps: [0.1, 0.15, 0.2, 0.12], divisions: Array.from({ length: 8 }, (_, k) => passingSeason(k)), ...(coaches ? { coaches } : {}),
      cups: { crossTies: 40, secundaWins: 10, titleLeagues: [Number(seed) % 4, (Number(seed) + 1) % 4], primeStarts: 80, primeDates: 100 },
    })
    const second = { tierGap: 0, freeGap: 1, minAge: 36, maxAge: 69, coachDnaFree: 0.06, dnaFree: { P: 0.05, D: 0.3, M: 0.4, F: 0.5 } }
    const report = (b?: CoachFacts, a: CoachFacts | undefined = b && facts()) => seasonReport({ world: [world('1', a), world('2', b)], bands: SEASON_BANDS, seed: 1, pack: 'hand' })
    const r = report(facts(second))
    const rows = r.world!.coaches!
    const figures = [200, 200, 0, 0, 0, 35, 70, 0.06, 0.05, 0.3, 0.4, 0.5]
    assert.deepEqual(rows.map((b) => b.id), [...Array(8).fill('WM-225'), ...Array(4).fill('WM-137')])
    rows.forEach((b, i) => close(b.value, figures[i], `${b.id} ${b.label}`))
    assert.deepEqual(rows.map((b) => [b.result, b.judged]), Array(12).fill(['PASS', true]))
    assert.ok(r.pass)
    const md = toMarkdown(r).split('\n')
    for (const b of rows) assert.ok(md.some((l) => l.startsWith(`| ${b.id} ${b.label} | `) && l.includes('| PASS |')), `latest.md lacks ${b.id} ${b.label}`)
    for (const [over, at] of [[{ coaches: 199 }, 0], [{ tierGap: -0.5 }, 3], [{ coachDnaFree: 0.04 }, 7]] as const) {
      const f = report(facts({ ...second, ...over }))
      assert.deepEqual(f.world!.coaches!.map((b) => b.result), rows.map((_, i) => (i === at ? 'FAIL' : 'PASS')), JSON.stringify(over))
      assert.equal(f.pass, false)
      assert.deepEqual(f.bands, r.bands)
    }
    const none = report()
    assert.equal(none.world!.coaches, undefined)
    assert.ok(none.pass)

    const long = (retired: number): LongFacts => ({
      seasons: [],
      pooled: {
        negativeRun: 0, debtRun: 0, valueTop: [60, 90], development: { regular: [], rare: [] }, workload: { prime: [], old: [] }, fatigue: [], identity: [],
        world: {
          md1: [facts({ coachDnaFree: 0.1 }), facts({ coachDnaFree: 0.08, dnaFree: { P: 0.02, D: 0.3, M: 0.4, F: 0.5 } }), facts({ coachDnaFree: 0.06 })],
          draws: [{ P: 0.2, D: 0.3, M: 0.4, F: 0.5 }, { P: 0.05, D: 0.3, M: 0.4, F: 0.5 }, { P: 0.3, D: 0.3, M: 0.4, F: 0.5 }],
          retired, expected: 36, gaps: [], promoted: [], entered: [], cups: [], boards: [],
        },
      },
    })
    assert.ok(WORLD_LONG_BANDS.every((b) => b.scope === 'run' && b.group === 'lifecycle'))
    assert.ok(!LONG_BANDS.some((b) => WORLD_LONG_BANDS.some((w) => w.metric === b.metric)), 'the coach bands stay out of the fixture\'s long bands')
    const l = evaluateLong(long(52), WORLD_LONG_BANDS, 'all')
    const want = [200, 200, 0, 0.06, 0.05, 0.3, 0.4, 0.5, 16 / 6]
    assert.equal(l.length, want.length)
    l.forEach((b, i) => close(b.value, want[i], `${b.id} ${b.label}`))
    assert.ok(l.every((b) => b.result === 'PASS' && b.judged) && longPass(l))
    const over = evaluateLong(long(55), WORLD_LONG_BANDS, 'all')
    close(over.at(-1)!.value, 19 / 6, 'retirements')
    assert.deepEqual([over.at(-1)!.result, longPass(over)], ['FAIL', false])
  },
  'BAL-022'() {
    const T = ['Liga Prima', 'Liga Secunda']
    // The table: LONG_BANDS' season bands once per tier, WM-143 and WM-142 in place of WM-118's share, WM-120 and the Secunda's WM-117,
    // and DEC-73's world limits of WM-115 and WM-116 for each tier, with the of WM-115's champion points and WM-122's expiries.
    const world = (t: 0 | 1): Record<string, { min: number } | { max: number }> => ({
      goalsPerMatch: { max: WM115.world[t].goalsMax }, drawShare: { min: WM115.world[t].drawPctMin / 100 }, awayShare: { max: WM115.world[t].awayPctMax / 100 },
      championPoints: { min: WM115.world[t].championMin }, strengthSd: { max: WM116.world[t].sdMax }, expiries: { min: WM122.world.expiriesMin },
    })
    const tiered = (t: 0 | 1) => LONG_BANDS.filter((b) => b.scope === 'season' && b.metric !== 'aiShare' && b.metric !== 'freeAgents').map((b) => {
      const pop = b.metric === 'popularitySd', wages = b.metric === 'wageRevenue' && t === 1
      const lim = pop ? WM143.sd[t] : wages ? { min: WM142.wagePct.min / 100, max: WM142.wagePct.max / 100 } : { min: b.min, max: b.max, ...world(t)[b.metric] }
      return [pop ? 'WM-143' : wages ? 'WM-142' : b.id, `${b.label}, ${T[t]}`, b.metric, t, lim.min, lim.max, pop ? WM143.fromSeason : b.fromSeason, b.group]
    })
    const freeAgents = LONG_BANDS.find((b) => b.metric === 'freeAgents')!
    const want = [
      ...tiered(0), ...tiered(1),
      [freeAgents.id, freeAgents.label, 'freeAgents', undefined, freeAgents.min, freeAgents.max, freeAgents.fromSeason, 'market'],
      ['WM-143', 'AI-to-AI share of the world\'s purchases', 'worldAiShare', undefined, WM143.aiPct.min / 100, WM143.aiPct.max / 100, WM143.fromSeason, 'market'],
      ['WM-142', 'median Liga Prima revenue / median Liga Secunda revenue', 'revenueRatio', 0, WM142.revenueRatio.min, WM142.revenueRatio.max, undefined, 'market'],
    ]
    const seasonRows = WORLD_LONG_TABLE.filter((b) => b.scope === 'season')
    assert.deepEqual(seasonRows.map((b) => [b.id, b.label, b.metric, b.tier, b.min, b.max, b.fromSeason, b.group]), want)
    const runs = WORLD_LONG_TABLE.filter((b) => b.scope === 'run')
    assert.deepEqual(runs.map((b) => b.id), [
      ...LONG_BANDS.filter((b) => b.scope === 'run').map((b) => b.id), 'WM-126', 'WM-139', 'WM-139', 'WM-139', 'WM-140', 'WM-140', 'WM-140', 'WM-141',
      ...WORLD_LONG_BANDS.map((b) => b.id),
      ...BOARD_LONG_BANDS.map((b) => b.id),
    ])

    // 2 runs × 3 seasons of the 8 divisions, every figure inside: the middle of a two-sided band, half a ceiling, halfway from a floor to 1.
    const inner = (b: LongBand) => (Number.isFinite(b.min) && Number.isFinite(b.max) ? (b.min + b.max) / 2 : Number.isFinite(b.max) ? b.max / 2 : (b.min + 1) / 2)
    const base = (d: number): Record<string, number> => Object.fromEntries(seasonRows.filter((b) => b.tier === undefined || b.tier === d % 2).map((b) => [b.metric, inner(b)]))
    type Over = (run: number, n: number, d: number) => Partial<LongSeason>
    const facts = (over: Over = () => ({})): LongFacts => ({
      seasons: [1, 2].flatMap((r) => [1, 2, 3].flatMap((n) => Array.from({ length: 8 }, (_, d) => (
        { ...base(d), run: r, season: n, division: d, meanAge: 25, minSquad: 24, maxSquad: 28, purchases: 4, ...over(r, n, d) } as LongSeason)))),
      pooled: worldPooled(),
    })
    const rows = (f: LongFacts) => evaluateLong(f, WORLD_LONG_TABLE, 'all')
    const ok = rows(facts())
    assert.deepEqual(ok.filter((b) => b.result !== 'PASS').map((b) => `${b.id} ${b.label}`), [], 'every band passes')
    assert.ok(longPass(ok))
    const failing = (f: LongFacts) => rows(f).filter((b) => b.result === 'FAIL').map((b) => [b.label, b.worstSeason])
    const sec = (n0: number | null, x: Partial<LongSeason>): Over => (_, n, d) => (d % 2 === 1 && (n0 === null || n === n0) ? x : {})
    const pri = (n0: number, x: Partial<LongSeason>): Over => (_, n, d) => (d % 2 === 0 && n === n0 ? x : {})
    assert.deepEqual(failing(facts(sec(null, { wageRevenue: 0.9 }))), [], 'the Liga Secunda at 90% wages')
    assert.deepEqual(failing(facts(sec(2, { wageRevenue: 1.01 }))), [['league wages / revenue, Liga Secunda', 2]])
    assert.deepEqual(failing(facts(sec(3, { popularitySd: 13 }))), [], 'a Liga Secunda popularity sd of 13')
    assert.deepEqual(failing(facts(pri(3, { popularitySd: 13 }))), [['popularity sd, Liga Prima', 3]])
    assert.deepEqual(failing(facts(() => ({ worldAiShare: 0.99 }))), [], 'the world share at 99.0%')
    assert.deepEqual(failing(facts((_, n) => (n === 1 ? { worldAiShare: 0.96 } : {}))), [], 'season 1 is not read')
    assert.deepEqual(failing(facts((_, n) => (n === 2 ? { worldAiShare: 0.96 } : {}))), [['AI-to-AI share of the world\'s purchases', 2]])
    const one = rows(facts((_, n, d) => (n === 2 && d % 2 === 0 ? { wageRevenue: d === 0 ? 1.3 : 0.6 } : {})))
    const w = one.find((b) => b.label === 'league wages / revenue, Liga Prima')!
    assert.equal(w.result, 'PASS')
    close(w.value, 0.775, 'season 2\'s mean over the runs and the 4 Liga Prima')
    assert.equal(w.worstSeason, 2)
    assert.deepEqual(failing(facts(pri(3, { revenueRatio: 1.4 }))), [['median Liga Prima revenue / median Liga Secunda revenue', 3]])
    // DEC-73: each world limit lies inside its band and outside the fixture's; a season mean 1e-9 inside it passes, 1e-9 past it fails only
    // its band. (A mean of 8 copies of the limit itself can land 1e-15 past it.)
    for (const t of [0, 1] as const) {
      for (const [metric, lim] of Object.entries(world(t))) {
        const band = seasonRows.find((b) => b.metric === metric && b.tier === t)!, fixture = LONG_BANDS.find((b) => b.metric === metric)!
        const edge = 'min' in lim ? lim.min : lim.max, step = 'min' in lim ? -1e-9 : 1e-9
        if (edge === ('min' in lim ? fixture.min : fixture.max)) continue   // a limit DEC-73 leaves as the fixture's
        const tier = (x: number): Over => (_, n, d) => (d % 2 === t && n === 2 ? { [metric]: x } : {})
        assert.equal(inside(edge, band), true, `${band.label}: its band holds ${edge}`)
        assert.equal(inside(edge, fixture), false, `${band.label}: the fixture's band fails ${edge}`)
        assert.deepEqual(failing(facts(tier(edge - step))), [], `${band.label} just inside its world limit ${edge}`)
        assert.deepEqual(failing(facts(tier(edge + step))), [[band.label, 2]], `${band.label} past its world limit`)
      }
    }

    const md = longMarkdown(longReport({ facts: facts(), bands: WORLD_LONG_TABLE, judged: 'all', runs: 2, years: 3, seed: 1, pack: 'hand', world: true })).split('\n')
    for (const t of T) assert.ok(md.some((l) => l.startsWith(`| season (${t}) |`)), `long.md lacks the per-season table of the ${t}`)
  },
  'BAL-023'() {
    const ids = ['WM-126', 'WM-139', 'WM-140', 'WM-141']
    const bands = WORLD_LONG_TABLE.filter((b) => ids.includes(b.id))
    const cups = [
      { crossTies: 40, secundaWins: 12, titleLeagues: [0, 1], primeStarts: 80, primeDates: 100 },
      { crossTies: 40, secundaWins: 8, titleLeagues: [1, 2], primeStarts: 75, primeDates: 100 },
      { crossTies: 40, secundaWins: 10, titleLeagues: [2, 3], primeStarts: 70, primeDates: 100 },
    ]
    // League 2 sits at 0.05 in season 1 of both runs; `third` sets league 1 of season 3 in runs 1 and 2.
    const gaps = (third: [number, number] = [0.1, 0.1]) => [1, 2].flatMap((r) => [1, 2, 3].map((n) => ({ season: n, gaps: [0.2, n === 3 ? third[r - 1] : 0.1, n === 1 ? 0.05 : 0.1, 0.15] })))
    const facts = (over: Partial<NonNullable<LongPooled['world']>> = {}): LongFacts => ({
      seasons: [], pooled: worldPooled({ gaps: gaps(), promoted: [18, 12, 20, 5, 15, 17], entered: [20, 10, 14, 8], cups, ...over }),
    })
    const values = (f: LongFacts) => Object.fromEntries(evaluateLong(f, bands, 'all').map((b) => [b.metric, [Math.round(b.value * 1e6) / 1e6, b.result]]))
    assert.deepEqual(values(facts()), {
      lowestGap: [0.05, 'PASS'], promotedRelegated: [0.333333, 'PASS'], promotedPlace: [14.5, 'PASS'], enteredLeaving: [0.25, 'PASS'],
      secundaTieShare: [0.25, 'PASS'], victorumTopLeague: [0.333333, 'PASS'], bellatorumTopLeague: [0.333333, 'PASS'], primeStartShare: [0.75, 'PASS'],
    })
    assert.deepEqual(values(facts({ gaps: gaps([-0.1, 0.05]) })).lowestGap, [-0.025, 'FAIL'])
    assert.deepEqual(values(facts({ gaps: gaps([-0.1, 0.15]) })).lowestGap, [0.025, 'PASS'])
    const up = values(facts({ promoted: [18, 19, 20, 12] }))
    assert.deepEqual([up.promotedRelegated, up.promotedPlace], [[0.75, 'FAIL'], [17.25, 'PASS']])
    assert.deepEqual(values(facts({ entered: [18, 19, 20, 1] })).enteredLeaving, [0.75, 'FAIL'])
  },
  'BAL-018'() {
    // Each match's sides, home first: team term, actions held, passes, take-ons, take-ons won.
    const sides = [
      [[0.1, 150, 450, 14, 9], [-0.1, 100, 270, 12, 6]], [[0.05, 120, 360, 13, 8], [-0.05, 120, 330, 14, 8]],
      [[-0.08, 110, 300, 12, 7], [0.06, 130, 400, 15, 9]], [[-0.04, 115, 320, 13, 7], [0.12, 135, 420, 16, 10]],
    ]
    const hand = handSeason()
    hand.matches = hand.matches.map((x, k) => ({
      ...x, chain: { ...x.chain!, sides: sides[k].map(([term, held, passes, takeOns, takeOnsWon]) => ({ term, held, passes, takeOns, takeOnsWon })) as ChainMatch['sides'] },
    }))
    const clubs = seasonMetrics(hand).clubs!
    // Club 1: home in match 1 (won 2–1), away in match 4 (1–1). Club 2: away in match 1, home in match 3 (lost 1–3).
    // Club 3: home in match 2 (0–0), away in match 3. Club 4: away in match 2, home in match 4.
    const want: [number, number, number, number, number, number, number, number, number, number][] = [
      // strength, points, rateSum, held, against, passes, take-ons, won, termSum, termSq
      [0.1, 4, (3 * 450) / 150 + (3 * 420) / 135, 285, 215, 870, 30, 19, 0.22, 0.1 ** 2 + 0.12 ** 2],
      [-0.1, 0, (3 * 270) / 100 + (3 * 300) / 110, 210, 280, 570, 24, 13, -0.18, 0.1 ** 2 + 0.08 ** 2],
      [0.05, 4, (3 * 360) / 120 + (3 * 400) / 130, 250, 230, 760, 28, 17, 0.11, 0.05 ** 2 + 0.06 ** 2],
      [-0.05, 2, (3 * 330) / 120 + (3 * 320) / 115, 235, 255, 650, 27, 15, -0.09, 0.05 ** 2 + 0.04 ** 2],
    ]
    assert.equal(clubs.length, 4)
    clubs.forEach((c, k) => {
      const [strength, points, rateSum, held, against, passes, takeOns, won, termSum, termSq] = want[k]
      assert.deepEqual([c.strength, c.points, c.matches, c.held, c.heldAgainst, c.passes, c.takeOns, c.takeOnsWon], [strength, points, 2, held, against, passes, takeOns, won], `club ${k + 1}`)
      close(c.rateSum, rateSum, `club ${k + 1} rateSum`); close(c.termSum, termSum, `club ${k + 1} termSum`); close(c.termSq, termSq, `club ${k + 1} termSq`)
    })
    close(clubs[0].rateSum, 18.333333333333332, 'club 1: 9 + 9.333')
    const lacking = handSeason()
    lacking.matches = hand.matches.map((x, k) => (k === 2 ? { ...x, chain: { ...x.chain!, sides: undefined } } : x))
    assert.equal(seasonMetrics(lacking).clubs, null, 'a match lacking its sides')

    // Ten club-seasons, in two seasons of five.
    const club = (k: number): ClubSeason => ({
      strength: (k - 4.5) / 100, points: 38 * (0.5 + 0.2 * k), matches: 38, rateSum: 38 * (8 + 0.2 * k), held: 38 * (40 + 2 * k), heldAgainst: 38 * (60 - 2 * k),
      passes: 0, takeOns: 100, takeOnsWon: 50 + k, termSum: (38 * (k - 4)) / 50, termSq: 38 * (((k - 4) / 50) ** 2 + 0.01 ** 2),
    })
    const seasons = [0, 1].map((h) => ({ ...passingSeason(h), clubs: [0, 1, 2, 3, 4].map((q) => club(2 * q + h)) }))
    const md = toMarkdown(seasonReport({ perSeason: seasons, bands: SEASON_BANDS, seed: 1, pack: 'hand' })).split('\n')
    for (const row of [
      '| fifth of the club-seasons by WM-17 strength at matchday 1 (Wyscout: by points a match) | club-seasons | range | possession: engine (Wyscout) | passes per minute of possession: engine (Wyscout) | take-ons won: engine (Wyscout) |',
      '| 1 | 2 | -0.045–-0.035 | 41.0% (47.3%) | 8.10 ± 0.20 (8.4) | 50.5% (59.4%) |',
      '| 5 | 2 | 0.035–0.045 | 57.0% (55.6%) | 9.70 ± 0.20 (10.2) | 58.5% (61.8%) |',
      '| fifth of the club-seasons by points a match | club-seasons | range | possession: engine (Wyscout) | passes per minute of possession: engine (Wyscout) | take-ons won: engine (Wyscout) |',
      '| 1 | 2 | 0.50–0.70 | 41.0% (47.3%) | 8.10 ± 0.20 (8.4) | 50.5% (59.4%) |',
      '| 5 | 2 | 2.10–2.30 | 57.0% (55.6%) | 9.70 ± 0.20 (10.2) | 58.5% (61.8%) |',
      '| mean over the side-matches | 0.0100 |', '| sd over the side-matches | 0.0583 |', '| sd within a club-season | 0.0100 |',
      '| sd of the club-seasons\' means | 0.0606 |', '| edges between the fifths of the club-seasons\' means | -0.0500, -0.0100, 0.0300, 0.0700 |',
      '| correlation of a club-season\'s mean with its WM-17 strength | 1.000 |',
    ]) assert.ok(md.includes(row), `latest.md lacks ${row}`)
    const without = toMarkdown(seasonReport({ perSeason: [seasons[0], passingSeason(2)], bands: SEASON_BANDS, seed: 1, pack: 'hand' }))
    assert.ok(!without.includes('fifth of the club-seasons') && !without.includes('team term at kick-off'), 'no club-seasons, no tables')
  },

  async 'BAL-026'() {
    const T = await import('../../packages/engine/harness/tactics.ts')
    // Ten club-seasons of 38 league matches; a formation's sum is over the 38 matches it could be fielded in.
    const unit = (i: number, placement: number, forms: Record<string, number>) => ({
      seed: 1, clubId: (201 + i) as ClubId, games: 38, placement, moved: 76, changed: 9,
      forms: { ...forms }, formGames: Object.fromEntries(Object.keys(forms).map((f) => [f, 38])),
    })
    const units = (placement: number, forms: (i: number) => Record<string, number>) => Array.from({ length: 10 }, (_, i) => unit(i, placement, forms(i)))
    const allLose = () => ({ '4-3-3': -1, '3-5-2': -1, '4-4-2': -1 })
    const report = (us: ReturnType<typeof units>) => T.tacticsReport({ units: us, seasons: 1, seed: 1, pack: 'hand' })
    const gain = (r: ReturnType<typeof report>) => r.rows.find((x) => x.metric === 'gain')!
    const share = (r: ReturnType<typeof report>, f: string) => r.rows.find((x) => x.metric === 'bestShare' && x.formation === f)!
    const change = (r: ReturnType<typeof report>, f: string) => r.rows.find((x) => x.metric === 'change' && x.formation === f)!
    // The placement's gain against WM-164's 6–10 points a season.
    for (const [p, want] of [[8, 'PASS'], [5.9, 'FAIL'], [6, 'PASS'], [10, 'PASS'], [10.1, 'FAIL']] as const) {
      const g = gain(report(units(p, allLose)))
      close(g.figure, p, `gain ${p}`); assert.deepEqual([g.min, g.max, g.judged, g.result], [K.WM164.min, K.WM164.max, true, want], `gain ${p}`)
    }
    // Every other formation loses: the one played is the best for every club-season, beyond 60%.
    let r = report(units(8, allLose))
    assert.deepEqual([share(r, 'played').figure, share(r, 'played').max, share(r, 'played').result, share(r, '3-5-2').figure], [1, K.WM164.maxPct / 100, 'FAIL', 0])
    close(change(r, '4-3-3').figure, -1, '4-3-3 change'); assert.equal(change(r, '4-3-3').judged, false)
    close(r.bestGain, 0, 'the one played is the best'); assert.equal(r.pass, false)
    // 3-5-2 gains 2 points a season in 4 of 10: the one played is the best for 60%, 3-5-2 for 40%.
    r = report(units(8, (i) => ({ ...allLose(), '3-5-2': i < 4 ? 2 : -1 })))
    close(share(r, 'played').figure, 0.6, 'played share'); close(share(r, '3-5-2').figure, 0.4, '3-5-2 share')
    assert.deepEqual([share(r, 'played').result, share(r, '3-5-2').result], ['PASS', 'PASS'])
    close(change(r, '3-5-2').figure, 0.2, '3-5-2 change'); close(r.bestGain, 0.8, 'best gain'); assert.equal(r.pass, true)
    assert.equal(r.bestMean.formation, '3-5-2'); close(r.bestMean.change, 0.2, 'the best formation on the mean')
    // 4-3-3 ties 3-5-2 at the top of one of them: that club-season counts half to each.
    r = report(units(8, (i) => ({ ...allLose(), '3-5-2': i < 4 ? 2 : -1, '4-3-3': i === 0 ? 2 : -1 })))
    close(share(r, '3-5-2').figure, 0.35, '3-5-2 share with a tie'); close(share(r, '4-3-3').figure, 0.05, '4-3-3 share with a tie')
    assert.ok(T.tacticsMarkdown(r).includes('WM-164'))
  },

  async 'BAL-028'() {
    const S = await import('../../packages/engine/harness/signal.ts')
    const C = await import('../../packages/engine/src/chain.ts')
    const unit = (seed: number, lowBad: number, gain: number, randomGain: number) => ({ seed, sides: 100, lowBad, starters: 1000, anyBad: 310, gain, randomGain })
    const report = (lowBad: number, gain: number, randomGain: number) => S.signalReport({ units: [1, 2, 3, 4].map((k) => unit(k, lowBad, gain / 4, randomGain / 4)), seasons: 4, seed: 1, pack: 'hand' })
    const row = (r: ReturnType<typeof report>, metric: string) => r.rows.find((x) => x.metric === metric)!
    const ok = report(55, 5, 1)
    assert.equal(ok.pass, true)
    assert.deepEqual([row(ok, 'lowBad').min, row(ok, 'lowBad').max, row(ok, 'gain').min, row(ok, 'gain').max], [K.WM165.min / 100, K.WM165.max / 100, K.WM166.min, K.WM166.max])
    assert.equal(row(ok, 'anyBad').figure, 0.31)
    assert.equal(row(ok, 'anyBad').judged, false)
    close(row(ok, 'gain').figure, 0.0125, 'gain')
    assert.equal(row(report(35, 5, 1), 'lowBad').result, 'FAIL')
    assert.equal(row(report(55, 80, 1), 'gain').result, 'FAIL')
    const worse = report(55, 1, 2)
    assert.deepEqual([row(worse, 'gain').result, row(worse, 'gainOverRandom').result, worse.pass], ['FAIL', 'FAIL', false])
    // forkMatch: a copy played untouched ends as the match does
    const { toMatchday1 } = await import('../../packages/engine/harness/sliders.ts')
    const { openSession } = await import('../../packages/engine/src/index.ts')
    const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic'), session = openSession(pack, structuredClone(toMatchday1(pack, 'bal-028')))
    let checked = 0
    session.harness = {
      userAi: true,
      observer: (done) => {
        if (checked++) return
        const m = C.openMatch({ ...done.ctx, observer: undefined, reference: undefined })
        C.advanceMatch(m, 60)
        const f = C.forkMatch(m)
        C.advanceMatch(m, 90); C.advanceMatch(f, 90)
        assert.deepEqual([f.sides[0].goals, f.sides[1].goals, f.goals], [m.sides[0].goals, m.sides[1].goals, m.goals])
        assert.deepEqual([m.sides[0].goals, m.sides[1].goals], [done.sides[0].goals, done.sides[1].goals])
      },
    }
    apply(session, { type: 'play-matchday' })
    assert.equal(checked > 0, true)
  },
  'BAL-027'() {
    // WM-25's reference reads WM-22's line-count term at WM25.lineExp, in each fielded lineup and in the matchday's auto-lineup means
    const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
    const session = harnessCareer(pack, 'bal-027')
    const w = session.world, d = session.derived
    let seen = 0, shifted = 0, means: { offence: number; resistance: number } | null = null
    session.harness = {
      userAi: true,
      observer: (m) => {
        const ref = m.ctx.reference!
        if (!means) {
          const auto = Object.values(matchdayLineups(session).auto), ph = auto.map((l) => teamPhases(w, d, l, K.WM25.lineExp))
          means = { offence: ph.reduce((t, p) => t + offence(p), 0) / ph.length, resistance: ph.reduce((t, p) => t + resistance(p), 0) / ph.length }
          close(ref.offence, means.offence, 'Ō over the auto-lineups at WM25.lineExp'); close(ref.resistance, means.resistance, 'R̄s over the auto-lineups at WM25.lineExp')
        }
        for (const [side, own] of [[ref.home, m.ctx.home.lineup], [ref.away, m.ctx.away.lineup]] as const) {
          assert.deepEqual(side, teamPhases(w, d, own, K.WM25.lineExp), 'the reference phases of the fielded lineup')
          const plain = teamPhases(w, d, own), slots = K.WM18.formations[own.formation]
          const t = slots.reduce((x, slot) => x + K.WM22.slots[slot][2], 0), t442 = K.WM18.formations['4-4-2'].reduce((x, slot) => x + K.WM22.slots[slot][2], 0)
          close(side.defence, plain.defence * (t / t442) ** (K.WM25.lineExp - K.WM22.lineExp), `${own.formation}: defence at the reference's exponent`)
          if (Math.abs(t / t442 - 1) > 1e-9) shifted++
        }
        seen++
      },
    }
    while (seen < 10) {
      const step = nextStep(session, 'season-end')
      if ('stop' in step && step.stop !== 'decision') break
      apply(session, 'stop' in step ? answer(session) : step)
    }
    assert.equal(K.WM25.lineExp, 0.2)
    assert.equal(seen, 10, 'the first matchday observed')
    assert.ok(shifted > 0, 'a formation whose defence weights differ from 4-4-2\'s')
  },
}
