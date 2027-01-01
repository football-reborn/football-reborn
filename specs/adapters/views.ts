// Executes specs/views.tsv against packages/engine (the P3-safe view models of runtime-design §10 and the queries
// of §8.6). Two walks run every query variant at each stop of a career: the 20-club career on the synthetic pack from the
// season-1 draft to season 2's summer window, and the four-league world of the official pack on a cup day and after
// matchday 3; a third stop is the 20-club career without a club. Expected values are read from the world, the pack and
// the engine's primitives (proficiency, toStars, isListed, freeOfRole), never from views.ts.
import assert from 'node:assert/strict'

import { RATING_FIELDS, toStars } from '../../packages/contract/src/index.ts'
import { answer, harnessCareer } from '../../packages/engine/harness/metrics.ts'
import {
  ATTRS, CATEGORY_OF, FORBIDDEN_KEYS, SLOTS, VIEW_KEYS, VISIBLE_CATEGORIES, WM15, WM18, WM39, WM41, WM91, WM92, WM136,
  applyCommand, assertViewShape, wageRoomK, buildDerived, buildPackIndex, categoryStars, createCareer, cupDateMatches, cupState, demand, draftTurn, eventView, eventViews, fixtureList, freeOfRole, managersOf, marketDay,
  FORMATION_IDS, foldName, learnedLevel, pendingDecisions, validateLineup, proficiency, roundRole, runQuery, slotValue, squadProblems, standings, startPopularity, tieOf, weightedHeritage, worldHash,
  type Clone, type CloneId, type CloneName, type ClubId, type CoachRecord, type Command, type CupId, type EngineEvent, type Lineup, type PackIndex, type Phase, type Query, type SeasonRow,
  type SeasonStats, type Session, type Slot, type World,
} from '../../packages/engine/src/index.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { vis030 } from '../../packages/engine/test/lively-market-rows.ts'
import { vis031 } from '../../packages/engine/test/pre-agreement-rows.ts'
import { vis032, vis037 } from '../../packages/engine/test/probable-lineup-rows.ts'
import { vis033 } from '../../packages/engine/test/rumours-rows.ts'
import { acceptOnceCovered, vis036 } from '../../packages/engine/test/answers-rows.ts'
import { vis038 } from '../../packages/engine/test/suspension-rows.ts'
import { vis039 } from '../../packages/engine/test/reveal-rows.ts'
import { almanacClubs, official } from './draft.ts'
import { rollovers } from './coaches.ts'
import { vis029 } from '../../packages/engine/test/followed-rows.ts'
import { vis043 } from '../../packages/engine/test/club-kits-rows.ts'

interface LegendList { total: number; rows: { dnaId: number; knownAs: string }[] }
const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const ROLES = ['P', 'D', 'M', 'F'] as const
const SORT_KEYS = ['age', 'condition', 'marketValue', 'wage', 'contractEnd', ...VISIBLE_CATEGORIES]
const INTANGIBLES = ATTRS.filter((a) => CATEGORY_OF[a] === 'intangibles')
// no Almanac view carries a star, a rating, stature or a pack ability, at any depth (P3, DEC-36)
const ALMANAC_BANNED = new Set(['stars', 'rating', 'averageRating', 'statureScore', 'categories', 'subAttributes', ...RATING_FIELDS])

type Obj = Record<string, unknown>
interface Ran { query: unknown; result: Obj }
interface Stop { label: string; snap: Session; ran: Ran[] }
interface Walk { stops: Stop[]; events: Obj[]; at: Map<string, Stop> }

const copyOf = (pack: PackIndex, world: World): Session => {
  const w = structuredClone(world)
  return { pack, world: w, derived: buildDerived(w), journal: [], version: 0, boardKeepsUser: true }
}
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
/** Every plain object of a value with its path. */
function* objects(value: unknown, path = ''): Generator<[Obj, string]> {
  if (Array.isArray(value)) for (let i = 0; i < value.length; i++) yield* objects(value[i], `${path}[${i}]`)
  else if (isObj(value)) {
    yield [value, path]
    for (const [k, v] of Object.entries(value)) yield* objects(v, `${path}.${k}`)
  }
}
function* strings(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value
  else if (Array.isArray(value)) for (const v of value) yield* strings(v)
  else if (isObj(value)) for (const v of Object.values(value)) yield* strings(v)
}
const byName = (a: CloneName, b: CloneName): number =>
  a.firstName !== b.firstName ? (a.firstName < b.firstName ? -1 : 1) : a.dnaCode !== b.dnaCode ? (a.dnaCode < b.dnaCode ? -1 : 1) : a.generation - b.generation
const rowsOf = (value: unknown): Obj[] => [...objects(value)].filter(([o]) => o.kind === 'clone-row').map(([o]) => o)
const cardsOf = (value: unknown): Obj[] => [...objects(value)].filter(([o]) => o.kind === 'clone-card').map(([o]) => o)
const userClones = (w: World): Clone[] => Object.values(w.clones).filter((c) => c.clubId !== null && c.clubId === w.userClubId).sort((a, b) => a.id - b.id)

function ok(s: Session, cmd: Command, events: Obj[]): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  for (const e of eventViews(s, r.events)) events.push(e as unknown as Obj)   // as the game's worker reads them
  return r.events
}

/** Every query variant of §8.6 at this point of the career, valid ones and rejected ones. */
function variants(s: Session, heavy: boolean): unknown[] {
  const w = s.world, user = w.userClubId
  const division = w.userClubId === null ? 0 : w.divisions.findIndex((v) => v.clubIds.includes(w.userClubId!))
  const other = w.divisions[division].clubIds.find((k) => k !== user)!
  const club = user ?? other
  const mine = Object.values(w.clones).filter((c) => c.clubId === club).sort((a, b) => a.id - b.id)
  const theirs = Object.values(w.clones).filter((c) => c.clubId === other).sort((a, b) => a.id - b.id)
  const free = Object.values(w.clones).filter((c) => c.clubId === null).sort((a, b) => a.id - b.id)
  const academy = mine.find((c) => c.contract?.academy)
  const results = w.seasonState.divisions[division].results
  const played = results.reduce((m, r, i) => (r ? Math.max(m, Math.floor(i / 10) + 1) : m), 0)
  const playedIndex = results.findIndex((r) => r !== null)
  const cups = w.leagues.map((_, league) => ({ kind: 'league', league })).concat([{ kind: 'continental', cup: 0 }, { kind: 'continental', cup: 1 }] as never[])
  // the first played cup match of the world, else a cup query the engine rejects not-played
  let cupMatch: unknown = { type: 'match-result', cup: { kind: 'continental', cup: 0 }, date: 1, homeId: 1, awayId: 2 }
  let foundCup = false
  let lastCupDate = 0
  for (const cup of cups as CupId[]) {
    const st = cupState(w, cup)
    if (!st) continue
    for (let date = 1; date <= WM136.final; date++) {
      const matches = cupDateMatches(st, date)
      const m = matches.find((x) => x.result)
      if (m && !foundCup) { cupMatch = { type: 'match-result', cup, date, homeId: m.homeId, awayId: m.awayId }; foundCup = true }
      if (m) lastCupDate = Math.max(lastCupDate, date)
    }
  }
  return [
    { type: 'clubs' }, { type: 'draft' }, { type: 'career' },
    { type: 'squad', clubId: club }, { type: 'squad', clubId: other },
    ...SORT_KEYS.flatMap((key) => ['asc', 'desc'].map((dir) => ({ type: 'squad', clubId: club, sort: { key, dir } }))),
    { type: 'squad', clubId: club, filter: { role: 'D' } }, { type: 'squad', clubId: club, filter: { position: 'CDF' } },
    ...[mine[0], mine[mine.length - 1], theirs[0], free[0], academy].filter((c) => c !== undefined).map((c) => ({ type: 'clone', cloneId: c.id })),
    { type: 'lineup' }, { type: 'probable-lineup', clubId: other }, { type: 'probable-lineup', clubId: club }, 
    { type: 'club-kits', clubId: club }, 
    ...[0, 5, 10].map((slotIndex) => ({ type: 'slot-candidates', slotIndex })), { type: 'slot-candidates', slotIndex: 8, formation: '4-3-3' },
    { type: 'standings' }, { type: 'standings', division }, { type: 'fixtures' }, { type: 'fixtures', matchday: 1 }, { type: 'scorers' },
    { type: 'matchday-result', matchday: 1 }, { type: 'matchday-result', matchday: Math.max(1, played) },
    { type: 'cup-day-result', date: lastCupDate || 1 },
    { type: 'match-result', division, index: playedIndex >= 0 ? playedIndex : 0 }, cupMatch, 
    { type: 'market', filter: { clubId: null } }, { type: 'market', filter: { role: 'F', maxAge: 25, clubId: other } },
    ...(heavy ? [{ type: 'market', filter: {} }, { type: 'market', filter: { listedOnly: true } }] : []),
    { type: 'negotiations' }, { type: 'transfers' }, { type: 'transfers', window: 'summer' }, { type: 'transfers', season: 1, clubId: club },
    { type: 'finances' }, { type: 'finances', clubId: other }, { type: 'contracts' },
    { type: 'season-summary' }, { type: 'retirements' }, { type: 'youth-draft' }, { type: 'history' }, { type: 'newspaper' },
    ...cups.map((cup) => ({ type: 'cup', cup })),
    // the Almanacs, a legend of a clone of the user's club, the first coach of the pack and a retired clone when the career holds one
    { type: 'legends', text: '', who: 'players' }, { type: 'legends', text: 'synthetic 1', who: 'players' }, { type: 'legends', text: '', who: 'coaches' },
    { type: 'world-almanac', text: '' },
    ...(mine[0] ? [{ type: 'legend', dnaId: mine[0].dnaId }] : []), { type: 'legend', dnaId: s.pack.coachDnaIds[0] },
    ...Object.keys(w.history.retired).slice(0, 1).map((id) => ({ type: 'retired-clone', cloneId: Number(id) })),
    { type: 'coach-almanac', text: '' }, ...(w.history.retiredCoaches ?? []).slice(0, 1).map(() => ({ type: 'retired-coach', record: 0 })), 
    // rejected
    { type: 'legend', dnaId: -5 }, { type: 'retired-clone', cloneId: -1 }, { type: 'retired-coach', record: -1 },
    { type: 'legends', text: 'x'.repeat(61), who: 'players' }, { type: 'legends', text: '', who: 'referees' },
    { type: 'nope' }, { type: 'squad', clubId: -1 }, { type: 'clone', cloneId: -1 }, { type: 'squad', clubId: club, sort: { key: 'strength', dir: 'asc' } },
    { type: 'market', filter: 3 }, { type: 'standings', division: 99 }, { type: 'matchday-result', matchday: 0 }, { type: 'cup-day-result', date: 0 }, { type: 'cup', cup: { kind: 'league', league: 9 } },
    { type: 'slot-candidates', slotIndex: 11 }, { type: 'transfers', window: 'spring' },
    { type: 'match-state' },   // no followed match is open at any stop of the walk
    { type: 'season-summary', division: 99 }, 
  ]
}

/** VIS-010 on every query: worldHash, version and journal as before it. */
function run(s: Session, query: unknown): Obj {
  const before = { hash: worldHash(s.world), version: s.version, journal: s.journal.length }
  const result = runQuery(s, query as Query) as unknown as Obj
  assert.deepEqual({ hash: worldHash(s.world), version: s.version, journal: s.journal.length }, before, `${JSON.stringify(query)} changed the session`)
  return result
}

function stopAt(walk: Walk, s: Session, label: string, heavy = true): Stop {
  const snap = copyOf(s.pack, s.world)
  const stop: Stop = { label, snap, ran: variants(s, heavy).map((query) => ({ query, result: run(s, query) })) }
  walk.stops.push(stop)
  walk.at.set(label, stop)
  return stop
}

/** Answers what the engine waits on: the AI's lineup and youth pick, the first offer, and walks away from a negotiation. */
function resolve(s: Session, events: Obj[]): void {
  for (let d = pendingDecisions(s)[0]; d; d = pendingDecisions(s)[0]) {
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId }, events)
    else ok(s, answer(s), events)
  }
}
/** One step of the calendar after the decisions are answered. */
function step(s: Session, events: Obj[]): void {
  resolve(s, events)
  const p = s.world.phase
  if (p.kind === 'summer-window' || p.kind === 'winter-window') ok(s, { type: 'advance-window-day' }, events)
  else if (p.kind === 'matchday') ok(s, { type: 'play-matchday' }, events)
  else if (p.kind === 'cup-day') ok(s, { type: 'play-cup-day' }, events)
  else if (p.kind === 'season-end' && p.stage.name === 'summary') ok(s, { type: 'continue' }, events)
  else throw new Error(`no step from ${JSON.stringify(p).slice(0, 80)}`)
}
const until = (s: Session, events: Obj[], done: (w: World) => boolean): void => {
  for (let n = 0; !done(s.world); n++) {
    assert.ok(n < 400, 'the walk did not reach its stop')
    step(s, events)
  }
}

