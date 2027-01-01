// Lineups (WM-17, WM-18, WM-24, WM-39, WM-75): validation, the optimal assignment per formation, the
// formation with the highest club strength, and the matchday-1 lineups behind the season's means. At an AI club with a
// manager the choice and the youth bonus read him (WM-228, WM-230).
import { clonesOfClub, clubIdsOf } from './club-index.ts'
import { ageOf } from './ageing.ts'
import { ATTR_INDEX } from './attrs.ts'
import { draftScore } from './ai/draft.ts'
import { NO_MANAGERS, knownFormations, youthBonus, type ManagerTerms, type Managers } from './coach.ts'
import { WM18, WM24, WM39, WM53, WM75, WM173, WM180, WM194, WM313 } from './constants.ts'
import type { Derived } from './derived.ts'
import { familiarityReader, familiarityWeight, type FamiliarityReader } from './familiarity.ts'
import { matchFactorOf } from './fatigue.ts'
import { solveAssignment } from './hungarian.ts'
import type { CloneId, ClubId } from './ids.ts'
import { SLOTS, SLOT_INDEX, awkwardAt, awkwardSlots, classOf, slotLine, slotSide, type PlayClass } from './positions.ts'
import { clubStrength, offence, resistance, slotValue, slotValues, teamPhases } from './strength.ts'
import type { Clone, Competition, FormationId, LeagueMeans, Lineup, LineupPolicy, LineupProblem, Session, Slot, Tactics, Takers, World } from './types.ts'

export const FORMATION_IDS = Object.keys(WM18.formations) as FormationId[]
/** WM-313: the four lineup policies the user's club may pick by. */
export const LINEUP_POLICIES: readonly LineupPolicy[] = ['best', 'balanced', 'turnover', 'youth']
/** WM-313: whether `x` is one of the four lineup policies. */
export const isLineupPolicy = (x: unknown): x is LineupPolicy => typeof x === 'string' && (LINEUP_POLICIES as readonly string[]).includes(x)
// WM-313: the policy a call uses: `policy` when given, else `rotation` decides as WM-75 did (false best, true balanced).
const policyOf = (rotation: boolean, policy?: LineupPolicy): LineupPolicy => policy ?? (rotation ? 'balanced' : 'best')
// WM-313: the league matchdays of the season the club has already played, from its division's results.
function playedMatchdays(world: World, clubId: ClubId): number {
  const d = world.divisions.findIndex((v) => v.clubIds.includes(clubId))
  const st = d < 0 ? undefined : world.seasonState.divisions[d]
  if (!st) return 0
  const per = st.positions.length / 2
  return per > 0 ? Math.floor(st.results.filter((r) => r !== null).length / per) : 0
}
export const NEUTRAL_TACTICS: Tactics = { tempo: WM53.neutral, width: WM53.neutral, pressing: WM53.neutral, lineHeight: WM53.neutral, passingStyle: WM53.neutral, mentality: WM53.neutral }

/** Division 0's competition id, the default where a club's division is not given: the 20-club fixture plays it alone (runtime-design §5.3, §19.1). */
export const LEAGUE: Competition = 0
/** §5.3: competitions 0–7 are divisions, 8–13 cups. */
export const FIRST_CUP: Competition = 8
/** §5.3, WM-216, WM-217: the summer friendlies, a competition of their own after the six cups; its cards count nowhere. */
export const FRIENDLY: Competition = 14
/**
 * WM-179, DEC-70: the competition a card and a suspension count in. The league matches of every division of every league
 * are one competition, kept under LEAGUE, so a league suspension follows the clone through a promotion, a relegation or a
 * change of club; each cup keeps its own.
 */
export const cardKey = (competition: Competition): Competition => (competition < FIRST_CUP ? LEAGUE : competition)
/** WM-179: the clone still owes a match in this competition. */
export const isSuspended = (c: Clone, competition: Competition): boolean => (c.cards[cardKey(competition)]?.bans ?? 0) > 0

const inAcademy = (world: World, c: Clone) => ageOf(c, world.season) < WM39.eligibleAge
/**
 * The club's clones that can play a match of the competition: not injured and not suspended in it (WM-24, WM-179), ascending
 * id. `pool` holds the club's clones in ascending id when the caller keeps them (the club's, from the club index, by default).
 */
export const available = (world: World, clubId: ClubId, competition: Competition = LEAGUE, pool: readonly Clone[] = clonesOfClub(world, clubId)): Clone[] =>
  pool.filter((c) => c.clubId === clubId && c.injuredFor === 0 && !isSuspended(c, competition))

