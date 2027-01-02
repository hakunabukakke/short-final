// Aircraft movement and air traffic control.
//
// Why nothing can deadlock: an aircraft joins the queue of every taxi tile on its route when it is cleared, and all queues
// follow one total order (ac.ord), so nobody waits in a circle. Tiles are only taken a braking distance ahead, so everything
// further on can still be re-ordered: an arrival is slotted in ahead of departures that have not got there yet, and they wait
// wherever they happen to be. A runway is only given to someone who can leave it without waiting for an aircraft that itself
// still needs a runway.
import { era } from '../eras.js';
import { valeOf, oneWay } from './vale.js';
import { mayPush, pushed, mayCome, came, works, word, went, unable, promised, overdue, manTick, onFinal, touched, wentRound, SELF } from './local.js';
import { N, AIRCRAFT, G, rwyFt, vRot, vTd, landRoll, takeRoll, isHangar, TAIL } from '../config.js';
export { vRot, vTd, landRoll };
import { clamp, angDiff, turnTo, LEN, chance, rnd, SIZE_N, effLen, fitsLen, roomFor } from './util.js';
import { lookingAhead, graphOf, standEntry, standLinked, parkPoint, route, compilePath, pointAt, bodyAt, speedAt, corners, annotate, endsOf, rwPoint, rwDir, rwAng, rwAlong, qToP, standAng, ahead, noseAt } from './graph.js';
import { rampW, isEven, tailPoint, tailTiles, tailIn, AXIS, D8, turn8, ang8, dir8, rwHdg, face8, centreOf, frameOf, rwLat } from './geom.js';
import { onTouchdown, onParked, onAirborne, onDiverted, flightName, towAway } from './flights.js';
import { touches } from './build.js';
import { attachTug, tugFollow, releaseTug, tugReady, truckInWay } from './vehicles.js';
import { landingMinima, shutIn } from './weather.js';
import { blocked } from './incident.js';
import { unjam } from './unjam.js';
import { shareOut, plan, pace, mustHold, giveUp, learnOcc, little } from './tower.js';
import { ownShifted } from './airline.js';
import { hairpin, setParked, onParked$, waiters, roomToWait, bayGoals, reaches, STEPS } from './wait.js';
import { homeAtSchool, startCircuit, stepCircuit, goesAgain } from './school.js';
import { mayRoll, mayEnter, mayLand, cleared$, finalCheck, holdShort, rollDelay, crossesOf } from './cross.js';
import { icing, ways, baysOf, sprayed, SPRAY } from './deice.js';
import { foresee } from './foresee.js';
import { snowOn, wayShut, rampShut } from './sweep.js';
import { leadTime, longFor, toHold, expects, direct, cleared, turnSpot, rejoin } from './arrive.js';

export const TD = 5.2;                       // touchdown point, tiles past the threshold
const SLOPE = .15, FAR = 46;
// The view from above squeezes the map to half its height, so on a runway that goes straight up the screen the same few degrees look two and a half times as
// crooked as on one along the grid. They are held to the same look on every runway.
export const crabOf = (hd, a) => { const c = Math.cos(hd), s = Math.sin(hd), k = 1 / ((c - s) ** 2 + (c + s) ** 2 / 4); return a / Math.max(1, k / .8); };
const wheelbase = t => Math.max(.2, LEN(t) * .45), sweep = t => Math.max(.2, LEN(t) * .52);
const RAD = { S: .5, M: .75, L: .95 }, EXT = { S: .15, M: .35, L: .48 };
const tileC = t => [(t % N) + .5, ((t / N) | 0) + .5];
export const sizeOf = t => AIRCRAFT[t].stand;
export const acById = (g, id) => g._ac.get(id);
export const isAir = p => p === 'approach' || p === 'flare' || p === 'climb' || p === 'goaround';
export const asleep = ac => ac.phase === 'stored' || ac.phase === 'turnaround' && ac.zz === 1; // everybody has gone home, and the lamps are out
export const isMoving = p => p !== 'turnaround' && p !== 'stored' && p !== 'inbound' && p !== 'hold';
export const rwName = rw => rw.names[rw.active];
// In a valley with one way in the runway is landed on one way and left the other way: the end a departure uses, and whether that is so here.
const depEnd = (g, rw) => { const w = oneWay(g.state, rw); return w === undefined ? rw.active : 1 - w; }, facing = (g, rw) => oneWay(g.state, rw) !== undefined;
const HEAD = 11; // seconds more between one going out and one coming in, when they meet head on
export const depName = (g, rw) => rw.names[depEnd(g, rw)];

// ---- claims ------------------------------------------------------------------------------------
function enqueue(g, ac, claims) { // in clearance order; the first claim on a tile sets its direction
  g._moved = (g._moved || 0) + 1;
  for (const c of claims) { let q = g._q.get(c.t); if (!q) g._q.set(c.t, q = []); if (q.some(e => e.id === ac.id)) continue; let k = q.length; while (k > 0 && ordOf(g, q[k - 1].id) > ac.ord) k--; q.splice(k, 0, { id: ac.id, d: c.d }); }
}
const ordOf = (g, id) => { const a = g._ac.get(id); return a ? a.ord : 0; };
function releaseTile(g, ac, t) {
  const q = g._q.get(t); if (!q) return; const i = q.findIndex(e => e.id === ac.id); if (i >= 0) q.splice(i, 1); if (!q.length) g._q.delete(t);
}
function setDir(g, ac, t, d) { const q = g._q.get(t), e = q && q.find(e => e.id === ac.id); if (e) e.d = d; }
const atHead = (g, ac, t) => { const q = g._q.get(t); return !q || q[0].id === ac.id; };
const inFront = (g, ac, t) => { const q = g._q.get(t); return q ? acById(g, q[0].id) : null; };
export function releaseAll(g, ac) {
  if (ac.claims) for (const c of ac.claims) releaseTile(g, ac, c.t);
  if (ac.nx) for (const c of ac.nx.claims) releaseTile(g, ac, c.t);
  ac.claims = []; ac.zones = []; ac.nx = null; ac.cg = ac.cr = ac.zg = ac.zr = 0;
  for (const rw of g._rws) { if (rw.user === ac.id) freeRunway(g, rw); if (rw.next === ac.id) rw.next = pop(rw); if (rw.lu === ac.id) rw.lu = 0; if (rw.trail) rw.trail = rw.trail.filter(i => i !== ac.id); }
}
const pop = rw => rw.trail && rw.trail.length ? rw.trail.shift() : 0; // rw.user has the runway, rw.lu goes in behind it, then the landings in trail: rw.next, rw.trail
function freeRunway(g, rw) { if (rw.lu) { rw.user = rw.lu; rw.lu = 0; } else { rw.user = rw.next || 0; rw.next = pop(rw); } }
export function rebuildQueues(g) { // after loading: clearance order is the queue order
  g._q = new Map(); g._ac = new Map(); for (const a of g.state.aircraft) g._ac.set(a.id, a);
  // Cleared by an older version, which took passing behind the end of a runway for going onto it: those are not to be held for.
  const real = (wp, rev, type, zs, from) => { if (!wp || !zs || zs.length <= from) return; const c = compilePath(g, wp, type, rev), P = [0, 0]; for (let i = zs.length - 1; i >= from; i--) { const z = zs[i]; let on = false; for (let s = z.a; s <= z.b + .01 && !on; s += .1) { pointAt(c, s, P); const x = Math.floor(P[0]), y = Math.floor(P[1]); on = x >= 0 && y >= 0 && x < N && y < N && g.state.ground[y * N + x] === G.RUNWAY; } if (!on) zs.splice(i, 1); } };
  for (const a of g.state.aircraft) { if (a.path && /^(approach|flare|rollout|taxi_in|taxi_out)$/.test(a.phase)) real(a.path.wp, a.path.rev, a.type, a.zones, a.zg || 0); if (a.nx) real(a.nx.wp, false, a.type, a.nx.zones, 0); }
  for (const a of g.state.aircraft.filter(a => a.ord).sort((p, q) => p.ord - q.ord)) {
    const left = a.claims ? a.claims.slice(a.cr) : []; enqueue(g, a, left); if (a.nx) enqueue(g, a, a.nx.claims);
  }
}
const needsRunway = ac => (ac.zones && ac.zg < ac.zones.length) || !!(ac.nx && ac.nx.zones.length);

// First aircraft that would keep us standing on these tiles while itself waiting for a runway, else null.
function runwayNeederAhead(g, ac, claims, upTo, cut = Infinity) {
  const seen = new Set([ac.id]), stack = [], walk = new Map(), passed = [], skip = new Set(), others = o => ({ has: t => walk.has(t) && walk.get(t) !== o.id }); // walk: every tile somebody in this chain still has to get
  const add = (t, before) => { walk.set(t, walk.has(t) && walk.get(t) !== before ? -1 : before); const q = g._q.get(t); if (q) for (const e of q) { if (e.id === ac.id || (before && e.id === before) || ordOf(g, e.id) >= cut) break; if (!seen.has(e.id)) { seen.add(e.id); stack.push(e.id); } } };
  for (const c of claims) if (c.a <= upTo) add(c.t, 0);
  while (stack.length) {
    const o = acById(g, stack.pop()); if (!o || skip.has(o.id)) continue; if (needsRunway(o)) {
      const line = rollsClear(g, o, others(o), skip); if (!line) return o; passed.push(o);
      for (let i = o.cr; i < o.claims.length && o.claims[i].a < line; i++) add(o.claims[i].t, o.id); continue;
    }
    if (o.claims) for (let i = o.cr; i < o.claims.length; i++) add(o.claims[i].t, o.id);
    if (o.nx) for (const c of o.nx.claims) add(c.t, o.id);
  }
  for (const o of passed) if (!rollsClear(g, o, others(o), skip)) return o; // it may hold a place beyond its runway that somebody further along is waiting for
  return null;
}
// It still has a runway to wait for, but will it stand there well past these tiles, tail and all, even with the queue in front of it? Then nobody need
// be put in front of it. Returns how far along its way that line is, else 0.
function rollsClear(g, o, tiles, skip) {
  if (o.phase !== 'taxi_in' && o.phase !== 'taxi_out' || o.wt || o.ghost || o.halt !== undefined || o.towed || !(o.zg < o.zones.length)) return 0; const z = o.zones[o.zg]; let k = -1; for (let i = o.cr; i < o.claims.length && o.claims[i].b <= z.a + .2; i++) k = i; if (k < 0) return 0;
  let nose = noseAt(z); const q = g._q.get(o.claims[k].t), ahead = []; if (q) for (const e of q) { if (e.id === o.id) break; const p = acById(g, e.id); if (!p) continue; if (!p.zones || p.zg >= p.zones.length || p.zones[p.zg].r !== z.r || turn8(e.d, o.claims[k].d) > 1) return 0; nose -= LEN(p.type) + 1.25; ahead.push(p.id); }
  let tail = nose - LEN(o.type) - .6; if (o.speed < .05) tail = Math.min(tail, o.s - LEN(o.type) / 2 - .3); /* it stands where it stands: they never close up as tightly as one might think */ for (let i = o.cr; i < o.claims.length; i++) if (tiles.has(o.claims[i].t) && o.claims[i].b > tail) return 0; for (const id of ahead) skip.add(id); return z.a;
}
function headOnAhead(g, ac, claims, upTo) { // someone rolling the other way along the first part of our route
  for (const c of claims) { if (c.a > upTo) break; const q = g._q.get(c.t); if (q) for (const e of q) if (e.id !== ac.id && turn8(e.d, c.d) > 2) return acById(g, e.id); }
  return null;
}
const landingNow = x => x.phase === 'approach' || x.phase === 'flare' || (x.phase === 'rollout' && x.zr === 0);
// After any change to the order: has somebody who is landing now got no way off the runway, because the ones in front of it wait for that runway?
const shutsLanding = g => g.state.aircraft.some(l => landingNow(l) && !!runwayNeederAhead(g, l, l.claims, exitEnd(l)));
// Does x already hold (or stand on) one of these tiles, so that nobody may be put in front of it?
function holdsAny(x, tiles) {
  if (x.phase === 'pushback') return x.stage > 0 && x.claims.some(c => tiles.has(c.t)); if (!x.claims) return false;
  for (let i = x.cr, n = landingNow(x) ? x.claims.length : x.cg; i < n; i++) if (tiles.has(x.claims[i].t)) return true; return false;
}
// Place in the clearance order for an arrival: last if that is safe, else in front of the departures that would block it.
function arrivalOrder(g, ac, claims, upTo) {
  let blk = runwayNeederAhead(g, ac, claims, upTo); if (!blk) return { ord: ++g.x.ord };
  const tiles = new Set(claims.map(c => c.t));
  for (let n = 0; n < 14; n++) {
    const lo = blk.ord; for (const x of g.state.aircraft) if (x.ord >= lo && x !== ac && holdsAny(x, tiles)) return { blk: x };
    const b2 = runwayNeederAhead(g, ac, claims, upTo, lo); if (b2) { blk = b2; continue; }
    const o = between(g, lo); return o ? { ord: o } : { blk };
  } return { blk };
}
function between(g, lo) { let prev = 0; for (const x of g.state.aircraft) if (x.ord && x.ord < lo && x.ord > prev) prev = x.ord; const o = (prev + lo) / 2; return o > prev && o < lo ? o : 0; }

