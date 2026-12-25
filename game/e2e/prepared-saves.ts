// careers prepared in Node and saved as the game saves them, for rows that had waited for a career to hold their case: UI-200
// matchday 1 with everybody fit and an academy clone in the stands (`career-1101`); UI-541 two clones injured and one suspended
// (`career-1102`); UI-120 and UI-656 a Liga Secunda club set to leave the world (`career-1103`); UI-911 a user his board keeps, a
// bench clone listed on summer-window day 1 and a bid waiting on day 2, whose Season end runs to season 1's and season 2's
// summaries (`career-1104`). Each save is written by season-saves.ts's save; the code of the tree that runs it plays and saves the
// career, so the run on main's code places a save main's game opens. One play serves every spec of a run: Playwright's single
// worker keeps the module, and so the promise.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import { LEAGUE, applyCommand, autopilotStep, boardOf, buildPackIndex, coachListView, createCareer, divisionOf, generateWorld, harnessAnswer, listingRefusal, managerNameView, momentsAt, nextStep, passDeadline, pendingDecisions, runQuery, schedule, sizeNeeds, standings, todaysFriendly, worldDrawView, worldSizesView, type AlmanacRecord, type ClubId, type Command, type EngineEvent, type ManagerReportLine, type PackIndex, type Session, type World, type WorldDrawView, type WorldSize } from '../../packages/engine/src/index.ts'
import { decodeEnvelope, sizedFingerprint, type CareerStart } from '../src/persistence/envelope.ts'
import { benchOf, copyOf, settle } from './one-sale.ts'
import { save, type Saved } from './season-saves.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')

interface Assets { runtime: RuntimePack; clubs: AlmanacClubs; almanac: AlmanacRecord; pack: PackIndex; fingerprint: string }
let assetsCache: Assets | null = null
function assets(): Assets {
  if (assetsCache) return assetsCache
  const runtime = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'build/runtime-pack.json.gz'))).toString('utf8')) as RuntimePack
  const clubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/almanac/clubs.json'), 'utf8')) as AlmanacClubs
  const pin = JSON.parse(fs.readFileSync(path.join(ROOT, 'game/official-almanac.json'), 'utf8')) as Record<string, string>
  const almanac: AlmanacRecord = {
    name: pin.name, repo: pin.repo, commit: pin.commit, fingerprint: pin.fingerprint, version: pin.version ?? null, description: pin.description ?? '',
  }
  assetsCache = { runtime, clubs, almanac, pack: buildPackIndex(runtime, pin.fingerprint), fingerprint: pin.fingerprint }
  return assetsCache
}

function apply(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
  return r.events
}

interface Made { s: Session; start: CareerStart; fingerprint: string }

/**
 * New Career's career on `seed`, its first coach and his first name, the suggested club or the one `club` picks from the draw,
 * the draft auto-completed. `size` plays a smaller world, generated from the seed where the almanac lacks what it needs.
 */
function newCareer(seed: string, opts: { size?: WorldSize; club?: (draw: WorldDrawView) => number } = {}): Made {
  const a = assets()
  let pack = a.pack, clubs = a.clubs, fingerprint = a.fingerprint, generated: CareerStart['generated'] | undefined
  if (opts.size) {
    const n = sizeNeeds(pack.pack, opts.size)
    const lacks = Object.values(n.players).some((r) => r.generated > 0) || n.coaches.generated > 0 || n.clubs.some((c) => c.generated > 0)
    if (lacks) {
      const g = generateWorld({ almanac: a.runtime, almanacClubs: a.clubs, official: a.runtime, officialClubs: a.clubs, size: opts.size, seed })
      fingerprint = sizedFingerprint(a.fingerprint, opts.size, seed)
      pack = buildPackIndex(g.pack, fingerprint)
      clubs = g.clubs
      generated = g.added
    }
  }
  const redraws = Array.from({ length: opts.size ? opts.size.areas.length : 4 }, () => 0)
  const draw = worldDrawView(pack, seed, redraws, opts.size)
  const clubId = opts.club ? opts.club(draw) : draw.suggested
  const coach = coachListView(pack, seed).coaches[0].coachId
  const firstName = managerNameView(pack, seed, coach, 0)!.firstName
  const start: CareerStart = {
    seed, userClubId: clubId, coach, firstName, league: 0, redraws,
    ...(opts.size ? { size: { areas: [...opts.size.areas], secunda: opts.size.secunda } } : {}),
    ...(generated ? { generated } : {}),
  }
  const s = createCareer(pack, {
    seed, league: 0, userClubId: clubId as ClubId, clubs, coach, firstName, redraws,
    ...(opts.size ? { size: opts.size } : {}), almanac: a.almanac,
  })
  if ('error' in s) throw new Error(`${seed}: ${s.error}`)
  apply(s, { type: 'auto-complete-draft' })
  return { s, start, fingerprint }
}

