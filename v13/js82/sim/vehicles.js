// Service vehicles, landside traffic, ploughs and fire trucks.
import { era } from '../eras.js';
import { bowPoint } from './arc.js';
import { quietAcross } from './cross.js';
import { cityNext } from './city.js';
import { N, G, AIRCRAFT } from '../config.js';
import { idx, inMap, clamp, turnTo, LEN, rnd, rr, chance, pick } from './util.js';
import { compilePath, pointAt, speedAt, corners, rwPoint, rwAlong, rwLat, graphOf } from './graph.js';
import { HWY_Y } from './worldgen.js';
import { skirt, detour, barred, standing, touches } from './skirt.js';
import { D8, frameOf, insideD, isSlant, beside, centreOf } from './geom.js';

const NN = N * N, gd = new Float64Array(NN), par = new Int32Array(NN), stp = new Int32Array(NN); let sn = 0;
let hk = new Float64Array(NN * 4), hv = new Int32Array(NN * 4), hn = 0;
function push(k, v) { let i = hn++; if (hn >= hk.length) { hn = 0; return; } while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; }
function pop() { const v = hv[0], k = hk[--hn], x = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = x; return v; }

// Room to drive round behind the tail of a parked aircraft, still on its own stand?
function tailTile(g, s) { if (!s || s.size === 'S') return -1; const a = g._ac.get(s.aircraft), F = frameOf(s), k = F.n / 2 - .5, t = idx(Math.floor(F.cx - F.ux * k), Math.floor(F.cy - F.uy * k)); if (!a) return t; if (a.phase !== 'turnaround' || a.isReady || (a.svc && a.svc.board > .25)) return -1; return F.n / 2 + (a.x - F.cx) * F.ux + (a.y - F.cy) * F.uy - LEN(a.type) / 2 > .62 ? t : -1; }
// Cheapest drive from a tile to any tile touching a footprint. own = stand id that may be driven through.
const shut = k => k === G.BUILDING || k === G.WATER || k === G.RUNWAY, onAxis = (s, x, y) => { const F = frameOf(s); return Math.abs((x + .5 - F.cx) * -F.uy + (y + .5 - F.cy) * F.ux) < .5; };
// a point just inside the wall of a building, next to the tile outside it
export const door = (o, a) => { if (isSlant(o)) { const c = centreOf(o), l = Math.hypot(c[0] - a[0], c[1] - a[1]), k = Math.min(1, .95 / l); return [a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k]; } return [clamp(a[0], o.x + .4, o.x + o.w - .4), clamp(a[1], o.y + .4, o.y + o.h - .4)]; };
let UNDER = null; // tiles beneath an aircraft that the route should go round
let PUSH = null;
export function driveTo(g, src, o, own) {
  PUSH = null; for (const a of g.state.aircraft) if (a.phase === 'pushback') { PUSH = PUSH || new Set(); for (const k of a.claims) PUSH.add(k.t); if (a.nx) for (const k of a.nx.claims.slice(0, 6)) PUSH.add(k.t); } // keep off the stretch a pushback needs
  const ring = o.axis > 1 || isSlant(o) ? new Set(g.touching(o, -1)) : null, { ground, occ, scen, objects } = g.state, x0 = o.x - 1, y0 = o.y - 1, x1 = o.x + o.w, y1 = o.y + o.h; sn++; hn = 0; const tail = tailTile(g, objects[own]);
  const wall = g._wall, h = (x, y) => { const p = x < x0 ? x0 - x : x > x1 ? x - x1 : 0, q = y < y0 ? y0 - y : y > y1 ? y - y1 : 0; return p > q ? p + .45 * q : q + .45 * p; };
  for (const q of Array.isArray(src) ? src : [src]) { gd[q] = 0; stp[q] = sn; par[q] = -1; push(o.goal ? 0 : h(q % N, (q / N) | 0), q); } let guard = 0;
  while (hn && guard++ < 14000) {
    const t = pop(), x = t % N, y = (t / N) | 0;
    if (o.goal ? o.goal(t) : ring ? ring.has(t) : x >= x0 && x <= x1 && y >= y0 && y <= y1 && (x === x0 || x === x1 || y === y0 || y === y1) && !((x === x0 || x === x1) && (y === y0 || y === y1)) && occ[t] !== o.id) { const out = []; for (let k = t; k >= 0; k = par[k]) out.push(k); return out.reverse(); }
    for (let d = 0; d < 8; d++) {
      const nx = x + D8[d][0], ny = y + D8[d][1]; if (!inMap(nx, ny)) continue; const nt = idx(nx, ny), gr = ground[nt]; let c; if (wall.has(nt)) continue; if (d & 1 && (shut(ground[idx(nx, y)]) || shut(ground[idx(x, ny)]))) continue;
      if (gr === G.APRON) c = 1; else if (gr === G.ROAD) c = 2.2; else if (gr === G.HIGHWAY) c = 6; else if (gr === G.TAXI) c = PUSH && PUSH.has(nt) ? 9 : 3.4; else if (gr === G.GRASS || gr === G.FIELD) c = scen[nt] ? 30 : 24;
      else if (gr === G.STAND) { const s = objects[occ[nt]]; if (!s) continue; if (s.id === own) { const mid = s.size !== 'S' && onAxis(s, nx, ny); c = nt === tail ? 2 : mid ? 40 : 1; } else if (s.aircraft) { const mid = s.size === 'S' || onAxis(s, nx, ny); if (mid) continue; c = 4; } else c = 1.6; }
      else continue;
      if (UNDER && UNDER.has(nt)) c += 30; if (d & 1) c *= 1.45; const ng = gd[t] + c; if (stp[nt] === sn && gd[nt] <= ng) continue; stp[nt] = sn; gd[nt] = ng; par[nt] = t; push(o.goal ? ng : ng + h(nx, ny), nt);
    }
  }
  return null;
}

