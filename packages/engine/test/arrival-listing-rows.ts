// Rows of WM-95: an AI club never lists a clone who
// joined it this season, whatever WM-95's conditions, so the market shows no clone for sale that WM-99 forbids anyone to buy; at the
// rollover he is judged by those conditions as every other clone. The user may list a clone who joined his club this season,
// and a sale then moves him next summer. Run by arrival-listing.test.ts and by specs/adapters/market-arrivals.ts.
//
// WM-95's conditions are forced on a copy of the world at each point read: the club's budget below 0, under which it lists every
// non-starter and every starter aged 30 or more, and the clone aged 32. So the clone meets them whether he starts or not, and a
// clone of the same club who joined in an earlier season and meets them shows the conditions hold.
import assert from 'node:assert/strict'

import {
  ageOf, buildDerived, buildPackIndex, createCareer, enterSummary, isListed, marketDay, pendingDecisions, returnLoan, runQuery, schedule,
  type CloneCardView, type CloneId, type ClubId, type EngineEvent, type MatchResult, type Session, type TransferNews, type World,
} from '../src/index.ts'
import { WM39 } from '../src/constants.ts'
import { copyOf, ok, toNextSummer } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
/** Every bid waiting for the user as the seller turned down, so the window moves on. */
function declineBids(s: Session): void {
  for (const d of pendingDecisions(s)) {
    if (d.kind !== 'negotiation-reply') continue
    if (s.world.market?.negotiations.find((n) => n.id === d.negotiationId)?.sellerId === s.world.userClubId) ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
  }
}
const news = (events: readonly EngineEvent[]): TransferNews[] =>
  events.flatMap((e) => (e.type === 'transfer-news' ? [(e as Extract<EngineEvent, { type: 'transfer-news' }>).item] : []))

/** A copy of the session's world, with a session of its own. */
const copy = (s: Session): Session => copyOf(s.pack, s.world)

/** Club `k`'s budget below 0 and clones `ids` aged 32, on a copy: WM-95 lists each whether he starts or not, by its conditions alone. */
function forced(s: Session, k: ClubId, ids: readonly CloneId[]): Session {
  const c = copy(s), w = c.world
  w.clubs[k].finance.budgetK = -1
  for (const id of ids) w.clones[id].birthSeason = w.season - 32
  c.derived = buildDerived(w)
  return c
}
const listedOn = (s: Session, id: CloneId): boolean => isListed(s.world, s.derived, id, marketDay(s.world, s.derived))
const cardOf = (s: Session, id: CloneId) => runQuery(s, { type: 'clone', cloneId: id }) as CloneCardView

/** A clone of club `k` who joined it before this season (or was drafted there), of eligible age: WM-95's conditions list him. */
function settledAt(w: World, k: ClubId): CloneId {
  const c = Object.values(w.clones).filter((x) => x.clubId === k && x.joinedSeason !== w.season && ageOf(x, w.season) >= WM39.eligibleAge && !x.contract?.academy)
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(c, `club ${k} holds a clone who joined it before season ${w.season}`)
  return c.id
}

/** At one point of the season: under the forced conditions club `k` lists its settled clone and not `id`, whose card shows no
 * Listed and is marked for next season. */
function unlisted(s: Session, k: ClubId, id: CloneId, at: string): void {
  const w = s.world
  assert.equal(w.clones[id].clubId, k, `${at}: clone ${id} is still at club ${k}`)
  assert.equal(w.clones[id].joinedSeason, w.season, `${at}: clone ${id} joined club ${k} this season`)
  const other = settledAt(w, k), f = forced(s, k, [id, other])
  assert.ok(listedOn(f, other), `${at}: club ${k}, below 0, lists clone ${other}, aged 32, who joined it before this season`)
  assert.equal(listedOn(f, id), false, `${at}: club ${k} lists clone ${id}, who joined it this season`)
  const card = cardOf(f, id)
  assert.equal(card.row.listed, false, `${at}: clone ${id}'s card shows Listed`)
  assert.equal(card.talks?.bar, null, `${at}: clone ${id}'s card carries no bar`)
  assert.equal(card.talks?.nextSeason, true, `${at}: clone ${id}'s card is marked for next season`)
}

/** The summer window walked day by day, every bid for the user's clones turned down, to the first purchase an AI club completes. */
function firstAiPurchase(s: Session): { k: ClubId; id: CloneId } {
  const w = s.world
  while (w.phase.kind === 'summer-window') {
    declineBids(s)
    const bought = news(ok(s, { type: 'advance-window-day' })).find((n) => n.kind === 'purchase' && n.toClubId !== null && n.toClubId !== w.userClubId)
    if (bought && w.clones[bought.cloneId].clubId === bought.toClubId) return { k: bought.toClubId!, id: bought.cloneId }
  }
  throw new Error('no AI club completed a purchase in the summer window')
}
/** The summer window walked to its end, every bid for the user's clones turned down: matchday 1 next. An AI club may lend a
 * clone who joined it this season, so the fixture returns `restore.id` to `restore.k` the day he is lent. */
function toMatchday1(s: Session, restore?: { id: CloneId; k: ClubId }): void {
  while (s.world.phase.kind === 'summer-window') {
    declineBids(s)
    ok(s, { type: 'advance-window-day' })
    if (restore) {
      const c = s.world.clones[restore.id]
      if (c.loan && c.clubId !== restore.k) {
        const p = s.world.phase
        returnLoan(s.world, c, 'summer', p.kind === 'summer-window' ? p.day : 21, true)
        s.derived = buildDerived(s.world)
      }
    }
  }
  assert.equal(s.world.phase.kind, 'matchday')
}

