// Emergencies that stop an aircraft on the runway: an engine fire or blown tires. Trucks, foam, a tow to the stand.
//
// g.x.inc = { kind: 'engine' | 'tires', ac, rw, st, t, T, ids, tug, has }. One at a time, days apart.
//   inbound  engine only: declared in the air, crews stand by beside the runway
//   roll     down and stopping          fire   foam (or it burns out by itself)
//   hook     the tug drives up          tow    off the runway and to the stand
// NOTHING here may lock the game. Every stage ends by itself after a while (LIMIT), whatever is missing: no building, no road, no tug,
// a building pulled down half way, the aircraft gone. The aircraft keeps the clearance it landed with, so its way to the stand is free.
import { AIRCRAFT } from '../config.js';
import { clamp, LEN, rr, chance, turnTo, idx, inMap } from './util.js';
import { pointAt, rwPoint, rwAlong, corners } from './graph.js';
import { pathOf, rwName } from './aircraft.js';
import { toRunway, sendHome, okTile } from './vehicles.js';
import { earn, spend, addRating } from './economy.js';
import { news } from './news.js';
import { makeReg } from './flights.js';
const LIMIT = { inbound: 400, roll: 20, fire: 46, hook: 46, tow: 200 }, FOAM = 7;
const rel = (a, f, r) => { const c = Math.cos(a.hdg), s = Math.sin(a.hdg); return [a.x + c * f - s * r, a.y + s * f + c * r]; };
const set = (I, st) => { I.st = st; I.t = 0; };
const has = g => (g._byKind.fire || []).length > 0;
export const blocked = (g, rw) => { const I = g.x.inc; return !!I && I.rw === rw.id && I.st !== 'inbound' && !I.clear; };

// ---- when --------------------------------------------------------------------------------------
const LIGHT = [['has a passenger who needs a doctor', 'medical'], ['has a hydraulic warning', 'hydraulics'], ['has smoke in the galley', 'smoke']];
export function maybeEmergency(g, ac) { // asked for every airline flight as it appears
  const x = g.x, t = g.state.time; if (x.emNext === undefined) x.emNext = Math.max(1440 * 2.2, t + rr(g, .35, .8) * 1440); if (t < x.emNext || x.inc || g.state.aircraft.some(a => a.emerg || a.em === 'tires' && a.phase !== 'turnaround')) return;
  x.emNext = t + rr(g, 3.2, 6) * 1440; const r = rr(g, 0, 1), big = has(g) ? .4 : .2; let k = r < big ? 'engine' : r < .78 ? 'tires' : 'light'; if (k === x.emLast) k = k === 'tires' ? (has(g) ? 'engine' : 'light') : 'tires'; startEmergency(g, ac, k);
}
export function startEmergency(g, ac, k) {
  g.x.emLast = k; if (k === 'tires') { ac.em = 'tires'; return; } // nobody knows until it touches down
  let text, em = 'engine'; if (k === 'engine') { text = 'has an engine fire'; g.x.inc = { kind: 'engine', ac: ac.id, rw: 0, st: 'inbound', t: 0, T: 0, ids: [], tug: 0, foam: 0, has: has(g) }; ac.burn = 1; } else [text, em] = LIGHT[Math.min(2, Math.floor(rr(g, 0, 3)))];
  ac.emerg = true; ac.em = em; ac.readyT = Math.min(ac.readyT, g.x.sim + 2); g.emit({ type: 'emergency', id: ac.id, text: ac.flight + ' ' + text + ' and is coming straight in.' }); g.log('bad', ac.flight + ' ' + text + '. Priority landing.');
}

