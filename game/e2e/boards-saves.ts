// WM-280…WM-286: careers of the four-league world played by the engine in Node and saved as the game saves them at the moments the
// boards' browser tests need: an AI club's sacking in the news, the user's board's worry, the matchday before the board sacks the
// user, an empty bench's offer to the user without a club, season 1's summary with the board's review and a sacking at the review.
// Each seed's first coach and its suggested club, the official almanac's pack under its pin's fingerprint, as New Career starts it;
// every save is written by season-saves.ts's save. The held walk plays as the browser tests play: the user's eleven kept and no
// harness, the bids declined, every other decision by the AI rule except a job offer, which is declined until an empty bench's
// offer waits. The ai walk is season-saves.ts's: the user's club under the AI rule (WM-114), to season 1's summary. The code of the
// tree that runs it plays and saves the career, so the run on main's code places a save main's game opens. One play serves every
// spec of a run: Playwright's single worker keeps the module, and so the promise.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import { LEAGUE_SIZE, type AlmanacClubs, type RuntimePack } from '@football-reborn/contract'
import {
  applyCommand, boardOf, buildDerived, buildPackIndex, coachListView, createCareer, harnessAnswer, lastPlayed, managerNameView, matchdayOf, nextStep, divisionOf,
  passDeadline, pendingDecisions, runQuery, todaysFriendly, worldDrawView,
  type AlmanacRecord, type CareerView, type ClubId, type Command, type EngineEvent, type ManagerCardView, type NewsIssueView, type NewsItemView,
  type NewspaperView, type PackIndex, type Session,
} from '../../packages/engine/src/index.ts'
import type { CareerStart } from '../src/persistence/envelope.ts'
import { firstSeed } from './career-seed.ts'
import { loseOut } from './prepared-saves.ts'
import { place, save, type Saved } from './season-saves.ts'

export { place }

const ROOT = path.resolve(import.meta.dirname, '../..')

/** The seed that held when this was last run; another is found when it no longer does (on e2e-3 the bench offer waits after matchday
 *  37, and the search from it to e2e-13 takes about 12 minutes; e2e-1 with 0.6.11's loans ended early; e2e-9 with the budgets by division; e2e-24 since the captains keep their places). */
const HELD_SEED = 'e2e-24'
/** The seed that held when this was last run; another is found when it no longer does. */
const REVIEW_SEED = 'e2e-2'
/** the review's sacking is prepared on one career, never searched. The review's draw is the seed's own (WM-283), so it holds
 *  whatever the engine's matches give. */
const REVIEW_SACK_SEED = 'e2e-17'

/** A save with the season and matchday of the moment it holds. */
export interface AtSave extends Saved { season: number; matchday: number }
export interface HeldSaves {
  seed: string; userClubId: number
  /** the Home after the first matchday whose issue's sections carry a manager-sacked item of an AI club */
  aiSacked: AtSave & { clubId: number; coachId: number; itemKey: string; reasons: string[] }
  /** the Home after the matchday of the user's board's first worry (the issue carries board-worried) */
  worried: AtSave & { itemKey: string; confidence: number; league: number; place: number; cup: string | null }
  /** the worried save with its board's confidence and base set to 255 */
  recovered: AtSave & { itemKey: string }
  /** the Home before the command (play-matchday, or play-cup-day in a cup week) whose events hold user-sacked */
  beforeSack: AtSave & { command: 'play-matchday' | 'play-cup-day'; clubId: number; record: { matchday: number | null; confidence: number; place: number; reasons: string[] } }
  /** the Home after the sacking with the first empty bench's offer waiting (non-bench offers declined until it) */
  benchOffer: AtSave & { offerId: number; clubId: number }
}
export interface ReviewSaves {
  seed: string; userClubId: number
  /** season 1's summary with the user at his club and his board's review of season 1 */
  summary: AtSave & { review: { reached: number; delta: number }; league: number; cup: string | null; confidence: number }
}
export interface ReviewSackSaves { seed: string; summary: AtSave & { clubId: number; reasons: string[] } }

