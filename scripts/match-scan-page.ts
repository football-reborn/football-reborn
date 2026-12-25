// The match scan's page side: the probe that plays a match of game/pages/match/ frame by frame and
// records each pass, each start or turn of the ball with no clone near and each chest control, and the checks of rows UI-448, UI-451,
// UI-456 and UI-476 on what it records, and the take-on probe of UI-1245. No engine import, so the game's e2e can load it (game/e2e/match-plausible.spec.ts).

// ── the page's probe: runs inside page3.html, standalone, on M[i] ────────────────────────────────────
// Every name it reads is the page's own (T, B, tau, update, fig, PE, …).
export const PROBE = String.raw`(i) => {
  const DT = 1 / 60, NEAR = 1.5, KICK_DV = 4, KICK_SLOW = 5, KICK_GAP = .15, JUMP = 3, BALL_JUMP = 1.5, FAR = 3, MARK = 2, COS30 = Math.cos(Math.PI / 6), DRIB_HAS = 2.5, DRIB_WIN = 10, MARK_D = 2.5, RET_M = 1;
  const WAIST = PE.th + PE.sh, SHOULDER = WAIST + PE.torso, BALL_C = .63; // the clone's hip and shoulders above his feet; the ball's centre above its point
  selectMatch(i); setPlaying(false);
  // a depth is a share of the pitch's length kept to 4 decimals (1 cm), so that a pass's 3 m back (UI-476) and its line are read as the page reads them;
  // at 2 decimals a step was 1.05 m, and a switch of play 2.92 m back read as 3.15 m
  const m = M[i], H2 = H / 5, rM = (v) => +v.toFixed(2), rD = (v) => +v.toFixed(4);
  const depth = (s, p) => Math.abs(p.y - ownGoalY(s)); // from the goal line side s defends
  const inBoxOf = (s, p) => Math.abs(p.x - CX) <= BOX_W && depth(s, p) <= BOX_D;
  const crossesBox = (s, a, b) => { for (let k = 0; k <= 40; k++) { const p = { x: a.x + (b.x - a.x) * k / 40, y: a.y + (b.y - a.y) * k / 40 }; if (inBoxOf(s, p)) return true } return false };
  // a ball in a clone's hands is measured from his hands, where the page puts them on it: a diving keeper's at reachL to the ball's side of his feet,
  // a clone holding it (picked up, at his chest, over his head, caught) at the reach of the pose that holds it; any other ball from his feet
  const PICK_REACH = Math.hypot(PICK_AT.d / 2, PICK_AT.d / 2 * 105 / 95), catchReach = (k) => Math.hypot(CATCH_AT[k].d / 2, CATCH_AT[k].d / 2 * 105 / 95);
  const gapOf = (f, p) => {
    const d = hypM(f, p); if (p !== B) return d;
    if ((f.dive || 0) > .5) { const tb = B.x >= f.x ? 1 : -1; return hypM({ x: f.x + tb * reachL(tb), y: f.y }, B) }
    if (B.h > .3 && Math.max(f.pickA || 0, f.heldA || 0, f.holdA || 0, f.catchA || 0) > .5) return Math.max(0, d - ((f.catchA || 0) > .5 && f.catchK && CATCH_AT[f.catchK] ? catchReach(f.catchK) : PICK_REACH));
    return d;
  };
  const near = (p, side = -1, not = null) => { let d = Infinity, f0 = null; for (const f of T.figs) if (f.vis && tau < f.exitStart && (side < 0 || f.s === side) && f !== not) { const q = gapOf(f, p); if (q < d) { d = q; f0 = f } } return { d, f: f0 } };
  const slotOf = (f) => (f ? m.slots[f.s][f.slot] : null);
  // the nearest opponent of side s (on the pitch) to the ball's path from a to b, in metres, its first and last 3 m apart
  // (the passer and the receiver stand there)
  const KY = 105 / 95, onPath = (s, a, b) => {
    const ax = a.x, ay = a.y * KY, dx = b.x - ax, dy = b.y * KY - ay, L = Math.hypot(dx, dy); if (L < 6) return null;
    let d = Infinity; for (const f of T.figs) if (f.vis && tau < f.exitStart && f.s === 1 - s) { const t = Math.min(1 - 3 / L, Math.max(3 / L, ((f.x - ax) * dx + (f.y * KY - ay) * dy) / (L * L))); d = Math.min(d, Math.hypot(f.x - ax - t * dx, f.y * KY - ay - t * dy)) }
    return d;
  };
  // with window.KEEP_TOUCHES set, every start and turn played with a clone within reach is kept too (touches), for the side that plays it
  const passes = [], kicks = [], chests = [], catches = [], dribs = [], carries = [], jumps = [], outs = [], touches = window.KEEP_TOUCHES ? [] : null;
  const DEAD = new Set(['foul', 'card', 'flag', 'restart', 'stop', 'kick', 'goal']); // play stopped, so no spell of one clone on the ball runs across it
  let lastAct = null, pseg = null, open = null, dseg = null, carry = null, lastDrawn = null, lastEv = -Infinity, nowSeg = curSeg, endSeg = null, slow = false, kwin = Infinity, kwins = [Infinity, Infinity];
  const hist = []; let oseg = null, openOut = null;
  const snaps = new Map();
  // UI-960: the clones with no part in the play on their way to a place: how many runs at 20 m/s or more they make, the fastest pace and each stretch above RUN_MAX_M
  const places = { n: 0, fast: 0, over: [] }, placeSt = new Map();
  // how fast the clone c of the frame hist[j] ran over the tenth of a second before it, in metres a second
  const paceAt = (j, c) => { const h = hist[j - 6], q = h && h.fs.find((f) => f.s === c.s && f.k === c.k); return q ? hypM(q, c) / (hist[j].tau - h.tau) : 0 };
  // starts and turns, as check-ball.mjs reads them
  const both = () => [rM(near(B, 0).d), rM(near(B, 1).d)];
  // the clones a segment names as playing the ball (taker, carrier, receivers, duel pair, winner, the keeper of a shot, the wall a free kick hits),
  // with the clone the page rings; the side that plays a start, turn or kick is the side of the one of them nearest the ball (from his hands when he holds
  // it), over the segment it happens in, the one before it and the one that ended last (a header that clears a corner is the cross's receiver)
  const namedOf = (sg, ring) => { const a = sg.act || {}, rs = [sg.by, sg.ca, sg.carry, sg.recv, sg.A, sg.D, sg.gm, sg.dlv && sg.dlv.recv, a.a, a.b, a.sh], out = new Set();
    for (const r of rs) { const f = Array.isArray(r) ? fig(r) : null; if (f) out.add(f) }
    if (a.s !== undefined && ['shot', 'save', 'woodwork', 'block', 'out', 'goal'].includes(sg.type)) { const k = keeperOf(1 - a.s, tau); if (k) out.add(k) }
    if (sg.type === 'block' && a.s !== undefined) { const w = near(B, 1 - a.s).f; if (w) out.add(w) }
    if (ring) out.add(ring); return out };
  // the nearest of a set of clones to the ball now, and his side; a frame's named clones are its segment's, the ringed clone's and the last ended segment's
  const playNear = (set, p = B) => { let d = Infinity, s = -1; for (const f of set) if (f.vis && tau < f.exitStart) { const q = gapOf(f, p); if (q < d) { d = q; s = f.s } } return { d, s } };
  const namedNow = (sg, ring) => playNear(new Set([...namedOf(sg, ring), ...(endSeg ? namedOf(endSeg, null) : [])]));
  const nearer = (a, b) => (b.d < a.d ? b : a);
  let px = B.x, py = B.y, pvx = 0, pvy = 0, moving = false, prev = { near: near(B), ds: both(), h: B.h, tau, seg: curSeg, ring: ringFig, pl: namedNow(curSeg, ringFig) }, rest = prev, win = prev.near.d, wins = prev.ds, wpl = prev.pl, kpl = prev.pl;
  // the sides a segment names (its taker, carrier, relay passer, receiver, dribbler), each the side of the clone named, or null
  const sideOf = (r) => (Array.isArray(r) ? r[0] : null), sidesOf = (sg) => ({ by: sideOf(sg.by), carry: sideOf(sg.carry), ca: sideOf(sg.ca), recv: sideOf(sg.recv), A: sideOf(sg.A), poss: sg.poss ?? null, act: sg.act ? sg.act.s : null, ts: sg.act ? sg.act.ts : null });
  const segKind = (sg) => sg.type + (sg.type === 'restart' ? ':' + sg.kind : sg.type === 'travel' ? (sg.lc === 'clear' ? ':clear' : sg.carry ? ':carry' : sg.recv ? ':pass' : ':free') + (sg.via ? '+via' : '') + (sg.relay ? '+relay' : '') : '');
  // the stretches of live play with no pass, duel, shot or restart drawn, and the runs that turn back twice
  const STILL = new Set([...DEAD, 'out', 'post']), TURN_D = 2, TURN_S = 2;
  const idles = [], turns = []; let idle = null, deadAt = -Infinity, turnsDead = 0; const legs = new Map();
  // what the pitch shows at this frame: 'stop' play stopped, 'ev' a pass, a duel, a shot or a save, null a clone keeping or carrying the ball
  const shown = (sg, el) => {
    if (STILL.has(sg.type)) return 'stop';
    if (sg.type === 'travel') return sg.carry ? null : 'ev';
    if (sg.type !== 'contest') return 'ev';
    const tk = sg.tk || 0;
    if (sg.by && el >= tk && el <= tk + (sg.tp || 0) && hypM(sg.from, sg.to) > 3) return 'ev';
    return sg.anim && curU >= duelStart(sg) ? 'ev' : null;
  };
  const actOf = (a) => (a ? { k: a.k, s: a.s, z: a.z, ts: a.ts, tz: a.tz, a: a.a ?? null, b: a.b ?? null, dl: a.dl ?? null, sp: a.sp ?? null, mk: a.mk ?? null } : null);
  const move = (a) => (a ? a.k + ' ' + a.z + '>' + a.tz + (a.ts !== a.s ? ' other' : '') : null);
  const endIdle = () => {
    if (idle && tau - idle.tau0 > 2) idles.push({ t: m.rows[idle.ri].t, tau0: rM(idle.tau0), dur: rM(tau - idle.tau0), len: rM(idle.len), net: rM(hypM(idle.p0, idle.p1)), segs: idle.segs });
    idle = null;
  };
  // a depth in metres from the goal line side s defends
  const depM = (s, p) => Math.abs(p.y - ownGoalY(s)) * 105 / H;
  const endCarry = (reason) => {
    if (!carry) return;
    const c = carry; carry = null;
    if (c.back < 10) return;
    let oppRun = null;
    const i0 = c.frames.findIndex((f) => c.top - f.d >= 5);
    if (i0 >= 0) { let mn = Infinity; for (let i = i0; i < c.frames.length && c.frames[i].tau <= c.lowTau + 1e-9; i++) if (c.frames[i].o < mn) mn = c.frames[i].o; if (mn < Infinity) oppRun = rM(mn) }
    carries.push({ t: m.rows[c.ri].t, tau0: rM(c.tau0), tau1: rM(c.lastTau), by: c.by, slot: slotOf(c.holder), d0: rM(c.d0), top: rM(c.top), low: rM(c.low), back: rM(c.back), dEnd: rM(c.dEnd), topAt: rM(c.topAt), oppMin: rM(c.oppMin), oppMinAll: rM(c.oppMinAll), oppRun, end: reason, endSeg: c.lastSg ? segKind(c.lastSg) : null,
      segs: c.segs.map((s) => ({ kind: s.kind, ri: s.ri, n: s.n, act: s.act, carry: s.carry, recv: s.recv, ca: s.ca, by: s.by, d0: s.d0 === null ? null : rM(s.d0), d1: s.d1 === null ? null : rM(s.d1), told: s.told, nextA: s.nextA })) });
  };
  const trackCarry = (sg) => {
    const c = carry, h = c.holder, dep = depM(h.s, B);
    if (sg !== c.lastSg) {
      c.lastSg = sg;
      if (c.segs.length < 12) {
        const a = sg.act, row = m.rows[sg.ri];
        c.segs.push({ kind: segKind(sg), ri: sg.ri, n: sg.n,
          act: actOf(a),
          carry: sg.carry || null, recv: sg.recv || null, ca: sg.ca || null, by: sg.by || null,
          d0: sg.from ? depM(h.s, sg.from) : null, d1: sg.to ? depM(h.s, sg.to) : null,
          told: row.fa === sg.n && !!row.anim, nextA: sg.next && sg.next.a ? sg.next.a : null });
      }
    }
    c.lastTau = tau; c.dEnd = dep;
    let od = Infinity;
    for (const f of T.figs) if (f.s !== h.s && f.vis && tau < f.exitStart) { const q = hypM(h, f); if (q < od) od = q }
    c.frames.push({ tau, d: dep, o: od });
    if (od < c.oppMinAll) c.oppMinAll = od;
    if (dep > c.top) { c.top = dep; c.minSinceTop = od }
    else if (od < c.minSinceTop) c.minSinceTop = od;
    const back = c.top - dep;
    if (back > c.back) { c.back = back; c.low = dep; c.lowTau = tau; c.topAt = c.top; c.oppMin = c.minSinceTop }
  };
  const chestOn = new Map();
  while (tau < T.total - 1e-9) {
    const cpx = B.x, cpy = B.y;
    tau = Math.min(T.total, tau + DT); update(DT);
    const sg = curSeg;
    if (sg !== nowSeg) { endSeg = nowSeg; nowSeg = sg }
    if (sg.act) lastAct = sg.act;
    // every ball a side loses out of play: who is on the clone who loses it and for how long, its length, and the team-mate it runs past
    const onPitch = T.figs.filter((f) => f.vis && tau < f.exitStart);
    // UI-902: rule 1's snapshot: where every clone stands when the restart has been played
    if (endSeg && !snaps.has(endSeg) && endSeg.setp && !endSeg.setp.gatherOnly && endSeg.setp.kind !== 'throw-in' && endSeg.setp.kind !== 'corner') snaps.set(endSeg, onPitch.map((f) => ({ s: f.s, k: f.k, x: f.x, y: f.y })));
    const namedCur = namedOf(sg, ringFig), namedEnd = endSeg ? namedOf(endSeg, null) : new Set(), lineUp = !!playAt(sg, curU).ko; // both sides hurrying into line for a kick-off are left out: the page lets them run faster, to be there for it
    hist.push({ tau, fs: onPitch.map((f) => ({ s: f.s, k: f.k, x: f.x, y: f.y, go: !lineUp && !f.lying && m.slots[f.s][f.slot] !== 'GK' && (walled.has(f) || (!pinned.has(f) && f !== ringFig && f !== faceFig && (DEAD.has(sg.type) || (!namedCur.has(f) && !namedEnd.has(f))))) })) });
    if (hist.length > 150) hist.shift();
    // UI-960: a clone on his way to a place in each of the last 7 frames; his pace at the last of them
    const live = new Set();
    if (hist.length >= 7) {
      const last = hist.length - 1, cur = hist[last];
      for (const c of cur.fs) {
        if (!c.go) continue;
        let all = true;
        for (let j = last - 1; j >= last - 6; j--) { const q = hist[j].fs.find((f) => f.s === c.s && f.k === c.k); if (!q || !q.go) { all = false; break } }
        if (!all) continue;
        const v = paceAt(last, c), key = c.s + ':' + c.k;
        live.add(key);
        if (v > places.fast) places.fast = v;
        let st = placeSt.get(key);
        if (!st) { st = { on20: false, over: null }; placeSt.set(key, st) }
        if (v >= 20) { if (!st.on20) { places.n++; st.on20 = true } } else st.on20 = false;
        if (v > 35.5) { // the page's RUN_MAX_M (UI-902)
          if (!st.over) { const row = m.rows[sg.ri]; st.over = { t: rM(row ? row.t : -1), tau: rM(tau), seg: sg.setp ? sg.type + '/' + sg.setp.kind : sg.type, v } }
          if (v > st.over.v) st.over.v = v;
        } else if (st.over) { places.over.push({ ...st.over, v: rM(st.over.v) }); st.over = null }
      }
    }
    for (const [key, st] of placeSt) if (!live.has(key)) { if (st.over) places.over.push({ ...st.over, v: rM(st.over.v) }); placeSt.delete(key) }
    if (sg !== oseg) {
      oseg = sg; openOut = null;
      const a = sg.act;
      if (sg.type === 'travel' && sg.out && a && a.ts !== a.s) {
        let loser = a.a ? fig(a.a) : null;
        if (!loser || !loser.vis || tau >= loser.exitStart) { let d = Infinity; for (const f of onPitch) if (f.s === a.s) { const q = hypM(f, sg.from); if (q < d) { d = q; loser = f } } }
        let opp = Infinity;
        if (loser) for (const f of onPitch) if (f.s !== a.s) { const q = hypM(loser, f); if (q < opp) opp = q }
        if (opp === Infinity) opp = 0;
        let held = 0;
        if (opp <= 2.5 && loser) {
          held = tau;
          for (let j = hist.length - 1; j >= 0; j--) {
            const h = hist[j], c = h.fs.find((f) => f.s === loser.s && f.k === loser.k);
            if (!c) break;
            let nearOpp = Infinity;
            for (const f of h.fs) if (f.s !== loser.s) { const q = hypM(c, f); if (q < nearOpp) nearOpp = q }
            if (nearOpp > 2.5) break;
            held = h.tau;
          }
          held = tau - held;
        }
        let j = T.segs.lastIndexOf(sg) - 1; // the kick before it, the loser's own carry and the play stopped apart
        while (j >= 0 && (T.segs[j].type === 'stop' || (T.segs[j].type === 'travel' && T.segs[j].carry && T.segs[j].act === a))) j--;
        const restart = j >= 0 && (T.segs[j].type === 'restart' || T.segs[j].type === 'kick' || (T.segs[j].type === 'contest' && !!T.segs[j].deadK));
        // UI-902, DEC-145: rule 1 of check-out.mjs — the latest restart of the loser's own side that held the opponents off, whose segment ended less than LOOK s
        // before the contest of this ball began: how long before the out it ended (gap), and the nearest opponent then to where the loser is at the out (d0)
        // and 0.6 s before it (d0h), in metres
        let rs = null;
        if (loser && !restart) {
          const i0 = T.segs.lastIndexOf(sg); let c = -1;
          for (let j = i0 - 1; j >= 0; j--) if (T.segs[j].type === 'contest' && T.segs[j].act === sg.act) { c = j; break }
          if (c >= 0) for (let j = c - 1; j >= 0 && T.segs[j].t1 > T.segs[c].t0 - LOOK; j--) {
            const q = T.segs[j], p = q.setp;
            if (!p || p.gatherOnly || p.kind === 'throw-in' || p.kind === 'corner' || p.s !== loser.s) continue;
            const S0 = snaps.get(q);
            if (S0) {
              let h6 = null; for (let k = hist.length - 1; k >= 0; k--) if (hist[k].tau <= tau - 0.6 + 1e-9) { h6 = hist[k]; break }
              const L6 = (h6 && h6.fs.find((f) => f.s === loser.s && f.k === loser.k)) || loser;
              let d0 = Infinity, d0h = Infinity;
              for (const o of S0) if (o.s !== loser.s) { d0 = Math.min(d0, hypM(o, loser)); d0h = Math.min(d0h, hypM(o, L6)) }
              if (d0 < Infinity) rs = { gap: rM(tau - q.t1), d0: rM(d0), d0h: rM(d0h) };
            }
            break; // the latest of his side only
          }
        }
        let fast = 0; // the fastest of the clone who loses it and the opponents within 6 m of him, in the 2.5 s before it leaves
        if (loser && !restart) for (let i = 6; i < hist.length; i++) {
          const c = hist[i].fs.find((f) => f.s === loser.s && f.k === loser.k);
          if (c) for (const f of hist[i].fs) if (f === c || (f.s !== loser.s && hypM(f, c) < 6)) fast = Math.max(fast, paceAt(i, f));
        }
        // a corner is taken from the side of the goal the ball goes out on
        const nx = T.segs.slice(T.segs.lastIndexOf(sg) + 1).find((q) => q.type === 'restart'), sameSide = sg.out !== 'corner' || !nx || (nx.spot.x < CX) === (sg.to.x < CX);
        const line = sg.out === 'throw-in' ? Math.min(sg.from.x, W - sg.from.x) : (sg.to.y < CY ? sg.from.y : H - sg.from.y) * KY; // from where it leaves to the line it crosses
        // UI-1160: across the pitch from where it leaves the clone to where it ends beyond the line, forward in the losing side's
        // attacking direction, and far when a throw-in crosses the touchline on the other side of the long axis from within 3 m of it
        const across = Math.abs(sg.to.x - sg.from.x), fwd = (a.s === 0 ? -1 : 1) * (sg.to.y - sg.from.y) * KY;
        const far = sg.out === 'throw-in' && Math.abs(sg.from.x - CX) > 3 && (sg.from.x < CX) !== (sg.to.x < CX);
        const rec = { fast: rM(fast), sameSide, line: rM(line), front: !restart && sg.out !== 'throw-in' && Math.abs(sg.from.x - CX) < 9.16 && line < 5.5, t: m.rows[sg.ri] ? m.rows[sg.ri].t : -1, p: m.rows[sg.ri] ? m.rows[sg.ri].p ?? 0 : 0, tau: rM(tau), kind: sg.out, cause: a.cause || null, restart, len: rM(hypM(sg.from, sg.to)), opp: rM(opp), held: rM(held), mate: null, mateOpp: null, across: rM(across), fwd: rM(fwd), far, rs };
        outs.push(rec);
        openOut = { sg, rec, loser, s: a.s, min: Infinity };
      }
    }
    if (openOut && sg === openOut.sg && tau >= sg.t0 + 0.1 - 1e-9) {
      for (const f of onPitch) if (f.s === openOut.s && !(openOut.loser && f.s === openOut.loser.s && f.k === openOut.loser.k)) {
        const d = hypM(B, f);
        if (d < openOut.min) {
          let od = Infinity;
          for (const g of onPitch) if (g.s !== openOut.s) { const q = hypM(f, g); if (q < od) od = q }
          openOut.min = d; openOut.rec.mate = rM(d); openOut.rec.mateOpp = rM(od); openOut.by = { s: f.s, k: f.k };
        }
      }
    }
    if (openOut && sg === openOut.sg && openOut.by && openOut.rec.restart) { // the team-mate the ball runs past after a restart, and the opponents by him
      const j = hist.length - 1, c = hist[j].fs.find((f) => f.s === openOut.by.s && f.k === openOut.by.k);
      if (c) for (const f of hist[j].fs) if (f === c || (f.s !== c.s && hypM(f, c) < 6)) openOut.rec.fast = Math.max(openOut.rec.fast, rM(paceAt(j, f)));
    }
    // the drawn ball's way from one drawn frame to the next; a hidden ball that reappears elsewhere is a jump too, the
    // half-time post, a goal and a restart's fetch apart (ballJumps leaves those out). The largest step in a continuous move
    // over the four seeded matches is 1.34 m.
    if (!B.gone) {
      if (lastDrawn) {
        const d = hypM(lastDrawn, B);
        if (d > BALL_JUMP) jumps.push({ t: m.rows[sg.ri] ? m.rows[sg.ri].t : -1, p: m.rows[sg.ri] ? m.rows[sg.ri].p ?? 0 : 0, tau: rM(tau), d: rM(d), gap: rM(tau - lastDrawn.tau), seg: segKind(sg), prevSeg: lastDrawn.seg, from: { x: rM(lastDrawn.x), y: rM(lastDrawn.y) }, to: { x: rM(B.x), y: rM(B.y) }, h: rM(B.h) });
      }
      lastDrawn = { x: B.x, y: B.y, tau, seg: segKind(sg) };
    }
    // each won dribble (a 'drib' drawn as 'dribble'), from the end of its cut and burst for as long as the carrier keeps the ball: how far he
    // stands beyond the beaten clone along the pitch, in metres, how far he goes back from the furthest point he reached, and where he is first
    // drawn behind the beaten clone again, and marked by him (within MARK_D, goal-side of him)
    if (sg !== dseg) {
      if (dseg && dseg.type === 'drib' && dseg.anim === 'dribble') {
        const A = fig(dseg.A), D = fig(dseg.D), nx = sg, sameNx = nx.ri === dseg.ri && nx.n === dseg.n;
        if (A && D && A !== D) dribs.push({ t: m.rows[dseg.ri].t, tau: tau, ri: dseg.ri, n: dseg.n, A, D, fw: dseg.fw, at: sameNx ? 'start' : 'end', next: segKind(nx), nextSame: sameNx,
          act: dseg.act ? { k: dseg.act.k, s: dseg.act.s, z: dseg.act.z, ts: dseg.act.ts, tz: dseg.act.tz } : null, nextAct: dseg.next ? { k: dseg.next.k, s: dseg.next.s, z: dseg.next.z, ts: dseg.next.ts, tz: dseg.next.tz, a: dseg.next.a, b: dseg.next.b || null } : null,
          by: [A.s, A.k], beaten: [D.s, D.k], gap0: rM(dseg.fw * (A.y - D.y) * KY), min: Infinity, back: 0, top: -Infinity, behind: null, retreat: null, later: null, marked: null, off: 0, end: null });
      }
      dseg = sg;
    }
    for (const d of dribs) {
      if (d.end) continue;
      if (!(d.A.vis && !B.gone && hypM(d.A, B) < DRIB_HAS)) { if (++d.off > 6) d.end = 'lost'; continue }
      d.off = 0;
      if (tau > d.tau + DRIB_WIN) { d.end = 'time'; continue }
      const g = d.fw * (d.A.y - d.D.y) * KY, dep = d.fw * d.A.y * KY, same = sg.ri === d.ri && sg.n === d.n;
      d.top = Math.max(d.top, dep); d.back = Math.max(d.back, d.top - dep); d.min = Math.min(d.min, g);
      if (g < 0 && !d.behind) d.behind = { tau: rM(tau), after: rM(tau - d.tau), seg: segKind(sg), same, ri: sg.ri, n: sg.n, gap: rM(g), back: rM(d.back), a: { x: rM(d.A.x), y: rM(d.A.y) }, d: { x: rM(d.D.x), y: rM(d.D.y) } };
      // UI-561: in the move of the dribble, drawn behind the beaten clone after going back RET_M or more from the furthest point he reached
      if (g < 0 && same && d.back >= RET_M && !d.retreat) d.retreat = { tau: rM(tau), after: rM(tau - d.tau), seg: segKind(sg), same, gap: rM(g), back: rM(d.back) };
      // and in a later move he keeps the ball in, with that move's action and whether the chain moves the ball back a line (ZLINE, in the side's frame)
      const la = sg.act || lastAct;
      if (g < 0 && !same && d.back >= RET_M && !d.later) d.later = { tau: rM(tau), after: rM(tau - d.tau), seg: segKind(sg), same, gap: rM(g), back: rM(d.back),
        act: la ? { k: la.k, s: la.s, z: la.z, ts: la.ts, tz: la.tz } : null, chainBack: !!la && la.ts === la.s && la.tz !== GKZ && la.z !== GKZ && ZLINE[la.tz] < ZLINE[la.z] };
      if (g < 0 && hypM(d.A, d.D) < MARK_D && !d.marked) d.marked = { tau: rM(tau), after: rM(tau - d.tau), seg: segKind(sg), same };
    }
    // a pass from one clone to another, as drawn: who has the ball as it starts, the receiver, the two points
    if (sg !== pseg) {
      if (open) { const r = fig(open.recv); open.recvGap = r && r.vis ? rM(hypM(r, B)) : null; open.oppOnRecv = r && r.vis ? rM(near(r, 1 - r.s).d) : null; passes.push(open); open = null }
      // a contest whose carrier first gets the ball from a team-mate (the page's inPass): that team-mate's pass to him, the kick-off's apart
      const inp = sg.type === 'contest' && !!sg.by && !sg.kickoff && hypM(sg.from, sg.to) > 3;
      const pass = inp || ((sg.type === 'travel' || sg.type === 'pass' || sg.type === 'cross') && sg.recv && !sg.carry && !sg.out);
      if (pass) {
        const rr = inp ? sg.ca : sg.recv, r = fig(rr), s = r ? r.s : -1, by = inp ? { f: fig(sg.by), d: 0 } : near(sg.from), a = lastAct; // by: the clone nearest the ball as it leaves, of either side
        open = { ri: sg.ri, t: m.rows[sg.ri].t, tau: rM(tau), type: inp ? 'contest:in' : segKind(sg), inPass: inp, s, from: { x: rM(sg.from.x), y: rM(sg.from.y) }, to: { x: rM(sg.to.x), y: rM(sg.to.y) },
          by: by.f ? [by.f.s, by.f.k] : null, mate: !!by.f && by.f.s === s, bySlot: slotOf(by.f), byGap: rM(by.d), recv: rr, recvSlot: slotOf(r), keeper: !!r && inGoal(r), byKeeper: !!by.f && inGoal(by.f),
          act: a ? { k: a.k, s: a.s, z: a.z, ts: a.ts, tz: a.tz, mk: a.mk || null } : null, loft: rM(sg.loft || 0),
          fromDepth: s < 0 ? null : rD(depth(s, sg.from) / H), toDepth: s < 0 ? null : rD(depth(s, sg.to) / H),
          fromWide: Math.abs(sg.from.x - CX) > BOX_W, crossBox: s >= 0 && crossesBox(s, sg.from, sg.to), endBox: s >= 0 && inBoxOf(s, sg.to),
          len: rM(hypM(sg.from, sg.to)), relay: !!sg.relay, // the nearest opponent to the passer, to the ball's path and to the receiver as the ball leaves
          oppOnBy: s < 0 ? null : rM(near(sg.from, 1 - s).d), oppOnPath: s < 0 ? null : (() => { const d = onPath(s, sg.from, sg.to); return d === null ? null : rM(d) })(),
          oppOnRecv0: r && r.vis ? rM(near(r, 1 - r.s).d) : null, oppOnEnd0: s < 0 ? null : rM(near(sg.to, 1 - s).d), prev: pseg ? pseg.type : null };
      }
      pseg = sg;
    }
    // the ball's starts and turns
    const vx = (B.x - px) / DT, vy = (B.y - py) / DT, sp = Math.hypot(vx, vy), psp = Math.hypot(pvx, pvy);
    // a ball gone, or put back on a spot within a frame (a jump of over 3 m, as check-ball.mjs reads one), starts again from rest there
    if (B.gone || hypM({ x: px, y: py }, B) > JUMP) { px = B.x; py = B.y; pvx = pvy = 0; moving = false; slow = false; prev = rest = { near: near(B), ds: both(), h: B.h, tau, seg: sg, ring: ringFig, pl: namedNow(sg, ringFig) }; win = rest.near.d; wins = rest.ds; wpl = rest.pl }
    else {
      let ev = null, at = prev;
      if (!moving && sp > 3) { ev = 'start'; at = rest } else if (psp > 3 && sp > 3 && (vx * pvx + vy * pvy) / (sp * psp) < COS30) ev = 'turn';
      else if (moving && psp > .8 && psp < KICK_SLOW && sp > 3 && sp - psp > KICK_DV && tau - lastEv > KICK_GAP) ev = 'kick'; // a ball slowed under KICK_SLOW struck on, faster by over KICK_DV in a frame (a lost restart stopped at a via and played on); not a carry's touch on a ball already running
      if (ev) lastEv = tau;
      if (sp > 3) moving = true;
      // a start is played when a clone is within reach of the ball at some frame from its last at rest (under 0.8 m/s) to the start: the kick
      // a ball slowed under KICK_SLOW and struck on likewise, from its first frame under KICK_SLOW
      const dk = ev === 'start' ? Math.min(win, near(B).d) : ev === 'kick' ? Math.min(kwin, near(B).d) : at.near.d;
      // the nearest clone of each side over the same frames, so that a ball played by the side that is not near can be told
      const nb = both(), wds = ev === 'start' ? [Math.min(wins[0], nb[0]), Math.min(wins[1], nb[1])] : ev === 'kick' ? [Math.min(kwins[0], nb[0]), Math.min(kwins[1], nb[1])] : at.ds;
      // the side that plays it, the side of the named clone nearest the ball over the frames its own clone is read on (a start's from the ball's
      // last at rest, a kick's from its first under KICK_SLOW, a turn's the frame before it alone) and now; and that side's nearest clone
      // a turn is read where the ball was before it: a frame later a shot is a metre on its way, nearer the keeper than the clone who struck it
      const pl = !ev ? null : ev === 'turn' ? nearer(at.pl, playNear(namedOf(sg, ringFig), { x: px, y: py })) : nearer(ev === 'start' ? wpl : kpl, nearer(namedNow(sg, ringFig), playNear(namedOf(at.seg, at.ring))));
      const ps = pl ? pl.s : -1, own = ps < 0 ? dk : wds[ps];
      if (ev && own > NEAR) kicks.push({ ps, own: rM(own), t: m.rows[sg.ri].t, tau: rM(at.tau), ev, seg: segKind(sg), atSeg: segKind(at.seg), h: rM(at.h), d: rM(dk), x: rM(B.x), y: rM(B.y), who: at.near.f ? [at.near.f.s, slotOf(at.near.f)] : null, ds: at.ds, wds, sides: sidesOf(sg), atSides: sidesOf(at.seg), ring: prev.ring ? [prev.ring.s, slotOf(prev.ring), rM(hypM(prev.ring, B))] : null, ring0: at.ring ? [at.ring.s, slotOf(at.ring)] : null, act: sg.act ? [sg.act.k, sg.act.s, sg.act.ts, sg.act.re || null] : null, ri: sg.ri, n: sg.n });
      else if (ev && touches) touches.push({ ps, own: rM(own), t: m.rows[sg.ri].t, tau: rM(at.tau), ev, seg: segKind(sg), atSeg: segKind(at.seg), h: rM(at.h), d: rM(dk), wds, sides: sidesOf(sg), atSides: sidesOf(at.seg), x: rM(B.x), y: rM(B.y), ring: prev.ring ? [prev.ring.s, slotOf(prev.ring), rM(hypM(prev.ring, B))] : null, ring0: at.ring ? [at.ring.s, slotOf(at.ring)] : null, act: sg.act ? [sg.act.k, sg.act.s, sg.act.ts, sg.act.re || null] : null, ri: sg.ri, n: sg.n });
      px = B.x; py = B.y; pvx = vx; pvy = vy; prev = { near: near(B), ds: both(), h: B.h, tau, seg: sg, ring: ringFig, pl: namedNow(sg, ringFig) };
      if (sp < .8) { moving = false; rest = prev; win = prev.near.d; wins = prev.ds; wpl = prev.pl } else if (!moving) { win = Math.min(win, prev.near.d); wins = [Math.min(wins[0], prev.ds[0]), Math.min(wins[1], prev.ds[1])]; wpl = nearer(wpl, prev.pl) }
      if (sp >= KICK_SLOW) slow = false; else if (!slow) { slow = true; kwin = prev.near.d; kwins = prev.ds; kpl = prev.pl } else { kwin = Math.min(kwin, prev.near.d); kwins = [Math.min(kwins[0], prev.ds[0]), Math.min(kwins[1], prev.ds[1])]; kpl = nearer(kpl, prev.pl) }
    }
    // each chest control, while its target is on (chestT) and as it eases in (chestA)
    for (const f of T.figs) {
      if (!f.vis) continue;
      const bc = B.h + BALL_C;
      if (f.catchK === 'chest' && (f.catchT || 0) > 0 && !f._scanCatch) { f._scanCatch = true; catches.push({ t: m.rows[sg.ri].t, tau: rM(tau), at: null }) }
      if (f._scanCatch && (f.catchT || 0) >= 1 && catches.at(-1).at === null) catches.at(-1).at = rM(bc);
      if (!(f.catchT > 0)) f._scanCatch = false;
      const c = chestOn.get(f);
      if (f.chestT && !c) { const o = { t: m.rows[sg.ri].t, tau: rM(tau), slot: slotOf(f), seg: segKind(sg), loft: rM(sg.loft || 0), start: rM(bc), full: null, minHeld: rM(bc), lowFrames: bc < WAIST ? 1 : 0, frames: 1, ballD: rM(hypM(f, B)), maxH: rM(bc) }; chestOn.set(f, o); chests.push(o) }
      else if (f.chestT && c) { c.frames++; c.minHeld = Math.min(c.minHeld, rM(bc)); if (bc < WAIST) c.lowFrames++ }
      if (c && f.chestT) c.maxH = Math.max(c.maxH, rM(bc));
      else if (!f.chestT && c) chestOn.delete(f);
      const o = chestOn.get(f); if (o && o.full === null && (f.chestA || 0) >= .99) o.full = rM(bc);
    }
    // each spell of one clone on the ball, from when he first has it within 1.5 m until it leaves him, how far it comes back towards
    // his own goal, the nearest opponent on the way and the page's segments it spans
    if (carry) {
      if (DEAD.has(sg.type) && carry.lastSg !== sg) endCarry('dead');
      else if (B.gone) endCarry('gone');
      else if (hypM({ x: cpx, y: cpy }, B) > JUMP) endCarry('jump');
      else if (carry.holder.vis && tau < carry.holder.exitStart && B.h < 1.5 && hypM(carry.holder, B) < DRIB_HAS) { carry.away = 0; trackCarry(sg) }
      else if (++carry.away > 6) endCarry('away');
    } else if (!B.gone && B.h < 1.5) {
      let bf = null, bd = Infinity;
      for (const f of T.figs) if (f.vis && tau < f.exitStart) { const q = hypM(f, B); if (q < bd) { bd = q; bf = f } }
      if (bf && bd <= NEAR) {
        carry = { holder: bf, by: [bf.s, bf.k], ri: sg.ri, tau0: tau, lastTau: tau, d0: depM(bf.s, B), top: -Infinity, low: 0, lowTau: null, back: 0, topAt: 0, minSinceTop: Infinity, oppMin: Infinity, oppMinAll: Infinity, dEnd: 0, segs: [], lastSg: null, away: 0, frames: [] };
        trackCarry(sg);
      }
    }
    // the stretch of live play with nothing drawn, and the clones whose run turns back twice
    const sh = shown(sg, tau - sg.t0);
    if (sh) { endIdle(); if (sh === 'stop') deadAt = tau; }
    else {
      if (!idle) idle = { tau0: tau, ri: sg.ri, p0: { x: B.x, y: B.y }, p1: { x: B.x, y: B.y }, len: 0, segs: [], last: null };
      idle.len += hypM({ x: cpx, y: cpy }, B); idle.p1 = { x: B.x, y: B.y };
      if (sg !== idle.last) { idle.last = sg; if (idle.segs.length < 12) idle.segs.push({ kind: segKind(sg), d: rM(sg.t1 - sg.t0), hc: !!sg.hc, lead: rM(sg.lead || 0), act: actOf(sg.act) }) }
    }
    for (const f of T.figs) {
      if (inGoal(f) || !f.vis || tau >= f.exitStart) { legs.delete(f); continue }
      const partNow = pinned.has(f) || !(f.st === .6 && f.ms === 9);
      let L = legs.get(f);
      if (!L) { L = { P: { x: f.x, y: f.y }, E: { x: f.x, y: f.y }, tE: tau, tL: tau, prev: null, partAt: -Infinity }; legs.set(f, L) }
      if (partNow) L.partAt = tau;
      const d = hypM(f, L.P);
      if (d > hypM(L.E, L.P)) { L.E = { x: f.x, y: f.y }; L.tE = tau; L.tL = tau }
      else if (hypM(f, L.E) <= .5) L.tL = tau;
      const leg = hypM(L.E, L.P);
      if (leg >= TURN_D) {
        const dx = L.E.x - L.P.x, dy = (L.E.y - L.P.y) * KY, ex = L.E.x - f.x, ey = (L.E.y - f.y) * KY;
        if ((ex * dx + ey * dy) / leg >= TURN_D) {
          const turn = { at: L.tE, left: L.tL, leg };
          if (L.prev && turn.at - L.prev.left <= TURN_S) {
            if (deadAt >= L.prev.left - .5) turnsDead++;
            else turns.push({ t: m.rows[sg.ri].t, tau: rM(turn.at), by: [f.s, f.k], slot: slotOf(f), legs: [rM(L.prev.leg), rM(turn.leg)], gap: rM(turn.at - L.prev.left), part: L.partAt >= L.prev.left, ball: rM(hypM(f, B)), seg: segKind(sg), act: move(sg.act || lastAct) });
          }
          L.prev = turn; L.P = L.E; L.E = { x: f.x, y: f.y }; L.tE = L.tL = tau;
        }
      }
    }
  }
  endIdle();
  for (const st of placeSt.values()) if (st.over) places.over.push({ ...st.over, v: rM(st.over.v) });
  if (open) passes.push(open);
  if (carry) endCarry('match');
  const drib = dribs.map(({ A, D, off, top, tau: t0, ...d }) => ({ ...d, tau: rM(t0), min: d.min === Infinity ? null : rM(d.min), back: rM(d.back), end: d.end || 'match' }));
  // each shot off the woodwork or the wall as the page drew it and as the record sends it on: the act's re, where the
  // ball ends (inside the pitch or beyond the line), and the next act of the record.
  const flat = [];
  m.rows.forEach((row, ri) => row.acts.forEach((a, n) => flat.push({ ri, n, a })));
  const pos = new Map(flat.map((x, i) => [x.ri + ':' + x.n, i])), seenEnd = new Set(), ends = [];
  for (const sg of T.segs) {
    if (sg.type !== 'woodwork' && sg.type !== 'block') continue;
    const key = sg.ri + ':' + sg.n;
    if (seenEnd.has(key)) continue;
    seenEnd.add(key);
    const i = pos.get(key), nx = i !== undefined && i + 1 < flat.length ? flat[i + 1] : null, a = sg.act;
    const off = sg.type === 'woodwork' && sg.df ? T.segs.find((x) => x.type === 'block' && x.ri === sg.ri && x.n === sg.n) : null, end = (off || sg).to; // off the woodwork and out off the goalkeeper
    ends.push({ t: m.rows[sg.ri].t, p: m.rows[sg.ri].p ?? 0, ri: sg.ri, n: sg.n, k: a.k, ww: !!a.ww, re: a.re ?? null, s: a.s, z: a.z, ts: a.ts, tz: a.tz,
      back: sg.back ?? null, out: sg.out ?? null, drawnBack: !!sg.back, drawnOut: sg.type === 'block' ? !!sg.out : !sg.back,
      inside: end.x > 0 && end.x < W && end.y > 0 && end.y < H, landing: { x: rM(end.x), y: rM(end.y) },
      halfOver: !!nx && nx.ri !== sg.ri && m.rows[nx.ri].ev.some((e) => e.k === 'second-half' || e.k === 'extra-time' || e.k === 'extra-second'),
      next: nx ? { t: m.rows[nx.ri].t, p: m.rows[nx.ri].p ?? 0, ri: nx.ri, n: nx.n, k: nx.a.k, s: nx.a.s, z: nx.a.z, sp: nx.a.sp ?? null, rs: !!nx.a.rs, rb: !!nx.a.rb, re: nx.a.re ?? null, ts: nx.a.ts, tz: nx.a.tz, a: nx.a.a ?? null, b: nx.a.b ?? null } : null });
  }
  // a ball cut out on its way (via) goes on from there: the speed of that second leg, in field units a second
  const deflected = T.segs.filter((sg) => sg.type === 'travel' && sg.via && !sg.out).map((sg) => ({ t: m.rows[sg.ri] ? m.rows[sg.ri].t : -1, tau: rM(sg.t0), v: rM(Math.hypot(sg.to.x - sg.via.x, sg.to.y - sg.via.y) / Math.max(.01, sg.t1 - sg.t0 - (sg.vt || .3))) }));
  return { key: m.noteText, total: rM(T.total), deflected, rows: m.rows.length, passes, kicks, chests, catches, dribs: drib, carries, idles, turns, turnsDead, jumps, ends, outs, places: { n: places.n, fast: rM(places.fast), over: places.over }, WAIST, SHOULDER, H, ...(touches ? { touches } : {}) };
}`

