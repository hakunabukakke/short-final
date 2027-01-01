// Runways that cross. Each keeps its own traffic (rw.user, rw.next ...); the place where they meet is shared, and is looked at in time:
// from when to when will somebody be in it? A landing that is on its way comes first. A departure starts when it will be through with room
// to spare, an arrival is only cleared for a moment when nobody else is in there, and one that still finds it taken goes around.
// One at a time (13.72): the time of a take-off counts from the start of its roll, that of a landing from the threshold, until it is through the crossing, or
// down to taxi speed short of it. So nobody begins on one runway while somebody is still at it on the other.
import { AIRCRAFT, vTd, vRot, landRoll, takeRoll } from '../config.js';
import { idx, LEN } from './util.js';
import { AXIS, tilesOf, rwOrg, rwAlong, rwLat } from './geom.js';
import { compilePath, speedAt, pointAt } from './graph.js';

const M = .45, WIDE = 1.75;                                                // seconds kept free on either side; half the width that has to be clear
// Who crosses whom, where along each: worked out again whenever something is built. g._xOf: runway id -> [{rw, by, p, h, key}]
export function findCrossings(g) {
  const of = g._xOf = new Map(), R = g._rws; g._xs = new Map();
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const a = R[i], b = R[j]; if (a.axis === b.axis) continue; const own = new Set(tilesOf(a).map(([x, y]) => idx(x, y))); if (!tilesOf(b).some(([x, y]) => own.has(idx(x, y)))) continue;
    const A = AXIS[a.axis].u, B = AXIS[b.axis].u, o = rwOrg(a), q = rwOrg(b), sin = A[0] * B[1] - A[1] * B[0], dx = q[0] - o[0], dy = q[1] - o[1], h = WIDE / Math.abs(sin), key = a.id + 'x' + b.id;
    const put = (r, by, p) => { const l = of.get(r.id); (l || of.set(r.id, []).get(r.id)).push({ rw: r, by, p, h, key }); }; put(a, b, (dx * B[1] - dy * B[0]) / sin); put(b, a, (dx * A[1] - dy * A[0]) / sin);
  }
}
export const crossesOf = (g, rw) => (g._xOf && g._xOf.get(rw.id)) || [];
export const mayCross = (g, x, y, axis, ext) => g._rws.every(r => r === ext || r.axis !== axis || Math.abs(rwLat(r, x + .5, y + .5)) > 2.2 || rwAlong(r, x + .5, y + .5) < -1 || rwAlong(r, x + .5, y + .5) > r.len + 1);

