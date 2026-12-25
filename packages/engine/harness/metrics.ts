// Season metrics of the balance harness (runtime-design §9.16): one career season played through
// createCareer, nextStep and applyCommand with the WM-114 user policy, the facts it leaves behind, and
// the per-season figures the WM-17, WM-59…WM-66, WM-76 and chain bands read. Definitions follow the
// reference simulation (`reportSeason` in scripts/world-model-measure.ts): every figure is computed per
// season and a band reads its mean over the seasons, except the chain's figures (WM-163, WM-167, WM-182,
// WM-183, WM-186, WM-197), which the script pools over every match and club-season; standard deviations are population ones.
import type { AlmanacClubs } from '@football-reborn/contract'
import {
  FIRST_CUP, ROLES, WM25, WM27, WM35, WM37, WM65, WM75, WM76, WM141, WM153, WM167, WM183, WM201, WM202, WM277, ageOf, applyCommand, blockedDna, clubIdsOf, clubStrength,
  cupGroupFixtures, cupWinner, divisionTier, formationLineup, hasSecunda, leagueDivisions, leagueOf, lineupMeans, lineupTerm, managersOf, nextStep, offence, openingLineups,
  resistance, schedule, teamPhases, type Lineup,
  type CloneId, type ClubId, type Command, type DivisionId, type FixtureIndex, type FormationId, type LeagueMeans, type MatchState, type PackIndex,
  type ManagerTerms, type PhaseRatings, type Role, type Session, type WorldSize,
} from '../src/index.ts'

/** WM-25: the λ of each side from offence against resistance, each relative to the matchday's means; the reference of WM-163. */
export function expectedGoals(home: PhaseRatings, away: PhaseRatings, means: LeagueMeans): { home: number; away: number } {
  const ratio = (own: PhaseRatings, opp: PhaseRatings) => (offence(own) / means.offence) / (resistance(opp) / means.resistance)
  return { home: WM25.home * ratio(home, away) ** WM25.exponent, away: WM25.away * ratio(away, home) ** WM25.exponent }
}

/** WM-27: the home, draw and away odds of two λ; the shared count cancels in the difference, so the two remaining Poisson parts decide. */
export function formulaOdds(home: number, away: number): [number, number, number] {
  const pois = (l: number) => { const p = [Math.exp(-l)]; for (let k = 1; k <= 12; k++) p[k] = (p[k - 1] * l) / k; return p }
  const shared = WM27.shared * Math.min(home, away), x = pois(home - shared), y = pois(away - shared)
  let H = 0, D = 0, A = 0
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const q = x[i] * y[j]; if (i > j) H += q; else if (i === j) D += q; else A += q }
  const t = H + D + A
  return [H / t, D / t, A / t]
}

/** What the harness reads of one chain match beside WM-25…WM-27 (the script's logMatch). */
export interface ChainMatch {
  lambda: [number, number]              // WM-25's expected goals of each side
  odds: [number, number, number]        // WM-27's home, draw and away odds
  shots: number; onTarget: number       // both sides
  possession: number                    // the home side's share of the minutes with the ball
  goalMinutes: number[]                 // each goal's minute; an added minute keeps its half's last minute
  counts: Record<string, number>        // the chain's events (WM-182, WM-183, WM-186, WM-197, WM-205…WM-209) and both sides' passes and take-ons (WM-212)
  added: [number, number]               // the added minutes of each half
  sides?: [SideTally, SideTally]        // each side's strength at kick-off, actions with the ball, passes and take-ons (WM-212, WM-221)
}
/** one side of a match: WM-152's team term at kick-off (lineupTerm), its actions with the ball, its passes and its take-ons. */
export interface SideTally { term: number; held: number; passes: number; takeOns: number; takeOnsWon: number }

/** The observer's view of a finished match; the context carries the WM-25 inputs when the harness observes. */
export function chainMatch(m: MatchState): ChainMatch {
  const ref = m.ctx.reference
  if (!ref) throw new Error('the harness observer needs the WM-25 reference in the match context')
  const [H, A] = m.sides, x = expectedGoals(ref.home, ref.away, ref), l = { home: x.home * H.gm, away: x.away * A.gm }   // WM-56: λ takes the slider multipliers
  // WM-212: both sides' passes and take-ons, attempted and completed
  const stats = {
    passes: H.passes + A.passes, passesCompleted: H.passesOk + A.passesOk, longPasses: H.longPasses + A.longPasses,
    longPassesCompleted: H.longPassesOk + A.longPassesOk, takeOns: H.takeOns + A.takeOns, takeOnsWon: H.takeOnsWon + A.takeOnsWon,
  }
  return {
    lambda: [l.home, l.away], odds: formulaOdds(l.home, l.away),
    shots: H.shots + A.shots, onTarget: H.onTarget + A.onTarget, possession: H.held / (H.held + A.held),
    goalMinutes: m.goals.map((g) => g.minute), counts: { ...m.counts, ...stats }, added: [m.added[0], m.added[1]],
    sides: ([0, 1] as const).map((s): SideTally => {
      const S = m.sides[s]
      return { term: lineupTerm(m.ctx.derived, m.ctx.means, s ? m.ctx.away.lineup : m.ctx.home.lineup), held: S.held, passes: S.passes, takeOns: S.takeOns, takeOnsWon: S.takeOnsWon }
    }) as [SideTally, SideTally],
  }
}

/** One goal for WM-200…WM-202: the side (0 home), the minute (an added minute keeps its half's last), the scorer (null an own goal), and whether he came off the bench. */
export interface GoalFact { side: 0 | 1; minute: number; cloneId: CloneId | null; bench: boolean }

export interface SeasonFacts {
  seed: string
  matches: { homeId: ClubId; awayId: ClubId; homeGoals: number; awayGoals: number; goals?: GoalFact[]; chain?: ChainMatch }[]
  ratings: number[]                          // every starter's WM-68 rating (WM-76 reads starters only)
  injuries: number[]                         // the drawn duration of every match and training injury
  strength: Record<ClubId, number>           // WM-17 s of each club's matchday-1 auto-lineup
  formations: Record<ClubId, FormationId>    // the formation of that lineup (WM-24, WM-66)
  managers?: Record<ClubId, ManagerTerms>    // each AI club's manager at matchday 1, clubs with none left out (WM-231)
  youngStarts?: Record<ClubId, number>       // each club's league starts by clones aged WM-75's youthMaxAge or less (WM-231)
  // WM-277: the division's completed loans (its `loan` news items of the season), the league starts of the clones on loan at
  // their borrower and all league starts of the clubs that hold one, read at the season's summary
  loans?: {
    clubs: number
    loans: { age: number; share: number; down: boolean }[]
    loanStarts: number
    borrowerStarts: number
  }
}