// ── the page's loss probe (UI-1161): runs inside page3.html, standalone, on M[i] ────────────────
// For each pass the side in control loses in open play: the kick (the ball more than 1.6 m from the passer after he had it within 1.2 m), the
// first frame an opponent is within 1.3 m of the ball under 2.6 high and more than 1 m from the kick, and from there its length, the nearest
// team-mate within 30° of its way 5–45 m from the kick, and how far the taking opponent moved from his place at the kick to the take.
export const LOSS_PROBE = String.raw`(i) => {
  selectMatch(i); setPlaying(false);
  const KYm = 105 / 95, hM = (p, q) => Math.hypot(p.x - q.x, (p.y - q.y) * KYm), r1 = (v) => +v.toFixed(1), out = [];
  const ANIMS = new Set(['interception', 'anticipate', 'passDuel', 'high', 'cross']);
  const segsOf = new Map();
  for (const sg of T.segs) if (sg.act && sg.ri !== undefined) { const k = sg.ri + ':' + sg.n; if (!segsOf.has(k)) segsOf.set(k, []); segsOf.get(k).push(sg) }
  const nearSide = (p, s, ex) => { let d = Infinity, f0 = null; for (const f of T.figs) if (f.vis && tau < f.exitStart && f.s === s && f !== ex) { const q = hM(p, f); if (q < d) { d = q; f0 = f } } return { d, f: f0 } };
  m.rows.forEach((r, ri) => r.acts.forEach((a, n) => {
    if (a.k !== 'lost' || a.z === 15) return;
    const segs = segsOf.get(ri + ':' + n); if (!segs || !segs.length) return;
    const cs = segs.find((q) => q.anim); if (!cs || !ANIMS.has(cs.anim)) return;
    if (cs.deadK || segs.some((q) => q.type === 'restart' || q.type === 'kick')) return;
    const t0 = segs[0].t0, t1 = segs[segs.length - 1].t1, L = fig(a.a); if (!L) return;
    jump(Math.max(0, t0 - .3));
    const dt = 1 / 60; let kick = null, take = null, had = null;
    while (tau < t1 + 3 && tau < T.total) {
      tau += dt; update(dt);
      if (tau < t0) continue;
      const dL = hM(B, L);
      if (!had && dL < 1.2 && B.h < 2) had = { x: B.x, y: B.y, tau };
      if (!had) continue;
      if (!kick && dL > 1.6 && hM(B, had) < 0.3) { had = null; continue; } // he ran past a ball at rest, as on the centre spot before the kick-off: no kick yet
      if (!kick && dL > 1.6) {
        const mate = [];
        for (const f of T.figs) if (f.vis && tau < f.exitStart && f.s === a.s && f !== L) mate.push({ x: f.x, y: f.y });
        const opp = []; for (const f of T.figs) if (f.vis && tau < f.exitStart && f.s !== a.s) opp.push({ x: f.x, y: f.y, k: f.k });
        kick = { tau, x: B.x, y: B.y, mate, opp };
      }
      if (kick && !take) { const o = nearSide(B, 1 - a.s); if (o.d < 1.3 && B.h < 2.6 && hM(B, kick) > 1) take = { tau, x: B.x, y: B.y, by: o.f.k } }
      if (take) break;
    }
    const rec = { t: r.t, tau: kick ? +kick.tau.toFixed(2) : +t0.toFixed(2), anim: cs.anim, kick: !!kick, len: null, mateAhead: null, takerMove: null };
    if (kick && take) {
      rec.len = r1(hM(kick, take));
      // the nearest team-mate the ball could have been meant for: within 30° of its way, 5–45 m from the kick
      const ux = take.x - kick.x, uy = (take.y - kick.y) * KYm, ul = Math.hypot(ux, uy) || 1; let best = Infinity;
      for (const q of kick.mate) { const vx = q.x - kick.x, vy = (q.y - kick.y) * KYm, vl = Math.hypot(vx, vy); if (vl < 5 || vl > 45) continue; const cos = (ux * vx + uy * vy) / (ul * vl); if (cos >= Math.cos(Math.PI / 6)) best = Math.min(best, vl) }
      rec.mateAhead = best === Infinity ? null : r1(best);
      const o = kick.opp.find((q) => q.k === take.by); rec.takerMove = o ? r1(hM(o, take)) : null;
    }
    out.push(rec);
  }));
  return out;
}`