// how far along its way an arrival must be able to go so that its tail is off the runway
const exitEnd = x => { const z = x.zones, L = LEN(x.type); if (!z.length) return 0; let e = z[0].b; for (let i = 1; i < z.length && z[i].a - e < L + 1.4; i++) e = z[i].b; return e + L + .9; };
// Seconds before x can start over this runway, at the very least.
function runwayFor(g, x, z) {
  const rw = g.state.objects[z.r]; if (!rw || rw.user === x.id || rw.lu === x.id) return 0; const u = rw.user ? acById(g, rw.user) : null; let t = 0;
  if (u) t = u.phase === 'approach' || u.phase === 'flare' ? Math.max(0, TD - u.u) / (vTd(u.type) + 1.4) + 1.5 : u.phase === 'rollout' || u.phase === 'takeoff' || u.phase === 'lineup' ? 1 : .5;
  for (let i = x.cg; i < x.claims.length && x.claims[i].a < z.b + LEN(x.type) + .8; i++) { const q = g._q.get(x.claims[i].t); if (q && q[0].id !== x.id) { t = Math.max(t, 2.5); break; } } // it does not go until the far side is clear
  return Math.max(0, t - Math.max(0, z.a - x.s - LEN(x.type) / 2 - .4) / AIRCRAFT[x.type].taxi);
}
// The first piece of taxiway it cannot have yet: the next one, or one beyond the runway it is waiting to cross.
function blockedAt(g, a) {
  const cl = a.claims, c = cl[a.cg]; if (!c) return null; if (!atHead(g, a, c.t)) return c; const z = a.zones && a.zones[a.zg]; if (!z || a.dep && a.zg === a.zones.length - 1) return c;
  for (let i = a.cg; i < cl.length && cl[i].a < z.b + LEN(a.type) + .8; i++) if (!atHead(g, a, cl[i].t)) return cl[i]; return c;
}
// Someone blocked by an aircraft that is still far away may go first, if it will be off every tile they share before the other gets there
// and nothing can stop it on the way: no runway to wait for and nobody else ahead until it is clear. The clearance order stays a single
// total order (the overtaker simply moves up it), so this cannot create a deadlock.
export function tryOvertake(g, b) {
  if (b.ds !== undefined || b.nx && b.nx.ds !== undefined) return false; // it is going to stop on the way
  const push = b.phase === 'pushback', cl = b.claims, q0 = push ? cl.find(c => !atHead(g, b, c.t)) : blockedAt(g, b); if (!q0) return false; const q = g._q.get(q0.t); if (!q) return false; let lo = Infinity;
  for (const e of q) { if (e.id === b.id) break; const a = acById(g, e.id); if (a && a.ord < lo) lo = a.ord; } if (!(lo < b.ord)) return false;
  const LB = LEN(b.type), vb = AIRCRAFT[b.type].taxi * .8, off = push ? pathOf(g, b).len / .7 + 4 : .7, mine = push ? cl.concat(b.nx.claims) : cl.slice(b.cg), at = new Map();
  const zs = push ? b.nx.zones : b.zones.slice(b.zg), edge = zs.length ? noseAt(zs[0]) - LB - .12 : Infinity; // standing at the first runway it still needs, its tail is here
  mine.forEach((c, i) => { const own = push && i < cl.length, t = own ? off : off + Math.max(0, c.b + LB / 2 + .1 - (push ? 0 : b.s)) / vb, o = at.get(c.t), past = !own && c.b > edge; if (!o) at.set(c.t, { t, past, d: c.d }); else { o.t = Math.max(o.t, t); o.past = o.past || past; } });
  if (push && b.zones.length) return false;
  const set = new Set(), back = new Map(); let tB = 0;
  for (const x of g.state.aircraft) {
    if (!x.ord || x.ord < lo || x.ord >= b.ord || x === b) continue; set.add(x.id); const vx = AIRCRAFT[x.type].taxi, LX = LEN(x.type) / 2, xp = x.phase === 'pushback', land = landingNow(x), t0 = x.phase === 'approach' || x.phase === 'flare' ? Math.max(0, TD - x.u) / (vTd(x.type) + 1.4) : 0, ex = land && x.zones.length ? x.zones[0].b : 0, fast = x.phase === 'rollout' ? Math.max(vx, x.speed * .8) : Math.max(vx, vTd(x.type) * .75), eta = d => { const r = land ? Math.min(Math.max(0, d), Math.max(0, ex - (x.s || 0))) : 0; return r / fast + (d - r) / vx; }, behind = !land && needsRunway(x) && (xp || x.phase === 'taxi_out');
    const out = land ? exitEnd(x) : 0, xz = land || xp ? null : x.zones[x.zg], line = xz ? xz.a : Infinity, slow = (x.speed < .3 ? .9 : 0), hold = xz ? runwayFor(g, x, xz) : 0, meet = (c, tx) => { const m = at.get(c.t); if (!m) return true; if (m.past && !(behind && turn8(m.d, c.d) < 2)) return false; if (m.t + .6 > tx + (turn8(m.d, c.d) < 2 && !(land && c.a <= out) ? 1.6 : 0)) return false; if (!m.past) tB = Math.max(tB, m.t); return true; }; // past its runway line only in front of somebody who follows it there
    if (xp) { const tp = x.stage ? 0 : 3; for (const c of x.claims) if (at.has(c.t) && (x.stage > 0 || !meet(c, tp))) return false; if (x.nx) for (const c of x.nx.claims) if (!meet(c, tp + (x.stage ? 1 : 5) + Math.max(0, c.a - LX) / vx)) return false; }
    else for (let i = x.cr; i < x.claims.length; i++) { const c = x.claims[i]; if (!at.has(c.t)) continue; const d = c.a - (x.s || 0) - LX; if (i < x.cg && !(land && x.phase !== 'rollout')) { if (x.phase === 'parking' || x.ghost || d < 3.2 + x.speed * x.speed / 3) return false; if (at.get(c.t).past || at.get(c.t).t + .6 > eta(d) - 1 || !meet(c, eta(d) - 1)) return false; if (!back.has(x)) back.set(x, i); continue; } if (!meet(c, t0 + eta(d) + slow + (c.a > line ? hold : 0))) return false; }
  }
  for (const [t, m] of at) if (m.t <= tB + 1.5) { const qq = g._q.get(t); if (qq) for (const e of qq) { if (e.id === b.id) break; if (!set.has(e.id)) return false; } }
  const was = b.ord, cgs = [...back.keys()].map(x => [x, x.cg]); if (!moveUp(g, b, lo, at, back)) return false; if (shutsLanding(g)) { b.ord = was; for (const t of at.keys()) { const qq = g._q.get(t); if (qq) qq.sort((p, r) => ordOf(g, p.id) - ordOf(g, r.id)); } for (const [x, i] of cgs) x.cg = i; g._moved++; return false; }
  g.debug.overtakes = (g.debug.overtakes || 0) + 1; return true;
}
// Seconds of credit for whoever stands right at the crossing while the other is still on its way there: half a second a tile, a little less against somebody bigger.
function credit(g, b, x, t) {
  if (!x || x === b || !x.claims || landingNow(x)) return -.8; let c = x.claims.find((k, i) => i >= x.cr && k.t === t), d = 0; if (!c && x.nx) { c = x.nx.claims.find(k => k.t === t); d = 6; } if (!c) return -.8;
  const push = b.phase === 'pushback', m = (push ? b.nx.claims : b.claims).find(k => k.t === t), near = m ? Math.max(0, m.a - (push ? 0 : b.s) - LEN(b.type) / 2) : 6; return clamp((d + c.a - (x.s || 0) - LEN(x.type) / 2 - near - 2) * .6 - (LEN(x.type) > LEN(b.type) * 1.3 ? .5 : 0), -.8, 5);
}
// The other way about: b cannot be moved up, because somebody between the two has tiles it needs further on, but the one it holds for is still far off.
// Then that one goes down the order, to just behind b, as long as nobody in between needs a tile it is on.
// Somebody who is going to wait for a gate stands in that place for a long time: whoever still has to come through there stays ahead of him.
const shutsIn = (w, x) => !!w.wh && !!x.claims && (x.claims.some((c, i) => (i >= x.cr || x.phase === 'pushback') && w.wh.includes(c.t)) || !!x.nx && x.nx.claims.some(c => w.wh.includes(c.t)));
const lost = x => (x.yl || 0) >= 5 || x.stuck > 40 && x.phase === 'taxi_in'; // has let enough of them go first
function letBy(g, b) {
  const push = b.phase === 'pushback'; if (push ? b.stage > 0 || !b.nx || b.zones.length : b.phase !== 'taxi_in' && b.phase !== 'taxi_out') return false; if (b.ghost || b.towed || b.halt !== undefined || (b.lbT || 0) > g.x.sim) return false; b.lbT = g.x.sim + .9;
  const q0 = push ? b.claims.find(c => !atHead(g, b, c.t)) : blockedAt(g, b), q = q0 && g._q.get(q0.t); if (!q) return false; const x = acById(g, q[0].id); if (!x || x === b || !(x.ord < b.ord) || x.phase !== 'taxi_in' && x.phase !== 'taxi_out' || x.wt || x.ghost || x.towed || x.emerg || x.halt !== undefined || x.zr < x.zg || lost(x)) return false;
  const cr = credit(g, b, x, q0.t); if (cr < .6) return false; const held = new Set(); for (let i = x.cr; i < x.cg; i++) held.add(x.claims[i].t); let up = Infinity;
  for (const y of g.state.aircraft) { if (!y.ord || y === x) continue; if (y.ord > b.ord) { if (y.ord < up) up = y.ord; continue; } if (y.ord < x.ord) continue; if (shutsIn(y, x)) return false; if (y.claims) for (let i = y.phase === 'pushback' ? 0 : y.cr; i < y.claims.length; i++) if (held.has(y.claims[i].t)) return false; if (y.nx) for (const c of y.nx.claims) if (held.has(c.t)) return false; }
  const was = x.ord, no = up === Infinity ? ++g.x.ord : (b.ord + up) / 2; if (!(no > b.ord && no < up)) return false; const f0 = foresee(g), f1 = foresee(g, { id: x.id, ord: no }); if (f1.cost > f0.cost + cr) return false;
  const sort = () => { g._moved = (g._moved || 0) + 1; for (const l of [x.claims.slice(x.cr), x.nx ? x.nx.claims : []]) for (const c of l) { const qq = g._q.get(c.t); if (qq) qq.sort((p, r) => ordOf(g, p.id) - ordOf(g, r.id)); } };
  x.ord = no; sort(); if (shutsLanding(g)) { x.ord = was; sort(); return false; }
  x.yl = (x.yl || 0) + 1; g.debug.letby = (g.debug.letby || 0) + 1; return true;
}
// First come, first served, on the taxiways: the clearance order was fixed when each of them was cleared, long before they met. Whoever is held up by
// somebody who will not be there for a while goes first, if looking ahead (foresee.js) says that all of them together are done sooner that way. Nobody who
// already has one of these tiles is passed, unless it can still stop before it, so the order stays one that cannot lock up.
export const putFirst = (g, b) => { b.gfT = 0; return tryOvertake(g, b) || goFirst(g, b, true); }; // the player says so
function goFirst(g, b, said = false) {
  const push = b.phase === 'pushback'; if (push ? b.stage > 0 || !b.nx || b.zones.length : b.phase !== 'taxi_in' && b.phase !== 'taxi_out' && b.phase !== 'parking') return false;
  if (b.ghost || b.towed || b.halt !== undefined || (b.gfT || 0) > g.x.sim) return false; const q0 = push ? b.claims.find(c => !atHead(g, b, c.t)) : blockedAt(g, b); if (!q0) return false; const q = g._q.get(q0.t); if (!q) return false; let lo = Infinity;
  for (const e of q) { if (e.id === b.id) break; const a = acById(g, e.id); if (a && a.ord < lo) lo = a.ord; }
  // An arrival that has stood at a runway it has to cross for a good while: whoever is on the taxiway beyond already may finish, the rest of the line waits for it now.
  const fed = b.phase === 'taxi_in' && b.stuck > 25 && b.zg < b.zones.length && b.zg > b.zr - 1; if (fed) { const mine = new Set(b.claims.slice(b.cg).map(c => c.t)); let C = 0; const S = g.state.aircraft.filter(x => x !== b && x.ord && x.ord < b.ord && (x.claims.some((c, i) => i >= x.cr && mine.has(c.t)) || x.nx && x.nx.claims.some(c => mine.has(c.t)))); for (const x of S) if (x.phase !== 'pushback' && x.claims.some((c, i) => i >= x.cr && i < x.cg && mine.has(c.t)) && x.ord > C) C = x.ord; lo = Infinity; for (const x of S) if (x.ord > C && x.ord < lo) lo = x.ord; }
  if (!(lo < b.ord)) return false; b.gfT = g.x.sim + .7;
  const LB = LEN(b.type), vb = AIRCRAFT[b.type].taxi * .85, off = push ? pathOf(g, b).len / .66 + 4 : .5, s0 = push ? 0 : b.s, zs = push ? b.nx.zones : b.zones.slice(b.zg), at = new Map(); let edge = Infinity; // where its tail will be once it stands in the queue for its runway
  if (zs.length) { edge = noseAt(zs[0]) - LB - .12; for (const y of g.state.aircraft) if (y !== b && y.ord && y.ord < b.ord && y.phase === 'taxi_out' && y.zg < y.zones.length && y.zones[y.zg].r === zs[0].r) edge -= LEN(y.type) + .6; }
  if (push) for (const c of b.claims) at.set(c.t, { t: off, past: false, d: c.d });
  for (const c of push ? b.nx.claims : b.claims.slice(b.cg)) { const t = off + Math.max(0, c.b + LB / 2 + .1 - s0) / vb, past = c.b > edge, o = at.get(c.t); if (!o) at.set(c.t, { t, past, d: c.d }); else { o.t = Math.max(o.t, t); o.past = o.past || past; } }
  const back = new Map(), kept = []; let risky = false;
  for (const x of g.state.aircraft) {
    if (!x.ord || x.ord < lo || x.ord >= b.ord || x === b) continue; if (shutsIn(b, x)) return false; const xp = x.phase === 'pushback', land = landingNow(x), LX = LEN(x.type) / 2; let met = false;
    if (x.ghost || x.wt) { if (x.claims.some((c, i) => i >= x.cr && at.has(c.t))) return false; continue; }
    const out = land ? exitEnd(x) : 0, behind = !land && needsRunway(x) && (xp || x.phase === 'taxi_out'), t0 = x.phase === 'rollout' ? 0 : land ? Math.max(0, TD - x.u) / (vTd(x.type) + 1.4) : 0;
    const see = (c, i) => { const m = at.get(c.t); if (!m) return true; if (m.past && !(behind && turn8(m.d, c.d) < 2)) risky = true; if (land && c.a <= out && (i < x.cg || m.past || m.t + 1.2 > t0 + Math.max(0, c.a - (x.s || 0) - LX) / (vTd(x.type) * .8))) return false; // the way off the runway is open by the time a landing gets there
      met = true; if (!land && x.zr < x.zg && c.a < x.zones[x.zg - 1].b + LX * 2 + .8) return false; if (i >= 0 && i < x.cg) { const d = c.a - (x.s || 0) - LX; if (land || x.phase === 'parking' || d < .5 + x.speed * x.speed / 2) return false; if (!back.has(x)) back.set(x, i); } return true; };
    if (xp) { for (const c of x.claims) if (at.has(c.t) && (x.stage > 0 || !see(c, -1))) return false; if (x.nx) for (const c of x.nx.claims) if (!see(c, -1)) return false; }
    else for (let i = x.cr; i < x.claims.length; i++) if (at.has(x.claims[i].t) && !see(x.claims[i], i)) return false;
    if (met) kept.push(x);
  }
  if (!kept.length) return false; const no = between(g, lo); if (!no) return false; const f0 = foresee(g), f1 = foresee(g, { id: b.id, ord: no }), later = kept.filter(x => f1.fin.get(x.id) > f0.fin.get(x.id) + .6); if (!said && f1.cost > f0.cost + credit(g, b, acById(g, q[0].id), q0.t) + (b.psT && (push || b.phase === 'taxi_out') ? clamp((g.x.sim - b.psT - 30) * .3, 0, 15) : 0) + (fed ? b.stuck : 0) || !fed && !said && later.some(lost)) { if (g.state.man) { b.gfO = g.x.sim; b.gfA = q[0].id; } return false; } if (fed) g.debug.fed = (g.debug.fed || 0) + 1; // nobody loses out again and again
  const was = b.ord, cgs = [...back.keys()].map(x => [x, x.cg]); if (!moveUp(g, b, lo, at, back)) return false;
  // It may come to stand at its runway in front of somebody. That is all right as long as nobody who is about to land has to wait for that one.
  if (shutsLanding(g)) { b.ord = was; for (const t of at.keys()) { const qq = g._q.get(t); if (qq) qq.sort((p, r) => ordOf(g, p.id) - ordOf(g, r.id)); } for (const [x, i] of cgs) x.cg = i; g._moved++; return false; }
  for (const x of later) x.yl = (x.yl || 0) + 1; g.debug.first = (g.debug.first || 0) + 1; return true;
}
// Ready to push, but the tug has not moved yet: whoever is already out on the taxiways goes first, and it falls in behind them. It stands on nothing
// but its own stand, so going to the back of the line locks nothing up, unless somebody is going to stop on its way to wait for a gate: never behind that one.
// Not for ever, either: after a while it keeps its turn for as long again, and the others fall in behind it.
function stepBack(g, b) {
  if (b.phase === 'pushback' || b.ghost || b.wt || b.halt !== undefined || b.towed) return false; const q0 = blockedAt(g, b), q = q0 && g._q.get(q0.t); if (!q) return false; const L = [];
  for (const e of q) { if (e.id === b.id) break; const x = acById(g, e.id); if (x && x.phase === 'pushback' && x.stage === 0 && !x.ghost && x.nx && x.stand !== b.stand && (g.x.sim - (x.psT ?? g.x.sim)) % (PATIENT + TURN) < PATIENT && !(x.stuck > 75) && !overWaiter(g, x)) L.push(x); } if (!L.length) return false;
  for (const x of L.sort((a, c) => a.ord - c.ord)) { const C = x.claims.concat(x.nx.claims), D = C.map(c => { const e = (g._q.get(c.t) || []).find(e => e.id === x.id); return { t: c.t, d: e ? e.d : c.d }; }); for (const c of C) releaseTile(g, x, c.t); x.ord = ++g.x.ord; enqueue(g, x, D); g._moved = (g._moved || 0) + 1; } g.debug.back = (g.debug.back || 0) + 1; return true;
}
const PATIENT = 25, TURN = 25; // seconds
const overWaiter = (g, x) => g.state.aircraft.some(a => a.wh && a !== x && (x.claims.some(c => a.wh.includes(c.t)) || x.nx.claims.some(c => a.wh.includes(c.t))));
function moveUp(g, b, lo, at, back) {
  const no = between(g, lo); if (!no) return false; b.ord = no; g._moved = (g._moved || 0) + 1; for (const [x, i] of back) x.cg = Math.min(x.cg, i); // told to expect it, and far enough off to stop: it asks for those tiles again when it gets there
  for (const t of at.keys()) { const qq = g._q.get(t); if (!qq) continue; const i = qq.findIndex(e => e.id === b.id); if (i <= 0) continue; const [e] = qq.splice(i, 1); let k = 0; while (k < qq.length && (acById(g, qq[k].id) || { ord: 0 }).ord < b.ord) k++; qq.splice(k, 0, e); } return true;
}
// Coming up to a tile that somebody else has first? Then ask before having to stop.
function heldUp(g, a) {
  if (a.wh || a.show) return false; // in no hurry: it only gets to wait
  if (a.phase === 'pushback') return a.stage === 0 && a.stuck > .3; if (a.phase !== 'taxi_in' && a.phase !== 'taxi_out' && a.phase !== 'rollout' && a.phase !== 'parking') return false; if (a.stuck > .3) return true;
  const c = a.claims && a.claims[a.cg]; return !!c && c.a - a.s - LEN(a.type) / 2 < 2.4 && !atHead(g, a, c.t);
}

// ---- paths -------------------------------------------------------------------------------------
export function pathOf(g, ac) {
  if (!ac.path) return null; const c = g._paths.get(ac.id); if (c && c.wp === ac.path.wp) return c;
  const n = compilePath(g, ac.path.wp, ac.type, ac.path.rev); n.wp = ac.path.wp; g._paths.set(ac.id, n); return n;
}
const A2 = [0, 0], B2 = [0, 0];
// Put the aircraft on its path (see bodyAt). At either end it stands exactly on the line.
const M2 = [0, 0], B3 = [0, 0, 0];
function settle(ac, c) { const d = sweep(ac.type), s = ac.s, k = clamp(Math.min(s, c.len - s) / .8, 0, 1); pointAt(c, s, M2); let x = M2[0], y = M2[1]; if (k > 0) { bodyAt(c, s, d, B3); let bx = B3[0], by = B3[1]; const m = clamp((LEN(ac.type) - 1.6) / 1.3, 0, 1) * .55; if (m > 0) { pointAt(c, s - d, A2); pointAt(c, s + d, B2); bx += ((A2[0] + B2[0]) / 2 - bx) * m; by += ((A2[1] + B2[1]) / 2 - by) * m; } x += (bx - x) * k; y += (by - y) * k; } // the longest ones cut the corner more, to keep nose and tail clear of the neighbours
  if (ac.fix) { const q = 1 - (s - ac.fix[2]) / 1.4; if (q > 0 && s >= ac.fix[2] - .01) { x += ac.fix[0] * q; y += ac.fix[1] * q; } else ac.fix = null; } ac.x = x; ac.y = y; }
// For annotate: where its nose is after s along a path, and half its length.
const noseOf = (type, c) => { const half = LEN(type) / 2, me = { type }; return [s => { me.s = s; settle(me, c); const h = chord(c, s, sweep(type), false); return [me.x + Math.cos(h) * half, me.y + Math.sin(h) * half]; }, half]; };
// Nose and tail both sit on the painted line, so nothing swings out over the neighbours.
function chord(c, s, d, rev) { pointAt(c, s - d, A2); pointAt(c, s + d, B2); return rev ? Math.atan2(A2[1] - B2[1], A2[0] - B2[0]) : Math.atan2(B2[1] - A2[1], B2[0] - A2[0]); }

// Waypoints on the runway for a 180 at the far (or near) end. e = p of the end, sg = direction pointing back up the runway.
function uTurn(rw, e, sg, side, r) {
  const P = (k, l, rad) => { const a = rwPoint(rw, e + sg * k, l * side); return [a[0], a[1], rad]; };
  return [P(4.0, 0, 1.4), P(2.7, .75, 1.4), P(1.0, .75, .75), P(1.0, -.75, .75), P(2.7, -.75, 1.4), P(4.0, 0, 1.4)];
}
const latSide = (rw, c) => { const v = AXIS[rw.axis].v, d = D8[c.dir]; return d[0] * v[0] + d[1] * v[1] > 0 ? 1 : -1; }; // which side of the centreline a side exit lies on

// Turning round on a runway is for airfields that leave no other way: it holds everybody up, so any sensible taxi route wins.
// Landing: which exits work, with their cost and runway waypoints.
function landingExits(g, rw, act, type, R) {
  const list = [], conns = graphOf(g).conns[rw.id] || [], qmin = TD + landRoll(type) + .7, sg = act ? 1 : -1, hd = rwDir(rw, act), AN = [0, -.5, 0, 3, 0], near = AIRCRAFT[type].stand === 'S' ? 2.6 : AIRCRAFT[type].stand === 'M' ? 1.1 : .8; // sg: back up the runway from the far end, in p. AN: exits angled forward are quick, angled back are not
  for (const c of conns) {
    const q = act ? rw.len - c.p : c.p, T = tileC(c.t), touch = rwPoint(rw, qToP(rw, TD, act));
    if (q >= qmin) {
      let pts; if (!c.end) pts = [touch, [...rwPoint(rw, c.p), R]]; else pts = c.lat ? [touch, [...rwPoint(rw, qToP(rw, rw.len - 1.7, act)), 1.2]] : [touch];
      list.push({ c, cost: (q - TD) * near + (c.end ? 0 : AN[turn8(hd, c.dir)]), pts, q });
    } else {
      if (rw.len < 9) continue; const farEnd = act ? 0 : rw.len, side = c.end ? 1 : -latSide(rw, c), u = uTurn(rw, farEnd, sg, side, 1);
      let pts; const k = rw.len - q; // distance of the exit from the far end
      if (!c.end) pts = k >= 5.2 ? [touch, ...u, [...rwPoint(rw, c.p), R]] : [touch, ...u.slice(0, 4), [...rwPoint(rw, c.p, latSide(rw, c) * .75), .7]];
      else pts = c.lat ? [touch, ...u, [...rwPoint(rw, qToP(rw, 1.7, act)), 1.2]] : [touch, ...u];
      list.push({ c, cost: (rw.len - TD) / 2 + k * 1.3 + 30, pts, q, back: true });
    }
  }
  return list;
}
// Departure: how to get from a connection to the line-up point. mid: partway down the runway, which is only for when there is a queue, or no other way.
function departEntry(rw, act, type, c, R, full) { // full: not from partway, but back along the runway to its end
  const L = LEN(type), need = AIRCRAFT[type].rwy, q = act ? rw.len - c.p : c.p, Q = (k, l = 0, r) => { const a = rwPoint(rw, qToP(rw, k, act), l); return [a[0], a[1], r]; };
  if (c.end && q < 0) { const line = 1.2 + L / 2; return { cost: 1, pts: c.lat ? [Q(1.6, 0, 1.2), Q(2.8 + L * .3)] : [Q(line)], line: c.lat ? 2.8 + L * .3 : line }; }
  const direct = q + R + .7 + L * .3;
  if (!c.end && (q <= 3.7 || !full && rw.len - q >= need + 1)) return { cost: 1.5, q, mid: q > 3.7 ? q : 0, pts: [Q(q, 0, R), Q(direct)], line: direct };
  const line = 4.0 + .7 + L * .3, side = c.end ? 1 : latSide(rw, c), sg = act ? -1 : 1, u = uTurn(rw, act ? rw.len : 0, sg, side, 1);
  let pts; if (c.end) pts = [...(c.lat ? [Q(rw.len - 1.7, 0, 1.2)] : []), ...u, Q(line)];
  else pts = q >= 5.4 ? [Q(q, 0, R), ...u, Q(line)] : [Q(q, side * .75, .7), ...u.slice(2), Q(line)];
  return { cost: q * 1.3 + 30, pts, line, back: true, q };
}

