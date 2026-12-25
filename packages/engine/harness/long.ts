// Long mode of the balance harness (runtime-design §9.16, world-model §13, §20, §22 and §23): R careers of Y
// seasons through the career API with the WM-114 policy. Each season's figures are read at matchday 1
// (WM-50, WM-67, WM-116), over the season (WM-115), at season end (WM-117…WM-121) or from the season's transfer
// news (WM-118, WM-122); WM-77, WM-81, WM-82, WM-119's run below Cr 0 and WM-150 pool their facts over the run, and in the
// four-league world WM-126's gaps, WM-139's promotions and entries, the cups (WM-140, WM-141), the coach facts and WM-287's
// board facts.
// Definitions follow `reportLong`, `ecoSeason` and `worldLongReport` in scripts/world-model-measure.ts.
import type { AlmanacClubs } from '@football-reborn/contract'
import {
  CATEGORY_SLICE, LEAGUE_SIZE, ROLES, WM34, WM39, WM41, WM50, WM77, WM79, WM81, WM82, WM91, WM127, WM128, WM147,
  applyCommand, clubIdsOf, coachRetireProbability, conditionFactor, currentAttributes, divisionOf, divisionTier, draftScore, finalTables, formationLineup, freeAgents, fundamentalValue,
  hasSecunda, leagueDivisions, lineupMeans, nextStep, recoveryRate, revenueK, schedule, seasonPoint,
  type CloneId, type ClubId, type Command, type DivisionId, type LeagueMeans, type PackIndex, type Session, type VisibleCategory, type World, type WorldSize,
} from '../src/index.ts'
import { inside, type LongBand } from './bands.ts'
import { onThreads, type SeedJob } from './threads.ts'
import {
  answer, apply, coachFacts, coachMetrics, cupFacts, cupMetrics, harnessCareer, intakePool, opening, seasonFacts, seasonMetrics, tierGaps, type CoachFacts, type CupFacts,
} from './metrics.ts'

/** One season of one run; in the four-league world one per division, `division` its DivisionId. */
export interface LongSeason {
  run: number; season: number; division?: DivisionId
  tier?: number            // the world: 0 a Liga Prima, 1 a Liga Secunda (divisionTier); a league without Liga Secunda plays only tier 0 
  leagueStrength: number   // WM-67: ln(Ō / Ō₁) + ln(R̄s / R̄s₁) of the 4-4-2 auto-lineups at matchday 1
  meanAge: number          // WM-67: eligible clones at clubs
  minSquad: number; maxSquad: number
  talentTop3: number       // WM-50
  strengthSd: number       // WM-116
  goalsPerMatch: number; homeShare: number; drawShare: number; awayShare: number; championPoints: number; lastPoints: number   // WM-115
  wageRevenue: number      // WM-117: Σ wagesK / Σ revenueK (media equal, popularity and merit shares + tickets) of the clubs' season ledgers at season end
  revenueTop: number       // WM-119: the richest club's season revenue / the median club's
  signings: number         // WM-118: purchase, free-agent and upkeep items of the season's news (its rollover, summer and winter) into the clubs, per club
  purchases: number        // WM-118: purchase items of the season's news into the clubs, per club (information)
  aiShare: number          // WM-118: the share of those purchases with neither side world.userClubId; 1 with none, as the reference
  popularitySd: number     // WM-120: population sd of the clubs' popularity at season end, after WM-104's step
  valueCorr: number        // WM-121: corr(ln M, ln V*) over the eligible clones at the clubs at season end (M marketValueK, V* fundamentalValue)
  valueDev: number         // WM-121: exp(median |ln M − ln V*|) − 1 over the same clones, the reference's median |M / V* − 1|
  expiries: number         // WM-122: expiry items of the season's news (the rollover before it) from the clubs, per club
  freeAgents: number       // WM-122: eligible clones with no club at summer-window day 1, after every club's upkeep, × 20 / the world's clubs
  worldAiShare?: number    // WM-143, the four-league world: the share of the season's purchases with neither side world.userClubId, over every club
  revenueRatio?: number    // WM-142, a Liga Prima's row: the median revenue of its clubs over the median of its league's Liga Secunda clubs, at season end
}
/**
 * WM-150 over one run: the clones it created, those living and retired at its end, and the band's counts.
 * Names are counted over the living and the retired; numbers and living DNA after every window. After
 * every window too, as information for the chronicle: the eligible squads, and those in which two clones
 * share a first name; and for WM-41, those outside its range, and the smallest and largest (0 before any).
 */
export interface IdentityFacts {
  created: number; living: number; retired: number
  repeatedNames: number; repeatedCodes: number; twoLiving: number; shirtClashes: number; shirtOutside: number
  squads: number; sharedFirstNames: number; squadsOutside: number; squadMin: number; squadMax: number
}
/** WM-287: one season's sackings in the four-league world, by tier (0 the Liga Prima, 1 the Liga Secunda). */
export interface BoardFacts {
  season: number
  clubs: [number, number]          // the clubs of each tier this season
  inSeason: [number, number]       // sackings after a league matchday (matchday not null) at clubs of each tier
  review: [number, number]         // sackings at the season-end review (matchday null) at clubs of each tier
  firstHalf: number                // in-season sackings after matchdays 1–19
  lastThird: number                // in-season sackings with the club 14th–20th at the sacking (`place`)
  bottom: [number, number]         // the clubs finishing 18th–20th of each tier
  bottomSacked: [number, number]   // of those, the clubs with an in-season sacking this season
  tenure: number[]                 // from season 6 on: each sacking's (in-season and review) `matches / 38`
}
/**
 * Facts pooled over the run: WM-77 shares above the base curve, WM-81 start shares, WM-82 age-34 starters, WM-150 per run; in the
 * four-league world, the coach facts at every matchday 1, WM-137's free legends of each role at the season-1 draft (read at
 * matchday 1) and at every youth draw (intakePool), the coaches retired over every rollover against the count the coach
 * table (WM-223) expects at their ages (WM-225), WM-126's gap of each league at every matchday 1 (tierGaps), WM-139's place of
 * each promoted club in its first Liga Prima season and of each entering club in its first season (1 the champion), and every
 * season's cup facts (WM-140, WM-141).
 */
