// Nobody is ever stuck for good. The order on the taxiways (aircraft.js) is made so that a jam should not come about; this is the net under it, and it
// does not trust any of those rules. It only looks at one thing: who has not moved. Then it follows who waits for whom to the end of the chain.
//  - the chain bites its own tail: one of them is waved through the others
//  - it ends at somebody who waits for a gate, in the way: he gets a gate if there is one, or a tug takes him off the taxiway
//  - it ends at a runway or at somebody moving: that is a queue, and queues have a limit too
// Whatever the reason, nobody on a taxiway stands still longer than LONG, and nobody waits there for a gate longer than GATE.
import { landingMinima, shutIn } from './weather.js';
export const SOON = 22, LONG = 240, GATE = 330;
const MOVES = { taxi_in: 1, taxi_out: 1, lineup: 1, pushback: 1, rollout: 1, parking: 1 };
const byId = (g, id) => id > 0 ? g.state.aircraft.find(a => a.id === id) || null : null;

// Who is this one waiting for, right now? null: nobody in particular
export function waitsFor(g, a) {
  const push = a.phase === 'pushback', first = c => { const q = g._q.get(c.t); return q && q[0].id !== a.id ? byId(g, q[0].id) : null; }; if (push && a.stage > 0 || !a.claims) return null;
  for (const c of push ? a.claims : a.claims.slice(a.cg, a.cg + 1)) { const x = first(c); if (x) return x; }
  const z = a.zones && a.zones[push ? 0 : a.zg], rw = a.phase === 'lineup' ? g.state.objects[a.runway] : z && g.state.objects[z.r]; if (!rw) return null; const x = byId(g, rw.user || rw.next || rw.lu); return x === a ? null : x;
}
export function chainOf(g, a) { const l = [a]; for (;;) { const e = l[l.length - 1]; if (l.length > 1 && !(MOVES[e.phase] && e.speed < .05)) return { l, end: 'moves' }; if (e.wt) return { l, end: 'gate' }; if (e.ts) return { l, end: 'told' }; const x = waitsFor(g, e); if (!x) return { l, end: 'free' }; const i = l.indexOf(x); if (i >= 0) return { l: l.slice(i), end: 'loop' }; l.push(x); } }

const note = (g, why, l) => { g.debug.jam = why + ' ' + Math.round(g.state.time) + ': ' + l.map(a => a.flight + ' ' + a.phase + ' at ' + a.x.toFixed(0) + ',' + a.y.toFixed(0) + ' [' + (a.hold || '') + ']').join(' > '); if (g.onJam) g.onJam(g.debug.jam, l); };
// In the ring somebody holds short of a runway for one that has landed, and cannot turn off because of those who hold short: he goes across in front of it.
const crosser = (g, l) => l.find((a, i) => { const x = l[(i + 1) % l.length], z = a.zones && a.zones[a.zg], rw = z && g.state.objects[z.r]; return (a.phase === 'taxi_in' || a.phase === 'taxi_out' && !(a.dep && a.zg === a.zones.length - 1)) && rw && (rw.user === x.id || rw.lu === x.id || rw.next === x.id) && !(a.claims[a.cg] && g._q.get(a.claims[a.cg].t) && g._q.get(a.claims[a.cg].t)[0].id !== a.id); });
export function unjam(g, act) { // once a second. act: what aircraft.js lets us do: pass(a), gate(a), tow(a)
  const st = g.state, sim = g.x.sim, D = g.debug, open = g._rws.some(r => !r.closed && !r.snowed) && !landingMinima(g).closed && !shutIn(g, 1, true), late = [];
  for (const a of st.aircraft) {
    if (a.ghost && !a.towed) { if (act.done(a)) { D.jamDone = (D.jamDone || 0) + 1; continue; } const q = a.jp; if (!q || Math.abs(q[0] - a.x) + Math.abs(q[1] - a.y) > .3 || !open) a.jp = [+a.x.toFixed(2), +a.y.toFixed(2), +sim.toFixed(1)]; else if (sim - q[2] > 90) { note(g, 'ghost', [a]); act.tow(a); D.jamTow = (D.jamTow || 0) + 1; } continue; } // not even that helped
    if (!MOVES[a.phase] || a.towed || a.halt !== undefined || a.wt || a.ts || a.show && !(g.x.show && g.x.show.go) || a.ds !== undefined && a.dz) { if (a.jp) delete a.jp; continue; }
    const p = a.jp; if (!p || Math.abs(p[0] - a.x) + Math.abs(p[1] - a.y) > .3 || !open) { a.jp = [+a.x.toFixed(2), +a.y.toFixed(2), +sim.toFixed(1)]; continue; } if (sim - p[2] > SOON && !(a.phase === 'pushback' && a.stage > 0 || a.speed > .05)) late.push(a);
  }
  late.sort((a, b) => a.jp[2] - b.jp[2] || a.id - b.id); let done = 0;
  for (const a of late) { const { l, end } = chainOf(g, a), t = sim - a.jp[2];
    { const e = l[l.length - 1]; if (end === 'free' && e !== a && !(e.jp && sim - e.jp[2] > SOON)) continue; } // whoever is at the head has only just stopped, to line up say: that is a queue
    if (end === 'told') { if (t > LONG) act.told(l[l.length - 1]); continue; }   // the player has stopped it
    if (end === 'loop' && l.some(a => a.zreq && act.told(a))) { done = 1; break; }   // or it waits for his word, and he cannot know that it stands in its own way
    if (end === 'loop') { const o = crosser(g, l) || l.slice().sort((p, q) => (q.phase === 'taxi_in') - (p.phase === 'taxi_in') || p.ord - q.ord)[0]; note(g, 'loop', l); act.pass(o); D.jamLoop = (D.jamLoop || 0) + 1; done = 1; break; }
    if (end === 'gate') { const w = l[l.length - 1]; note(g, 'gate', l); if (act.gate(w)) D.jamGate = (D.jamGate || 0) + 1; else { act.tow(w); D.jamTow = (D.jamTow || 0) + 1; } done = 1; break; }
    if (t > (end === 'moves' ? LONG * 2 : LONG) && !(end === 'moves' && a.phase === 'pushback')) { /* at its stand it is in nobody's way */ const o = end === 'free' ? l[l.length - 1] : a; if (act.told(o) || l.some(a => act.told(a))) { done = 1; break; } note(g, end, l); act.pass(o); D.jamLong = (D.jamLong || 0) + 1; done = 1; break; }
  }
  if (!done && open) for (const w of st.aircraft) if (w.wt && sim - w.wt > GATE) { if (!act.gate(w)) { act.tow(w); D.jamTow = (D.jamTow || 0) + 1; } break; }
}