// ---- runway suitability ------------------------------------------------------------------------
export function runwayFits(rw, type) { return fitsLen(rw, type) && !rw.closed; }
// The big business jets. Whoever owns one, it belongs on a private ramp and brings its own stairs: a jet bridge is not for it.
export const bizJet = type => type === 'fa50' || type === 'f900' || type === 'fa7x' || type === 'glf6' || type === 'c750' || type === 'cl35' || type === 'cl60' || type === 'g280' || type === 'glf4' || type === 'glf5' || type === 'ga7c' || type === 'gl7t';
export const privType = type => { const T = AIRCRAFT[type]; return bizJet(type) || T.stand === 'S' && !T.freighter && !T.mil; };
// The ramps beside the airline's own lounge are the company's: its business jets and small aircraft go there, and nobody else, as long as it has any. A large ramp stays open, the military needs it.
export const LOUNGE_REACH = 7;
export function byLounge(g, s) { const L = g._byKind.lounge; if (!L || !s || s.kind !== 'ga' || rampW(s) > 2) return false; const [x, y] = centreOf(s); return L.some(o => o.ok !== false && Math.hypot(o.x + o.w / 2 - x, o.y + o.h / 2 - y) <= LOUNGE_REACH); }
export const coRamp = (g, s) => !!s && !s.pub && byLounge(g, s);
export const kept = (g, s) => !!g.state.own && coRamp(g, s) && g.state.own.planes.some(p => p.status !== 'sold' && privType(p.type));
const rampFor = (g, T) => g._stands.some(s => s.kind === 'ga' && s.linked && !s.shut && T.span <= rampW(s) * 19);
const littlePlace = g => g._stands.some(s => s.linked && !s.shut && (s.kind === 'pax' && !s.freight && (s.size === 'S' || !s.gate && s.size === 'M')));
// The hangar an owner rents. When it is gone or cannot be reached, the airplane parks like any other visitor.
export const homeOfOwner = (g, ac) => { const b = (g.state.based || []).find(b => b.id === ac.based), h = b && b.home && g.state.objects[b.home]; return h && h.kind === 'ph' && h.linked && !h.shut ? h : null; };
export function standFits(g, s, ac) {
  const T = AIRCRAFT[ac.type], freight = ac.freight && T.stand !== 'S';
  if (ac.sch) { const h = homeAtSchool(g, ac); if (h) return s === h; } if (s.kind === 'sch') return false; // the school's own
  if (ac.based) { const h = homeOfOwner(g, ac); if (h) return s === h; } if (isHangar(s) || s.shut || SIZE_N[s.size] < SIZE_N[T.stand]) return false; if (s.kind === 'ga') return !freight && T.span <= rampW(s) * 19 && (ac.kind === 'visitor' ? !kept(g, s) : ac.kind === 'own' ? bizJet(ac.type) || privType(ac.type) && coRamp(g, s) : ac.kind === 'contract' && privType(ac.type) && rampW(s) < 3 && !kept(g, s)); if (T.mil && (T.stand !== 'S' || s.size !== 'S')) return false; // the military keeps to the ramps and the small stands
  if (s.gate && s.size !== 'S' && T.stand === 'S' && !ac.emerg && ac.kind !== 'visitor' && littlePlace(g)) return false; // nothing that small goes to a jet bridge: a small stand, or a private ramp when those are full
  if (ac.kind === 'visitor' && s.gate && !(ac.emerg && T.stand === 'S')) return false; // private aircraft, big or small, never take a gate from the airlines
  if (s.gate && ac.kind === 'own' && bizJet(ac.type) && rampFor(g, T)) return false; // the player's own: a gate only on a field without a ramp
  return (s.kind === 'cargo') === freight;
}
// Stands close to a private terminal are its ramp: private aircraft go there first and pay for the welcome.
export const FBO_REACH = 8;
export function fboRamp(g, s) { if (!s || s.kind === 'sch' || s.kind === 'cargo' || isHangar(s) || s.size === 'L') return false; const [x, y] = centreOf(s); return (g._byKind.fbo || []).some(o => o.ok !== false && Math.hypot(o.x + o.w / 2 - x, o.y + o.h / 2 - y) <= FBO_REACH); }
// What a private terminal or a company lounge looks after, to light up on the map: ramps and stands away from the gates, a GA ramp as one piece. o may still be on the drawing board.
export function rampsFor(g, o) {
  const L = o.type === 'lounge'; if (!L && o.type !== 'fbo') return []; const cx = o.x + o.w / 2, cy = o.y + o.h / 2, out = new Set();
  for (const s of g._stands) { if (isHangar(s) || s.kind === 'sch' || (L ? s.kind !== 'ga' || rampW(s) > 2 : s.kind === 'cargo' || s.gate || s.size === 'L' || kept(g, s))) continue; const [x, y] = centreOf(s); if (Math.hypot(cx - x, cy - y) <= (L ? LOUNGE_REACH : FBO_REACH)) out.add(s.par && g.state.objects[s.par] || s); } return [...out];
}
// Free private ramps a light visitor may have. From class 2 on one is kept for the big private jets.
export const spareRamps = g => Math.max(0, g._stands.filter(s => s.kind === 'ga' && s.linked && !s.aircraft && rampW(s) < 3 && !kept(g, s)).length - (g.state.level >= 2 ? 1 : 0));
// How much further it may be to a stand that suits better: a gate for an airliner, a ramp for a private aircraft, no stand that is too big.
function standPen(g, s, ac, S) {
  const mine = ac.kind === 'own' && g._byKind.lounge && privType(ac.type); if (mine && coRamp(g, s)) return 0;
  if (s.kind === 'ga' && S === 'S' && ac.kind === 'visitor' && !ac.mil) return [0, 0, spareRamps(g) > 0 ? 6 : 30, 150][Math.min(3, rampW(s))]; // the smallest ramp it fits on; the large one is for the large ones
  if (S !== 'S' && !ac.freight && (ac.kind === 'visitor' || ac.kind === 'own' && bizJet(ac.type))) return s.kind === 'ga' ? (SIZE_N[s.size] - SIZE_N[S]) * 60 + (mine ? 200 : 0) : (fboRamp(g, s) ? 400 : 440) + (SIZE_N[s.size] - SIZE_N[S]) * 60; // a big private jet takes a ramp if there is one it can get to, however far it is
  return (mine ? 200 : 0) + (SIZE_N[s.size] - SIZE_N[S]) * 60 + (s.gate || S === 'S' || ac.freight || ac.kind === 'visitor' ? 0 : 45) + ((g._byKind.fbo || s.kind === 'ga') && ac.kind !== 'own' ? ((s.kind === 'ga' || fboRamp(g, s)) === (ac.kind === 'visitor') ? 0 : 40) : 0);
}
export function freeStands(g, ac) { return g._stands.filter(s => !s.aircraft && standFits(g, s, ac) && s.linked && roomFor(g, s, ac.type)); }

