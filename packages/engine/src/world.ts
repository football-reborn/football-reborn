// The season-1 world (WM-12…WM-16, WM-37…WM-39, WM-124…WM-126, WM-144…WM-147; runtime-design §9.7, §19.1): pool
// sampling, clone creation and naming, every club's 18 (DEC-64), the draft by role with the AI choosing for every club, the
// academy seed and the first shirt numbers. League membership comes from the pack (DEC-27): the 20-club fixture is one league
// of one division. The four-league world is drawn from the pack's areas (drawWorld), and each of its clubs first takes its
// ex-players (addExPlayers).
import { clubsChanged } from './club-index.ts'
import type { AlmanacClubs, RuntimeFictionalClub, RuntimePack, RuntimePlayer } from '@football-reborn/contract'
import { ageOf } from './ageing.ts'
import { startReputation } from './board.ts'
import { chooseDraftPick } from './ai/draft.ts'
import { createClone, nameClone, nameCoach, nameReferee } from './clone.ts'
import { markPopularityStart } from './club-popularity.ts'
import { managersOf, type Managers } from './coach.ts'
import { seedFamiliarity } from './familiarity.ts'
import { seasonOneContracts } from './contracts.ts'
import { LEAGUE_SIZE, WM12, WM13, WM14, WM15, WM16, WM37, WM38, WM39, WM124, WM125, WM128, WM144, WM222, WM315 } from './constants.ts'
import { buildDerived, deriveClone, type Derived } from './derived.ts'
import { freeOfRole, runDraft, startDraft } from './draft.ts'
import { newClub, openFinances } from './finance.ts'
import { openSponsors } from './sponsors.ts'
import { openingLineups } from './lineup.ts'
import { newSeasonState } from './season.ts'
import { encodeWorld } from './codec.ts'
import { canonicalJson, hash128 } from './hash.ts'
import type { CloneId, ClubId, CoachId, DnaId } from './ids.ts'
import type { PackIndex } from './pack-index.ts'
import { startingPopularity } from './popularity.ts'
import { stream, type Rng } from './rng.ts'
import { divisionTier, leagueArea, leagueDivisions } from './fixtures.ts'
import { assignShirts, setClub } from './shirts.ts'
import { openValue } from './valuation.ts'
import type { Clone, Club, CoachClone, Lineup, Manager, Role, UserManager, World, WorldSize } from './types.ts'

/** Roles in the WM-12, WM-37 and WM-41 order. */
export const ROLES: readonly Role[] = ['P', 'D', 'M', 'F']

/** WM-12: pool clones per role for a world of `clubs` clubs, round(WM-15 quota × clubs × factor). */
export const poolPerRole = (clubs: number): Record<Role, number> =>
  Object.fromEntries(ROLES.map((r) => [r, Math.round(WM15.quota[r] * clubs * WM12.factor)])) as Record<Role, number>

const weightOf = (dna: RuntimePlayer): number =>
  dna.statureScore >= WM14.minStature && dna.statureScore <= WM14.maxStature ? WM14.weight : 0

/**
 * WM-14: n DNA of one role without replacement, weighted, scanning ascending ids; `blocked` DNA
 * (living or cooling down) are skipped and each pick joins it.
 */
export function drawDna(pack: PackIndex, role: Role, n: number, rng: Rng, blocked: Set<DnaId>): RuntimePlayer[] {
  const cands = pack.dnaIdsByRole[role].filter((id) => !blocked.has(id)).map((id) => pack.dnaById.get(id)!)
  const w = cands.map(weightOf)
  let total = w.reduce((s, x) => s + x, 0)
  if (w.filter((x) => x > 0).length < n) {
    throw new Error(`pack-too-small: role ${role} has ${w.filter((x) => x > 0).length} DNA to draw from, ${n} needed`)
  }
  const out: RuntimePlayer[] = []
  for (let k = 0; k < n; k++) {
    let u = rng.next() * total, i = 0
    while (i < cands.length - 1 && (w[i] === 0 || u >= w[i])) u -= w[i++]
    out.push(cands[i])
    blocked.add(cands[i].person as DnaId)
    total -= w[i]
    w[i] = 0
  }
  return out
}

/**
 * WM-37: n DNA of one role for the youth intake, scanning ascending ids. For each place one uniform picks
 * a DNA over every DNA of the role of positive weight, blocked or not, whose stature is the place's; a second
 * uniform then picks among the unused DNA of that stature, or of the nearest stature with one when none is left,
 * the lower stature on a tie. Each pick joins `blocked`. Throws pack-too-small with fewer than n unused DNA.
 */