/** The chain's sums over a season's matches, which pool over seasons by addition (the script's ChainLog). */
export interface ChainSums {
  matches: number
  goals: number; lambda: number                        // goals of the chain; WM-25's expected goals of the same matches
  home: number; draw: number; away: number             // results of the chain
  expH: number; expD: number; expA: number             // WM-27's odds of the same matches
  shots: number; onTarget: number; possSum: number; possSq: number
  goalBins: number[]                                   // goals by quarter of an hour, added time in the last of each half
  counts: Record<string, number>
  added: [number, number]
  fit: { n: number; x: number; y: number; xx: number; xy: number }   // WM-163: club-seasons, expected points x, points y
}

export interface SeasonMetrics {
  seed: string
  goalsPerMatch: number; homeShare: number; drawShare: number; awayShare: number; nilShare: number
  championPoints: number; lastPoints: number; spearman: number; strengthSd: number
  injuriesPerClub: number; lostPerClub: number; longInjuryShare: number
  ratingMean: number; ratingSd: number; ratingHighShare: number
  formationShares: Partial<Record<FormationId, number>>
  results: ResultFigures | null                        // WM-200…WM-202; null when a match lacks its goals
  chain: ChainSums | null                              // null when the season was played without the observer
  clubs?: ClubSeason[] | null                          // by club: null when the season was played without the observer
  managed?: ManagedClubSeason[] | null                 // the AI clubs with a manager: null when the season was played without the observer
  // WM-277: the season's loans; absent when the season was read from a metrics file written by an older version
  loans?: {
    total: number; perClub: number; young: number; down: number; loanStarts: number; borrowerStarts: number
    byShare: Record<'0' | '25' | '50' | '75' | '100', number>
  }
}

/**
 * WM-231: one AI club-season with a manager at matchday 1: his developing and motivating z (WM-226), whether the club's
 * matchday-1 formation is his (WM-228), its league starts by clones aged 21 or less (WM-230), its points and its expected points (WM-163).
 */
export interface ManagedClubSeason { develop: number; motivate: number; on: boolean; youngStarts: number; points: number; expected: number }

/**
 * WM-212, WM-221: one club-season as `scripts/g29-measure.ts` reads Wyscout's: its WM-17 s at matchday 1, points, matches, the
 * sum over its matches of passes per minute of possession (3 actions a minute, WM-153), its and its opponents' actions with the ball,
 * its passes and take-ons, and the sum and sum of squares of its team term at kick-off.
 */
export interface ClubSeason {
  strength: number; points: number; matches: number; rateSum: number; held: number; heldAgainst: number
  passes: number; takeOns: number; takeOnsWon: number; termSum: number; termSq: number
}

/** The figures of WM-200…WM-202, one season each; a band reads their mean over the seasons. Shares are fractions. */
export const RESULT_METRICS = [
  'oneOneShare', 'twoOneShare', 'sevenPlusShare', 'byThreeShare', 'byFiveShare', 'firstScorerWins', 'halfBehindDraws', 'changedLate',
  'pointsSd', 'hatTricks', 'topScorer', 'clubTopShare', 'clubTopTwoShare', 'benchGoalShare',
] as const
export type ResultFigures = Record<(typeof RESULT_METRICS)[number], number>

const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0)
const mean = (xs: readonly number[]) => sum(xs) / xs.length
const sd = (xs: readonly number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))) }

// Ordinal ranks, ties in input order (the clubs' ascending id), as the reference's spearman() ranks them.
function ranks(v: readonly number[]): number[] {
  const out = new Array<number>(v.length)
  v.map((_, i) => i).sort((i, j) => v[i] - v[j] || i - j).forEach((i, k) => { out[i] = k })
  return out
}
function spearman(x: readonly number[], y: readonly number[]): number {
  const rx = ranks(x), ry = ranks(y), n = x.length
  return 1 - (6 * rx.reduce((s, r, i) => s + (r - ry[i]) ** 2, 0)) / (n * (n * n - 1))
}

/** The WM-17, WM-59…WM-66 and WM-76 figures of one season. */
export function seasonMetrics(f: SeasonFacts): SeasonMetrics {
  const clubs = (Object.keys(f.strength).map(Number) as ClubId[]).sort((a, b) => a - b)
  const points = new Map<ClubId, number>(clubs.map((k) => [k, 0]))
  let goals = 0, home = 0, draw = 0, away = 0, nil = 0
  for (const m of f.matches) {
    goals += m.homeGoals + m.awayGoals
    if (m.homeGoals === 0 && m.awayGoals === 0) nil++
    if (m.homeGoals > m.awayGoals) { home++; points.set(m.homeId, points.get(m.homeId)! + WM35.win) }
    else if (m.homeGoals < m.awayGoals) { away++; points.set(m.awayId, points.get(m.awayId)! + WM35.win) }
    else { draw++; points.set(m.homeId, points.get(m.homeId)! + WM35.draw); points.set(m.awayId, points.get(m.awayId)! + WM35.draw) }
  }
  const n = f.matches.length
  const pts = clubs.map((k) => points.get(k)!)
  const strength = clubs.map((k) => f.strength[k])
  const formationShares: Partial<Record<FormationId, number>> = {}
  for (const k of clubs) formationShares[f.formations[k]] = (formationShares[f.formations[k]] ?? 0) + 1 / clubs.length
  return {
    seed: f.seed,
    goalsPerMatch: goals / n, homeShare: home / n, drawShare: draw / n, awayShare: away / n, nilShare: nil / n,
    championPoints: Math.max(...pts), lastPoints: Math.min(...pts), spearman: spearman(strength, pts), strengthSd: sd(strength),
    injuriesPerClub: f.injuries.length / clubs.length,
    lostPerClub: f.injuries.reduce((s, d) => s + d, 0) / clubs.length,
    longInjuryShare: f.injuries.filter((d) => d >= WM65.longFrom).length / f.injuries.length,
    ratingMean: mean(f.ratings), ratingSd: sd(f.ratings),
    ratingHighShare: f.ratings.filter((r) => r >= WM76.highFrom).length / f.ratings.length,
    formationShares,
    results: resultFigures(f, pts),
    chain: chainSums(f, points),
    clubs: clubSeasons(f, clubs, points),
    ...(f.managers ? { managed: managedSeasons(f, clubs, points) } : {}),
    ...(f.loans ? { loans: loanFigures(f.loans) } : {}),
  }
}

