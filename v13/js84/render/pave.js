// Taxiway pavement and signs are painted here, while the game runs, instead of being baked: with eight headings, slanting
// runways and exits at every angle there are far too many shapes for ready-made tiles. All pavement around a tile is one
// distance field, so whatever meets joins with proper fillets. The result goes into an extra atlas page as plain colour; alpha is 1 + the night glow code, 0 where there is nothing.
import { arcAt, bowR, bowRuns, bowPoint, onCurb } from '../sim/arc.js';
import { N, G } from '../config.js';
import { isEven, tailPoint, tailTiles, frameOf, D8, AXIS, turn8, dir8, rwOrg, rwLat, rwAlong, rwPoint, face8, gaParts, gaLen, quartersD } from '../sim/geom.js';
import { standEntry } from '../sim/graph.js';

const M = 18, HW = 7.6, SH = 1.15, S2 = Math.SQRT1_2, W = 2048, TW = 98, TH = 50, OX = 49, OY = 1;      // metres per tile, half width, shoulder; tile slots are 98 x 50
const hexf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const ASPH = hexf('#73706a'), SHO = hexf('#837e6e'), YEL = hexf('#d9a92a'), EDGE = hexf('#b8923a'), DARK = hexf('#3a3a38'), WEAR = hexf('#3c3d40'), HOLD = hexf('#2b2c2e');
const RAMP = hexf('#6a675f'), ROAD = hexf('#4d4e52'), KERB = hexf('#b9b4a7'), RIM = hexf('#d9d5c9'), PAINT = hexf('#dedcd2'), DASH = hexf('#e2b32a'), RHW = 5, RSH = 1.25;
const OK = new Set([G.GRASS, G.FIELD, G.APRON, G.RUNWAY, G.TAXI, G.STAND]);

// ---- distance fields, metres, positive inside ----
const seg = (p, x, y) => { const dx = p[3] - p[1], dy = p[4] - p[2], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - p[1]) * dx + (y - p[2]) * dy) / l)) : 0; return Math.hypot(x - p[1] - dx * t, y - p[2] - dy * t); };
const arc = (p, x, y) => { const dx = x - p[1], dy = y - p[2]; let a = Math.atan2(dy, dx) - p[4]; if (a > Math.PI) a -= 2 * Math.PI; else if (a < -Math.PI) a += 2 * Math.PI; if (Math.abs(a) <= p[5]) return Math.abs(Math.hypot(dx, dy) - p[3]); const e = p[4] + (a > 0 ? p[5] : -p[5]); return Math.hypot(dx - Math.cos(e) * p[3], dy - Math.sin(e) * p[3]); };
const box = (dx, dy, hx, hy) => { const a = Math.abs(dx) - hx, b = Math.abs(dy) - hy; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0); };
// p[0]: 0 strip, 1 bend, 2 filled block, 3 way into a runway, 4 turning bay
function field(p, x, y) {
  switch (p[0]) {
    case 0: return p[5] - seg(p, x, y);
    case 1: return p[6] - arc(p, x, y);
    case 2: return p[4] - box(x - p[1], y - p[2], p[3], p[3]);
    case 3: { // [3, ax, ay, bx, by, runway: ox, oy, ux, uy, len, fillet]
      const a = seg(p, x, y) - HW, dx = x - p[5], dy = y - p[6], u = dx * p[7] + dy * p[8], v = dx * -p[8] + dy * p[7], b = box(u - p[9] / 2, v, p[9] / 2, 15), r = p[10]; if (v * ((p[1] - p[5]) * -p[8] + (p[2] - p[6]) * p[7]) < 0) return -b; return -(Math.max(r, Math.min(a, b)) - Math.hypot(Math.max(r - a, 0), Math.max(r - b, 0)));
    }
    case 4: { // [4, ox, oy, ux, uy] from the runway end inward
      const dx = x - p[1], dy = y - p[2], u = dx * p[3] + dy * p[4], v = Math.abs(dx * -p[4] + dy * p[3]), q = Math.max(0, Math.min(1, (u - 38) / 26)), h = 20.5 - q * q * (3 - 2 * q) * 6; if (u > 66) return -9; const D = Math.min(h - v, u + .01); return u < 8 && v > h - 8 ? 8 - Math.hypot(u - 8, v - h + 8) : D;
    }
    case 6: return -3;   // no pavement, but the line shows on whatever lies there
  } return -99;
}

function shapes(P, L, hw) {
  let J = false; const add = (map, p, x0, y0, x1, y1) => { if (J) p.j = true; /* part of a real junction, three arms or more */ for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(N - 1, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(N - 1, x1); x++) { const t = y * N + x, l = map.get(t); if (l) l.push(p); else map.set(t, [p]); } };
  // p is in metres on the map; pad is how far around it reaches
  const strip = (ax, ay, bx, by, line = true) => { const p = [0, ax * M, ay * M, bx * M, by * M, hw], e = .49, x0 = Math.min(ax, bx) - e, y0 = Math.min(ay, by) - e, x1 = Math.max(ax, bx) + e, y1 = Math.max(ay, by) + e; add(P, p, x0, y0, x1, y1); if (line) add(L, p, x0 + .4, y0 + .4, x1 - .4, y1 - .4); };
  const bend = (cx, cy, a, b, line = true) => { // a to b through the middle of a tile, tangent half a tile out
      const d = turn8(a, b), th = d * Math.PI / 4, R = .5 * Math.tan(th / 2), A = D8[a], B = D8[b], la = Math.hypot(...A), lb = Math.hypot(...B), ux = A[0] / la + B[0] / lb, uy = A[1] / la + B[1] / lb, ul = Math.hypot(ux, uy), k = .5 / Math.cos(th / 2) / ul, x = cx + ux * k, y = cy + uy * k, p = [1, x * M, y * M, R * M, Math.atan2(-uy, -ux), (Math.PI - th) / 2, hw]; add(P, p, cx - 1.2, cy - 1.2, cx + 1.2, cy + 1.2); if (line) add(L, p, cx - .7, cy - .7, cx + .7, cy + .7);
    };
  // a long arc: noted only on the squares it really crosses
  const run = (cx, cy, R, m, half, line = true) => { const p = [1, cx * M, cy * M, R * M, Math.atan2(Math.sin(m), Math.cos(m)), half, hw], put = (map, e) => { const seen = new Set(), n = Math.max(4, Math.ceil(R * half * 6)); for (let i = 0; i <= n; i++) { const a = m - half + 2 * half * i / n, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R; for (const u of [-e, 0, e]) for (const v of [-e, 0, e]) seen.add(Math.floor(y + v) * N + Math.floor(x + u)); } for (const t of seen) { const l = map.get(t); if (l) l.push(p); else map.set(t, [p]); } }; p.run = true; put(P, .5); if (line) put(L, .06); };
  return { add, strip, bend, run, mark: v => { J = v; } };
}
// what one tile adds to the network, given the headings its arms leave by
// tidy: no line for a hairpin where both arms have a gentler way to go, or the lines close up into a ring
function joint(S, x, y, a, tidy, skip) {
  const { strip, bend } = S, end = d => [x + D8[d][0] / 2, y + D8[d][1] / 2]; if (a.length === 1) { strip(x, y, ...end(a[0])); return; }
  const slant = new Set(); for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { const d = turn8(a[i], a[j]); if (d === 4) strip(...end(a[i]), ...end(a[j])); else if (d) { bend(x, y, a[i], a[j], !(skip && skip(a[i], a[j])) && !(tidy && d === 1 && [i, j].every(q => a.some(k => turn8(a[q], k) > 1)))); if (a[i] & 1) slant.add(a[i]); if (a[j] & 1) slant.add(a[j]); } }
  for (const d of slant) if (!a.includes((d + 4) & 7)) strip(x + D8[d][0] * S2 / 2, y + D8[d][1] * S2 / 2, ...end(d));   // a slanting arm is longer than the bend
}

