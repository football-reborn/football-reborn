// UI-449 and UI-450's reference: the user's matchday-1 match of the e2e career on a seed, followed as match-marks.spec.ts follows
// it, and what the line-ups' marks need of it: two goals or more, a scorer, a yellow card and a change (a clone off and one on).
// The career is the one the game's worker plays from the seed (one-sale.ts's e2eCareer: the first coach, his first name, the
// suggested club, the draft auto-completed); the window days are played as the e2e plays them: each reply walked away from and the
// emergency signing made (answerDecisions), the user's friendly played on its day (nextWindowDay), then Next window day. The match
// is played as the page plays it: each stop that waits answered with the sheet's first bench clone in the injured clone's place, or
// a man short. For UI-969 a stop can also be answered by playing every injured clone short, as name-keys-match.spec.ts does. Run
// with Node to print a seed's match: node game/e2e/marks-ref.ts <seed>
import {
  applyCommand, runQuery, type CloneId, type ClubListView, type Command, type MatchMinuteView, type Session,
} from '../../packages/engine/src/index.ts'

import { nextMinute } from '../src/components/match/clock.ts'
import { PitchFeed, matchHead, type ClubNames, type PageMatch, type PageRow } from '../src/components/match/record.ts'
import { createCommentary } from '../src/i18n/commentary.ts'
import { e2eCareer, settle } from './one-sale.ts'

/** The match's goals, and the kinds of mark its clones take: goal, yellow, off, on and the rest. */
export interface MarksMatch { goals: number; kinds: string[] }

const apply = (s: Session, cmd: Command) => { const r = applyCommand(s, cmd); if (!r.ok) throw new Error(`${cmd.type}: ${r.rejection.code}`); return r.events }

/** The kinds of mark the page's record gives the match's clones (match-marks.spec.ts's RECORD), and its goals. */
function marksOf(rows: PageRow[]): MarksMatch {
  const kinds = new Set<string>()
  let goals = 0
  for (const r of rows) {
    for (const a of r.acts) if (a.k === 'goal' || a.k === 'own-goal') { goals++; if (a.k === 'goal' && (a.sh || a.a)) kinds.add('goal') }
    for (const e of r.ev) {
      if (e.k === 'yellow' || e.k === 'second-yellow' || e.k === 'red' || e.k === 'injury') { if (e.a) kinds.add(e.k as string) }
      else if (e.k === 'short' && e.a && !e.b) kinds.add('off') // a side down to ten, the engine names the clone going off in a
      else if (e.k === 'sub' || e.k === 'injury-sub' || e.k === 'short') { if (e.b) kinds.add('off'); if (e.a) kinds.add('on') }
    }
  }
  return { goals, kinds: [...kinds].sort() }
}

/** The e2e career's followed match of matchday `md` on `seed`, played to its end as match-marks.spec.ts plays it: the session, the
 *  page's rows and the last view. The matchdays before `md` are played with Result, as own-stops.spec.ts plays them. With `answer`
 *  'short', each stop that waits is answered as name-keys-match.spec.ts answers it: every injured clone played short. */
function followed(seed: string, md = 1, answer: 'bench' | 'short' = 'bench'): { s: Session; rows: PageRow[]; v: MatchMinuteView } {
  const { s } = e2eCareer(seed)
  // the cup day after a matchday of a cup week is played on, the bids settled before it
  const playCupDay = () => { if (s.world.phase.kind === 'cup-day') { settle(s); apply(s, { type: 'play-cup-day' } as Command) } }
  for (let d = 1; ; d++) {
    while (s.world.phase.kind === 'summer-window') {
      settle(s)
      applyCommand(s, { type: 'play-friendly' } as Command)   // refused off a friendly day, with no change
      settle(s)
      apply(s, { type: 'advance-window-day' } as Command)
    }
    settle(s)
    if (d === md) break
    apply(s, { type: 'play-matchday' } as Command)
    playCupDay()
  }
  apply(s, { type: 'open-match' } as Command)
  const feed = new PitchFeed(createCommentary(seed))
  let v = runQuery(s, { type: 'match-state', from: 0 }) as MatchMinuteView
  feed.add(v)
  for (;;) {
    if (v.stop?.waits) {
      if (answer === 'short') {
        for (const c of v.stop.clones.filter((x) => x.place === 'injured')) {
          apply(s, { type: 'substitute', outId: c.cloneId as CloneId, inId: null } as Command)
        }
      } else {
        const bench = v.stop.substitutionsLeft > 0 ? v.stop.clones.find((c) => c.place === 'bench') : undefined
        const out = v.stop.clones.find((c) => c.place === 'injured')?.cloneId ?? v.stop.cloneId!
        apply(s, { type: 'substitute', outId: out as CloneId, inId: (bench?.cloneId ?? null) as CloneId | null } as Command)
      }
      v = runQuery(s, { type: 'match-state', from: v.next }) as MatchMinuteView
      feed.add(v)
    }
    const ended = apply(s, { type: 'advance-match', toMinute: nextMinute(v) } as Command).some((e) => e.type === 'match-ended')
    v = runQuery(s, { type: 'match-state', from: v.next, ended }) as MatchMinuteView   // the match that last ended, once it has
    feed.add(v, ended)
    if (ended) return { s, rows: feed.rows, v }
  }
}

