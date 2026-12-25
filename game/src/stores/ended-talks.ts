// the user's own talks (as buyer, renewals included) that the other side or the engine ended without a deal, newest first, kept on
// the device under `fr-ended-talks:<careerId>` so Home's panel and Market's Ended earlier hold them across days, a Simulate and a
// reload until the user closes them. A malformed value or a storage that refuses reads as empty; a null careerId is memory only.
import { create } from 'zustand'

import { engine } from '../app/engine.ts'
import type { EventView, NegotiationView } from '../worker/protocol.ts'
import { deviceStorage } from './last-almanac.ts'

export interface EndedTalk { season: number; talk: NegotiationView }

export const ENDED_TALKS_PREFIX = 'fr-ended-talks:'
export const ENDED_TALKS_MAX = 100

/** the device key of one career's ended talks. */
export const endedTalksKey = (careerId: string): string => `${ENDED_TALKS_PREFIX}${careerId}`

/** a talk's identity for the dedupe: its season, opened day, negotiation and clone. */
export const endedTalkKey = (season: number, talk: Pick<NegotiationView, 'openedDay' | 'negotiationId' | 'cloneId'>): string =>
  `${season}:${talk.openedDay}:${talk.negotiationId}:${talk.cloneId}`

const isTalk = (v: unknown): v is NegotiationView =>
  typeof v === 'object' && v !== null && typeof (v as { cloneId?: unknown }).cloneId === 'number'

const isEndedTalk = (v: unknown): v is EndedTalk => {
  if (typeof v !== 'object' || v === null) return false
  const x = v as { season?: unknown; talk?: unknown }
  return typeof x.season === 'number' && isTalk(x.talk)
}

/** one career's kept ended talks; a storage that refuses, holds no JSON or holds a malformed list gives none. */
export function readEndedTalks(storage: Pick<Storage, 'getItem'> | undefined, careerId: string): EndedTalk[] {
  try {
    const raw = storage?.getItem(endedTalksKey(careerId))
    if (raw == null) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed) || !parsed.every(isEndedTalk)) return []
    return parsed.slice(0, ENDED_TALKS_MAX)
  } catch {
    return []
  }
}

/** keeps one career's ended talks; a storage that refuses keeps nothing. */
export function writeEndedTalks(storage: Pick<Storage, 'setItem'> | undefined, careerId: string, talks: readonly EndedTalk[]): void {
  try {
    storage?.setItem(endedTalksKey(careerId), JSON.stringify(talks))
  } catch { /* storage refused */ }
}

/** drops one career's ended talks; a storage that refuses drops nothing. */
export function removeEndedTalks(storage: Pick<Storage, 'removeItem'> | undefined, careerId: string): void {
  try {
    storage?.removeItem(endedTalksKey(careerId))
  } catch { /* storage refused */ }
}

/** drops one career's key from the device (a removed career, or a draft's Restart). */
export function forgetEndedTalks(careerId: string): void {
  removeEndedTalks(deviceStorage(), careerId)
}

/**
 * `existing` (newest first) with the talks `events` closed without a deal for the user as buyer, later events first, no duplicate
 * by season, opened day, negotiation and clone, at most ENDED_TALKS_MAX kept. Walked-away ends, completions and sales are left out.
 */
export function addEndedTalks(existing: EndedTalk[], events: readonly EventView[], season: number): EndedTalk[] {
  const seen = new Set(existing.map((x) => endedTalkKey(x.season, x.talk)))
  const add: EndedTalk[] = []
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!
    if (e.type !== 'negotiation-updated' || e.status !== 'closed' || !e.talk) continue
    const talk = e.talk
    if (talk.status !== 'closed' || talk.side !== 'buyer' || talk.end === null || talk.end === 'walked-away') continue
    const key = endedTalkKey(season, talk)
    if (seen.has(key)) continue
    seen.add(key)
    add.push({ season, talk })
  }
  if (!add.length) return existing
  return [...add, ...existing].slice(0, ENDED_TALKS_MAX)
}

interface EndedTalks {
  careerId: string | null
  talks: EndedTalk[]
  /** Sets the career and reads its kept list from the device, or empty when there is none. */
  open(careerId: string | null): void
  /** Adds the talks a command's events ended, at `season`, newest first. */
  play(events: readonly EventView[], season: number): void
  /** Empties the list and removes its device key. */
  close(): void
}

export const useEndedTalks = create<EndedTalks>((set, get) => ({
  careerId: null,
  talks: [],
  open(careerId) {
    set({ careerId, talks: careerId === null ? [] : readEndedTalks(deviceStorage(), careerId) })
  },
  play(events, season) {
    const current = get().talks
    const next = addEndedTalks(current, events, season)
    if (next === current) return
    set({ talks: next })
    const careerId = get().careerId
    if (careerId !== null) writeEndedTalks(deviceStorage(), careerId, next)
  },
  close() {
    const careerId = get().careerId
    set({ talks: [] })
    if (careerId !== null) removeEndedTalks(deviceStorage(), careerId)
  },
}))

let listening = false

/** Simulate-to pushes each event of its steps (host.ts): a talk it ends for the user is added too. `season` is read lazily, since
 *  career.ts imports this store. Registered once. */
export function listenEndedTalks(season: () => number): void {
  if (listening) return
  listening = true
  engine().onPush((p) => { if (p.push === 'event') useEndedTalks.getState().play([p.event], season()) })
}
