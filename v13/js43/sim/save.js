// Save format: plain JSON. Typed arrays become run-length text. Paths are stored as corner points and rebuilt.
import { N, AIRCRAFT } from '../config.js';
import { packArr, unpackArr } from './util.js';

export const SAVE_VERSION = 3;
const ARR = { ground: [Uint8Array, N * N], occ: [Uint16Array, N * N], scen: [Uint8Array, N * N], height: [Uint8Array, (N + 1) * (N + 1)], owned: [Uint8Array, 25], look: [Uint8Array, N * N], tsnow: [Uint8Array, N * N] };
export function toSave(g) {
  const st = { ...g.state }; for (const k in ARR) st[k] = packArr(st[k]);
  return JSON.parse(JSON.stringify({ app: 'short-final', v: SAVE_VERSION, state: st, x: g.x, debug: g.debug }));
}
export function fromSave(j) {
  if (typeof j === 'string') j = JSON.parse(j); if (!j || j.app !== 'short-final' || !j.state || !j.x) throw new Error('This is not a Short Final save'); if (j.v > SAVE_VERSION) throw new Error('This save is from a newer version'); j = JSON.parse(JSON.stringify(j));
  const st = j.state; if (j.v < 2) { j.x.mig = Object.values(st.objects).filter(o => o.type === 'runway').map(o => o.id); for (const id of j.x.mig) st.objects[id].legacy = Math.min(72, st.objects[id].len * 2); j.v = 2; } if (j.v < 3) v3(j); if (!j.x.stages) { j.x.stages = 1; st.level = [1, 2, 2, 3, 3, 4][st.level] || 4; delete j.x.goals.ils; delete j.x.goals.heavy; st.offers = st.offers.filter(o => AIRCRAFT[o.type].lvl <= st.level); } /* there used to be five classes */ for (const k in ARR) st[k] = st[k] === undefined && (k === 'look' || k === 'tsnow') ? new Uint8Array(N * N).fill(k === 'tsnow' ? Math.round((st.weather.snowDepth || 0) * 200) : 0) : unpackArr(st[k], ARR[k][0], ARR[k][1]); if (!j.x.now) { j.x.now = 1; j.x.block = j.x.crewWait = j.x.runwayBusy = 0; if (st.advice) st.advice = st.advice.filter(a => !['para', 'rwyb', 'crew'].includes(a.id)); } return j; // delays used to be counted on another scale
}
// Version 3: headings count in eighths of a turn instead of quarters, and runways know their number of steps.
function v3(j) {
  const f = j.x.flow || {}; for (const k in f) f[k] *= 2; for (const a of j.state.aircraft) for (const l of [a.claims, a.nx && a.nx.claims]) if (l) for (const c of l) if (c.d > 0) c.d *= 2;
  for (const o of Object.values(j.state.objects)) if (o.type === 'runway') o.n = o.len; j.v = 3;
}