/** The user's board never sacks him: its confidence and base at the top of the scale (as boards-saves.ts's recovered save). */
function boardKeeps(w: World): void {
  const b = boardOf(w, w.userClubId as ClubId)
  if (!b) throw new Error('the user has no board')
  b.confidence = 255
  b.base = 255
}

/** Plays `s` under the AI rule and a board that keeps the user until `until()`, then takes the harness and the kept board off. */
function aiTo(s: Session, until: () => boolean, what: string): void {
  s.harness = { userAi: true }
  s.boardKeepsUser = true
  try {
    for (let n = 0; n < 100000; n++) {
      if (until()) return
      const w = s.world
      if (w.phase.kind === 'season-end' && w.phase.stage.name === 'summary') throw new Error(`the summary came before ${what}`)
      const step = nextStep(s, 'season-end')
      if ('stop' in step && step.stop !== 'decision') {
        if ((w.phase.kind as string) === 'season-end') continue
        throw new Error(`stopped: ${step.stop} before ${what}`)
      }
      if ('stop' in step && passDeadline(s)) continue
      const cmd = 'stop' in step ? harnessAnswer(s) : step
      if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply(s, { type: 'play-friendly' })
      apply(s, cmd)
    }
    throw new Error(`did not reach ${what}`)
  } finally {
    delete s.harness
    delete s.boardKeepsUser
  }
}

/** Plays the summer window as a human (replies walked away from, today's friendly played) to matchday 1. */
function walkToMatchday1(s: Session): void {
  for (let n = 0; n < 200; n++) {
    const p = s.world.phase
    if (p.kind === 'matchday' && p.next === 1) return
    if (p.kind !== 'summer-window') throw new Error(`unexpected phase ${p.kind} before matchday 1`)
    settle(s)
    const d = pendingDecisions(s)[0]
    if (d) throw new Error(`a ${d.kind} decision waits before matchday 1`)
    if (todaysFriendly(s.world)) apply(s, { type: 'play-friendly' })
    apply(s, { type: 'advance-window-day' })
  }
  throw new Error('the summer window did not reach matchday 1')
}

/** Matchday 1 with everybody fit and an academy clone outside the eleven and the bench (UI-200). */
export interface MatchdayOneSave extends Saved { userClubId: number; matchday: number; kid: number; academy: number[] }
async function playMatchdayOne(): Promise<MatchdayOneSave> {
  const { s, start, fingerprint } = newCareer('e2e-1')
  walkToMatchday1(s)
  const user = s.world.userClubId as ClubId
  for (const c of Object.values(s.world.clones)) if (c.clubId === user) c.injuredFor = 0
  boardKeeps(s.world)
  apply(s, { type: 'auto-pick-lineup', rotation: false })
  const d = pendingDecisions(s)[0]
  if (d) throw new Error(`matchday 1 has a waiting ${d.kind} decision`)
  const p = s.world.phase
  if (p.kind !== 'matchday' || p.next !== 1) throw new Error('not on matchday 1')
  const l = s.world.clubs[user].lineup!
  const held = new Set<number>([...l.starters, ...(l.bench ?? [])])
  const academy = Object.values(s.world.clones)
    .filter((c) => c.clubId === user && c.contract?.academy && !held.has(c.id))
    .map((c) => c.id).sort((a, b) => a - b)
  if (academy.length === 0) throw new Error('matchday 1 has no academy clone outside the eleven and the bench')
  const saved = await save(s, 'career-1101', start, fingerprint)
  return { ...saved, userClubId: user, matchday: p.next, kid: academy[0], academy }
}

let matchdayOnePlayed: Promise<MatchdayOneSave> | null = null
/** Matchday 1 with everybody fit and an academy clone in the stands, played once a run. */
export const matchdayOneSave = (): Promise<MatchdayOneSave> => (matchdayOnePlayed ??= playMatchdayOne())

