// The queries on the career, its clubs and its people: managers, coaches and referees.
import { toStars } from '@football-reborn/contract'
import { managerRecordView } from '../almanac.ts'
import { boardOf, cupObjectiveMet, managerReputation, objectivePlace, sackThreshold, startReputation } from '../board.ts'
import { pendingDecisions, squadProblems } from '../career.ts'
import { WM34, WM286 } from '../constants.ts'
import { lastCupDate, nextCupDate } from '../cups.ts'
import { wageRoomK } from '../finance.ts'
import { divisionOf, fixtureList, hasSecunda, leagueArea, leagueOf, nextLeagueMatchday, userDivision, userLeague } from '../fixtures.ts'
import { watchState } from '../friendlies.ts'
import type { ClubId, DnaId } from '../ids.ts'
import { FRIENDLY } from '../lineup.ts'
import { clubKits } from '../match-view.ts'
import { momentsAt } from '../moments.ts'
import { coachListView } from '../new-career.ts'
import { lastPlayed } from '../news.ts'
import { managerCardView, managersView, refereeAt, refereeCardView, refereeView } from '../people.ts'
import type { ViewOf } from '../queries.ts'
import { hasReport } from '../report.ts'
import type { Session, World } from '../types.ts'
import { freeCoaches, retireChanceAt, userCoachFirstName } from '../user-manager.ts'
import {
  coachNameView, confidenceOutOf100, lineupLeft, phaseView, realNameOf, type DecisionView, type QueryRejectedView, type UserBoardView, type UserManagerView, type UserSackingView,
} from '../views.ts'
import { isInt, reject, type Answers, type Ask, type Asked } from './ask.ts'
import { squadStars } from './squad.ts'

/**
 * WM-233: the user's manager with his age in the world's season, or the one who retired while the pick of the next waits. From
 * WM-223's knee (56), where the table turns steep, `retireChance` is the chance he retires at this season's end, the table at his age
 * after ageing as retireUserManager reads it; null below it and once he retired.
 */
function userManagerView(session: Session): UserManagerView | null {
  const { world } = session
  const m = world.userManager ?? world.retiredManager ?? null
  if (!m) return null
  const age = world.season - m.birthSeason, retired = !world.userManager
  return {
    coachId: m.coachId, name: coachNameView(session.pack, m.name, m.dnaId), age, retired, formations: [...m.formations],
    retireChance: retired ? null : retireChanceAt(age),
    reputation: toStars(m.reputation ?? startReputation(session.pack, m.dnaId)),
  }
}

/** WM-280, WM-281, WM-286: the user's board at his club, or null without a club or a board. */
function userBoardView(session: Session): UserBoardView | null {
  const { world } = session
  const k = world.userClubId
  if (k === null) return null
  const b = boardOf(world, k)
  if (!b) return null
  const clubs = world.divisions[divisionOf(world, k)].clubIds.length
  const review = b.review?.season === world.season && world.phase.kind === 'season-end'
    ? {
        season: b.review.season, reached: b.review.reached, delta: b.review.delta,
        cup: cupObjectiveMet(world, k),
        budget: world.clubs[k].finance.budgetK < 0,
        wages: wageRoomK(world, k) < 0,
        trophies: b.review.trophies ?? [],
      }
    : null
  return {
    season: b.objectives.season, league: b.objectives.league, place: objectivePlace(b.objectives.league, clubs),
    cup: b.objectives.cup, confidenceOutOf100: confidenceOutOf100(b.confidence), terms: { ...b.terms },
    // worried reads the confidence now against WM-286's line, as the news does; the news itself stays once a season
    worried: b.confidence < sackThreshold(managerReputation(world, k) ?? 0, world.clubs[k].popularity) + WM286.worried, review,
  }
}

/** WM-282, WM-283: the user's last sacking while he has no club, or null with a club or with none. */
function userSackingView(session: Session): UserSackingView | null {
  const { world } = session
  if (world.userClubId !== null) return null
  const rec = (world.history.sackings ?? []).filter((r) => r.coachId === null && r.season >= world.season - 1).at(-1)
  if (!rec) return null
  return {
    season: rec.season, matchday: rec.matchday, clubId: rec.clubId,
    confidenceOutOf100: confidenceOutOf100(rec.confidence), place: rec.place, reasons: structuredClone(rec.reasons),
  }
}

