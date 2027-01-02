// UI-2480…UI-2486, UI-1310, UI-1311: the Home's notice "Your club's market" lists the user's club's moves of the cut, newest first,
// and goes away after the next matchday; its key opens the Market's Completed switch, which lists all the club's moves of the
// season. A career on the four-league world played by the engine, the first coach and the suggested club of the first seed that
// gives every save, the official almanac's pack under its pin's fingerprint, as New Career starts it; every decision of the user's
// club taken by the AI rule (WM-114, the balance harness's policy) to the end of season 1's winter window. Five points are saved as
// the game saves them, for the spec to place on the device and resume: `quiet` is summer-window day 1 of season 1 before any move
// of the user's club (`career-2486`); `returned` is made on a copy of winter-window day 1, where a bench clone of the user's is on
// loan at an AI club that does not play him: the club ends the loan and pays, and the next day, whose notice lists his return, is
// saved (`career-3414`); `agreed` is made on a copy of the first matchday with no pending decisions: the user buys an AI-listed
// clone at his market value, accepts the seller's fee (or counter) and the clone's wage at his ask, and the save is the matchday
// after the one the pre-agreement is dated on, whose notice lists it, checked on a copy to list nothing once that matchday is
// played (`career-2483`); `window` is made on a copy of the `quiet` point through the game's own commands: the user lists a bench
// clone at half his value, accepts an AI club's bid for him, buys a clone an AI club lists and, as he accepts the bid, offers a
// free agent his demand; the first window day, from the window's second to the day before its last, whose notice shows the sale
// and the purchase with their fees and the free signing is saved (`career-2480`); `cut` is a window day from the second with an
// earlier same-window move outside the notice's two days and a recent move inside them (`career-1310`), found naturally or made on
// a copy by signing a free agent at his demand. The code of the tree that runs it plays and saves the career, so the run on main's
// code places a save main's game opens. One play serves every spec of a run: Playwright's single worker keeps the module, and so
// the promise.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import {
  WM39, WM91, ageOf, applyCommand, buildPackIndex, coachListView, createCareer, harnessAnswer, lastPlayed, lendClone, loansIn, managerNameView,
  managersOf, marketDay, nextStep, openNegotiation, passDeadline, pendingDecisions, saleKeepsSquad, todaysFriendly, worldDrawView,
  type AlmanacRecord, type ClubId, type Command, type EngineEvent, type Session, type TransferNews,
} from '../../packages/engine/src/index.ts'
import { envelopeText, saveMeta, type CareerStart } from '../src/persistence/envelope.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import { writeSave, type CareerPointer, type SnapshotRecord } from '../src/persistence/slots.ts'
import { benchOf, bidsOn, copyOf, settle } from './one-sale.ts'
import type { Saved } from './season-saves.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')
/** The seed that held when this was last run; another is found when a save is missing on it (the squad may be full on matchday 1, so
 *  the agreed purchase waits for a place). `window` and `returned` are built on copies, since a day whose notice lists both a sale and
 *  a purchase with fees, and a loan of the user's ended early, are rare. */
const KNOWN_SEED = 'e2e-3'
const MAX_SEEDS = 6
/** The kinds of item the notice lists (WM-113), loans and returns included. */
const LISTED = new Set<TransferNews['kind']>(['purchase', 'free-agent', 'upkeep', 'pre-agreement', 'pre-contract', 'loan', 'loan-return'])

/** One line of the notice: a move of the user's club in the cut (or, in `all`, the season). */
export type LineKind = 'sold' | 'signed' | 'agreed' | 'lent' | 'borrowed' | 'returned' | 'sent-back'
export interface Line {
  kind: LineKind   // agreed: pre-agreement or pre-contract; sold: the user's club is fromClubId; lent/borrowed/returned/sent-back: loans and returns
  item: TransferNews['kind']
  cloneId: number
  role: 'P' | 'D' | 'M' | 'F'   // role read from s.world.clones at the save
  out: boolean                  // the clone leaves the user's club
  club: number | null           // the other club: toClubId when out, else fromClubId (null: a free agent)
  feeK: number
  share?: number                // on a loan and a loan return, the borrower's share of his wage
  paidK?: number                // on a loan-return that ended early, what the borrower paid the owner
  season: number
  window: TransferNews['window']
  day: number
  joins: { window: 'summer' | 'winter'; season: number } | null
}

