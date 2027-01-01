// Building, demolishing, land, and everything derived from the map (gates, links, road access, names).
import { era } from '../eras.js';
import { tooSteep } from './vale.js';
import { padBusy } from './heli.js';
import { N, BORDER, PARCEL, G, DIR, AIRCRAFT, ITEMS, LOOK, LOOK_ON, LEVELS, RWY_UPGRADES, UPGRADES, rwyFt, isHangar, showColours } from '../config.js';
import { idx, inMap, clamp, money } from './util.js';
import { graphOf, tileLinks, standEntry, standLinked, parkPoint } from './graph.js';
import { isGaRamp, rampW, setTail, AXIS, D8, UNIT, tilesOf, diagTiles, rwLat, rwOrg, rwPoint, rwAlong, isDiag, isSlant, face8, sizeD, boxD, quartersD, insideD, centreOf, frameOf, ringD, cornersOf, sharesWall, cornerGap, stubGap, linkPoints, gapStyles, gapTiles, gaParts } from './geom.js';
import { nameTaxiways } from './signs.js';
import { flow$, build$ } from './economy.js';
import { laneOf, laneOk } from './deice.js';
import { findCrossings, mayCross } from './cross.js';
import { unclear, regate, runwayFits } from './aircraft.js';
import { sendHome } from './vehicles.js';
import { vPath } from './vehicles.js';
import { news } from './news.js';
import { isArc, insideArc, arcAt, arcBox, arcRing, arcEnds, arcPoint } from './arc.js';

const HOUSE = 15000, FARM = 6000, TREE = 200;
export const kindOf = o => { const I = ITEMS[o.type]; return !I ? o.type : I.tonnes ? 'fuel' : I.terminal ? 'term' : I.concourse ? 'concourse' : I.spaces ? 'lot' : o.type; };
const isRoad = v => v === G.ROAD || v === G.HIGHWAY;
export function ownedAt(st, x, y) { const px = Math.floor((x - BORDER) / PARCEL), py = Math.floor((y - BORDER) / PARCEL); return x >= BORDER && y >= BORDER && px < 5 && py < 5 && st.owned[py * 5 + px] === 1; }
const clearCost = s => !s ? 0 : s >= 20 && s < 30 ? HOUSE : s >= 30 && s < 35 ? FARM : TREE;

// The flight school: the side its buildings are on, where the road goes.
export const houseSide = o => (o.rot + 1) & 3;
// Tiles touching a footprint. rot = only that side (0..3), -1 = all four sides.
export function touching(o, rot) {
  if (isArc(o)) return arcRing(o, rot >= 0).filter(([x, y]) => inMap(x, y)).map(([x, y]) => idx(x, y));
  if (isDiag(o)) return ringD(o, rot).filter(([x, y]) => inMap(x, y)).map(([x, y]) => idx(x, y));
  if (o.axis > 1) { const own = new Set(tilesOf(o).map(([x, y]) => idx(x, y))), out = new Set(); for (const [x, y] of tilesOf(o)) for (const d of DIR) if (inMap(x + d[0], y + d[1])) { const t = idx(x + d[0], y + d[1]); if (!own.has(t)) out.add(t); } return [...out]; }
  const out = []; const side = (r) => { if (r === 0) for (let y = o.y; y < o.y + o.h; y++) put(o.x + o.w, y); if (r === 1) for (let x = o.x; x < o.x + o.w; x++) put(x, o.y + o.h); if (r === 2) for (let y = o.y; y < o.y + o.h; y++) put(o.x - 1, y); if (r === 3) for (let x = o.x; x < o.x + o.w; x++) put(x, o.y - 1); };
  const put = (x, y) => { if (inMap(x, y)) out.push(idx(x, y)); }; if (rot >= 0) side(rot); else for (let r = 0; r < 4; r++) side(r); return out;
}

// Quarters of tiles covered by buildings that are turned 45 degrees, per game state: tile -> mask. skip: leave one building out.
const TAKEN = new WeakMap(), takenOf = st => TAKEN.get(st) || new Map();
function takeQuarters(st, skip) { const m = new Map(); for (const id in st.objects) { const o = st.objects[id]; if (o.id === skip || o.par) continue; if (isSlant(o)) { for (const [x, y, q] of quartersD(o)) if (inMap(x, y)) m.set(idx(x, y), (m.get(idx(x, y)) || 0) | q); } else if (o.cut) for (const t of o.cut) m.set(t, 15); } TAKEN.set(st, m); return m; }
// Straight and angled wings that share a corner are joined there, as long as nothing else stands in the wedge between them.
let MV = 0; // the one that is being moved: where it stands now does not count
const wings = (g, o) => [...(g._byKind.term || []), ...(g._byKind.concourse || [])].filter(p => p !== o && p.id !== o.id && p.id !== MV);
function linkOf(st, o, p) {
  if (isArc(o) || isArc(p)) return arcJoin(st, o, p);
  const C = cornerGap(o, p) || stubGap(o, p); if (!C) return null; style: for (const L of gapStyles(o, p, C)) {
    const l = gapTiles(L); for (const [x, y] of l) { if (!inMap(x, y)) continue style; const t = idx(x, y), v = st.ground[t], w = st.occ[t]; if (v !== G.GRASS && v !== G.FIELD && v !== G.APRON && !(w && (w === o.id || w === p.id))) continue style; }
    for (const id in st.objects) { const q = st.objects[id]; if (q === p || q.id === o.id || q.id === MV || !isSlant(q) || q.x > L.x + 4 || q.y > L.y + 4 || q.x + q.w < L.x - 4 || q.y + q.h < L.y - 4) continue; for (let r = .5; r < L.r; r += .45) for (const t of [.12, .5, .88]) { const a = (L.k + t) * Math.PI / 4; if (insideD(q, L.x + Math.cos(a) * r, L.y + Math.sin(a) * r)) continue style; } if (L.s) for (const u of [.15, .5, .85]) for (const v of [.1, .4, .7, .9]) { const a = L.s.da + L.s.dA * (L.s.dA > 1 ? v : u), b = L.s.db + L.s.dB * (L.s.dA > 1 ? u : v); if (insideD(q, (a - b) / 2, (a + b) / 2)) continue style; } }
    return { ...L, a: o.id || 0, b: p.id, tiles: l };
  } return null;
}
// A curved piece joins what its ends lie flat against. A straight or angled concourse may also run into its curved side, square on: a bit more of the
// same wing (s) fills the gap that the curve leaves. The kerb side of a curved terminal takes nobody.
const flush = ([p, q], [r, s]) => { const x = q[0] - p[0], y = q[1] - p[1], l = Math.hypot(x, y), k = t => ((t[0] - p[0]) * x + (t[1] - p[1]) * y) / l, off = t => Math.abs((t[0] - p[0]) * y - (t[1] - p[1]) * x) / l; if (off(r) > .02 || off(s) > .02) return 0; return Math.min(l, Math.max(k(r), k(s))) - Math.max(0, Math.min(k(r), k(s))); };
function arcJoin(st, o, p) {
  const L = { j: 1, a: o.id || 0, b: p.id, tiles: [], q: new Map() }, sides = q => { if (isArc(q)) return arcEnds(q); const K = cornersOf(q); return K.map((c, i) => [c, K[(i + 1) & 3]]); };
  for (const u of sides(o)) for (const v of sides(p)) if (flush(u, v) > Math.min(Math.hypot(u[1][0] - u[0][0], u[1][1] - u[0][1]), Math.hypot(v[1][0] - v[0][0], v[1][1] - v[0][1])) - .05) return L; if (isArc(o) && isArc(p)) return null;
  const A = isArc(o) ? o : p, w = A === o ? p : o; if (!ITEMS[w.type].concourse || Math.hypot(centreOf(w)[0] - A.ax, centreOf(w)[1] - A.ay) > 18) return null; const arcs = [A]; for (const id in st.objects) { const q = st.objects[id]; if (isArc(q) && q !== A && q.id !== A.id && q.id !== MV) arcs.push(q); }
  const [cx, cy] = centreOf(w), dg = isDiag(w), wd = dg ? w.dA * UNIT : w.w, hd = dg ? w.dB * UNIT : w.h, a0 = (wd > hd ? 0 : Math.PI / 2) + (dg ? Math.PI / 4 : 0), len = Math.max(wd, hd) / 2, half = Math.min(wd, hd) / 2;
  for (const s of [1, -1]) {
    const ux = Math.cos(a0) * s, uy = Math.sin(a0) * s, ex = cx + ux * len, ey = cy + uy * len, lim = 1.38; let mine = 0, lo = 9, hi = 0, ok = true; /* as far as two of the fillers reach */ const T = new Map();
    for (const k of [-.94, -.5, 0, .5, .94]) { let hit = null, d = .02; for (; d <= lim && !hit; d += .04) { const x = ex + ux * d - uy * half * k, y = ey + uy * d + ux * half * k; hit = arcs.find(q => insideArc(q, x, y)); if (!hit) T.set(idx(Math.floor(x), Math.floor(y)), [Math.floor(x), Math.floor(y)]); } if (!hit) { ok = false; break; } lo = Math.min(lo, d); hi = Math.max(hi, d); if (hit === A) mine++; }
    if (!ok || mine < 2 || lo > .82) continue; const P = arcAt(A, ex + ux * (lo + .3), ey + uy * (lo + .3)), out = P.f > .5, r = Math.hypot(ex - A.ax, ey - A.ay), along = -((ex - A.ax) * ux + (ey - A.ay) * uy) / r * (out ? 1 : -1); if (along < .8 || !out && ITEMS[A.type].terminal) continue;
    for (const [t, [x, y]] of T) { if (!inMap(x, y)) { ok = false; break; } const v = st.ground[t], c = st.occ[t]; if (c && (c === o.id || c === p.id || isArc(st.objects[c]))) continue; if (v !== G.GRASS && v !== G.FIELD && v !== G.APRON) { ok = false; break; } L.tiles.push([x, y]); L.q.set(t, 15); }
    if (!ok) { L.tiles = []; L.q.clear(); continue; } const k = UNIT / 2, br = w.type === 'concourse_s'; L.w = w.id || 0; L.s = { m: 'sstub' + (br ? 'b' : ''), r: (dg ? 1 : 0) + (wd > hd ? 0 : 2), x: ex + ux * k, y: ey + uy * k }; if (hi > .7) L.s.more = [ex + ux * k * 3, ey + uy * k * 3]; return L;
  } return null;
}
function findLinks(g) {
  const st = g.state, W = [...(g._byKind.term || []), ...(g._byKind.concourse || [])], T = TAKEN.get(st); g._links = []; for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) { const L = linkOf(st, W[i], W[j]); if (L) g._links.push(L); }
  { const S = new Set(); for (const L of g._links) if (L.j && L.s) { const k = L.w + '|' + L.s.x.toFixed(2) + '|' + L.s.y.toFixed(2); if (S.has(k)) L.s = null; else S.add(k); } } // a wing that runs into the seam between two curved pieces is joined to both, but the gap is filled once
  for (const L of g._links) for (const [x, y] of L.tiles) { L.q ||= new Map(); const t = idx(x, y); if (st.scen[t]) st.scen[t] = 0; if (L.j) { T.set(t, 15); continue; } let m = 0; linkPoints(L, .14, .1, (px, py) => { if (Math.floor(px) === x && Math.floor(py) === y) m |= 1 << ((px + py > x + y + 1 ? 1 : 0) + (py - px > y - x ? 2 : 0)); }); L.q.set(t, m); T.set(t, (T.get(t) || 0) | m); }
}
export const normRot = (I, rot) => { rot = int(rot) || 0; const n = I.rots || 1; if (I.diag && rot > 3 && rot < 8) return 4 + (rot - 4) % n; return (rot % n + n) % n; };

// ---- GA ramps ------------------------------------------------------------------------------------
// The ramp is what is built, moved and pulled down. Its six spots are little stands of their own, laid out again from the ramp whenever something changes.
export const kidsOf = (g, o) => Object.values(g.state.objects).filter(s => s.par === o.id);
export const wholeOf = (st, o) => o && o.par && st.objects[o.par] || o;
function ramps(g) {
  const st = g.state, O = st.objects; let any = false; for (const id in O) { const o = O[id]; if (isGaRamp(o)) any = true; else if (o.par && !isGaRamp(O[o.par])) delete O[id]; } if (!any) return;
  for (const id in O) {
    const o = O[id]; if (!isGaRamp(o)) continue; const P = gaParts(o), kids = kidsOf(g, o), lay = ([x, y], k, id) => { const t = idx(x, y); st.ground[t] = k; st.occ[t] = id; st.scen[t] = 0; st.look[t] = 0; }; for (const p of [...P.in, ...P.out]) lay(p, G.TAXI, o.id); if (P.isle) lay(P.isle, G.BUILDING, o.id);
    P.spots.forEach(([x, y], k) => { let s = kids.find(q => q.k === k); if (!s) { const i = newId(g); s = O[i] = { id: i, type: 'gaspot', par: o.id, k, x, y, w: 1, h: 1, rot: 0, builtAt: o.builtAt, paid: 0, size: 'S', kind: 'ga', gate: false, linked: false, aircraft: 0, bridge: 0, code: '' }; } s.x = x; s.y = y; s.rot = P.face & 1 ? 4 + (P.face - 1) / 2 : P.face / 2; if (P.face & 1) Object.assign(s, { da: x + y, db: y - x - 1, dA: 2, dB: 2 }); else { delete s.da; delete s.db; delete s.dA; delete s.dB; } s.kind = o.type === 'school' ? 'sch' : 'ga'; if (o.shut) s.shut = 1; else delete s.shut; lay([x, y], G.STAND, s.id); });
  }
}

