// Rows on the codec and the world checks (SAV-001, SAV-006, SAV-013, SAV-014; runtime-design §9.15), on the synthetic
// 20-club fixture driven by commands alone, as golden.test.ts drives it. Run by codec.test.ts and by specs/adapters/save.ts.
import assert from 'node:assert/strict'

import {
  applyCommand, buildPackIndex, careerWorld, createCareer, decodeWorld, encodeWorld, generateWorld, harnessUserClub, pendingDecisions, withGenerated,
  worldHash, type CloneId, type ClubId, type Command, type Session, type World, type WorldErrorCode, type WorldJson,
} from '../src/index.ts'
import { CLUBS, OFFICIAL, OFFICIAL_CLUBS, SMALL, TWO } from './generate-packs.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

export const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

export function apply(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

/**
 * One command of golden.test.ts's walk: Walk away from a bid waiting for the user, else complete the draft, play the matchday,
 * advance the window day, continue at the season's end or draft the youth.
 */
export function step(s: Session): void {
  // WM-282, WM-135: the user's board may sack him; he takes the first offer.
  const offer = pendingDecisions(s).find((d) => d.kind === 'job-offer')
  if (offer?.kind === 'job-offer') return apply(s, { type: 'accept-offer', offerId: offer.offerId })
  const bid = pendingDecisions(s).find((d) => d.kind === 'negotiation-reply')
  if (bid?.kind === 'negotiation-reply') return apply(s, { type: 'walk-away', negotiationId: bid.negotiationId })
  const p = s.world.phase
  if (p.kind === 'draft') apply(s, { type: 'auto-complete-draft' })
  else if (p.kind === 'matchday') apply(s, { type: 'play-matchday' })
  else if (p.kind === 'cup-day') apply(s, { type: 'play-cup-day' })
  else if (p.kind === 'season-end') apply(s, p.stage.name === 'summary' ? { type: 'continue' } : { type: 'auto-draft-youth' })
  else apply(s, { type: 'advance-window-day' })
}

/** A career of the fixture on `seed`, the user at its first club (or `userClubId`), walked until `until` holds; `each` sees it after every command. */
export function career(seed: string, until: (s: Session) => boolean, each?: (s: Session) => void, userClubId = pack.league.clubIds[0]): Session {
  const s = createCareer(pack, { seed, userClubId, ...testUser(pack) }) as Session
  each?.(s)
  for (let n = 0; !until(s); n++) {
    assert.ok(n < 5000, `${seed}: no stop in 5000 commands`)
    step(s)
    each?.(s)
  }
  return s
}
/** Whether the world stands at `phase` of `season` (a matchday's `next`, a window's `day`). */
export const at = (season: number, kind: World['phase']['kind'], n?: number) => (s: Session): boolean => {
  const p = s.world.phase
  return s.world.season === season && p.kind === kind && (n === undefined || (p.kind === 'matchday' ? p.next : 'day' in p ? p.day : -1) === n)
}

/** The world's JSON as the save stores it. */
export const jsonOf = (w: World): WorldJson => JSON.parse(JSON.stringify(encodeWorld(w))) as WorldJson
/** The codes decodeWorld refuses `json` with, sorted and each once; [] when it loads. */
export function codes(json: unknown): WorldErrorCode[] {
  const d = decodeWorld(json)
  return 'errors' in d ? [...new Set(d.errors.map((e) => e.code))].sort() : []
}
/** The world decoded from `w`'s JSON. */
export function roundTrip(w: World): World {
  const d = decodeWorld(jsonOf(w))
  assert.ok('world' in d, `refused: ${'errors' in d ? JSON.stringify(d.errors.slice(0, 3)) : ''}`)
  return d.world
}

const PHASES = ['draft', 'matchday', 'season-end summary', 'season-end youth-draft', 'summer-window', 'winter-window']

export function sav001(): void {
  // the row's own seeds sav-001-a and sav-001-b at the first club; the board keeps the user (boardKeepsUser), so the sackings that moved them to sav-001-a at club 103 and sav-001-m no longer end the walk
  for (const [seed, userClubId] of [['sav-001-a', pack.league.clubIds[0]], ['sav-001-b', pack.league.clubIds[0]]] as const) {
    const phases = new Set<string>()
    career(seed, at(2, 'summer-window', 2), (s) => {
      const p = s.world.phase
      phases.add(p.kind === 'season-end' ? `season-end ${p.stage.name}` : p.kind)
      assert.equal(worldHash(roundTrip(s.world)), worldHash(s.world), `${seed}: ${JSON.stringify(p)} of season ${s.world.season}`)
    }, userClubId)
    assert.deepEqual([...phases].sort(), PHASES)
  }
  sav001Small()
}

/**
 * WM-248…WM-252: the same walk on a career of two leagues without Liga Secunda in the areas 0 and 2, on a small almanac
 * whose missing players, coaches and clubs the game generated; the generated part, sent through JSON as the save carries it,
 * rebuilds the career's pack, and every world decoded from its JSON keeps its areas and its worldHash.
 */
export function sav001Small(): void {
  // the row's own seed sav-001-small; the board keeps the user (boardKeepsUser), so the sacking that moved it to sav-001-small-5 no longer ends the walk
  const seed = 'sav-001-small'
  const g = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed })
  const added = JSON.parse(JSON.stringify(g.added)) as typeof g.added
  assert.deepEqual(withGenerated(SMALL, CLUBS, added), { pack: g.pack, clubs: g.clubs })
  const small = buildPackIndex(g.pack, 'sav-001-small')
  const s = createCareer(small, {
    seed, league: 0, userClubId: harnessUserClub(small, careerWorld(small, seed, [], TWO)), clubs: g.clubs, ...testUser(small), size: TWO,
  })
  assert.ok(!('error' in s), 'the small-world career')
  const phases = new Set<string>()
  const check = () => {
    const p = s.world.phase
    phases.add(p.kind === 'season-end' ? `season-end ${p.stage.name}` : p.kind)
    const back = roundTrip(s.world)
    assert.deepEqual(back.areas, [0, 2])
    assert.equal(worldHash(back), worldHash(s.world), `${seed}: ${JSON.stringify(p)} of season ${s.world.season}`)
  }
  check()
  for (let n = 0; !at(2, 'summer-window', 2)(s); n++) {
    assert.ok(n < 5000, `${seed}: no stop in 5000 commands`)
    step(s)
    check()
  }
  assert.deepEqual([...phases].sort(), ['cup-day', ...PHASES])   // WM-262: a world with cups has the user's cup days
  // the areas a smaller world names: 2 to 4 of the areas 0–3 in order, absent when league l plays area l
  for (const areas of [[2, 0], [0, 4], [0], [0, 1]]) assert.deepEqual(codes({ ...jsonOf(s.world), areas }), ['range'], JSON.stringify(areas))
}

