// The queries on a club's clones: the squad, a clone's card, the lineup and the contracts.
import { toStars } from '@football-reborn/contract'
import { ageOf } from '../ageing.ts'
import { benchOf, keptLineup } from '../chain.ts'
import { clonesOfClub } from '../club-index.ts'
import { managersOf } from '../coach.ts'
import { WM18, WM39 } from '../constants.ts'
import { demand, releaseQuote } from '../contracts.ts'
import { cupDayMatch, cupMeans, lineupCompetition } from '../cups.ts'
import { familiarityOf } from '../familiarity.ts'
import { divisionOf, fixtureList, matchdayOf, nextLeagueMatchday } from '../fixtures.ts'
import type { CloneId, ClubId } from '../ids.ts'
import { lineupFillViews } from '../lineup-fills.ts'
import { autoLineup, FORMATION_IDS, FRIENDLY, openingLineups, ruleOf, validateLineup } from '../lineup.ts'
import { ownerOf } from '../loans.ts'
import { inTalks, openFor, preContractable, preContractEnded, preContractPeriod } from '../negotiation.ts'
import { talksAllow } from '../ai/market.ts'
import { renewalPrompts } from '../news.ts'
import { fixtureLineup } from '../opponent.ts'
import { pendingArrivals, pendingDepartures } from '../pending.ts'
import { learnedLevel, listedAt, proficiency, proficiencyBand, proficiencyValue } from '../positions.ts'
import type { SquadSort, SquadSortKey, ViewOf } from '../queries.ts'
import { slotValue } from '../strength.ts'
import type { Clone, FormationId, Lineup, PendingTransfer, Session, Slot, World } from '../types.ts'
import { byName, cardView, coachNameView, lineupLeft, nameView, rowView, type CloneRowView, type QueryRejectedView, type ViewContext } from '../views.ts'
import { managerOf } from '../world.ts'
import { isInt, isObject, isRole, isSlot, optional, reject, SQUAD_SORT_KEYS, type Answers, type Ask, type Asked } from './ask.ts'

/** a lineup a `lineup` query may carry: a formation of WM-18, at most 32 integer starters, up to 32 integer captains. */
const isDraftLineup = (x: unknown): x is Lineup =>
  isObject(x) && FORMATION_IDS.includes(x.formation as FormationId) && Array.isArray(x.starters) && x.starters.length <= 32
  && x.starters.every(isInt) && optional(x.captains, (c) => Array.isArray(c) && c.length <= 32 && c.every(isInt))
  && optional(x.bench, (b) => Array.isArray(b) && b.length <= 32 && b.every(isInt))
  && Object.keys(x).every((k) => k === 'formation' || k === 'starters' || k === 'captains' || k === 'bench')

/** The clone's row sorted into a list by name (§10.1). With a position in the filter, each row names it and the band he plays it at. */
export const rowsByName = (ctx: ViewContext, clones: Clone[], position?: Slot): CloneRowView[] =>
  clones.sort((a, b) => byName(a.name, b.name)).map((c) => {
    const row = rowView(ctx, c)
    return position ? { ...row, at: { slot: position, band: proficiencyBand(proficiencyValue(c, position)) } } : row
  })

export const clubClones = (world: World, k: ClubId): Clone[] => [...clonesOfClub(world, k)]

/**
 * the strength of a club's squad on a job offer, in stars (P7): the mean slot value (WM-21) of its 11 clones with the
 * highest value at their main position, the academy left out.
 */
export function squadStars(session: Session, k: ClubId): number {
  const values = clubClones(session.world, k).filter((c) => !c.contract?.academy)
    .map((c) => slotValue(session.derived, c.id, c.mainPosition)).sort((a, b) => b - a).slice(0, 11)
  return toStars(values.length ? values.reduce((t, v) => t + v, 0) / values.length : 0)
}

function sortRows(rows: CloneRowView[], sort: SquadSort): CloneRowView[] {
  const value = (r: CloneRowView): number => {
    switch (sort.key) {
      case 'age': return r.age
      case 'condition': return r.condition
      case 'marketValue': return r.marketValueK
      case 'wage': return r.wageK ?? 0
      case 'contractEnd': return r.contractEnd ?? 0
      default: return r.categories.find((c) => c.category === sort.key)!.stars
    }
  }
  const sign = sort.dir === 'asc' ? 1 : -1
  return rows.map((r, i) => ({ r, i, v: value(r) })).sort((a, b) => (a.v - b.v) * sign || a.i - b.i).map((x) => x.r)   // ties keep the name order
}

