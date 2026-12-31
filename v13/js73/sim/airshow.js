// The airshow, on the hidden day after the last day of summer. The airlines pause. Every special that has ever called here comes back, the plain ones first and
// the grandest last: they land one at a time and line up on the taxiway, nose to tail, short of the runway. When all are in, the fighters come over in formation
// with their smoke on. The visitors stay on show for the afternoon. Then the line leaves in the order it came in.
import { AIRCRAFT, SPECIAL_OPERATORS, MILITARY, DESTS, N, G } from '../config.js';
import { regionOf } from '../regions.js';
import { isShowDay, isShowEve } from './calendar.js';
import { LEN, effLen } from './util.js';
import { rwPoint, rwAng } from './geom.js';
import { earn, addRating } from './economy.js';
import { news } from './news.js';
import { fairWeather } from './weather.js';
import { newAircraft, flyIn } from './flights.js';
import { runwayFits, showWays } from './aircraft.js';
import { graphOf } from './graph.js';

const STARS = [ // in the order they land: type, registration, flight number
  ['dc3', 'C-FDCT', 'HTG3'], ['lanc', 'C-GLNC', 'BMR10'], ['cl41', '271', 'TANKER71'], ['c295', '295507', 'RESCUE7'], ['c130', '130608', 'HERKY8'], ['b377', 'N377CC', 'CLP377'], ['l1049', 'N1049T', 'TTS49'], ['comet', 'G-CMET', 'JET106'], ['b703', 'N707SX', 'STR707'], ['sr71', '61-7972', 'HABU72'], ['cv88', 'N880SL', 'SKY880'], ['cv99', 'N990CC', 'COR990'], ['sgt', 'F-GPPY', 'OUT5'], ['c17', '177702', 'MOOSE2'], ['conc', 'G-BMTS', 'MCH2'], ['a225', 'UR-MRIA', 'DRM225']];
const NOON = 12, HOME = 16.5;                                               // the fighters come over around noon at the earliest, and nobody goes home before half past four
const GAP = 34, MOST = 10;                                                  // minutes between two arrivals; how many at most
export const hushed = g => !!g.x.hush;
const parked = a => a.phase === 'turnaround' || a.phase === 'stored', air = a => a.phase === 'inbound' || a.phase === 'hold' || a.phase === 'approach' || a.phase === 'flare' || a.phase === 'goaround' || a.phase === 'rollout';
const crew = g => g.state.aircraft.filter(a => a.show && !a.gone);

