// Closing one thing while the rest stays open, the owners of private aircraft who live here, and the history of the contracts.
import { AIRCRAFT, AIRLINES, DESTS, G, N } from '../config.js';
import { graphOf } from './graph.js';
import { D8 } from './geom.js';
import { rr, ri, pick, money } from './util.js';
import { kept, byLounge, unclear, runwayFits, standFits } from './aircraft.js';
import { touches, refresh } from './build.js';
import { earn } from './economy.js';
import { newAircraft, makeReg, darkAt, unlit } from './flights.js';

// ---- a notice to pilots ------------------------------------------------------------------------
// runway.closed: nobody new lands or leaves there, whoever is cleared to it already still does. stand.shut: nobody new is sent there.
// state.shutT: taxiway tiles nobody is routed over, unless there is no other way at all, so that nobody can be locked in.
const nameOf = o => o.type === 'runway' ? 'Runway ' + o.names.join('/') : (o.kind === 'ga' ? 'Private ramp ' : o.kind === 'base' ? 'Hangar ' : 'Stand ') + o.code;
export function setRamp(g, id, open) { // a ramp beside the company lounge: only for the airline's own, or for visitors too
  const o = g.state.objects[id]; if (!o || !byLounge(g, o)) return { ok: false, reason: 'No company lounge near this ramp' }; if (open) o.pub = 1; else delete o.pub; return { ok: true };
}
export function setShut(g, id, on) {
  const st = g.state, o = st.objects[id]; if (!o || o.type !== 'runway' && !o.size) return { ok: false, reason: 'That cannot be closed' }; const rw = o.type === 'runway', was = !!(rw ? o.closed : o.shut); if (was === !!on) return { ok: true, on: was };
  if (rw && on && !g._rws.some(r => r !== o && !r.closed)) return { ok: false, reason: 'This is the only open runway. To close everything: Offices, Construction, Close airport' };
  if (rw) { if (on) o.closed = 1; else delete o.closed; } else if (on) o.shut = 1; else delete o.shut;
  if (on) { const R = { rws: rw ? [o.id] : [], stands: [], tiles: [] }; if (rw) for (const a of st.aircraft) if (a.phase === 'pushback' && a.stage === 0 && touches(R, a)) unclear(g, a); }
  g._bays = new Map(); g.log('info', nameOf(o) + (on ? ' is closed. ' + (rw ? 'Whoever is cleared to it already still uses it.' : 'Whoever is on it leaves as usual.') : ' is open again.')); return { ok: true, on: !!on, name: nameOf(o) };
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
  const st = g.state, out = []; for (const r of g._rws) if (r.closed) out.push({ id: r.id, name: nameOf(r), x: r.x + r.w / 2, y: r.y + r.h / 2 }); for (const s of g._stands) if (s.shut) out.push({ id: s.id, name: nameOf(s), x: s.x + s.w / 2, y: s.y + s.h / 2 });
  if (st.shutT) { const left = new Set(st.shutT); while (left.size) { const t = left.values().next().value, l = stretch(g, t).filter(i => left.has(i)); if (!l.includes(t)) l.push(t); for (const i of l) left.delete(i); const m = l[l.length >> 1]; out.push({ t, name: 'Taxiway, ' + l.length + (l.length === 1 ? ' tile' : ' tiles'), x: m % N + .5, y: Math.floor(m / N) + .5 }); } } return out;
}
export function openAll(g) { const st = g.state; for (const r of g._rws) delete r.closed; for (const s of g._stands) delete s.shut; st.shutT = undefined; g._bays = new Map(); refresh(g); return { ok: true }; }

