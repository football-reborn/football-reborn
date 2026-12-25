// The Legends/Clones switch's transition and story, as game/pages/shared/names-switch.js draws them (DEC-62) for the start pages and the
// match screen.
//
// The state is `fr-names` on the device ('clones' or 'legends'), shared with the match page; an old 'dna' or 'clone' is read once
// and rewritten (`stores/names.ts`).
//
// The transition: every name on screen scrambles through teletext glyphs into the other name in MS, the characters that differ
// going to glyphs from left to right and coming out in the same order; at once under reduced motion. `morphChanged` takes the
// screen's text nodes before the switch re-renders (`snapshot`) and morphs each one whose text the switch changed.
//
// The story: one teletext row, once on the device (`fr-names-told`), at the first switch on any screen.
//
// While names morph the document carries data-names-morph, so a test can wait for them to settle, and each element whose text
// morphs carries data-names-morphing, so the stylesheet lets its glyphs wrap anywhere. Glyphs are wider than the letters they
// replace, so each morphing text's box, and each box around it whose layout they could change, is held at the final text's size and
// clips what does not fit: no frame widens the page or moves what follows a name.

export const TOLD_KEY = 'fr-names-told'
export const MS = 500
const TOLD_MS = 6000
export const GLYPHS = '▖▗▘▙▚▛▜▝▞▟▀▄▌▐█'
export const TOLD = ['DEEPFAKE', 'legend faces for the colonies'] as const
const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

// ── the clock: one transition at a time, MS long ──
let t0 = -1e9
export const begin = (): void => { t0 = performance.now() }
export const progress = (): number => (still() ? 1 : Math.min(1, Math.max(0, (performance.now() - t0) / MS)))
export const active = (): boolean => progress() < 1

// ── the scramble ──
const pick = (i: number, k: number) => { let h = Math.imul(i + 1, 2654435761) ^ Math.imul(k + 7, 40503); h ^= h >>> 15; return GLYPHS[(h >>> 0) % GLYPHS.length] }
/** The text at u in [0, 1]: from at 0, to at 1; a character that differs turns to glyphs between its start and its end, spread over
 *  the span from the first differing character to the last, so a name settles at u = 1 wherever it sits in its text. */
export function scrambleAt(from: string, to: string, u: number): string {
  if (u >= 1) return to
  if (u <= 0) return from
  const a = [...from], b = [...to], len = Math.max(a.length, b.length), k = Math.floor(u * 14)
  let f = -1, l = -1
  for (let i = 0; i < len; i++) if ((a[i] ?? '') !== (b[i] ?? '')) { if (f < 0) f = i; l = i }
  if (f < 0) return to
  const n = l - f + 1
  let out = ''
  for (let i = 0; i < len; i++) {
    const x = a[i] ?? '', y = b[i] ?? ''
    if (x === y) { out += y; continue }
    const j = i - f, s = 0.3 * j / n, e = 0.35 + 0.65 * (j + 1) / n
    out += u < s ? x : u >= e ? y : pick(i, k)
  }
  return out
}

// ── the morphs ──
interface Item { from: string; to: string; el: Element | null; alive(): boolean; write(s: string): void }
const items = new Set<Item>()
const morphing = new Set<Element>()
const held = new Set<HTMLElement>()
let raf = 0
function mark(on: boolean): void {
  if (on) { document.documentElement.dataset.namesMorph = ''; return }
  delete document.documentElement.dataset.namesMorph
  for (const el of morphing) el.removeAttribute('data-names-morphing')
  morphing.clear()
  release()
}
function release(): void {
  for (const el of held) { el.removeAttribute('data-names-box'); el.style.removeProperty('--names-w'); el.style.removeProperty('--names-h') }
  held.clear()
}

/** The element whose box holds a text of `el`: `el` itself, or its nearest ancestor that is neither inline nor display: contents;
 *  none inside an SVG drawing, whose size its own attributes fix. */
