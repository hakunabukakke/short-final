// The player in the tower. state.man = { on, pos, rw, n, run, best, ga, day, up }: switched on, the positions he works ('g' ground, 't' tower, 'a' approach),
// the runway (0: all of them), and how he is doing. Ground: pushing back, and who goes first. Tower: landings, departures, crossings. Approach: in the order
// he likes, slower or faster. Where he works nobody moves without his word: they wait at the stand, at the line or in the air, and who is not cleared to land goes round.
// When he says nothing at all for a while the tower goes back to automatic as a whole (manTick), so the airport can never be stuck on him. aircraft.js carries it out.
import { AIRCRAFT, takeRoll, vRot } from '../config.js';
import { addRating } from './economy.js';
import { etaOf, runsOut, sendRound, rwName, depName, putFirst } from './aircraft.js';
import { expects } from './arrive.js';

export const SELF = -9, QUIET = 90;                                          // tiles out where somebody who has not been cleared to land goes round; seconds without a word, while somebody asks, until the tower runs by itself again
const DAY = 1.5;                                                             // rating he can earn in a day
export const RANKS = [[0, 'Trainee'], [40, 'Ground controller'], [150, 'Tower controller'], [500, 'Senior controller'], [1500, 'Shift supervisor'], [5000, 'Tower chief']];
export const rankOf = n => RANKS.reduce((r, q) => n >= q[0] ? q : r, RANKS[0]);
export const nextRank = n => RANKS.find(q => q[0] > n) || null;
const mans = (g, p) => { const m = g.state.man; return m && m.on && g._towers > 0 && !g.x.closed && (m.pos || 't').includes(p) ? m : null; };
export const works = (g, rw) => { const m = mans(g, 't'); return m && rw && (!m.rw || m.rw === rw.id) ? m : null; };
const fast = g => Math.max(1, g.state.speed);

export function setTower(g, on, rw, pos) {
  if (on && !(g._towers > 0)) return { ok: false, reason: 'Build a control tower first' };
  const m = g.state.man || (g.state.man = { on: 0, rw: 0, n: 0, run: 0, best: 0, ga: 0, up: 0 }); m.on = on ? 1 : 0; if (pos !== undefined) m.pos = 'gta'.split('').filter(c => pos.includes(c)).join('') || 't'; m.pos = m.pos || 't'; if (rw !== undefined) m.rw = g._rws.some(r => r.id === rw) ? rw : 0; if (!on) m.run = 0; m.q = 0;
  for (const a of g.state.aircraft) { if (!on || !m.pos.includes('t')) { delete a.tc; delete a.tr; delete a.tl; delete a.luw; } if (!on || !m.pos.includes('g')) { delete a.tp; delete a.pq; go(a); } if (!on || !m.pos.includes('a')) { delete a.ta; delete a.aq; delete a.ask; } } return { ok: true };
}
// Seconds until whoever he has cleared onto this runway has left it again.
export function promised(g, rw) { let n = 0; for (const a of g.state.aircraft) if (a.tc === rw.id && waits(g, a)) n = Math.max(n, runsOut(g, a, rw, leaves(a)) + 1); return n; }
const go = a => { delete a.ts; delete a.tsp; };
// Once a second. Nobody has answered for a long time: he is not there any more.
export function manTick(g) {
  const m = g.state.man; if (!m || !m.on) return; m.q = strips(g).some(s => !s.said && !s.held && s.kind !== 'give') ? (m.q || 0) + 1 : Math.max(0, (m.q || 0) - 3);
  if (m.q === 60 * fast(g)) g.emit({ type: 'tower', text: 'Anybody in the tower? They are waiting for you' }); if (m.q > QUIET * fast(g)) { setTower(g, false); g.emit({ type: 'tower', text: 'No answer for a while, so the tower is back on automatic' }); }
}
// At the hold line. 2: cleared, 0: waiting for him.
export function word(g, ac, rw) { if (ac.tc !== rw.id) return 0; if (ac.tr && !ac.luw) clash(g, ac, rw); return 2; }
// It was cleared in good time, but whoever was on the runway took too long and now the next one is too close: it says so, and he decides again.
export function unable(g, ac, x) { delete ac.tc; delete ac.tr; delete ac.luw; ac.zreq = g.x.sim; g.emit({ type: 'tower', text: `${ac.flight}: unable, ${x.flight} is too close now. Holding short` }); }
// For unjam.js: it stands there because of him, and everybody behind it has stood too long. It goes on, and that is that. false: it was not him
export function overdue(g, a) { if (a.ts) { go(a); g.emit({ type: 'tower', text: a.flight + ' is in the way and goes on' }); return true; } const rw = g.state.objects[a.zrw]; if (a.luw) { delete a.luw; return true; } if (!waits(g, a) || a.tc === a.zrw || !works(g, rw)) return false; a.tc = rw.id; g.emit({ type: 'tower', text: a.flight + ' is in the way and goes on' }); return true; }
const tail = a => a.phase === 'rollout';   // it has just landed and its tail is still on the runway behind
export function went(g, ac, rw, dep) { const m = works(g, rw), by = ac.tc === rw.id; delete ac.tc; delete ac.tr; if (m && by) { ac.tb = 1; good(g, m, 1); } }
function good(g, m, k) { m.n++; m.run += k; if (m.run > m.best) m.best = m.run; const d = Math.floor(g.state.time / 1440); if (m.day !== d) { m.day = d; m.up = 0; } if (m.run % 10 < k && m.up < DAY) { m.up = +(m.up + .25).toFixed(2); addRating(g, .25); } }
// Short final and not cleared: round it goes. True when it has gone.
export function onFinal(g, ac, rw) { if (ac.tl || ac.u < SELF) return false; const m = works(g, rw); if (!m || ac.emerg) { ac.tl = 2; return false; } ac.told = 1; m.run = 0; g.emit({ type: 'tower', text: ac.flight + ' had no landing clearance and goes around' }); return sendRound(g, ac); }
export function touched(g, ac, rw) { const m = works(g, rw); if (m && ac.tl === 1) { good(g, m, ac.sq ? 2 : 1); if (ac.sq) g.emit({ type: 'tower', text: 'Nice gap', good: 1 }); } delete ac.tl; delete ac.sq; }
export function wentRound(g, ac, rw) { const m = works(g, rw), u = rw && g._ac.get(rw.user); delete ac.tl; if (m && (ac.sq || u && u.tb) && !ac.told) { m.ga++; m.run = 0; addRating(g, -.5); g.emit({ type: 'tower', text: ac.flight + ' goes around: ' + (ac.ro || u && u.flight || 'somebody') + ' has the runway' }); } delete ac.ro; delete ac.sq; delete ac.told; }

