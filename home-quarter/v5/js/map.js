// The lie of the land: roads, the river, the two towns, and the parcels that are left between them. Everything here is fixed; what grows on it is in the save.
import { hash } from './util.js';
export const N = 140;                                           // the map is N x N tiles
export const EDGE = 60;                                         // how far the land is known beyond it
export const TRACK_Z = 4;
const G = 1, P = 2, FAR = 400;                                  // gravel, paved
// Every road: [kind, x, z, x, z]. Straight, or on the slant at 45 degrees. Where one meets the river there is a bridge.
export const ROADS = [
  // the highway, and the two paved roads south
  [P, -FAR, 14, FAR, 14], [P, 42, 14, 42, 58], [P, 98, 14, 98, 78], [P, 42, 58, 98, 58], [G, 98, 78, 98, FAR], [G, 42, 58, 42, FAR], [G, -FAR, 58, 42, 58], [G, 98, 58, FAR, 58],
  // the town: streets every seven tiles, two avenues on the slant, and the roads over the railway
  [P, 14, 21, 70, 21], [P, 14, 28, 70, 28], ...[14, 21, 28, 35, 49, 56, 63, 70].map(x => [P, x, 14, x, 28]), ...[21, 28, 42, 56, 63].map(x => [P, x, 7, x, 14]), [G, 35, 9, 35, 14], [P, 42, 28, 28, 14], [P, 42, 28, 56, 14], [G, 14, -FAR, 14, 14], [G, 70, -FAR, 70, 14],
  // the hamlet
  [P, 105, 21, 126, 21], ...[105, 112, 119, 126].map(x => [P, x, 14, x, 21]), [G, 119, 9, 119, 14], [P, 105, 7, 105, 14], [P, 112, 7, 112, 14], [G, 126, -FAR, 126, 14],
  // west of the river
  [G, 14, 28, 14, FAR], [G, 28, 28, 14, 42], [G, -FAR, 42, 42, 42], [G, 28, 42, 28, 58], [G, -FAR, 28, 14, 28], [G, 42, 36, 65, 36], [G, 56, 28, 56, 36], [G, 42, 47, 57, 47], [G, 22, 58, 22, 82], [G, 14, 70, 42, 70], [G, -FAR, 82, 42, 82], [G, 42, 66, 59, 66], [G, 42, 78, 66, 78], [G, 60, 78, 18, 120], [G, 14, 96, 42, 96], [G, -FAR, 104, 14, 104], [G, 42, 92, 74, 92], [G, 58, 92, 58, 120], [G, -FAR, 120, 98, 120], [G, 58, 104, 84, 104], [G, 74, 92, 98, 116], [G, 74, 104, 74, FAR], [G, 28, 104, 28, FAR], [G, 42, 108, 58, 108], [G, 28, 130, 58, 130], [G, 58, 120, 58, 130],
  // round the home place, between the river and the paved road
  [G, 80, 40, 80, 58], [G, 67, 40, 98, 40], [G, 74, 40, 90, 24], [G, 86, 28, 98, 28], [G, 70, 40, 70, 58], [G, 84, 58, 84, 72], [G, 69, 72, 98, 72], [G, 90, 72, 90, 88], [G, 84, 86, 98, 86],
  // the east side
  [G, 112, 21, 112, 36], [G, 98, 36, FAR, 36], [G, 126, 21, 126, FAR], [G, 98, 46, 126, 46], [G, 110, 46, 110, 58], [G, 98, 58, 126, 86], [G, 114, 58, 114, 74], [G, 98, 78, 118, 78], [G, 98, 94, FAR, 94], [G, 110, 78, 110, 94], [G, 126, 70, FAR, 70], [G, 126, 24, FAR, 24], [G, 114, 94, 114, FAR], [G, 107, 106, 126, 106], [G, 114, 118, FAR, 118], [G, 126, 94, 114, 106], [G, 98, 128, 114, 128],
];
// ---- the river, from the north past the town, round the home place and away to the south
const COURSE = [[92, -90], [90, -40], [84, -6], [79, 8], [77, 20], [74, 30], [67, 38], [61, 46], [59, 56], [62, 66], [68, 76], [77, 84], [87, 94], [94, 101], [103, 110], [107, 122], [104, 136], [108, 160], [112, 230]];
const spline = p => { const o = []; for (let i = 1; i + 2 < p.length; i++) { const [a, b, c, d] = [p[i - 1], p[i], p[i + 1], p[i + 2]], n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / .8); for (let k = 0; k < n; k++) { const t = k / n, f = j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); o.push([f(0), f(1)]); } } return o; };
export const RIVER = spline(COURSE);
const W = N + EDGE * 2, ix = (x, z) => (z + EDGE) * W + x + EDGE, known = (x, z) => x >= -EDGE && z >= -EDGE && x < N + EDGE && z < N + EDGE;
const wet = new Uint8Array(W * W), way = new Uint8Array(W * W);
export const riverWide = i => 1.95 + .45 * Math.sin(i * .11) + .3 * Math.sin(i * .043 + 2);
RIVER.forEach(([rx, rz], i) => { const r = riverWide(i); for (let z = Math.floor(rz - 4); z <= rz + 4; z++) for (let x = Math.floor(rx - 4); x <= rx + 4; x++) { if (!known(x, z)) continue; const d = Math.hypot(x + .5 - rx, z + .5 - rz); if (d < r) wet[ix(x, z)] = 1; else if (d < r + 1.35 && !wet[ix(x, z)]) wet[ix(x, z)] = 2; } }); // 1 water, 2 bank
const lay = ([k, x0, z0, x1, z1]) => { const c = v => Math.max(-EDGE, Math.min(N + EDGE - 1, v)), dx = Math.sign(x1 - x0), dz = Math.sign(z1 - z0); if (!dx || !dz) { x0 = c(x0); x1 = c(x1); z0 = c(z0); z1 = c(z1); } for (let x = x0, z = z0; ; x += dx, z += dz) { const i = ix(x, z); way[i] = Math.max(way[i], k); if (x === x1 && z === z1) break; } };
ROADS.forEach(lay); for (const v of [-20, -44, N + 18, N + 42]) for (let u = -EDGE; u < N + EDGE; u++) { if (v < 0 || u < 0 || u >= N || v >= N) { if (!way[ix(v, u)]) way[ix(v, u)] = G; if (!(v < 0) && !way[ix(u, v)]) way[ix(u, v)] = G; if (v < 0 && v < -8 && !way[ix(u, v)]) way[ix(u, v)] = G; } }
export const roadAt = (x, z) => known(x, z) ? way[ix(x, z)] : 0;
export const riverAt = (x, z) => known(x, z) ? wet[ix(x, z)] : 0;
// ---- bridges: each run of road tiles over water, a tile of bank at either end
export const BRIDGES = []; { const seen = new Set(); for (const [k, x0, z0, x1, z1] of ROADS) { const dx = Math.sign(x1 - x0), dz = Math.sign(z1 - z0); let x = dx && !dz ? Math.max(x0, -EDGE) : x0, z = dz && !dx ? Math.max(z0, -EDGE) : z0, run = null; for (let n = 0; n < 400 && known(x, z); n++, x += dx, z += dz) { if (wet[ix(x, z)] === 1) { if (!run) run = [x, z, x, z]; run[2] = x; run[3] = z; } else if (run) { const key = run.join(); if (!seen.has(key)) { seen.add(key); BRIDGES.push({ k: Math.max(k, way[ix(run[0], run[1])]), a: [run[0] - dx, run[1] - dz], b: [run[2] + dx, run[3] + dz], dx, dz }); } run = null; } if (x === x1 && z === z1) break; } } }
export const onBridge = (x, z) => !!roadAt(x, z) && riverAt(x, z) === 1;
// ---- the towns
export const PLACES = [{ id: 0, name: 'Northgate', box: [14, 5, 70, 28], big: 1 }, { id: 1, name: 'Coulee Bend', box: [105, 5, 126, 21] }];
export const placeAt = (x, z) => { for (const p of PLACES) if (x >= p.box[0] && z >= p.box[1] && x <= p.box[2] && z <= p.box[3]) return p; return null; };
// ---- parcels: the ground between the roads, whatever its shape
const pid = new Int16Array(N * N).fill(-1); export const PARCELS = [];
{ const open = (x, z) => x >= 0 && z > 14 && x < N && z < N && !way[ix(x, z)] && wet[ix(x, z)] !== 1 && !placeAt(x, z); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { if (!open(x, z) || pid[z * N + x] !== -1) continue; const id = PARCELS.length, q = [[x, z]]; pid[z * N + x] = id; for (let k = 0; k < q.length; k++) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = q[k][0] + a, v = q[k][1] + b; if (open(u, v) && pid[v * N + u] === -1) { pid[v * N + u] = id; q.push([u, v]); } } if (q.length < 18) { for (const [u, v] of q) pid[v * N + u] = -2; PARCELS.push(null); PARCELS.pop(); continue; }
    const xs = q.map(p => p[0]), zs = q.map(p => p[1]), P0 = { id, n: q.length, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], c: [xs.reduce((a, b) => a + b, 0) / q.length + .5, zs.reduce((a, b) => a + b, 0) / q.length + .5], runs: [], edges: [] }; PARCELS.push(P0); } }
