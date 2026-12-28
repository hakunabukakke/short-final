// Landed, and no gate free: where an aircraft can wait on the ground without shutting anybody in.
// A bay is a straight run of taxiway as long as the aircraft. While somebody waits there nobody else is sent over it, so it only counts as one
// if every stand can still get to a runway, and a landing to the stands, without it.
import { N, AIRCRAFT, G } from '../config.js';
import { LEN } from './util.js';
import { D8, turn8 } from './geom.js';
import { graphOf, standEntry, route } from './graph.js';
export const STEPS = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2];
const MOST = 4;                                                             // no more than this many waiting for a gate at a time

// Pavement somebody is waiting on, or will be: nobody else is routed over it.
export function setParked(g) { let P = null; for (const a of g.state.aircraft) if (a.wh) for (const t of a.wh) (P ||= new Map()).set(t, a.id); g._park = P; return P; }
export const onParked$ = (g, claims, own) => { const P = g._park; return !!P && claims.some(c => P.has(c.t) && P.get(c.t) !== own); };
export const waiters = g => g.state.aircraft.filter(a => a.wh);

const next = (gr, t, d) => { if (gr.links[t] >> d & 1) return t + D8[d][0] + D8[d][1] * N; const c = gr.cross.get(t * 8 + d); return c ? c.to : -1; };
// Is everything that matters still joined up without these tiles? 0 no, 1 yes but nobody else can land and get in, 2 yes.
function joined(g, shut) {
  const gr = graphOf(g), near = new Set(), seen = new Uint8Array(N * N), stack = []; let first = -1; const need = [];
  for (const s of g._stands) if (s.linked) { const e = standEntry(s); if (gr.comp[e] !== gr.comp[shut.values().next().value]) continue; if (shut.has(e)) return 0; need.push(e); }
  if (!need.length) return 0; first = need[0]; stack.push(first); seen[first] = 1; while (stack.length) { const t = stack.pop(); for (let d = 0; d < 8; d++) { const to = next(gr, t, d); if (to >= 0 && !seen[to] && !shut.has(to)) { seen[to] = 1; stack.push(to); } } }
  for (const e of need) if (!seen[e]) return 0; let out = 0, inn = 0;
  for (const rw of g._rws) for (const c of gr.conns[rw.id] || []) if (seen[c.t]) { const q = rw.active ? rw.len - c.p : c.p; if (rw.len - q > 14 || c.end) out = 1; if (q > 12) inn = 1; }
  return !out ? 0 : inn ? 2 : 1;
}
// Every bay for this length of aircraft: the tile its tail comes in on, which way it points, and the tiles it stands on.
export function bays(g, type) {
  const gr = graphOf(g), L = LEN(type), P = g._park, acts = g._rws.map(r => r.active).join(''), key = [gr.rev, acts, Math.round(L * 10), g._stands.filter(s => s.linked).length, P ? [...P.keys()].join() : ''].join('|'); g._bays ||= new Map(); let l = g._bays.get(key); if (l) return l; if (g._bays.size > 12) g._bays.clear(); g._bays.set(key, l = []);
  const connT = new Set(); for (const id in gr.conns) for (const c of gr.conns[id]) connT.add(c.t); const known = new Map();
  for (const t of gr.taxis) for (let d = 0; d < 8; d++) {
    const m = Math.max(1, Math.ceil((L / 2 - .4) / STEPS[d])), run = [t]; let ok = !connT.has(t); for (let k = 0; ok && k < 2 * m; k++) { const q = run[run.length - 1]; if (!(gr.links[q] >> d & 1)) { ok = false; break; } run.push(q + D8[d][0] + D8[d][1] * N); }
    if (!ok || run.some(q => gr.lanes.has(q) || gr.strip.has(q) || g._iceT && g._iceT.has(q) || P && P.has(q)) || connT.has(run[run.length - 1]) && run.length < 3) continue; const k = run.slice().sort((a, b) => a - b).join(); let v = known.get(k); if (v === undefined) { const shut = new Set(run); if (P) for (const q of P.keys()) shut.add(q); known.set(k, v = joined(g, shut)); } if (v) l.push({ t, d, m, run, v });
  } return l;
}
export const roomToWait = (g, type) => waiters(g).length < MOST && bays(g, type).length > 0;
// Goals for the route search: roll into the near end of a bay, pointing along it. Quick to reach, close to the stands it hopes for.
export function bayGoals(g, type, stands, bad) {
  const M = new Map(), E = stands.map(s => { const e = standEntry(s); return [e % N, (e / N) | 0]; }); for (const b of bays(g, type)) { if (bad.has(b)) continue; const c = b.run[b.m], x = c % N, y = (c / N) | 0; let near = 99; for (const [a, q] of E) near = Math.min(near, Math.abs(a - x) + Math.abs(q - y)); const l = M.get(b.t); const e = { b, c: near * .5 + (b.v < 2 ? 45 : 0) }; if (l) l.push(e); else M.set(b.t, [e]); }
  const goals = new Map(); for (const [t, l] of M) goals.set(t, dir => { for (const e of l) if (e.b.d === dir) return e.c; return -1; }); return { goals, at: (t, dir) => M.get(t).find(e => e.b.d === dir).b };
}
// Too sharp from a standstill, or turning round on a little block of taxiway: not something for a long aircraft.
export function hairpin(res, d, L) { const D = [d, ...res.steps.slice(1).map(s => s.dir)], n = Math.ceil(L * 1.5 + 2); if (D[1] !== undefined && turn8(d, D[1]) > 2) return true; if (L > 1) for (let i = 0; i < D.length; i++) for (let j = i + 1; j < D.length && j <= i + n; j++) if (turn8(D[i], D[j]) > 3) return true; return false; }
// From the bay, can it get to these stands once one is free?
export const reaches = (g, b, type, stands, own) => { const e = b.run[b.run.length - 1]; return stands.every(s => { const r = route(g, [{ tile: e, dir: b.d, mode: 0, cost: 0 }], new Map([[standEntry(s), () => 0]]), AIRCRAFT[type].stand, 0, own); return !!r && !hairpin(r, b.d, LEN(type)); }); };