/** WM-277: one season's loan figures from its facts; `young` counts the clones aged WM277.youngAge or under. */
function loanFigures(x: NonNullable<SeasonFacts['loans']>): NonNullable<SeasonMetrics['loans']> {
  const byShare: Record<'0' | '25' | '50' | '75' | '100', number> = { 0: 0, 25: 0, 50: 0, 75: 0, 100: 0 }
  for (const l of x.loans) { const k = String(l.share) as keyof typeof byShare; if (k in byShare) byShare[k]++ }
  return {
    total: x.loans.length, perClub: x.loans.length / x.clubs,
    young: x.loans.filter((l) => l.age <= WM277.youngAge).length, down: x.loans.filter((l) => l.down).length,
    loanStarts: x.loanStarts, borrowerStarts: x.borrowerStarts, byShare,
  }
}

/** the club-seasons of the clubs with a manager at matchday 1, in the clubs' order; null when a match lacks the chain's odds. */
function managedSeasons(f: SeasonFacts, clubs: readonly ClubId[], points: ReadonlyMap<ClubId, number>): ManagedClubSeason[] | null {
  const expected = expectedPoints(f)
  if (!expected) return null
  return clubs.filter((k) => f.managers![k]).map((k) => {
    const m = f.managers![k]
    return { develop: m.develop, motivate: m.motivate, on: f.formations[k] === m.formations[0], youngStarts: f.youngStarts?.[k] ?? 0, points: points.get(k)!, expected: expected.get(k)! }
  })
}

/**
 * WM-231's four figures over pooled club-seasons, each an estimate and its standard error: the share on the manager's formation (binomial
 * error); the OLS slopes of young starts on z_D and of points less expected points on z_M (error on n − 2 degrees); the mean of points less
 * expected points on the formation less off it (error of a difference of two means, sample variances).
 */
export function coachAttributeFigures(rows: readonly ManagedClubSeason[]): Record<'coachOnShare' | 'developSlope' | 'motivateSlope' | 'formationGain', { estimate: number; se: number }> {
  const n = rows.length, share = rows.filter((r) => r.on).length / n
  const slope = (x: readonly number[], y: readonly number[]) => {
    const mx = mean(x), my = mean(y), sxx = sum(x.map((v) => (v - mx) ** 2))
    const b = sum(x.map((v, i) => (v - mx) * (y[i] - my))) / sxx
    return { estimate: b, se: Math.sqrt(sum(y.map((v, i) => (v - my - b * (x[i] - mx)) ** 2)) / (n - 2) / sxx) }
  }
  const variance = (xs: readonly number[]) => { const m = mean(xs); return sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1) }
  const surplus = rows.map((r) => r.points - r.expected)
  const on = surplus.filter((_, i) => rows[i].on), off = surplus.filter((_, i) => !rows[i].on)
  return {
    coachOnShare: { estimate: share, se: Math.sqrt((share * (1 - share)) / n) },
    developSlope: slope(rows.map((r) => r.develop), rows.map((r) => r.youngStarts)),
    motivateSlope: slope(rows.map((r) => r.motivate), surplus),
    formationGain: { estimate: mean(on) - mean(off), se: Math.sqrt(variance(on) / on.length + variance(off) / off.length) },
  }
}

/** each club's ClubSeason, in the clubs' order; null when a match lacks the observer's view of its sides. */
function clubSeasons(f: SeasonFacts, clubs: readonly ClubId[], points: ReadonlyMap<ClubId, number>): ClubSeason[] | null {
  if (!f.matches.length || f.matches.some((m) => !m.chain?.sides)) return null
  const out = new Map<ClubId, ClubSeason>(clubs.map((k) => [k, {
    strength: f.strength[k], points: points.get(k)!, matches: 0, rateSum: 0, held: 0, heldAgainst: 0, passes: 0, takeOns: 0, takeOnsWon: 0, termSum: 0, termSq: 0,
  }]))
  for (const m of f.matches) {
    const sides = m.chain!.sides!
    ;[m.homeId, m.awayId].forEach((k, s) => {
      const c = out.get(k)!, x = sides[s]
      c.matches++
      c.rateSum += x.held ? (WM153.actions * x.passes) / x.held : 0
      c.held += x.held; c.heldAgainst += sides[1 - s].held
      c.passes += x.passes; c.takeOns += x.takeOns; c.takeOnsWon += x.takeOnsWon
      c.termSum += x.term; c.termSq += x.term * x.term
    })
  }
  return clubs.map((k) => out.get(k)!)
}

/**
 * WM-200…WM-202 of one season, as `scripts/g32-measure.ts` computes them: the scorelines and margins over its matches,
 * the first scorer's result, the side behind at half-time (goals up to minute 45) and the result at minute `late`
 * against the final one, points' sd over the clubs, and the scorers: hat-tricks every `per` matches, the most goals of
 * a clone, a club's top scorer's and top two's share of its goals (own goals for it included), goals by clones off
 * the bench over goals not own goals.
 */