export interface LongPooled {
  negativeRun: number   // WM-119: the most consecutive matchdays below Cr 0 of any club of the world (finance.negativeMatchdays after every matchday)
  debtRun: number       // WM-241: the most consecutive matchdays below the Accord's line of any club with no sale (finance.debtMatchdays after every matchday)
  valueTop: number[]    // WM-235: each season end's most valuable eligible clone at the clubs of the world, Cr M
  development: { regular: number[]; rare: number[] }
  workload: { prime: number[]; old: number[] }
  fatigue: { load: number; recovery: number; rotated: number }[]
  identity: IdentityFacts[]
  world?: {
    md1: CoachFacts[]; draws: Record<'P' | 'D' | 'M' | 'F', number>[]; retired: number; expected: number
    gaps: { season: number; gaps: number[] }[]; promoted: number[]; entered: number[]; cups: CupFacts[]; boards: BoardFacts[]
    leagues?: number   // the world's leagues; WM-126's gaps give them only with Liga Secunda
  }
}
export interface LongFacts { seasons: LongSeason[]; pooled: LongPooled; sackings?: number }   // sackings: the rollovers at which the harness's club left the world (WM-134)

const OUTFIELD: readonly VisibleCategory[] = ['technical', 'physical', 'mental', 'tactical']
const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
const ageIn = (world: World, birthSeason: number) => world.season - birthSeason

// WM-77: mean over the four outfield categories of current / base − 1, base = the WM-5 curve without development.
function developmentShare(session: Session, id: CloneId): number {
  const clone = session.world.clones[id]
  const current = session.derived.clones.get(id)!.current
  const base = currentAttributes({ ...clone, development: { growthYears: 0, declineDelay: 0, e30: 0, spared: { technical: 0, mental: 0, tactical: 0 } } }, seasonPoint(session.world))
  return mean(OUTFIELD.map((cat) => {
    const [lo, hi] = CATEGORY_SLICE[cat]
    let dev = 0, ref = 0
    for (let k = lo; k < hi; k++) { dev += current[k]; ref += base[k] }
    return dev / ref - 1
  }))
}

// WM-50: share of the league's top-draftScore eligible clones held by the clubs holding most of them; `clubs` the division's in the world.
function talentTop3(session: Session, clubs?: ReadonlySet<ClubId>): number {
  const { world, derived } = session
  const top = Object.values(world.clones).filter((c) => c.clubId !== null && (!clubs || clubs.has(c.clubId)) && ageIn(world, c.birthSeason) >= WM39.eligibleAge)
    .sort((a, b) => draftScore(world, derived, b.id) - draftScore(world, derived, a.id) || a.id - b.id).slice(0, WM50.top)
  const per = new Map<ClubId, number>()
  for (const c of top) per.set(c.clubId!, (per.get(c.clubId!) ?? 0) + 1)
  return [...per.values()].sort((a, b) => b - a).slice(0, WM50.clubs).reduce((t, x) => t + x, 0) / WM50.top
}

interface MatchdayOne { means: LeagueMeans; meanAge: number; minSquad: number; maxSquad: number; talentTop3: number }
// WM-77's clones aged 23 at matchday 1, into `pooled`, over every club of the world.
function developmentAt23(session: Session, starts: ReadonlyMap<CloneId, Map<number, number>>, pooled: LongPooled): void {
  const { world } = session
  for (const c of Object.values(world.clones)) {
    if (ageIn(world, c.birthSeason) !== WM77.age || c.role === 'P') continue
    const log = starts.get(c.id)
    const years = Array.from({ length: WM77.toAge - WM77.fromAge + 1 }, (_, i) => log?.get(WM77.fromAge + i))
    if (years.some((x) => x === undefined)) continue
    const share = (years as number[]).reduce((t, x) => t + x, 0) / (years.length * WM34.matchdays)
    if (share >= WM77.regularPct / 100) pooled.development.regular.push(developmentShare(session, c.id))
    else if (share <= WM77.rarePct / 100) pooled.development.rare.push(developmentShare(session, c.id))
  }
}
// WM-50, WM-67 at matchday 1 over the fixture's clubs, or over one division's in the world.
function matchdayOne(session: Session, division?: DivisionId): MatchdayOne {
  const { world, derived } = session
  const clubs = division === undefined ? clubIdsOf(world) : world.divisions[division].clubIds
  const squads = clubs.map((k) => Object.values(world.clones).filter((c) => c.clubId === k && ageIn(world, c.birthSeason) >= WM39.eligibleAge))
  const ages = squads.flat().map((c) => ageIn(world, c.birthSeason))
  const lineup = (k: ClubId) => formationLineup(world, derived, k, '4-4-2', division === undefined ? { rotation: true } : { rotation: true, competition: division })
  return {
    means: lineupMeans(world, derived, clubs.map(lineup)),
    meanAge: mean(ages), minSquad: Math.min(...squads.map((q) => q.length)), maxSquad: Math.max(...squads.map((q) => q.length)),
    talentTop3: talentTop3(session, division === undefined ? undefined : new Set(clubs)),
  }
}

