// Season end (runtime-design §7.2, §9.10, §19.3): the summary record with each clone's season and trophy rows, the
// rollover in the order of the reference simulation (`endSeason` in scripts/world-model-measure.ts) with promotion and
// relegation, the clubs that leave and enter and the entry draft in each league of two divisions, the youth intake and the
// youth draft of each league, the user's league's as a step machine that stops on the user's turn, the discard of undrafted
// prospects, AI upkeep and the shirt numbers.
// Contract expiry, academy contracts, wages and release costs join these stages in WM-86, WM-88, WM-89.
import { clubIdsOf, clubsChanged } from './club-index.ts'
import { ageOf } from './ageing.ts'
import { benchRound } from './bench.ts'
import { reviewBoards, setObjectives } from './board.ts'
import { chooseDraftPick } from './ai/draft.ts'
import { aiUpkeep } from './ai/transfers.ts'
import { managersOf } from './coach.ts'
import { K_PER_M, WM15, WM33, WM34, WM36, WM37, WM38, WM39, WM40, WM41, WM79, WM104, WM127, WM128, WM129, WM223, WM224, WM240 } from './constants.ts'
import { academyContract, demand, expireContracts, publishNews } from './contracts.ts'
import { buildDerived, deriveClone } from './derived.ts'
import type { EngineEvent } from './events.ts'
import { markPopularityStart, moveClubPopularity, recentrePopularity } from './club-popularity.ts'
import { cupFinal, tieWinner } from './cups.ts'
import { expectAfterMoves, finalTables, newClub, openFinances, openLedgers, payMerit, wageRoomK } from './finance.ts'
import { fallFamiliarity, seedFamiliarity } from './familiarity.ts'
import { seasonEndPopularity } from './popularity.ts'
import { enterSponsor, paySponsorBonuses, renewSponsors } from './sponsors.ts'
import { divisionOf, divisionTier, hasSecunda, leagueArea, leagueDivisions, userLeague } from './fixtures.ts'
import { openSummerWindow } from './friendlies.ts'
import { openWindowTransfers } from './negotiation.ts'
import { pendingOf } from './pending.ts'
import { addCupGoals, addSeasonRows, recordSeason, retireClone, retireCoach } from './history.ts'
import type { CloneId, ClubId, CoachId, DnaId, Season } from './ids.ts'
import { openingLineups } from './lineup.ts'
import { returnLoans } from './loans.ts'
import { drawOffers, holdsOffer, sackUser } from './offers.ts'
import { retireUserManager } from './user-manager.ts'
import { stream } from './rng.ts'
import { newSeasonState } from './season.ts'
import { assignShirts, leaveTakers, setClub, signClone } from './shirts.ts'
import { standings } from './standings.ts'
import { closeSeasonNews, recordMove } from './transfer-record.ts'
import type { PackIndex } from './pack-index.ts'
import type { CoachClone, LeagueId, Lineup, MoveKind, RetiredClone, Role, Session, TransferNews, World, YouthDraftState } from './types.ts'
import { openValue } from './valuation.ts'
import { ROLES, addClone, addCoach, areaClubs, blockedDna, drawClubs, drawCoachDna, drawIntakeDna, freeAgents } from './world.ts'

/**
 * WM-104 on entering the summary, after the merit share and before the season's record: each division's champion
 * gains `title` and its 2nd and 3rd `podium`; a league cup's winner gains `cup` and its losing finalist `cupFinalist`, a
 * continental cup's winner `continental` and its losing finalist `continentalFinalist`. A club's steps add up into
 * t = rest + round(1000 × the sum), which moves it once; there is no pull back toward heritage. Then each division is
 * re-centred (WM-104): every club of it moves by the same whole number, round(m₀ − m), its rest unchanged.
 */
export function trophyPopularity(world: World, tables: readonly (readonly ClubId[])[] = finalTables(world)): void {
  const steps = new Map<ClubId, number>()
  const add = (k: ClubId, step: number): void => { steps.set(k, (steps.get(k) ?? 0) + step) }
  for (const table of tables) {
    if (table[0] !== undefined) add(table[0], WM104.title)
    if (table[1] !== undefined) add(table[1], WM104.podium)
    if (table[2] !== undefined) add(table[2], WM104.podium)
  }
  for (const state of world.seasonState.cups ?? []) {
    const final = cupFinal(state)?.ties[0]
    if (!final?.result) continue
    const winner = tieWinner(final), loser = final.homeId === winner ? final.awayId : final.homeId
    if (state.cup.kind === 'league') { add(winner, WM104.cup); add(loser, WM104.cupFinalist) }
    else { add(winner, WM104.continental); add(loser, WM104.continentalFinalist) }
  }
  for (const [k, step] of steps) {
    if (step !== 0 && k in world.clubs) moveClubPopularity(world.clubs[k], Math.round(1000 * step))
  }
  recentrePopularity(world, tables)
}