// Trucks keep to the right-hand edge of a taxiway, clear of anything rolling down the middle.
function edge(g, tiles) {
  const { ground } = g.state, c = tiles.map(tileC), out = []; for (let i = 0; i < tiles.length;) { let j = i; while (j < tiles.length && ground[tiles[j]] === G.TAXI) j++; if (j - i > 1) out.push(...beside(c.slice(i, j), .37)); else if (j > i) out.push(c[i]); if (j === i) { out.push(c[i]); j++; } i = j; } return out;
}
const DEPOT = { fuel: ['fuel'], tug: ['term'], cater: ['term'], stairs: ['term'], bus: ['term'], pushback: ['term'], loader: ['warehouse', 'term'], deice: ['snow'], plough: ['snow'], blower: ['snow'], fire: ['fire'], amb: ['fire'], recov: ['fire'] };
export function depots(g, kind) { for (const k of DEPOT[kind]) { const l = g._byKind[k]; if (l && l.length) return l; } if (kind === 'fuel' || kind === 'deice' || kind === 'plough' || kind === 'fire' || kind === 'recov' || kind === 'amb') return []; return g._byKind.any || []; }
export function poolSize(g, kind) {
  const n = k => (g._byKind[k] || []).length, crew = g.state.upgrades.crew || 0;
  switch (kind) {
    case 'amb': return n('fire') + 1;
    case 'fuel': return n('fuel') ? n('fuel') + 1 + crew : 0;
    case 'tug': return 2 + n('term') + crew * 2;
    case 'cater': return 1 + n('term') + crew;
    case 'stairs': case 'bus': return 1 + n('term') + crew;
    case 'pushback': return 2 + n('term') + crew * 2;
    case 'loader': return 1 + n('warehouse') + crew;
    case 'deice': return n('snow') * 3 + (n('snow') ? crew : 0);
    default: return 2;
  }
}
export const newV = (g, kind, x, y, hdg, c) => { const v = { id: ++g.x.vid, kind, x, y, hdg, c: c || 0, busy: false, state: 'go', s: 0, sp: 0, wp: null, wait: 0 }; g.state.vehicles.push(v); g._veh.set(v.id, v); return v; };
export const tileC = t => [(t % N) + .5, ((t / N) | 0) + .5];
export function vPath(g, v) { let c = g._vp.get(v.id); if (c && c.wp === v.wp) return c; c = compilePath(g, v.wp, null, false); c.wp = v.wp; g._vp.set(v.id, c); return c; }

// Where a vehicle parks around an aircraft: forward and right offsets in tiles from its centre.
function spotOf(ac, kind) {
  const T = AIRCRAFT[ac.type], L = LEN(ac.type), small = T.stand === 'S', big = T.stand === 'L';
  switch (kind) {
    case 'fuel': return small ? [.05, .52] : [-.02 * L, big ? 1.05 : .62];
    case 'amb': return [.36 * L, small ? -.5 : -.8];
    case 'tug': return [-.27 * L, big ? .55 : .42];
    case 'cater': return [.3 * L, big ? .52 : .4];
    case 'stairs': return [.32 * L, big ? -.5 : -.36];
    case 'bus': return [.2 * L, big ? -1.4 : -.98];
    case 'loader': return [.17 * L, big ? .62 : .45];
    case 'deice': return [-.05 * L, small ? -.55 : big ? -1.15 : -.75];
    case 'pushback': return [L / 2 + .14, 0];
  }
  return [0, .5];
}
const rel = (ac, f, r) => { const c = Math.cos(ac.hdg), s = Math.sin(ac.hdg); return [ac.x + c * f - s * r, ac.y + s * f + c * r]; };
export const okTile = (g, x, y, own) => { const i = Math.floor(x), j = Math.floor(y); if (!inMap(i, j)) return -1; const t = idx(i, j), gr = g.state.ground[t]; return gr === G.BUILDING || g._wall.has(t) || gr === G.RUNWAY || gr === G.WATER || (gr === G.STAND && g.state.occ[t] !== own) ? -1 : t; };

