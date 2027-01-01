// Shapes on the grid: the eight headings, runways in four directions, and which tiles a thing stands on.
import { arcTiles, arcQuarters, insideArc, arcMiddle, arcPoint, arcOutline } from './arc.js';
export const D8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];     // E SE S SW W NW N NE, 45 degrees apart, clockwise on the map
export const ang8 = d => { const a = (d & 7) * Math.PI / 4; return a > Math.PI + 1e-9 ? a - 2 * Math.PI : a; };
export const turn8 = (a, b) => { const d = (b - a) & 7; return d > 4 ? 8 - d : d; };         // 0..4 steps of 45 degrees between two headings
export const dir8 = (dx, dy) => Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) & 7;

// Runway axes: 0 along +x (09/27), 1 along +y (18/36), 2 along +x+y (13/31), 3 along +x-y (04/22).
// p = distance along the runway from its low end in tiles, lat = offset from the centreline.
const q = Math.SQRT1_2;
export const AXIS = [
  { u: [1, 0], v: [0, 1], d: 0, hdg: 90, names: ['09', '27'], alt: ['08', '26'] },
  { u: [0, 1], v: [1, 0], d: 2, hdg: 180, names: ['18', '36'], alt: ['17', '35'] },
  { u: [q, q], v: [-q, q], d: 1, hdg: 135, names: ['13', '31'], alt: ['12', '30'] },
  { u: [q, -q], v: [q, q], d: 7, hdg: 45, names: ['04', '22'], alt: ['03', '21'] },
];
export const rwOrg = rw => rw.axis === 0 ? [rw.x, rw.y + 1.5] : rw.axis === 1 ? [rw.x + 1.5, rw.y] : rw.axis === 2 ? [rw.x + 1, rw.y + 1] : [rw.x + 1, rw.y + rw.h - 1];
export const rwPoint = (rw, p, lat = 0) => { const A = AXIS[rw.axis], o = rwOrg(rw); return [o[0] + A.u[0] * p + A.v[0] * lat, o[1] + A.u[1] * p + A.v[1] * lat]; };
export const rwAlong = (rw, x, y) => { const A = AXIS[rw.axis], o = rwOrg(rw); return (x - o[0]) * A.u[0] + (y - o[1]) * A.u[1]; };
export const rwLat = (rw, x, y) => { const A = AXIS[rw.axis], o = rwOrg(rw); return (x - o[0]) * A.v[0] + (y - o[1]) * A.v[1]; };
export const rwDir = (rw, act = rw.active) => (AXIS[rw.axis].d + (act ? 4 : 0)) & 7;         // heading (0..7) of landing and takeoff
export const rwAng = (rw, act = rw.active) => ang8(rwDir(rw, act));
export const rwHdg = (rw, act = rw.active) => (AXIS[rw.axis].hdg + (act ? 180 : 0)) % 360 || 360;

// Tiles of a diagonal strip of n steps whose bounding box has its corner at x, y. Five tiles across, corner to corner.
export function diagTiles(axis, x, y, n) {
  const out = [], s2 = axis === 2, y0 = s2 ? y + 1 : y + n;
  for (let s = -1; s < n; s++) {
    const a = x + 1 + s, b = s2 ? y0 + s : y0 - s;
    if (s >= 0) out.push([a, b], s2 ? [a + 1, b - 1] : [a + 1, b + 1], s2 ? [a - 1, b + 1] : [a - 1, b - 1]);
    out.push([a + 1, b], s2 ? [a, b + 1] : [a, b - 1]);
  }
  return out;
}
export function tilesOf(o) {
  if (o.type === 'runway' && o.axis > 1) return diagTiles(o.axis, o.x, o.y, o.n);
  if (o.cut && o.cut.length) { const cut = new Set(o.cut); return tilesOf({ ...o, cut: null }).filter(([a, b]) => !cut.has(b * 96 + a)); } // corners it shares with the stand next door, which was there first
  if (o.ax !== undefined) return arcTiles(o); if (o.par) return [[o.x, o.y]]; if (o.rot > 3) return o.type === 'deice' ? ownD(o).filter(([x, y]) => o.rot & 1 ? x + y + 1 !== o.da + 2 : y - x !== o.db + 2) : ownD(o); const mid = o.type === 'deice'; // the row through the middle of a de-ice bay is ordinary taxiway
  const out = []; for (let b = o.y; b < o.y + o.h; b++) for (let a = o.x; a < o.x + o.w; a++) if (!mid || (o.rot & 1 ? a !== o.x + 1 : b !== o.y + 1)) out.push([a, b]); return out;
}