// ── the page's take-on probe (UI-1245): runs inside page3.html, standalone, on M[i] ─────────────
// For each take-on a forward is drawn making past his marker that ends in the box: the segments after it, until his side's shot, loss, foul or
// stop, classified as a pass back out of the box or not; and each shield a forward holds before laying the ball off backwards, at its middle, how
// far goal-side of him his marker stands and how far from him.
export const TAKEON_PROBE = String.raw`(i) => {
  selectMatch(i); setPlaying(false);
  const KY = 105 / 95, r2 = (v) => +v.toFixed(2);
  const depth = (s, p) => Math.abs(p.y - ownGoalY(s)) * KY; // metres from the goal line side s defends
  const inBoxOf = (s, p) => Math.abs(p.x - CX) <= BOX_W && Math.abs(p.y - ownGoalY(s)) <= BOX_D;
  const slotOf = (f) => m.slots[f.s][f.slot]; // the slot he plays now, as the page's lineOfR reads it
  const SHOT_ACTS = new Set(['goal', 'save', 'wide', 'blocked']);
  const takeOns = [], shields = [];
  for (let j = 0; j < T.segs.length; j++) {
    const sg = T.segs[j];
    if (sg.type !== 'drib') continue;
    const A = fig(sg.A), D = fig(sg.D);
    if (sg.anim === 'shield') {
      if (!sg.lay || !A || !D) continue;
      settleTo(sg.t0 + (sg.t1 - sg.t0) / 2);
      const def = D.s, row = m.rows[sg.ri];
      shields.push({ t: row.t, p: row.p || 0, slot: slotOf(A), goalSide: r2(depth(def, A) - depth(def, D)), gap: r2(Math.hypot(A.x - D.x, (A.y - D.y) * KY)) });
      continue;
    }
    if (sg.anim !== 'dribble' || !A) continue;
    settleTo(sg.t1);
    const slot = slotOf(A);
    if (!slot.endsWith('FW')) continue;
    const def = 1 - A.s;
    if (!inBoxOf(def, A)) continue;
    const side = A.s, row = m.rows[sg.ri];
    let what = 'none', from = null, to = null;
    for (let q = j + 1; q < Math.min(T.segs.length, j + 21); q++) {
      const s2 = T.segs[q], a = s2.act;
      if (a) {
        if (a.s !== side) { what = 'loss'; break }
        if (SHOT_ACTS.has(a.k)) { what = 'shot'; break }
        if (a.k === 'lost' || a.k === 'cleared' || a.k === 'recycled') { what = 'loss'; break }
        if (a.k === 'foul') { what = 'foul'; break }
        if (a.k === 'offside') { what = 'offside'; break }
        if (a.k === 'throw-in' || a.k === 'corner' || a.k === 'goal-kick') { what = 'out'; break }
        if (a.k !== 'keep' || a.ts !== a.s) { what = 'other'; break }
        if ((s2.type === 'travel' || s2.type === 'pass' || s2.type === 'cross') && s2.recv && !s2.carry && !s2.out) {
          from = r2(depth(def, s2.from)); to = r2(depth(def, s2.to));
          if (s2.recv[0] !== side) what = 'loss';
          else if (!inBoxOf(def, s2.to) && depth(def, s2.to) > depth(def, s2.from) + 3) what = 'pass back out of the box';
          else if (inBoxOf(def, s2.to)) what = 'pass in the box';
          else what = 'pass out of the box, not back';
          break;
        }
      }
      if (s2.type === 'shot' || s2.type === 'goal' || s2.type === 'restart' || s2.type === 'foul') break;
    }
    takeOns.push({ t: row.t, p: row.p || 0, slot, endU: r2(depth(def, A)), what, from, to });
  }
  return { takeOns, shields };
}`

