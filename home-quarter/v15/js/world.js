// The one map: a town on the highway, a railway behind it with two elevators, and farmland on the section roads.
import { N, T, S, ITEMS } from './config.js';
import { hash } from './util.js';
import { roadAt, riverAt, blockOf, PARCELS, placeAt, onBridge, TRACK_Z } from './map.js';
export { roadAt, riverAt, blockOf, PARCELS, placeAt, onBridge, TRACK_Z };

export const at = (x, z) => z * N + x;
export const inside = (x, z) => x >= 0 && z >= 0 && x < N && z < N;
// ponds and stands of trees: middle and size
const PONDS = [[34, 34, 2.6], [8, 72, 3.2], [118, 52, 2.4], [30, 90, 2.8], [66, 112, 3], [134, 82, 3], [6, 128, 2.4], [122, 64, 2.2], [90, 134, 3.2], [132, 30, 2]];
const WOODS = [[5, 36, 5], [60, 32, 4], [84, 34, 4.4], [104, 40, 3], [21, 76, 3.6], [36, 74, 3], [56, 86, 5.5], [47, 126, 5], [80, 98, 5], [104, 88, 4], [135, 102, 5], [20, 136, 5.5], [122, 132, 4.6], [94, 20, 4.5], [8, 92, 5], [102, 66, 3], [88, 66, 3.4], [136, 48, 4], [70, 126, 4], [9, 20, 3.4]];

// Which of its eight neighbours a road tile joins: N E S W, then NE SE SW NW where there is no way round by the side.
export function arms(is, x, z) { const n = is(x, z - 1), e = is(x + 1, z), s = is(x, z + 1), w = is(x - 1, z); return (n ? 1 : 0) | (e ? 2 : 0) | (s ? 4 : 0) | (w ? 8 : 0) | (n === e && is(x + 1, z - 1) ? 16 : 0) | (s === e && is(x + 1, z + 1) ? 32 : 0) | (s === w && is(x - 1, z + 1) ? 64 : 0) | (n === w && is(x - 1, z - 1) ? 128 : 0); }

export function makeWorld(st) {
  const n = N * N; st.g = new Uint8Array(n); st.soil = new Uint8Array(n); st.fid = new Uint8Array(n); st.occ = new Uint16Array(n); st.deco = new Uint8Array(n); st.extra = new Uint8Array(n);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = at(x, z), r = roadAt(x, z), w = riverAt(x, z), b = blockOf(x, z), p = placeAt(x, z); if (r) { st.g[i] = r; continue; } if (z === TRACK_Z) { st.g[i] = T.RAIL; continue; } if (w === 1) { st.g[i] = T.WATER; continue; }
    if (w === 2) { st.g[i] = p ? T.TOWN : T.GRASS; if (hash(x, z, 3) < .3) st.deco[i] = hash(x, z, 6) > .25 ? 2 : 1; continue; } if (p) { st.g[i] = T.TOWN; continue; }
    if (b < 0) { st.g[i] = T.GRASS; if (z < 14 && z > 5 && hash(x, z, 5) < .08 + .25 * (hash(x >> 2, z >> 2, 8) > .62)) st.deco[i] = 1 + (hash(x, z, 6) > .6 ? 1 : 0); continue; }
    st.g[i] = T.FIELD; for (const [px, pz, s] of PONDS) { const d = Math.hypot((x + .5 - px) * .9, z + .5 - pz) + (hash(x, z, 2) - .5) * .7; if (d < s) st.g[i] = T.WATER; else if (d < s + 1.3) { st.g[i] = T.GRASS; if (hash(x, z, 3) < .3) st.deco[i] = 2; } }
    if (st.g[i] === T.FIELD) for (const [px, pz, s] of WOODS) { const d = Math.hypot(x + .5 - px, z + .5 - pz) + (hash(x, z, 4) - .5) * 1.4 + (hash(x >> 1, z >> 1, 4) - .5) * 1.6; if (d < s) { st.g[i] = T.GRASS; if (hash(x, z, 7) < .72) st.deco[i] = 1 + (hash(x, z, 9) > .45 ? 1 : 0); } }
  }
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) { const i = at(x, z); if (st.g[i] === T.FIELD && [1, -1, N, -N].filter(d => st.g[i + d] === T.FIELD).length < 1) st.g[i] = T.GRASS; }
  const t = PARCELS.map(p => { let c = 0; for (const [x, z, l] of p.runs) for (let k = 0; k < l; k++) if (st.g[at(x + k, z)] === T.FIELD) c++; return c; });
  st.land = PARCELS.map((p, b) => { const far = Math.min(Math.hypot(p.c[0] - 42, p.c[1] - 22), Math.hypot(p.c[0] - 112, p.c[1] - 18) + 12); return { own: false, acres: Math.max(1, Math.round(t[b] / 4)), price: Math.max(1500, Math.round((t[b] * (178 - far * .75) + 900) / 500) * 500) }; });
}
export const homeBlock = blockOf(84, 50), westBlock = blockOf(75, 52);
// crossings in the towns, where a truck has to stop
export const CROSS = new Map(); for (let z = 5; z < 30; z++) for (let x = 13; x < 128; x++) { const p = placeAt(x, z); if (!p || !roadAt(x, z)) continue; let a = arms((u, v) => !!roadAt(u, v), x, z), n = 0; while (a) { n += a & 1; a >>= 1; } if (n > 2) CROSS.set(at(x, z), p.big ? 1 : 0); }