// SAV-006's fixtures break one value of a world after matchday 10 of season 1 in which the user's club has a stored lineup.
type Broken = (j: WorldJson) => void
const clonesOf = (j: WorldJson) => Object.values(j.clones)
const userClub = (j: WorldJson) => j.userClubId!
/** Clones of an AI club that no lineup, negotiation or pre-agreed purchase names, the first `n`. */
function quiet(j: WorldJson, n = 1) {
  const named = new Set<number>([
    ...(j.market?.negotiations ?? []).map((x) => x.cloneId), ...(j.pendingTransfers ?? []).map((x) => x.cloneId),
    ...Object.values(j.clubs).flatMap((k) => [...(k.lineup?.starters ?? []), ...(k.lineup?.bench ?? []), ...Object.values(k.takers ?? {}).flat()]),
  ])
  const out = clonesOf(j).filter((c) => c.clubId !== null && c.clubId !== userClub(j) && !named.has(c.id)).slice(0, n)
  assert.equal(out.length, n)
  return out
}
const otherClub = (j: WorldJson, ...not: (number | null)[]) => Object.values(j.clubs).find((k) => !not.includes(k.id))!.id
export const SAV006: [WorldErrorCode, Broken][] = [
  ['shape', (j) => { delete (quiet(j)[0] as Partial<WorldJson['clones'][number]>).form }],
  ['version', (j) => { (j as { worldVersion: number }).worldVersion = 3 }],
  ['range', (j) => { quiet(j)[0].potential[0] = 0 }],
  ['unknown-club', (j) => { quiet(j)[0].clubId = 999_999 as ClubId }],
  ['duplicate-dna', (j) => {
    const [a, b] = quiet(j, 40).filter((c) => c.name.generation === 1)
    b.dnaId = a.dnaId
  }],
  ['clone-placement', (j) => {   // on the youth-draft world
    assert.ok(j.phase.kind === 'season-end' && j.phase.stage.name === 'youth-draft')
    j.phase.stage.draft.prospects[0] = quiet(j)[0].id
  }],
  ['lineup', (j) => { j.clubs[userClub(j)].lineup!.starters[0] = 999_999 as CloneId }],
  ['phase', (j) => { j.phase = { kind: 'matchday', next: 3 } }],
  ['ledger', (j) => { j.clubs[userClub(j)].finance.budgetK += 1 }],
  ['contract', (j) => { quiet(j)[0].contract = null }],
  ['negotiation', (j) => {
    const c = quiet(j)[0], market = j.market ?? { negotiations: [], nextNegotiationId: 1 }
    market.negotiations.push({
      id: market.nextNegotiationId, kind: 'purchase', buyerId: userClub(j), sellerId: otherClub(j, c.clubId, userClub(j)), cloneId: c.id, openedDay: 1,
      status: 'open', end: null, stage: 'fee', turn: 'seller', fee: { round: 1, offerK: 100, counterK: null, agreedK: null, rivalK: null }, terms: null,
      hidden: { reservationK: null, reservationWageK: null, limitK: null, need: null },
    })
    market.nextNegotiationId++
    j.market = market
  }],
  ['ids', (j) => { j.nextCloneId = 1 }],
  ['press', (j) => { j.press!.newsCursor = (j.news?.length ?? 0) + 1 }],
  ['identity', (j) => { quiet(j)[0].name.dnaCode = 'Ab1' }],
]
/**
 * The fixture worlds of SAV-006 from one career: after matchday 10 of season 1, the user's club with a stored lineup of eleven of
 * its clones; and season 1's youth draft before its first pick, for the check of its prospects.
 */