const median = (xs: readonly number[]) => { const v = [...xs].sort((a, b) => a - b); return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2 }

type EconomyFacts = Pick<LongSeason, 'wageRevenue' | 'revenueTop' | 'signings' | 'purchases' | 'aiShare' | 'popularitySd' | 'valueCorr' | 'valueDev' | 'expiries'>
/**
 * WM-117…WM-122 at season end over the fixture's clubs, or over one division's in the world, as `ecoSeason` reads them: the
 * season ledgers and popularity after the summary (WM-100, WM-104), the market values of the clubs' eligible clones, and the
 * transfer news of the season, its rollover's expiries and upkeep included (WM-113).
 */
function economyFacts(session: Session, division?: DivisionId): EconomyFacts {
  const { world, derived } = session
  const clubs = division === undefined ? clubIdsOf(world) : world.divisions[division].clubIds
  const held = new Set(clubs), n = clubs.length
  const ledgers = clubs.map((k) => world.clubs[k].finance.season)
  const revenue = ledgers.map(revenueK)
  const news = (world.news ?? []).filter((x) => x.season === world.season)
  const joined = news.filter((x) => x.toClubId !== null && held.has(x.toClubId) && (x.kind === 'purchase' || x.kind === 'free-agent' || x.kind === 'upkeep'))
  const bought = joined.filter((x) => x.kind === 'purchase')
  const popularity = clubs.map((k) => world.clubs[k].popularity), pop = mean(popularity)
  const values = Object.values(world.clones).filter((c) => c.clubId !== null && held.has(c.clubId) && ageIn(world, c.birthSeason) >= WM39.eligibleAge)
    .map((c) => ({ m: Math.log(c.marketValueK), v: Math.log(fundamentalValue(world, derived, c.id)) }))
  const mm = mean(values.map((x) => x.m)), mv = mean(values.map((x) => x.v))
  const cov = values.reduce((t, x) => t + (x.m - mm) * (x.v - mv), 0)
  const corr = cov / Math.sqrt(values.reduce((t, x) => t + (x.m - mm) ** 2, 0) * values.reduce((t, x) => t + (x.v - mv) ** 2, 0))
  const dev = values.map((x) => Math.abs(x.m - x.v)).sort((a, b) => a - b)
  return {
    wageRevenue: ledgers.reduce((t, l) => t + l.wagesK, 0) / revenue.reduce((t, x) => t + x, 0),
    revenueTop: Math.max(...revenue) / median(revenue),
    signings: joined.length / n, purchases: bought.length / n,
    aiShare: aiShareOf(world, held),
    popularitySd: Math.sqrt(mean(popularity.map((p) => (p - pop) ** 2))),
    valueCorr: corr, valueDev: Math.exp(dev[Math.floor(dev.length / 2)]) - 1,
    expiries: news.filter((x) => x.kind === 'expiry' && x.fromClubId !== null && held.has(x.fromClubId)).length / n,
  }
}

// WM-118 and WM-143: the share of the season's purchases into `held`'s clubs with neither side world.userClubId; 1 with none, as the reference.
function aiShareOf(world: World, held: ReadonlySet<ClubId>): number {
  const bought = (world.news ?? []).filter((x) => x.season === world.season && x.kind === 'purchase' && x.toClubId !== null && held.has(x.toClubId))
  const user = world.userClubId
  return bought.length ? bought.filter((x) => x.fromClubId !== user && x.toClubId !== user).length / bought.length : 1
}

// WM-142: per league, the median Liga Prima club's season revenue over the median Liga Secunda club's, at season end.
function revenueRatios(world: World): number[] {
  const med = (k: DivisionId) => median(world.divisions[k].clubIds.map((c) => revenueK(world.clubs[c].finance.season)))
  return world.leagues.map((_, l) => { const [prima, secunda] = leagueDivisions(world, l); return med(prima) / med(secunda) })
}

// The starters of matchday `md` in every division, read from the season's results.
function startersOf(world: World, md: number): CloneId[] {
  return world.seasonState.divisions.flatMap((st) => schedule(st.positions).filter((f) => f.matchday === md).flatMap((f) => {
    const r = st.results[f.index]!
    return [...r.lineups.home.starters, ...r.lineups.away.starters]
  }))
}

export const noIdentityFacts = (): IdentityFacts => ({
  created: 0, living: 0, retired: 0, repeatedNames: 0, repeatedCodes: 0, twoLiving: 0, shirtClashes: 0, shirtOutside: 0,
  squads: 0, sharedFirstNames: 0, squadsOutside: 0, squadMin: 0, squadMax: 0,
})

/**
 * WM-14 and WM-147 at one point of a run, added to `f`: a second living clone of a DNA; a number already
 * worn in the club; a clone at a club with no number in 1–99, or a number held with no club.
 */
export function auditIdentity(world: World, f: IdentityFacts): void {
  const living = new Set<number>()
  const worn = new Map<ClubId, Set<number>>()
  for (const c of Object.values(world.clones)) {
    if (living.has(c.dnaId)) f.twoLiving++
    living.add(c.dnaId)
    if (c.clubId === null) { if (c.shirt !== null) f.shirtOutside++; continue }
    if (c.shirt === null || c.shirt < WM147.min || c.shirt > WM147.max) { f.shirtOutside++; continue }
    const club = worn.get(c.clubId) ?? new Set<number>()
    if (club.has(c.shirt)) f.shirtClashes++
    club.add(c.shirt)
    worn.set(c.clubId, club)
  }
}

