// Where a road joins the one of a curved terminal it leaves in a smooth sweep: two arcs that touch, from the curve (or straight off its end) into the
// heading of the road. ramps: [{ o, arcs, line, pts }], arcs as [cx, cy, R, from, span] or [x, y, x2, y2]; trim: how much of each curve is left, id -> [from, to];
// at: tile -> the point on the sweep that stands for it.
import { G } from '../config.js';
import { bowR, bowPoint, arcAt, insideArc } from './arc.js';
const N = 96, D8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]], TAU = Math.PI * 2, norm = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
// the arc from p, heading t, to m
function arcTo(p, t, m) {
  const x = m[0] - p[0], y = m[1] - p[1], l = Math.hypot(x, y), c = -t[1] * x + t[0] * y; if (l < 1e-6) return null; if (Math.abs(c) < l * .012) return { seg: [p[0], p[1], m[0], m[1]], R: 99, th: x * t[0] + y * t[1] < 0 ? 9 : 0, len: l };
  const s = l * l / (2 * c), cx = p[0] - t[1] * s, cy = p[1] + t[0] * s, a = Math.atan2(p[1] - cy, p[0] - cx); let d = Math.atan2(m[1] - cy, m[0] - cx) - a; if (s > 0) while (d < 0) d += TAU; else while (d > 0) d -= TAU; return { arc: [cx, cy, Math.abs(s), a, d], R: Math.abs(s), th: Math.abs(d), len: Math.abs(s * d) };
}
export function sweep(P, T, E, D) {
  if (!D) { const a = arcTo(P, T, E); return a ? [a] : null; } const vx = E[0] - P[0], vy = E[1] - P[1], tx = T[0] + D[0], ty = T[1] + D[1], vt = vx * tx + vy * ty, vv = vx * vx + vy * vy, k = 2 * (1 - T[0] * D[0] - T[1] * D[1]); let d;
  if (k < 1e-4) { if (vt < 1e-4) return null; d = vv / (2 * vt); } else d = (-vt + Math.sqrt(vt * vt + k * vv)) / k; if (!(d > .02) || d > 30) return null;
  const m = [(P[0] + E[0] + d * (T[0] - D[0])) / 2, (P[1] + E[1] + d * (T[1] - D[1])) / 2], a = arcTo(P, T, m), b = arcTo(E, [-D[0], -D[1]], m); return a && b ? [a, b] : null;
}
const along = (S, n = 8) => { const out = []; S.forEach((s, k) => { const l = []; for (let i = 0; i <= n; i++) { const q = i / n; if (s.seg) l.push([s.seg[0] + (s.seg[2] - s.seg[0]) * q, s.seg[1] + (s.seg[3] - s.seg[1]) * q]); else { const [cx, cy, R, a, d] = s.arc; l.push([cx + Math.cos(a + d * q) * R, cy + Math.sin(a + d * q) * R]); } } out.push(...(k ? l.reverse() : l)); }); return out; };
export function rampsOf(ground, links, bow, bows) {
  const out = [], trim = new Map(), at = new Map(), skip = new Set(), done = new Set(); if (!bows.length) return { ramps: out, trim, at, skip };
  const step = (t, d) => t + D8[d][0] + D8[d][1] * N, arms = t => { const l = []; for (let d = 0; d < 8; d++) if (links[t] >> d & 1 ? !bow.has(step(t, d)) : !(d & 1) && ground[step(t, d)] === G.HIGHWAY) l.push(d); return l; }, mid = t => [t % N + .5, Math.floor(t / N) + .5];
  const tip = (o, q) => { const b = (o.rot + q) * Math.PI / 4, r = bowR(o); return [o.ax + Math.cos(b) * r, o.ay + Math.sin(b) * r, b]; };
  for (const o of bows) for (const t of o.ka) for (let d = 0; d < 8; d++) if (links[t] >> d & 1) {
    const A = step(t, d); if (bow.has(A) || done.has(A + '|' + o.id)) continue; done.add(A + '|' + o.id); const c = mid(A), L = arms(A), aim = [];
    if (L.length === 1) { let B = A, sk = [A]; const h = L[0], u = norm(...D8[h]); for (let i = 0; i < 3; i++) { const e = mid(B); aim.push({ E: [e[0] + D8[h][0] / 2, e[1] + D8[h][1] / 2], D: u, sk: sk.slice(), pen: i * .25 }); B = step(B, h); if (bow.has(B) || ground[B] !== G.ROAD || at.has(B)) break; const M_ = arms(B); if (M_.length !== 2 || !M_.includes(h) || !M_.includes(h + 4 & 7) || Array.from({ length: 8 }, (_, k) => links[B] >> k & 1 && bow.has(step(B, k))).some(Boolean)) { if (M_.length === 1) aim.push({ E: mid(B), D: u, sk: sk.concat(B), pen: i * .25 }); break; } sk = sk.concat(B); } }
    else aim.push({ E: c, D: null, sk: L.length ? [] : [A], pen: 0 });
    const from = []; for (const q of [0, 1]) { const p = tip(o, q), s = q ? 1 : -1; if (bows.some(b => b !== o && [0, 1].some(k => { const e = tip(b, k); return Math.hypot(e[0] - p[0], e[1] - p[1]) < .6; }))) continue; for (let k = 0; k <= .32; k += .04) { const [x, y, b] = tip(o, q ? 1 - k : k); from.push({ P: [x, y], T: [-Math.sin(b) * s, Math.cos(b) * s], end: q, k }); } }
    for (let q = .06; q < .95; q += .04) { const [x, y, b] = tip(o, q); from.push({ P: [x, y], T: [-Math.cos(b), -Math.sin(b)], q }); }
    let best = null; for (const a of aim) { const qe = arcAt(o, ...a.E).q; for (const f of from) {
      if (f.q !== undefined && Math.abs(f.q - qe) > .45) continue; const S = sweep(f.P, f.T, a.E, a.D); if (!S) continue; const R = Math.min(...S.map(s => s.R)), th = S.reduce((n, s) => n + s.th, 0), len = S.reduce((n, s) => n + s.len, 0); if (S.some(s => s.th > 2.6) || th > 3.4) continue;
      const cost = th + (R < .75 ? (.75 - R) * 7 : 0) + len * .3 + a.pen + (f.q === undefined ? f.k * 5 : 1.1); if (best && cost >= best.cost) continue; const pts = along(S); if (pts.some(p => insideArc(o, p[0], p[1], .42) || (g => g.q > 0 && g.q < 1 && Math.hypot(p[0] - o.ax, p[1] - o.ay) > bowR(o) + .06)(arcAt(o, p[0], p[1])))) continue; best = { cost, S, pts, f, a };
    } }
    if (!best) { const p = bowPoint(o, ...c, 0, 1), a = arcTo(p, norm(c[0] - p[0], c[1] - p[1]), c); if (!a) continue; best = { S: [a], pts: along([a]), f: { q: .5 }, a: { sk: [] } }; }
    if (best.f.q === undefined) { const w = trim.get(o.id) || [.32, .68, 0, 0]; if (best.f.end) { w[1] = Math.max(w[1], 1 - best.f.k); w[3] = 1; } else { w[0] = Math.min(w[0], best.f.k); w[2] = 1; } trim.set(o.id, w); }
    for (const s of best.a.sk) { skip.add(s); const m = mid(s); at.set(s, best.pts.reduce((a, b) => Math.hypot(b[0] - m[0], b[1] - m[1]) < Math.hypot(a[0] - m[0], a[1] - m[1]) ? b : a)); }
    out.push({ o, S: best.S, pts: best.pts, side: best.f.q !== undefined });
  }
  for (const w of trim.values()) { if (!w[2]) w[0] = 0; if (!w[3]) w[1] = 1; } return { ramps: out, trim, at, skip };
}
