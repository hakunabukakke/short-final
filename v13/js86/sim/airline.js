// The player's own airline.
import { AIRCRAFT, DESTS, SPECIALS, rwyFt } from '../config.js';
import { clamp, rnd, rr, ri, SIZE_N, money, clock } from './util.js';
import { earn, spend, build$ } from './economy.js';
import { hurry, newAircraft, makeReg, destName, flyIn, darkAt, unlit, nextLight } from './flights.js';
import { standFits, runwayFits, freeStands, tryShift, bizJet, privType, coRamp } from './aircraft.js';
import { sendHome } from './vehicles.js';
import { parkPoint, standAng } from './graph.js';
import { news } from './news.js';

export const FOUND_COST = 400000;
export const awayMin = km => Math.round(40 + km * .095);        // out, turn at the other end and back, compressed
const premium = type => SPECIALS[type] ? SPECIALS[type].fare : 1;               // people pay extra for a proper aeroplane
export const priceOf = type => SPECIALS[type] ? SPECIALS[type].price : AIRCRAFT[type].price;
const small = type => { const T = AIRCRAFT[type]; return !T.freighter && T.pax < 12 || !!CHARTER[type]; }, CHARTER = { fa50: 3.4, f900: 4.2, fa7x: 5.2, glf6: 6.2, cl60: 4.4, g280: 4.2, glf4: 4.8, glf5: 5.8, ga7c: 6.8, gl7t: 7 }; // the big business jets are hired whole, by the hour: a seat costs what the aircraft does
export const ticket = (km, type) => premium(type) * (95 + km * .155) * (CHARTER[type] || (small(type) ? 2.4 : 1));
const freightRate = km => 1350 + km * .62;                        // dollars a tonne
const freightLoad = fare => clamp(1.12 - .42 * fare, .12, .9);     // shippers count every dollar: how full it flies
const planeOf = (g, id) => g.state.own && g.state.own.planes.find(p => p.id === id);
const tripsPerDay = (type, km) => { const c = awayMin(km) + AIRCRAFT[type].turn * 1.15 + 46; return Math.min(1440 / c, Math.max(1, 990 / c)); };

