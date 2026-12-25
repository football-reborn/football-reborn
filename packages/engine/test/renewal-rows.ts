// Rows of WM-98, WM-99, WM-111: the user's
// club renews any of its clones under contract or youth agreement at any time, for a length that runs past the contract; one
// agreed before the last season replaces the contract at once, its wage paid from the next matchday played; one in the last
// season works as before; AI clubs renew only in the last season. The renewal may end in the contract's last season, so it can
// change the wage alone, and a clone with five seasons to run renews for 5. Run by renewals.test.ts and by
// specs/adapters/renewals.ts.
import assert from 'node:assert/strict'

import {
  WM39, ageOf, applyCommand, buildPackIndex, createCareer, demand, expireContracts, pendingDecisions, renewalPrompts, unsettled,
  wageBillK, worldHash,
  type Clone, type CloneId, type Command, type EngineEvent, type Negotiation, type Session, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function summer(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  must(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
function must(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
/** The command is rejected with `code` and changes nothing: world, journal and version. */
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
    else assert.fail(`unexpected ${d.kind}`)
  }
}
/** One day on: the window day or the matchday, after answering what blocks. */
function day(s: Session): EngineEvent[] {
  answerAll(s)
  return must(s, { type: s.world.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
}
function toMatchday(s: Session, next: number): void {
  while (!(s.world.phase.kind === 'matchday' && s.world.phase.next === next)) day(s)
}
const user = (s: Session) => s.world.userClubId!
/** The wages the user's club has paid this season, in k. */
const paid = (s: Session) => s.world.clubs[user(s)].finance.season.wagesK
/** The user's clone with a contract, settled (WM-97), demanding at least 10k a matchday, first by id; `academy` picks a youth agreement of a clone under 16. */
function ownClone(s: Session, academy = false): Clone {
  const w = s.world
  const c = Object.values(w.clones).filter((x) => x.clubId === user(s) && x.contract && x.contract.academy === academy && !unsettled(w, x)
    && (academy ? ageOf(x, w.season) < WM39.eligibleAge : demand(w, s.derived, x.id).wageK >= 10)).sort((a, b) => a.id - b.id)[0]
  assert.ok(c, academy ? 'a settled academy clone' : 'a settled clone demanding 10k or more')
  return c
}
const renewal = (s: Session, cloneId: CloneId): Negotiation =>
  s.world.market!.negotiations.filter((n) => n.kind === 'renewal' && n.cloneId === cloneId).at(-1)!
const offer = (c: Clone, wageK: number, years: number): Command => ({ type: 'open-negotiation', cloneId: c.id, wageK, years })

/**
 * REN-001: a renewal opened on matchday 3 with a clone two seasons from his last, at twice his demand for 3 seasons, is agreed as
 * the matchday is played: the contract is replaced at once, its wage paid from matchday 4 and its last season the current + 3.
 * The same on a window day with an academy clone's youth agreement, paid from matchday 1.
 */
export function ren001(): void {
  const s = summer('ren-001'), w = s.world
  toMatchday(s, 3)
  const c = ownClone(s), old = c.contract!.wageK
  c.contract = { ...c.contract!, untilSeason: w.season + 2 }
  const p = renewalPrompts(s, c.id)[0]
  assert.ok(p, 'the card carries Renew contract for a clone two seasons from his last')
  const wageK = 2 * p.demandWageK
  assert.notEqual(wageK, old)
  must(s, offer(c, wageK, 3))
  const n = renewal(s, c.id)
  assert.deepEqual([n.status, n.turn, n.openedDay], ['open', 'clone', 3])
  const bill = wageBillK(w, user(s)), before = paid(s)
  answerAll(s)
  must(s, { type: 'play-matchday' })
  assert.equal(renewal(s, c.id).status, 'completed', 'the clone agrees as matchday 3 is played')
  assert.equal(paid(s) - before, bill, 'matchday 3 pays the old wage')
  assert.deepEqual(c.contract, { wageK, untilSeason: w.season + 3, academy: false }, 'the new contract replaces the old at once')
  assert.equal(wageBillK(w, user(s)) - bill, wageK - old)
  const items = (w.news ?? []).filter((i) => i.kind === 'renewal' && i.cloneId === c.id)
  assert.deepEqual(items.map((i) => [i.window, i.day, i.wageK, i.years]), [['season', 3, wageK, 3]])
  const next = wageBillK(w, user(s)), at4 = paid(s)
  answerAll(s)
  must(s, { type: 'play-matchday' })
  assert.equal(paid(s) - at4, next, 'matchday 4 pays the new wage')

  // a youth agreement on summer-window day 1, answered on day 2, paid from matchday 1
  const y = summer('ren-001-academy'), kid = ownClone(y, true)
  assert.ok(kid.contract!.untilSeason > y.world.season, 'his youth agreement runs past this season')
  const yp = renewalPrompts(y, kid.id)[0]
  assert.ok(yp, 'the card carries Renew contract for a youth agreement')
  const years = kid.contract!.untilSeason - y.world.season + 1, kidWage = 2 * yp.demandWageK
  must(y, offer(kid, kidWage, years))
  day(y)
  assert.equal(renewal(y, kid.id).status, 'completed')
  assert.deepEqual(kid.contract, { wageK: kidWage, untilSeason: y.world.season + years, academy: false })
  toMatchday(y, 1)
  assert.equal(kid.contract!.wageK, kidWage)
  const md1 = wageBillK(y.world, user(y)), from = paid(y)
  day(y)
  assert.equal(paid(y) - from, md1, 'matchday 1 pays the new wage')
}

/**
 * REN-002: for a clone two seasons from his last, an offer of 1 season, which ends before his contract's last season, is rejected
 * invalid-length with the world unchanged, on opening and on a counter; 2 seasons, which keep that last season, open and
 * counter (they were invalid-length too). A clone whose renewal is agreed has no Renew contract and is own-clone.
 */
export function ren002(): void {
  const s = summer('ren-002'), w = s.world
  const c = ownClone(s)
  c.contract = { ...c.contract!, untilSeason: w.season + 2 }
  const dem = demand(w, s.derived, c.id).wageK
  refused(s, offer(c, dem, 1), 'invalid-length')
  // the clone counters an offer between 60% of his demand and his reservation wage (WM-97)
  must(s, offer(c, Math.ceil(0.7 * dem), 2))
  day(s)
  const n = renewal(s, c.id)
  assert.deepEqual([n.status, n.turn], ['open', 'buyer'], 'the clone countered')
  refused(s, { type: 'counter', negotiationId: n.id, wageK: dem, years: 1 }, 'invalid-length')
  must(s, { type: 'counter', negotiationId: n.id, wageK: dem, years: 2 })
  const far = Object.values(w.clones).find((x) => x.clubId === user(s) && x.id !== c.id && x.contract && !x.contract.academy)!
  far.contract = { ...far.contract!, untilSeason: w.season + 1, renewalWageK: far.contract!.wageK }
  assert.deepEqual(renewalPrompts(s, far.id), [], 'a renewal agreed')
  refused(s, offer(far, demand(w, s.derived, far.id).wageK, 5), 'own-clone')
}

/**
 * REN-003: a renewal opened on matchday 3 with a clone in his last season, at twice his demand, is agreed as the matchday is
 * played and works before: the contract keeps this season's wage, which matchday 4 pays, ends in the current season + the
 * agreed length, and takes the new wage at the rollover (WM-89).
 */
export function ren003(): void {
  const s = summer('ren-003'), w = s.world
  toMatchday(s, 3)
  const c = ownClone(s), old = c.contract!.wageK
  c.contract = { ...c.contract!, untilSeason: w.season }
  const p = renewalPrompts(s, c.id)[0]
  assert.ok(p)
  const wageK = 2 * p.demandWageK
  must(s, offer(c, wageK, p.demandYears))
  day(s)
  assert.equal(renewal(s, c.id).status, 'completed')
  assert.deepEqual(c.contract, { wageK: old, untilSeason: w.season + p.demandYears, academy: false, renewalWageK: wageK })
  const bill = wageBillK(w, user(s)), from = paid(s)
  day(s)
  assert.equal(paid(s) - from, bill, 'matchday 4 pays the old wage')
  const next: World = structuredClone(w)
  next.season++
  expireContracts(next)
  assert.deepEqual(next.clones[c.id].contract, { wageK, untilSeason: w.season + p.demandYears, academy: false })
}

/**
 * REN-004: on summer-window day 1 every AI club renews only clones in the last season of their contracts (WM-111), and the harness
 * playing the user's club under the AI rule renews only its clones in their last season; the user's club holds clones with seasons
 * left, and a renewal prompt on each whose contract ends in or before the current season plus 5 (before it), only when
 * the user plays it.
 */
export function ren004(): void {
  for (const harness of [false, true]) {
    const s = summer('ren-004'), w = s.world
    if (harness) s.harness = { userAi: true }
    const until = new Map(Object.values(w.clones).filter((c) => c.clubId !== null && c.contract).map((c) => [c.id, c.contract!.untilSeason]))
    const left = Object.values(w.clones).filter((c) => c.clubId === user(s) && c.contract && c.contract.untilSeason > w.season)
    assert.ok(left.length > 0, 'the user\'s club holds clones with seasons left')
    assert.equal(left.filter((c) => renewalPrompts(s, c.id).length > 0).length, harness ? 0 : left.filter((c) => c.contract!.untilSeason <= w.season + 5).length)
    must(s, { type: 'advance-window-day' })
    const ai = w.market!.negotiations.filter((n) => n.kind === 'renewal' && (harness || n.buyerId !== user(s)))
    assert.ok(ai.length > 0, 'AI clubs open renewals on day 1')
    for (const n of ai) assert.equal(until.get(n.cloneId), w.season, `club ${n.buyerId} renews clone ${n.cloneId} only in his last season`)
  }
}

/**
 * REN-005: a renewal opened on matchday 3 with a clone two seasons from his last, paid twice his demand, for 2 seasons, which
 * keep his last season, at 1.25 times his demand, is agreed as the matchday is played: the contract keeps its last season and takes
 * the lower wage at once, paid from matchday 4.
 */
export function ren005(): void {
  const s = summer('ren-005'), w = s.world
  toMatchday(s, 3)
  const c = ownClone(s), until = w.season + 2
  c.contract = { ...c.contract!, untilSeason: until, wageK: 2 * demand(w, s.derived, c.id).wageK }
  const p = renewalPrompts(s, c.id)[0]
  assert.ok(p, 'the card carries Renew contract')
  const old = c.contract.wageK, wageK = Math.ceil(1.25 * p.demandWageK)
  assert.ok(wageK < old, 'a lower wage')
  must(s, offer(c, wageK, until - w.season))
  const bill = wageBillK(w, user(s)), before = paid(s)
  answerAll(s)
  must(s, { type: 'play-matchday' })
  assert.equal(renewal(s, c.id).status, 'completed', 'the clone agrees as matchday 3 is played')
  assert.equal(paid(s) - before, bill, 'matchday 3 pays the old wage')
  assert.deepEqual(c.contract, { wageK, untilSeason: until, academy: false }, 'the same last season, the new wage at once')
  assert.equal(wageBillK(w, user(s)) - bill, wageK - old)
  const items = (w.news ?? []).filter((i) => i.kind === 'renewal' && i.cloneId === c.id)
  assert.deepEqual(items.map((i) => [i.window, i.day, i.wageK, i.years]), [['season', 3, wageK, 2]])
  const next = wageBillK(w, user(s)), at4 = paid(s)
  answerAll(s)
  must(s, { type: 'play-matchday' })
  assert.equal(paid(s) - at4, next, 'matchday 4 pays the new wage')
}

/**
 * REN-006: a clone whose contract runs five seasons on has Renew contract; offers of 1 to 4 seasons, which end before his
 * last season, are invalid-length with the world unchanged; 5 seasons at 1.25 times his demand open and are agreed on the next
 * window day, the contract then the offered wage to the same last season.
 */
export function ren006(): void {
  const s = summer('ren-006'), w = s.world
  const c = ownClone(s), until = w.season + 5
  c.contract = { ...c.contract!, untilSeason: until }
  const p = renewalPrompts(s, c.id)[0]
  assert.ok(p, 'the card carries Renew contract for a clone with five seasons to run')
  for (const years of [1, 2, 3, 4]) refused(s, offer(c, p.demandWageK, years), 'invalid-length')
  const wageK = Math.ceil(1.25 * p.demandWageK)
  assert.notEqual(wageK, c.contract.wageK)
  must(s, offer(c, wageK, 5))
  day(s)
  assert.equal(renewal(s, c.id).status, 'completed', 'the clone agrees on window day 2')
  assert.deepEqual(c.contract, { wageK, untilSeason: until, academy: false })
}