/** A matchday from the second with two clones injured and a third suspended out of the eleven and the bench (UI-541). */
export interface UnavailableSave extends Saved { userClubId: number; matchday: number; injured: number[]; suspended: number[]; kid: number }
async function playUnavailable(): Promise<UnavailableSave> {
  const { s, start, fingerprint } = newCareer('e2e-4')
  walkToMatchday1(s)
  const user = s.world.userClubId as ClubId
  for (let n = 0; n < 200; n++) {
    const p = s.world.phase
    if (p.kind === 'matchday' && p.next >= 2 && pendingDecisions(s).length === 0) break
    if (p.kind === 'season-end') throw new Error('the season ended before matchday 2')
    settle(s)
    const d = pendingDecisions(s)[0]
    if (d) throw new Error(`a ${d.kind} decision waits before matchday 2`)
    if (p.kind === 'matchday') apply(s, { type: 'play-matchday' })
    else if (p.kind === 'cup-day') apply(s, { type: 'play-cup-day' })
    else if (p.kind === 'summer-window') {
      if (todaysFriendly(s.world)) apply(s, { type: 'play-friendly' })
      apply(s, { type: 'advance-window-day' })
    } else if (p.kind === 'winter-window') apply(s, { type: 'advance-window-day' })
    else throw new Error(`unexpected phase ${p.kind} before matchday 2`)
  }
  const p = s.world.phase
  if (p.kind !== 'matchday' || p.next < 2) throw new Error('did not reach a matchday from the second')
  for (const c of Object.values(s.world.clones)) if (c.clubId === user) {
    c.injuredFor = 0
    const card = c.cards[LEAGUE]
    if (card) card.bans = 0
  }
  apply(s, { type: 'auto-pick-lineup', rotation: false })
  const l = s.world.clubs[user].lineup!
  const held = new Set<number>([...l.starters, ...(l.bench ?? [])])
  const out = Object.values(s.world.clones).filter((c) => c.clubId === user && !held.has(c.id))
  const academy = out.filter((c) => c.contract?.academy).map((c) => c.id).sort((a, b) => a - b)
  const others = out.filter((c) => !c.contract?.academy).map((c) => c.id).sort((a, b) => a - b)
  if (academy.length === 0) throw new Error('no academy clone is outside the eleven and the bench')
  if (others.length < 2) throw new Error('fewer than two other clones are outside the eleven and the bench')
  const kid = academy[0], other = others[0], third = others[1]
  s.world.clones[kid].injuredFor = 3
  s.world.clones[other].injuredFor = 2
  const tc = s.world.clones[third]
  tc.cards[LEAGUE] ??= { yellows: 0, bans: 0 }
  tc.cards[LEAGUE]!.bans = 1
  const injured = [kid, other].sort((a, b) => a - b)
  const suspended = [third]
  const fitOthers = others.filter((id) => id !== other && id !== third
    && s.world.clones[id].injuredFor === 0 && (s.world.clones[id].cards[LEAGUE]?.bans ?? 0) === 0)
  if (fitOthers.length < 2) throw new Error('fewer than two fit non-academy clones are left in the stands')
  const squad = runQuery(s, { type: 'squad', clubId: user })
  if (squad.kind !== 'squad') throw new Error('the squad query was refused')
  const rows = new Map(squad.rows.map((row) => [row.cloneId, row]))
  for (const id of injured) {
    const row = rows.get(id)
    if (!row || row.injuredFor !== (id === kid ? 3 : 2) || row.suspendedFor !== 0) throw new Error(`clone ${id} is not injured as set`)
  }
  for (const id of suspended) {
    const row = rows.get(id)
    if (!row || row.suspendedFor !== 1 || row.injuredFor !== 0) throw new Error(`clone ${id} is not suspended as set`)
  }
  for (const row of squad.rows) {
    if (!([kid, other, third] as number[]).includes(row.cloneId) && (row.injuredFor > 0 || row.suspendedFor > 0)) {
      throw new Error(`clone ${row.cloneId} is unavailable besides the three set`)
    }
  }
  const saved = await save(s, 'career-1102', start, fingerprint)
  return { ...saved, userClubId: user, matchday: p.next, injured, suspended, kid }
}

