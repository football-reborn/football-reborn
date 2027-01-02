// ── timeline ──
// WM-256: two places of a side swap their slots during a match as it loses its keeper: `in-goal`, an outfield clone goes in goal for the
// keeper who left; `places`, a goalkeeper who comes on takes the keeper's slot. In each, the place of `a` takes the keeper's slot from the place
// of `b`. A figure's `slot` is the place whose kick-off slot he plays at the time built or played (tau), so the clone in goal is drawn there,
// in the keeper's kit, from the moment the keeper starts to leave (`in-goal`) or the goalkeeper comes on (`places`).
const SWAPK = new Set(['in-goal', 'places']), playTau = () => tau; // the time played (buildMatch's own tau is the time built)
// when a ball passes the point `f` of its way, from the segment's start: a ball with a `via` comes up to it first, in `vt`
const pastAt = (sg, f) => { const v = sg.via ? sg.vt || .3 : 0; return v + (sg.dur - v) * f };
const swapsOf = (m) => m.rows.flatMap((r) => r.ev.filter((e) => SWAPK.has(e.k) && e.a && e.b));
// the slots as at kick-off: a record whose slots stand after such swaps (a whole match, or one opened again at a stop) has them undone
function slotsBefore(m) {
  for (const e of swapsOf(m).reverse()) {
    const s = e.a[0], p = m.apps[s][e.a[1]].i, q = m.apps[s][e.b[1]].i, sl = m.slots[s];
    if (sl[p] === 'GK' && sl[q] !== 'GK') { [sl[p], sl[q]] = [sl[q], sl[p]]; if (m.codes) [m.codes[s][p], m.codes[s][q]] = [m.codes[s][q], m.codes[s][p]] }
  }
}
function buildMatch(m) {
  slotsBefore(m);
  const T = { segs: [], lines: [], goals: [], marks: new Map(), mstart: [], figs: [], total: 0, byKey: new Map(), lat: [], rate: [], stats: [], tackles: { won: 0, slid: 0 }, holds: [], swaps: [[], []] };
  buildingT = T;
  // WM-256: the place whose kick-off slot the clone of place i plays now (the time built while a minute is built, else the time played),
  // the swaps made by then read back from the last
  let building = false;
  const placeAt = (s, i) => {
    const w = T.swaps[s]; if (!w.length) return i;
    const now = building ? tau : playTau();
    for (let n = w.length - 1; n >= 0; n--) if (w[n].at() <= now) { if (i === w[n].p) i = w[n].q; else if (i === w[n].q) i = w[n].p }
    return i;
  };
  const addFig = (ap, s, k) => {
    const f = { s, k, ap, get slot() { return placeAt(s, this.ap.i) }, enter: ap.st ? -1 : Infinity, exitStart: Infinity, exitEnd: Infinity, ph: hash(s, k, 7) * 6.283, phase: hash(s, k, 6) * 6.283, face: s === 0 ? 1 : -1, gait: 0,
      jx: (hash(s, k, 8) - .5) * 1.6, jy: (hash(s, k, 9) - .5) * 1.2, x: CX, y: CY, vx: 0, vy: 0, vis: false, stride: 0, tx: 0, ty: 0, st: .6, ms: 9, lying: false, alpha: 1 };
    T.figs.push(f); T.byKey.set(s * 100 + k, f);
  };
  m.apps.forEach((list, s) => list.forEach((ap, k) => addFig(ap, s, k)));
  m.slots.forEach((slots, s) => { // base lateral of each slot, spreading slots that share a zone
    T.lat[s] = slots.map((sl, i) => {
      if (sl === 'GK') return .5;
      const line = sl.slice(1), lane = sl[0];
      if (lane === 'L') return LATW[line]; if (lane === 'R') return 1 - LATW[line];
      const same = slots.map((x, j) => (x === sl ? j : -1)).filter((j) => j >= 0), n = same.length, o = same.indexOf(i);
      return .5 + (o - (n - 1) / 2) * .21;
    });
  });
  const push = (seg) => { T.segs.push(seg); return seg };
  // The ball moves only off a clone. Each move starts at the feet of the clone who plays it and ends at the feet of the clone who receives it,
  // and a clone who has to be somewhere at a given moment is sent there in time (T.runs); when he cannot make it, the ball waits at the feet of
  // whoever has it. `plan` holds where each clone was last tied to the play (a touch or a duel) and until when.
  const K = (r) => r[0] * 100 + r[1], F = (r) => (r ? T.byKey.get(K(r)) : null), same = (p, q) => !!p && !!q && p[0] === q[0] && p[1] === q[1];
  // what a clone has done, for his row of the line-ups: the kind, the minute's label and the moment the pitch shows it; marked: the events given one
  const marked = new Set(), mark = (r, k, min, t, e) => { if (e) marked.add(e); if (!r) return; const key = K(r); if (!T.marks.has(key)) T.marks.set(key, []); T.marks.get(key).push({ k, min, tau: t }) };
  // whom a change, read through subEv, takes off (`b`) and brings on (`a`). A change that fills the slot an injury left empty, at the
  // stop after a `short`, names as `b` the clone who left at the injury: he leaves the pitch once, at the `short`. gone: the clones a change took off
  const gone = new Set(), changeOf = (e) => ({ off: e.b && !gone.has(K(e.b)) ? e.b : null, on: e.a });
  const onAt = (r, t) => { const f = F(r); return !!f && t >= f.enter && t < f.exitStart };
  const gkRef = (s, t) => { const f = T.figs.find((g) => g.s === s && inGoal(g) && t >= g.enter && t < g.exitStart); return f ? [f.s, f.k] : null };
  const feet = (p, s, k) => ({ x: p.x, y: p.y + back(s) * k }); // where a clone of side s stands to play a ball at p
  const plan = new Map();
  const tie = (r, p, t) => { if (!r || !F(r)) return; const k = K(r), l = plan.get(k); if (!l || t >= l.t) plan.set(k, { p: { x: p.x, y: p.y }, t }) };
  const expect = (r, t, bp, ps, kick) => { const f = F(r), h = shapeTarget(f, bp, ps, kick, t, T.lat), l = plan.get(K(r)); return !l ? h : t <= l.t ? l.p : toward(l.p, h, V_BACK * (t - l.t)) };
  // the contest length c that lets a clone tied elsewhere reach p for a touch at t0 + al * c + be, at V_RUN
  const needFor = (r, p, t0, al, be, v = V_RUN) => { const l = r && plan.get(K(r)); if (!l || al <= 0) return 0; return (l.t + hyp(l.p, p) / v - t0 - be) / al };
  // where the ball was at t on the segments planned so far: a clone not tied anywhere follows his place in the shape around it a second or so late
  const segPlan = (t) => { const S = T.segs; let lo = 0, hi = S.length - 1; if (hi < 0 || t < S[0].t0) return null; while (lo < hi) { const md = (lo + hi + 1) >> 1; if (S[md].t0 <= t) lo = md; else hi = md - 1 } return S[lo] };
  const ballPlan = (t) => { const sg = segPlan(t); if (!sg) return C; if (sg.type === 'restart') return t >= sg.t1 && sg.dlv ? sg.dlv.to : sg.spot; const a = sg.fromT || sg.from || C, b = sg.toT || sg.to || a; return t >= sg.t1 ? b : lp(a, b, clamp((t - sg.t0) / Math.max(1e-6, sg.t1 - sg.t0), 0, 1)) };
  const LAG = 1.2;
  let runBar = -Infinity; // the last offside's flag, or the whistle of the last foul by the clone with the ball: no clone sets off for what comes after it before that
  let seen = -Infinity; // the earliest a clone sets off for what the minute being built holds (SEEN), except for the last LOOK s before his touch
  const runPlan = (r, p, t, bp, ps, notBefore) => { // when he sets off for a touch at p at t (early enough, never before he is free), and when he can be there at the fastest. A clone with far to run may set off up to LOOK_FAR s before the touch, from the place he is expected at t - LOOK, once the minute that holds it is known (seen)
    notBefore = Math.max(notBefore, runBar); const l = plan.get(K(r)), tf = Math.max(notBefore, l ? l.t : -Infinity), tq = Math.max(tf, t - LOOK), q = expect(r, tq, l && l.t >= tq ? bp : ballPlan(tq - LAG), ps, false), from = Math.max(tf, Math.min(seen, t - LOOK), t - clamp(hyp(q, p) / V_RUN + .6, 1.2, LOOK_FAR));
    return { q, from, arr: from + hyp(q, p) / V_RUSH + .15 };
  };
  const runTo = (r, p, t, bp, ps, notBefore = -Infinity, has = -Infinity) => { if (!F(r)) return t; const { from, arr } = runPlan(r, p, t, bp, ps, Math.max(notBefore, has)); T.runs.push({ key: K(r), at: { x: p.x, y: p.y }, t, from, has }); return arr }; // has: until when he still has the ball himself, and stays with it (applyRuns)
  const arriveBy = (r, p, t, bp, ps, notBefore = -Infinity) => (F(r) ? runPlan(r, p, t, bp, ps, notBefore).arr : t);
  // a clone with the ball waits for a duel only as long as the opponent needs at a hurry, so play does not stop for a clone who can get there sooner
  const hurryFor = (r, p, t0, be, bp, ps, nb = -Infinity) => Math.min(needFor(r, p, t0, 1, be), Math.max(0, arriveBy(r, p, t0 + be, bp, ps, nb) - t0 - be));
  // the end of the last restart of the other side that held the clones of side s off the ball after the runs (outside the area at a goal kick, 9.15 m away at a free
  // kick, out of the area and the arc at a penalty), when it ended less than LOOK_FAR s before t: none of them sets off for the ball before it is played (a clone with far to run may set off up to LOOK_FAR s before the touch)
  const heldTill = (s, t) => { for (let j = T.segs.length - 1; j >= 0 && T.segs[j].t1 > t - LOOK_FAR; j--) { const q = T.segs[j], p = q.setp; if (p && p.s !== s && !p.gatherOnly && p.kind !== 'throw-in' && p.kind !== 'corner') return q.t1 } return -Infinity };
  // as needFor, for a restart: a clone still busy starts from where he is tied, the others from where they are expected in the shape around bp, where play last was
  const needAt = (r, p, t0, be, bp, ps, v = V_RUN) => { const l = r && plan.get(K(r)); if (l && l.t >= t0) return needFor(r, p, t0, 1, be, v); return F(r) ? hyp(expect(r, t0, bp, ps, false), p) / v - be : 0 };
  const passT = (d, via) => fly(d, clamp(d / 26, .55, 2) * PACE) + (via ? .3 * PACE : 0), carryT = (d, via) => Math.max(.35, d / V_CARRY) + (via ? .3 : 0);
  // Restarts: where the dead ball is put down, and where the clone who takes it stands
  const restartSpot = (kind, s, z, ka, kb) => {
    if (kind === 'penalty') return { x: CX, y: oppGoalY(s) + (s === 0 ? 1 : -1) * SPOT_D };
    if (kind === 'goal-kick') return gkPoint(s, ka);
    if (kind === 'corner') { const c = toField(s, 1, ZLANE[z] === 0 ? 0 : 1); return { x: c.x + (c.x < CX ? .7 : -.7), y: c.y + (c.y < CY ? .7 : -.7) } } // at the flag on the zone's side
    if (kind === 'throw-in') { const ln = ZLANE[z] === 1 ? (kb < .5 ? 0 : 2) : ZLANE[z], p = toField(s, clamp((ZLINE[z] - .5) / 5 + (ka - .5) * .12, .05, .95), ln === 0 ? 0 : 1); return { x: p.x, y: p.y } } // on the touchline
    return zonePoint(s, z, ka, kb);
  };
  const takerFeet = (kind, p, s) => (kind === 'throw-in' ? { x: p.x, y: p.y } : kind === 'corner' ? { x: p.x + (p.x < CX ? -.8 : .8), y: p.y + (p.y < CY ? -.8 : .8) } : feet(p, s, kind === 'penalty' ? 1.6 : kind === 'goal-kick' ? .5 : HOLD_D));
  // the team-mate (no goalkeeper) expected nearest to p at t, other than the clones in excl
  // the kick-off's second clone at the centre spot: the most advanced of the side after the taker, the nearest to the spot among equals
  const koMate = (s, excl, t) => { let best = null, bl = -1, bd = Infinity; for (const f of T.figs) { if (f.s !== s || inGoal(f) || excl.some((x) => same(x, [f.s, f.k])) || !onAt([f.s, f.k], t)) continue; const l = LD[m.slots[s][f.slot].slice(1)], d = hyp(expect([f.s, f.k], t, C, s, true), C); if (l > bl + 1e-9 || (Math.abs(l - bl) < 1e-9 && d < bd)) { best = [f.s, f.k]; bl = l; bd = d } } return best };
  const longGK = (a) => a.tz !== GKZ && (a.ts === a.s ? ZLINE[a.tz] : 6 - ZLINE[a.tz]) >= 3; // a goal kick to the MF line or beyond, the long kick
  const mateNear = (s, excl, p, t, bp = p, ok = null) => { let best = null, bd = Infinity; for (const f of T.figs) { if (f.s !== s || inGoal(f) || excl.some((x) => same(x, [f.s, f.k])) || !onAt([f.s, f.k], t) || (ok && !ok([f.s, f.k]))) continue; const d = hyp(expect([f.s, f.k], t, bp, s, false), p); if (d < bd) { bd = d; best = [f.s, f.k] } } return best };
  // a clone's line by his slot (GK, DF, DM, MF, AM, FW); where the opponents of side s are expected at t with the ball at bp;
  // the nearest of them to p, and to the ball's path from a to b with its first and last 3 m apart (the passer and the receiver stand there), in metres
  const lineOfR = (r) => { const f = F(r); if (!f) return null; const sl = m.slots[f.s][f.slot]; return sl === 'GK' ? 'GK' : sl.slice(1) };
  // the forward's side's next action is his own move to the MF line or deeper (or back to his keeper): he lays the ball off backwards in it
  const layNext = (r, s, nx) => lineOfR(r) === 'FW' && !!nx && nx.k === 'keep' && nx.s === s && nx.ts === s && same(nx.a, r) && ZLINE[nx.tz] <= 3;
  // after action n of row ri, the forward's side keeps the ball on the FW line and then moves it to the MF line or deeper: he is not drawn taking his marker on before it.
  // UI-1245: his side's moves, not his own alone: a take-on whose ball a team-mate then takes back out of the box is a scene the page does not show
  const layAhead = (r, s, ri, n) => { if (lineOfR(r) !== 'FW') return false; let i = ri, j = n; for (let k = 0; k < 6; k++) { j++; while (m.rows[i] && j >= m.rows[i].acts.length) { i++; j = 0 } const nx = m.rows[i] ? m.rows[i].acts[j] : null; if (!nx || nx.k !== 'keep' || nx.s !== s || nx.ts !== s) return false; if (ZLINE[nx.tz] <= 3) return true; if (ZLINE[nx.tz] !== 5) return false } return false };
  const lastLine = (r) => { const l = lineOfR(r); return l === 'DF' || l === 'GK' }, fullBack = (r) => { const f = F(r); return !!f && /^[LR]DF$/.test(m.slots[f.s][f.slot]) };
  // A drawn clone follows his place in the shape as fast as he runs, so at t he stands anywhere from where the plan has him to that place, as the
  // averaged ball and share of possession (refPlan) put it at t and over the LAG s before, and between those places
  // after a corner or a crossed free kick the defenders are still coming out of the area towards their places in the shape (areaMarks)
  const refPlan = (s, t, bp) => { // the averaged ball and share of possession (shapeRef) expected at t: the segments planned so far, then the ball at bp with side s
    const end = T.segs.length ? T.segs.at(-1).t1 : -Infinity; let x = 0, y = 0, p = 0, w = 0, ps = s;
    for (let dt = SEEN; dt >= -3 * SHAPE_S; dt -= .3) {
      const sg = t + dt < end ? segPlan(t + dt) : null; if (!sg && t + dt < end) break;
      const q = sg && playAt(sg, (t + dt - sg.t0) / Math.max(1e-6, sg.t1 - sg.t0)); if (q && (q.kick || sg.kickoff)) break;
      const b = sg ? ballPlan(t + dt) : bp, g = Math.exp(-.5 * (dt / SHAPE_S) ** 2); if (q) ps = q.poss ?? ps;
      x += b.x * g; y += b.y * g; p += ps * g; w += g;
    }
    return w ? { x: x / w, y: y / w, p: p / w } : { x: bp.x, y: bp.y, p: s };
  };
  const oppsAt = (s, t, bp) => {
    const rs = [t - LAG, t - LAG / 2, t].map((v) => refPlan(s, v, bp)), O = [];
    for (const f of T.figs) {
      if (f.s === s || !onAt([f.s, f.k], t)) continue;
      let hp = null; for (const b of rs) { const e = expect([f.s, f.k], t, b, b.p, false), h = shapeTarget(f, b, b.p, false, t, T.lat); O.push(e, h, lp(e, h, 1 / 3), lp(e, h, 2 / 3)); if (hp) O.push(lp(hp, h, 1 / 2)); hp = h }
    }
    let g = null; for (let j = T.segs.length - 1; j >= 0; j--) { const q = T.segs[j]; if (q.setp) { g = q; break } if (q.t1 < t - 3) break }
    if (g && (g.setp.kind === 'corner' || g.setp.kind === 'cross') && g.setp.s === s && g.t1 > t - 3) {
      const b = rs[rs.length - 1], def = [];
      for (const f of T.figs) {
        const r = [f.s, f.k]; if (f.s === s || !onAt(r, g.t1) || inGoal(f)) continue;
        if (T.runs.some((x) => x.key === K(r) && x.t > g.t1 && x.t <= g.t1 + 3.5)) continue;
        def.push(f);
      }
      for (const [f, p] of areaMarks(g.setp, def)) {
        const h = shapeTarget(f, b, b.p, false, t, T.lat);
        for (const v of [t - .4, t - .2, t]) O.push(toward(p, h, V_SHAPE * Math.max(0, v - g.t1)));
      }
    }
    return O;
  };
  const nearOpp = (O, p) => O.reduce((d, q) => Math.min(d, hypM(p, q)), Infinity);
  const pathOpp = (O, a, b) => { const ax = a.x, ay = a.y * KY, dx = b.x - ax, dy = b.y * KY - ay, L = Math.hypot(dx, dy); if (L < 6) return Infinity; let d = Infinity; for (const q of O) { const u = clamp(((q.x - ax) * dx + (q.y * KY - ay) * dy) / (L * L), 3 / L, 1 - 3 / L); d = Math.min(d, Math.hypot(q.x - ax - u * dx, q.y * KY - ay - u * dy)) } return d };
  // a forward's pass back: the team-mate outside the last line whose spot, between 5 m and SHORT_M from the ball, not ahead of it (up to `ahead` ahead)
  // and nearer his own goal than cap, has no opponent within FREE_M + FREE_X of where they may be drawn (oppsAt); the spot the one he is expected at, or up to
  // 8 m from it into space, coming at most 8 m towards the ball. A forward takes it only when his own ball on to P1 does not go back. Of the free spots the
  // nearest to where he is expected and to the end of the move; when none is free, the freest. Null when no team-mate can take it. `ahead` = H lets a
  // team-mate square or ahead take a forward's ball when none is behind him
  const shortBack = (s, from, P1, excl, t, O, cap = H, ahead = 1) => {
    const gy = ownGoalY(s), dep = (p) => Math.abs(p.y - gy); let best = null, bs = Infinity;
    for (const f of T.figs) {
      const r = [f.s, f.k]; if (f.s !== s || inGoal(f) || excl.some((x) => same(x, r)) || !onAt(r, t) || lastLine(r)) continue;
      const E = expect(r, t + .5, from, s, false), dE = hypM(from, E), E0 = dE > SHORT_M - 2 ? towardM(E, from, Math.min(8, dE - SHORT_M + 2)) : E, fw = lineOfR(r) === 'FW';
      for (let k = 0; k < 17; k++) {
        const rad = k ? (k < 9 ? 4 : 8) : 0, an = (k % 8) * Math.PI / 4;
        const Q = clampField({ x: E0.x + rad * Math.cos(an), y: E0.y + rad / KY * Math.sin(an) }), d = hypM(from, Q);
        if (d > SHORT_M || d < 5 || dep(Q) > dep(from) + ahead || dep(Q) >= cap || (fw && dep(P1) < dep(Q) - 3 / KY)) continue;
        const fr = nearOpp(O, Q), sc = .25 * hypM(Q, E) + .1 * hypM(Q, P1) - Math.min(fr, 12) + (fr < FREE_M + FREE_X ? 40 : 0);
        if (sc < bs) { bs = sc; best = { M: r, Q, fr } }
      }
    }
    return best;
  };
  // a give-and-go from A to P for the clone w of side s: the team-mate expected nearest the middle, and the point Q he plays it back from, near the middle on his side of it
  const giveGo = (w, A, P, s, t, mk = null, force = false) => { // back from the FW line into the own half (not a mistake, WM-247), the first ball goes to a team-mate short of the halfway line, as the relay below; force: even back into his own half, a short spot from shortBack even when not fully free, and the team-mate nearest the middle only when shortBack returns null
    const gy = ownGoalY(s), up = s === 0 ? -1 : 1, dep = (p) => Math.abs(p.y - gy), back = !mk && dep(A) >= H * .8 && dep(P) < H * .5;
    const mid = back ? { x: lp(A, P, .35).x, y: gy + up * H * .62 } : lp(A, P, .5), M = mateNear(s, [w], mid, t, A, (r) => mk || lineOfR(r) !== 'FW' || dep(P) >= dep(mid) + 6); if (!M) return null;
    const Q0 = toward(mid, expect(M, t + .5, A, s, false), 6), dq = hyp(P, Q0), Q = clampField(dq < 6 && dq > 1e-6 ? lp(P, Q0, 6 / dq) : Q0); // at least 6 units from P
    const g = { M, Q: back ? clampField({ x: Q.x, y: gy + up * clamp(dep(Q), H * .55, H * .72) }) : Q, i: -1 };
    if (mk || lineOfR(w) !== 'FW' || dep(g.Q) >= dep(A) - 3 / KY) return g;
    if (back && !force) return null; // a forward who takes the ball into his own half runs with it; a short ball back would return to him far behind
    const sb = shortBack(s, A, P, [w], t, [...oppsAt(s, t + .5, A), P]); // his marker follows him to P: a forward's first ball back goes short, to a free team-mate outside the last line
    return sb && (sb.fr >= FREE_M + FREE_X || force) ? { M: sb.M, Q: sb.Q, i: -1 } : force ? g : null; // no free team-mate: he runs with it himself, unless BACK_RUN_M forbids the run (force): then the freest short spot, else the team-mate nearest the middle
  };
  T.runs = []; T.boards = []; T.calls = [];
  // An offside (WM-176): the team-mate the ball is played to stands, when it is played, in the opponent half and nearer the goal line than the ball and the
  // second-last opponent, the defenders standing where the shape puts them. The free kick is taken where he stood: inside the line the export gives it
  // (the defending side's DF, DM or MF line, the lane facing the zone) whenever that spot is beyond the second-last opponent and the ball; otherwise as near it as he can stand
  const depthIn = (ds, p) => Math.abs(p.y - ownGoalY(ds)); // from the goal line side ds defends
  // where the defenders stand once settled around the ball at bp: each in his place in the shape, the one facing the carrier on him
  const secondLastAt = (ds, t, bp, ps, onB) => { const d = []; for (const f of T.figs) if (f.s === ds && onAt([f.s, f.k], t)) d.push(same(onB, [f.s, f.k]) ? depthIn(ds, bp) - 2.4 : depthIn(ds, shapeTarget(f, bp, ps, false, t, T.lat))); d.sort((p, q) => p - q); return d.length > 1 ? d[1] : d.length ? d[0] : H / 2 };
  const offsideSpot = (a, P0, t0, ka, kb, O) => {
    const ds = a.ts, Lt = ZLINE[a.tz] || 1, ln = ZLANE[a.tz] ?? 1;
    const L = secondLastAt(ds, t0, P0, a.s, a.b && onAt(a.b, t0) ? a.b : null); // the carrier holds the ball long enough for them to settle (OFF_HOLD)
    const near = Math.min(L, depthIn(ds, P0), H / 2 - 1.5 + OFF_M), dmax = near - OFF_M; // where he may stand at most, from the goal line
    const lo = (Lt - 1) * H / 5 + .2 + HOLD_D, hi = Lt * H / 5 - .2 + HOLD_D; // he stands HOLD_D behind the ball he receives, which is where the free kick is taken
    // inside the export's line, OFF_M beyond the line, or, to stay inside it, as little as OFF_MIN; when the line lies in front of the defenders or the ball, OFF_M beyond them
    const dO = Math.max(1.2, dmax >= lo ? Math.max(lo, Math.min(dmax - ka * 1.2, hi)) : near - OFF_MIN >= lo ? lo : dmax);
    const xl = toField(ds, .5, (ln + .5) / 3 + (kb - .5) * .17).x, SO = { x: clamp(xl, 3, W - 3), y: ds === 0 ? H - dO : dO };
    const dq = Math.max(.6, dO - HOLD_D), Q = { x: SO.x, y: ds === 0 ? H - dq : dq };
    return { O, SO, Q, L, lo, hi };
  };
  // holder: the clone with the ball at his feet (null: the ball is loose or dead); held: the keeper has it in his hands;
  // dead: play has stopped: { at } a free kick or penalty given where the ball is; { away } the ball is off the pitch or must be taken elsewhere (kind and spot: the restart it went out for); keeper: a shot off target over the goal line the export gives back to the keeper, taken as a goal kick
  let liveB = C, holdArr = 0; // where the ball was last played: the clones' shape is around it until a restart; when the clone a pass is played to can reach it
  let tau = 0, ball = C, poss = 0, kickoff = true, koGoal = false, debt = 0, holder = null, dead = null, held = false; // debt: play time run over the 4 s a minute has, won back on the next short moves
  let beat = null; // { f, y }: the clone who last beat his marker in a dribble, while the ball stays his, and the depth along the pitch the dribble ended at
  let onward = null; // { f, z, x, y }: the clone with the ball, the zone and the unit vector of his last carry
  let layOn = null; // { f }: the forward who held the ball up at the end of the last action, to lay it off backwards in the next
  let spell = null; // the clone with the ball at his feet, { k: his key, at: where he got it, top: the point nearest the other goal he has had it at (at when absent) }: a run with the ball is measured from there (CARRY_LEN, CARRY_SIDE)
  const topOf = (r, s, p) => fwdOf(s, spell && r && spell.k === K(r) ? spell.top || spell.at : null, p); // of the spell of r (if it is his) and p, the point nearest the other goal
  // outRest: a ball out of play resting beyond the line: since when (t), where (at), and since when the word OUT is up (outT). The segment that follows
  // keeps it drawn there until it has rested OUT_HOLD s (restOf), and only then hides it
  let outRest = null;
  const restOf = (t) => (outRest ? Math.max(0, OUT_HOLD - (t - outRest.t)) : 0);
  // WM-161: the fourth official's board for a change called while the ball is in play, up from the call until the change is made,
  // is withdrawn or lapses, or its clone leaves the pitch otherwise (hurt, sent off)
  const callEnd = (e, t) => { if (SUBK.has(e.k) || e.k === 'withdrawn' || e.k === 'lapsed' || e.k === 'red' || e.k === 'second-yellow') for (const c of T.calls) if (c.end === Infinity && c.s === e.s && (same(c.b, e.b) || same(c.b, e.a))) c.end = t };
  const stopSeg = (inj, subs, ri, nx = []) => { // play stops for an injury or a substitution, with the ball at the feet of the clone who has it
    const dur0 = inj ? HOLD.injury : HOLD.sub, t = tau;
    let dur = dur0, hd = holder, sin = false;
    const hurt = !!(hd && inj && same(inj.a, hd)); // in the samples, the clone with the ball is the one hurt
    if (hd && (hurt || subs.some((e) => same(changeOf(e).off, hd)))) { // the clone with the ball goes off, or is hurt: the team-mate nearest it comes for it, and has it when play goes on
      const off = new Set(subs.map((e) => changeOf(e).off).filter(Boolean).map(K).concat(inj ? [K(inj.a)] : [], nx.filter((a) => a && a.a).map((a) => K(a.a)))), P = feet(ball, hd[0], HOLD_D); // not a clone the ball goes to next
      let best = null, bd = Infinity;
      for (const f of T.figs) { const r = [f.s, f.k]; if (f.s !== hd[0] || inGoal(f) || off.has(K(r)) || !onAt(r, t) || !onAt(r, t + dur0)) continue; const d = hyp(expect(r, t, ball, poss, false), P); if (d < bd) { bd = d; best = r } }
      if (best) { hd = best; holder = best; spell = { k: K(best), at: ball }; sin = true; dur = Math.max(dur0, arriveBy(best, P, t + dur0, ball, poss, t) + .1 - t); runTo(best, P, t + dur, ball, poss, t) }
      else if (hurt) hd = null; // nobody to come for it: the ball stays by the clone hurt
    }
    push({ type: 'stop', t0: t, t1: t + dur, from: ball, to: ball, ri, inj, subs, stop: !!inj && inj.s === m.stopSide, hold: true, poss, holder: hd, sin });
    if (hd) tie(hd, feet(ball, hd[0], HOLD_D), t + dur);
    const mn = minLbl(m.rows[ri]);
    for (const e of subs) {
      const c = changeOf(e), out = F(c.off), inn = F(c.on);
      if (out) { out.exitStart = t + dur * (inj ? .45 : .05); out.exitEnd = t + dur + 1.2 }
      if (inn) inn.enter = t + dur * (inj ? .42 : .2);
      if (c.off) gone.add(K(c.off));
      mark(c.off, 'off', mn, t + dur * (inj ? .45 : .05), e); mark(c.on, 'on', mn, t + dur * (inj ? .42 : .2));
    }
    if (inj) { // a clone hurt by the foul that has just put him down stays down: he does not get up and go down again
      const f = F(inj.a), up = t + dur * .45, l = f && f.lies && f.lies[f.lies.length - 1]; if (l && l[2] && l[0] < t && t - l[1] < 1) l[1] = up; else if (f) (f.lies || (f.lies = [])).push([t, up]); mark(inj.a, 'injury', mn, t, inj) }
    tau += dur; return t;
  };
  const fkOut = (row, n, a) => { if (!a || a.k !== 'foul') return null; const fe = row.ev.find((e) => e.n === n && e.k === 'foul') || { s: 1 - a.s, how: '' }; return fe.how === 'penalty' ? null : { s: a.s, z: a.z, gy: ownGoalY(fe.s) } }; // see ZOUT
  const addRow = (r, ri) => { // one minute, built once; the hosted page builds each minute as it arrives
    T.mstart[ri] = tau; seen = tau - SEEN;
    for (const e of r.ev) if (SWAPK.has(e.k) && e.a && e.b) { // WM-256: when the keeper starts to leave, or the goalkeeper comes on
      const a = F(e.a), b = F(e.b); if (a && b) T.swaps[a.s].push({ p: a.ap.i, q: b.ap.i, at: e.k === 'in-goal' ? () => b.exitStart : () => a.enter });
    }
    let reveal = null, toldT = null, goalT = null, evT = null; // when the line is shown: at a goal, else at the told action, else at the first stoppage of the minute
    const kick = r.ev.find((e) => e.k === 'second-half' || e.k === 'extra-time' || e.k === 'extra-second');
    // at a kick-off every clone is drawn in his place for it (targets, ko), so none stays tied where the play before left him: expect has
    // each one there, as at the match's first kick-off, and the kick-off's pass goes to where its receiver is
    if (kick) { push({ type: 'kick', t0: tau, t1: tau + HOLD.kick, from: C, to: C, poss: kick.s, ri, hold: true, kind: kick.k }); ball = C; holder = null; spell = null; dead = null; held = false; tau += HOLD.kick; kickoff = true; plan.clear() }
    const early = (e) => e.n == null || e.n < 0; // before the minute's first action; a clone hurt in an action leaves at its end
    const inj0 = r.ev.find((e) => e.k === 'injury' && early(e)), subs0 = r.ev.filter((e) => SUBK.has(e.k) && early(e)).map(subEv);
    // a change called before the minute's first action (at a stop of the user's, or at the AI's minute) puts the board up
    for (const e of r.ev) if (early(e)) { if (e.k === 'called' && e.b) T.calls.push({ s: e.s, b: e.b, on: e.on || null, t0: tau, end: Infinity }); else callEnd(e, tau) }
    if (inj0 || subs0.length) reveal = stopSeg(inj0, subs0, ri, [r.acts[0], r.acts[1]]);
    // a stop of the match's own (WM-160) holds the hosted page at the end of the action that caused it: the red card shown, the
    // injured clone down, the interval's whistle; the page draws nothing after it until the host plays on (HOST.limit)
    const own = r.ev.find((e) => e.k === 'stop' && e.how !== 'user' && e.how !== 'before-kick-off'), cause = (e, ks) => own && e && ks.includes(e.k) && own.a && same(e.a, own.a);
    if (own && own.how === 'injury' && inj0 && cause(inj0, ['injury'])) T.holds[ri] = tau;
    // an action the export gives no clone (WM-155: the goal kick and the ball of a side with no keeper on the pitch) is played by the
    // side's clone nearest the ball; the next minute's first action is given one now, since the last action here looks ahead to it
    for (const row of [r, m.rows[ri + 1]]) if (row) for (const a of row.acts) if (!a.a) a.a = mateNear(a.s, [], ball, tau);
    r.acts.forEach((a, n) => {
      if (a.k === 'own-goal' && a.og && !a.sh) a.sh = a.og; // the author takes the shooter's part, the clone who played the ball in stays in x
      if (a.k === 'own-goal' && a.og) a.oo = a.rd = undefined; // nobody goes on to beat the keeper: he stays on his line, and the author touches the ball played in
      const next = n < r.acts.length - 1 ? r.acts[n + 1] : (m.rows[ri + 1] ? m.rows[ri + 1].acts[0] : null);
      if (breakAct(a) && a.z0 === undefined) { // a break starts where the ball is won and runs up the pitch in the runner's lane, or in the zone the action ends in when the side keeps it or is fouled
        a.z0 = a.z; const rf = F(a.a), sl = rf && m.slots[a.s][rf.slot], ln = sl && sl !== 'GK' ? (sl[0] === 'L' ? 0 : sl[0] === 'R' ? 2 : 1) : ZLANE[a.z0];
        a.z = a.k === 'keep' || (a.k === 'foul' && a.ts === a.s) ? a.tz : 12 + ln;
      }
      ZOUT = [fkOut(r, n, a), next && fkOut(n < r.acts.length - 1 ? r : m.rows[ri + 1], n < r.acts.length - 1 ? n + 1 : 0, next)].filter(Boolean);
      const k1 = hash(mi * 1000 + ri, n, 1), k2 = hash(mi * 1000 + ri, n, 2), k3 = hash(mi * 1000 + ri, n, 3), k4 = hash(mi * 1000 + ri, n, 4);
      const fwd = -back(a.s), ko0 = kickoff, evs = r.ev.filter((e) => e.n === n);
      if (beat && !same(holder, beat.f)) beat = null; // the ball left him since his dribble
      if (onward && !same(holder, onward.f)) onward = null; // the ball left him since his carry
      const layNow = layOn && same(holder, layOn.f) ? layOn : null; layOn = null; // the forward who held the ball up is laying it off backwards in this action
      // ── a restart: the dead ball is put down on its spot when the clone who takes it gets there. He plays it to the clone in control of the action;
      // when that is himself, the restart is his move (a pass, a throw, a cross, a shot), or, when his action is a duel, a team-mate gives it back to him ──
      let deadK = null, setp = null, tfeet = null, ruK = null;
      // a shot off target over the goal line that the export gives back to the keeper (WM-175's ball gathered, re 'keeper') is a goal kick as well: the keeper
      // puts the ball down in the goal area and kicks it, and plays it to the clone in control when that is not himself
      const spK = a.sp || (dead && dead.keeper && !kickoff ? 'goal-kick' : null), gk0 = !a.sp && spK ? gkRef(a.s, tau) : null;
      if (spK && !kickoff) {
        // a free kick whose own action ends in a foul on its taker is played short to a team-mate, who plays it back to him, also when the record gives it no `out`
        // (behind the AM line, after an offside): with the kick as his own move he was fouled at the spot with the ball still down
        const short = a.out === 'pass' || (!a.out && a.k === 'foul' && evs.some((e) => e.k === 'foul' && same(e.b, a.a)));
        const kind = spK, own = kind !== 'throw-in' && !(kind === 'free-kick' && short) && !(gk0 && !same(gk0, a.a)); // corners, penalties, goal kicks, free kicks shot or crossed
        let by = gk0 || (own || !a.by || !onAt(a.by, tau) ? a.a : a.by); const t0r = tau;
        const spot = dead && dead.kind === kind && dead.spot ? dead.spot : kind === 'free-kick' && dead && dead.at ? dead.at : restartSpot(kind, a.s, a.z, k3, k4);
        const tf = takerFeet(kind, spot, a.s), hidden = !dead || !dead.at || hyp(dead.at, spot) > .5;
        let mode = 'own';
        if (!own) mode = !same(by, a.a) ? 'to' : (a.k === 'keep' || a.k === 'lost' || (SHOTS.has(a.k) && a.sh && !same(a.sh, a.a))) ? 'own' : 'mate'; // an offside: the clone caught plays the restart short to a team-mate, who plays it on to him
        if (!own && same(by, a.a) && zoneOff(a.s, a.z, spot) >= 1) mode = 'mate'; // the spot outside his zone (a free kick for offside is taken where the clone caught stood): he plays it short to the team-mate nearest, who plays it on to him in the zone (also when he then sets up a team-mate's shot). Never with a touch and a run of his own, since a taker may not play the ball again before another player has touched it (Laws 13 and 15)
        // a clone who has just come on runs in from the halfway line (ENTRY): a restart he cannot reach in time is taken by the team-mate nearest the spot
        const late = (r) => { const f = F(r); return onAt(r, t0r) && f.enter > 0 && !plan.get(K(r)) && hyp(ENTRY(f), tf) / V_RUSH > t0r - f.enter };
        if (!own && late(by)) { const r = mateNear(a.s, [by, a.a], spot, t0r, liveB, (x) => !late(x)); if (r) { by = r; mode = 'mate' } }
        const lgk = kind === 'goal-kick' && longGK(a), setK = { 'throw-in': .1, 'free-kick': a.out === 'pass' ? .3 : .4, corner: .5, penalty: .7, 'goal-kick': .15 }[kind];
        const lt = plan.get(K(by)), arr = Math.max(0, dead && dead.off ? needAt(by, tf, t0r, 0, liveB, 1 - a.s, V_TAKE) : needFor(by, tf, t0r, 1, 0, V_TAKE), lt && lt.t < t0r - 1 ? arriveBy(by, tf, t0r, liveB, a.s) - t0r : 0); // after an offside the taker comes from his place in the shape; when his last touch is older than a second, from where the shape has taken him since
        // a ball out of play rests beyond the line first (rest), out of the time the taker needs to reach the spot; then it is hidden until he is there
        const rest = hidden ? restOf(t0r) : 0, gone0 = hidden ? Math.max(GONE_MIN, arr) : 0; let gone = rest ? Math.max(gone0, rest + GONE_MIN) : gone0;
        let pk = null; // the ball rests near the spot: he picks it up there (pk.t), is at the spot with it (pk.c), and has it over his head or down on the spot by `gone`
        if (rest && outRest && kind !== 'penalty' && hyp(outRest.at, tf) <= PICK_R) {
          const A = outRest.at, fc = sgn((tf.x - tf.y) - (A.x - A.y)), g = { x: A.x - fc * PICK_AT.d / 2, y: A.y + fc * PICK_AT.d / 2 }; // his feet, the ball in front of him the way he carries it
          const arrB = Math.max(0, needFor(by, g, t0r, 1, 0, V_TAKE), lt && lt.t < t0r - 1 ? arriveBy(by, g, t0r, liveB, a.s) - t0r : 0), t = Math.max(rest - PICK_T / 2, arrB); // the ball leaves the ground once it has rested OUT_HOLD s
          pk = { t, c: t + PICK_T + hyp(g, tf) / V_PICK, g, fc }; gone = Math.max(gone, pk.c + (kind === 'throw-in' ? 0 : PLACE_T)); // a throw-in: he raises it over his head as he reaches the line
        }
        const timing = (gone, place = true) => { // when the ball is put in play, and where it goes, with the ball hidden for its first `gone` seconds
          // the taker of a corner, a penalty or a free kick shot or crossed may come from anywhere: he sets off up to LOOK s before he is due, at full speed, and the kick waits for him
          let far = 0;
          if (own && kind !== 'goal-kick') { const l = plan.get(K(by)), ts = t0r + Math.max(arr, gone) - LOOK; if (!l || l.t < ts) far = Math.max(0, ts + hyp(expect(by, ts, ballPlan(ts - LAG), a.s, false), tf) / (RUSH_MAX * .78) - (t0r + gone + setK)) }
          let setup = setK;
          if (!hidden) setup = Math.max(setup, arr + .1); // he walks up to the ball where the foul was
          setup += far;
          const atSpot = far > 0 ? setK + far : Math.max(arr, gone) - gone; // when he is at the spot, after `gone`: a taker coming from far gets there as the kick was due
          if (place && !pk && PLACE_K.has(kind)) setup = Math.max(setup, atSpot + PLACE_T + .1); // there, he lifts the ball and puts it down on the spot
          let dlv = null;
          if (mode !== 'own') {
            const th = kind === 'throw-in'; let recv = mode === 'to' ? a.a : mateNear(a.s, [by, a.a], spot, t0r + gone + setup, liveB) || a.a;
            const aim = mode === 'to' ? zonePoint(a.s, a.z, k3, k4) : { x: spot.x + (th ? (spot.x < CX ? 8 : -8) : (k1 - .5) * 12), y: spot.y + fwd * (k2 < .35 ? -4 : 5) };
            let to = clampField(toward(expect(recv, t0r + gone + setup + .6, spot, a.s, false), aim, V_RUN * .6));
            to = intoZone(a.s, a.z, to); // where the action is: to the clone in control, or to the team-mate who plays it on
            if (!th && hyp(spot, to) < 1) { const r = zoneRect(a.s, a.z), c = { x: r.x + r.w / 2, y: r.y + r.h / 2 }; to = intoZone(a.s, a.z, hyp(spot, c) > 1 ? toward(spot, c, 4) : { x: spot.x, y: spot.y + fwd * 4 }) } // the spot in a corner of the zone, and the clone there too: the ball goes to him 4 m inside it, not to the taker's feet
            if (th) { to = toward(spot, to, 18); if (Math.abs(to.x - spot.x) < 4) to.x = spot.x + (spot.x < CX ? 4 : -4); to = intoZone(a.s, a.z, clampField(to), .5) } // a throw: at most 18 m, at least 4 m in
            if (th && hypM(spot, to) > throwCap(to, a.s)) { const Q = clampField(towardM(spot, to, THROW_R)), r2 = mateNear(a.s, [by, a.a], Q, t0r + gone + setup, liveB); if (r2) { to = Q; recv = r2 } } // the zone is further: to the team-mate on the way, who plays it to the clone in control
            const d = hyp(spot, to), dur = th ? clamp(d / 15, .6, 1.3) * PACE : passT(d);
            setup = Math.max(setup, needAt(recv, feet(to, a.s, HOLD_D), t0r, dur, liveB, a.s, 16) - gone); // the ball is put in play when he can be there
            dlv = { to, recv, dur, th, h0: th ? THROW_H : 0, loft: th ? 1.2 : d > 20 ? Math.min(4, d * .09) : 0 };
          }
          return { setup, dlv, len: gone + setup + (dlv ? dlv.dur : 0), atSpot };
        };
        const { setup, dlv, len, atSpot } = timing(gone);
        debt += Math.max(0, len - timing(gone0, false).len); // what the rest, a pick-up or a placing adds to the restart is won back on the next moves, as play run over the pace is
        const pl = !pk && PLACE_K.has(kind) && !lgk ? { t: gone + atSpot } : null; // when he lifts the ball and puts it down; a long goal kick: he uses that time for his run-up
        let ru = null; // time left before the kick: he steps back 2 units (4.5 for a penalty), 1 to the side of his standing foot, and runs in over RUN_UP s (a penalty: as the shot is due)
        if ((PLACE_K.has(kind) || kind === 'penalty')) { const t = pl ? pl.t + PLACE_T : gone + (lgk ? atSpot : 0); if (gone + setup - t >= (lgk ? .3 : RUN_UP + .3) - 1e-6) {
          const aim = dlv ? dlv.to : kind === 'goal-kick' ? (lgk ? zonePoint(a.ts, a.tz, .5, .5) : { x: CX, y: CY }) : { x: CX, y: oppGoalY(a.s) }, ux = aim.x - spot.x, uy = aim.y - spot.y, L = Math.hypot(ux, uy) || 1, vx = ux / L, vy = uy / L, sd = m.apps[by[0]][by[1]].foot === 'left' ? -1 : 1;
          const bk = kind === 'penalty' ? 4.5 : 2; ru = { t, x: clamp(spot.x - vx * bk + vy * sd, 1 - MX, W + MX - 1), y: clamp(spot.y - vy * bk - vx * sd, 1 - MY, H + MY - 1), c: lgk } } } // c: a long goal kick, kicked at the end of the contest (k)
        setp = { kind: kind === 'free-kick' && a.out === 'cross' ? 'cross' : kind, spot, s: a.s, taker: by, blk: a.k === 'blocked', dfk: kind === 'free-kick' && a.out === 'shot' }; // blk, a free kick the wall blocks; dfk, a direct free kick
        const rs = push({ type: 'restart', kind, t0: t0r, t1: t0r + len, spot, tf, by, gone, setup, arr, hidden, dlv, mode, setp, act: a, ri, n, next, rest, restAt: rest ? outRest.at : null, outT: rest ? outRest.outT : null, pk, pl, ru });
        outRest = null;
        // a taker who picks the ball up beyond the line is sent there (applyRuns) for when he lifts it, from as far back as a run allows, not only once the
        // restart starts: from far off he was still metres away when the ball rose into hands that were not there. The match keeps its length
        // he sets off before the ball is out, and his way there may cross the ball while the other side still has it: he then goes round it, OUT_WIDE m to his side of the ball's
        // way out until its last touch, so the last clone near it is never one of the side that takes the restart. He is due where he takes it at the same time as before
        const lo = T.segs[T.segs.length - 2];
        // UI-902: not when he has a place of his own on the ball's way while it runs out: by the team-mate it runs past, whom the other side's restart has him mark
        if (lo && lo.type === 'travel' && lo.out && !same(by, lo.D) && !same(by, lo.act.a) && !T.runs.some((x) => x.key === K(by) && x.t > lo.t0 && x.t < lo.t1)) {
          const A = lo.via || lo.from, tA = lo.t0 + (lo.via ? lo.vt || .3 : 0), g = pk ? pk.g : tf, { q, from } = runPlan(by, g, t0r + (pk ? pk.t : Math.max(arr, gone)), spot, a.s, -Infinity);
          const wx = g.x - q.x, wy = (g.y - q.y) * KY, k = clamp(((A.x - q.x) * wx + (A.y - q.y) * KY * wy) / (wx * wx + wy * wy || 1), 0, 1);
          if (from < tA && hypM(A, lp(q, g, k)) < OUT_WIDE) {
            const ux = lo.to.x - A.x, uy = (lo.to.y - A.y) * KY, L = Math.hypot(ux, uy) || 1, sd = ux * (q.y - A.y) * KY - uy * (q.x - A.x) < 0 ? -1 : 1;
            T.runs.push({ key: K(by), at: clampField({ x: A.x - sd * uy / L * OUT_WIDE, y: A.y + sd * ux / L * OUT_WIDE / KY }), t: tA, from, has: -Infinity });
          }
        }
        if (pk) runTo(by, pk.g, t0r + pk.t, spot, a.s);
        runTo(by, tf, t0r + Math.max(arr, gone), spot, a.s); tie(by, tf, t0r + gone + setup);
        if (dlv) runTo(dlv.recv, feet(dlv.to, a.s, HOLD_D), rs.t1, spot, a.s);
        if (dlv) tie(dlv.recv, feet(dlv.to, a.s, HOLD_D), rs.t1);
        tau = rs.t1; ball = dlv ? dlv.to : spot; holder = dlv ? dlv.recv : by; held = false; dead = null; spell = holder ? { k: K(holder), at: dlv ? dlv.to : spot } : null;
        if (mode === 'own') { deadK = kind; tfeet = tf; ruK = ru && ru.c ? ru : null } else setp = null;
      }
      const t0 = tau;
      // where the carrier has the ball (P0): already at his feet; on the centre spot for a kick-off;
      // loose after a parry, and he runs onto it; or at a team-mate's feet, who first plays it to him (inPass)
      let P0, inPass = null, gone = 0, loose = false, wasHeld = false;
      // a ball the side in control loses out of play, in open play (outOpen), and by a heavy touch, a lost duel or a clearance behind (outNear), which starts by the line
      const lostOut = OUTS.has(a.k) && a.ts !== a.s, outOpen = lostOut && !deadK, outNear = outOpen && (!a.cause || a.cause === 'touch' || a.cause === 'duel' || (a.cause === 'clearance' && a.k === 'corner'));
      let koB = null;
      // ca: the clone with the ball in the contest. For an offside it is not the clone the line names, who is caught offside, but the team-mate who plays the ball
      // to him: the one who has it, or, when the clone caught has it, the team-mate he lays it off to
      let ca = a.a, offO = null;
      if (a.k === 'offside') {
        const oe = evs.find((e) => e.k === 'offside'), O = oe && oe.a && onAt(oe.a, t0) ? oe.a : onAt(a.a, t0) ? a.a : null;
        const p = !O ? null : kickoff ? koMate(a.s, [O], t0) : holder && holder[0] === a.s && !same(holder, O) && onAt(holder, t0) ? holder : mateNear(a.s, [O], ball, t0, liveB);
        if (p) { ca = p; offO = O }
      }
      if (kickoff) { P0 = C; const k1 = a.k === 'distribute' ? koMate(a.s, [], t0) : ca; koB = koMate(a.s, [k1, offO].filter(Boolean), t0); if (koB) tie(koB, { x: CX + 1.6, y: CY + back(a.s) * .5 }, t0) } // he stands beside the taker until the kick
      // nor does a kick-off that starts a shot its kicker would strike himself, or a cross he would first take out wide
      const koShot = kickoff && SHOTS.has(a.k) && (same(a.sh || a.a, ca) || a.how === 'header' || a.how === 'cross' || a.how === 'corner');
      if (kickoff && (OUTS.has(a.k) || a.k === 'foul' || a.k === 'lost' || a.k === 'offside' || a.k === 'keep' || koShot) && koB && onAt(ca, t0)) { // a move that ends out of play, in a foul, a duel lost or an offside does not start at the centre spot: the partner kicks off forward to the carrier, where the opponents can meet him; nor does a kick-off he keeps, since a clone who kicks off may not play the ball again before another player has
        const rx = restartSpot(a.k, a.ts, a.tz, k1, k2).x, sd = Math.abs(rx - CX) < 1 ? (k2 < .5 ? -1 : 1) : rx < CX ? -1 : 1;
        P0 = clampField({ x: CX + sd * 5, y: CY + fwd * 7 });
        const tpk = a.k === 'lost' || a.k === 'offside' || a.k === 'keep' || koShot ? Math.max(passT(hyp(C, P0)), hyp({ x: CX + sd * 1.6, y: CY + back(a.s) * .5 }, feet(P0, a.s, HOLD_D)) / 12) : passT(hyp(C, P0)); // played into his run from beside the spot, on the side he runs to
        inPass = { by: koB, from: C, tp: tpk, tk: .5 + (koGoal ? 1.2 : 0) }; tie(koB, feet(C, a.s, 1), t0)
      }
      else if (dead) { P0 = a.z === GKZ ? gkPoint(a.s, k3) : zonePoint(a.s, a.z, k3, k4); gone = .35 } // a dead ball the export gives no restart for: put down where play goes on
      else if (holder && same(holder, ca)) { P0 = ball; wasHeld = held }
      else if (!holder) { P0 = ball; loose = true }
      else {
        const Zc = zonePoint(a.s, a.z, k3, k4), R = expect(ca, t0, ball, a.s, false);
        const gyO = outNear && a.k !== 'throw-in' ? (a.k === 'corner' ? oppGoalY(a.ts) : ownGoalY(a.ts)) : null, offMouth = (p) => (gyO !== null && inMouth(p, gyO) ? { x: p.x, y: gyO + (gyO === 0 ? MOUTH_D : -MOUTH_D) * 95 / 105 } : p);
        if (outNear) { // a ball he is about to lose near the line is played to him on the side of his zone by that line, beside the goal when it goes over the goal line
          const z = zoneRect(a.s, a.z), zc = z.x + z.w / 2, sd = a.k === 'corner' ? (restartSpot(a.k, a.ts, a.tz, k1, k2).x < CX ? -1 : 1) : Math.abs(zc - CX) > 2 ? Math.sign(zc - CX) : k2 < .5 ? -1 : 1;
          if (a.k === 'throw-in') Zc.x = restartSpot(a.k, a.ts, a.tz, k1, k2).x < CX ? z.x + 1 : z.x + z.w - 1; else { Zc.x = clamp(CX + sd * (MOUTH_W + 3), z.x + 1, z.x + z.w - 1); Zc.y = offMouth({ x: Zc.x, y: gyO === 0 ? z.y + 1 : z.y + z.h - 1 }).y }
        }
        P0 = intoZone(a.s, a.z, offMouth(intoZone(a.s, a.z, toward(R, Zc, V_RUN * passT(hyp(ball, R)) * (outNear ? .6 : .8)))));
        { // a forward does not play the ball back to his last line, further than SHORT_M or to a marked team-mate: he plays it square, in the zone
          const gy = ownGoalY(a.s), dep = (p) => Math.abs(p.y - gy);
          if (holder[0] === a.s && lineOfR(holder) === 'FW' && dep(P0) < dep(ball) - 3 / KY && (lastLine(ca) || hypM(ball, P0) > SHORT_M || (a.b && a.b[0] !== a.s) || nearOpp(oppsAt(a.s, t0, ball), P0) < FREE_M + FREE_X)) P0 = intoZone(a.s, a.z, { x: P0.x, y: gy + (a.s === 0 ? -1 : 1) * (dep(ball) - 1.5 / KY) });
        }
        if (breakAct(a)) { // the runner runs on to the ball ahead of where he stood when it was won. Where he stood is where he is
          // drawn, his place in the shape around the ball LAG s before (ballPlan), when that lies further up than R: a ball won deep while he
          // still stands high is played on ahead of him, not to his feet
          const dr = Math.max(toFrame(a.s, R).d, toFrame(a.s, expect(ca, t0, ballPlan(t0 - LAG), a.s, false)).d), dp = toFrame(a.s, P0).d, needD = dr + .16;
          if (dp < needD) { const q = intoZone(a.s, a.z, clampField(toField(a.s, needD, toFrame(a.s, P0).l)), .8); if (toFrame(a.s, q).d > dp) P0 = q }
          // UI-981: when that zone holds no point RUN_ON or more deeper than where he stood, he would reach the ball's point before the ball is won
          // and wait there. The point goes RUN_ON further up, on the pitch and, for a foul given as a free kick, outside the area (ZOUT's
          // FK_OUT); he waits RUN_ON short of where he takes it and runs on to it once the ball is won (tie: no earlier)
          const stood = Math.max(dr, toFrame(a.s, expect(ca, t0, ballPlan(t0 - 2 * LAG), a.s, false)).d); // a ball lost up there and won back deep: he is still on his way back from it
          if (toFrame(a.s, P0).d - (HOLD_D + RUN_ON) / H <= stood) {
            const q = clampField(toField(a.s, toFrame(a.s, P0).d + RUN_ON / H, toFrame(a.s, P0).l)), o = ZOUT.find((z) => z.s === a.s && z.z === a.z);
            if (o && inBox(q, o.gy)) q.y = o.gy + (o.gy === 0 ? 1 : -1) * (BOX_D + FK_OUT);
            if (toFrame(a.s, q).d > toFrame(a.s, P0).d) P0 = q; // with no room further up he takes it where he would, and waits as far short of it
            const S0 = feet(P0, a.s, HOLD_D + RUN_ON); runTo(ca, S0, t0, ball, a.s); tie(ca, S0, t0);
          }
        }
        inPass = { by: holder, from: ball, tp: passT(hyp(ball, P0)) };
        if (a.k !== 'offside') { // when he cannot be there in time, the team-mate who has the ball runs with it towards the zone, then plays it to him
          let tk = 0, Q = ball;
          const hs = spell && spell.k === K(holder) ? spell.at : ball; // he runs with it no further than a carry goes from where he got it
          // a forward's pass back goes at most SHORT_M; when the zone the move goes to lies further back than that (a side's
          // deeper shape at a lower mentality puts it there), he first runs with the ball towards it, no further than BACK_RUN_M
          const fwBack = holder[0] === a.s && lineOfR(holder) === 'FW' && Math.abs(P0.y - ownGoalY(a.s)) < Math.abs(ball.y - ownGoalY(a.s)) - 3 / KY, backRun = fwBack ? hypM(ball, P0) - (SHORT_M - 1) : 0;
          if (backRun > 0) { Q = carryCap(hs, ball, towardM(ball, P0, Math.min(backRun, BACK_RUN_M))); tk = hyp(ball, Q) / (V_CARRY * .5) }
          for (let it = 0; it < 4; it++) { const tp = passT(hyp(Q, P0)), late = arriveBy(ca, feet(P0, a.s, HOLD_D), t0 + tk + tp, Q, a.s) - (t0 + tk + tp); if (late <= .02) break; tk += late; Q = carryCap(hs, ball, toward(ball, P0, Math.min(Math.max(0, hyp(ball, P0) - 6), tk * V_CARRY * .5))) }
          if (tk > 0) { const dc = hyp(ball, Q), tc = dc > .05 ? Math.min(tk, dc / (V_CARRY * .5)) : 0; inPass = { by: holder, from: Q, carryFrom: dc > .05 ? ball : null, tk, tc, tp: passT(hyp(Q, P0)), mc: tk - tc > HOLD_MIN ? holdPath(a.s, a.z, Q, tc, tk, hash(mi * 1000 + ri, n, 14), P0) : null } }
        }
      }
      const sp0 = !inPass && !loose && !gone && !kickoff && holder && same(holder, ca) && spell && spell.k === K(ca) ? spell.at : P0; // where the clone in control got the ball
      let cStart = null; // where the clone who runs with the ball at the end of the move got it
      const rest = gone ? restOf(t0) : 0, restAt = rest ? outRest.at : null, outT = rest ? outRest.outT : null; // a dead ball put down where play goes on: the ball rests beyond the line first
      if (rest) gone = Math.max(gone, rest + GONE_MIN);
      outRest = null;
      dead = null; held = false; liveB = P0;
      let outB = null, outSpot = null, outSpot0 = null, outPr = 0, outLag = 0, outFk = false, off = null, outM = null, outRound = null, clr = false, vuOut = false, viaAir = false, sGG = null, koG = null, won = null, W0 = null; // off: the offside, who is caught and where; the opponent on the clone in control when the ball goes out or the foul comes, where he stands, and how long after the contest (the carry into the area before a penalty); won: the clone who wins the ball off the clone with it, and W0 where he has it
      const segsAct = []; let foulK = null, koOn = null, travel = 0, Ps = P0, Pk = P0, Pend = null, PendT = null, WB = null, reDfl = null, reShotT = null, animC = null, rcv = null, carrier = null, P1 = null, via = null, vt = .3, lostW = null, gkl = null, E = null, DD = null, keepAnim = null, gk = null, GF = null, ti = 0, relay = null, backIn = null, g2 = null, told0 = null, mo = 0, layT = null, keepLay = false; // g2: a give-and-go, the team-mate M, where he plays it back from (Q) and the index of its first segment (i); told0: the told duel drawn at the start of the move { E, D }; mo: the index of the move's first segment after it; layT: the marker and side of a forward's lay shield at the end of the move; keepLay: the told keep at the end is a lay shield; WB: where a free kick the wall blocks meets it, or where a shot wide of a corner meets the other side; reDfl, reShotT: the shot branch's deflect and shotT for the one-on-one splice
      const addSeg = (sg, pace = true) => { segsAct.push(sg); if (pace) travel += sg.dur }; // stoppages (fouls, cards, the flag) are not part of the 4 s a minute
      // a give-and-go g: the ball to the team-mate g.M at g.Q, who carries it on towards P1 (up the pitch, no further than a carry goes) until the clone who played it can be at P1, then plays it back to him there.
      // Returns how long it takes
      const addGiveGo = (g, from, via, vt, h0, P1, win, ex = {}) => {
        const A = via || from, d1 = hyp(A, g.Q), t1 = (via ? vt : 0) + passT(d1);
        const runs = hyp(A, P1) / V_RUSH + .5 - passT(d1), D = hyp(g.Q, P1), s = g.M[0], up = Math.abs(P1.y - ownGoalY(s)) > Math.abs(g.Q.y - ownGoalY(s)); // how long the other clone still runs once the ball is at g.Q
        const go = up ? clamp((runs - passT(Math.max(0, D - 8))) * V_RUN, 1.2, Math.max(1.2, D - 8)) : 1.2;
        const Q2 = carryCap(g.Q, g.Q, toward(g.Q, P1, go)), d2 = hyp(Q2, P1), t2 = passT(d2), hold = Math.max(.4, runs - t2, hyp(g.Q, Q2) / V_CARRY);
        g.i = segsAct.length;
        addSeg({ type: 'travel', from, to: g.Q, via, vt, h0, recv: g.M, carry: null, loft: d1 > 20 ? Math.min(4, d1 * .09) : 0, dur: t1, ...ex });
        addSeg({ type: 'travel', from: g.Q, to: Q2, h0: 0, carry: g.M, recv: null, via: null, loft: 0, dur: hold });
        addSeg({ type: 'travel', from: Q2, to: P1, h0: 0, ca: g.M, relay: true, recv: win, carry: null, via: null, loft: d2 > 20 ? Math.min(4, d2 * .09) : 0, dur: t2 });
        return t1 + hold + t2;
      };
      if (a.k === 'foul') { // play stops where the foul is: the clone fouled goes down, the referee whistles, a card if there is one; the free kick or penalty is next
        const fe = evs.find((e) => e.k === 'foul') || { a: a.b, b: a.a, s: 1 - a.s, how: '' }, pen = fe.how === 'penalty';
        // a foul by the clone with the ball comes of the contest he loses (WM-168): the opponent takes the ball off him, runs on with it, and the clone who lost it goes after
        // him and brings him down. A tackle or a challenge: no sliding tackle, which would put the clone who wins the ball on the ground
        // From a free kick or a throw-in he has just taken himself there is no duel: the opponent cuts it out
        won = same(fe.a, a.a) && deadK !== 'penalty' && fe.b && onAt(fe.b, t0) && onAt(fe.a, t0) ? fe.b : null; W0 = P0; let run = P0;
        if (won) {
          const lat = hash(mi * 1000 + ri, n, 8) < .5 ? -1 : 1;
          if (deadK === 'throw-in') W0 = clampField({ x: P0.x + (P0.x < CX ? 6 : -6), y: P0.y + fwd * 2.5 }); // where a lost throw-in is cut out
          else if (deadK) { const ux = lat * .45, uy = fwd * .9, L = Math.hypot(ux, uy); W0 = clampField({ x: P0.x + ux / L * (FK_R + .6), y: P0.y + uy / L * (FK_R + .6) }) } // where any other lost restart is
          else {
            const kind = hash(mi * 1000 + ri, n, 12) < .6 ? 'tackle' : 'contest';
            const F = clampField({ x: P0.x + lat * .8, y: P0.y + fwd * 2.4 });
            W0 = intoZone(a.s, a.z, kind === 'contest' ? clampField({ x: P0.x + lat * .9, y: P0.y + fwd * .5 }) : lp(P0, F, .35), .5);
            animC = { anim: kind, A: a.a, D: won, W: W0, F, Rp: null, Hp: null, lh: 0, lat };
          }
          const b0 = deadK ? lp(P0, W0, .6) : P0;
          const pts = [[lat * 2.6, -fwd * 4], [-lat * 2.6, -fwd * 4], [lat * 4.5, -fwd], [-lat * 4.5, -fwd], [lat * 3, fwd * 3]].map(([dx, dy]) => intoZone(a.s, a.z, { x: b0.x + dx, y: b0.y + dy }));
          run = pts.find((p) => hyp(p, W0) >= 3) || pts.reduce((p, q) => hyp(q, W0) > hyp(p, W0) ? q : p);
        }
        let Pf = won ? run : P0;
        if (pen) { const gy = ownGoalY(fe.s), inn = fe.s === 0 ? -1 : 1; if (!inBox(Pf, gy)) Pf = { x: clamp(Pf.x, CX - 15, CX + 15), y: gy + inn * clamp(Math.abs(Pf.y - gy), 5, 12) }; } // a penalty is given in the area: the ball is carried into it first
        else if (next && next.sp === 'free-kick' && next.how === 'free-kick' && SHOTS.has(next.k) && next.s === 1 - fe.s) { // a direct free kick is struck where the foul is: at a distance drawn from its bands, in the zone of the free kick; the clone in control runs with the ball there first
          const fs = 1 - fe.s, r0 = zoneRect(next.s, next.z), inZ = (p) => p.x >= r0.x + .5 && p.x <= r0.x + r0.w - .5 && p.y >= r0.y + .5 && p.y <= r0.y + r0.h - .5, gy = oppGoalY(fs), ku = hash(mi * 1000 + ri, n, 31);
          const ok = (p) => inZ(p) && !inArea(p, gy, -.3) && !tooFar(won ? W0 : sp0, p), near = won ? ok : (p) => ok(p) && (a.s === fs || hypM(P0, p) <= 3); // the clone who fouls has the ball: a step or two, not a run towards his own goal
          const ref = won ? run : P0;
          const P = strikeAt(fs, 'fk', ku, ref, near) || strikeAt(fs, 'fk', ku, ref, ok) || strikeAt(fs, 'fk', ku, ref, (p) => inZ(p) && !inArea(p, gy, -.3));
          if (P && hyp(ref, P) > .05) Pf = P;
        }
        if (won) { carrier = won; if (deadK) addSeg({ type: 'travel', from: P0, to: W0, recv: won, carry: null, via: null, h0: deadK === 'throw-in' ? THROW_H : 0, loft: 0, dur: Math.max(.3, hyp(P0, W0) / 24) }); addSeg({ type: 'travel', from: W0, to: Pf, carry: won, recv: null, via: null, loft: 0, dur: Math.max(WON_T, carryT(hyp(W0, Pf))), chase: fe.a, ps: won[0] }) }
        else if (hyp(P0, Pf) > .05) { carrier = a.a; addSeg({ type: 'travel', from: P0, to: Pf, carry: a.a, recv: null, via: null, loft: 0, dur: carryT(hyp(P0, Pf)) }) }
        const opp = same(fe.a, a.a) ? fe.b : fe.a; if (!won && opp && onAt(opp, t0)) { outB = opp; outSpot = feet(Pf, 1 - a.s, 1.2); outLag = segsAct.length ? segsAct[0].dur : 0 } // the opponent is on the clone in control when the foul comes
        const fs = 1 - fe.s, tk = next && next.sp ? next.by || next.a : null, clear = pen ? { kind: 'penalty', spot: restartSpot('penalty', fs), s: fs, taker: tk } : { kind: next && next.sp === 'free-kick' && next.out === 'cross' ? 'cross' : 'free-kick', spot: Pf, s: fs, taker: tk, blk: !!(next && next.k === 'blocked'), dfk: !!(next && next.sp === 'free-kick' && next.out === 'shot') }; // the opponents move away while the referee deals with it; the wall forms
        { const cf = same(fe.a, a.a), tx = r.text || ''; foulK = cf ? /late/.test(tx) ? 'late' : /pulls|holds/.test(tx) ? 'pull' : /trips|clips|brings/.test(tx) ? 'trip' : ['trip', 'late', 'pull'][Math.floor(hash(mi * 1000 + ri, n, 23) * 3)] : /trips|clips/.test(tx) ? 'trip' : /late/.test(tx) ? 'late' : /brings down/.test(tx) ? 'slide' : /push|shove/.test(tx) ? 'push' : /pulls|holds/.test(tx) ? 'pull' : ['trip', 'late', 'slide', 'push', 'pull'][Math.floor(hash(mi * 1000 + ri, n, 23) * 5)] } // the challenge; a foul by the clone with the ball is a trip, a late tackle or a pull, never a push or a slide
        // ps: the side with the ball once the opponent has won it
        addSeg({ type: 'foul', from: Pf, to: Pf, fe, pen, dur: HOLD.foul, setp: clear, fk: foulK, cf: same(fe.a, a.a), ...(won ? { ps: won[0] } : {}) }, false);
        for (const e of evs.filter((x) => CARDS.has(x.k))) { const red = e.k !== 'yellow', stop = red && r.ev.some((x) => x.k === 'stop' && (x.how === 'red' || x.how === 'sending-off') && same(x.a, e.a)); addSeg({ type: 'card', from: Pf, to: Pf, fe, card: e, red, hold: red, stop, dur: stop ? HOLD.redStop : red ? HOLD.red : HOLD.yellow, setp: clear, ...(won ? { ps: won[0] } : {}) }, false) }
        ball = Pf; holder = null; dead = { at: Pf };
      } else if (a.k === 'offside') { // a team-mate plays the ball forward to the clone the line names, who, as it is played, stands in the opponent half nearer the goal line
        // than the ball and the second-last opponent; the assistant level with him raises his flag, and the other side takes the free kick where he stood
        off = offO ? offsideSpot(a, P0, t0, k3, k4, offO) : null;
        if (off) {
          const d = hyp(P0, off.Q);
          addSeg({ type: 'travel', from: P0, to: off.Q, recv: off.O, carry: null, via: null, loft: d > 20 ? Math.min(4, d * .09) : 0, dur: passT(d), offPass: true, ca, side: a.s, bp: P0 });
          addSeg({ type: 'flag', from: off.Q, to: off.Q, off: off.O, at: off.SO, side: a.s, bp: P0, dur: HOLD.flag, setp: { kind: 'free-kick', spot: off.Q, s: a.ts, taker: null } }, false);
          ball = off.Q; holder = null; dead = { at: off.Q };
        } else { // nobody to play it to: the flag goes up against the clone in control
          const fk = restartSpot('free-kick', a.ts, a.tz, k1, k2);
          addSeg({ type: 'flag', from: P0, to: P0, off: a.a, side: a.s, dur: HOLD.flag, setp: { kind: 'free-kick', spot: fk, s: a.ts, taker: null } }, false);
          ball = P0; holder = null; dead = { away: true, kind: 'free-kick', spot: fk };
        }
      } else if (a.k === 'throw-in' || a.k === 'corner' || a.k === 'goal-kick') { // the contest ends with the ball out of play, off the clone who loses it
        // a restart to the side in possession: the opponent pokes or deflects it out; to the other side: the clone in control loses it out with the opponent on him
        const kind = a.k; let spot = restartSpot(kind, a.ts, a.tz, k1, k2);
        if (kind === 'throw-in' && ZLINE[a.tz]) {
          const fr = toFrame(a.ts, P0), other = a.ts !== a.s && outOpen, passOut = other && (a.cause === 'ground' || a.cause === 'high' || a.cause === 'cross' || a.cause === 'clearance');
          // a pass or a clearance runs forward from where it leaves the clone by Wyscout's median of its lane and cause (from the centre lane a pass
          // 19.95 m, a clearance 10.5 m; from a wide lane 11.55 m and 6.3 m), × 0.5–1.5, past the line band of the contest when it is longer
          const L = ZLINE[a.tz], run = passOut ? (ZLANE[a.z] === 1 ? (a.cause === 'clearance' ? 10.5 : 19.95) : (a.cause === 'clearance' ? 6.3 : 11.55)) * (.5 + hash(mi * 1000 + ri, n, 36)) : 0;
          const dd = passOut ? clamp(fr.d - run / 105, .02, .98) : clamp(fr.d + (k2 - .5) * .03, (L - 1) / 5 + .02, L / 5 - .02);
          spot = toField(a.ts, dd, other && Math.abs(P0.x - CX) > 3 ? (fr.l < .5 ? 0 : 1) : (toFrame(a.ts, spot).l < .5 ? 0 : 1));
        } // any other ball crosses the touchline in the zone the chain gives, as near the contest as the zone allows
        outB = a.b && onAt(a.b, t0) && !(outOpen && n !== r.fa) ? a.b : mateNear(1 - a.s, [], P0, t0); outSpot = feet(P0, 1 - a.s, 1.2); // a ball lost out that the line of commentary does not tell is lost to the nearest opponent, who has the least to run
        if (a.ts === a.s && outB && deadK === 'free-kick') { // straight after the side's own free kick the opponents stand 9.15 m off the ball: it is played into the one on him there, on the side he defends, and goes out off him, as a lost ball is cut out after a restart (below)
          const ux = (hash(mi * 1000 + ri, n, 8) < .5 ? -1 : 1) * .45, uy = fwd * .9, L = Math.hypot(ux, uy); via = clampField({ x: P0.x + ux / L * (FK_R + .6), y: P0.y + uy / L * (FK_R + .6) }); vt = Math.max(.3, hyp(P0, via) / 24); outSpot = { x: via.x, y: via.y - back(1 - a.s) * .5 }; outFk = true }
        else if (a.ts === a.s && outB) { via = clampField({ x: P0.x + (hash(mi * 1000 + ri, n, 8) < .5 ? -.3 : .3), y: P0.y - back(a.s) * .6 }); vt = .2 }
        // lost to the other side, the ball goes out as its cause in the export says (WM-209); the opponent is on him whatever the cause, as he loses the contest to him
        const oc = a.ts !== a.s ? a.cause || '' : '';
        if (oc === 'header') { via = clampField({ x: P0.x, y: P0.y - fwd * (HOLD_D - .3) }); vt = .3; vuOut = { x: P0.x + (hash(mi * 1000 + ri, n, 5) < .5 ? -1 : 1), y: P0.y - fwd * .2 } } // a header: the ball comes up off his feet to his head first (vu), just in front of his face, and he heads it out; the opponent goes up with him at his shoulder (vuOut), on the side he closed in from
        let Po, PoT;
        if (kind === 'throw-in') Po = PoT = { x: spot.x + (spot.x < CX ? -1.8 : 1.8), y: lerp(spot.y, P0.y, .15) };
        else { // a ball lost by the line goes over it on the side of the clone who loses it, by where he is; over the line wide of the goal, OUT_GL beyond it and at rest NET_GAP m or more from its frame and net; it never crosses the line between the posts
          const gy = kind === 'corner' ? oppGoalY(a.ts) : ownGoalY(a.ts), sd = kind === 'corner' ? (spot.x < CX ? -1 : 1) : outNear && Math.abs(P0.x - CX) > 2 ? Math.sign(P0.x - CX) : (k2 < .5 ? -1 : 1);
          const at = (gap, dy) => { const q = { x: CX + sd * (outNear ? clamp(sd * (P0.x - CX) + k1 * 4 - 1, GW / 2 + gap + .3 + k1 * 4, W / 2 - 1) : GW / 2 + gap + .3 + k1 * 13),  y: gy + (gy === 0 ? -dy : dy) };
            const fr = Math.abs(gy - P0.y) / Math.max(1e-6, Math.abs(q.y - P0.y)), xl = P0.x + (q.x - P0.x) * fr; if (Math.abs(xl - CX) < GW / 2 + .5) q.x = clamp(P0.x + (CX + sd * (GW / 2 + .5) - P0.x) / fr, 1 - MX, W + MX - 1); return q };
          Po = at(NET_GAP, OUT_GL); PoT = at(NET_T, OUT_GL_T);
        }
        let Pf = P0; // where the ball leaves him
        if (outOpen && outB) {
          const sd = hash(mi * 1000 + ri, n, 5) < .5 ? -1 : 1; outSpot0 = outSpot = { x: P0.x + sd * 1.3, y: P0.y }; // the side the contest brings the opponent in from
          if (outNear) { // he runs with it towards where it goes out, to 2.5 m from the line or to the front of the goal, the opponent at his shoulder
            let fr = kind === 'throw-in' ? ((spot.x < CX ? 2.5 : W - 2.5) - P0.x) / (Po.x - P0.x) : (Math.abs((kind === 'corner' ? oppGoalY(a.ts) : ownGoalY(a.ts)) - P0.y) - 2.5 / KY) / Math.max(1e-6, Math.abs(Po.y - P0.y));
            fr = clamp(fr, 0, 1); if (kind !== 'throw-in') { const gy = kind === 'corner' ? oppGoalY(a.ts) : ownGoalY(a.ts); let g = 0; while (g < fr && !inMouth(lp(P0, Po, Math.min(fr, g + .05)), gy)) g += .05; fr = Math.min(fr, g) }
            const E1 = carryCap(sp0, P0, lp(P0, Po, fr)), L = hyp(P0, E1);
            if (L > .5) { const ux = (E1.x - P0.x) / L, uy = (E1.y - P0.y) / L, q = -uy * (outSpot0.x - P0.x) + ux * (outSpot0.y - P0.y) < 0 ? -1.3 : 1.3; Pf = E1; outLag = Math.max(.35, L / V_PRESSED); outSpot = { x: Pf.x - uy * q, y: Pf.y + ux * q };
              addSeg({ type: 'travel', from: P0, to: Pf, carry: a.a, recv: null, via: null, loft: 0, dur: outLag, sh: { r: outB, x: -uy * q, y: ux * q } }) }
          }
          outPr = Math.max(0, PRESS_T - outLag);
        }
        const d = hyp(Pf, PoT), dOut = hyp(via || Pf, PoT); // the run to the line: half the time of a pass; the pace of play counts it as a pass
        // a pass along the ground and a heavy touch roll out; a high ball, a cross and a clearance go out in the air, the cross higher than the high ball and the clearance higher still; a header from head height; a duel lost as before
        const lo = oc === 'ground' || oc === 'touch' ? 0 : oc === 'high' ? clamp(dOut * .1, 3, 6) : oc === 'cross' ? clamp(dOut * .12, 3.5, 5) : oc === 'clearance' ? clamp(dOut * .15, 4, 8) : oc === 'header' ? clamp(dOut * .06, .8, 2.5) : dOut > 20 ? Math.min(4, dOut * .09) : 0;
        addSeg({ type: 'travel', from: Pf, to: Po, toT: PoT, P0: Pf, out: kind, oc, recv: null, carry: null, via, vt, vu: !!vuOut, vuD: vuOut || null, viaH: vuOut ? HEAD_H : 0, D: outB, loft: lo, dur: (via ? vt : 0) + fly(hyp(via || Pf, Po), passT(dOut) * QUICK) }, false); travel += passT(d);
        if (lostOut && deadK) { // straight after the side's own restart nobody may be near the taker: the ball runs past a team-mate by its way who has an opponent near, beyond the distance the opponents keep from a free kick
          let best = null; for (let f = .3; f < .91; f += .05) { const at = clampField(lp(P0, Po, f)); if (f < .85 && deadK === 'free-kick' && hypM(P0, at) < FK_R + 2) continue; const M = mateNear(a.s, [a.a], at, t0), O = M && mateNear(1 - a.s, [outB], at, t0), far = (r) => hyp(expect(r, t0, liveB, a.s, false), at), dm = M ? far(M) + (O ? far(O) : 0) : Infinity; if (dm < (best ? best.dm : Infinity)) best = { M, O, at, f, dm } }
          outM = best;
        }
        else if (oc === 'ground' || oc === 'high' || oc === 'cross' || (outNear && hypM(Pf, Po) > 16)) { const at = clampField(lp(Pf, PoT, .55)), M = mateNear(a.s, [a.a], at, t0); if (M) outM = { M, at, f: .6 } } // the team-mate a pass out of play was meant for goes for it, and it runs past him; so does a ball lost too far from the line for one run
        ball = Po; holder = null; dead = { away: true, kind, spot };
      } else if (a.k === 'recycled' || a.k === 'cleared') { // a corner or a crossed free kick with no shot: a defender heads it away, to his own side (cleared) or to where the attacking side wins it back (recycled)
        const de = evs.find((e) => e.k === a.k), Zp = zonePoint(a.ts, a.tz, k1, k2), gather = setp ? { ...setp, gatherOnly: true } : null, Hd = clampField(toField(a.s, .9 + k3 * .05, .36 + k4 * .28));
        let from = P0, h0 = 0, win = null;
        // the clone who heads it clear is the one the next action names; when that action is not known yet (the last action before a stop of
        // the match's own or the end, hosted) or is the other side's, the defender nearest the header
        const cl = a.k === 'cleared' ? (de && de.a && onAt(de.a, t0) ? de.a : next && next.a[0] === a.ts ? next.a : mateNear(a.ts, [], Hd, t0)) : mateNear(1 - a.s, [], Hd, t0);
        if (cl) { const dur = fly(hyp(P0, Hd), clamp(hyp(P0, Hd) / 26, .75, 1.4) * PACE); addSeg({ type: 'cross', from: P0, to: Hd, recv: cl, side: cl[0], loft: 4.5, endH: HEAD_H, dur, setp: gather }); from = Hd; h0 = HEAD_H; win = a.k === 'cleared' ? cl : null; ti = 1 }
        rcv = next && next.a[0] === a.ts && onAt(next.a, t0) ? next.a : de && de.a && onAt(de.a, t0) ? de.a : win;
        if (a.k === 'recycled' && (!rcv || same(rcv, a.a))) rcv = mateNear(a.s, [a.a], Zp, t0); // the taker never plays his own corner again
        if (rcv && same(rcv, win)) {
          P1 = intoZone(a.ts, a.tz, toward(from, Zp, CARRY_MAX));
          const gg = tooFar(from, P1) || runsBack(a.ts, from, from, P1) ? giveGo(win, from, P1, a.ts, t0, a.k === 'keep' ? a.mk : 'lost') : null; // the zone further than a carry goes from where he won it: a give-and-go; nor more than BACK_RUN_M back
          if (gg) { g2 = gg; const d1 = hyp(from, gg.Q); addGiveGo(gg, from, null, 0, h0, P1, win, { ca: win, relay: true, loft: d1 > 20 ? Math.min(4, d1 * .09) : .8 }); ti = segsAct.length - 1 }
          else { carrier = win; rcv = null; cStart = from; addSeg({ type: 'travel', from, to: P1, h0, carry: carrier, recv: null, via: null, loft: 0, dur: carryT(hyp(from, P1)) }) }
        }
        else { const R = expect(rcv, t0 + 1, from, a.ts, false), tt = passT(hyp(from, R)); P1 = intoZone(a.ts, a.tz, toward(R, Zp, V_RUN * tt * .8)); const d = hyp(from, P1); addSeg({ type: 'travel', from, to: P1, h0, recv: rcv, carry: null, via: null, loft: h0 ? (d > 20 ? Math.min(4, d * .09) : .8) : clamp(d * .12, 3, 5.5), dur: passT(d) * (h0 ? 1 : 1.15), setp: h0 ? null : gather }) }
        ball = P1; holder = carrier || rcv;
      } else if (!SHOTS.has(a.k)) {
        const Zp = a.z === GKZ && a.tz === GKZ && a.ts === a.s ? toField(a.s, .07 + k1 * .07, .5 + (k2 - .5) * .4) : zonePoint(a.ts, a.tz, k1, k2), lat = hash(mi * 1000 + ri, n, 8) < .5 ? -1 : 1; // the keeper keeping the ball: he takes it a few metres across his area each time
        // every ball lost in open play is won by the duel opponent of the export, drawn as the cause of the export says (causeAnim): a duel on the ball
        // (a tackle, a sliding tackle or a challenge), a pass cut out or read, a pass lost as it arrives, a high ball, a cross or a header won in the air, a heavy
        // touch; a clearance is drawn on the move; with no cause, as the told line's variant says, or else drawn from a value fixed per action. A kept ball the
        // line tells is a dribble past, or holding off, the clone the line names, by the clone the line names, at the end of the move
        const anim = n === r.fa && !deadK ? r.anim : null, cz = a.k === 'lost' ? a.cause || '' : '';
        const duelOk = a.k === 'lost' && !deadK && (!kickoff || inPass) && a.b && onAt(a.b, t0) && onAt(a.a, t0);
        const lostAnim = duelOk && !(a.k === 'lost' && a.oo === 'round' && ROUND_END.has(a.rd)) ? causeAnim(cz, anim, hash(mi * 1000 + ri, n, 12)) : null; // a ball lost by a forward who goes round the keeper is lost after the dribble, never in a duel drawn before it
        keepAnim = a.k === 'keep' && anim && r.fn && r.fn[0] === a.s && onAt(r.fn, t0) ? anim : null;
        // a told keep by the clone with the ball whose move must end more than BACK_RUN_M behind the point nearest the other goal he has had the ball at: the told duel
        // is drawn where he has it, at the start of the move, against the clone the line names (else the one facing him), and the ball then goes back as in a move no line tells.
        // a forward whose told keep runs back holds the ball up with his back to goal, his marker goal-side, and lays it off
        if (keepAnim && same(r.fn, a.a) && !kickoff && runsBack(a.ts, topOf(a.a, a.ts, P0), P0, intoZone(a.ts, a.tz, P0))) {
          const layF = lineOfR(a.a) === 'FW', dl0 = !layF && keepAnim === 'dribble' ? dribSide(P0, lat) : lat, E0 = !layF && keepAnim === 'dribble' ? intoZone(a.s, a.z, dribEnd(P0, dl0, fwd), .5) : P0;
          told0 = { E: E0, D: r.fo && onAt(r.fo, t0) ? r.fo : a.b && onAt(a.b, t0) ? a.b : null, ...(layF ? { lay: true } : {}) }; E = E0; mo = 1;
          addSeg({ type: 'drib', from: P0, to: E0, anim: layF ? 'shield' : keepAnim, A: r.fn, D: told0.D, lat: dl0, fw: fwd, dur: layF ? LAY_DUR : keepAnim === 'dribble' ? DRIB_DUR : .55, ...(layF ? { lay: true } : {}) });
          if (!layF && keepAnim === 'dribble') beat = { f: r.fn, y: E0.y };
        }
        // a told keep by a forward who keeps the ball on the FW line and then moves it himself to the MF line or deeper holds it up with his marker goal-side and lays it off
        if (keepAnim && !told0 && layAhead(r.fn, a.ts, ri, n)) { keepLay = layNext(r.fn, a.ts, next); keepAnim = 'shield' } // a told dribble becomes a shield; the marker goal-side only when the lay-off is the next action
        // a lost ball goes first to the feet of the clone who wins it, closing in on the carrier, then on to the zone the chain gives; a restart is cut out further off
        if (a.k === 'lost') {
          if (deadK === 'goal-kick' && longGK(a) && a.b && onAt(a.b, t0)) { const R = expect(a.b, t0 + 1, P0, a.ts, false), L = intoZone(a.ts, a.tz, toward(R, Zp, V_RUN * passT(hyp(P0, R)) * .8)); gkl = { L, vt: passT(hyp(P0, L)), vl: Math.min(4, hyp(P0, L) * .09), gm: mateNear(a.s, [a.a], L, t0) } }
          if (deadK === 'throw-in') via = clampField({ x: P0.x + (P0.x < CX ? 6 : -6), y: P0.y + fwd * 2.5 });
          else if (deadK) { const ux = lat * .45, uy = fwd * .9, L = Math.hypot(ux, uy); via = clampField({ x: P0.x + ux / L * (FK_R + .6), y: P0.y + uy / L * (FK_R + .6) }) }
          else via = { x: P0.x + (hash(mi * 1000 + ri, n, 5) - .5) * 1.6, y: P0.y - back(a.s) * 2.4 };
          vt = Math.max(.3, hyp(P0, via) / 24);
          if (deadK && !gkl && AIRK.has(cz)) { viaAir = true; vt = Math.max(.55, hyp(P0, via) / 16) } // a restart lost in the air (a high ball, a cross, a header): lofted to the clone who cuts it out at head height, who heads it on
        }
        if (lostAnim) {
          const D = a.b, ap = m.apps[D[0]][D[1]]; let kind = lostAnim, Fp = clampField({ x: P0.x + lat * .8, y: P0.y + fwd * 2.4 }), Wp, Rp = null, Hp = null, lh = 0;
          if (kind === 'tackle' && ('sl' in a ? a.sl : hash(mi * 1000 + ri, n, 7) < ap.sl / Math.max(1, ap.sl + ap.tk))) kind = 'slide'; // in the game the engine says // a won tackle goes to ground as often as the clone's sliding outweighs his tackling
          // a lost pass is played towards a team-mate and cut out at a pass's length, in the contest's zone or the next one along its way (Wyscout: the other side has it a median 19.0 m from the passer)
          let Q = null, u = null, nrm = null, c = 0, dLine = 0, qLen = 0, bestF = null, runP = null;
          if (kind === 'interception' || kind === 'anticipate' || kind === 'passDuel' || kind === 'high' || kind === 'cross') {
            const DQ = expect(D, t0, P0, a.s, false), box = { x: CX, y: oppGoalY(a.s) - fwd * SPOT_D };
            const ang = (p, q, r) => { const ux = q.x - p.x, uy = (q.y - p.y) * KY, vx = r.x - p.x, vy = (r.y - p.y) * KY, l = Math.hypot(ux, uy) * Math.hypot(vx, vy); return l ? Math.acos(clamp((ux * vx + uy * vy) / l, -1, 1)) * 180 / Math.PI : 0 };
            const pick = (lo, hi, behind, anyDir) => {
              let best = null;
              for (const f of T.figs) {
                if (f.s !== a.s || inGoal(f) || same([f.s, f.k], a.a) || !onAt([f.s, f.k], t0)) continue;
                if (inPass && same([f.s, f.k], inPass.by)) continue;
                const Qc = expect([f.s, f.k], t0, P0, a.s, false), Lm = hypM(P0, Qc);
                if (Lm < lo || Lm > hi) continue;
                if ((kind === 'interception' || kind === 'anticipate') && Lm < 14) continue;
                if (!anyDir && fwd * (Qc.y - P0.y) < -behind) continue;
                const ux = (Qc.x - P0.x) / Lm, uy = (Qc.y - P0.y) * KY / Lm, dmx = DQ.x - P0.x, dmy = (DQ.y - P0.y) * KY;
                const proj = ux * dmx + uy * dmy, cross = ux * dmy - uy * dmx;
                const cCand = clamp(proj, 16.5, Math.max(16.5, Math.min(22, Lm - 2))), ant = clamp(Lm - 2.5, 16.5, 22);
                const cp = kind === 'interception' ? { x: P0.x + ux * cCand, y: P0.y + uy * cCand / KY } : kind === 'anticipate' ? { x: P0.x + ux * ant, y: P0.y + uy * ant / KY } : kind === 'cross' ? toward(P0, box, 14) : Qc;
                let end = zoneOrNext(a.s, a.z, cp, kind === 'interception' || kind === 'anticipate' ? .5 : .8);
                if ((kind === 'high' || kind === 'cross') && hyp(P0, end) < 6) end = intoZone(a.s, a.z, clampField({ x: P0.x - lat * 6, y: P0.y + fwd * 6 }), .8);
                const endLen = hypM(P0, end), moved = hypM(cp, end);
                const t = clamp(proj, 13, Math.max(13, Lm - 2)), px = P0.x + ux * t, py = P0.y + uy * t / KY, dseg = hypM(DQ, { x: px, y: py });
                const rp = kind === 'interception' || kind === 'anticipate' ? Qc : kind === 'passDuel' ? end : clampField(lp(P0, end, 1 + 3 / Math.max(1, hyp(P0, end))));
                const kd = hypM(P0, end) > 1.7 ? hypM(lp(P0, end, 1.6 / Math.max(1e-6, hyp(P0, end))), rp) : hypM(P0, rp);
                let score = (moved < 1 ? 0 : 10000 + moved) + dseg;
                if (kind === 'interception' || kind === 'anticipate') {
                  if (endLen < 16.5) score += 5000 + (16.5 - endLen) * 100;
                  const a = ang(P0, end, Qc); if (a > 28) score += 3000 + a * 10;
                } else if (endLen < 8.5) score += 3000 + (8.5 - endLen) * 100;
                if (kd < 5.2 || kd > 44.5) score += 2000;
                // other opponents standing on the pass line would cut it out before the named one, without stepping into it
                { const vx = end.x - P0.x, vy = (end.y - P0.y) * KY, L2 = vx * vx + vy * vy, dsegO = (O) => { const wx = O.x - P0.x, wy = (O.y - P0.y) * KY, tt = L2 ? clamp((wx * vx + wy * vy) / L2, 0, 1) : 0; return Math.hypot(O.x - (P0.x + vx * tt), (O.y - (P0.y + vy * tt / KY)) * KY) }; for (const g of T.figs) { if (g.s === a.s || same([g.s, g.k], D) || !onAt([g.s, g.k], t0)) continue; const Oe = expect([g.s, g.k], t0, P0, a.s, false), Oh = shapeTarget(g, P0, a.s, false, t0, T.lat), dO = Math.min(dsegO(Oe), dsegO(Oh)); if (dO < 6) score += (6 - dO) * 500 } }
                if (anyDir) score += Math.max(0, -fwd * (Qc.y - P0.y)) * 2;
                if (!best || score < best.score) best = { f: [f.s, f.k], Q: Qc, L: Lm, u: { x: ux, y: uy }, nrm: cross >= 0 ? { x: -uy, y: ux } : { x: uy, y: -ux }, c: cCand, dLine: Math.abs(cross), score, end, rp, angle: kind === 'interception' || kind === 'anticipate' ? ang(P0, end, Qc) : 0, kd };
              }
              return best;
            };
            const b = pick(14, 32, 2, false) || pick(12, 40, 10, false) || pick(6, 44, Infinity, true);
            if (b) { Q = b.Q; u = b.u; nrm = b.nrm; c = b.c; dLine = b.dLine; qLen = b.L; bestF = b.f; runP = b.rp }
          }
          if (kind === 'interception') {
            if (Q) { // he steps into the pass from 3.5–4.5 m off its line, from the other side when the touchline leaves him less than 3 m on his own
              Wp = zoneOrNext(a.s, a.z, { x: P0.x + u.x * c, y: P0.y + u.y * c / KY }, .5); Rp = Q; const off = clamp(dLine, 3.5, 4.5), side = (sg) => clampField({ x: Wp.x + sg * nrm.x * off, y: Wp.y + sg * nrm.y * off / KY });
              Fp = side(1); if (hypM(Fp, Wp) < 3) Fp = side(-1) }
            else { Rp = clampField({ x: P0.x + lat * 3 + (k1 - .5) * 4, y: P0.y + fwd * 9 }); Wp = intoZone(a.s, a.z, lp(P0, Rp, .5), .5); Rp = clampField({ x: 2 * Wp.x - P0.x, y: 2 * Wp.y - P0.y }); Fp = clampField({ x: Wp.x - lat * 3, y: Wp.y - fwd * .4 }) }
          } // cut out inside the zone
          else if (kind === 'anticipate') {
            if (Q) { Wp = zoneOrNext(a.s, a.z, { x: P0.x + u.x * clamp(qLen - 2.5, 11, 22), y: P0.y + u.y * clamp(qLen - 2.5, 11, 22) / KY }, .5); Rp = Q; Fp = clampField({ x: Q.x + nrm.x * 3 + u.x, y: Q.y + nrm.y * 3 / KY + u.y / KY }) }
            else { Rp = clampField({ x: P0.x + lat * 2.5 + (k1 - .5) * 2, y: P0.y + fwd * 5.5 }); Wp = intoZone(a.s, a.z, lp(P0, Rp, .72), .5); Fp = clampField({ x: Rp.x + lat * .9, y: Rp.y + fwd * 1.3 }) }
          } // a short pass read: from goal-side of the team-mate it is meant for, he steps in front of him
          else if (kind === 'passDuel') {
            if (Q) { Rp = zoneOrNext(a.s, a.z, Q, .8); Fp = clampField({ x: Rp.x + lat * 1.4, y: Rp.y + fwd * 1.8 }); Wp = zoneOrNext(a.s, a.z, clampField({ x: Rp.x + lat * 1.2, y: Rp.y + fwd * .7 }), .5) }
            else { Rp = intoZone(a.s, a.z, clampField({ x: P0.x + lat * 3 + (k1 - .5) * 2, y: P0.y + fwd * 6 }), .8); Fp = clampField({ x: Rp.x + lat * 1.4, y: Rp.y + fwd * 1.8 }); Wp = intoZone(a.s, a.z, clampField({ x: Rp.x + lat * 1.2, y: Rp.y + fwd * .7 }), .5) }
          } // the pass reaches the team-mate, who loses it to him as it arrives
          else if (kind === 'high' || kind === 'cross') { // in the air towards a team-mate (a cross: towards the penalty spot), headed down by him where it comes down, inside the zone
            const box = { x: CX, y: oppGoalY(a.s) - fwd * SPOT_D }, aim = kind === 'cross' ? toward(P0, box, 14) : Q ? Q : clampField({ x: P0.x + lat * 4 + (k1 - .5) * 5, y: P0.y + fwd * 14 });
            Hp = Q ? zoneOrNext(a.s, a.z, aim, .8) : intoZone(a.s, a.z, aim, .8); if (hyp(P0, Hp) < 6) Hp = intoZone(a.s, a.z, clampField({ x: P0.x - lat * 6, y: P0.y + fwd * 6 }), .8);
            Rp = clampField(lp(P0, Hp, 1 + 3 / Math.max(1, hyp(P0, Hp)))); Fp = clampField({ x: Hp.x + lat * 1.2, y: Hp.y + fwd * 2.2 }); Wp = zoneOrNext(a.s, a.z, toward(Hp, P0, 1.4), .5); lh = clamp(hyp(P0, Hp) * .2, 1.5, 3.5);
          }
          else if (kind === 'header') { Hp = intoZone(a.s, a.z, clampField({ x: P0.x, y: P0.y + fwd * .8 }), .5); Wp = intoZone(a.s, a.z, clampField({ x: P0.x + lat * .8, y: P0.y + fwd * 2.6 }), .5) } // up off his feet, the two go for it, and he heads it down in front of him
          else if (kind === 'touch') { Wp = intoZone(a.s, a.z, clampField({ x: P0.x + lat * .6 * 3.5, y: P0.y + fwd * .8 * 3.5 }), .5); Fp = clampField({ x: Wp.x + lat * .5, y: Wp.y + fwd * 2.5 }) } // a heavy touch runs off the clone in control to him
          else if (kind === 'slide') Wp = intoZone(a.s, a.z, clampField({ x: P0.x + lat * 1.8, y: P0.y + fwd * .6 }), .5);
          else if (kind === 'contest') Wp = intoZone(a.s, a.z, clampField({ x: P0.x + lat * .9, y: P0.y + fwd * .5 }), .5);
          else Wp = intoZone(a.s, a.z, lp(P0, Fp, .35), .5);
          // UI-1161: he stands 3.5 m or more from the way the ball flies, P0 to where it is cut out (in metres), so he moves 2 m or more to it whatever the zone did to that point:
          // otherwise 4 m square off its end on his side, else on the other side, else 4 m beyond its end
          const Ft = Fp; // the timing keeps the place he had before the step off, so no contest gets longer; he runs to the new one by then, up to the page's top speed
          if ((kind === 'interception' || kind === 'anticipate') && Wp && Fp) {
            const dx = Wp.x - P0.x, dy = (Wp.y - P0.y) * KY, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
            const offM = (p) => { const wx = p.x - P0.x, wy = (p.y - P0.y) * KY, k = clamp((wx * ux + wy * uy) / L, 0, 1); return Math.hypot(wx - ux * L * k, wy - uy * L * k) };
            if (offM(Fp) < STEP_OFF) { const sd = ux * (Fp.y - P0.y) * KY - uy * (Fp.x - P0.x) >= 0 ? 1 : -1, at = (mx, my) => clampField({ x: Wp.x + mx * 4, y: Wp.y + my * 4 / KY }), c = [at(-uy * sd, ux * sd), at(uy * sd, -ux * sd), at(ux, uy)]; Fp = c.find((p) => offM(p) >= STEP_OFF) || c[2] }
          }
          // the ball flies no faster than a pass; and the team-mate the pass is meant for is sent to his place before it is played
          let tmin;
          if (Q && kind === 'interception') { const a0 = LOSS_T.interception; tmin = Math.max(.62, hypM(P0, Wp) / (KICK_MS * (a0[1] - a0[0]))) }
          else if (Q && kind === 'anticipate') { const a0 = LOSS_T.anticipate; tmin = Math.max(.62, hypM(P0, Wp) / (KICK_MS * (a0[1] - a0[0]))) }
          else if (Q && kind === 'passDuel') { const a0 = LOSS_T.passDuel; tmin = Math.max(1, hypM(P0, Rp) / (KICK_MS * (.45 - a0[0])), 2 * hypM(Rp, Wp) / (70 * (a0[1] - .68))) }
          else if (Q && (kind === 'high' || kind === 'cross')) { const a0 = LOSS_T[kind]; tmin = Math.max(1.4, 1.5 * hypM(P0, Hp) / (70 * (a0[1] - a0[0])), 2 * hypM(Hp, Wp) / (70 * .14)) }
          if (bestF && runP) {
            let rp = runP;
            if (kind === 'interception' || kind === 'anticipate') {
              const a = (() => { const ux = Wp.x - P0.x, uy = (Wp.y - P0.y) * KY, vx = runP.x - P0.x, vy = (runP.y - P0.y) * KY, l = Math.hypot(ux, uy) * Math.hypot(vx, vy); return l ? Math.acos(clamp((ux * vx + uy * vy) / l, -1, 1)) * 180 / Math.PI : 0 })();
              if (a > 28 || hypM(P0, runP) < 6.5) rp = clampField(lp(P0, Wp, 1 + 4 / Math.max(1, hyp(P0, Wp))));
            }
            runTo(bestF, rp, t0, P0, a.s);
          }
          via = Wp; vt = .3; animC = { anim: kind, A: a.a, D, W: Wp, F: Fp, Ft, Rp, Hp, lh, lat, tmin };
          if (kind === 'tackle' || kind === 'slide') { T.tackles.won++; if (kind === 'slide') T.tackles.slid++ }
        }
        // the move goes to a clone: the receiver is chosen first (the next carrier of the chain, or the clone the line names), and the ball's end point
        // is where he is expected, moved towards the zone the chain gives only as far as he can run while the ball travels; a clone passing to himself carries it,
        // except from a restart he takes, which goes to the team-mate nearest (who gives it back to him next)
        const from = told0 ? told0.E : lostAnim ? via : P0, win = a.k === 'lost' ? a.b : a.a;
        rcv = keepAnim && !told0 ? r.fn : next && next.a[0] === a.ts && !breakAct(next) ? next.a : null;
        // a ball lost with no winner named (a goal kick won by the other side, its winner the next action's carrier) and no next action known yet
        // (the last action before a stop of the match's own or the end, hosted) goes to the clone of the side that wins it nearest the zone
        const rcvUnnamed = !rcv || !onAt(rcv, t0); // no team-mate of his side named to have the ball next
        if (rcvUnnamed) rcv = win || mateNear(a.ts, [], Zp, t0);
        if (deadK && same(rcv, a.a)) rcv = mateNear(a.s, [a.a], Zp, t0) || rcv;
        if (deadK && !gkl && cz === 'clearance' && !same(rcv, win)) { via = null; clr = true } // a restart its taker clears long, in the air, to the clone of the other side who has the ball next
        if (duelOk && cz === 'clearance' && !same(rcv, win)) { via = null; clr = true; outB = a.b; outSpot = feet(P0, 1 - a.s, 1.2) } // the clone in control's clearance (WM-209), which the other side picks up: in the air to the clone who has the ball next, with the clone who wins the duel on him; to that clone himself, it is charged down (the knock)
        // a goal kick lost with no winner named stops at a via: the clone of the other side nearest it, other than the clone it goes on to, wins it there and
        // plays it on (runTo below sends him there in time; the move neither waits for him nor changes its course, so the match keeps its length). Before, nobody
        // was sent: the ball stopped where nobody stood and was struck on from there
        if (a.k === 'lost' && via && !win && !lostAnim) lostW = mateNear(a.ts, rcv ? [rcv] : [], via, t0);
        const h0 = deadK === 'throw-in' ? THROW_H : 0;
        let t, dribT = null;
        if (same(rcv, win)) {
          carrier = win; rcv = null;
          if (a.k === 'keep' && !keepAnim && !deadK && !kickoff && same(win, a.a) && a.b && onAt(a.b, t0)) { // he takes on the clone facing him and runs on past him
            // past him he goes on. The burst ends no further forward than the zone the chain gives lets him stand, and the run after it ends in that
            // zone no further back than the burst did, so he is never drawn going back to the clone he beat; with less than DRIB_GAIN of room ahead of
            // him in that zone (the chain moves the ball back, or he is at its front edge) he keeps the ball with no take-on.
            // a forward who keeps the ball on the FW line and then moves it himself to the MF line or deeper holds the ball up with his marker goal-side and lays it off, with no take-on
            const dl = dribSide(from, Math.abs(Zp.x - from.x) > 3 ? Math.sign(Zp.x - from.x) : lat), E0 = dribEnd(from, dl, fwd), fy = zoneFront(a.ts, a.tz, fwd);
            const E2 = fwd * (E0.y - fy) > 0 ? { x: E0.x, y: fy } : E0;
            if (fwd * (E2.y - from.y) >= DRIB_GAIN) {
              const P = intoZone(a.ts, a.tz, toward(E2, fwd * (Zp.y - E2.y) < 0 ? { x: Zp.x, y: E2.y } : Zp, CARRY_MAX * .6));
              if (fwd * (P.y - E2.y) > -1e-6) {
                if (!layAhead(a.a, a.s, ri, n)) { dribT = { L: dl, E: E2 }; P1 = P; t = DRIB_DUR + carryT(hyp(E2, P1)) }
                else if (layNext(a.a, a.s, next)) layT = { D: a.b, L: lat }; // he holds the ball up and lays it off in the next action
              }
            }
          }
          // a clone who keeps the ball after beating his marker in a dribble carries it no further back than where that dribble ended, unless the zone
          // the chain gives lies behind it (intoZone keeps the end in the zone)
          // a clone who keeps the ball move after move in one zone (most often the goalkeeper) goes on the way he was going; at the zone's edge the ball stays at his feet
          const goesOn = !!onward && !dribT && a.k === 'keep' && a.z === a.tz && onward.z === a.tz && same(onward.f, carrier) && !deadK && !via && !told0;
          if (!dribT) {
            const fl = beat && !deadK && same(beat.f, carrier) ? beat.y : null, Zc = fl !== null && fwd * (Zp.y - fl) < 0 ? { x: Zp.x, y: fl } : Zp, st = Math.min(hyp(from, Zc), a.tz === GKZ ? 3 : CARRY_MAX);
            P1 = intoZone(a.ts, a.tz, goesOn ? clampField({ x: from.x + onward.x * st, y: from.y + onward.y * st }) : toward(from, Zc, CARRY_MAX)); t = carryT(hyp(from, P1)) + (via ? vt : 0);
          }
          { const A = dribT ? dribT.E : from, d = hyp(A, P1); if (d > .5) onward = { f: carrier, z: a.tz, x: (P1.x - A.x) / d, y: (P1.y - A.y) / d }; else if (!goesOn) onward = null }
          // the zone further than a carry goes from where he got the ball: a give-and-go, with the team-mate nearest the middle, who plays it back to him there
          const c0 = a.k === 'lost' ? via || from : same(win, ca) ? sp0 : from;
          if (!gkl && tooFar(c0, P1)) { // a kept ball the line tells too: the give-and-go brings him to where he holds off or beats the clone
            const P = dribT ? intoZone(a.ts, a.tz, toward(from, Zp, CARRY_MAX)) : P1, gg = giveGo(win, from, P, a.ts, t0, a.k === 'keep' ? a.mk : 'lost');
            if (gg) { g2 = gg; P1 = P; dribT = null; rcv = win; carrier = null } // its segments and length: addGiveGo, below
          }
          // no run with the ball more than BACK_RUN_M back: with no team-mate named to have the ball next, a pass to the team-mate nearest where the move ends
          // (the relay rules then shape it); otherwise the give-and-go with the team-mate nearest the middle, and with none the pass to that team-mate (not when the line tells his duel at the end of the move, which needs the ball at his feet)
          if (carrier && !gkl && !kickoff && runsBack(a.ts, topOf(win, a.ts, fwdOf(a.ts, c0, from)), from, P1)) {
            const M0 = rcvUnnamed && (!keepAnim || told0) ? mateNear(a.ts, [win], P1, t0) : null;
            const gg = M0 ? null : giveGo(win, from, P1, a.ts, t0, a.k === 'keep' ? a.mk : 'lost', true);
            if (M0) { rcv = M0; carrier = null; dribT = null }
            else if (gg) { g2 = gg; dribT = null; rcv = win; carrier = null }
            else if (!keepAnim || told0) { const M = mateNear(a.ts, [win], P1, t0); if (M) { rcv = M; carrier = null; dribT = null } }
          }
          if (carrier) cStart = c0;
        }
        if (rcv && !same(rcv, win)) { const R = expect(rcv, t0 + .3 + (inPass ? inPass.tp : 0), from, a.ts, kickoff); P1 = intoZone(a.ts, a.tz, toward(R, Zp, V_RUN * passT(hyp(from, R), via) * .8)); t = passT(hyp(from, P1)) + (via ? vt : 0) }
        // with less than DRIB_GAIN of room ahead of him in the zone (a foul next, its free kick kept out of the area, leaves a strip in front of
        // it), the burst starts behind the zone, its full 5 short of where it ends (dribEnd), so he still ends it past the clone he beats
        if (keepAnim === 'dribble' && !told0) { const E0 = dribEnd(P1, dribSide(P1, lat), fwd), E1 = intoZone(a.ts, a.tz, E0); P1 = intoZone(a.ts, a.tz, { x: P1.x + E1.x - E0.x, y: P1.y + E1.y - E0.y }); const E2 = intoZone(a.ts, a.tz, dribEnd(P1, dribSide(P1, lat), fwd), .5); if (fwd * (E2.y - P1.y) < DRIB_GAIN) P1 = clampField({ x: P1.x, y: E2.y - fwd * 5 }); t = (rcv ? passT(hyp(from, P1)) : carryT(hyp(from, P1))) + (via ? vt : 0) } // room in the zone for the burst past him
        let koR = null; // the team-mate who takes a forward's long ball back from a kick-off first
        if (kickoff && rcv && !keepAnim && !g2) { // straight from a kick-off the clone it is played to may not leave his half before the kick: it goes to where he can meet it, and he runs on with it into the zone
          const R = expect(rcv, t0, from, a.ts, true), D0 = hyp(R, P1), v = V_RUSH * .85, Pz = P1, tv = via ? vt : 0;
          const meet = (Q0) => { // where rcv meets the ball, directly or through Q0 (a team-mate who takes a forward's long ball back first)
            const tm = (p) => Q0 ? passT(hyp(from, Q0)) + passT(hyp(Q0, p)) : passT(hyp(from, p));
            koOn = null; P1 = Pz; t = tm(P1) + tv;
            if (D0 / v + .15 > tm(P1)) { let x = 0; for (let i = 1; i <= 24; i++) { const xi = D0 * i / 24, Q = toward(R, Pz, xi); if (xi / v + .15 <= tm(Q)) x = xi } koOn = Pz; P1 = clampField(toward(R, Pz, x)); t = tm(P1) + tv }
          };
          meet(null);
          // a forward's ball back that is long or to the last line goes first to a team-mate behind him, who leaves his kick-off place only with the kick
          if (a.k === 'keep' && a.ts === a.s && !a.mk && lineOfR(a.a) === 'FW' && Math.abs(P1.y - ownGoalY(a.s)) < Math.abs(from.y - ownGoalY(a.s)) - 3 / KY && (hypM(from, P1) > SHORT_M || lastLine(rcv))) {
            const opp0 = T.figs.filter((f) => f.s !== a.s && onAt([f.s, f.k], t0)).map((f) => expect([f.s, f.k], t0, C, a.s, true));
            // UI-476: when no team-mate behind him can take it short in time (a side whose midfield lines up deep, the carrier 7 m into
            // the other half), he holds it up while the one who has least to run comes to SHORT_M of him; the relay's wait below holds the ball until he is there
            for (const hold of [false, true]) {
              let bs = Infinity;
              for (const f of T.figs) {
                const r = [f.s, f.k]; if (f.s !== a.s || inGoal(f) || !onAt(r, t0) || lineOfR(r) === 'FW' || lastLine(r) || [a.a, rcv, koB].some((x) => x && same(x, r))) continue;
                const E = expect(r, t0, C, a.s, true), dE = hypM(from, E); let Q = null;
                if (dE > 1 && dE < 6) Q = { x: from.x + (E.x - from.x) * 6 / dE, y: from.y + (E.y - from.y) * 6 / dE }; // a clone who lines up too near the spot for a pass drops to 6 m from it with the kick
                else if (hold) Q = towardM(from, E, SHORT_M - 1);
                else for (let x = 0; x <= 8; x++) { const q = toward(E, from, x); if (hypM(from, q) <= SHORT_M - 1 && (x === 0 || x / v + .15 <= passT(hyp(from, q)))) { Q = q; break } }
                if (!Q || hypM(from, Q) < 5) continue;
                const fr = nearOpp(opp0, Q), sc = .25 * hypM(Q, E) + .1 * hypM(Q, Pz) - Math.min(fr, 12) + (fr < FREE_M + FREE_X ? 40 : 0);
                if (sc < bs) { bs = sc; koR = { Q, M: r } }
              }
              if (koR) break;
            }
            if (koR) meet(koR.Q);
          }
        }
        if (gkl) { // the long goal kick comes down at L; the move keeps its length: what the flight and the run from L leave, he holds the ball up in the zone
          const L = gkl.L, t9 = t; via = L; vt = gkl.vt;
          if (carrier) { P1 = intoZone(a.ts, a.tz, toward(L, Zp, CARRY_MAX)); const leg = carryT(hyp(L, P1)); gkl.vh = Math.max(0, t9 - vt - leg); t = vt + gkl.vh + leg; if (gkl.vh > HOLD_MIN) gkl.hc = holdPath(a.ts, a.tz, L, vt, vt + gkl.vh, hash(mi * 1000 + ri, n, 13)) }
          else { const R = expect(rcv, t0 + .3 + vt, L, a.ts, false); P1 = intoZone(a.ts, a.tz, toward(R, Zp, V_RUN * passT(hyp(L, R)) * .8)); t = vt + passT(hyp(L, P1)) }
        }
        let d = hyp(gkl ? via : from, P1);
        relay = koR; // koR takes a forward's long ball back from a kick-off first; a throw-in further than it carries goes to the team-mate nearest the point THROW_R m on (a usual throw), who plays it to the receiver; see below
        // a throw-in further than it carries goes to the team-mate nearest THROW_R m on; whoever receives it on its way and is a forward follows the forward's rule too.
        // a throw-in the other side cuts out goes only as far as where he cuts it out
        const depT = (p) => Math.abs(p.y - ownGoalY(a.s)), fwBack = (r, p, q) => !a.mk && lineOfR(r) === 'FW' && depT(q) < depT(p) - 3 / KY;
        const throwFar = () => h0 === THROW_H && !via && rcv && !carrier && !dribT && !koOn && !g2 && hypM(from, P1) > throwCap(P1, a.s);
        const throwOn = () => {
          const FX = FREE_M + FREE_X, Q = clampField(towardM(from, P1, THROW_R)), okTo = fwBack(a.a, from, Q) ? (r) => !lastLine(r) : null;
          const M = mateNear(a.s, [a.a, rcv], Q, t0, Q, okTo); if (!M) return;
          relay = { Q, M };
          if (!fwBack(M, Q, P1)) return;
          const O = oppsAt(a.s, t0 + .5, Q);
          if (!lastLine(rcv) && hypM(Q, P1) <= SHORT_M && nearOpp(O, P1) >= FX) return;
          const own = depT(Q) >= H * .8 && depT(P1) < H * .5; let sb = null;
          if (!own) { sb = shortBack(a.s, Q, P1, [a.a, rcv, M], t0, O); if (sb && sb.fr >= FX) { relay.Q2 = sb.Q; relay.M2 = sb.M; return } }
          const M1 = mateNear(a.s, [a.a, rcv], Q, t0, Q, (r) => lineOfR(r) !== 'FW' && (!okTo || okTo(r)));
          if (M1) {
            relay.M = M1;
            if (own) {
              const gy = ownGoalY(a.s), up = a.s === 0 ? -1 : 1, Q20 = { x: lp(Q, P1, .35).x, y: gy + up * H * .62 }, M2 = mateNear(a.s, [a.a, rcv, M1], Q20, t0, from, (r) => lineOfR(r) !== 'FW');
              if (M2) { const E2 = toward(Q20, expect(M2, t0 + .5, from, a.s, false), 8); relay.Q2 = clampField({ x: E2.x, y: gy + up * clamp(depT(E2), H * .55, H * .72) }); relay.M2 = M2 }
            }
          } else if (sb) { relay.Q2 = sb.Q; relay.M2 = sb.M }
        };
        if (throwFar() && !(a.k === 'keep' && a.ts === a.s && fwBack(a.a, from, P1))) throwOn();
        // a move the side keeps from the FW line into its own half, or from a wide DF zone across its box to the far flank, is about three
        // passes in the chain's 20 s: unless the engine says it was played as a mistake (a.mk, WM-247), drawn straight as the line tells it, the
        // ball goes back through the team-mate expected nearest a point on the way (past the halfway line; in front of the own box), who plays it on;
        // back from the FW line, a last ball longer than RELAY_M goes through a second team-mate on the way, in the own half, so that each of the
        // three passes stays short of RELAY_M where the move allows; a free kick or a corner the side keeps is played short in the same way.
        // a forward (by his slot) who plays the ball 3 m or more back plays it short (SHORT_M), to a team-mate outside the
        // last line with no opponent within FREE_M of where he takes it (shortBack), who plays it on; the ball goes to the move's receiver straight only
        // when he is such a team-mate himself, and the clone who challenges the receiver next counts as on his run to him. With no such team-mate he
        // plays it square to the receiver in the zone, where the zone allows, else holds it up for 1 or 2 s until one is free, else plays it to the
        // freest. With no team-mate behind him he holds it up too, then plays it short to a team-mate square or ahead of him, or, with none and the
        // receiver not in the last line, to where the receiver comes to meet it and carries it into the zone. A full-back's ball to the far full-back
        // in the own half, or a ball from the flank of the own last fifth to the far flank, goes through the team-mate in the middle, unless no opponent
        // stands within FREE_M of the passer or PATH_M of the ball's path, and then straight FB_P of the time. A switch of play (W / 2 across or
        // more) that gains SW_DEG or less towards the other goal is met further up the receiver's zone where he can reach it; one still square or
        // backward goes through the team-mate in the middle, a little ahead of the ball, but straight SW_P of the time. A throw-in a forward takes
        // back follows the forward's rule, and so does whoever receives a throw on its way and is a forward
        if (!relay && a.k === 'keep' && a.ts === a.s && !a.mk && (!deadK || deadK === 'free-kick' || deadK === 'corner' || (deadK === 'throw-in' && lineOfR(a.a) === 'FW')) && !kickoff && !via && rcv && !carrier && !dribT && !koOn && !g2 && !gkl && (!keepAnim || told0)) {
          const gy = ownGoalY(a.s), up = a.s === 0 ? -1 : 1, dep = (p) => Math.abs(p.y - gy), wide = (p) => Math.abs(p.x - CX) > BOX_W;
          const sw = Math.abs(P1.x - from.x) >= W / 2, ang = (p) => Math.atan2((dep(p) - dep(from)) * KY, Math.abs(p.x - from.x)) * 180 / Math.PI;
          if (sw && ang(P1) <= SW_DEG && !(dep(from) < H * .2 && wide(from))) { // a switch of play (from the flank of the own last fifth apart: the rule for that is below): he meets it further up his zone, as far as he reaches
            const R = expect(rcv, t0 + .3 + (inPass ? inPass.tp : 0), from, a.ts, false), F0 = intoZone(a.ts, a.tz, { x: P1.x, y: gy + up * (dep(from) + Math.tan((SW_DEG + 3) * Math.PI / 180) * Math.abs(P1.x - from.x) / KY) });
            const F = intoZone(a.ts, a.tz, toward(R, F0, V_RUN * passT(hyp(from, F0)) * .8));
            if (ang(F) > SW_DEG) { P1 = F; t = passT(hyp(from, P1)); d = hyp(from, P1) }
          }
          const fwdBack = lineOfR(a.a) === 'FW' && dep(P1) < dep(from) - 3 / KY, intoOwn = dep(from) >= H * .8 && dep(P1) < H * .5;
          const farSide = (from.x < CX) !== (P1.x < CX) && ((wide(P1) && dep(from) < H * .2 && wide(from)) || (fullBack(a.a) && fullBack(rcv) && dep(from) < H * .5 && dep(P1) < H * .5));
          const chal = (tc) => next && next.b && next.b[0] !== a.s ? [1 / 3, 2 / 3, 1].map((k) => lp(expect(next.b, tc, from, a.s, false), P1, k)) : []; // the clone who challenges the receiver next runs to him at P1
          const O = fwdBack || farSide ? [...oppsAt(a.s, t0 + .5, from), ...chal(t0 + .5)] : null, FX = FREE_M + FREE_X;
          const short = fwdBack && !intoOwn && !lastLine(rcv) && hypM(from, P1) <= SHORT_M && nearOpp(O, P1) >= FX; // already a short pass to a free team-mate
          const back = (fwdBack && !short) || intoOwn, across = !back && farSide && !(nearOpp(O, from) >= FX && pathOpp(O, from, P1) >= PATH_M + FREE_X && hash(mi * 1000 + ri, n, 21) < FB_P);
          const sbAt = (tt, OO) => { // into the own half the first ball steps out of the last fifth; when nobody is free there, it may stay up the pitch
            const s1 = shortBack(a.s, from, P1, [a.a, rcv], tt, OO, intoOwn ? H * .8 : H); if (!intoOwn || (s1 && s1.fr >= FX)) return s1;
            const s2 = shortBack(a.s, from, P1, [a.a, rcv], tt, OO, H); return !s1 || (s2 && s2.fr > s1.fr) ? s2 : s1;
          };
          let sb = back && fwdBack ? sbAt(t0, O) : null, sq = false, met = false; const noFw = (r) => lineOfR(r) !== 'FW';
          // UI-1245: nor does the ball go back out of the box straight after a forward of his side beat his marker into it
          const beatIn = T.segs.slice(-2).some((q) => q.type === 'drib' && q.anim === 'dribble' && q.A && q.A[0] === a.s && lineOfR(q.A) === 'FW' && inBox(q.to, oppGoalY(a.s)));
          if (fwdBack && !short && !intoOwn && (!sb || sb.fr < FX || beatIn)) { // no free team-mate to take it short: he plays it square to the receiver, in the zone, where it can be
            const at = (x) => intoZone(a.ts, a.tz, { x, y: gy + up * (dep(from) - 1.5 / KY) }), wideOf = [at(from.x - 8), at(from.x + 8)].sort((p, q) => hypM(from, q) - hypM(from, p))[0];
            const P = beatIn && hypM(from, at(P1.x)) < 6 ? wideOf : at(P1.x); // a receiver right beside him takes it a pass away
            if (dep(P) >= dep(from) - 3 / KY) { P1 = P; t = passT(hyp(from, P1)); d = hyp(from, P1); sb = null; sq = true } // sq: the square ball was chosen, so no hold
          }
          if ((sb && sb.fr < FX) || (!sb && back && fwdBack && !sq)) { // no team-mate free yet: he holds it up while they come to him and the clones running back settle in their shape around him
            let fb = null; // the freer of the two holds, for a forward with no team-mate behind him
            for (const hd of [1, 2]) {
              const s2 = sbAt(t0 + hd, [...oppsAt(a.s, t0 + hd + .5, from), ...chal(t0 + hd + .5)]);
              if (s2 && s2.fr >= FX) { sb = { ...s2, hold: hd }; break }
              if (!sb && s2 && (!fb || s2.fr > fb.fr)) fb = { ...s2, hold: hd };
            }
            if (!sb) sb = fb;
          }
          if (!sb && back && fwdBack && !sq) sb = shortBack(a.s, from, P1, [a.a, rcv], t0, O, H + 1, H); // still none behind him: a team-mate square or ahead takes it short
          if (!sb && back && fwdBack && !sq && !lastLine(rcv)) { // still none: the receiver comes to meet it short, and carries it into the zone
            const R = expect(rcv, t0 + .5, from, a.ts, false), an0 = Math.atan2((R.y - from.y) * KY, R.x - from.x);
            let bq = null, bsc = Infinity;
            for (const an of [0, Math.PI / 6, -Math.PI / 6, Math.PI / 3, -Math.PI / 3]) {
              const th = an0 + an, Q = clampField({ x: from.x + 18 * Math.cos(th), y: from.y + 18 * Math.sin(th) / KY }), dQ = hypM(from, Q);
              if (dQ < 8 || dQ > SHORT_M || dep(Q) > dep(from) + 1) continue;
              const Z = intoZone(a.ts, a.tz, Q); if (runsBack(a.ts, Q, Q, Z)) continue;
              const sc = .1 * hypM(Q, R) + .1 * hypM(Q, Z) - Math.min(nearOpp(O, Q), 12);
              if (sc < bsc) { bsc = sc; bq = { Q, Z } }
            }
            if (bq) { P1 = bq.Q; koOn = hyp(bq.Q, bq.Z) > .5 ? bq.Z : null; t = passT(hyp(from, P1)); d = hyp(from, P1); met = true }
          }
          if (sb) {
            relay = { Q: sb.Q, M: sb.M, hold: sb.hold || 0 };
            const up5 = intoOwn && dep(sb.Q) >= H * .8; // a first ball that stays in the last fifth: the second team-mate takes it short of the halfway line
            if (up5 || hypM(sb.Q, P1) > RELAY_M) { // the rest goes through a second team-mate on the way, no forward either
              const Q20 = { x: lp(sb.Q, P1, .5).x, y: gy + up * (up5 ? H * .62 : (dep(sb.Q) + dep(P1)) / 2) }, M2 = mateNear(a.s, [a.a, rcv, sb.M], Q20, t0, from, noFw);
              if (M2) { const E2 = toward(Q20, expect(M2, t0 + .5, from, a.s, false), 5); relay.Q2 = clampField({ x: E2.x, y: gy + up * (up5 ? clamp(dep(E2), H * .55, H * .72) : clamp(dep(E2), dep(P1) + 3, dep(sb.Q) - 3)) }); relay.M2 = M2 }
            }
          } else if (!met && (intoOwn || across)) {
            const dA = clamp((dep(from) + dep(P1)) / 2, BOX_D + 5, H * .45), Q0 = back ? { x: lp(from, P1, .35).x, y: gy + up * H * .62 } : { x: CX + sgn(from.x - CX) * 6, y: gy + up * dA };
            const M = mateNear(a.s, [a.a, rcv], Q0, t0, from, back ? (r) => noFw(r) && !(fwdBack && lastLine(r)) : null); // a forward's ball never goes back to the last line
            if (M) {
              const E = toward(Q0, expect(M, t0 + .5, from, a.s, false), back ? 8 : 4), [lo, hi] = back ? [H * .55, H * .72] : [dA - 2, dA + 4];
              const Q = clampField({ x: back ? E.x : clamp(E.x, CX - BOX_W + 4, CX + BOX_W - 4), y: gy + up * clamp(dep(E), lo, hi) });
              relay = { Q, M };
              if (back && hypM(Q, P1) > RELAY_M) {
                const Q20 = { x: lp(Q, P1, .5).x, y: gy + up * clamp((dep(Q) + dep(P1)) / 2, H * .3, H * .48) }, M2 = mateNear(a.s, [a.a, rcv, M], Q20, t0, from, noFw);
                if (M2) { const E2 = toward(Q20, expect(M2, t0 + .5, from, a.s, false), 5); relay.Q2 = clampField({ x: E2.x, y: gy + up * clamp(dep(E2), H * .28, H * .5) }); relay.M2 = M2 }
              }
            }
          }
          if (!relay && !met && sw && ang(P1) <= SW_DEG && hash(mi * 1000 + ri, n, 22) >= SW_P) { // a switch still square or backward goes through the middle, a little ahead of the ball
            const Q0 = { x: CX + sgn(from.x - CX) * 3, y: gy + up * Math.min(H - 8, Math.max(dep(from), dep(P1)) + 2) }, M = mateNear(a.s, [a.a, rcv], Q0, t0, from, noFw);
            if (M) { const E = toward(Q0, expect(M, t0 + .5, from, a.s, false), 4); relay = { Q: clampField({ x: E.x, y: gy + up * Math.max(dep(E), dep(from) - 1) }), M } }
          }
        }
        if (h0 === THROW_H && relay && hypM(from, relay.Q) > throwCap(relay.Q, a.s)) relay = null;
        if (!relay && throwFar()) throwOn();
        if (layT && (!same(carrier, a.a) || g2 || relay || koOn)) layT = null; // the forward no longer has the ball to hold up
        DD = keepAnim && !told0 ? r.fo || (next ? next.b : null) : null;
        const preOf = (D, Q) => ({ D, at: keepLay ? layAt(Q, lat, fwd).D : keepAnim === 'dribble' ? { x: Q.x, y: Q.y + fwd * 2.3 } : { x: Q.x + lat * 1.2, y: Q.y - fwd * .6 } }); // keepLay, his marker goal-side of the ball
        ti = mo;
        if (dribT) {
          addSeg({ type: 'drib', from, to: dribT.E, anim: 'dribble', A: a.a, D: a.b, lat: dribT.L, fw: fwd, dur: DRIB_DUR });
          addSeg({ type: 'travel', from: dribT.E, to: P1, via: null, h0: 0, recv: null, carry: carrier, loft: 0, dur: carryT(hyp(dribT.E, P1)) }); ti = 1; beat = { f: a.a, y: dribT.E.y };
        } else if (g2) { t = addGiveGo(g2, from, via, vt, h0, P1, rcv, { D: animC ? animC.D : lostW }); ti = segsAct.length - 1; if (DD) segsAct[ti].pre = preOf(DD, P1) } // the give-and-go
        else if (relay && relay.M2) { // three passes back from the FW line, through two team-mates who each play it first time
          // each pass no faster than the ball flies (fly, BALL_U), as every other ball on the page
          const Qs = [from, relay.Q, relay.Q2, P1], ds = [0, 1, 2].map((k) => hyp(Qs[k], Qs[k + 1])), dt = ds[0] + ds[1] + ds[2], who = [relay.M, relay.M2, rcv], tk = ds.map((dk) => fly(dk, t * dk / dt));
          for (let k = 0; k < 3; k++) addSeg({ type: 'travel', from: Qs[k], to: Qs[k + 1], via: null, h0: k ? 0 : h0, ...(k ? { ca: who[k - 1], relay: true, pre: null } : {}), recv: who[k], carry: null, loft: !k && h0 === THROW_H ? 1.2 : ds[k] > 20 ? Math.min(4, ds[k] * .09) : 0, dur: tk[k] });
          t = tk[0] + tk[1] + tk[2];
          ti = mo + 2;
        } else if (relay) {
          // the two together take the one ball's time, split by distance; he plays it first time. Each pass no faster than the ball flies (fly, BALL_U)
          const dq = hyp(from, relay.Q), d2 = hyp(relay.Q, P1), t1 = fly(dq, t * dq / (dq + d2)), t2 = fly(d2, t * d2 / (dq + d2)); t = t1 + t2;
          addSeg({ type: 'travel', from, to: relay.Q, via: null, h0, recv: relay.M, carry: null, loft: h0 === THROW_H ? 1.2 : dq > 20 ? Math.min(4, dq * .09) : 0, dur: t1 });
          addSeg({ type: 'travel', from: relay.Q, to: P1, via: null, h0: 0, ca: relay.M, relay: true, recv: rcv, carry: null, loft: d2 > 20 ? Math.min(4, d2 * .09) : 0, dur: t2, pre: null }); ti = mo + 1;
        } else { if (via && !gkl) t = Math.max(t, vt + (carrier ? carryT : passT)(hyp(via, P1))); // from where a ball is cut out on, the time its own length asks, not that of the straight way from the kick
          addSeg({ type: 'travel', from, to: P1, via, vt, ...(gkl ? { vl: gkl.vl, gm: gkl.gm, vh: gkl.vh || 0, hc: gkl.hc || null } : {}), h0, D: animC ? animC.D : lostW, recv: rcv, carry: carrier, loft: clr ? clamp(d * .12, 3, 6) : !carrier && d > 20 ? Math.min(4, d * .09) : 0, dur: t, lc: clr ? 'clear' : null, viaH: viaAir ? HEAD_H : 0, vlo: viaAir ? 1.5 : 0, dk: deadK && deadK !== 'throw-in' && !gkl && via ? deadK : null,
          pre: DD ? preOf(DD, P1) : layT ? { D: layT.D, at: layAt(P1, layT.L, fwd).D } : null }) } // the clone to beat or hold off is in place when the ball arrives; a lay shield's marker goal-side of the ball
        if (koOn) { koG = tooFar(P1, koOn) ? giveGo(rcv, P1, koOn, a.ts, t0) : null; // further than a carry goes from where he meets it: a give-and-go
          if (koG) addGiveGo(koG, P1, null, 0, 0, koOn, rcv, { ca: rcv }); else addSeg({ type: 'travel', from: P1, to: koOn, via: null, h0: 0, recv: null, carry: rcv, loft: 0, dur: carryT(hyp(P1, koOn)) }) }
        ball = koOn || P1; holder = carrier || rcv;
        if (layT) { addSeg({ type: 'drib', from: P1, to: P1, anim: 'shield', lay: true, A: a.a, D: layT.D, lat: layT.L, fw: fwd, dur: LAY_DUR }); E = P1; layOn = { f: a.a } } // the forward holds the ball up, his marker goal-side
        if (keepAnim && !told0) {
          const dl = keepAnim === 'dribble' ? dribSide(P1, lat) : lat;
          E = keepAnim === 'dribble' ? intoZone(a.ts, a.tz, dribEnd(P1, dl, fwd), .5) : P1;
          addSeg({ type: 'drib', from: P1, to: E, anim: keepAnim, A: r.fn, D: DD, lat: dl, fw: fwd, dur: keepLay ? LAY_DUR : keepAnim === 'dribble' ? DRIB_DUR : .55, lay: keepLay }); ball = E; holder = r.fn; if (keepAnim === 'dribble') beat = { f: r.fn, y: E.y };
          if (keepLay) layOn = { f: r.fn }; // the forward holds the ball up and lays it off backwards in the next action
        }
      } else {
        // the line says how the shot ended when it tells this action: a parried save, a shot over the bar
        const told = n === r.fa ? r.text : '', parry = a.k === 'save' && /Great save|parries|Reflex save|second attempt/.test(told);
        const ownOg = a.k === 'own-goal' && !!a.og; // an own goal with its author: the author's touch of a cross or pass into his own net
        Pend = shotEnd(a.k, a.s, k1, a.k === 'wide' && told ? (/\bover\b|into the stands?\b/.test(told) ? 1 : 0) : k2);
        let kA = k1; // a shot goes across the shooter's body, an instep drive or an inside-foot finish: a right-footer's to his left, a left-footer's to his right
        { const sr = a.sh || a.a, ft = m.apps[sr[0]][sr[1]].foot; if (a.how !== 'header' && (ft === 'left' || ft === 'right')) { const across = (ft === 'right') === (a.s === 0) ? -1 : 1; kA = across < 0 ? Math.min(k1, 1 - k1) : Math.max(k1, 1 - k1); if (a.k === 'goal' || a.k === 'save') Pend.x = CX + across * Math.abs(Pend.x - CX) } }
        const wood = a.k === 'wide' && a.ww ? (n === r.fa && r.wood ? r.wood : k2 < .5 ? 'post' : 'bar') : null; // WM-186: the line names the post or the bar when it tells the shot; otherwise the page chooses
        let WW = null; // WB is declared in the action's scope, for the one-on-one splice
        if (a.k === 'save') { const gy = oppGoalY(a.s), inside = a.s === 0 ? 1 : -1, tb = Pend.x >= CX ? 1 : -1; Pend.parry = parry; Pend.D = { x: clamp(Pend.x + tb * 3.2, 4, W - 4), y: gy + inside * 7.5 } }
        const deliv = a.sp === 'corner' || (a.sp === 'free-kick' && a.out === 'cross'), head = a.how === 'header';
        const crossOwn = ownOg && (head || a.how === 'cross' || a.how === 'corner'), crossBall = deliv || head || crossOwn;
        let h0s = 0;
        // the shot is struck at a distance from the goal drawn from the measured bands of its kind (SHOT_BANDS); the move that sets it up starts in the action's zone.
        // An open shot is struck inside the area, a long shot outside it. A rebound struck at once and a penalty keep their spot
        const sk = ((a.rb && !ownOg) || deadK === 'penalty') ? null : shotKind(a), ku = hash(mi * 1000 + ri, n, 31), gyS = oppGoalY(a.s);
        const areaOk = (p) => (sk === 'open' || sk === 'og' ? inArea(p, gyS, .3) : sk === 'long' || sk === 'fk' ? !inArea(p, gyS, -.3) : true);
        // a clone on the wing on his weaker side (right-footed on the left, left-footed on the right) cuts inside onto his stronger foot
        // before he shoots: he carries the ball across towards the middle and shoots from there. Not from a dead ball he
        // shoots himself, nor a header, a shot from a delivery into the area or a rebound struck at once (WM-197)
        const shooter = a.sh || a.a, sf = m.apps[shooter[0]][shooter[1]].foot, lane = ZLANE[a.z], selfK = same(shooter, a.a);
        const weak = !ownOg && !head && !deliv && !a.rb && !(selfK && deadK) && ((lane === 0 && sf === 'right') || (lane === 2 && sf === 'left'));
        const outW = (p) => { const fr = toFrame(a.s, p); return clampField(toField(a.s, fr.d - .03, fr.l - (lane === 0 ? .1 : -.1))) }; // where he cuts inside from, to reach p
        const inW = (p) => { const fr = toFrame(a.s, p); return clampField(toField(a.s, fr.d + .03, fr.l + (lane === 0 ? .1 : -.1))) };
        let cutK = false;
        if (a.sh && !same(a.sh, a.a)) { // the shooter is set up by a pass to where he can get to (straight from a kick-off, where he stands for it); from a corner or a crossed free kick, and for every header, a cross into the area
          let t1, loft = 0, endH = 0, from = P0;
          if (crossBall) { // a header in open play comes from a cross from a wide lane, or from a long throw at a throw-in: when the ball is not out wide, the clone in control first takes it there
            const th = deadK === 'throw-in', fr = toFrame(a.s, P0);
            if (!deliv && !deadK && (fr.d < .55 || (fr.l > 1 / 3 && fr.l < 2 / 3))) {
              const right = ZLANE[a.z] === 1 ? fr.l >= .5 : ZLANE[a.z] === 2, kw = hash(mi * 1000 + ri, n, 9);
              from = carryCap(sp0, P0, intoZone(a.s, a.z, clampField(toField(a.s, clamp(fr.d, .62, .86), right ? .86 - kw * .1 : .14 + kw * .1)))); // no further than a carry goes
              addSeg({ type: 'travel', from: P0, to: from, carry: a.a, recv: null, via: null, loft: 0, dur: carryT(hyp(P0, from)) });
            }
            const ref = clampField(toField(a.s, .9 + k3 * .05, th ? (fr.l < .5 ? .36 + k4 * .1 : .64 - k4 * .1) : .36 + k4 * .28)); // a long throw to the near half of the area
            Ps = (sk && strikeAt(a.s, sk, ku, ref, (p) => areaOk(p) && (!th || hypM(from, p) <= THROW_BOX))) || ref;
            t1 = fly(hyp(from, Ps), clamp(hyp(from, Ps) / 26, .75, 1.4) * PACE); loft = th ? 1.5 : 4.5; endH = head ? HEAD_H : .5; h0s = endH;
          } else {
            const th = deadK === 'throw-in', R = expect(a.sh, t0 + .3, P0, a.s, kickoff), vK = V_RUSH * .85, spT = (d) => (kickoff ? passT(d) : fly(d, clamp(d / 24, .35, .6) * PACE)); // from a kick-off the ball is played into his run, as far as the pass a move makes
            // straight from a kick-off the shooter may not leave his half before the kick: the ball goes where he can meet it, and he runs on with it (as koOn)
            const koMeet = (p) => { const D0 = hyp(R, p); let x = 0; for (let i = 1; i <= 24; i++) { const xi = D0 * i / 24, Q = toward(R, p, xi), dq = hyp(P0, Q); if (xi / vK + .15 <= spT(dq)) x = xi } const Qf = toward(R, p, x), Qc = carryCap(p, p, R); return clampField(hyp(R, Qf) >= hyp(R, Qc) ? Qf : Qc) }; // further than a carry from where he strikes it: played longer, into his run
            const sP = (p) => (kickoff && !ownOg ? koMeet(p) : th && !relay ? clampField(towardM(from, p, THROW_M)) : weak ? outW(p) : p); // a throw-in carries at most THROW_M m
            // an own goal: the ball is played to where its author meets it, OG_PASS m or more from the clone who plays it in, so the author alone is at it
            const ogAt = (far) => strikeAt(a.s, sk, ku, R, (p) => areaOk(p) && hypM(from, p) >= OG_PASS && (far || hypM(from, p) <= THROW_M)) || strikeAt(a.s, sk, ku, R, (p) => areaOk(p) && (far || hypM(from, p) <= THROW_M));
            let ogP = ownOg ? ogAt(!th) : null;
            if (ownOg && th && !ogP) { // the throw does not reach the area: it goes to the team-mate nearest the point THROW_R m on the way, who plays the ball in
              const Q = clampField(towardM(from, { x: CX, y: gyS }, THROW_R)), M = mateNear(a.s, [a.a, a.sh], Q, t0 + .5, P0);
              if (M) { addSeg({ type: 'travel', from, to: Q, via: null, h0: THROW_H, recv: M, carry: null, loft: 1.2, dur: spT(hyp(from, Q)) }); relay = { Q, M }; from = Q; ogP = ogAt(true) }
            }
            const P = ownOg ? ogP
              : sk && strikeAt(a.s, sk, ku, weak ? inW(R) : R, (p) => areaOk(p) && !tooFar(sP(p), p));
            if (P) { Pk = P; Ps = sP(P); cutK = weak && !kickoff }
            else {
              const PsZ = clampField({ x: P0.x + (k3 - .5) * 8, y: P0.y - back(a.s) * 5 }), tg = clamp(hyp(P0, R) / 24, .35, .6) * PACE;
              Ps = intoZone(a.s, a.z, toward(R, PsZ, V_RUN * tg * .8));
              if (th && hypM(from, Ps) > THROW_M) Ps = clampField(towardM(from, Ps, THROW_M));
              Pk = weak ? intoZone(a.s, a.z, inW(Ps)) : Ps; cutK = weak;
            }
            const dp = hyp(from, Ps); t1 = Math.max(spT(dp), kickoff ? hyp(R, Ps) / vK + .3 : ownOg ? hyp(R, Ps) / V_RUSH : 0); loft = dp > 20 ? Math.min(4, dp * .09) : 0;
          }
          addSeg({ type: 'pass', from, to: Ps, loft, endH, h0: deadK === 'throw-in' && !relay ? THROW_H : 0, dur: t1, recv: a.sh, head, ...(relay ? { ca: relay.M, relay: true, pre: null } : {}), setp: deliv && setp ? { ...setp, gatherOnly: true } : null });
          if (crossBall) Pk = Ps;
        } else if (sk && !(selfK && deadK)) { // he shoots himself: he runs with the ball to where he strikes it, no further than a carry goes from where he got it
          const P = strikeAt(a.s, sk, ku, weak ? inW(P0) : P0, (p) => areaOk(p) && !tooFar(sp0, p));
          const Pf = P ? null : strikeAt(a.s, sk, ku, P0, areaOk), gs = Pf ? giveGo(shooter, P0, Pf, a.s, t0) : null; // no point of his band within a carry of where he got the ball: a give-and-go takes him to one
          if (gs) { Pk = Pf; sGG = { ...gs, sh: shooter } } else { Pk = P || (weak ? intoZone(a.s, a.z, inW(P0)) : P0); cutK = weak }
        } else Pk = Ps;
        if (sGG) addGiveGo(sGG, Ps, null, 0, 0, Pk, shooter, { ca: shooter });
        else if (!ownOg && hyp(Ps, Pk) > .05 && !(a.sh && !same(a.sh, a.a) && crossBall)) {
          if (hyp(Ps, Pk) > 1.5 || !cutK) addSeg({ type: 'travel', from: Ps, to: Pk, h0: 0, carry: shooter, recv: null, via: null, loft: 0, cut: cutK && hyp(Ps, Pk) > 1.5, dur: carryT(hyp(Ps, Pk)) });
          else Pk = Ps;
        }
        // a shot that wins a corner is touched last by the other side: a defender near its line, or the goalkeeper (at a penalty, at a direct free kick, one on one, off the
        // woodwork, or when no defender can be there); off him the ball leaves over the goal line on the corner's side, wide of the goal
        const shotT = (p, q, d = hyp(p, q)) => fly(d, clamp(d / 38, .35, .75) * Math.max(.85, PACE));
        const deflect = (Sh, tS) => {
          const sd = restartSpot('corner', a.s, a.tz, .5, .5).x < CX ? -1 : 1, gy = oppGoalY(a.s), inn = a.s === 0 ? 1 : -1, lf = a.s === 0 ? -1 : 1;
          const W1 = wood ? { ...woodStrike(Sh, a.s, sd < 0 ? Math.min(k1, 1 - k1) : Math.max(k1, 1 - k1), k3, wood === 'bar'), ...(wood === 'bar' ? {} : { x: CX + sd * GW / 2, side: sd }) } : null;
          const leave = (Q) => { const dq = Math.max(.1, Math.abs(Q.y - gy)), f = dq / (dq + OUT_GL), x0 = CX + sd * (GW / 2 + NET_GAP + .3 + k4 * 10), xn = Q.x + (CX + sd * (GW / 2 + 1.4) - Q.x) / f; return { x: clamp(sd > 0 ? Math.max(x0, xn) : Math.min(x0, xn), 1 - MX, W + MX - 1), y: gy - inn * OUT_GL } };
          const gkr = gkRef(1 - a.s, tS), aim = { x: CX + sd * (1.2 + 3 * k3), y: gy };
          const at = (Q, h, by, gk, fp) => ({ WW: W1, WB: { ...Q, h, by, gk }, Pend: leave(Q), df: { by, gk, at: Q, feet: fp, lf, sd } });
          const keeper = () => {
            let Q = { x: CX + sd * (1.4 + 2.2 * k3), y: gy + inn * 1.8 };
            if (W1) Q = { x: CX + sd * (GW / 2 - 1.3), y: gy + inn * 2.2 };
            else if (a.oo === 'shot') { const y = lerp(keeperRushPoint(a.s, Sh, Sh).y, gy + inn * 1.8, .4), f = clamp((Sh.y - y) / ((Sh.y - gy) || 1), 0, 1); Q = { x: lerp(Sh.x, aim.x, f), y } }
            return at(Q, HAND_H, gkr, true, { x: Q.x - sd * reachL(sd), y: Q.y });
          };
          const defender = (minS, excl) => {
            let best = null;
            for (const ax of [0, -1.6, 1.6, 3.2]) for (let f = .2; f < .95; f += .1) { // the drawn aim first, then the lines beside it
              const to = { x: aim.x + sd * ax, y: aim.y }, Q = lp(Sh, to, f); if (hypM(Sh, Q) < minS || hypM(Q, to) < 2.2) continue;
              const e = leave(Q); if (sd * (Q.x + (e.x - Q.x) * Math.abs(Q.y - gy) / (Math.abs(Q.y - gy) + OUT_GL) - CX) < GW / 2 + 1) continue; // from there it cannot leave wide of the goal
              const fp = { x: Q.x - lf * LUNGE_R * .42, y: Q.y + lf * LUNGE_R * .42 }, tQ = tS + shotT(Sh, Q);
              let mate = 9; for (const g of T.figs) { const r = [g.s, g.k]; if (g.s === a.s && onAt(r, tQ)) mate = Math.min(mate, hypM(expect(r, tQ, Sh, a.s, false), Q)) } // nobody of the shooting side at the ball
              for (const g of T.figs) {
                const r = [g.s, g.k]; if (g.s === a.s || inGoal(g) || !onAt(r, tQ) || excl.some((x) => x && same(x, r))) continue;
                const late = Math.max(0, arriveBy(r, fp, tQ, Sh, a.s) - tQ), sc = late * 20 + hyp(expect(r, tQ, Sh, a.s, false), fp) + Math.max(0, 2.6 - mate) * 12 + Math.abs(ax) * .3;
                if (!best || sc < best.sc) best = { sc, late, mate, r, Q, fp };
              }
            }
            return best;
          };
          const lies = a.oo === 'round'; // the keeper he went round lies on the ground
          if (gkr && !lies && (wood || a.oo === 'shot' || a.sp === 'penalty' || a.sp === 'free-kick' && a.out === 'shot')) return keeper();
          const busy = [a.b, DD, told0 && told0.D, animC && animC.D, won, outB]; let b = defender(3, busy);
          if (!b || b.late > .05 || b.mate < 2) { const b2 = defender(2, busy); if (b2 && (!b || b2.sc < b.sc)) b = b2 }
          if ((!b || b.late > .3 || b.mate < 1.7) && gkr && !lies) return keeper();
          return b ? at(b.Q, .4 + .6 * k4, b.r, false, b.fp) : null;
        };
        reDfl = deflect; reShotT = shotT;
        const dfl = a.k === 'wide' && a.re === 'corner' ? deflect(Pk, t0 + segsAct.reduce((x, sg) => x + sg.dur, 0)) : null;
        if (dfl) { WW = dfl.WW; WB = dfl.WB; Pend = PendT = dfl.Pend } else if (wood) { WW = woodStrike(Pk, a.s, k1, k3, wood === 'bar'); if (BACK_IN.has(a.re)) { backIn = a.re === 'whistle' ? 'gather' : a.re; Pend = PendT = woodBack(WW, Pk, a.s, a.ts, a.tz, k4) } else { PendT = woodRest(WW, Pk, a.s, k4, NET_T, MY_T, 0); Pend = woodRest(WW, Pk, a.s, k4) } } // back into play (WM-197), or beyond the line
        else if (a.k === 'wide') { PendT = wideEnd(Pk, a.s, kA, Pend.over, NET_T, MY_T, 0); Pend = wideEnd(Pk, a.s, kA, Pend.over) }
        else if (a.k === 'blocked') { // a free kick the wall blocks: struck at the wall, at the height of the defenders' chests and heads. Off them the ball
          // goes where re says: back into play a few metres back towards the taker, inside the zone of the action that follows (attack, defend), or out of play,
          // over the goal line wide of the goal for a corner or over the near touchline for a throw-in, where it rests until the restart fetches it.
          // it meets one of the wall's clones (wallOf), a hand's breadth in front of the line they stand on
          const wl = wallOf(Pk, a.s), wi = Math.min(wl.n - 1, Math.floor(hash(mi * 1000 + ri, n, 41) * wl.n)), wo = (wi - (wl.n - 1) / 2) * WALL_GAP + (hash(mi * 1000 + ri, n, 42) - .5) * .4;
          WB = { ...wl.at(WALL_M - .3, wo), h: WALL_HIT[0] + k3 * (WALL_HIT[1] - WALL_HIT[0]) }; const past = gyS === 0 ? -1 : 1;
          if (a.re === 'corner') { const sd = WB.x >= CX ? 1 : -1; Pend = { x: CX + sd * (GW / 2 + NET_GAP + .3 + k4 * 10), y: gyS + past * OUT_GL } }
          else if (a.re === 'throw-in') Pend = { x: WB.x < CX ? -1.8 : W + 1.8, y: clamp(lerp(WB.y, Pk.y, .4), 2, H - 2) };
          else { Pend = intoZone(a.ts, a.tz, clampField({ x: lerp(WB.x, Pk.x, .45) + (k4 - .5) * 6, y: lerp(WB.y, Pk.y, .45) }), .5); backIn = a.re === 'defend' ? 'defend' : 'attack' }
          PendT = Pend;
        }
        else PendT = Pend;
        const tgt = WW || WB || Pend, d2 = hyp(Pk, tgt), t2 = fly(d2, clamp(hyp(Pk, WW || WB || PendT) / 38, .35, .75) * Math.max(.85, PACE));
        let loft = d2 > 18 ? 1.6 : .6, endH = 0;
        if (WW) { loft = .4; endH = WW.h } // it meets the post or the bar at its height
        else if (WB) { loft = .5; endH = WB.h } // or the wall
        else if (a.k === 'wide' && Pend.over) { // high enough to clear the bar where it crosses the line
          const gy = oppGoalY(a.s), wc = clamp(Math.abs(gy - Pk.y) / Math.max(1, Math.abs(Pend.y - Pk.y)), .05, .95), uc = 1 - Math.pow(1 - wc, 1 / 1.6);
          loft = Math.min(12, (GH + 1.6) / (4 * uc * (1 - uc)));
        } else if (a.k === 'wide') loft = .5;
        if (a.k === 'save') { loft = .7; endH = HAND_H } // the ball arrives at the keeper's hands
        if (a.k === 'save' && !Pend.parry && Math.abs(Pend.x - CX) < 1.3) { Pend.ck = ['chest', 'chest', 'low', 'high'][Math.floor(hash(mi * 1000 + ri, n, 14) * 4)]; endH = CATCH_AT[Pend.ck].h; loft = Pend.ck === 'high' ? 1.2 : Pend.ck === 'low' ? .2 : .6 } // a shot at him is caught at the chest, high or low, not dived for
        if (head && !(a.k === 'wide' && Pend.over)) loft = Math.min(loft, .4);
        if (ownOg) loft = Math.min(loft, head ? .4 : .5); // his touch is low
        if (a.sp === 'free-kick' && a.out === 'shot' && (!WB || WB.by)) { // a direct free kick the wall does not block goes over the clones' heads where it crosses the line they stand on
          const wl = wallOf(Pk, a.s), al = (tgt.x - Pk.x) * wl.u.x + (tgt.y - Pk.y) * KY * wl.u.y; // how far towards the goal it goes, in metres
          if (al > WALL_M + .5) { const e = WALL_M / al, uw = 1 - Math.pow(1 - e, 1 / 1.6), need = (WALL_TOP - endH * uw - h0s * (1 - uw)) / (4 * uw * (1 - uw)); if (need > loft) loft = need }
        }
        addSeg({ type: 'shot', from: Pk, to: tgt, toT: WW || WB || PendT, loft, endH, h0: h0s, dur: t2, ...(WB && !WB.by && setp ? { setp } : {}), ...(dfl ? { df: dfl.df } : {}), ...(ownOg ? { by: a.og } : {}) }); // the wall stands until the ball meets it
        if (WW) { if (dfl) addSeg({ type: 'woodwork', from: WW, to: WB, toT: WB, h0: WW.h, loft: WW.bar ? .5 : .2, bar: WW.bar, back: null, endH: WB.h, df: dfl.df, dur: fly(hyp(WW, WB), .22 * Math.max(.85, PACE)) }); else addSeg({ type: 'woodwork', from: WW, to: Pend, toT: PendT, h0: WW.h, loft: WW.bar ? 1.2 : .3, bar: WW.bar, back: backIn, endH: backIn === 'gather' ? .9 : 0, dur: fly(hyp(WW, Pend), clamp(hyp(WW, PendT) / 14, .2, backIn ? .7 : .4) * Math.max(.85, PACE)) }) } // the clang, and the ball off the frame beyond the line, or back into play: loose, or into the keeper's hands (WM-197); off the frame to the keeper's hands
        if (WB) { const db = hyp(WB, Pend); addSeg({ type: 'block', from: WB, to: Pend, h0: WB.h, out: a.re === 'corner' || a.re === 'throw-in' ? a.re : null, back: backIn, ...(dfl ? { df: dfl.df } : {}), dur: fly(db, clamp(db / 16, .3, .8) * Math.max(.85, PACE)) }) } // off the wall; or off the other side, out for a corner
        ball = Pend;
        gk = gkRef(1 - a.s, t0);
        if (backIn) { holder = backIn === 'gather' && gk ? gk : null; held = !!holder; dead = null } // WM-197: the clone of the next action runs onto the loose ball, or the keeper has it in his hands
        if (WB && !backIn) { holder = null; dead = { away: true } } // off the wall and out of play: the restart fetches it
        if (a.k === 'save') { const tb = Pend.x >= CX ? 1 : -1; GF = Pend.ck ? catchFeet(Pend, a.s) : { x: Pend.x - tb * reachL(tb), y: Pend.y } } // where the keeper's feet are when his hands meet the ball
      }
      spell = !holder ? null : carrier && same(holder, carrier) && cStart ? { k: K(carrier), at: cStart, top: fwdOf(carrier[0], topOf(carrier, carrier[0], cStart), P1) } : { k: K(holder), at: koG ? koOn : P1 || ball }; // where the clone who has the ball now got it; the carrier's continuing spell keeps its top
      const after = a.k === 'save' ? (Pend.parry ? .85 : .75) : a.k === 'wide' && !backIn && !WB ? .8 : 0; // the save or the ball out of play is held before play restarts
      // how long the carrier keeps the ball: the pace of 4 s a minute, but long enough for a ball played across or put down, and for the clones of the move to be there
      let need = .3;
      if (inPass) need = Math.max(need, (inPass.tk || 0) + inPass.tp + (inPass.tk ? .6 : .3));
      if (!inPass && !loose && !gone && holdArr > t0) need = Math.max(need, holdArr - t0);
      const outHeld = outB && !deadK ? heldTill(outB[0], t0) : -Infinity; // a restart of the other side just played to the clone in control: the opponent was held off the ball until then
      // the opponent is on him before the ball goes out or the foul. The play is never held for an opponent a restart held off the ball (outHeld): realism comes
      // from poses and gestures, never from a slower match. He sets off when the restart is played,
      // and a ball lost straight after it may go out before anyone can reach the clone in control (check-out.mjs, rule 1)
      if (outM && outM.O) { // the opponent by the team-mate it runs past is there when it does: the ball waits for him, with .15 s for the metre in which he slows down
        const be = segsAct.slice(0, segsAct.findIndex((sg) => sg.out)).reduce((x, sg) => x + sg.dur, 0) + pastAt(segsAct.find((sg) => sg.out), outM.f);
        need = Math.max(need, arriveBy(outM.O, feet(outM.at, 1 - a.s, 1.3), t0 + be, liveB, a.s, seen) - t0 - be + .15);
      }
      if (outB && !outFk) need = Math.max(need, outSpot0 ? Math.max(hurryFor(outB, outSpot0, t0, -outPr, liveB, a.s, outHeld), arriveBy(outB, outSpot0, t0 - outPr, liveB, a.s, outHeld) - t0 + outPr, outPr + (inPass ? (inPass.tk || 0) + inPass.tp - .15 : 0)) : hurryFor(outB, outSpot, t0, outLag, liveB, a.s) + .1); // a ball lost out in open play waits until he has been on him outPr s, the run to the line apart; after the side's own free kick he waits 9.15 m off, where the ball is played into him
      if (told0 && told0.D) need = Math.max(need, hurryFor(told0.D, P0, t0, 0, liveB, a.s) + .1); // the clone of the told duel at the start is at the ball before it
      if (gone) need = Math.max(need, gone + .3);
      if (deadK === 'penalty') need = Math.max(need, .5); // the run-up
      if (loose || gone) need = Math.max(need, needFor(ca, feet(P0, a.s, gone ? .5 : HOLD_D), t0, 1, 0) + .1);
      if (a.k === 'lost' && !animC && via) need = Math.max(need, needFor(a.b, feet(via, 1 - a.s, 1), t0, 1, vt));
      const layOff = !!(off && inPass && same(inPass.by, off.O)); // the clone caught offside had the ball: he lays it off and runs on
      if (off) need = Math.max(need, (ko0 && inPass && inPass.tk ? inPass.tk + hyp(expect(off.O, t0, C, a.s, true), off.SO) / V_RUSH : layOff ? .15 + hyp(inPass.from, off.SO) / V_RUSH : arriveBy(off.O, off.SO, t0 + OFF_HOLD - .3, liveB, a.s) - t0) + .3, (inPass ? (inPass.tk || 0) + inPass.tp : gone) + OFF_HOLD); // he is in place before the ball is played, and the defenders have settled round it; he sets off while the moves before it are still played
      const koGo = (tc) => t0 + (inPass && inPass.tk ? inPass.tk : tc - t0); // a kick-off is taken at inPass.tk when it is played back to a team-mate first, otherwise at tc: from then on the clones may leave their places
      let lead = animC ? Math.max(0, hurryFor(animC.D, animC.Ft || animC.F, t0, 0, liveB, a.s), inPass ? (inPass.tk || 0) + inPass.tp + (inPass.tk ? .3 : 0) : 0, loose || gone ? Math.max(gone, needFor(ca, feet(P0, a.s, gone ? .5 : HOLD_D), t0, 1, 0)) : 0) : 0; // a loose ball, or one put back on its spot, is at the carrier's feet before the duel; the carrier holds the ball until the defender of a told duel is at his spot; after a kick-off the clone it is played back to has .3 s to be on the ball, since he may set off only with the kick
      // WM-197: a rebound struck at once, or the restart after the woodwork, is part of one action of the chain and has no time of its own: it runs over the pace, won back on the next moves
      const given = (r) => (r && inPass && inPass.tk && same(r, inPass.by) ? t0 + inPass.tk : -Infinity); // the clone who runs with the ball until his late pass leaves it for his own next touch only then
      const budget = a.rb || a.rs ? 0 : SPM / 3, pace = budget - travel - after - debt, koWait = kickoff && koGoal && !(inPass && inPass.tk) ? 1.2 : 0; // after a goal the kick-off waits for both sides to line up
      let play = Math.max(need, animC ? lead + (animC.tmin ?? LOSS_MIN[animC.anim] ?? .62) : 0, deadK ? Math.min(.5, pace) : pace) + (relay && relay.hold || 0); const play0 = play; // a forward with no team-mate free to take it back holds it up first
      { // the clone the move goes to is at its end when the ball gets there: when he cannot be, the move starts later, so the ball never waits for him
        const trS = segsAct[ti] || segsAct[0], psS = SHOTS.has(a.k) && a.sh && !same(a.sh, a.a) ? segsAct.find((sg) => sg.type === 'pass') : null; // the move to the next carrier, or the pass to the shooter
        // time that does not bring him nearer to being in time (by less than half of what the hold grew) is taken back, so nobody holds the ball for nothing
        const wait = (sg, r, at, side) => { const off = segsAct.slice(0, segsAct.indexOf(sg) + 1).reduce((x, q) => x + q.dur, 0); let prev = null, add = 0; for (let it = 0; it < 3; it++) { const tc0 = t0 + play + koWait, tB = tc0 + off, arr = arriveBy(r, at, tB, sg.from, side, Math.max(ko0 ? koGo(tc0) : -Infinity, given(r))), late = arr - tB; if (late <= .02) break; if (prev !== null && prev - late < add / 2) { play -= add; break } add = late; play += add; prev = late } };
        if (g2) wait(segsAct[g2.i], g2.M, feet(g2.Q, a.ts, HOLD_D), a.ts); // the team-mate of the give-and-go
        if (relay) for (const [M, Q] of [[relay.M, relay.Q], [relay.M2, relay.Q2]]) { const sg = M && segsAct.find((q) => same(q.recv, M)); if (sg) wait(sg, M, feet(Q, a.ts, HOLD_D), a.ts) } // each team-mate a relay goes through plays it first time, so he is there when it reaches him
        if (rcv && trS && trS.recv && same(trS.recv, rcv)) wait(trS, rcv, feet(P1, a.ts, HOLD_D), a.ts);
        if (psS) wait(psS, a.sh, feet(Ps, a.s, .8), a.s);
      }
      if (animC && play > play0) lead += play - play0; // a told duel waits for the clone the ball goes to next before it starts, and keeps its own length
      debt = Math.max(0, debt + play + travel + after - budget);
      const contest = play + koWait;
      const tr0 = segsAct[0], dist = wasHeld && !deadK && !inPass && tr0 && tr0.type === 'travel' && !tr0.carry && !tr0.via && tr0.recv ? (hyp(tr0.from, tr0.to) < 14 ? 'roll' : hyp(tr0.from, tr0.to) < 30 ? 'hurl' : 'punt') : null;
      if (dist) { tr0.dist = dist; tr0.h0 = DIST_H[dist]; if (dist !== 'roll') tr0.loft = Math.max(tr0.loft || 0, dist === 'hurl' ? 1.6 : 3.5) }
      let roundDrib = null, roundKi = -1, roundLag = 0;
      let contestT0 = t0, contestDur = contest, csInPass = inPass;
      if (breakAct(a) && inPass && !kickoff && !deadK && !animC && !wasHeld) { // the break's winner carries and plays the ball forward to the runner as a counted move before the duel
        const bp = inPass, pDur = (bp.tk || 0) + bp.tp;
        if (bp.tk > 0 && bp.carryFrom) { const ps = push({ type: 'travel', t0: tau, t1: tau + bp.tk, from: bp.carryFrom, to: bp.from, ca: bp.by, carry: bp.by, recv: null, via: null, loft: 0, dur: bp.tk, act: a, ri, n, next, P0, Ps, Pk, Pend }); ps.P0 = bp.carryFrom; tau += bp.tk }
        { const passDur = bp.tp + (bp.carryFrom && bp.tk > 0 ? 0 : (bp.tk || 0)), d = hyp(bp.from, P0), ps = push({ type: 'travel', t0: tau, t1: tau + passDur, from: bp.from, to: P0, ca: bp.by, recv: ca, carry: null, via: null, h0: 0, loft: d > 20 ? Math.min(4, d * .09) : 0, dur: passDur, act: a, ri, n, next, P0, Ps, Pk, Pend }); ps.P0 = bp.from; tau += passDur }
        contestT0 = tau; contestDur = Math.max(.05, contest - pDur); csInPass = null;
      }
      if (a.oo === 'round' && ROUND_END.has(a.rd)) { // the forward goes round the keeper, who goes down and stays down until the action ends; the action's own drawing then starts from the dribble's end
        let ki = segsAct.findIndex((sg) => sg.type === 'shot' || sg.type === 'save' || sg.type === 'goal' || sg.type === 'woodwork' || sg.type === 'block' || sg.out);
        if (ki < 0) ki = segsAct.findIndex((sg) => sg.type === 'travel' || sg.type === 'pass' || sg.type === 'cross' || sg.type === 'drib');
        // too near the goal line to be gone past there: he goes round the keeper where the run that takes him to it starts, and runs on from there
        if (ki > 0 && Math.abs(segsAct[ki].from.y - oppGoalY(a.s)) < ROUND_ROOM && segsAct[ki - 1].type === 'travel' && segsAct[ki - 1].carry && !segsAct[ki - 1].recv) ki--;
        if (ki >= 0) {
          const osg = segsAct[ki], S0 = osg.from, side = dribSide(S0, hash(mi * 1000 + ri, n, 17) < .5 ? -1 : 1), fwdDir = -back(a.s), K = keeperRushPoint(a.s, S0, S0), E = clampField({ x: K.x + side * 2.6, y: K.y + fwdDir * 3.2 });
          segsAct.splice(ki, 0, { type: 'drib', from: S0, to: E, anim: 'dribble', A: a.sh ?? a.a, D: a.gk, lat: side, fw: fwdDir, dur: DRIB_DUR });
          osg.from = E; if (osg.type === 'shot' || osg.type === 'pass' || osg.type === 'cross') Pk = E;
          if (osg.sh && outB && outSpot0) { // the opponent at his shoulder on the run to the line goes with him round the keeper, and is at his shoulder again as that run starts
            outRound = { at: clampField({ x: E.x + osg.sh.x, y: E.y + osg.sh.y }), t: segsAct.slice(0, ki + 1).reduce((x, sg) => x + sg.dur, 0) }; outLag += DRIB_DUR;
          }
          if (osg.out && osg.via && outB) { // the ball goes out off an opponent: he goes with the forward and turns it behind where the dribble ends, not where it began
            const sh = (p) => clampField({ x: p.x + E.x - S0.x, y: p.y + E.y - S0.y });
            osg.via = via = sh(via); outSpot = sh(outSpot); outLag += DRIB_DUR;
            if (osg.out === 'corner') { // from there the way out may cross the goal: it leaves over the line outside the post, on the side it was, as from where the dribble began
              const q = osg.to, gy = oppGoalY(a.s), sd = q.x < CX ? -1 : 1, fr = Math.abs(gy - via.y) / Math.max(1e-6, Math.abs(q.y - via.y));
              if (sd * (via.x + (q.x - via.x) * fr - CX) < GW / 2 + .5) osg.to = { ...q, x: clamp(via.x + (CX + sd * (GW / 2 + .5) - via.x) / fr, 1 - MX, W + MX - 1) };
            }
          }
          if (a.k === 'lost' && osg.type === 'travel' && osg.via) { // he loses it once round the keeper: the opponent wins it where the dribble ends, not back where it began
            osg.via = via = clampField({ x: osg.via.x + E.x - S0.x, y: osg.via.y + E.y - S0.y }); roundLag = DRIB_DUR;
          }
          if (osg.df) {
            const nd = reDfl(E, t0 + segsAct.slice(0, ki + 1).reduce((x, sg) => x + sg.dur, 0));
            if (nd) {
              osg.to = osg.toT = nd.WW || nd.WB;
              osg.endH = nd.WW ? nd.WW.h : nd.WB.h;
              osg.dur = reShotT(E, osg.to);
              osg.df = nd.df;
              for (const sg of segsAct) {
                if (sg.type === 'woodwork' && sg.df) { sg.from = nd.WW; sg.to = sg.toT = nd.WB; sg.df = nd.df }
                else if (sg.type === 'block' && sg.df) { sg.from = nd.WB; sg.to = nd.Pend; sg.h0 = nd.WB.h; sg.df = nd.df }
              }
              WB = nd.WB; Pend = PendT = nd.Pend;
            }
          }
          if (ki <= ti) ti++;
          roundKi = ki;
        }
      }
      const cs = push({ type: 'contest', ca, t0: contestT0, t1: contestT0 + contestDur, dist, from: csInPass ? csInPass.from : P0, to: P0, tp: csInPass ? csInPass.tp : 0, by: csInPass ? csInPass.by : null, gone, rest, restAt, outT, held: wasHeld, loose, lead, deadK, tf: tfeet, ru: ruK, setp,
        loft: csInPass && hyp(csInPass.from, P0) > 20 ? Math.min(4, hyp(csInPass.from, P0) * .09) : 0, act: a, ri, n, next, P0, Ps, Pend, kickoff, koB, tk: csInPass && csInPass.tk || 0, carryFrom: csInPass && csInPass.carryFrom || null, tc: csInPass && csInPass.tc || 0, mc: csInPass && csInPass.mc || null, pb: outLag && !outSpot0 ? null : outB, pr: outSpot0 ? outPr : null, lay: !!(layNow && same(layNow.f, ca) && !deadK && !kickoff), ...(animC || {}) }); // the forward held the ball up and lays it off backwards
      { // a hold longer than a touch (the carrier waiting for a team-mate, an opponent or the defenders to be in place): he keeps the ball moving at his feet, inside the zone, and is back where he plays it on when it ends
        const h0 = Math.max((cs.tk || 0) + (cs.tp || 0) + (gone && !cs.tp ? gone : 0), loose || gone ? needFor(ca, feet(P0, a.s, gone ? .5 : HOLD_D), t0, 1, 0) + .1 : 0), h1 = animC ? duelStart(cs) * contestDur : contestDur; // a loose ball: once he has reached it
        if (!deadK && !wasHeld && !(kickoff && !cs.tk) && !cs.lay && h1 - h0 > HOLD_MIN) cs.hc = holdPath(a.s, a.z, P0, h0, h1, hash(mi * 1000 + ri, n, 13)); // no hold path for a lay shield
      }
      tau = contestT0 + contestDur; kickoff = false; koGoal = false;
      if (ruK) ruK.k = tau; // when the long goal kick is kicked
      if (told0 && segsAct[mo]) { segsAct[mo].dr = true; if (told0.lay && segsAct[mo].type === 'travel' && !segsAct[mo].carry) segsAct[mo].lay = true } // the ball played on after the told duel at the start leaves from where it ended; a forward who held the ball up lays it off backwards from where he stands
      if (cs.lay && segsAct[0] && segsAct[0].type === 'travel' && !segsAct[0].carry) segsAct[0].lay = true; // the forward lays the ball off backwards from where he stood
      const travelStart = tau, contestStart = contestT0, tc = tau, S = [];
      for (const sg of segsAct) { S.push(push({ ...sg, t0: tau, t1: tau + sg.dur, act: a, ri, n, next, P0, Ps, Pk, Pend })); tau += sg.dur }
      if (roundKi >= 0 && S[roundKi]) roundDrib = S[roundKi];
      const statT = tau; // the totals after this action show once its moves are played, a goal's with the score
      for (const [rs, rk, rh] of a.r || []) T.rate.push({ tau: SHOTS.has(a.k) ? tau : travelStart, key: rs * 100 + rk, h: Math.min(9.5, rh) }) // shown from 3.0 to 9.5; the rating moves when the outcome is seen
      // the runs that put the clones of this move where they play the ball, then what each of them is tied to
      if (inPass) runTo(ca, feet(P0, a.s, HOLD_D), t0 + (inPass.tk || 0) + inPass.tp, inPass.from, a.s);
      if (loose || gone) runTo(ca, feet(P0, a.s, gone ? .5 : HOLD_D), cs.hc ? t0 + cs.hc.h0 - .05 : animC ? t0 + lead : tc - .05, P0, a.s); // at the ball before he keeps it moving, and before a told duel
      if (a.k === 'lost' && !animC && via) runTo(a.b || lostW, feet(via, 1 - a.s, 1), tc + vt + roundLag, P0, a.s);
      if (gkl) { tie(a.b, feet(via, 1 - a.s, 1), tc + vt); if (gkl.gm) { const at = gmAt(via, a.s); runTo(gkl.gm, at, tc + vt, P0, a.s); tie(gkl.gm, at, tc + vt) } } // where the long goal kick comes down
      if (won && deadK) runTo(won, feet(W0, 1 - a.s, HOLD_D), S[0].t1, P0, a.s, heldTill(won[0], t0)); // the clone who cuts the restart out sets off once it is taken, to be at the ball when it reaches him
      if (won) runBar = S.find((sg) => sg.type === 'foul').t0; // nobody sets off for the free kick before the whistle, so nobody else is at the ball he has won
      if (outB && outSpot0) { runTo(outB, outSpot0, tc - outPr, P0, a.s, outHeld); tie(outB, outSpot0, tc - outPr) } // on him that long before the ball goes
      if (outRound) { runTo(outB, outRound.at, tc + outRound.t, P0, a.s, outHeld); tie(outB, outRound.at, tc + outRound.t) }
      if (outB) { runTo(outB, outSpot, tc + outLag - .05, P0, a.s, outHeld); tie(outB, vuOut || (via ? { x: via.x, y: via.y - back(1 - a.s) * .5 } : outSpot), tc + (via ? vt : 0) + outLag) }
      if (outM) { const so = S.find((sg) => sg.out), tM = so.t0 + pastAt({ via: so.via, vt: so.vt, dur: so.t1 - so.t0 }, outM.f); runTo(outM.M, outM.at, tM, P0, a.s); if (outM.O) runTo(outM.O, feet(outM.at, 1 - a.s, 1.3), tM, P0, a.s) } // the team-mate the ball out of play was meant for
      if (animC) runTo(animC.D, animC.F, t0 + lead, P0, a.s);
      if (told0 && told0.D) runTo(told0.D, feet(P0, 1 - a.s, 1.2), tc, P0, a.s);
      if (off && S[1] && S[1].type === 'flag') { // the line shows from the pass; nobody sets off for the free kick before the flag; the shape is round the ball where it stopped
        runTo(off.O, off.SO, tc - .3, P0, a.s, ko0 && inPass && inPass.tk ? koGo(tc) : layOff ? t0 + .15 : -Infinity); cs.off = { O: off.O, SO: off.SO, t: tc - .3 }; S[1].ol = { t0: S[0].t0, t1: S[1].t0 + CALL_SHOW, ds: a.ts };
        runBar = S[1].t0; liveB = off.Q; dead.off = true;
      }
      const tr = S[ti] || S[0];
      const PS = SHOTS.has(a.k) ? S.find((sg) => sg.type === 'pass') : null; // the pass or cross to the shooter, after the carry out wide when there is one
      if (PS) cs.tPs = PS.t1; // the contest knows when the shooter's pass arrives
      if (S[0].type === 'cross') { const cr = S[0], sd = cr.recv[0]; runTo(cr.recv, feet(cr.to, sd, .3), cr.t1, P0, sd); tie(cr.recv, feet(cr.to, sd, .3), cr.t1) }
      holdArr = rcv ? runTo(rcv, feet(P1, a.ts, HOLD_D), tr.t1, tr.from, a.ts, ko0 ? koGo(tc) : -Infinity, given(rcv)) : 0; // a receiver who cannot be there in time is waited for
      if (PS) runTo(a.sh, feet(Ps, a.s, .8), PS.t1, P0, a.s, -Infinity, given(a.sh));
      if (inPass) tie(inPass.by, feet(inPass.from, a.s, 1), t0 + ('tc' in inPass ? inPass.tk : 0));
      tie(ca, feet(P0, a.s, HOLD_D), tc + (!told0 && tr.type === 'travel' && !same(tr.carry, ca) ? .3 * tr.dur : 0));
      if (PS && PS !== S[0]) tie(a.a, feet(PS.from, a.s, HOLD_D), PS.t0); // he crosses from where he took the ball
      { const kn = a.k === 'lost' && !animC && !!via; if (a.b && (kn || !deadK)) tie(a.b, kn ? feet(via, 1 - a.s, 1) : feet(P0, 1 - a.s, 1.2), tc + (kn ? vt : 0)) } // who cuts out a lost restart is where he cut it out, so the next ball waits for him
      if (animC) tie(animC.D, animC.W, tc);
      if (carrier) tie(carrier, feet(P1 || tr.to, a.ts, .9), tr.t1);
      if (rcv) tie(rcv, feet(P1, a.ts, HOLD_D), tr.t1);
      if (relay) { runTo(relay.M, feet(relay.Q, a.ts, HOLD_D), S[mo].t1, P0, a.ts, ko0 ? koGo(tc) : -Infinity); tie(relay.M, feet(relay.Q, a.ts, HOLD_D), S[mo].t1) } // the team-mate a throw-in goes to on its way
      if (relay && relay.M2) { runTo(relay.M2, feet(relay.Q2, a.ts, HOLD_D), S[mo + 1].t1, P0, a.ts, ko0 ? koGo(tc) : -Infinity); tie(relay.M2, feet(relay.Q2, a.ts, HOLD_D), S[mo + 1].t1) } // the second team-mate on the way back
      if (g2) { const at = feet(g2.Q, a.ts, HOLD_D), t1 = S[g2.i].t1; runTo(g2.M, at, t1, P0, a.ts, ko0 ? koGo(tc) : -Infinity); tie(g2.M, at, t1) } // the team-mate of the give-and-go
      if (koOn) tie(rcv, feet(koOn, a.ts, .9), S[koG ? koG.i + 2 : ti + 1].t1);
      if (koG) { const at = feet(koG.Q, a.ts, HOLD_D), t1 = S[koG.i].t1; runTo(koG.M, at, t1, P0, a.ts); tie(koG.M, at, t1); runTo(rcv, feet(koOn, a.ts, .9), S[koG.i + 2].t1, P1, a.ts) } // the kick-off's give-and-go
      if (sGG) { const at = feet(sGG.Q, a.s, HOLD_D), t1 = S[sGG.i].t1; runTo(sGG.M, at, t1, P0, a.s); tie(sGG.M, at, t1); runTo(sGG.sh, feet(Pk, a.s, .8), S[sGG.i + 2].t1, P0, a.s) } // the give-and-go into the shot
      if (keepAnim) { const sd = S.find((sg) => sg.type === 'drib') || S[1], L2 = sd.lay ? layAt(E, sd.lat, fwd) : null; tie(r.fn, L2 ? L2.A : feet(E, a.s, .9), sd.t1); const dd0 = told0 ? told0.D : DD; if (dd0) tie(dd0, L2 ? L2.D : E, sd.t1) } else if (DD) tie(DD, tr.pre.at, tr.t1); // a lay shield's forward and marker stand goal-side of the ball
      if (layT) { const sd = S.find((sg) => sg.lay && sg.type === 'drib'), L = layAt(P1, layT.L, fwd); tie(a.a, L.A, sd.t1); tie(layT.D, L.D, sd.t1) } // the forward holds the ball up and his marker is goal-side of him
      if (S[0].type === 'drib' && S[0].D && !S[0].lay) tie(S[0].D, { x: S[0].to.x - S[0].lat * .8, y: S[0].to.y - S[0].fw * 2.2 }, S[0].t1); // beaten: he turns and chases; not a lay shield's marker
      if (SHOTS.has(a.k)) { const shs = S.find((sg) => sg.type === 'shot') || S[S.length - 1]; tie(a.sh || a.a, feet(Pk, a.s, .8), shs.t0) }
      { const bs = S.find((sg) => sg.type === 'block' && sg.df); if (bs) { if (!bs.df.gk) runTo(bs.df.by, bs.df.feet, bs.t0, Pk, a.s); tie(bs.df.by, bs.df.feet, bs.t0 + .3) } }
      if (backIn === 'gather' && holder) tie(holder, feet(Pend, 1 - a.s, .7), S.find((sg) => sg.type === 'woodwork').t1); // WM-197: the keeper gathers the ball off the frame
      for (const sg of S) { // a foul: the clone fouled is down and the one who fouled stands over him until play restarts; a card for the clone booked
        if (sg.type === 'foul') {
          const end = S[S.length - 1].t1, fd = F(sg.fe.b), fo = F(sg.fe.a);
          if (fd) (fd.lies || (fd.lies = [])).push([sg.t0, sg.t0 + .08 + Math.max(.5, (end - sg.t0) * .7), 1]); // 1: he falls forward, over the challenge
          if (fd) tie(sg.fe.b, sg.from, end); if (fo) tie(sg.fe.a, { x: sg.from.x + 1.2, y: sg.from.y }, end);
          if (evT === null) evT = sg.t0;
        } else if (sg.type === 'card') { const f = F(sg.card.a); if (f) (f.cards || (f.cards = [])).push({ tau: sg.t0 + .2, k: sg.card.k }); mark(sg.card.a, sg.card.k, minLbl(m.rows[ri]), sg.t0 + .2, sg.card) }
        else if (sg.type === 'flag') { tie(sg.off, feet(sg.from, a.s, HOLD_D), sg.t1); if (evT === null) evT = sg.t0 }
        else if (sg.type === 'travel' && sg.out && evT === null) evT = sg.t1 - .2;
        if ((sg.type === 'travel' || sg.type === 'block') && sg.out) outRest = { t: sg.t1, at: sg.to, outT: sg.t1 }; // off the wall too // it has rolled on beyond the line and stopped
      }
      if (after) { // a save held in the hands and gathered in, or parried away; or a ball resting beyond the line
        const o = Pend.from || Pk, dx = Pend.x - o.x, dy = Pend.y - o.y, L = Math.hypot(dx, dy) || 1, roll = { x: Pend.x + dx / L * OUT_ROLL, y: Pend.y + dy / L * OUT_ROLL };
        const eT = PendT || Pend, oT = eT.from || Pk, LT = Math.hypot(eT.x - oT.x, eT.y - oT.y) || 1, rollT = { x: eT.x + (eT.x - oT.x) / LT * OUT_ROLL, y: eT.y + (eT.y - oT.y) / LT * OUT_ROLL }; // beyond the line the ball rolls on a little and stops (on from the post or the bar after the woodwork); rollT: timed from where it rested before it was sent further
        const inside = a.s === 0 ? 1 : -1, G = GF ? { x: GF.x, y: GF.y + inside * .7 } : null; // a held ball ends in front of the keeper as he gets up
        const ht = a.k === 'save' ? after : after * QUICK; // a ball out of play rolls and rests beyond the line half as long as the pace counts; the segment after it keeps it there until it has rested OUT_HOLD s
        const sg = push({ type: a.k === 'save' ? 'save' : 'out', t0: tau, t1: tau + ht, from: Pend, to: a.k === 'save' ? (Pend.parry ? Pend.D : G) : roll, ...(a.k === 'save' ? {} : { fromT: eT, toT: rollT }), parry: !!Pend.parry, act: a, ri, n, next, P0, Ps, Pk, Pend, hold: true, setp: a.k === 'wide' && (a.re === 'goal-kick' || a.re === 'keeper') ? { kind: 'goal-kick', s: 1 - a.s, taker: null } : null }); // a goal kick given: the opponents leave the area
        tau += ht; ball = sg.to;
        if (a.k === 'save') { holder = Pend.parry ? null : gk; held = !Pend.parry; if (gk) tie(gk, GF, tau) }
        else { holder = null; dead = { away: true, keeper: a.re === 'keeper' }; outRest = { t: sg.t0 + OUT_STOP * ht, at: roll, outT: sg.t0 }; if (gk) tie(gk, { x: lerp(CX, PendT.x, .35), y: oppGoalY(a.s) + inside * 1.6 }, tau) }
      }
      let goalAt = null;
      if (a.k === 'goal' || a.k === 'own-goal') {
        // the scorer (none on an own goal, which the engine gives no clone) and the clone who made it, with the minute; the author of an own goal
        const by = a.k === 'goal' ? a.sh || a.a : null, mn = minLbl(m.rows[ri]);
        goalAt = tau; T.goals.push({ tau, g: a.g, side: a.s, by: by ? K(by) : null, og: a.og ? K(a.og) : null, min: mn, pen: a.how === 'penalty' });
        if (by) { mark(by, 'goal', mn, tau); if (a.x && !same(a.x, by)) mark(a.x, 'assist', mn, tau) }
        push({ type: 'goal', t0: tau, t1: tau + HOLD.goal, from: ball, to: C, act: a, ri, n, poss: a.ts, hold: true, Pend }); tau += HOLD.goal; ball = C; holder = null; dead = null; kickoff = true; koGoal = true; plan.clear(); // as at a half's kick-off
        if (goalT === null) goalT = goalAt;
      }
      if (a.st) T.stats.push({ tau: goalAt !== null ? goalAt : statT, st: a.st });
      if (n === r.fa && toldT === null) toldT = goalAt !== null ? goalAt : animC ? contestStart : travelStart; // a told duel is read while it happens
      for (const e of evs) if (e.k === 'red' || e.k === 'second-yellow') { const f = F(e.a); if (f) { f.exitStart = tau; f.exitEnd = tau + 4.5 } } // sent off: he leaves at the end of the action, and nobody replaces him
      if (T.holds[ri] === undefined && own && own.how === 'sending-off' && evs.some((e) => cause(e, ['red', 'second-yellow']))) T.holds[ri] = tau;
      for (const e of evs) { if (e.k === 'called' && e.b) T.calls.push({ s: e.s, b: e.b, on: e.on || null, t0: tau, end: Infinity }); else callEnd(e, tau) } // the board goes up at a call after an action, and comes down at the stoppage that makes the change
      const injN = r.ev.find((e) => e.k === 'injury' && e.n === n), subsN = r.ev.filter((e) => SUBK.has(e.k) && e.n === n).map(subEv);
      if (injN || subsN.length) { const r1 = m.rows[ri + 1], t = stopSeg(injN, subsN, ri, [r.acts[n + 1] || (r1 && r1.acts[n + 1 - r.acts.length]), r.acts[n + 2] || (r1 && r1.acts[n + 2 - r.acts.length])]); if (evT === null) evT = t }
      if (T.holds[ri] === undefined && own && own.how === 'injury' && evs.some((e) => cause(e, ['injury']))) T.holds[ri] = tau;
      const ad = evs.find((e) => e.k === 'added-time'); if (ad && ad.min > 0) T.boards.push({ tau, min: ad.min, end: Infinity }); // the board goes up
      if (roundDrib) { const gkF = F(a.gk); if (gkF) (gkF.lies || (gkF.lies = [])).push([roundDrib.t0 + DRIB_DUR * .25, tau, 0]) }
      if (a.oo) {
        const osegs = T.segs.filter((sg) => sg.act === a);
        if (osegs.length) { const ts = osegs.find((sg) => sg.type === 'shot' || sg.type === 'drib') || osegs[osegs.length - 1]; OO.set(a, { tBase: osegs[0].t0, tTarget: ts.t0 }) }
      }
    });
    for (const e of r.ev.map(subEv)) if ((CARDS.has(e.k) || e.k === 'injury' || SUBK.has(e.k)) && !marked.has(e)) { // an event the pitch shows no segment for is marked at the end of the minute's actions
      const mn = minLbl(r); if (SUBK.has(e.k)) { const c = changeOf(e); if (c.off) gone.add(K(c.off)); mark(c.off, 'off', mn, tau, e); mark(c.on, 'on', mn, tau) } else mark(e.a, e.k, mn, tau, e);
    }
    // a half's first minute (1', 46', 91', 106'): the sentence that opens it (r.ko, from the sample page's build) is shown at the whistle as a
    // line of its own, the rest of the minute's line when its action happens, as every other line; with nothing told, at the start of the
    // minute's first action
    if (r.ko) T.lines.push({ tau: T.mstart[ri], ri, pi: -2 });
    // a minute that stops for a sending-off of the user's tells its line when the red card is shown at the latest, so the log tells
    // it while the stop's sheet is open, whatever later action of the minute the line also tells (the page holds at the end of the card's action)
    const red = own && own.how === 'sending-off' ? r.ev.find((e) => cause(e, ['red', 'second-yellow'])) : null;
    const redS = red ? T.segs.find((x) => x.ri === ri && x.type === 'card' && x.card === red) || T.segs.find((x) => x.ri === ri && x.n === red.n) : null;
    if (lineText({ ri, pi: -1 }, r)) { let t = goalT !== null ? goalT : reveal !== null ? reveal : toldT !== null ? toldT : evT !== null ? evT : T.mstart[ri]; if (r.ko && t <= T.mstart[ri] + 1e-6) { const s0 = T.segs.find((x) => x.ri === ri && x.n !== undefined && x.type !== 'kick'); t = s0 ? Math.max(s0.t0, T.mstart[ri] + .1) : T.mstart[ri] + .1 } if (redS && t > redS.t0) t = redS.t0; T.lines.push({ tau: t, ri, pi: -1 }) }
    const htStop = r.ev.some((e) => e.k === 'stop' && e.how === 'half-time');
    r.post.forEach((p, pi) => {
      const last = ri === m.rows.length - 1 && pi === r.post.length - 1 && (!HOSTED || HOST.end), dur = last ? HOLD.end : HOLD.half; // hosted, the match's end is the host's word
      const rest = restOf(tau), outT = rest ? outRest.outT : null; outRest = null; // a ball out of play just before the whistle stays beyond the line until it has rested OUT_HOLD s
      push({ type: 'post', t0: tau, t1: tau + dur, from: ball, to: last ? ball : C, ri, pi, last, poss, hold: true, htStop: htStop && pi > 0 && pi === r.post.length - 1, rest, outT });
      T.lines.push({ tau, ri, pi }); tau += dur; if (!last) { ball = C; holder = null; dead = null; held = false }
      for (const b of T.boards) if (b.end === Infinity) b.end = tau; // the board's added time is shown until the half ends
    });
    if (own && T.holds[ri] === undefined) T.holds[ri] = tau; // half-time, before extra time: the interval's whistle, at the end of the minute
  };
  let built = 0;
  T.grow = () => { // the clones who came on and the minutes not built yet; then the passes over the whole match
    m.apps.forEach((list, s) => list.forEach((ap, k) => { const f = T.byKey.get(s * 100 + k); if (f) f.ap = ap; else addFig(ap, s, k) }));
    // hosted, a minute is built once the next one is known, since a minute's last action looks ahead to the next one's first;
    // the last minute is built at once when the match has ended or the engine holds for a stop
    const upTo = m.rows.length - (HOSTED && !HOST.end && !HOST.hold ? 1 : 0);
    building = true;
    try { for (; built < upTo; built++) addRow(m.rows[built], built) } finally { building = false }
    T.built = built; T.shape = null;
    ends();
  };
  const ends = () => {
  ZOUT = [];
  T.runs.sort((p, q) => p.t - q.t);
  for (let i = 0; i < T.segs.length; i++) { // the offside line stays up while the flag is raised and until the taker of the free kick is at the ball
    const fl = T.segs[i]; if (fl.type !== 'flag' || !fl.ol) continue;
    for (let j = i + 1; j < Math.min(T.segs.length, i + 6); j++) { const rs = T.segs[j]; if (rs.type === 'restart') { fl.ol.t1 = Math.max(fl.ol.t1, rs.t0 + Math.max(rs.arr, rs.gone) + .1); break } }
  }
  T.total = tau;
  T.refs ??= ['ref', 'top', 'bot'].map((role) => ({ role, x: CX, y: CY, tx: CX, ty: CY, vx: 0, vy: 0, st: .8, ms: 8, speed: 0, phase: 0, gait: 0, face: 1, stride: 0 }));
  T.lines.sort((x, y) => x.tau - y.tau);
  // Kick-offs: every segment between a goal or a half and the next kick-off contest knows which side kicks off and which clone has the ball
  let ko = null;
  for (let i = T.segs.length - 1; i >= 0; i--) {
    const sg = T.segs[i];
    if (sg.type === 'contest') { if (sg.kickoff) { sg.played = sg.tk ? sg.tk / (sg.t1 - sg.t0) : hyp(sg.P0, C) < .01 ? 1 : .4; ko = { s: sg.act.s, sd: sg.tk && sg.P0.x < CX ? -1 : 1, a: sg.tk ? sg.koB : sg.act.k === 'distribute' ? null : sg.ca || sg.act.a, b: sg.tk ? sg.ca || sg.act.a : sg.koB, at: sg.t0 + Math.min(1, sg.played) * (sg.t1 - sg.t0) }; sg.ko = ko } else ko = null }
    else if (!['travel', 'pass', 'shot', 'woodwork', 'block', 'save', 'out', 'drib', 'restart', 'foul', 'card', 'flag', 'cross'].includes(sg.type)) sg.ko = ko;
  }
  };
  try { T.grow(); } finally { buildingT = null; }
  return T;
}
const DUEL_T = { tackle: [.55, .7], slide: [.5, .65], contest: [.65, .8] }; // when, in the duel, the ball changes feet
// A hold longer than HOLD_MIN seconds: the carrier takes the ball out from where he will play it and back, once per 2.4 s of hold, each time a little
// to one side of the way to the middle of the zone, and stops it there before he turns
const HOLD_MIN = .9;
function holdPath(s, z, P0, h0, h1, k, aim = null) { // out and back from P0, towards the middle of the zone (or towards aim, with no zone)
  const r = aim ? null : zoneRect(s, z), dur = h1 - h0, n = Math.max(1, Math.round(dur / 2.4)), L = clamp(1.2 + (dur / n - HOLD_MIN) * 1.6, 1.2, 5);
  let ux = (aim ? aim.x : r.x + r.w / 2) - P0.x, uy = (aim ? aim.y : r.y + r.h / 2) - P0.y, d = Math.hypot(ux, uy); if (d < 2) { ux = Math.cos(k * 6.283); uy = Math.sin(k * 6.283); d = 1 }
  ux /= d; uy /= d; const pts = [], sd = k < .5 ? 1 : -1;
  for (let i = 0; i < n; i++) { const an = (i % 2 ? -1 : 1) * sd * .6, c = Math.cos(an), sn = Math.sin(an), q = { x: P0.x + (ux * c - uy * sn) * L, y: P0.y + (ux * sn + uy * c) * L }; pts.push(aim ? clampField(q) : intoZone(s, z, q, .8)) }
  return { h0, h1, n, pts };
}
const holdOn = (seg, el) => !!seg.hc && el >= seg.hc.h0 && el <= seg.hc.h1;
function holdAtP(hc, c, el) { const v = clamp((el - hc.h0) / Math.max(1e-6, hc.h1 - hc.h0), 0, 1) * hc.n, i = Math.min(hc.n - 1, Math.floor(v)), f = v - i, e = Math.pow(Math.sin(Math.PI * f), 2); return lp(c, hc.pts[i], e) }
const holdAt = (seg, el) => holdAtP(seg.hc, seg.to, el);
const LUNGE = [.38, .8], LUNGE_R = 2; // a standing tackle: when in the duel the leg is out, and how far from his body the foot meets the ball, across the screen
// a told duel starts once the ball has reached the carrier (tp) and the defender is at his starting spot (lead): duelStart is that fraction of the contest
const duelStart = (seg) => Math.max((seg.tk || 0) + (seg.tp || 0), seg.lead || 0) / Math.max(1e-6, seg.t1 - seg.t0), duelPhase = (seg, u) => { const ua = duelStart(seg); return ua ? clamp((u - ua) / (1 - ua), 0, 1) : u };
// the latest segment of a type that started at most win seconds ago (or is still running)
function recentSeg(type, win) { const i = segIndex(tau); for (let j = i; j >= 0 && j > i - 10; j--) { const s = T.segs[j]; if (tau - s.t0 > win + 6) break; if (s.type === type && tau >= s.t0 && tau < Math.max(s.t1, s.t0 + win)) return s } return null }
// a dribble: the ball's path in the frame of the carrier (k forward, l to the side he goes past), and when it reaches each point
const DRIB_DUR = .9, DRIB_U = [.15, .4, .55], DRIB_LEAN = .32;
const LAY_A = .7, LAY_D = 1.75, LAY_DUR = .55; // a forward holding the ball up to lay it off backwards stands LAY_A goal-side of it, his back to goal, and his marker LAY_D goal-side of it, LAY_DUR s
const layAt = (S, L, fw) => ({ A: { x: S.x, y: S.y + fw * LAY_A }, D: { x: S.x + L * .3, y: S.y + fw * LAY_D } }); // the lay shield's forward and marker
const dribPts = (sg) => { const P = (k, l) => ({ x: sg.from.x + sg.lat * l, y: sg.from.y + sg.fw * k }); return [P(.6, 0), P(.9, -.6), P(1.7, 1.6)] };
const ROUND_ROOM = 8; // the least room, in units, between the goal line and where a forward starts to go round the keeper: the keeper 2 m ahead of him, then the 3.2 past the keeper, on the pitch
const dribEnd = (S, L, fw) => clampField({ x: S.x + L * 2.4, y: S.y + fw * 5 });
// the least ground a take-on gains along the pitch, past the clone who stood 1.2 goal-side of the carrier; the furthest towards the goal fw attacks
// that a point of zone z (in the frame of side s) stands, as intoZone keeps it
const DRIB_GAIN = 3;
function zoneFront(s, z, fw) { const r = zoneRect(s, z), y0 = Math.max(r.y, 2.5), y1 = Math.min(r.y + r.h, H - 2.5), iy = Math.min(ZIN, (y1 - y0) / 2); return fw > 0 ? y1 - iy : y0 + iy }
const dribSide = (S, L) => (S.x < 12 ? 1 : S.x > W - 12 ? -1 : L >= 0 ? 1 : -1); // he goes past on the side away from the touchline
const LOSTK = new Set(['tackle', 'slide', 'interception', 'contest']), pickDuel = (h) => (h < .5 ? 'tackle' : h < .7 ? 'interception' : 'contest');
// a ball lost in open play is drawn by its cause in the export (WM-209): a duel lost on the ball as a tackle, a sliding tackle or a challenge (the told
// line's kind when it names one of them); a pass along the ground cut out in the lane (interception) or read short of the team-mate it is meant for
// (anticipate); a pass the team-mate loses as it reaches him (passDuel); a high ball or a cross headed down where it comes down; a header lost in the air; a
// heavy touch off the clone in control (touch). A clearance is drawn on the move after the contest. With no cause, as the told line says
const DUELK = new Set(['tackle', 'slide', 'contest']), AIRK = new Set(['high', 'cross', 'header']);
const KICK_MS = 58; // the fastest a pass cut out, read or lost as it arrives flies, in metres a second: the hardest kick on record (check-ball.mjs)
const LOSS_T = { interception: [.18, .62], anticipate: [.18, .6], passDuel: [.18, .8], high: [.15, .7], cross: [.15, .7], header: [.2, .7], touch: [.3, .52] }; // when, in the duel, the clone in control plays the ball, and when it reaches where he loses it
const LOSS_MIN = { passDuel: 1, high: 1.4, cross: 1.4, header: 1.1 }; // the shortest duel, in seconds, for the ball to fly no faster than a pass
const LOSS_WON = { interception: .6, anticipate: .58, contest: .78, passDuel: .72, high: .68, cross: .68, header: .5, touch: .5 }; // when the ring goes to the clone who wins it
const causeAnim = (cause, told, h) => (cause === 'duel' ? (DUELK.has(told) ? told : h < .6 ? 'tackle' : 'contest') : cause === 'ground' ? (told === 'interception' || h < .5 ? 'interception' : 'anticipate') : LOSS_T[cause] ? cause : cause ? null : LOSTK.has(told) ? told : pickDuel(h));
const CARD_SHOW = 1.4, RED_SHOW = 2.4, CALL_SHOW = 1; // seconds the card, the red card's banner, and the word for a foul or an offside stay up
function segIndex(tau) { const s = (buildingT || T).segs; let lo = 0, hi = s.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid].t0 <= tau) lo = mid; else hi = mid - 1 } return lo }
// a ball along the ground slows to 75% of the speed it was struck at by the time it arrives (roll); a lofted ball that comes down to the ground bounces
// once, to 35% of its height, at 63% of its flight (arcH); a curling ball bows to one side by sg.bow × its length at the middle (bowed); a ball run with is
// touched ahead every 0.45 s and rolls up to 0.5 units in front of where the carrier is glued, back at his foot at the next touch (touched)
const roll = (u) => (u - .125 * u * u) / .875, BOUNCE_U = .63, BOUNCE_H = .35, TOUCH_T = .45;
const easeTrap = (u) => { const r = .25, v = 1 / (1 - r); return u < r ? v * u * u / (2 * r) : u > 1 - r ? 1 - v * (1 - u) * (1 - u) / (2 * r) : v * (u - r / 2) }; // a run with the ball: up to speed in its first quarter, down in its last
const arcH = (loft, h0, endH, u) => { if (loft < 1.5 || h0 || endH) return loft * 4 * u * (1 - u) + h0 * (1 - u) + endH * u; if (u < BOUNCE_U) { const v = u / BOUNCE_U; return loft * 4 * v * (1 - v) } const v = (u - BOUNCE_U) / (1 - BOUNCE_U); return BOUNCE_H * loft * 4 * v * (1 - v) };
const bowed = (p, from, to, e, bow) => { if (!bow) return p; const k = bow * 4 * e * (1 - e); return { x: p.x + (to.y - from.y) * k, y: p.y - (to.x - from.x) * k } }; // to the left of its path for a positive bow; e: how far along its path it is, so the bow never turns it more than its own speed allows
function touched(p, from, to, el, len) { // the ball a carrier runs with: ahead of p (where his feet are) along his run, between his touches
  const d = Math.hypot(to.x - from.x, to.y - from.y); if (d < 1 || len < 2 * TOUCH_T) return p;
  const n = Math.max(1, Math.round(len / TOUCH_T)), ph = (el / len * n) % 1, e = clamp(Math.min(el, len - el) / .2, 0, 1), D = clamp(.04 * d / len, .3, .45); // the faster he runs, the further it goes; with his feet 0.85 behind, never more than 1.3 units (1.45 m) from him
  const k = D * 6.75 * ph * (1 - ph) * (1 - ph) * e / d; // out fast from the touch, furthest a third of the way to the next one, back at his foot for it
  return { x: p.x + (to.x - from.x) * k, y: p.y + (to.y - from.y) * k };
}
// The ball, as a function of the segment and the fraction u of it. `gone`: a dead ball off the pitch, on its way to the restart spot, where it appears
function ballAt(seg, u) {
  let p, h = 0, gone = false, base = null;
  const len = seg.t1 - seg.t0, el = u * len; // the carrier working the ball on the spot, w seconds into it, back on the spot when he plays it
  // after a ball along the ground to his feet, his first touch lets it run on 0.4 units the way it came and brings it back in 0.45 s, or less far
  // and sooner when he plays it on before then, so it is back at his foot when he does
  const wig = (q, w, end = len, ft = seg.ft) => { const T = ft ? Math.min(.45, end - el + w) : 0, e = clamp(Math.min(w - T, end - el) / .15, 0, 1), b = ft && T > .05 && w >= 0 && w < T ? .4 * T / .45 * Math.sin(Math.PI * w / T) : 0; return { x: q.x + Math.sin(w * 7) * .22 * e + (ft ? ft.x * b : 0), y: q.y + Math.sin(w * 5) * .18 * e + (ft ? ft.y * b : 0) } };
  const mateBall = () => (seg.carryFrom && el < seg.tc ? lp(seg.carryFrom, seg.from, easeIO(el / seg.tc)) : seg.mc && el >= seg.mc.h0 && el <= seg.mc.h1 ? holdAtP(seg.mc, seg.from, el) : wig(seg.from, el - (seg.tc || 0), seg.tk, null)); // before a late pass: the team-mate runs with the ball towards the zone, keeps it moving out and back, and plays it from where he started the last touch
  if (seg.type === 'restart') { // at rest beyond the line, then off the pitch until the taker reaches the spot (unless it is already there), held there, then put in play: thrown, or kicked
    const kAt = seg.gone + seg.setup;
    const k = seg.pk;
    if (el < seg.rest) p = seg.restAt;
    else if (k && el < seg.gone) { // picked up where it rests, carried to the spot, then over his head or down on the spot
      if (el < k.t + PICK_T / 2) p = seg.restAt;
      else if (el < k.t + PICK_T) { p = seg.restAt; h = CARRY_H * sm01((el - k.t - PICK_T / 2) / (PICK_T / 2)) }
      else if (el < k.c) { p = lp(seg.restAt, seg.spot, easeIO((el - k.t - PICK_T) / Math.max(.01, k.c - k.t - PICK_T))); h = seg.kind === 'throw-in' ? lerp(CARRY_H, THROW_H, sm01(clamp((el - Math.max(k.t + PICK_T, k.c - RAISE_T)) / RAISE_T, 0, 1))) : CARRY_H }
      else { const v = sm01(clamp((el - k.c) / Math.max(.01, seg.gone - k.c), 0, 1)); p = seg.spot; h = seg.kind === 'throw-in' ? lerp(CARRY_H, THROW_H, v) : CARRY_H * (1 - v) }
    }
    else if (el < seg.gone) { p = seg.spot; gone = true }
    else if (!seg.dlv || el < kAt) { p = seg.spot; h = seg.kind === 'throw-in' ? THROW_H : seg.pl && el >= seg.pl.t && el < seg.pl.t + PLACE_T ? PLACE_H * Math.sin(Math.PI * (el - seg.pl.t) / PLACE_T) : 0 }
    else { const v = clamp((el - kAt) / seg.dlv.dur, 0, 1), dl = seg.dlv, gr = dl.loft < 1.5 && !dl.h0; p = lp(seg.spot, dl.to, gr ? roll(v) : easeSoft(v)); p = bowed(p, seg.spot, dl.to, gr ? roll(v) : easeSoft(v), dl.bow); h = arcH(dl.loft, dl.h0 || 0, 0, v) }
  }
  else if (seg.type === 'contest' && seg.deadK) { p = seg.to; h = seg.deadK === 'throw-in' ? THROW_H : 0 } // a dead ball: still on its spot, or over the thrower's head
  else if (seg.type === 'contest' && seg.rest && el < seg.rest) p = seg.restAt; // still at rest beyond the line
  else if (seg.type === 'contest' && seg.gone && el < seg.gone) { p = seg.to; gone = true } // gathered by the keeper: the ball appears in his hands
  else if (seg.type === 'contest' && seg.gone && !seg.held && !seg.tp && !seg.tk && !seg.anim && el < (seg.hc ? seg.hc.h0 : len)) p = seg.to; // a ball put down where play goes on lies still until the clone who runs onto it is there, as a loose one
  else if (seg.type === 'contest' && seg.tk && !seg.kickoff && el < seg.tk) p = mateBall(); // the team-mate keeps the ball moving until the clone it goes to can be there
  else if (seg.type === 'contest' && seg.kickoff && !seg.anim) { if (seg.tk) { const v = clamp((el - seg.tk) / seg.tp, 0, 1); p = v < 1 ? lp(seg.from, seg.to, easeSoft(v)) : holdOn(seg, el) ? holdAt(seg, el) : wig(seg.to, el - seg.tk - seg.tp) } else p = seg.to } // kicked off forward: the ball leaves the spot at the kick
  else if (seg.type === 'contest' && seg.anim) { // the told duel: the ball reaches the carrier, then changes feet, is knocked away or is cut out
    const w = duelPhase(seg, u), tk = seg.tk || 0; // tk: after a kick-off, when the partner kicks it
    if (el < tk) p = seg.from;
    else if (seg.tp && el < tk + seg.tp) { const v = (el - tk) / seg.tp; p = lp(seg.from, seg.to, (seg.loft || 0) < 1.5 ? roll(v) : easeSoft(v)); h = seg.loft * 4 * v * (1 - v) }
    else if (u < duelStart(seg)) p = holdOn(seg, el) ? holdAt(seg, el) : wig(seg.to, el - tk - (seg.tp || 0)); // he keeps it while the defender comes
    else if (seg.anim === 'interception' || seg.anim === 'anticipate') { const [a0, a1] = LOSS_T[seg.anim], v = clamp((w - a0) / (a1 - a0), 0, 1); p = lp(seg.P0, seg.W, v); h = (seg.anim === 'interception' ? .5 : .2) * 4 * v * (1 - v) }
    else if (seg.anim === 'passDuel') { const [a0, a1] = LOSS_T.passDuel, m1 = .45, m2 = .68; if (w < m1) p = lp(seg.P0, seg.Rp, roll(clamp((w - a0) / (m1 - a0), 0, 1))); else if (w < m2) p = { x: seg.Rp.x + Math.sin(w * 30) * .2, y: seg.Rp.y }; else p = lp(seg.Rp, seg.W, easeOut(clamp((w - m2) / (a1 - m2), 0, 1))) } // to the team-mate, fought for at his feet, away to the clone who wins it
    else if (seg.anim === 'high' || seg.anim === 'cross') { const [a0, a1] = LOSS_T[seg.anim], a2 = a1 + .14; if (w < a1) { const v = clamp((w - a0) / (a1 - a0), 0, 1); p = lp(seg.P0, seg.Hp, easeSoft(v)); h = arcH(seg.lh, 0, HEAD_H, v) } else { const v = clamp((w - a1) / (a2 - a1), 0, 1); p = lp(seg.Hp, seg.W, easeOut(v)); h = HEAD_H * (1 - v) * (1 - v) } } // in the air, headed down where it comes down
    else if (seg.anim === 'header') { const [a0, a1] = LOSS_T.header, am = .4; if (w < am) { const v = clamp((w - a0) / (am - a0), 0, 1); p = lp(seg.P0, seg.Hp, v); h = HEAD_H * Math.sin(Math.PI / 2 * v) } else { const v = clamp((w - am) / (a1 - am), 0, 1); p = lp(seg.Hp, seg.W, easeOut(v)); h = HEAD_H * (1 - v) * (1 - v) } } // up off his feet to head height, headed down by the clone who wins it
    else if (seg.anim === 'touch') { const [a0, a1] = LOSS_T.touch, v = clamp((w - a0) / (a1 - a0), 0, 1); p = lp(seg.P0, seg.W, easeOut(v)); h = .35 * 4 * v * (1 - v) } // off his foot, a little bounce, to the clone who wins it
    else { const [a0, a1] = DUEL_T[seg.anim], v = clamp((w - a0) / (a1 - a0), 0, 1); p = lp(seg.P0, seg.W, easeOut(v)); if (seg.anim === 'contest' && v === 0) p = { x: p.x + Math.sin(w * 30) * .2, y: p.y } }
  }
  else if (seg.type === 'contest' && seg.loose && el < (seg.hc ? seg.hc.h0 : len)) p = seg.to; // a loose ball, parried or off the woodwork (WM-197), lies still until the clone who runs onto it is there
  else if (seg.type === 'contest' && seg.tp && el < (seg.tk || 0) + seg.tp) { const v = (el - (seg.tk || 0)) / seg.tp; p = lp(seg.from, seg.to, (seg.loft || 0) < 1.5 ? roll(v) : easeSoft(v)); h = seg.loft * 4 * v * (1 - v) } // played across to the carrier
  else if (seg.type === 'contest') {
    p = holdOn(seg, el) ? holdAt(seg, el) : seg.act.k === 'distribute' ? seg.to : wig(seg.to, el - (seg.tp || 0));
    if (seg.held) { const e = el - (seg.t1 - seg.t0); h = seg.dist === 'hurl' ? lerp(.9, DIST_H.hurl, clamp((e + .45) / .45, 0, 1)) : seg.dist === 'punt' ? (e < -.3 ? lerp(.9, 2.4, clamp(el / .3, 0, 1)) : lerp(2.4, DIST_H.punt, clamp((e + .3) / .3, 0, 1))) : seg.dist === 'roll' ? lerp(.9, DIST_H.roll, clamp((e + .45) / .45, 0, 1)) : .9 * (1 - clamp(el / .2, 0, 1)) } // the keeper puts down the ball he holds; or keeps it in his hands to roll it, throw it or kick it from them
  }
  else if (seg.type === 'drib' && seg.anim === 'dribble') { // a touch at him, the feint the wrong way, the cut the other way, then the burst past him
    const [K0, K1, K2] = dribPts(seg);
    p = u < DRIB_U[0] ? lp(seg.from, K0, u / DRIB_U[0]) : u < DRIB_U[1] ? lp(K0, K1, easeIO((u - DRIB_U[0]) / (DRIB_U[1] - DRIB_U[0]))) : u < DRIB_U[2] ? lp(K1, K2, easeOut((u - DRIB_U[1]) / (DRIB_U[2] - DRIB_U[1]))) : lp(K2, seg.to, easeSoft((u - DRIB_U[2]) / (1 - DRIB_U[2])));
  }
  else if (seg.type === 'drib') p = wig(seg.from, el); // held off: the ball stays at his feet
  else if (seg.type === 'travel' && seg.via && seg.vl) { // a long goal kick the other side wins: in the air to where he meets it, held up there, then run with or played on
    const vt = seg.vt, vh = seg.vh || 0, rl = Math.max(1e-6, len - vt - vh);
    if (el < vt) { const v = el / vt; p = lp(seg.from, seg.via, easeSoft(v)); h = arcH(seg.vl, 0, 0, v) }
    else if (el < vt + vh) p = seg.hc ? holdAtP(seg.hc, seg.via, el) : seg.via;
    else { const v = clamp((el - vt - vh) / rl, 0, 1); p = lp(seg.via, seg.to, seg.carry ? easeTrap(v) : (seg.loft || 0) < 1.5 ? roll(v) : easeSoft(v)); if (seg.carry) { base = p; p = touched(p, seg.via, seg.to, el - vt - vh, rl) } h = seg.carry ? 0 : arcH(seg.loft || 0, 0, 0, v) }
  }
  else if (seg.type === 'travel' && seg.via) { // knocked to the feet of the clone who wins it, who plays it on or runs with it
    const cut = (seg.vt || .3) / (seg.t1 - seg.t0);
    if (u < cut) { const v = u / cut; p = lp(seg.from, seg.via, seg.vu ? v : easeOut(v)); h = seg.vu ? seg.viaH * Math.sin(Math.PI / 2 * v) : seg.viaH ? arcH(seg.vlo || 0, seg.h0 || 0, seg.viaH, v) : (seg.h0 || 0) * (1 - v) } else { const v = (u - cut) / (1 - cut); p = lp(seg.via, seg.to, seg.carry ? easeTrap(v) : (seg.loft || 0) < 1.5 ? roll(v) : easeSoft(v)); if (seg.carry) { base = p; p = touched(p, seg.via, seg.to, (v) * (len - (seg.vt || .3)), len - (seg.vt || .3)) } h = seg.carry ? (seg.viaH || 0) * Math.pow(1 - clamp(v / .3, 0, 1), 2) : arcH(seg.loft || 0, seg.viaH || 0, 0, v) } // vu: up off his feet to his head, then headed on from there
  } else if (seg.type === 'travel' && seg.carry) { base = lp(seg.from, seg.to, easeTrap(u)); p = touched(base, seg.from, seg.to, el, len); h = (seg.h0 || 0) * Math.pow(1 - clamp(u / .3, 0, 1), 2) } // run with the ball (headed down first after a clearance)
  else if (seg.type === 'travel' || seg.type === 'pass' || seg.type === 'cross') { const gr = (seg.loft || 0) < 1.5 && !seg.h0 && !seg.endH, e = gr ? roll(u) : easeSoft(u); p = bowed(lp(seg.from, seg.to, e), seg.from, seg.to, e, seg.bow); h = arcH(seg.loft || 0, seg.h0 || 0, seg.endH || 0, u) }
  else if (seg.type === 'shot') { p = bowed(lp(seg.from, seg.to, 1 - Math.pow(1 - u, 1.6)), seg.from, seg.to, 1 - Math.pow(1 - u, 1.6), seg.bow); h = seg.loft * 4 * u * (1 - u) + (seg.endH || 0) * u + (seg.h0 || 0) * (1 - u) }
  else if (seg.type === 'woodwork') { p = lp(seg.from, seg.to, seg.back ? easeSoft(u) : u); h = (seg.bar ? seg.h0 * (1 - u) + seg.loft * 4 * u * (1 - u) : seg.h0 * (1 - u) * (1 - u)) + (seg.endH || 0) * u } // off the bar up and over, off the post down and wide, beyond the line; or back into play, slowing as it comes down (WM-197)
  else if (seg.type === 'block') { p = lp(seg.from, seg.to, easeOut(u)); h = seg.h0 * (1 - u) * (1 - u) + .8 * 4 * u * (1 - u) * (1 - u) } // off the wall, down and away
  else if (seg.type === 'save' && seg.parry) { const v = clamp(u / .45, 0, 1); p = lp(seg.from, seg.to, easeOut(v)); h = HAND_H * (1 - v) + 1.4 * 4 * v * (1 - v) } // off the hands and away
  else if (seg.type === 'save') { const v = easeIO(clamp((u - .55) / .45, 0, 1)); p = lp(seg.from, seg.to, v); h = lerp(seg.Pend && seg.Pend.ck ? CATCH_AT[seg.Pend.ck].h : HAND_H, .9, v) } // held in the hands, and gathered in as he gets up
  else if (seg.type === 'out') p = lp(seg.from, seg.to, easeOut(clamp(u / OUT_STOP, 0, 1))); // rolls on a little beyond the line and stops
  else if (seg.type === 'goal') { if (u < .45) p = seg.from; else { p = seg.to; gone = u < .6 } } // in the net, then on the centre spot
  else if (seg.type === 'post' && !seg.last) { if (u < .12 || el < seg.rest) p = seg.from; else { p = seg.to; gone = u < .45 } } // a ball out of play stays where it rests until it has rested OUT_HOLD s
  else if (seg.type === 'kick') p = seg.to;
  else p = seg.from;
  return base ? { x: p.x, y: p.y, h, gone, bx: base.x, by: base.y } : { x: p.x, y: p.y, h, gone }; // bx, by: where the carrier is glued, behind the ball he touches ahead
}