// Who comes: every special in the logbook that this runway can take. The old DC-3 comes to every airshow, invited or not.
export function lineUp(g) {
  const rw = g._rws.filter(r => !r.closed && !r.snowed).sort((a, b) => effLen(b) - effLen(a) || a.id - b.id)[0]; if (!rw) return { rw: null, L: [] }; let L = STARS.filter(([t]) => (g.state.spotted[t] || t === 'dc3') && runwayFits(rw, t)), room = rw.len * .8; const out = [];
  for (const q of L.slice().reverse()) { const n = LEN(q[0]) + 1.3; if (out.length < MOST && room - n > 0) { out.push(q); room -= n; } } return { rw, L: out.reverse() }; // where the taxiway is too short the grandest ones have the first call
}
// The fair: tents, stalls and tables on taxiways nobody needs today, in rows where there is room for a row.
const FAIR = ['tents', 'stalls', 'garden', 'marquee', 'stalls', 'tents', 'garden'], TENTS = 16;
function pitch(g, W, rw) {
  const st = g.state, D = st.ground, ways = rw && W.L.length ? showWays(g, rw, W.big) : null; W.T = []; if (!ways) return; const links = graphOf(g).links, near = (t, r, ok) => { const x = t % N, y = (t / N) | 0; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < N && Y < N && ok(Y * N + X)) return true; } return false; };
  const free = t => D[t] === G.TAXI && !near(t, 1, q => ways.has(q) || g._q.has(q) && g._q.get(q).length > 0) && !near(t, 2, q => D[q] === G.RUNWAY), runs = [], seen = [new Set(), new Set()];
  for (let t = 0; t < N * N; t++) if (free(t)) for (const [k, s, m] of [[0, 1, 0b00010001], [1, N, 0b01000100]]) { if (seen[k].has(t)) continue; const L = []; for (let q = t; q < N * N && free(q) && (k || ((q / N) | 0) === ((t / N) | 0)); q += s) { seen[k].add(q); if (!(links[q] & ~m)) L.push(q); } if (L.length) runs.push([k, L]); }
  runs.sort((a, b) => b[1].length - a[1].length || a[1][0] - b[1][0]); const used = new Set(); for (const [k, L] of runs) for (let i = 0; i < L.length && W.T.length < TENTS; i++) if (!used.has(L[i]) && i % 5 < 4) { used.add(L[i]); W.T.push([L[i], FAIR[W.T.length % FAIR.length], k]); }
}
export function showMinute(g) {
  const st = g.state, x = g.x, t = st.time, day = Math.floor(t / 1440), hr = t % 1440 / 60;
  if (isShowEve(t) && hr >= 17 && x.showTold !== day) { x.showTold = day; if (g._rws.length) { const text = 'Word is going round: tomorrow ' + st.name + ' has its airshow. The airlines pause for the day.'; g.log('good', text); g.emit({ type: 'special', kind: 'airshow', text }); } }
  let W = x.show; if (isShowDay(t) && (!W || W.day !== day)) { W = x.show = { day, st: 'wait', n: 0, seen: 0 }; fairWeather(g, day * 1440 + 1400); }
  if (W && W.st === 'done') W.go = 1; // whoever still stands in the line may go
  if (W && W.T) W.T = W.T.filter(([q]) => !(g._q.get(q) || []).length); // somebody has to come through after all
  if (!W || W.st === 'done') return; if (!isShowDay(t) || hr >= 21.5) { finish(g, W); return; } if (x.closed || !g._rws.length) { W.st = 'done'; W.go = 1; delete W.T; st.jets = []; x.hush = null; for (const a of crew(g)) if (a.phase === 'inbound' || a.phase === 'hold') a.gone = true; return; } // called off
  if (!x.hush && hr >= 5 && W.st === 'wait') { x.hush = { from: t }; g.log('info', 'Airshow today. The airlines pause until the last of the show has left.'); }
  if (W.st === 'wait') {
    const busy = st.aircraft.some(a => !parked(a) && !a.inH); if (hr < 7.6 || busy && hr < 11.5) return; const { rw, L } = lineUp(g); W.rw = rw ? rw.id : 0; W.L = L.map((q, i) => [...q, Math.round(t + 4 + i * GAP)]); W.n = L.length; W.big = L.length ? L[L.length - 1][0] : ''; W.solo = STARS.filter(q => (st.spotted[q[0]] || q[0] === 'dc3') && !L.includes(q)).map(q => q[0]); W.st = 'in'; W.last = t + 8 + L.length * GAP; pitch(g, W, rw);
    const text = 'The airshow has begun. ' + (L.length > 1 ? L.length + ' rare airplanes are on their way in, one after the other.' : 'The old DC-3 is on its way in.'); g.log('good', text); news(g, 'airshow', { n: String(Math.max(1, L.length)) });
    g.emit({ type: 'special', kind: 'airshow', text });
  }
  if (W.st === 'in') {
    while (W.L.length && t >= W.L[0][3]) { const [type, reg, flight] = W.L.shift(), O = SPECIAL_OPERATORS[type] || MILITARY[type], T = AIRCRAFT[type], ac = newAircraft(g, { type, airline: 'SPC', kind: 'special', c1: O.c1, c2: O.c2, reg, flight, callsign: (O.call || flight.replace(/\d+$/, '')) + ' ' + flight.replace(/^\D+/, ''), from: DESTS[(W.n * 3 + W.L.length) % DESTS.length].id, to: DESTS[(W.n * 3 + W.L.length) % DESTS.length].id, sta: t + flyIn(g, type) + 2, std: t + 900, pax: Math.min(T.pax, 12), outPax: Math.min(T.pax, 12) }); ac.show = 1; ac.std0 = ac.std; }
    const C = crew(g), late = t > W.last + (W.n > 2 ? 240 : 150); if (late) for (const a of C) if (a.phase === 'inbound' || a.phase === 'hold') { a.gone = true; W.solo.push(a.type); g.log('info', a.flight + ' has no room to stop here and flies over instead.'); }
    if (hr >= NOON && !W.L.length && !C.some(a => air(a) && !a.gone) && (late || C.every(a => a.speed < .05))) { W.st = 'pass'; W.t0 = g.x.sim + 4; W.seen = C.filter(a => !a.gone).length; W.P = passes(g, W); g.log('good', 'All in. Eyes up: the fighters are coming over.'); g.emit({ type: 'special', kind: 'airshow', text: 'Eyes up: the fighters are coming over with their smoke on.' }); }
  }
  if (W.st === 'day' && hr >= HOME) { W.st = 'out'; W.go = 1; const text = 'The show is over for today. The visitors start up and head home, first in, first out.'; g.log('good', text); g.emit({ type: 'special', kind: 'airshow', text }); }
  if (W.st === 'out' && !crew(g).length) finish(g, W);
}
function finish(g, W) {
  const st = g.state, x = g.x, C = crew(g); W.st = 'done'; W.go = 1; delete W.T; st.jets = []; x.hush = null; const crowd = Math.round((1400 + W.seen * 850) * (1 + st.level * .35) / 50) * 50; if (W.seen || W.flown) { earn(g, 'grants', crowd * 12, undefined, undefined, 'Airshow tickets'); addRating(g, Math.min(4, 1 + W.seen * .35)); g.emit({ type: 'incident', ok: true, text: 'The airshow is over: ' + crowd.toLocaleString('en-US') + ' people came, and the gate took $' + (crowd * 12).toLocaleString('en-US') + '.' }); g.log('good', 'The airshow is over. ' + crowd.toLocaleString('en-US') + ' people came.'); }
  for (const a of C) if (a.phase === 'inbound' || a.phase === 'hold') a.gone = true; let i = 0; for (const a of st.aircraft) if (a.phase === 'turnaround' && !a.show && a.std < st.time + 5) { a.std = st.time + 5 + i++ * 7; if (a.std0) a.std0 = a.std; a.etd = Math.round(a.std); a.arrLate = 0; } // nobody is late because of the show
}