/**
 * Each club's eligible squad (WM-39) counts once into `f.squads`, into `f.sharedFirstNames` when two of its clones share a
 * first name, and into `f.squadsOutside` when it holds fewer or more than WM-41 allows; `f.squadMin` and `f.squadMax` keep
 * the smallest and the largest.
 */
export function auditFirstNames(world: World, f: IdentityFacts): void {
  for (const k of clubIdsOf(world)) {
    const names = Object.values(world.clones)
      .filter((c) => c.clubId === k && ageIn(world, c.birthSeason) >= WM39.eligibleAge).map((c) => c.name.firstName)
    f.squads++
    if (new Set(names).size < names.length) f.sharedFirstNames++
    if (names.length < WM41.min || names.length > WM41.max) f.squadsOutside++
    f.squadMin = f.squads === 1 ? names.length : Math.min(f.squadMin, names.length)
    f.squadMax = Math.max(f.squadMax, names.length)
  }
}

/** WM-145 and WM-146 at the end of a run, into `f`: every name and pair of code and generation seen twice. */
export function countNames(world: World, f: IdentityFacts): void {
  const names = [...Object.values(world.clones), ...Object.values(world.history.retired)].map((c) => c.name)
  const repeats = (keys: string[]) => keys.length - new Set(keys).size
  f.created = world.nextCloneId - 1
  f.living = Object.keys(world.clones).length
  f.retired = Object.keys(world.history.retired).length
  f.repeatedNames = repeats(names.map((n) => `${n.firstName} ${n.dnaCode}-${n.generation}`))
  f.repeatedCodes = repeats(names.map((n) => `${n.dnaCode}-${n.generation}`))
}

