// ── layout ──
const sayBox = $('sayBox'), sayP = $('say'), sayMin = $('sayMin'), matchLive = $('matchLive');
function layout(keepCam = false) { // keepCam: the head changed height, so the camera goes on from where it was
  fitClubs();
  const land = window.matchMedia('(min-width:1000px) and (orientation:landscape)').matches;
  const stageW = statBox.parentElement.clientWidth;
  const wrapW = $('pw').clientWidth || stageW, vh = window.innerHeight; phone = window.innerWidth < 700;
  document.documentElement.style.setProperty('--toph', document.querySelector('.top').offsetHeight + 'px');
  const base = phone ? 17 : 22, rows = phone ? 3 : 2, sayH = Math.round(base * 1.3 * rows) + 16; sayBox.style.fontSize = base + 'px'; sayBox.style.height = sayH + 'px';
  let used = document.querySelector('.top').offsetHeight + $('sayTabs').offsetHeight + $('duel').offsetHeight + document.querySelector('.ctl').offsetHeight + 30;
  const pMin = phone ? 300 : 280, pMax = phone ? 700 : Math.min(1000, Math.round(wrapW * 1.15)); // the two-row band and the scorers row still leave the band on the first screen
  if (!statBox.hidden && !full) { // outside full screen the statistics stand in the pitch's place, at least as tall as the pitch and the commentary would be, with every row shown and nothing scrolling inside them
    statBox.classList.toggle('two', stageW >= 560); // from 560 px the statistics stand in two columns, all twenty rows and no All statistics key
    statList.style.gridTemplateRows = stageW >= 560 ? `repeat(${Math.ceil(STAT_ROWS.length / 2)}, auto)` : ''; statList.style.gridAutoFlow = stageW >= 560 ? 'column' : '';
    statBox.style.height = 'auto'; statBox.style.overflow = 'visible';
    const pitchH = clamp(vh - used - sayH, pMin, pMax);
    statBox.style.minHeight = Math.round(pitchH + sayH) + 'px';
    lastLayout = { w: window.innerWidth, h: window.innerHeight }; // the size the statistics were laid out at, so a later resize back to the pitch's size lays them out again
    return; // the pitch is not drawn, so the canvas, the camera and the full-screen key's box stay as they were
  }
  used += sayH;
  cssW = Math.floor(wrapW); cssH = Math.floor(clamp(vh - used, pMin, pMax)); // the pitch takes the rest of the first screen
  padT = padB = 0;
  if (full) { cssW = window.innerWidth; cssH = vh; padT = document.querySelector('.top').offsetHeight; padB = document.querySelector('.ctl').offsetHeight } // full screen
  else if (window.matchMedia('(max-height:499px)').matches) cssH = Math.max(160, vh - document.querySelector('.top').offsetHeight - document.querySelector('.ctl').offsetHeight - 14); // the one-line head, then the pitch and its keys on the first screen
  midY = (cssH + padT - padB) / 2; $('pw').style.setProperty('--padt', padT + 'px'); $('pw').style.setProperty('--padb', padB + 'px');
  DPR = Math.min(2, window.devicePixelRatio || 1);
  cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px'; cv.width = Math.round(cssW * DPR); cv.height = Math.round(cssH * DPR);
  cam.sMin = clamp(cssW / (phone ? 56 : 70), 5.5, 8.5); cam.sMax = clamp(cssW / (phone ? 30 : 36), 10.5, 14); // on a large canvas the zoom stops at a figure size, so enough of the pitch stays in view
  widthCache.clear(); fitSay(); fitMarks(); if (!keepCam) camSnap = true; dirty = 3; lastLayout = { w: window.innerWidth, h: window.innerHeight };
  // the box every clone's name keeps clear of is the full-screen key's and the zones key's when shown, with the same 4 px margin
  const fr = $('full').getBoundingClientRect(), zr = $('zone').getBoundingClientRect(), cr = cv.getBoundingClientRect();
  let x0 = fr.left, y0 = fr.top, x1 = fr.right, y1 = fr.bottom;
  if (zr.width > 0) { x0 = Math.min(x0, zr.left); y0 = Math.min(y0, zr.top); x1 = Math.max(x1, zr.right); y1 = Math.max(y1, zr.bottom) }
  keyBox = fr.width ? { x: x0 - cr.left - 4, y: y0 - cr.top - 4, w: x1 - x0 + 8, h: y1 - y0 + 8 } : null;
  // a row scrolled into view stops above the sticky keys' band, not under it
  document.documentElement.style.scrollPaddingBottom = full ? '' : document.querySelector('.ctl').offsetHeight + 'px';
}
function fitSay() {
  const base = parseFloat(sayBox.style.fontSize) || 18; let fs = base; sayP.style.fontSize = fs + 'px';
  while (sayP.scrollHeight > sayBox.clientHeight - 14 && fs > 11) { fs -= 1; sayP.style.fontSize = fs + 'px' }
  sayMin.style.fontSize = fs + 'px';
}