/**
 * Entering the summary: the merit share of each division's final table (WM-100) and the trophy popularity steps (WM-104),
 * then the season's history record with every club's money and the clones' rows.
 */
export function enterSummary(session: Session): EngineEvent[] {
  const tables = finalTables(session.world)
  const events = [...paySponsorBonuses(session.world), ...payMerit(session, tables)]   // WM-239's bonuses count in the revenue WM-108 expects
  trophyPopularity(session.world, tables)
  session.world.history.seasons.push(recordSeason(session))
  addCupGoals(session.world)
  addSeasonRows(session.world)
  seasonEndPopularity(session.world)   // WM-242: after the trophy rows, before the rollover resets the season's stats
  events.push(...reviewBoards(session))   // WM-283, WM-284: after popularity has moved
  return events
}

const RETIRE_TABLES = { P: WM36.goalkeeperPct, outfield: WM36.outfieldPct } as Record<string, Readonly<Record<number, number>>>
const RETIRE_LAST = Object.fromEntries(Object.entries(RETIRE_TABLES).map(([k, t]) => [k, Math.max(...Object.keys(t).map(Number))]))

/**
 * WM-36: retirement probability at an age after ageing, nothing below 30; the role's table read at the age minus the
 * clone's longevity shift (WM-189), linear between whole ages, 0 below 30 and its last value past its end.
 */
export function retireProbability(age: number, role: Role, shift = 0): number {
  if (age < WM36.from) return 0
  const key = role === 'P' ? 'P' : 'outfield'
  const table = RETIRE_TABLES[key], last = RETIRE_LAST[key]
  const at = (a: number) => (a < WM36.from ? 0 : table[Math.min(a, last)])
  const x = age - shift, lo = Math.floor(x), fr = x - lo
  return (at(lo) * (1 - fr) + at(lo + 1) * fr) / 100
}

/**
 * WM-223: a coach clone's retirement probability at an age after ageing: 0 up to 35, 0.1 point more a year up to 2.1% at 56,
 * then 1 point more a year, at most 95%, so never 1.
 */
export function coachRetireProbability(age: number): number {
  const { from, slow, knee, fast, max } = WM223
  const pct = age <= from ? 0 : age <= knee ? slow * (age - from) : slow * (knee - from) + fast * (age - knee)
  return Math.min(max, pct) / 100
}

/**
 * WM-223 at the rollover, after the players' retirement: each coach clone, in id order, retires when one draw of
 * stream(seed, 'coach-retire', season played, coachId) falls below the table at his age after ageing; he leaves the world
 * and his record enters history.retiredCoaches (WM-238), and his DNA cools down WM-40's seasons from the season played.
 */
function retireCoaches(world: World, ended: Season): EngineEvent[] {
  const events: EngineEvent[] = []
  for (const c of Object.values(world.coaches!).sort((a, b) => a.id - b.id)) {
    if (stream(world.seed, 'coach-retire', ended, c.id).next() >= coachRetireProbability(world.season - c.birthSeason)) continue
    const returnsSeason = ended + WM40.seasons
    world.history.retiredCoaches.push(retireCoach(c, ended, false))   // WM-238
    delete world.coaches![c.id]
    for (const b of Object.values(world.boards ?? {})) {   // WM-285: a retired coach is no longer a candidate a board asked or sacked
      b.sacked = b.sacked.filter((x) => x.coachId !== c.id)
      b.asked = b.asked.filter((id) => id !== c.id)
    }
    world.bank.cooldownUntil[c.dnaId] = returnsSeason
    events.push({ type: 'coach-retired', coachId: c.id, dnaId: c.dnaId, clubId: c.clubId, returnsSeason })
  }
  return events
}

/** WM-224, after WM-128's exits: the manager of each club that left the world goes free, in coach id order. */
function freeLeavers(world: World): EngineEvent[] {
  const events: EngineEvent[] = []
  for (const c of Object.values(world.coaches!).sort((a, b) => a.id - b.id)) {
    if (c.clubId === null || c.clubId in world.clubs) continue
    events.push({ type: 'coach-freed', coachId: c.id, clubId: c.clubId })
    c.clubId = null
  }
  return events
}

/**
 * WM-224: each club with no manager but the user's, in the order of tier (the Liga Prima first), then `rank`, then league,
 * takes the free coach with the most stars, ties to the lower id, other than the coach that club let go (`letGo`: none at a
 * v0.2 rollover, decision 13); a club finds none when no other is free. One coach-appointed event each; the club's adaptation
 * to its manager starts at 51 (WM-240).
 */
