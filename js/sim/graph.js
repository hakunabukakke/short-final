// Taxi network: connectivity, runway connections, route search, smooth paths.
import { N, G, DIR, AIRCRAFT } from '../config.js';
import { idx, inMap, clamp, LEN } from './util.js';

const NN = N * N;
export const STRIP = 3;         // taxiway tiles this close to a runway end, in line with it, count as runway

// ---- runway geometry ---------------------------------------------------------------------------
// p = distance along the runway from its min corner, lat = offset from the centreline.
export const rwPoint = (rw, p, lat = 0) => rw.axis === 0 ? [rw.x + p, rw.y + 1.5 + lat] : [rw.x + 1.5 + lat, rw.y + p];
export const rwDir = rw => rw.active ? (rw.axis === 0 ? 2 : 3) : (rw.axis === 0 ? 0 : 1);       // DIR index of landing/takeoff heading
export const rwAlong = (rw, x, y) => rw.axis === 0 ? x - rw.x : y - rw.y;
export const qToP = (rw, q, act = rw.active) => act ? rw.len - q : q;        // q = distance past the landing threshold
export const DIR_ANG = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

export function graphOf(g) {
  const st = g.state;
  if (g._graph && g._graph.rev === st.mapRev) return g._graph;
  const gr = g._graph = { rev: st.mapRev, comp: new Int32Array(NN), conns: {}, cross: new Map(), strip: new Map(), linked: {} };
  const { ground, occ, objects } = st;
  const rws = []; for (const id in objects) if (objects[id].type === 'runway') rws.push(objects[id]);
  for (const rw of rws) {
    const list = gr.conns[rw.id] = [], H = rw.axis === 0;
    const isTaxi = (p, lat) => { const x = H ? rw.x + p : rw.x + 1 + lat, y = H ? rw.y + 1 + lat : rw.y + p; return inMap(x, y) && ground[idx(x, y)] === G.TAXI ? idx(x, y) : -1; };
    for (let p = 0; p < rw.len; p++) {
      const a = isTaxi(p, -2), b = isTaxi(p, 2);
      if (a >= 0) list.push({ t: a, p: p + .5, lat: 0, dir: H ? 3 : 2, end: 0 });
      if (b >= 0) list.push({ t: b, p: p + .5, lat: 0, dir: H ? 1 : 0, end: 0 });
      if (a >= 0 && b >= 0) { gr.cross.set(a * 4 + (H ? 1 : 0), { to: b, rw: rw.id }); gr.cross.set(b * 4 + (H ? 3 : 2), { to: a, rw: rw.id }); }
    }
    for (let l = -1; l <= 1; l++) {
      const a = isTaxi(-1, l), b = isTaxi(rw.len, l);
      if (a >= 0) list.push({ t: a, p: -.5, lat: l, dir: H ? 2 : 3, end: 1 });
      if (b >= 0) list.push({ t: b, p: rw.len + .5, lat: l, dir: H ? 0 : 1, end: 2 });
      for (let k = 1; k <= STRIP; k++) { const c = isTaxi(-k, l), d = isTaxi(rw.len - 1 + k, l); if (c >= 0) gr.strip.set(c, rw.id); if (d >= 0) gr.strip.set(d, rw.id); }
    }
  }
  // components
  const { comp } = gr; let nc = 0; const stack = [], hasRw = [false];
  const connTiles = new Set(); for (const id in gr.conns) for (const c of gr.conns[id]) connTiles.add(c.t);
  for (let i = 0; i < NN; i++) {
    if (ground[i] !== G.TAXI || comp[i]) continue;
    comp[i] = ++nc; stack.push(i); hasRw[nc] = false;
    while (stack.length) {
      const t = stack.pop(), x = t % N, y = (t / N) | 0; if (connTiles.has(t)) hasRw[nc] = true;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIR[d][0], ny = y + DIR[d][1]; let to = -1;
        if (inMap(nx, ny) && ground[idx(nx, ny)] === G.TAXI) to = idx(nx, ny); else { const c = gr.cross.get(t * 4 + d); if (c) to = c.to; }
        if (to >= 0 && !comp[to]) { comp[to] = nc; stack.push(to); }
      }
    }
  }
  gr.hasRw = hasRw;
  return gr;
}

