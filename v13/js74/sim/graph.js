// Taxi network: connectivity, runway connections, route search, smooth paths.
import { hasBow } from './arc.js';
import { rampsOf } from './ramps.js';
import { N, G, AIRCRAFT, isHangar } from '../config.js';
import { idx, inMap, clamp, LEN } from './util.js';
import { D8, AXIS, dir8, turn8, rwOrg, rwAlong, rwLat, tilesOf, frameOf, face8, ang8, gaParts, isGaRamp } from './geom.js';

const NN = N * N;
export const STRIP = 3;         // taxiway tiles this close to a runway end, in line with it, count as runway

// ---- runway geometry ---------------------------------------------------------------------------
export { rwPoint, rwDir, rwAlong, rwLat, rwAng } from './geom.js';
export const qToP = (rw, q, act = rw.active) => act ? rw.len - q : q;        // q = distance past the landing threshold
export const standAng = s => ang8(face8(s.rot));

// ---- which taxiway tiles are joined ------------------------------------------------------------
// Bit d of links[t] is set when tile t is joined to its neighbour in heading d (0..7). Side by side is always joined. Corner to
// corner is joined when nothing but grass or concrete lies in the two corners between, or when a diagonal line runs into
// another taxiway; the short cut then replaces the square step beside it.
const CORNER = new Set([G.GRASS, G.FIELD, G.APRON, G.RUNWAY, G.STAND]);
// corner: tile -> quarters of it that a slanting piece runs over. taken: quarters covered by buildings that are turned 45 degrees.
export function tileLinks(ground, KIND, taken, corner = new Map()) {
  const links = new Uint8Array(NN), T = (x, y) => inMap(x, y) && ground[idx(x, y)] === KIND, list = [], put = (t, m) => corner.set(t, (corner.get(t) || 0) | m);
  const open = (t, m) => { const k = ground[t], q = taken && taken.get(t); return CORNER.has(k) ? !(q & m) : k === G.BUILDING && q !== undefined && !(q & m); }, side1 = d => d === 1 ? [12, 3] : [10, 5];
  for (let i = 0; i < NN; i++) if (ground[i] === KIND) { list.push(i); const x = i % N, y = (i / N) | 0; for (let d = 0; d < 8; d += 2) if (T(x + D8[d][0], y + D8[d][1])) links[i] |= 1 << d; }
  const side = (x, y, d) => { const [dx, dy] = D8[d]; return [ground[idx(x + dx, y)], ground[idx(x, y + dy)]]; };
  const pure = (x, y, d) => { if (!T(x, y) || !T(x + D8[d][0], y + D8[d][1])) return false; if (d > 3) { x += D8[d][0]; y += D8[d][1]; d -= 4; } const s = side(x, y, d), q = side1(d); return s[0] !== KIND && s[1] !== KIND && open(idx(x + D8[d][0], y), q[0]) && open(idx(x, y + D8[d][1]), q[1]); };
  const add = [], cut = [];
  for (const i of list) {
    const x = i % N, y = (i / N) | 0;
    for (const d of [1, 3]) { // each pair once: SE and SW
      const [dx, dy] = D8[d], nx = x + dx, ny = y + dy; if (!T(nx, ny)) continue;
      if (pure(x, y, d)) { add.push([x, y, d]); put(idx(nx, y), side1(d)[0]); put(idx(x, ny), side1(d)[1]); continue; }
      const s = side(x, y, d), a = s[0] === KIND, b = s[1] === KIND, q = side1(d); if (a === b || !(a ? open(idx(x, ny), q[1]) : open(idx(nx, y), q[0]))) continue;
      const back = pure(x - dx, y - dy, d), on = pure(nx, ny, d); if (!back && !on) continue;
      add.push([x, y, d]); put(a ? idx(x, ny) : idx(nx, y), a ? q[1] : q[0]); const sx = a ? nx : x, sy = a ? y : ny; if (back && on) { const p = T(2 * sx - x, 2 * sy - y), q = T(2 * sx - nx, 2 * sy - ny); if (p !== q) cut.push(p ? [nx, ny, sx, sy] : [x, y, sx, sy]); } else cut.push(back ? [x, y, sx, sy] : [nx, ny, sx, sy]); // a branch off a slanting line keeps the side it leaves by
    }
  }
  for (const [x, y, d] of add) { links[idx(x, y)] |= 1 << d; links[idx(x + D8[d][0], y + D8[d][1])] |= 1 << (d + 4); }
  for (const [x, y, a, b] of cut) { const d = dir8(a - x, b - y); links[idx(x, y)] &= ~(1 << d); links[idx(a, b)] &= ~(1 << ((d + 4) & 7)); }
  return { links, corner, list };
}