// ── the match statistics, each side's totals after the last action played up to the moment on screen (the export's `st`, in the
// order of `statKeys`); home on the left, away on the right ──
const statBox = $('statBox'), statList = $('statList');
const STAT_ROWS = [ // [label, the export's key, how it shows]: a count; 'share', the side's share of the two; 'done', completed with the share of attempts
  ['Possession', 'possession', 'share'], ['Goals', 'goals'], ['Shots', 'shots'], ['Shots on target', 'onTarget'], ['Shots off target', 'offTarget'],
  ['Blocked by the wall', 'blocked'], ['Hit the woodwork', 'woodwork'], ['Goalkeeper saves', 'saves'],
  ['Passes attempted', 'passes'], ['Passes completed', 'passesCompleted', 'done', 'passes'], ['Long passes attempted', 'longPasses'], ['Long passes completed', 'longPassesCompleted'],
  ['Dribbles attempted', 'takeOns'], ['Dribbles completed', 'takeOnsWon'], ['Corners', 'corners'], ['Fouls committed', 'fouls'], ['Yellow cards', 'yellows'], ['Red cards', 'reds'], ['Caught offside', 'offsides'],
  ['Counter-attacks', 'counters'],
];
// the ten main statistics a phone shows first; the other rows carry data-more until All statistics is tapped
const STAT_MAIN = new Set(['possession', 'shots', 'onTarget', 'saves', 'passesCompleted', 'corners', 'fouls', 'offsides', 'yellows', 'reds']);
let statIdx = -2; // the entry of T.stats on screen; -1 before the first action, -2 to draw again
function statIdxAt(t) { const L = T.stats; let lo = 0, hi = L.length - 1, idx = -1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (L[mid].tau <= t + 1e-6) { idx = mid; lo = mid + 1 } else hi = mid - 1 } return idx }
function buildStats() { // one row a statistic, with a bar for possession (one bar split between the sides) and for the passes completed (each side's share of its passes)
  statList.innerHTML = STAT_ROWS.map(([label, k, how]) => `<li data-k="${k}"${STAT_MAIN.has(k) ? '' : ' data-more'}><span class="v h"></span><span class="l">${esc(tr(label))}</span><span class="v a"></span>` +
    (how === 'share' ? `<span class="bar split"><i style="background:${kitOf(0).mark}"></i><i style="background:${kitOf(1).mark}"></i></span>`
      : how === 'done' ? `<span class="bar"><span><i style="background:${kitOf(0).mark}"></i></span><span><i style="background:${kitOf(1).mark}"></i></span></span>` : '') + '</li>').join('');
  statIdx = -2;
}
function renderStats() {
  if (statBox.hidden) return;
  const i = statIdxAt(tau); if (i === statIdx) return; statIdx = i;
  const st = i >= 0 ? T.stats[i].st : null, K = m.statKeys || [], val = (s, k) => st ? st[s][K.indexOf(k)] : 0;
  STAT_ROWS.forEach(([, k, how, of], j) => {
    const li = statList.children[j], [h, a] = li.querySelectorAll('.v'), v = [val(0, k), val(1, k)];
    if (how === 'share') {
      const sum = v[0] + v[1], p0 = sum ? Math.round(100 * v[0] / sum) : 50, p = [p0, 100 - p0];
      h.textContent = p[0] + '%'; a.textContent = p[1] + '%';
      const [b0, b1] = li.querySelectorAll('.bar i'); b0.style.flex = `${sum ? v[0] / sum : .5} 1 0`; b1.style.flex = `${sum ? v[1] / sum : .5} 1 0`;
    } else if (how === 'done') {
      const n = [val(0, of), val(1, of)], p = n.map((x, s) => x ? Math.round(100 * v[s] / x) : null);
      h.innerHTML = `<b>${v[0]}</b>${p[0] === null ? '' : `<small>${p[0]}%</small>`}`; a.innerHTML = `${p[1] === null ? '' : `<small>${p[1]}%</small>`}<b>${v[1]}</b>`;
      li.querySelectorAll('.bar i').forEach((b, s) => { b.style.width = (n[s] ? 100 * v[s] / n[s] : 0) + '%' });
    } else { h.textContent = v[0]; a.textContent = v[1] }
  });
}
function sayTab(stats) {
  if (stats === !statBox.hidden) return;
  statBox.hidden = !stats; sayBox.hidden = stats; document.body.classList.toggle('stats-on', stats); // the statistics take the pitch's place. `stats-on`, since the body with the panel's class `stats` took the panel's look and hid its rows
  for (const [id, on] of [['tabSay', !stats], ['tabStats', stats]]) { $(id).classList.toggle('on', on); $(id).setAttribute('aria-selected', String(on)) }
  statIdx = -2; renderStats(); layout(); // the rows hold their values before the box is sized to them
}
// before the match has arrived (the game sends it once it holds two minutes) a tap on Statistics is held, and the statistics open
// once it has; the other keys that read the match do nothing until then
let statsHeld = false;
$('tabSay').onclick = () => { statsHeld = false; sayTab(false) }; $('tabStats').onclick = () => { if (T) sayTab(true); else statsHeld = true };
// All statistics shows all twenty rows and folds back to the ten main ones, then the statistics are laid out again
$('statMore').onclick = () => {
  const all = statBox.classList.toggle('all');
  $('statMore').setAttribute('aria-expanded', String(all));
  $('statMore').textContent = all ? tr('Fewer statistics') : tr('All statistics');
  layout();
};

