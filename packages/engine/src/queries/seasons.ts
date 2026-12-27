// The queries on the drafts, the season's end, the newspaper and the almanacs.
import { toStars } from '@football-reborn/contract'
import { ALMANAC_TEXT_MAX, coachAlmanacView, legendListView, legendPageView, retiredCloneView, retiredCoachView, worldAlmanacView } from '../almanac.ts'
import { WM15, WM16 } from '../constants.ts'
import { draftTurn, freeOfRole, roundRole } from '../draft.ts'
import { startPopularity } from '../finance.ts'
import { recordSeason } from '../history.ts'
import type { CloneId, ClubId, DnaId } from '../ids.ts'
import { youthTurn } from '../lifecycle.ts'
import { archivedIssue, archiveView, newspaperView } from '../news.ts'
import type { ViewOf } from '../queries.ts'
import { scorers, standings, tieOf } from '../standings.ts'
import { byName, nameById, rowView, type DraftView, type QueryRejectedView } from '../views.ts'
import { ROLES } from '../world.ts'
import { isInt, reject, type Answers, type Ask, type Asked } from './ask.ts'
import { divisionArg, positioned, scorerRows } from './results.ts'
import { clubClones, rowsByName } from './squad.ts'

function seasonSummaryQuery(q: Asked<'season-summary'>, { session, world, user, ctx }: Ask): ViewOf['season-summary'] | QueryRejectedView {
  if (world.phase.kind !== 'season-end' || world.phase.stage.name !== 'summary') return reject('wrong-phase')
  const division = divisionArg(world, q.division)
  if (division === null) return reject('unknown-division')
  const record = recordSeason(session), table = positioned(standings(world, Infinity, division))
  const userPosition = user === null ? null : table.find((r) => r.clubId === user)?.position ?? null
  // every clone tied on the most goals of the division (GQ-8), as the record keeps them for the user's
  const goals = scorers(world, division), best = goals[0]?.goals ?? 0
  // WM-104: the popularity the club entered the season with, from the season before's record, else as it entered the world
  const before = world.history.seasons.find((s) => s.season === record.season - 1)
  const stars = (p: number) => toStars(p)   // popularity is 0–255
  return {
    kind: 'season-summary', season: record.season, division, table, championId: table[0].clubId, userClubId: record.userClubId,
    userPosition,
    userTie: user !== null && userPosition !== null ? tieOf(world, user, Infinity, division) : null,
    topScorers: scorerRows(ctx, world, goals.filter((g) => best > 0 && g.goals === best)),
    cups: structuredClone(record.cups ?? []),
    clubs: table.map((r) => {
      const club = world.clubs[r.clubId as ClubId]
      const from = before?.finances.find((f) => f.clubId === r.clubId)?.popularity ?? startPopularity(club.heritage)
      return { clubId: r.clubId, meritK: club.finance.season.mediaMeritK, popularityShareK: club.finance.season.mediaPopularityK, popularityFrom: stars(from), popularityTo: stars(club.popularity) }
    }),
  }
}

function retirementsQuery(_q: Asked<'retirements'>, { world, ctx }: Ask): ViewOf['retirements'] | QueryRejectedView {
  const last = world.history.lastRollover
  return {
    kind: 'retirements', season: last?.season ?? null,
    rows: (last?.retired ?? []).map((r) => {
      // WM-148: the clubs, seasons and goals of the clone's record, each club once in the order it played there
      const seasons = world.history.retired[r.cloneId]?.seasons ?? []
      const clubs = [...new Set(seasons.flatMap((s) => (s.clubId === null ? [] : [s.clubId])))]
      return {
        cloneId: r.cloneId, name: nameById(ctx, r.cloneId), dnaId: r.dnaId, clubId: r.clubId, age: r.age, returnsSeason: r.returnsSeason,
        clubs, seasons: seasons.length, goals: seasons.reduce((n, s) => n + s.goals, 0),
      }
    })
      .sort((a, b) => (a.name && b.name ? byName(a.name, b.name) : a.cloneId - b.cloneId)),
  }
}

function youthDraftQuery(_q: Asked<'youth-draft'>, { world, ctx }: Ask): ViewOf['youth-draft'] | QueryRejectedView {
  if (world.phase.kind !== 'season-end' || world.phase.stage.name !== 'youth-draft') return reject('wrong-phase')
  const draft = world.phase.stage.draft, turn = youthTurn(world, draft)
  const order = new Map(ROLES.map((r, i) => [r, i]))
  const prospects = draft.prospects.map((id) => world.clones[id])
    .sort((a, b) => order.get(a.role)! - order.get(b.role)! || byName(a.name, b.name)).map((c) => rowView(ctx, c))   // VIS-009: role, then name
  return { kind: 'youth-draft', round: turn?.state.round ?? draft.round, pick: turn?.state.pick ?? draft.pick, onTheClock: turn?.clubId ?? null, prospects }
}

function historyQuery(_q: Asked<'history'>, { world, ctx }: Ask): ViewOf['history'] | QueryRejectedView {
  const seasons = world.history.seasons.map((s) => {
    const at = s.userClubId === null ? -1 : s.table.findIndex((r) => r.clubId === s.userClubId)
    return {
      season: s.season, userClubId: s.userClubId, userPosition: at < 0 ? null : at + 1, championId: s.table[0].clubId,
      topScorers: s.topScorers.map((t) => ({ cloneId: t.cloneId, name: nameById(ctx, t.cloneId), clubId: t.clubId, goals: t.goals })),
      cups: structuredClone(s.cups ?? []),
      champions: s.champions ? s.champions.map((clubId, division) => ({ division, clubId })) : [],
    }
  })
  return { kind: 'history', seasons }
}

