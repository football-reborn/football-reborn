// The queries on the market and the money: talks, transfers, loans and finances.
import { toStars } from '@football-reborn/contract'
import { ageOf } from '../ageing.ts'
import { loanStanding } from '../ai/loan-standing.ts'
import { WM39, WM41, WM92 } from '../constants.ts'
import { wageBillK, wagePartK, wageRoomK } from '../finance.ts'
import type { CloneId, ClubId } from '../ids.ts'
import { loansIn, loansOut } from '../loans.ts'
import { marketCounts, marketWindow, purchaseJoins } from '../negotiation.ts'
import { completedDeals } from '../news.ts'
import { committedK, joiningCount, joiningCountNextSeason, pendingOf } from '../pending.ts'
import { listedAt } from '../positions.ts'
import type { MarketFilter, ViewOf } from '../queries.ts'
import type { Clone, Ledger, LoanShare } from '../types.ts'
import { negotiationView, rowView, talksMarks, transferView, type LedgerView, type LoanRowView, type QueryRejectedView } from '../views.ts'
import { isInt, isObject, isRole, isSlot, optional, reject, type Answers, type Ask, type Asked } from './ask.ts'
import { rowsByName } from './squad.ts'

function marketQuery(q: Asked<'market'>, { world, user, ctx }: Ask): ViewOf['market'] | QueryRejectedView {
  const raw: unknown = q.filter
  const num = (x: unknown) => x === undefined || (isInt(x) && x >= 0)
  if (!isObject(raw) || !optional(raw.role, isRole) || !optional(raw.position, isSlot) || !num(raw.minAge) || !num(raw.maxAge) || !num(raw.maxValueK)
    || !num(raw.maxWageK) || !optional(raw.listedOnly, (x) => typeof x === 'boolean') || !optional(raw.freeAgents, (x) => typeof x === 'boolean')
    || !optional(raw.clubId, (x) => x === null || (isInt(x) && world.clubs[x as ClubId] !== undefined))) return reject('invalid-filter')
  const f = raw as MarketFilter
  const clones = Object.values(world.clones).filter((c) => {
    const age = ageOf(c, world.season)
    return c.clubId !== user && age >= WM39.eligibleAge && !c.contract?.academy
      && (!f.role || c.role === f.role) && (!f.position || listedAt(c, f.position))
      && (f.minAge === undefined || age >= f.minAge) && (f.maxAge === undefined || age <= f.maxAge)
      && (f.clubId === undefined || c.clubId === f.clubId) && (f.maxValueK === undefined || c.marketValueK <= f.maxValueK)
      && (f.maxWageK === undefined || (c.contract?.wageK ?? 0) <= f.maxWageK)
  })
  const all = rowsByName(ctx, clones, f.position)
  const rows = f.listedOnly || f.freeAgents ? all.filter((r) => (f.listedOnly && r.listed) || (f.freeAgents && r.clubId === null)) : all
  const counts = user === null ? null : marketCounts(world, user)
  const lentOut = user === null ? 0 : loansOut(world, user).length
  // the talks for the rows' clones and why no offer opens, ascending clone id
  const marks = talksMarks(world, rows.map((r) => world.clones[r.cloneId as CloneId]))
  const talks = [...marks].sort(([a], [b]) => a - b).map(([cloneId, m]) => ({ cloneId, ...m }))
  return {
    kind: 'market', rows, ...marketWindow(world), talks,
    counters: user === null || !counts ? null : {
      budgetK: world.clubs[user].finance.budgetK, wageBillK: wageBillK(world, user), squad: counts.squad, squadMax: WM41.max, open: counts.open, openMax: WM92.maxOpenUser,
      committedK: committedK(world, user), pendingArrivals: joiningCount(world, user), nextSeason: joiningCountNextSeason(world, user),
      ...(lentOut > 0 ? { loansOut: lentOut } : {}),
    },
    joins: user === null ? null : purchaseJoins(world),
  }
}

function negotiationsQuery(_q: Asked<'negotiations'>, { world, user, ctx }: Ask): ViewOf['negotiations'] | QueryRejectedView {
  if (user === null) return reject('no-club')
  const own = (world.market?.negotiations ?? []).filter((n) => n.buyerId === user || n.sellerId === user)
  return {
    kind: 'negotiations', items: own.filter((n) => n.status === 'open').map((n) => negotiationView(ctx, n, user)),
    ended: own.filter((n) => n.status !== 'open').map((n) => negotiationView(ctx, n, user)),
    completed: completedDeals(ctx, world),
  }
}

