// Money, fuel market, rating, levels, goals and advice.
import { era } from '../eras.js';
import { taxiSnow, taxiShut } from './sweep.js';
import { incidentNote } from './incident.js';
import { N, ITEMS, LEVELS, UPGRADES, AIRCRAFT, G, AIRLINES, SPECIALS, isHangar } from '../config.js';
import { clamp, rnd, rr, chance, money, shortMoney, effLen } from './util.js';
import { news } from './news.js';
import { regionOf } from '../regions.js';
import { penaltyOf } from './extras.js';
import { paxPerHourBooked, standBudget, contractDay, fullness } from './flights.js';
import { standEntry } from './graph.js';
import { refresh, turnRound, wayOut } from './build.js';

export const LOAN_LIMIT = [0, 400000, 3000000, 12000000, 50000000, 50000000];
const INTEREST = .0025; // a day
export const freshDay = () => ({ pax: 0, flights: 0, cargo: 0, onTime: 1, onT: 0, sch: 0, movements: 0, cancelled: 0, fuelT: 0, construction: 0, income: {}, expense: {}, incomeTotal: 0, expenseTotal: 0, flow: {}, pen: [] });
// Money that is neither earned nor used up today: building, sales, land, aircraft, loans, fuel going into the tanks. v is what it does to the cash.
export function flow$(g, key, v) { v = Math.round(v); if (!v) return; const D = g.state.stats.today, F = D.flow || (D.flow = {}); g.state.cash += v; F[key] = (F[key] || 0) + v; }
const book = (g, key, v) => { const st = g.state, D = st.stats.today; D.expense[key] = (D.expense[key] || 0) + v; D.expenseTotal += v; st.stats.expense[key] = (st.stats.expense[key] || 0) + v; };
// Fuel out of the tanks: paid for when it was bought, a cost now that it is used.
export function useFuel(g, q) { const F = g.state.fuel, D = g.state.stats.today, v = Math.round(q * F.avgCost), W = D.flow || (D.flow = {}); F.tonnes = +(F.tonnes - q).toFixed(3); book(g, 'fuel', v); W.used = (W.used || 0) + v; }

export function earn(g, key, v, x, y, label) {
  v = Math.round(v); if (!v) return; const st = g.state, D = st.stats.today; st.cash += v; D.income[key] = (D.income[key] || 0) + v; D.incomeTotal += v; st.stats.income[key] = (st.stats.income[key] || 0) + v;
  if (x !== undefined) g.emit({ type: 'cash', amount: v, x, y, label });
}
export function spend(g, key, v, why) { v = Math.round(v); if (!v) return; const D = g.state.stats.today; g.state.cash -= v; book(g, key, v); if (why) { const L = D.pen || (D.pen = []); L.push({ t: Math.floor(g.state.time), v, why }); if (L.length > 30) L.shift(); } }
export function build$(g, v, key = 'build') { const st = g.state; flow$(g, key, -v); st.stats.today.construction += Math.round(v); st.stats.construction += Math.round(v); }
export function addRating(g, d) { g.x.bump = clamp(g.x.bump + d, -14, 8); }

export function upkeepPerDay(g) {
  const st = g.state; let u = 0; for (const id in st.objects) { const o = st.objects[id]; u += o.type === 'runway' ? ITEMS.runway.upkeep * Math.round(o.len) + (o.lights ? 60 : 0) + (o.ils ? 220 : 0) : ITEMS[o.type].upkeep; } return u + g._lineUpkeep;
}
// A busy terminal needs far more people than a quiet one: security, cleaning, information, a control room. Nothing extra up to 2,500 passengers a day.
export function crowdStaff(g) { const b = clamp(g._paxDay - 2500, 0, 25000); return b * 14 + b * b * .0009; }
export function staffPerDay(g) { const st = g.state; let c = 0; for (const k in st.upgrades) c += st.upgrades[k]; return 700 + c * 350 + (st.upgrades.crew || 0) * 900 + g._stands.length * 90 + g._paxDay * 1.1 + crowdStaff(g); }

