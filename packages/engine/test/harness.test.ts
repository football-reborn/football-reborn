import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import { GATE_SEASONS, SEASON_BANDS, evaluate } from '../harness/bands.ts'
import { afterRollover, auditFirstNames, auditIdentity, countNames, noIdentityFacts, passDeadline } from '../harness/long.ts'
import { THREAD_BYTES, threadCount, workersFromEnv } from '../harness/threads.ts'
import {
  RESULT_METRICS, answer, chainMetrics, harnessUserClub, meanMetrics, playSeason, seasonMetrics, type ChainSums, type ResultFigures, type SeasonFacts, type SeasonMetrics,
} from '../harness/metrics.ts'
import { seasonReport } from '../harness/report.ts'
import {
  applyCommand, buildPackIndex, createCareer, createWorld, freeAgents, pendingDecisions, retireClone, setClub, WM17, WM34, WM39, WM59, WM66, WM91,
  WM163, WM167, WM183, WM186, WM197, WM200, WM201, WM202, WM213,
  type CloneId, type ClubId, type Session,
} from '../src/index.ts'
import { syntheticRuntimePack, testCoach } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

// 100 matches on the centre of every chain band: goals equal WM-25's, results WM-27's, goal minutes Wyscout's, slope 1, passes and take-ons WM-213's.
const chain = (): ChainSums => ({
  matches: 100, goals: 280, lambda: 280, home: 44, draw: 25, away: 31, expH: 44, expD: 25, expA: 31,
  shots: 2550, onTarget: 918, possSum: 50, possSq: 100 * (0.25 + 0.075 ** 2), goalBins: WM167.quarterPct.map((x) => 2.8 * x),
  counts: {
    goalsD: 31.36, goalsOwn: 8.96, fouls: 100 * WM183.counts.fouls, yellows: 100 * WM183.counts.firstYellows, secondYellows: 50 * WM183.counts.sendingsOff,
    reds: 50 * WM183.counts.sendingsOff, freeKicks: 100 * WM183.counts.freeKicks, penalties: 100 * WM183.counts.penalties, corners: 100 * WM183.counts.corners,
    throwIns: 100 * WM183.counts.throwIns, goalKicks: 100 * WM183.counts.goalKicks, offsides: 100 * WM183.counts.offsides, headers: 100 * WM183.counts.headedShots,
    woodwork: 60, reboundsIn: 39,
    passes: 100 * WM213.passes, passesCompleted: WM213.passes * WM213.completed, takeOns: 100 * WM213.takeOns, takeOnsWon: WM213.takeOns * WM213.won,
    breakShots: 120, breakOneOnOneShots: 25, breakGoals: 22, oneOnOnes: 130, oneOnOneGoals: 30, rounds: 21,
  },
  added: [100 * WM183.added[0], 100 * WM183.added[1]], fit: { n: 3, x: 150, y: 150, xx: 7700, xy: 7700 },
})
// WM-200…WM-202 at the middle of each band.
const results = (): ResultFigures => {
  const mid = (k: string) => { const b = SEASON_BANDS.find((x) => x.metric === k)!; return (b.min + b.max) / 2 }
  return Object.fromEntries(RESULT_METRICS.map((k) => [k, mid(k)])) as ResultFigures
}
const season = (over: Partial<SeasonMetrics>): SeasonMetrics => ({
  seed: 'x', goalsPerMatch: 2.9, homeShare: 0.44, drawShare: 0.24, awayShare: 0.32, nilShare: 0.08, championPoints: 85,
  lastPoints: 22, spearman: 0.8, strengthSd: 0.08, injuriesPerClub: 30, lostPerClub: 130, longInjuryShare: 0.25,
  ratingMean: 6.1, ratingSd: 0.9, ratingHighShare: 0.04, formationShares: { '4-4-2': 0.4, '4-3-3': 0.35, '3-5-2': 0.25 }, results: results(), chain: chain(), ...over,
})