// ---- derived state -----------------------------------------------------------------------------
const join = (g, s) => { delete s.wk; setTail(s, t => g.state.ground[t] === G.TAXI, N); delete s.wl; const flat = flatGate(g.state, s, s.kind), cg = !flat && cornerGate(g.state, s, s.kind), W = !flat && !cg && wallGate(g.state, s, s.kind); s.gate = flat || cg || !!W; if (W) { delete s.cg; s.wk = [1, 2, 3][W.d]; if (W.n > 1) s.wl = W.n; } else if (cg) s.cg = 1; else { delete s.cg; if (s.gate && s.kind === 'pax' && s.size !== 'S' && arcGate(g.state, s)) s.wk = 1; } return s.linked = standLinked(g, s); };
// Which way could this stand face so that its tail meets a taxiway to a runway? Its own way first, then a quarter turn, then right round. -1 when none does.
export function wayOut(g, s) {
  if (s.par) return join(g, s) ? s.rot : -1;
  const r0 = s.rot, base = r0 & 4; let r = -1; for (const k of [0, 1, 3, 2]) { s.rot = base | (r0 + k & 3); if (join(g, s)) { r = s.rot; break; } } s.rot = r0; join(g, s); return r;
}
// Light stands and private ramps have no front that matters: one that is empty and cut off, with a taxiway along another side, turns round by itself.
export function turnRound(g, s) {
  if (s.par || s.linked || s.aircraft || s.gate || s.w !== s.h || !(s.size === 'S' || s.kind === 'ga')) return false; const r = wayOut(g, s); if (r < 0) return false; s.rot = r; join(g, s); return true;
}
function roadsIn(ground, RL) { // every road tile that is joined to the highway
  const seen = new Uint8Array(N * N), q = []; for (let i = 0; i < N * N; i++) if (ground[i] === G.HIGHWAY) { seen[i] = 1; q.push(i); }
  for (let i = 0; i < q.length; i++) { const x = q[i] % N, y = (q[i] / N) | 0; for (let d = 0; d < 8; d++) { const nx = x + D8[d][0], ny = y + D8[d][1]; if (!inMap(nx, ny)) continue; const t = idx(nx, ny); if (seen[t] || ground[t] !== G.ROAD || (ground[q[i]] === G.ROAD ? !(RL[q[i]] >> d & 1) : d & 1)) continue; seen[t] = 1; q.push(t); } } return seen;
}
// Private ramps at an angle used to take twice the ground of straight ones. Once nobody is on it or on the way, an old one gives back what is too much, at the nose and on one side.
export function trimRamps(g) {
  const st = g.state; let n = 0; for (const id in st.objects) { const o = st.objects[id]; if (o.type !== 'ramp_m' || !isDiag(o) || o.dA !== 4 || o.dB !== 4 || o.aircraft) continue;
    const k = o.rot & 3, was = tilesOf(o); Object.assign(o, boxD(o.type, o.rot, o.da + (k === 2 ? 1 : 0), o.db + (k === 3 ? 1 : 0))); const own = new Set(tilesOf(o).map(([x, y]) => idx(x, y)));
    for (const [x, y] of was) { const t = idx(x, y); if (!own.has(t) && st.occ[t] === o.id) { st.occ[t] = 0; st.ground[t] = G.GRASS; } } n++; }
  if (n) { st.mapRev++; refresh(g); } return n;
}
export function refresh(g) {
  ramps(g); const st = g.state, { ground, occ, objects } = st, K = {}, add = (k, o) => (K[k] || (K[k] = [])).push(o); g._rws = []; g._stands = [];
  for (const id in objects) { const o = objects[id], I = ITEMS[o.type]; if (o.type === 'runway') g._rws.push(o); else if (I.size) g._stands.push(o); else { add(o.type, o); const k = kindOf(o); if (k !== o.type) add(k, o); add('any', o); } }
  g._byKind = K; g._graph = null; g._q4 = takeQuarters(st); g._wall = new Set(); for (const o of K.any || []) if (isSlant(o) && !o.par) for (const [x, y] of quartersD(o)) if (inMap(x, y) && occ[idx(x, y)] !== o.id) g._wall.add(idx(x, y));
  // Roads joined to the highway
  const RL = graphOf(g).roads;
  if (st.shutT) { st.shutT = st.shutT.filter(t => ground[t] === G.TAXI); if (!st.shutT.length) st.shutT = undefined; } if (!g.x.orders || !g.x.orders.length) g._rsv = rsv(g);
  const seen = roadsIn(ground, RL);
  const joined = l => l.some(t => seen[t]), any = l => l.some(t => isRoad(ground[t]));
  for (const id in objects) {
    const o = objects[id], I = ITEMS[o.type]; if (!I || o.type === 'runway' || I.size) continue; o.ok = true; o.issue = null;
    if (I.terminal) { const f = touching(o, o.rot); if (!joined(f)) { o.ok = false; o.issue = any(f) ? 'No road to the highway' : 'The front needs a road'; } }
    else if (I.spaces || o.type === 'hotel' || o.type === 'corp' || o.type === 'fbo' || o.type === 'lounge') { const f = touching(o, -1); if (!joined(f)) { o.ok = false; o.issue = any(f) ? 'No road to the highway' : 'Must touch a road'; } }
    else if (o.type === 'school') { const f = touching(o, houseSide(o)); if (!joined(f)) { o.ok = false; o.issue = any(f) ? 'No road to the highway' : 'The side with the buildings needs a road'; } }
    else if (I.concourse) { o.ok = false; o.issue = I.train ? 'No train to a terminal: put a station against one' : 'Must touch a working terminal, or a train station that goes to one'; }
    else if (I.lane && !laneOk(st, o)) { o.ok = false; o.issue = 'The taxiway has to run on at both ends'; }
  }
  g._iceT = new Set((K.deice || []).flatMap(o => laneOf(o).map(([x, y]) => idx(x, y)))); findLinks(g); { let more = true; const R = g._links.filter(L => L.j && !L.s && ITEMS[objects[L.a].type].terminal && ITEMS[objects[L.b].type].terminal); while (more) { more = false; for (const L of R) { const a = objects[L.a], b = objects[L.b]; if (a.ok !== b.ok) { a.ok = b.ok = true; a.issue = b.issue = null; more = true; } } } } /* curved terminals built end to end share one road */ const cq = (K.term || []).filter(o => o.ok), take = o => { if (o && !o.ok && ITEMS[o.type] && ITEMS[o.type].concourse) { o.ok = true; o.issue = null; cq.push(o); } };
  const trains = g._trains = (K.concourse || []).filter(o => o.type === 'apm'); let rode = false; // one line under the field: whoever gets to one station gets to them all
  for (let i = 0; i < cq.length; i++) { const c = cq[i]; if (c.type === 'apm' && !rode) { rode = true; trains.forEach(take); } for (const L of g._links) if (L.a === c.id) take(objects[L.b]); else if (L.b === c.id) take(objects[L.a]); if (isDiag(c)) for (const o of K.concourse || []) if (isDiag(o) && sharesWall(o, c)) take(o); if (!isArc(c)) for (const t of touching(c, -1)) if (!isArc(objects[occ[t]])) take(objects[occ[t]]); }
  for (const s of g._stands) { join(g, s); turnRound(g, s); if (s.kind === 'cargo') { s.ok = !!K.warehouse; s.issue = s.ok ? null : 'Needs a cargo warehouse on the field'; } }
  findCrossings(g); nameRunways(g._rws, g.state.rwn); codeStands(g); try { nameTaxiways(g); } catch (e) { console.warn('signs', e); g._signs = []; }
  const sec = 1 + .2 * (st.upgrades.security || 0); let cap = 0; for (const o of K.term || []) if (o.ok) cap += ITEMS[o.type].cap; for (const o of K.concourse || []) if (o.ok) cap += ITEMS[o.type].cap || 0; g._termCap = Math.round(cap * sec);
  g._spaces = 0; for (const o of K.lot || []) if (o.ok) g._spaces += ITEMS[o.type].spaces; const nt = (K.tower || []).length, nl = (K.tower_l || []).length; g._towers = nt + nl * 2; g._moveCap = 2 + (nt ? 9 + (nt - 1) * 4 : 0) + nl * 14;
  st.fuel.cap = (K.fuel || []).reduce((s, o) => s + ITEMS[o.type].tonnes, 0); if (st.fuel.tonnes > st.fuel.cap) st.fuel.tonnes = st.fuel.cap;
  let tx = 0, rd = 0, ap = 0, tr = 0, lt = 0, fl = 0; for (let i = 0; i < N * N; i++) { const v = ground[i], lk = st.look[i]; if (lk) { if (LOOK_ON[lk] !== v || st.occ[i] || lk > 3 && st.scen[i]) st.look[i] = 0; else if (lk === 1) lt++; else if (lk === 4) fl++; } if (v === G.TAXI) tx++; else if (v === G.ROAD) rd++; else if (v === G.APRON) { ap++; st.under[i] = Math.max(1, st.look[i]); } if (st.scen[i] >= 1 && st.scen[i] <= 12 && ownedAt(st, i % N, (i / N) | 0)) tr++; }
  g._lineUpkeep = tx * ITEMS.taxi.upkeep + rd * ITEMS.road.upkeep + ap * ITEMS.apron.upkeep + lt * (ITEMS.taxi_g.upkeep - ITEMS.taxi.upkeep) + fl * ITEMS.flowers.upkeep; let charm = Math.min(1.5, fl / 30); for (const id in objects) charm += ITEMS[objects[id].type].charm || 0; g._decor = Math.min(4, charm) + Math.min(3, tr / 60) + Math.min(3, (K.park || []).length * .5) + Math.min(4, (K.guardian || []).length * 2); g._cargoF = (K.warehouse || []).length ? 1 : .4;
}
// The front tile row of the international terminal is an open kerb deck: no jet bridge can start there.
const frontRow = (o, t) => { const x = t % N, y = (t / N) | 0; return o.rot === 0 ? x === o.x + o.w - 1 : o.rot === 1 ? y === o.y + o.h - 1 : o.rot === 2 ? x === o.x : y === o.y; };
// The bridge's fixed end stands one tile to the left of the nose line (see bridge() in tools/bake/models_world.py), so that is
// where the building has to be.
const bridgeTile = s => { const d = DIR[s.rot], k = (s.w + 1) / 2, x = s.x + (s.w - 1) / 2 + d[0] * k + d[1], y = s.y + (s.h - 1) / 2 + d[1] * k - d[0]; return inMap(x, y) ? [idx(x, y)] : []; };
// A turned stand needs a turned building: the wall has to lie flat against its nose line where the bridge starts.
function gateD(st, s) {
  return [0, .13].some(e => gateAt(st, s, e)); // the bridge may stand just past the end of a wing
}
function gateAt(st, s, e) {
  const F = frameOf(s), k = (s.size === 'L' ? 1.25 : .8) - e, f = F.n / 2 + .3, x = F.cx + F.ux * f + F.uy * k, y = F.cy + F.uy * f - F.ux * k; for (const id in st.objects) { const o = st.objects[id], I = ITEMS[o.type]; if (!isDiag(o) || !I || !(I.concourse || I.terminal) || !o.ok || !insideD(o, x, y)) continue; if (I.concourse) return true; if (face8(o.rot) === ((face8(s.rot) + 4) & 7)) return false; const T = frameOf(o); return !(o.type === 'term_l' && T.n / 2 - ((x - T.cx) * T.ux + (y - T.cy) * T.uy) < 1.1); } return false;
}
// A stand that looks at a curved wall: a corridor runs from the bridge back to wherever the wall is there (walk_m and walk_l in tools/bake/models_arc.py)
function arcGate(st, s) {
  const F = frameOf(s), k = s.size === 'L' ? 1.25 : .806; let A = null; for (const id in st.objects) { const o = st.objects[id]; if (isArc(o) && o.ok && Math.hypot(o.ax - F.cx, o.ay - F.cy) < 20) (A ||= []).push(o); } if (!A) return false;
  for (let f = -.1; f < 1.1; f += .05) {
    const x = F.cx + F.ux * (F.n / 2 + f) + F.uy * k, y = F.cy + F.uy * (F.n / 2 + f) - F.ux * k, o = A.find(o => insideArc(o, x, y)); if (!o) { if (f > 0 && inMap(Math.floor(x), Math.floor(y))) { const t = idx(Math.floor(x), Math.floor(y)), c = st.occ[t], v = st.ground[t]; if (c && c !== s.id && !isArc(st.objects[c]) || v === G.ROAD || v === G.TAXI) return false; } continue; }
    const p = arcAt(o, x, y), r = Math.hypot(x - o.ax, y - o.ay), c = ((x - o.ax) * F.ux + (y - o.ay) * F.uy) / r; if (c < -.6) return p.f > .5; if (c > .6) return !ITEMS[o.type].terminal && p.f < .5; return f < .4 && (!ITEMS[o.type].terminal || p.f > .3) && Math.abs(c) < .1; // outside, inside, or the closed end
  } return false;
}
const flatGate = (st, s, kind) => { if (kind !== 'pax' || s.size === 'S' || era.id) return false; if (arcGate(st, s)) return true; if (isDiag(s)) return gateD(st, s); for (const t of bridgeTile(s)) { const o = st.objects[st.occ[t]], I = o && ITEMS[o.type]; if (!I || isSlant(o)) continue; if (I.concourse && o.ok) return true; if (I.terminal && o.ok && o.rot !== ((s.rot + 2) & 3) && !(o.type === 'term_l' && frontRow(o, t))) return true; } return false; };
// A stand that points at the corner of a building: the bridge starts at the wall on the aircraft's left, half a tile round the corner (bridge() in
// tools/bake/models_world.py, corner). Not over the road side, and only where it stays clear of whoever is parked next door.
function cornerGate(st, s, kind) {
  if (kind !== 'pax' || s.size !== 'M' && s.size !== 'L') return false; const F = frameOf(s), px = F.cx + F.ux * F.n / 2, py = F.cy + F.uy * F.n / 2, lx = F.uy, ly = -F.ux, C = Math.SQRT1_2, wx = (F.ux + lx) * C, wy = (F.uy + ly) * C, nx = (lx - F.ux) * C, ny = (ly - F.uy) * C, at = (f, l) => [px + F.ux * f / 18 + lx * l / 18, py + F.uy * f / 18 + ly * l / 18];
  for (const id in st.objects) {
    const o = st.objects[id], I = ITEMS[o.type]; if (!I || !(I.terminal || I.concourse) || !o.ok || isArc(o) || isDiag(o) === isDiag(s) || Math.hypot(o.x + o.w / 2 - px, o.y + o.h / 2 - py) > 9) continue; const K = cornersOf(o), i = K.findIndex(([x, y]) => Math.hypot(x - px, y - py) < .12); if (i < 0) continue;
    const far = [K[(i + 1) & 3], K[(i + 3) & 3]].find(([x, y]) => { const l = Math.hypot(x - px, y - py); return l > 1.2 && ((x - px) * wx + (y - py) * wy) / l > .99; }); if (!far) continue;
    if (I.terminal) { const d = D8[face8(o.rot)], l = Math.hypot(...d), side = (d[0] * nx + d[1] * ny) / l; if (side > .9 || o.type === 'term_l' && Math.abs(side) < .1 && (d[0] * F.ux + d[1] * F.uy) / l < 0) return false; } // the kerb, or the open deck above it
    const L = s.size === 'L', w = L ? 14 : 9.6, q = L ? 3.6 : 2.9, r = at((w - q) * C, (w + q) * C), door = L ? at(-17.9, 5.9) : at(-11.3, 4.8), rest = L ? at(-10, 16) : at(-5.4, 10.8), t = idx(Math.floor(r[0]), Math.floor(r[1])), g = st.ground[t]; if (g !== G.STAND && g !== G.APRON && g !== G.GRASS && g !== G.FIELD) return false;
    for (const k in st.objects) { const p = st.objects[k]; if (!p.size || p === s || p.id === s.id || Math.hypot(p.x + p.w / 2 - px, p.y + p.h / 2 - py) > 8) continue; for (const e of outline({ ...p, br: p.kind === 'pax' && flatGate(st, p, p.kind) })) for (const b of [[...r, ...door], [...r, ...rest]]) if (segGap(b, e.slice(0, 4)) - e[4] - .1 < .12) return false; }
    return true;
  } return false;
}
// A stand and a wall at 45 degrees to each other: a corridor from the bridge to the wall, straight on, or square to the wall over whatever lies between.
// d: 0 straight, 1 to the right, 2 to the left; n: how many lengths of corridor. null when there is no way.
function wallGate(st, s, kind) {
  if (era.id || kind !== 'pax' || s.size !== 'M' && s.size !== 'L') return null; const F = frameOf(s), k = s.size === 'L' ? 1.25 : .806, x0 = F.cx + F.ux * F.n / 2 + F.uy * k, y0 = F.cy + F.uy * F.n / 2 - F.ux * k, B = []; for (const id in st.objects) { const o = st.objects[id], I = ITEMS[o.type]; if (I && (I.terminal || I.concourse) && o.ok && !isArc(o) && isDiag(o) !== isDiag(s) && Math.hypot(centreOf(o)[0] - x0, centreOf(o)[1] - y0) < 11) B.push(o); } if (!B.length) return null;
  const inB = (x, y) => B.find(o => isDiag(o) ? insideD(o, x, y) : x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h); let best = null;
  for (const d of [0, 1, 2]) {
    const v = D8[(face8(s.rot) + [0, 1, 7][d]) & 7], l = Math.hypot(...v), ux = v[0] / l, uy = v[1] / l; let hit = null; for (let t = -.1; t < (d ? 2.15 : 1.3); t += .05) {
      const x = x0 + ux * t, y = y0 + uy * t, o = inB(x, y); if (o) { hit = { o, t }; break; } if (t < .1) continue; if (!inMap(Math.floor(x), Math.floor(y))) break; const i = idx(Math.floor(x), Math.floor(y)), c = st.objects[st.occ[i]], g = st.ground[i]; if (c && c.id !== s.id && !c.size && !B.includes(c) || g === G.ROAD || g === G.TAXI || g === G.RUNWAY || g === G.WATER || g === G.HIGHWAY) break;
    }
    if (!hit || best && best.t <= hit.t + .2) continue; const { o, t } = hit, x = x0 + ux * t, y = y0 + uy * t; if (ITEMS[o.type].terminal) { const T = frameOf(o); if (T.n / 2 - ((x - T.cx) * T.ux + (y - T.cy) * T.uy) < (o.type === 'term_l' ? 1.1 : .2)) continue; } // the road side
    const way = [[x0, y0, x, y], [x0, y0, F.cx + F.ux * (F.n / 2 - .8) + F.uy * .35, F.cy + F.uy * (F.n / 2 - .8) - F.ux * .35]]; let free = true; for (const id in st.objects) { const p = st.objects[id]; if (!p.size || p.par || p === s || p.id === s.id || Math.hypot(p.x + p.w / 2 - x0, p.y + p.h / 2 - y0) > 8) continue; for (const e of outline({ ...p, br: false })) for (const w of way) if (segGap(w, e.slice(0, 4)) - e[4] - .1 < .1) free = false; }
    if (free) best = { d, t, n: t > 1.3 ? 2 : 1 };
  } return best;
}
const isGate = (st, s, kind) => flatGate(st, s, kind) || cornerGate(st, s, kind) || !!wallGate(st, s, kind);
// The nose is at a building and still there is no jet bridge: say why.
export function noGate(st, s, kind) {
  if (era.id || kind !== 'pax' || s.size === 'S') return null; const F = frameOf(s), hit = (f, k) => { const x = F.cx + F.ux * f - F.uy * k, y = F.cy + F.uy * f + F.ux * k; if (!inMap(Math.floor(x), Math.floor(y))) return null; for (const id in st.objects) { const o = st.objects[id], I = ITEMS[o.type]; if (I && (I.terminal || I.concourse) && (isSlant(o) ? insideD(o, x, y) : x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h)) return o; } return null; };
  let o = null, side = 0; const f = F.n / 2 + .35; for (const k of [0, .5, 1, 1.4, -.5, -1, -1.4]) if (Math.abs(k) < F.w / 2 && (o = hit(f, k))) { side = k; break; } if (!o) return null; if (!o.ok) return 'No jet bridge: the terminal needs a road first'; if (isArc(o)) return 'No jet bridge: slide it along until it looks straight at the curved wall'; if (isDiag(o) !== isDiag(s)) return 'No jet bridge: the wall is at an angle to the stand';
  if (ITEMS[o.type].terminal && face8(o.rot) === ((face8(s.rot) + 4) & 7)) return 'No jet bridge on the road side of a terminal'; return 'No jet bridge: slide it along until its front left corner is at the wall too';
}
function nameRunways(rws, own) { // own: an airport taken from the real world has its own numbers, { axis: [low, high] }
  for (const ax of [0, 1, 2, 3]) {
    const A = AXIS[ax], pos = r => { const o = rwOrg(r); return o[0] * A.v[0] + o[1] * A.v[1]; }, l = rws.filter(r => r.axis === ax).sort((a, b) => pos(a) - pos(b) || a.id - b.id), n = l.length;
    l.forEach((r, i) => { // facing 090, 135 or 045 the first (smallest offset) runway is on the left; facing 180 the first is on the right
      let b = own && own[ax] || A.names, k = i, m = n; if (n > 3) { if (i >= 3) { b = A.alt; k = i - 3; m = n - 3; } else m = 3; } const S = m === 1 ? [''] : m === 2 ? ['L', 'R'] : ['L', 'C', 'R'], a = S[Math.min(k, S.length - 1)], z = S[Math.max(0, S.length - 1 - k)]; r.names = ax !== 1 ? [b[0] + a, b[1] + z] : [b[0] + z, b[1] + a];
    });
  }
}
function previewNames(g, axis, x, y, h) { const l = g._rws.map(r => ({ id: r.id, axis: r.axis, x: r.x, y: r.y, h: r.h })), n = { id: Infinity, axis, x, y, h }; l.push(n); nameRunways(l, g.state.rwn); return n.names; }
function codeStands(g) {
  const terms = g._byKind.term || []; let letters = g.x.letters || (g.x.letters = {}), used = new Set(g._stands.map(s => s.code).filter(Boolean));
  for (const s of g._stands) {
    if (s.code) continue; let L = 'R', bd = 1e9; for (const t of terms) { const d = Math.abs(t.x + t.w / 2 - s.x - s.w / 2) + Math.abs(t.y + t.h / 2 - s.y - s.h / 2); if (d < bd) { bd = d; if (letters[t.id] === undefined) letters[t.id] = Object.keys(letters).length; L = 'ABCDEFGHJKLMNPQSTUVWXYZ'[letters[t.id] % 23]; } }
    if (s.kind === 'cargo') L = 'F'; else if (s.kind === 'sch') L = 'T'; else if (s.par) L = 'G'; else if (s.kind === 'ga') L = 'P'; else if (isHangar(s)) L = 'H'; let n = 1; while (used.has(L + n)) n++; s.code = L + n; used.add(s.code);
  }
}

