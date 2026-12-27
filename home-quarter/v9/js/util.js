export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const hash = (x, y = 0, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
// The random numbers live in the saved game, so a loaded game carries on the same way.
export const rnd = st => { st.rng = (st.rng + 0x6D2B79F5) | 0; let t = Math.imul(st.rng ^ (st.rng >>> 15), 1 | st.rng); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const pick = (st, a) => a[Math.floor(rnd(st) * a.length)];
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const packArr = a => { let s = '', i = 0; while (i < a.length) { let j = i; while (j < a.length && a[j] === a[i]) j++; s += (s ? ',' : '') + a[i] + (j - i > 1 ? 'x' + (j - i) : ''); i = j; } return s; };
export const unpackArr = (s, C, n) => { const a = new C(n); let i = 0; for (const p of s.split(',')) { const [v, c] = p.split('x'); const k = c ? +c : 1; a.fill(+v, i, i + k); i += k; } return a; };
