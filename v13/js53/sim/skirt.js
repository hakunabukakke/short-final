// Ways round parked airplanes. The routes of trucks go from tile to tile; near an airplane that is too coarse, so whatever leads through one is drawn again on a fine grid.
import { N, G, AIRCRAFT } from '../config.js';
import { idx, inMap, LEN } from './util.js';
import { compilePath, pointAt, corners } from './graph.js';

const H = .16, W = .085, P0 = [0, 0]; // grid, half the width of a truck
const still = a => a.x !== undefined && !(a.z > .1) && (a.phase === 'turnaround' || a.phase === 'pushback' && a.stage !== 1 && !(a.speed > .02));
// The airplanes standing within reach of a box, each with its middle, its way and how far it reaches.
export function standing(g, x0, y0, x1, y1) {
  const out = []; for (const a of g.state.aircraft) { if (!still(a)) continue; const A = AIRCRAFT[a.type], h = LEN(a.type) / 2, q = Math.max(h, A.span / 36) + .3; if (a.x < x0 - q || a.x > x1 + q || a.y < y0 - q || a.y > y1 + q) continue; const s = A.stand === 'S'; out.push({ x: a.x, y: a.y, c: Math.cos(a.hdg), s: Math.sin(a.hdg), h, b: s ? .05 : A.stand === 'L' ? .17 : .11, w: A.span / 36, small: s, q }); } return out;
}
// 2: inside the body, the tail or a light airplane's wing, 1: under the wing of a bigger one, 0: clear. m: room to leave.
export function touches(L, x, y, m = W + .02) {
  let u = 0; for (const o of L) { const dx = x - o.x, dy = y - o.y; if (Math.abs(dx) > o.q || Math.abs(dy) > o.q) continue; const f = dx * o.c + dy * o.s, r = Math.abs(dy * o.c - dx * o.s); if (f > o.h + m || f < -o.h - m) continue; if (r < o.b + m) return 2; if (f < -o.h + .13 * o.h * 2 && r < o.w * .36 + m) return 2; if (r > o.w + m) continue; if (o.small) { if (f > -.07 - m && f < .09 + m) return 2; } else if (f < o.h * .3 - r * .45 + m && f > -o.h * .12 - r * .45 - m) u = 1; } return u;
}
const hard = (g, x, y) => { const i = Math.floor(x), j = Math.floor(y); if (!inMap(i, j)) return 9e9; const t = idx(i, j), k = g.state.ground[t]; return k === G.BUILDING || k === G.WATER || k === G.RUNWAY || g._wall.has(t) ? 9e9 : k === G.TAXI ? 1.9 : k === G.GRASS || k === G.FIELD ? 3.5 : 1; };
// From a to b on the fine grid. Returns points without the first, or null.
function around(g, L, a, b) {
  const R = 2.6, x0 = Math.min(a[0], b[0]) - R, y0 = Math.min(a[1], b[1]) - R, w = Math.ceil((Math.max(a[0], b[0]) + R - x0) / H), h = Math.ceil((Math.max(a[1], b[1]) + R - y0) / H); if (w * h > 14000) return null;
  const D = new Float64Array(w * h).fill(9e9), F = new Int32Array(w * h).fill(-1), C = new Float32Array(w * h).fill(-1), at = p => [Math.min(w - 1, Math.max(0, Math.round((p[0] - x0) / H))), Math.min(h - 1, Math.max(0, Math.round((p[1] - y0) / H)))], [si, sj] = at(a), [ei, ej] = at(b), S = sj * w + si, E = ej * w + ei;
  const cost = (i, j) => { const k = j * w + i; if (C[k] >= 0) return C[k]; const x = x0 + i * H, y = y0 + j * H, q = k === E || k === S ? 0 : touches(L, x, y); return (C[k] = q === 2 ? 9e9 : hard(g, x, y) * (q ? 3 : 1)); };
  const Q = [[0, S]]; D[S] = 0; const push = (k, v) => { let i = Q.length; Q.push([k, v]); while (i) { const p = (i - 1) >> 1; if (Q[p][0] <= k) break; Q[i] = Q[p]; i = p; } Q[i] = [k, v]; }, pop = () => { const o = Q[0], z = Q.pop(); if (Q.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= Q.length) break; if (c + 1 < Q.length && Q[c + 1][0] < Q[c][0]) c++; if (Q[c][0] >= z[0]) break; Q[i] = Q[c]; i = c; } Q[i] = z; } return o; };
  while (Q.length) { const [k, v] = pop(); if (v === E) break; const i = v % w, j = (v / w) | 0; if (k > D[v] + Math.hypot(i - ei, j - ej) + 1e-6) continue; for (let e = -1; e <= 1; e++) for (let d = -1; d <= 1; d++) { if (!d && !e) continue; const x = i + d, y = j + e; if (x < 0 || y < 0 || x >= w || y >= h) continue; const c = cost(x, y); if (c > 1e8) continue; const n = D[v] + c * (d && e ? 1.4142 : 1), u = y * w + x; if (n < D[u] - 1e-9) { D[u] = n; F[u] = v; push(n + Math.hypot(x - ei, y - ej), u); } } }
  if (D[E] > 1e8) return null; const R0 = []; for (let k = E; k >= 0; k = F[k]) R0.push([x0 + (k % w) * H, y0 + ((k / w) | 0) * H]); R0.reverse(); R0[0] = a; R0[R0.length - 1] = b;
  // pull it straight wherever the straight way is as good
  const see = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(l / .07); let k = hard(g, p[0], p[1]); for (let i = 1; i < n; i++) { const x = p[0] + (q[0] - p[0]) * i / n, y = p[1] + (q[1] - p[1]) * i / n, z = hard(g, x, y); if (z > Math.max(k, hard(g, q[0], q[1])) || touches(L, x, y, W) === 2) return false; } return true; };
  const out = []; let i = 0; while (i < R0.length - 1) { let j = R0.length - 1; while (j > i + 1 && !see(R0[i], R0[j])) j--; out.push(R0[j]); i = j; } return out;
}
// The same way, led round every airplane that stands in it. pts: [x, y, radius].
export function skirt(g, pts) {
  let P = corners(pts); if (P.length < 2) return P;
  for (let pass = 0; pass < 6; pass++) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } const L = standing(g, x0, y0, x1, y1); if (!L.length) return P;
    const c = compilePath(g, P, null, false), n = Math.ceil(c.len / .06); let i0 = -1, i1 = -1; const at = i => { pointAt(c, Math.min(c.len, i * .06), P0); return touches(L, P0[0], P0[1], W - .01) === 2; };
    for (let i = 1; i < n; i++) { if (at(i)) { if (i0 < 0) i0 = i; i1 = i; } else if (i0 >= 0 && i - i1 > 9) break; } if (i0 < 0) return P;
    const free = (i, d) => { let k = i; for (let q = 0; q < 7 && k > 0 && k < n; q++) k += d; while (k > 0 && k < n && at(k)) k += d; return Math.min(n, Math.max(0, k)); }, ia = free(i0, -1), ib = free(i1, 1), A = [0, 0], B = [0, 0]; pointAt(c, Math.min(c.len, ia * .06), A); pointAt(c, Math.min(c.len, ib * .06), B);
    const mid = around(g, L, A.slice(), B.slice()); if (!mid) return P;
    const S = P.map(p => { let b = 9e9, s = 0; for (let i = 0; i <= n; i++) { pointAt(c, Math.min(c.len, i * .06), P0); const d = Math.hypot(P0[0] - p[0], P0[1] - p[1]); if (d < b - 1e-9) { b = d; s = i; } } return s; }); S[0] = 0; S[P.length - 1] = n;
    const Q = [...P.filter((p, i) => S[i] < ia || !i), ...(ia > 0 ? [[A[0], A[1], .2]] : []), ...mid.map(p => [p[0], p[1], .16]), ...P.filter((p, i) => S[i] > ib || i === P.length - 1 && ib < n)]; const R = corners(Q); if (R.length < 2) return P; P = R;
  } return P;
}
// Is an airplane standing in the next stretch of its way?
export function barred(g, c, s, far) { pointAt(c, s, P0); const x = P0[0], y = P0[1], L = standing(g, x - far, y - far, x + far, y + far); if (!L.length || touches(L, x, y, W - .02) === 2) return false; for (let k = .1; k < far && s + k < c.len; k += .08) { pointAt(c, s + k, P0); if (touches(L, P0[0], P0[1], W - .02) === 2) return true; } return false; }
// What is left of its way from here on, led round whoever has parked in it since.
export function detour(g, c, wp, s, x, y) {
  const out = [[x, y, .2]], n = Math.ceil(c.len / .06); wp.forEach((p, i) => { let b = 9e9, q = c.len; if (i < wp.length - 1) for (let k = 0; k <= n; k++) { const u = Math.min(c.len, k * .06); pointAt(c, u, P0); const d = Math.hypot(P0[0] - p[0], P0[1] - p[1]); if (d < b - 1e-9) { b = d; q = u; } } if (q > s + .15 || i === wp.length - 1) out.push(p); }); return skirt(g, out);
}
