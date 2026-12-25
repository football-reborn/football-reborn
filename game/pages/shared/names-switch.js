// DEC-62: the Clones/Legends switch of the panel, the same on the intro and the match page. Each page's assemble.mjs puts
// this file where the page marks it. It holds:
// - the one state on the device, `fr-names` ('clones' or 'legends'). Each page has its own old key (`fr-mockup-names`, 'dna'
//   for Legends, on the intro; `fr-chronicle-names`, 'l', on the match page): with no `fr-names` the page's own old key is read,
//   then the other, once; the value moves to `fr-names` and both old keys are removed;
// - the transition: every name on screen scrambles through teletext glyphs into the other name in MS, the characters that differ going to
//   glyphs from left to right and coming out in the same order; at once under reduced motion. The match page's figures repaint on the
//   same clock (progress);
// - the row that tells the story, once on the device (`fr-names-told`), at the first switch on any screen: one teletext row.
// Plain script, no module: it defines NAMES and nothing else.
const NAMES = (() => {
  const KEY = 'fr-names', TOLD_KEY = 'fr-names-told', MS = 500, TOLD_MS = 6000
  const OLD = { 'fr-mockup-names': 'dna', 'fr-chronicle-names': 'l' } // each old key and its value for Legends
  const GLYPHS = '▖▗▘▙▚▛▜▝▞▟▀▄▌▐█'
  const TOLD = ['DEEPFAKE', 'legend faces for the colonies']
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

  // ── the state ──
  function legends(ownOld) {
    let v = null
    try {
      v = localStorage.getItem(KEY)
      if (v !== 'clones' && v !== 'legends') {
        v = null
        for (const k of [ownOld, ...Object.keys(OLD).filter((k) => k !== ownOld)]) {
          const o = localStorage.getItem(k)
          if (o != null) { v = o === OLD[k] ? 'legends' : 'clones'; break }
        }
        if (v) localStorage.setItem(KEY, v)
      }
      for (const k of Object.keys(OLD)) localStorage.removeItem(k)
    } catch (e) {}
    return v === 'legends'
  }
  function save(isLegends) { try { localStorage.setItem(KEY, isLegends ? 'legends' : 'clones') } catch (e) {} }

  // ── the clock: one transition at a time, MS long ──
  let t0 = -1e9
  const begin = () => { t0 = performance.now() }
  const progress = () => (still() ? 1 : Math.min(1, Math.max(0, (performance.now() - t0) / MS)))
  const active = () => progress() < 1

  // ── the scramble ──
  const pick = (i, k) => { let h = Math.imul(i + 1, 2654435761) ^ Math.imul(k + 7, 40503); h ^= h >>> 15; return GLYPHS[(h >>> 0) % GLYPHS.length] }
  // the text at u in [0, 1]: from at 0, to at 1; a character that differs turns to glyphs between its start and its end, spread over the
  // span from the first differing character to the last, so a name settles at u = 1 wherever it sits in its text (a teletext row's 40 cells)
  function scrambleAt(from, to, u) {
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

  // ── the morphs: elements marked data-alt (the name in the other mode), and teletext rows cell by cell ──
  const items = new Set()
  let raf = 0
  function tick() {
    const u = progress()
    for (const it of items) {
      if (!it.alive()) { items.delete(it); continue }
      it.write(scrambleAt(it.from, it.to, u))
      if (u >= 1) items.delete(it)
    }
    raf = items.size ? requestAnimationFrame(tick) : 0
  }
  function add(it) {
    if (!active() || it.from === it.to) return
    items.add(it); it.write(scrambleAt(it.from, it.to, progress()))
    if (!raf) raf = requestAnimationFrame(tick)
  }
  // an element that shows its name and holds the other mode's in data-alt; dropped once it leaves the page or something else writes it
  function morphEl(el) {
    let last = null
    add({ from: el.dataset.alt, to: el.textContent, alive: () => el.isConnected && (last === null || el.textContent === last), write: (s) => { el.textContent = s; last = s } })
  }
  const morphAll = (root = document) => { for (const el of root.querySelectorAll('[data-alt]')) morphEl(el) }
  // a teletext row: its cells are its spans in order, one character each
  function morphCells(row, from, to) {
    const cells = row.querySelectorAll('span')
    add({ from, to, alive: () => row.isConnected, write: (s) => { const c = [...s]; cells.forEach((sp, i) => { const ch = c[i] ?? ' '; if (sp.textContent !== ch) sp.textContent = ch }) } })
  }
  // an element showing `now`, with `alt` kept for the transition
  function nameEl(tag, cls, now, alt) { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = now; e.dataset.alt = alt; return e }

  // ── the story, once: one teletext row, a fact (the term in the own colour, the text from column 12), under the panel ──
  const fits = new Map()
  function fit(sp, wt) { // a glyph wider than its cell (the font size / 1.5) is narrowed to it, as the teletext pages do
    const ch = sp.textContent; if (ch === ' ') return
    const font = getComputedStyle(sp).fontFamily, k = wt + font + ch
    let s = fits.get(k)
    if (s === undefined) { const cv = document.createElement('canvas').getContext('2d'); cv.font = `${wt} 100px ${font}`; s = Math.min(1, 0.94 * (100 / 1.5) / Math.max(1, cv.measureText(ch).width)); fits.set(k, s) }
    if (s < 0.999) sp.style.transform = `scaleX(${s.toFixed(3)})`
  }
  function factRow(term, text) {
    const cells = Array.from({ length: 40 }, () => [' ', '']), at = term.length + 2 <= 11 && 11 + text.length <= 39 ? 11 : term.length + 2
    ;[...term].forEach((ch, i) => { cells[1 + i] = [ch, 'c-o'] }); [...text].forEach((ch, i) => { if (1 + at + i < 40) cells[1 + at + i] = [ch, ''] })
    const d = document.createElement('div'); d.className = 'tt-r'; d.dataset.k = 'fact'; d.setAttribute('aria-hidden', 'true')
    for (const [ch, cls] of cells) { const sp = document.createElement('span'); if (cls) sp.className = cls; sp.textContent = ch; d.append(sp) }
    return d
  }
  let toldEl = null, toldTimer = 0
  function closeTold() { clearTimeout(toldTimer); if (toldEl) toldEl.remove(); toldEl = null }
  function tell() {
    try { if (localStorage.getItem(TOLD_KEY)) return null; localStorage.setItem(TOLD_KEY, '1') } catch (e) { return null }
    closeTold() // an earlier row's timer is cleared, so it cannot close this one
    const box = document.createElement('div'), g = document.createElement('div'), sr = document.createElement('span')
    box.className = 'told'; box.dataset.testid = 'told-row'; box.setAttribute('role', 'status')
    g.className = 'tt'; g.append(factRow(...TOLD))
    sr.textContent = `${TOLD[0]}: ${TOLD[1]}`; sr.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)'
    box.append(g, sr); document.body.append(box)
    for (const sp of g.querySelectorAll('span')) fit(sp, 500)
    box.addEventListener('pointerdown', closeTold)
    toldEl = box; toldTimer = setTimeout(closeTold, TOLD_MS)
    return box
  }
  addEventListener('keydown', (e) => { if (toldEl && e.key === 'Escape') closeTold() })

  return { KEY, TOLD_KEY, MS, GLYPHS, TOLD, SCAN: '#19f0ff', legends, save, begin, progress, active, scrambleAt, morphEl, morphAll, morphCells, nameEl, tell }
})()