let unavailablePlayed: Promise<UnavailableSave> | null = null
/** Two clones injured and a third suspended out of the eleven and the bench, played once a run. */
export const unavailableSave = (): Promise<UnavailableSave> => (unavailablePlayed ??= playUnavailable())

/** A Liga Secunda club set to finish in its exit places at the end of season 1 (UI-120, UI-656). */
export interface LeavingSave extends Saved { clubId: number; matchday: number }

/** Turns every non-defeat of `club` in `division`'s played results into a defeat, and zeros its last points. */
export function loseOut(world: World, club: ClubId, division: number): void {
  const st = world.seasonState.divisions[division]
  for (const f of schedule(st.positions)) {
    if (f.homeId !== club && f.awayId !== club) continue
    const r = st.results[f.index]
    if (!r) continue
    const userSide: 'home' | 'away' = f.homeId === club ? 'home' : 'away'
    const oppSide: 'home' | 'away' = userSide === 'home' ? 'away' : 'home'
    const ug = userSide === 'home' ? r.homeGoals : r.awayGoals
    const og = userSide === 'home' ? r.awayGoals : r.homeGoals
    if (ug < og) continue
    const scorers: typeof r.scorers = [], minutes: typeof r.goalMinutes = []
    for (let i = 0; i < r.scorers.length; i++) {
      if (r.scorers[i].side === userSide) continue
      scorers.push(r.scorers[i])
      minutes.push(r.goalMinutes[i]!)
    }
    if (!scorers.some((g) => g.side === oppSide)) {
      scorers.push({ side: oppSide, cloneId: r.lineups[oppSide].starters[10] })
      minutes.push({ minute: 90, plus: 0 })
    }
    r.scorers = scorers
    r.goalMinutes = minutes
    r.homeGoals = scorers.filter((g) => g.side === 'home').length
    r.awayGoals = scorers.filter((g) => g.side === 'away').length
  }
  const f = world.clubs[club].finance
  for (let i = 0; i < f.lastPoints.length; i++) f.lastPoints[i] = 0
}

async function playLeaving(): Promise<LeavingSave> {
  const { s, start, fingerprint } = newCareer('g18c-x', {
    club: (draw) => {
      const clubs = draw.leagues.find((l) => l.league === 0)!.divisions.find((d) => d.division === 1)!.clubs
      return [...clubs].sort((a, b) => a.heritage - b.heritage || a.clubId - b.clubId)[0].clubId
    },
  })
  aiTo(s, () => s.world.phase.kind === 'matchday' && s.world.phase.next >= 25 && pendingDecisions(s).length === 0, 'matchday 25')
  const club = s.world.userClubId as ClubId
  const p = s.world.phase
  if (p.kind !== 'matchday') throw new Error('not on a matchday')
  const division = divisionOf(s.world, club)
  loseOut(s.world, club, division)
  const table = standings(s.world, Infinity, division)
  const row = table.find((x) => x.clubId === club)
  const place = table.findIndex((x) => x.clubId === club)
  if (!row || row.points !== 0 || place !== table.length - 1) {
    throw new Error(`the club is place ${place + 1} with ${row?.points ?? 0} points, not last with none`)
  }
  if (momentsAt(s.world, p.next - 1).some((m) => m.kind === 'relegated')) {
    throw new Error(`the club is already certain to leave before matchday ${p.next}`)
  }
  const copy = copyOf(s)
  let first = true
  for (let n = 0; n < 5000; n++) {
    const step = autopilotStep(copy, first)
    if (!('stop' in step)) {
      apply(copy, step)
      if ('autopilot' in step) first = false
      continue
    }
    if (step.stop !== 'decision' || pendingDecisions(copy).length === 0) break
    if (pendingDecisions(copy).every((d) => d.kind !== 'negotiation-reply' && d.kind !== 'squad-short')) break
    settle(copy)
    first = true
  }
  if (copy.world.phase.kind !== 'season-end') throw new Error(`the copy stopped in phase ${copy.world.phase.kind}`)
  if (copy.world.userClubId !== club) throw new Error('the board sacks the user before the season ends')
  const final = standings(copy.world, Infinity, division)
  const finish = final.findIndex((x) => x.clubId === club)
  if (finish < 17) throw new Error(`the club finishes place ${finish + 1}, not in the exit places`)
  const left = momentsAt(copy.world, 38).filter((m) => m.kind === 'relegated')
  if (left.length !== 1) throw new Error(`the season decides ${left.length} relegation moments, not one`)
  const saved = await save(s, 'career-1103', start, fingerprint)
  return { ...saved, clubId: club, matchday: p.next }
}

