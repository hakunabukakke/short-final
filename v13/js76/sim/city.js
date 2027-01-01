// The city's ploughs: they come in along the highway by themselves when the roads are white, do the highway, the town and every road to the airport, and leave.
// They cost nothing. Roads carry their own snow in state.tsnow, like the taxiways do (sweep.js).
import { N, G } from '../config.js';
import { HWY_Y } from './worldgen.js';
import { idx } from './util.js';
import { D8 } from './geom.js';
import { graphOf, corners } from './graph.js';
import { newV, roadTrees, roadPts, isRoad } from './vehicles.js';

const NN = N * N, LOW = 8, TODO = 26, START = 40, REST = 40, LIMIT = 420;    // as good as clear, worth clearing, when they set out, minutes between two rounds, seconds at most
const par = new Int32Array(NN), seen = new Int32Array(NN); let sn = 0;
export function roadsOf(g) { // every piece of road, and which of them can be reached from the highway
  const rt = roadTrees(g); if (rt.all) return rt; const gr = g.state.ground; rt.all = []; rt.on = []; for (let t = 0; t < NN; t++) if (isRoad(gr[t])) { rt.all.push(t); if (rt.W[t] !== -2 || rt.E[t] !== -2) rt.on.push(t); } return rt;
}
const nexts = (g, t) => { const gr = g.state.ground, RL = graphOf(g).roads, o = [], x = t % N, y = (t / N) | 0; for (let d = 0; d < 8; d++) { const a = x + D8[d][0], b = y + D8[d][1]; if (a < 0 || b < 0 || a >= N || b >= N) continue; const n = idx(a, b); if (!isRoad(gr[n])) continue; if (gr[t] === G.ROAD && gr[n] === G.ROAD ? !(RL[t] >> d & 1) : d & 1) continue; o.push([n, d]); } return o; };
// From t to the nearest piece that ok() likes, rather on ahead than round.
function way(g, t, hdg, ok) {
  sn++; seen[t] = sn; par[t] = -1; let Q = [t]; while (Q.length) { const P = []; for (const c of Q) { if (c !== t && ok(c)) { const o = []; for (let k = c; k >= 0; k = par[k]) o.push(k); return o.reverse(); } const L = nexts(g, c); if (c === t) L.sort((a, b) => Math.cos(b[1] * Math.PI / 4 - hdg) - Math.cos(a[1] * Math.PI / 4 - hdg)); for (const [n] of L) if (seen[n] !== sn) { seen[n] = sn; par[n] = c; P.push(n); } } Q = P; } return null;
}
function send(g, n) {
  const x = g.x, ids = []; x.cityN = (x.cityN || 0) + 1; for (let i = 0; i < n; i++) { const east = (x.cityN + i) % 2, t = idx(east ? N - 1 : 0, HWY_Y), h = east ? Math.PI : 0, p = roadPts(g, [t, t + (east ? -1 : 1)])[0], v = newV(g, 'plough', p[0], p[1], h, 0); v.land = true; v.city = 1; v.busy = true; v.at$ = t; v.cr = []; v.delay = (i >> 1) * 5; v.wp = corners([[p[0], p[1], .2], [p[0] + Math.cos(h) * .3, p[1], .2]]); ids.push(v.id); }
  x.city = { ids, t: 0 };
}
export function cityNext(g, v) { // it has come to the end of its piece: where next
  const S = g.state.tsnow, x = g.x, C = x.city; for (const t of v.cr || []) if (S[t] > LOW) S[t] = LOW; const t = v.at$; if (v.bye || !C || !isRoad(g.state.ground[t])) { v.state = 'gone'; return; }
  const gone = new Set(); for (const id of C.ids) { const o = g._veh.get(id); if (o && o !== v && o.cr) for (const q of o.cr) gone.add(q); } const want = q => S[q] >= TODO && !gone.has(q); let r = C.t > LIMIT ? null : way(g, t, v.hdg, want);
  if (r) for (let n = 0, a = r[r.length - 2], b = r[r.length - 1]; n < 14; n++) { const dx = b % N - a % N, dy = (b / N | 0) - (a / N | 0); let best = -1, bc = 0; for (const [c, d] of nexts(g, b)) { if (r.includes(c) || !want(c)) continue; const k = (D8[d][0] * dx + D8[d][1] * dy) / Math.hypot(D8[d][0], D8[d][1]); if (k > bc) { bc = k; best = c; } } if (best < 0) break; r.push(best); a = b; b = best; }
  else { v.bye = 1; r = way(g, t, v.hdg, q => q === idx(0, HWY_Y) || q === idx(N - 1, HWY_Y)); if (!r) { v.state = 'gone'; return; } }
  const P = roadPts(g, r), c = Math.cos(v.hdg), s = Math.sin(v.hdg), q = P[1] || P[0], back = (q[0] - v.x) * c + (q[1] - v.y) * s < -.1; // the other way: it turns round across the road
  v.wp = corners([[v.x, v.y, .2], ...(back ? [[v.x + c * .22, v.y + s * .22, .2], [v.x + c * .22 + s * .4, v.y + s * .22 - c * .4, .2]] : []), ...P.slice(1)]); v.at$ = r[r.length - 1]; v.cr = r; v.s = 0; v.state = 'go'; v.wait = 0;
}
export function cityTick(g, d) {
  const x = g.x, st = g.state, S = st.tsnow; if (!S) return;
  if (!x.city) { if ((x.cityW = (x.cityW || 0) - d) > 0) return; x.cityW = 3; if (st.time < (x.cityT || 0)) return; const L = roadsOf(g).on; if (!L.length) return; let n = 0; for (const t of L) n += S[t]; if (n / L.length >= START) send(g, Math.max(1, Math.min(4, Math.round(L.length / 75)))); return; }
  const C = x.city; C.t += d; let out = 0; for (const id of C.ids) { const v = g._veh.get(id); if (!v || v.state === 'gone') continue; out++; if (v.delay > 0) continue; const bx = v.x + Math.cos(v.hdg) * .3, by = v.y + Math.sin(v.hdg) * .3, t = idx(Math.max(0, Math.min(N - 1, Math.floor(bx))), Math.max(0, Math.min(N - 1, Math.floor(by)))); if (S[t] > LOW && isRoad(st.ground[t])) S[t] = LOW; }
  if (!out) { if (C.t <= LIMIT + 60) for (const t of roadsOf(g).all) if (S[t] > LOW && !roadsOf(g).on.includes(t)) S[t] = LOW; x.city = null; x.cityT = st.time + REST; }
}