// ---- crews -------------------------------------------------------------------------------------
const veh = (g, id) => g._veh.get(id) || g.state.vehicles.find(v => v.id === id);
function call(g, I, rw, kind, n) { const ids = toRunway(g, kind, rw, n) || []; for (const id of ids) { const v = veh(g, id); v.inc = 1; v.busy = true; v.leg = 0; } return ids; }
function drive(v, pts) { v.wp = corners([[v.x, v.y], ...pts].map(p => [p[0], p[1], .38])); v.s = 0; v.state = 'drive'; v.wait = 0; }
function approach(g, a, rw, v, side, f, r, pts = []) { // from the edge of the runway along one side of it to a spot beside the aircraft
  v.ring = [v.x, v.y]; const p0 = clamp(rwAlong(rw, v.x, v.y), .7, rw.len - .7), T = rel(a, f, r), p1 = clamp(rwAlong(rw, T[0], T[1]), .7, rw.len - .7), n = rwPoint(rw, p0, 1), m = rwPoint(rw, p0, 0), right = [-Math.sin(a.hdg), Math.cos(a.hdg)], l = side * Math.sign((n[0] - m[0]) * right[0] + (n[1] - m[1]) * right[1] || 1) * Math.abs(r || .85);
  drive(v, [rwPoint(rw, p0, l), rwPoint(rw, p1, l), ...pts, T]);
}
function retire(g, id) { const v = veh(g, id); if (!v || v.state === 'gone') return; v.spray = 0; v.rt = 0; if (v.ring) drive(v, [...(v.back || []), v.ring]); (g.x.crewHome || (g.x.crewHome = [])).push(id); }
export function crewsHome(g, dt) { // back to the edge of the runway the way they came, then home like any truck
  const L = g.x.crewHome; for (let i = L.length - 1; i >= 0; i--) { const v = veh(g, L[i]); if (!v || v.state === 'gone') { L.splice(i, 1); continue; } v.rt = (v.rt || 0) + dt; if (v.state === 'ready') { v.inc = 0; v.busy = false; v.via = okTile(g, v.x, v.y, -1); sendHome(g, v.id); L.splice(i, 1); } else if (v.rt > 40) { v.state = 'gone'; L.splice(i, 1); } }
}
const alive = (g, I, kind) => I.ids.map(id => veh(g, id)).filter(v => v && v.state !== 'gone' && (!kind || v.kind === kind));

// ---- the landing -------------------------------------------------------------------------------
export function incidentTouchdown(g, ac, rw) { // true: an incident begins here
  let I = g.x.inc; if (I && I.ac !== ac.id || ac.em !== 'engine' && ac.em !== 'tires' || ac.em === 'engine' && !I) { if (ac.em === 'tires') ac.em = null; ac.burn = 0; return false; }
  const z = ac.zones[0], c = pathOf(g, ac), L = LEN(ac.type); if (!z || !c) return false; const roll = ac.speed * ac.speed / (2 * Math.max(.5, ac.brake)), lim = z.b - L / 2 - 1.7;
  if (ac.em === 'tires') { I = g.x.inc = { kind: 'tires', ac: ac.id, rw: rw.id, st: 'roll', t: 0, T: 0, ids: [], tug: 0, foam: 0, has: has(g) }; ac.flat = 1; g.emit({ type: 'emergency', id: ac.id, x: ac.x, y: ac.y, text: ac.flight + ' blew its tires landing on ' + rwName(rw) + '. It needs a tow.' }); g.log('bad', ac.flight + ' blew its tires on runway ' + rwName(rw) + '.'); }
  if (I.rw && I.rw !== rw.id) { for (const id of I.ids) retire(g, id); I.ids = []; } I.rw = rw.id; I.has = I.has || has(g); set(I, 'roll');
  ac.halt = Math.max(ac.s + 1.5, Math.min(ac.s + roll * .8, lim)); ac.brake = ac.speed * ac.speed / (2 * Math.max(1, ac.halt - ac.s)); return true;
}

