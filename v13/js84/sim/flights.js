// Contracts, offers, schedules, visitors and what happens to an aircraft between touchdown and takeoff.
import { schoolParked, schoolGo, schoolOff, planeOfSchool } from './school.js';
import { era } from '../eras.js';
import { maybeEmergency, incidentTouchdown } from './incident.js';
import { N, ITEMS, AIRCRAFT, AIRLINES, SPECIAL_OPERATORS, MILITARY, DESTS, G, isHangar, rwyFt } from '../config.js';
import { clamp, rnd, rr, ri, pick, chance, clock, SIZE_N, LEN, money, shortMoney, effLen, opName, pad2, fitsLen } from './util.js';
import { useFuel, earn, spend, addRating } from './economy.js';
import { rampW } from './geom.js';
import { kept, spareRamps, regate, tryDeparture, bayWay, releaseAll, runwayFits, standFits, sizeOf, fboRamp , privType } from './aircraft.js';
import { dispatch, sendHome, sendFire } from './vehicles.js';
import { ownParked, ownAirborne, ownGone, ownReadyToBoard, ownCargo } from './airline.js';
import { news } from './news.js';
import { shutSpells, shutIn } from './weather.js';
import { icing, baysOf, sprayed } from './deice.js';
import { mark, past, renewFee, TERM, AGAIN, bonusOf, penaltyOf } from './extras.js';
import { CITY, regionOf } from '../regions.js';

export const flightName = ac => ac.flight;
// An inbound flight shows up this long before its slot. Airlines learn how long the taxi in takes at your field and plan for it.
export const flyIn = (g, type) => clamp((g.x.inMin[AIRCRAFT[type].stand] || 36) * 1.05 + 9, 42, 170);
// A slot in the timetable is the minute the wheels touch. WHEELS: minutes from the turn on to base to the touchdown. The stand is reached as long after that as
// the taxi in usually takes here, and the departure follows a turnaround later.
export const LEAD = 58, WHEELS = 22; /* state.pad: minutes more in the timetable, for a field with a long way to the runway */ export const inGate = (g, due, type) => due + flyIn(g, type) - WHEELS, offGate = (g, due, type) => Math.round((inGate(g, due, type) + AIRCRAFT[type].turn * 1.1 + 40 + (g.state.pad || 0)) / 5) * 5;
export const baseFee = t => { const T = AIRCRAFT[t]; return (era.fee || 1) * (T.pax < 12 ? 750 + T.fuel * 260 : 1500 + T.pax * 32 + T.cargo * (T.freighter ? 230 : 90)); };
const PHON = { A: 'ALFA', B: 'BRAVO', C: 'CHARLIE', D: 'DELTA', E: 'ECHO', F: 'FOXTROT', G: 'GOLF', H: 'HOTEL', I: 'INDIA', J: 'JULIETT', K: 'KILO', L: 'LIMA', M: 'MIKE', N: 'NOVEMBER', O: 'OSCAR', P: 'PAPA', Q: 'QUEBEC', R: 'ROMEO', S: 'SIERRA', T: 'TANGO', U: 'UNIFORM', V: 'VICTOR', W: 'WHISKEY', X: 'XRAY', Y: 'YANKEE', Z: 'ZULU' };
const AL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', lt = (g, n) => { let s = ''; for (let i = 0; i < n; i++) s += AL[Math.floor(rnd(g) * 26)]; return s; };
export function makeReg(g, code) {
  if (code !== 'ALB' && code !== 'SAK' && regionOf(g.state.region).country === 'US') return 'N' + ri(g, 100, 999) + lt(g, 2); if (code === 'ALB') return 'G-' + lt(g, 4); if (code === 'SAK') return 'JA' + ri(g, 100, 899) + lt(g, 1); if (code === 'LON' || code === 'HBX' || code === 'TIT') return 'N' + ri(g, 100, 999) + lt(g, 2); return 'C-' + (chance(g, .5) ? 'F' : 'G') + lt(g, 3);
}
const svc0 = () => ({ deboard: 0, unload: 0, fuel: 0, clean: 0, board: 0, load: 0 });

export function newAircraft(g, o) {
  if (o.due !== undefined) { o.sta = inGate(g, o.due, o.type); if (o.std === undefined) o.std = offGate(g, o.due, o.type); }
  const T = AIRCRAFT[o.type], x = g.x, ac = {
    id: ++x.aid, type: o.type, airline: o.airline, c1: o.c1, c2: o.c2, reg: o.reg, flight: o.flight, callsign: o.callsign, x: -40, y: -40, z: 0, hdg: 0, pitch: 0, bank: 0, phase: 'inbound', speed: 0, gear: 1, props: 1,
    stand: 0, runway: 0, from: o.from, to: o.to, pax: o.pax || 0, paxOn: o.pax || 0, cargo: o.cargo || 0, eta: Math.round(o.sta), etd: Math.round(o.std), delay: 0, hold: null, svc: svc0(), lights: { beacon: true, nav: true, strobe: true, landing: true }, visible: false,
    sta: o.sta, std: o.std, cid: o.cid || 0, pid: o.pid || 0, ga: 0, freight: !!T.freighter || !!o.freight, outF: o.outF || o.flight, outPax: o.outPax || 0, outCargo: o.outCargo || 0, readyT: x.sim + Math.max(0, (o.sta - g.state.time - flyIn(g, o.type)) / 2), kind: o.kind || 'contract', emerg: false, stuck: 0, gas: 0, ord: 0, t: 0, cg: 0, cr: 0, zg: 0, zr: 0, dep: false,
  };
  ac.due = o.due ?? Math.round(g.state.time + (ac.readyT - x.sim) * 2 + WHEELS); g.state.aircraft.push(ac); g._ac.set(ac.id, ac); if (o.kind !== 'visitor' && o.kind !== 'special') flowControl(g, ac); return ac;
}
// Bad weather here when it would land: it waits at the airport it comes from instead of overhead. Its timetable moves with it, so nobody is blamed.
function flowControl(g, ac) {
  const ils = g._rws.some(r => r.ils && runwayFits(r, ac.type)); let to = 0, fog = false; for (const s of shutSpells(g)) if (ac.due + to > s.from - 6 && ac.due + to < s.to + 4 && (s.kind === 'storm' || !ils)) { to = s.to + rr(g, 8, 40) - ac.due; fog = s.kind !== 'storm'; }
  if (to < 6) return; to = Math.min(280, Math.round(to)); ac.readyT += to / 2; ac.sta += to; ac.std += to; ac.eta = Math.round(ac.sta); ac.etd = Math.round(ac.std); ac.hold = 'Held on the ground at ' + destName(ac.from) + ': ' + (fog ? 'fog' : 'a thunderstorm') + ' here'; ac.held = to; g.log('info', ac.flight + ' leaves ' + destName(ac.from) + ' ' + to + ' minutes later because of the weather here.');
}

