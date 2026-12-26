// The one map: a town on the highway, a railway behind it with two elevators, and farmland on the section roads.
import { N, PITCH, BLOCKS, TOWN, HOME, T, S, ITEMS, ELEVATORS, MARKET, DEALER } from './config.js';
import { hash } from './util.js';

export const at = (x, z) => z * N + x;
export const inside = (x, z) => x >= 0 && z >= 0 && x < N && z < N;
export const blockOf = (x, z) => { const i = Math.floor(x / PITCH), j = Math.floor(z / PITCH); return x % PITCH === 0 || z % PITCH === 0 || i >= BLOCKS || j >= BLOCKS || i < 0 || j < 0 ? -1 : j * BLOCKS + i; };
export const isTown = (i, j) => j < 2 && i >= TOWN[0] && i <= TOWN[1];
export const TRACK_Z = 4;
export const CROSSINGS = [14, 70];
// corner the slough sits in, per block that has one
const SLOUGH = { 6: [0, 0, 5.2], 17: [1, 0, 5], 25: [0, 1, 5.6], 34: [1, 1, 4.6], 28: [1, 0, 4] };
const BLUFF = { 11: [1, 1, 5], 18: [0, 0, 3.6], 32: [0, 1, 4.6], 23: [1, 1, 4], 13: [0, 1, 3.2] };

// Roads that run on the slant, corner to corner of the parcels: [kind, x, z, dx, dz, tiles]. The last two are avenues in town.
export const SLANTS = [[T.GRAVEL, 28, 28, -1, 1, 50], [T.PAVED, 56, 28, 1, 1, 60], [T.GRAVEL, 56, 56, -1, 1, 56], [T.PAVED, 42, 28, -1, -1, 14], [T.PAVED, 42, 28, 1, -1, 14]];
const slant = new Map(); for (const [k, x, z, a, b, n] of SLANTS) for (let i = 0; i <= n; i++) slant.set((x + a * i) * 1000 + z + b * i, k);
export function roadAt(x, z) {                                  // also answers for the land beyond the map
  const m = (v, k) => ((v % k) + k) % k === 0, inTown = x >= 14 && x <= 70;
  if (z < PITCH) { if (z >= 0) { if (x === 14 || x === 70) return T.GRAVEL; if (x === 35 || x === 49) return z >= 9 ? T.GRAVEL : 0; return z >= 7 && inTown && (x === 21 || x === 28 || x === 42 || x === 56 || x === 63) ? T.PAVED : 0; } return z < -1 && (m(z, PITCH) || m(x, PITCH * 2)) ? T.GRAVEL : 0; }
  if (z === PITCH || x === 42) return T.PAVED;
  if (inTown && z <= 28 && (z === 21 || z === 28 || m(x, 7))) return T.PAVED;
  if (m(x, PITCH) || m(z, PITCH)) return T.GRAVEL; return slant.get(x * 1000 + z) || 0;
}
// Which of its eight neighbours a road tile joins: N E S W, then NE SE SW NW where there is no way round by the side.
export function arms(is, x, z) { const n = is(x, z - 1), e = is(x + 1, z), s = is(x, z + 1), w = is(x - 1, z); return (n ? 1 : 0) | (e ? 2 : 0) | (s ? 4 : 0) | (w ? 8 : 0) | (n === e && is(x + 1, z - 1) ? 16 : 0) | (s === e && is(x + 1, z + 1) ? 32 : 0) | (s === w && is(x - 1, z + 1) ? 64 : 0) | (n === w && is(x - 1, z - 1) ? 128 : 0); }

export function makeWorld(st) {
  const n = N * N; st.g = new Uint8Array(n); st.soil = new Uint8Array(n); st.fid = new Uint8Array(n); st.occ = new Uint16Array(n); st.deco = new Uint8Array(n); st.extra = new Uint8Array(n);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = at(x, z), r = roadAt(x, z), b = blockOf(x, z); if (r) { st.g[i] = r; continue; }
    if (z === TRACK_Z) { st.g[i] = T.RAIL; continue; }
    if (b < 0) { st.g[i] = T.GRASS; continue; }
    const bi = b % BLOCKS, bj = (b / BLOCKS) | 0; if (isTown(bi, bj)) { st.g[i] = T.TOWN; continue; }
    st.g[i] = bj ? T.FIELD : T.GRASS; if (!bj && z > 5 && hash(x, z, 5) < .10 + .25 * (hash(x >> 2, z >> 2, 8) > .6)) st.deco[i] = 1 + (hash(x, z, 6) > .6 ? 1 : 0);
    const lx = x - bi * PITCH - 1, lz = z - bj * PITCH - 1, sl = SLOUGH[b], bl = BLUFF[b];
    if (sl) { const dx = lx - (sl[0] ? 9.6 : 2.4), dz = lz - (sl[1] ? 9.8 : 2.2), d = Math.hypot(dx * .9, dz) + (hash(x, z, 2) - .5) * .7; if (d < sl[2] * .56) st.g[i] = T.WATER; else if (d < sl[2] * .56 + 1.3) { st.g[i] = T.GRASS; if (hash(x, z, 3) < .3) st.deco[i] = 2; } }
    if (bl) { const dx = lx - (bl[0] ? 12.5 : -.5), dz = lz - (bl[1] ? 12.5 : -.5), d = Math.hypot(dx, dz) + (hash(x, z, 4) - .5) * 1.2; if (d < bl[2]) { st.g[i] = T.GRASS; if (hash(x, z, 7) < .72) st.deco[i] = 1 + (hash(x, z, 9) > .45 ? 1 : 0); } }
  }
  st.land = Array.from({ length: BLOCKS * BLOCKS }, (_, b) => { const i = b % BLOCKS, j = (b / BLOCKS) | 0; if (!j || isTown(i, j)) return null; let t = 0; for (let z = 1; z < PITCH; z++) for (let x = 1; x < PITCH; x++) if (st.g[at(i * PITCH + x, j * PITCH + z)] === T.FIELD) t++; const far = Math.hypot(i - 2.5, j - 1.2); return { own: false, acres: Math.round(t / 4), price: Math.round((t * 185 * (1.18 - far * .06)) / 500) * 500 }; });
}
export const homeBlock = HOME[1] * BLOCKS + HOME[0];