test('the season band table reads its limits from constants.ts', () => {
  const byMetric = new Map(SEASON_BANDS.map((b) => [b.metric, b]))
  assert.deepEqual([byMetric.get('strengthSd')!.min, byMetric.get('strengthSd')!.max], [WM17.min, WM17.max])
  assert.deepEqual([byMetric.get('goalsPerMatch')!.min, byMetric.get('goalsPerMatch')!.max], [WM59.min, WM59.max])
  assert.equal(byMetric.get('formationMaxShare')!.max, WM66.maxPct / 100)
  assert.deepEqual([byMetric.get('slope')!.min, byMetric.get('slope')!.max, byMetric.get('slope')!.minSeasons], [WM163.slope.min, WM163.slope.max, GATE_SEASONS])
  assert.equal(byMetric.get('nilShare')!.minSeasons, GATE_SEASONS, 'WM-61 is judged on 100 seasons (DEC-57)')
  for (const metric of ['homeGap', 'drawGap', 'awayGap']) assert.equal(byMetric.get(metric)!.minSeasons, GATE_SEASONS, "WM-163's home, draw and away gaps are judged on 100 seasons (DEC-136)")
  assert.equal(byMetric.get('goalsGap')!.minSeasons, undefined, "WM-163's goals gap is judged on every run")
  assert.deepEqual([byMetric.get('woodwork')!.min, byMetric.get('woodwork')!.max], [WM186.perMatch.min, WM186.perMatch.max])
  assert.deepEqual([byMetric.get('woodworkInPlay')!.min, byMetric.get('woodworkInPlay')!.max], [WM197.inPlay.min, WM197.inPlay.max])
  assert.deepEqual([byMetric.get('passesPerMatch')!.min, byMetric.get('passesPerMatch')!.max], [WM213.passes * (1 - WM213.countPct / 100), WM213.passes * (1 + WM213.countPct / 100)])
  assert.deepEqual([byMetric.get('takeOnSuccess')!.min, byMetric.get('takeOnSuccess')!.max], [WM213.won / 100 - WM213.sharePts / 100, WM213.won / 100 + WM213.sharePts / 100])
  const at = (id: string, metric: string) => SEASON_BANDS.find((b) => b.id === id && b.metric === metric)!
  assert.deepEqual([at('WM-200', 'sevenPlusShare').min, at('WM-200', 'sevenPlusShare').max], [WM200.sevenPlus.min / 100, WM200.sevenPlus.max / 100])
  assert.deepEqual([at('WM-201', 'championPoints').min, at('WM-201', 'championPoints').max], [WM201.champion.min, WM201.champion.max])
  assert.deepEqual([at('WM-202', 'benchGoalShare').min, at('WM-202', 'hatTricks').max], [WM202.bench.min / 100, WM202.hatTricks.max])
  assert.ok(SEASON_BANDS.filter((b) => /^WM-20[012]$/.test(b.id)).every((b) => b.minSeasons === GATE_SEASONS), 'WM-200…WM-202 are judged on 100 seasons')
  assert.equal(SEASON_BANDS.length, 70)
})

test('chainMetrics reads the WM-307 break and one-on-one counts', () => {
  const m = chainMetrics(chain())
  assert.deepEqual(
    [m.breakShotsPerMatch, m.breakGoalsPerMatch, m.breakConversionRatio, m.oneOnOnesPerMatch, m.oneOnOneScored, m.roundsPerMatch],
    [145 / 100, 22 / 100, (22 / 145) / (280 / 2550), 130 / 100, 30 / 130, 21 / 100],
  )
  const none = chainMetrics({ ...chain(), counts: {}, shots: 0 })
  assert.deepEqual([none.breakConversionRatio, none.oneOnOneScored], [0, 0])
})

