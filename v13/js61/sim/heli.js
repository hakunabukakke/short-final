// Helicopters. They have a list of their own (state.helis) and never touch a runway, a taxiway or a stand, so the tower, the queues and the gates know nothing of them.
// They fly in along a line of their own that keeps off the runways and over low ground, hover, set down on a pad and leave the same way.
// Phases: h_wait (still to come), h_in, h_down, turnaround (on the pad), h_up, h_out, away (out with sightseers, the pad is kept).
import { AIRCRAFT, DESTS, ITEMS, N } from '../config.js';
import { AXIS, rwOrg } from './geom.js';
import { TAU, clamp, rr, ri, pick, chance, turnTo, angDiff, pad2 } from './util.js';
import { earn, addRating, useFuel } from './economy.js';
import { news } from './news.js';
import { makeReg } from './flights.js';
import { ambToPad, sendHome } from './vehicles.js';
import { CITY, regionOf, bearing } from '../regions.js';

const FAR = 70, VC = 4.6, ZC = 4.3, ACC = .55, EXT = 26;                 // tiles out where they appear, cruise speed, cruise height, braking, how far the line of a runway counts
const HIGH = { tower: 2.2, tower_l: 3.8, term_l: 1.6, term_lc: 1.6, concourse_l: 1.2, concourse_lc: 1.2, term_m: 1.2, term_c: 1.2, hotel: 2.8, corp: 3.6, parkade: 1.3, hangar: 1, base_m: 1, base_l: 1.4, wtower: 1.5, beacon: 1.4, radar: 1.4, stand_l: 1.2, cargo_l: 1.2, ramp_l: 1, globe: .8, guardian: .7 };
const list = g => g.state.helis || (g.state.helis = []);
export const padsOf = g => { const out = []; for (const id in g.state.objects) { const o = g.state.objects[id]; if (ITEMS[o.type].pads) out.push(o); } return out; };
// The middles of the spots, in tiles. As drawn in tools/bake/models_pad.py, turned with the building.
export function spotsOf(o) {
  if (o.type === 'pad') return [[o.x + 1, o.y + 1]]; const W = 5, D = 3, r = o.rot & 3;
  return [16.5, 45, 73.5].map(a => { const x = a / 18, y = 37 / 18, [p, q] = r === 0 ? [x, y] : r === 1 ? [D - y, x] : r === 2 ? [W - x, D - y] : [y, W - x]; return [o.x + p, o.y + q]; });
}
const at = (g, a) => { const o = g.state.objects[a.pad]; return o && ITEMS[o.type].pads ? spotsOf(o)[a.spot] : null; };
const HOME = new Set(['h_wait', 'h_in', 'h_down', 'turnaround', 'h_up', 'away']), keeps = a => HOME.has(a.phase) || a.phase === 'h_out' && a.hops > 0; // whose pad it is: sightseers come back to theirs
export const padBusy = (g, o) => { let far = null; for (const a of g.state.helis || []) if (a.pad === o.id && keeps(a)) { if (a.phase !== 'away' && a.phase !== 'h_wait' && a.phase !== 'h_out') return a.flight + (a.phase === 'turnaround' ? ' is parked on it' : a.phase === 'h_up' ? ' is leaving it' : ' is coming in to it'); far = a; } return far ? far.flight + ' is on its way to it' : null; };
const goingAway = (g, o) => (g.x.orders || []).some(q => q.ids && q.ids.includes(o.id) || q.id === o.id);
function freeSpots(g, port) {
  const out = []; for (const o of padsOf(g)) { if (port && ITEMS[o.type].pads < 2 || goingAway(g, o)) continue; const n = ITEMS[o.type].pads; for (let i = 0; i < n; i++) if (!list(g).some(a => a.pad === o.id && a.spot === i && keeps(a))) out.push([o, i]); } return out;
}