// ---- arrivals ----------------------------------------------------------------------------------
// Seconds until the aircraft on the runway is off it, near enough to time the next approach against.
const MG1 = -.5, MG2 = -.4, GAPW = 5, TRAIL = 4; // margins the last few miles can absorb by slowing down; how long a departure waits before a gap is made for it
const vOn = t => vTd(t) + 1.4, SLOW = .9, QUICK = 1.12, etaT = x => { const d = Math.max(0, -3.2 - x.u); return (x.slow ? d + Math.max(0, -6 - x.u) * (1 / SLOW - 1) : x.fast ? d - Math.max(0, -9 - x.u) * (1 - 1 / QUICK) : d) / vOn(x.type); }, eased = x => (Math.max(0, -3.2 - x.u) + Math.max(0, -6 - x.u) * (1 / SLOW - 1)) / vOn(x.type), patience = rw => (rw.queue || 0) >= 3 ? 1 : rw.queue === 2 ? 2.5 : GAPW; // seconds until it must have the runway to itself
// How long this landing keeps the runway: the roll played through once, from the touchdown until the tail is off it. Speeds as in rollAlong.
function rollTime(c, type, rwl, end) {
  let v = vTd(type), s = 0, t = 0; const roll = Math.min(landRoll(type), Math.max(3, rwl - TD - 1.6)), br = (v * v - 1) / (2 * roll), to = end + LEN(type) / 2 + .1; while (s < to && t < 60) { const vt = Math.max(.12, Math.min(speedAt(c, s), 99)); v = v > vt ? Math.max(vt, v - (v > 3 ? br : 3.2) * .1) : Math.min(vt, v + .14); s += v * .1; t += .1; } return +t.toFixed(2);
}
export function clearsIn(g, u) {
  const L = LEN(u.type), roll = 2 * (takeRoll(u.type) - .5) / vRot(u.type) + .6, z = u.zones && u.zones[u.zr];
  if (u.halt !== undefined || u.towed || u.ghost) return 99; if (u.phase === 'climb') return 0; if (u.phase === 'takeoff') return roll - u.t; const rx = (at) => { const rw = g.state.objects[u.runway]; return rw ? Math.min(20, rollDelay(g, u, rw, at)) : 0; }; if (u.phase === 'lineup' && u.path) { const k = pathOf(g, u).len - u.s; return roll + .5 + k + rx(k + .3); }
  if (u.phase === 'taxi_out' && u.dep && u.zg === u.zones.length && u.path) { const k = (pathOf(g, u).len - u.s) / 1.4; return roll + 1.2 + k + rx(k + .6); }
  if (u.phase === 'approach' || u.phase === 'flare' || u.phase === 'rollout') { if (!z || u.em === 'tires' || u.em === 'engine') return 99; if (u.occ) return u.phase === 'rollout' ? Math.max(.3, u.occ - (g.x.sim - u.tdT)) : Math.max(0, TD - u.u) / vOn(u.type) + u.occ; const v = u.phase === 'rollout' ? Math.max(1.4, u.speed) : vTd(u.type), slow = u.phase === 'rollout' ? Math.max(0, (v * v - 1.4 * 1.4) / (2 * Math.max(.5, u.brake || 2))) : landRoll(u.type), far = Math.max(0, z.b + L / 2 - (u.phase === 'rollout' ? u.s : 0)), r = Math.min(far, slow); return (u.phase === 'rollout' ? 0 : Math.max(0, TD - u.u) / vOn(u.type)) + r / ((v + 1.4) / 2) + (far - r) / 1.5 + .3; }
  if ((u.phase === 'taxi_in' || u.phase === 'taxi_out') && z && u.zr < u.zg) return (z.b - u.s + L / 2) / 1.3 + .5; return 99;
}
// Seconds until the runway is free of everybody already promised it, as far as (and without) one of them.
export function freeAt(g, rw, me = 0) {
  let t = 0; if (rw.user) { if (rw.user === me) return 0; const u = acById(g, rw.user); if (!u) return 99; t = clearsIn(g, u); }
  if (rw.lu) { const u = acById(g, rw.lu); if (!u) return 99; const c = clearsIn(g, u); t = u.phase === 'taxi_out' && u.dep || u.phase === 'lineup' ? c > 90 ? t + 8 : Math.max(t + Math.min(c, 9), c + .5) : t + 2; }
  for (const id of [rw.next, ...(rw.trail || [])]) { if (!id) continue; if (id === me) return t; const u = acById(g, id); if (!u) continue; const c = clearsIn(g, u), e = etaT(u); t = Math.max(t, e) + (c - e); } return t;
}
// How much worse this runway is for this type than the best one, in knots or so. Small propeller aircraft go for the one into the wind.
// Airliners and jets would rather have the longer runway, with up to 25 knots across it; between two of much the same length the wind decides.
const XW = 25;
// Light ones leave the long runway to the others: they take the shortest one that does, as long as the wind across it is no more than they like.
const LONGER = { c172: 11, pa28: 11, sr22: 9, pa46: 8, be58: 9, pa31: 8, dhc2: 11 }; // knots at most that a long runway counts against them
function lightLoss(g, rw, type) {
  const w = g.state.weather, R = g._rws.filter(r => r === rw || !r.snowed && !r.closed && fitsLen(r, type)), min = Math.min(...R.map(r => r.len)), cap = LONGER[type] ?? 9;
  const at = r => { const a = (w.windDir - rwHdg(r, r.active || 0)) * Math.PI / 180, h = Math.cos(a) * w.windKt, x = Math.abs(Math.sin(a)) * w.windKt; return h * .5 + Math.min(0, h + 3) * 2 - Math.max(0, x - 13) * 1.5 - clamp((r.len - min) / 1.6 - 2, 0, cap); };
  const me = at(rw); let l = 0; for (const r of R) if (r !== rw) l = Math.max(l, at(r) - me); return l;
}
export function windLoss(g, rw, type) {
  if (g._rws.length < 2) return 0; const w = g.state.weather, T = AIRCRAFT[type], big = T.stand !== 'S' || T.engines !== 'prop'; if (!big) return lightLoss(g, rw, type); const at = r => { const a = (w.windDir - rwHdg(r, r.active || 0)) * Math.PI / 180, x = Math.abs(Math.sin(a)) * w.windKt; return [Math.cos(a) * w.windKt, Math.max(0, x - XW)]; };
  const me = at(rw); let l = 0; for (const o of g._rws) { if (o === rw || o.axis === rw.axis || o.snowed || o.closed || !fitsLen(o, type)) continue; const q = at(o), d = o.len - rw.len; l = Math.max(l, big && Math.abs(d) > 3 ? Math.min(0, q[0]) - Math.min(0, me[0]) + (me[1] - q[1]) * 3 + clamp(d / 3, -8, 8) : q[0] - me[0] + (me[1] - q[1])); } return l;
}
// Try to clear one arrival for its approach. Sets ac.hold when it has to wait.
const goingOut = (g, rw) => [rw.user, rw.lu].some(id => { const u = id && acById(g, id); return u && (u.phase === 'takeoff' || u.phase === 'climb' || u.phase === 'lineup' || u.dep && u.zg === u.zones.length); });
export function tryApproach(g, ac) {
  const st = g.state, T = AIRCRAFT[ac.type], S = T.stand, wx = landingMinima(g);
  if (g.x.closed && !ac.emerg) return wait(ac, 'The airport is closed', 'build');
  if (wx.closed && !ac.emerg) return wait(ac, wx.closed);
  const long = g._rws.filter(r => runwayFits(r, ac.type));
  if (!long.length && g._rws.some(r => r.closed && fitsLen(r, ac.type))) return wait(ac, 'The runway it needs is closed', 'build');
  if (!long.length) return wait(ac, g._rws.length ? 'The runway is too short: this type needs ' + T.rwy + ' tiles, ' + rwyFt(T.rwy) : 'There is no runway');
  let rws = long; const tod = st.time % 1440; if (g._night || tod > 1240) { // do not start an approach that would end in the dark: the way in from here, with slowing down for others, at two minutes a second
    rws = long.filter(r => r.lights || ac.emerg || !g._night && tod + 2 * (leadTime(g, ac, r, r.active) + (FAR - 3.2) / vOn(ac.type) / SLOW) + 9 < 1320); if (!rws.length) return wait(ac, 'Runway has no lights for a night landing', 'dark'); }
  if (rws.some(r => r.snowed)) { rws = rws.filter(r => !r.snowed || ac.emerg); if (!rws.length) return wait(ac, 'The runway is closed by snow until it is plowed', 'snow'); }
  if (!ac.emerg) { // the weather now, and as it will be when it gets to the runway
    if (wx.ils) { rws = rws.filter(r => r.ils); if (!rws.length) return wait(ac, 'Weather is below minimums without an ILS'); }
    const due = r => 2 * (leadTime(g, ac, r, r.active) + (FAR - 3.2) / vOn(ac.type)) + 4; if (rws.some(r => shutIn(g, due(r), true))) return wait(ac, 'A thunderstorm will be over the field first'); if (rws.some(r => shutIn(g, due(r), r.ils))) { rws = rws.filter(r => !shutIn(g, due(r), r.ils)); if (!rws.length) return wait(ac, 'Fog will be down before it could land, and no runway has an ILS'); }
  }
  if (!ac.emerg) { const v = valeOf(st), most = v && v.limit; if (most) { const bad = r => facing(g, r) && -Math.cos((st.weather.windDir - rwHdg(r, r.active)) * Math.PI / 180) * st.weather.windKt > most + (T.engines === 'prop' ? 4 : 0); if (rws.some(bad)) { rws = rws.filter(r => !bad(r)); if (!rws.length) return wait(ac, 'Too much tailwind to land up the valley'); } } }
  const Rv = g.x.reserve; if (Rv && Rv.rws.length && !ac.emerg) { rws = rws.filter(r => !Rv.rws.includes(r.id)); if (!rws.length) return wait(ac, 'Runway is closing for construction', 'build'); }
  if (st.man && st.man.on && !ac.emerg) { rws = rws.filter(r => leadTime(g, ac, r, r.active) + (FAR - 3.2) / vOn(ac.type) > promised(g, r)); if (!rws.length) return wait(ac, 'A departure has the runway first', 'runway'); }   // the player has cleared somebody: nobody starts in who would spoil that
  if (ac.show) return showIn(g, ac, rws);
  const fits = g._stands.filter(s => s.linked && standFits(g, s, ac) && !(Rv && Rv.stands.includes(s.id))); let stands = fits.filter(s => canHave(g, s) && roomFor(g, s, ac.type)), bay = null;
  if (stands.length && !ac.emerg) { const l = stands.filter(s => !rampShut(g, s.id)); if (!l.length) return wait(ac, 'The stands are closed by snow until they are plowed', 'snow'); stands = l; }
  // No gate, but one that will come free: land anyway and wait for it on the ground, as long as there is somewhere to stand that is in nobody's way.
  const later = stands.length ? [] : comesFree(g, fits); if (later.length && sim$(g, ac) && roomToWait(g, ac.type)) bay = { bad: ruledOut(g, ac.type) };
  if (!stands.length && !bay) {
    const any = g._stands.some(s => standFits(g, s, ac));
    return wait(ac, any ? (g._stands.some(s => standFits(g, s, ac) && s.linked) ? 'No free ' + (ac.freight && S !== 'S' ? 'cargo stand' : bizJet(ac.type) && rampFor(g, AIRCRAFT[ac.type]) ? 'private ramp' : S === 'S' ? 'light stand' : S === 'M' ? 'standard stand' : 'heavy stand') : 'No stand has a taxi route from the runway') : 'There is no stand for this aircraft', 'stand');
  }
  if (!ac.emerg && g._movers >= g._moveCap + 2) return wait(ac, 'The tower has its hands full', 'tower');
  if (!ac.emerg) rws = forUse(g, rws, 'arr'); let why = null; const all = rws;
  rws = rws.filter(rw => {
    if (rw.turning && !(rw.tail < 9 && g.x.sim - rw.turnT < 24)) { why = why || 'Runway is changing direction with the wind'; return false; }
    if (rw.user || rw.next || rw.lu) { // in trail: its turn comes when the gap ahead of it will have opened by the time it gets there
      const n = (rw.next ? 1 : 0) + (rw.trail ? rw.trail.length : 0), last = acById(g, rw.trail && rw.trail.length ? rw.trail[rw.trail.length - 1] : rw.next || rw.user);
      if (rw.user < 0 || wx.spacing || n > (g._towers > 0 ? TRAIL : 1) || leadTime(g, ac, rw, rw.active) + (FAR - 3.2) / vOn(ac.type) < freeAt(g, rw) + (g._towers > 0 ? MG2 : 2) + (facing(g, rw) && goingOut(g, rw) ? HEAD : 0)) { why = why || (last && (last.phase === 'approach' || last.phase === 'flare') ? 'Spacing behind ' + last.flight + ' for runway ' + rwName(rw) : 'Waiting for runway ' + rwName(rw)); return false; }
    }
    const gap = gapFor(g, rw, ac); if (gap && (rw.lastG === 'a' || rw.user || rw.next) && g.x.sim - ac.readyT < 40 + 2 * (g._gapL || 0) && leadTime(g, ac, rw, rw.active) + (FAR - 3.2) / vOn(ac.type) < freeAt(g, rw) + gap + MG1 + .3) { why = why || 'Leaving a gap for a departure'; return false; }
    return true;
  });
  const open = new Set(rws); if (!rws.length) return wait(ac, why, 'runway'); const xw = all.some(r => r.axis !== all[0].axis); if (all.length > rws.length && g.x.sim - ac.readyT < (xw ? 4 : 15) && !ac.emerg) rws = all.filter(r => open.has(r) || !r.turning && (!xw || !(r.user < 0) && freeAt(g, r) - leadTime(g, ac, r, r.active) - (FAR - 3.2) / vOn(ac.type) < 3)); // is it worth waiting for the nearer of two parallels? Where they lie differently: only for a moment, never while another one stands empty
  if (all.length > 1 && !(ac.noEx && ac.noEx.l.includes(-1)) && !ac.emerg && g.x.sim - ac.readyT < 14) { const w = all.map(r => windLoss(g, r, ac.type)), m = Math.min(...w), too = r => w[all.indexOf(r)] > m + 9; if (rws.some(too)) { rws = rws.filter(r => !too(r)); if (!rws.some(r => open.has(r))) return wait(ac, 'Too much crosswind on the free runway, waiting for ' + rwName(all[w.indexOf(m)]), 'runway'); } }
  let cut = false; if (rws.length > 1 && !(ac.noEx && ac.noEx.l.includes(-1)) && g.x.sim - ac.readyT < 5) { const w = rws.map(r => windLoss(g, r, ac.type)), m = Math.min(...w.filter((_, i) => open.has(rws[i]))); if (m < 90 && (cut = w.some(v => v > m + 2))) rws = rws.filter((r, i) => w[i] <= m + 2); } // the better one, even when that is further to taxi
  // One search from every usable exit of every usable runway to every free stand.
  const R = RAD[S], starts = [], exits = [], no = ac.noEx && g.x.sim - ac.noEx.t < 3 ? ac.noEx.l : null; // ways off the runway that were blocked a moment ago: look at the others
  const own = ac.nv && !ac.emerg ? expects(g, ac) : null, swap = rw => !own || rw === own || !rws.includes(own) ? 0 : open.has(own) ? 12 : 0; // it is lined up for one of them already
  for (const rw of rws) for (const e of landingExits(g, rw, rw.active, ac.type, R)) { e.rw = rw; if (no && no.includes(e.c.t)) continue; exits.push(e); starts.push({ tile: e.c.t, dir: e.c.dir, mode: 0, cost: e.cost + lean(g, rw, 'arr') + (open.has(rw) ? (rw.user ? 2 : 0) : 13) + swap(rw) + Math.min(20, windLoss(g, rw, ac.type) * 3) }); }
  if (!starts.length) { if (no) { delete ac.noEx; return wait(ac, 'Taxiway is taken', 'taxi'); } return wait(ac, 'The runway has no taxiway', 'route'); }
  const plain = new Set(exits.filter(e => !e.back).map(e => e.rw)); for (let i = exits.length - 1; i >= 0; i--) if (exits[i].back && (plain.has(exits[i].rw) || no && !ac.noEx.p && g.x.sim - ac.readyT < 24)) { exits.splice(i, 1); starts.splice(i, 1); } // nobody turns round on a runway that has a way off further on, unless those stay blocked for a while
  if (!starts.length) { delete ac.noEx; return wait(ac, 'Taxiway is taken', 'taxi'); }
  const goals = new Map(), at = new Map();
  for (const s of stands) {
    const e = standEntry(s), pen = standPen(g, s, ac, S), old = at.get(e);
    if (old) old.push({ s, pen }); else at.set(e, [{ s, pen }]);
  }
  for (const [e, l] of at) goals.set(e, dir => { let b = -1; for (const o of l) { const tn = turn8(dir, face8(o.s.rot)); if (tn > 3) continue; const c = o.pen + [0, .4, .7, 4][tn]; if (b < 0 || c < b) b = c; } return b; });
  let res; if (!bay) res = lookingAhead(foresee(g).rel, leadTime(g, ac, rws[0], rws[0].active) + (FAR + TD) / vOn(ac.type), () => route(g, starts, goals, S, Rv ? Rv.rws[0] || 0 : 0)); else {
    for (let n = 0; n < 3; n++) { const q = bayGoals(g, ac.type, later, bay.bad); res = route(g, starts, q.goals, S, Rv ? Rv.rws[0] || 0 : 0); if (!res) break; const b = q.at(res.tile, res.steps[res.steps.length - 1].dir); if (bayWorks(g, ac, b, later)) { bay.b = b; break; } bay.bad.add(b); }
    if (!bay.b) { ac.wtT = g.x.sim + .6; return wait(ac, noGate(g, ac, S) + ', and no room to wait on the ground', 'stand'); }
  }
  if (!res && cut && !no) { ac.noEx = { t: g.x.sim, l: [-1] }; return wait(ac, 'No taxi route from that runway to a free stand', 'runway'); } // then the other one
  if (!res && !bay && plain.size && exits.length && g.x.sim - ac.readyT >= 7) { ac.noEx = { t: no ? ac.noEx.t : g.x.sim, l: [...(no || []), ...exits.map(e => e.c.t)], p: 1 }; return wait(ac, 'Taxiway is taken', 'taxi'); } // every way off further on is shut: roll out, turn round and come back
  if (!res && no) { delete ac.noEx; return wait(ac, 'Taxiway is taken', 'taxi'); }
  if (!res && g._park && g._park.size) { const w = waiters(g).find(a => a.wt); if (w) return wait(ac, w.flight + ' is in the way, waiting for a gate itself', 'taxi'); }
  if (!res) return wait(ac, 'No taxi route from the runway to a free stand', 'route');
  const first = res.steps[0], ex = exits.filter(e => e.c.t === first.t && e.c.dir === first.dir).sort((a, b) => a.cost - b.cost)[0]; if (!open.has(ex.rw)) return wait(ac, why, 'runway'); const last = res.steps[res.steps.length - 1];
  const stand = bay ? null : at.get(res.tile).filter(o => turn8(last.dir, face8(o.s.rot)) < 4).sort((a, b) => a.pen - b.pen)[0].s, out = stand && stand.aircraft ? acById(g, stand.aircraft) : null;
  const pts = [...ex.pts]; for (const k of res.steps) pts.push([...tileC(k.t), R]);
  if (stand && isEven(stand)) pts.splice(pts.length - 1, 1, ...tailIn(stand, last.dir, N).map(p => [...p, R]));
  if (bay) for (const t of bay.b.run.slice(1)) pts.push([...tileC(t), R]); else pts.push(parkPoint(stand, ac.type));
  const wp = corners(pts), c = compilePath(g, wp, ac.type, false), L = LEN(ac.type), an = bothTiles(g, stand, annotate(g, c, 0, c.len, wheelbase(ac.type), ...noseOf(ac.type, c)), c.len, ac.type), z0 = an.zones[0];
  if (!z0) return wait(ac, 'No taxi route from the runway', 'route');
  { // Off on the wrong side of another runway, with that one to cross again on the way in: first see whether the near exit clears, or the other runway comes free.
    const far = !ex.back && an.zones.slice(1).some(z => z.r === ex.rw.id || (st.objects[z.r] || ex.rw).axis !== ex.rw.axis), /* the one beside it does not count: that is what an outer parallel is like */ key = ex.rw.id + '.' + ex.rw.active + ac.type, F = g.x.farIn || (g.x.farIn = {}); if (far && !(no && little(ac))) F[key] = no ? Math.max(F[key] || 0, +(g.x.sim + 15).toFixed(1)) : 1e9; else if (!far && !no) delete F[key];
    if (far && !ac.emerg && g.x.sim - ac.readyT < 25 && (all.length > 1 || no && no.some(t => t >= 0))) { if (cut && !no) ac.noEx = { t: g.x.sim, l: [-1] }; return no ? wait(ac, 'Taxiway is taken', 'taxi') : wait(ac, 'Waiting for a runway with a shorter way in', 'runway'); }
  }
  if (Rv && !ac.emerg && touches(Rv, an)) return wait(ac, 'The way in is closing for construction', 'build');
  if (!ac.emerg && (wayShut(g, an.claims) || an.zones.some(z => st.objects[z.r] && st.objects[z.r].snowed))) return wait(ac, 'The taxiways are closed by snow until they are plowed', 'snow');
  { const no$ = crossesOf(g, ex.rw).length ? mayLand(g, ac, ex.rw, c, -FAR - leadTime(g, ac, ex.rw, ex.rw.active) * vOn(ac.type)) : null; if (no$) return wait(ac, no$, 'runway'); }
  if (no && own && ex.rw !== own && rws.includes(own) && !ac.emerg && little(ac) && g.x.sim - ac.readyT < 13 && windLoss(g, ex.rw, ac.type) > 2.5) return wait(ac, 'Taxiway is taken', 'taxi'); // a light one flies its downwind a little longer for the short runway
  let ws = 0; if (onParked$(g, an.claims)) return wait(ac, 'Taxiway is taken by an aircraft waiting for a gate', 'taxi'); if (bay) { ws = c.len - bay.b.m * STEPS[bay.b.d]; if (ws - L / 2 < an.zones[an.zones.length - 1].b + .3) return wait(ac, noGate(g, ac, S), 'stand'); }
  let end = z0.b; for (let i = 1; i < an.zones.length && an.zones[i].a - end < L + 1.4; i++) end = an.zones[i].b; // no room to stop between two runways: be sure of the far side too
  const pos = arrivalOrder(g, ac, an.claims, end + L + .9);
  if (!pos.ord) ac.noEx = { t: no ? ac.noEx.t : g.x.sim, l: [...(no || []), first.t], p: no && ac.noEx.p || 0 };
  if (!pos.ord) return wait(ac, 'Taxiway is taken: ' + pos.blk.flight + ' is on its way out', 'taxi');
  if (out && pos.ord < out.ord) return wait(ac, 'Waiting for ' + out.flight + ' to leave its stand', 'taxi');
  const wh = bay ? [...new Set([...bay.b.run, ...an.claims.filter(k => k.b > ws - L / 2 - .15).map(k => k.t)])] : null; if (bay && wh.some(t => !bay.b.run.includes(t)) && !bayWorks(g, ac, bay.b, later, wh)) { bay.bad.add(bay.b); return wait(ac, noGate(g, ac, S), 'stand'); } // the long ones cover a tile more behind them
  if (bay && passes(g, ac, wh, pos.ord)) return wait(ac, noGate(g, ac, S), 'stand'); // nobody who still has to come through may be behind it
  // Cleared.
  const rw = ex.rw; ac.hold = null; ac.path = { wp, rev: false }; ac.s = 0; ac.claims = an.claims; ac.zones = an.zones; ac.cg = ac.cr = ac.zr = 0; ac.zg = 1; ac.dep = false; ac.ord = pos.ord;
  enqueue(g, ac, an.claims); flow(g, an.claims); if (stand) { stand.aircraft = ac.id; ac.stand = stand.id; } else { ac.stand = 0; ac.ws = +ws.toFixed(4); ac.wh = wh; ac.we = bay.b.run[bay.b.run.length - 1]; ac.wd = bay.b.d; ac.wt = 0; ac.late = 1; setParked(g); } ac.runway = rw.id; ac.gapd = +gapFor(g, rw, ac).toFixed(1);
  delete ac.dtN; cleared$(g, rw, c); rw.lastG = 'a'; if (rw.next) (rw.trail ||= []).push(ac.id); else if (rw.user) rw.next = ac.id; else rw.user = ac.id;
  ac.phase = 'approach'; ac.cmtT = st.time; ac.rb = !!ex.back; ac.u0 = -FAR - leadTime(g, ac, rw, rw.active) * vOn(ac.type); ac.u = ac.u0; cleared(g, ac, rw); ac.visible = false; delete ac.ease; delete ac.hsT; delete ac.noEx; delete ac.over; delete ac.met; delete ac.slot; delete ac.slotR; delete ac.chk; delete ac.hfrom; delete ac.orb; delete ac.hp; delete ac.dct; delete ac.slow; delete ac.fast; delete ac.askd; if (st.man) came(g, ac); delete ac.vk; delete ac.ld; delete ac.ldT; delete ac.ldR; ac.occ = rollTime(c, ac.type, rw.len, an.zones[0].b); ac.act = rw.active; ac.dq = 0; ac.speed = vTd(ac.type) + 1.4; ac.gear = 1; ac.props = 1; ac.stuck = 0;
  const w = st.weather, gusty = Math.max(0, w.gust - 24) * .004 + (w.kind === 'storm' ? .06 : 0);
  ac.ga = !ac.emerg && st.stats.total.flights > 0 && chance(g, .003 + gusty) ? 1 : 0;
  // Crab into the wind, a few degrees at most.
  const hd = rwAng(rw), wa = (w.windDir - 90) * Math.PI / 180; ac.crab = crabOf(hd, clamp(Math.sin(angDiff(hd, wa)) * w.windKt / 125, -.16, .16));
  ac.hdg = hd + ac.crab; placeAir(rw, ac); return true;
}
// For the airshow: down, off the runway and straight into the line that waits short of the runway it will leave from. No stand comes into it.
function showIn(g, ac, rws) {
  const st = g.state, W = g.x.show, T = AIRCRAFT[ac.type], S = T.stand, R = RAD[S], L = LEN(ac.type), home = W && st.objects[W.rw]; if (!home || home.type !== 'runway' || !runwayFits(home, ac.type)) return wait(ac, 'There is no runway for the show', 'route');
  if (st.aircraft.some(a => a.show && a.id < ac.id && !a.gone && (a.phase === 'inbound' || a.phase === 'hold' || a.phase === 'goaround') && !(g.x.sim - a.readyT > 50))) return wait(ac, 'Waiting for its turn in the show', 'runway'); // the grandest come last
  rws = rws.filter(r => !r.user && !r.next && !r.lu && !r.turning); if (!rws.length || st.aircraft.some(a => a !== ac && a.show && (landingNow(a) || a.phase === 'taxi_out' && a.speed > .05 && a.s < a.zones[0].b + 9))) return wait(ac, 'Waiting for the one in front', 'runway');
  let exits = []; for (const rw of rws) for (const e of landingExits(g, rw, rw.active, ac.type, R)) { e.rw = rw; exits.push(e); } if (!exits.length) return wait(ac, 'The runway has no taxiway', 'route');
  const { goals, bestE } = lineUps(g, ac, [home]); let why = 'No taxi route from the runway to the line', queue = 0;
  if (W.ent === undefined && W.big) { const q = lineUps(g, { type: W.big }, [home]), r = route(g, exits.map(e => ({ tile: e.c.t, dir: e.c.dir, mode: 0, cost: e.cost })), q.goals, 'L', 0) || route(g, exits.map(e => ({ tile: e.c.t, dir: e.c.dir, mode: 0, cost: e.cost })), q.goals, S, 0); W.ent = r ? r.tile : 0; }
  if (W.ent && goals.has(W.ent)) for (const t of [...goals.keys()]) if (t !== W.ent) goals.delete(t); // one line, so one way onto the runway for all of them
  for (const a of st.aircraft) if (a !== ac && a.show && a.phase === 'taxi_out') queue += LEN(a.type) + 1.35;
  for (let n = 0; n < 7 && exits.length; n++) { // it joins at the back: where the line already covers a way off the runway, the next one is tried
    const res = route(g, exits.map(e => ({ tile: e.c.t, dir: e.c.dir, mode: 0, cost: e.cost + (e.rw === home ? 0 : 6) + Math.min(20, windLoss(g, e.rw, ac.type) * 3) })), goals, S, 0); if (!res) break;
    const first = res.steps[0], ex = exits.filter(e => e.c.t === first.t && e.c.dir === first.dir).sort((a, b) => a.cost - b.cost)[0], last = res.steps[res.steps.length - 1], ent = bestE(last.t, last.dir); if (!ex || !ent) break; exits = exits.filter(e => e.c.t !== first.t);
    const pts = [...ex.pts]; for (const k of res.steps) pts.push([...tileC(k.t), R]); pts.push(...ent.pts); const wp = corners(pts), c = compilePath(g, wp, ac.type, false), an = annotate(g, c, 0, c.len, wheelbase(ac.type), ...noseOf(ac.type, c)), z0 = an.zones[0], z1 = an.zones[an.zones.length - 1]; if (!z0 || z1 === z0 || z1.r !== home.id) continue;
    let end = z0.b; for (let i = 1; i < an.zones.length - 1 && an.zones[i].a - end < L + 1.4; i++) end = an.zones[i].b; if (noseAt(z1) - .12 - queue - L < end + .8 || onParked$(g, an.claims) || runwayNeederAhead(g, ac, an.claims, end + L + .9)) { why = 'The line on the taxiway is full'; continue; }
    const rw = ex.rw; ac.hold = null; ac.path = { wp, rev: false }; ac.s = 0; ac.claims = an.claims; ac.zones = an.zones; ac.cg = ac.cr = ac.zr = 0; ac.zg = 1; ac.dep = false; ac.ord = ++g.x.ord; enqueue(g, ac, an.claims); flow(g, an.claims); ac.stand = 0; ac.runway = rw.id; ac.gapd = 0; ac.out = { rw: home.id, line: ent.back ? Math.max(ent.line, ent.q) : ent.line };
    cleared$(g, rw, c); rw.lastG = 'a'; rw.user = ac.id; ac.phase = 'approach'; ac.cmtT = st.time; ac.rb = !!ex.back; ac.u0 = -FAR - leadTime(g, ac, rw, rw.active) * vOn(ac.type); ac.u = ac.u0; cleared(g, ac, rw); ac.visible = false; for (const k of ['ease', 'hsT', 'noEx', 'over', 'met', 'slot', 'slotR', 'chk', 'hfrom', 'orb', 'hp', 'dct', 'slow', 'vk', 'ld', 'ldT', 'ldR', 'dtN']) delete ac[k];
    ac.occ = rollTime(c, ac.type, rw.len, an.zones[0].b); ac.act = rw.active; ac.dq = 0; ac.speed = vTd(ac.type) + 1.4; ac.gear = 1; ac.props = 1; ac.stuck = 0; ac.ga = 0; ac.crab = 0; ac.hdg = rwAng(rw); placeAir(rw, ac); return true;
  } return wait(ac, why, 'taxi');
}
// Every taxiway tile somebody in the show may come over, from any way off any runway to the line: the tents stay clear of those.
export function showWays(g, home, type) {
  const out = new Set(), gr = graphOf(g), S = AIRCRAFT[type].stand, { goals } = lineUps(g, { type }, [home]); if (!goals.size) return null;
  for (const rw of g._rws) for (const c of gr.conns[rw.id] || []) { out.add(c.t); for (let d = 0; d < 8; d += 2) { if (turn8(d, c.dir) > 2) continue; const r = route(g, [{ tile: c.t, dir: d, mode: 0, cost: 0 }], goals, S, 0); if (r) for (const k of r.steps) out.add(k.t); } }
  return out;
}
const noGate = (g, ac, S) => 'No free ' + (ac.freight && S !== 'S' ? 'cargo stand' : bizJet(ac.type) && rampFor(g, AIRCRAFT[ac.type]) ? 'private ramp' : S === 'S' ? 'light stand' : S === 'M' ? 'standard stand' : 'heavy stand');
const sim$ = (g, ac) => !(ac.wtT > g.x.sim), canHave = (g, s) => { if (!s.aircraft) return true; const x = acById(g, s.aircraft); return !!x && x.phase === 'pushback' && x.stage >= 1 && x.stand === s.id; }; // empty, or being pushed back from right now
// Places looked at lately that will not do, so that the next try looks further along. Forgotten when somebody else waits, when something is built, and after a while.
function ruledOut(g, type) { const k = [g.state.mapRev, g._park ? [...g._park.keys()].join() : '', LEN(type).toFixed(1), g._rws.map(r => r.active).join('')].join('|'), t = g.x.sim; let e = g.x.ruled; if (!e || e.k !== k || t - e.t > 20) e = g.x.ruled = { k, t, s: [] }; const id = b => b.t * 8 + b.d; return { has: b => e.s.includes(id(b)), add: b => { e.s.push(id(b)); } }; }
const comesFree = (g, l) => l.filter(s => { const x = acById(g, s.aircraft); return x && x.phase !== 'stored' && x.phase !== 'approach' && !x.lost; });
// Anybody who comes later in the order and still needs these tiles?
const passes = (g, ac, tiles, ord) => tiles.some(t => { const q = g._q.get(t); return q && q.some(e => e.id !== ac.id && ordOf(g, e.id) > ord); });
// Sure of it: with this bay taken everybody at a stand can still get out, it can get on to any gate it is waiting for, and so can the others who wait.
function bayWorks(g, ac, b, later, tiles = b.run) {
  const was = g._park; if (!reaches(g, b, ac.type, later, ac.id)) return false; const P = g._park = new Map(was || []); for (const t of tiles) P.set(t, ac.id);
  try {
    for (const w of waiters(g)) { const to = comesFree(g, g._stands.filter(s => s.linked && standFits(g, s, w))), e = w.wh[0]; if (e === undefined || !reaches(g, { run: [w.we], d: w.wd }, w.type, to, w.id)) return false; }
    for (const s of g._stands) { const x = s.aircraft && acById(g, s.aircraft); if (!x || !s.linked || x.phase === 'pushback' || x.phase === 'stored') continue; const [px, py] = x.phase === 'turnaround' ? [x.x, x.y] : parkPoint(s, x.type), rws = forUse(g, g._rws.filter(r => runwayFits(r, x.type)), 'dep'); if (rws.length && !planOut(g, x.type, s, px, py, rws, 0)) return false; }
    return true;
  } finally { g._park = was; }
}
// One lands, one leaves: how many departures will be at this runway by the time another arrival could be down, less the gaps already kept for them.
const rollOf = t => 2 * (takeRoll(t) - .5) / vRot(t) + 1.2, usedGap = (g, rw) => { let b = null; for (const a of g.state.aircraft) if (a.phase === 'approach' && a.runway === rw.id && a.gapd && (!b || a.u > b.u)) b = a; if (b) b.gapd = 0; }; // somebody has gone through it
function gapFor(g, rw, ac) {
  if (roleOf(g, rw) === 'arr' && g._rws.length > 1 || ac.emerg) return 0; const t0 = g.x.sim, t = freeAt(g, rw) + 1; let n = 0, d = null, far = 1e9; const G = []; for (const a of g.state.aircraft) { if (a.phase === 'approach') { if (a.runway === rw.id && a.gapd) G.push(a.gapd); } else if ((a.phase === 'taxi_out' || a.phase === 'taxi_in') && !a.wt && a.zg < a.zones.length && a.zones[a.zg].r === rw.id && rw.user !== a.id && rw.lu !== a.id && (a.zones[a.zg].a - a.s) / 1.5 < t && a.zones[a.zg].a - a.s < 6) { n++; const k = a.zsk > 0 && a.zrw === rw.id && t0 - a.zseen < .35 ? -1e6 + a.zreq : a.zones[a.zg].a - a.s; if (k < far) { far = k; d = a; } } } if (!d) return 0; const late = d.zreq && d.zrw === rw.id && t0 - d.zseen < .35 ? clamp((t0 - d.zreq - 45) * .35, 0, 24) : 0; g._gapL = late; const w = late + (d.dep && d.zg === d.zones.length - 1 ? rollOf(d.type) + clamp((pathOf(g, d).len - Math.max(d.s, d.zones[d.zg].a)) / 1.32 - 4.5, 0, 14) : 3); /* with the time to backtrack to the end, and more the longer it has been waiting: landings that take their time eat up the gap */ for (const x of G) if (x > w - .3) n--; return n > 0 ? w : 0; // a gap kept for a little one is no use to a big one; // the seconds it needs
}
// A stand two tiles wide is entered between two taxi tiles: whoever goes in or out needs both.
function bothTiles(g, s, an, len, type) {
  if (!s || !isEven(s)) return an; const [x, y] = tailPoint(s), [px, py] = parkPoint(s, type), at = len === undefined ? 0 : len - Math.hypot(px - x, py - y); for (const t of tailTiles(s, N)) if (g.state.ground[t] === G.TAXI && !an.claims.some(c => c.t === t)) { const e = len === undefined ? { t, a: 0, b: 0, d: face8(s.rot) } : { t, a: +(at - .6).toFixed(3), b: +(at + .6).toFixed(3), d: face8(s.rot) }; let k = an.claims.length; if (len !== undefined) while (k > 0 && an.claims[k - 1].a > e.a) k--; an.claims.splice(k, 0, e); } return an;
}
function flow(g, claims) { for (const c of claims) g.x.flow[c.t] = c.d; } // remembered so that later routes keep to the same circulation
function wait(ac, why, kind) { ac.hold = why; ac.why = kind || 'wx'; return false; }
function placeAir(rw, ac) { const p = rwPoint(rw, qToP(rw, ac.u + (ac.dq || 0), ac.act)); ac.x = p[0]; ac.y = p[1]; const d = TD - ac.u; ac.z = d > 0 ? SLOPE * (Math.sqrt(d * d + .64) - .8) : 0; }

