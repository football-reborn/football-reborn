// ── state ──
let liveT = 0, liveIdx = -1, lastRp = false; // live edge: the furthest time and line the viewer has reached
let tau = 0, playing = false, speed = 1, showZones = true, forced = null, blend = null, curSeg = null, curU = 0, B = { x: CX, y: CY, h: 0 };
try { const z = localStorage.getItem('fr-chronicle-zones'); if (z === '0') showZones = false } catch (e) {}
function evalAt(t) { const i = segIndex(t), seg = T.segs[i]; return { seg, u: clamp((t - seg.t0) / Math.max(1e-6, seg.t1 - seg.t0), 0, 1) } }
// The offside line: across the pitch at the depth of the second-last opponent as the ball is played to the clone caught offside, kept from that moment
const offCap = new Map();
function offFlagAt(t) { const i = segIndex(t); for (let j = Math.max(0, i - 3); j <= Math.min(T.segs.length - 1, i + 3); j++) { const sg = T.segs[j]; if (sg.type === 'flag' && sg.ol && t >= sg.ol.t0 && t < sg.ol.t1) return sg } return null }
function secondLast(ds) { let a = null, b = null; for (const f of T.figs) { if (f.s !== ds || !f.vis || tau >= f.exitStart) continue; const d = Math.abs(f.y - ownGoalY(ds)); if (!a || d < a.d) { b = a; a = { f, d } } else if (!b || d < b.d) b = { f, d } } return b || a }
function offLine() { const fl = offFlagAt(tau); if (!fl) return null; if (!offCap.has(fl)) { const q = secondLast(fl.ol.ds); if (!q) return null; offCap.set(fl, { y: q.f.y, f: q.f, fl }) } return offCap.get(fl) }
function snapFigures() {
  offCap.clear();
  const { seg, u } = evalAt(tau); curSeg = seg; curU = u; const b = ballAt(seg, u); targets(seg, u, b, tau);
  for (const f of T.figs) { f.vis = onPitch(f, tau); f.x = f.tx; f.y = f.ty; f.vx = f.vy = 0 }
  refTargets(b, tau); for (const f of T.refs) { f.x = f.tx; f.y = f.ty; f.vx = f.vy = 0 }
}
const BD = { x: 0, y: -1, v: 0, px: null, py: null };
function ballDir(b, dt) { // the way the ball is carried, for the clone running with it
  const x = b.bx ?? b.x, y = b.by ?? b.y;
  if (BD.px === null || b.gone || dt <= 0 || dt > .25 || Math.hypot(x - BD.px, y - BD.py) > 6) { BD.v = 0 }
  else { const vx = (x - BD.px) / dt, vy = (y - BD.py) / dt, v = Math.hypot(vx, vy), k = 1 - Math.exp(-dt / .08); BD.v += (v - BD.v) * k; if (v > .5) { BD.x += (vx / v - BD.x) * k; BD.y += (vy / v - BD.y) * k; const n = Math.hypot(BD.x, BD.y) || 1; BD.x /= n; BD.y /= n } }
  BD.px = x; BD.py = y;
}
function update(dt) {
  const { seg, u } = evalAt(tau); curSeg = seg; curU = u;
  const b = ballAt(seg, u);
  ballDir(b, dt);
  if (blend) { const k = clamp((performance.now() - blend.t) / 380, 0, 1); B = { x: lerp(blend.x, b.x, easeIO(k)), y: lerp(blend.y, b.y, easeIO(k)), h: b.h, gone: b.gone }; if (k >= 1) blend = null } else B = b;
  ballSpin(dt);
  targets(seg, u, b, tau);
  for (const f of T.figs) if (f.vis) { const free = f.st === .6 && f.ms === 9 && !pinned.has(f) && f !== ringFig && f !== faceFig && !f.lying && tau < f.exitStart; stand(f, free); if (free && seg.type === 'contest' && !B.gone) roundBall(f, B) } // only clones in their place in the shape, with no part in the play
  const nsub = Math.max(1, Math.ceil(dt * 60 - 1e-6)), chR = chestRecv(curSeg, curU); // the clone a ball in the air is on its way to
  for (const f of T.figs) {
    const on = onPitch(f, tau);
    if (on && !f.vis) { if (tau - f.enter < 1.5 && !f.ap.st) Object.assign(f, ENTRY(f)); else { f.x = f.tx; f.y = f.ty } f.vx = f.vy = 0 }
    f.vis = on; if (!on) continue;
    const px = f.x, py = f.y;
    for (let k = 0; k < nsub; k++) smooth(f, dt / nsub); // in steps of at most 1/60 s, so at 2x to 8x the clones run as they do at 1x
    if (f.lock && f.lock.at && dt > 0) { const left = f.lock.at - tau, k = left > dt ? dt / left : 1; f.x = lerp(px, f.lock.x, k); f.y = lerp(py, f.lock.y, k); f.vx = (f.x - px) / dt; f.vy = (f.y - py) / dt } // a keeper going to a shot gets there at an even speed as it arrives
    else if (f.lock && f.lock.w > 0) { f.x = lerp(f.x, f.lock.x, f.lock.w); f.y = lerp(f.y, f.lock.y, f.lock.w) } // a diving keeper meets the ball exactly
    kickState(f, dt);
    chestState(f, chR, curSeg, dt > 0 ? (f.x - px) / dt : f.vx || 0, dt > 0 ? (f.y - py) / dt : f.vy || 0);
    stride(f, dt);
    f.diveIn = (f.diveT || 0) >= (f.dive || 0); f.dive = f.diveIn ? (f.diveT || 0) : Math.max(f.diveT || 0, f.dive - dt * 2.2); // in the dive he rises; out of it he falls
    f.holdA = (f.holdA || 0) + ((f.hold || 0) - (f.holdA || 0)) * Math.min(1, 8 * dt); // the ball taken up over his head for a throw-in
    if (f.view) f.viewS = f.view; f.viewA = clamp((f.viewA || 0) + (f.view ? dt : -dt) / VIEW_T, 0, 1); // turning to face the camera, or his back to it
    easeArms(f, dt);
    { const st = f.slideT || 0, sl = f.slide || 0; f.slide = st > sl ? Math.min(st, sl + dt * 9) : Math.max(st, sl - dt * 3) } // down fast, up slower, and still while upright
    f.push = (f.push || 0) + ((f.pushT || 0) - (f.push || 0)) * Math.min(1, 12 * dt); if (f.pushT) f.pushQ = f.pushK;
    { const lt = f.lungeT || 0, lu = f.lunge || 0; f.lunge = lt > lu ? Math.min(lt, lu + dt * 9) : Math.max(lt, lu - dt * 4) } // the leg goes out fast and comes back slower
    f.lean = (f.lean || 0) + ((f.leanT || 0) - (f.lean || 0)) * (1 - Math.exp(-dt * 14));
    f.alpha = tau >= f.exitStart ? clamp(1 - (tau - f.exitStart) / Math.max(.1, f.exitEnd - f.exitStart), 0, 1) : 1;
  }
  refTargets(B, tau); for (const f of T.refs) stand(f, !f.flag); stepRefs(dt);
  offLine(); // caught on the frame the ball is played
}
// A figure with nowhere to go stands still: once it has stopped near its place it stays where it is, in its stance, until its place moves more than
// STAND_R away, and then it walks there. Without this a figure follows every small shift of its place (the shape follows the ball) with a step or two
const STAND_R = 1.5;
// while the ball is at a clone's feet in a duel, a clone with no part in the play keeps BALL_CLEAR units from it: when his way to his place
// passes nearer, he heads for a point that far to the side of the ball he is on; when he or his place is nearer, he steps out. So the clones nearest
// the ball are the two in the duel, and a ball going out goes off one of them. keepClear passes R = RECV_R for the receiver of a short free kick
const BALL_CLEAR = 2.2;
function roundBall(f, b, R = BALL_CLEAR) {
  const rx = f.x - b.x, ry = f.y - b.y, r = Math.hypot(rx, ry), out = (x, y) => { const d = Math.hypot(x, y), k = R * 1.15 / Math.max(d, 1e-6); return d > 1e-6 ? { x: b.x + x * k, y: b.y + y * k } : { x: b.x + R * 1.15, y: b.y } };
  if (r < R) { const p = out(rx, ry); f.tx = p.x; f.ty = p.y; return }
  if (Math.hypot(f.tx - b.x, f.ty - b.y) < R) { const p = out(f.tx - b.x, f.ty - b.y); f.tx = p.x; f.ty = p.y }
  const dx = f.tx - f.x, dy = f.ty - f.y, L = Math.hypot(dx, dy); if (L < 1e-6) return;
  const ux = dx / L, uy = dy / L, along = -(rx * ux + ry * uy), lat = -(rx * -uy + ry * ux); // the ball along his way and to its left (+)
  if (along <= 0 || along >= L || Math.abs(lat) >= R) return;
  const sd = lat >= 0 ? -1 : 1; f.tx = b.x + sd * -uy * R * 1.15; f.ty = b.y + sd * ux * R * 1.15;
}
function stand(f, free) {
  if (!free) { f.stand = null; return }
  if (!f.stand && Math.hypot(f.vx, f.vy) < .4 && Math.hypot(f.tx - f.x, f.ty - f.y) < .7) f.stand = { x: f.x, y: f.y };
  if (f.stand) { if (Math.hypot(f.tx - f.stand.x, f.ty - f.stand.y) > STAND_R) f.stand = null; else { f.tx = f.stand.x; f.ty = f.stand.y } }
}