export function fillBenches(world: World, pack: PackIndex, letGo: ReadonlyMap<ClubId, CoachId> = new Map()): EngineEvent[] {
  const coaches = Object.values(world.coaches ?? {})
  const held = new Set(coaches.map((c) => c.clubId))
  const place = (k: ClubId): [number, number, number] => {
    const d = world.divisions.findIndex((v) => v.clubIds.includes(k))
    return [divisionTier(world, d), world.rank[k], hasSecunda(world) ? Math.floor(d / 2) : d]
  }
  const empty = clubIdsOf(world).filter((k) => k !== world.userClubId && !held.has(k)).map((k) => ({ k, at: place(k) }))
    .sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1] || a.at[2] - b.at[2])
  const stars = (c: CoachClone) => pack.coachByPerson.get(c.dnaId)?.stars ?? 0   // §13.7: a legend the pack no longer holds comes last
  const free = coaches.filter((c) => c.clubId === null).sort((a, b) => stars(b) - stars(a) || a.id - b.id)
  const events: EngineEvent[] = []
  for (const { k } of empty) {
    const i = free.findIndex((c) => c.id !== letGo.get(k))
    if (i < 0) continue
    const [c] = free.splice(i, 1)
    c.clubId = k
    world.clubs[k].adaptation = WM240.arrival   // WM-240 
    events.push({ type: 'coach-appointed', coachId: c.id, clubId: k })
  }
  return events
}

/**
 * WM-224 at the end of the rollover, after the entry draft: one coach clone aged WM224.age per coach who retired, free, the DNA
 * drawn uniformly from stream(seed, 'coach-draw', season played) over the pack's coaches with no living clone, player or
 * coach, and not cooling, ids from nextCoachId in draw order; then the empty benches (fillBenches).
 */
function replaceCoaches(session: Session, ended: Season, retired: number): EngineEvent[] {
  const { world, pack } = session
  const blocked = blockedDna(world)
  for (const dna of drawCoachDna(pack.coachDnaIds.filter((p) => !blocked.has(p)), retired, stream(world.seed, 'coach-draw', ended))) {
    addCoach(world, pack, dna, WM224.age)
  }
  return benchRound(session, 'r', { user: false })
}

/**
 * The rollover: season stats and condition reset (WM-79); yellow counts reset, suspensions kept (WM-179); ageing, which leaves every curve age and
 * current value as after matchday 38 (WM-123); injury counters down by the summer (WM-33); retirement
 * (WM-36, WM-189) with the record of each retired clone (WM-148) and cooldown (WM-40); one more unsigned season
 * for every free agent; expired cooldowns released; each club's new ledger opened at its budget; the contracts and youth
 * agreements of the season just played expiring into free agency (WM-89); promotion and relegation
 * (WM-127); the clubs that leave and enter (WM-128); the new season's positions over the new divisions (WM-34); Derived rebuilt at the new season point; the entry draft.
 * In a world with coach clones: their retirement after the players' (WM-223), the managers of the leaving clubs freed
 * after the exits, and after the entry draft one new coach per retirement and the empty benches filled (WM-224). WM-254: every
 * club's familiarity with each formation has the part above 38 fall 0.9 over the summer at the start, and a club that enters takes its New
 * Career values under its new manager at the end.
 */