// ---- departures --------------------------------------------------------------------------------
// What a runway's traffic is worth in tiles of taxiing: everybody in the queue takes a turn, and landings take turns in between.
const TURN_Q = 18; const queueCost = (g, rw) => (g._depLoad.get(rw.id) || 0) * TURN_Q + (g._arrLoad.get(rw.id) || 0) * 8 + (blocked(g, rw) ? 70 : 0);
// Parallel runways can be split: one for landings, one for departures. The player can say so for each runway (use: 'arr', 'dep' or 'mix'),
// otherwise the tower does it by itself when it gets busy, as a preference and not a rule.
export const roleOf = (g, rw) => rw.use === 'arr' || rw.use === 'dep' ? rw.use : rw.use === 'mix' || !g.x.split ? '' : g.x.split.arr === rw.id ? 'arr' : g.x.split.dep === rw.id ? 'dep' : '';
const forUse = (g, rws, want) => { const no = want === 'arr' ? 'dep' : 'arr', l = g.x.both === want[0] ? rws : rws.filter(r => r.use !== no); return l.length ? l : rws; }; // the player's word holds as long as another runway will do and nothing piles up
// What it costs, in tiles of taxiing, to use the runway that has the other job: a little, a lot while both kinds of traffic queue (g.x.pack), next to nothing
// while its own kind alone is piling up.
export const lean = (g, rw, want) => { const r = roleOf(g, rw); return !r || r === want ? 0 : g.x.both === want[0] ? 4 : g.x.pack ? 40 : 14; };
// Every way onto these runways, as goals for the route search. bestE: the best line-up from a taxiway tile, arriving that way.
// Who departs from where. Two or three squares from the threshold is the full length (`mid` is 0). From further along everybody taxies to the end, and backtracks on
// the runway where no taxiway goes there. Only trainers and light twins take an intersection, and only with a line at the runway or with nobody about at all.
const LIGHT = new Set(['c172', 'pa28', 'sr22', 'be58', 'pa31']);
function lineUps(g, ac, rws, round = false) {
  const R = RAD[AIRCRAFT[ac.type].stand], goals = new Map(), gr = graphOf(g), info = new Map();
  for (const rw of rws) { const n = g._depLoad.get(rw.id) || 0, free = LIGHT.has(ac.type) && (n > 2 || !n && !g._arrLoad.get(rw.id)), load = queueCost(g, rw) + lean(g, rw, 'dep') + (l => l > 9 ? 130 : Math.min(24, l * 3))(windLoss(g, rw, ac.type)), E = gr.conns[rw.id].map(c => [c, departEntry(rw, depEnd(g, rw), ac.type, c, R, !free)]), plain = !round && E.some(([, e]) => !e.back); for (const [c, e] of E) { if (plain && e.back) continue; e.cost += load + (e.mid ? 6 : 0); e.rw = rw; e.c = c; const l = info.get(c.t); if (l) l.push(e); else info.set(c.t, [e]); } }
  const bestE = (t, dir) => { let b = null; for (const e of info.get(t)) if (turn8(dir, e.c.dir) !== 0 && (!b || e.cost < b.cost)) b = e; return b; };
  for (const t of info.keys()) goals.set(t, dir => { const b = bestE(t, dir); return b ? b.cost + (turn8(dir, b.c.dir) === 1 ? 4 : 0) : -1; });
  return { goals, bestE };
}
// Standing in line while another runway has less to do: the tower offers it. The clearance order does not change, so nothing can lock up:
// the new route is only given if nobody behind us already stands on it.
function changeRunway(g, ac) {
  const T = AIRCRAFT[ac.type], st = g.state, L = LEN(ac.type), h = L / 2; ac.askT = g.x.sim; if (ac.chg || ac.ds !== undefined || ac.zr < ac.zg || ac.zones.length !== 1 && ac.zg > 0 || g.x.reserve) return false; const old = st.objects[ac.runway]; if (!old || old.user === ac.id || old.lu === ac.id || old.next === ac.id) return false;
  const rws = forUse(g, g._rws.filter(r => runwayFits(r, ac.type) && !r.snowed && !r.turning), 'dep').filter(r => r !== old); if (!rws.length) return false;
  const c0 = pathOf(g, ac), left = c0.len - ac.s; let ahead = 0; for (const a of st.aircraft) if (a !== ac && a.runway === old.id && (a.phase === 'lineup' || (a.phase === 'taxi_out' && pathOf(g, a) && pathOf(g, a).len - a.s < left))) ahead++;
  if (!ahead && !(g._arrLoad.get(old.id) > 1) && !blocked(g, old) && !(ac.stuck > 25)) return false; const now = left + Math.min(60, ac.stuck) + (blocked(g, old) ? 70 : 0) + ahead * 20 + (g._arrLoad.get(old.id) || 0) * 10;
  const ux = Math.cos(ac.hdg), uy = Math.sin(ac.hdg), dirNow = dir8(ux, uy), held = ac.claims.slice(ac.cr, ac.cg); if (Math.abs(angDiff(ac.hdg, ang8(dirNow))) > .06) return false; let T0 = -1, f0 = 0;
  for (const c of held) { const [x, y] = tileC(c.t), f = (x - ac.x) * ux + (y - ac.y) * uy, l = Math.abs((x - ac.x) * uy - (y - ac.y) * ux); if (l < .1 && f > h - .7 && (T0 < 0 || f < f0)) { T0 = c.t; f0 = f; } } if (T0 < 0) return false;
  const S = T.stand, R = RAD[S], { goals, bestE } = lineUps(g, ac, rws), res = route(g, [{ tile: T0, dir: dirNow, mode: 0, cost: f0 }], goals, S, 0); if (!res || res.cost + 4 > now || (f0 < .15 && res.steps[1] && res.steps[1].dir !== dirNow)) return false;
  const last = res.steps[res.steps.length - 1], ent = bestE(last.t, last.dir); if (ent.back) return false; const s0 = h + .9, pts = [[ac.x - ux * s0, ac.y - uy * s0]]; for (const k of res.steps) pts.push([...tileC(k.t), R]); pts.push(...ent.pts);
  const wp = corners(pts), c = compilePath(g, wp, ac.type, false), an = annotate(g, c, s0 - h - .1, c.len, wheelbase(ac.type), ...noseOf(ac.type, c)), have = new Set(held.map(k => k.t)); if (!an.zones.length || onParked$(g, an.claims)) return false;
  for (const l of st.aircraft) if (landingNow(l)) { const e = exitEnd(l); if (l.claims.some(c => c.a <= e && !have.has(c.t) && an.claims.some(k => k.t === c.t))) return false; } // not into the way off the runway of somebody who is landing
  for (const k of an.claims) if (!have.has(k.t)) { const q = g._q.get(k.t); if (q) for (const e of q) { if (e.id === ac.id) continue; const o = acById(g, e.id); if (o && (o.ord > ac.ord ? holdsAny(o, new Set([k.t])) || landingNow(o) : turn8(e.d, k.d) > 2)) return false; } }
  const keep = new Set(an.claims.map(k => k.t)); for (const k of held) if (!keep.has(k.t)) { const [x, y] = tileC(k.t); if (Math.hypot(x - ac.x, y - ac.y) < h + .8) an.claims.unshift({ t: k.t, a: 0, b: +(s0 + .1).toFixed(3), d: k.d }); }
  const all = new Set(an.claims.map(k => k.t)); for (const k of ac.claims) if (!all.has(k.t)) releaseTile(g, ac, k.t);
  ac.path = { wp, rev: false }; ac.s = s0; ac.claims = an.claims; ac.zones = an.zones; ac.cg = ac.cr = ac.zg = ac.zr = 0; enqueue(g, ac, an.claims); for (let i = an.claims.length - 1; i >= 0; i--) setDir(g, ac, an.claims[i].t, an.claims[i].d); while (ac.cg < ac.claims.length && have.has(ac.claims[ac.cg].t)) ac.cg++; flow(g, an.claims);
  g._depLoad.set(old.id, Math.max(0, (g._depLoad.get(old.id) || 1) - 1)); g._depLoad.set(ent.rw.id, (g._depLoad.get(ent.rw.id) || 0) + 1); ac.runway = ent.rw.id; ac.act = depEnd(g, ent.rw); ac.line = ent.line; ac.zreq = 0; ac.stuck = 0; ac.hold = null; ac.chg = 1; { const x = ac.x, y = ac.y; ac.fix = null; settle(ac, pathOf(g, ac)); ac.fix = [x - ac.x, y - ac.y, s0]; ac.x = x; ac.y = y; } /* ease onto the new line */ g.debug.changed = (g.debug.changed || 0) + 1; return true;
}
// Standing nose to nose with somebody's way out, or behind a long wait: is there another way round to the same gate, or to a runway, that gets it there
// sooner, waits and all? It keeps its place in the order, so it may only take pavement that nobody behind it in the order is on already.
function detour(g, ac) {
  if (ac.ds !== undefined || ac.wh || ac.ws !== undefined || ac.ghost || ac.towed || ac.halt !== undefined || ac.zr < ac.zg || (ac.dtN || 0) >= 3 || (ac.dtT || 0) > g.x.sim || g.x.reserve || g._park) return false; ac.dtT = g.x.sim + 2.5; const dep = ac.phase === 'taxi_out', st = g.state, T = AIRCRAFT[ac.type], S = T.stand, L = LEN(ac.type), h = L / 2;
  const c0 = ac.claims[ac.cg]; if (!c0 || atHead(g, ac, c0.t)) return false; const stand = dep ? null : st.objects[ac.stand]; if (!dep && (!stand || ac.shift)) return false; if (dep && ac.runway) { const rw = st.objects[ac.runway]; if (rw && (rw.user === ac.id || rw.lu === ac.id || rw.next === ac.id)) return false; }
  const ux = Math.cos(ac.hdg), uy = Math.sin(ac.hdg), dirNow = dir8(ux, uy), held = ac.claims.slice(ac.cr, ac.cg); if (Math.abs(angDiff(ac.hdg, ang8(dirNow))) > .06) return false; let T0 = -1, f0 = 0;
  for (const c of held) { const [x, y] = tileC(c.t), f = (x - ac.x) * ux + (y - ac.y) * uy, l = Math.abs((x - ac.x) * uy - (y - ac.y) * ux); if (l < .1 && f > h - .7 && (T0 < 0 || f < f0)) { T0 = c.t; f0 = f; } } if (T0 < 0) return false;
  let goals, bestE = null; if (dep) { const rws = forUse(g, g._rws.filter(r => runwayFits(r, ac.type) && !r.snowed && !r.turning), 'dep'); if (!rws.length) return false; ({ goals, bestE } = lineUps(g, ac, rws)); } else goals = new Map([[standEntry(stand), dir => { const tn = turn8(dir, face8(stand.rot)); return tn > 3 ? -1 : [0, .4, .7, 4][tn]; }]]);
  const R = RAD[S], res = lookingAhead(foresee(g, null, ac.id).rel, 0, () => route(g, [{ tile: T0, dir: dirNow, mode: 0, cost: f0 }], goals, S, 0)); if (!res || f0 < .15 && res.steps[1] && res.steps[1].dir !== dirNow || res.steps.length > 1 && hairpin(res, dirNow, L)) return false;
  const last = res.steps[res.steps.length - 1], ent = dep ? bestE(last.t, last.dir) : null; if (dep && (!ent || ent.back)) return false; const s0 = h + .9, pts = [[ac.x - ux * s0, ac.y - uy * s0]]; for (const k of res.steps) pts.push([...tileC(k.t), R]); if (dep) pts.push(...ent.pts); else { if (isEven(stand)) pts.splice(pts.length - 1, 1, ...tailIn(stand, last.dir, N).map(p => [...p, R])); pts.push(parkPoint(stand, ac.type)); }
  const wp = corners(pts), c = compilePath(g, wp, ac.type, false), an0 = annotate(g, c, s0 - h - .1, c.len, wheelbase(ac.type), ...noseOf(ac.type, c)), an = dep ? an0 : bothTiles(g, stand, an0, c.len, ac.type), have = new Set(held.map(k => k.t)); if (dep && !an.zones.length || onParked$(g, an.claims)) return false;
  for (const k of an.claims) if (!have.has(k.t)) { const q = g._q.get(k.t); if (q) for (const e of q) { if (e.id === ac.id) continue; const o = acById(g, e.id); if (o && (o.ord > ac.ord ? holdsAny(o, new Set([k.t])) || landingNow(o) : holdsAny(o, new Set([k.t])) && turn8(e.d, k.d) > 2)) return false; } }
  const keep = new Set(an.claims.map(k => k.t)); for (const k of held) if (!keep.has(k.t)) { const [x, y] = tileC(k.t); if (Math.hypot(x - ac.x, y - ac.y) < h + .8) an.claims.unshift({ t: k.t, a: 0, b: +(s0 + .1).toFixed(3), d: k.d }); }
  let cg = 0; while (cg < an.claims.length && have.has(an.claims[cg].t)) cg++; if (foresee(g, { id: ac.id, ord: ac.ord, claims: an.claims, zones: an.zones, s: s0, cg }).cost > foresee(g).cost - 2.5) return false;
  const was = { path: ac.path, s: ac.s, claims: ac.claims, zones: ac.zones, cg: ac.cg, cr: ac.cr, zg: ac.zg, zr: ac.zr }, put = o => { for (const k of ac.claims.slice(ac.cr)) releaseTile(g, ac, k.t); Object.assign(ac, o); enqueue(g, ac, ac.claims.slice(ac.cr)); for (let i = ac.claims.length - 1; i >= ac.cr; i--) setDir(g, ac, ac.claims[i].t, ac.claims[i].d); };
  put({ path: { wp, rev: false }, s: s0, claims: an.claims, zones: an.zones, cg, cr: 0, zg: 0, zr: 0 }); if (shutsLanding(g)) { put(was); return false; }
  flow(g, an.claims); ac.dtN = (ac.dtN || 0) + 1; ac.stuck = 0; ac.hold = null; if (dep) { if (ent.rw.id !== ac.runway) { g._depLoad.set(ac.runway, Math.max(0, (g._depLoad.get(ac.runway) || 1) - 1)); g._depLoad.set(ent.rw.id, (g._depLoad.get(ent.rw.id) || 0) + 1); } ac.runway = ent.rw.id; ac.act = depEnd(g, ent.rw); ac.line = ent.line; ac.zreq = 0; }
  { const x = ac.x, y = ac.y; ac.fix = null; settle(ac, pathOf(g, ac)); ac.fix = [x - ac.x, y - ac.y, s0]; ac.x = x; ac.y = y; } g.debug.detours = (g.debug.detours || 0) + 1; return true;
}
// By way of a de-ice bay: to its near end, straight through, and on to the runway from there. Never over the same piece of taxiway twice.
function through(g, bay, from, goals, S, avoid) {
  const { T, d } = bay, A = route(g, from, new Map([[T[0], dir => turn8(dir, d) < 2 ? 0 : -1]]), S, avoid); if (!A || A.steps.length < 3 || A.steps[A.steps.length - 1].mode || A.steps[A.steps.length - 2].mode) return null;
  const B = route(g, [{ tile: T[2], dir: d, mode: 0, cost: 0 }], goals, S, avoid); if (!B) return null; const on = new Set(A.steps.map(s => s.t)); if (on.has(T[1]) || B.steps.some(s => on.has(s.t) || s.t === T[1])) return null;
  return { ...B, steps: [...A.steps, { ...B.steps[0], t: T[1], dir: d, mode: 0 }, ...B.steps], cost: A.cost + B.cost + 2 };
}
function planOut(g, type, stand, X, Y, rws, avoid, bay = null, to = null, look = 0, me = 0) { // the push and the taxi from this stand to one of these runways
  const S = AIRCRAFT[type].stand, R = RAD[S]; let { goals, bestE } = to || lineUps(g, { type }, rws);
  const fw = !!stand.par, e0 = fw ? ahead(stand) : standEntry(stand), from = [{ tile: e0, dir: face8(stand.rot), mode: fw ? 0 : 1, cost: 0 }]; /* off a GA ramp it rolls straight on, without a tug */ let res = bay ? through(g, bay, from, goals, S, avoid) : look ? lookingAhead(foresee(g, null, me).rel, 2, () => route(g, from, goals, S, avoid), stand.id) : route(g, from, goals, S, avoid);
  if (!res && !bay && !to && !g._park) { ({ goals, bestE } = lineUps(g, { type }, rws, true)); res = route(g, from, goals, S, avoid); }
  if (!res) return null;
  // Split into the push and the taxi.
  const k = res.steps.findIndex(s => !s.mode); if (to && k < 1 && !fw) return null; const rev = res.steps.slice(0, k), fwd = res.steps.slice(k), P1 = [[X, Y]];
  for (const s of rev) P1.push([...tileC(s.t), R]); if (isEven(stand) && P1.length > 1) { const n = rev[1], back = n ? dir8((rev[0].t % N) - (n.t % N), ((rev[0].t / N) | 0) - ((n.t / N) | 0)) : (face8(stand.rot) + 1) & 7; P1.splice(1, 1, ...tailIn(stand, back, N).reverse().map(p => [...p, R])); }
  if (rev.length > 1) { const a = tileC(rev[rev.length - 2].t), b = tileC(rev[rev.length - 1].t), h = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / h, dy = (b[1] - a[1]) / h; P1.push([b[0] + dx * EXT[S], b[1] + dy * EXT[S], R]); }
  if (fw) { const [dx, dy] = D8[face8(stand.rot)]; P1.push([X - dx * .02, Y - dy * .02]); } const wp1 = corners(P1), end = fw ? [X, Y] : wp1[wp1.length - 1], lastStep = fwd[fwd.length - 1], ent = bestE(lastStep.t, lastStep.dir); if (!ent) return null;
  const P2 = [[end[0], end[1]]]; for (const s of fwd) { const c = tileC(s.t); if (P2.length === 1 && fwd.length > 1 && (isEven(stand) || rev.length && turn8(rev[rev.length - 1].dir, fwd[1].dir) > 2) && Math.hypot(c[0] - end[0], c[1] - end[1]) < .6) continue; // turned round by the tug: it leaves from where it stands
    P2.push([...c, R]); } P2.push(...ent.pts);
  const wp2 = corners(P2), c1 = compilePath(g, wp1, type, true), c2 = compilePath(g, wp2, type, false), L = LEN(type);
  const a1 = fw ? { claims: [], zones: [] } : bothTiles(g, stand, annotate(g, c1, 0, c1.len + L / 2 + .1, wheelbase(type), ...noseOf(type, c1)), undefined, type), a2 = to ? bothTiles(g, ent.stand, annotate(g, c2, -(L / 2 + .15), c2.len, wheelbase(type), ...noseOf(type, c2)), c2.len, type) : annotate(g, c2, -(L / 2 + .15), c2.len, wheelbase(type), ...noseOf(type, c2));
  if (fw) { const b = standEntry(stand); a2.claims = a2.claims.filter(c => c.t !== b); }
  for (const c of a2.claims) if (c.a < L / 2 + .15 && !a1.claims.some(k => k.t === c.t)) a1.claims.push({ t: c.t, a: 0, b: 0, d: c.d }); // room for the nose once the tug has turned it
  if (!fw) { // turned round on the spot, it sweeps nose and tail over more than the line it leaves on: that room is asked for too
    const d = sweep(type), h0 = chord(c1, c1.len, d, true), da = angDiff(chord(c2, 0, d, false), h0), n = Math.ceil(Math.abs(da) / .12), have = new Set(a1.claims.map(c => c.t)); pointAt(c1, c1.len, A2); const [ex, ey] = A2, dd = a2.claims.length ? a2.claims[0].d : 0;
    if (Math.abs(da) > .6) for (const sg of Math.abs(da) > 3 ? [1, -1] : [1]) for (let i = 0; i <= n; i++) for (let u = -L / 2; u <= L / 2 + .01; u += L / 8) { const h = h0 + sg * da * i / n, x = Math.floor(ex + Math.cos(h) * u), y = Math.floor(ey + Math.sin(h) * u); if (x < 0 || y < 0 || x >= N || y >= N) continue; const t = y * N + x; if (g.state.ground[t] === G.TAXI && !have.has(t)) { have.add(t); a1.claims.push({ t, a: 0, b: 0, d: dd }); } }
  }
  let ds; if (bay) { const [x, y] = tileC(bay.T[1]); let b = .3; for (let s = L; s < c2.len; s += .04) { pointAt(c2, s, A2); const d = Math.hypot(A2[0] - x, A2[1] - y); if (d < b) { b = d; ds = s; } } if (ds === undefined || a2.zones.some(z => ds + L / 2 > z.a - .5 && ds - L / 2 < z.b + .5)) return null; } // where it stops to be sprayed: clear of any runway
  return onParked$(g, a1.claims) || onParked$(g, a2.claims) ? null : { wp1, wp2, a1, a2, ent, ds, cost: res.cost };
}
// From one stand to another without flying: an aircraft of the player's own airline going to its hangar for the night, or out of it to a gate.
// It is pushed back, taxies like an arrival and parks. The place it goes to is kept for it from the start. Returns false when it cannot go now.
export function tryShift(g, ac, stands) {
  const T = AIRCRAFT[ac.type], S = T.stand, st = g.state, from = st.objects[ac.stand], Rv = g.x.reserve; if (!from || g._movers >= g._moveCap || !standLinked(g, from)) return false; stands = stands.filter(s => s !== from && s.linked && !s.aircraft && !s.shut && !(Rv && Rv.stands.includes(s.id))); if (!stands.length) return false;
  const at = new Map(), goals = new Map(); for (const s of stands) { const e = standEntry(s), pen = isHangar(s) ? 0 : standPen(g, s, ac, S), l = at.get(e); if (l) l.push({ s, pen }); else at.set(e, [{ s, pen }]); }
  const best = (l, dir) => { let b = null, c0 = -1; for (const o of l) { const tn = turn8(dir, face8(o.s.rot)); if (tn > 3) continue; const c = o.pen + [0, .4, .7, 4][tn]; if (!b || c < c0) { b = o.s; c0 = c; } } return b && { s: b, c: c0 }; };
  for (const [e, l] of at) goals.set(e, dir => { const b = best(l, dir); return b ? b.c : -1; });
  const plan = planOut(g, ac.type, from, ac.x, ac.y, [], Rv ? Rv.rws[0] || 0 : 0, null, { goals, bestE: (t, dir) => { const b = at.has(t) && best(at.get(t), dir); return b ? { stand: b.s, pts: [parkPoint(b.s, ac.type)] } : null; } }); if (!plan) return null;
  const { wp1, wp2, a1, a2, ent } = plan; if (Rv && !Rv.orders && (touches(Rv, a1) || touches(Rv, a2)) || headOnAhead(g, ac, a2.claims, 7) || g._arrWait && a2.claims.some(c => g._arrWait.includes(c.t))) return false;
  ac.hold = null; ac.path = { wp: wp1, rev: true }; if (st.objects[ac.stand].par) ac.path.fw = 1; ac.s = 0; ac.claims = a1.claims; ac.zones = a1.zones; ac.cg = ac.cr = ac.zg = ac.zr = 0; ac.ord = ++g.x.ord; ac.psT = g.x.sim; ac.chg = 0; delete ac.yl; delete ac.dtN; ac.fix = null; delete ac.ds; delete ac.dz; delete ac.bay; ac.db = false; ac.dep = false;
  ac.nx = { wp: wp2, claims: a2.claims, zones: a2.zones, line: 0, to: ent.stand.id }; enqueue(g, ac, a1.claims); enqueue(g, ac, a2.claims); flow(g, a2.claims); ent.stand.aircraft = ac.id; ac.shift = ent.stand.kind === 'base' ? 'in' : 'out';
  ac.runway = 0; ac.phase = 'pushback'; ac.stage = 0; ac.t = 0; ac.stuck = 0; ac.speed = 0; attachTug(g, ac); return true;
}
// Is there a de-ice bay on the way from its stand to a runway it can use? Asked while it is still being loaded, so that a truck can come in time if not.
export function bayWay(g, ac) {
  const stand = g.state.objects[ac.stand], rws = stand ? forUse(g, g._rws.filter(r => runwayFits(r, ac.type) && !r.snowed), 'dep') : []; if (!rws.length || ways(g).some(w => planOut(g, ac.type, stand, ac.x, ac.y, rws, 0, w))) return true;
  const day = Math.floor(g.state.time / 1440); if (g.x.bayDay !== day) { g.x.bayDay = day; g.log('warn', 'The de-ice bay is not on the way to runway ' + rwName(rws[0]) + ' for ' + ac.flight + '. Trucks will spray at the stand instead.'); } return false;
}
export function tryDeparture(g, ac) {
  const T = AIRCRAFT[ac.type], S = T.stand, st = g.state, stand = st.objects[ac.stand]; if (!stand) return wait(ac, 'Lost its stand', 'route'); if (g.x.hush && st.time > g.x.hush.from + 130 && !ac.emerg) return wait(ac, 'Leaves after the airshow', 'show');
  const wx = landingMinima(g); if (wx.storm) return wait(ac, 'Ground stop: thunderstorm over the field'); if (shutIn(g, 16, true)) return wait(ac, 'Ground stop: a thunderstorm is nearly here');
  if (g._movers >= g._moveCap) return wait(ac, stand.par ? 'Waiting for the tower to let it taxi' : 'Waiting for the tower to call pushback', 'tower');
  const fit = g._rws.filter(r => runwayFits(r, ac.type)); if (!fit.length && g._rws.some(r => r.closed && fitsLen(r, ac.type))) return wait(ac, 'The runway it needs is closed', 'shut'); if (!fit.length) return wait(ac, g._rws.length ? 'The runway is too short to leave from' : 'There is no runway to leave from', 'route');
  const Rv = g.x.reserve, open = fit.filter(r => !r.snowed); if (!open.length) return wait(ac, 'The runway is closed by snow until it is plowed', 'snow'); let able = Rv ? open.filter(r => !Rv.rws.includes(r.id)) : open; if (!able.length) { if (Rv.orders) able = open; else return wait(ac, 'Runway is closing for construction', 'build'); } // the crews let everybody out who has no other way
  const rws = forUse(g, able, 'dep').filter(r => !r.turning); if (!rws.length) return wait(ac, 'Runway is changing direction with the wind', 'runway');
  if (!standLinked(g, stand)) return wait(ac, 'No taxi route to a runway', 'route');
  if (ac.kind === 'visitor' && g._rws.length === 1 && g.x.sim - ac.readyT < 45 && (st.aircraft.some(a => a.kind !== 'visitor' && ((a.phase === 'inbound' || a.phase === 'hold') && a.readyT - g.x.sim < 9 || a.phase === 'approach')) || st.contracts.some(c => c.due.some(d => d < st.time + 62)))) return wait(ac, 'Letting the airline traffic through first', 'runway');
  if (st.man && !mayPush(g, ac)) return wait(ac, 'Ready to push back: waiting for your clearance', 'tower'); const told = !!ac.tp;   // he has said go: no more manners
  let plan = null, bay = null; if (!ac.deiced && !ac.truck && baysOf(g).length && icing(g)) { // it has to be sprayed on the way: the quickest way through a bay
    let c = Infinity; for (const w of ways(g)) { const p = planOut(g, ac.type, stand, ac.x, ac.y, rws, Rv && !rws.some(r => r.id === Rv.rws[0]) ? Rv.rws[0] || 0 : 0, w); if (!p) continue; let q = 0; for (const a of st.aircraft) if (a.bay === w.o.id) q++; if (p.cost + q * 14 < c) { c = p.cost + q * 14; plan = p; bay = w.o; } }
    if (!plan) { ac.truck = 1; return wait(ac, 'Waiting for a de-ice truck', 'route'); }
  } else plan = planOut(g, ac.type, stand, ac.x, ac.y, rws, Rv && !rws.some(r => r.id === Rv.rws[0]) ? Rv.rws[0] || 0 : 0, null, null, 1); if (!plan) return wait(ac, 'No taxi route to a runway', 'route'); const { wp1, wp2, a1, a2, ent } = plan;
  if (Rv && !Rv.orders && (touches(Rv, a1) || touches(Rv, a2))) return wait(ac, 'The way out is closing for construction', 'build');
  if (wayShut(g, a1.claims) || wayShut(g, a2.claims) || a2.zones.some(z => st.objects[z.r] && st.objects[z.r].snowed)) return wait(ac, 'The taxiways are closed by snow until they are plowed', 'snow');
  const z1 = a2.zones[0], onLine = z1 && noseAt(z1) < LEN(ac.type) / 2 && st.objects[z1.r]; // a stand right beside the way in: it would stand on the holding line, so it goes once the runway is free
  if (onLine && (onLine.user || onLine.next || onLine.lu) && g.x.sim - ac.readyT < 200) return wait(ac, 'Waiting at its stand for runway ' + rwName(onLine), 'runway');
  const opp = headOnAhead(g, ac, a2.claims, 7);
  if (opp && !told && g.x.sim - ac.readyT < 7) return wait(ac, 'Waiting for ' + opp.flight + ' to come past', 'taxi');
  if (g._arrWait && !ac.emerg && !told && g.x.sim - ac.readyT < 14) { // an arrival has been waiting for the taxiway: do not push out in front of it
    const mine = new Set(a2.claims.map(c => c.t)); if (g._arrWait.some(t => mine.has(t))) return wait(ac, 'Holding at the stand for an arrival', 'taxi');
  }
  ac.hold = null; ac.path = { wp: wp1, rev: true }; if (st.objects[ac.stand].par) ac.path.fw = 1; ac.s = 0; ac.claims = a1.claims; ac.zones = a1.zones; ac.cg = ac.cr = ac.zg = ac.zr = 0; ac.ord = ++g.x.ord; ac.psT = g.x.sim; ac.chg = 0; delete ac.yl; delete ac.dtN; ac.fix = null;
  if (st.man) pushed(g, ac); ac.nx = { wp: wp2, claims: a2.claims, zones: a2.zones, line: ent.back ? Math.max(ent.line, ent.q) : ent.line }; delete ac.ds; delete ac.dz; delete ac.bay; if (bay) { ac.nx.ds = +plan.ds.toFixed(3); ac.bay = bay.id; } ac.db = !!ent.back; enqueue(g, ac, a1.claims); enqueue(g, ac, a2.claims); flow(g, a2.claims);
  if (ac.based) delete ac.inH; ac.runway = ent.rw.id; ac.act = depEnd(g, ent.rw); ac.phase = 'pushback'; ac.stage = 0; ac.t = 0; ac.stuck = 0; ac.speed = 0;
  g._depLoad.set(ent.rw.id, (g._depLoad.get(ent.rw.id) || 0) + 1);
  attachTug(g, ac); return true;
}