function resultFigures(f: SeasonFacts, pts: readonly number[]): ResultFigures | null {
  if (!f.matches.length || f.matches.some((m) => !m.goals)) return null
  const n = f.matches.length, share = (test: (h: number, a: number) => boolean) => f.matches.filter((m) => test(m.homeGoals, m.awayGoals)).length / n
  const line = (x: number, y: number) => share((h, a) => (h === x && a === y) || (h === y && a === x))
  let first = 0, firstWins = 0, behind = 0, behindDraws = 0, changed = 0, hat = 0, bench = 0, credited = 0
  const byClone = new Map<CloneId, number>(), byClub = new Map<ClubId, Map<CloneId, number>>(), forClub = new Map<ClubId, number>()
  for (const m of f.matches) {
    const gs = m.goals!, fin = Math.sign(m.homeGoals - m.awayGoals)
    const result = (upTo: number) => { const g = gs.filter((x) => x.minute <= upTo); const h = g.filter((x) => x.side === 0).length; return Math.sign(2 * h - g.length) }
    if (gs.length) { first++; if (fin === (gs[0].side === 0 ? 1 : -1)) firstWins++ }
    if (result(45) !== 0) { behind++; if (fin === 0) behindDraws++ }
    if (result(WM201.late) !== fin) changed++
    const inMatch = new Map<CloneId, number>()
    for (const g of gs) {
      const club = g.side === 0 ? m.homeId : m.awayId
      forClub.set(club, (forClub.get(club) ?? 0) + 1)
      if (g.cloneId === null) continue
      credited++; if (g.bench) bench++
      inMatch.set(g.cloneId, (inMatch.get(g.cloneId) ?? 0) + 1)
      byClone.set(g.cloneId, (byClone.get(g.cloneId) ?? 0) + 1)
      if (!byClub.has(club)) byClub.set(club, new Map())
      byClub.get(club)!.set(g.cloneId, (byClub.get(club)!.get(g.cloneId) ?? 0) + 1)
    }
    for (const x of inMatch.values()) if (x >= 3) hat++
  }
  const clubs = [...forClub.keys()]
  const tops = clubs.map((k) => [...(byClub.get(k)?.values() ?? [])].sort((a, b) => b - a))
  return {
    oneOneShare: line(1, 1), twoOneShare: line(2, 1), sevenPlusShare: share((h, a) => h + a >= 7),
    byThreeShare: share((h, a) => Math.abs(h - a) >= 3), byFiveShare: share((h, a) => Math.abs(h - a) >= 5),
    firstScorerWins: firstWins / first, halfBehindDraws: behindDraws / behind, changedLate: changed / n,
    pointsSd: sd(pts), hatTricks: (WM202.per * hat) / n, topScorer: Math.max(0, ...byClone.values()),
    clubTopShare: mean(tops.map((t, i) => (t[0] ?? 0) / forClub.get(clubs[i])!)),
    clubTopTwoShare: mean(tops.map((t, i) => ((t[0] ?? 0) + (t[1] ?? 0)) / forClub.get(clubs[i])!)),
    benchGoalShare: bench / credited,
  }
}

const emptySums = (): ChainSums => ({
  matches: 0, goals: 0, lambda: 0, home: 0, draw: 0, away: 0, expH: 0, expD: 0, expA: 0, shots: 0, onTarget: 0, possSum: 0, possSq: 0,
  goalBins: [0, 0, 0, 0, 0, 0], counts: {}, added: [0, 0], fit: { n: 0, x: 0, y: 0, xx: 0, xy: 0 },
})

/** WM-163: each club's expected points, 3H + D of WM-27's odds summed over its matches; null when a match lacks the chain. */
function expectedPoints(f: SeasonFacts): Map<ClubId, number> | null {
  if (!f.matches.length || f.matches.some((m) => !m.chain)) return null
  const expected = new Map<ClubId, number>()
  const expect = (k: ClubId, x: number) => expected.set(k, (expected.get(k) ?? 0) + x)
  for (const m of f.matches) {
    const [H, D, A] = m.chain!.odds
    expect(m.homeId, WM35.win * H + WM35.draw * D); expect(m.awayId, WM35.win * A + WM35.draw * D)
  }
  return expected
}

/** The season's chain sums; each club-season pairs WM-27's expected points (3H + D summed over its matches) with its points. */
function chainSums(f: SeasonFacts, points: ReadonlyMap<ClubId, number>): ChainSums | null {
  const expected = expectedPoints(f)
  if (!expected) return null
  const s = emptySums()
  for (const m of f.matches) {
    const c = m.chain!, [H, D, A] = c.odds
    s.matches++
    s.goals += m.homeGoals + m.awayGoals; s.lambda += c.lambda[0] + c.lambda[1]
    if (m.homeGoals > m.awayGoals) s.home++; else if (m.homeGoals < m.awayGoals) s.away++; else s.draw++
    s.expH += H; s.expD += D; s.expA += A
    s.shots += c.shots; s.onTarget += c.onTarget; s.possSum += c.possession; s.possSq += c.possession * c.possession
    for (const t of c.goalMinutes) s.goalBins[Math.min(5, Math.floor((t - 1) / 15))]++
    for (const [k, x] of Object.entries(c.counts)) s.counts[k] = (s.counts[k] ?? 0) + x
    s.added[0] += c.added[0]; s.added[1] += c.added[1]
  }
  for (const [k, x] of expected) {
    const y = points.get(k)!
    s.fit.n++; s.fit.x += x; s.fit.y += y; s.fit.xx += x * x; s.fit.xy += x * y
  }
  return s
}

function addSums(a: ChainSums, b: ChainSums): ChainSums {
  const keys = ['matches', 'goals', 'lambda', 'home', 'draw', 'away', 'expH', 'expD', 'expA', 'shots', 'onTarget', 'possSum', 'possSq'] as const
  const out = { ...a, goalBins: a.goalBins.map((x, i) => x + b.goalBins[i]), counts: { ...a.counts }, added: [a.added[0] + b.added[0], a.added[1] + b.added[1]] as [number, number] }
  for (const k of keys) out[k] = a[k] + b[k]
  for (const [k, x] of Object.entries(b.counts)) out.counts[k] = (out.counts[k] ?? 0) + x
  out.fit = { n: a.fit.n + b.fit.n, x: a.fit.x + b.fit.x, y: a.fit.y + b.fit.y, xx: a.fit.xx + b.fit.xx, xy: a.fit.xy + b.fit.xy }
  return out
}

/** WM-183's counts per match: the band's name and the chain's events it adds up (sendings-off are second yellows and reds). */
export const RESTART_COUNTS: Readonly<Record<keyof typeof WM183.counts, readonly string[]>> = {
  fouls: ['fouls'], firstYellows: ['yellows'], sendingsOff: ['secondYellows', 'reds'], freeKicks: ['freeKicks'], penalties: ['penalties'],
  corners: ['corners'], throwIns: ['throwIns'], goalKicks: ['goalKicks'], offsides: ['offsides'], headedShots: ['headers'],
}

/**
 * The chain's figures of a set of matches, as the script's chainFacts, referenceBands and chainBands compute them:
 * WM-163 the chain against WM-25…WM-27 and the slope of club points on expected points, WM-167 the match shape and
 * the largest gap of a quarter of an hour's share of goals to Wyscout's, in points, WM-182 the scorers, WM-183 the
 * restarts and the added time, WM-186 the shots off the post or the bar, WM-197 the share of them back in play,
 * WM-213 passes and take-ons, WM-307 breaks, one-on-ones and rounds.
 */