/** A save with the lines the notice lists at its point, and all the user's club's moves of the season. */
export interface MovesSave extends Saved { lines: Line[]; all: Line[] }
export interface ClubMoves { userClubId: number; quiet: Saved; agreed: MovesSave; window: MovesSave; cut: MovesSave; returned: MovesSave }

/** The season's transfer-news feed as the play saw it. */
interface Track { feed: TransferNews[] }

function record(events: readonly EngineEvent[], track: Track): void {
  for (const e of events) if (e.type === 'transfer-news') track.feed.push(e.item)
}

/** Applies `cmd`, recording each transfer-news item. */
function apply(s: Session, cmd: Command, track: Track): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
  record(r.events, track)
}

/** One command of the walk to the season's end: the harness answers a decision, today's friendly is played first. */
function advance(s: Session, track: Track): Command | null {
  const w = s.world
  const step = nextStep(s, 'season-end')
  if ('stop' in step && step.stop !== 'decision') {
    if ((w.phase.kind as string) === 'season-end') return null
    throw new Error(`stopped: ${step.stop}`)
  }
  if ('stop' in step && passDeadline(s)) return null
  const cmd = 'stop' in step ? harnessAnswer(s) : step
  if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply(s, { type: 'play-friendly' }, track)
  apply(s, cmd, track)
  return cmd
}

/** The user's club's listed kinds of the season in `items`. */
function userItems(s: Session, items: TransferNews[], user: ClubId): TransferNews[] {
  return items.filter((it) => it.season === s.world.season && LISTED.has(it.kind) && (it.fromClubId === user || it.toClubId === user))
}

/** The view's lines for `items`: the pre-agreement and pre-contract whose move is listed with them are left out, newest first. */
function linesOf(s: Session, items: TransferNews[], user: ClubId): Line[] {
  const moved = items.filter((it) => it.kind === 'purchase' || it.kind === 'free-agent')
  const kept = items.filter((it) =>
    !((it.kind === 'pre-agreement' || it.kind === 'pre-contract') &&
      moved.some((d) => d.cloneId === it.cloneId && d.toClubId === it.toClubId)))
    .filter((it) => Object.hasOwn(s.world.clones, it.cloneId))
  return kept.reverse().map((it) => {
    const c = s.world.clones[it.cloneId]
    const out = it.fromClubId === user
    const kind: LineKind = it.kind === 'loan' ? (out ? 'lent' : 'borrowed')
      : it.kind === 'loan-return' ? (out ? 'sent-back' : 'returned')
        : it.kind === 'pre-agreement' || it.kind === 'pre-contract' ? 'agreed' : out ? 'sold' : 'signed'
    return {
      kind,
      item: it.kind, cloneId: it.cloneId, role: c.role, out, club: out ? it.toClubId : it.fromClubId,
      feeK: it.feeK, ...(it.share !== undefined ? { share: it.share } : {}), ...(it.paidK !== undefined ? { paidK: it.paidK } : {}),
      season: it.season, window: it.window, day: it.day,
      joins: it.joins ? { window: it.joins.window, season: it.joins.season } : null,
    }
  })
}

/** The items the Home's notice lists at the phase: the engine's cut, read from the feed. */
function noticeItems(s: Session, track: Track, user: ClubId): TransferNews[] {
  const w = s.world, p = w.phase, all = userItems(s, track.feed, user)
  if ((p.kind === 'summer-window' || p.kind === 'winter-window') && p.day >= 2) {
    const window = p.kind === 'summer-window' ? 'summer' : 'winter'
    return all.filter((it) => it.window === window && (it.day === p.day - 1 || it.day === p.day))
  }
  if (p.kind === 'matchday' && p.next === 1) return all.filter((it) => it.window === 'summer' && it.day >= WM91.summer)
  if (p.kind === 'matchday' && p.next === WM91.winterAfterMatchday + 1) return all.filter((it) => it.window === 'winter' && it.day >= WM91.winter)
  const last = lastPlayed(w)
  return all.filter((it) => last === null || (it.window === 'season' && it.day >= last) || (it.window === 'winter' && last <= WM91.winterAfterMatchday))
}

