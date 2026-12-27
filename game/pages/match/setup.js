const DATA = __DATA__;
const M = DATA.matches;
// in the game the page is hosted in a frame of the chronicle screen, which sends the followed match minute by minute (HOST below)
const HOSTED = DATA.hosted === true;
// the page's texts in the game's language; hosted, it reads fr-lang or the device's language, and a mockup stays English
const PAGE_HOSTED = HOSTED;
/*__LANG__*/
trPage();
const ROLE = {GK:'goalkeeper',LDF:'left-back',CDF:'centre-back',RDF:'right-back',LDM:'left defensive midfielder',CDM:'defensive midfielder',RDM:'right defensive midfielder',
  LMF:'left midfielder',CMF:'central midfielder',RMF:'right midfielder',LAM:'left attacking midfielder',CAM:'attacking midfielder',RAM:'right attacking midfielder',LFW:'left winger',CFW:'centre-forward',RFW:'right winger'};
// Field units: 68 wide, 95 long. Home (side 0) attacks up, away (side 1) attacks down, for the whole match.
const W = 68, H = 95, CX = 34, CY = 47.5, GKZ = 15, MX = 3, MY = 11, VW = W + 2 * MX, VH = H + 2 * MY, C = { x: CX, y: CY };
const ZLINE = [1,1,1,2,2,2,3,3,3,4,4,4,5,5,5,0], ZLANE = [0,1,2,0,1,2,0,1,2,0,1,2,0,1,2,1];
const SPM = 4; // seconds per match minute at 1x
const PACE = SPM / 6; // action timings were tuned at 6 s a minute; this scales them
const OLD_GAIT = (() => { try { return new URLSearchParams(location.search).get('gait') === 'old' } catch (e) { return false } })(); // ?gait=old draws the first run cycle
const OLD_POSE = (() => { try { return new URLSearchParams(location.search).get('pose') === 'old' } catch (e) { return false } })(); // ?pose=old draws the first kicks, with no lean on the ball and no chest control
const REACH = 6.2, HAND_H = 1.4, DIVE_UP = 1.4; // a full-length dive: feet to hands (model E's legs, torso and arms), the height of the hands, and how high the keeper is off the ground when they meet the ball, in field units
const sgn = (x) => (x < 0 ? -1 : 1), KY = 105 / 95; // KY: metres a field unit along the pitch (95 units draw 105 m)
// lateral distance from the feet at which a full dive's hands meet a ball at hand height, seen in the dimetric view; hh: the hands above the feet
const reachL = (d, hh = HAND_H - DIVE_UP) => { const b = -d * hh / 2; return (-b + Math.sqrt(b * b + 1.25 * (REACH * REACH - hh * hh))) / 1.25 };
const HOLD = { goal: 3.4, injury: 3.8, sub: 2.4, half: 2.8, end: 3.4, kick: 1.1, foul: .55, flag: .45, yellow: .55, red: 1.2, redStop: 2.4 };
const QUICK = .5; // stoppages (the ball going out of play, setting up a restart) last half of what the pace of play gives them
// the fastest a ball covers a flight, in field units a second (45 m/s across the pitch, 50 m/s along it): a pass, a cross, a shot, a ball off the
// woodwork and a ball going out of play each take at least their length / BALL_U seconds (fly), so none is drawn faster than a kick can send it
// (check-ball.mjs fails on a flight faster than 60 m/s on average)
const BALL_U = 45, fly = (d, t) => Math.max(t, d / BALL_U);
// A ball out of play rests beyond the line, still and drawn, OUT_HOLD s at 1x before it is fetched; after a shot off target it first rolls
// on OUT_ROLL field units; once fetched it stays hidden at least GONE_MIN s before it appears on its restart spot
const OUT_WIDE = 4; // how far, in metres, the taker of the next restart keeps from the ball's last touch before it goes out
const OUT_HOLD = .7, OUT_ROLL = 1.2, OUT_STOP = .35, GONE_MIN = .15; // OUT_STOP: the share of the 'out' segment the roll takes
// a ball out of play over a goal line comes to rest at least NET_GAP metres from the goal frame and its net, so it never reads as a goal;
// netGap: how far a point lies from the goal at the line gy, its frame and the net behind it (GW wide, GD deep), in metres. The timeline times it as
// if it rested NET_T m from the goal with MY_T units of view, as it did before it rested further out: it rolls further in the same time
// OUT_FAR: how much further on a shot off target goes beyond the line; OUT_GL: how far beyond the goal line a ball lost out over it after a contest
// rests, wide of the goal (a corner, a goal kick); OUT_GL_T, timed
const NET_GAP = 6.1, NET_T = 3.2, MY_T = 8, OUT_FAR = 2, OUT_GL = 4, OUT_GL_T = 2, netGap = (p, gy) => { const dy = (p.y - gy) * (gy === 0 ? -1 : 1), dx = Math.max(0, Math.abs(p.x - CX) - GW / 2), oy = dy < 0 ? -dy : Math.max(0, dy - GD); return Math.hypot(dx, oy * 105 / 95) };
// Set pieces, in field units as drawPitch draws them: the penalty spot from the goal line, the area's half-width and depth, the arc's radius;
// the ball over a thrower's head and at a header's head, at the figures' scale (FIG_H)
const SPOT_D = 10, BOX_W = 20.15, BOX_D = 14.9, ARC_R = 8.2, THROW_H = 5.5, HEAD_H = 4.5, FK_R = 9.6;
// the wall at a free kick, drawn only (no rule of the chain reads it). It stands WALL_M metres from the ball (Law 13), across the line
// from the ball to the centre of the goal, its clones WALL_GAP metres apart. Its size: 4 or 5 clones for a central free kick near the area,
// 2 or 3 from further out or from a wide angle. By the distance d to the centre of the goal and the angle off the goal's axis: d under 25 m and
// under 15 degrees, 5; d under 25 m and under 30 degrees, 4; otherwise 3 under 30 m and 2 from 30 m on. The ball of a blocked free kick meets it
// at the height of the clones' chests and heads (WALL_HIT, at the figures' scale); every other direct free kick goes over their heads (WALL_TOP)
const WALL_M = 9.15, WALL_GAP = 1.05, WALL_HIT = [3.6, 4.5], WALL_TOP = 5.8, WALL_SET = .4; // WALL_SET: its clones are in their places that long before the kick
const wallN = (p, s) => { const dx = Math.abs(p.x - CX), dy = Math.abs(p.y - (s === 0 ? 0 : H)) * KY, d = Math.hypot(dx, dy), ang = Math.atan2(dx, dy) * 180 / Math.PI; return d < 25 && ang < 30 ? (ang < 15 ? 5 : 4) : d < 30 ? 3 : 2 };
// the wall of a free kick from p by side s: u the way to the goal's centre and v across it, in metres; at(a, o) the point a metres along u and o across;
// pts its clones' places from one end to the other
const wallOf = (p, s) => {
  const n = wallN(p, s), gx = CX - p.x, gy = ((s === 0 ? 0 : H) - p.y) * KY, L = Math.hypot(gx, gy) || 1, u = { x: gx / L, y: gy / L }, v = { x: -u.y, y: u.x };
  const at = (a, o) => ({ x: p.x + u.x * a + v.x * o, y: p.y + (u.y * a + v.y * o) / KY });
  return { n, u, v, at, c: at(WALL_M, 0), pts: Array.from({ length: n }, (_, i) => at(WALL_M, (i - (n - 1) / 2) * WALL_GAP)) };
};
const SP_NAME = { 'throw-in': tr('THROW-IN'), 'free-kick': tr('FREE KICK'), penalty: tr('PENALTY'), corner: tr('CORNER'), 'goal-kick': tr('GOAL KICK') };
const CARDS = new Set(['yellow', 'second-yellow', 'red']), SUBK = new Set(['sub', 'injury-sub', 'short']);
// a side gone down to ten after an injury with no change left ('short'): the engine names the clone in `a`; the page reads the clone
// coming on in `a` and the one going off in `b`, so he goes off at the stop instead of staying off the pitch until it
// (one copy per event, so the line-ups' marks know it marked)
const subEvs = new WeakMap(), subEv = (e) => { if (!(e.k === 'short' && e.a && !e.b)) return e; let c = subEvs.get(e); if (!c) subEvs.set(e, (c = { ...e, a: null, b: e.a })); return c };
const ownGoalY = (s) => (s === 0 ? H : 0); // the goal line a side defends
const minLbl = (r) => (r.p ? `${r.t}+${r.p}` : `${r.t}`); // 45+2, 90+3 in added time
const LD = { DF: .2, DM: .31, MF: .42, AM: .54, FW: .64 }, LATW = { DF: .11, DM: .2, MF: .12, AM: .18, FW: .2 };
const SHOTS = new Set(['goal', 'own-goal', 'save', 'wide', 'blocked']), OUTS = new Set(['throw-in', 'corner', 'goal-kick']); // a free kick the wall blocks is a shot too; OUTS: a contest that ends with the ball out of play
const BACK_IN = new Set(['rebound', 'attack', 'defend', 'gather', 'throw-in', 'offside', 'foul', 'whistle']); // WM-197: the re of a shot off the woodwork whose ball comes back into play,
// before a throw-in, an offside or a foul (the act after it, rs, is the contest that ends in it) or a whistle, after which the keeper has it as after a gather
const ROUND_END = new Set(['goal', 'shot', 'goal-kick', 'corner', 'throw-in', 'keep', 'recovered']); // rounded ends drawn as a dribble past the keeper
const breakAct = (a) => !!a && a.cn === true && a.k !== 'lost' && a.k !== 'offside'; // a break drawn as a run up the pitch
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
const hyp = (p, q) => Math.hypot(p.x - q.x, p.y - q.y), lp = (p, q, t) => ({ x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t) });
const toward = (p, q, maxd) => { const d = hyp(p, q); return d <= maxd || d < 1e-9 ? { x: q.x, y: q.y } : lp(p, q, Math.max(0, maxd) / d) }; // from p towards q, at most maxd
// Planning speeds, in field units a second at 1x: how fast the timeline counts on a clone to run to the ball, to drift back to his place after playing it,
// and to carry it. The figures can run faster (up to RUSH_MAX), so a planned run is on time; a run starts at most LOOK_FAR seconds before the touch.
const V_RUN = 10, V_BACK = 6, V_CARRY = 16, CARRY_MAX = 12, LOOK = 2.2, LOOK_FAR = 6, RUSH_MAX = 32, V_TAKE = 22; // V_TAKE: a clone hurrying to take a restart; LOOK_FAR: how long before a touch a clone with far to run may set off
const RUSH_MS = RUSH_MAX * PACE; // that top speed as a figure's `ms` takes it: no clone on his way to a place runs faster
const PRESS_T = .65, V_PRESSED = 21; // how long an opponent is on the clone in control before he loses the ball out of play, and how fast that clone runs with it, chased
const V_SHAPE = 9 / PACE; // the top speed at which a clone goes to his place in the shape (`f.ms` 9 in `targets`, `smooth`)
const SEEN = 1.2; // how long before a minute starts the page knows at least what it holds (HOST.LEAD, less the time the engine takes to play it)
const V_RUSH = RUSH_MAX * PACE / 1.4; // the mean pace of a clone who hurries
const SHAPE_S = 2; // the width in seconds of the Gaussian average that keeps the shape with the play, not each touch, over the samples known by the current minute
const OG_PASS = 6; // the shortest ball, in metres, played in to the author of an own goal
const HOLD_D = .9; // how far behind the ball a clone stands to play it
const RUN_ON = 2.9; // UI-981: the gait cycle of a running figure (f.gait 2), one stride on each foot: the least a break's runner runs on to the ball
const STEP_OFF = 3.5; // UI-1161: how far, in metres, the clone who cuts out or reads a pass stands from its way when it is played
const RUN_UP = .4; // the run-up to a penalty, a corner, a goal kick or a free kick, when the restart leaves him the time, seconds
const DIST_H = { roll: .25, hurl: 5.2, punt: 1.1 }; // the ball's height as a keeper rolls it out, lets go of a throw over his head, kicks it from his hands
const OFF_M = 2.2, OFF_MIN = 1.8, OFF_HOLD = 1.4; // how far beyond the second-last opponent, and the ball, a clone caught offside stands; how long the carrier holds the ball before he plays it to him
const easeOut = (t) => 1 - (1 - t) * (1 - t), easeSoft = (t) => 1 - Math.pow(1 - t, 1.5), easeIO = (t) => (t < .5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));
function hash(a, b, c) { let h = 2166136261 ^ a; h = Math.imul(h ^ b, 16777619); h = Math.imul(h ^ c, 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return (h >>> 0) / 4294967296 }
const toField = (s, d, l) => (s === 0 ? { x: W * l, y: H * (1 - d) } : { x: W * (1 - l), y: H * d });
const toFrame = (s, p) => (s === 0 ? { d: 1 - p.y / H, l: p.x / W } : { d: p.y / H, l: 1 - p.x / W });
const back = (s) => (s === 0 ? 1 : -1); // y direction towards the side's own goal
const gmAt = (v, s) => ({ x: v.x + (v.x < CX ? 1.1 : -1.1), y: v.y + back(s) * .6 }); // the keeper's team-mate who goes for his long goal kick, beside the clone who wins it
const oppGoalY = (s) => (s === 0 ? 0 : H);
const inBox = (p, gy) => Math.abs(p.x - CX) < BOX_W && Math.abs(p.y - gy) < BOX_D;
// a throw-in carries at most THROW_M metres, THROW_BOX into the opponents' area for a header; further, it goes to the team-mate nearest the point THROW_R metres on the way,
// who plays it on. hypM: a distance in metres (a unit along the pitch is 105/95 m); towardM: from p towards q, at most m metres
const RELAY_M = 35; // the longest pass back a move from the FW line is drawn with before it goes through a second team-mate
// a forward's pass back goes at most SHORT_M metres, to a team-mate with no opponent within FREE_M of where he takes it,
// never to the last line (a DF or the keeper); a full-back's ball to the far full-back goes straight only when no opponent stands within
// FREE_M of him or PATH_M of the ball's path, and then FB_P of the time; a switch of play (the ball across half the pitch's width or more)
// goes forward on a diagonal, more than SW_DEG towards the other goal, where the receiver can meet it so; one still square goes through the
// middle but straight SW_P of the time. The opponents are judged anywhere they may be drawn, FREE_X metres further, as they move on while
// the ball travels; a forward with no team-mate free to take it back holds the ball up for up to 2 s first
const SHORT_M = 20, FREE_M = 5, PATH_M = 5, FB_P = .25, SW_DEG = 15, SW_P = .3, FREE_X = 4;
const THROW_M = 25, THROW_BOX = 35, THROW_R = 18, hypM = (p, q) => Math.hypot(p.x - q.x, (p.y - q.y) * 105 / 95), towardM = (p, q, m) => { const d = hypM(p, q); return d <= m ? { x: q.x, y: q.y } : lp(p, q, m / d) };
const throwCap = (to, s) => (Math.abs(to.y - (s === 0 ? 0 : H)) < BOX_D && Math.abs(to.x - CX) < BOX_W ? THROW_BOX : THROW_M); // s: the side throwing
// a clone runs with the ball, from where he gets it to where he plays it, at most CARRY_LEN metres and at most CARRY_SIDE metres across the
// pitch, the 95th percentiles of Wyscout's carries of 5 m or more (five leagues, 2017/18). Further, he plays a give-and-go with the team-mate
// nearest the middle
const CARRY_LEN = 36.5, CARRY_SIDE = 19.7, tooFar = (p, q) => hypM(p, q) > CARRY_LEN - .3 || Math.abs(q.x - p.x) > CARRY_SIDE - .3;
const MOUTH_W = 9.5, MOUTH_D = 9, inMouth = (p, gy) => Math.abs(p.x - CX) < MOUTH_W && Math.abs(p.y - gy) * 105 / 95 < MOUTH_D; // right in front of the goal, in metres from its middle and from its line: nobody runs the ball there to lose it over the line
const carryCap = (S0, A, B) => { if (!tooFar(S0, B)) return B; let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const md = (lo + hi) / 2; if (tooFar(S0, lp(A, B, md))) hi = md; else lo = md } return lp(A, B, lo) }; // the furthest point from A towards B a carry begun at S0 reaches within them
// a clone runs with the ball towards his own goal at most BACK_RUN_M metres from the point nearest the other goal he has had it at in his
// spell; a move that takes it further back goes by passes between team-mates. 20 m leaves 5 m below the 25 m the match scan counts as a carry
// back.
// fwdOf: of p and q, the one further from side s's own goal line (either may be null); backM: metres p is behind top for side s
const BACK_RUN_M = 20, fwdOf = (s, p, q) => (!q ? p : !p ? q : Math.abs(q.y - ownGoalY(s)) > Math.abs(p.y - ownGoalY(s)) ? q : p), backM = (s, top, p) => (Math.abs(top.y - ownGoalY(s)) - Math.abs(p.y - ownGoalY(s))) * KY;
// runsBack: a run with the ball from top to P for side s goes more than BACK_RUN_M back; not when top lies in the own last fifth and the clone is wide of the box at p
// (his run stays under 21 m there, and a ball from there into his own box is what the wide-box rule avoids)
const runsBack = (s, top, p, P) => backM(s, top, P) > BACK_RUN_M && !(Math.abs(top.y - ownGoalY(s)) < H * .2 && Math.abs(p.x - CX) > BOX_W);
// how far from the goal a shot is struck, in metres to the centre of the goal, by kind: bands [from, to, share in %] as Wyscout measures them;
// the band "35 m or more" is drawn up to 40 m, and bands under 0.5% are left out. open: with the foot in open play inside the area; long: outside
// it (DEC-48); header: in open play; headerSP and footSP: after a corner or a crossed free kick; fk: a direct free kick
const SHOT_BANDS = {
  open: [[3, 6, 3.5], [6, 11, 15.9], [11, 16.5, 50.1], [16.5, 20, 23.2], [20, 25, 7.2]],
  long: [[16.5, 20, 8.0], [20, 25, 29.5], [25, 30, 38.7], [30, 35, 18.8], [35, 40, 5.1]],
  header: [[3, 6, 7.1], [6, 11, 48.7], [11, 16.5, 40.7], [16.5, 20, 2.8]],
  headerSP: [[3, 6, 8.7], [6, 11, 51.4], [11, 16.5, 37.5], [16.5, 20, 2.0]],
  footSP: [[3, 6, 5.5], [6, 11, 15.1], [11, 16.5, 22.4], [16.5, 20, 12.8], [20, 25, 16.6], [25, 30, 18.5], [30, 35, 7.8], [35, 40, 1.4]],
  fk: [[16.5, 20, 2.8], [20, 25, 18.9], [25, 30, 45.8], [30, 35, 26.5], [35, 40, 5.6]],
  // an own goal is turned in from inside the box
  og: [[1.5, 6, 45], [6, 11, 45], [11, 16, 10]],
};
const shotKind = (a) => { if (a.k === 'own-goal' && a.og) return 'og'; const sp = a.sp === 'corner' || (a.sp === 'free-kick' && a.out === 'cross'); return a.how === 'header' ? (sp ? 'headerSP' : 'header') : sp ? 'footSP' : a.how === 'free-kick' ? 'fk' : a.how === 'long' || a.how === 'open' ? a.how : null };
const inArea = (p, gy, m = 0) => Math.abs(p.x - CX) < BOX_W - m && Math.abs(p.y - gy) < BOX_D - m / KY; // m: metres inside its lines (negative: outside them)
// where a shot of kind k by side s is struck: a distance drawn with u from the kind's bands, among the distances, every 0.5 m, at which a point passes ok(p);
// at that distance, the point that passes ok nearest to ref, tried every 2° up to 76° either side of straight out from the goal. null when none passes
function strikeAt(s, k, u, ref, ok) {
  const gy = oppGoalY(s), inn = s === 0 ? 1 : -1, cand = []; let tot = 0;
  for (const [lo, hi, w] of SHOT_BANDS[k]) for (let d = lo + .25; d < hi; d += .5) {
    let best = null, bd = Infinity;
    for (let deg = -76; deg <= 76; deg += 2) { const t = deg * Math.PI / 180, p = { x: CX + d * Math.sin(t), y: gy + inn * d * Math.cos(t) / KY }; if (p.x < 2 || p.x > W - 2 || !ok(p)) continue; const e = hypM(p, ref); if (e < bd) { bd = e; best = p } }
    if (best) cand.push([best, tot += w / ((hi - lo) / .5)]);
  }
  if (!cand.length) return null;
  const x = u * tot; return (cand.find((c) => c[1] >= x) || cand[cand.length - 1])[0];
}
const clampField = (p) => ({ x: clamp(p.x, 2.5, W - 2.5), y: clamp(p.y, 2.5, H - 2.5) });
const gkPoint = (s, k) => toField(s, .045, .5 + (k - .5) * .1);
function zonePoint(s, z, k1, k2) {
  if (z === GKZ) return gkPoint(s, k1);
  const l = ZLINE[z], n = ZLANE[z];
  return clampField(toField(s, Math.min((l - .5) / 5 + (k1 - .5) * .12, .93), (n + .5) / 3 + (k2 - .5) * .17));
}
// the point of zone z (in the frame of side s) nearest to p, at least `inset` inside its edges (on the pitch, as clampField keeps it):
// every move ends inside the zone the chain gives the next action, so the duel or the shot that follows is drawn there
const ZIN = 1.5;
const zoneOff = (s, z, p) => { const r = zoneRect(s, z); return Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.w), Math.max(r.y - p.y, 0, p.y - r.y - r.h)) }; // how far a point lies outside a zone (field units)
function intoZone(s, z, p, inset = ZIN) {
  const r = zoneRect(s, z), x0 = Math.max(r.x, 2.5), x1 = Math.min(r.x + r.w, W - 2.5), y0 = Math.max(r.y, 2.5), y1 = Math.min(r.y + r.h, H - 2.5);
  const ix = Math.min(inset, (x1 - x0) / 2), iy = Math.min(inset, (y1 - y0) / 2), q = { x: clamp(p.x, x0 + ix, x1 - ix), y: clamp(p.y, y0 + iy, y1 - iy) };
  for (const o of ZOUT) if (o.s === s && o.z === z && inBox(q, o.gy)) return outOfArea(q, o.gy, x0, x1, y0, y1);
  return q;
}
// p's point in zone z when p lies in it, else in the zone one step from z towards p (its line and lane moved by the sign of p's)
function zoneOrNext(s, z, p, inset = ZIN) {
  if (zoneOff(s, z, p) === 0) return intoZone(s, z, p, inset);
  const f = toFrame(s, p), pl = clamp(Math.floor(f.d * 5) + 1, 1, 5), pn = clamp(Math.floor(f.l * 3), 0, 2);
  const zl = clamp(ZLINE[z] + Math.sign(pl - ZLINE[z]), 1, 5), zn = clamp(ZLANE[z] + Math.sign(pn - ZLANE[z]), 0, 2);
  return intoZone(s, (zl - 1) * 3 + zn, p, inset);
}
// a foul the export does not make a penalty, committed by the side defending an area, is a free kick outside that area. ZOUT: while the timeline
// builds the action before such a foul and the foul itself, the foul's zone { s, z } and the goal line gy of that area. A point placed in that zone
// stays outside the area: in front of it, FK_OUT units clear of its line and short of the zone's far edge, straight out from where it was; beside the
// area only when the zone has no room in front of it
let ZOUT = [];
const FK_OUT = 2.5;
function outOfArea(q, gy, x0, x1, y0, y1) {
  const inn = gy === 0 ? 1 : -1, far = gy === 0 ? y1 : H - y0, c = [];
  if (far - .5 >= BOX_D + .3) return { x: q.x, y: gy + inn * clamp(BOX_D + FK_OUT, BOX_D + .3, far - .5) };
  { const lo = Math.max(x0 + .5, CX + BOX_W + .3), hi = x1 - .5; if (lo <= hi) c.push({ x: clamp(CX + BOX_W + FK_OUT, lo, hi), y: q.y }) } // beside it
  { const lo = x0 + .5, hi = Math.min(x1 - .5, CX - BOX_W - .3); if (lo <= hi) c.push({ x: clamp(CX - BOX_W - FK_OUT, lo, hi), y: q.y }) }
  return c.length ? c.reduce((a, b) => (hyp(a, q) <= hyp(b, q) ? a : b)) : q;
}
function shotEnd(kind, s, k1, k2) {
  const gy = oppGoalY(s), past = s === 0 ? -1 : 1;
  if (kind === 'goal' || kind === 'own-goal') return { x: CX + (k1 - .5) * 6, y: gy + past * 1.5 };
  if (kind === 'save') return { x: CX + (k1 - .5) * 5, y: gy - past * 1.8 };
  return { x: CX + (k1 < .5 ? -1 : 1) * 8, y: gy + past * 4, over: k2 >= .7 }; // off target: replaced by wideEnd once the shooter's spot is known
}
function wideEnd(Ps, s, k1, over, gap = NET_GAP, my = MY, far = OUT_FAR) { // off target the line from the shooter crosses the goal line wide of a post, or between the posts and over the bar, and the ball lands beyond it
  const gy = oppGoalY(s), past = s === 0 ? -1 : 1, dy = Math.max(1, Math.abs(gy - Ps.y)), beyond = (over ? 5 : 4) + far;
  let side = k1 < .5 ? -1 : 1; if (!over && dy < 8 && Math.abs(Ps.x - CX) > GW / 2) side = Ps.x > CX ? 1 : -1; // close to the line it misses on the near side
  let xc = over ? CX + (k1 - .5) * GW * .7 : CX + side * (GW / 2 + 1.2 + Math.abs(k1 - .5) * 5);
  for (let it = 0; ; it++) {
    const ux = xc - Ps.x, uy = past * dy, L = Math.hypot(ux, uy), ex = ux / L, ey = uy / L; // on along its path, at least 1.5 beyond the line
    const rx = Math.abs(ex) > 1e-9 ? (ex > 0 ? W + MX - 1 - xc : xc + MX - 1) / Math.abs(ex) : Infinity, ry = (my - 1) / Math.abs(ey); // how far on it can go and stay on the canvas, 1 in from its edge
    let run = Math.min(rx - OUT_ROLL, Math.max(1.5 / Math.abs(ey), Math.min(beyond, ry - OUT_ROLL))); // where it rests, OUT_ROLL further on, is on the canvas too
    const rest = (r) => ({ x: xc + ex * (r + OUT_ROLL), y: gy + ey * (r + OUT_ROLL) });
    // wide and running on towards the goal, it stays outside the side netting: it crosses the line further out, so it rests NET_GAP m beyond the frame
    if (!over && ex * side < 0 && it < 20) { const lat = Math.abs(rest(run).x - CX) - GW / 2; if (lat < gap + .1) { xc += side * (gap + .1 - lat); continue } }
    while (netGap(rest(run), gy) < gap && run + .1 <= Math.min(rx, ry) - OUT_ROLL) run += .1; // on until it rests clear of the goal and its net
    return { x: xc + ex * run, y: gy + ey * run, over };
  }
}
// WM-186: a shot off the woodwork meets the frame on the goal line: a post (the near one from wide, either from in front) between 2 and 4.6 up, or the bar
function woodStrike(Ps, s, k1, k3, bar) {
  const gy = oppGoalY(s);
  if (bar) return { x: CX + (k1 - .5) * GW * .7, y: gy, h: GH, bar: true, side: 0 };
  const side = Math.abs(Ps.x - CX) > GW / 2 ? Math.sign(Ps.x - CX) : k1 < .5 ? -1 : 1;
  return { x: CX + side * GW / 2, y: gy, h: 2 + k3 * 2.6, bar: false, side };
}
// and goes on beyond the goal line, where the miss sends it: off the post wide of it, off the bar up and over; it rests, OUT_ROLL further on, inside the view
function woodRest(Wp, Ps, s, k4, gap = NET_GAP, my = MY, far = OUT_FAR) {
  const gy = oppGoalY(s), past = s === 0 ? -1 : 1;
  let dx = Wp.bar ? (Wp.x - Ps.x) * .12 + (k4 - .5) * 2 : Wp.side * (1.8 + k4 * 1.6), dy = Wp.bar ? 2.4 : 2.2; const L = Math.hypot(dx, dy);
  const at = (k) => ({ x: Wp.x + dx * k + dx / L * OUT_ROLL, y: gy + past * (dy * k + dy / L * OUT_ROLL) }); // where it rests, OUT_ROLL on from where it lands
  let k = 1 + far / dy; while (netGap(at(k), gy) < gap && k < 6) k += .05; dx *= k; dy *= k; // far enough to rest clear of the goal and its net
  const pull = Math.max(0, dy + OUT_ROLL * dy / (L * k) - (my - 1)) * (L * k) / dy; // pulled back along its path when it would roll off the canvas
  return { x: Wp.x + dx * (1 - pull / (L * k)), y: gy + past * dy * (1 - pull / (L * k)), from: Wp };
}
// WM-197: or it comes back into play, down in front of the goal inside the zone of the action that follows (tz, in the frame of side ts): off the bar
// back out towards the shooter, off a post out to that post's side. The ball the keeper gathers comes down a few metres out, inside the posts
function woodBack(Wp, Ps, s, ts, tz, k4) {
  const gy = oppGoalY(s), inn = s === 0 ? 1 : -1;
  if (tz === GKZ) return { x: clamp(lerp(Wp.x, CX, .5) + (k4 - .5) * 2, CX - GW / 2 + 1, CX + GW / 2 - 1), y: gy + inn * (2.5 + k4 * 2) };
  const dx = Wp.bar ? (Ps.x - Wp.x) * .3 + (k4 - .5) * 6 : Wp.side * (1 + k4 * 5), d = 6 + k4 * 7;
  return intoZone(ts, tz, clampField({ x: Wp.x + dx, y: gy + inn * d }));
}