// ---- stands that share a corner ------------------------------------------------------------------
// A stand at 45 degrees may cut across the empty corners of a straight one, and the other way round, as long as the largest aircraft that
// can stand on either stay clear of each other, and of each other's jet bridge, parked and on the way in and out.
const APART = .3, shares = o => !!o && (o.kind === 'pax' || o.kind === 'cargo') && (o.size === 'M' || o.size === 'L'), APARTS = new Map();
const outline = s => { // pieces of line, each with half its thickness, in tiles
  const F = frameOf(s), at = (f, k) => [F.cx + F.ux * f - F.uy * k, F.cy + F.uy * f + F.ux * k], out = [], seen = new Set(), add = (a, b, c, d, r) => { const k = [a, b, c, d].map(v => v.toFixed(1)).join(); if (seen.has(k)) return; seen.add(k); const p = at(a, b), q = at(c, d); out.push([p[0], p[1], q[0], q[1], r]); };
  for (const ty in AIRCRAFT) { const T = AIRCRAFT[ty]; if (T.stand !== s.size) continue; const L = T.len / 18, [px, py] = parkPoint(s, ty), m = (px - F.cx) * F.ux + (py - F.cy) * F.uy, n = m + L / 2, h = T.span / 36; add(n, 0, n - L, 0, .12); for (const e of [-1, 1]) { add(n - L * .36, 0, n - L * .56, e * h, .05); add(n - L * .56, e * h, -F.n / 2 - .3, e * h, 0); add(n - L * .92, 0, n - L * .97, e * h * .36, .03); } }
  if (s.br) add(F.n / 2, -1, F.n / 2 - .8, -.35, .08); return out; // the bridge
};
const segGap = (a, b) => { // shortest distance between two pieces of line
  const d = (px, py, x1, y1, x2, y2) => { const X = x2 - x1, Y = y2 - y1, l = X * X + Y * Y, t = l ? clamp(((px - x1) * X + (py - y1) * Y) / l, 0, 1) : 0; return Math.hypot(px - x1 - X * t, py - y1 - Y * t); }, s = (x1, y1, x2, y2, x, y) => Math.sign((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1));
  if (s(a[0], a[1], a[2], a[3], b[0], b[1]) !== s(a[0], a[1], a[2], a[3], b[2], b[3]) && s(b[0], b[1], b[2], b[3], a[0], a[1]) !== s(b[0], b[1], b[2], b[3], a[2], a[3])) return 0; return Math.min(d(a[0], a[1], ...b), d(a[2], a[3], ...b), d(b[0], b[1], ...a), d(b[2], b[3], ...a));
};
function apart(st, o, p) {
  const a = centreOf(o), b = centreOf(p), bo = flatGate(st, o, o.kind), bp = !!p.gate && !p.cg, k = [o.type, o.rot, bo, p.type, p.rot, bp, ((b[0] - a[0]) * 4).toFixed(0), ((b[1] - a[1]) * 4).toFixed(0)].join(); if (APARTS.has(k)) return APARTS.get(k); const A = outline({ ...o, br: bo }), B = outline({ ...p, br: bp }); let ok = true; for (const x of A) for (const y of B) if (ok && segGap(x.slice(0, 4), y.slice(0, 4)) - x[4] - y[4] < APART) ok = false; if (APARTS.size > 4000) APARTS.clear(); APARTS.set(k, ok); return ok;
}
// May stand o have this tile (its quarters m), although somebody is there already?
function sharesTile(g, o, x, y, m) {
  if (!shares(o)) return false; const st = g.state, t = idx(x, y), v = st.ground[t]; if (v !== G.GRASS && v !== G.FIELD && v !== G.APRON && v !== G.STAND) return false; let n = 0;
  for (const id in st.objects) { const p = st.objects[id]; if (+id === MV || p.type === 'runway') continue; let q = 0; if (isSlant(p)) { if (Math.abs(p.x + p.w / 2 - x) > p.w || Math.abs(p.y + p.h / 2 - y) > p.h) continue; for (const e of quartersD(p)) if (e[0] === x && e[1] === y) q = e[2]; } else if (x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h) q = 15; if (!(q & m)) continue; if (!shares(p) || isDiag(p) === isDiag(o) || !apart(st, o, p)) return false; n++; }
  return n > 0;
}

// ---- the paving underneath ---------------------------------------------------------------------
// Apron lies under everything: st.under says which kind there is on a tile (1 concrete, 2 asphalt, 3 brick), whatever stands on it. Where nothing does the
// ground is APRON. bare: what a tile goes back to when the thing on it has gone.
const SLAB = { apron: 1, tarmac: 2, brick: 3 };
function bare(st, t) { const u = st.under[t]; st.ground[t] = u ? G.APRON : G.GRASS; st.look[t] = u > 1 ? u : 0; }
// ---- placement ---------------------------------------------------------------------------------
const NAME = { [G.TAXI]: 'a taxiway', [G.ROAD]: 'a road', [G.RUNWAY]: 'a runway', [G.STAND]: 'a stand', [G.WATER]: 'water', [G.HIGHWAY]: 'the highway', [G.BUILDING]: 'a building' };
function freeTile(st, x, y, free) { // null when it can be built on, else the reason
  if (!inMap(x, y)) return 'Off the map'; if (tooSteep(st, x, y)) return 'Too steep to build on'; const v = st.ground[idx(x, y)]; if (!free) { if (x < BORDER || y < BORDER || x >= BORDER + 5 * PARCEL || y >= BORDER + 5 * PARCEL) return 'That is outside the airport land'; if (!ownedAt(st, x, y)) return 'You do not own this land'; }
  if (v === G.GRASS || v === G.FIELD || v === G.APRON) return !free && takenOf(st).has(idx(x, y)) ? 'Too close to a building that stands at an angle' : null; return 'There is ' + (NAME[v] || 'something') + ' in the way';
}
const int = v => Number.isFinite(+v) ? Math.floor(+v) : NaN;
const no = (reason, more) => ({ ok: false, reason, cost: 0, tiles: [], w: 1, h: 1, x: 0, y: 0, preview: {}, ...more });