// ---- the way in and out ------------------------------------------------------------------------
const PT = 44, HOV = .3, zAt = d => Math.min(ZC, HOV + d * .34 + .55 * (1 - Math.exp(-d / .7))); // all the way down to a low hover over the pad, steeper towards the end
function line(g, S, b1, b) { // from far away in direction b1, over a point 14 tiles out in direction b, to the spot
  const A = [S[0] + Math.cos(b1) * FAR, S[1] + Math.sin(b1) * FAR], C = [S[0] + Math.cos(b) * 14, S[1] + Math.sin(b) * 14], P = [], L = [0]; // P[0] is the spot
  for (let i = 0; i <= PT; i++) { const t = i / PT, u = 1 - t; P.push([S[0] * u * u + C[0] * 2 * u * t + A[0] * t * t, S[1] * u * u + C[1] * 2 * u * t + A[1] * t * t]); if (i) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); } return { P, L, len: L[PT] };
}
function crossings(g, l) { // where it passes over a runway or the line on from its ends: [distance from the spot, runway]
  const out = []; for (const rw of g._rws) { const u = AXIS[rw.axis].u, v = AXIS[rw.axis].v, o = rwOrg(rw), lat = p => (p[0] - o[0]) * v[0] + (p[1] - o[1]) * v[1], lon = p => (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1]; let was = lat(l.P[0]);
    for (let i = 1; i < l.P.length; i++) { const now = lat(l.P[i]); if (was * now < 0) { const f = was / (was - now), s = lon(l.P[i - 1]) * (1 - f) + lon(l.P[i]) * f; if (s > -EXT && s < rw.len + EXT) out.push([l.L[i - 1] + (l.L[i] - l.L[i - 1]) * f, rw]); } was = now; } } return out;
}
export function choose(g, S, b1) { // the quietest direction: off the runways, over low things, into the wind if it is all the same
  const st = g.state, wind = ((st.weather.windDir || 0) - 90) * Math.PI / 180, own = st.occ[Math.floor(S[1]) * N + Math.floor(S[0])]; let best = null, bc = 1e9;
  for (let i = 0; i < 32; i++) { const b = i * TAU / 32, l = line(g, S, b1, b); let c = crossings(g, l).length * 40 + Math.abs(angDiff(b, b1)) * 3 + 1.4 * (1 - Math.cos(angDiff(b, wind + Math.PI)));
    for (let k = 1; k < l.P.length && l.L[k] < 34; k++) { const [x, y] = l.P[k], d = l.L[k]; for (const rw of g._rws) { const u = AXIS[rw.axis].u, v = AXIS[rw.axis].v, o = rwOrg(rw), a = Math.abs((x - o[0]) * v[0] + (y - o[1]) * v[1]), s = (x - o[0]) * u[0] + (y - o[1]) * u[1]; if (a < 4 && s > -EXT && s < rw.len + EXT) c += .8; } void d; }
    for (let d = .8; d < 11; d += .5) { let k = 1; while (l.L[k] < d) k++; const f = (d - l.L[k - 1]) / (l.L[k] - l.L[k - 1]), x = l.P[k - 1][0] + (l.P[k][0] - l.P[k - 1][0]) * f, y = l.P[k - 1][1] + (l.P[k][1] - l.P[k - 1][1]) * f; if (x < 0 || y < 0 || x >= N || y >= N) continue; const id = st.occ[Math.floor(y) * N + Math.floor(x)], o = id && id !== own && st.objects[id]; if (o && (HIGH[o.type] || .8) > zAt(d) - .3) c += 7; else if (id === own && id && d > 1.4) c += 2; }
    if (c < bc) { bc = c; best = b; } } return best;
}
const wayOf = (g, a) => { const C = g._hp || (g._hp = new Map()), key = [a.bf, a.bn, a.sx, a.sy, g.state.mapRev].join(); let w = C.get(a.id); if (!w || w.key !== key) { w = line(g, [a.sx, a.sy], a.bf, a.bn); w.key = key; w.X = crossings(g, w); C.set(a.id, w); } return w; };
const pointOn = (w, d) => { d = clamp(d, 0, w.len); let i = 1; while (i < PT && w.L[i] < d) i++; const f = (d - w.L[i - 1]) / (w.L[i] - w.L[i - 1]), p = w.P[i - 1], q = w.P[i]; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, Math.atan2(q[1] - p[1], q[0] - p[0])]; }; // heading away from the spot
const setWay = (g, a, city) => { const S = at(g, a), C = CITY[city], h = regionOf(g.state.region).home; a.sx = S[0]; a.sy = S[1]; a.bf = C ? bearing(h, [C[1], C[2]]) - Math.PI / 2 : rr(g, 0, TAU); a.bn = choose(g, S, a.bf); };
// Somebody who is landing, rolling fast or climbing out there.
function hot(g, rw) { for (const a of g.state.aircraft) { if (a.runway !== rw.id) continue; const p = a.phase; if (p === 'approach' && a.u > -28 || p === 'lineup' || p === 'flare' || p === 'rollout' && a.speed > 1.5 || p === 'takeoff' || p === 'climb' && a.z < 6 || p === 'goaround' && a.z < 7) return a; } return null; }
const inAir = a => a.phase === 'h_in' || a.phase === 'h_out' || a.phase === 'h_down' || a.phase === 'h_up';
function clearOf(g, a, x, y, hdg) { for (const b of list(g)) { if (b === a || !inAir(b) || b.far) continue; const dx = b.x - x, dy = b.y - y; if (dx * dx + dy * dy < 12 && Math.abs(b.z - a.z) < 1.5 && Math.cos(hdg) * dx + Math.sin(hdg) * dy > 0 && b.id < a.id) return false; } return true; }
const lane = (g, a) => list(g).find(b => b !== a && b.pad === a.pad && (b.phase === 'h_in' || b.phase === 'h_down' || b.phase === 'h_up' || b.phase === 'h_out' && b.d < 9)); // one at a time over a heliport

