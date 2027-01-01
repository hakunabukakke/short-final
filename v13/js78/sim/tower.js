// The tower's plan. Several times a second it looks at everybody who wants a runway and lays out one landing order for the whole field: who lands
// where, behind whom, and at what moment. Everything else follows from it: whoever is early flies a little slower while still far out, or a longer
// downwind; only when even that is not enough does somebody hold. Departures take the gaps, or a runway of their own when it is busy.
// Who may actually enter a runway or a taxiway is still decided in aircraft.js; the plan never puts two on one runway, it only sets the times.
import { askPace } from './local.js';
import { AIRCRAFT } from '../config.js';
import { effLen } from './util.js';
import { centreOf, rwPoint } from './geom.js';
import { runwayFits, freeAt, freeStands, roleOf, windLoss, lean } from './aircraft.js';
import { blocked } from './incident.js';
import { leadTime, vApp, toHold, expects, frame, kmOf, spotNow } from './arrive.js';
import { roomToWait } from './wait.js';
import { landingMinima } from './weather.js';
import { besides } from './cross.js';

const FINAL = 46 - 3.2, BASE = 5;                                         // tiles of final; seconds from the turn to final when it comes straight from the fix
const STRETCH = 26, EARLY = 9, SLOWER = 7;                                              // seconds a longer downwind can take up; how long before the turn it is told to hold instead
const occOf = (g, t) => (g.x.occ && g.x.occ[AIRCRAFT[t].stand]) || 6;        // how long a landing keeps the runway, learned from this field
export function learnOcc(g, type, s) { const o = g.x.occ || (g.x.occ = {}), k = AIRCRAFT[type].stand; o[k] = +((o[k] || s) * .85 + s * .15).toFixed(2); }
// Little ones fly by eye: they stretch the downwind, or go once round where they are. The others slow down early, and hold at a corner post when that is not enough.
export const little = a => AIRCRAFT[a.type].stand === 'S' && AIRCRAFT[a.type].engines !== 'jet';
const suits = (g, a) => { const l = g._rws.filter(r => runwayFits(r, a.type) && !r.snowed), p = g.x.both === 'a' ? l : l.filter(r => r.use !== 'dep'); return p.length ? p : l; };

