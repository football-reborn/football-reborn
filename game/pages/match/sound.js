// ── sound: the panel's setting, one for the match screen and the intro, remembered on the device and off until turned on. The audio
// context is created, and the crowd recordings decoded, at the first tap that lets the page sound: on the sound button, or anywhere when the
// setting was remembered on ──
// The crowd is recorded (CC0, see README.md): a murmur bed, an excited roar, a chant, goal cheers and groans; clapping, fans' whistles,
// ball contacts and the referee's whistle are synthesised. Every level moves by smooth ramps, follows the playback speed and stops on pause.
const SND = { on: false, ac: null, master: null, bus: null, fx: null, an: null, noise: null, live: new Set(), clips: null, layers: null, lev: {}, ki: -1, lastKick: -1, kicks: 0, failed: false };
const NEUTRAL = () => /neutral/.test(m.note || '');
function sndInit() {
  const ac = new (window.AudioContext || window.webkitAudioContext)(); SND.ac = ac;
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = .01; comp.release.value = .3;
  SND.master = ac.createGain(); SND.master.gain.value = .8; SND.master.connect(comp); comp.connect(ac.destination);
  SND.an = ac.createAnalyser(); SND.an.fftSize = 2048; comp.connect(SND.an);
  SND.bus = ac.createGain(); SND.bus.connect(SND.master); SND.fx = ac.createGain(); SND.fx.connect(SND.master);
  const n = ac.sampleRate * 2, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0; // two seconds of pink noise for the synthesised layers
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * .1848) * .2 }
  SND.noise = buf;
  const L = SND.layers = {};
  idleRun(renderClaps(ac), (b) => { L.clap = loopLayer(b) }); idleRun(renderWhistles(ac), (b) => { L.whistle = loopLayer(b) }); // in slices
  idleRun(readClips(ac), (decoding) => Promise.all(decoding)
    .then((all) => { SND.clips = {}; for (const [k, b, v] of all) { SND.clips[k] = b; if (v.loop) L[k] = loopLayer(b, v.dur) } })
    .catch(() => { SND.failed = true; L.bed = noiseLayer(380, .7, 900); L.excite = noiseLayer(800, .9, 2600) })); // a browser that cannot decode Opus gets a synthesised crowd
}
// a long piece of work run in slices of about 4 ms, between frames, so that the sound starting with the match does not hold up the pitch
function idleRun(gen, done) {
  const step = () => { const end = performance.now() + 4; let r; do { r = gen.next() } while (!r.done && performance.now() < end); if (r.done) done(r.value); else if (window.requestIdleCallback) requestIdleCallback(step, { timeout: 250 }); else setTimeout(step, 16) };
  step();
}
function* readClips(ac) { // the crowd recordings, one a slice; their decoding runs off the page's thread
  yield; let src = {}; try { src = JSON.parse($('aud').textContent) } catch (e) {}
  const out = []; for (const [k, v] of Object.entries(src)) { yield; const bin = atob(v.b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); out.push(ac.decodeAudioData(u8.buffer).then((b) => [k, b, v])) }
  return out;
}
function loopLayer(buf, dur) { // a looping bed, silent until the frame loop raises it; started at a random point so two plays never line up
  const s = SND.ac.createBufferSource(), g = SND.ac.createGain(); s.buffer = buf; s.loop = true; if (dur) { s.loopStart = 0; s.loopEnd = Math.min(dur, buf.duration) }
  g.gain.value = 0; s.connect(g); g.connect(SND.bus); s.start(0, Math.random() * (dur || buf.duration)); return { g, s };
}
function noiseLayer(f, q, lp) {
  const ac = SND.ac, s = noiseSrc(), bp = ac.createBiquadFilter(), lo = ac.createBiquadFilter(), g = ac.createGain();
  bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; lo.type = 'lowpass'; lo.frequency.value = lp; g.gain.value = 0;
  s.connect(bp); bp.connect(lo); lo.connect(g); g.connect(SND.bus); s.start(); return { g, s };
}
function noiseSrc(rate) { const s = SND.ac.createBufferSource(); s.buffer = SND.noise; s.loop = true; s.playbackRate.value = rate || 1; return s }
// Rhythmic clapping: 26 people, each clap a short burst of noise through a resonance between 0.8 and 2.6 kHz, a little early or late;
// eight bars at 118 beats a minute, four of steady claps on the beat and four of the "clap clap, clap clap clap" pattern. Events wrap round the end, so it loops seamlessly.
function* renderClaps(ac) {
  const sr = ac.sampleRate, beat = 60 / 118, N = Math.round(beat * 32 * sr), buf = ac.createBuffer(1, N, sr), d = buf.getChannelData(0);
  const people = Array.from({ length: 26 }, () => ({ f: 800 + Math.random() * 1800, q: .9 + Math.random() * .8, g: .35 + Math.random() * .65, lag: (Math.random() - .5) * .02 }));
  const hits = []; for (let bar = 0; bar < 8; bar++) { const at = bar * 4 * beat; if (bar < 4) for (let k = 0; k < 4; k++) hits.push(at + k * beat); else for (const e of [0, 2, 4, 5, 6]) hits.push(at + e * beat / 2) }
  for (const t of hits) for (const p of people) {
    if (p === people[0]) yield; // a slice a beat
    if (Math.random() < .12) continue; // not everyone claps every time
    const w0 = 2 * Math.PI * p.f / sr, al = Math.sin(w0) / (2 * p.q), a0 = 1 + al, b0 = al / a0, a1 = -2 * Math.cos(w0) / a0, a2 = (1 - al) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const st = Math.round((t + p.lag + (Math.random() - .5) * .018) * sr), len = Math.round(.045 * sr), tau = (.004 + Math.random() * .005) * sr, g = p.g * (.7 + Math.random() * .3);
    for (let i = 0; i < len; i++) { const x = (Math.random() * 2 - 1) * Math.exp(-i / tau), y = b0 * x - b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; d[((st + i) % N + N) % N] += y * g }
  }
  let pk = 0; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(d[i])); for (let i = 0; i < N; i++) d[i] *= .8 / pk;
  return buf;
}
// Fans' whistles of protest: 70 finger whistles in twelve seconds between 2.2 and 3.8 kHz, held, rising or falling, with a little breath noise; they wrap round the end, so it loops seamlessly
function* renderWhistles(ac) {
  const sr = ac.sampleRate, N = 12 * sr, buf = ac.createBuffer(1, N, sr), d = buf.getChannelData(0);
  for (let k = 0; k < 70; k++) {
    yield; // a slice a whistle
    const st = Math.floor(Math.random() * N), len = Math.round((.35 + Math.random() * 1.3) * sr), f0 = 2200 + Math.random() * 1600, kind = Math.floor(Math.random() * 3), vib = 5 + Math.random() * 3, g = .2 + Math.random() * .8;
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len, f = f0 + (kind === 1 ? 500 * Math.min(1, u / .4) : kind === 2 ? -450 * u : 0) + 35 * Math.sin(2 * Math.PI * vib * i / sr);
      ph += 2 * Math.PI * f / sr; const e = Math.min(1, i / (.025 * sr), (len - i) / (.06 * sr));
      d[(st + i) % N] += (Math.sin(ph) * (1 + .25 * (Math.random() - .5))) * e * g;
    }
  }
  let pk = 0; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(d[i])); for (let i = 0; i < N; i++) d[i] *= .7 / pk;
  return buf;
}
function sfx(build, dest) { // a one-off sound; never started while Off, paused or locked; true once started
  if (!SND.on || !playing || !SND.ac || SND.ac.state !== 'running') return false;
  const out = SND.ac.createGain(); out.connect(dest || SND.fx); const ev = { out, nodes: [] };
  const end = build(SND.ac, out, ev, SND.ac.currentTime); SND.live.add(ev); ev.timer = setTimeout(() => sndKill(ev, .02), (end + .15) * 1000);
  return true;
}
// each referee's whistle started, as { kind, blasts, t }: kept for window.__whistles and told to window.__frWhistle when a test gives one
const WHISTLES = [];
window.__whistles = () => WHISTLES.slice();
function sndKill(ev, fade) {
  if (!SND.live.has(ev)) return; SND.live.delete(ev); clearTimeout(ev.timer); const t = SND.ac.currentTime;
  try { ev.out.gain.cancelScheduledValues(t); ev.out.gain.setValueAtTime(ev.out.gain.value, t); ev.out.gain.linearRampToValueAtTime(0, t + fade) } catch (e) {}
  for (const n of ev.nodes) { try { n.stop(t + fade + .02) } catch (e) {} }
  setTimeout(() => { try { ev.out.disconnect() } catch (e) {} }, (fade + .2) * 1000);
}
function sndStopAll() { if (!SND.ac) return; for (const ev of [...SND.live]) sndKill(ev, .06); SND.ki = -1; sndFrame(null, 0, 1) }
function sndCut() { // a jump: the one-off sounds stop and the crowd comes back in from silence at the new moment
  sndStopAll(); if (!SND.bus) return; const t = SND.ac.currentTime, g = SND.bus.gain;
  g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.linearRampToValueAtTime(1, t + .6);
}
function env(ac, out, t0, pts) { const g = ac.createGain(); g.connect(out); g.gain.setValueAtTime(0, t0); for (const [t, v] of pts) g.gain.linearRampToValueAtTime(v, t0 + t); return g }
function band(ac, ev, dest, t0, end, f, q, gain, rate) { const s = noiseSrc(rate), bp = ac.createBiquadFilter(), g = ac.createGain(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; g.gain.value = gain; s.connect(bp); bp.connect(g); g.connect(dest); s.start(t0); s.stop(t0 + end + .05); ev.nodes.push(s); return { s, bp, g } }
function thump(ac, ev, dest, t0, f0, f1, len, amp, attack = .002) { // a pitched thump: a sine falling from f0 to f1
  const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + len);
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(amp, t0 + attack); g.gain.exponentialRampToValueAtTime(.0005, t0 + len); o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + len + .02); ev.nodes.push(o);
}
function burst(ac, ev, dest, t0, type, f, q, len, amp) { // a short burst of noise through a filter, with an instant attack and an exponential decay
  const s = noiseSrc(1.6), fl = ac.createBiquadFilter(), g = ac.createGain(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  g.gain.setValueAtTime(amp, t0); g.gain.exponentialRampToValueAtTime(.0005, t0 + len); s.connect(fl); fl.connect(g); g.connect(dest); s.start(t0, Math.random()); s.stop(t0 + len + .02); ev.nodes.push(s);
}
// Ball contacts: [low thump from, to (Hz), length (s), level, click centre (Hz), click length, click level, body noise level]
const KICK = {
  touch: [190, 95, .045, .16, 2800, .008, .05, 0],
  pass: [160, 75, .065, .26, 3000, .01, .09, .05],
  long: [130, 58, .09, .4, 3200, .012, .15, .14],
  shot: [115, 46, .12, .6, 3500, .014, .24, .26],
};
const SOUND = {
  kick(kind, vol) {
    sfx((ac, out, ev, t0) => {
      out.gain.value = vol;
      if (kind === 'catch') { burst(ac, ev, out, t0, 'lowpass', 450, .7, .08, .45); thump(ac, ev, out, t0, 110, 80, .07, .22, .006); return .1 } // the ball into the gloves: a soft, padded thud
      if (kind === 'parry') { burst(ac, ev, out, t0, 'bandpass', 1600, 1.2, .04, .35); thump(ac, ev, out, t0, 140, 90, .06, .22); return .08 } // a slap off the gloves
      if (kind === 'clang') { // the woodwork: a hollow, inharmonic ring with a click on top
        burst(ac, ev, out, t0, 'highpass', 3000, .7, .01, .2);
        [[523, 1, .9], [1187, .6, .6], [1849, .45, .45], [2716, .3, .35], [3540, .2, .25]].forEach(([f, a, dl]) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(a * .22, t0); g.gain.exponentialRampToValueAtTime(.0005, t0 + dl); o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + dl + .02); ev.nodes.push(o) });
        return .95;
      }
      const [f0, f1, len, amp, cf, cl, ca, body] = KICK[kind];
      thump(ac, ev, out, t0, f0, f1, len, amp); burst(ac, ev, out, t0, 'bandpass', cf, 1.2, cl, ca); if (body) burst(ac, ev, out, t0, 'lowpass', 800, .7, .035, body);
      return len + .02;
    });
  },
  clip(name, vol, cut) { // a recorded reaction, faded out early at the higher speeds
    const b = SND.clips && SND.clips[name]; if (!b) return false;
    sfx((ac, out, ev, t0) => {
      const s = ac.createBufferSource(); s.buffer = b; s.connect(out); const L = Math.min(b.duration, cut);
      out.gain.setValueAtTime(vol, t0); out.gain.setValueAtTime(vol, t0 + Math.max(.05, L - .6)); out.gain.linearRampToValueAtTime(0, t0 + L);
      s.start(t0); s.stop(t0 + L + .05); ev.nodes.push(s); return L;
    }, SND.bus);
    return true;
  },
  whistle(blasts, k, kind, sg) { // the referee's pea whistle: a 2.95 kHz tone warbled 38 times a second by the pea, plus breath noise at 3.2 kHz; blasts as [start, length] at 1x
    const on = sfx((ac, out, ev, t0) => {
      let end = 0; const e = ac.createGain(); e.connect(out); e.gain.setValueAtTime(0, t0);
      for (const [s, l] of blasts) { const a = t0 + s * k, L = Math.max(.08, l * k); e.gain.setValueAtTime(0, a); e.gain.linearRampToValueAtTime(.16, a + .012); e.gain.setValueAtTime(.16, a + L - .025); e.gain.linearRampToValueAtTime(0, a + L); end = Math.max(end, s * k + L) }
      const o = ac.createOscillator(), lfo = ac.createOscillator(), fm = ac.createGain(), am = ac.createGain(), amd = ac.createGain();
      o.frequency.value = 2950; lfo.frequency.value = 38; fm.gain.value = 140; amd.gain.value = .35; am.gain.value = .65;
      lfo.connect(fm); fm.connect(o.frequency); lfo.connect(amd); amd.connect(am.gain); o.connect(am); am.connect(e);
      band(ac, ev, e, t0, end, 3200, 4, .9);
      for (const x of [o, lfo]) { x.start(t0); x.stop(t0 + end + .05); ev.nodes.push(x) }
      return end;
    });
    if (on) { const w = { kind, blasts: blasts.length, t: m.rows[sg.ri].t }; WHISTLES.push(w); try { if (window.__frWhistle) window.__frWhistle(w) } catch (e) {} }
  },
  cheer(home, k) { // used only when the recordings could not be decoded: crowd noise in two bands with a fast attack and a long tail
    sfx((ac, out, ev, t0) => {
      const L = Math.max(.6, 3.2 * k), pk = home ? .5 : .3, e = env(ac, out, t0, [[.1 * Math.min(1, 2 * k), pk], [.45 * L, pk * .7], [L, 0]]);
      for (const [f, q] of [[700, .8], [1800, 1.2]]) band(ac, ev, e, t0, L, f, q, 1.6);
      return L;
    }, SND.bus);
  },
  ooh(k) { // used only when the recordings could not be decoded: noise through the two formants of an "oo", gliding down
    sfx((ac, out, ev, t0) => {
      const L = Math.max(.35, 1.3 * k), e = env(ac, out, t0, [[.2 * Math.max(.3, Math.min(1, k)), .28], [L, 0]]);
      for (const [f, q, g] of [[330, 5, 5], [860, 6, 2.8]]) { const b = band(ac, ev, e, t0, L, f, q, g); b.bp.frequency.setValueAtTime(f * 1.15, t0); b.bp.frequency.exponentialRampToValueAtTime(f * .75, t0 + L) }
      return L;
    }, SND.bus);
  },
  boo(k, vol = 1) { // referee decisions, fouls and cards: low booing, noise at 220 Hz wobbling 3 times a second
    sfx((ac, out, ev, t0) => {
      const L = Math.max(.4, 1.6 * k), e = env(ac, out, t0, [[.25 * Math.min(1, k), .25 * vol], [L, 0]]), b = band(ac, ev, e, t0, L, 220, 3, 4), lfo = ac.createOscillator(), lg = ac.createGain();
      lfo.frequency.value = 3; lg.gain.value = 40; lfo.connect(lg); lg.connect(b.bp.frequency); lfo.start(t0); lfo.stop(t0 + L + .05); ev.nodes.push(lfo);
      return L;
    }, SND.bus);
  },
};
// a 'woodwork' segment (WM-186) plays the clang (see crowdPlan)
const WH = { kick: [[0, .45]], goal: [[0, .4]], stop: [[0, .3], [.4, .3]], half: [[0, .35], [.5, .9]], end: [[0, .35], [.5, .35], [1, 1.3]], foul: [[0, .5]], flag: [[0, .3]], pen: [[0, .4]] };