/** WM-282, WM-262: without a club, the club whose board sacked him at the close of this cup date's matchday, so the summary of his cup match there opens. */
export function sackedAfter(world: World, date: number): ClubId | null {
  if (world.userClubId !== null) return null
  const rec = (world.history.sackings ?? []).filter((r) => r.coachId === null && r.season === world.season && r.matchday === Math.min(date, WM34.matchdays)).at(-1)
  return rec ? rec.clubId : null
}

function clubsQuery(_q: Asked<'clubs'>, { session, world }: Ask): ViewOf['clubs'] | QueryRejectedView {
  const clubs = world.divisions.flatMap((v, division) => v.clubIds.map((clubId) => {
    // §13.7: a club whose fictional club the pack no longer holds is named by its id, in grey
    const fc = session.pack.clubById.get(clubId) ?? { name: `Club #${clubId}`, shortName: `#${clubId}`, primaryColour: '#808080', secondaryColour: '#808080' }
    const club = world.clubs[clubId]
    return {
      clubId, name: fc.name, shortName: fc.shortName, realName: realNameOf(session.pack, clubId), league: leagueOf(world, clubId), division,
      heritage: club.heritage, popularity: Math.round(club.popularity), primaryColour: fc.primaryColour, secondaryColour: fc.secondaryColour,
    }
  }))
  return { kind: 'club-list', clubs }
}

function careerQuery(_q: Asked<'career'>, { session, world, user, ctx }: Ask): ViewOf['career'] | QueryRejectedView {
  const md = nextLeagueMatchday(world)
  const f = user === null || md === null ? undefined
    : fixtureList(world, userDivision(world)).find((x) => x.matchday === md && (x.homeId === user || x.awayId === user))
  const cupFrom = world.phase.kind === 'cup-day' ? world.phase.date : md
  return {
    kind: 'career', season: world.season, phase: phaseView(world.phase), userClubId: user, league: userLeague(world), division: userDivision(world),
    budgetK: user === null ? null : world.clubs[user].finance.budgetK,
    nextFixture: f ? { matchday: f.matchday, opponentId: f.homeId === user ? f.awayId : f.homeId, home: f.homeId === user, referee: refereeAt(world, session.pack, userDivision(world), f.index) } : null,
    nextCup: user === null || cupFrom === null ? null : nextCupDate(world, user, cupFrom),
    lastCup: user === null ? null : lastCupDate(world, user),
    decisions: pendingDecisions(session).map((d): DecisionView => d.kind === 'lineup-invalid'
      ? { ...structuredClone(d), left: lineupLeft(ctx, d.problems) } : structuredClone(d)),
    offers: (world.noClub?.offers ?? []).map((o) => ({
      offerId: o.offerId, clubId: o.clubId, division: divisionOf(world, o.clubId), budgetK: world.clubs[o.clubId].finance.budgetK,
      squadStars: squadStars(session, o.clubId), bench: o.bench === true,
    })),
    version: session.version,
    squadProblems: user !== null && world.phase.kind === 'summer-window' ? squadProblems(world, user) : [],
    followed: session.match !== undefined,
    areas: world.leagues.map((_, l) => leagueArea(world, l)),
    areaNames: world.leagues.map((_, l) => session.pack.pack.areas?.[leagueArea(world, l)] ?? ''), secunda: hasSecunda(world),
    // WM-214: the user's friendlies of the season, each with its day, opponent, venue and, once played, its score
    friendlies: user === null ? [] : (world.seasonState.friendlies ?? []).map((f, index) => ({ f, index })).filter(({ f }) => f.homeId === user || f.awayId === user).map(({ f, index }) => ({
      day: f.day, opponentId: f.homeId === user ? f.awayId : f.homeId, home: f.homeId === user, homeGoals: f.result?.homeGoals ?? null, awayGoals: f.result?.awayGoals ?? null,
      referee: f.result ? refereeView(session.pack, f.result.referee) : refereeAt(world, session.pack, FRIENDLY, index),   // a friendly's fixture index is its place (WM-236)
    })),
    almanac: world.almanac ? { ...world.almanac } : null,
    manager: userManagerView(session),
    board: userBoardView(session),   // WM-280, WM-281, WM-286
    sacking: userSackingView(session),   // WM-282, WM-283
    moments: momentsAt(world, lastPlayed(world) ?? 0),   // none before matchday 1 or without a club; the season's until the rollover
    lineupPolicy: world.lineupPolicy ?? 'balanced',   // WM-313: the stored lineup policy, else balanced
  }
}