export function drawIntakeDna(pack: PackIndex, role: Role, n: number, rng: Rng, blocked: Set<DnaId>): RuntimePlayer[] {
  const all = pack.dnaIdsByRole[role].map((id) => pack.dnaById.get(id)!).filter((dna) => weightOf(dna) > 0)
  const groups = new Map<number, RuntimePlayer[]>()
  let unused = 0
  for (const id of pack.dnaIdsByRole[role]) {
    if (blocked.has(id)) continue
    const dna = pack.dnaById.get(id)!
    if (weightOf(dna) <= 0) continue
    const list = groups.get(dna.statureScore)
    if (list) list.push(dna)
    else groups.set(dna.statureScore, [dna])
    unused++
  }
  if (unused < n) {
    throw new Error(`pack-too-small: role ${role} has ${unused} DNA to draw from, ${n} needed`)
  }
  const out: RuntimePlayer[] = []
  for (let k = 0; k < n; k++) {
    const stature = all[Math.floor(rng.next() * all.length)].statureScore
    let list = groups.get(stature)
    if (!list?.length) {
      let best: number | null = null
      for (const s of groups.keys()) {
        if (groups.get(s)!.length === 0) continue
        if (best === null || Math.abs(s - stature) < Math.abs(best - stature) || (Math.abs(s - stature) === Math.abs(best - stature) && s < best)) best = s
      }
      list = groups.get(best!)!
    }
    const picked = list.splice(Math.floor(rng.next() * list.length), 1)[0]
    out.push(picked)
    blocked.add(picked.person as DnaId)
  }
  return out
}

// WM-13: a band by its share, then a whole year uniform within it; the last band takes any remainder.
function drawAge(rng: Rng): number {
  let u = rng.next() * 100
  for (const band of WM13.bands) {
    if (u < band.pct) return rng.int(band.from, band.to)
    u -= band.pct
  }
  const last = WM13.bands[WM13.bands.length - 1]
  return rng.int(last.from, last.to)
}

/**
 * WM-12…WM-14 from stream(seed, 'pool'): the DNA of every role (P, D, M, F), then one age per DNA. The pool of `clubs` clubs
 * (the fixture's 20 by default) counts the clones the world already holds, the ex-players of WM-144, inside its per-role
 * total, and their DNA are not drawn again, nor those of `blocked`.
 */
export function samplePool(pack: PackIndex, seed: string, opts: { clubs?: number; living?: readonly Clone[]; blocked?: readonly DnaId[] } = {}): { dna: RuntimePlayer; age: number }[] {
  const rng = stream(seed, 'pool')
  const living = opts.living ?? []
  const blocked = new Set<DnaId>([...living.map((c) => c.dnaId), ...(opts.blocked ?? [])])   // `blocked`: the user's manager's DNA (WM-233)
  const total = poolPerRole(opts.clubs ?? LEAGUE_SIZE)
  const dnas = ROLES.flatMap((r) => drawDna(pack, r, total[r] - living.filter((c) => c.role === r).length, rng, blocked))
  return dnas.map((dna) => ({ dna, age: drawAge(rng) }))
}

/** A clone of `dna` aged `age` in the world's season, with the next clone id and its name, born at `clubId` (none by default). */
export function addClone(world: World, pack: PackIndex, dna: RuntimePlayer, age: number, clubId: ClubId | null = null): Clone {
  const id = world.nextCloneId++ as CloneId
  const birthYear = pack.personById.get(dna.person as DnaId)!.birthYear
  const clone = createClone(dna, { id, birthSeason: world.season - age, clubId, seed: world.seed, name: nameClone(world, pack, dna, id), birthYear })
  clone.popularity = startingPopularity(world, pack, clone)   // WM-242
  world.clones[id] = clone
  clubsChanged(world)
  return clone
}

/** Clubs by heritage, most first, ties to the lower club id (WM-125, WM-126, WM-144). */
function byHeritage(pack: PackIndex, clubIds: readonly ClubId[]): ClubId[] {
  const heritage = (k: ClubId) => pack.clubById.get(k)?.heritage ?? 0
  return [...clubIds].sort((a, b) => heritage(b) - heritage(a) || a - b)
}

/** WM-126: a league's season-1 ranking, its clubs by heritage, most first, ties to the lower club id; places from 0. */
export function heritageRank(pack: PackIndex, clubIds: readonly ClubId[]): Record<ClubId, number> {
  return Object.fromEntries(byHeritage(pack, clubIds).map((k, i) => [k, i])) as Record<ClubId, number>
}

/** WM-124: the league of a pack club's country; a country outside the named areas belongs to Novus Orbis, the last league. */
export function areaOf(country: string): number {
  const league = WM124.areas.findIndex((area) => (area as readonly string[]).includes(country))
  return league < 0 ? WM124.leagues - 1 : league
}

/** WM-124: the number of areas a pack has: its own areas' count, or the four WM-124 areas. */
export const areaCount = (pack: RuntimePack): number => pack.areas?.length ?? WM124.leagues

