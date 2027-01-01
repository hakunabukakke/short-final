// Small helpers shared by the simulation modules. No DOM.
import { era } from '../eras.js';
import { N, AIRCRAFT, AIRLINES, SPECIAL_OPERATORS, MILITARY } from '../config.js';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const idx = (x, y) => y * N + x;
export const inMap = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
export const LEN = t => AIRCRAFT[t].len / 18;       // aircraft length in tiles
export const withJets = st => st.jets && st.jets.length ? everybody(st).concat(st.jets) : everybody(st); // and the fighters of the airshow, for the eye and the ear only
export const everybody = st => st.helis && st.helis.length ? st.aircraft.concat(st.helis) : st.aircraft; // airplanes, and the helicopters with their list of their own
export const SIZE_N = { S: 1, M: 2, L: 3 };

// Seeded generator (mulberry32). The state lives in g.x so saves resume exactly.
export function rnd(g) {
  let t = (g.x.rng = (g.x.rng + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const rr = (g, a, b) => a + (b - a) * rnd(g);
export const ri = (g, a, b) => Math.floor(rr(g, a, b + 1));
export const pick = (g, arr) => arr[Math.floor(rnd(g) * arr.length)];
export const chance = (g, p) => rnd(g) < p;

export function angDiff(a, b) { // signed shortest a -> b
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return d;
}
export function turnTo(cur, target, maxStep) {
  const d = angDiff(cur, target);
  let r = Math.abs(d) <= maxStep ? target : cur + Math.sign(d) * maxStep;
  if (r > Math.PI) r -= TAU; else if (r <= -Math.PI) r += TAU;
  return r;
}
export const money = n => (n < 0 ? '-$' : '$') + Math.round(Math.abs(n * era.money)).toLocaleString('en-CA');   // money is counted the same all through the story; only what is written on the price tag goes by the year
export function shortMoney(n) {
  const a = Math.abs(n * era.money), s = n < 0 ? '-$' : '$';
  if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M';
  if (a >= 1e4) return s + Math.round(a / 1e3) + 'k';
  return s + Math.round(a).toLocaleString('en-CA');
}
export const pad2 = n => String(n).padStart(2, '0');
export function clock(t) { const m = ((Math.floor(t) % 1440) + 1440) % 1440; return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60); }
export const airlineOf = (g, code) => code === 'OWN'
  ? (g.state.own || { name: 'Your airline', code: 'OWN', c1: '#444444', c2: '#dddddd' })
  : AIRLINES[code];
export function opName(g, ac) {
  if (ac.sch) return 'Your flight school';
  if (ac.kind === 'heli') return ac.op; const M = MILITARY[ac.type]; if (ac.mil && M) return String(ac.reg).includes('-') ? 'US Air Force' : M.name;
  if (ac.airline === 'SPC') return SPECIAL_OPERATORS[ac.type] ? SPECIAL_OPERATORS[ac.type].name : 'Private';
  const a = airlineOf(g, ac.airline); return a ? a.name : 'Private';
}

// Compact run-length text for typed arrays: pairs of base-36 "value.count" joined by commas, count omitted when 1.
export function packArr(a) {
  const out = [];
  for (let i = 0; i < a.length;) {
    let j = i + 1; while (j < a.length && a[j] === a[i]) j++;
    out.push(j - i === 1 ? a[i].toString(36) : a[i].toString(36) + '.' + (j - i).toString(36));
    i = j;
  }
  return out.join(',');
}
export function unpackArr(s, T, len) {
  const a = new T(len); let p = 0;
  if (typeof s !== 'string') throw new Error('bad array in save');
  for (const tok of s.split(',')) {
    const k = tok.indexOf('.');
    const v = parseInt(k < 0 ? tok : tok.slice(0, k), 36), c = k < 0 ? 1 : parseInt(tok.slice(k + 1), 36);
    if (!(v >= 0) || !(c >= 1) || p + c > len) throw new Error('bad array in save');
    a.fill(v, p, p + c); p += c;
  }
  if (p !== len) throw new Error('bad array in save');
  return a;
}

// Runways from saves made before runways got longer keep the reach they had, even where there was no room to stretch them.
// Long enough? Or an airline that already flew here when the published takeoff lengths came in: it goes on with less fuel on board (rw.old).
export const fitsLen = (rw, type) => effLen(rw) >= AIRCRAFT[type].rwy || !!rw.old && rw.old.includes(type);
// Two spots of a GA ramp make room for one light jet: with somebody that wide on one of them, the other stays empty.
const WIDE = t => AIRCRAFT[t].span > 13.2;
export function roomFor(g, s, type) { if (!s.par || s.rot > 3) return true; const m = g._stands.find(q => q.par === s.par && q.k === (s.k ^ 1)), a = m && m.aircraft && g._ac.get(m.aircraft); return !a || !WIDE(type) && !WIDE(a.type); }
export const effLen = rw => Math.max(rw.len, rw.legacy || 0);
