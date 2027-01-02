// ── players ──
const fig = (r) => (r ? T.byKey.get(r[0] * 100 + r[1]) : null), same2 = (r, f) => !!r && !!f && r[0] === f.s && r[1] === f.k;
// the side with the ball and whether the frame is a kick-off line-up, read the same way by targets and by the shape's samples
const playAt = (seg, u) => {
  const ko = seg.ko && (seg.type !== 'contest' || u < seg.played) ? seg.ko : null;
  const kick = !!ko || seg.type === 'kick' || (seg.type === 'post' && !seg.last) || (seg.type === 'goal' && u > .45);
  const a = seg.act;
  const poss = ko ? ko.s : seg.ps ?? (a ? (seg.type === 'goal' ? a.ts : seg.type === 'contest' || a.k !== 'lost' ? a.s : a.ts) : seg.poss);
  return { ko, kick, poss };
};
const MT_STEP = .02; // the depth a mentality step adds to a side's shape with the ball
function mtAt(s, t) {
  const seg = (buildingT || T).segs[segIndex(t)], mt = seg && seg.act && seg.act.mt;
  return mt && mt[s] != null ? mt[s] : 3;
}
function shapeTarget(f, B, poss, kick, tau, lat = T.lat) {
  const s = f.s, sl = m.slots[s][f.slot], fr = toFrame(s, B);
  let d, l;
  if (sl === 'GK') { d = .035 + .07 * clamp(fr.d - .3, 0, .7); l = .5 + .22 * (fr.l - .5) }
  else {
    const base = LD[sl.slice(1)], bl = lat[s][f.slot], w = poss == null ? 0 : s === 1 ? poss : 1 - poss; // poss is side 1's share of the ball, so the shape leans towards whoever has it over the next and last few seconds
    const shift = kick ? lerp(-.03, 0, w) : lerp(-.02 + .5 * (fr.d - .55), .07 + .6 * (fr.d - .45), w);
    const spread = lerp(.8, 1, w);
    d = base + shift + Math.sin(tau * .5 + f.ph) * .006 + MT_STEP * (mtAt(s, tau) - 3) * w; l = .5 + (bl - .5) * spread + .18 * (fr.l - .5) + Math.cos(tau * .37 + f.ph) * .008;
    d = clamp(d, .06, kick ? .46 : .95); l = clamp(l, .05, .95);
  }
  const p = toField(s, d, l);
  return { x: p.x + (sl === 'GK' ? 0 : f.jx), y: p.y + (sl === 'GK' ? 0 : f.jy) };
}
function downAfterGoal(seg, u, act) { const gk = act.k === 'goal' ? keeperOf(1 - act.s, tau) : null; if (gk && u < .22 && gk.dive > .1) { gk.diveT = gk.dive; gk.tx = gk.x; gk.ty = gk.y } }
function celebrate(sc, seg, act) { // the scorer runs to the corner with the two nearest team-mates
  const E = seg.Pend, cp = { x: E.x < CX ? 7 : W - 7, y: oppGoalY(act.s) + (act.s === 0 ? 7 : -7) }, go = (f, p, st, ms) => { f.tx = p.x; f.ty = p.y; f.st = st; f.ms = ms };
  go(sc, cp, .5, 12); pinned.add(sc); sc.sig = 'cheer'; sc.sigT = 1;
  T.figs.filter((f) => f !== sc && f.s === act.s && !inGoal(f) && !/DF$/.test(m.slots[f.s][f.slot]) && onPitch(f, tau) && tau < f.exitStart)
    .sort((x, y) => hyp(x, sc) - hyp(y, sc)).slice(0, 2).forEach((f, i) => { go(f, { x: cp.x + (i ? 2.4 : -2.4), y: cp.y + (act.s === 0 ? 2 : -2) }, .6, 11); if (hyp(f, sc) < 6) { f.sig = 'cheer'; f.sigT = 1 } });
}
const ENTRY = (f) => ({ x: -2.6, y: CY + (f.k % 3) * 1.6 }); // where a clone who comes on enters the pitch
function onPitch(f, tau) { return tau >= f.enter && tau < f.exitEnd }
function keeperOnLine(s, set, label) { const g = keeperOf(1 - s, tau); if (g) { set(g, { x: CX + .45 * Math.sin(tau * 2.6), y: oppGoalY(s) + (s === 0 ? .5 : -.5) }, .3, 16); faceFig = g; label(g, 'face') } } // facing a penalty, swaying on his line
function keeperOf(s, tau) { return T.figs.find((f) => f.s === s && inGoal(f) && onPitch(f, tau) && tau < f.exitStart) }
// the figure in goal is the one whose place holds the keeper's slot, wherever a swap at a stop put it (place 0 at kick-off)
function inGoal(f) { return m.slots[f.s][f.slot] === 'GK' }
let roles = [], ringFig = null, faceFig = null; const pinned = new Set(), walled = new Set(); // walled: the clones in a free kick's wall this frame
// to p by time t: as fast as it takes, up to RUSH_MAX
const ogBy = (act, f) => act.k === 'own-goal' && !!act.og && f === fig(act.og); // the author of the own goal the action ends in: he runs to his touch, not with the clone he marks
function rush(f, p, t, tau) { if (!f || !onPitch(f, tau) || tau >= f.exitStart) return; f.tx = p.x; f.ty = p.y; f.st = .18; f.ms = clamp(1.4 * Math.hypot(f.x - p.x, f.y - p.y) / Math.max(.12, t - tau), 7, RUSH_MAX) * PACE }
function nextRun(f, tau) { const R = T.runs, key = f.s * 100 + f.k; let lo = 0, hi = R.length; while (lo < hi) { const md = (lo + hi) >> 1; if (R[md].t <= tau) lo = md + 1; else hi = md } for (let i = lo; i < R.length && R[i].t <= tau + LOOK + 1; i++) if (R[i].key === key) return R[i].at; return null } // where a clone plays the ball next, in the next few seconds
function applyRuns(tau) { // the clones of the coming moves head for where they will play the ball, early enough to be there when it arrives; looks LOOK_FAR ahead, as runPlan may send a clone with far to run
  const R = T.runs; let lo = 0, hi = R.length; while (lo < hi) { const md = (lo + hi) >> 1; if (R[md].t <= tau) lo = md + 1; else hi = md }
  const seen = new Set();
  for (let i = lo; i < R.length && R[i].t <= tau + LOOK_FAR + .05; i++) {
    const r = R[i]; if (seen.has(r.key)) continue; seen.add(r.key); // his next touch only
    const f = T.byKey.get(r.key); if (!f || f.lying || !onPitch(f, tau) || tau >= f.exitStart) continue;
    if (tau < r.has) continue; // he still has the ball
    if (r.from > tau && 1.4 * Math.hypot(f.x - r.at.x, f.y - r.at.y) < RUSH_MAX * .9 * Math.max(.12, r.t - tau)) continue; // before his run, unless from where he is he could not make it at the speed a run allows
    rush(f, r.at, r.t, tau); pinned.add(f);
  }
}
// Set pieces: for a corner or a crossed free kick the attackers go into the area and the defenders mark them goal-side, one on the near post;
// at a free kick the opponents stand at least 9.15 m from the ball; at a penalty everyone but the taker and the goalkeepers is outside the area and the arc;
// at a goal kick the opponents are outside the area
// when a free kick is struck: a direct one when its shot starts, any other when the restart puts the ball in play; looked up once, when its wall forms
function kickAt(sp, tau) { for (let j = Math.max(0, segIndex(tau)); j < T.segs.length && T.segs[j].t0 < tau + 8; j++) { const g = T.segs[j]; if (sp.dfk ? g.type === 'shot' : g.type === 'restart') return sp.dfk ? g.t0 : g.t0 + g.gone + g.setup } return tau + 1.5 }
function runsSoon(tau, w) { const R = T.runs, out = new Set(); let lo = 0, hi = R.length; while (lo < hi) { const md = (lo + hi) >> 1; if (R[md].t <= tau) lo = md + 1; else hi = md } for (let i = lo; i < R.length && R[i].t <= tau + w; i++) out.add(R[i].key); return out } // the clones with a touch coming up
const AREA_SP = [[.955, .43], [.952, .58], [.93, .5], [.91, .38], [.905, .63], [.86, .3], [.86, .7]];
function areaMarks(sp, def) { // where the defending side's clones stand in the area at a corner or a crossed free kick: the first AREA_SP.length at the marks, the next on the near post
  const s = sp.s, near = toFrame(s, sp.spot).l < .5 ? .44 : .56, lineOf = (f) => LD[m.slots[f.s][f.slot].slice(1)];
  const d = def.slice().sort((p, q) => lineOf(p) - lineOf(q) || p.k - q.k), out = [];
  d.slice(0, AREA_SP.length).forEach((f, i) => out.push([f, toField(s, Math.min(.985, AREA_SP[i][0] + .016), AREA_SP[i][1] + (AREA_SP[i][1] < .5 ? .015 : -.015))]));
  if (d[AREA_SP.length]) out.push([d[AREA_SP.length], toField(s, .985, near)]);
  return out;
}
function setPieceShape(sp, tau, after, busy) {
  const s = sp.s, tk = fig(sp.taker), live = (f) => onPitch(f, tau) && tau < f.exitStart && !f.lying && f !== tk && m.slots[f.s][f.slot] !== 'GK' && !(busy && busy.has(f.s * 100 + f.k));
  const go = (f, p) => { f.tx = p.x; f.ty = p.y; f.st = .28; f.ms = 18 }, lineOf = (f) => LD[m.slots[f.s][f.slot].slice(1)];
  if (!after && (sp.kind === 'corner' || sp.kind === 'cross')) {
    const att = T.figs.filter((f) => f.s === s && live(f)).sort((p, q) => lineOf(q) - lineOf(p) || p.k - q.k);
    att.slice(0, AREA_SP.length).forEach((f, i) => go(f, toField(s, AREA_SP[i][0], AREA_SP[i][1] + (hash(f.s, f.k, 22) - .5) * .03)));
    for (const [f, p] of areaMarks(sp, T.figs.filter((f) => f.s !== s && live(f)))) go(f, p);
  }
  if (after && !sp.gatherOnly && (sp.kind === 'free-kick' || sp.kind === 'cross')) for (const f of T.figs) if (f.s !== s && live(f) && ringAim(f, sp.spot, FK_R)) { f.st = .18; f.ms = RUSH_MS }
  if (after && !sp.gatherOnly && sp.kind === 'free-kick') { // a wall across the line from the ball to the goal (wallOf), facing the ball: at every direct free kick, and at any other within 32 units of goal.
    // Its clones are the defenders nearest its centre when it forms, none with a touch in the next 6 s; once chosen they stay in it until the kick (T.walls), from one end
    // to the other in the order they stood across the line. They hold their places, so the clones' spacing does not spread them
    const d = hyp(sp.spot, { x: CX, y: oppGoalY(s) });
    if (d < 32 || sp.dfk || sp.blk) {
      const wl = wallOf(sp.spot, s), key = s + '|' + sp.spot.x.toFixed(3) + '|' + sp.spot.y.toFixed(3), across = (f) => (f.x - sp.spot.x) * wl.v.x + (f.y - sp.spot.y) * KY * wl.v.y;
      const walls = T.walls || (T.walls = new Map());
      let rec = walls.get(key); if (!rec) walls.set(key, rec = { k: [], kt: kickAt(sp, tau) });
      const ok = (f) => f.s !== s && live(f) && !pinned.has(f) && f.exitStart > rec.kt; // a clone sent off at the foul walks off before the kick: never in the wall
      let mem = rec.k.map((k) => T.byKey.get(k)).filter((f) => f && ok(f));
      if (mem.length < wl.n) {
        const soon = runsSoon(tau, 6), add = T.figs.filter((f) => ok(f) && !mem.includes(f) && !soon.has(f.s * 100 + f.k)).sort((p, q) => hyp(p, wl.c) - hyp(q, wl.c)).slice(0, wl.n - mem.length);
        if (add.length) { mem = mem.concat(add).sort((p, q) => across(p) - across(q)); rec.k = mem.map((f) => f.s * 100 + f.k) }
      }
      const left = Math.max(.12, rec.kt - WALL_SET - tau); // a clone far from his place hurries to it, up to RUSH_MAX, to be still in it WALL_SET s before the kick
      mem.forEach((f, i) => {
        go(f, wl.pts[i]); const dp = Math.hypot(f.x - wl.pts[i].x, f.y - wl.pts[i].y);
        if (dp > .3) { f.st = .18; f.ms = Math.max(20, clamp(1.4 * dp / left, 7, RUSH_MAX) * PACE) } else { f.st = .25; f.ms = 20 }
        f.sig = 'wall'; f.sigT = 1; pinned.add(f); walled.add(f);
        const dd = (sp.spot.x - sp.spot.y) - (f.x - f.y); if (Math.abs(dd) > .3) f.faceLock = dd > 0 ? 1 : -1;
      });
    }
  }
  if (after && sp.kind === 'goal-kick') { // the opponents leave the area and wait outside it until the goal kick is taken; the keeper's team-mates may stay
    const gy = ownGoalY(s), inn = gy < CY ? 1 : -1, inA = (x, y, m) => Math.abs(x - CX) < BOX_W + m && (y - gy) * inn < BOX_D + m;
    for (const f of T.figs) { if (f.s === s || !live(f)) continue; if (inA(f.tx, f.ty, 1)) f.ty = gy + inn * (BOX_D + 1.4 + hash(f.s, f.k, 21) * 2.4); if (inA(f.x, f.y, 1)) { f.st = .25; f.ms = RUSH_MS } }
  }
  if (after && sp.kind === 'penalty') {
    const gy = oppGoalY(s), inn = s === 0 ? 1 : -1, ps = sp.spot;
    for (const f of T.figs) {
      if (!live(f)) continue;
      let x = f.tx, y = f.ty;
      if (Math.abs(x - CX) < BOX_W + 1 && (y - gy) * inn < BOX_D + 1) y = gy + inn * (BOX_D + 1.4 + hash(f.s, f.k, 21) * 2.4);
      const dx = x - ps.x, dy = y - ps.y, d = Math.hypot(dx, dy); if (d < ARC_R + 1) { const k = (ARC_R + 1) / Math.max(d, .01); x = ps.x + dx * k; y = ps.y + (d > .01 ? dy * k : inn * (ARC_R + 1)) }
      f.tx = x; f.ty = y; f.st = .25; f.ms = RUSH_MS;
    }
  }
}
// the shape follows the play, not each touch. The ball's place and the share of possession that is side 1's are averaged over a Gaussian
// of SHAPE_S seconds around each .1 s of the timeline, 3 × SHAPE_S back and SEEN ahead, each run of samples with the same kick flag on its own;
// samples are worked out when first read and kept until the timeline grows, then read with a linear interpolation.
const SHAPE_DT = .1; // seconds between two samples
function shapeRaw(i) { // sample i: the ball, side 1's share (1 or 0; while nobody has the ball, that of the sample before) and whether it is a kick-off line-up
  const c = T.shape.raw; if (c[i]) return c[i];
  const { seg, u } = evalAt(i * SHAPE_DT), b = ballAt(seg, u), q = playAt(seg, u);
  return c[i] = { x: b.x, y: b.y, p: q.poss ?? (i > 0 ? shapeRaw(i - 1).p : 0), k: q.kick };
}
function shapeAt(i) { // the average around sample i, 3 × SHAPE_S back and SEEN ahead, never across a kick-off line-up
  const c = T.shape.at; if (c[i]) return c[i];
  const k = shapeRaw(i).k, back = Math.round(3 * SHAPE_S / SHAPE_DT), ahead = Math.floor(SEEN / SHAPE_DT), last = Math.max(0, Math.floor(T.total / SHAPE_DT));
  let a = i, b = i;
  while (a > 0 && i - a < back && shapeRaw(a - 1).k === k) a--;
  while (b < last && b - i < ahead && shapeRaw(b + 1).k === k) b++;
  let x = 0, y = 0, p = 0, w = 0;
  for (let j = a; j <= b; j++) {
    const dt = (j - i) * SHAPE_DT, g = Math.exp(-.5 * (dt / SHAPE_S) ** 2), r = shapeRaw(j);
    x += r.x * g; y += r.y * g; p += r.p * g; w += g;
  }
  return c[i] = { x: x / w, y: y / w, p: p / w };
}
function shapeRef(tau) {
  T.shape ??= { raw: [], at: [] };
  const last = Math.max(0, Math.floor(T.total / SHAPE_DT)), f = clamp(tau / SHAPE_DT, 0, last), i = Math.floor(f), k = f - i;
  if (i >= last) return shapeAt(last);
  const a = shapeAt(i), b = shapeAt(i + 1);
  return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), p: lerp(a.p, b.p, k) };
}
function targets(seg, u, B, tau) {
  const { ko, kick, poss } = playAt(seg, u);
  const SB = kick ? C : seg.type === 'contest' && seg.hc ? seg.to : B, offB = seg.bp && (seg.type === 'travel' || seg.type === 'flag') ? seg.bp : null; // a ball played offside: both sides keep the shape they had when it was played, so the clone caught is the one beyond the line, until the free kick is set
  // away from a kick-off and an offside's held shape the clones take their places from the averaged ball and share of possession;
  // in the last .6 s before a travel with bp starts the reference moves linearly to the instant ball and side, so both sides stand where
  // the offside line was worked out when the ball is played
  let sB = offB || SB, sP = poss, sK = kick;
  if (!kick && !offB) {
    const sh = shapeRef(tau); let bx = sh.x, by = sh.y, sp = sh.p;
    const i = segIndex(tau);
    for (let j = i + 1; j < T.segs.length && T.segs[j].t0 <= tau + .6; j++) {
      const q = T.segs[j]; if (q.type !== 'travel' || !q.bp) continue;
      const k = clamp((tau - (q.t0 - .6)) / .6, 0, 1), qp = playAt(q, 0).poss, qs = qp === 1 ? 1 : 0;
      bx = lerp(sh.x, q.bp.x, k); by = lerp(sh.y, q.bp.y, k); sp = lerp(sh.p, qs, k);
      break;
    }
    sB = { x: bx, y: by }; sP = sp; sK = false;
  }
  roles = []; ringFig = null; faceFig = null; pinned.clear(); walled.clear();
  for (const f of T.figs) {
    if (!onPitch(f, tau)) continue;
    f.st = .6; f.ms = 9; f.hold = 0; f.lying = false; f.diveT = 0; f.slideT = 0; f.lungeT = 0; f.pushT = 0; f.leanT = 0; f.faceLock = 0; f.faceSoft = 0; f.view = 0; f.lock = null; f.readyT = 0; f.catchT = 0; f.heldT = 0; f.sigT = 0; f.pickT = 0; f.dribT = 0;
    if (tau >= f.exitStart) { f.tx = f.x < CX ? -2.6 : W + 2.6; f.ty = f.y; f.ms = 5; continue }
    { const w = f.lies && f.lies.find((q) => tau >= q[0] && tau < q[1]); if (w) { f.lying = true; f.lyFrom = w[0]; f.lyDir = w[2] || 0; f.tx = f.x; f.ty = f.y; continue } }
    const p = shapeTarget(f, sB, sP, sK, tau); f.tx = p.x; f.ty = p.y;
  }
  const sp = seg.setp && !offB && (seg.type === 'restart' || seg.type === 'contest' || u < 1) ? seg.setp : null; // until the restart is taken; a delivery keeps the area full until it arrives
  if (sp) setPieceShape(sp, tau, false, runsSoon(tau, 3.5));
  applyRuns(tau);
  if (sp) setPieceShape(sp, tau, true);
  let holdF = null; // the clone who fouled, while he stands over the one fouled
  const act = seg.act, set =(f, p, st = .25, ms = 18) => { if (f && onPitch(f, tau) && tau < f.exitStart && !f.lying) { f.tx = p.x; f.ty = p.y; f.st = st; f.ms = ms; if (st < .1) pinned.add(f) } }; // a clone kept at the ball is never pushed off it; a clone down stays down
  const label = (f, kind) => { if (f) roles.push({ f, kind }) };
  const atFeet = (f, d) => { const w = clamp((BD.v - 2) / 3, 0, 1), fy = -back(f.s); let x = BD.x * w, y = BD.y * w + fy * (1 - w), n = Math.hypot(x, y); if (n < .3) { x = BD.x; y = BD.y; n = 1 } return { x: (B.bx ?? B.x) - x / n * d, y: (B.by ?? B.y) - y / n * d } }; // the ball ahead of his feet the way he runs
  const firstTouch = (f, el, d) => { const w = seg.ft ? el - seg.ft.at : -1; if (f && w >= 0 && w < .5) set(f, { x: B.x, y: B.y + back(f.s) * d }, .06, 40) }; // he goes with his first touch, which runs the ball on past his foot
  const mateWithBall = (a, el) => { if (seg.by && el < (seg.tk || 0) + seg.tp * .5) { const p = fig(seg.by); if (p && p !== a) { if (!seg.kickoff && el < (seg.tk || 0)) set(p, { x: B.x, y: B.y + back(p.s) * .9 }, .06, 40); else set(p, { x: seg.from.x, y: seg.from.y + back(p.s) * 1 }) } } }; // a ball played across to the clone in control: the team-mate who has it keeps it moving, then plays it
  if (ko) { // kick-off: both sides in their own half and in formation; only the kicking-off side's two clones at the centre spot
    const hurry = (f) => { f.st = .4; f.ms = clamp(1.35 * Math.hypot(f.tx - f.x, f.ty - f.y) / Math.max(.35, ko.at - tau - .35), 13, 40) * PACE }; // fast enough to be in place before the kick
    const live = (f) => onPitch(f, tau) && tau < f.exitStart && !f.lying && m.slots[f.s][f.slot] !== 'GK';
    let k1 = fig(ko.a); if (!k1 || !live(k1)) k1 = null;
    const fwd = T.figs.filter((f) => f.s === ko.s && live(f) && f !== k1).sort((p, q) => LD[m.slots[q.s][q.slot].slice(1)] - LD[m.slots[p.s][p.slot].slice(1)] || hyp(p, C) - hyp(q, C));
    if (!k1) k1 = fwd.shift(); const kb = fig(ko.b), k2 = kb && kb !== k1 && live(kb) ? kb : fwd[0], bk = back(ko.s);
    for (const f of T.figs) {
      if (!live(f) || f === k1 || f === k2) continue;
      const r = f.s === ko.s ? 5 : 9.6; let dx = f.tx - CX, dy = f.ty - CY, d = Math.hypot(dx, dy);
      if (d < r) { if (d < .01) { dx = 0; dy = back(f.s); d = 1 } f.tx = CX + dx / d * r; f.ty = CY + dy / d * r }
      const own = back(f.s); f.ty = own > 0 ? Math.max(f.ty, CY + .8) : Math.min(f.ty, CY - .8);
      hurry(f);
    }
    // UI-1161: a carrier the partner kicks off to stands on the side of his run, so he neither crosses the ball on the spot nor runs back over it
    if (k1) { set(k1, { x: CX - ko.sd * .3, y: CY + bk * .9 }); hurry(k1); pinned.add(k1); ringFig = k1; label(k1, 'ctrl') }
    if (k2) { set(k2, { x: CX + ko.sd * 1.6, y: CY + bk * .5 }); hurry(k2); pinned.add(k2) }
    if (seg.type === 'contest') { const b = fig(act.b); if (b) { faceFig = b; label(b, 'face') } }
    if (seg.type === 'goal') { const sc = fig(act.sh), cel = act.k === 'own-goal' && act.og ? fig(act.x || act.a) : sc; label(sc, 'goal'); if (u < .45 && cel) celebrate(cel, seg, act); downAfterGoal(seg, u, act) }
  } else if (seg.type === 'restart') { // the taker gets to the spot and puts the ball in play; the clone he plays it to gets there in time
    const tk = fig(seg.by), el = u * (seg.t1 - seg.t0), kAt = seg.gone + seg.setup, rv = seg.dlv ? fig(seg.dlv.recv) : null;
    if (tk && seg.pk && el < seg.pk.c) { // to the ball where it rests, down to it, up with it, and to the spot
      const k = seg.pk; tk.faceSoft = k.fc; pinned.add(tk);
      if (el < k.t) rush(tk, k.g, seg.t0 + k.t, tau);
      else if (el < k.t + PICK_T) { set(tk, k.g, .1, 20); tk.pickT = el < k.t + PICK_T * .7 ? 1 : 0; tk.heldT = el >= k.t + PICK_T / 2 ? 1 : 0 }
      else { set(tk, lp(k.g, seg.tf, easeIO((el - k.t - PICK_T) / Math.max(.01, k.c - k.t - PICK_T))), .06, 40); if (seg.kind === 'throw-in' && el >= Math.max(k.t + PICK_T, k.c - RAISE_T)) { tk.hold = 1; if (seg.thd) tk.faceSoft = seg.thd; tk.view = seg.thv || 0 } else tk.heldT = 1 }
    }
    else if (tk && seg.ru && el >= seg.ru.t && (seg.ru.c ? seg.t0 + el < seg.ru.k - RUN_UP : el < kAt - (seg.kind === 'penalty' ? 0 : RUN_UP))) { if (seg.ru.c) rush(tk, seg.ru, seg.ru.k - RUN_UP, tau); else set(tk, seg.ru, .3, 12); pinned.add(tk); const d = (seg.spot.x - seg.spot.y) - (tk.x - tk.y); if (Math.abs(d) > .2) tk.faceSoft = d > 0 ? 1 : -1 } // the ball down, he steps back for a run-up, facing it as he slows
    else if (tk && seg.ru && el >= seg.ru.t && (seg.ru.c ? seg.t0 + el >= seg.ru.k - RUN_UP : el >= kAt - RUN_UP) && el < kAt) { rush(tk, seg.tf, seg.ru.c ? seg.ru.k - .08 : seg.t0 + kAt, tau); pinned.add(tk) } // and runs in at it
    else if (tk && !(seg.kind === 'throw-in' && el >= kAt)) { // thrown, he follows the ball (TH_FOLLOW)
      rush(tk, seg.tf, seg.t0 + Math.max(seg.arr, seg.gone), tau); pinned.add(tk);
      if (seg.kind === 'throw-in' && el >= seg.gone && el < kAt) { tk.hold = 1; if (seg.thd) tk.faceSoft = seg.thd; tk.view = seg.thv || 0 } // the ball over his head at the touchline, facing the way he throws it
      else if (seg.pk && el < seg.gone) { tk.pickT = el > seg.gone - PLACE_T * .8 ? 1 : 0; tk.heldT = 1 } // down on the spot
      else if (seg.pl && el >= seg.pl.t - .05 && el < seg.pl.t + PLACE_T * .85) tk.pickT = 1; // he lifts the ball and puts it down
    }
    if (rv && rv !== tk) { rush(rv, { x: seg.dlv.to.x, y: seg.dlv.to.y + back(rv.s) * HOLD_D }, seg.t1, tau); pinned.add(rv) }
    if (rv && el >= kAt) { ringFig = rv; label(rv, 'ctrl') } else { ringFig = tk; label(tk, 'ctrl') }
    if (seg.kind === 'penalty') keeperOnLine(act.s, set, label);
  } else if (seg.type === 'contest' && seg.deadK) { // over the dead ball, or with it over his head at the touchline; a penalty taker runs up
    const a = fig(act.a), pen = seg.deadK === 'penalty', at = pen ? { x: seg.P0.x, y: seg.P0.y + back(act.s) * (u < .35 ? 1.6 : .7) } : seg.tf;
    if (a && seg.ru) { if (tau < seg.ru.k - RUN_UP) { rush(a, seg.ru, seg.ru.k - RUN_UP, tau); const d = (seg.P0.x - seg.P0.y) - (a.x - a.y); if (Math.abs(d) > .2) a.faceSoft = d > 0 ? 1 : -1 } else rush(a, seg.tf, seg.ru.k - .08, tau); pinned.add(a) } // a long goal kick: back for the run-up, then in at the ball as he kicks
    else if (a) { set(a, at, pen ? .12 : .25, pen ? 14 : 18); pinned.add(a); if (seg.deadK === 'throw-in') { a.hold = 1; if (seg.thd) a.faceSoft = seg.thd; a.view = seg.thv || 0 } }
    ringFig = a; label(a, 'ctrl');
    if (pen) keeperOnLine(act.s, set, label);
    if (seg.Ps !== seg.P0) rush(fig(act.sh), { x: seg.Ps.x, y: seg.Ps.y + back(act.s) * .8 }, seg.tPs, tau);
  } else if (seg.type === 'foul' || seg.type === 'card') { // the clone fouled is down, the one who fouled stands over him a moment, then backs off; the card is shown to the clone booked
    const fd = fig(seg.fe.b), fo = fig(seg.fe.a), bk = seg.type === 'card' ? fig(seg.card.a) : null;
    if (fo && fd && !fo.lying && seg.type === 'foul' && u * (seg.t1 - seg.t0) < .25) { set(fo, { x: fd.x + (fo.x >= fd.x ? 1.2 : -1.2), y: fd.y + .2 }, .35, 10); pinned.add(fo); holdF = fo }
    else if (fo && !fo.lying && seg.setp && seg.setp.kind !== 'penalty' && !walled.has(fo)) { const P = seg.from, nr = nextRun(fo, tau), Q = nr || { x: fo.tx, y: fo.ty }, dx = Q.x - P.x, dy = Q.y - P.y, d = Math.hypot(dx, dy), R = FK_R + .3; if (d > R || (nr && d > .01)) { fo.tx = P.x + dx / d * R; fo.ty = P.y + dy / d * R } } // then backs off to 9.15 m and waits there, on the side of the ball he plays next
    if (fd) { faceFig = fd; label(fd, 'face') }
    if (bk) label(bk, seg.red ? 'red' : 'yellow'); if (fo && fo !== bk) label(fo, 'foul');
  } else if (seg.type === 'flag') { const f = fig(seg.off); faceFig = f; label(f, 'off'); if (f) { holdF = f; if (seg.at) { set(f, seg.at, .3, 10); pinned.add(f) } } } // he stays where the ball reached him while the flag is up
  else if (seg.type === 'cross') { // the cross to the defender who heads it away
    const rv = fig(seg.recv), tk = fig(act.a); if (tk && u < .3) set(tk, { x: seg.from.x, y: seg.from.y + back(act.s) * .9 });
    if (rv) { rush(rv, { x: seg.to.x, y: seg.to.y + back(rv.s) * .3 }, seg.t1, tau); pinned.add(rv); ringFig = rv; label(rv, 'ctrl') }
  } else if (seg.type === 'contest' && seg.anim) { // the told duel, won by the clone the line names
    const A = fig(seg.A), D = fig(seg.D), w = duelPhase(seg, u), fwd = -back(act.s), won = w > (LOSS_WON[seg.anim] ?? .62);
    mateWithBall(A, u * (seg.t1 - seg.t0)); // before a told duel too
    if (A) { if (holdOn(seg, u * (seg.t1 - seg.t0))) { set(A, { x: B.x, y: B.y - fwd * HOLD_D }, .06, 40); A.dribT = 1 } else if (seg.tp && u * (seg.t1 - seg.t0) < (seg.tk || 0) + seg.tp) rush(A, { x: seg.P0.x, y: seg.P0.y - fwd * HOLD_D }, seg.t0 + (seg.tk || 0) + seg.tp, tau); else set(A, won && seg.anim === 'contest' ? { x: seg.P0.x - seg.lat * .6, y: seg.P0.y - fwd * 1.2 } : { x: seg.P0.x, y: seg.P0.y - fwd * HOLD_D }) } // keeping the ball moving while the defender comes
    if (!LOSS_T[seg.anim] || w < LOSS_T[seg.anim][0]) firstTouch(A, u * (seg.t1 - seg.t0), HOLD_D); // UI-902: he goes with his first touch only until he plays the ball, never after his own pass at its pace
    if (D) {
      const F = seg.F, P0 = seg.P0, Wp = seg.W;
      if (seg.anim === 'tackle') { // steps in and lunges with one leg out at the ball, which changes feet as his foot meets it
        if (w >= LUNGE[0] && w < LUNGE[1]) { if (D._lseg !== seg) { D._lseg = seg; D._lf = (P0.x - P0.y) - (D.x - D.y) >= 0 ? 1 : -1 } const lf = D._lf; set(D, { x: P0.x - lf * LUNGE_R / 2, y: P0.y + lf * LUNGE_R / 2 }, .05, 34); D.lungeT = 1; D.faceLock = lf }
        else set(D, w < .25 ? { x: F.x, y: F.y } : w < LUNGE[0] ? { x: lerp(F.x, P0.x, .5), y: lerp(F.y, P0.y, .5) } : { x: Wp.x, y: Wp.y + fwd * .7 }, .08, 34);
      }
      else if (seg.anim === 'slide') { // goes to ground through the ball, sliding from his spot and slowing to a stop in 0.5 s
        const Q = { x: P0.x + seg.lat * .5, y: P0.y + fwd * .3 }, ws = (w - .3) * (1 - duelStart(seg)) * (seg.t1 - seg.t0);
        if (w < .3) set(D, { x: F.x, y: F.y }, .07, 40); else set(D, lp(F, Q, easeOut(clamp(ws / .5, 0, 1))), .02, 60);
        D.slideT = w >= .3 && w < .85 ? 1 : 0;
      }
      else if (seg.Rp) { // into the passing lane; the pass meant for a team-mate arrives at him. Or he steps in front of the team-mate it is meant for (anticipate),
        // fights him for it as it reaches him (passDuel), or heads down a high ball or a cross where it comes down
        const a0 = LOSS_T[seg.anim]?.[0] ?? .2, jg = Math.sin((seg.t1 - seg.t0) * u * 12) * .15, ta = seg.anim === 'passDuel' ? (w < .3 ? F : w < .7 ? { x: seg.Rp.x + seg.lat * (.75 + jg), y: seg.Rp.y + fwd * .2 } : { x: Wp.x, y: Wp.y + fwd * .6 }) : seg.Hp ? (w < .2 ? F : w < LOSS_T[seg.anim][1] + .1 ? { x: seg.Hp.x, y: seg.Hp.y + fwd * .4 } : { x: Wp.x, y: Wp.y + fwd * .6 }) : w < a0 + .05 ? F : { x: Wp.x, y: Wp.y + fwd * .5 };
        set(D, { x: ta.x, y: ta.y }, .1, RUSH_MS); // no faster than any run to a place (UI-902)
        const el = u * (seg.t1 - seg.t0), wb = seg.by && el < (seg.tk || 0) + (seg.tp || 0) * .5 ? fig(seg.by) : null; // not the team-mate still running with the ball (mateWithBall)
        let mate = null, md = Infinity; for (const g of T.figs) if (g.vis && g.s === act.s && g !== A && g !== wb && !inGoal(g) && tau < g.exitStart) { const dd = hyp(g, seg.Rp); if (dd < md) { md = dd; mate = g } }
        if (mate) { set(mate, { x: seg.Rp.x, y: seg.Rp.y - fwd * .6 }, .3, 20); if (!won) label(mate, 'face') }
      } else if (seg.anim === 'header') set(D, w < .2 ? { x: F.x, y: F.y } : w < .5 ? { x: seg.Hp.x + seg.lat * .5, y: seg.Hp.y + fwd * .6 } : { x: Wp.x, y: Wp.y + fwd * .6 }, .1, RUSH_MS); // he goes up with him and heads it down in front of him
      else if (seg.anim === 'touch') set(D, w < .3 ? { x: F.x, y: F.y } : { x: Wp.x, y: Wp.y + fwd * .6 }, .1, RUSH_MS); // onto the ball that runs off the clone in control
      else { const j = Math.sin((seg.t1 - seg.t0) * u * 12) * .15; set(D, !won ? (w < .15 ? { x: F.x, y: F.y } : { x: P0.x + seg.lat * (.75 + j), y: P0.y - fwd * .9 }) : { x: Wp.x, y: Wp.y + fwd * .6 }, .1, RUSH_MS) } // shoulder to shoulder, then away with the ball
    }
    ringFig = won ? D : A; faceFig = won ? A : D; label(ringFig, 'ctrl'); label(faceFig, 'face');
  } else if (seg.type === 'drib') { // the told clone beats the clone the line names with a cut and a burst, or holds him off; a lay shield, a forward holding the ball up, back to goal, his marker goal-side
    const A = fig(seg.A), D = fig(seg.D), fwd = -back(act.s), L = seg.lat, S0 = seg.from, at = (k, l) => ({ x: S0.x + L * l, y: S0.y + fwd * k });
    if (seg.lay) { // a forward holding the ball up, back to goal, his marker goal-side
      const fs = fwd > 0 ? 1 : -1, j = Math.sin((seg.t1 - seg.t0) * u * 11) * .15, L2 = layAt(S0, L, fwd);
      if (A) { set(A, { x: L2.A.x + j * .5, y: L2.A.y }, .05, 40); A.faceSoft = fs }
      if (D && D !== A) { set(D, { x: L2.D.x + L * j, y: L2.D.y }, .1, 26); D.faceSoft = fs }
    } else {
      if (A) {
        set(A, atFeet(A, .9), .05, 40); if (seg.anim === 'dribble') A.dribT = 1;
        if (seg.anim === 'dribble') A.leanT = u > .1 && u < DRIB_U[1] + .02 ? -L * DRIB_LEAN : u < DRIB_U[2] + .1 ? L * DRIB_LEAN : 0; // the shoulder dips one way, then he goes the other
      }
      if (D && D !== A) {
        if (seg.anim === 'dribble') { // he goes with the feint, is still going the wrong way as the carrier cuts past, and turns late
          if (D._dseg !== seg) { D._dseg = seg; D._df = (S0.x - S0.y) - (D.x - D.y) >= 0 ? 1 : -1 }
          if (u < DRIB_U[1] + .02) set(D, at(2.3, -1.4 * clamp((u - .08) / .3, 0, 1)), .1, 22);
          else if (u < .74) set(D, at(2.1, -2), .3, 6);
          else set(D, { x: B.x - L * .8, y: B.y - fwd * 2.2 }, .35, 12);
          D.leanT = u > .2 && u < .76 ? -L * DRIB_LEAN * 1.3 : 0; if (u < .78) D.faceSoft = D._df;
        }
        else { const j = Math.sin((seg.t1 - seg.t0) * u * 11) * .15; set(D, u < .8 ? { x: seg.from.x + seg.lat * (.75 + j), y: seg.from.y - fwd * .7 } : { x: seg.from.x + seg.lat * 1.8, y: seg.from.y + fwd * .8 }, .1, 26) }
      }
    }
    if (seg.by && !seg.kickoff && u * (seg.t1 - seg.t0) < (seg.tk || 0)) { const p = fig(seg.by); if (p && p !== A) set(p, { x: B.x, y: B.y + back(p.s) * .9 }, .06, 40) } // the team-mate runs with it before he plays it to him
    ringFig = A; faceFig = D !== A ? D : null; label(A, 'ctrl'); if (faceFig) label(D, 'face');
  } else if (seg.type === 'contest') {
    const a = fig(seg.ca || act.a), b = fig(seg.pb || act.b), el = u * (seg.t1 - seg.t0), spot = seg.lay ? { x: seg.P0.x, y: seg.P0.y - back(act.s) * LAY_A } : { x: seg.P0.x, y: seg.P0.y + back(act.s) * (act.k === 'distribute' ? .5 : HOLD_D) }; // a lay shield's forward holds the ball up, goal-side of it
    const hold = holdOn(seg, el), P = hold ? B : seg.P0; // keeping the ball moving while he waits: he runs with it, and the opponent stays with him
    if (seg.held && seg.dist && a) a.heldT = 1; // the ball in his arms until he lets it go
    if (hold) { set(a, { x: B.x, y: B.y + back(act.s) * HOLD_D }, .06, 40); if (a) a.dribT = 1 }
    else if (seg.tp || seg.loose || seg.gone || seg.deadK === 'penalty') rush(a, spot, seg.tp ? seg.t0 + (seg.tk || 0) + seg.tp : seg.hc ? seg.t0 + seg.hc.h0 - .05 : seg.t1 - .05, tau); else set(a, spot); // to a ball played across, a loose ball, a goal kick
    if (seg.lay && a) a.faceSoft = back(act.s) < 0 ? 1 : -1; // the forward holds the ball up with his back to goal
    firstTouch(a, el, act.k === 'distribute' ? .5 : HOLD_D);
    mateWithBall(a, el);
    if (b && seg.pb) { // the ball is about to go out: the opponent gets right on him; when it goes out off the carrier (the restart is the opponent's), he stays at his shoulder and with him, so the last touch is the carrier's
      const sd = hash(mi * 1000 + seg.ri, seg.n, 5) < .5 ? -1 : 1, offC = OUTS.has(act.k) && act.ts !== act.s;
      const st0 = offC ? .15 : .25, len = seg.t1 - seg.t0;
      const aim = (e) => { const v = seg.pr != null ? clamp((e - (len - seg.pr - .5)) / .4, 0, 1) : clamp((e - (len - .8)) / .6, 0, 1); return { x: P.x + sd * lerp(1.4, seg.pr != null ? 1.3 : offC ? 1.4 : 1, v), y: P.y - back(act.s) * lerp(2.4, seg.pr != null ? 0 : .5, v) } };
      const k = seg.pr != null ? pressPace(b, a ? { x: a.tx, y: a.ty } : P, (s) => aim(el + s), len - seg.pr - el, st0) : 0; // UI-902: the slowest pace that puts him on the clone PRESS_T before the out, up to the page's top speed (DEC-145)
      set(b, aim(el), lerp(st0, .1, k), lerp(20, RUSH_MS, k));
    }
    else if (b && !(ogBy(act, b) && pinned.has(b))) set(b, seg.lay ? { x: P.x + (hash(mi * 1000 + seg.ri, seg.n, 5) - .5) * .6, y: P.y - back(act.s) * LAY_D } : { x: P.x + (hash(mi * 1000 + seg.ri, seg.n, 5) - .5) * 1.6, y: P.y - back(act.s) * lerp(2.4, 1.2, clamp(u / .8, 0, 1)) }, .35, 14); // the two close in; the winner comes away with the ball; the marker goal-side of a forward holding the ball up
    if (seg.Ps !== seg.P0 && !(seg.by && el < (seg.tk || 0) && fig(seg.by) === fig(act.sh))) rush(fig(act.sh), { x: seg.Ps.x, y: seg.Ps.y + back(act.s) * .8 }, seg.tPs, tau); // the shooter gets to where he is set up, once he has played the ball himself when he is the one bringing it
    ringFig = a; faceFig = b; label(a, 'ctrl'); label(b, 'face');
  } else if (seg.type === 'travel') {
    const a = fig(seg.ca || act.a), rv = seg.recv ? fig(seg.recv) : null, cr = seg.carry ? fig(seg.carry) : null, c = seg.chase ? fig(seg.chase) : null, cut = seg.via ? (seg.vt || .3) / (seg.t1 - seg.t0) : 0;
    if ((u < .3 || (seg.out && u < cut + .1)) && a && a !== cr && a !== c) { const Q = seg.relay || seg.dr ? seg.from : seg.P0; set(a, seg.lay ? { x: Q.x, y: Q.y - back(act.s) * LAY_A } : { x: Q.x, y: Q.y + back(act.s) * HOLD_D }); if (seg.lay) a.faceSoft = back(act.s) < 0 ? 1 : -1 } // on a ball poked out he is still there when it goes; a throw-in's team-mate where it reached him; after a dribble at the start of the move he plays it from where the dribble ended, not from where it began; a forward laying the ball off backwards stands goal-side of it, back to goal
    if (seg.vl && u < cut + .1) { const g = fig(seg.gm); if (g) { rush(g, gmAt(seg.via, act.s), seg.t0 + seg.vt, tau); pinned.add(g) } } // the keeper's team-mate goes for the long goal kick
    if (seg.vuD && u < cut + .1) { const b = fig(seg.D || act.b); if (b) set(b, seg.vuD, .12, 20) } // a header out of play: the opponent goes up with him at his shoulder
    if (seg.via && !seg.vu && u < cut + .1) { const b = fig(seg.D || act.b); if (b && seg.vl) { rush(b, { x: seg.via.x, y: seg.via.y - back(b.s) }, seg.t0 + seg.vt, tau); pinned.add(b) } else if (b) { set(b, { x: seg.via.x, y: seg.via.y - back(b.s) * (seg.out ? .5 : 1) }, .2, 18); if (u < cut) { ringFig = b; label(b, 'ctrl') } } }
    if (cr && !(seg.via && u < cut)) { set(cr, atFeet(cr, .85), .06, 40); cr.dribT = 1; ringFig = cr; label(cr, 'ctrl'); const o = seg.sh && fig(seg.sh.r); if (o) { set(o, { x: cr.x + cr.vx * .07 + seg.sh.x, y: cr.y + cr.vy * .07 + seg.sh.y }, .07, RUSH_MAX * PACE); faceFig = o; label(o, 'face') } } // he runs with the ball; the opponent who makes him lose it runs at his shoulder
    if (c) { const el = u * (seg.t1 - seg.t0); if (el < .12) set(c, { x: c.x, y: c.y }); else set(c, { x: B.x - BD.x * 1.8, y: B.y - BD.y * 1.8 }, .12, CH_MS); faceFig = c; label(c, 'face') } // the clone who lost the ball stays a moment, then goes after the one who took it
    if (rv) { rush(rv, { x: seg.to.x, y: seg.to.y + back(rv.s) * HOLD_D }, seg.t1, tau); if (!(seg.via && u < cut)) { ringFig = rv; label(rv, 'ctrl') } }
    if (seg.pre) { const d = fig(seg.pre.D); if (d && d !== rv) { set(d, seg.pre.at, .25, RUSH_MS); if (u > .5) { faceFig = d; label(d, 'face') } } }
  } else if (seg.type === 'pass' || seg.type === 'shot') {
    const sh = fig(act.sh), at = seg.type === 'pass' ? seg.Ps : seg.Pk, sp = { x: at.x, y: at.y + back(act.s) * .8 }; if (seg.type === 'pass') rush(sh, sp, seg.t1, tau); else set(sh, sp); ringFig = sh; label(sh, 'ctrl');
    if (seg.type === 'shot') {
      const gk = keeperOf(1 - act.s, tau), E = seg.df ? seg.df.at : seg.Pend, gy = oppGoalY(act.s), inside = act.s === 0 ? 1 : -1;
      if (gk && !gk.lying) { // a shot on target: the keeper dives, reaching a saved ball and diving late or the wrong way on a goal; off target he only shifts and watches
        const toBall = E.x >= CX ? 1 : -1, dfGk = !!(seg.df && seg.df.gk), saveLike = act.k === 'save' || dfGk;
        let tx = lerp(CX, E.x, .35), ty = gy + inside * 1.6, dive = 0, dir = toBall;
        if (dfGk) { tx = seg.df.feet.x; ty = seg.df.feet.y; dir = seg.df.sd; dive = clamp((u - .3 + .1 / Math.max(.2, seg.t1 - seg.t0)) / .55, 0, 1); gk.lock = { x: tx, y: ty, at: act.ww ? seg.t1 : seg.t0 + .85 * (seg.t1 - seg.t0) } } // a shot wide off the keeper: he goes for it as for a parried save
        else if (act.k === 'save' && E.ck) { const G = catchFeet(E, act.s); tx = G.x; ty = G.y; gk.catchK = E.ck; gk.catchT = clamp((u - .45) / .4, 0, 1); gk.faceLock = act.s === 0 ? -1 : 1; gk.lock = { x: tx, y: ty, at: seg.t0 + .85 * (seg.t1 - seg.t0) } } // the ball at him: he gets behind it and catches it
        else if (act.k === 'save') { tx = E.x - toBall * reachL(toBall); ty = E.y; dive = clamp((u - .3 + .1 / Math.max(.2, seg.t1 - seg.t0)) / .55, 0, 1); /* he goes 0.1 s sooner */ gk.lock = { x: tx, y: ty, at: seg.t0 + .85 * (seg.t1 - seg.t0) } } // a full-length dive puts his hands on the ball
        else if (act.k === 'goal') {
          tx = lerp(CX, E.x, .1);
          if (Math.abs(E.x - CX) < 1.8) { dir = -toBall; dive = clamp((u - .4) / .5, 0, 1) * .75 } // beaten the wrong way
          else dive = clamp((u - .6) / .4, 0, 1) * .6; // too late: still in the air when the ball goes past
        }
        if (u > (saveLike ? 0 : .15)) set(gk, { x: tx, y: ty }, .12, saveLike ? 34 : 26);
        gk.diveT = dive; if (dive > 0) gk.diveDir = dir;
        label(gk, 'face'); faceFig = gk;
      }
      if (seg.df && !seg.df.gk) { const d = fig(seg.df.by); if (d) { rush(d, seg.df.feet, seg.t1, tau); pinned.add(d); if (seg.t1 - tau < .15) { d.lungeT = 1; d.faceLock = seg.df.lf } } }
    }
  } else if (seg.type === 'save' || seg.type === 'out' || seg.type === 'woodwork' || (seg.type === 'block' && seg.df)) {
    const gk = keeperOf(1 - act.s, tau), sh = fig(act.sh), E = seg.df ? seg.df.at : seg.Pend;
    // UI-902: he stays where he struck it, unless play goes on and his next place is already calling him: held there, he reached the opponent who clears the rebound too late
    if (sh) { if (seg.type === 'out' || !pinned.has(sh)) set(sh, { x: seg.Pk.x, y: seg.Pk.y + back(act.s) * .8 }); label(sh, seg.type === 'save' ? 'face' : 'ctrl') }
    if (seg.df && (seg.type === 'woodwork' || seg.type === 'block')) {
      const el = tau - seg.t0;
      if (seg.df.gk) {
        if (gk && !gk.lying) {
          set(gk, seg.df.feet, .2, 20); gk.diveDir = seg.df.sd;
          if (seg.type === 'woodwork') { gk.diveT = 1; gk.lock = { x: seg.df.feet.x, y: seg.df.feet.y, w: 1 } }
          else { gk.lock = { x: seg.df.feet.x, y: seg.df.feet.y, w: el < .25 ? 1 : 0 }; gk.diveT = el < .25 ? 1 : Math.max(0, 1 - (el - .25) / .4) }
          ringFig = gk; label(gk, 'ctrl');
        }
      } else {
        const d = fig(seg.df.by);
        if (d) { set(d, seg.df.feet, .1, 20); pinned.add(d); if (el < .3) { d.lungeT = 1; d.faceLock = seg.df.lf } ringFig = d; label(d, 'ctrl') }
        if (gk) { set(gk, { x: lerp(CX, E.x, .35), y: oppGoalY(act.s) + (act.s === 0 ? 1.6 : -1.6) }, .3, 12); label(gk, 'face') }
      }
    } else if (gk && seg.type === 'save' && !gk.lying) {
      const toBall = E.x >= CX ? 1 : -1; gk.diveDir = toBall;
      if (E.ck) { const G = catchFeet(E, act.s); set(gk, G, .2, 20); gk.lock = { x: G.x, y: G.y, w: u < .55 ? 1 : 0 }; gk.catchK = E.ck; gk.catchT = u < .4 ? 1 : 0; gk.heldT = u >= .4 ? 1 : 0; gk.faceLock = act.s === 0 ? -1 : 1 } // caught, then held into his body as he straightens up
      else {
        set(gk, { x: E.x - toBall * reachL(toBall), y: E.y }, .2, 20); gk.lock = { x: gk.tx, y: gk.ty, w: u < (seg.parry ? .35 : .55) ? 1 : 0 };
        gk.diveT = seg.parry ? (u < .35 ? 1 : Math.max(0, 1 - (u - .35) / .35)) : (u < .55 ? 1 : Math.max(0, 1 - (u - .55) / .45));
      }
      ringFig = gk; label(gk, 'ctrl');
    } else if (gk && seg.type === 'woodwork' && seg.back === 'gather') { set(gk, { x: E.x, y: E.y - (act.s === 0 ? .7 : -.7) }, .12, 30); ringFig = gk; label(gk, 'ctrl') } // WM-197: he goes to the ball off the frame and gathers it
    else if (gk) { set(gk, { x: lerp(CX, E.x, .35), y: oppGoalY(act.s) + (act.s === 0 ? 1.6 : -1.6) }, .3, 12); label(gk, 'face') }
  } else if (seg.type === 'goal') {
    const sc = fig(act.sh), cel = act.k === 'own-goal' && act.og ? fig(act.x || act.a) : sc; label(sc, 'goal');
    if (u < .45 && cel) celebrate(cel, seg, act); downAfterGoal(seg, u, act);
  }
  if (seg.type === 'stop') {
    if (seg.holder) { const h = fig(seg.holder), at = { x: seg.from.x, y: seg.from.y + back(h ? h.s : 0) * HOLD_D }; if (h && !h.lying) { if (seg.sin) { rush(h, at, seg.t1 - .1, tau); pinned.add(h) } else set(h, at, .4, 9) } } // play stops with the ball at his feet; the team-mate who takes it from a clone going off comes for it
    if (seg.inj) label(fig(seg.inj.a), 'stop');
    for (const e of seg.subs) { const inn = fig(e.a); if (inn && tau >= inn.enter) label(inn, 'in'); if (!seg.inj && e.b) label(fig(e.b), 'out') }
  }
  { const i = segIndex(tau), fs = seg.type === 'foul' ? seg : T.segs[i + 1] && T.segs[i + 1].type === 'foul' ? T.segs[i + 1] : null; if (fs && fs.fk && challenge(fs, tau - fs.t0)) holdF = fig(fs.fe.a) }
  if (seg.type === 'contest' && seg.off && tau >= seg.off.t) { const o = fig(seg.off.O); if (o) { set(o, seg.off.SO, .2, 14); pinned.add(o) } } // the clone the ball will be played offside to waits beyond the defenders
  // the defender of a told duel coming up heads for his starting spot ahead of it, so the duel starts with the two face to face (the carrier gets there with the ball);
  // one in a free kick's wall leaves it only once the ball has met it
  { const i = segIndex(tau); for (let j = i + 1; j < Math.min(T.segs.length, i + 4); j++) { const nx = T.segs[j]; if (nx.t0 - tau > 1.6) break; if ((nx.type === 'contest' && nx.anim || nx.type === 'drib') && !ko) { const d = fig(nx.D), fw = -back(nx.act.s), at = nx.type === 'contest' ? nx.F : nx.lay ? layAt(nx.from, nx.lat, fw).D : nx.anim === 'dribble' ? { x: nx.from.x, y: nx.from.y + fw * 2.3 } : { x: nx.from.x + nx.lat * 1.2, y: nx.from.y - fw * .6 }; if (d && d !== ringFig && d !== faceFig && !walled.has(d) && !(seg.carry && same2(seg.carry, d))) set(d, at, .3, RUSH_MS); break } } } // a lay shield's marker heads for his goal-side spot
  if (act && act.oo) { // the keeper comes off his line towards the ball, to the shot or the dribble round him
    const oo = OO.get(act), gk = fig(act.gk) || keeperOf(1 - act.s, tau);
    if (oo && gk && onPitch(gk, tau) && tau < gk.exitStart && !gk.lying && tau >= oo.tBase - 1e-6 && tau <= oo.tTarget + 1e-4) {
      const fw = fig(act.sh ?? act.a), fp = fw && onPitch(fw, tau) && tau < fw.exitStart ? { x: fw.x, y: fw.y } : { x: B.x, y: B.y };
      const stopM = act.oo === 'round' && !ROUND_END.has(act.rd) ? 0 : 2;
      rush(gk, keeperRushPoint(act.s, { x: B.x, y: B.y }, fp, stopM), oo.tTarget, tau); pinned.add(gk);
    }
  }
  if (act && breakAct(act) && act.a && act.b) { // the defender drops towards his own goal on the runner's inside
    const R = fig(act.a), D = fig(act.b), drib = T.segs.find((sg) => sg.act === act && sg.type === 'drib' && sg.D && same2(sg.D, D));
    if (R && D && !ogBy(act, D) && onPitch(D, tau) && tau < D.exitStart && !D.lying && !(drib && tau >= drib.t0 - 1e-6) && !(seg.type !== 'contest' && pinned.has(D))) { // the duel over, he goes to his next one when his run to it starts
      const ds = 1 - act.s, rf = toFrame(ds, R), l = lerp(rf.l, .5, .25);
      let st = BRK.get(act); if (!st) { st = { d0: toFrame(ds, D).d }; BRK.set(act, st) }
      const targetD = Math.max(.03, st.d0 - .04);
      set(D, clampField(toField(ds, targetD, l)), .2, RUSH_MS);
    }
  }
  { const cv = seg.type === 'card' ? null : recentSeg('card', CARD_SHOW), bk = cv ? fig(cv.card.a) : null; if (bk && bk.vis && !roles.some((r) => r.f === bk)) label(bk, cv.red ? 'red' : 'yellow') } // the clone booked keeps his name and card up as play restarts
  for (const s of [0, 1]) { // the keeper sets himself as the opponents bring the ball into his third, for a shot and at a penalty, and faces the ball
    const g = keeperOf(s, tau); if (!g || g.lying || g.diveT > 0 || g.catchT > 0) continue;
    const opp = poss === 1 - s && Math.abs(B.y - ownGoalY(s)) < H * .36, sp = seg.setp && seg.setp.kind === 'penalty' && seg.setp.s === 1 - s;
    if (opp || sp || (seg.type === 'shot' && act && act.s === 1 - s)) { g.readyT = 1; const d = (B.x - B.y) - (g.x - g.y); if (!g.faceLock && Math.abs(d) > .3 && (g.speed || 0) < 4) g.faceLock = d > 0 ? 1 : -1 }
  }
  // after a throw-in the thrower steps on after the ball, along its first leg, TH_FOLLOW_M metres onto the pitch over TH_FOLLOW s; then to his place.
  // not when the ball is back with him (a throw played back to the thrower): then he stays on it, as the duel or the ball going off him places him
  const onBall = act && (seg.type === 'contest' || seg.type === 'travel') ? fig(seg.ca || act.a) : null;
  for (const f of T.figs) {
    if (pinned.has(f) || f === ringFig || f === faceFig || f === onBall || !f.kicks || f.lying || !onPitch(f, tau) || tau >= f.exitStart) continue;
    const k = f.kicks.find((q) => q.kind === 'throw' && q.from && tau >= q.t + TH_FOLLOW[0] && tau < q.t + TH_FOLLOW[1]); if (!k) continue;
    const dx = k.to.x - k.from.x, dy = (k.to.y - k.from.y) * KY, L = Math.hypot(dx, dy); if (L < .5) continue;
    rush(f, { x: clamp(k.from.x + TH_FOLLOW_M * dx / L, .8, W - .8), y: clamp(k.from.y + TH_FOLLOW_M * dy / L / KY, .8, H - .8) }, k.t + TH_FOLLOW[1], tau);
  }
  // while the clone who won the ball runs on with it, and for the 1.2 s before, nobody else stands on his way or crosses it: a clone whose place, or
  // the next 5 units of his run to it, is within WON_CLEAR of that way goes to the nearest point at that distance on the side he is on, and waits there
  { const i = segIndex(tau), x = T.segs.slice(i, i + 3).find((q) => q.chase && tau >= q.t0 - 1.2);
    if (x) {
      const ax = x.from.x, ay = x.from.y, dx = x.to.x - ax, dy = x.to.y - ay, L = Math.hypot(dx, dy) || 1, on = (p) => { const k = clamp(((p.x - ax) * dx + (p.y - ay) * dy) / (L * L), 0, 1); return { x: ax + dx * k, y: ay + dy * k } };
      for (const f of T.figs) {
        if (f === fig(x.carry) || f === fig(x.chase) || f === ringFig || f === faceFig || pinned.has(f) || f.lying || inGoal(f) || !onPitch(f, tau) || tau >= f.exitStart) continue;
        const P = { x: f.tx, y: f.ty }, near = [P, toward(f, P, 5), toward(f, P, 2.5)].find((p) => hyp(p, on(p)) < WON_CLEAR); if (!near) continue;
        const q = on(f), d = hyp(f, q), ux = d > .05 ? (f.x - q.x) / d : -dy / L, uy = d > .05 ? (f.y - q.y) / d : dx / L, p = clampField({ x: q.x + ux * WON_CLEAR, y: q.y + uy * WON_CLEAR });
        f.tx = p.x; f.ty = p.y; f.st = .3; f.ms = 14;
      }
    } }
  // keep figures apart so names and bodies stay readable
  const vis = T.figs.filter((f) => onPitch(f, tau) && tau < f.exitStart);
  for (let it = 0; it < 2; it++) for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
    const p = vis[i], q = vis[j], dx = q.tx - p.tx, dy = q.ty - p.ty, d = Math.hypot(dx, dy), min = p.s === q.s ? 3 : 1.9;
    if (d >= min || d < 1e-6) continue;
    const pf = p === ringFig || p === faceFig || pinned.has(p) ? 0 : 1, qf = q === ringFig || q === faceFig || pinned.has(q) ? 0 : 1, tot = pf + qf; if (!tot) continue;
    const push = (min - d) / tot, ux = dx / d, uy = dy / d;
    p.tx -= ux * push * pf; p.ty -= uy * push * pf; q.tx += ux * push * qf; q.ty += uy * push * qf;
  }
  const rcv = seg.type === 'restart' && seg.dlv ? { f: fig(seg.dlv.recv), kicked: u * (seg.t1 - seg.t0) >= seg.gone + seg.setup } : null;
  // the shooter's side keeps off the spot where the other side touches his shot, from the segment before it, so the ball leaves off the clone who touches it
  { const i = segIndex(tau), ds = [seg, T.segs[i + 1]].find((sg) => sg && sg.type === 'shot' && sg.df && !sg.df.gk), sh = ds && fig(ds.act.sh);
    if (ds) for (const f of T.figs) if (f.s === ds.act.s && f !== sh && !pinned.has(f) && !f.lying && onPitch(f, tau)) roundBall(f, ds.df.at) }
  // an own goal: the author's team-mates keep off the spot where he touches the ball, from the segment before it, so he is the clone nearest it
  { const i = segIndex(tau), og = [seg, T.segs[i + 1]].find((sg) => sg && sg.type === 'shot' && sg.act.k === 'own-goal' && sg.by), by = og && fig(og.by);
    if (by) for (const f of T.figs) if (f.s === by.s && f !== by && m.slots[f.s][f.slot] !== 'GK' && !pinned.has(f) && !f.lying && onPitch(f, tau)) roundBall(f, og.from) }
  if (sp) keepClear(sp, tau, holdF, rcv);
  clearLane(tau); // last, so nothing moves a clone back onto the way of a pass cut out or read
}
// the challenge in a foul, w seconds from the whistle (negative before it). The clone who fouls closes on the one fouled and makes it as the
// whistle goes: a trip, his leg across the other's path from beside him; a late tackle, his leg into the other's from behind and to the side; a
// sliding tackle through his feet; a push or a shirt pull from behind. The clone fouled falls forward over it (lies). The clone who lost the
// ball makes it the same way on the opponent who took it off him and runs on with it, and trips him from a little behind
const CH_PRE = .45, CH_POST = .3, CH_MS = RUSH_MS; // CH_MS: his top speed running in, capped at the page's RUN_MAX_M like any run to a place
const WON_T = .55; // how long at least the clone who wins the ball has it before he is brought down, seconds
const WON_CLEAR = 4.5; // how far the other clones stay from the way he runs, units
const LANE_CLEAR = 3.5, LANE_LEAD = 1.5; // UI-1161: how far, in units, the passer's opponents other than the one who cuts it out stay from its way, and from how long before its contest
// UI-1161: from LANE_LEAD s before the contest of a pass cut out or read until it ends, no opponent of the passer but the clone who cuts it out stands on its way
// (P0 to W) or crosses it: a target within LANE_CLEAR of it, or across it from where he is, goes to LANE_CLEAR from it, square to it, on the side he is on, and he gets there briskly
function clearLane(tau) {
  const duel = new Set(); // UI-561: the defender of a dribble under way or before that contest stays in it, and clears the way once it is over
  for (let j = segIndex(tau); j < T.segs.length && T.segs[j].t0 <= tau + LANE_LEAD; j++) {
    const q = T.segs[j]; if (q.type === 'drib' && q.D) duel.add(fig(q.D));
    if (q.type !== 'contest' || (q.anim !== 'interception' && q.anim !== 'anticipate') || !q.W || !q.P0 || tau > q.t1) continue;
    const D = fig(q.D), s = 1 - q.act.s, ax = q.P0.x, ay = q.P0.y, dx = q.W.x - ax, dy = q.W.y - ay, L = Math.hypot(dx, dy); if (L < .5) continue;
    const nx = -dy / L, ny = dx / L, kOf = (x, y) => clamp(((x - ax) * dx + (y - ay) * dy) / (L * L), 0, 1), dOf = (x, y) => { const k = kOf(x, y); return Math.hypot(x - ax - dx * k, y - ay - dy * k) }, nOf = (x, y) => (x - ax) * nx + (y - ay) * ny;
    for (const f of T.figs) {
      if (f.s !== s || f === D || f === ringFig || duel.has(f) || walled.has(f) || f.lying || !onPitch(f, tau) || tau >= f.exitStart) continue; // UI-448: never the clone with the ball, as a keeper about to take the goal kick that leads to the pass; nor one in a free kick's wall, until the kick has reached it
      const df = nOf(f.x, f.y), dt = nOf(f.tx, f.ty), sf = Math.sign(df) || Math.sign(dt) || 1, inside = dOf(f.tx, f.ty) < LANE_CLEAR;
      const across = df * dt < 0 && (() => { const c = df / (df - dt), x = f.x + (f.tx - f.x) * c, y = f.y + (f.ty - f.y) * c, kk = ((x - ax) * dx + (y - ay) * dy) / (L * L); return kk > -.1 && kk < 1.1 })(); // his straight way to the target crosses it
      if (!inside && !across) continue;
      const k = kOf(f.tx, f.ty), p = clampField({ x: ax + dx * k + nx * sf * LANE_CLEAR, y: ay + dy * k + ny * sf * LANE_CLEAR });
      f.tx = p.x; f.ty = p.y; f.st = Math.min(f.st, .3); f.ms = Math.max(f.ms, 14);
    }
  }
}
function challenge(fs, w) {
  if (w < -CH_PRE || w > CH_POST) return;
  const fo = fig(fs.fe.a), fd = fig(fs.fe.b); if (!fo || !fd || fo.lying || !onPitch(fo, tau) || !onPitch(fd, tau)) return;
  const k = fs.fk, sx = (fd.x - fd.y) - (fo.x - fo.y);
  if (Math.abs(sx) > .3) fo.faceLock = sx > 0 ? 1 : -1; // he faces the clone he fouls
  if (k === 'push' || k === 'pull') { if (w > -.15) { fo.pushT = 1; fo.pushK = k } }
  else if (k === 'slide') { if (w > -.35 && w < .25) fo.slideT = 1 }
  else if (w > -.15 && w < .25) fo.lungeT = 1;
  if (fs.cf && fs.ps === undefined) return; // the clone with the ball who fouls without a ball won first stays on the ball, as before
  if (w <= 0 || !fs._E) { // the way the clone fouled runs, and where the challenge meets him
    const v = Math.hypot(fd.vx, fd.vy), dx = v > 1.5 ? fd.vx / v : 0, dy = v > 1.5 ? fd.vy / v : -back(fd.s), sd = (fo.x - fd.x) * -dy + (fo.y - fd.y) * dx >= 0 ? 1 : -1, nx = -dy * sd, ny = dx * sd;
    const at = { trip: [1, fs.cf ? -.3 : .3], late: [.9, -.5], slide: [.5, .2], push: [0, -1.1], pull: [0, -1.1] }[k];
    fs._E = { x: fd.x + nx * at[0] + dx * at[1], y: fd.y + ny * at[0] + dy * at[1] };
    if (w <= -.35) fs._S = null; else if (k === 'slide' && !fs._S) fs._S = { x: fo.x, y: fo.y };
  }
  const P = k === 'slide' && fs._S ? lp(fs._S, fs._E, easeOut(clamp((w + .35) / .35, 0, 1))) : fs._E;
  fo.tx = P.x; fo.ty = P.y; fo.st = k === 'slide' && fs._S ? .04 : .12; fo.ms = CH_MS; pinned.add(fo); return true; // he runs in, then slides from where he is
}
// after the clones are kept apart, none is pushed back inside the 9.15 m of a free kick, or into the area or the arc before a penalty is taken;
// at a free kick with its taker known, his team-mates stay MATE_R from the ball, so the clone fouled who gets up beside it leaves it to the taker;
// but the team-mate a short free kick goes to (rcv.f) heads for where he receives it: until it is played he goes round the ball RECV_R from it,
// then straight on (held MATE_R off, he went round the whole circle and was not there when the ball arrived). RECV_R is beyond HOLD_D, where the
// taker stands, so the taker is the clone nearest the ball when he kicks it, also when the receiver is the clone fouled and got up behind it
const MATE_R = 2, RECV_R = HOLD_D + .5;
function keepClear(sp, tau, held, rcv) {
  const pen = sp.kind === 'penalty', gkk = sp.kind === 'goal-kick'; if (!pen && !gkk && (sp.gatherOnly || (sp.kind !== 'free-kick' && sp.kind !== 'cross'))) return;
  const s = sp.s, tk = fig(sp.taker), ps = sp.spot, gy = oppGoalY(s), inn = s === 0 ? 1 : -1, R = pen ? ARC_R + .3 : FK_R - .3, mates = !pen && !gkk && !!tk;
  for (const f of T.figs) {
    if (!onPitch(f, tau) || tau >= f.exitStart || f.lying || f === tk || f === held || m.slots[f.s][f.slot] === 'GK' || walled.has(f)) continue; // the wall stands at WALL_M
    if (!pen && f.s === s) { if (rcv && f === rcv.f) { if (!rcv.kicked) roundBall(f, ps, RECV_R) } else if (mates) ringAim(f, ps, MATE_R); continue }
    if (gkk) { // outside the area until the goal kick, and round its corner rather than across it
      const g2 = ownGoalY(s), i2 = g2 < CY ? 1 : -1, inA = (x, y) => Math.abs(x - CX) < BOX_W + .3 && (y - g2) * i2 < BOX_D + .3;
      if (inA(f.tx, f.ty)) f.ty = g2 + i2 * (BOX_D + .3);
      if (!inA(f.x, f.y)) { let cut = false; for (let q = 1; q < 8 && !cut; q++) cut = inA(lerp(f.x, f.tx, q / 8), lerp(f.y, f.ty, q / 8)); if (cut) { const cy = g2 + i2 * (BOX_D + .6), way = (sx) => Math.hypot(f.x - (CX + sx * (BOX_W + .6)), f.y - cy) + Math.hypot(f.tx - (CX + sx * (BOX_W + .6)), f.ty - cy); f.tx = CX + (way(-1) <= way(1) ? -1 : 1) * (BOX_W + .6); f.ty = cy } } // the corner of the shorter way round
      continue
    }
    if (pen && Math.abs(f.tx - CX) < BOX_W + .3 && (f.ty - gy) * inn < BOX_D + .3) f.ty = gy + inn * (BOX_D + .3);
    ringAim(f, ps, R);
  }
}
// a target inside the circle round c, or beyond it across the circle, goes to its edge on the clone's side (turned towards the target by at most 17 degrees): he waits there
function ringAim(f, c, R) {
  const ax = f.x - c.x, ay = f.y - c.y, da = Math.hypot(ax, ay), bx = f.tx - c.x, by = f.ty - c.y, db = Math.hypot(bx, by);
  if (db >= R) { // outside: unless the straight way there cuts across the circle
    const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy, k = L2 > 1e-6 ? clamp(-(ax * vx + ay * vy) / L2, 0, 1) : 0;
    if (Math.hypot(ax + vx * k, ay + vy * k) >= R - .3) return false;
  }
  const a1 = db > .01 ? Math.atan2(by, bx) : Math.atan2(back(f.s), 0);
  let ang = a1;
  if (da > .3) { const a0 = Math.atan2(ay, ax); let dA = a1 - a0; while (dA > Math.PI) dA -= 2 * Math.PI; while (dA < -Math.PI) dA += 2 * Math.PI; ang = a0 + clamp(dA, -.3, .3) }
  const r = db >= R ? R + .2 : R; f.tx = c.x + Math.cos(ang) * r; f.ty = c.y + Math.sin(ang) * r; return true;
}
function smooth(f, dt) { // critically damped approach with a top speed (Unity SmoothDamp, as a vector)
  const st = Math.max(1e-3, f.st * PACE), om = 2 / st, x = om * dt, ex = 1 / (1 + x + .48 * x * x + .235 * x * x * x); // timings scale with the pace of a minute
  let cx = f.x - f.tx, cy = f.y - f.ty; const mc = f.ms / PACE * st, len = Math.hypot(cx, cy);
  if (len > mc) { cx *= mc / len; cy *= mc / len }
  const tx = f.x - cx, ty = f.y - cy, px = (f.vx + om * cx) * dt, py = (f.vy + om * cy) * dt;
  f.vx = (f.vx - om * px) * ex; f.vy = (f.vy - om * py) * ex;
  f.x = tx + (cx + px) * ex; f.y = ty + (cy + py) * ex;
  const sp = Math.hypot(f.vx, f.vy); f.stride += sp * dt * 1.15; f.speed = sp;
}
// UI-902, DEC-145: the slowest pace at which the opponent who presses is on the clone in time, as a share k from the pace the page gives him
// (smoothing st0, top speed 20) to its top speed (.1, RUSH_MS): 0 when the page's pace puts him within PRESS_NEAR m of `at` in `left` s, 1 when no pace does
const PRESS_NEAR = 2.2; // m: inside UI-902's 2.5 m, with room for the clone's own last steps
function pressPace(f, at, aimAt, left, st0) {
  if (left <= 0) return hypM(f, at) > 2.5 ? 1 : 0;
  for (let j = 0; j <= 10; j++) {
    const k = j / 10, g = { x: f.x, y: f.y, vx: f.vx, vy: f.vy, tx: f.x, ty: f.y, st: lerp(st0, .1, k), ms: lerp(20, RUSH_MS, k), stride: 0, speed: 0 };
    for (let s = 0; s < left - 1e-9; s += 1 / 60) { const p = aimAt(s); g.tx = p.x; g.ty = p.y; smooth(g, Math.min(1 / 60, left - s)) }
    if (hypM(g, at) <= PRESS_NEAR) return k;
  }
  return 1;
}