/** WM-124: the area a pack club is in: its own area when the pack has them, null when it names none or one out of range; else its country's area. */
export function areaOfClub(pack: RuntimePack, club: RuntimeFictionalClub): number | null {
  if (pack.areas === undefined) return areaOf(club.country)
  const n = areaCount(pack)
  return club.area !== undefined && Number.isInteger(club.area) && club.area >= 0 && club.area < n ? club.area : null
}

/** WM-124, WM-125: each area's clubs with at least one legend, in ascending id; a club in no area is in none. */
export function areaClubLists(pack: RuntimePack): RuntimeFictionalClub[][] {
  const areas: RuntimeFictionalClub[][] = Array.from({ length: areaCount(pack) }, () => [])
  for (const club of [...pack.fictionalClubs].sort((a, b) => a.id - b.id)) {
    if (club.heritage <= 0) continue
    const area = areaOfClub(pack, club)
    if (area !== null) areas[area].push(club)
  }
  return areas
}

/** WM-124, WM-125: each league's area clubs, the pack's clubs with at least one legend, in ascending id. */
export function areaClubs(pack: PackIndex): RuntimeFictionalClub[][] {
  return areaClubLists(pack.pack)
}

/** WM-124: whether the pack has own areas or keeps a club out (playable false), which the world's ownAreas mark records. */
export const readsOwnAreas = (pack: RuntimePack): boolean => pack.areas !== undefined || pack.fictionalClubs.some((c) => c.playable === false)

/** WM-124, WM-248: whether a world's leagues name areas the pack has; true for a world of no several leagues. */
export function worldFits(world: World, pack: RuntimePack): boolean {
  if (world.leagues.length <= 1) return true
  const n = areaCount(pack)
  return world.leagues.every((_, l) => {
    const area = leagueArea(world, l)
    return Number.isInteger(area) && area >= 0 && area < n
  })
}

/**
 * why `pack` cannot hold the four-league world of a career, the first shortfall as the draws count it, or null when it can: 43
 * clubs with a legend in each area (WM-251: the 40 drawn and WM-128's 3 entering at a rollover), each role's DNA of a drawable
 * stature for the pool of the world's clubs (WM-12, WM-14), and WM-222's coach DNA with one more for the user's manager (WM-233). A community almanac that the contract accepts but that
 * falls short here is refused before New Career draws from it.
 */
export function worldShortfall(pack: PackIndex): string | null {
  if (areaCount(pack.pack) < WM124.leagues) return `the almanac has ${areaCount(pack.pack)} areas, ${WM124.leagues} needed`
  const need = WM125.clubs + WM128.exits
  for (const [league, cands] of areaClubs(pack).entries()) {
    if (cands.length < need) return `league ${league} has ${cands.length} clubs with a legend, ${need} needed`
  }
  const pool = poolPerRole(WM124.leagues * WM125.clubs)
  for (const role of ROLES) {
    const n = pack.dnaIdsByRole[role].filter((id) => weightOf(pack.dnaById.get(id)!) > 0).length
    if (n < pool[role]) return `role ${role} has ${n} DNA to draw from, ${pool[role]} needed`
  }
  if (pack.coachDnaIds.length < WM222.coaches + 1) return `${pack.coachDnaIds.length} coach DNA to draw from, ${WM222.coaches + 1} needed`
  return null
}

/** WM-125: `n` of `cands` weighted by heritage and without replacement, one uniform per club drawn scanning `cands` in order. */
export function drawClubs(rng: Rng, cands: readonly RuntimeFictionalClub[], n: number): RuntimeFictionalClub[] {
  const w = cands.map((c) => c.heritage)
  let total = w.reduce((s, x) => s + x, 0)
  const drawn: RuntimeFictionalClub[] = []
  for (let k = 0; k < n; k++) {
    let u = rng.next() * total, i = 0
    while (i < cands.length - 1 && (w[i] === 0 || u >= w[i])) u -= w[i++]
    drawn.push(cands[i])
    total -= w[i]
    w[i] = 0
  }
  return drawn
}

/**
 * WM-124, WM-125: each league in turn draws its clubs from its area's pack clubs with at least one legend, weighted by
 * heritage and without replacement, one uniform per club drawn scanning ascending ids; the clubs with the most heritage,
 * ties to the lower id, form its Liga Prima (division 2 × league), the rest its Liga Secunda (2 × league + 1). The season-1
 * ranking is each league's heritage order (WM-126). Club ids are the pack's fictional-club ids. Throws pack-too-small when
 * an area holds fewer clubs than a league draws. A league for which `redrawOf` gives a stream takes its clubs from that stream
 * instead (the Redraw); `rng` still draws every league first, so the other leagues keep their clubs.
 */
