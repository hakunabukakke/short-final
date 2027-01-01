// Snow on the taxiways and ramps, and the ploughs that clear it. Every piece carries its own snow (state.tsnow, 0 to 200), until a plough has been over it.
// Up to half cover everybody just taxies more slowly; from there on it is shut, like a runway: nobody sets off or lands who would have to go through it. The ploughs go from piece to piece, keep out of the way of the airplanes
// (vehicles.js has the manners), and cross a runway only when nobody is using it.
import { N, G, vTd } from '../config.js';
import { idx, clamp, LEN } from './util.js';
import { D8, beside, frameOf, tilesOf } from './geom.js';
import { graphOf, corners, standEntry } from './graph.js';
import { depots, driveTo, newV, door, tileC, okTile, sendHome } from './vehicles.js';
import { quietAcross } from './cross.js';
import { roadsOf } from './city.js';

const NN = N * N, FULL = 200, LOW = 8, TODO = 26, LIMIT = 620;               // as good as clear, worth clearing, seconds after which they give up
const par = new Int32Array(NN), seen = new Int32Array(NN); let sn = 0;
export const SHUT = FULL / 2;                                                // half cover: closed
export const wayShut = (g, l) => { const S = g.state.tsnow, gr = g.state.ground; return !!S && l.some(c => S[c.t] >= SHUT && gr[c.t] === G.TAXI); };
export const snowOn = (g, t) => { const S = g.state.tsnow; return S ? S[t] / FULL : 0; };
export function taxiSnow(g) { const S = g.state.tsnow, L = graphOf(g).taxis; if (!S || !L.length) return 0; let n = 0; for (const t of L) n += S[t]; return n / L.length / FULL; }
// Everything airplanes park on: every tile, and the stands that are big enough for a plough to drive onto, with the taxiway tile behind each.
function ramps(g) {
  if (g._ramps && g._ramps.rev === g.state.mapRev) return g._ramps; const st = g.state, tiles = [], stands = [], all = []; for (let t = 0; t < NN; t++) if (st.ground[t] === G.STAND || st.ground[t] === G.APRON) tiles.push(t);
  for (const id in st.objects) { const o = st.objects[id]; if (!o.size) continue; const own = tilesOf(o).map(([x, y]) => idx(x, y)).filter(t => st.ground[t] === G.STAND), in_ = /^(base|ph)_/.test(o.type), e = in_ || o.par || o.w < 2 || o.h < 2 ? -1 : standEntry(o); all.push({ id: o.id, own, in_ }); if (own.length && e >= 0 && st.ground[e] === G.TAXI) stands.push({ id: o.id, e, own }); } return g._ramps = { rev: st.mapRev, tiles, stands, all, by: new Map(all.map(s => [s.id, s])) };
}
export const rampSnow = g => { const L = ramps(g).tiles; let n = 0; for (const t of L) n += g.state.tsnow[t]; return L.length ? n / L.length / FULL : 0; };
export function rampShut(g, id) { const r = ramps(g).by.get(id); if (!r || r.in_ || !r.own.length) return false; let n = 0; for (const t of r.own) n += g.state.tsnow[t]; return n >= SHUT * r.own.length; }
export function taxiShut(g) { const S = g.state.tsnow, L = graphOf(g).taxis; if (!S || !L.length) return false; let n = 0; for (const t of L) if (S[t] >= SHUT) n++; return n > L.length * .12; }
export function firstSnow(g) { const st = g.state, v = Math.min(FULL, Math.round((st.weather && st.weather.snowDepth || 0) * FULL)); for (const t of ramps(g).tiles) st.tsnow[t] = v; } // a save from before ramps had their own
export function snowFalls(g, d) { // d: how much came down, or melted, in the last ten minutes
  const st = g.state, S = st.tsnow, x = g.x; if (!S) return; const v = d * FULL + (x.tsc || 0), k = Math.trunc(v); x.tsc = +(v - k).toFixed(4); const A = [graphOf(g).taxis, ramps(g).tiles, roadsOf(g).all]; if (k) for (const L of A) for (const t of L) S[t] = clamp(S[t] + k, 0, FULL);
  sn++; for (const L of A) for (const t of L) seen[t] = sn; for (let t = 0; t < NN; t++) if (S[t] && seen[t] !== sn) S[t] = 0; // nothing stays behind where the pavement has gone
}
export const sweepCost = g => g._byKind.snow && g._byKind.snow.length ? 0 : 2500 + 25 * graphOf(g).taxis.length;
export function startSweep(g, hire) {
  const x = g.x, st = g.state; if (x.tw) return { ok: false, reason: 'The plows are already out on the taxiways' }; const L = graphOf(g).taxis; if (!L.length || ![...L, ...ramps(g).tiles].some(t => st.tsnow[t] >= TODO)) return { ok: false, reason: 'There is no snow worth clearing' };
  let dl = depots(g, 'plough'); if (!dl.length && hire) dl = g._byKind.any || g._byKind.tower || []; const byHand = () => { if (!hire) return { ok: false, reason: 'The plows cannot reach the taxiways' }; x.tw = { ids: [], t: 0, t0: -1 }; return { ok: true }; }; // no way in for a truck: then with shovels
  if (!dl.length) return byHand();
  const d = dl[0], cx = d.x + d.w / 2, cy = d.y + d.h / 2, near = L.slice().sort((a, b) => Math.hypot(a % N + .5 - cx, (a / N | 0) + .5 - cy) - Math.hypot(b % N + .5 - cx, (b / N | 0) + .5 - cy)).slice(0, 40); let t0 = -1, r = null;
  for (const t of g.touching(d, -1)) if (okTile(g, t % N, (t / N) | 0, -1) >= 0) { t0 = t; break; } if (t0 < 0) return byHand();
  for (const i of [0, 6, 14, 26]) { const t = near[i]; if (t === undefined) break; r = driveTo(g, t0, { id: -1, x: t % N, y: (t / N) | 0, w: 1, h: 1, rot: 0 }, -1); if (r) { if (r[r.length - 1] !== t) r.push(t); break; } } if (!r) return byHand();
  const n = clamp(Math.round((L.length + ramps(g).stands.length * 6) / 75), 1, 4), ids = []; for (let i = 0; i < n; i++) { const a = tileC(r[0]), [sx, sy] = door(d, a), v = newV(g, 'plough', sx, sy, Math.atan2(a[1] - sy, a[0] - sx)); v.home = d.id; v.wp = corners([[sx, sy], ...r.map(tileC)].map(p => [p[0], p[1], .38])); v.state = 'sweep'; v.via = -1; v.delay = i * 1.6; v.busy = true; ids.push(v.id); }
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
// Onto a stand beside its middle line, round before the far end, and out again on the other side.
function loop(g, s) { const f = frameOf(g.state.objects[s.id]), [ex, ey] = tileC(s.e), h = f.n / 2, l = f.w > 4 ? 1.35 : f.w > 2.4 ? .62 : .36, P = (a, b) => [f.cx + f.ux * a - f.uy * b, f.cy + f.uy * a + f.ux * b, l > .5 ? .5 : .3], d = h - (f.n > 2.4 ? .85 : .6); return [[ex, ey, .4], P(-h + .1, l), P(d, l), P(d, -l), P(-h + .1, -l), [ex, ey]]; }
const taken = (g, id) => g.state.aircraft.some(a => a.stand === id), parked = (g, x, y) => g.state.aircraft.some(a => a.visible && a.z < .3 && Math.hypot(a.x - x, a.y - y) < LEN(a.type) * .36 + .3);
function blade(g, v, r) { // what a plough clears of the ramps as it goes by
  const S = g.state.tsnow, gr = g.state.ground, bx = v.x + Math.cos(v.hdg) * .3, by = v.y + Math.sin(v.hdg) * .3; for (let y = Math.max(0, Math.floor(by - r)); y <= Math.min(N - 1, by + r); y++) for (let x = Math.max(0, Math.floor(bx - r)); x <= Math.min(N - 1, bx + r); x++) { const t = idx(x, y); if (S[t] > LOW && (gr[t] === G.STAND || gr[t] === G.APRON) && Math.hypot(x + .5 - bx, y + .5 - by) < r && !parked(g, x + .5, y + .5)) S[t] = LOW; }
}
const side = tiles => { const c = tiles.map(tileC); return c.length > 1 ? beside(c, .3) : c; };
export function sweepTick(g, dt) {
  const x = g.x, st = g.state, W = x.tw, S = st.tsnow; W.t += dt; const vs = W.ids.map(id => g._veh.get(id)).filter(v => v && v.state !== 'gone' && v.state !== 'back');
  for (const v of vs) { const t = okTile(g, v.x, v.y, -1); if (t >= 0 && st.ground[t] === G.TAXI && S[t] > LOW) S[t] = LOW; if (v.sp > .1) blade(g, v, 1.15); }
  if ((W.sh = (W.sh || 0) - dt) <= 0) { W.sh = .5; for (const s of ramps(g).all) if (s.in_ || taken(g, s.id)) for (const t of s.own) if (S[t] > LOW) S[t] = Math.max(LOW, S[t] - 9); } // around a parked airplane it is done by hand
  let out = 0; for (const v of vs) {
    if (v.state !== 'ready') { out++; continue; } if (v.xr) { letGo(g, v.xr); v.xr = 0; } if (v.rj) { const s = ramps(g).stands.find(s => s.id === v.rj); if (s && !taken(g, s.id)) for (const q of s.own) if (S[q] > LOW) S[q] = LOW; v.rj = 0; } if ((v.hold$ = (v.hold$ || 0) - dt) > 0) { out++; continue; }
    const t = okTile(g, v.x, v.y, -1), at = t >= 0 && st.ground[t] === G.TAXI ? t : -1; if (at < 0) { v.via = t; sendHome(g, v.id); continue; }
    if (v.xw) { // at the edge of a runway
      const rw = st.objects[v.xw[0]], to = v.xw[1]; if (!rw || st.ground[to] !== G.TAXI) { v.xw = null; out++; continue; } if (mayCross(g, rw) && roomAt(g, to) && quietAcross(g, rw)) { if (rw.user) { if (rw.next) (rw.trail ||= []).unshift(rw.next); rw.next = rw.user; } rw.user = -1; v.xr = rw.id; v.xw = null; v.wp = corners([[v.x, v.y], tileC(to)].map(p => [p[0], p[1], .3])); v.s = 0; v.state = 'drive'; } else { v.hold$ = .5; v.xt = (v.xt || 0) + 1; if (v.xt > 60) { v.xt = 0; v.xw = null; v.skip = (v.skip || 0) + 1; } } out++; continue; }
    const others = new Set(vs.filter(o => o !== v).map(o => o.go)), done = W.t > LIMIT, want = c => S[c] >= TODO && !busy$(g, c) && !others.has(c); let r = done || v.skip && v.skip > 3 ? null : way(g, at, want, false), last = false;
    if (!r && !done) { // no taxiway left on this side: now the ramps nobody stands on, then across a runway for more
      const J = new Map(); for (const s of ramps(g).stands) if (!taken(g, s.id) && !vs.some(o => o.rj === s.id) && s.own.some(q => S[q] >= TODO) && !busy$(g, s.e)) J.set(s.e, s); let p = J.has(at) ? [at] : J.size ? way(g, at, c => J.has(c), false) : null; if (!p && !(v.skip > 3)) r = way(g, at, want, !(v.skip & 1)); if (!p && !r && J.size) p = way(g, at, c => J.has(c), true);
      if (p) { v.rest = 0; const cut = p.findIndex(q => typeof q === 'object'); if (cut >= 0) { v.xw = [p[cut].rw, p[cut + 1]]; r = p.slice(0, cut); v.go = -1; if (r.length < 2) { out++; continue; } v.wp = corners([[v.x, v.y], ...side(r).slice(1)].map(q => [q[0], q[1], q[2] || .3])); }
        else { const s = J.get(p[p.length - 1]); v.rj = s.id; v.go = -1; v.wp = corners([[v.x, v.y], ...(p.length > 1 ? side(p).slice(1, -1) : []), ...loop(g, s).slice(p.length > 1 ? 0 : 1)].map(q => [q[0], q[1], q[2] || .3])); } v.s = 0; v.state = 'sweep'; v.busy = true; v.wait = 0; out++; continue; } }
    if (!r) { if (!done && graphOf(g).taxis.some(c => S[c] >= TODO) && (v.rest = (v.rest || 0) + 1) < 24) { v.hold$ = 2; if (v.skip & 1 && v.rest % 4 === 0) v.skip++; out++; continue; } if (at === W.t0) { v.via = at; sendHome(g, v.id); continue; } r = way(g, at, c => c === W.t0, true); last = true; if (!r) { v.via = at; sendHome(g, v.id); continue; } } else v.rest = 0;
    const cut = r.findIndex(q => typeof q === 'object'); if (cut >= 0) { v.xw = [r[cut].rw, r[cut + 1]]; r = r.slice(0, cut); } else if (!last) { // and on from there, straight ahead where it can, as long as there is snow
      const gr = graphOf(g); for (let n = 0, a = r[r.length - 2] ?? -1, b = r[r.length - 1]; n < 16; n++) { const dx = a >= 0 ? b % N - a % N : 0, dy = a >= 0 ? (b / N | 0) - (a / N | 0) : 0; let best = -1, bc = -9; for (let d = 0; d < 8; d++) if (gr.links[b] >> d & 1) { const c = idx(b % N + D8[d][0], (b / N | 0) + D8[d][1]); if (r.includes(c) || !want(c)) continue; const k = D8[d][0] * dx + D8[d][1] * dy; if (k > bc) { bc = k; best = c; } } if (best < 0 || a >= 0 && bc < 0) break; r.push(best); a = b; b = best; } }
    v.go = r[r.length - 1]; if (r.length < 2) { if (!v.xw) v.hold$ = 1; out++; continue; } v.wp = corners([[v.x, v.y], ...side(r).slice(1)].map(p => [p[0], p[1], p[2] || .3])); v.s = 0; v.state = 'sweep'; v.busy = true; v.wait = 0; out++;
  }
  if (!out || W.t > LIMIT + 240) { for (const v of vs) { if (v.xr) letGo(g, v.xr); if (v.state !== 'gone' && v.state !== 'back') { v.via = okTile(g, v.x, v.y, -1); sendHome(g, v.id); } } for (const L of [ramps(g).tiles, graphOf(g).taxis]) for (const t of L) if (S[t] > LOW) S[t] = LOW; /* the last corners by hand */ x.tw = null; st.taxiSwept = st.time; g.emit({ type: 'ploughed', id: 0 }); g.log('good', 'The taxiways and ramps are plowed.'); }
}