// ---- buildings turned 45 degrees -----------------------------------------------------------------
// rot 0..3 face E S W N, rot 4..7 face SE SW NW NE. Turned buildings live on the lines a = x + y and b = y - x, one unit apart
// (0.707 of a tile). A line runs through the middle of tiles, so an edge can cut a tile in half: each tile counts as four quarters,
// bit (da > 0) + 2 * (db > 0). An object owns the tiles whose middle lies in [da, da + dA) x [db, db + dB).
export const UNIT = Math.SQRT1_2;
export const SIZED = { stand_s: [2, 2], stand_m: [4, 4], stand_l: [8, 8], cargo_m: [4, 4], ramp_m: [3, 3], ramp_l: [4, 4], cargo_l: [8, 8], term_s: [4, 4], term_m: [7, 4], term_l: [10, 7], concourse: [4, 3], concourse_s: [4, 3], concourse_l: [4, 3], apm: [4, 3],
  tower: [2, 2], tower_l: [3, 3], fuel: [3, 3], warehouse: [4, 3], base_m: [4, 4], base_l: [7, 7], ph_s: [2, 2], ph_l: [3, 3], lounge: [3, 3], pad: [3, 3], heliport: [7, 4], hangar: [4, 4], fire: [3, 3], snow: [3, 3], deice: [4, 4], parking: [4, 3], parkade: [4, 4], fbo: [3, 3], hotel: [3, 3], corp: [3, 3], station: [4, 3],
  park: [2, 2], guardian: [3, 3], flags: [2, 2], beacon: [2, 2], prop: [2, 2], hill: [3, 3], wtower: [2, 2], radar: [2, 2], heli: [3, 3], fount: [3, 3], globe: [2, 2], letters: [11, 3], garamp: [12, 6], school: [10, 8] };   // depth along the way it faces, width
