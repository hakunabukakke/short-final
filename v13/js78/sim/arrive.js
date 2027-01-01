// Where an aircraft is while it is too far away to see from the field: the way in over a corner post, along the downwind and round to final,
// the hold, and the climb out. Both maps use this, so an aircraft is in one place only. Kilometres from the middle of the field, x east, y south.
// The last 46 tiles before the runway and the climb over the field are the real aircraft of aircraft.js; everything here joins on to that.
import { valeOf } from './vale.js';
import { fitsLen } from './util.js';
import { D8, AXIS } from './geom.js';
import { rwPoint, rwDir } from './graph.js';
import { AIRCRAFT, vTd } from '../config.js';
import { regionOf, CITY, bearing } from '../regions.js';
export const TILE = .36, FAR = 46, FAF = FAR * TILE;                       // kilometres a tile stands for, and where final begins
// The approach is an RNAV T: an initial fix SIDE km out on either hand, the intermediate fix on the centreline between them, then the final approach fix.
export const SIDE = 7, IFK = FAF + 3.8;
const TAU = Math.PI * 2, VT = 4.4;                                 // km a second as it turns for the field
const FIX = [Math.PI * .25, Math.PI * .75, Math.PI * 1.25, Math.PI * 1.75], FIXR = 36; // corner posts NE, SE, SW, NW
export const fixAt = i => [Math.sin(FIX[i]) * FIXR, -Math.cos(FIX[i]) * FIXR];
// Speeds in the air fall off gently: 7 km a second far out, 4.4 as it turns for the field, the final approach speed at the end of the turn.
const AC = .15, VX = 7, TX = (VX - VT) / (2 * AC), DX = VT * TX + AC * TX * TX;
const inKm = T => T <= TX ? VT * T + AC * T * T : DX + (T - TX) * VX, inT = d => d <= DX ? (Math.sqrt(VT * VT + 4 * AC * d) - VT) / (2 * AC) : TX + (d - DX) / VX; // km still to fly T seconds before the turn, and back
export const vApp = t => vTd(t) + 1.4;                                     // tiles a second on final
export const bearingOf = (g, a) => { const c = CITY[a.from], h = regionOf(g.state.region).home; return c ? bearing(h, [c[1], c[2]]) : (a.id * 2.4) % TAU; };
export const postOf = (g, a) => { const V = valeOf(g.state); if (V) return V.end !== undefined ? 1 : Math.cos(bearingOf(g, a) - Math.PI * .75) > 0 ? 1 : 3; /* up or down the valley */ if (a.hp !== undefined) return a.hp; const b = ((bearingOf(g, a) % TAU) + TAU) % TAU; return Math.floor(b / (Math.PI / 2)) % 4; };
export const kmOf = (x, y) => [(x - 48) * TILE, (y - 48) * TILE];
const rwKm = (rw, p) => { const [x, y] = rwPoint(rw, p); return kmOf(x, y); };

const HOLD = { leg: 10, r: 3.6 }, VH = 5.2, VO = 4.2; export const HOLDL = HOLD.leg * 2 + TAU * HOLD.r;
export function holding(i, d) { // d km flown since crossing the post, inbound leg towards the field, right turns
  const F = fixAt(i), u = [-F[0] / FIXR, -F[1] / FIXR], v = [-u[1], u[0]], r = HOLD.r, L = HOLD.leg, h = Math.PI * r; d = ((d % HOLDL) + HOLDL) % HOLDL; let a, b; // a along the inbound course, b to the right
  if (d < h) { const t = d / r; a = Math.sin(t) * r; b = r - Math.cos(t) * r; } else if (d < h + L) { a = -(d - h); b = 2 * r; } else if (d < 2 * h + L) { const t = (d - h - L) / r; a = -L - Math.sin(t) * r; b = r + Math.cos(t) * r; } else { a = -L + (d - 2 * h - L); b = 0; }
  return [F[0] + u[0] * a + v[0] * b, F[1] + u[1] * a + v[1] * b];
}