let walked: Walk | null = null
function walk(): Walk {
  if (walked) return walked
  const w: Walk = { stops: [], events: [], at: new Map() }
  // the board keeps the user (boardKeepsUser), so no sacking ends the walk
  const s = createCareer(synthetic, { seed: 'vis-001', userClubId: synthetic.league.clubIds[0], ...testUser(synthetic) })
  assert.ok(!('error' in s), JSON.stringify(s))
  stopAt(w, s, 'draft-start')
  ok(s, { type: 'auto-draft-pick' }, w.events)
  stopAt(w, s, 'draft-after-pick')
  ok(s, { type: 'auto-complete-draft' }, w.events)
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  stopAt(w, s, 'summer-1')
  const user = s.world.userClubId!
  const target = Object.values(s.world.clones).filter((c) => c.clubId !== null && c.clubId !== user && !c.contract?.academy).sort((a, b) => a.id - b.id)[0]
  ok(s, { type: 'open-negotiation', cloneId: target.id, feeK: target.marketValueK }, w.events)
  ok(s, { type: 'advance-window-day' }, w.events)
  stopAt(w, s, 'summer-2')
  until(s, w.events, (x) => x.phase.kind === 'matchday')
  stopAt(w, s, 'matchday-1')
  until(s, w.events, (x) => x.phase.kind === 'matchday' && x.phase.next === 3)
  stopAt(w, s, 'matchday-3')
  until(s, w.events, (x) => x.phase.kind === 'winter-window')
  stopAt(w, s, 'winter-1', false)
  until(s, w.events, (x) => x.phase.kind === 'season-end')
  stopAt(w, s, 'summary')
  ok(s, { type: 'continue' }, w.events)
  const after = s.world.phase as Phase
  if (after.kind === 'season-end' && after.stage.name === 'youth-draft') {
    stopAt(w, s, 'youth-draft', false)
    until(s, w.events, (x) => x.phase.kind === 'summer-window')
  }
  stopAt(w, s, 'season-2', false)
  // the user without a club, from summer-window day 1
  const none = copyOf(synthetic, w.at.get('summer-1')!.snap.world)
  none.world.userClubId = null
  none.world.noClub = { league: 0, offers: [{ offerId: 12, clubId: synthetic.league.clubIds[5] }, { offerId: 13, clubId: synthetic.league.clubIds[6] }] }
  stopAt(w, none, 'no-club', false)
  // the four-league world of the official pack after matchday 3: cups, divisions and managers
  const pack = official()
  const four = harnessCareer(pack, 'vis-four', almanacClubs())
  until(four, w.events, (x) => x.phase.kind === 'cup-day')
  stopAt(w, four, 'four-cup-day', false)   // WM-262
  until(four, w.events, (x) => x.phase.kind === 'matchday' && x.phase.next === 4)
  stopAt(w, four, 'four-matchday-4', false)
  return (walked = w)
}

const all = (): { stop: Stop; ran: Ran }[] => walk().stops.flatMap((stop) => stop.ran.map((ran) => ({ stop, ran })))
const kindOf = (q: unknown): string => {
  const t = (q as Obj).type as string
  return ({ clubs: 'club-list', clone: 'clone-card', legends: 'legend-list', legend: 'legend-page' } as Record<string, string>)[t] ?? t
}

