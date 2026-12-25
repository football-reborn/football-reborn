// WM-262, WM-263: the day of the user's cup match. Rows CUP-015…CUP-018 and CAR-064 read it through these helpers,
// run by specs/adapters/cups.ts and specs/adapters/career-simulate.ts, which hand them their careers on the official pack.
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'

import {
  FIRST_CUP, WM79, WM136, accordStep, applyCommand, applyDevelopment, applyDuePopularity, autopilotStep, available, buildDerived, cupDatesOf, cupGroupFixtures, cupState,
  decodeWorld, divisionOf, drawCupDate, encodeWorld, leagueDivisions, managerChooses, matchdayStep, newMoments, nextCupDate, nextStep, payCupDate,
  payMatchday, pendingDecisions, recoverHalfWeek, recoveryRate, runQuery, schedule, tieWinner, valueStep, worldHash,
  type ClubId, type CloneId, type Command, type EngineEvent, type Lineup, type Session, type SimulateTarget, type SliderLevel, type Tactics, type Takers, type World,
} from '../src/index.ts'
import { cupMatchesOn, playCupDate } from '../src/cups.ts'
import * as season from '../src/season.ts'
import { runOn } from './next-match-rows.ts'

/** What the rows read: copies of the cups area's careers, and the answer given to AI clubs' bids. */
export interface CupDayWorlds {
  before(md: number): Session                  // the career of CUP-002 before matchday md
  bothFinals(): Session                        // before matchday 38, his club in both finals
  second(): Session                            // seed cup-day-2, the league's least heritage club, before matchday 2
  decline(s: Session): void
}

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}

/** Asserts `cmd` is rejected with `code` and leaves the world unchanged. */
function refused(s: Session, cmd: Command, code: string): void {
  const hash = worldHash(s.world)
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `${cmd.type} accepted, expected ${code}`)
  assert.equal(r.rejection.code, code, `${cmd.type} rejection`)
  assert.equal(worldHash(s.world), hash, `${cmd.type} changed the world`)
}

/** The date of the cup day the world stands on. */
function dayOf(w: World): number {
  const p = w.phase
  assert.ok(p.kind === 'cup-day', `the phase is cup-day: ${JSON.stringify(p)}`)
  return p.date
}

/** A fresh copy of the session, as a row branches one. */
function copyOf(s: Session): Session {
  const world = structuredClone(s.world)
  return { pack: s.pack, world, derived: buildDerived(world), journal: structuredClone(s.journal), version: s.version }
}

/** Applies `first`, then `play-cup-day` while the world stands on a cup day: a whole matchday, with or without the user's cup match. */
export function playThrough(s: Session, first: Command = { type: 'play-matchday' }): EngineEvent[] {
  const events = ok(s, first)
  while (s.world.phase.kind === 'cup-day') events.push(...ok(s, { type: 'play-cup-day' }))
  return events
}

/** The dates of `club`'s cup matches of the season, ascending. */
function cupDates(w: World, club: ClubId): number[] {
  const out: number[] = []
  for (const st of w.seasonState.cups ?? []) {
    for (const r of st.rounds) for (const t of r.ties) if (t.homeId === club || t.awayId === club) out.push(r.date)
    for (const g of st.groups ?? []) {
      for (const f of cupGroupFixtures(g)) {
        if (f.homeId === club || f.awayId === club) out.push(WM136.groups[f.matchday - 1])
      }
    }
  }
  return out.sort((a, b) => a - b)
}