// ---- capacity and offers -----------------------------------------------------------------------
// Minutes a stand is tied up per turn, counting the taxi in it is reserved for (learned from this field) and the push back.
const standBusyMin = (g, t) => AIRCRAFT[t].turn * 1.1 + 48 + (g.x.inMin[AIRCRAFT[t].stand] || 36);
export function standBudget(g, size, freight) { // {have, used} in stand-minutes a day, bigger stands help smaller sizes
  const st = g.state; let have = 0, used = 0;
  for (const s of g._stands) if (s.linked && !s.shut && s.kind !== 'ga' && s.kind !== 'sch' && !isHangar(s) && (s.kind === 'cargo') === freight && (size === 'S' ? s.size === 'S' : SIZE_N[s.size] >= SIZE_N[size])) have += 780;
  for (const c of st.contracts) { const T = AIRCRAFT[c.type]; const f = !!T.freighter; if (f === freight && (size === 'S' ? T.stand === 'S' : SIZE_N[T.stand] >= SIZE_N[size])) used += c.perDay * standBusyMin(g, c.type); }
  if (st.own && !freight) for (const p of st.own.planes) { const T = AIRCRAFT[p.type]; if (size === 'S' ? T.stand === 'S' : SIZE_N[T.stand] >= SIZE_N[size]) used += 480; }
  return { have, used };
}
// Turns a day the runways are booked for, and how many they can be without anybody queueing: 17 each, 10 with a single exit. An aircraft of the player's own counts as four.
export function runwayBook(g) {
  const st = g.state; let cap = 0, used = 0; for (const r of g._rws) cap += g.conns(r.id).length >= 2 ? 17 : g.conns(r.id).length ? 10 : 0; for (const c of st.contracts) used += c.perDay; if (st.own) used += st.own.planes.length * 4; return { cap, used };
}
// How full the airport is, part by part: 1 is as much as runs smoothly, with a stand to spare when somebody is late. extra: with this offer as well.
const EASY = .8, NAMES = { S: 'small stands', M: 'standard stands', L: 'heavy stands', cM: 'cargo stands', cL: 'heavy cargo stands' };
export function fullness(g, extra = null) {
  const L = [], st = g.state, T = extra && AIRCRAFT[extra.type], { cap, used } = runwayBook(g), n = extra ? extra.perDay : 0; if (cap) L.push({ k: 'runway', name: g._rws.length > 1 ? 'runways' : 'runway', v: (used + n) / cap, item: 'runway' });
  for (const f of [false, true]) for (const z of ['S', 'M', 'L']) { if (f && z === 'S') continue; const b = standBudget(g, z, f), mine = T && !!T.freighter === f && (z === 'S' ? T.stand === 'S' : SIZE_N[T.stand] >= SIZE_N[z]); let u = b.used; if (mine) u += n * standBusyMin(g, extra.type); if (!(b.have > 0) || !u) continue; L.push({ k: (f ? 'c' : '') + z, name: era.id ? standName(z) + 's' : NAMES[(f ? 'c' : '') + z], v: u / (b.have * EASY), item: f ? (z === 'L' ? 'cargo_l' : 'cargo_m') : 'stand_' + z.toLowerCase() }); }
  const p = paxPerHourBooked(g) + (T && T.pax >= 20 && !T.freighter ? n * T.pax * 1.6 / 14 : 0); if (g._termCap > 0 && p > 0) L.push({ k: 'term', name: 'terminal', v: p / (g._termCap * 1.15), item: 'term_m' });
  return L.sort((a, b) => b.v - a.v);
}
export function dayPlan(g) { const hours = new Array(24).fill(0); for (const c of g.state.contracts) for (const s of c.slots) hours[Math.floor(s / 60) % 24]++; return { hours, ...runwayBook(g) }; }
// What a stand of each size is called: a tie-down, in the days before concrete.
const STANDS = { S: 'light stand', M: 'standard stand', L: 'heavy stand' }, standName = z => era.id ? ITEMS['stand_' + z.toLowerCase()].name.toLowerCase() : STANDS[z];
const isJetBig = t => AIRCRAFT[t].stand === 'L' || AIRCRAFT[t].stand === 'M' && AIRCRAFT[t].engines === 'jet' && (AIRCRAFT[t].pax >= 100 || AIRCRAFT[t].cargo >= 20);
export function needsFor(g, o) {
  const T = AIRCRAFT[o.type], n = [], st = g.state, frt = !!T.freighter, sz = T.stand;
  const best = g._rws.reduce((m, r) => Math.max(m, effLen(r)), 0); n.push({ text: 'Runway of ' + rwyFt(T.rwy) + ', ' + T.rwy + ' tiles' + (best < T.rwy ? ' (yours is ' + rwyFt(best) + ', ' + Math.floor(best) + ')' : ''), ok: best >= T.rwy });
  const b = standBudget(g, sz, frt), nm = frt ? (sz === 'L' ? 'heavy cargo stand' : 'cargo stand') : standName(sz);
  const count = g._stands.filter(s => s.linked && standFits(g, s, { type: o.type, freight: frt })).length, room = b.used + o.perDay * standBusyMin(g, o.type) <= b.have * EASY * 1.02;
  n.push({ text: !count ? 'A ' + nm + ' with a taxi route' : room ? 'Room on a ' + nm : 'One more ' + nm + ' (yours are full)', ok: count > 0 && room });
  if (T.pax >= 20 && !frt) { const cap = g._termCap, need = T.pax * .75; n.push({ text: 'Terminal space for ' + Math.round(need) + ' passengers an hour', ok: cap >= need * .85 && cap > 0 && paxPerHourBooked(g) + o.perDay * T.pax * 1.6 / 14 <= cap * 1.15 }); }
  const fit = g._rws.filter(r => fitsLen(r, o.type)); if (fit.length) { const { cap, used } = runwayBook(g); if (used + o.perDay > cap) n.push({ text: g._rws.some(r => g.conns(r.id).length < 2) ? 'A second taxiway exit: the runway has no time left' : 'Another runway: this one has no time left', ok: false }); }
  if (isJetBig(o.type)) n.push({ text: 'Emergency services', ok: !!(g._byKind.fire && g._byKind.fire.length) });
  if (frt) n.push({ text: 'Cargo warehouse', ok: !!(g._byKind.warehouse && g._byKind.warehouse.length) });
  if (o.night || (o.slots && o.slots.some(darkAt))) n.push({ text: 'Runway lights, because some flights land after dark', ok: g._rws.some(r => r.lights && effLen(r) >= T.rwy) });
  return n;
}
export function paxPerHourBooked(g) { let p = 0; for (const c of g.state.contracts) p += c.perDay * AIRCRAFT[c.type].pax * 1.6; if (g.state.own) for (const q of g.state.own.planes) if (q.dest) p += 5 * AIRCRAFT[q.type].pax * 1.5; return p / 14; }
// The slot coordinator spreads arrivals out: each slot is nudged to the emptiest spot near its ideal time.
// Passengers fly from early morning until late in the evening where a runway is lit, and until nine where none is. Freight likes the night.
export function makeSlots(g, n, night, type) {
  const out = [], a = night ? 1290 : 390, b = night ? 1290 + 420 : type && !unlit(g, type) ? 1370 : 1260, step = (b - a) / n, off = rr(g, .2, .8), taken = []; for (const c of g.state.contracts) for (const s of c.slots) taken.push(s);
  for (let i = 0; i < n; i++) { const ideal = a + (i + off) * step, w = Math.min(step * .5, 70); let best = ideal, bd = -1; for (let k = -w; k <= w; k += 5) { const t = ideal + k; let d = 45; for (const s of taken) { const e = Math.abs(((s - t) % 1440 + 2160) % 1440 - 720); if (e < d) d = e; } d -= Math.abs(k) * .02; if (d > bd) { bd = d; best = t; } } const m = Math.round(clamp(best, a, b) / 5) * 5 % 1440; out.push(m); taken.push(m); }
  return out.sort((x, y) => x - y);
}
const destFor = (g, type) => { const T = AIRCRAFT[type], big = T.stand === 'L'; const l = DESTS.filter(d => d.km < T.range * .85 && (T.pax < 12 ? d.km < 1300 : T.pax < 90 ? d.km < 1500 : big ? d.km > 2500 : d.km > 380)); return pick(g, l.length ? l : DESTS.slice(0, 3)).id; };
export function makeOffer(g, code, type, extra = {}) {
  const T = AIRCRAFT[type], st = g.state, night = extra.night !== undefined ? extra.night : (T.freighter && !unlit(g, type) && chance(g, T.stand === 'M' ? .4 : .8)), perDay = extra.perDay || (T.stand === 'L' ? ri(g, 1, 2) : ri(g, 1, era.id ? 2 : st.level < 2 ? 1 : 2 + (T.stand === 'M' ? 1 : 0) + (st.level > 3 && T.stand === 'M' ? 1 : 0)));
  const o = { id: ++g.x.cid, airline: code, type, dest: extra.dest || destFor(g, type), perDay, slots: makeSlots(g, perDay, night, type), fee: Math.round(baseFee(type) * rr(g, .92, 1.12) * (1 + (st.rating - 50) / 250) / 50) * 50, happy: 60, onTime: 1, flown: 0, cancelled: 0, size: T.stand, cargo: !!T.freighter || code === 'NOR', night, daysLeft: extra.days || ri(g, ...TERM), expires: st.time + rr(g, 1300, 2700), needs: [], num: ri(g, 10, 89) * 10 };
  o.needs = needsFor(g, o); return o;
}
// What the fees do to who comes: how much longer it takes until the next offer, until the next private visitor, and seats left empty.
// Fuel sold dear. Up to a fifth over the market nobody minds. Above that crews fill up elsewhere and take only what they need, airlines sulk, and private pilots go where it is cheaper.
const greed = F => Math.max(0, (F.markup || 0) - .2);
export const fuelShare = F => 1 - .9 * greed(F), fuelMood = F => 3 * greed(F), fuelOffers = F => 1 + .4 * greed(F), fuelVisits = F => 1 + greed(F);
export const offerSlow = f => clamp(1 + (f.landing - 1) * .6 + (f.pax - 1) * .3 + (f.parking - 1) * .2, .45, 3), visitSlow = f => clamp(1 + (f.landing - 1) * .4 + (f.parking - 1) * .7, .4, 3), PAXOFF = .12;
// The pace of the game: two or three offers a day, each for a few flights, so that a timetable grows over weeks and not in an afternoon.
const MAXOFF = [0, 1, 3, 4, 4], EVERY = [330, 620], CHARTERS = 3; // a private airfield has room for a charter or two, not for a timetable
export function offerTick(g) { // once every game half hour
  const st = g.state, before = st.offers.length; st.offers = st.offers.filter(o => o.expires > st.time);
  for (const o of st.offers) o.needs = needsFor(g, o);
  // A warehouse and a free cargo stand, and nobody uses them yet: a freight airline hears of it before anybody else gets a word in.
  const idle = freightReady(g) && !st.contracts.some(c => AIRCRAFT[c.type].freighter) && !st.offers.some(o => AIRCRAFT[o.type].freighter && o.needs.every(n => n.ok));
  if (st.level < 2 && st.contracts.length >= (era.contracts || CHARTERS) + (era.must && era.must(g) ? 1 : 0)) { st.offers.length = 0; return; }
  const over = (fullness(g)[0] || { v: 0 }).v > 1, max = over ? 1 : era.offers || MAXOFF[st.level] || 4, x = g.x, hr = st.time % 1440 / 60;
  if (!x.cid && !st.contracts.length && !era.id) x.nextOffer = Math.min(x.nextOffer, 720); // the very first one calls around noon on the first day: signing it is one of the first tasks
  // A full airport is left in peace, and nobody rings at night.
  while (st.offers.length > max + 1) { const i = st.offers.findIndex(o => !o.needs.every(n => n.ok)); st.offers.splice(Math.max(0, i), 1); }
  if (!idle && (hr < 7 || hr > 20)) return; if (!idle && (st.offers.length >= max || st.time < x.nextOffer)) return;
  const must = era.must && era.must(g), combos = []; for (const code in AIRLINES) { const a = AIRLINES[code]; if (a.lvl > st.level) continue; for (const t of a.types) { const T = AIRCRAFT[t]; if (T.lvl <= st.level) combos.push([code, t]); } }
  // Alternate: something you can fly today, then something to build for. Never two offers for the same airline and type.
  const have = new Set(st.offers.map(o => o.airline + o.type)); const fresh = combos.filter(([c, t]) => !have.has(c + t)); if (!fresh.length) return;
  const can = [], cannot = []; for (const [c, t] of fresh) (needsFor(g, { type: t, perDay: 2, night: false }).every(n => n.ok) ? can : cannot).push([c, t]);
  const wantCan = !st.offers.some(o => o.needs.every(n => n.ok)); let src = wantCan && can.length ? can : cannot.length && (chance(g, .35) || !can.length) ? cannot : can; if (!src.length) src = fresh; if (idle) { const f = can.filter(([, t]) => AIRCRAFT[t].freighter); if (f.length) src = f; else if (st.offers.length >= max || st.time < x.nextOffer) return; } if (must && can.some(([c, t]) => c === must[0] && t === must[1])) src = [must];
  // Bigger aircraft are the ones worth writing about.
  let tot = 0; const w = src.map(([, t]) => { const v = Math.sqrt(AIRCRAFT[t].pax * 1 + AIRCRAFT[t].cargo * 5 + 8); tot += v; return v; }); let r = rnd(g) * tot, k = 0; while (k < w.length - 1 && (r -= w[k]) > 0) k++;
  const o = makeOffer(g, src[k][0], src[k][1], must && src[k] === must ? { perDay: 2, days: 7 } : {}); if ((src === can || idle || must) && !o.needs.every(n => n.ok)) { while (o.perDay > 1 && !o.needs.every(n => n.ok)) { o.perDay--; o.slots = makeSlots(g, o.perDay, o.night, o.type); o.needs = needsFor(g, o); } }
  st.offers.push(o); x.nextOffer = st.time + rr(g, ...EVERY) * offerSlow(st.fees) * fuelOffers(st.fuel) * (era.id ? .55 : st.level < 2 && st.contracts.length ? 2 : 1) / (.8 + st.level * .15 + st.rating / 300);
  g.emit({ type: 'offer', id: o.id }); g.log('info', AIRLINES[o.airline].name + ' would like ' + o.perDay + (o.perDay > 1 ? ' flights' : ' flight') + ' a day with the ' + AIRCRAFT[o.type].name + '.');
}
export function acceptOffer(g, id) {
  const st = g.state, i = st.offers.findIndex(o => o.id === id); if (i < 0) return { ok: false, reason: 'That offer is no longer open' }; const o = st.offers[i]; o.needs = needsFor(g, o);
  const miss = o.needs.filter(n => !n.ok); if (miss.length) return { ok: false, reason: 'You still need: ' + miss.map(n => n.text[0].toLowerCase() + n.text.slice(1)).join('; ') };
  st.offers.splice(i, 1); const c = addContract(g, o); g.log('good', AIRLINES[o.airline].name + ' signed for ' + o.perDay + ' a day to ' + destName(o.dest) + '.'); news(g, 'contract', { airline: AIRLINES[o.airline].name, dest: destName(o.dest), n: o.perDay, type: AIRCRAFT[o.type].name }); return { ok: true, id: c.id };
}
export function addContract(g, o) {
  const c = { ...o }; delete c.expires; delete c.needs; c.due = c.slots.map(s => { const base = Math.floor(g.state.time / 1440) * 1440 + s; return base - LEAD * .6 < g.state.time ? base + 1440 : base; }); c.reg = makeReg(g, c.airline); c.ends = g.state.time + c.daysLeft * 1440; c.term = c.daysLeft; c.streak = 0; c.began = Math.floor(g.state.time); c.earned = 0; g.state.contracts.push(c); return c;
}
// Ending it early costs a quarter of what is still to come, overbooked or not. Letting it run out costs nothing.
export const breakFee = (g, c) => penaltyOf(c);
export function cancelContract(g, id) {
  const st = g.state, i = st.contracts.findIndex(c => c.id === id); if (i < 0) return { ok: false, reason: 'No such contract' }; const c = st.contracts[i], fee = penaltyOf(c), A = AIRLINES[c.airline].name;
  past(g, c, 'Ended early by you, penalty ' + money(fee)); st.contracts.splice(i, 1); spend(g, 'penalties', fee, 'Ending the contract with ' + A); addRating(g, -.8); g.log('warn', 'You ended the contract with ' + A + '. Penalty ' + money(fee) + '.'); return { ok: true, cost: fee };
}
// The answer to an airline whose contract is complete and that would like another term. It goes on flying until it hears, and hearing nothing by midnight means yes.
export function answerContract(g, id, yes) {
  const st = g.state, i = st.contracts.findIndex(c => c.id === id), c = st.contracts[i]; if (!c || !c.ask) return { ok: false, reason: 'That one has been answered' }; const A = AIRLINES[c.airline].name, b = c.ask.bonus; delete c.ask;
  if (yes) g.log('good', A + ' signed for ' + AGAIN + ' more days at ' + money(c.fee) + ' a turn.'); else { past(g, c, 'Completed, bonus ' + money(b)); st.contracts.splice(i, 1); g.log('info', 'You thanked ' + A + ' and did not renew.'); } return { ok: true };
}
export function letRunOut(g, id, on) { const c = g.state.contracts.find(c => c.id === id); if (!c) return { ok: false, reason: 'That contract has ended' }; if (on) c.last = true; else delete c.last; return { ok: true }; }
export const destName = id => { const d = DESTS.find(d => d.id === id); return d ? d.name : CITY[id] ? CITY[id][0] : id; };

