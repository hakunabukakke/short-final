// Where an aircraft is while it is too far away to see from the field: the way in over a corner post, along the downwind and round to final,
// the hold, and the climb out. Both maps use this, so an aircraft is in one place only. Kilometres from the middle of the field, x east, y south.
// The last 46 tiles before the runway and the climb over the field are the real aircraft of aircraft.js; everything here joins on to that.
import { D8, AXIS } from './geom.js';
import { rwPoint, rwDir } from './graph.js';
import { AIRCRAFT } from '../config.js';
import { regionOf, CITY, bearing } from '../regions.js';
export const TILE = .36, FAR = 46, FAF = FAR * TILE;                       // kilometres a tile stands for, and where final begins
// The approach is an RNAV T: an initial fix SIDE km out on either hand, the intermediate fix on the centreline between them, then the final approach fix.
export const SIDE = 7, IFK = FAF + 3.8;
const TAU = Math.PI * 2, EXT = 4.1, VT = 4.4;                      // the downwind lies this far out; km a second along it while waiting, and turning in
const FIX = [Math.PI * .25, Math.PI * .75, Math.PI * 1.25, Math.PI * 1.75], FIXR = 36; // corner posts NE, SE, SW, NW
export const fixAt = i => [Math.sin(FIX[i]) * FIXR, -Math.cos(FIX[i]) * FIXR];
const LONG = 6, ROUNDS = 10;                                                     // seconds worth stretching the downwind for; longer than that is a hold
// Speeds in the air fall off gently: 7 km a second far out, 4.4 as it turns for the field, the final approach speed at the end of the turn.
const AC = .15, VX = 7, TX = (VX - VT) / (2 * AC), DX = VT * TX + AC * TX * TX;
const inKm = T => T <= TX ? VT * T + AC * T * T : DX + (T - TX) * VX, inT = d => d <= DX ? (Math.sqrt(VT * VT + 4 * AC * d) - VT) / (2 * AC) : TX + (d - DX) / VX; // km still to fly T seconds before the turn, and back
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