/** The items of the notice: the cut's moves of the user's club, newest first. */
function listed(s: Session, track: Track, user: ClubId): Line[] {
  return linesOf(s, noticeItems(s, track, user), user)
}

/** All the user's club's moves of the season, newest first, as the Market's Completed switch lists them. */
function allLines(s: Session, feed: TransferNews[], user: ClubId): Line[] {
  return linesOf(s, userItems(s, feed, user), user)
}

/** Saves the career under `careerId` in the shared store of memory; returns the records the device's store takes. */
async function save(store: MemoryStore, s: Session, careerId: string, start: CareerStart, fingerprint: string): Promise<Saved> {
  const meta = saveMeta(s, new Date().toISOString())
  const saved = await writeSave(store, careerId, envelopeText(s, meta, start), { meta, fingerprint }, async () => {})
  if (!saved.saved) throw new Error(`the save failed: ${saved.reason}`)
  const snap = store.data.snapshots.get(saved.key) as SnapshotRecord
  return {
    careerId, snapshotKey: saved.key, snapshot: { ...snap, bytes: Buffer.from(snap.bytes).toString('base64') },
    pointer: store.data.careers.get(careerId) as CareerPointer, counters: [...store.data.counters],
  }
}

/**
 * Builds the window save on a copy of the quiet point through the game's own commands: for each bench clone of the user's club,
 * dearest first, lists him at half his market value, accepts the best AI club's bid for him, the same day buys the cheapest clone
 * an AI club lists at his value and accepts the seller's terms at the clone's ask, offers the dearest free agent his demand as soon
 * as the bid is accepted, and saves the first window day whose notice shows the sale and the purchase with their fees and the
 * free signing. Other replies are walked away from and the emergency fill signed.
 */
