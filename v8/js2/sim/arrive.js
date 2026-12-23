// Where an aircraft is while it is too far away to see from the field: the way in over a corner post, along the downwind and round to final,
// the hold, and the climb out. Both maps use this, so an aircraft is in one place only. Kilometres from the middle of the field, x east, y south.
// The last 46 tiles before the runway and the climb over the field are the real aircraft of aircraft.js; everything here joins on to that.
import { D8, AXIS } from './geom.js';
import { rwPoint, rwDir } from './graph.js';
import { AIRCRAFT } from '../config.js';
import { regionOf, CITY, bearing } from '../regions.js';
export const TILE = .36, FAR = 46, FAF = FAR * TILE;                       // kilometres a tile stands for, and where final begins
const TAU = Math.PI * 2, SIDE = 7, EXT = 2.4, VT = 4.4;                      // the downwind lies this far out; km a second along it while waiting, and turning in
const FIX = [Math.PI * .25, Math.PI * .75, Math.PI * 1.25, Math.PI * 1.75], FIXR = 36; // corner posts NE, SE, SW, NW
export const fixAt = i => [Math.sin(FIX[i]) * FIXR, -Math.cos(FIX[i]) * FIXR];
export const LONG = 7;                                                      // seconds worth stretching the downwind for; longer than that is a hold
export const vApp = t => 6.4 + AIRCRAFT[t].rwy * .062 - .6 + 1.4;            // tiles a second on final
export const bearingOf = (g, a) => { const c = CITY[a.from], h = regionOf(g.state.region).home; return c ? bearing(h, [c[1], c[2]]) : (a.id * 2.4) % TAU; };
export const postOf = (g, a) => { const b = ((bearingOf(g, a) % TAU) + TAU) % TAU; return Math.floor(b / (Math.PI / 2)) % 4; };
export const kmOf = (x, y) => [(x - 48) * TILE, (y - 48) * TILE];
const rwKm = (rw, p) => { const [x, y] = rwPoint(rw, p); return kmOf(x, y); };

const HOLD = { leg: 10, r: 3.6 }, VH = 5.2; export const HOLDL = HOLD.leg * 2 + TAU * HOLD.r;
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

// The first bit of a new course: a little straight on, and if the way there is behind, round to the nearer side in a wide turn.
function turnTowards(p, h, to, r = 7.5) {
  const c = Math.cos(h), s = Math.sin(h), A = [p[0] + c * 3.2, p[1] + s * 3.2], v = [to[0] - A[0], to[1] - A[1]], l = Math.hypot(v[0], v[1]) || 1, k = (v[0] * c + v[1] * s) / l; if (k > -.25) return [p, A];
  const e = c * v[1] - s * v[0] >= 0 ? 1 : -1; return [p, A, [A[0] + c * 2 - s * e * r, A[1] + s * 2 + c * e * r]];
}
// The runway seen from above: T its threshold for this direction, d the way it is landed on, at(f, r) f km along it and r km to its right.
export function frame(rw, act) { const q = D8[rwDir(rw, act)], l = Math.hypot(q[0], q[1]), d = [q[0] / l, q[1] / l], T = rwKm(rw, act ? rw.len : 0), n = [-d[1], d[0]]; return { d, n, T, at: (f, r) => [T[0] + d[0] * f + n[0] * r, T[1] + d[1] * f + n[1] * r], to: p => [(p[0] - T[0]) * d[0] + (p[1] - T[1]) * d[1], (p[0] - T[0]) * n[0] + (p[1] - T[1]) * n[1]] }; }