// ---- every step --------------------------------------------------------------------------------
export function stepHelis(g, dt) {
  const L = g.state.helis; if (!L || !L.length) return; let gone = false;
  for (const a of L) { try { step(g, a, dt); } catch (e) { console.error('helicopter', e); a.gone = true; } if (a.gone) gone = true; }
  if (gone) { for (const a of L) if (a.gone && g._hp) g._hp.delete(a.id); g.state.helis = L.filter(a => !a.gone); }
}
// Nothing hovers quite still. It hangs behind the point it steers for like a weight on a spring: it swings on past when it brakes, comes back, and drifts about
// in the wind until it is down. a.o: how far off it is, and how fast that changes. acc: how hard the point speeds up along h; tight: held firmly, near the ground.
function sway(g, a, dt, acc, h, amp, tight) {
  const o = a.o || (a.o = [0, 0, 0, 0]), s = g.x.sim, i = a.id * 1.7, k = tight ? 11 : 3.2, c = tight ? 4.2 : 1.35, w = amp * (.2 + Math.min(.3, (g.state.weather.windKt || 0) * .012)) * (tight ? 1.6 : 1), n = Math.max(1, Math.ceil(dt / .06)), q = dt / n;
  const fx = w * (Math.sin(s * 1.7 + i) + .6 * Math.sin(s * 2.9 + 2 * i)) - acc * Math.cos(h), fy = w * (Math.sin(s * 2.1 + 3 * i) + .6 * Math.sin(s * 1.3 + i)) - acc * Math.sin(h);
  for (let j = 0; j < n; j++) { o[2] += (fx - k * o[0] - c * o[2]) * q; o[3] += (fy - k * o[1] - c * o[3]) * q; o[0] = clamp(o[0] + o[2] * q, -.4, .4); o[1] = clamp(o[1] + o[3] * q, -.4, .4); }
}
const bob = (g, a, amp) => amp * (.045 * Math.sin(g.x.sim * 2.3 + a.id) + .03 * Math.sin(g.x.sim * 3.7 + 2 * a.id)), yaw = (g, a, amp) => amp * (.05 * Math.sin(g.x.sim * 1.5 + a.id * 2) + .035 * Math.sin(g.x.sim * 2.6 + a.id));
const tilt = (a, p, dt) => { a.pitch += clamp(p - a.pitch, -.22 * dt, .22 * dt); };
function step(g, a, dt) {
  const st = g.state, t = st.time, p = a.phase; if (p === 'h_wait' || p === 'away') { if (!at(g, a)) a.gone = true; return; } // heliMinute wakes them
  if (p !== 'h_out' && !at(g, a)) { a.hold = null; if (p === 'turnaround' || p === 'h_down' || p === 'h_up') { a.d = 0; a.speed = 0; } a.phase = 'h_out'; a.lost = 1; a.props = 1; } // its pad has gone from under it
  if (p === 'h_in') { // over a runway it is well above everybody, unless that lies close to the pad: then it lets them go first
    const w = wayOf(g, a); let stop = 0; a.hold = null; for (const [d, rw] of w.X) if (zAt(d) < 3.4 && a.d > d + 2.6 && a.d < d + 12) { const who = hot(g, rw); if (who && (a.wait || 0) < 26) { stop = Math.max(stop, d + 3); a.hold = 'Waiting for ' + who.flight + ' on runway ' + rw.names.join('/'); } }
    const left = Math.max(0, a.d - stop), h = pointOn(w, a.d)[2] + Math.PI; let v = Math.min(VC, Math.sqrt(2 * ACC * left) + .1); if (!clearOf(g, a, a.x, a.y, h) && (a.wait || 0) < 26) { v = 0; a.hold = a.hold || 'Waiting for another helicopter'; }
    const v0 = a.speed; a.speed += clamp(v - a.speed, -1.6 * dt, 1.1 * dt); if (a.hold && a.speed < .3) a.wait = (a.wait || 0) + dt; a.d = Math.max(0, a.d - a.speed * dt); if (stop && a.d < stop) a.d = stop;
    const near = clamp(1.6 - a.speed * .7, 0, 1); sway(g, a, dt, dt > 0 ? (a.speed - v0) / dt : 0, h, near, false); place(a, w, Math.PI, dt); a.hdg += yaw(g, a, near); a.x += a.o[0]; a.y += a.o[1];
    a.z = zAt(a.d) + bob(g, a, near) + (a.wait > 25 ? Math.min(2, (a.wait - 25) * 2) : 0) * clamp(a.d / 6, 0, 1); a.gear = a.d < 12 ? 1 : 0; tilt(a, a.speed > 3.4 ? -.12 : a.speed > .55 && v < v0 + .02 ? .13 : 0, dt); // nose up as it slows down
    if (a.d < .05) { a.phase = 'h_down'; a.t = 0; a.speed = 0; a.ho = Math.round(a.hdg / (TAU / 8)) * TAU / 8; } return;
  }
  if (p === 'h_down') { // a moment in the hover to line up, then down, held steadier the lower it is
    a.t += dt; const low = a.z < .2; sway(g, a, dt, 0, 0, clamp(a.z / HOV, 0, 1), low); a.x = a.sx + a.o[0]; a.y = a.sy + a.o[1]; a.hdg = turnTo(a.hdg, a.ho ?? a.hdg, .55 * dt); tilt(a, low ? .03 : 0, dt); const off$ = Math.hypot(a.o[0], a.o[1]);
    if (a.t < 1.3) a.z += (HOV + bob(g, a, 1) - a.z) * Math.min(1, 3 * dt); else if (off$ < .1 || a.t > 4) a.z = Math.max(0, a.z - (a.z > .14 ? .17 : .085) * dt); if (a.z <= 0) { a.pitch = 0; landed(g, a); } return;
  }
  if (p === 'turnaround') {
    const stay = a.std - t; a.props = clamp(a.props + (stay < 9 || a.hot && t - a.parkT < 400 ? .22 : t - a.parkT > 4 ? -.11 : 0) * dt, 0, 1); a.lights.beacon = a.lights.strobe = a.lights.landing = a.props > .1; a.gear = 1; if (a.o) { const f = Math.exp(-4 * dt); a.o[0] *= f; a.o[1] *= f; a.o[2] = a.o[3] = 0; a.x = a.sx + a.o[0]; a.y = a.sy + a.o[1]; if (Math.abs(a.o[0]) + Math.abs(a.o[1]) < .002) { delete a.o; a.x = a.sx; a.y = a.sy; } } // it settles on its skids
    if (stay > 0) return; a.isReady = true; if (weatherShut(g, a)) { a.hold = 'Waiting for better weather'; return; } const b = lane(g, a); if (b) { a.hold = 'Waiting for ' + b.flight; return; } if (a.props < 1) return; a.hold = null; a.phase = 'h_up'; a.t = 0; setWay(g, a, a.to); a.ho = pointOn(wayOf(g, a), .6)[2]; g.emit({ type: 'heliUp', x: a.x, y: a.y, id: a.id }); return;
  }
  if (p === 'h_up') { // light on the skids, a careful first few feet, a turn on the spot, and away
    a.t += dt; const amp = clamp(a.z / .2, 0, 1), top = a.t < 2.2 ? .2 : HOV + .12; sway(g, a, dt, 0, 0, amp, a.z < .1); a.x = a.sx + a.o[0]; a.y = a.sy + a.o[1]; a.z = a.z < top ? Math.min(top, a.z + (a.z < .08 ? .09 : .2) * dt) : top; if (a.t > 2.2) a.z = Math.max(0, a.z + bob(g, a, .25) * dt * 4); tilt(a, a.z < .06 ? .02 : 0, dt);
    if (a.t > 1.5) a.hdg = turnTo(a.hdg, a.ho, 1.05 * dt); if (a.t > 3 && Math.abs(angDiff(a.hdg, a.ho)) < .02) { a.phase = 'h_out'; a.d = 0; a.speed = 0; a.wait = 0; off(g, a); } return;
  }
  if (p === 'h_out') {
    if (a.lost) { a.speed = Math.min(VC, a.speed + .8 * dt); a.x += Math.cos(a.hdg) * a.speed * dt; a.y += Math.sin(a.hdg) * a.speed * dt; a.z = Math.min(ZC, a.z + .7 * dt); tilt(a, -.1, dt); a.far = a.x < -5 || a.y < -5 || a.x > N + 5 || a.y > N + 5; if (a.far && Math.hypot(a.x - N / 2, a.y - N / 2) > FAR) a.gone = true; return; }
    const w = wayOf(g, a); let v = VC, up = 0; a.hold = null; for (const [d, rw] of w.X) if (a.d < d + 3 && d - a.d < 10 && hot(g, rw)) up = 1.8; // out it goes, waiting for nobody: higher, where somebody is using a runway on its way
    if (!clearOf(g, a, a.x, a.y, a.hdg) && (a.wait || 0) < 6) { v = 0; if (a.speed < .3) a.wait = (a.wait || 0) + dt; } a.up = clamp((a.up || 0) + clamp(up - (a.up || 0), -.4 * dt, .7 * dt), 0, 2);
    const v0 = a.speed; a.speed += clamp(v - a.speed, -1.6 * dt, .8 * dt); a.d += a.speed * dt; const near = clamp(1.4 - a.speed * .6, 0, 1), h = pointOn(w, a.d)[2]; sway(g, a, dt, dt > 0 ? (a.speed - v0) / dt * .5 : 0, h, near, false); place(a, w, 0, dt); a.x += a.o[0]; a.y += a.o[1]; a.hdg += yaw(g, a, near * clamp(a.d, 0, 1));
    const z = Math.max(HOV + .1, zAt(Math.max(0, a.d - .35))) + a.up; a.z += clamp(z - a.z, -.5 * dt, 1.5 * dt); a.gear = a.d > 9 ? 0 : 1; tilt(a, a.d < w.len && a.speed > .12 ? (a.speed < 3 ? -.17 : -.12) : 0, dt); // nose down to gather speed
    if (a.d >= w.len - .1) { if (a.hops > 0) { a.phase = 'away'; a.visible = false; a.back = t + ri(g, 14, 26); a.sta = Math.round(a.back + 2 * w.len / VC); a.eta = a.sta; } else a.gone = true; }
  }
}
function place(a, w, turn, dt) { const [x, y, h] = pointOn(w, a.d); a.x = x; a.y = y; const to = h + turn, k = angDiff(a.hdg, to); a.hdg = Math.abs(k) < .4 || a.fresh ? to : turnTo(a.hdg, to, 2 * dt); delete a.fresh; a.hdg = Math.atan2(Math.sin(a.hdg), Math.cos(a.hdg)); a.far = x < -5 || y < -5 || x > N + 5 || y > N + 5; a.visible = !a.far; }