// ── UI ──
let lastLine = null, lastScore = '', lastClock = '', lastPanel = '', lastProg = '', dirty = 3;
function lineIdxAt(t) { const L = T.lines; let lo = 0, hi = L.length - 1, idx = -1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (L[mid].tau <= t + 1e-6) { idx = mid; lo = mid + 1 } else hi = mid - 1 } return idx }
function lineAt(t) {
  const L = T.lines, idx = lineIdxAt(t);
  if (forced) { const e = T.lines.find((x) => x.ri === forced.ri && x.pi === forced.pi); if (e && t < e.tau) return e; forced = null }
  return idx >= 0 ? L[idx] : L[0];
}
// The text of a line: a minute's line (pi -1), the sentence that opens a half shown on its own at the whistle (pi -2), or a line after the minute (pi >= 0)
const lineText = (e, r = m.rows[e.ri]) => e.pi === -2 ? r.ko : e.pi === -1 ? (r.ko ? r.text.slice(r.ko.length).trim() : r.text) : r.post[e.pi];
function rowClass(r) {
  if (r.acts.some((a) => a.k === 'goal' || a.k === 'own-goal')) return 'goal';
  if (r.ev.some((e) => e.k === 'injury' && e.s === m.stopSide)) return 'stop';
  if (r.ev.some((e) => e.k === 'sub' || e.k === 'injury-sub' || e.k === 'short' || e.k === 'injury')) return 'sub';
  return '';
}
// The list holds only the lines already told, newest at the top; a line is created when its moment arrives.
let listEls = [], shownTo = -1;
function lineLi(i) {
  const e = T.lines[i], r = m.rows[e.ri], li = document.createElement('li');
  li.dataset.i = i; li.className = e.pi === -1 ? rowClass(r) : e.pi === -2 ? '' : 'post';
  // a line is a key that shows its moment again; the list is one stop of Tab, and the arrows walk its lines
  li.innerHTML = `<button type="button" class="ln" tabindex="-1"><span class="m">${minLbl(r)}'</span><span class="t">${fillHTML(lineText(e, r))}</span></button>`;
  return li;
}
// The list holds every line up to the live edge (the furthest point reached), newest at the top; the line being shown is marked
let curLi = -1;
function showList(upto, cur) {
  const L = $('list');
  if (upto > shownTo) for (let i = shownTo + 1; i <= upto; i++) { listEls[i] = lineLi(i); L.prepend(listEls[i]) }
  else for (let i = shownTo; i > upto; i--) { if (listEls[i]) listEls[i].remove(); listEls[i] = null }
  shownTo = upto;
  if (curLi !== cur && listEls[curLi]) { listEls[curLi].classList.remove('cur'); listEls[curLi].firstElementChild.tabIndex = -1 }
  if (listEls[cur]) { listEls[cur].classList.add('cur'); listEls[cur].firstElementChild.tabIndex = 0 } curLi = cur;
}
function resetList() { $('list').innerHTML = ''; listEls = []; shownTo = -1; curLi = -1 }
function setLine(e) {
  const r = m.rows[e.ri], text = lineText(e, r);
  sayP.innerHTML = fillHTML(text); sayMin.textContent = minLbl(r) + "'";
  sayBox.className = 'say ' + (e.pi >= 0 ? 'post' : e.pi === -2 ? '' : rowClass(r) === 'goal' ? 'goal' : rowClass(r) === 'stop' ? 'stop' : '');
  // the live region stands outside the commentary panel, so hiding that panel for Statistics cannot silence a goal, card or change
  if (matchLive) matchLive.textContent = `${minLbl(r)}' ${(sayP.textContent || '').replace(/\s+/g, ' ').trim()}`;
  fitSay(); liveIdx = Math.max(liveIdx, e.i); showList(liveIdx, e.i);
}
const roleText = (r) => { if (!r) return ''; const ap = m.apps[r[0]][r[1]]; return tr(ROLE[ap.slot] || ap.slot) };
function panel(seg) {
  let k1 = 'Ball', k2 = 'Facing', a = null, b = null;
  const SPK = { 'throw-in': 'Throw-in', 'free-kick': 'Free kick', penalty: 'Penalty', corner: 'Corner', 'goal-kick': 'Goal kick' };
  if (seg.type === 'restart') { k1 = SPK[seg.kind]; a = seg.by; if (seg.dlv) { k2 = 'To|kick'; b = seg.dlv.recv } else if (seg.kind === 'penalty') { const g = keeperOf(1 - seg.act.s, tau); k2 = 'Keeper'; b = g ? [g.s, g.k] : null } else { k2 = ''; b = null } }
  else if (seg.type === 'contest' && seg.deadK) { k1 = SPK[seg.deadK]; a = seg.act.a; if (seg.deadK === 'penalty') { const g = keeperOf(1 - seg.act.s, tau); k2 = 'Keeper'; b = g ? [g.s, g.k] : null } else { k2 = ''; b = null } }
  else if (seg.type === 'foul') { k1 = 'Foul'; a = seg.fe.a; k2 = 'On|foul'; b = seg.fe.b }
  else if (seg.type === 'card') { k1 = seg.red ? 'Sent off' : 'Booked'; a = seg.card.a; k2 = ''; b = null }
  else if (seg.type === 'flag') { k1 = 'Offside'; a = seg.off; k2 = ''; b = null }
  else if (seg.act) {
    const x = seg.act;
    if (SHOTS.has(x.k) && seg.type !== 'contest') { k1 = 'Shot'; a = x.sh; if (x.k === 'save') { k2 = 'Keeper'; b = x.x } else if (x.k === 'goal') { k2 = x.x ? 'Assist' : 'Facing'; b = x.x || x.b } else if (x.k === 'own-goal') { if (x.og) { k1 = 'Own goal'; a = x.og; k2 = x.how === 'header' || x.how === 'cross' || x.how === 'corner' ? 'Cross' : 'Pass'; b = x.x } else { k2 = 'Own goal'; b = x.x } } else if (x.k === 'blocked') { k2 = 'Wall'; b = null } else if (x.k === 'wide' && seg.type === 'block' && seg.df) { k2 = 'Touch'; b = seg.df.by } else { k2 = 'Facing'; b = x.b } }
    else if (seg.type === 'contest' && seg.anim) { a = seg.A; b = seg.D; k2 = { tackle: 'Tackle', slide: 'Slide', interception: 'Intercepts', contest: 'Challenge', anticipate: 'Anticipates', passDuel: 'Challenge', high: 'Header', cross: 'Header', header: 'Header', touch: 'Picks up' }[seg.anim] }
    else if (seg.type === 'drib') { a = seg.A; b = seg.D; k2 = seg.anim === 'dribble' ? 'Beaten' : 'Held off' }
    else { a = seg.ca || x.a; b = seg.D || x.b }
  } else if (seg.type === 'stop') {
    if (seg.inj) { k1 = 'Down'; a = seg.inj.a } else if (seg.subs[0]) { k1 = 'Off|change'; a = seg.subs[0].b }
    if (seg.subs[0] && seg.subs[0].a) { k2 = 'On|change'; b = seg.subs[0].a } else { k2 = ''; b = null }
  } else return;
  const key = mode + k1 + k2 + (a || '') + '|' + (b || '');
  if (key === lastPanel) return; lastPanel = key;
  const setKey = (el, r) => {
    const ka = r ? ckAttrs(m.apps[r[0]][r[1]].id) : null;
    el.classList.toggle('ck', !!ka);
    for (const k of ['role', 'tabindex', 'data-testid', 'data-clone']) { if (ka) el.setAttribute(k, ka[k]); else el.removeAttribute(k) }
  };
  $('k1').textContent = tr(k1); $('n1').textContent = a ? nameOf(a) : '—'; $('n1').dataset.alt = a ? nameIn(otherMode(), a) : '—'; $('r1').textContent = roleText(a);
  $('k2').textContent = k2 ? tr(k2) : ' '; $('n2').textContent = b ? nameOf(b) : '—'; $('n2').dataset.alt = b ? nameIn(otherMode(), b) : '—'; $('r2').textContent = roleText(b);
  setKey($('n1'), a); setKey($('n2'), b);
  $('k1').style.borderLeftColor = a ? kitOf(a[0]).mark : 'var(--line)'; $('k2').style.borderLeftColor = b ? kitOf(b[0]).mark : 'var(--line)';
}