// ── the rows' checks on what the probe records (UI-448, UI-451, UI-456, UI-476), and the scan's counts ─────────────────────────────────
type Pt = { x: number; y: number }
export type ProbeAct = { k: string; s: number; z: number; ts: number; tz: number; mk?: string | null }
export type ProbePass = {
  s: number; mate: boolean; type: string; from: Pt; to: Pt; loft: number; fromDepth: number | null; toDepth: number | null; fromWide: boolean
  crossBox: boolean; endBox: boolean; keeper: boolean; byKeeper: boolean; recvGap: number | null; oppOnRecv: number | null; act: ProbeAct | null; t: number; tau: number
  bySlot: string | null; recvSlot: string | null; len: number; relay: boolean; oppOnBy: number | null; oppOnPath: number | null; oppOnRecv0: number | null
  oppOnEnd0: number | null; prev: string | null; inPass?: boolean
}
export type ProbeKick = { ev: string; seg: string; atSeg: string; h: number; d: number; t: number; tau: number; ds?: number[]; ps?: number; own?: number }
export type ProbeChest = { start: number; full: number | null; minHeld: number; lowFrames: number; maxH: number; t: number; tau: number }
/** A won dribble, from the end of its cut and burst while the carrier keeps the ball: `gap0` and `min` how far he stands beyond the beaten
 *  clone along the pitch then and at the least (metres, negative behind him), `back` how far he goes back from the furthest point he reached,
 *  `behind` and `marked` the first frame he is drawn behind the beaten clone, and behind him within 2.5 m, `retreat` the first frame of the
 *  dribble's own move he is drawn behind him after going back 1 m or more (the beaten clone's run past a carrier going on is not one), `later` the
 *  same in a later move he keeps the ball in, with its action and whether the chain moves the ball back a line there; `at` whether the dribble starts the
 *  move (a take-on, its carry next) or ends it (the told dribble, the next action next); `end` why the following stopped. */