function boxOf(el: Element | null): HTMLElement | null {
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    if (!(e instanceof HTMLElement)) return null
    const d = getComputedStyle(e).display
    if (d !== 'inline' && d !== 'contents') return e
  }
  return null
}
/** Whether the place of the box `el` in its parent's layout hangs on more than the box's size, so that holding the box alone
 *  still lets the glyphs move what is around it: an inline-level box sits on its line by its baseline; a flex container that
 *  wraps breaks its lines by its items' content; an item aligned by its baseline moves with its first line, whose glyphs come
 *  from another font than the name's letters. */
function rides(el: HTMLElement): boolean {
  let parent = el.parentElement
  while (parent && parent !== document.body && getComputedStyle(parent).display === 'contents') parent = parent.parentElement   // the box that lays it out
  if (!parent || parent === document.body) return false
  const cs = getComputedStyle(el), ps = getComputedStyle(parent)
  if (cs.display.startsWith('inline-')) return true
  if (!/flex|grid/.test(ps.display)) return false
  if (ps.display.includes('flex') && ps.flexWrap !== 'nowrap') return true
  const align = cs.alignSelf === 'auto' || cs.alignSelf === 'normal' ? ps.alignItems : cs.alignSelf
  return align.includes('baseline')
}
/** The boxes to hold for a text of `el`: its box, and each box around it whose layout the text's glyphs could still change. */
function boxesOf(el: Element | null): HTMLElement[] {
  const out: HTMLElement[] = []
  for (let b = boxOf(el); b && !out.includes(b); b = rides(b) ? boxOf(b.parentElement) : null) out.push(b)
  return out
}
/** Holds the box of each element at its size in the layout the switch's re-render gave, the final names': every size is read
 *  before any is set, so no box is read in a layout another hold has changed; the stylesheet's [data-names-box] sets it. A flip
 *  during a morph lets the earlier holds go first, as the re-render wrote every name's new text. */
function hold(els: Iterable<Element | null>): void {
  release()
  const sizes: [HTMLElement, string, string][] = []
  for (const el of new Set([...els].flatMap(boxesOf))) {
    const cs = getComputedStyle(el)
    if (cs.width !== 'auto' && cs.height !== 'auto') sizes.push([el, cs.width, cs.height])
  }
  for (const [el, w, h] of sizes) {
    el.style.setProperty('--names-w', w); el.style.setProperty('--names-h', h); el.setAttribute('data-names-box', ''); held.add(el)
  }
}
function tick(): void {
  const u = progress()
  for (const it of items) {
    if (!it.alive()) { items.delete(it); continue }
    it.write(scrambleAt(it.from, it.to, u))
    if (u >= 1) items.delete(it)
  }
  raf = items.size ? requestAnimationFrame(tick) : 0
  if (!raf) mark(false)
}
function add(it: Item): void {
  if (!active() || it.from === it.to) return
  items.add(it); it.write(scrambleAt(it.from, it.to, progress()))
  if (it.el && !morphing.has(it.el)) { it.el.setAttribute('data-names-morphing', ''); morphing.add(it.el) }
  if (!raf) { raf = requestAnimationFrame(tick); mark(true) }
}
/** A text node morphing from `from` to the text it shows; dropped once it leaves the page or something else writes it. */
function morphText(node: Text, from: string): void {
  let last: string | null = null
  add({ from, to: node.data, el: node.parentElement, alive: () => node.isConnected && (last === null || node.data === last), write: (s) => { node.data = s; last = s } })
}

/** The text nodes under `root` with their text, taken before the switch re-renders the screen; the screen readers' copies
 *  (`.sr-only`) are left out, so they read each new name at once and never the glyphs, and so is what carries data-names-still
 *  (the switch's own label, which names the mode and no one). */
