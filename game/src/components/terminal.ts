// The Accord's terminal pages (DEC-61, DEC-63, the start mockup): 40 columns of one character, a header row with the page number
// and the world's date against the right edge, the title on a band, at most four rows of story, then the
// facts one a row. These builders return the rows; Terminal.tsx draws them.
import { capital, formatDecimal, upper } from '../i18n/t.ts'
import type { CloneNameView } from '../worker/protocol.ts'

export const COLS = 40
const WRAP = 39

export type Ink = 'text' | 'accent' | 'own' | 'green' | 'ochre' | 'muted' | 'bar' | 'comp-league' | 'comp-national' | 'comp-international' | 'comp-friendly'
export type Person = { kind: 'clone'; id: number } | { kind: 'manager'; name: CloneNameView }
export interface Segment { text: string; ink: Ink; person?: Person; more?: true }
export interface TtRow { kind: 'header' | 'title' | 'bar' | 'story' | 'fact' | 'gap' | 'line'; segments: Segment[]; key?: string }

const pad = (n: number): Segment => ({ text: ' '.repeat(Math.max(0, n)), ink: 'text' })
const len = (segments: Segment[]) => segments.reduce((n, s) => n + [...s.text].length, 0)
/** `text` cut to `n` characters, the last an ellipsis when cut. */
export const cut = (text: string, n: number): string => ([...text].length > n ? [...text].slice(0, n - 1).join('') + '…' : text)
/**
 * `text` (a club's name) whole when it fits `n` characters, else cut after its last whole word that fits with an ellipsis after it,
 * as `Lugdunum…`; a first word longer than `n` is cut by characters.
 */
export function fitWords(text: string, n: number): string {
  if ([...text].length <= n) return text
  let out = ''
  for (const w of text.split(' ')) {
    const next = out ? `${out} ${w}` : w
    if ([...next].length + 1 > n) break
    out = next
  }
  return out ? `${out}…` : cut(text, n)
}
/** The room a list row leaves its left text beside a right text of `right` characters (as `line` cuts it). */
export const lineRoom = (right: string): number => (right ? WRAP - 2 - [...right].length : WRAP - 1)
/** The segments padded with spaces to 40 columns. */
const fill = (segments: Segment[]): Segment[] => [...segments, pad(COLS - len(segments))]

/** the header row: the page number from column 2, the world's date in own against the right edge. */
export function header(no: number, stamp: string): TtRow {
  const left: Segment[] = [pad(1), { text: formatDecimal(no), ink: 'text' }]
  return { kind: 'header', segments: [...left, pad(COLS - len(left) - stamp.length), { text: stamp, ink: 'own' }] }
}

/** A band row: the left text in capitals from column 1, an optional right text ending at column 38. */
export function bar(left: string, right = '', kind: 'bar' | 'title' = 'bar'): TtRow {
  const l = cut(upper(left), right ? 33 : 37)
  return { kind, segments: fill([pad(1), { text: l, ink: 'bar' }, ...(right ? [pad(39 - right.length - 1 - l.length), { text: right, ink: 'bar' as Ink }] : [])]) }
}
export const title = (text: string, right = ''): TtRow => bar(text, right, 'title')

/** The text wrapped at 39 columns, between words. */
export function wrap(text: string, width = WRAP): string[] {
  const out: string[] = []
  let line = ''
  for (const w of text.split(' ')) {
    if (!line) line = w
    else if ([...`${line} ${w}`].length <= width) line += ` ${w}`
    else { out.push(line); line = w }
  }
  if (line) out.push(line)
  return out
}
/** At most four rows of story. */
export const story = (text: string): TtRow[] => wrap(text).slice(0, 4).map((l) => ({ kind: 'story', segments: fill([pad(1), { text: l, ink: 'text' }]) }))
export const gap = (): TtRow => ({ kind: 'gap', segments: fill([]) })

/** A fact: its term in `ink`, its text from column `at` + 1 when both fit there, else two columns after the term. */
export function fact(term: string, text: string, at = 0, ink: Ink = 'own'): TtRow {
  const from = term.length + 2 <= at && at + [...text].length <= WRAP ? at : term.length + 2
  const t = cut(text, COLS - 1 - from)
  return { kind: 'fact', segments: fill([pad(1), { text: term, ink }, pad(from - term.length), { text: t, ink: 'text' }]) }
}

/**
 * a fact whose text wraps between words onto the rows under it instead of being cut; its term in `ink`, the text starting at column
 * `at` + 1 when the term fits before it, else two columns after the term, so the facts of one block line up at `at`.
 */