export function rollover(session: Session): EngineEvent[] {
  const { world } = session
  const ended = world.season
  for (const c of Object.values(world.clones)) {
    c.lastSeason = { starts: c.seasonStats.starts, ratingHalves: c.seasonStats.ratingHalves }
    c.seasonStats = { starts: 0, goals: 0, ratingHalves: 0, won: 0, drawn: 0, lost: 0 }
    c.condition = WM79.max
    c.injuredFor = Math.max(0, c.injuredFor - WM33.summer)
    for (const [k, count] of Object.entries(c.cards)) {   // WM-179: the yellow counts start again; a suspension carries over
      if (count!.bans > 0) count!.yellows = 0
      else delete c.cards[Number(k)]
    }
  }
  world.season = ended + 1
  if (session.reports) session.reports = session.reports.filter((r) => r.season === world.season)   // the first season change drops the reports of the season played
  fallFamiliarity(world)   // WM-254: every club's familiarity with each formation has the part above 38 fall 0.9 over the summer
  closeSeasonNews(world)   // WM-113: the ended season's news out, its moves kept, before the new season's first item
  const returnEvents = publishNews(world, returnLoans(world))   // WM-270: every loan ends before retirements and expiry

  const retired: RetiredClone[] = []
  const freeLimit = world.leagues.length > 1 ? WM36.worldFreeAgentSeasons : WM36.freeAgentSeasons   // the world's one pool, at every size (WM-248)
  for (const c of Object.values(world.clones)) {
    const age = ageOf(c, world.season)
    const draw = stream(world.seed, 'retire', ended, c.id).next()
    // WM-36, WM-245: a free agent with a pending signing does not retire at the rollover
    if (!(c.clubId === null && pendingOf(world, c.id)) && (draw < retireProbability(age, c.role, c.longevityShift) || (c.clubId === null && c.freeSeasons >= freeLimit))) {
      retired.push({ cloneId: c.id, dnaId: c.dnaId, clubId: c.clubId, age, returnsSeason: ended + WM40.seasons })
    }
  }
  for (const r of retired) {
    world.history.retired[r.cloneId] = retireClone(world.clones[r.cloneId], ended)
    leaveTakers(world, world.clones[r.cloneId])   // WM-173 
    delete world.clones[r.cloneId]
    clubsChanged(world)
    world.bank.cooldownUntil[r.dnaId] = r.returnsSeason
  }
  const coachesOut = world.coaches ? retireCoaches(world, ended) : []
  const managerOut = retireUserManager(world, ended)   // WM-233: the user's manager by the same table, kept out of WM-224's replacements
  for (const c of Object.values(world.clones)) if (c.clubId === null) c.freeSeasons++
  for (const [dna, until] of Object.entries(world.bank.cooldownUntil)) if (until <= world.season) delete world.bank.cooldownUntil[Number(dna) as DnaId]
  world.history.lastRollover = { season: ended, retired }
  const played = new Map(Object.values(world.clubs).map((c) => [c.id, { division: divisionOf(world, c.id), ticketsK: c.finance.season.ticketsK }]))
  openLedgers(world)   // the new season's ledgers open at each club's budget
  const expiredArrivals: TransferNews[] = []
  const expired = expireContracts(world, expiredArrivals)   // WM-89; G367: pre-contract arrivals
  const moves = promoteRelegate(world)   // §19.3: after contract expiry, before the intake
  const { entered, events: exits } = replaceLeavers(session)
  const sponsors = renewSponsors(world, played)   // WM-239, before WM-129's estimate counts the new fee
  expectAfterMoves(world, played)   // WM-129
  world.seasonState = newSeasonState(world.seed, world.season, world.divisions.map((v) => v.clubIds))
  markPopularityStart(world)   // WM-104: the new season's m₀ from the clubs then in each division
  session.derived = buildDerived(world)
  const freed = world.coaches ? freeLeavers(world) : []
  const picks = entryDraft(session, entered)   // WM-128: before the youth draft, on the new season's draftScore
  const appointed = world.coaches ? replaceCoaches(session, ended, coachesOut.length) : []
  seedFamiliarity(world, managersOf(world, session.pack), entered)   // WM-254: an entering club knows its new manager's formations
  return [
    ...returnEvents,
    ...retired.map((r): EngineEvent => ({ type: 'clone-retired', cloneId: r.cloneId, dnaId: r.dnaId, returnsSeason: r.returnsSeason })), ...coachesOut, ...managerOut,
    ...publishNews(world, expired, expiredArrivals), ...moves, ...exits, ...sponsors, ...freed, ...picks, ...appointed,
  ]
}

const ascending = (ks: readonly ClubId[]) => [...ks].sort((a, b) => a - b)

/**
 * WM-127, before the season state is reset: in each league of two divisions the league ranking, the Liga Prima's final
 * table followed by the Liga Secunda's (WM-35 order), becomes `rank`, places 0–39; then the Liga Secunda's 1st–3rd and
 * the Liga Prima's 18th–20th swap divisions, one `promoted` and one `relegated` event each, in table order. A league of
 * one division has neither; in a world of several leagues its final table becomes `rank` (WM-248), in the 20-club fixture nothing moves.
 */
export function promoteRelegate(world: World): EngineEvent[] {
  const events: EngineEvent[] = []
  world.leagues.forEach((_, league) => {
    const divisions = leagueDivisions(world, league)
    if (divisions.length === 1) {
      // WM-248: a league without Liga Secunda in a world of several leagues is ranked by its final table, for its cups and youth draft
      if (world.leagues.length > 1) standings(world, Infinity, divisions[0]).forEach((r, i) => { world.rank[r.clubId] = i })
      return
    }
    if (divisions.length !== 2) throw new Error(`league ${league} holds ${divisions.length} divisions`)
    const [prima, secunda] = divisions.map((d) => standings(world, Infinity, d).map((r) => r.clubId))
    ;[...prima, ...secunda].forEach((k, i) => { world.rank[k] = i })
    const n = WM127.moves, up = secunda.slice(0, n), down = prima.slice(prima.length - n)
    world.divisions[divisions[0]] = { clubIds: ascending([...prima.slice(0, prima.length - n), ...up]) }
    world.divisions[divisions[1]] = { clubIds: ascending([...down, ...secunda.slice(n)]) }
    for (const clubId of up) events.push({ type: 'promoted', clubId, league })
    for (const clubId of down) events.push({ type: 'relegated', clubId, league })
  })
  return events
}