// ---- walls and going: what a machine or a person can cross, and how gladly
export function goCost(st, x, z) {
  const i = at(x, z), g = st.g[i]; if (st.deco[i]) return 0;
  switch (g) { case T.PAVED: return 1; case T.GRAVEL: return 1.12; case T.LANE: return 1.2; case T.GRASS: case T.YARD: return 3.2; case T.FIELD: return st.soil[i] === S.SOWN ? 9 : 5; default: return 0; }
}
export const isRoad = (st, x, z) => { if (!inside(x, z)) return true; const g = st.g[at(x, z)]; return g === T.PAVED || g === T.GRAVEL || g === T.LANE; };

// ---- A* over the tiles
const gs = new Float32Array(N * N), from = new Int32Array(N * N), seen = new Int32Array(N * N); let stamp = 0;
class Heap { constructor() { this.k = []; this.v = []; } push(k, v) { const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v); while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; } pop() { const K = this.k, V = this.v, r = V[0], k = K.pop(), v = V.pop(), n = K.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; } return r; } get n() { return this.k.length; } }
export function findPath(st, x0, z0, x1, z1, foot) {
  x0 = Math.max(0, Math.min(N - 1, x0)); z0 = Math.max(0, Math.min(N - 1, z0)); const goal = at(x1, z1), s = at(x0, z0); if (goal === s) return [[x0, z0]];
  stamp++; const H = new Heap(); gs[s] = 0; seen[s] = stamp; from[s] = -1; H.push(0, s); const done = new Set(); let near = s, nd = 1e9;
  while (H.n) {
    const c = H.pop(); if (done.has(c)) continue; done.add(c); const cx = c % N, cz = (c / N) | 0, hd = Math.abs(cx - x1) + Math.abs(cz - z1); if (hd < nd) { nd = hd; near = c; } if (c === goal) break;
    for (let dz = -1; dz < 2; dz++) for (let dx = -1; dx < 2; dx++) {
      if (!dx && !dz) continue; const x = cx + dx, z = cz + dz; if (!inside(x, z)) continue; const i = at(x, z); let k = i === goal ? 1.5 : goCost(st, x, z); if (!k) continue; if (foot) k = 1 + (k - 1) * .25;
      if (dx && dz && (!goCost(st, cx + dx, cz) || !goCost(st, cx, cz + dz))) continue;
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
export function route(st, x0, z0, x1, z1, foot) {
  const c = findPath(st, Math.floor(x0), Math.floor(z0), Math.floor(x1), Math.floor(z1), foot), k = []; for (let i = 1; i < c.length; i++) { const a = c[i - 1], b = c[i], n = c[i + 1]; if (n && n[0] - b[0] === b[0] - a[0] && n[1] - b[1] === b[1] - a[1] && i > 1) continue; k.push(b); }
  const mid = k.map(p => [p[0] + .5, p[1] + .5, isRoad(st, p[0], p[1])]); mid.pop(); const pts = [[x0, z0], ...mid, [x1, z1]], off = foot ? .34 : .2, out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]; if (!p[2] || !i || i === pts.length - 1) { out.push([p[0], p[1]]); continue; } const a = pts[i - 1], b = pts[i + 1], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, r1 = [-(p[1] - a[1]) / l1, (p[0] - a[0]) / l1], r2 = [-(b[1] - p[1]) / l2, (b[0] - p[0]) / l2], m = Math.max(.6, 1 + r1[0] * r2[0] + r1[1] * r2[1]);
    out.push([p[0] + off * (r1[0] + r2[0]) / m, p[1] + off * (r1[1] + r2[1]) / m]);
  }
  return roundOff(out, foot ? .4 : .75);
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
// Farms begun on the first map: lay the new roads and the bigger town over the land, and pay back what the town took.
export function remap(st) { const old = { g: st.g.slice(), deco: st.deco.slice() }, land = st.land, soil = st.soil, fid = st.fid, occ = st.occ, extra = st.extra; makeWorld(st); st.soil = soil; st.fid = fid; st.occ = occ; st.extra = extra; const fresh = st.land; let back = 0; land.forEach((l, i) => { if (l && !fresh[i]) { if (l.own) back += l.price; } else if (l && fresh[i]) { fresh[i].own = l.own; fresh[i].price = l.price; } }); for (let i = 0; i < N * N; i++) { const x = i % N, z = (i / N) | 0, b = blockOf(x, z), own = b >= 0 && fresh[b] && fresh[b].own, road = roadAt(x, z); if (own && !(road && !occ[i])) { st.g[i] = old.g[i]; st.deco[i] = old.deco[i]; } else if (fid[i]) { fid[i] = 0; soil[i] = 0; extra[i] = 0; } } return back; }
export { ELEVATORS, MARKET, DEALER };
