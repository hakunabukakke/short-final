// The flight school: four little trainers that live on its own ramp. By day, in good weather, one goes out every now and then: some for the circuit, touching
// down and going again a few times, the others for a lesson out of sight or a longer trip, home the same day. They count as movements, not as flights.
// state.school: [{ id, sch, k, type, reg, c1, c2, ac, back, n, sum }], k being the spot it calls its own. ac.sch: the airplane's id there. ac.cir: how many
// landings are left on this circuit flight, the last one to a stop. ac.cw: where it is in the circuit.
import { DESTS } from '../config.js';
import { rr, ri, pick, chance, clamp, angDiff } from './util.js';
import { earn } from './economy.js';
import { newAircraft, makeReg, darkAt, flyIn } from './flights.js';
import { rwAng, rwPoint } from './geom.js';
export const FLEET = ['c172', 'pa28', 'c172', 'pa28'], FEE = { circuit: 15, lesson: 40, trip: 60 }, RENT = 2800;
const COL = [['#f3c53a', '#24508c'], ['#f4f1e6', '#c8322b'], ['#e88a1e', '#f4f1e6'], ['#f4f1e6', '#2f6b4a']], WHO = { circuit: ['a student on the circuit', 'a student and a patient instructor', 'somebody on a first solo'], lesson: ['a lesson over the practice area', 'steep turns and forced approaches', 'an instructor with a new student'], trip: ['a student on a cross-country', 'a long trip for the logbook', 'a student with three maps and a sandwich'] };
const Cap = s => s[0].toUpperCase() + s.slice(1);
export const planeOfSchool = (g, id) => (g.state.school || []).find(p => p.id === id);
export const homeAtSchool = (g, ac) => { const p = planeOfSchool(g, ac.sch); return p ? g._stands.find(s => s.par === p.sch && s.k === p.k && s.linked && !s.shut) || null : null; };
const shutDown = (g, o) => o.shut || g.x.closed || g.x.hush || (g.x.orders || []).some(q => q.ids.includes(o.id));
export function schoolTick(g) { // every ten minutes
  const st = g.state, S = g._byKind.school || [], t = st.time, hr = t % 1440 / 60; if (!S.length && !(st.school || []).length) return; const P = st.school || (st.school = []);
  for (const p of P.slice()) if (!st.objects[p.sch]) { P.splice(P.indexOf(p), 1); const a = p.ac && g._ac.get(p.ac); if (a) { delete a.sch; a.cir = 0; } }
  for (const o of S) { const c = COL[S.indexOf(o) % COL.length]; FLEET.forEach((type, k) => { if (!P.some(p => p.sch === o.id && p.k === k)) P.push({ id: ++g.x.vid, sch: o.id, k, type, reg: makeReg(g, ''), c1: c[0], c2: c[1], ac: 0, back: t + 5 + k * 35, n: 0, sum: 0 }); }); }
  for (const p of P) {
    const o = st.objects[p.sch], s = g._stands.find(s => s.par === p.sch && s.k === p.k); if (p.ac && !st.aircraft.some(a => a.id === p.ac && !a.gone)) { p.ac = 0; if (p.back < t) p.back = t + 90; }
    if (p.ac || t < p.back || !s || !s.linked || s.aircraft || shutDown(g, o) || o.ok === false && !p.n) continue; const land = t + flyIn(g, p.type) + 4;
    if (darkAt(land) || hr > 20 || hr < 6 || g._visBad || g._rws.every(r => r.snowed)) { p.back = t + (hr > 19 || hr < 6 ? 60 : 20); continue; }
    const d = p.to || pick(g, DESTS.filter(d => d.km < 500).length ? DESTS.filter(d => d.km < 500) : DESTS).id, who = p.who || 'A ferry pilot, bringing it to the school'; delete p.to; delete p.who;
    const ac = newAircraft(g, { type: p.type, airline: 'SPC', kind: 'visitor', c1: p.c1, c2: p.c2, reg: p.reg, flight: p.reg, callsign: p.reg, from: d, to: d, sta: land, std: land + 60, pax: 1, outPax: 1, cargo: 0, outCargo: 0 }); ac.sch = p.id; ac.ns = 1; ac.who = who; p.ac = ac.id; break; // the others ten minutes later
  }
}
// On its spot again: when does the next one go? Bigger airports have less room for this, so there it is less often.
export function schoolParked(g, ac) {
  const st = g.state, t = st.time, day = Math.floor(t / 1440) * 1440, f = [1, 1, 1.4, 2.2, 3.2][st.level] || 1; ac.cir = 0; delete ac.cw; delete ac.plan; ac.arrLate = 0; ac.delay = 0; let go = t + rr(g, 35, 150) * f; const h = (go - day) / 60;
  if (h < 7.5) go = day + ri(g, 460, 640); else if (h > 18.5 || darkAt(go + 110)) go = day + 1440 + ri(g, 460, 640) * (f > 2 ? 1.2 : 1); ac.std = Math.round(go); ac.etd = ac.std; delete ac.who;
}
// Ready to go: is it a day for it, and what will it be? false: not now.
export function schoolGo(g, ac) {
  const st = g.state, t = st.time, w = st.weather, hr = t % 1440 / 60, p = planeOfSchool(g, ac.sch); if (!p) return true; const o = st.objects[p.sch]; if (o && shutDown(g, o) && !g.x.closed && !(g.x.orders || []).length) { ac.hold = 'The school is closed'; return false; }
  if (o && o.ok === false && !g.x.closed && !(g.x.orders || []).length) { ac.hold = 'No students: the school needs a road'; return false; }
  if (ac.plan) return true; const off = m => { ac.std = Math.round(t + m); ac.etd = ac.std; };
  if (darkAt(t + 80) || hr < 6.5 || hr > 19.5) { off((Math.floor(t / 1440) + 1) * 1440 + ri(g, 460, 640) - t); if (hr < 6.5) ac.std -= 1440; ac.etd = ac.std; return false; }
  if (g._visBad || w.gust > 27 || w.windKt > 21 || w.kind === 'storm' || w.kind === 'snow') { ac.hold = 'The lesson waits for better weather'; off(ri(g, 25, 50)); return false; }
  const busy = st.aircraft.filter(a => a !== ac && !a.gone && a.phase !== 'turnaround' && a.phase !== 'stored' && a.phase !== 'climb' && !(a.phase === 'inbound' && a.readyT > g.x.sim + 40)).length, inC = st.aircraft.filter(a => a.cir > 0 && a !== ac).length;
  ac.plan = inC < 2 && busy < 3 + g._rws.length * 2 && !darkAt(t + 260) && chance(g, .55) ? 'circuit' : hr < 14 && !darkAt(t + 520) && chance(g, .3) ? 'trip' : 'lesson'; ac.cir = ac.plan === 'circuit' ? ri(g, 3, 5) : 0; ac.who = Cap(pick(g, WHO[ac.plan])); return true;
}
export function schoolNight(g) { const n = (g._byKind.school || []).filter(o => o.ok !== false && g._stands.some(s => s.par === o.id && s.linked)).length; if (n) earn(g, 'school', Math.round(n * RENT * g.state.fees.parking)); } // what it really pays: rent, like the owners in their hangars. A landing is a few dollars.
export function schoolOff(g, ac) { // in the air
  const st = g.state, p = planeOfSchool(g, ac.sch), t = st.time; st.stats.today.movements++; if (!p) return; const kind = ac.plan || 'lesson', v = Math.round(FEE[kind] * st.fees.landing); p.n++; p.sum += v; earn(g, 'school', v, ac.x, ac.y, kind === 'trip' ? 'Cross-country' : 'Flying lesson'); if (ac.cir > 0) return;
  p.back = t + (kind === 'trip' ? ri(g, 200, 330) : ri(g, 60, 130)); p.who = kind === 'trip' ? 'A student, back from a cross-country' : 'A student and an instructor, back from a lesson'; p.to = ac.to;
}
// ---- the circuit -------------------------------------------------------------------------------
// Straight out, across, and back past the runway where everybody can see it. Beyond the edge of the map it joins those who wait to land, and comes in like anybody else.
export function startCircuit(g, ac, rw) {
  const h = rwAng(rw, ac.act), s = Math.sin(h), c = Math.cos(h), [x, y] = rwPoint(rw, ac.act ? 0 : rw.len); let L = 0; // a left-hand circuit, or the other way when another runway or the edge of the field is on that side
  for (const r of g._rws) if (r !== rw) { const p = rwPoint(r, r.len / 2), q = -(p[0] - x) * s + (p[1] - y) * c; if (Math.abs(angDiff(rwAng(r), rwAng(rw))) < .3) L += q < 0 ? 1 : -1; } const m = -(48 - x) * s + (48 - y) * c; if (Math.abs(m) > 14) L += m > 0 ? .5 : -.5;
  ac.phase = 'goaround'; ac.runway = 0; ac.cw = { l: 1, h: +h.toFixed(4), x: +x.toFixed(2), y: +y.toFixed(2), d: L > 0 ? 1 : -1, m: +(rw.len * .55).toFixed(1) }; ac.hd = h; ac.hold = null;
}
// More airliners on their way in than there are runways for a circuit to slip in between.
const crowded = (g, ac) => { let n = 0; for (const a of g.state.aircraft) if (a !== ac && !a.gone && !a.sch && (a.phase === 'hold' && a.why !== 'stand' && a.why !== 'wx' || a.phase === 'inbound' && a.readyT < g.x.sim + 7 || a.phase === 'approach' && a.u < -26)) n++; return n > g._rws.length; };
export function stepCircuit(g, ac, dt, vc, turnTo) {
  const w = ac.cw, c = Math.cos(w.h), s = Math.sin(w.h), dx = ac.x - w.x, dy = ac.y - w.y, along = dx * c + dy * s, across = (-dx * s + dy * c) * w.d; if (w.l === 1 && along > 5 && ac.z > 1.8) w.l = 2; else if (w.l === 2 && across > 8.5) w.l = 3;
  if (w.l === 3 && !w.o && (w.n || 0) < 3 && along < w.m && along > w.m - 4 && ac.z > 3.4) { w.m -= 8; if (crowded(g, ac)) { w.o = Math.PI * 2; w.n = (w.n || 0) + 1; } } // abeam, and others are about to land: once round, away from the runway
  if (w.o > 0) { const q = .8 * dt; w.o -= q; ac.speed += clamp(vc - ac.speed, -.8 * dt, .8 * dt); ac.bank += clamp(-w.d * .5 - ac.bank, -.9 * dt, .9 * dt); ac.hdg = turnTo(ac.hdg, ac.hdg - w.d * q, q); ac.x += Math.cos(ac.hdg) * ac.speed * dt; ac.y += Math.sin(ac.hdg) * ac.speed * dt; ac.hd = ac.hdg; ac.cl = 0; ac.pitch += clamp(-ac.pitch, -.15 * dt, .15 * dt); ac.hold = 'Orbiting on the downwind'; if (w.o <= 0) { w.o = 0; ac.hold = null; if (crowded(g, ac) && w.n < 3) { w.o = Math.PI * 2; w.n++; } } return; }
  const to = w.h + w.d * [0, 0, Math.PI / 2, Math.PI][w.l], d = angDiff(ac.hdg, to), k = clamp(d * 1.6, -1, 1); ac.speed += clamp(vc - ac.speed, -.8 * dt, .8 * dt); ac.bank = ac.bank + clamp(k * .42 - ac.bank, -.7 * dt, .7 * dt); ac.hdg = turnTo(ac.hdg, to, Math.abs(ac.bank) * 1.25 * dt);
  const up = clamp((4.6 - ac.z) * .5, 0, 1); ac.cl = clamp(.15 * up, ac.cl - .12 * dt, ac.cl + .12 * dt); ac.x += Math.cos(ac.hdg) * ac.speed * dt; ac.y += Math.sin(ac.hdg) * ac.speed * dt; ac.z += ac.speed * ac.cl * dt; ac.pitch += clamp(.1 * up - ac.pitch, -.15 * dt, .15 * dt); ac.hd = ac.hdg;
}
// Down on a circuit flight with landings to go: may it open up and go again?
export function goesAgain(g, ac, rw, roll, behind) { // behind: seconds until the next one is over the runway
  if (!(ac.cir > 1) || !rw || rw.user !== ac.id || behind < 5 || ac.emerg || rw.len - 5.2 - roll < 5 || darkAt(g.state.time + 100) || g.x.closed || g._visBad) return false; const p = planeOfSchool(g, ac.sch), o = p && g.state.objects[p.sch]; if (!o || shutDown(g, o)) return false;
  return g.state.aircraft.filter(a => a !== ac && !a.gone && !a.sch && (a.phase === 'hold' || a.phase === 'taxi_out' && a.stuck > 6)).length < 2; // when others queue it makes room
}
