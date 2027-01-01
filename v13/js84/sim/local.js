// The player in the tower. state.man = { on, pos, rw, n, run, best, ga, day, up }: switched on, the positions he works ('g' ground, 't' tower, 'a' approach),
// the runway (0: all of them), and how he is doing. Ground: pushing back, and who goes first. Tower: landings, departures, crossings. Approach: in the order
// he likes, slower or faster. Whatever he leaves alone the ordinary tower clears after a while, so nobody ever waits for him for good.
// What may really happen is still decided in aircraft.js; his word only jumps the line and may cut it finer than the ordinary tower would.
import { AIRCRAFT } from '../config.js';
import { addRating } from './economy.js';
import { etaOf, runsOut, sendRound, rwName, depName, putFirst } from './aircraft.js';
import { TILE, expects } from './arrive.js';

export const PAT = 14, GPAT = 22, SELF = -9;                                            // seconds somebody in the air waits for him, and somebody on the ground, who has to be found and tapped first; tiles out where a landing is cleared without him
const DAY = 1.5;                                                             // rating he can earn in a day
export const RANKS = [[0, 'Trainee'], [40, 'Ground controller'], [150, 'Tower controller'], [500, 'Senior controller'], [1500, 'Shift supervisor'], [5000, 'Tower chief']];
export const rankOf = n => RANKS.reduce((r, q) => n >= q[0] ? q : r, RANKS[0]);
export const nextRank = n => RANKS.find(q => q[0] > n) || null;
const mans = (g, p) => { const m = g.state.man; return m && m.on && g._towers > 0 && !g.x.closed && (m.pos || 't').includes(p) ? m : null; };
export const works = (g, rw) => { const m = mans(g, 't'); return m && rw && (!m.rw || m.rw === rw.id) ? m : null; };
const fast = g => Math.max(1, g.state.speed), pat = g => (g.state.man.idle >= 6 ? 3 : PAT) * fast(g), gpat = g => (g.state.man.idle >= 8 ? 4 : GPAT) * fast(g), took = m => { m.run = 0; m.idle = (m.idle || 0) + 1; }; // six in a row without a word from him: he is looking at something else, so the others stop asking twice

export function setTower(g, on, rw, pos) {
  if (on && !(g._towers > 0)) return { ok: false, reason: 'Build a control tower first' };
  const m = g.state.man || (g.state.man = { on: 0, rw: 0, n: 0, run: 0, best: 0, ga: 0, up: 0 }); m.on = on ? 1 : 0; if (pos !== undefined) m.pos = 'gta'.split('').filter(c => pos.includes(c)).join('') || 't'; m.pos = m.pos || 't'; if (rw !== undefined) m.rw = g._rws.some(r => r.id === rw) ? rw : 0; if (!on) m.run = 0;
  for (const a of g.state.aircraft) { delete a.tc; delete a.tr; delete a.tl; delete a.th; if (!on || !m.pos.includes('g')) { delete a.tp; delete a.pq; } if (!on || !m.pos.includes('a')) { delete a.ta; delete a.aq; delete a.ask; } } return { ok: true };
}
// At the hold line. 2: cleared by him, 1: waited long enough and goes by the ordinary rules, 0: still waiting for him.
export function word(g, ac, rw) { const t = g.x.sim; if (ac.tc === rw.id) { if (ac.tr) clash(g, ac, rw); return 2; } if (ac.th > t) return 0; return t - (ac.zreq || t) > (tail(ac) ? 4 * fast(g) : gpat(g)) ? 1 : 0; }
const tail = a => a.phase === 'rollout';   // it has just landed and its tail is still on the runway behind: that cannot wait for him
export function went(g, ac, rw, dep) { const m = works(g, rw), by = ac.tc === rw.id; delete ac.tc; delete ac.tr; delete ac.th; if (!m) return; if (by) { ac.tb = 1; good(g, m, 1); } else if (!tail(ac)) took(m); }
function good(g, m, k) { m.n++; m.run += k; if (m.run > m.best) m.best = m.run; const d = Math.floor(g.state.time / 1440); if (m.day !== d) { m.day = d; m.up = 0; } if (m.run % 10 < k && m.up < DAY) { m.up = +(m.up + .25).toFixed(2); addRating(g, .25); } }
export function onFinal(g, ac, rw) { if (ac.tl || ac.u < SELF) return; if (works(g, rw)) { ac.tl = 2; took(g.state.man); } else ac.tl = 2; }       // cleared without him
export function touched(g, ac, rw) { const m = works(g, rw); if (m && ac.tl === 1) { good(g, m, ac.sq ? 2 : 1); if (ac.sq) g.emit({ type: 'tower', text: 'Nice gap', good: 1 }); } delete ac.tl; delete ac.sq; }
export function wentRound(g, ac, rw) { const m = works(g, rw), u = rw && g._ac.get(rw.user); delete ac.tl; if (m && (ac.sq || u && u.tb) && !ac.told) { m.ga++; m.run = 0; addRating(g, -.5); g.emit({ type: 'tower', text: ac.flight + ' goes around: ' + (ac.ro || u && u.flight || 'somebody') + ' has the runway' }); } delete ac.ro; delete ac.sq; delete ac.told; }

