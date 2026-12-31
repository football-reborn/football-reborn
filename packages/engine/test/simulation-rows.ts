// WM-259: a Simulate-to run leaves chosen parts of the user's club to his manager for the run alone and gives his own back at its end.
// CAR-074 and CAR-075 on the synthetic 20-club fixture. Run by simulation.test.ts.
import assert from 'node:assert/strict'

import {
  FORMATION_IDS, WM39, ageOf, applyCommand, autopilotStep, buildPackIndex, createCareer, cupGroupFixtures, delegatedParts, isSuspended,
  knownFormations, managersOf, nextStep, openNegotiation, pendingDecisions, replay, schedule, userDivision, worldHash,
  type CloneId, type ClubId, type Command, type DelegationPart, type FormationId, type Lineup, type Session, type StopReason, type Tactics, type Takers, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testCoach } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
function rejected(s: Session, cmd: Command, code: string): void {
  const hash = worldHash(s.world), journal = s.journal.length, version = s.version
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `${cmd.type} accepted`)
  assert.equal(r.rejection.code, code, cmd.type)
  assert.equal(worldHash(s.world), hash)
  assert.equal(s.journal.length, journal)
  assert.equal(s.version, version)
}
function afterDraft(seed: string, club = 0): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[club], coach: testCoach(pack) })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s as Session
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