export type ProbeDribAt = { tau: number; after: number; seg: string; same: boolean }
export type ProbeDrib = {
  t: number; tau: number; ri: number; n: number; fw: number; at: 'start' | 'end'; next: string; nextSame: boolean; act: ProbeAct | null
  nextAct: (ProbeAct & { a: [number, number]; b: [number, number] | null }) | null; by: [number, number]; beaten: [number, number]
  gap0: number; min: number | null; back: number; behind: (ProbeDribAt & { ri: number; n: number; gap: number; back: number; a: Pt; d: Pt }) | null
  retreat?: (ProbeDribAt & { gap: number; back: number }) | null; later?: (ProbeDribAt & { gap: number; back: number; act: ProbeAct | null; chainBack: boolean }) | null
  marked: ProbeDribAt | null; end: 'lost' | 'time' | 'match'
}
export type ProbeCarryAct = { k: string; s: number; z: number; ts: number; tz: number; a: [number, number] | null; b: [number, number] | null; dl: string | null; sp: string | null; mk: string | null }
export type ProbeCarrySeg = { kind: string; ri: number; n: number; act: ProbeCarryAct | null; carry: [number, number] | null; recv: [number, number] | null; ca: [number, number] | null; by: [number, number] | null; d0: number | null; d1: number | null; told: boolean; nextA: [number, number] | null }
/** A spell of one clone on the ball that brings it back 10 m or more towards his own goal: `d0` the depth it opens at, `top` the deepest
 *  point reached, `low` the depth it comes back to, `back` the most it comes back from `top` (measured from `topAt`), `dEnd` the depth on its last
 *  frame, `oppMin` the nearest opponent from the frame of `topAt` to the frame of `low`, `oppRun` the nearest opponent from the first frame it is
 *  5 m or more back from `top` to the frame of `low`, and `oppMinAll` over the whole spell, `end` why the following stopped (play stopping ends a spell as `dead`) and `endSeg` the kind
 *  of its last segment; `segs` the distinct segments it spans (at most 12). */
export type ProbeCarry = {
  t: number; tau0: number; tau1: number; by: [number, number]; slot: string | null; d0: number; top: number; low: number; back: number
  dEnd: number; topAt: number; oppMin: number; oppMinAll: number; oppRun: number | null; end: 'away' | 'jump' | 'gone' | 'match' | 'dead'; endSeg: string | null; segs: ProbeCarrySeg[]
}
/** A stretch of live play longer than 2 s with no pass, duel, shot or restart drawn: `t` its minute, `tau0` the second it opens,
 *  `dur` its length in seconds, `len` the ball's way through it and `net` its net distance (metres), and `segs` the page's segments it spans
 *  (at most 12), each with its `kind`, `d` seconds, whether it holds the ball out and back (`hc`), its `lead` and the engine's `act`. */
export type ProbeIdle = {
  t: number; tau0: number; dur: number; len: number; net: number
  segs: { kind: string; d: number; hc: boolean; lead: number; act: ProbeCarryAct | null }[]
}
/** A clone's run that turns back at two furthest points within 2 s: `t` the minute, `tau` the second he turned at the second point,
 *  `by` the clone, `slot` his slot, `legs` the two legs' lengths (metres), `gap` seconds from the last frame near the first point to reaching
 *  the second, `part` whether he had a part in the play since the first, `ball` his distance from the ball then, `seg` the page's segment and
 *  `act` the engine's move (`k z>tz`, ` other` when the side changes). */
export type ProbeTurn = {
  t: number; tau: number; by: [number, number]; slot: string | null; legs: [number, number]; gap: number; part: boolean; ball: number; seg: string; act: string | null
}
/** A drawn ball jump: between two drawn frames the ball moves `d` metres (more than BALL_JUMP_M), from `from` to `to`, in `gap` seconds
 *  (the ball hidden in between counts), in the page's segment `seg`, the last drawn frame's `prevSeg`. */
export type ProbeJump = { t: number; p: number; tau: number; d: number; gap: number; seg: string; prevSeg: string; from: Pt; to: Pt; h: number }
/** A shot off the woodwork (`ww`, kind `wide`) or the wall (kind `blocked`): the act's `re`, the page's `back`/`out`, where the ball ends
 *  (`landing`, `inside` the pitch), and the next act of the record (`next`, null at the end). */
export type ProbeWoodworkEnd = {
  halfOver?: boolean // the half ends on this shot: the next act is the next half's kick-off
  t: number; p: number; ri: number; n: number; k: string; ww: boolean; re: string | null; s: number; z: number; ts: number; tz: number
  back: string | null; out: string | null; drawnBack: boolean; drawnOut: boolean; inside: boolean; landing: Pt
  next: { t: number; p: number; ri: number; n: number; k: string; s: number; z: number; sp: string | null; rs: boolean; rb: boolean; re: string | null; ts: number; tz: number; a: [number, number] | null; b: [number, number] | null } | null
}
/** A ball lost out of play: its minute, period and `tau`, `kind` and `cause`, whether the side had just taken a `restart`, its length `len`, the
 *  nearest opponent's distance from the clone who loses it as it leaves (`opp`), the seconds one had been within 2.5 m of him (`held`), the nearest the
 *  ball runs to a team-mate (`mate`) and the opponent nearest to him then (`mateOpp`), in metres; `line` how far it leaves from the line it crosses; `front` whether it goes over the goal line from inside the goal area in open play; `fast`
 *  the fastest run, in metres a second over a tenth of a second, of the clone who loses it and the opponents within 6 m of him in the 2.5 s before, or
 *  after a restart of that team-mate and the opponents by him while it runs; `sameSide` false when a corner is taken from the other side of the goal;
 *  UI-1160: `across` how far it crosses the pitch from where it leaves the clone to where it ends beyond the line, `fwd` how far forward in
 *  the losing side's attacking direction (negative behind), and `far` when a throw-in leaves from more than 3 m off the long axis and crosses the
 *  touchline on the other side of it, in metres; `rs` the restart of rule 1 (DEC-145) described at `outOfReach`, null when none. */
export type ProbeOut = { t: number; p: number; tau: number; kind: string; cause: string | null; restart: boolean; len: number; opp: number; held: number; mate: number | null; mateOpp: number | null; line: number; front: boolean; fast: number; sameSide: boolean; across: number; fwd: number; far: boolean; rs: { gap: number; d0: number; d0h: number } | null }
/** UI-1161: a pass the side in control loses in open play: its minute `t` and `tau`, the contest's `anim`, whether a `kick` was found, the
 *  distance `len` from the kick to the first opponent take (metres, null when no take is found within 3 s of the act's last seg), the nearest
 *  team-mate within 30° of the ball's way 5–45 m from the kick (`mateAhead`, metres, null when none) and how far the taking opponent moved from
 *  his place at the kick to the take (`takerMove`, metres, null with no take). */
export type ProbeLoss = { t: number; tau: number; anim: string; kick: boolean; len: number | null; mateAhead: number | null; takerMove: number | null }
/** UI-1245: a take-on a forward is drawn making past his marker that ends in the box: its minute `t` and added `p`, the forward's `slot`, how far
 *  from the goal line the take-on ends (`endU`, metres), what his side does next (`what`) and, for a pass, the depths its `from` and `to` start and end at. */
export type ProbeTakeOn = { t: number; p: number; slot: string; endU: number; what: string; from: number | null; to: number | null }
/** UI-1245: a shield a forward holds before laying the ball off backwards, at its middle: its minute `t` and added `p`, his `slot`, how far his
 *  marker stands goal-side of him (`goalSide`, metres, negative when he is not) and their distance (`gap`, metres). */
export type ProbeLayShield = { t: number; p: number; slot: string; goalSide: number; gap: number }
export type ProbeTakeOns = { takeOns: ProbeTakeOn[]; shields: ProbeLayShield[] }
/** UI-960: each clone on his way to a place: the runs at 20 m/s or more, the fastest pace and each stretch above RUN_MAX_M. */
export type ProbeResult = { key: string; total?: number; deflected?: { t: number; tau: number; v: number }[]; passes: ProbePass[]; kicks: ProbeKick[]; chests: ProbeChest[]; catches: { at: number | null }[]; dribs: ProbeDrib[]; carries?: ProbeCarry[]; idles?: ProbeIdle[]; turns?: ProbeTurn[]; turnsDead?: number; jumps?: ProbeJump[]; ends?: ProbeWoodworkEnd[]; outs?: ProbeOut[]; losses?: ProbeLoss[]; takeOns?: ProbeTakeOns; places?: { n: number; fast: number; over: { t: number; tau: number; seg: string; v: number }[] }; WAIST: number; SHOULDER: number; H: number }
/** The page's pitch, in its field units (page3.html): the width, the centre line across, the penalty area's half width and depth. */
export const PITCH = { W: 68, CX: 34, BOX_W: 20.15, BOX_D: 14.9 }

/** A pass of a ball the side keeps, from a clone of its own (not the other side's loss or clearance, drawn from that side's foot), the team-mate's pass that gives the carrier the ball before his contest included. */
export const kept = (p: ProbePass): boolean => p.s >= 0 && p.mate && !!p.act && p.act.s === p.s && (!!p.inPass || p.act.ts === p.s) && !p.type.includes(':clear')
/** UI-451: a kept pass drawn from the FW line into the own half, or from the own last fifth's flank across the own box to the far flank. */
export function passKind(p: ProbePass): 'back' | 'box' | null {
  if (!kept(p) || p.fromDepth === null || p.toDepth === null) return null
  if (p.fromDepth >= 0.8 && p.toDepth < 0.5) return 'back'
  const { CX, BOX_W } = PITCH
  if (p.fromDepth < 0.2 && p.fromWide && p.crossBox && !p.keeper && Math.abs(p.to.x - CX) > BOX_W && (p.from.x < CX) !== (p.to.x < CX)) return 'box'
  return null
}
/** UI-451: those of a match that the engine did not play as a mistake (WM-247); across the own box, one with no opponent within FREE_M of the passer
 *  or PATH_M of the ball's path as it is played is left out too (UI-476). */
export const implausiblePasses = (r: ProbeResult) => r.passes.filter((p) => { const k = passKind(p); return !!k && !p.act?.mk && !(k === 'box' && (p.oppOnBy ?? Infinity) >= RULES.FREE_M && (p.oppOnPath ?? Infinity) >= RULES.PATH_M) })
/** A start, turn or kick the scan leaves out: one the woodwork or the net gives the ball, and a ball going out of play as it rolls on beyond the
 *  line. A save, a ball in the air and a ball in the hands count, measured from the hands that hold it. */
const excused = (k: ProbeKick) => ['woodwork', 'goal'].includes(k.seg.split(':')[0]) || (k.seg.startsWith('out') && k.ev !== 'turn')
/** UI-448: each start, turn or kick of the ball with no clone of the side that plays it within 1.5 m of it (of his hands when he holds it). */
export const unplayedBalls = (r: ProbeResult) => r.kicks.filter((k) => !excused(k))
/** The largest drawn frame-to-frame ball step of a continuous move over the seeded matches is 1.34 m; a jump is more than 1.5 m. */
export const BALL_JUMP_M = 1.5
const hiddenMove = (k: string) => k === 'post' || k === 'goal' || k.startsWith('restart')
/** UI-900: each drawn ball jump, leaving out the half-time post, a goal and a restart's fetch of the ball to its spot. */
export const ballJumps = (r: ProbeResult) => (r.jumps ?? []).filter((j) => !hiddenMove(j.seg) && !hiddenMove(j.prevSeg))
/** UI-900: each shot off the woodwork or the wall as the page drew it and as the record sends it on. */
export const woodworkEnds = (r: ProbeResult) => r.ends ?? []
/** Each ball lost out of play. */
export const lostOuts = (r: ProbeResult) => r.outs ?? []
const heavyCause = (o: ProbeOut) => o.cause === 'touch' || o.cause === 'duel' || o.cause === null || (o.cause === 'clearance' && o.kind === 'corner')
/** UI-902: the fastest a clone is drawn running to the ball, in metres a second: the page's RUSH_MAX, 32 field units, along the pitch, and a tenth of a unit. */
export const RUN_MAX_M = 35.5
/** UI-960: each stretch a clone on his way to a place runs faster than RUN_MAX_M. */
export const fastPlaces = (r: ProbeResult) => (r.places?.over ?? []).filter((o) => o.v > RUN_MAX_M)
/** The distance the opponents keep from a free kick, in metres: a ball that crosses the line within it runs past nobody who could be near it. */
const FREE_KICK_M = 9.15
const byMate = (o: ProbeOut) => o.mate !== null && o.mate <= 4
/** UI-902: each ball cut out on its way that goes on faster than the page's ball, BALL_U, 45 field units a second. */
export const fastDeflected = (r: ProbeResult) => (r.deflected ?? []).filter((q) => q.v > 45.1)
/** UI-902 (DEC-145): the play is never held for an opponent a restart held off: a ball
 *  lost in open play straight after a restart of the side's own that held the opponents off, when no opponent could be within 2.5 m of the clone who loses
 *  it even at the page's fastest run from where they stood when it was played — at the out (`at` 'out', the floor on `opp`) or 0.6 s before it ('held',
 *  the floor on `held`) — and the nearest opponent is nearer to him at the out than any was then. */