export function canPlace(g, item, x, y, rot, x2, y2, free) {
  const st = g.state, I = Object.prototype.hasOwnProperty.call(ITEMS, item) ? ITEMS[item] : null; if (!I || I.tool === 'none' || I.off && !free) return no('Unknown item'); x = int(x); y = int(y); if (x !== x || y !== y || !inMap(x, y)) return no('Off the map'); x2 = x2 === undefined || x2 === null ? x : int(x2); y2 = y2 === undefined || y2 === null ? y : int(y2); if (x2 !== x2 || y2 !== y2) return no('Off the map');
  x2 = clamp(x2, 0, N - 1); y2 = clamp(y2, 0, N - 1); rot = normRot(I, rot); let r;
  if (I.tool === 'line') r = planLine(st, item, x, y, x2, y2, free, rot); else if (I.tool === 'runway') r = planRunway(g, x, y, x2, y2, free); else if (I.tool === 'rect') r = planRect(st, item, x, y, x2, y2, free); else if (I.still) { r = planPlace(g, item, I, x, y, 0, free); r.hd = rot; rot = 0; } else r = I.arc ? planArc(g, item, I, x, y, rot, free) : rot > 3 ? (r = planTurned(g, item, I, x, y, rot, free), nearArc(g, I, r, x, y, (a, b) => planTurned(g, item, I, a, b, rot, free)) || r) : planPlace(g, item, I, x, y, rot, free);
  if (I.tool === 'runway' && st.vale && r.axis !== 2 && (r.ok || r.busy)) { r.ok = false; r.busy = false; r.reason = 'Mountains at both ends. Here a runway follows the valley: drag it from the top of the screen to the bottom'; }
  r.item = item; r.rot = rot; if (free) return r; if (I.still && !I.open && !st.spotted[I.still]) { r.ok = false; r.busy = false; r.locked = true; r.reason = 'One of these has to land here first'; } else if (I.lvl > st.level) { r.ok = false; r.busy = false; r.reason = 'Opens once you are ' + (I.lvl === 3 ? 'an ' : 'a ') + LEVELS[I.lvl].name.toLowerCase(); r.locked = true; } else if ((r.ok || r.busy) && st.cash < r.cost) { r.ok = false; r.busy = false; r.reason = st.cash < 0 ? 'No building while you are out of cash' : 'Not enough cash: this costs ' + money(r.cost); r.poor = true; } return addKerb(g, r, item);
}
function sum(tiles) { const b = tiles.find(t => !t.ok); return b ? b.why : null; }
const strip = tiles => tiles.map(t => ({ x: t.x, y: t.y, ok: t.ok }));
// The tiles a drag covers. mode 0: along one side, then the other, unless the finger is near enough to 45 degrees; 1: corner to corner first, then straight.
export function linePts(x, y, x2, y2, diag) {
  const pts = [[x, y]], dx = Math.sign(x2 - x), dy = Math.sign(y2 - y), ax = Math.abs(x2 - x), ay = Math.abs(y2 - y), lo = Math.min(ax, ay), hi = Math.max(ax, ay); let cx = x, cy = y;
  if (diag === 1 || (diag === 0 && lo >= 2 && lo / hi > .78)) { while (cx !== x2 && cy !== y2) { cx += dx; cy += dy; pts.push([cx, cy]); } if (diag === 0) return pts; while (cx !== x2 || cy !== y2) { if (cx !== x2) cx += dx; else cy += dy; pts.push([cx, cy]); } return pts; }
  const goX = () => { while (cx !== x2) { cx += dx; pts.push([cx, cy]); } }, goY = () => { while (cy !== y2) { cy += dy; pts.push([cx, cy]); } }; if (ax >= ay) { goX(); goY(); } else { goY(); goX(); } return pts;
}
function planLine(st, item, x, y, x2, y2, free, rot) {
  const v = item === 'road' ? G.ROAD : G.TAXI, lit = LOOK[item] || 0, pts = linePts(x, y, x2, y2, rot), old = st.ground;
  let cost = 0, fresh = 0; const tiles = [], put = [], clr = new Set();
  for (const [a, b] of pts) { const t = idx(a, b), c = old[t]; let why = null, skip = false; if (c === v && lit && st.look[t] !== lit) { if (!free && !ownedAt(st, a, b)) why = 'You do not own this land'; else { cost += ITEMS[item].cost - ITEMS.taxi.cost; fresh++; put.push(t); } } else if (c === v) skip = true; else if (v === G.TAXI && c === G.RUNWAY) skip = true; else if (v === G.ROAD && c === G.HIGHWAY) skip = true; else why = freeTile(st, a, b, free); if (!why && !skip && c !== v) { cost += ITEMS[item].cost + clearCost(st.scen[t]); fresh++; put.push(t); } tiles.push({ x: a, y: b, ok: !why, why }); }
  for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i]; if (a === c || b === d) continue; if (old[idx(a, b)] === G.RUNWAY && old[idx(c, d)] === G.RUNWAY) continue; // a slanting step needs both corners beside it clear
    for (const [p, q] of [[c, b], [a, d]]) { const t = idx(p, q), k = old[t]; if (v === G.TAXI ? k === G.TAXI || k === G.RUNWAY : k === G.ROAD || k === G.HIGHWAY) continue; if (takenOf(st).has(t)) { if (takenOf(st).get(t) & cornerMask(a, b, c, d, p)) tiles.push({ x: p, y: q, ok: false, why: 'Too close to a building that stands at an angle' }); continue; } if (k === G.STAND) continue; const why = k === G.GRASS || k === G.FIELD || k === G.APRON ? (free || ownedAt(st, p, q) ? null : 'You do not own this land') : 'No room for the corner: there is ' + (NAME[k] || 'something') + ' in the way'; if (why) tiles.push({ x: p, y: q, ok: false, why }); else if (st.scen[t] && !clr.has(t)) { clr.add(t); cost += clearCost(st.scen[t]); } } }
  const reason = sum(tiles) || (fresh ? null : 'Already built'), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), mx = Math.min(...xs), my = Math.min(...ys); let connects = false; for (const [a, b] of pts) for (const d of v === G.TAXI ? D8 : DIR) { const nx = a + d[0], ny = b + d[1]; if (inMap(nx, ny)) { const c = old[idx(nx, ny)]; if (c === v || (v === G.TAXI ? c === G.RUNWAY : c === G.HIGHWAY)) connects = true; } }
  return { ok: !reason, reason, cost, tiles: strip(tiles), x: mx, y: my, w: Math.max(...xs) - mx + 1, h: Math.max(...ys) - my + 1, preview: { connects, path: v === G.TAXI ? pts : undefined }, put, clr: [...clr], count: fresh };
}
const UNDER = new Set([G.TAXI, G.ROAD, G.STAND, G.BUILDING]);
function planRect(st, item, x, y, x2, y2, free) {
  const x0 = Math.min(x, x2), y0 = Math.min(y, y2), x1 = Math.max(x, x2), y1 = Math.max(y, y2), tiles = [], put = []; let cost = 0, why1 = null; const tree = item === 'trees' || LOOK_ON[LOOK[item]] === 0, slab = LOOK_ON[LOOK[item]] === G.APRON || item === 'apron';
  for (let b = y0; b <= y1; b++) for (let a = x0; a <= x1; a++) { const t = idx(a, b), c = st.ground[t], own = (free || ownedAt(st, a, b)) && !tooSteep(st, a, b); let ok = own; if (!own) why1 = why1 || 'You do not own this land'; else if ((c === G.GRASS || c === G.FIELD) && !(tree && (st.scen[t] || takenOf(st).has(t) || LOOK[item] && st.look[t] === LOOK[item])) || slab && c === G.APRON && st.look[t] !== (LOOK[item] || 0)) { put.push(t); cost += ITEMS[item].cost + (tree ? 0 : clearCost(st.scen[t])); } else if (slab && UNDER.has(c)) { if (st.under[t] !== SLAB[item]) { put.push(t); cost += ITEMS[item].cost; } } else if (c === G.WATER) ok = false; tiles.push({ x: a, y: b, ok }); }
  const reason = put.length ? null : why1 || (x0 === x1 && y0 === y1 && st.occ[idx(x0, y0)] ? slab && st.ground[idx(x0, y0)] !== G.RUNWAY ? 'Already built' : 'Part of the ' + (st.ground[idx(x0, y0)] === G.RUNWAY ? 'runway' : 'building') + ' already' : st.ground[idx(x0, y0)] === G.APRON || slab && st.under[idx(x0, y0)] ? 'Already built' : 'Nothing to cover here'); return { ok: !reason, reason, cost, tiles, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, preview: {}, put, count: put.length };
}
const tooShort = (I, len) => 'Too short: a runway needs at least ' + I.min + ' tiles (' + Math.floor(len + 1e-6) + ' now)';
// Can runway go here? Over another runway that runs a different way, and over taxiways that nobody is on: those then lead onto it from both sides.
function rwTile(g, x, y, axis, free, ext) {
  const st = g.state, v = inMap(x, y) ? st.ground[idx(x, y)] : 0; if (v !== G.RUNWAY && v !== G.TAXI || !inMap(x, y)) return freeTile(st, x, y, free); if (!free && !ownedAt(st, x, y)) return 'You do not own this land';
  if (v === G.TAXI && st.occ[idx(x, y)]) return 'There is a ramp in the way'; return v === G.TAXI || mayCross(g, x, y, axis, ext) ? null : 'Too close to the runway beside it';
}
const rwPut = (st, t) => st.ground[t] !== G.RUNWAY; // the tiles where they cross stay with the one that was there
// How long and how many: the class decides. What stands already may stay.
const RWMAX = g => era.rwy || (LEVELS[g.state.level] || LEVELS[4]).rwy, rwLimit = (g, ext, len) => { if (era.id) return !ext && g._rws.length >= era.rwys ? 'Two strips are all anybody needs in ' + era.name : len > era.rwy + .5 ? 'Nobody needs more than ' + era.rwy + ' tiles in ' + era.name : null; const L = LEVELS[g.state.level] || LEVELS[4], N_ = LEVELS[g.state.level + 1], who = (L.name[0] === 'I' ? 'An ' : 'A ') + L.name.toLowerCase(); if (!ext && g._rws.length >= L.rwys) return who + ' has ' + (L.rwys === 1 ? 'one runway' : L.rwys + ' runways at most') + (N_ ? '. Move up a class for another' : ''); return len > L.rwy + .5 ? who + ' has ' + L.rwy + ' tiles of runway at most (' + rwyFt(L.rwy) + ')' : null; };
function planRunway(g, x, y, x2, y2, free) {
  const st = g.state, I = ITEMS.runway, dx = x2 - x, dy = y2 - y, lo_ = Math.min(Math.abs(dx), Math.abs(dy)), hi_ = Math.max(Math.abs(dx), Math.abs(dy)); if (hi_ > 0 && lo_ / hi_ > Math.tan(Math.PI / 8)) return planDiag(g, x, y, dx * dy > 0 ? 2 : 3, x2, y2, free);
  const single0 = x === x2 && y === y2, dg = single0 && g._rws.find(r => r.axis > 1 && Math.abs(rwLat(r, x + .5, y + .5)) < 1.3 && nearEnd(r, x, y)); if (dg) return planDiag(g, x, y, dg.axis, x2, y2, free);
  const ax = Math.abs(dx) >= Math.abs(dy) ? 0 : 1; let a = ax === 0 ? Math.min(x, x2) : Math.min(y, y2), b = ax === 0 ? Math.max(x, x2) : Math.max(y, y2), c = ax === 0 ? y : x, ext = null;
  const single = single0; for (const r of g._rws) if (r.axis < 2 && (r.axis === ax || single) && Math.abs((r.axis === 0 ? y : x) - ((r.axis === 0 ? r.y : r.x) + 1)) <= 1) { const lo = r.axis === 0 ? r.x : r.y, p = r.axis === 0 ? [Math.min(x, x2), Math.max(x, x2)] : [Math.min(y, y2), Math.max(y, y2)]; if (p[0] <= lo + r.len && p[1] >= lo - 1) { ext = r; a = p[0]; b = p[1]; break; } }
  const axis = ext ? ext.axis : ax; if (ext) c = (axis === 0 ? ext.y : ext.x) + 1;
  const cap = free ? I.max : Math.min(I.max, RWMAX(g)); if (!ext && b - a + 1 > cap) { if (ax === 0 ? x2 > x : y2 > y) b = a + cap - 1; else a = b - cap + 1; }
  const lo0 = ext ? (axis === 0 ? ext.x : ext.y) : 0, lo = ext ? Math.min(a, lo0) : a, hi = ext ? Math.max(b, lo0 + ext.len - 1) : b, len = hi - lo + 1, tiles = [], put = []; let cost = 0, bz = null;
  for (let p = lo; p <= hi; p++) { if (ext && p >= lo0 && p < lo0 + ext.len) continue; cost += I.cost; for (let l = -1; l <= 1; l++) { const tx = axis === 0 ? p : c + l, ty = axis === 0 ? c + l : p, why = rwTile(g, tx, ty, axis, free, ext); bz = bz || !why && inMap(tx, ty) && st.ground[idx(tx, ty)] === G.TAXI && tileBusy(g, idx(tx, ty)); tiles.push({ x: tx, y: ty, ok: !why, why }); if (!why && rwPut(st, idx(tx, ty))) { put.push(idx(tx, ty)); cost += clearCost(st.scen[idx(tx, ty)]); } } }
  let reason = sum(tiles); if (!reason && ext && len === ext.len) reason = 'Drag past the end to lengthen this runway'; if (!reason && len < I.min) reason = tooShort(I, len); if (!reason && len > I.max) reason = 'Runways stop at ' + I.max + ' tiles'; if (!reason && !free) reason = rwLimit(g, ext, len);
  const busy = !reason && !!bz; if (busy) reason = 'Taxiway in use by ' + bz; const px = axis === 0 ? lo : c - 1, py = axis === 0 ? c - 1 : lo; return { ok: !reason, busy, reason, cost, tiles: strip(tiles), x: px, y: py, w: axis === 0 ? len : 3, h: axis === 0 ? 3 : len, preview: { names: ext ? ext.names.slice() : previewNames(g, axis, axis === 0 ? lo : c - 1, axis === 0 ? c - 1 : lo, axis === 0 ? 3 : len), len, extends: ext ? ext.id : 0, metres: len * 50 }, put, axis, len, n: len, count: len };
}
const nearEnd = (r, x, y) => { const s = stepOf(r, x, y); return s >= -2 && s <= r.n + 1; };
const stepOf = (r, x, y) => Math.round(((x - r.x - 1) + (r.axis === 2 ? y - r.y - 1 : r.y + r.n - y)) / 2);   // which step of a diagonal runway a tile lies beside
// Diagonal runways go corner to corner, five tiles across. n steps make n x 1.414 tiles of runway.
function planDiag(g, x, y, axis, x2, y2, free) {
  const st = g.state, I = ITEMS.runway, S2 = Math.SQRT2, sy = axis === 2 ? 1 : -1, top = Math.floor((free ? I.max : Math.min(I.max, RWMAX(g))) / S2);
  let k = Math.round(((x2 - x) + sy * (y2 - y)) / 2), a = Math.min(0, k), b = Math.max(0, k), ox = x, oy = y, ext = null;   // centre tiles are ox + s, oy + sy * s for s = a..b
  for (const r of g._rws) if (r.axis === axis && Math.abs(rwLat(r, x + .5, y + .5)) < 1.5) { const p = stepOf(r, x, y), q = stepOf(r, x2, y2), lo = Math.min(p, q), hi = Math.max(p, q); if (lo <= r.n && hi >= -1) { ext = r; ox = r.x + 1; oy = axis === 2 ? r.y + 1 : r.y + r.n; a = Math.min(lo, 0); b = Math.max(hi, r.n - 1); break; } }
  if (!ext && b - a + 1 > top) { if (k > 0) b = a + top - 1; else a = b - top + 1; }
  const n = b - a + 1, len = n * S2, X = ox + a - 1, Y = axis === 2 ? oy + a - 1 : oy - b - 1, w = n + 2, old = ext ? new Set(tilesOf(ext).map(([p, q]) => idx(p, q))) : new Set(), tiles = [], put = []; let cost = Math.round((n - (ext ? ext.n : 0)) * S2 * I.cost / 1000) * 1000, bz = null;
  for (const [tx, ty] of diagTiles(axis, X, Y, n)) { if (inMap(tx, ty) && old.has(idx(tx, ty))) continue; const why = rwTile(g, tx, ty, axis, free, ext); bz = bz || !why && inMap(tx, ty) && st.ground[idx(tx, ty)] === G.TAXI && tileBusy(g, idx(tx, ty)); tiles.push({ x: tx, y: ty, ok: !why, why }); if (!why && rwPut(st, idx(tx, ty))) { put.push(idx(tx, ty)); cost += clearCost(st.scen[idx(tx, ty)]); } }
  let reason = sum(tiles); if (!reason && ext && n === ext.n) reason = 'Drag past the end to lengthen this runway'; if (!reason && len < I.min) reason = tooShort(I, len); if (!reason && n > Math.floor(I.max / S2)) reason = 'Runways stop at ' + I.max + ' tiles'; if (!reason && !free) reason = rwLimit(g, ext, len);
  const busy = !reason && !!bz; if (busy) reason = 'Taxiway in use by ' + bz; return { ok: !reason, busy, reason, cost, tiles: strip(tiles), x: X, y: Y, w, h: w, preview: { names: ext ? ext.names.slice() : previewNames(g, axis, X, Y, w), len: Math.round(len), extends: ext ? ext.id : 0, metres: Math.round(len * 50) }, put, axis, len, n, count: Math.round(len) };
}
const cornerMask = (a, b, c, d, p) => (c - a) * (d - b) > 0 ? (p === Math.max(a, c) ? 12 : 3) : p === Math.min(a, c) ? 10 : 5;   // the half of a corner tile that a slanting line runs over
// Where a stand and a taxiway lie at an angle, the corner of the stand meets the pavement long before its tail does. The bit in between
// comes with the stand: the shortest straight piece, four tiles at most, from behind the tail to a taxiway that leads to a runway.
function spurOf(g, o, put) {
  const st = g.state, e = standEntry(o); if (e < 0 || st.ground[e] === G.TAXI) return null; const C = graphOf(g), mine = new Map(), b = (face8(o.rot || 0) + 4) & 7, ex = e % N, ey = Math.floor(e / N); let best = null;
  if (isDiag(o)) for (const [x, y, m] of quartersD(o)) mine.set(idx(x, y), m); else for (const t of put) mine.set(t, 15); if (mine.has(e)) return null;
  for (const [turn, pen] of [[0, 0], [1, .3], [7, .3], [2, .6], [6, .6]]) {
    const D = D8[(b + turn) & 7]; for (let k = 1; k < 5; k++) {
      const x = ex + D[0] * k, y = ey + D[1] * k, t = idx(x, y); if (!inMap(x, y) || mine.has(t) || st.ground[t] === G.RUNWAY) break; if (st.ground[t] !== G.TAXI) continue;
      if (!C.hasRw[C.comp[t]] || best && best.s <= k + pen || !isDiag(o) && !(C.links[t] & 0xaa)) break; const p = planLine(st, 'taxi', ex, ey, x, y, false, 1); if (!p.ok) break;
      const P = p.preview.path; let hit = false; for (let i = 1; i < P.length; i++) { const [a, c] = P[i - 1], [d, f] = P[i]; if (a !== d && c !== f) for (const [q, w] of [[d, c], [a, f]]) if ((mine.get(idx(q, w)) || 0) & cornerMask(a, c, d, f, q)) hit = true; } if (!hit) best = { s: k + pen, put: p.put, clr: p.clr, cost: p.cost, path: P }; break;
    }
  } return best;
}
// Off: a stand is a stand, and the player lays the taxiway to it himself (13.69). The older tests switch it on.
export const SPUR = { on: false };
const addSpur = (g, r, o, free) => { if (!SPUR.on || free || !r.ok || !o.size || r.preview.connects) return r; const s = spurOf(g, o, r.put); if (s) { r.spur = s; r.cost += s.cost; r.preview.connects = true; r.preview.spur = { n: s.put.length, path: s.path }; } return r; };
const laySpur = (st, s) => { if (s.road) { for (const t of s.clr) st.scen[t] = 0; for (const t of s.put) { st.ground[t] = G.ROAD; st.scen[t] = 0; st.look[t] = 0; } return; } for (const t of s.put) { if (st.ground[t] !== G.TAXI) st.look[t] = 0; st.ground[t] = G.TAXI; st.scen[t] = 0; } for (const t of s.clr) st.scen[t] = 0; };
// A building or stand turned 45 degrees. It snaps to the half-tile diagonal grid, and stands look for a spot whose tail meets the middle of a taxiway tile.
function planTurned(g, item, I, x, y, rot, free) {
  const [A, B] = sizeD(item, rot), ac = x + y + 1, bc = y - x, k = rot & 3; let best = null, bs = 1e9;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const o = boxD(item, rot, Math.round(ac - A / 2) + i, Math.round(bc - B / 2) + j); if (I.size && !((k & 1 ? A : B) & 1)) { const ea = k === 0 ? o.da - 1 : k === 2 ? o.da + A + 1 : o.da + A / 2, eb = k === 1 ? o.db - 1 : k === 3 ? o.db + B + 1 : o.db + B / 2; if ((ea - 1 - eb) & 1) continue; } if ((item === 'garamp' || item === 'school' || I.lane) && !((o.da - o.db) & 1)) continue; // their lanes run through the middles of tiles
    const r = turnedAt(g, item, I, o, free), d = Math.hypot(o.da + A / 2 - ac, o.db + B / 2 - bc), s = d - (r.ok ? 3 : 0) - (r.preview.connects ? 1.2 - (r.preview.spur ? .1 * r.preview.spur.n : 0) : 0) - (r.preview.gate ? 1.2 : 0) - (r.preview.flush ? .8 : 0) - (r.preview.link ? .9 : 0) - (r.preview.line ? .5 : 0); if (s < bs - 1e-9) { bs = s; best = r; }
  } return best;
}
// Does a GA ramp or a de-ice bay meet the taxiway where its lanes come out?
function lanesOn(g, item, I, o, preview) {
  const st = g.state;
  if (item === 'garamp' || item === 'school') { const P = gaParts(o), b = (P.d + 4) & 7, C = graphOf(g), T = ([a, c]) => { const e = [a + D8[b][0], c + D8[b][1]]; return inMap(...e) && st.ground[idx(...e)] === G.TAXI && !C.lanes.has(idx(...e)) && !!C.hasRw[C.comp[idx(...e)]]; }; preview.connects = T(P.in[0]) && T(P.out[0]); preview.why = preview.connects ? null : 'The long open side needs a taxiway at both of its ends'; if (item === 'school') { const road = touching(o, houseSide(o)).some(t => isRoad(st.ground[t])); preview.road = road; if (!road) { preview.why = preview.connects ? 'The side with the buildings needs a road' : 'Buildings to a road, open side to a taxiway'; preview.connects = false; } } }
  if (I.lane) { const l = laneOf(o), [p, , q] = l, d = [l[1][0] - l[0][0], l[1][1] - l[0][1]], T = (a, b) => inMap(a, b) && st.ground[idx(a, b)] === G.TAXI; preview.connects = T(p[0] - d[0], p[1] - d[1]) && T(q[0] + d[0], q[1] + d[1]); }
}
// buildings that work only beside a road
const BYROAD = new Set(['hotel', 'corp', 'fbo', 'lounge']);
function planArc(g, item, I, x, y, rot, free) {
  const [mx, my] = arcPoint({ type: item, rot, ax: 0, ay: 0 }, .5, .5), ex = x + .5 - mx, ey = y + .5 - my, x0 = Math.round(ex), y0 = Math.round(ey); let best = null, bs = 1e9;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const r = turnedAt(g, item, I, arcBox(item, rot, x0 + i, y0 + j), free), s = Math.hypot(x0 + i - ex, y0 + j - ey) - (r.ok ? 3 : 0) - (r.preview.link ? 2.5 : 0); if (s < bs - 1e-9) { bs = s; best = r; } } return best;
}
function turnedAt(g, item, I, o, free) {
  const st = g.state, arc = isArc(o) && new Set(tilesOf(o).map(([a, b]) => b * N + a)), Q = takenOf(st), C = graphOf(g).corner, tiles = [], put = [], clr = [], cut = []; let cost = I.cost; Object.assign(o, { size: I.size, kind: I.kind });
  for (const [a, b, m] of quartersD(o)) {
    const t = inMap(a, b) ? idx(a, b) : -1, v = t < 0 ? 0 : st.ground[t], q = Q.get(t) || 0, own = arc ? arc.has(b * N + a) : a >= o.x && !((a + b + 1 < o.da) || a + b + 1 >= o.da + o.dA || b - a < o.db || b - a >= o.db + o.dB); let why = null;
    if (t < 0) why = 'Off the map'; else if (!free && !ownedAt(st, a, b)) why = freeTile(st, a, b, free) || 'You do not own this land'; else if (q & m) why = 'There is a building in the way'; else if ((C.get(t) || 0) & m) why = 'Too close to a diagonal line'; else if (!(v === G.GRASS || v === G.FIELD || v === G.APRON) && !(q && (v === G.STAND || v === G.BUILDING))) why = 'There is ' + (NAME[v] || 'something') + ' in the way';
    const two = t >= 0 && ((q & m) || v === G.STAND) && (!why || /^There is/.test(why)) && !((C.get(t) || 0) & m) && !(isDiag(st.objects[st.occ[t]] || o) && !(q & m)); if (two) why = sharesTile(g, o, a, b, m) ? null : why || 'There is a stand in the way';
    tiles.push({ x: a, y: b, ok: !why, why }); if (why) continue; if (two && st.occ[t]) { if (own) cut.push(t); continue; } if (own) put.push(t); else if (st.scen[t]) clr.push(t); cost += clearCost(st.scen[t]);
  }
  if (I.lane) for (const [a, b] of laneOf(o)) { const t = inMap(a, b) ? idx(a, b) : -1; if (t >= 0 && st.ground[t] === G.TAXI && !st.occ[t] && (free || ownedAt(st, a, b))) { tiles.push({ x: a, y: b, ok: true }); continue; } const why = t < 0 ? 'Off the map' : freeTile(st, a, b, free); tiles.push({ x: a, y: b, ok: !why, why }); if (!why) { clr.push(t); cost += clearCost(st.scen[t]); } }
  let reason = sum(tiles); const preview = {}, wall = p => p && isDiag(p) && sharesWall(o, p);
  if (I.size) { setTail(o, t => st.ground[t] === G.TAXI, N); const e = standEntry(o); preview.gate = isGate(st, o, I.kind); preview.nogate = preview.gate ? null : noGate(st, o, I.kind); preview.connects = e >= 0 && st.ground[e] === G.TAXI && !!graphOf(g).hasRw[graphOf(g).comp[e]]; preview.entry = e >= 0 ? { x: e % N, y: Math.floor(e / N) } : null; preview.flush = g._stands.some(s => wall(s) && s.rot === o.rot && (o.rot & 1 ? s.db === o.db : s.da === o.da)); }
  if (I.terminal || I.concourse) for (const p of wings(g, o)) { const L = linkOf(st, o, p); if (L) { preview.link = L; break; } }
  if (!I.size && (I.spaces || BYROAD.has(item))) preview.connects = touching(o, -1).some(t => isRoad(st.ground[t])); if (item === 'lounge') preview.ramps = g._stands.filter(s => s.kind === 'ga' && rampW(s) < 3 && Math.hypot(centreOf(s)[0] - centreOf(o)[0], centreOf(s)[1] - centreOf(o)[1]) <= 7).length; lanesOn(g, item, I, o, preview);
  if (I.size) ; else if (I.terminal) { preview.connects = touching(o, o.rot).some(t => isRoad(st.ground[t])); preview.flush = [...(g._byKind.concourse || []), ...g._stands].some(wall); }
  else if (I.concourse) { const L = [...(g._byKind.term || []), ...(g._byKind.concourse || [])]; preview.flush = L.some(wall); preview.line = L.some(p => wall(p) && (p.db === o.db && p.dB === o.dB || p.da === o.da && p.dA === o.dA)); preview.connects = preview.flush || !!preview.link || touching(o, -1).some(t => { const p = st.objects[st.occ[t]], J = p && !isArc(p) && !isArc(o) && ITEMS[p.type]; return J && (J.terminal || J.concourse); }); if (!reason && !preview.connects && !I.train) reason = 'A concourse must touch a terminal, another concourse or a train station'; if (I.train && !preview.connects) preview.why = (g._trains || []).some(q => q.ok) ? 'Trains run here from your other stations. Build concourses onto it' : 'Put one station against a terminal too, so that trains can run here'; }
  return addSpur(g, { ok: !reason, reason, cost, tiles: strip(tiles), x: o.x, y: o.y, w: o.w, h: o.h, da: o.da, db: o.db, dA: o.dA, dB: o.dB, ax: o.ax, ay: o.ay, preview, put, clr, cut: cut.length ? cut : undefined, count: 1 }, o, free);
}
const NEAR = []; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if ((a || b) && a * a + b * b < 10) NEAR.push([a, b]); NEAR.sort((p, q) => p[0] * p[0] + p[1] * p[1] - q[0] * q[0] - q[1] * q[1]);
// Beside a curved building, or half in it: the nearest place where the wing joins, up to three tiles off.
function nearArc(g, I, r, x, y, plan) {
  if (r.ok && !(I.train && !r.preview.connects) || !I.concourse) return null; const st = g.state, arcs = (g._byKind.term || []).concat(g._byKind.concourse || []).filter(isArc); if (!arcs.length || Math.min(...arcs.map(o => Math.hypot(centreOf(o)[0] - x, centreOf(o)[1] - y))) > 11) return null;
  if (!r.tiles.every(t => t.ok || inMap(t.x, t.y) && (isArc(st.objects[st.occ[idx(t.x, t.y)]]) || takenOf(st).has(idx(t.x, t.y))))) return null; for (const [a, b] of NEAR) { const q = plan(x + a, y + b); if (q.ok && q.preview.link && q.preview.link.j) return q; } return null;
}
function planPlace(g, item, I, x, y, rot, free) {
  const r = planAt(g, item, I, x, y, rot, free); if (r.ok && !(I.train && !r.preview.connects) || !I.concourse) return r; const n = nearArc(g, I, r, x, y, (a, b) => planAt(g, item, I, a, b, rot, free)); if (n) return n; if (r.preview.connects || r.tiles.some(t => !t.ok)) return r; // one tile off: it means the place next to it where it does join
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const q = planAt(g, item, I, x + a, y + b, rot, free); if (q.ok && (!I.train || q.preview.connects)) return q; } return r;
}
function planAt(g, item, I, x, y, rot, free) {
  const st = g.state, w = rot & 1 ? I.h : I.w, h = rot & 1 ? I.w : I.h, x0 = x - Math.floor(w / 2), y0 = y - Math.floor(h / 2), tiles = [], put = [], cut = [], me = { type: item, x: x0, y: y0, w, h, rot, size: I.size, kind: I.kind }; let cost = I.cost;
  const lane = I.lane ? new Set(laneOf({ x: x0, y: y0, rot }).map(([a, b]) => b * N + a)) : null; for (let b = y0; b < y0 + h; b++) for (let a = x0; a < x0 + w; a++) { if (lane && lane.has(b * N + a) && inMap(a, b) && st.ground[idx(a, b)] === G.TAXI && !st.occ[idx(a, b)] && (free || ownedAt(st, a, b))) { tiles.push({ x: a, y: b, ok: true }); continue; } let why = freeTile(st, a, b, free); if (why && !free && I.size && inMap(a, b) && ownedAt(st, a, b) && sharesTile(g, me, a, b, 15)) { why = null; if (st.occ[idx(a, b)]) { cut.push(idx(a, b)); tiles.push({ x: a, y: b, ok: true }); continue; } } tiles.push({ x: a, y: b, ok: !why, why }); if (!why) { put.push(idx(a, b)); cost += clearCost(st.scen[idx(a, b)]); } }
  if (!free) { const C = graphOf(g).corner; if (C.size) for (const t of tiles) if (t.ok && C.has(idx(t.x, t.y))) { t.ok = false; t.why = 'Too close to a diagonal taxiway'; } }
  let reason = sum(tiles); const o = { type: item, x: x0, y: y0, w, h, rot, size: I.size, kind: I.kind }, preview = {};
  if (I.size) { setTail(o, t => st.ground[t] === G.TAXI, N); const e = standEntry(o); preview.gate = isGate(st, o, I.kind); preview.nogate = preview.gate ? null : noGate(st, o, I.kind); preview.connects = e >= 0 && st.ground[e] === G.TAXI && !!graphOf(g).hasRw[graphOf(g).comp[e]]; preview.entry = e >= 0 ? { x: e % N, y: Math.floor(e / N) } : null; }
  else if (I.terminal) preview.connects = touching(o, rot).some(t => isRoad(st.ground[t])); else if (I.spaces || item === 'hotel' || item === 'corp' || item === 'fbo' || item === 'lounge') preview.connects = touching(o, -1).some(t => isRoad(st.ground[t])); if (item === 'lounge') preview.ramps = g._stands.filter(s => s.kind === 'ga' && rampW(s) < 3 && Math.hypot(centreOf(s)[0] - o.x - o.w / 2, centreOf(s)[1] - o.y - o.h / 2) <= 7).length;
  if (I.terminal || I.concourse) for (const p of wings(g, o)) { const L = linkOf(st, o, p); if (L) { preview.link = L; break; } }
  lanesOn(g, item, I, o, preview);
  if (I.concourse) { preview.connects = !!preview.link || touching(o, -1).some(t => { const q = st.objects[st.occ[t]], J = q && !isArc(q) && ITEMS[q.type]; return J && (J.terminal || J.concourse); }); if (!reason && !preview.connects && !I.train) reason = 'A concourse must touch a terminal, another concourse or a train station'; if (I.train && !preview.connects) preview.why = (g._trains || []).some(q => q.ok) ? 'Trains run here from your other stations. Build concourses onto it' : 'Put one station against a terminal too, so that trains can run here'; }
  return addSpur(g, { ok: !reason, reason, cost, tiles: strip(tiles), x: x0, y: y0, w, h, preview, put, cut: cut.length ? cut : undefined, count: 1 }, o, free);
}
function newId(g) { const x = g.x; do { x.nid = x.nid >= 65000 ? 1 : x.nid + 1; } while (g.state.objects[x.nid]); return x.nid; }