// ---- on the pad --------------------------------------------------------------------------------
const FEE = { med: 950, tour: 430, crew: 2400, priv: 460, mil: 1500 }, FUEL = { r44: .1, as50: .35, ec35: .45, a139: 1, s92: 1.9 }, STAY = { med: [26, 48], tour: [9, 14], crew: [34, 52], priv: [70, 300], mil: [32, 55] };
function landed(g, a) {
  const st = g.state, o = st.objects[a.pad], D = st.stats.today, ty = a.role === 'mil' ? 's92' : a.type; a.z = 0; a.phase = 'turnaround'; a.parkT = a.landT = t0(st); a.delay = Math.max(0, Math.round(st.time - a.sta)); a.isReady = false; D.movements++; a.paxOn = a.outPax;
  const fee = Math.round((FEE[a.role] + (a.type === 'as50' && a.role === 'priv' ? 140 : 0) + (a.role === 'crew' ? a.pax * 34 : 0)) * st.fees.landing); a.fee = fee; earn(g, 'heli', fee, a.x, a.y, 'Landing fee'); o.done = (o.done || 0) + 1; o.sum = (o.sum || 0) + fee;
  const q = FUEL[a.type]; if (ITEMS[o.type].pads > 1 && st.fuel.tonnes > q && (a.role !== 'tour' || a.hops % 3 === 0)) { const rev = Math.round(q * st.fuel.price * (1 + st.fuel.markup)); useFuel(g, q); D.fuelT += q; earn(g, 'fuel', rev); o.sum += rev; }
  if (a.role === 'med') addRating(g, .22); if (a.role === 'tour') addRating(g, .02); const [s0, s1] = STAY[a.role]; a.hot = a.role === 'tour' ? 1 : 0; if (a.hot && (st.time % 1440 > 1050 || weatherShut(g, a))) a.hops = 1; /* the last one takes it home */ a.std = a.etd = Math.round(st.time + ri(g, s0, s1)); if (a.role === 'priv' && a.std % 1440 > 1230) a.std = a.etd = (Math.floor(st.time / 1440) + 1) * 1440 + ri(g, 480, 600);
  g.emit({ type: 'heliDown', x: a.x, y: a.y, id: a.id }); const s = st.spotted[ty]; if (s) s.count++; else { st.spotted[ty] = { first: Math.floor(st.time), count: 1 }; news(g, 'firstType', { type: AIRCRAFT[ty].name, x: a.x, y: a.y }); }
}
const t0 = st => st.time;
function off(g, a) { const st = g.state, D = st.stats.today, T = st.stats.total, pax = a.role === 'crew' || a.role === 'tour' ? a.pax + a.outPax : 0; D.movements++; D.flights++; T.flights++; D.pax += pax; T.pax += pax; a.offT = st.time; if (a.role === 'tour') { a.hops--; if (a.hops <= 0) { a.paxOn = a.outPax = 0; } } }