/**
 * WM-128, after promoteRelegate: in each league of two divisions the clubs ranked 37th–39th, its Liga Secunda's 18th–20th,
 * leave the world; when the user's club is one of them the user is sacked after the league's exits (WM-134). Each eligible clone of a leaving club becomes a
 * free agent with no contract, no number and no unsigned season; each academy clone of a leaving club stays in the world and moves, in ascending clone
 * id, to the club that enters in its place, with its academy contract, joined season this season and 0 matches there, its DNA not cooling.
 * As many clubs then enter, drawn by heritage without replacement
 * (drawClubs) from the league's area clubs outside the world, the leaving ones excluded, from one stream(seed, 'entries', season)
 * over the leagues in turn: the k-th drawn takes the k-th leaving place in table order, its Liga Secunda, its league and its
 * rank, under its own pack id, with no lineup and neutral tactics, Cr 12.0M and the season-1 estimate of its division (WM-129). Returns the entering clubs and the club-left, user-sacked
 * and club-entered events, league by league. Throws pack-too-small when an area has too few clubs left to draw.
 */
export function replaceLeavers(session: Session): { entered: ClubId[]; events: EngineEvent[] } {
  const { world, pack } = session
  const entered: ClubId[] = [], events: EngineEvent[] = []
  let areas: ReturnType<typeof areaClubs> | null = null, rng: ReturnType<typeof stream> | null = null
  world.leagues.forEach((league, l) => {
    const divisions = leagueDivisions(world, l)
    if (divisions.length < 2) return
    const out = [...league.clubIds].sort((a, b) => world.rank[a] - world.rank[b]).slice(-WM128.exits)
    for (const k of out) {
      for (const c of Object.values(world.clones)) {
        if (c.clubId !== k) continue
        if (ageOf(c, world.season) >= WM39.eligibleAge) {
          recordMove(world, c.id, k, null)   // WM-113: a move that publishes no news
          setClub(world, c, null)
          c.contract = null
          c.freeSeasons = 0
        }
      }
    }
    areas ??= areaClubs(pack)
    rng ??= stream(world.seed, 'entries', world.season)
    const cands = areas[leagueArea(world, l)].filter((c) => !((c.id as ClubId) in world.clubs))   // the leaving clubs are still in world.clubs here
    if (cands.length < out.length) throw new Error(`pack-too-small: league ${l} has ${cands.length} clubs with a legend outside the world, ${out.length} needed`)
    const ins = drawClubs(rng, cands, out.length).map((c) => c.id as ClubId)
    const secunda = world.divisions[divisions[1]]
    out.forEach((k, i) => {
      const e = ins[i]
      world.clubs[e] = newClub(e, pack.clubById.get(e)?.heritage ?? 0, world.heritagePct)   // WM-103…WM-105, WM-315; its budget opens below (WM-129)
      world.rank[e] = world.rank[k]
      for (const c of Object.values(world.clones).filter((c) => c.clubId === k && ageOf(c, world.season) < WM39.eligibleAge).sort((a, b) => a.id - b.id)) {
        recordMove(world, c.id, k, e)   // WM-128: the leaving club's academy passes to the entering club
        setClub(world, c, e)
        c.joinedSeason = world.season
        c.clubMatches = 0
      }
      delete world.clubs[k]
      delete world.rank[k]
      delete world.boards?.[k]
      delete world.boards?.[e]
      secunda.clubIds = ascending(secunda.clubIds.map((x) => (x === k ? e : x)))
      league.clubIds = ascending(league.clubIds.map((x) => (x === k ? e : x)))
    })
    for (const clubId of out) events.push({ type: 'club-left', clubId, league: l })
    if (world.userClubId !== null && out.includes(world.userClubId)) events.push(sackUser(world, l))
    for (const clubId of ins) events.push({ type: 'club-entered', clubId, league: l })
    entered.push(...ins)
  })
  for (const k of entered) events.push(enterSponsor(world, k))   // WM-239
  openFinances(world, entered, WM129.enterM * K_PER_M)   // WM-108, WM-129: Cr 12.0M, and the season-1 estimate in its division
  return { entered, events }
}

/**
 * Runtime-design §19.7: the moves the next rollover makes, read in the summary without changing the world, in the rollover's
 * event order: each league's promoted then relegated clubs (promoteRelegate), then league by league its leaving and entering
 * clubs (replaceLeavers): the Liga Secunda's 18th–20th, and as many clubs drawn as replaceLeavers draws them from
 * stream(seed, 'entries', season + 1). Empty in a world with no league of two divisions.
 */
