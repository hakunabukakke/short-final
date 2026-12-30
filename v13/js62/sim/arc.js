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
// The road that belongs to a curved terminal: an arc of its own, right against the pavement on the inside of the curve. o.ka: the tiles it counts as.
export const BOW = .72;
export const bowR = o => (radii(o.type, o.rot, .5)[0]) - BOW;
export function bowPoint(o, x, y, lo = .02, hi = .98) { const q = Math.max(lo, Math.min(hi, arcAt(o, x, y).q)), a = (o.rot + q) * Math.PI / 4, r = bowR(o); return [o.ax + Math.cos(a) * r, o.ay + Math.sin(a) * r, q, a]; }
export const hasBow = (st, o) => !!o.ka && isArc(o) && o.ka.every(t => st.ground[t] === 2);
// Is this point on the pavement round a curved building, m wide? Where it has its own road, all the way to that road and no further.
export function onCurb(o, x, y, m) { if (!o.ka) return insideArc(o, x, y, m); const r = Math.hypot(x - o.ax, y - o.ay); if (r < bowR(o)) return false; if (insideArc(o, x, y, m)) return true; const q = arcAt(o, x, y).q; return q > 0 && q < 1 && insideArc(o, x, y, .75) && r < bowR(o) + .6; }