// ---- darkness -----------------------------------------------------------------------------------
export const darkAt = t => { const h = ((t % 1440) + 1440) % 1440 / 60; return h > 21.6 || h < 6.1; };       // too close to the night to count on landing in daylight
export const unlit = (g, type) => !g._rws.some(r => r.lights && runwayFits(r, type));
export const nextLight = t => { const d = Math.floor(t / 1440) * 1440 + 400; return d > t ? d : d + 1440; };

// ---- schedule ----------------------------------------------------------------------------------
export function scheduleTick(g) { // every game minute
  const st = g.state, t = st.time;
  if (g.x.closed) return closedTick(g); if (g.x.hush) { for (const c of st.contracts) for (let i = 0; i < c.due.length; i++) if (t >= c.due[i] - 72) c.due[i] += 1440; g.x.nextGA = Math.max(g.x.nextGA, t + 20); return; } // the airshow: everybody pauses
  for (const c of st.contracts.slice()) for (let i = 0; i < c.due.length; i++) if (t >= c.due[i] - 72) {
    const sta = c.due[i]; c.due[i] += 1440; if (unlit(g, c.type) && darkAt(sta)) { c.cancelled++; c.happy = Math.max(0, c.happy - 3); mark(g, c, 'dark', -3); st.stats.today.cancelled++; g.log('bad', c.airline + (c.num + i * 2) + ' is cancelled: it lands after dark and the runway has no lights.'); continue; } const A = AIRLINES[c.airline], T = AIRCRAFT[c.type], lf = clamp(rr(g, .66, .95) - (st.fees.pax - 1) * PAXOFF, .4, .98), lo = clamp(rr(g, .66, .95) - (st.fees.pax - 1) * PAXOFF, .4, .98), num = c.num + i * 2;
    const ac = newAircraft(g, { type: c.type, airline: c.airline, c1: A.c1, c2: A.c2, reg: chance(g, .4) ? makeReg(g, c.airline) : c.reg, flight: c.airline + num, outF: c.airline + (num + 1), callsign: A.call + ' ' + num, from: c.dest, to: c.dest, cid: c.id, due: sta, freight: !!T.freighter,
      pax: c.cargo ? 0 : Math.round(T.pax * lf), outPax: c.cargo ? 0 : Math.round(T.pax * lo), cargo: +(T.cargo * (T.freighter ? rr(g, .6, .95) : c.cargo ? rr(g, .7, 1) : rr(g, .15, .6))).toFixed(1), outCargo: +(T.cargo * (T.freighter ? rr(g, .5, .95) : c.cargo ? rr(g, .5, 1) : rr(g, .1, .55))).toFixed(1) });
    nightStop(g, ac, sta); if (!era.id) maybeEmergency(g, ac);
  }
  if (!era.id) { nightFreight(g); military(g); }
  if (t >= g.x.nextGA) visitor(g); if (!era.id && Math.floor(t) % 10 === 0) specials(g);
}
// ---- closed for construction -------------------------------------------------------------------
// Nobody new comes in and whoever is parked leaves as soon as it can. Airlines are told beforehand: for a day they take it well.
const GRACE = 1440;
export function setClosed(g, on) {
  const st = g.state; if (!!g.x.closed === !!on) return { ok: true, closed: !!on }; if (!on) { g.x.closed = null; g.x.nextGA = Math.max(g.x.nextGA, st.time + 30); g.log('good', st.name + ' is open again.'); return { ok: true, closed: false }; }
  g.x.closed = { at: st.time, n: 0, clear: 0 }; g.log('info', st.name + ' is closed for construction. Whoever is here leaves, nobody new comes in.'); closedTick(g); return { ok: true, closed: true };
}
function closedTick(g) {
  const st = g.state, t = st.time, C = g.x.closed, sore = t - C.at > GRACE;
  for (const c of st.contracts) for (let i = 0; i < c.due.length; i++) if (t >= c.due[i] - 72) { c.due[i] += 1440; C.n++; if (sore) { c.happy = Math.max(t - C.at > GRACE * 3 ? 0 : 20, c.happy - 1.5); mark(g, c, 'shut', -1.5); } }
  for (const a of st.aircraft) { if (a.emerg || g.x.inc && g.x.inc.ac === a.id) continue; if (a.phase === 'approach') regate(g, a, true); if (a.phase !== 'inbound' && a.phase !== 'hold') continue; C.n++; g.log('info', a.flight + ' goes to another airport: we are closed.'); if (a.kind === 'own') ownGone(g, a, true); a.gone = true; }
  if (sore && !C.told) { C.told = 1; g.log('warn', 'A whole day closed. The airlines are starting to lose patience.'); }
  if (t - C.at > GRACE * 3 && C.told < 2) { C.told = 2; g.log('bad', 'Three days closed. Airlines are looking for another airport.'); g.emit({ type: 'alert', text: 'Three days closed. Airlines will start to leave.' }); }
  if (!C.clear && !st.aircraft.some(onField)) { C.clear = t; g.emit({ type: 'closed', clear: true }); }
}
export const onField = a => !a.gone && a.visible && !a.inH; // in the hangar is not in the way
// The airport is closed, or the crews are waiting for this stand: whoever is on it does not sit out its timetable.
export const hurry = (g, ac) => { if (g.x.closed) return true; const R = g.x.reserve; return !!R && !!R.orders && (R.stands.includes(ac.stand) || R.rws.length > 0 && !g._rws.some(r => !R.rws.includes(r.id) && runwayFits(r, ac.type))); };
// ---- evening and night ---------------------------------------------------------------------------
// The last flights of the evening stay the night at the gate and are the first away in the morning, as long as half the stands of their size stay free.
function nightStop(g, ac, due) {
  const h = due % 1440, T = AIRCRAFT[ac.type], st = g.state; if (h < 1250 || ac.freight || !ac.outPax || st.aircraft.some(a => a.wt || a.phase === 'hold' && a.why === 'stand')) return; const same = g._stands.filter(s => s.linked && s.kind === 'pax' && s.size === T.stand).length, L = st.aircraft.filter(a => a.ns && a !== ac); if (L.filter(a => AIRCRAFT[a.type].stand === T.stand).length >= Math.floor(same / 2)) return;
  const base = Math.floor(due / 1440) * 1440 + 1440; let best = 0, bd = -1; for (let i = 0; i < 6; i++) { const t = base + 365 + 5 * ri(g, 0, 21), d = Math.min(60, ...L.map(a => Math.abs(a.std - t))); if (d > bd) { bd = d; best = t; } } ac.ns = 1; ac.std = best; ac.etd = best;
}
// Now and then a freighter comes in the small hours: a courier with a small turboprop anywhere, a jet where there is a cargo stand for it.
const FREIGHT = [['c208', ['NOR', 'PRL'], 1, 5], ['dhc6', ['PRL'], 1, 2], ['pa31', ['PRL'], 1, 2], ['pc12', ['FOX'], 1, 2], ['dh7f', ['NOR', 'PRL'], 2, 4], ['dh8f', ['NOR', 'PRL'], 2, 3], ['l188', ['NOR', 'PRL'], 2, 6], ['cv58', ['NOR', 'PRL'], 2, 5], ['cv44', ['NOR'], 2, 3], ['at7f', ['NOR', 'PRL', 'HBX'], 2, 5], ['b73f', ['HBX', 'TIT'], 3, 5], ['b75f', ['HBX', 'NOR'], 3, 3], ['b763', ['HBX', 'NOR', 'TIT'], 3, 5], ['b77f', ['HBX', 'TIT'], 4, 4], ['md11', ['HBX', 'TIT'], 4, 4]];
const freightReady = g => !!(g._byKind.warehouse && g._byKind.warehouse.length) && g._stands.some(s => s.kind === 'cargo' && s.linked);
function nightFreight(g) {
  const st = g.state, x = g.x, t = st.time, day = Math.floor((t - 720) / 1440); // a night runs from noon to noon
  if (x.nfDay !== day) { x.nfDay = day; x.nf = []; const by = freightReady(g); if (by) x.nf.push(Math.round(day * 1440 + 720 + rr(g, 60, 290))); if (!g._rws.some(r => r.lights)) { if (x.nfTip === undefined || day - x.nfTip > 6) { x.nfTip = day; g.log('info', 'A night freighter asked to come, but no runway has lights.'); } } else { const ware = g._byKind.warehouse && g._byKind.warehouse.length ? 1 : 0, n = Math.min(4, (chance(g, .8) ? 1 : 0) + (chance(g, .25 + st.level * .1) ? 1 : 0) + (ware ? 1 : 0)); for (let i = 0; i < n; i++) x.nf.push(Math.round(day * 1440 + 720 + 600 + (i + rr(g, .1, .9)) * 420 / n)); } } // between ten in the evening and five in the morning
  if (!x.nfHi && freightReady(g) && t % 1440 > 420 && t % 1440 < 1080) { x.nfHi = 1; (x.nf = x.nf || []).unshift(Math.round(t + 78)); } // the first one looks in as soon as there is somewhere to unload
  if (!x.nf || !x.nf.length || t < x.nf[0] - 72) return; const due = x.nf.shift(); if (due < t + 40 || g._visBad || g._rws.every(r => r.snowed)) return;
  const L = []; for (const [type, codes, lvl, w] of FREIGHT) { const T = AIRCRAFT[type]; const day_ = !darkAt(due); if (st.level < lvl || !day_ && unlit(g, type) || day_ && T.stand === 'S' || !g._rws.some(r => runwayFits(r, type))) continue; const free = g._stands.filter(s => s.linked && !s.aircraft && standFits(g, s, { type, freight: true, kind: 'freight' })).length; let soon = 0; for (const a of st.aircraft) if ((a.phase === 'inbound' || a.phase === 'hold' || a.wt) && AIRCRAFT[a.type].stand === T.stand && (T.stand === 'S' || a.freight)) soon++; for (const c of st.contracts) if (c.size === T.stand && (T.stand === 'S' || AIRCRAFT[c.type].freighter)) for (const d of c.due) if (d < due + T.turn + 40) soon++; if (free > soon) for (let i = 0; i < w; i++) L.push([type, codes]); }
  if (!L.length) return; const [type, codes] = pick(g, L), T = AIRCRAFT[type], code = pick(g, codes), A = AIRLINES[code], num = ri(g, 60, 98) * 10 + 1, d = destFor(g, type), load = T.stand === 'S' ? 1.2 : { b722: 25, cv58: 7, cv44: 6 }[type] || T.cargo;
  newAircraft(g, { type, airline: code, kind: 'freight', c1: A.c1, c2: A.c2, reg: makeReg(g, code), flight: code + num, outF: code + (num + 1), callsign: A.call + ' ' + num, from: d, to: d, due, freight: true, pax: 0, outPax: 0, cargo: +(load * rr(g, .55, .95)).toFixed(1), outCargo: +(load * rr(g, .45, .9)).toFixed(1) });
  g.log('info', A.name + (darkAt(due) ? ' is bringing freight in tonight with a ' : ' is bringing freight in with a ') + T.name.replace(/F$/, '') + '.');
}
// Where the runway has since been lit, a few airlines a night move their last flight into the evening, until about a quarter of the day's flights are there.
function eveningTimes(g) {
  const st = g.state; let all = 0, late = 0; for (const c of st.contracts) for (const s of c.slots) { all++; if (s >= 1250 || s < 360) late++; } const want = Math.min(3, Math.floor(all * .25) - late); if (want < 1 || g.x.lateAvg > .3 || late >= 12 * g._rws.filter(r => r.lights).length) return;
  const L = st.contracts.filter(c => !c.night && c.slots.length > 1 && !unlit(g, c.type) && Math.max(...c.slots) < 1250).sort((a, b) => b.slots.length - a.slots.length || a.id - b.id).slice(0, want);
  for (const c of L) { const i = c.slots.indexOf(Math.max(...c.slots)), was = c.slots[i]; let best = 0, bd = -1; for (let k = 1255; k <= 1370; k += 5) { let d = 60; for (const o of st.contracts) for (const s of o.slots) d = Math.min(d, Math.abs(s - k)); d += rr(g, 0, 8); if (d > bd) { bd = d; best = k; } } c.slots[i] = best; c.due[i] += best - was; g.log('info', AIRLINES[c.airline].name + ' moves its last flight to ' + clock(best) + '.'); }
}
const PEOPLE = {
  c172: ['a student on a first solo cross-country', 'two retired teachers out for a hundred-dollar hamburger', 'a flying club treasurer checking the coffee prices'], be20: ['an oil company crew change', 'a survey team with too many cases', 'a medevac crew repositioning'], c208: ['a skydiving club without its skydivers', 'a courier with one very small parcel'],
  b350: ['a corporate crew two minutes early', 'a provincial minister and one aide', 'an executive charter with catering for twelve'],
  sr22: ['a pilot who checks the parachute handle twice', 'a dentist on the way to a pancake breakfast', 'a couple with a tent and a map'], dhc2: ['a bush pilot and a week of groceries', 'three anglers and one very large cooler', 'a trapper going home'], be58: ['a pilot building twin time', 'a real estate agent showing off the valley', 'a couple with two dogs in the back'], pc24: ['a mine owner who likes short runways', 'a flying doctor and her team', 'a rancher who outgrew his PC-12'], gl7t: ['a chairman who sleeps in a real bed up there', 'a prince and his cook', 'a mining board on the way home from Perth'], lj45: ['a transplant team in a hurry', 'a band manager without the band', 'an air ambulance crew going home'], p180: ['an engineer who likes that people stare', 'a collector of odd airplanes', 'a coffee importer'], b190: ['a hockey team and its sticks', 'a mine crew at the end of a shift', 'a survey crew'],
  pa28: ['a student and an instructor with a thermos', 'two friends splitting the fuel', 'a pilot collecting airport stamps'], pa46: ['a couple going to see the grandchildren', 'a dentist who outgrew his first airplane', 'an owner-pilot with a new autopilot'], tbm9: ['an owner-pilot who likes to beat the jets', 'a contractor with three meetings today', 'a family and a very calm dog'],
  cl60: ['a trade delegation and its interpreter', 'a hockey team owner', 'a bank board that would rather take the bus, it says'], g280: ['a pipeline engineer and his lawyers', 'a tennis star and her coach', 'a family with nine suitcases'], glf4: ['a rock band and a lot of guitar cases', 'an old oilman and his older dog', 'a boxing promoter'], glf5: ['a shipping heiress', 'a film crew on the way to the mountains', 'a chief executive and two assistants'], ga7c: ['a guest nobody will name', 'a chess grandmaster on a sponsor\'s airplane', 'the first one its crew has ever flown'],
  c750: ['a pilot who still holds the speed record on this route', 'a car maker and her lawyer', 'a golfer who hates being late'], cl35: ['a film crew with one very quiet star', 'a grain company board', 'a hockey owner and two scouts'],
  pa31: ['a charter pilot and six anglers', 'a flying doctor on the way home', 'two brothers who rebuilt it in a barn'], pc12: ['a rancher who flies to the hardware store', 'a family going to the lake', 'a doctor on her rounds up north'], dhc6: ['a geology team and their rocks', 'a crew bound for the high Arctic', 'a load of canoes and one guide'], c501: ['an owner-pilot polishing his landings', 'a car dealer going to an auction', 'a dentist and a set of golf clubs'], c25b: ['a hockey agent on the phone', 'a cattle buyer in good boots', 'a lawyer who would rather not say'],
  e50p: ['an owner-pilot with a brand new type rating', 'two partners from the same small law firm'], e55p: ['a fractional owner who checked the catering twice', 'a hockey scout and his spreadsheets', 'an orthodontist and family'],
  sf50: ['an owner-pilot who still flies it like a Cirrus', 'a software couple and one small dog', 'a surgeon on her day off'], hdjt: ['a car dealer, naturally', 'an architect who bought it for the looks', 'a racing engineer with a torque wrench in his bag'],
  fa50: ['a retired racing driver', 'an ambassador between postings', 'a wine importer with samples'], f900: ['a central banker who will not comment', 'an orchestra conductor and one very large hat', 'a mining executive with rolled-up maps'], fa7x: ['a fashion house and forty garment bags', 'a football club owner in a hurry', 'a shipping heir and three dogs'],
  glf6: ['a film star nobody recognized', 'a tech founder looking for a runway to buy', 'a country singer and eleven hats', 'an unnamed delegation with matching luggage'],
};
const MEDS = ['a patient for the heart clinic', 'a premature baby and two nurses', 'a surgeon and a cooler, in that order', 'a boy with a broken leg and a good story', 'a farmer from up north, stable and complaining', 'a mother of twins, any minute now'];
const BIGJETS = ['fa50', 'f900', 'fa7x', 'glf6', 'c750', 'cl35', 'cl60', 'g280', 'glf4', 'glf5', 'ga7c', 'gl7t'], isBig = t => BIGJETS.includes(t);
const PAINT = [['#e9e6da', '#2f5d8a'], ['#f2efe6', '#8a2f2f'], ['#dfe4e8', '#2f6b4a'], ['#ece7d8', '#3b3b46'], ['#e8ecef', '#b0772a'], ['#1f3350', '#d9c27a'], ['#c9ced3', '#a3262a'], ['#f0ead6', '#5a3f7a']];
// Private flyers are what a small field lives on. A bigger airport sees fewer of them, and hardly any of the little ones: a Skyhawk does not queue behind
// airliners, a business jet does. FEW: how many of the visits by light propeller airplanes are still made. A GA ramp invites some of them back.
const GAPACE = [1, 1, 1.4, 1.6, 1.6], FEW = [1, 1, .6, .25, .1], LITTLE = new Set(['c172', 'pa28', 'sr22', 'pa46', 'pa31', 'c208', 'dhc6', 'tbm9', 'pc12', 'dhc2', 'be58']);
function visitor(g) { // private aircraft dropping in
  const st = g.state, hr = st.time % 1440 / 60, fbo = (g._byKind.fbo || []).filter(o => o.ok !== false).length, own = g._stands.some(s => s.kind === 'ga' && s.linked && !s.aircraft && !kept(g, s)) ? 1 : 0; g.x.nextGA = st.time + rr(g, 105, 250) * GAPACE[Math.min(4, st.level)] * visitSlow(st.fees) * fuelVisits(st.fuel) / (1.1 + Math.min(2, fbo) * .5 + own * .3 + Math.min(2, (g._byKind.garamp || []).filter(o => !o.shut).length) * .35);
  if (hr < 7 || hr > 19.5 || g._visBad || shutIn(g, 58, false) || st.aircraft.filter(a => a.phase === 'hold').length > (fbo ? 1 : 0) || g._rws.every(r => r.snowed)) return;
  if (st.level >= 2 && !g._stands.some(s => s.kind === 'ga' && !kept(g, s)) && g._rws.some(r => runwayFits(r, 'fa50')) && st.time > (g.x.rampTip || 0) && chance(g, .4)) { g.x.rampTip = st.time + 1440 * 5; g.emit({ type: 'incident', ok: false, text: 'A Gulfstream wanted to stop by, but you have no private ramp for it.' }); g.log('info', 'A Gulfstream wanted to stop by. Big private jets need a private ramp, not a gate.'); }
  let book = 0; for (const c of st.contracts) book += c.perDay; if (book > 16 * g._rws.length && chance(g, fbo ? .25 : own ? .5 : .82) || g.x.lateAvg > .45 && chance(g, .75)) return;
  const room = size => { let near = 0; const k = st.time + (size === 'S' ? 110 : 190); for (const c of st.contracts) if (c.size === size) for (const d of c.due) if (d < k) near++; return g._stands.filter(s => s.size === size && s.kind === 'pax' && !s.gate && s.linked && !s.aircraft).length - st.aircraft.filter(a => AIRCRAFT[a.type].stand === size && (a.phase === 'inbound' || a.phase === 'hold')).length - near; };
  const l = era.id ? (room('S') >= 1 ? era.visit.slice() : []) : room('S') + spareRamps(g) >= 1 ? ['c172', 'c172', 'pa28', 'pa28', 'pa46', 'tbm9', 'tbm9', 'dhc2', 'be58', 'be58', 'pc24', 'pc24', ...(g._byKind.garamp ? ['c172', 'pa28', 'pa46', 'sr22', 'tbm9'] : []), 'pa31', 'pa31', 'be20', 'b350', 'b350', 'c501', 'c501', 'pc12', 'c25b', 'dhc6', 'c208', 'e50p', 'e55p', 'e55p', 'sf50', 'sf50', 'hdjt', 'hdjt', 'sr22', 'sr22', 'lj45', 'lj45', 'p180', 'p180', 'b190'] : []; const big = g._stands.filter(s => s.linked && !s.aircraft && standFits(g, s, { type: 'glf6', kind: 'visitor' })), ramps = big.filter(s => s.kind === 'ga').length - st.aircraft.filter(a => isBig(a.type) && (a.phase === 'inbound' || a.phase === 'hold')).length; // a big jet comes for a ramp of its own, or for a stand away from the gates that the airlines leave free
  if (st.level >= 2 && (ramps > 0 || (fbo || chance(g, .3)) && big.some(s => s.kind === 'pax' && s.size === 'M') && room('M') >= 1)) { if (!l.length || chance(g, ramps > 0 ? [0, 0, .35, .5, .6][Math.min(4, st.level)] + (fbo ? .1 : 0) : .2)) { l.length = 0; l.push(...BIGJETS); } } const can = l.filter(t => g._rws.some(r => runwayFits(r, t)) && g._stands.some(s => s.linked && standFits(g, s, { type: t, kind: 'visitor', freight: false }))); const lv = Math.min(4, st.level); if (lv > 1 && !chance(g, FEW[lv] * (g._byKind.garamp ? 1.6 : 1))) for (let i = can.length - 1; i >= 0; i--) if (LITTLE.has(can[i])) can.splice(i, 1); if (!can.length) return;
  const fresh = can.filter(t => !st.spotted[t]), type = fresh.length && chance(g, .55) ? pick(g, fresh) : pick(g, can), T = AIRCRAFT[type], reg = makeReg(g, ''), from = DESTS.filter(d => d.km < (era.id || type === 'c172' || type === 'pa28' ? 750 : isBig(type) ? Math.min(9000, T.range * .8) : 1500)), d = pick(g, from), c = pick(g, PAINT), p = ri(g, 1, Math.max(1, Math.min(7, T.pax)));
  const ac = newAircraft(g, { type, airline: 'SPC', kind: 'visitor', c1: c[0], c2: c[1], reg, flight: reg, callsign: reg.slice(2).split('').map(k => PHON[k]).join(' '), from: d.id, to: pick(g, from).id, sta: st.time + flyIn(g, type) + 4, std: st.time + flyIn(g, type) + 4 + T.turn + Math.round(ri(g, 15, 70) * (fbo ? 1.4 : 1)), pax: p, outPax: p, cargo: 0, outCargo: 0 });
  if (['b350', 'be20', 'pc12', 'lj45'].includes(type) && chance(g, .34)) { // an air ambulance: an ambulance on wheels meets it at its stand
    const n = ri(g, 11, 99); ac.med = 1; ac.c1 = '#f4f5f5'; ac.c2 = '#d3251f'; ac.flight = ac.outF = 'MEDEVAC' + n; ac.callsign = 'MEDEVAC ' + n; ac.pax = 1; ac.outPax = 0; const w = pick(g, MEDS), text = 'MEDEVAC' + n + ' is on its way in from ' + d.name + ': ' + w + '.'; ac.who = w[0].toUpperCase() + w.slice(1); g.log('good', text); g.emit({ type: 'visitor', id: ac.id, kind: type, text }); return;
  }
  if (hr > 15 && chance(g, .4) && g._stands.some(s => s.kind === 'ga' && s.linked && !s.aircraft && (T.stand !== 'S' || rampW(s) < 3) && standFits(g, s, ac))) { ac.std = (Math.floor(st.time / 1440) + 1) * 1440 + ri(g, 420, 660); ac.etd = ac.std; ac.night = ac.ns = 1; }
  const who = pick(g, (era.people || PEOPLE)[type]), text = reg + ', a ' + T.name + ' from ' + d.name + ', is stopping by: ' + who + '.'; ac.who = who[0].toUpperCase() + who.slice(1); g.log('info', text); g.emit({ type: 'visitor', id: ac.id, kind: type, text });
}
// Now and then the military drops in for fuel: fighters, mostly in pairs, on the small stands (never at a gate), the big ones on a private ramp wide enough for them.
const MIL = [['cf18', 4, 'HORNET', 2, '#5f676d', '#c9ced2'], ['f16', 2, 'VIPER', 2, '#5f676d', '#c9ced2'], ['f35a', 2, 'BOLT', 2, '#6a7278', '#aeb5ba'], ['ct14', 2, 'SNOWBIRD', 3, '#c4252b', '#23408a'], ['c295', 3, 'RESCUE', 1, '#c4252b', '#e9e4d6'], ['c130', 4, 'HERKY', 1, '#5f676d', '#c9ced2'], ['c17', 2, 'MOOSE', 1, '#5f676d', '#c9ced2'], ['cl41', 3, 'TANKER', 2, '#e6b41c', '#c3241f'], ['sr71', 1, 'HABU', 1, '#24272c', '#8f2a26']];
const WHY = { cf18: 'on the way to an exercise', f16: 'on a long ferry flight', f35a: 'and nobody will say where from', ct14: 'on the way to an air show', c295: 'between two searches', c130: 'with a load of generators', c17: 'with something large under a tarpaulin', cl41: 'on the way to a forest fire', sr71: 'and it was never here' };
function tailNo(g, type, i, regs) { // two in a formation are not the same airplane
  const M = MILITARY[type], us = M.us && (!M.reg || regionOf(g.state.region).country === 'US'); let r; for (let k = 0; k < 9; k++) { r = us ? pick(g, M.usreg) + pad2(ri(g, 0, 99)) : String(ri(g, M.reg[0], M.reg[1])); if (!regs.includes(r)) break; } regs.push(r); return r;
}
function military(g) {
  const st = g.state, x = g.x, t = st.time, hr = t % 1440 / 60; if (x.nextMil === undefined) { x.nextMil = t + rr(g, .3, 1.1) * 1440; return; } if (t < x.nextMil || hr < 8 || hr > 17 || g._visBad || shutIn(g, 80, false) || g._rws.every(r => r.snowed) || st.aircraft.some(a => a.mil)) return;
  const spare = type => { const T = AIRCRAFT[type], S = T.stand; let near = 0; if (S === 'S') for (const c of st.contracts) if (c.size === 'S') for (const d of c.due) if (d < t + 130) near++; for (const a of st.aircraft) if ((a.phase === 'inbound' || a.phase === 'hold' || a.wt) && AIRCRAFT[a.type].stand === S && (S === 'S' || a.kind === 'visitor')) near++; return g._stands.filter(s => s.linked && !s.aircraft && standFits(g, s, { type, kind: 'visitor' })).length - near; };
  const L = [], no = []; for (const q of MIL) { const [type, w] = q; if (type === 'cl41' && st.season && st.season.key === 'winter') continue; if (AIRCRAFT[type].lvl > st.level || !g._rws.some(r => runwayFits(r, type))) continue; const n = spare(type); if (n > 0) for (let i = 0; i < w * (st.spotted[type] ? 1 : 2); i++) L.push([q, n]); else if (AIRCRAFT[type].stand !== 'S' && !g._stands.some(s => s.linked && standFits(g, s, { type, kind: 'visitor' }))) no.push(type); }
  if (no.length && t > (x.milTip || 0) && (!L.length || chance(g, .35))) { x.milTip = t + 1440 * 6; const n = AIRCRAFT[pick(g, no)]; g.log('info', 'Somebody asked for fuel for a ' + n.name + ', but there is no ' + (n.span > 36 ? 'large private ramp' : 'private ramp') + ' to put it on.'); g.emit({ type: 'incident', ok: false, text: 'A ' + n.name + ' wanted to stop for fuel, but you have no ' + (n.span > 36 ? 'large private ramp' : 'private ramp') + ' for it.' }); x.nextMil = t + rr(g, .5, 1.2) * 1440; return; }
  if (!L.length) { x.nextMil = t + rr(g, 120, 300); return; }
  x.nextMil = t + rr(g, 1.4, 3) * 1440; const [[type, , name, most, c1, c2], room] = pick(g, L), T = AIRCRAFT[type], n = Math.min(most, room, chance(g, .75) ? most : 1), d = pick(g, DESTS.filter(d => d.km < T.range * .8 && d.km > 250)), to = pick(g, DESTS.filter(d => d.km < T.range * .8 && d.km > 250)), num = ri(g, 1, 8) * 10, regs = []; let first = 0;
  for (let i = 0; i < n; i++) { const sta = t + flyIn(g, type) + 4 + i * 5, crew = T.stand === 'S' ? 1 : 5, ac = newAircraft(g, { type, airline: 'SPC', kind: 'visitor', c1, c2, reg: tailNo(g, type, i, regs), flight: name.slice(0, name.length > 6 ? 4 : 6) + (num + i + 1), callsign: name + ' ' + (num + i + 1), from: d.id, to: to.id, sta, std: sta + T.turn + i * 3, pax: crew, outPax: crew, cargo: 0, outCargo: 0 }); ac.mil = 1; ac.who = T.cls + ', ' + WHY[type]; first ||= ac.id; }
  const text = (n > 1 ? ['', '', 'Two', 'Three'][n] + ' ' + T.name + 's' : (/^(F-|SR)/.test(T.name) ? 'An ' : 'A ') + T.name) + ' of the ' + opName(g, { type, mil: 1, reg: regs[0] }).replace('RCAF Snowbirds', 'Snowbirds') + (n > 1 ? ' are' : ' is') + ' coming in for fuel, ' + WHY[type] + '.'; g.log('good', text); g.emit({ type: 'special', id: first, kind: type, text });
}
const FIRST = { dc3: 420 + 330, b377: 0, conc: 0 };
function sendSpecial(g, type) {
  const t = g.state.time, T = AIRCRAFT[type]; const O = SPECIAL_OPERATORS[type], reg = type === 'dc3' ? 'C-FD' + 'CT' : { b377: 'N377CC', l1049: 'N1049T', sgt: 'F-GPPY', a225: 'UR-MRIA', comet: 'G-CMET', cv88: 'N880SL', cv99: 'N990CC', b703: 'N707SX', lanc: 'C-GLNC' }[type] || 'G-BMTS', num = type === 'dc3' ? 3 : { b377: 377, l1049: 49, sgt: 5, a225: 225, comet: 106, cv88: 880, cv99: 990, b703: 707, lanc: 10 }[type] || 2, d = pick(g, DESTS.filter(d => d.km < 2700)).id;
  const ac = newAircraft(g, { type, airline: 'SPC', kind: 'special', c1: O.c1, c2: O.c2, reg, flight: { dc3: 'HTG', b377: 'CLP', conc: 'MCH', l1049: 'TTS', sgt: 'OUT', a225: 'DRM', comet: 'JET', cv88: 'SKY', cv99: 'COR', b703: 'STR', lanc: 'BMR' }[type] + num, callsign: O.call + ' ' + num, from: d, to: d, sta: t + flyIn(g, type) + 4, std: t + flyIn(g, type) + T.turn + 49, pax: Math.round(T.pax * .8), outPax: Math.round(T.pax * .85), cargo: T.freighter ? Math.round(T.cargo * .7) : 0, outCargo: T.freighter ? Math.round(T.cargo * .5) : 0 });
  g.emit({ type: 'special', kind: type, id: ac.id, text: 'A ' + T.name + ' from ' + O.name + ' is on its way in.' }); g.log('good', 'Spotters are at the fence: a ' + T.name + ' is inbound.'); return ac;
}
function specials(g) {
  const st = g.state, t = st.time, hr = t % 1440 / 60; if (hr < 9 || hr > 17.5 || g._visBad || shutIn(g, 75, false) || st.aircraft.some(a => a.kind === 'special')) return;
  for (const type of ['a225', 'conc', 'sgt', 'cv99', 'cv88', 'b703', 'comet', 'l1049', 'b377', 'lanc', 'dc3']) {
    const T = AIRCRAFT[type]; if (st.level < T.lvl) continue; const x = g.x.spec; if (x[type] === undefined) x[type] = type === 'dc3' ? FIRST.dc3 : t + rr(g, 600, 1500) + (type === 'conc' || type === 'a225' ? 1440 : 0); if (t < x[type]) continue;
    if (!g._rws.some(r => runwayFits(r, type))) continue; const fit = g._stands.filter(s => s.linked && standFits(g, s, { type, freight: !!T.freighter })), free = fit.filter(s => !s.aircraft).length;
    let soon = st.aircraft.filter(a => a.phase === 'inbound' || a.phase === 'hold' && AIRCRAFT[a.type].stand === T.stand).length; for (const c of st.contracts) if (c.size === T.stand) for (const d of c.due) if (d < t + 150) soon++;
    if (free - soon < 1 && !(fit.length && free && t > x[type] + 900)) continue;
    x[type] = t + rr(g, 2.5, 4.5) * 1440 * (type === 'conc' || type === 'a225' ? 1.4 : 1); sendSpecial(g, type); return;
  }
}