async function makeWindow(
  store: MemoryStore, s: Session, track: Track, start: CareerStart, fingerprint: string, user: ClubId,
): Promise<MovesSave | null> {
  for (const c of benchOf(s.world)) {
    const t = copyOf(s)
    const tt: Track = { feed: [...track.feed] }
    const setListed = applyCommand(t, { type: 'set-listed', cloneId: c.id, listed: true, askingK: Math.round(c.marketValueK * 0.5) } as Command)
    if (!setListed.ok) continue
    record(setListed.events, tt)
    let saleId: number | null = null, purchaseId: number | null = null, freeId: number | null = null
    const talk = (id: number | null) => (id === null ? undefined : t.world.market?.negotiations.find((n) => n.id === id))
    // the sale, the purchase, the free agent and, until a bid is accepted, every bid for the listed clone
    const keptTalk = (id: number): boolean => id === saleId || id === purchaseId || id === freeId || (saleId === null && talk(id)?.cloneId === c.id)
    /** Walks away from every reply still waiting for the user that is not the sale, the purchase or the free agent. */
    const walkOthers = (): void => {
      for (let i = 0; i < 50; i++) {
        const d = pendingDecisions(t).find((x) => x.kind === 'negotiation-reply' && !keptTalk(x.negotiationId))
        if (!d || d.kind !== 'negotiation-reply') return
        const r = applyCommand(t, { type: 'walk-away', negotiationId: d.negotiationId } as Command)
        if (!r.ok) return
        record(r.events, tt)
      }
    }
    while (t.world.phase.kind === 'summer-window' && t.world.phase.day < WM91.summer) {
      if (saleId === null) {
        const bid = bidsOn(t.world, c.id)[0]
        if (bid) {
          const r = applyCommand(t, { type: 'accept', negotiationId: bid.id } as Command)
          if (r.ok) {
            record(r.events, tt)
            saleId = bid.id
          }
        }
      }
      if (saleId !== null && purchaseId === null) {
        const w = t.world
        const day = marketDay(w, t.derived, false, managersOf(w, t.pack))
        const candidates = Object.values(w.clones)
          .filter((x) => x.clubId !== null && x.clubId !== user && x.joinedSeason !== w.season &&
            x.marketValueK <= w.clubs[user].finance.budgetK && saleKeepsSquad(w, x) && day.listed(x))
          .sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
        for (const x of candidates.slice(0, 8)) {
          const r = applyCommand(t, { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK } as Command)
          if (!r.ok) continue
          record(r.events, tt)
          purchaseId = t.world.market?.negotiations.at(-1)?.id ?? null
          break
        }
      }
      if (purchaseId !== null) {
        const p = t.world.market?.negotiations.find((n) => n.id === purchaseId)
        if (p && p.status === 'open' && p.stage === 'terms' && p.turn === 'buyer' && p.terms && p.terms.offerWageK == null) {
          const r = applyCommand(t, {
            type: 'counter', negotiationId: p.id, wageK: p.terms.askWageK, years: p.terms.offerYears ?? p.terms.demandYears,
          } as Command)
          if (r.ok) record(r.events, tt)
        }
      }
      // the free agent answers two window days after the offer (WM-97), so it goes out with the sale's acceptance
      if (saleId !== null && freeId === null) {
        const w = t.world
        const free = Object.values(w.clones)
          .filter((x) => x.clubId === null && ageOf(x, w.season) >= WM39.eligibleAge)
          .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
          .slice(0, 60)
        for (const x of free) {
          // the command needs a wage, so the probe opens the engine's negotiation with no offer to read the clone's demand
          const probe = copyOf(t)
          openNegotiation(probe, user, x.id, null)
          const terms = probe.world.market?.negotiations.at(-1)?.terms
          if (!terms) continue
          const r = applyCommand(t, { type: 'open-negotiation', cloneId: x.id, wageK: terms.demandWageK, years: terms.demandYears } as Command)
          if (!r.ok) continue
          record(r.events, tt)
          freeId = t.world.market?.negotiations.at(-1)?.id ?? null
          break
        }
      }
      for (let i = 0; i < 50; i++) {
        const d = pendingDecisions(t).find((x) =>
          (x.kind === 'negotiation-reply' && !keptTalk(x.negotiationId)) || x.kind === 'squad-short')
        if (!d) break
        const r = d.kind === 'negotiation-reply'
          ? applyCommand(t, { type: 'walk-away', negotiationId: d.negotiationId } as Command)
          : applyCommand(t, { type: 'auto-sign-emergency' } as Command)
        if (!r.ok) break
        record(r.events, tt)
      }
      if (pendingDecisions(t).length > 0) break
      if (todaysFriendly(t.world)) apply(t, { type: 'play-friendly' }, tt)
      apply(t, { type: 'advance-window-day' }, tt)
      const p = t.world.phase
      if (p.kind === 'summer-window' && p.day >= 2 && p.day < WM91.summer) {
        walkOthers()
        const lines = listed(t, tt, user)
        const sold = lines.some((l) => l.kind === 'sold' && l.cloneId === c.id && l.feeK > 0)
        const bought = lines.some((l) => l.kind === 'signed' && l.item === 'purchase' && l.cloneId === talk(purchaseId)?.cloneId && l.feeK > 0)
        const signedFree = lines.some((l) => l.kind === 'signed' && l.item === 'free-agent' && l.cloneId === talk(freeId)?.cloneId && l.club === null)
        if (sold && bought && signedFree && pendingDecisions(t).length === 0) {
          return { ...(await save(store, t, 'career-2480', start, fingerprint)), lines, all: allLines(t, tt.feed, user) }
        }
      }
      const nowSale = talk(saleId), nowPurchase = talk(purchaseId), nowFree = talk(freeId)
      if ((nowSale && nowSale.status !== 'open' && nowSale.status !== 'completed') ||
        (nowPurchase && nowPurchase.status !== 'open' && nowPurchase.status !== 'completed') ||
        (nowSale?.status === 'completed' && nowPurchase?.status === 'completed' && nowFree !== undefined && nowFree.status !== 'open')) break
    }
  }
  return null
}