// WM-24: when fewer than 11 eligible clones are fit, the fit academy clones that complete the lineup,
// highest draftScore first, ties to the lower clone id.
function academyFill(world: World, d: Derived, fit: readonly Clone[]): Clone[] {
  const missing = WM24.size - fit.filter((c) => !inAcademy(world, c)).length
  if (missing <= 0) return []
  return fit.filter((c) => inAcademy(world, c))
    .sort((a, b) => draftScore(world, d, b.id) - draftScore(world, d, a.id) || a.id - b.id)
    .slice(0, missing)
}

/**
 * WM-24, WM-39: whose choice a lineup is. The user's own lineup ('user') may field and bench any fit academy clone of his club;
 * an automatic one ('auto': an AI club's, and the user's club under the harness, WM-114) takes academy clones only for the places
 * WM-24's shortage rule leaves them.
 */
export type LineupRule = 'user' | 'auto'
/** The rule of the user's stored lineup: his own, or automatic when the harness plays his club (WM-114). */
export const ruleOf = (session: Pick<Session, 'harness'>): LineupRule => (session.harness?.userAi === true ? 'auto' : 'user')

/**
 * WM-24, WM-179: 11 distinct fit clones of the club, none suspended in the competition. Under the 'auto' rule academy clones only
 * fill the places the fit eligible clones leave open, any of them, and later ones are
 * flagged; under the 'user' rule any fit academy clone may start. Each captain listed in the lineup (WM-194) is one of
 * its starters, listed once, 3 at most.
 */
export function validateLineup(world: World, clubId: ClubId, lineup: Lineup, competition: Competition = LEAGUE, rule: LineupRule = 'auto'): LineupProblem[] {
  const out: LineupProblem[] = []
  if (!FORMATION_IDS.includes(lineup.formation)) out.push({ code: 'formation', formation: String(lineup.formation) })
  if (lineup.starters.length !== WM24.size) out.push({ code: 'size', count: lineup.starters.length })
  let open = rule === 'user' ? Infinity : Math.max(0, WM24.size - available(world, clubId, competition).filter((c) => !inAcademy(world, c)).length)
  const seen = new Set<CloneId>()
  lineup.starters.forEach((cloneId, slotIndex) => {
    const c = Object.hasOwn(world.clones, cloneId) ? world.clones[cloneId] : undefined
    if (!c || c.clubId !== clubId) out.push({ code: 'not-in-club', cloneId, slotIndex })
    else if (seen.has(cloneId)) out.push({ code: 'duplicate', cloneId, slotIndex })
    else if (c.injuredFor > 0) out.push({ code: 'injured', cloneId, slotIndex })
    else if (isSuspended(c, competition)) out.push({ code: 'suspended', cloneId, slotIndex })
    else if (inAcademy(world, c)) {
      if (open > 0) open--
      else out.push({ code: 'academy', cloneId, slotIndex })
    }
    seen.add(cloneId)
  })
  // WM-194: each captain the user lists is one of the starters, listed once; a list holds 3 at most
  const caps = lineup.captains ?? []
  caps.forEach((cloneId, i) => {
    if (!lineup.starters.includes(cloneId) || caps.indexOf(cloneId) !== i || i >= WM194.list) out.push({ code: 'captain', cloneId })
  })
  if (lineup.bench) out.push(...benchProblems(world, clubId, lineup, lineup.bench, competition, rule))
  return out
}

/**
 * WM-180: a named bench holds 7 distinct clones of the club aged 16 or more, outside the eleven, not injured and not suspended
 * in the competition, or every such clone when the club has fewer than 7. Under the 'user' rule fit academy clones may sit
 * there too, and a bench of fewer than 7 is short only below the number of such eligible clones.
 */
function benchProblems(world: World, clubId: ClubId, lineup: Lineup, bench: readonly CloneId[], competition: Competition, rule: LineupRule): LineupProblem[] {
  const out: LineupProblem[] = []
  const xi = new Set(lineup.starters)
  const can = Math.min(WM180.bench, available(world, clubId, competition).filter((c) => !inAcademy(world, c) && !xi.has(c.id)).length)
  if (rule === 'user' ? bench.length < can || bench.length > WM180.bench : bench.length !== can) out.push({ code: 'bench-size', count: bench.length })
  const seen = new Set<CloneId>()
  bench.forEach((cloneId, benchIndex) => {
    const c = Object.hasOwn(world.clones, cloneId) ? world.clones[cloneId] : undefined
    const reason = !c || c.clubId !== clubId ? 'not-in-club' : seen.has(cloneId) ? 'duplicate' : xi.has(cloneId) ? 'starter'
      : rule === 'auto' && inAcademy(world, c) ? 'academy' : c.injuredFor > 0 ? 'injured' : isSuspended(c, competition) ? 'suspended' : null
    if (reason) out.push({ code: 'bench', reason, cloneId, benchIndex })
    seen.add(cloneId)
  })
  return out
}