export function facts(term: string, text: string, at = 0, ink: Ink = 'own'): TtRow[] {
  const from = term.length + 2 <= at ? at : term.length + 2
  return wrap(text, WRAP - from).map((line, i) => ({
    kind: 'fact',
    segments: fill(i === 0
      ? [pad(1), { text: term, ink }, pad(from - term.length), { text: line, ink: 'text' }]
      : [pad(from + 1), { text: line, ink: 'text' }]),
  }))
}

/** A list row: left text, right text ending at column 39; `ink` colours the row. */
export function line(left: string, right = '', ink: Ink = 'text', key?: string): TtRow {
  const l = cut(left, lineRoom(right))
  return { kind: 'line', key, segments: fill([pad(1), { text: l, ink }, ...(right ? [pad(WRAP - 1 - l.length - right.length), { text: right, ink }] : [])]) }
}

/**
 * the competition label as rows: the competition and its round from column 2 on the fill of its kind (the teletext's own background
 * colour), in capitals, one space either side. The whole label on one row when it fits in 36 characters; otherwise the name wrapped
 * by words at 36 on its rows and the round on the next row, each its own chip row, nothing cut.
 */
export function compRow(kind: 'league' | 'national' | 'international' | 'friendly', name: string, round: string, key?: string): TtRow[] {
  const ink = `comp-${kind}` as Ink
  const chip = (text: string, k?: string): TtRow => ({ kind: 'line', key: k, segments: fill([pad(1), { text: ` ${text} `, ink }]) })
  const label = upper(round ? `${name} · ${round}` : name)
  if ([...label].length <= 36) return [chip(label, key)]
  const texts = [...wrap(upper(name), 36), ...(round ? [upper(round)] : [])]
  return texts.map((text, i) => chip(text, key === undefined ? undefined : i === 0 ? key : `${key}:${i}`))
}

/** The row's text, 40 characters. */
export const rowText = (r: TtRow): string => r.segments.map((s) => s.text).join('')

/**
 * the code points the game's mono font holds, read from the cmap of the bundled IBM Plex Mono subsets
 * (`styles/fonts/ibm-plex-mono-latin(-ext)-{400,500,600}-normal.woff2`, identical at the three weights), intersected with their
 * `@font-face` unicode-range in `styles/index.css`.
 */
const MONO_CLASS = '\\u0020-\\u007e\\u00a0-\\u017f\\u018f\\u0192\\u01a0-\\u01a1\\u01af-\\u01b0\\u01cd-\\u01dc\\u01fa-\\u01ff\\u0218-\\u021b\\u0237\\u0259\\u02bb-\\u02bc\\u02c6-\\u02c7\\u02da\\u02dc-\\u02dd\\u0304\\u0308\\u1e80-\\u1e85\\u1e9e\\u1ef2-\\u1ef9\\u2013-\\u2014\\u2018-\\u201a\\u201c-\\u201e\\u2020\\u2022\\u2026\\u2032-\\u2033\\u2039-\\u203a\\u2044\\u20a1\\u20a4\\u20a6\\u20a8-\\u20ae\\u20b1-\\u20b2\\u20b4-\\u20b5\\u20b8-\\u20ba\\u20bd\\u20bf\\u2113\\u2122\\u2191\\u2193\\u2212\\u2215'
const NON_MONO = new RegExp(`([^${MONO_CLASS}\\p{M}]\\p{M}*)`, 'u')
/**
 * `text` split at each character the mono font does not hold; even indexes are the text between (possibly empty), odd indexes one
 * such character with its marks. A text the font holds whole comes back as `[text]`.
 */
export const monoPieces = (text: string): string[] => text.split(NON_MONO)

const isWordChar = (ch: string | undefined): boolean => ch !== undefined && /[\p{L}\p{N}]/u.test(ch)

interface Place { start: number; end: number }

/** Every place `needle` stands in `hay` with no letter or digit beside it. */
function placesOf(hay: string, needle: string): Place[] {
  if (!needle) return []
  const out: Place[] = []
  let from = 0
  for (;;) {
    const i = hay.indexOf(needle, from)
    if (i < 0) break
    const before = i > 0 ? hay.charAt(i - 1) : undefined
    const after = hay.charAt(i + needle.length)
    if (!isWordChar(before) && !isWordChar(after)) out.push({ start: i, end: i + needle.length })
    from = i + 1
  }
  return out
}