// ---- who comes, and when -----------------------------------------------------------------------
const MED = ['a climber with a broken leg', 'a premature baby and two nurses', 'a heart in a cooler, and a surgeon', 'a farmer who lost an argument with a baler', 'a snowmobiler, very cold and very sorry', 'a trucker from the highway', 'a grandmother and her handbag', 'twins in a hurry to be born'];
const PRIV = ['a rancher looking for his cows', 'an owner-pilot who says it is cheaper than golf', 'a surveyor with a map and a thermos', 'a television crew', 'a developer looking for land', 'a power line inspector', 'a ski guide with wet gloves', 'a vineyard owner and a dog'];
const CAMP = ['a drilling rig', 'a mining camp', 'an oil sands camp', 'a pipeline camp', 'a dam site'], COL = [['#c8322b', '#f2efe6'], ['#22426e', '#f2efe6'], ['#2f6b4a', '#e9d9a0'], ['#e6e2d6', '#a3262a'], ['#1f2937', '#d9c27a'], ['#e08a2e', '#22303c']];
export const weatherShut = (g, a) => { const w = g.state.weather; return w.kind === 'storm' || (a.role === 'med' ? w.visSM < .8 : g._visBad) || (w.windKt || 0) > 38; };
const cap = s => s[0].toUpperCase() + s.slice(1);
function add(g, o) {
  const st = g.state, S = freeSpots(g, o.port); if (!S.length) return null; const [ob, i] = S.sort((a, b) => ITEMS[a[0].type].pads - ITEMS[b[0].type].pads)[o.port || !chance(g, .7) ? S.length - 1 : 0], near = DESTS.filter(d => d.km < (o.role === 'mil' ? 900 : 420)), D = near.length ? near : [...DESTS].sort((a, b) => a.km - b.km).slice(0, 4), from = pick(g, D).id, C = o.col || pick(g, COL);
  const a = { id: ++g.x.aid, kind: 'heli', role: o.role, type: o.type, airline: 'SPC', c1: C[0], c2: C[1], reg: o.reg || makeReg(g, ''), op: o.op, who: o.who ? cap(o.who) : null, x: -60, y: -60, z: ZC, hdg: 0, pitch: 0, phase: 'h_wait', speed: 0, gear: 0, props: 1, pad: ob.id, spot: i, stand: 0, runway: 0, from: o.from || from, to: o.to || o.from || from, pax: o.pax || 0, outPax: o.outPax ?? o.pax ?? 0, paxOn: o.pax || 0, cargo: 0, outCargo: 0, sta: Math.round(st.time + (o.in || 45)), std: Math.round(st.time + (o.in || 45) + STAY[o.role][1]), delay: 0, hold: null, hops: o.hops || 0, visible: false, far: true, d: FAR, t: 0, lights: { beacon: true, nav: true, strobe: true, landing: true } };
  a.flight = o.flight || a.reg; a.callsign = a.flight; a.eta = a.sta; a.etd = a.std; list(g).push(a); if (o.text) { g.log(o.loud ? 'good' : 'info', o.text(a)); if (o.loud || !st.spotted[a.type]) g.emit({ type: 'visitor', id: a.id, kind: a.type, text: o.text(a) }); } return a;
}
const placeName = id => { const d = DESTS.find(d => d.id === id); return d ? d.name : 'town'; };
// The air ambulance is met by one on wheels: it sets off from town when the helicopter reports in, waits beside the pad, and drives off with the patient.
function ambulance(g, a) {
  const st = g.state, o = st.objects[a.pad], v = a.amb ? g._veh.get(a.amb) : null; if (!o) return;
  if (!a.amb && (a.phase === 'h_in' || a.phase === 'h_wait' && a.sta - st.time < 64 && !weatherShut(g, a) || a.phase === 'turnaround' && !a.met)) { a.amb = ambToPad(g, a, o) || -1; return; }
  if (!v || !v.job || v.job.heli !== a.id) return; if (a.phase === 'turnaround' && v.state === 'go' && st.time < a.parkT + 100) { a.std = a.etd = Math.max(a.std, Math.round(st.time + 8)); a.hold = 'Waiting for the ambulance'; } if (a.phase === 'turnaround' && v.state === 'work') { if (!a.met) { a.met = st.time; a.std = a.etd = Math.max(a.std, Math.round(st.time + 22)); a.hold = 'Handing the patient over to the ambulance'; } else if (st.time > a.met + 13) { a.hold = null; sendHome(g, v.id); a.amb = -1; } }
}
export function heliMinute(g) {
  const st = g.state, x = g.x, t = st.time, hr = t % 1440 / 60, P = padsOf(g), L = list(g);
  for (const v of st.vehicles) if (v.job && v.job.heli && v.state !== 'back' && !L.some(a => a.id === v.job.heli)) sendHome(g, v.id); // it flew off without it
  for (const a of L.slice()) {
    if (a.role === 'med') ambulance(g, a);
    const o = st.objects[a.pad]; if (!o) continue; if (a.phase === 'turnaround' && goingAway(g, o)) { a.hops = Math.min(a.hops, 1); a.std = Math.min(a.std, t + 10); }
    if (a.role === 'tour' && (a.phase === 'away' || a.phase === 'h_wait') && (hr > 19 || hr < 8)) { L.splice(L.indexOf(a), 1); continue; } if (a.role !== 'med' && a.phase === 'h_wait' && a.sta < t && (hr > 19.6 || hr < 5.5)) { L.splice(L.indexOf(a), 1); g.log('info', a.flight + ' will not make it before dark and stays home.'); continue; } const due = a.phase === 'h_wait' ? a.sta - 2 * (FAR / VC + 4) : a.phase === 'away' ? a.back : Infinity; if (t < due) continue; if (weatherShut(g, a)) { a.hold = 'Waiting for better weather'; if (t > due + 360) { a.gone = true; L.splice(L.indexOf(a), 1); g.log('info', a.flight + ' stayed home because of the weather.'); } continue; } if (lane(g, a)) { a.hold = 'Waiting for another helicopter'; continue; }
    if (a.phase === 'away') { a.pax = a.paxOn; a.outPax = a.hops > 0 ? ri(g, 2, AIRCRAFT[a.type].pax) : 0; } a.hold = null; a.phase = 'h_in'; a.speed = VC; a.wait = 0; setWay(g, a, a.from); a.d = wayOf(g, a).len; a.fresh = 1; delete a.o; delete a.up; a.z = ZC; a.pitch = -.12; place(a, wayOf(g, a), Math.PI, 0);
  }
  if (!P.length || x.closed || x.hush) return; const H = x.heli || (x.heli = { med: t + rr(g, 90, 300), tour: t + rr(g, 60, 400), priv: t + rr(g, 40, 260), crew: t + rr(g, 60, 200), mil: t + rr(g, 1.2, 4) * 1440 }), w = st.weather, port = P.some(o => ITEMS[o.type].pads > 1), bad = weatherShut(g, {}), k = 1 + st.level * .12;
  if (t > H.med) { H.med = t + rr(g, 9, 23) * 60 / k; if (!(w.kind === 'storm' || w.visSM < .8)) { const n = ri(g, 1, 9); add(g, { role: 'med', type: st.level >= 2 && chance(g, .35) ? 'a139' : 'ec35', col: ['#d3251f', '#f4f5f5'], op: 'Air ambulance', flight: 'MEDEVAC' + n, who: pick(g, MED), pax: 1, outPax: 0, in: 66, loud: true, text: a => 'The air ambulance is on its way in: ' + a.who[0].toLowerCase() + a.who.slice(1) + '.' }); } }
  if (t > H.tour) { const nice = (w.kind === 'clear' || w.kind === 'cloud') && (w.temp ?? 15) > -8 && (w.windKt || 0) < 24; if (hr < 9.4 || hr > 16.5 || !nice || bad) H.tour = t + rr(g, 40, 110); else { H.tour = t + rr(g, 14, 30) * 60 / k; const ty = chance(g, .7) ? 'as50' : 'r44', n = ri(g, 2, AIRCRAFT[ty].pax); add(g, { role: 'tour', type: ty, op: 'Sightseeing flights', who: 'sightseers with cameras', pax: 0, outPax: n, hops: ri(g, 2, 5), in: 46, text: a => 'Sightseeing flights today: ' + a.reg + ', ' + (ty === 'r44' ? 'an R44' : 'an AStar') + ', is coming to pick up passengers.' }); } }
  if (t > H.priv) { H.priv = t + rr(g, 7, 19) * 60 / k; if (hr > 7.5 && hr < 18.5 && !bad) add(g, { role: 'priv', type: chance(g, .5) ? 'r44' : 'as50', op: 'Private', who: pick(g, PRIV), pax: ri(g, 1, 3), in: 46, text: a => a.reg + (a.type === 'as50' ? ', an ' : ', a ') + AIRCRAFT[a.type].name + ' from ' + placeName(a.from) + ', is stopping by: ' + a.who[0].toLowerCase() + a.who.slice(1) + '.' }); else H.priv = t + rr(g, 50, 160); }
  if (port && t > H.crew) { if (hr < 5.8 || hr > 18.6) H.crew = t + rr(g, 30, 70); else { H.crew = t + rr(g, 230, 420); if (!bad) { const n = ri(g, 11, 19), m = ri(g, 11, 19); add(g, { role: 'crew', type: 's92', port: true, col: ['#1f3a5f', '#e8b52c'], op: 'Crew flights', flight: 'CREW' + ri(g, 11, 79), who: 'a shift from ' + pick(g, CAMP), pax: n, outPax: m, in: 48, text: a => a.flight + ' is bringing ' + a.pax + ' people home from ' + a.who.replace(/^A shift from /, '') + ', and takes the next shift out.' }); } } }
  if (port && t > H.mil) { H.mil = t + rr(g, 3.5, 8) * 1440; const us = regionOf(st.region).country === 'US'; if (hr < 8 || hr > 17 || bad) H.mil = t + rr(g, 60, 240); else add(g, { role: 'mil', type: 's92', port: true, col: ['#6b7479', '#8d969a'], op: us ? 'US Marine Corps' : 'Royal Canadian Air Force', reg: us ? String(ri(g, 166700, 166799)) : '1488' + pad2(ri(g, 1, 28)), flight: (us ? 'NIGHTHAWK' : 'STALKER') + ri(g, 11, 59), who: us ? 'a crew that will not say who the seat is for' : 'a crew on the way back to the coast', pax: 4, in: 48, loud: true, text: () => 'A ' + (us ? 'VH-92 of the US Marine Corps' : 'CH-148 Cyclone of the Royal Canadian Air Force') + ' is stopping for fuel at the heliport.' }); }
}