// WM-24 candidates in ascending clone id: fit eligible clones not suspended in the competition (WM-179), completed by
// fit academy clones by draftScore; under a policy that rests (balanced, turnover, youth) clones below the rest condition
// are rested while 11 others remain (WM-75; WM-313's rest threshold for turnover).
function candidates(world: World, d: Derived, clubId: ClubId, policy: LineupPolicy, competition: Competition, clones?: readonly Clone[]): Clone[] {
  const fit = available(world, clubId, competition, clones)
  let pool = [...fit.filter((c) => !inAcademy(world, c)), ...academyFill(world, d, fit)]
  if (pool.length < WM24.size) throw new Error(`club ${clubId} has fewer than 11 available clones`)
  if (policy !== 'best') {
    const rest = policy === 'turnover' ? WM313.turnover.rest : WM75.rest
    const tired = pool.filter((c) => c.condition < rest)
    const back = new Set(tired.sort((a, b) => b.condition - a.condition || a.id - b.id)
      .slice(0, Math.max(0, WM24.size - (pool.length - tired.length))))
    pool = pool.filter((c) => c.condition >= rest || back.has(c))
  }
  return pool.sort((a, b) => a.id - b.id)
}

// Each candidate's terms, read once per call: slot values in SLOTS order, match factor, the bonus of the WM-313 policy
// (WM-75's youth bonus under balanced, WM-230 under the club's manager; turnover adds WM-313's freshness for the starts share;
// youth adds WM-313's bonus to the manager's), and the slots it fills Awkward as bits by SLOT_INDEX (WM-20).
interface CandidateTerms {
  rows: Float64Array[]
  matchFactors: Float64Array
  bonuses: Float64Array
  awkward: Uint32Array
}

function candidateTerms(world: World, d: Derived, cands: readonly Clone[], policy: LineupPolicy, youth: number, clubId: ClubId): CandidateTerms {
  const rows: Float64Array[] = []
  const matchFactors = new Float64Array(cands.length)
  const bonuses = new Float64Array(cands.length)
  const awkward = new Uint32Array(cands.length)
  const played = policy === 'turnover' ? playedMatchdays(world, clubId) : 0
  cands.forEach((c, j) => {
    rows.push(slotValues(d, c.id))
    matchFactors[j] = matchFactorOf(world, d, c.id)
    const young = ageOf(c, world.season) <= WM75.youthMaxAge
    bonuses[j] = policy === 'balanced' ? (young ? youth : 0)
      : policy === 'turnover' ? (young ? youth : 0) + (played > 0 ? WM313.turnover.fresh * (1 - Math.min(1, c.seasonStats.starts / played)) : 0)
      : policy === 'youth' ? (young ? WM313.youth.bonus + youth : 0)
      : 0
    awkward[j] = awkwardSlots(c)
  })
  return { rows, matchFactors, bonuses, awkward }
}