interface Assets { pack: PackIndex; clubs: AlmanacClubs; fingerprint: string; almanac: AlmanacRecord }
let assetsCache: Assets | null = null
function assets(): Assets {
  if (assetsCache) return assetsCache
  const runtime = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'build/runtime-pack.json.gz'))).toString('utf8')) as RuntimePack
  const clubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/almanac/clubs.json'), 'utf8')) as AlmanacClubs
  const pin = JSON.parse(fs.readFileSync(path.join(ROOT, 'game/official-almanac.json'), 'utf8')) as Record<string, string>
  const almanac: AlmanacRecord = {
    name: pin.name, repo: pin.repo, commit: pin.commit, fingerprint: pin.fingerprint, version: pin.version ?? null, description: pin.description ?? '',
  }
  assetsCache = { pack: buildPackIndex(runtime, pin.fingerprint), clubs, fingerprint: pin.fingerprint, almanac }
  return assetsCache
}

function apply(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
  return r.events
}

/** New Career's career on `seed`: its first coach, his first name and the suggested club in league 0. */
export function careerOn(seed: string): { s: Session; start: CareerStart; fingerprint: string } {
  const { pack, clubs, fingerprint, almanac } = assets()
  const coach = coachListView(pack, seed).coaches[0].coachId
  const firstName = managerNameView(pack, seed, coach, 0)!.firstName
  const draw = worldDrawView(pack, seed, [0, 0, 0, 0])
  const start: CareerStart = { seed, userClubId: draw.suggested, coach, firstName, league: 0, redraws: [0, 0, 0, 0] }
  const s = createCareer(pack, { seed, league: 0, userClubId: draw.suggested as ClubId, clubs, coach, firstName, redraws: [0, 0, 0, 0], almanac })
  if ('error' in s) throw new Error(`${seed}: ${s.error}`)
  return { s, start, fingerprint }
}

/** The session at this moment, its world copied so later commands do not move it. */
function snapshot(s: Session): Session {
  const world = structuredClone(s.world)
  return { ...s, world, derived: buildDerived(world), journal: [...s.journal], version: s.version }
}

/** The first item of `kind` in the issue's sections, if any. */
function itemOf<K extends NewsItemView['kind']>(issue: NewsIssueView, kind: K): Extract<NewsItemView, { kind: K }> | undefined {
  for (const section of issue.sections) {
    for (const item of section.items) if (item.kind === kind) return item as Extract<NewsItemView, { kind: K }>
  }
  return undefined
}

interface FoundHeld {
  seed: string; userClubId: number; start: CareerStart; fingerprint: string
  aiSacked: { s: Session; clubId: number; coachId: number; itemKey: string; reasons: string[] }
  worried: { s: Session; itemKey: string; confidence: number; league: number; place: number; cup: string | null }
  beforeSack: { s: Session; command: 'play-matchday' | 'play-cup-day'; clubId: number; record: { matchday: number | null; confidence: number; place: number; reasons: string[] } }
  benchOffer: { s: Session; offerId: number; clubId: number }
}