// Corporate offices: rent by the floor. Companies follow the traffic, and two towers share the same companies.
const FLOOR = 2600;
export function officesLet(g) { const L = (g._byKind.corp || []).filter(o => o.ok); return L.length ? Math.round(12 * clamp(.17 + .83 * g._paxDay / (2500 * L.length), 0, 1)) : 0; }
export const officeRent = (g, o) => o.ok ? officesLet(g) * FLOOR : 0; // a day

export function hourTick(g) {
  const st = g.state, x = g.x; spend(g, 'upkeep', upkeepPerDay(g) / 24); spend(g, 'staff', staffPerDay(g) / 24); if (st.loan > 0) spend(g, 'interest', st.loan * INTEREST / 24);
  if (!x.fuelTip && st.fuel.markup > .3) { x.fuelTip = 1; g.log('warn', 'Airlines have noticed your fuel price. At ' + Math.round(st.fuel.markup * 100) + '% over the market they buy less of it here, and they are less happy.'); }
  x.paxFlow *= .5; g._paxDay += (st.stats.today.pax / Math.max(.25, (st.time % 1440) / 1440) - g._paxDay) * .05; x.paxDay = g._paxDay;
  const nh = (g._byKind.hangar || []).length, hr = Math.floor(st.time / 60) % 24; if (nh && (hr >= 22 || hr < 5)) earn(g, 'maintenance', nh * 420); const cn = (g._byKind.corp || []).filter(o => o.ok).length; if (cn) earn(g, 'offices', Math.round(cn * officesLet(g) * FLOOR / 24));
  // Fuel market: a drifting price with the odd shock.
  const F = st.fuel; x.fuelMean += (900 - x.fuelMean) * .01 + rr(g, -6, 6); if (chance(g, .0045)) { const up = chance(g, .6); x.fuelMean *= up ? rr(g, 1.18, 1.42) : rr(g, .74, .86); x.fuelNews = up ? 'fuelUp' : 'fuelDown'; x.fuelNewsT = st.time + 240; }
  F.price = +clamp(F.price + (x.fuelMean - F.price) * .12 + rr(g, -7, 7), 480, 1900).toFixed(0) * 1; F.history.push(F.price); if (F.history.length > 48) F.history.shift(); if (x.fuelNews && st.time > x.fuelNewsT) { news(g, x.fuelNews, { price: F.price.toLocaleString('en-CA') }); x.fuelNews = null; }
  if (F.auto) autoFuel(g); ratingHour(g);
}
function autoFuel(g) { const F = g.state.fuel, day = Math.max(12, g.x.fuelDay || 0); if (F.cap && F.tonnes < Math.min(F.cap * .45, day * 1.1)) { const want = Math.min(F.cap - F.tonnes, Math.max(day * 1.4, F.cap * .35)), can = Math.floor(Math.max(0, g.state.cash * .5) / F.price); const q = Math.floor(Math.min(want, can)); if (q > 0) buyFuel(g, q, true); } }
export function buyFuel(g, q, quiet) {
  const st = g.state, F = st.fuel; q = Math.floor(+q); if (!(q > 0)) return { ok: false, reason: 'Pick an amount' }; if (!F.cap) return { ok: false, reason: 'Build a fuel farm first' }; q = Math.min(q, Math.floor(F.cap - F.tonnes)); if (q <= 0) return { ok: false, reason: 'The tanks are full' };
  const cost = Math.round(q * F.price); if (cost > st.cash) return { ok: false, reason: 'Not enough cash: ' + money(cost), cost }; F.avgCost = Math.round((F.avgCost * F.tonnes + cost) / (F.tonnes + q)); F.tonnes = +(F.tonnes + q).toFixed(3); flow$(g, 'stock', -cost); if (!quiet) g.log('info', 'Bought ' + q + ' tonnes of fuel at ' + money(F.price) + '.'); return { ok: true, cost, tonnes: q };
}