// Ground: ready to push. Approach: ready to come in. The same three answers as word(). q: since when it has been asking.
export function mayPush(g, a) { const m = mans(g, 'g'), t = g.x.sim; if (!m || a.emerg || a.med) return true; if (!a.pq || t - a.pqs > 4) a.pq = t; a.pqs = t; if (a.tp) { delete a.tp; delete a.pq; good(g, m, 1); return true; } if (a.th > t) return false; if (t - a.pq > gpat(g)) { delete a.pq; took(m); return true; } return false; }
export function mayCome(g, a) { const m = mans(g, 'a'), t = g.x.sim; if (!m || a.emerg || a.ta) return true; if (!a.aq) a.aq = t; if (a.th > t) return false; if (t - a.aq > pat(g)) { a.ta = 2; took(m); return true; } return false; }
export function came(g, a) { const m = mans(g, 'a'); if (m && a.ta === 1) good(g, m, 1); delete a.ta; delete a.aq; delete a.th; delete a.ask; }
// 'Reduce speed', 'keep your speed up': what is left of it is flown off a little at a time. Seconds later at the field, or sooner.
export function askPace(a, dt) { if (!a.ask || a.phase !== 'inbound') return; const k = Math.sign(a.ask) * Math.min(Math.abs(a.ask), .3 * dt); a.readyT += k; a.ask = +(a.ask - k).toFixed(3); a.ease = +((a.ease || 0) + k / dt).toFixed(3); if (Math.abs(a.ask) < .01) delete a.ask; }
const EARLY = 16; // seconds before it has to be told that it may come in
const coming = (g, a) => (a.phase === 'hold' || a.phase === 'inbound' && a.readyT - g.x.sim < EARLY) && a.visible !== true;