// ---- owners who live here ----------------------------------------------------------------------
// With a private terminal, owners rent a private ramp by the month: they are there overnight, fly out in the morning and come home in the evening.
const OWN = [['pc12', 'a rancher'], ['be20', 'an oil company'], ['b350', 'a construction family'], ['c25b', 'a law firm'], ['e50p', 'an owner-pilot'], ['hdjt', 'a car dealer'], ['sf50', 'a software couple'], ['c501', 'a dentist'], ['e55p', 'an orthodontist'], ['fa50', 'a hotel owner'], ['glf6', 'a mining company']];
const RENT = { S: 1400, M: 5200 }, PAINT = [['#e9e6da', '#2f5d8a'], ['#f2efe6', '#8a2f2f'], ['#dfe4e8', '#2f6b4a'], ['#ece7d8', '#3b3b46'], ['#1f3350', '#d9c27a']];
export const rentOf = t => RENT[AIRCRAFT[t].stand] || RENT.S;
export function basedRoom(g) { const r = g._stands.filter(s => s.kind === 'ga' && s.linked && !s.shut && !kept(g, s)).length, f = (g._byKind.fbo || []).filter(o => o.ok !== false).length; return f ? Math.max(0, Math.min(f * 4, r - 1)) : 0; } // one ramp stays free for whoever drops in
export function basedTick(g) { // every ten minutes
  const st = g.state, x = g.x, B = st.based || (st.based = []), t = st.time, hr = t % 1440 / 60; if (g.x.closed) return;
  if (x.nextBase === undefined) x.nextBase = t + rr(g, .4, 1.2) * 1440;
  if (t > x.nextBase && hr > 9 && hr < 17) { x.nextBase = t + rr(g, .8, 2.2) * 1440; const have = new Set(B.map(b => b.type)), l = OWN.filter(([q]) => !have.has(q) && g._rws.some(r => runwayFits(r, q)) && (AIRCRAFT[q].stand === 'S' || st.level >= 2) && g._stands.some(s => s.kind === 'ga' && s.linked && standFits(g, s, { type: q, kind: 'visitor' })));
    if (l.length && B.length < basedRoom(g) && st.rating > 35 && !g._visBad) { const [type, who] = pick(g, l), c = pick(g, PAINT), b = { id: ++x.vid, type, who, reg: makeReg(g, ''), c1: c[0], c2: c[1], ac: 0, back: t + 20, since: Math.floor(t), paid: 0 }; B.push(b); g.log('good', who[0].toUpperCase() + who.slice(1) + ' wants to keep a ' + AIRCRAFT[type].name + ' here, for ' + money(rentOf(type)) + ' a night.'); } }
  while (B.length > basedRoom(g)) { const b = B.pop(); g.log('warn', b.who[0].toUpperCase() + b.who.slice(1) + ' has moved the ' + AIRCRAFT[b.type].name + ' elsewhere: no ramp for it.'); }
  for (const b of B.slice()) { const at = b.ac && !b.came && g._ac.get(b.ac); if (at && at.phase === 'turnaround') { b.came = 1; g.emit({ type: 'incident', ok: true, text: b.who[0].toUpperCase() + b.who.slice(1) + ' now keeps a ' + AIRCRAFT[b.type].name + ' here, ' + money(rentOf(b.type)) + ' a night.' }); } if (!b.came && t > b.since + 2880) { B.splice(B.indexOf(b), 1); g.log('info', b.who[0].toUpperCase() + b.who.slice(1) + ' could not get to a private ramp in two days and went elsewhere.'); continue; } if (b.ac && !st.aircraft.some(a => a.id === b.ac && !a.gone)) { b.ac = 0; if (b.back < t) b.back = t + 120; } if (b.ac || t < b.back) continue; const land = t + 52; if (darkAt(land) && unlit(g, b.type) || g._visBad) { b.back = t + (hr > 20 || hr < 6 ? 60 : 20); continue; }
    if (!g._stands.some(s => s.kind === 'ga' && s.linked && !s.aircraft && standFits(g, s, { type: b.type, kind: 'visitor', based: 1 }))) { b.back = t + 40; continue; }
    const day = Math.floor((land - 300) / 1440) * 1440, d = pick(g, DESTS.filter(d => d.km < Math.min(1500, AIRCRAFT[b.type].range * .7))), out = day + 1440 + ri(g, 400, 640), T = AIRCRAFT[b.type], p = ri(g, 1, Math.min(4, T.pax));
    const ac = newAircraft(g, { type: b.type, airline: 'SPC', kind: 'visitor', c1: b.c1, c2: b.c2, reg: b.reg, flight: b.reg, callsign: b.reg, from: b.last || d.id, to: d.id, sta: land, std: out, pax: p, outPax: p, cargo: 0, outCargo: 0 }); ac.based = b.id; ac.ns = 1; ac.who = b.who[0].toUpperCase() + b.who.slice(1) + ', based here'; b.ac = ac.id; b.last = d.id; b.back = out + ri(g, 240, 520); }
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
export const renewFee = c => Math.round(c.fee * (1 + (c.happy - 55) / 500) / 50) * 50, SOON = 5;
export function renew(g, id) {
  const c = g.state.contracts.find(c => c.id === id); if (!c) return { ok: false, reason: 'That contract has ended' }; if (c.daysLeft > SOON) return { ok: false, reason: 'They talk about it in the last ' + SOON + ' days' }; if (c.happy < 45) return { ok: false, reason: AIRLINES[c.airline].name + ' is not happy enough to sign again' };
  c.fee = renewFee(c); c.ends += 20 * 1440; c.daysLeft = Math.max(0, Math.ceil((c.ends - g.state.time) / 1440)); c.renewed = (c.renewed || 0) + 1; g.log('good', AIRLINES[c.airline].name + ' renewed for 20 days at ' + money(c.fee) + ' a turn.'); return { ok: true, fee: c.fee };
}