// Middle tile behind the tail of a stand, or -1 when that is off the map.
export function standEntry(s) {
  const d = DIR[s.rot], n = s.w, cx = s.x + (n - 1) / 2, cy = s.y + (n - 1) / 2, k = (n + 1) / 2;
  const x = cx - d[0] * k, y = cy - d[1] * k;
  return inMap(x, y) ? idx(x, y) : -1;
}
export function standLinked(g, s) {
  const gr = graphOf(g), e = standEntry(s);
  return e >= 0 && g.state.ground[e] === G.TAXI && !!gr.hasRw[gr.comp[e]];
}
// Where the aircraft's centre comes to rest.
export function parkPoint(s, type) {
  const L = LEN(type), n = s.w; let gap = s.size === 'S' ? .12 : s.size === 'M' ? .35 : .55;
  if (gap + L > n - .05) gap = (n - L) / 2;
  const front = n / 2 - gap - L / 2, d = DIR[s.rot];
  return [s.x + n / 2 + d[0] * front, s.y + n / 2 + d[1] * front];
}

// ---- route search ------------------------------------------------------------------------------
// State = tile * 8 + mode * 4 + nose direction. mode 0 = rolling forward, 1 = being pushed back.
const SN = NN * 8, dist = new Float64Array(SN), prev = new Int32Array(SN), stamp = new Int32Array(SN); let stampN = 0;
let hk = new Float64Array(4096), hv = new Int32Array(4096), hn = 0;
function hpush(k, v) {
  if (hn >= hk.length) { const a = new Float64Array(hk.length * 2); a.set(hk); hk = a; const b = new Int32Array(hv.length * 2); b.set(hv); hv = b; }
  let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v;
}
function hpop() {
  const v = hv[0], k = hk[--hn], x = hv[hn]; let i = 0;
  for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; }
  hk[i] = k; hv[i] = x; return v;
}

/* starts: [{tile, dir, mode, cost}], goals: Map(tile -> fn(dir) => extra cost or -1). Returns {cost, tile, steps:[{t,dir,mode}]} or null.
   size: S|M|L of the mover (long aircraft need more straight pavement when pushed back). avoid: runway id that may not be crossed. */
export function route(g, starts, goals, size, avoid) {
  const gr = graphOf(g), { ground } = g.state, Q = g._q; FLOW = g.x.flow; stampN++; hn = 0;
  for (const s of starts) {
    const k = s.tile * 8 + (s.mode ? 4 : 0) + s.dir;
    if (stamp[k] === stampN && dist[k] <= s.cost) continue;
    stamp[k] = stampN; dist[k] = s.cost; prev[k] = -1; hpush(s.cost, k);
  }
  const tc = size === 'S' ? 1.2 : 2.6; let best = Infinity, bestK = -1; // corners cost enough that nobody turns round on a two-by-two block of taxiway

  while (hn) {
    const kk = hk[0], k = hpop(); if (kk > dist[k]) continue; if (kk >= best) break;
    const t = k >> 3, mode = (k >> 2) & 1, dir = k & 3, x = t % N, y = (t / N) | 0;
    if (!mode) { const gf = goals.get(t); if (gf) { const e = gf(dir); if (e >= 0 && kk + e < best) { best = kk + e; bestK = k; } } }
    const relax = (nk, c) => { if (stamp[nk] !== stampN || dist[nk] > c) { stamp[nk] = stampN; dist[nk] = c; prev[nk] = k; hpush(c, nk); } };
    if (mode) { // reverse
      for (let m = 0; m < 4; m++) {
        if (m === dir) continue; const nx = x + DIR[m][0], ny = y + DIR[m][1];
        if (!inMap(nx, ny)) continue; const nt = idx(nx, ny); if (ground[nt] !== G.TAXI || gr.strip.has(nt)) continue;
        let over = 0; for (let k = 1; k <= (size === 'L' ? 3 : size === 'M' ? 2 : 1); k++) { const tx = nx + DIR[m][0] * k, ty = ny + DIR[m][1] * k; if (inMap(tx, ty) && (ground[idx(tx, ty)] === G.RUNWAY || gr.strip.has(idx(tx, ty)))) over = 9; } // keep the tail off the runway
        relax(nt * 8 + 4 + ((m + 2) & 3), kk + 2.6 + over + (m === ((dir + 2) & 3) ? 0 : 1.2) + busy(Q, nt, m));
      }
      // Start rolling forward from here. Straight ahead is what a crew wants; turning on the spot is a last resort.
      const fx = x + DIR[dir][0], fy = y + DIR[dir][1], came = prev[k] >= 0;
      if (came && inMap(fx, fy) && ground[idx(fx, fy)] === G.TAXI) { const ft = idx(fx, fy); relax(ft * 8 + dir, kk + 3 + busy(Q, ft, dir)); }
      for (let d = 0; d < 4; d++) relax(t * 8 + d, kk + (d === dir ? 12 : 17));
    } else {
      for (let m = 0; m < 4; m++) {
        if (m === ((dir + 2) & 3)) continue; const nx = x + DIR[m][0], ny = y + DIR[m][1]; if (!inMap(nx, ny)) continue;
        let nt = idx(nx, ny), c = kk + 1 + (m === dir ? 0 : tc);
        if (ground[nt] !== G.TAXI) { const cr = gr.cross.get(t * 4 + m); if (!cr || cr.rw === avoid) continue; nt = cr.to; c += 11; }
        else if (gr.strip.has(nt)) c += 2.5;
        relax(nt * 8 + m, c + busy(Q, nt, m));
      }
    }
  }
  if (bestK < 0) return null;
  const steps = []; for (let k = bestK; k >= 0; k = prev[k]) steps.push({ t: k >> 3, dir: k & 3, mode: (k >> 2) & 1 });
  steps.reverse(); return { cost: best, tile: bestK >> 3, steps };
}
function busy(Q, t, m) { // prefer pavement nobody has claimed, avoid head-on claims, keep to the usual direction of travel
  const op = (m + 2) & 3; let c = FLOW[t] === op ? .4 : 0; const q = Q.get(t); if (!q) return c;
  for (const e of q) c += e.d === op ? 1.3 : .3;
  return c > 5 ? 5 : c;
}
let FLOW = {};