export function plannedMoves(session: Session): { move: MoveKind; clubId: ClubId; league: LeagueId }[] {
  const { world, pack } = session
  const ups: { move: MoveKind; clubId: ClubId; league: LeagueId }[] = [], exits: typeof ups = []
  let areas: ReturnType<typeof areaClubs> | null = null, rng: ReturnType<typeof stream> | null = null
  const drawn = new Set<number>()
  world.leagues.forEach((_, l) => {
    const league = l as LeagueId, divisions = leagueDivisions(world, league)
    if (divisions.length !== 2) return
    const [prima, secunda] = divisions.map((d) => standings(world, Infinity, d).map((r) => r.clubId))
    for (const clubId of secunda.slice(0, WM127.moves)) ups.push({ move: 'promoted', clubId, league })
    for (const clubId of prima.slice(prima.length - WM127.moves)) ups.push({ move: 'relegated', clubId, league })
    const out = secunda.slice(-WM128.exits)
    areas ??= areaClubs(pack)
    rng ??= stream(world.seed, 'entries', world.season + 1)
    const cands = areas[leagueArea(world, l)].filter((c) => !((c.id as ClubId) in world.clubs) && !drawn.has(c.id))   // WM-248: the league's area
    if (cands.length < out.length) return
    const ins = drawClubs(rng, cands, out.length).map((c) => c.id as ClubId)
    for (const k of ins) drawn.add(k)
    for (const clubId of out) exits.push({ move: 'left', clubId, league })
    for (const clubId of ins) exits.push({ move: 'entered', clubId, league })
  })
  return [...ups, ...exits]
}

/**
 * WM-128's entry draft, before the youth draft: the entering clubs, in ascending id shuffled once by
 * stream(seed, 'entry-draft', season), draft from the free agents in one snake (passes forward and back) until a pass takes
 * nobody. On its turn a club with n picks left of its WM-15 quota and a WM-108 wage room R at the wages it has signed
 * takes, of the free agents of a role still below its quota whose demand × 38 × n is at most R, the one with the highest
 * draftScore, ties to the lower clone id (chooseDraftPick), and passes when none is left; a pick costs at most R / n, so the
 * room left for each later pick never falls. Then each entering club below WM-41's role minimums or its 22, in the snake's
 * order, signs the free agent with the lowest demand, ties to the lower clone id, of each role below its minimum until it
 * holds, then of any role below its quota until it holds 22; these picks take the pass after the snake's last. Each pick is
 * signed (signClone, WM-195) at its demand as a free agent for its preferred length (WM-96), with one `entry-drafted` event.
 */
export function entryDraft(session: Session, clubIds: readonly ClubId[]): EngineEvent[] {
  if (!clubIds.length) return []
  const { world, derived } = session
  const order = ascending(clubIds)
  stream(world.seed, 'entry-draft', world.season).shuffle(order)
  const held = new Map(order.map((k) => [k, { P: 0, D: 0, M: 0, F: 0 } as Record<Role, number>]))
  const room = new Map(order.map((k) => [k, wageRoomK(world, k)]))   // WM-108, before the club's first pick
  const quota = ROLES.reduce((t, r) => t + WM15.quota[r], 0)
  const taken = (count: Record<Role, number>) => ROLES.reduce((t, r) => t + count[r], 0)
  // WM-128, WM-245: a free agent with a pending signing is committed to his buyer and is no entry-draft pick
  let pool = freeAgents(world).filter((c) => !pendingOf(world, c.id)).map((c) => c.id)
  const asked = new Map(pool.map((id) => [id, demand(world, derived, id)]))   // WM-96, asked as a free agent
  const wageOf = (id: CloneId) => asked.get(id)!.wageK
  const events: EngineEvent[] = []
  const sign = (clubId: ClubId, cloneId: CloneId, round: number, pick: number) => {
    const clone = world.clones[cloneId], { wageK, years } = asked.get(cloneId)!
    signClone(world, clone, clubId)   // WM-195: an arrival at a new club, so its count of matches there starts
    recordMove(world, cloneId, null, clubId)   // WM-113: a move that publishes no news
    clone.contract = { wageK, untilSeason: world.season + years - 1, academy: false }
    held.get(clubId)![clone.role]++
    room.set(clubId, room.get(clubId)! - WM34.matchdays * wageK)
    pool = pool.filter((id) => id !== cloneId)
    events.push({ type: 'entry-drafted', cloneId, clubId, round, pick })
  }
  let round = 0
  for (let progress = true; progress; round++) {
    progress = false
    ;(round % 2 === 0 ? order : [...order].reverse()).forEach((clubId, pick) => {
      const count = held.get(clubId)!
      const left = quota - taken(count), r = room.get(clubId)!
      const options = pool.filter((id) => count[world.clones[id].role] < WM15.quota[world.clones[id].role] && WM34.matchdays * wageOf(id) * left <= r)
      if (!options.length) return
      sign(clubId, chooseDraftPick(world, derived, clubId, options), round, pick)
      progress = true
    })
  }
  order.forEach((clubId, pick) => {   // WM-41's minimums, with the free agents of the lowest demand
    const count = held.get(clubId)!
    const cheapest = (open: (role: Role) => boolean): CloneId | undefined => pool.filter((id) => open(world.clones[id].role))
      .reduce<CloneId | undefined>((best, id) => (best === undefined || wageOf(id) < wageOf(best) || (wageOf(id) === wageOf(best) && id < best) ? id : best), undefined)
    for (const role of ROLES) {
      for (let id = cheapest((x) => x === role); count[role] < WM41.roleMin[role] && id !== undefined; id = cheapest((x) => x === role)) sign(clubId, id, round, pick)
    }
    for (let id = cheapest((x) => count[x] < WM15.quota[x]); taken(count) < WM41.min && id !== undefined; id = cheapest((x) => count[x] < WM15.quota[x])) sign(clubId, id, round, pick)
  })
  return events
}

