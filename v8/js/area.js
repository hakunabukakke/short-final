// The terminal area: the country around the airport from above, with everybody flying in, holding and climbing away.
// It only watches the simulation. Positions follow from where a flight stands in its approach, so nothing here can hold anything up.
import { AIRCRAFT, G } from './config.js';
import { regionOf, CITY, bearing } from './regions.js';
import { rwPoint, rwDir, D8 } from './sim/geom.js';
import { view, pt } from './view.js';
const SPAN = 300, HALF = SPAN / 2, TILE = .36, FAR = 46, TD = 3, clamp = (v, a, b) => v < a ? a : v > b ? b : v, TAU = Math.PI * 2;
export const ICAO = { dc3: 'DC3', a321: 'A21N', conc: 'CONC', l1049: 'CONI', sgt: 'SGUP', comet: 'COMT', glf6: 'GLF6', bcs3: 'BCS3', e175: 'E75L' };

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
// Mountain ridges: each finer set of ridges grows out of the one before, so there are long crests, spurs and valleys between them.
const ridge = (x, y, k, n = 5) => { const wx = (fbm(x / 1.7 + 9, y / 1.7, k + 71, 3) - .5) * 1.5, wy = (fbm(x / 1.7, y / 1.7 + 5, k + 83, 3) - .5) * 1.5; x += wx; y += wy; let a = .5, s = 0, w = 1; for (let i = 0; i < n; i++) { let v = 1 - Math.abs(fbm(x, y, k + i * 7, 1) * 2 - 1); v *= v; v *= w; w = clamp(v * 1.9, 0, 1); s += v * a; a *= .52; const t = x * 1.6 + y * 1.2; y = y * 1.6 - x * 1.2; x = t; } return s; };
// The country of one airport: where its sea, mountains, lakes and rivers lie. The same seed always gives the same place.
export function survey(q, seed) {
  const r = (i, k = 0) => hs(i, k, seed & 65535), S = seed % 997, D = (dir, i) => (dir + (r(i, 1) - .5) * 34) * Math.PI / 180, near = (x, y) => clamp((Math.hypot(x, y) - 20) / 26, 0, 1);
  const C = q.coast.map((c, i) => { const a = D(c.dir, 10 + i); return { x: Math.sin(a), y: -Math.cos(a), at: c.at * (.9 + r(20 + i) * .22), wig: c.wig }; }), M = q.mtn.map((m, i) => { const a = D(m.dir, 30 + i); return { x: Math.sin(a), y: -Math.cos(a), at: m.at * (.9 + r(40 + i) * .2), w: m.w, h: m.h }; });
  const sea = (x, y) => { let v = -99; for (const c of C) v = Math.max(v, x * c.x + y * c.y - c.at + ((fbm(x / 40 + S, y / 40, 301, 3) - .5) * 88 + (fbm(x / 10, y / 10 + S, 311, 4) - .5) * 26) * c.wig); if (v > 0 && q.isles) v = Math.min(v, (q.isles - fbm(x / 13 + 7, y / 13 + S, 321, 4)) * 90); return v - (1 - near(x, y)) * 60; };
  const L = []; for (let i = 0; L.length < q.lakes[0] && i < 200; i++) { const x = (r(i, 51) - .5) * SPAN, y = (r(i, 52) - .5) * SPAN, R = q.lakes[1] + (q.lakes[2] - q.lakes[1]) * r(i, 53) ** 2.4; if (Math.hypot(x, y) < R * 2.1 + 23 || sea(x, y) > -R || L.some(l => Math.hypot(l.x - x, l.y - y) < l.R + R + 4)) continue; L.push({ x, y, R, a: r(i, 54) * 3.1, e: .55 + r(i, 55) * .4 }); }
  const lake = (x, y) => { let v = -9; for (const l of L) { const dx = x - l.x, dy = y - l.y; if (Math.abs(dx) > l.R * 2 || Math.abs(dy) > l.R * 2) continue; const c = Math.cos(l.a), s = Math.sin(l.a), d = Math.hypot(dx * c + dy * s, (dy * c - dx * s) / l.e) / l.R; v = Math.max(v, (1 - d + (fbm(x / (2 + l.R * .5) + S, y / (2 + l.R * .5), 331, 4) - .5) * 1.5) * l.R); } return v; };
  const hill = (x, y) => { let h = (fbm(x / 26 + S, y / 26, 3) - .5) * q.rough * 1.5 + .1 * q.rough; const rid = q.mtn.length || q.mesa ? ridge(x / 17 + S, y / 17, 21) : 0, up = near(x, y); for (const m of M) { let f = clamp((x * m.x + y * m.y - m.at + (fbm(x / 30, y / 30 + S, 5) - .5) * 60) / m.w + .5, 0, 1) * up; f = f * f * (3 - 2 * f); h += f * m.h * (.4 + 1.15 * rid); } if (q.mesa) { const f = clamp((fbm(x / 21 + S, y / 21 + 4, 341, 4) - .6) * 7, 0, 1) * up; h += f * (.38 + .42 * rid); } for (const p of P) { const d = Math.hypot(x - p.x, y - p.y) / p.r; if (d < 3) h = Math.max(h, p.h * Math.exp(-d * d * .9) * (.8 + .4 * rid)); } return h; };
  const P = []; if (q.peaks && M.length) for (let i = 0; i < q.peaks; i++) { const m = M[0], t = (i - (q.peaks - 1) / 2) * 74 + (r(i, 61) - .5) * 30, a = m.at + 2 + r(i, 62) * 14; P.push({ x: m.x * a - m.y * t, y: m.y * a + m.x * t, r: 7 + r(i, 63) * 4, h: 1.25 + r(i, 64) * .35 }); }
  const R = []; for (let i = 0; i < q.rivers; i++) { // from the high ground, or from an edge, across the map to the sea or off the other side
    const m = M[0], a = m ? Math.atan2(m.y, m.x) + (r(i, 71) - .5) * 1.5 : r(i, 71) * TAU, o = [Math.cos(a), Math.sin(a)]; let x = o[0] * (m ? Math.min(140, m.at + 22) : 158), y = o[1] * (m ? Math.min(140, m.at + 22) : 158), c = C[i % Math.max(1, C.length)], g = c ? Math.atan2(c.y, c.x) + (r(i, 72) - .5) * .8 : a + Math.PI + (r(i, 72) - .5) * 1.5, h = Math.atan2(-y, -x), side = 0; const W = [[x, y]];
    for (let k = 0; k < 480; k++) { let to = g + (fbm(k / 15 + i * 9 + S, i, 351, 3) - .5) * 5.2; const d = Math.hypot(x, y); if (d < 30) { const away = Math.atan2(y, x); side ||= Math.sin(h - away) >= 0 ? 1 : -1; to = away + side * (d < 22 ? 1.2 : 1.5); } else if (d > 40) side = 0; let e = (to - h) % TAU; if (e > Math.PI) e -= TAU; if (e < -Math.PI) e += TAU; h += clamp(e, -.17, .17); x += Math.cos(h) * .9; y += Math.sin(h) * .9; W.push([x, y]); const J = k > 25 && R.flat().find(p => Math.hypot(p[0] - x, p[1] - y) < 2); if (J) { W.push(J); break; } if (sea(x, y) > 1.5 || Math.abs(x) > 158 || Math.abs(y) > 158) break; } let top = 0; W.forEach((p, k) => { if (hill(p[0], p[1]) > .62) top = k; }); if (W.length - top > 12) R.push(W.slice(top)); } // they rise at the foot of the last peak
  return { sea, lake, hill, rivers: R };
}
// Paints the land n pixels square, a few rows at a time. season: spring summer autumn winter
export function paintLand(q, n, season, done, now, seed = 11) {
  const P = LAND[q.land], px = SPAN / n, V = survey(q, seed), m = Math.min(n, 380), mk = SPAN / m, W = m + 2, H = new Float32Array(W * W), Z = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = (i - .5) * mk - HALF, y = (j - .5) * mk - HALF; H[j * W + i] = V.hill(x, y); Z[j * W + i] = clamp(Math.max(V.sea(x, y), V.lake(x, y) * 1.6), -20, 40); }
  const at = (F, x, y) => { const u = clamp((x + HALF) / mk + .5, 0, m), v = clamp((y + HALF) / mk + .5, 0, m), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * W + i; return (F[o] * (1 - a) + F[o + 1] * a) * (1 - b) + (F[o + W] * (1 - a) + F[o + W + 1] * a) * b; };
  const C = sheet(n), cg = C.getContext('2d'), I = cg.createImageData(n, n), D = I.data, win = season === 'winter' ? q.clim.snow : 0, aut = season === 'autumn' ? 1 : 0, spr = season === 'spring' ? 1 : 0, S = seed % 991, rock = q.land === 'desert' ? .5 : .72, cap = q.land === 'desert' ? 9 : (q.clim.t < -2 || q.land === 'prairie' ? 1.02 : 1.12) - win * .6 - spr * .14 - aut * .06; let row = 0;
  const step = () => {
    for (const end = now ? n : Math.min(n, row + Math.max(8, 26000 / n | 0)); row < end; row++) for (let i = 0; i < n; i++) {
      const x = (i + .5) * px - HALF, y = (row + .5) * px - HALF, z = at(Z, x, y) + (fbm(x / 1.6, y / 1.6, 57, 3) - .5) * 2.2, h = at(H, x, y), sl = clamp((at(H, x - .7, y - .7) - at(H, x + .7, y + .7)) * -3.2, -.5, .5), nn = fbm(x / 8 + S, y / 8, 11, 4), fine = hs(i, row, 5); let c, li = 1;
      const wet = z > 0 || q.land === 'swamp' && fbm(x / 3 + S, y / 3, 71, 3) > .73;
      if (wet) { const dp = clamp(z / 13 + (nn - .5) * .3, 0, 1); c = mix(q.clim.t > 12 ? [92, 152, 166] : [84, 126, 146], [34, 70, 104], dp); if (z < .7 && z > 0) c = mix(c, [186, 196, 178], .35); if (win > .6 && z < 14 && at(Z, x, y) < 14 && !q.coast.length) c = mix(c, [206, 216, 224], .5 * win); }
      else {
        c = mix(P.a, P.b, nn); const wn = fbm(x / 10 + 40, y / 10 + S, 31, 5), wood = clamp((wn - (.5 + (.5 - q.wood) * .5)) * 10 + (h > .3 ? (h - .3) * 5 : 0), 0, 1), edge = clamp((z + 1.3) / 1.3, 0, 1);
        if (wood < .6 && h < .3) { // fields: long lots that turn a little from district to district
          const dx = Math.floor(x / 17 + S), dy = Math.floor(y / 17), t = (hs(dx, dy, 15) - .5) * .5, u = x * Math.cos(t) + y * Math.sin(t), v = y * Math.cos(t) - x * Math.sin(t), cw = 1.5 + hs(dx, dy, 16) * 1.5, fy = Math.floor(v / cw), fx = Math.floor(u / (cw * 1.7) + hs(fy, dx, 9)), id = hs(fx, fy, 13 + S), farmed = clamp((P.fields + .12 - fbm(x / 15, y / 15 + S, 19, 3)) * 7, 0, 1);
          if (farmed > 0) { let f = P.f[Math.floor(id * 997) % P.f.length]; if (aut) f = mix(f, [178, 150, 92], .5); if (spr) f = mix(f, [128, 146, 84], .35); c = mix(c, f, (.34 + .3 * hs(fx, fy, 14)) * farmed); } }
        if (wood > 0) { let wd = P.wood; if (aut && h < .5) wd = mix(wd, fine > .5 ? [164, 104, 46] : [142, 120, 52], q.clim.t > 10 ? .12 : .42); c = mix(c, mix(wd, [30, 56, 38], fbm(x / 1.1, y / 1.1, 33, 2)), wood * .92); }
        if (edge > 0) c = mix(c, q.clim.t > 12 && q.coast.length ? [214, 200, 158] : [150, 148, 116], edge * .5);
        if (h > rock) { const rk = clamp((h - rock) * 3.6, 0, 1); c = mix(c, q.land === 'desert' ? [156, 104, 76] : mix([124, 120, 112], [98, 96, 94], fbm(x / 1.5, y / 1.5, 35, 2)), rk * .85); } if (h > cap) c = mix(c, [240, 244, 248], clamp((h - cap) * 5, 0, .95));
        if (win) c = mix(c, [232, 238, 244], clamp(win * (1.2 - wood * .75) + (nn - .5) * .6, 0, .93)); if (spr) c = mix(c, [108, 146, 74], .08); li = 1 + sl * 1.2 + (fine - .5) * .06;
      }
      const o = (row * n + i) * 4; D[o] = clamp(c[0] * li, 0, 255); D[o + 1] = clamp(c[1] * li, 0, 255); D[o + 2] = clamp(c[2] * li, 0, 255); D[o + 3] = 255;
    }
    if (row < n) return setTimeout(step, 0);
    cg.putImageData(I, 0, 0); const K = n / SPAN; cg.lineCap = cg.lineJoin = 'round'; for (const [w0, col] of [[.95, q.land === 'desert' ? '#6f8a5a' : win > .6 ? '#8a97a0' : '#55714f'], [.5, win > .6 ? '#c9d4dc' : q.land === 'desert' ? '#7d9a94' : '#4c829f']]) for (const L of V.rivers) { cg.strokeStyle = col; let k = 0; for (; k < L.length - 1; k += 6) { cg.lineWidth = Math.max(.7, w0 * K * (.45 + .75 * k / L.length)); cg.beginPath(); cg.moveTo((L[k][0] + HALF) * K, (L[k][1] + HALF) * K); for (let e = 1; e <= 6 && k + e < L.length; e++) cg.lineTo((L[k + e][0] + HALF) * K, (L[k + e][1] + HALF) * K); cg.stroke(); } } // rivers grow on their way
    done(C);
  }; step();
}