// Where taxiways meet a runway: {t, p, lat, dir (heading leaving the runway), end, main (the taxiway leads straight in)}
function connsOf(rw, ground, links, lanes) {
  const list = [], T = (x, y) => inMap(x, y) && ground[idx(x, y)] === G.TAXI && !lanes.has(idx(x, y)), A = AXIS[rw.axis], own = new Set(tilesOf(rw).map(([x, y]) => idx(x, y))), seen = new Set(), L = rw.len;
  for (const [x, y] of tilesOf(rw)) for (let k = 0; k < 8; k++) {
    const tx = x + D8[k][0], ty = y + D8[k][1]; if (!T(tx, ty)) continue; const t = idx(tx, ty); if (seen.has(t)) continue; seen.add(t);
    const cx = tx + .5, cy = ty + .5, p = rwAlong(rw, cx, cy), l = rwLat(rw, cx, cy);
    if (p < 0 || p > L) { // beyond an end: in line with it
      const e = p < 0 ? 1 : 2, d = (A.d + (e === 1 ? 4 : 0)) & 7, bx = tx - D8[d][0], by = ty - D8[d][1]; if (Math.abs(l) > 1.1 || !inMap(bx, by) || !own.has(idx(bx, by))) { if (rw.axis < 2) continue; } else { list.push({ t, p, lat: rw.axis < 2 ? Math.round(l) : 0, dir: d, end: e, main: true }); continue; }
    }
    const c = [];
    for (let d = 0; d < 8; d++) {
      const [dx, dy] = D8[d], nx = tx + dx, ny = ty + dy; if (!inMap(nx, ny) || !own.has(idx(nx, ny))) continue;
      if (d & 1 && !(CORNER.has(ground[idx(nx, ty)]) && CORNER.has(ground[idx(tx, ny)]))) continue;
      const dv = dx * A.v[0] + dy * A.v[1], du = dx * A.u[0] + dy * A.u[1]; if (dv * l > -1e-6) continue; const n = -l / dv, q = p + du * n; if (q < .45 || q > L - .45) continue;
      c.push({ t, p: q, lat: 0, dir: (d + 4) & 7, end: 0, main: !!(links[t] >> ((d + 4) & 7) & 1), sq: Math.abs(du) < 1e-6 });
    }
    const pick = c.filter(o => o.main); if (!pick.length) { const s = c.find(o => o.sq); if (s) pick.push(s); else if (c.length && links[t]) pick.push(c.find(o => !(o.dir & 1)) || c[0]); } list.push(...pick);
  }
  return list.sort((a, b) => a.p - b.p || a.t - b.t);
}