const won = (index: number, home: boolean): MatchResult => ({
  fixture: index, homeGoals: home ? 1 : 0, awayGoals: home ? 0 : 1, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
  lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } }, substitutions: [], cards: [], added: [0, 0], shootout: false,
})
/** The season's league results set at once (the lower id wins), the season's summary entered: the last point of the season. */
function toSummary(s: Session): void {
  const w = s.world
  w.divisions.forEach((v, d) => {
    const place = new Map([...v.clubIds].sort((a, b) => a - b).map((k, i) => [k, i]))
    const st = w.seasonState.divisions[d]
    st.results = schedule(st.positions).map((f) => won(f.index, place.get(f.homeId)! < place.get(f.awayId)!))
  })
  w.phase = { kind: 'season-end', stage: { name: 'summary' } }
  enterSummary(s)
}

/** MKT-040's career: the first AI purchase of seed mkt-040's summer window, his contract run to season 3 so the rollover keeps him. */
let cached: { world: World; k: ClubId; id: CloneId; day: number } | null = null
function bought(): { s: Session; k: ClubId; id: CloneId; day: number } {
  if (!cached) {
    const s = career('mkt-040')
    const { k, id } = firstAiPurchase(s)
    s.world.clones[id].contract!.untilSeason = Math.max(s.world.clones[id].contract!.untilSeason, 3)
    cached = { world: structuredClone(s.world), k, id, day: (s.world.phase as { day: number }).day }
  }
  const w = structuredClone(cached.world)
  return { s: { pack, world: w, derived: buildDerived(w), journal: [], version: 0 }, k: cached.k, id: cached.id, day: cached.day }
}

/**
 * MKT-040: a clone an AI club buys in the summer window is on no list of its club for the rest of season 1, whatever WM-95's
 * conditions: on the day he joins, on matchday 1 and at the season's summary; his card shows no Listed and says he moved.
 */
export function mkt040(): void {
  const { s, k, id, day } = bought()
  unlisted(s, k, id, `summer-window day ${day}`)
  toMatchday1(s, { id, k })
  unlisted(s, k, id, 'matchday 1')
  toSummary(s)
  unlisted(s, k, id, 'the season\'s summary')
}

/** MKT-041: the same clone after the rollover, in season 2's summer window: WM-95's conditions list him as every other clone. */
export function mkt041(): void {
  const { s, k, id } = bought()
  toSummary(s)
  unlisted(s, k, id, 'the season\'s summary')
  toNextSummer(s)
  const w = s.world
  assert.equal(w.clones[id].clubId, k, `clone ${id} is still at club ${k} in season 2`)
  assert.notEqual(w.clones[id].joinedSeason, w.season, `clone ${id} joined club ${k} in season 1`)
  const f = forced(s, k, [id])
  assert.ok(listedOn(f, id), `season 2: club ${k}, below 0, lists clone ${id}, aged 32`)
  assert.equal(cardOf(f, id).row.listed, true, `season 2: clone ${id}'s card shows Listed`)
}

/**
 * MKT-042: the user's list takes a clone who joined his club this season too. Both cards allow the listing, the arrival's
 * alone with a talks mark whose nextSeason is true, and set-listed lists and unlists both; under the harness's AI rule for the
 * user's club (WM-114, userAi) the rule lists the settled clone and not the arrival.
 */
export function mkt042(): void {
  const s = career('mkt-042'), w = s.world, user = w.userClubId!
  const eligible = Object.values(w.clones).filter((x) => x.clubId === user && ageOf(x, w.season) >= WM39.eligibleAge && !x.contract?.academy)
    .sort((a, b) => a.id - b.id)
  const c = eligible[0], settled = eligible[1]
  c.joinedSeason = w.season   // a clone who joined the user's club this season
  assert.notEqual(settled.joinedSeason, w.season, `clone ${settled.id} was drafted before this season`)
  assert.deepEqual(cardOf(s, c.id).listing, { allowed: true, reason: null, nextSeason: true }, 'the arrival\'s List for sale applies, marked next season')
  assert.deepEqual(cardOf(s, settled.id).listing, { allowed: true, reason: null, nextSeason: false }, 'the drafted clone\'s List for sale applies')
  ok(s, { type: 'set-listed', cloneId: c.id, listed: true })
  assert.ok(listedOn(s, c.id), 'set-listed lists the arrival')
  assert.equal(cardOf(s, c.id).row.listed, true, 'his card shows Listed')
  ok(s, { type: 'set-listed', cloneId: c.id, listed: false })
  assert.equal(listedOn(s, c.id), false, 'set-listed unlists the arrival')
  ok(s, { type: 'set-listed', cloneId: settled.id, listed: true })
  assert.ok(listedOn(s, settled.id), 'set-listed lists the drafted clone')
  ok(s, { type: 'set-listed', cloneId: settled.id, listed: false })
  assert.equal(listedOn(s, settled.id), false, 'set-listed unlists the drafted clone')
  // the harness plays the user's club under the AI rule: below 0 and aged 32, the rule lists a clone who joined before this season,
  // not this one
  const other = settledAt(w, user), h = forced(s, user, [c.id, other])
  h.harness = { userAi: true }
  const day = () => marketDay(h.world, h.derived, true)
  assert.ok(isListed(h.world, h.derived, other, day()), 'under the harness the AI rule lists the user\'s club\'s settled clone')
  assert.equal(isListed(h.world, h.derived, c.id, day()), false, 'under the harness the AI rule lists a clone who joined this season')
}