function squadQuery(q: Asked<'squad'>, { session, world, ctx }: Ask): ViewOf['squad'] | QueryRejectedView {
  if (!isInt(q.clubId) || !world.clubs[q.clubId]) return reject('unknown-club')
  if (!optional(q.sort, (s) => isObject(s) && SQUAD_SORT_KEYS.includes(s.key as SquadSortKey) && (s.dir === 'asc' || s.dir === 'desc'))) return reject('invalid-sort')
  if (!optional(q.filter, (f) => isObject(f) && optional(f.role, isRole) && optional(f.position, isSlot))) return reject('invalid-filter')
  const filter = q.filter ?? {}
  const clones = clubClones(world, q.clubId).filter((c) => (!filter.role || c.role === filter.role) && (!filter.position || listedAt(c, filter.position)))
  const rows = rowsByName(ctx, clones, filter.position)
  const m = managerOf(world, q.clubId)
  // WM-245: the club's pending transfers, in agreement order; clubId null for a free agent's signing
  const move = (p: PendingTransfer, clubId: ClubId | null) => ({ clubId, window: p.window, season: p.season, feeK: p.feeK, wageK: p.wageK, years: p.years, nextSeason: p.nextSeason === true })
  return {
    kind: 'squad', clubId: q.clubId, rows: q.sort ? sortRows(rows, q.sort) : rows,
    manager: m ? { coachId: m.id, name: coachNameView(session.pack, m.name, m.dnaId), age: m.age } : null,
    departures: pendingDepartures(world, q.clubId).filter((p) => Object.hasOwn(world.clones, p.cloneId)).map((p) => ({ cloneId: p.cloneId, ...move(p, p.buyerId) })),
    arrivals: pendingArrivals(world, q.clubId).filter((p) => Object.hasOwn(world.clones, p.cloneId))
      .map((p) => ({ row: rowView(ctx, world.clones[p.cloneId]), ...move(p, p.sellerId) })),
  }
}

function cloneQuery(q: Asked<'clone'>, { session, world, user, ctx }: Ask): ViewOf['clone'] | QueryRejectedView {
  const c = isInt(q.cloneId) ? world.clones[q.cloneId as CloneId] : undefined
  if (!c) return reject('unknown-clone')
  // the user's clone in a window carries its release cost and the minimum a refused release would break
  // WM-270: none for a clone on loan, whom the borrower cannot release
  const p = world.phase
  const release = user !== null && c.clubId === user && !c.loan && (p.kind === 'summer-window' || p.kind === 'winter-window')
    ? releaseQuote(world, c, p.kind === 'summer-window' ? 'summer' : 'winter', inTalks(world, c.id)) : null
  // WM-92: a free agent's signing opens in a window and on a matchday or cup day, so his card carries his demand there
  const talks = p.kind === 'summer-window' || p.kind === 'winter-window' || matchdayOf(p) !== null
  const d = user !== null && c.clubId === null && talks && ageOf(c, world.season) >= WM39.eligibleAge ? demand(world, session.derived, c.id) : null
  // WM-253: another club's clone in his last season, in the period, with his demand for a pre-contract; WM-92, WM-270: the user's
  // club may join other clubs' pre-contract, purchase and loan talks, but holds only one with him, and a clone on loan at his club
  // may sign a pre-contract while his owner's clone lent out may not
  const pre = user !== null && c.clubId !== null && ownerOf(c) !== user && preContractPeriod(world) && preContractable(world, c)
    && talksAllow(openFor(world, c.id), user, 'pre-contract', true) && !preContractEnded(world, user, c.id)
    ? demand(world, session.derived, c.id) : null
  return cardView(ctx, c, renewalPrompts(session, c.id)[0] ?? null, release, d ? { demandWageK: d.wageK, demandYears: d.years } : null,   // Renew contract on the card
    pre ? { demandWageK: pre.wageK, demandYears: pre.years } : null)
}