// Ready to push and still held up: is there by now a better way out, or a better runway? It has not moved yet, so it can simply be cleared again, last in the order.
function planAgain(g, ac) {
  if (ac.phase !== 'pushback' || ac.stage !== 0 || ac.shift || ac.bay || ac.ghost || g._park || g.x.reserve || ac.emerg || (ac.paT || 0) > g.x.sim || !(ac.stuck > 5)) return false; ac.paT = g.x.sim + 5; const st = g.state, stand = st.objects[ac.stand], rws = stand ? forUse(g, g._rws.filter(r => runwayFits(r, ac.type) && !r.snowed), 'dep').filter(r => !r.turning) : []; if (!rws.length) return false;
  const old = st.objects[ac.runway], n = g._depLoad.get(ac.runway) || 0; if (old) g._depLoad.set(ac.runway, Math.max(0, n - 1)); const plan = planOut(g, ac.type, stand, ac.x, ac.y, rws, 0, null, null, 1, ac.id), back = () => { if (old) g._depLoad.set(ac.runway, n); return false; }; if (!plan) return back();
  const { wp1, wp2, a1, a2, ent } = plan, nx = { wp: wp2, claims: a2.claims, zones: a2.zones, line: ent.back ? Math.max(ent.line, ent.q) : ent.line }; if (JSON.stringify(wp2) === JSON.stringify(ac.nx.wp) && JSON.stringify(wp1) === JSON.stringify(ac.path.wp) || headOnAhead(g, ac, a2.claims, 7)) return back();
  if (foresee(g, { id: ac.id, ord: g.x.ord + 1, claims: a1.claims, zones1: a1.zones, nx, push: compilePath(g, wp1, ac.type, true).len }).cost > foresee(g).cost - 3) return back();
  for (const c of ac.claims.concat(ac.nx.claims)) releaseTile(g, ac, c.t); ac.ord = ++g.x.ord; ac.path = { wp: wp1, rev: true }; ac.claims = a1.claims; ac.zones = a1.zones; ac.cg = ac.cr = ac.zg = ac.zr = 0; ac.nx = nx; ac.db = !!ent.back; enqueue(g, ac, a1.claims); enqueue(g, ac, a2.claims); flow(g, a2.claims);
  ac.runway = ent.rw.id; ac.act = depEnd(g, ent.rw); ac.zreq = 0; g._depLoad.set(ent.rw.id, (g._depLoad.get(ent.rw.id) || 0) + 1); g.debug.again = (g.debug.again || 0) + 1; return true;
}
// Take back a push that has not begun: the aircraft goes on waiting at its stand.
export function unclear(g, ac) { const to = ac.shift && ac.nx && g.state.objects[ac.nx.to]; if (to && to.aircraft === ac.id) to.aircraft = 0; const back = ac.shift ? 'stored' : 'turnaround'; delete ac.shift; releaseAll(g, ac); ac.path = null; g._paths.delete(ac.id); ac.ord = 0; ac.phase = back; ac.nx = null; ac.runway = 0; ac.stuck = 0; ac.hold = null; ac.readyT = g.x.sim; }

// ---- runway clearances on the ground -----------------------------------------------------------
const alongQ = (rw, x, y, act) => { const p = rwAlong(rw, x, y); return act ? rw.len - p : p; };
function zoneQ(g, ac, z, rw, act) { pointAt(pathOf(g, ac), z.a, B2); return alongQ(rw, B2[0], B2[1], act); }
function request(g, ac, rw) { const t = g.x.sim; if (!rw.depReq || t - rw.depSeen > 1) rw.depReq = t; rw.depSeen = t; inLine(g, ac, rw); }
// Whoever came to the line first goes first, whichever taxiway it stands on. A gap that is too short for it may go to somebody who came later, but only once: the
// next one is its own. (After a few minutes it no longer keeps the others waiting, so nothing can lock up.)
function elderWaiting(g, ac, rw) {
  const t = g.x.sim, mine = ac.zreq && ac.zrw === rw.id ? ac.zreq : t; let old = null; for (const a of g.state.aircraft) if (a.zreq && a !== ac && a.zrw === rw.id && a.zreq < mine - 1 && t - a.zseen < .35 && t - a.zreq < 200 && (!old || a.zreq < old.zreq)) old = a;
  if (!old) return false; if (!(t - ac.ydS < .5)) ac.yd = t; ac.ydS = t; return old.zsk > 0 || t - ac.yd < 1.2;
}
function inLine(g, ac, rw) { const t = g.x.sim; if (!ac.zreq || ac.zrw !== rw.id) { ac.zreq = t; ac.zsk = 0; } ac.zrw = rw.id; ac.zseen = t; }
function goesIn(g, ac, rw) { const t = g.x.sim; if (ac.dep) for (const a of g.state.aircraft) if (a.zreq && a !== ac && a.zrw === rw.id && a.zreq < (ac.zreq || t) - 1 && t - a.zseen < .35) a.zsk = (a.zsk || 0) + 1; rw.lastG = 'g'; rw.depReq = 0; if (g.state.man) went(g, ac, rw); ac.zreq = 0; delete ac.zsk; delete ac.yd; delete ac.ydS; }
// Somebody has the runway but is only taxiing on it, back to the end or off it after landing: how long until it comes past q, and is there time to cross before that?
function crossNow(g, u, rw, q, need, L) {
  if (u.halt !== undefined || u.towed || u.ghost || u.runway !== rw.id || !u.path) return false; const out = u.phase === 'lineup' || u.phase === 'taxi_out' && u.dep && u.zg === u.zones.length; if (!out && !(u.phase === 'rollout' && u.rb)) return false;
  const c = pathOf(g, u), v = Math.max(1.6, u.speed), M = 1 + (LEN(u.type) + L) / 2; if (out && (c.len - u.s) / 1.6 < need - 1) return false; // about to go
  for (let s = u.s; s <= c.len + .3; s += .4) { if ((s - u.s) / v > need + 1.5) return true; pointAt(c, Math.min(s, c.len), B2); if (Math.abs(alongQ(rw, B2[0], B2[1], u.act) - q) < M && Math.abs(rwLat(rw, B2[0], B2[1])) < 1.6) return false; } return true;
}
const crossing = (g, rw, u) => { const a = rw.lu ? acById(g, rw.lu) : null; return a && a !== u && !(a.dep && a.zg === a.zones.length) ? a : null; };
function tryZone(g, ac, z, dep) {
  const rw = g.state.objects[z.r]; if (!rw || ac.ghost) return true; const nm = dep ? depName(g, rw) : rwName(rw);
  const L = LEN(ac.type); if (dep && ac.show && g.x.show && !g.x.show.go) { ac.hold = 'On show'; ac.stuck = 0; return false; }
  if (!dep) for (let i = ac.cg; i < ac.claims.length && ac.claims[i].a < z.b + L + .8; i++) if (!atHead(g, ac, ac.claims[i].t)) { ac.hold = 'Holding short of runway ' + nm + ': the taxiway beyond is busy'; return false; }
  if (rw.user === ac.id || rw.lu === ac.id) return true; inLine(g, ac, rw); // whoever wants to cross stands in the same line
  let said = false, bold = false; if (works(g, rw)) { const w = word(g, ac, rw); said = w === 2; bold = said && !!ac.tr; /* he said so although it was tight; cleared on green it never cuts anybody off */ if (!w) { request(g, ac, rw); ac.hold = 'Holding short of runway ' + nm + ': waiting for your clearance'; ac.stuck = Math.min(ac.stuck, 10); return false; } } // the player has the tower
  if (dep && (landingMinima(g).storm || shutIn(g, 11, true))) { ac.hold = 'Holding short of runway ' + nm + ': thunderstorm over the field'; ac.stuck = Math.min(ac.stuck, 10); return false; }
  const togo = Math.max(0, pathOf(g, ac).len - ac.s), wayIn = togo > 7 ? togo / 1.32 + .6 : togo / 1.5; /* backtracking, with the turn at the end */ let late = 0; if (crossesOf(g, rw).length) { if (!mayEnter(g, ac, z, pathOf(g, ac))) { ac.stuck = Math.min(ac.stuck, 10); return false; } if (dep && (late = rollDelay(g, ac, rw, wayIn + .6)) > 15) { ac.hold = 'Holding short of runway ' + nm + ': traffic on the runway across it'; ac.stuck = Math.min(ac.stuck, 10); return false; } }
  const opp = dep && facing(g, rw), need = dep ? (ac.luw ? wayIn + 2 : 2 * (takeRoll(ac.type) - .5) / vRot(ac.type) + 1.9 + wayIn + late + (opp ? HEAD : 0)) : (z.b - ac.s + L / 2) / 1.3 + .6;
  if (!dep && rw.user > 0 && !rw.lu && g._towers > 0) { const u = acById(g, rw.user), n = rw.next ? acById(g, rw.next) : null; if (u && (!n || n.phase === 'approach' && etaT(n) > need + MG1) && crossNow(g, u, rw, zoneQ(g, ac, z, rw, u.act), need, L)) { rw.lu = ac.id; if (g.state.man) went(g, ac, rw); ac.zreq = 0; g.debug.crossed = (g.debug.crossed || 0) + 1; return true; } }
  // Go in behind traffic that is already past us: a departure lines up, a crosser crosses. Two crossers may share the runway.
  const nx = rw.next ? acById(g, rw.next) : null;
  if (rw.user > 0 && !rw.lu && g._towers > 0 && (!nx || nx.phase === 'approach' && !nx.emerg && (said || !landingMinima(g).spacing) && etaT(nx) > (dep ? Math.max(clearsIn(g, acById(g, rw.user) || ac), wayIn) + late + (ac.luw ? 0 : rollOf(ac.type)) + (opp ? HEAD : 0) : clearsIn(g, acById(g, rw.user) || ac) + need) + MG1 - (bold ? 2.4 : 0))) {
    const u = acById(g, rw.user); let ok = false;
    if (u && u.halt === undefined && !u.towed && u.runway === rw.id && (u.phase === 'takeoff' || (u.phase === 'rollout' && !u.rb && u.zr === 0 && !opp))) { const q0 = dep ? ac.line : zoneQ(g, ac, z, rw, u.act); let to = 0; if (dep && u.phase === 'takeoff') { const w = Math.max(0, (z.a + .5 - ac.s - L / 2) / 1.4), vr = vRot(u.type); to = u.speed * w + .5 * vr * vr / (2 * Math.max(3, takeRoll(u.type) - .5)) * w * w; } /* it has begun to roll, so the next one may take position: where it will be by the time that one is on the runway */ ok = alongQ(rw, u.x, u.y, u.act) + to > q0 + 1.5 + LEN(u.type) / 2 + (dep ? L / 2 : .5); }
    else if (u && !dep && (u.phase === 'taxi_in' || (u.phase === 'taxi_out' && u.zg < u.zones.length))) ok = true;
    if (ok && (said || !elderWaiting(g, ac, rw))) { rw.lu = ac.id; goesIn(g, ac, rw); usedGap(g, rw); return true; }
  }
  if (rw.user > 0 && !rw.lu && g._towers > 0 && (said || !landingMinima(g).spacing)) {
    const u = acById(g, rw.user);
    if (u && u.phase === 'approach' && !u.emerg && (etaT(u) > need - .2 || dep && eased(u) > need + .2) && (said || !elderWaiting(g, ac, rw)) && (etaT(u) > need - .2 || dep && g.x.sim - (rw.depReq || g.x.sim) > patience(rw) * .5 && eased(u) > need + .2 && (u.slow = 1))) { if (rw.next) (rw.trail ||= []).unshift(rw.next); rw.next = rw.user; rw.user = ac.id; goesIn(g, ac, rw); usedGap(g, rw); g.debug.gaps = (g.debug.gaps || 0) + 1; return true; }
    if (bold && u && u.phase === 'approach' && !u.emerg && etaT(u) > (opp ? need - 4 : 1.5)) { u.slow = 1; u.sq = ac.id; if (rw.next) (rw.trail ||= []).unshift(rw.next); rw.next = rw.user; rw.user = ac.id; goesIn(g, ac, rw); usedGap(g, rw); return true; } // his decision: it may just work, or the one on final goes around
  }
  if (said && !bold && !rw.lu && !ac.luw) { const u = acById(g, rw.user || rw.next); if (u && u.phase === 'approach' && !u.ga) { unable(g, ac, u); ac.hold = 'Holding short of runway ' + nm + ': waiting for your clearance'; return false; } }
  if (rw.user || rw.next || rw.lu) { request(g, ac, rw); if (!(g.x.sim - (rw.needT || 0) < .4 && rw.need < need)) { rw.need = +need.toFixed(2); rw.needT = g.x.sim; } const u = acById(g, rw.user || rw.next); ac.hold = 'Holding short of runway ' + nm + (u ? ': ' + u.flight + (isAir(u.phase) || u.phase === 'rollout' ? ' is landing' : u.phase === 'takeoff' ? ' is departing' : ' is on the runway') : ''); return false; }
  if (!said && elderWaiting(g, ac, rw)) { ac.hold = 'Holding short of runway ' + nm; return false; }
  rw.user = ac.id; goesIn(g, ac, rw); return true;
}