// ---- while the game is closed -----------------------------------------------------------------
// A night away (eight hours) is worth a full day's average profit of the last three days, less time in proportion, and never more. The least a full night pays goes by the stage and buys
// something useful there: a private hangar, a stand for airliners, a fuel farm. Nothing goes wrong meanwhile and the clock in the game stands still.
export const AWAY = { least: .25, most: 8, floor: [45000, 45000, 180000, 400000, 800000] }; // hours, hours, dollars a night by stage
export function awayRate(g) { // dollars a real hour
  const S = g.state.stats, own = d => (d.income || 0) - (d.grants || 0) - (d.away || 0) - (d.expense || 0), H = S.history.slice(-3), T = S.today; const day = H.length ? H.reduce((s, d) => s + own(d), 0) / H.length : T.incomeTotal - (T.income.grants || 0) - (T.income.away || 0) - T.expenseTotal; return Math.max(g.x.free && !g.state.contracts.length ? 0 : AWAY.floor[g.state.level] || 0, day) / AWAY.most;
}
export function awayPay(g, hours) {
  const h = Math.min(AWAY.most, +hours); if (!(h >= AWAY.least)) return null; const v = Math.round(awayRate(g) * h / 10) * 10; if (v < 50) return null; earn(g, 'away', v); return { hours: +hours, paid: h, amount: v, full: +hours > AWAY.most };
}

// ---- rating ------------------------------------------------------------------------------------
export function ratingParts(g) {
  const st = g.state, U = st.upgrades, K = g._byKind, avgHappy = st.contracts.length ? st.contracts.reduce((s, c) => s + c.happy, 0) / st.contracts.length : 50, gates = g._stands.filter(s => s.size !== 'S' && s.kind === 'pax'), gs = gates.length ? gates.filter(s => s.gate).length / gates.length : 0;
  if (era.id) return [['Base', 34], ['On-time performance', (1 - g.x.lateAvg) * 24], ['Airline relations', (avgHappy - 50) * .2], ['Hangars and tie-downs', Math.min(8, g._stands.filter(s => s.linked).length)], ['Grounds', g._decor], ['Recent events', g.x.bump]];
  return [['Base', 27], ['On-time performance', (1 - g.x.lateAvg) * 24], ['Airline relations', (avgHappy - 50) * .17], ['Terminal space', st.level < 2 && !g._termCap ? 2 : g._termCap ? clamp((1.05 - g._crowd) * 14, -14, 4) : -10], ['Gates with bridges', gs * 4], ['Shops and lounge', (U.retail || 0) * 1.9 + (U.lounge || 0) * 1.8 + (U.security || 0) * .9], ['Parking', g._spaces ? clamp((g._spaces / Math.max(60, g._paxDay * .22) - .6) * 6, -4, 4) : -4], ['Grounds', g._decor], ['Services', (K.fire ? 1.2 : 0) + (K.snow ? 1 : 0) + (K.hotel ? 1.5 : 0) + (K.station ? 2 : 0) + (g._rws.some(r => r.ils) ? 1.5 : 0) + (g._rws.some(r => r.lights) ? 1 : 0)], ['Recent events', g.x.bump]];
}
function ratingHour(g) { const st = g.state; let t = 0; for (const p of ratingParts(g)) t += p[1]; g.x.bump *= .975; const C = g.x.closed; if (C) t = Math.min(t, st.rating) - (st.time - C.at > 1440 ? 4 : 0); /* nobody thinks better of an airport that is shut */ st.rating = +clamp(st.rating + (clamp(t, 0, 100) - st.rating) * .055, 0, 100).toFixed(2); }

