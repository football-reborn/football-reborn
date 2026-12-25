// ── loop ──
const FT = []; let lastNow = performance.now();
window.__frameStats = (reset) => { const d = FT.slice(1); if (reset) FT.length = 0; if (!d.length) return null; const s = [...d].sort((a, b) => a - b); return { n: d.length, avg: d.reduce((a, b) => a + b, 0) / d.length, p95: s[Math.floor(s.length * .95)], max: s[s.length - 1] } };
window.__state = () => ({ tau, total: T.total, playing, speed, seg: curSeg && curSeg.type, minute: m.rows[curSeg.ri].t, mode, cam: { x: +cam.x.toFixed(1), y: +cam.y.toFixed(1), s: +cam.s.toFixed(2) } });
window.__seek = (t) => { jump(t); };
// the changes on the fourth official's board now: the side, the clone going off and the one coming on, by the names shown
window.__calls = () => (T && T.calls ? T.calls.filter((c) => tau >= c.t0 && tau < c.end).map((c) => ({ s: c.s, out: nameOf(c.b), on: c.on ? c.on[mode] || '' : '' })) : []);
// the names drawn in the last frame and the full-screen key's box, in the canvas's CSS px; and where the name of a clone standing
// under the key itself would go
const boxOf = (b) => (b ? { left: b.x, top: b.y, right: b.x + b.w, bottom: b.y + b.h } : null);
window.__labels = () => ({ key: boxOf(keyBox), boxes: lastLabels.map(boxOf) });
window.__labelSpot = () => { const k = keyBox, w = 96, h = 22, ax = k.x + k.w / 2, foot = k.y + k.h * .8; const p = placeLabel(ax, foot - 30, foot, w, h, []); return { key: boxOf(k), box: boxOf({ x: p.x, y: p.y, w, h }) } };
// where each keeper and each goal shows on the canvas, whether the ends are changed, and the rule at the minutes either side of each change
window.__ends = () => ({ flip: FLIP ? 1 : 0, at: [45, 46, 90, 105, 106, 120].map(endsAt),
  keepers: [0, 1].map((sd) => { const f = keeperOf(sd, tau); if (!f) return null; const p = proj(f.x, f.y); return { x: p.x, y: p.y } }),
  goals: [proj0(CX, 0), proj0(CX, H)].map((p) => ({ x: p.x, y: p.y })) });