let leavingPlayed: Promise<LeavingSave> | null = null
/** A Liga Secunda club set to leave the world at the end of season 1, played once a run. */
export const leavingSave = (): Promise<LeavingSave> => (leavingPlayed ??= playLeaving())

/** The summer-window day 1 of season 1, with a bench clone listed whose bid waits on day 2 (UI-910…UI-914). */
export interface AutopilotSave extends Saved { userClubId: number; bidClone: number; bidDay: number }

/** The size New Career draws as `row-size-2`: two leagues, Liga Prima only. */
function twoLeagueSize(): WorldSize {
  const view = worldSizesView(assets().pack.pack, null)
  const row = view.sizes.find((r) => r.leagues === 2 && !r.secunda)
  if (!row) throw new Error('no two-league size without Liga Secunda')
  return { areas: [...row.areas], secunda: row.secunda }
}

/** Whether the user's club has a cup tie at date 38 or later in the season in play. */
function lateCupTie(world: World, club: ClubId): boolean {
  for (const st of world.seasonState.cups ?? []) {
    for (const r of st.rounds) {
      if (r.date < 38) continue
      if (r.ties.some((t) => t.homeId === club || t.awayId === club)) return true
    }
  }
  return false
}

class TryFailed extends Error {}

async function playAutopilot(): Promise<AutopilotSave> {
  const { s: base, start, fingerprint } = newCareer('g149-c257', { size: twoLeagueSize() })
  const user = base.world.userClubId as ClubId
  boardKeeps(base.world)
  for (const c of Object.values(base.world.clones)) {
    if (c.clubId !== user || !c.contract || c.contract.academy) continue
    if (c.contract.untilSeason === 1 || c.contract.untilSeason === 2) c.contract.untilSeason = 2
  }
  const endingIn2 = () => Object.values(base.world.clones)
    .filter((c) => c.clubId === user && c.contract && !c.contract.academy && c.contract.untilSeason === 2).length
  const others = Object.values(base.world.clones)
    .filter((c) => c.clubId === user && c.contract && !c.contract.academy && c.contract.untilSeason !== 2)
    .sort((a, b) => a.id - b.id)
  for (const c of others) {
    if (endingIn2() >= 12) break
    c.contract!.untilSeason = 2
  }
  const failures: string[] = []
  let tries = 0
  for (const c of benchOf(base.world)) {
    if (tries >= 8) break
    if (listingRefusal(base.world, user, c) !== null) continue
    tries++
    const s = copyOf(base)
    apply(s, { type: 'set-listed', cloneId: c.id, listed: true, askingK: Math.round(c.marketValueK * 0.5) } as Command)
    if (pendingDecisions(s).length > 0) {
      failures.push(`clone ${c.id}: day 1 has a waiting ${pendingDecisions(s)[0].kind} decision`)
      continue
    }
    const T = copyOf(s)
    let bidClone: number | null = null, bidDay = 0, why: string | null = null
    while (s.world.phase.kind === 'summer-window' && !pendingDecisions(s).some((d) => d.kind === 'negotiation-reply')) {
      if (todaysFriendly(s.world)) apply(s, { type: 'play-friendly' })
      apply(s, { type: 'advance-window-day' })
    }
    const phase = s.world.phase
    if (phase.kind !== 'summer-window') why = `the window ended before a bid waited (phase ${phase.kind})`
    else if (phase.day > 4) why = `the bid waited on day ${phase.day}, after day 4`
    else if (todaysFriendly(s.world)) why = `the bid waits on day ${phase.day} with a friendly`
    else {
      for (const d of pendingDecisions(s)) {
        if (d.kind !== 'negotiation-reply') continue
        const n = s.world.market?.negotiations.find((x) => x.id === d.negotiationId)
        const clone = n ? s.world.clones[n.cloneId] : undefined
        if (!n || !clone || n.kind !== 'purchase' || n.sellerId !== user || clone.clubId !== user) continue
        bidClone = clone.id
        bidDay = phase.day
        break
      }
      if (bidClone === null) why = 'no bid for a user clone waits on the day'
    }
    if (why !== null) { failures.push(`clone ${c.id}: ${why}`); continue }
    try {
      let first = true
      for (let n = 0; n < 100000; n++) {
        const step = autopilotStep(s, first)
        if ('stop' in step) {
          if (step.stop !== 'target-reached') throw new TryFailed(`season 1 stopped: ${step.stop}`)
          break
        }
        apply(s, step)
        if ('autopilot' in step) first = false
      }
      if (s.world.userClubId !== user) throw new TryFailed('the user has no club after season 1')
      if (lateCupTie(s.world, user)) throw new TryFailed('the user has a cup tie at date 38 or later in season 1')
      const report1 = s.world.managerReport
      if (!report1 || report1.season !== 1 || report1.matches < 38) throw new TryFailed(`season 1 report matches ${report1?.matches ?? 'none'}`)
      if (!report1.lines.some((l) => l.kind === 'bid' && l.cloneId === bidClone)) throw new TryFailed('season 1 report has no bid for the bid clone')
      apply(s, { type: 'continue' })
      const p1 = s.world.phase
      if (p1.kind !== 'season-end' || p1.stage.name !== 'youth-draft') throw new TryFailed('Continue did not reach the youth draft')
      if (!pendingDecisions(s).some((d) => d.kind === 'youth-pick')) throw new TryFailed('no youth-pick waits in the youth draft')
      first = true
      for (let n = 0; n < 100000; n++) {
        const step = autopilotStep(s, first)
        if ('stop' in step) {
          if (step.stop !== 'target-reached') throw new TryFailed(`season 2 stopped: ${step.stop}`)
          break
        }
        apply(s, step)
        if ('autopilot' in step) first = false
      }
      if (s.world.userClubId !== user) throw new TryFailed('the user has no club after season 2')
      if (lateCupTie(s.world, user)) throw new TryFailed('the user has a cup tie at date 38 or later in season 2')
      const report2 = s.world.managerReport
      if (!report2 || report2.season !== 2) throw new TryFailed('no season 2 report')
      const contractKinds = new Set<ManagerReportLine['kind']>(['renewal', 'purchase', 'signing', 'pre-contract'])
      const contracts = report2.lines.filter((l) => contractKinds.has(l.kind)).length
      if (contracts <= 6) throw new TryFailed(`season 2 report has ${contracts} Contracts lines`)
      if (!report2.lines.some((l) => l.kind === 'youth')) throw new TryFailed('season 2 report has no youth line')
    } catch (e) {
      if (e instanceof TryFailed) { failures.push(`clone ${c.id}: ${e.message}`); continue }
      throw e
    }
    const saved = await save(T, 'career-1104', start, fingerprint)
    return { ...saved, userClubId: user, bidClone: bidClone!, bidDay }
  }
  throw new Error(`no autopilot save: ${failures.join('; ')}`)
}