export function chainMetrics(s: ChainSums): Record<string, number> {
  const n = s.matches, N = (k: string) => s.counts[k] ?? 0, binned = sum(s.goalBins), pm = s.possSum / n, f = s.fit
  const out: Record<string, number> = {
    goalsGap: (s.goals - s.lambda) / n, homeGap: (s.home - s.expH) / n, drawGap: (s.draw - s.expD) / n, awayGap: (s.away - s.expA) / n,
    slope: (f.xy - (f.x * f.y) / f.n) / (f.xx - (f.x * f.x) / f.n),
    shotsPerMatch: s.shots / n, conversion: s.goals / s.shots, onTargetShare: s.onTarget / s.shots,
    possessionSd: Math.sqrt(Math.max(0, s.possSq / n - pm * pm)),
    quarterGap: Math.max(...s.goalBins.map((b, i) => Math.abs((100 * b) / binned - WM167.quarterPct[i]))),
    defenderGoalShare: N('goalsD') / s.goals, ownGoalShare: N('goalsOwn') / s.goals,
    addedFirst: s.added[0] / n, addedSecond: s.added[1] / n, woodwork: N('woodwork') / n,
    woodworkInPlay: N('woodwork') ? N('reboundsIn') / N('woodwork') : 0,
    // WM-213: passes and take-ons a match, the share of passes completed and of take-ons won (0 with none)
    passesPerMatch: N('passes') / n, passCompletion: N('passes') ? N('passesCompleted') / N('passes') : 0,
    takeOnsPerMatch: N('takeOns') / n, takeOnSuccess: N('takeOns') ? N('takeOnsWon') / N('takeOns') : 0,
    // WM-307: breaks' shots and goals a match, their conversion over all shots' conversion, one-on-ones a match and scored, rounds a match
    breakShotsPerMatch: (N('breakShots') + N('breakOneOnOneShots')) / n, breakGoalsPerMatch: N('breakGoals') / n,
    breakConversionRatio: N('breakShots') + N('breakOneOnOneShots') && s.shots
      ? (N('breakGoals') / (N('breakShots') + N('breakOneOnOneShots'))) / (s.goals / s.shots) : 0,
    oneOnOnesPerMatch: N('oneOnOnes') / n, oneOnOneScored: N('oneOnOnes') ? N('oneOnOneGoals') / N('oneOnOnes') : 0,
    roundsPerMatch: N('rounds') / n,
  }
  for (const [band, events] of Object.entries(RESTART_COUNTS)) out[band] = sum(events.map(N)) / n
  return out
}

const SCALARS = [
  'goalsPerMatch', 'homeShare', 'drawShare', 'awayShare', 'nilShare', 'championPoints', 'lastPoints', 'spearman', 'strengthSd',
  'injuriesPerClub', 'lostPerClub', 'longInjuryShare', 'ratingMean', 'ratingSd', 'ratingHighShare',
] as const satisfies readonly (keyof SeasonMetrics)[]

/** One season's figures as band metrics; `formationMaxShare` is the share of its most chosen formation. */
export function scalarMetrics(m: SeasonMetrics): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(SCALARS.map((k) => [k, m[k]]))
  out.formationMaxShare = Math.max(...Object.values(m.formationShares))
  if (m.results) Object.assign(out, m.results)
  if (m.loans) {
    out.loansPerClub = m.loans.perClub
    if (m.loans.total > 0) out.loanYoungShare = m.loans.young / m.loans.total   // a season with no loan has no young share
  }
  return m.chain ? { ...out, ...chainMetrics(m.chain) } : out
}

/** WM-210's classes, in the order their table prints them. */
export const PLAY_CLASSES = ['GK', 'CB', 'FB', 'MF', 'FW'] as const
export interface NextInControl { moves: number; self: number; to: number[]; defender: number }
/**
 * WM-211: after a move by a clone of each class, the next clone of his side in control from the chain's `passTo-` counts: his moves,
 * the share of them after which he has the ball again, and over the other clones the share of each class (PLAY_CLASSES' order) and of a
 * defender, a centre-back or a full-back. A class with no move other than to himself gives NaN shares.
 */
export function nextInControl(counts: Readonly<Record<string, number>>): Record<(typeof PLAY_CLASSES)[number], NextInControl> {
  const N = (k: string) => counts[k] ?? 0
  return Object.fromEntries(PLAY_CLASSES.map((c) => {
    const k = PLAY_CLASSES.map((x) => N(`passTo-${c}-${x}`)), self = N(`passTo-${c}-self`), t = k.reduce((a, b) => a + b, 0)
    return [c, { moves: t + self, self: self / (t + self), to: k.map((x) => x / t), defender: (k[1] + k[2]) / t }]
  })) as Record<(typeof PLAY_CLASSES)[number], NextInControl>
}

/** The chain's sums pooled over the seasons, or null when a season lacks them. */
export function pooledChain(seasons: readonly SeasonMetrics[]): ChainSums | null {
  if (!seasons.length || seasons.some((s) => !s.chain)) return null
  return seasons.map((s) => s.chain!).reduce(addSums)
}

/** The WM-66 share of each formation over every club-season, most chosen first, ties by name. */
export function pooledFormationShares(seasons: readonly SeasonMetrics[]): Record<string, number> {
  const pooled: Record<string, number> = {}
  for (const s of seasons) for (const [f, x] of Object.entries(s.formationShares)) pooled[f] = (pooled[f] ?? 0) + x / seasons.length
  return Object.fromEntries(Object.entries(pooled).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)))
}

/**
 * Means over the seasons; the WM-66 formation shares are pooled over every club-season (§13), and the chain's
 * figures over every match and club-season, as the script pools them.
 */