/** The held walk on `seed`: plays season 1 as the browser tests play it and keeps the four moments, or null when one is missing. */
function heldOn(seed: string): FoundHeld | null {
  const { s, start, fingerprint } = careerOn(seed)
  apply(s, { type: 'auto-complete-draft' })
  const w = s.world
  const userClubId = w.userClubId!
  let aiSacked: FoundHeld['aiSacked'] | undefined
  let worried: FoundHeld['worried'] | undefined
  let beforeSack: FoundHeld['beforeSack'] | undefined
  let benchOffer: FoundHeld['benchOffer'] | undefined
  let closedMatchday = false

  /** Answers the decisions waiting before a command; false when an empty bench's offer stops the play. */
  const settle = (): boolean => {
    for (;;) {
      const d = pendingDecisions(s)[0]
      if (!d) return true
      if (d.kind === 'negotiation-reply') { apply(s, { type: 'walk-away', negotiationId: d.negotiationId }); continue }
      if (d.kind === 'job-offer') {
        const offer = w.noClub?.offers.find((o) => o.offerId === d.offerId)
        if (!offer) throw new Error(`${seed}: job-offer ${d.offerId} has no offer`)
        if (offer.bench === true) {
          benchOffer = { s: snapshot(s), offerId: offer.offerId, clubId: offer.clubId }
          return false
        }
        apply(s, { type: 'decline-offer', offerId: d.offerId })
        continue
      }
      apply(s, harnessAnswer(s))
    }
  }

  for (;;) {
    if (!settle()) break
    if (closedMatchday) {
      closedMatchday = false
      const issue = (runQuery(s, { type: 'newspaper' }) as NewspaperView).issue
      if (issue && issue.issue === 'matchday') {
        if (!aiSacked) {
          const item = itemOf(issue, 'manager-sacked')
          if (item && item.coachId !== null && item.clubId !== userClubId) {
            aiSacked = { s: snapshot(s), clubId: item.clubId, coachId: item.coachId, itemKey: item.key, reasons: item.reasons.map((r) => r.kind) }
          }
        }
        if (!worried) {
          const item = itemOf(issue, 'board-worried')
          if (item) {
            const copy = snapshot(s)
            const b = boardOf(copy.world, userClubId)!
            const place = (runQuery(s, { type: 'career' }) as CareerView).board!.place
            worried = { s: copy, itemKey: item.key, confidence: b.confidence, league: b.objectives.league, place, cup: b.objectives.cup }
          }
        }
      }
    }
    if (w.phase.kind === 'season-end') break
    const phase = w.phase
    if (phase.kind === 'summer-window') {
      if (todaysFriendly(w)) { apply(s, { type: 'play-friendly' }); continue }
      apply(s, { type: 'advance-window-day' })
      continue
    }
    if (phase.kind === 'winter-window') { apply(s, { type: 'advance-window-day' }); continue }
    if (phase.kind !== 'matchday' && phase.kind !== 'cup-day') throw new Error(`${seed}: unexpected phase ${phase.kind}`)
    const cmd: Command = phase.kind === 'matchday' ? { type: 'play-matchday' } : { type: 'play-cup-day' }
    const copy = snapshot(s)
    const events = apply(s, cmd)
    if (!beforeSack) {
      const event = events.find((e): e is Extract<EngineEvent, { type: 'user-sacked' }> => e.type === 'user-sacked')
      if (event) {
        const record = [...(w.history.sackings ?? [])].reverse().find((r) => r.coachId === null && r.season === w.season && r.clubId === event.clubId)
        if (!record) throw new Error(`${seed}: user-sacked has no record`)
        beforeSack = {
          s: copy, command: cmd.type as 'play-matchday' | 'play-cup-day', clubId: event.clubId ?? record.clubId,
          record: { matchday: record.matchday, confidence: record.confidence, place: record.place, reasons: record.reasons.map((r) => r.kind) },
        }
      }
    }
    if (w.phase.kind !== 'cup-day') closedMatchday = true
  }
  if (!aiSacked || !worried || !beforeSack || !benchOffer) return null
  if ([aiSacked, worried, beforeSack, benchOffer].some((m) => m.s.world.season !== 1)) return null
  // UI-1006: the offer waits on a matchday (or its cup day) with a matchday after the next one, so the matchday played after Accept
  // returns to Home; after the season's last matchday Season complete opens instead
  const offerPhase = benchOffer.s.world.phase.kind
  if ((offerPhase !== 'matchday' && offerPhase !== 'cup-day') || (lastPlayed(benchOffer.s.world) ?? 0) >= 2 * (LEAGUE_SIZE - 1) - 1) return null
  return { seed, userClubId, start, fingerprint, aiSacked, worried, beforeSack, benchOffer }
}

let heldPlayed: Promise<HeldSaves> | null = null
/** The held walk's four saves, played once a run. */
export const heldSaves = (): Promise<HeldSaves> => (heldPlayed ??= playHeld())