export const outOfReach = (o: ProbeOut, at: 'out' | 'held') => !!o.rs && o.opp < o.rs.d0 && (at === 'out' ? o.rs.d0 - RUN_MAX_M * o.rs.gap : Math.max(o.rs.d0h - RUN_MAX_M * (o.rs.gap - 0.6), o.rs.d0 - RUN_MAX_M * o.rs.gap)) > 2.5
/** UI-902: each ball lost out of play that breaks the row's limits. */
export const looseOuts = (r: ProbeResult) => lostOuts(r).filter((o) => !o.sameSide || o.front || o.fast > RUN_MAX_M || (o.restart
  ? o.line > FREE_KICK_M && (!byMate(o) || o.mateOpp === null || o.mateOpp > 2.5)
  : (o.opp > 2.5 && !outOfReach(o, 'out')) || (o.held < 0.6 && !outOfReach(o, 'held')) || (heavyCause(o) && o.len > 16 && !byMate(o))))
/** UI-902: each open-play ball lost out of play that the length limit covers. */
export const nearLine = (r: ProbeResult) => lostOuts(r).filter((o) => !o.restart && heavyCause(o))
/** UI-1160: each ball lost into touch in open play. */
export const touchOuts = (r: ProbeResult) => lostOuts(r).filter((o) => o.kind === 'throw-in' && !o.restart)
/** UI-1160: each pass or clearance lost into touch in open play. */
export const passOuts = (r: ProbeResult) => touchOuts(r).filter((o) => o.cause === 'ground' || o.cause === 'high' || o.cause === 'cross' || o.cause === 'clearance')
/** UI-1161: each pass lost in open play. */
export const lostPasses = (r: ProbeResult): ProbeLoss[] => r.losses ?? []
/** UI-456: each chest control that starts, is full or is held with the ball's centre below the clone's waist. */
export const lowChests = (r: ProbeResult) => r.chests.filter((c) => c.start < r.WAIST || (c.full !== null && c.full < r.WAIST) || c.lowFrames > 0)

/** UI-561: each won dribble that ends with the carrier not beyond the clone he beat, or after which, in the same move, he goes back behind him. */
export const dribblesBack = (r: ProbeResult) => (r.dribs ?? []).filter((d) => d.gap0 <= 0 || !!d.retreat)
/** UI-1245: each take-on by a forward ending in the box that his side follows with a pass back out of the box. */
export const takeOnsBack = (r: ProbeResult) => (r.takeOns?.takeOns ?? []).filter((x) => x.what === 'pass back out of the box')
/** UI-1245: each shield a forward holds before laying the ball off backwards with his marker not 0.5 m or more goal-side of him, or more than 2.5 m away. */
export const layShieldsWrong = (r: ProbeResult) => (r.takeOns?.shields ?? []).filter((x) => x.goalSide < 0.5 || x.gap > 2.5)
/** The won dribbles of a scan's matches: all, those drawn back behind the beaten clone (in the dribble's own move or the next), those
 *  marked by him again, and those that go back more than 3 m from the furthest point reached, by where the dribble sits in its move. */
export function dribCounts(res: ProbeResult[]) {
  const c: Record<string, number> = {}
  const add = (k: string) => { c[k] = (c[k] ?? 0) + 1 }
  for (const r of res) for (const d of r.dribs ?? []) {
    for (const p of ['all', `at ${d.at}`]) {
      add(`${p}`)
      if (d.behind) { add(`${p}: behind`); add(`${p}: behind, ${d.behind.same ? 'same move' : 'later move'}`); if (d.behind.same && d.behind.back >= 1) add(`${p}: behind, same move, back >= 1 m then`) }
      if (d.retreat) add(`${p}: goes back behind him in the same move (UI-561)`)
      if (d.later) add(`${p}: goes back behind him in a later move, ${d.later.chainBack ? 'the chain moving the ball back a line' : 'in the zone or forward'}`)
      if (d.marked) add(`${p}: marked again`)
      if (d.back > 3) add(`${p}: back > 3 m`)
      if (d.gap0 < 0) add(`${p}: behind at the end of the dribble`)
    }
  }
  return c
}

/** A carry back is a spell of one clone on the ball that brings it more than 25 m towards his own goal. */
export const CARRY_BACK_M = 25
/** The carries back of a match: those of its spells whose ball came back more than CARRY_BACK_M towards the holder's own goal. */
export const carriesBack = (r: ProbeResult): ProbeCarry[] => (r.carries ?? []).filter((c) => c.back > CARRY_BACK_M)
const ZLINE = (z: number) => (z === 15 ? 'GK' : ['DF', 'DM', 'MF', 'AM', 'FW'][Math.floor(z / 3)])
export const carryMove = (a: ProbeCarryAct): string => `${a.k} ${ZLINE(a.z)}→${ZLINE(a.tz)}${a.ts !== a.s ? ' other' : ''}${a.sp ? ` sp:${a.sp}` : ''}${a.dl ? ` dl:${a.dl}` : ''}`
/** The carries back of a scan's matches: all, from the last third, into the own half, with no opponent within 5 m, with no opponent within
 *  5 m on the way back, by the holder's line, by the segments they span and by the acts of those segments, by the segment that brings the ball
 *  back the most, and whether the holder is the `a` of every act they span. */
export function carryCounts(res: ProbeResult[]) {
  const c: Record<string, number> = {}
  const add = (k: string) => { c[k] = (c[k] ?? 0) + 1 }
  for (const r of res) for (const x of carriesBack(r)) {
    add('all')
    if (x.topAt >= 70) add('from the last third')
    if (x.low < 52.5) add('into the own half')
    if (x.oppMin >= 5) add('no opponent within 5 m')
    if (x.oppRun === null || x.oppRun >= 5) add('no opponent within 5 m on the way back')
    add(`by ${lineOf(x.slot)}`)
    add(`segs ${[...new Set(x.segs.map((s) => s.kind))].join(' > ')}`)
    const acts = x.segs.map((s) => s.act).filter((a): a is ProbeCarryAct => !!a)
    add(`acts ${[...new Set(acts.map(carryMove))].join(' | ')}`)
    let main: ProbeCarrySeg | null = null, mainBack = -Infinity
    for (const s of x.segs) { const b = (s.d0 ?? 0) - (s.d1 ?? 0); if (b > mainBack) { mainBack = b; main = s } }
    if (main) add(`main ${main.kind}[${main.act ? carryMove(main.act) : 'none'}]${main.told ? ' told' : ''}${main.nextA && main.nextA[0] === x.by[0] && main.nextA[1] === x.by[1] ? ' next a is holder' : ''}`)
    add(acts.every((a) => !!a.a && a.a[0] === x.by[0] && a.a[1] === x.by[1]) ? 'holder is a' : 'holder is not a')
  }
  return c
}

/** A stretch of live play is one with nothing drawn for longer than IDLE_S seconds; a shuffle is a run that turns back twice with no part in the play. */
export const IDLE_S = 3, IDLE_M = 10
/** The stretches of live play with nothing drawn longer than IDLE_S seconds. */
export const idleStretches = (r: ProbeResult): ProbeIdle[] => (r.idles ?? []).filter((x) => x.dur > IDLE_S)
/** The runs that turn back twice with no part in the play (a clone in his place in the shape). */
export const shuffles = (r: ProbeResult): ProbeTurn[] => (r.turns ?? []).filter((x) => !x.part)
/** The stretches and runs back of a scan's matches: the stretches longer than 3 s, the ball within 10 m, longer than 5 s, by their
 *  longest segment's kind and act, and holding the ball out and back; and the runs that turn back twice, in the shape, with both legs 5 m or
 *  more, in the play and with play stopped. */
export function stillCounts(res: ProbeResult[]) {
  const c: Record<string, number> = {}
  const add = (k: string) => { c[k] = (c[k] ?? 0) + 1 }
  let dead = 0
  for (const r of res) {
    for (const x of idleStretches(r)) {
      add('idle > 3 s')
      if (x.net < IDLE_M) add('idle > 3 s, the ball within 10 m')
      if (x.dur > 5) add('idle > 5 s')
      let main: ProbeIdle['segs'][number] | null = null
      for (const s of x.segs) if (!main || s.d > main.d) main = s
      if (main) add(`idle by ${main.kind} [${main.act ? carryMove(main.act) : 'none'}]`)
      if (x.segs.some((s) => s.hc)) add('idle held out and back')
    }
    for (const x of r.turns ?? []) {
      add('turned back twice')
      if (x.part) add('turned back twice, in the play')
    }
    for (const x of shuffles(r)) {
      add('turned back twice, in the shape')
      if (x.legs[0] >= 5 && x.legs[1] >= 5) add('turned back twice, in the shape, both legs 5 m or more')
    }
    dead += r.turnsDead ?? 0
  }
  if (dead) c['turned back twice, play stopped'] = dead
  return c
}

// ── the rules for a pass back and a switch of play (UI-476) ─────────────────────────────────────────────────────────
/** A clone's line from his slot: GK, DF, DM, MF, AM or FW. */
export const lineOf = (slot: string | null): string | null => (!slot ? null : slot === 'GK' ? 'GK' : slot.slice(1))
/** Metres along the pitch from the side's own goal line, from a depth given as a share of the pitch's length. */
const M_LONG = 105
/** The rules as the match page draws them: a forward's pass back at most SHORT_M metres long, never to the last line, and no more than PRESSED_SHARE
 *  of them with an opponent within FREE_M of where it ends; a full-back's ball to the far full-back only with no opponent within FREE_M of him or
 *  PATH_M of the ball's path; SW_DEG: a switch's angle. */
export const RULES = { SHORT_M: 20, FREE_M: 5, PATH_M: 5, SW_DEG: 15, PRESSED_SHARE: 0.1 }
const back3 = (p: ProbePass) => p.fromDepth !== null && p.toDepth !== null && (p.fromDepth - p.toDepth) * M_LONG >= 3
/** A ball played back from the FW line (the last fifth): a kept pass from there that ends 3 m or more nearer the side's own goal. */
export const fwLineBack = (p: ProbePass): boolean => kept(p) && p.fromDepth !== null && p.fromDepth >= 0.8 && back3(p)
/** A forward's pass back: a kept pass played by a clone in a FW slot that ends 3 m or more nearer the side's own goal; a kick-off, a cross and the
 *  ball laid into a shot (`pass`, the shooter's assist) are left out. */
export const fwdBack = (p: ProbePass): boolean => kept(p) && lineOf(p.bySlot) === 'FW' && back3(p) && p.prev !== 'kick' && p.type !== 'pass' && !p.type.startsWith('cross')
const lastLineSlot = (slot: string | null) => lineOf(slot) === 'DF' || lineOf(slot) === 'GK'
const fullBackSlot = (slot: string | null) => /^[LR]DF$/.test(slot ?? '')
/** A full-back's ball to the far full-back: a kept pass between the two full-backs' slots that crosses the middle in the own half, or the `box`
 *  pass (from the flank of the own last fifth, across or into the own box, to the far flank). */
export const fbAcross = (p: ProbePass): boolean => passKind(p) === 'box' || (kept(p) && fullBackSlot(p.bySlot) && fullBackSlot(p.recvSlot) && p.bySlot !== p.recvSlot &&
  (p.from.x < PITCH.CX) !== (p.to.x < PITCH.CX) && (p.fromDepth ?? 1) < 0.5 && (p.toDepth ?? 1) < 0.5)
/** UI-476: each forward's pass back that is not a mistake (WM-247). */
export const fwdBacks = (r: ProbeResult) => r.passes.filter((p) => fwdBack(p) && !p.act?.mk)
/** UI-476: each forward's pass back, not a mistake, longer than SHORT_M or to a DF or the keeper. */
export const longFwdBacks = (r: ProbeResult) => fwdBacks(r).filter((p) => p.len > RULES.SHORT_M + 0.5 || lastLineSlot(p.recvSlot))
/** UI-476: each forward's pass back, not a mistake, with an opponent within FREE_M of where it ends as it is played. */
export const pressedFwdBacks = (r: ProbeResult) => fwdBacks(r).filter((p) => (p.oppOnEnd0 ?? Infinity) < RULES.FREE_M)
/** Each forward's pass back against the rules: long, to the last line or pressed. */
export const badFwdBacks = (r: ProbeResult) => fwdBacks(r).filter((p) => longFwdBacks(r).includes(p) || pressedFwdBacks(r).includes(p))
/** UI-476: each full-back's ball to the far full-back, not a mistake, with an opponent within FREE_M of the passer or PATH_M of the ball's path as it is played. */
export const pressedFbAcross = (r: ProbeResult) => r.passes.filter((p) => fbAcross(p) && !p.act?.mk && ((p.oppOnBy ?? Infinity) < RULES.FREE_M || (p.oppOnPath ?? Infinity) < RULES.PATH_M))
/** A switch of play: a kept pass that moves the ball across half the pitch's width or more; forward on a diagonal when it gains more than 15° towards
 *  the other goal, backward when it loses more than 15°, square between. */