/** CUP-015: play-matchday stops on each cup day of the user's club, and play-cup-day plays it. */
export function cup015(w: CupDayWorlds, season: { stops: number[]; end: World }): void {
  const user = season.end.userClubId!
  const dates = cupDates(season.end, user)
  assert.deepEqual(season.stops, dates, 'the cup-day phase dates the walk stopped on')
  assert.ok(dates.length > 5, `his cup-day dates: ${dates.length}`)

  // date 3: the group date after matchday 3, with his club under his own lineup
  {
    const s = w.before(3)
    const pre = structuredClone(s.world)
    refused(s, { type: 'play-cup-day' }, 'wrong-phase')
    assert.equal(s.world.seasonState.cupDay, undefined, 'no cupDay away from the day')
    const events = ok(s, { type: 'play-matchday' })
    assert.equal(dayOf(s.world), 3, 'the cup day of date 3')
    assert.equal(events.at(-1)?.type, 'phase-changed', 'the last event is the phase change')
    assert.deepEqual(events.at(-1), { type: 'phase-changed', phase: s.world.phase })
    let cupResults = 0
    for (const e of events) if (e.type === 'cup-result') cupResults++
    assert.equal(cupResults, 0, 'no cup result before the date is played')

    const w3 = s.world
    for (const st of w3.seasonState.divisions) {
      for (const f of schedule(st.positions)) {
        if (f.matchday !== 3) continue
        assert.ok(st.results[f.index], `league matchday 3 fixture ${f.index} has a result`)
      }
    }
    let onDate = 0, mine = 0
    for (const st of w3.seasonState.cups ?? []) {
      for (const g of st.groups ?? []) {
        for (const f of cupGroupFixtures(g)) {
          if (WM136.groups[f.matchday - 1] !== 3) continue
          onDate++
          assert.equal(g.results[f.index], null, 'the date\'s matches are drawn with none')
          if (f.homeId === user || f.awayId === user) mine++
        }
      }
    }
    assert.ok(onDate > 0, 'the date has cup matches')
    assert.equal(mine, 1, 'his club plays one match on the cup date')

    const cupDay = w3.seasonState.cupDay
    assert.ok(cupDay, 'cupDay is held on the day')
    const st = w3.seasonState.divisions[divisionOf(w3, user)]
    const fixture = schedule(st.positions).find((f) => f.matchday === 3 && (f.homeId === user || f.awayId === user))!
    const result = st.results[fixture.index]!
    const starters = fixture.homeId === user ? result.lineups.home.starters : result.lineups.away.starters
    assert.ok(starters.some((id) => (cupDay.xp[id] ?? 0) > 0), 'cupDay holds Sunday\'s experience')

    const played = new Set<CloneId>()
    for (const ds of w3.seasonState.divisions) {
      for (const f of schedule(ds.positions)) {
        if (f.matchday !== 3) continue
        const r = ds.results[f.index]!
        for (const id of [...r.lineups.home.starters, ...r.lineups.away.starters, ...r.substitutions.map((x) => x.inId)]) played.add(id)
      }
    }
    let rested = 0
    for (const c of Object.values(pre.clones)) {
      if (c.clubId !== user || played.has(c.id) || c.condition >= WM79.max) continue
      const now = w3.clones[c.id]
      assert.ok(now && now.clubId === user, `clone ${c.id} is still at his club`)
      const h = 1 - Math.sqrt(1 - recoveryRate(now, w3.season))
      assert.equal(now.condition, c.condition + h * (WM79.max - c.condition), `clone ${c.id}'s recovery before the cup`)
      rested++
    }
    assert.ok(rested > 0, 'a clone of his club rested on Sunday')

    refused(s, { type: 'play-matchday' }, 'wrong-phase')
    const done = ok(s, { type: 'play-cup-day' })
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 4 })
    assert.equal(s.world.seasonState.cupDay, undefined, 'cupDay is gone after the date')
    let results = 0
    for (const e of done) if (e.type === 'cup-result') { results++; assert.equal(e.date, 3) }
    assert.equal(results, 2, 'two cup results of date 3')
  }

  // with no club, and under the harness, the date is played inside play-matchday and no cup day waits
  for (const variant of ['noClub', 'harness'] as const) {
    const s = w.before(3)
    const user = s.world.userClubId!
    if (variant === 'noClub') {
      s.world.userClubId = null
      s.world.noClub = { league: 0, offers: [] }
    } else {
      s.harness = { userAi: true }
      s.world.clubs[user].lineup = null
    }
    const events = ok(s, { type: 'play-matchday' })
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 4 }, `${variant}: matchday 4`)
    assert.equal(s.world.seasonState.cupDay, undefined, `${variant}: no cupDay`)
    let results = 0
    for (const e of events) if (e.type === 'cup-result') { results++; assert.equal(e.date, 3) }
    assert.equal(results, 2, `${variant}: two cup results of date 3`)
  }

  // both finals: date 38, then date 39, then the summary
  {
    const s = w.bothFinals()
    ok(s, { type: 'play-matchday' })
    assert.equal(dayOf(s.world), 38, 'the league cup final on date 38')
    assert.ok(s.world.seasonState.cupDay, 'cupDay is held on date 38')
    ok(s, { type: 'play-cup-day' })
    assert.equal(dayOf(s.world), 39, 'the continental finals on date 39')
    assert.ok(s.world.seasonState.cupDay, 'cupDay is held on date 39')
    ok(s, { type: 'play-cup-day' })
    assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
    assert.equal(s.world.seasonState.cupDay, undefined, 'cupDay is gone at the summary')
  }
}

// ---------- CUP-016 ----------
/** The world written as a save holds it, read back and opened (runtime-design §13.6); `boardKeepsUser` is the session's, never the save's. */
function reopened(s: Session): Session {
  const read = decodeWorld(JSON.parse(JSON.stringify(encodeWorld(s.world))))
  assert.ok('world' in read, `the saved world is refused: ${'errors' in read ? JSON.stringify(read.errors) : ''}`)
  return { ...season.openSession(s.pack, read.world), boardKeepsUser: s.boardKeepsUser }
}

