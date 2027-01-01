// Closing one thing while the rest stays open, the owners of private aircraft who live here, and the history of the contracts.
import { era } from '../eras.js';
import { AIRCRAFT, AIRLINES, DESTS, G, N, isHangar } from '../config.js';
import { graphOf } from './graph.js';
import { D8, isGaRamp } from './geom.js';
import { rr, ri, pick, chance, money } from './util.js';
import { byLounge, unclear, runwayFits } from './aircraft.js';
import { touches, refresh, wholeOf } from './build.js';
import { earn } from './economy.js';
import { newAircraft, makeReg, darkAt, unlit } from './flights.js';

// ---- a notice to pilots ------------------------------------------------------------------------
// runway.closed: nobody new lands or leaves there, whoever is cleared to it already still does. stand.shut: nobody new is sent there.
// state.shutT: taxiway tiles nobody is routed over, unless there is no other way at all, so that nobody can be locked in.
const nameOf = o => o.type === 'runway' ? 'Runway ' + o.names.join('/') : (o.type === 'garamp' ? 'The GA ramp' : o.type === 'school' ? 'The flight school' : o.kind === 'ga' ? 'Private ramp ' : isHangar(o) ? 'Hangar ' : 'Stand ') + (o.code || '');
export function setRamp(g, id, open) { // a ramp beside the company lounge: only for the airline's own, or for visitors too
  const o = g.state.objects[id]; if (!o || !byLounge(g, o)) return { ok: false, reason: 'No company lounge near this ramp' }; if (open) o.pub = 1; else delete o.pub; return { ok: true };
}
export function setShut(g, id, on) {
  const st = g.state, o = wholeOf(st, st.objects[id]); if (!o || o.type !== 'runway' && !o.size && !isGaRamp(o)) return { ok: false, reason: 'That cannot be closed' }; const rw = o.type === 'runway', was = !!(rw ? o.closed : o.shut); if (was === !!on) return { ok: true, on: was };
  if (rw && on && !g._rws.some(r => r !== o && !r.closed)) return { ok: false, reason: 'This is the only open runway. To close everything: Offices, Construction, Close airport' };
  if (rw) { if (on) o.closed = 1; else delete o.closed; } else if (on) o.shut = 1; else delete o.shut;
  if (on) { const R = { rws: rw ? [o.id] : [], stands: [], tiles: [] }; if (rw) for (const a of st.aircraft) if (a.phase === 'pushback' && a.stage === 0 && touches(R, a)) unclear(g, a); }
  if (isGaRamp(o)) refresh(g); g._bays = new Map(); g.log('info', nameOf(o) + (on ? ' is closed. ' + (rw ? 'Whoever is cleared to it already still uses it.' : 'Whoever is on it leaves as usual.') : ' is open again.')); return { ok: true, on: !!on, name: nameOf(o) };
}
// From one junction to the next, with the tile that was tapped in it.
export function stretch(g, t) {
  const gr = graphOf(g), deg = i => { let n = 0; for (let d = 0; d < 8; d++) if (gr.links[i] >> d & 1) n++; return n; }, out = [t], seen = new Set(out); if (deg(t) > 2) return out;
  for (let i = 0; i < out.length; i++) for (let d = 0; d < 8; d++) if (gr.links[out[i]] >> d & 1) { const n = out[i] + D8[d][0] + D8[d][1] * N; if (seen.has(n) || deg(n) > 2) continue; seen.add(n); out.push(n); } return out;
}
export function shutTaxi(g, t, on) {
  const st = g.state; if (st.ground[t] !== G.TAXI) return { ok: false, reason: 'There is no taxiway here' }; const S = new Set(st.shutT || []), l = stretch(g, t).filter(i => S.has(i) !== !!on); for (const i of l) if (on) S.add(i); else S.delete(i);
  st.shutT = S.size ? [...S] : undefined; refresh(g); g.log('info', on ? 'A stretch of taxiway is closed. Everybody goes round it who can.' : 'A stretch of taxiway is open again.'); return { ok: true, on: !!on, n: l.length };
}
export function closedList(g) {
  const st = g.state, out = []; for (const r of g._rws) if (r.closed) out.push({ id: r.id, name: nameOf(r), x: r.x + r.w / 2, y: r.y + r.h / 2 }); for (const s of [...g._stands.filter(s => !s.par), ...(g._byKind.garamp || []), ...(g._byKind.school || [])]) if (s.shut) out.push({ id: s.id, name: nameOf(s), x: s.x + s.w / 2, y: s.y + s.h / 2 });
  if (st.shutT) { const left = new Set(st.shutT); while (left.size) { const t = left.values().next().value, l = stretch(g, t).filter(i => left.has(i)); if (!l.includes(t)) l.push(t); for (const i of l) left.delete(i); const m = l[l.length >> 1]; out.push({ t, name: 'Taxiway, ' + l.length + (l.length === 1 ? ' tile' : ' tiles'), x: m % N + .5, y: Math.floor(m / N) + .5 }); } } return out;
}
export function openAll(g) { const st = g.state; for (const r of g._rws) delete r.closed; for (const s of [...g._stands, ...(g._byKind.garamp || []), ...(g._byKind.school || [])]) delete s.shut; st.shutT = undefined; g._bays = new Map(); refresh(g); return { ok: true }; }