const SEASONAL = { spring: 1, summer: 1.14, autumn: .97, winter: 1.04 };
function loadFactor(g, type, d, fare, skip) {
  const st = g.state, T = AIRCRAFT[type], pop = st.own ? st.own.pop : 50; let seats = T.pax * tripsPerDay(type, d.km);
  if (st.own) for (const p of st.own.planes) if (p.id !== skip && p.dest === d.id) seats += AIRCRAFT[p.type].pax * tripsPerDay(p.type, d.km);
  const dem = d.demand * (.55 + pop / 110) * Math.pow(fare, -1.6) * (.75 + st.level * .1) * (SEASONAL[st.season && st.season.key] || 1) * (SPECIALS[type] ? 1.5 : 1); return Math.min(.97, 1.04 * (1 - Math.exp(-1.35 * dem / Math.max(1, seats)))) * (fare > 1 ? Math.max(.1, 1 - .65 * (fare - 1)) : 1); // however many want to go, some of them will not pay over the odds
}
function costs(type, km) { const T = AIRCRAFT[type], sm = small(type), burn = T.fuel * clamp(.55 + km / T.range * .9, .5, 1.4); return { burn, ops: (sm ? 420 : 1500 + T.pax * 14 + T.cargo * (T.freighter ? 60 : 12)) + awayMin(km) * (sm ? 3 : 6 + T.pax * .16 + (T.freighter ? 40 : 0)) + T.pax * km * .03 * (sm ? 2 : 1) }; }
export function routeEstimate(g, type, destId, fare = 1) {
  const T = AIRCRAFT[type], d = DESTS.find(d => d.id === destId), bad = r => ({ pax: 0, revenue: 0, fuel: 0, profit: 0, hours: 0, ok: false, reason: r }); if (!T || !priceOf(type)) return bad('That type is not for sale'); if (!d) return bad('Unknown destination');
  fare = clamp(+fare || 1, .5, 2); const c = costs(type, d.km), lf = T.freighter ? freightLoad(fare) : loadFactor(g, type, d, fare, 0), pax = Math.round(T.pax * lf), revenue = Math.round(T.freighter ? T.cargo * lf * 2 * freightRate(d.km) * premium(type) * fare : pax * 2 * ticket(d.km, type) * fare), fuel = Math.round(c.burn * 2 * g.state.fuel.price), other = Math.round(c.ops);
  const far = d.km > T.range * .92, trips = tripsPerDay(type, d.km);
  return { pax, cargo: T.freighter ? Math.round(T.cargo * lf) : 0, revenue, fuel, other, profit: revenue - fuel - other, hours: +(awayMin(d.km) / 60).toFixed(1), trips: +trips.toFixed(1), perDay: Math.round((revenue - fuel - other) * trips), ok: !far, reason: far ? 'Out of range: ' + d.name + ' is ' + d.km + ' km away' : null };
}
export function foundAirline(g, o) {
  const st = g.state; o = o || {}; if (st.own) return { ok: false, reason: 'You already run an airline' }; if (st.level < 2) return { ok: false, reason: 'Become a regional airport first' }; if (st.cash < FOUND_COST) return { ok: false, reason: 'Founding costs ' + money(FOUND_COST), cost: FOUND_COST };
  const name = String(o.name || 'Home Air').slice(0, 24), code = (String(o.code || name).toUpperCase().replace(/[^A-Z]/g, '') + 'XXX').slice(0, 3); build$(g, FOUND_COST, 'fleet');
  st.own = { name, code, c1: String(o.c1 || '#1d4f8c').slice(0, 9), c2: String(o.c2 || '#e9e4d4').slice(0, 9), planes: [], pop: 45 }; g.log('good', name + ' has its operating certificate.'); news(g, 'founded', { airline: name }); return { ok: true, cost: FOUND_COST };
}
// ---- the airline's own hangars ------------------------------------------------------------------
// Every aircraft has a hangar of its own, if there is one it fits in. It goes there when its day is over, and comes out to a gate in the morning.
export const hangars = g => g._stands.filter(s => s.kind === 'base');
export const fitsIn = (s, type) => { const T = AIRCRAFT[type]; return s.size === 'M' ? T.stand !== 'L' && T.span <= 42 && T.len <= 49 : T.span <= 76 && T.len <= 78; };
export function homeOf(g, p) { const s = p.home && g.state.objects[p.home]; return s && s.kind === 'base' ? s : null; }
export function settleIn(g) { // hand out what is free: the big ones choose first, everybody takes the smallest that will do
  const P = g.state.own.planes.filter(p => p.status !== 'sold'), taken = new Set(); for (const p of P) { const h = homeOf(g, p); if (h && !taken.has(h.id)) taken.add(h.id); else delete p.home; } const H = hangars(g); if (taken.size >= H.length) return;
  for (const p of P.filter(p => !p.home).sort((a, b) => AIRCRAFT[b.type].span - AIRCRAFT[a.type].span)) { const s = H.filter(s => !taken.has(s.id) && fitsIn(s, p.type)).sort((a, b) => SIZE_N[a.size] - SIZE_N[b.size] || a.id - b.id)[0]; if (!s) continue; p.home = s.id; taken.add(s.id); g.log('info', p.reg + ' has moved into hangar ' + s.code + '.'); }
}
export function setHome(g, id, hid) { // two that swap homes keep one each, if they fit
  const p = planeOf(g, id), s = g.state.objects[hid]; if (!p || !s || s.kind !== 'base') return { ok: false, reason: 'No such hangar' }; if (!fitsIn(s, p.type)) return { ok: false, reason: 'A ' + AIRCRAFT[p.type].name + ' does not fit in there' }; const q = g.state.own.planes.find(q => q !== p && q.home === s.id), old = homeOf(g, p); if (q) { if (old && fitsIn(old, q.type)) q.home = old.id; else delete q.home; } p.home = s.id; return { ok: true, name: s.code };
}
export function ownShifted(g, ac, stand) { // it has come to rest in the hangar, or at a gate
  const p = planeOf(g, ac.pid), way = ac.shift; delete ac.shift; ac.isReady = false; ac.gate = !!(stand && stand.gate) && AIRCRAFT[ac.type].stand !== 'S' && !bizJet(ac.type); if (!p) { ac.phase = 'stored'; return; }
  if (way === 'in') { ac.phase = 'stored'; ac.inH = 1; ac.hold = 'In its hangar'; ac.gate = false; p.status = 'stored'; } else { delete ac.inH; p.status = 'turnaround'; resume(g, ac); ac.std = Math.max(ac.std, g.state.time + AIRCRAFT[ac.type].turn * .7); }
}
export function homes(g, type) { const T = AIRCRAFT[type], frt = !!T.freighter; return g._stands.filter(s => s.linked && standFits(g, s, { type, freight: frt, kind: 'own' })).length + hangars(g).filter(s => fitsIn(s, type)).length; }
export function buyPlane(g, type) {
  const st = g.state, T = AIRCRAFT[type]; if (!st.own) return { ok: false, reason: 'Found an airline first' }; if (!T || !priceOf(type)) return { ok: false, reason: 'That type is not for sale' }; const cost = priceOf(type); if (SPECIALS[type] && !st.unlocks[type]) return { ok: false, reason: 'Unlock the ' + T.name + ' first' }; if (!SPECIALS[type] && T.lvl > st.level) return { ok: false, reason: 'Needs level ' + T.lvl };
  if (st.cash < cost) return { ok: false, reason: 'Costs ' + money(cost), cost }; if (!g._rws.some(r => runwayFits(r, type))) return { ok: false, reason: 'Your runway is too short: it needs ' + rwyFt(T.rwy) + ', ' + T.rwy + ' tiles' };
  const same = st.own.planes.filter(p => p.status !== 'sold' && SIZE_N[AIRCRAFT[p.type].stand] === SIZE_N[T.stand]).length; if (same >= homes(g, type)) return { ok: false, reason: 'Nowhere to keep it: build another stand or a hangar' };
  build$(g, cost, 'fleet'); const p = { id: ++g.x.pid, type, reg: makeReg(g, 'OWN'), dest: null, fare: 1, acId: 0, status: 'delivery', cond: 100, flown: 0, profit: 0, back: st.time + 50, num: 100 + g.x.pid * 10, loads: null }; st.own.planes.push(p); g.log('good', 'Bought ' + p.reg + ', a ' + T.name + '. It is on its way.'); if (privType(type) && !g._byKind.lounge && !g.x.lngTip) { g.x.lngTip = 1; g.log('info', 'Private flyers like a place of their own: a company lounge, under Services, keeps the private ramps beside it for your own aircraft.'); } return { ok: true, cost, id: p.id };
}
export function sellPlane(g, id) {
  const p = planeOf(g, id), st = g.state; if (!p) return { ok: false, reason: 'No such aircraft' }; if (p.status === 'sold') return { ok: false, reason: 'Already sold' }; const ac = p.acId && g._ac.get(p.acId); if (ac && ac.phase !== 'turnaround' && ac.phase !== 'stored') return { ok: false, reason: 'Wait until it is parked' }; if (ac && ac.phase === 'turnaround' && ac.outPax && ac.svc.board > 0) return { ok: false, reason: 'Passengers are boarding' };
  const v = Math.round(priceOf(p.type) * (.4 + .3 * p.cond / 100)); build$(g, -v, 'fleet'); st.own.past = (st.own.past || 0) + p.profit; p.profit = 0; if (ac) { p.status = 'sold'; p.dest = null; ac.outPax = 0; ac.outCargo = 0; if (ac.phase === 'stored') resume(g, ac); } else st.own.planes.splice(st.own.planes.indexOf(p), 1); g.log('info', p.reg + ' sold for ' + money(v) + '.'); return { ok: true, refund: v };
}
export function assignRoute(g, id, dest, fare) {
  const p = planeOf(g, id); if (!p || p.status === 'sold') return { ok: false, reason: 'No such aircraft' }; if (dest == null || dest === '') { p.dest = null; return { ok: true }; } const e = routeEstimate(g, p.type, dest, fare); if (!e.ok) return { ok: false, reason: e.reason }; p.dest = dest; p.fare = clamp(+fare || 1, .5, 2); return { ok: true, estimate: e };
}
const LOUNGE = 1.15; // what a private flyer pays for being received properly
const quiet = g => { const h = g.state.time % 1440 / 60; return h >= 22 || h < 5.75; };

