// Ground control's look ahead. Everybody on the taxiways has a place in one clearance order and a way to go, tile by tile; whoever wants a tile waits
// until those before it in the order have left it. So the order alone says how the next minutes will go. This plays it through, roughly, to compare one
// order (or one way) with another before anything is changed. It only advises: who may actually be moved up the order is decided in aircraft.js.
import { AIRCRAFT, vTd } from '../config.js';
import { LEN } from './util.js';
import { pathOf, TD } from './aircraft.js';
import { noseAt } from './graph.js';

const PUSH = .66, SWING = 3.6, AGAIN = .7;                                   // tiles a second behind the tug, seconds to line up and let go of it, and what a stop costs
const IDLE = .8;                                                              // standing on a taxiway is worse than standing at the ramp: it is in the way there, with its engines running
const vOf = x => AIRCRAFT[x.type].taxi * .9;
const weight = (x, now) => (AIRCRAFT[x.type].stand === 'L' ? 1.35 : AIRCRAFT[x.type].stand === 'M' ? 1.2 : 1) + (x.kind === 'visitor' ? 0 : .2) + (x.emerg ? 3 : 0) + (x.psT && (x.phase === 'pushback' || x.phase === 'taxi_out') ? Math.min(1.6, Math.max(0, now - x.psT) / 70) : 0); // and whoever has waited long already counts for more
const book = (S, r, t, len) => { let l = S.get(r); if (!l) S.set(r, l = []); let i = 0; while (i < l.length && l[i][0] < t + len) { if (l[i][1] > t) t = l[i][1]; i++; } l.splice(i, 0, [t, t + len]); return t; }; // the first gap on this runway that is long enough

// alt: { id, ord, claims, nx } puts one of them elsewhere in the order, or on another way; without: nobody by that id. Returns the cost, in seconds for everybody
// together, when each tile comes free for good, and when each of them is done.
export function foresee(g, alt = null, without = 0) {
  if (!alt && !without && g._fore && g._fore.t === g.x.sim && g._fore.k === g.x.ord + ':' + (g._moved || 0)) return g._fore;
  const L = []; for (const a of g.state.aircraft) if (a.ord && a.id !== without) L.push(a); const at = a => alt && alt.id === a.id ? alt.ord : a.ord; L.sort((a, b) => at(a) - at(b));
  const rel = new Map(), S = new Map(), fin = new Map(); let cost = 0; const till = (t, v) => { const o = rel.get(t); if (o === undefined || o < v) rel.set(t, v); };
  const down = x => Math.max(0, TD - x.u) / (vTd(x.type) + 1.4);
  for (const x of L) { if (x.phase === 'approach' || x.phase === 'flare') { const d = down(x); book(S, x.runway, Math.max(0, d - 1.6), (x.occ || 5) + 1.6); } else if (x.phase === 'rollout') book(S, x.runway, 0, Math.max(.5, (x.occ || 5) - (g.x.sim - (x.tdT || g.x.sim)))); else if (x.phase === 'takeoff' || x.phase === 'lineup') book(S, x.runway, 0, x.phase === 'takeoff' ? 3 : 6); }
  for (const x of L) {
    const h = LEN(x.type) / 2, v = vOf(x), me = alt && alt.id === x.id ? alt : x; if (x.ghost || x.phase === 'takeoff' || x.phase === 'climb') continue; if (x.wt || x.halt !== undefined) { for (let i = x.cr; i < x.claims.length; i++) till(x.claims[i].t, 40); continue; }
    let cl = x.claims, zs = x.zones, i = x.cr || 0, cg = x.cg, zg = x.zg, s = x.s || 0, t = 0, dep = x.dep, ds = x.ds, land = 0, out = 0, vl = v; if (!cl) continue; if (me !== x && me.zones) { cl = me.claims; zs = me.zones; i = 0; cg = me.cg; zg = 0; s = me.s; }
    if (x.phase === 'pushback') {
      const c1 = me.claims || x.claims, nx = me.nx || x.nx; if (!nx) continue; const P = pathOf(g, x), len = me.push || (P ? P.len : 3);
      if (x.stage > 0) t = x.stage === 1 ? Math.max(0, len - s) / PUSH + SWING : 2; else { for (const c of c1) { const r = rel.get(c.t); if (r > t) t = r; } for (const z of (me.zones1 || x.zones)) t = book(S, z.r, t, len / PUSH); t += len / PUSH + SWING + .4; }
      for (const c of c1) till(c.t, t); cl = nx.claims; zs = nx.zones; i = 0; cg = 0; zg = 0; s = 0; dep = !nx.to; ds = nx.ds; while (cg < cl.length && cl[cg].a < h + .16) cg++;
    } else if (x.phase === 'approach' || x.phase === 'flare' || x.phase === 'rollout') { land = 1; t = x.phase === 'rollout' ? 0 : down(x); out = zs.length ? zs[0].b : 0; vl = Math.max(v, out / Math.max(1.5, (x.occ || 5))); if (x.phase === 'rollout') vl = Math.max(v, x.speed * .7); }
    const N$ = [s], A$ = [t], n = cl.length; let j = i; const go = (to, free) => { if (to > s) { t += (Math.min(to, Math.max(s, out)) - s) / vl + Math.max(0, to - Math.max(s, out)) / v; s = to; } if (free > t + .05) { if (land && s < out + 2 * h) cost += (free - t) * 40; else cost += (free - t) * IDLE; t = free + AGAIN; } N$.push(s); A$.push(t); };
    for (let k = i; k < n; k++) { const c = cl[k];
      while (zg < zs.length && noseAt(zs[zg]) - h <= c.a - h - .3) { const z = zs[zg]; let r = 0; if (ds !== undefined && ds < z.a) { go(ds, 0); t += 6; ds = undefined; } if (dep && zg === zs.length - 1) { go(noseAt(z) - h, 0); go(s, book(S, z.r, t, 7)); zg++; continue; } for (let m = Math.max(k, cg); m < n && cl[m].a < z.b + 2 * h + .8; m++) r = Math.max(r, rel.get(cl[m].t) || 0); go(noseAt(z) - h, r); const w = book(S, z.r, t, (z.b - z.a + 2 * h) / 1.4 + .5); if (w > t + .05) go(s, w); zg++; }
      if (k >= cg) { const r = rel.get(c.t) || 0; if (r > t || c.a - h - .3 > s) go(Math.max(s, c.a - h - .3), r); }
    }
    while (zg < zs.length) { const z = zs[zg]; go(noseAt(z) - h, 0); if (dep && zg === zs.length - 1) go(s, book(S, z.r, t, 7)); zg++; }
    const end = n ? Math.max(s, cl[n - 1].b) : s; go(end, 0); let q = 0; // and when its tail has left each of them
    for (; j < n; j++) { const e = cl[j].b + h + .1; while (q + 1 < N$.length && N$[q + 1] <= e) q++; till(cl[j].t, Math.min(t + (dep || cl[j].b < end - .1 ? .8 : .3), A$[q] + Math.max(0, e - N$[q]) / (e <= out ? vl : v))); }
    fin.set(x.id, t); cost += t * weight(x, g.x.sim);
  }
  const F = { t: g.x.sim, k: g.x.ord + ':' + (g._moved || 0), cost, rel, fin }; if (!alt && !without) g._fore = F; return F;
}