function lineupQuery(q: Asked<'lineup'>, { session, world, user, ctx }: Ask): ViewOf['lineup'] | QueryRejectedView {
  if (user === null) return reject('no-club')
  const club = world.clubs[user]
  const draft = q.lineup !== undefined
  if (draft && !isDraftLineup(q.lineup)) return reject('invalid-lineup')
  const lineup = draft ? (q.lineup as Lineup) : club.lineup
  const slots = lineup ? WM18.formations[lineup.formation] : []
  // a draft names only the club's own clones; a starter of another club or an unknown id shows as its problem alone
  const starters = (lineup?.starters ?? []).flatMap((cloneId, slotIndex) => {
    const c = Object.hasOwn(world.clones, cloneId) ? world.clones[cloneId] : undefined
    const slot = slots[slotIndex]
    if (!c || c.clubId !== user || !slot) return []
    return [{
      slotIndex, slot, cloneId, name: nameView(session.pack, c.name, c.dnaId), shirt: c.shirt, level: proficiency(c, slot), learned: learnedLevel(c, slot),
      condition: Math.round(c.condition), injuredFor: c.injuredFor,
    }]
  })
  const problems = lineup ? validateLineup(world, user, lineup, lineupCompetition(world, user), ruleOf(session)) : []
  return {
    kind: 'lineup', formation: lineup?.formation ?? null, auto: club.lineup === null, starters, captains: [...(lineup?.captains ?? [])],
    problems: structuredClone(problems), left: lineupLeft(ctx, problems), tactics: { ...club.tactics },
    slots: [...slots], formations: [...FORMATION_IDS], known: [...(world.userManager?.formations ?? [])], draft,
    familiarity: FORMATION_IDS.map((f) => familiarityOf(club, f)),   // WM-254
    bench: (lineup?.bench ?? []).flatMap((cloneId, benchIndex) => {
      const c = Object.hasOwn(world.clones, cloneId) ? world.clones[cloneId] : undefined
      return c && c.clubId === user ? [{ benchIndex, row: rowView(ctx, c) }] : []
    }),
    // WM-173: the user's three lists, always in this order; the engine's own choice for a list left empty is not a list
    takers: (['penalty', 'freeKick', 'corner'] as const).map((kind) => ({
      kind, clones: (club.takers?.[kind] ?? []).flatMap((cloneId) => {
        const c = Object.hasOwn(world.clones, cloneId) ? world.clones[cloneId] : undefined
        return c && c.clubId === user ? [{ cloneId, name: nameView(session.pack, c.name, c.dnaId) }] : []
      }),
    })),
    // WM-257: the world's switches, as the user set them; WM-313: the stored lineup policy, else balanced
    delegation: { lineup: world.delegation?.lineup === true, captains: world.delegation?.captains === true, tactics: world.delegation?.tactics === true, policy: world.lineupPolicy ?? 'balanced' },
    fills: lineupFillViews(ctx),
  }
}

function slotCandidatesQuery(q: Asked<'slot-candidates'>, { world, user, ctx }: Ask): ViewOf['slot-candidates'] | QueryRejectedView {
  if (user === null) return reject('no-club')
  const formation = q.formation ?? world.clubs[user].lineup?.formation ?? '4-4-2'
  const slots = (WM18.formations as Record<string, readonly Slot[]>)[formation]
  if (!slots || !isInt(q.slotIndex) || q.slotIndex < 0 || q.slotIndex >= slots.length) return reject('invalid-slot')
  const slot = slots[q.slotIndex]
  const candidates = rowsByName(ctx, clubClones(world, user))   // WM-39: the academy clones too, whom the user may field
    .map((row) => { const c = world.clones[row.cloneId as CloneId]; return { row, level: proficiency(c, slot), learned: learnedLevel(c, slot) } })
    .map((x, i) => ({ x, i })).sort((a, b) => b.x.level - a.x.level || a.i - b.i).map(({ x }) => x)   // VIS-007: level, then name
  return { kind: 'slot-candidates', formation: formation as FormationId, slotIndex: q.slotIndex, slot, candidates }
}

