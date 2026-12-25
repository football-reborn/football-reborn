// Balance harness CLI (runtime-design §9.16, §15.6).
// node packages/engine/bin/balance.ts --seasons N --seed S [--workers J] [--pack runtime-pack.json] [--out dir]
// node packages/engine/bin/balance.ts --metrics report.json [--out dir] re-evaluate saved seasons
// node packages/engine/bin/balance.ts --long --runs R --years Y --seed S [--workers J] [--bands lifecycle|all] [--pack file] [--out dir]
// node packages/engine/bin/balance.ts --sliders --seasons N --seed S [--workers J] [--pack file] [--out dir]
// node packages/engine/bin/balance.ts --tactics --seasons N --seed S [--workers J] [--pack file] [--out dir]
// node packages/engine/bin/balance.ts --signal --seasons N --seed S [--workers J] [--pack file] [--out dir]
// --size K (long mode with --world): the world of WM-248's size K, 2, 3 or 4 leagues with an s when they keep their Liga
// Secunda (4s, the default, is today's world), the leagues those areas with most of the pack's clubs (defaultAreas); the bands
// read it through sizedBands, and the run prints WM-249's players of each role and coaches the size needs, measured on its draws.
// --world (season and long mode): the four-league world of 160 clubs with clubs.json's ex-players, the user's
// club the Mare Nostrum club with the most heritage (WM-114); the season bands read the Liga Prima division-seasons, WM-138 each
// Liga Secunda's, WM-126 gates every league's Liga Prima above its Liga Secunda at matchday 1, and WM-140 and WM-141 the cups; the
// coach bands (WM-225, WM-137) are judged on every seed at New Career in season mode and on every matchday 1 and rollover in long
// mode, where WORLD_LONG_TABLE judges each tier's long bands and the world's (WM-126, WM-139…WM-143). Without it the 20-club fixture plays, as before.
// Season mode plays N careers on seeds S…S+N−1, one season each, and judges the WM-17, WM-59…WM-66 and
// WM-76 bands on the mean over the seasons and the chain's WM-163, WM-167, WM-182, WM-183, WM-186 and WM-197 bands on its
// matches pooled, WM-61, WM-163's home, draw and away gaps and its slope from 100 seasons on (DEC-57, DEC-136); it writes
// <out>/latest.json and latest.md. Long mode plays
// R careers of Y seasons on seeds S…S+R−1 and judges the long-run bands (lifecycle only, or all); it
// writes <out>/long.json and long.md. Slider mode plays, on seeds S…S+N−1 from matchday 1, every club's season at neutral
// sliders and at each slider value in turn, J club-seasons at once in worker threads, and judges WM-58; it writes
// <out>/sliders.json and sliders.md. Tactics mode plays, on seeds S…S+N−1 from matchday 1, each fixture season with every league
// match replayed with each side's lineup placed by the coach's score and with each other formation, J seeds at once in worker
// threads, and judges WM-164; it writes <out>/tactics.json and tactics.md. Signal mode plays, on seeds S…S+N−1 from matchday 1, each
// fixture season with every league match forked at minute 60, and judges WM-165 and WM-166; it writes <out>/signal.json and signal.md. Without --pack the official almanac's
// runtime pack plays; the default out dir is reports/balance. The JSON holds no clock reading, so
// equal flags write equal files, whatever the worker count. Season and long mode play their careers (a seed each) on J worker threads,
// the results taken back in seed order (harness/threads.ts); without --workers, BALANCE_WORKERS, else as many as the cores and the
// memory allow (up to 4, leaving two cores free, and the memory left over one career's peak each); 1 plays them on the main thread. Exit 0 every judged band passes · 1 a band fails · 2 the pack or the
// metrics file cannot be read · 64 usage.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { ALMANAC_CLUBS_FILE, RUNTIME_VERSION, validateAlmanacClubs, type AlmanacClubs, type RuntimePack } from '@football-reborn/contract'
import { LONG_BANDS, SEASON_BANDS, WORLD_LONG_TABLE, sizedBands } from '../harness/bands.ts'
import { runLong, type LongFacts } from '../harness/long.ts'
import { runSeasons, runWorldSeasons, type SeasonMetrics } from '../harness/metrics.ts'
import { longJson, longMarkdown, longReport, seasonReport, toJson, toMarkdown, type LongReport, type SeasonReport } from '../harness/report.ts'
import { SETTINGS, runSliders, sliderReport, slidersJson, slidersMarkdown, type SliderReport } from '../harness/sliders.ts'
import { runSignal, signalJson, signalMarkdown, signalReport, type SignalReport } from '../harness/signal.ts'
import { runTactics, tacticsJson, tacticsMarkdown, tacticsReport, type TacticsReport } from '../harness/tactics.ts'
import { THREAD_BYTES, defaultWorkers, threadCount, workersFromEnv } from '../harness/threads.ts'
import { ROLES, WM37, WM137, WM225, buildPackIndex, defaultAreas, type PackIndex } from '../src/index.ts'