// Dev mode: this type, now. An airliner comes in the colours of an airline that flies it, everybody else as they always do.
export function bring(g, type) {
  const st = g.state, t = st.time, T = AIRCRAFT[type]; if (!T || !T.rwy) return { ok: false, reason: 'No such airplane' }; const need = T.rwy + ' tiles'; if (!g._rws.some(r => runwayFits(r, type))) return { ok: false, reason: 'No open runway is long enough for the ' + T.name + ': it needs ' + need };
  const priv = privType(type) && !T.freighter, freight = !!T.freighter && !T.special, kind = T.mil || priv ? 'visitor' : T.special ? 'special' : freight ? 'freight' : 'special', S = g._stands.filter(s => s.linked && standFits(g, s, { type, kind, freight }));
  if (!S.length) return { ok: false, reason: 'The ' + T.name + ' has nowhere to park: ' + (T.mil && T.stand !== 'S' || priv && T.stand !== 'S' ? 'build a private ramp ' + (T.span > 36 ? 'three' : 'two') + ' wide' : freight ? 'build a cargo stand' : { S: 'build a small stand or a ramp', M: 'build a standard stand', L: 'build a heavy stand' }[T.stand]) }; let ac;
  if (T.special && !T.mil) ac = sendSpecial(g, type);
  else {
    const sta = t + flyIn(g, type) + 4, far = DESTS.filter(d => d.km < T.range * .8 && d.km > 200), d = pick(g, far.length ? far : DESTS).id, to = pick(g, far.length ? far : DESTS).id, o = { type, airline: 'SPC', kind, from: d, to, sta, std: sta + T.turn + 20 }; let who = T.name;
    if (T.mil) { const M = MIL.find(q => q[0] === type), n = ri(g, 11, 89); Object.assign(o, { c1: M[4], c2: M[5], reg: tailNo(g, type, 0, []), flight: M[2].slice(0, M[2].length > 6 ? 4 : 6) + n, callsign: M[2] + ' ' + n, pax: 2, outPax: 2 }); }
    else if (priv) { const c = pick(g, PAINT), reg = makeReg(g, ''), p = Math.max(1, Math.min(5, T.pax)); Object.assign(o, { c1: c[0], c2: c[1], reg, flight: reg, callsign: reg.slice(2).split('').map(k => PHON[k]).join(' '), pax: p, outPax: p }); }
    else { const C = Object.keys(AIRLINES).filter(k => AIRLINES[k].types.includes(type)), f = FREIGHT.find(q => q[0] === type), code = pick(g, f ? f[1] : C.length ? C : ['PRL']), A = AIRLINES[code], n = ri(g, 11, 98) * 10; who = A.name + ' ' + T.name; Object.assign(o, { airline: code, c1: A.c1, c2: A.c2, reg: makeReg(g, code), flight: code + n, callsign: A.call + ' ' + n, freight, pax: freight ? 0 : Math.round(T.pax * .8), outPax: freight ? 0 : Math.round(T.pax * .8), cargo: +(T.cargo * .7).toFixed(1), outCargo: +(T.cargo * .6).toFixed(1) }); }
    ac = newAircraft(g, o); if (T.mil) ac.mil = 1; g.emit({ type: 'special', kind: type, id: ac.id, text: who + ' is on its way in.' });
  }
  return { ok: true, id: ac.id, wait: !S.some(s => !s.aircraft) };
}