export const isDiag = o => o.rot > 3 && o.ax === undefined;
export const isSlant = o => o.rot > 3 || o.ax !== undefined;   // does not fill whole tiles: turned 45 degrees, or curved
export const face8 = rot => rot > 3 ? (rot - 4) * 2 + 1 : rot * 2;
export const ROT_STEPS = { 4: [0, 4, 1, 5, 2, 6, 3, 7], 2: [0, 4, 1, 5], 1: [0, 4] };
export const sizeD = (type, rot) => { const s = SIZED[type]; return rot & 1 ? [s[1], s[0]] : s; };                     // extent along a and b
export function boxD(type, rot, da, db) {
  const [dA, dB] = sizeD(type, rot), o = { type, rot, da, db, dA, dB }, t = ownD(o); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of t) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return Object.assign(o, { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
}
function ownD(o) { const out = []; for (let a = o.da; a < o.da + o.dA; a++) for (let b = o.db; b < o.db + o.dB; b++) if (!((a - 1 - b) & 1)) out.push([(a - 1 - b) / 2, (a - 1 + b) / 2]); return out; }
// every tile it touches: [x, y, mask of quarters]
export function quartersD(o) {
  if (o.ax !== undefined) return arcQuarters(o);
  const bay = o.type === 'deice', free = (lo, l2) => bay && (o.rot & 1 ? lo >= o.da + 1 && lo < o.da + 3 : l2 >= o.db + 1 && l2 < o.db + 3); /* the taxiway runs through a de-ice bay */ const out = []; for (let a = o.da; a <= o.da + o.dA; a++) for (let b = o.db; b <= o.db + o.dB; b++) if (!((a - 1 - b) & 1)) { let m = 0; for (let q = 0; q < 4; q++) { const lo = q & 1 ? a : a - 1, l2 = q & 2 ? b : b - 1; if (!free(lo, l2) && lo >= o.da && lo + 1 <= o.da + o.dA && l2 >= o.db && l2 + 1 <= o.db + o.dB) m |= 1 << q; } if (m) out.push([(a - 1 - b) / 2, (a - 1 + b) / 2, m]); } return out;
}
export const insideD = (o, x, y, e = 0) => { if (o.ax !== undefined) return insideArc(o, x, y, e); const a = x + y, b = y - x; return a > o.da - e && a < o.da + o.dA + e && b > o.db - e && b < o.db + o.dB + e; };
export const centreOf = o => o.ax !== undefined ? arcMiddle(o) : isDiag(o) ? [(o.da + o.dA / 2 - o.db - o.dB / 2) / 2, (o.da + o.dA / 2 + o.db + o.dB / 2) / 2] : [o.x + o.w / 2, o.y + o.h / 2];
// middle, unit vector it faces, depth and width in tiles
export function frameOf(o) { if (o.ax !== undefined) { const [cx, cy] = arcMiddle(o), a = (o.rot + .5) * Math.PI / 4, p = arcPoint(o, .5, 0), q = arcPoint(o, 0, .5), r = arcPoint(o, 1, .5); return { cx, cy, ux: -Math.cos(a), uy: -Math.sin(a), n: Math.hypot(p[0] - cx, p[1] - cy) * 2, w: Math.hypot(q[0] - r[0], q[1] - r[1]), step: .5 }; } const [cx, cy] = centreOf(o), f = D8[face8(o.rot || 0)], l = Math.hypot(f[0], f[1]), dg = isDiag(o), odd = (o.rot || 0) & 1; return { cx, cy, ux: f[0] / l, uy: f[1] / l, n: dg ? (odd ? o.dB : o.dA) * UNIT : odd ? o.h : o.w, w: dg ? (odd ? o.dA : o.dB) * UNIT : odd ? o.w : o.h, step: dg ? UNIT : .5 }; }
// Two tiles wide: the middle runs between tiles. Where its line meets the taxiway behind the tail, and the tiles along the tail.
// The same goes for one at 45 degrees that is an odd number of units wide: there is only ever one tile behind it, half a unit to the side.
export const isEven = o => !!o.size && (isDiag(o) ? ((o.rot & 1 ? o.dA : o.dB) & 1) === 1 : ((o.rot || 0) & 1 ? o.w : o.h) % 2 === 0);
// how many tiles across a private ramp counts for
export const rampW = o => isDiag(o) ? o.dA > 3 ? 3 : 2 : o.w;
// A GA ramp: seven tiles along the taxiway, three deep. d: the way in from its open side, v: along it. In at one end and along the back, a row of six spots facing out,
// and along the front to the other end. Each lane is listed from its mouth inwards. (o.end: laid out as in 13.42 to 13.46, with both mouths and a patch of grass at one short end.)
// At 45 degrees everything goes by whole diagonals: six of them long, five spots, and three deep.
// The flight school is the same, five long, with a strip of buildings along the back.
export const isGaRamp = o => !!o && (o.type === 'garamp' || o.type === 'school');
export const gaLen = o => o.type === 'school' ? 5 : o.rot > 3 ? 6 : 7;
// that strip, as a thing of its own, facing the ramp
export function schoolHouse(o) {
  const d = (face8(o.rot) + 2) & 7, f = (d + 4) & 7, [x, y] = D8[d], S = { type: 'schoolhouse', id: o.id, c: o.c || ['#24508c', '#f3c53a'], rot: f & 1 ? 4 + (f - 1) / 2 : f / 2 }; if (o.rot < 4) { const w = x ? 1 : o.w, h = x ? o.h : 1; return { ...S, x: x > 0 ? o.x + o.w - 1 : o.x, y: y > 0 ? o.y + o.h - 1 : o.y, w, h }; }
  const a = x + y, b = y - x, q = { ...S, da: a > 0 ? o.da + o.dA - 2 : o.da, db: b > 0 ? o.db + o.dB - 2 : o.db, dA: a ? 2 : o.dA, dB: b ? 2 : o.dB, w: 1, h: 1 }, [cx, cy] = [(q.da + q.dA / 2 - q.db - q.dB / 2) / 2, (q.da + q.dA / 2 + q.db + q.dB / 2) / 2]; q.x = Math.floor(cx); q.y = Math.floor(cy); return q;
}
export function gaParts(o) {
  if (o.rot > 3) { const d = (face8(o.rot) + 2) & 7, v = (d + 2) & 7, D = D8[d], V = D8[v], pa = V[0] + V[1] + D[0] + D[1], pb = V[1] - V[0] + D[1] - D[0], a0 = pa > 0 ? o.da + 1 : o.da + o.dA - 1, b0 = pb > 0 ? o.db + 1 : o.db + o.dB - 1, x0 = (a0 - 1 - b0) / 2, y0 = (a0 - 1 + b0) / 2, n = gaLen(o), at = (i, j) => [x0 + V[0] * i + D[0] * j, y0 + V[1] * i + D[1] * j], row = (j, a) => Array.from({ length: n - a }, (_, i) => at(i + a, j)); return { d, v, old: false, at, face: (d + 4) & 7, in: [at(0, 0), at(0, 1), ...row(2, 0)], out: row(0, 1).reverse(), spots: row(1, 1), isle: null }; }
  const old = !!o.end, d = ((o.rot & 3) * 2 + (old ? 0 : 2)) & 7, v = (d + 2) & 7, [ux, uy] = D8[old ? d : v], [vx, vy] = D8[old ? v : d], ox = ux < 0 || vx < 0 ? o.x + o.w - 1 : o.x, oy = uy < 0 || vy < 0 ? o.y + o.h - 1 : o.y, at = (i, j) => [ox + ux * i + vx * j, oy + uy * i + vy * j], row = (j, a) => Array.from({ length: gaLen(o) - a }, (_, i) => at(i + a, j));
  return old ? { d, v, old, at, face: v, in: row(0, 0), out: row(2, 0), spots: row(1, 1), isle: at(0, 1) } : { d, v, old, at, face: (d + 4) & 7, in: [at(0, 0), at(0, 1), ...row(2, 0)], out: row(0, 1).reverse(), spots: row(1, 1), isle: null };
}
export const tailPoint = o => { const F = frameOf(o), k = F.n / 2 + F.step; return [F.cx - F.ux * k, F.cy - F.uy * k]; };
export const tailTiles = (o, N) => { const F = frameOf(o), [x, y] = tailPoint(o), out = [], dg = isDiag(o); for (const s of dg ? [-UNIT / 2, UNIT / 2] : [-.5, .5]) { if (dg && Math.abs((x - F.uy * s) % 1 - .5) > .1) continue; const a = Math.floor(x - F.uy * s + 1e-6), b = Math.floor(y + F.ux * s + 1e-6); if (a >= 0 && b >= 0 && a < N && b < N) out.push(b * N + a); } return out; };
// Taxiway behind only one half of it: that tile is the way in, and the line swings over to the middle on the way. s.tail holds it.
export function setTail(s, ok, N) { delete s.tail; if (!isEven(s)) return; const l = isDiag(s) ? tailTiles(s, N) : tailTiles(s, N).filter(ok); if (l.length === 1) s.tail = l[0]; }
export function tailIn(s, dir, N) { // where to go instead of the middle of that tile, for somebody who comes onto it heading dir
  const [x, y] = tailPoint(s); if (s.tail === undefined) return [[x, y]]; const F = frameOf(s), f = face8(s.rot), e = [s.tail % N + .5, Math.floor(s.tail / N) + .5], b = [x + F.ux * (F.step + .1), y + F.uy * (F.step + .1)], t = turn8(dir, f); return t === 0 ? [[e[0] - F.ux * .3, e[1] - F.uy * .3], b] : t === 1 ? [e, b] : [[x, y]];
}
export const cornersOf = o => o.ax !== undefined ? arcOutline(o) : isDiag(o) ? [[o.da, o.db], [o.da + o.dA, o.db], [o.da + o.dA, o.db + o.dB], [o.da, o.db + o.dB]].map(([a, b]) => [(a - b) / 2, (a + b) / 2]) : [[o.x, o.y], [o.x + o.w, o.y], [o.x + o.w, o.y + o.h], [o.x, o.y + o.h]];
// tiles along the outside of its edges. rot: only the side it faces when it is turned that way; -1 all round
export function ringD(o, rot) {
  const out = [], put = (a, b) => { if (!((a - 1 - b) & 1)) out.push([(a - 1 - b) / 2, (a - 1 + b) / 2]); }, all = rot < 0, k = rot & 3, a1 = o.da + o.dA, b1 = o.db + o.dB;
  if (all || k === 0) for (let b = o.db; b <= b1; b++) put(a1 + 1, b); if (all || k === 2) for (let b = o.db; b <= b1; b++) put(o.da - 1, b); if (all || k === 1) for (let a = o.da; a <= a1; a++) put(a, b1 + 1); if (all || k === 3) for (let a = o.da; a <= a1; a++) put(a, o.db - 1); return out;
}
// The ends of a terminal where a wing carries on: [1] the end its front has on the left hand side as drawn (+90 degrees), [0] the other. The roofs do not match there,
// so a pavilion stands on the last bay (renderer.knots). A wing counts when it covers the middle of that end, wherever it is lined up.
const runsOn = (q, fx, fy) => { if (q.ax !== undefined) return true; const t = (isDiag(q) ? q.dA > q.dB ? 1 : 3 : q.w > q.h ? 0 : 2) * Math.PI / 4; return Math.abs(Math.cos(t) * fx + Math.sin(t) * fy) < .1; }; // away from the end, not across it
export function wingEnds(objects, o) {
  const a = face8(o.rot || 0) * Math.PI / 4, dg = isDiag(o), k = dg ? UNIT : 1, w = dg ? o.dA * k : o.w, h = dg ? o.dB * k : o.h, side = (o.rot || 0) & 1, D = side ? h : w, L = side ? w : h, [cx, cy] = centreOf(o), fx = Math.cos(a), fy = Math.sin(a), out = [];
  for (const e of [0, 1]) { const s = e ? 1 : -1, at = d => { const u = d * (dg ? .943 : 1) - D / 2, v = s * (L / 2 + .08); return [cx + fx * u - fy * v, cy + fy * u + fx * v]; }; let n = 0; for (const d of [.7, 1, 1.3, 1.6]) { const [x, y] = at(d); for (const id in objects) { const q = objects[id]; if (/^concourse/.test(q.type) && runsOn(q, fx, fy) && Math.abs(q.x - x) < 9 && Math.abs(q.y - y) < 9 && (isSlant(q) ? insideD(q, x, y) : x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.h)) { n++; break; } } } if (n > 1) out.push(e); }
  return out;
}
// do two turned buildings share a stretch of wall?
export function sharesWall(p, q) { const ov = (a, A, b, B) => Math.min(a + A, b + B) - Math.max(a, b), u = ov(p.da, p.dA, q.da, q.dA), v = ov(p.db, p.dB, q.db, q.dB); return u === 0 && v > 0 || v === 0 && u > 0; }
// A straight building and one at 45 degrees that share a corner leave a wedge between their walls. Where that is, and which eighth of the compass it
// fills (k: from k * 45 to k * 45 + 45 degrees, clockwise from east on the map), else null. Its walls are two tiles long.
export function cornerGap(p, q) {
  if (isDiag(p) === isDiag(q)) return null; const A = cornersOf(p), B = cornersOf(q), dir = (P, i, j) => Math.round(Math.atan2(P[j][1] - P[i][1], P[j][0] - P[i][0]) / (Math.PI / 4)) & 7, long = (P, i, j) => Math.hypot(P[j][1] - P[i][1], P[j][0] - P[i][0]) > 1.99;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { if (Math.hypot(A[i][0] - B[j][0], A[i][1] - B[j][1]) > .01) continue; // corners run clockwise, so each one fills the two eighths from the next corner's side on
    const a = dir(A, i, (i + 1) & 3), b = dir(B, j, (j + 1) & 3); for (const [x, X, xi, y, Y, yi] of [[a, A, i, b, B, j], [b, B, j, a, A, i]]) if (((x + 3) & 7) === y) return long(X, xi, (xi + 3) & 3) && long(Y, yi, (yi + 1) & 3) ? { x: A[i][0], y: A[i][1], k: (x + 2) & 7 } : null; }
  return null;
}
// An angled wing is two and a half quarters of the grid wide, so one corner of each end falls between the tiles, where nothing straight can touch it.
// Half a tile more of the same wing on that end puts the corner right: the gap as cornerGap has it, and s, the slab that is added.
export function stubGap(p, q) {
  const d = isDiag(p) ? p : q, o = d === p ? q : p; if (isDiag(p) === isDiag(q) || !/^concourse|^apm$/.test(d.type) || d.dA === d.dB) return null; const along = d.dA > d.dB;
  for (const e of [0, 1]) { const D = { ...d }; if (along) { D.dA++; if (e) D.da--; } else { D.dB++; if (e) D.db--; } const C = cornerGap(o, D); if (!C) continue; const w = C.k & 1 ? C.k : (C.k + 1) & 7; if ((w & 3) !== (along ? 3 : 1)) continue; // only round its end
    const s = along ? { da: e ? d.da - 1 : d.da + d.dA, db: d.db, dA: 1, dB: d.dB } : { da: d.da, db: e ? d.db - 1 : d.db + d.dB, dA: d.dA, dB: 1 }, a = s.da + s.dA / 2, b = s.db + s.dB / 2, on = cornersOf({ ...s, rot: 4 }).some(([x, y]) => Math.hypot(x - C.x, y - C.y) < .01);
    if (on) return { ...C, s: { ...s, x: (a - b) / 2, y: (a + b) / 2, r: along ? 1 : 3, m: d.type === 'concourse_s' ? 'lstubb' : 'lstub' } }; }
  return null;
}
// points all over such a piece, closely spaced
export function linkPoints(L, dr, dt, fn) {
  for (let r = dr * .7; r < L.r - .05; r += dr) for (let u = dt / 2; u < 1; u += dt) { const a = (L.k + u) * Math.PI / 4; fn(L.x + Math.cos(a) * r, L.y + Math.sin(a) * r); }
  if (L.s) for (let a = L.s.da + .06; a < L.s.da + L.s.dA; a += dr) for (let b = L.s.db + .06; b < L.s.db + L.s.dB; b += dr) fn((a - b) / 2, (a + b) / 2);
}
// What is built there: m names the art, r is how long its walls are. Regional terminals that both have their front, or both their airside, at the
// corner carry on round it whole; anything else of brick gets a brick wing, and the rest the glass one.
const BRICK = t => t === 'term_s' || t === 'concourse_s';
export function gapStyles(p, q, L) {
  const out = []; if (p.type === 'term_s' && q.type === 'term_s') { const s = [p, q].map(o => { const e = (L.k & 1) === (isDiag(o) ? 1 : 0) ? L.k : (L.k + 1) & 7; return (e - face8(o.rot || 0)) & 7; }); if (s[0] === s[1] && !(s[0] & 3)) out.push({ ...L, m: s[0] ? 'linkf' : 'linka', r: 3 }); }
  out.push({ ...L, m: BRICK(p.type) || BRICK(q.type) ? 'linkb' : 'link', r: 2 }); return out;
}
// the tiles it stands on
export function gapTiles(L) {
  const out = new Map(), a0 = L.k * Math.PI / 4; for (let r = .15; r < L.r - .1; r += .2) for (let t = .06; t < 1; t += .11) { const a = a0 + t * Math.PI / 4, x = Math.floor(L.x + Math.cos(a) * r), y = Math.floor(L.y + Math.sin(a) * r); out.set(x + ',' + y, [x, y]); } if (L.s) for (let a = L.s.da + .08; a < L.s.da + L.s.dA; a += .14) for (let b = L.s.db + .08; b < L.s.db + L.s.dB; b += .14) { const x = Math.floor((a - b) / 2), y = Math.floor((a + b) / 2); out.set(x + ',' + y, [x, y]); } return [...out.values()];
}
// The same line o to the right of the middle, each corner with the radius that keeps it there: road and taxiway bends start half a tile before the corner, so the outside is wider and the inside tighter.
export function beside(pts, o) {
  return sideways(pts, o).map((p, i) => { const a = pts[i - 1], b = pts[i], c = pts[i + 1]; if (!a || !c) return [p[0], p[1], .3]; const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1], q = ux * vy - uy * vx, th = Math.abs(Math.atan2(q, ux * vx + uy * vy)); return [p[0], p[1], th < .02 ? .3 : Math.max(.12, .5 / Math.tan(th / 2) - Math.sign(q) * o)]; });
}
// offset corner points of a line of tiles to one side: o tiles to the right of the way it runs
export function sideways(pts, o, first = true) {
  const n = pts.length; return pts.map((b, i) => { const d = (p, q) => { const x = q[0] - p[0], y = q[1] - p[1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; }, m = i > 0 ? d(pts[i - 1], b) : null, k = i < n - 1 ? d(b, pts[i + 1]) : null; if (!m && !k) return [b[0], b[1]]; if (!m || !k) { const v = m || k; return [b[0] + v[0] * o, b[1] + v[1] * o]; } const c = 1 + m[0] * k[0] + m[1] * k[1]; if (c < .35) return [b[0] + (m[0] + k[0]) * o, b[1] + (m[1] + k[1]) * o]; return [b[0] + (m[0] + k[0]) / c * o, b[1] + (m[1] + k[1]) / c * o]; });
}
// a point of a building's own plan (W by H tiles as it is drawn, its front along +x) on the map, turned with it
export function onPlan(o, W, H, x, y) { const [cx, cy] = centreOf(o), dg = isDiag(o), r = o.rot || 0, a = dg ? (45 + 90 * (r - 4)) * Math.PI / 180 : (r & 3) * Math.PI / 2, s = SIZED[o.type], u = (x - W / 2) * (dg ? s[0] * UNIT / W : 1), v = (y - H / 2) * (dg ? s[1] * UNIT / H : 1), c = Math.cos(a), q = Math.sin(a); return [cx + u * c - v * q, cy + u * q + v * c]; }