export function fixes(rw, act) { const f = frame(rw, act); return { f, L: f.at(-IFK, -SIDE), R: f.at(-IFK, SIDE), IF: f.at(-IFK, 0), FAF: f.at(-FAF, 0), T: f.T }; }
// The way in from a corner post to just short of the fix where the T begins. kind: 'down' comes past the field on the downwind, 'base' flies straight along
// the bar of the T, 'line' comes from ahead, straight to the intermediate fix.
export function wayIn(rw, act, i) {
  const f = frame(rw, act), F = fixAt(i), [q, c] = f.to(F), s = c >= 0 ? 1 : -1, kind = q > -IFK + 9 ? 'down' : Math.abs(c) < SIDE + 3 ? 'line' : 'base';
  const P = kind === 'down' ? [F, f.at(Math.min(q * .4, 6), s * SIDE), f.at(-IFK + 3, s * SIDE)] : kind === 'base' ? [F, f.at(-IFK, s * (SIDE + 7)), f.at(-IFK, s * (SIDE + 1.5))] : [F, f.at(-IFK - 9, 0), f.at(-IFK - 3, 0)];
  return { ...rounded(P, 5), f, s, kind };
}
// Straight to the extended centreline and in, leaving out the corner post and the T. o = [x, y, h, runway, end] where it was told so.
function straightIn(rw, act, o) { const f = frame(rw, act), c = Math.cos(o[2]) * 5, s = Math.sin(o[2]) * 5; return { ...rounded([[o[0], o[1]], [o[0] + c, o[1] + s], f.at(-IFK - 8, 0), f.at(-IFK - 3, 0)], 6), f, s: 1, kind: 'line' }; }
// Is it worth it from here? Only from ahead, onto final at no more than fifty degrees, and when it saves a good few kilometres. Returns the seconds it takes.
export function direct(g, a, rw) {
  const act = rw.active, T = a.readyT - g.x.sim, p = enRoute(g, a, rw, act), q = enRoute(g, a, rw, act, .1); if (!p || !q || p.k !== 'in') return null; const h = Math.atan2(q.p[1] - p.p[1], q.p[0] - p.p[0]), f = frame(rw, act), [u, c] = f.to(p.p), d = -IFK - 8 - u;
  if (d < 6 || Math.abs(c) > d * 1.19) return null; const J = f.at(-IFK - 8, 0), k = Math.atan2(J[1] - p.p[1], J[0] - p.p[0]) - h; if (Math.cos(k) < .5) return null;
  const o = [+p.p[0].toFixed(2), +p.p[1].toFixed(2), +h.toFixed(3), rw.id, act], n = straightIn(rw, act, o).len; if (inKm(T) - n < 5) return null; return { o, t: inT(n) };
}
// Seconds from the turn-in clearance to the beginning of final: as long as the way round from where it is takes.
export function leadTime(g, a, rw, act) {
  if (a.ldT === g.x.sim && a.ldR === rw.id) return a.ld; const p = enRoute(g, a, rw, act), q = enRoute(g, a, rw, act, .1); if (!p || !q) return 8; const l = turnIn(rw, act, p.p, Math.atan2(q.p[1] - p.p[1], q.p[0] - p.p[0])).len;
  a.ldT = g.x.sim; a.ldR = rw.id; return a.ld = Math.max(1.8, l * 2 / (VT + vApp(a.type) * TILE));
}
// How far round the turn it is when a share x of the time has gone, slowing evenly to its approach speed.
export const turned = (type, x) => { const v = vApp(type) * TILE; return (VT * x - (VT - v) * x * x / 2) / ((VT + v) / 2); };
export const longFor = (g, a) => { const rw = expects(g, a); return rw && !a.dct && wayIn(rw, rw.active, postOf(g, a)).kind === 'down' ? LONG : ROUNDS; }; // stretching the downwind, or going round once or twice
// Before the clearance: on the way in, or waiting. rw: the runway it expects. o: seconds from now.
export function enRoute(g, a, rw, act, o = 0) {
  const sim = g.x.sim + o, i = postOf(g, a); if (a.phase === 'hold' || !rw) {
    const t = sim - (a.hsT ?? a.readyT); if (a.hfrom) { const [x, y] = a.hfrom, F = fixAt(i), h = a.hfrom[2], dx = F[0] - x, dy = F[1] - y, L = rounded(Math.hypot(dx, dy) < 10 && dx * Math.cos(h) + dy * Math.sin(h) > 0 ? [[x, y], F] : [...turnTowards([x, y], h, F), F], 4.5), T = L.len / VH; if (t < T) return { p: along(L, t * VH), alt: 5500, k: 'hold', i, go: 1 }; return { p: holding(i, (t - T) * VH), alt: 7000, k: 'hold', i }; } // from the downwind back to the post
    if (t >= 0 || a.phase === 'hold') return { p: holding(i, t * VH), alt: 7000, k: 'hold', i }; }
  const T = a.readyT - sim; if (!rw) { const b = bearingOf(g, a), d = inKm(T), F = fixAt(i); return d > 300 ? null : { p: [F[0] + Math.sin(b) * d, F[1] - Math.cos(b) * d], alt: Math.min(34000, 7000 + d * 130), k: 'in', i }; }
  const own = a.dct && g.state.objects[a.dct[3]], V = own ? straightIn(own, a.dct[4], a.dct) : null; // keeps to its course even if the tower would now rather use the other one
  if (V && T > 0) { const D = inKm(T), s = V.len - D, h = a.dct[2]; return { p: s >= 0 ? along(V, s) : [a.dct[0] + Math.cos(h) * s, a.dct[1] + Math.sin(h) * s], alt: Math.min(34000, 4000 + D * 110), k: 'in', i, direct: 1 }; }
  const L = V || wayIn(rw, act, i); if (T <= 0) { // waiting for the turn: on past the fix along the downwind, or once round before it
    const { f, s, kind } = L, w = Math.min(-T, (kind === 'down' ? LONG : ROUNDS) + 3); if (kind === 'down') return { p: f.at(-IFK + 3 - EXT * w, s * SIDE), alt: 4000, k: 'in', i, wait: w };
    const R = 3.2, t = w * VT / R, a = Math.sin(t) * R, b = (Math.cos(t) - 1) * R; return { p: kind === 'base' ? f.at(-IFK + b, s * (SIDE + 1.5 - a)) : f.at(-IFK - 3 + a, b), alt: 4000, k: 'in', i, wait: w }; }
  const D = inKm(T), alt = Math.min(34000, 4000 + D * 110); if (D <= L.len) return { p: along(L, L.len - D), alt, k: 'in', i };
  const far = D - L.len, b = bearingOf(g, a), F = L.P[0]; return far > 270 ? null : { p: [F[0] + Math.sin(b) * far, F[1] - Math.cos(b) * far], alt, k: 'in', i };
}
// After the clearance: from wherever it is, heading h, round to the beginning of final.
export function turnIn(rw, act, p, h) {
  const f = frame(rw, act), [q, c] = f.to(p), s = c >= 0 ? 1 : -1, C = Math.abs(c), IF = f.at(-IFK, 0), IAF = f.at(-IFK, s * SIDE), E = f.at(-FAF, 0), Q = [];
  if (q < -IFK - 3 && C < SIDE + 4 && C > 4) Q.push(f.at(q - 3, c), f.at(q - 3, 0));                                      // stretched past the T: base from here
  else if (Math.abs(q + IFK) < 3 && C > 3) Q.push(IF);                                                                      // already on the bar of the T
  else if (C <= 4 && q < -IFK) Q.push(IF);                                                                                  // in line
  else { if (q > -IFK + 9) Q.push(f.at(Math.min(q - 4, 6), s * SIDE)); if (Math.hypot(p[0] - IAF[0], p[1] - IAF[1]) > 1) Q.push(IAF); Q.push(IF); }
  if (Q.length > 2 && Math.hypot(Q[0][0] - p[0], Q[0][1] - p[1]) < 7) Q.shift(); const near = Math.hypot(Q[0][0] - p[0], Q[0][1] - p[1]) < 6; return rounded(near ? [p, ...Q, E] : [...turnTowards(p, h, Q[0]), ...Q, E], 4);
}
// The climb away from where it left the picture: straight on, then round on course. e.g = { x, y, h, z, t } as it left.
export function wayOut(g, e) {
  const c = CITY[e.to], b = c ? bearing(regionOf(g.state.region).home, [c[1], c[2]]) : e.id, o = [Math.sin(b), -Math.cos(b)], G = kmOf(e.g.x, e.g.y), h = [Math.cos(e.g.h), Math.sin(e.g.h)], A = [G[0] + h[0] * 7, G[1] + h[1] * 7], P = [G, A], k = h[0] * o[0] + h[1] * o[1];
  if (k < -.2) { const s = h[0] * o[1] - h[1] * o[0] >= 0 ? 1 : -1; P.push([A[0] + h[0] * 3 - h[1] * s * 13, A[1] + h[1] * 3 + h[0] * s * 13]); } const Z = P[P.length - 1]; P.push([Z[0] + o[0] * 330, Z[1] + o[1] * 330]); return rounded(P, 6);
}
export const outKm = t => t < 0 ? 0 : t < 14 ? 3.4 * t + .14 * t * t : 75.04 + (t - 14) * 7.32;
export const FT = 200;                                                      // feet on the map for a tile of height over the field
// Into the hold, from wherever it is.
export function toHold(g, a, rw) { const act = rw ? rw.active : 0, p = enRoute(g, a, rw, act), q = enRoute(g, a, rw, act, .1); a.hfrom = p && q ? [+p.p[0].toFixed(2), +p.p[1].toFixed(2), +Math.atan2(q.p[1] - p.p[1], q.p[0] - p.p[0]).toFixed(3)] : null; a.phase = 'hold'; a.hsT = g.x.sim; }
// The runway somebody still on the way in is making for.
export function expects(g, a) { const l = g._rws.filter(r => r.len >= AIRCRAFT[a.type].rwy && !r.closed && r.use !== 'dep'), sp = g.x.split; if (a.slotR) { const r = l.find(r => r.id === a.slotR); if (r) return r; } return l.find(r => sp && r.id === sp.arr) || l.sort((p, q) => p.id - q.id)[0]; }
