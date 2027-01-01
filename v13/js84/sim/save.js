// Save format: plain JSON. Typed arrays become run-length text. Paths are stored as corner points and rebuilt.
import { N, AIRCRAFT } from '../config.js';
import { packArr, unpackArr } from './util.js';

export const SAVE_VERSION = 3;
const ARR = { ground: [Uint8Array, N * N], occ: [Uint16Array, N * N], scen: [Uint8Array, N * N], height: [Uint8Array, (N + 1) * (N + 1)], owned: [Uint8Array, 25], look: [Uint8Array, N * N], under: [Uint8Array, N * N], tsnow: [Uint8Array, N * N] };
export function toSave(g) {
  const st = { ...g.state }; for (const k in ARR) st[k] = packArr(st[k]);
  return JSON.parse(JSON.stringify({ app: 'short-final', v: SAVE_VERSION, state: st, x: g.x, debug: g.debug }));
}
// Takeoff lengths are the published ones (most weight, a standard day) since 13.42, and since 13.43 a tenth more, for a field some 1,500 ft above the sea.
// Whoever flew here before keeps coming, on the runways that were long enough then: WAS up to 13.41, WAS2 in 13.42.
export const WAS = {c172:20,c208:20,pa31:20,be20:20,b350:21,dhc6:20,pc12:20,c25b:24,c501:22,e50p:22,e55p:23,sf50:20,hdjt:22,lj45:25,c750:30,cl35:28,p180:22,sr22:20,b190:22,glf6:32,fa50:27,f900:28,fa7x:30,dh8d:26,dh8f:26,dh7f:20,at72:25,rj85:27,rj1h:29,e175:32,crj9:33,bcs3:36,b738:38,b73f:37,b38m:39,a20n:37,a321:40,b752:38,b75f:38,b722:42,b732:33,md83:40,b763:44,b789:50,a339:51,a359:52,b744:56,b748:58,b77w:54,a388:58,dc10:52,md11:56,l101:50,conc:54,a225:64,comet:36,cv88:37,cv99:39,l188:28,cv44:24,cv58:25,b377:30,l1049:30,dc3:20};
const WAS2 = {c208:20,be20:20,c25b:20,dc3:20,dh8d:30,e175:45,b738:47,a321:40,b763:54,b789:57,b744:67,b377:37,conc:72,c172:20,pa31:20,b350:21,pc12:20,dhc6:20,c501:21,glf6:36,crj9:39,bcs3:38,b77w:61,a388:60,e50p:20,e55p:20,fa50:30,f900:33,fa7x:35,b722:52,a20n:40,b38m:51,b752:42,dc10:65,l101:50,md11:60,a339:55,a359:52,b748:63,rj85:28,rj1h:31,sf50:20,hdjt:24,c750:32,cl35:30,lj45:29,p180:20,sr22:20,b190:23,pa28:20,pa46:20,tbm9:20,cl60:36,g280:29,glf4:34,glf5:37,ga7c:39,at42:24,at7f:27,at72:27,b732:38,md83:49,l188:29,cv44:27,cv58:29,dh8f:30,dh7f:20,b73f:47,b75f:43,cf18:28,f16:26,f35a:30,ct14:20,c295:20,c130:24,c17:34,r44:0,as50:0,ec35:0,a139:0,s92:0,l1049:35,comet:42,cv88:49,cv99:52,sgt:36,a225:71};
export function lengths(j) {
  const st = j.state, x = j.x, T = new Set(st.contracts.map(c => c.type)); for (const p of st.own && st.own.planes || []) T.add(p.type); for (const a of st.aircraft) if (a.phase !== 'inbound' || a.cid) T.add(a.type); const OLD = x.rw2 ? WAS2 : WAS; x.rw2 = 2; let n = 0;
  for (const id in st.objects) { const o = st.objects[id]; if (o.type !== 'runway') continue; const l = Math.max(o.len, o.legacy || 0), L = [...T].filter(t => AIRCRAFT[t].rwy > l && (l >= (OLD[t] || AIRCRAFT[t].rwy) || o.old && o.old.includes(t))); if (L.length) { if (!o.old) n++; o.old = L; } } if (n) x.rwTip = 1;
}
export function fromSave(j) {
  if (typeof j === 'string') j = JSON.parse(j); if (!j || j.app !== 'short-final' || !j.state || !j.x) throw new Error('This is not a Short Final save'); if (j.v > SAVE_VERSION) throw new Error('This save is from a newer version'); j = JSON.parse(JSON.stringify(j));
  const st = j.state; if (j.v < 2) { j.x.mig = Object.values(st.objects).filter(o => o.type === 'runway').map(o => o.id); for (const id of j.x.mig) st.objects[id].legacy = Math.min(72, st.objects[id].len * 2); j.v = 2; } if (j.v < 3) v3(j); if (!(j.x.rw2 > 1)) lengths(j); if (!j.x.ga2) { j.x.ga2 = 1; for (const o of Object.values(st.objects)) if (o.type === 'garamp') o.end = 1; } if (!j.x.stages) { j.x.stages = 1; st.level = [1, 2, 2, 3, 3, 4][st.level] || 4; delete j.x.goals.ils; delete j.x.goals.heavy; st.offers = st.offers.filter(o => AIRCRAFT[o.type].lvl <= st.level); } /* there used to be five classes */ const bare = st.under === undefined; for (const k in ARR) st[k] = st[k] === undefined && (k === 'look' || k === 'tsnow' || k === 'under') ? new Uint8Array(N * N).fill(k === 'tsnow' ? Math.round((st.weather.snowDepth || 0) * 200) : 0) : unpackArr(st[k], ARR[k][0], ARR[k][1]); if (bare) for (let t = 0; t < N * N; t++) if (st.ground[t] === 3) st.under[t] = Math.max(1, st.look[t]); if (!j.x.now) { j.x.now = 1; j.x.block = j.x.crewWait = j.x.runwayBusy = 0; if (st.advice) st.advice = st.advice.filter(a => !['para', 'rwyb', 'crew'].includes(a.id)); } return j; // delays used to be counted on another scale
}
// Version 3: headings count in eighths of a turn instead of quarters, and runways know their number of steps.
function v3(j) {
  const f = j.x.flow || {}; for (const k in f) f[k] *= 2; for (const a of j.state.aircraft) for (const l of [a.claims, a.nx && a.nx.claims]) if (l) for (const c of l) if (c.d > 0) c.d *= 2;
  for (const o of Object.values(j.state.objects)) if (o.type === 'runway') o.n = o.len; j.v = 3;
}
