// The kits a match is drawn with: the two sides' shirts, their keepers' and the referees'. The sample page's build imports this
// file for the sample matches; the page's hosted mode in the game has it inlined, its `export`s dropped, and chooses the kits there from
// the clubs' kits the match view carries. Plain JavaScript with no imports, so both can use it as it is.

// Kit colour names of the pack, as hex values chosen to read on the pitch (#23554a / #275c4f).
export const COLOURS = {
  white: '#f1efe7', grey: '#a3a0b5', black: '#1a1822', navy: '#2b3f8f', blue: '#2f7bea', sky: '#74c8f2',
  purple: '#8a55e0', red: '#e5383f', maroon: '#8e2244', orange: '#f5832a', yellow: '#f4cd1f', green: '#3fcf6a',
  pink: '#ff6fae', brown: '#8a5a32',
}
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
export function lab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255))
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))]
}
const dEh = (a, b) => { const A = lab(a), B = lab(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) }
const dE = (a, b) => dEh(COLOURS[a], COLOURS[b])
const CLASH = 50 // CIE76 distance under which two shirts read as the same team at figure size
const clash = (a, b) => a === b || dE(a, b) < CLASH
// A kit for the page: shirt, pattern (plain, stripes, hoops, halves, sash) and its second colour, trim, sleeves, shorts, socks
export function finish(k) {
  const L = lab(k.shirt)[0], pat = k.pat ?? 'plain', p2 = k.p2 ?? k.shirt
  // mark: the colour that stands for the side on dark UI (a near-black shirt is shown by its second colour or its trim)
  const mark = L < 25 ? (pat !== 'plain' && lab(p2)[0] >= 25 ? p2 : k.trim) : k.shirt
  return { shirt: k.shirt, p2, pat, n: k.n ?? 3, trim: k.trim, sleeve: k.sleeve ?? k.shirt, shorts: k.shorts, socks: k.socks ?? k.trim, mark, rim: L < 40 ? 'rgba(236,232,244,.85)' : '#0d0b16', label: k.label ?? '' }
}
const kitFrom = (shirtName, trimName) => finish({ shirt: COLOURS[shirtName], trim: COLOURS[trimName], shorts: COLOURS[trimName], socks: COLOURS[trimName], label: `${shirtName}/${trimName}` })
// The colours that make a shirt read: both colours of a striped, hooped or halved shirt, the base colour otherwise
const shirtColours = (k) => (['stripes', 'hoops', 'halves'].includes(k.pat) ? [k.shirt, k.p2] : [k.shirt])
export const kitsClash = (h, a) => shirtColours(h).some((x) => shirtColours(a).some((y) => dEh(x, y) < CLASH))
/** A real club's kit as the pack holds it (shirt, pattern, patternColour, trim, shorts, socks, description), ready for the page; null for none. */
export const realKit = (k) => (k ? finish({ shirt: k.shirt, pat: k.pattern, p2: k.patternColour ?? undefined, trim: k.trim, shorts: k.shorts, socks: k.socks, label: k.description }) : null)
// Goalkeepers: a colour far from both outfield kits, the other keeper and the referees' black (the kit sources give no keeper colours)
const WHITE = '#f3f1ea'
const GK_COLOURS = { yellow: '#f4cd1f', orange: '#f5832a', sky: '#74c8f2', pink: '#ff6fae', lime: '#c6e84a', purple: '#8a55e0', grey: '#a3a0b5', black: '#1a1822', red: '#e5383f', blue: '#2f7bea', white: WHITE }
const PITCH = ['#23554a', '#275c4f']
function gkKit(avoid) {
  const all = [...avoid.flatMap((k) => [k.shirt, k.p2, k.shorts]), ...PITCH, '#15141a']
  const [name, hex] = Object.entries(GK_COLOURS).map(([n, h]) => [n, h, Math.min(...all.map((x) => dEh(h, x)))]).sort((a, b) => b[2] - a[2])[0]
  const dark = lab(hex)[0] > 55, n = parseInt(hex.slice(1), 16), sh = (v) => Math.round(v * .5).toString(16).padStart(2, '0')
  return finish({ shirt: hex, trim: dark ? '#141414' : WHITE, shorts: `#${sh(n >> 16)}${sh((n >> 8) & 255)}${sh(n & 255)}`, socks: hex, label: name })
}
// The referee and the assistants: black by default; lime when either side's shirt
// is dark, by the kit rim's test (lightness under 40), so the referee and a dark side stay apart; magenta when either side's shirt
// is also yellow or green, close to lime. Yellow or green: a CIELAB hue from 70° to 170° with a chroma of 30 or more, over the
// colours that make the shirt read. The alternate kits keep the black shorts.
export const REF_BLACK = '#15141a', REF_COLOURS = { black: REF_BLACK, lime: '#c6f03c', magenta: '#ff2bd6' }
const yellowOrGreen = (hex) => { const [, a, b] = lab(hex), h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360; return Math.hypot(a, b) >= 30 && h >= 70 && h <= 170 }
export function refKit(kit) {
  const sides = kit.slice(0, 2), dark = sides.some((k) => lab(k.shirt)[0] < 40)
  const name = !dark ? 'black' : sides.some((k) => shirtColours(k).some(yellowOrGreen)) ? 'magenta' : 'lime', hex = REF_COLOURS[name]
  return finish({ shirt: hex, sleeve: hex, trim: hex, shorts: REF_BLACK, socks: hex, label: name === 'black' ? 'black shirt, shorts and socks' : `${name} shirt and socks, black shorts` })
}
const withKeepers = (kit) => { kit[0].gk = gkKit([kit[0], kit[1]]); kit[1].gk = gkKit([kit[0], kit[1], kit[0].gk]); return kit }
/**
 * The two sides' kits, their keepers' and the referees': each side is { home, away, colours }, the real kits of its club (or null) and its
 * two colour names. With both home kits: the real home kits, and the away side's away kit when the home kits clash. Otherwise, or when
 * that away kit is missing or clashes too: the colours, the away side in its second colour on a clash, else white or black.
 */
export function matchKit(h, a) {
  const home = realKit(h.home), awayHome = realKit(a.home)
  if (home && awayHome) {
    const clashes = kitsClash(home, awayHome), away = clashes ? realKit(a.away) : awayHome
    if (away && !kitsClash(home, away)) { const kit = withKeepers([home, away]); return { kit, ref: refKit(kit), rule: clashes ? 'home kits clash, away kit' : 'home kits' } }
  }
  const [hp, hs] = h.colours, [ap, as] = a.colours
  let away = clash(hp, ap) ? [as, ap] : [ap, as], rule = clash(hp, ap) ? 'away secondary' : 'primaries'
  if (clash(hp, away[0])) { const alt = ['white', 'black'].sort((x, y) => dE(hp, y) - dE(hp, x))[0]; away = [alt, ap]; rule = `away ${alt}` }
  const kit = withKeepers([kitFrom(hp, hs), kitFrom(away[0], away[1])])
  return { kit, ref: refKit(kit), rule: `${hp}/${hs} vs ${ap}/${as}: ${rule} → ${hp} vs ${away[0]}` }
}