export function drawWorld(pack: PackIndex, rng: Rng, redrawOf: (league: number) => Rng | null = () => null, size: WorldSize = FULL_WORLD): WorldShape {
  const shape: WorldShape = { leagues: [], divisions: [], rank: {} }
  const ascending = (clubs: readonly RuntimeFictionalClub[]) => clubs.map((c) => c.id as ClubId).sort((a, b) => a - b)
  const areas = areaClubs(pack), n = size.secunda ? WM125.clubs : WM125.division
  size.areas.forEach((area, league) => {
    const cands = areas[area]
    if (!cands) throw new Error(`pack-too-small: the almanac has ${areas.length} areas`)
    if (cands.length < n) throw new Error(`pack-too-small: league ${league} has ${cands.length} clubs with a legend, ${n} needed`)
    const first = drawClubs(rng, cands, n)
    const again = redrawOf(league)
    const drawn = again ? drawClubs(again, cands, n) : first
    const order = byHeritage(pack, ascending(drawn))
    if (size.secunda) shape.divisions.push({ clubIds: [...order.slice(0, WM125.division)].sort((a, b) => a - b) }, { clubIds: [...order.slice(WM125.division)].sort((a, b) => a - b) })
    else shape.divisions.push({ clubIds: ascending(drawn) })
    shape.leagues.push({ clubIds: ascending(drawn) })
    Object.assign(shape.rank, heritageRank(pack, order))
  })
  if (size.areas.some((a, l) => a !== l)) shape.areas = [...size.areas]   // WM-248: absent when league l plays area l
  return shape
}

const pctCache = new WeakMap<PackIndex, Map<string, number>>()

/**
 * WM-315: the world's heritage weight in whole percent: round(100 × reference / mean), `reference` legends a club with Liga
 * Secunda or without, `mean` the mean heritage of the clubs of WM315.draws worlds of `size` drawn from
 * stream('heritage-weight', 'world', i); from WM315.keepFrom to WM315.keepTo it is 100, and never under 1. Cached by pack and
 * size, as New Career asks at every redraw.
 */
export function heritagePct(pack: PackIndex, size: WorldSize): number {
  const key = `${size.areas.join(',')}|${size.secunda}`
  let cache = pctCache.get(pack)
  if (!cache) { cache = new Map(); pctCache.set(pack, cache) }
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  let sum = 0, n = 0
  for (let i = 0; i < WM315.draws; i++) {
    const shape = drawWorld(pack, stream('heritage-weight', 'world', i), () => null, size)
    for (const k of shape.leagues.flatMap((l) => l.clubIds)) { sum += pack.clubById.get(k)?.heritage ?? 0; n++ }
  }
  const reference = size.secunda ? WM315.reference.secunda : WM315.reference.alone
  const raw = Math.round((100 * reference) / (sum / n))
  const pct = raw >= WM315.keepFrom && raw <= WM315.keepTo ? 100 : Math.max(1, raw)
  cache.set(key, pct)
  return pct
}

/** WM-144: each pack club's candidates, the people of the legends `clubs` lists at one of its originals, ascending. */
export function exPlayerCandidates(pack: PackIndex, clubs: AlmanacClubs): ReadonlyMap<ClubId, readonly DnaId[]> {
  const fictionalOf = new Map<number, ClubId>()
  for (const club of pack.pack.fictionalClubs) {
    if (club.playable === false) continue
    for (const original of club.originals) fictionalOf.set(original, club.id as ClubId)
  }
  const found = new Map<ClubId, Set<DnaId>>()
  for (const player of pack.pack.players) {
    for (const real of clubs.legends[String(player.id)] ?? []) {
      const club = fictionalOf.get(real)
      if (club === undefined) continue
      if (!found.has(club)) found.set(club, new Set())
      found.get(club)!.add(player.person as DnaId)
    }
  }
  return new Map([...found].map(([club, people]) => [club, [...people].sort((a, b) => a - b)]))
}

/**
 * WM-144, at New Career before the pool: every club of the world takes up to its WM144.places of its ex-players. Each club's
 * candidates are shuffled once by stream(seed, 'ex-players', club); then WM144.rounds snake rounds over the clubs by heritage,
 * most first, ties to the lower id; on its turn a club takes its first candidate with no living clone (WM-14) whose role has
 * an open place, aged by WM-13 from the club's same stream, and a club with no such candidate passes. The clones are born at
 * their club (no arrival, WM-195; shirt numbers wait for assignShirts, WM-147). Returns their ids in the order taken.
 */
export function addExPlayers(world: World, pack: PackIndex, candidates: ReadonlyMap<ClubId, readonly DnaId[]>): CloneId[] {
  const order = byHeritage(pack, world.divisions.flatMap((v) => v.clubIds))
  const living = new Set<DnaId>(Object.values(world.clones).map((c) => c.dnaId))
  if (world.userManager) living.add(world.userManager.dnaId)   // WM-233: the user's manager's DNA is no ex-player
  const clubs = new Map(order.map((club) => {
    const rng = stream(world.seed, 'ex-players', club)
    const list = [...(candidates.get(club) ?? [])]
    rng.shuffle(list)
    return [club, { rng, list, next: 0, open: { ...WM144.places } as Record<Role, number> }]
  }))
  const taken: CloneId[] = []
  for (let round = 0; round < WM144.rounds; round++) {
    for (const club of round % 2 === 0 ? order : [...order].reverse()) {
      const c = clubs.get(club)!
      while (c.next < c.list.length) {
        const dna = pack.dnaById.get(c.list[c.next++])!
        const role = dna.role as Role
        if (living.has(dna.person as DnaId) || c.open[role] === 0) continue
        c.open[role]--
        living.add(dna.person as DnaId)
        taken.push(addClone(world, pack, dna, drawAge(c.rng), club).id)
        break
      }
    }
  }
  return taken
}