// The road of a curved terminal takes one road at a time: of a road that runs along beside it, only the link nearest its middle counts.
function joinBows(L, bow) {
  const out = []; for (const t of bow.keys()) for (let d = 0; d < 8; d++) if (L[t] >> d & 1) { const u = t + D8[d][0] + D8[d][1] * N; if (!bow.has(u)) out.push({ t, d, u }); }
  const ends = u => { let n = 0; for (let d = 0; d < 8; d++) if (L[u] >> d & 1 && !bow.has(u + D8[d][0] + D8[d][1] * N)) n++; return n; };
  while (out.length) { const G_ = [out.pop()]; for (let i = 0; i < G_.length; i++) for (let j = out.length - 1; j >= 0; j--) { const a = G_[i].u, b = out[j].u; if (Math.max(Math.abs(a % N - b % N), Math.abs(Math.floor(a / N) - Math.floor(b / N))) < 2) G_.push(out.splice(j, 1)[0]); }
    if (G_.length < 2) continue; const cx = G_.reduce((s, q) => s + q.u % N, 0) / G_.length, cy = G_.reduce((s, q) => s + Math.floor(q.u / N), 0) / G_.length, far = q => Math.hypot(q.u % N - cx, Math.floor(q.u / N) - cy) + (q.d & 1 ? .4 : 0) + (q.t + q.d) * 1e-6 - (ends(q.u) < 2 ? 3 : 0); G_.sort((a, b) => far(a) - far(b)); for (const q of G_.slice(1)) { L[q.t] &= ~(1 << q.d); L[q.u] &= ~(1 << (q.d + 4 & 7)); } }
}
export function graphOf(g) {
  const st = g.state;
  if (g._graph && g._graph.rev === st.mapRev) return g._graph;
  const { ground, objects } = st, { links, corner, list: taxis } = tileLinks(ground, G.TAXI, g._q4), roads = tileLinks(ground, G.ROAD, g._q4, corner);
  const lanes = new Set(); for (const id in objects) if (isGaRamp(objects[id])) { // the two lanes of a GA ramp lead along it and out at their mouths, nowhere else
    const P = gaParts(objects[id]); for (const L of [P.in, P.out]) L.forEach(([x, y], i) => { if (!inMap(x, y)) return; const t = idx(x, y); lanes.add(t); let keep = 0; for (const q of [L[i - 1] || [x - D8[P.d][0], y - D8[P.d][1]], L[i + 1]]) if (q) keep |= 1 << dir8(q[0] - x, q[1] - y); if (P.d & 1) for (const q of [L[i - 1] || [x - D8[P.d][0], y - D8[P.d][1]], L[i + 1]]) if (q && inMap(...q) && ground[idx(...q)] === G.TAXI) { const m = dir8(q[0] - x, q[1] - y); links[t] |= 1 << m; links[idx(...q)] |= 1 << (m + 4 & 7); } /* at 45 degrees the tiles between are the ramp's own */ const cut = links[t] & ~keep; links[t] &= ~cut; for (let m = 0; m < 8; m++) if (cut >> m & 1) links[idx(x + D8[m][0], y + D8[m][1])] &= ~(1 << ((m + 4) & 7)); });
  }
  // A tile that touches the taxiways on both its sides, for a stand at 45 degrees: straight off the corner into the stand, instead of round the square.
  const nips = new Map(), plain = links.slice(); for (const id in objects) { const o = objects[id]; if (!o.size || !(o.rot > 3)) continue; const t = standEntry(o); if (t < 0 || ground[t] !== G.TAXI) continue; const f = face8(o.rot), b = (f + 4) & 7, x = t % N + D8[b][0], y = Math.floor(t / N) + D8[b][1]; if (!inMap(x, y) || ground[idx(x, y)] !== G.TAXI || plain[t] !== (1 << ((b + 1) & 7) | 1 << ((b + 7) & 7))) continue; nips.set(t, { n: idx(x, y), b, f, s: [idx(t % N, y), idx(x, Math.floor(t / N))] }); }
  for (const [t, q] of nips) { links[t] |= 1 << q.b; links[q.n] |= 1 << q.f; }
  const bow = new Map(), bows = []; for (const id in objects) { const o = objects[id]; if (o.ka && hasBow(st, o)) { bows.push(o); for (const t of o.ka) bow.set(t, o); } } if (bows.length) joinBows(roads.links, bow);
  const sweeps = rampsOf(ground, roads.links, bow, bows); const gr = g._graph = { bow, bows, sweeps, lanes, nips, plain, both: new Map(), rev: st.mapRev, comp: new Int32Array(NN), conns: {}, cross: new Map(), door: new Map(), strip: new Map(), links, corner, taxis, roads: roads.links, roadList: roads.list };
  const rws = []; for (const id in objects) if (objects[id].type === 'runway') rws.push(objects[id]);
  if (rws.length > 1) { const seen = new Map(); for (const rw of rws) for (const [x, y] of tilesOf(rw)) { const t = idx(x, y), l = seen.get(t); if (!l) seen.set(t, [rw.id]); else { l.push(rw.id); gr.both.set(t, l); } } } // where runways cross
  for (const rw of rws) {
    const list = gr.conns[rw.id] = connsOf(rw, ground, links, lanes), own = new Set(tilesOf(rw).map(([x, y]) => idx(x, y))), at = new Set(list.map(c => c.t * 8 + c.dir));
    for (const c of list) { // straight over to the other side
      gr.door.set(c.t, (gr.door.get(c.t) || 0) | 1 << ((c.dir + 4) & 7)); // the tile with the holding line, and which way the runway is
      if (c.end) continue; const d = (c.dir + 4) & 7; let x = c.t % N + D8[d][0], y = ((c.t / N) | 0) + D8[d][1]; while (inMap(x, y) && own.has(idx(x, y))) { x += D8[d][0]; y += D8[d][1]; }
      if (inMap(x, y) && at.has(idx(x, y) * 8 + d)) gr.cross.set(c.t * 8 + d, { to: idx(x, y), rw: rw.id });
    }
    const o = rwOrg(rw), A = AXIS[rw.axis];
    for (const e of [0, rw.len]) { const cx = o[0] + A.u[0] * e, cy = o[1] + A.u[1] * e; for (let y = Math.floor(cy) - 5; y <= cy + 5; y++) for (let x = Math.floor(cx) - 5; x <= cx + 5; x++) { if (!inMap(x, y) || ground[idx(x, y)] !== G.TAXI) continue; const p = rwAlong(rw, x + .5, y + .5), q = e ? p - rw.len : -p; if (q > 0 && q < STRIP && Math.abs(rwLat(rw, x + .5, y + .5)) < 1.2) gr.strip.set(idx(x, y), rw.id); } }
  }
  // components
  const { comp } = gr; let nc = 0; const stack = [], hasRw = [false];
  const connTiles = new Set(); for (const id in gr.conns) for (const c of gr.conns[id]) connTiles.add(c.t);
  for (const i of taxis) {
    if (comp[i]) continue;
    comp[i] = ++nc; stack.push(i); hasRw[nc] = false;
    while (stack.length) {
      const t = stack.pop(), x = t % N, y = (t / N) | 0, m = links[t]; if (connTiles.has(t)) hasRw[nc] = true;
      for (let d = 0; d < 8; d++) {
        let to = -1; if (m >> d & 1) to = idx(x + D8[d][0], y + D8[d][1]); else { const c = gr.cross.get(t * 8 + d); if (c) to = c.to; }
        if (to >= 0 && !comp[to]) { comp[to] = nc; stack.push(to); }
      }
    }
  }
  gr.hasRw = hasRw;
  return gr;
}