// ---- smooth paths ------------------------------------------------------------------------------
// wp: [[x, y, r], ...] corner points with a rounding radius. The sampled path is rebuilt from wp after loading.
export function compilePath(g, wp, type, rev) {
  const A = AIRCRAFT[type], taxi = A ? A.taxi : 3.6, dec = A ? 1.25 : 3.5, X = [], Y = [], VG = [], ground = g.state.ground;
  const P = []; for (const p of wp) { const l = P[P.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 1e-6) P.push(p); }
  if (P.length === 1) P.push([P[0][0] + 1e-4, P[0][1], 0]);
  const put = (x, y, v) => { const n = X.length; if (n && Math.hypot(x - X[n - 1], y - Y[n - 1]) < 1e-7) { VG[n - 1] = Math.min(VG[n - 1], v); return; } X.push(x); Y.push(y); VG.push(v); };
  const straight = (x0, y0, x1, y1) => {
    const L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(L / .3));
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n, tx = Math.floor(x), ty = Math.floor(y);
      const gt = inMap(tx, ty) ? ground[idx(tx, ty)] : 0;
      put(x, y, rev ? .8 : !A ? (gt === G.GRASS || gt === G.FIELD ? 1.7 : gt === G.RUNWAY ? 4 : taxi) : gt === G.RUNWAY ? 5 : taxi);
    }
  };
  let cx = P[0][0], cy = P[0][1];
  for (let i = 1; i < P.length - 1; i++) {
    const p = P[i], a = P[i - 1], b = P[i + 1];
    let ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1]; const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy); ux /= lu; uy /= lu; vx /= lv; vy /= lv;
    const th = Math.acos(clamp(ux * vx + uy * vy, -1, 1));
    if (th < .02 || th > 3.1) { straight(cx, cy, p[0], p[1]); cx = p[0]; cy = p[1]; continue; }
    const tn = Math.tan(th / 2), lim = Math.min(i === 1 ? lu : lu / 2, i === P.length - 2 ? lv : lv / 2), tl = Math.min((p[2] || .5) * tn, lim), r = tl / tn;
    const x0 = p[0] - ux * tl, y0 = p[1] - uy * tl; straight(cx, cy, x0, y0);
    const side = Math.sign(ux * vy - uy * vx), ox = x0 - uy * side * r, oy = y0 + ux * side * r, a0 = Math.atan2(y0 - oy, x0 - ox), n = Math.max(2, Math.ceil(th / .16));
    const v = !A ? 1.6 : rev ? .62 : Math.min(taxi, th < .7 ? taxi : .7 + .85 * r);
    for (let j = 0; j <= n; j++) { const an = a0 + side * th * j / n; put(ox + Math.cos(an) * r, oy + Math.sin(an) * r, v); }
    cx = p[0] + vx * tl; cy = p[1] + vy * tl;
  }
  straight(cx, cy, P[P.length - 1][0], P[P.length - 1][1]);
  const n = X.length, S = new Float64Array(n), V = new Float64Array(n);
  for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
  V[n - 1] = 0; for (let i = n - 2; i >= 0; i--) V[i] = Math.min(VG[i], Math.sqrt(V[i + 1] * V[i + 1] + 2 * dec * (S[i + 1] - S[i])));
  return { n, X: Float64Array.from(X), Y: Float64Array.from(Y), S, V, len: S[n - 1], i: 0 };
}
function seek(c, s) { let i = c.i; while (i > 0 && c.S[i] > s) i--; while (i < c.n - 2 && c.S[i + 1] <= s) i++; return (c.i = i); }
export function pointAt(c, s, out) { // extrapolates in a straight line past both ends
  const i = seek(c, s), d = c.S[i + 1] - c.S[i] || 1e-9, f = (s - c.S[i]) / d;
  out[0] = c.X[i] + (c.X[i + 1] - c.X[i]) * f; out[1] = c.Y[i] + (c.Y[i + 1] - c.Y[i]) * f; return out;
}
export function speedAt(c, s) { const i = seek(c, clamp(s, 0, c.len)), d = c.S[i + 1] - c.S[i] || 1e-9, f = clamp((s - c.S[i]) / d, 0, 1); return c.V[i] + (c.V[i + 1] - c.V[i]) * f; }