/** A world's leagues, its divisions by DivisionId, its season-1 ranking (runtime-design §19.1), its leagues' areas (WM-248) and its heritage weight (WM-315). */
export type WorldShape = Pick<World, 'leagues' | 'divisions' | 'rank' | 'areas' | 'heritagePct'>

/** WM-248: today's world, four leagues of two divisions, the four areas in order. */
export const FULL_WORLD: WorldSize = { areas: [0, 1, 2, 3], secunda: true }

/**
 * Season 1 of `shape`'s clubs with no clone yet and the WM-34 positions of every division; the phase waits for the caller.
 * Each club enters with its pack heritage, popularity, capacity, its division's season-1 budget and WM-108's season-1
 * expected revenue (WM-46, WM-103…WM-105, WM-130, step 5 of runtime-design §9.7).
 */
export function emptyWorld(pack: PackIndex, opts: { seed: string; userClubId: ClubId; shape: WorldShape; userManager?: UserManager }): World {
  const clubs: Record<ClubId, Club> = {}
  for (const id of opts.shape.divisions.flatMap((v) => v.clubIds)) clubs[id] = newClub(id, pack.clubById.get(id)?.heritage ?? 0, opts.shape.heritagePct)
  const world: World = {
    worldVersion: 2, seed: opts.seed, season: 1, userClubId: opts.userClubId,
    clubs, leagues: opts.shape.leagues, ...(opts.shape.areas ? { areas: opts.shape.areas } : {}), ...(opts.shape.heritagePct !== undefined ? { heritagePct: opts.shape.heritagePct } : {}), divisions: opts.shape.divisions, rank: opts.shape.rank,
    clones: {}, bank: { cooldownUntil: {}, generations: {} }, history: { seasons: [], lastRollover: null, retired: {}, retiredCoaches: [] }, nextCloneId: 1,
    userManager: opts.userManager ?? null,
    seasonState: newSeasonState(opts.seed, 1, opts.shape.divisions.map((v) => v.clubIds)),   // WM-34 season-1 positions
    phase: { kind: 'summer-window', day: 1 },                                                   // the caller sets the phase
  }
  markPopularityStart(world)   // WM-104: season 1's m₀, the mean of each division's P₀
  if (opts.userManager) world.bank.generations[opts.userManager.dnaId] = opts.userManager.name.generation   // WM-233: his clone is the first of his DNA
  openSponsors(world)   // WM-239, before the season-1 estimate counts the fee
  openFinances(world)
  return world
}

/**
 * Step 5 of world creation (runtime-design §9.7), after the draft, the academy seed and the shirts: the season-1 contracts and
 * youth agreements (WM-85, WM-86) and every clone's market value at V* (WM-107).
 */
export function openEconomy(world: World, d: Derived): void {
  seasonOneContracts(world, d)
  for (const c of Object.values(world.clones)) openValue(world, d, c.id)
}

/**
 * WM-144, DEC-64.1: every club's places of its 18 still open (WM-16's per role, less the clones it already holds) take clones
 * drawn at random from the free clones of that role, one uniform each from stream(seed, 'fill'): clubs in ascending id, roles
 * in the WM-12 order, the clone at place ⌊u × n⌋ of the n free clones of the role in ascending id. Each joins its club through
 * setClub as its first club (no arrival, WM-195); in the draft phase its shirt number waits for assignShirts (WM-147).
 */
export function fillSquads(world: World): void {
  const rng = stream(world.seed, 'fill')
  const free = Object.fromEntries(ROLES.map((r) => [r, [] as Clone[]])) as Record<Role, Clone[]>
  const held = new Map<ClubId, Record<Role, number>>(Object.keys(world.clubs).map((k) => [Number(k) as ClubId, { P: 0, D: 0, M: 0, F: 0 }]))
  for (const c of Object.values(world.clones)) {
    if (c.clubId !== null) held.get(c.clubId)![c.role]++
    else if (ageOf(c, world.season) >= WM39.eligibleAge) free[c.role].push(c)
  }
  for (const club of [...held.keys()].sort((a, b) => a - b)) {
    for (const role of ROLES) {
      for (let n = held.get(club)![role]; n < WM16.start[role]; n++) {
        const list = free[role]
        if (list.length === 0) throw new Error(`pack-too-small: no free ${role} clone left for club ${club}`)
        setClub(world, list.splice(Math.floor(rng.next() * list.length), 1)[0], club)
      }
    }
  }
}