export const CURB = .4; // how far the slabs reach beyond a curved wall
export class Paver {
  constructor(atlas) {
    this.atlas = atlas; this.page = 4; this.H = 2560; this.data = new Uint8Array(W * this.H * 4); this.slots = new Map(); this.free = []; this.nt = 0; this.sx = 0; this.sy = 0; this.dirty = [];
    this.tex = asphalt(); this.stale = true; this.atlas.plain = n => { const s = this.atlas.sprites[n]; if (!s || s.page !== this.page) return undefined; const c = document.createElement('canvas'); c.width = s.w; c.height = s.h; const g = c.getContext('2d'), im = g.createImageData(s.w, s.h); for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) { const o = ((s.y + j) * W + s.x + i) * 4, q = (j * s.w + i) * 4; for (let k = 0; k < 3; k++) im.data[q + k] = this.data[o + k]; im.data[q + 3] = this.data[o + 3] ? 255 : 0; } g.putImageData(im, 0, 0); return c; }; this.ramps(); this.wedges();
  }
  // the private ramp for one jet: the big one's picture, two thirds the size, or three quarters where it stands at an angle
  ramps() {
    for (let r = 0; r < 8; r++) { const src = this.atlas.toCanvas('g_ramp_m_r' + r), S = this.atlas.sprites['g_ramp_m_r' + r], dg = r > 3; if (!src) return; const w = dg ? 144 : 192, h = dg ? 72 : 96, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, b = new Uint8Array(w * h * 4); for (let i = 0; i < b.length; i += 4) if (d[i + 3] > 110) { b[i] = d[i]; b[i + 1] = d[i + 1]; b[i + 2] = d[i + 2]; b[i + 3] = 1; } const at = dg ? [(r - 4) * 146, this.H - 398] : [r * 194, this.H - 496]; this.blit(b, w, h, at); this.atlas.sprites[(dg ? 'g_ramp3_r' : 'g_ramp2_r') + r] = { page: this.page, x: at[0], y: at[1], w, h, ox: dg ? S.ox * .75 : 96, oy: dg ? S.oy * .75 : 0, d0: 0, d1: 0 }; }
  }
  // Paving cut into eight wedges, two for each side of a tile: a road or taxiway tile gets concrete only on the sides where there is some next door.
  wedges() {
    let n = 0; for (const [k, name] of [['a', 'g_apron_0'], ['b', 'g_base'], ['t', 0], ['k', 0]]) { const w = 96, h = 48, d = this.slab(k, name); if (!d) return;
      for (let o = 0; o < 8; o++) { const b = new Uint8Array(w * h * 4); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const q = (j * w + i) * 4; if (d[q + 3] < 110) continue; const u = (i + .5 - w / 2) / 48, v = (j + .5 - h / 2) / 24, a = Math.atan2(v - u, u + v); if (((Math.floor(a / Math.PI * 4) + 8) & 7) !== o) continue; b[q] = d[q]; b[q + 1] = d[q + 1]; b[q + 2] = d[q + 2]; b[q + 3] = 1; }
        const at = [780 + (n % 12) * 98, this.H - 496 + Math.floor(n / 12) * 48]; n++; this.blit(b, w, h, at); this.atlas.sprites['g_wedge_' + k + o] = { page: this.page, x: at[0], y: at[1], w, h, ox: 48, oy: 0, d0: 0, d1: 0 }; } }
  }
  // one tile's worth of pixels: a baked picture, or one of the finishes below
  slab(k, name) {
    if (name) { const src = this.atlas.toCanvas(name); return src && src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, 96, 48).data; }
    const d = new Uint8Array(96 * 48 * 4), f = FINISH[k === 't' ? 2 : 3]; this.each((q, X, Y, i, j, edge) => { const c = f(X * M, Y * M, this.tex); if (!c) return; for (let n = 0; n < 3; n++) d[q + n] = Math.min(255, c[n] * 255); d[q + 3] = 255; }, 96, 48, 48, 0); return d;
  }
  each(fn, w, h, ox, oy) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const sx = i + .5 - ox, sy = j + .5 - oy, X = (sx / 48 + sy / 24) / 2, Y = (sy / 24 - sx / 48) / 2; if (X < -.012 || Y < -.012 || X > 1.012 || Y > 1.012) continue; fn((j * w + i) * 4, X, Y, i, j); } }
  // A tile painted by a function of the place, kept under a key; four samples a pixel. fn gives [r, g, b] or nothing.
  art(key, fn) {
    let s = this.slots.get(key); if (s !== undefined) return s; const buf = new Uint8Array(TW * TH * 4); let any = false;
    this.each((q, X, Y) => { let a = 0, r = 0, g = 0, b = 0; for (let s = 0; s < 4; s++) { const ox = ((s & 1) - .5) * .5 / 48, oy = ((s >> 1) - .5) * .5 / 24, c = fn((X + (ox + oy) / 2) * M, (Y + (oy - ox) / 2) * M, this.tex); if (!c) continue; a++; r += c[0]; g += c[1]; b += c[2]; } if (a < 2) return; buf[q] = Math.min(255, r / a * 255); buf[q + 1] = Math.min(255, g / a * 255); buf[q + 2] = Math.min(255, b / a * 255); buf[q + 3] = 1; any = true; }, TW, TH, OX, OY);
    if (!any) s = ''; else { const at = this.place(TW, TH, true); if (!at) { this.full = true; return ''; } s = 'pv_' + this.nt; this.blit(buf, TW, TH, at); this.atlas.sprites[s] = { page: this.page, x: at[0], y: at[1], w: TW, h: TH, ox: OX, oy: OY, d0: 0, d1: 0 }; } this.slots.set(key, s); return s;
  }
  // finish of one map tile: 2 asphalt, 3 brick, 4 flowers, 5 striped lawn. m: which sides go on
  finish(lk, x, y, m) { const p = lk === 2 ? 4 : lk === 3 ? 2 : lk === 5 ? 1 : 4, u = x % p, v = y % p; return this.art(['f', lk, u, v, m].join(), (a, b, T) => FINISH[lk](a + u * M, b + v * M, T, a, b, m)); }
  // a tile to show on the build card
  sample(id) { return id === 'taxi_g' ? this.tile([[0, 0, M / 2, M, M / 2, HW]], [[0, 0, M / 2, M, M / 2, HW]], 0, 0, false, 1) : this.finish({ tarmac: 2, brick: 3, flowers: 4, lawn: 5 }[id], 0, 0, id === 'flowers' ? 0 : 15); }
  // the slabs round a curved building, for one tile
  curb(o, x, y, full) { /* full: concrete next door, so all of it on the building's side of the road */ const d = full ? this.conc || (this.conc = this.slab('b', 'g_apron_0')) : this.base || (this.base = this.slab('b', 'g_base')); return this.art(['C', o.type, o.rot, x - o.ax, y - o.ay, full ? 2 : o.ka ? 1 : 0].join(), (a, b) => { const u = a / M, v = b / M; if (full ? Math.hypot(x + u - o.ax, y + v - o.ay) < bowR(o, arcAt(o, x + u, y + v).q) : !onCurb(o, x + u, y + v, CURB)) return null; const i = Math.max(0, Math.min(95, Math.floor((u - v) * 48 + 48))), j = Math.max(0, Math.min(47, Math.floor((u + v) * 24))), q = (j * 96 + i) * 4, p = arcAt(o, x + u, y + v), k = (CURB - .035) / p.d, e = full || p.f > -k && p.f < 1 + k ? 1 : .8; return d && d[q + 3] > 100 ? [d[q] / 255 * e, d[q + 1] / 255 * e, d[q + 2] / 255 * e] : [.5 * e, .49 * e, .45 * e]; }); }
  // the same along straight walls, square on or at 45 degrees. W: the walls near this tile, seen from its corner: [slanted, from, to, from, to]
  skirt(W) { const d = this.base || (this.base = this.slab('b', 'g_base')); return this.art('K' + W.map(w => w.map(v => +v.toFixed(3))).join('|'), (a, b) => { const u = a / M, v = b / M; let D = 9; for (const w of W) { const p = w[0] ? u + v : u, q = w[0] ? v - u : v, k = w[0] ? Math.SQRT1_2 : 1; D = Math.min(D, Math.hypot(Math.max(w[1] - p, 0, p - w[2]), Math.max(w[3] - q, 0, q - w[4])) * k); } if (D > CURB) return null; const i = Math.max(0, Math.min(95, Math.floor((u - v) * 48 + 48))), j = Math.max(0, Math.min(47, Math.floor((u + v) * 24))), q = (j * 96 + i) * 4, e = D > CURB - .035 ? .8 : 1; return d && d[q + 3] > 100 ? [d[q] / 255 * e, d[q + 1] / 255 * e, d[q + 2] / 255 * e] : [.5 * e, .49 * e, .45 * e]; }); }
  // the airport's code, each letter two tiles square; rot 0 reads along x, 1 along -y
  letters(o, code, col) {
    const out = [], c = hexf(col), dg = o.rot > 3, w = o.rot & 1 ? 2 : 8, h = o.rot & 1 ? 8 : 2, list = []; if (dg) for (const [x, y] of quartersD(o)) list.push([x, y]); else for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) list.push([o.x + i, o.y + j]);
    // at 45 degrees: metres along the word and across it. rot 4 reads down the screen, rot 5 straight across it
    const K = 144 / (11 * M * Math.SQRT1_2), along = (x, y) => { const a = (x + y - o.da) * Math.SQRT1_2 * M * K, b = (y - x - o.db) * Math.SQRT1_2 * M * K; return o.rot & 1 ? [144 - b, a - 1.6] : [a, b - 1.6]; };
    for (const [tx, ty] of list) { const i = tx - o.x, j = ty - o.y, key = dg ? [tx + ty - o.da, ty - tx - o.db] : [i, j];
      const n = this.art(['L', code, col, dg ? o.rot : o.rot & 1, ...key].join(), (a, b) => { let u = a + i * M, v = b + j * M; if (dg) { [u, v] = along(tx + a / M, ty + b / M); if (u < 0 || v < 0 || u >= 144 || v >= 36) return null; } else if (o.rot & 1) [u, v] = [h * M - v, u]; const k = Math.floor(u / 36), f = FONT[code[k]]; if (!f) return null; const X = (u - k * 36 - 7) / 4.4, Y = (v - 2.6) / 4.4, on0 = (x, y) => x >= 0 && y >= 0 && x < 5 && y < 7 && f[Math.floor(y)] >> (4 - Math.floor(x)) & 1, on = (x, y) => on0(x, y) || [-.45, .45].some(p => on0(x + p, y) && [-.45, .45].some(q => on0(x, y + q) && !on0(x + p, y + q))); /* steps along a slanting stroke are filled in */
        const g = .93 + .1 * (hs2(Math.floor(u / .5), Math.floor(v / .5)) - .5); if (on(X, Y)) { const e = on(X - .07, Y) && on(X + .07, Y) && on(X, Y - .07) && on(X, Y + .07) ? 1 : .8; return [c[0] * g * e, c[1] * g * e, c[2] * g * e]; } for (const [p, q] of [[.16, 0], [-.16, 0], [0, .16], [0, -.16]]) if (on(X + p, Y + q)) return [.26 * g, .27 * g, .17 * g]; return null; }); if (n) out.push([n, tx, ty]);
    } return out;
  }
  // A GA ramp, painted for all its tiles: asphalt with a lane in, six spots with tie-downs, a lane out, and grass between the mouths. u: metres along the lanes, v: across.
  ramp(o) {
    const P = gaParts(o), old = P.old, D = D8[old ? P.d : P.v], V = D8[old ? P.v : P.d], [ax, ay] = P.at(0, 0), dg = o.rot > 3, cols = gaLen(o), Q = dg ? 2 : 1, x0 = ax + .5 - (D[0] + V[0]) / 2, y0 = ay + .5 - (D[1] + V[1]) / 2, out = [], len = cols * 18, wid = 54, nS = cols - 1; // at 45 degrees a step is a whole diagonal, and everything on it that much larger
    const line = (u, v) => { // metres to the nearest yellow line
      let d = 99; const sg = (a, b, c, e) => { const x = c - a, y = e - b, k = Math.max(0, Math.min(1, ((u - a) * x + (v - b) * y) / (x * x + y * y))); d = Math.min(d, Math.hypot(u - a - x * k, v - b - y * k)); }; const arc = (cx, cy, su, sv) => { if ((u - cx) * su >= -.3 && (v - cy) * sv >= -.3) d = Math.min(d, Math.abs(Math.hypot(u - cx, v - cy) - 7)); };
      if (!old) { // in, along the back, forward through the spots, along the front and out
        sg(9, 0, 9, 38); arc(16, 38, -1, 1); sg(16, 45, len - 16, 45); sg(34, 9, len - 16, 9); arc(len - 16, 2, 1, 1); sg(len - 9, 0, len - 9, 2); for (let k = 0; k < nS; k++) { const c = 27 + 18 * k; arc(c - 7, 38, 1, 1); sg(c, 38, c, 16); if (k < nS - 1) arc(c + 7, 16, -1, -1); else sg(c, 16, c, 0); } return d; }
      const last = 27 + 18 * 5 - 7; sg(0, 9, last, 9); sg(0, 45, last, 45);
      for (let k = 0; k < 6; k++) { const c = 27 + 18 * k; for (const s of [1, -1]) { const q = s > 0 ? 9 : 45, cx = c - 7, cy = q + 7 * s; if (u >= cx - .3 && (v - cy) * s <= .3) d = Math.min(d, Math.abs(Math.hypot(u - cx, v - cy) - 7)); } sg(c, 16, c, 38); } return d;
    }, mark = (u, v) => { // white: tie-downs under wings and tail, and arrows at the mouths
      for (let k = 0; k < nS; k++) { const c = 27 + 18 * k, a = Math.abs(u - c), b = v - 27; if (Math.abs(a - 4.6) < 1 && Math.abs(b) < .22 || Math.abs(a - 4.6) < .22 && Math.abs(b) < 1 || a < 1.1 && Math.abs(b + (old ? 5 : -5)) < .22) return true; if ((k || !old) && Math.abs(u - c + 9) < .16 && v > 20 && v < 34) return true; }
      if (!old) { for (const [q, t] of [[5, v - 12], [len - 5, 10 - v]]) { const w = Math.abs(u - q); if (t > -3 && t < 1 && w < .3 || t >= 1 && t < 3.4 && w < (3.4 - t) * .55) return true; } return false; }
      for (const [q, s] of [[9, 1], [45, -1]]) { const t = (u - 12) * s, w = Math.abs(v - q + 4 * s); if (t > -3 && t < 1 && w < .3 || t >= 1 && t < 3.4 && w < (3.4 - t) * .55) return true; } return false;
    };
    const list = []; if (dg) for (const [x, y] of quartersD(o)) list.push([x, y, x - ax, y - ay]); else for (let j = 0; j < 3; j++) for (let i = 0; i < cols; i++) list.push([...P.at(i, j), i, j]);
    for (const [tx, ty, i, j] of list) {
      const n = this.art(['R', old ? 1 : 0, cols, P.d, i, j, tx & 3, ty & 3].join(), (a, b, T) => {
        const X = tx + a / M - x0, Y_ = ty + b / M - y0, u = (X * D[0] + Y_ * D[1]) * M / Q, v = (X * V[0] + Y_ * V[1]) * M / Q; if (dg && (u < 0 || v < 0 || u > len || v > wid)) return null; const tex = T.at(tx + a / M, ty + b / M), r = 8, cu = len - r, cv = old && v < wid / 2 ? r : wid - r; let E = old ? Math.min(v, wid - v, len - u) : Math.min(u, wid - v, len - u); if (old) { if (u > cu && (v < r || v > wid - r)) E = r - Math.hypot(u - cu, v - cv); } else if (v > cv && (u < r || u > cu)) E = r - Math.hypot(u - (u < r ? r : cu), v - cv);
        const I = !old ? Math.hypot(Math.max(0, Math.abs(u - len / 2) - (len / 2 - 20)), v) - 2 : u > 9 ? Math.hypot(Math.max(0, u - 9), v - 27) - 6.5 : Math.abs(v - 27) - 6.5; E = Math.min(E, I); if (E < -SH) return null; if (E < 0) return [SHO[0] * tex, SHO[1] * tex, SHO[2] * tex];
        let c = [RAMP[0] * tex * 1.12, RAMP[1] * tex * 1.12, RAMP[2] * tex * 1.12]; const mix = (q, k) => { c = c.map((w, n) => w + (q[n] - w) * k); }; if (Math.abs(((u + 4.5) % 9) - 4.5) < .09 || Math.abs(((v + 4.5) % 9) - 4.5) < .09) mix(DARK, .22);
        const k = (E - .75) / .2; if (k * k < 6) mix(EDGE, .78 * Math.exp(-k * k)); if (mark(u, v)) mix(PAINT, .9); const l = line(u, v); if (l < .34) { mix(DARK, .45); if (l < .2) mix(YEL, 1); } return c; });
      if (n) out.push([n, tx, ty]);
    } return out;
  }
  // Another runway runs through the last stretch of this one: room enough to turn round, no bay.
  meets(st, rw, e) {
    const o = rwOrg(rw), A = AXIS[rw.axis], s = e ? -1 : 1, q = e ? rw.len : 0; for (const id in st.objects) { const r = st.objects[id]; if (r.type !== 'runway' || r.axis === rw.axis) continue;
      for (let u = -1; u <= 4; u++) for (const v of [-1.1, 0, 1.1]) { const x = o[0] + A.u[0] * (q + u * s) + A.v[0] * v, y = o[1] + A.u[1] * (q + u * s) + A.v[1] * v, p = rwAlong(r, x, y); if (p > -.2 && p < r.len + .2 && Math.abs(rwLat(r, x, y)) < 1.2) return true; } } return false;
  }
  // Where two runways cross there is one sheet of asphalt: a, painted last, would run its shoulder and edge line across b. Gives [sprite, x, y] to lay on top.
  tone() { return this.rwTone || (this.rwTone = (() => { const c = this.atlas.toCanvas('g_rwy_0_c0'); if (!c) return [.25, .25, .27]; const w = c.width, h = c.height, d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, S = this.atlas.sprites.g_rwy_0_c0, t = [0, 0, 0]; let n = 0; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const X = (i - S.ox) / 48, Y = (j - S.oy) / 24, v = Math.abs((Y - X) / 2 - 1.5) * M; if (v < 9 || v > 13 || d[(j * w + i) * 4 + 3] < 200) continue; n++; for (let k = 0; k < 3; k++) t[k] += d[(j * w + i) * 4 + k] / 255; } return n ? t.map(v => v / n) : [.25, .25, .27]; })()); }
  crossing(a, b) {
    const out = [], q = this.tone();
    const oa = rwOrg(a), ob = rwOrg(b), A = AXIS[a.axis], B = AXIS[b.axis], sin = A.u[0] * B.u[1] - A.u[1] * B.u[0], p = ((ob[0] - oa[0]) * B.u[1] - (ob[1] - oa[1]) * B.u[0]) / sin, cx = oa[0] + A.u[0] * p, cy = oa[1] + A.u[1] * p, R = 1.8 / Math.abs(sin) + 1.2, f = v => (v * M).toFixed(1);
    for (let y = Math.floor(cy - R); y <= cy + R; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++) {
      if (x < 0 || y < 0 || x >= N || y >= N || Math.abs(rwLat(a, x + .5, y + .5)) > 1.7 || Math.abs(rwLat(b, x + .5, y + .5)) > 1.7) continue; const fr = (r, o) => [f(o[0] - x), f(o[1] - y), r.axis, f(r.len)];
      const n = this.art(['X', ...fr(a, oa), ...fr(b, ob), x & 3, y & 3].join(), (i, j, T) => {
        const X = x + i / M, Y = y + j / M, va = Math.abs(rwLat(a, X, Y)) * M, vb = Math.abs(rwLat(b, X, Y)) * M, ua = rwAlong(a, X, Y) * M, ub = rwAlong(b, X, Y) * M; if (va < 13.8 || va > 16.5 || vb > 14.83 || ua < 0 || ua > a.len * M || ub < 0 || ub > b.len * M) return null;
        const t = T.at(X, Y), k = 1.0 + (t - 1) * .7; if (vb > 14.17) return va > 14.17 ? [.87 * .94, .86 * .94, .80 * .92] : null; return [q[0] * k, q[1] * k, q[2] * k]; });
      if (n) out.push([n, x, y]);
    } return out;
  }
  // A piece of a two-digit runway number, for the tile whose corner lies cx, cy before the middle of it. U the way it is read, R to the right of that.
  digit(txt, cx, cy, U, R) {
    if (!this.dig) this.dig = new Map(); let D = this.dig.get(txt); if (!D) { // drawn once, big, then looked up
      const c = document.createElement('canvas'); c.width = 170; c.height = 100; const g = c.getContext('2d', { willReadFrequently: true }); g.strokeStyle = '#fff'; g.lineWidth = 13; g.lineJoin = 'miter'; [...txt].forEach((ch, i) => { g.save(); g.translate(8 + i * 90, 6); g.beginPath(); STROKES[ch](g); g.stroke(); g.restore(); }); const m = g.getImageData(0, 0, 170, 100).data; D = (u, v) => { const x = Math.round((v + .85) * 100), y = Math.round((.45 - u) * 100 / .9); return x >= 0 && y >= 0 && x < 170 && y < 100 && m[(y * 170 + x) * 4 + 3] > 120; }; this.dig.set(txt, D);
    }
    return this.art(['N', txt, cx.toFixed(3), cy.toFixed(3), U[0].toFixed(2), U[1].toFixed(2)].join(), (a, b, T) => { const x = a / M - cx, y = b / M - cy; if (!D(x * U[0] + y * U[1], x * R[0] + y * R[1])) return null; const w = .78 + .12 * T.at(a / M, b / M); return [w * .87, w * .86, w * .80]; });
  }
  // The bit of runway o before a displaced threshold, v tiles of it in sight before another runway runs across: a white arrow up to it, and a line along the edge. e: which end
  arrow(o, e, v) {
    const out = [], A = AXIS[o.axis].u, s = e ? -1 : 1, U = [A[0] * s, A[1] * s], T0 = this.tone(), z = rwPoint(o, e ? o.len : 0), h = Math.min(.42, v * .4), t = v - .16, m = [z[0] + U[0] * v / 2, z[1] + U[1] * v / 2];
    for (let y = Math.floor(m[1] - 1.9); y <= m[1] + 1.9; y++) for (let x = Math.floor(m[0] - 1.9); x <= m[0] + 1.9; x++) { const cx = z[0] - x, cy = z[1] - y, n = this.art(['A', cx.toFixed(3), cy.toFixed(3), U[0].toFixed(2), U[1].toFixed(2), v.toFixed(2)].join(), (a, b, T) => { const X = a / M - cx, Y = b / M - cy, u = X * U[0] + Y * U[1], c = Math.abs(Y * U[0] - X * U[1]); if (u < 0 || u > v) return null; const g = T.at(a / M, b / M), w = .78 + .12 * g;
      if (u < .045 && c < .8 || u > .2 && u < t && (u > t - h ? c < (t - u) / h * .2 : c < .045)) return [w * .87, w * .86, w * .80]; return c < .09 ? T0.map(q => q * (.94 + .12 * g)) : null; }); if (n) out.push([n, x, y]); } return out;
  }
  reset() { this.wipes = (this.wipes || 0) + 1; this.slots.clear(); this.nt = 0; this.sx = 0; this.sy = 0; this.data.fill(0); this.stale = true; this.dirty = []; for (const k in this.atlas.sprites) if (k.startsWith('pv_') || k.startsWith('sg_')) delete this.atlas.sprites[k]; this.ramps(); this.wedges(); }
  // tiles fill the page from the top, signs from the bottom
  place(w, h, tile) {
    const top = Math.floor(this.nt / 20) * TH; if (tile) { if (top + TH > this.H - 498) return null; const n = this.nt++; return [(n % 20) * 100, top]; }
    if (this.sx + w > W) { this.sx = 0; this.sy++; } if (this.sy > 5 || h > 50) return null; const r = [this.sx, this.H - (this.sy + 1) * 50]; this.sx += w + 1; return r;
  }

  // Everything paved with taxiway: returns what to draw, [[sprite, x, y, on a runway's strip]], plus lights and holding points.
  build(st, gr, open) {
    const P = new Map(), L = new Map(), out = [], T = (x, y) => x >= 0 && y >= 0 && x < N && y < N && st.ground[y * N + x] === G.TAXI && !gr.lanes.has(y * N + x), arms = new Map(), holds = [];
    const { add, strip, bend } = shapes(P, L, HW);
    for (const t of gr.taxis) { if (gr.lanes.has(t)) continue; const a = []; for (let d = 0; d < 8; d++) if (gr.links[t] >> d & 1) a.push(d); arms.set(t, a); }
    const one = new Set(), L0 = new Map(); for (const id in st.objects) { const o = st.objects[id]; if (!o.size) continue; if (o.tail !== undefined) { this.half(o, arms, { strip, bend }, one, L0); continue; } if (isEven(o)) { if (tailTiles(o, N).every(t => arms.has(t))) { const [x, y] = tailPoint(o), F = frameOf(o); strip(x, y, x + F.ux * .5, y + F.uy * .5); } continue; } const a = arms.get(standEntry(o)), d = face8(o.rot); if (a && !a.includes(d)) a.push(d); }
    for (const id in gr.conns) {
      const rw = st.objects[id]; if (!rw) continue; const o = rwOrg(rw), A = AXIS[rw.axis], R = [o[0] * M, o[1] * M, A.u[0], A.u[1], rw.len * M]; let lo = false, hi = false;
      for (const c of gr.conns[id]) {
        const d = (c.dir + 4) & 7, x = c.t % N + .5, y = ((c.t / N) | 0) + .5, a = arms.get(c.t); if (!a) continue; if (!a.includes(d)) a.push(d); if (c.p < 4.6) lo = true; if (c.p > rw.len - 4.6) hi = true;
        const far = c.end ? 1.9 : Math.abs((c.p < 0 ? 0 : 0)) + Math.hypot(o[0] + A.u[0] * c.p - x, o[1] + A.u[1] * c.p - y), l = Math.hypot(...D8[d]), ux = D8[d][0] / l, uy = D8[d][1] / l, s = l / 2, slant = (d ^ A.d) & 1;
        const ax = x + ux * s, ay = y + uy * s, bx = x + ux * far, by = y + uy * far, p = [3, ax * M, ay * M, bx * M, by * M, ...R, slant ? 13 : 9]; add(P, p, Math.min(ax, bx) - 1.3, Math.min(ay, by) - 1.3, Math.max(ax, bx) + 1.3, Math.max(ay, by) + 1.3); add(L, [0, ax * M, ay * M, bx * M, by * M, HW], Math.min(ax, bx) - .1, Math.min(ay, by) - .1, Math.max(ax, bx) + .1, Math.max(ay, by) + .1);
        if (!c.end && gr.conns[id].some(q => q.t === c.t && q !== c && !q.end)) { const l0 = rwLat(rw, x, y), px = x - A.v[0] * l0, py = y - A.v[1] * l0; add(P, [3, x * M, y * M, px * M, py * M, ...R, 9], Math.min(x, px) - 1.3, Math.min(y, py) - 1.3, Math.max(x, px) + 1.3, Math.max(y, py) + 1.3); } // two ways in from one tile: pave between them
        holds.push([5, x * M, y * M, ux, uy]); add(L, holds[holds.length - 1], x - .75, y - .75, x + .75, y + .75);
      }
      for (const e of [0, 1]) if (!(e ? hi : lo) && !this.meets(st, rw, e)) { const q = e ? rw.len : 0, x = o[0] + A.u[0] * q, y = o[1] + A.u[1] * q, s = e ? -1 : 1, ux = A.u[0] * s, uy = A.u[1] * s, p = [4, x * M, y * M, ux, uy]; p.rw = rw; add(P, p, Math.min(x, x + ux * 3.7) - 1.2, Math.min(y, y + uy * 3.7) - 1.2, Math.max(x, x + ux * 3.7) + 1.2, Math.max(y, y + uy * 3.7) + 1.2); }
    }
    // one tile between a taxiway and an angled stand on a shared ramp: that is ramp, with the line running over it
    const bare = new Set(), P0 = new Map(), arcs = new Map(), at = (a, b) => dir8(b % N - a % N, Math.floor(b / N) - Math.floor(a / N)), no = (t, d) => P0.set(t, [...(P0.get(t) || []), d]);
    for (const [t, q] of gr.nips) { arcs.set(t, (a, b) => a !== q.f && b !== q.f); for (const m of q.s) arcs.set(m, (a, b) => [a, b].includes(at(m, q.n)) && [a, b].includes(at(m, t))); }   // straight off the corner, and swinging in from either side: nothing that closes the ring
    for (const id of open || []) { const o = st.objects[id], t = standEntry(o), b = (face8(o.rot) + 4) & 7, q = gr.nips.get(t); if (!arms.has(t) || !q && gr.links[t] !== 1 << b) continue; bare.add(t); for (const m of q ? [q.n, ...q.s] : [t + D8[b][1] * N + D8[b][0]]) no(m, at(m, t)); }
    const inP = shapes(P, new Map(), HW), inL = shapes(new Map(), L, HW);
    for (const [t, a] of arms) {
      const x = t % N + .5, y = ((t / N) | 0) + .5;
      if (!a.length) { const p = [2, x * M, y * M, 4.6, 3]; add(P, p, x - .5, y - .5, x + .45, y + .45); add(L, [0, x * M - 3, y * M, x * M + 3, y * M, HW], x - .4, y - .4, x + .4, y + .4); continue; }
      if (one.has(t)) continue; if (!bare.has(t)) joint(inP, x, y, a.filter(d => !(P0.get(t) || []).includes(d))); joint(inL, x, y, L0.has(t) ? a.filter(d => !L0.get(t).includes(d)) : a, true, arcs.get(t)); if (bare.has(t) || P0.has(t)) add(P, [6, x * M, y * M], x - .9, y - .9, x + .9, y + .9);
    }
    for (const t of gr.taxis) { const x = t % N, y = (t / N) | 0; if (T(x + 1, y) && T(x, y + 1) && T(x + 1, y + 1) && ![t, t + 1, t + N, t + N + 1].some(q => bare.has(q))) add(P, [2, (x + 1) * M, (y + 1) * M, 9, HW], x, y, x + 1.9, y + 1.9); }
    this.strip = gr.strip; this.paint(st, P, L, out, null);
    // edge lights sit on the rim of the pavement
    const lights = []; for (const [t, a] of arms) { const x = t % N + .5, y = ((t / N) | 0) + .5, sl = a.some(d => d & 1), ps = P.get(t) || []; for (let d = 0; d < 8; d += 1) { if (!sl && d & 1) continue; const l = Math.hypot(...D8[d]), px = x + D8[d][0] / l * .47, py = y + D8[d][1] / l * .47; let D = -99; for (const p of ps) D = Math.max(D, field(p, px * M, py * M)); if (D > -1.6 && D < .3) lights.push([px, py]); } }
    return { tiles: out, lights, mid: this.mid, holds: holds.map(h => [h[1] / M, h[2] / M, h[3], h[4]]) };
  }

  // a stand two tiles wide with taxiway behind one half: the way in swings over to its middle
  half(o, arms, { strip, bend }, one, L0) {
    const a = arms.get(o.tail); if (!a) return; const F = frameOf(o), f = face8(o.rot), [x, y] = tailPoint(o), ex = o.tail % N + .5, ey = ((o.tail / N) | 0) + .5, bx = x + F.ux * .6, by = y + F.uy * .6, back = (f + 4) & 7, lat = dir8(x - ex, y - ey), off = (lat + 4) & 7;
    const swing = s => { const px = ex - F.ux * s, py = ey - F.uy * s; let qx = px, qy = py; for (let i = 1; i <= 8; i++) { const k = i / 8, m = k * k * (3 - 2 * k), rx = px + F.ux * (s + F.step) * k + (x - ex) * m, ry = py + F.uy * (s + F.step) * k + (y - ey) * m; strip(qx, qy, rx, ry); qx = rx; qy = ry; } };
    if (a.length === 1 && a[0] === back) { one.add(o.tail); swing(F.step); return; }
    if (a.includes(off)) { if (a.includes(lat)) { if (F.step > .5) bend(x, y, lat, f); } else { a.push(lat); L0.set(o.tail, [...(L0.get(o.tail) || []), lat]); } /* paved, but no line: nobody goes on that way */ bend(x, y, off, f); if (F.step > .5) strip(x + F.ux * .45, y + F.uy * .45, x + F.ux * F.step, y + F.uy * F.step); strip(ex, ey, ex + D8[off][0] / 2, ey + D8[off][1] / 2); if (a.includes(back)) swing(F.step); } else swing(a.includes(back) ? F.step : 0);
  }

  // one sprite for every tile that shows any of it
  paint(st, P, L, out, only) {
    const run = again => {
      out.length = 0; if (!only) this.mid = []; for (const [t, ps] of P) { if (only && !only.has(t)) continue;
        const x = t % N, y = (t / N) | 0; const w = st.ground[t] === G.BUILDING || st.ground[t] === G.STAND ? st.objects[st.occ[t]] : null; if (!OK.has(st.ground[t]) && !(only && st.ground[t] === G.ROAD) && !(w && (w.rot > 3 || w.ax !== undefined))) continue; /* the tile of something that stands at an angle is only partly taken */ const near = ps.filter(p => { for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) if (field(p, (x + i / 4) * M, (y + j / 4) * M) > -4.4) return true; return false; }); if (!near.length) continue;
        const rel = p => p[0] === 0 || p[0] === 3 ? [p[0], p[1] - x * M, p[2] - y * M, p[3] - x * M, p[4] - y * M, ...(p[0] ? [p[5] - x * M, p[6] - y * M, ...p.slice(7)] : [p[5]])] : [p[0], p[1] - x * M, p[2] - y * M, ...p.slice(3)], uniq = l => { const s = new Set(), r = []; for (const p of l) { const q = rel(p), k = q.map(v => Math.round(v * 20)).join() + (p.run ? 'r' : '') + (p.j ? 'j' : ''); if (p.run) q.run = true; if (p.j) q.j = true; if (!s.has(k)) { s.add(k); r.push([k, q]); } } return r.sort((a, b) => a[0] < b[0] ? -1 : 1); };
        const lit = only || st.look[t] !== 1 ? 0 : this.strip && this.strip.has(t) ? 2 : 1, a = uniq(near), b = uniq(L.get(t) || []), v = (x & 3) + (y & 3) * 4, key = (only ? 'r' : lit ? 'G' + lit : '') + v + '|' + a.map(q => q[0]).join(';') + '|' + b.map(q => q[0]).join(';'); let s = this.slots.get(key);
        if (s === undefined) { s = this.tile(a.map(q => q[1]), b.map(q => q[1]), x & 3, y & 3, !!only, lit); if (s === null) { if (again) { this.reset(); return run(false); } continue; } this.slots.set(key, s); }
        const bay = st.ground[t] === G.RUNWAY && near.find(p => p[0] === 4); if (s) out.push([s, x, y, bay ? bay.rw : null]); if (lit) for (const [a2, b2, q] of studs(b.map(q => q[1]), lit)) this.mid.push([x + a2 / M, y + b2 / M, q]);
      } return true;
    };
    run(true);
  }

  // Roads: only the tiles where something runs at 45 degrees are painted here, the rest keep their ready-made tiles.
  roads(st, gr) {
    const P = new Map(), L = new Map(), S = shapes(P, L, RHW), only = new Set(), out = [], links = gr.roads, bow = gr.bow || new Map(), HW_ = RHW / M + .1; for (const o of gr.bows || []) { const r = 4.6; for (let y = Math.max(0, Math.floor(o.ay - r - 1)); y <= Math.min(N - 1, o.ay + r + 1); y++) for (let x = Math.max(0, Math.floor(o.ax - r - 1)); x <= Math.min(N - 1, o.ax + r + 1); x++) { let hit = false; for (const [i, j] of [[.05, .05], [.95, .05], [.05, .95], [.95, .95], [.5, .5], [.5, .05], [.05, .5], [.95, .5], [.5, .95]]) { const p = bowPoint(o, x + i, y + j, 0, 1); if (Math.hypot(p[0] - x - i, p[1] - y - j) < HW_ + .12) { hit = true; break; } } if (hit) only.add(y * N + x); } for (const t of o.ka) only.add(t); }
    const W = gr.sweeps || { ramps: [], skip: new Set(), trim: new Map() }; for (const t of W.skip) only.add(t); for (const w of W.ramps) for (const [x, y] of w.pts) for (const i of [-.42, 0, .42]) for (const j of [-.42, 0, .42]) only.add(Math.floor(y + j) * N + Math.floor(x + i));
    for (const t of gr.roadList) if (links[t] & 0xaa) { const x = t % N, y = (t / N) | 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const u = (y + j) * N + x + i; if (x + i < 0 || y + j < 0 || x + i >= N || y + j >= N) continue; if (!i && !j || i && j && links[t] >> D8.findIndex(d => d[0] === i && d[1] === j) & 1) only.add(u); else if (i && j) continue; else for (const d of [1, 3, 5, 7]) if (links[t] >> d & 1 && (D8[d][0] === i && !j || D8[d][1] === j && !i)) only.add(u); } }
    if (!only.size) return { tiles: out, only }; const near = t => { const x = t % N, y = (t / N) | 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (only.has((y + j) * N + x + i)) return true; return false; };
    const R = (x, y) => x >= 0 && y >= 0 && x < N && y < N && st.ground[y * N + x] === G.ROAD;
    for (const t of gr.roadList) { if (!near(t)) continue; const x = t % N, y = (t / N) | 0, a = []; for (let d = 0; d < 8; d++) if (links[t] >> d & 1 || !(d & 1) && y + D8[d][1] < N && st.ground[(y + D8[d][1]) * N + x + D8[d][0]] === G.HIGHWAY) a.push(d); if (bow.has(t) || W.skip.has(t)) continue; for (let i = a.length - 1; i >= 0; i--) if (bow.has(t + D8[a[i]][0] + D8[a[i]][1] * N)) a.splice(i, 1); if (a.length) { S.mark(a.length > 2); joint(S, x + .5, y + .5, a); S.mark(false); } if (![t + 1, t + N, t + N + 1].some(u => bow.has(u)) && R(x + 1, y) && R(x, y + 1) && R(x + 1, y + 1)) S.add(P, [2, (x + 1) * M, (y + 1) * M, 9, RHW], x, y, x + 1.9, y + 1.9); }
    for (const w of W.ramps) w.S.forEach((q, k) => { const l = !(w.side && !k); if (q.seg) { S.strip(...q.seg, l); return; } const [cx, cy, R, b, d] = q.arc; S.run(cx, cy, R, b + d / 2, Math.abs(d) / 2, l); });
    for (const o of gr.bows || []) { const z = W.trim.get(o.id) || [0, 1]; for (const q of bowRuns(o, z[0], z[1])) S.run(...q); }
    this.paint(st, P, L, out, only); return { tiles: out, only: new Set([...only].filter(t => st.ground[t] === G.ROAD)) };
  }

  tile(prims, lines, vx, vy, road, lit) {
    if (road) return this.roadTile(prims, lines, vx, vy);
    const lamps = lit ? studs(lines, lit) : []; const buf = new Uint8Array(TW * TH * 4); let any = false; const hold = lines.filter(p => p[0] === 5), ln = lines.filter(p => p[0] !== 5), T = this.tex, F = (x, y) => { let D = -99; for (const p of prims) { const d = field(p, x, y); if (d > D) D = d; } return D; }, Lq = (x, y) => { let D = 99; for (const p of ln) { const d = p[0] ? arc(p, x, y) : seg(p, x, y); if (d < D) D = d; } return D; };
    const c = [0, 0, 0], bare = prims.some(p => p[0] === 6), mix = (q, k) => { c[0] += (q[0] - c[0]) * k; c[1] += (q[1] - c[1]) * k; c[2] += (q[2] - c[2]) * k; };
    for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
      const sx = i + .5 - OX, sy = j + .5 - OY, X = (sx / 48 + sy / 24) / 2, Y = (sy / 24 - sx / 48) / 2; if (X < -.012 || Y < -.012 || X > 1.012 || Y > 1.012) continue;
      const mx = X * M, my = Y * M, D0 = F(mx, my), l0 = Lq(mx, my); if (D0 < -2.2 && !(bare && l0 < 1.1)) continue; const tx = T.at(X + vx, Y + vy);
      let a = 0, r = 0, g = 0, b = 0; const fine = D0 < 1.9 || l0 < 1.1, n = fine ? 8 : 1;
      for (let s = 0; s < n; s++) {
        let x = mx, y = my, D = D0, l = l0; if (fine) { const ox = ((s & 1) - .5) * .5 / 48, oy = ((s >> 1) - 1.5) * .25 / 24; x += (ox + oy) / 2 * M; y += (oy - ox) / 2 * M; D = F(x, y); l = ln.length ? Lq(x, y) : 99; } if (D < -SH) { if (!bare || l > .42) continue; a++; const q = l < .24 ? YEL : RAMP; r += q[0]; g += q[1]; b += q[2]; continue; } a++;
        c[0] = ASPH[0] * tx; c[1] = ASPH[1] * tx; c[2] = ASPH[2] * tx; if (l < 1.7) mix(WEAR, .13); if (D < 0) { c[0] = SHO[0] * tx; c[1] = SHO[1] * tx; c[2] = SHO[2] * tx; }
        const e = (D - .75) / .2; if (e * e < 6) mix(EDGE, .78 * Math.exp(-e * e)); const f = D / .13; if (f * f < 6) { const k = 1 - .4 * Math.exp(-f * f); c[0] *= k; c[1] *= k; c[2] *= k; }
        if (l < .36) { mix(DARK, .55); if (l < .2) mix(YEL, 1); }
        for (const h of hold) { const u = (x - h[1]) * h[3] + (y - h[2]) * h[4] - 2.6, w = (x - h[1]) * -h[4] + (y - h[2]) * h[3]; if (Math.abs(w) > 7.3 || u < -.3 || u > 3) continue; mix(HOLD, .92); const q = u < 1.3 ? (u >= 0 && u < .42) || (u >= .8 && u < 1.22) : ((u >= 1.6 && u < 2.02) || (u >= 2.4 && u < 2.82)) && ((w + 40) % 1.85) < 1.05; if (q) mix(YEL, .97); }
        r += c[0]; g += c[1]; b += c[2];
      }
      if (a * 2 < n) continue; const o = (j * TW + i) * 4; buf[o] = r / a * 255; buf[o + 1] = g / a * 255; buf[o + 2] = b / a * 255; buf[o + 3] = 1; any = true;
    }
    for (const [a, b, q] of lamps) { const X = a / M, Y = b / M, i = Math.floor((X - Y) * 48 + OX), j = Math.floor((X + Y) * 24 + OY), c = q ? [250, 206, 70] : [70, 236, 130]; for (const [p, s, k] of [[-1, 0, .62], [0, 0, 1], [1, 0, .62], [0, -1, .5], [0, 1, .5]]) { const x = i + p, y = j + s; if (x < 0 || y < 0 || x >= TW || y >= TH) continue; const o = (y * TW + x) * 4; if (!buf[o + 3]) continue; for (let n = 0; n < 3; n++) buf[o + n] = buf[o + n] * (1 - k) + c[n] * k; if (k === 1) buf[o + 3] = 60; } }
    if (!any) return 0; const at = this.place(TW, TH, true); if (!at) return null; const name = 'pv_' + this.nt; this.blit(buf, TW, TH, at); this.atlas.sprites[name] = { page: this.page, x: at[0], y: at[1], w: TW, h: TH, ox: OX, oy: OY, d0: 0, d1: 0 }; return name;
  }
  roadTile(prims, lines, vx, vy) {
    const buf = new Uint8Array(TW * TH * 4); let any = false; const T = this.tex, F = (x, y) => { let D = -99; for (const p of prims) { const d = field(p, x, y); if (d > D) D = d; } return D; }, busy = lines.some(p => p.j), knot = lines.filter(p => p[0] === 1 && p.j).length > 1; // run: pieces of one smooth curve, the line goes on through them
    const c = [0, 0, 0], mix = (q, k) => { c[0] += (q[0] - c[0]) * k; c[1] += (q[1] - c[1]) * k; c[2] += (q[2] - c[2]) * k; };
    const dash = (x, y) => { let D = 99, u = 0; for (const p of lines) { const d = p[0] ? arc(p, x, y) : seg(p, x, y); if (d < D) { D = d; let l; if (p[0]) { l = 2 * p[3] * p[5]; u = Math.atan2(y - p[2], x - p[1]) - p[4]; u = (u - 2 * Math.PI * Math.round(u / 2 / Math.PI)) * p[3] + l / 2; } else { l = Math.hypot(p[3] - p[1], p[4] - p[2]); u = ((x - p[1]) * (p[3] - p[1]) + (y - p[2]) * (p[4] - p[2])) / l; } u /= l / Math.max(1, Math.round(l / 6.1)); } } return D < .16 && Math.abs(((u % 1) + 1) % 1 - .5) < .25; }; // a whole number of dashes on every piece, half a gap at each end
    for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
      const sx = i + .5 - OX, sy = j + .5 - OY, X = (sx / 48 + sy / 24) / 2, Y = (sy / 24 - sx / 48) / 2; if (X < -.012 || Y < -.012 || X > 1.012 || Y > 1.012) continue; if (F(X * M, Y * M) < -2.3) continue; const tx = T.at(X + vx, Y + vy); let a = 0, r = 0, g = 0, b = 0;
      for (let s = 0; s < 8; s++) { const ox = ((s & 1) - .5) * .5 / 48, oy = ((s >> 1) - 1.5) * .25 / 24, x = (X + (ox + oy) / 2) * M, y = (Y + (oy - ox) / 2) * M, D = F(x, y); if (D < -RSH) continue; a++; const B = D < 0 ? KERB : ROAD; c[0] = B[0] * tx * 1.04; c[1] = B[1] * tx * 1.04; c[2] = B[2] * tx * 1.04;
        let e = (D + .12) / .15; if (e * e < 5) mix(RIM, .8 * Math.exp(-e * e)); e = (D - .22) / .2; if (e * e < 5) { const k = 1 - .35 * Math.exp(-e * e); c[0] *= k; c[1] *= k; c[2] *= k; } if (!busy) { e = (D - .75) / .13; if (e * e < 5) mix(PAINT, .75 * Math.exp(-e * e)); } if (D > 2 && !knot && dash(x, y)) mix(DASH, 1); r += c[0]; g += c[1]; b += c[2]; }
      if (a < 4) continue; const o = (j * TW + i) * 4; buf[o] = r / a * 255; buf[o + 1] = g / a * 255; buf[o + 2] = b / a * 255; buf[o + 3] = 1; any = true;
    }
    if (!any) return 0; const at = this.place(TW, TH, true); if (!at) return null; const name = 'pv_' + this.nt; this.blit(buf, TW, TH, at); this.atlas.sprites[name] = { page: this.page, x: at[0], y: at[1], w: TW, h: TH, ox: OX, oy: OY, d0: 0, d1: 0 }; return name;
  }
  blit(buf, w, h, at) { for (let j = 0; j < h; j++) this.data.set(buf.subarray(j * w * 4, (j + 1) * w * 4), ((at[1] + j) * W + at[0]) * 4); this.dirty.push([at[0], at[1], w, h, buf]); }
  // hand fresh pixels to the graphics card
  sync(R) {
    const gl = R.gl; if (!R.tex[this.page] || this.stale || this.texOf !== gl || this.gen !== R.gen) { gl.activeTexture(gl.TEXTURE7); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, this.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.data); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); if (R.tex[this.page]) gl.deleteTexture(R.tex[this.page]); R.tex[this.page] = t; this.stale = false; this.texOf = gl; this.gen = R.gen; this.dirty = []; return; }
    if (!this.dirty.length) return; gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, R.tex[this.page]); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); for (const [x, y, w, h, b] of this.dirty) gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); this.dirty = [];
  }

  // A sign board as a small standing sprite. lean: 0 board along the y axis (climbs to the right), 1 along the x axis, 2 square on to the viewer.
  sign(segs, lean) {
    const key = 'sg_' + lean + segs.map(s => s.k + s.s + (s.a ?? '')).join('_'); if (this.slots.has(key)) return this.slots.get(key);
    const px = []; for (const s of segs) { const [bg, fg] = SIGN[s.k], cols = []; const blank = () => cols.push(0); blank(); blank(); for (const ch of s.s) { const f = FONT[ch] || FONT['-']; for (let i = 4; i >= 0; i--) { let v = 0; for (let j = 0; j < 7; j++) if (f[j] >> i & 1) v |= 1 << j; if (ch === '1' && !v) continue; if (ch === '-' && (i === 4 || i === 0)) continue; cols.push(v); } blank(); } if (s.a !== undefined) { blank(); for (const v of arrow(s.a)) cols.push(v); blank(); } blank(); px.push({ bg, fg, cols }); }
    const w0 = px.reduce((a, s) => a + s.cols.length, 0) + 2, bh = 11, rise = lean === 2 ? 0 : w0 >> 1, w = w0 + 2, h = bh + 3 + rise + 1, buf = new Uint8Array(w * h * 4), base = Math.floor(rise / 2);
    const set = (x, y, c, e) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const o = (y * w + x) * 4; for (let k = 0; k < 3; k++) buf[o + k] = c[k] * 255; buf[o + 3] = e ? 33 + e : 1; }, top = i => lean === 0 ? rise - (i >> 1) : lean === 1 ? i >> 1 : 0; let i = 0;
    const edge = [.30, .30, .29], put = (v, s) => { const y = top(i); set(i, y, edge, 0); for (let r = 0; r < 9; r++) { const on = r > 0 && r < 8 && v >> (r - 1) & 1, c = s ? on ? s.fg : s.bg : edge; set(i, y + 1 + r, c, s ? 20 : 0); } set(i, y + 10, edge.map(q => q * .7), 0); if (i === 3 || i === w0 - 4 || (w0 > 40 && i === w0 >> 1)) { set(i, y + 11, [.2, .2, .2], 0); set(i, y + 12, [.2, .2, .2], 0); set(i + 1, y + 12, [.13, .15, .1], 0); } i++; };
    put(0, null); for (const s of px) for (const v of s.cols) put(v, s); put(0, null); const at = this.place(w, h, false); if (!at) { this.slots.set(key, ''); return ''; }
    this.blit(buf, w, h, at); this.atlas.sprites[key] = { page: this.page, x: at[0], y: at[1], w, h, ox: w0 >> 1, oy: base + bh + 2, d0: .02, d1: .02 }; this.slots.set(key, key); return key;
  }
}
// Lamps along the painted lines of a tile, six metres apart: [x, y, yellow], in metres from its corner. Green, and green and yellow in turn close to a runway.
function studs(lines, lit) {
  const out = [], put = (x, y, k) => { if (x < 0 || y < 0 || x >= M || y >= M) return; for (const o of out) if ((o[0] - x) ** 2 + (o[1] - y) ** 2 < 5) return; out.push([x, y, lit === 2 && k & 1 ? 1 : 0]); };
  for (const p of lines) if (p[0] === 0) { const l = Math.hypot(p[3] - p[1], p[4] - p[2]), n = Math.max(1, Math.round(l / 6)); for (let k = 0; k < n; k++) { const q = (k + .5) / n; put(p[1] + (p[3] - p[1]) * q, p[2] + (p[4] - p[2]) * q, k); } }
  for (const p of lines) if (p[0] === 1) { const l = p[3] * p[5] * 2, n = Math.max(1, Math.round(l / 6)); for (let k = 0; k < n; k++) { const a = p[4] - p[5] + p[5] * 2 * (k + .5) / n; put(p[1] + Math.cos(a) * p[3], p[2] + Math.sin(a) * p[3], k); } } return out;
}
const hs2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const BLOOM = ['#d8323c', '#f3cd3a', '#f4efe6', '#e77aa6', '#8a4fb0', '#f08a34'].map(hexf), LEAF = hexf('#4f7034'), SOIL = hexf('#6a5238'), BRK = hexf('#9c5a44'), BRK2 = hexf('#b27a5e'), MORT = hexf('#a08c7a');
// a, b: metres on the map (repeating); T the worn asphalt texture; p, q: metres inside the tile; m: sides (E S W N) where the same goes on
export const FINISH = {
  2: (a, b, T) => { const t = T.at(a / M, b / M), j = a % 36 < .22 || b % 36 < .22 ? .8 : 1; return [.36 * t * j, .36 * t * j, .365 * t * j]; },
  3: (a, b) => { // a border of light stone every two tiles, soldier rows of brick inside
    const u = ((a % 36) + 36) % 36, v = ((b % 36) + 36) % 36, e = Math.min(u, 36 - u, v, 36 - v), k = Math.floor(v / 1.5), w = Math.floor((u + (k & 1) * 1.5) / 3), g = .82 + .36 * hs2(w + 91, k + 17); if (e < .9) { const z = .9 + .16 * hs2(Math.floor(u / 1.8), Math.floor(v / 1.8) + 7); return [.70 * z, .65 * z, .56 * z]; }
    if (v % 1.5 < .16 || (u + (k & 1) * 1.5) % 3 < .16) return MORT; const c = Math.abs(Math.abs(u - 18) + Math.abs(v - 18) - 11) < 1.6 ? BRK2 : BRK; return [c[0] * g, c[1] * g, c[2] * g]; },
  4: (a, b, T, p, q, m) => { const E = 1.1, out = !(m & 1) && p > M - E || !(m & 2) && q > M - E || !(m & 4) && p < E || !(m & 8) && q < E; if (out) return null; if (!(m & 1) && p > M - E - .5 || !(m & 2) && q > M - E - .5 || !(m & 4) && p < E + .5 || !(m & 8) && q < E + .5) return SOIL;
    const r = Math.floor(b / 2.25), f = b / 2.25 - r, n = hs2(Math.floor(a / .42), Math.floor(b / .42)), g = .8 + .4 * hs2(Math.floor(a / .42) + 5, Math.floor(b / .42) + 9); if (f > .76) return n < .5 ? [SOIL[0] * g, SOIL[1] * g, SOIL[2] * g] : [LEAF[0] * g, LEAF[1] * g, LEAF[2] * g]; if (n < .24) return [LEAF[0] * g, LEAF[1] * g, LEAF[2] * g]; const c = BLOOM[((r % 6) + 6) % 6]; return [c[0] * g, c[1] * g, c[2] * g]; },
  5: (a, b) => { const k = Math.floor(b / 4.5) & 1, n = .92 + .16 * hs2(Math.floor(a / .5), Math.floor(b / .5)), c = k ? [.42, .53, .23] : [.33, .44, .19]; return [c[0] * n, c[1] * n, c[2] * n]; },
};
const SIGN = { loc: [[.07, .07, .07], hexf('#ffd21f')], dir: [hexf('#f4c21c'), [.06, .06, .06]], rwy: [hexf('#b9211b'), [.98, .97, .94]] };
// columns of a 7 x 7 arrow, 0 right, then clockwise
function arrow(a) {
  const g = Array.from({ length: 7 }, () => new Uint8Array(7)), P = a & 1 ? [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [5, 2], [5, 3], [5, 4], [2, 5], [3, 5], [4, 5]] : [[0, 3], [1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [5, 2], [4, 1], [5, 4], [4, 5]]; for (let [x, y] of P) { for (let k = 0; k < a >> 1; k++) [x, y] = [6 - y, x]; g[x][y] = 1; } return g.map(c => c.reduce((v, on, y) => v | on << y, 0));
}
// digits as strokes in a box of 64 by 88
const STROKES = {
  0: g => g.ellipse(32, 44, 24, 38, 0, 0, 7), 1: g => { g.moveTo(14, 20); g.lineTo(34, 6); g.lineTo(34, 88); }, 2: g => { g.moveTo(8, 26); g.bezierCurveTo(8, -2, 56, -2, 56, 26); g.bezierCurveTo(56, 48, 8, 58, 8, 82); g.lineTo(60, 82); }, 3: g => { g.moveTo(8, 20); g.bezierCurveTo(14, -2, 56, 0, 54, 24); g.bezierCurveTo(52, 42, 32, 42, 24, 42); g.moveTo(24, 42); g.bezierCurveTo(62, 40, 60, 82, 32, 82); g.bezierCurveTo(18, 82, 8, 76, 7, 64); }, 4: g => { g.moveTo(46, 88); g.lineTo(46, 8); g.lineTo(8, 62); g.lineTo(62, 62); },
  5: g => { g.moveTo(56, 6); g.lineTo(14, 6); g.lineTo(11, 40); g.bezierCurveTo(30, 26, 58, 32, 56, 58); g.bezierCurveTo(54, 88, 14, 88, 7, 66); }, 6: g => { g.moveTo(52, 12); g.bezierCurveTo(36, -2, 8, 10, 8, 52); g.moveTo(56, 58); g.ellipse(32, 58, 24, 24, 0, 0, 7); }, 7: g => { g.moveTo(6, 6); g.lineTo(56, 6); g.lineTo(24, 88); }, 8: g => { g.ellipse(32, 24, 19, 18, 0, 0, 7); g.moveTo(56, 62); g.ellipse(32, 62, 24, 20, 0, 0, 7); }, 9: g => { g.moveTo(56, 30); g.ellipse(32, 30, 24, 24, 0, 0, 7); g.moveTo(56, 36); g.bezierCurveTo(56, 78, 28, 90, 12, 76); },
};
const FONT = { A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], O: [14, 17, 17, 17, 17, 17, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 25, 21, 19, 19, 17], P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31], 0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 6, 8, 16, 31], 3: [31, 1, 2, 6, 1, 17, 14], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12], '-': [0, 0, 0, 14, 0, 0, 0] };