test("WM-61, WM-163's home, draw and away gaps and its slope, and WM-200…WM-202 are printed and not judged below 100 seasons, and judged from 100 on", () => {
  const flat = (n: number) => Array.from({ length: n }, () => season({ nilShare: 0.11, chain: { ...chain(), home: 47, draw: 22, fit: { n: 3, x: 150, y: 150, xx: 7700, xy: 7600 } } }))
  for (const [n, judged] of [[20, false], [GATE_SEASONS, true]] as const) {
    const r = seasonReport({ perSeason: flat(n), bands: SEASON_BANDS, seed: 1, pack: 'x' })
    const gated = r.bands.filter((b) => b.minSeasons)
    assert.deepEqual(gated.filter((b) => b.result === 'FAIL').map((b) => [b.id, b.metric]), [['WM-61', 'nilShare'], ['WM-163', 'homeGap'], ['WM-163', 'drawGap'], ['WM-163', 'slope'], ['WM-200', 'nilShare']])
    assert.ok(gated.every((b) => b.judged === judged))
    assert.equal(r.pass, !judged, `${n} seasons`)
    assert.ok(r.bands.filter((b) => !gated.includes(b)).every((b) => b.judged && b.result === 'PASS'))
  }
})

test('evaluate passes a value on a limit and fails one just outside', () => {
  const band = SEASON_BANDS.find((b) => b.metric === 'goalsPerMatch')!
  for (const [value, pass] of [[band.min, true], [band.max, true], [band.min - 1e-9, false], [band.max + 1e-9, false]] as const) {
    assert.equal(evaluate({ goalsPerMatch: value }, [band])[0].pass, pass, String(value))
  }
})

test('evaluate refuses a metric the band table names but the metrics lack', () => {
  assert.throws(() => evaluate({}, SEASON_BANDS.slice(0, 1)), /no metric/)
})

test('meanMetrics averages each scalar over the seasons and pools the formation shares', () => {
  const m = meanMetrics([
    season({ championPoints: 80, formationShares: { '4-4-2': 0.5, '4-3-3': 0.5 } }),
    season({ championPoints: 90, formationShares: { '4-4-2': 0.2, '3-5-2': 0.8 } }),
  ])
  assert.equal(m.championPoints, 85)
  assert.equal(m.formationMaxShare, 0.4)
})

test('harnessUserClub takes the league club with the highest heritage, ties to the lower id', () => {
  const heritage = (k: number) => pack.clubById.get(k as ClubId)!.heritage
  const best = Math.max(...pack.league.clubIds.map(heritage))
  assert.equal(harnessUserClub(pack), Math.min(...pack.league.clubIds.filter((k) => heritage(k) === best)))
})

test('playSeason drives one career season through the API and collects its facts', () => {
  const f: SeasonFacts = playSeason(pack, 'harness-play')
  assert.equal(f.matches.length, WM34.matches)
  assert.equal(f.ratings.length, WM34.matches * 22)
  assert.equal(Object.keys(f.strength).length, 20)
  assert.equal(Object.keys(f.formations).length, 20)
  assert.ok(Math.abs(Object.values(f.strength).reduce((s, x) => s + x, 0) / 20) < 0.02, 'strength centred on the league means')
  const m = seasonMetrics(f)
  assert.ok(Math.abs(m.homeShare + m.drawShare + m.awayShare - 1) < 1e-12)
  assert.ok(m.championPoints > m.lastPoints)
  assert.ok(f.matches.every((x) => x.chain), 'the observer read every match')
  assert.deepEqual([m.chain!.matches, m.chain!.fit.n], [WM34.matches, 20])
  assert.ok(Math.abs(m.chain!.expH + m.chain!.expD + m.chain!.expA - WM34.matches) < 1e-9)
  assert.equal(seasonMetrics({ ...f, matches: f.matches.map(({ chain: _, ...x }) => x) }).chain, null, 'a season without the observer has no chain sums')
  assert.ok(f.matches.every((x) => x.goals!.length === x.homeGoals + x.awayGoals), 'every goal of a match is read')
  assert.ok(m.results && m.results.benchGoalShare >= 0 && m.results.benchGoalShare <= 1)
  assert.equal(seasonMetrics({ ...f, matches: f.matches.map(({ goals: _, ...x }) => x) }).results, null, 'a season without its goals has no WM-200…WM-202 figures')
})