const pct = (x: number) => x / 100

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
/** the game's own data, the official almanac's, as `make runtime-pack` builds it. */
const OFFICIAL_RUNTIME = path.join(ROOT, 'build/runtime-pack.json')
const OFFICIAL_ALMANAC = path.join(ROOT, 'build/almanac')

class SetupError extends Error {}
class UsageError extends Error {}

const fingerprint = (bytes: Buffer) => crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16)

/** A runtime pack file; with none, the official almanac's. The fingerprint is of the runtime pack read. */
function loadPack(file = OFFICIAL_RUNTIME): PackIndex {
  if (file === OFFICIAL_RUNTIME && !fs.existsSync(file)) throw new SetupError(`${path.relative(ROOT, file)} is missing: run make runtime-pack`)
  const bytes = fs.readFileSync(file)
  const runtime = JSON.parse(bytes.toString('utf8')) as RuntimePack
  if (runtime?.runtimeVersion !== RUNTIME_VERSION) throw new SetupError(`${file}: runtimeVersion ${runtime?.runtimeVersion}, expected ${RUNTIME_VERSION}`)
  return buildPackIndex(runtime, fingerprint(bytes))
}

/** Each legend's pack clubs (WM-144), for the four-league world: the official almanac's clubs.json. */
function loadClubs(): AlmanacClubs {
  const file = path.join(OFFICIAL_ALMANAC, ALMANAC_CLUBS_FILE)
  const json = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown
  const errors = validateAlmanacClubs(json)
  if (errors.length) throw new SetupError(`${file}: ${errors.length} error(s), first: ${errors[0].message}`)
  return json as AlmanacClubs
}

function readMetrics(file: string): SeasonMetrics[] {
  const perSeason = (JSON.parse(fs.readFileSync(file, 'utf8')) as { perSeason?: unknown }).perSeason
  if (!Array.isArray(perSeason) || perSeason.length === 0) throw new SetupError(`${file}: no perSeason list`)
  return perSeason as SeasonMetrics[]
}

const positiveInt = (s: string, flag: string) => {
  const n = Number(s)
  if (!Number.isSafeInteger(n) || n < 1) throw new UsageError(`${flag} needs a positive integer, got ${s}`)
  return n
}

/** The worker count asked for: --workers, else BALANCE_WORKERS, else undefined. */
function requestedWorkers(v: Values): number | undefined {
  if (v.workers !== undefined) return positiveInt(v.workers as string, '--workers')
  try {
    return workersFromEnv()
  } catch (e) {
    throw new UsageError((e as Error).message)
  }
}

const USAGE = 'usage: balance.ts --seasons N --seed S [--world] [--workers J] [--pack file] [--out dir] | --metrics file [--out dir]'
  + ' | --long --runs R --years Y --seed S [--world [--size 2|3|4|2s|3s|4s]] [--workers J] [--bands lifecycle|all] [--pack file] [--out dir]'
  + ' | --sliders --seasons N --seed S [--workers J] [--pack file] [--out dir]'
  + ' | --tactics --seasons N --seed S [--workers J] [--pack file] [--out dir]'
  + ' | --signal --seasons N --seed S [--workers J] [--pack file] [--out dir]'
const cpuSeconds = (since: NodeJS.CpuUsage) => { const u = process.cpuUsage(since); return ((u.user + u.system) / 1e6).toFixed(1) }
const wall = (since: number) => `${((Date.now() - since) / 1000).toFixed(1)} s wall`

