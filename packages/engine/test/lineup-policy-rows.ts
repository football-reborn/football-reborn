// WM-313, UMG-034…UMG-040: the four lineup policies of the user's club (best, balanced, turnover, youth), the delegate and
// simulation policy, the save and the lineup view. Run by lineup-policy.test.ts and by the conformance adapter user-manager.ts.
import assert from 'node:assert/strict'

import {
  LINEUP_POLICIES, WM18, WM39, WM75, WM313, ageOf, applyCommand, buildDerived, buildPackIndex, createCareer, createWorld, decodeWorld, deriveClone,
  divisionOf, encodeWorld, formationLineup, formationLineups, isLineupPolicy, nextStep, pendingDecisions, roleOfSlot, runQuery, slotValue, userPolicy,
  type Clone, type CloneId, type ClubId, type Command, type Derived, type LineupView, type Role, type Session, type Slot, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testCoach } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const CLUBS = [...pack.league.clubIds].sort((a, b) => a - b)
const SLOTS_442 = WM18.formations['4-4-2'] as readonly Slot[]

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
function rejected(s: Session, cmd: Command, code: string): void {
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `${cmd.type} accepted`)
  assert.equal(r.rejection.code, code, cmd.type)
}

// ---------- the small lineup fixture ----------

interface Fixture { w: World; d: Derived; club: ClubId; chosen: Clone[] }

// Twelve fit clones of one club, each Natural at one 4-4-2 slot and Awkward elsewhere: the first eleven fill the slots and
// the twelfth competes at CFW with the two forwards. `chosen[9]` and `chosen[11]` are the pair a test compares and
// `chosen[10]` is a very strong forward that keeps the other CFW slot.
function fixture(seed: string): Fixture {
  const club = CLUBS[0]
  const w = createWorld(pack, { seed, userClubId: club })
  const squad = Object.values(w.clones)
    .filter((c) => c.clubId === club && ageOf(c, w.season) >= WM39.eligibleAge)
    .sort((a, b) => a.id - b.id)
  const byRole = (role: Role, n: number): Clone[] => squad.filter((c) => c.role === role).slice(0, n)
  const chosen = [...byRole('P', 1), ...byRole('D', 4), ...byRole('M', 4), ...byRole('F', 3)]
  assert.equal(chosen.length, 12, 'the club has a goalkeeper, 4 defenders, 4 midfielders and 3 forwards')
  for (const c of Object.values(w.clones)) if (c.clubId === club && !chosen.includes(c)) c.injuredFor = 99
  chosen.forEach((c, i) => {
    const slot = i < 11 ? SLOTS_442[i] : SLOTS_442[9]
    c.mainPosition = slot
    c.otherPositions = []
    c.role = roleOfSlot(slot)
    c.condition = 100
    c.injuredFor = 0
    c.seasonStats.starts = 0
    c.birthSeason = w.season - 25
  })
  const d = buildDerived(w)
  return { w, d, club, chosen }
}

function setPotential(w: World, d: Derived, c: Clone, v: number): void {
  c.potential.fill(v)
  deriveClone(w, d, c.id)
}
function setAge(w: World, d: Derived, c: Clone, age: number): void {
  c.birthSeason = w.season - age
  deriveClone(w, d, c.id)
}
// WM-313: make `b` the same player as `a` (same age, attributes and position) so their slot value and match factor are equal.
function equalize(w: World, d: Derived, a: Clone, b: Clone): void {
  b.potential.set(a.potential)
  b.realisation = a.realisation
  b.devShift = a.devShift
  b.declineMult = a.declineMult
  b.primeShift = a.primeShift
  b.longevityShift = a.longevityShift
  b.development = structuredClone(a.development)
  b.birthSeason = a.birthSeason
  b.foot = a.foot
  b.mainPosition = a.mainPosition
  b.otherPositions = []
  b.role = a.role
  b.condition = a.condition
  deriveClone(w, d, b.id)
}
// WM-313: the potential whose slot value at `slot` is nearest `target`.
function tuneTo(w: World, d: Derived, c: Clone, slot: Slot, target: number): number {
  let bestV = 0, bestDiff = Infinity
  for (let v = 0; v <= 255; v++) {
    c.potential.fill(v)
    deriveClone(w, d, c.id)
    const diff = Math.abs(slotValue(d, c.id, slot) - target)
    if (diff < bestDiff) { bestDiff = diff; bestV = v }
  }
  c.potential.fill(bestV)
  deriveClone(w, d, c.id)
  return slotValue(d, c.id, slot)
}
const CFW = SLOTS_442[9]
const has = (starters: readonly CloneId[], c: Clone): boolean => starters.includes(c.id)

