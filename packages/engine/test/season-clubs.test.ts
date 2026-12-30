// A season split by club when a clone played league matches for more than one club: the seasonByClub sums, the row's
// `clubs`, the card view's split and the validator's check.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  assertViewShape, buildDerived, buildPackIndex, createCareer, divisionOf, freeCoaches, lendClone, matchdayLineups, movesOf,
  newsItem, pendingDecisions, publishNews, runQuery, validateWorld, encodeWorld,
  type CloneCardView, type CloneId, type ClubId, type Command, type Session, type TransferNews, type World,
} from '../src/index.ts'
import { endLoanNow } from '../src/loans.ts'
import { seasonByClub } from '../src/season-clubs.ts'
import { cardSeason } from '../src/views.ts'
import { copyOf, ok } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

/** Applies every pending decision, so the next phase command is accepted. */
function settleAll(s: Session): void {
  for (;;) {
    const d = pendingDecisions(s)[0]
    if (!d) return
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else if (d.kind === 'sale-order') ok(s, { type: 'choose-forced-sale', cloneId: d.cloneIds[0] })
    else if (d.kind === 'job-offer') ok(s, { type: 'accept-offer', offerId: d.offerId })
    else if (d.kind === 'youth-pick') ok(s, { type: 'auto-draft-youth' })
    else if (d.kind === 'draft-pick') ok(s, { type: 'auto-complete-draft' })
    else if (d.kind === 'choose-coach') {
      const id = freeCoaches(s.world, s.pack)[0]
      assert.ok(id !== undefined, 'a free coach to pick')
      ok(s, { type: 'choose-coach', coachId: id })
    } else assert.fail(`unexpected decision ${JSON.stringify(d)}`)
  }
}

/** The next phase command, with every decision answered first. */
function nextCommand(s: Session): Command {
  settleAll(s)
  const p = s.world.phase
  if (p.kind === 'draft') return { type: 'auto-complete-draft' }
  if (p.kind === 'matchday') return { type: 'play-matchday' }
  if (p.kind === 'cup-day') return { type: 'play-cup-day' }
  if (p.kind === 'summer-window' || p.kind === 'winter-window') return { type: 'advance-window-day' }
  if (p.kind === 'season-end' && p.stage.name === 'summary') return { type: 'continue' }
  if (p.kind === 'season-end' && p.stage.name === 'youth-draft') return { type: 'auto-draft-youth' }
  assert.fail(`unexpected phase ${JSON.stringify(p)}`)
}

function toMatchday(s: Session, matchday: number): void {
  for (let n = 0; n < 5000; n++) {
    const p = s.world.phase
    if (p.kind === 'matchday' && p.next === matchday) return
    ok(s, nextCommand(s))
  }
  assert.fail(`matchday ${matchday} not reached`)
}

function toSummary(s: Session): void {
  for (let n = 0; n < 5000; n++) {
    const p = s.world.phase
    if (p.kind === 'season-end' && p.stage.name === 'summary') return
    ok(s, nextCommand(s))
  }
  assert.fail('season summary not reached')
}

/** The card view of `cloneId`, checked against the view shapes. */
function cardOf(s: Session, cloneId: CloneId): CloneCardView {
  const view = runQuery(s, { type: 'clone', cloneId }) as CloneCardView
  assertViewShape(view)
  return view
}

/** The first user starter for whom an AI club's auto-lineup would start him, with that borrower; null when none. */
function loanPair(s: Session, user: ClubId, starters: readonly CloneId[]): { id: CloneId; borrower: ClubId } | null {
  const division = divisionOf(s.world, user)
  const ais = Object.keys(s.world.clubs).map(Number).filter((k) => k !== user) as ClubId[]
  for (const id of starters) {
    for (const borrower of ais) {
      const trial = copyOf(pack, s.world, { boardKeepsUser: true })
      lendClone(trial.world, trial.world.clones[id], borrower, 25)
      trial.derived = buildDerived(trial.world)
      const { play } = matchdayLineups(trial, division)
      if (play[borrower].starters.includes(id)) return { id, borrower }
    }
  }
  return null
}

function noMoveThisSeason(w: World, id: CloneId): boolean {
  return !movesOf(w, id).some((m) => m.season === w.season)
}