// Beside a light airplane there is no room between the wing tips: in front of the wing next to the nose, then square to it there, and only then under the tip. half: half the truck's length.
// Gives { sp, pre, via }: where it stops, a point to line up from, and the tile to drive to; or null.
function besideLight(g, ac, kind) {
  const half = kind === 'amb' ? .21 : .32, sd = kind === 'fuel' ? 1 : -1, L = standing(g, ac.x - 1, ac.y - 1, ac.x + 1, ac.y + 1), T = [], own = ac.stand; if (!L.length) return null;
  for (const k of [sd, -sd]) T.push([.18 + half, .32 * k, 1, 0], [.14 + half, .24 * k, 1, 0]); for (const k of [sd, -sd]) T.push([.24, (.11 + half) * k, 0, k]); for (const k of [sd, -sd]) T.push([-.02, .54 * k, 1, 0]);
  for (const [f, r, df, dr] of T) {
    if (![-.95, -.4, 0, .4, .95, 1.6].every(q => { const p = rel(ac, f + df * half * q, r + dr * half * q), i = Math.floor(p[0]), j = Math.floor(p[1]); if (!inMap(i, j)) return false; const t = idx(i, j), k = g.state.ground[t]; return k !== G.BUILDING && k !== G.WATER && k !== G.RUNWAY && k !== G.TAXI && !g._wall.has(t) && !touches(L, p[0], p[1], .075); })) continue;
    const sp = rel(ac, f, r), pre = rel(ac, f + df * (half + .3), r + dr * (half + .3)); for (const p of [pre, sp]) { const t = okTile(g, p[0], p[1], own); if (t >= 0) return { sp, pre, via: t }; }
  } return null;
}
// The ambulance to an airplane at its stand: from town, or from the player's own emergency services when there is no road.
function ambToStand(g, ac, job) {
  const b = AIRCRAFT[ac.type].stand === 'S' ? besideLight(g, ac, 'amb') : null, [f, r] = spotOf(ac, 'amb'), sd = r >= 0 ? 1 : -1, sp = b ? b.sp : rel(ac, f, r), own = ac.stand; let via = b ? b.via : -1; if (!b) for (const [ff, rr2] of AIRCRAFT[ac.type].stand === 'S' ? [[0, sd], [0, -sd], [1, 0], [-1, 0]] : [[f, sd], [f * .5, sd], [0, sd], [f, -sd]]) { const p = rel(ac, ff, rr2), t = okTile(g, p[0], p[1], own); if (t >= 0) { via = t; break; } } if (via < 0) return 'nil';
  const w = townWay(g, via, own); if (!w) return 'nil'; job.v = fromTown(g, w, [tileC(via), ...(b ? [[...b.pre, .16]] : []), sp], { ac: ac.id }); job.st = 1; return 'sent';
}
// Try to send a vehicle. Returns 'sent', 'none' (all busy) or 'nil' (no way to get there or no depot).
export function dispatch(g, ac, job) {
  const st = g.state, kind = job.k; if (kind === 'amb') { const w = ambToStand(g, ac, job); if (w !== 'nil' || !g._byKind.fire) return w; } const dl = depots(g, kind); if (!dl.length) return 'nil';
  let out = 0, idle = null, bd = 1e9;
  for (const v of st.vehicles) if (v.kind === kind && v.pool) { out++; if (v.state === 'back' && !v.leash) { const d = Math.abs(v.x - ac.x) + Math.abs(v.y - ac.y); if (d < bd) { bd = d; idle = v; } } }
  if (out >= poolSize(g, kind) && !idle) return 'none';
  const [f, r] = spotOf(ac, kind), sd = r >= 0 ? 1 : -1, small = AIRCRAFT[ac.type].stand === 'S', own = ac.stand, b = small && (kind === 'fuel' || kind === 'deice') ? besideLight(g, ac, kind) : null, sp = b ? b.sp : rel(ac, f, r);
  let via = b ? b.via : -1; if (!b) for (const [ff, rr2] of small ? [[0, sd], [0, -sd], [1, 0], [-1, 0]] : [[f, sd], [f * .5, sd], [0, sd], [f, -sd]]) { const p = rel(ac, ff, rr2), t = okTile(g, p[0], p[1], own); if (t >= 0) { via = t; break; } }
  if (via < 0) return 'nil';
  let pts, v;
  if (idle && bd < 22) { // turn a returning truck around
    const it = okTile(g, idle.x, idle.y, own); if (it >= 0) { const r2 = driveTo(g, via, { id: -1, x: (it % N), y: (it / N) | 0, w: 1, h: 1 }, own); if (r2) { pts = [[idle.x, idle.y], ...edge(g, r2.reverse())]; v = idle; } }
  }
  if (!pts) {
    if (out >= poolSize(g, kind)) return 'none';
    const near = dl.slice().sort((a, b) => Math.abs(a.x - ac.x) + Math.abs(a.y - ac.y) - Math.abs(b.x - ac.x) - Math.abs(b.y - ac.y)); let r2 = null, d = null;
    for (let i = 0; i < Math.min(2, near.length) && !r2; i++) { d = near[i]; r2 = driveTo(g, via, d, own); }
    if (!r2) return 'nil'; r2.reverse(); const a = tileC(r2[0]), [sx, sy] = door(d, a);
    pts = [[sx, sy], ...edge(g, r2)]; v = newV(g, kind, sx, sy, Math.atan2(a[1] - sy, a[0] - sx)); v.pool = true; v.home = d.id;
    if (kind === 'tug') { const n = AIRCRAFT[ac.type].stand === 'L' ? 2 : 1; for (let i = 1; i <= n; i++) { const c = newV(g, 'cart', sx, sy, v.hdg); c.tow = v.id; c.k = i; c.state = 'tow'; } }
  }
  if (b) pts.push([...b.pre, .16]); pts.push(sp);
  v.wp = skirt(g, pts.map(p => [p[0], p[1], p[2] || .38])); v.s = 0; v.state = 'go'; v.job = { ac: ac.id }; v.busy = false; v.wait = 0; v.via = via; job.v = v.id; job.st = 1; return 'sent';
}
// The ambulance comes from town: in at the edge of the map, along the highway and the road, through the gate and over to whoever is waiting. from: the tiles it may
// end on, own: a stand it may cross. Gives the way in, road and field apart, or null: no way, or a pad far out in the fields. Pavement is preferred by a wide margin.
const GRASSY = 30;
function townWay(g, from, own = -1) {
  const rt = roadTrees(g), gr = g.state.ground, r = driveTo(g, from, { goal: t => rt.W[t] !== -2 && isRoad(gr[t]), x: 0, y: 0, w: 1, h: 1, rot: 0 }, own); if (!r) return null; let n = 0; for (const t of r) if (gr[t] === G.GRASS || gr[t] === G.FIELD) n++; if (n > GRASSY) return null;
  const W = chainOf(rt.W, r[r.length - 1]), E = chainOf(rt.E, r[r.length - 1]), c = E.length > 1 && E.length < W.length || W.length < 2 ? E : W, end = c[c.length - 1], x = end % N ? N + .4 : -.4; return { field: r, road: c, off: [x, Math.floor(end / N) + .5], end: r[0] };
}
// The points of that way, there or back. On the road it keeps right, like everybody else.
const townPts = (g, w, back) => { const R = back ? [...w.road.map(tileC), w.off] : [w.off, ...w.road.map(tileC).reverse()], road = beside(R, .2), f = back ? w.field.slice(0, -1) : w.field.slice(0, -1).reverse(), F = f.length ? edge(g, f) : []; return back ? [...F, ...road] : [...road, ...F]; };
function fromTown(g, w, last, job) {
  const pts = [...townPts(g, w, false), ...last], v = newV(g, 'amb', pts[0][0], pts[0][1], Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0])); v.town = 1; v.pool = false; v.via = w.end; v.job = job; v.wp = skirt(g, pts.map(p => [p[0], p[1], p[2] || .3])); return v.id;
}
// Out to a helipad, to wait beside it. Grass only for the last few metres. Returns its id, or 0 when there is no way.
export function ambToPad(g, a, o) {
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2, L = []; for (let y = o.y - 1; y <= o.y + o.h; y++) for (let x = o.x - 1; x <= o.x + o.w; x++) if ((x < o.x || x >= o.x + o.w) !== (y < o.y || y >= o.y + o.h)) { const t = okTile(g, x + .5, y + .5, -1); if (t >= 0 && g.state.ground[t] !== G.TAXI) L.push(t); }
  const w = L.length ? townWay(g, L) : null; if (!w) return 0; const e = tileC(w.end), k = Math.hypot(cx - e[0], cy - e[1]) || 1; return fromTown(g, w, [[e[0] + (cx - e[0]) / k * .22, e[1] + (cy - e[1]) / k * .22]], { heli: a.id });
}
export function sendHome(g, vid, ac) { // ac: an aircraft we are standing in front of
  const v = g._veh.get(vid); if (!v) return; v.job = null; v.busy = false; v.leash = false;
  if (v.town) { const here = v.via >= 0 && Math.hypot(v.x - v.via % N - .5, v.y - ((v.via / N) | 0) - .5) < 2.2 ? v.via : idx(clamp(Math.floor(v.x), 0, N - 1), clamp(Math.floor(v.y), 0, N - 1)), w = townWay(g, here, g.state.ground[here] === G.STAND ? g.state.occ[here] : -1); if (!w) { v.state = 'gone'; return; } v.wp = skirt(g, [[v.x, v.y], ...townPts(g, w, true)].map(p => [p[0], p[1], p[2] || .3])); v.s = 0; v.state = 'back'; v.wait = 0; return; }
  const dl = depots(g, v.kind), st = g.state; let home = st.objects[v.home]; if (!home) home = dl[0]; let out = null;
  if (ac) { const L = LEN(ac.type), n = okTile(g, v.x, v.y, -1); UNDER = new Set([n]); for (let f = -L / 2; f <= L / 2 + .1; f += .3) { const p = rel(ac, f, 0); UNDER.add(idx(clamp(Math.floor(p[0]), 0, N - 1), clamp(Math.floor(p[1]), 0, N - 1))); } const wp = ac.nx && ac.nx.wp; let turn = 1; if (wp) for (const q of wp) { const lat = -(q[0] - ac.x) * Math.sin(ac.hdg) + (q[1] - ac.y) * Math.cos(ac.hdg); if (Math.abs(lat) > .6) { turn = Math.sign(lat); break; } } // step off to the side it will not turn to
    for (const k of [-turn, turn]) { const p = rel(ac, L / 2 + .2, k), t = okTile(g, p[0], p[1], -1); if (t >= 0 && !UNDER.has(t) && (!out || g.state.ground[t] !== G.TAXI)) { v.via = t; out = rel(ac, L / 2 + .3, k * (L > 3 ? .95 : .6)); } } }
  let t0 = v.via >= 0 ? v.via : okTile(g, v.x, v.y, -1);
  if (!out && v.via >= 0 && Math.hypot(v.x - v.via % N - .5, v.y - ((v.via / N) | 0) - .5) > 2.2) { const i = Math.floor(v.x), j = Math.floor(v.y), q = inMap(i, j) ? st.occ[idx(i, j)] : 0, t = okTile(g, v.x, v.y, q || -1); if (t >= 0) t0 = t; } // called off on the way there: home from here, not by way of the stand
  const own = t0 >= 0 && st.ground[t0] === G.STAND ? st.occ[t0] : -1, r = home && t0 >= 0 ? driveTo(g, t0, home, own) : null;
  UNDER = null; if (!r) { v.state = 'gone'; return; }
  const e = tileC(r[r.length - 1]), [ex, ey] = door(home, e);
  v.wp = skirt(g, [[v.x, v.y], ...(out ? [out] : []), ...edge(g, r), [ex, ey]].map(p => [p[0], p[1], p[2] || .38])); v.s = 0; v.state = 'back'; v.wait = 0;
}