// ---- midnight ----------------------------------------------------------------------------------
export function dayEnd(g) {
  const st = g.state, S = st.stats, D = S.today, Y = S.yesterday, day = Math.floor(st.time / 1440), net = D.incomeTotal - D.expenseTotal, prev = Y ? { day: day - 1, net: Y.incomeTotal - Y.expenseTotal, pax: Y.pax, flights: Y.flights, income: Y.incomeTotal, expense: Y.expenseTotal, onTime: Y.onTime } : null;
  g.x.fuelDay = Math.max(D.fuelT, (g.x.fuelDay || 0) * .5); S.history.push({ day, income: D.incomeTotal, expense: D.expenseTotal, pax: D.pax, flights: D.flights, rating: Math.round(st.rating), construction: D.construction, grants: D.income.grants || 0, away: D.income.away || 0, cash: Math.round(st.cash) }); if (S.history.length > 200) S.history.shift();
  const top = Object.entries(D.income).sort((a, b) => b[1] - a[1])[0]; let advice = st.advice.length ? st.advice[0].text : D.onTime < .75 && D.flights > 3 ? 'Too many flights ran late. More ground crews or stands would help.' : st.offers.some(o => o.needs.every(n => n.ok)) ? 'An airline is waiting for your answer.' : 'A clean day.';
  g.emit({ type: 'dayend', report: { day, income: { ...D.income }, expense: { ...D.expense }, incomeTotal: D.incomeTotal, expenseTotal: D.expenseTotal, construction: D.construction, net, pax: D.pax, flights: D.flights, cargo: +D.cargo.toFixed(1), onTime: D.onTime, cancelled: D.cancelled, rating: Math.round(st.rating), cash: Math.round(st.cash), best: top ? top[0] : null, prev, note: advice } });
  if (D.pax > S.best && day > 1) { if (S.best > 0) news(g, 'record', { pax: D.pax.toLocaleString('en-CA') }); S.best = D.pax; } else if (net < -20000) news(g, 'loss', { amount: shortMoney(-net) }); else if (net > 60000 * st.level * st.level && chance(g, .4)) news(g, 'profit', { amount: shortMoney(net) }); else if (chance(g, .45)) news(g, 'quiet'); if (day === 1) S.best = D.pax;
  S.yesterday = D; S.today = freshDay(); contractDay(g);
  if (st.cash < 0) { g.x.red++; if (g.x.red >= 3) rescue(g); } else g.x.red = 0;
}
function rescue(g) { // nobody goes bankrupt: the province steps in, at a price
  const st = g.state, v = Math.ceil((-st.cash + 250000) / 50000) * 50000; st.loan += Math.round(v * 1.05); flow$(g, 'loan', v); g.x.red = 0; addRating(g, -2); g.emit({ type: 'alert', text: 'The province lent you ' + money(v) + ' to keep the lights on. It is on your loan, with 5% on top.' }); g.log('bad', 'Emergency loan of ' + money(v) + '.');
}
export function borrow(g, a) { const st = g.state, lim = LOAN_LIMIT[st.level]; a = Math.round(+a); if (!(a > 0)) return { ok: false, reason: 'Pick an amount' }; if (st.loan + a > lim) return { ok: false, reason: 'The bank will lend you ' + money(lim) + ' in total at this level' }; st.loan += a; flow$(g, 'loan', a); return { ok: true }; }
export function repay(g, a) { const st = g.state; a = Math.min(Math.round(+a), st.loan); if (!(a > 0)) return { ok: false, reason: st.loan ? 'Pick an amount' : 'You have no loan' }; if (a > st.cash) return { ok: false, reason: 'Not enough cash' }; st.loan -= a; flow$(g, 'loan', -a); return { ok: true }; }

// ---- the four classes --------------------------------------------------------------------------
// What a class asks for, one line each. Once every line is met the inspector comes the next morning, looks at it all once more and signs.
const byK = (g, ...l) => l.reduce((n, k) => n + ((g._byKind[k] || []).length), 0), CLASSNEED = {
  flights: ['Flights handled', g => g.state.stats.total.flights], pax: ['Passengers handled', g => g.state.stats.total.pax], rating: ['Airport rating', g => Math.floor(g.state.rating)],
  owners: ['Owners in private hangars', g => (g.state.based || []).filter(b => b.came).length], runway: ['Runway length in tiles', g => Math.floor(g._rws.reduce((m, r) => Math.max(m, effLen(r)), 0))], runways: ['Runways', g => g._rws.filter(r => r.len >= 30).length], lights: ['A lit runway', g => g._rws.some(r => r.lights) ? 1 : 0], ils: ['A runway with ILS', g => g._rws.some(r => r.ils) ? 1 : 0],
  term: ['A passenger terminal', g => Math.min(1, byK(g, 'term'))], termM: ['A national terminal', g => Math.min(1, byK(g, 'term_m', 'term_c', 'term_l', 'term_lc'))], termL: ['An international terminal', g => Math.min(1, byK(g, 'term_l', 'term_lc'))], tower: ['A control tower', g => Math.min(1, byK(g, 'tower', 'tower_l'))], fire: ['Emergency services', g => Math.min(1, byK(g, 'fire'))],
  stands: ['Standard stands with a taxi route', g => g._stands.filter(s => s.kind === 'pax' && s.size !== 'S' && s.linked).length], heavy: ['Heavy stands with a taxi route', g => g._stands.filter(s => s.kind === 'pax' && s.size === 'L' && s.linked).length] };