function transfersQuery(q: Asked<'transfers'>, { world, ctx }: Ask): ViewOf['transfers'] | QueryRejectedView {
  if (!optional(q.window, (w) => w === 'summer' || w === 'winter' || w === 'season' || w === 'rollover') || !optional(q.season, isInt)
    || !optional(q.clubId, isInt)) return reject('invalid-filter')
  const season = q.season ?? world.season
  // a sale that fell through is the Home's news, not a deal of the season
  // talks taken over neither, no move having happened; nor are talks that ended chose-other
  const items = (world.news ?? []).filter((n) => n.season === season && n.kind !== 'fell-through' && n.kind !== 'taken-over' && n.kind !== 'chose-other' && (q.window === undefined || n.window === q.window)
    && (q.clubId === undefined || n.fromClubId === q.clubId || n.toClubId === q.clubId))
  return { kind: 'transfers', items: items.map((n) => transferView(ctx, n)) }
}

/** WM-274, WM-275: how the user's loan-listed clone stands with the AI clubs */
function loanStandingQuery(q: Asked<'loan-standing'>, { session, world, user, ctx }: Ask): ViewOf['loan-standing'] | QueryRejectedView {
  const c = isInt(q.cloneId) ? world.clones[q.cloneId as CloneId] : undefined
  if (!c) return reject('unknown-clone')
  const market = world.market?.negotiations ?? []
  const none = { kind: 'loan-standing' as const, cloneId: c.id, standing: null, clubs: 0 }
  if (user === null || c.clubId !== user || c.loan || c.loanListed !== true
    || market.some((n) => n.status === 'open' && n.cloneId === c.id && ((n.kind !== 'purchase' && n.kind !== 'pre-contract') || n.waiting)) || pendingOf(world, c.id) !== undefined
    || market.some((n) => n.kind === 'loan' && n.cloneId === c.id && n.sellerId === user)) return none
  const st = loanStanding(world, session.derived, ctx.market(), c)
  return { kind: 'loan-standing', cloneId: c.id, standing: st.standing, clubs: st.clubs }
}

function loansQuery(_q: Asked<'loans'>, { world, user, ctx }: Ask): ViewOf['loans'] | QueryRejectedView {
  if (user === null) return { kind: 'loans', in: [], out: [] }
  const row = (c: Clone): LoanRowView => ({
    row: rowView(ctx, c), ownerId: c.loan!.ownerId, borrowerId: c.clubId!, share: c.loan!.share as LoanShare, partK: wagePartK(c, user), untilSeason: world.season,
  })
  return { kind: 'loans', in: loansIn(world, user).map(row), out: loansOut(world, user).map(row) }
}

function financesQuery(q: Asked<'finances'>, { world, user }: Ask): ViewOf['finances'] | QueryRejectedView {
  const clubId = q.clubId ?? user
  if (clubId === null) return reject('no-club')
  if (!isInt(clubId) || !world.clubs[clubId]) return reject('unknown-club')
  const club = world.clubs[clubId], l = club.finance.season
  const ledger = (x: Ledger): LedgerView => ({
    startK: x.startK, mediaEqualK: x.mediaEqualK, mediaPopularityK: x.mediaPopularityK, mediaMeritK: x.mediaMeritK, ticketsK: x.ticketsK, cupsK: x.cupsK ?? 0,
    sponsorK: x.sponsorK ?? 0, commercialK: x.commercialK ?? 0, runningK: x.runningK, wagesK: x.wagesK, feesInK: x.feesInK, feesOutK: x.feesOutK, releaseK: x.releaseK,
  })
  const record = world.history.seasons.find((r) => r.season === world.season - 1)
  const before = record?.finances.find((f) => f.clubId === clubId)
  return {
    kind: 'finances', clubId, season: world.season, budgetK: club.finance.budgetK, ledger: ledger(l),
    wageBillK: wageBillK(world, clubId), popularity: toStars(club.popularity), capacity: club.capacity, attendance: l.attendance, homeMatches: l.homeMatches,
    wageRoomK: clubId === user ? Math.round(wageRoomK(world, clubId)) : null,
    last: before ? {
      season: world.season - 1, budgetK: before.budgetK, popularity: toStars(before.popularity), ledger: ledger(before.ledger),
      attendance: before.ledger.attendance, homeMatches: before.ledger.homeMatches,
    } : null,
    // WM-239: the contract is a shown fact, as the shirt is
    sponsor: club.sponsor && club.sponsor.brand >= 0 ? { brand: club.sponsor.brand, feeK: club.sponsor.feeK, until: club.sponsor.until } : null,
    committedK: committedK(world, clubId),
  }
}

/** The queries of this file, by type. */
export const marketQueries = {
  market: marketQuery,
  negotiations: negotiationsQuery,
  transfers: transfersQuery,
  'loan-standing': loanStandingQuery,
  loans: loansQuery,
  finances: financesQuery,
} satisfies Partial<Answers>
