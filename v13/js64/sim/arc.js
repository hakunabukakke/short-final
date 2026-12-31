// Curved terminals and concourses: 45 degrees of a ring round the point ax, ay. rot says which eighth of the compass it fills (from rot * 45 degrees,
// clockwise from east on the map). One end of each lies square on the grid, the other at 45 degrees, and both are exactly as deep there as the
// straight and the angled building of the same kind. Radii in tiles at the square end, in half diagonals at the other (ARC in tools/bake/models_arc.py).
const N = 96, U = Math.SQRT1_2, TAU = Math.PI * 2;
export const ARC = { concourse_c: [5, 7, 7, 10], concourse_sc: [5, 7, 7, 10], concourse_lc: [5, 7, 7, 10], term_c: [5, 10, 7, 14], term_lc: [5, 12, 7, 17] };
export const isArc = o => !!o && o.ax !== undefined;
const radii = (type, rot, q) => { const [a, b, c, d] = ARC[type], t = rot & 1 ? 1 - q : q; return [a + (c * U - a) * t, b + (d * U - b) * t]; };
// q: how far round (0..1), f: how far out (0 the inside of the curve, 1 the outside)
export function arcPoint(o, q, f) { const [lo, hi] = radii(o.type, o.rot, q), r = lo + (hi - lo) * f, a = (o.rot + q) * Math.PI / 4; return [o.ax + Math.cos(a) * r, o.ay + Math.sin(a) * r]; }
export function arcAt(o, x, y) {
  const dx = x - o.ax, dy = y - o.ay; let a = Math.atan2(dy, dx) / (Math.PI / 4) - o.rot; a -= 8 * Math.round((a - .5) / 8); const [lo, hi] = radii(o.type, o.rot, Math.max(0, Math.min(1, a)));
  return { q: a, f: (Math.hypot(dx, dy) - lo) / (hi - lo), d: hi - lo };
}
export const insideArc = (o, x, y, e = 0) => { const p = arcAt(o, x, y), r = Math.hypot(x - o.ax, y - o.ay) * Math.PI / 4 || 1; return p.q > -e / r && p.q < 1 + e / r && p.f > -e / p.d && p.f < 1 + e / p.d; };
// The tiles it stands on, once for each kind and way round: own, those whose middle it covers; q, [x, y, quarters] of all it touches, as quartersD has them.
const SHAPES = new Map();
export function arcShape(type, rot) {
  const k = type + rot; let S = SHAPES.get(k); if (S) return S; const o = { type, rot, ax: 0, ay: 0 }, R = Math.ceil(Math.max(ARC[type][1], ARC[type][3] * U)) + 1; S = { own: [], q: [], x0: 99, y0: 99, x1: -99, y1: -99 };
  for (let y = -R; y < R; y++) for (let x = -R; x < R; x++) {
    const own = insideArc(o, x + .5, y + .5 + 1e-4), n = [0, 0, 0, 0], h = [0, 0, 0, 0]; let m = 0;
    for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) { const u = (i + .5) / 12, v = (j + .5) / 12, k = (u + v > 1 ? 1 : 0) + (v > u ? 2 : 0); if (u + v === 1 || u === v) continue; n[k]++; if (insideArc(o, x + u, y + v)) h[k]++; }
    for (let k = 0; k < 4; k++) if (h[k] > n[k] * .3) m |= 1 << k; if (own) S.own.push([x, y]); if (own || m) S.q.push([x, y, own && !m ? 15 : m]); if (own) { S.x0 = Math.min(S.x0, x); S.y0 = Math.min(S.y0, y); S.x1 = Math.max(S.x1, x); S.y1 = Math.max(S.y1, y); }
  }
  SHAPES.set(k, S); return S;
}
export const arcBox = (type, rot, ax, ay) => { const S = arcShape(type, rot); return { type, rot, ax, ay, x: ax + S.x0, y: ay + S.y0, w: S.x1 - S.x0 + 1, h: S.y1 - S.y0 + 1 }; };
export const arcTiles = o => arcShape(o.type, o.rot).own.map(([x, y]) => [x + o.ax, y + o.ay]);
export const arcQuarters = o => arcShape(o.type, o.rot).q.map(([x, y, m]) => [x + o.ax, y + o.ay, m]);
// tiles along the outside of its walls; front: only those on the inside of the curve, where the kerb of a terminal is
const ROUND = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
export function arcRing(o, front) {
  const S = arcShape(o.type, o.rot), own = new Set(S.own.map(([x, y]) => x * 999 + y)), out = new Map(); for (const [x, y] of S.q) for (const [i, j] of front ? ROUND : ROUND.slice(0, 5)) { const a = x + i, b = y + j; if (own.has(a * 999 + b) || out.has(a * 999 + b)) continue; if (front) { const p = arcAt(o, a + o.ax + .5, b + o.ay + .5); if (p.f > .1 || p.q < -.18 || p.q > 1.18) continue; } out.set(a * 999 + b, [a + o.ax, b + o.ay]); }
  return [...out.values()];
}
export function arcOutline(o, n = 10) { const out = []; for (let i = 0; i <= n; i++) out.push(arcPoint(o, i / n, 1)); for (let i = n; i >= 0; i--) out.push(arcPoint(o, i / n, 0)); return out; }
export const arcMiddle = o => arcPoint(o, .5, .5);
// both ends, as pieces of wall: [from, to, the way it faces]
export const arcEnds = o => [0, 1].map(q => { const a = (o.rot + q) * Math.PI / 4, s = q ? 1 : -1; return [arcPoint(o, q, 0), arcPoint(o, q, 1), [-Math.sin(a) * s, Math.cos(a) * s]]; });
export const norm = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
// the arc from p, heading t, to m
export function arcTo(p, t, m) {
  const x = m[0] - p[0], y = m[1] - p[1], l = Math.hypot(x, y), c = -t[1] * x + t[0] * y; if (l < 1e-6) return null; if (Math.abs(c) < l * .012) return { seg: [p[0], p[1], m[0], m[1]], R: 99, th: x * t[0] + y * t[1] < 0 ? 9 : 0, len: l };
  const s = l * l / (2 * c), cx = p[0] - t[1] * s, cy = p[1] + t[0] * s, a = Math.atan2(p[1] - cy, p[0] - cx); let d = Math.atan2(m[1] - cy, m[0] - cx) - a; if (s > 0) while (d < 0) d += TAU; else while (d > 0) d -= TAU; return { arc: [cx, cy, Math.abs(s), a, d], R: Math.abs(s), th: Math.abs(d), len: Math.abs(s * d) };
}
export function sweep(P, T, E, D) {
  if (!D) { const a = arcTo(P, T, E); return a ? [a] : null; } const vx = E[0] - P[0], vy = E[1] - P[1], tx = T[0] + D[0], ty = T[1] + D[1], vt = vx * tx + vy * ty, vv = vx * vx + vy * vy, k = 2 * (1 - T[0] * D[0] - T[1] * D[1]); let d;
  if (k < 1e-4) { if (vt < 1e-4) return null; d = vv / (2 * vt); } else d = (-vt + Math.sqrt(vt * vt + k * vv)) / k; if (!(d > .02) || d > 30) return null;
  const m = [(P[0] + E[0] + d * (T[0] - D[0])) / 2, (P[1] + E[1] + d * (T[1] - D[1])) / 2], a = arcTo(P, T, m), b = arcTo(E, [-D[0], -D[1]], m); return a && b ? [a, b] : null;
}
// The road that belongs to a curved terminal, right against the pavement on the inside of the curve. It starts and ends just where the road of a straight one
// next door runs, half a tile off the front (at 45 degrees half a diagonal more), and in its direction: two arcs that touch. o.ka: the tiles it counts as.
const BOWS = new Map();
export function bowArcs(o) {
  const k = o.type + o.rot; let B = BOWS.get(k); if (B) return B; const [a, , c] = ARC[o.type], end = q => { const b = (o.rot + q) * Math.PI / 4, r = (o.rot + q) & 1 ? (c - 1) * U : a - .5; return [[Math.cos(b) * r, Math.sin(b) * r], [-Math.sin(b), Math.cos(b)]]; }, [P, T] = end(0), [E, D] = end(1);
  B = sweep(P, T, E, D).map(s => s.arc); const m = Math.atan2(B[0][1] + Math.sin(B[0][3] + B[0][4]) * B[0][2], B[0][0] + Math.cos(B[0][3] + B[0][4]) * B[0][2]); let q = m / (Math.PI / 4) - o.rot; q -= 8 * Math.round((q - .5) / 8); B.mid = q; BOWS.set(k, B); return B;
}
// how far from the middle it runs, q of the way round; and the point there, with the way out from its own arc
export function bowR(o, q) { q = Math.max(0, Math.min(1, q)); const B = bowArcs(o), [cx, cy, R] = B[q < B.mid ? 0 : 1], a = (o.rot + q) * Math.PI / 4, k = Math.cos(a) * cx + Math.sin(a) * cy; return k + Math.sqrt(R * R - cx * cx - cy * cy + k * k); }
export function bowTip(o, q) { const B = bowArcs(o), [cx, cy] = B[q < B.mid ? 0 : 1], a = (o.rot + q) * Math.PI / 4, r = bowR(o, q), x = Math.cos(a) * r, y = Math.sin(a) * r; return [o.ax + x, o.ay + y, Math.atan2(y - cy, x - cx)]; }
export function bowPoint(o, x, y, lo = .02, hi = .98) { const q = Math.max(lo, Math.min(hi, arcAt(o, x, y).q)), p = bowTip(o, q); return [p[0], p[1], q, p[2]]; }
// the piece of it from q to p, as arcs [cx, cy, R, middle, half the span]
export function bowRuns(o, q, p) { const B = bowArcs(o), out = []; [[q, Math.min(p, B.mid)], [Math.max(q, B.mid), p]].forEach(([a, b], i) => { if (b - a < 1e-3) return; const [cx, cy, R] = B[i], g = v => { const n = (o.rot + v) * Math.PI / 4, r = bowR(o, v - (i ? -1e-9 : 1e-9)); return Math.atan2(Math.sin(n) * r - cy, Math.cos(n) * r - cx); }, s = g(a); let d = g(b) - s; if (d < 0) d += TAU; out.push([o.ax + cx, o.ay + cy, R, s + d / 2, d / 2]); }); return out; }
export const hasBow = (st, o) => !!o.ka && isArc(o) && o.ka.every(t => st.ground[t] === 2);
// Is this point on the pavement round a curved building, m wide? Where it has its own road, all the way to that road and no further.
export function onCurb(o, x, y, m) { if (!o.ka) return insideArc(o, x, y, m); const r = Math.hypot(x - o.ax, y - o.ay); const q = arcAt(o, x, y).q, b = bowR(o, q); if (r < b) return false; if (insideArc(o, x, y, m)) return true; return q > 0 && q < 1 && insideArc(o, x, y, .75) && r < b + .6; }