test('a season played for two clubs splits by club on the card and keeps its clubs on the row', () => {
  const s = createCareer(pack, { seed: 'season-clubs-1', userClubId: pack.league.clubIds[0], ...testUser(pack) }) as Session
  ok(s, { type: 'auto-complete-draft' })
  toMatchday(s, 1)
  const w = s.world, user = w.userClubId!
  const original = w.clubs[user].lineup
  assert.ok(original, 'the user holds an eleven')
  const starters = [...original.starters]

  // one matchday at his owner, the user's club
  ok(s, { type: 'play-matchday' })

  // lend him mid-season to an AI club whose auto-lineup starts him
  toMatchday(s, 2)
  const pair = loanPair(s, user, starters)
  assert.ok(pair, 'a user starter an AI club would start')
  const { id, borrower } = pair
  const c0 = w.clones[id]
  lendClone(w, c0, borrower, 25)
  const loanItem: TransferNews = { ...newsItem(w, 'loan', c0, user, borrower, c0.contract?.wageK ?? 0, 0), window: 'season', day: 2, feeK: 0, share: 25 }
  publishNews(w, [loanItem])
  s.derived = buildDerived(w)
  ok(s, { type: 'play-matchday' })
  const atBorrower = seasonByClub(w, new Set([id])).get(id)?.get(borrower)
  assert.ok(atBorrower && atBorrower.starts > 0, 'he started for the borrower')

  // return him mid-season and start him again at his owner
  toMatchday(s, 3)
  endLoanNow(w, w.clones[id], 'season', 3)
  s.derived = buildDerived(w)
  w.clubs[user].lineup = structuredClone(original)
  ok(s, { type: 'play-matchday' })

  const byClub = seasonByClub(w, new Set([id])).get(id)
  assert.ok(byClub, 'the sums equal his season stats')
  assert.ok((byClub.get(user)?.starts ?? 0) > 0 && (byClub.get(borrower)?.starts ?? 0) > 0, 'starts for both clubs')

  const card = cardOf(s, id)
  assert.deepEqual(card.season.clubs.map((c) => c.clubId), [user, borrower], 'present club first, then the borrower')
  assert.equal(card.season.clubs.reduce((n, c) => n + c.starts, 0), card.season.starts, 'the split sums to the season starts')
  assert.equal(card.season.clubs.reduce((n, c) => n + c.goals, 0), card.season.goals, 'the split sums to the season goals')
  assert.equal(card.season.clubs.reduce((n, c) => n + c.won + c.drawn + c.lost, 0), card.season.won + card.season.drawn + card.season.lost)

  // a clone who never moved has no split
  const other = starters.map((x) => w.clones[x]).find((x) => x.id !== id && noMoveThisSeason(w, x.id) && x.seasonStats.starts > 0)
  assert.ok(other, 'another starter who never moved')
  assert.deepEqual(cardOf(s, other.id).season.clubs, [])

  // the season's row keeps its clubs and the split's sums
  toSummary(s)
  const row = w.clones[id].seasons.find((r) => r.season === 1)
  assert.ok(row?.clubs?.length === 2, 'the row keeps both clubs')
  assert.deepEqual(row.clubs.map((c) => c.clubId), [row.clubId, borrower], 'the row present club first, then the borrower')
  assert.equal(row.clubs.reduce((n, c) => n + c.starts, 0), row.starts)
  assert.equal(row.clubs.reduce((n, c) => n + c.goals, 0), row.goals)
  assert.ok(row.clubs.every((c) => c.starts === 0 ? c.ratingTenths === undefined : typeof c.ratingTenths === 'number'))
  assert.deepEqual(validateWorld(encodeWorld(w)), [])

  const stayed = Object.values(w.clones).find((c) => c.seasons.at(-1)?.season === 1 && c.seasons.at(-1)!.starts > 0 && noMoveThisSeason(w, c.id))
  assert.ok(stayed, 'a living clone who never moved and played')
  assert.equal(stayed.seasons.at(-1)!.clubs, undefined, 'a clone who never moved has no clubs')

  // through the rollover the past row keeps its split, and an old row without clubs is valid and shows one row
  ok(s, { type: 'continue' })
  while (s.world.phase.kind === 'season-end') ok(s, { type: 'auto-draft-youth' })
  const past = cardOf(s, id).seasons.find((r) => r.season === 1)
  assert.ok(past?.clubs.length === 2, 'the card past row keeps its split')
  assert.deepEqual(past.clubs.map((c) => c.clubId), [user, borrower])
  assert.equal(past.clubs.reduce((n, c) => n + c.starts, 0), past.starts)

  const old = structuredClone(encodeWorld(w))
  const oldRow = old.clones[id].seasons.find((r) => r.season === 1)!
  delete oldRow.clubs
  assert.deepEqual(validateWorld(old), [], 'an old row without clubs is valid')
  assert.deepEqual(cardSeason(oldRow).clubs, [], 'an old row shows one row')
  oldRow.clubs = [{ clubId: user, starts: oldRow.starts - 1, goals: oldRow.goals }]
  assert.ok(validateWorld(old).some((e) => e.path.endsWith('.clubs')), 'clubs must sum to the row')
})