/** The same command on both sessions: the same events and the same world. */
function both(a: Session, b: Session, cmd: Command): EngineEvent[] {
  const events = ok(a, cmd)
  assert.deepEqual(ok(b, cmd), events, `${cmd.type}: the events`)
  assert.equal(worldHash(b.world), worldHash(a.world), `${cmd.type}: the world`)
  return events
}

/** His lineup with two outfield starters, no captains, exchanged with two outfield clones of the bench. */
function swapped(s: Session): Lineup {
  const user = s.world.userClubId!
  const lineup = s.world.clubs[user].lineup!
  const captains = new Set(lineup.captains ?? [])
  const out: Lineup = { formation: lineup.formation, starters: [...lineup.starters] }
  if (lineup.bench) out.bench = [...lineup.bench]
  const bench = out.bench ?? []
  const starters = lineup.starters.map((id, i) => ({ id, i })).filter((x) => x.i > 0 && !captains.has(x.id)).slice(0, 2)
  const subs = bench.map((id, i) => ({ id, i })).filter((x) => s.world.clones[x.id].role !== 'P').slice(0, 2)
  assert.equal(starters.length, 2, 'two outfield starters')
  assert.equal(subs.length, 2, 'two outfield clones of the bench')
  for (let k = 0; k < 2; k++) {
    out.starters[starters[k].i] = subs[k].id
    bench[subs[k].i] = starters[k].id
  }
  return out
}

/** The starters of `club` in its cup match of `date`, from the stored result. */
function cupEleven(w: World, club: ClubId, date: number): CloneId[] {
  const match = cupMatchesOn(w, date).find((x) => x.homeId === club || x.awayId === club)
  assert.ok(match, `club ${club} plays a cup match on date ${date}`)
  const result = match.tie ? match.tie.result : match.group![0].results[match.group![1]]
  assert.ok(result, `the cup match of club ${club} on date ${date} is played`)
  return match.homeId === club ? result.lineups.home.starters : result.lineups.away.starters
}

function crossDay(a: Session, b: Session, followed: boolean, swap: boolean): void {
  const date = dayOf(a.world), user = a.world.userClubId!
  assert.equal(b.derived.point, a.derived.point, 'the season point')
  assert.ok(isDeepStrictEqual(b.derived.clones, a.derived.clones), 'the derived data')
  if (swap) both(a, b, { type: 'set-lineup', lineup: swapped(a) })
  const eleven = [...a.world.clubs[user].lineup!.starters]
  if (followed) { both(a, b, { type: 'open-match' }); both(a, b, { type: 'advance-match', toMinute: 30 }); both(a, b, { type: 'finish-match' }) }
  else both(a, b, { type: 'play-cup-day' })
  assert.deepEqual(cupEleven(a.world, user, date), eleven, `the lineup of the day plays the cup match of date ${date}`)
}