// ---- lines on the map --------------------------------------------------------------------------
export function rounded(P, r) { // round the corners of a polyline
  const out = [P[0]]; for (let i = 1; i < P.length - 1; i++) { const [a, b, c] = [P[i - 1], P[i], P[i + 1]], la = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1, d = Math.min(r, la * .48, lc * .48), p = [b[0] + (a[0] - b[0]) / la * d, b[1] + (a[1] - b[1]) / la * d], q = [b[0] + (c[0] - b[0]) / lc * d, b[1] + (c[1] - b[1]) / lc * d]; for (let t = 0; t <= 1.001; t += .125) out.push([(1 - t) * (1 - t) * p[0] + 2 * t * (1 - t) * b[0] + t * t * q[0], (1 - t) * (1 - t) * p[1] + 2 * t * (1 - t) * b[1] + t * t * q[1]]); }
  out.push(P[P.length - 1]); let s = 0; const S = [0]; for (let i = 1; i < out.length; i++) S.push(s += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1])); return { P: out, S, len: s };
}
export const along = (L, s) => { s = s < 0 ? 0 : s > L.len ? L.len : s; let i = 1; while (i < L.S.length - 1 && L.S[i] < s) i++; const f = (s - L.S[i - 1]) / (L.S[i] - L.S[i - 1] || 1), a = L.P[i - 1], b = L.P[i]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };

// ---- flying a course ---------------------------------------------------------------------------
// The shortest way from one place and heading to another with turns no tighter than r: turn, straight, turn. s, e = [x, y, heading].
const turnOf = a => { a = ((a % TAU) + TAU) % TAU; return a > TAU - 1e-5 ? 0 : a; };
function course(s, e, r) {
  const dx = (e[0] - s[0]) / r, dy = (e[1] - s[1]) / r, D = Math.hypot(dx, dy), th = D ? Math.atan2(dy, dx) : 0, a = turnOf(s[2] - th), b = turnOf(e[2] - th), sa = Math.sin(a), sb = Math.sin(b), ca = Math.cos(a), cb = Math.cos(b), cd = Math.cos(a - b); let best = null;
  const put = (t, p, q, k, m) => { const l = (t + p + q) * r; if (!best || l < best.len - 1e-9) best = { t: t * r, p: p * r, q: q * r, k, m, len: l }; }; let v, w;
  v = 2 + D * D - 2 * cd + 2 * D * (sa - sb); if (v >= 0) { w = Math.atan2(cb - ca, D + sa - sb); put(turnOf(w - a), Math.sqrt(v), turnOf(b - w), 1, 1); }
  v = 2 + D * D - 2 * cd + 2 * D * (sb - sa); if (v >= 0) { w = Math.atan2(ca - cb, D - sa + sb); put(turnOf(a - w), Math.sqrt(v), turnOf(w - b), -1, -1); }
  v = -2 + D * D + 2 * cd + 2 * D * (sa + sb); if (v >= 0) { v = Math.sqrt(v); w = Math.atan2(-ca - cb, D + sa + sb) - Math.atan2(-2, v); put(turnOf(w - a), v, turnOf(w - b), 1, -1); }
  v = -2 + D * D + 2 * cd - 2 * D * (sa + sb); if (v >= 0) { v = Math.sqrt(v); w = Math.atan2(ca + cb, D - sa - sb) - Math.atan2(2, v); put(turnOf(a - w), v, turnOf(b - w), -1, 1); }
  best.r = r; return best;
}
const arc = (s, l, k, r) => { const h = s[2] + k * l / r; return [s[0] + k * r * (Math.sin(h) - Math.sin(s[2])), s[1] - k * r * (Math.cos(h) - Math.cos(s[2])), h]; }, line = (s, l) => [s[0] + Math.cos(s[2]) * l, s[1] + Math.sin(s[2]) * l, s[2]];
const fly = (s, C, l) => { const a = Math.min(l, C.t); let p = arc(s, a, C.k, C.r); l -= a; if (l > 0) { const b = Math.min(l, C.p); p = line(p, b); l -= b; } if (l > 0) { const c = Math.min(l, C.q); p = arc(p, c, C.m, C.r); l -= c; } return l > 0 ? line(p, l) : p; };
// Turn towards a point and go there: the part of it that is l km long.
function steer(s, to, l, r) { const e = Math.atan2(to[1] - s[1], to[0] - s[0]), d = Math.atan2(Math.sin(e - s[2]), Math.cos(e - s[2])), m = l / r; return Math.abs(d) <= m ? line([s[0], s[1], e], l) : arc(s, l, Math.sign(d), r); }
// The runway seen from above: T its threshold for this direction, d the way it is landed on, at(f, r) f km along it and r km to its right.
export function frame(rw, act) { const q = D8[rwDir(rw, act)], l = Math.hypot(q[0], q[1]), d = [q[0] / l, q[1] / l], T = rwKm(rw, act ? rw.len : 0), n = [-d[1], d[0]]; return { d, n, T, at: (f, r) => [T[0] + d[0] * f + n[0] * r, T[1] + d[1] * f + n[1] * r], to: p => [(p[0] - T[0]) * d[0] + (p[1] - T[1]) * d[1], (p[0] - T[0]) * n[0] + (p[1] - T[1]) * n[1]] }; }