/** the pre-match's eleven of a club, as the kick-off fields it (season.ts matchdayLineups); no draw; a friendly's */
function probableLineupQuery(q: Asked<'probable-lineup'>, { session, world, user }: Ask): ViewOf['probable-lineup'] | QueryRejectedView {
  if (!isInt(q.clubId) || !Object.hasOwn(world.clubs, q.clubId)) return reject('unknown-club')
  const k = q.clubId as ClubId
  const division = divisionOf(world, k)
  const cup = cupDayMatch(world, k)
  const competition = cup?.k ?? division
  const means = world.seasonState.divisions[division]?.leagueMeans
  let lineup: Lineup | null = null
  // WM-218: on a friendly day an AI club in a friendly fields the opening auto-pick the day's friendlies use (friendlies.ts)
  const phase = world.phase
  const friendly = k !== user && phase.kind === 'summer-window'
    && (world.seasonState.friendlies?.some((f) => f.day === phase.day && f.result === null && (f.homeId === k || f.awayId === k)) ?? false)
  const ai = k !== user || session.harness?.userAi === true
  try {
    if (friendly) lineup = openingLineups(world, session.derived, world.leagues.flatMap((l) => l.clubIds), FRIENDLY, managersOf(world, session.pack)).lineups[k]
    // WM-262: on the cup day a club with a cup match fields its cup eleven against its cup opponent
    else if (cup) {
      const m = cupMeans(world, cup.k), opp = cup.homeId === k ? cup.awayId : cup.homeId
      if (ai) lineup = fixtureLineup(world, session.derived, k, opp, m, managersOf(world, session.pack), cup.k)
      else if (world.clubs[k].lineup) lineup = keptLineup(world, session.derived, k, world.clubs[k].lineup, cup.k)
      else lineup = autoLineup(world, session.derived, k, m, { rotation: true, competition: cup.k, manager: managersOf(world, session.pack)(k) })
    }
    else if (world.clubs[k].lineup) lineup = world.clubs[k].lineup
    else if (ai && means) {
      // WM-255: an AI club's next league match, from only the two clubs of its fixture
      const md = nextLeagueMatchday(world)
      const fixture = md === null ? undefined : fixtureList(world, division).find((f) => f.matchday === md && (f.homeId === k || f.awayId === k))
      if (fixture) {
        const opp = fixture.homeId === k ? fixture.awayId : fixture.homeId
        lineup = fixtureLineup(world, session.derived, k, opp, means, managersOf(world, session.pack), division)
      } else lineup = autoLineup(world, session.derived, k, means, { rotation: true, competition: division, manager: managersOf(world, session.pack)(k) })
    } else lineup = means ? autoLineup(world, session.derived, k, means, { rotation: true, competition: division, manager: managersOf(world, session.pack)(k) }) : null
  } catch { lineup = null }   // fewer than eleven fit: WM-185 signs at the kick-off
  const slots = lineup ? WM18.formations[lineup.formation] : []
  // the user's stored lineup is kept as he left it, so it may name a clone who has left the world since, retired at the
  // rollover (VIS-001's walk meets one on the youth-draft stop, origin/g273 included): such a slot shows no clone 
  const starters = (lineup?.starters ?? []).flatMap((cloneId, slotIndex) => {
    const c = Object.hasOwn(world.clones, cloneId) ? world.clones[cloneId] : undefined
    return c ? [{ slotIndex, slot: slots[slotIndex], cloneId, name: nameView(session.pack, c.name, c.dnaId), shirt: c.shirt }] : []
  })
  // the bench the club takes to the kick-off (chain.ts benchOf: a named bench, else benchChoice); no draw. A friendly's
  // bench as friendlies.ts takes it, under the friendly's competition; WM-262: the cup's on the cup day
  const bench = lineup ? benchOf(world, session.derived, k, lineup, friendly ? FRIENDLY : competition).flatMap((cloneId, benchIndex) => {
    const c = Object.hasOwn(world.clones, cloneId) ? world.clones[cloneId] : undefined
    return c ? [{ benchIndex, pos: c.mainPosition, cloneId, name: nameView(session.pack, c.name, c.dnaId), shirt: c.shirt }] : []
  }) : []
  return { kind: 'probable-lineup', clubId: k, formation: lineup?.formation ?? null, starters, bench }
}

function contractsQuery(_q: Asked<'contracts'>, { world, user, ctx }: Ask): ViewOf['contracts'] | QueryRejectedView {
  if (user === null) return reject('no-club')
  const clones = clubClones(world, user).sort((a, b) => (a.contract?.untilSeason ?? 0) - (b.contract?.untilSeason ?? 0) || byName(a.name, b.name))
  const rows = clones.map((c) => {
    const last = c.contract?.untilSeason === world.season
    const d = last ? ctx.market().demand(c.id) : null
    return { row: rowView(ctx, c), lastSeason: last, demandWageK: d?.wageK ?? null, demandYears: d?.years ?? null, renewalWageK: c.contract?.renewalWageK ?? null }
  })
  return { kind: 'contracts', rows }
}

/** The queries of this file, by type. */
export const squadQueries = {
  squad: squadQuery,
  clone: cloneQuery,
  lineup: lineupQuery,
  'slot-candidates': slotCandidatesQuery,
  'probable-lineup': probableLineupQuery,
  contracts: contractsQuery,
} satisfies Partial<Answers>