// The way in from a corner post to where the turn to base begins (or, coming from ahead of the runway, to a point short of final).
export function wayIn(rw, act, i) {
  const f = frame(rw, act), F = fixAt(i), [q, c] = f.to(F), s = c >= 0 ? 1 : -1, straight = q < -20;
  const P = straight ? [F, f.at(-FAF - 17, s * 6), f.at(-FAF - 8, s * 3)] : [F, f.at(Math.min(q * .4, 6), s * SIDE), f.at(-FAF, s * SIDE)];
  return { ...rounded(P, 5), f, s, straight };
}
// Seconds from the turn-in clearance to the beginning of final: as long as the way round from where it is takes.
export function leadTime(g, a, rw, act) {
  if (a.ldT === g.x.sim && a.ldR === rw.id) return a.ld; const p = enRoute(g, a, rw, act), q = enRoute(g, a, rw, act, .1); if (!p || !q) return 8; const l = turnIn(rw, act, p.p, Math.atan2(q.p[1] - p.p[1], q.p[0] - p.p[0])).len;
  a.ldT = g.x.sim; a.ldR = rw.id; return a.ld = Math.max(1.8, l / Math.min(7, 5 + l * .04));
}
// Before the clearance: on the way in, or waiting. rw: the runway it expects. o: seconds from now.
export function enRoute(g, a, rw, act, o = 0) {
  const sim = g.x.sim + o, i = postOf(g, a); if (a.phase === 'hold' || !rw) {
    const t = sim - (a.hsT ?? a.readyT); if (a.hfrom) { const [x, y] = a.hfrom, F = fixAt(i), h = a.hfrom[2], L = rounded([...turnTowards([x, y], h, F), F], 4.5), T = L.len / VH; if (t < T) return { p: along(L, t * VH), alt: 5500, k: 'hold', i, go: 1 }; return { p: holding(i, (t - T) * VH), alt: 7000, k: 'hold', i }; } // from the downwind back to the post
    if (t >= 0 || a.phase === 'hold') return { p: holding(i, t * VH), alt: 7000, k: 'hold', i }; }
  const T = a.readyT - sim; if (!rw) { const b = bearingOf(g, a), d = 5 * T + .22 * T * T, F = fixAt(i); return d > 300 ? null : { p: [F[0] + Math.sin(b) * d, F[1] - Math.cos(b) * d], alt: Math.min(34000, 7000 + d * 130), k: 'in', i }; }
  const L = wayIn(rw, act, i); if (T <= 0) { const w = Math.min(-T, LONG + 3); if (!L.straight) return { p: L.f.at(-FAF - EXT * w, L.s * SIDE), alt: 4000, k: 'in', i, wait: w }; const r = 3.4, t = w * VT / r, C = L.f.at(-FAF - 8, L.s * (3 + r)); return { p: [C[0] + L.f.d[0] * Math.sin(t) * r - L.f.n[0] * L.s * Math.cos(t) * r, C[1] + L.f.d[1] * Math.sin(t) * r - L.f.n[1] * L.s * Math.cos(t) * r], alt: 4000, k: 'in', i, wait: w }; } // waiting for the turn: further along the downwind, or once round
  const D = VT * T + .24 * T * T, alt = Math.min(34000, 4000 + D * 110); if (D <= L.len) return { p: along(L, L.len - D), alt, k: 'in', i };
  const far = D - L.len, b = bearingOf(g, a), F = L.P[0]; return far > 270 ? null : { p: [F[0] + Math.sin(b) * far, F[1] - Math.cos(b) * far], alt, k: 'in', i };
}
// After the clearance: from wherever it is, heading h, round to the beginning of final.
export function turnIn(rw, act, p, h) {
  const f = frame(rw, act), [q, c] = f.to(p), E = f.at(-FAF, 0), Q = []; if (q < -FAF - 5 - Math.abs(c) * .8) Q.push(f.at(-FAF - 3, 0)); // from ahead: straight on to final
  else { const s = Math.abs(c) < 4 ? (c >= 0 ? 1 : -1) * 5 : c, wide = q > -FAF + 3 && Math.abs(s) > SIDE + 5, y = wide ? Math.sign(s) * SIDE : s, b = Math.min(q, -FAF) - 3.4; if (q > -FAF + 3) Q.push(f.at(Math.min(q - 3, 6), y)); Q.push(f.at(b, y), f.at(b, 0)); } // downwind, base
  if (Q.length > 1 && Math.hypot(Q[0][0] - p[0], Q[0][1] - p[1]) < 9) Q.shift(); return rounded([...turnTowards(p, h, Q[0]), ...Q, E], 4);
}
// The climb away from where it left the picture: straight on, then round on course. e.g = { x, y, h, z, t } as it left.
export function wayOut(g, e) {
  const c = CITY[e.to], b = c ? bearing(regionOf(g.state.region).home, [c[1], c[2]]) : e.id, o = [Math.sin(b), -Math.cos(b)], G = kmOf(e.g.x, e.g.y), h = [Math.cos(e.g.h), Math.sin(e.g.h)], A = [G[0] + h[0] * 7, G[1] + h[1] * 7], P = [G, A], k = h[0] * o[0] + h[1] * o[1];
  if (k < -.2) { const s = h[0] * o[1] - h[1] * o[0] >= 0 ? 1 : -1; P.push([A[0] + h[0] * 3 - h[1] * s * 13, A[1] + h[1] * 3 + h[0] * s * 13]); } const Z = P[P.length - 1]; P.push([Z[0] + o[0] * 330, Z[1] + o[1] * 330]); return rounded(P, 6);
}
export const outKm = t => t < 0 ? 0 : t < 16 ? 3.4 * t + .2 * t * t : 105.6 + (t - 16) * 9.8;
export const FT = 200;                                                      // feet on the map for a tile of height over the field
// Into the hold, from wherever it is.
export function toHold(g, a, rw) { const act = rw ? rw.active : 0, p = enRoute(g, a, rw, act), q = enRoute(g, a, rw, act, .1); a.hfrom = p && q ? [+p.p[0].toFixed(2), +p.p[1].toFixed(2), +Math.atan2(q.p[1] - p.p[1], q.p[0] - p.p[0]).toFixed(3)] : null; a.phase = 'hold'; a.hsT = g.x.sim; }
// The runway somebody still on the way in is making for.
export function expects(g, a) { const l = g._rws.filter(r => r.len >= AIRCRAFT[a.type].rwy && !r.closed && r.use !== 'dep'), sp = g.x.split; return l.find(r => sp && r.id === sp.arr) || l.sort((p, q) => p.id - q.id)[0]; }