/**
 * makes the agreed save on a copy of a matchday with no pending decisions: buys an AI-listed clone at his market value, accepts the
 * seller's fee (or counter) and the clone's wage at his ask, plays the matchday the pre-agreement is dated on, and saves the
 * matchday after it, whose notice lists the pre-agreement and, once it is played on a copy, lists nothing. A deal closed on a
 * matchday's Home is dated on that matchday (WM-113) and stays listed until the one after it is played.
 */
async function makeAgreed(
  store: MemoryStore, s: Session, track: Track, start: CareerStart, fingerprint: string, user: ClubId,
): Promise<MovesSave | null> {
  const w = s.world, p = w.phase
  if (p.kind !== 'matchday') return null
  const day = marketDay(w, s.derived, false, managersOf(w, s.pack))
  const listedClones = Object.values(w.clones)
    .filter((x) => x.clubId !== null && x.clubId !== user && x.joinedSeason !== w.season &&
      saleKeepsSquad(w, x) && day.listed(x))
    .sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
  const budget = w.clubs[user].finance.budgetK
  const affordable = listedClones.filter((x) => x.marketValueK <= budget)
  const candidates = (affordable.length ? affordable : listedClones).slice(0, 12)
  if (candidates.length === 0) return null
  const failures: string[] = []
  for (const c of candidates) {
    const t = copyOf(s), tt: Track = { feed: [...track.feed] }
    if (t.world.clubs[user].finance.budgetK < c.marketValueK) t.world.clubs[user].finance.budgetK = c.marketValueK + 5000
    const opened = applyCommand(t, { type: 'open-negotiation', cloneId: c.id, feeK: c.marketValueK } as Command)
    if (!opened.ok) { failures.push(`clone ${c.id}: open-negotiation ${opened.rejection.code}`); continue }
    record(opened.events, tt)
    const talkId = t.world.market?.negotiations.at(-1)?.id
    if (talkId === undefined) { failures.push(`clone ${c.id}: no talk opened`); continue }
    let why: string | null = null, matchdays = 0, done = false
    /** Answers the target's reply (accepting the fee counter, then the wage at the ask), walks away from other replies and signs the emergency fill. */
    const answer = (): string | null => {
      for (let i = 0; i < 100; i++) {
        const decisions = pendingDecisions(t)
        if (decisions.length === 0) return null
        const target = decisions.find((d) => d.kind === 'negotiation-reply' && d.negotiationId === talkId)
        if (target) {
          const n = t.world.market?.negotiations.find((x) => x.id === talkId)
          if (!n) return 'the target talk is gone'
          if (n.stage === 'fee') {
            if (n.turn !== 'buyer' || n.fee?.counterK == null) return `the fee is not ready (${n.turn}, ${n.fee?.counterK ?? 'none'})`
            const r = applyCommand(t, { type: 'accept', negotiationId: talkId } as Command)
            if (!r.ok) return `accept fee ${r.rejection.code}`
            record(r.events, tt)
            continue
          }
          if (n.turn !== 'buyer' || !n.terms) return `the terms are not ready (${n.turn})`
          const r = applyCommand(t, { type: 'accept', negotiationId: talkId } as Command)
          if (!r.ok) return `accept terms ${r.rejection.code}`
          record(r.events, tt)
          continue
        }
        const d = decisions[0]
        if (d.kind === 'negotiation-reply') {
          const r = applyCommand(t, { type: 'walk-away', negotiationId: d.negotiationId } as Command)
          if (!r.ok) return `walk-away ${r.rejection.code}`
          record(r.events, tt)
          continue
        }
        if (d.kind === 'squad-short') {
          const r = applyCommand(t, { type: 'auto-sign-emergency' } as Command)
          if (!r.ok) return `auto-sign-emergency ${r.rejection.code}`
          record(r.events, tt)
          continue
        }
        return `waiting ${d.kind}`
      }
      return 'the decisions did not settle'
    }
    for (let n = 0; n < 100 && why === null && !done; n++) {
      why = answer()
      if (why !== null) break
      const talk = t.world.market?.negotiations.find((x) => x.id === talkId)
      const dealt = userItems(t, tt.feed, user).find((it) => it.kind === 'pre-agreement' && it.cloneId === c.id)
      if (!talk && !dealt) { why = 'the target talk is gone'; break }
      if (talk?.status === 'completed' && !dealt) { why = 'the talk completed with no pre-agreement'; break }
      if (dealt && t.world.phase.kind === 'matchday' && dealt.day <= (lastPlayed(t.world) ?? 0)) { done = true; break }
      if (talk?.status === 'closed') { why = `the target talk ended ${talk.end}`; break }
      const phase = t.world.phase
      if (phase.kind === 'matchday') {
        if (matchdays >= 4) { why = 'over 4 matchdays'; break }
        try { apply(t, { type: 'play-matchday' } as Command, tt) } catch (e) { why = e instanceof Error ? e.message : String(e); break }
        matchdays++
      } else if (phase.kind === 'cup-day') {
        try { apply(t, { type: 'play-cup-day' } as Command, tt) } catch (e) { why = e instanceof Error ? e.message : String(e); break }
      } else { why = `phase ${phase.kind}`; break }
    }
    if (!done) { failures.push(`clone ${c.id}: ${why ?? 'the target did not complete'}`); continue }
    const phase = t.world.phase
    if (phase.kind !== 'matchday') { failures.push(`clone ${c.id}: the pre-agreement is in phase ${phase.kind}`); continue }
    if (pendingDecisions(t).length > 0) { failures.push(`clone ${c.id}: decisions wait at the pre-agreement`); continue }
    const lines = listed(t, tt, user)
    if (!lines.some((l) => l.kind === 'agreed' && l.cloneId === c.id)) {
      failures.push(`clone ${c.id}: the notice does not list the pre-agreement`)
      continue
    }
    const next = copyOf(t), tn: Track = { feed: [...tt.feed] }
    settle(next)
    if (pendingDecisions(next).length > 0) { failures.push(`clone ${c.id}: decisions wait before the next matchday`); continue }
    const r = applyCommand(next, { type: 'play-matchday' } as Command)
    if (!r.ok) { failures.push(`clone ${c.id}: next play-matchday ${r.rejection.code}`); continue }
    record(r.events, tn)
    if (listed(next, tn, user).length > 0) { failures.push(`clone ${c.id}: the notice is still there after the next matchday`); continue }
    return { ...(await save(store, t, 'career-2483', start, fingerprint)), lines, all: allLines(t, tt.feed, user) }
  }
  throw new Error(`no agreed save on matchday ${p.next}: ${failures.join('; ')}`)
}

