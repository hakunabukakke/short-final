// Ice. Snow falling between 0 and -20 degrees sticks to wings, and so does frost on a damp morning just below freezing. Whoever leaves then is
// sprayed first: in a de-ice bay on the way to the runway, or else by a truck at the stand, which takes longer. The airline pays for it.
import { AIRCRAFT, G, N } from '../config.js';
import { idx } from './util.js';
import { D8 } from './geom.js';
import { earn } from './economy.js';

export const wet = w => w.kind === 'snow' || w.kind === 'rain' || w.kind === 'storm';
export function icing(g) { // '' or what kind of ice
  const w = g.state.weather, T = w.temp, h = (g.state.time % 1440) / 60; if (wet(w) && T <= 0 && T >= -20) return 'snow';
  return !wet(w) && T <= 0 && T >= -5 && T - w.dew <= 3 && h >= 3.5 && h < 9 ? 'frost' : '';
}
export const FEE = { S: 450, M: 1900, L: 4800 }, SPRAY = { S: 2, M: 3.4, L: 5 }; // what it costs the airline; seconds in the bay
export function sprayed(g, ac, o) {
  ac.deiced = 1; const f = FEE[AIRCRAFT[ac.type].stand]; if (ac.kind !== 'own') earn(g, 'deicing', f, ac.x, ac.y, 'De-icing'); if (o) { o.done = (o.done || 0) + 1; o.sum = (o.sum || 0) + (ac.kind !== 'own' ? f : 0); }
}
// The taxiway through the bay: three tiles in the middle, from one end to the other.
export const laneOf = o => o.rot > 3 ? [0, 2, 4].map(k => { const a = o.rot & 1 ? o.da + 2 : o.da + k, b = o.rot & 1 ? o.db + k : o.db + 2; return [(a - 1 - b) / 2, (a - 1 + b) / 2]; }) : [0, 1, 2].map(k => o.rot & 1 ? [o.x + 1, o.y + k] : [o.x + k, o.y + 1]);
export function laneOk(st, o) { const l = laneOf(o), d = [l[1][0] - l[0][0], l[1][1] - l[0][1]], taxi = ([x, y]) => x >= 0 && y >= 0 && x < N && y < N && st.ground[idx(x, y)] === G.TAXI; return l.every(taxi) && taxi([l[0][0] - d[0], l[0][1] - d[1]]) && taxi([l[2][0] + d[0], l[2][1] + d[1]]); }
export const baysOf = g => (g._byKind.deice || []).filter(o => o.ok);
// Both ways through each bay: the tiles in the order they are rolled over, and the heading.
export function ways(g) { const out = []; for (const o of baysOf(g)) { const l = laneOf(o).map(([x, y]) => idx(x, y)); for (const back of [0, 1]) { const T = back ? l.slice().reverse() : l, dx = T[1] % N - T[0] % N, dy = Math.round((T[1] - T[0] - dx) / N); out.push({ o, T, d: D8.findIndex(d => d[0] === dx && d[1] === dy) }); } } return out; }