// ---- what a tap tells you ----------------------------------------------------------------------
const PH = { h_wait: 'On its way', h_in: 'On its way in', h_down: 'Setting down', turnaround: 'On the pad', h_up: 'Lifting off', h_out: 'On its way out', away: 'Out with sightseers' }, OUT = new Set(['h_up', 'h_out']);
export function inspectHeli(g, a) {
  const st = g.state, T = AIRCRAFT[a.type], o = st.objects[a.pad], clk = v => { const m = ((Math.floor(v) % 1440) + 1440) % 1440; return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60); }, L = [['Aircraft', a.role === 'mil' ? (a.op[0] === 'U' ? 'VH-92 Patriot' : 'CH-148 Cyclone') : T.name], ['Registration', a.reg], ['Operator', a.op], ['Status', a.phase === 'turnaround' && a.isReady && !a.hold ? 'Starting up' : PH[a.phase]]]; if (a.who) L.push(['Aboard', a.who]); if (a.hold) L.push(['Note', a.hold]); if (o && a.phase !== 'h_out') L.push(['Pad', padName(g, o, a.spot)]);
  if (a.phase === 'h_in') L.push(['Lands', clk(st.time + 2 * (a.d / VC + 6))]); L.push(a.role === 'tour' ? ['Flights left', String(Math.max(0, a.hops))] : OUT.has(a.phase) ? ['To', placeName(a.to)] : ['From', placeName(a.from)]); L.push(['On board', (OUT.has(a.phase) ? a.outPax : a.phase === 'turnaround' ? 0 : a.pax) + ' of ' + T.pax]); if (a.phase === 'turnaround') L.push(['On the pad', Math.max(0, Math.round(st.time - a.parkT)) + ' min'], ['Leaves', clk(Math.max(a.std, st.time))]);
  return { kind: 'aircraft', id: a.id, title: a.flight, lines: L, actions: [{ id: 'follow', label: 'Follow' }] };
}
export const padName = (g, o, i) => { let n = 1; for (const q of padsOf(g)) { if (q === o || q.id === o.id) break; n += ITEMS[q.type].pads; } return 'HP' + (n + i); };
export function padLines(g, o) { const L = [], n = ITEMS[o.type].pads, H = list(g).filter(a => a.pad === o.id && keeps(a)); for (let i = 0; i < n; i++) { const a = H.find(a => a.spot === i); L.push([n > 1 ? 'Spot ' + padName(g, o, i) : 'On it', a ? a.flight + (a.phase === 'turnaround' ? '' : a.phase === 'away' || a.phase === 'h_out' ? ', out with sightseers' : ', on its way') : 'Free']); } L.push(['Landings', String(o.done || 0)], ['Earned', '$' + Math.round(o.sum || 0).toLocaleString('en-CA')]); return L; }
export const onPad = (g, o) => list(g).find(a => a.pad === o.id && a.visible) || null;
export function heliBoard(g, A, D) {
  const st = g.state, t = st.time; for (const a of list(g)) { const o = st.objects[a.pad], stand = o ? padName(g, o, a.spot) : '', p = a.phase; if (a.lost) continue;
    if (p === 'h_wait' || p === 'h_in' || p === 'h_down' || p === 'away' || p === 'turnaround' && t - a.parkT < 25) { const est = p === 'turnaround' ? a.landT : Math.max(a.sta, t + (p === 'h_in' ? 2 * a.d / VC : 2)), late = Math.max(0, Math.round(est - a.sta)); A.push({ time: a.sta, flight: a.flight, place: a.role === 'tour' ? 'Sightseeing' : placeName(a.from), stand, status: p === 'turnaround' ? 'Arrived' : p === 'h_in' ? 'Approach' : p === 'h_down' ? 'Landing' : late > 10 ? 'Delayed' : 'On time', late: late > 10 ? late : 0, why: late > 10 ? a.hold : null, hold: a.hold, id: a.visible ? a.id : undefined }); }
    if (p === 'turnaround' || p === 'h_up' || p === 'h_out') D.push({ time: a.std, flight: a.flight, place: a.role === 'tour' ? 'Sightseeing' : placeName(a.to), stand, status: p === 'turnaround' ? (a.hold ? 'Waiting' : a.isReady ? 'Final call' : 'On time') : 'Departed', late: 0, hold: a.hold, id: a.id }); }
}