// ---- pushback tugs -----------------------------------------------------------------------------
const tugJob = ac => ac.jobs && ac.jobs.find(j => j.k === 'pushback');
export function tugReady(g, ac) { const j = tugJob(ac); return !j || j.st !== 1 || !g._veh.has(j.v); } // a tug lost to new construction is not waited for
export function attachTug(g, ac) { const j = tugJob(ac), v = j && g._veh.get(j.v); if (v) { v.leash = true; } }
export function tugFollow(g, ac) {
  if (ac.tugOff) return; const j = tugJob(ac), v = j && j.v && g._veh.get(j.v); if (!v || v.state !== 'work') return;
  const p = rel(ac, LEN(ac.type) / 2 + .14, 0), k = Math.min(1, (v.fix = (v.fix || 0) + .06)); v.x += (p[0] - v.x) * k; v.y += (p[1] - v.y) * k; v.hdg = turnTo(v.hdg, ac.hdg + Math.PI, .12); v.via = -1; v.busy = true;
}
export function releaseTug(g, ac) { const j = tugJob(ac); if (j && j.v) { const v = g._veh.get(j.v); if (v) { v.fix = 0; sendHome(g, j.v, ac); } } if (ac.jobs) ac.jobs = null; }

// ---- per step ----------------------------------------------------------------------------------
const Pn = [0, 0], Qn = [0, 0];
export function stepVehicles(g, dt) {
  const st = g.state, L = st.vehicles; let dead = false;
  for (const v of L) {
    if (v.delay > 0) { v.delay -= dt; continue; }
    if (v.state === 'go' || v.state === 'back' || v.state === 'drive' || v.state === 'sweep') {
      if (v.rd) { v.rd = 0; v.ox = v.oy = 0; } let c = vPath(g, v); if (!v.land && !v.inc && (v.state === 'go' || v.state === 'back') && (v.lk = (v.lk || 0) - dt) <= 0) { v.lk = .5; if (barred(g, c, v.s, 1.4)) { v.wp = detour(g, c, v.wp, v.s, v.x, v.y); v.s = 0; v.ox = v.oy = 0; v.lk = 3; c = vPath(g, v); } } // somebody has parked in its way
      const rem = c.len - v.s; let vt = speedAt(c, v.s); if ((v.kind === 'plough' || v.kind === 'blower') && v.state === 'drive') vt = Math.min(vt, 3.4); else if (v.state === 'sweep') vt = Math.min(vt, 2.6); else if (v.city) vt = Math.min(vt, 2.3); else if (v.town) vt *= 1.5; // lights and siren
      vt = Math.max(vt, .15);
      if (v.land) { if (carAhead(g, v)) vt = 0; } else { if (v.force > 0) v.force -= dt; if (v.pin) vt = 0; else if (yields(g, v, c) || v.town && carAhead(g, v)) vt = 0; }
      if (vt === 0) { v.wait += dt; if (v.land && v.wait > 7) { vt = .8; if (v.wait > 9) v.wait = 0; } } else if (v.wait > 0) v.wait = Math.max(0, v.wait - dt);
      v.sp = v.sp < vt ? Math.min(vt, v.sp + 2.6 * dt) : Math.max(vt, v.sp - 5 * dt); v.s = Math.min(c.len, v.s + v.sp * dt); pointAt(c, v.s, Pn); v.x = Pn[0]; v.y = Pn[1]; if (!v.land && v.state !== 'drive') dodge(g, v, dt);
      pointAt(c, Math.min(v.s + .16, c.len), Qn); if (Math.hypot(Qn[0] - Pn[0], Qn[1] - Pn[1]) > .02) v.hdg = turnTo(v.hdg, Math.atan2(Qn[1] - Pn[1], Qn[0] - Pn[0]), 7 * dt);
      if (rem < .01) arrive(g, v);
    } else if (v.state === 'ready' && !v.inc && (v.kind === 'plough' || v.kind === 'blower') && st.ground[idx(clamp(Math.floor(v.x), 0, N - 1), clamp(Math.floor(v.y), 0, N - 1))] === G.TAXI) { v.rd = 1; v.x -= v.ox || 0; v.y -= v.oy || 0; dodge(g, v, dt); } // waiting on a taxiway: aside for whoever comes by
    else if (v.state === 'kerb') { v.t -= dt; if (v.t <= 0) carLeave(g, v); }
    else if (v.state === 'tow') {
      const t = g._veh.get(v.tow); if (!t || t.state === 'gone' || !t.wp) { v.state = 'gone'; dead = true; continue; }
      const c = vPath(g, t), d = .4 * v.k; pointAt(c, Math.max(0, t.s - d), Pn); v.x = Pn[0]; v.y = Pn[1]; pointAt(c, Math.max(0.02, t.s - d + .1), Qn); if (Math.hypot(Qn[0] - Pn[0], Qn[1] - Pn[1]) > .01) v.hdg = turnTo(v.hdg, Math.atan2(Qn[1] - Pn[1], Qn[0] - Pn[0]), 7 * dt); v.busy = t.busy; if (t.state !== 'work') dodge(g, v, dt); else v.ox = v.oy = 0;
    }
    if (v.state === 'gone') dead = true;
  }
  if (dead) { st.vehicles = L.filter(v => v.state !== 'gone'); g._veh.clear(); for (const v of st.vehicles) g._veh.set(v.id, v); for (const k of g._vp.keys()) if (!g._veh.has(k)) g._vp.delete(k); }
  else if (g._veh.size !== L.length) for (const v of L) g._veh.set(v.id, v);
}
// Trucks give way to moving aircraft.
function yields(g, v, c) {
  if (v.state === 'drive') return false; const { ground } = g.state, here = idx(clamp(Math.floor(v.x), 0, N - 1), clamp(Math.floor(v.y), 0, N - 1)), on = ground[here] === G.TAXI;
  if (on) { // never stop in front of anything on a taxiway: only for an aircraft right ahead that does not need the tile we are on
    if (v.wait < 22 && !pushing(g, v.x, v.y)) for (let k = .45; k < 1.7; k += .4) { pointAt(c, v.s + k, Qn); if (pushing(g, Qn[0], Qn[1])) return true; } // let a pushback finish
    const mine = g._q.get(here); if (mine) return false; pointAt(c, v.s + .6, Qn); const t = idx(clamp(Math.floor(Qn[0]), 0, N - 1), clamp(Math.floor(Qn[1]), 0, N - 1)); if (t === here || ground[t] !== G.TAXI || v.wait > 25) return false; return under(g, Qn[0], Qn[1], .5);
  }
  if (v.wait < 20 && crossed(g, v, c)) return true;
  if (v.force > 0) { for (let k = .4; k < 3; k += .5) { pointAt(c, v.s + k, Qn); if (pushing(g, Qn[0], Qn[1])) return true; } pointAt(c, v.s + .6, Qn); return v.wait < 25 && (under(g, Qn[0], Qn[1], .5) || (pointAt(c, v.s + 1.1, Qn), under(g, Qn[0], Qn[1], .4))); } if (v.wait > 14) { v.force = 3; v.wait = 0; return false; }
  for (let k = .55; k < 7; k += .8) { // about to go on: the whole stretch of taxiway has to be free
    if (v.s + k > c.len) return false; pointAt(c, v.s + k, Qn); const x = Math.floor(Qn[0]), y = Math.floor(Qn[1]); if (!inMap(x, y)) return false; const t = idx(x, y); if (ground[t] !== G.TAXI) { if (k > 1) return false; continue; } if (threat(g, t, Qn[0], Qn[1], 1.1 + k * .35)) return true;
  } return false;
}
// Off the taxiways: is its way, a few metres on, about to lead under an airplane that is moving? Not once it is in front of it itself: then it goes on, out of the way.
function crossed(g, v, c) {
  for (const a of g.state.aircraft) {
    if (a.z > .3 || !(a.speed > .05) || !ROLLS.has(a.phase) || v.job && v.job.ac === a.id) continue; const h = LEN(a.type) / 2, R = h + 2; if (Math.abs(v.x - a.x) > R || Math.abs(v.y - a.y) > R) continue; const C = Math.cos(a.hdg), S = Math.sin(a.hdg), back = a.phase === 'pushback', w = .12 + (h > 1.5 ? .12 : h > .6 ? .06 : 0), f0 = -h - (back ? .7 : .1), f1 = h + (back ? .1 : .7), inside = (x, y, m) => { const dx = x - a.x, dy = y - a.y, f = dx * C + dy * S; return f > f0 - m && f < f1 + m && Math.abs(dy * C - dx * S) < w + m; };
    if (inside(v.x, v.y, .1)) continue; for (let k = .15; k < .75; k += .15) { if (v.s + k > c.len) break; pointAt(c, v.s + k, Qn); if (inside(Qn[0], Qn[1], .06)) return true; }
  } return false;
}
const ROLLS = new Set(['pushback', 'taxi_in', 'taxi_out', 'rollout', 'parking']);
// Slide along the side of a fuselage that comes too close, and stay on that side until its nose or tail is past.
function dodge(g, v, dt) {
  const bx = v.x, by = v.y; let tx = 0, ty = 0, hit = 0; const ox = v.ox || 0, oy = v.oy || 0;
  for (const a of g.state.aircraft) {
    if (a.z > .3 || a.phase === 'pushback' || !ROLLS.has(a.phase)) continue; const dx = bx - a.x, dy = by - a.y, h = LEN(a.type) / 2 + .35; if (Math.abs(dx) > h + 1.3 || Math.abs(dy) > h + 1.3) continue; const c = Math.cos(a.hdg), s = Math.sin(a.hdg), f = (dx + ox) * c + (dy + oy) * s, r = -dx * s + dy * c, now = r - ox * s + oy * c; if (Math.abs(f) > h || (v.da !== a.id && Math.abs(now) > .42)) continue;
    if (v.da !== a.id) { v.da = a.id; v.ds = now >= 0 ? 1 : -1; } hit = 1; const e = v.ds * Math.max(.42, r * v.ds) - r; v.pin = Math.abs(e) > .55 && (v.pinT || 0) < 10; if (Math.abs(e) > 1.5) { tx = ox; ty = oy; } else { tx = -s * e; ty = c * e; } break;
  }
  if (v.pin) v.pinT = (v.pinT || 0) + dt; else if (v.pinT > 0) v.pinT = Math.max(0, v.pinT - dt); if (!hit) { v.pin = false; v.da = 0; if (!ox && !oy) return; } const d = Math.hypot(tx - ox, ty - oy), k = d > 1e-4 ? Math.min(1, 3 * dt / d) : 1; v.ox = ox + (tx - ox) * k; v.oy = oy + (ty - oy) * k; if (Math.abs(v.ox) + Math.abs(v.oy) < 1e-4) v.ox = v.oy = 0; v.x = bx + v.ox; v.y = by + v.oy;
}
function pushing(g, x, y) { x = Math.floor(x); y = Math.floor(y); if (!inMap(x, y)) return false; const q = g._q.get(idx(x, y)), a = q && g._ac.get(q[0].id); return !!a && a.phase === 'pushback' && a.stage > 0; }
function threat(g, t, x, y, m) { // an aircraft that is, or is about to be, moving over this tile
  const q = g._q.get(t); if (!q) return false; const a = g._ac.get(q[0].id); if (!a || !ROLLS.has(a.phase)) return false; if (a.phase === 'pushback') return a.stage > 0; const still = a.speed < .05 && a.phase !== 'pushback';
  return Math.hypot(a.x - x, a.y - y) < (still ? .5 + LEN(a.type) * .5 : m + LEN(a.type) * .7 + a.speed * 1);
}
function under(g, x, y, m) { // is this point beneath (or within m of) a fuselage on the ground?
  for (const a of g.state.aircraft) { if (a.z > .3 || !ROLLS.has(a.phase)) continue; const dx = x - a.x, dy = y - a.y, h = LEN(a.type) / 2; if (Math.abs(dx) > h + m || Math.abs(dy) > h + m) continue; const c = Math.cos(a.hdg), s = Math.sin(a.hdg), f = clamp(dx * c + dy * s, -h, h); if (Math.hypot(dx - f * c, dy - f * s) < m) return true; } return false;
}
// Is a truck standing or driving where a pushback is about to go? from..to in path distance.
const Rn = [0, 0];
export function truckInWay(g, ac, c, from, to, stand) { // stand: also wait for trucks still on it
  const own = tugJob(ac), id = own ? own.v : 0, w = ac.phase === 'pushback' ? .6 : LEN(ac.type) > 3 ? .46 : .32; for (const v of g.state.vehicles) {
    if (v.land || v.inc || v.id === id || v.state === 'gone' || Math.abs(v.x - ac.x) > 9 || Math.abs(v.y - ac.y) > 9) continue; if (stand && (stand.rot > 3 ? insideD(stand, v.x, v.y) : v.x > stand.x && v.y > stand.y && v.x < stand.x + stand.w && v.y < stand.y + stand.h)) return v; for (let s = from; s <= to; s += .3) { pointAt(c, s, Rn); if (Math.hypot(v.x - Rn[0], v.y - Rn[1]) < w) return v; }
  } return null;
}
function arrive(g, v) {
  if (v.state === 'back') { v.state = 'gone'; return; }
  if (v.land) { carArrive(g, v); return; }
  if (v.state === 'sweep') { v.state = 'ready'; v.sp = 0; return; }
  if (v.state === 'drive') { v.leg = (v.leg || 0) + 1; v.state = 'ready'; v.sp = 0; return; }
  v.state = 'work'; v.busy = true; v.sp = 0; if (v.job && v.job.heli) { v.at = g.x.sim; return; } if (v.job) { const a = g._ac.get(v.job.ac), j = a && a.jobs && a.jobs.find(j => j.v === v.id); if (j) j.st = 2; else sendHome(g, v.id); }
}