type Values = Record<string, string | boolean | undefined>
function checkUsage(v: Values): void {
  const given = (...keys: string[]) => keys.filter((k) => v[k] !== undefined)
  if (v.metrics !== undefined && given('seasons', 'seed', 'pack', 'long', 'runs', 'years', 'bands', 'world', 'sliders', 'tactics', 'signal', 'workers').length) throw new UsageError('--metrics takes only --out')
  if (v.sliders && given('long', 'world', 'tactics').length) throw new UsageError('--sliders plays the 20-club fixture, with neither --long, --world nor --tactics')
  if (v.tactics && given('long', 'world').length) throw new UsageError('--tactics plays the 20-club fixture, with neither --long nor --world')
  if (v.signal && given('long', 'world', 'sliders', 'tactics').length) throw new UsageError('--signal plays the 20-club fixture, with neither --long, --world, --sliders nor --tactics')
  if (v.long && given('seasons').length) throw new UsageError('--long takes --runs and --years, not --seasons')
  if (!v.long && given('runs', 'years', 'bands').length) throw new UsageError('--runs, --years and --bands need --long')
  if (v.size !== undefined && !(v.long && v.world)) throw new UsageError('--size needs --long and --world')
  if (v.size !== undefined && !/^[234]s?$/.test(v.size as string)) throw new UsageError(`--size is 2, 3 or 4 leagues with an s for Liga Secunda, got ${v.size}`)
  if (v.bands !== undefined && v.bands !== 'lifecycle' && v.bands !== 'all') throw new UsageError(`--bands is lifecycle or all, got ${v.bands}`)
}

/**
 * WM-249: the players of each role and the coaches a world needs, from a long world run on a pack that fills it: a role's DNA
 * in use at its fullest is its legends less the free ones at the draw with the fewest free (the season-1 draft and every youth draw,
 * the youth drawn counted free, intakePool), and the need keeps WM-137's 5 % free and the next draw's intake on top of it; the
 * coaches' at the matchday 1 with the fewest free, against WM-225's 5 %.
 */
function printNeeds(pack: PackIndex, facts: LongFacts, leagues: number, secunda: boolean): void {
  const w = facts.pooled.world!
  const roles = ROLES.map((r) => {
    const n = pack.dnaIdsByRole[r].length, free = Math.min(...w.draws.map((d) => d[r])), inUse = Math.round(n * (1 - free))
    const drawn = leagues * (secunda ? WM37.league.split : WM37.split)[r]
    return `${r} ${Math.ceil(Math.max(inUse / (1 - pct(WM137.minPct)), inUse + drawn))} (in use ${inUse} of ${n})`
  })
  const nc = pack.coachDnaIds.length, inUseC = Math.round(nc * (1 - Math.min(...w.md1.map((c) => c.coachDnaFree))))
  console.log(`balance: WM-249 need ${roles.join(', ')}; coaches ${Math.ceil(inUseC / (1 - pct(WM225.minPct)))} (in use ${inUseC} of ${nc})`)
}

function writeSliders(out: string, report: SliderReport): void {
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'sliders.json'), slidersJson(report))
  fs.writeFileSync(path.join(out, 'sliders.md'), slidersMarkdown(report))
  for (const r of report.rows) {
    const line = `${r.result} ${r.id} ${r.slider} ${r.value}, ${r.label}: ${r.figure} (band ${r.min}…${r.max})${r.judged ? '' : ' [printed, not judged]'}`
    if (r.result === 'FAIL' && r.judged) console.error(line)
    else console.log(line)
  }
  const judged = report.rows.filter((r) => r.judged)
  console.log(`balance: ${judged.filter((r) => r.result === 'PASS').length} of ${judged.length} judged slider rows pass → ${path.relative(process.cwd(), out) || '.'}/sliders.{json,md}`)
}

function writeTactics(out: string, report: TacticsReport): void {
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'tactics.json'), tacticsJson(report))
  fs.writeFileSync(path.join(out, 'tactics.md'), tacticsMarkdown(report))
  for (const r of report.rows) {
    const what = r.formation === undefined ? '' : ` ${r.formation === 'played' ? 'the one played' : r.formation}`
    const line = `${r.result} ${r.id}${what}, ${r.label}: ${r.figure}${r.se === undefined ? '' : ` ± ${r.se}`}${r.judged ? ` (band ${r.min}…${r.max})` : ' [printed, not judged]'}`
    if (r.result === 'FAIL' && r.judged) console.error(line)
    else console.log(line)
  }
  console.log(`balance: ${report.moved.toFixed(2)} clones moved a match, the result changed in ${(100 * report.changed).toFixed(1)}% of the league matches; the best other formation on the mean, ${report.bestMean.formation}, ${report.bestMean.change.toFixed(2)} points a season against the one played; each club-season's best ${report.bestGain.toFixed(2)}`)
  const judged = report.rows.filter((r) => r.judged)
  console.log(`balance: ${judged.filter((r) => r.result === 'PASS').length} of ${judged.length} judged tactics rows pass → ${path.relative(process.cwd(), out) || '.'}/tactics.{json,md}`)
}

