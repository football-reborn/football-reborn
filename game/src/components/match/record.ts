// The record the chronicle's page plays (docs/mockups/chronicle/README.md "Export format"), built from the followed match's views:
// each minute's actions and events with their clones as [side, index] on the match sheet (VIS-029's export), the minute's line with
// what the pitch reads from it (the action it tells, its animation, the post or bar it names, the clones it names, the sentence
// opening a half), the score lines that close a half, and each appearance's names, stronger foot and legend's look. Names stay
// tokens in the text (⟦side:index⟧, ⟦c0⟧ and ⟦c1⟧): the page writes them in the switch's mode.
//
// The feed gives the page each minute once, as the engine plays it. Events recorded later at a minute the page already has (the
// user's stop, and the substitutions made at a stop) open the next minute, before its first action (after the whistle that opens a
// half), which is where the page walks a substitute on: a change made at the stop counts from the next minute (WM-161). The line
// tells those changes first; the user's stop is the sheet's, not the line's. The rest of a minute that a stop of the match's own
// broke off is a row of its own at the same minute, the changes made at the stop before its first action.
import { cloneNameText } from '../../i18n/names.ts'
import { t } from '../../i18n/t.ts'
import type { Commentary, CommentaryCtx } from '../../i18n/commentary.ts'
import type { ClubManagerView, MatchEventView, MatchKitView, MatchLookView, MatchMinuteView, MatchSideSheetView } from '../../worker/protocol.ts'

export type Ref = [number, number]
export type PageAct = Record<string, unknown>
export type PageEvent = Record<string, unknown>
export interface PageRow {
  t: number; p: number; g: number[]; acts: PageAct[]; ev: PageEvent[]
  text: string; post: string[]; fa: number; anim?: string | null; wood?: string | null; fn?: Ref | null; fo?: Ref | null; ko?: string
}
export interface PageApp {
  c: string; l: string; py: string | null; lv: MatchLookView | null; foot: string
  /** the clone's id, so a name on the page opens his card. */
  id: number
  slot: string; i: number; from: number; to: number; st: boolean; yc: number; off: boolean
  /** the slot's code as the game's other screens print it (the libero's LIB where `slot` places him as CDF). */
  code: string
  /** his condition out of 100 at each minute from `from` (WM-159), which the line-ups show beside his rating. */
  cd: number[]
}
export interface PageClub { home: MatchKitView | null; away: MatchKitView | null; colours: [string, string] }
export interface PageMatch {
  title: string; note: string; noteText: string; referee: { c: string; l: string; code: string } | null
  /** the two managers, home first, by name in each mode, after the label; the page makes each a key that opens his card. */
  managers: { label: string; sides: ({ c: string; l: string; clubId: number } | null)[] } | null
  names: string[]; short: string[]; legend: string[]; legendShort: string[]; clubs: PageClub[]
  stopSide: number; formations: string[]; slots: string[][]; added: number[]; statKeys: string[]; apps: PageApp[][]; rows: PageRow[]
  /** each side's formation slots in WM-18 order, goalkeeper first; the line-ups list the eleven in this order. */
  formationSlots: string[][]
  /** each side's slots by the game's codes, which the line-ups print; `slots` places the figures. */
  codes: string[][]
  /** the match's competition label at the head: its kind, the competition's name and the round. */
  comp?: { kind: string; name: string; round: string }
  /** the heads of the line-ups' condition and rating columns, in the game's language. */
  cols: string[]
}
/** A club as the chronicle names it: the Latin name and short name, and the real club it stands for (DEC-55). */
export interface ClubNames { name: string; shortName: string; realName: string | null; primaryColour: string; secondaryColour: string }

// the animation the page gives the action a line tells, by the line's key and variant in COMMENTARY_EN (null: the plain contest).
// build.mjs's table for the mockup's catalogue, carried over where a line is the same, and read from the wording where the game's
// is new.
export const ANIM: Record<string, readonly (string | null)[]> = {
  'lost.back': ['tackle', 'contest', 'contest', 'interception', 'tackle', 'interception', 'tackle', 'contest', 'contest', 'tackle'],
  'lost.mid': ['tackle', 'contest', 'tackle', 'interception', 'interception', 'contest', 'contest', 'tackle'],
  'lost.front': ['tackle', 'tackle', 'tackle', 'contest', 'contest', 'tackle', 'tackle', 'interception'],
  'quiet.back': [null, null, null, null, null, null, 'shield', 'dribble', null, null, null, null],
  'quiet.mid': [null, null, 'dribble', null, null, null, null, 'dribble', null, null, null, 'shield'],
  'quiet.front': [null, 'dribble', null, null, 'shield', null, null, null, 'dribble', null, null, null],
  'quiet.box': [null, null, 'shield', 'dribble', null, null, 'shield', 'shield', null],
  'quiet.flank': [null, null, 'dribble', null, null, null, null, 'dribble', null],
}
/** WM-186: the part of the frame each woodwork line names (null: neither, and the page chooses). */
export const WOOD: Record<string, readonly (string | null)[]> = {
  'woodwork.near': ['post', 'bar', null, 'post'], 'woodwork.far': ['bar', 'post', null], 'woodwork.header': ['bar', 'post', null],
  'woodwork.free-kick': ['post', 'bar', null], 'woodwork.penalty': ['post', 'bar', null],
  // a shot off the woodwork that goes behind for a corner
  'woodwork.corner': ['post', 'bar', null],
}