// ---- landside ----------------------------------------------------------------------------------
export const isRoad = t => t === G.ROAD || t === G.HIGHWAY;
export function roadTrees(g) { // shortest-path trees from both ends of the highway
  if (g._rt && g._rt.rev === g.state.mapRev) return g._rt; const { ground } = g.state, RL = graphOf(g).roads;
  const tree = s => { const p = new Int32Array(NN).fill(-2), q = [s]; p[s] = -1; for (let i = 0; i < q.length; i++) { const t = q[i], x = t % N, y = (t / N) | 0; for (let d = 0; d < 8; d++) { const nx = x + D8[d][0], ny = y + D8[d][1]; if (!inMap(nx, ny)) continue; const nt = idx(nx, ny); if (p[nt] !== -2 || !isRoad(ground[nt])) continue; if (ground[t] === G.ROAD && ground[nt] === G.ROAD ? !(RL[t] >> d & 1) : d & 1) continue; p[nt] = t; q.push(nt); } } return p; };
  const r = g._rt = { rev: g.state.mapRev, W: tree(idx(0, HWY_Y)), E: tree(idx(N - 1, HWY_Y)), spots: [] };
  for (const id in g.state.objects) { const o = g.state.objects[id], k = g.kindOf(o); if (k !== 'term' && k !== 'lot' && k !== 'hotel' && k !== 'corp' && k !== 'fbo' && k !== 'lounge') continue; if (!o.ok) continue; for (const t of g.touching(o, k === 'term' ? o.rot : -1)) if (r.W[t] !== -2) r.spots.push({ t, o: o.id, kerb: k === 'term' }); }
  return r;
}
const lane = pts => beside(pts, .2); // keep right
const chainOf = (tree, t) => { const o = []; for (let k = t; k >= 0; k = tree[k]) o.push(k); return o; }; // t -> highway end
export function roadPts(g, tiles) { // the right hand side of these pieces of road
  const { bow: B, sweeps: W } = graphOf(g), L = lane(corners(tiles.map(t => { const o = B.get(t), w = o && W.trim.get(o.id); return o ? bowPoint(o, t % N + .5, Math.floor(t / N) + .5, w ? w[0] + .02 : .02, w ? w[1] - .02 : .98).slice(0, 2) : W.at.get(t) || tileC(t); }))); return L;
}
function newCar(g, kind, tiles, target) {
  const pts = roadPts(g, tiles); const v = newV(g, kind, pts[0][0], pts[0][1], Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]), Math.floor(rnd(g) * 8)); v.land = true; v.wp = corners(pts); v.target = target; return v;
}
// Through traffic, townsfolk, and people coming to and from the airport. More of them as the airport grows, few at night.
export function spawnCars(g, dt) {
  let n = 0; for (const v of g.state.vehicles) if (v.land && !v.city) n++; const want = (g._night ? 5 : 10 + Math.min(12, g._paxDay / 300)) * (era.traffic || 1); if (n < want && chance(g, dt * (n < want * .75 ? 2.4 : .6))) newTrip(g);
}
export function seedCars(g, n) { // the road is already busy when a game starts
  for (let k = 0; k < n; k++) { const v = newTrip(g); if (!v) continue; const c = vPath(g, v), P = [0, 0]; v.s = rnd(g) * c.len * .85; pointAt(c, v.s, P); v.x = P[0]; v.y = P[1]; pointAt(c, v.s + .1, P); v.hdg = Math.atan2(P[1] - v.y, P[0] - v.x); v.sp = 2; }
}
function newTrip(g) {
  const rt = roadTrees(g), east = chance(g, .5), tree = east ? rt.E : rt.W, k = rnd(g), town = g.x.town || []; let sp = null, kinds = ['car'];
  if (k < .32) { const a = chainOf(rt.W, idx(N - 1, HWY_Y)); if (a.length < 2) return null; return newCar(g, pick(g, ['car', 'car', 'car', 'van', 'bus', 'van']), east ? a.reverse() : a, null); }
  if (k < .62 && town.length) { const t = pick(g, town); if (tree[t] !== -2) { sp = { t, kerb: false }; kinds = ['car', 'car', 'van', 'taxi']; } }
  if (!sp) { if (!rt.spots.length) return null; const kerb = chance(g, .6), l = rt.spots.filter(s => s.kerb === kerb); sp = l.length ? pick(g, l) : pick(g, rt.spots); kinds = sp.kerb ? ['taxi', 'taxi', 'car', 'van', 'bus', 'car'] : ['car']; }
  const way = chainOf(tree, sp.t); if (way.length < 2) return null; if (!sp.kerb && chance(g, .48)) return newCar(g, pick(g, kinds), way, null); // somebody setting out
  return newCar(g, pick(g, kinds), way.reverse(), sp);
}
function carArrive(g, v) { if (v.city) { cityNext(g, v); return; } if (v.target && v.target.kerb) { v.state = 'kerb'; v.sp = 0; v.t = rr(g, 2, 6); } else v.state = 'gone'; }
function carLeave(g, v) {
  const rt = roadTrees(g), t = idx(Math.floor(v.x), Math.floor(v.y)), tree = chance(g, .5) ? rt.E : rt.W; if (tree[t] === -2) { v.state = 'gone'; return; }
  const ch = chainOf(tree, t); if (ch.length < 2) { v.state = 'gone'; return; } const pts = lane(corners(ch.map(tileC))); pts[0] = [v.x, v.y, .3]; v.wp = corners(pts); v.s = 0; v.state = 'go'; v.target = null; v.wait = 0;
}
function carAhead(g, v) {
  if (v.wait > 5) return false; const c = Math.cos(v.hdg), s = Math.sin(v.hdg);
  for (const o of g.state.vehicles) { if (!o.land && !o.town || o === v) continue; const dx = o.x - v.x, dy = o.y - v.y, f = dx * c + dy * s; if (f > .05 && f < .5 && Math.abs(-dx * s + dy * c) < .14 && Math.cos(o.hdg - v.hdg) > .5) return true; }
  return false;
}