/** The draft phase at its start, then every club's 18 (DEC-64): the fill's clones join in the draft phase, numbers waiting (WM-147). */
function openDraft(world: World): void {
  world.phase = { kind: 'draft', draft: startDraft(world) }
  fillSquads(world)
}

/** The world before the draft: the league clubs, the pool clones (ids 1…n in sampling order), every club's 18 and the draft at its start. */
export function seedWorld(pack: PackIndex, opts: { seed: string; userClubId: ClubId; userManager?: UserManager }): World {
  if (!pack.league.clubIds.includes(opts.userClubId)) throw new Error(`unknown-club: ${opts.userClubId} is not a league club`)
  const division = [...pack.league.clubIds].sort((a, b) => a - b)
  const shape: WorldShape = { leagues: [{ clubIds: [...division] }], divisions: [{ clubIds: [...division] }], rank: heritageRank(pack, division) }
  const world = emptyWorld(pack, { seed: opts.seed, userClubId: opts.userClubId, shape, ...(opts.userManager ? { userManager: opts.userManager } : {}) })
  world.coaches = {}   // DEC-77: one coach clone for each AI club joins at the end of the draft (drawCoaches)
  world.nextCoachId = 1
  for (const { dna, age } of samplePool(pack, opts.seed, { blocked: managerDna(world) })) addClone(world, pack, dna, age)
  openDraft(world)
  return world
}

/**
 * The four-league world of `shape` before the draft (WM-12, WM-144, DEC-64): each club's ex-players from `candidates`, the rest
 * of the WM-12 pool for its clubs (ids in sampling order after the ex-players), every club's places still open filled from the
 * pool, and the draft at its start. createCareer checks the user's league and club first, and the academy seed follows the
 * draft (WM-15).
 */
export function seedFourLeagueWorld(pack: PackIndex, opts: { seed: string; userClubId: ClubId; shape: WorldShape; candidates: ReadonlyMap<ClubId, readonly DnaId[]>; userManager?: UserManager }): World {
  const world = emptyWorld(pack, { seed: opts.seed, userClubId: opts.userClubId, shape: opts.shape, ...(opts.userManager ? { userManager: opts.userManager } : {}) })
  world.coaches = {}   // the coach clones join at the end of the draft (drawCoaches)
  world.nextCoachId = 1
  addExPlayers(world, pack, opts.candidates)
  const clubs = opts.shape.divisions.reduce((n, v) => n + v.clubIds.length, 0)
  for (const { dna, age } of samplePool(pack, opts.seed, { clubs, living: Object.values(world.clones), blocked: managerDna(world) })) addClone(world, pack, dna, age)
  openDraft(world)
  return world
}

/**
 * WM-15 academy seed from one stream(seed, 'academy-seed'): first each league's clubs in ascending id shuffled once, leagues
 * in turn; then league by league, per cohort age, the DNA (WM-14 weights, no living or cooling DNA) in the WM-37 split, the
 * league split in a league of two divisions, each cohort drafted by the WM-38 rule among the league's clubs in its order,
 * rounds in the same order, a club with a full academy (WM-39) passing. The fixture is one league of one division.
 */
export function seedAcademy(pack: PackIndex, world: World, d: Derived): void {
  const rng = stream(world.seed, 'academy-seed')
  const blocked = blockedDna(world)
  const orders = world.leagues.map((league) => {
    const order = [...league.clubIds].sort((a, b) => a - b)
    rng.shuffle(order)
    return order
  })
  const academy = new Map<ClubId, number>()
  for (const c of Object.values(world.clones)) if (c.clubId !== null && ageOf(c, world.season) <= WM39.to) academy.set(c.clubId, (academy.get(c.clubId) ?? 0) + 1)
  orders.forEach((order, l) => {
    const split = leagueDivisions(world, l).length > 1 ? WM37.league.split : WM37.split
    for (const age of WM15.academy.ages) {
      const prospects = ROLES.flatMap((r) => drawDna(pack, r, split[r], rng, blocked)).map((dna) => {
        const c = addClone(world, pack, dna, age)
        deriveClone(world, d, c.id)
        return c.id
      })
      for (let round = 0; round < WM38.rounds; round++) {
        for (const club of order) {
          const left = prospects.filter((id) => world.clones[id].clubId === null)
          if (left.length === 0) break
          if ((academy.get(club) ?? 0) >= WM39.max) continue
          setClub(world, world.clones[chooseDraftPick(world, d, club, left)], club)
          academy.set(club, (academy.get(club) ?? 0) + 1)
        }
      }
    }
  })
}