// ---- where everybody is -------------------------------------------------------------------------
const rnd5 = (P, r) => { // round the corners of a polyline
  const out = [P[0]]; for (let i = 1; i < P.length - 1; i++) { const [a, b, c] = [P[i - 1], P[i], P[i + 1]], la = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1, d = Math.min(r, la * .48, lc * .48), p = [b[0] + (a[0] - b[0]) / la * d, b[1] + (a[1] - b[1]) / la * d], q = [b[0] + (c[0] - b[0]) / lc * d, b[1] + (c[1] - b[1]) / lc * d]; for (let t = 0; t <= 1.001; t += .125) out.push([(1 - t) * (1 - t) * p[0] + 2 * t * (1 - t) * b[0] + t * t * q[0], (1 - t) * (1 - t) * p[1] + 2 * t * (1 - t) * b[1] + t * t * q[1]]); }
  out.push(P[P.length - 1]); let s = 0; const S = [0]; for (let i = 1; i < out.length; i++) S.push(s += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1])); return { P: out, S, len: s };
};
const along = (L, s) => { s = clamp(s, 0, L.len); let i = 1; while (i < L.S.length - 1 && L.S[i] < s) i++; const f = (s - L.S[i - 1]) / (L.S[i] - L.S[i - 1] || 1), a = L.P[i - 1], b = L.P[i]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
const PLAN = { [G.TAXI]: '#6d6c66', [G.RUNWAY]: '#3a3d42', [G.STAND]: '#b9b4a6', [G.APRON]: '#aca798', [G.ROAD]: '#57554f', [G.BUILDING]: '#a39d8f' };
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
  constructor(app, cv) { this.app = app; this.cv = cv; this.g = cv.getContext('2d'); this.on = false; this.cam = { x: 0, y: 0, s: 3 }; this.seen = new Map(); this.paths = new Map(); this.own = new Map(); this.sel = 0; this.icons = new Map(); this.key = ''; this.t = 0; this.input(); }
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
    const st = this.game.state, se = st.season && st.season.key || 'summer', key = st.region + se + (st.seed || 11); if (this.key === key) return; this.key = key; const q = this.region; paintLand(q, 260, se, c => { if (this.key === key) this.map = c; }, true, st.seed || 11);
    paintLand(q, 1900, se, c => { if (this.key === key) this.map = c; }, false, st.seed || 11);
  }
  toScreen(p) { const c = this.cam; return [(p[0] - c.x) * c.s + view.W / 2, (p[1] - c.y) * c.s + view.H / 2]; }
  // a flight's place in the sky: { p: [east, south] km, alt: feet, k }
  place(a, o = 0) { // o: a moment before or after now
    const g = this.game, st = g.state, sim = g.x.sim + o, c = CITY[a.from], br = c ? bearing(this.region.home, [c[1], c[2]]) : (a.id * 2.4) % TAU, i = fixOf(br), F = fixAt(i), rank = a.id % 4;
    if (a.phase === 'inbound' || a.phase === 'hold') {
      const T = (sim - a.readyT) * 2; if (T >= 0) { let n = 0; for (const b of st.aircraft) if (b !== a && (b.phase === 'inbound' || b.phase === 'hold') && (b.readyT < a.readyT || b.readyT === a.readyT && b.id < a.id) && fixOf(this.from(b)) === i && sim >= b.readyT) n++; return { p: holding(i, T * (4.6 + a.id % 6 * .2)), alt: 7000 + Math.min(n, 9) * 1000, k: 'hold', i }; }
      const d = -T * 6, dx = Math.sin(br) * 420 - F[0], dy = -Math.cos(br) * 420 - F[1], l = Math.hypot(dx, dy); if (d > 330) return null; return { p: [F[0] + dx / l * d, F[1] + dy / l * d], alt: Math.min(34000, 8000 + d * 130), k: 'in', i };
    }
    const rw = st.objects[a.runway];
    if ((a.phase === 'approach' || a.phase === 'flare') && rw) { const L = this.route(a, rw, i), f = L.at((a.u + o * 2 + FAR) / (FAR + TD)), p = along(L, L.len * f), left = L.len * (1 - f); return { p, alt: Math.max(0, Math.min(8000, left * 190)), k: 'app', i, u: a.u }; }
    if (a.phase === 'goaround') { const h = [Math.cos(a.hd), Math.sin(a.hd)], z = clamp(a.z / 6 + o * .1, 0, 1); return { p: [(a.x - 48) * TILE + h[0] * z * 14, (a.y - 48) * TILE + h[1] * z * 14], alt: 500 + z * 4500, k: 'ga' }; }
    return null;
  }
  fix(i) { const s = this.game.state.seed || 11, C = 'BDFGKLMNPRSTV', O = 'AEIOU', p = (T, k) => T[Math.floor(hs(i, k, s & 65535) * T.length)]; return p(C, 1) + p(O, 2) + p(C, 3) + p(O, 4) + p(C, 5); } // five letters somebody could say on the radio
  from(a) { const c = CITY[a.from]; return c ? bearing(this.region.home, [c[1], c[2]]) : (a.id * 2.4) % TAU; }
  route(a, rw, i) { // its own way down, from wherever it was and whichever way it pointed when it was cleared
    const key = rw.id + ':' + a.act + ':' + rw.len, own = this.own.get(a.id); if (own && own.key === key) return own; const s = this.seen.get(a.id), f0 = clamp((a.u + FAR) / (FAR + TD), 0, 1), from = s && s.h !== null && f0 < .8 ? s : null, L = this.arrival(rw, a.act, i, from), z = from ? f0 : 0, R = { key, P: L.P, S: L.S, len: L.len, at: f => clamp((f - z) / (1 - z), 0, 1) }; this.own.set(a.id, R); return R;
  }
  arrival(rw, act, i, from) {
    const key = rw.id + ':' + act + ':' + i + ':' + rw.len + ':' + rw.x + ',' + rw.y; let L = this.paths.get(key); if (L && !from) return L; if (this.paths.size > 60) this.paths.clear();
    const T = rwKm(rw, act ? rw.len : 0), d = dirOf(rw, act), F = from ? [from.x, from.y] : fixAt(i), n = [-d[1], d[0]], q = (F[0] - T[0]) * d[0] + (F[1] - T[1]) * d[1], c = (F[0] - T[0]) * n[0] + (F[1] - T[1]) * n[1], s = c >= 0 ? 1 : -1, at = (f, r) => [T[0] + d[0] * f + n[0] * r, T[1] + d[1] * f + n[1] * r];
    const P = q < -26 ? [at(-24, c * .22), at(-15, 0), T] : [at(Math.min(q * .4, 8), s * 10), at(-16, s * 10), at(-16, 0), T];
    if (from) { const h = [Math.cos(from.h), Math.sin(from.h)], A = [F[0] + h[0] * 5, F[1] + h[1] * 5], N = P[0], v = [N[0] - A[0], N[1] - A[1]], l = Math.hypot(v[0], v[1]) || 1; P.unshift(A); if ((v[0] * h[0] + v[1] * h[1]) / l < -.35) { const e = h[0] * v[1] - h[1] * v[0] >= 0 ? 1 : -1; P.splice(1, 0, [A[0] - h[1] * e * 9, A[1] + h[0] * e * 9]); } } // straight on, then round
    L = rnd5([F, ...P], from ? 5 : 6.5); if (!from) this.paths.set(key, L); return L;
  }
  departed(e, ago = 0) { // somebody who left a moment ago
    const g = this.game, rw = g.state.objects[e.rw]; if (!rw) return null; const c = CITY[e.to], br = c ? bearing(this.region.home, [c[1], c[2]]) : e.id, d = dirOf(rw, e.act), T = rwKm(rw, rw.len / 2), o = [Math.sin(br), -Math.cos(br)], key = 'd' + e.id; let L = this.paths.get(key); if (!L) { const back = d[0] * o[0] + d[1] * o[1] < -.2, s = d[0] * o[1] - d[1] * o[0] >= 0 ? 1 : -1, P = [T, [T[0] + d[0] * 15, T[1] + d[1] * 15]]; if (back) P.push([T[0] + d[0] * 16 - d[1] * s * 15, T[1] + d[1] * 16 + d[0] * s * 15]); P.push([P[P.length - 1][0] + o[0] * 330, P[P.length - 1][1] + o[1] * 330]); L = rnd5(P, 8); this.paths.set(key, L); }
    const s = Math.max(0, g.x.sim - e.t + ago) * 2 * 6; return s > L.len ? null : { p: along(L, s), alt: Math.min(33000, 800 + s * 240), k: 'dep' };
  }
  sky() { // everything in the air now, eased so that nobody jumps when a clearance comes
    const g = this.game, out = [], live = new Set(), dt = this.dtm; const put = (id, w, a, next) => {
      live.add(id); let s = this.seen.get(id); if (!s) { const v = next(.08) || w, q = next(-.08) || w; s = { x: w.p[0], y: w.p[1], h: Math.hypot(v.p[0] - q.p[0], v.p[1] - q.p[1]) > .01 ? Math.atan2(v.p[1] - q.p[1], v.p[0] - q.p[0]) : null, tr: [] }; this.seen.set(id, s); } const dx = w.p[0] - s.x, dy = w.p[1] - s.y, l = Math.hypot(dx, dy), wrap = v => Math.atan2(Math.sin(v), Math.cos(v)); if (l > 90) { s.x = w.p[0]; s.y = w.p[1]; s.lost = 0; s.h = null; }
      else if (l <= (s.lost ? 9 : 30) * dt + .05) { s.x = w.p[0]; s.y = w.p[1]; s.lost = 0; if (l > .003) { const h = Math.atan2(dy, dx); s.h = s.h === null ? h : s.h + clamp(wrap(h - s.h), -3.4 * dt, 3.4 * dt); } } // on its path
      else if (dt > 0) { s.lost = (s.lost || 0) + dt; const h = Math.atan2(dy, dx); if (s.h === null) s.h = h; const e = wrap(h - s.h), r = (1.7 + s.lost * .35) * dt; s.h += clamp(e, -r, r); const v = Math.min(l, 8.6 * dt * (.5 + .5 * Math.max(0, Math.cos(e)))); s.x += Math.cos(s.h) * v; s.y += Math.sin(s.h) * v; } // cleared to somewhere else: it turns and flies there
      s.alt = s.alt === undefined ? w.alt : s.alt + clamp(w.alt - s.alt, -2600 * dt, 2600 * dt); { const T = s.tr, e = T[T.length - 1]; if (!e || Math.hypot(e[0] - s.x, e[1] - s.y) > 1.1) { if (e && Math.hypot(e[0] - s.x, e[1] - s.y) > 30) T.length = 0; T.push([s.x, s.y]); if (T.length > 26) T.shift(); } } out.push({ id, tr: s.tr, x: s.x, y: s.y, h: s.h === null ? 0 : s.h, alt: s.alt, k: w.k, w, ...a }); };
    for (const a of g.state.aircraft) { const w = this.place(a); if (w) put(a.id, w, { type: a.type, c1: a.c1, c2: a.c2, fl: a.flight, em: a.emerg || a.burn > 0, hold: a.hold, burn: a.burn }, o => this.place(a, o)); }
    for (const e of g.x.deps || []) { const w = this.departed(e); if (w && !live.has(e.id)) put(e.id, w, { type: e.type, c1: e.c1, c2: e.c2, fl: e.fl }, o => this.departed(e, o)); }
    for (const id of this.seen.keys()) if (!live.has(id)) { this.seen.delete(id); this.own.delete(id); } return out;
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
    for (let i = 0; i < D.length; i += 4) { const u = M[i] / 255, v = M[i + 1] / 255, r = 1 - u - v; for (let k = 0; k < 3; k++) D[i + k] *= r + u * p[k] + v * q[k]; } g.putImageData(I, 0, 0);
    const W = b[2], H = b[3], A = (x, y) => D[(y * W + x) * 4 + 3] > 150, tip = d => { for (let y = d > 0 ? 0 : H - 1; y >= 0 && y < H; y += d) { let n = 0, t = 0; for (let x = 0; x < W; x++) if (A(x, y)) { n++; t += x; } if (n > 1) return [(t / n + .5) / W - .5, (y + d * 1.5 + .5) / H - .5]; } return [0, 0]; }; let tx = 0; while (tx < W - 1 && !A(tx, H >> 1)) tx++; c.tips = [tip(1), tip(-1), [(tx + 1.5) / W - .5, 0]]; // left, right, tail: parts of the picture's size from its middle
    c.dark = black(c); this.icons.set(key, c); return c;
  }
  draw(S) {
    const g = this.g, c = this.cam, st = this.game.state, W = view.W, H = view.H, z = c.s, X = x => (x - c.x) * z + W / 2, Y = y => (y - c.y) * z + H / 2, q = this.region, hr = st.time % 1440 / 60, night = clamp(hr < 12 ? (7 - hr) / 1.6 : (hr - 19.6) / 1.6, 0, 1), big = z / this.min(); g.setTransform(this.d, 0, 0, this.d, 0, 0); g.imageSmoothingEnabled = true;
    g.fillStyle = '#6d7c5c'; g.fillRect(0, 0, W, H); if (this.map) g.drawImage(this.map, X(-HALF), Y(-HALF), SPAN * z, SPAN * z);
    if (night > 0) { g.fillStyle = `rgba(14,20,48,${.62 * night})`; g.fillRect(0, 0, W, H); }
    this.clouds(g, X, Y, z, night); this.high(g, X, Y, z, night);
    // where they hold: the pattern only when somebody is in it or the map is close
    for (let i = 0; i < 4; i++) { const F = fixAt(i), x = X(F[0]), y = Y(F[1]), busy = S.some(s => s.k === 'hold' && s.w.i === i); if (!busy) { g.fillStyle = '#ffffff90'; g.beginPath(); g.moveTo(x, y - 3.4); g.lineTo(x + 3.4, y + 2.5); g.lineTo(x - 3.4, y + 2.5); g.closePath(); g.fill(); continue; } { g.setLineDash([5, 5]); g.strokeStyle = '#ffffff7a'; g.lineWidth = 1.4; g.beginPath(); for (let d = 0; d <= HOLDL; d += 1.5) { const p = holding(i, d); d ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])); } g.stroke(); g.setLineDash([]); } g.strokeStyle = '#ffffffd0'; g.fillStyle = '#1d2a3ab0'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 5, y + 3.6); g.lineTo(x - 5, y + 3.6); g.closePath(); g.fill(); g.stroke(); g.font = '700 9px "B612 Mono",monospace'; g.fillStyle = '#fff'; g.strokeStyle = '#1d2a3acc'; g.lineWidth = 3; g.strokeText(this.fix(i), x, y + 12); g.fillText(this.fix(i), x, y + 12); }
    // the way in for whoever is selected
    const me = S.find(s => s.id === (this.follow || this.sel)); if (me && me.k === 'app') { const a = st.aircraft.find(a => a.id === me.id), rw = a && st.objects[a.runway]; if (rw) { const L = this.route(a, rw, me.w.i), f = L.at((a.u + FAR) / (FAR + TD)); g.strokeStyle = '#ffe36bcc'; g.lineWidth = 1.8; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(X(me.x), Y(me.y)); for (let s = f; s <= 1.001; s += .02) { const p = along(L, L.len * s); g.lineTo(X(p[0]), Y(p[1])); } g.stroke(); g.setLineDash([]); } }
    this.field(g, X, Y, z, night); this.planes(g, S, X, Y, night, big); this.legend(g, S, W, H, z);
  }
  high(g, X, Y, z, night) { // airliners passing over on their way somewhere else
    const T = this.game.x.sim * 2, n = Math.floor(T / 34), types = ['b738', 'a321', 'b789', 'b77w', 'bcs3', 'b763', 'e175']; for (let i = n - 2; i <= n; i++) { const an = hs(i, 1, 201) * TAU, off = (hs(i, 2, 201) - .5) * 190, s = (T - i * 34) * 5.6 - 215, u = [Math.sin(an), -Math.cos(an)], x = u[0] * s - u[1] * off, y = u[1] * s + u[0] * off, h = Math.atan2(u[1], u[0]), q = { type: types[Math.floor(hs(i, 3, 201) * 7)], c1: ['#24487a', '#8a2b36', '#2f6b57', '#c9ccd2'][i & 3], c2: '#e8e6df' }, ic = this.icon(q), px = X(x), py = Y(y);
      for (let k = 0; k < 2; k++) { const o = (k - .5) * 3.4, G = g.createLinearGradient(px, py, X(x - u[0] * 46), Y(y - u[1] * 46)); G.addColorStop(0, `rgba(255,255,255,${.62 - night * .3})`); G.addColorStop(1, 'rgba(255,255,255,0)'); g.strokeStyle = G; g.lineWidth = 1.7; g.lineCap = 'round'; g.beginPath(); g.moveTo(px - u[1] * o - u[0] * 11, py + u[0] * o - u[1] * 11); g.lineTo(X(x - u[0] * 46) - u[1] * o, Y(y - u[1] * 46) + u[0] * o); g.stroke(); }
      if (ic) { const w = ic.width / 3 * .55, l = ic.height / 3 * .55; g.save(); g.translate(px, py); g.rotate(h); g.drawImage(ic, -w / 2, -l / 2, w, l); if (night > 0) { g.globalAlpha = night * .3; g.drawImage(ic.dark, -w / 2, -l / 2, w, l); } g.restore(); } }
  }
  field(g, X, Y, z, night) { // the airport as the player built it, a little larger than life
    const Q = this.game, st = Q.state, N = 96; if (!this.plan || this.plan.rev !== st.mapRev || this.plan.of !== st) { const c = sheet(N * 2), k = c.getContext('2d'); k.scale(2, 2); for (let t = 0; t < N * N; t++) { const v = st.ground[t]; if (PLAN[v]) { k.fillStyle = PLAN[v]; k.fillRect(t % N - .04, (t / N | 0) - .04, 1.08, 1.08); } } for (const id in st.objects) { const o = st.objects[id]; if (o.type === 'runway' || o.size) continue; k.fillStyle = /^term|concourse/.test(o.type) ? '#e8e4d8' : '#c9c2b0'; if (o.rot > 3) continue; k.fillRect(o.x + .15, o.y + .15, o.w - .3, o.h - .3); k.fillStyle = '#0003'; k.fillRect(o.x + .15, o.y + o.h - .45, o.w - .3, .3); } c.dark = black(c); this.plan = { rev: st.mapRev, of: st, c }; }
    const w = N * TILE * z, x = X(-N / 2 * TILE), y = Y(-N / 2 * TILE); if (night > 0) { const R = w * .55, gl = g.createRadialGradient(X(0), Y(0), 0, X(0), Y(0), R); gl.addColorStop(0, `rgba(255,206,128,${.42 * night})`); gl.addColorStop(.45, `rgba(255,190,110,${.17 * night})`); gl.addColorStop(1, 'rgba(255,180,100,0)'); g.fillStyle = gl; g.fillRect(X(0) - R, Y(0) - R, R * 2, R * 2); } g.drawImage(this.plan.c, x, y, w, w); if (night > 0) { g.globalAlpha = night * .22; g.drawImage(this.plan.c.dark, x, y, w, w); g.globalAlpha = 1; }
    for (const rw of Q._rws) { const a = rwKm(rw, 0), b = rwKm(rw, rw.len), l = Math.max(2.6, 1.9 * TILE * z); g.lineCap = 'butt'; g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); g.strokeStyle = night > .5 ? '#c9c6ba' : '#f4f1e6'; g.lineWidth = l; g.stroke(); g.strokeStyle = '#33363a'; g.lineWidth = l * .74; g.stroke(); if (night > .3 && rw.lights) { g.strokeStyle = '#ffe9b0'; g.setLineDash([1.4, 4]); g.lineWidth = 1.4; g.stroke(); g.setLineDash([]); } else if (l > 5) { g.strokeStyle = '#ffffffb0'; g.setLineDash([l * .8, l * .7]); g.lineWidth = Math.max(.8, l * .08); g.stroke(); g.setLineDash([]); } }
    let yb = -1e9; for (const id in st.objects) yb = Math.max(yb, st.objects[id].y + st.objects[id].h); g.font = '700 12px "B612",Verdana,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const ty = Y((Math.min(yb, 76) - 48) * TILE) + 11, n = st.name; g.lineJoin = 'round'; g.strokeStyle = '#12213acc'; g.lineWidth = 4; g.strokeText(n, X(0), ty); g.fillStyle = '#ffe36b'; g.fillText(n, X(0), ty);
  }
  clouds(g, X, Y, z, night) {
    const w = this.game.state.weather, n = { clear: 4, cloud: 13, chinook: 8, overcast: 26, rain: 26, snow: 26, storm: 20, fog: 10 }[w.kind] || 6; if (!this.puffs) this.puffs = [0, 1, 2, 3].map(s => { const N = 96, c = sheet(N), k = c.getContext('2d'), I = k.createImageData(N, N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i / N - .5) * 2, v = (j / N - .5) * 2, r = Math.hypot(u, v * 1.35), f = fbm(i / 17 + s * 9, j / 17, 90 + s, 4) + .3 - r * .42 - r * r * r * .75, a = clamp(f * 5, 0, 1), o = (j * N + i) * 4, l = clamp(.8 + (fbm(i / 11, j / 11, 95 + s, 3) - .5) * .7 - v * .1, .6, 1); I.data[o] = I.data[o + 1] = 255 * l; I.data[o + 2] = 255 * Math.min(1, l + .03); I.data[o + 3] = Math.round(a * 5) / 5 * 235; } k.putImageData(I, 0, 0); c.dark = black(c); return c; });
    const a = (w.windDir + 180) * Math.PI / 180, dr = this.game.x.sim * 2 * (.25 + w.windKt * .03), dark = w.kind === 'storm' || w.kind === 'rain', wrap = v => ((v + HALF * 1.2) % (SPAN * 1.2) + SPAN * 1.2) % (SPAN * 1.2) - HALF * 1.2;
    for (let i = 0; i < n; i++) { const x = wrap(hs(i, 1, 61) * SPAN * 1.2 + Math.sin(a) * dr), y = wrap(hs(i, 2, 61) * SPAN * 1.2 - Math.cos(a) * dr), r = (16 + hs(i, 3, 61) * 24) * (n > 18 ? 1.35 : 1), p = this.puffs[i & 3], sx = X(x) - r * z / 2, sy = Y(y) - r * z / 2; if (sx > view.W || sy > view.H || sx + r * z < 0 || sy + r * z < 0) continue; if (night < .6) { g.globalAlpha = .16; g.drawImage(p.dark, sx + r * z * .1, sy + r * z * .13, r * z, r * z); } g.globalAlpha = (dark ? .62 : .72) * (1 - night * .62); g.drawImage(p, sx, sy, r * z, r * z); if (dark || night > 0) { g.globalAlpha *= dark ? .4 : .5 * night; g.drawImage(p.dark, sx, sy, r * z, r * z); } }
    g.globalAlpha = 1; if (w.kind === 'storm' && Math.random() < .02) { g.fillStyle = '#ffffff55'; g.fillRect(0, 0, view.W, view.H); }
  }
  planes(g, S, X, Y, night, big) {
    const tags = [], stacks = {}, sc = clamp(.86 + (big - 1) * .14, .86, 1.25); S.sort((a, b) => a.y - b.y);
    g.lineCap = 'round'; for (const s of S) { const T = s.tr, n = T.length; if (n < 2) continue; const col = s.em ? '255,120,90' : s.k === 'dep' ? '150,214,255' : '255,226,140'; for (let i = 1; i <= n; i++) { const a = T[i - 1], b = i < n ? T[i] : [s.x, s.y]; g.strokeStyle = `rgba(${col},${.62 * i / n})`; g.lineWidth = 1 + 1.3 * i / n; g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); g.stroke(); } } // where they have just been: warm for arrivals, cool for departures
    for (const s of S) { const x = X(s.x), y = Y(s.y); if (x < -60 || y < -60 || x > view.W + 60 || y > view.H + 60) continue; const ic = this.icon(s), ht = s.k === 'app' || s.k === 'dep' || s.k === 'ga' ? .5 + .5 * clamp(s.alt / 7000, 0, 1) : 1, w = ic ? ic.width / 3 * sc * ht : 20, h = ic ? ic.height / 3 * sc * ht : 20, up = clamp(s.alt / 1000, 0, 12);
      if (s.alt > 26000) { g.strokeStyle = '#ffffff88'; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - Math.cos(s.h) * w * .5, y - Math.sin(s.h) * w * .5); g.lineTo(x - Math.cos(s.h) * w * 2.4, y - Math.sin(s.h) * w * 2.4); g.stroke(); }
      if (ic) { g.save(); if (night < .7) { g.globalAlpha = .26; g.translate(x + 2 + up * 1.1, y + 3 + up * 1.5); g.rotate(s.h); g.drawImage(ic.dark, -w / 2, -h / 2, w, h); } g.restore(); g.save(); g.translate(x, y); g.rotate(s.h); g.imageSmoothingEnabled = true; g.drawImage(ic, -w / 2, -h / 2, w, h); if (night > 0) { g.globalAlpha = night * .16; g.drawImage(ic.dark, -w / 2, -h / 2, w, h); } g.restore(); }
      if (s.burn > 0) { g.fillStyle = '#2b2a2caa'; for (let i = 1; i < 7; i++) { g.globalAlpha = .5 - i * .07; g.beginPath(); g.arc(x - Math.cos(s.h) * i * 5, y - Math.sin(s.h) * i * 5, 2 + i * .9, 0, 7); g.fill(); } g.globalAlpha = 1; g.fillStyle = '#ff8a2a'; g.beginPath(); g.arc(x, y, 3 + Math.sin(this.t * 20), 0, 7); g.fill(); }
      if (ic) { const co = Math.cos(s.h), si = Math.sin(s.h), dot = (t, rgb, k) => { const px = t[0] * w, py = t[1] * h, X0 = x + px * co - py * si, Y0 = y + px * si + py * co; g.fillStyle = `rgba(${rgb},${.16 * k})`; for (const q of [3.6, 2.3]) { g.beginPath(); g.arc(X0, Y0, q * ht, 0, 7); g.fill(); } g.fillStyle = `rgba(${rgb},${k})`; g.beginPath(); g.arc(X0, Y0, 1.15 * ht, 0, 7); g.fill(); }; // red left, green right, white tail, on the airframe itself
        if (night > .3) { dot(ic.tips[0], '255,84,66', 1); dot(ic.tips[1], '84,245,130', 1); dot(ic.tips[2], '255,255,255', .8); } if ((this.t * .9 + s.id * .37) % 1 < .07) { dot(ic.tips[0], '255,255,255', 1); dot(ic.tips[1], '255,255,255', 1); } }
      const on = s.id === this.follow || s.id === this.sel; if (on) { g.strokeStyle = '#ffe36b'; g.lineWidth = 1.6; g.setLineDash([5, 4]); g.lineDashOffset = -this.t * 9; g.beginPath(); g.arc(x, y, Math.max(w, h) * .62, 0, 7); g.stroke(); g.setLineDash([]); }
      s.sx = x; s.sy = y; if (s.k === 'hold' && this.app.settings.labels) (stacks[s.w.i] ||= []).push([s, x, y, on]); else if (this.app.settings.labels || on) { let ty = y - Math.max(12, h * .42) - 16; for (let k = 0; k < 4; k++) { const hit = tags.find(t => Math.abs(t[0] - x) < 58 && Math.abs(t[1] - ty) < 25); if (!hit) break; ty = hit[1] - 26; } tags.push([x, ty, s, on]); } }
    for (const k in stacks) { const L = stacks[k].sort((a, b) => b[0].alt - a[0].alt || a[0].id - b[0].id); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let q = 0; q < 60; q += 2) { const p = holding(+k, q), x = X(p[0]), y = Y(p[1]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const ym = (y0 + y1) / 2; const right = x1 + 118 < view.W - 60, tx = right ? x1 + 66 : x0 - 66; L.forEach(([s, x, y, on], i) => { const ty = ym + (i - (L.length - 1) / 2) * 27; g.strokeStyle = on ? '#ffe36b' : '#ffffff70'; g.lineWidth = 1; g.beginPath(); g.moveTo(tx + (right ? -34 : 34), ty); g.lineTo(x, y); g.stroke(); tags.push([tx, ty, s, on]); }); } // a stack's tags stand beside it, highest on top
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