export function fixes(rw, act) { const f = frame(rw, act); return { f, L: f.at(-IFK, -SIDE), R: f.at(-IFK, SIDE), IF: f.at(-IFK, 0), FAF: f.at(-FAF, 0), T: f.T }; }
// From a corner post it goes to the downwind, or, if it is ahead of the runway already, straight for the base leg. Base is flown at the intermediate fix when
// nothing is in the way. When it has to come later, base simply moves further out: the way round gets longer, never a circle or a zigzag. (Two radii and a bit are SIDE.)
const TIGHT = [[3, 0], [2.1, 2.5], [1.4, 6]], TAIL = 20, NAV = 34;                                         // turning radius, km from the turn-in to the final approach fix, and seconds before the turn from which it is flown for real
const inFrame = (f, s) => [...f.to(s), s[2] - Math.atan2(f.d[1], f.d[0])], at = (q, X) => { let b = null, l = 1e9; for (const [r, k] of TIGHT) { const C = course(q, [-X, 0, 0], r), v = C.len + k; if (v < l) { l = v; b = C; } } return b; }; // a tighter turn rather than a circle
const total = (q, X) => at(q, X).len + X - FAF;
function nearest(q) { let b = IFK, l = 1e9; for (let X = FAF + .4, to = Math.max(IFK, 12 - q[0]); X <= to; X += 1) { const v = total(q, X) + Math.max(0, IFK - X) * .5; if (v < l - 1e-6) { l = v; b = X; } } for (const d of [.5, .25]) for (const X of [b - d, b + d]) if (X >= FAF + .4) { const v = total(q, X) + Math.max(0, IFK - X) * .5; if (v < l - 1e-6) { l = v; b = X; } } return [b, total(q, b)]; }
const viaDown = q => q[0] > 6;                                              // still beside the field or behind it: the downwind first
const downAt = (f, s, w = SIDE) => f.at(3, s * w);
const wayLeft = (f, p, s) => { const q = inFrame(f, p); if (!viaDown(q)) return nearest(q)[1]; const A = [3, s * SIDE], d = Math.hypot(q[0] - 3, q[1] - A[1]); return d + nearest([3, A[1], Math.PI])[1]; };
const sideOf = (f, p) => f.to(p)[1] >= 0 ? 1 : -1;
export const spotNow = (g, a, rw) => { const n = a.nv; if (n) return [n.x, n.y]; if (a.readyT - g.x.sim > 40) return fixAt(postOf(g, a)); const p = enRoute(g, a, rw, rw.active); return p ? p.p : fixAt(postOf(g, a)); };
const stateOf = (g, a, rw, act) => { const n = a.nv; if (n) return [n.x, n.y, n.h]; const p = enRoute(g, a, rw, act), q = enRoute(g, a, rw, act, .1); return p && q ? [p.p[0], p.p[1], Math.atan2(q.p[1] - p.p[1], q.p[0] - p.p[0])] : null; };
// The way in as it would be with nobody else about: how many kilometres from the post to the turn-in.
const fromPost = (g, i, rw, act) => { const f = frame(rw, act), F = fixAt(i); return wayLeft(f, [F[0], F[1], Math.atan2(-F[1], -F[0])], sideOf(f, F)) - TAIL; };
// Every tick: everybody on the way in flies on a little. Their place and heading are part of the game, not of the map.
// Somebody ahead on the way in and close: whoever is behind drops back. Asked again twice a second.
const NEAR = 4.2;
function closeOn(g) {
  const P = []; for (const a of g.state.aircraft) { if (a.phase === 'inbound' && a.nv) P.push([a, a.nv.x, a.nv.y, a.nv.h]); else if (a.phase === 'approach' && a.u < -FAR) { const rw = g.state.objects[a.runway], s = rw && turnSpot(rw, a); if (s) P.push([a, ...s]); } else if (a.phase === 'approach' && a.u < -12) P.push([a, ...kmOf(a.x, a.y), a.hdg]); }
  for (const p of P) { const n = p[0].nv; if (!n || p[0].phase !== 'inbound') continue; let k = 1; for (const q of P) { if (q === p) continue; const dx = q[1] - p[1], dy = q[2] - p[2], d = Math.hypot(dx, dy); if (d >= NEAR || p[0].emerg) continue; const f = (dx * Math.cos(p[3]) + dy * Math.sin(p[3])) / (d || 1); if (f > .3 || d < .4 && p[0].id > q[0].id) k = Math.min(k, .55 + .45 * d / NEAR); } n.b = +k.toFixed(3); }
}
export function navigate(g, dt) {
  const sim = g.x.sim; if (sim - (g.x.clT ?? -9) > .5 || sim < g.x.clT) { g.x.clT = sim; closeOn(g); } for (const a of g.state.aircraft) {
    if (a.phase !== 'inbound') continue; const T = a.readyT - sim; if (T > NAV && !a.nv && !a.dct) continue; const rw = expects(g, a); if (!rw) { delete a.nv; continue; } const act = rw.active, f = frame(rw, act); let n = a.nv;
    if (!n) { const s = stateOf(g, a, rw, act); if (!s) continue; if (a.held) { a.hold = null; delete a.held; } const i = postOf(g, a), F = fixAt(i); n = a.nv = { x: s[0], y: s[1], h: s[2], st: Math.hypot(s[0], s[1]) < FIXR + 4 || (F[0] - s[0]) * F[0] + (F[1] - s[1]) * F[1] > 0 ? 1 : 0, s: sideOf(f, F), e: rwDir(rw, act), v: VT }; }
    if (a.dct) n.st = 1;
    if (n.e !== rwDir(rw, act)) { n.e = rwDir(rw, act); n.s = sideOf(f, [n.x, n.y]); if (a.dct) delete a.dct; if (n.st && T > 0) a.readyT = Math.max(a.readyT, sim + inT(Math.max(0, wayLeft(f, [n.x, n.y, n.h], n.s) - TAIL))); } // the wind has changed: round to the other end
    let v = T > 0 ? Math.min(VX, VT + 2 * AC * T) * (1 - Math.min(.35, a.ease || 0)) : VT; v *= n.b ?? 1; n.v = v; let l = v * dt; while (l > 1e-9) { const d = Math.min(l, .5); step(g, a, n, f, T, d); l -= d; }
  }
}
function step(g, a, n, f, T, l) {
  let s = [n.x, n.y, n.h]; if (!n.st) { const F = fixAt(postOf(g, a)); if (Math.hypot(F[0] - n.x, F[1] - n.y) < 5) n.st = 1; else s = steer(s, F, l, 6); }
  if (n.st) {
    const q = inFrame(f, s); if (viaDown(q) && !a.dct) s = steer(s, downAt(f, n.s, n.w), l, n.w ? 2.2 : 4.5); else {
      const [X0, L0] = nearest(q); const C = Math.abs(q[1]), out = Math.cos(q[2]); if (T > 0 && (L0 <= TAIL || C < 8.5 && out < .3)) { a.readyT = g.x.sim; T = 0; } const late = Math.max(0, -T);
      if (n.br ? C < 5 || out > -.7 && C < 11 : late > .8 && C < 4.5 && L0 < 19 && out > -.3) { n.br ||= Math.abs(q[1]) > .6 ? Math.sign(q[1]) : n.s; s = steer(s, f.at(q[0] - 16, n.br * 7), l, 3); n.x = s[0]; n.y = s[1]; n.h = Math.atan2(Math.sin(s[2]), Math.cos(s[2])); return; } n.br = 0; // lined up and still not cleared: once round to the downwind
      const W = Math.max(15.5, L0 + (T > 0 ? 0 : Math.max(C < 8.5 ? 4 : 1.5, Math.min(9, (23 - L0) * 1.6))), (T > 0 ? inKm(T) + TAIL : L0) + Math.max(0, a.over || 0) * VT * .9); let X = X0; // how long the way should be
      if (W > L0 + .05) { let p = L0, x = X0, c = X0; while (x < X0 + 40) { x += 1.5; const v = total(q, x); if (v >= W) { c = v > W + 8 ? (late > 1.2 ? x : c) : x - 1.5 * (v - W) / Math.max(.01, v - p); break; } p = v; c = x; } X = c; }
      s = fly(q, at(q, X), l); const [x, y] = f.at(s[0], s[1]); s = [x, y, s[2] + Math.atan2(f.d[1], f.d[0])];
    }
  }
  n.x = s[0]; n.y = s[1]; n.h = Math.atan2(Math.sin(s[2]), Math.cos(s[2]));
}
// Straight for the extended centreline, leaving out the corner post. Is it worth it from here? Only from ahead, onto final at no more than fifty degrees, and when it saves a good few kilometres. Returns the seconds it takes.
export function direct(g, a, rw) {
  const act = rw.active, T = a.readyT - g.x.sim, p = stateOf(g, a, rw, act); if (!p) return null; const h = p[2], f = frame(rw, act), [u, c] = f.to(p), d = -IFK - 4 - u;
  if (d < 6 || Math.abs(c) > d * 1.19) return null; const J = f.at(-IFK - 4, 0), k = Math.atan2(J[1] - p[1], J[0] - p[0]) - h; if (Math.cos(k) < .5) return null;
  const n = nearest(inFrame(f, p))[1] - TAIL; if (n < 0 || inKm(T) - n < 5) return null; return { o: [+p[0].toFixed(2), +p[1].toFixed(2), +h.toFixed(3), rw.id, act], t: inT(n) };
}
// Seconds from the turn-in clearance to the beginning of final: as long as the way round from where it is takes.
export function leadTime(g, a, rw, act) {
  if (a.ldT === g.x.sim && a.ldR === rw.id) return a.ld; const p = stateOf(g, a, rw, act); if (!p) return 8; const l = nearest(inFrame(frame(rw, act), p))[1];
  a.ldT = g.x.sim; a.ldR = rw.id; return a.ld = Math.max(1.8, l * 2 / (fast(l) + vApp(a.type) * TILE));
}
// Cleared: from here on it flies turnIn() from this place.
export function cleared(g, a, rw) { const s = stateOf(g, a, rw, rw.active); delete a.nv; if (s) a.nv0 = s.map(v => +v.toFixed(3)); }
// How far round the turn it is when a share x of the time has gone, slowing evenly to its approach speed.
const fast = l => Math.min(6, VT + Math.max(0, l - 14) * .07);                // cleared from far out it keeps its speed up for longer
export const turned = (type, x, l) => { const v = vApp(type) * TILE, u = fast(l); return (u * x - (u - v) * x * x / 2) / ((u + v) / 2); };
export const longFor = (g, a) => AIRCRAFT[a.type].stand === 'S' && AIRCRAFT[a.type].engines !== 'jet' ? 24 : 10;                                             // seconds worth flying further for; longer than that is a hold
// Before the clearance: far out, on the way in, or holding. rw: the runway it expects. o: seconds from now.
export function enRoute(g, a, rw, act, o = 0) {
  const sim = g.x.sim + o, i = postOf(g, a), n = a.nv; if (a.phase === 'inbound' && n && rw) return { p: [n.x + Math.cos(n.h) * n.v * o, n.y + Math.sin(n.h) * n.v * o], alt: Math.min(34000, 4000 + inKm(Math.max(0, a.readyT - sim)) * 110), k: 'in', i, direct: a.dct ? 1 : 0 };
  if (a.phase === 'hold' || !rw) {
    const t = sim - (a.hsT ?? a.readyT); if (a.hfrom && a.orb) { const l = Math.max(0, t) * VO, d = Math.min(l, a.orb[0]), s = line(a.hfrom, d); return { p: l > d ? arc(s, l - d, a.orb[1], 2.2) : s, alt: 2500, k: 'hold', i, go: 1 }; }
    if (a.hfrom) { const F = fixAt(i), C = course(a.hfrom, [F[0], F[1], Math.atan2(-F[1], -F[0])], HOLD.r), T = C.len / VH; if (t < T) return { p: fly(a.hfrom, C, t * VH), alt: 5500, k: 'hold', i, go: 1 }; return { p: holding(i, (t - T) * VH), alt: 7000, k: 'hold', i }; } // back to the post first
    if (t >= 0 || a.phase === 'hold') return { p: holding(i, t * VH), alt: 7000, k: 'hold', i }; }
  const T = a.readyT - sim, b = bearingOf(g, a), F = fixAt(i), D = inKm(Math.max(0, T)), far = Math.max(0, D - (rw ? fromPost(g, i, rw, act) : 0)); return far > 300 ? null : { p: [F[0] + Math.sin(b) * far, F[1] - Math.cos(b) * far], alt: Math.min(34000, 4000 + D * 110), k: 'in', i };
}
// After the clearance: from wherever it is, heading h, round to the beginning of final.
export function turnIn(rw, act, p, h) {
  const f = frame(rw, act), q = inFrame(f, [p[0], p[1], h]), [X, len] = nearest(q), C = at(q, X), P = [], S = [], n = Math.max(2, Math.ceil(len / .4)); for (let i = 0; i <= n; i++) { const l = len * i / n, s = fly(q, C, l); P.push(f.at(s[0], s[1])); S.push(l); } return { P, S, len };
}
// Where somebody is who was cleared but is not on final yet: [x, y, heading].
export function turnSpot(rw, a) {
  if (!a.nv0 || a.u0 === undefined) return null; const L = turnIn(rw, a.act, a.nv0, a.nv0[2]), s = L.len * turned(a.type, Math.max(0, Math.min(1, (a.u - a.u0) / (-FAR - a.u0))), L.len), p = along(L, s), q = along(L, Math.min(L.len, s + .3)), o = along(L, Math.max(0, s - .3)); return [+p[0].toFixed(3), +p[1].toFixed(3), +Math.atan2(q[1] - o[1], q[0] - o[0]).toFixed(3)];
}
// The climb away from where it left the picture: straight on, then round on course. e.g = { x, y, h, z, t } as it left.
export function wayOut(g, e) {
  const c = CITY[e.to], b = c ? bearing(regionOf(g.state.region).home, [c[1], c[2]]) : e.id, o = [Math.sin(b), -Math.cos(b)], G = kmOf(e.g.x, e.g.y), h = [Math.cos(e.g.h), Math.sin(e.g.h)], A = [G[0] + h[0] * 7, G[1] + h[1] * 7], P = [G, A], k = h[0] * o[0] + h[1] * o[1];
  if (k < -.2) { const s = h[0] * o[1] - h[1] * o[0] >= 0 ? 1 : -1; P.push([A[0] + h[0] * 3 - h[1] * s * 13, A[1] + h[1] * 3 + h[0] * s * 13]); } const Z = P[P.length - 1]; P.push([Z[0] + o[0] * 330, Z[1] + o[1] * 330]); return rounded(P, 6);
}
export const outKm = t => t < 0 ? 0 : t < 14 ? 3.4 * t + .14 * t * t : 75.04 + (t - 14) * 7.32;
export const FT = 200;                                                      // feet on the map for a tile of height over the field
// Into the hold, from wherever it is.
// orb: a little one that flies by eye goes on along the downwind for a bit and then round and round, away from the final, instead of back to a corner post.
export function orbit(g, a, rw, leg = 3) { const h = a.hfrom; if (!h || !rw) { delete a.orb; return; } const f = frame(rw, rw.active), y = f.to(h)[1] < 0 ? -1 : 1, o = [f.n[0] * y, f.n[1] * y]; a.orb = [leg, Math.cos(h[2]) * o[1] - Math.sin(h[2]) * o[0] >= 0 ? 1 : -1]; a.hold = 'Orbiting on the downwind'; }
export function toHold(g, a, rw, orb) { if (valeOf(g.state)) orb = false; /* no room to go round in the valley */ const s = stateOf(g, a, rw, rw ? rw.active : 0); a.hfrom = s ? s.map(v => +v.toFixed(3)) : null; delete a.nv; a.phase = 'hold'; a.hsT = g.x.sim; delete a.orb; if (s && !orb) nearPost(a, s); if (orb) orbit(g, a, rw); }
// The hold is at the corner post that is nearest to where it is going, not at the one it came in over.
function nearPost(a, s) { let b = 0, l = 1e9; for (let i = 0; i < 4; i++) { const F = fixAt(i), d = Math.hypot(F[0] - s[0] - Math.cos(s[2]) * 9, F[1] - s[1] - Math.sin(s[2]) * 9); if (d < l) { l = d; b = i; } } a.hp = b; }
// Off the picture on the crosswind or the downwind leg, after a touch and go or a missed approach: it joins the others on their way in, on the downwind, and takes its turn there.
export function rejoin(g, a) {
  const rw = expects(g, a), h = a.hfrom; if (!rw || !h || g.x.closed) return false; const act = rw.active, f = frame(rw, act), [u, y] = f.to(h), w = Math.max(3, Math.min(SIDE, Math.abs(y))), s = Math.abs(y) > 1 ? (y > 0 ? 1 : -1) : sideOf(f, fixAt(postOf(g, a)));
  a.phase = 'inbound'; a.nv = { x: +h[0].toFixed(3), y: +h[1].toFixed(3), h: h[2], st: 1, s, e: rwDir(rw, act), v: VO, w: +w.toFixed(2) }; a.readyT = +(g.x.sim + inT(Math.max(0, wayLeft(f, h, s) - TAIL))).toFixed(3); a.hold = null; a.why = null; for (const k of ['hfrom', 'hsT', 'orb', 'chk', 'met', 'ease', 'slot', 'slotR', 'over', 'dct', 'hp']) delete a[k]; return true;
}
// The runway somebody still on the way in is making for.
export function expects(g, a) { const l = g._rws.filter(r => fitsLen(r, a.type) && !r.closed && (r.use !== 'dep' || g.x.both === 'a')), sp = g.x.split; if (a.slotR) { const r = l.find(r => r.id === a.slotR); if (r) return r; } return l.find(r => sp && r.id === sp.arr) || l.sort((p, q) => p.id - q.id)[0]; }