let autopilotPlayed: Promise<AutopilotSave> | null = null
/** Summer-window day 1 of season 1 with a listed bench clone whose bid waits on day 2, played once a run. */
export const autopilotSave = (): Promise<AutopilotSave> => (autopilotPlayed ??= playAutopilot())

/** Reopens a save through the game's envelope reader, throwing when the bytes are refused or the world has a problem. */
async function reopen(saved: Saved): Promise<void> {
  const opened = await decodeEnvelope(new Uint8Array(Buffer.from(saved.snapshot.bytes, 'base64')))
  if ('error' in opened) throw new Error(`${saved.careerId}: ${opened.error}${opened.detail ? `: ${opened.detail}` : ''}`)
}

if (process.argv[1] === import.meta.filename) {
  const which = process.argv[2]
  const all = ['matchday-one', 'unavailable', 'leaving', 'autopilot']
  if (which && !all.includes(which)) throw new Error(`unknown save ${which}; expected one of ${all.join(', ')}`)
  const names = which ? [which] : all
  void (async () => {
    for (const name of names) {
      const saved = name === 'matchday-one' ? await matchdayOneSave()
        : name === 'unavailable' ? await unavailableSave()
        : name === 'leaving' ? await leavingSave()
        : await autopilotSave()
      await reopen(saved)
      console.log(JSON.stringify({ save: name, ...saved }))
    }
  })().catch((e: unknown) => { console.error(e); process.exitCode = 1 })
}