function frame(now) {
  const dtR = Math.min(.05, (now - lastNow) / 1000); FT.push(now - lastNow); if (FT.length > 2000) FT.shift(); lastNow = now;
  let rate = 1; const was = tau, run = playing;
  if (playing) { const seg = T.segs[segIndex(tau)], lim = HOSTED ? HOST.limit() : T.total; rate = (seg.hold ? Math.min(speed, 2) : speed) * HOST.k; tau += dtR * rate; if (tau >= lim) { tau = lim; if (!HOSTED || HOST.end) setPlaying(false) } } // hosted, the page waits at the last minute played, or at a stop's moment
  if (tau > liveT) liveT = tau;
  if (run) { if (HOST.k > 1) for (let left = dtR * rate; left > 1e-9; left -= .25) update(Math.min(.25, left)); else update(dtR * rate) } // a test's pace: in steps a clone can take
  if (HOSTED) HOST.tick(); // paused, the clones, the ball, the keepers and the referee keep the frame they have, poses and strides included
  if (SND.ac) { sndEvents(was, tau); sndFrame(curSeg, curU, rate) }
  flipEnds();
  updateCamera(dtR, rate);
  if (NAMES.active()) dirty = Math.max(dirty, 2); // the switch's repaint runs on its own clock, then two frames more
  const moving = playing || dirty > 0 || Math.abs(cam.vx) + Math.abs(cam.vy) > .005 || Math.abs(cam.vl) > .0005;
  if (HOST.hush > 0) HOST.hush--; else if (moving) { draw(); if (dirty > 0) dirty-- }
  updateUI();
  requestAnimationFrame(frame);
}
// ── the clones' names as keys (hosted) ──
// what takes a tap of its own: a name never takes it
const CK_CONTROLS = 'button, a, input, canvas, #list, [role="tab"], #endSheet, .told';
const ckRects = (el) => {
  const range = document.createRange(); range.selectNodeContents(el);
  return [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
};
// whether the name shows at its text's point nearest (x, y): not scrolled under the page's head nor out of a column that scrolls
function ckShows(el, rect, x, y) {
  const at = (v, a, b) => Math.min(Math.max(v, a + 1), b - 1);
  const top = document.elementFromPoint(at(x, rect.left, rect.right), at(y, rect.top, rect.bottom));
  return !!top && el.contains(top);
}
// the name key whose 44 px tap area holds (x, y); among them the nearest text, then the nearest centre
function ckAt(x, y) {
  let best = null, bestD = Infinity, bestC = Infinity;
  for (const el of document.querySelectorAll('.ck')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    const rects = ckRects(el);
    if (!rects.length) continue;
    let holds = false, d = Infinity, c = Infinity;
    for (const r of rects) {
      const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
      const halfW = Math.max(22, r.width / 2), halfH = Math.max(22, r.height / 2);
      if (x < cx - halfW || x > cx + halfW || y < cy - halfH || y > cy + halfH || !ckShows(el, r, x, y)) continue;
      holds = true;
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      d = Math.min(d, dx * dx + dy * dy);
      c = Math.min(c, (x - cx) * (x - cx) + (y - cy) * (y - cy));
    }
    if (!holds) continue;
    if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && c < bestC)) { best = el; bestD = d; bestC = c }
  }
  return best;
}
function openCk(el, cloneId) {
  const id = cloneId ?? Number(el.dataset.clone);
  if (Number.isFinite(id)) HOST.ask({ fr: 'clone', cloneId: id }, el);
}
// ── hosted in the game ──
// The game's chronicle screen holds this page in a frame of its own origin and sends the followed match: { fr: 'match' } with the minutes
// played so far, then { fr: 'rows' } with each minute the engine plays and the clones on the sheet, `end` once the match is over. The page
// plays each minute as it comes, waits at the last one, and tells the host which minute it shows and whether it waits ({ fr: 'at' }): the
// host keeps the engine a minute ahead, and opens the stop sheet of the match's own stops or the result once the page has shown the
// last minute played. Stop pauses the page at the tap and goes to the host, which opens the user's stop sheet at once;
// { fr: 'resume' } plays the page on from where it paused. The page has no Result (the choice not to watch is the pre-match's), and
// a match the user left midway comes back with `at`, the row the page showed, where it plays on. The names switch's mode is the host's, and the host keeps the screen on.
// while the engine holds for a stop of the match's own (`hold`), the page waits at the end of the action that caused it, which
// is when it says it waits; the same match sent again with `again` (new places at the stop) is built again where the page stood.
// The page speaks to the host with an event on its frame (`fr-page`), which the host reads in the same task (the stop sheet
// opens before the next frame is drawn; a message would wait behind the frames the page draws meanwhile); `ready` stays a message,
// since the host listens for it before the screen exists.
// End's choice goes to the host as { fr: 'end', to: 'half' | 'full' }; the host plays the engine on and sends the minutes it played
// with `land`, and the page stands at the point chosen (endLand). `half` in `match` and `rows` says whether the engine may still play to
// half-time (it has not played past the half-time stop).
// a clone's name, a manager's or the referee's key asks the host to open his card through HOST.ask, which pauses the page and keeps
// what the clock was and which key asked it; the host answers { fr: 'card' } when the card has closed or did not open, and the page then
// plays on from the same moment when it was playing and Stop is not pressed, and gives the key its focus back. { fr: 'card' } with no card
// asked does nothing.
const HOST = {
  end: false, hold: false, half: true, k: 1, at: '', started: false, quiet: false, hush: 0, card: null,
  LEAD: 1.5, // the seconds before the built minutes run out at which the page asks for the next minute
  // how far the page may play: the minutes built, or, while the engine holds for a stop of the match's own, that stop's moment in
  // its minute (buildMatch's T.holds: the red card shown, the injured clone down, the interval's whistle), just before the next action
  limit() { const h = HOST.hold && T ? T.holds[T.built - 1] : undefined; return h === undefined || h >= T.total ? T.total : Math.max(T.mstart[T.built - 1], h - 1e-4) },
  /** Where the page stands in its row, so that the same match rebuilt (a change of places at a stop) stands at the same point. */
  place() { const ri = curSeg ? curSeg.ri : 0, h = T.holds[ri]; return { ri, at: h !== undefined && Math.abs(tau - Math.min(T.total, h)) < 2e-4 ? null : tau - T.mstart[ri] } },
  post(msg) { if (frameElement) frameElement.dispatchEvent(new CustomEvent('fr-page', { detail: msg })) },
  // a card asked from the page pauses the clock and keeps what it was and which key asked it
  ask(msg, el) {
    if (HOST.card) return;
    const box = msg.fr === 'clone' && el && el.closest ? el.closest('#xi0,#xi1,#sg0,#sg1,#n1,#n2') : null;
    const back = msg.fr === 'clone'
      ? { box: box ? box.id : '', clone: String(msg.cloneId) }
      : { testid: el ? el.dataset.testid || '' : '', club: el ? el.dataset.club : undefined, code: el ? el.dataset.code : undefined };
    HOST.card = { was: playing, back };
    setPlaying(false);
    HOST.post(msg);
  },
  // the key that asked for the card, found again after the page redrew its names
  keyAgain(back) {
    if (!back) return null;
    if (back.clone !== undefined) {
      const box = back.box ? $(back.box) : null; if (!box) return null;
      if (box.dataset.testid === 'name-key' && box.dataset.clone === back.clone) return box;
      return box.querySelector(`[data-testid="name-key"][data-clone="${back.clone}"]`);
    }
    if (!back.testid) return null;
    let sel = `[data-testid="${back.testid}"]`;
    if (back.club !== undefined) sel += `[data-club="${back.club}"]`;
    else if (back.code !== undefined) sel += `[data-code="${back.code}"]`;
    return document.querySelector(sel);
  },
  listen() {
    $('tabs').hidden = true; $('stop').hidden = false; // the game follows one match: Changes takes the match tabs' place. No Back; the
    // phone's back gesture leaves the match on screen (the host keeps a history entry for it)
    // Stop answers the press, since the click waits behind the frame the page draws meanwhile; the click stays for a key. The
    // frame after the press draws the host's sheet and not the pitch, which the pause leaves as it is; the pitch is drawn on the next
    const stop = () => { if (HOST.pressed('stop')) return; HOST.press('stop', true); setPlaying(false); HOST.hush = 1; HOST.post({ fr: 'stop' }) };
    $('stop').addEventListener('pointerdown', (e) => { if (e.isPrimary && e.button === 0) stop() });
    $('stop').onclick = stop;
    // a name key's tap area is worked out by geometry; pointerdown keeps its clone, since the names beside the pitch can change
    let ckDown = null;
    const ckGivesUp = (target) => target instanceof Element && !!target.closest(CK_CONTROLS);
    document.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return;
      ckDown = null;
      if (ckGivesUp(e.target)) return;
      const el = ckAt(e.clientX, e.clientY);
      if (el) ckDown = { cloneId: el.dataset.clone, el, box: (el.closest('#xi0,#xi1,#sg0,#sg1,#n1,#n2') || {}).id || '' };
    }, true);
    document.addEventListener('click', (e) => {
      const down = ckDown; ckDown = null;
      if (ckGivesUp(e.target)) return;
      if (e.detail === 0) {
        const el = e.target instanceof Element ? e.target.closest('.ck') : null;
        if (el) openCk(el);
        return;
      }
      if (!down) return;
      const el = down.el && down.el.isConnected ? down.el : (down.box ? $(down.box) : null);
      openCk(el || document.body, Number(down.cloneId));
    }, true);
    addEventListener('message', (e) => { if (e.source === parent && e.origin === location.origin && e.data && e.data.fr) HOST.take(e.data) });
    // an exception in the page (a minute it cannot build, the frame's loop) goes to the host, which says so and offers to load the page again
    addEventListener('error', (e) => HOST.post({ fr: 'fault', reason: String(e.message || 'error') }));
    addEventListener('unhandledrejection', (e) => HOST.post({ fr: 'fault', reason: String((e.reason && e.reason.message) || e.reason) }));
    parent.postMessage({ fr: 'ready' }, location.origin);
  },
  pressed: (id) => $(id).getAttribute('aria-pressed') === 'true',
  press(id, on) { $(id).setAttribute('aria-pressed', String(on)); $(id).classList.toggle('on', on) }, // pressed as a match tab is chosen
  // a clone's look under Legends: his legend's, the values the pack lacks drawn from his name (the sample page's build does the same)
  app(ap) { if (!ap.look) ap.look = E_LOOK.lookOf(ap.c, ap.lv); return ap },
  take(d) {
    if (d.fr === 'match') {
      const x = d.match, { kit, ref } = E_KITS.matchKit(x.clubs[0], x.clubs[1]);
      x.kit = kit; x.ref = ref; x.apps.forEach((list) => list.forEach(HOST.app));
      // the same match rebuilt at a stop (new places) stands where the page stood, paused or held, with Stop as it was
      const again = d.again && T && HOST.started ? { ...HOST.place(), playing, pressed: HOST.pressed('stop') } : null;
      HOST.end = !!d.end; HOST.hold = !!d.hold; HOST.half = d.half !== false; HOST.k = d.pace ? SPM * 1000 / d.pace : 1; HOST.at = ''; HOST.id = d.id; // the match's number, said with each minute shown
      if (!again) { END.to = null; $('end').disabled = false; endSheet(false) } // another match (the date's cup match after End) starts with End free
      M[0] = x; HOST.quiet = true; setMode(d.legends ? 'l' : 'c'); HOST.quiet = false;
      selectMatch(0);
      if (!HOST.started) { HOST.started = true; layout(); requestAnimationFrame(frame) }
      if (again) {
        const ri = Math.min(again.ri, T.built - 1), end = ri + 1 < T.built ? T.mstart[ri + 1] : T.total;
        HOST.press('stop', again.pressed);
        if (again.playing) setPlaying(true);
        jump(again.at === null ? T.holds[ri] ?? end : Math.min(T.mstart[ri] + again.at, end));
        return;
      }
      HOST.press('stop', false);
      if (d.at > 0) jump(T.mstart[Math.min(d.at, T.built - 1)]); // a match left midway plays on from the row it showed
      setPlaying(true); autoFull();
      if (statsHeld) { statsHeld = false; sayTab(true) } // Statistics tapped before the match arrived
      if (soundOn && !soundStarted) setTimeout(() => { if (soundOn && !soundStarted) startSound() }, 0); // the sound starts with the match
    } else if (d.fr === 'rows' && T) {
      d.apps.forEach((list, s) => list.forEach((ap, k) => { m.apps[s][k] = HOST.app(ap) }));
      m.rows.push(...d.rows); HOST.end = !!d.end; HOST.hold = !!d.hold; HOST.half = d.half !== false;
      T.grow(); T.lines.forEach((e, j) => { e.i = j }); crowdPlan(); kickPlan(); dirty = 3;
      if (d.land) endLand(); // End's run has played to the point chosen
    } else if (d.fr === 'card') { // the card closed or did not open: play on from the same moment and give the key its focus back
      const c = HOST.card;
      if (c) {
        HOST.card = null;
        if (c.was && !HOST.pressed('stop')) setPlaying(true);
        const el = HOST.keyAgain(c.back);
        if (el) el.focus({ preventScroll: true });
      }
    } else if (d.fr === 'resume') { HOST.press('stop', false); setPlaying(true) }
    else if (d.fr === 'sponsors') setSponsors(d)
    else if (d.fr === 'names' && (d.legends ? 'l' : 'c') !== mode) { HOST.quiet = true; setMode(d.legends ? 'l' : 'c', true); HOST.quiet = false }
    else if (d.fr === 'full' && !d.on && full) { setFull(false); if (shortLand()) fullLeft = true } // the browser's full screen left (the back gesture)
  },
  tick() { // the minute shown, whether the page waits for the next, and how many minutes it wants: the one after those built, and
    // the one after that when the built minutes run out within LEAD seconds, so that the next minute can be built
    const ri = curSeg ? curSeg.ri : 0, r = m.rows[ri], wait = tau >= HOST.limit() - 1e-6;
    // the score is part of the key, so a goal shown later in the same minute (a step to the end of the last minute built) is told
    const g = scoreAt(tau), want = T.built + (T.total - tau < HOST.LEAD * speed * HOST.k ? 2 : 1), key = `${ri}|${wait}|${want}|${g[0]}|${g[1]}`;
    if (key !== HOST.at) { HOST.at = key; HOST.post({ fr: 'at', ri, t: r.t, p: r.p, rows: m.rows.length, want, wait, g, id: HOST.id }) }
  },
};
if (!HOSTED) setMode(mode);
// ── the pitch full screen. The key puts the canvas over the whole screen, the score and the minute along its top edge, Play, the speeds,
// Stop along its bottom edge (the key that leaves on the pitch's bottom-right corner, above it); hosted, the game asks the browser for the whole screen (its sheets show over the
// pitch) and locks no orientation, so the full screen turns with the device and is laid out again for its shape. A phone held in landscape, under 500 px high, is
// put full screen by itself, until its key leaves; that one leaves when the phone is turned upright, while one asked with the key stays ──
let full = false, fullAuto = false, fullLeft = false;
const shortLand = () => window.innerWidth > window.innerHeight && window.innerHeight < 500 && window.matchMedia('(pointer:coarse)').matches;
function setFull(on, auto) {
  if (on === full) return; full = on; fullAuto = on && !!auto;
  document.body.classList.toggle('full', on);
  const k = $('full'); // the key stays on the pitch's bottom-right corner
  k.setAttribute('aria-pressed', String(on)); k.setAttribute('aria-label', on ? tr('Leave full screen') : tr('Full screen')); k.title = k.getAttribute('aria-label');
  k.querySelector('path').setAttribute('d', on ? 'M5 1h2v6H1V5h4zM11 1h2v4h4v2h-6zM1 11h6v6H5v-4H1zM11 11h6v2h-4v4h-2z' : 'M1 1h6v2H3v4H1zM11 1h6v6h-2V3h-4zM1 11h2v4h4v2H1zM15 11h2v6h-6v-2h4z');
  if (HOSTED) HOST.post({ fr: 'full', on, auto: !!auto });
  else if (!auto) { try { if (on && !document.fullscreenElement) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {}) } catch (e) {} }
  layout(); // before the match has arrived too, so the key takes its corner and Changes, moved into the controls, does not cover it
}
function autoFull() { if (!T) return; if (shortLand()) { if (!full && !fullLeft) setFull(true, true) } else { fullLeft = false; if (full && fullAuto) setFull(false) } }
$('full').onclick = () => { if (full) { setFull(false); if (shortLand()) fullLeft = true } else setFull(true) };
if (!HOSTED) document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && full && !fullAuto) setFull(false) });
// Re-layout on a real change of size: a browser bar that slides in and out changes the height by a little and is ignored, except over
// the whole screen, where the canvas follows the screen exactly
let lastLayout = { w: 0, h: 0 }, resizeTimer = 0;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { autoFull(); if (full || window.innerWidth !== lastLayout.w || Math.abs(window.innerHeight - lastLayout.h) > 90) layout() }, 120) });
cv.addEventListener('contextrestored', () => { dirty = 3 }); // a canvas the browser dropped under memory pressure is drawn again at once
if (!HOSTED) { selectMatch(0); layout(); autoFull() }
if (document.fonts && document.fonts.load) document.fonts.load(`600 16px Saira`).then(() => { widthCache.clear(); if (T) fitSay(); for (const id of ['hn', 'an']) delete $(id).dataset.fit; fitClubs(); dirty = 3 }).catch(() => {});
if (HOSTED) HOST.listen(); else requestAnimationFrame(frame);