// ---------- each policy's choice ----------

function tiredStarter(): void {
  const { w, d, club, chosen } = fixture('policy-tired')
  const incumbent = chosen[9], third = chosen[10], challenger = chosen[11]
  setPotential(w, d, third, 255)
  setPotential(w, d, incumbent, 200)
  setPotential(w, d, challenger, 120)
  incumbent.condition = 76   // above WM75.rest, below WM313.turnover.rest
  assert.ok(slotValue(d, incumbent.id, CFW) > slotValue(d, challenger.id, CFW), 'the incumbent is the better clone')
  const best = formationLineup(w, d, club, '4-4-2', { rotation: false, policy: 'best' })
  assert.ok(has(best.starters, incumbent), 'best plays the tired better clone')
  const balanced = formationLineup(w, d, club, '4-4-2', { rotation: true, policy: 'balanced' })
  assert.ok(has(balanced.starters, incumbent), 'balanced rests below WM75.rest only')
  const turnover = formationLineup(w, d, club, '4-4-2', { rotation: true, policy: 'turnover' })
  assert.ok(!has(turnover.starters, incumbent), 'turnover rests the tired clone')
  assert.ok(has(turnover.starters, challenger), 'turnover fields the fresh challenger')
}

function fewerStarts(): void {
  const { w, d, club, chosen } = fixture('policy-starts')
  const many = chosen[9], third = chosen[10], fresh = chosen[11]
  setPotential(w, d, third, 255)
  setPotential(w, d, many, 160)
  equalize(w, d, many, fresh)
  many.seasonStats.starts = 10
  fresh.seasonStats.starts = 0
  const st = w.seasonState.divisions[divisionOf(w, club)]
  const per = st.positions.length / 2
  for (let i = 0; i < per * 10; i++) st.results[i] = {} as never   // 10 league matchdays played
  assert.equal(slotValue(d, many.id, CFW), slotValue(d, fresh.id, CFW), 'the two clones are equal')
  const balanced = formationLineup(w, d, club, '4-4-2', { rotation: true, policy: 'balanced' })
  assert.ok(has(balanced.starters, many) && !has(balanced.starters, fresh), 'balanced picks the earlier clone on the tie')
  const turnover = formationLineup(w, d, club, '4-4-2', { rotation: true, policy: 'turnover' })
  assert.ok(has(turnover.starters, fresh), 'turnover bonuses the clone with no start')
  assert.ok(!has(turnover.starters, many), 'the equal clone with many starts is displaced')
}

function youngerPreferred(): void {
  const { w, d, club, chosen } = fixture('policy-youth')
  const older = chosen[9], third = chosen[10], younger = chosen[11]
  setPotential(w, d, third, 255)
  setPotential(w, d, older, 200)
  setAge(w, d, younger, 20)
  const target = slotValue(d, older.id, CFW) - 15
  const got = tuneTo(w, d, younger, CFW, target)
  const diff = slotValue(d, older.id, CFW) - slotValue(d, younger.id, CFW)
  assert.ok(Math.abs(got - target) <= 1.5 && diff > WM75.bonus && diff < WM313.youth.bonus, `younger is ${diff} slot-value points weaker`)
  const balanced = formationLineup(w, d, club, '4-4-2', { rotation: true, policy: 'balanced' })
  assert.ok(has(balanced.starters, older) && !has(balanced.starters, younger), 'balanced keeps the stronger older clone')
  const youth = formationLineup(w, d, club, '4-4-2', { rotation: true, policy: 'youth' })
  assert.ok(has(youth.starters, younger), 'youth starts the younger clone')
  assert.ok(!has(youth.starters, older), 'youth rests the older clone')
}