// New pavement goes down beyond the end while traffic carries on. Everybody using the runway measures from its threshold, so those
// distances move with it: lo and hi are what was added at either end.
function grown(g, rw, lo, hi) {
  for (const a of g.state.aircraft) if (a.runway === rw.id) { const k = a.act ? hi : lo; if (!k) continue; if (a.phase === 'approach' || a.phase === 'flare') a.dq = (a.dq || 0) + k; else if (a.phase === 'takeoff') a.u += k; if (a.line !== undefined) a.line += k; if (a.nx && a.nx.line !== undefined) a.nx.line += k; }
  const P = g.x.plough; if (P && P.rw === rw.id && P.c) { P.c = P.c.map(v => v + lo); if (rw.clr) rw.clr = P.c; } else if (rw.clr) rw.clr = rw.clr.map(v => v + lo); g._paths && g._paths.clear();
}
const layLane = (st, o) => { for (const [x, y] of laneOf(o)) { const t = idx(x, y); if (st.ground[t] !== G.TAXI) st.look[t] = 0; st.ground[t] = G.TAXI; st.occ[t] = 0; st.scen[t] = 0; } };
const stamp = g => (g.x.ordN = (g.x.ordN || 0) + 1); // what was done after what, orders included
export function place(g, item, x, y, rot, x2, y2, free) {
  const r = canPlace(g, item, x, y, rot, x2, y2, free), st = g.state; if (!r.ok) return pub(r); const I = ITEMS[item], low = SLAB[item] ? r.put.filter(t => UNDER.has(st.ground[t])) : [], un = SLAB[item] ? r.put.map(t => [t, st.under[t]]) : undefined; if (low.length) { const S = new Set(low); r.put = r.put.filter(t => !S.has(t)); } const rec = { at: g.x.play, n: free ? 0 : stamp(g), item, cost: r.cost, tiles: r.put.concat(r.clr || [], r.spur ? r.spur.put.concat(r.spur.clr) : []).map(t => [t, st.ground[t], st.scen[t], st.look[t]]), obj: 0, un }, cost = free ? 0 : r.cost; let id = 0;
  if (I.tool === 'line') { for (const t of r.put) { const same = item === 'taxi_g' || st.ground[t] !== G.TAXI; st.ground[t] = item === 'road' ? G.ROAD : G.TAXI; st.scen[t] = 0; if (same) st.look[t] = LOOK[item] || 0; } for (const t of r.clr) st.scen[t] = 0; }
  else if (I.tool === 'rect' && item !== 'trees') { for (const t of low) st.under[t] = SLAB[item]; for (const t of r.put) { if (SLAB[item]) st.under[t] = SLAB[item]; st.look[t] = LOOK[item] || 0; st.ground[t] = LOOK_ON[st.look[t]] === 0 ? G.GRASS : G.APRON; st.scen[t] = 0; } }
  else if (item === 'trees') for (const t of r.put) { st.ground[t] = G.GRASS; st.scen[t] = 1 + ((t * 7 + (t >> 5) * 3 + g.x.nid) % 12); }
  else if (item === 'runway') {
    if (r.preview.extends) { const o = st.objects[r.preview.extends]; id = o.id; rec.ext = { id, x: o.x, y: o.y, w: o.w, h: o.h, len: o.len, n: o.n, paid: o.paid }; const [e0, e1] = [rwPoint(o, 0), rwPoint(o, o.len)]; o.x = r.x; o.y = r.y; o.w = r.w; o.h = r.h; o.len = r.len; o.n = r.n; grown(g, o, rwAlong(o, ...e0), o.len - rwAlong(o, ...e1)); o.paid += cost; if (g.x.reserve && g.x.reserve.rws.includes(id)) g.x.reserve = null; if (!free) news(g, 'runway', { m: rwyFt(r.len) }); }
    else { id = newId(g); st.objects[id] = { id, type: 'runway', x: r.x, y: r.y, w: r.w, h: r.h, rot: 0, builtAt: Math.floor(st.time), axis: r.axis, len: r.len, n: r.n, lights: false, ils: false, closed: false, names: r.preview.names, active: windSide(st, r.axis), status: 'free', queue: 0, user: 0, next: 0, lu: 0, turning: false, depReq: 0, depSeen: 0, lastG: 'g', paid: cost }; rec.obj = id; }
    for (const t of r.put) { st.ground[t] = G.RUNWAY; st.scen[t] = 0; st.occ[t] = id; }
  } else {
    id = newId(g); const o = st.objects[id] = { id, type: item, x: r.x, y: r.y, w: r.w, h: r.h, rot: r.rot, builtAt: Math.floor(st.time), paid: cost - (r.spur && !free ? r.spur.cost : 0) }; if (r.spur) laySpur(st, r.spur); if (isArc(r)) Object.assign(o, { ax: r.ax, ay: r.ay }); else if (r.rot > 3) Object.assign(o, { da: r.da, db: r.db, dA: r.dA, dB: r.dB }); if (r.spur && r.spur.road) { o.kr = r.spur.put; if (r.spur.ka) o.ka = r.spur.ka; } if (r.cut) o.cut = r.cut; for (const t of r.clr || []) st.scen[t] = 0; if (I.size) Object.assign(o, { size: I.size, kind: I.kind, gate: false, linked: false, aircraft: 0, bridge: 0, code: '' }); else Object.assign(o, { ok: true, issue: null }); if (I.still) { o.hd = r.hd; o.c = showColours(I.still, id).slice(); } else if (st.scheme && canPaint(o)) o.c = st.scheme.slice();
    for (const t of r.put) { st.ground[t] = I.size ? G.STAND : G.BUILDING; st.scen[t] = 0; st.occ[t] = id; } rec.obj = id; if (I.lane) layLane(st, o);
  }
  if (!free) { build$(g, cost); g.x.undo.push(rec); if (g.x.undo.length > 12) g.x.undo.shift(); g.emit({ type: 'build', item, x: r.x + r.w / 2, y: r.y + r.h / 2, id, cost }); if (I.tool !== 'line' && I.tool !== 'rect') g.emit({ type: 'cash', amount: -cost, x: r.x + r.w / 2, y: r.y + r.h / 2, label: I.name }); }
  st.mapRev++; if (I.tool !== 'line' && LOOK_ON[LOOK[item]] !== G.APRON && item !== 'apron') blockVehicles(g, r.put); refresh(g); const out = pub(r); out.id = id; return out;
}
const pub = r => { const o = { ...r }; delete o.put; delete o.spur; return o; };
const windSide = (st, axis) => { const w = st.weather; return w && Math.cos((w.windDir - AXIS[axis].hdg) * Math.PI / 180) < 0 ? 1 : 0; };

// Trucks whose way is now blocked are sent out again.
function blockVehicles(g, tiles) {
  const set = new Set(tiles), P = [0, 0]; for (const v of g.state.vehicles) { if (!v.wp || v.state === 'tow' || v.state === 'work' || v.state === 'gone') continue; const c = vPath(g, v); let hit = false; for (let i = 0; i < c.n && !hit; i++) if (c.S[i] >= v.s - .5 && set.has(idx(Math.floor(c.X[i]), Math.floor(c.Y[i])))) hit = true; if (!hit) continue; if (v.job) { const a = g._ac.get(v.job.ac), j = a && a.jobs && a.jobs.find(j => j.v === v.id); if (j) { j.st = 0; j.v = 0; } } v.state = 'gone'; }
}