export const rows: RowExecutors = {
  'VIS-030': vis030,   // the listing on the card and the squad row
  'VIS-031': vis031,   // the views of pending transfers
  'VIS-032': vis032,   // the pre-match's probable lineup
  'VIS-033': vis033,   // a window day's rumours
  'VIS-036': () => { vis036(); acceptOnceCovered() },   // the answers to the user's own talks, and Accept's check
  'VIS-037': vis037,   // and its bench
  'VIS-038': vis038,   // a clone's suspension in the squad and lineup views
  'VIS-039': vis039,   // the reveal's level on an immediate completion or a later arrival of the user's purchase or signing
  'VIS-043': vis043,   // a club's home and away kits
  'VIS-001'() {
    const kinds = new Set<string>()
    for (const { stop, ran } of all()) {
      const { query, result } = ran
      const where = `${stop.label} ${JSON.stringify(query)}`
      assert.ok(result.kind === kindOf(query) || result.kind === 'query-rejected', `${where}: kind ${String(result.kind)}`)
      assert.deepEqual(Object.keys(result).sort(), [...VIEW_KEYS[result.kind as keyof typeof VIEW_KEYS]].sort(), where)
      assert.doesNotThrow(() => assertViewShape(result), where)
      kinds.add(String(result.kind))
    }
    // every view kind of §8.6 that the engine holds came back at least once, and so did a rejection
    for (const k of ['club-list', 'career', 'squad', 'clone-card', 'lineup', 'slot-candidates', 'standings', 'fixtures', 'scorers', 'matchday-result', 'cup-day-result', 'match-result', 'market',
      'negotiations', 'transfers', 'finances', 'contracts', 'season-summary', 'retirements', 'youth-draft', 'history', 'draft', 'cup', 'newspaper', 'query-rejected',
      'legend-list', 'legend-page', 'world-almanac', 'retired-clone', 'coach-almanac']) {
      assert.ok(kinds.has(k), `no ${k} view in the walk`)
    }
    const s = walk()
    assert.ok(s.events.length > 0)
    for (const e of s.events) assert.doesNotThrow(() => assertViewShape(e), JSON.stringify(e).slice(0, 200))
    const rejected = all().filter(({ ran }) => ran.result.kind === 'query-rejected').map(({ ran }) => ran.result.code)
    for (const code of ['unknown-query', 'unknown-club', 'unknown-clone', 'invalid-sort', 'invalid-filter', 'unknown-division', 'unknown-matchday', 'unknown-cup', 'invalid-slot', 'wrong-phase', 'no-club', 'unknown-legend', 'not-played']) {
      assert.ok(rejected.includes(code), `no ${code} rejection`)
    }
  },

  'VIS-002'() {
    const values: unknown[] = [...all().map(({ ran }) => ran.result), ...walk().events]
    for (const v of values) {
      for (const [o, path] of objects(v)) {
        for (const key of Object.keys(o)) {
          if (!FORBIDDEN_KEYS.includes(key)) continue
          // DEC-37, G367: the reveal's level on the draft's pick, an arrival's transfer-news and an immediate completion's negotiation update (VIS-039 reads its values)
          assert.ok(key === 'reveal' && (o.type === 'draft-picked' || o.type === 'transfer-news' || o.type === 'negotiation-updated'), `${path}.${key}`)
        }
      }
    }
    for (const k of ['primeShift', 'longevityShift', 'e30', 'form', 'potential', 'hidden', 'ambition', 'statureScore']) assert.ok(FORBIDDEN_KEYS.includes(k), k)
    const stop = walk().at.get('summer-2')!
    const squad = stop.ran.find(({ query, result }) => (query as Obj).type === 'squad' && result.kind === 'squad')!.result
    const negotiations = stop.ran.find(({ result }) => result.kind === 'negotiations')!.result
    assert.ok((negotiations.items as Obj[]).length > 0, 'an open negotiation at summer-window day 2')
    const event = walk().events.find((e) => e.type === 'matchday-played')!
    for (const key of FORBIDDEN_KEYS) {
      const a = structuredClone(squad), b = structuredClone(squad), c = structuredClone(negotiations), d = structuredClone(event)
      ;((a.rows as Obj[])[0])[key] = 1
      ;(((b.rows as Obj[])[0].categories as Obj[])[0])[key] = 1
      ;((c.items as Obj[])[0])[key] = 1
      d[key] = 1
      for (const bad of [a, b, c, d]) assert.throws(() => assertViewShape(bad), new RegExp(key))
    }
  },

  'VIS-003'() {
    // every stars field is a half-step: assertViewShape checks each one (VIS-001); the canary checks that none reads an Intangible
    const base = walk().at.get('summer-1')!.snap.world
    const canary = userClones(base).find((c) => !c.contract?.academy)!
    const raw = structuredClone(syntheticRuntimePack())
    raw.players.find((p) => p.person === canary.dnaId)!.statureScore = 7
    const pack = buildPackIndex(raw, 'canary')
    const views = (pattern: number[]) => {
      const s = copyOf(pack, base)
      const c = s.world.clones[canary.id]
      INTANGIBLES.forEach((a, i) => (c.potential[ATTRS.indexOf(a)] = pattern[i]))
      s.derived = buildDerived(s.world)
      const card = runQuery(s, { type: 'clone', cloneId: canary.id }) as unknown as Obj
      const squad = runQuery(s, { type: 'squad', clubId: base.userClubId! }) as unknown as Obj
      const row = (squad.rows as Obj[]).find((r) => r.cloneId === canary.id)
      const slots = [0, 5, 10].map((slotIndex) => runQuery(s, { type: 'slot-candidates', slotIndex }))
      for (const v of [card, squad, ...slots]) assertViewShape(v)
      // every card of the user's clones holds a renewal prompt, and its wage is WM-96's demand, which reads
      // Ambition by design; it is checked against demand() and left out of the comparison
      const renewal = card.renewal as Obj | null
      if (!renewal) return { card, row, slots }
      assert.equal(renewal.demandWageK, demand(s.world, s.derived, canary.id).wageK, 'the renewal prompt asks WM-96\'s demand')
      return { card: { ...card, renewal: { ...renewal, demandWageK: 'WM-96' } }, row, slots }
    }
    const a = views([251, 241, 233, 227, 211, 199, 193, 181, 173, 167])
    const b = views([7, 17, 27, 37, 47, 57, 67, 77, 87, 97])
    assert.deepEqual(a, b)
    assert.ok(!('statureScore' in a.card) && !('ownSquad' in a.card), 'no stature on the card (DEC-88)')
  },

  'VIS-004'() {
    let young = 0, old = 0
    for (const { stop, ran } of all()) {
      const w = stop.snap.world
      for (const row of rowsOf(ran.result)) {
        const c = w.clones[row.cloneId as CloneId]
        const current = stop.snap.derived.clones.get(c.id)!.current
        assert.deepEqual(row.categories, VISIBLE_CATEGORIES.map((category) => ({ category, stars: categoryStars(current, category) })), `${stop.label} clone ${c.id}`)
        if (w.season - c.birthSeason <= 21) young++
        else old++
      }
    }
    assert.ok(young > 0 && old > 0, `${young} young and ${old} older rows`)
  },

  'VIS-005'() {
    const s = walk().at.get('summer-1')!.snap, w = s.world
    const ai = Object.values(w.clones).find((c) => c.clubId !== null && c.clubId !== w.userClubId)!
    const free = Object.values(w.clones).find((c) => c.clubId === null)!
    const clones = [...userClones(w), ai, free]
    assert.ok(clones.some((c) => c.contract?.academy), 'an academy clone')
    const visible = ATTRS.filter((a) => CATEGORY_OF[a] !== 'intangibles')
    assert.equal(visible.length, 50)
    for (const c of clones) {
      const card = runQuery(s, { type: 'clone', cloneId: c.id }) as unknown as Obj
      const current = s.derived.clones.get(c.id)!.current
      assert.deepEqual(card.subAttributes, visible.map((key) => ({ key, stars: toStars(current[ATTRS.indexOf(key)]) })))
      assert.ok(!(card.subAttributes as Obj[]).some((x) => INTANGIBLES.includes(x.key as never)))
      assert.deepEqual(card.proficiency, SLOTS.map((slot) => ({ slot, level: proficiency(c, slot), learned: learnedLevel(c, slot) })))
    }
  },

  'VIS-006'() {
    const s = copyOf(synthetic, walk().at.get('summer-1')!.snap.world), user = s.world.userClubId!
    const value = (r: Obj, key: string): number =>
      key === 'age' ? r.age as number : key === 'condition' ? r.condition as number : key === 'marketValue' ? r.marketValueK as number
        : key === 'wage' ? (r.wageK as number | null) ?? 0 : key === 'contractEnd' ? (r.contractEnd as number | null) ?? 0
          : (r.categories as Obj[]).find((c) => c.category === key)!.stars as number
    for (const key of SORT_KEYS) {
      for (const dir of ['asc', 'desc'] as const) {
        const v = run(s, { type: 'squad', clubId: user, sort: { key, dir } })
        assert.equal(v.kind, 'squad', key)
        const list = v.rows as Obj[]
        assert.equal(list.length, userClones(s.world).length)
        for (let i = 1; i < list.length; i++) {
          const d = (value(list[i], key) - value(list[i - 1], key)) * (dir === 'asc' ? 1 : -1)
          assert.ok(d > 0 || (d === 0 && byName(list[i - 1].name as CloneName, list[i].name as CloneName) < 0), `${key} ${dir} at ${i}`)
        }
      }
    }
    for (const sort of [{ key: 'strength', dir: 'asc' }, { key: 'overall', dir: 'desc' }, { key: 'stars', dir: 'desc' }, { key: 'rating', dir: 'desc' },
      { key: 'averageRating', dir: 'asc' }, { key: 'slotValue', dir: 'desc' }, { key: 'age', dir: 'up' }, 'age']) {
      assert.deepEqual(run(s, { type: 'squad', clubId: user, sort }), { kind: 'query-rejected', code: 'invalid-sort' }, JSON.stringify(sort))
    }
    for (const filter of [{ role: 'X' }, { position: 'LW' }, 'D']) {
      assert.deepEqual(run(s, { type: 'squad', clubId: user, filter }), { kind: 'query-rejected', code: 'invalid-filter' }, JSON.stringify(filter))
    }
  },

  'VIS-007'() {
    const s = walk().at.get('summer-1')!.snap, w = s.world
    const own = userClones(w)   // the academy clones included
    let differs = 0
    for (const formation of [w.clubs[w.userClubId!].lineup?.formation ?? '4-4-2', '4-3-3'] as const) {
      const slots = WM18.formations[formation] as readonly Slot[]
      slots.forEach((slot, slotIndex) => {
        const v = runQuery(s, { type: 'slot-candidates', slotIndex, formation }) as unknown as Obj
        const got = (v.candidates as Obj[]).map((x) => (x.row as Obj).cloneId as CloneId)
        const want = [...own].sort((a, b) => proficiency(b, slot) - proficiency(a, slot) || byName(a.name, b.name)).map((c) => c.id)
        assert.deepEqual(got, want, `${formation} ${slot}`)
        assert.deepEqual((v.candidates as Obj[]).map((x) => x.level), want.map((id) => proficiency(w.clones[id], slot)))
        assert.deepEqual((v.candidates as Obj[]).map((x) => x.learned), want.map((id) => learnedLevel(w.clones[id], slot)))
        const k = SLOTS.indexOf(slot)
        const byValue = [...own].sort((a, b) => s.derived.clones.get(b.id)!.slotValues[k] - s.derived.clones.get(a.id)!.slotValues[k] || a.id - b.id).map((c) => c.id)
        if (JSON.stringify(byValue) !== JSON.stringify(want)) differs++
      })
      assert.deepEqual(runQuery(s, { type: 'slot-candidates', slotIndex: slots.length, formation }), { kind: 'query-rejected', code: 'invalid-slot' })
    }
    assert.ok(differs > 0, 'the candidates follow the slot values on every slot')
  },

  'VIS-008'() {
    let named = 0
    for (const { stop, ran } of all()) {
      const w = stop.snap.world, pack = stop.snap.pack
      for (const [o, path] of objects(ran.result)) {
        if (!isObj(o.name) || (typeof o.cloneId !== 'number' && typeof o.coachId !== 'number')) continue
        // the user's manager (the career's `manager`) is the clone of pack coach `coachId`, held on the world, not among the coach clones
        const user = 'retired' in o ? w.userManager ?? w.retiredManager : undefined
        if (user) assert.equal(o.coachId, user.coachId, `${stop.label} ${path}`)
        const holder = user ?? (typeof o.coachId === 'number' && !('cloneId' in o)
          ? w.coaches![o.coachId as never]
          : w.clones[o.cloneId as CloneId] ?? w.history.retired[o.cloneId as CloneId])
        if (!holder && o.kind === 'discard') continue   // a discarded academy clone leaves no record (WM-148): its name comes with the news item
        assert.ok(holder, `${stop.label} ${path}`)
        assert.deepEqual(o.name, {
          firstName: holder.name.firstName, dnaCode: holder.name.dnaCode, generation: holder.name.generation,
          dnaName: pack.personById.get(holder.dnaId)?.knownAs ?? null,
          // the prime year belongs to the player: a manager who also has a player's profile shows none
          dnaPrimeYear: typeof o.coachId === 'number' ? null : pack.dnaById.get(holder.dnaId)?.primeYear ?? null,
        }, `${stop.label} ${path}`)
        named++
      }
    }
    assert.ok(named > 1000, `${named} names`)
    // a DNA missing from the pack: the clone keeps its name, the DNA's name and prime year are null (DEC-12)
    const base = walk().at.get('summer-1')!.snap.world
    const clone = userClones(base).find((c) => !c.contract?.academy)!
    const raw = structuredClone(syntheticRuntimePack())
    raw.people = raw.people.filter((p) => p.id !== clone.dnaId)
    raw.players = raw.players.filter((p) => p.person !== clone.dnaId)
    const s = copyOf(buildPackIndex(raw, 'missing'), base)
    const lost = { firstName: clone.name.firstName, dnaCode: clone.name.dnaCode, generation: clone.name.generation, dnaName: null, dnaPrimeYear: null }
    const card = runQuery(s, { type: 'clone', cloneId: clone.id }) as unknown as Obj
    assertViewShape(card)
    assert.deepEqual((card.row as Obj).name, lost)
    const squad = runQuery(s, { type: 'squad', clubId: base.userClubId! }) as unknown as Obj
    assert.deepEqual((squad.rows as Obj[]).find((r) => r.cloneId === clone.id)!.name, lost)
    ok(s, { type: 'auto-pick-lineup', rotation: false }, [])
    const lineup = runQuery(s, { type: 'lineup' }) as unknown as Obj
    const starter = (lineup.starters as Obj[]).find((x) => x.cloneId === clone.id)
    if (starter) assert.deepEqual(starter.name, lost)
  },

  'VIS-009'() {
    let money = 0
    for (const { stop, ran } of all()) {
      for (const [o, path] of objects(ran.result)) {
        for (const [k, v] of Object.entries(o)) {
          if (!/K$/.test(k) || v === null) continue
          assert.ok(Number.isInteger(v), `${stop.label} ${path}.${k} = ${String(v)}`)
          money++
        }
      }
    }
    assert.ok(money > 1000, `${money} money fields`)
    const stop = walk().at.get('youth-draft')
    assert.ok(stop, 'the youth draft stopped on the user\'s turn')
    const v = stop.ran.find(({ result }) => result.kind === 'youth-draft')!.result
    const prospects = v.prospects as Obj[]
    assert.ok(prospects.length > 1)
    for (let i = 1; i < prospects.length; i++) {
      const a = prospects[i - 1], b = prospects[i]
      const d = ROLES.indexOf(b.role as never) - ROLES.indexOf(a.role as never)
      assert.ok(d > 0 || (d === 0 && byName(a.name as CloneName, b.name as CloneName) < 0), `prospect ${i}`)
    }
    for (const p of prospects) assert.ok((p.categories as Obj[]).every((c) => !('projected' in c)))
    const phase = stop.snap.world.phase
    assert.ok(phase.kind === 'season-end' && phase.stage.name === 'youth-draft')
    assert.deepEqual(new Set(prospects.map((p) => p.cloneId)), new Set(phase.stage.draft.prospects))
  },

  'VIS-010'() {
    // run() checks every query of both walks; here every variant once more on a copy, so the row also fails on its own
    const s = copyOf(synthetic, walk().at.get('summer-2')!.snap.world)
    s.version = 7
    for (const q of variants(s, true)) run(s, q)
    assert.ok(all().length > 500, `${all().length} queries`)
  },

  'VIS-011'() {
    const stop = walk().at.get('matchday-3')!, w = stop.snap.world
    // WM-275: the walk cards the lowest ids of each squad, and on vis-001-1 all five sat out matchdays 1 and 2 once club 102
    // took keeper 20 on loan; the card of the user's first clone with a start is read too, so averageRating is checked once not null
    const starter = Object.values(w.clones).filter((c) => c.clubId === w.userClubId && c.seasonStats.starts > 0).sort((a, b) => a.id - b.id)[0]
    const query = { type: 'clone', cloneId: starter.id }
    const read = [...stop.ran, { query, result: run(stop.snap, query) }]
    let rows = 0, cards = 0
    for (const ran of read) {
      for (const row of rowsOf(ran.result)) {
        const c = w.clones[row.cloneId as CloneId]
        assert.ok(Number.isInteger(row.condition) && (row.condition as number) >= 0 && (row.condition as number) <= 100)
        assert.equal(row.condition, Math.round(c.condition))
        rows++
      }
      for (const card of cardsOf(ran.result)) {
        const c = w.clones[(card.row as Obj).cloneId as CloneId], st = c.seasonStats
        const { clubs, ...season } = card.season as Obj   // the split by club: LIF-037, VIS-042
        assert.ok(Array.isArray(clubs))
        assert.deepEqual(season, {
          starts: st.starts, goals: st.goals, averageRating: st.starts ? Math.round(st.ratingHalves / st.starts * 5) / 10 : null, won: st.won, drawn: st.drawn, lost: st.lost,
        })
        const career = card.career as Obj, seasons = card.seasons as Obj[]   // The average: VIS-042
        assert.deepEqual({ starts: career.starts, goals: career.goals }, { starts: c.careerStats.starts, goals: c.careerStats.goals })
        assert.deepEqual(seasons.map((r) => ({ season: r.season, clubId: r.clubId, starts: r.starts, goals: r.goals })), c.seasons.map((r) => ({ season: r.season, clubId: r.clubId, starts: r.starts, goals: r.goals })))
        cards++
      }
    }
    assert.ok(cards > 0 && rows > 0)
    assert.ok(read.some(({ result }) => cardsOf(result).some((card) => (card.season as Obj).averageRating !== null)), 'a card with an average rating')
    for (const { ran } of all()) {
      for (const [o, path] of objects(ran.result)) {
        for (const k of ['growthYears', 'declineDelay', 'experience', 'load', 'matchFactor', 'development']) assert.ok(!(k in o), `${path}.${k}`)
      }
    }
  },

  'VIS-012'() {
    let ratings = 0
    for (const { stop, ran } of all()) {
      for (const [o, path] of objects(ran.result)) {
        // the newspaper's user-match item names its starters' ratings (NWS-008)
        const news = ran.result.kind === 'newspaper' && /^\.issue\.(lead|sections\[\d+\]\.items\[\d+\])\.ratings\[\d+\]$/.test(path)
        // the user's cup match of the date (own) and his friendly (own) carry their ratings for his match's summary
        const own = (ran.result.kind === 'matchday-result' && /^\.fixtures\[\d+\]\.ratings\[\d+\]$/.test(path))
          || (ran.result.kind === 'cup-day-result' && /^\.own\.ratings\[\d+\]$/.test(path))
          || (ran.result.kind === 'friendly-result' && /^\.own\.ratings\[\d+\]$/.test(path))
          || (ran.result.kind === 'match-result' && /^\.fixture\.ratings\[\d+\]$/.test(path))   // a played match's stored result
        if ('rating' in o) assert.ok(own || news, `${stop.label} ${path}`)
        // the card's past seasons and Career row, and a retired clone's record (its seasons and totals), carry an average too
        const average = (ran.result.kind === 'clone-card' && /^\.(season|career|seasons\[\d+\])$/.test(path))
          || (ran.result.kind === 'retired-clone' && /^\.(seasons\[\d+\]|totals)$/.test(path))
        if ('averageRating' in o) assert.ok(average, `${stop.label} ${ran.result.kind}${path}`)
      }
      if (ran.result.kind === 'cup-day-result') {
        const w = stop.snap.world
        // own is the user's match among the date's cup matches, with the same score
        const own = ran.result.own as Obj | null
        if (own) {
          assert.ok(own.homeId === w.userClubId || own.awayId === w.userClubId, `${stop.label} cup-day-result own`)
          const m = (ran.result.cups as Obj[]).flatMap((c) => c.matches as Obj[]).find((x) => x.homeId === own.homeId && x.awayId === own.awayId)
          assert.deepEqual(m && [m.homeGoals, m.awayGoals], [own.homeGoals, own.awayGoals], `${stop.label} cup-day-result own score`)
        }
      }
      if (ran.result.kind !== 'matchday-result') continue
      const w = stop.snap.world, division = ran.result.division as number, matchday = ran.result.matchday as number
      const results = w.seasonState.divisions[division].results
      const want = fixtureList(w, division).filter((x) => x.matchday === matchday && results[x.index])
      assert.deepEqual((ran.result.fixtures as Obj[]).map((f) => [f.homeId, f.awayId]), want.map((x) => [x.homeId, x.awayId]), `${stop.label} matchday ${matchday}`)
      for (const f of ran.result.fixtures as Obj[]) {
        const r = results[want.find((x) => x.homeId === f.homeId)!.index]!
        assert.deepEqual([f.homeGoals, f.awayGoals], [r.homeGoals, r.awayGoals])
        assert.equal((f.ratings as Obj[]).length, r.ratings.home.length + r.ratings.away.length)
        const slots = WM18.formations[r.lineups.home.formation]
        r.lineups.home.starters.forEach((id, i) => assert.deepEqual([(f.ratings as Obj[])[i].cloneId, (f.ratings as Obj[])[i].slot, (f.ratings as Obj[])[i].rating], [id, slots[i], r.ratings.home[i]]))
        ratings += (f.ratings as Obj[]).length
      }
    }
    assert.ok(ratings > 0)
    for (const label of ['draft-start', 'draft-after-pick']) {
      const stop = walk().at.get(label)!, w = stop.snap.world
      const v = stop.ran.find(({ result }) => result.kind === 'draft')!.result
      const phase = w.phase
      assert.ok(phase.kind === 'draft')
      const turn = draftTurn(w, phase.draft)!
      const role = turn.role
      assert.equal(v.role, role)
      assert.equal(v.round, turn.round)
      assert.equal(roundRole(turn.round), role)
      assert.equal(v.onTheClock, turn.clubId)
      const want = freeOfRole(w, role).map((id) => w.clones[id]).sort((a, b) => byName(a.name, b.name)).map((c) => c.id)
      assert.deepEqual((v.candidates as Obj[]).map((r) => r.cloneId), want)
      for (const r of [...(v.candidates as Obj[]), ...(v.squad as Obj[])]) assert.ok((r.categories as Obj[]).every((c) => !('projected' in c)))
      const own = userClones(w).filter((c) => !c.contract?.academy)
      assert.deepEqual(v.quota, Object.fromEntries(ROLES.map((r) => [r, { have: own.filter((c) => c.role === r).length, need: WM15.quota[r] }])))
      assert.equal((v.squad as Obj[]).length, own.length)
    }
  },

  'VIS-013'() {
    const stop = walk().at.get('summer-2')!, w = stop.snap.world, user = w.userClubId!
    const day = marketDay(w, stop.snap.derived, false, managersOf(w, stop.snap.pack))   // as the view builds it, under the managers (WM-228)
    let listed = 0, rows = 0
    for (const ran of stop.ran) {
      for (const row of rowsOf(ran.result)) {
        const c = w.clones[row.cloneId as CloneId]
        assert.deepEqual([row.marketValueK, row.wageK, row.contractEnd], [c.marketValueK, c.contract?.wageK ?? null, c.contract?.untilSeason ?? null])
        const want = c.clubId !== null && c.clubId !== user && day.listed(c)
        assert.equal(row.listed, want, `clone ${c.id}`)
        if (want) listed++
        rows++
      }
    }
    assert.ok(rows > 0 && listed > 0, `${listed} listed of ${rows}`)
    for (const clubId of [user, w.divisions[0].clubIds.find((k) => k !== user)!]) {
      const f = runQuery(stop.snap, { type: 'finances', clubId }) as unknown as Obj
      const club = w.clubs[clubId]
      assert.deepEqual([f.popularity, f.capacity, f.budgetK], [toStars(club.popularity), club.capacity, club.finance.budgetK])   // stars of 0–255
      const l = club.finance.season
      assert.deepEqual(f.ledger, { ...Object.fromEntries(Object.entries(l).filter(([k]) => k !== 'attendance' && k !== 'homeMatches')), cupsK: l.cupsK ?? 0 })
      assert.equal(f.wageRoomK, clubId === user ? Math.round(wageRoomK(w, user)) : null, `club ${clubId} wage room`)
      assert.equal(f.last, null, `club ${clubId} last season in season 1`)
    }
    // from season 2, last season's money as the history holds it
    const s2 = walk().at.get('season-2')!, w2 = s2.snap.world
    const record = w2.history.seasons.find((r) => r.season === w2.season - 1)!
    for (const clubId of [w2.userClubId!, w2.divisions[0].clubIds.find((k) => k !== w2.userClubId)!]) {
      const last = (runQuery(s2.snap, { type: 'finances', clubId }) as unknown as Obj).last as Obj
      const want = record.finances.find((x) => x.clubId === clubId)!, l = want.ledger
      assert.deepEqual([last.season, last.budgetK, last.popularity, last.attendance, last.homeMatches], [w2.season - 1, want.budgetK, toStars(want.popularity), l.attendance, l.homeMatches])
      assert.deepEqual(last.ledger, { ...Object.fromEntries(Object.entries(l).filter(([k]) => k !== 'attendance' && k !== 'homeMatches')), cupsK: l.cupsK ?? 0 })
    }
    for (const { ran } of all()) {
      for (const [o, path] of objects(ran.result)) {
        for (const k of ['fundamentalValue', 'reservationK', 'reservationWageK', 'limitK', 'hidden', 'expectedRevenueK']) assert.ok(!(k in o), `${path}.${k}`)
      }
    }
  },

  'VIS-014'() {
    const stop = walk().at.get('summer-2')!, w = stop.snap.world, user = w.userClubId!
    const v = stop.ran.find(({ result }) => result.kind === 'negotiations')!.result
    const open = (w.market?.negotiations ?? []).filter((n) => n.status === 'open' && (n.buyerId === user || n.sellerId === user))
    assert.ok(open.length > 0)
    assert.deepEqual((v.items as Obj[]).map((n) => [n.negotiationId, n.kind, n.cloneId, n.buyerId, n.sellerId, n.stage, n.turn, n.status, n.fee, n.terms]),
      open.map((n) => [n.id, n.kind, n.cloneId, n.buyerId, n.sellerId, n.stage, n.turn, n.status, n.fee, n.terms]))
    // an open negotiation carries its clone's row and the user's budget; an ended one carries none
    for (const n of v.items as Obj[]) {
      const f = n.facts as Obj
      assert.deepEqual([(f.row as Obj).cloneId, f.budgetK], [n.cloneId, w.clubs[user].finance.budgetK])
      assert.equal(f.own === null, w.clones[n.cloneId as CloneId].clubId !== user)
    }
    for (const n of v.ended as Obj[]) assert.equal(n.facts, null)
    // WM-97: the clone's main reason on the talks he refused alone: none while they are open, nor on another end, nor where none is kept
    const copy = structuredClone(w), mine = copy.market!.negotiations.find((n) => n.id === open[0].id)!
    const refusalOf = (over: Partial<typeof mine>): unknown => {
      delete mine.refusal
      Object.assign(mine, over)
      const r = runQuery({ ...stop.snap, world: copy }, { type: 'negotiations' } as Query) as unknown as { items: Obj[]; ended: Obj[] }
      return [...r.items, ...r.ended].find((n) => n.negotiationId === mine.id)!.refusal
    }
    assert.equal(refusalOf({ refusal: 'place' }), null)
    for (const why of ['place', 'level', 'wage', 'stay'] as const) assert.equal(refusalOf({ status: 'closed', end: 'refused', refusal: why }), why)
    assert.equal(refusalOf({ status: 'closed', end: 'refused' }), null)
    assert.equal(refusalOf({ status: 'closed', end: 'terms', refusal: 'wage' }), null)
    // transfers by season, window and club
    let items = 0
    for (const label of ['summer-2', 'season-2', 'four-matchday-4']) {
      const st = walk().at.get(label)!, ww = st.snap.world, news = ww.news ?? []
      const club = ww.userClubId ?? ww.divisions[0].clubIds[0]
      for (const q of [{}, { window: 'summer' }, { window: 'rollover' }, { season: 1 }, { season: 1, clubId: club }, { clubId: club }] as Obj[]) {
        const t = runQuery(st.snap, { type: 'transfers', ...q } as Query) as unknown as Obj
        // talks that fell through or were taken over moved no one, so Transfers leaves them out; nor did talks chose-other
        const want = news.filter((n) => n.season === ((q.season as number | undefined) ?? ww.season) && n.kind !== 'fell-through' && n.kind !== 'taken-over' && n.kind !== 'chose-other' && (q.window === undefined || n.window === q.window)
          && (q.clubId === undefined || n.fromClubId === q.clubId || n.toClubId === q.clubId))
        assert.deepEqual((t.items as Obj[]).map((n) => [n.season, n.window, n.day, n.kind, n.cloneId, n.fromClubId, n.toClubId, n.feeK, n.wageK, n.years]),
          want.map((n) => [n.season, n.window, n.day, n.kind, n.cloneId, n.fromClubId, n.toClubId, n.feeK, n.wageK, n.years]), `${label} ${JSON.stringify(q)}`)
        for (const n of t.items as Obj[]) {
          assert.equal(n.fromName, n.fromClubId === null ? null : st.snap.pack.clubById.get(n.fromClubId as ClubId)!.name)
          assert.equal(n.toName, n.toClubId === null ? null : st.snap.pack.clubById.get(n.toClubId as ClubId)!.name)
          assert.ok(isObj(n.name), `${label}: transfer of clone ${String(n.cloneId)} unnamed`)
          items++
        }
      }
    }
    assert.ok(items > 0, 'no transfer news')
    // finances add up
    let checked = 0
    for (const { stop: st, ran } of all()) {
      if (ran.result.kind !== 'finances') continue
      const l = ran.result.ledger as Record<string, number>
      const revenue = l.mediaEqualK + l.mediaPopularityK + l.mediaMeritK + l.ticketsK + l.cupsK + l.sponsorK + (l.commercialK ?? 0)   // WM-239, WM-309: the sponsor and commercial lines
      assert.equal(l.startK + revenue - l.runningK - l.wagesK - l.feesOutK + l.feesInK - l.releaseK, ran.result.budgetK, `${st.label} club ${String(ran.result.clubId)}`)
      checked++
    }
    assert.ok(checked > 10)
  },

  'VIS-015'() {
    const s = copyOf(synthetic, walk().at.get('summer-1')!.snap.world), w = s.world
    const mine = userClones(w)
    assert.ok(mine.some((c) => c.contract?.academy), 'an academy clone')
    const others = [Object.values(w.clones).find((x) => x.clubId !== null && x.clubId !== w.userClubId)!, Object.values(w.clones).find((x) => x.clubId === null)!]
    for (const c of [...mine, ...others]) {
      const card = runQuery(s, { type: 'clone', cloneId: c.id }) as unknown as Obj
      assert.ok(!('statureScore' in card) && !('ownSquad' in card), `clone ${c.id}`)
    }
    // the shape check: stature is refused on a card, a row, a lineup starter and a draft candidate
    const own = runQuery(s, { type: 'clone', cloneId: mine[0].id }) as unknown as Obj
    assertViewShape(own)
    ok(s, { type: 'auto-pick-lineup', rotation: false }, [])
    const lineup = runQuery(s, { type: 'lineup' }) as unknown as Obj
    assert.equal((lineup.starters as Obj[]).length, 11)
    const draft = walk().at.get('draft-start')!.ran.find(({ result }) => result.kind === 'draft')!.result
    const bad = [
      { ...own, statureScore: 5 },
      { ...own, row: { ...(own.row as Obj), statureScore: 5 } },
      { ...lineup, starters: [{ ...(lineup.starters as Obj[])[0], statureScore: 5 }] },
      { ...draft, candidates: [{ ...(draft.candidates as Obj[])[0], statureScore: 5 }] },
    ]
    for (const v of bad) assert.throws(() => assertViewShape(v), /statureScore/)
  },

  'VIS-016'() {
    let withShirt = 0, free = 0
    for (const { stop, ran } of all()) {
      for (const row of rowsOf(ran.result)) {
        const c = stop.snap.world.clones[row.cloneId as CloneId]
        assert.equal(row.shirt, c.shirt)
        if (c.clubId === null) { assert.equal(row.shirt, null); free++ } else if (c.shirt !== null) withShirt++
      }
    }
    assert.ok(withShirt > 0 && free > 0, `${withShirt} shirts, ${free} free agents`)
  },

  'VIS-018'() {
    // DEC-37's three levels by the DNA's stature, read from the pack: 6 gives 1, 6.5 gives 2, 7 gives 3, anything lower none
    const expected = (s: Session, cloneId: number) => ({ 6: 1, 6.5: 2, 7: 3 } as Record<number, number>)[s.pack.dnaById.get(s.world.clones[cloneId as CloneId].dnaId)!.statureScore] ?? null
    const seen = { user: new Set<number | null>(), auto: 0, ai: 0 }
    const noLevel = (v: unknown, where: string) => { for (const [o, path] of objects(v)) assert.ok(!('reveal' in o), `${where}${path}.reveal`) }
    for (let n = 1; n <= 3; n++) {
      const s = createCareer(synthetic, { seed: `vis-018-${n}`, userClubId: synthetic.league.clubIds[n * 4], ...testUser(synthetic) })
      assert.ok(!('error' in s))
      const user = s.world.userClubId!
      for (let turn = 0; s.world.phase.kind === 'draft'; turn++) {
        const view = runQuery(s, { type: 'draft' })
        noLevel(view, `turn ${turn} draft`)
        assertViewShape(view)
        const t: NonNullable<ReturnType<typeof draftTurn>> = draftTurn(s.world, (s.world.phase as Extract<Phase, { kind: 'draft' }>).draft)!
        assert.equal(t.clubId, user)
        // the user's turns alternate a pick of 7, 6.5, 6 and a lower stature, by Pick, with every third by Auto-pick
        const want = [7, 6.5, 6, 5][turn % 4]
        const choice: CloneId | undefined = t.options.find((id: CloneId) => (s.pack.dnaById.get(s.world.clones[id].dnaId)!.statureScore >= 6 ? s.pack.dnaById.get(s.world.clones[id].dnaId)!.statureScore === want : want === 5))
        const cmd: Command = turn % 3 === 2 || choice === undefined ? { type: 'auto-draft-pick' } : { type: 'draft-pick', cloneId: choice }
        const events: Extract<EngineEvent, { type: 'draft-picked' }>[] = ok(s, cmd, []).filter((e): e is Extract<EngineEvent, { type: 'draft-picked' }> => e.type === 'draft-picked')
        assert.equal(events[0].clubId, user)
        assert.equal(events[0].reveal, expected(s, events[0].cloneId), `seed ${n} turn ${turn} ${cmd.type}`)
        seen.user.add(events[0].reveal)
        for (const e of events.slice(1)) { assert.equal(e.reveal, null, `an AI pick of club ${e.clubId}`); assert.notEqual(e.clubId, user); seen.ai++ }
        for (const e of events) assertViewShape(eventView(s, e))
      }
      // Auto-complete: every pick, the user's included, carries none
      const b = createCareer(synthetic, { seed: `vis-018-${n}`, userClubId: synthetic.league.clubIds[n * 4], ...testUser(synthetic) })
      assert.ok(!('error' in b))
      for (const e of ok(b, { type: 'auto-complete-draft' }, [])) if (e.type === 'draft-picked') { assert.equal(e.reveal, null); if (e.clubId === b.world.userClubId) seen.auto++ }
    }
    assert.deepEqual([...seen.user].sort(), [1, 2, 3, null].sort(), 'the user took a legend at each level and one below')
    assert.ok(seen.auto > 0 && seen.ai > 0, JSON.stringify(seen))
    // no other view carries a level, at any phase of the walk
    for (const { stop, ran } of all()) noLevel(ran.result, `${stop.label} ${JSON.stringify(ran.query)} `)
    const picked = walk().events.find((e) => e.type === 'draft-picked')!
    assert.throws(() => assertViewShape({ ...picked, reveal: 4 }), /reveal/)
    const played = walk().events.find((e) => e.type === 'matchday-played')!
    assert.throws(() => assertViewShape({ ...played, reveal: 1 }), /reveal/)
  },

  'VIS-017'() {
    const snap = walk().at.get('summer-1')!.snap, w = snap.world
    const twin = copyOf(synthetic, w)
    const looks = new Set<number>()
    const mine = userClones(w)
    for (const c of mine) {
      const a = runQuery(snap, { type: 'clone', cloneId: c.id }) as unknown as Obj
      const b = runQuery(snap, { type: 'clone', cloneId: c.id }) as unknown as Obj
      const t = runQuery(twin, { type: 'clone', cloneId: c.id }) as unknown as Obj
      assert.equal(a.dnaId, c.dnaId)
      assert.ok(Number.isInteger(a.look) && (a.look as number) >= 0 && (a.look as number) < 2 ** 32)
      assert.deepEqual([b.look, t.look], [a.look, a.look])
      looks.add(a.look as number)
    }
    assert.equal(looks.size, mine.length)
    const prose = new Set(synthetic.pack.players.flatMap((p) => [p.playingStyle, p.career]).filter((x): x is string => typeof x === 'string' && x.length > 0))
    // a legend's page is the legend's, not a clone's: the Almanac shows its prose (DEC-25)
    for (const { ran } of all().filter(({ ran }) => ran.result.kind !== 'legend-page')) {
      for (const [o, path] of objects(ran.result)) for (const k of ['playingStyle', 'palmares', 'noHonours']) assert.ok(!(k in o), `${path}.${k}`)
      for (const text of strings(ran.result)) assert.ok(!prose.has(text), text)
    }
  },
  'VIS-019'() {
    const s = copyOf(synthetic, walk().at.get('summer-1')!.snap.world), w = s.world, user = w.userClubId!
    ok(s, { type: 'auto-pick-lineup', rotation: false }, [])
    const saved = structuredClone(w.clubs[user].lineup!)
    const other = Object.values(w.clones).find((c) => c.clubId !== null && c.clubId !== user)!
    const injured = saved.starters[3]
    w.clones[injured].injuredFor = 2
    const drafts = [
      { formation: '4-3-3' as const, starters: [...saved.starters], captains: [saved.starters[5]] },
      { formation: saved.formation, starters: [saved.starters[0], ...saved.starters.slice(0, 10)] },
      { formation: saved.formation, starters: [other.id, ...saved.starters.slice(1)] },
      { formation: saved.formation, starters: [...saved.starters], captains: [other.id] },
      { formation: saved.formation, starters: [...saved.starters], bench: [saved.starters[1], ...(saved.bench ?? []).slice(1)] },
    ] as Lineup[]
    for (const lineup of drafts) {
      const before = [worldHash(w), s.journal.length, s.version]
      const v = runQuery(s, { type: 'lineup', lineup }) as unknown as Obj
      assertViewShape(v)
      assert.equal(v.draft, true)
      assert.equal(v.auto, false)
      assert.deepEqual(v.formations, FORMATION_IDS)
      assert.equal(v.formation, lineup.formation)
      const slots = WM18.formations[lineup.formation] as readonly Slot[]
      assert.deepEqual(v.slots, slots)
      const want = lineup.starters.map((id, slotIndex) => ({ id, slotIndex })).filter(({ id }) => w.clones[id]?.clubId === user)
      const got = v.starters as Obj[]
      assert.deepEqual(got.map((x) => [x.cloneId, x.slotIndex, x.slot]), want.map(({ id, slotIndex }) => [id, slotIndex, slots[slotIndex]]))
      assert.deepEqual(got.map((x) => [x.level, x.learned]), want.map(({ id, slotIndex }) => [proficiency(w.clones[id], slots[slotIndex]), learnedLevel(w.clones[id], slots[slotIndex])]))
      assert.deepEqual((v.bench as Obj[]).map((b) => [b.benchIndex, (b.row as Obj).cloneId]), (lineup.bench ?? []).map((id, i) => [i, id]))
      assert.deepEqual(v.problems, validateLineup(w, user, lineup, 0))
      assert.ok((v.problems as Obj[]).some((p) => p.cloneId === injured || p.cloneId === other.id || p.code === 'duplicate' || p.code === 'bench'), JSON.stringify(v.problems))
      assert.deepEqual([worldHash(w), s.journal.length, s.version], before)
      assert.deepEqual(w.clubs[user].lineup, saved)
    }
    const stored = runQuery(s, { type: 'lineup' }) as unknown as Obj
    assert.deepEqual([stored.draft, stored.formation, (stored.starters as Obj[]).map((x) => x.cloneId)], [false, saved.formation, saved.starters])
    assert.equal(saved.bench?.length, 7)
    assert.deepEqual((stored.bench as Obj[]).map((b) => (b.row as Obj).cloneId), saved.bench)
    assert.deepEqual(runQuery(s, { type: 'lineup', lineup: { formation: '6-3-1', starters: [] } } as unknown as Query), { kind: 'query-rejected', code: 'invalid-lineup' })
  },
  'VIS-029': vis029,   // the followed match's view carries every field the animated pitch draws
  'VIS-020'() {
    // the followed match of matchday 1 read at kick-off, at the half-time stop, at the user's stop, after a substitution
    const s = copyOf(synthetic, walk().at.get('summer-1')!.snap.world), events: Obj[] = []
    // AI clubs bid for the user's surplus clones from season 1; resolve turns each bid down before the next window day
    while (s.world.phase.kind !== 'matchday') { resolve(s, events); ok(s, { type: 'advance-window-day' }, events) }
    assert.deepEqual(run(s, { type: 'match-state' }), { kind: 'query-rejected', code: 'no-open-match' })
    ok(s, { type: 'open-match' }, events)
    const f = s.match!.f, m = f.m, user = s.world.userClubId!
    for (const S of m.sides) for (const a of S.xi) if (a) { a.nc = 0; a.cm = 0 }   // no injury in this copy, so the stops are the ones read here
    const read = (from?: number): Obj => {
      const v = run(s, from === undefined ? { type: 'match-state' } : { type: 'match-state', from })
      assertViewShape(v)
      for (const [o, path] of objects(v)) for (const k of Object.keys(o)) assert.ok(!FORBIDDEN_KEYS.includes(k), `${path}.${k}`)
      for (const t of strings(v)) assert.ok(!t.includes('%'), t)
      return v
    }
    const k0 = read()
    assert.deepEqual([k0.minute, k0.plus, k0.score, k0.stop, k0.from, k0.next, (k0.events as Obj[]).length], [0, 0, [0, 0], null, 0, 0, 0])
    assert.equal(k0.userSide, m.ctx.fixture.homeId === user ? 'home' : 'away')
    const ids = new Set((k0.names as Obj[]).map((n) => n.cloneId))
    for (const S of m.sides) for (const a of S.apps) assert.ok(ids.has(a.id))
    // the other matches: only the user's competition, no goal after the followed match's minute
    assert.equal((k0.others as Obj[]).length, s.match!.others.filter((o) => o.ctx.competition === m.ctx.competition).length)
    for (const o of k0.others as Obj[]) assert.deepEqual(o.goals, [])
    ok(s, { type: 'advance-match', toMinute: 60 }, events)   // stops at half-time
    const ht = read(), stop = ht.stop as Obj
    assert.equal(stop.cause, 'half-time')
    assert.deepEqual([ht.minute, ht.plus], [45, m.added[0]])
    assert.equal(ht.next, m.trace!.length)
    assert.equal((ht.events as Obj[]).length, m.trace!.length)
    for (const e of ht.events as Obj[]) assert.ok(e.minute as number <= 45)
    for (const o of ht.others as Obj[]) for (const g of o.goals as Obj[]) assert.ok((g.minute as number) <= 45)
    const S = m.sides[f.side], clones = stop.clones as Obj[]
    assert.deepEqual(clones.filter((c) => c.place === 'pitch').map((c) => c.cloneId), S.xi.filter((a) => a).map((a) => a!.id))
    assert.deepEqual(clones.filter((c) => c.place === 'bench').map((c) => c.cloneId), S.bench)
    for (const c of clones) {
      assert.ok(Number.isInteger(c.condition) && (c.condition as number) >= 0 && (c.condition as number) <= 100)
      if (c.rating !== null) assert.ok((c.rating as number) >= 3 && (c.rating as number) <= 9.5 && Number.isInteger((c.rating as number) * 2))
      assert.equal(c.rating === null, c.place === 'bench')
    }
    assert.equal(stop.substitutionsLeft, 3)
    // the events from an index: only those after it
    const more = read(ht.next as number)
    assert.deepEqual([more.from, (more.events as Obj[]).length], [ht.next, 0])
    // a substitution at the stop: the clone leaves the pitch, one substitution fewer, from the next minute
    const out = S.xi[5]!.id, inn = S.bench[0]
    ok(s, { type: 'substitute', outId: out, inId: inn }, events)
    const sub = read(), after = (sub.stop as Obj).clones as Obj[]
    assert.equal((sub.stop as Obj).substitutionsLeft, 2)
    assert.equal(after.find((c) => c.cloneId === out)!.place, 'off')
    assert.equal(after.find((c) => c.cloneId === inn)!.place, 'pitch')
    ok(s, { type: 'advance-match', toMinute: 70 }, events)
    const mid = read(sub.next as number)
    assert.equal(mid.stop, null)
    assert.ok((mid.events as Obj[]).every((e) => (e.minute as number) > 45 || e.kind === 'sub'))
    assert.equal(mid.minute, 70)
    ok(s, { type: 'finish-match' }, events)
    assert.deepEqual(run(s, { type: 'match-state' }), { kind: 'query-rejected', code: 'no-open-match' })
    // the match that ended stays readable, with its last minute's events and no stop
    const end = run(s, { type: 'match-state', from: mid.next as number, ended: true }) as Obj
    assertViewShape(end)
    assert.equal(end.stop, null)
    assert.ok((end.minute as number) >= 90 && (end.events as Obj[]).length > 0)
  },

  'VIS-021'() {
    // the official pack's legends, folded as the query folds: no case, no accent
    const pack = official(), s = harnessCareer(pack, 'vis-020', almanacClubs())
    const fold = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    const accented = pack.pack.people.find((p) => pack.dnaById.has(p.id as never) && /\p{M}/u.test(p.knownAs.normalize('NFD')) && p.knownAs.split(' ').length > 1)!
    const word = accented.knownAs.split(' ').at(-1)!
    const fragment = fold(word).slice(0, Math.max(3, word.length - 1)).toUpperCase()
    const v = run(s, { type: 'legends', text: fragment, who: 'players' }) as unknown as LegendList
    assertViewShape(v)
    assert.ok(v.rows.some((r) => r.dnaId === accented.id), `${fragment} finds ${accented.knownAs}`)
    for (const r of v.rows) {
      const p = pack.personById.get(r.dnaId as never)!
      assert.ok(fold(`${p.knownAs} ${p.firstName} ${p.lastName} ${p.fullName ?? ''}`).replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').some((w) => w.startsWith(fold(fragment))), p.knownAs)
    }
    const all = run(s, { type: 'legends', text: 'a', who: 'players' }) as unknown as LegendList
    const every = run(s, { type: 'legends', text: '', who: 'players' }) as unknown as LegendList
    assert.equal(every.total, pack.dnaById.size)
    assert.ok(all.total > 50 && all.rows.length === 50 && every.rows.length === 50, `${all.total} ${all.rows.length}`)
    // the order key folds as the engine's search does, a hyphen read as a space
    const keys = every.rows.map((r) => foldName(r.knownAs))
    assert.deepEqual(keys, [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), 'by knownAs')
  },

  'VIS-022'() {
    const stop = walk().at.get('season-2')!, w = stop.snap.world
    const retired = Object.values(w.history.retired)
    assert.ok(retired.length > 0, 'the walk retired a clone')
    const dnas = [...new Set([...retired.map((r) => r.dnaId), ...userClones(w).map((c) => c.dnaId)])].slice(0, 30)
    for (const dnaId of dnas) {
      const v = run(stop.snap, { type: 'legend', dnaId }) as unknown as Obj
      assertViewShape(v)
      const player = v.player as Obj
      assert.ok(player, `dna ${dnaId} has a player part`)
      const want = [...Object.values(w.clones).filter((c) => c.dnaId === dnaId).map((c) => [c.id, true, c.name.generation] as const),
        ...retired.filter((r) => r.dnaId === dnaId).map((r) => [r.cloneId, false, r.name.generation] as const)]
        .sort((a, b) => a[2] - b[2] || a[0] - b[0])
      assert.deepEqual((player.clones as Obj[]).map((c) => [c.cloneId, c.living, (c.name as Obj).generation]), want, `dna ${dnaId}`)
      const legend = v.legend as Obj, person = synthetic.personById.get(dnaId)!
      assert.deepEqual([legend.knownAs, legend.firstName, legend.lastName], [person.knownAs, person.firstName, person.lastName])
      assert.equal(player.clubName, synthetic.pack.clubs.find((c) => c.id === synthetic.dnaById.get(dnaId)!.club)?.name ?? null)
    }
    // no Almanac view carries a star, a rating, stature or a pack ability, at any depth (P3, DEC-36); a retired clone's record
    // carries the average match rating of each season and of the career, and nothing else of the list
    const averages = /^(\.seasons\[\d+\]|\.totals)$/
    const almanac = all().filter(({ ran }) => ['legend-list', 'legend-page', 'world-almanac', 'retired-clone'].includes(ran.result.kind as string))
    assert.ok(almanac.length >= 4, `${almanac.length} almanac views`)
    for (const { ran } of almanac) {
      for (const [o, path] of objects(ran.result)) {
        for (const k of Object.keys(o)) assert.ok(!ALMANAC_BANNED.has(k) || (k === 'averageRating' && ran.result.kind === 'retired-clone' && averages.test(path)), `${ran.result.kind}${path}.${k}`)
      }
    }
    assert.throws(() => assertViewShape({ ...(almanac.find(({ ran }) => ran.result.kind === 'legend-page')!.ran.result), statureScore: 6 }), /statureScore|not a key/)
  },

  'VIS-023'() {
    const stop = walk().at.get('season-2')!, w = stop.snap.world
    const retired = Object.values(w.history.retired)
    for (const r of retired) {
      const v = run(stop.snap, { type: 'retired-clone', cloneId: r.cloneId }) as unknown as Obj
      assertViewShape(v)
      const clubs: [number | null, number][] = []
      for (const row of r.seasons) { const c = clubs.find((x) => x[0] === row.clubId); if (c) c[1]++; else clubs.push([row.clubId, 1]) }
      assert.deepEqual((v.clubs as Obj[]).map((c) => [c.clubId, c.seasons]), clubs)
      const totals = v.totals as Obj   // The average: VIS-042
      assert.deepEqual({ starts: totals.starts, goals: totals.goals }, { starts: r.seasons.reduce((n, x) => n + x.starts, 0), goals: r.seasons.reduce((n, x) => n + x.goals, 0) })
      const best = [...r.seasons].sort((a, b) => b.goals - a.goals || b.starts - a.starts || a.season - b.season)[0]
      assert.deepEqual(v.best, best && best.starts + best.goals > 0 ? { season: best.season, starts: best.starts, goals: best.goals } : null)
      assert.deepEqual(v.topScorerSeasons, w.history.seasons.filter((s) => s.topScorers.some((t) => t.cloneId === r.cloneId)).map((s) => s.season))
      assert.deepEqual(v.trophies, r.trophies)
      assert.deepEqual([v.dnaId, v.birthSeason, v.retiredSeason], [r.dnaId, r.birthSeason, r.retiredSeason])
    }
    // the Almanac of the world: every retired clone, the last retired first, capped at 50 with the total
    const list = run(stop.snap, { type: 'world-almanac', text: '' }) as unknown as Obj
    assert.equal(list.total, retired.length)
    const rows = list.rows as Obj[]
    assert.equal(rows.length, Math.min(50, retired.length))
    for (let i = 1; i < rows.length; i++) assert.ok((rows[i - 1].retiredSeason as number) >= (rows[i].retiredSeason as number))
    const one = retired[0]
    const found = run(stop.snap, { type: 'world-almanac', text: `${one.name.dnaCode.toLowerCase()}-${one.name.generation}` }) as unknown as Obj
    assert.ok((found.rows as Obj[]).some((x) => x.cloneId === one.cloneId))
    assert.deepEqual(run(stop.snap, { type: 'retired-clone', cloneId: 999999 }), { kind: 'query-rejected', code: 'unknown-clone' })
  },

  'VIS-042'() {
    // WM-148: the average of a finished season on the card and in a retired clone's record, and the career's, through season
    // 2's summary and the rollover to season 3, where a clone holds two finished seasons
    const averageOf = (r: { starts: number; ratingTenths?: number }) => (r.starts ? r.ratingTenths! / 10 : null)
    const pastRow = (r: SeasonRow): Obj => ({
      season: r.season, clubId: r.clubId, starts: r.starts, goals: r.goals, averageRating: averageOf(r),
      clubs: (r.clubs ?? []).map((x) => ({ clubId: x.clubId, starts: x.starts, goals: x.goals, averageRating: averageOf(x) })),
    })
    /** Each season's average in tenths weighted by its starts, to one decimal, the season in play's included; null with no start. */
    const average = (rows: readonly SeasonRow[], st: SeasonStats | null): number | null => {
      const rated = rows.filter((r) => r.starts > 0)
      let tenths = rated.reduce((n, r) => n + r.ratingTenths! * r.starts, 0), starts = rated.reduce((n, r) => n + r.starts, 0)
      if (st?.starts) { tenths += Math.round((st.ratingHalves / st.starts) * 5) * st.starts; starts += st.starts }
      return starts ? Math.round(tenths / starts) / 10 : null
    }
    // runQuery without VIS-010's hash of the world before and after each query, which the walk's rows check: a card for every clone
    const view = (x: Session, query: unknown): Obj => runQuery(x, query as Query) as unknown as Obj
    const s = copyOf(synthetic, walk().at.get('season-2')!.snap.world)
    const events: Obj[] = []
    until(s, events, (x) => x.phase.kind === 'season-end')
    assert.deepEqual([s.world.season, s.world.phase], [2, { kind: 'season-end', stage: { name: 'summary' } }])
    const was = new Map<number, unknown>()
    let two = 0
    for (const c of Object.values(s.world.clones)) {
      const card = view(s, { type: 'clone', cloneId: c.id })
      assertViewShape(card)
      assert.deepEqual(card.seasons, c.seasons.map(pastRow), `clone ${c.id}: its past rows`)
      // at the summary the season just ended is a row and still the season in play: the card counts it once
      const careerAverage = (card.career as Obj).averageRating
      assert.equal(careerAverage, average(c.seasons.filter((r) => r.season < s.world.season), c.seasonStats), `clone ${c.id}: the career`)
      if (c.seasons.filter((r) => r.starts > 0).length >= 2) two++
      was.set(c.id, careerAverage)
    }
    assert.ok(two > 0, 'a clone with starts in two seasons')
    until(s, events, (x) => x.phase.kind === 'summer-window')
    assert.equal(s.world.season, 3)
    let kept = 0
    for (const [id, careerAverage] of was) {
      if (!s.world.clones[id as CloneId]) continue
      assert.equal((view(s, { type: 'clone', cloneId: id }).career as Obj).averageRating, careerAverage, `clone ${id}: the career after the rollover`)
      kept++
    }
    assert.ok(kept > 0)
    assert.ok(Object.values(s.world.history.retired).some((r) => r.seasons.some((x) => x.starts > 0)), 'a retired clone with starts')
    for (const r of Object.values(s.world.history.retired)) {
      const v = view(s, { type: 'retired-clone', cloneId: r.cloneId })
      assertViewShape(v)
      assert.deepEqual(v.seasons, r.seasons.map(pastRow), `record ${r.cloneId}: its seasons`)
      assert.equal((v.totals as Obj).averageRating, average(r.seasons, null), `record ${r.cloneId}: its totals`)
    }
    // rows of an older save hold no average: every past row and the career show none
    const old = copyOf(synthetic, s.world)
    const living = Object.values(old.world.clones).find((c) => c.seasons.some((r) => r.starts > 0))!
    const record = Object.values(old.world.history.retired).find((r) => r.seasons.some((x) => x.starts > 0))!
    for (const rows of [living.seasons, record.seasons]) for (const r of rows) delete r.ratingTenths
    const card = view(old, { type: 'clone', cloneId: living.id }), v = view(old, { type: 'retired-clone', cloneId: record.cloneId })
    assertViewShape(card)
    assertViewShape(v)
    assert.deepEqual((card.seasons as Obj[]).map((r) => r.averageRating), living.seasons.map(() => null))
    assert.equal((card.career as Obj).averageRating, null)
    assert.deepEqual((v.seasons as Obj[]).map((r) => r.averageRating), record.seasons.map(() => null))
    assert.equal((v.totals as Obj).averageRating, null)
  },

  'VIS-024'() {
    const kinds: string[] = []
    for (const label of ['summer-1', 'summer-2', 'matchday-1', 'winter-1']) {
      const st = walk().at.get(label)!, w = st.snap.world, user = w.userClubId!
      const p = w.phase
      const m = runQuery(st.snap, { type: 'market', filter: {} }) as unknown as Obj
      const inWindow = p.kind === 'summer-window' || p.kind === 'winter-window'
      if (inWindow) {
        const last = p.kind === 'summer-window' ? WM91.summer : WM91.winter
        assert.deepEqual([m.window, m.next], [{ window: p.kind === 'summer-window' ? 'summer' : 'winter', day: p.day, lastDay: last, deadline: p.day === last }, null], label)
      } else {
        assert.ok(p.kind === 'matchday')
        assert.deepEqual([m.window, m.next], [null, p.next <= WM91.winterAfterMatchday ? { window: 'winter', season: w.season } : { window: 'summer', season: w.season + 1 }], label)
      }
      const squad = Object.values(w.clones).filter((c) => c.clubId === user && w.season - c.birthSeason >= WM39.eligibleAge)
      const open = (w.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.buyerId === user && n.kind !== 'renewal')
      const c = m.counters as Obj
      assert.deepEqual([c.budgetK, c.squad, c.squadMax, c.open, c.openMax], [w.clubs[user].finance.budgetK, squad.length, WM41.max, open.length, WM92.maxOpenUser], label)
      assert.equal(c.wageBillK, Object.values(w.clones).filter((x) => x.clubId === user).reduce((a, x) => a + (x.contract?.wageK ?? 0), 0), label)
      const n = runQuery(st.snap, { type: 'negotiations' }) as unknown as Obj
      const ended = (w.market?.negotiations ?? []).filter((x) => x.status !== 'open' && (x.buyerId === user || x.sellerId === user))
      assert.deepEqual((n.ended as Obj[]).map((x) => [x.negotiationId, x.status, x.end]), ended.map((x) => [x.id, x.status, x.end]), label)
      for (const clone of Object.values(w.clones).filter((x) => x.clubId === user)) {
        const card = runQuery(st.snap, { type: 'clone', cloneId: clone.id }) as unknown as Obj
        if (!inWindow) { assert.equal(card.release, null, `${label} ${clone.id}`); continue }
        const r = card.release as Obj
        assert.ok(r && Number.isInteger(r.costK) && (r.costK as number) >= 0, `${label} ${clone.id}`)
        const copy = copyOf(synthetic, w)
        const res = applyCommand(copy, { type: 'release-clone', cloneId: clone.id })
        assert.equal(res.ok, r.blocked === null, `${label} clone ${clone.id}: ${String(r.blocked)}`)
        if (res.ok) assert.equal(w.clubs[user].finance.budgetK - copy.world.clubs[user].finance.budgetK, r.costK, `${label} clone ${clone.id} cost`)
        kinds.push(String(r.blocked))
      }
      const other = Object.values(w.clones).find((x) => x.clubId !== null && x.clubId !== user)!
      assert.deepEqual([(runQuery(st.snap, { type: 'clone', cloneId: other.id }) as unknown as Obj).release, (runQuery(st.snap, { type: 'clone', cloneId: other.id }) as unknown as Obj).signing], [null, null])
      const free = Object.values(w.clones).find((x) => x.clubId === null && w.season - x.birthSeason >= WM39.eligibleAge)
      if (free) {
        const sg = (runQuery(st.snap, { type: 'clone', cloneId: free.id }) as unknown as Obj).signing as Obj | null
        assert.equal(sg !== null, inWindow || p.kind === 'matchday', `${label} free agent ${free.id}`)   // on a matchday too
        if (sg) assert.ok(Number.isInteger(sg.demandWageK) && (sg.demandWageK as number) > 0 && Number.isInteger(sg.demandYears))
      }
    }
    assert.ok(kinds.includes('null'), 'a release allowed')
  },

  'VIS-025'() {
    const w = walk()
    // the shortfall named through the summer window, nothing elsewhere
    for (const stop of w.stops) {
      const career = stop.ran.find((r) => (r.query as Obj).type === 'career')!.result
      const user = stop.snap.world.userClubId
      const expected = user !== null && stop.snap.world.phase.kind === 'summer-window' ? squadProblems(stop.snap.world, user) : []
      assert.deepEqual(career.squadProblems, expected, stop.label)
      const refused = stop.ran.find((r) => (r.query as Obj).type === 'season-summary' && (r.query as Obj).division === 99)!.result
      assert.equal(refused.kind, 'query-rejected', stop.label)
    }
    const summary = w.at.get('summary')!
    const sw = summary.snap.world
    const view = summary.ran.find((r) => (r.query as Obj).type === 'season-summary' && (r.query as Obj).division === undefined)!.result
    const table = standings(sw, Infinity, view.division as number).map((r) => r.clubId)
    const userClubId = summary.snap.world.userClubId
    const tie = userClubId === null ? null : tieOf(sw, userClubId, Infinity, view.division as number)
    assert.deepEqual(view.userTie, tie, 'userTie is tieOf of the user\'s club on the final table')
    if (tie !== null) {
      const rows = view.table as Obj[]
      const at = rows.findIndex((r) => r.clubId === userClubId), other = rows.findIndex((r) => r.clubId === tie.clubId)
      assert.equal(Math.abs(at - other), 1, 'the named club is adjacent in the table')
      assert.equal(rows[at].points, rows[other].points, 'the named club is level on points')
    }
    const stars = (p: number) => toStars(p)   // popularity is 0–255
    assert.deepEqual((view.clubs as Obj[]).map((c) => c.clubId), table)
    for (const c of view.clubs as Obj[]) {
      const club = sw.clubs[c.clubId as ClubId]
      assert.equal(c.meritK, club.finance.season.mediaMeritK)
      assert.equal(c.popularityShareK, club.finance.season.mediaPopularityK)
      assert.equal(c.popularityTo, stars(club.popularity))
      assert.equal(c.popularityFrom, stars(startPopularity(weightedHeritage(club.heritage, sw.heritagePct))), 'season 1 starts from the popularity a club enters with')
    }
    assert.ok((view.clubs as Obj[]).some((c) => c.popularityFrom !== c.popularityTo), 'WM-104 moved a popularity')
    assert.ok((view.clubs as Obj[]).every((c) => (c.meritK as number) > 0))
    assert.ok((view.clubs as Obj[]).every((c) => (c.popularityShareK as number) > 0), 'every club takes a popularity share')
    const after = w.at.get('season-2')!
    const retired = after.ran.find((r) => (r.query as Obj).type === 'retirements')!.result
    assert.ok((retired.rows as Obj[]).length > 0, 'the rollover retired a clone')
    for (const row of retired.rows as Obj[]) {
      const rec = after.snap.world.history.retired[row.cloneId as CloneId]
      assert.deepEqual(row.clubs, [...new Set(rec.seasons.flatMap((s) => (s.clubId === null ? [] : [s.clubId])))])
      assert.equal(row.seasons, rec.seasons.length)
      assert.equal(row.goals, rec.seasons.reduce((n, s) => n + s.goals, 0))
    }
    const history = after.ran.find((r) => (r.query as Obj).type === 'history')!.result
    const first = (history.seasons as Obj[]).find((s) => s.season === 1)!
    assert.deepEqual(first.champions, sw.divisions.map((_, division) => ({ division, clubId: standings(sw, Infinity, division)[0].clubId })))
  },
  'VIS-026'() {
    // each open job offer carries its club's squad strength in stars (P7)
    const stop = walk().at.get('no-club')!
    const w = stop.snap.world
    const career = stop.ran.find((r) => (r.query as Obj).type === 'career')!.result
    const offers = career.offers as Obj[]
    assert.equal(offers.length, w.noClub!.offers.length)
    for (const o of offers) {
      const k = o.clubId as ClubId
      const best = Object.values(w.clones).filter((c) => c.clubId === k && !c.contract?.academy)
        .map((c) => slotValue(stop.snap.derived, c.id, c.mainPosition)).sort((a, b) => b - a).slice(0, 11)
      assert.equal(best.length, 11, `club ${k} fields 11 clones`)
      assert.equal(o.squadStars, toStars(best.reduce((t, v) => t + v, 0) / 11), `club ${k}`)
      assert.ok((o.squadStars as number) >= 0.5 && (o.squadStars as number) <= 7)
      assert.deepEqual([o.division, o.budgetK], [0, w.clubs[k].finance.budgetK])
    }
  },

  'VIS-027'() {
    const s = copyOf(official(), rollovers().world), w = s.world
    const records = w.history.retiredCoaches
    assert.ok(records.length > 50, `over 50 records (${records.length})`)
    const name = (r: CoachRecord) => `${r.name.firstName} ${r.name.dnaCode}-${r.name.generation}`
    const order = records.map((r, i) => ({ r, i })).sort((a, b) => b.r.retiredSeason - a.r.retiredSeason || (name(a.r) < name(b.r) ? -1 : name(a.r) > name(b.r) ? 1 : a.i - b.i))
    const list = run(s, { type: 'coach-almanac', text: '' })
    assertViewShape(list)
    const working = Object.values(w.coaches ?? {}).filter((c) => c.clubId !== null).length + (w.userClubId !== null && w.userManager !== null ? 1 : 0)
    assert.equal(list.total, records.length + working)
    assert.ok(working > 50, `over 50 managers at work (${working})`)
    assert.equal((list.working as Obj[]).length, 50)
    const rows = list.rows as Obj[]
    assert.equal(rows.length, 50)
    for (let i = 1; i < rows.length; i++) assert.ok((rows[i - 1].retiredSeason as number) >= (rows[i].retiredSeason as number))
    rows.forEach((x, k) => {
      const r = records[x.record as number]
      assert.equal(x.retiredSeason, r.retiredSeason)
      assert.equal((order[k].r.retiredSeason), r.retiredSeason, `row ${k} in the order of retirement`)
      assert.deepEqual([x.seasons, x.clubs, x.trophies], [r.seasons.length, new Set(r.seasons.flatMap((y) => (y.clubId === null ? [] : [y.clubId]))).size, r.trophies.length])
      assert.equal((x.name as Obj).firstName, r.name.firstName)
    })
    const one = records[records.length - 1]
    const found = run(s, { type: 'coach-almanac', text: `${one.name.dnaCode.toLowerCase()}-${one.name.generation}` })
    assert.ok((found.rows as Obj[]).some((x) => x.record === records.length - 1))
    assert.equal(run(s, { type: 'coach-almanac', text: 'zzzz' }).total, 0)
    records.forEach((r, i) => {
      const v = runQuery(s, { type: 'retired-coach', record: i }) as unknown as Obj   // VIS-010's hash check once, on the lists and the rejection
      assertViewShape(v)
      const clubs: [number | null, number][] = []
      for (const row of r.seasons) { const c = clubs.find((x) => x[0] === row.clubId); if (c) c[1]++; else clubs.push([row.clubId, 1]) }
      assert.deepEqual((v.clubs as Obj[]).map((c) => [c.clubId, c.seasons]), clubs)
      assert.deepEqual([v.record, v.dnaId, v.birthSeason, v.retiredSeason, v.user], [i, r.dnaId, r.birthSeason, r.retiredSeason, r.user])
      assert.deepEqual(v.seasons, r.seasons.map((row) => ({
        season: row.season, clubId: row.clubId, place: row.place ?? null, division: row.division ?? null,
        trophies: r.trophies.filter((t) => t.season === row.season).map((t) => t.competition),
      })))
      assert.deepEqual(v.trophies, r.trophies)
      assert.ok(!('stars' in v))
    })
    assert.deepEqual(run(s, { type: 'retired-coach', record: records.length }), { kind: 'query-rejected', code: 'unknown-coach' })
  },
  'VIS-028'() {
    // WM-239: the sponsor line of the ledger, this season's and last season's, and the club's sponsor contract
    for (const label of ['summer-2', 'season-2']) {
      const stop = walk().at.get(label)!, w = stop.snap.world, user = w.userClubId!
      const record = w.history.seasons.find((r) => r.season === w.season - 1)
      for (const clubId of [user, w.divisions[0].clubIds.find((k) => k !== user)!]) {
        const f = runQuery(stop.snap, { type: 'finances', clubId }) as unknown as Obj
        assertViewShape(f)
        const club = w.clubs[clubId]
        assert.equal((f.ledger as Obj).sponsorK, club.finance.season.sponsorK, `${label} club ${clubId} sponsorK`)
        assert.equal(typeof (f.ledger as Obj).commercialK, 'number', `${label} club ${clubId} commercialK is a number`)
        assert.equal((f.ledger as Obj).commercialK, (club.finance.season as unknown as { commercialK?: number }).commercialK ?? 0, `${label} club ${clubId} commercialK`)
        assert.deepEqual(f.sponsor, { brand: club.sponsor.brand, feeK: club.sponsor.feeK, until: club.sponsor.until }, `${label} club ${clubId} sponsor`)
        assert.ok(club.sponsor.brand >= 0 && club.sponsor.brand <= 47 && club.sponsor.feeK > 0 && club.sponsor.until >= w.season)
        if (record) {
          const before = record.finances.find((x) => x.clubId === clubId)!
          assert.equal(((f.last as Obj).ledger as Obj).sponsorK, before.ledger.sponsorK ?? 0, `${label} club ${clubId} last sponsorK`)
          assert.equal(typeof ((f.last as Obj).ledger as Obj).commercialK, 'number', `${label} club ${clubId} last commercialK is a number`)
          assert.equal(((f.last as Obj).ledger as Obj).commercialK, (before.ledger as unknown as { commercialK?: number }).commercialK ?? 0, `${label} club ${clubId} last commercialK`)
        }
      }
      if (label === 'season-2') assert.ok(record && record.finances.some((x) => x.ledger.sponsorK > 0), 'season 1 paid the sponsors')
    }
  },

  'VIS-045'() {
    const s = copyOf(official(), rollovers().world), w = s.world, pack = s.pack
    const coachPersons = [...pack.coachByPerson.keys()]
    // the list of who=coaches: every person with a coach profile, by folded knownAs then dnaId, role null
    const foldedKey = (p: { knownAs: string }) => foldName(p.knownAs)
    const expectedRows = coachPersons.map((dnaId) => {
      const p = pack.personById.get(dnaId)!
      return { dnaId, knownAs: p.knownAs, role: null, nationality: p.nationality, birthYear: p.birthYear }
    }).sort((a, b) => foldedKey(a) < foldedKey(b) ? -1 : foldedKey(a) > foldedKey(b) ? 1 : a.dnaId - b.dnaId)
    const list = runQuery(s, { type: 'legends', text: '', who: 'coaches' } as unknown as Query) as unknown as Obj
    assertViewShape(list)
    assert.equal(list.kind, 'legend-list')
    assert.equal(list.who, 'coaches')
    assert.equal(list.text, '')
    assert.equal(list.total, coachPersons.length)
    assert.deepEqual(list.rows, expectedRows.slice(0, 50))
    assert.ok((list.rows as Obj[]).every((r) => r.role === null), 'a coaches row has a null role')
    // the start of a coach's surname finds him, and every row has a word of a name starting with the folded fragment
    const surnameOf = (p: { lastName: string; knownAs: string }) => foldName(p.lastName || p.knownAs).split(' ').filter(Boolean).at(-1) ?? ''
    const foldedNames = (p: { knownAs: string; firstName: string; lastName: string; fullName?: string }) =>
      ` ${foldName(p.knownAs)} ${foldName(`${p.firstName} ${p.lastName}`)} ${foldName(p.fullName ?? '')} `
    const people = coachPersons.map((dnaId) => ({ dnaId, p: pack.personById.get(dnaId)! }))
    const matchesFragment = (p: { knownAs: string; firstName: string; lastName: string; fullName?: string }, fragment: string) =>
      foldedNames(p).includes(` ${foldName(fragment)}`)
    const chosen = people.find(({ p }) => {
      const surname = surnameOf(p)
      if (surname.length < 4) return false
      const fragment = surname.slice(0, Math.max(3, surname.length - 1)).toUpperCase()
      return people.filter(({ p: q }) => matchesFragment(q, fragment)).length <= 50
    })!
    const surname = surnameOf(chosen.p)
    const fragment = surname.slice(0, Math.max(3, surname.length - 1)).toUpperCase()
    const found = runQuery(s, { type: 'legends', text: fragment, who: 'coaches' } as unknown as Query) as unknown as Obj
    assertViewShape(found)
    assert.equal(found.who, 'coaches')
    assert.ok((found.rows as Obj[]).some((r) => r.dnaId === chosen.dnaId), `${fragment} finds ${chosen.p.knownAs}`)
    for (const r of found.rows as Obj[]) assert.ok(matchesFragment(pack.personById.get(r.dnaId as never)!, fragment), String(r.knownAs))
    assert.deepEqual(runQuery(s, { type: 'legends', text: '', who: 'referees' } as unknown as Query), { kind: 'query-rejected', code: 'invalid-filter' })

    // the coach clones of each DNA, from the world: at work, without a club, and the retired records
    type CoachCloneExpect = {
      name: { firstName: string; dnaCode: string; generation: number; dnaName: string | null; dnaPrimeYear: number | null }
      user: boolean; clubId: number | null; record: number | null; seasons: number; clubs: number; trophies: number
    }
    const expectedClones = new Map<number, CoachCloneExpect[]>()
    const addClone = (dnaId: number, e: CoachCloneExpect) => expectedClones.set(dnaId, [...(expectedClones.get(dnaId) ?? []), e])
    const coachName = (name: CloneName, dnaId: number): CoachCloneExpect['name'] => ({
      firstName: name.firstName, dnaCode: name.dnaCode, generation: name.generation,
      dnaName: pack.personById.get(dnaId as never)?.knownAs ?? null, dnaPrimeYear: null,
    })
    const clubsCount = (rows: readonly { clubId: number | null }[]) => new Set(rows.flatMap((r) => r.clubId === null ? [] : [r.clubId])).size
    const withSeasonInPlay = (seasons: readonly { season: number; clubId: number | null }[], clubId: number) =>
      seasons.some((r) => r.season === w.season) ? seasons : [...seasons, { season: w.season, clubId }]
    if (w.userManager) {
      const um = w.userManager
      if (w.userClubId !== null) {
        const rows = withSeasonInPlay(um.seasons, w.userClubId)
        addClone(um.dnaId, { name: coachName(um.name, um.dnaId), user: true, clubId: w.userClubId, record: null, seasons: rows.length, clubs: clubsCount(rows), trophies: um.trophies.length })
      } else {
        addClone(um.dnaId, { name: coachName(um.name, um.dnaId), user: true, clubId: null, record: null, seasons: um.seasons.length, clubs: clubsCount(um.seasons), trophies: um.trophies.length })
      }
    }
    for (const c of Object.values(w.coaches ?? {})) {
      if (c.clubId !== null && c.clubId !== w.userClubId) {
        const rows = withSeasonInPlay(c.seasons, c.clubId)
        addClone(c.dnaId, { name: coachName(c.name, c.dnaId), user: false, clubId: c.clubId, record: null, seasons: rows.length, clubs: clubsCount(rows), trophies: c.trophies.length })
      } else {
        addClone(c.dnaId, { name: coachName(c.name, c.dnaId), user: false, clubId: null, record: null, seasons: c.seasons.length, clubs: clubsCount(c.seasons), trophies: c.trophies.length })
      }
    }
    w.history.retiredCoaches.forEach((r, record) => {
      addClone(r.dnaId, { name: coachName(r.name, r.dnaId), user: r.user, clubId: null, record, seasons: r.seasons.length, clubs: clubsCount(r.seasons), trophies: r.trophies.length })
    })
    for (const entries of expectedClones.values()) entries.sort((a, b) => a.name.generation - b.name.generation)

    // the pack's spells by start year, the ones without a start year last; honours as the pack holds them
    type RawSpell = { club?: number; nation?: string; teamName?: string; from?: number; to?: number; caretaker?: boolean }
    const realClubName = new Map(pack.pack.clubs.map((c) => [c.id, c.name]))
    const profile = (dnaId: number) => pack.coachByPerson.get(dnaId as never) as unknown as { spells?: RawSpell[]; honours?: { competition: string; seasons: string[] }[] }
    const expectedSpells = (dnaId: number) => {
      const raw = profile(dnaId).spells ?? []
      return raw.map((spell, i) => ({ spell, i })).sort((a, b) => {
        const af = a.spell.from, bf = b.spell.from
        if (af == null && bf == null) return a.i - b.i
        if (af == null) return 1
        if (bf == null) return -1
        return af - bf || a.i - b.i
      }).map(({ spell }) => ({
        team: spell.club !== undefined ? realClubName.get(spell.club) ?? null : spell.teamName ?? null,
        nation: spell.nation ?? null,
        from: spell.from ?? null,
        to: spell.to ?? null,
        caretaker: spell.caretaker === true,
      }))
    }
    const expectedHonours = (dnaId: number) => profile(dnaId).honours ?? []

    let pages = 0, bothParts = 0, coachOnly = 0, atWork = 0, withoutClub = 0, retiredCoaches = 0, userManagerPages = 0, noSpells = 0, noHonours = 0
    for (const dnaId of pack.coachDnaIds) {
      const v = runQuery(s, { type: 'legend', dnaId } as unknown as Query) as unknown as Obj
      assertViewShape(v)
      assert.equal(v.kind, 'legend-page')
      pages++
      const person = pack.personById.get(dnaId)!
      const legend = v.legend as Obj
      assert.deepEqual({
        dnaId: legend.dnaId, knownAs: legend.knownAs, firstName: legend.firstName, lastName: legend.lastName,
        fullName: legend.fullName, nationality: legend.nationality, birthYear: legend.birthYear, look: legend.look,
      }, {
        dnaId, knownAs: person.knownAs, firstName: person.firstName, lastName: person.lastName,
        fullName: person.fullName ?? null, nationality: person.nationality, birthYear: person.birthYear, look: dnaId,
      }, `legend ${dnaId}`)
      const hasPlayer = pack.dnaById.has(dnaId)
      if (hasPlayer) { assert.ok(v.player, `page ${dnaId} has a player part`); bothParts++ } else { assert.equal(v.player, null, `page ${dnaId} has no player part`); coachOnly++ }
      const coach = v.coach as Obj
      assert.ok(coach, `page ${dnaId} has a coach part`)
      const spells = expectedSpells(dnaId)
      assert.deepEqual(coach.spells, spells, `coach ${dnaId} spells`)
      if (!spells.length) noSpells++
      const honours = expectedHonours(dnaId)
      assert.deepEqual(coach.honours, honours, `coach ${dnaId} honours`)
      if (!honours.length) noHonours++
      const clones = expectedClones.get(dnaId) ?? []
      assert.deepEqual(coach.clones, clones, `coach ${dnaId} clones`)
      for (const c of clones) {
        if (c.record !== null) retiredCoaches++
        else if (c.clubId !== null) atWork++
        else withoutClub++
        if (c.user) userManagerPages++
      }
      for (const c of coach.clones as Obj[]) assert.ok(!('cloneId' in c) && !('living' in c), `coach part of ${dnaId} lists no player clone`)
      if (hasPlayer) {
        const player = v.player as Obj
        const dna = pack.dnaById.get(dnaId)!
        assert.deepEqual({
          primeYear: player.primeYear, role: player.role, mainPosition: player.mainPosition, playingStyle: player.playingStyle,
          career: player.career, palmares: player.palmares, noHonours: player.noHonours, clubName: player.clubName,
        }, {
          primeYear: dna.primeYear, role: dna.role, mainPosition: dna.mainPosition, playingStyle: dna.playingStyle ?? null,
          career: dna.career ?? null, palmares: dna.palmares.map((h) => ({ competition: h.competition, count: h.count })),
          noHonours: dna.noHonours ?? false, clubName: pack.pack.clubs.find((c) => c.id === dna.club)?.name ?? null,
        }, `dna ${dnaId} player part`)
        const want = [...Object.values(w.clones).filter((c) => c.dnaId === dnaId).map((c) => [c.id, true, c.name.generation] as const),
          ...Object.values(w.history.retired).filter((r) => r.dnaId === dnaId).map((r) => [r.cloneId, false, r.name.generation] as const)]
          .sort((a, b) => a[2] - b[2] || a[0] - b[0])
        assert.deepEqual((player.clones as Obj[]).map((c) => [c.cloneId, c.living, (c.name as Obj).generation]), want, `dna ${dnaId} player clones`)
        for (const c of player.clones as Obj[]) assert.ok(!('record' in c) && !('user' in c), `player part of ${dnaId} lists no coach clone`)
      }
      for (const [o, path] of objects(v)) for (const k of Object.keys(o)) assert.ok(!ALMANAC_BANNED.has(k), `legend page ${dnaId}${path}.${k}`)
    }
    assert.ok(pages > 0, `${pages} coach pages`)
    assert.ok(atWork > 0, 'a coach clone at work')
    assert.ok(withoutClub > 0, 'a coach clone without a club')
    assert.ok(retiredCoaches > 0, 'a retired coach record')
    assert.ok(userManagerPages > 0, "the user's manager among the coach clones")
    assert.ok(bothParts > 0, 'a person with both parts')
    assert.ok(coachOnly > 0, 'a person with a coach part alone')
    assert.ok(noSpells > 0, 'a coach whose pack holds no spells')
    assert.ok(noHonours > 0, 'a coach whom no trophy names')
  },
}