// Ground: ready to push. Approach: ready to come in. pq, aq: since when it has been asking.
export function mayPush(g, a) { const m = mans(g, 'g'), t = g.x.sim; if (!m || a.emerg || a.med) return true; if (!a.pq || t - a.pqs > 4) a.pq = t; a.pqs = t; return !!a.tp; }
export function pushed(g, a) { const m = mans(g, 'g'); if (m && a.tp) good(g, m, 1); delete a.tp; delete a.pq; }
export function mayCome(g, a) { const m = mans(g, 'a'); if (!m || a.emerg || a.med || a.ta) return true; if (!a.aq) a.aq = g.x.sim; return false; }
export function came(g, a) { const m = mans(g, 'a'); if (m && a.ta === 1) good(g, m, 1); delete a.ta; delete a.aq; delete a.ask; }
// 'Reduce speed', 'keep your speed up': what is left of it is flown off a little at a time. Seconds later at the field, or sooner.
export function askPace(a, dt) { if (!a.ask || a.phase !== 'inbound') return; const k = Math.sign(a.ask) * Math.min(Math.abs(a.ask), .3 * dt); a.readyT += k; a.ask = +(a.ask - k).toFixed(3); a.ease = +((a.ease || 0) + k / dt).toFixed(3); if (Math.abs(a.ask) < .01) delete a.ask; }
const EARLY = 16; // seconds before it has to be told that it may come in
const coming = (g, a) => (a.phase === 'hold' || a.phase === 'inbound' && a.readyT - g.x.sim < EARLY) && a.visible !== true;