function muchWeakerYounger(): void {
  const { w, d, club, chosen } = fixture('policy-youth-far')
  const older = chosen[9], third = chosen[10], younger = chosen[11]
  setPotential(w, d, third, 255)
  setPotential(w, d, older, 200)
  setAge(w, d, younger, 20)
  const target = slotValue(d, older.id, CFW) - 40
  tuneTo(w, d, younger, CFW, target)
  const diff = slotValue(d, older.id, CFW) - slotValue(d, younger.id, CFW)
  assert.ok(diff > WM313.youth.bonus, `the younger clone is ${diff} slot-value points weaker, more than youth's bonus`)
  const youth = formationLineup(w, d, club, '4-4-2', { rotation: true, policy: 'youth' })
  assert.ok(has(youth.starters, older), 'youth keeps the much stronger older clone')
  assert.ok(!has(youth.starters, younger), 'the much weaker younger clone does not start')
}

function rotationReadsPolicy(): void {
  const { w, d, club, chosen } = fixture('policy-rotation')
  const incumbent = chosen[9], third = chosen[10], challenger = chosen[11]
  setPotential(w, d, third, 255)
  setPotential(w, d, incumbent, 200)
  setPotential(w, d, challenger, 120)
  incumbent.condition = 60   // below WM75.rest, so balanced rests him and best plays him
  const best = formationLineup(w, d, club, '4-4-2', { rotation: false })
  const bestPolicy = formationLineup(w, d, club, '4-4-2', { rotation: false, policy: 'best' })
  const balanced = formationLineup(w, d, club, '4-4-2', { rotation: true })
  const balancedPolicy = formationLineup(w, d, club, '4-4-2', { rotation: true, policy: 'balanced' })
  assert.deepEqual(best, bestPolicy, 'rotation false without a policy is best')
  assert.deepEqual(balanced, balancedPolicy, 'rotation true without a policy is balanced')
  assert.notDeepEqual(best.starters, balanced.starters, 'the fixture distinguishes best from balanced')
  assert.deepEqual(formationLineup(w, d, club, '4-4-2', { rotation: false, policy: 'balanced' }), balancedPolicy, 'a policy decides over rotation')
  assert.deepEqual(formationLineup(w, d, club, '4-4-2', { rotation: true, policy: 'best' }), bestPolicy, 'a policy decides over rotation')
  assert.deepEqual(formationLineups(w, d, club, { rotation: false }), formationLineups(w, d, club, { rotation: false, policy: 'best' }))
  assert.deepEqual(formationLineups(w, d, club, { rotation: true }), formationLineups(w, d, club, { rotation: true, policy: 'balanced' }))
}

function policyNames(): void {
  assert.deepEqual([...LINEUP_POLICIES], ['best', 'balanced', 'turnover', 'youth'])
  for (const p of LINEUP_POLICIES) assert.ok(isLineupPolicy(p))
  assert.ok(!isLineupPolicy('bogus'))
  assert.ok(!isLineupPolicy(null))
}

// ---------- the career: delegate, save, kick-off, simulation ----------

function career(seed: string): Session {
  const created = createCareer(pack, { seed, userClubId: CLUBS[0], coach: testCoach(pack) })
  assert.ok(!('error' in created), JSON.stringify(created))
  const s = created as Session
  s.boardKeepsUser = true
  ok(s, { type: 'auto-complete-draft' })
  return s
}

function answerAll(s: Session): void {
  for (let d = pendingDecisions(s)[0]; d; d = pendingDecisions(s)[0]) {
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else if (d.kind === 'job-offer') ok(s, { type: 'accept-offer', offerId: d.offerId })
    else assert.fail(`unexpected decision ${d.kind}`)
  }
}

function toMatchday(s: Session, md: number): void {
  for (let n = 0; n < 600; n++) {
    answerAll(s)
    const p = s.world.phase
    if (p.kind === 'matchday' && p.next >= md) return
    const step = nextStep(s, { matchday: md })
    if ('stop' in step) {
      if (step.stop === 'target-reached') return
      assert.equal(step.stop, 'decision')
      assert.ok(pendingDecisions(s).length > 0, 'a decision is waiting')
      continue
    }
    ok(s, step)
  }
  assert.fail(`toMatchday ${md}`)
}