export function command(g, id, what) {
  const a = g._ac.get(id), sim = g.x.sim; if (!a) return { ok: false, reason: 'It has moved on' }; if (g.state.man) g.state.man.idle = 0;
  if (mans(g, 'g')) {
    if (a.phase === 'turnaround' && a.pq && sim - a.pqs < 4) { if (what === 'clear') { a.tp = 1; delete a.th; a.tryT = 0; return { ok: true, text: 'Push back approved' }; } if (what === 'hold') { a.th = sim + 25 * fast(g); return { ok: true, text: 'Holding at the stand' }; } }
    if (what === 'first') { if (putFirst(g, a)) { good(g, g.state.man, 1); delete a.gfO; return { ok: true, text: 'Going first' }; } delete a.gfO; return { ok: false, reason: 'No room to let ' + a.flight + ' go first' }; }
  }
  if (mans(g, 'a')) {
    if (coming(g, a)) { if (what === 'clear') { a.ta = 1; delete a.th; return { ok: true, text: 'Cleared for the approach' }; } if (what === 'hold') { delete a.ta; a.th = sim + 30 * fast(g); a.aq = a.aq || sim; return { ok: true, text: 'Holding' }; }
      if (what === 'slow' || what === 'fast') { if (a.phase !== 'inbound' || a.readyT <= sim) return { ok: false, reason: 'It is holding already' }; if (Math.abs(a.askd || 0) > 7 && Math.sign(a.askd) === (what === 'slow' ? 1 : -1)) return { ok: false, reason: what === 'slow' ? 'It cannot fly any slower' : 'It is as fast as it may go' }; const k = what === 'slow' ? 4 : -3; a.ask = (a.ask || 0) + k; a.askd = (a.askd || 0) + k; return { ok: true, text: what === 'slow' ? 'Reducing speed' : 'Speeding up' }; } }
    if (a.phase === 'approach' && (what === 'slow' || what === 'fast')) { if (a.u > -10) return { ok: false, reason: 'Too close in to change speed' }; if (what === 'slow') { if (a.fast) delete a.fast; else a.slow = 1; } else if (a.slow) delete a.slow; else a.fast = 1; return { ok: true, text: a.slow ? 'Reducing speed' : a.fast ? 'Speeding up' : 'Normal speed' }; }
  }
  const rw = g.state.objects[a.phase === 'approach' ? a.runway : a.zrw]; if (!a || !rw) return { ok: false, reason: 'It has moved on' }; if (!works(g, rw)) return { ok: false, reason: 'The tower is on automatic' };
  if (a.phase === 'approach') {
    if (what === 'clear') { a.tl = 1; return { ok: true, text: `Runway ${rwName(rw)}, cleared ${a.cir > 1 ? 'touch and go' : 'to land'}` }; }
    if (what === 'round') { if (a.emerg) return { ok: false, reason: 'It is an emergency. It has to land' }; if (a.u > -1.2) return { ok: false, reason: 'It is over the runway already' }; a.told = 1; if (!sendRound(g, a)) { delete a.told; return { ok: false, reason: 'Wait until it is on final' }; } return { ok: true, text: 'Going around' }; }
  } else if (waits(g, a)) {
    if (what === 'clear') { a.tc = rw.id; delete a.th; delete a.tr; const b = clash(g, a, rw); return { ok: true, text: `${b ? 'Behind ' + b.flight + ', r' : 'R'}unway ${a.dep ? depName(g, rw) : rwName(rw)}, cleared ${a.dep ? 'for takeoff' : 'to cross'}` }; }
    if (what === 'hold') { delete a.tc; delete a.tr; a.th = g.x.sim + 25 * fast(g); return { ok: true, text: 'Holding short' }; }
  } return { ok: false, reason: 'It has moved on' };
}
// The net under him: two clearances that do not go together. Whoever is on the way in goes round, there and then, and the one on the ground has the runway. Only an
// emergency, or one that is over the threshold already, still lands: then the other goes behind it. Returns who that is.
const NET = 2.5;
function clash(g, a, rw) {
  const need = runsOut(g, a, rw, !!a.dep && a.zg === a.zones.length - 1); if (g.state.aircraft.some(x => x.phase === 'approach' && x.runway === rw.id && !x.ga && etaOf(x) < need)) a.tr = 1;  // tr: he said so although it is tight, so it holds until this one has gone
  const L = g.state.aircraft.filter(x => x.phase === 'approach' && x.runway === rw.id && !x.ga && etaOf(x) < need - NET).sort((x, y) => y.u - x.u); if (!L.length) return null;
  const u = g._ac.get(rw.user); if (u && u !== a && u.phase !== 'approach') return u.phase === 'goaround' ? null : u;      // somebody is rolling on it: when that one is off
  if (L[0].emerg || L[0].u > -1.6) return L[0]; if (L.some(x => x.emerg)) return L.find(x => x.emerg);
  for (const x of L) { const near = x.u >= -46; x.sq = a.id; x.ro = a.flight; if (!sendRound(g, x)) { delete x.sq; delete x.ro; } else if (!near) wentRound(g, x, rw); } return null;
}
const why = a => { const t = (a.hold || '').split(': ')[1]; return t && !/clearance/.test(t) ? t : 'going'; };   // what it is still waiting for
const waits = (g, a) => a.zreq && g.x.sim - a.zseen < .5 && (a.phase === 'taxi_out' || a.phase === 'taxi_in');
// Everybody he has to do with, as strips: soonest first. s: seconds until it is over the threshold, or how long it has been waiting.
export function strips(g) {
  const L = [], M = g.state.man; if (!(M && M.on)) return L; const sim = g.x.sim, P = pat(g), G = mans(g, 'g'), A = mans(g, 'a'), base = (a, kind, rw, s) => ({ id: a.id, kind, flight: a.phase === 'turnaround' ? a.outF || a.flight : a.flight, type: a.type, rw: rw ? (a.phase === 'taxi_out' && a.dep ? depName(g, rw) : rwName(rw)) : '', s, emerg: a.emerg ? 1 : 0 }), timed = (a, t0, Q = P) => ({ held: a.th > sim ? 1 : 0, urgent: sim - t0 > Q * .6 && !(a.th > sim), left: Math.max(0, 1 - (sim - t0) / Q) });
  for (const a of g.state.aircraft) {
    if (a.phase === 'approach' && !a.ga) { const rw = g.state.objects[a.runway], t = works(g, rw); if (!rw || !t && !A) continue; const s = Math.max(0, etaOf(a)), pace = !!A && a.u < -10; if (s > 24 || !t && !pace) continue; const nm = Math.max(0, -a.u * TILE / 1.852), v = a.slow ? ', slower' : a.fast ? ', faster' : '';
      L.push({ ...base(a, t ? 'arr' : 'fin', rw, s), nm, said: !t || a.tl ? 1 : 0, urgent: t && !a.tl && a.u > -24, tg: a.cir > 1, pace, text: (a.tl ? (a.cir > 1 ? 'cleared touch and go' : 'cleared to land') : nm < 1 ? 'short final' : nm.toFixed(0) + ' miles') + v });
    } else if (A && coming(g, a)) { const rw = expects(g, a), T = a.readyT - sim, q = a.aq || sim; if (M.rw && rw && rw.id !== M.rw) continue;
      L.push({ ...base(a, 'app', rw, Math.max(0, T) + 20), ...timed(a, q), said: a.ta ? 1 : 0, pace: a.phase === 'inbound' && T > 1, text: a.ta ? 'cleared, comes in when it can' : a.phase === 'hold' ? 'holding' + (a.hold && a.why !== 'tower' ? ': ' + a.hold.charAt(0).toLowerCase() + a.hold.slice(1) : '') : T > 1 ? `${Math.ceil(T)} s out` : 'ready for the approach' });
    } else if (G && a.phase === 'turnaround' && a.pq && sim - a.pqs < 4) L.push({ ...base(a, 'push', null, sim - a.pq), ...timed(a, a.pq, gpat(g)), said: a.tp ? 1 : 0, text: a.tp ? 'pushing back' : a.th > sim ? 'holding at the stand' : 'ready to push back' });
    else if (G && a.gfO > sim - 1.6 && g._ac.get(a.gfA)) L.push({ ...base(a, 'give', null, a.stuck || 0), said: 0, held: 0, urgent: a.stuck > 6, left: Math.max(0, 1 - (a.stuck || 0) / 12), text: 'giving way to ' + g._ac.get(a.gfA).flight });
    else if (waits(g, a)) { const rw = g.state.objects[a.zrw]; if (!works(g, rw)) continue; const dep = !!a.dep && a.zg === a.zones.length - 1, n = next(g, rw);
      L.push({ ...base(a, dep ? 'dep' : 'cross', rw, sim - a.zreq), ...timed(a, a.zreq, tail(a) ? 4 * fast(g) : gpat(g)), said: a.tc ? 1 : 0, text: a.tc ? 'cleared, ' + why(a) : a.th > sim ? 'holding' : dep ? 'ready to go' : 'wants to cross', gap: n ? n.s : 99, need: runsOut(g, a, rw, dep), nextF: n ? n.a.flight : '' }); }
  } return L;
}
const next = (g, rw) => { let b = null; for (const a of g.state.aircraft) if (a.phase === 'approach' && a.runway === rw.id) { const s = etaOf(a); if (!b || s < b.s) b = { a, s }; } return b; };