/**
 * WM-37: each league's prospects, aged 14, by role from DNA neither living nor cooling, from one stream(seed, 'intake', season)
 * over the leagues in turn: a league of two divisions takes the league split (80), the fixture's league of one the 40.
 * Each place takes a stature from the role's bank spread and then an unused DNA of that stature (drawIntakeDna).
 * Each starts at its market value V* (WM-107).
 */
export function leagueIntake(session: Session): CloneId[][] {
  const { world, pack } = session
  const rng = stream(world.seed, 'intake', world.season)
  const blocked = blockedDna(world)
  return world.leagues.map((_, league) => {
    const split = leagueDivisions(world, league).length > 1 ? WM37.league.split : WM37.split
    return ROLES.flatMap((r) => drawIntakeDna(pack, r, split[r], rng, blocked)).map((dna) => {
      const c = addClone(world, pack, dna, WM37.age)
      deriveClone(world, session.derived, c.id)
      openValue(world, session.derived, c.id)   // WM-107: a new clone starts at M = V*
      return c.id
    })
  })
}

/** WM-37: every league's prospects, in league order (leagueIntake). */
export const intake = (session: Session): CloneId[] => leagueIntake(session).flat()

/**
 * WM-38: a league's youth draft order, its ranking reversed: by `rank` in a world of several leagues (WM-127, WM-248), the
 * last first; in the fixture's league of one division the final table of the season's history record, the 20th first.
 */
export function youthOrder(world: World, league: LeagueId): ClubId[] {
  const clubs = world.leagues[league].clubIds
  if (world.leagues.length > 1) return [...clubs].sort((a, b) => world.rank[b] - world.rank[a])   // WM-248: every league of a world
  const last = world.history.seasons[world.history.seasons.length - 1]
  if (!last) throw new Error('the youth draft needs the final table of the season just played')
  const order = last.table.map((r) => r.clubId).reverse()
  if (order.length !== clubs.length || !order.every((k) => clubs.includes(k))) throw new Error(`the season record holds no table of league ${league}`)
  return order
}

const academySize = (world: World, clubId: ClubId) =>
  Object.values(world.clones).filter((c) => c.clubId === clubId && ageOf(c, world.season) <= WM39.to).length

/** The club on the clock and its settled state; clubs with a full academy pass (WM-39); null when the draft is over. */
export function youthTurn(world: World, state: YouthDraftState): { state: YouthDraftState; clubId: ClubId } | null {
  let { round, pick } = state
  while (round < WM38.rounds && state.prospects.length > 0) {
    const clubId = state.order[pick]
    if (academySize(world, clubId) < WM39.max) return { state: { ...state, round, pick }, clubId }
    if (++pick === state.order.length) { pick = 0; round++ }
  }
  return null
}

/**
 * The intake of every league, then each league's youth draft over its own prospects in its youthOrder (WM-37, WM-38): the
 * leagues other than the user's draft to their end, AI picking for every club, and their undrafted prospects leave; the
 * user's league's draft then runs up to the user's turn or its end. The leagues share no club and no prospect.
 */
export function startYouthDraft(session: Session): EngineEvent[] {
  const { world } = session
  if (!world.history.seasons.length) throw new Error('the youth draft needs the final table of the season just played')
  const prospects = leagueIntake(session)
  const user = userLeague(world)
  const events: EngineEvent[] = []
  prospects.forEach((list, league) => {
    if (league === user) return
    discard(session, youthPicks(session, { order: youthOrder(world, league), round: 0, pick: 0, prospects: list }, undefined, events).state.prospects)
  })
  world.phase = { kind: 'season-end', stage: { name: 'youth-draft', draft: { order: youthOrder(world, user), round: 0, pick: 0, prospects: prospects[user] } } }
  return [...events, ...youthDraftAdvance(session)]
}

/**
 * Youth picks on one draft: the user's choice when given (on the user's turn), then the AI picks (highest draftScore, ties
 * to the lower clone id), each a `youth-drafted` event, until the user is on the clock (`waiting`, the state settled on
 * that turn) or the draft ends.
 */