// ---- ploughs and fire trucks -------------------------------------------------------------------
export function toRunway(g, kind, rw, n, hire) {
  let dl = depots(g, kind); if (!dl.length && hire) dl = g._byKind.any || g._byKind.tower || []; if (!dl.length) return false; const d = dl[0], out = []; let t0 = -1;
  for (const t of g.touching(d, -1)) if (okTile(g, t % N, (t / N) | 0, -1) >= 0) { t0 = t; break; } if (t0 < 0) return false;
  const r = driveTo(g, t0, rw, -1); if (!r) return false;
  for (let i = 0; i < n; i++) { const a = tileC(r[0]), [sx, sy] = door(d, a), pts = [[sx, sy], ...r.map(tileC)]; const v = newV(g, kind, sx, sy, Math.atan2(a[1] - sy, a[0] - sx)); v.home = d.id; v.crew = rw.id; v.no = i; v.wp = corners(pts.map(p => [p[0], p[1], p[2] || .38])); v.state = 'drive'; v.via = -1; v.delay = i * .5; out.push(v.id); }
  return out;
}
const LANES = [-.52, 0, .52];                                             // where each of the three drives: one behind the other, a lane each
export function startPlough(g, rw, hire) {
  if (g.x.plough) return false; const ids = toRunway(g, 'plough', rw, 2, hire); if (!ids) return false; const b = toRunway(g, 'blower', rw, 1, true); if (b) { const v = g.state.vehicles.find(v => v.id === b[0]); if (v) { v.no = ids.length; v.delay = ids.length * .5; } ids.push(b[0]); }
  g.x.plough = { rw: rw.id, ids, st: 0, t: 0 }; rw.plough = 'coming'; return true;
}
export function sendFire(g, rw, acId) { const ids = toRunway(g, 'fire', rw, 2); if (!ids) return false; g.x.fire = { ids, ac: acId, t: 0 }; for (const id of ids) { const v = g._veh.get(id) || g.state.vehicles.find(v => v.id === id); if (v) v.busy = true; } return true; }
export function crewTick(g, dt) {
  const P = g.x.plough, F = g.x.fire, st = g.state;
  if (P) {
    P.t += dt; const vs = P.ids.map(id => g._veh.get(id)).filter(Boolean), rw = st.objects[P.rw];
    if (!rw || !vs.length || P.t > 90) { if (rw) { rw.plough = 'none'; rw.clr = null; delete rw.sn0; } if (rw && P.st === 1) { rw.snow = Math.min(rw.snow || 0, .06); rw.snowed = false; } if (rw && rw.user === -1) { rw.user = rw.next || 0; rw.next = 0; } for (const v of vs) sendHome(g, v.id); g.x.plough = null; }
    else if (P.st === 0 && vs.every(v => v.state === 'ready') && !rw.user && !rw.next && !rw.lu && quietAcross(g, rw)) {
      rw.user = -1; P.st = 1; P.t = 0; P.s0 = rw.snow || 0; rw.plough = 'working'; rw.sn0 = P.s0;
      const p0 = clamp(vs.reduce((s, v) => s + rwAlong(rw, v.x, v.y), 0) / vs.length, .8, rw.len - .8), up = p0 > 3.4, far = p0 < rw.len - 3.4, out = up ? -1 : 1; // first to the end behind them, if there is any, then all the way
      for (const v of vs) { const l = LANES[v.no % 3], P_ = (u, d = 0, r = 0) => { const q = rwPoint(rw, u, l + d); return r ? [q[0], q[1], r] : q; }, turn = (u, e) => [P_(u - e * .55, 0, .3), P_(u - e * .12, -.17, .13), P_(u + e * .1, -.17, .13), P_(u + e * .1, .17, .13), P_(u - e * .12, .17, .13), P_(u - e * .55, 0, .3)], w = [[v.x, v.y], P_(p0 + out * .7)]; if (up) w.push(...turn(.55, -1)); if (far) w.push(...turn(rw.len - .55, 1)); w.push(P_(p0 + (far ? .7 : -.7)), [v.x, v.y]); v.wp = corners(w.map(p => [p[0], p[1], p[2] || .4])); v.s = 0; v.state = 'drive'; v.busy = true; v.delay = v.no * .42; }
    } else if (P.st === 1 && !vs.every(v => v.state === 'ready')) { if (!P.c || P.c.length < 6) P.c = P.c ? [P.c[0], P.c[1], P.c[0], P.c[1], P.c[0], P.c[1]] : [9e3, -9e3, 9e3, -9e3, 9e3, -9e3]; for (const v of vs) { const k = v.no % 3, x = v.x + Math.cos(v.hdg) * .36, y = v.y + Math.sin(v.hdg) * .36; if (Math.abs(rwLat(rw, v.x, v.y) - LANES[k]) > .3) continue; const u = rwAlong(rw, x, y); P.c[k * 2] = Math.min(P.c[k * 2], u < 1 ? -2 : u); P.c[k * 2 + 1] = Math.max(P.c[k * 2 + 1], u > rw.len - 1 ? rw.len + 2 : u); }
      rw.clr = P.c; /* lane by lane, the stretch its blade has been over */ let done = 0; for (let k = 0; k < 6; k += 2) done += Math.max(0, Math.min(rw.len, P.c[k + 1]) - Math.max(0, P.c[k])); rw.snow = +Math.max(.04, P.s0 * (1 - done / 3 / rw.len)).toFixed(4);
    } else if (P.st === 1 && vs.every(v => v.state === 'ready')) { if (rw.user === -1) { rw.user = rw.next || 0; rw.next = 0; } rw.swept = st.time; rw.plough = 'none'; rw.clr = null; delete rw.sn0; rw.snow = .04; rw.snowed = false; rw.crfi = .5; g.emit({ type: 'ploughed', id: rw.id }); g.log('good', 'Runway ' + rw.names.join('/') + ' is plowed and open.'); for (const v of vs) { v.via = okTile(g, v.x, v.y, -1); sendHome(g, v.id); } g.x.plough = null; }
  }
  if (F) {
    F.t += dt; const a = g._ac.get(F.ac); if (!a || a.phase === 'turnaround' || F.t > 70) { for (const id of F.ids) { const v = g._veh.get(id); if (v) { v.via = okTile(g, v.x, v.y, -1); sendHome(g, id); } } g.x.fire = null; }
  }
}