// ---- owners who live here ----------------------------------------------------------------------
// They rent a private hangar by the night. The airplane lives in there: every few days it goes out in the morning and comes home later that day, or a day after.
const OWN = [['c172', 'a retired schoolteacher'], ['c172', 'the flying club'], ['c172', 'two brothers and a dog'], ['pa28', 'a retired mail carrier'], ['pa28', 'a father and daughter who share the logbook'], ['pa28', 'the other flying club'], ['dhc2', 'a fishing lodge'], ['dhc2', 'a bush pilot between contracts'], ['be58', 'a flight school'], ['be58', 'a surveyor'], ['pc24', 'a flying doctor service'], ['pc24', 'a mine owner'], ['pa46', 'a vineyard owner'], ['pa46', 'a judge who flies on weekends'], ['tbm9', 'a real estate family'], ['tbm9', 'an oil trader in a hurry'], ['sr22', 'a dentist'], ['sr22', 'a photographer'], ['sr22', 'a young couple'], ['pa31', 'a fishing guide'], ['pa31', 'a crop surveyor'], ['sf50', 'a software couple'], ['sf50', 'a surgeon'], ['hdjt', 'a car dealer'], ['hdjt', 'an architect'], ['e50p', 'an owner-pilot'], ['e50p', 'a hockey agent'], ['c501', 'a cattle buyer'], ['c501', 'an airline captain with a hobby'],
  ['pc12', 'a rancher'], ['pc12', 'a vet with far-off patients'], ['p180', 'a coffee importer'], ['be20', 'an oil company'], ['b350', 'a construction family'], ['b350', 'a mining office'], ['c25b', 'a law firm'], ['c25b', 'a potato baron'], ['e55p', 'an orthodontist'], ['lj45', 'a band manager'], ['lj45', 'a medical charter'], ['dhc6', 'a lodge up north'], ['fa50', 'a hotel owner'], ['f900', 'a wine family'], ['cl35', 'a grain company'], ['cl60', 'a hockey club'], ['g280', 'a pipeline company'], ['glf4', 'a rock band past its prime'], ['glf5', 'a shipping family'], ['ga7c', 'somebody who asked us not to say'], ['gl7t', 'a family that built a grocery empire'], ['gl7t', 'a hockey team owner'], ['gl7t', 'a film producer with a long guest list'], ['c750', 'a racing driver'], ['c750', 'a man who is always late'], ['fa7x', 'a fashion house'], ['glf6', 'a software founder'], ['glf6', 'a mining company']];
