// A field between mountains. state.vale names the valley; everything about its shape is worked out from here, for the game and for the picture alike.
// Across the valley runs a, along it b, both in tiles: on the screen a goes to the right and b comes towards you. The floor is flat and may be built on.
import { N, G } from '../config.js';
const q = Math.SQRT1_2, sm = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
// mid: where the middle of the floor lies; w: half its width; end: where it closes, for a valley with one way in; top: how high the mountains go;
// one: runways of this axis are landed on this way and left the other way; runs: ski runs on the right hand side; lake: [a, b, half width, half length]
export const VALES = {
  high: { mid: -3, w: 17, end: 27, top: 21, one: [2, 1], runs: 1, seed: 7, limit: 12 },
  lake: { mid: -4.5, w: 17, top: 12, seed: 21, lake: [3, 24, 8, 9] },
};
export const valeOf = st => st.vale ? VALES[st.vale] || null : null;
// The way in, for a runway that is used in one direction only: which end is landed on, else undefined.
export const oneWay = (st, rw) => { const v = valeOf(st); return v && v.one && rw.axis === v.one[0] ? v.one[1] : undefined; };
const hs = (x, y, k) => { let h = (x * 374761393 + y * 668265263 + k * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const noise = (x, y, k) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (hs(i, j, k) * (1 - u) + hs(i + 1, j, k) * u) * (1 - v) + (hs(i, j + 1, k) * (1 - u) + hs(i + 1, j + 1, k) * u) * v; };
const ridges = (x, y, k) => { let a = .55, s = 0, w = 1; for (let i = 0; i < 4; i++) { let v = 1 - Math.abs(noise(x, y, k + i * 7) * 2 - 1); v *= v * w; w = Math.min(1, v * 1.9); s += v * a; a *= .5; const t = x * 1.7 + y * 1.1; y = y * 1.7 - x * 1.1; x = t; } return s; };
// How far up the side of the valley this is, in tiles on the ground: less than nothing on the floor.
export function beyond(v, x, y) {
  const a = (x - y) * q - v.mid, b = (x + y) * q, w = v.w + (noise(b * .07, a > 0 ? 3 : 9, v.seed) - .5) * 4 - (v.end !== undefined ? 4.5 * (1 - sm(v.end, v.end + 48, b)) : 0), d = Math.abs(a) - w;
  if (v.end === undefined) return d; const e = v.end - b + (noise(a * .09, 5, v.seed) - .5) * 6; return d > e + 9 ? d : e > d + 9 ? e : (d + e) / 2 + (Math.sqrt((d - e) ** 2 + 30) + 0) / 2;
}
export function elev(v, x, y) {
  const d = beyond(v, x, y); if (d <= 0) return 0; const r = ridges(x / 21, y / 21, v.seed), k = sm(2, 20, d); let h = v.top * (1 - Math.exp(-d / (v.top * 1.35))) * (1 - k + k * (.30 + 1.3 * r)) + k * ((noise(x / 7.3, y / 7.3, v.seed + 2) - .5) * 2.6 + (noise(x / 2.9, y / 2.9, v.seed + 3) - .5) * 1.1);
  h *= sm(0, 3.5, d) * .6 + .4; const c = Math.abs(y - 74.5) - 1.7; if (c < 9 && x > -2) h = Math.min(h, Math.max(0, c) * 1.15); return Math.max(0, h); // the highway goes through in a cutting
}
export const inLake = (v, x, y) => { const L = v.lake; if (!L) return false; const a = (x - y) * q - L[0], b = (x + y) * q - L[1], n = noise(x * .17, y * .17, v.seed + 5) * .5 + .78; return Math.hypot(a / L[2], b / L[3]) < n; };
// What grows there: how thick the forest stands, 0..1, and whether it is one of the ski runs.
export function cover(v, x, y, h) {
  const d = beyond(v, x, y); let f = sm(.30, .55, noise(x * .11, y * .11, v.seed + 11) * .6 + noise(x * .33, y * .33, v.seed + 12) * .25 + sm(0, 6, d) * .32) * (1 - sm(v.top * .36, v.top * .6, h + (noise(x * .2, y * .2, v.seed + 13) - .5) * 4)), s = 0;
  if (v.runs) { const a = (x - y) * q, b = (x + y) * q; if (a > 0 && d > .5 && h < v.top * .66) { for (let i = 0; i < 5; i++) { const c = 52 + i * 9.5 + Math.sin(d * .23 + i * 2.1) * 2.6 + (i % 2 ? -1 : 1) * d * .16, l = Math.abs(b - c); s = Math.max(s, 1 - sm(.55, 1.15, l)); } f *= 1 - s; } } return [f, s];
}
// Into the land of a new game: nothing stands on the slopes but trees, and nobody builds there.
export function carve(st, name) {
  const v = VALES[name]; st.vale = name; const M = N + 1; for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) st.height[y * M + x] = Math.min(250, Math.ceil(elev(v, x, y) / .35));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const t = y * N + x, up = st.height[y * M + x] | st.height[y * M + x + 1] | st.height[y * M + M + x] | st.height[y * M + M + x + 1]; if (up) { if (st.ground[t] !== G.HIGHWAY) { st.ground[t] = G.GRASS; st.scen[t] = 0; } } else if (st.ground[t] === G.FIELD) st.ground[t] = G.GRASS; if (!up && inLake(v, x + .5, y + .5) && st.ground[t] !== G.HIGHWAY) { st.ground[t] = G.WATER; st.scen[t] = 0; } }
}
export const tooSteep = (st, x, y) => !!st.vale && !!(st.height[y * (N + 1) + x] | st.height[y * (N + 1) + x + 1] | st.height[(y + 1) * (N + 1) + x] | st.height[(y + 1) * (N + 1) + x + 1]);