export function cup016(w: CupDayWorlds): void {
  for (const make of [() => w.before(3), w.second]) {
    for (const followed of [false, true]) for (const swap of [false, true]) {
      const a = make()
      ok(a, { type: 'play-matchday' })
      const b = reopened(a)
      crossDay(a, b, followed, swap)
      w.decline(a); w.decline(b)
      both(a, b, { type: 'play-matchday' })
      while (a.world.phase.kind === 'cup-day') both(a, b, { type: 'play-cup-day' })
    }
  }
  for (const [followed, swap] of [[false, true], [true, false]] as const) {
    const a = w.bothFinals()
    ok(a, { type: 'play-matchday' })
    for (const date of [38, 39]) {
      assert.equal(dayOf(a.world), date)
      crossDay(a, reopened(a), followed, swap)
    }
    assert.deepEqual(a.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
  }
  // validate-world (§9.15): each change to the saved JSON of the day is refused with an error of code 'phase'
  const day = w.before(3)
  ok(day, { type: 'play-matchday' })
  assert.equal(dayOf(day.world), 3)
  const save = (world: World) => JSON.parse(JSON.stringify(encodeWorld(world)))
  const refusedPhase = (json: unknown, what: string) => {
    const read = decodeWorld(json)
    assert.ok('errors' in read, `${what}: the world is accepted`)
    assert.ok(read.errors.some((e) => e.code === 'phase'), `${what}: a phase error`)
  }
  {
    const json = save(day.world)
    delete json.seasonState.cupDay
    refusedPhase(json, 'a cup day without cupDay')
  }
  {
    const json = save(w.before(3).world)
    json.seasonState.cupDay = { xp: {} }
    refusedPhase(json, 'a matchday with cupDay')
  }
  {
    const playing = new Set(cupMatchesOn(day.world, 3).flatMap((x) => [x.homeId, x.awayId]))
    const idle = Object.values(day.world.clubs).map((c) => c.id).find((id) => !playing.has(id))
    assert.ok(idle !== undefined, 'a club plays no cup match on date 3')
    const json = save(day.world)
    json.userClubId = idle
    refusedPhase(json, 'a cup day whose user club plays no cup match')
  }
  {
    const json = save(day.world)
    json.userClubId = null
    json.noClub = { league: 0, offers: [] }
    refusedPhase(json, 'a cup day with no club')
  }
}

// ---------- CUP-017 ----------
/** The cup day's date, the later date of its matchday and the close, run one function at a time (runtime-design §9.9). */
function stepByStep(s: Session): EngineEvent[] {
  const { world: w } = s, st = w.seasonState, first = dayOf(w), md = Math.min(first, 38)
  const xp = new Map(Object.entries(st.cupDay!.xp).map(([k, v]) => [Number(k) as CloneId, v]))
  const played = st.divisions.map((ds) =>
    Object.fromEntries(schedule(ds.positions).filter((f) => f.matchday === md)
      .flatMap((f): [ClubId, Lineup][] => { const l = ds.results[f.index]!.lineups; return [[f.homeId, l.home], [f.awayId, l.away]] })) as Record<ClubId, Lineup>)
  const events: EngineEvent[] = []
  const late: EngineEvent[] = []
  for (const date of cupDatesOf(md).filter((x) => x >= first)) {
    if (date > first) {   // the second final is a day of his own: the events so far are told, the derived data read again
      events.push(...late.splice(0))
      drawCupDate(w, date)
      st.cupDay = { xp: Object.fromEntries(xp) as Record<CloneId, number> }
      w.phase = { kind: 'cup-day', date }
      s.derived = buildDerived(w)
    }
    const matches = cupMatchesOn(w, date)
    late.push(...playCupDate(s, date, matches, played, xp))
    if (date !== 39) recoverHalfWeek(w, new Set(matches.flatMap((x) => [x.homeId, x.awayId])))
  }
  delete st.cupDay
  const gate = payMatchday(s, md).find((g) => g.homeId === w.userClubId)
  if (gate) events.push({ type: 'attendance', fixture: gate.fixture, clubId: gate.homeId, attendance: gate.attendance, capacity: w.clubs[gate.homeId].capacity })
  for (const date of cupDatesOf(md)) { const matches = cupMatchesOn(w, date); if (matches.length) payCupDate(s, date, matches) }
  applyDuePopularity(w)
  events.push(...accordStep(s, md))
  valueStep(w, s.derived, matchdayStep(md))
  events.push(...late, ...applyDevelopment(s, xp))
  for (const moment of newMoments(w, md)) events.push({ type: 'moment', moment })
  return events
}

export function cup017(w: CupDayWorlds): void {
  let homeGate = 0
  for (const make of [() => w.before(3), w.bothFinals]) {
    const s = make()
    const pre = structuredClone(s.world)
    const sunday = ok(s, { type: 'play-matchday' })
    const first = dayOf(s.world), md = Math.min(first, 38)
    const user = s.world.userClubId!
    const division = divisionOf(s.world, user)
    const fixture = schedule(s.world.seasonState.divisions[division].positions).find((f) => f.matchday === md && (f.homeId === user || f.awayId === user))
    assert.ok(fixture, `his league match of matchday ${md}`)
    const atHome = fixture.homeId === user
    const gate = (runQuery(s, { type: 'matchday-result', matchday: md }) as unknown as { gate: unknown }).gate
    for (const club of Object.values(s.world.clubs)) {
      assert.deepEqual(club.finance.season, pre.clubs[club.id].finance.season, `club ${club.id}'s season ledger on Sunday`)
    }
    for (const e of sunday) {
      assert.ok(e.type !== 'attendance' && e.type !== 'stars-changed' && e.type !== 'moment', `Sunday holds no ${e.type} event`)
    }
    const copy = (): Session => {
      const world = structuredClone(s.world)
      return { pack: s.pack, world, derived: buildDerived(world), journal: [], version: 0 }
    }
    const a = copy(), b = copy()
    const events: EngineEvent[] = []
    let stop: number | null = 0
    do {
      const r = season.cupDaySteps(a, false).next()
      assert.ok(r.done)
      events.push(...r.value.events)
      stop = r.value.stop
    } while (stop !== null)
    assert.deepEqual(stepByStep(b), events, 'the events of the steps run one by one')
    assert.equal(worldHash(b.world), worldHash(a.world), 'the world of the steps run one by one')
    const attendance = events.find((e) => e.type === 'attendance')
    if (atHome) {
      assert.ok(attendance && attendance.type === 'attendance', `matchday ${md}: the close reports the home attendance`)
      assert.deepEqual(gate, { fixture: attendance.fixture, clubId: attendance.clubId, attendance: attendance.attendance, capacity: attendance.capacity }, `matchday ${md}: the day's gate`)
      homeGate++
    } else {
      assert.equal(attendance, undefined, `matchday ${md}: no attendance event away`)
      assert.equal(gate, null, `matchday ${md}: no gate away`)
    }
    if (md > 1) assert.equal((runQuery(s, { type: 'matchday-result', matchday: md - 1 }) as unknown as { gate: unknown }).gate, null, `matchday ${md - 1}: no gate on the day of matchday ${md}`)
    assert.equal((runQuery(a, { type: 'matchday-result', matchday: md }) as unknown as { gate: unknown }).gate, null, `matchday ${md}: no gate after the close`)

    const dates = cupDatesOf(md), cups = a.world.seasonState.cups ?? []
    const prize = new Map<ClubId, number>(), hosted = new Map<ClubId, number>()
    const earn = (k: ClubId, v: number) => prize.set(k, (prize.get(k) ?? 0) + v)
    const host = (k: ClubId) => hosted.set(k, (hosted.get(k) ?? 0) + 1)
    const shareOf = (k: number) => (k === FIRST_CUP + cups.length - 1 ? 0.5 : 1)
    for (const date of dates) {
      const matches = cupMatchesOn(a.world, date)
      for (const x of matches) {
        if (!x.neutral) host(x.homeId)
        if (x.k < FIRST_CUP + 4) {
          const round = (WM136.leagueCup as readonly number[]).indexOf(date)
          earn(tieWinner(x.tie!), [160, 240, 320, 480, 800, 1200][round])
        } else if (x.group) {
          const r = x.group[0].results[x.group[1]]!
          const share = shareOf(x.k)
          if (r.homeGoals === r.awayGoals) { earn(x.homeId, 160 * share); earn(x.awayId, 160 * share) }
          else earn(r.homeGoals > r.awayGoals ? x.homeId : x.awayId, 400 * share)
        } else if (date === WM136.semiFinals) earn(tieWinner(x.tie!), 1600 * shareOf(x.k))
        else earn(tieWinner(x.tie!), 2000 * shareOf(x.k))
      }
      if (date === WM136.groups[0]) {
        for (const st of cups) {
          if (st.cup.kind !== 'continental') continue
          const share = shareOf(FIRST_CUP + 4 + st.cup.cup)
          for (const g of st.groups ?? []) for (const k of g.clubIds) earn(k, 2400 * share)
        }
      }
    }
    for (const st of a.world.seasonState.divisions) {
      for (const f of schedule(st.positions)) if (f.matchday === md) host(f.homeId)
    }
    for (const club of Object.values(a.world.clubs)) {
      const before = pre.clubs[club.id].finance.season, after = club.finance.season
      assert.equal((after.cupsK ?? 0) - (before.cupsK ?? 0), prize.get(club.id) ?? 0, `club ${club.id}'s cups line`)
      assert.equal(after.homeMatches - before.homeMatches, hosted.get(club.id) ?? 0, `club ${club.id}'s home matches`)
    }
  }
  assert.ok(homeGate > 0, 'a cup day of the worlds has the user at home in the league')
}

// ---------- CUP-018 ----------
/** Makes competition `k` short: injures clones of the user's club until 11 are available for it, then suspends one in it. */
function short(s: Session, k: number): void {
  const user = s.world.userClubId!
  while (available(s.world, user, k).length > 11) {
    const fit = available(s.world, user, k)
    fit[fit.length - 1].injuredFor = 2
  }
  const fit = available(s.world, user, k)
  assert.equal(fit.length, 11, `11 available for competition ${k}`)
  fit[fit.length - 1].cards[k] = { yellows: 0, bans: 1 }
  assert.equal(available(s.world, user, k).length, 10, `10 available for competition ${k}`)
}

/** CUP-018: on date 3 a cup-suspended starter and one hurt on Sunday are out, and the day's eleven, bench, takers, sliders and manager hold. */
export function cup018(w: CupDayWorlds): void {
  const s = w.before(3)
  const user = s.world.userClubId!
  const cups = s.world.seasonState.cups ?? []
  const cupIndex = cups.findIndex((st) => (st.groups ?? []).some((g) => g.clubIds.includes(user)))
  assert.ok(cupIndex >= 0, 'the user\'s club is in a cup group')
  const k = FIRST_CUP + cupIndex
  const held = structuredClone(s.world.clubs[user].lineup!)
  const captains = new Set(held.captains ?? [])
  const outfield = held.starters.map((id, i) => ({ id, i })).filter((x) => x.i > 0 && !captains.has(x.id))
  assert.ok(outfield.length >= 2, 'two outfield starters who are no captains')
  const banned = outfield[0].id, hurt = outfield[1].id
  s.world.clones[banned].cards[k] = { yellows: 0, bans: 1 }
  s.harness = {
    observer: (m) => {
      const ctx = m.ctx
      if (ctx.competition < FIRST_CUP && (ctx.fixture.homeId === user || ctx.fixture.awayId === user)) ctx.world.clones[hurt].injuredFor = 3
    },
  }
  ok(s, { type: 'play-matchday' })
  delete s.harness

  // Sunday's league match fielded the banned starter; on the day he and the hurt one are out, the rest stay
  const division = divisionOf(s.world, user)
  const st = s.world.seasonState.divisions[division]
  const fixture = schedule(st.positions).find((f) => f.matchday === 3 && (f.homeId === user || f.awayId === user))
  assert.ok(fixture, 'his league match of matchday 3')
  const result = st.results[fixture.index]
  assert.ok(result, 'the league match of matchday 3 is played')
  const starters = fixture.homeId === user ? result.lineups.home.starters : result.lineups.away.starters
  assert.deepEqual(starters, held.starters, 'Sunday\'s league match fielded the lineup held')
  assert.equal(dayOf(s.world), 3, 'the cup day of date 3')

  const now = s.world.clubs[user].lineup!
  for (const id of [banned, hurt]) {
    assert.ok(!now.starters.includes(id), `${id} is out of the eleven`)
    assert.ok(!(now.bench ?? []).includes(id), `${id} is off the bench`)
  }
  for (const [i, id] of held.starters.entries()) {
    if (id === banned || id === hurt || s.world.clones[id].injuredFor !== 0) continue
    assert.equal(now.starters[i], id, `starter slot ${i} keeps ${id}`)
  }
  for (const id of held.bench ?? []) {
    if (id === banned || id === hurt || s.world.clones[id].injuredFor !== 0) continue
    assert.ok((now.bench ?? []).includes(id) || now.starters.includes(id), `the squad keeps ${id}`)
  }
  const view = runQuery(s, { type: 'lineup' })
  assert.ok(view.kind === 'lineup', 'the lineup query')
  assert.deepEqual(view.problems, [], 'the lineup has no problem')

  const day = copyOf(s)

  // a lineup with the cup-suspended starter is refused
  const withBanned = structuredClone(now)
  withBanned.starters[held.starters.indexOf(banned)] = banned
  refused(s, { type: 'set-lineup', lineup: withBanned }, 'lineup-invalid')

  // the league-suspended bench clone may play the cup, and the day's eleven, takers and sliders are the ones that play and are held on matchday 4
  const late = (now.bench ?? []).find((id) => s.world.clones[id].role !== 'P')
  assert.ok(late !== undefined, 'an outfield clone on the bench')
  s.world.clones[late].cards[0] = { yellows: 0, bans: 1 }
  const xIndex = now.starters.findIndex((id, i) => i > 0 && !captains.has(id) && s.world.clones[id].role !== 'P')
  assert.ok(xIndex >= 0, 'an outfield starter who is no captain')
  const benchIndex = now.bench!.indexOf(late)
  assert.ok(benchIndex >= 0, 'the bench place of the late clone')
  const edited = structuredClone(now)
  edited.starters[xIndex] = late
  edited.bench![benchIndex] = now.starters[xIndex]
  const caps = edited.captains ?? []
  assert.ok(caps.length > 1, 'several captains')
  edited.captains = [caps[caps.length - 1], ...caps.slice(0, -1)]
  ok(s, { type: 'set-lineup', lineup: edited })

  const fit = new Set(available(s.world, user, k).map((c) => c.id))
  const pool = edited.starters.filter((id) => id !== late && fit.has(id))
  assert.ok(pool.length >= 3, 'three available starters other than the late clone')
  const heldTakers = s.world.clubs[user].takers
  const orders = [[0, 1, 2], [1, 2, 0], [2, 0, 1]]
  let takers: Takers | null = null
  for (const o of orders) {
    const t: Takers = {
      penalty: [pool[o[0]], pool[o[1]], pool[o[2]]],
      freeKick: [pool[o[1]], pool[o[2]], pool[o[0]]],
      corner: [pool[o[2]], pool[o[0]], pool[o[1]]],
    }
    if (!isDeepStrictEqual(t, heldTakers)) { takers = t; break }
  }
  assert.ok(takers, 'takers different from the ones held')
  ok(s, { type: 'set-takers', takers })
  const current = s.world.clubs[user].tactics
  const changed = (v: SliderLevel): SliderLevel => (v === 1 ? 2 : 1)
  const tactics: Tactics = {
    tempo: changed(current.tempo), width: changed(current.width), pressing: changed(current.pressing),
    lineHeight: changed(current.lineHeight), passingStyle: changed(current.passingStyle), mentality: changed(current.mentality),
  }
  ok(s, { type: 'set-tactics', tactics })

  const left = structuredClone({ lineup: s.world.clubs[user].lineup!, takers: s.world.clubs[user].takers!, tactics: s.world.clubs[user].tactics })
  ok(s, { type: 'play-cup-day' })
  assert.deepEqual(cupEleven(s.world, user, 3), left.lineup.starters, 'the cup eleven is the lineup left on the day')
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 4 }, 'matchday 4 after the cup day')

  const next = s.world.clubs[user].lineup!
  const out = (id: CloneId) => s.world.clones[id].injuredFor > 0 || (s.world.clones[id].cards[0]?.bans ?? 0) > 0
  assert.ok(out(late), 'the late clone is out on matchday 4')
  for (const [i, id] of left.lineup.starters.entries()) {
    if (out(id)) {
      assert.ok(!next.starters.includes(id), `out starter ${id} is not in the eleven`)
      assert.ok(!(next.bench ?? []).includes(id), `out starter ${id} is not on the bench`)
    } else assert.equal(next.starters[i], id, `starter slot ${i} holds ${id}`)
  }
  const leftBench = left.lineup.bench ?? []
  const nextBench = next.bench ?? []
  for (const id of leftBench) {
    if (out(id)) {
      assert.ok(!next.starters.includes(id), `out bench clone ${id} is not in the eleven`)
      assert.ok(!nextBench.includes(id), `out bench clone ${id} is not on the bench`)
    } else assert.ok(nextBench.includes(id) || next.starters.includes(id), `the squad keeps ${id}`)
  }
  assert.deepEqual(nextBench.filter((id) => leftBench.includes(id)), leftBench.filter((id) => nextBench.includes(id)), 'the bench keeps its order')
  assert.deepEqual(s.world.clubs[user].tactics, left.tactics, 'the sliders left on the day')
  assert.deepEqual(s.world.clubs[user].takers, left.takers, 'the takers left on the day')
  const leftCaps = left.lineup.captains ?? []
  const keptCaps = leftCaps.filter((id) => !out(id))
  assert.deepEqual((next.captains ?? []).filter((id) => keptCaps.includes(id)), keptCaps, 'the captains not out are still named in order')
  assert.equal(next.formation, left.lineup.formation, 'the formation left on the day')

  // 10 clones available for the cup: the day waits on squad-short until auto-sign-emergency signs the missing one
  const a = copyOf(day)
  short(a, k)
  assert.ok(pendingDecisions(a).some((d) => d.kind === 'squad-short' && d.short === 1), 'the day waits on squad-short with short 1')
  refused(a, { type: 'play-cup-day' }, 'squad-short')
  refused(a, { type: 'open-match' }, 'squad-short')
  ok(a, { type: 'auto-sign-emergency' })
  assert.deepEqual(pendingDecisions(a), [], 'no decision left after the signing')
  ok(a, { type: 'play-cup-day' })

  // the manager chooses the lineup and the sliders against the cup opponent (WM-257)
  const managed = copyOf(day)
  ok(managed, { type: 'delegate', part: 'lineup', on: true })
  ok(managed, { type: 'delegate', part: 'tactics', on: true })
  const expected = copyOf(day)
  expected.world.delegation = { lineup: true, tactics: true }
  const cupMatch = cupMatchesOn(day.world, 3).find((x) => x.homeId === user || x.awayId === user)
  assert.ok(cupMatch, 'his cup match on date 3')
  const opponent = cupMatch.homeId === user ? cupMatch.awayId : cupMatch.homeId
  const firsts = day.world.leagues.map((_, l) => leagueDivisions(day.world, l)[0])
  const leagueMeans = firsts.map((d) => day.world.seasonState.divisions[d].leagueMeans!)
  const mean = {
    offence: leagueMeans.reduce((sum, m) => sum + m.offence, 0) / leagueMeans.length,
    resistance: leagueMeans.reduce((sum, m) => sum + m.resistance, 0) / leagueMeans.length,
  }
  managerChooses(expected, { competition: k, opponent, means: () => mean }, day.world.seasonState.divisions[division].sliderMeans)
  const got = managed.world.clubs[user].lineup!, want = expected.world.clubs[user].lineup!
  assert.equal(got.formation, want.formation, 'the manager\'s formation')
  assert.deepEqual(got.starters, want.starters, 'the manager\'s starters')
  assert.deepEqual(got.bench, want.bench, 'the manager\'s bench')
  assert.deepEqual(managed.world.clubs[user].tactics, expected.world.clubs[user].tactics, 'the manager\'s sliders')
}