// ---- waiting for a clear moment ----------------------------------------------------------------
// While a build is reserved, the tower gives no new clearances over the runways, stands and taxiways it needs.
export function reserveBuild(g, item, x, y, rot, x2, y2) {
  const st = g.state, demo = item === 'demolish', r = demo ? planDemo(g, x, y, x2, y2) : canPlace(g, item, x, y, rot, x2, y2), R = { rws: [], stands: [], tiles: [], until: st.time + 240, name: '' }; if (r.ok) { g.x.reserve = null; return { ok: true, ready: true }; }
  if (demo) { for (const o of r.objs) if (o.type === 'runway') R.rws.push(o.id); else if (o.aircraft) R.stands.push(o.id); else if (isGaRamp(o)) { for (const s of kidsOf(g, o)) if (s.aircraft) R.stands.push(s.id); } for (const t of r.line) if (tileBusy(g, t)) R.tiles.push(t); } else if (item === 'runway') { for (const q of r.tiles) if (inMap(q.x, q.y) && st.ground[idx(q.x, q.y)] === G.TAXI && tileBusy(g, idx(q.x, q.y))) R.tiles.push(idx(q.x, q.y)); } else if (r.preview && r.preview.extends && /^Runway is in use/.test(r.reason)) R.rws.push(r.preview.extends);
  if (!R.rws.length && !R.stands.length && !R.tiles.length) { g.x.reserve = null; return { ok: false, reason: r.reason }; }
  const old = g.x.reserve; if (old && String(old.rws) === String(R.rws) && String(old.stands) === String(R.stands)) R.until = old.until; g.x.reserve = R;
  for (const a of st.aircraft) if (a.phase === 'pushback' && a.stage === 0 && touches(R, a)) unclear(g, a); // not moving yet: keep it on its stand
  if (g.x.plough && g.x.plough.st === 0 && R.rws.includes(g.x.plough.rw)) { for (const id of g.x.plough.ids) sendHome(g, id); g.x.plough = null; }
  return { ok: true, until: R.until };
}
// ---- the order book ----------------------------------------------------------------------------
// Whatever cannot be done at this moment goes in the book: pulling down or moving something an aircraft has, a runway over a taxiway that is in use, and
// building where something in the book has to go first. The tower sends nobody new there, and the crews do every bit as soon as it is clear.
// o: {n, item: 'demolish' | 'move' | anything that can be built, x, y, x2, y2, rot, id, ids, line, tiles, put, r, name, cost, at, why}
// ids and line: what is still to come down. put and r: what is going to stand there. why: what it is waiting for, in plain words.
const MAXJOBS = 80, PATIENCE = 2880, HOLDS = new Set(['demolish', 'move']);
const tryOrder = (g, o, go) => o.item === 'move' ? (go ? move : canMove)(g, o.id, o.x, o.y, o.rot) : (go ? place : canPlace)(g, o.item, o.x, o.y, o.rot, o.x2, o.y2);
const going = g => { const s = new Set(); for (const o of g.x.orders || []) { if (o.item === 'demolish') for (const t of o.line || []) s.add(t); if (HOLDS.has(o.item)) for (const i of o.ids) { const q = g.state.objects[i]; if (q) for (const [a, b] of tilesOf(q)) s.add(idx(a, b)); } } return s; }; // pavement and plots that are about to be cleared
// The map as it will be when everything in the book is done, for as long as fn runs.
function ghost(g, fn) {
  const st = g.state, keep = [st.ground, st.occ, st.scen, st.look, st.objects, g._graph, g._rws, g._byKind, g._q4, takenOf(st)]; st.ground = st.ground.slice(); st.occ = st.occ.slice(); st.scen = st.scen.slice(); st.look = st.look.slice(); const O = st.objects = { ...st.objects };
  const wipe = o => { delete O[o.id]; for (const [a, b] of tilesOf(o)) { const t = idx(a, b); if (st.occ[t] !== o.id) continue; st.occ[t] = 0; st.ground[t] = G.GRASS; } for (const k in O) if (O[k].type === 'runway') for (const [a, b] of tilesOf(O[k])) { const t = idx(a, b); if (st.ground[t] !== G.RUNWAY) { st.ground[t] = G.RUNWAY; st.occ[t] = O[k].id; } } };
  const lay = (o, put) => { O[o.id] = o; for (const t of put) { st.ground[t] = o.type === 'runway' ? G.RUNWAY : o.size ? G.STAND : G.BUILDING; st.occ[t] = o.id; st.scen[t] = 0; } if (ITEMS[o.type].lane) layLane(st, o); };
  try {
    let k = 65001; for (const o of g.x.orders || []) {
      if (o.item === 'demolish') { for (const i of o.ids) if (O[i]) wipe(O[i]); for (const t of o.line || []) if (!st.occ[t]) { st.ground[t] = G.GRASS; st.scen[t] = 0; st.look[t] = 0; } continue; }
      const I = ITEMS[o.item]; if (o.item === 'move') { const q = O[o.id]; if (!q || !o.r) continue; wipe(q); lay({ ...q, cut: undefined, ...o.r }, o.put); } else if (!I || !o.put) continue; else if (I.tool === 'line') for (const t of o.put) { st.ground[t] = o.item === 'road' ? G.ROAD : G.TAXI; st.scen[t] = 0; } else if (I.tool === 'rect') for (const t of o.put) if (!UNDER.has(st.ground[t])) st.ground[t] = LOOK_ON[LOOK[o.item]] === 0 || o.item === 'trees' ? G.GRASS : G.APRON;
      else if (o.item === 'runway') { const e = o.r.ext && O[o.r.ext]; lay(e ? { ...e, ...o.r } : { id: k++, type: 'runway', active: 0, status: 'free', ...o.r }, o.put); } else lay({ id: k++, type: o.item, ok: true, aircraft: 0, size: I.size, kind: I.kind, ...o.r }, o.put);
    }
    g._rws = Object.values(O).filter(o => o.type === 'runway'); g._byKind = { ...g._byKind, term: [], concourse: [] }; for (const i in O) { const q = kindOf(O[i]); if (q === 'term' || q === 'concourse') g._byKind[q].push(O[i]); }
    g._q4 = takeQuarters(st); g._graph = null; return fn();
  } finally { [st.ground, st.occ, st.scen, st.look, st.objects, g._graph, g._rws, g._byKind, g._q4] = keep; TAKEN.set(st, keep[9]); }
}
// Is it only in the way of what is in the book already? Then it can go in the book as well. r: what canPlace or canMove said. Same answer, or one with busy and queue set.
export function later(g, r, item, x, y, rot, x2, y2, id) {
  const L = g.x.orders; if (!L || !L.length || r.locked || r.poor || r.same) return r; let hit = !r.ok; if (r.ok) { const s = going(g); hit = s.size > 0 && r.tiles.some(t => s.has(idx(t.x, t.y))); if (!hit) return r; }
  const q = ghost(g, () => item === 'move' ? canMove(g, id, x, y, rot) : canPlace(g, item, x, y, rot, x2, y2)); if (!q.ok && !q.busy) return r.ok ? { ...r, ok: false, reason: q.reason } : r; if (r.busy && !q.ok) return r;
  return { ...q, ok: false, busy: true, queue: true, reason: 'After the crews have cleared the way' };
}
const nameOf = o => o.type === 'runway' ? 'runway ' + o.names.join('/') : o.code ? (isHangar(o) ? 'hangar ' : 'stand ') + o.code : ITEMS[o.type].name.toLowerCase();
export function order(g, item, x, y, rot, x2, y2, id) {
  if (item === 'move') { const q = wholeOf(g.state, g.state.objects[id]); if (q) id = q.id; } const st = g.state, L = g.x.orders || (g.x.orders = []), o = { item, x: int(x), y: int(y), x2: int(x2 ?? x), y2: int(y2 ?? y), rot: rot || 0, id: id || 0, n: stamp(g), at: st.time, play: g.x.play, ids: [], tiles: [] };
  if (L.length >= MAXJOBS) return { ok: false, reason: 'The crews have ' + MAXJOBS + ' jobs waiting already' };
  if (item === 'demolish') {
    const r = planDemo(g, x, y, x2, y2); if (r.ok) return demolish(g, x, y, x2, y2); if (!r.busy) return { ok: false, reason: r.reason }; const old = new Set(), gone = new Set(); for (const p of L) if (p.item === 'demolish') { p.ids.forEach(i => gone.add(i)); (p.line || []).forEach(t => old.add(t)); }
    o.ids = r.objs.map(q => q.id).filter(i => !gone.has(i)); o.line = r.line.filter(t => !old.has(t)); if (!o.ids.length && !o.line.length) return { ok: false, reason: 'The crews have that on their list already' };
    for (const p of L.slice()) if (p.item === 'move' && o.ids.includes(p.id)) L.splice(L.indexOf(p), 1); dropBuilds(g, r.jobs); const obj = r.objs.filter(q => o.ids.includes(q.id)); o.tiles = [...obj.flatMap(q => tilesOf(q).map(([a, b]) => idx(a, b))), ...o.line]; o.name = 'Taking down ' + (obj.length === 1 ? nameOf(obj[0]) : obj.length ? obj.length + ' things' : 'the taxiway');
  } else {
    if (item !== 'move' && !(Object.prototype.hasOwnProperty.call(ITEMS, item))) return { ok: false, reason: 'Unknown item' }; const r0 = item === 'move' ? canMove(g, id, x, y, rot) : canPlace(g, item, x, y, rot, x2, y2), r = later(g, r0, item, x, y, rot, x2, y2, id); if (r.ok) return item === 'move' ? move(g, id, x, y, rot) : place(g, item, x, y, rot, x2, y2); if (!r.busy) return { ok: false, reason: r.reason };
    o.put = r.put; o.cost = r.cost; o.r = { x: r.x, y: r.y, w: r.w, h: r.h, rot: r.rot }; for (const k of ['da', 'db', 'dA', 'dB', 'axis', 'len', 'n', 'cut', 'hd']) if (r[k] !== undefined) o.r[k] = r[k]; if (item === 'runway') { o.r.rot = 0; if (r.preview.extends) o.r.ext = r.preview.extends; else o.r.names = r.preview.names; }
    if (item === 'move') { const s = st.objects[id]; o.ids = [id]; o.tiles = tilesOf(s).map(([a, b]) => idx(a, b)); o.name = 'Moving ' + nameOf(s); for (const p of L.slice()) { if (p.item === 'move' && p.id === id) L.splice(L.indexOf(p), 1); else if (p.item === 'demolish' && p.ids.includes(id)) p.ids = p.ids.filter(i => i !== id); } } else { o.tiles = item === 'runway' || r.w && ITEMS[item].tool === 'place' ? r.tiles.map(q => idx(q.x, q.y)) : r.put.slice(); o.name = item === 'runway' ? 'Runway ' + r.preview.names.join('/') : ITEMS[item].name; }
  }
  L.push(o); g.x.ordMax = Math.max(g.x.ordMax || 0, L.length); holdFor(g, true); const n = o.n; g._ordT = -9; g._ordS = null; orderTick(g); return { ok: true, queued: g.x.orders.some(q => q.n === n), name: o.name, jobs: g.x.orders.length };
}
function dropBuilds(g, ns) { if (ns && ns.length) g.x.orders = g.x.orders.filter(o => !ns.includes(o.n)); }
export function cancelOrder(g, n) {
  const L = g.x.orders || [], i = n === undefined ? L.length - 1 : L.findIndex(o => o.n === n || o.ids.includes(n)); if (i < 0) return { ok: false, reason: 'Nothing is waiting' };
  const [o] = L.splice(i, 1); holdFor(g); return { ok: true, cancelled: true, name: o.name };
}
export function cancelAll(g) { const n = (g.x.orders || []).length; if (!n) return { ok: false, reason: 'Nothing is waiting' }; g.x.orders = []; holdFor(g); return { ok: true, count: n }; }
function holdFor(g, fresh) { // what the tower keeps clear
  const st = g.state, L = g.x.orders || []; g._rsv = rsv(g); if (g.x.mig) return; if (!L.length) { g.x.ordMax = 0; if (g.x.reserve && g.x.reserve.orders) g.x.reserve = null; return; } const R = { rws: [], stands: [], tiles: [], until: st.time + 60, name: '', orders: true };
  for (const o of L) { if (HOLDS.has(o.item)) for (const i of o.ids) { const q = st.objects[i]; if (!q) continue; if (q.type === 'runway') R.rws.push(i); else if (q.size) R.stands.push(i); } if (o.item === 'demolish' ? o.line : o.item === 'runway' && !(o.cost > st.cash)) for (const t of o.item === 'demolish' ? o.line : o.tiles) if (st.ground[t] === G.TAXI) R.tiles.push(t); } g.x.reserve = R; g._rsv = rsv(g, R.tiles);
  if (!fresh) return; const way = { rws: R.rws, stands: [], tiles: R.tiles }; for (const a of st.aircraft) if (a.phase === 'pushback' && a.stage === 0 && touches(way, a)) unclear(g, a); // not moving yet: it looks for another way, and takes this one after all when there is none
  if (g.x.plough && g.x.plough.st === 0 && R.rws.includes(g.x.plough.rw)) { for (const id of g.x.plough.ids) sendHome(g, id); g.x.plough = null; }
}
// Would the aircraft on stands that have to go be shut in without this pavement?
function shutsIn(g, held, line) {
  const st = g.state, was = held.filter(s => standLinked(g, s)); if (!was.length) return false; const g0 = st.ground, gr = g._graph; st.ground = g0.slice(); for (const t of line) st.ground[t] = G.GRASS; g._graph = null; try { return was.some(s => !standLinked(g, s)); } finally { st.ground = g0; g._graph = gr; }
}
const whoIs = (g, o) => { const a = o.aircraft && g._ac.get(o.aircraft); return a ? a.flight : null; };
export function orderTick(g) {
  const st = g.state, L = g.x.orders; if (!L || !L.length || g.x.sim - (g._ordT ?? -9) < .6 && g.x.sim >= (g._ordT ?? -9)) return; g._ordT = g.x.sim; let done = false; const fin = (o, ok) => { const i = g.x.orders.indexOf(o); if (i >= 0) g.x.orders.splice(i, 1); done = true; const left = g.x.orders.length, many = (g.x.ordMax || 0) > 1; if (!ok || !many || !left) g.emit({ type: 'order', name: o.name, ok, all: ok && many && !left }); };
  for (const o of L) if (o.item === 'demolish' && !o.line) { const r = planDemo(g, o.x, o.y, o.x2, o.y2); o.ids = r.objs.map(q => q.id); o.line = r.line; } // from an older save
  const held = []; for (const o of L) if (HOLDS.has(o.item)) for (const i of o.ids) { const q = st.objects[i]; if (q && isGaRamp(q)) held.push(...kidsOf(g, q).filter(s => s.aircraft)); if (q && q.size && q.aircraft) held.push(q); } for (const s of held) { const a = g._ac.get(s.aircraft); if (a) regate(g, a); }
  const D = L.filter(o => o.item === 'demolish'), doomed = new Set(D.flatMap(o => o.ids)), pave = []; for (const o of D) for (const t of o.line) if (st.ground[t] === G.TAXI && !tileBusy(g, t)) pave.push(t);
  let keepPave = false; if (pave.length && held.length) { const key = st.mapRev + '|' + pave.length + '|' + held.map(s => s.id).join(); if (g._shutK !== key) { g._shutK = key; g._shutV = shutsIn(g, held, pave); } keepPave = g._shutV; }
  for (const o of D) {
    let why = null; const objs = [], line = []; o.ids = o.ids.filter(i => st.objects[i]); o.line = o.line.filter(t => !st.occ[t] && (st.ground[t] === G.TAXI || st.ground[t] === G.ROAD || st.ground[t] === G.APRON || st.scen[t] || st.look[t]));
    for (const i of o.ids) { const q = st.objects[i], u = objBusy(g, q); if (u) { why = why || u; continue; } if (q.type === 'runway') { const w = st.aircraft.find(a => !a.gone && (a.visible || a.phase === 'approach') && a.phase !== 'climb' && a.phase !== 'stored' && !(a.why === 'route') && !g._rws.some(r => !doomed.has(r.id) && runwayFits(r, a.type))); if (w) { why = why || w.flight + ' still has to leave'; continue; } } objs.push(q); }
    for (const t of o.line) { if (st.ground[t] === G.TAXI) { const u = tileBusy(g, t); if (u) { why = why || u + ' is on its way along it'; continue; } if (keepPave) { why = why || (whoIs(g, held[0]) || 'An aircraft') + ' still has to come out'; continue; } } line.push(t); }
    if (objs.length || line.length) { pull(g, { objs, line, ...tally(g, objs, line) }, o.n); done = true; const A = new Set(objs.map(q => q.id)), B = new Set(line); o.ids = o.ids.filter(i => !A.has(i)); o.line = o.line.filter(t => !B.has(t)); o.tiles = o.tiles.filter(t => !B.has(t) && !objs.some(q => tilesOf(q).some(([a, b]) => idx(a, b) === t))); }
    if (done && (o.ids.length || o.line.length)) o.name = 'Taking down ' + (o.ids.length === 1 ? nameOf(st.objects[o.ids[0]]) : o.ids.length ? o.ids.length + ' things' : 'the taxiway');
    o.why = why; if (!o.ids.length && !o.line.length) fin(o, true); else if (st.time - o.at > PATIENCE && !(g.x.closed)) { g.log('warn', o.name + ' never got a clear moment and was called off.'); fin(o, false); }
  }
  // Building: in the order it was asked for where one thing stands on another, otherwise whatever can be done.
  const sigOf = () => st.mapRev + '|' + g.x.orders.map(o => o.n).join(), sig = sigOf(); if (g._ordS === sig && !done && !g.x.orders.some(o => o.wait)) { holdFor(g); return done; }
  const gone = going(g); let first = true, again = false; for (const o of g.x.orders.slice()) {
    if (o.item === 'demolish') { first = false; continue; } if (o.item !== 'move' && (o.tiles.some(t => gone.has(t)) || o.put.some(t => gone.has(t)))) { o.why = 'The old things there have to go first'; first = false; continue; }
    const r = tryOrder(g, o, false); o.wait = 0; if (r.ok) { const last = g.x.undo[g.x.undo.length - 1], q = tryOrder(g, o, true); if (g.x.undo[g.x.undo.length - 1] !== last) g.x.undo.pop(); if (q.ok) { fin(o, true); again = true; continue; } } // what the crews did is not taken back with Undo: that is for the last thing done by hand
    if (r.poor) { o.why = 'Waiting for money: ' + money(r.cost); o.wait = 1; first = false; continue; } if (r.busy) { o.why = r.reason; o.wait = 1; if (st.time - o.at > PATIENCE && !g.x.closed) { g.log('warn', o.name + ' never got a clear moment and was called off.'); fin(o, false); again = true; } first = false; continue; }
    if (!first && !r.locked && !r.same) { o.why = 'Another job has to be done first'; continue; } g.log('warn', o.name + ' was called off: ' + r.reason + '.'); fin(o, false); again = true;
  }
  g._ordS = again ? null : sigOf(); holdFor(g); return done;
}
export function jobs(g) { return (g.x.orders || []).map(o => ({ n: o.n, name: o.name, item: o.item, cost: o.cost || 0, why: o.why || null, x: o.tiles.length ? o.tiles[o.tiles.length >> 1] % N + .5 : o.x, y: o.tiles.length ? Math.floor(o.tiles[o.tiles.length >> 1] / N) + .5 : o.y })); }
export function clearReserve(g) { const had = !!g.x.reserve; g.x.reserve = null; return { ok: true, had }; }
const rsv = (g, l = []) => { const T = (g.state.shutT || []).concat(l); return T.length ? new Set(T) : null; }; // taxiway to keep off: closed by the player, or coming down
export const touches = (R, a) => (a.runway && R.rws.includes(a.runway)) || (a.stand && R.stands.includes(a.stand)) || [a.zones, a.nx && a.nx.zones].some(l => l && l.some(z => R.rws.includes(z.r))) || (R.tiles.length > 0 && [a.claims, a.nx && a.nx.claims].some(l => l && l.some(c => R.tiles.includes(c.t))));

// ---- in use? -----------------------------------------------------------------------------------
const ON_RWY = new Set(['approach', 'flare', 'rollout', 'pushback', 'taxi_out', 'lineup', 'takeoff']);
export function runwayBusy(g, rw) { if (rw.user === -1) return 'plows are on it'; const u = g._ac.get(rw.user || rw.next || rw.lu); if (u) return u.flight + ' is using it'; for (const a of g.state.aircraft) if ((a.runway === rw.id && ON_RWY.has(a.phase)) || (a.zones && a.zones.some((z, i) => i >= a.zr && z.r === rw.id)) || (a.nx && a.nx.zones.some(z => z.r === rw.id))) return a.flight + ' is cleared to it'; if (g.x.plough && g.x.plough.rw === rw.id) return 'plows are heading for it'; return null; }
const tileBusy = (g, t) => { const q = g._q.get(t); return q && q.length ? (g._ac.get(q[0].id) || { flight: 'An aircraft' }).flight : null; };
// A terminal comes with its own road: one line of it along the front, round the curve of a curved one, for the player's road to join anywhere. Where a road is
// near already the last few tiles come with it too, and where one passes right in front only those. It costs nothing.
export const KERB = { on: true };
function kerbOf(g, o, put) {
  const st = g.state, ring = touching(o, o.rot), road = t => isRoad(st.ground[t]); const theirs = new Set(), arc_ = isArc(o); for (const id in st.objects) { const p = st.objects[id]; if (p.ka && p.id !== o.id && p.id !== MV) for (const t of p.ka) theirs.add(t); } if (!arc_ && ring.some(t => road(t) && !theirs.has(t))) return null; /* the end of a curved one's road next door is no road of its own: it runs on from there */ const seen = roadsIn(st.ground, graphOf(g).roads), mine = new Set(put), part = new Map(put.map(t => [t, 15])); if (isSlant(o)) for (const [x, y, m] of quartersD(o)) { mine.add(idx(x, y)); part.set(idx(x, y), m); }
  const F = frameOf(o), D = arcAt(o.ax === undefined ? { ax: 0, ay: 0, rot: 0, type: 'term_c' } : o, 1, 1).d, at = (q, off) => isArc(o) ? arcPoint(o, q, -off / D) : [F.cx + F.ux * (F.n / 2 + off) - F.uy * (q - .5) * (F.w - .6), F.cy + F.uy * (F.n / 2 + off) + F.ux * (q - .5) * (F.w - .6)];
  const good = ([x, y]) => inMap(x, y) && !mine.has(idx(x, y)) && ((arc_ || theirs.has(idx(x, y))) && st.ground[idx(x, y)] === G.ROAD && ownedAt(st, x, y) || !freeTile(st, x, y, false)), touch = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) === 1, clear = (a, b) => a[0] === b[0] || a[1] === b[1] || [[b[0], a[1]], [a[0], b[1]]].every(p => inMap(...p) && !((part.get(idx(...p)) || 0) & cornerMask(...a, ...b, p[0])) && (st.ground[idx(...p)] === G.ROAD || !freeTile(st, ...p, false)));
  let P = []; for (let i = 0; i <= 90; i++) { let c = null; for (let off = .5; off < 1.8; off += .1) { const [x, y] = at(i / 90, off); c = [Math.floor(x), Math.floor(y)]; if (!inMap(...c) || !mine.has(idx(...c))) break; } const l = P[P.length - 1]; if (!l || l[0] !== c[0] || l[1] !== c[1]) P.push(c); }
  for (let i = 1; i < P.length - 1; i++) if (touch(P[i - 1], P[i + 1]) && clear(P[i - 1], P[i + 1])) { P.splice(i, 1); i = Math.max(0, i - 2); }
  let run = [], best = [], bc = 1e9; if (isArc(o)) { // along the square end, one bend, along the angled end
    const sq = o.rot & 1, dir = q => { let k = 0, m = -9; for (let d = 0; d < 8; d++) if ((d & 1) === (q === sq ? 0 : 1)) { const a = (o.rot + q) * Math.PI / 4, s = q ? 1 : -1, v = (-Math.sin(a) * s * D8[d][0] + Math.cos(a) * s * D8[d][1]) / Math.hypot(...D8[d]); if (v > m) { m = v; k = d; } } return D8[k]; }, E = [dir(0), dir(1)], [mx, my] = arcPoint(o, .5, 0);
    for (let y = Math.floor(my) - 4; y < my + 5; y++) for (let x = Math.floor(mx) - 4; x < mx + 5; x++) { if (!good([x, y])) continue; const arm = [0, 1].map(e => { const A = [[x, y]]; for (let i = 1; i < 6; i++) { const c = [x + E[e][0] * i, y + E[e][1] * i]; if (!good(c) || !clear(A[A.length - 1], c)) break; A.push(c); } return A; });
      for (let a = 1; a <= arm[0].length; a++) for (let b = 1; b <= arm[1].length; b++) { const L = [...arm[0].slice(0, a).reverse(), ...arm[1].slice(1, b)]; if (L.length < 2) continue; let far = 0, lo = 9, hi = -9; for (const [u, v] of L) { const p = arcAt(o, u + .5, v + .5); far += Math.abs(-p.f * p.d - .75); lo = Math.min(lo, p.q); hi = Math.max(hi, p.q); } const c = far / L.length + 1.5 * (Math.max(0, lo - .08) + Math.max(0, .92 - hi)) + .8 * (Math.max(0, -.12 - lo) + Math.max(0, hi - 1.12)); if (c < bc) { bc = c; best = L; } } }
  }
  if (!best.length) for (const c of P) { if (good(c) && (!run.length || touch(run[run.length - 1], c) && clear(run[run.length - 1], c))) run.push(c); else run = good(c) ? [c] : []; if (run.length > best.length) best = run.slice(); } if (!best.length || !best.some(([x, y]) => ring.includes(idx(x, y)))) return null;
  // the way to a road that is there: straight on from an end first, else the shortest piece from anywhere along it
  const by = c => D8.some(([a, b]) => { const t = idx(c[0] + a, c[1] + b); return inMap(c[0] + a, c[1] + b) && road(t) && (!arc_ || seen[t]) && !best.some(q => idx(...q) === t); }), near = best.filter(c => by(c) && ring.includes(idx(...c))); if (!arc_ && near.length > 2) best = [near[near.length >> 1]];
  const ka = arc_ ? best.map(c => idx(...c)) : undefined, own = new Set(best.map(c => idx(...c))); let more = null, bs = 1e9;
  if (!best.some(by)) best.forEach((c, i) => { for (let d = 0; d < 8; d++) for (let k = 1; k <= 6; k++) { const x = c[0] + D8[d][0] * k, y = c[1] + D8[d][1] * k; if (!inMap(x, y)) break; const t = idx(x, y); if (own.has(t) || mine.has(t)) break; if (!road(t)) continue; const s = k + (d & 1 ? .5 : 0) + (i && i < best.length - 1 ? .7 : 0); if (seen[t] && s < bs) { const p = planLine(st, 'road', c[0], c[1], x, y, false, d & 1); if (p.ok && !p.put.some(q => mine.has(q))) { bs = s; more = p; } } break; } });
  const all = [...new Set([...own, ...(more ? more.put : [])])].filter(t => !road(t)); const g0 = all.map(t => st.ground[t]); for (const t of all) st.ground[t] = G.ROAD; const tk = new Map(takenOf(st)); if (isSlant(o)) for (const [x, y, m] of quartersD(o)) if (inMap(x, y)) tk.set(idx(x, y), (tk.get(idx(x, y)) || 0) | m); const was = put.map(t => st.ground[t]); for (const t of put) st.ground[t] = G.BUILDING; const J = roadsIn(st.ground, tileLinks(st.ground, G.ROAD, tk).links); put.forEach((t, i) => { st.ground[t] = was[i]; }); all.forEach((t, i) => { st.ground[t] = g0[i]; });
  return { road: 1, ka, more: more ? more.put.filter(t => !own.has(t)) : [], put: all, clr: [...new Set([...all, ...(more ? more.clr : [])])], cost: 0, joined: ring.some(t => J[t]) };
}
const addKerb = (g, r, item) => { if (!KERB.on || !r.ok || !ITEMS[item].terminal) return r; const s = kerbOf(g, { ...r, type: item, rot: r.rot }, r.put); if (s) { r.spur = s; r.preview.connects = s.joined; r.preview.kerb = { n: s.put.length, joined: s.joined, ka: !!s.ka, tiles: (s.ka ? s.more : s.put).map(t => [t % N, Math.floor(t / N)]) }; } return r; };
// The road that came with it goes along when it is moved, unless something else has come to depend on it.
function oldKerb(g, o) {
  const st = g.state, L = (o.kr || []).filter(t => st.ground[t] === G.ROAD && !(g._byKind.term || []).some(p => p !== o && p.ka && p.ka.includes(t))); if (!L.length) return []; const S = new Set(L), out = new Set(); for (const t of L) for (const [a, b] of D8) { const x = t % N + a, y = Math.floor(t / N) + b; if (inMap(x, y) && !S.has(idx(x, y)) && isRoad(st.ground[idx(x, y)])) out.add(idx(x, y)); }
  if ([...out].some(t => [...out].some(q => q !== t && Math.max(Math.abs(q % N - t % N), Math.abs(Math.floor(q / N) - Math.floor(t / N))) > 1))) return []; for (const id in st.objects) { const p = st.objects[id]; if (p !== o && ITEMS[p.type] && p.type !== 'runway' && !ITEMS[p.type].size && !ITEMS[p.type].still && touching(p, ITEMS[p.type].terminal ? p.rot : -1).some(t => S.has(t))) return []; } return L;
}
// Airports from before terminals had one: whoever stands there without any road gets it now.
export function kerbOld(g) {
  const st = g.state; let n = 0; for (const o of (g._byKind.term || []).slice()) { const arc = isArc(o); if (arc ? o.ka : o.ok || o.issue !== 'The front needs a road') continue; const was = o.ok, s = kerbOf(g, o, tilesOf(o).map(([a, b]) => idx(a, b))); if (!s) continue; const keep = s.put.concat(s.clr).map(t => [t, st.ground[t], st.scen[t], st.look[t]]), kr = o.kr;
    laySpur(st, s); o.kr = s.put; if (s.ka) o.ka = s.ka; st.mapRev++; refresh(g); if (was && !o.ok) { for (const [t, a, b, c] of keep.reverse()) { st.ground[t] = a; st.scen[t] = b; st.look[t] = c; } o.kr = kr; delete o.ka; st.mapRev++; refresh(g); } else n++; } return n;
}
const objBusy = (g, o) => { if (isGaRamp(o)) { for (const s of kidsOf(g, o)) { const u = s.aircraft && objBusy(g, s); if (u) return u; } return null; } if (o.type === 'runway') return runwayBusy(g, o); if (o.aircraft) { const a = g._ac.get(o.aircraft); return (a ? a.flight : 'an aircraft') + (a && (a.phase === 'turnaround' || a.phase === 'stored') ? ' is parked on it' : ' is cleared to it'); } return ITEMS[o.type].pads ? padBusy(g, o) : null; };