// ---- walls and going: what a machine or a person can cross, and how gladly
export function goCost(st, x, z) {
  const i = at(x, z), g = st.g[i]; if (st.deco[i]) return 0;
  switch (g) { case T.PAVED: return 1; case T.GRAVEL: return 1.12; case T.LANE: return 1.2; case T.GRASS: case T.YARD: return 3.2; case T.FIELD: return st.soil[i] === S.SOWN ? 9 : 5; default: return 0; }
}
export const isRoad = (st, x, z) => { if (!inside(x, z)) return true; const g = st.g[at(x, z)]; return g === T.PAVED || g === T.GRAVEL || g === T.LANE; };

// ---- A* over the tiles
const gs = new Float32Array(N * N), from = new Int32Array(N * N), seen = new Int32Array(N * N); let stamp = 0;
class Heap { constructor() { this.k = []; this.v = []; } push(k, v) { const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v); while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; } pop() { const K = this.k, V = this.v, r = V[0], k = K.pop(), v = V.pop(), n = K.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; } return r; } get n() { return this.k.length; } }
export const AVOID = new Set(); // squares with a machine on them, for one search: gladly round them
export function findPath(st, x0, z0, x1, z1, foot, back) {
  x0 = Math.max(0, Math.min(N - 1, x0)); z0 = Math.max(0, Math.min(N - 1, z0)); const goal = at(x1, z1), s = at(x0, z0); if (goal === s) return [[x0, z0]]; if (!back && !goCost(st, x1, z1) && goCost(st, x0, z0) && ![-1, 0, 1].some(a => [-1, 0, 1].some(b => inside(x1 + a, z1 + b) && goCost(st, x1 + a, z1 + b)))) return findPath(st, x1, z1, x0, z0, foot, 1).reverse(); // into a closed lot: the way out of it, turned round
  stamp++; const H = new Heap(); gs[s] = 0; seen[s] = stamp; from[s] = -1; H.push(0, s); const done = new Set(); let near = s, nd = 1e9;
  while (H.n) {
    const c = H.pop(); if (done.has(c)) continue; done.add(c); const cx = c % N, cz = (c / N) | 0, hd = Math.abs(cx - x1) + Math.abs(cz - z1); if (hd < nd) { nd = hd; near = c; } if (c === goal) break; const shut = !goCost(st, cx, cz); // it stands on the dealer's lot or beside a wall: let it out, by the shortest way
    for (let dz = -1; dz < 2; dz++) for (let dx = -1; dx < 2; dx++) {
      if (!dx && !dz) continue; const x = cx + dx, z = cz + dz; if (!inside(x, z)) continue; const i = at(x, z); let k = i === goal ? 1.5 : goCost(st, x, z); if (!k && shut && c !== goal) k = 30; if (!k) continue; if (foot) k = 1 + (k - 1) * .25; else if (AVOID.size && AVOID.has(i)) k += 14;
      if (dx && dz && !shut && (!goCost(st, cx + dx, cz) || !goCost(st, cx, cz + dz))) continue;
      const w = gs[c] + k * (dx && dz ? 1.42 : 1); if (seen[i] !== stamp || w < gs[i]) { seen[i] = stamp; gs[i] = w; from[i] = c; const ax = Math.abs(x - x1), az = Math.abs(z - z1); H.push(w + Math.max(ax, az) + .41 * Math.min(ax, az), i); }
    }
  }
  const out = []; let c = seen[goal] === stamp && done.has(goal) ? goal : near; while (c >= 0) { out.push([c % N, (c / N) | 0]); c = from[c]; } return out.reverse();
}
// round the corners of a line of points: each bend becomes a short curve
export function roundOff(p, r = .8) {
  const o = [p[0]]; for (let i = 1; i < p.length - 1; i++) { const a = p[i - 1], b = p[i], c = p[i + 1], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]); if (l1 < .01 || l2 < .01) continue; const d1 = Math.min(r, l1 * .5), d2 = Math.min(r, l2 * .5), A = [b[0] + (a[0] - b[0]) / l1 * d1, b[1] + (a[1] - b[1]) / l1 * d1], C = [b[0] + (c[0] - b[0]) / l2 * d2, b[1] + (c[1] - b[1]) / l2 * d2]; for (let k = 0; k <= 4; k++) { const t = k / 4, u = 1 - t; o.push([u * u * A[0] + 2 * u * t * b[0] + t * t * C[0], u * u * A[1] + 2 * u * t * b[1] + t * t * C[1]]); } } o.push(p[p.length - 1]); return o;
}
// A way to drive: keeps to the right on roads and takes bends as curves.
export function route(st, x0, z0, x1, z1, foot, rig) {
  const c = findPath(st, Math.floor(x0), Math.floor(z0), Math.floor(x1), Math.floor(z1), foot), k = []; for (let i = 1; i < c.length; i++) { const a = c[i - 1], b = c[i], n = c[i + 1]; if (n && n[0] - b[0] === b[0] - a[0] && n[1] - b[1] === b[1] - a[1] && i > 1) continue; k.push(b); }
  const mid = k.map(p => [p[0] + .5, p[1] + .5, isRoad(st, p[0], p[1])]); mid.pop(); const pts = [[x0, z0], ...mid, [x1, z1]], off = foot ? .34 : .2, out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]; if (!p[2] || !i || i === pts.length - 1) { out.push([p[0], p[1]]); continue; } const a = pts[i - 1], b = pts[i + 1], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, r1 = [-(p[1] - a[1]) / l1, (p[0] - a[0]) / l1], r2 = [-(b[1] - p[1]) / l2, (b[0] - p[0]) / l2], m = Math.max(.6, 1 + r1[0] * r2[0] + r1[1] * r2[1]);
    out.push([p[0] + off * (r1[0] + r2[0]) / m, p[1] + off * (r1[1] + r2[1]) / m]);
  }
  return rig ? swing(st, out, rig) : roundOff(out, foot ? .4 : .75);
}
// A truck with a trailer swings wide: bends get a bigger curve, and the truck runs ahead of the line that its trailer should follow, so the trailer cuts the corner less.
// rig: { L: how far its rear axles run behind, h: the way it faces now }
export const RIG = { r: 1.5, a: .45 };
function swing(st, pts, rig) {
  const q = [pts[0]]; for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i][0] - q[q.length - 1][0], pts[i][1] - q[q.length - 1][1]) > .02) q.push(pts[i]); if (q.length < 2) return pts; const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const R = roundOff(q, RIG.r), D = [], step = .12; let left = 0; for (let i = 1; i < R.length; i++) { const l = d(R[i - 1], R[i]); let t = left; while (t < l) { D.push([R[i - 1][0] + (R[i][0] - R[i - 1][0]) * t / l, R[i - 1][1] + (R[i][1] - R[i - 1][1]) * t / l]); t += step; } left = t - l; } const E = q[q.length - 1]; D.push(E);
  const T = D.map((p, i) => { let x = 0, z = 0; for (let k = -2; k <= 2; k++) { const a = D[Math.max(0, Math.min(D.length - 2, i + k))], b = D[Math.max(0, Math.min(D.length - 2, i + k)) + 1], l = d(a, b) || 1; x += (b[0] - a[0]) / l; z += (b[1] - a[1]) / l; } const l = Math.hypot(x, z) || 1; return [x / l, z / l]; });
  const A = rig.L * RIG.a, e = T[T.length - 1], out = [pts[0]]; for (let i = 0; i < D.length; i++) { const p = [D[i][0] + T[i][0] * A, D[i][1] + T[i][1] * A]; if ((p[0] - E[0]) * e[0] + (p[1] - E[1]) * e[1] > -.05 && d(p, E) < A + 1.2 && T[i][0] * e[0] + T[i][1] * e[1] > .9) continue; if (!goCost(st, Math.floor(p[0]), Math.floor(p[1]))) { p[0] = D[i][0]; p[1] = D[i][1]; } if ((p[0] - pts[0][0]) * T[0][0] + (p[1] - pts[0][1]) * T[0][1] < .05 && i < 20) continue; out.push(p); }
  out.push(E); return out;
}