const RENT = { jn4: 900, dh60: 800, c3b: 1500, fksu: 1700, S: 1500, M: 6000, c172: 700, pa28: 650, pa46: 1000, sr22: 900, pa31: 1000, dhc2: 850, be58: 950 }, PAINT = [['#e9e6da', '#2f5d8a'], ['#f2efe6', '#8a2f2f'], ['#dfe4e8', '#2f6b4a'], ['#ece7d8', '#3b3b46'], ['#1f3350', '#d9c27a'], ['#c8322b', '#f2efe6'], ['#f0c23a', '#2b2f38']];
const Cap = s => s[0].toUpperCase() + s.slice(1), roomy = (s, t) => { const T = AIRCRAFT[t]; return s.size === 'S' ? T.span < 15 && T.len < 14 : T.stand !== 'L' && T.span < 32.5 && T.len < 34.5; };
export const rentOf = t => RENT[t] || RENT[AIRCRAFT[t].stand] || RENT.S, ownerOf = (g, o) => (g.state.based || []).find(b => b.home === o.id);
const open = s => !!s && s.kind === 'ph' && s.linked && !s.shut, privHangars = g => g._stands.filter(open);
export const basedRoom = g => privHangars(g).length;
export function basedTick(g) { // every ten minutes
  const st = g.state, x = g.x, B = st.based || (st.based = []), t = st.time, hr = t % 1440 / 60; if (x.closed || x.hush) return; if (!B.length && !g._stands.some(s => s.kind === 'ph')) return;
  for (const b of B.slice()) { // those from the days when a private ramp was enough look for a hangar, and so does whoever has lost one
    if (open(b.home && st.objects[b.home])) { delete b.lost; continue; } const h = privHangars(g).find(s => !ownerOf(g, s) && !s.aircraft && roomy(s, b.type)); if (h) { b.home = h.id; delete b.lost; continue; }
    const o = b.home && st.objects[b.home]; if (o && o.kind === 'ph' && (b.lost = b.lost || t) > t - 1440) continue; B.splice(B.indexOf(b), 1); const a = b.ac && g._ac.get(b.ac); if (a) delete a.based; g.log(b.home ? 'warn' : 'info', Cap(b.who) + ' has moved the ' + AIRCRAFT[b.type].name + ' elsewhere' + (b.home ? ': the hangar is gone.' : '. Owners stay in private hangars now.')); }
  const E = privHangars(g).filter(s => !ownerOf(g, s) && !s.aircraft); if (!E.length) x.nextBase = 0;
  else if (!x.nextBase) x.nextBase = t + rr(g, 120, 420); // the first one hears of it the same day
  else if (t > x.nextBase && hr > 8 && hr < 17.5 && !g._visBad) { x.nextBase = t + rr(g, .2, .7) * 1440; const s = pick(g, E), have = new Set(B.map(b => b.type + b.who)), l = (era.owners || OWN).filter(([q, w]) => roomy(s, q) && (s.size === 'S' || era.id || AIRCRAFT[q].span > 15 || AIRCRAFT[q].len > 14) && !have.has(q + w) && g._rws.some(r => runwayFits(r, q)));
    const G7 = x.g75 || B.some(b => b.type === 'gl7t') ? [] : l.filter(q => q[0] === 'gl7t'); // the first large hangar with a long enough runway gets one
    if (l.length && st.rating > 20) { const [type, who] = pick(g, G7.length ? G7 : l), c = pick(g, PAINT), b = { id: ++x.vid, type, who, home: s.id, reg: makeReg(g, ''), c1: c[0], c2: c[1], ac: 0, back: t + 10, since: Math.floor(t), paid: 0 }; B.push(b); if (type === 'gl7t') x.g75 = 1; g.log('good', Cap(who) + ' has rented hangar ' + s.code + ' for a ' + AIRCRAFT[type].name + ', at ' + money(rentOf(type)) + ' a night.'); } }
  for (const b of B.slice()) {
    const at = b.ac && !b.came && g._ac.get(b.ac), h = b.home && st.objects[b.home]; if (at && at.phase === 'turnaround') { b.came = 1; g.emit({ type: 'incident', ok: true, text: Cap(b.who) + ' moved into hangar ' + (h ? h.code : '') + ' with a ' + AIRCRAFT[b.type].name + '.' }); }
    if (b.ac && !st.aircraft.some(a => a.id === b.ac && !a.gone)) { b.ac = 0; if (b.back < t) b.back = t + 120; } if (b.ac || t < b.back || !open(h)) continue;
    const land = t + 52; if (darkAt(land) && unlit(g, b.type) || hr > 21 || hr < 6 || g._visBad || h.aircraft || g._rws.every(r => r.snowed)) { b.back = t + (hr > 20 || hr < 6 ? 60 : 20); continue; }
    const day = Math.floor((land - 300) / 1440) * 1440, d = pick(g, DESTS.filter(d => d.km < Math.min(b.type === 'c172' || b.type === 'pa28' ? 700 : 1500, AIRCRAFT[b.type].range * .7))), out = day + 1440 * ri(g, 1, 4) + ri(g, 430, 800), T = AIRCRAFT[b.type], p = ri(g, 1, Math.min(4, T.pax));
    const ac = newAircraft(g, { type: b.type, airline: 'SPC', kind: 'visitor', c1: b.c1, c2: b.c2, reg: b.reg, flight: b.reg, callsign: b.reg, from: b.last || d.id, to: d.id, sta: land, std: out, pax: p, outPax: p, cargo: 0, outCargo: 0 }); ac.based = b.id; ac.ns = 1; ac.who = Cap(b.who) + ', at home here'; b.ac = ac.id; b.last = d.id; b.back = out + (chance(g, .6) ? ri(g, 200, 420) : ri(g, 1300, 1900)); }
}
export function basedNight(g) { for (const b of g.state.based || []) { if (!b.came) continue; const v = Math.round(rentOf(b.type) * g.state.fees.parking); b.paid += v; earn(g, 'based', v); } } // rent is due whether it is home or not