// Two parallels: the longer one takes the landings and the shorter one the departures as soon as both kinds of traffic are about.
// When one kind piles up it gets both runways: g.x.both is 'a' while arrivals queue in the air, 'd' while departures queue and hardly anybody lands.
export function shareOut(g) {
  const st = g.state, was = g.x.split || null, auto = g._rws.filter(r => !r.use && !r.snowed && !r.closed && !blocked(g, r)); let pair = null, out = 0, inn = 0, up = 0;
  for (const a of st.aircraft) { if (a.phase === 'pushback' || a.phase === 'taxi_out' || a.phase === 'lineup' || a.phase === 'turnaround' && a.isReady && !(st.time < a.std - 12)) out++; else if (a.phase === 'approach' || a.phase === 'hold' || a.phase === 'inbound' && a.readyT < g.x.sim + 12) { inn++; if (a.why !== 'stand') up++; } }
  g.x.pack = up >= (g.x.pack ? 2 : 3) && out >= (g.x.pack ? 2 : 3) ? 1 : 0; // both kinds queue: now it pays to give each its own runway
  { const w = g.x.both || 0, now = up >= (w === 'a' ? 3 : 5) ? 'a' : out >= (w === 'd' ? 4 : 6) && inn <= (w === 'd' ? 2 : 1) ? 'd' : 0; if (now !== w) { g.x.both = now; if (now && g._rws.length > 1 && (st.time - (g.x.bothT ?? -999) > 90 || g.x.bothW !== now)) { g.x.bothT = st.time; g.x.bothW = now; g.log('info', now === 'a' ? 'Arrivals are backing up: landing on every runway.' : 'Departures are backing up: taking off from every runway.'); } } }
  if (was ? out + inn > 1 : out && inn && out + inn > 2) for (let i = 0; i < auto.length; i++) for (let j = i + 1; j < auto.length && !pair; j++) if (auto[i].axis === auto[j].axis && Math.min(auto[i].len, auto[j].len) > Math.max(auto[i].len, auto[j].len) * .45) pair = [auto[i], auto[j]];
  let now = null; if (pair) {
    const far = r => { const [x, y] = rwPoint(r, r.len / 2); let d = 0; for (const s of g._stands) { const [a, b] = centreOf(s); d += Math.hypot(a - x, b - y); } return d; }, long = effLen(pair[0]) - effLen(pair[1]);
    if (g._night && pair[0].lights !== pair[1].lights) pair.sort((a, b) => (b.lights ? 1 : 0) - (a.lights ? 1 : 0)); else if (Math.abs(long) > 3) { if (long < 0) pair.reverse(); } else if (far(pair[1]) > far(pair[0])) pair.reverse();
    now = { arr: pair[0].id, dep: pair[1].id }; if (was && was.arr === now.dep && !g._night && Math.abs(long) <= 3) now = was;
  }
  if (!now && (was ? out + inn > 1 : out + inn > 2)) { // the player gave one runway a job: another one that he left to the tower does the other job
    const said = u => g._rws.filter(r => r.use === u && !r.closed), arr = said('arr'), dep = said('dep'), other = r => auto.slice().sort((p, q) => (q.axis === r.axis) - (p.axis === r.axis) || effLen(q) - effLen(p) || p.id - q.id)[0];
    if (auto.length && arr.length && !dep.length) now = { arr: arr[0].id, dep: other(arr[0]).id }; else if (auto.length && dep.length && !arr.length) now = { arr: other(dep[0]).id, dep: dep[0].id };
  }
  g.x.split = now; if (now && (!was || was.arr !== now.arr)) { const n = id => { const r = st.objects[id]; return r.names[r.active]; }; g.log('info', 'Busy: landing on ' + n(now.arr) + ', departing from ' + n(now.dep) + '.'); }
}