// ---- moving ------------------------------------------------------------------------------------
// Anything but a runway or a line can be picked up and put down somewhere else for a share of its price. It keeps its name and its stock.
export const MOVE_SHARE = .3;
export const moveCost = type => Math.max(500, Math.round(ITEMS[type].cost * MOVE_SHARE / 500) * 500);
export function canMove(g, id, x, y, rot) {
  const st = g.state, o = wholeOf(st, st.objects[id]), I = o && ITEMS[o.type]; if (!o || !I || I.tool !== 'place') return no(o ? 'Runways cannot be moved' : 'It is no longer there'); x = int(x); y = int(y); if (x !== x || y !== y || !inMap(x, y)) return no('Off the map'); rot = normRot(I, rot);
  const hd = rot; if (I.still) rot = 0; const own = [...tilesOf(o).map(([a, b]) => idx(a, b)), ...oldKerb(g, o)], was = own.map(t => st.ground[t]), wasO = own.map(t => st.occ[t]); for (const t of own) { st.ground[t] = G.GRASS; st.occ[t] = 0; } const back = takenOf(st), m = takeQuarters(st, o.id); for (const L of g._links || []) if (L.a !== o.id && L.b !== o.id) for (const [t, q] of L.q) m.set(t, (m.get(t) || 0) | q); MV = o.id; let r; try { r = I.arc ? planArc(g, o.type, I, x, y, rot, false) : rot > 3 ? planTurned(g, o.type, I, x, y, rot, false) : planPlace(g, o.type, I, x, y, rot, false); r.rot = rot; addKerb(g, r, o.type); } finally { MV = 0; TAKEN.set(st, back); own.forEach((t, i) => { st.ground[t] = was[i]; st.occ[t] = wasO[i]; }); }
  if (I.still) r.hd = hd; r.item = o.type; r.rot = rot; r.cost = r.cost - I.cost + moveCost(o.type); r.moving = o.id; const u = objBusy(g, o);
  if (u) { r.busy = r.ok && st.cash >= r.cost; r.ok = false; r.reason = (o.code ? (isHangar(o) ? 'Hangar ' : 'Stand ') + o.code : I.name) + ': ' + u; } else if (r.ok && r.x === o.x && r.y === o.y && rot === (o.rot || 0) && (!I.still || hd === o.hd) && (rot < 4 || r.da === o.da && r.db === o.db)) { r.ok = false; r.reason = 'Drag it to its new place'; r.same = true; } else if (r.ok && st.cash < r.cost) { r.ok = false; r.poor = true; r.reason = 'Not enough cash: moving it costs ' + money(r.cost); } return r;
}
export function move(g, id, x, y, rot) {
  const r = canMove(g, id, x, y, rot), st = g.state; if (!r.ok) return pub(r); const o = wholeOf(st, st.objects[id]), I = ITEMS[o.type], from = [...tilesOf(o).map(([a, b]) => idx(a, b)), ...oldKerb(g, o)], all = [...new Set([...from, ...r.put, ...(r.clr || []), ...(r.spur ? r.spur.put.concat(r.spur.clr) : [])])], spot = p => ({ x: p.x, y: p.y, w: p.w, h: p.h, rot: p.rot, da: p.da, db: p.db, dA: p.dA, dB: p.dB, ax: p.ax, ay: p.ay, cut: p.cut, end: p.end, kr: p.kr, ka: p.ka, ...(p.hd === undefined ? {} : { hd: p.hd }) });
  const rec = { at: g.x.play, n: stamp(g), item: 'move', cost: r.cost, tiles: all.map(t => [t, st.ground[t], st.scen[t], st.occ[t], st.look[t]]), obj: 0, mv: { id: o.id, ...spot(o) } };
  for (const t of from) { bare(st, t); st.occ[t] = 0; } r.kr = r.spur && r.spur.road ? r.spur.put : undefined; r.ka = r.spur && r.spur.ka || undefined; Object.assign(o, spot(r)); for (const t of r.clr || []) st.scen[t] = 0; if (I.size) o.bridge = 0; for (const t of r.put) { st.ground[t] = I.size ? G.STAND : G.BUILDING; st.scen[t] = 0; st.occ[t] = o.id; } if (I.lane) layLane(st, o); if (r.spur) laySpur(st, r.spur);
  build$(g, r.cost); g.x.undo.push(rec); if (g.x.undo.length > 12) g.x.undo.shift(); g.emit({ type: 'build', item: o.type, moved: true, x: r.x + r.w / 2, y: r.y + r.h / 2, id: o.id, cost: r.cost }); g.emit({ type: 'cash', amount: -r.cost, x: r.x + r.w / 2, y: r.y + r.h / 2, label: 'Moving' });
  st.mapRev++; blockVehicles(g, r.put); refresh(g); rehome(g, o.id); const out = pub(r); out.id = o.id; return out;
}
// ---- paint -------------------------------------------------------------------------------------
const NOPAINT = new Set(['garamp', 'parking', 'parkade', 'station', 'park', 'guardian', 'fount', 'runway']);
export const canPaint = o => { const I = ITEMS[o.type]; return !!I && I.tool === 'place' && (!I.size || isHangar(I)) && !NOPAINT.has(o.type); };
// all: '' this one, 'type' every one like it, 'all' the whole airport and whatever is built later
export function paint(g, id, c1, c2, all) {
  const st = g.state, o = st.objects[id]; if (!o || !canPaint(o)) return { ok: false, reason: 'This one keeps its colours' }; const ok = c => c === null || c === undefined || c === '' || /^#[0-9a-f]{6}$/i.test(c); if (!ok(c1) || !ok(c2)) return { ok: false, reason: 'No such paint' }; const c = c1 || c2 ? [c1 || '', c2 || ''] : null;
  if (all === 'all') { if (c) st.scheme = c.slice(); else delete st.scheme; } let n = 0; for (const k in st.objects) { const q = st.objects[k]; if (!(q === o || all === 'all' && canPaint(q) && !ITEMS[q.type].green && !ITEMS[q.type].still || all === 'type' && q.type === o.type)) continue; if (c) q.c = c.slice(); else delete q.c; n++; }
  st.paintRev = (st.paintRev || 0) + 1; return { ok: true, count: n };
}
function rehome(g, id) { for (const v of g.state.vehicles) if (v.home === id && v.state === 'back') { v.via = -1; sendHome(g, v.id); } }