test('the WM-200…WM-202 figures of a hand-built season', () => {
  const g = (side: 0 | 1, minute: number, cloneId: number | null, bench = false) => ({ side, minute, cloneId: cloneId as CloneId | null, bench })
  const match = (homeId: number, awayId: number, goals: ReturnType<typeof g>[]): SeasonFacts['matches'][number] => ({
    homeId: homeId as ClubId, awayId: awayId as ClubId, goals,
    homeGoals: goals.filter((x) => x.side === 0).length, awayGoals: goals.filter((x) => x.side === 1).length,
  })
  const f: SeasonFacts = {
    seed: 'hand', ratings: [6], injuries: [1], strength: { 1: 0, 2: 0 } as Record<ClubId, number>, formations: { 1: '4-4-2', 2: '4-4-2' } as SeasonFacts['formations'],
    matches: [
      // 2-1: club 1 scores first and wins; level at half-time; 1-1 at 80'
      match(1, 2, [g(0, 10, 11), g(1, 40, 21), g(0, 85, 12, true)]),
      // 1-1: club 2 leads at half-time and the match ends level
      match(2, 1, [g(0, 30, 21), g(1, 70, null)]),
      // 0-7: a hat-trick by clone 11, the first scorer is club 1, who wins by 7
      match(2, 1, [g(1, 5, 11), g(1, 15, 11), g(1, 25, 11), g(1, 50, 13), g(1, 60, 13), g(1, 70, 12, true), g(1, 90, 14)]),
      // 0-0
      match(1, 2, []),
    ],
  }
  const r = seasonMetrics(f).results!
  assert.deepEqual([r.oneOneShare, r.twoOneShare, r.sevenPlusShare, r.byThreeShare, r.byFiveShare], [0.25, 0.25, 0.25, 0.25, 0.25])
  assert.deepEqual([r.firstScorerWins, r.halfBehindDraws, r.changedLate], [2 / 3, 1 / 2, 1 / 4])
  assert.equal(r.hatTricks, (WM202.per * 1) / 4)
  assert.equal(r.topScorer, 4)
  // club 1: 10 goals (one own goal for it), clone 11 scored 4, clone 12 two, clone 13 two; club 2: 2 goals, clone 21 both
  assert.ok(Math.abs(r.clubTopShare - (4 / 10 + 2 / 2) / 2) < 1e-12)
  assert.ok(Math.abs(r.clubTopTwoShare - (6 / 10 + 2 / 2) / 2) < 1e-12)
  assert.equal(r.benchGoalShare, 2 / 11)
  // club 1: W, D, W, D = 8 points; club 2: L, D, L, D = 2
  assert.equal(r.pointsSd, 3)
})

test('the harness starts the season when the user club ends the summer short of a role minimum (WM-114)', () => {
  const user = harnessUserClub(pack)
  const s = createCareer(pack, { seed: 'harness-short', userClubId: user, coach: testCoach(pack) }) as Session
  assert.ok(applyCommand(s, { type: 'auto-complete-draft' }).ok)
  // AI clubs bid for the user's surplus clones from season 1; the user turns each bid down before the next window day, and
  // those that open as the deadline day begins
  const decline = () => { for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') assert.ok(applyCommand(s, { type: 'walk-away', negotiationId: d.negotiationId }).ok) }
  while (s.world.phase.kind === 'summer-window' && s.world.phase.day < WM91.summer) {
    decline()
    assert.ok(applyCommand(s, { type: 'advance-window-day' }).ok)
  }
  decline()
  assert.equal(passDeadline(s), false, 'a legal squad goes through advance-window-day')
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: WM91.summer })
  for (const c of Object.values(s.world.clones)) if (c.clubId === user && c.role === 'P') setClub(s.world, c, null)
  assert.equal(pendingDecisions(s)[0]?.kind, 'squad-illegal')
  assert.equal(passDeadline(s), true)
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  assert.ok(s.world.seasonState.divisions[0].leagueMeans, 'the strength means are fixed as the last summer day fixes them')
  assert.ok(applyCommand(s, { type: 'play-matchday' }).ok)
})