// Middle tile behind the tail of a stand, or -1 when that is off the map.
export function standEntry(s) {
  if (s.tail !== undefined) return s.tail;
  const f = frameOf(s), k = f.n / 2 + f.step, x = Math.floor(f.cx - f.ux * k + 1e-6), y = Math.floor(f.cy - f.uy * k + 1e-6);
  return inMap(x, y) ? idx(x, y) : -1;
}
// The tile before the nose: where whoever parked itself on a GA ramp rolls on to.
export const ahead = s => { const [dx, dy] = D8[face8(s.rot)], x = s.x + dx, y = s.y + dy; return inMap(x, y) ? idx(x, y) : -1; };
export function standLinked(g, s) {
  const gr = graphOf(g), e = standEntry(s);
  if (s.par) { const q = ahead(s); if (q < 0 || !gr.lanes.has(q) || !gr.lanes.has(e) || !gr.hasRw[gr.comp[q]]) return false; } // a way in and a way out
  return e >= 0 && g.state.ground[e] === G.TAXI && !!gr.hasRw[gr.comp[e]];
}
// Where the aircraft's centre comes to rest.
export function parkPoint(s, type) {
  const L = LEN(type), F = frameOf(s), n = F.n; let gap = s.size === 'S' ? .12 : s.size === 'M' ? .35 : .55;
  if (s.par) gap = (n - L) / 2;
  if (isHangar(s)) gap = s.kind === 'ph' ? Math.max(.1, n - L - .1) : Math.max(.15, n - L - .34); // just inside the door, where one can see that it is home
  if (gap + L > n - .05) gap = (n - L) / 2;
  const front = n / 2 - gap - L / 2;
  return [F.cx + F.ux * front, F.cy + F.uy * front];
}

// ---- route search ------------------------------------------------------------------------------
// State = tile * 16 + mode * 8 + nose heading (0..7). mode 0 = rolling forward, 1 = being pushed back.
const SN = NN * 16, dist = new Float64Array(SN), prev = new Int32Array(SN), stamp = new Int32Array(SN); let stampN = 0;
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
const STEP = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2], TURN = [0, .4, 1, 2.6, 9];

/* starts: [{tile, dir, mode, cost}], goals: Map(tile -> fn(dir) => extra cost or -1). Returns {cost, tile, steps:[{t,dir,mode}]} or null.
   size: S|M|L of the mover (long aircraft need more straight pavement when pushed back). avoid: runway id that may not be crossed. */
// The way there; or another way (or another gate or runway as good), when that is not much longer, crosses no more runways, pushes back the same and meets fewer coming the other way.
let HEAD = 1.3; const LONGER = 8; // tiles, and an eighth of a turn counts as one: further round than this nobody goes to keep out of somebody's way, who has mostly gone by the time one gets there