// Turn a list of tile steps into corner waypoints (collinear points dropped).
export function corners(pts) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (out.length && Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) < 1e-6) continue;
    if (i > 0 && i < pts.length - 1 && out.length) {
      const a = out[out.length - 1], b = pts[i + 1], c = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]), dt = (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]);
      if (Math.abs(c) < 1e-9 && dt > 0) continue;
    }
    out.push([+p[0].toFixed(4), +p[1].toFixed(4), p[2] || .5]);
  }
  return out;
}

// Which taxi tiles and runways a path covers: claims [{t,a,b,d}] and zones [{r,a,b}] with a..b in path distance.
const tmp = [0, 0];
// d > 0: the body of a long aircraft cuts corners by a tile, so those tiles are claimed as well.
export function annotate(g, c, from, to, d = 0) {
  const cut = new Map();
  const gr = graphOf(g), { ground, occ } = g.state, claims = [], zones = []; let lx = NaN, ly = NaN, lt = -1;
  const n = Math.max(1, Math.ceil((to - from) / .08));
  for (let k = 0; k <= n; k++) {
    const s = from + (to - from) * k / n; pointAt(c, s, tmp); const x = Math.floor(tmp[0]), y = Math.floor(tmp[1]);
    if (!inMap(x, y)) { lt = -1; lx = tmp[0]; ly = tmp[1]; continue; }
    const t = idx(x, y);
    if (ground[t] === G.TAXI) {
      const l = claims[claims.length - 1];
      const dx = tmp[0] - lx, dy = tmp[1] - ly, d = lx !== lx ? -1 : Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3);
      if (l && l.t === t && t === lt) { l.b = +s.toFixed(3); if (l.d < 0) l.d = d; }
      else claims.push({ t, a: +s.toFixed(3), b: +s.toFixed(3), d });
    }
    let r = 0; if (ground[t] === G.RUNWAY) r = occ[t]; else if (gr.strip.has(t)) r = gr.strip.get(t);
    if (r) { const z = zones[zones.length - 1]; if (z && z.r === r && s - z.b < .6) z.b = +s.toFixed(3); else zones.push({ r, a: +s.toFixed(3), b: +s.toFixed(3) }); }
    if (d > .7 && claims.length) {
      const ax = tmp[0], ay = tmp[1]; pointAt(c, s - d, tmp); const bx = tmp[0], by = tmp[1]; pointAt(c, s + d, tmp); const fx = tmp[0], fy = tmp[1]; tmp[0] = ax; tmp[1] = ay;
      for (let w = .25; w < .8; w += .25) { const mx = Math.floor(bx + (fx - bx) * w), my = Math.floor(by + (fy - by) * w); if (!inMap(mx, my)) continue; const m = idx(mx, my); if (m !== t && ground[m] === G.TAXI && !(cut.has(m) && cut.get(m).b === +s.toFixed(3))) { const e = cut.get(m); if (e) e.b = +s.toFixed(3); else cut.set(m, { t: m, a: +s.toFixed(3), b: +s.toFixed(3), d: claims[claims.length - 1].d }); } }
    }
    lt = t; lx = tmp[0]; ly = tmp[1];
  }
  for (const e of cut.values()) if (!claims.some(q => q.t === e.t)) { let k = claims.length; while (k > 0 && claims[k - 1].a > e.a) k--; claims.splice(k, 0, e); }
  return { claims, zones };
}