export function sav006Worlds(): { matchday: WorldJson; youthDraft: WorldJson } {
  let matchday: WorldJson | undefined
  const youth = (s: Session) => s.world.phase.kind === 'season-end' && s.world.phase.stage.name === 'youth-draft'
  const s = career('sav-006', youth, (x) => { if (!matchday && at(1, 'matchday', 11)(x)) matchday = jsonOf(x.world) })
  assert.ok(matchday)
  const user = userClub(matchday)
  matchday.clubs[user].lineup = { formation: '4-4-2', starters: clonesOf(matchday).filter((c) => c.clubId === user).slice(0, 11).map((c) => c.id) }
  return { matchday, youthDraft: jsonOf(s.world) }
}
export function sav006(): void {
  const worlds = sav006Worlds()
  const base = { matchday: JSON.stringify(worlds.matchday), youthDraft: JSON.stringify(worlds.youthDraft) }
  for (const [k, b] of Object.entries(base)) assert.deepEqual(codes(JSON.parse(b)), [], `the unbroken ${k} world loads`)
  for (const [code, brk] of SAV006) {
    const j = JSON.parse(code === 'clone-placement' ? base.youthDraft : base.matchday) as WorldJson
    brk(j)
    assert.deepEqual(codes(j), [code], code)
  }
}

export function sav013(): void {
  const s = career('sav-013', at(1, 'matchday', 13))
  const kept = (w: World) => Object.values(w.clones).map((c) => [c.condition, c.development, c.seasonStats, c.lastSeason, c.careerStats])
  assert.deepEqual(kept(roundTrip(s.world)), kept(s.world))
  const breaks: Broken[] = [
    (j) => { clonesOf(j)[0].condition = 101 }, (j) => { clonesOf(j)[0].development.e30 = -1 },
    (j) => { clonesOf(j)[0].seasonStats.starts = -1 }, (j) => { clonesOf(j)[0].careerStats.goals = -1 },
  ]
  for (const brk of breaks) {
    const j = jsonOf(s.world)
    brk(j)
    assert.deepEqual(codes(j), ['range'])
  }
}

export function sav014(): void {
  // the row's own seed sav-014; the board keeps the user (boardKeepsUser), so the sacking that moved it to sav-014-10 no longer ends the walk
  const s = career('sav-014', at(2, 'summer-window', 1))
  const w = s.world, back = roundTrip(w)
  const kept = (x: World) => Object.values(x.clones).map((c) => [c.name, c.shirt, c.seasons, c.trophies])
  assert.deepEqual(kept(back), kept(w))
  assert.deepEqual([back.history.retired, back.bank.generations], [w.history.retired, w.bank.generations])
  assert.ok(Object.keys(w.history.retired).length > 0 && Object.values(w.clones).some((c) => c.trophies.length > 0), 'records and trophies to keep')
  const breaks: Broken[] = [
    (j) => {
      const [a, b] = clonesOf(j).filter((c) => c.clubId === userClub(j))
      b.shirt = a.shirt
    },
    (j) => { clonesOf(j)[0].name.dnaCode = 'Ab1' },
    (j) => { const c = clonesOf(j)[0]; c.name.generation = j.bank.generations[c.dnaId] + 1 },
    (j) => { const c = clonesOf(j)[0], r = Object.values(j.history.retired)[0]; j.history.retired[c.id] = { ...r, cloneId: c.id } },
  ]
  for (const brk of breaks) {
    const j = jsonOf(w)
    brk(j)
    assert.deepEqual(codes(j), ['identity'])
  }
}