// ── names (DEC-62): the panel's switch, one state with the intro, from ../shared/names-switch.js ──
/*__SWITCH__*/
let mode = NAMES.legends('fr-chronicle-names') ? 'l' : 'c', was = mode; // was: the mode the switch's transition leaves
let mi = 0, m = M[0], T = null, buildingT = null;
const OO = new WeakMap(); // an action's one-on-one timing: when the keeper starts off his line and the shot or dribble
const BRK = new WeakMap(); // a break defender's starting depth, so his retreat towards his own goal stays bounded
function keeperRushPoint(s, ball, fwd, stopM = 2) { // where a keeper comes off his line towards the ball, at most 12 m out, stopping stopM short of the forward
  const gy = oppGoalY(s), dirY = gy === 0 ? 1 : -1, fx = fwd ? fwd.x : ball.x, fy = fwd ? fwd.y : ball.y;
  const offM = clamp(Math.abs(fy - gy) * KY - stopM, 3.2, 12), ty = clamp(gy + dirY * offM / KY, 2.5, H - 2.5);
  let tx = clamp(fx, 3, W - 3);
  const dym = Math.abs(fy - ty) * KY;
  if (stopM > 0 && Math.hypot(tx - fx, dym) < 2.2) { const need = Math.sqrt(Math.max(0, 2.2 * 2.2 - dym * dym)), dirX = fx === CX ? 0 : Math.sign(CX - fx); tx = clamp(fx + dirX * need, 3, W - 3) }
  return { x: tx, y: ty };
}
const otherMode = () => (mode === 'l' ? 'c' : 'l');
const nameIn = (md, r) => (r ? m.apps[r[0]][r[1]][md] : '');
const clubNIn = (md, s, mm = m) => (md === 'l' ? mm.legend[s] : mm.names[s]); // under Legends a fictional club shows the real club(s) it stands for
const clubSIn = (md, s, mm = m) => (md === 'l' ? mm.legendShort[s] : mm.short[s]);
const nameOf = (r) => nameIn(mode, r), clubN = (s, mm = m) => clubNIn(mode, s, mm), clubS = (s, mm = m) => clubSIn(mode, s, mm);
// DEC-53: in the line-ups a legend's name carries his prime year, as two digits after an apostrophe; the match page's lines keep the bare name
const fullIn = (md, r) => (md === 'l' && m.apps[r[0]][r[1]].py != null ? `${nameIn('l', r)} ’${m.apps[r[0]][r[1]].py}` : nameIn(md, r));
// on the canvas, while the switch's transition runs, a name scrambles from the mode left into the mode chosen
const scr = (a, b) => (NAMES.active() ? NAMES.scrambleAt(a, b, NAMES.progress()) : b);
const nameAt = (r) => scr(nameIn(was, r), nameOf(r)), clubNAt = (s) => scr(clubNIn(was, s), clubN(s)), clubSAt = (s) => scr(clubSIn(was, s), clubS(s));
const fill = (t) => t.replace(/⟦(\d):(\d+)⟧/g, (_, s, k) => m.apps[+s][+k][mode]).replace(/⟦c(\d)⟧/g, (_, s) => clubN(+s));
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// a name in markup, with the other mode's kept for the transition
const altHTML = (now, alt, cls = '', tag = 'span') => `<${tag}${cls ? ` class="${cls}"` : ''} data-alt="${esc(alt)}">${esc(now)}</${tag}>`;
// the attributes that make a name a key to its clone's card, only hosted and when the appearance has an id
const ckAttrs = (id) => (HOSTED && id != null ? { role: 'button', tabindex: '0', 'data-testid': 'name-key', 'data-clone': String(id) } : null);
const attrHTML = (a) => Object.entries(a).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
const fillHTML = (t) => t.split(/(⟦\d:\d+⟧|⟦c\d⟧)/).map((p) => { const x = /^⟦(\d):(\d+)⟧$/.exec(p), c = /^⟦c(\d)⟧$/.exec(p); return x ? altHTML(nameOf([+x[1], +x[2]]), nameIn(otherMode(), [+x[1], +x[2]]), 'nm') : c ? altHTML(clubN(+c[1]), clubNIn(otherMode(), +c[1])) : esc(p) }).join('');