// ---- demolition --------------------------------------------------------------------------------
const backFor = o => Math.round((o.paid || 0) * (o.full ? 1 : .4));
// 13.65: what can no longer stand at 45 degrees comes down, for the full price: at once, or as soon as whoever is on it has left. Each time a game is opened.
export function squareUp(g) {
  const st = g.state, turned = (type, rot) => { const I = ITEMS[type]; return rot > 3 && I && I.tool === 'place' && !I.diag && !I.arc && !I.still; }, L = Object.values(st.objects).filter(o => turned(o.type, o.rot)), O = g.x.orders || [];
  const keep = O.filter(o => o.item === 'move' ? !(st.objects[o.id] && turned(st.objects[o.id].type, o.rot)) : !turned(o.item, o.rot)); if (keep.length < O.length) { g.x.orders = keep; holdFor(g); } if (!L.length) return 0;
  let paid = 0, wait = 0; const names = {}; g.x.undo = []; for (const o of L) { o.full = 1; names[ITEMS[o.type].name] = (names[ITEMS[o.type].name] || 0) + 1; }
  for (const o of L) { const p = tilesOf(o).find(([a, b]) => st.occ[idx(a, b)] === o.id || wholeOf(st, st.objects[st.occ[idx(a, b)]] || o) === o && st.occ[idx(a, b)]); if (!p) continue; paid += o.paid || 0; const r = demolish(g, p[0], p[1]); if (!r.ok) { wait++; order(g, 'demolish', p[0], p[1]); } }
  g.x.sqTip = { names, paid, wait }; return L.length;
}
export function canDemolish(g, x, y, x2, y2) { const r = planDemo(g, x, y, x2, y2); return { ok: r.ok, busy: r.busy, reason: r.reason, refund: r.refund, cost: r.cost, count: r.objs.length + r.line.length, tiles: r.tiles, jobs: r.jobs ? r.jobs.length : 0, cut: r.objs.length || r.line.length ? strands(g, r.objs, r.line) : null }; }
function planDemo(g, x, y, x2, y2) {
  const st = g.state, out = { ok: false, reason: null, refund: 0, cost: 0, objs: [], line: [], tiles: [] }; x = int(x); y = int(y); x2 = x2 === undefined || x2 === null ? x : int(x2); y2 = y2 === undefined || y2 === null ? y : int(y2); if (x !== x || y !== y || x2 !== x2 || y2 !== y2 || !inMap(x, y)) { out.reason = 'Off the map'; return out; } x2 = clamp(x2, 0, N - 1); y2 = clamp(y2, 0, N - 1);
  const seen = new Set(); let foreign = false, bad = null; const area = x !== x2 || y !== y2;
  for (let b = Math.min(y, y2); b <= Math.max(y, y2); b++) for (let a = Math.min(x, x2); a <= Math.max(x, x2); a++) {
    const t = idx(a, b), v = st.ground[t], s = st.scen[t]; if (!ownedAt(st, a, b)) { if (st.occ[t] || v === G.ROAD || v === G.HIGHWAY || s) foreign = true; continue; }
    if (st.occ[t]) { const o = wholeOf(st, st.objects[st.occ[t]]); if (seen.has(o.id)) continue; seen.add(o.id); const u = objBusy(g, o); if (u && !bad) bad = (o.type === 'runway' ? 'Runway' : o.code ? (isHangar(o) ? 'Hangar ' : 'Stand ') + o.code : ITEMS[o.type].name) + ': ' + u; out.objs.push(o); out.refund += backFor(o); for (const [p, q] of tilesOf(o)) out.tiles.push({ x: p, y: q, ok: !u }); }
    else if (v === G.TAXI || v === G.ROAD || v === G.APRON) { const u = v === G.TAXI ? tileBusy(g, t) : null; if (u && !bad) bad = u + ' is cleared along this taxiway'; out.line.push(t); out.refund += Math.round((v === G.TAXI ? ITEMS.taxi.cost : v === G.ROAD ? ITEMS.road.cost : ITEMS.apron.cost) * .25); out.tiles.push({ x: a, y: b, ok: !u }); }
    else if (!s && v === G.GRASS && st.look[t]) { out.line.push(t); out.tiles.push({ x: a, y: b, ok: true }); }
    else if (s && v !== G.WATER) { out.line.push(t); out.cost += clearCost(s); out.tiles.push({ x: a, y: b, ok: true }); }
  }
  { const X0 = Math.min(x, x2), X1 = Math.max(x, x2), Y0 = Math.min(y, y2), Y1 = Math.max(y, y2); out.jobs = (g.x.orders || []).filter(o => !HOLDS.has(o.item) && o.tiles.some(t => { const a = t % N, b = Math.floor(t / N); return a >= X0 && a <= X1 && b >= Y0 && b <= Y1; })).map(o => o.n); } // planned, but not there yet
  out.busy = !!bad; if (bad) out.reason = bad; else if (!out.objs.length && !out.line.length && out.jobs.length) out.ok = true; else if (!out.objs.length && !out.line.length) out.reason = foreign ? 'That is not yours to remove' : 'Nothing to remove here'; else if (out.cost > out.refund && out.cost - out.refund > st.cash) out.reason = 'Not enough cash to clear this'; else out.ok = true; return out;
}
// The taxiways off a runway that lead to a stand, one for each place along it.
export function realExits(g, id) {
  const gr = graphOf(g), ok = new Set(); for (const s of g._stands) if (s.linked) { const e = standEntry(s); if (e >= 0 && gr.comp[e]) ok.add(gr.comp[e]); } let n = 0, last = -9; for (const c of gr.conns[id] || []) if (ok.has(gr.comp[c.t]) && c.p - last > 1.5) { n++; last = c.p; } return n;
}
// What is left without a way out, a road or a runway when these go: counted for the warning, and marked on the ground.
export function strands(g, objs, line) {
  const st = g.state, dead = new Set(objs.map(o => o.id)), g0 = st.ground, oc = st.occ, ob = st.objects, gr0 = g._graph, r0 = g._rws, was = g._stands.filter(s => s.linked && !dead.has(s.id)), T = [...(g._byKind.term || []), ...(g._byKind.lot || []), ...(g._byKind.fbo || []), ...(g._byKind.lounge || []), ...(g._byKind.hotel || []), ...(g._byKind.corp || [])].filter(o => o.ok && !dead.has(o.id)), out = { gates: 0, stands: 0, planes: 0, blds: [], tiles: [], ids: [], noTerm: false, noRwy: false, tails: 0 };
  out.noTerm = objs.some(o => ITEMS[o.type].terminal) && !(g._byKind.term || []).some(o => o.ok && !dead.has(o.id)) && (st.contracts.length > 0 || !!st.own); out.noRwy = objs.some(o => o.type === 'runway') && !r0.some(r => !dead.has(r.id)); if (!line.length && !objs.some(o => o.type === 'runway')) return out;
  const lineSet = new Set(line), fill = objs.filter(o => o.type === 'runway').flatMap(o => rejoin(g, o, lineSet)); st.ground = g0.slice(); st.occ = oc.slice(); st.objects = {}; for (const id in ob) if (!dead.has(+id)) st.objects[id] = ob[id];
  for (const o of objs) for (const [a, b] of tilesOf(o)) { const t = idx(a, b); if (st.occ[t] === o.id) { st.occ[t] = 0; st.ground[t] = G.GRASS; } } for (const t of line) st.ground[t] = G.GRASS; for (const t of fill) if (!st.occ[t]) st.ground[t] = G.TAXI; g._graph = null; g._rws = r0.filter(r => !dead.has(r.id));
  try {
    const cut = new Set(was.filter(s => !standLinked(g, s)).map(s => s.id)), RL = graphOf(g).roads, seen = roadsIn(st.ground, RL); for (const s of was) if (cut.has(s.id)) { if (s.gate) out.gates++; else out.stands++; if (s.aircraft) { const a = g._ac.get(s.aircraft); if (a && a.phase === 'turnaround' || a && a.phase === 'stored') out.planes++; } out.ids.push(s.id); }
    for (const o of T) if (!(ITEMS[o.type].terminal ? touching(o, o.rot) : touching(o, -1)).some(t => seen[t])) { out.blds.push(ITEMS[o.type].name.toLowerCase()); out.ids.push(o.id); }
  } finally { st.ground = g0; st.occ = oc; st.objects = ob; g._graph = gr0; g._rws = r0; }
  for (const id of out.ids) for (const [a, b] of tilesOf(st.objects[id])) out.tiles.push({ x: a, y: b }); return out;
}
const andList = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1], cnt = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
export function strandText(c) {
  const a = []; if (c.gates) a.push(cnt(c.gates, 'gate')); if (c.stands) a.push(cnt(c.stands, 'stand')); if (c.planes) a.push(cnt(c.planes, 'parked airplane')); for (const b of new Set(c.blds)) a.push('the ' + b); const out = []; if (c.noRwy) out.push('No runway is left after this.'); if (c.noTerm) out.push('No terminal is left after this.'); if (a.length && !c.noRwy) out.push('Cuts off ' + andList(a) + '.'); return out.join(' ');
}
export function demolish(g, x, y, x2, y2) {
  const r = planDemo(g, x, y, x2, y2); if (!r.ok) return { ok: false, reason: r.reason, refund: 0 }; if (r.jobs.length) { dropBuilds(g, r.jobs); holdFor(g); if (!r.objs.length && !r.line.length) return { ok: true, refund: 0, cost: 0, cancelled: r.jobs.length }; } return pull(g, r);
}
function tally(g, objs, line) { const st = g.state; let refund = 0, cost = 0; for (const o of objs) refund += backFor(o); for (const t of line) { const v = st.ground[t]; if (v === G.TAXI || v === G.ROAD || v === G.APRON) refund += Math.round((v === G.TAXI ? ITEMS.taxi.cost : v === G.ROAD ? ITEMS.road.cost : ITEMS.apron.cost) * .25); else if (st.scen[t]) cost += clearCost(st.scen[t]); } return { refund, cost }; }
// Taxiways that ran straight over a runway are joined up where it was.
function rejoin(g, o, gone) {
  const st = g.state, out = [], T = (a, b) => inMap(a, b) && st.ground[idx(a, b)] === G.TAXI && !gone.has(idx(a, b)); if (isDiag(o) || o.axis > 1) return out; const flat = o.w > o.h, n = flat ? o.w : o.h, m = flat ? o.h : o.w, at = (i, j) => flat ? [o.x + i, o.y + j] : [o.x + j, o.y + i];
  for (let i = 0; i < n;) { let k = i; while (k < n && T(...at(k, -1)) && T(...at(k, m))) k++; if (k > i && k - i <= 3) for (let q = i; q < k; q++) for (let j = 0; j < m; j++) out.push(idx(...at(q, j))); i = k > i ? k : i + 1; } return out;
}
function pull(g, r, job) {
  const st = g.state, wipe = [], all = [...new Set([...r.objs.flatMap(o => tilesOf(o).map(([a, b]) => idx(a, b))), ...r.line])], was = all.map(t => [t, st.ground[t], st.scen[t], st.look[t], st.occ[t]]), back = { at: g.x.play, n: job || stamp(g), job: job || 0, dem: 1, cost: r.refund - r.cost, fuel: st.fuel.tonnes, objs: r.objs.map(o => JSON.parse(JSON.stringify(o))), un: r.line.filter(t => st.under[t]).map(t => [t, st.under[t]]), name: r.objs.length === 1 ? nameOf(r.objs[0]) : r.objs.length ? r.objs.length + ' things' : 'the paving' };
  const lineSet = new Set(r.line), fill = r.objs.filter(o => o.type === 'runway').flatMap(o => rejoin(g, o, lineSet));
  for (const o of r.objs) { delete st.objects[o.id]; const rest = o.type === 'runway' ? g._rws.filter(q => q !== o && st.objects[q.id]) : []; for (const [a, b] of tilesOf(o)) { const t = idx(a, b), q = rest.find(q => tilesOf(q).some(([c, d]) => c === a && d === b)); if (q) { st.occ[t] = q.id; continue; } st.occ[t] = 0; bare(st, t); wipe.push(t); } }
  for (const t of r.line) { const v = st.ground[t]; if (v === G.TAXI || v === G.ROAD) bare(st, t); else { if (v !== G.FIELD || st.scen[t]) st.ground[t] = G.GRASS; st.look[t] = 0; st.under[t] = 0; } st.scen[t] = 0; wipe.push(t); } for (const t of fill) if (!st.occ[t]) st.ground[t] = G.TAXI; flow$(g, 'refund', r.refund - r.cost); const set = new Set(wipe);
  for (const v of st.vehicles) if (v.land && set.has(idx(clamp(Math.floor(v.x), 0, N - 1), clamp(Math.floor(v.y), 0, N - 1)))) v.state = 'gone'; g.x.undo = g.x.undo.filter(u => !u.tiles.some(t => set.has(t[0])) && !(u.ext && !st.objects[u.ext.id]) && !(u.obj && !st.objects[u.obj]) && !(u.mv && !st.objects[u.mv.id])); back.tiles = was.map(w => [...w, st.ground[w[0]], st.occ[w[0]]]); if (!r.objs.some(o => o.full)) g.x.undo.push(back); if (g.x.undo.length > 12) g.x.undo.shift();
  st.mapRev++; refresh(g); for (const v of st.vehicles) if (v.land && v.wp && v.state !== 'gone') { const c = vPath(g, v); for (let i = 0; i < c.n; i++) if (c.S[i] >= v.s && set.has(idx(clamp(Math.floor(c.X[i]), 0, N - 1), clamp(Math.floor(c.Y[i]), 0, N - 1)))) { v.state = 'gone'; break; } }
  const t0 = wipe[0]; g.emit({ type: 'demolish', x: t0 % N + .5, y: Math.floor(t0 / N) + .5 }); return { ok: true, refund: r.refund, cost: r.cost };
}
const WINDOW = 60; // seconds of play in which a job can be taken back
// What Undo would take back now, for the button: {text, cash}.
function lastJob(g) {
  const U = g.x.undo, u = U[U.length - 1], J = g.x.orders || [], j = J.length ? J.reduce((a, b) => b.n > a.n ? b : a) : null, live = u && g.x.play - u.at <= WINDOW; if (j && !(live && (u.n || 0) > j.n)) return { j, u: live && u.job === j.n ? u : null }; return { j: null, u: live ? u : null, old: !!u && !live };
}
export function undoInfo(g) {
  const { j, u } = lastJob(g); if (j) { let cash = 0; for (const q of g.x.undo) if (q.job === j.n) cash -= q.cost; return { text: 'Undo ' + j.name[0].toLowerCase() + j.name.slice(1), cash }; }
  if (!u) return null; if (u.dem) return { text: 'Put back ' + u.name, cash: -u.cost }; if (u.land !== undefined) return { text: 'Undo buying land', cash: u.cost }; return { text: 'Undo ' + (u.item === 'move' ? 'the move' : ITEMS[u.item] ? ITEMS[u.item].name.toLowerCase() : 'the last job'), cash: u.cost };
}
function putBack(g, u) { // a demolition, for what it paid
  const st = g.state, U = g.x.undo; for (const [t, , , , , gr, oc] of u.tiles) { if (st.ground[t] !== gr || st.occ[t] !== oc) return { ok: false, reason: 'Something else has been built there' }; const b = gr === G.TAXI && tileBusy(g, t); if (b) return { ok: false, reason: 'Cannot undo: ' + b + ' is cleared along it' }; } if (u.cost > 0 && st.cash < u.cost) return { ok: false, reason: 'Not enough cash: this takes ' + money(u.cost) };
  U.splice(U.indexOf(u), 1); for (const [t, gr, sc, lk, oc] of u.tiles) { st.ground[t] = gr; st.scen[t] = sc; st.look[t] = lk; st.occ[t] = oc; } for (const [t, k] of u.un || []) st.under[t] = k; for (const o of u.objs) { st.objects[o.id] = o; if (o.size) { o.aircraft = 0; o.bridge = 0; } if (o.type === 'runway') { o.status = 'free'; for (const k of ['user', 'next', 'lu', 'queue']) if (o[k]) o[k] = 0; } }
  flow$(g, 'refund', -u.cost); st.mapRev++; blockVehicles(g, []); refresh(g); st.fuel.tonnes = Math.min(st.fuel.cap, Math.max(st.fuel.tonnes, u.fuel || 0)); const t = u.tiles[0][0]; g.emit({ type: 'build', item: 'undo', x: t % N + .5, y: Math.floor(t / N) + .5 }); return { ok: true, refund: -u.cost, item: 'demolish', name: u.name.replace(/^\d+ things$/, 'everything').replace(/^the /, '') };
}
export function undo(g) {
  const st = g.state, U = g.x.undo, L = lastJob(g), u = L.u;
  if (L.j) { const n = L.j.n, r = cancelOrder(g, n); for (const q of U.filter(q => q.job === n && g.x.play - q.at <= WINDOW).reverse()) { const b = putBack(g, q); if (b.ok) r.back = (r.back || 0) + 1; } return r; }
  if (!u) return { ok: false, reason: L.old ? 'Too late to undo the last job' : 'Nothing to undo' };
  if (u.dem) { const r = putBack(g, u); if (!r.ok) { U.splice(U.indexOf(u), 1); return r; } if (u.job) for (const q of U.filter(q => q.job === u.job).reverse()) putBack(g, q); return r; }
  if (u.land !== undefined) { const i = u.land, px = i % 5, py = (i / 5) | 0, x0 = BORDER + px * PARCEL, y0 = BORDER + py * PARCEL; for (let y = y0; y < y0 + PARCEL; y++) for (let x = x0; x < x0 + PARCEL; x++) { const t = idx(x, y); if (st.occ[t] || st.ground[t] === G.TAXI || st.ground[t] === G.APRON || st.ground[t] === G.ROAD && !u.road.includes(t)) return { ok: false, reason: 'You have built on that land' }; } U.pop(); st.owned[i] = 0; flow$(g, 'land', u.cost); st.stats.today.construction -= u.cost; st.stats.construction -= u.cost; st.mapRev++; refresh(g); return { ok: true, refund: u.cost, item: 'land' }; }
  if (u.obj || u.ext) { const o = st.objects[u.obj || u.ext.id]; if (!o) { U.pop(); return { ok: false, reason: 'It is already gone' }; } const b = objBusy(g, o); if (b) return { ok: false, reason: 'Cannot undo: ' + b }; } else if (!u.mv) for (const [t] of u.tiles) { const b = st.ground[t] === G.TAXI && tileBusy(g, t); if (b) return { ok: false, reason: 'Cannot undo: ' + b + ' is cleared along it' }; }
  // Something may have been built on top since (apron under a stand): then the older record cannot be rolled back.
  if (!u.obj && !u.ext && !u.mv) for (const [t] of u.tiles) if (st.occ[t]) { U.pop(); return { ok: false, reason: 'Something else has been built there' }; }
  if (u.mv) {
    const o = st.objects[u.mv.id]; if (!o) { U.pop(); return { ok: false, reason: 'It is already gone' }; } const b = objBusy(g, o); if (b) return { ok: false, reason: 'Cannot undo: ' + b }; for (const [t] of u.tiles) if (st.occ[t] && (wholeOf(st, st.objects[st.occ[t]]) || o).id !== o.id) { U.pop(); return { ok: false, reason: 'Something else has been built there' }; }
    U.pop(); for (const [t, gr, sc, oc, lk] of u.tiles) { st.ground[t] = gr; st.scen[t] = sc; st.occ[t] = oc; st.look[t] = lk || 0; } for (const k of ['x', 'y', 'w', 'h', 'rot', 'da', 'db', 'dA', 'dB', 'ax', 'ay', 'cut', ...(u.mv.end ? ['end'] : []), ...(u.mv.hd === undefined ? [] : ['hd'])]) o[k] = u.mv[k]; if (o.size) o.bridge = 0;
    flow$(g, 'build', u.cost); st.stats.today.construction -= u.cost; st.stats.construction -= u.cost; st.mapRev++; blockVehicles(g, []); refresh(g); rehome(g, o.id); g.emit({ type: 'demolish', undo: true, x: o.x + o.w / 2, y: o.y + o.h / 2 }); return { ok: true, refund: u.cost, item: o.type };
  }
  const t0 = (u.tiles[0] || u.un[0])[0]; U.pop(); for (const [t, k] of u.un || []) st.under[t] = k; for (const [t, gr, sc, lk] of u.tiles) { st.ground[t] = gr; st.scen[t] = sc; st.occ[t] = 0; st.look[t] = lk || 0; } if (u.obj) delete st.objects[u.obj]; if (u.ext) Object.assign(st.objects[u.ext.id], { x: u.ext.x, y: u.ext.y, w: u.ext.w, h: u.ext.h, len: u.ext.len, n: u.ext.n, paid: u.ext.paid });
  flow$(g, 'build', u.cost); st.stats.today.construction -= u.cost; st.stats.construction -= u.cost; st.mapRev++; refresh(g); for (const v of st.vehicles) if (v.land) { const t = idx(clamp(Math.floor(v.x), 0, N - 1), clamp(Math.floor(v.y), 0, N - 1)); if (!isRoad(st.ground[t])) v.state = 'gone'; } g.emit({ type: 'demolish', undo: true, x: t0 % N + .5, y: Math.floor(t0 / N) + .5 }); return { ok: true, refund: u.cost, item: u.item };
}

// ---- upgrades and land -------------------------------------------------------------------------
export function useRunway(g, id, use) { const o = g.state.objects[id]; if (!o || o.type !== 'runway' || !['', 'mix', 'arr', 'dep'].includes(use)) return { ok: false, reason: 'No such runway' }; o.use = use; return { ok: true }; }
export function upgradeRunway(g, id, key) {
  const st = g.state, o = st.objects[id], R = Object.prototype.hasOwnProperty.call(RWY_UPGRADES, key) ? RWY_UPGRADES[key] : null; if (!o || o.type !== 'runway' || !R) return { ok: false, reason: 'No such runway' }; if (o[key]) return { ok: false, reason: 'Already fitted' }; if (R.lvl > st.level) return { ok: false, reason: 'Opens once you are a ' + LEVELS[R.lvl].name.toLowerCase() }; if (key === 'ils' && !o.lights) return { ok: false, reason: 'Fit the lighting first' }; if (st.cash < R.cost) return { ok: false, reason: 'Not enough cash: this costs ' + money(R.cost), cost: R.cost };
  build$(g, R.cost); o[key] = true; o.paid += R.cost; st.mapRev++; g.emit({ type: 'build', item: key, x: o.x + o.w / 2, y: o.y + o.h / 2, id }); g.log('good', R.name + ' fitted to runway ' + o.names.join('/') + '.'); return { ok: true, cost: R.cost };
}
export function buyUpgrade(g, key) {
  const st = g.state, U = Object.prototype.hasOwnProperty.call(UPGRADES, key) ? UPGRADES[key] : null; if (!U) return { ok: false, reason: 'Unknown upgrade' }; const l = st.upgrades[key] || 0; if (l >= U.max) return { ok: false, reason: 'Already at the top level' }; if (U.lvl > st.level) return { ok: false, reason: 'Opens once you are ' + (U.lvl === 3 ? 'an ' : 'a ') + LEVELS[U.lvl].name.toLowerCase() }; const cost = U.cost[l]; if (st.cash < cost) return { ok: false, reason: 'Not enough cash: this costs ' + money(cost), cost };
  build$(g, cost); st.upgrades[key] = l + 1; refresh(g); g.log('good', U.name + ' is now level ' + (l + 1) + '.'); return { ok: true, cost, level: l + 1 };
}
export function parcelPrice(g, px, py) { const n = g.state.owned.reduce((a, b) => a + b, 0) - 6, d = Math.max(0, Math.abs(px - 2) - 1) + Math.max(0, Math.abs(py - 2.5) - .5); return Math.round(140000 * (1 + .35 * d) * Math.pow(1.24, Math.max(0, n)) / 5000) * 5000; }
export function buyParcel(g, px, py) {
  const st = g.state; px = int(px); py = int(py); if (!(px >= 0 && py >= 0 && px < 5 && py < 5)) return { ok: false, reason: 'No such parcel' }; const i = py * 5 + px; if (st.owned[i]) return { ok: false, reason: 'You already own it' }; const near = (px > 0 && st.owned[i - 1]) || (px < 4 && st.owned[i + 1]) || (py > 0 && st.owned[i - 5]) || (py < 4 && st.owned[i + 5]), cost = parcelPrice(g, px, py); if (!near) return { ok: false, reason: 'It must touch land you already own', cost }; if (st.cash < cost) return { ok: false, reason: 'Not enough cash: this costs ' + money(cost), cost };
  build$(g, cost, 'land'); { const road = [], x0 = BORDER + px * PARCEL, y0 = BORDER + py * PARCEL; for (let y = y0; y < y0 + PARCEL; y++) for (let x = x0; x < x0 + PARCEL; x++) if (st.ground[idx(x, y)] === G.ROAD) road.push(idx(x, y)); g.x.undo.push({ at: g.x.play, n: stamp(g), item: 'land', land: i, cost, road, tiles: [] }); if (g.x.undo.length > 12) g.x.undo.shift(); } st.owned[i] = 1; st.mapRev++; refresh(g); g.emit({ type: 'build', item: 'land', x: BORDER + px * PARCEL + 8, y: BORDER + py * PARCEL + 8 }); return { ok: true, cost };
}

// Saves from before runways got longer: stretch each runway to its new length where the land is free, as soon as nobody is using it.
export function stretchOld(g) {
  const st = g.state, x = g.x, todo = x.mig; if (!todo || !todo.length) return;
  for (const id of todo.slice()) {
    const rw = st.objects[id]; if (!rw || rw.type !== 'runway') { todo.splice(todo.indexOf(id), 1); continue; } if (runwayBusy(g, rw)) continue;
    const H = rw.axis === 0, row = p => [0, 1, 2].map(l => H ? [rw.x + p, rw.y + l] : [rw.x + l, rw.y + p]), open = p => row(p).every(([a, b]) => inMap(a, b) && !freeTile(st, a, b, false)), add = p => { for (const [a, b] of row(p)) { const t = idx(a, b); st.ground[t] = G.RUNWAY; st.scen[t] = 0; st.occ[t] = id; } };
    for (let e = 1, miss = 0; rw.len < rw.legacy && miss < 2; e ^= 1) { if (e ? open(rw.len) : open(-1)) { miss = 0; if (e) add(rw.len); else { add(-1); if (H) rw.x--; else rw.y--; } rw.len++; rw.n = rw.len; if (H) rw.w = rw.len; else rw.h = rw.len; } else miss++; }
    rw.paid = Math.max(rw.paid || 0, ITEMS.runway.cost * rw.len); todo.splice(todo.indexOf(id), 1); g.x.undo = []; st.mapRev++; refresh(g); blockVehicles(g, []);
  }
  if (todo.length) { if (!x.reserve) x.reserve = { rws: todo.slice(), stands: [], tiles: [], until: st.time + 240, name: 'the longer runway' }; } else { x.reserve = null; delete x.mig; g.log('good', 'Runways have been lengthened and slimmed to modern standards.'); }
}