export function classNeeds(g) { const L = LEVELS[g.state.level + 1]; return L ? Object.keys(L.need).map(k => { const v = CLASSNEED[k][1](g), t = L.need[k]; return { id: k, text: CLASSNEED[k][0], value: v, target: t, ok: v >= t }; }) : []; }
const inspector = g => regionOf(g.state.region).country === 'US' ? 'The FAA' : 'Transport Canada';
export function levelCheck(g) {
  if (era.id) return chapterCheck(g);
  const st = g.state, x = g.x, L = LEVELS[st.level + 1]; if (!L) return; const miss = classNeeds(g).filter(n => !n.ok), name = L.name.toLowerCase(), an = (/^[aeiou]/.test(name) ? 'an ' : 'a ') + name;
  if (!x.inspect) { if (miss.length) return; x.inspect = Math.floor(st.time / 1440) * 1440 + 1440 + 600; const text = 'Everything is in place. ' + inspector(g) + ' sends an inspector tomorrow at 10:00 to certify you as ' + an + '.'; g.log('good', text); g.emit({ type: 'incident', ok: true, text }); return; }
  if (st.time < x.inspect) return; x.inspect = 0; if (miss.length) { const text = 'The inspector left without signing. Missing: ' + miss.map(n => n.text.toLowerCase()).join(', ') + '.'; g.log('warn', text); g.emit({ type: 'incident', ok: false, text }); return; }
  st.level++; earn(g, 'grants', L.grant); g.emit({ type: 'levelup', level: st.level, grant: L.grant }); g.log('good', inspector(g) + ' signed: you are now ' + an + '. Grant received: ' + money(L.grant) + '.'); news(g, 'level', { level: name }); x.nextOffer = Math.min(x.nextOffer, st.time + 60);
}