async function playHeld(): Promise<HeldSaves> {
  let found: FoundHeld | null = null
  const seed = firstSeed(
    'an AI sacking in the news, the user\'s board\'s worry, the matchday before the user\'s sacking and an empty bench\'s offer',
    (candidate) => { const r = heldOn(candidate); if (!r) return false; found = r; return true },
    HELD_SEED, 40,
  )
  if (!found) throw new Error(`no held saves on ${seed}`)
  const f: FoundHeld = found
  const aiSacked = await save(f.aiSacked.s, 'career-1001', f.start, f.fingerprint)
  const worried = await save(f.worried.s, 'career-1002', f.start, f.fingerprint)
  const rec = snapshot(f.worried.s)
  boardOf(rec.world, f.userClubId as ClubId)!.confidence = 255
  boardOf(rec.world, f.userClubId as ClubId)!.base = 255
  const recovered = await save(rec, 'career-1005', f.start, f.fingerprint)
  const beforeSack = await save(f.beforeSack.s, 'career-1003', f.start, f.fingerprint)
  const benchOffer = await save(f.benchOffer.s, 'career-1004', f.start, f.fingerprint)
  const at = (saved: Saved, s: Session): AtSave => ({ ...saved, season: s.world.season, matchday: lastPlayed(s.world) ?? 0 })
  return {
    seed: f.seed, userClubId: f.userClubId,
    aiSacked: { ...at(aiSacked, f.aiSacked.s), clubId: f.aiSacked.clubId, coachId: f.aiSacked.coachId, itemKey: f.aiSacked.itemKey, reasons: f.aiSacked.reasons },
    worried: {
      ...at(worried, f.worried.s), itemKey: f.worried.itemKey,
      confidence: f.worried.confidence, league: f.worried.league, place: f.worried.place, cup: f.worried.cup,
    },
    recovered: { ...at(recovered, rec), itemKey: f.worried.itemKey },
    beforeSack: {
      ...beforeSack, season: f.beforeSack.s.world.season, matchday: matchdayOf(f.beforeSack.s.world.phase) ?? 0,
      command: f.beforeSack.command, clubId: f.beforeSack.clubId, record: f.beforeSack.record,
    },
    benchOffer: { ...at(benchOffer, f.benchOffer.s), offerId: f.benchOffer.offerId, clubId: f.benchOffer.clubId },
  }
}

interface FoundReview { seed: string; userClubId: number; start: CareerStart; fingerprint: string; s: Session }

/** Season-saves.ts's walk on `seed`: the user's club under the AI rule, to season 1's summary. */
function aiOn(seed: string): { s: Session; start: CareerStart; fingerprint: string; userClubId: number } {
  const { s, start, fingerprint } = careerOn(seed)
  const userClubId = s.world.userClubId!
  aiWalk(s)
  return { s, start, fingerprint, userClubId }
}

/** Plays `s` from its draft to season 1's summary with the user's club under the AI rule (WM-114); `at` sees it before each command. */
function aiWalk(s: Session, at: () => void = () => {}): void {
  s.harness = { userAi: true }
  apply(s, { type: 'auto-complete-draft' })
  const w = s.world
  for (;;) {
    if (w.phase.kind === 'season-end') break
    at()
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') { if ((w.phase.kind as string) === 'season-end') continue; throw new Error(`stopped: ${step.stop}`) }
    if ('stop' in step && passDeadline(s)) continue
    const cmd = 'stop' in step ? harnessAnswer(s) : step
    if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply(s, { type: 'play-friendly' })
    apply(s, cmd)
  }
  if (w.phase.kind !== 'season-end' || w.phase.stage.name !== 'summary') throw new Error('season 1 did not reach its summary')
}

function summaryAt(saved: Saved, s: Session): AtSave {
  return { ...saved, season: s.world.season, matchday: lastPlayed(s.world) ?? 0 }
}

let reviewPlayed: Promise<ReviewSaves> | null = null
/** Season 1's summary with the user at his club and his board's review, played once a run. */
export const reviewSaves = (): Promise<ReviewSaves> => (reviewPlayed ??= playReview())