// ---------- CAR-064 ----------
/** CAR-064: the day of his league cup tie after matchday 2, the targets, autopilot and the short squad. */
export function car064(beforeTie: () => Session, decline: (s: Session) => void): void {
  const s = beforeTie()
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 2 }, 'the stop before matchday 2')
  assert.deepEqual(nextStep(s, { matchday: 3 }, true), { type: 'play-matchday' })

  const day = copyOf(s)
  decline(day)
  ok(day, { type: 'play-matchday' })
  assert.equal(dayOf(day.world), 2, 'the cup day of date 2')
  for (const md of [1, 2]) assert.deepEqual(nextStep(day, { matchday: md }, true), { stop: 'target-reached' }, `matchday ${md} is reached on the day`)
  assert.deepEqual(nextStep(day, { matchday: 3 }, true), { type: 'play-cup-day' })
  assert.deepEqual(nextStep(day, 'next-window', true), { type: 'play-cup-day' })
  assert.deepEqual(nextStep(day, 'season-end', true), { type: 'play-cup-day' })
  assert.deepEqual(nextStep(day, 'next-decision', true), { stop: 'match' })
  assert.deepEqual(nextStep(day, 'next-decision'), { type: 'play-cup-day' })
  assert.deepEqual(autopilotStep(day, true), { type: 'play-cup-day', autopilot: 'start' })
  assert.deepEqual(autopilotStep(day, false), { type: 'play-cup-day', autopilot: 'on' })

  // a target of matchday 3 from matchday 2 plays the matchday, leaves the cup day and plays it, and ends at matchday 3
  const toThree = copyOf(s)
  assert.deepEqual(runOn(toThree, { matchday: 3 }, { answer: decline }), { stop: 'target-reached', steps: [{ type: 'play-matchday' }, { type: 'play-cup-day' }] })
  assert.deepEqual(toThree.world.phase, { kind: 'matchday', next: 3 }, 'the run ends at matchday 3')

  // Season end on autopilot from matchday 2 goes through the tie to matchday 4
  const ap = copyOf(s)
  const steps: Command[] = []
  for (let n = 0; n < 10; n++) {
    if (ap.world.phase.kind === 'matchday' && ap.world.phase.next === 4) break
    const step = autopilotStep(ap, steps.length === 0)
    assert.ok(!('stop' in step), `autopilot step: ${JSON.stringify(step)}`)
    ok(ap, step)
    steps.push(step)
  }
  assert.deepEqual(steps.map((c) => c.type), ['play-matchday', 'play-cup-day', 'play-matchday'])
  assert.ok('autopilot' in steps[0] && steps[0].autopilot === 'start', 'the first step is marked start')
  assert.deepEqual(ap.world.phase, { kind: 'matchday', next: 4 }, 'the autopilot run ends at matchday 4')
  assert.equal(ap.world.managerReport?.matches, 3, 'the report counts the three matches')

  // with 10 available for the cup each target stops with decision; the marked play-cup-day signs and plays the tie
  const shortDay = copyOf(day)
  const user = shortDay.world.userClubId!
  short(shortDay, 8)
  assert.equal(available(shortDay.world, user, 8).length, 10, '10 clones available for the league cup')
  const targets: SimulateTarget[] = ['next-window', 'season-end', 'next-decision', { matchday: 2 }, { matchday: 3 }]
  for (const target of targets) assert.deepEqual(nextStep(shortDay, target), { stop: 'decision' }, `target ${JSON.stringify(target)}`)
  refused(shortDay, { type: 'play-cup-day' }, 'squad-short')
  const held = Object.values(shortDay.world.clones).filter((c) => c.clubId === user).length
  const tie = nextCupDate(shortDay.world, user, 2)
  assert.ok(tie && tie.date === 2, 'his league cup tie on date 2')
  ok(shortDay, { type: 'play-cup-day', autopilot: 'start' })
  const round = cupState(shortDay.world, tie.cup)!.rounds[0]
  assert.ok(round.ties.some((x) => (x.homeId === user || x.awayId === user) && x.result !== null), 'his tie has a result')
  assert.equal(Object.values(shortDay.world.clones).filter((c) => c.clubId === user).length, held + 1, 'the club holds one clone more')
}