test('the CLI writes the reports to --out and refuses an unknown flag', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const { main } = await import('../bin/balance.ts')
  assert.equal(await main(['--frobnicate']), 64)
  const input = path.join(dir, 'in.json')
  fs.writeFileSync(input, JSON.stringify({ perSeason: Array.from({ length: 20 }, () => season({})) }))
  assert.equal(await main(['--metrics', input, '--out', dir]), 0)
  assert.ok(fs.existsSync(path.join(dir, 'latest.json')) && fs.existsSync(path.join(dir, 'latest.md')))
})

test('the CLI refuses long-mode flags without --long, --seasons with --long, an unknown --bands value and --world with --metrics', async () => {
  const { main } = await import('../bin/balance.ts')
  assert.equal(await main(['--runs', '2']), 64)
  assert.equal(await main(['--long', '--seasons', '2']), 64)
  assert.equal(await main(['--long', '--bands', 'market']), 64)
  assert.equal(await main(['--metrics', 'in.json', '--world']), 64)
})

test('long mode writes long.json and long.md and judges only the lifecycle bands when asked', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-long-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const packFile = path.join(dir, 'pack.json')
  fs.writeFileSync(packFile, JSON.stringify(syntheticRuntimePack()))
  const { main } = await import('../bin/balance.ts')
  await main(['--long', '--runs', '1', '--years', '2', '--seed', '3', '--bands', 'lifecycle', '--pack', packFile, '--out', dir])
  const report = JSON.parse(fs.readFileSync(path.join(dir, 'long.json'), 'utf8'))
  assert.equal(report.perSeason.length, 2)
  assert.equal(report.judged, 'lifecycle')
  const lifecycle = [
    'WM-67 mean age', 'WM-67 smallest squad', 'WM-67 largest squad', 'WM-77 development spread', 'WM-81 veteran workload', 'WM-82 fatigue cost',
    'WM-150 repeated names', 'WM-150 repeated code and generation', 'WM-150 DNA with two living clones', 'WM-150 repeated shirts in a club',
    'WM-150 shirts outside 1–99 or held with no club',
  ]
  for (const b of report.bands) assert.equal(b.judged, lifecycle.includes(`${b.id} ${b.label}`), `${b.id} ${b.label}`)
  assert.ok(fs.readFileSync(path.join(dir, 'long.md'), 'utf8').includes('| WM-67 mean age |'))
})

test('auditIdentity counts a repeated number, a club clone with no number, a number held with no club and a second living clone of a DNA', () => {
  const w = createWorld(pack, { seed: 'harness-audit', userClubId: pack.league.clubIds[0] })
  const clean = noIdentityFacts()
  auditIdentity(w, clean)
  assert.deepEqual(clean, noIdentityFacts())
  const club = pack.league.clubIds[3]
  const [a, b, c, d] = Object.values(w.clones).filter((x) => x.clubId === club)
  b.shirt = a.shirt
  c.shirt = null
  freeAgents(w)[0].shirt = 50
  d.dnaId = a.dnaId
  const f = noIdentityFacts()
  auditIdentity(w, f)
  assert.deepEqual({ ...f }, { ...noIdentityFacts(), shirtClashes: 1, shirtOutside: 2, twoLiving: 1 })
})