function writeSignal(out: string, report: SignalReport): void {
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'signal.json'), signalJson(report))
  fs.writeFileSync(path.join(out, 'signal.md'), signalMarkdown(report))
  for (const r of report.rows) {
    const line = `${r.result} ${r.id}, ${r.label}: ${r.figure}${r.judged ? ` (band ${r.min}…${r.max})` : ' [printed, not judged]'}`
    if (r.result === 'FAIL' && r.judged) console.error(line)
    else console.log(line)
  }
  const judged = report.rows.filter((r) => r.judged)
  console.log(`balance: ${judged.filter((r) => r.result === 'PASS').length} of ${judged.length} judged signal rows pass → ${path.relative(process.cwd(), out) || '.'}/signal.{json,md}`)
}

function writeReport(out: string, report: SeasonReport | LongReport): void {
  fs.mkdirSync(out, { recursive: true })
  const [base, json, md] = report.mode === 'long' ? ['long', longJson(report), longMarkdown(report)] : ['latest', toJson(report), toMarkdown(report)]
  fs.writeFileSync(path.join(out, `${base}.json`), json)
  fs.writeFileSync(path.join(out, `${base}.md`), md)
  if (report.mode === 'season' && report.world) {
    const w = report.world, line = `${w.gapResult} WM-126 Liga Prima above its Liga Secunda at matchday 1, every league and seed: lowest gap ${w.lowestGap.toFixed(4)} (band above 0)`
    if (w.gapResult === 'FAIL') console.error(line)
    else console.log(line)
    for (const b of w.cups) {
      const cup = `${b.result} ${b.id} ${b.label}: ${b.value} (band ${b.min}…${b.max}; every season pooled)${b.judged ? '' : ' [printed, not judged]'}`
      if (b.result === 'FAIL' && b.judged) console.error(cup)
      else console.log(cup)
    }
    for (const b of w.secundaBands) {
      const line = `${b.result} ${b.id} ${b.label}, Liga Secunda: ${b.value} (DivisionId ${b.division}; band ${b.min}…${b.max}; each Liga Secunda's mean over the seeds)${b.judged ? '' : ' [printed, not judged]'}`
      if (b.result === 'FAIL' && b.judged) console.error(line)
      else console.log(line)
    }
    for (const b of w.coaches ?? []) {
      const coach = `${b.result} ${b.id} ${b.label}: ${b.value} (band ${b.min}…${b.max}; at New Career, every seed)`
      if (b.result === 'FAIL') console.error(coach)
      else console.log(coach)
    }
  }
  for (const b of report.mode === 'season' ? report.coachAttributes ?? [] : []) {
    const line = `${b.result} ${b.id} ${b.label}: ${b.value} (band ${b.min}…${b.max}; estimate ${b.estimate}, standard error ${b.se}, ${b.clubSeasons} club-seasons pooled)${b.judged ? '' : ' [printed, not judged]'}`
    if (b.result === 'FAIL' && b.judged) console.error(line)
    else console.log(line)
  }
  for (const b of report.bands) {
    const judged = 'judged' in b ? b.judged : true
    const inside = 'seasonsInside' in b ? b.seasonsInside : ('runSeasonsInside' in b ? b.runSeasonsInside : null)
    const line = `${b.result} ${b.id}${b.label ? ` ${b.label}` : ''}: ${b.value} (band ${b.min}…${b.max}${inside === null ? '' : `; ${Math.round(100 * inside)}% of ${report.mode === 'long' ? 'run-seasons' : 'seasons'} inside`})${judged ? '' : ' [printed, not judged]'}`
    if (b.result === 'FAIL' && judged) console.error(line)
    else console.log(line)
  }
  const judgedRows = report.bands.filter((b) => !('judged' in b) || b.judged)
  const gate = report.mode === 'season' && report.world
    ? [
      report.world.gapResult === 'PASS', ...report.world.cups.filter((b) => b.judged).map((b) => b.result === 'PASS'),
      ...report.world.secundaBands.filter((b) => b.judged).map((b) => b.result === 'PASS'), ...(report.world.coaches ?? []).map((b) => b.result === 'PASS'),
    ] : []
  if (report.mode === 'season') gate.push(...(report.coachAttributes ?? []).filter((b) => b.judged).map((b) => b.result === 'PASS'))
  const passed = judgedRows.filter((b) => b.result === 'PASS').length + gate.filter(Boolean).length
  console.log(`balance: ${passed} of ${judgedRows.length + gate.length} judged bands pass → ${path.relative(process.cwd(), out) || '.'}/${base}.{json,md}`)
}