/** Unmarked nextStep commands to the matchday `md`, walking away from decisions as they come. */
function walkToMatchday(s: Session, md: number, check?: (s: Session) => void): void {
  for (let n = 0; n < 600; n++) {
    answerAll(s)
    check?.(s)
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
  assert.fail(`walkToMatchday ${md}`)
}

/** The user's own choices: a formation his manager does not know, a custom eleven order, sliders and takers. */
function customUserChoices(s: Session, user: ClubId): { lineup: Lineup; tactics: Tactics; takers: Takers } {
  const base = structuredClone(s.world.clubs[user].lineup!)
  const known = new Set(knownFormations(managersOf(s.world, s.pack)(user)))
  const formation = FORMATION_IDS.find((f) => !known.has(f) && f !== base.formation) ?? FORMATION_IDS[0]
  const starters = [...base.starters]
  ;[starters[1], starters[2]] = [starters[2], starters[1]]
  const bench = [...(base.bench ?? [])].reverse()
  const lineup: Lineup = { formation, starters, captains: [starters[0], starters[3], starters[6]], bench }
  ok(s, { type: 'set-formation', formation })
  ok(s, { type: 'set-lineup', lineup })
  const tactics: Tactics = { tempo: 1, width: 5, pressing: 1, lineHeight: 5, passingStyle: 1, mentality: 5 }
  ok(s, { type: 'set-tactics', tactics })
  const squad = Object.values(s.world.clones).filter((c) => c.clubId === user).sort((a, b) => a.id - b.id)
  const pick = (offset: number): CloneId[] => [squad[offset].id, squad[offset + 3].id, squad[offset + 6].id]
  const takers: Takers = { penalty: pick(0), freeKick: pick(1), corner: pick(2) }
  ok(s, { type: 'set-takers', takers })
  assert.deepEqual(s.world.clubs[user].lineup, lineup)
  assert.deepEqual(s.world.clubs[user].tactics, tactics)
  assert.deepEqual(s.world.clubs[user].takers, takers)
  return { lineup, tactics, takers }
}

/** The matches of the user's club played this season: his friendlies, his league fixtures and his cup matches. */
function userMatches(world: World, user: ClubId): number {
  let n = 0
  for (const f of world.seasonState.friendlies ?? []) if ((f.homeId === user || f.awayId === user) && f.result !== null) n++
  const st = world.seasonState.divisions[userDivision(world)]
  for (const f of schedule(st.positions)) if ((f.homeId === user || f.awayId === user) && st.results[f.index] !== null) n++
  for (const cup of world.seasonState.cups ?? []) {
    for (const round of cup.rounds) for (const t of round.ties) if ((t.homeId === user || t.awayId === user) && t.result !== null) n++
    for (const group of cup.groups ?? []) {
      const fixtures = cupGroupFixtures(group)
      group.results.forEach((r, i) => { if (r !== null && (fixtures[i].homeId === user || fixtures[i].awayId === user)) n++ })
    }
  }
  return n
}

// ---------- CAR-074 ----------

export function car074(): void {
  const userOf = (s: Session): ClubId => s.world.userClubId!
  // all three parts: the manager runs them, then the user's formation, sliders and takers return exactly and his eleven does
  {
    const s = afterDraft('car-074', 0)
    s.boardKeepsUser = true
    const user = userOf(s)
    const custom = customUserChoices(s, user)
    assert.equal(s.world.delegation, undefined)
    ok(s, { type: 'simulation-start', parts: ['lineup', 'captains', 'tactics'] })
    assert.ok(s.world.simulation)
    assert.equal(s.world.delegation, undefined)
    assert.deepEqual(delegatedParts(s), { lineup: true, captains: true, tactics: true })
    assert.ok(s.world.managerReport, 'a simulation with a part opens a report')
    walkToMatchday(s, 6, (x) => {
      assert.deepEqual(delegatedParts(x), { lineup: true, captains: true, tactics: true })
      assert.equal(x.world.delegation, undefined)
    })
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 6 })
    assert.deepEqual(delegatedParts(s), { lineup: true, captains: true, tactics: true })
    assert.equal(s.world.delegation, undefined)
    const report = structuredClone(s.world.managerReport!)
    ok(s, { type: 'simulation-end' })
    assert.equal(s.world.simulation, undefined)
    assert.equal(s.world.delegation, undefined)
    assert.equal(s.world.clubs[user].lineup!.formation, custom.lineup.formation)
    assert.deepEqual(s.world.clubs[user].tactics, custom.tactics)
    assert.deepEqual(s.world.clubs[user].takers, custom.takers)
    const restored = s.world.clubs[user].lineup!
    assert.equal(restored.starters.length, 11)
    const competition = userDivision(s.world)
    custom.lineup.starters.forEach((id, i) => {
      const c = s.world.clones[id]
      const canPlay = !!c && c.clubId === user && c.injuredFor === 0 && !isSuspended(c, competition)
      if (canPlay) assert.equal(restored.starters[i], id, `starter ${i} is the user's`)
      else assert.notEqual(restored.starters[i], id, `starter ${i} who cannot play or left is replaced`)
    })
    for (const id of custom.lineup.bench ?? []) {
      const c = s.world.clones[id]
      const canPlay = !!c && c.clubId === user && c.injuredFor === 0 && !isSuspended(c, competition)
      if (canPlay && !restored.starters.includes(id)) assert.ok(restored.bench?.includes(id), `bench clone ${id} is the user's`)
    }
    assert.ok(s.world.managerReport, 'the report stays after the run')
    assert.equal(s.world.managerReport!.matches, userMatches(s.world, user), 'the report counts the user\'s matches')
    assert.deepEqual({ season: s.world.managerReport!.season, matches: s.world.managerReport!.matches }, { season: report.season, matches: report.matches })
  }
  // no part: the user's formation and sliders never change during the run, and no report opens
  {
    const s = afterDraft('car-074-empty', 0)
    s.boardKeepsUser = true
    const user = userOf(s)
    const custom = customUserChoices(s, user)
    ok(s, { type: 'simulation-start', parts: [] })
    assert.equal(s.world.managerReport, undefined, 'no part opens no report')
    assert.deepEqual(delegatedParts(s), { lineup: false, captains: false, tactics: false })
    walkToMatchday(s, 6, (x) => {
      assert.equal(x.world.clubs[user].lineup!.formation, custom.lineup.formation)
      assert.deepEqual(x.world.clubs[user].tactics, custom.tactics)
    })
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 6 })
    assert.equal(s.world.clubs[user].lineup!.formation, custom.lineup.formation)
    assert.deepEqual(s.world.clubs[user].tactics, custom.tactics)
    ok(s, { type: 'simulation-end' })
    assert.equal(s.world.simulation, undefined)
    assert.equal(s.world.clubs[user].lineup!.formation, custom.lineup.formation)
    assert.deepEqual(s.world.clubs[user].tactics, custom.tactics)
  }
  // the tactics part always left to the manager stays his: simulation-end leaves the formation he chose
  {
    const s = afterDraft('car-074-delegated', 0)
    s.boardKeepsUser = true
    const user = userOf(s)
    const custom = customUserChoices(s, user)
    ok(s, { type: 'delegate', part: 'tactics', on: true })
    assert.deepEqual(s.world.delegation, { tactics: true })
    ok(s, { type: 'simulation-start', parts: ['lineup', 'captains', 'tactics'] })
    walkToMatchday(s, 6)
    const managerFormation: FormationId = s.world.clubs[user].lineup!.formation
    assert.notEqual(managerFormation, custom.lineup.formation, 'the manager chose a formation of his own')
    ok(s, { type: 'simulation-end' })
    assert.deepEqual(s.world.delegation, { tactics: true })
    assert.equal(s.world.clubs[user].lineup!.formation, managerFormation, 'the formation the manager chose stays')
  }
  // a club that holds no lineup of the user's runs too, and its sliders come back
  {
    const s = afterDraft('car-074-none', 0)
    s.boardKeepsUser = true
    const user = userOf(s)
    walkToMatchday(s, 2)
    const tactics = structuredClone(s.world.clubs[user].tactics)
    s.world.clubs[user].lineup = null
    ok(s, { type: 'simulation-start', parts: ['lineup', 'captains', 'tactics'] })
    walkToMatchday(s, 4)
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 4 })
    ok(s, { type: 'simulation-end' })
    assert.equal(s.world.simulation, undefined)
    assert.deepEqual(s.world.clubs[user].tactics, tactics)
  }
}