export const switchAngle = (p: ProbePass): number => Math.atan2(((p.toDepth ?? 0) - (p.fromDepth ?? 0)) * M_LONG, Math.abs(p.to.x - p.from.x)) * 180 / Math.PI
export function switchKind(p: ProbePass): 'forward' | 'square' | 'backward' | null {
  if (!kept(p) || p.fromDepth === null || p.toDepth === null) return null
  if (Math.abs(p.to.x - p.from.x) < PITCH.W / 2) return null
  const a = switchAngle(p)
  return a > RULES.SW_DEG ? 'forward' : a < -RULES.SW_DEG ? 'backward' : 'square'
}
/** UI-476: the switches of play of the matches, by kind. */
export function switchCounts(res: ProbeResult[]) {
  const c = { forward: 0, square: 0, backward: 0 }
  for (const r of res) for (const p of r.passes) { const k = switchKind(p); if (k) c[k]++ }
  return c
}
const bin = (v: number | null, edges: number[], names: string[]) => (v === null ? 'n/a' : names[edges.findIndex((e) => v < e)] ?? names.at(-1)!)
const OPP = (v: number | null) => bin(v, [2, 5, 10], ['<2 m', '2–5 m', '5–10 m', '10+ m'])
const LEN = (v: number) => bin(v, [10, 20, 35], ['<10 m', '10–20 m', '20–35 m', '35+ m'])
/** The counts of the three cases over a scan's matches: each case's total, the mistakes (WM-247) among them, and, for each pass not a mistake,
 *  its length, the receiver's line and the nearest opponent's distance to the passer, to the ball's path and to the receiver as the ball leaves
 *  and as it reaches him. */
export function ruleCounts(res: ProbeResult[]) {
  const out: Record<string, Record<string, number>> = {}
  const add = (k: string, sub: string) => { (out[k] ??= {})[sub] = (out[k][sub] ?? 0) + 1 }
  const tally = (k: string, p: ProbePass) => {
    add(k, 'all'); if (p.act?.mk) { add(k, 'mistake'); return }
    add(k, `len ${LEN(p.len)}`); add(k, `to ${lineOf(p.recvSlot)}`); add(k, `by ${lineOf(p.bySlot)}`); if (p.relay) add(k, 'relay leg')
    add(k, `opp-passer ${OPP(p.oppOnBy)}`); add(k, `opp-path ${OPP(p.oppOnPath)}`); add(k, `opp-recv0 ${OPP(p.oppOnRecv0)}`); add(k, `opp-end0 ${OPP(p.oppOnEnd0)}`); add(k, `opp-recv ${OPP(p.oppOnRecv)}`)
    if (p.prev === 'kick') add(k, 'kick-off')
    if (p.inPass) add(k, 'in-pass')
  }
  for (const r of res) for (const p of r.passes) {
    if (fwdBack(p)) { tally('fwdBack', p); if (lastLineSlot(p.recvSlot)) tally('fwdBack to the last line', p); if (!p.act?.mk && (p.len > RULES.SHORT_M + 0.5 || lastLineSlot(p.recvSlot) || (p.oppOnEnd0 ?? Infinity) < RULES.FREE_M)) tally('fwdBack against the rule', p) }
    if (fwLineBack(p)) tally('back from the FW line', p)
    if (fbAcross(p)) { tally('fbAcross', p); if (passKind(p) === 'box') add('fbAcross', 'box kind') }
    const sw = switchKind(p); if (sw) { tally('switch', p); tally(`switch ${sw}`, p); if (!p.act?.mk) add('switch', `angle ${bin(switchAngle(p), [-15, -5, 5.0001, 15.0001, 30.0001], ['<-15', '-15..-5', '-5..5', '5..15', '15..30', '>30'])}°`) }
    if (kept(p)) add('kept', 'all')
  }
  return out
}

// ── the page's foul probe (UI-3280): runs inside page3.html or index.html, standalone, on M[i] ─────────────
/** One foul drawn: who fouls whom, the challenges the fouler is drawn making and the times the clone fouled goes down, from 0.6 s before the whistle until the free kick or penalty is played. */
export interface ProbeFoul {
  t: number; p: number; at: number              // the minute, its added minutes, and the match's second
  fouler: string; fouled: string; restart: string | null; mode: string | null
  played: number | null                         // when the ball has gone 1 m from the spot; null when it never does
  poses: { kind: string; at: number; d: number }[]   // each challenge of the fouler: when it starts, and how far he then is from the clone fouled, in metres
  falls: { at: number; to: number }[]           // each time the clone fouled is on the ground
  again: { at: number; same: boolean } | null   // a foul drawn before the ball is played, and whether it is the same two clones'
  taken: boolean                                // the action the free kick or penalty starts ends in a foul as well
  hurt: boolean                                 // play stops before the restart because the clone fouled is hurt
  bad: string[]
}
export const FOUL_PROBE = String.raw`(i, dt = 1 / 60) => {
  selectMatch(i); setPlaying(false);
  const YM = 105 / 95, metres = (p, q) => Math.hypot(p.x - q.x, (p.y - q.y) * YM), same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
  const cn = (r) => m.apps[r[0]][r[1]].c, L = [];
  T.segs.forEach((s, j) => {
    if (s.type !== 'foul' || !s.fe.a || !s.fe.b) return;
    let q = j + 1; while (q < T.segs.length && ['card', 'stop'].includes(T.segs[q].type)) q++;
    const rs = T.segs[q] && T.segs[q].type === 'restart' ? T.segs[q] : null, end = rs ? rs.t1 + 8 : T.segs[q - 1].t1, r = m.rows[s.ri];
    L.push({ s, rs, end, fo: fig(s.fe.a), fd: fig(s.fe.b), pose: '', down: false, o: { t: r.t, p: r.p || 0, at: +s.t0.toFixed(2), fouler: cn(s.fe.a), fouled: cn(s.fe.b), restart: rs ? rs.kind : null, mode: rs ? rs.mode : null,
      played: null, poses: [], falls: [], again: null, taken: !!rs && rs.act.k === 'foul', hurt: T.segs.slice(j + 1, q).some((z) => z.inj && same(z.inj.a, s.fe.b)), bad: [] } });
  });
  const last = L.length ? Math.max(...L.map((x) => x.end)) : 0;
  while (tau < Math.min(T.total, last) - 1e-9) {
    const step = Math.min(dt, T.total - tau); tau = Math.min(T.total, tau + step); update(step);
    const now = T.segs[segIndex(tau)];
    for (const x of L) {
      if (tau < x.s.t0 - .6 || tau > x.end || x.o.played !== null) continue;
      if (x.rs && tau > x.rs.t0 + x.rs.gone && now !== x.s && !B.gone && metres(B, x.rs.spot) > 1) { x.o.played = +tau.toFixed(2); continue }
      if (!x.o.again && now.type === 'foul' && now.t0 > x.s.t0) x.o.again = { at: +now.t0.toFixed(2), same: same(now.fe.a, x.s.fe.a) && same(now.fe.b, x.s.fe.b) };
      const pose = x.fo.lungeT ? 'lunge' : x.fo.slideT ? 'slide' : x.fo.pushT ? 'push' : '', down = !!x.fd.lying;
      if (pose && pose !== x.pose) x.o.poses.push({ kind: pose, at: +tau.toFixed(2), d: +metres(x.fo, x.fd).toFixed(2) });
      if (down && !x.down) x.o.falls.push({ at: +tau.toFixed(2), to: 0 });
      if (down) x.o.falls[x.o.falls.length - 1].to = +tau.toFixed(2);
      x.pose = pose; x.down = down;
    }
  }
  for (const { o } of L) {
    if (o.poses.length > 1) o.bad.push(o.fouler + ' challenges ' + o.poses.length + ' times before the ' + (o.restart || 'whistle') + ' (' + o.poses.map((p) => p.kind + ' at ' + p.at).join(', ') + ')');
    if (o.falls.length > 1) o.bad.push(o.fouled + ' goes down ' + o.falls.length + ' times before the ' + (o.restart || 'whistle') + ' (' + o.falls.map((f) => f.at + '-' + f.to).join(', ') + ')');
    if (o.again) o.bad.push('another foul is drawn at ' + o.again.at + ', ' + (o.again.same ? 'the same two clones, ' : '') + 'before the ' + (o.restart || 'whistle') + ' is played');
  }
  return L.map((x) => x.o);
}`

// ── the page's restart probe (UI-1330): runs inside page3.html, standalone, on M[i] ─────────────
export const RESTART_PROBE = String.raw`(i) => {
  selectMatch(i); setPlaying(false);
  const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
  const slotOf = (f) => f ? m.slots[f.s][f.slot] : null;
  // a shot's how and, when another clone strikes it, his slot (the kicker of a kick-off that starts a shot)
  const actOf = (a) => a ? a.k + (a.sp ? ' ' + a.sp : '') + (a.how ? ' ' + a.how : '') + (a.sh && !same(a.sh, a.a) ? ' by ' + slotOf(fig(a.sh)) : '') : null;
  const out = [];
  for (let j = 0; j < T.segs.length; j++) {
    const sg = T.segs[j];
    const ko = sg.type === 'contest' && sg.kickoff;
    if (sg.type !== 'restart' && !ko) continue;
    const kind = ko ? 'kick-off' : sg.kind;
    const taker = ko ? ((sg.ko && sg.ko.a) || sg.koB || sg.ca || null) : sg.by;
    const row = m.rows[sg.ri] || {};
    const rec = { t: row.t || 0, p: row.p || 0, kind, mode: ko ? null : (sg.mode || null), slot: slotOf(fig(taker)), how: 'none', bad: false, seg: null, act: actOf(sg.act) };
    let who = null, how = 'none', seg = null;
    if (!ko && sg.dlv) {
      who = sg.dlv.recv || (sg.dlv.carry ? sg.by : null);
      how = sg.dlv.carry ? 'carry' : sg.dlv.th ? 'throw' : 'kick';
      seg = 'restart';
    } else if (ko && sg.ca && (sg.tk > 0 || !same(sg.ca, taker))) {
      who = sg.ca; how = 'kick'; seg = 'contest';
    } else {
      for (let q = j + 1; q < T.segs.length; q++) {
        const s = T.segs[q];
        if (s.ri !== sg.ri || s.n !== sg.n) break;
        if (s.type === 'contest') continue;
        if (s.type === 'travel' || s.type === 'pass' || s.type === 'cross') {
          if (s.carry) { who = s.carry; how = 'carry'; seg = s.type; break }
          if (s.recv) { who = s.recv; how = s.type === 'cross' ? 'cross' : 'pass'; seg = s.type; break }
        } else if (s.type === 'drib' && s.A) {
          who = s.A; how = s.anim === 'dribble' ? 'dribble' : 'drib'; seg = s.type; break;
        } else if (['shot', 'woodwork', 'block', 'save', 'out', 'goal', 'foul', 'flag', 'restart'].includes(s.type)) break;
      }
    }
    if (who) { rec.how = how; rec.seg = seg; rec.bad = same(who, taker); }
    out.push(rec);
  }
  return out;
}`
/** UI-1330: a restart of a seeded match: its minute `t` and added minute `p`, `kind` of restart, the page's `mode` for it, the taker's `slot`, `how` the ball first reaches a player after the taker plays it, `bad` true when that player is the taker himself, the segment type `seg` where that was found, and `act` the engine action's kind and set piece. */
export type ProbeRestart = { t: number; p: number; kind: string; mode: string | null; slot: string | null; how: string; bad: boolean; seg: string | null; act: string | null }