// Of two parallels the nearer one: nobody crosses the final of the other when both are landing.
function over(g, a, r) { if (a._l.length < 2) return 0; const s = spotNow(g, a, r); if (!s) return 0; const f = frame(r, r.active), y = f.to(s)[1]; for (const p of a._l) if (p !== r && p.axis === r.axis) { const q = f.to(kmOf(...rwPoint(p, p.len / 2)))[1]; if (q * y > 0) return 2.2; } return 0; }
// Changing its mind about the runway: next to nothing for the one beside it, more and more for one that lies differently, as it would have to fly right round the field.
function swap(g, a, r) { if (!a.nv || !a.slotR || a.slotR === r.id) return 0; const o = g.state.objects[a.slotR], T = a.readyT - g.x.sim; return o && o.axis === r.axis ? T < 10 ? 2 : 1 : T < 6 ? 7 : T < 16 ? 4 : 1.5; }
// The landing order. Sets slot (when it should cross the threshold) and slotR (where) on everybody still to be cleared.
export function plan(g) {
  const st = g.state, sim = g.x.sim, L = []; for (const a of st.aircraft) if (a.phase === 'hold' || a.phase === 'inbound' && a.readyT < sim + 75) L.push(a); if (!L.length) return L;
  const free = new Map(), gaps = new Map(); for (const r of g._rws) { free.set(r, Math.min(freeAt(g, r), 40)); gaps.set(r, roleOf(g, r) === 'arr' ? 0 : Math.min(3, r.queue || 0)); }
  const E = new Map(); for (const a of L) { const l = suits(g, a), wait = Math.max(0, sim - (a.prio || a.readyT)); a._l = l; const T = Math.max(0, a.readyT - sim), r0 = expects(g, a) || l[0]; const e = (T > 0 ? T + BASE : r0 ? leadTime(g, a, r0, r0.active) : 8) + FINAL / vApp(a.type); E.set(a, e); a._k = a.emerg ? -99 : e - Math.min(24, wait * 1.2) + (a.kind === 'visitor' ? 2 : 0) + (little(a) ? 1.5 : 0); }
  L.sort((a, b) => a._k - b._k || a.id - b.id);
  for (const a of L) { // the runway where it is down first; an extra few seconds for one that is meant for departures, or that lies worse into the wind
    const e = E.get(a); let best = null, bt = 1e9; for (const r of a._l) { const t = Math.max(e, free.get(r)) + (swap(g, a, r)) + lean(g, r, 'arr') * .5 + (r.turning ? 8 : 0) + over(g, a, r) + (g.x.farIn && g.x.farIn[r.id + '.' + r.active + a.type] > sim ? 8 : 0) + (l => l > 12 ? 14 : Math.min(little(a) ? 9 : 5, l * .7))(windLoss(g, r, a.type)); if (t < bt) { bt = t; best = r; } }
    delete a._l; delete a._k; if (!best) { a.slot = 0; a.slotR = 0; a.over = 0; continue; }
    const s = Math.max(e, free.get(best)); a.slot = +(sim + s).toFixed(2); a.slotR = best.id; a.over = +(s - e).toFixed(2); let n = gaps.get(best), f = s + occOf(g, a.type) - .3; if (n > 0) { f += 4.5; gaps.set(best, n - 1); } free.set(best, f); for (const r of besides(g, best)) free.set(r, Math.max(free.get(r), s + 2.4 + (n > 0 || gaps.get(r) > 0 ? 3 : 0))); // one lands, one leaves; and the runway across it waits a moment
  }
  return L;
}
// Early ones ease off while they are far out: at most a sixth slower where they can be seen, a little more beyond that.
export function pace(g, L, dt) {
  if (!(dt > 0) || dt > 2) return; const sim = g.x.sim; for (const a of L) { delete a.ease; if (a.ask) { askPace(a, dt); continue; } if (a.phase !== 'inbound' || a.emerg || a.readyT <= sim || !(a.over > .4) || (a.met || 0) >= (little(a) ? 18 : 24)) continue; const T = a.readyT - sim, k = Math.min(a.over, (T > 18 ? .4 : T > 9 ? little(a) ? .3 : .32 : little(a) ? .16 : .2) * dt); a.readyT += k; a.met = +((a.met || 0) + k).toFixed(3); a.ease = +(k / dt).toFixed(3); }
}
// Too far behind for a longer downwind, bad weather, or no gate and nowhere to stand: then it holds at the corner post, before it has come all the way.
export function mustHold(g, L) {
  const sim = g.x.sim, shut = landingMinima(g).closed; for (const a of L) if (a.phase === 'inbound' && !a.chk && !a.emerg && a.readyT > sim && a.readyT - sim < EARLY) {
    a.chk = 1; let n = freeStands(g, a).length; for (const b of g.state.aircraft) if (b !== a && (b.phase === 'hold' || b.phase === 'inbound' && b.readyT < a.readyT) && AIRCRAFT[b.type].stand === AIRCRAFT[a.type].stand && !b.freight === !a.freight) n--;
    if (n < 1 && !roomToWait(g, a.type) || shut || a.over > (little(a) ? STRETCH + 4 : SLOWER)) { a.why = shut ? 'wx' : a.over > (little(a) ? STRETCH + 4 : SLOWER) ? 'runway' : 'stand'; a.hold = shut || (a.why === 'runway' ? 'In the queue to land' : 'Waiting for a gate'); toHold(g, a, expects(g, a), a.why === 'runway' && little(a)); a.prio = a.readyT; a.readyT = sim; }
  }
}
// Not cleared yet and already past the point where it should turn: is it worth going round in a hold, or is its turn nearly here?
export const giveUp = (g, a, waited, longest) => waited > longest && (a.over === undefined || a.over > 5 || waited > longest + 5);