export function meanMetrics(seasons: readonly SeasonMetrics[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(SCALARS.map((k) => [k, mean(seasons.map((s) => s[k]))]))
  out.formationMaxShare = Math.max(...Object.values(pooledFormationShares(seasons)))
  if (seasons.length && seasons.every((s) => s.results)) for (const k of RESULT_METRICS) out[k] = mean(seasons.map((s) => s.results![k]))
  // WM-277: loans per club averaged over the seasons, the young share pooled over every loan of the run
  if (seasons.length && seasons.every((s) => s.loans)) {
    out.loansPerClub = mean(seasons.map((s) => s.loans!.perClub))
    const total = sum(seasons.map((s) => s.loans!.total))
    out.loanYoungShare = total > 0 ? sum(seasons.map((s) => s.loans!.young)) / total : 0
  }
  const chain = pooledChain(seasons)
  return chain ? { ...out, ...chainMetrics(chain) } : out
}

import { onThreads, type SeedJob } from './threads.ts'

// WM-114's user policy lives in the engine, so the game's bench plays it too.
import { harnessAnswer as answer, harnessCareer, harnessUserClub, harnessUserCoach } from '../src/index.ts'
export { answer, harnessCareer, harnessUserClub, harnessUserCoach }

/** WM-126 at matchday 1, per league: ln(Ō / Ō') + ln(R̄s / R̄s') of the Liga Prima's 4-4-2 auto-lineups (Ō, R̄s) against its Liga Secunda's. */
export function tierGaps(session: Session): number[] {
  const { world, derived } = session
  const level = (k: DivisionId) => lineupMeans(world, derived, world.divisions[k].clubIds.map((c) => formationLineup(world, derived, c, '4-4-2', { rotation: true, competition: k })))
  return world.leagues.map((_, l) => {
    const [prima, secunda] = leagueDivisions(world, l).map(level)
    return Math.log(prima.offence / secunda.offence) + Math.log(prima.resistance / secunda.resistance)
  })
}

/** Applies a command and throws on a rejection: the harness only sends commands the engine proposes or the policy answers. */
export function apply(session: Session, cmd: Command): void {
  const r = applyCommand(session, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

/** The matchday-1 facts of a season: WM-17's s, the formation and, the manager of each club. */
export type Opening = Pick<SeasonFacts, 'strength' | 'formations' | 'managers'>

/**
 * WM-17 at matchday 1: every club's auto-lineup (formations chosen against the 4-4-2 means) and its s; with `division`, that division's
 * clubs against their own means. Each AI club's manager terms, which chose the formation with it (WM-228).
 */
export function opening(session: Session, division?: DivisionId): Opening {
  const { world, derived } = session
  const managers = managersOf(world, session.pack)
  const { means, lineups } = division === undefined
    ? openingLineups(world, derived, undefined, undefined, managers)
    : openingLineups(world, derived, world.divisions[division].clubIds, division, managers)
  const strength: Record<ClubId, number> = {}, formations: Record<ClubId, FormationId> = {}, managed: Record<ClubId, ManagerTerms> = {}
  for (const [key, lineup] of Object.entries(lineups)) {
    const k = Number(key) as ClubId, m = managers(k)
    strength[k] = clubStrength(teamPhases(world, derived, lineup), means)
    formations[k] = lineup.formation
    if (m && k !== world.userClubId) managed[k] = m   // WM-231 reads the AI clubs; the user's manager (WM-233) is left out
  }
  return { strength, formations, managers: managed }
}

/**
 * The cups of a four-league season, read at its summary. WM-140: the league-cup ties between a Liga Prima club and a
 * Liga Secunda club and those the Liga Secunda club won; the league of each continental cup's winner. WM-141: over the
 * continental-cup clubs, the starts of their matchday-1 starters aged 24–29 in their club's league and cup matches,
 * and those matches' count for each such starter.
 */
export interface CupFacts { crossTies: number; secundaWins: number; titleLeagues: number[]; primeStarts: number; primeDates: number }

/** Season 1 as the harness plays it: the facts of every division, by DivisionId, WM-126's gaps at matchday 1 and the cups' facts in the four-league world. */
export interface PlayedSeason { divisions: SeasonFacts[]; gaps: number[] | null; cups: CupFacts | null; coaches: CoachFacts | null }

/**
 * Season 1 of a career on `seed`: draft, summer window, 38 matchdays and the winter window, through the API. The
 * observer reads each match beside WM-25…WM-27 and draws nothing; `observe: false` plays the season without it.
 */
export function playSeason(pack: PackIndex, seed: string, opts: { observe?: boolean } = {}): SeasonFacts {
  return play(pack, seed, opts).divisions[0]
}

/** playSeason on the four-league world of `seed` with clubs.json's ex-players (harnessCareer): every division's facts and WM-126's gaps. */
export const playWorldSeason = (pack: PackIndex, seed: string, clubs: AlmanacClubs, opts: { observe?: boolean; size?: WorldSize } = {}): PlayedSeason =>
  play(pack, seed, { ...opts, clubs })

function play(pack: PackIndex, seed: string, opts: { observe?: boolean; clubs?: AlmanacClubs; size?: WorldSize }): PlayedSeason {
  const session = harnessCareer(pack, seed, opts.clubs, opts.size)
  const chains = session.world.divisions.map(() => new Map<FixtureIndex, ChainMatch>())
  session.harness = {
    userAi: true,   // WM-114: the user's club under the whole AI rule
    ...(opts.observe === false ? {} : { observer: (m: MatchState) => { if (m.ctx.competition < FIRST_CUP) chains[m.ctx.competition].set(m.ctx.fixture.index, chainMatch(m)) } }),
  }
  let start: Opening[] | null = null
  let gaps: number[] | null = null
  let coaches: CoachFacts | null = null
  for (;;) {
    const step = nextStep(session, 'season-end')
    if ('stop' in step && step.stop !== 'decision') break
    const cmd = 'stop' in step ? answer(session) : step
    const phase = session.world.phase
    if (phase.kind === 'matchday' && phase.next === 1 && !start) {
      start = opts.clubs ? session.world.divisions.map((_, k) => opening(session, k)) : [opening(session)]
      if (opts.clubs) {
        gaps = hasSecunda(session.world) ? tierGaps(session) : null
        coaches = coachFacts(session)
      }
    }
    apply(session, cmd)
  }
  if (!start) throw new Error('the season ended before matchday 1')
  return { divisions: start.map((s, k) => seasonFacts(session, seed, s, chains[k], k)), gaps, cups: opts.clubs ? cupFacts(session) : null, coaches }
}

/** WM-140 and WM-141's facts of the season just played, read at its summary (CupFacts). */
export function cupFacts(session: Session): CupFacts {
  const { world } = session, cups = world.seasonState.cups
  if (!cups) throw new Error('the season has no cups')
  const tier = new Map(world.divisions.flatMap((v, k) => v.clubIds.map((c) => [c, divisionTier(world, k)])))
  let crossTies = 0, secundaWins = 0
  for (const st of cups.slice(0, world.leagues.length)) {
    for (const t of st.rounds.flatMap((r) => r.ties)) {
      if (tier.get(t.homeId) === tier.get(t.awayId)) continue
      crossTies++
      const r = t.result!, winner = r.homeGoals !== r.awayGoals ? (r.homeGoals > r.awayGoals ? t.homeId : t.awayId) : r.penaltiesWinner!
      if (tier.get(winner) === 1) secundaWins++
    }
  }
  const continental = cups.slice(world.leagues.length)
  const titleLeagues = continental.map((st) => leagueOf(world, cupWinner(st)!))
  // Every match of each continental club with its lineup: league matches from the division results, cup matches from the cups.
  const matches = new Map<ClubId, Lineup[]>()
  const add = (c: ClubId, l: Lineup) => { const xs = matches.get(c); if (xs) xs.push(l) }
  for (const st of continental) for (const g of st.groups!) for (const c of g.clubIds) matches.set(c, [])
  const first = new Map<ClubId, Lineup>()
  for (const ds of world.seasonState.divisions) {
    const fx = schedule(ds.positions)
    for (const r of ds.results) {
      const f = fx[r!.fixture]
      add(f.homeId, r!.lineups.home)
      add(f.awayId, r!.lineups.away)
      if (f.matchday === 1) { first.set(f.homeId, r!.lineups.home); first.set(f.awayId, r!.lineups.away) }
    }
  }
  for (const st of cups) {
    for (const t of st.rounds.flatMap((r) => r.ties)) { add(t.homeId, t.result!.lineups.home); add(t.awayId, t.result!.lineups.away) }
    for (const g of st.groups ?? []) {
      cupGroupFixtures(g).forEach((f, i) => { add(f.homeId, g.results[i]!.lineups.home); add(f.awayId, g.results[i]!.lineups.away) })
    }
  }
  let primeStarts = 0, primeDates = 0
  for (const [c, lineups] of matches) {
    for (const id of first.get(c)!.starters) {
      const age = ageOf(world.clones[id], world.season)
      if (age < WM141.prime.from || age > WM141.prime.to) continue
      primeStarts += lineups.filter((l) => l.starters.includes(id)).length
      primeDates += lineups.length
    }
  }
  return { crossTies, secundaWins, titleLeagues, primeStarts, primeDates }
}

/**
 * WM-140 and WM-141 over the cups of `seasons` pooled: the Liga Secunda's share of the cross-division league-cup ties, the share of
 * each continental cup's titles of its most successful league among `leagues`, the share of match dates the prime starters start;
 * `titles[cup][league]` counts the titles.
 */
export function cupMetrics(seasons: readonly CupFacts[], leagues: number): { metrics: Record<string, number>; titles: number[][] } {
  const sum = (f: (c: CupFacts) => number) => seasons.reduce((t, c) => t + f(c), 0)
  const titles = [0, 1].map((c) => Array.from({ length: leagues }, (_, l) => seasons.filter((x) => x.titleLeagues[c] === l).length))
  return {
    titles,
    metrics: {
      secundaTieShare: sum((c) => c.secundaWins) / sum((c) => c.crossTies),
      victorumTopLeague: Math.max(...titles[0]) / seasons.length, bellatorumTopLeague: Math.max(...titles[1]) / seasons.length,
      primeStartShare: sum((c) => c.primeStarts) / sum((c) => c.primeDates),
    },
  }
}

/**
 * The facts of the season just played in `division` (the fixture's one by default), read at its summary; `start` is its
 * matchday-1 opening and `chain` what the observer read of each of its matches, when it watched. A world division counts the
 * training injuries of the clones its clubs hold at the summary.
 */
export function seasonFacts(
  session: Session, seed: string, start: Opening, chain: ReadonlyMap<FixtureIndex, ChainMatch> = new Map(),
  division: DivisionId = 0,
): SeasonFacts {
  const { world } = session
  const st = world.seasonState.divisions[division]
  const fixtures = schedule(st.positions)
  const results = st.results.map((r) => { if (!r) throw new Error('a match was not played'); return r })
  const own = new Set(world.divisions[division].clubIds)
  const training = world.divisions.length === 1 ? world.seasonState.trainingInjuries
    : world.seasonState.trainingInjuries.filter((i) => { const k = world.clones[i.cloneId]?.clubId; return k !== null && k !== undefined && own.has(k) })
  const youngStarts: Record<ClubId, number> = {}
  for (const r of results) {
    for (const [side, k] of [['home', fixtures[r.fixture].homeId], ['away', fixtures[r.fixture].awayId]] as const) {
      const young = r.lineups[side].starters.filter((id) => { const c = world.clones[id]; return c !== undefined && ageOf(c, world.season) <= WM75.youthMaxAge }).length
      youngStarts[k] = (youngStarts[k] ?? 0) + young
    }
  }
  // WM-277: the division's completed loans, their age, share and borrower popularity, and the league starts of loanees
  const loans = (world.news ?? [])
    .filter((x) => x.kind === 'loan' && x.season === world.season && x.toClubId !== null && own.has(x.toClubId))
    .map((x) => {
      const c = world.clones[x.cloneId]
      const borrower = x.toClubId!, owner = x.fromClubId
      return {
        age: c ? ageOf(c, world.season) : 0, share: x.share ?? 0,
        down: owner !== null && world.clubs[borrower].popularity < world.clubs[owner].popularity,
      }
    })
  const holders = new Set<ClubId>()
  for (const c of Object.values(world.clones)) if (c.loan && c.clubId !== null && own.has(c.clubId)) holders.add(c.clubId)
  let loanStarts = 0, borrowerStarts = 0
  for (const r of results) {
    const f = fixtures[r.fixture]
    for (const [side, k] of [['home', f.homeId], ['away', f.awayId]] as const) {
      const starters = r.lineups[side].starters
      if (holders.has(k)) borrowerStarts += starters.length
      for (const id of starters) { const c = world.clones[id]; if (c?.loan && c.clubId === k) loanStarts++ }
    }
  }
  return {
    seed: world.divisions.length === 1 ? seed : `${seed}:${division}`,
    matches: results.map((r) => ({
      homeId: fixtures[r.fixture].homeId, awayId: fixtures[r.fixture].awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals,
      goals: r.scorers.map((g, i): GoalFact => ({
        side: g.side === 'home' ? 0 : 1, minute: r.goalMinutes[i].minute, cloneId: g.cloneId,
        bench: g.cloneId !== null && !r.lineups[g.side].starters.includes(g.cloneId),
      })),
      ...(chain.has(r.fixture) ? { chain: chain.get(r.fixture)! } : {}),
    })),
    ratings: results.flatMap((r) => [...r.ratings.home.slice(0, r.lineups.home.starters.length), ...r.ratings.away.slice(0, r.lineups.away.starters.length)]),
    injuries: [...results.flatMap((r) => r.injuries.map((i) => i.matchdays)), ...training.map((i) => i.matchdays)],
    ...start,
    youngStarts,
    loans: { clubs: own.size, loans, loanStarts, borrowerStarts },
  }
}

/**
 * `seasons` independent careers on seeds `seed`…`seed + seasons − 1`, one season each, on `threads` worker threads (
 * threads.ts), in seed order; 1, the default, plays them on this thread.
 */
export async function runSeasons(opts: { pack: PackIndex; seasons: number; seed: number; threads?: number }): Promise<SeasonMetrics[]> {
  if ((opts.threads ?? 1) <= 1) return Array.from({ length: opts.seasons }, (_, i) => seasonMetrics(playSeason(opts.pack, String(opts.seed + i))))
  const jobs = Array.from({ length: opts.seasons }, (_, i): SeedJob => ({ kind: 'season', seed: opts.seed + i }))
  return onThreads<SeasonMetrics>({ pack: opts.pack, jobs, threads: opts.threads! })
}

/**
 * Coaches at one point of a four-league career: the coach clones, the AI clubs without one, the star order of the benches (WM-222),
 * the youngest and oldest coach, and the shares of the pack's coaches (WM-225) and of each role's legends (WM-137) whose DNA
 * has no living clone, player or coach, and is not cooling down.
 */
export interface CoachFacts {
  coaches: number; benchless: number
  tierGap: number    // the fewest stars of a Liga Prima manager less the most of a Liga Secunda manager
  freeGap: number    // the fewest stars of a manager less the most of a free coach
  minAge: number; maxAge: number
  coachDnaFree: number
  dnaFree: Record<Role, number>
}

export function coachFacts(session: Session): CoachFacts {
  const { world, pack } = session
  const coaches = Object.values(world.coaches ?? {})
  const stars = (c: (typeof coaches)[number]) => pack.coachByPerson.get(c.dnaId)!.stars
  const tier = (k: ClubId) => divisionTier(world, world.divisions.findIndex((v) => v.clubIds.includes(k)))
  const at = (f: (c: (typeof coaches)[number]) => boolean) => coaches.filter(f).map(stars)
  const managers = at((c) => c.clubId !== null)
  const ages = coaches.map((c) => world.season - c.birthSeason)
  const blocked = blockedDna(world)
  const freeShare = (ids: readonly number[]) => ids.filter((id) => !blocked.has(id as never)).length / ids.length
  const ai = clubIdsOf(world).filter((k) => k !== world.userClubId)
  return {
    coaches: coaches.length,
    benchless: ai.filter((k) => !coaches.some((c) => c.clubId === k)).length,
    // WM-225: a world without Liga Secunda has no Liga Secunda manager, and no gap
    tierGap: hasSecunda(world) ? Math.min(...at((c) => c.clubId !== null && tier(c.clubId) === 0)) - Math.max(...at((c) => c.clubId !== null && tier(c.clubId) === 1)) : NaN,
    freeGap: Math.min(...managers) - Math.max(...at((c) => c.clubId === null)),
    minAge: Math.min(...ages), maxAge: Math.max(...ages),
    coachDnaFree: freeShare(pack.coachDnaIds),
    dnaFree: Object.fromEntries(ROLES.map((r) => [r, freeShare(pack.dnaIdsByRole[r])])) as Record<Role, number>,
  }
}

/**
 * WM-137 at a rollover's youth draw: the share of each role's legends free when the intake drew, read right after `continue`.
 * By then every DNA the intake drew is blocked, drafted or cooling down, and nothing else has moved; `drawDna` throws when a role
 * runs short, so the intake drew exactly WM37.league.split of each role in each league, which is added back.
 */
export function intakePool(session: Session): Record<Role, number> {
  const { world, pack } = session
  const blocked = blockedDna(world)
  return Object.fromEntries(ROLES.map((r) => {
    const ids = pack.dnaIdsByRole[r]
    const drawn = world.leagues.reduce((n, _, l) => n + (leagueDivisions(world, l).length > 1 ? WM37.league.split : WM37.split)[r], 0)
    return [r, (ids.filter((id) => !blocked.has(id as never)).length + drawn) / ids.length]
  })) as Record<Role, number>
}

/** The figures COACH_BANDS and WORLD_LONG_BANDS read over several points: the fewest and most coaches, the lowest gaps and shares, the youngest and oldest. */
export function coachMetrics(points: readonly CoachFacts[]): Record<string, number> {
  const lo = (f: (c: CoachFacts) => number) => Math.min(...points.map(f)), hi = (f: (c: CoachFacts) => number) => Math.max(...points.map(f))
  return {
    coachesMin: lo((c) => c.coaches), coachesMax: hi((c) => c.coaches), benchlessMax: hi((c) => c.benchless),
    tierGapMin: lo((c) => c.tierGap), freeGapMin: lo((c) => c.freeGap), ageMin: lo((c) => c.minAge), ageMax: hi((c) => c.maxAge),
    coachDnaFreeMin: lo((c) => c.coachDnaFree),
    ...Object.fromEntries(ROLES.map((r) => [`dnaFree${r}Min`, lo((c) => c.dnaFree[r])])),
  }
}

/** One four-league season: the metrics of each of its 8 divisions, by DivisionId, WM-126's gap of each league at matchday 1, its cups' facts and its coaches at matchday 1. */
export interface WorldSeason { seed: string; divisions: SeasonMetrics[]; gaps: number[]; cups: CupFacts; coaches?: CoachFacts }

/** The four-league career on `seed`, one season (WM-114, WM-126). */
export function worldSeason(pack: PackIndex, clubs: AlmanacClubs, seed: number, size?: WorldSize): WorldSeason {
  const played = playWorldSeason(pack, String(seed), clubs, size ? { size } : {})
  return { seed: String(seed), divisions: played.divisions.map(seasonMetrics), gaps: played.gaps ?? [], cups: played.cups!, coaches: played.coaches! }
}

/**
 * `seasons` independent four-league careers on seeds `seed`…`seed + seasons − 1`, one season each, on `threads` worker threads
 *, in seed order; `onSeason` hears the count done.
 */
export async function runWorldSeasons(opts: {
  pack: PackIndex; clubs: AlmanacClubs; seasons: number; seed: number; size?: WorldSize; threads?: number; onSeason?: (i: number) => void
}): Promise<WorldSeason[]> {
  if ((opts.threads ?? 1) <= 1) {
    return Array.from({ length: opts.seasons }, (_, i) => {
      const season = worldSeason(opts.pack, opts.clubs, opts.seed + i, opts.size)
      opts.onSeason?.(i + 1)
      return season
    })
  }
  const jobs = Array.from({ length: opts.seasons }, (_, i): SeedJob => ({ kind: 'world', seed: opts.seed + i }))
  return onThreads<WorldSeason>({ pack: opts.pack, jobs, threads: opts.threads!, clubs: opts.clubs, size: opts.size, onDone: (_, __, done) => opts.onSeason?.(done) })
}