/**
 * WM-220, the Redraw of New Career: the user's 18 drawn again as WM-144 and WM-16 draw a club's, from the
 * streams of the n-th redraw; every other club's clones stay. The 18 leave the club. The club's `candidates`, shuffled by
 * stream(seed, 'ex-players', club, n), are taken in that order while their role has an open place, except a DNA whose clone is
 * at another club. A taken DNA's free clone joins; a taken DNA with no clone is grown, aged by WM-13 from the same stream, in
 * place of an ex-player of the last draw of its role not taken again, which leaves the world; the other ex-players not taken
 * again stay free. Every place still open takes a free clone of its role aged 16 or more, one uniform each from
 * stream(seed, 'fill', club, n), roles in the WM-12 order, the clone at place ⌊u × n⌋ of the free clones of the role in ascending
 * id. The world keeps as many clones of each role. Returns the 18 in the order they came, the ex-players first.
 */
export function redrawSquad(world: World, pack: PackIndex, d: Derived, candidates: readonly DnaId[], n: number): CloneId[] {
  const club = world.userClubId!
  const mine = Object.values(world.clones).filter((c) => c.clubId === club)
  for (const c of mine) setClub(world, c, null)
  const cloneOf = new Map<DnaId, Clone>(Object.values(world.clones).map((c) => [c.dnaId, c]))
  const rng = stream(world.seed, 'ex-players', club, n)
  const list = candidates.filter((id) => id !== world.userManager?.dnaId)   // WM-233: never the user's manager's DNA
  rng.shuffle(list)
  const open = { ...WM144.places } as Record<Role, number>
  const taken: RuntimePlayer[] = []
  for (const id of list) {
    const dna = pack.dnaById.get(id)!
    const role = dna.role as Role
    if (open[role] === 0 || (cloneOf.get(id)?.clubId ?? null) !== null) continue
    open[role]--
    taken.push(dna)
  }
  const own = new Set(candidates), again = new Set(taken.map((dna) => dna.person as DnaId))
  const spares = mine.filter((c) => own.has(c.dnaId) && !again.has(c.dnaId))
  const came: CloneId[] = []
  for (const dna of taken) {
    let c = cloneOf.get(dna.person as DnaId)
    if (c) setClub(world, c, club)
    else {
      const k = spares.findIndex((s) => s.role === dna.role)
      if (k < 0) throw new Error(`redraw: no ex-player of role ${dna.role} to grow DNA ${dna.person} in place of`)
      const [spare] = spares.splice(k, 1)
      delete world.clones[spare.id]
      clubsChanged(world)
      d.clones.delete(spare.id)
      d.scores.delete(spare.id)
      c = addClone(world, pack, dna, drawAge(rng), club)
      deriveClone(world, d, c.id)
    }
    came.push(c.id)
  }
  const fill = stream(world.seed, 'fill', club, n)
  for (const role of ROLES) {
    const free = freeOfRole(world, role)
    for (let k = 0; k < open[role]; k++) {
      if (free.length === 0) throw new Error(`pack-too-small: no free ${role} clone left for club ${club}`)
      const id = free.splice(Math.floor(fill.next() * free.length), 1)[0]
      setClub(world, world.clones[id], club)
      came.push(id)
    }
  }
  return came
}

/** The user's manager's DNA, as a list: empty with none (WM-233). */
const managerDna = (world: World): DnaId[] => (world.userManager ? [world.userManager.dnaId] : [])

/** DNA a new clone may not take: every living clone's, player or coach, the user's manager's, and every cooling one (WM-14, WM-40, WM-233). */
export const blockedDna = (world: World): Set<DnaId> => new Set<DnaId>([
  ...Object.values(world.clones).map((c) => c.dnaId),
  ...managerDna(world),
  ...Object.values(world.coaches ?? {}).map((c) => c.dnaId),
  ...(Object.keys(world.bank.cooldownUntil).map(Number) as DnaId[]),
])

/**
 * WM-222, WM-224: n coach DNA without replacement, one weight each, from `cands` in ascending id: one uniform each, the pick
 * at place ⌊u × left⌋ of the candidates left.
 */
export function drawCoachDna(cands: readonly DnaId[], n: number, rng: Rng): DnaId[] {
  if (cands.length < n) throw new Error(`pack-too-small: ${cands.length} coach DNA to draw from, ${n} needed`)
  const left = [...cands]
  return Array.from({ length: n }, () => left.splice(Math.floor(rng.next() * left.length), 1)[0])
}

/** A coach clone of `dnaId` aged `age` in the world's season, with the next coach id and his name (WM-145, WM-146), free by default. */
export function addCoach(world: World, pack: PackIndex, dnaId: DnaId, age: number, clubId: ClubId | null = null): CoachClone {
  const id = world.nextCoachId!++ as CoachId
  const coach: CoachClone = { id, dnaId, name: nameCoach(world, pack, dnaId, id), birthSeason: world.season - age, clubId, seasons: [], trophies: [], reputation: startReputation(pack, dnaId) }
  world.coaches![id] = coach
  return coach
}