// ---- contracts, looked back on -----------------------------------------------------------------
const NOTE = { good: 'Flights on time', late: 'Late flights', gate: 'Far from the terminal', fees: 'Your fees', crowd: 'Packed terminal', fuel: 'No fuel for them', pump: 'Your fuel price', dark: 'Cancelled, no lights', divert: 'Sent elsewhere', shut: 'Airport closed' };
export const HINT = { late: 'More taxi exits, crews and free stands', gate: 'Give them a gate with a jet bridge', fees: 'Finance, Fees: above one costs goodwill', crowd: 'More terminal space or security lanes', fuel: 'Keep the tanks topped up', pump: 'Finance, Fuel: a markup of 20% or less is fine', dark: 'Light the runway', divert: 'Free stands, an ILS, a second runway', shut: 'Open again' };
export function mark(g, c, k, d) { // what moved an airline's mood: today's and yesterday's points by cause
  const day = Math.floor(g.state.time / 1440), M = c.mood && c.mood.d === day ? c.mood : (c.mood = { d: day, a: {}, b: c.mood && c.mood.d === day - 1 ? c.mood.a : {} }); M.a[k] = +((M.a[k] || 0) + d).toFixed(2);
}
export function moodOf(g, c) { const day = Math.floor(g.state.time / 1440), M = c.mood, a = M && M.d === day ? M.a : {}, b = M && M.d === day ? M.b : M && M.d === day - 1 ? M.a : {}, out = []; for (const k in NOTE) { const v = (a[k] || 0) + (b[k] || 0); if (Math.abs(v) >= .1) out.push({ k, name: NOTE[k], v: +v.toFixed(1), hint: v < 0 ? HINT[k] : null }); } return out.sort((p, q) => p.v - q.v); }
export function past(g, c, why) { const L = g.state.past || (g.state.past = []); L.unshift({ airline: c.airline, type: c.type, dest: c.dest, from: c.began || Math.floor((c.ends - 1440 * 20)), to: Math.floor(g.state.time), flown: c.flown || 0, earned: Math.round(c.earned || 0), happy: Math.round(c.happy), why }); if (L.length > 20) L.length = 20; }
export const renewFee = c => Math.round(c.fee * (1 + (c.happy - 55) / 500) / 50) * 50;
// How long: days for a new one, days for another term. Older saves had 14 to 30 days, `terms` shortens those.
export const TERM = [3, 7], AGAIN = 5, FAIR = 60;
const h100 = v => Math.max(100, Math.round(v / 100) * 100), worth = (c, d) => c.fee * c.perDay * d;
export const bonusFull = c => h100(worth(c, Math.min(TERM[1], c.term || c.daysLeft || AGAIN)) * .15), bonusOf = c => c.happy >= FAIR ? bonusFull(c) : h100(bonusFull(c) / 2);
export const penaltyOf = c => h100(Math.max(c.fee * 2, worth(c, Math.min(TERM[1], c.daysLeft || 0)) * .25));
export function terms(g) { const st = g.state; for (const c of st.contracts) if (!c.term) { const left = (c.ends - st.time) / 1440; if (left > TERM[1]) { c.daysLeft = TERM[0] + c.id % (TERM[1] - TERM[0] + 1); c.ends = st.time + c.daysLeft * 1440; } c.term = Math.max(TERM[0], Math.ceil(c.daysLeft)); } for (const o of st.offers) if (o.daysLeft > TERM[1]) o.daysLeft = TERM[0] + o.id % (TERM[1] - TERM[0] + 1); }