// ---- the flypast -------------------------------------------------------------------------------
const RED = [214, 52, 44], WHITE = [246, 247, 249], BLUE = [58, 96, 190], VIC = [[0, 0], [-1.15, -1.05], [-1.15, 1.05], [-2.3, -2.1], [-2.3, 2.1]], NINE = [[0, 0], [-1, -.85], [-1, .85], [-2, 0], [-2, -1.7], [-2, 1.7], [-3, -.85], [-3, .85], [-4, 0]], FAR = 74;
function passes(g, W) {
  const rw = g.state.objects[W.rw] || g._rws[0], [cx, cy] = rwPoint(rw, rw.len / 2), h = rwAng(rw, 0), us = regionOf(g.state.region).country === 'US', A = us ? 'f16' : 'cf18'; const P = []; for (const t of (W.solo || []).slice(0, 5)) P.push({ type: t, form: [[0, 0]], h: h + (P.length & 1 ? Math.PI : 0), v: AIRCRAFT[t].engines === 'jet' ? 9.5 : 7.5, z: 1.7, sm: [0] }); // whoever cannot stop here comes by low and slow
  P.push({ type: A, form: VIC, h, v: 13, z: 4.6, sm: us ? [WHITE, RED, BLUE, RED, BLUE] : [WHITE, RED, RED, WHITE, WHITE] }); P.push(us ? { type: 'f35a', form: [[0, 0], [-1.2, -1.1], [-1.2, 1.1], [-2.4, 0]], h: h + Math.PI / 2, v: 14, z: 5.2, sm: [WHITE, WHITE, WHITE, WHITE] } : { type: 'ct14', form: NINE, h: h + Math.PI / 2, v: 10.5, z: 4.4, sm: [RED, WHITE, WHITE, RED, WHITE, WHITE, WHITE, WHITE, RED] });
  P.push({ type: A, form: VIC, h: h + Math.PI * 1.25, v: 15.5, z: 3.4, sm: us ? [RED, WHITE, WHITE, BLUE, BLUE] : [RED, WHITE, WHITE, RED, RED] }); let t = 0; for (const p of P) { p.x = cx; p.y = cy; p.at = t; t += 2 * FAR / p.v + 4.5; } return P;
}
// Once a step while the fighters fly. st.jets is for the eye and the ear only: nobody on the ground or in the tower takes any notice of them.
export function stepShow(g) {
  const W = g.x.show; if (!W || W.st !== 'pass') return; const st = g.state, now = g.x.sim - W.t0, P = W.P, p = P[P.length - 1]; let J = [], id = 0;
  for (const q of P) { const s = -FAR + (now - q.at) * q.v; if (s < -FAR || s > FAR + 30) { id += q.form.length; continue; } const c = Math.cos(q.h), n = Math.sin(q.h), M = MILITARY[q.type] || SPECIAL_OPERATORS[q.type]; for (let i = 0; i < q.form.length; i++) { const [f, r] = q.form[i], a = s + f, wob = Math.sin(g.x.sim * 1.3 + i * 2.1) * .05; J.push({ id: 900001 + id++, jet: 1, type: q.type, phase: 'climb', x: q.x + c * a - n * (r + wob), y: q.y + n * a + c * (r + wob), z: q.z + Math.cos(g.x.sim * 1.1 + i) * .05 + (i ? -.12 * Math.abs(r) : 0), hdg: Math.atan2(n, c), pitch: 0, bank: 0, speed: q.v, gear: 0, props: 1, visible: true, c1: M.c1, c2: M.c2, lights: { beacon: false, nav: true, strobe: true, landing: false }, sm: q.sm[i], run: +Math.max(0, Math.min(a + 40, 60)).toFixed(2) }); } }
  st.jets = J; if (now > p.at + (2 * FAR + 30) / p.v) { st.jets = []; W.flown = 1; W.st = 'day'; delete W.P; g.log('good', 'What a sight. The visitors stay on show until late in the afternoon.'); }
}