/** The e2e career's matchday-1 match on `seed`, followed to its end as match-marks.spec.ts follows it. */
export const marksMatch = (seed: string): MarksMatch => marksOf(followed(seed).rows)

/** UI-969's reference: matchday 1 followed as name-keys-match.spec.ts follows it, each stop resumed and an injured clone played short,
 *  has a goal by a clone. */
export const scorerMatch = (seed: string): boolean => marksOf(followed(seed, 1, 'short').rows).kinds.includes('goal')

/** UI-473: the followed match of matchday `md` on `seed` as the game sends it to the match page: its head, every row and the last
 *  sheet. */
export function pageMatch(seed: string, md = 1): PageMatch {
  const { s, rows, v } = followed(seed, md), list = runQuery(s, { type: 'clubs' }) as ClubListView
  const names = (id: number): ClubNames => {
    const c = list.clubs.find((x) => x.clubId === id)!
    return { name: c.name, shortName: c.shortName, realName: c.realName, primaryColour: c.primaryColour, secondaryColour: c.secondaryColour }
  }
  return { ...matchHead(v, [names(v.homeId), names(v.awayId)], '', s.world.season), rows }
}

/** Whether the match gives every mark UI-449 and UI-450 read. */
export const holdsMarks = (m: MarksMatch): boolean => m.goals >= 2 && ['goal', 'yellow', 'off', 'on'].every((k) => m.kinds.includes(k))

// ── UI-473: the followed matches and their short injuries ──
/** The followed matches UI-473 reads, by seed and matchday. */
export const RULE_MATCHES: readonly (readonly [string, number])[] = [['e2e-1', 1], ['e2e-2', 1], ['e2e-3', 1], ['e2e-1', 6], ['e2e-6', 1]]
/** The seed that held when this was last run; another is found when it no longer does. */
export const KNOWN_OPEN_SEED = 'e2e-45'
export interface Shorts { filled: number; open: number }
/** The `short` events of `match`: how many were filled at a later stop (the clone named again as the one a change takes off) and how many never. */
export function shorts(match: PageMatch): Shorts {
  const evs = match.rows.flatMap((r) => r.ev) as { k: string; a?: number[] | null; b?: number[] | null }[]
  const same = (p?: number[] | null, q?: number[] | null) => !!p && !!q && p[0] === q[0] && p[1] === q[1]
  let filled = 0, open = 0
  evs.forEach((e, i) => { if (e.k === 'short') { if (evs.slice(i + 1).some((x) => (x.k === 'sub' || x.k === 'injury-sub') && same(x.b, e.a))) filled++; else open++ } })
  return { filled, open }
}
export interface MarksCheckMatch { seed: string; md: number; match: PageMatch; sh: Shorts }
export interface MarksPlan { matches: MarksCheckMatch[]; extra: MarksCheckMatch[]; seen: Shorts; openFrom: string | null; filledFrom: string | null; extraMs: number }

/** UI-473's matches: RULE_MATCHES, then matchday 1 of `known` and e2e-4…e2e-<max> until both a filled and an open short are seen. */
export function marksPlan(known = KNOWN_OPEN_SEED, max = 60): MarksPlan {
  const matches: MarksCheckMatch[] = [], extra: MarksCheckMatch[] = [], seen = { filled: 0, open: 0 }
  let openFrom: string | null = null, filledFrom: string | null = null, extraMs = 0
  const add = (seed: string, md: number, list: MarksCheckMatch[]) => {
    const match = pageMatch(seed, md), sh = shorts(match)
    if (openFrom === null && sh.open > 0) openFrom = `${seed} matchday ${md}`
    if (filledFrom === null && sh.filled > 0) filledFrom = `${seed} matchday ${md}`
    seen.filled += sh.filled; seen.open += sh.open
    list.push({ seed, md, match, sh })
  }
  for (const [seed, md] of RULE_MATCHES) add(seed, md, matches)
  if (seen.filled === 0 || seen.open === 0) {
    const started = Date.now()
    const tried = new Set<string>()
    const consider = (seed: string) => {
      if (!seed || tried.has(seed)) return
      tried.add(seed)
      add(seed, 1, extra)
    }
    if (known) consider(known)
    for (let n = 4; n <= max && (seen.filled === 0 || seen.open === 0); n++) consider(`e2e-${n}`)
    matches.push(...extra)
    extraMs = Date.now() - started
  }
  return { matches, extra, seen, openFrom, filledFrom, extraMs }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const m = marksMatch(process.argv[2] ?? 'e2e-1')
  console.log(JSON.stringify({ ...m, holds: holdsMarks(m) }))
}