// ---------- CAR-075 ----------

export function car075(): void {
  const userOf = (s: Session): ClubId => s.world.userClubId!
  // target next-window from matchday 1 with only the captains part: stops at winter day 1, never for a bid, formation unchanged
  {
    const s = afterDraft('car-075-a', 0)
    s.boardKeepsUser = true
    const user = userOf(s)
    walkToMatchday(s, 1)
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
    const custom = customUserChoices(s, user)
    const formation = custom.lineup.formation
    // rejections: no end open, bad parts lists, a second start
    rejected(s, { type: 'simulation-end' }, 'invalid-command')
    rejected(s, { type: 'simulation-start', parts: ['lineup', 'lineup'] as DelegationPart[] }, 'invalid-command')
    rejected(s, { type: 'simulation-start', parts: ['bogus'] as unknown as DelegationPart[] }, 'invalid-command')
    rejected(s, { type: 'simulation-start', parts: 'lineup' as unknown as DelegationPart[] }, 'invalid-command')
    // a bid for a clone of the user's waits for him: nextStep stops for it, autopilotStep does not
    const clone = Object.values(s.world.clones)
      .filter((c) => c.clubId === user && c.contract && !c.contract.academy && ageOf(c, s.world.season) >= WM39.eligibleAge)
      .sort((a, b) => a.id - b.id)[0]
    const ai = pack.league.clubIds.find((k) => k !== user)!
    openNegotiation(s, ai, clone.id, { feeK: 100 }, { limitK: 1000, need: { kind: 'upgrade', starterId: clone.id } })
    assert.ok(pendingDecisions(s).some((d) => d.kind === 'negotiation-reply'))
    assert.deepEqual(nextStep(s, 'next-window'), { stop: 'decision' })
    ok(s, { type: 'simulation-start', parts: ['captains'] })
    rejected(s, { type: 'simulation-start', parts: [] }, 'invalid-command')
    assert.deepEqual(delegatedParts(s), { lineup: false, captains: true, tactics: false })
    let first = true, stop: StopReason | null = null
    for (let n = 0; n < 400; n++) {
      const step = autopilotStep(s, first, 'next-window')
      if ('stop' in step) { stop = step.stop; break }
      ok(s, step); first = false
      assert.equal(s.world.clubs[user].lineup!.formation, formation)
    }
    assert.equal(stop, 'target-reached')
    assert.deepEqual(s.world.phase, { kind: 'winter-window', day: 1 })
    assert.equal(s.world.clubs[user].lineup!.formation, formation)
    ok(s, { type: 'simulation-end' })
    rejected(s, { type: 'simulation-end' }, 'invalid-command')
    assert.equal(s.world.clubs[user].lineup!.formation, formation)
  }
  // target window-end from summer day 1: stops at matchday 1, formation unchanged, and the journal replays to the same world
  {
    const opts = { seed: 'car-075-b', userClubId: pack.league.clubIds[0], coach: testCoach(pack), boardKeepsUser: true }
    const s = createCareer(pack, opts) as Session
    ok(s, { type: 'auto-complete-draft' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    const user = userOf(s)
    const custom = customUserChoices(s, user)
    const formation = custom.lineup.formation
    ok(s, { type: 'simulation-start', parts: ['captains'] })
    let first = true, stop: StopReason | null = null
    for (let n = 0; n < 400; n++) {
      const step = autopilotStep(s, first, 'window-end')
      if ('stop' in step) { stop = step.stop; break }
      ok(s, step); first = false
      assert.equal(s.world.clubs[user].lineup!.formation, formation)
    }
    assert.equal(stop, 'target-reached')
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
    assert.equal(s.world.clubs[user].lineup!.formation, formation)
    ok(s, { type: 'simulation-end' })
    assert.equal(s.world.clubs[user].lineup!.formation, formation)
    assert.equal(worldHash(replay(pack, opts, s.journal).world), worldHash(s.world), 'the journal replay gives the same world')
  }
}