// ── line-ups with the live rating (WM-68), in half points, never ahead of the playhead ──
// each place by the game's code (CDF, LMF, CFW, RFW, LIB), as every other screen of the game prints it; the hosted match carries
// them in `codes` and each appearance's `code`, the samples in their slots
const codeAt = (s, i) => (m.codes ? m.codes[s][i] : m.slots[s][i]);
let XI = { val: new Map(), idx: 0, last: -1, sig: '', min: 0 };
const ratingOf = (key) => XI.val.get(key) ?? 6;
// the rating with the page's decimal mark
const ratingText = (key) => pageDecimal(ratingOf(key).toFixed(1));
function stepRatings(t) {
  const flashes = [];
  if (t < XI.last - 1e-6) { XI.val.clear(); XI.idx = 0 }
  while (XI.idx < T.rate.length && T.rate[XI.idx].tau <= t + 1e-6) {
    const e = T.rate[XI.idx++], old = ratingOf(e.key); XI.val.set(e.key, e.h);
    if (e.tau > t - 1.5 && e.h !== old) flashes.push([e.key, e.h > old ? 'up' : 'down']);
  }
  XI.last = t; return flashes;
}
// the places of a side in its formation's slot order, keeper first, ties by place; the sample matches carry no formation slots
// and keep place order
function xiOrder(s) {
  const places = m.slots[s].map((_, i) => i), slots = m.formationSlots && m.formationSlots[s];
  if (!slots || !slots.length) return places;
  const pos = (i) => { const k = slots.indexOf(codeAt(s, i)); return k < 0 ? slots.length : k };
  return places.sort((a, b) => pos(a) - pos(b) || a - b);
}
function xiState(t) {
  return [0, 1].map((s) => {
    const on = m.slots[s].map((_, i) => T.figs.find((f) => f.s === s && f.slot === i && t >= f.enter && t < f.exitStart) || null);
    const off = T.figs.filter((f) => f.s === s && t >= f.exitStart);
    return { on, off, order: xiOrder(s) };
  });
}
const marksOf = (key) => (T.marks.get(key) || []).filter((x) => x.tau <= tau + 1e-6).sort((a, b) => a.tau - b.tau); // what he has done so far, in order
// each mark a flat shape of the style guide's fixed colours and palette (P8): the ball, a boot for the assist, the cards, a cross for
// an injury, the change arrows
const MARK = {
  goal: ['Goal', '<polygon points="3,0 7,0 10,3 10,7 7,10 3,10 0,7 0,3" fill="#f7f5ee"/><polygon points="5,2.4 7.5,4.2 6.6,7.1 3.4,7.1 2.5,4.2" fill="#0e0b09"/>'],
  assist: ['Assist', '<polygon points="1,0 5,0 5,4 8.5,5 10,6.5 10,8.5 1,8.5" fill="#f2e8d8"/><polygon points="2,8.5 3.5,8.5 3.5,10 2,10" fill="#f2e8d8"/><polygon points="7,8.5 8.5,8.5 8.5,10 7,10" fill="#f2e8d8"/>'],
  yellow: ['Yellow card', '<polygon points="2,0 8,0 8,10 2,10" fill="#f4cd1f"/>'],
  'second-yellow': ['Second yellow card', '<polygon points="0,0 5,0 5,8 0,8" fill="#f4cd1f"/><polygon points="4,2 10,2 10,10 4,10" fill="#e5383f"/>'],
  red: ['Red card', '<polygon points="2,0 8,0 8,10 2,10" fill="#e5383f"/>'],
  injury: ['Injury', '<polygon points="3.5,0 6.5,0 6.5,3.5 10,3.5 10,6.5 6.5,6.5 6.5,10 3.5,10 3.5,6.5 0,6.5 0,3.5 3.5,3.5" fill="#ff4b3a"/>'],
  off: ['Off', '<polygon points="3.5,0 6.5,0 6.5,5 10,5 5,10 0,5 3.5,5" fill="#ff4b3a"/>'],
  on: ['On', '<polygon points="5,0 10,5 6.5,5 6.5,10 3.5,10 3.5,5 0,5" fill="#9bd65e"/>'],
};
const markHTML = (x) => `<span class="mk" data-k="${x.k}" data-min="${x.min}" title="${esc(tr(MARK[x.k][0]))} ${x.min}'"><svg viewBox="0 0 10 10" aria-hidden="true">${MARK[x.k][1]}</svg>${x.min}'</span>`;
// a clone's condition at the minute shown, from his record: the minute he came on onwards, frozen at the one he left (WM-159)
const XC = { c: tr('Cond.'), r: tr('Rating') };
const minuteNow = () => (curSeg && m.rows[curSeg.ri] ? m.rows[curSeg.ri].t : 0);
function condOf(f, t) {
  const cd = f.ap.cd; if (!cd || !cd.length) return null;
  return cd[Math.max(0, Math.min(cd.length - 1, t - f.ap.from))];
}
const cdHTML = (f, t) => { const c = f ? condOf(f, t) : null;
  return c === null ? '<span class="cd"></span>' : `<span class="cd${c < 75 ? ' lo' : ''}" data-k="${f.s * 100 + f.k}">${c}</span>` };