function draftQuery(_q: Asked<'draft'>, { world, user, ctx }: Ask): ViewOf['draft'] | QueryRejectedView {
  if (world.phase.kind !== 'draft') return reject('wrong-phase')
  if (user === null) return reject('no-club')
  const state = world.phase.draft, turn = draftTurn(world, state)
  const round = Math.min(turn?.round ?? state.cursor.round, WM16.rounds.length - 1), role = turn?.role ?? roundRole(round)
  const own = clubClones(world, user).filter((c) => !c.contract?.academy)
  const quota = Object.fromEntries(ROLES.map((r) => [r, { have: own.filter((c) => c.role === r).length, need: WM15.quota[r] }])) as DraftView['quota']
  const order = new Map(ROLES.map((r, i) => [r, i]))
  const turns = state.order[round]?.length ?? 0
  const taken = state.picks?.[round] ?? []
  const picks = taken.map((cloneId, pick) => ({ pick, clubId: state.order[round][pick], cloneId, name: nameById(ctx, cloneId)! }))
  return {
    kind: 'draft', round, rounds: WM16.rounds.length, role, onTheClock: turn?.clubId ?? null, pick: turn?.state.cursor.turn ?? turns, turns, picks,
    candidates: rowsByName(ctx, freeOfRole(world, role).map((id) => world.clones[id])),
    quota,
    squad: own.sort((a, b) => order.get(a.role)! - order.get(b.role)! || byName(a.name, b.name)).map((c) => rowView(ctx, c)),
    pickedRows: taken.map((id) => rowView(ctx, world.clones[id])),
  }
}

function draftPicksQuery(_q: Asked<'draft-picks'>, { world, ctx }: Ask): ViewOf['draft-picks'] | QueryRejectedView {
  if (world.phase.kind !== 'draft') return reject('wrong-phase')
  const state = world.phase.draft
  const rounds = (state.picks ?? []).map((ids, round) => ids.map((cloneId, pick) => ({ pick, clubId: state.order[round][pick], cloneId, name: nameById(ctx, cloneId)! })))
  return { kind: 'draft-picks', rounds }
}

function newspaperQuery(_q: Asked<'newspaper'>, { session }: Ask): ViewOf['newspaper'] | QueryRejectedView {
  return newspaperView(session)
}

function newspaperArchiveQuery(_q: Asked<'newspaper-archive'>, { session }: Ask): ViewOf['newspaper-archive'] | QueryRejectedView {
  return archiveView(session)
}

function newspaperIssueQuery(q: Asked<'newspaper-issue'>, { session }: Ask): ViewOf['newspaper-issue'] | QueryRejectedView {
  if (!isInt(q.season) || typeof q.tag !== 'string') return reject('unknown-issue')
  const issue = archivedIssue(session, q.season, q.tag)
  return issue ? { kind: 'newspaper-issue', issue } : reject('unknown-issue')
}

/** the legends who played or who coached */
function legendsQuery(q: Asked<'legends'>, { session }: Ask): ViewOf['legends'] | QueryRejectedView {
  if (typeof q.text !== 'string' || q.text.length > ALMANAC_TEXT_MAX) return reject('invalid-filter')
  if (q.who !== 'players' && q.who !== 'coaches') return reject('invalid-filter')
  return legendListView(session.pack, q.text, q.who)
}

function worldAlmanacQuery(q: Asked<'world-almanac'>, { ctx }: Ask): ViewOf['world-almanac'] | QueryRejectedView {
  if (typeof q.text !== 'string' || q.text.length > ALMANAC_TEXT_MAX) return reject('invalid-filter')
  return worldAlmanacView(ctx, q.text)
}

function coachAlmanacQuery(q: Asked<'coach-almanac'>, { ctx }: Ask): ViewOf['coach-almanac'] | QueryRejectedView {
  if (typeof q.text !== 'string' || q.text.length > ALMANAC_TEXT_MAX) return reject('invalid-filter')
  return coachAlmanacView(ctx, q.text)
}

function legendQuery(q: Asked<'legend'>, { ctx }: Ask): ViewOf['legend'] | QueryRejectedView {
  const page = isInt(q.dnaId) ? legendPageView(ctx, q.dnaId as DnaId) : null
  return page ?? reject('unknown-legend')
}

function retiredCloneQuery(q: Asked<'retired-clone'>, { ctx }: Ask): ViewOf['retired-clone'] | QueryRejectedView {
  const record = isInt(q.cloneId) ? retiredCloneView(ctx, q.cloneId as CloneId) : null
  return record ?? reject('unknown-clone')
}

function retiredCoachQuery(q: Asked<'retired-coach'>, { ctx }: Ask): ViewOf['retired-coach'] | QueryRejectedView {
  const record = isInt(q.record) ? retiredCoachView(ctx, q.record as number) : null
  return record ?? reject('unknown-coach')
}

/** The queries of this file, by type. */
export const seasonsQueries = {
  'season-summary': seasonSummaryQuery,
  retirements: retirementsQuery,
  'youth-draft': youthDraftQuery,
  history: historyQuery,
  draft: draftQuery,
  'draft-picks': draftPicksQuery,
  newspaper: newspaperQuery,
  'newspaper-archive': newspaperArchiveQuery,
  'newspaper-issue': newspaperIssueQuery,
  legends: legendsQuery,
  'world-almanac': worldAlmanacQuery,
  'coach-almanac': coachAlmanacQuery,
  legend: legendQuery,
  'retired-clone': retiredCloneQuery,
  'retired-coach': retiredCoachQuery,
} satisfies Partial<Answers>