// ── the page's own-goal probe (UI-2501): runs inside page3.html, standalone, on M[i] ──────────────
// For each own goal of the match: the minute and the scoring side, the author the page is given (`act.og`), the touch into the net
// (the last `shot` segment of the action) and the pass or cross just before it that sets it up, the clone the page draws nearest the
// ball when the touch is played, the panel at the touch, the OWN GOAL banner and the scorers under the score; `bad` lists every check
// the page fails. Every page call the page may not offer is guarded, so the probe still returns what it could read.
export const OG_PROBE = String.raw`(i) => {
  selectMatch(i); setPlaying(false);
  const KY = 105 / 95, hM = (p, q) => Math.hypot(p.x - q.x, (p.y - q.y) * KY), r2 = (v) => +v.toFixed(2);
  const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
  const textOf = (id) => { const el = document.getElementById(id); return el ? (el.textContent || '') : ''; };
  const out = [];
  for (let j = 0; j < T.segs.length; j++) {
    const goalSeg = T.segs[j];
    if (!goalSeg || goalSeg.type !== 'goal') continue;
    const act = goalSeg.act;
    if (!act || act.k !== 'own-goal') continue;
    const row = (m.rows && m.rows[goalSeg.ri]) || {};
    const rec = { t: row.t || 0, p: row.p || 0, how: act.how ?? null, side: act.s, author: null, touch: null, dTouch: null, panel: null, banner: null, scorer: null, bad: [] };
    if (act.og) { try { rec.author = nameAt(act.og); } catch (e) { rec.author = null; } }
    else rec.bad.push('no author');
    // the action's segments before the goal: the last shot is the touch into the net, and the pass or cross just before it sets it up
    const actSegs = [];
    for (let q = 0; q < j; q++) {
      const s = T.segs[q];
      if (s && s.ri === goalSeg.ri && s.n === goalSeg.n) actSegs.push(s);
    }
    let touchSeg = null, touchAt = -1;
    for (let q = 0; q < actSegs.length; q++) if (actSegs[q].type === 'shot') { touchSeg = actSegs[q]; touchAt = q; }
    if (!touchSeg) rec.bad.push('no touch into the net');
    else {
      const prev = touchAt > 0 ? actSegs[touchAt - 1] : null;
      if (!prev || (prev.type !== 'pass' && prev.type !== 'cross') || !prev.to || !touchSeg.from || hM(prev.to, touchSeg.from) > 1.5) rec.bad.push('no cross or pass to the author');
      let inBox = false;
      try { inBox = !!inArea(touchSeg.from, oppGoalY(act.s)); } catch (e) { inBox = false; }
      if (!inBox) rec.bad.push('touched outside the box');
      // the clone the page draws nearest the ball at the touch
      try {
        jump(Math.max(0, touchSeg.t0 - 0.5));
        let guard = 0;
        while (tau < touchSeg.t0 - 1e-9 && guard++ < 600) { tau += 1 / 60; update(1 / 60); }
        let bf = null, bd = Infinity;
        for (const f of T.figs) {
          if (!f.vis || tau >= f.exitStart) continue;
          const d = hM(f, B);
          if (d < bd) { bd = d; bf = f; }
        }
        if (bf) {
          try { rec.touch = nameAt([bf.s, bf.k]); } catch (e) { rec.touch = null; }
          rec.dTouch = r2(bd);
          if (bf.s === act.s) rec.bad.push('an attacker strikes it');
          let authorFig = null;
          try { authorFig = act.og ? fig(act.og) : null; } catch (e) { authorFig = null; }
          if (!authorFig || bf !== authorFig || !same([bf.s, bf.k], act.og) || bd > 1.6) rec.bad.push("not the author's touch");
        } else rec.bad.push("not the author's touch");
      } catch (e) { rec.bad.push("not the author's touch"); }
      // the panel at the touch
      try {
        if (typeof panel === 'function') {
          lastPanel = '';
          panel(touchSeg);
          rec.panel = [textOf('k1'), textOf('n1'), textOf('k2'), textOf('n2')].join(' | ');
        }
      } catch (e) { rec.panel = null; }
      if (!rec.author || !rec.panel || !rec.panel.includes(rec.author)) rec.bad.push('the panel names no author');
    }
    // the banner of the goal
    try {
      if (typeof bannerText === 'function') {
        const bt = bannerText(goalSeg);
        if (typeof bt === 'string') rec.banner = bt;
        else if (Array.isArray(bt)) rec.banner = bt.join(' | ');
        else if (bt && typeof bt === 'object') rec.banner = String(bt.title ?? '') + ' | ' + String(bt.sub ?? '');
      }
    } catch (e) { rec.banner = null; }
    if (rec.banner === null) rec.bad.push('no banner text');
    else if (!rec.banner.includes('OWN GOAL') || !rec.author || !rec.banner.includes(rec.author)) rec.bad.push('the banner names no author');
    // the scorers under the score
    try { jump(goalSeg.t1); } catch (e) {}
    try { SG.sig = ''; } catch (e) {}
    try { if (typeof renderScorers === 'function') renderScorers(); } catch (e) {}
    try {
      const ol = document.getElementById('sg' + act.s);
      const lis = ol ? [...ol.querySelectorAll('li')] : [];
      let li = rec.author ? lis.find((el) => (el.textContent || '').includes(rec.author)) : null;
      if (!li) li = lis.find((el) => (el.getAttribute('data-k') || '').indexOf('og') === 0) || null;
      rec.scorer = li ? (li.textContent || '').trim() : null;
    } catch (e) { rec.scorer = null; }
    if (!rec.author || !rec.scorer || !rec.scorer.includes(rec.author) || !rec.scorer.includes('(o.g.)')) rec.bad.push('the scorers name no author with (o.g.)');
    out.push(rec);
  }
  return out;
}`
/** UI-2501: an own goal as the match page draws and names it: the minute `t` and added minute `p`, the shot's `how`, the
 *  scoring `side`, the `author`'s shown name, the clone drawn nearest the ball at the touch (`touch`) and his distance in metres
 *  (`dTouch`), the `panel` at the touch, the `banner`'s title and subtitle, the `scorer` line under the score, and `bad`: every check
 *  the page fails. */
export type ProbeOwnGoal = { t: number; p: number; how: string | null; side: number; author: string | null; touch: string | null; dTouch: number | null; panel: string | null; banner: string | null; scorer: string | null; bad: string[] }

// ── the page's deflection probe: runs inside page3.html, standalone, on M[i] ────────────────────
// For each shot that wins a corner (a shot wide or a free kick off the wall, `re === 'corner'`, or a rounded keeper's corner
// `rd === 'corner'`): the minute and added minute, the action's fields, the clone nearest the ball at its last touch and whether he
// is the goalkeeper, the ball's distance and crossing of the goal line, the corner's side, his fastest run in the 1.2 s before, the
// row's words and whether the row tells this action; `bad` lists every check the page fails. `force` sets the shot to the woodwork
// or to a penalty, or a corner won in the FW line to one won after going round the goalkeeper, before the match is built, so the
// drawing can be checked in each case.
export const DEFLECT_PROBE = String.raw`(i, force) => {
  const DT = 1 / 60, KY = 105 / 95, r2 = (v) => +v.toFixed(2);
  const hM = (p, q) => Math.hypot(p.x - q.x, (p.y - q.y) * KY);
  // where a clone plays the ball: a diving goalkeeper with his hands
  const reach = (f) => f.slot === 0 && f.dive > .5 ? { x: f.x + f.diveDir * reachL(f.diveDir), y: f.y } : f;
  const ballT = (t) => { const e = evalAt(t); return ballAt(e.seg, e.u) };
  if (force === 'woodwork') {
    for (const row of M[i].rows) for (const a of row.acts) if (a.k === 'wide' && a.re === 'corner') { a.ww = true; delete row.wood }
  } else if (force === 'penalty') {
    for (const row of M[i].rows) for (const a of row.acts) if (a.k === 'wide' && a.re === 'corner' && !a.rb && !a.oo && !a.rd) { a.sp = 'penalty'; a.how = 'penalty' }
  } else if (force === 'round') { // a corner won in open play in the FW line, off the opponent on the ball: won after going round the goalkeeper instead
    for (const row of M[i].rows) for (const a of row.acts) if (a.k === 'corner' && a.ts === a.s && a.z >= 12 && a.z < 15 && a.b && !a.sp && !a.rb && !a.oo) { a.oo = 'round'; a.rd = 'corner'; a.gk = [1 - a.s, 0] }
  }
  selectMatch(i); setPlaying(false);
  const out = [];
  for (let ri = 0; ri < m.rows.length; ri++) {
    const row = m.rows[ri];
    for (let n = 0; n < row.acts.length; n++) {
      const a = row.acts[n];
      const shotCorner = a.re === 'corner' && (a.k === 'wide' || a.k === 'blocked');
      if (!shotCorner && a.rd !== 'corner') continue;
      const segs = T.segs.filter((s) => s.ri === ri && s.n === n);
      const blk = segs.find((s) => s.type === 'block' && s.out === 'corner');
      let touch = blk ? blk.t0 : null;
      if (touch === null && a.rd === 'corner') {
        const tr = segs.find((s) => s.type === 'travel' && s.out === 'corner');
        if (tr) touch = tr.t0 + (tr.via ? (tr.vt || .3) : 0);
      }
      if (touch === null) { const shots = segs.filter((s) => s.type === 'shot'); if (shots.length) touch = shots[shots.length - 1].t0 }
      if (touch === null) continue;
      jump(Math.max(0, touch - 2));
      const hist = [];
      let guard = 0;
      while (tau < touch - 1e-9 && guard++ < 400) {
        const dt = Math.min(DT, touch - tau);
        tau += dt; update(dt);
        const fs = [];
        for (const f of T.figs) if (f.vis && tau < f.exitStart) fs.push({ s: f.s, k: f.k, x: f.x, y: f.y });
        hist.push({ t: tau, fs });
      }
      let tf = null, d = Infinity;
      for (const f of T.figs) if (f.vis && tau < f.exitStart) { const q = hM(reach(f), B); if (q < d) { d = q; tf = f } }
      let vmax = 0;
      if (tf) {
        const recent = hist.filter((h) => h.t >= touch - 1.2 - 1e-9);
        let prev = null;
        for (const h of recent) {
          const q = h.fs.find((x) => x.s === tf.s && x.k === tf.k);
          if (!q) { prev = null; continue }
          if (prev && h.t > prev.t + 1e-9) { const v = Math.hypot(q.x - prev.x, (q.y - prev.y) * KY) / (h.t - prev.t); if (v > vmax) vmax = v }
          prev = { x: q.x, y: q.y, t: h.t };
        }
      }
      const gy = oppGoalY(a.s), past = gy === 0 ? -1 : 1;
      const beyond = (b) => (b.y - gy) * past > 0;
      let prevT = touch, prevB = ballT(touch), cross = null, xCross = null;
      if (beyond(prevB)) { xCross = prevB.x; cross = Math.abs(xCross - CX) - GW / 2 }
      else for (let t = touch + DT; t <= Math.min(T.total, touch + 8) + 1e-9; t += DT) {
        const b = ballT(t);
        if (b.gone) break;
        if (beyond(b)) {
          let lo = prevT, hi = t;
          for (let j = 0; j < 20; j++) { const md = (lo + hi) / 2; if (beyond(ballT(md))) hi = md; else lo = md }
          xCross = ballT(hi).x;
          cross = Math.abs(xCross - CX) - GW / 2;
          break;
        }
        prevT = t; prevB = b;
      }
      let cornerSpot = null;
      for (const sg of T.segs) {
        if (sg.t0 < touch - 1e-6) continue;
        if (sg.type === 'restart' && sg.kind === 'corner') { cornerSpot = sg.spot; break }
        if (sg.type === 'post' || sg.type === 'kick') { cornerSpot = toField(a.s, 1, ZLANE[a.tz] === 0 ? 0 : 1); break } // the half ends before the corner is taken: its flag from the record's zone
      }
      const sideOk = cross !== null && cornerSpot !== null && ((xCross < CX) === (cornerSpot.x < CX));
      const gk = !!tf && tf.slot === 0;
      const bad = [];
      if (tf && tf.s === a.ts) bad.push('last touched by the side that takes the corner');
      if (!tf || d > 1.6) bad.push('nobody at the ball');
      if (cross === null || cross <= 0.3) bad.push('through the goal');
      if (a.k === 'wide') {
        if (!sideOk) bad.push('out on the other side from the corner');
        if ((a.ww || a.sp === 'penalty') && !gk && !a.rd && a.oo !== 'round') bad.push('not the goalkeeper');
        if (tf && !gk && vmax > RUSH_MAX * PACE * (105 / 95) * 1.05) bad.push('he runs too fast');
        if (row.fa === n && !force && row.acts.filter((x, j) => j !== n && x.k === 'wide').length === 0 && /\bwide\b|\bover\b|no danger|off target|into the stand|wasted|cannot find the target|misses/i.test(row.text || '')) bad.push('told as wide');
      }
      out.push({ t: row.t, p: row.p || 0, k: a.k, ww: !!a.ww, oo: a.oo ?? null, rd: a.rd ?? null, sp: a.sp ?? null, how: a.how ?? null,
        toucher: tf ? nameAt([tf.s, tf.k]) : null, gk, side: tf ? tf.s : null, d: tf ? r2(d) : null, cross: cross === null ? null : r2(cross), sideOk, vmax: r2(vmax),
        text: row.text || '', told: row.fa === n, bad });
    }
  }
  return out;
}`
/** A shot that wins a corner as the match page draws and tells it: its minute `t` and added minute `p`, its kind `k`, `ww`,
 *  `oo`, `rd`, `sp`, `how`, the clone nearest the ball at the last touch (`toucher`, his `gk` slot and `side`), his distance in
 *  metres (`d`), how far outside the goal the ball crosses the line (`cross`, |x − CX| − GW/2, null when it never does), whether
 *  it crosses on the corner's side (`sideOk`), his fastest run in m/s over the 1.2 s before (`vmax`), the row's `text`, whether
 *  the row tells this action (`told`), and `bad`: every check the page fails. */
export type ProbeDeflection = { t: number; p: number; k: string; ww: boolean; oo: string | null; rd: string | null; sp: string | null; how: string | null; toucher: string | null; gk: boolean; side: number | null; d: number | null; cross: number | null; sideOk: boolean; vmax: number; text: string; told: boolean; bad: string[] }