/** The places of a person's whole text in `hay`, followed by those of its longest beginning of three characters or more before an ellipsis. */
function placesFor(hay: string, text: string): Place[] {
  const cap = capital(text)
  const variants = cap === text ? [text] : [text, cap]
  const out: Place[] = []
  for (const v of variants) out.push(...placesOf(hay, v))
  out.sort((a, b) => a.start - b.start)
  const chars = [...text]
  for (let n = chars.length - 1; n >= 3; n--) {
    const head = chars.slice(0, n).join('')
    const headCap = capital(head)
    const cut: Place[] = []
    for (const v of headCap === head ? [head] : [head, headCap]) cut.push(...placesOf(hay, `${v}…`))
    if (cut.length) {
      out.push(...cut.sort((a, b) => a.start - b.start))
      break
    }
  }
  return out
}

interface CharRef { row: number; seg: number; idx: number }

/** The rows' left texts joined by one space with runs of spaces read as one, and where each character came from. */
function leftHay(rows: TtRow[]): { hay: string; refs: CharRef[]; left: number[] } {
  const left: number[] = []
  const raw: { ch: string; ref: CharRef }[] = []
  for (let r = 0; r < rows.length; r++) {
    const segs = rows[r].segments
    const li = segs.findIndex((s) => s.text.trim() !== '')
    left[r] = li
    if (r > 0) raw.push({ ch: ' ', ref: { row: -1, seg: -1, idx: -1 } })
    if (li >= 0) {
      const text = segs[li].text
      for (let k = 0; k < text.length; k++) raw.push({ ch: text.charAt(k), ref: { row: r, seg: li, idx: k } })
    }
  }
  const chars: string[] = []
  const refs: CharRef[] = []
  for (const u of raw) {
    if (/\s/.test(u.ch)) {
      if (chars.length === 0 || chars[chars.length - 1] === ' ') continue
      chars.push(' ')
      refs.push(u.ref)
    } else {
      chars.push(u.ch)
      refs.push(u.ref)
    }
  }
  return { hay: chars.join(''), refs, left }
}

/**
 * splits the segments of the rows where each person's text stands, so the grid can draw the name as a key and the reader offer it
 * as one button, while every row keeps its text. Only each row's left text is searched (the right text may stand between the two
 * halves of a wrapped name); a name split across rows carries `more` on its later pieces.
 */
export function keyed(rows: TtRow[], people: { person: Person; text: string }[]): TtRow[] {
  if (!people.length || !rows.length) return rows
  const { hay, refs, left } = leftHay(rows)
  if (!hay) return rows
  const hits: { start: number; end: number; person: Person }[] = []
  const order = people.map((p, i) => ({ p, i })).sort((a, b) => [...b.p.text].length - [...a.p.text].length || a.i - b.i)
  for (const { p } of order) {
    const place = placesFor(hay, p.text).find((pl) => !hits.some((h) => pl.start < h.end && h.start < pl.end))
    if (!place) continue
    hits.push({ ...place, person: p.person })
  }
  if (!hits.length) return rows
  const byRow = new Map<number, { start: number; end: number; person: Person; more: boolean }[]>()
  for (const hit of hits) {
    const touched: { row: number; min: number; max: number }[] = []
    for (let k = hit.start; k < hit.end; k++) {
      const ref = refs[k]
      if (!ref || ref.row < 0) continue
      const last = touched[touched.length - 1]
      if (last && last.row === ref.row) {
        if (ref.idx < last.min) last.min = ref.idx
        if (ref.idx > last.max) last.max = ref.idx
      } else {
        touched.push({ row: ref.row, min: ref.idx, max: ref.idx })
      }
    }
    touched.forEach((t, index) => {
      const list = byRow.get(t.row) ?? []
      list.push({ start: t.min, end: t.max + 1, person: hit.person, more: index > 0 })
      byRow.set(t.row, list)
    })
  }
  return rows.map((row, r) => {
    const pieces = byRow.get(r)
    if (!pieces || !pieces.length) return row
    const li = left[r]
    const segs = row.segments
    if (li === undefined || li < 0) return row
    const sorted = [...pieces].sort((a, b) => a.start - b.start)
    const out: Segment[] = []
    for (let j = 0; j < segs.length; j++) {
      const s = segs[j]
      if (j !== li) { out.push(s); continue }
      let at = 0
      for (const piece of sorted) {
        if (piece.start < at) continue
        if (piece.start > at) out.push({ text: s.text.slice(at, piece.start), ink: s.ink })
        const text = s.text.slice(piece.start, piece.end)
        out.push(piece.more ? { text, ink: s.ink, person: piece.person, more: true } : { text, ink: s.ink, person: piece.person })
        at = piece.end
      }
      if (at < s.text.length) out.push({ text: s.text.slice(at), ink: s.ink })
    }
    return { ...row, segments: out }
  })
}