/**
 * Makes the cut save on a copy: the first free agent whose signing at his demand on a window day from the second, with an
 * earlier same-window move of the user's club, leaves the notice showing the signing and the season's list holding more.
 */
async function addCutFreeAgent(
  store: MemoryStore, s: Session, track: Track, start: CareerStart, fingerprint: string, user: ClubId,
): Promise<MovesSave | null> {
  const w = s.world, p = w.phase, season = w.season
  if (p.kind !== 'summer-window' && p.kind !== 'winter-window') return null
  const day = p.day
  const free = Object.values(w.clones)
    .filter((c) => c.clubId === null && ageOf(c, season) >= WM39.eligibleAge)
    .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
    .slice(0, 60)
  for (const c of free) {
    const probe = copyOf(s)
    openNegotiation(probe, user, c.id, null)
    const terms = probe.world.market?.negotiations.at(-1)?.terms
    if (!terms) continue
    const { demandWageK: wageK, demandYears: years } = terms
    const t = copyOf(s)
    t.harness = { userAi: true }
    const tt: Track = { feed: [...track.feed] }
    const r = applyCommand(t, { type: 'open-negotiation', cloneId: c.id, wageK, years } as Command)
    if (!r.ok) continue
    record(r.events, tt)
    while (t.world.phase.kind === p.kind && t.world.phase.day === day) {
      if (!advance(t, tt)) break
    }
    const after = listed(t, tt, user)
    const all = allLines(t, tt.feed, user)
    const signed = after.find((l) => l.kind === 'signed' && l.item === 'free-agent' && l.cloneId === c.id && l.club === null)
    if (signed && after.length > 0 && all.length > after.length) {
      return { ...(await save(store, t, 'career-1310', start, fingerprint)), lines: after, all }
    }
  }
  return null
}

