// Executes specs/lifecycle.tsv against packages/engine (season end: history, rollover, intake, the youth
// draft, discards, AI upkeep, shirt numbers and the clones' own records). Expected values are recomputed
// here from the WM tables and the keyed streams, never read back from the engine. Most rows start from a
// copy of a season-1 summary.
import { clubsChanged } from '../../packages/engine/src/club-index.ts'   // a fixture that moves clones by hand drops the club index
import assert from 'node:assert/strict'

import {
  FORMATION_IDS, NEUTRAL_TACTICS, WM14, WM15, WM33, WM36, WM37, WM38, WM39, WM41, WM79, WM108, WM125, WM147, WM195,
  aiUpkeep, applyCommand, areaOf, dueAt, autoLineup, buildDerived, buildPackIndex, careerWorld, demand, drawCoaches, drawIntakeDna, emergencySign, classicNumbers, createCareer, createWorld, draftScore, enterSummary,
  freeAgents, intake, isSuspended, nameOf, newSeasonState, managersOf, openSession, openingLineups, nextStep, pendingDecisions, pendingOf, playMatchday, recordSeason, retireProbability, rollover,
  runQuery, schedule, scorers, setClub, signClone, squadProblems, standings, startSeason, startYouthDraft, stream, wageRoomK, worldHash, youthOrder, FIRST_CUP, LEAGUE, WM34, WM179,
  type Clone, type CloneCardView, type CloneId, type ClubId, type Command, type DnaId, type EngineEvent, type MatchResult, type PackIndex, type Rejection, type Role, type RuntimePack,
  type SeasonRow, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { returnLoan } from '../../packages/engine/src/loans.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { almanacClubs, official } from './draft.ts'

const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const COOLDOWN = 3                   // WM-40: seasons a DNA cools down
const MD = WM34.matchdays
const CLUBS = synthetic.league.clubIds
const ROLES: Role[] = ['P', 'D', 'M', 'F']

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
function rejected(s: Session, cmd: Command, code: Rejection['code']): void {
  const before = { hash: worldHash(s.world), journal: s.journal.length, version: s.version }
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `${cmd.type} was accepted, expected ${code}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual({ hash: worldHash(s.world), journal: s.journal.length, version: s.version }, before, `${cmd.type} changed the session`)
}

// Season 1 played through the API to its summary, cached per seed; each call returns a fresh copy.
const summaries = new Map<string, { world: World; journal: Command[] }>()
function atSummary(seed: string, club = CLUBS[0]): Session {
  const key = `${seed}:${club}`
  if (!summaries.has(key)) {
    const s = createCareer(synthetic, { seed, userClubId: club, ...testUser(synthetic) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    toSeasonEnd(s)   // AI clubs bid for the user's clones from season 1's summer window
    assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
    summaries.set(key, { world: s.world, journal: s.journal })
  }
  const { world, journal } = structuredClone(summaries.get(key)!)
  return { pack: synthetic, world, derived: buildDerived(world), journal, version: journal.length }
}

// Plays to the season's end through nextStep, the user walking away from every AI club's bid for one of its clones. WM-134, WM-135, WM-285: a sacked user takes the first job offer, as the e2e suite's
// takeJobOffer does.
function toSeasonEnd(s: Session): void {
  for (;;) {
    const step = nextStep(s, 'season-end')
    if (!('stop' in step)) { ok(s, step); continue }
    if (step.stop !== 'decision') return
    const decisions = pendingDecisions(s)
    const bid = decisions.find((d) => d.kind === 'negotiation-reply')
    if (bid?.kind === 'negotiation-reply') { ok(s, { type: 'walk-away', negotiationId: bid.negotiationId }); continue }
    const offer = decisions.find((d) => d.kind === 'job-offer')
    if (offer?.kind === 'job-offer') { ok(s, { type: 'accept-offer', offerId: offer.offerId }); continue }
    return
  }
}

const ageIn = (w: World, c: Clone) => w.season - c.birthSeason
const of = (w: World, club: ClubId) => Object.values(w.clones).filter((c) => c.clubId === club)
const eligible = (w: World, club: ClubId) => of(w, club).filter((c) => ageIn(w, c) >= WM39.eligibleAge)
const livingDna = (w: World) => Object.values(w.clones).map((c) => c.dnaId)

// The youth draft through the API, the user's picks by the AI rule; the events of every command.
// WM-134: with no club (sacked at the review) the draft has no user turn, so `continue` runs it to its end and the loop stops at the summer window.
function finishYouthDraft(s: Session): EngineEvent[] {
  const events: EngineEvent[] = []
  while (s.world.phase.kind === 'season-end') events.push(...ok(s, { type: s.world.phase.stage.name === 'summary' ? 'continue' : 'auto-draft-youth' }))
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return events
}
// Gives `club` an academy of 6 clones after the rollover: free agents re-aged to 15 next season.
function fillAcademy(s: Session, club: ClubId): void {
  const w = s.world
  const next = w.season + 1
  const have = of(w, club).filter((c) => next - c.birthSeason <= WM39.to).length
  const extra = freeAgents(w).sort((a, b) => a.id - b.id).slice(0, WM39.max - have)
  for (const c of extra) { c.clubId = club; c.birthSeason = next - WM39.to }
  clubsChanged(w)
  s.derived = buildDerived(w)
}
// Upkeep fixture: the first AI club keeps only 2 eligible defenders, the second receives 10 free agents.
function upkeepFixture(s: Session): { short: ClubId; long: ClubId } {
  const w = s.world
  const [short, long] = CLUBS.filter((k) => k !== w.userClubId)
  // the loans of the two clubs end first, so no clone goes back or comes back at the rollover, before the upkeep
  for (const c of Object.values(w.clones)) {
    if (c.loan && [c.clubId, c.loan.ownerId].some((k) => k === short || k === long)) returnLoan(w, c, 'winter', 1, true)
  }
  for (const c of eligible(w, short).filter((c) => c.role === 'D').sort((a, b) => a.id - b.id).slice(2)) c.clubId = null
  // 10 free agents, so the long club passes WM-41's maximum by the margin 8 gave it at 30. None whose signing another
  // club agreed on a matchday (a pending signing, WM-245), and more, in the same order, while the long club would hold fewer than
  // WM-41's maximum + 2 eligible clones once its pending moves are made (the AI's matchday signings change the careers' squads)
  const moves = (w.pendingTransfers ?? []).reduce((t, p) => t + (p.buyerId === long ? 1 : 0) - (p.sellerId === long ? 1 : 0), 0)
  let added = 0
  for (const c of freeAgents(w).filter((c) => ageIn(w, c) <= 28 && !pendingOf(w, c.id)).sort((a, b) => a.id - b.id)) {
    if (added >= 10 && eligible(w, long).length + moves >= WM41.max + 2) break
    c.clubId = long
    added++
  }
  clubsChanged(w)
  return { short, long }
}
// WM-147: the first free number of the position's row in `worn`, else the lowest free from WM147.rest.
function roleNumberIn(worn: ReadonlySet<number | null>, position: Clone['mainPosition']): number {
  const row = (WM147.classic as Partial<Record<Clone['mainPosition'], readonly number[]>>)[position] ?? []
  const n = row.find((x) => !worn.has(x))
  if (n !== undefined) return n
  let m: number = WM147.rest
  while (worn.has(m)) m++
  return m
}
// WM-147: after the first assignment, a clone takes a number of his role.
function roleNumber(w: World, club: ClubId, clone: Clone): number {
  return roleNumberIn(new Set(of(w, club).filter((c) => c.id !== clone.id).map((c) => c.shirt)), clone.mainPosition)
}
const shirts = (w: World) => new Map(Object.values(w.clones).map((c) => [c.id, c.shirt]))
// Two leagues of two divisions (runtime-design §19.1) on a synthetic pack four times the default, so that four worlds leave
// DNA for two intakes of 80: the createWorld world of `${seed}-a`…`-d` becomes division i, its clubs renumbered + 100 × i and
// its clone ids after the earlier worlds'; league l holds divisions 2l (Liga Prima) and 2l + 1 (Liga Secunda), and its
// season-1 rank is each world's heritage place, + 20 in a Liga Secunda. Two worlds may clone one DNA, which WM-14 forbids in
// a career; the rows below read only the DNA each prospect avoids. The pack holds four times the default coaches (240), as its
// clones are four times the default's, and the merged world's coaches are the 100 New Career would draw for its 80 clubs.
// The pack also holds, for WM-128's entries, 30 clubs of Mare Nostrum (ITA) and 30 of Oceanus (ENG) outside the world, ids
// from 1001 and 1101, every tenth with no legend (heritage 0).
function withAreaClubs(pack: RuntimePack): RuntimePack {
  const extra = ['ITA', 'ENG'].flatMap((country, a) => Array.from({ length: 30 }, (_, i) => ({
    id: 1001 + 100 * a + i, name: `Areum ${a}-${i}`, shortName: `A${a}${i}`, latinCity: 'Areum', country, primaryColour: 'white',
    secondaryColour: 'black', crestPartition: 'plain', crestCharge: 'aquila', originals: [], heritage: i % 10 === 0 ? 0 : 1 + ((7 * i) % 9),
  })))
  return { ...pack, fictionalClubs: [...pack.fictionalClubs, ...extra] }
}
const LARGE = buildPackIndex(withAreaClubs(syntheticRuntimePack({ perRole: { P: 560, D: 1440, M: 1440, F: 1040 }, coaches: 240 })), 'synthetic-large')
const moved = (i: number, k: ClubId) => (k + 100 * i) as ClubId
const MOVES = 3
const EXITS = 3
export function twoLeagues(seed: string, user: { division: number; place: number }): Session {
  const worlds = ['a', 'b', 'c', 'd'].map((x) => createWorld(LARGE, { seed: `${seed}-${x}`, userClubId: CLUBS[0] }))
  const w = worlds[0]
  worlds.forEach((b, i) => {
    if (i === 0) return
    const shift = w.nextCloneId
    for (const c of Object.values(b.clones)) {
      const id = (c.id + shift) as CloneId
      w.clones[id] = { ...c, id, clubId: c.clubId && moved(i, c.clubId) }
    }
    for (const k of CLUBS) w.clubs[moved(i, k)] = { ...b.clubs[k], id: moved(i, k) }
    w.nextCloneId += b.nextCloneId
  })
  clubsChanged(w)
  worlds.forEach((b, i) => { for (const k of CLUBS) w.rank[moved(i, k)] = b.rank[k] + (i % 2) * CLUBS.length })
  w.divisions = worlds.map((_, i) => ({ clubIds: CLUBS.map((k) => moved(i, k)).sort((x, y) => x - y) }))
  w.leagues = [0, 1].map((l) => ({ clubIds: [...w.divisions[2 * l].clubIds, ...w.divisions[2 * l + 1].clubIds] }))
  w.seasonState = newSeasonState(w.seed, w.season, w.divisions.map((v) => v.clubIds))
  w.userClubId = moved(user.division, CLUBS[user.place])
  // WM-222, WM-224, WM-285: the merged world's coaches are those New Career would draw for its 80 clubs (100, one at
  // every AI club, the rest free), so no bench is left empty for the sacked user to be offered
  w.coaches = {}
  w.nextCoachId = 1
  drawCoaches(LARGE, w)
  return openSession(LARGE, w)
}
const won = (index: number, home: boolean): MatchResult => ({
  fixture: index, homeGoals: home ? 1 : 0, awayGoals: home ? 0 : 1, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
  lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } }, substitutions: [], cards: [], added: [0, 0], shootout: false,
})
// Season 1 to its summary with each division's final table set by hand: its clubs shuffled by stream(seed, 'lif-table',
// division), each beating every club below it 1–0 home and away, except that the club at place a loses both matches to the
// one at a + 3. Places a and a + 1, and a + 2 and a + 3, are then level on points, goal difference and goals scored, and
// head-to-head orders them as the shuffle (WM-35): a = 16 in a Liga Prima, 2 in a Liga Secunda. Returns the tables.
export function setTables(s: Session): ClubId[][] {
  const w = s.world
  const tables = w.divisions.map((v, d) => {
    const order = [...v.clubIds]
    stream(w.seed, 'lif-table', d).shuffle(order)
    const place = new Map(order.map((k, i) => [k, i]))
    const a = d % 2 === 0 ? 16 : 2
    const beats = (x: ClubId, y: ClubId) => {
      const i = place.get(x)!, j = place.get(y)!
      return i === a && j === a + 3 ? false : j === a && i === a + 3 ? true : i < j
    }
    const st = w.seasonState.divisions[d]
    st.results = schedule(st.positions).map((f) => won(f.index, beats(f.homeId, f.awayId)))
    return order
  })
  w.phase = { kind: 'season-end', stage: { name: 'summary' } }
  enterSummary(s)
  return tables
}
// The LIF-023 world of seeds `${seed}-a`…`-d` at its season-1 summary, the user's club finishing 19th of league 1's Liga
// Secunda, a leaving place (WM-128): the next continue sacks the user (WM-134). Returns the session, the tables and the club.
export function sackingCareer(seed: string): { s: Session; tables: ClubId[][]; club: ClubId } {
  // The user's club is chosen before the coach draw so that the draw leaves it out
  const shuffled = CLUBS.map((k) => moved(3, k)).sort((x, y) => x - y)
  stream(`${seed}-a`, 'lif-table', 3).shuffle(shuffled)
  const club = shuffled[18]
  const s = twoLeagues(seed, { division: 3, place: CLUBS.indexOf((club - 300) as ClubId) })
  const tables = setTables(s)
  assert.equal(tables[3][18], club, "the user's club finishes 19th of league 1's Liga Secunda")
  return { s, tables, club }
}
// A league's ranking: its Liga Prima's table, then its Liga Secunda's (WM-127).
const rankingOf = (tables: ClubId[][], l: number) => [...tables[2 * l], ...tables[2 * l + 1]]

const prospectsOf = (s: Session) => {
  const p = s.world.phase
  assert.ok(p.kind === 'season-end' && p.stage.name === 'youth-draft')
  return p.stage.draft
}
// WM-128's leaving clubs of each league: its Liga Secunda's 18th–20th in table order, the user's club among them (WM-134).
const leavingOf = (w: World, tables: ClubId[][]) => w.leagues.map((_, l) => tables[2 * l + 1].slice(-EXITS))
// WM-128's entries recomputed from the rule, on the world before the rollover into `season`: league by league from one
// stream(seed, 'entries', season), the pack's clubs with a legend of the league's area in ascending id, less the clubs of the world
// and the leaving ones, drawn by heritage without replacement; the k-th drawn takes the k-th leaving place.
function entriesOf(pack: PackIndex, w: World, leaving: readonly ClubId[][], season: number): ClubId[][] {
  const rng = stream(w.seed, 'entries', season)
  return leaving.map((out, l) => {
    const cands = [...pack.pack.fictionalClubs].sort((a, b) => a.id - b.id)
      .filter((c) => c.heritage > 0 && areaOf(c.country) === l && !(c.id in w.clubs) && !out.includes(c.id as ClubId))
    const weight = cands.map((c) => c.heritage)
    let total = weight.reduce((t, x) => t + x, 0)
    return out.map(() => {
      let u = rng.next() * total, i = 0
      while (weight[i] === 0 || u >= weight[i]) u -= weight[i++]
      total -= weight[i]
      weight[i] = 0
      return cands[i].id as ClubId
    })
  })
}
// A league ranking with each leaving club replaced by the entering club that takes its place.
const replaced = (ranking: readonly ClubId[], out: readonly ClubId[], entering: readonly ClubId[]) =>
  ranking.map((k) => (out.includes(k) ? entering[out.indexOf(k)] : k))
const ascending = (ks: readonly ClubId[]) => [...ks].sort((x, y) => x - y)
const divisionOf = (w: World, k: ClubId) => w.divisions.findIndex((v) => v.clubIds.includes(k))
// Division d's results of matchday md, and the clones that played in one: its two elevens and those who came on.
const resultsAt = (w: World, md: number, d: number): MatchResult[] =>
  schedule(w.seasonState.divisions[d].positions).filter((f) => f.matchday === md).map((f) => w.seasonState.divisions[d].results[f.index]!)
const played = (r: MatchResult): CloneId[] => [...r.lineups.home.starters, ...r.lineups.away.starters, ...r.substitutions.map((x) => x.inId)]
const clubResult = (w: World, md: number, k: ClubId) =>
  resultsAt(w, md, divisionOf(w, k)).find((r) => [r.lineups.home.starters, r.lineups.away.starters].some((xs) => w.clones[xs[0]]?.clubId === k))!
const roleCount = (cs: readonly Clone[]) => Object.fromEntries(ROLES.map((r) => [r, cs.filter((c) => c.role === r).length]))

export const rows: RowExecutors = {
  'LIF-001'() {
    const s = atSummary('lif-001')
    const w = s.world
    const before = new Map(Object.values(w.clones).map((c) => [c.id, structuredClone({ ...c, potential: undefined })]))
    const current = new Map([...s.derived.clones].map(([id, d]) => [id, Array.from(d.current)]))
    const freeBefore = new Set(freeAgents(w).map((c) => c.id))
    rollover(s)
    assert.equal(w.season, 2)
    let survivors = 0
    for (const [id, old] of before) {
      const c = w.clones[id]
      if (!c) continue
      survivors++
      assert.deepEqual(c.seasonStats, { starts: 0, goals: 0, ratingHalves: 0, won: 0, drawn: 0, lost: 0 }, `clone ${id} stats`)
      assert.equal(c.condition, WM79.max)
      assert.deepEqual(c.lastSeason, { starts: old.seasonStats.starts, ratingHalves: old.seasonStats.ratingHalves })
      assert.equal(c.injuredFor, Math.max(0, old.injuredFor - WM33.summer))
      assert.deepEqual(Array.from(s.derived.clones.get(id)!.current), current.get(id), `clone ${id} current values (WM-123)`)
      if (freeBefore.has(id)) assert.equal(c.freeSeasons, old.freeSeasons + 1)
    }
    const retired = [...before.keys()].filter((id) => !w.clones[id])
    assert.ok(retired.length > 0 && survivors > 0)
    for (const id of retired) assert.equal(w.bank.cooldownUntil[before.get(id)!.dnaId], 1 + COOLDOWN)
    assert.ok(Object.values(w.bank.cooldownUntil).every((until) => until > w.season))
    const cooling = new Set(Object.keys(w.bank.cooldownUntil).map(Number))
    const living = new Set(livingDna(w))
    for (const id of intake(s)) {
      const dna = w.clones[id].dnaId
      assert.ok(!cooling.has(dna) && !living.has(dna), `prospect ${id} drew DNA ${dna}`)
    }
  },

  'LIF-002'() {
    const close = (a: number, b: number, msg: string) => assert.ok(Math.abs(a - b) < 1e-12, `${msg}: ${a} against ${b}`)
    const tables = { D: WM36.outfieldPct as Record<number, number>, P: WM36.goalkeeperPct as Record<number, number> }
    for (const role of ['D', 'P'] as const) {
      const table = tables[role], last = Math.max(...Object.keys(table).map(Number))
      const at = (a: number) => (a < 30 ? 0 : table[Math.min(a, last)]) / 100
      for (let age = 14; age <= 60; age++) {
        close(retireProbability(age, role), age < 30 ? 0 : at(age), `${role} ${age}`)
        for (const shift of [-3, -1.85, 0.65, 3]) {
          const x = age - shift, lo = Math.floor(x), fr = x - lo
          close(retireProbability(age, role, shift), age < 30 ? 0 : at(lo) * (1 - fr) + at(lo + 1) * fr, `${role} ${age} shift ${shift}`)
        }
      }
    }
    close(retireProbability(29, 'F', -3), 0, 'nobody at 29')
    close(retireProbability(30, 'F', -3), 0.085, 'outfield 30 at −3 reads 33')
    close(retireProbability(36, 'M', 0.5), 0.2, 'outfield 36 at +0.5 halfway between 35 and 36')
    close(retireProbability(30, 'F', 0.65), 0.0035, 'outfield 30 at +0.65 reads 29.35, between 0 at 29 and 1% at 30')
    close(retireProbability(55, 'D', 0), 0.95, 'outfield past 48')
    close(retireProbability(37, 'P', 0), 0.11, 'goalkeeper 37')
    close(retireProbability(60, 'P', 3), 0.95, 'goalkeeper past 51')
    const s = atSummary('lif-002')
    const w = s.world
    const young = freeAgents(w).find((c) => ageIn(w, c) <= 25)!
    young.freeSeasons = WM36.freeAgentSeasons
    const old = Object.values(w.clones).filter((c) => ageIn(w, c) + 1 >= 30)
    old.forEach((c, i) => { c.longevityShift = [-3, -1, 0.65, 3][i % 4] })
    const expected = Object.values(w.clones).filter((c) => {
      const age = ageIn(w, c) + 1
      const draw = stream(w.seed, 'retire', 1, c.id).next()
      return draw < retireProbability(age, c.role, c.longevityShift) || (c.clubId === null && c.freeSeasons >= WM36.freeAgentSeasons)
    }).map((c) => c.id).sort((a, b) => a - b)
    const ids = Object.values(w.clones).map((c) => c.id)
    rollover(s)
    assert.deepEqual(ids.filter((id) => !w.clones[id]), expected)
    assert.ok(expected.includes(young.id))
  },

  'LIF-003'() {
    const s = atSummary('lif-003')
    const w = s.world
    const free = synthetic.dnaIdsByRole.M.filter((id) => !livingDna(w).includes(id as DnaId))
    const [back, stays] = [free[0], free[1]] as DnaId[]
    w.bank.cooldownUntil[back] = 2
    w.bank.cooldownUntil[stays] = 3
    const ids = Object.values(w.clones).map((c) => [c.id, c.dnaId] as const)
    rollover(s)
    assert.ok(!(back in w.bank.cooldownUntil))
    assert.equal(w.bank.cooldownUntil[stays], 3)
    for (const [id, dna] of ids) if (!w.clones[id]) assert.equal(w.bank.cooldownUntil[dna], 1 + COOLDOWN)
    const c = atSummary('lif-003')
    for (let season = 2; season <= 4; season++) {
      finishYouthDraft(c)
      if (c.world.userClubId !== null) aiUpkeep(c, c.world.userClubId)   // the user's club keeps WM-42's upkeep, as the harness does (WM-114)
      const dna = livingDna(c.world)
      assert.equal(new Set(dna).size, dna.length, `season ${season}: a DNA has two living clones`)
      assert.ok(dna.every((d) => !(d in c.world.bank.cooldownUntil)), `season ${season}: a living DNA is cooling`)
      if (season < 4) toSeasonEnd(c)
    }
  },

  'LIF-004'() {
    const s = atSummary('lif-004')
    rollover(s)
    const w = s.world
    const first = w.nextCloneId
    const cooling = new Set(Object.keys(w.bank.cooldownUntil).map(Number))
    const living = new Set(livingDna(w))
    const ids = intake(s)
    assert.equal(ids.length, WM37.perSeason)
    assert.deepEqual(ids, Array.from({ length: WM37.perSeason }, (_, k) => first + k))
    for (const role of ROLES) assert.equal(ids.filter((id) => w.clones[id].role === role).length, WM37.split[role], role)
    for (const id of ids) {
      const c = w.clones[id]
      assert.equal(ageIn(w, c), WM37.age)
      assert.equal(c.clubId, null)
      assert.ok(!cooling.has(c.dnaId) && !living.has(c.dnaId))
    }
  },

  'LIF-005'() {
    for (const full of [false, true]) {
      const s = atSummary('lif-005')
      const table = standings(s.world).map((r) => r.clubId)
      const order = [...table].reverse()
      const passer = order[3]
      if (full) fillAcademy(s, passer)
      const events = finishYouthDraft(s).filter((e) => e.type === 'youth-drafted')
      const expectedClubs = Array.from({ length: WM38.rounds }, () => order.filter((k) => !full || k !== passer)).flat()
      assert.deepEqual(events.map((e) => e.clubId), expectedClubs, full ? 'with a full academy' : 'order')
      const w = s.world
      const pool = Object.values(w.clones).filter((c) => ageIn(w, c) === WM37.age).map((c) => c.id)
      let left = [...pool].sort((a, b) => a - b)
      for (const e of events) {
        if (e.clubId !== w.userClubId) {
          const best = left.reduce((a, b) => (draftScore(w, s.derived, b) > draftScore(w, s.derived, a) ? b : a))
          assert.equal(e.cloneId, best, `pick of club ${e.clubId}`)
        }
        left = left.filter((id) => id !== e.cloneId)
      }
    }
  },

  'LIF-006'() {
    // the board keeps the user (boardKeepsUser), so no sacking ends the walk
    const s = atSummary('lif-006', CLUBS[19])
    ok(s, { type: 'continue' })
    assert.deepEqual(pendingDecisions(s).map((d) => d.kind), ['youth-pick'])
    assert.deepEqual(nextStep(s, 'season-end'), { stop: 'decision' })
    const draft = prospectsOf(s)
    const squadClone = eligible(s.world, CLUBS[19])[0].id
    const drafted = Object.values(s.world.clones).find((c) => ageIn(s.world, c) === WM37.age && c.clubId !== null)
    rejected(s, { type: 'draft-youth', cloneId: squadClone }, 'not-a-prospect')
    rejected(s, { type: 'draft-youth', cloneId: 999999 as CloneId }, 'not-a-prospect')
    if (drafted) rejected(s, { type: 'draft-youth', cloneId: drafted.id }, 'not-a-prospect')
    const pick = draft.prospects[draft.prospects.length - 1]
    const events = ok(s, { type: 'draft-youth', cloneId: pick })
    assert.equal(s.world.clones[pick].clubId, CLUBS[19])
    const youth = events.filter((e) => e.type === 'youth-drafted')
    assert.equal(youth[0].cloneId, pick)
    assert.ok(youth.length > 1, 'the AI picks continue after the user pick')
  },

  'LIF-007'() {
    const s = atSummary('lif-007')
    const w = s.world
    const club = CLUBS[5]
    const cohort15 = of(w, club).filter((c) => ageIn(w, c) === WM39.to).map((c) => c.id)
    const cohort14 = of(w, club).filter((c) => ageIn(w, c) === WM39.from).map((c) => c.id)
    assert.ok(cohort15.length > 0 && cohort14.length > 0)
    finishYouthDraft(s)
    const now = eligible(w, club).map((c) => c.id)
    for (const id of cohort15) if (w.clones[id]) assert.ok(now.includes(id), `clone ${id} eligible at 16`)
    for (const id of cohort14) if (w.clones[id]) assert.ok(!now.includes(id), `clone ${id} still in the academy at 15`)
    for (const c of of(w, club)) c.injuredFor = 0
    const lineup = autoLineup(w, s.derived, club, { offence: 1, resistance: 1 }, { rotation: true })
    for (const id of lineup.starters) assert.ok(ageIn(w, w.clones[id]) >= WM39.eligibleAge, `academy clone ${id} in the lineup`)
  },

  'LIF-008'() {
    const s = atSummary('lif-008-b')
    const w = s.world
    const { short, long } = upkeepFixture(s)
    const freeBefore = new Set(freeAgents(w).filter((c) => c.role === 'D' && !pendingOf(w, c.id)).map((c) => c.id))
    const keptBefore = new Set(eligible(w, long).map((c) => c.id))
    const news = finishYouthDraft(s).flatMap((e) => (e.type === 'transfer-news' ? [e.item] : []))
    const expired = new Set(news.filter((i) => i.kind === 'expiry').map((i) => i.cloneId))
    // a clone sold before the window, who moves as it opens (WM-245), is no release either
    // a borrowed clone's return to his owner at the rollover (WM-270) is no release either
    const sold = new Set(news.filter((i) => i.kind === 'purchase').map((i) => i.cloneId))
    const returned = new Set(news.filter((i) => i.kind === 'loan-return').map((i) => i.cloneId))
    // nor is a clone who leaves at the rollover on a pre-contract with another club (WM-253)
    const free = new Set(news.filter((i) => i.kind === 'free-agent' && i.fromClubId === long).map((i) => i.cloneId))
    for (const k of CLUBS.filter((k) => k !== w.userClubId)) assert.deepEqual(squadProblems(w, k), [], `club ${k}`)
    const signed = eligible(w, short).filter((c) => c.role === 'D' && c.joinedSeason === 2)
    assert.ok(signed.length > 0)
    // WM-42: the short club signs the highest draftScore free defender whose demand × 38 fits its WM-108 wage room, else the lowest demand.
    // Only defenders free before the rollover were candidates; another club's upkeep may release a better one later in the rollover.
    const stillFree = freeAgents(w).filter((c) => c.role === 'D' && freeBefore.has(c.id))
    const room = wageRoomK(w, short)
    const fits = stillFree.filter((f) => MD * demand(w, s.derived, f.id).wageK <= room)
    assert.ok(fits.length > 0, 'free defenders left whose demand fits the wage room')
    for (const c of signed) for (const f of fits) {
      const sc = draftScore(w, s.derived, c.id), sf = draftScore(w, s.derived, f.id)
      assert.ok(sc > sf || (sc === sf && c.id < f.id), `signed ${c.id} (${sc}) below free ${f.id} (${sf}) whose demand fits the wage room`)
    }
    const kept = eligible(w, long)
    assert.equal(kept.length, WM41.max)
    const released = [...keptBefore].filter((id) => w.clones[id] && !expired.has(id) && !sold.has(id) && !returned.has(id) && !free.has(id) && w.clones[id].clubId !== long && ageIn(w, w.clones[id]) >= WM39.eligibleAge)
    assert.ok(released.length > 0)
    for (const r of released) {
      for (const c of kept) {
        if (draftScore(w, s.derived, c.id) < draftScore(w, s.derived, r)) {
          assert.equal(kept.filter((x) => x.role === c.role).length, WM41.roleMin[c.role], `kept ${c.id} below released ${r}`)
        }
      }
    }
  },

  'LIF-009'() {
    const s = atSummary('lif-009')
    const w = s.world
    const user = w.userClubId!
    for (const c of eligible(w, user).sort((a, b) => b.id - a.id).slice(0, 6)) c.clubId = null
    clubsChanged(w)
    const left = eligible(w, user).map((c) => c.id)
    const comingOfAge = of(w, user).filter((c) => ageIn(w, c) + 1 === WM39.eligibleAge).map((c) => c.id)
    finishYouthDraft(s)
    const expected = [...left, ...comingOfAge].filter((id) => w.clones[id]).sort((a, b) => a - b)
    assert.deepEqual(eligible(w, user).map((c) => c.id).sort((a, b) => a - b), expected)
    assert.ok(squadProblems(w, user).length > 0)
  },

  'LIF-010'() {
    const s = atSummary('lif-010')
    const w = s.world
    assert.equal(w.history.seasons.length, 1)
    const rec = w.history.seasons[0]
    assert.equal(rec.season, 1)
    assert.equal(rec.userClubId, w.userClubId)
    assert.deepEqual(rec.table, standings(w).map((r) => ({ clubId: r.clubId, points: r.points, goalDifference: r.goalsFor - r.goalsAgainst, goalsFor: r.goalsFor })))
    const top = scorers(w)
    const best = top[0].goals
    assert.deepEqual(rec.topScorers.map((t) => t.cloneId), top.filter((t) => t.goals === best).map((t) => t.cloneId))
    for (const t of rec.topScorers) assert.deepEqual(t, { cloneId: t.cloneId, dnaId: w.clones[t.cloneId].dnaId, clubId: w.clones[t.cloneId].clubId, goals: best })
    const second = top.find((t) => t.goals < best)!
    const result = w.seasonState.divisions[0].results.find((r) => r!.lineups.home.starters.includes(second.cloneId) || r!.lineups.away.starters.includes(second.cloneId))!
    const side = result.lineups.home.starters.includes(second.cloneId) ? 'home' : 'away'
    for (let n = second.goals; n < best; n++) result.scorers.push({ side, cloneId: second.cloneId })
    const tied = recordSeason(s)
    const expected = [...top.filter((t) => t.goals === best).map((t) => t.cloneId), second.cloneId].sort((a, b) => a - b)
    assert.deepEqual(tied.topScorers.map((t) => t.cloneId), expected)
  },

  'LIF-011'() {
    const s = atSummary('lif-011')
    const passer = [...standings(s.world).map((r) => r.clubId)].reverse().find((k) => k !== s.world.userClubId)!
    fillAcademy(s, passer)
    ok(s, { type: 'continue' })
    const w = s.world
    const intakeIds = Object.values(w.clones).filter((c) => ageIn(w, c) === WM37.age).map((c) => c.id)
    const dna = new Map(intakeIds.map((id) => [id, w.clones[id].dnaId]))
    finishYouthDraft(s)
    const gone = intakeIds.filter((id) => !w.clones[id])
    assert.equal(gone.length, WM37.perSeason - (CLUBS.length - 1) * WM38.rounds)
    for (const id of gone) assert.equal(w.bank.cooldownUntil[dna.get(id)!], 1 + COOLDOWN)
    assert.ok(freeAgents(w).every((c) => !gone.includes(c.id)))
  },

  'LIF-012'() {
    // Youth draft: every remaining prospect scores the same, so the AI clubs take them in ascending clone id.
    // the board keeps the user (boardKeepsUser), so no sacking ends the walk
    // seed lif-012-1: on it the long club with its ten free agents passes WM-41's maximum, so it releases
    const s = atSummary('lif-012-1', CLUBS[19])
    ok(s, { type: 'continue' })
    const left = [...prospectsOf(s).prospects]
    for (const id of left) s.derived.scores.set(id, 100)
    const events = ok(s, { type: 'draft-youth', cloneId: left[left.length - 1] }).filter((e) => e.type === 'youth-drafted').slice(1)
    const ai = events.map((e) => e.cloneId)
    assert.ok(ai.length > 0)
    assert.deepEqual(ai, left.slice(0, ai.length))

    // Upkeep after the rollover: tied free defenders are signed, and tied clones above WM-41's maximum released, in ascending clone id.
    const u = atSummary('lif-012-1')
    rollover(u)
    const v = u.world
    const { short, long } = upkeepFixture(u)
    const freeD = freeAgents(v).filter((c) => c.role === 'D').map((c) => c.id).sort((a, b) => a - b)
    for (const id of freeD) u.derived.scores.set(id, 500)
    // a clone already at the short club before its upkeep (a pre-contract that moved at the rollover, WM-253) is no upkeep signing
    const atShort = new Set(of(v, short).map((c) => c.id))
    aiUpkeep(u, short)
    const signed = eligible(v, short).filter((c) => c.role === 'D' && !atShort.has(c.id)).map((c) => c.id).sort((a, b) => a - b)
    assert.ok(signed.length > 0)
    assert.deepEqual(signed, freeD.slice(0, signed.length))
    // WM-41, WM-245: the summer window's pending transfers leave the long club's minimums and count against WM-41's maximum
    const due = dueAt(v, { window: 'summer', season: v.season }).filter((t) => v.clones[t.cloneId]?.clubId === t.sellerId)
    const leaving = new Set(due.filter((t) => t.sellerId === long).map((t) => t.cloneId))
    const squad = eligible(v, long).filter((c) => !leaving.has(c.id)).sort((a, b) => a.id - b.id)
    for (const c of squad) u.derived.scores.set(c.id, 1)
    const count: Record<Role, number> = { P: 0, D: 0, M: 0, F: 0 }
    for (const c of squad) count[c.role]++
    let n = squad.length + due.filter((t) => t.buyerId === long).length
    // WM-42: the long club first signs free agents to each role's minimum, then to WM-41's minimum, before any release
    const shortRoles = ROLES.filter((r) => count[r] < WM41.roleMin[r])
    for (const r of shortRoles) { n += WM41.roleMin[r] - count[r]; count[r] = WM41.roleMin[r] }
    const expected: CloneId[] = []
    for (const c of squad) {
      if (n <= WM41.max) break
      if (count[c.role] <= WM41.roleMin[c.role] || pendingOf(v, c.id)) continue
      expected.push(c.id); count[c.role]--; n--
    }
    assert.ok(expected.length > 0)
    aiUpkeep(u, long)
    for (const r of shortRoles) assert.equal(eligible(v, long).filter((c) => c.role === r).length >= WM41.roleMin[r], true, `the long club signs to the ${r} minimum`)
    assert.deepEqual(squad.filter((c) => c.clubId === null).map((c) => c.id), expected)
  },

  'LIF-013'() {
    const s = atSummary('lif-008-b')
    const w = s.world
    upkeepFixture(s)
    const at = new Map(Object.values(w.clones).map((c) => [c.id, c.clubId]))
    const returned = new Set(finishYouthDraft(s).flatMap((e) => (e.type === 'transfer-news' && e.item.kind === 'loan-return' ? [e.item.cloneId] : [])))
    // a borrowed clone's return to his owner at the rollover is neither a signing nor a release (WM-270)
    const moved = Object.values(w.clones).filter((c) => at.has(c.id) && at.get(c.id) !== c.clubId && !returned.has(c.id) && ageIn(w, c) >= WM39.eligibleAge)
    assert.ok(moved.some((c) => c.clubId !== null) && moved.some((c) => c.clubId === null))
    for (const c of moved) {
      if (c.clubId !== null) assert.deepEqual([c.joinedSeason, c.freeSeasons], [2, 0], `signed ${c.id}`)
      else assert.equal(c.freeSeasons, 0, `released ${c.id}`)
    }
  },

  'LIF-014'() {
    const user = CLUBS[0]
    const career = createCareer(synthetic, { seed: 'lif-014', userClubId: user, ...testUser(synthetic) })
    assert.ok(!('error' in career))
    ok(career, { type: 'auto-complete-draft' })
    for (const [label, w] of [['createWorld', createWorld(synthetic, { seed: 'lif-014', userClubId: user })], ['career', career.world]] as const) {
      const { lineups } = openingLineups(w, buildDerived(w), undefined, undefined, managersOf(w, synthetic))   // under the managers (WM-228)
      for (const k of CLUBS) {
        const eleven = lineups[k]
        assert.deepEqual(eleven.starters.map((id) => w.clones[id].shirt), classicNumbers(eleven.formation), `${label}: the eleven of club ${k}`)
        const rest = of(w, k).filter((c) => !eleven.starters.includes(c.id)).sort((a, b) => a.id - b.id)
        assert.ok(rest.some((c) => ageIn(w, c) < WM39.eligibleAge), `${label}: club ${k} has an academy`)
        assert.deepEqual(rest.map((c) => c.shirt), rest.map((_, i) => 12 + i), `${label}: the rest of club ${k}`)
      }
      for (const c of Object.values(w.clones)) if (c.clubId === null) assert.equal(c.shirt, null, `${label}: clone ${c.id} has no club`)
    }
  },

  'LIF-015'() {
    // on this seed the rollover gives a retired clone's number again at his club
    const s = atSummary('lif-015-1')
    const w = s.world
    const before = new Map<CloneId, { clubId: number | null; shirt: number | null }>(Object.values(w.clones).map((c) => [c.id, { clubId: c.clubId, shirt: c.shirt }]))
    finishYouthDraft(s)
    // a clone whose contract ended at this rollover left his club: signed again by it, he arrives like any other
    for (const n of w.news ?? []) if (n.season === w.season && n.window === 'rollover' && n.kind === 'expiry') before.get(n.cloneId)!.clubId = null
    const retired = w.history.lastRollover!.retired
    // WM-245: the pending transfers move as the summer window opens, after the rollover's numbers: their clones keep their
    // numbers at the seller through the rollover, and on the window's day 1 each of them, and each WM-90 replacement signed with
    // them, takes a number of his role free at its club as it arrives (WM-147), in the order of the day's items
    const opening = (w.news ?? []).filter((i) => i.season === w.season && i.window === 'summer' && i.day === 1 && (i.kind === 'purchase' || i.kind === 'free-agent'))
    const late = new Set(opening.map((i) => i.cloneId))
    const wornAt = new Map<number, Set<number | null>>()
    const leftLate = new Map<CloneId, number>()
    let reused = 0
    for (const k of CLUBS) {
      const squad = of(w, k).sort((a, b) => a.id - b.id)
      const stayed = squad.filter((c) => before.get(c.id)?.clubId === k && !late.has(c.id))
      for (const c of stayed) assert.equal(c.shirt, before.get(c.id)!.shirt, `clone ${c.id} stayed at club ${k}`)
      const worn = new Set(stayed.map((c) => c.shirt))
      const departing = opening.filter((i) => i.kind === 'purchase' && i.fromClubId === k).map((i) => w.clones[i.cloneId])
      for (const c of departing) if (before.get(c.id)?.clubId === k) { worn.add(before.get(c.id)!.shirt); leftLate.set(c.id, before.get(c.id)!.shirt!) }
      // Arrivals at the rollover take numbers in ascending id; a clone that arrived at the rollover and leaves on day 1 held one too.
      const arrived = [
        ...squad.filter((c) => before.get(c.id)?.clubId !== k && !late.has(c.id)),
        ...departing.filter((c) => before.get(c.id)?.clubId !== k),
      ].sort((a, b) => a.id - b.id)
      for (const c of arrived) {
        const n = roleNumberIn(worn, c.mainPosition)
        if (late.has(c.id)) leftLate.set(c.id, n)
        else assert.equal(c.shirt, n, `clone ${c.id} arrived at club ${k}`)
        worn.add(n)
      }
      reused += retired.filter((r) => r.clubId === k && worn.has(before.get(r.cloneId)!.shirt)).length
      wornAt.set(k, worn)
    }
    for (const i of opening) {
      if (i.kind === 'purchase') wornAt.get(i.fromClubId!)!.delete(leftLate.get(i.cloneId)!)
      const worn = wornAt.get(i.toClubId!)!
      const n = roleNumberIn(worn, w.clones[i.cloneId].mainPosition)
      assert.equal(w.clones[i.cloneId].shirt, n, `clone ${i.cloneId} arrived at club ${i.toClubId} as the window opened`)
      worn.add(n)
    }
    assert.ok(retired.some((r) => r.clubId !== null))
    assert.ok(reused > 0, 'no number of a retired clone is worn again at its club')
    for (const c of Object.values(w.clones)) if (c.clubId === null) assert.equal(c.shirt, null, `clone ${c.id} has no club`)
  },

  'LIF-016'() {
    const s = createCareer(synthetic, { seed: 'lif-016', userClubId: CLUBS[0], ...testUser(synthetic) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    const w = s.world
    assert.deepEqual(w.phase, { kind: 'summer-window', day: 1 })
    const [second, third] = [CLUBS[1], CLUBS[2]]
    const before = shirts(w)
    const moved = of(w, second).sort((a, b) => a.id - b.id)[0]
    const free = roleNumber(w, third, moved)
    setClub(w, moved, third)
    assert.deepEqual([moved.clubId, moved.shirt], [third, free])
    setClub(w, moved, null)
    assert.deepEqual([moved.clubId, moved.shirt], [null, null])
    const agent = freeAgents(w).sort((a, b) => a.id - b.id)[0]
    const agentNumber = roleNumber(w, second, agent)
    setClub(w, agent, second)
    assert.equal(agent.shirt, agentNumber)
    const after = shirts(w)
    for (const [id, n] of before) if (id !== moved.id && id !== agent.id) assert.equal(after.get(id), n, `clone ${id}`)

    const t = atSummary('lif-016')
    const out = of(t.world, second).sort((a, b) => a.id - b.id)[0]
    setClub(t.world, out, third)
    assert.deepEqual([out.clubId, out.shirt], [third, null])
  },

  'LIF-017'(row) {
    const s = atSummary('lif-017')
    const w = s.world
    const competition = /competition (\d+)/.exec(row.expect)
    assert.ok(competition, `unrecognised expect: ${row.expect}`)
    const champion = standings(w)[0].clubId
    let winners = 0
    for (const c of Object.values(w.clones)) {
      assert.deepEqual(c.seasons.map(({ season, clubId, starts, goals }) => ({ season, clubId, starts, goals })), [{ season: 1, clubId: c.clubId, starts: c.seasonStats.starts, goals: c.seasonStats.goals }], `clone ${c.id}`)   // The average: LIF-037
      const won = c.clubId === champion && ageIn(w, c) >= WM39.eligibleAge
      assert.deepEqual(c.trophies, won ? [{ season: 1, competition: Number(competition[1]) }] : [], `clone ${c.id}`)
      if (won) winners++
    }
    assert.ok(winners > 0)
    assert.ok(of(w, champion).some((c) => ageIn(w, c) < WM39.eligibleAge), 'the champion has academy clones')
  },

  'LIF-018'() {
    const s = atSummary('lif-018')
    const w = s.world
    const atEnd = new Map(Object.values(w.clones).map((c) => [c.id, structuredClone({ ...c, potential: undefined })]))
    finishYouthDraft(s)
    const retired = w.history.lastRollover!.retired.map((r) => r.cloneId).sort((a, b) => a - b)
    assert.ok(retired.length > 0)
    assert.deepEqual(Object.keys(w.history.retired).map(Number).sort((a, b) => a - b), retired)
    for (const id of retired) {
      const c = atEnd.get(id)!
      assert.deepEqual(w.history.retired[id], {
        cloneId: id, dnaId: c.dnaId, name: c.name, birthSeason: c.birthSeason, retiredSeason: 1, seasons: c.seasons, trophies: c.trophies,
      }, `record of clone ${id}`)
    }
    const records = structuredClone(w.history.retired)
    toSeasonEnd(s)
    finishYouthDraft(s)
    for (const id of retired) assert.deepEqual(w.history.retired[id], records[id], `record of clone ${id} after season 2`)
  },

  'LIF-019'() {
    const s = atSummary('lif-019')
    const passer = [...standings(s.world).map((r) => r.clubId)].reverse().find((k) => k !== s.world.userClubId)!
    fillAcademy(s, passer)
    ok(s, { type: 'continue' })
    const w = s.world
    const intakeIds = Object.values(w.clones).filter((c) => ageIn(w, c) === WM37.age).map((c) => c.id)
    finishYouthDraft(s)
    const gone = intakeIds.filter((id) => !w.clones[id])
    assert.ok(gone.length > 0)
    for (const id of gone) {
      assert.equal(w.history.retired[id], undefined, `prospect ${id} left a record`)
      assert.equal(nameOf(w, id), null)
    }
    const living = Object.values(w.clones)[0]
    assert.deepEqual(nameOf(w, living.id), living.name)
    const [id, record] = Object.entries(w.history.retired)[0]
    assert.deepEqual(nameOf(w, Number(id) as CloneId), record.name)
  },

  'LIF-020'(row) {
    const expected = new Map(row.expect.replace('numbers in lineup order: ', '').split('; ').map((part) => {
      const [formation, ...numbers] = part.split(' ')
      return [formation, numbers.map(Number)] as const
    }))
    assert.deepEqual([...expected.keys()].sort(), [...FORMATION_IDS].sort(), 'the row lists every formation once')
    for (const f of FORMATION_IDS) assert.deepEqual(classicNumbers(f), expected.get(f), f)
  },

  'LIF-021'() {
    const s = atSummary('lif-021')
    const [a, b] = of(s.world, CLUBS[1]).sort((x, y) => x.id - y.id)
    a.cards[0] = { yellows: 3, bans: 0 }
    b.cards[0] = { yellows: 2, bans: 1 }
    ok(s, { type: 'continue' })
    assert.deepEqual(a.cards, {}, 'the yellow count starts again')
    assert.deepEqual(b.cards, { 0: { yellows: 0, bans: 1 } }, 'the ban carries over')
    b.cards[0].yellows = 2
    setClub(s.world, b, CLUBS[2])
    assert.deepEqual(b.cards, { 0: { yellows: 2, bans: 1 } }, 'a move keeps the cards')
  },

  'LIF-022'() {
    // Every arrival at a new club starts the count (WM-195). WM-42's upkeep: the clones it signs count their matches at the new club
    // from 0, the clones it keeps are left as they were.
    const u = atSummary('lif-022')
    rollover(u)
    const v = u.world
    const { short } = upkeepFixture(u)
    const before = new Map(Object.values(v.clones).map((c) => [c.id, { club: c.clubId, n: c.clubMatches }]))
    aiUpkeep(u, short)
    let signed = 0
    for (const c of Object.values(v.clones)) {
      const was = before.get(c.id)!
      if (c.clubId === short && was.club !== short) { assert.equal(c.clubMatches, 0, `signed ${c.id}`); signed++ }
      else assert.equal(c.clubMatches, was.n, `kept ${c.id}`)
    }
    assert.ok(signed > 0, 'the upkeep signed a clone')
    // WM-185's emergency signing before a match: the same from 0.
    const w = createWorld(synthetic, { seed: 'lif-022', userClubId: CLUBS[0] }), d = buildDerived(w), club = CLUBS[1]
    const quota: Record<Role, number> = { P: 0, D: 4, M: 3, F: 1 }
    for (const c of of(w, club).sort((x, y) => x.id - y.id)) {
      if (quota[c.role] > 0) quota[c.role]--
      else c.injuredFor = 5
    }
    const ids = emergencySign(w, d, club, 0)
    assert.ok(ids.length > 0)
    for (const c of Object.values(w.clones)) assert.equal(c.clubMatches, ids.includes(c.id) ? 0 : null, `clone ${c.id} after the emergency signing`)
    // A clone signed again, from a club where he was still counting, restarts from 0 at the new one.
    const again = w.clones[ids[0]]
    again.clubMatches = WM195.matches - 3
    signClone(w, again, CLUBS[2])
    assert.equal(again.clubId, CLUBS[2]); assert.equal(again.clubMatches, 0); assert.equal(again.joinedSeason, w.season); assert.equal(again.freeSeasons, 0)
    // A clone drafted in the youth draft or the season-1 draft counts none.
    const s = atSummary('lif-022')
    ok(s, { type: 'continue' })
    const drafted = finishYouthDraft(s).filter((e) => e.type === 'youth-drafted').map((e) => e.cloneId)
    assert.ok(drafted.length > 0)
    for (const id of drafted) assert.equal(s.world.clones[id].clubMatches, null, `youth pick ${id}`)
    const fresh = createCareer(synthetic, { seed: 'lif-022', userClubId: CLUBS[0], ...testUser(synthetic) })
    assert.ok(!('error' in fresh))
    ok(fresh, { type: 'auto-complete-draft' })
    for (const c of Object.values(fresh.world.clones)) assert.equal(c.clubMatches, null, `batch pick ${c.id}`)
  },

  'LIF-023'() {
    const s = twoLeagues('lif-023', { division: 0, place: 0 })
    const tables = setTables(s)
    const w = s.world
    const before = structuredClone(w)
    const out = leavingOf(w, tables), entering = entriesOf(LARGE, before, out, 2)
    const events = ok(s, { type: 'continue' }).filter((e) => e.type === 'promoted' || e.type === 'relegated')
    const expected: EngineEvent[] = []
    for (const l of [0, 1]) {
      const [prima, secunda] = [tables[2 * l], tables[2 * l + 1]]
      const up = secunda.slice(0, MOVES), down = prima.slice(prima.length - MOVES)
      assert.deepEqual(w.divisions[2 * l].clubIds, ascending([...prima.slice(0, prima.length - MOVES), ...up]), `league ${l} Liga Prima`)
      assert.deepEqual(w.divisions[2 * l + 1].clubIds, ascending([...down, ...secunda.slice(MOVES, secunda.length - EXITS), ...entering[l]]), `league ${l} Liga Secunda`)
      assert.deepEqual(w.leagues[l].clubIds, ascending([...before.leagues[l].clubIds.filter((k) => !out[l].includes(k)), ...entering[l]]), `league ${l} clubs`)
      expected.push(...up.map((clubId): EngineEvent => ({ type: 'promoted', clubId, league: l })), ...down.map((clubId): EngineEvent => ({ type: 'relegated', clubId, league: l })))
    }
    assert.deepEqual(events, expected, 'the events')
    const rng = stream(w.seed, 'fixtures', 2)
    w.divisions.forEach((v, d) => {
      const positions = [...v.clubIds]
      rng.shuffle(positions)
      assert.deepEqual(w.seasonState.divisions[d].positions, positions, `division ${d} season-2 positions`)
    })
  },

  'LIF-024'() {
    const s = twoLeagues('lif-024', { division: 0, place: 0 })
    const tables = setTables(s)
    const out = leavingOf(s.world, tables), entering = entriesOf(LARGE, structuredClone(s.world), out, 2)
    ok(s, { type: 'continue' })
    const expected: Record<number, number> = {}
    for (const l of [0, 1]) replaced(rankingOf(tables, l), out[l], entering[l]).forEach((k, i) => { expected[k] = i })
    assert.deepEqual(s.world.rank, expected)
    assert.deepEqual(Object.keys(s.world.rank), Object.keys(s.world.clubs), 'rank holds the clubs of the world')
  },

  'LIF-025'() {
    const s = twoLeagues('lif-025', { division: 3, place: 5 })
    const tables = setTables(s)
    const w = s.world
    const passers = [rankingOf(tables, 0)[30], rankingOf(tables, 1)[10]]
    for (const k of passers) fillAcademy(s, k)
    const out = leavingOf(w, tables), entering = entriesOf(LARGE, structuredClone(w), out, 2)
    const ranking = (l: number) => replaced(rankingOf(tables, l), out[l], entering[l])
    rollover(s)
    const first = w.nextCloneId
    const blocked = new Set([...livingDna(w), ...Object.keys(w.bank.cooldownUntil).map(Number)])
    // The intake alone on a copy: the prospects the draft below receives, and each one's draftScore.
    const copy = structuredClone(w), dc = buildDerived(copy)
    const drawn = intake({ ...s, world: copy, derived: dc })
    const per = WM37.league.perSeason, split = WM37.league.split
    assert.deepEqual(drawn, Array.from({ length: 2 * per }, (_, k) => first + k))
    const league = [drawn.slice(0, per), drawn.slice(per)]
    for (const l of [0, 1]) {
      assert.deepEqual(league[l].map((id) => copy.clones[id].role), ROLES.flatMap((r) => Array.from({ length: split[r] }, () => r)), `league ${l} roles`)
      for (const id of league[l]) assert.equal(ageIn(copy, copy.clones[id]), WM37.age)
    }
    const dna = new Map(drawn.map((id) => [id, copy.clones[id].dnaId]))
    assert.equal(new Set(dna.values()).size, 2 * per, 'no DNA twice')
    for (const [id, d] of dna) assert.ok(!blocked.has(d), `prospect ${id} drew DNA ${d}`)
    const score = new Map(drawn.map((id) => [id, draftScore(copy, dc, id)]))

    const events = startYouthDraft(s)
    for (const id of drawn) if (w.clones[id]) assert.equal(w.clones[id].dnaId, dna.get(id), `prospect ${id}`)
    // At the user's first turn league 0's draft is over, its prospects left over gone, and league 1's draft waits.
    assert.deepEqual(pendingDecisions(s).map((d) => d.kind), ['youth-pick'])
    assert.equal(league[0].filter((id) => w.clones[id]?.clubId === null).length, 0, "league 0's draft is over")
    assert.equal(league[0].filter((id) => !w.clones[id]).length, WM38.rounds, "league 0's prospects left over are gone")
    assert.deepEqual(prospectsOf(s).order, [...ranking(1)].reverse())
    assert.ok(prospectsOf(s).prospects.every((id) => league[1].includes(id)))
    while (w.phase.kind === 'season-end') events.push(...ok(s, { type: 'auto-draft-youth' }))

    const youth = events.filter((e) => e.type === 'youth-drafted')
    for (const l of [0, 1]) {
      const clubs = new Set(w.leagues[l].clubIds)
      const order = [...ranking(l)].reverse().filter((k) => k !== passers[l])
      const picks = youth.filter((e) => clubs.has(e.clubId))
      assert.deepEqual(picks.map((e) => e.clubId), Array.from({ length: WM38.rounds }, () => order).flat(), `league ${l} order`)
      let left = [...league[l]]
      for (const e of picks) {
        assert.ok(left.includes(e.cloneId), `pick ${e.cloneId} of club ${e.clubId} is a prospect of league ${l} still undrafted`)
        const best = left.reduce((a, b) => (score.get(b)! > score.get(a)! || (score.get(b) === score.get(a) && b < a) ? b : a))
        assert.equal(e.cloneId, best, `pick of club ${e.clubId}`)
        left = left.filter((id) => id !== e.cloneId)
      }
      assert.equal(left.length, WM38.rounds, `league ${l} prospects left over`)
      for (const id of left) {
        assert.equal(w.clones[id], undefined, `prospect ${id} left the world`)
        assert.equal(w.bank.cooldownUntil[dna.get(id)!], 1 + COOLDOWN)
      }
    }
    assert.equal(youth.length, 2 * (per - WM38.rounds))
  },

  'LIF-026'() {
    const s = atSummary('lif-026')
    const w = s.world
    const before = structuredClone({ divisions: w.divisions, leagues: w.leagues, rank: w.rank })
    const order = w.history.seasons[0].table.map((r) => r.clubId).reverse()
    const first = w.nextCloneId
    const events = finishYouthDraft(s)
    assert.deepEqual(events.filter((e) => e.type === 'promoted' || e.type === 'relegated'), [])
    assert.deepEqual({ divisions: w.divisions, leagues: w.leagues, rank: w.rank }, before)
    const youth = events.filter((e) => e.type === 'youth-drafted')
    assert.deepEqual(youth.map((e) => e.clubId), Array.from({ length: WM38.rounds }, () => order).flat())
    const ids = youth.map((e) => e.cloneId).sort((a, b) => a - b)
    assert.deepEqual(ids, Array.from({ length: WM37.perSeason }, (_, k) => first + k))
    for (const role of ROLES) assert.equal(ids.filter((id) => w.clones[id].role === role).length, WM37.split[role], role)
  },

  'LIF-027'() {
    const s = twoLeagues('lif-027', { division: 0, place: 0 })
    const tables = setTables(s)
    const before = structuredClone(s.world)
    const out = leavingOf(before, tables), entering = entriesOf(LARGE, before, out, 2)
    const events = ok(s, { type: 'continue' })
    const w = s.world
    assert.deepEqual(events.filter((e) => e.type === 'club-left' || e.type === 'club-entered'), [0, 1].flatMap((l) => [
      ...out[l].map((clubId) => ({ type: 'club-left', clubId, league: l })), ...entering[l].map((clubId) => ({ type: 'club-entered', clubId, league: l })),
    ]), 'the events, league by league')
    for (const l of [0, 1]) {
      assert.equal(out[l].length, EXITS)
      for (const k of out[l]) {
        assert.ok(!(k in w.clubs) && !(k in w.rank), `club ${k} left the world`)
        assert.ok(w.divisions.every((v) => !v.clubIds.includes(k)) && w.leagues.every((v) => !v.clubIds.includes(k)), `club ${k} left its division and league`)
      }
      entering[l].forEach((k, j) => {
        const club = LARGE.clubById.get(k)!
        assert.ok(club.heritage > 0 && areaOf(club.country) === l, `club ${k} has a legend and is of league ${l}'s area`)
        assert.ok(!(k in before.clubs) && !out[l].includes(k), `club ${k} was outside the world`)
        const { id, lineup, tactics, heritage, popularity, capacity, finance } = w.clubs[k]
        assert.deepEqual({ id, lineup, tactics }, { id: k, lineup: null, tactics: NEUTRAL_TACTICS })
        // Its pack heritage, popularity and capacity from it, Cr 9.6M (WM-129, FIN-017), no league match yet
        assert.deepEqual([heritage, popularity, capacity], [club.heritage, Math.min(230, Math.max(26, Math.round(51 + 15.3 * Math.sqrt(club.heritage)))), Math.round((5500 * Math.sqrt(club.heritage)) / 100) * 100])
        assert.deepEqual([finance.budgetK, finance.season.startK, finance.negativeMatchdays, finance.lastPoints], [9600, 9600, 0, []], `club ${k}'s finances`)
        assert.equal(w.rank[k], WM125.clubs - EXITS + j, `club ${k} holds the place of ${out[l][j]}`)
        assert.ok(w.divisions[2 * l + 1].clubIds.includes(k) && w.leagues[l].clubIds.includes(k), `club ${k} is in league ${l}'s Liga Secunda`)
      })
    }
    const retired = new Set(w.history.lastRollover!.retired.map((r) => r.cloneId))
    const retiredDna = new Set(w.history.lastRollover!.retired.map((r) => r.dnaId))
    const drafted = new Map(events.flatMap((e) => (e.type === 'entry-drafted' ? [[e.cloneId, e.clubId] as const] : [])))
    const takes = new Map<ClubId, ClubId>()
    for (const l of [0, 1]) out[l].forEach((k, j) => takes.set(k, entering[l][j]))
    let academy = 0, free = 0
    for (const c of Object.values(before.clones)) {
      if (c.clubId === null || !out.flat().includes(c.clubId) || retired.has(c.id)) continue
      const now = w.clones[c.id]
      if (ageIn(w, c) < WM39.eligibleAge) {
        assert.equal(now?.clubId, takes.get(c.clubId), `academy clone ${c.id} moved to the club entering in its place`)
        assert.deepEqual(now!.contract, c.contract, `academy clone ${c.id} keeps its contract`)
        assert.equal(now!.joinedSeason, 2, `academy clone ${c.id} joined season 2`)
        assert.equal(now!.clubMatches, 0, `academy clone ${c.id} starts 0 matches`)
        // Two worlds of this merged fixture may clone one DNA (WM-14 forbids it in a career): a retired clone of that DNA cools it.
        if (!retiredDna.has(c.dnaId)) assert.equal(w.bank.cooldownUntil[c.dnaId], undefined, `academy clone ${c.id}'s DNA does not cool`)
        assert.equal(w.history.retired[c.id], undefined, `academy clone ${c.id} leaves no record`)
        academy++
        continue
      }
      assert.equal(now.clubId, drafted.get(c.id) ?? null, `clone ${c.id} is a free agent or an entry-draft pick`)
      if (drafted.has(c.id)) { assert.ok(now.contract, `entry pick ${c.id} signs a contract (FIN-014)`); continue }
      assert.equal(now.contract, null, `clone ${c.id} has no contract`)
      assert.equal(now.shirt, null, `free agent ${c.id} holds no number`)
      assert.equal(now.freeSeasons, 0, `free agent ${c.id} starts its unsigned seasons`)
      free++
    }
    assert.ok(academy > 0 && free > 0, `academy ${academy}, free agents ${free}`)
  },

  'LIF-028'() {
    const s = twoLeagues('lif-028', { division: 0, place: 0 })
    const tables = setTables(s)
    const before = structuredClone(s.world)
    const out = leavingOf(before, tables), entering = entriesOf(LARGE, before, out, 2)
    const events = rollover(s)
    const w = s.world
    const picks = events.filter((e) => e.type === 'entry-drafted')
    // The snake replayed from the rule over the free agents the draft started from, those left and those it took, each at
    // its demand as the free agent it was (WM-96) against its club's WM-108 wage room.
    const order = ascending(entering.flat())
    stream(w.seed, 'entry-draft', w.season).shuffle(order)
    const score = (id: CloneId) => draftScore(w, s.derived, id)
    const taken = new Set(picks.map((e) => (e as { cloneId: CloneId }).cloneId))
    const pool = new Set([...freeAgents(w).map((c) => c.id), ...taken])
    const wage = new Map([...pool].map((id) => {
      const c = w.clones[id], was = before.clones[id], keep = [c.clubId, c.freeSeasons] as const
      if (taken.has(id)) { c.clubId = null; c.freeSeasons = was.clubId === null ? was.freeSeasons + 1 : 0 }
      const d = demand(w, s.derived, id).wageK
      ;[c.clubId, c.freeSeasons] = keep
      return [id, d]
    }))
    const room = new Map(order.map((k) => {
      const f = w.clubs[k].finance
      // WM-128: the entering club inherits the leaving club's academy contracts, whose wages count in its room.
      const l = entering.findIndex((xs) => xs.includes(k)), j = entering[l].indexOf(k)
      const inherited = Object.values(before.clones)
        .filter((c) => c.clubId === out[l][j] && ageIn(w, c) < WM39.eligibleAge)
        .reduce((t, c) => t + (c.contract?.wageK ?? 0), 0)
      return [k, WM108.wageShare * f.expectedRevenueK + WM108.fromBudget * Math.max(0, f.budgetK - (WM108.reservePct / 100) * f.expectedRevenueK) - MD * inherited]
    }))
    const quota = ROLES.reduce((t, r) => t + WM15.quota[r], 0)
    const held = new Map(order.map((k) => [k, { P: 0, D: 0, M: 0, F: 0 } as Record<Role, number>]))
    const total = (k: ClubId) => ROLES.reduce((t, r) => t + held.get(k)![r], 0)
    const expected: EngineEvent[] = []
    const sign = (clubId: ClubId, cloneId: CloneId, round: number, pick: number) => {
      expected.push({ type: 'entry-drafted', cloneId, clubId, round, pick } as unknown as EngineEvent)
      held.get(clubId)![w.clones[cloneId].role]++
      room.set(clubId, room.get(clubId)! - MD * wage.get(cloneId)!)
      pool.delete(cloneId)
    }
    let round = 0
    for (let progress = true; progress; round++) {
      progress = false
      ;(round % 2 === 0 ? order : [...order].reverse()).forEach((clubId, pick) => {
        const options = [...pool].filter((id) => held.get(clubId)![w.clones[id].role] < WM15.quota[w.clones[id].role] && MD * wage.get(id)! * (quota - total(clubId)) <= room.get(clubId)!)
        if (!options.length) return
        sign(clubId, options.reduce((a, b) => (score(b) > score(a) || (score(b) === score(a) && b < a) ? b : a)), round, pick)
        progress = true
      })
    }
    order.forEach((clubId, pick) => {   // WM-41's minimums, with the free agents of the lowest demand
      const cheapest = (open: (r: Role) => boolean) => [...pool].filter((id) => open(w.clones[id].role))
        .reduce<CloneId | undefined>((a, b) => (a === undefined || wage.get(b)! < wage.get(a)! || (wage.get(b) === wage.get(a) && b < a) ? b : a), undefined)
      for (const r of ROLES) for (let id = cheapest((x) => x === r); held.get(clubId)![r] < WM41.roleMin[r] && id !== undefined; id = cheapest((x) => x === r)) sign(clubId, id, round, pick)
      for (let id = cheapest((x) => held.get(clubId)![x] < WM15.quota[x]); total(clubId) < WM41.min && id !== undefined; id = cheapest((x) => held.get(clubId)![x] < WM15.quota[x])) sign(clubId, id, round, pick)
    })
    assert.deepEqual(picks, expected, 'the snake over stream(seed, entry-draft, 2) and the AI choice')
    for (const k of order) {
      assert.deepEqual(roleCount(eligible(w, k)), WM15.quota, `club ${k} holds the WM-15 quota`)
      assert.deepEqual(eligible(w, k).map((c) => c.id).sort((a, b) => a - b), picks.flatMap((e) => (e as { cloneId: CloneId; clubId: ClubId }).clubId === k ? [(e as { cloneId: CloneId }).cloneId] : []).sort((a, b) => a - b))
    }
    for (const l of [0, 1]) {
      assert.deepEqual(youthOrder(w, l), [...replaced(rankingOf(tables, l), out[l], entering[l])].reverse(), `league ${l}'s youth order: the entering clubs first`)
    }
  },

  'LIF-036'() {
    let passedOver = 0
    for (const seed of ['lif-036-a', 'lif-036-b', 'lif-036-c', 'lif-036-d']) {
      const s = twoLeagues(seed, { division: 0, place: 0 })
      const tables = setTables(s)
      const before = structuredClone(s.world)
      const out = leavingOf(before, tables), enteringByLeague = entriesOf(LARGE, before, out, 2), entering = enteringByLeague.flat()
      const events = rollover(s)
      const w = s.world
      const roomOf = (k: ClubId, bill: number) => {
        const f = w.clubs[k].finance
        return WM108.wageShare * f.expectedRevenueK + WM108.fromBudget * Math.max(0, f.budgetK - (WM108.reservePct / 100) * f.expectedRevenueK) - MD * bill
      }
      // Each pick's demand as the free agent it was when drafted (WM-96): unsigned seasons one more than before the rollover
      // for a clone already free, 0 for one whose contract ended or whose club left (WM-89, WM-128).
      const asked = (id: CloneId) => {
        const c = w.clones[id], was = before.clones[id], keep = [c.clubId, c.freeSeasons] as const
        c.clubId = null
        c.freeSeasons = was.clubId === null ? was.freeSeasons + 1 : 0
        const d = demand(w, s.derived, id)
        ;[c.clubId, c.freeSeasons] = keep
        return d
      }
      const picks = events.filter((e): e is Extract<EngineEvent, { type: 'entry-drafted' }> => e.type === 'entry-drafted')
      const want = new Map(picks.map((e) => [e.cloneId, asked(e.cloneId)]))
      const pool = new Set([...freeAgents(w).map((c) => c.id), ...picks.map((e) => e.cloneId)])
      const wageOf = (id: CloneId) => want.get(id)?.wageK ?? demand(w, s.derived, id).wageK
      const score = (id: CloneId) => draftScore(w, s.derived, id)
      const quota = ROLES.reduce((t, r) => t + WM15.quota[r], 0)
      const held = new Map(entering.map((k) => [k, { P: 0, D: 0, M: 0, F: 0 } as Record<Role, number>]))
      // WM-128: the entering club inherits the leaving club's academy contracts, whose wages count in its room.
      const inherited = new Map(entering.map((k) => {
        const l = enteringByLeague.findIndex((xs) => xs.includes(k)), j = enteringByLeague[l].indexOf(k)
        return [k, Object.values(before.clones)
          .filter((c) => c.clubId === out[l][j] && ageIn(w, c) < WM39.eligibleAge)
          .reduce((t, c) => t + (c.contract?.wageK ?? 0), 0)] as const
      }))
      const rooms = new Map(entering.map((k) => [k, roomOf(k, inherited.get(k) ?? 0)]))
      const filled = new Set<ClubId>(), snakeRounds: number[] = [], fillRounds: number[] = []
      for (const e of picks) {
        const c = w.clones[e.cloneId], d = want.get(e.cloneId)!, count = held.get(e.clubId)!
        assert.deepEqual(c.contract, { wageK: d.wageK, untilSeason: w.season + d.years - 1, academy: false }, `pick ${e.cloneId} of club ${e.clubId} at its demand`)
        const n = ROLES.reduce((t, r) => t + count[r], 0), room = rooms.get(e.clubId)!
        const open = [...pool].filter((id) => count[w.clones[id].role] < WM15.quota[w.clones[id].role])
        const fits = (id: CloneId) => MD * wageOf(id) * (quota - n) <= room
        if (fits(e.cloneId)) {
          snakeRounds.push(e.round)
          passedOver += open.filter((id) => score(id) > score(e.cloneId) && !fits(id)).length
        } else {
          // a pick of the pass after the snake's last: nothing of an open role fitted, it fills a minimum, the cheapest of its role
          fillRounds.push(e.round)
          filled.add(e.clubId)
          assert.ok(!open.some(fits), `club ${e.clubId}'s pick ${e.cloneId} with a free agent that fitted`)
          const below = ROLES.filter((r) => count[r] < WM41.roleMin[r])
          assert.ok(below.length ? below.includes(c.role) : n < WM41.min, `club ${e.clubId}'s pick ${e.cloneId} fills a minimum`)
          for (const id of open.filter((x) => w.clones[x].role === c.role)) {
            assert.ok(d.wageK < wageOf(id) || (d.wageK === wageOf(id) && e.cloneId <= id), `club ${e.clubId}'s pick ${e.cloneId} is the cheapest ${c.role}`)
          }
        }
        count[c.role]++
        rooms.set(e.clubId, room - MD * d.wageK)
        pool.delete(e.cloneId)
      }
      assert.ok(fillRounds.every((r) => r > Math.max(...snakeRounds)), 'the minimums filled after the snake')
      for (const k of entering) {
        const count = held.get(k)!, bill = of(w, k).reduce((t, c) => t + (c.contract?.wageK ?? 0), 0)
        for (const r of ROLES) assert.ok(count[r] >= WM41.roleMin[r], `club ${k} holds WM-41's minimum of role ${r}`)
        assert.ok(ROLES.reduce((t, r) => t + count[r], 0) >= WM41.min, `club ${k} holds 22`)
        assert.ok(Math.abs(roomOf(k, bill) - rooms.get(k)!) < 1e-6, `club ${k}'s wage bill is its picks'`)
        if (!filled.has(k)) assert.ok(roomOf(k, bill) >= -1e-6, `club ${k} enters with a room of ${roomOf(k, bill)}`)
      }
    }
    assert.ok(passedOver > 0, 'a free agent of an open role with a higher draftScore than a pick did not fit')
  },

  'LIF-029'() {
    const { s, tables, club } = sackingCareer('lif-029')
    const w = s.world
    const before = structuredClone(w)
    const out = leavingOf(before, tables), entering = entriesOf(LARGE, before, out, 2)
    assert.deepEqual(out[1], tables[3].slice(17))
    // The rollover alone on a copy: the user's club's clones go as those of every leaving club.
    const copy = openSession(LARGE, structuredClone(before))
    const drafted = new Map(rollover(copy).flatMap((e) => (e.type === 'entry-drafted' ? [[e.cloneId, e.clubId] as const] : [])))
    const takes = new Map<ClubId, ClubId>()
    for (const l of [0, 1]) out[l].forEach((k, j) => takes.set(k, entering[l][j]))
    for (const c of Object.values(before.clones)) {
      const now = copy.world.clones[c.id]
      if (c.clubId !== club || (!now && c.id in copy.world.history.retired)) continue
      if (ageIn(copy.world, c) < WM39.eligibleAge) {
        assert.equal(now?.clubId, takes.get(c.clubId), `academy clone ${c.id} moved to the entering club`)
        assert.deepEqual(now!.contract, c.contract, `academy clone ${c.id} keeps its contract`)
        assert.equal(now!.joinedSeason, 2, `academy clone ${c.id} joined season 2`)
        assert.equal(now!.clubMatches, 0, `academy clone ${c.id} starts 0 matches`)
        assert.equal(copy.world.bank.cooldownUntil[c.dnaId], undefined, `academy clone ${c.id}'s DNA does not cool`)
      } else assert.ok(now.clubId === (drafted.get(c.id) ?? null) && (drafted.has(c.id) ? now.contract !== null : now.contract === null && now.freeSeasons === 0), `clone ${c.id} is a free agent or an entry-draft pick`)
    }
    const events = ok(s, { type: 'continue' })
    assert.deepEqual(events.filter((e) => e.type === 'club-left').map((e) => (e as { clubId: ClubId }).clubId), out.flat())
    const sacked = events.flatMap((e, i) => (e.type === 'user-sacked' ? [i] : []))
    assert.deepEqual(sacked, [events.findLastIndex((e) => e.type === 'club-left' && e.league === 1) + 1], "one user-sacked event after league 1's club-left events")
    assert.equal(w.userClubId, null)
    assert.equal(w.noClub?.league, 1, "the user's league")
    assert.ok(!(club in w.clubs) && !(club in w.rank) && !w.divisions.some((v) => v.clubIds.includes(club)), "the user's club left the world")
    assert.ok(!Object.values(w.clones).some((c) => c.clubId === club), 'no clone at the club that left')
    assert.deepEqual(entering.map((e) => e.length), [3, 3])
    assert.deepEqual(entering[1].map((k) => w.rank[k]), [37, 38, 39])
    assert.deepEqual(w.leagues[1].clubIds, ascending([...before.leagues[1].clubIds.filter((k) => !out[1].includes(k)), ...entering[1]]))
    assert.equal(w.season, 2)
    assert.deepEqual(w.phase, { kind: 'summer-window', day: 1 })
    assert.ok(w.seasonState.friendlies?.length === 160 && w.seasonState.friendlies.every((f) => f.result === null), "every club's friendlies drawn, none played")
  },

  'LIF-030'() {
    const pack = official(), seed = 'lif-030'
    const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
    const userClubId = [...careerWorld(pack, seed).leagues[0].clubIds].sort((a, b) => heritage(b) - heritage(a) || a - b)[0]
    const created = createCareer(pack, { seed, league: 0, userClubId, clubs: almanacClubs(), ...testUser(pack) })
    assert.ok(!('error' in created))
    const s = created as Session
    const tables = setTables(s)
    const before = structuredClone(s.world)
    const events = ok(s, { type: 'continue' })
    const w = s.world
    const entered: ClubId[] = []
    for (const l of [0, 1, 2, 3]) {
      const out = tables[2 * l + 1].slice(-EXITS)
      assert.deepEqual(events.filter((e) => e.type === 'club-left' && e.league === l).map((e) => (e as { clubId: ClubId }).clubId), out, `league ${l}'s leaving clubs`)
      const ins = events.filter((e) => e.type === 'club-entered' && e.league === l).map((e) => (e as { clubId: ClubId }).clubId)
      assert.equal(ins.length, EXITS, `league ${l}'s entering clubs`)
      for (const k of ins) {
        const club = pack.clubById.get(k)!
        assert.ok(club.heritage > 0 && areaOf(club.country) === l, `club ${k} has a legend and is of league ${l}'s area`)
        assert.ok(!(k in before.clubs) && !out.includes(k), `club ${k} was outside the world and did not just leave`)
        assert.deepEqual(roleCount(eligible(w, k)), WM15.quota, `club ${k} holds 25 after the entry draft`)
      }
      entered.push(...ins)
    }
    while (w.phase.kind === 'season-end') ok(s, { type: 'auto-draft-youth' })
    const dna = livingDna(w)
    assert.equal(new Set(dna).size, dna.length, 'no DNA has two living clones (WM-14)')
    for (const d of dna) assert.ok(!(d in w.bank.cooldownUntil), `living DNA ${d} is not cooling`)
    for (const k of entered) {
      const n = eligible(w, k).length
      assert.ok(n >= WM41.min && n <= WM41.max, `club ${k} holds ${n} eligible clones`)
    }
  },

  'LIF-031'() {
    const s = twoLeagues('lif-031', { division: 0, place: 0 })
    setTables(s)
    const before = structuredClone(s.world)
    const events: EngineEvent[] = []
    // WM-285: the summer window's first day bench round may appoint a manager to an entering club after the last
    // rollover step gave its shirts, so the eleven that took the classic numbers is the one with the managers before that command
    let managersAtShirts = managersOf(s.world, s.pack)
    while (s.world.phase.kind === 'season-end') {
      managersAtShirts = managersOf(s.world, s.pack)
      events.push(...ok(s, { type: s.world.phase.stage.name === 'summary' ? 'continue' : 'auto-draft-youth' }))
    }
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    const w = s.world
    const entered = events.flatMap((e) => (e.type === 'club-entered' ? [(e as { clubId: ClubId }).clubId] : []))
    assert.equal(entered.length, 2 * EXITS)
    for (const k of entered) {
      const d = w.divisions.findIndex((v) => v.clubIds.includes(k))
      const eleven = openingLineups(w, s.derived, w.divisions[d].clubIds, d, managersAtShirts).lineups[k]
      const numbers = classicNumbers(eleven.formation)
      eleven.starters.forEach((id, i) => assert.equal(w.clones[id].shirt, numbers[i], `club ${k}: starter ${id} wears the classic number of slot ${i} (DEC-44)`))
      of(w, k).filter((c) => !eleven.starters.includes(c.id)).sort((a, b) => a.id - b.id)
        .forEach((c, j) => assert.equal(c.shirt, 12 + j, `club ${k}: clone ${c.id} takes the lowest free number`))
    }
    for (const c of Object.values(w.clones)) {
      const was = before.clones[c.id]
      if (c.clubId === null) assert.equal(c.shirt, null, `free agent ${c.id} holds no number`)
      else if (was && was.clubId === c.clubId) assert.equal(c.shirt, was.shirt, `clone ${c.id} stayed at club ${c.clubId} and keeps its number`)
    }
    for (const k of Object.keys(w.clubs).map(Number) as ClubId[]) {
      const worn = of(w, k).map((c) => c.shirt)
      assert.ok(worn.every((n) => n !== null && n >= 1 && n <= 99) && new Set(worn).size === worn.length, `club ${k} wears unique numbers from 1 to 99`)
    }
  },

  'LIF-032'() {
    const s = twoLeagues('lif-032', { division: 0, place: 0 })
    setTables(s)
    const events = ok(s, { type: 'continue' })
    const picks = events.flatMap((e) => (e.type === 'entry-drafted' ? [(e as { cloneId: CloneId }).cloneId] : []))
    assert.ok(picks.length > 0)
    for (const id of picks) {
      const c = s.world.clones[id]
      assert.deepEqual([c.clubMatches, c.joinedSeason, c.freeSeasons], [0, 2, 0], `pick ${id} starts its matches at a new club in season 2 (WM-195)`)
    }
  },

  'LIF-033'() {
    const s = twoLeagues('lif-033', { division: 0, place: 0 })
    const w = s.world
    startSeason(s)
    // SEA-018's count over the matches of all four divisions, kept as one league count per clone (DEC-70); a world of two leagues
    // plays its cups too (WM-248), whose counts stay apart, each under its cup's key.
    const owed = new Map<CloneId, { yellows: number; bans: number }>()
    const get = (id: CloneId) => owed.get(id) ?? { yellows: 0, bans: 0 }
    let mover: { id: CloneId; club: ClubId; md: number } | null = null, served = false, fourth = 0
    for (let md = 1; md <= WM34.matchdays; md++) {
      for (const c of Object.values(w.clones)) {
        assert.ok(Object.keys(c.cards).every((k) => Number(k) === LEAGUE || Number(k) >= FIRST_CUP), `one league count for ${c.id} before matchday ${md}`)
        assert.deepEqual(c.cards[LEAGUE], owed.has(c.id) ? get(c.id) : undefined, `league count of ${c.id} before matchday ${md}`)
      }
      if (served && fourth > 0) break
      const banned = new Set([...owed].filter(([, x]) => x.bans > 0).map(([id]) => id))
      const clubbed = new Set(Object.values(w.clones).filter((c) => c.clubId !== null).map((c) => c.id))
      playMatchday(s)
      for (const id of banned) if (clubbed.has(id)) { const x = get(id); owed.set(id, { ...x, bans: x.bans - 1 }) }
      const secundaOff: CloneId[] = []
      w.divisions.forEach((_, d) => {
        for (const r of resultsAt(w, md, d)) {
          for (const id of played(r)) assert.ok(!banned.has(id), `suspended clone ${id} played in division ${d} on matchday ${md}`)
          const off = new Set(r.cards.filter((c) => c.kind !== 'yellow').map((c) => c.cloneId))
          for (const id of off) { const x = get(id); owed.set(id, { ...x, bans: x.bans + WM179.ban }); if (d % 2 === 1) secundaOff.push(id) }
          for (const c of r.cards) {
            if (c.kind !== 'yellow' || off.has(c.cloneId)) continue
            const x = get(c.cloneId), y = x.yellows + 1
            if (y >= WM179.league && d % 2 === 1) fourth++
            owed.set(c.cloneId, y >= WM179.league ? { yellows: 0, bans: x.bans + WM179.ban } : { ...x, yellows: y })
          }
        }
      })
      for (const [id, x] of owed) if (x.yellows === 0 && x.bans === 0) owed.delete(id)
      if (mover && md === mover.md + 1) {
        assert.ok(!played(clubResult(w, md, mover.club)).includes(mover.id), `clone ${mover.id} sits out his new club's next league match`)
        served = true
      }
      if (!mover && secundaOff.length) {
        // The first clone sent off in a Liga Secunda signs for a club of the other league's Liga Prima.
        const id = secundaOff[0], from = divisionOf(w, w.clones[id].clubId!)
        const club = w.divisions[from === 1 ? 2 : 0].clubIds.find((k) => k !== w.userClubId)!
        signClone(w, w.clones[id], club, { arrival: true })
        mover = { id, club, md }
      }
    }
    assert.ok(served && fourth > 0, `a Liga Secunda clone sent off and moved (${mover?.id}), Liga Secunda 4th yellows ${fourth}`)
    const club = w.divisions[1].clubIds.find((k) => k !== w.userClubId)!
    const [x, y] = of(w, club).filter((c) => Object.keys(c.cards).length === 0)
    x.cards[LEAGUE] = { yellows: 0, bans: WM179.ban }
    y.cards[8] = { yellows: 0, bans: WM179.ban }
    for (let d = 0; d < w.divisions.length; d++) {
      assert.ok(isSuspended(x, d), `a league suspension holds in division ${d}`)
      assert.ok(!isSuspended(y, d), `a cup suspension leaves division ${d} alone`)
    }
    assert.ok(!isSuspended(x, 8) && isSuspended(y, 8) && !isSuspended(y, 9), 'each cup keeps its own suspensions')
  },

  'LIF-034'() {
    const s = twoLeagues('lif-034', { division: 0, place: 0 })
    const tables = setTables(s)
    const w = s.world
    const youngest = (k: ClubId) => of(w, k).filter((c) => ageIn(w, c) >= 18).sort((a, b) => a.birthSeason - b.birthSeason || a.id - b.id).at(-1)!
    const cases = [
      { what: 'promoted from Liga Secunda 1', club: tables[3][0], division: 2 },
      { what: 'relegated from Liga Prima 1', club: tables[2][19], division: 3 },
      { what: 'relegated from Liga Prima 0', club: tables[0].slice(-MOVES).find((k) => k !== w.userClubId)!, division: 1 },
      { what: 'signed from Liga Secunda 1 by a club of Liga Secunda 0', club: tables[3][8], division: 1, to: tables[1][8] },
    ].map((x) => ({ ...x, clone: youngest(x.club) }))
    for (const { clone } of cases) clone.cards[LEAGUE] = { yellows: WM179.league - 2, bans: WM179.ban }
    finishYouthDraft(s)
    for (const { what, club, clone, to } of cases) {
      assert.equal(w.clones[clone.id]?.clubId, club, `${what}: clone ${clone.id} stays at his club`)
      assert.deepEqual(clone.cards, { [LEAGUE]: { yellows: 0, bans: WM179.ban } }, `${what}: the count restarts, the suspension carries over`)
      if (to !== undefined) signClone(w, clone, to)
    }
    startSeason(s)
    playMatchday(s)
    for (const { what, clone, division } of cases) {
      assert.equal(divisionOf(w, clone.clubId!), division, `${what}: his club plays division ${division}`)
      assert.ok(!played(clubResult(w, 1, clone.clubId!)).includes(clone.id), `${what}: clone ${clone.id} sits out matchday 1 of season 2`)
      assert.deepEqual(clone.cards, {}, `${what}: clone ${clone.id} owes nothing after it`)
    }
  },

  'LIF-035'() {
    const s = twoLeagues('lif-035', { division: 0, place: 0 })
    setTables(s)
    const w = s.world
    const [gone, stays] = freeAgents(w).filter((c) => ageIn(w, c) <= 25)
    gone.freeSeasons = 2
    stays.freeSeasons = 1
    ok(s, { type: 'continue' })
    assert.equal(w.clones[gone.id], undefined, `world: free agent ${gone.id} unsigned for 2 seasons retires`)
    assert.ok(w.clones[stays.id], `world: free agent ${stays.id} unsigned for 1 season stays`)
    const f = atSummary('lif-035'), fw = f.world
    const free = freeAgents(fw).find((c) => ageIn(fw, c) <= 25)!
    free.freeSeasons = 2
    rollover(f)
    assert.deepEqual([fw.clones[free.id]?.clubId, fw.clones[free.id]?.freeSeasons], [null, 3], `fixture: free agent ${free.id} stays`)
  },

  'LIF-037'() {
    // WM-148: the row a clone adds on entering the summary keeps the average of the card's season row at that moment, in
    // tenths recomputed here from the season's rating halves; the card shows it in the season's past row once the rollover has reset
    // the season, with no won, drawn or lost kept, and a clone retired at the rollover keeps the row in its record
    const s = atSummary('lif-037')
    const w = s.world
    const atSummaryCard = new Map<number, CloneCardView['season']>(), rowAt = new Map<number, SeasonRow>()
    let rated = 0, idle = 0
    /** The row without its split by club, checked here: his club first, and the parts add up to the row. */
    const alone = ({ clubs, ...row }: SeasonRow): Omit<SeasonRow, 'clubs'> => {
      if (clubs) {
        const sum = (k: 'starts' | 'goals') => clubs.reduce((n, x) => n + x[k], 0)
        assert.ok(clubs.length > 1 && (row.clubId === null || clubs[0].clubId === row.clubId), 'a split names his club first, then another')
        assert.deepEqual([sum('starts'), sum('goals')], [row.starts, row.goals], 'the split adds up to the row')
      }
      return row
    }
    for (const c of Object.values(w.clones)) {
      const st = c.seasonStats, row = c.seasons[c.seasons.length - 1]
      const card = (runQuery(s, { type: 'clone', cloneId: c.id }) as CloneCardView).season
      assert.equal(row.season, 1, `clone ${c.id}`)
      if (st.starts === 0) {
        assert.deepEqual(alone(row), { season: 1, clubId: c.clubId, starts: 0, goals: st.goals }, `clone ${c.id}: no start, no average`)
        assert.equal(card.averageRating, null, `clone ${c.id}: the card's season row`)
        idle++
      } else {
        const tenths = Math.round((st.ratingHalves / st.starts) * 5)
        assert.deepEqual(alone(row), { season: 1, clubId: c.clubId, starts: st.starts, goals: st.goals, ratingTenths: tenths }, `clone ${c.id}`)
        assert.equal(row.ratingTenths! / 10, card.averageRating, `clone ${c.id}: the card's season row`)
        rated++
      }
      atSummaryCard.set(c.id, card)
      rowAt.set(c.id, structuredClone(row))
    }
    assert.ok(rated > 0 && idle > 0, `${rated} clones with starts, ${idle} without`)
    finishYouthDraft(s)
    const retired = new Set(w.history.lastRollover!.retired.map((r) => r.cloneId as number))
    assert.ok(retired.size > 0)
    let shown = 0, kept = 0
    for (const [id, was] of atSummaryCard) {
      const living = w.clones[id as CloneId]
      if (living) {
        assert.equal(living.seasonStats.starts, 0)
        const past = (runQuery(s, { type: 'clone', cloneId: id as CloneId }) as CloneCardView).seasons.find((r) => r.season === 1)!
        assert.deepEqual(past, { season: 1, clubId: rowAt.get(id)!.clubId, starts: was.starts, goals: was.goals, averageRating: was.averageRating,
          clubs: was.clubs.map(({ clubId, starts, goals, averageRating }) => ({ clubId, starts, goals, averageRating })) }, `clone ${id}: season 1's past row`)
        shown++
      } else if (retired.has(id)) {
        const record = w.history.retired[id as CloneId]!
        assert.deepEqual(record.seasons[record.seasons.length - 1], rowAt.get(id), `clone ${id}: the record keeps the row`)
        kept++
      }
    }
    assert.ok(shown > 0 && kept > 0, `${shown} cards, ${kept} records`)
  },

  'LIF-038'() {
    // the board keeps the user (boardKeepsUser), so no sacking ends the walk
    const s = createCareer(synthetic, { seed: 'lif-038', userClubId: CLUBS[0], ...testUser(synthetic) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    const w = s.world
    assert.deepEqual(w.phase, { kind: 'summer-window', day: 1 })
    const [second, third, fourth] = [CLUBS[1], CLUBS[2], CLUBS[3]]
    const before = shirts(w)
    const changed = new Set<CloneId>()
    const join = (position: Clone['mainPosition'], from: ClubId): Clone => {
      const c = freeAgents(w).filter((x) => x.mainPosition === position).sort((a, b) => a.id - b.id)[0]
        ?? of(w, from).filter((x) => x.mainPosition === position).sort((a, b) => a.id - b.id)[0]
      assert.ok(c, `a ${position} to join`)
      return c
    }
    // At the second club the goalkeeper who wears 1 moves to the third club.
    const keeper = of(w, second).find((c) => c.shirt === 1)!
    assert.equal(keeper.mainPosition, 'GK', `clone ${keeper.id} wears 1 at the second club`)
    const keeperNumber = roleNumber(w, third, keeper)
    setClub(w, keeper, third)
    assert.equal(keeper.shirt, keeperNumber, `clone ${keeper.id} takes a number of his role at the third club`)
    changed.add(keeper.id)
    // A central midfielder (a free agent, else a clone of the fourth club) joins the second club.
    const midfielder = join('CMF', fourth)
    const midfielderNumber = roleNumber(w, second, midfielder)
    setClub(w, midfielder, second)
    assert.equal(midfielder.shirt, midfielderNumber, `clone ${midfielder.id} takes a number of his role at the second club`)
    assert.ok(midfielderNumber !== 1, `clone ${midfielder.id} does not take the 1 freed at the second club`)
    changed.add(midfielder.id)
    // A goalkeeper joins the second club and takes 1.
    const joiningKeeper = join('GK', fourth)
    const joiningKeeperNumber = roleNumber(w, second, joiningKeeper)
    setClub(w, joiningKeeper, second)
    assert.equal(joiningKeeper.shirt, joiningKeeperNumber, `clone ${joiningKeeper.id} takes a number of his role at the second club`)
    assert.equal(joiningKeeper.shirt, 1, `clone ${joiningKeeper.id} takes 1 at the second club`)
    changed.add(joiningKeeper.id)
    // At a club where 9, 10 and 11 are worn the clone who wears 2 leaves and a centre forward joins.
    const target = CLUBS.find((k) => k !== second && k !== third && [2, 9, 10, 11].every((n) => of(w, k).some((c) => c.shirt === n)))
    assert.ok(target, 'a club where 2, 9, 10 and 11 are worn')
    const leaving = of(w, target).find((c) => c.shirt === 2)!
    setClub(w, leaving, null)
    assert.deepEqual([leaving.clubId, leaving.shirt], [null, null], `clone ${leaving.id} leaves with no number`)
    changed.add(leaving.id)
    const forward = join('CFW', CLUBS.find((k) => k !== target && k !== second && k !== third)!)
    const forwardNumber = roleNumber(w, target, forward)
    setClub(w, forward, target)
    assert.equal(forward.shirt, forwardNumber, `clone ${forward.id} takes a number of his role at the club where 9, 10 and 11 are worn`)
    assert.ok(forwardNumber >= 12, `clone ${forward.id} takes the lowest free number from 12, not 2`)
    changed.add(forward.id)
    // In the window no other clone's number changes.
    const after = shirts(w)
    for (const [id, n] of before) if (!changed.has(id)) assert.equal(after.get(id), n, `clone ${id}`)

    const t = atSummary('lif-038')
    const tw = t.world
    // a contract ending with season 1 ends at the rollover (WM-89), so the clone moved holds one past it
    const moved = of(tw, second).filter((c) => c.contract !== null && c.contract.untilSeason > tw.season).sort((a, b) => a.id - b.id)[0]
    setClub(tw, moved, third)
    assert.deepEqual([moved.clubId, moved.shirt], [third, null], `clone ${moved.id} holds no number at the summary`)
    ok(t, { type: 'continue' })
    assert.equal(tw.clones[moved.id].shirt, null, `clone ${moved.id} holds no number until the rollover's last step`)
    finishYouthDraft(t)
    const assigned = tw.clones[moved.id]
    assert.equal(assigned.clubId, third, `clone ${moved.id} stays at the third club through the rollover`)
    assert.equal(assigned.shirt, roleNumber(tw, third, assigned), `clone ${moved.id} takes a number of his role at the rollover's last step`)
  },

  'LIF-039'() {
    const pack = official(), N = 200
    for (const role of ROLES) {
      // The bank from the pack: the role's DNA in ascending id whose stature is on the WM-14 ladder.
      const bank = [...pack.pack.players]
        .filter((p) => p.role === role && p.statureScore >= WM14.minStature && p.statureScore <= WM14.maxStature)
        .sort((a, b) => a.person - b.person)
      assert.ok(bank.length > 0, `role ${role} has a bank`)
      const share = (pred: (s: number) => boolean) => bank.filter((p) => pred(p.statureScore)).length / bank.length
      const statures = [...new Set(bank.map((p) => p.statureScore))].sort((a, b) => a - b)
      const split = WM37.league.split[role], n = N * split
      const within = (count: number, p: number, what: string) => {
        const se = Math.sqrt((p * (1 - p)) / n)
        assert.ok(Math.abs(count / n - p) <= 4 * se, `${what}: share ${count / n} against ${p} (4 SE ${4 * se})`)
      }
      const high = bank.filter((p) => p.statureScore >= 6.0)
      const blockedHalf = new Set(high.filter((_, i) => i % 2 === 1).map((p) => p.person as DnaId))
      const counts = new Map<number, number>()
      for (let k = 0; k < N; k++) {
        const drawn = drawIntakeDna(pack, role, split, stream('lif-039', 'draw', k), new Set(blockedHalf))
        assert.equal(drawn.length, split, `role ${role} draw ${k} length`)
        for (const dna of drawn) assert.ok(!blockedHalf.has(dna.person as DnaId), `role ${role} draw ${k} drew blocked DNA ${dna.person}`)
        assert.equal(new Set(drawn.map((d) => d.person)).size, drawn.length, `role ${role} draw ${k} has no DNA twice`)
        for (const dna of drawn) counts.set(dna.statureScore, (counts.get(dna.statureScore) ?? 0) + 1)
      }
      for (const s of statures) within(counts.get(s) ?? 0, share((x) => x === s), `role ${role} stature ${s}`)
      // Every DNA of stature 6.5 blocked: 6.5 falls to 6.0, 7.0 being as near and the lower winning.
      const blocked65 = new Set(bank.filter((p) => p.statureScore === 6.5).map((p) => p.person as DnaId))
      const counts65 = new Map<number, number>()
      for (let k = 0; k < N; k++) {
        const drawn = drawIntakeDna(pack, role, split, stream('lif-039', 'draw', k), new Set(blocked65))
        for (const dna of drawn) {
          assert.notEqual(dna.statureScore, 6.5, `role ${role} draw ${k} drew stature 6.5 with every 6.5 blocked`)
          assert.ok(!blocked65.has(dna.person as DnaId), `role ${role} draw ${k} drew blocked DNA ${dna.person}`)
          counts65.set(dna.statureScore, (counts65.get(dna.statureScore) ?? 0) + 1)
        }
        assert.equal(new Set(drawn.map((d) => d.person)).size, drawn.length, `role ${role} draw ${k} has no DNA twice`)
      }
      within(counts65.get(6.0) ?? 0, share((s) => s === 6.0) + share((s) => s === 6.5), `role ${role} stature 6.0 with 6.5 blocked`)
    }
  },
}