function send(session: Session, cmd: Command): void {
  const r = applyCommand(session, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

import { afterRollover, passDeadline } from '../src/index.ts'
export { afterRollover, passDeadline }

/**
 * One career of `years` seasons on `seed`. Between seasons the harness sends `continue`, answers the
 * youth picks by the AI rule, accepts the first offer after a sacking (WM-134), applies AI upkeep to the user's club on summer-window day 1 and passes
 * the summer deadline with a short squad as an AI club does (WM-114, `passDeadline`). `onRollover` receives the thread CPU
 * time in ms of each season end, from `continue` to summer-window day 1 (runtime-design §19.8).
 * `observe` sees the session at matchday 1 of every season, before it is played. With `clubs` the career plays the four-league
 * world (harnessCareer): each season gives one row per division, its WM-67 strength against its own season-1 level, its
 * squads, WM-50, WM-115 and WM-117…WM-122 over its clubs (WM-122's free agents over the world's one pool, scaled to 20 clubs),
 * WM-143's AI-to-AI share over the world's purchases and, on a Liga Prima's row, WM-142's revenue ratio of its league;
 * WM-77, WM-81, WM-82, WM-119's run below Cr 0 and WM-150 read every club of the world, and the world's pooled facts
 * (LongPooled) WM-126, WM-139, WM-140 and WM-141.
 */
export function playCareer(
  pack: PackIndex, seed: string, years: number, run: number, observe?: (session: Session) => void, clubs?: AlmanacClubs, onRollover?: (ms: number) => void,
  size?: WorldSize,
): LongFacts {
  const session = harnessCareer(pack, seed, clubs, size)
  session.harness = { userAi: true }   // WM-114: the user's club under the whole AI rule
  const divisions: (DivisionId | undefined)[] = clubs ? session.world.divisions.map((_, k) => k) : [undefined]
  const out: LongFacts = { seasons: [], pooled: { negativeRun: 0, debtRun: 0, valueTop: [], development: { regular: [], rare: [] }, workload: { prime: [], old: [] }, fatigue: [], identity: [] }, sackings: 0 }
  if (clubs) out.pooled.world = noWorldFacts()
  const starts = new Map<CloneId, Map<number, number>>()   // season starts by whole age, for WM-77
  const identity = noIdentityFacts()
  const refs = new Map<DivisionId | undefined, LeagueMeans>()
  let promoted: ClubId[] = [], entered: ClubId[] = []   // WM-139: the clubs the last rollover moved up and brought in
  for (let y = 1; y <= years; y++) {
    if (y > 1) {
      const coaches = Object.values(session.world.coaches ?? {}).map((c) => ({ id: c.id, birthSeason: c.birthSeason }))
      const tier = clubs ? new Map(clubIdsOf(session.world).map((k) => [k, divisionTier(session.world, divisionOf(session.world, k))])) : null
      let cpu = onRollover && process.threadCpuUsage()
      send(session, { type: 'continue' })
      const part = cpu && process.threadCpuUsage(cpu)
      out.pooled.world?.draws.push(intakePool(session))   // WM-137 at the youth draw, outside the rollover's time
      cpu = onRollover && process.threadCpuUsage()
      while (session.world.phase.kind === 'season-end') send(session, answer(session))
      if (cpu && part) { const u = process.threadCpuUsage(cpu); onRollover!((part.user + part.system + u.user + u.system) / 1000) }
      const w = out.pooled.world, now = session.world
      if (w) for (const c of coaches) {   // WM-223 draws each coach at his age in the new season
        if (!now.coaches?.[c.id]) w.retired++
        w.expected += coachRetireProbability(now.season - c.birthSeason)
      }
      if (afterRollover(session)) out.sackings!++
      if (tier) {
        promoted = clubIdsOf(now).filter((k) => tier.get(k) === 1 && divisionTier(now, divisionOf(now, k)) === 0)
        entered = clubIdsOf(now).filter((k) => !tier.has(k))
      }
    }
    let md1: MatchdayOne[] | null = null
    let start: ReturnType<typeof opening>[] | null = null
    let first: CloneId[] = []
    let free: number | null = null   // WM-122: read at the opening of summer-window day 1, before its first command
    const tracked = new Map<CloneId, { sum: number }>()     // WM-82: age-34 first-choice clones
    for (;;) {
      const step = nextStep(session, 'season-end')
      if ('stop' in step && step.stop !== 'decision') break
      if ('stop' in step && passDeadline(session)) continue
      const cmd = 'stop' in step ? answer(session) : step
      const phase = session.world.phase
      if (phase.kind === 'summer-window' && phase.day === 1 && free === null) {
        free = (freeAgents(session.world).length * LEAGUE_SIZE) / clubIdsOf(session.world).length
      }
      if (phase.kind === 'matchday' && phase.next === 1 && !md1) {
        developmentAt23(session, starts, out.pooled)
        md1 = divisions.map((k) => matchdayOne(session, k))
        start = divisions.map((k) => (k === undefined ? opening(session) : opening(session, k)))
        divisions.forEach((k, i) => { if (!refs.has(k)) refs.set(k, md1![i].means) })
        const facts = out.pooled.world && coachFacts(session)
        if (facts) {
          out.pooled.world!.md1.push(facts)
          if (y === 1) out.pooled.world!.draws.push(facts.dnaFree)
          if (hasSecunda(session.world)) out.pooled.world!.gaps.push({ season: session.world.season, gaps: tierGaps(session) })
          out.pooled.world!.leagues = session.world.leagues.length
        }
        observe?.(session)
      }
      if (cmd.type !== 'play-matchday' || phase.kind !== 'matchday') { apply(session, cmd); continue }
      const md = phase.next
      if (md === 1 || md === WM91.winterAfterMatchday + 1) {   // after each window
        auditIdentity(session.world, identity)
        auditFirstNames(session.world, identity)
      }
      const before = new Map<CloneId, number>()
      for (const c of Object.values(session.world.clones)) if (md === 1 || tracked.has(c.id)) before.set(c.id, c.condition)
      apply(session, cmd)
      for (const k of clubIdsOf(session.world)) out.pooled.negativeRun = Math.max(out.pooled.negativeRun, session.world.clubs[k].finance.negativeMatchdays)
      for (const k of clubIdsOf(session.world)) out.pooled.debtRun = Math.max(out.pooled.debtRun, session.world.clubs[k].finance.debtMatchdays ?? 0)
      const xi = startersOf(session.world, md)
      if (md === 1) {
        first = xi
        for (const id of xi) if (ageIn(session.world, session.world.clones[id].birthSeason) === WM82.age) tracked.set(id, { sum: 0 })
      }
      for (const id of xi) { const t = tracked.get(id); if (t) t.sum += conditionFactor(before.get(id)!) }
    }
    if (!md1 || !start || free === null) throw new Error('the season ended before matchday 1 or without a summer window')
    const { world } = session, freeAtWindow = free
    out.pooled.valueTop.push(valueTopM(world))
    const w = out.pooled.world
    const worldFacts = w ? { worldAiShare: aiShareOf(world, new Set(clubIdsOf(world))) } : {}
    const ratios = w && hasSecunda(world) ? revenueRatios(world) : []
    if (w) {
      const tables = finalTables(world), place = (k: ClubId) => tables[divisionOf(world, k)].indexOf(k) + 1
      w.promoted.push(...promoted.map(place))
      w.entered.push(...entered.map(place))
      w.cups.push(cupFacts(session))
      w.boards.push(boardFacts(world, tables))
    }
    divisions.forEach((k, i) => {
      const m = seasonMetrics(seasonFacts(session, seed, start![i], new Map(), k ?? 0)), d = md1![i], ref = refs.get(k)!
      out.seasons.push({
        run, season: world.season, ...(k === undefined ? {} : { division: k, tier: divisionTier(world, k) }),
        leagueStrength: Math.log(d.means.offence / ref.offence) + Math.log(d.means.resistance / ref.resistance),
        meanAge: d.meanAge, minSquad: d.minSquad, maxSquad: d.maxSquad, talentTop3: d.talentTop3, strengthSd: m.strengthSd,
        goalsPerMatch: m.goalsPerMatch, homeShare: m.homeShare, drawShare: m.drawShare, awayShare: m.awayShare,
        championPoints: m.championPoints, lastPoints: m.lastPoints, ...economyFacts(session, k), freeAgents: freeAtWindow, ...worldFacts,
        ...(k !== undefined && hasSecunda(world) && divisionTier(world, k) === 0 ? { revenueRatio: ratios[world.leagues.findIndex((_, l) => leagueDivisions(world, l)[0] === k)] } : {}),
      })
    })
    const share = (lo: number, hi: number) => {
      const g = first.filter((id) => { const a = ageIn(world, world.clones[id].birthSeason); return a >= lo && a <= hi })
      return g.length ? mean(g.map((id) => world.clones[id].seasonStats.starts / WM34.matchdays)) : NaN
    }
    out.pooled.workload.prime.push(share(WM81.prime.from, WM81.prime.to))
    const old = share(WM81.oldFrom, Infinity)
    if (!Number.isNaN(old)) out.pooled.workload.old.push(old)
    for (const [id, t] of tracked) {
      const c = world.clones[id]
      if (c.seasonStats.starts === 0) continue
      out.pooled.fatigue.push({ load: session.derived.clones.get(id)!.load, recovery: recoveryRate(c, world.season), rotated: t.sum / c.seasonStats.starts })
    }
    for (const id of starts.keys()) if (!world.clones[id]) starts.delete(id)
    for (const c of Object.values(world.clones)) {
      const age = ageIn(world, c.birthSeason)
      if (age < WM39.eligibleAge) continue
      if (!starts.has(c.id)) starts.set(c.id, new Map())
      starts.get(c.id)!.set(age, c.seasonStats.starts)
    }
  }
  countNames(session.world, identity)
  out.pooled.identity.push(identity)
  return out
}

/** WM-235: the most valuable eligible clone at the clubs of the world at season end, Cr M. */
function valueTopM(world: World): number {
  const held = new Set(clubIdsOf(world))
  let top = 0
  for (const c of Object.values(world.clones)) {
    if (c.clubId !== null && held.has(c.clubId) && ageIn(world, c.birthSeason) >= WM39.eligibleAge) top = Math.max(top, c.marketValueK)
  }
  return top / 1000
}

// WM-287: the season's board facts from history and the final tables; the rollover has not run, so a club's tier is read now.
function boardFacts(world: World, tables: ClubId[][]): BoardFacts {
  const clubs: [number, number] = [0, 0], bottom: [number, number] = [0, 0], bottomSacked: [number, number] = [0, 0]
  const inSeason: [number, number] = [0, 0], review: [number, number] = [0, 0]
  const bottomClubs: ClubId[] = []
  for (let d = 0; d < world.divisions.length; d++) {
    const t = divisionTier(world, d)
    if (t !== 0 && t !== 1) continue
    clubs[t] += world.divisions[d].clubIds.length
    tables[d].forEach((k, i) => { if (i + 1 >= 18 && i + 1 <= 20) { bottom[t]++; bottomClubs.push(k) } })
  }
  let firstHalf = 0, lastThird = 0
  const sackedInSeason = new Set<ClubId>()
  const tenure: number[] = []
  for (const r of world.history.sackings ?? []) {
    if (r.season !== world.season) continue
    const t = divisionTier(world, divisionOf(world, r.clubId))
    if (r.matchday === null) {
      if (t === 0 || t === 1) review[t]++
    } else {
      if (t === 0 || t === 1) inSeason[t]++
      sackedInSeason.add(r.clubId)
      if (r.matchday >= 1 && r.matchday <= 19) firstHalf++
      if (r.place >= 14 && r.place <= 20) lastThird++
    }
    if (world.season >= 6) tenure.push(r.matches / WM34.matchdays)
  }
  for (const k of bottomClubs) {
    if (!sackedInSeason.has(k)) continue
    const t = divisionTier(world, divisionOf(world, k))
    if (t === 0 || t === 1) bottomSacked[t]++
  }
  return { season: world.season, clubs, inSeason, review, firstHalf, lastThird, bottom, bottomSacked, tenure }
}

const noWorldFacts = (): NonNullable<LongPooled['world']> => ({ md1: [], draws: [], retired: 0, expected: 0, gaps: [], promoted: [], entered: [], cups: [], boards: [] })

/** R careers of Y seasons on seeds `seed`…`seed + runs − 1`, their figures merged. */
/** Adds one career's facts to the facts of the runs before it (runLong, in run order). */
function addCareer(all: LongFacts, f: LongFacts): void {
  all.seasons.push(...f.seasons)
  all.pooled.negativeRun = Math.max(all.pooled.negativeRun, f.pooled.negativeRun)
  all.pooled.debtRun = Math.max(all.pooled.debtRun, f.pooled.debtRun)
  all.pooled.valueTop.push(...f.pooled.valueTop)
  all.pooled.development.regular.push(...f.pooled.development.regular)
  all.pooled.development.rare.push(...f.pooled.development.rare)
  all.pooled.workload.prime.push(...f.pooled.workload.prime)
  all.pooled.workload.old.push(...f.pooled.workload.old)
  all.pooled.fatigue.push(...f.pooled.fatigue)
  all.pooled.identity.push(...f.pooled.identity)
  if (all.pooled.world && f.pooled.world) {
    all.pooled.world.md1.push(...f.pooled.world.md1)
    all.pooled.world.draws.push(...f.pooled.world.draws)
    all.pooled.world.retired += f.pooled.world.retired
    all.pooled.world.expected += f.pooled.world.expected
    all.pooled.world.gaps.push(...f.pooled.world.gaps)
    all.pooled.world.leagues = f.pooled.world.leagues
    all.pooled.world.promoted.push(...f.pooled.world.promoted)
    all.pooled.world.entered.push(...f.pooled.world.entered)
    all.pooled.world.cups.push(...f.pooled.world.cups)
    all.pooled.world.boards.push(...f.pooled.world.boards)
  }
  all.sackings! += f.sackings ?? 0
}

/**
 * `runs` careers of `years` seasons on seeds `seed`…`seed + runs − 1`, their facts pooled in run order. On `threads` worker
 * threads (threads.ts), 1, the default, on this thread; `onRun` hears the count of careers done.
 */
export async function runLong(opts: {
  pack: PackIndex; runs: number; years: number; seed: number; clubs?: AlmanacClubs; size?: WorldSize; threads?: number
  onRun?: (run: number) => void; onRollover?: (ms: number) => void
}): Promise<LongFacts> {
  const all: LongFacts = { seasons: [], pooled: { negativeRun: 0, debtRun: 0, valueTop: [], development: { regular: [], rare: [] }, workload: { prime: [], old: [] }, fatigue: [], identity: [] }, sackings: 0 }
  if (opts.clubs) all.pooled.world = noWorldFacts()
  if ((opts.threads ?? 1) <= 1) {
    for (let r = 1; r <= opts.runs; r++) {
      addCareer(all, playCareer(opts.pack, String(opts.seed + r - 1), opts.years, r, undefined, opts.clubs, opts.onRollover, opts.size))
      opts.onRun?.(r)
    }
    return all
  }
  const jobs = Array.from({ length: opts.runs }, (_, i): SeedJob => ({ kind: 'long', seed: opts.seed + i, run: i + 1 }))
  const careers = await onThreads<{ facts: LongFacts; rollovers: number[] }>({
    pack: opts.pack, jobs, threads: opts.threads!, clubs: opts.clubs, size: opts.size, years: opts.years,
    onDone: (c, _, done) => { for (const ms of c.rollovers) opts.onRollover?.(ms); opts.onRun?.(done) },
  })
  for (const c of careers) addCareer(all, c.facts)
  return all
}

/** WM-82: the mean condition multiplier per start of a clone that starts all 38 matchdays (WM-79, WM-80). */
export function alwaysStart(load: number, recovery: number): number {
  let condition: number = WM79.max, sum = 0
  for (let md = 1; md <= WM34.matchdays; md++) {
    sum += conditionFactor(condition)
    condition = Math.max(0, condition - WM79.load * load)
    condition += recovery * (WM79.max - condition)
    if (md === WM91.winterAfterMatchday) condition += WM79.winter * (WM79.max - condition)
  }
  return sum / WM34.matchdays
}

const total = (p: LongPooled, key: keyof IdentityFacts) => p.identity.reduce((t, x) => t + x[key], 0)

/**
 * WM-126 (the lowest season mean over the runs of any league's gap at matchday 1), WM-139 (seasons 2 on pooled: the promoted clubs
 * in the last WM-127 places of their first Liga Prima season and their mean place; the entering clubs in the WM-128 exit places of
 * their first season) and WM-140 and WM-141 over every season's cups.
 */
function worldMetrics(w: NonNullable<LongPooled['world']>): Record<string, number> {
  const seasons = [...new Set(w.gaps.map((g) => g.season))]
  const leagues = w.leagues ?? w.gaps[0]?.gaps.length ?? 0
  const gapMeans = seasons.flatMap((n) => Array.from({ length: leagues }, (_, l) => mean(w.gaps.filter((g) => g.season === n).map((g) => g.gaps[l]))))
  const share = (xs: readonly number[], f: (x: number) => boolean) => xs.filter(f).length / xs.length
  return {
    lowestGap: Math.min(...gapMeans),
    promotedRelegated: share(w.promoted, (p) => p > LEAGUE_SIZE - WM127.moves), promotedPlace: mean(w.promoted),
    enteredLeaving: share(w.entered, (p) => p > LEAGUE_SIZE - WM128.exits),
    ...(w.cups.length ? cupMetrics(w.cups, leagues).metrics : {}),
  }
}

// WM-287: the pooled board figures of the world, each a ratio over the pooled season facts (a ratio over 0 is NaN).
function boardMetrics(boards: readonly BoardFacts[]): Record<string, number> {
  const sum = (f: (b: BoardFacts) => number) => boards.reduce((t, b) => t + f(b), 0)
  const inSeason = sum((b) => b.inSeason[0] + b.inSeason[1])
  return {
    boardRatePrima: sum((b) => b.inSeason[0]) / sum((b) => b.clubs[0]),
    boardRateSecunda: sum((b) => b.inSeason[1]) / sum((b) => b.clubs[1]),
    boardFirstHalf: sum((b) => b.firstHalf) / inSeason,
    boardLastThird: sum((b) => b.lastThird) / inSeason,
    boardBottomPrima: sum((b) => b.bottomSacked[0]) / sum((b) => b.bottom[0]),
    boardBottomSecunda: sum((b) => b.bottomSacked[1]) / sum((b) => b.bottom[1]),
    boardTenure: mean(boards.flatMap((b) => b.tenure)),
    boardReviewPrima: sum((b) => b.review[0]) / sum((b) => b.clubs[0]),
    boardReviewSecunda: sum((b) => b.review[1]) / sum((b) => b.clubs[1]),
  }
}

/** The pooled figures of WM-77, WM-81, WM-82, WM-119's run below Cr 0, WM-235's lowest and highest season top value, the WM-150 counts summed over the runs and, in the world, WM-225's, WM-137's, worldMetrics' and WM-287's board figures. */
export function pooledMetrics(p: LongPooled): Record<string, number> {
  const load = mean(p.fatigue.map((x) => x.load)), recovery = mean(p.fatigue.map((x) => x.recovery))
  return {
    ...(p.world ? {
      ...coachMetrics(p.world.md1),
      ...Object.fromEntries(ROLES.map((r) => [`dnaFree${r}Min`, Math.min(...p.world!.draws.map((d) => d[r]))])),   // WM-137 at the draws
      retiredSd: (p.world.retired - p.world.expected) / Math.sqrt(p.world.expected),
      ...worldMetrics(p.world),
      ...boardMetrics(p.world.boards),
    } : {}),
    negativeRun: p.negativeRun,
    debtRun: p.debtRun,
    valueTopLow: Math.min(...p.valueTop), valueTopHigh: Math.max(...p.valueTop),
    devSpread: mean(p.development.regular) - mean(p.development.rare),
    veteranRatio: mean(p.workload.old) / mean(p.workload.prime),
    fatigueCost: 1 - alwaysStart(load, recovery) / mean(p.fatigue.map((x) => x.rotated)),
    ...Object.fromEntries((['repeatedNames', 'repeatedCodes', 'twoLiving', 'shirtClashes', 'shirtOutside'] as const).map((k) => [k, total(p, k)])),
  }
}

export interface LongBandRow extends LongBand {
  value: number
  result: 'PASS' | 'FAIL'
  judged: boolean
  worstSeason: number | null        // season bands: the season whose mean over the runs lies closest to an edge or furthest past it
  runSeasonsInside: number | null   // information: the share of single run-seasons inside
  lowest: number | null; highest: number | null
}

const margin = (x: number, b: LongBand) => Math.min(x - b.min, b.max - x)

/**
 * Season bands hold when every season's mean over the runs lies inside, from the band's `fromSeason` on; run bands read
 * the pooled figures. Only the lifecycle bands are judged in `lifecycle` mode; `all` judges every band. A season band
 * whose `fromSeason` the run does not reach is printed and not judged.
 */
export function evaluateLong(facts: LongFacts, bands: readonly LongBand[], judge: 'lifecycle' | 'all'): LongBandRow[] {
  const pooled = pooledMetrics(facts.pooled)
  return bands.map((b) => {
    const judged = judge === 'all' || b.group === 'lifecycle'
    if (b.scope === 'run') {
      const value = pooled[b.metric]
      return { ...b, value, result: inside(value, b) ? 'PASS' : 'FAIL', judged, worstSeason: null, runSeasonsInside: null, lowest: null, highest: null }
    }
    const rows = facts.seasons.filter((s) => s.season >= (b.fromSeason ?? 1) && (b.tier === undefined || (s.tier ?? (s.division ?? 0) % 2) === b.tier))
    if (!rows.length) return { ...b, value: NaN, result: 'FAIL', judged: false, worstSeason: null, runSeasonsInside: null, lowest: null, highest: null }
    const seasons = [...new Set(rows.map((s) => s.season))].sort((x, y) => x - y)
    const get = (s: LongSeason) => (s as unknown as Record<string, number>)[b.metric]
    const means = seasons.map((n) => ({ n, m: mean(rows.filter((s) => s.season === n).map(get)) }))
    const worst = means.reduce((a, c) => (margin(c.m, b) < margin(a.m, b) ? c : a))
    const cells = rows.map(get)
    return {
      ...b, value: worst.m, result: means.every((x) => inside(x.m, b)) ? 'PASS' : 'FAIL', judged, worstSeason: worst.n,
      runSeasonsInside: cells.filter((x) => inside(x, b)).length / cells.length, lowest: Math.min(...cells), highest: Math.max(...cells),
    }
  })
}

/** Every judged band passes. */
export const longPass = (rows: readonly LongBandRow[]): boolean => rows.every((r) => !r.judged || r.result === 'PASS')

/** Per season: the mean over the runs of each season figure; with `tier`, over the runs and that tier's divisions of the world. */
export function seasonMeans(facts: LongFacts, tier?: 0 | 1): Record<string, number>[] {
  const all = tier === undefined ? facts.seasons : facts.seasons.filter((s) => (s.tier ?? (s.division ?? 0) % 2) === tier)
  const seasons = [...new Set(all.map((s) => s.season))].sort((a, b) => a - b)
  const keys = [...new Set(all.flatMap((s) => Object.keys(s)))].filter((k) => k !== 'run' && k !== 'season' && k !== 'division' && k !== 'tier')
  return seasons.map((n) => {
    const rows = all.filter((s) => s.season === n) as unknown as Record<string, number>[]
    return { season: n, ...Object.fromEntries(keys.map((k) => [k, mean(rows.map((r) => r[k]).filter((x) => x !== undefined))])) }
  })
}

/** The pooled facts behind WM-77, WM-81, WM-82 and WM-150, and the squads sharing a first name, for the report. */
export const pooledSummary = (p: LongPooled) => ({
  developmentRegular: { clones: p.development.regular.length, meanShare: mean(p.development.regular) },
  developmentRare: { clones: p.development.rare.length, meanShare: mean(p.development.rare) },
  startShare: { prime: mean(p.workload.prime), old: mean(p.workload.old) },
  age34: {
    clones: p.fatigue.length, load: mean(p.fatigue.map((x) => x.load)), recovery: mean(p.fatigue.map((x) => x.recovery)),
    rotated: mean(p.fatigue.map((x) => x.rotated)),
    always: alwaysStart(mean(p.fatigue.map((x) => x.load)), mean(p.fatigue.map((x) => x.recovery))),
  },
  clones: { created: total(p, 'created'), living: total(p, 'living'), retired: total(p, 'retired') },
  firstNames: { squads: total(p, 'squads'), shared: total(p, 'sharedFirstNames') },
  squadSizes: { outside: total(p, 'squadsOutside'), min: Math.min(...p.identity.map((x) => x.squadMin)), max: Math.max(...p.identity.map((x) => x.squadMax)) },
  ...(p.world ? {
    coaches: { retired: p.world.retired, expected: p.world.expected },
    moves: { promoted: p.world.promoted.length, entered: p.world.entered.length, cupSeasons: p.world.cups.length },
    boards: {
      seasons: p.world.boards.length,
      inSeason: p.world.boards.reduce((t, b) => t + b.inSeason[0] + b.inSeason[1], 0),
      review: p.world.boards.reduce((t, b) => t + b.review[0] + b.review[1], 0),
    },
  } : {}),
})