// Four by four tiles of worn asphalt that repeats: two sizes of blotches, grain, cracks and a few patches.
export function asphalt() {
  const n = 288, a = new Float32Array(n * n).fill(1); let sd = 12345; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const noise = (cell, amp) => { const m = Math.round(n / cell), g = Float32Array.from({ length: m * m }, () => rnd() * 2 - 1), f = t => t * t * (3 - 2 * t); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * m, v = y / n * m, i = u | 0, j = v | 0, p = f(u - i), q = f(v - j), G = (a, b) => g[(b % m) * m + a % m]; a[y * n + x] += amp * ((G(i, j) * (1 - p) + G(i + 1, j) * p) * (1 - q) + (G(i, j + 1) * (1 - p) + G(i + 1, j + 1) * p) * q); } };
  noise(20, .07); noise(8, .04); noise(2, .055); for (let i = 0; i < n * n; i++) a[i] = (a[i] + (rnd() - .5) * .06) * .93; const dot = (x, y, k) => { a[((y | 0) + n * 4) % n * n + ((x | 0) + n * 4) % n] *= k; };
  for (let c = 0; c < 34; c++) { let x = rnd() * n, y = rnd() * n, h = rnd() * 6.28; for (let i = 0; i < 40; i++) { h += (rnd() - .5) * .9; x += Math.cos(h); y += Math.sin(h); dot(x, y, .84); dot(x + .6, y + .3, .92); } }
  for (let c = 0; c < 9; c++) { const x = rnd() * n, y = rnd() * n, w = 10 + rnd() * 14, h = 7 + rnd() * 10, k = rnd() < .6 ? .88 : 1.09; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(x + i, y + j, k); }
  return { at: (x, y) => { x = x * 72 - .5; y = y * 72 - .5; const i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j, G = (u, v) => a[((v % n) + n) % n * n + ((u % n) + n) % n]; return (G(i, j) * (1 - p) + G(i + 1, j) * p) * (1 - q) + (G(i, j + 1) * (1 - p) + G(i + 1, j + 1) * p) * q; } };
}