export function snapshot(root: Node = document.body): Map<Text, string> {
  const out = new Map<Text, string>()
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => n.nodeType === Node.TEXT_NODE ? NodeFilter.FILTER_ACCEPT
      : (n as Element).classList.contains('sr-only') || (n as Element).hasAttribute('data-names-still') || (n as Element).tagName === 'SCRIPT'
        || (n as Element).tagName === 'STYLE' ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_SKIP,
  })
  for (let n = walk.nextNode(); n; n = walk.nextNode()) out.set(n as Text, (n as Text).data)
  return out
}
/** After the re-render: each text node still on the page whose text changed morphs from the old text to the new, its box held
 *  at the size the new text takes. */
export function morphChanged(before: Map<Text, string>): void {
  const changed = [...before].filter(([node, was]) => node.isConnected && node.data !== was)
  if (!changed.length || !active()) return
  hold(changed.map(([node]) => node.parentElement))
  for (const [node, was] of changed) morphText(node, was)
}

// ── the story, once: one teletext row, a fact (the term in the own colour, the text from column 12), under the head ──
const fits = new Map<string, number>()
function fit(sp: HTMLElement, wt: number): void { // a glyph wider than its cell (the font size / 1.5) is narrowed to it, as the teletext pages do
  const ch = sp.textContent ?? ''; if (ch === ' ') return
  const font = getComputedStyle(sp).fontFamily, k = wt + font + ch
  let s = fits.get(k)
  if (s === undefined) {
    const cv = document.createElement('canvas').getContext('2d')
    if (!cv) return
    cv.font = `${wt} 100px ${font}`; s = Math.min(1, 0.94 * (100 / 1.5) / Math.max(1, cv.measureText(ch).width)); fits.set(k, s)
  }
  if (s < 0.999) sp.style.transform = `scaleX(${s.toFixed(3)})`
}
function factRow(term: string, text: string): HTMLDivElement {
  const cells: [string, string][] = Array.from({ length: 40 }, () => [' ', '']), at = term.length + 2 <= 11 && 11 + text.length <= 39 ? 11 : term.length + 2
  ;[...term].forEach((ch, i) => { cells[1 + i] = [ch, 'c-o'] }); [...text].forEach((ch, i) => { if (1 + at + i < 40) cells[1 + at + i] = [ch, ''] })
  const d = document.createElement('div'); d.className = 'tt-r'; d.dataset.k = 'fact'; d.setAttribute('aria-hidden', 'true')
  for (const [ch, cls] of cells) { const sp = document.createElement('span'); if (cls) sp.className = cls; sp.textContent = ch; d.append(sp) }
  return d
}
let toldEl: HTMLElement | null = null, toldTimer = 0
function closeTold(): void { clearTimeout(toldTimer); if (toldEl) toldEl.remove(); toldEl = null }
/** The story's row at the first switch on the device, kept as told under TOLD_KEY; none once told or when the storage refuses. */
export function tell(): HTMLElement | null {
  try { if (localStorage.getItem(TOLD_KEY)) return null; localStorage.setItem(TOLD_KEY, '1') } catch { return null }
  closeTold() // an earlier row's timer is cleared, so it cannot close this one (as in game/pages/shared/names-switch.js)
  const box = document.createElement('div'), g = document.createElement('div'), sr = document.createElement('span')
  box.className = 'told'; box.dataset.testid = 'told-row'; box.setAttribute('role', 'status')
  g.className = 'tt'; g.append(factRow(...TOLD))
  sr.textContent = `${TOLD[0]}: ${TOLD[1]}`; sr.className = 'sr-only'
  box.append(g, sr); document.body.append(box)
  // under the screen's head, where the mockups put it under their panel (the head scrolled away: at the screen's top)
  const head = document.querySelector('.screen-head')
  if (head) box.style.top = `${Math.max(8, head.getBoundingClientRect().bottom)}px`
  for (const sp of g.querySelectorAll('span')) fit(sp, 500)
  box.addEventListener('pointerdown', closeTold)
  toldEl = box; toldTimer = window.setTimeout(closeTold, TOLD_MS)
  return box
}
if (typeof addEventListener === 'function') addEventListener('keydown', (e) => { if (toldEl && e.key === 'Escape') closeTold() })