/**
 * Makes the returned save on a copy of winter-window day 1: the user's cheapest bench clone not yet lent this season is on loan at
 * an AI club that pays half his wage, the clubs with the largest budgets first; the day is played, and when the club, which neither
 * starts nor covers him, ends his loan (WM-270) the next window day is saved, whose notice lists his return.
 */
async function makeReturned(
  store: MemoryStore, s: Session, track: Track, start: CareerStart, fingerprint: string, user: ClubId,
): Promise<MovesSave | null> {
  const c = benchOf(s.world).filter((x) => !x.loan && x.lentSeason === undefined && x.joinedSeason !== s.world.season
    && ageOf(x, s.world.season) >= WM39.eligibleAge && saleKeepsSquad(s.world, x)).at(-1)
  if (!c) return null
  const borrowers = (Object.keys(s.world.clubs).map(Number) as ClubId[]).filter((k) => k !== user && loansIn(s.world, k).length === 0)
    .sort((a, b) => s.world.clubs[b].finance.budgetK - s.world.clubs[a].finance.budgetK || a - b)
  for (const k of borrowers.slice(0, 8)) {
    const lent = copyOf(s)
    lendClone(lent.world, lent.world.clones[c.id], k, 50)
    const t = copyOf(lent), tt: Track = { feed: [...track.feed] }
    t.harness = { userAi: true }
    const dayNow = () => (t.world.phase.kind === 'winter-window' ? t.world.phase.day : 0)
    while (dayNow() === 1 || (dayNow() === 2 && pendingDecisions(t).length > 0)) advance(t, tt)
    const lines = listed(t, tt, user)
    if (dayNow() !== 2 || !lines.some((l) => l.kind === 'returned' && l.cloneId === c.id)) continue
    return { ...(await save(store, t, 'career-3414', start, fingerprint)), lines, all: allLines(t, tt.feed, user) }
  }
  return null
}