/**
 * WM-222, at the end of New Career's draft (decision 11): WM222.coaches coach DNA drawn uniformly from stream(seed, 'coach-draw')
 * over the pack's coaches with no living clone and not cooling, ids in draw order; ages in whole years from
 * stream(seed, 'coach-age') in id order; then by stars, most first, ties to the lower id, the first take the AI clubs of the
 * four Liga Prima, the next those of the Liga Secunda, each tier's clubs in ascending id shuffled in turn by one
 * stream(seed, 'coach-bench') (decision 12), and the rest stay free. The 20-club fixture draws one per AI club, 19 (DEC-77).
 * Throws pack-too-small with too few coach DNA free.
 */
export function drawCoaches(pack: PackIndex, world: World): void {
  const blocked = blockedDna(world)
  const n = coachesFor(world)
  const dnas = drawCoachDna(pack.coachDnaIds.filter((p) => !blocked.has(p)), n, stream(world.seed, 'coach-draw'))
  world.coaches ??= {}
  world.nextCoachId ??= 1
  const ages = stream(world.seed, 'coach-age')
  const coaches = dnas.map((dna) => addCoach(world, pack, dna, ages.int(WM222.minAge, WM222.maxAge)))
  const stars = (c: CoachClone) => pack.coachByPerson.get(c.dnaId)!.stars
  coaches.sort((a, b) => stars(b) - stars(a) || a.id - b.id)
  const rng = stream(world.seed, 'coach-bench')
  const benches = [0, 1].flatMap((tier) => {
    const ks = world.divisions.filter((_, d) => divisionTier(world, d) === tier).flatMap((v) => v.clubIds).filter((k) => k !== world.userClubId).sort((a, b) => a - b)
    rng.shuffle(ks)
    return ks
  })
  coaches.forEach((c, i) => { c.clubId = benches[i] ?? null })
}

/**
 * WM-222: the coach clones New Career draws: 200 in the four-league world of 160 clubs, and in a smaller world of leagues
 * (WM-248) as many for each club, 1.25, rounded; the 20-club fixture one per AI club (DEC-77).
 */
export function coachesFor(world: World): number {
  if (world.leagues.length === 1) return world.divisions[0].clubIds.filter((k) => k !== world.userClubId).length
  return Math.round((WM222.coaches * Object.keys(world.clubs).length) / WM222.worldClubs)
}

/** WM-236: at New Career, after the coaches, one referee clone per person of the pack with a referee profile alone, in ascending person id. */
export function drawReferees(pack: PackIndex, world: World): void {
  if (!pack.refereeDnaIds.length) return
  world.referees = pack.refereeDnaIds.map((dnaId) => ({ dnaId, name: nameReferee(world, pack, dnaId) }))
}

/** The coach clone on a club's bench, with his age in the world's season; null at the user's club, an empty bench or a world without coaches. */
export function managerOf(world: World, clubId: ClubId): Manager | null {
  for (const c of Object.values(world.coaches ?? {})) {
    if (c.clubId === clubId) return { id: c.id, name: c.name, age: world.season - c.birthSeason, dnaId: c.dnaId }
  }
  return null
}

/**
 * The season-1 world after the draft by role, the academy seed, the coach clones (DEC-77) and the shirt numbers (the elevens of
 * WM-17 first), the AI choosing for every club.
 */
export function createWorld(pack: PackIndex, opts: { seed: string; userClubId: ClubId; userManager?: UserManager }): World {
  const world = seedWorld(pack, opts)
  const d = buildDerived(world)
  if (world.phase.kind !== 'draft') throw new Error('seedWorld opens the draft')
  runDraft(world, world.phase.draft, (club, options) => chooseDraftPick(world, d, club, options))
  seedAcademy(pack, world, d)
  drawCoaches(pack, world)
  drawReferees(pack, world)
  const managers = managersOf(world, pack)
  seedFamiliarity(world, managers)   // WM-254 
  assignShirts(world, openingElevens(world, d, managers))
  openEconomy(world, d)
  world.phase = { kind: 'summer-window', day: 1 }   // WM-91: the summer window opens after the draft
  return world
}

/** WM-17, WM-147: every division's matchday-1 auto-lineups, each chosen against its own division's means, under the AI clubs' managers (WM-228). */
export const openingElevens = (world: World, d: Derived, managers: Managers): Record<ClubId, Lineup> =>
  Object.assign({}, ...world.divisions.map((v, k) => openingLineups(world, d, v.clubIds, k, managers).lineups)) as Record<ClubId, Lineup>

/** Clones with no club at an eligible age (WM-12, WM-16, WM-39). */
export const freeAgents = (world: World): Clone[] =>
  Object.values(world.clones).filter((c) => c.clubId === null && ageOf(c, world.season) >= WM39.eligibleAge)

/** hash128 of the canonical world (runtime-design §6.5). */
export const worldHash = (world: World): string => hash128(canonicalJson(encodeWorld(world)))