// ---- goals -------------------------------------------------------------------------------------
const TUT = [
  ['plough', 'Plow a snowed-in runway', g => g._rws.some(r => r.swept), 1, g => g._rws.some(r => r.snowed)],
  ['hangar', 'Build a private hangar for an owner to rent', g => g._stands.some(s => s.kind === 'ph' && s.linked)],
  ['owner', 'Welcome the first owner', g => (g.state.based || []).some(b => b.came)],
  ['charter', 'Sign a charter contract', g => g.state.contracts.length > 0],
  ['school', 'Open a flight school', g => (g._byKind.school || []).some(o => o.ok !== false && g._stands.some(s => s.par === o.id && s.linked)), 1],
  ['ramp', 'Build a private ramp or a GA ramp for visitors', g => g._stands.some(s => s.kind === 'ga' && s.linked), 1],
  ['fuel', 'Fill the tanks past half', g => g.state.fuel.cap > 0 && g.state.fuel.tonnes >= g.state.fuel.cap * .5],
  ['stand', 'Build a standard stand beside the terminal', g => g._stands.some(s => s.size !== 'S' && s.kind === 'pax' && s.linked), 2],
  ['contract', 'Sign the first airline for scheduled flights', g => g.state.contracts.some(c => AIRCRAFT[c.type].pax >= 19), 2],
  ['exits', 'Give the runway a second taxiway connection', g => g._rws.some(r => g.exits(r.id) >= 2), 2],
  ['shops', 'Open shops in the terminal', g => (g.state.upgrades.retail || 0) >= 1, 2],
  ['three', 'Hold three airline contracts at once', g => g.state.contracts.length >= 3, 2],
  ['longer', 'Lengthen a runway to 33 tiles for the Dash 8', g => g._rws.some(r => r.len >= 33), 2],
  ['own', 'Found your own airline', g => !!g.state.own, 2],
  ['base', 'Build a hangar for your own aircraft', g => g._stands.some(s => s.kind === 'base' && s.linked), 2, g => !!g.state.own],
  ['ware', 'Open a cargo warehouse and a cargo stand', g => !!g._byKind.warehouse && g._stands.some(s => s.kind === 'cargo'), 2],
  ['ilsfit', 'Fit an instrument landing system', g => g._rws.some(r => r.ils), 2],
  ['long20', 'Lengthen a runway to 51 tiles for the 737', g => g._rws.some(r => r.len >= 51), 3],
  ['special', 'Unlock a specialty aircraft', g => Object.keys(g.state.unlocks).length > 0, 3],
  ['heavy1', 'Build a heavy stand and 63 tiles of runway', g => g._stands.some(s => s.size === 'L' && s.kind === 'pax') && g._rws.some(r => r.len >= 63), 3],
  ['queen', 'Welcome a 747', g => !!g.state.spotted.b744, 4],
];
// ---- specialty aircraft --------------------------------------------------------------------------
const NEED = {
  flights: ['Flights handled', g => g.state.stats.total.flights], pax: ['Passengers handled', g => g.state.stats.total.pax], cargo: ['Tonnes of freight handled', g => Math.floor(g.state.stats.total.cargo)], rating: ['Airport rating', g => Math.floor(g.state.rating)],
  level: ['Airport class', g => g.state.level], runway: ['Runway length in tiles', g => g._rws.reduce((m, r) => Math.max(m, effLen(r)), 0)], spotted: ['Types in the logbook', g => Object.keys(g.state.spotted).length], own: ['Flights by your own airline', g => g.x.ownFlown || 0], visits: ['Visits here by this type', (g, t) => g.state.spotted[t] ? g.state.spotted[t].count : 0],
};
export function specialList(g) { return Object.keys(SPECIALS).map(type => { const S = SPECIALS[type], un = !!g.state.unlocks[type]; return { type, name: AIRCRAFT[type].name, blurb: S.blurb, unlocked: un, price: S.price, fare: S.fare, needs: Object.keys(S.need).map(k => { const v = NEED[k][1](g, type), t = S.need[k]; return { key: k, text: NEED[k][0], value: Math.min(v, t), target: t, ok: v >= t }; }) }; }); }
export function unlockTick(g) {
  for (const type in SPECIALS) { if (g.state.unlocks[type]) continue; const n = SPECIALS[type].need; let ok = true; for (const k in n) if (NEED[k][1](g, type) < n[k]) { ok = false; break; } if (!ok) continue; g.state.unlocks[type] = Math.floor(g.state.time); g.emit({ type: 'unlock', kind: type }); g.log('good', 'Unlocked for your airline: the ' + AIRCRAFT[type].name + '.'); news(g, 'unlock', { type: AIRCRAFT[type].name }); }
}
// The story: everything on the list of this year is done. Nothing stops, and the next year only comes when the player says so.
function chapterCheck(g) { const st = g.state; if (g.x.chap === era.id || !st.goals.length || !st.goals.every(q => q.done)) return; g.x.chap = era.id; const v = 200000; earn(g, 'grants', v); g.log('good', era.name + ' is done. The province sends ' + money(v) + '. ' + era.next); g.emit({ type: 'chapter', done: true }); }
export function goalsTick(g) {
  if (era.id) { const was = g.x.goals; g.state.goals = era.goals.map(([id, text, fn, target, cat, item]) => { const v = was[id] ? target : Math.min(target, fn(g)); if (v >= target && !was[id]) { was[id] = Math.floor(g.state.time) || 1; if (g.state.time > 430) { g.log('good', 'Done: ' + text.toLowerCase() + '.'); g.emit({ type: 'goal', text }); } } return { id, text, value: v, target, done: v >= target, cat, item }; }); return; }
  const st = g.state, out = [], L = LEVELS[st.level + 1], done = g.x.goals; let open = 0;
  for (const [id, text, fn, lvl, when] of TUT) { if (done[id] || (when && !when(g) && !fn(g))) continue; if ((lvl || 1) > st.level) continue; if (fn(g)) { done[id] = Math.floor(st.time); g.log('good', 'Done: ' + text.toLowerCase() + '.'); continue; } if (open < 3) { out.push({ id, text: id === 'charter' && !st.offers.length ? 'A charter offer is on its way' : text, done: false, value: 0, target: 1 }); open++; } }
  if (L) { const l = classNeeds(g); if (g.x.inspect) out.unshift({ id: 'inspect', text: 'The inspector comes at 10:00 tomorrow', done: false, value: 0, target: 1, need: true }); for (const n of l) out.push({ id: n.id, text: n.target === 1 ? n.text : n.text + ' for ' + L.name.toLowerCase(), value: n.value, target: n.target, done: n.ok, need: true }); }
  st.goals = out;
}

