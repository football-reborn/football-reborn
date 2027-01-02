// Rows of WM-97, WM-98: a young clone's renewal. A clone under WM97.unsettledFrom (20) is never unsettled and never refuses
// to renew; a renewal that ended in a window opens again on the third day with the same reservation wage; a youth
// agreement's first contract takes 0.9 of rw; a youth agreement in its last season is in the contracts ending list and in
// the contracts query; the card's renewalBlock gives why the renewal is barred and when it opens again (a window day, the
// next matchday or after the window). Run by renewal-young.test.ts and by specs/adapters/negotiation-young.ts.
import assert from 'node:assert/strict'

import {
  ATTR_INDEX, WM39, WM97, WM98, ageOf, ambitionZ, applyCommand, assertViewShape, buildPackIndex, createCareer, demand, floorFactor,
  inTalks, managersOf, marketDay, negotiationDraws, pendingDecisions, placeAt, placeRefusal, refuses, renewalEnded, renewalPrompts, reservationWage, runQuery, unsettled,
  worldHash, type Clone, type CloneCardView, type CloneId, type Command, type EngineEvent, type NewspaperView, type Negotiation, type Session, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const MD = 38
const user = (s: Session) => s.world.userClubId!

function must(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
function refused(s: Session, cmd: Command, code: string): void {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before, `${JSON.stringify(cmd)} changed the session`)
}
/** The answers a test gives to what blocks: walk away from a reply, the auto lineup, the emergency signing. */
function answerAll(s: Session): void {
  for (let d = pendingDecisions(s)[0]; d; d = pendingDecisions(s)[0]) {
    if (d.kind === 'negotiation-reply') must(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') must(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') must(s, { type: 'auto-sign-emergency' })
    else assert.fail(`unexpected decision ${d.kind}`)
  }
}
function day(s: Session): EngineEvent[] {
  answerAll(s)
  return must(s, { type: s.world.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
}
function toMatchday(s: Session, next: number): void {
  while (!(s.world.phase.kind === 'matchday' && s.world.phase.next === next)) day(s)
}
function summer(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  must(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
const own = (s: Session): Clone[] => Object.values(s.world.clones).filter((c) => c.clubId === user(s) && c.contract).sort((a, b) => a.id - b.id)
const renewal = (s: Session, cloneId: CloneId): Negotiation => s.world.market!.negotiations.filter((n) => n.kind === 'renewal' && n.cloneId === cloneId).at(-1)!
const cardOf = (s: Session, cloneId: CloneId): CloneCardView => {
  const card = runQuery(s, { type: 'clone', cloneId }) as CloneCardView
  assertViewShape(card)
  return card
}
/** Makes `c` ambitious with no starts this season or last, at winter-window day 1 of season 1 (19 matchdays). */
function restless(s: Session, c: Clone): void {
  c.potential[ATTR_INDEX.ambition] = 255
  c.seasonStats.starts = 0
  c.lastSeason.starts = 0
  s.world.phase = { kind: 'winter-window', day: 1 }
}
/** Moves the next talks' id to one whose draw makes `c` refuse for his place (WM-97: 90% of them with no start). */
function refusingTalks(w: World, c: Clone): void {
  const market = (w.market ??= { negotiations: [], nextNegotiationId: 1 })
  while (!refuses(w, { id: market.nextNegotiationId, kind: 'renewal', cloneId: c.id } as Negotiation)) market.nextNegotiationId++
}
const lastSeason = (c: Clone, w: World): void => { c.contract = { ...c.contract!, untilSeason: w.season } }

/** NEG-062: a clone under 20 is never unsettled and never refuses to renew; one aged 20 or more with the same record refuses. */
export function neg062(): void {
  const s = summer('neg-062'), w = s.world
  const young = own(s).find((c) => ageOf(c, w.season) < WM97.unsettledFrom)!
  const older = own(s).find((c) => ageOf(c, w.season) >= WM97.unsettledFrom)!
  assert.ok(young && older, 'an own clone under 20 and one 20 or more')
  restless(s, young)
  restless(s, older)
  assert.equal(unsettled(w, young), false, 'a clone under 20 is never unsettled')
  assert.equal(unsettled(w, older), true, 'an ambitious clone aged 20 or more with no starts is unsettled')
  for (const c of [young, older]) lastSeason(c, w)
  const py = renewalPrompts(s, young.id)[0], po = renewalPrompts(s, older.id)[0]
  assert.ok(py && po, 'both may renew')
  must(s, { type: 'open-negotiation', cloneId: young.id, wageK: py.demandWageK, years: py.demandYears })
  refusingTalks(w, older)
  must(s, { type: 'open-negotiation', cloneId: older.id, wageK: po.demandWageK, years: po.demandYears })
  day(s)
  const ny = renewal(s, young.id), no = renewal(s, older.id)
  assert.equal(ny.status, 'completed', 'the clone under 20 agrees at his demand')
  assert.deepEqual([no.status, no.end, no.refusal], ['closed', 'refused', 'place'], 'the clone 20 or more refuses as unsettled')
  assert.equal(no.endedDay, 2, 'the refusal ended on window day 2')
}

/** NEG-063: a renewal that ended on window day d bars the next opening until day d + 3, and the retry draws the same reservation wage. */
export function neg063(): void {
  const s = summer('neg-063'), w = s.world
  const c = own(s).find((x) => !x.contract!.academy && demand(w, s.derived, x.id).wageK >= 10)!
  assert.ok(c, 'an own clone demanding 10k or more')
  lastSeason(c, w)
  const p = renewalPrompts(s, c.id)[0]
  assert.ok(p, 'the card carries the renewal')
  must(s, { type: 'open-negotiation', cloneId: c.id, wageK: 3, years: p.demandYears })
  const first = renewal(s, c.id), draws = negotiationDraws(w, user(s), c.id), rw = first.hidden.reservationWageK!
  day(s)
  assert.deepEqual([first.status, first.end, first.endedDay], ['closed', 'terms', 2], 'the clone walks away on window day 2')
  assert.equal(renewalEnded(w, user(s), c.id), true)
  assert.deepEqual(renewalPrompts(s, c.id), [])
  const open = (): Command => ({ type: 'open-negotiation', cloneId: c.id, wageK: p.demandWageK, years: p.demandYears })
  refused(s, open(), 'renewal-ended')
  assert.deepEqual(cardOf(s, c.id).renewalBlock, { reason: 'refused', opens: { kind: 'day', day: 2 + WM98.retryDays, days: WM98.retryDays }, leaves: true })
  for (const d of [3, 4]) {
    day(s)
    assert.deepEqual(w.phase, { kind: 'summer-window', day: d })
    refused(s, open(), 'renewal-ended')
    assert.deepEqual(renewalPrompts(s, c.id), [], `day ${d}`)
  }
  day(s)
  assert.deepEqual(w.phase, { kind: 'summer-window', day: 5 })
  assert.equal(renewalEnded(w, user(s), c.id), false, 'day 5 opens again')
  assert.equal(renewalPrompts(s, c.id).length, 1)
  assert.deepEqual(negotiationDraws(w, user(s), c.id), draws, 'the same window draws the same u')
  must(s, open())
  const second = renewal(s, c.id)
  assert.ok(Math.abs(second.hidden.reservationWageK! - rw) < 1e-9, 'the retry keeps the same reservation wage')
  assert.equal(second.endedDay, undefined, 'an open renewal has no ending day')
}

/** NEG-064: a youth agreement's first contract takes 0.9 of rw, with no present-wage raise rule and the 70% floor limit. */
export function neg064(): void {
  const s = summer('neg-064'), w = s.world, u = user(s)
  const kid = own(s).find((x) => x.contract!.academy)!
  assert.ok(kid, 'an own clone on a youth agreement')
  const p = renewalPrompts(s, kid.id)[0]
  assert.ok(p, 'the card carries Renew contract for a youth agreement')
  const years = Math.max(p.demandYears, kid.contract!.untilSeason - w.season)
  assert.ok(years <= 5, `the youth agreement reaches season + 5`)
  must(s, { type: 'open-negotiation', cloneId: kid.id, wageK: p.demandWageK, years })
  const n = renewal(s, kid.id)
  const memo = marketDay(w, s.derived, false, managersOf(w, s.pack))
  const place = placeAt(s.derived, memo, u, kid) === 2 ? 'starter' : 'reserve'
  const dem = demand(w, s.derived, kid.id).wageK
  const expected = reservationWage(dem, negotiationDraws(w, u, kid.id).u) * floorFactor(ageOf(kid, w.season), ambitionZ(kid), place) * WM97.firstContract
  assert.ok(Math.abs(n.hidden.reservationWageK! - expected) < 1e-9, `rw ${n.hidden.reservationWageK} against ${expected}`)
  assert.equal(n.hidden.leastPct, undefined, 'the youth agreement keeps the 70% floor limit')
  day(s)
  assert.equal(renewal(s, kid.id).status, 'completed', 'the demand meets the floor')
}

/** NEG-065: a youth agreement in its last season is in the summer day 1 contracts ending list (marked academy) and in contracts (lastSeason, demand). */
export function neg065(): void {
  const s = summer('neg-065'), w = s.world, u = user(s)
  const kid = own(s).find((c) => c.contract!.academy)!
  const adult = own(s).find((c) => !c.contract!.academy && c.contract!.renewalWageK === undefined && c.contract!.untilSeason > w.season)!
  assert.ok(kid && adult, 'an own academy clone and a professional clone')
  kid.contract = { ...kid.contract!, untilSeason: w.season }
  adult.contract = { ...adult.contract!, untilSeason: w.season }
  const paper = runQuery(s, { type: 'newspaper' }) as NewspaperView
  assertViewShape(paper)
  const list = paper.contractsEnding.find((l) => l.untilSeason === w.season)
  assert.ok(list, 'summer day 1 lists contracts ending this season')
  const entry = list.clones.find((x) => x.cloneId === kid.id), adultEntry = list.clones.find((x) => x.cloneId === adult.id)
  assert.ok(entry && adultEntry, 'the youth agreement and the professional contract are both listed')
  assert.equal(entry.academy, true, 'the youth agreement is marked academy')
  assert.equal(adultEntry.academy, false)
  const contracts = runQuery(s, { type: 'contracts' })
  assertViewShape(contracts)
  assert.equal(contracts.kind, 'contracts')
  const row = contracts.rows.find((r) => r.row.cloneId === kid.id)!
  assert.ok(row, 'the contracts query holds the youth agreement')
  assert.equal(row.lastSeason, true, 'a youth agreement in its last season is a last season')
  const d = demand(w, s.derived, kid.id)
  assert.deepEqual([row.demandWageK, row.demandYears], [d.wageK, d.years], 'with its demand')
}

/** NEG-066: the card's renewalBlock names why a renewal is barred and when it opens: a window day, the next matchday or after the window. */
export function neg066(): void {
  // a window day: a clone walks away on terms on day 2, and the user's walk-away the same day
  {
    const s = summer('neg-066-day'), w = s.world
    const a = own(s).find((x) => !x.contract!.academy && demand(w, s.derived, x.id).wageK >= 10)
    assert.ok(a, 'an own clone demanding 10k or more')
    lastSeason(a, w)
    const pa = renewalPrompts(s, a.id)[0]
    must(s, { type: 'open-negotiation', cloneId: a.id, wageK: 3, years: pa.demandYears })
    day(s)
    assert.deepEqual(cardOf(s, a.id).renewalBlock, { reason: 'refused', opens: { kind: 'day', day: 2 + WM98.retryDays, days: WM98.retryDays }, leaves: true })
    const b = own(s).find((x) => x.id !== a.id && !inTalks(w, x.id) && !x.contract!.academy && demand(w, s.derived, x.id).wageK >= 10)
    assert.ok(b, 'another own clone demanding 10k or more in no talks')
    lastSeason(b, w)
    const pb = renewalPrompts(s, b.id)[0]
    must(s, { type: 'open-negotiation', cloneId: b.id, wageK: Math.ceil(pb.demandWageK * 0.75), years: pb.demandYears })
    must(s, { type: 'walk-away', negotiationId: renewal(s, b.id).id })
    assert.deepEqual(cardOf(s, b.id).renewalBlock, { reason: 'walked-away', opens: { kind: 'day', day: 2 + WM98.retryDays, days: WM98.retryDays }, leaves: true })
  }
  // outside a window: a renewal that ended on matchday 2 opens again after the next matchday is played
  {
    const s = summer('neg-066-matchday'), w = s.world
    toMatchday(s, 2)
    const c = own(s).find((x) => !x.contract!.academy && !unsettled(w, x) && demand(w, s.derived, x.id).wageK >= 10)!
    assert.ok(c, 'a settled own clone on matchday 2')
    lastSeason(c, w)
    const p = renewalPrompts(s, c.id)[0]
    must(s, { type: 'open-negotiation', cloneId: c.id, wageK: 3, years: p.demandYears })
    day(s)
    assert.deepEqual(w.phase, { kind: 'matchday', next: 3 })
    assert.deepEqual(cardOf(s, c.id).renewalBlock, { reason: 'refused', opens: { kind: 'matchday' }, leaves: true })
    assert.equal(renewalEnded(w, user(s), c.id), true)
  }
  // a refusal for his place opens again on the same day as any other; a save's closed renewal with no endedDay after the window
  {
    const s = summer('neg-066-place'), w = s.world
    const c = own(s).find((x) => ageOf(x, w.season) >= WM97.unsettledFrom && !x.contract!.academy)!
    assert.ok(c, 'an own clone aged 20 or more')
    restless(s, c)
    lastSeason(c, w)
    refusingTalks(w, c)
    const p = renewalPrompts(s, c.id)[0]
    must(s, { type: 'open-negotiation', cloneId: c.id, wageK: p.demandWageK, years: p.demandYears })
    day(s)
    const n = renewal(s, c.id)
    assert.deepEqual([n.end, n.refusal, n.endedDay], ['refused', 'place', 2])
    assert.deepEqual(cardOf(s, c.id).renewalBlock, { reason: 'place', opens: { kind: 'day', day: 2 + WM98.retryDays, days: WM98.retryDays }, leaves: true })
    const again: Command = { type: 'open-negotiation', cloneId: c.id, wageK: p.demandWageK, years: p.demandYears }
    refused(s, again, 'renewal-ended')
    for (let d = 3; d <= 4; d++) {
      day(s)
      assert.deepEqual(cardOf(s, c.id).renewalBlock, { reason: 'place', opens: { kind: 'day', day: 2 + WM98.retryDays, days: 5 - d }, leaves: true })
      refused(s, again, 'renewal-ended')
    }
    day(s)
    assert.deepEqual(w.phase, { kind: 'winter-window', day: 5 })
    assert.equal(cardOf(s, c.id).renewalBlock ?? null, null)
    assert.equal(renewalPrompts(s, c.id).length, 1, 'day 5 opens again')
    must(s, again)
  }
  {
    const s = summer('neg-066-old'), w = s.world
    const c = own(s).find((x) => !x.contract!.academy && demand(w, s.derived, x.id).wageK >= 10)!
    lastSeason(c, w)
    const p = renewalPrompts(s, c.id)[0]
    must(s, { type: 'open-negotiation', cloneId: c.id, wageK: 3, years: p.demandYears })
    day(s)
    const n = renewal(s, c.id)
    delete n.endedDay   // a closed renewal saved before endedDay existed
    assert.deepEqual(cardOf(s, c.id).renewalBlock, { reason: 'refused', opens: { kind: 'after-window' }, leaves: true })
    for (let d = 3; d <= 5; d++) day(s)
    assert.deepEqual(w.phase, { kind: 'summer-window', day: 5 })
    refused(s, { type: 'open-negotiation', cloneId: c.id, wageK: p.demandWageK, years: p.demandYears }, 'renewal-ended')
  }
  // a clone who ended the talks for another reason reads refused; a renewal ended by the deadline reads terms
  {
    const s = summer('neg-066-refused'), w = s.world
    const c = own(s).find((x) => !x.contract!.academy && demand(w, s.derived, x.id).wageK >= 10)!
    lastSeason(c, w)
    const p = renewalPrompts(s, c.id)[0]
    must(s, { type: 'open-negotiation', cloneId: c.id, wageK: 3, years: p.demandYears })
    day(s)
    const n = renewal(s, c.id)
    n.end = 'refused'
    n.refusal = 'wage'
    assert.deepEqual(cardOf(s, c.id).renewalBlock, { reason: 'refused', opens: { kind: 'day', day: 2 + WM98.retryDays, days: WM98.retryDays }, leaves: true })
    n.end = 'deadline'
    delete n.refusal
    assert.deepEqual(cardOf(s, c.id).renewalBlock, { reason: 'terms', opens: { kind: 'day', day: 2 + WM98.retryDays, days: WM98.retryDays }, leaves: true })
  }
}

/** NEG-067: an unsettled clone's chance to refuse falls with his starts share, each talks draws once, and the draws follow the chance. */
export function neg067(): void {
  const s = summer('neg-067'), w = s.world
  const c = own(s).find((x) => ageOf(x, w.season) >= WM97.unsettledFrom && !x.contract!.academy)!
  assert.ok(c, 'an own clone aged 20 or more')
  restless(s, c)
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`)
  near(placeRefusal(w, c), 0.9)
  c.seasonStats.starts = 3   // of 19
  near(placeRefusal(w, c), 0.9 - 0.4 * (3 / 19) / 0.3)
  c.seasonStats.starts = 6   // 31.6%, over the bar
  assert.equal(placeRefusal(w, c), 0)
  const talks = (id: number) => ({ id, kind: 'renewal', cloneId: c.id, hidden: {} }) as unknown as Negotiation
  assert.equal(refuses(w, talks(1)), false, 'a settled clone never refuses for his place')
  for (const starts of [0, 5]) {
    c.seasonStats.starts = starts
    const chance = placeRefusal(w, c)
    let no = 0
    for (let id = 1; id <= 2000; id++) {
      const answer = refuses(w, talks(id))
      if (id <= 20) assert.equal(refuses(w, talks(id)), answer, 'the same talks give the same answer')
      if (answer) no++
    }
    assert.ok(Math.abs(no / 2000 - chance) < 0.04, `${starts} starts: ${no / 2000} refusals against ${chance}`)
  }
}