test('auditFirstNames counts each eligible squad once and those where two clones share a first name, academy clones aside', () => {
  const w = createWorld(pack, { seed: 'harness-first', userClubId: pack.league.clubIds[0] })
  for (const c of Object.values(w.clones)) c.name = { ...c.name, firstName: `N${c.id}` }
  const clean = noIdentityFacts()
  auditFirstNames(w, clean)
  assert.deepEqual([clean.squads, clean.sharedFirstNames], [pack.league.clubIds.length, 0])
  const [one, two] = pack.league.clubIds
  const at = (club: ClubId, academy: boolean) => Object.values(w.clones)
    .filter((c) => c.clubId === club && (w.season - c.birthSeason < WM39.eligibleAge) === academy).sort((a, b) => a.id - b.id)
  const [a, b, c] = at(one, false)
  b.name.firstName = a.name.firstName
  c.name.firstName = a.name.firstName
  at(two, true)[0].name.firstName = at(two, false)[0].name.firstName
  const f = noIdentityFacts()
  auditFirstNames(w, f)
  assert.deepEqual([f.squads, f.sharedFirstNames], [pack.league.clubIds.length, 1])
})

test('countNames counts every clone created, living and retired, and each repeated name and pair of code and generation', () => {
  const w = createWorld(pack, { seed: 'harness-names', userClubId: pack.league.clubIds[0] })
  const clean = noIdentityFacts()
  countNames(w, clean)
  assert.deepEqual([clean.created, clean.living, clean.retired, clean.repeatedNames, clean.repeatedCodes], [680, 680, 0, 0, 0])
  const [a, b, c] = [1, 2, 3].map((id) => w.clones[id as CloneId])
  w.history.retired[a.id] = retireClone(a, 1)
  delete w.clones[a.id]
  b.name = { ...a.name }
  c.name = { ...a.name, firstName: 'Other' }
  const f = noIdentityFacts()
  countNames(w, f)
  assert.deepEqual([f.created, f.living, f.retired, f.repeatedNames, f.repeatedCodes], [680, 679, 1, 1, 2])
})

test('WM-134: after a rollover that sacked the user the harness accepts the first offer and counts the sacking', () => {
  const s = createCareer(pack, { seed: 'h-134', userClubId: pack.league.clubIds[0], coach: testCoach(pack) }) as Session
  applyCommand(s, { type: 'auto-complete-draft' })
  const [first, second] = [pack.league.clubIds[4], pack.league.clubIds[7]]
  s.world.userClubId = null   // the state a sacking leaves (WM-134), set by hand: the fixture's one division has no leaving place
  s.world.noClub = { league: 0, offers: [{ offerId: 12, clubId: first }, { offerId: 13, clubId: second }] }
  assert.deepEqual(answer(s), { type: 'accept-offer', offerId: 12 })
  assert.equal(afterRollover(s), true, 'a sacking')
  assert.equal(s.world.userClubId, first)
  assert.equal(s.world.noClub, undefined)
  assert.equal(afterRollover(s), false, 'no sacking with a club')
  assert.equal(s.world.userClubId, first)
})

test('the thread count is the one asked for, else the cores\' and the memory\'s, never under 1 nor above the jobs', () => {
  const GB = 2 ** 30
  assert.equal(threadCount({ jobs: 100, bytes: 0.6 * GB, cores: 4, free: 16 * GB }), 4, 'the cores')
  assert.equal(threadCount({ jobs: 100, bytes: THREAD_BYTES.worldLong, cores: 4, free: 4.5 * GB }), 1, 'a world long run in a 4.5 GB job')
  assert.equal(threadCount({ jobs: 100, bytes: THREAD_BYTES.worldLong, cores: 4, free: 8 * GB }), 2, 'the memory')
  assert.equal(threadCount({ jobs: 100, bytes: GB, cores: 4, free: 0.5 * GB }), 1, 'never under 1')
  assert.equal(threadCount({ jobs: 3, bytes: GB, cores: 8, free: 64 * GB }), 3, 'never above the jobs')
  assert.equal(threadCount({ jobs: 100, bytes: GB, requested: 6, cores: 2, free: GB }), 6, 'the count asked for')
  assert.equal(workersFromEnv({}), undefined)
  assert.equal(workersFromEnv({ BALANCE_WORKERS: '3' }), 3)
  assert.throws(() => workersFromEnv({ BALANCE_WORKERS: '0' }), /positive integer/)
  assert.throws(() => workersFromEnv({ BALANCE_WORKERS: 'two' }), /positive integer/)
})