// ---- buildings: footprints, fronts and parking places
// rot 0 to 3: quarter turns. 4 to 7: the same, turned another 45 degrees.
export const ang = rot => (rot & 3) * Math.PI / 2 + (rot > 3 ? Math.PI / 4 : 0);
export const dims = (type, rot) => { const I = ITEMS[type]; return rot < 4 && rot & 1 ? [I.h, I.w] : [I.w, I.h]; };
export const centreOf = o => { const [w, h] = dims(o.type, o.rot); return [o.x + w / 2, o.z + h / 2]; };
export function tilesOf(type, x, z, rot) { // the tiles a building stands on; on the slant, those it covers a good part of
  const [w, h] = dims(type, rot), o = []; if (rot < 4) { for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) o.push([x + a, z + b]); return o; } const cx = x + w / 2, cz = z + h / 2, c = Math.cos(ang(rot)), s = Math.sin(ang(rot)), R = Math.ceil((w + h) / 2); for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const tx = Math.floor(cx) + a, tz = Math.floor(cz) + b; let n = 0; for (const u of [.2, .5, .8]) for (const v of [.2, .5, .8]) { const dx = tx + u - cx, dz = tz + v - cz; if (Math.abs(dx * c - dz * s) < w / 2 && Math.abs(dx * s + dz * c) < h / 2) n++; } if (n > 2) o.push([tx, tz]); } return o;
}
export const place3 = (o, lx, lz) => { const a = ang(o.rot), c = Math.cos(a), s = Math.sin(a), [x, z] = centreOf(o); return [x + lx * c + lz * s, z - lx * s + lz * c]; };
const SPOTS = { shed: [[-1.5, .3], [-.5, .3], [.5, .3], [1.5, .3]], pad: [[-1, 0], [0, 0], [1, 0]], shop: [[-.75, .35], [.55, .35]], quonset: [[-.95, .9], [0, .9], [.95, .9], [-.5, -.8], [.5, -.8]] };
export function spotOf(o, i) { const I = ITEMS[o.type], p = (SPOTS[o.type] || [[0, 0]])[i] || [0, 0], a = ang(o.rot), [x, z] = place3(o, p[0], p[1]), [fx, fz] = place3(o, p[0], I.h / 2 + .62); return { x, z, fx, fz, h: a + Math.PI }; } // machines go in nose first
export function frontOf(o) { const I = ITEMS[o.type]; return place3(o, 0, I.h / 2 + .55); }