// the same for the land beyond the map, so the neighbours' fields end at roads too
const oid = new Int16Array(W * W).fill(-1); { let id = 1000; const open = (x, z) => known(x, z) && (x < 0 || z < 0 || x >= N || z >= N) && !way[ix(x, z)] && !wet[ix(x, z)] && z !== TRACK_Z; for (let z = -EDGE; z < N + EDGE; z++) for (let x = -EDGE; x < N + EDGE; x++) { if (!open(x, z) || oid[ix(x, z)] !== -1) continue; const q = [x, z]; oid[ix(x, z)] = ++id; for (let k = 0; k < q.length; k += 2) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = q[k] + a, v = q[k + 1] + b; if (open(u, v) && oid[ix(u, v)] === -1) { oid[ix(u, v)] = id; q.push(u, v); } } } }
export const patchAt = (x, z) => x >= 0 && z >= 0 && x < N && z < N ? pid[z * N + x] : known(x, z) ? oid[ix(x, z)] : -1;
export const blockOf = (x, z) => x < 0 || z < 0 || x >= N || z >= N ? -1 : Math.max(-1, pid[z * N + x]);
for (const p of PARCELS) { const [x0, z0, x1, z1] = p.box, me = (x, z) => blockOf(x, z) === p.id; for (let z = z0; z <= z1; z++) { let s = -1; for (let x = x0; x <= x1 + 1; x++) { const m = x <= x1 && me(x, z); if (m && s < 0) s = x; if (!m && s >= 0) { p.runs.push([s, z, x - s]); s = -1; } } }
  const line = (n, m, f, put) => { for (let a = 0; a < n; a++) for (const s of [0, 1]) { let b0 = -1; for (let b = 0; b <= m; b++) { const e = b < m && f(a, b, s); if (e && b0 < 0) b0 = b; if (!e && b0 >= 0) { put(a, b0, b - b0, s); b0 = -1; } } } }; const w = x1 - x0 + 1, h = z1 - z0 + 1; line(h, w, (a, b, s) => me(x0 + b, z0 + a) && !me(x0 + b, z0 + a + (s ? 1 : -1)), (a, b, l, s) => p.edges.push([x0 + b, z0 + a, l, s])); line(w, h, (a, b, s) => me(x0 + a, z0 + b) && !me(x0 + a + (s ? 1 : -1), z0 + b), (a, b, l, s) => p.edges.push([x0 + a, z0 + b, l, s + 2])); } // edges: [x, z, length, side: 0 north 1 south 2 west 3 east]

// the river's shape as a fine picture for the ground: .5 at the water's edge, more towards the middle. off: tiles beyond the map, k: points to a tile
export function riverPicture(off, k) { const w = (N + off * 2) * k, o = new Uint8Array(w * w); RIVER.forEach(([x, z], i) => { const r = riverWide(i), R = r + 3, a = Math.max(0, Math.floor((x - R + off) * k)), b = Math.min(w - 1, (x + R + off) * k), c = Math.max(0, Math.floor((z - R + off) * k)), d = Math.min(w - 1, (z + R + off) * k); for (let v = c; v <= d; v++) for (let u = a; u <= b; u++) { const q = 128 + (r - Math.hypot((u + .5) / k - off - x, (v + .5) / k - off - z)) * 42; if (q > o[v * w + u]) o[v * w + u] = q > 255 ? 255 : q; } }); return { w, o }; }