function delegateStores(): void {
  const s = career('policy-delegate')
  const user = s.world.userClubId!
  const x = s.world.clubs[user].lineup!.starters[5]
  s.world.clones[x].condition = 76
  ok(s, { type: 'delegate', part: 'lineup', on: true, policy: 'turnover' })
  assert.equal(s.world.lineupPolicy, 'turnover')
  assert.equal(s.world.delegation?.lineup, true)
  assert.ok(!s.world.clubs[user].lineup!.starters.includes(x), 'the tired starter rests under turnover')
  assert.equal((runQuery(s, { type: 'lineup' }) as LineupView).delegation.policy, 'turnover')
  const json = JSON.parse(JSON.stringify(encodeWorld(s.world))) as Record<string, unknown>
  const decoded = decodeWorld(json)
  assert.ok(!('errors' in decoded), 'the save with a policy is valid')
  assert.equal((decoded as { world: World }).world.lineupPolicy, 'turnover', 'the policy survives encode/decode')
  toMatchday(s, 1)
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  assert.equal(s.world.lineupPolicy, 'turnover')
  answerAll(s)
  const y = s.world.clubs[user].lineup!.starters[0]
  s.world.clones[y].condition = 76
  ok(s, { type: 'delegate', part: 'lineup', on: true })   // triggers the manager's choice with the stored policy
  assert.ok(!s.world.clubs[user].lineup!.starters.includes(y), 'the tired starter rests at matchday 1 under the stored policy')
  ok(s, { type: 'open-match' })
  const m = s.match!.f.m
  const side = m.ctx.fixture.homeId === user ? m.ctx.home : m.ctx.away
  assert.ok(!side.lineup.starters.includes(y), 'the eleven at the kick-off follows the stored policy')
}

function switchOffKeeps(): void {
  const s = career('policy-off')
  ok(s, { type: 'delegate', part: 'lineup', on: true, policy: 'turnover' })
  assert.equal(s.world.lineupPolicy, 'turnover')
  ok(s, { type: 'delegate', part: 'lineup', on: false })
  assert.equal(s.world.lineupPolicy, 'turnover', 'switching the lineup off keeps the stored policy')
  assert.equal(s.world.delegation, undefined)
  assert.equal((runQuery(s, { type: 'lineup' }) as LineupView).delegation.policy, 'turnover')
  ok(s, { type: 'delegate', part: 'lineup', on: true, policy: 'balanced' })
  assert.equal(s.world.lineupPolicy, undefined, 'balanced clears the stored field')
  assert.equal((runQuery(s, { type: 'lineup' }) as LineupView).delegation.policy, 'balanced')
}

function simulationOnly(): void {
  const s = career('policy-sim')
  const user = s.world.userClubId!
  const x = s.world.clubs[user].lineup!.starters[5]
  s.world.clones[x].condition = 76
  ok(s, { type: 'delegate', part: 'lineup', on: true, policy: 'best' })
  assert.equal(s.world.lineupPolicy, 'best')
  assert.ok(s.world.clubs[user].lineup!.starters.includes(x), 'best plays the tired better clone')
  assert.equal(userPolicy(s), 'best')
  ok(s, { type: 'simulation-start', parts: ['lineup'], policy: 'turnover' })
  assert.equal(s.world.simulation?.policy, 'turnover')
  assert.equal(userPolicy(s), 'turnover')
  assert.ok(!s.world.clubs[user].lineup!.starters.includes(x), 'the simulation uses its turnover policy')
  const simJson = JSON.parse(JSON.stringify(encodeWorld(s.world))) as Record<string, unknown>
  const simDecoded = decodeWorld(simJson)
  assert.ok(!('errors' in simDecoded), 'the save with a simulation policy is valid')
  assert.equal((simDecoded as { world: World }).world.simulation?.policy, 'turnover')
  ok(s, { type: 'simulation-end' })
  assert.equal(s.world.simulation, undefined)
  assert.equal(s.world.lineupPolicy, 'best', 'the run leaves the stored policy alone')
  assert.equal(userPolicy(s), 'best')
  assert.ok(s.world.clubs[user].lineup!.starters.includes(x), 'after the run the stored best policy is back')
}