export function incidentTick(g, dt) {
  const I = g.x.inc, a = g._ac.get(I.ac), rw = g.state.objects[I.rw]; I.t += dt; I.T += dt; const over = I.t > LIMIT[I.st];
  if (!a || a.gone) return end(g, null); const L = LEN(a.type), w = L < 1.2 ? .62 : .95, name = rw ? rwName(rw) : '';
  if (I.st === 'inbound') {
    if (over || a.phase === 'taxi_in' || a.phase === 'turnaround') { a.burn = 0; return end(g, a); }
    if (a.phase === 'approach' && I.rw !== a.runway) { for (const id of I.ids) retire(g, id); I.rw = a.runway; const r = g.state.objects[I.rw]; I.ids = r && has(g) ? [...call(g, I, r, 'fire', 2), ...call(g, I, r, 'amb', 1)] : []; }
    return siren(g, I, dt);
  }
  if (!rw) { return release(g, I, a); }
  siren(g, I, dt); if (a.phase !== 'rollout' && I.st !== 'tow') return release(g, I, a);
  if (I.st === 'roll') {
    if (over) a.halt = a.s; if (a.speed > .03 && !over) return; set(I, I.kind === 'engine' ? 'fire' : 'hook'); if (!I.ids.length && has(g)) I.ids = I.kind === 'engine' ? [...call(g, I, rw, 'fire', 2), ...call(g, I, rw, 'amb', 1)] : call(g, I, rw, 'fire', 1);
    I.tug = call(g, I, rw, has(g) ? 'recov' : 'pushback', 1)[0] || 0; if (!I.has) { const v = I.tug && veh(g, I.tug); if (v) v.delay = 14; } return;
  }
  // everybody who has reached the edge of the runway goes on to the aircraft
  let n = 0; if (I.st !== 'tow') for (const v of alive(g, I)) { const fire = v.kind === 'fire', k = fire ? n++ : 0; if (v.state === 'ready' && v.leg === 1) approach(g, a, rw, v, fire ? 1 : -1, fire ? (k ? -.24 : .14) * L : .4 * L, fire ? w : -w); }
  if (I.st === 'fire') {
    const F = alive(g, I, 'fire'), near = F.filter(v => v.state === 'ready' && v.leg >= 2); a.hold = F.length ? (near.length ? 'Fire crews are putting it out' : 'Fire crews are on their way') : 'Burning, and there are no fire crews';
    if (near.length && (near.length === F.length || (I.w = (I.w || 0) + dt) > 5)) { I.foam += dt * (near.length > 1 ? 1 : .6); for (const v of near) { v.spray = 1; v.hdg = turnTo(v.hdg, Math.atan2(a.y - v.y, a.x - v.x), 2 * dt); } a.burn = clamp(1 - I.foam / FOAM, 0, 1); a.foam = clamp(I.foam / FOAM, 0, 1); } else if (!F.length && I.t > 13) a.burn = clamp(1 - (I.t - 13) / 12, 0, 1);
    if (a.burn > 0 && !over) return; I.good = I.foam > 0; a.burn = 0; { const c = a.cid && g.state.contracts.find(c => c.id === a.cid); if (c && c.reg === a.reg) c.reg = makeReg(g, c.airline); } /* the airline sends another one tomorrow */ for (const v of F) v.spray = 0; g.emit({ type: 'incident', ok: I.good, text: I.good ? 'The fire on ' + a.flight + ' is out. A tow is next.' : a.flight + ' has burned itself out. A tow is next.' }); set(I, 'hook');
  }
  if (I.st === 'hook') {
    const T = I.tug && veh(g, I.tug); if (!I.left && (I.kind === 'engine' ? I.t > 1.5 : alive(g, I, 'fire').every(v => v.state === 'ready' && v.leg >= 2) && I.t > 5 || I.t > 26)) { I.left = 1; for (const id of I.ids) retire(g, id); I.ids = []; }
    if (T && T.state !== 'gone' && !over) { a.hold = 'On runway ' + name + ', waiting for a tow'; if (T.state === 'ready' && T.leg === 1) approach(g, a, rw, T, -1, L / 2 + .2, 0, [rel(a, L / 2 + .3, -.85)]); else if (T.state === 'ready' && T.leg >= 2) { T.hdg = turnTo(T.hdg, a.hdg, 2.4 * dt); a.hold = 'Hooking up the tow'; I.h = (I.h || 0) + dt; if (I.h > 2.6) { T.state = 'work'; go(g, I, a); } } return; }
    a.hold = 'No tug could get there. The crew is making it roll'; if (I.t > 9 || over) { if (T) { retire(g, I.tug); I.tug = 0; } go(g, I, a); } return;
  }
  if (I.st === 'tow') {
    const T = I.tug && veh(g, I.tug); if (T && T.state === 'work') { const p = rel(a, L / 2 + .2, 0); T.x += (p[0] - T.x) * Math.min(1, 9 * dt); T.y += (p[1] - T.y) * Math.min(1, 9 * dt); T.hdg = turnTo(T.hdg, a.hdg, 3 * dt); T.via = -1; }
    if (!I.clear && a.zr > 0) { I.clear = 1; if (rw.user !== a.id) { g.emit({ type: 'incident', ok: true, text: 'Runway ' + name + ' is open again.' }); g.log('good', 'Runway ' + name + ' is open again.'); } }
    if (a.phase === 'turnaround' || over) return end(g, a);
  }
}
function go(g, I, a) { for (const id of I.ids) retire(g, id); I.ids = []; delete a.halt; a.towed = 1; a.stuck = 0; a.hold = null; set(I, 'tow'); }
function release(g, I, a) { delete a.halt; a.burn = 0; end(g, a); } // something unexpected: let it taxi in like any other
function end(g, a) {
  const I = g.x.inc, eng = I.kind === 'engine', st = g.state; for (const id of I.ids) retire(g, id); if (I.tug) { const T = veh(g, I.tug); if (T) { if (T.state === 'work') { T.inc = 0; T.busy = false; sendHome(g, T.id, a || undefined); } else retire(g, T.id); } } g.x.inc = null; if (!a) return; delete a.halt; a.towed = 0; a.burn = 0; if (I.st !== 'tow') return;
  const good = eng ? I.good : I.has; if (good) { earn(g, 'grants', eng ? 25000 : 8000, a.x, a.y, 'Safety bonus'); addRating(g, eng ? 1.5 : .5); } else { const c = Math.round(Math.min(eng ? 30000 : 6000, Math.max(0, st.cash) * .2 + 1500) / 100) * 100; spend(g, 'penalties', c); addRating(g, eng ? -1.2 : -.3); }
  g.log(good ? 'good' : 'warn', a.flight + (good ? ' was towed in safely. Everyone is fine.' : ' was dragged in. Everyone is fine, but proper emergency services would have been quicker.')); news(g, (eng ? 'fire' : 'tires') + (good ? 'Good' : 'Bad'), { flight: a.flight, type: AIRCRAFT[a.type].name });
}
function siren(g, I, dt) { I.si = (I.si || 0) - dt; if (I.si > 0) return; const v = alive(g, I).find(v => v.state === 'drive' && !(v.delay > 0)); if (!v) return; I.si = 2.6; g.emit({ type: 'siren', x: v.x, y: v.y }); }
// What the player reads in the list of problems.
export function incidentNote(g) { const I = g.x.inc, a = I && g._ac.get(I.ac); if (!a || I.st === 'inbound' || I.clear) return null; const rw = g.state.objects[I.rw]; return { x: a.x, y: a.y, text: 'Runway ' + (rw ? rwName(rw) : '') + ' is blocked by ' + a.flight + (I.st === 'tow' ? '. It is being towed off.' : I.st === 'fire' ? '. It is on fire.' : I.st === 'hook' ? '. A tow is on its way.' : '.') + (has(g) ? '' : ' Emergency services would clear it faster.') }; }
