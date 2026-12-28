// Save format: plain JSON. Typed arrays become run-length text. Paths are stored as corner points and rebuilt.
import { N, AIRCRAFT } from '../config.js';
import { packArr, unpackArr } from './util.js';

export const SAVE_VERSION = 3;
const ARR = { ground: [Uint8Array, N * N], occ: [Uint16Array, N * N], scen: [Uint8Array, N * N], height: [Uint8Array, (N + 1) * (N + 1)], owned: [Uint8Array, 25], look: [Uint8Array, N * N], tsnow: [Uint8Array, N * N] };
export function toSave(g) {
  const st = { ...g.state }; for (const k in ARR) st[k] = packArr(st[k]);
  return JSON.parse(JSON.stringify({ app: 'short-final', v: SAVE_VERSION, state: st, x: g.x, debug: g.debug }));
}
// Takeoff lengths are the published ones now (most weight, sea level, a standard day). Whoever flew here before that keeps coming, on the runways that were long enough then.
export const WAS = {c172:20,c208:20,pa31:20,be20:20,b350:21,dhc6:20,pc12:20,c25b:24,c501:22,e50p:22,e55p:23,sf50:20,hdjt:22,lj45:25,c750:30,cl35:28,p180:22,sr22:20,b190:22,glf6:32,fa50:27,f900:28,fa7x:30,dh8d:26,dh8f:26,dh7f:20,at72:25,rj85:27,rj1h:29,e175:32,crj9:33,bcs3:36,b738:38,b73f:37,b38m:39,a20n:37,a321:40,b752:38,b75f:38,b722:42,b732:33,md83:40,b763:44,b789:50,a339:51,a359:52,b744:56,b748:58,b77w:54,a388:58,dc10:52,md11:56,l101:50,conc:54,a225:64,comet:36,cv88:37,cv99:39,l188:28,cv44:24,cv58:25,b377:30,l1049:30,dc3:20};
export function lengths(j) {
  const st = j.state, x = j.x, T = new Set(st.contracts.map(c => c.type)); for (const p of st.own && st.own.planes || []) T.add(p.type); for (const a of st.aircraft) if (a.phase !== 'inbound' || a.cid) T.add(a.type); x.rw2 = 1; let n = 0;
  for (const id in st.objects) { const o = st.objects[id]; if (o.type !== 'runway') continue; const l = Math.max(o.len, o.legacy || 0), L = [...T].filter(t => AIRCRAFT[t].rwy > l && l >= (WAS[t] || AIRCRAFT[t].rwy)); if (L.length) { o.old = L; n++; } } if (n) x.rwTip = 1;
}
export function fromSave(j) {
  if (typeof j === 'string') j = JSON.parse(j); if (!j || j.app !== 'short-final' || !j.state || !j.x) throw new Error('This is not a Short Final save'); if (j.v > SAVE_VERSION) throw new Error('This save is from a newer version'); j = JSON.parse(JSON.stringify(j));
  const st = j.state; if (j.v < 2) { j.x.mig = Object.values(st.objects).filter(o => o.type === 'runway').map(o => o.id); for (const id of j.x.mig) st.objects[id].legacy = Math.min(72, st.objects[id].len * 2); j.v = 2; } if (j.v < 3) v3(j); if (!j.x.rw2) lengths(j); if (!j.x.stages) { j.x.stages = 1; st.level = [1, 2, 2, 3, 3, 4][st.level] || 4; delete j.x.goals.ils; delete j.x.goals.heavy; st.offers = st.offers.filter(o => AIRCRAFT[o.type].lvl <= st.level); } /* there used to be five classes */ for (const k in ARR) st[k] = st[k] === undefined && (k === 'look' || k === 'tsnow') ? new Uint8Array(N * N).fill(k === 'tsnow' ? Math.round((st.weather.snowDepth || 0) * 200) : 0) : unpackArr(st[k], ARR[k][0], ARR[k][1]); if (!j.x.now) { j.x.now = 1; j.x.block = j.x.crewWait = j.x.runwayBusy = 0; if (st.advice) st.advice = st.advice.filter(a => !['para', 'rwyb', 'crew'].includes(a.id)); } return j; // delays used to be counted on another scale
}
// Version 3: headings count in eighths of a turn instead of quarters, and runways know their number of steps.
function v3(j) {
  const f = j.x.flow || {}; for (const k in f) f[k] *= 2; for (const a of j.state.aircraft) for (const l of [a.claims, a.nx && a.nx.claims]) if (l) for (const c of l) if (c.d > 0) c.d *= 2;
  for (const o of Object.values(j.state.objects)) if (o.type === 'runway') o.n = o.len; j.v = 3;
}