// ---- hooks from the turnaround -----------------------------------------------------------------
export function ownParked(g, ac) {
  const p = planeOf(g, ac.pid); if (!p) return; p.status = 'turnaround'; ac.go = false; const T = AIRCRAFT[p.type]; if (!ac.fuelTaken) ac.fuelNeed = +(costs(p.type, p.dest ? DESTS.find(d => d.id === p.dest).km : 500).burn).toFixed(2);
  if (ac.rev && privType(p.type) && coRamp(g, g.state.objects[ac.stand])) ac.rev = Math.round(ac.rev * LOUNGE);
  if (ac.rev) { earn(g, 'tickets', ac.rev, ac.x, ac.y, 'Tickets'); p.profit += ac.rev; ac.rev = 0; const late = ac.delay > 20, o = g.state.own; o.pop = clamp(o.pop + (late ? -.5 : .25) + (p.fare < .95 ? .15 : p.fare > 1.25 ? -.25 : 0) + (p.cond < 40 ? -.4 : 0), 0, 100); }
  ac.std = g.state.time + T.turn * 1.2;
}
export function ownReadyToBoard(g, ac) {
  if (ac.go) return true; const p = planeOf(g, ac.pid), st = g.state; if (!p) return true; if (p.status === 'sold') { ac.go = true; ac.outF = ac.flight; return true; }
  if (ac.ferry) { delete ac.ferry; ac.go = true; ac.to = p.last || p.dest || DESTS[0].id; ac.outPax = 0; ac.outCargo = 0; ac.outF = g.state.own.code + p.num; ac.std = st.time; ac.etd = Math.round(st.time); return true; } // out of the way of the crews, empty
  const v = ac.svc, T = AIRCRAFT[p.type]; if (v.deboard < 1 || v.unload < 1) return false; const d = p.dest && DESTS.find(d => d.id === p.dest);
  const dark = d && unlit(g, p.type) && darkAt(st.time + T.turn * .6 + 40 + awayMin(d.km)); if (!d || quiet(g) || dark || p.cond < 12) { if (v.clean >= 1 && v.fuel >= 1) { ac.phase = 'stored'; ac.hold = !d ? 'No route assigned' : p.cond < 12 ? 'Grounded for maintenance' : dark && !quiet(g) ? 'Waiting: it would be back after dark, and the runway has no lights' : 'Parked for the night'; p.status = 'stored'; ac.pax = 0; for (const j of ac.jobs || []) if (j.v) sendHome(g, j.v); ac.jobs = null; } return false; }
  if (v.clean < 1) return false; const lf = clamp(loadFactor(g, p.type, d, p.fare, p.id) * rr(g, .9, 1.08), 0, 1); ac.go = true; if (privType(p.type) && coRamp(g, st.objects[ac.stand])) ac.lng = 1; else delete ac.lng; ac.to = d.id; ac.outPax = Math.round(T.pax * lf); ac.outCargo = +(T.cargo * (T.freighter ? Math.min(1, freightLoad(p.fare) * rr(g, .85, 1.15)) : rr(g, .25, .75))).toFixed(1); ac.outF = g.state.own.code + p.num; ac.std = Math.max(st.time + T.turn * .55, ac.parkT + T.turn); ac.etd = Math.round(ac.std); return true;
}
export function ownCargo(g, ac, k, cost) { const p = planeOf(g, ac.pid); if (p) p.profit -= cost; }
export function ownAirborne(g, ac) {
  const p = planeOf(g, ac.pid), st = g.state; if (!p || p.status === 'sold') return; const d = DESTS.find(d => d.id === ac.to); if (!d) return; const T = AIRCRAFT[p.type], c = costs(p.type, d.km); let rev = T.freighter ? Math.round(ac.outCargo * premium(p.type) * freightRate(d.km) * p.fare) : Math.round(ac.outPax * ticket(d.km, p.type) * p.fare + ac.outCargo * 60);
  if (ac.lng) { rev = Math.round(rev * LOUNGE); delete ac.lng; }
  earn(g, 'tickets', rev, ac.x, ac.y, 'Tickets'); const cost = Math.round(c.ops + c.burn * st.fuel.price); spend(g, 'airline', cost); p.profit += rev - cost; p.flown++; p.status = 'outbound'; p.last = d.id;
  const mx = Math.round((priceOf(p.type) * .0002 + (small(p.type) ? 60 : 300)) * (homeOf(g, p) ? .7 : 1)); spend(g, 'airline', mx); p.profit -= mx; p.cond = Math.max(0, p.cond - rr(g, .9, 1.6) - awayMin(d.km) / 700);
}
export function ownGone(g, ac, lost) {
  const p = planeOf(g, ac.pid), o = g.state.own; if (!p) return; if (p.status === 'sold') { o.planes.splice(o.planes.indexOf(p), 1); return; } p.acId = 0; const d = DESTS.find(d => d.id === (p.last || DESTS[0].id)); p.status = 'away'; p.back = g.state.time + (lost ? 240 : awayMin(d ? d.km : 300) - 18); p.lost = !!lost;
}
function resume(g, ac) { ac.phase = 'turnaround'; ac.go = false; ac.jobs = []; ac.hold = null; ac.isReady = false; ac.svc.board = 0; ac.svc.load = 0; ac.svc.deboard = ac.svc.unload = ac.svc.clean = 1; ac.arrLate = 0; ac.parkT = g.state.time - 5; ac.std = g.state.time + AIRCRAFT[ac.type].turn * .85; }
export function ownTick(g, dm) { // every game minute
  const st = g.state, o = st.own; if (!o) return; const T0 = st.time; settleIn(g);
  if (!g.x.fareTip) { g.x.fareTip = 1; const n = o.planes.filter(p => p.dest && p.fare > 1.4).length; if (n) g.log('warn', 'Travellers compare prices now. ' + (n === 1 ? 'One of your aircraft asks' : n + ' of your aircraft ask') + ' far above the going rate and will fly with empty seats.'); }
  for (const p of o.planes) {
    const T = AIRCRAFT[p.type];
    if ((p.status === 'away' || p.status === 'delivery') && T0 >= p.back - flyIn(g, p.type) - 2 && !p.acId) {
      if (unlit(g, p.type) && darkAt(Math.max(T0 + 40, p.back))) { p.back = nextLight(T0); continue; } // stays where it is until daylight
      if (g.x.closed || g.x.hush) { p.back = T0 + 60; continue; } const del = p.status === 'delivery', d = DESTS.find(d => d.id === (p.last || DESTS[0].id)), lf = del || p.lost ? 0 : clamp(loadFactor(g, p.type, d, p.fare, p.id) * rr(g, .9, 1.08), 0, 1), pax = Math.round(T.pax * lf), cg = del || p.lost ? 0 : +(T.cargo * (T.freighter ? Math.min(1, freightLoad(p.fare) * rr(g, .85, 1.15)) : rr(g, .25, .75))).toFixed(1), sta = Math.max(T0 + flyIn(g, p.type) - 13, p.back);
      const ac = newAircraft(g, { type: p.type, airline: 'OWN', kind: 'own', pid: p.id, c1: o.c1, c2: o.c2, reg: p.reg, flight: o.code + (p.num + 1), callsign: o.name.toUpperCase() + ' ' + (p.num + 1), from: d.id, to: p.dest || d.id, sta, std: sta + T.turn * 1.2, pax, cargo: cg, freight: !!T.freighter });
      ac.rev = del || p.lost ? 0 : Math.round(T.freighter ? cg * premium(p.type) * freightRate(d.km) * p.fare : pax * ticket(d.km, p.type) * p.fare + cg * 60); ac.delivery = del; p.lost = false; p.acId = ac.id; p.status = 'inbound';
    }
    const ac = p.acId && g._ac.get(p.acId); if (!ac || ac.phase !== 'stored') continue;
    const here = st.objects[ac.stand], inH = !!here && here.kind === 'base', home = homeOf(g, p), ask = l => { if (T0 < (p.shT || 0)) return false; const r = tryShift(g, ac, l); if (!r) p.shT = T0 + (r === null ? 20 : 2); return !!r; }; if (!inH && ac.inH) delete ac.inH;
    const go = p.status === 'sold' || p.dest && !quiet(g) && p.cond >= 12 && !g.x.closed && !g.x.hush;
    if (!inH && !p.bay && ac.visible && home && !home.aircraft && (!go || g.x.closed) && ask([home])) { p.status = 'stored'; continue; }
    const doomed = inH && g.x.reserve && g.x.reserve.stands.includes(here.id); if (!p.bay && ac.visible && hurry(g, ac) && (!inH || doomed) && !(unlit(g, p.type) && darkAt(T0 + 10))) { p.status = 'turnaround'; delete ac.inH; resume(g, ac); ac.ferry = 1; continue; }
    p.cond = Math.min(100, p.cond + dm * (inH || p.bay ? .16 : (g._byKind.hangar || []).length ? .06 : .025)); if (p.cond < 12 && T0 > (p.mxT || 0)) { p.mxT = T0 + 600; const c = Math.round(priceOf(p.type) * .012); spend(g, 'airline', c); p.profit -= c; p.cond = 55; g.log('warn', p.reg + ' needed a heavy check. ' + money(c) + '.'); }
    const dd = p.dest && DESTS.find(d => d.id === p.dest); if ((p.dest && !quiet(g) && p.cond >= 12 && !g.x.closed && !g.x.hush && !(unlit(g, p.type) && darkAt(T0 + T.turn * .6 + 40 + awayMin(dd.km)))) || p.status === 'sold') {
      if (p.bay) { const l = freeStands(g, ac).sort((a, b) => SIZE_N[a.size] - SIZE_N[b.size] || (b.gate ? 1 : 0) - (a.gate ? 1 : 0)); const mid = l[0]; if (!mid) { ac.hold = 'In the hangar, waiting for a free stand'; continue; } p.bay = false; ac.stand = mid.id; mid.aircraft = ac.id; ac.visible = true;[ac.x, ac.y] = parkPoint(mid, ac.type); ac.hdg = standAng(mid); ac.gate = !!mid.gate && !bizJet(ac.type); }
      if (inH && p.status !== 'sold') { const l = freeStands(g, ac); if (l.length) ask(l); if (ac.phase === 'stored') ac.hold = l.length ? 'In its hangar, about to come out' : 'In its hangar, waiting for a free ' + (ac.freight ? 'cargo stand' : bizJet(ac.type) ? 'private ramp' : 'gate'); continue; }
      delete ac.inH; if (p.status !== 'sold') p.status = 'turnaround'; resume(g, ac);
    }
  }
}