export function command(g, id, what) {
  const a = g._ac.get(id), sim = g.x.sim; if (!a) return { ok: false, reason: 'It has moved on' }; if (g.state.man) g.state.man.q = 0;
  if (mans(g, 'g')) {
    if (a.phase === 'turnaround' && a.pq && sim - a.pqs < 4) { if (what === 'clear') { a.tp = 1; a.tryT = 0; return { ok: true, text: 'Push back approved' }; } if (what === 'hold') { delete a.tp; a.pq = sim; return { ok: true, text: 'Staying at the stand' }; } }
    if (what === 'stop') { if (!taxies(a)) return { ok: false, reason: 'It cannot stop there' }; a.ts = sim; return { ok: true, text: 'Holding position' }; } if (what === 'go' && a.ts) { go(a); return { ok: true, text: 'Continuing' }; }
    if (what === 'first') { if (putFirst(g, a)) { good(g, g.state.man, 1); delete a.gfO; return { ok: true, text: 'Going first' }; } delete a.gfO; return { ok: false, reason: 'No room to let ' + a.flight + ' go first' }; }
  }
  if (mans(g, 'a')) {
    if (coming(g, a)) { if (what === 'clear') { a.ta = 1; return { ok: true, text: 'Cleared for the approach' }; } if (what === 'hold') { delete a.ta; a.aq = sim; return { ok: true, text: 'Holding' }; }
      if (what === 'slow' || what === 'fast') { if (a.phase !== 'inbound' || a.readyT <= sim) return { ok: false, reason: 'It is holding already' }; if (Math.abs(a.askd || 0) > 7 && Math.sign(a.askd) === (what === 'slow' ? 1 : -1)) return { ok: false, reason: what === 'slow' ? 'It cannot fly any slower' : 'It is as fast as it may go' }; const k = what === 'slow' ? 4 : -3; a.ask = (a.ask || 0) + k; a.askd = (a.askd || 0) + k; return { ok: true, text: what === 'slow' ? 'Reducing speed' : 'Speeding up' }; } }
    if (a.phase === 'approach' && (what === 'slow' || what === 'fast')) { if (a.u > -10) return { ok: false, reason: 'Too close in to change speed' }; if (what === 'slow') { if (a.fast) delete a.fast; else a.slow = 1; } else if (a.slow) delete a.slow; else a.fast = 1; return { ok: true, text: a.slow ? 'Reducing speed' : a.fast ? 'Speeding up' : 'Normal speed' }; }
  }
  const rw = g.state.objects[a.phase === 'approach' || lined(a) ? a.runway : a.zrw]; if (!a || !rw) return { ok: false, reason: 'It has moved on' }; if (!works(g, rw)) return { ok: false, reason: 'The tower is on automatic' };
  if (a.phase === 'approach') {
    if (what === 'clear') { a.tl = 1; return { ok: true, text: `Runway ${rwName(rw)}, cleared ${a.cir > 1 ? 'touch and go' : 'to land'}` }; }
    if (what === 'round') { if (a.emerg) return { ok: false, reason: 'It is an emergency. It has to land' }; if (a.u > -1.2) return { ok: false, reason: 'It is over the runway already' }; a.told = 1; if (!sendRound(g, a)) { delete a.told; return { ok: false, reason: 'Wait until it is on final' }; } return { ok: true, text: 'Going around' }; }
  } else if (lined(a)) { if (what === 'clear') { delete a.luw; good(g, g.state.man, 1); return { ok: true, text: 'Cleared for takeoff' }; }
  } else if (waits(g, a)) {
    if (what === 'clear') { a.tc = rw.id; delete a.tr; delete a.luw; const b = clash(g, a, rw); return { ok: true, text: b ? 'Going behind ' + b.flight : leaves(a) ? 'Cleared for takeoff' : 'Cleared to cross' }; }
    if (what === 'line' && leaves(a)) { a.tc = rw.id; a.luw = 1; delete a.tr; return { ok: true, text: 'Line up and wait' }; }
    if (what === 'hold') { delete a.tc; delete a.tr; delete a.luw; return { ok: true, text: 'Holding short' }; }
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
const leaves = a => !!a.dep && a.zg === a.zones.length - 1, lined = a => !!a.luw && (a.phase === 'lineup' || a.phase === 'taxi_out' && a.dep && a.zg === a.zones.length), taxies = a => (a.phase === 'taxi_in' || a.phase === 'taxi_out') && a.zr >= a.zg && !a.ghost && !a.towed && !(a.dep && a.zg === a.zones.length);
export const canStop = (g, a) => !!mans(g, 'g') && taxies(a);
const why = a => { const t = (a.hold || '').split(': ')[1]; return t && !/clearance/.test(t) ? t : 'going'; };   // what it is still waiting for
const waits = (g, a) => a.zreq && g.x.sim - a.zseen < .5 && (a.phase === 'taxi_out' || a.phase === 'taxi_in');
// Everybody he has to do with, as strips: soonest first. s: seconds until it is over the threshold, or how long it has been waiting.
export function strips(g) {
  const L = [], M = g.state.man; if (!(M && M.on)) return L; const sim = g.x.sim, G = mans(g, 'g'), A = mans(g, 'a'), base = (a, kind, rw, s) => ({ id: a.id, kind, flight: a.phase === 'turnaround' ? a.outF || a.flight : a.flight, type: a.type, rw: rw ? (a.phase === 'taxi_out' && a.dep ? depName(g, rw) : rwName(rw)) : '', s, emerg: a.emerg ? 1 : 0 }), timed = (t0, Q = 20) => ({ urgent: sim - t0 > Q * fast(g) });
  for (const a of g.state.aircraft) {
    if (a.phase === 'approach' && !a.ga) { const rw = g.state.objects[a.runway], t = works(g, rw); if (!rw || !t && !A) continue; const s = Math.max(0, etaOf(a)), pace = !!A && a.u < -10; if (s > 24 || !t && !pace) continue; const v = a.slow ? ', slower' : a.fast ? ', faster' : '';
      L.push({ ...base(a, t ? 'arr' : 'fin', rw, s), said: !t || a.tl ? 1 : 0, urgent: t && !a.tl && a.u > -24, tg: a.cir > 1, pace, text: (a.tl ? (a.cir > 1 ? 'cleared touch and go' : 'cleared to land') : s < 4 ? 'short final' : `lands in ${Math.ceil(s)} s`) + v });
    } else if (A && coming(g, a)) { const rw = expects(g, a), T = a.readyT - sim, q = a.aq || sim; if (M.rw && rw && rw.id !== M.rw) continue;
      L.push({ ...base(a, 'app', rw, Math.max(0, T) + 20), ...timed(q), said: a.ta ? 1 : 0, pace: a.phase === 'inbound' && T > 1, text: a.ta ? 'cleared in' + (a.hold && a.why !== 'tower' ? ': ' + low(a.hold) : '') : a.phase === 'hold' ? 'circling, waiting for you' : T > 1 ? `${Math.ceil(T)} s out` : 'ready for the approach' });
    } else if (G && a.phase === 'turnaround' && a.pq && sim - a.pqs < 4) L.push({ ...base(a, 'push', null, sim - a.pq), ...timed(a.pq, 40), said: a.tp ? 1 : 0, text: a.tp ? 'approved' + (a.hold && !/clearance/.test(a.hold) ? ': ' + low(a.hold) : '') : 'ready to push back' });
    else if (G && a.ts && taxies(a)) L.push({ ...base(a, 'taxi', null, sim - a.ts), ...timed(a.ts, 40), said: 0, held: sim - a.ts > 40 * fast(g) ? 0 : 1, text: 'stopped, waiting for you' });
    else if (G && a.gfO > sim - 1.6 && g._ac.get(a.gfA)) L.push({ ...base(a, 'give', null, a.stuck || 0), said: 0, urgent: a.stuck > 6, text: 'giving way to ' + g._ac.get(a.gfA).flight });
    else if (lined(a)) { const rw = g.state.objects[a.runway]; if (!works(g, rw)) continue; const n = next(g, rw); L.push({ ...base(a, 'roll', rw, 0), said: 0, urgent: !!n && n.s < 10, text: 'lined up', gap: n ? n.s : 99, need: rollTime(a) }); L[L.length - 1].nextF = n ? n.a.flight : ''; L[L.length - 1].rw = depName(g, rw); }
    else if (waits(g, a)) { const rw = g.state.objects[a.zrw]; if (!works(g, rw)) continue; const dep = leaves(a), n = next(g, rw), t = timed(a.zreq); if (tail(a)) t.urgent = true;
      L.push({ ...base(a, dep ? 'dep' : 'cross', rw, sim - a.zreq), ...t, said: a.tc ? 1 : 0, text: a.tc ? (a.luw ? 'line up, ' : 'cleared, ') + why(a) : dep ? 'ready to go' : tail(a) ? 'tail is on the runway' : 'wants to cross', gap: n ? n.s : 99, need: runsOut(g, a, rw, dep), nextF: n ? n.a.flight : '' }); }
  } return L;
}
const low = t => t.charAt(0).toLowerCase() + t.slice(1), rollTime = a => 2 * (takeRoll(a.type) - .5) / vRot(a.type) + 1.9;
const next = (g, rw) => { let b = null; for (const a of g.state.aircraft) if (a.phase === 'approach' && a.runway === rw.id) { const s = etaOf(a); if (!b || s < b.s) b = { a, s }; } return b; };