const S = (x: string | null) => (x === 'home' ? 0 : 1)
/** The page places a clone by his slot's lane and line; the libero, which its samples never had, stands where the engine puts him,
 *  on the DF line in the centre lane. */
const pageSlot = (slot: string) => (slot === 'LIB' ? 'CDF' : slot)
/** A clone's place on the sheet as [side, index]; null for none. */
function refOf(sheet: readonly MatchSideSheetView[], id: number | null): Ref | null {
  if (id === null) return null
  for (const s of [0, 1]) { const k = sheet[s].apps.findIndex((a) => a.cloneId === id); if (k >= 0) return [s, k] }
  throw new Error(`clone ${id} is not on the sheet`)
}
const token = (r: Ref | null) => (r ? `⟦${r[0]}:${r[1]}⟧` : null)

/** VIS-029's export of one action or event, plus the engine's slide on an action, its mistake and an own goal's author. */
function exportOf(e: MatchEventView, sheet: readonly MatchSideSheetView[]): { act: boolean; x: Record<string, unknown> } {
  const app = (id: number | null) => refOf(sheet, id)
  if (e.act) {
    const a: Record<string, unknown> = {
      k: e.kind, s: S(e.side), z: e.zone, a: app(e.cloneId), b: app(e.otherId), sh: app(e.shooterId), x: app(e.makerId), ts: S(e.toSide), tz: e.toZone,
      g: e.score, r: e.ratings.map(({ cloneId, rating }) => [...app(cloneId)!, rating]), st: e.stats,
    }
    if (e.shot) a.how = e.shot
    if (e.setPiece) { a.sp = e.setPiece; a.by = app(e.takerId) }
    if (e.freeKick) a.out = e.freeKick
    if (e.delivery) a.dl = e.delivery
    if (e.setPiece === 'penalty') a.gk = app(e.keeperId)
    if (e.restart) a.re = e.restart
    if (e.cause) a.cause = e.cause
    if (e.woodwork) a.ww = true
    if (e.rebound) a.rb = true
    if (e.afterWoodwork) a.rs = true
    if (e.ownBy != null) a.og = app(e.ownBy)   // an own goal's author, a clone of the side that concedes it
    a.sl = e.slide
    if (e.mistake) a.mk = e.mistake   // WM-247: the move played as a mistake, drawn as one
    if (e.counter) a.cn = true
    if (e.oneOnOne) { a.oo = e.oneOnOne; a.gk = app(e.keeperId) }
    if (e.rounded) a.rd = e.rounded
    if (e.mentality.length) a.mt = [...e.mentality]
    return { act: true, x: a }
  }
  // a change called, withdrawn or lapsed names its substitute by id (`on`), since he is on the sheet only once he comes on
  const called = e.kind === 'called' || e.kind === 'withdrawn' || e.kind === 'lapsed'
  const v: Record<string, unknown> = { k: e.kind, s: S(e.side), z: e.zone, a: called ? null : app(e.cloneId), b: app(e.otherId), n: e.place }
  if (called) v.on = e.cloneId
  if (e.minutes !== null) v.min = e.minutes
  if (e.freeKickZone !== null) v.fz = e.freeKickZone
  if (e.penalty) v.how = 'penalty'
  if (e.injury) v.how = e.injury
  if (e.stop) v.how = e.stop
  return { act: false, x: v }
}

/** The minutes of a list of events, in order: consecutive events of one minute (or added minute) make one. */
function minutesOf(events: readonly MatchEventView[]): MatchEventView[][] {
  const out: MatchEventView[][] = []
  for (const e of events) {
    const g = out.at(-1)
    if (g && g[0].minute === e.minute && g[0].plus === e.plus) g.push(e); else out.push([e])
  }
  return out
}