function autoPickOnce(): void {
  const s = career('policy-auto')
  const user = s.world.userClubId!
  const x = s.world.clubs[user].lineup!.starters[5]
  s.world.clones[x].condition = 76
  ok(s, { type: 'auto-pick-lineup', rotation: false, policy: 'turnover' })
  assert.ok(!s.world.clubs[user].lineup!.starters.includes(x), 'the policy decides over rotation false')
  assert.equal(s.world.lineupPolicy, 'turnover', 'auto-pick-lineup stores the policy with the career')
  ok(s, { type: 'auto-pick-lineup', rotation: true, policy: 'best' })
  assert.ok(s.world.clubs[user].lineup!.starters.includes(x), 'the policy decides over rotation true')
  assert.equal(s.world.lineupPolicy, 'best', 'a later auto-pick stores its policy')
  ok(s, { type: 'auto-pick-lineup', rotation: false })
  assert.equal(s.world.lineupPolicy, 'best', 'without a policy the stored one stays')
  ok(s, { type: 'auto-pick-lineup', rotation: false, policy: 'balanced' })
  assert.equal(s.world.lineupPolicy, undefined, 'balanced clears the stored field')
}

function refusals(): void {
  const s = career('policy-reject')
  for (const bad of ['bogus', 3, null]) {
    rejected(s, { type: 'auto-pick-lineup', rotation: false, policy: bad } as unknown as Command, 'invalid-command')
    rejected(s, { type: 'delegate', part: 'lineup', on: true, policy: bad } as unknown as Command, 'invalid-command')
    rejected(s, { type: 'simulation-start', parts: ['lineup'], policy: bad } as unknown as Command, 'invalid-command')
  }
  rejected(s, { type: 'delegate', part: 'captains', on: true, policy: 'youth' }, 'invalid-command')
  rejected(s, { type: 'delegate', part: 'tactics', on: true, policy: 'youth' }, 'invalid-command')
  rejected(s, { type: 'delegate', part: 'lineup', on: false, policy: 'youth' }, 'invalid-command')
}

function saves(): void {
  const s = career('policy-validate')
  const raw = JSON.parse(JSON.stringify(encodeWorld(s.world))) as Record<string, unknown>
  assert.ok(!('lineupPolicy' in raw), 'a fresh save has no policy')
  assert.ok(!('delegation' in raw) && !('simulation' in raw), 'a fresh save has neither delegation nor simulation')
  assert.ok(!('errors' in decodeWorld(JSON.parse(JSON.stringify(raw)))), 'a save with neither stays valid')
  for (const p of LINEUP_POLICIES) assert.ok(!('errors' in decodeWorld({ ...raw, lineupPolicy: p })), `policy ${p}`)
  assert.ok('errors' in decodeWorld({ ...raw, lineupPolicy: 'bogus' }), 'an unknown world policy is refused')
  ok(s, { type: 'simulation-start', parts: ['lineup'], policy: 'youth' })
  const simRaw = JSON.parse(JSON.stringify(encodeWorld(s.world))) as { simulation?: { policy?: string } }
  assert.equal(simRaw.simulation?.policy, 'youth')
  assert.ok(!('errors' in decodeWorld(JSON.parse(JSON.stringify(simRaw)))))
  assert.ok('errors' in decodeWorld({ ...simRaw, simulation: { ...simRaw.simulation, policy: 'bogus' } }), 'an unknown simulation policy is refused')
}

// ---------- the rows ----------

export function umg034(): void {
  tiredStarter()
}
export function umg035(): void {
  fewerStarts()
}
export function umg036(): void {
  youngerPreferred()
  muchWeakerYounger()
}
export function umg037(): void {
  rotationReadsPolicy()
  policyNames()
}
export function umg038(): void {
  delegateStores()
  switchOffKeeps()
}
export function umg039(): void {
  simulationOnly()
  autoPickOnce()
}
export function umg040(): void {
  refusals()
  saves()
}