async function playReview(): Promise<ReviewSaves> {
  let found: FoundReview | null = null
  const seed = firstSeed(
    'the user at his club at season 1\'s summary with his board\'s review',
    (candidate) => {
      const { s, start, fingerprint, userClubId } = aiOn(candidate)
      const view = runQuery(s, { type: 'career' }) as CareerView
      if (s.world.userClubId !== userClubId || !view.board || view.board.review?.season !== 1) return false
      found = { seed: candidate, userClubId, start, fingerprint, s }
      return true
    },
    REVIEW_SEED, 40,
  )
  if (!found) throw new Error(`no review summary on ${seed}`)
  const f: FoundReview = found
  const view = runQuery(f.s, { type: 'career' }) as CareerView
  const board = view.board!
  const review = board.review!
  delete f.s.harness
  const saved = await save(f.s, 'career-1005', f.start, f.fingerprint)
  return {
    seed: f.seed, userClubId: f.userClubId,
    summary: {
      ...summaryAt(saved, f.s), review: { reached: review.reached, delta: review.delta }, league: board.league, cup: board.cup,
      confidence: boardOf(f.s.world, f.userClubId as ClubId)!.confidence,
    },
  }
}

let reviewSackPlayed: Promise<ReviewSackSaves> | null = null
/** Season 1's summary with the user sacked at his board's review, played once a run. */
export const reviewSackSaves = (): Promise<ReviewSackSaves> => (reviewSackPlayed ??= playReviewSack())

/**
 * the user's club under the AI rule, his board held to him until the season's last matchday; there all his club's league results of
 * the season are lost, his board asked for the title and has no confidence left, so the last matchday played by the engine closes
 * on a review that sacks him for the league objective.
 */
async function playReviewSack(): Promise<ReviewSackSaves> {
  const { s, start, fingerprint } = careerOn(REVIEW_SACK_SEED)
  s.boardKeepsUser = true
  const w = s.world
  const last = 2 * (LEAGUE_SIZE - 1)
  aiWalk(s, () => {
    if (!s.boardKeepsUser || w.phase.kind !== 'matchday' || w.phase.next !== last) return
    const club = w.userClubId!
    loseOut(w, club, divisionOf(w, club))
    const b = boardOf(w, club)!
    b.objectives.league = 0
    b.base = 0
    delete s.boardKeepsUser
  })
  if (s.boardKeepsUser) throw new Error(`${REVIEW_SACK_SEED}: the last matchday was not reached`)
  if (w.userClubId !== null) throw new Error(`${REVIEW_SACK_SEED}: the review does not sack the user`)
  const sacking = (w.history.sackings ?? []).filter((r) => r.coachId === null).at(-1)
  if (!sacking || sacking.season !== 1 || sacking.matchday !== null) throw new Error(`${REVIEW_SACK_SEED}: the sacking is not the review's`)
  const reasons = sacking.reasons.map((r) => r.kind)
  if (!reasons.includes('league-objective')) throw new Error(`${REVIEW_SACK_SEED}: the review does not name the league objective`)
  delete s.harness
  const saved = await save(s, 'career-1006', start, fingerprint)
  return { seed: REVIEW_SACK_SEED, summary: { ...summaryAt(saved, s), clubId: sacking.clubId, reasons } }
}

/** New Career's career on `seed` after auto-complete-draft: the user's board and manager, and his first opponent's manager.
 *  `confidence` is the board's raw confidence 0–255 read from the world, not the career view's out-of-100 value. */
export function boardAfterDraft(seed: string): {
  userClubId: number; confidence: number; league: number; place: number; cup: string | null; reputation: number
  terms: { results: number; place: number; fans: number; money: number }; opponent: { clubId: number; reputation: number }
} {
  const { s } = careerOn(seed)
  apply(s, { type: 'auto-complete-draft' })
  const career = runQuery(s, { type: 'career' }) as CareerView
  const board = career.board
  const manager = career.manager
  const next = career.nextFixture
  if (!board || !manager || !next) throw new Error(`${seed}: the career after the draft has no board, manager or next fixture`)
  const card = runQuery(s, { type: 'manager-card', clubId: next.opponentId as ClubId }) as ManagerCardView
  if (card.kind !== 'manager-card') throw new Error(`${seed}: no manager card for club ${next.opponentId}`)
  return {
    userClubId: s.world.userClubId!,
    confidence: boardOf(s.world, s.world.userClubId!)!.confidence, league: board.league, place: board.place, cup: board.cup, reputation: manager.reputation,
    terms: { ...board.terms },
    opponent: { clubId: next.opponentId, reputation: card.reputation },
  }
}