async function play(seed: string): Promise<ClubMoves> {
  const runtime = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'build/runtime-pack.json.gz'))).toString('utf8')) as RuntimePack
  const clubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/almanac/clubs.json'), 'utf8')) as AlmanacClubs
  const pin = JSON.parse(fs.readFileSync(path.join(ROOT, 'game/official-almanac.json'), 'utf8')) as Record<string, string>
  const almanac: AlmanacRecord = {
    name: pin.name, repo: pin.repo, commit: pin.commit, fingerprint: pin.fingerprint, version: pin.version ?? null, description: pin.description ?? '',
  }
  const pack = buildPackIndex(runtime, pin.fingerprint)
  const coach = coachListView(pack, seed).coaches[0].coachId
  const firstName = managerNameView(pack, seed, coach, 0)!.firstName
  const draw = worldDrawView(pack, seed, [0, 0, 0, 0])
  const start: CareerStart = { seed, userClubId: draw.suggested, coach, firstName, league: 0, redraws: [0, 0, 0, 0] }
  const s = createCareer(pack, { seed, league: 0, userClubId: draw.suggested as ClubId, clubs, coach, firstName, redraws: [0, 0, 0, 0], almanac }) as Session
  s.harness = { userAi: true }   // WM-114: the user's club under the AI rule
  const user = s.world.userClubId!
  const store = new MemoryStore()
  const track: Track = { feed: [] }
  let quiet: Saved | null = null
  let agreed: MovesSave | null = null
  let windowSave: MovesSave | null = null
  let cutSave: MovesSave | null = null
  let returnedSave: MovesSave | null = null
  let fallback: MovesSave | null = null
  for (;;) {
    const w = s.world
    if (pendingDecisions(s).length === 0) {
      const lines = listed(s, track, user)
      const all = allLines(s, track.feed, user)
      if (!quiet && w.phase.kind === 'summer-window' && lines.length === 0) {
        quiet = await save(store, s, 'career-2486', start, pin.fingerprint)
        windowSave = await makeWindow(store, s, track, start, pin.fingerprint, user)
        if (!windowSave) throw new Error('no bench clone of the quiet point made the window save')
      }
      if (!returnedSave && w.phase.kind === 'winter-window' && w.phase.day === 1) {
        returnedSave = await makeReturned(store, s, track, start, pin.fingerprint, user)
        if (!returnedSave) throw new Error('no AI club ended the loan of a bench clone')
      }
      if (!agreed && w.phase.kind === 'matchday') {
        agreed = await makeAgreed(store, s, track, start, pin.fingerprint, user)
      }
      if (w.phase.kind === 'summer-window' || w.phase.kind === 'winter-window') {
        const p = w.phase
        const window = p.kind === 'summer-window' ? 'summer' : 'winter'
        if (!cutSave && p.day >= 2 && lines.length > 0 && all.some((l) => l.window === window && l.day < p.day - 1)) {
          cutSave = { ...(await save(store, s, 'career-1310', start, pin.fingerprint)), lines, all }
        }
        if (!cutSave && !fallback && p.day >= 2 && p.day < (p.kind === 'summer-window' ? WM91.summer : WM91.winter)
          && all.some((l) => l.window === window && l.day < p.day)) {
          fallback = await addCutFreeAgent(new MemoryStore(), s, track, start, pin.fingerprint, user)
        }
      }
    }
    if (quiet && agreed && windowSave && cutSave && returnedSave) break
    // every save's moment has passed once the winter window has closed
    if (w.phase.kind === 'season-end' || (w.phase.kind === 'matchday' && w.phase.next > WM91.winterAfterMatchday)) {
      if (quiet && agreed && windowSave && returnedSave && fallback) { cutSave ??= fallback; break }
      throw new Error('the winter window closed: quiet=' + !!quiet + ' agreed=' + !!agreed + ' window=' + !!windowSave + ' cut=' + !!cutSave + ' returned=' + !!returnedSave + ' fallback=' + !!fallback)
    }
    advance(s, track)
  }
  if (!quiet || !agreed || !windowSave || !cutSave || !returnedSave) throw new Error('the saves were not found')
  return { userClubId: user, quiet, agreed, window: windowSave, cut: cutSave, returned: returnedSave }
}

/** The five saves of the first seed that gives them all, KNOWN_SEED before the others. */
async function search(): Promise<ClubMoves> {
  const seeds = [KNOWN_SEED, ...Array.from({ length: MAX_SEEDS }, (_, i) => `e2e-${i + 1}`).filter((x) => x !== KNOWN_SEED)]
  const failures: string[] = []
  for (const seed of seeds) {
    try {
      const found = await play(seed)
      console.log(`the club's five market saves: ${seed}`)
      return found
    } catch (e) {
      failures.push(`${seed}: ${e instanceof Error ? e.message : String(e)}`)
      console.log(failures.at(-1))
    }
  }
  throw new Error(`no seed gives the five saves\n${failures.join('\n')}`)
}

let played: Promise<ClubMoves> | null = null
/** The career's five saves, played once a run. */
export const clubMoves = (): Promise<ClubMoves> => (played ??= search())

if (process.argv[1] === import.meta.filename) {
  void clubMoves().then((c) => console.log(JSON.stringify({ userClubId: c.userClubId, agreed: c.agreed.lines, window: c.window.lines, cut: c.cut.lines, all: c.cut.all, returned: c.returned.lines })))
}
