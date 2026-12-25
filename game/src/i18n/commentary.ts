// The line of a minute of the followed match (runtime-design §9.8 "Text", docs/match-chronicles.md): the worker sends the typed
// events of each minute, and this file picks the line from the catalogue by kind and context (the opener, an equaliser, a late
// winner, the line of the pitch a quiet minute is played in). Each key's lines are shuffled into a queue from the match's seed and
// run through before one repeats; a line that names a clone or keeper the event does not carry is passed over for the next.
// `told` also gives what the animated pitch reads from a line (docs/mockups/chronicle/build.mjs did the same for the samples by
// matching the text): the event the line tells, the key and variant of its line, the clones it names, and the sentence opening a half.
import type { MatchEventView } from '../worker/protocol.ts'
import { COMMENTARY_EN } from './commentary.en.ts'
import { getTexts } from './lang.ts'
import { formatDecimal } from './t.ts'

export type Catalogue = Record<string, readonly string[]>
export interface CommentaryCtx {
  /** The two clubs' names, home then away. */
  teams: [string, string]
  /** A clone's name as the chronicle writes it (first, or first-code when two clones of the match share a first name, §10.4). */
  name(cloneId: number | null): string | null
}

const GKZ = 15
/** The variants of the FW line's quiet keys told as a dribble past the clone named, as `ANIM` of record.ts draws them; none of them is told for a keep whose move goes back. */
export const DRIBBLE_LINES: Readonly<Record<string, readonly number[]>> = { 'quiet.box': [3], 'quiet.flank': [2, 7] }
/** WM-151: a zone's line, 1 (defence) to 5 (attack) in its side's frame, 0 for the goalkeeper; and its lane, 0 left to 2 right. */
export const zoneLine = (z: number): number => (z === GKZ ? 0 : Math.floor(z / 3) + 1)
export const zoneLane = (z: number): number => (z === GKZ ? 1 : z % 3)
const sideIndex = (s: 'home' | 'away' | null | undefined): 0 | 1 => (s === 'away' ? 1 : 0)
/** The events the chain records twice, as the end of an action and as an event with its clones: the event is the one told. */
const TOLD_AS_EVENT: ReadonlySet<string> = new Set(['foul', 'offside', 'throw-in', 'corner', 'goal-kick'])
const QUIET_KINDS: ReadonlySet<string> = new Set(['keep', 'lost', 'distribute', 'recycled', 'cleared'])
const SHOTS: ReadonlySet<string> = new Set(['save', 'wide', 'blocked'])
/** the events by which a clone leaves the pitch other than by a change, ending a change called for him. */
const LEFT: ReadonlySet<string> = new Set(['injury', 'red', 'second-yellow', 'injury-sub', 'short'])
/** the Polish few form, a whole number ending 2 to 4 but not 12 to 14. */
const isFew = (n: number): boolean => Number.isInteger(n) && Math.abs(n) % 10 >= 2 && Math.abs(n) % 10 <= 4 && !(Math.abs(n) % 100 >= 12 && Math.abs(n) % 100 <= 14)

/** A small seeded generator (mulberry32 over a string hash), so a match's lines are the same on every device. */
function rngOf(seed: string): () => number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** a minute's line with what the pitch reads from it. */
export interface ToldLine {
  text: string
  /** The sentence that opens a half (the kick-off at 1', the restart at 46', 91', 106'), which the text starts with; null otherwise. */
  ko: string | null
  /** The event the line tells (the first goal, shot or save, else the quiet minute's ball), its line's key and variant, and the clones the
   *  line names as {name} and {other}; null when the line tells none. */
  focus: MatchEventView | null
  key: string | null
  variant: number
  name: number | null
  other: number | null
}

export interface Commentary {
  /** The line of one minute (or added minute) from its events, in order; '' for a minute with nothing to tell. */
  line(events: readonly MatchEventView[], ctx: CommentaryCtx): string
  /** the same line, with what the pitch reads from it. */
  told(events: readonly MatchEventView[], ctx: CommentaryCtx): ToldLine
  /** A line of its own: half-time, full-time and the ends of normal and extra time. */
  say(key: string, ctx: CommentaryCtx, vars?: Record<string, string>): string
}