// ---- landing -----------------------------------------------------------------------------------
export function onTouchdown(g, ac, rw) {
  const st = g.state, D = st.stats.today, c = ac.cid && st.contracts.find(c => c.id === ac.cid); ac.landT = st.time; ac.eta = Math.round(st.time + 14); D.movements++; if (ac.show) { g.emit({ type: 'touchdown', x: ac.x, y: ac.y, id: ac.id }); g.emit({ type: 'land', x: ac.x, y: ac.y, id: ac.id }); return; }
  let fee = c ? c.fee : ac.kind === 'special' ? 9000 + AIRCRAFT[ac.type].rwy * 450 : ac.kind === 'visitor' ? 420 + Math.min(4, AIRCRAFT[ac.type].fuel) * 180 + (AIRCRAFT[ac.type].stand === 'M' ? 2600 : 0) : ac.kind === 'own' ? 0 : baseFee(ac.type) * .8; fee = ac.sch ? 0 : Math.round(fee * st.fees.landing); ac.fee = fee;
  if (fee) earn(g, 'landing', fee, ac.x, ac.y, 'Landing fee');
  g.emit({ type: 'touchdown', x: ac.x, y: ac.y, id: ac.id }); g.emit({ type: 'land', x: ac.x, y: ac.y, id: ac.id });
  const s = st.spotted[ac.type]; if (s) s.count++; else { st.spotted[ac.type] = { first: Math.floor(st.time), count: 1 }; if (ac.kind !== 'special') news(g, 'firstType', { type: AIRCRAFT[ac.type].name, x: ac.x, y: ac.y }); }
  if (ac.kind === 'special') news(g, 'special', { type: AIRCRAFT[ac.type].name });
  if (!incidentTouchdown(g, ac, rw) && ac.emerg) { const has = sendFire(g, rw, ac.id); if (has) { earn(g, 'grants', 15000, ac.x, ac.y, 'Safety bonus'); addRating(g, 1.2); g.log('good', ac.flight + ' is down safely. The fire crews met it on the runway.'); news(g, 'emergencyGood', { flight: ac.flight }); } else { addRating(g, -.8); g.log('warn', ac.flight + ' is down safely, but there was no fire crew to meet it.'); news(g, 'emergencyBad', { flight: ac.flight }); } }
}
export function onParked(g, ac) {
  const st = g.state; ac.parkT = st.time; delete ac.nv0; if (ac.late) delete ac.late; else { const k = AIRCRAFT[ac.type].stand, v = st.time - ac.cmtT; g.x.inMin[k] = +((g.x.inMin[k] || 36) * .85 + v * .15).toFixed(2); } ac.eta = Math.round(st.time); ac.delay = Math.max(0, Math.round(st.time - ac.sta)); ac.arrLate = ac.ns ? 0 : ac.delay; ac.gate = AIRCRAFT[ac.type].stand !== 'S' && ac.type !== 'comet' && !isBig(ac.type) && !!(st.objects[ac.stand] && st.objects[ac.stand].gate); /* the little ones have stairs in the door */ ac.hold = null; ac.svc = svc0(); ac.step = 0; ac.readyT = 0; ac.isReady = false;
  const T = AIRCRAFT[ac.type], wx = st.weather; ac.fuelNeed = +(T.fuel * rr(g, .75, 1.05) * (ac.kind === 'own' ? 1 : fuelShare(st.fuel))).toFixed(2); ac.fuelGot = 0; ac.fuelWait = 0; ac.deice = 0; ac.deiced = 0; delete ac.truck; delete ac.asked; delete ac.ds; delete ac.bay; if (!ac.std || ac.std < st.time + T.turn * .7) ac.etd = Math.round(st.time + T.turn);
  if (ac.kind === 'visitor') ac.std = Math.max(ac.std, st.time + T.turn);
  const J = [], S = T.stand, home = !!st.objects[ac.stand] && (!!ac.based && st.objects[ac.stand].kind === 'ph' || !!ac.sch && st.objects[ac.stand].kind === 'sch'); if (home) { if (ac.based) ac.inH = 1; ac.deiced = 1; ac.fuelNeed = 0; ac.svc.fuel = 1; } /* it is looked after indoors */ else J.push({ k: 'fuel', st: 0, v: 0 });
  if (home) ; else if (ac.mil) { /* fuel and nothing else */ } else if (ac.kind === 'visitor' || isBig(ac.type)) { if (S !== 'S') J.push({ k: 'cater', st: 0, v: 0 }); } else if (era.id) { if (ac.kind === 'contract') J.push({ k: 'cater', st: 0, v: 0 }); /* the mail truck, or sandwiches */ } else if (S !== 'S') { if (!hauls(ac)) { if (!ac.gate) { J.push({ k: 'stairs', st: 0, v: 0 }); if (ac.pax) J.push({ k: 'bus', st: 0, v: 0 }); } J.push({ k: 'cater', st: 0, v: 0 }); J.push({ k: 'tug', st: 0, v: 0 }); if (S === 'L') J.push({ k: 'loader', st: 0, v: 0 }); } else { J.push({ k: 'loader', st: 0, v: 0 }); J.push({ k: 'tug', st: 0, v: 0 }); } }
  if (ac.em === 'medical' || ac.med) J.push({ k: 'amb', st: 0, v: 0 });
  if (ac.flat || ac.em === 'engine') { const mend = ac.flat ? 45 : 80; ac.repair = st.time + mend; ac.std = Math.max(ac.std || 0, ac.repair + T.turn * .5, st.time + T.turn); ac.arrLate = 0; } ac.emerg = false; ac.flat = 0; ac.burn = 0; ac.towed = 0; delete ac.halt; // repairs are nobody's delay
  ac.jobs = J; if (ac.sch && home) { delete ac.tg; if (!(ac.repair > st.time)) schoolParked(g, ac); } if (ac.kind === 'own') ownParked(g, ac);
}

