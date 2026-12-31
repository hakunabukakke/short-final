// Snow on the taxiways, and the ploughs that clear it. Every piece of taxiway carries its own snow (state.tsnow, 0 to 200), until a plough has been over it.
// It never closes anything: everybody just taxies more slowly through it. The ploughs go from piece to piece, keep out of the way of the airplanes
// (vehicles.js has the manners), and cross a runway only when nobody is using it.
import { N, G, vTd } from '../config.js';
import { idx, clamp, LEN } from './util.js';
import { D8, beside } from './geom.js';
import { graphOf, corners } from './graph.js';
import { depots, driveTo, newV, door, tileC, okTile, sendHome } from './vehicles.js';
import { quietAcross } from './cross.js';

const NN = N * N, FULL = 200, LOW = 8, TODO = 26, LIMIT = 620;               // as good as clear, worth clearing, seconds after which they give up
const par = new Int32Array(NN), seen = new Int32Array(NN); let sn = 0;
export const snowOn = (g, t) => { const S = g.state.tsnow; return S ? S[t] / FULL : 0; };
export function taxiSnow(g) { const S = g.state.tsnow, L = graphOf(g).taxis; if (!S || !L.length) return 0; let n = 0; for (const t of L) n += S[t]; return n / L.length / FULL; }
export function snowFalls(g, d) { // d: how much came down, or melted, in the last ten minutes
  const st = g.state, S = st.tsnow, x = g.x; if (!S) return; const v = d * FULL + (x.tsc || 0), k = Math.trunc(v); x.tsc = +(v - k).toFixed(4); if (k) for (const t of graphOf(g).taxis) S[t] = clamp(S[t] + k, 0, FULL);
}
export const sweepCost = g => g._byKind.snow && g._byKind.snow.length ? 0 : 2500 + 25 * graphOf(g).taxis.length;
export function startSweep(g, hire) {
  const x = g.x, st = g.state; if (x.tw) return { ok: false, reason: 'The plows are already out on the taxiways' }; const L = graphOf(g).taxis; if (!L.some(t => st.tsnow[t] >= TODO)) return { ok: false, reason: 'There is no snow worth clearing' };
  let dl = depots(g, 'plough'); if (!dl.length && hire) dl = g._byKind.any || g._byKind.tower || []; if (!dl.length) return { ok: false, reason: 'There is nowhere for the plows to come from' };
  const d = dl[0], cx = d.x + d.w / 2, cy = d.y + d.h / 2, near = L.slice().sort((a, b) => Math.hypot(a % N + .5 - cx, (a / N | 0) + .5 - cy) - Math.hypot(b % N + .5 - cx, (b / N | 0) + .5 - cy)).slice(0, 40); let t0 = -1, r = null;
  for (const t of g.touching(d, -1)) if (okTile(g, t % N, (t / N) | 0, -1) >= 0) { t0 = t; break; } if (t0 < 0) return { ok: false, reason: 'The plows cannot get out' };
  for (const i of [0, 6, 14, 26]) { const t = near[i]; if (t === undefined) break; r = driveTo(g, t0, { id: -1, x: t % N, y: (t / N) | 0, w: 1, h: 1, rot: 0 }, -1); if (r) { if (r[r.length - 1] !== t) r.push(t); break; } } if (!r) return { ok: false, reason: 'The plows cannot reach the taxiways' };
  const n = clamp(Math.round(L.length / 75), 1, 4), ids = []; for (let i = 0; i < n; i++) { const a = tileC(r[0]), [sx, sy] = door(d, a), v = newV(g, 'plough', sx, sy, Math.atan2(a[1] - sy, a[0] - sx)); v.home = d.id; v.wp = corners([[sx, sy], ...r.map(tileC)].map(p => [p[0], p[1], .38])); v.state = 'sweep'; v.via = -1; v.delay = i * 1.6; v.busy = true; ids.push(v.id); }
  x.tw = { ids, t: 0, t0: r[r.length - 1] }; return { ok: true };
}
const busy$ = (g, t) => { const q = g._q.get(t); return !!q && q.length > 0; }, letGo = (g, id) => { const rw = g.state.objects[id]; if (rw && rw.user === -1 && !(g.x.plough && g.x.plough.rw === id)) { rw.user = rw.next || 0; rw.next = rw.trail && rw.trail.length ? rw.trail.shift() : 0; } };
// Nobody on it, or only somebody who is still well out on the approach: then there is time to get across.
const mayCross = (g, rw) => { if (rw.lu) return false; if (!rw.user) return !rw.next; const u = g._ac.get(rw.user); return !!u && u.phase === 'approach' && !u.emerg && !u.ga && Math.max(0, -3.2 - u.u) / (vTd(u.type) + 1.4) > 5; };
const roomAt = (g, t) => { const [x, y] = tileC(t); return !g.state.aircraft.some(a => a.visible && a.z < .3 && Math.hypot(a.x - x, a.y - y) < LEN(a.type) / 2 + (a.speed > .05 ? 2 : 1)); };
// The way from t to the nearest tile that ok() likes: along the taxiways, over a runway only when there is no other. Returns tiles, a crossing as { rw } in between.
function way(g, t, ok, over) {
  const gr = graphOf(g); sn++; let Q = [t], later = []; seen[t] = sn; par[t] = -1; const X = new Map();
  while (Q.length || later.length) { if (!Q.length) { if (!over) return null; const l = later; later = []; for (const [a, b, rw] of l) if (seen[b] !== sn) { seen[b] = sn; par[b] = a; X.set(b, rw); Q.push(b); } continue; }
    const P = []; for (const c of Q) { if (c !== t && ok(c)) { const o = []; for (let k = c; k >= 0; k = par[k]) { o.push(k); if (X.has(k)) o.push({ rw: X.get(k) }); } return o.reverse(); }
      const x = c % N, y = (c / N) | 0; for (let d = 0; d < 8; d++) { if (gr.links[c] >> d & 1) { const n = idx(x + D8[d][0], y + D8[d][1]); if (seen[n] !== sn) { seen[n] = sn; par[n] = c; P.push(n); } } else { const q = gr.cross.get(c * 8 + d); if (q && seen[q.to] !== sn) later.push([c, q.to, q.rw]); } } } Q = P; } return null;
}
const side = tiles => { const c = tiles.map(tileC); return c.length > 1 ? beside(c, .3) : c; };
export function sweepTick(g, dt) {
  const x = g.x, st = g.state, W = x.tw, S = st.tsnow; W.t += dt; const vs = W.ids.map(id => g._veh.get(id)).filter(v => v && v.state !== 'gone' && v.state !== 'back');
  for (const v of vs) { const t = okTile(g, v.x, v.y, -1); if (t >= 0 && st.ground[t] === G.TAXI && S[t] > LOW) S[t] = LOW; }
  let out = 0; for (const v of vs) {
    if (v.state !== 'ready') { out++; continue; } if (v.xr) { letGo(g, v.xr); v.xr = 0; } if ((v.hold$ = (v.hold$ || 0) - dt) > 0) { out++; continue; }
    const t = okTile(g, v.x, v.y, -1), at = t >= 0 && st.ground[t] === G.TAXI ? t : -1; if (at < 0) { v.via = t; sendHome(g, v.id); continue; }
    if (v.xw) { // at the edge of a runway
      const rw = st.objects[v.xw[0]], to = v.xw[1]; if (!rw || st.ground[to] !== G.TAXI) { v.xw = null; out++; continue; } if (mayCross(g, rw) && roomAt(g, to) && quietAcross(g, rw)) { if (rw.user) { if (rw.next) (rw.trail ||= []).unshift(rw.next); rw.next = rw.user; } rw.user = -1; v.xr = rw.id; v.xw = null; v.wp = corners([[v.x, v.y], tileC(to)].map(p => [p[0], p[1], .3])); v.s = 0; v.state = 'drive'; } else { v.hold$ = .5; v.xt = (v.xt || 0) + 1; if (v.xt > 60) { v.xt = 0; v.xw = null; v.skip = (v.skip || 0) + 1; } } out++; continue; }
    const others = new Set(vs.filter(o => o !== v).map(o => o.go)), done = W.t > LIMIT, want = c => S[c] >= TODO && !busy$(g, c) && !others.has(c); let r = done || v.skip && v.skip > 3 ? null : way(g, at, want, !(v.skip & 1)), last = false;
    if (!r) { if (!done && graphOf(g).taxis.some(c => S[c] >= TODO) && (v.rest = (v.rest || 0) + 1) < 24) { v.hold$ = 2; if (v.skip & 1 && v.rest % 4 === 0) v.skip++; out++; continue; } if (at === W.t0) { v.via = at; sendHome(g, v.id); continue; } r = way(g, at, c => c === W.t0, true); last = true; if (!r) { v.via = at; sendHome(g, v.id); continue; } } else v.rest = 0;
    const cut = r.findIndex(q => typeof q === 'object'); if (cut >= 0) { v.xw = [r[cut].rw, r[cut + 1]]; r = r.slice(0, cut); } else if (!last) { // and on from there, straight ahead where it can, as long as there is snow
      const gr = graphOf(g); for (let n = 0, a = r[r.length - 2] ?? -1, b = r[r.length - 1]; n < 16; n++) { const dx = a >= 0 ? b % N - a % N : 0, dy = a >= 0 ? (b / N | 0) - (a / N | 0) : 0; let best = -1, bc = -9; for (let d = 0; d < 8; d++) if (gr.links[b] >> d & 1) { const c = idx(b % N + D8[d][0], (b / N | 0) + D8[d][1]); if (r.includes(c) || !want(c)) continue; const k = D8[d][0] * dx + D8[d][1] * dy; if (k > bc) { bc = k; best = c; } } if (best < 0 || a >= 0 && bc < 0) break; r.push(best); a = b; b = best; } }
    v.go = r[r.length - 1]; if (r.length < 2) { if (!v.xw) v.hold$ = 1; out++; continue; } v.wp = corners([[v.x, v.y], ...side(r).slice(1)].map(p => [p[0], p[1], p[2] || .3])); v.s = 0; v.state = 'sweep'; v.busy = true; v.wait = 0; out++;
  }
  if (!out || W.t > LIMIT + 240) { for (const v of vs) { if (v.xr) letGo(g, v.xr); if (v.state !== 'gone' && v.state !== 'back') { v.via = okTile(g, v.x, v.y, -1); sendHome(g, v.id); } } x.tw = null; st.taxiSwept = st.time; g.emit({ type: 'ploughed', id: 0 }); g.log('good', 'The taxiways are plowed.'); }
}