const manner = r => { let len = 0, over = 0, back = 0; for (let i = 0; i < r.steps.length; i++) { const s = r.steps[i], p = r.steps[i - 1]; if (s.mode) back++; if (!p) continue; const dx = Math.abs(s.t % N - p.t % N), dy = Math.abs(((s.t / N) | 0) - ((p.t / N) | 0)); if (Math.max(dx, dy) > 1) over++; len += Math.hypot(dx, dy) + (s.mode || p.mode ? 0 : turn8(p.dir, s.dir)); } return { len, over, back }; };
export function route(g, starts, goals, size, avoid, own = 0) { // own: the aircraft asking, which may cross the pavement it is waiting on itself
  if (REL) { // with a look ahead at when every tile comes free: the way that gets there first, waits included
    const a = search(g, starts, goals, size, avoid, own); if (!a || a.steps.length < 8) return a; const A = manner(a); if (A.len <= 10) return a; const R = REL; REL = null; HEAD = 0; const z = search(g, starts, goals, size, avoid, own); HEAD = 1.3; REL = R; const Z = z && manner(z);
    return z && Z.len + LONGER < A.len ? { cost: z.cost + 12, tile: z.tile, steps: z.steps } : a;
  }
  let a = search(g, starts, goals, size, avoid, own); if (!a || a.steps.length < 8) return a; let A = manner(a);
  if (A.len > 10) { HEAD = 0; const z = search(g, starts, goals, size, avoid, own); HEAD = 1.3; const Z = z && manner(z); if (z && Z.len + LONGER < A.len) { a = { cost: z.cost + 12, tile: z.tile, steps: z.steps }; A = Z; } } // never on a grand tour of the field to keep out of the way: wait a moment instead
  HEAD = 3.5; const b = search(g, starts, goals, size, avoid, own); HEAD = 1.3; if (!b) return a;
  const B = manner(b); return B.over > A.over || B.back !== A.back || B.len > A.len + LONGER ? a : { cost: a.cost, tile: b.tile, steps: b.steps };
}
function search(g, starts, goals, size, avoid, own) {
  const P = g._park, shut = t => P && P.has(t) && P.get(t) !== own;
  const gr = graphOf(g), { ground } = g.state, { links } = gr, Q = g._q; FLOW = g.x.flow; CLOSING = g._rsv || null; SNOW = g.state.tsnow || null; stampN++; hn = 0;
  REL0 = Infinity; for (const s of starts) if (s.cost < REL0) REL0 = s.cost;
  for (const s of starts) {
    const k = s.tile * 16 + (s.mode ? 8 : 0) + s.dir;
    if (stamp[k] === stampN && dist[k] <= s.cost) continue;
    stamp[k] = stampN; dist[k] = s.cost; prev[k] = -1; hpush(s.cost, k);
  }
  const tc = size === 'S' ? 1.2 : 2.6; let best = Infinity, bestK = -1; // corners cost enough that nobody turns round on a two-by-two block of taxiway

  while (hn) {
    const kk = hk[0], k = hpop(); if (kk > dist[k]) continue; if (kk >= best) break;
    const t = k >> 4, mode = (k >> 3) & 1, dir = k & 7, x = t % N, y = (t / N) | 0, lk = links[t];
    if (!mode) { const gf = goals.get(t); if (gf) { const e = gf(dir); if (e >= 0 && kk + e < best) { best = kk + e; bestK = k; } } }
    const relax = (nk, c) => { if (stamp[nk] !== stampN || dist[nk] > c) { stamp[nk] = stampN; dist[nk] = c; prev[nk] = k; hpush(c, nk); } };
    if (mode) { // reverse
      const tail = (dir + 4) & 7;
      for (let m = 0; m < 8; m++) {
        const tn = turn8(tail, m); if (tn > 2 || !(lk >> m & 1)) continue; const nx = x + D8[m][0], ny = y + D8[m][1], nt = idx(nx, ny); if (gr.strip.has(nt) || shut(nt)) continue;
        let over = 0; for (let k = 1; k <= (size === 'L' ? 3 : size === 'M' ? 2 : 1); k++) { const tx = nx + D8[m][0] * k, ty = ny + D8[m][1] * k; if (inMap(tx, ty) && (ground[idx(tx, ty)] === G.RUNWAY || gr.strip.has(idx(tx, ty)))) over = Math.max(over, LOOK ? 24 : 9); else if (inMap(tx, ty) && ground[idx(tx, ty)] === G.STAND) { const o = g.state.objects[g.state.occ[idx(tx, ty)]]; if (o && o.aircraft) over = LOOK ? 90 : 26; } } // keep the tail off the runway, and out of whoever is parked straight behind
        if (gr.door.has(nt)) { const q = gr.door.get(nt), f = (m + 4) & 7; if (q >> f & 1 || q >> ((f + 1) & 7) & 1 || q >> ((f + 7) & 7) & 1) over = Math.max(over, 14); } // nor let it end up standing on the holding line
        relax(nt * 16 + 8 + ((m + 4) & 7), kk + 2.6 * STEP[m] + over + [0, .7, 1.2][tn] + busy(Q, nt, m, kk + 2.6));
      }
      // Start rolling forward from here. Straight ahead is what a crew wants; turning on the spot is a last resort.
      const came = prev[k] >= 0;
      if (came && lk >> dir & 1) { const ft = idx(x + D8[dir][0], y + D8[dir][1]); if (!shut(ft)) relax(ft * 16 + dir, kk + 3 + busy(Q, ft, dir, kk + 3)); }
      let sweep = 0; if (LOOK && size !== 'S') { const r = size === 'L' ? 2 : 1; for (let b = -r; b <= r && !sweep; b++) for (let a = -r; a <= r; a++) if (inMap(x + a, y + b) && ground[idx(x + a, y + b)] === G.STAND) { const o = g.state.objects[g.state.occ[idx(x + a, y + b)]]; if (o && o.aircraft && o.id !== LOOK) { sweep = 500; break; } } } // nose and tail would brush whoever is parked across the way
      for (let d = 0; d < 8; d++) if (d === dir || !(d & 1) || lk >> d & 1) relax(t * 16 + d, kk + (d === dir ? 12 : 17) + sweep); // the big ones would sweep whoever is parked across the way
    } else {
      if (gr.nips.size && gr.nips.has(t) && prev[k] >= 0 && !(prev[k] >> 3 & 1)) continue; // that bit of ramp is for its own stand, nobody cuts the corner over it
      for (let m = 0; m < 8; m++) {
        const tn = turn8(dir, m); if (tn > 3) continue; let c = kk + STEP[m] + TURN[tn] * tc, nt;
        if (!(lk >> m & 1)) { const cr = gr.cross.get(t * 8 + m); if (!cr || cr.rw === avoid) continue; nt = cr.to; c += 11 + Math.min(26, 4.5 * ((g._depLoad && g._depLoad.get(cr.rw) || 0) + (g._arrLoad && g._arrLoad.get(cr.rw) || 0))); } // across a busy runway: only when there is no other way worth taking
        else { nt = idx(x + D8[m][0], y + D8[m][1]); if (gr.strip.has(nt)) c += 2.5; }
        if (!shut(nt)) relax(nt * 16 + m, c + busy(Q, nt, m, c));
      }
    }
  }
  if (bestK < 0) return null;
  const steps = []; for (let k = bestK; k >= 0; k = prev[k]) steps.push({ t: k >> 4, dir: k & 7, mode: (k >> 3) & 1 });
  steps.reverse(); return { cost: best, tile: bestK >> 4, steps };
}
let REL = null, LOOK = 0, RELT = 0, REL0 = 0; const RV = 1.6;                      // when each tile comes free, seconds from now; when the one asking sets off; tiles a second
export function lookingAhead(rel, t0, fn, own = -1) { REL = rel; LOOK = own; RELT = t0; try { return fn(); } finally { REL = null; LOOK = 0; } }
function busy(Q, t, m, at) { // prefer pavement nobody has claimed, avoid head-on claims, keep to the usual direction of travel
  const f = FLOW[t]; let c = f !== undefined && turn8(f, m) > 2 ? .4 : 0; if (CLOSING && CLOSING.has(t)) c += 60; /* the crews are waiting for it: only when there is no other way */ if (SNOW && SNOW[t] >= 100) c += 60; /* nor through deep snow */ const q = Q.get(t); if (!q) return c;
  if (REL) { const r = REL.get(t); if (r > 0) { const w = (r - RELT) * RV - (at - REL0); if (w > 0) c += Math.min(w, 40); } let n = 0; for (const e of q) if (turn8(e.d, m) > 2) n++; return c + Math.min(n, 3) * .25; }
  if (!HEAD) return c; for (const e of q) c += turn8(e.d, m) > 2 ? HEAD : .3;
  return Math.min(c, HEAD > 2 ? 9 : 5);
}
let FLOW = {}, CLOSING = null, SNOW = null;