// ---- turnaround --------------------------------------------------------------------------------
const need = (ac, k) => ac.jobs && ac.jobs.find(j => j.k === k);
const working = (ac, k) => { const j = need(ac, k); return j ? (j.st === 2 ? 1 : j.st === 4 ? .45 : j.st === 3 ? 1 : 0) : 1; };
function finish(g, ac, k) { const j = need(ac, k); if (j && j.st === 2) { if (j.v) sendHome(g, j.v); j.st = 3; j.v = 0; } else if (j && j.st === 0) j.st = 3; else if (j && j.st === 4) j.st = 3; }
const WORK = 1.2; // the longest chain of jobs fills about nine tenths of the type's turnaround time
export const hauls = ac => !!AIRCRAFT[ac.type].freighter || !!ac.freight && AIRCRAFT[ac.type].stand !== 'S'; // all freight, nobody to board
export function turnaroundTick(g, ac, dm) { // dm = game minutes since last call
  const st = g.state, T = AIRCRAFT[ac.type], v = ac.svc, frt = hauls(ac), U = st.upgrades, wx = st.weather, stand = st.objects[ac.stand];
  if (!ac.jobs) ac.jobs = [];
  if (ac.gate && stand && !stand.gate) { ac.gate = false; if (T.stand !== 'S' && !frt && !ac.mil) for (const k of ['stairs', 'bus']) if (!need(ac, k)) ac.jobs.push({ k, st: 0, v: 0 }); } // the building it was joined to has gone
  const slow = wx.snowDepth > .12 && !(g._byKind.snow && g._byKind.snow.length) ? .6 : 1, bag = (1 + .12 * (U.baggage || 0)) * slow, small = T.stand === 'S', per = f => dm / (T.turn * f * WORK);
  const add = (k, d) => { v[k] = Math.min(1, v[k] + d); }; if (ac.mil && v.fuel < 1) v.deboard = v.unload = v.clean = v.board = v.load = 1;
  for (const j of ac.jobs) if (j.st === 0 && jobWanted(ac, j.k, v)) { j.wait = (j.wait || 0) + dm; const r = dispatch(g, ac, j); if (r === 'nil') { j.st = 4; } else if (r === 'none') { g.x.crewWait = (g.x.crewWait || 0) + dm; g.x.crewKind = VN[j.k]; if (j.wait > 150) j.st = 4; } }
  const bridge = ac.gate ? (stand && stand.bridge >= 1 ? 1 : 0) : 1, door = small || frt ? 1 : ac.gate ? bridge : working(ac, 'stairs') * (ac.pax ? Math.max(.6, working(ac, 'bus')) : 1), pf = small ? 1 : Math.min(1, 1 / Math.max(.55, g._crowd));
  if (v.deboard < 1) { if (frt || !ac.pax) v.deboard = 1; else { add('deboard', door * pf * per(small ? .15 : .2)); ac.paxOn = Math.round(ac.pax * (1 - v.deboard)); if (v.deboard >= 1) ac.paxOn = 0; } }
  const hand = small ? 1 : frt ? working(ac, 'loader') * Math.max(.5, working(ac, 'tug')) * g._cargoF : working(ac, 'tug') * (T.stand === 'L' ? Math.max(.5, working(ac, 'loader')) : 1);
  if (v.unload < 1) add('unload', hand * bag * per(frt ? .42 : .3));
  if (v.fuel < 1) {
    if (ac.fuelGot <= 0 && working(ac, 'fuel') > 0) {
      const F = st.fuel, q = ac.fuelNeed;
      if (F.tonnes >= q && g._byKind.fuel && g._byKind.fuel.length) { useFuel(g, q); ac.fuelGot = q; ac.fuelAt = 1 + F.markup; }
      else if (F.auto && st.cash > 0 && ac.fuelWait > 12) { const cost = Math.round(q * F.price * 1.35); spend(g, 'fuel', cost); ac.fuelGot = q; ac.fuelAt = 1 + F.markup; g.log('warn', 'No fuel in the tanks. A road tanker filled ' + ac.flight + ' for ' + money(cost) + '.'); }
      else { ac.fuelWait += dm; if (ac.fuelWait > 55) { ac.fuelGot = -1; ac.noFuel = true; v.fuel = 1; addRating(g, -.5); g.log('bad', ac.flight + ' gave up waiting for fuel and is leaving on what it had.'); } }
    }
    if (ac.fuelGot > 0) { add('fuel', Math.max(.45, working(ac, 'fuel')) * slow * per(small ? .5 : .5)); if (v.fuel >= 1) { const F = st.fuel, rev = Math.round(ac.fuelGot * F.price * ac.fuelAt); if (ac.kind !== 'own') earn(g, 'fuel', rev, ac.x, ac.y, 'Fuel'); else ownCargo(g, ac, 'fuel', ac.fuelGot * F.price); st.stats.today.fuelT += ac.fuelGot; } }
    if (v.fuel >= 1) finish(g, ac, 'fuel');
  }
  if (v.deboard >= 1 && v.clean < 1) { add('clean', (small || frt ? 1 : Math.max(.5, working(ac, 'cater'))) * per(small || frt ? .08 : .16)); if (v.clean >= 1) finish(g, ac, 'cater'); }
  const lv = hurry(g, ac); if (lv && ac.kind !== 'own' && ac.std > st.time + T.turn * .7) { ac.std0 = ac.std0 || ac.std; ac.std = st.time + T.turn * .7; ac.etd = Math.round(ac.std); }
  const bed = ac.ns && st.time < ac.std - Math.max(55, T.turn * .75); // here for the night: the crews go home and come back in the morning
  if (bed) { if (!ac.zz && v.deboard >= 1 && v.unload >= 1 && v.clean >= 1) { ac.zz = 1; for (const k of ['stairs', 'bus', 'tug', 'loader', 'cater']) finish(g, ac, k); } } else if (ac.zz === 1) { ac.zz = 2; for (const j of ac.jobs) if (j.k === 'stairs' || j.k === 'bus' || j.k === 'tug' || j.k === 'loader') { j.st = 0; j.v = 0; j.wait = 0; } }
  const go = !bed && (ac.kind !== 'own' || ownReadyToBoard(g, ac)); if (ac.phase !== 'turnaround') return;
  if (go) {
    if (v.clean >= 1 && v.board < 1 && (frt || small || v.fuel > .4)) { if (frt || !ac.outPax) v.board = 1; else { if (!v.board) g.emit({ type: 'boarding', id: ac.id, x: ac.x, y: ac.y }); add('board', door * pf * per(small ? .18 : .3)); ac.paxOn = Math.round(ac.outPax * v.board); } }
    if (v.unload >= 1 && v.load < 1) add('load', hand * bag * per(frt ? .42 : .32));
  }
  if (ac.med) { const j = need(ac, 'amb'); if (j && j.st === 2) { j.at ??= st.time; if (st.time > j.at + 16) finish(g, ac, 'amb'); } } else if (v.deboard > .4) finish(g, ac, 'amb'); if (v.load >= 1) { finish(g, ac, 'tug'); finish(g, ac, 'loader'); } if (v.board >= 1) { finish(g, ac, 'stairs'); finish(g, ac, 'bus'); }
  if (go && !(stand && stand.par) && !need(ac, 'pushback') && (small || v.unload > (frt ? .9 : .5))) ac.jobs.push({ k: 'pushback', st: 0, v: 0 });
  let ready = go && v.board >= 1 && v.load >= 1 && v.fuel >= 1 && v.unload >= 1;
  if (!ac.deiced && !ac.truck && go && !ac.asked && Math.min(v.board, v.load) > .4 && baysOf(g).length && icing(g)) { ac.asked = 1; if (!bayWay(g, ac)) ac.truck = 1; }
  if (!ac.deiced) ac.deice = icing(g) && (ac.truck || !baysOf(g).length) ? 1 : 0; // a bay on the way out does it, if there is one
  if (ac.deice && go && Math.min(v.board, v.load) > .5 && !need(ac, 'deice')) ac.jobs.push({ k: 'deice', st: 0, v: 0 });
  if (ready && ac.deice && ac.deiced < 1) { ac.deiced = Math.min(1, ac.deiced + (need(ac, 'deice') && need(ac, 'deice').st === 4 ? wx.kind === 'snow' && st.level > 1 ? .22 : .45 : working(ac, 'deice') || 0) * dm / (small ? 9 : T.stand === 'M' ? 14 : 20)); ready = ac.deiced >= 1; if (ready) { const j = need(ac, 'deice'), paid = j && j.st === 2; finish(g, ac, 'deice'); if (paid) sprayed(g, ac); else ac.deiced = 1; } }
  if (stand && stand.gate) { const want = small || frt || !ac.gate || v.board >= 1 && ready ? 0 : 1; stand.bridge = clamp(stand.bridge + (want ? 1 : -1) * dm / 9, 0, 1); if (stand.bridge > 0 && !want) ready = false; }
  // What is it waiting for, in plain words.
  if (!ready) { ac.hold = ac.fuelWait > 0 && v.fuel < 1 && ac.fuelGot <= 0 ? 'Waiting for fuel: the tanks are empty' : ac.jobs.some(j => j.st === 0 && j.wait > 14) && v.board < 1 ? 'Waiting for a free ' + VN[ac.jobs.find(j => j.st === 0 && j.wait > 14).k] : ac.deice && v.board >= 1 && ac.deiced < 1 ? 'Being de-iced' : null; }
  if (bed && ac.zz) ac.hold = (ac.sch ? 'Next lesson at ' : 'Here for the night. Leaves at ') + clock(ac.std);
  if (ac.med) { const j = need(ac, 'amb'); if (j && j.st < 3 && !(st.time > ac.parkT + 150)) { if (ready) ac.hold = j.st === 2 ? 'Handing the patient over to the ambulance' : 'Waiting for the ambulance'; ready = false; } }
  if (ac.repair > st.time) { ready = false; ac.hold = ac.em === 'engine' ? 'Mechanics are checking the engine' : 'Mechanics are fitting new tires'; }
  const over = v.board < 1 || !ready ? 1 : 0; if (over && st.time > ac.std) ac.etd = Math.max(ac.etd, Math.round(st.time + 5)); ac.delay = Math.max(ac.arrLate || 0, Math.round(st.time - ac.std), 0);
  if (!ready) return; if (!ac.isReady) { ac.isReady = true; ac.readyT = g.x.sim; }
  if (st.time < ac.std - 4 && ac.kind !== 'own' && !lv) { ac.hold = (ac.sch ? 'Next lesson at ' : 'Ready. Leaves at ') + clock(ac.std); ac.readyT = g.x.sim; return; } if (ac.sch && !lv && !schoolGo(g, ac)) { ac.readyT = g.x.sim; return; }
  const pj = need(ac, 'pushback'); if (pj && pj.st === 0) { ac.hold = 'Waiting for a tug'; ac.readyT = g.x.sim; if (pj.wait > 120) pj.st = 3; return; } if (pj && pj.st === 1) { ac.hold = 'Tug is on its way'; return; }
  ac.tryT = (ac.tryT || 0) - dm; if (ac.tryT > 0) return; ac.tryT = .9;
  if (tryDeparture(g, ac)) { ac.offT = st.time; if (!ac.paid) { ac.paid = true; ac.flight = ac.outF; ac.callsign = ac.callsign.replace(/\d+$/, m => ac.kind === 'contract' || ac.kind === 'own' || ac.kind === 'freight' ? String(+m + 1) : m); ac.etd = Math.round(st.time); payTurn(g, ac); } for (const j of ac.jobs) if (j.k !== 'pushback' && j.st > 0 && j.st < 3 && j.v) { sendHome(g, j.v); } ac.jobs = ac.jobs.filter(j => j.k === 'pushback'); }
  else if (ac.why === 'route' && lv) { ac.cut = (ac.cut || 0) + .9; if (ac.cut > 25) towOff(g, ac); } // cut off by the works, and in their way
  else if (ac.why === 'route' && !g.x.closed && !(g.x.orders && g.x.orders.length)) { ac.lost = (ac.lost || 0) + .9; if (ac.lost > 60) { const w = g.state.aircraft.find(a => a.wt); if (w) { delete w.wh; towAway(g, w); } } if (ac.lost > 540) recover(g, ac); } else ac.lost = 0; // whoever waits for a gate may not shut the others in, whatever has been built since
}
const VN = { amb: 'ambulance', fuel: 'fuel truck', tug: 'baggage tug', cater: 'catering truck', stairs: 'set of stairs', bus: 'apron bus', loader: 'cargo loader', deice: 'de-ice truck', pushback: 'tug' };
function jobWanted(ac, k, v) { switch (k) { case 'pushback': case 'deice': case 'stairs': case 'fuel': case 'tug': case 'loader': return true; case 'bus': return true; case 'cater': return v.deboard > .5; } return true; }