// ---- when -----------------------------------------------------------------------------------------
const Q = [0, 0];
// The stretch of somebody's way that lies in the crossing: [from, to] in path distance, or null.
function stretch(g, c, C) {
  let a = -1, b = -1; for (let s = 0; s <= c.len + .2; s += .25) { pointAt(c, Math.min(s, c.len), Q); if (Math.abs(rwLat(C.rw, Q[0], Q[1])) < 1.6 && Math.abs(rwAlong(C.rw, Q[0], Q[1]) - C.p) < C.h) { if (a < 0) a = s; b = s; } } return a < 0 ? null : [a, Math.min(b, c.len)];
}
function pathIn(g, x, c, C) { const k = x.id + C.key + C.rw.id; let e = g._xs.get(k); if (!e || e.wp !== x.path.wp) { if (g._xs.size > 300) g._xs.clear(); g._xs.set(k, e = { wp: x.path.wp, r: stretch(g, c, C) }); } return e.r; }
function pathFor(g, x) { if (!x.path) return null; const c = g._paths.get(x.id); if (c && c.wp === x.path.wp) return c; const n = compilePath(g, x.path.wp, x.type, x.path.rev); n.wp = x.path.wp; g._paths.set(x.id, n); return n; }
// Seconds to roll from s to each of two marks further along, as rollAlong would.
function rollTo(c, s, v, br, m0, m1, cap = 99) {
  let t = 0, t0 = m0 <= s ? 0 : -1; const end = Math.min(m1, c.len); while (s < end && t < 90) { const vt = Math.max(.3, Math.min(cap, speedAt(c, s))); v = v > vt ? Math.max(vt, v - (v > 3 && br ? br : 3.2) * .1) : Math.min(vt, v + .14); s += v * .1; t += .1; if (t0 < 0 && s >= m0) t0 = t; } if (t0 < 0) t0 = t; return [t0, t];
}
const TD = 5.2, qOf = (C, act) => act ? C.rw.len - C.p : C.p, brake = (rw, t) => { const v = vTd(t), roll = Math.min(landRoll(t), Math.max(3, rw.len - TD - 1.6)); return (v * v - 1) / (2 * roll); };
// A landing that is u tiles past the threshold (below nought: still out), with its way in.
function landing(g, C, type, act, u, c, r, roll) {
  const l = there(g, C, type, act, u, c, r, roll), v = vTd(type), thr = u >= 0 ? 0 : Math.max(0, -3 - u) / (v + 1.4) + (Math.min(0, -3 - u) + 3) / (v + .35); if (l) return [Math.min(l[0], thr), l[1]];
  const q = qOf(C, act), h = C.h + LEN(type) / 2; if (roll) return roll.v > SLOW && !r && roll.ahead ? [0, slowed(c, roll.s, roll.v, brake(C.rw, type))] : null;
  return u < q + h && q + h > TD ? [thr, thr + (TD - Math.max(0, Math.min(TD, u))) / (v + .35) + slowed(c, 0, v, brake(C.rw, type))] : null;
}
const SLOW = 2.4;
function slowed(c, s, v, br) { let t = 0; while (s < c.len && t < 40 && v > SLOW) { const vt = Math.max(.3, speedAt(c, s)); v = v > vt ? Math.max(vt, v - (v > 3 && br ? br : 3.2) * .1) : Math.min(vt, v + .14); s += v * .1; t += .1; } return t; } // it keeps its speed up as far as its exit
function there(g, C, type, act, u, c, r, roll) {
  const h = C.h + LEN(type) / 2, q = qOf(C, act), v = vTd(type); if (roll) { if (!r) return null; if (roll.s > r[1] + LEN(type) / 2) return null; const [a, b] = rollTo(c, roll.s, roll.v, brake(C.rw, type), r[0] - LEN(type) / 2, r[1] + LEN(type) / 2, roll.cap); return [a, b]; }
  const far = Math.max(0, -3 - u) / (v + 1.4), near = Math.max(0, u + 3), air = k => k <= -3 ? Math.max(0, k - u) / (v + 1.4) : far + Math.max(0, k + 3 - near) / (v + .35), at = air(TD);
  if (q - h < TD) { if (u > q + h) return null; const t0 = u >= q - h ? 0 : air(q - h); if (q + h <= TD) return [t0, air(q + h)]; return [t0, r ? at + rollTo(c, 0, v, brake(C.rw, type), 0, r[1] + LEN(type) / 2)[1] : air(q + h)]; }
  if (!r) return null; const [a, b] = rollTo(c, 0, v, brake(C.rw, type), r[0] - LEN(type) / 2, r[1] + LEN(type) / 2); return [at + a, at + b];
}
function leaving(C, type, act, u, v = 0, t = 0) { // a departure at u, rolling at v
  const h = C.h + LEN(type) / 2, q = qOf(C, act); if (u > q + h) return null; const vr = vRot(type), a = vr * vr / (2 * Math.max(3, Math.min(takeRoll(type), C.rw.len - 4) - .5)), lag = Math.max(0, .26 - t * .5);
  const when = d => { if (d <= 0) return 0; const run = Math.max(0, (vr * vr - v * v) / (2 * a)); return lag + (d < run ? (Math.sqrt(v * v + 2 * a * d) - v) / a : Math.max(0, vr - v) / a + (d - run) / (Math.max(v, vr) + .8)); }; return [0, when(q + h - u)]; // from the start of the roll
}
// From when to when somebody already cleared is in the crossing.
export function stay(g, x, C) {
  const p = x.phase, L = LEN(x.type) / 2; if (x.ghost || x.xh) return null; if (p === 'takeoff' || p === 'climb') return x.runway === C.rw.id && x.z < 3 ? leaving(C, x.type, x.act, x.u, x.speed, x.t) : null;
  if (p === 'approach' || p === 'flare') { if (x.runway !== C.rw.id) return null; const c = pathFor(g, x); return c && landing(g, C, x.type, x.act, x.u + (x.dq || 0), c, pathIn(g, x, c, C)); }
  if (p === 'rollout' && x.runway === C.rw.id && x.speed > SLOW && !x.towed && x.halt === undefined) { const c = pathFor(g, x), r = c && pathIn(g, x, c, C); if (c && !r) { const q = qOf(C, x.act), at = rwAlong(C.rw, x.x, x.y), u = x.act ? C.rw.len - at : at; return u < q ? landing(g, C, x.type, x.act, u, c, null, { s: x.s, v: x.speed, cap: 99, ahead: 1 }) : null; } }
  if (!x.path || !x.zones || p === 'pushback' && !x.stage) return null; let k = -1; for (let i = x.zr; i < x.zones.length && i < Math.max(x.zg, p === 'pushback' ? x.zones.length : 0); i++) if (x.zones[i].r === C.rw.id) k = i; if (k < 0) return null;
  const c = pathFor(g, x), r = pathIn(g, x, c, C); if (!r || x.s - L > r[1] || r[0] > x.zones[k].b + 1) return null; if (x.halt !== undefined) return x.halt + L > r[0] ? [0, 1e3] : null;
  const [a, b] = p === 'rollout' ? landing(g, C, x.type, x.act, 0, c, r, { s: x.s, v: x.speed, cap: x.towed ? 1.35 : 99 }) || [0, 0] : rollTo(c, x.s, x.speed, 0, r[0] - L, r[1] + L, x.towed ? 1.35 : 99); return [a, r[1] + L > c.len - .3 && p !== 'taxi_in' && p !== 'rollout' && p !== 'pushback' ? 1e3 : b];
}
// Everybody on the other runway who will be in there: [[from, to, aircraft]]. ploughs count as always.
function others(g, C, me) {
  const out = [], by = C.by, D = g._xOf.get(by.id).find(q => q.key === C.key); if (by.user === -1) out.push([0, 1e3, null]);
  for (const x of g.state.aircraft) if (x !== me && (x.runway === by.id || x.zones && x.zones.length)) { const r = stay(g, x, D); if (r) out.push([r[0], r[1], x]); } return out;
}
const meets = (l, a, b, m) => l.find(o => a - m < o[1] && o[0] < b + m);