function xiRow(f, slot, gone) {
  if (!f) return `<li class="empty"><span class="ro" aria-hidden="true">${tr(slot + '|pos')}</span><span class="sr">${esc(tr(POSITION_NAMES[slot] + '|posname'))}</span><span class="nm">—</span><span class="cd"></span><span class="rt"></span></li>`;
  const key = f.s * 100 + f.k, nm = altHTML(fullIn(mode, [f.s, f.k]), fullIn(otherMode(), [f.s, f.k]), '', 'i'), ka = ckAttrs(f.ap.id);
  const code = f.ap.code || f.ap.slot;
  return `<li class="${gone ? 'gone' : ''}" data-k="${key}"><span class="ro" aria-hidden="true">${tr(code + '|pos')}</span><span class="sr">${esc(tr(POSITION_NAMES[code] + '|posname'))}</span><span class="who"><span class="nm${ka ? ' ck' : ''}"${ka ? attrHTML(ka) : ''} title="${esc(fullIn(mode, [f.s, f.k]))}">${nm}</span>${marksOf(key).map(markHTML).join('')}</span>${cdHTML(f, XI.min)}<span class="rt" data-k="${key}">${ratingText(key)}</span></li>`;
}
// each side's scorers under the score, by the order of each one's first goal, with each goal's minute and (pen) for a penalty; an own
// goal, which the engine gives no clone, as "Own goal" in the column of the side it counts for, as the result screen has it; an own goal
// with its author is listed under his name with (o.g.), as the result screen has it
let SG = { sig: '' };
function renderScorers() {
  let n = 0; for (const x of T.goals) if (x.tau <= tau) n++;
  const sig = mode + '|' + n; if (sig === SG.sig) return; SG.sig = sig;
  const top = document.querySelector('.top'), h0 = top.offsetHeight, gs = T.goals.slice(0, n);
  [0, 1].forEach((s) => {
    const by = new Map();
    for (const x of gs) if (x.side === s) { const k = x.by !== null ? String(x.by) : x.og != null ? 'og' + x.og : 'og'; if (!by.has(k)) by.set(k, []); by.get(k).push(x) }
    const ol = $('sg' + s); ol.setAttribute('aria-label', clubN(s));
    ol.innerHTML = [...by].map(([k, xs]) => { const og = k.startsWith('og'), ok = og && k.length > 2 ? +k.slice(2) : null, r = og ? (ok === null ? null : [Math.floor(ok / 100), ok % 100]) : [Math.floor(+k / 100), +k % 100];
      const ka = r ? ckAttrs(m.apps[r[0]][r[1]].id) : null;
      return `<li data-k="${k}"><span class="snm${ka ? ' ck' : ''}"${ka ? attrHTML(ka) : ''}>${r ? altHTML(nameOf(r), nameIn(otherMode(), r)) : tr('Own goal')}</span>${ok !== null ? ' <span class="og">' + esc(tr('(o.g.)')) + '</span>' : ''} ${xs.map((x) => `<b data-min="${x.min}" data-how="${x.pen ? 'pen' : ''}">${x.min}'${x.pen ? ' ' + esc(tr('(pen)')) : ''}</b>`).join(', ')}</li>` }).join('');
  });
  $('scorers').hidden = !n;
  if (cssW && top.offsetHeight !== h0) layout(true); // the head grew or shrank: the pitch is laid out again under it, the camera kept
}
function renderXI(force) {
  const flashes = stepRatings(tau), st = xiState(tau), min = minuteNow(), moved = min !== XI.min;
  XI.min = min;
  let marks = 0; for (const xs of T.marks.values()) for (const x of xs) if (x.tau <= tau + 1e-6) marks++;
  const sig = mode + '|' + st.map((x) => x.order.map((i) => (x.on[i] ? x.on[i].k : '-')).join(',') + ':' + x.order.join(',') + '/' + x.off.map((f) => f.k).join(',')).join('|') + '|' + marks;
  if (force || sig !== XI.sig) {
    XI.sig = sig;
    st.forEach((x, s) => {
      $('xi' + s).innerHTML = `<div class="xh"><i class="kit" style="${chipStyle(m.kit[s])}"></i><b title="${esc(clubN(s))}" data-alt="${esc(clubNIn(otherMode(), s))}">${esc(clubN(s))}</b><span>${m.formations[s]}</span></div>`
        + `<div class="xc" aria-hidden="true"><span class="cdh">${esc((m.cols && m.cols[0]) || XC.c)}</span><span class="rth">${esc((m.cols && m.cols[1]) || XC.r)}</span></div>`
        + `<ol>${x.order.map((i) => xiRow(x.on[i], codeAt(s, i), false)).join('')}</ol>`
        + (x.off.length ? `<div class="offh">${tr('Off|list')}</div><ol>${x.off.map((f) => xiRow(f, f.ap.slot, true)).join('')}</ol>` : '');
    });
    fitCols(); fitXI();
  } else {
    if (moved) for (const el of document.querySelectorAll('#xi .cd[data-k]')) {   // the minute's conditions, in place
      const f = T.byKey.get(+el.dataset.k), c = f ? condOf(f, min) : null;
      el.textContent = c === null ? '' : String(c); el.classList.toggle('lo', c !== null && c < 75);
    }
    for (const [key] of flashes) { const el = document.querySelector(`#xi .rt[data-k="${key}"]`); if (el) el.textContent = ratingText(key) }
  }
  if (playing) for (const [key, dir] of flashes) { const el = document.querySelector(`#xi .rt[data-k="${key}"]`); if (!el) continue; el.classList.remove('up', 'down'); void el.offsetWidth; el.classList.add(dir) }
}
function updateUI() {
  const e = lineAt(tau);
  if (e !== lastLine) { lastLine = e; setLine(e) }
  const g = scoreAt(tau), s = `${g[0]} – ${g[1]}`;
  if (s !== lastScore) { const sc = $('sc'); if (lastScore && playing) { sc.classList.remove('pulse'); void sc.offsetWidth; sc.classList.add('pulse') } sc.textContent = s; lastScore = s }
  renderScorers();
  const seg = curSeg, ri = seg.ri;
  const row = m.rows[ri], bd = T.boards.find((b) => tau >= b.tau && tau < b.end); // from the board to the end of the half, the clock carries the added minutes
  // while the game plays the match on to full time (End's run, hosted), the clock reads "…": the minute of the tap is not shown as if it were the match's
  const clock = HOSTED && END.to === 'full' ? '…'
    : (seg.type === 'post' ? (seg.last ? 'FT' : row.t === 45 ? 'HT' : `${minLbl(row)}'`) : `${minLbl(row)}'`) + (bd && seg.type !== 'post' ? `|+${bd.min}` : '');
  if (clock !== lastClock) { const [c0, c1] = clock.split('|'); $('mi').innerHTML = esc(c0) + (c1 ? ` <span class="add">${esc(c1)}</span>` : ''); lastClock = clock }
  const pr = (tau / T.total).toFixed(4); if (pr !== lastProg) { $('pb').style.transform = `scaleX(${pr})`; lastProg = pr }
  panel(seg); renderStats();
  if (Math.abs(tau - XI.last) > 1e-9) renderXI(false);
  const rp = tau < liveT - 1e-3; if (rp !== lastRp) { lastRp = rp; $('replay').hidden = !rp } // behind the live edge: a replay
}
// ── while a match plays the screen stays on: a Screen Wake Lock where the browser offers one (https and localhost only); otherwise a muted video
// generated here from a 2-pixel canvas, looping unseen over the whole page, which phones keep the screen on for. Both start from the tap on play
// and stop on pause, at full time and while the page is hidden ──
const AWAKE = { on: false, lock: null, asking: false, vid: null, cnv: null, timer: 0, n: 0 };
function awake(on) {
  if (HOSTED) return; // the chronicle screen keeps it on
  AWAKE.on = on;
  if (on && !document.hidden) {
    if (navigator.wakeLock && !AWAKE.vid) {
      if (AWAKE.lock || AWAKE.asking) return;
      AWAKE.asking = true;
      navigator.wakeLock.request('screen').then((l) => {
        AWAKE.asking = false;
        if (!AWAKE.on || document.hidden) { l.release().catch(() => {}); return }
        AWAKE.lock = l; l.addEventListener('release', () => { if (AWAKE.lock === l) AWAKE.lock = null });
      }, () => { AWAKE.asking = false; if (AWAKE.on && !document.hidden) awakeVideo(true) }); // refused (power saving, a policy): the video instead
    } else awakeVideo(true);
  } else {
    if (AWAKE.lock) { const l = AWAKE.lock; AWAKE.lock = null; l.release().catch(() => {}) }
    awakeVideo(false);
  }
}
function awakeVideo(on) {
  if (on && !AWAKE.vid) {
    const c = document.createElement('canvas'); if (!c.captureStream) return;
    c.width = c.height = 2; AWAKE.cnv = c; awakePaint();
    const v = document.createElement('video'); v.muted = true; v.loop = true; v.playsInline = true; v.disablePictureInPicture = true; v.tabIndex = -1;
    for (const a of ['muted', 'loop', 'playsinline']) v.setAttribute(a, ''); v.setAttribute('aria-hidden', 'true');
    v.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;opacity:0;pointer-events:none;z-index:-1'; // as large as the screen, so the browser counts it as a video being watched
    v.srcObject = c.captureStream(1); document.body.appendChild(v); AWAKE.vid = v;
  }
  const v = AWAKE.vid; if (!v) return;
  clearInterval(AWAKE.timer); AWAKE.timer = 0;
  if (on) { v.play().catch(() => {}); AWAKE.timer = setInterval(awakePaint, 1000) } else v.pause(); // a new frame each second keeps the stream going
}
function awakePaint() { const x = AWAKE.cnv.getContext('2d'); x.fillStyle = AWAKE.n++ & 1 ? '#000' : '#010101'; x.fillRect(0, 0, 2, 2) }
document.addEventListener('visibilitychange', () => awake(playing));
function setPlaying(p) { if (blend && p !== playing) { if (!p) blend.p = performance.now(); else if (blend.p) { blend.t += performance.now() - blend.p; blend.p = 0 } } playing = p; if (!p) sndStopAll(); awake(p); $('play').textContent = p ? '❚❚' : '▶'; $('play').setAttribute('aria-label', p ? tr('Pause') : tr('Play')); dirty = 3 }
function jump(t, f) { sndCut(); t = clamp(t, 0, HOSTED ? HOST.limit() : T.total); if (playing) { blend = { x: B.x, y: B.y, t: performance.now() }; tau = t } else settleTo(t); forced = f || null; lastPanel = ''; dirty = 3 } // paused, everyone is put where play has them at t, and stays there
function settleTo(t) { // play run from 8 s before t, in steps of 1/15 s and frame by frame over the last second, so each clone's place, stride and pose are those of the moment
  const t1 = clamp(t, 0, T.total); blend = null; tau = Math.max(0, t1 - 8); snapFigures(); BD.px = null; update(0);
  while (tau < t1 - 1e-9) { const dt = Math.min(t1 - tau > 1 ? 1 / 15 : 1 / 60, t1 - tau); tau += dt; update(dt) }
  tau = t1;
}
function curRow() { let r = 0; for (let i = 0; i < T.mstart.length; i++) if (T.mstart[i] <= tau + 1e-6) r = i; return r }
$('replay').onclick = () => { // back to the live edge, with the line that was showing there
  if (!T) return;
  const e = T.lines[Math.max(0, liveIdx)]; jump(liveT, lineIdxAt(liveT) < liveIdx ? { ri: e.ri, pi: e.pi } : null);
};
// ── End plays on at once to half-time or to full time, after its sheet. Hosted, the game plays the engine on to that point as
// the simulated match plays it and sends the minutes it played with `land`, and the page lands there: on the half-time stop, whose sheet
// the game opens, or on full time, which opens the match's summary. Standalone, the page lands on that point of the sample match ──
const END = { was: false, to: null };
/** The choices at the minute shown: half-time while the first half is on (hosted, while the game has not played past the half-time stop);
 *  full time, worded for extra time once it has begun. */
function endChoices() { const t = m.rows[curSeg ? curSeg.ri : 0].t; return { half: HOSTED ? HOST.half && t <= 45 : t <= 45, extra: t > 90 } }
function endSheet(on, refocus = true) {
  $('endSheet').hidden = !on; $('end').setAttribute('aria-expanded', String(on));
  if (!on) { if (refocus) $('end').focus(); return; }
  const c = endChoices(), half = $('endSheet').querySelector('[data-to="half"]'), whole = $('endSheet').querySelector('[data-to="full"]');
  half.hidden = !c.half; whole.textContent = c.extra ? tr('To the end of extra time') : tr('To full time');
  // the style guide's column of full-width buttons: the first choice is the primary, and has the focus
  half.classList.toggle('btn-primary', c.half); whole.classList.toggle('btn-primary', !c.half);
  (c.half ? half : whole).focus();
}
$('endSheet').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); $('endCancel').click(); return; }
  if (e.key !== 'Tab') return;
  const list = [...$('endSheet').querySelectorAll('button:not([hidden]):not([disabled])')];
  if (!list.length) return;
  const first = list[0], last = list[list.length - 1], at = document.activeElement;
  if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
});
$('end').onclick = () => {
  if (!T || END.to !== null || !$('endSheet').hidden || (HOSTED && HOST.pressed('stop'))) return; // nothing before the match; one run at a time
  END.was = playing; setPlaying(false); endSheet(true);
};
$('endCancel').onclick = () => { endSheet(false); if (END.was) setPlaying(true) };
for (const b of $('endSheet').querySelectorAll('[data-to]')) b.onclick = () => endTo(b.dataset.to);
function endTo(to) {
  endSheet(false, false);
  if (HOSTED) { END.to = to; $('end').disabled = true; updateUI(); HOST.post({ fr: 'end', to }); return } // the page stays paused until the minutes arrive; the clock says it waits at once
  const ri = m.rows.findIndex((r) => r.t > 45); // standalone: the half-time whistle (the end of the first half's last minute), or the end
  jump(to === 'half' && ri > 0 ? T.mstart[ri] - 1e-3 : T.total);
}
/** Hosted: the minutes of End's run have arrived; the page stands at the point chosen, which is where the game holds the match. */
function endLand() { END.to = null; $('end').disabled = false; jump(HOST.limit()); setPlaying(true) }
$('list').addEventListener('click', (ev) => {
  const li = ev.target.closest('li'); if (!li) return;
  const e = T.lines[+li.dataset.i];
  if (e.pi < 0) jump(T.mstart[e.ri], { ri: e.ri, pi: e.pi }); else jump(e.tau, null);
  const r = cv.getBoundingClientRect(); if (r.top < 0 || r.bottom > window.innerHeight) window.scrollTo({ top: 0, behavior: 'smooth' });
});
$('list').addEventListener('keydown', (ev) => {
  const li = ev.target.closest('li'), step = { ArrowDown: 'nextElementSibling', ArrowUp: 'previousElementSibling' }[ev.key]; if (!li || !step) return;
  ev.preventDefault(); if (li[step]) li[step].firstElementChild.focus();
});
// the hosted match's competition label, a flat glyph per kind and the competition and its round as text
const COMP_GLYPH = { league: ['1,2 11,2 11,4 1,4', '1,5 11,5 11,7 1,7', '1,8 11,8 11,10 1,10'], national: ['1,1 11,1 9,7 3,7', '5,7 7,7 7,9 5,9', '3,9 9,9 9,11 3,11'], international: ['6,0 12,6 6,12 0,6'], friendly: ['1,5 11,5 11,7 1,7'] };
function compText() {
  const c = $('comp'), k = m && m.comp; c.hidden = !k; if (!k) return;
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 12 12'); svg.setAttribute('width', '12'); svg.setAttribute('height', '12'); svg.setAttribute('aria-hidden', 'true');
  for (const pts of COMP_GLYPH[k.kind] || []) { const p = document.createElementNS(NS, 'polygon'); p.setAttribute('points', pts); p.setAttribute('fill', 'currentColor'); svg.append(p) }
  const n = document.createElement('span'); n.className = 'n'; n.textContent = k.name;
  const parts = [svg, n]; if (k.round) { const r = document.createElement('span'); r.className = 'r'; r.textContent = k.round; parts.push(r) }
  c.dataset.kind = k.kind; c.replaceChildren(...parts);
}
function metaText() { // hosted, the referee is named first, in the mode of the switch
  $('meta').textContent = m.noteText; // no caption on how the lines appear
  if (!HOSTED) return;
  // the referee and the two managers are keys; a tap asks the game to open his card over the match
  const key = (testid, text, msg, data) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'meta-key'; b.dataset.testid = testid; Object.assign(b.dataset, data); b.textContent = text; b.addEventListener('click', () => HOST.ask(msg, b)); return b };
  if (m.managers) {
    const e = document.createElement('span'); e.dataset.testid = 'match-managers'; e.append(m.managers.label, ' ');
    m.managers.sides.forEach((x, s) => { if (s && e.childNodes.length > 2) e.append(' · '); if (x) e.append(key('match-manager', x[mode], { fr: 'manager', clubId: x.clubId }, { club: String(x.clubId) })) });
    $('meta').prepend(e, ' · ');
  }
  if (m.referee) $('meta').prepend(key('match-referee', m.referee[mode], { fr: 'referee', code: m.referee.code }, { code: m.referee.code }), ' · ');
}
function selectMatch(i) {
  mi = i; m = M[i]; T = buildMatch(m); T.lines.forEach((e, j) => { e.i = j }); crowdPlan(); kickPlan();
  tau = 0; forced = null; blend = null; lastLine = null; lastScore = ''; lastClock = ''; lastPanel = ''; lastProg = '';
  XI = { val: new Map(), idx: 0, last: -1, sig: '' }; SG = { sig: '' }; liveT = 0; liveIdx = -1;
  setPlaying(false); resetList(); sndStopAll();
  $('tabs').querySelectorAll('button').forEach((b, j) => b.classList.toggle('on', j === i));
  for (const [id, s] of [['hc', 0], ['ac', 1]]) $(id).style.cssText = chipStyle(m.kit[s]);
  buildStats();
  metaText(); compText();
  clubText(); snapFigures(); update(0); updateUI(); renderXI(true); camSnap = true; dirty = 3;
}
M.forEach((x, i) => { const b = document.createElement('button'); b.onclick = () => selectMatch(i); $('tabs').appendChild(b) });
function clubText() { // tabs, scoreboard and the open match follow the Clones / Legends switch
  $('tabs').querySelectorAll('button').forEach((b, i) => { const a = clubS(0, M[i]), h = clubS(1, M[i]), o = otherMode(); b.innerHTML = `${altHTML(a, clubSIn(o, 0, M[i]))}–<wbr>${altHTML(h, clubSIn(o, 1, M[i]))}`; b.classList.toggle('long', a.length + h.length > 8); b.title = `${clubN(0, M[i])} – ${clubN(1, M[i])}` });
  if (m) { for (const [id, s] of [['hn', 0], ['an', 1]]) { const e = $(id); e.title = clubN(s); e.dataset.alt = clubNIn(otherMode(), s) } fitClubs() }
}
// a club's name in the score header stays on whole words, never broken across two lines: its type shrinks by half a pixel from
// the board's size down to the label size. The full name stays in the title. On the one-line head and in full screen the name has
// one line, and it is fitted again when its place on the board or its lines change (full screen on or off, a turn). FitClub says
// whether the name fits there; one that does not stays whole at the label's size, and fitClubs puts the clubs one under the other, where
// a name has two lines, so no club's name ends in an ellipsis.
function fitClub(e, name) {
  const lines = getComputedStyle(e).webkitLineClamp === '1' ? 1 : 2, key = `${name}|${innerWidth}|${e.parentElement.clientWidth}|${lines}`;
  if (e.dataset.fit === key) return e.dataset.whole === '1';
  const fits = (lines) => {
    const b = e.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(e);
    const q = [...r.getClientRects()];
    return new Set(q.map((x) => Math.round(x.top))).size <= lines && q.every((x) => x.left >= b.left - .5 && x.right <= b.right + .5);
  };
  e.textContent = name; e.style.fontSize = '';
  const top = parseFloat(getComputedStyle(e).fontSize), floor = Math.min(top, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fr-type-label')) || top);
  e.dataset.fit = key;
  for (let px = top; px >= floor; px -= .5) { e.style.fontSize = px === top ? '' : `${px}px`; if (fits(lines)) { e.dataset.whole = '1'; return true } }
  e.style.fontSize = `${floor}px`; e.dataset.whole = '0';
  return false;
}
// when either name does not fit beside the score, the board stands the clubs one under the other (`.board.long`), where each name
// has the board's width less the score's
const fitClubs = () => {
  if (!m) return;
  const board = document.querySelector('.board'), fit = () => [['hn', 0], ['an', 1]].map(([id, s]) => fitClub($(id), clubN(s))).every(Boolean);
  if (board.classList.contains('long')) { board.classList.remove('long'); for (const id of ['hn', 'an']) delete $(id).dataset.fit }
  if (!fit()) { board.classList.add('long'); for (const id of ['hn', 'an']) delete $(id).dataset.fit; fit() }
  fitXI();
};
// the condition's and the rating's columns as wide as their heads, at least as wide as their numbers
function fitCols() {
  const xi = $('xi'), w = (sel, min) => Math.max(min, ...[...xi.querySelectorAll(sel)].map((e) => Math.ceil(e.scrollWidth)));
  xi.style.removeProperty('--cdw'); xi.style.removeProperty('--rtw');
  const cd = w('.xc .cdh', 0), rt = w('.xc .rth', 0);
  if (cd) xi.style.setProperty('--cdw', `${cd}px`);
  if (rt) xi.style.setProperty('--rtw', `${rt}px`);
}
// a line-up's head and its rows give each name whole; a name of either side with a word wider than its column puts the two
// line-ups one under the other, each with the whole width
function fitXI() {
  const cols = document.querySelector('#xi .cols');
  cols.classList.remove('one');
  fitMarks();
  const over = (e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1;
  if ([...cols.querySelectorAll('.xh, .who')].some(over)) { cols.classList.add('one'); fitMarks() }
  fitDuel();
}
// the duel's halves name a clone each beside its key, on one line; when the widest name of the line-ups does not fit in a half, the
// two halves stand one under the other with the whole width, for the match, so the pitch does not move from minute to minute
function fitDuel() {
  const duel = $('duel'), n = $('n1');
  if (!n.getClientRects().length) return;
  duel.classList.remove('one');
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
  n.append(probe);
  let wide = 0;
  for (const t of new Set([...document.querySelectorAll('#xi .nm')].map((e) => e.textContent))) { probe.textContent = t; wide = Math.max(wide, probe.offsetWidth) }
  probe.remove();
  if (wide > n.clientWidth + 1) duel.classList.add('one');
}
// a row whose marks do not fit beside the whole name gives the name its own line and puts the marks under it
function fitMarks() {
  const rows = [...document.querySelectorAll('#xi .who')].filter((w) => w.querySelector('.mk'));
  for (const w of rows) w.classList.remove('split');
  const wrap = rows.filter((w) => { const n = w.querySelector('.nm'), last = w.lastElementChild; return last.offsetTop > n.offsetTop + 2 });
  for (const w of wrap) w.classList.add('split');
}
// the switch shows every name again and scrambles each into the other while the figures repaint (../shared/names-switch.js); the first switch
// on the device tells the story
// the key, as the game's NameSwitch, shows the mode's name and says what a tap does (game/src/i18n/en.ts, names.*)
const NAME_KEY = { c: [tr('Clones'), tr('Showing the clones’ names; switch to the legends’ names')], l: [tr('Legends'), tr('Showing the legends’ names; switch to the clones’ names')] };
// a control's name starts with the text it shows, so saying what is written presses it (G374)
const shownLabel = (shown, label) => {
  const fold = (s) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  return fold(label).startsWith(fold(shown)) ? label : `${shown}, ${label}`;
};
$('names').setAttribute('aria-label', shownLabel(NAME_KEY.c[0], NAME_KEY.c[1])); // the page's own label, until the match is in and setMode writes it
function setMode(v, morph = false) {
  was = mode; mode = v; if (HOSTED) { if (!HOST.quiet) HOST.post({ fr: 'names', legends: v === 'l' }) } else NAMES.save(v === 'l'); if (morph) NAMES.begin();
  $('names').setAttribute('aria-pressed', String(v === 'l')); $('names').setAttribute('aria-label', shownLabel(NAME_KEY[v][0], NAME_KEY[v][1])); $('namesT').textContent = NAME_KEY[v][0]; $('namesT').dataset.w = NAME_KEY[v === 'l' ? 'c' : 'l'][0];
  clubText(); if (cssW) layout(); if (T && HOSTED) metaText(); if (T) { const keep = shownTo, cur = curLi; resetList(); showList(keep, cur); lastLine = null; lastPanel = ''; widthCache.clear(); updateUI(); renderXI(true); dirty = 3 }
  if (morph) { NAMES.morphAll(); const told = NAMES.tell(); if (told) placeTold(told) }
}
// the names' told row stands under the header and fades after 3 s, gone by 3.4 s
function placeTold(el) {
  el.style.top = Math.round(Math.max(0, document.querySelector('.top').getBoundingClientRect().bottom) + 6) + 'px';
  setTimeout(() => el.classList.add('gone'), 3000);
  setTimeout(() => el.remove(), 3400);
}
$('names').addEventListener('click', () => setMode(otherMode(), true)); // one key, one tap to the other mode
$('speed').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; speed = +b.dataset.v; $('speed').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)) });
$('speed').querySelector('button').classList.add('on');
$('zone').setAttribute('aria-pressed', String(showZones));
$('zone').textContent = showZones ? tr('Hide zones') : tr('Show zones'); // the key says what a tap does
$('zone').onclick = () => { showZones = !showZones; $('zone').setAttribute('aria-pressed', String(showZones)); $('zone').textContent = showZones ? tr('Hide zones') : tr('Show zones'); try { localStorage.setItem('fr-chronicle-zones', showZones ? '1' : '0') } catch (e) {} dirty = 3 };
$('play').onclick = () => { if (!T) return; if (!HOSTED && !playing && tau >= T.total - 1e-6) jump(0, { ri: 0, pi: -1 }); setPlaying(!playing) };
$('next').onclick = () => { if (!T) return; const r = curRow(); if (r < T.mstart.length - 1) jump(T.mstart[r + 1], { ri: r + 1, pi: -1 }) };
$('prev').onclick = () => { if (!T) return; const r = curRow(); jump(T.mstart[Math.max(0, r - 1)], { ri: Math.max(0, r - 1), pi: -1 }) };
document.addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input,textarea')) return;
  const ck = e.target.closest && e.target.closest('.ck');
  if (ck && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (!e.repeat) openCk(ck); return; } // the key opens its clone's card
  if (e.key === ' ' && e.target.closest && e.target.closest('button:focus-visible')) return; // Space presses the key the keyboard stands on
  if (e.key === ' ') { e.preventDefault(); $('play').click() } else if (e.key === 'ArrowRight') $('next').click(); else if (e.key === 'ArrowLeft') $('prev').click();
});