const SHOPS = [1.8, 3.9, 7, 11.4, 17.4]; // what a passenger spends, by level: the dear levels have to be worth their price
function payTurn(g, ac) { // everything the airport earns from one turnaround, booked at pushback
  if (ac.sch) return;
  const st = g.state, T = AIRCRAFT[ac.type], F = st.fees, pax = ac.pax + ac.outPax, own = ac.kind === 'own', mins = Math.max(0, st.time - ac.parkT); let sum = 0; const e = (k, v) => { v = Math.round(v); if (v > 0) { earn(g, k, v); sum += v; } };
  if (!own && T.pax >= 20) e('passengers', pax * 14 * F.pax); else if (!own && !T.freighter) e('passengers', pax * 6 * F.pax);
  if (T.pax >= 20) { e('shops', pax * (SHOPS[st.upgrades.retail || 0] + (st.upgrades.lounge || 0) * 3)); const lots = g._spaces ? clamp(g._spaces / Math.max(60, g._paxDay * .22), 0, 1) : 0; e('carpark', pax * .42 * lots * 18); }
  const ramp = ac.kind === 'visitor' && fboRamp(g, st.objects[ac.stand]);
  if (!own) e('parking', (T.stand === 'S' ? 3 : T.stand === 'M' ? 9 : 22) * (ramp ? 2.5 : 1) * (ac.based ? 0 : ac.night ? Math.min(mins, 240) : mins) * .55 * F.parking * (ac.gate ? 1.35 : 1)); e('cargo', (ac.cargo + ac.outCargo) * (T.freighter || ac.kind === 'freight' ? 62 : 34));
  if (ac.night && st.objects[ac.stand] && st.objects[ac.stand].kind === 'ga') e('overnight', (T.stand === 'S' ? 1600 : 6000) * F.parking); if (ac.based) ; else if (ac.mil) e('handling', { S: 1800, M: 6500, L: 16000 }[T.stand]); else if (ramp) e('handling', T.stand === 'S' ? 1300 + Math.min(4, T.fuel) * 600 : 11000); else if (ac.kind === 'visitor' && T.stand !== 'S') e('handling', 4500);
  if (g._byKind.hotel && g._byKind.hotel.length && T.pax >= 20) e('hotel', pax * .1 * 150 * Math.min(1, g._byKind.hotel.length * 2000 / Math.max(2000, g._paxDay)));
  if (sum) g.emit({ type: 'cash', amount: sum, x: ac.x, y: ac.y, label: T.freighter || ac.freight ? 'Freight' : ramp ? 'Private ramp' : 'Passengers' }); ac.turnRev = sum + (ac.fee || 0); { const c = ac.cid && st.contracts.find(c => c.id === ac.cid); if (c) c.earned = Math.round((c.earned || 0) + ac.turnRev); }
}
export function onAirborne(g, ac) {
  if (ac.sch) { schoolOff(g, ac); if (ac.cir > 0) return; }
  { const L = g.x.deps || (g.x.deps = []), rw = g.state.objects[ac.runway]; if (rw) L.push({ id: ac.id, t: g.x.sim, type: ac.type, c1: ac.c1, c2: ac.c2, fl: ac.flight, rw: ac.runway, act: ac.act, to: ac.to }); while (L.length && (L.length > 40 || g.x.sim - L[0].t > 45)) L.shift(); } // still climbing away over the area map
  const st = g.state, D = st.stats.today, tot = st.stats.total, pax = ac.pax + ac.outPax, off = Math.max(ac.arrLate || 0, (ac.offT || st.time) - (ac.std0 || ac.std)), late = g.x.closed ? Math.min(20, off) : off; D.movements++;
  if (ac.kind === 'delivery' || ac.show) return; if (ac.sch) { D.movements--; return; } if (ac.kind === 'own') g.x.ownFlown = (g.x.ownFlown || 0) + 1; D.flights++; tot.flights++; D.pax += pax; tot.pax += pax; const cg = ac.cargo + ac.outCargo; D.cargo += cg; tot.cargo += cg; const ok = late <= 30, plan = ac.kind === 'contract' || ac.kind === 'freight' || ac.kind === 'own'; if (plan) { D.sch = (D.sch ?? D.flights - 1) + 1; tot.sch = (tot.sch ?? tot.flights - 1) + 1; if (ok) { D.onT++; tot.onT++; } D.onTime = D.onT / D.sch; tot.onTime = tot.onT / tot.sch; } /* only who has a timetable can be on time: no private aircraft, no air force */ ac.delay = Math.max(0, Math.round(late));
  g.x.paxFlow += pax; if (plan) g.x.lateAvg += ((ok ? 0 : Math.min(1, (late - 20) / 60 + .4)) - g.x.lateAvg) * .08;
  const c = ac.cid && st.contracts.find(c => c.id === ac.cid);
  if (c) { c.flown++; c.onTime += ((ok ? 1 : 0) - c.onTime) * .15; const F = st.fees, cost = (F.landing + F.pax + F.parking - 3) * 1.4; let d = ok ? 1.5 - cost - (ac.gate || era.id || sizeOf(ac.type) === 'S' || ac.freight ? 0 : .5) : -Math.min(6, late / 18); { const far = ac.gate || era.id || sizeOf(ac.type) === 'S' || ac.freight ? 0 : .5; if (ok) { mark(g, c, 'good', 1.5); if (Math.abs(cost) > .01) mark(g, c, 'fees', -cost); if (far) mark(g, c, 'gate', -far); } else mark(g, c, 'late', d); if (ac.noFuel) mark(g, c, 'fuel', -5); if (g._crowd > 1.3) mark(g, c, 'crowd', -.8); } { const gr = fuelMood(st.fuel); if (gr > .01) { d -= gr; mark(g, c, 'pump', -gr); } } if (ac.noFuel) d -= 5; if (g._crowd > 1.3) d -= .8; c.happy = clamp(c.happy + d * (c.happy > 85 && d > 0 ? .3 : 1), 0, 100); if (late > 45) news(g, 'delay', { flight: ac.flight, min: Math.round(late), airline: AIRLINES[c.airline].name }); }
  if (tot.flights === 1) news(g, 'firstFlight', { flight: ac.flight }); if (ac.kind === 'own') ownAirborne(g, ac);
}
// Penalties for a flight that never got a place to land.
export function onDiverted(g, ac) {
  if (ac.show) { ac.gone = true; g.log('info', ac.flight + ' could not get in any more and flew over instead.'); return; }
  if (ac.sch) { ac.gone = true; const p = planeOfSchool(g, ac.sch); if (p) { p.back = g.state.time + 100; p.who = 'A student and a story to tell'; } g.log('info', ac.flight + ' from the flight school landed at the field next door.'); return; }
  const st = g.state, c = ac.cid && st.contracts.find(c => c.id === ac.cid), D = st.stats.today; D.cancelled++; const why = ac.hold || 'no space'; const wx = ac.why === 'wx';
  if (c) { c.cancelled++; c.happy = Math.max(0, c.happy - (wx ? 3 : 8)); mark(g, c, 'divert', wx ? -3 : -8); if (!wx) spend(g, 'penalties', Math.round(c.fee * .5), ac.flight + ' diverted: ' + why[0].toLowerCase() + why.slice(1)); } addRating(g, wx ? -.25 : ac.kind === 'visitor' || ac.kind === 'freight' ? -.1 : -.8);
  g.log('bad', ac.flight + ' diverted. ' + why + '.'); if (ac.kind !== 'visitor' && ac.kind !== 'freight') { g.emit({ type: 'alert', text: ac.flight + ' has diverted: ' + why[0].toLowerCase() + why.slice(1) + '.' }); news(g, 'divert', { flight: ac.flight, why }); }
  if (ac.kind === 'own') ownGone(g, ac, true); ac.gone = true;
}
// No gate came free and it cannot stay where it is: the passengers get off by bus and a tug takes the aircraft away, off the taxiway. Nobody else has to wait for it.
export function towAway(g, ac) {
  const s = g.state.objects[ac.stand]; if (s && s.aircraft === ac.id) { s.aircraft = 0; s.bridge = 0; } releaseAll(g, ac);
  const c = ac.cid && g.state.contracts.find(c => c.id === ac.cid); if (c) { c.happy = Math.max(0, c.happy - 4); mark(g, c, 'gate', -4); } addRating(g, -.2); if (ac.kind === 'own') ownGone(g, ac, true);
  g.log('warn', ac.flight + ' waited too long for a gate. A tug moved it off the taxiway to remote parking.'); ac.gone = true;
}
export function recover(g, ac) { // cut off from every runway for a day and a half: a road crew takes it away
  const s = g.state.objects[ac.stand]; if (s && s.aircraft === ac.id) { s.aircraft = 0; s.bridge = 0; } releaseAll(g, ac); for (const j of ac.jobs || []) if (j.v) sendHome(g, j.v); g.debug.recovered++; spend(g, 'penalties', 8000, ac.flight + ' taken away by road'); g.log('bad', ac.flight + ' had no way out and was taken away in pieces by road.'); if (ac.kind === 'own') ownGone(g, ac, true); const c = ac.cid && g.state.contracts.find(c => c.id === ac.cid); if (c) c.reg = makeReg(g, c.airline); ac.gone = true;
}
function towOff(g, ac) {
  const s = g.state.objects[ac.stand]; if (s && s.aircraft === ac.id) { s.aircraft = 0; s.bridge = 0; } releaseAll(g, ac); for (const j of ac.jobs || []) if (j.v) sendHome(g, j.v); spend(g, 'penalties', 2500, ac.flight + ' towed off the field'); g.log('info', ac.flight + ' had no taxiway left and was towed off the field to make room.'); g.emit({ type: 'incident', ok: false, text: ac.flight + ' had no way out and was towed away for ' + money(2500) }); if (ac.kind === 'own') ownGone(g, ac, true); ac.gone = true;
}
export function flightTick(g, dm) { // waiting arrivals run out of patience
  for (const a of g.state.aircraft) if (a.wt && (g.x.sim - a.wt) * 2 > 1440) { delete a.wh; towAway(g, a); }
  for (const a of g.state.aircraft) { if (a.phase !== 'inbound' && a.phase !== 'hold') continue; const w = (g.x.sim - a.readyT) * 2; if (w > 0) { a.eta = Math.round(Math.max(a.sta, g.state.time + 38)); a.delay = Math.max(0, Math.round(g.state.time + 37 - a.sta)); } a.waited = (a.waited || 0) + (w > 0 && a.why !== 'build' && (!g.x.inc || g.x.inc.st === 'inbound' || a.emerg) ? dm : 0); if (a.waited > (a.why === 'dark' && a.hold ? 12 : a.kind === 'own' ? 300 : a.kind === 'visitor' ? 110 : a.why === 'wx' ? 110 : 160)) onDiverted(g, a); }
}
export function contractDay(g) { // midnight review
  eveningTimes(g);
  const st = g.state, done = []; let paid = 0;
  for (const c of st.contracts.slice()) { if (c.ask) { delete c.ask; g.log('info', AIRLINES[c.airline].name + ' heard nothing against it and stays for the new term.'); }
    c.daysLeft = Math.max(0, Math.ceil((c.ends - st.time) / 1440)); const A = AIRLINES[c.airline].name;
    if (c.daysLeft <= 0) { // to the end: the bonus, and another term if both sides want one
      const b = bonusOf(c), go = !c.last && c.happy >= 45; earn(g, 'bonus', b); c.earned = Math.round((c.earned || 0) + b); paid += b; done.push(A);
      if (go) { c.ask = { fee: c.fee, bonus: b }; c.fee = renewFee(c); c.ends = st.time + AGAIN * 1440; c.daysLeft = c.term = AGAIN; c.renewed = (c.renewed || 0) + 1; g.log('good', A + ' completed its contract, bonus ' + money(b) + '. It would like ' + AGAIN + ' more days at ' + money(c.fee) + ' a turn.'); }
      else { past(g, c, (c.last ? 'Completed' : 'Completed, but too unhappy to renew') + ', bonus ' + money(b)); st.contracts.splice(st.contracts.indexOf(c), 1); g.log(c.last ? 'good' : 'warn', A + ' completed its contract, bonus ' + money(b) + (c.last ? '.' : ', and did not renew.')); } }
    else if (c.happy < 18) { const f = penaltyOf(c); past(g, c, 'Pulled out early, penalty ' + money(f)); st.contracts.splice(st.contracts.indexOf(c), 1); spend(g, 'penalties', f, A + ' pulled out'); g.log('bad', A + ' has pulled out: too many bad days. Penalty ' + money(f) + '.'); g.emit({ type: 'alert', text: A + ' pulled out early. That cost you ' + money(f) + '.' }); news(g, 'pullout', { airline: A }); addRating(g, -1.5); }
    else if (c.happy > 84 && ++c.streak >= 3 && c.perDay < (c.size === 'L' ? 4 : 7) && needsFor(g, { type: c.type, perDay: 1, night: c.night }).every(n => n.ok)) { c.streak = 0; c.perDay++; const s = makeSlots(g, 1, c.night, c.type)[0]; c.slots.push(s); c.slots.sort((a, b) => a - b); c.due.push(Math.floor(st.time / 1440) * 1440 + s + (s < 60 ? 1440 : 0)); g.log('good', A + ' is happy here and adds a daily flight.'); news(g, 'more', { airline: A, dest: destName(c.dest) }); }
    else if (c.happy <= 84) c.streak = 0;
  }
  if (paid) g.emit({ type: 'incident', ok: true, text: (done.length > 1 ? done.length + ' contracts' : done[0] + '\'s contract') + ' completed: ' + money(paid) + ' bonus' });
}