// ---- movement ----------------------------------------------------------------------------------
// Behind the end of a runway: wait only for somebody about to come in low over the taxiway, or to go out over it. Whoever is lined up there, or
// rolling away from it, is in nobody's way. Returns who, or null.
function overEnd(g, ac, e) {
  const rw = g.state.objects[e.r]; if (!rw) return null; const L = LEN(ac.type), need = (e.b + L / 2 - ac.s) / Math.max(.6, AIRCRAFT[ac.type].taxi * .85) + .5;
  let slow = false; for (let i = ac.cg; i < ac.claims.length && ac.claims[i].a < e.b + L + .5; i++) if (!atHead(g, ac, ac.claims[i].t)) slow = true; // it would have to stop there
  for (const x of g.state.aircraft) { if (x.runway !== e.r || x === ac || x.ghost) continue; const start = x.act === e.far, LX = LEN(x.type) / 2;
    if (start && (x.phase === 'approach' || x.phase === 'flare')) { const d = -e.q - x.u - LX; if (d > -2 * LX - e.q && d / vOn(x.type) < need + (slow ? 6 : 0)) return x; }
    if (!start && (x.phase === 'takeoff' || x.phase === 'climb')) { const d = rw.len + e.q - x.u; if (d > -LX && d < (need + .5) * 11) return x; } }
  return null;
}
const st$ = (g, x, y) => { const i = Math.floor(x), j = Math.floor(y); return i >= 0 && j >= 0 && i < N && j < N && g.state.ground[j * N + i] === G.TAXI ? snowOn(g, j * N + i) : 0; };
function rollAlong(g, ac, dt) {
  const c = pathOf(g, ac), L = LEN(ac.type), half = L / 2, tight = ac.stuck > 14 && ac.zr < ac.zg && !ac.dep, gap = tight ? .1 : ac.type && L < 1 ? .2 : .32; let stop = c.len, block = null;
  const cl = ac.claims, zs = ac.zones;
  const look = ac.s + half + gap + ac.speed * ac.speed / 2.5 + 1.4;
  while (ac.cg < cl.length && (ac.ghost || (cl[ac.cg].a < look && atHead(g, ac, cl[ac.cg].t)))) ac.cg++;
  if (ac.cg < cl.length) { const v = cl[ac.cg].a - half - gap; if (v < stop) { stop = v; block = 'c'; } }
  while (ac.zg < zs.length) {
    const z = zs[ac.zg], lim = noseAt(z) - half;
    if (ac.s > lim - 4 && stop > lim - 1e-6 && tryZone(g, ac, z, (ac.dep || !!ac.out) && ac.zg === zs.length - 1)) { ac.zg++; if (!(ac.dep && ac.zg === zs.length)) { while (ac.cg < cl.length && cl[ac.cg].a < z.b + L + .8) ac.cg++; if (ac.cg < cl.length) { stop = Math.min(c.len, cl[ac.cg].a - half - gap); block = 'c'; } else { stop = c.len; block = null; } } continue; }
    if (lim < stop) { stop = lim; block = 'z'; } break;
  }
  if (ac.phase !== 'rollout' && ac.phase !== 'lineup' && g.state.vehicles.length && (ac.truckT || 0) < 12) { // give a truck on the line a moment to get off it
    if (truckInWay(g, ac, c, ac.s + half * .5, ac.s + half + .5 + ac.speed * ac.speed / 5)) { stop = Math.min(stop, ac.s + ac.speed * ac.speed / 6); ac.truckT = (ac.truckT || 0) + dt; } else if (ac.truckT > 0) ac.truckT = Math.max(0, ac.truckT - dt * .5);
  }
  if (ac.zr < ac.zg && ac.speed < 3.4 && !ac.ghost && g._xOf.size) { const h = holdShort(g, ac, c, stop); if (h < stop) { stop = h; block = 'x'; } }
  if (g._rws.length && ac.phase !== 'lineup' && !ac.ghost) for (const e of endsOf(g, c)) { const lim = e.a - half - .3; if (ac.s > lim + .05 || lim - ac.s > 4) continue; if (lim >= stop) break; const x = overEnd(g, ac, e); if (x) { stop = lim; block = 'e'; ac.hold = 'Waiting behind runway ' + rwName(g.state.objects[e.r]) + ' for ' + x.flight + (isAir(x.phase) && x.phase !== 'climb' ? ' to land' : ' to take off'); } break; }
  if (ac.ds !== undefined && ac.ds <= stop + .3 && ac.ds > ac.s - .1) { stop = ac.ds; block = null; } // in the de-ice bay
  if (ac.ws !== undefined && ac.ws <= stop + .3) { stop = ac.ws; block = null; } // its place to wait
  if (ac.halt !== undefined && ac.halt < stop) { stop = ac.halt; block = null; ac.stuck = 0; } // an incident keeps it on the runway
  if (ac.ts && ac.zr >= ac.zg) { if (ac.tsp === undefined) ac.tsp = ac.s + ac.speed * ac.speed / 2.5 + .1; if (ac.tsp < stop) { stop = ac.tsp; block = null; } ac.stuck = 0; if (ac.speed < .05) ac.hold = 'Holding position, as you told it'; } // the player in the tower
  if (stop < ac.s) stop = ac.s;
  const rem = stop - ac.s, env = speedAt(c, ac.s); let v = ac.speed, vt = Math.min(env, Math.sqrt(2 * 1.25 * rem), ac.towed ? 1.35 : 99);
  if (ac.phase === 'taxi_in' || ac.phase === 'taxi_out' || ac.phase === 'parking') { const s = st$(g, ac.x, ac.y); if (s > .25) vt *= 1 - .32 * Math.min(1, (s - .25) / .5); } // more carefully through snow
  if (rem > .004) vt = Math.max(vt, .12); else vt = 0;
  const landing = ac.phase === 'rollout' && v > 3;
  if (v > vt) v = Math.max(vt, v - (landing ? ac.brake : 3.2) * dt); else v = Math.min(vt, v + 1.4 * dt);
  let ds = v * dt; if (ds > rem) { ds = rem; if (rem < .004) v = 0; }
  ac.s += ds; ac.speed = v;
  settle(ac, c);
  const want = chord(c, ac.s, sweep(ac.type), false), diff = Math.abs(angDiff(ac.hdg, want));
  if (v > .02 || diff < .3) ac.hdg = turnTo(ac.hdg, want, (.35 + 2.1 * Math.min(1, v)) * dt);
  // hand back what is behind the tail. Stuck just off a runway: it creeps right up to whoever is in the way, and the runway is free as soon as its tail is over the edge
  const tail = ac.s - half - .1, off = tight ? .22 : 0;
  while (ac.cr < ac.cg && cl[ac.cr].b < tail) { const t = cl[ac.cr].t; ac.cr++; let again = false; for (let i = ac.cr; i < cl.length; i++) if (cl[i].t === t) { again = true; setDir(g, ac, t, cl[i].d); break; } if (!again) releaseTile(g, ac, t); }
  while (ac.zr < ac.zg && !(ac.dep && ac.zr === zs.length - 1) && zs[ac.zr].b < tail + off) {
    const r = zs[ac.zr].r; ac.zr++; let again = false; for (let i = ac.zr; i < ac.zg; i++) if (zs[i].r === r) again = true;
    const rw = g.state.objects[r]; if (rw && !again) { if (rw.user === ac.id) freeRunway(g, rw); else if (rw.lu === ac.id) rw.lu = 0; }
  }
  if (v < .03 && rem < .05 && block) {
    ac.stuck += dt;
    if (block === 'c') { const o = inFront(g, ac, cl[ac.cg].t); ac.hold = o ? 'Giving way to ' + o.flight : 'Holding on the taxiway'; }
    else if (!ac.hold) ac.hold = 'Holding short of the runway';
  } else if (v > (tight ? .35 : .1)) { ac.stuck = 0; if (ac.phase !== 'turnaround') ac.hold = null; }
  return ac.s >= c.len - .006;
}

export function stepAircraft(g, ac, dt) {
  const st = g.state;
  switch (ac.phase) {
    case 'approach': case 'flare': {
      const rw = st.objects[ac.runway]; if (!rw) { startGoAround(g, ac); break; }
      const vt = vTd(ac.type), d = TD - ac.u; ac.speed = vt + clamp((d - 2) / 14, 0, 1) * 1.4; if (ac.u >= -FAR) ac.visible = true; { const k = ac.u < -6 && (ac.slow || ac.u < -9 && rw.user !== ac.id && freeAt(g, rw, ac.id) > etaT(ac) - .15) ? SLOW : ac.fast && ac.u < -9 ? QUICK : 1, v = ac.vk ?? 1; ac.vk = v + clamp(k - v, -.07 * dt, .07 * dt); if (rw.id && ac.vk > SLOW && k === 1 && ac.u < -9 && ac.u > -60 && crossesOf(g, rw).length && finalCheck(g, ac, rw, false)) ac.vk = Math.max(SLOW, ac.vk - .14 * dt); ac.speed *= ac.vk; } // a little slower for the one ahead, gently
      ac.u += ac.speed * dt; placeAir(rw, ac); if (ac.u > SELF && !ac.tl && st.man && onFinal(g, ac, rw)) break;
      const base = rwAng(rw, ac.act), k = clamp((TD - ac.u) / 4.5, 0, 1), kc = clamp((TD - 4.2 - ac.u) / 4, 0, 1); // straight by the time it is over the runway
      ac.hdg = turnTo(ac.hdg, base + ac.crab * kc, 1.2 * dt); if (TAIL[ac.type]) { ac.pitch = .05 - .025 * (1 - k); ac.tu = 1; } else ac.pitch = .045 + .085 * (1 - k); /* a tail wheel airplane does not flare: on to the main wheels, level */ ac.bank = Math.sin(g.x.sim * 1.7 + ac.id) * .02 * Math.min(1, st.weather.gust / 20) * k;
      const over = ac.u > -3.2 && ac.u < -1 && !ac.ga && crossesOf(g, rw).length > 0 && finalCheck(g, ac, rw, true); if (ac.u > -3.6 && ac.u < -1 && !ac.xk) { ac.xk = 1; if (!ac.emerg && !((ac.gas || 0) > 1) && runwayNeederAhead(g, ac, ac.claims, exitEnd(ac))) { g.debug.ga_exit = (g.debug.ga_exit || 0) + 1; ac.ga = 2; } } // nowhere to turn off: once more round
      if (ac.u > -3.2 && ac.u < -1 && (ac.ga || over || (rw.user && rw.user !== ac.id))) { if (over) g.debug.ga_cross = (g.debug.ga_cross || 0) + 1; else if (!ac.ga) { const u = acById(g, rw.user), k = 'ga_' + (u ? u.phase + (u.rb ? '_back' : '') : 'other'); g.debug[k] = (g.debug[k] || 0) + 1; } else g.debug.ga_wx = (g.debug.ga_wx || 0) + 1; startGoAround(g, ac); break; }
      if (ac.phase === 'approach' && ac.u > TD - 4.2) ac.phase = 'flare';
      if (ac.u >= TD && ac.cir > 1 && !ac.tg) { ac.tg = 1; if (goesAgain(g, ac, rw, takeRoll(ac.type), (n => n ? etaT(n) : 99)(rw.next && acById(g, rw.next)))) { touchAndGo(g, ac, rw); break; } ac.cir = 1; }
      if (ac.u >= TD) {
        ac.phase = 'rollout'; ac.tdT = g.x.sim; if (ac.occ) learnOcc(g, ac.type, ac.occ); ac.s = Math.min(ac.u - TD, .8); ac.z = 0; const roll = Math.min(landRoll(ac.type), Math.max(3, (rw ? rw.len : 99) - TD - 1.6)); ac.brake = (vt * vt - 1) / (2 * roll); ac.speed = vt; ac.crab = 0;
        const c = pathOf(g, ac); pointAt(c, ac.s, A2); ac.x = A2[0]; ac.y = A2[1]; onTouchdown(g, ac, rw); if (st.man) touched(g, ac, rw);
      }
      break;
    }
    case 'rollout': case 'taxi_in': case 'parking': {
      ac.pitch = Math.max(0, ac.pitch - .14 * dt); ac.bank = 0; if (ac.tu && (ac.phase !== 'rollout' || ac.speed < vTd(ac.type) * .6)) ac.tu = Math.max(0, ac.tu - .75 * dt); // the tail comes down when the speed is off
      const done = rollAlong(g, ac, dt), c = pathOf(g, ac), stand = st.objects[ac.stand];
      if (ac.phase === 'rollout' && ac.zr > 0) { if (ac.out) { ac.phase = 'taxi_out'; ac.dep = true; ac.runway = ac.out.rw; ac.line = ac.out.line; ac.act = st.objects[ac.out.rw] ? depEnd(g, st.objects[ac.out.rw]) : 0; ac.t = 0; delete ac.out; break; } ac.phase = 'taxi_in'; }
      else if (ac.phase === 'taxi_in' && stand && ac.s > c.len - frameOf(stand).n * .75) ac.phase = 'parking';
      if (ac.ws !== undefined && ac.ws - ac.s < .006 && ac.phase !== 'approach') { if (!ac.wt) ac.wt = g.x.sim; ac.stuck = 0; ac.hold = 'Waiting for a gate: n' + noGate(g, ac, sizeOf(ac.type)).slice(1); ac.why = 'stand'; }
      if (done) { releaseAll(g, ac); ac.path = null; g._paths.delete(ac.id); ac.speed = 0; ac.phase = 'turnaround'; ac.ord = 0; ac.ghost = false; if (stand) ac.hdg = turnTo(ac.hdg, standAng(stand), .2); if (ac.shift) ownShifted(g, ac, stand); else onParked(g, ac); }
      break;
    }
    case 'pushback': stepPush(g, ac, dt); break;
    case 'taxi_out': case 'lineup': {
      const done = rollAlong(g, ac, dt);
      if (ac.ds !== undefined) { if (ac.ghost || ac.s > ac.ds + .1) { delete ac.ds; delete ac.bay; } else if (ac.ds - ac.s < .008 && ac.speed < .05) { ac.stuck = 0; ac.hold = 'In the de-ice bay'; ac.dz = +((ac.dz || 0) + dt).toFixed(3); if (ac.dz >= SPRAY[sizeOf(ac.type)]) { sprayed(g, ac, st.objects[ac.bay]); ac.hold = null; delete ac.ds; delete ac.dz; delete ac.bay; } } }
      if (ac.phase === 'taxi_out' && ac.zg === ac.zones.length && ac.s > ac.zones[ac.zones.length - 1].a - .3) { ac.phase = 'lineup'; }
      if (ac.show && g.x.show && !g.x.show.go && ac.speed < .05) ac.hold = 'On show';
      if (done && ac.phase === 'lineup') { ac.t += dt; const rw = st.objects[ac.runway], hd = rw ? rwAng(rw, ac.act) : ac.hdg; ac.hdg = turnTo(ac.hdg, hd, .8 * dt); if (rw && rw.user !== ac.id && !ac.ghost) { ac.hold = 'Lined up, waiting for the runway'; ac.t = 0; } else if (rw && ac.luw && !ac.ghost && works(g, rw)) { ac.hold = 'Lined up: waiting for your takeoff clearance'; ac.t = 0; } else if (rw && !ac.ghost && crossing(g, rw, ac)) ac.hold = 'Lined up, waiting for ' + crossing(g, rw, ac).flight + ' to cross'; else if (ac.t > .25 && Math.abs(angDiff(ac.hdg, hd)) < .01 && (!rw || ac.ghost || mayRoll(g, ac, rw))) startTakeoff(g, ac, rw); } else ac.t = 0;
      break;
    }
    case 'takeoff': case 'climb': {
      const rw = st.objects[ac.runway], vr = vRot(ac.type); ac.t += dt;
      const a = vr * vr / (2 * Math.max(3, Math.min(takeRoll(ac.type), rw ? rw.len - 4 : 99) - .5)) * Math.min(1, .25 + ac.t / .7);
      ac.speed = ac.phase === 'takeoff' ? ac.speed + a * dt : Math.min(vr + 3, ac.speed + 1.1 * dt);
      ac.u += ac.speed * dt; const p = rw && ac.phase === 'takeoff' ? rwPoint(rw, qToP(rw, ac.u, ac.act)) : [ac.x + Math.cos(ac.hdg) * ac.speed * dt, ac.y + Math.sin(ac.hdg) * ac.speed * dt]; ac.x = p[0]; ac.y = p[1];
      if (TAIL[ac.type] && ac.phase === 'takeoff') { if (ac.speed > vr * .38) ac.tu = Math.min(1, (ac.tu || 0) + .9 * dt); if (ac.speed > vr * .9) ac.pitch = Math.min(.06, ac.pitch + .15 * dt); } // tail up first, then it flies off level
      else if (ac.speed > vr * .86) ac.pitch = Math.min(.19, ac.pitch + (TAIL[ac.type] ? .12 : .3) * dt);
      if (ac.phase === 'takeoff' && ac.speed >= vr) { ac.phase = 'climb'; ac.cl = 0; ac.gu = 0; onAirborne(g, ac); }
      if (ac.phase === 'climb') {
        if (rw && ac.z > 1.2 && facing(g, rw)) { const k = clamp(ac.z / 6, 0, 1) * .3; ac.hdg = turnTo(ac.hdg, rwAng(rw, ac.act) + k, .22 * dt); } // to its right, out of the way of whoever comes in
        ac.cl = Math.min(.2, ac.cl + .13 * dt); ac.z += ac.speed * ac.cl * dt; ac.gu += dt; if (ac.gu > .8) ac.gear = Math.max(0, ac.gear - .7 * dt);
        if (rw && rw.user === ac.id && ac.z > .06) freeRunway(g, rw);
        if (ac.cir > 0 && rw && rw.user !== ac.id && ac.z > .5) { startCircuit(g, ac, rw); break; }
      }
      if (ac.phase === 'climb' && offMap(ac)) { releaseAll(g, ac); ac.gone = true; const e = (g.x.deps || []).find(e => e.id === ac.id); if (e) e.g = { x: +ac.x.toFixed(2), y: +ac.y.toFixed(2), h: +ac.hdg.toFixed(3), z: +ac.z.toFixed(2), t: g.x.sim }; }
      break;
    }
    case 'goaround': {
      if (ac.cw) { stepCircuit(g, ac, dt, vRot(ac.type) + 1.6, turnTo); if (offMap(ac)) { ac.phase = 'hold'; ac.visible = false; ac.speed = 0; ac.bank = 0; ac.pitch = 0; ac.readyT = g.x.sim; ac.hsT = g.x.sim; ac.hfrom = [(ac.x - 48) * .36, (ac.y - 48) * .36, ac.hdg]; delete ac.cw; delete ac.prio; ac.phase = 'hold'; if (!rejoin(g, ac)) ac.hold = 'Turning base'; } break; }
      ac.speed = Math.min(vRot(ac.type) + 3, ac.speed + 1.5 * dt); ac.cl = Math.min(.18, ac.cl + .2 * dt); ac.x += Math.cos(ac.hd) * ac.speed * dt; ac.y += Math.sin(ac.hd) * ac.speed * dt; ac.z += ac.speed * ac.cl * dt;
      if (valeOf(st)) turnBack(st, ac, dt); ac.hdg = turnTo(ac.hdg, ac.hd, (ac.tbS ? 1.6 : .4) * dt); ac.pitch = Math.min(.17, ac.pitch + .15 * dt); ac.bank *= .9; ac.gear = Math.max(0, ac.gear - .6 * dt);
      if (offMap(ac)) { ac.phase = 'hold'; ac.visible = false; ac.speed = 0; ac.prio = ac.prio || ac.readyT; ac.readyT = g.x.sim + 1.5; ac.hsT = g.x.sim; ac.hfrom = [(ac.x - 48) * .36, (ac.y - 48) * .36, ac.hdg]; delete ac.orb; delete ac.tbS; delete ac.tbA; if (!rejoin(g, ac)) ac.hold = 'Coming round again after a missed approach'; }
      break;
    }
  }
  const p = ac.phase, eng = ac.phase === 'turnaround' || ac.phase === 'stored' ? 0 : p === 'pushback' ? (ac.stage >= 2 ? 1 : ac.s > 1 ? .5 : 0) : 1;
  ac.props += clamp(eng - ac.props, -.35 * dt, .35 * dt);
  const l = ac.lights; l.beacon = eng > 0; l.nav = !asleep(ac) && (g._dark || eng > 0); l.strobe = isAir(p) || p === 'takeoff' || p === 'rollout' || p === 'lineup'; l.landing = p === 'approach' || p === 'flare' || p === 'rollout' || p === 'takeoff' || (p === 'climb' && ac.z < 4);
  if (era.dirt) { l.beacon = l.strobe = l.landing = false; }   // a lamp on each wing tip and a torch in the pocket
}
// Going around with a mountain ahead: climb, then turn round to the side with more room and out the way it came.
function turnBack(st, ac, dt) { const v = valeOf(st); if (v.end === undefined) return; if (ac.tbS === undefined) { if (ac.z < 1.4) return; ac.tbS = (ac.x - ac.y) * Math.SQRT1_2 > v.mid ? -1 : 1; ac.tbA = Math.PI; } if (ac.tbA > 0) { const k = Math.min(ac.tbA, .95 * dt); ac.hd += ac.tbS * k; ac.tbA -= k; ac.bank = ac.tbS * .45; } else ac.bank *= .9; }
const offMap = ac => ac.x < -26 || ac.y < -26 || ac.x > N + 26 || ac.y > N + 26;