// WM-24's optimal assignment of one formation from the candidates' terms: the fewest clones Awkward, then the highest total.
function assign(terms: CandidateTerms, cands: readonly Clone[], formation: FormationId): Lineup {
  const slots = WM18.formations[formation]
  const n = cands.length
  const value = new Float64Array(slots.length * n)
  const { rows, matchFactors, bonuses, awkward } = terms
  let lo = Infinity, hi = -Infinity
  slots.forEach((slot, i) => {
    const k = SLOT_INDEX[slot]
    for (let j = 0; j < n; j++) {
      const v = rows[j][k] * matchFactors[j] + bonuses[j]
      value[i * n + j] = v
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
  })
  // each Awkward cell loses more than any two assignments' totals can differ, so the optimum fields the fewest clones
  // Awkward and, among the assignments with that many, has the highest total.
  const penalty = slots.length * (hi - lo) + 1
  slots.forEach((slot, i) => {
    const bit = 1 << SLOT_INDEX[slot]
    for (let j = 0; j < n; j++) if (awkward[j] & bit) value[i * n + j] -= penalty
  })
  const cols = solveAssignment(value, slots.length, n)
  return { formation, starters: Array.from(cols, (j) => cands[j].id) }
}

// each club's last formation lineups with every number and formation they were read from. A window's day after day asks for
// them again with nothing changed; a clone, a value or a formation that differs reads them anew.
interface KeptLineups { from: Float64Array; known: string; lineups: readonly Lineup[] }
const keptLineups = new WeakMap<World['clones'], Map<ClubId, KeptLineups>>()

// All `assign` reads: per candidate his id, match factor, bonus, Awkward slots and slot values.
function termsRow(terms: CandidateTerms, cands: readonly Clone[]): Float64Array {
  const width = SLOTS.length + 4, out = new Float64Array(cands.length * width)
  cands.forEach((c, j) => {
    const at = j * width
    out[at] = c.id
    out[at + 1] = terms.matchFactors[j]
    out[at + 2] = terms.bonuses[j]
    out[at + 3] = terms.awkward[j]
    out.set(terms.rows[j], at + 4)
  })
  return out
}
const sameNumbers = (a: Float64Array, b: Float64Array): boolean => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

/** The optimal assignment for one formation (WM-24, WM-75 with rotation, WM-230 under the club's `manager`; WM-313's `policy` when given). */
export function formationLineup(world: World, d: Derived, clubId: ClubId, formation: FormationId, opts: { rotation: boolean; competition?: Competition; manager?: ManagerTerms | null; policy?: LineupPolicy }): Lineup {
  const policy = policyOf(opts.rotation, opts.policy)
  const cands = candidates(world, d, clubId, policy, opts.competition ?? LEAGUE)
  const terms = candidateTerms(world, d, cands, policy, youthBonus(opts.manager ?? null), clubId)
  return assign(terms, cands, formation)
}

/**
 * The optimal assignment of each formation the club may choose (WM-228: its `manager`'s, else WM-18's first six) and of
 * 4-4-2, in FORMATION_IDS order (WM-24, WM-75 with rotation, WM-230 under the club's `manager`; WM-313's `policy` when given); none depends on the means.
 * `pool` is as `available`'s.
 */
export function formationLineups(world: World, d: Derived, clubId: ClubId, opts: { rotation: boolean; competition?: Competition; pool?: readonly Clone[]; manager?: ManagerTerms | null; policy?: LineupPolicy }): Lineup[] {
  const policy = policyOf(opts.rotation, opts.policy)
  const cands = candidates(world, d, clubId, policy, opts.competition ?? LEAGUE, opts.pool)
  const youth = youthBonus(opts.manager ?? null), known = knownFormations(opts.manager ?? null)
  const terms = candidateTerms(world, d, cands, policy, youth, clubId)
  // the formations the club may choose (WM-228), and 4-4-2, which the division's means read (WM-17), in FORMATION_IDS order
  const formations = FORMATION_IDS.filter((f) => f === '4-4-2' || known.includes(f))
  let clubs = keptLineups.get(world.clones)
  if (!clubs) keptLineups.set(world.clones, (clubs = new Map()))
  const from = termsRow(terms, cands), key = `${policy} ${formations.join(' ')}`   // WM-313: the policy is part of the key
  let kept = clubs.get(clubId)
  if (!kept || kept.known !== key || !sameNumbers(kept.from, from)) {
    clubs.set(clubId, (kept = { from, known: key, lineups: formations.map((formation) => assign(terms, cands, formation)) }))
  }
  return kept.lineups.map((l) => ({ formation: l.formation, starters: [...l.starters] }))   // the caller's own copies
}

/**
 * WM-24, WM-228: of one club's formation lineups (FORMATION_IDS order) on a formation it may choose (its `manager`'s, else
 * WM-18's first six), the one with the highest s against `means`, ties to the first listed. WM-254: with the club's
 * familiarity `fam`, each formation's s gains 2 × F × fam / 255, so a squad keeps the shape it knows; none when `fam` is null.
 */
export function bestLineup(world: World, d: Derived, lineups: readonly Lineup[], means: LeagueMeans, manager: ManagerTerms | null = null, fam: FamiliarityReader | null = null): Lineup {
  const known = knownFormations(manager)
  let best: Lineup | null = null, bestS = -Infinity
  for (const lineup of lineups) {
    if (!known.includes(lineup.formation)) continue
    const s = clubStrength(teamPhases(world, d, lineup), means) + (fam ? familiarityWeight(fam(lineup.formation)) : 0)
    if (s > bestS) { best = lineup; bestS = s }
  }
  if (!best) throw new Error(`bestLineup: none of the lineups is in ${known.join(', ')} (WM-228)`)
  return best
}

/** WM-24, WM-228: of the formations the club may choose, the one whose optimal lineup has the highest s against `means`, its familiarity weighed (WM-254); WM-313's `policy` when given. */
export const autoLineup = (world: World, d: Derived, clubId: ClubId, means: LeagueMeans, opts: { rotation: boolean; competition?: Competition; manager?: ManagerTerms | null; policy?: LineupPolicy }): Lineup =>
  bestLineup(world, d, formationLineups(world, d, clubId, opts), means, opts.manager ?? null, familiarityReader(world, clubId))

/** Means of O and Rs over lineups (WM-17, WM-25); `lineExp` as teamPhases' (WM-25's reference reads its own). */
export function lineupMeans(world: World, d: Derived, lineups: readonly Lineup[], lineExp?: number): LeagueMeans {
  let o = 0, rs = 0
  for (const l of lineups) {
    const p = teamPhases(world, d, l, lineExp)
    o += offence(p)
    rs += resistance(p)
  }
  return { offence: o / lineups.length, resistance: rs / lineups.length }
}

/**
 * WM-17: the auto-lineup at matchday 1 (AI policy) of every club of one division (`clubIds`, every club by default), the
 * formations chosen against the means of those clubs' 4-4-2 auto-lineups, and the means of the chosen lineups, fixed for
 * the season. A club leaves out the clones suspended in `competition`, its division. `managers` gives each AI club's manager
 * (WM-228, WM-230; none by default). `formations` gives a club's formation lineups (formationLineups under its manager by
 * default), for a caller that keeps them. `pick` is the means of the 4-4-2 lineups the formations were chosen against (WM-257's
 * friendly choice for the user's manager reads them).
 */
export function openingLineups(
  world: World, d: Derived, clubIds?: readonly ClubId[], competition: Competition = LEAGUE, managers: Managers = NO_MANAGERS,
  formations: (k: ClubId) => readonly Lineup[] = (k) => formationLineups(world, d, k, { rotation: true, competition, manager: managers(k) }),
): { means: LeagueMeans; lineups: Record<ClubId, Lineup>; pick: LeagueMeans } {
  const clubs = clubIds ? [...clubIds].sort((a, b) => a - b) : clubIdsOf(world)
  const all = new Map(clubs.map((k) => [k, formations(k)]))
  const pick = lineupMeans(world, d, clubs.map((k) => all.get(k)!.find((l) => l.formation === '4-4-2')!))
  const lineups: Record<ClubId, Lineup> = {}
  for (const k of clubs) lineups[k] = bestLineup(world, d, all.get(k)!, pick, managers(k), familiarityReader(world, k))   // WM-254
  return { means: lineupMeans(world, d, clubs.map((k) => lineups[k])), lineups, pick }
}

const SIDE = { L: -1, C: 0, R: 1 } as const
const slotGap = (a: Slot, b: Slot): number => 2 * Math.abs(slotLine(a) - slotLine(b)) + Math.abs(SIDE[slotSide(a)] - SIDE[slotSide(b)])

/**
 * WM-24's rule on slots: for each slot of `from`, the index in `to` it is carried to. A slot `to` also has keeps its type, the earlier
 * first; each other, in `from`'s order, takes the free slot nearest it, 2 per line apart plus 1 per side apart, ties to the one listed
 * first. A followed match's places are carried onto a formation picked at a stop by the same rule.
 */
export function carryPlaces(from: readonly Slot[], to: readonly Slot[]): number[] {
  const taken: boolean[] = Array(to.length).fill(false), place: number[] = Array(from.length).fill(-1)
  from.forEach((s, i) => {
    const j = to.findIndex((slot, k) => slot === s && !taken[k])
    if (j >= 0) { place[i] = j; taken[j] = true }
  })
  from.forEach((s, i) => {
    if (place[i] >= 0) return
    let best = -1
    to.forEach((slot, k) => { if (!taken[k] && (best < 0 || slotGap(s, slot) < slotGap(s, to[best]))) best = k })
    place[i] = best; taken[best] = true
  })
  return place
}

/**
 * WM-24: the user's eleven carried onto another formation, nobody dropped and no slot left empty. Each starter whose slot the new formation also has
 * keeps that slot type, the earlier slot first; each other starter, in his old slot's order, takes the free slot nearest his old one,
 * 2 per line apart plus 1 per side apart, ties to the slot listed first. The captains and the bench stay as they are.
 */
export function carryLineup(lineup: Lineup, formation: FormationId): Lineup {
  const place = carryPlaces(WM18.formations[lineup.formation], WM18.formations[formation])
  const starters: CloneId[] = Array(place.length)
  lineup.starters.forEach((id, i) => { starters[place[i]] = id })
  return {
    formation, starters: starters as CloneId[], ...(lineup.captains ? { captains: [...lineup.captains] } : {}), ...(lineup.bench ? { bench: [...lineup.bench] } : {}),
  }
}

/** WM-194: the auto-pick's captains, the 3 starters highest on current leadership, ties to the lower clone id. */
export function bestCaptains(d: Derived, starters: readonly CloneId[]): CloneId[] {
  const k = ATTR_INDEX.leadership, v = (id: CloneId) => d.clones.get(id)!.current[k]
  return [...starters].sort((a, b) => v(b) - v(a) || a - b).slice(0, WM194.list)
}

/**
 * WM-173: the auto-pick's takers, for each list the 3 outfield starters highest on its attribute plus WM-173's offset of
 * their class (WM-210) (composure for penalties, longShots for free kicks, crossing for corners), a keeper by role last, ties to
 * the lower clone id.
 */
export function bestTakers(d: Derived, lineup: Lineup): Takers {
  const slots = WM18.formations[lineup.formation]
  const top = (attr: 'composure' | 'longShots' | 'crossing', offset: Readonly<Record<Exclude<PlayClass, 'GK'>, number>>) => {
    const k = ATTR_INDEX[attr]
    return lineup.starters.flatMap((id, i) => {
      const slot = slots[i]
      if (slot === 'GK') return []
      const c = d.clones.get(id)!, cls = classOf({ slot, role: c.role })
      return [{ id, gk: cls === 'GK', score: c.current[k] + (cls === 'GK' ? 0 : offset[cls]) }]
    }).sort((a, b) => Number(a.gk) - Number(b.gk) || b.score - a.score || a.id - b.id).slice(0, WM173.list).map((x) => x.id)
  }
  return {
    penalty: top(WM173.attr.penalty, WM173.offset.penalty),
    freeKick: top(WM173.attr.freeKickShot, WM173.offset.freeKickShot),
    corner: top(WM173.attr.corner, WM173.offset.corner),
  }
}

/** WM-180: the indices of a named bench's places that cannot stand (another club's, a repeat, a starter, academy, injured, suspended). */
export const benchProblemsOf = (world: World, clubId: ClubId, lineup: Lineup, competition: Competition, rule: LineupRule = 'auto'): number[] =>
  benchProblems(world, clubId, lineup, lineup.bench ?? [], competition, rule).flatMap((p) => (p.code === 'bench' ? [p.benchIndex] : []))

/**
 * WM-24: the lineup with each starter who cannot play (validateLineup's slot problems under `rule`) replaced, slot by slot in
 * order, by the fit clone of the club highest on slotValue × match factor there among those who fill it Competent or better, an
 * Awkward one only when none is left, the bench's included, ties to the lower id; academy
 * clones only for the places WM-24 leaves them. A slot with no clone to take it keeps its starter.
 */
export function fillLineup(world: World, d: Derived, clubId: ClubId, lineup: Lineup, competition: Competition, rule: LineupRule = 'auto'): Lineup {
  const bad = new Set(validateLineup(world, clubId, { formation: lineup.formation, starters: lineup.starters }, competition, rule)
    .flatMap((p) => ('slotIndex' in p ? [p.slotIndex] : [])))
  if (bad.size === 0) return lineup
  const slots = WM18.formations[lineup.formation]
  const starters = [...lineup.starters]
  let pool: Clone[]
  try { pool = candidates(world, d, clubId, 'best', competition) } catch { pool = available(world, clubId, competition) }
  for (const i of [...bad].sort((a, b) => a - b)) {
    const used = new Set(starters.filter((_, j) => j !== i && !bad.has(j)))
    let best: Clone | null = null, bv = -Infinity, bAwk = true
    for (const c of pool) {
      if (used.has(c.id)) continue
      const awk = awkwardAt(c, slots[i])
      if (awk && !bAwk) continue
      const v = slotValue(d, c.id, slots[i]) * matchFactorOf(world, d, c.id)
      if ((bAwk && !awk) || v > bv || (v === bv && c.id < best!.id)) { bv = v; best = c; bAwk = awk }
    }
    if (best) { starters[i] = best.id; bad.delete(i) }
  }
  return { ...lineup, starters }
}