// ---- decisions ------------------------------------------------------------------------------------
const nameOf = rw => rw.names[rw.active], ask = (g, x, C) => { const W = g.x.xw || (g.x.xw = {}), w = W[C.key]; if (!w || g.x.sim - w.seen > 1 || w.id !== x.id) W[C.key] = { id: x.id, t: g.x.sim, seen: g.x.sim, need: 0 }; else w.seen = g.x.sim; return W[C.key]; };
const last = (g, C, k) => { (g.x.xl || (g.x.xl = {}))[C.key] = k; };
const wants = g => { const P = g.x.plough; return P && P.st === 0 && P.t > 20 ? P.rw : 0; };   // ploughs waiting by a runway for the one across it to fall quiet

// Lined up: may it go? Otherwise says who for.
export function mayRoll(g, x, rw) {
  for (const C of crossesOf(g, rw)) { const r = leaving(C, x.type, x.act, x.line ?? 0); if (!r) continue; const o = meets(others(g, C, x), r[0], r[1], M); if (o) { const w = ask(g, x, C); w.need = +(r[1] + M).toFixed(2); x.hold = 'Lined up, waiting for ' + (o[2] ? o[2].flight + ' on' : 'the plows on') + ' crossing runway ' + nameOf(C.by); return false; } }
  for (const C of crossesOf(g, rw)) last(g, C, 'g'); return true;
}
// Rolling slowly along its runway towards the crossing: how far may it go? Somebody landing or taking off across it cannot stop any more, so it waits.
export function holdShort(g, x, c, stop) {
  const was = x.xh; delete x.xh; const L = LEN(x.type) / 2; for (let i = x.zr; i < Math.min(x.zg, x.zones.length); i++) { const rw = g.state.objects[x.zones[i].r]; if (!rw) continue; for (const C of crossesOf(g, rw)) {
    const at = s => { pointAt(c, s, Q); return Math.abs(rwLat(rw, Q[0], Q[1])) < 1.6 && Math.abs(rwAlong(rw, Q[0], Q[1]) - C.p) < C.h; }, end = Math.min(c.len, x.zones[i].b + 1); if (x.s > end) continue; let a = -1, b = -1;
    for (let s = Math.max(0, Math.floor((x.s - L) * 4) / 4); s <= Math.min(end, x.s + 26); s += .25) if (at(s)) { if (a < 0) { if (s > x.s + 7) break; a = s; } b = s; } else if (a >= 0) break; if (a < 0 || a <= x.s + L - .05) continue; const lim = a - L - .15; if (!was && lim - x.s < x.speed * x.speed / 6.4) continue;
    const [t0, t1] = rollTo(c, x.s, x.speed, 0, a - L, b + L, x.towed ? 1.35 : 99), o = others(g, C, x).find(e => e[2] && (e[2].speed > 3.4 || e[2].phase === 'takeoff') && e[1] < 90 && t0 - M < e[1] && e[0] < t1 + M);
    if (o) { x.xh = 1; x.hold = 'Holding short of runway ' + nameOf(C.by) + ': ' + o[2].flight; const w = ask(g, x, C); w.need = +(t1 + 1).toFixed(2); stop = Math.min(stop, lim); } else if (was) last(g, C, 'g'); } } return stop;
}
// How long after it is lined up (at seconds from now) a departure will have to wait, as far as anybody can tell now. Infinity: no end in sight.
export function rollDelay(g, x, rw, at) {
  const cs = crossesOf(g, rw); if (!cs.length) return 0; let t = at; const L = cs.map(C => [leaving(C, x.type, x.act, x.line || 0), others(g, C, x)]).filter(e => e[0]);
  for (let n = 0; n < 12; n++) { let moved = false; for (const [r, l] of L) { const o = meets(l, t + r[0], t + r[1], M); if (o) { if (o[1] > 900) return Infinity; t = o[1] + M - r[0] + .01; moved = true; } } if (!moved) return t - at; } return t - at;
}
// Going onto a runway on the ground, along a way that leads through the crossing (turning round, or lining up in it).
export function mayEnter(g, x, z, c) {
  const rw = g.state.objects[z.r]; for (const C of crossesOf(g, rw)) { if (wants(g) === C.by.id) { x.hold = 'Holding short of runway ' + nameOf(rw) + ' for the plows'; return false; } const r = pathIn(g, x, c, C); if (!r || r[0] > z.b + 1 || r[1] < z.a - 1) continue; const L = LEN(x.type) / 2; let [a, b] = rollTo(c, x.s, x.speed, 0, r[0] - L, r[1] + L, x.towed ? 1.35 : 99); if (r[1] + L > c.len - .3) b += 7;
    const o = meets(others(g, C, x), a, b, M); if (o) { const w = ask(g, x, C); w.need = +(b + M).toFixed(2); x.hold = 'Holding short of runway ' + nameOf(rw) + ': ' + (o[2] ? o[2].flight : 'plows') + ' on crossing runway ' + nameOf(C.by); return false; } } return true;
}
// May an arrival be cleared now, u0 tiles out, along this way in? Returns the reason why not.
export function mayLand(g, x, rw, c, u0) {
  for (const C of crossesOf(g, rw)) {
    if (wants(g) === C.by.id && !x.emerg) return 'Plows are waiting to cross'; const r = landing(g, C, x.type, rw.active, u0, c, stretch(g, c, C)); if (!r) continue; const l = others(g, C, x), o = meets(l, r[0], r[1], 1); if (o) return 'Spacing with ' + (o[2] ? o[2].flight : 'the plows') + ' on crossing runway ' + nameOf(C.by);
    const w = g.x.xw && g.x.xw[C.key]; if (w && !x.emerg && g.x.sim - w.seen < 1 && (g.x.xl || {})[C.key] === 'a') { // one lands, one leaves: somebody is waiting to go through
      const D = g._xOf.get(C.by.id).find(q => q.key === C.key); let t = 0; for (const e of [...l, ...others(g, D, x)]) if (e[1] < 900 && e[0] < r[0]) t = Math.max(t, e[1]); if (r[0] < t + w.need + .8) return 'Leaving a gap for a departure on crossing runway ' + nameOf(C.by); }
  } return null;
}
export function cleared$(g, rw, c) { for (const C of crossesOf(g, rw)) if (stretch(g, c, C) || qOf(C, rw.active) < TD + C.h) last(g, C, 'a'); }
// On final. Close in: is it safe to go on? (true: go around). Further out: is it worth easing off?
export function finalCheck(g, x, rw, close) {
  for (const C of crossesOf(g, rw)) { const r = stay(g, x, C); if (!r) continue;
    for (const [a, b, o] of others(g, C, x)) { if (!(r[0] - (close ? o && o.phase === 'rollout' ? -.9 : .1 : .8) < b && a < r[1] + (close ? .1 : .6))) continue; if (o && (o.phase === 'approach' || o.phase === 'flare') && (close ? o.u < -1 && a > r[0] : a > r[0] || a === r[0] && o.id > x.id)) continue; return true; } } return false;
}
// The planner: landing on this runway at s keeps the ones across it closed for a moment.
export const besides = (g, rw) => crossesOf(g, rw).map(C => C.by);
export const quietAcross = (g, rw) => crossesOf(g, rw).every(C => !C.by.user && !C.by.next && !C.by.lu && !others(g, C, null).length);
