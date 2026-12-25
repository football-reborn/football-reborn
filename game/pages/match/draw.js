// ── drawing: a 2:1 dimetric view with a camera that follows play ──
const $ = (id) => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
let DPR = 1, cssW = 0, cssH = 0, phone = true, camSnap = true;
const FONT = "Saira, 'Arial Narrow', Arial, sans-serif";
// the interface colours drawn on the pitch (the names, the calls, the banners, the board) are the game's tokens, read from :root
const UI = (() => { const cs = getComputedStyle(document.documentElement), o = {}; for (const k of ['bg', 'surface', 'raised', 'line', 'text', 'muted', 'accent', 'on-accent', 'own', 'success', 'warning', 'danger', 'glass', 'surround']) o[k] = cs.getPropertyValue('--' + k).trim();
  const rgb = (h) => { const n = parseInt(h.slice(1), 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}` }; o.bgRGB = rgb(o.bg); o.textRGB = rgb(o.text); o.accentRGB = rgb(o.accent); o.ink = o['on-accent']; return o })();
const FIG_H = 5.4, GW = 11, GH = 5.6, GD = 2.8; // figure height, goal width, height and depth, in field units
const cam = { x: CX, y: CY, s: 10, vx: 0, vy: 0, vl: 0, tx: CX, ty: CY, ts: 10, sMin: 7, sMax: 14 };
// full screen, the bands over the canvas's top and bottom edges (padT, padB) move the centre the camera frames to the middle of the
// pitch left between them (midY)
let padT = 0, padB = 0, midY = 0;
// the sides change ends at half-time and again for extra time's second period, as in football. The engine's places stay as they are
// (side 0 attacks up); from minute 46 to 105 the page draws them turned half round the centre spot: the pitch and the goals, which look
// the same turned, are drawn as they are, and what is in play (the clones, the referees, the ball, the shadows, the zones, the calls) is
// drawn at its turned place, each figure upright and seen from the other side
let FLIP = false;
const endsAt = (t) => (t >= 46 && t <= 105 ? 1 : 0);
const proj0 = (x, y, h = 0) => ({ x: cssW / 2 + cam.s * ((x - cam.x) - (y - cam.y)), y: midY + cam.s * ((x - cam.x) + (y - cam.y)) / 2 - h * cam.s });
const proj = (x, y, h = 0) => (FLIP ? proj0(W - x, H - y, h) : proj0(x, y, h));
const depthKey = (x, y) => (FLIP ? W + H - x - y : x + y); // nearer the camera, drawn later
function groundT() { const s = cam.s * DPR; ctx.setTransform(s, s / 2, -s, s / 2, DPR * (cssW / 2 - cam.s * (cam.x - cam.y)), DPR * (midY - cam.s * (cam.x + cam.y) / 2)) }
function playT() { groundT(); if (FLIP) ctx.transform(-1, 0, 0, -1, W, H) } // the ground of what is in play, turned with the ends
function mirrorAt(c, ax) { const t = c.getTransform(); c.setTransform(-t.a, t.b, -t.c, t.d, 2 * ax - t.e, t.f) } // a figure seen from the other side
function flipEnds() { // the camera turned with the ends, so that the view does not jump
  const fl = !!(curSeg && endsAt(m.rows[curSeg.ri].t)); if (fl === FLIP) return;
  FLIP = fl; cam.x = W - cam.x; cam.y = H - cam.y; cam.tx = W - cam.tx; cam.ty = H - cam.ty; cam.vx = -cam.vx; cam.vy = -cam.vy; dirty = 3;
}
function screenT() { ctx.setTransform(DPR, 0, 0, DPR, 0, 0) }
function poly(c, pts) { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath() }
function addNgon(c, x, y, r, n, rot = 0, sy = 1) { for (let i = 0; i < n; i++) { const a = rot + i * 2 * Math.PI / n; const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * sy; i ? c.lineTo(px, py) : c.moveTo(px, py) } c.closePath() }
function ngon(c, x, y, r, n, rot = 0, sy = 1) { c.beginPath(); addNgon(c, x, y, r, n, rot, sy) }
function kitOf(s) { return m.kit[s] }
// The shirt's pattern as a CSS background, for the chips of the scoreboard and the line-ups
function chipBg(k) {
  const a = k.shirt, b = k.p2;
  if (k.pat === 'stripes') return `repeating-linear-gradient(90deg,${a} 0 25%,${b} 25% 50%)`;
  if (k.pat === 'hoops') return `repeating-linear-gradient(180deg,${a} 0 25%,${b} 25% 50%)`;
  if (k.pat === 'halves') return `linear-gradient(90deg,${a} 50%,${b} 50%)`;
  if (k.pat === 'sash') return `linear-gradient(135deg,${a} 38%,${b} 38% 62%,${a} 62%)`;
  return a;
}
function chipStyle(k) { return `background:${chipBg(k)};box-shadow:inset 0 0 0 2px ${k.trim}` }
function shade(hex, k) { const n = parseInt(hex.slice(1), 16); return `rgb(${Math.round(((n >> 16) & 255) * k)},${Math.round(((n >> 8) & 255) * k)},${Math.round((n & 255) * k)})` }
function zoneRect(s, z) {
  if (z === GKZ) { const top = s === 1; return { x: CX - 20.15, y: top ? 0 : H - 14.9, w: 40.3, h: 14.9 } }
  const l = ZLINE[z], n = ZLANE[z], p = toField(s, (l - 1) / 5, n / 3), q = toField(s, l / 5, (n + 1) / 3);
  return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(q.x - p.x), h: Math.abs(q.y - p.y) };
}
function drawPitch() {
  const c = ctx; screenT(); c.fillStyle = UI.surround; c.fillRect(0, 0, cssW, cssH);
  groundT();
  c.fillStyle = '#1a3a33'; c.fillRect(-7, -15, W + 14, H + 30); // 16.6 m of grass behind each goal line (was 10 m)
  // the ten stripes in two fills, the even ones and then the odd ones over them. Each boundary lies where it lay when they were drawn one
  // by one, in order (the top edge of the later stripe, here an odd stripe's top or bottom edge), and the fill that spans the pitch on the
  // screen is scanned twice a frame, not ten times
  const sh = H / 10; c.fillStyle = '#23554a'; c.beginPath(); for (let i = 0; i < 10; i += 2) { const y0 = Math.max(0, i * sh - .02); c.rect(0, y0, W, (i + 1) * sh + .02 - y0) } c.fill();
  c.fillStyle = '#275c4f'; c.beginPath(); for (let i = 1; i < 10; i += 2) c.rect(0, i * sh, W, i === 9 ? sh + .02 : sh); c.fill();
  c.fillStyle = `rgba(${UI.bgRGB},.10)`; poly(c, [0, 0, W * .42, 0, 0, H * .3]); c.fill(); poly(c, [W, H, W * .58, H, W, H * .7]); c.fill();
  c.strokeStyle = 'rgba(236,244,236,.6)'; c.lineWidth = .3; c.lineJoin = 'miter';
  c.strokeRect(0, 0, W, H); c.beginPath(); c.moveTo(0, CY); c.lineTo(W, CY); c.stroke();
  ngon(c, CX, CY, 8.2, 16, Math.PI / 16); c.stroke();
  c.fillStyle = 'rgba(236,244,236,.65)'; ngon(c, CX, CY, .45, 6); c.fill();
  for (const top of [true, false]) {
    const y0 = top ? 0 : H, dir = top ? 1 : -1;
    c.strokeRect(CX - 20.15, top ? 0 : H - 14.9, 40.3, 14.9); c.strokeRect(CX - 9.15, top ? 0 : H - 5, 18.3, 5);
    ngon(c, CX, y0 + dir * 10, .4, 6); c.fill();
    c.beginPath(); for (let i = 0; i <= 8; i++) { const a = (top ? .21 : -.21) * Math.PI + (top ? 1 : -1) * i * (.58 * Math.PI) / 8; const px = CX + Math.cos(a) * 8.2, py = y0 + dir * 10 + Math.sin(a) * 8.2; i ? c.lineTo(px, py) : c.moveTo(px, py) } c.stroke();
  }
  for (const [x, y, a] of [[0, 0, 0], [W, 0, Math.PI / 2], [W, H, Math.PI], [0, H, 1.5 * Math.PI]]) { c.beginPath(); c.moveTo(x + Math.cos(a) * 1.2, y + Math.sin(a) * 1.2); c.lineTo(x + Math.cos(a + Math.PI / 4) * 1.2, y + Math.sin(a + Math.PI / 4) * 1.2); c.lineTo(x + Math.cos(a + Math.PI / 2) * 1.2, y + Math.sin(a + Math.PI / 2) * 1.2); c.stroke() }
  if (showZones) {
    c.strokeStyle = `rgba(${UI.textRGB},.12)`; c.lineWidth = .2; c.setLineDash([.9, .9]); c.beginPath();
    for (let i = 1; i < 5; i++) { c.moveTo(0, H * i / 5); c.lineTo(W, H * i / 5) } c.moveTo(W / 3, 0); c.lineTo(W / 3, H); c.moveTo(2 * W / 3, 0); c.lineTo(2 * W / 3, H); c.stroke(); c.setLineDash([]);
  }
}
// hosted, the boards along the pitch's two far sides, behind the play, with the shirt sponsors the parent sends (`{fr:'sponsors'}`):
// the home club's and the away club's on every third board, the other clubs of the home club's league in turn on the rest, moving on
// every five minutes. Flat plates standing on the grass; each logo is drawn once onto a canvas of its own, the name in text when it has
// none or it cannot be read. They stay where they are as the ends change, as the goals do
const SPONS = { head: [], boards: [], art: new Map() }, BOARD = { h: 2.2, l: 8.8, gap: .5 };
const BOARD_SPOTS = (() => {
  const out = [], step = BOARD.l + BOARD.gap;
  const row = (from, to, at) => { const n = Math.floor((to - from + BOARD.gap) / step), o = from + (to - from - (n * step - BOARD.gap)) / 2; for (let i = 0; i < n; i++) at(o + i * step) };
  row(-5, W + 5, (x) => out.push({ a: [x, -13.5], b: [x + BOARD.l, -13.5] })); // behind the far goal line, read left to right
  row(-12, H + 12, (y) => out.push({ a: [-6.5, y + BOARD.l], b: [-6.5, y] })); // along the far touchline, read from the near end
  return out;
})();
function boardArt(sp) {
  const key = `${sp.brand}|${sp.name}|${sp.logo || ''}`; let a = SPONS.art.get(key); if (a) return a;
  const cv2 = document.createElement('canvas'); cv2.width = 256; cv2.height = 64; a = { cv: cv2, ready: false }; SPONS.art.set(key, a);
  const g = cv2.getContext('2d');
  const text = () => {
    g.fillStyle = UI.surface; g.fillRect(0, 0, 256, 64); g.fillStyle = UI.text; g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = 30; do { g.font = `600 ${fs}px Saira, sans-serif`; fs -= 2 } while (fs > 14 && g.measureText(sp.name).width > 236);
    g.fillText(sp.name, 128, 33, 240); a.ready = true; dirty = 3;
  };
  if (!sp.logo) { text(); return a }
  const img = new Image(); img.decoding = 'async';
  img.onload = () => { if (!img.naturalWidth) return text(); g.fillStyle = UI.surface; g.fillRect(0, 0, 256, 64); const k = Math.min(256 / img.naturalWidth, 64 / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; g.drawImage(img, (256 - w) / 2, (64 - h) / 2, w, h); a.ready = true; dirty = 3 };
  img.onerror = text; img.src = sp.logo;
  return a;
}
function boardSeq() { // which sponsor each board shows, by the minute shown
  const head = SPONS.head.filter(Boolean), rest = SPONS.boards.filter((b) => !head.some((h) => h.brand === b.brand));
  if (!head.length && !rest.length) return [];
  const t = curSeg && m && m.rows[curSeg.ri] ? m.rows[curSeg.ri].t : 0, others = BOARD_SPOTS.length - Math.ceil(BOARD_SPOTS.length / 3);
  let k = Math.floor(t / 5) * others, hi = 0;
  return BOARD_SPOTS.map((_, i) => (head.length && (i % 3 === 0 || !rest.length) ? head[hi++ % head.length] : rest[k++ % rest.length]));
}
function drawBoards() {
  if (!SPONS.head.length && !SPONS.boards.length) return;
  const c = ctx, seq = boardSeq();
  BOARD_SPOTS.forEach((sp, i) => {
    const sx = seq[i]; if (!sx) return;
    const o = proj0(sp.a[0], sp.a[1], BOARD.h), r = proj0(sp.b[0], sp.b[1], BOARD.h), d = proj0(sp.a[0], sp.a[1], 0), e = proj0(sp.b[0], sp.b[1], 0);
    if (Math.max(o.x, r.x, d.x, e.x) < 0 || Math.min(o.x, r.x, d.x, e.x) > cssW || Math.max(o.y, r.y, d.y, e.y) < 0 || Math.min(o.y, r.y, d.y, e.y) > cssH) return;
    const a = boardArt(sx);
    screenT(); c.fillStyle = UI.raised; poly(c, [o.x, o.y, r.x, r.y, e.x, e.y, d.x, d.y]); c.fill();
    if (!a.ready) return;
    c.setTransform(DPR * (r.x - o.x) / 256, DPR * (r.y - o.y) / 256, DPR * (d.x - o.x) / 64, DPR * (d.y - o.y) / 64, DPR * o.x, DPR * o.y);
    c.drawImage(a.cv, 0, 0);
  });
  screenT();
}
/** The two clubs' sponsors (for the boards) and the boards' list, from the parent's `{fr:'sponsors'}`; the head shows none. */
function setSponsors(d) {
  SPONS.head = (d.head || []).slice(0, 2); SPONS.boards = d.boards || [];
  cv.dataset.boards = SPONS.boards.map((b) => b.brand).join(',');
  dirty = 3;
}
function drawGoal(top, flash) {
  const c = ctx, gy = top ? 0 : H, by = top ? -GD : H + GD, x0 = CX - GW / 2, x1 = CX + GW / 2, bh = GH * .62;
  screenT();
  const P = (x, y, h) => { const p = proj0(x, y, h); return [p.x, p.y] }; // the goals stay where they are as the ends change
  const quad = (a, b, d, e) => { poly(c, [...a, ...b, ...d, ...e]); c.fill(); c.stroke() };
  c.lineJoin = 'miter'; c.lineWidth = 1;
  c.fillStyle = flash > 0 ? `rgba(${UI.accentRGB},${(.18 + .5 * flash).toFixed(3)})` : `rgba(${UI.textRGB},.12)`; c.strokeStyle = `rgba(${UI.textRGB},.35)`;
  quad(P(x0, by, 0), P(x1, by, 0), P(x1, by, bh), P(x0, by, bh));
  quad(P(x0, gy, 0), P(x0, by, 0), P(x0, by, bh), P(x0, gy, GH));
  quad(P(x1, gy, 0), P(x1, by, 0), P(x1, by, bh), P(x1, gy, GH));
  quad(P(x0, gy, GH), P(x1, gy, GH), P(x1, by, bh), P(x0, by, bh));
  c.beginPath(); for (let x = x0 + 1; x < x1 - .01; x += 1) { const a = P(x, by, 0), b = P(x, by, bh); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]) }
  for (let h = 1; h < bh; h += 1) { const a = P(x0, by, h), b = P(x1, by, h); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]) }
  c.strokeStyle = `rgba(${UI.textRGB},.2)`; c.stroke();
  c.strokeStyle = '#f1efe7'; c.lineWidth = Math.max(2, cam.s * .3); c.beginPath();
  const a = P(x0, gy, 0), b = P(x0, gy, GH), d = P(x1, gy, GH), e = P(x1, gy, 0); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d[0], d[1]); c.lineTo(e[0], e[1]); c.stroke();
}

// Figures in profile, model E of docs/style-guide.md §5: about seven heads tall, a head in true proportion, lit from above by the
// dome's floodlights. Drawn as flat polygons
// straight onto the pitch canvas each frame; the near limbs are lit, the far ones shaded, the legs a tone below the arms.
const PE = { th: 1.4, sh: 1.34, torso: 1.7, neck: .62, up: .96, fo: .86 }; // thigh, shin, torso, neck, upper arm, forearm, in field units
const E_R = .38, E_HEAD = (1.1 + .98) * E_R, E_MIN_HEAD_PX = 8; // the head, crown to chin, is about a seventh of the figure, and never drawn shorter than 8 px
const E_SKULL = [-.15, -1, .42, -.82, .62, -.45, .66, -.12, .84, .36, .64, .44, .66, .62, .6, .76, .62, .9, .42, .98, -.22, .66, -.52, .46, -.86, -.05, -.68, -.72];
const E_JAW = [[-.1, .25, .38, .5, .42, .98, -.22, .66], [-.34, -.02, -.12, 0, -.1, .32, -.3, .38]]; // the side of the jaw and the ear, in the shade
const E_HAIR = [-.9, .1, -.74, -.78, -.16, -1.1, .46, -.92, .66, -.56, .28, -.56, -.12, -.4, -.36, -.04, -.52, .3];
const E_CROWN = [-.74, -.78, -.16, -1.1, .46, -.92, .4, -.8, -.16, -.97, -.66, -.68];
let E_SKIN = '#c4bbd0', E_SKIN_S = '#968ca8', E_SKIN_F = shade(E_SKIN, .66), E_LEG_F = shade(E_SKIN_S, .62); const E_HAIR_C = '#4a4258', E_EDGE = '#ffd27a';
// DEC-62: under Clones every clone is grey with the short dark crop (E_LOOK.CLONE_LOOK); under Legends each wears his legend's look, tone
// included (app.look: his legend's, or drawn from his name), the Accord's deepfake. Each referee's tone is drawn per match, in both modes. The
// fills come from ../shared/look-shapes.ts (skinFills, refereeTone), put here by assemble.mjs.
const SKIN_SET = new Map(); let skinKey = 'grey';
function useSkin(tone) {
  const key = tone || 'grey'; if (key === skinKey) return; skinKey = key;
  let v = SKIN_SET.get(key); if (!v) { const s = E_LOOK.skinFills(tone); v = [s.lit, s.shade, shade(s.lit, .66), shade(s.shade, .62)]; SKIN_SET.set(key, v) }
  [E_SKIN, E_SKIN_S, E_SKIN_F, E_LEG_F] = v;
}
const lookIn = (md, f) => (f.ap ? (md === 'l' ? f.ap.look : E_LOOK.CLONE_LOOK) : null);
// The switch repaints each figure with a scan from the feet up, in the names' transition time (../shared/names-switch.js): below the line his new look,
// above it the one he had, the line in neon cyan; the figure flickers twice on the way. In body units, the feet at 0 and the crown above -6.
const SCAN_FLICKER = [[.12, .17], [.52, .56]];
function paintFigure(c, f, draw) {
  if (!NAMES.active() || !f.ap) { draw(lookIn(mode, f)); return }
  const u = NAMES.progress(), y = .3 - 6.9 * u, a0 = c.globalAlpha;
  if (SCAN_FLICKER.some(([a, b]) => u >= a && u < b)) c.globalAlpha = a0 * .35;
  c.save(); c.beginPath(); c.rect(-8, -14, 16, 14 + y); c.clip(); draw(lookIn(was, f)); c.restore();
  c.save(); c.beginPath(); c.rect(-8, y, 16, 10); c.clip(); draw(lookIn(mode, f)); c.restore();
  c.globalAlpha = a0; c.fillStyle = NAMES.SCAN; c.fillRect(-1.2, y - .07, 2.4, .14);
}
function refTone(f) { const key = (m.title || '') + '#' + f.role; if (!f._sk || f._sk[0] !== key) f._sk = [key, E_LOOK.refereeTone(m.title || '', f.role)]; return f._sk[1] }
// each clone's hair and beard (app.look, set by the sample page's build from the pack and the clone's seed), drawn with the code of
// ../shared/look-shapes.ts, which assemble.mjs puts here. The referees keep the plain cap.
/*__LOOK__*/
/*__KITS__*/
const headOf = (look) => (look._lk === E_SKIN && look._layers) || (look._lk = E_SKIN, look._layers = E_LOOK.headLayers(look, E_SKIN, E_EDGE)); // a close cut goes towards the skin
function drawHead(c, HP, look) {
  if (!look) { c.fillStyle = E_HAIR_C; poly(c, HP(E_HAIR)); c.fill(); c.fillStyle = E_EDGE; poly(c, HP(E_CROWN)); c.fill(); return }
  const a0 = c.globalAlpha;
  for (const L of headOf(look)) { c.globalAlpha = a0 * L.alpha; c.fillStyle = L.fill; poly(c, HP(L.points)); c.fill() }
  c.globalAlpha = a0;
}
// Seen from the front or from behind (a throw-in): the hair to the brow, or to the nape, in its colour (a close cut towards
// the skin, a bald head none), and from the front the beard over the lower face
function frontHead(look) {
  if (!look) return { hair: E_HAIR_C, beard: null };
  const close = look.hairStyle === 'shaved' || look.hairStyle === 'crest', hex = E_LOOK.hairHexOf(look), B = E_LOOK.LOOK_BEARD[look.beardStyle];
  const span = { stubble: [.15, .95], moustache: [.3, .45], goatee: [.6, .98], full: [.1, 1.05] }[look.beardStyle];
  return {
    hair: look.hairStyle === 'bald' ? null : close ? E_LOOK.closeCut(look, E_SKIN) : hex,
    beard: B ? { fill: look.beardColour ? E_LOOK.HAIR_HEX[look.beardColour] : hex, alpha: B.alpha, y0: span[0], y1: span[1], w: look.beardStyle === 'goatee' ? .45 : look.beardStyle === 'moustache' ? 1.1 : 2 } : null,
  };
}
function addQuad(c, P, Q, w0, w1) { const dx = Q.x - P.x, dy = Q.y - P.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L / 2, ny = dx / L / 2; c.moveTo(P.x + nx * w0, P.y + ny * w0); c.lineTo(Q.x + nx * w1, Q.y + ny * w1); c.lineTo(Q.x - nx * w1, Q.y - ny * w1); c.lineTo(P.x - nx * w0, P.y - ny * w0); c.closePath() }
function quadE(c, col, P, Q, w0, w1) { c.fillStyle = col; c.beginPath(); addQuad(c, P, Q, w0, w1); c.fill() }
const midE = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
// a pose is the rig's angles. P.L: the near leg and the far one, { th, sh } the thigh and the shin from straight down (forward positive), ft the foot
// turned out (a side-foot pass: the boot seen end-on), pf the toes pointed; P.R: the near arm and the far one, { be } the upper arm from straight down,
// { fl } the elbow's bend, { ab } the arm out to the side (seen shorter); P.hip from the point on the ground under him; lean, the trunk from upright;
// pr, the hips turned (+: the near hip forward, the shoulders the other way); nk, the head nodded; br, breath. Built from his stride, then blended with what he does
const ik = (dx, dy) => { // the thigh and the shin that put the foot dx ahead of the hip and dy below it, the knee forward
  const a = PE.th, b = PE.sh, d = clamp(Math.hypot(dx, dy), .3, a + b - 1e-4), al = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)), th = Math.atan2(dx, dy) + al;
  return { th, sh: Math.atan2(dx - Math.sin(th) * a, dy - Math.cos(th) * a) };
};
const footAt = (l) => ({ x: Math.sin(l.th) * PE.th + Math.sin(l.sh) * PE.sh, y: Math.cos(l.th) * PE.th + Math.cos(l.sh) * PE.sh }); // from the hip
const legLen = (k) => Math.sqrt(PE.th * PE.th + PE.sh * PE.sh + 2 * PE.th * PE.sh * Math.cos(k)); // hip to foot, the knee bent by k
const onGround = (P, up = 0) => { P.hip.y = -Math.max(footAt(P.L[0]).y, footAt(P.L[1]).y) - up; return P }; // the lower foot on the ground, or up above it
const sm01 = (u) => u * u * (3 - 2 * u);
const strideA = (sp) => clamp(.12 + (sp || 0) / 6, .3, 1); // short steps when walking slowly, a full stride from about 5 units a second
function gaitOld(f) { // the first run cycle, for ?gait=old: each leg swings as a sine of the stride's phase, the arms against the legs, the trunk leaning with the stride
  const A = f.lying || f.gait === 0 ? 0 : strideA(f.speed), idle = A === 0, phi = idle ? 0 : f.phase || 0;
  const leg = (ph, sd) => { const th = idle ? sd * .07 : A * .62 * Math.sin(ph), fl = idle ? .06 : A * (.18 + 1.3 * Math.pow(Math.max(0, Math.cos(ph)), 1.4)); return { th, sh: th - fl, ft: 0, pf: 0 } };
  const arm = (ph, sd) => ({ be: idle ? sd * .1 : -A * .85 * Math.sin(ph), fl: idle ? .3 : .55 + A * .75, ab: 0 });
  const P = onGround({ L: [leg(phi, 1), leg(phi + Math.PI, -1)], R: [arm(phi, 1), arm(phi + Math.PI, -1)], hip: { x: 0, y: 0 }, lean: idle ? .03 : A * .22, pr: 0, nk: 0, br: 0, flat: true });
  const fy = P.L.map((l) => footAt(l).y); f._ft = P.L.map((l, i) => ({ x: footAt(l).x, g: fy[i] >= fy[1 - i] })); // for the measurements: where each foot is, and which one bears him
  return P;
}
// the gaits, by the speed on the screen: walking, jogging, running and sprinting, blended (gq). The legs turn over a cycle every 1.9
// units of ground walking and 2.9 running, so the foot on the ground stays where it is while the body passes over it. Each foot is on the ground for D of
// the cycle: walking 62%, so one foot is always down; running and sprinting under 50%, so both feet leave the ground between steps. Walking, the foot lands
// heel first ahead of the hips and rolls to the toes; running, it lands nearer under the hips and swings through behind and then up, the knee lifted (lift,
// the foot's height; bk, how far back it goes after the toes leave the ground). The hips are highest over the foot walking and lowest over it running
// (bob). The arms swing against the legs (arm), bent more the faster he goes (fl); the trunk leans forward more the faster he goes, the head level.
// Rows: walk, jog, run, sprint. From published gait studies
const GAITS = [
  { D: .62, lift: .22, ky: 1, bk: 0, H: 2.66, bob: -.05, lean: .03, arm: .32, fl: .3, ab: .04, pr: .12, xc: .12 },
  { D: .42, lift: .55, ky: .8, bk: .25, H: 2.6, bob: .05, lean: .08, arm: .55, fl: 1.2, ab: .1, pr: .1, xc: .06 },
  { D: .33, lift: .85, ky: .7, bk: .45, H: 2.55, bob: .08, lean: .14, arm: .8, fl: 1.4, ab: .1, pr: .1, xc: 0 },
  { D: .26, lift: 1.2, ky: .6, bk: .6, H: 2.5, bob: .06, lean: .22, arm: 1.05, fl: 1.5, ab: .12, pr: .12, xc: -.04 },
];
const gaitAt = (g) => { const i = clamp(Math.floor(g), 0, 2), u = clamp(g - i, 0, 1), a = GAITS[i], b = GAITS[i + 1], o = {}; for (const k in a) o[k] = lerp(a[k], b[k], u); return o };
const gaitIx = (sp) => (sp <= 2 ? 0 : sp <= 4.5 ? (sp - 2) / 2.5 : sp <= 8 ? 1 + (sp - 4.5) / 3.5 : Math.min(3, 2 + (sp - 8) / 5)); // walking up to 2, jogging at 4.5, running at 8, sprinting from 13
function gaitNew(f) {
  const ga = f.ga || 0, G = gaitAt(f.gq || 0), Lmax = PE.th + PE.sh - .02, walk = clamp(1 - (f.gq || 0), 0, 1);
  const vf = (f.vx - f.vy) * f.face, S = clamp(vf * G.D / Math.max(f.cad || 0, .3), -1.6, 1.6) * ga, sg = S < 0 ? -1 : 1; // the ground the foot on it covers under him
  const feet = [0, 1].map((k) => {
    const ps = ((f.cyc || 0) + k * .5) % 1, x0 = (1 - ga) * (k ? -.17 : .17) + G.xc * ga; // standing, the feet a little apart
    if (ps < G.D || !ga) { const v = ga ? ps / G.D : .5; return { x: x0 + S * (.5 - v), y: 0, st: true, v } }
    const v = (ps - G.D) / (1 - G.D);
    return { x: x0 - S / 2 + S * sm01(v) - sg * G.bk * ga * Math.sin(Math.PI * v) * (1 - v), y: -G.lift * ga * Math.sin(Math.PI * Math.pow(v, G.ky)), st: false, v };
  });
  const q = ((f.cyc || 0) % .5) / .5; let H = G.H - G.bob * ga * Math.cos(2 * Math.PI * (q - G.D));
  for (const p of feet) if (p.st) H = Math.min(H, Math.sqrt(Math.max(.5, Lmax * Lmax - p.x * p.x))); // the foot on the ground reaches it
  const tilt = (p) => (!p.st || !ga ? 0 : p.v < .15 ? -.35 * walk * (1 - p.v / .15) : p.v > .8 ? .4 * ga * (p.v - .8) / .2 : 0); // the heel strikes first walking; the heel comes up as the foot leaves
  const L = feet.map((p) => ({ ...ik(p.x, H + p.y), ft: 0, pf: p.st ? 0 : .35 * ga, tilt: tilt(p) }));
  const xn = feet.map((p) => clamp(p.x / Math.max(.4, Math.abs(S) / 2 + .35), -1, 1)); // where each foot is, from behind (-1) to ahead (1)
  const arm = (i) => ({ be: lerp(i ? -.1 : .1, .1 * G.lean + G.arm * xn[1 - i] * sg, ga), fl: lerp(.3, G.fl + .25 * Math.max(0, xn[1 - i] * sg), ga), ab: G.ab * ga }); // each arm forward as the other leg is
  f._ft = feet.map((p) => ({ x: p.x, g: p.st })); // for the measurements: where each foot is, and which bear him
  return { L, R: [arm(0), arm(1)], hip: { x: 0, y: -H }, lean: lerp(.03, G.lean, ga), pr: G.pr * ga * xn[0] * sg, nk: -.5 * G.lean * ga, br: 0 };
}
function gaitPose(f) { return OLD_GAIT ? gaitOld(f) : gaitNew(f) }
function footsOf(f) { gaitPose(f); return f._ft }
const blendPose = (P, Q, w, wl = w) => { // wl: the legs' own weight
  if (w <= 0 && wl <= 0) return P; if (w >= 1 && wl >= 1) return Q;
  const L = (i) => ({ th: lerp(P.L[i].th, Q.L[i].th, wl), sh: lerp(P.L[i].sh, Q.L[i].sh, wl), ft: lerp(P.L[i].ft || 0, Q.L[i].ft || 0, wl), pf: lerp(P.L[i].pf || 0, Q.L[i].pf || 0, wl) });
  const R = (i) => ({ be: lerp(P.R[i].be, Q.R[i].be, w), fl: lerp(P.R[i].fl, Q.R[i].fl, w), ab: lerp(P.R[i].ab || 0, Q.R[i].ab || 0, w) });
  return { L: [L(0), L(1)], R: [R(0), R(1)], hip: { x: lerp(P.hip.x, Q.hip.x, w), y: lerp(P.hip.y, Q.hip.y, w) }, lean: lerp(P.lean || 0, Q.lean || 0, w), pr: lerp(P.pr || 0, Q.pr || 0, w), nk: lerp(P.nk || 0, Q.nk || 0, w), br: lerp(P.br || 0, Q.br || 0, w) };
};
// The kicks, as key poses at seconds from the moment the ball is struck (0). K: the kicking leg [th, sh, ft, pf]; S: the standing foot [x, knee bend],
// x from where the hips are at contact, or 'b' beside the ball; dh: the hips from where they are at contact; up: off the ground; pr: the hips turned towards
// the kick (+); aK, aO: the arm on the kicking side and the other one [be, fl, ab]. Poses from published studies of kicking
const KF = {
  // side-foot pass: a straight last stride, a short backswing with the hip and the foot turned out, the inside of the foot through the ball, a short follow-through
  pass: [
    { t: -.26, K: [-.22, -.7, 0, .3], S: [-.1, .85], dh: -.3, lean: .08, pr: -.2, aK: [.25, .6, 0], aO: [-.3, .6, .1] },
    { t: -.1, K: [-.32, -1.15, .7, .2], S: ['b', .4], dh: -.1, lean: .14, pr: -.6, aK: [.35, .5, .3], aO: [-.5, .4, .5] },
    { t: 0, K: [.3, .1, 1, 0], S: ['b', .62], dh: 0, lean: .14, pr: .3, aK: [-.15, .5, .35], aO: [.25, .45, .5] },
    { t: .1, K: [.6, .45, .8, 0], S: ['b', .5], dh: .08, lean: .12, pr: .5, aK: [-.3, .5, .3], aO: [.35, .5, .4] },
    { t: .24, K: [.2, -.1, .1, 0], S: ['b', .3], dh: .12, lean: .08, pr: .1, aK: [-.1, .6, .1], aO: [.1, .6, .1] },
  ],
  // instep drive: the last stride longer and from an angle, the standing foot planted beside the ball (knee 26° then 42°), the hip extended 29° and the knee
  // bent back, the hips turned back then through, the other arm out and back (the tension arc) then across, the trunk over the ball, a high follow-through
  // and landing on the kicking foot
  shot: [
    { t: -.32, K: [-.32, -.9, 0, .4], S: [-.3, 1], dh: -.5, lean: .14, pr: -.3, aK: [.45, .8, .1], aO: [-.55, .8, .2] },
    { t: -.12, K: [-.5, -2.1, .15, .9], S: ['b', .45], dh: -.25, lean: .1, pr: -1, aK: [.7, .5, .35], aO: [-1.15, .3, .75] },
    { t: 0, K: [.42, .1, .1, 1.1], S: ['b', .73], dh: 0, lean: .03, pr: .8, aK: [-.45, .45, .3], aO: [.55, .4, .55] },
    { t: .15, K: [1.2, 1.1, .05, 1], S: ['b', .4], dh: .25, up: .14, lean: -.1, pr: 1, aK: [-.9, .5, .25], aO: [.95, .5, .35] },
    { t: .32, K: [.3, .2, 0, .2], S: [.3, 1.1], dh: .5, lean: .12, pr: .3, aK: [-.2, .7, .1], aO: [.3, .7, .1] },
  ],
  // lofted (a cross, a long ball, a corner, a goal kick): as the drive, with the trunk back 13 to 17° at contact, the foot under the ball, the other arm up
  loft: [
    { t: -.34, K: [-.35, -.95, 0, .4], S: [-.32, 1], dh: -.55, lean: .1, pr: -.35, aK: [.5, .8, .1], aO: [-.6, .8, .25] },
    { t: -.13, K: [-.55, -2.15, .2, .9], S: ['b', .5], dh: -.28, lean: -.02, pr: -1, aK: [.75, .5, .4], aO: [-1.35, .25, .8] },
    { t: 0, K: [.5, .32, .2, .8], S: ['b', .75], dh: 0, lean: -.27, pr: .85, aK: [-.5, .45, .4], aO: [1.1, .3, .75] },
    { t: .17, K: [1.45, 1.4, .1, .7], S: ['b', .4], dh: .22, up: .1, lean: -.32, pr: 1, aK: [-1.05, .5, .3], aO: [1.5, .4, .6] },
    { t: .36, K: [.3, .2, 0, .2], S: [.25, 1.1], dh: .5, lean: .05, pr: .3, aK: [-.2, .7, .1], aO: [.4, .7, .1] },
  ],
  // a clearance: the lofted kick hit harder, a bigger swing and follow-through
  clear: [
    { t: -.3, K: [-.4, -1.05, 0, .4], S: [-.3, 1], dh: -.5, lean: .1, pr: -.4, aK: [.55, .8, .15], aO: [-.7, .8, .3] },
    { t: -.12, K: [-.62, -2.2, .1, .9], S: ['b', .5], dh: -.25, lean: 0, pr: -1, aK: [.85, .5, .45], aO: [-1.45, .25, .85] },
    { t: 0, K: [.55, .35, .1, .8], S: ['b', .78], dh: 0, lean: -.3, pr: .9, aK: [-.55, .45, .45], aO: [1.2, .3, .8] },
    { t: .16, K: [1.6, 1.55, .05, .6], S: ['b', .4], dh: .25, up: .14, lean: -.35, pr: 1, aK: [-1.2, .5, .35], aO: [1.6, .4, .6] },
    { t: .34, K: [.3, .2, 0, .2], S: [.25, 1.1], dh: .55, lean: .08, pr: .3, aK: [-.2, .7, .1], aO: [.4, .7, .1] },
  ],
  // a header: a crouch, the jump off both feet with the arms swung up, the trunk arched back in the air, then the trunk and the neck driving through the ball,
  // the arms pulled down, and the landing on bent knees
  head: [
    { t: -.5, K: [.5, -.4, 0, 0], S: [.2, 1.05], dh: 0, lean: .3, aK: [-.6, .6, .1], aO: [-.6, .6, .1] },
    { t: -.3, K: [.08, -.05, 0, .5], S: [.15, .15], dh: 0, up: .12, lean: .08, aK: [1.2, .5, .3], aO: [1.2, .5, .3] },
    { t: -.12, K: [.6, -.5, 0, .6], S: [.1, 1.25], dh: 0, up: .5, lean: -.42, nk: -.3, aK: [2, .4, .55], aO: [1.8, .4, .55] },
    { t: 0, K: [.45, -.45, 0, .6], S: [.15, 1.05], dh: 0, up: .55, lean: .3, nk: .35, aK: [.9, .6, .5], aO: [.7, .6, .5] },
    { t: .16, K: [.25, -.3, 0, .5], S: [.15, .7], dh: 0, up: .3, lean: .35, nk: .15, aK: [.2, .6, .3], aO: [.1, .6, .3] },
    { t: .34, K: [.5, -.38, 0, 0], S: [.2, .95], dh: 0, lean: .2, aK: [-.2, .6, .1], aO: [-.2, .6, .1] },
  ],
  // a throw-in: the ball over the head in both hands, both feet down; the trunk arched back with the hands behind the head, then the trunk and both arms
  // forward together, the ball let go about 30° above the horizontal
  throw: [
    { t: -.5, K: [.32, .28, 0, 0], S: [-.32, .12], dh: 0, lean: -.05, aK: [2.75, .5, .15], aO: [2.75, .5, .15] },
    { t: -.18, K: [.34, .25, 0, 0], S: [-.38, .25], dh: -.06, lean: -.38, nk: -.15, aK: [2.95, 1.25, .1], aO: [2.95, 1.25, .1] },
    { t: 0, K: [.3, .28, 0, 0], S: [-.3, .2], dh: .06, lean: .2, nk: .1, aK: [2.1, .15, .1], aO: [2.1, .15, .1] },
    { t: .2, K: [.3, .28, 0, 0], S: [-.3, .2], dh: .08, lean: .32, aK: [1.3, .2, .1], aO: [1.3, .2, .1] },
    { t: .45, K: [.22, .15, 0, 0], S: [-.22, .15], dh: .04, lean: .1, aK: [.3, .4, 0], aO: [-.2, .4, 0] },
  ],
};
// the drive, the lofted kick and the clearance further off balance, at the same key times: the kicking heel 0.34 to 0.39 units higher on the
// backswing, within 0.17 of the hips' height (the knee bent 102 to 103 degrees), the trunk over the ball as he plants (lean 0.22 to 0.3) and on it at
// contact (the drive 0.36; the lofted kick and the clearance still back, -0.08 and -0.1), and the free arm
// straight (elbow 0.06 to 0.12) and nearly its full length (ab 0.25 to 0.3), back and above the shoulder on the backswing, then flung up in front
// to 1.95 to 2.35 at contact and 2.5 to 2.85 on the follow-through. ?pose=old draws the first kicks.
const KF_G65 = {
  shot: [
    { t: -.32, K: [-.38, -1.1, 0, .45], S: [-.3, 1], dh: -.5, lean: .22, pr: -.35, aK: [.5, .75, .1], aO: [-.9, .45, .2] },
    { t: -.12, K: [-.6, -2.4, .15, .95], S: ['b', .5], dh: -.25, lean: .3, nk: .15, pr: -1.1, aK: [.85, .45, .3], aO: [-1.85, .12, .3] },
    { t: 0, K: [.42, .1, .1, 1.1], S: ['b', .85], dh: 0, lean: .36, nk: .3, pr: .8, aK: [-.6, .4, .25], aO: [1.95, .1, .3] },
    { t: .15, K: [1.2, 1.1, .05, 1], S: ['b', .45], dh: .25, up: .2, lean: .22, nk: .15, pr: 1, aK: [-1.15, .35, .2], aO: [2.5, .08, .25] },
    { t: .32, K: [.3, .2, 0, .2], S: [.3, 1.1], dh: .5, lean: .18, pr: .3, aK: [-.3, .7, .1], aO: [1, .5, .1] },
  ],
  loft: [
    { t: -.34, K: [-.4, -1.15, 0, .45], S: [-.32, 1], dh: -.55, lean: .18, pr: -.4, aK: [.5, .8, .1], aO: [-.95, .45, .2] },
    { t: -.13, K: [-.65, -2.45, .2, .95], S: ['b', .55], dh: -.28, lean: .22, nk: .12, pr: -1.1, aK: [.9, .45, .35], aO: [-1.95, .1, .3] },
    { t: 0, K: [.5, .32, .2, .8], S: ['b', .85], dh: 0, lean: -.08, nk: .2, pr: .85, aK: [-.65, .4, .3], aO: [2.25, .08, .3] },
    { t: .17, K: [1.45, 1.4, .1, .7], S: ['b', .45], dh: .22, up: .16, lean: -.14, pr: 1, aK: [-1.25, .35, .25], aO: [2.75, .06, .25] },
    { t: .36, K: [.3, .2, 0, .2], S: [.25, 1.1], dh: .5, lean: .1, pr: .3, aK: [-.3, .7, .1], aO: [1.1, .5, .1] },
  ],
  clear: [
    { t: -.3, K: [-.45, -1.25, 0, .45], S: [-.3, 1], dh: -.5, lean: .2, pr: -.45, aK: [.55, .8, .15], aO: [-1, .4, .2] },
    { t: -.12, K: [-.7, -2.48, .1, .95], S: ['b', .55], dh: -.25, lean: .24, nk: .12, pr: -1.15, aK: [1, .45, .35], aO: [-2.05, .1, .3] },
    { t: 0, K: [.55, .35, .1, .8], S: ['b', .88], dh: 0, lean: -.1, nk: .2, pr: .9, aK: [-.7, .4, .3], aO: [2.35, .08, .3] },
    { t: .16, K: [1.6, 1.55, .05, .6], S: ['b', .45], dh: .25, up: .2, lean: -.16, pr: 1, aK: [-1.35, .35, .25], aO: [2.85, .06, .25] },
    { t: .34, K: [.3, .2, 0, .2], S: [.25, 1.1], dh: .55, lean: .12, pr: .3, aK: [-.3, .7, .1], aO: [1.1, .5, .1] },
  ],
};
if (!OLD_POSE) Object.assign(KF, KF_G65);
for (const k of ['pass', 'shot', 'loft', 'clear', 'head']) { const K = KF[k], a = Math.min(1, .2 / -K[0].t), b = Math.min(1, .25 / K[K.length - 1].t); for (const q of K) q.t *= q.t < 0 ? a : b } // each kick's tempo: its first key 0.2 s before contact, its last 0.25 s after
// the keeper's distribution. An overarm throw (the stride, the ball taken back behind the head, the trunk turning through, the arm over the top and
// the release above and ahead of the head); a roll (down on the front knee, the ball let go along the ground ahead of the front foot);
// a kick from the hands (the ball held out, dropped, met with the laces at shin height, a high follow-through)
KF.hurl = [
  { t: -.45, K: [.35, .25, 0, 0], S: [-.35, .3], dh: -.1, lean: -.05, pr: -.3, aK: [1, 1.4, .1], aO: [.9, 1.3, .1] },
  { t: -.2, K: [.5, .3, 0, 0], S: [-.45, .35], dh: -.15, lean: -.25, pr: -.8, aK: [3.6, 1.3, .15], aO: [1.6, .2, .3] },
  { t: 0, K: [.45, .3, 0, 0], S: [-.4, .3], dh: .1, lean: .25, pr: .6, aK: [2.6, .15, .1], aO: [.4, .6, .3] },
  { t: .2, K: [.4, .35, 0, 0], S: [-.3, .5], dh: .2, lean: .45, pr: .8, aK: [.6, .3, .15], aO: [-.3, .6, .2] },
  { t: .45, K: [.25, .2, 0, 0], S: [-.2, .2], dh: .15, lean: .1, pr: .1, aK: [.2, .4, 0], aO: [-.1, .4, 0] },
];
KF.roll = [
  { t: -.45, K: [.3, .2, 0, 0], S: [-.25, .3], lean: .1, aK: [1, 1.4, .1], aO: [.9, 1.3, .1] },
  { t: -.2, K: [.9, -.2, 0, 0], S: [-.5, 1.2], dh: -.1, lean: .55, aK: [-.7, .2, .05], aO: [.7, .4, .3] },
  { t: 0, K: [1, -.3, 0, 0], S: [-.55, 1.35], lean: .7, aK: [.35, .1, .05], aO: [.6, .5, .3] },
  { t: .2, K: [.9, -.2, 0, 0], S: [-.5, 1.2], dh: .05, lean: .55, aK: [1.2, .15, .05], aO: [.4, .5, .2] },
  { t: .45, K: [.3, .2, 0, 0], S: [-.25, .3], lean: .15, aK: [.2, .4, 0], aO: [-.1, .4, 0] },
];
KF.punt = [
  { t: -.4, K: [-.2, -.6, 0, .4], S: [-.3, .9], dh: -.5, lean: .1, aK: [.95, 1.3, .1], aO: [.9, 1.35, .1] },
  { t: -.15, K: [-.6, -2, .1, .9], S: ['b', .45], dh: -.25, lean: 0, pr: -.6, aK: [.8, .4, .45], aO: [-.9, .3, .6] },
  { t: 0, K: [.8, .6, .05, 1], S: ['b', .7], dh: 0, lean: -.25, pr: .7, aK: [-.5, .4, .45], aO: [1.1, .3, .7] },
  { t: .18, K: [1.7, 1.6, 0, .8], S: ['b', .3], dh: .3, up: .2, lean: -.35, pr: 1, aK: [-1.1, .5, .3], aO: [1.5, .4, .6] },
  { t: .4, K: [.3, .2, 0, .2], S: [.25, 1.1], dh: .55, lean: .08, pr: .3, aK: [-.2, .7, .1], aO: [.4, .7, .1] },
];
const HOLD_POSE = KF.throw[0]; // the thrower waiting with the ball over his head
function keyPose(K, s, bx, far) { // the kick K at s seconds from contact, for a ball bx ahead of him on the screen; far: he kicks with the far leg
  let i = 0; while (i < K.length - 2 && s > K[i + 1].t) i++;
  const a = K[i], b = K[i + 1], u = sm01(clamp((s - a.t) / (b.t - a.t), 0, 1)), L = (p, q) => lerp(p, q, u), V = (p, q) => p.map((x, j) => lerp(x, q[j], u));
  const kc = K.find((q) => q.t === 0), reach = Math.sin(kc.K[0]) * PE.th + Math.sin(kc.K[1]) * PE.sh, hc = K === KF.head ? bx - .75 : K === KF.throw || K === KF.hurl || K === KF.roll ? 0 : bx - reach; // the hips at contact: the foot (or the forehead) meets the ball
  const hx = hc + L(a.dh || 0, b.dh || 0), Kk = V(a.K, b.K), sx = (q) => (q.S[0] === 'b' ? bx - .12 : hc + q.S[0]), Sx = L(sx(a), sx(b)), Sk = L(a.S[1], b.S[1]);
  const dS = Sx - hx, dl = legLen(Sk), Sl = { ...ik(dS, Math.sqrt(Math.max(.05, dl * dl - dS * dS))), ft: 0, pf: 0 }, Kl = { th: Kk[0], sh: Kk[1], ft: Kk[2], pf: Kk[3] };
  const aK = V(a.aK, b.aK), aO = V(a.aO, b.aO), ar = (q) => ({ be: q[0], fl: q[1], ab: q[2] }), pr = L(a.pr || 0, b.pr || 0);
  const P = { L: far ? [Sl, Kl] : [Kl, Sl], R: far ? [ar(aO), ar(aK)] : [ar(aK), ar(aO)], hip: { x: hx, y: 0 }, lean: L(a.lean || 0, b.lean || 0), pr: far ? -pr : pr, nk: L(a.nk || 0, b.nk || 0), br: 0 };
  return onGround(P, L(a.up || 0, b.up || 0));
}
// the arms of a foul from behind: both out at the other's back (push), or one arm out holding his shirt and the trunk back (pull)
const ARMS_FOUL = { push: { R: [{ be: 1.5, fl: .12, ab: .2 }, { be: 1.4, fl: .18, ab: .25 }], lean: .3 }, pull: { R: [{ be: 1.35, fl: .1, ab: .1 }, { be: -.35, fl: .6, ab: 0 }], lean: -.2 }, fall: { R: [{ be: 2.1, fl: .25, ab: .2 }, { be: 1.9, fl: .25, ab: .3 }] } };
const armsBlend = (P, Q, w) => ({ ...P, R: [0, 1].map((i) => ({ be: lerp(P.R[i].be, Q.R[i].be, w), fl: lerp(P.R[i].fl, Q.R[i].fl, w), ab: lerp(P.R[i].ab || 0, Q.R[i].ab || 0, w) })), lean: Q.lean === undefined ? P.lean : lerp(P.lean || 0, Q.lean, w) });
const LUNGE_POSE = { L: [{ th: .7, sh: .78 }, { th: .3, sh: -.9 }], R: [{ be: -1.1, fl: .35 }, { be: 1.3, fl: .35 }], hip: { x: 0, y: 0 }, lean: .5 }; // the near leg out straight at the ball, the far one bent under him, the arms out
// a sliding tackle, in the frame of the body leaning back on the ground (tiltOf): the near leg along the ground at the ball, the far one bent under him,
// the near hand down behind him and the other arm up
const SLIDE_POSE = { L: [{ th: .22, sh: .28, pf: .6 }, { th: -.15, sh: -1.75 }], R: [{ be: -1.5, fl: .15 }, { be: 1.1, fl: .5 }], hip: { x: 0, y: 0 }, lean: 0 };
// the goalkeeper. READY_POSE, the set stance as the opponents bring the ball into his third, before a shot and at a penalty: knees bent about 60
// degrees, the trunk forward, on the balls of the feet, the hands out in front at the waist. CATCH_P: the hands behind the ball in
// front of the chest; off both feet with the arms up for a high ball; down on one knee, scooping up a low one
const READY_POSE = { L: [{ ...ik(.34, 2.33), ft: 0, pf: .15 }, { ...ik(-.3, 2.33), ft: 0, pf: .25 }], R: [{ be: .55, fl: 1, ab: .5 }, { be: .45, fl: 1.05, ab: .5 }], hip: { x: 0, y: -2.33 }, lean: .36, pr: 0, nk: -.3, br: 0 };
const CATCH_P = {
  chest: { L: [{ ...ik(.3, 2.5), ft: 0, pf: 0 }, { ...ik(-.3, 2.5), ft: 0, pf: .2 }], R: [{ be: .55, fl: 1.1, ab: .1 }, { be: .5, fl: 1.15, ab: .1 }], hip: { x: 0, y: 0 }, lean: .1, pr: 0, nk: .15, br: 0 },
  high: { L: [{ th: .3, sh: .08, ft: 0, pf: .8 }, { th: -.08, sh: -.3, ft: 0, pf: .8 }], R: [{ be: 2.8, fl: .15, ab: .1 }, { be: 2.7, fl: .2, ab: .1 }], hip: { x: 0, y: 0 }, lean: -.05, pr: 0, nk: -.35, br: 0, up: .6 },
  low: { L: [{ th: 1.35, sh: -.4, ft: 0, pf: 0 }, { th: .1, sh: -1.45, ft: 0, pf: .9 }], R: [{ be: .25, fl: .15, ab: .2 }, { be: .2, fl: .2, ab: .2 }], hip: { x: 0, y: 0 }, lean: .7, pr: 0, nk: .3, br: 0 },
};
// the arms alone: a wall's hands in front of the body; a scorer's arms up; the referee pointing the way of the free kick, holding a card up; the assistant's flag up
const ARMS = { wall: [{ be: .3, fl: 1.55 }, { be: .25, fl: 1.6 }], cheer: [{ be: 2.55, fl: .25, ab: .45 }, { be: 2.45, fl: .3, ab: .45 }], point: [{ be: 1.75, fl: .05 }, null], card: [{ be: 3.0, fl: .05, ab: .1 }, null], flag: [{ be: 2.95, fl: .08, ab: .1 }, null] };
const armsTo = (P, R, w) => (w <= .01 ? P : { ...P, R: P.R.map((q, i) => (R[i] ? { be: lerp(q.be, R[i].be, w), fl: lerp(q.fl, R[i].fl, w), ab: lerp(q.ab || 0, R[i].ab || 0, w) } : q)) });
function handsOf(P) { // the hands of a pose as drawPose draws them: x ahead of the point under him, y above the ground; near: the near hand, in the pose's own frame
  const lean = P.lean || 0, pr = P.pr || 0, sh = { x: P.hip.x + Math.sin(lean) * PE.torso, y: P.hip.y - Math.cos(lean) * PE.torso - (P.br || 0) };
  const hd = (S, q) => { const m = 1 - .5 * (q.ab || 0), el = { x: S.x + Math.sin(q.be) * PE.up * m, y: S.y + Math.cos(q.be) * PE.up * m }; return { x: el.x + Math.sin(q.be + q.fl) * PE.fo * m, y: el.y + Math.cos(q.be + q.fl) * PE.fo * m } };
  const a = hd({ x: sh.x - .14 * pr, y: sh.y }, P.R[0]), b = hd({ x: sh.x + .14 * pr, y: sh.y }, P.R[1]);
  return { x: (a.x + b.x) / 2, y: -(a.y + b.y) / 2, near: a };
}
// where the ball meets his hands in each catch: d ahead of his feet across the screen, h the ball's height (drawn 0.63 above its point)
const CATCH_AT = Object.fromEntries(Object.entries(CATCH_P).map(([k, P]) => { const q = handsOf(onGround({ ...P, hip: { x: 0, y: 0 } }, P.up || 0)); return [k, { d: Math.max(.6, q.x), h: Math.max(0, q.y - .63) }] }));
// his feet for a catch: d to the side of the ball across the screen, so the ball is drawn in his hands; he faces the way the shot came (past: beyond the line)
// the taker of a restart picks up a ball resting beyond the line within PICK_R of his spot: down to it (PICK_POSE, the hands at the ball), up with
// it in his hands at his chest, a walk to the spot, then the ball over his head for a throw-in or down on the spot for a kick. A ball on its spot already
// (a free kick) or brought back from further away is lifted and put down again before the kick. PICK_AT: where the hands are in the crouch
const PICK_POSE = { L: [{ ...ik(.45, 1.55), ft: 0, pf: .1 }, { ...ik(-.35, 1.55), ft: 0, pf: .35 }], R: [{ be: .35, fl: .1, ab: .25 }, { be: .3, fl: .12, ab: .25 }], hip: { x: 0, y: -1.55 }, lean: 1.05, pr: 0, nk: .35, br: 0 };
const PICK_AT = (() => { const q = handsOf(onGround({ ...PICK_POSE, hip: { x: 0, y: 0 } })); return { d: Math.max(.5, q.x), h: Math.max(0, q.y - .63) } })();
// the clone on the ball, running with it or going past a man, bent over it: the trunk 0.15 further forward, the head down 0.18 over the ball
// and the near arm out for balance, his legs and far arm on the stride; in over 0.2 s, out over 0.25 s, and only as much as he is moving.
const DRIB_P = { lean: .15, nk: .18, arm: { be: 1.15, fl: .3, ab: .45 } };
const dribPose = (P, w) => (w <= .01 ? P : { ...P, lean: (P.lean || 0) + DRIB_P.lean * w, nk: (P.nk || 0) + DRIB_P.nk * w, R: [{ be: lerp(P.R[0].be, DRIB_P.arm.be, w), fl: lerp(P.R[0].fl, DRIB_P.arm.fl, w), ab: lerp(P.R[0].ab || 0, DRIB_P.arm.ab, w) }, P.R[1]] });
// the chest control: the trunk back and the chest out to meet the ball, the knees bent, the near arm up and the far one out behind for
// balance, the head down on the ball. It is judged on the screen, as the ball and the clone are drawn: a point (x, y, h) is drawn x − y across
// and (x + y) / 2 − h down (proj), the ball's centre 0.63 above its point (ballDisc; the camera never comes closer than cam.sMin, so the
// 4.2 px floor of its radius never applies), so a ball 1 unit further from the camera than he is is drawn 1 unit higher than its height.
// A ball in the air played to a clone is taken on the chest when its drawn centre comes down to CC_UP above his feet (the front of the
// chest in CHEST_POSE is drawn 3.64 above them) CC_A[0] to CC_A[1] ahead of them on the side he faces, no more than CC_D from him on the
// ground; when in the CC_PRE s before, it was never behind CC_A[0] - .05 (it comes from in front of him, not over his shoulder or his head);
// when it is then down within CC_LAND s, within CC_FEET of him and not behind him, and stays down until he plays it or CC_STAY s have
// passed (no bounce on); and when he plays it no sooner than CC_FREE s after (not first time) and has not just played it. Each frame looks
// CC_IN s ahead on the ball's own path (ballAt) and on his (as he moved in the last frame, and his step in to the ball once it is down:
// approachStep), so the pose, in over 0.1 s, is full as the ball meets the chest; held until the ball drops below his waist, out over
// 0.3 s. A ball from behind him is left to his feet: turned to it, he would have it land behind his heels. Not a keeper
const CC_UP = 3.7, CC_A = [.3, 1.1], CC_D = 1.8, CC_IN = .12, CC_PRE = .15, CC_LAND = .4, CC_FEET = 1.6, CC_STAY = .5, CC_FREE = .3;
// the ball's centre (BALL_C above its point, its height as drawn over its shadow) must meet him between his waist and his shoulders
const BALL_C = .63, CC_WAIST = PE.th + PE.sh, CC_SHOULDER = CC_WAIST + PE.torso;
const CHEST_POSE = { L: [{ ...ik(.3, 2.36), ft: 0, pf: .15 }, { ...ik(-.28, 2.36), ft: 0, pf: .3 }], R: [{ be: 2.65, fl: .15, ab: .15 }, { be: -1.05, fl: .35, ab: .45 }], hip: { x: .1, y: -2.36 }, lean: -.34, pr: .1, nk: .3, br: .06 };
const drawnRel = (b, p, fs) => ({ up: b.h + .63 - ((b.x + b.y) - (p.x + p.y)) / 2, a: ((b.x - b.y) - (p.x - p.y)) * fs, d: Math.hypot(b.x - p.x, b.y - p.y) }); // the ball as drawn against a clone at p facing fs: its centre above his feet and ahead of them, and how far from him on the ground
function chestRecv(seg, u) { // the clone a ball in the air is on its way to
  if (!seg || B.gone || B.h < 1) return null;
  const el = u * (seg.t1 - seg.t0);
  const f = seg.type === 'travel' && seg.recv && !seg.carry ? fig(seg.recv)
    : seg.type === 'pass' && seg.recv && !seg.head ? fig(seg.recv)
    : seg.type === 'restart' && seg.dlv && seg.dlv.recv ? fig(seg.dlv.recv)
    : seg.type === 'contest' && seg.tp && seg.act && el < (seg.tk || 0) + seg.tp ? fig(seg.ca || seg.act.a) : null;
  if (!f || f.lying || inGoal(f)) return null;
  return f;
}
function chestPlan(f) { // the ball meets his chest as drawn within CC_IN s, as a chest control: when it meets it and when it is down, else null
  const fs = sgn(f.fa ?? f.face), at = (t) => { const e = evalAt(t); return ballAt(e.seg, e.u) };
  const path = [{ x: f.x, y: f.y }]; // where he will be, frame by frame: on his way as he moved in the last frame, and stepping in to the ball once it is down (kickApproach)
  const me = (t) => {
    if (t <= tau) { const dt = Math.max(t - tau, -CC_PRE); return { x: f.x + f._cv.x * dt, y: f.y + f._cv.y * dt } }
    const n = Math.round((t - tau) * 60);
    while (path.length <= n) { const i = path.length, p = path[i - 1], k = i <= 15 ? 1 / 60 : 0, q = { x: p.x + f._cv.x * k, y: p.y + f._cv.y * k }, m = approachStep(f, q, at(tau + i / 60), tau + i / 60, 1 / 60); path.push(m ? { x: q.x + m.x, y: q.y + m.y } : q) }
    return path[n];
  };
  const t1 = tau + CC_IN, b1 = at(t1);
  if (b1.gone || drawnRel(B, f, fs).up <= CC_UP || drawnRel(b1, me(t1), fs).up > CC_UP) return null; // it comes down through the chest's height in the next CC_IN s
  let tc = t1; for (let t = tau + 1 / 60; t < t1; t += 1 / 60) if (drawnRel(at(t), me(t), fs).up <= CC_UP) { tc = t; break }
  const c = drawnRel(at(tc), me(tc), fs); if (c.a < CC_A[0] || c.a > CC_A[1] || c.d > CC_D) return null;
  const hc = at(tc).h + BALL_C; if (hc < CC_WAIST || hc > CC_SHOULDER) return null; // drawn at his chest and at its height too: a low ball further from the camera is drawn as high, and goes to his feet
  for (let t = tc - CC_PRE; t < tc; t += 1 / 60) if (drawnRel(at(t), me(t), fs).a < CC_A[0] - .05) return null; // from in front of him
  let nk = Infinity; for (const k of f.kicks || []) { if (k.t > tc - .15 && k.t < tc + CC_FREE) return null; if (k.t >= tc + CC_FREE) { nk = k.t; break } } // he heads it, or plays it first time
  let tl = null, tw = null;
  for (let t = tc; t <= Math.min(tc + CC_STAY, nk); t += 1 / 60) {
    const b = at(t); if (b.gone) return null;
    if (tw === null && b.h + BALL_C < CC_WAIST) tw = Math.max(tc, t - 1 / 60); // the last step with the ball above his waist: a frame between the two steps would draw it below
    if (tl === null) { if (b.h < .05) { const q = drawnRel(b, me(t), fs); if (t - tc > CC_LAND || q.d > CC_FEET || q.a < -.2) return null; tl = t } }
    else if (b.h > .8) return null; // it bounces on
  }
  return tl === null ? null : { tc, tl, tw: tw ?? tl };
}
function chestState(f, rv, seg, vx, vy) {
  f._cv = { x: vx, y: vy };
  if (f === rv && f._chSeg !== seg) { const p = chestPlan(f); if (p) { f._chSeg = seg; f.chestAt = tau; f.chestTc = p.tc; f.chestEnd = p.tw } } // held until the ball drops below his waist, then out
  f.chestT = f.chestAt !== undefined && tau >= f.chestAt && tau < f.chestEnd ? 1 : 0;
}
const TH_FOLLOW = [.35, 1.1], TH_FOLLOW_M = 3; // from the arms coming down to about a second after the throw
const PICK_R = 8, PICK_T = .3, RAISE_T = .25, PLACE_T = .3, PLACE_H = .8, V_PICK = 10, CARRY_H = CATCH_AT.chest.h; // V_PICK: a walk with the ball in his hands, units a second
const PLACE_K = new Set(['corner', 'goal-kick', 'free-kick']);
const catchFeet = (E, s) => { const past = s === 0 ? -1 : 1, d = CATCH_AT[E.ck].d; return { x: E.x - past * d / 2, y: E.y + past * d / 2 } };
function poseOf(f) {
  let P = gaitPose(f);
  const lu = f.slide > .02 || f.dive > .02 ? 0 : f.lunge || 0, busy = f.lying || f.dive > .02 || f.slide > .02 || lu > .02;
  if (!busy && (f.ready || 0) > .01) { const k = clamp((f.ga || 0) / .3, 0, 1); P = onGround(blendPose(P, READY_POSE, f.ready, f.ready * (1 - .65 * k))) } // on the move his legs still step
  if (!OLD_POSE && !busy && (f.dribA || 0) > .01) P = dribPose(P, Math.min(1, f.dribA) * clamp((f.ga || 0) / .5, 0, 1)); // bent over the ball he runs with
  if (!OLD_POSE && !busy && (f.chestA || 0) > .01) { const w = Math.min(1, f.chestA), k = clamp((f.ga || 0) / .3, 0, 1); P = onGround(blendPose(P, CHEST_POSE, w, w * (1 - .5 * k))) } // the chest control; on the move his legs still step
  if (!busy && (f.holdA || 0) > .01) P = blendPose(P, keyPose(KF.throw, KF.throw[0].t, 0, false), f.holdA);
  if (!busy && f.kw > .01 && f.kq) { const kk = f.kq, far = kickFar(f, sgn(f.fa ?? f.face)); P = blendPose(P, keyPose(KF[kk.kind], f.ks, f._kbx ?? .9, kk.kind === 'head' || kk.kind === 'throw' || kk.kind === 'hurl' || kk.kind === 'roll' ? false : far), f.kw) } // facing right, his right side is the near one
  if (!busy && (f.push || 0) > .01) P = armsBlend(P, ARMS_FOUL[f.pushQ === 'pull' ? 'pull' : 'push'], Math.min(1, f.push));
  if (f.lying && f.lyDir) P = armsBlend(P, ARMS_FOUL.fall, 1); // falling forward, the arms out to break the fall
  if (!busy && (f.catchA || 0) > .01 && f.catchK) { const Q = CATCH_P[f.catchK], w = Math.min(1, f.catchA); P = onGround(blendPose(P, { ...Q, hip: { x: 0, y: P.hip.y } }, w), (Q.up || 0) * w) }
  if (!busy && (f.pickA || 0) > .01) P = onGround(blendPose(P, PICK_POSE, Math.min(1, f.pickA))); // down to a ball on the ground, to pick it up or put it down
  if (!busy && (f.heldA || 0) > .01 && !(f.kw > .3)) P = armsTo(P, CATCH_P.chest.R, f.heldA * (1 - Math.min(1, f.pickA || 0))); // the ball held into his body
  if ((f.sigA || 0) > .01 && f.sig) P = armsTo(P, ARMS[f.sig], f.sigA);
  if (lu > .02) P = blendPose(P, onGround({ ...LUNGE_POSE, L: LUNGE_POSE.L.map((l) => ({ ...l })), hip: { x: 0, y: 0 } }), Math.min(1, lu));
  if (f.slide > .02) P = blendPose(P, onGround({ ...SLIDE_POSE, hip: { x: 0, y: 0 } }), Math.min(1, f.slide));
  if (f.dive > .02) { const w = Math.min(1, f.dive * 1.6), Q = onGround({ L: [{ th: .12, sh: .05, pf: .8 }, { th: -.1, sh: -.25, pf: .8 }], R: [{ be: Math.PI - .18, fl: .08 }, { be: Math.PI + .18, fl: .08 }], hip: { x: 0, y: 0 }, lean: 0 }); P = blendPose(P, Q, w) } // a diving keeper stretches both arms past the head
  return P;
}
function drawPose(c, kit, gk, P, px = 10, look = null, tone = null) {
  useSkin(tone || (look && look.skinTone));
  const [L1, L2] = P.L, hip = P.hip, lean = P.lean || 0, pr = P.pr || 0, br = P.br || 0;
  const H1 = { x: hip.x + .2 * pr, y: hip.y }, H2 = { x: hip.x - .2 * pr, y: hip.y }; // the hips turned: the near hip forward, the far one back
  const kn = (Hp, l) => ({ x: Hp.x + Math.sin(l.th) * PE.th, y: Hp.y + Math.cos(l.th) * PE.th }), ft = (Kp, l) => ({ x: Kp.x + Math.sin(l.sh) * PE.sh, y: Kp.y + Math.cos(l.sh) * PE.sh });
  const K1 = kn(H1, L1), F1 = ft(K1, L1), K2 = kn(H2, L2), F2 = ft(K2, L2);
  const sh = { x: hip.x + Math.sin(lean) * PE.torso, y: hip.y - Math.cos(lean) * PE.torso - br }, nl = lean + (P.nk || 0), head = { x: sh.x + Math.sin(nl) * PE.neck + .06, y: sh.y - Math.cos(P.nk || 0) * PE.neck };
  const S1 = { x: sh.x - .14 * pr, y: sh.y }, S2 = { x: sh.x + .14 * pr, y: sh.y }; // and the shoulders the other way
  const arm = (S, q) => { const m = 1 - .5 * (q.ab || 0), el = { x: S.x + Math.sin(q.be) * PE.up * m, y: S.y + Math.cos(q.be) * PE.up * m }; return { S, el, hd: { x: el.x + Math.sin(q.be + q.fl) * PE.fo * m, y: el.y + Math.cos(q.be + q.fl) * PE.fo * m } } }; // an arm out to the side is seen shorter
  const A1 = arm(S1, P.R[0]), A2 = arm(S2, P.R[1]);
  const sleeveF = kit._sf || (kit._sf = shade(kit.sleeve, .62)), sockF = kit._kf || (kit._kf = shade(kit.socks, .62)), hemC = kit._hf || (kit._hf = shade(kit.shorts, .55));
  const armDraw = (a, near) => {
    c.fillStyle = near ? E_SKIN : E_SKIN_F; c.beginPath(); addQuad(c, a.S, a.el, .28, .24); addQuad(c, a.el, a.hd, .24, .17); c.fill();
    ngon(c, a.el.x, a.el.y, .125, 8, Math.PI / 8); c.fill(); // the elbow, filled on its own, so a bent arm shows no notch
    quadE(c, near ? kit.sleeve : sleeveF, a.S, midE(a.S, a.el, .55), .34, .3);
    c.fillStyle = gk ? (near ? '#f1efe7' : '#bdb8c8') : (near ? E_SKIN : E_SKIN_F); ngon(c, a.hd.x, a.hd.y, gk ? .24 : .15, 4, Math.PI / 4); c.fill();
  };
  const legDraw = (Hp, Kp, Fp, l, near) => {
    c.fillStyle = near ? E_SKIN_S : E_LEG_F; c.beginPath(); addQuad(c, Hp, Kp, .44, .32); addQuad(c, Kp, Fp, .32, .22); c.fill();
    ngon(c, Kp.x, Kp.y, .165, 8, Math.PI / 8); c.fill(); // the knee, filled on its own, so a bent leg shows no notch
    quadE(c, near ? kit.socks : sockF, midE(Kp, Fp, .42), Fp, .36, .26);
    // the boot: flat on the ground, else square to the shin with the toes pointed by pf; turned out (ft) it is seen end-on, shorter
    const an = (P.flat ? 0 : (-l.sh + (l.pf || 0)) * clamp((-Fp.y - .1) / .25, 0, 1)) + (l.tilt || 0), k = 1 - .6 * (l.ft || 0), co = Math.cos(an), si = Math.sin(an);
    const B4 = [-.16 * k, -.2, .42 * k, -.08, .44 * k, .06, -.18 * k, .06], pts = []; for (let i = 0; i < 8; i += 2) pts.push(Fp.x + B4[i] * co - B4[i + 1] * si, Fp.y + B4[i] * si + B4[i + 1] * co);
    c.fillStyle = near ? '#0e0c18' : '#07060c'; poly(c, pts); c.fill();
  };
  armDraw(A2, false); legDraw(H2, K2, F2, L2, false); legDraw(H1, K1, F1, L1, true);
  // the head is scaled about the base of the skull, so that a far camera still shows it E_MIN_HEAD_PX tall
  const g = Math.max(1, E_MIN_HEAD_PX / (E_HEAD * px)), hr = E_R * g, ny = head.y + .6 * E_R;
  const HP = (a) => { const p = []; for (let i = 0; i < a.length; i += 2) p.push(head.x + a[i] * hr, ny + (a[i + 1] - .6) * hr); return p };
  quadE(c, E_SKIN_S, { x: sh.x + .02, y: sh.y + .04 }, { x: head.x - .18 * hr, y: ny - .05 * hr }, .3, .28); // the neck
  const torso = [sh.x - .42, sh.y - .05, sh.x + .38, sh.y + .02, hip.x + .32, hip.y - .22, hip.x - .36, hip.y - .22];
  const shorts = [hip.x - .38, hip.y - .3, hip.x + .36, hip.y - .32, hip.x + .42, hip.y + .38, hip.x + .02, hip.y + .3, hip.x - .42, hip.y + .38];
  c.fillStyle = kit.shorts; poly(c, shorts); c.fill();
  c.fillStyle = kit.shirt; poly(c, torso); c.fill();
  // the shadow the shirt's hem casts on the shorts under the floodlights, so shorts and shirt stay apart in a kit of one colour
  c.save(); poly(c, shorts); c.clip(); c.fillStyle = hemC; poly(c, [hip.x - .5, hip.y - .22, hip.x + .5, hip.y - .22, hip.x + .5, hip.y - .05, hip.x - .5, hip.y - .05]); c.fill(); c.restore();
  if (kit.pat !== 'plain') { // the real kit's pattern, clipped to the torso, with no outline round it; in profile the halves split front and back
    c.save(); poly(c, torso); c.clip(); c.fillStyle = kit.p2;
    const x0 = Math.min(sh.x, hip.x) - .7, x1 = Math.max(sh.x, hip.x) + .7, y0 = Math.min(sh.y, hip.y) - .2, y1 = Math.max(sh.y, hip.y);
    if (kit.pat === 'stripes') { const w = .9 / (kit.n || 3); for (let x = x0 + w; x < x1; x += 2 * w) { c.fillRect(x, y0, w, y1 - y0) } }
    else if (kit.pat === 'hoops') { const h = (y1 - y0) / 5; for (let y = y0 + h; y < y1; y += 2 * h) c.fillRect(x0, y, x1 - x0, h) }
    else if (kit.pat === 'halves') { poly(c, [x0, y0, (sh.x + hip.x) / 2, y0, (sh.x + hip.x) / 2, y1, x0, y1]); c.fill() }
    else if (kit.pat === 'sash') { poly(c, [sh.x + .1, y0, sh.x + .6, y0, hip.x - .1, y1, hip.x - .6, y1]); c.fill() }
    c.restore();
  }
  c.fillStyle = E_EDGE; poly(c, [torso[0], torso[1], torso[2], torso[3], torso[2] - .06, torso[3] + .12, torso[0] + .1, torso[1] + .12]); c.fill(); // the floodlights on the shoulders
  c.fillStyle = E_SKIN; poly(c, HP(E_SKULL)); c.fill();
  c.fillStyle = E_SKIN_S; c.beginPath(); for (const a of E_JAW) { const p = HP(a); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath() } c.fill();
  drawHead(c, HP, look);
  armDraw(A1, true);
}
// a throw-in thrown mostly up or down the screen is drawn from the front (towards the camera) or from behind (away from it): the rig as drawPose
// has it, with its forward axis turned into depth. The camera looks down at 30°, so a point FV ahead of him shows FV lower on the screen when he faces
// the camera and FV higher when his back is to it. His sides are left and right; the hands close in on the ball as the arms go forward or up
const FV = .5, VIEW_T = .12;
function drawPoseFront(c, kit, gk, P, px, back, look = null) {
  useSkin(look && look.skinTone);
  const kf = back ? -FV : FV, hip = P.hip, lean = P.lean || 0, br = P.br || 0, Y = (q) => q.y + kf * q.x;
  const sh = { x: hip.x + Math.sin(lean) * PE.torso, y: hip.y - Math.cos(lean) * PE.torso - br }, head = { x: sh.x + Math.sin(lean + (P.nk || 0)) * PE.neck, y: sh.y - Math.cos(P.nk || 0) * PE.neck };
  const hy = Y(hip), sy = Y(sh);
  const leg = (l, sd) => { const K = { x: hip.x + Math.sin(l.th) * PE.th, y: hip.y + Math.cos(l.th) * PE.th }, F = { x: K.x + Math.sin(l.sh) * PE.sh, y: K.y + Math.cos(l.sh) * PE.sh }; return { H: { x: sd * .2, y: hy }, K: { x: sd * .22, y: Y(K) }, F: { x: sd * .24, y: Y(F) }, z: kf * K.x } };
  const arm = (q, sd) => {
    const m = 1 - .5 * (q.ab || 0), el = { x: sh.x + Math.sin(q.be) * PE.up * m, y: sh.y + Math.cos(q.be) * PE.up * m }, hd = { x: el.x + Math.sin(q.be + q.fl) * PE.fo * m, y: el.y + Math.cos(q.be + q.fl) * PE.fo * m };
    const w = sm01(clamp((1 - Math.cos(q.be)) / 1.4, 0, 1));
    return { S: { x: sd * .5, y: sy }, el: { x: sd * lerp(.62, .58, w), y: Y(el) }, hd: { x: sd * lerp(.66, .42, w), y: Y(hd) }, front: kf * (hd.x - sh.x) > 0 };
  };
  const A = [arm(P.R[0], -1), arm(P.R[1], 1)], Lg = [leg(P.L[0], -1), leg(P.L[1], 1)].sort((a, b) => a.z - b.z);
  const armDraw = (a) => {
    c.fillStyle = E_SKIN; c.beginPath(); addQuad(c, a.S, a.el, .28, .24); addQuad(c, a.el, a.hd, .24, .17); c.fill();
    ngon(c, a.el.x, a.el.y, .125, 8, Math.PI / 8); c.fill();
    quadE(c, kit.sleeve, a.S, midE(a.S, a.el, .55), .34, .3);
    c.fillStyle = gk ? '#f1efe7' : E_SKIN; ngon(c, a.hd.x, a.hd.y, gk ? .24 : .15, 4, Math.PI / 4); c.fill();
  };
  for (const a of A) if (!a.front) armDraw(a);
  for (const g of Lg) {
    c.fillStyle = E_SKIN_S; c.beginPath(); addQuad(c, g.H, g.K, .44, .32); addQuad(c, g.K, g.F, .32, .22); c.fill();
    ngon(c, g.K.x, g.K.y, .165, 8, Math.PI / 8); c.fill();
    quadE(c, kit.socks, midE(g.K, g.F, .42), g.F, .36, .26);
    c.fillStyle = '#0e0c18'; poly(c, [g.F.x - .17, g.F.y - .16, g.F.x + .17, g.F.y - .16, g.F.x + .2, g.F.y + .08, g.F.x - .2, g.F.y + .08]); c.fill(); // the boot end-on
  }
  const g = Math.max(1, E_MIN_HEAD_PX / (E_HEAD * px)), hr = E_R * g, hc = Y(head);
  quadE(c, E_SKIN_S, { x: 0, y: sy + .04 }, { x: 0, y: hc + .7 * hr }, .3, .28); // the neck
  const torso = [-.52, sy - .04, .52, sy - .04, .4, hy - .22, -.4, hy - .22];
  const shorts = [-.42, hy - .3, .42, hy - .3, .46, hy + .4, .03, hy + .28, -.03, hy + .28, -.46, hy + .4];
  c.fillStyle = kit.shorts; poly(c, shorts); c.fill();
  c.fillStyle = kit.shirt; poly(c, torso); c.fill();
  c.save(); poly(c, shorts); c.clip(); c.fillStyle = kit._hf || (kit._hf = shade(kit.shorts, .55)); poly(c, [-.6, hy - .22, .6, hy - .22, .6, hy - .05, -.6, hy - .05]); c.fill(); c.restore();
  if (kit.pat !== 'plain') { // the kit's pattern, as drawPose has it, across his front or his back
    c.save(); poly(c, torso); c.clip(); c.fillStyle = kit.p2;
    const x0 = -.7, x1 = .7, y0 = sy - .2, y1 = hy;
    if (kit.pat === 'stripes') { const w = .9 / (kit.n || 3); for (let x = x0 + w; x < x1; x += 2 * w) c.fillRect(x, y0, w, y1 - y0) }
    else if (kit.pat === 'hoops') { const h = (y1 - y0) / 5; for (let y = y0 + h; y < y1; y += 2 * h) c.fillRect(x0, y, x1 - x0, h) }
    else if (kit.pat === 'halves') { poly(c, [x0, y0, 0, y0, 0, y1, x0, y1]); c.fill() }
    else if (kit.pat === 'sash') { poly(c, [x0 + .3, y0, x0 + .8, y0, x1, y1, x1 - .5, y1]); c.fill() }
    c.restore();
  }
  c.fillStyle = E_EDGE; poly(c, [-.52, sy - .04, .52, sy - .04, .48, sy + .08, -.48, sy + .08]); c.fill(); // the floodlights on the shoulders
  c.fillStyle = E_SKIN_S; ngon(c, -.8 * hr, hc + .05 * hr, .2 * hr, 6); c.fill(); ngon(c, .8 * hr, hc + .05 * hr, .2 * hr, 6); c.fill(); // the ears
  c.save(); ngon(c, 0, hc, .82 * hr, 12, 0, 1.2); c.clip();
  c.fillStyle = back ? E_SKIN_S : E_SKIN; c.fillRect(-hr, hc - 1.2 * hr, 2 * hr, 2.4 * hr);
  const fh = frontHead(look);
  if (fh.beard && !back) { const a0 = c.globalAlpha; c.globalAlpha = a0 * fh.beard.alpha; c.fillStyle = fh.beard.fill; c.fillRect(-fh.beard.w / 2 * hr, hc + fh.beard.y0 * hr, fh.beard.w * hr, (fh.beard.y1 - fh.beard.y0) * hr); c.globalAlpha = a0 }
  if (fh.hair) { c.fillStyle = fh.hair; c.fillRect(-hr, hc - 1.2 * hr, 2 * hr, (back ? 1.55 : .75) * hr) } // the hair: to the brow from the front, to the nape from behind
  c.fillStyle = E_EDGE; c.fillRect(-hr, hc - 1.2 * hr, 2 * hr, .32 * hr); // the crown in the floodlights
  c.restore();
  for (const a of A) if (a.front) armDraw(a);
}
const fallK = (f) => { const u = clamp((tau - (f.lyFrom ?? -9)) / .3, 0, 1); return u * u }; // how far over he has gone, speeding up as he falls
const lieK = (f) => (f.lying && f.lyDir ? fallK(f) : sm01(Math.min(1, f.lieA || 0))); // how far down he is: falling forward over a challenge, or going down and getting up
const tiltOf = (f) => { // the angle the body leans from upright, as drawFigure draws it
  const fs = sgn(f.fa ?? f.face);
  if (f.lying || (f.lieA || 0) > .01) return (fs > 0 ? -1.45 : 1.45) * (f.lyDir ? -lieK(f) : lieK(f));
  if (f.dive > .02) { const d = f.diveDir, L = reachL(d, diveHH(f)); return Math.atan2(L * d, -(L * d / 2 - diveHH(f))) * Math.min(1, f.dive) }
  if (f.slide > .02) return -fs * 1.25 * Math.min(1, f.slide);
  return Math.abs(f.lean || 0) > .02 ? f.lean : 0;
};
// a diving keeper is off the ground by DIVE_UP when his hands meet the ball: his hands are then HAND_H - DIVE_UP above his feet. He falls as the dive ends
const diveLift = (f) => DIVE_UP * (f.diveIn ? Math.pow(Math.sin(Math.PI / 2 * Math.min(1, f.dive)), 2) : Math.pow(Math.min(1, f.dive), 3)), diveHH = (f) => HAND_H - diveLift(f);
function drawFigure(f) {
  const c = ctx, p = proj(f.x, f.y), s = cam.s * DPR, gk = inGoal(f), kit = gk ? m.kit[f.s].gk : m.kit[f.s];
  const va = f.viewA || 0, fv = va > .01 && !f.lying && !((f.lieA || 0) > .01) && !(f.dive > .02) && !(f.slide > .02); // a throw-in up or down the screen, seen from the front or from behind
  const fa = f.fa ?? f.face, fx = sgn(fa) * (fv && va < .5 ? .55 + .45 * (1 - 2 * va) : .55 + .45 * Math.abs(fa)); // turning, he narrows to half his width and opens out the other way in 0.12 s: a body turning is never seen as a line
  if (f.alpha < 1) c.globalAlpha = f.alpha;
  if (fv && va >= .5) { c.setTransform(s * (.1 + .9 * va), 0, 0, s, DPR * p.x, DPR * p.y); if (FLIP) mirrorAt(c, DPR * p.x); const P = poseOf(f); paintFigure(c, f, (look) => drawPoseFront(c, kit, gk, P, cam.s, (f.viewS < 0) !== FLIP, look)); if (f.alpha < 1) c.globalAlpha = 1; return }
  if (f.lying || (f.lieA || 0) > .01) { const k = lieK(f), r = (sgn(fa) > 0 ? -1.45 : 1.45) * (f.lyDir ? -k : k), cs = Math.cos(r) * s, sn = Math.sin(r) * s; c.setTransform(cs, sn, -sn, cs, DPR * p.x, DPR * (p.y - .3 * cam.s * k)); c.translate(0, .5 * k) } // a clone fouled goes over forward in 0.3 s; any clone down gets up in 0.6 s
  else if (f.dive > .02) { const th = tiltOf(f), lift = diveLift(f) * cam.s; /* the body points at where the hands meet the ball on screen */ c.setTransform(DPR, 0, 0, DPR, DPR * p.x, DPR * (p.y - lift)); c.rotate(th); c.scale(cam.s * f.diveDir, cam.s) }
  else if (f.slide > .02 || Math.abs(f.lean || 0) > .02) { c.setTransform(DPR, 0, 0, DPR, DPR * p.x, DPR * p.y); c.rotate(tiltOf(f)); c.scale(cam.s * fx, cam.s) } /* a sliding tackle: leaning back on the ground, legs out at the ball; a feint, or a clone wrong-footed by one: leaning to one side */
  else c.setTransform(s * fx, 0, 0, s, DPR * p.x, DPR * p.y);
  if (FLIP) mirrorAt(c, DPR * p.x);
  const P = poseOf(f); paintFigure(c, f, (look) => drawPose(c, kit, gk, P, cam.s, look));
  if (f.alpha < 1) c.globalAlpha = 1;
}
function drawRef(f) { // same figure and stride as the players, a little smaller, in the referees' kit
  const p = proj(f.x, f.y), s = cam.s * DPR * .88, fa = f.fa ?? f.face, fx = sgn(fa) * (.55 + .45 * Math.abs(fa));
  if (f.alpha < 1) ctx.globalAlpha = f.alpha;
  const P = poseOf(f); ctx.setTransform(s * fx, 0, 0, s, DPR * p.x, DPR * p.y); if (FLIP) mirrorAt(ctx, DPR * p.x); drawPose(ctx, m.ref, false, P, cam.s * .88, null, refTone(f));
  const hd = handsOf(P).near; // the flag and the card in his raised hand
  if (f.flag && f.sig === 'flag') { // the assistant's flag held up: the pole in his hand and a yellow and red flag at its top
    const x = hd.x, y = hd.y; ctx.fillStyle = '#d9d4e4'; poly(ctx, [x - .08, y + .3, x + .08, y + .3, x + .2, y - 1.9, x + .04, y - 1.9]); ctx.fill();
    ctx.fillStyle = '#f4cd1f'; poly(ctx, [x + .18, y - 1.9, x + 1.44, y - 1.9, x + .18, y - 1.0]); ctx.fill(); ctx.fillStyle = '#e5383f'; poly(ctx, [x + 1.44, y - 1.9, x + 1.44, y - 1.0, x + .18, y - 1.0]); ctx.fill();
  }
  if (f.sig === 'card' && (f.sigA || 0) > .6) { ctx.fillStyle = f.cardRed ? '#e5383f' : '#f4cd1f'; poly(ctx, [hd.x - .22, hd.y - .9, hd.x + .22, hd.y - .9, hd.x + .22, hd.y - .05, hd.x - .22, hd.y - .05]); ctx.fill() }
  ctx.globalAlpha = 1;
}
// the ball. Its patches turn as it rolls and spin in the air; its shadow grows and fades with its height; it squashes for 0.15 s as it lands.
// BALL_DIRS: the patches' directions on the ball (an icosahedron's 12 vertices), turned in the world frame; the camera looks down at 30° from the
// corner of the pitch with the larger x + y, so a world direction shows on the screen along CAM_R and CAM_U, towards the camera along CAM_B
const BALL_DIRS = (() => { const g = (1 + Math.sqrt(5)) / 2, v = []; for (const [a, b] of [[1, g], [-1, g], [1, -g], [-1, -g]]) v.push([0, a, b], [a, b, 0], [b, 0, a]); return v.map((p) => { const n = Math.hypot(...p); return p.map((x) => x / n) }) })();
const CAM_R = [Math.SQRT1_2, -Math.SQRT1_2, 0], CAM_B = [Math.cos(Math.PI / 6) * Math.SQRT1_2, Math.cos(Math.PI / 6) * Math.SQRT1_2, Math.sin(Math.PI / 6)], CAM_U = [-Math.sin(Math.PI / 6) * Math.SQRT1_2, -Math.sin(Math.PI / 6) * Math.SQRT1_2, Math.cos(Math.PI / 6)];
const turned = (v) => [-v[0], -v[1], v[2]], CAM_RF = turned(CAM_R), CAM_BF = turned(CAM_B), CAM_UF = turned(CAM_U); // the camera on the other side
const BS = { dirs: BALL_DIRS.map((p) => p.slice()), px: null, py: null, ph: 0, vh: 0, land: -9, spin: 0 }; // the ball's turn, where it was, its height and climb, when it last landed
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function ballSpin(dt) { // turns the patches: rolling on the ground (the axis across its path), backspin on a lofted ball, a little sidespin on a curling one
  if (B.gone || dt <= 0 || BS.px === null) { BS.px = B.x; BS.py = B.y; BS.ph = B.h; BS.vh = 0; return }
  const dx = B.x - BS.px, dy = (B.y - BS.py) * KY, d = Math.hypot(dx, dy), vh = (B.h - BS.ph) / dt, R = .6; // the ball's radius as drawn
  if (BS.ph > .3 && B.h < .05 && BS.vh < -1) BS.land = tau; // it has just landed
  BS.px = B.x; BS.py = B.y; BS.ph = B.h; BS.vh = vh; if (d < 1e-5) return;
  const air = B.h > .05, ang = air ? -Math.min(d / R, 12 * dt) * .5 : Math.min(d / R, 18 * dt), ax = [-dy / d, dx / d, 0]; // rolling: d / R, at most 18 rad/s so the patches stay readable; in the air a backspin
  const c = Math.cos(ang), s = Math.sin(ang);
  for (const v of BS.dirs) { const k = dot3(ax, v), cr = [ax[1] * v[2] - ax[2] * v[1], ax[2] * v[0] - ax[0] * v[2], ax[0] * v[1] - ax[1] * v[0]]; for (let i = 0; i < 3; i++) v[i] = v[i] * c + cr[i] * s + ax[i] * k * (1 - c) } // Rodrigues
}
function ballDisc() { const r = Math.max(4.2, cam.s * .6), p = proj(B.x, B.y, B.h); return { x: p.x, y: p.y - r * 1.05, r } } // the ball on screen: centre and radius
function drawBall() {
  if (B.gone) return;
  const c = ctx, { x, y, r } = ballDisc(), q = clamp(1 - (tau - BS.land) / .15, 0, 1), sq = .16 * q * (1 - q) * 4; // squashed as it lands, for 0.15 s
  screenT(); c.save(); c.translate(x, y + r * sq * .9); c.scale(1 + sq, 1 - sq);
  c.fillStyle = '#f7f5ee'; ngon(c, 0, 0, r, 8, Math.PI / 8); c.fill(); c.lineWidth = Math.max(1, r * .2); c.strokeStyle = '#100e1c'; c.stroke();
  c.fillStyle = '#100e1c';
  const cR = FLIP ? CAM_RF : CAM_R, cB = FLIP ? CAM_BF : CAM_B, cU = FLIP ? CAM_UF : CAM_U;
  for (const v of BS.dirs) { const z = dot3(v, cB); if (z < .2) continue; const sx = dot3(v, cR) * r * .78, sy = -dot3(v, cU) * r * .78, k = .26 * r * (.45 + .55 * z); ngon(c, sx, sy, k, 5, Math.atan2(sy, sx)); c.fill() } // the patches facing the camera, flattened towards its rim
  c.restore();
}
const widthCache = new Map();
function textW(t, font) { const k = font + '|' + t; let w = widthCache.get(k); if (w === undefined) { ctx.font = font; w = ctx.measureText(t).width; widthCache.set(k, w) } return w }
let tagBox = null, keyBox = null, lastLabels = [];
/** Where a clone's name goes: over his head (`top`), else under his feet (`foot`), else higher, clear of the names placed before it;
 *  inside the canvas, and never under the full-screen key, above which a name that would fall under it moves. */
function placeLabel(ax, top, foot, w, h, placed) {
  let x = clamp(ax - w / 2, 4, cssW - 4 - w), y = top - h;
  const hit = (y0) => placed.some((q) => x < q.x + q.w && x + w > q.x && y0 < q.y + q.h && y0 + h > q.y);
  if (hit(y)) y = foot + 4; if (hit(y)) y = top - 2 * h - 3;
  y = clamp(y, 4, cssH - 4 - h);
  const k = keyBox;
  if (k && x < k.x + k.w && x + w > k.x && y < k.y + k.h && y + h > k.y) y = Math.max(4, k.y - h - 3);
  return { x, y };
}
function drawLabels(alphaIn) {
  const c = ctx, px = phone ? 12.5 : 14, font = `600 ${px}px ${FONT}`, placed = tagBox ? [tagBox] : [], drawn = [];
  lastLabels = drawn;
  if (!B.gone && (curSeg.type === 'shot' || curSeg.type === 'woodwork')) { const b = ballDisc(); placed.push({ x: b.x - b.r, y: b.y - b.r, w: 2 * b.r, h: 2 * b.r }) } // a shot at goal: the names keep clear of the ball, so a shot over or off the bar is seen above the keeper (WM-186)
  screenT();
  for (const { f, kind } of roles) {
    if (!f || !f.vis) continue;
    const name = nameAt([f.s, f.k]), w = textW(name, font) + px * 1.1, h = px * 1.6, p = proj(f.x, f.y), th = FLIP ? -tiltOf(f) : tiltOf(f);
    let ax = p.x, top = proj(f.x, f.y, FIG_H + .4).y;
    if (th) { const H = p.y - proj(f.x, f.y, FIG_H).y, hx = p.x + H * Math.sin(th), hy = p.y - H * Math.cos(th); ax = (p.x + hx) / 2; top = Math.min(p.y, hy) - .4 * H / FIG_H } // a clone on the ground or in the air: the name sits over the body, not over the feet
    const { x, y } = placeLabel(ax, top, p.y, w, h, placed);
    placed.push({ x, y, w, h }); drawn.push({ x, y, w, h });
    const kit = kitOf(f.s), cut = h * .32;
    c.globalAlpha = Math.min(f.alpha, alphaIn);
    const LF = { goal: UI.accent, stop: UI.danger, foul: UI.warning, off: UI.warning, yellow: '#f4cd1f', red: '#e5383f' }; // fouled, offside, booked: the label in the colour of the decision
    c.fillStyle = LF[kind] || `rgba(${UI.bgRGB},.88)`;
    poly(c, [x, y, x + w - cut, y, x + w, y + cut, x + w, y + h, x + cut, y + h, x, y + h - cut]); c.fill();
    c.fillStyle = kit.mark; c.fillRect(x, y, px * .32, h - cut);
    c.fillStyle = kind === 'red' ? UI.text : LF[kind] ? UI.ink : kind === 'ctrl' ? UI.accent : UI.text;
    c.font = font; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText(name, x + px * .62, y + h / 2 + px * .04);
    c.globalAlpha = 1;
    const cv = kind === 'yellow' || kind === 'red' ? recentSeg('card', CARD_SHOW) : null;
    if (cv && f === fig(cv.card.a) && tau - cv.t0 > .15) { // the card, held up over the name of the clone booked
      const cw = clamp(cam.s * .9, 9, 14), ch = cw * 1.4, cols = cv.card.k === 'second-yellow' ? ['#f4cd1f', '#e5383f'] : [cv.red ? '#e5383f' : '#f4cd1f'];
      cols.forEach((col, i) => { const cx = x + w / 2 - cw / 2 + (i - (cols.length - 1) / 2) * cw * .8, cy = Math.min(y, top - h) - ch - 4 - i * 3; c.fillStyle = col; c.fillRect(cx, cy, cw, ch); c.lineWidth = 1.5; c.strokeStyle = UI.bg; c.strokeRect(cx, cy, cw, ch) });
    }
  }
}
function bannerText(seg) {
  if (seg.type !== 'goal') return { title: '', sub: '' };
  const a = seg.act, sc = (g) => `${clubSAt(0)} ${g[0]}–${g[1]} ${clubSAt(1)}`, og = a.k === 'own-goal';
  return { title: og ? tr('OWN GOAL') : tr('GOAL'), sub: (og ? (a.og ? nameAt(a.og) : nameAt(a.x)) : nameAt(a.sh)) + '   ' + sc(a.g) };
}
function banner(seg, u) {
  let title = '', sub = '', fill = UI.accent, ink = UI.ink, dim = 0;
  const sc = (g) => `${clubSAt(0)} ${g[0]}–${g[1]} ${clubSAt(1)}`;
  if (seg.type === 'goal') { const bt = bannerText(seg); title = bt.title; sub = bt.sub }
  else if (seg.type === 'stop') {
    dim = .38;
    if (seg.inj) { title = seg.stop ? tr('STOP') : tr('INJURY'); fill = seg.stop ? UI.danger : UI.warning; sub = tr('{0} is down', nameAt(seg.inj.a)) }
    else { title = tr('SUBSTITUTION'); fill = UI.own; const e = seg.subs[0]; sub = e.a ? tr('on {0} · off {1}', nameAt(e.a), nameAt(e.b)) : tr('off {0}', nameAt(e.b)) }
    if (seg.inj && u > .42 && seg.subs.length) { const e = seg.subs[0]; sub = e.a ? tr('on {0} · off {1}', nameAt(e.a), nameAt(e.b)) : tr('{0} down to ten', clubNAt(e.s)) }
  } else if (seg.type === 'post' && seg.htStop) { title = tr('STOP'); sub = tr('Half-time: changes and tactics'); fill = UI.danger; dim = .3 } // the user's side stops at half-time: no second half-time card
  else if (seg.type === 'post') { const g = scoreAt(seg.t0); title = seg.last ? tr('FULL TIME') : m.rows[seg.ri].t === 45 ? tr('HALF-TIME') : m.rows[seg.ri].t === 105 ? tr('EXTRA TIME, HALF-TIME') : tr('END OF 90 MINUTES'); sub = sc(g); fill = UI.surface; ink = UI.accent; dim = .3 }
  else if (seg.type === 'card' && seg.red) { title = seg.stop ? tr('STOP') : seg.card.k === 'second-yellow' ? tr('SECOND YELLOW') : tr('RED CARD'); sub = tr('{0} is sent off', nameAt(seg.card.a)); fill = seg.stop ? UI.danger : '#e5383f'; ink = seg.stop ? UI.ink : UI.text; dim = .3 }
  else if (seg.type === 'kick') { title = seg.kind === 'second-half' ? tr('SECOND HALF') : seg.kind === 'extra-time' ? tr('EXTRA TIME') : tr('EXTRA TIME, 2ND HALF'); fill = UI.surface; ink = UI.text }
  if (!title) return false;
  const len = seg.t1 - seg.t0, dur = seg.type === 'card' ? Math.max(len, RED_SHOW) : len, t = u * len, inT = clamp(t / .3, 0, 1), outT = seg.last ? 0 : clamp((t - (dur - .3)) / .3, 0, 1);
  dim *= clamp((len - t) / .2, 0, 1); // the pitch is dimmed only while play is stopped
  const off = (1 - easeOut(inT)) * -cssW + easeIO(outT) * cssW, c = ctx;
  screenT();
  if (dim) { c.fillStyle = `rgba(${UI.bgRGB},${dim * (1 - outT) * inT})`; c.fillRect(0, 0, cssW, cssH) }
  const bh = clamp(cssW * .2, 72, 124), y0 = midY - bh / 2, sl = bh * .3;
  c.save(); c.translate(off, 0);
  c.fillStyle = `rgba(${UI.bgRGB},.35)`; poly(c, [sl + 4, y0 + 4, cssW + 4, y0 + 4, cssW - sl + 4, y0 + bh + 4, 4, y0 + bh + 4]); c.fill();
  c.fillStyle = fill; poly(c, [sl, y0, cssW, y0, cssW - sl, y0 + bh, 0, y0 + bh]); c.fill();
  c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle';
  let tf = Math.min(bh * .5, cssW * .8 / (title.length * .62)); c.font = `700 ${tf}px ${FONT}`;
  const tw = c.measureText(title).width; if (tw > cssW * .86) { tf *= cssW * .86 / tw; c.font = `700 ${tf}px ${FONT}` } // a longer Italian title shrinks to fit, an English one that fits keeps its size
  c.fillText(title, cssW / 2, y0 + bh * .4);
  if (sub) { let sf = bh * .19; c.font = `600 ${sf}px ${FONT}`; const w = c.measureText(sub).width; if (w > cssW * .86) { sf *= cssW * .86 / w; c.font = `600 ${sf}px ${FONT}` } c.fillText(sub, cssW / 2, y0 + bh * .8) }
  c.restore(); c.textAlign = 'left'; return true;
}
function scoreAt(t) { let g = [0, 0]; for (const x of T.goals) if (x.tau <= t) g = x.g; return g }
function draw() {
  const c = ctx, seg = curSeg, u = curU;
  drawPitch();
  drawBoards();
  playT();
  if (showZones && seg.act && (seg.type === 'contest' || seg.type === 'travel' || seg.type === 'pass' || seg.type === 'shot')) {
    const r = zoneRect(seg.act.s, seg.act.z), kit = kitOf(seg.act.s);
    c.globalAlpha = .18; c.fillStyle = kit.mark; c.fillRect(r.x, r.y, r.w, r.h); c.globalAlpha = .5; c.strokeStyle = kit.mark; c.lineWidth = .25; c.strokeRect(r.x, r.y, r.w, r.h); c.globalAlpha = 1;
  }
  c.fillStyle = 'rgba(8,6,16,.32)'; c.beginPath(); for (const f of T.figs) if (f.vis && !f.lying) addNgon(c, f.x, f.y, 1.05, 6); for (const f of T.refs) addNgon(c, f.x, f.y, .95, 6); c.fill();
  if (!B.gone) { const k = clamp(1 - B.h / 12, .3, 1); c.fillStyle = `rgba(8,6,16,${(.42 * k).toFixed(3)})`; ngon(c, B.x, B.y, .6 * (.5 + .5 * k), 8); c.fill() } // the ball's shadow, smaller and fainter the higher it is
  if (ringFig && ringFig.vis) { c.strokeStyle = UI.accent; c.lineWidth = .3; ngon(c, ringFig.x, ringFig.y, 1.7, 6); c.stroke() }
  if (faceFig && faceFig.vis) { c.strokeStyle = `rgba(${UI.textRGB},.6)`; c.lineWidth = .18; ngon(c, faceFig.x, faceFig.y, 1.7, 6); c.stroke() }
  const ol = offLine();
  if (ol) { // the offside line, in the colour of the call, over a dark edge so it reads on the grass and against the kits
    const lw = Math.max(.3, 2.6 / cam.s); c.globalAlpha = clamp(Math.min((tau - ol.fl.ol.t0) / .12, (ol.fl.ol.t1 - tau) / .25), 0, 1);
    c.beginPath(); c.moveTo(0, ol.y); c.lineTo(W, ol.y); c.strokeStyle = `rgba(${UI.bgRGB},.6)`; c.lineWidth = lw * 2.4; c.stroke(); c.strokeStyle = UI.warning; c.lineWidth = lw; c.stroke(); c.globalAlpha = 1;
  }
  const items = [{ k: CX - GW / 2 - 1, g: 1 }, { k: CX + GW / 2 + H + GD + 1, g: 2 }, { k: depthKey(B.x, B.y) + .01, ball: 1 }];
  for (const f of T.figs) if (f.vis) items.push({ k: depthKey(f.x, f.y), f });
  for (const f of T.refs) { // a referee caught close to the clones in the duel is drawn behind them and faded, so he never hides the ball carrier
    let k = depthKey(f.x, f.y); f.alpha = 1;
    for (const q of [ringFig, faceFig]) if (q && q.vis && Math.hypot(f.x - q.x, f.y - q.y) < 5) { k = Math.min(k, depthKey(q.x, q.y) - .5); f.alpha = .45 }
    items.push({ k, r: f });
  }
  items.sort((p, q) => p.k - q.k);
  const flash = seg.type === 'goal' ? 1 - u : 0, flashTop = seg.type === 'goal' && (seg.act.s === 0) !== FLIP; // the goal the ball went in, on the screen
  for (const it of items) { if (it.f) drawFigure(it.f); else if (it.r) drawRef(it.r); else if (it.ball) drawBall(); else drawGoal(it.g === 1, it.g === 1 ? (flashTop ? flash : 0) : (flashTop ? 0 : flash)) }
  // what stopped play, over the ball: out, the foul, the offside, and the restart until it is taken
  const call = seg.type === 'foul' || seg.type === 'flag' ? seg : seg.type === 'card' || seg.type === 'restart' ? recentSeg('foul', CALL_SHOW) || recentSeg('flag', CALL_SHOW) : null; // the foul or the offside, until the restart has begun
  const el = u * (seg.t1 - seg.t0), resting = el < (seg.rest || 0); // a ball out of play still at rest beyond the line: OUT, then the restart once it is fetched
  const tag = seg.type === 'out' || resting ? tr('OUT') : call ? (call.type === 'flag' ? tr('OFFSIDE') : call.pen ? tr('PENALTY') : tr('FOUL'))
    : seg.type === 'restart' && el < seg.gone + seg.setup + .25 ? SP_NAME[seg.kind] : seg.type === 'contest' && seg.deadK ? SP_NAME[seg.deadK] : null;
  tagBox = null;
  if (tag) {
    const p = call ? proj(call.from.x, call.from.y, 0) : proj(B.x, B.y, B.h), c2 = ctx, fs = phone ? 13 : 15; screenT(); c2.font = `700 ${fs}px ${FONT}`; const w = c2.measureText(tag).width + fs;
    const y0 = call && call.type === 'flag' ? p.y + fs * .9 : p.y - fs * 3.2; // under the ball on an offside, so the clone caught stays in view beyond the line
    tagBox = { x: p.x - w / 2, y: y0, w, h: fs * 1.6 }; // the names keep clear of it
    c2.globalAlpha = resting ? clamp((tau - seg.outT) / .25, 0, 1) : seg.type === 'contest' || (call && call !== seg) ? 1 : clamp((el - (seg.rest || 0)) / .25, 0, 1); c2.fillStyle = call ? UI.warning : UI.text;
    poly(c2, [p.x - w / 2, y0, p.x + w / 2, y0, p.x + w / 2, y0 + fs * 1.6, p.x - w / 2, y0 + fs * 1.6]); c2.fill();
    c2.fillStyle = UI.ink; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillText(tag, p.x, y0 + fs * .8); c2.textAlign = 'left'; c2.globalAlpha = 1;
  }
  const bd = T.boards.find((b) => tau >= b.tau && tau < b.tau + 3.5);
  if (bd) { // the fourth official's board: the added minutes
    const c2 = ctx, bw = phone ? 84 : 100, bh = phone ? 50 : 58, x0 = cssW - bw - 10, y0 = 10 + padT; screenT();
    c2.globalAlpha = clamp((tau - bd.tau) / .2, 0, 1) * clamp((bd.tau + 3.5 - tau) / .3, 0, 1);
    c2.fillStyle = UI.glass; c2.fillRect(x0, y0, bw, bh); c2.strokeStyle = UI.line; c2.lineWidth = 2; c2.strokeRect(x0, y0, bw, bh);
    c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillStyle = UI.muted; c2.font = `600 ${phone ? 9 : 10}px ${FONT}`; c2.fillText(tr('ADDED TIME'), x0 + bw / 2, y0 + 11);
    c2.fillStyle = UI.success; c2.font = `700 ${phone ? 24 : 28}px ${FONT}`; c2.fillText(`+${bd.min}`, x0 + bw / 2, y0 + bh * .62); c2.textAlign = 'left'; c2.globalAlpha = 1;
  }
  const inA = clamp((tau - seg.t0) / .18, 0, 1);
  drawLabels(seg.type === 'kick' || seg.type === 'post' ? 0 : playing ? Math.max(.35, inA) : 1);
  const cl = T.calls.filter((c) => tau >= c.t0 && tau < c.end);
  if (cl.length) { // the fourth official's board for each change called and not yet made: the clone coming on, then the one going off;
    // drawn over the clones' labels, under the banners
    const c2 = ctx, bw = phone ? 140 : 172, lh = phone ? 15 : 17, bh = 22 + cl.length * lh * 2 + 4, x0 = cssW - bw - 10, y0 = 10 + padT + (bd ? (phone ? 58 : 66) : 0), tw = bw - 30; screenT();
    c2.fillStyle = UI.glass; c2.fillRect(x0, y0, bw, bh); c2.strokeStyle = UI.line; c2.lineWidth = 2; c2.strokeRect(x0, y0, bw, bh);
    c2.textBaseline = 'middle'; c2.textAlign = 'center'; c2.fillStyle = UI.muted; c2.font = `600 ${phone ? 9 : 10}px ${FONT}`; c2.fillText(cl.length > 1 ? tr('CHANGES') : tr('CHANGE'), x0 + bw / 2, y0 + 11); c2.textAlign = 'left';
    c2.font = `600 ${phone ? 11 : 12}px ${FONT}`;
    const fit = (t) => { if (c2.measureText(t).width <= tw) return t; while (t.length > 1 && c2.measureText(t + '…').width > tw) t = t.slice(0, -1); return t + '…' };
    cl.forEach((c, k) => {
      const y = y0 + 22 + k * lh * 2 + lh / 2, tx = x0 + 9, a = 4;
      c2.fillStyle = UI.success; poly(c2, [tx, y + a, tx + a * 2, y + a, tx + a, y - a]); c2.fill(); // up: the clone coming on
      c2.fillStyle = UI.text; c2.fillText(fit(c.on ? c.on[mode] || '' : ''), tx + 15, y);
      c2.fillStyle = UI.danger; poly(c2, [tx, y + lh - a, tx + a * 2, y + lh - a, tx + a, y + lh + a]); c2.fill(); // down: the clone going off
      c2.fillStyle = UI.text; c2.fillText(fit(nameOf(c.b)), tx + 15, y + lh);
    });
  }
  if (!banner(seg, u)) { const rc = recentSeg('card', RED_SHOW); if (rc && rc.red) banner(rc, (tau - rc.t0) / (rc.t1 - rc.t0)) } // the red card's banner stays up as play restarts
}