// ---- smooth paths ------------------------------------------------------------------------------
// wp: [[x, y, r], ...] corner points with a rounding radius. The sampled path is rebuilt from wp after loading.
export function compilePath(g, wp, type, rev) {
  const A = AIRCRAFT[type], taxi = A ? A.taxi : 3.6, dec = A ? 1.25 : 3.5, X = [], Y = [], VG = [], ground = g.state.ground;
  const want = i => { const p = P[i], a = P[i - 1], b = P[i + 1]; if (!a || !b) return 0; const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1], th = Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)); return th < .02 || th > 3.1 ? 0 : (p[2] || .5) * Math.tan(th / 2); }; // how much of its two sides a corner would like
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
    const tn = Math.tan(th / 2), w = A ? 0 : want(i), lim = A ? Math.min(i === 1 ? lu : lu / 2, i === P.length - 2 ? lv : lv / 2) : Math.min(lu * w / (w + want(i - 1)), lv * w / (w + want(i + 1))), tl = Math.min((A && !rev && th < .9 ? Math.max(p[2] || .5, 1.2) : p[2] || .5) * tn, lim), r = tl / tn;
    const x0 = p[0] - ux * tl, y0 = p[1] - uy * tl; straight(cx, cy, x0, y0);
    const side = Math.sign(ux * vy - uy * vx), ox = x0 - uy * side * r, oy = y0 + ux * side * r, a0 = Math.atan2(y0 - oy, x0 - ox), n = Math.max(2, Math.ceil(th / .16));
    const v = !A ? 1.6 : rev ? .62 : Math.min(taxi, th < .82 ? taxi : .7 + .85 * r);
    for (let j = 0; j <= n; j++) { const an = a0 + side * th * j / n; put(ox + Math.cos(an) * r, oy + Math.sin(an) * r, v); }
    cx = p[0] + vx * tl; cy = p[1] + vy * tl;
  }
  straight(cx, cy, P[P.length - 1][0], P[P.length - 1][1]);
  const n = X.length, S = new Float64Array(n), V = new Float64Array(n);
  for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
  // The runway is only for speed along it: straight over it, or onto it to line up, an aircraft keeps its taxi speed. Only the roll after a landing and a long way back along it are faster.
  if (A && !rev) for (let i = 1; i < n; i++) { if (VG[i] <= taxi) continue; let j = i; while (j < n - 1 && VG[j + 1] > taxi) j++; if (S[j] - S[i] <= 8) for (let k = i; k <= j; k++) VG[k] = taxi; i = j; }
  // A long aircraft is still turning until its tail is round, so it keeps the corner speed for that long. Big ones sweep wide and need not crawl.
  if (A && !rev) { const d = A.len / 18 * .4, up = Math.max(0, A.len / 18 - .8) * .2; for (let i = 0; i < n; i++) { let m = VG[i]; for (let j = i - 1; j >= 0 && S[i] - S[j] < d; j--) if (VG[j] < m) m = VG[j]; for (let j = i + 1; j < n && S[j] - S[i] < d; j++) if (VG[j] < m) m = VG[j]; V[i] = m < taxi ? Math.min(taxi, m + up) : VG[i]; } } else V.set(VG);
  // running integral of the line, for bodyAt
  const IX = new Float64Array(n), IY = new Float64Array(n); for (let i = 1; i < n; i++) { const h = (S[i] - S[i - 1]) / 2; IX[i] = IX[i - 1] + (X[i] + X[i - 1]) * h; IY[i] = IY[i - 1] + (Y[i] + Y[i - 1]) * h; }
  V[n - 1] = 0; for (let i = n - 2; i >= 0; i--) V[i] = Math.min(V[i], Math.sqrt(V[i + 1] * V[i + 1] + 2 * dec * (S[i + 1] - S[i])));
  return { n, X: Float64Array.from(X), Y: Float64Array.from(Y), S, V, IX, IY, len: S[n - 1], i: 0 };
}
function seek(c, s) { let i = c.i; while (i > 0 && c.S[i] > s) i--; while (i < c.n - 2 && c.S[i + 1] <= s) i++; return (c.i = i); }
export function pointAt(c, s, out) { // extrapolates in a straight line past both ends
  const i = seek(c, s), d = c.S[i + 1] - c.S[i] || 1e-9, f = (s - c.S[i]) / d;
  out[0] = c.X[i] + (c.X[i + 1] - c.X[i]) * f; out[1] = c.Y[i] + (c.Y[i + 1] - c.Y[i]) * f; return out;
}
const Q0 = [0, 0], Q1 = [0, 0], J = [0, 0];
function integral(c, s, q) { pointAt(c, s, q); const i = c.i, h = (s - c.S[i]) / 2; J[0] = c.IX[i] + (c.X[i] + q[0]) * h; J[1] = c.IY[i] + (c.Y[i] + q[1]) * h; }
// Where the body of something 2d long is, and which way it points, with its middle at s. The place is the mean of the line under it, and
// the rate of change of that mean is exactly the chord from end to end: so it always rolls the way it points and never slides sideways.
export function bodyAt(c, s, d, out) { integral(c, s + d, Q1); const x = J[0], y = J[1]; integral(c, s - d, Q0); out[0] = (x - J[0]) / (2 * d); out[1] = (y - J[1]) / (2 * d); out[2] = Math.atan2(Q1[1] - Q0[1], Q1[0] - Q0[0]); return out; }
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
// Where a way leads past the end of a runway without going onto it: [{ r, a, b, q, far }], how many tiles beyond the end, and which end (0 or 1).
export function endsOf(g, c) {
  const gr = graphOf(g); if (c.ends && c.endsRev === gr.rev) return c.ends; const out = [], { ground, occ } = g.state; let e = null, last = 0, ls = -9; c.endsRev = gr.rev; c.ends = out; if (!gr.strip.size) return out;
  for (let s = 0; s <= c.len; s += .08) { pointAt(c, s, tmp); const x = Math.floor(tmp[0]), y = Math.floor(tmp[1]); if (!inMap(x, y)) { e = null; continue; } const t = idx(x, y);
    if (ground[t] === G.RUNWAY) { if (e && s - e.b < .6) out.pop(); e = null; last = occ[t]; ls = s; continue; } const r = gr.strip.get(t); if (!r) { if (e && s - e.b > .6) e = null; continue; } if (last === r && s - ls < .6) { ls = s; continue; } // the way on or off the end itself
    const rw = g.state.objects[r]; if (!rw) continue; const p = rwAlong(rw, tmp[0], tmp[1]); if (e && e.r === r) { e.b = +s.toFixed(3); e.q = Math.max(e.q, p < 0 ? -p : p - rw.len); } else out.push(e = { r, a: +s.toFixed(3), b: +s.toFixed(3), q: p < 0 ? -p : p - rw.len, far: p > rw.len / 2 ? 1 : 0 }); }
  return out;
}
// Where the nose stops for a runway, along the path: just short of the edge of its last tile. Where the way in is slanted or still turning the painted line comes sooner: then z.n says.
// at(s): where the nose of this one really is when it has come s along, half: half its length.
export const noseAt = z => z.n !== undefined ? z.n : z.a - .38;
function short(gr, c, from, z, at, half) {
  let n = z.a - .38; if (n - half < from) return; const L = (gr.conns[z.r] || []).map(q => { const [dx, dy] = D8[(q.dir + 4) & 7], l = Math.hypot(dx, dy); return [q.t % N + .5, ((q.t / N) | 0) + .5, dx / l, dy / l]; }), p = at(n - half);
  const K = L.filter(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 2.4), over = p => K.some(([x, y, u, v]) => { const f = (p[0] - x) * u + (p[1] - y) * v; return f > .07 && f < 1.1 && Math.abs((p[1] - y) * u - (p[0] - x) * v) < .45; });
  for (let k = 0; k < 90 && over(at(n - half)); k++) { n -= .02; if (n - half < Math.max(0, from)) break; } if (n < z.a - .385) z.n = +n.toFixed(3);
}
export function annotate(g, c, from, to, d = 0, at = null, half = 0) {
  const cut = new Map();
  const gr = graphOf(g), { ground, occ } = g.state, claims = [], zones = []; let lx = NaN, ly = NaN, lt = -1;
  const n = Math.max(1, Math.ceil((to - from) / .08));
  for (let k = 0; k <= n; k++) {
    const s = from + (to - from) * k / n; pointAt(c, s, tmp); const x = Math.floor(tmp[0]), y = Math.floor(tmp[1]);
    if (!inMap(x, y)) { lt = -1; lx = tmp[0]; ly = tmp[1]; continue; }
    const t = idx(x, y);
    if (ground[t] === G.TAXI) {
      const l = claims[claims.length - 1];
      const dx = tmp[0] - lx, dy = tmp[1] - ly, d = lx !== lx || (Math.abs(dx) + Math.abs(dy)) < 1e-9 ? -1 : dir8(dx, dy);
      if (l && l.t === t && t === lt) { l.b = +s.toFixed(3); if (l.d < 0) l.d = d; }
      else { if (l && gr.nips.size) for (const [e, w] of [[l.t, t], [t, l.t]]) { const q = gr.nips.get(e); if (q && q.n === w) for (const m of q.s) if (!claims.some(c => c.t === m) && !cut.has(m)) cut.set(m, { t: m, a: +Math.max(from, s - .7).toFixed(3), b: +Math.min(to, s + .7).toFixed(3), d }); } /* the wings pass over the tiles on both sides */ claims.push({ t, a: +s.toFixed(3), b: +s.toFixed(3), d }); }
    }
    let r = 0; const hard = ground[t] === G.RUNWAY; if (hard) r = occ[t]; else if (gr.strip.has(t)) r = gr.strip.get(t);
    if (r) { const z = zones[zones.length - 1], two = gr.both.get(t), near = z && s - z.b < .6; if (near && two && two.includes(z.r)) r = z.r; else if (near && z.x && z.x.includes(r)) { z.r = r; delete z.x; } // on a crossing it is still on the runway it came along
      if (two && !(near && z.r === r)) { zones.push({ r, a: +s.toFixed(3), b: +s.toFixed(3), x: two }); } else if (z && z.r === r && s - z.b < .6) z.b = +s.toFixed(3); else zones.push({ r, a: +s.toFixed(3), b: +s.toFixed(3) }); if (hard) zones[zones.length - 1].h = 1; }
    if (d > .7 && claims.length) {
      const ax = tmp[0], ay = tmp[1]; pointAt(c, s - d, tmp); const bx = tmp[0], by = tmp[1]; pointAt(c, s + d, tmp); const fx = tmp[0], fy = tmp[1]; tmp[0] = ax; tmp[1] = ay;
      for (let w = .25; w < .8; w += .25) { const mx = Math.floor(bx + (fx - bx) * w), my = Math.floor(by + (fy - by) * w); if (!inMap(mx, my)) continue; const m = idx(mx, my); if (m !== t && ground[m] === G.TAXI && !(cut.has(m) && cut.get(m).b === +s.toFixed(3))) { const e = cut.get(m); if (e) e.b = +s.toFixed(3); else cut.set(m, { t: m, a: +s.toFixed(3), b: +s.toFixed(3), d: claims[claims.length - 1].d }); } }
    }
    lt = t; lx = tmp[0]; ly = tmp[1];
  }
  for (const e of cut.values()) if (!claims.some(q => q.t === e.t)) { let k = claims.length; while (k > 0 && claims[k - 1].a > e.a) k--; claims.splice(k, 0, e); }
  const real = zones.filter(z => z.h); for (const z of real) { delete z.x; delete z.h; if (at) short(gr, c, from, z, at, half); } return { claims, zones: real }; // passing behind the end of a runway is not going onto it: see endsOf
}