function youthPicks(session: Session, start: YouthDraftState, userChoice: CloneId | undefined, events: EngineEvent[]): { state: YouthDraftState; waiting: boolean } {
  const { world } = session
  let state = start, choice = userChoice
  for (let t = youthTurn(world, state); t; t = youthTurn(world, state)) {
    const isUser = t.clubId === world.userClubId
    if (isUser && choice === undefined) return { state: t.state, waiting: true }
    const cloneId = isUser ? choice! : chooseDraftPick(world, session.derived, t.clubId, t.state.prospects)
    if (isUser) choice = undefined
    setClub(world, world.clones[cloneId], t.clubId)
    world.clones[cloneId].contract = academyContract(world, cloneId)   // WM-86
    events.push({ type: 'youth-drafted', cloneId, clubId: t.clubId, round: t.state.round, pick: t.state.pick })
    let { round, pick } = t.state
    if (++pick === state.order.length) { pick = 0; round++ }
    state = { ...t.state, round, pick, prospects: t.state.prospects.filter((id) => id !== cloneId) }
  }
  return { state, waiting: false }
}

/**
 * The user's league's youth picks (youthPicks) up to the user's turn or the end. The ended draft discards the undrafted
 * prospects, runs AI upkeep, gives the shirt numbers as the last rollover step (WM-147), the classic ones at the clubs
 * that entered (DEC-44), and opens summer-window day 1 of the new season with every club's friendlies (WM-214), the pending
 * transfers of the window (WM-245), or with the window's job offers when the user has no club (WM-135).
 */
export function youthDraftAdvance(session: Session, userChoice?: CloneId): EngineEvent[] {
  const { world } = session
  const phase = world.phase
  if (phase.kind !== 'season-end' || phase.stage.name !== 'youth-draft') throw new Error('no youth draft in progress')
  const events: EngineEvent[] = []
  const { state, waiting } = youthPicks(session, phase.stage.draft, userChoice, events)
  world.phase = { kind: 'season-end', stage: { name: 'youth-draft', draft: state } }
  if (waiting) return events
  discardUndrafted(session)
  events.push(...upkeep(session))
  assignShirts(world, firstElevens(session))
  openSummerWindow(world)
  events.push(...openWindowTransfers(session))   // WM-245: the summer window's pending transfers, first of the window
  setObjectives(session)   // WM-280: the season's objectives as the summer window opens
  events.push(...drawOffers(world, 0, session.pack))   // WM-135: drawn first, beside any bench offer he holds 
  events.push(...benchRound(session, 's1', { user: !holdsOffer(world) }))   // WM-285: the summer window's first day bench round
  return events
}

/**
 * DEC-44: a club none of whose clones wears a number, one that entered the world at this rollover, is at its first
 * assignment, so its matchday-1 eleven, chosen against its division's means, takes the classic numbers (WM-147).
 */
function firstElevens(session: Session): Record<ClubId, Lineup> {
  const { world, derived } = session
  const numbered = new Set(Object.values(world.clones).flatMap((c) => (c.clubId !== null && c.shirt !== null ? [c.clubId] : [])))
  const elevens: Record<ClubId, Lineup> = {}, managers = managersOf(world, session.pack)
  world.divisions.forEach((v, k) => {
    if (v.clubIds.every((id) => numbered.has(id))) return
    const { lineups } = openingLineups(world, derived, v.clubIds, k, managers)
    for (const id of v.clubIds) if (!numbered.has(id)) elevens[id] = lineups[id]
  })
  return elevens
}

/** GQ-1: prospects nobody drafted leave the world; their DNA cool down from the season just played (WM-40). */
function discard(session: Session, prospects: readonly CloneId[]): void {
  const { world, derived } = session
  for (const id of prospects) {
    const c = world.clones[id]
    if (c.clubId !== null) continue
    world.bank.cooldownUntil[c.dnaId] = world.season - 1 + WM40.seasons
    delete world.clones[id]
    clubsChanged(world)
    derived.clones.delete(id)
    derived.scores.delete(id)
  }
}

/** GQ-1 on the user's league's draft in progress (discard). */
export function discardUndrafted(session: Session): void {
  const phase = session.world.phase
  if (phase.kind !== 'season-end' || phase.stage.name !== 'youth-draft') throw new Error('no youth draft in progress')
  discard(session, phase.stage.draft.prospects)
}

/** WM-42 for every AI club in ascending id, every club when the user has none; the user's club has no upkeep stage (GQ-3). */
export function upkeep(session: Session): EngineEvent[] {
  const { world } = session
  const demands = new Map<CloneId, number>()
  return clubIdsOf(world).filter((k) => k !== world.userClubId).sort((a, b) => a - b).flatMap((k) => aiUpkeep(session, k, demands))
}