/** The rows of the views' events as VIS-029's export builds them, without text: what the page plays, minute by minute. */
export function exportRows(events: readonly MatchEventView[], sheet: readonly MatchSideSheetView[]): PageRow[] {
  return minutesOf(events).map((es) => rowOf(es, sheet))
}
/** One minute's row; the events of `early` (held from the minute before) come before its first action. `shift` moves the place of
 *  the events of a remainder row to count from its own first action. */
function rowOf(es: readonly MatchEventView[], sheet: readonly MatchSideSheetView[], early: ReadonlySet<MatchEventView> = new Set(), g = [0, 0], shift = 0): PageRow {
  const last = es.findLast((e) => !early.has(e)) ?? es.at(-1)!
  const row: PageRow = { t: last.minute, p: last.plus, g, acts: [], ev: [], text: '', post: [], fa: -1 }
  for (const e of es) {
    const { act, x } = exportOf(e, sheet)
    if (act) { row.acts.push(x); row.g = e.score } else row.ev.push(early.has(e) ? { ...x, n: -1 } : shift ? { ...x, n: Math.max(-1, (x.n as number) + shift) } : x)
  }
  return row
}
/** The events that open a half, which come before the changes made at the stop before it. */
const OPENERS = new Set(['second-half', 'extra-time', 'extra-second'])

/** a substitute's names on the fourth official's board, as the page names a clone: his own (`c`) and his legend's (`l`). */
export function onName(v: MatchMinuteView, id: number): { c: string; l: string } {
  const n = v.names.find((x) => x.cloneId === id)?.name ?? null
  return { c: n ? cloneNameText(n, 'clone', 'full') : '', l: n ? n.dnaName ?? cloneNameText(n, 'clone', 'full') : '' }
}

/** A side's appearances as the page names and draws them: the clone's name and his legend's, the prime year, the look, the foot. */
export function appsOf(v: MatchMinuteView): PageApp[][] {
  const names = new Map(v.names.map((n) => [n.cloneId, n.name]))
  return v.sheet.map((side) => side.apps.map((a) => {
    const n = names.get(a.cloneId) ?? null
    return {
      c: n ? cloneNameText(n, 'clone', 'full') : '', l: n ? n.dnaName ?? cloneNameText(n, 'clone', 'full') : '',
      py: n && n.dnaName !== null && n.dnaPrimeYear !== null ? String(n.dnaPrimeYear % 100).padStart(2, '0') : null,
      lv: a.look, foot: a.foot, id: a.cloneId, slot: pageSlot(a.slot), code: a.slot, i: a.i, from: a.from, to: a.to, st: a.starter, yc: a.yellows, off: a.sentOff, cd: [...a.conditions],
    }
  }))
}

/** The minute's line in the page's tokens. */
export const tokenCtx = (sheet: readonly MatchSideSheetView[]): CommentaryCtx => ({
  teams: ['⟦c0⟧', '⟦c1⟧'], name: (id) => (id === null ? null : token(sheet.some((s) => s.apps.some((a) => a.cloneId === id)) ? refOf(sheet, id) : null)),
})

/** The match's head: the clubs' names, kits and colours, the referee, the sheet's shape. Rows come from the feed. */
export function matchHead(
  v: MatchMinuteView, clubs: [ClubNames, ClubNames], title: string, season: number, managers: readonly (ClubManagerView | null)[] = [],
  comp?: PageMatch['comp'],
): PageMatch {
  const ref = v.referee
  const sides = [v.homeId, v.awayId].map((clubId, s) => {
    const m = managers[s]
    return m ? { c: cloneNameText(m.name, 'clone', 'full'), l: cloneNameText(m.name, 'dna', 'full'), clubId } : null
  })
  return {
    title: `${season}-${v.competition}-${v.fixture}`, note: '', noteText: title, ...(comp ? { comp } : {}),
    referee: ref ? { c: t('match.referee', { name: cloneNameText(ref, 'clone', 'full') }), l: t('match.referee', { name: cloneNameText(ref, 'dna', 'full') }), code: ref.dnaCode } : null,
    managers: sides.some(Boolean) ? { label: t('people.managers'), sides } : null,
    names: clubs.map((c) => c.name), short: clubs.map((c) => c.shortName), legend: clubs.map((c) => c.realName ?? c.name), legendShort: clubs.map((c) => c.realName ?? c.shortName),
    clubs: clubs.map((c, s) => ({ home: v.kits[s].home, away: v.kits[s].away, colours: [c.primaryColour, c.secondaryColour] as [string, string] })),
    stopSide: S(v.userSide), formations: v.sheet.map((x) => x.formation), formationSlots: v.sheet.map((x) => [...x.formationSlots]), slots: v.sheet.map((x) => x.slots.map(pageSlot)), codes: v.sheet.map((x) => [...x.slots]), added: [...v.added], statKeys: [...v.statKeys],
    cols: [t('match.col.condition'), t('match.col.rating')],
    apps: appsOf(v), rows: [],
  }
}