export async function main(argv: string[]): Promise<number> {
  let values: Values
  try {
    values = parseArgs({
      args: argv, strict: true,
      options: {
        seasons: { type: 'string' }, seed: { type: 'string' }, pack: { type: 'string' }, metrics: { type: 'string' }, out: { type: 'string' },
        long: { type: 'boolean' }, runs: { type: 'string' }, years: { type: 'string' }, bands: { type: 'string' }, world: { type: 'boolean' }, size: { type: 'string' },
        sliders: { type: 'boolean' }, tactics: { type: 'boolean' }, signal: { type: 'boolean' }, workers: { type: 'string' },
      },
    }).values as Values
    checkUsage(values)
  } catch (e) {
    console.error(`balance: ${(e as Error).message}`)
    console.error(USAGE)
    return 64
  }
  const out = (values.out as string | undefined) ?? path.join(ROOT, 'reports/balance')
  let report: SeasonReport | LongReport
  try {
    const seed = () => positiveInt((values.seed as string | undefined) ?? '1', '--seed')
    if (values.sliders) {
      const seasons = positiveInt((values.seasons as string | undefined) ?? '1', '--seasons'), s = seed()
      const workers = requestedWorkers(values) ?? defaultWorkers()
      const pack = loadPack(values.pack as string | undefined), started = Date.now()
      const units = await runSliders({
        pack, seasons, seed: s, workers,
        onUnit: (done, total) => { if (done % 20 === 0 || done === total) console.log(`balance: ${done} of ${total} club-seasons done, ${((Date.now() - started) / 1000).toFixed(0)} s`) },
      })
      console.log(`balance: ${units.length} club-seasons × ${1 + SETTINGS.length} seasons on ${workers} worker${workers === 1 ? '' : 's'} in ${((Date.now() - started) / 1000).toFixed(0)} s`)
      const report = sliderReport({ units, seasons, seed: s, pack: pack.fingerprint })
      writeSliders(out, report)
      return report.pass ? 0 : 1
    } else if (values.tactics) {
      const seasons = positiveInt((values.seasons as string | undefined) ?? '40', '--seasons'), s = seed()
      const workers = requestedWorkers(values) ?? defaultWorkers()
      const pack = loadPack(values.pack as string | undefined), started = Date.now()
      const units = await runTactics({
        pack, seasons, seed: s, workers,
        onSeed: (done, total) => { if (done % 5 === 0 || done === total) console.log(`balance: ${done} of ${total} seeds done, ${((Date.now() - started) / 1000).toFixed(0)} s`) },
      })
      console.log(`balance: ${units.length} club-seasons on ${workers} worker${workers === 1 ? '' : 's'} in ${((Date.now() - started) / 1000).toFixed(0)} s`)
      const report = tacticsReport({ units, seasons, seed: s, pack: pack.fingerprint })
      writeTactics(out, report)
      return report.pass ? 0 : 1
    } else if (values.signal) {
      const seasons = positiveInt((values.seasons as string | undefined) ?? '36', '--seasons'), s = seed()
      const workers = requestedWorkers(values) ?? defaultWorkers()
      const pack = loadPack(values.pack as string | undefined), started = Date.now()
      const units = await runSignal({
        pack, seasons, seed: s, workers,
        onSeed: (done, total) => { if (done % 5 === 0 || done === total) console.log(`balance: ${done} of ${total} seeds done, ${((Date.now() - started) / 1000).toFixed(0)} s`) },
      })
      const report = signalReport({ units, seasons, seed: s, pack: pack.fingerprint })
      writeSignal(out, report)
      return report.pass ? 0 : 1
    } else if (values.metrics !== undefined) {
      const file = values.metrics as string
      report = seasonReport({ perSeason: readMetrics(file), bands: SEASON_BANDS, seed: null, pack: `metrics ${path.basename(file)}` })
    } else if (values.long) {
      const runs = positiveInt((values.runs as string | undefined) ?? '10', '--runs'), years = positiveInt((values.years as string | undefined) ?? '30', '--years')
      const s = seed(), pack = loadPack(values.pack as string | undefined), clubs = values.world ? loadClubs() : undefined
      const key = (values.size as string | undefined) ?? '4s', leagues = Number(key[0]), secunda = key.endsWith('s')
      const size = key === '4s' ? undefined : { areas: defaultAreas(pack.pack, leagues), secunda }
      if (size) console.log(`balance: WM-248 size ${key}, the areas ${size.areas.join(', ')}`)
      const cpu = process.cpuUsage(), rollovers: number[] = [], started = Date.now()
      const threads = threadCount({ jobs: runs, bytes: clubs ? THREAD_BYTES.worldLong : THREAD_BYTES.long, requested: requestedWorkers(values) })
      const facts = await runLong({
        pack, runs, years, seed: s, clubs, ...(size ? { size } : {}), threads, onRun: (r) => console.log(`balance: run ${r} of ${runs} done, ${cpuSeconds(cpu)} s CPU so far`),
        onRollover: (ms) => rollovers.push(ms),
      })
      console.log(`balance: ${runs} × ${years} seasons in ${cpuSeconds(cpu)} s CPU, ${wall(started)} on ${threads} thread${threads === 1 ? '' : 's'}`)
      if (rollovers.length) {
        const sorted = [...rollovers].sort((a, b) => a - b), mean = rollovers.reduce((x, y) => x + y, 0) / rollovers.length
        console.log(`balance: ${rollovers.length} rollovers, thread CPU mean ${mean.toFixed(0)} ms, median ${sorted[sorted.length >> 1].toFixed(0)} ms, max ${sorted.at(-1)!.toFixed(0)} ms`)
      }
      if (values.world) console.log(`balance: the harness's club sacked at ${facts.sackings} of ${runs * (years - 1)} rollovers (WM-134)`)
      const sized = sizedBands(WORLD_LONG_TABLE, { leagues, secunda })
      for (const b of sized.ruledOut) console.log(`n/a ${b.id} ${b.label}: no Liga Secunda in a world of size ${key} (WM-248)`)
      if (values.world) printNeeds(pack, facts, leagues, secunda)
      report = longReport({ facts, bands: values.world ? sized.bands : LONG_BANDS, judged: (values.bands as 'lifecycle' | 'all' | undefined) ?? 'all', runs, years, seed: s, pack: pack.fingerprint, world: values.world === true })
    } else {
      const seasons = positiveInt((values.seasons as string | undefined) ?? '20', '--seasons'), s = seed()
      const pack = loadPack(values.pack as string | undefined)
      const cpu = process.cpuUsage(), started = Date.now()
      const threads = threadCount({ jobs: seasons, bytes: values.world ? THREAD_BYTES.world : THREAD_BYTES.season, requested: requestedWorkers(values) })
      const on = `on ${threads} thread${threads === 1 ? '' : 's'}`
      if (values.world) {
        const world = await runWorldSeasons({ pack, clubs: loadClubs(), seasons, seed: s, threads, onSeason: (i) => console.log(`balance: world season ${i} of ${seasons} done, ${cpuSeconds(cpu)} s CPU so far`) })
        console.log(`balance: ${seasons} four-league seasons in ${cpuSeconds(cpu)} s CPU, ${wall(started)} ${on}`)
        report = seasonReport({ world, bands: SEASON_BANDS, seed: s, pack: pack.fingerprint })
      } else {
        const perSeason = await runSeasons({ pack, seasons, seed: s, threads })
        console.log(`balance: ${seasons} seasons in ${cpuSeconds(cpu)} s CPU, ${wall(started)} ${on}`)
        report = seasonReport({ perSeason, bands: SEASON_BANDS, seed: s, pack: pack.fingerprint })
      }
    }
  } catch (e) {
    if (!(e instanceof SetupError || e instanceof UsageError || e instanceof SyntaxError || (e as NodeJS.ErrnoException).code === 'ENOENT')) throw e
    console.error(`balance: ${(e as Error).message}`)
    return e instanceof UsageError ? 64 : 2
  }
  writeReport(out, report)
  return report.pass ? 0 : 1
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2))