function friendliesQuery(q: Asked<'friendlies'>, { session, world }: Ask): ViewOf['friendlies'] | QueryRejectedView {
  if (!isInt(q.clubId) || !world.clubs[q.clubId]) return reject('unknown-club')
  const k = q.clubId
  return {
    kind: 'friendlies', season: world.season, clubId: k,
    rows: (world.seasonState.friendlies ?? []).map((f, index) => ({ f, index })).filter(({ f }) => f.homeId === k || f.awayId === k)
      .map(({ f, index }) => ({ day: f.day, homeId: f.homeId, awayId: f.awayId, homeGoals: f.result?.homeGoals ?? null, awayGoals: f.result?.awayGoals ?? null, index, watch: watchState(session, index), report: hasReport(session, FRIENDLY, index) })),
  }
}

/** a club's home and away kits from the pack, as the open match's view gives them; no draw */
function clubKitsQuery(q: Asked<'club-kits'>, { world, ctx }: Ask): ViewOf['club-kits'] | QueryRejectedView {
  if (!isInt(q.clubId) || !Object.hasOwn(world.clubs, q.clubId)) return reject('unknown-club')
  const k = q.clubId as ClubId
  return { kind: 'club-kits', clubId: k, ...clubKits(ctx, k) }
}

function managersQuery(_q: Asked<'managers'>, { session, world }: Ask): ViewOf['managers'] | QueryRejectedView {
  return managersView(world, session.pack)
}

function managerCardQuery(q: Asked<'manager-card'>, { session, world }: Ask): ViewOf['manager-card'] | QueryRejectedView {
  if (!isInt(q.clubId) || !Object.hasOwn(world.clubs, q.clubId)) return reject('unknown-club')
  return managerCardView(world, session.pack, q.clubId as ClubId) ?? reject('no-manager')
}

function managerRecordQuery(q: Asked<'manager-record'>, { world, ctx }: Ask): ViewOf['manager-record'] | QueryRejectedView {
  if (!isInt(q.clubId) || !Object.hasOwn(world.clubs, q.clubId)) return reject('unknown-club')
  return managerRecordView(ctx, q.clubId as ClubId) ?? reject('no-manager')
}

function refereeCardQuery(q: Asked<'referee-card'>, { session, world }: Ask): ViewOf['referee-card'] | QueryRejectedView {
  const card = typeof q.code === 'string' ? refereeCardView(world, session.pack, q.code) : null
  return card ?? reject('unknown-referee')
}

/** WM-233: page 150 in a career, every coach with his clone's formations on the career's seed */
function packCoachesQuery(_q: Asked<'pack-coaches'>, { session, world }: Ask): ViewOf['pack-coaches'] | QueryRejectedView {
  return { ...coachListView(session.pack, world.seed), free: freeCoaches(world, session.pack) }
}

/** WM-233: the first names offered for the next manager, drawn in the season of the pick */
function nextManagerNameQuery(q: Asked<'next-manager-name'>, { session, world }: Ask): ViewOf['next-manager-name'] | QueryRejectedView {
  if (!world.retiredManager) return reject('wrong-phase')
  const coach = isInt(q.coachId) ? session.pack.pack.coaches.find((c) => c.id === q.coachId) : undefined
  if (!coach || !isInt(q.n) || q.n < 0) return reject('unknown-coach')
  const dnaId = coach.person as DnaId
  return {
    kind: 'manager-name', coachId: coach.id, n: q.n, firstName: userCoachFirstName(session.pack, world.seed, q.n, world.season),
    dnaCode: session.pack.personById.get(dnaId)!.dnaCode, generation: (world.bank.generations[dnaId] ?? 0) + 1,
  }
}

/** The queries of this file, by type. */
export const careerQueries = {
  clubs: clubsQuery,
  career: careerQuery,
  friendlies: friendliesQuery,
  'club-kits': clubKitsQuery,
  managers: managersQuery,
  'manager-card': managerCardQuery,
  'manager-record': managerRecordQuery,
  'referee-card': refereeCardQuery,
  'pack-coaches': packCoachesQuery,
  'next-manager-name': nextManagerNameQuery,
} satisfies Partial<Answers>
