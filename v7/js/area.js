// The terminal area: the country around the airport from above, with everybody flying in, holding and climbing away.
// It only watches the simulation. Positions follow from where a flight stands in its approach, so nothing here can hold anything up.
import { AIRCRAFT } from './config.js';
import { regionOf, km, CITY, bearing } from './regions.js';
import { rwPoint, rwDir, D8 } from './sim/geom.js';
import { view, pt } from './view.js';
const SPAN = 300, HALF = SPAN / 2, TILE = .16, FAR = 46, TD = 3, clamp = (v, a, b) => v < a ? a : v > b ? b : v, TAU = Math.PI * 2;
export const ICAO = { dc3: 'DC3', a321: 'A21N', conc: 'CONC', l1049: 'CONI', sgt: 'SGUP', glf6: 'GLF6', bcs3: 'BCS3', e175: 'E75L' };

// ---- the land -----------------------------------------------------------------------------------
const hs = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 1274126177) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
function noise(x, y, s) { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hs(i, j, s) * (1 - a) + hs(i + 1, j, s) * a) * (1 - b) + (hs(i, j + 1, s) * (1 - a) + hs(i + 1, j + 1, s) * a) * b; }
const fbm = (x, y, s, n = 4) => { let v = 0, a = .5, t = 0; for (let i = 0; i < n; i++) { v += a * noise(x, y, s + i); t += a; a *= .5; x *= 2.03; y *= 2.03; } return v / t; };
const sheet = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const black = c => { const b = sheet(c.width, c.height), g = b.getContext('2d'); g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#000'; g.fillRect(0, 0, b.width, b.height); return b; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const LAND = { // ground, second tone, fields
  prairie: { a: [150, 152, 92], b: [128, 142, 78], f: [[176, 166, 98], [136, 154, 74], [196, 184, 112], [112, 138, 66], [214, 200, 72], [158, 138, 96], [146, 160, 84]], wood: [62, 92, 56], fields: .85 },
  farm: { a: [118, 146, 76], b: [104, 134, 70], f: [[104, 140, 66], [140, 158, 78], [122, 150, 62], [168, 160, 96], [92, 128, 60], [150, 134, 92], [114, 146, 80]], wood: [50, 86, 50], fields: .8 },
  forest: { a: [92, 126, 70], b: [78, 112, 62], f: [[118, 146, 78], [132, 150, 86], [104, 136, 68], [142, 150, 92]], wood: [44, 80, 50], fields: .34 },
  desert: { a: [202, 168, 124], b: [186, 148, 106], f: [[112, 142, 72], [128, 150, 78], [96, 128, 66], [168, 152, 98]], wood: [126, 128, 82], fields: .1 },
  swamp: { a: [112, 142, 78], b: [92, 126, 70], f: [[124, 152, 78], [106, 142, 66], [144, 158, 88], [92, 130, 62]], wood: [48, 88, 52], fields: .4 },
};
// Paints the land n pixels square, a few rows at a time. season: spring summer autumn winter
export function paintLand(q, n, season, done, now) {
  const P = LAND[q.land], px = SPAN / n, w = Math.min(n, 700), M = sheet(w), g = M.getContext('2d', { willReadFrequently: true }), k = w / SPAN, to = p => { const [e, s] = km(q.home, p); return [(e + HALF) * k, (s + HALF) * k]; };
  const shape = (L, c) => { g.fillStyle = c; g.beginPath(); L.forEach((p, i) => { const [x, y] = to(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill(); };
  g.fillStyle = '#000'; g.fillRect(0, 0, w, w); for (const L of q.water) shape(L, '#f00'); for (const L of q.isles || []) shape(L, '#000');
  { const z = Math.max(40, w / 2.6 | 0), b = sheet(z), h = b.getContext('2d'); h.imageSmoothingEnabled = g.imageSmoothingEnabled = true; h.drawImage(M, 0, 0, z, z); g.drawImage(b, 0, 0, w, w); } // soft edges, so that the coast can wander (canvas filters do not exist in Safari)
  const wet = g.getImageData(0, 0, w, w).data;
  const samp = (D, ch, x, y) => { x = clamp(x, 0, w - 1.01); y = clamp(y, 0, w - 1.01); const i = x | 0, j = y | 0, u = x - i, v = y - j, o = (j * w + i) * 4 + ch; return ((D[o] * (1 - u) + D[o + 4] * u) * (1 - v) + (D[o + w * 4] * (1 - u) + D[o + w * 4 + 4] * u) * v) / 255; };
  const towns = q.towns.map(t => { const [e, s] = km(q.home, [t[1], t[2]]); return { e, s, r: [0, 2, 4.6, 10.5][t[3]], z: t[3] }; }), R = q.range.map(r => ({ a: km(q.home, r.a), b: km(q.home, r.b), ...{ side: r.side, w: r.w, h: r.h } })), PK = (q.peaks || []).map(p => [...km(q.home, p), p[2], p[3]]);
  // heights, on a coarser grid
  const m = Math.min(n, 340), mk = SPAN / m, H = new Float32Array((m + 2) * (m + 2)); for (let j = 0; j < m + 2; j++) for (let i = 0; i < m + 2; i++) {
    const x = (i - .5) * mk - HALF, y = (j - .5) * mk - HALF; let h = (fbm(x / 26, y / 26, 3) - .5) * q.rough * 1.5 + .1 * q.rough; const rid = 1 - Math.abs(fbm(x / 13 + 9, y / 13, 21, 5) * 2 - 1);
    for (const r of R) { const dx = r.b[0] - r.a[0], dy = r.b[1] - r.a[1], L = Math.hypot(dx, dy), t = ((x - r.a[0]) * dx + (y - r.a[1]) * dy) / (L * L), cr = ((x - r.a[0]) * dy - (y - r.a[1]) * dx) / L; let f; if (r.side) f = clamp((-cr + (fbm(x / 20, y / 20, 5) - .5) * 14) / r.w + .5, 0, 1); else { const e = t < 0 ? -t * L : t > 1 ? (t - 1) * L : 0; f = clamp(1 - Math.hypot(cr, e) / r.w * (.8 + .5 * fbm(x / 9, y / 9, 6)), 0, 1); } f = f * f * (3 - 2 * f); h += f * r.h * (.32 + .9 * rid * rid); }
    for (const p of PK) { const d = Math.hypot(x - p[0], y - p[1]) / p[3]; if (d < 2.6) h = Math.max(h, p[2] * Math.exp(-d * d * .9) * (.86 + .22 * rid)); } H[j * (m + 2) + i] = h; }
  const hAt = (x, y) => { const u = clamp((x + HALF) / mk + .5, 0, m), v = clamp((y + HALF) / mk + .5, 0, m), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * (m + 2) + i; return (H[o] * (1 - a) + H[o + 1] * a) * (1 - b) + (H[o + m + 2] * (1 - a) + H[o + m + 3] * a) * b; };
  const C = sheet(n), cg = C.getContext('2d'), I = cg.createImageData(n, n), D = I.data, win = season === 'winter' ? q.clim.snow : 0, aut = season === 'autumn' ? 1 : 0, spr = season === 'spring' ? 1 : 0, BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  let row = 0; const step = () => {
    for (const end = now ? n : Math.min(n, row + Math.max(8, 26000 / n | 0)); row < end; row++) for (let i = 0; i < n; i++) {
      const x = (i + .5) * px - HALF, y = (row + .5) * px - HALF, jx = (fbm(x / 3.1, y / 3.1, 41, 3) - .5) * 4.6, jy = (fbm(x / 3.1, y / 3.1, 57, 3) - .5) * 4.6, mx = (x + jx + HALF) * k - .5, my = (y + jy + HALF) * k - .5, wt = samp(wet, 0, mx, my); let c;
      const h = hAt(x, y), sl = clamp((hAt(x - .7, y - .7) - hAt(x + .7, y + .7)) * -3.4, -.5, .5), nn = fbm(x / 7, y / 7, 11, 4), fine = hs(i, row, 5);
      let sea = wt > .5; if (q.land === 'swamp' && !sea && fbm(x / 3.4, y / 3.4, 71, 3) > .715) sea = 1;
      if (sea) { const dp = clamp((wt - .5) * 2.4 + (nn - .5) * .3, 0, 1); c = mix(q.clim.t > 12 ? [86, 142, 158] : [78, 118, 140], [38, 74, 108], dp); if (win > .6 && wt < .99 && !(q.water.length && dp > .9)) c = mix(c, [206, 216, 224], .45 * win); }
      else {
        c = mix(P.a, P.b, nn); const wood = clamp((fbm(x / 9 + 40, y / 9, 31, 4) - (.5 + (.5 - q.wood) * .52)) * 9 + (h > .3 ? (h - .3) * 5 : 0), 0, 1), cell = 1.65, fx = Math.floor(x / cell + hs(Math.floor(y / cell / 3), 1, 9)), fy = Math.floor(y / cell), id = hs(fx, fy, 13);
        if (wood < .5 && h < .3 && hs(fx >> 2, fy >> 2, 19) < P.fields + (q.land === 'desert' && towns.some(t => t.z > 1 && Math.hypot(t.e - x, t.s - y) < t.r * 2.6) ? .3 : 0)) { const half = id > .55 ? hs(fx, fy, id > .78 ? Math.floor(x / cell * 2) & 1 : Math.floor(y / cell * 2) & 1 ? 23 : 24) : id; let f = P.f[Math.floor(half * 997) % P.f.length]; if (aut) f = mix(f, [178, 150, 92], .5); if (spr) f = mix(f, [134, 146, 84], .25); c = mix(c, f, .82); const ex = x / cell - Math.floor(x / cell), ey = y / cell - fy; if ((ex < .07 || ey < .07) && n > 500) c = mix(c, [120, 116, 88], .35); }
        if (wood > 0) { let wd = P.wood; if (aut && h < .5) wd = mix(wd, fine > .5 ? [164, 104, 46] : [142, 120, 52], q.clim.t > 10 ? .12 : .42); c = mix(c, mix(wd, [30, 56, 38], fine * .5), wood > .5 ? .92 : wood); }
        if (h > .52) { const rk = clamp((h - .52) * 3.4, 0, 1); c = mix(c, q.land === 'desert' ? [150, 108, 80] : mix([122, 118, 112], [96, 94, 92], fine), rk * .85); } const cap = q.land === 'desert' ? 9 : 1.34 - win * .8 - spr * .22 - aut * .12 + clamp(q.clim.t * .012, 0, .1); if (h > cap) c = mix(c, [240, 244, 248], clamp((h - cap) * 6, 0, .96));
        for (const t of towns) { const d = Math.hypot((t.e - x) + jx * .6, (t.s - y) + jy * .6) / t.r; if (d < 1.15) { const f = clamp((1.15 - d) * 3, 0, 1) * (.35 + .65 * (hs(Math.floor(x / .42), Math.floor(y / .42), 77) < 1.18 - d * .75 ? 1 : 0)), b = hs(Math.floor(x / .42), Math.floor(y / .42), 78), st = n > 500 && t.z > 1 && ((x + 500) % 1.7 < .22 || (y + 500) % 1.7 < .22); c = mix(c, st ? [112, 110, 108] : d < .3 && b > .4 ? [208, 206, 200] : mix([164, 158, 148], [142, 134, 126], b), f * .86); } }
        if (win) { const s = clamp(win * (1.25 - wood * .75) + (nn - .5) * .5, 0, .93); c = mix(c, [232, 238, 244], s); } if (spr) c = mix(c, [108, 146, 74], .07);
      }
      const li = sea ? 1 : 1 + sl * 1.25 + (fine - .5) * .05, dt = (BAY[(row & 3) * 4 + (i & 3)] / 16 - .5) * 9, o = (row * n + i) * 4; D[o] = clamp(Math.round((c[0] * li + dt) / 9) * 9, 0, 255); D[o + 1] = clamp(Math.round((c[1] * li + dt) / 9) * 9, 0, 255); D[o + 2] = clamp(Math.round((c[2] * li + dt) / 9) * 9, 0, 255); D[o + 3] = 255;
    }
    if (row < n) return setTimeout(step, 0);
    cg.putImageData(I, 0, 0); const K = n / SPAN, frozen = win > .6; cg.lineCap = cg.lineJoin = 'round'; // rivers wander across the finished land
    for (const [w1, col] of [[1.05, q.land === 'desert' ? '#6f8a5a' : '#4d6a58'], [.62, frozen ? '#d3dce2' : q.land === 'desert' ? '#7d9a94' : '#4f86a3']]) for (const L of q.rivers) { cg.strokeStyle = col; cg.lineWidth = Math.max(w1 > 1 ? 1.6 : 1, w1 * K); cg.beginPath(); const Q = L.map(p => km(q.home, p)); let on = false; for (let i = 1; i < Q.length; i++) { const [x0, y0] = Q[i - 1], [x1, y1] = Q[i], d = Math.hypot(x1 - x0, y1 - y0) || 1, m = Math.max(4, d / 1.1 | 0); for (let j = i > 1 ? 1 : 0; j <= m; j++) { const t = j / m, e = Math.sin(t * Math.PI) ** .5, o = (fbm((x0 + (x1 - x0) * t) / 5, (y0 + (y1 - y0) * t) / 5, 83, 3) - .5) * 15 * e, x = x0 + (x1 - x0) * t - (y1 - y0) / d * o, y = y0 + (y1 - y0) * t + (x1 - x0) / d * o, sea = samp(wet, 0, (x + HALF) * k - .5, (y + HALF) * k - .5) > .62; if (sea) { on = false; continue; } on ? cg.lineTo((x + HALF) * K, (y + HALF) * K) : cg.moveTo((x + HALF) * K, (y + HALF) * K); on = true; } } cg.stroke(); }
    done(C, towns);
  }; step();
}

// ---- where everybody is -------------------------------------------------------------------------
const rnd5 = (P, r) => { // round the corners of a polyline
  const out = [P[0]]; for (let i = 1; i < P.length - 1; i++) { const [a, b, c] = [P[i - 1], P[i], P[i + 1]], la = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1, d = Math.min(r, la * .48, lc * .48), p = [b[0] + (a[0] - b[0]) / la * d, b[1] + (a[1] - b[1]) / la * d], q = [b[0] + (c[0] - b[0]) / lc * d, b[1] + (c[1] - b[1]) / lc * d]; for (let t = 0; t <= 1.001; t += .125) out.push([(1 - t) * (1 - t) * p[0] + 2 * t * (1 - t) * b[0] + t * t * q[0], (1 - t) * (1 - t) * p[1] + 2 * t * (1 - t) * b[1] + t * t * q[1]]); }
  out.push(P[P.length - 1]); let s = 0; const S = [0]; for (let i = 1; i < out.length; i++) S.push(s += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1])); return { P: out, S, len: s };
};
const along = (L, s) => { s = clamp(s, 0, L.len); let i = 1; while (i < L.S.length - 1 && L.S[i] < s) i++; const f = (s - L.S[i - 1]) / (L.S[i] - L.S[i - 1] || 1), a = L.P[i - 1], b = L.P[i]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
const FIX = [Math.PI * .25, Math.PI * .75, Math.PI * 1.25, Math.PI * 1.75], FIXR = 50; // corner posts NE, SE, SW, NW
const fixAt = i => [Math.sin(FIX[i]) * FIXR, -Math.cos(FIX[i]) * FIXR], fixOf = b => { b = ((b % TAU) + TAU) % TAU; return Math.floor(b / (Math.PI / 2)) % 4; };
const HOLD = { leg: 13, r: 4.2 }, HOLDL = HOLD.leg * 2 + TAU * HOLD.r;
function holding(i, d) { // d km flown since crossing the fix, inbound leg towards the field, right turns
  const F = fixAt(i), u = [-F[0] / FIXR, -F[1] / FIXR], v = [-u[1], u[0]], r = HOLD.r, L = HOLD.leg, h = Math.PI * r; d %= HOLDL; let a, b; // a along the inbound course, b to the right
  if (d < h) { const t = d / r; a = Math.sin(t) * r; b = r - Math.cos(t) * r; } else if (d < h + L) { a = -(d - h); b = 2 * r; } else if (d < 2 * h + L) { const t = (d - h - L) / r; a = -L - Math.sin(t) * r; b = r + Math.cos(t) * r; } else { a = -L + (d - 2 * h - L); b = 0; }
  return [F[0] + u[0] * a + v[0] * b, F[1] + u[1] * a + v[1] * b];
}
const rwKm = (rw, p) => { const [x, y] = rwPoint(rw, p); return [(x - 48) * TILE, (y - 48) * TILE]; };
const dirOf = (rw, act) => { const d = D8[rwDir(rw, act)], l = Math.hypot(d[0], d[1]); return [d[0] / l, d[1] / l]; };

export class Area {
  constructor(app, cv) { this.app = app; this.cv = cv; this.g = cv.getContext('2d'); this.on = false; this.cam = { x: 0, y: 0, s: 3 }; this.seen = new Map(); this.paths = new Map(); this.sel = 0; this.icons = new Map(); this.key = ''; this.t = 0; this.input(); }
  get game() { return this.app.game; }
  get region() { return regionOf(this.game.state.region); }
  open(id) {
    if (id) this.sel = id; if (this.on) return; this.on = true; this.cv.hidden = false; document.getElementById('labels').style.visibility = 'hidden'; this.app.ui.root.classList.add('inarea'); this.app.follow = 0; this.seen.clear(); this.follow = 0; this.over = 1; this.size(); if (!this.cam.set) { this.cam.set = 1; this.cam.x = this.cam.y = 0; this.cam.s = this.min() * 1.02; } this.land(); this.app.ui.areaChanged && this.app.ui.areaChanged(true);
  }
  close() { if (!this.on) return; this.on = false; this.follow = 0; this.cv.hidden = true; document.getElementById('labels').style.visibility = ''; this.app.ui.root.classList.remove('inarea'); this.app.ui.areaChanged && this.app.ui.areaChanged(false); }
  size() { const d = Math.min(3, window.devicePixelRatio || 1), W = Math.round(view.W * d), H = Math.round(view.H * d); if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; } this.d = d; this.bound(); }
  min() { return Math.max(view.W, view.H) / (SPAN - 6); }
  bound() { const c = this.cam; c.s = clamp(c.s, this.min(), this.min() * 5); const mx = HALF - 3 - view.W / 2 / c.s, my = HALF - 3 - view.H / 2 / c.s; c.x = clamp(c.x, -mx, mx); c.y = clamp(c.y, -my, my); }
  // paint the land when the region or the season is new; the old picture stays up meanwhile
  land() {
    const st = this.game.state, se = st.season && st.season.key || 'summer', key = st.region + se; if (this.key === key) return; this.key = key; const q = this.region; paintLand(q, 300, se, (c, t) => { if (this.key === key) { this.map = c; this.towns = t; } }, true);
    paintLand(q, 1300, se, (c, t) => { if (this.key === key) { this.map = c; this.towns = t; } });
  }
  toScreen(p) { const c = this.cam; return [(p[0] - c.x) * c.s + view.W / 2, (p[1] - c.y) * c.s + view.H / 2]; }
  // a flight's place in the sky: { p: [east, south] km, alt: feet, k }
  place(a) {
    const g = this.game, st = g.state, sim = g.x.sim, c = CITY[a.from], br = c ? bearing(this.region.home, [c[1], c[2]]) : (a.id * 2.4) % TAU, i = fixOf(br), F = fixAt(i), rank = a.id % 4;
    if (a.phase === 'inbound' || a.phase === 'hold') {
      const T = (sim - a.readyT) * 2; if (T >= 0) { let n = 0; for (const b of st.aircraft) if (b !== a && (b.phase === 'inbound' || b.phase === 'hold') && b.readyT < a.readyT && fixOf(this.from(b)) === i && sim > b.readyT) n++; return { p: holding(i, T * 3.9), alt: 7000 + Math.min(n, 9) * 1000, k: 'hold', i }; }
      const d = -T * 4.4, dx = Math.sin(br) * 420 - F[0], dy = -Math.cos(br) * 420 - F[1], l = Math.hypot(dx, dy); if (d > 330) return null; return { p: [F[0] + dx / l * d, F[1] + dy / l * d], alt: Math.min(34000, 8000 + d * 130), k: 'in', i };
    }
    const rw = st.objects[a.runway];
    if ((a.phase === 'approach' || a.phase === 'flare') && rw) { const L = this.arrival(rw, a.act, i), f = clamp((a.u + FAR) / (FAR + TD), 0, 1), p = along(L, L.len * f), left = L.len * (1 - f); return { p, alt: Math.max(0, Math.min(8000, left * 190)), k: 'app', i, u: a.u }; }
    if (a.phase === 'goaround') { const h = [Math.cos(a.hd), Math.sin(a.hd)], z = clamp(a.z / 6, 0, 1); return { p: [(a.x - 48) * TILE + h[0] * z * 14, (a.y - 48) * TILE + h[1] * z * 14], alt: 500 + z * 4500, k: 'ga' }; }
    return null;
  }
  from(a) { const c = CITY[a.from]; return c ? bearing(this.region.home, [c[1], c[2]]) : (a.id * 2.4) % TAU; }
  arrival(rw, act, i) {
    const key = rw.id + ':' + act + ':' + i + ':' + rw.len + ':' + rw.x + ',' + rw.y; let L = this.paths.get(key); if (L) return L; if (this.paths.size > 60) this.paths.clear();
    const T = rwKm(rw, act ? rw.len : 0), d = dirOf(rw, act), F = fixAt(i), n = [-d[1], d[0]], q = (F[0] - T[0]) * d[0] + (F[1] - T[1]) * d[1], c = (F[0] - T[0]) * n[0] + (F[1] - T[1]) * n[1], s = c >= 0 ? 1 : -1, at = (f, r) => [T[0] + d[0] * f + n[0] * r, T[1] + d[1] * f + n[1] * r];
    L = rnd5(q < -26 ? [F, at(-30, c * .25), at(-20, 0), T] : [F, at(Math.min(q * .45, 14), s * 13), at(-22, s * 13), at(-22, 0), T], 6.5); this.paths.set(key, L); return L;
  }
  departed(e) { // somebody who left a moment ago
    const g = this.game, rw = g.state.objects[e.rw]; if (!rw) return null; const c = CITY[e.to], br = c ? bearing(this.region.home, [c[1], c[2]]) : e.id, d = dirOf(rw, e.act), T = rwKm(rw, rw.len / 2), o = [Math.sin(br), -Math.cos(br)], key = 'd' + e.id; let L = this.paths.get(key); if (!L) { const back = d[0] * o[0] + d[1] * o[1] < -.2, s = d[0] * o[1] - d[1] * o[0] >= 0 ? 1 : -1, P = [T, [T[0] + d[0] * 15, T[1] + d[1] * 15]]; if (back) P.push([T[0] + d[0] * 16 - d[1] * s * 15, T[1] + d[1] * 16 + d[0] * s * 15]); P.push([P[P.length - 1][0] + o[0] * 330, P[P.length - 1][1] + o[1] * 330]); L = rnd5(P, 8); this.paths.set(key, L); }
    const s = (g.x.sim - e.t) * 2 * 4.6; return s > L.len ? null : { p: along(L, s), alt: Math.min(33000, 800 + s * 240), k: 'dep' };
  }
  sky() { // everything in the air now, eased so that nobody jumps when a clearance comes
    const g = this.game, out = [], live = new Set(), dt = this.dtm; const put = (id, w, a) => {
      live.add(id); let s = this.seen.get(id); if (!s) { s = { x: w.p[0], y: w.p[1], h: null }; this.seen.set(id, s); } const dx = w.p[0] - s.x, dy = w.p[1] - s.y, l = Math.hypot(dx, dy), far = 7.5 * dt + .001; let mx = dx, my = dy; if (l > 90) s.h = null; else if (l > far) { mx = dx / l * far; my = dy / l * far; } s.x += mx; s.y += my;
      if (Math.hypot(mx, my) > .02) { const h = Math.atan2(my, mx); if (s.h === null) s.h = h; else { let q = h - s.h; q = Math.atan2(Math.sin(q), Math.cos(q)); s.h += clamp(q, -1.6 * dt - .02, 1.6 * dt + .02); } } s.alt = s.alt === undefined ? w.alt : s.alt + clamp(w.alt - s.alt, -2600 * dt, 2600 * dt); out.push({ id, x: s.x, y: s.y, h: s.h === null ? 0 : s.h, alt: s.alt, k: w.k, w, ...a }); };
    for (const a of g.state.aircraft) { const w = this.place(a); if (w) put(a.id, w, { type: a.type, c1: a.c1, c2: a.c2, fl: a.flight, em: a.emerg || a.burn > 0, hold: a.hold, burn: a.burn }); }
    for (const e of g.x.deps || []) { const w = this.departed(e); if (w && !live.has(e.id)) put(e.id, w, { type: e.type, c1: e.c1, c2: e.c2, fl: e.fl }); }
    for (const id of this.seen.keys()) if (!live.has(id)) this.seen.delete(id); return out;
  }
  // called every frame, open or not: hands a followed aircraft from one map to the other
  frame(dt) {
    const g = this.game, st = g.state, app = this.app; this.t += dt;
    if (!this.on) { const a = app.follow && st.aircraft.find(a => a.id === app.follow); if (a && (a.phase === 'goaround' && a.z > 2.5 || a.phase === 'hold' || a.phase === 'inbound' || a.phase === 'climb' && a.z > 5 || a.phase === 'approach' && a.u < -30)) { const id = a.id; this.open(id); this.follow = id; } return; }
    this.dtm = Math.min(.1, dt) * 2 * st.speed; this.size(); this.land(); const S = this.S = this.sky(), c = this.cam;
    if (this.follow) { const a = st.aircraft.find(a => a.id === this.follow), s = S.find(s => s.id === this.follow); if (a && (a.phase === 'approach' && a.u > -13 || a.phase === 'flare' || a.phase === 'rollout')) { const id = a.id; this.close(); app.focus(a.x, a.y, id); return; } if (s) { const q = 1 - Math.exp(-dt * 4); c.x += (s.x - c.x) * q; c.y += (s.y - c.y) * q; this.bound(); } else if (!a) this.follow = 0; }
    if (this.fling) { c.x -= this.fling[0] * dt / c.s; c.y -= this.fling[1] * dt / c.s; const e = Math.exp(-dt * 5); this.fling[0] *= e; this.fling[1] *= e; if (Math.hypot(...this.fling) < 12) this.fling = null; this.bound(); }
    this.draw(S);
  }
  icon(a) { // a plan view in the airline's colours
    const T = this.app.tops, key = a.type + a.c1 + a.c2; let c = this.icons.get(key); if (c || !T || !T.map[a.type]) return c; const { base: b, mask: m } = T.map[a.type]; c = sheet(b[2], b[3]); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(T.img, m[0], m[1], m[2], m[3], 0, 0, m[2], m[3]); const M = g.getImageData(0, 0, b[2], b[3]).data; g.clearRect(0, 0, b[2], b[3]); g.drawImage(T.img, b[0], b[1], b[2], b[3], 0, 0, b[2], b[3]); const I = g.getImageData(0, 0, b[2], b[3]), D = I.data, hx = h => [1, 3, 5].map(i => parseInt(String(h || '#c9ccd2').slice(i, i + 2), 16) / 255), p = hx(a.c1), q = hx(a.c2);
    for (let i = 0; i < D.length; i += 4) { const u = M[i] / 255, v = M[i + 1] / 255, r = 1 - u - v; for (let k = 0; k < 3; k++) D[i + k] *= r + u * p[k] + v * q[k]; } g.putImageData(I, 0, 0); c.dark = black(c); this.icons.set(key, c); return c;
  }
  draw(S) {
    const g = this.g, c = this.cam, st = this.game.state, W = view.W, H = view.H, z = c.s, X = x => (x - c.x) * z + W / 2, Y = y => (y - c.y) * z + H / 2, q = this.region, hr = st.time % 1440 / 60, night = clamp(hr < 12 ? (7 - hr) / 1.6 : (hr - 19.6) / 1.6, 0, 1), big = z / this.min(); g.setTransform(this.d, 0, 0, this.d, 0, 0); g.imageSmoothingEnabled = big < 1.5;
    g.fillStyle = '#6d7c5c'; g.fillRect(0, 0, W, H); if (this.map) g.drawImage(this.map, X(-HALF), Y(-HALF), SPAN * z, SPAN * z);
    // roads between the towns and to the field
    const tw = this.towns || []; if (!this.net || this.net.of !== tw) { const N = [{ e: 0, s: 0, z: 1 }, ...tw], E = [], inn = [0], out = N.map((_, i) => i).slice(1); while (out.length) { let b = [1e9]; for (const i of inn) for (const j of out) { const d = Math.hypot(N[i].e - N[j].e, N[i].s - N[j].s) / (N[i].z + N[j].z > 3 ? 1.25 : 1); if (d < b[0]) b = [d, i, j]; } inn.push(b[2]); out.splice(out.indexOf(b[2]), 1); E.push([N[b[1]], N[b[2]]]); } this.net = { of: tw, E }; }
    const road = (w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (const [a, b] of this.net.E) { const mx = (a.e + b.e) / 2 + (b.s - a.s) * .07, my = (a.s + b.s) / 2 - (b.e - a.e) * .07; g.moveTo(X(a.e), Y(a.s)); g.quadraticCurveTo(X(mx), Y(my), X(b.e), Y(b.s)); } g.stroke(); }; g.lineCap = 'round'; road(1.7 + big * .5, '#5b574c88'); road(.8 + big * .3, '#d9d2bccc');
    // night comes down on the land, and the towns light up
    if (night > 0) { g.fillStyle = `rgba(14,20,48,${.66 * night})`; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; road(.8 + big * .25, `rgba(255,190,96,${.2 * night})`); for (const t of tw) { const r = t.r * z * 1.25, G = g.createRadialGradient(X(t.e), Y(t.s), 0, X(t.e), Y(t.s), r); G.addColorStop(0, `rgba(255,196,110,${.5 * night})`); G.addColorStop(1, 'rgba(255,170,80,0)'); g.fillStyle = G; g.fillRect(X(t.e) - r, Y(t.s) - r, r * 2, r * 2); g.fillStyle = `rgba(255,222,160,${.85 * night})`; for (let i = 0; i < 16 * t.z * t.z; i++) { const an = hs(i, t.z, 3) * TAU, d = Math.sqrt(hs(i, t.z, 4)) * t.r; g.fillRect(X(t.e + Math.cos(an) * d), Y(t.s + Math.sin(an) * d), 1.1, 1.1); } } g.globalCompositeOperation = 'source-over'; }
    // names
    const font = (n, w = 700) => { g.font = `${w} ${n}px "B612",Verdana,sans-serif`; }; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < tw.length; i++) { const t = tw[i], n = q.towns[i][0]; if (t.z < 2 && big < 1.25) continue; font(t.z > 2 ? 12.5 : 10.5); const x = X(t.e), y = Y(t.s) + (t.z > 1 ? 0 : t.r * z + 8); g.strokeStyle = night > .5 ? '#0a1024cc' : '#f2eedfb8'; g.lineWidth = 3; g.lineJoin = 'round'; g.strokeText(n, x, y); g.fillStyle = night > .5 ? '#e9dcc0' : '#33312a'; g.fillText(n, x, y); }
    this.clouds(g, X, Y, z, night); this.high(g, X, Y, z, night);
    // where they hold: the pattern only when somebody is in it or the map is close
    for (let i = 0; i < 4; i++) { const F = fixAt(i), x = X(F[0]), y = Y(F[1]), busy = S.some(s => s.k === 'hold' && s.w.i === i); if (busy) { g.setLineDash([5, 5]); g.strokeStyle = '#ffffff7a'; g.lineWidth = 1.4; g.beginPath(); for (let d = 0; d <= HOLDL; d += 1.5) { const p = holding(i, d); d ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])); } g.stroke(); g.setLineDash([]); } g.strokeStyle = '#ffffffd0'; g.fillStyle = '#1d2a3ab0'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 5, y + 3.6); g.lineTo(x - 5, y + 3.6); g.closePath(); g.fill(); g.stroke(); g.font = '700 9px "B612 Mono",monospace'; g.fillStyle = '#fff'; g.strokeStyle = '#1d2a3acc'; g.lineWidth = 3; g.strokeText(q.fixes[i], x, y + 12); g.fillText(q.fixes[i], x, y + 12); }
    // the way in for whoever is selected
    const me = S.find(s => s.id === (this.follow || this.sel)); if (me && me.k === 'app') { const a = st.aircraft.find(a => a.id === me.id), rw = a && st.objects[a.runway]; if (rw) { const L = this.arrival(rw, a.act, me.w.i), f = clamp((a.u + FAR) / (FAR + TD), 0, 1); g.strokeStyle = '#ffe36bcc'; g.lineWidth = 1.8; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(X(me.x), Y(me.y)); for (let s = f; s <= 1.001; s += .02) { const p = along(L, L.len * s); g.lineTo(X(p[0]), Y(p[1])); } g.stroke(); g.setLineDash([]); } }
    this.field(g, X, Y, z, night); this.planes(g, S, X, Y, night, big); this.legend(g, S, W, H, z);
  }
  high(g, X, Y, z, night) { // airliners passing over on their way somewhere else
    const T = this.game.x.sim * 2, n = Math.floor(T / 34), types = ['b738', 'a321', 'b789', 'b77w', 'bcs3', 'b763', 'e175']; for (let i = n - 2; i <= n; i++) { const an = hs(i, 1, 201) * TAU, off = (hs(i, 2, 201) - .5) * 190, s = (T - i * 34) * 5.6 - 215, u = [Math.sin(an), -Math.cos(an)], x = u[0] * s - u[1] * off, y = u[1] * s + u[0] * off, h = Math.atan2(u[1], u[0]), q = { type: types[Math.floor(hs(i, 3, 201) * 7)], c1: ['#24487a', '#8a2b36', '#2f6b57', '#c9ccd2'][i & 3], c2: '#e8e6df' }, ic = this.icon(q), px = X(x), py = Y(y);
      for (let k = 0; k < 2; k++) { const o = (k - .5) * 3.4, G = g.createLinearGradient(px, py, X(x - u[0] * 46), Y(y - u[1] * 46)); G.addColorStop(0, `rgba(255,255,255,${.62 - night * .3})`); G.addColorStop(1, 'rgba(255,255,255,0)'); g.strokeStyle = G; g.lineWidth = 1.7; g.lineCap = 'round'; g.beginPath(); g.moveTo(px - u[1] * o - u[0] * 11, py + u[0] * o - u[1] * 11); g.lineTo(X(x - u[0] * 46) - u[1] * o, Y(y - u[1] * 46) + u[0] * o); g.stroke(); }
      if (ic) { const w = ic.width / 3 * .55, l = ic.height / 3 * .55; g.save(); g.translate(px, py); g.rotate(h); g.drawImage(ic, -w / 2, -l / 2, w, l); if (night > 0) { g.globalAlpha = night * .3; g.drawImage(ic.dark, -w / 2, -l / 2, w, l); } g.restore(); } }
  }
  field(g, X, Y, z, night) { // the airport itself, runways larger than life so that they read
    const G = this.game, k = Math.max(1, 3.2 / Math.sqrt(z)), rws = G._rws; g.fillStyle = night > .4 ? '#59604f' : '#a3a08e'; g.strokeStyle = '#2b2e2a66'; g.lineWidth = 1; g.beginPath(); g.roundRect(X(0) - 4.2 * z * k, Y(0) - 2.8 * z * k, 8.4 * z * k, 5.6 * z * k, 3); g.fill(); g.stroke();
    for (const rw of rws) { const a = rwKm(rw, 0), b = rwKm(rw, rw.len); g.lineCap = 'butt'; g.strokeStyle = '#f1efe4'; g.lineWidth = Math.max(3.2, .75 * z * k); g.beginPath(); g.moveTo(X(a[0] * k), Y(a[1] * k)); g.lineTo(X(b[0] * k), Y(b[1] * k)); g.stroke(); g.strokeStyle = '#33363a'; g.lineWidth -= 1.4; g.stroke(); if (night > .3 && rw.lights) { g.strokeStyle = '#ffe9b0'; g.setLineDash([1.2, 3]); g.lineWidth = 1.2; g.stroke(); g.setLineDash([]); } }
    g.font = '700 12px "B612",Verdana,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const y = Y(0) + 2.8 * z * k + 11, n = G.state.name; g.strokeStyle = '#12213acc'; g.lineWidth = 4; g.strokeText(n, X(0), y); g.fillStyle = '#ffe36b'; g.fillText(n, X(0), y);
  }
  clouds(g, X, Y, z, night) {
    const w = this.game.state.weather, n = { clear: 4, cloud: 13, chinook: 8, overcast: 26, rain: 26, snow: 26, storm: 20, fog: 10 }[w.kind] || 6; if (!this.puffs) this.puffs = [0, 1, 2, 3].map(s => { const N = 96, c = sheet(N), k = c.getContext('2d'), I = k.createImageData(N, N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i / N - .5) * 2, v = (j / N - .5) * 2, r = Math.hypot(u, v * 1.35), f = fbm(i / 17 + s * 9, j / 17, 90 + s, 4) + .3 - r * .42 - r * r * r * .75, a = clamp(f * 5, 0, 1), o = (j * N + i) * 4, l = clamp(.8 + (fbm(i / 11, j / 11, 95 + s, 3) - .5) * .7 - v * .1, .6, 1); I.data[o] = I.data[o + 1] = 255 * l; I.data[o + 2] = 255 * Math.min(1, l + .03); I.data[o + 3] = Math.round(a * 5) / 5 * 235; } k.putImageData(I, 0, 0); c.dark = black(c); return c; });
    const a = (w.windDir + 180) * Math.PI / 180, dr = this.game.x.sim * 2 * (.25 + w.windKt * .03), dark = w.kind === 'storm' || w.kind === 'rain', wrap = v => ((v + HALF * 1.2) % (SPAN * 1.2) + SPAN * 1.2) % (SPAN * 1.2) - HALF * 1.2;
    for (let i = 0; i < n; i++) { const x = wrap(hs(i, 1, 61) * SPAN * 1.2 + Math.sin(a) * dr), y = wrap(hs(i, 2, 61) * SPAN * 1.2 - Math.cos(a) * dr), r = (16 + hs(i, 3, 61) * 24) * (n > 18 ? 1.35 : 1), p = this.puffs[i & 3], sx = X(x) - r * z / 2, sy = Y(y) - r * z / 2; if (sx > view.W || sy > view.H || sx + r * z < 0 || sy + r * z < 0) continue; if (night < .6) { g.globalAlpha = .16; g.drawImage(p.dark, sx + r * z * .1, sy + r * z * .13, r * z, r * z); } g.globalAlpha = (dark ? .62 : .72) * (1 - night * .62); g.drawImage(p, sx, sy, r * z, r * z); if (dark || night > 0) { g.globalAlpha *= dark ? .4 : .5 * night; g.drawImage(p.dark, sx, sy, r * z, r * z); } }
    g.globalAlpha = 1; if (w.kind === 'storm' && Math.random() < .02) { g.fillStyle = '#ffffff55'; g.fillRect(0, 0, view.W, view.H); }
  }
  planes(g, S, X, Y, night, big) {
    const tags = [], sc = clamp(.62 + (big - 1) * .16, .62, 1.05); S.sort((a, b) => a.y - b.y);
    for (const s of S) { const x = X(s.x), y = Y(s.y); if (x < -60 || y < -60 || x > view.W + 60 || y > view.H + 60) continue; const ic = this.icon(s), w = ic ? ic.width / 3 * sc : 20, h = ic ? ic.height / 3 * sc : 20, up = clamp(s.alt / 1000, 0, 12);
      if (s.alt > 26000) { g.strokeStyle = '#ffffff88'; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - Math.cos(s.h) * w * .5, y - Math.sin(s.h) * w * .5); g.lineTo(x - Math.cos(s.h) * w * 2.4, y - Math.sin(s.h) * w * 2.4); g.stroke(); }
      if (ic) { g.save(); if (night < .7) { g.globalAlpha = .26; g.translate(x + 2 + up * 1.1, y + 3 + up * 1.5); g.rotate(s.h); g.drawImage(ic.dark, -w / 2, -h / 2, w, h); } g.restore(); g.save(); g.translate(x, y); g.rotate(s.h); g.imageSmoothingEnabled = true; g.drawImage(ic, -w / 2, -h / 2, w, h); if (night > 0) { g.globalAlpha = night * .16; g.drawImage(ic.dark, -w / 2, -h / 2, w, h); } g.restore(); }
      if (s.burn > 0) { g.fillStyle = '#2b2a2caa'; for (let i = 1; i < 7; i++) { g.globalAlpha = .5 - i * .07; g.beginPath(); g.arc(x - Math.cos(s.h) * i * 5, y - Math.sin(s.h) * i * 5, 2 + i * .9, 0, 7); g.fill(); } g.globalAlpha = 1; g.fillStyle = '#ff8a2a'; g.beginPath(); g.arc(x, y, 3 + Math.sin(this.t * 20), 0, 7); g.fill(); }
      if ((this.t * .9 + s.id * .37) % 1 < .08) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, night > .4 ? 3 : 1.8, 0, 7); g.fill(); } if (night > .3) { g.fillStyle = '#ff4a3a'; g.fillRect(x + Math.sin(s.h) * h * .47 - 1, y - Math.cos(s.h) * h * .47 - 1, 2, 2); g.fillStyle = '#48f078'; g.fillRect(x - Math.sin(s.h) * h * .47 - 1, y + Math.cos(s.h) * h * .47 - 1, 2, 2); }
      const on = s.id === this.follow || s.id === this.sel; if (on) { g.strokeStyle = '#ffe36b'; g.lineWidth = 1.6; g.setLineDash([5, 4]); g.lineDashOffset = -this.t * 9; g.beginPath(); g.arc(x, y, Math.max(w, h) * .62, 0, 7); g.stroke(); g.setLineDash([]); }
      s.sx = x; s.sy = y; if (this.app.settings.labels || on) { let ty = y - Math.max(12, h * .42) - 16; for (let k = 0; k < 4; k++) { const hit = tags.find(t => Math.abs(t[0] - x) < 58 && Math.abs(t[1] - ty) < 25); if (!hit) break; ty = hit[1] - 26; } tags.push([x, ty, s, on]); } }
    g.font = '700 9.5px "B612 Mono",monospace'; g.textAlign = 'left'; for (const [x, y, s, on] of tags) { const a = s.fl, b = (ICAO[s.type] || s.type.toUpperCase()) + ' ' + String(Math.round(s.alt / 100)).padStart(3, '0') + (s.k === 'dep' ? '\u2191' : s.k === 'hold' ? '' : '\u2193'), w = Math.max(g.measureText(a).width, g.measureText(b).width) + 11, l = Math.round(x - w / 2), t = Math.round(y - 12); g.fillStyle = on ? '#10151bf0' : '#10151bb8'; g.fillRect(l, t, w, 25); g.fillStyle = s.em ? '#ff4433' : s.c1 || '#c9ccd2'; g.fillRect(l, t, 3, 25); if (on) { g.strokeStyle = '#ffd84a'; g.lineWidth = 1; g.strokeRect(l - .5, t - .5, w + 1, 26); } g.fillStyle = '#e9edf1'; g.fillText(a, l + 7, t + 7.5); g.fillText(b, l + 7, t + 18.5); }
  }
  legend(g, S, W, H, z) { // how many, and a scale
    const n = k => S.filter(s => s.k === k).length, box = this.app.ui.areaBox ? this.app.ui.areaBox() : { l: 12, b: H - 12 }, L = 20 * z, x = box.l, y = box.b; g.strokeStyle = '#111a'; g.lineWidth = 4; const bar = () => { g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x, y); g.lineTo(x + L, y); g.lineTo(x + L, y - 5); g.stroke(); }; bar(); g.strokeStyle = '#fff'; g.lineWidth = 1.6; bar(); g.font = '700 10px "B612",sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    const t = '20 km', u = `${n('in') + n('app')} arriving, ${n('hold')} holding, ${n('dep')} departing`; g.lineWidth = 3; g.strokeStyle = '#111c'; for (const [q, yy] of [[t, y - 8], [u, y - 23]]) { g.strokeText(q, x + 4, yy); g.fillStyle = '#fff'; g.fillText(q, x + 4, yy); }
  }
  tap(x, y) {
    let b = null, d = 30; for (const s of this.S || []) { if (s.sx === undefined) continue; const q = Math.min(Math.hypot(s.sx - x, s.sy - y), Math.hypot(s.sx - x, s.sy - 28 - y)); if (q < d) { d = q; b = s; } } this.app.audio.play('click');
    if (b) { this.sel = b.id; const a = this.game.state.aircraft.find(a => a.id === b.id); if (a) this.app.ui.showInspect({ kind: 'aircraft', id: a.id, title: a.flight, lines: [], ...this.game.inspectAircraft(a.id) }); else this.follow = b.id; return; }
    this.sel = 0; const [X, Y] = this.toScreen([0, 0]); if (Math.hypot(X - x, Y - y) < 34) this.close(); else this.app.ui.showInspect(null);
  }
  input() {
    const cv = this.cv, P = new Map(), c = this.cam; let last = null, start = null, moved = 0, pin = 0, vel = [0, 0], tp = 0; const mid = () => { const a = [...P.values()]; return [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1])]; };
    const zoom = (x, y, f) => { const s0 = c.s, wx = (x - view.W / 2) / s0 + c.x, wy = (y - view.H / 2) / s0 + c.y; c.s *= f; const max = this.min() * 5; if (c.s > max) { this.over *= f; if (this.over > 1.45) { this.close(); return; } } else this.over = 1; c.s = clamp(c.s, this.min(), max); c.x = wx - (x - view.W / 2) / c.s; c.y = wy - (y - view.H / 2) / c.s; this.bound(); };
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => { this.app.audio.unlock(); try { cv.setPointerCapture(e.pointerId); } catch (_) {} P.set(e.pointerId, pt(e)); this.fling = null; vel = [0, 0]; if (P.size === 2) { last = mid(); pin = last[2]; moved = 99; return; } start = last = pt(e); moved = 0; tp = performance.now(); });
    cv.addEventListener('pointermove', e => { if (!P.has(e.pointerId)) return; P.set(e.pointerId, pt(e)); if (P.size >= 2) { const m = mid(); c.x -= (m[0] - last[0]) / c.s; c.y -= (m[1] - last[1]) / c.s; if (pin > 10) zoom(m[0], m[1], m[2] / pin); pin = m[2]; last = m; this.follow = 0; return; } const q = pt(e); moved = Math.max(moved, Math.hypot(q[0] - start[0], q[1] - start[1])); if (moved > 7) { const n = performance.now(), dt = Math.max(1, n - tp); tp = n; c.x -= (q[0] - last[0]) / c.s; c.y -= (q[1] - last[1]) / c.s; vel = [vel[0] * .5 + (q[0] - last[0]) / dt * .5, vel[1] * .5 + (q[1] - last[1]) / dt * .5]; this.bound(); this.follow = 0; last = q; } });
    const up = e => { if (!P.delete(e.pointerId)) return; if (P.size === 1) { last = start = [...P.values()][0]; moved = 99; return; } if (P.size) return; if (moved <= 7 && e.type !== 'pointercancel') this.tap(...pt(e)); else if (moved < 99 && performance.now() - tp < 60) this.fling = [vel[0] * 1000, vel[1] * 1000]; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); zoom(...pt(e), Math.exp(-e.deltaY * (e.deltaMode ? .05 : e.ctrlKey ? .01 : .0016))); }, { passive: false });
  }
}