function stride(f, dt) {
  const sp = f.speed || 0; // gait with hysteresis, so a figure near a threshold does not flicker between walk and run
  f.gait = f.lying ? 0 : f.gait === 2 ? (sp < 3.8 ? (sp < .9 ? 0 : 1) : 2) : f.gait === 1 ? (sp > 5 ? 2 : sp < .9 ? 0 : 1) : (sp > 5 ? 2 : sp > 1.2 ? 1 : 0); // it stops striding as it comes to a halt
  f.phase = (f.phase + sp * dt * 2 * Math.PI / (f.gait === 2 ? 2.9 : 1.9)) % (2 * Math.PI);
  { const g = gaitIx(sp); f.gq = f.gq === undefined ? g : f.gq + (g - f.gq) * Math.min(1, 4 * dt); } // walk 0, jog 1, run 2, sprint 3, eased
  const Lc = sp < 2 ? .9 + .5 * sp : lerp(1.9, 2.9, clamp((f.gq - .5) / 1.5, 0, 1)); f.cad = f.gait ? sp / Lc : 0; f.cyc = ((f.cyc || 0) + f.cad * dt) % 1; // a cycle every Lc units
  f.ga = (f.ga || 0) + ((f.gait ? 1 : 0) - (f.ga || 0)) * Math.min(1, 8 * dt); // from standing into moving and back in about 0.25 s
  const svx = f.vx - f.vy; // screen direction of motion in the dimetric view
  if (sp > 1.2 && Math.abs(svx) > .9) f.face = svx > 0 ? 1 : -1;
  else if (sp < .7) { const d = (B.x - B.y) - (f.x - f.y); if (Math.abs(d) > 2.5) f.face = d > 0 ? 1 : -1 }
  if (f.faceLock) f.face = f.faceLock; // a lunge at the ball; a clone facing the dribbler until he turns
  else if (f.faceSoft) { // a restart taker faces the way he will carry or play the ball, unless he runs the other way across the screen: then he faces the way he runs, and turns as he slows
    const v = Math.hypot(f.vx, f.vy), sx = f.vx - f.vy, r = Math.abs(sx) / (Math.abs(f.vx + f.vy) / 2 + 1e-6), opp = sgn(sx) === -f.faceSoft;
    f._sb = opp && (f._sb ? v > SOFT_V[0] && r > .6 : v > SOFT_V[1] && r > .9);
    f.face = f._sb ? sgn(sx) : f.faceSoft;
  } else f._sb = false;
}
const SOFT_V = [1.8, 2.4]; // units a second: he turns to run below the second, and back to the ball below the first
// Referee on the diagonal from the top-left to the bottom-right corner area, at least 11 units from the ball and on the far side of it;
// the assistants on the opposite touchlines, one per half, level with the second-last defender of the side defending that half, or with the ball when it is nearer the goal line
const DG0 = { x: W * .2, y: H * .12 }, DG1 = { x: W * .8, y: H * .88 }, DGL = Math.hypot(DG1.x - DG0.x, DG1.y - DG0.y), DGd = { x: (DG1.x - DG0.x) / DGL, y: (DG1.y - DG0.y) / DGL };
function refTargets(b, tau) {
  const [r, top, bot] = T.refs, sg = curSeg, a = sg && ['travel', 'pass', 'contest'].includes(sg.type) ? sg.to : b; // he reads where the ball is going
  const t = clamp(((a.x - DG0.x) * DGd.x + (a.y - DG0.y) * DGd.y) / DGL, .04, .96), dx = DG0.x + DGd.x * DGL * t, dy = DG0.y + DGd.y * DGL * t;
  const nx = -DGd.y, ny = DGd.x, off = (a.x - dx) * nx + (a.y - dy) * ny, need = Math.max(0, 11 - Math.abs(off)), sd = off >= 0 ? -1 : 1;
  let x = dx + nx * sd * need, y = dy + ny * sd * need;
  for (const q of [b, a, ringFig, faceFig]) { if (!q) continue; const ex = x - q.x, ey = y - q.y, d = Math.hypot(ex, ey); if (d < 9) { const k = d > .01 ? 9 / d : 0; x = d > .01 ? q.x + ex * k : x + nx * sd * 9; y = d > .01 ? q.y + ey * k : y + ny * sd * 9 } } // and keeps clear of the ball and of the two clones in the duel
  r.tx = clamp(x, 1.5, W - 1.5); r.ty = clamp(y, 1.5, H - 1.5); r.st = .5; r.ms = 13; r.sigT = 0; r.faceLock = 0;
  if (sg && (sg.type === 'foul' || sg.type === 'card')) { // he comes to the foul, and up to the clone he books
    const q = sg.type === 'card' ? fig(sg.card.a) : null, P = q && q.vis ? q : sg.from, dx = r.x - P.x, dy = r.y - P.y, d = Math.hypot(dx, dy) || 1, k = sg.type === 'card' ? 2.2 : 3.5;
    r.tx = clamp(P.x + dx / d * k, 1.5, W - 1.5); r.ty = clamp(P.y + dy / d * k, 1.5, H - 1.5); r.st = .25; r.ms = 24;
    const el = tau - sg.t0; // once there, he points the way the free kick goes, or holds the card up
    if (sg.type === 'card' && el > .15) { r.sig = 'card'; r.sigT = 1; r.cardRed = !!sg.red }
    else if (sg.type === 'foul' && el > .25 && !sg.pen) { r.sig = 'point'; r.sigT = 1; r.faceLock = back(sg.fe.s) > 0 ? -1 : 1 }
  }
  const line = (s, up) => { const ys = T.figs.filter((f) => f.s === s && f.vis && tau < f.exitStart).map((f) => f.y).sort((p, q) => (up ? p - q : q - p)); const y2 = ys.length > 1 ? ys[1] : CY; return up ? Math.min(y2, b.y) : Math.max(y2, b.y) };
  top.tx = W + 1.4; top.ty = clamp(line(1, true), 1, CY); bot.tx = -1.4; bot.ty = clamp(line(0, false), CY, H - 1); // side 1 defends the top half, side 0 the bottom one
  top.st = bot.st = .35; top.ms = bot.ms = 12; top.flag = bot.flag = 0; top.sigT = bot.sigT = 0;
  const fl = sg && sg.type === 'flag' ? sg : recentSeg('flag', CALL_SHOW);
  if (fl) { const sg = fl, as = sg.side === 0 ? top : bot, f = fig(sg.off); as.flag = 1; as.sig = 'flag'; as.sigT = 1; if (f) as.ty = clamp(f.y, sg.side === 0 ? 1 : CY, sg.side === 0 ? CY : H - 1) } // the assistant level with the clone offside raises his flag
}
function stepRefs(dt) { for (const f of T.refs) { smooth(f, dt); stride(f, dt); easeArms(f, dt) } }
// the set stance comes in over 0.25 s, a catch in 0.1 s, the arms in 0.17 s; a clone going down falls in 0.3 s and gets up in 0.6 s
function easeArms(f, dt) { for (const [a, t, up, dn] of [['pickA', 'pickT', 1 / .15, 1 / .2], ['ready', 'readyT', 4, 3], ['catchA', 'catchT', 10, 4], ['heldA', 'heldT', 6, 4], ['sigA', 'sigT', 6, 4], ['lieA', 'lying', 1 / .3, 1 / .6], ['dribA', 'dribT', 5, 4], ['chestA', 'chestT', 10, 1 / .3]]) { const v = f[a] || 0, g = +(f[t] || 0); f[a] = g > v ? Math.min(g, v + dt * up) : Math.max(g, v - dt * dn) } }