// What the crowd knows about the match, worked out once per match from the timeline: ball contacts, possession spells, calm stretches and tension
const possAt = (sg) => (!sg ? 0 : sg.ko ? sg.ko.s : sg.ps ?? (sg.act ? (sg.type === 'goal' ? sg.act.ts : sg.type === 'contest' || sg.act.k !== 'lost' ? sg.act.s : sg.act.ts) : (sg.poss ?? 0)));
// the moments a clone plays the ball, for his pose, and the kind of kick each is (KF): passes, crosses and shots, a ball played across to the
// clone in control, a restart put in play, a header, a throw-in. Not a carry's touches. A foot kick is drawn with the clone's stronger foot (his legend's
// footedness in the pack); a two-footed clone kicks with the leg nearer the camera. He faces the way he plays the ball, or, when it goes straight up or
// down the screen, the side it is on as the kick begins. A ball crossed, a corner and a free kick curl:
// they bow sideways by 0.04 × their length, to the left of their path off a right foot and to the right off a left foot
const footOf = (r) => { const f = fig(r); return f && f.ap ? f.ap.foot : 'right' };
function kickPlan() {
  for (const f of T.figs) f.kicks = [];
  const thDir = (from, to) => { const dx = (to.x - to.y) - (from.x - from.y); return Math.abs(dx) > 1e-3 ? Math.sign(dx) : from.x < CX ? 1 : -1 }; // a throw-in faces the side of the screen the ball goes to, however little; straight up or down the screen, the middle of the pitch
  const thView = (from, to) => { const dx = (to.x - to.y) - (from.x - from.y), dy = (to.x + to.y - from.x - from.y) / 2; return Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : -1) : 0 }; // a throw mostly down the screen is seen from the front (1), mostly up it from behind (-1)
  const add = (r, t, from, to, kind) => { const f = fig(r); if (!f) return; const dx = (to.x - to.y) - (from.x - from.y); f.kicks.push(kind === 'throw' ? { t, kind, dir: thDir(from, to), view: thView(from, to), from, to } : { t, kind, dir: Math.abs(dx) > 1.5 ? Math.sign(dx) : 0 }) };
  const foot = (from, to, loft, r) => { const d = hyp(from, to); return loft > 1.5 || d > 22 ? (r && toFrame(r[0], from).d < .3 && d > 25 ? 'clear' : 'loft') : 'pass' }; // a long ball from his own third is a clearance
  const curl = (sg, r, k) => { const f = footOf(r); sg.bow = .04 * (f === 'left' ? -1 : f === 'right' ? 1 : hash(k, 7, 31) < .5 ? -1 : 1) };
  let prev = null, thR = null, thC = null; // the throw-in under way: its restart, and the dead-ball contest in which the taker holds the ball over his head
  for (const sg of T.segs) {
    const a = sg.act;
    if (sg.type === 'restart') { thR = sg.kind === 'throw-in' && !sg.dlv ? sg : null; thC = null; if (sg.kind === 'throw-in' && sg.dlv) { sg.thd = thDir(sg.spot, sg.dlv.to); sg.thv = thView(sg.spot, sg.dlv.to) } } // thd: the way he faces holding it; thv: seen from the front or from behind
    else if (sg.type === 'contest' && sg.deadK === 'throw-in') thC = sg;
    if ((sg.type === 'travel' || sg.type === 'pass') && sg.h0 === THROW_H && !sg.dist) { const d = thDir(sg.from, sg.via || sg.to), v = thView(sg.from, sg.via || sg.to); if (thR) { thR.thd = d; thR.thv = v } if (thC) { thC.thd = d; thC.thv = v } thR = thC = null } // his own throw: the first leg of the ball, to the clone who cuts it out when it is lost
    if (a) {
      if (sg.type === 'travel') {
        if (sg.dist) add(sg.ca || a.a, sg.t0, sg.from, sg.to, sg.dist); // the keeper's roll, throw or kick from the hands
        else if (sg.h0 === THROW_H) add(sg.ca || a.a, sg.t0, sg.from, sg.via || sg.to, 'throw'); // a throw-in the other side cuts out is thrown too
        else if (sg.h0 >= HEAD_H - .01 && prev && prev.type === 'cross' && !sg.via) add(prev.recv, sg.t0, sg.from, sg.to, 'head'); // the clone the cross reached heads it on
        else if (sg.vl) add(a.a, sg.t0, sg.from, sg.via, foot(sg.from, sg.via, sg.vl, a.a)); // the keeper's long goal kick the other side wins
        else if (sg.vu) add(a.a, sg.t0 + sg.vt, sg.via, sg.to, 'head'); // headed out of play
        else if (sg.dk) add(a.a, sg.t0, sg.from, sg.via, sg.viaH ? 'loft' : 'pass'); // the taker plays the restart the other side cuts out
        else if (sg.lc === 'clear' && !sg.via) add(a.a, sg.t0, sg.from, sg.to, 'clear'); // the clone in control clears it (WM-209)
        else if (!sg.carry && !sg.via && !(sg.h0 > .3) && sg.oc !== 'touch') add(sg.ca || a.a, sg.t0, sg.from, sg.to, foot(sg.from, sg.to, sg.loft, sg.ca || a.a)); // a heavy touch out of play is no kick
        if (sg.via && sg.viaH && !sg.vu && !sg.vl && a.b) add(a.b, sg.t0 + (sg.vt || .3), sg.via, sg.to, 'head'); // the clone who cuts the restart out in the air heads it on
      }
      else if (sg.type === 'pass') { if (sg.h0 === THROW_H) add(a.a, sg.t0, sg.from, sg.to, 'throw'); else { add(a.a, sg.t0, sg.from, sg.to, sg.loft >= 1.5 ? 'loft' : 'pass'); if (sg.loft >= 1.5) curl(sg, a.a, T.segs.indexOf(sg)) } }
      else if (sg.type === 'cross') { add(a.a, sg.t0, sg.from, sg.to, 'loft'); curl(sg, a.a, T.segs.indexOf(sg)) }
      else if (sg.type === 'shot') { if (a.how === 'header') add(a.sh || a.a, sg.t0, sg.from, sg.to, 'head'); else { add(a.sh || a.a, sg.t0, sg.from, sg.to, hyp(sg.from, sg.to) < 12 && a.k !== 'blocked' ? 'pass' : 'shot'); if (a.how === 'free-kick') curl(sg, a.sh || a.a, T.segs.indexOf(sg)) } }
      else if (sg.type === 'restart') { if (sg.dlv && sg.dlv.th) add(sg.by, sg.t0 + sg.gone + sg.setup, sg.spot, sg.dlv.to, 'throw'); else if (sg.dlv) { add(sg.by, sg.t0 + sg.gone + sg.setup, sg.spot, sg.dlv.to, foot(sg.spot, sg.dlv.to, sg.dlv.loft, sg.by)); if (sg.dlv.loft >= 1.5 && (sg.kind === 'corner' || sg.kind === 'free-kick')) curl(sg.dlv, sg.by, T.segs.indexOf(sg)) } }
      else if (sg.type === 'contest') {
        if (sg.tp && sg.by) add(sg.by, sg.t0 + (sg.tk || 0), sg.from, sg.to, foot(sg.from, sg.to, sg.loft, sg.by));
        if (LOSS_T[sg.anim]) { // the clone in control plays the ball he loses; a high ball or a cross is headed down, and both go up for a header
          const ua = duelStart(sg), at = (x) => sg.t0 + (ua + x * (1 - ua)) * (sg.t1 - sg.t0), [a0, a1] = LOSS_T[sg.anim];
          if (sg.Rp && !sg.Hp) add(sg.A, at(a0), sg.P0, sg.Rp, 'pass');
          else if (sg.anim === 'high' || sg.anim === 'cross') { add(sg.A, at(a0), sg.P0, sg.Hp, 'loft'); add(sg.D, at(a1), sg.Hp, sg.W, 'head') }
          else if (sg.anim === 'header') { add(sg.A, at(.38), sg.P0, sg.Hp, 'head'); add(sg.D, at(.4), sg.Hp, sg.W, 'head') }
        }
      }
    }
    // the first touch: a ball played along the ground to a clone's feet runs on 0.4 m past them, the way it came, and he brings it back
    if (sg.type === 'contest' && !sg.deadK && !sg.kickoff && prev && ((prev.type === 'travel' && !prev.carry && !prev.out && !(prev.loft > 1.5)) || (prev.type === 'pass' && !(prev.loft > 1.5)))) { const d = hyp(prev.via || prev.from, prev.to); if (d > 3) sg.ft = { x: (prev.to.x - (prev.via || prev.from).x) / d, y: (prev.to.y - (prev.via || prev.from).y) / d, at: 0 } }
    if (sg.type === 'contest' && sg.tp && !(sg.loft > 1.5)) { const d = hyp(sg.from, sg.to); if (d > 3) sg.ft = { x: (sg.to.x - sg.from.x) / d, y: (sg.to.y - sg.from.y) / d, at: (sg.tk || 0) + sg.tp } }
    prev = sg;
  }
  for (const f of T.figs) f.kicks.sort((p, q) => p.t - q.t);
}
const FOOT_K = new Set(['pass', 'shot', 'loft', 'clear']); // kicks of a ball on the ground
const kickFar = (f, face = f.face) => (f.ap && f.ap.foot !== 'both' ? (face > 0) !== (f.ap.foot === 'right') : false); // he kicks with the far leg: facing right, his right side is the near one
// the foot he kicks with is his stronger one (a two-footed clone: the near leg). Over the KICK_APP s before a kick of a ball on the ground he comes in
// from behind the ball and from the side of his standing foot, and as he strikes it his feet are 0.9 behind the ball on the screen and 0.3 to the standing
// foot's side of it in depth: the standing foot beside the ball and the kicking leg on the ball's side of him. He shifts at most KICK_STEP_V units a second
const KICK_STEP_V = 8, KICK_APP = .5;
function approachStep(f, p, b, t, dt) { // his shift at time t, at p with the ball at b (the run with the ball looks ahead with it)
  if (!f.kicks || f.lock || b.h >= 1.2 || b.gone || Math.hypot(b.x - p.x, b.y - p.y) >= 2.5) return null;
  let q = null; for (const k of f.kicks) { const s = t - k.t; if (s <= -KICK_APP) break; if (s < .15) { q = k; break } }
  if (!q || !FOOT_K.has(q.kind)) return null;
  const s = t - q.t, d = (b.x - b.y) - (p.x - p.y), kd = f._kq === q && f._kd ? f._kd : q.dir || (Math.abs(d) > .4 ? Math.sign(d) : f.face); // the way he will face as he kicks
  const far = kickFar(f, kd), a = clamp(-s / KICK_APP, 0, 1), dz = (far ? 1 : -1) * (.3 + .5 * a), dx = .9 + .8 * a;
  const sx = (b.x - b.y) - kd * dx, sy = (b.x + b.y) / 2 + dz, w = s <= 0 ? sm01(clamp((s + KICK_APP) / .3, 0, 1)) : 1 - clamp(s / .15, 0, 1);
  const mx = KICK_STEP_V * dt, ex = ((sx + 2 * sy) / 2 - p.x) * w, ey = ((2 * sy - sx) / 2 - p.y) * w, el = Math.hypot(ex, ey), kq = el > mx ? mx / el : 1;
  return { x: ex * kq, y: ey * kq };
}
function kickApproach(f, dt) { const m = approachStep(f, f, B, tau, dt); if (m) { f.x += m.x; f.y += m.y } }
function kickState(f, dt = 1 / 60) {
  f.kw = 0; f.kq = null;
  if (!f.kicks || f.lying) return;
  kickApproach(f, dt);
  let k = null; for (const q of f.kicks) { const K = KF[q.kind]; if (q.t + K[0].t - .1 > tau) break; if (tau <= q.t + K[K.length - 1].t + .15) { k = q; break } }
  if (!k) return;
  const K = KF[k.kind], s = tau - k.t;
  f.kw = Math.min(clamp((s - K[0].t + .1) / .1, 0, 1), clamp((K[K.length - 1].t + .15 - s) / .15, 0, 1)); f.kq = k; f.ks = s; // into the first key in 0.1 s, back into the stride 0.15 s after the last
  if (f._kq !== k) { const d = (B.x - B.y) - (f.x - f.y); f._kq = k; f._kd = k.dir || (Math.abs(d) > .4 ? Math.sign(d) : f.face); f._kbx = .9 } // he faces the way he plays it, chosen as the kick begins and held through it
  if (tau <= k.t && Math.hypot(B.x - f.x, B.y - f.y) < 2.5) f._kbx = clamp(f._kd * ((B.x - B.y) - (f.x - f.y)), .45, 1.5); // the foot reaches for the ball where it is drawn, until it leaves him
  if (f._kd && !f.faceLock) { if (k.kind === 'throw' && s < 0) f.faceSoft = f._kd; else f.faceLock = f._kd } // a thrower still coming to the line turns to the throw as he slows
  if (k.view) f.view = k.view; // a throw up or down the screen, seen from the front or from behind
}
function crowdPlan() {
  const kicks = [], at = (t, kind) => kicks.push({ t, kind });
  for (const sg of T.segs) { // the moment the foot (or the glove) meets the ball, as ballAt moves it
    const dur = sg.t1 - sg.t0, len = (a, b) => hyp(a, b);
    if (sg.type === 'travel') {
      if (sg.via && len(sg.from, sg.via) > .3) at(sg.t0, 'touch');
      const t1 = sg.t0 + (sg.via ? .3 : 0), d = len(sg.via || sg.from, sg.to);
      if (sg.carry) { const k = Math.max(1, Math.round((sg.t1 - t1) / TOUCH_T)); for (let i = 0; i < k; i++) at(t1 + i * (sg.t1 - t1) / k, 'touch') } // touches as he runs with it, as ballAt draws them
      else if (sg.h0 === THROW_H && !sg.via) { if (sg.recv) at(sg.t1, 'touch') } // thrown in
      else at(t1, d > 22 || sg.loft > 1.5 ? 'long' : 'pass');
    }
    else if (sg.type === 'pass' || sg.type === 'cross') { if (sg.h0 === THROW_H) at(sg.t1, 'touch'); else at(sg.t0, len(sg.from, sg.to) > 18 ? 'long' : 'pass') }
    else if (sg.type === 'restart' && sg.dlv) { if (sg.dlv.th) at(sg.t1, 'touch'); else at(sg.t0 + sg.gone + sg.setup, len(sg.spot, sg.dlv.to) > 22 ? 'long' : 'pass') } // a throw makes no sound until it is controlled
    else if (sg.type === 'shot') at(sg.t0, 'shot');
    else if (sg.type === 'save') at(sg.t0, sg.parry ? 'parry' : 'catch');
    else if (sg.type === 'woodwork') at(sg.t0, 'clang');
    else if (sg.type === 'block') at(sg.t0, sg.df && sg.df.gk ? 'parry' : 'touch'); // off the wall; or off the keeper
    else if (sg.type === 'drib') { if (sg.anim === 'dribble') for (const x of DRIB_U) at(sg.t0 + x * dur, 'touch'); else at(sg.t0 + .5 * dur, 'touch') }
    else if (sg.type === 'contest') {
      const gap = len(sg.from, sg.to);
      if (sg.tp) at(sg.t0 + (sg.tk || 0), gap > 22 ? 'long' : 'pass'); // played across to the carrier
      if (sg.anim) { const ua = duelStart(sg), w = (x) => sg.t0 + (ua + x * (1 - ua)) * dur; if (LOSS_T[sg.anim]) { const [a0, a1] = LOSS_T[sg.anim]; at(w(a0), sg.anim === 'high' || sg.anim === 'cross' ? 'long' : sg.anim === 'touch' || sg.anim === 'header' ? 'touch' : 'pass'); at(w(a1), 'touch') } else at(w(DUEL_T[sg.anim][0]), 'touch') }
    }
  }
  kicks.sort((a, b) => a.t - b.t);
  let side = -1, start = 0; // possession spells: who has the ball and since when; a stoppage ends a spell
  for (const sg of T.segs) { if (sg.hold) { side = -1; sg.pside = -1; sg.pstart = sg.t0; continue } const s = possAt(sg); if (s !== side) { side = s; start = sg.t0 } sg.pside = side; sg.pstart = start }
  const rows = m.rows, n = rows.length, hot = rows.map((r) => r.acts.some((a) => SHOTS.has(a.k))), goal = rows.map((r) => r.acts.some((a) => a.k === 'goal' || a.k === 'own-goal'));
  const rowT = new Array(n).fill(0); for (const sg of T.segs) if (sg.ri != null && !rowT[sg.ri]) rowT[sg.ri] = sg.t0;
  const tension = rows.map((r, i) => { // late in a close match, and all through extra time
    const g = scoreAt(rowT[i]), diff = Math.abs(g[0] - g[1]); if (diff > 1) return 0;
    const late = r.t > 90 ? 1 : clamp((r.t - 70) / 15, 0, 1); return late * (diff === 0 ? 1 : .8);
  });
  // stretches of chanting (1) or rhythmic clapping (2) where nothing happens for a few minutes: from the second quiet minute, six minutes on and two off, the two kinds taking turns
  const calm = new Array(n).fill(0); let run = [], kind = hash(mi, 0, 11) < .5 ? 1 : 2;
  const flush = () => { let open = false; for (let j = 1; j < run.length; j++) { const pos = (j - 1) % 8; if (pos < 6) { calm[run[j]] = kind; open = true } if (pos === 5) { kind = 3 - kind; open = false } } if (open) kind = 3 - kind; run = [] };
  for (let i = 0; i < n; i++) {
    const q = !hot[i] && !hot[i - 1] && !hot[i + 1] && ![0, 1, 2, 3, 4].some((k) => goal[i - k]) && tension[i] < .5;
    if (q) run.push(i); else if (run.length) { if (run.length >= 3) flush(); else run = [] }
  }
  if (run.length >= 3) flush();
  T.crowd = { kicks, tension, calm };
}
function sndEvents(t0, t1) { // what the crowd, the ball and the referee do as playback crosses each moment; a seek plays nothing
  if (!SND.on || !playing || !SND.ac || t1 <= t0 || !T.crowd) return;
  const i0 = segIndex(t0), i1 = segIndex(t1); if (i1 - i0 > 6) return;
  const rate = speed, home = (s) => NEUTRAL() || s === 0;
  for (let i = i0; i <= i1; i++) {
    const sg = T.segs[i], k = 1 / (sg.hold ? Math.min(speed, 2) : speed), cut = (L) => L * Math.min(1, Math.pow(rate, -.7));
    if (sg.type === 'contest' && sg.kickoff && sg.ko && t0 < sg.ko.at && t1 >= sg.ko.at) SOUND.whistle(WH.kick, k, 'kick', sg);
    if (i === i0) continue; // entered in an earlier frame
    if (sg.type === 'goal') {
      const own = home(sg.act.s), nm = NEUTRAL() || own ? 'goal_home' : 'goal_away';
      if (!SOUND.clip(nm, NEUTRAL() ? .8 : own ? 1 : .5, cut(25))) SOUND.cheer(own, k);
      SOUND.whistle(WH.goal.map(([s, l]) => [s + 1.4, l]), k, 'goal', sg);
    } else if (sg.type === 'save' || sg.type === 'out' || (sg.type === 'block' && sg.df)) {
      const nm = hash(mi * 1000 + sg.ri, sg.n || 0, 12) < .5 ? 'groan1' : 'groan2';
      if (!SOUND.clip(nm, home(sg.act.s) ? .9 : .55, cut(6))) SOUND.ooh(k);
    } else if (sg.type === 'stop' && sg.inj) SOUND.whistle(WH.stop, k, 'stop', sg);
    else if (sg.type === 'post') SOUND.whistle(sg.last ? WH.end : WH.half, k, sg.last ? 'end' : 'half', sg);
    else if (sg.type === 'foul') { SOUND.whistle(WH.foul, k, 'foul', sg); SOUND.boo(k, NEUTRAL() ? .7 : home(sg.fe.s) ? .6 : 1) } // the crowd protests a foul, more one on its own side
    else if (sg.type === 'card') SOUND.boo(k, (sg.red ? 1.3 : .9) * (NEUTRAL() ? .8 : 1)) // and the card that follows
    else if (sg.type === 'flag') SOUND.whistle(WH.flag, k, 'flag', sg);
    else if (sg.type === 'contest' && sg.deadK === 'penalty') SOUND.whistle(WH.pen, k, 'pen', sg); // the referee whistles for the penalty to be taken
  }
  // ball contacts in (t0, t1], thinned at the higher speeds so they never become a buzz; shots and saves always sound
  const K = T.crowd.kicks; if (SND.ki < 0 || (SND.ki > 0 && K[SND.ki - 1].t > t0)) { let lo = 0, hi = K.length; while (lo < hi) { const md = (lo + hi) >> 1; if (K[md].t <= t0) lo = md + 1; else hi = md } SND.ki = lo }
  const now = SND.ac.currentTime, GAP = { touch: .07, pass: .05, long: .05 };
  let pick = null; while (SND.ki < K.length && K[SND.ki].t <= t1) { const e = K[SND.ki++]; if (!pick || ['shot', 'catch', 'parry', 'clang'].includes(e.kind) || (KICK[e.kind] && KICK[pick.kind] && KICK[e.kind][3] > KICK[pick.kind][3])) pick = e }
  if (pick) { const g = GAP[pick.kind]; if (!g || now - SND.lastKick >= g * Math.pow(rate, .9)) { SOUND.kick(pick.kind, pick.kind === 'touch' && rate >= 4 ? .6 : 1); SND.lastKick = now; SND.kicks++ } }
}
function sndFrame(seg, u, rate) { // the crowd beds: levels follow the play, smoothly
  if (!SND.ac || !SND.layers) return; const L = SND.layers, t = SND.ac.currentTime, live = SND.on && playing && seg && T.crowd;
  const set = (name, v, up, down) => { const l = L[name]; if (!l) return; const prev = SND.lev[name] ?? 0, tc = (v > prev ? up : down) / Math.sqrt(Math.max(1, rate)); l.g.gain.setTargetAtTime(v, t, live ? tc : .05); SND.lev[name] = v };
  if (!live) { for (const k in L) set(k, 0, .05, .05); return }
  const neutral = NEUTRAL(), poss = possAt(seg), C0 = T.crowd, tension = C0.tension[seg.ri] || 0;
  const dy = Math.abs(B.y - oppGoalY(poss)), near = Math.pow(clamp((42 - dy) / 30, 0, 1), 1.4) * (neutral ? .85 : poss === 0 ? 1 : .62); // the ball nearing either box, more for a home attack
  let chance = 0; if (seg.act && SHOTS.has(seg.act.k)) { const w = neutral || seg.act.s === 0 ? 1 : .8; chance = w * (seg.type === 'travel' ? .45 + .25 * u : seg.type === 'pass' ? .7 + .2 * u : seg.type === 'shot' ? .9 + .1 * u : seg.type === 'woodwork' ? 1 : seg.type === 'save' ? .7 * (1 - u) : seg.type === 'out' ? .45 * (1 - u) : seg.type === 'block' && seg.df ? .45 * (1 - u) : 0) }
  let after = 0; for (const g of T.goals) if (g.tau <= tau) { const dt = tau - g.tau; after = dt < 14 ? (1 - dt / 14) * (neutral || g.side === 0 ? 1 : .35) : 0 } // the roar after a goal settles back to the bed
  const heat = clamp(Math.max(near * .55, chance, after) + tension * .12, 0, 1); // the box alone lifts the crowd about half as much as a chance
  const sw = .6 * Math.sin(t * .21) + .4 * Math.sin(t * .53 + 1), sw2 = Math.sin(t * .37 + 2);
  set('bed', .7 * (1 + .12 * sw) * (1 + .15 * tension), 1.2, 1.6);
  set('excite', .06 + .85 * Math.pow(heat, 1.3) + tension * (.07 + .05 * sw2), .2, .9);
  const calm = C0.calm[seg.ri] || 0, quiet = 1 - clamp((heat - .4) / .35, 0, 1); // the singing carries on through a quiet attack and stops for a chance
  set('chant', calm === 1 ? .55 * quiet : 0, 1.4, .8); set('clap', calm === 2 ? .3 * quiet : 0, 1.4, .8);
  const away = neutral ? seg.pside >= 0 : seg.pside === 1, spell = away && !seg.hold ? clamp((tau - seg.pstart - (neutral ? 6 : 4)) / 3, 0, 1) : 0; // the away side keeping the ball past 4 s (about one in ten of its spells) draws whistles; at a neutral ground either side does, past 6 s
  set('whistle', spell * .16 * (neutral ? .6 : 1) * (1 + .3 * tension), .9, .6);
}
function setSound(on) { // plays or silences the page; called only once the browser allows sound
  if (on && !SND.ac) { try { sndInit() } catch (e) { return } }
  SND.on = on;
  if (on) SND.ac.resume().catch(() => {}); else if (SND.ac) { sndStopAll(); setTimeout(() => { if (!SND.on && SND.ac.state === 'running') SND.ac.suspend().catch(() => {}) }, 300) }
}
let soundOn = false, soundStarted = false; // started: a gesture has let the setting play, or the button has set it
// in the game the sound is on until the key turns it off, and the device keeps the choice
try { const kept = localStorage.getItem('fr-sound'); soundOn = kept === '1' || (HOSTED && kept === null) } catch (e) { soundOn = HOSTED }
function paintSound() { $('snd').setAttribute('aria-pressed', String(soundOn)); $('snd').setAttribute('aria-label', soundOn ? tr('Sound on') : tr('Sound off')) }
function startSound() { soundStarted = true; setSound(soundOn) }
$('snd').onclick = () => { // a remembered "on" that has not started yet is started, not turned off
  if (soundStarted || !soundOn) { soundOn = !soundOn; try { localStorage.setItem('fr-sound', soundOn ? '1' : '0') } catch (e) {} paintSound() }
  startSound();
};
// The browser lets a page sound only after a tap, a click or a key: a remembered "on" starts with the first of them, Play included. In the
// game the sound starts with the match, the Watch tap having let it; a browser that still holds it lets it at the page's next tap
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'];
function firstGesture(e) {
  if (e.target.closest && e.target.closest('#snd')) return; // the sound button's own click sets the sound
  if (navigator.userActivation && !navigator.userActivation.isActive) return; // Escape, for one, does not let the page sound
  if (!soundStarted) startSound(); else if (SND.on && SND.ac && SND.ac.state === 'suspended' && !document.hidden) SND.ac.resume().catch(() => {});
}
for (const n of GESTURES) addEventListener(n, firstGesture, true);
paintSound();
// the header keeps the panel's width free on its right
new ResizeObserver(() => document.documentElement.style.setProperty('--panel-w', $('panel').offsetWidth + 'px')).observe($('panel'));
document.addEventListener('visibilitychange', () => { if (!SND.ac) return; if (document.hidden) SND.ac.suspend().catch(() => {}); else if (SND.on) SND.ac.resume().catch(() => {}) });
window.__snd = () => { const a = SND.an, out = { on: SND.on, state: SND.ac ? SND.ac.state : 'none', decoded: SND.clips ? Object.keys(SND.clips).length : 0, failed: SND.failed, live: SND.live.size, kicks: SND.kicks, lev: { ...SND.lev } }; if (a) { const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); let s = 0; for (const v of d) s += v * v; out.db = +(10 * Math.log10(s / d.length + 1e-12)).toFixed(1) } return out };

