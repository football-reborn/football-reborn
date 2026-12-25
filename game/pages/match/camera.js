// ── camera: frames the clones that matter now and eases towards that framing ──
function camPoints(seg, u) {
  const P = [], add = (x, y, f) => P.push({ x, y, f });
  const addF = (f) => { if (f && f.vis && f.alpha > .4) add(f.x, f.y, true) };
  const mates = (f, n) => { if (!f) return; T.figs.filter((g) => g.vis && g !== f && g.s === f.s && g.alpha > .5).sort((a, b) => hyp(a, f) - hyp(b, f)).slice(0, n).forEach(addF) };
  const box = (x, y, r) => { add(x - r, y - r); add(x + r, y + r); add(x - r, y + r); add(x + r, y - r) };
  const posts = (s) => { const gy = oppGoalY(s); add(CX - GW / 2, gy); add(CX + GW / 2, gy, true) };
  add(B.x, B.y, false);
  const box18 = (sp) => sp && (sp.kind === 'corner' || sp.kind === 'penalty' || sp.kind === 'cross'); // a set piece into the area frames the goal
  if (seg.type === 'restart') { add(seg.spot.x, seg.spot.y); addF(fig(seg.by)); if (seg.dlv) { add(seg.dlv.to.x, seg.dlv.to.y); addF(fig(seg.dlv.recv)) } if (box18(seg.setp)) posts(seg.act.s) }
  else if (seg.type === 'contest' && seg.deadK) { addF(fig(seg.act.a)); if (box18(seg.setp)) posts(seg.act.s); else mates(fig(seg.act.a), 2) }
  else if (seg.type === 'foul' || seg.type === 'card') { box(seg.from.x, seg.from.y, 6); addF(fig(seg.fe.a)); addF(fig(seg.fe.b)) }
  else if (seg.type === 'flag') { box(seg.from.x, seg.from.y, 7); addF(fig(seg.off)); const ol = offCap.get(seg); if (ol) add(seg.from.x, ol.y); const as = T.refs[seg.side === 0 ? 1 : 2]; if (as && Math.abs(as.x - seg.at.x) <= 24) add(as.x, as.y, true) } // the clone caught offside, the line beside him, and the assistant's flag when it fits the frame
  else if (seg.type === 'cross') { add(seg.to.x, seg.to.y); addF(fig(seg.recv)); posts(seg.act.s) }
  else if (seg.type === 'contest') { const a = fig(seg.ca || seg.act.a); addF(a); addF(fig(seg.act.b)); if (seg.anim) { addF(fig(seg.D)); add(seg.W.x, seg.W.y); if (seg.Rp) add(seg.Rp.x, seg.Rp.y) } else mates(a, 3) } // a told duel is framed close
  else if (seg.type === 'drib') { addF(fig(seg.A)); addF(fig(seg.D)); add(seg.to.x, seg.to.y) }
  else if (seg.type === 'travel') { const rv = seg.recv ? fig(seg.recv) : seg.carry ? fig(seg.carry) : null; add(seg.to.x, seg.to.y); addF(rv); if (seg.offPass) { const ol = offLine(); if (ol) add(seg.to.x, ol.y); if (u < .25) addF(fig(seg.ca)) } else { if (seg.pre) add(seg.pre.at.x, seg.pre.at.y, true); else mates(rv, 2); addF(fig(seg.act.a)) } } // a ball played offside: the camera goes with it to the clone caught and the line
  else if (seg.type === 'pass' || seg.type === 'shot') { if (seg.type === 'pass' || u < .35) addF(fig(seg.act.sh)); addF(keeperOf(1 - seg.act.s, tau)); posts(seg.act.s); if (seg.type === 'shot') add(seg.to.x, seg.to.y) }
  else if (seg.type === 'save' || seg.type === 'out' || seg.type === 'woodwork' || seg.type === 'block') { addF(keeperOf(1 - seg.act.s, tau)); posts(seg.act.s); add(seg.to.x, seg.to.y) } // on a long shot the camera goes with the ball to the goal
  else if (seg.type === 'goal') { if (u < .45) { const sc = fig(seg.act.sh); addF(sc); mates(sc, 2); posts(seg.act.s) } else box(CX, CY, 11) }
  else if (seg.type === 'stop') { const f = seg.inj ? fig(seg.inj.a) : fig(seg.subs[0] && seg.subs[0].b); if (f) { box(f.x, f.y, 7); for (const e of seg.subs) { const g = fig(e.a); if (g && g.vis && hyp(g, f) < 22) addF(g) } } else box(CX, CY, 13) } // the player down stays in view; a far-off substitute does not pull the camera away
  else box(CX, CY, 13);
  return P;
}
function fitCamera(P, fast) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const p of P) { const x = FLIP ? W - p.x : p.x, y = FLIP ? H - p.y : p.y, uu = x - y, vv = (x + y) / 2; u0 = Math.min(u0, uu - 1); u1 = Math.max(u1, uu + 1); v1 = Math.max(v1, vv + .8); v0 = Math.min(v0, vv - (p.f ? FIG_H + 2.4 : 1)) }
  let s = clamp(Math.min((cssW - 64) / Math.max(1, u1 - u0), (cssH - padT - padB - 50) / Math.max(1, v1 - v0)), cam.sMin, cam.sMax);
  if (fast) s = Math.max(cam.sMin * .78, s * .78); // at 4x and 8x one step further out
  const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
  return { x: vc + uc / 2, y: vc - uc / 2, s };
}
function sd1(cur, target, vel, st, maxSpeed, dt) {
  const om = 2 / st, x = om * dt, ex = 1 / (1 + x + .48 * x * x + .235 * x * x * x);
  let ch = clamp(cur - target, -maxSpeed * st, maxSpeed * st); const t2 = cur - ch, tmp = (vel + om * ch) * dt;
  vel = (vel - om * tmp) * ex; let out = t2 + (ch + tmp) * ex;
  if ((target - cur > 0) === (out > target)) { out = target; vel = 0 }
  return [out, vel];
}
function updateCamera(dtR, rate) {
  if (!cssW || !curSeg) return;
  const fast = playing && speed >= 4, P = camPoints(curSeg, curU);
  if (fast) { const e = evalAt(Math.min(T.total, tau + Math.min(.4 * rate, 1.6))), fb = ballAt(e.seg, e.u); P.push({ x: fb.x, y: fb.y, f: false }) } // lead: where the ball is about to be
  const tg = fitCamera(P, fast);
  if (camSnap || Math.abs(Math.log(tg.s / cam.ts)) > .1) cam.ts = tg.s; // ignore small zoom changes, so the view does not breathe
  cam.tx = clamp(tg.x, -4, W + 4); cam.ty = clamp(tg.y, 1 - MY, H + MY - 1);
  if (camSnap) { cam.x = cam.tx; cam.y = cam.ty; cam.s = cam.ts; cam.vx = cam.vy = cam.vl = 0; camSnap = false; return }
  const dt = dtR * (playing ? (speed >= 4 ? .6 * rate : Math.sqrt(Math.max(1, rate))) : 1), cst = .85 * Math.max(.8, PACE);
  [cam.x, cam.vx] = sd1(cam.x, cam.tx, cam.vx, cst, 70, dt);
  [cam.y, cam.vy] = sd1(cam.y, cam.ty, cam.vy, cst, 70, dt);
  let l = Math.log(cam.s); [l, cam.vl] = sd1(l, Math.log(cam.ts), cam.vl, 1.3, 1.5, dt); cam.s = Math.exp(l);
  if (playing) { // a safety net at every speed: the ball and the clone on it are never left outside the frame
    const pts = [[B.x, B.y, B.h]]; let best = null, bd = 2.5;
    if (B.h < 2) for (const f of T.figs) if (f.vis) { const d = Math.hypot(f.x - B.x, f.y - B.y); if (d < bd) { bd = d; best = f } }
    if (best) pts.push([best.x, best.y, 0], [best.x, best.y, FIG_H + .3]);
    const mx = Math.max(14, cssW * .06), my = Math.max(14, cssH * .06); let dX = 0, dY = 0;
    for (const [x, y, h] of pts) { const p = proj(x, y, h); if (p.x + dX < mx) dX = mx - p.x; else if (p.x + dX > cssW - mx) dX = cssW - mx - p.x; if (p.y + dY < my + padT) dY = my + padT - p.y; else if (p.y + dY > cssH - my - padB) dY = cssH - my - padB - p.y }
    if (dX || dY) { const a = -dX / cam.s, b = -2 * dY / cam.s; cam.x += (a + b) / 2; cam.y += (b - a) / 2 }
  }
}