/** The feed: each view read gives the minutes the engine played since the last, as rows with their lines. */
export class PitchFeed {
  readonly rows: PageRow[] = []
  private held: MatchEventView[] = []
  private said = new Set<string>()
  private talk: Commentary
  constructor(talk: Commentary) { this.talk = talk }

  /** The rows of the minutes in `v`'s events not given before; `end` adds the line that ends the match. */
  add(v: MatchMinuteView, end = false): PageRow[] {
    const ctx = tokenCtx(v.sheet), out: PageRow[] = []
    const minutes = minutesOf(v.events)
    // the score lines that close a half, normal time or extra time, after the minute that closes it; a view of many minutes (End, a
    // friendly's Exit) closes each half it passes on its own row, with the score of that row. Each is said right after its row's
    // line, so a record built at once (the match report) draws the same lines as the page built minute by minute.
    const close = (row: PageRow, last: boolean) => {
      const say = (key: string, g: readonly number[]) => {
        if (this.said.has(key)) return
        this.said.add(key)
        row.post.push(this.talk.say(key, ctx, { score: `${ctx.teams[0]} ${g[0]}-${g[1]} ${ctx.teams[1]}` }))
      }
      const halfOver = (m: number, i: 0 | 1) => row.t === m && row.p >= v.added[i]
      if (halfOver(45, 0)) say('half-time', row.g)
      else if (end && last) say(v.extra ? 'extra-end' : 'full-time', v.score)
      else if (v.extra && halfOver(90, 1)) say('regular-end', row.g)
      else if (v.extra && row.t === 105) say('extra-half-time', row.g)
    }
    for (const [k, es] of minutes.entries()) {
      const prev = out.at(-1) ?? this.rows.at(-1)
      const same = prev && es[0].minute === prev.t && es[0].plus === prev.p
      if (same && !es.some((e) => e.act)) { this.held.push(...es); continue }   // a minute the page has, with no action
      let held: Set<MatchEventView>, all: readonly MatchEventView[], shift = 0
      if (same) {
        // the rest of a minute a stop of the match's own broke off: a row of its own at the same minute, its events' places counted
        // from its own first action
        let shown = 0
        const count = (rs: readonly PageRow[]) => {
          for (let i = rs.length - 1; i >= 0; i--) {
            const r = rs[i]
            if (r.t !== es[0].minute || r.p !== es[0].plus) break
            shown += r.acts.length
          }
        }
        count(this.rows); count(out)
        held = new Set()
        all = es
        shift = -shown
      } else {
        held = new Set(this.held)
        const cut = es.findIndex((e) => !OPENERS.has(e.kind))
        all = [...es.slice(0, cut < 0 ? es.length : cut), ...this.held, ...es.slice(cut < 0 ? es.length : cut)]
        this.held = []
      }
      const row = rowOf(all, v.sheet, held, (out.at(-1) ?? this.rows.at(-1))?.g ?? [0, 0], shift)
      for (const x of row.ev) if (typeof x.on === 'number') x.on = onName(v, x.on)   // the substitute on the board, by both names
      const told = this.talk.told(all.filter((e) => !(held.has(e) && e.kind === 'stop')), ctx)
      row.text = told.text
      if (told.ko) row.ko = told.ko
      if (told.focus) {
        const acts = all.filter((e) => e.act), i = all.indexOf(told.focus)
        // the action the line tells, or the one during or after which the event it tells happens
        row.fa = told.focus.act ? acts.indexOf(told.focus) : acts.length === 0 ? -1 : Math.max(0, all.slice(0, i).filter((e) => e.act).length - 1)
        const key = told.key ?? ''
        row.anim = ANIM[key]?.[told.variant] ?? null
        if (WOOD[key]) row.wood = WOOD[key][told.variant] ?? null
        row.fn = told.name === null ? null : refOf(v.sheet, told.name)
        row.fo = told.other === null ? null : refOf(v.sheet, told.other)
      }
      out.push(row)
      if (!(k === minutes.length - 1 && v.midMinute)) close(row, k === minutes.length - 1)
    }
    this.rows.push(...out)
    return out
  }
}