// The weather has gone below what it may land in: whoever is still a good way out breaks off. Close in it carries on.
function breakOff(g) {
  const wx = landingMinima(g); if (!wx.closed && !wx.ils) return; for (const a of g.state.aircraft) {
    if (a.phase !== 'approach' || a.emerg || a.u > -14) continue; const rw = g.state.objects[a.runway]; if (!wx.closed && (!rw || rw.ils)) continue;
    const far = a.u < -FAR && rw ? turnSpot(rw, a) : null; g.log('warn', a.flight + ' breaks off its approach: ' + (wx.closed ? 'thunderstorm over the field.' : 'the fog is too thick to land without an ILS.'));
    if (!far) { startGoAround(g, a); continue; } standOff(g, a, far); wait(a, wx.closed || 'Weather is below minimums without an ILS');
  }
}
// Off the approach again, back to the queue in the air. far: where it is now, from turnSpot().
function standOff(g, a, far) { const s = g.state.objects[a.stand]; if (s && s.aircraft === a.id) s.aircraft = 0; noWait(g, a); releaseAll(g, a); a.ord = 0; a.path = null; g._paths.delete(a.id); a.stand = 0; a.runway = 0; a.ga = 0; delete a.nv0; a.phase = 'hold'; a.visible = false; a.speed = 0; a.prio = a.prio || a.readyT; a.readyT = g.x.sim; a.hsT = g.x.sim; a.hfrom = far; delete a.orb; }
// Its stand has to go and it is still a good way out: it gets another one, if there is one.
export function regate(g, a, always) {
  if (a.phase !== 'approach' || a.emerg || a.rg && !always || a.u >= -FAR - 3) return false; const R = g.x.reserve; if (!always && !freeStands(g, a).some(s => !(R && R.stands.includes(s.id)))) return false; const rw = g.state.objects[a.runway], far = rw && turnSpot(rw, a); if (!far) return false; standOff(g, a, far); a.rg = 1; wait(a, 'Its gate is closing for construction', 'build'); return true;
}
// For the player in the tower (local.js): seconds to the threshold, how long somebody at the line needs the runway for, and sending one round again.
export const etaOf = a => etaT(a);
export function runsOut(g, ac, rw, dep) { const L = LEN(ac.type), z = ac.zones[ac.zg]; if (!z) return 0; const togo = Math.max(0, pathOf(g, ac).len - ac.s), u = g._ac.get(rw.user), q = u && u !== ac && u.phase !== 'approach' && u.phase !== 'goaround' ? Math.min(12, Math.max(0, clearsIn(g, u) + (dep ? .8 : .5))) : 0; /* whoever is on it now has to be off first */ return q + (dep ? 2 * (takeRoll(ac.type) - .5) / vRot(ac.type) + 1.9 + (togo > 7 ? togo / 1.32 + .6 : togo / 1.5) + (facing(g, rw) ? HEAD : 0) : (z.b - ac.s + L / 2) / 1.3 + .6); }
export function sendRound(g, a) { if (a.u >= -FAR) { startGoAround(g, a); return true; } const rw = g.state.objects[a.runway], far = rw && turnSpot(rw, a); if (!far) return false; standOff(g, a, far); wait(a, 'Sent round by the tower'); return true; }
function startGoAround(g, ac) {
  const s = g.state.objects[ac.stand]; if (s && s.aircraft === ac.id) s.aircraft = 0; const rw = g.state.objects[ac.runway]; noWait(g, ac); if (g.state.man) wentRound(g, ac, rw);
  releaseAll(g, ac); ac.ord = 0; ac.path = null; g._paths.delete(ac.id); ac.stand = 0; ac.runway = 0; ac.phase = 'goaround'; ac.cl = -.1; ac.ga = 0; delete ac.xk;
  ac.hd = rw ? rwAng(rw, ac.act) : ac.hdg; ac.gas = (ac.gas || 0) + 1;
  g.emit({ type: 'goaround', x: ac.x, y: ac.y, id: ac.id }); g.log('warn', ac.flight + ' is going around.');
}
// Waved through (unjam.js), and past whatever it was: back to the ordinary rules. Not while it is on a runway, nor on pavement that is somebody else's.
function calmDown(g, a) {
  if (a.phase !== 'taxi_in' && a.phase !== 'taxi_out' || a.gs === undefined || a.s - a.gs < 3) return false; const nose = a.s + LEN(a.type) / 2 + .3, tail = a.s - LEN(a.type) / 2 - .5; let n = a.cr; while (n < a.claims.length && a.claims[n].a < nose + .4) n++;
  for (let i = a.cr; i < n; i++) if (!atHead(g, a, a.claims[i].t)) return false; if (a.zones.some(z => z.a < nose + .2 && z.b > tail - .5)) return false; let k = a.zr; while (k < a.zones.length && a.zones[k].b <= tail - .5) k++;
  for (const r of g._rws) if (r.user === a.id && !(a.phase === 'taxi_out' && k >= a.zones.length)) freeRunway(g, r); a.cg = Math.max(n, a.cr); a.zr = a.zg = k; a.ghost = false; delete a.gs; a.stuck = 0; a.hold = null; return true;
}
function noWait(g, ac) { if (!ac.wh) return; delete ac.wh; delete ac.ws; delete ac.wd; delete ac.we; delete ac.wt; setParked(g); }
// A gate has come free for somebody standing on a taxiway. It joins the order last, and nobody else has been sent over the pavement it stands on, so it holds nobody up.
function toGate(g, ac, force = false) {
  const S = sizeOf(ac.type), L = LEN(ac.type), h = L / 2, Rv = g.x.reserve, stands = g._stands.filter(s => s.linked && standFits(g, s, ac) && canHave(g, s) && roomFor(g, s, ac.type) && !(Rv && Rv.stands.includes(s.id))); if (!stands.length || !force && (ac.wtT || 0) > g.x.sim) return false; if (!force && ac.claims.slice(ac.cr).some(k => !atHead(g, ac, k.t))) return false; ac.wtT = g.x.sim + 1; // somebody who was here first still has to come past its nose
  const goals = new Map(), at = new Map(); for (const s of stands) { const e = standEntry(s), pen = standPen(g, s, ac, S), l = at.get(e); if (l) l.push({ s, pen }); else at.set(e, [{ s, pen }]); }
  for (const [e, l] of at) goals.set(e, dir => { let b = -1; for (const o of l) { const tn = turn8(dir, face8(o.s.rot)); if (tn > 3) continue; const c = o.pen + [0, .4, .7, 4][tn]; if (b < 0 || c < b) b = c; } return b; });
  const res = route(g, [{ tile: ac.we, dir: ac.wd, mode: 0, cost: 0 }], goals, S, Rv ? Rv.rws[0] || 0 : 0, ac.id); if (!res || hairpin(res, ac.wd, L)) return false; const last = res.steps[res.steps.length - 1], stand = at.get(res.tile).filter(o => turn8(last.dir, face8(o.s.rot)) < 4).sort((a, b) => a.pen - b.pen)[0].s;
  const ux = Math.cos(ac.hdg), uy = Math.sin(ac.hdg), s0 = h + .9, R = RAD[S], pts = [[ac.x - ux * s0, ac.y - uy * s0]]; for (const k of res.steps) pts.push([...tileC(k.t), R]); if (isEven(stand)) pts.splice(pts.length - 1, 1, ...tailIn(stand, last.dir, N).map(p => [...p, R])); pts.push(parkPoint(stand, ac.type));
  const wp = corners(pts), c = compilePath(g, wp, ac.type, false), an = bothTiles(g, stand, annotate(g, c, s0 - h - .1, c.len, wheelbase(ac.type), ...noseOf(ac.type, c)), c.len, ac.type); if (onParked$(g, an.claims, ac.id) || Rv && touches(Rv, an)) return false;
  const held = new Set(ac.claims.slice(ac.cr).map(k => k.t));
  // It keeps its place in the line if it can. Somebody may be queueing for the very ground it stands on, so going to the back of the line would let them drive into it: then it stays where it is a little longer.
  const way = new Set(an.claims.map(k => k.t)), later = g.state.aircraft.filter(o => o !== ac && o.ord > ac.ord), taken = later.some(o => landingNow(o) && o.claims.some(k => way.has(k.t)) || holdsAny(o, way)), wanted = [...held].some(t => (g._q.get(t) || []).some(e => e.id !== ac.id)); if (taken && wanted) { if (!force) return false; ac.ghost = true; g.debug.ghosts++; }
  for (const k of ac.claims) releaseTile(g, ac, k.t); if (taken) ac.ord = ++g.x.ord; ac.path = { wp, rev: false }; ac.s = s0; ac.claims = an.claims; ac.zones = an.zones; ac.cg = ac.cr = ac.zg = ac.zr = 0; enqueue(g, ac, an.claims); while (ac.cg < ac.claims.length && held.has(ac.claims[ac.cg].t)) ac.cg++;
  flow(g, an.claims); stand.aircraft = ac.id; ac.stand = stand.id; ac.hold = null; ac.stuck = 0; noWait(g, ac); { const x = ac.x, y = ac.y; ac.fix = null; settle(ac, pathOf(g, ac)); ac.fix = [x - ac.x, y - ac.y, s0]; ac.x = x; ac.y = y; } return true;
}
// Wheels down, flaps up, power: the runway stays its own until it is in the air again. The place on the ground and the way there are given back.
function touchAndGo(g, ac, rw) {
  const s = g.state.objects[ac.stand]; if (s && s.aircraft === ac.id) s.aircraft = 0; noWait(g, ac); for (const c of ac.claims) releaseTile(g, ac, c.t); ac.claims = []; ac.zones = []; ac.nx = null; ac.cg = ac.cr = ac.zg = ac.zr = 0; ac.ord = 0; ac.path = null; g._paths.delete(ac.id); ac.stand = 0; ac.cir--; ac.ga = 0; delete ac.xk; delete ac.tg; ac.z = 0; ac.crab = 0; ac.hdg = rwAng(rw, ac.act); ac.occ = 0;
  g.state.stats.today.movements++; g.emit({ type: 'touchdown', x: ac.x, y: ac.y, id: ac.id }); startTakeoff(g, ac, rw); ac.speed = Math.min(ac.speed, vRot(ac.type) * .8);
}
function startTakeoff(g, ac, rw) { ac.phase = 'takeoff'; ac.t = 0; ac.hold = null; ac.u = rw ? alongQ(rw, ac.x, ac.y, ac.act) : 0; if (rw) rw.lastUse = g.x.sim; g.emit({ type: 'takeoff', x: ac.x, y: ac.y, id: ac.id }); }

// stage 0 waiting for the taxiway, 1 moving back, 2 tug lines the nose up and lets go
const RDY = ac => ac.path && ac.path.fw ? 'Ready to taxi' : 'Ready to push';
function stepPush(g, ac, dt) {
  const st = g.state, c = pathOf(g, ac);
  if (ac.stage === 0) {
    let ok = tugReady(g, ac) || ac.ghost; if (!ok) { ac.hold = 'Waiting for a tug'; }
    if (ok && !ac.ghost) for (const k of ac.claims) if (!atHead(g, ac, k.t)) { const o = inFront(g, ac, k.t); ac.hold = RDY(ac) + ', waiting for ' + (o ? o.flight : 'the taxiway'); ok = false; break; }
    if (ok && !ac.ghost) for (const z of ac.zones) { const rw = st.objects[z.r]; if (rw && rw.user !== ac.id) { const o = runwayNeederAhead(g, ac, ac.nx.claims, LEN(ac.type) * 2 + 2); if (o) { ac.hold = RDY(ac) + ', waiting for ' + o.flight; ok = false; break; } if (rw.user || rw.next || rw.lu || elderWaiting(g, ac, rw)) { ac.hold = RDY(ac) + ', waiting for runway ' + rwName(rw); request(g, ac, rw); ok = false; break; } } }
    if (ok && (ac.truckT || 0) < 34 && truckInWay(g, ac, c, .6, c.len + LEN(ac.type) / 2 + .2, st.objects[ac.stand])) { ac.hold = RDY(ac) + ', waiting for a truck to move'; ac.truckT = (ac.truckT || 0) + dt; ok = false; }
    if (!ok) { ac.stuck += dt; return; }
    for (const z of ac.zones) { const rw = st.objects[z.r]; if (rw) { rw.user = ac.id; rw.lastG = 'g'; rw.depReq = 0; ac.zreq = 0; } }
    ac.stage = ac.path.fw ? 2 : 1; ac.hold = null; ac.stuck = 0; ac.cg = ac.claims.length; if (!ac.path.fw) g.emit({ type: 'pushback', x: ac.x, y: ac.y, id: ac.id });
  }
  if (ac.stage === 1) {
    const h = LEN(ac.type) / 2, hold = (ac.truckT || 0) < 42 && truckInWay(g, ac, c, ac.s + h * .6, c.len + h); if (hold) ac.truckT = (ac.truckT || 0) + dt;
    const vt = hold ? 0 : Math.min(speedAt(c, ac.s), .8), rem = c.len - ac.s; ac.speed = ac.speed < vt ? Math.min(vt, ac.speed + .45 * dt) : Math.max(vt, ac.speed - 2 * dt); if (rem > .004 && !hold) ac.speed = Math.max(ac.speed, .1);
    let ds = Math.min(rem, ac.speed * dt); ac.s += ds; settle(ac, c);
    ac.hdg = turnTo(ac.hdg, chord(c, ac.s, sweep(ac.type), true), 1.6 * dt);
    if (ac.s >= c.len - .005) { ac.stage = 2; ac.t = 0; ac.speed = 0; }
  } else if (ac.stage === 2) {
    if (!ac.swing && ac.swing !== 0) { const c2 = compilePath(g, ac.nx.wp, ac.type, false); ac.swing = chord(c2, 0, sweep(ac.type), false); }
    ac.hdg = turnTo(ac.hdg, ac.swing, .85 * dt);
    if (Math.abs(angDiff(ac.hdg, ac.swing)) < .012) { ac.t += dt; if (ac.t > .5 && !ac.tugOff) { ac.tugOff = true; releaseTug(g, ac); } if (ac.t > 1.8) beginTaxi(g, ac); }
  }
  tugFollow(g, ac);
}
function beginTaxi(g, ac) {
  const st = g.state, to = ac.nx.to, keep = new Set(ac.nx.claims.map(c => c.t)), had = new Set(ac.claims.map(c => c.t)); for (const c of ac.claims) if (!keep.has(c.t)) releaseTile(g, ac, c.t);
  for (const rw of g._rws) if (rw.user === ac.id && !ac.nx.zones.some(z => z.r === rw.id && z.a < LEN(ac.type))) freeRunway(g, rw); // pushed out across it: it asks again when it gets to the holding point
  ac.path = { wp: ac.nx.wp, rev: false }; ac.claims = ac.nx.claims; for (let i = ac.claims.length - 1; i >= 0; i--) setDir(g, ac, ac.claims[i].t, ac.claims[i].d); ac.zones = ac.nx.zones; ac.line = ac.nx.line; if (ac.nx.ds !== undefined) ac.ds = ac.nx.ds; ac.nx = null; ac.s = 0; ac.cg = ac.cr = ac.zg = ac.zr = 0; while (ac.cg < ac.claims.length && (had.has(ac.claims[ac.cg].t) || ac.claims[ac.cg].a < LEN(ac.type) / 2)) ac.cg++; ac.dep = true; ac.phase = 'taxi_out'; ac.t = 0; ac.tugOff = false; ac.swing = undefined; delete ac.swing;
  const s = st.objects[ac.stand]; if (s && s.aircraft === ac.id) s.aircraft = 0; ac.stand = 0; if (to) { ac.stand = to; ac.dep = false; ac.phase = 'taxi_in'; }
}

// ---- controller, a few times per simulated second ----------------------------------------------
export function controlTraffic(g) {
  const st = g.state, wx = st.weather, sim = g.x.sim;
  // Runway direction follows the wind, but never under committed traffic.
  setParked(g); g._depLoad = g._depLoad || new Map(); g._depLoad.clear(); let movers = 0;
  for (const a of st.aircraft) { if (isMoving(a.phase) && a.phase !== 'climb' && a.phase !== 'goaround' && !(a.phase === 'approach' && a.u < -FAR) && !a.wt) movers++; if ((a.phase === 'pushback' || a.phase === 'taxi_out') && a.runway) g._depLoad.set(a.runway, (g._depLoad.get(a.runway) || 0) + 1); }
  g._movers = movers; g._arrLoad = g._arrLoad || new Map(); g._arrLoad.clear(); for (const a of st.aircraft) if (a.runway && (a.phase === 'approach' || a.phase === 'flare' || a.phase === 'rollout')) g._arrLoad.set(a.runway, (g._arrLoad.get(a.runway) || 0) + 1);
  if (g._rws.length > 1) { if (sim - (g.x.splitT ?? -9) > 2) { g.x.splitT = sim; shareOut(g); } } else g.x.split = null;
  if (g._rws.length > 1) for (const a of st.aircraft) if (a.phase === 'taxi_out' && a.speed < .05 && a.stuck > 2 && !a.ghost && !a.show && sim - (a.askT || 0) > 1.5) changeRunway(g, a);
  for (const rw of g._rws) {
    const hd = rwHdg(rw, 0), comp = Math.cos((wx.windDir - hd) * Math.PI / 180) * wx.windKt, want = comp >= 0 ? 0 : 1; // head wind component landing along +axis
    const way = oneWay(st, rw); if (way !== undefined) { rw.active = way; rw.turning = false; } else if (want !== rw.active && Math.abs(comp) >= 3.5 && !g._park) { // while somebody waits for a gate the ways round him stay as they are
      const used = rw.user || rw.next || rw.lu || st.aircraft.some(a => a.runway === rw.id && (a.phase === 'pushback' || a.phase === 'taxi_out' || a.phase === 'lineup' || a.phase === 'approach' || a.phase === 'takeoff'));
      if (used) { if (!rw.turning) rw.turnT = sim; rw.turning = true; rw.tail = Math.abs(comp); } else { rw.active = want; rw.turning = false; if (g._rws.length) g.log('info', 'Wind is ' + String(Math.round(wx.windDir + (wx.rot || 0)) % 360).padStart(3, '0') + ' at ' + wx.windKt + '. Now using runway ' + rwName(rw) + '.'); }
    } else rw.turning = false;
    if (rw.user || rw.next || rw.lu) rw.busyT = sim; const u = rw.user ? acById(g, rw.user) : null; if (rw.user && !u && rw.user > 0) freeRunway(g, rw);
    rw.status = !u ? (rw.user ? 'crossing' : 'free') : u.phase === 'approach' || u.phase === 'flare' || u.phase === 'rollout' ? 'landing' : u.phase === 'lineup' || u.phase === 'takeoff' || u.phase === 'climb' ? 'departing' : 'crossing';
  }
  if (sim - (g.x.ujT ?? -9) > 1) { g.x.ujT = sim; if (st.man) manTick(g); unjam(g, { told: a => !!st.man && overdue(g, a), done: a => calmDown(g, a), pass: a => { a.ghost = true; a.gs = a.s; g.debug.ghosts++; g.debug.last = a.flight + ' ' + a.phase + ' ' + a.hold; }, gate: a => toGate(g, a, true), tow: a => { noWait(g, a); towAway(g, a); } }); }
  for (const a of st.aircraft) if (heldUp(g, a)) tryOvertake(g, a) || goFirst(g, a) || letBy(g, a) || stepBack(g, a) || a.phase === 'pushback' && planAgain(g, a) || a.stuck > 1 && (a.phase === 'taxi_in' || a.phase === 'taxi_out') && detour(g, a);
  if (g._park) for (const a of waiters(g).filter(a => a.wt).sort((a, b) => (a.kind === 'visitor' ? 1 : 0) - (b.kind === 'visitor' ? 1 : 0) || a.wt - b.wt || a.id - b.id)) toGate(g, a);
  breakOff(g);
  // One landing order for the field (tower.js). Those whose turn it could be, in that order.
  const L = plan(g); pace(g, L, sim - (g.x.metT ?? sim)); g.x.metT = sim; const w = L.filter(a => a.readyT <= sim);
  // Quiet, and somebody is coming from the right side anyway: cleared direct to final.
  if (g._towers > 0 && !w.length) for (const a of st.aircraft) if (a.phase === 'inbound') { const T = a.readyT - sim, rw = a.dct || T < 16 ? expects(g, a) : null; if (a.dct) { const own = g.state.objects[a.dct[3]]; if (!own || own.active !== a.dct[4]) delete a.dct; continue; }
    if (a.emerg || a.chk || T < 9.5 || T > 16 || !rw || rw.turning || rw.snowed || landingMinima(g).closed || (rw.queue || 0) > 1) continue; const d = direct(g, a, rw); if (!d) continue; const at = sim + d.t; let n = freeStands(g, a).length, ok = true;
    for (const b of st.aircraft) if (b !== a) { if (b.phase === 'hold') ok = false; else if (b.phase === 'inbound') { if (Math.abs(b.readyT - at) < 9) ok = false; if (b.readyT < a.readyT) n--; } else if (b.phase === 'approach' && b.runway === rw.id && etaT(b) > d.t + 4) ok = false; } if (!ok || n < 1) continue;
    a.dct = d.o; a.readyT = at; g.debug.direct = (g.debug.direct || 0) + 1; }
  mustHold(g, L);
  g._arrWait = null; let tries = 0;
  for (const a of w) {
    if (tries++ > 5) { if (!a.hold) a.hold = 'In the queue to land'; continue; }
    if (!(!st.man || mayCome(g, a) || wait(a, 'Waiting for your approach clearance', 'tower')) || !tryApproach(g, a)) { if (a.phase === 'inbound' && sim - a.readyT > (a.why === 'runway' || a.why === 'taxi' || a.why === 'tower' ? 0 : 1.5) && !((a.why === 'runway' || a.why === 'taxi' || a.why === 'tower') && !giveUp(g, a, sim - a.readyT, longFor(g, a)))) toHold(g, a, expects(g, a), little(a) && (a.why === 'runway' || a.why === 'tower' || a.why === 'taxi')); if (a.why === 'taxi') { if (sim - a.readyT > 5 && !g._arrWait) g._arrWait = arrivalTiles(g, a); g.x.block = (g.x.block || 0) + .25; const r = expects(g, a); if (r) g.x.blockRw = r.id; } }
    else movers++;
    g._movers = movers;
  }
  for (const rw of g._rws) { let q = 0; for (const a of st.aircraft) if (a.runway === rw.id && (a.phase === 'taxi_out' || a.phase === 'pushback')) q++; rw.queue = q + (rw.next ? 1 : 0); }
}
// Tiles just off the runway exits: departures should not add themselves there while an arrival is stuck in the air.
function arrivalTiles(g, ac) { const out = [], gr = graphOf(g); for (const rw of g._rws) if (runwayFits(rw, ac.type)) for (const c of gr.conns[rw.id]) out.push(c.t); return out; }