export function createCommentary(seed: string, catalogue?: Catalogue): Commentary {
  // the default catalogue is the language in force's at call time, a key it lacks falling back to English
  const base = catalogue ?? getTexts().commentary
  const cat: Catalogue = catalogue ?? { ...COMMENTARY_EN }
  if (!catalogue) for (const [k, v] of Object.entries(base)) if (v.length) cat[k] = v
  const rnd = rngOf(seed), queues = new Map<string, string[]>(), said = new Map<string, string>()
  /** The last line picked (its key, its variant, its text before the names) and the clones its call named. */
  let last = { key: '', variant: -1, raw: '' }, ids: { name: number | null; other: number | null } = { name: null, other: null }
  /** The next line of `key` whose placeholders `vars` all fill; the queue refills, shuffled, once it runs out. */
  const pick = (key: string, vars: Record<string, string | null>, avoid: readonly number[] = []): string => {
    const lines = cat[key]
    if (!lines?.length) throw new Error(`commentary: no line for ${key}`)
    const fits = (l: string) => !avoid.includes(lines.indexOf(l)) && [...l.matchAll(/\{(\w+)\}/g)].every(([, k]) => vars[k] !== null && vars[k] !== undefined)
    let q = queues.get(key)
    if (!q?.length || !q.some(fits)) {
      q = [...lines]
      for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [q[i], q[j]] = [q[j], q[i]] }
      if (q.length > 1 && q[0] === said.get(key)) q.push(q.shift()!)   // no line follows itself across a refill
      queues.set(key, q)
    }
    const i = q.findIndex(fits)
    const text = i >= 0 ? q.splice(i, 1)[0] : lines.find(fits) ?? lines[0]
    said.set(key, text)
    last = { key, variant: lines.indexOf(text), raw: text }
    return text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '')
  }
  const varsOf = (ctx: CommentaryCtx, side: 0 | 1, zone: number, name: number | null, other: number | null, gk: number | null = null) => (ids = { name, other }, {
    team: ctx.teams[side], opp: ctx.teams[1 - side], name: ctx.name(name), other: ctx.name(other), gk: ctx.name(gk),
    lane: cat.lane[zoneLane(zone)], from: cat.from[zoneLane(zone)], n: null as string | null, score: null as string | null,
  })
  const say = (key: string, e: MatchEventView, ctx: CommentaryCtx, name = e.cloneId, other = e.otherId, gk: number | null = null) =>
    pick(key, varsOf(ctx, sideIndex(e.side), e.zone, name, other, gk))

  const goalKey = (e: MatchEventView): string => {
    const s = sideIndex(e.side), us = e.score[s], them = e.score[1 - s], before = us - 1 - them
    if (us + them === 1) return 'goal.opener'
    if (before === 0) return (e.minute >= 80 && e.minute <= 90) || e.minute >= 113 ? 'goal.late' : 'goal.lead'
    if (us === them) return 'goal.equaliser'
    return us > them ? 'goal.more' : 'goal.pullback'
  }
  const shotContext = (e: MatchEventView): string =>
    e.shot === 'header' || e.shot === 'corner' ? 'header' : e.shot === 'free-kick' || e.shot === 'penalty' ? e.shot
      : e.shot === 'long' || zoneLine(e.zone) < 5 ? 'far' : 'near'
  const shotKey = (e: MatchEventView): string => {
    const c = shotContext(e)
    // a shot that wins a corner is told as deflected, never as wide, over or no danger
    if (e.kind === 'wide' && e.restart === 'corner') {
      if (e.woodwork) return 'woodwork.corner'
      if (c === 'penalty' && e.keeperId === null) return 'deflected.near'
      return `deflected.${c}`
    }
    const kind = e.kind === 'wide' && e.woodwork ? 'woodwork' : e.kind
    if (kind === 'blocked') return 'blocked.free-kick'
    if (kind === 'save' && c === 'penalty' && !cat['save.penalty']) return 'save.near'
    return `${kind}.${c}`
  }
  // a rounded shot that wins a corner is told as deflected
  const roundedKey = (e: MatchEventView, rounded: string | null): string =>
    e.kind === 'wide' && e.restart === 'corner' && !e.woodwork && rounded === 'shot' ? 'rounded.deflected' : `rounded.${rounded}`
  /** A quiet minute: where the ball was played, and who won it when it changed hands. */
  const quiet = (e: MatchEventView, ctx: CommentaryCtx): string => {
    if (e.kind === 'distribute') return say('distribute', e, ctx)
    if (e.kind === 'recycled' || e.kind === 'cleared') return say(e.kind, e, ctx, e.takerId ?? e.cloneId, null)
    if (e.kind === 'lost') {
      const side = sideIndex(e.toSide), zone = e.toZone ?? e.zone
      if (e.otherId === null) return pick('lost.loose', varsOf(ctx, side, zone, null, null))
      const l = zoneLine(zone), key = zone === GKZ ? 'lost.keeper' : l <= 2 ? 'lost.back' : l === 3 ? 'lost.mid' : 'lost.front'
      return pick(key, varsOf(ctx, side, zone, e.otherId, e.cloneId))
    }
    const l = zoneLine(e.zone), lane = zoneLane(e.zone)
    const key = e.zone === GKZ ? 'quiet.keeper' : l <= 2 ? 'quiet.back' : l === 3 ? 'quiet.mid' : l === 4 ? 'quiet.front' : lane === 1 ? 'quiet.box' : 'quiet.flank'
    // a forward whose move goes back is not told beating his man
    if ((key === 'quiet.box' || key === 'quiet.flank') && e.kind === 'keep' && e.toZone !== null && zoneLine(e.toZone) < l)
      return pick(key, varsOf(ctx, sideIndex(e.side), e.zone, e.cloneId, e.otherId), DRIBBLE_LINES[key])
    return say(key, e, ctx)
  }

  function tell(events: readonly MatchEventView[], ctx: CommentaryCtx): ToldLine {
      const out: ToldLine = { text: '', ko: null, focus: null, key: null, variant: -1, name: null, other: null }
      /** The line just picked tells the focus event: keep its key, variant and the clones it names. */
      const mark = (e: MatchEventView) => {
        if (out.focus) return
        out.focus = e; out.key = last.key; out.variant = last.variant
        out.name = last.raw.includes('{name}') ? ids.name : null; out.other = last.raw.includes('{other}') ? ids.other : null
      }
      const es = events.filter((e) => !(e.act && TOLD_AS_EVENT.has(e.kind)))
      // the engine reports a corner while the action is played and the shot that won it at its end; the line tells the shot first
      for (let n = 1; n < es.length; n++) {
        const shot = es[n], won = es[n - 1]
        if (shot.act && shot.restart === 'corner' && SHOTS.has(shot.kind) && !won.act && won.kind === 'corner' && won.side === shot.side) { es[n - 1] = shot; es[n] = won }
      }
      // a rounded end whose action kind is told as an event (foul, corner, throw-in, goal-kick) replaces that event's line.
      const roundedOf = new Map<MatchEventView, MatchEventView>()
      for (const e of events) {
        if (!(e.act && e.oneOnOne === 'round' && e.rounded && TOLD_AS_EVENT.has(e.kind))) continue
        for (let j = events.indexOf(e) - 1; j >= 0; j--) {
          const x = events[j]
          if (x.minute !== e.minute || x.plus !== e.plus) break
          if (!x.act && x.kind === e.kind) { roundedOf.set(x, e); break }
        }
      }
      // a foul by the side with the ball (WM-168) follows an act foul of its own side, and is told as the ball lost then the foul
      const byBall = (e: MatchEventView): boolean => {
        const a = events.slice(0, events.indexOf(e)).findLast((x) => x.act)
        return a?.kind === 'foul' && a.side === e.side
      }
      const parts: string[] = [], board: string[] = []
      const first = es[0]
      let opener: string | null = null
      if (first && first.minute === 1 && first.plus === 0 && !events.some((e) => e.kind === 'second-half')) parts.push(opener = pick('kick-off', varsOf(ctx, 0, 7, null, null)))
      const big = es.some((e) => e.kind === 'goal' || e.kind === 'own-goal' || SHOTS.has(e.kind))
      const carded = (n: number) => es.slice(n + 1).some((x) => (x.kind === 'yellow' || x.kind === 'second-yellow' || x.kind === 'red') && x.cloneId === es[n].cloneId)
      // a foul near the fouler's own area (his line 1), or one whose free kick is shot at goal in the same minute
      const danger = (n: number) => zoneLine(es[n].zone) === 1 || es.slice(n + 1).some((x) => x.act && x.setPiece === 'free-kick' && x.shot === 'free-kick')
      const plain = es.map((e, n) => (e.kind === 'foul' && !e.penalty && !danger(n) && !carded(n) ? n : -1)).filter((n) => n >= 0)
      const scored = es.some((e) => e.kind === 'goal' || e.kind === 'own-goal')
      for (const [n, e] of es.entries()) {
        const k = e.kind
        const ra = roundedOf.get(e)
        if (ra) {
          parts.push(say(roundedKey(ra, ra.rounded), ra, ctx, ra.shooterId ?? ra.cloneId, ra.otherId, ra.keeperId)); mark(ra)
        } else if (e.act && e.rounded && e.kind !== 'goal' && e.kind !== 'own-goal') {
          parts.push(say(roundedKey(e, e.rounded), e, ctx, e.shooterId ?? e.cloneId, e.otherId, e.keeperId)); mark(e)
        } else if (e.act && e.mistake) { parts.push(say(`mistake.${e.mistake}`, e, ctx)); if (!big) mark(e) }   // WM-247: a move played as a mistake is always told
        else if (k === 'counter') parts.push(say('counter', e, ctx, e.cloneId, null))
        else if (k === 'second-half' || k === 'extra-time' || k === 'extra-second') { const o = pick(k, varsOf(ctx, 0, 7, null, null)); if (!parts.length) opener = o; parts.push(o) }
        else if (k === 'foul') {
          if (e.penalty) parts.push(say(byBall(e) ? 'foul.lost.penalty' : 'foul.penalty', e, ctx))
          else if (danger(n)) parts.push(say(byBall(e) ? 'foul.lost.danger' : 'foul.danger', e, ctx))
          else if (carded(n) || (!big && n === plain[plain.length - 1] && !es.some((_, j) => es[j].kind === 'foul' && carded(j)))) parts.push(say(byBall(e) ? 'foul.lost' : 'foul', e, ctx))
        } else if (k === 'yellow' || k === 'second-yellow' || k === 'red') parts.push(say(k, e, ctx))
        else if (k === 'corner') { if (!es.slice(n + 1).some((x) => x.kind === 'corner' && !x.act)) parts.push(say('corner', e, ctx)) }   // the minute's last corner
        else if (k === 'throw-in' || k === 'goal-kick') continue   // told only on a quiet minute, below
        else if (k === 'offside') { if (!big) parts.push(say('offside', e, ctx)) }
        else if (k === 'error') { if (scored) parts.push(say('error', e, ctx)) }
        else if (k === 'goal') {
          const shooter = e.shooterId ?? e.cloneId, gk = e.keeperId
          const how = e.oneOnOne
            ? ` ${say(e.oneOnOne === 'round' ? 'how.rounded' : 'how.one-on-one', e, ctx, shooter, null, gk)}`
            : e.shot === 'penalty' || e.shot === 'free-kick' || e.shot === 'header' || e.shot === 'long' ? ` ${say(`how.${e.shot}`, e, ctx, shooter, null, gk)}` : ''
          const assist = e.makerId !== null && e.makerId !== shooter
            ? ` ${say(e.shot === 'header' || e.shot === 'cross' || e.shot === 'corner' ? 'assist.cross' : 'assist', e, ctx, shooter, e.makerId)}` : ''
          const head = say(goalKey(e), e, ctx, shooter, null); mark(e)
          // no score in brackets after a goal, which the chronicle's head shows
          parts.push(`${head}${how}${assist}`)
        } else if (k === 'own-goal') {
          const head = e.ownBy !== null
            ? say(e.shot === 'header' || e.shot === 'cross' || e.shot === 'corner' ? 'own-goal.cross' : 'own-goal.pass', e, ctx, e.makerId ?? e.cloneId, e.ownBy)
            : say('own-goal', e, ctx, e.shooterId ?? e.cloneId, null)
          mark(e); parts.push(head)
        }
        else if (SHOTS.has(k)) {
          const kind = k === 'wide' && e.woodwork ? 'woodwork' : k
          const oo = e.oneOnOne === 'shot' && ['save', 'wide', 'blocked', 'woodwork'].includes(kind)
          // a shot that wins a corner is told as deflected, one on one keeping its woodwork line; {gk} is filled from keeperId
          const deflected = k === 'wide' && e.restart === 'corner' && !e.woodwork
          const key = oo ? `one-on-one.${deflected ? 'deflected' : kind}`
            : deflected && e.rounded === 'shot' ? 'rounded.deflected' : shotKey(e)
          const gk = k === 'save' ? (e.keeperId ?? e.makerId) : e.keeperId
          parts.push(say(key, e, ctx, e.shooterId ?? e.cloneId, null, gk)); mark(e)
        } else if (k === 'injury') parts.push(say('injury', e, ctx))
        // the side in possession puts the ball out for an injured clone; he comes off with no one in his place when the side has
        // no change left, or while the user's choice waits
        else if (k === 'put-out') parts.push(say(es.some((x) => x.kind === 'short' && x.cloneId === e.cloneId) ? 'put-out.short' : 'put-out', e, ctx))
        else if (k === 'sub' || k === 'injury-sub' || k === 'in-goal') parts.push(say(k, e, ctx))   // WM-256: in-goal
        // a change never made is told at full time; one an injury or a red card ended is told by that event
        else if (k === 'lapsed') { if (!es.some((x) => x.side === e.side && LEFT.has(x.kind))) parts.push(say('lapsed', e, ctx, e.otherId, null)) }
        else if (k === 'short') {   // the user's injured clone waits for the stop's choice: the stop's line tells it
          if (!es.some((x) => (x.kind === 'stop' || x.kind === 'injury-sub') && (x.cloneId === e.cloneId || x.otherId === e.cloneId))) parts.push(say('short', e, ctx))
        }
        else if (k === 'stop') {
          const key = e.stop === 'injury' ? 'stop' : e.stop === 'sending-off' ? 'stop.red' : e.stop === 'half-time' ? 'stop.half-time'
            : e.stop === 'before-extra-time' ? 'stop.extra' : 'stop.user'
          parts.push(say(key, e, ctx))
        } else if (k === 'added-time') {
          const m = e.minutes ?? 0
          const few = isFew(m) && (base['added-time.few']?.length ?? 0) > 0
          board.push(pick(m === 0 ? 'added-time.none' : m === 1 ? 'added-time.one' : few ? 'added-time.few' : 'added-time', { ...varsOf(ctx, 0, 7, null, null), n: formatDecimal(m) }))
        }
      }
      const told = parts.filter((p) => !p.startsWith('STOP:')), stops = parts.filter((p) => p.startsWith('STOP:'))
      if (!told.length || (told.length === 1 && first?.minute === 1 && first.plus === 0)) {
        const q = [...es].reverse().find((e) => (e.act && QUIET_KINDS.has(e.kind)) || (!e.act && (e.kind === 'throw-in' || e.kind === 'goal-kick')))
        if (q) { told.push(q.act ? quiet(q, ctx) : say(q.kind, q, ctx)); mark(q) }
      }
      // the board and the stop close the minute's line
      out.text = [...told, ...board, ...stops].join(' ')
      out.ko = opener !== null && told[0] === opener ? opener : null
      return out
  }
  return {
    say: (key, ctx, vars = {}) => pick(key, { ...varsOf(ctx, 0, 7, null, null), ...vars }),
    line: (events, ctx) => tell(events, ctx).text,
    told: tell,
  }
}