// ---- advice ------------------------------------------------------------------------------------
export function adviceTick(g) {
  const st = g.state, A = [], add = (id, sev, text, x, y) => { const a = { id, sev, text }; if (x !== undefined) { a.x = x; a.y = y; } A.push(a); }, mid = o => [o.x + o.w / 2, o.y + o.h / 2];
  const inc = incidentNote(g); if (inc) add('inc', 'bad', inc.text, inc.x, inc.y);
  if (st.cash < 0) add('cash', 'bad', 'You are out of cash. Building stops until you are back above zero.');
  if (!g._rws.length) add('rwy', 'bad', 'There is no runway.');
  for (const r of g._rws) if (!g.conns(r.id).length) add('rc' + r.id, 'bad', 'Runway ' + r.names.join('/') + ' has no taxiway.', ...mid(r));
  let turned = false; for (const s of g._stands) if (turnRound(g, s)) turned = true; if (turned) { st.mapRev++; refresh(g); } // one that has been left empty since
  for (const o of g._byKind.garamp || []) if (!g._stands.some(s => s.par === o.id && s.linked)) add('gr' + o.id, 'warn', 'The GA ramp needs a taxiway where its lanes come out, one to come in by and one to leave by.', ...mid(o));
  for (const o of g._byKind.school || []) if (!g._stands.some(s => s.par === o.id && s.linked)) add('gr' + o.id, 'warn', 'The flight school needs a taxiway along the open side of its ramp, where both lanes come out.', ...mid(o));
  for (const s of g._stands) if (!s.linked && !s.par) {
    const e = standEntry(s), on = e >= 0 && st.ground[e] === G.TAXI, r = on ? -1 : wayOut(g, s), shut = e < 0 || !!st.occ[e], n = (isHangar(s) ? 'Hangar ' : s.size === 'S' ? 'The small stand ' : s.kind === 'ga' ? 'The private ramp ' : 'Stand ') + s.code;
    // the ring goes round the place where the taxiway is missing, but round the stand itself when something else stands there
    add('st' + s.id, 'warn', on ? n + ' has no taxi route to a runway.' : r >= 0 && s.aircraft && (s.size === 'S' || s.kind === 'ga') ? n + ' is cut off behind the tail. It turns to the taxiway once it is empty.' : r >= 0 ? n + ' faces the wrong way: its tail has to point at the taxiway. Move it and turn it.' : shut ? n + ' is blocked behind the tail, where its taxiway has to be.' : n + (s.kind === 'ga' && s.w === 2 ? ' needs taxiway along its whole tail.' : ' ' + (isHangar(s) ? 'needs taxiway in front of the middle of its door.' : 'needs taxiway behind the tail, at its middle.')), ...(shut || r >= 0 ? mid(s) : [e % N + .5, Math.floor(e / N) + .5]));
  }
  for (const id in st.objects) { const o = st.objects[id]; if (o.ok === false) add('ok' + o.id, ITEMS[o.type].terminal ? 'bad' : 'warn', ITEMS[o.type].name + ': ' + o.issue + '.', ...mid(o)); }
  if (!(g._byKind.term || []).length && (st.contracts.some(c => AIRCRAFT[c.type].pax >= 20) || st.own)) add('noterm', 'bad', 'There is no terminal. Passengers have nowhere to go, and the airlines notice.');
  { const h = st.time % 1440 / 60; if (!era.id && h > 18.5 && h < 22 && g._rws.length && !g._rws.some(r => r.lights)) add('dusk', 'warn', 'It is getting dark and no runway has lights. From half past nine nothing can land until morning.', ...mid(g._rws[0])); }
  if (g._termCap && g._crowd > 1.1) add('crowd', 'warn', 'The terminal is packed. Passengers board slowly. Add terminal space or security lanes.');
  const F = st.fuel, use = Math.max(6, g.x.fuelDay || 0); if (!F.cap) add('nofuel', 'warn', era.id ? 'No gasoline. Pilots expect some.' : 'No fuel farm. Airlines expect fuel.'); else if (F.tonnes < use * .8) add('fuel', F.tonnes < use * .3 ? 'bad' : 'warn', 'Fuel is below a day of use: ' + (F.tonnes < 1 ? 'the tanks are empty.' : Math.round(F.tonnes) + (Math.round(F.tonnes) === 1 ? ' tonne left.' : ' tonnes left.')) + (use * .8 > F.cap ? ' You use more in a day than the tanks hold: build another ' + (era.id ? 'stack of drums' : 'fuel farm') + '.' : ''));
  let noStand = 0, late = 0; for (const a of st.aircraft) if (a.phase === 'hold' || a.wt) { if (a.why === 'stand') noStand++; if (a.why === 'taxi') late++; }
  if (noStand) add('hold', 'warn', noStand + (noStand > 1 ? ' arrivals are' : ' arrival is') + ' waiting for a stand. Build more, or cut the schedule.');
  if (g.x.block > 5) { const r = st.objects[g.x.blockRw], on = r && r.names; add('para', 'warn', 'Arrivals' + (on ? ' for runway ' + r.names[r.active] : '') + ' are kept in the air: the taxiway off the runway is blocked by traffic coming the other way. Add a parallel taxiway or another exit.', ...(on ? mid(r) : [])); }
  if (g.x.runwayBusy > 2.8) add('rwyb', 'warn', 'Aircraft are queuing for the runway. Add exits near the end, or a second runway.');
  if (g.x.crewWait > 30) add('crew', 'warn', 'Aircraft are waiting for a free ' + g.x.crewKind + '. More ground crews would help.');
  for (const r of g._rws) if (r.snowed && r.plough !== 'coming' && r.plough !== 'working') add('snowed' + r.id, 'bad', 'Runway ' + r.names.join('/') + ' is closed by snow. Plow it to reopen.', ...mid(r)); else if ((r.snow || 0) > .3 && !(g._byKind.snow && st.autoPlough !== false)) add('rwsnow' + r.id, 'warn', 'Snow is building up on runway ' + r.names.join('/') + '. It closes at half cover.', ...mid(r));
  if (!g.x.tw) { if (taxiShut(g)) add('twsnow', 'bad', 'The taxiways are closed by snow. Plow them to reopen.'); else if (!(g._byKind.snow && st.autoPlough !== false) && taxiSnow(g) > .3) add('twsnow', 'warn', 'Snow is building up on the taxiways. They close at half cover.'); }
  const wx = st.weather; if (!g._byKind.snow && wx.snowDepth > .15 && st.level > 1) add('snow', 'warn', 'Snow is slowing every turnaround. Winter operations would help.');
  if (!g._rws.some(r => r.ils) && g.x.wx.nxt && (g.x.wx.nxt.kind === 'fog') && st.level > 1) add('ils', 'warn', 'Fog is in the forecast and no runway has an ILS.');
  { const w = fullness(g)[0]; if (w && w.v > 1.08 && w.k !== 'term') add('over', 'warn', 'You are overbooked: more flights than your ' + w.name + ' can handle. Build more, or let an airline go. That costs nothing now.'); }
  if (st.contracts.some(c => c.happy < 35)) { const c = st.contracts.reduce((m, c) => c.happy < m.happy ? c : m); add('hap', 'warn', AIRLINES[c.airline].name + ' is unhappy and may pull out. That would cost ' + money(penaltyOf(c)) + '.'); }
  if (st.level > 1 && g._byKind.tower === undefined && g._byKind.tower_l === undefined) add('tower', 'warn', 'No control tower. Only two aircraft can move at once.');
  A.sort((a, b) => (a.sev === 'bad' ? 0 : 1) - (b.sev === 'bad' ? 0 : 1)); st.advice = A.slice(0, 14);
}
