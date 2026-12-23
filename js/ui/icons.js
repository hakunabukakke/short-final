// Pixel icons, drawn on a 24x24 grid by code and packed once into a single sheet.
const S = 24;
const C = {
  k: '#1c1b1a', w: '#fbf9f2', g: '#c6c3ba', m: '#918e85', d: '#5c5a54', a: '#7a7f86', t: '#4b5058',
  y: '#f0b81e', Y: '#ffe07a', o: '#d9701c', r: '#c22f26', R: '#8a1d18', b: '#2f6db3', B: '#1b4273', c: '#8fc6e6', C: '#cdeaf5',
  e: '#3f8a3c', E: '#255c2a', l: '#7dbb4e', n: '#8a5a2c', N: '#5e3b1b', p: '#e8dcc0', q: '#cdbb92',
};
class Px {
  constructor() { this.d = new Array(S * S).fill(null); }
  p(x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < S && y < S) this.d[y * S + x] = c; return this; }
  r(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.p(x + i, y + j, c); return this; }
  l(x0, y0, x1, y1, c) {
    let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx + dy;
    for (;;) { this.p(x0, y0, c); if (x0 === x1 && y0 === y1) break; const f = 2 * e; if (f >= dy) { e += dy; x0 += sx; } if (f <= dx) { e += dx; y0 += sy; } }
    return this;
  }
  poly(pts, c) { // scanline at pixel centres
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let i = false; const px = x + .5, py = y + .5;
      for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
        const [xa, ya] = pts[a], [xb, yb] = pts[b];
        if (ya > py !== yb > py && px < (xb - xa) * (py - ya) / (yb - ya) + xa) i = !i;
      }
      if (i) this.p(x, y, c);
    }
    return this;
  }
  disc(cx, cy, r, c) { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if ((x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 <= r * r) this.p(x, y, c); return this; }
  // Isometric box. (fx,fy) = front bottom corner, a = run to the right, b = run to the left, h = height.
  box(fx, fy, a, b, h, top, left, right) {
    for (let i = 0; i < b; i++) { const x = fx - 1 - i, y = fy - (i >> 1); for (let k = 0; k < h; k++) this.p(x, y - k, left); }
    for (let i = 0; i < a; i++) { const x = fx + i, y = fy - (i >> 1); for (let k = 0; k < h; k++) this.p(x, y - k, right); }
    for (let x = -b; x < a; x++) {
      const f = x < 0 ? (-1 - x) >> 1 : x >> 1;
      const bk = x < a - b ? (b >> 1) + ((x + b) >> 1) : (a >> 1) + ((a - 1 - x) >> 1);
      for (let y = fy - h - f; y >= fy - h - Math.max(f, bk); y--) this.p(fx + x, y, top);
    }
    return this;
  }
  tile(c, side) { return this.box(12, 21, 12, 12, 2, c, side, side); }
  // shear a point on the tile top (u,v in 0..12, u to the right-down, v to the left-down)
  iso(u, v, c) { return this.p(12 + u - v, 8 + ((u + v) >> 1), c); }
  out(c = 'k') {
    const s = this.d.slice(), at = (x, y) => x >= 0 && y >= 0 && x < S && y < S && s[y * S + x];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (!at(x, y) && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) this.p(x, y, c);
    return this;
  }
  // draw something on its own layer, outline it, then lay it over this grid
  lay(fn, c = 'd') { const q = new Px(); fn(q); q.out(c); q.d.forEach((v, i) => { if (v) this.d[i] = v; }); return this; }
  map(x, y, rows, pal) { rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.' && ch !== ' ') this.p(x + i, y + j, pal ? pal[ch] || ch : ch); })); return this; }
}
const topPlane = (p, cx, cy, s, c = 'w', f = 'b') => { // small top-view aeroplane, nose up-right in iso
  if (s === 1) return p.map(cx - 4, cy - 3, ['.....w..', '..w.ww..', '..www...', '..wwwww.', '.ww.....', '.f......'], { w: c, f });
  if (s === 2) return p.map(cx - 6, cy - 5, ['..........ww', '....w....www', '....ww..www.', '.....wwwww..', '.....wwww...', '....wwwwwww.', 'f..www...www', 'fwwww.......', '.fww........', '.f.ff.......'], { w: c, f });
  return p.map(cx - 8, cy - 7, ['.............ww.', '....w.......www.', '....ww.....www..', '.....ww...www...', '.....mwwwwww....', '......wwwww.....', '......wwwwwm....', '.....wwwwwwwww..', 'f...wwww..mwwww.', 'ff.wwww......www', '.fwwww..........', '..www...........', '.f.wff..........', '.....f..........'], { w: c, f, m: 'm' });
};
const snowflake = (p, x, y, c) => p.map(x, y, ['...w...', '.w.w.w.', '..www..', 'wwwwwww', '..www..', '.w.w.w.', '...w...'], { w: c });
const D = {
  // ---- items
  taxi: p => { p.tile('m', 'd'); for (let i = 0; i < 12; i++) { p.iso(i, 5, 'y'); p.iso(i, 6, 'y'); } p.out(); },
  runway: p => {
    p.poly([[0, 17], [17, 3], [24, 6], [7, 21]], 't'); p.poly([[0, 17], [7, 21], [7, 23], [0, 19]], 'd');
    p.l(2, 17, 5, 14, 'w').l(3, 18, 6, 15, 'w').l(5, 19, 8, 16, 'w').l(6, 19, 9, 16, 'w');
    p.l(11, 13, 13, 11, 'w').l(12, 13, 14, 11, 'w').l(16, 9, 18, 7, 'w').l(17, 9, 19, 7, 'w'); p.out();
  },
  apron: p => { p.tile('g', 'm'); for (let i = 0; i < 12; i++) { p.iso(i, 6, 'm'); p.iso(6, i, 'm'); } p.out(); },
  stand_s: p => { p.tile('g', 'm').out(); for (let i = 0; i < 5; i++) p.iso(5, 7 + i, 'y'); p.lay(q => topPlane(q, 13, 13, 1)); },
  stand_m: p => { p.tile('g', 'm').out(); p.lay(q => topPlane(q, 13, 12, 2)); },
  stand_l: p => { p.tile('g', 'm').out(); p.lay(q => topPlane(q, 13, 11, 3)); },
  cargo_m: p => { p.tile('g', 'm').out(); p.lay(q => topPlane(q, 14, 9, 2, 'w', 'o')); p.lay(q => q.box(8, 21, 5, 5, 4, 'q', 'n', 'N'), 'k'); },
  cargo_l: p => { p.tile('g', 'm').out(); p.lay(q => topPlane(q, 14, 9, 3, 'w', 'o')); p.lay(q => q.box(7, 20, 5, 5, 4, 'q', 'n', 'N'), 'k'); p.lay(q => q.box(14, 22, 5, 5, 4, 'q', 'n', 'N'), 'k'); },
  term_s: p => { p.box(12, 21, 10, 10, 6, 'g', 'p', 'q'); win(p, 12, 21, 10, 10, 2, 3); p.box(12, 15, 4, 4, 2, 'r', 'r', 'R'); p.out(); },
  term_m: p => { p.box(9, 22, 14, 8, 6, 'g', 'p', 'q'); win(p, 9, 22, 14, 8, 2, 3); p.box(10, 15, 9, 4, 3, 'b', 'b', 'B'); p.out(); },
  term_l: p => { p.box(9, 23, 14, 8, 7, 'w', 'p', 'q'); win(p, 9, 23, 14, 8, 1, 2); win(p, 9, 23, 14, 8, 4, 2); p.box(10, 15, 10, 5, 3, 'c', 'b', 'B'); p.box(15, 10, 3, 3, 6, 'w', 'g', 'm'); p.out(); },
  concourse: p => { p.box(5, 23, 18, 5, 5, 'g', 'p', 'q'); win(p, 5, 23, 18, 5, 2, 2); for (let i = 0; i < 16; i += 4) p.p(6 + i, 16 - (i >> 1), 'm'); p.out(); },
  tower: p => { p.box(12, 22, 4, 4, 13, 'g', 'w', 'g'); p.box(12, 10, 6, 6, 4, 'm', 'c', 'b'); p.box(12, 6, 6, 6, 1, 'w', 'g', 'm'); p.r(12, 0, 1, 1, 'r'); p.out(); },
  tower_l: p => { p.box(13, 23, 5, 9, 4, 'g', 'p', 'q'); p.box(13, 18, 3, 3, 10, 'g', 'w', 'g'); p.box(13, 9, 7, 7, 3, 'm', 'c', 'b'); p.box(13, 6, 7, 7, 1, 'w', 'g', 'm'); p.r(9, 1, 8, 1, 'r'); p.r(13, 2, 1, 1, 'd'); p.out(); },
  fuel: p => {
    const tank = (x, y) => { p.r(x, y + 1, 10, 9, 'w'); p.r(x + 1, y, 8, 1, 'g'); p.r(x + 1, y + 10, 8, 1, 'g'); p.r(x + 7, y + 1, 3, 9, 'g'); p.r(x + 9, y + 2, 1, 8, 'm'); p.r(x, y + 4, 10, 2, 'r'); p.r(x + 7, y + 4, 3, 2, 'R'); p.r(x + 1, y + 1, 8, 1, 'g'); };
    tank(12, 2); for (let j = 0; j < 12; j++) p.p(11, 7 + j, 'k'); tank(2, 10); p.r(13, 18, 7, 2, 'd'); p.r(18, 14, 2, 4, 'd'); p.out();
  },
  warehouse: p => { p.box(10, 22, 13, 9, 9, 'a', 'g', 'm'); for (let i = 0; i < 3; i++) for (let k = 0; k < 5; k++) for (let j = 0; j < 3; j++) p.p(11 + i * 4 + j, 21 - ((1 + i * 4 + j) >> 1) - k, k === 4 ? 'd' : 'o'); for (let i = 0; i < 9; i += 2) p.p(9 - i, 14 - (i >> 1), 'm'); p.out(); },
  hangar: p => {
    p.poly([[1, 21], [1, 12], [4, 7], [9, 4], [15, 4], [20, 7], [23, 12], [23, 21]], 'a'); p.poly([[3, 21], [3, 13], [6, 9], [10, 7], [14, 7], [18, 9], [21, 13], [21, 21]], 't');
    p.disc(12, 16, 3.6, 'w'); p.r(5, 17, 14, 1, 'g'); p.r(10, 14, 4, 1, 'B'); p.r(11, 9, 2, 4, 'r'); p.r(7, 18, 2, 2, 'm'); p.r(15, 18, 2, 2, 'm'); p.r(1, 21, 22, 1, 'm'); p.out();
  },
  fire: p => { p.r(1, 9, 16, 8, 'r'); p.r(17, 8, 6, 9, 'r'); p.r(18, 9, 4, 4, 'C'); p.r(1, 13, 22, 1, 'w'); p.r(1, 15, 22, 2, 'R'); p.r(2, 7, 13, 1, 'g'); p.l(2, 6, 14, 3, 'g').l(2, 7, 15, 4, 'm'); p.r(18, 6, 3, 2, 'b'); wheel(p, 3, 15); wheel(p, 10, 15); wheel(p, 18, 15); p.out(); },
  snow: p => { p.r(1, 11, 9, 6, 'o'); p.r(10, 8, 7, 9, 'y'); p.r(11, 9, 5, 4, 'C'); p.r(1, 16, 16, 2, 'd'); p.poly([[18, 10], [20, 8], [21, 12], [23, 19], [18, 19]], 'g'); p.l(22, 13, 22, 18, 'm'); wheel(p, 2, 16); wheel(p, 11, 16); snowflake(p, 1, 2, 'B'); p.out(); snowflake(p, 1, 2, 'C'); },
  road: p => { p.tile('t', 'd'); for (let i = 0; i < 12; i++) { p.iso(i, 0, 'g'); p.iso(i, 11, 'g'); if (i % 5 < 3) p.iso(i, 6, 'y'); } p.out(); },
  parking: p => { p.r(3, 1, 12, 12, 'b'); p.r(4, 2, 10, 10, 'b'); p.map(6, 3, ['wwwww.', 'ww..ww', 'ww..ww', 'wwwww.', 'ww....', 'ww....', 'ww....', 'ww....']); p.r(8, 13, 2, 9, 'm'); car(p, 10, 15, 'r'); p.out(); },
  parkade: p => { p.box(12, 23, 11, 11, 13, 'g', 'g', 'm'); for (let k = 0; k < 3; k++) for (let i = 0; i < 9; i++) { p.p(13 + i, 20 - ((i + 1) >> 1) - k * 4, 'k'); p.p(13 + i, 19 - ((i + 1) >> 1) - k * 4, 'd'); p.p(10 - i, 20 - ((i + 1) >> 1) - k * 4, 'k'); p.p(10 - i, 19 - ((i + 1) >> 1) - k * 4, 'd'); } p.r(9, 0, 7, 8, 'b'); p.map(11, 1, ['www', 'w.w', 'www', 'w..', 'w..', 'w..']); p.out(); },
  hotel: p => { p.box(11, 23, 9, 8, 16, 'g', 'p', 'q'); for (let k = 0; k < 4; k++) for (let i = 0; i < 3; i++) { p.p(13 + i * 3, 20 - (1 + i) - k * 4 + 0, i % 2 ^ k % 2 ? 'y' : 'B'); p.p(13 + i * 3, 19 - (1 + i) - k * 4, i % 2 ^ k % 2 ? 'y' : 'B'); if (i < 2) { p.p(9 - i * 3, 20 - i - k * 4, 'B'); p.p(9 - i * 3, 19 - i - k * 4, k === 2 ? 'y' : 'B'); } } p.map(9, 0, ['r.r', 'rrr', 'r.r', 'r.r']); p.out(); },
  station: p => { p.poly([[4, 19], [4, 6], [7, 2], [17, 2], [20, 6], [20, 19]], 'w'); p.r(6, 6, 12, 6, 'B'); p.r(7, 7, 4, 4, 'c'); p.r(13, 7, 4, 4, 'c'); p.r(4, 13, 16, 3, 'r'); p.r(6, 16, 2, 2, 'y'); p.r(16, 16, 2, 2, 'y'); p.r(10, 3, 4, 2, 'y'); p.r(6, 19, 12, 1, 'd'); p.l(5, 20, 2, 23, 'm').l(18, 20, 21, 23, 'm').r(3, 22, 18, 1, 'n'); p.out(); },
  trees: p => { fir(p, 16, 1, 19); fir(p, 8, 4, 22); p.out(); },
  park: p => { p.box(12, 23, 11, 11, 1, 'l', 'e', 'E'); p.r(8, 16, 9, 2, 'g'); p.r(9, 18, 7, 1, 'm'); p.r(9, 15, 7, 1, 'b'); p.r(12, 9, 1, 6, 'C'); p.map(8, 7, ['..CCCCC..', '.C..C..C.', 'C...C...C', 'c.......c', 'c.......c'], C2); p.r(3, 13, 2, 3, 'n'); p.disc(4, 11, 2.6, 'e'); p.out(); p.map(8, 7, ['..CCCCC..', '.C..C..C.', 'C...C...C', 'c.......c', 'c.......c']); },
  guardian: p => { p.r(11, 13, 2, 8, 'm'); p.r(7, 21, 10, 2, 'g'); p.poly([[1, 13], [14, 5], [23, 2], [22, 5], [15, 9], [5, 15]], 'a'); p.poly([[9, 10], [6, 4], [9, 4], [15, 8]], 'g'); p.poly([[10, 12], [17, 15], [19, 14], [16, 8]], 't'); p.poly([[2, 12], [0, 6], [3, 6], [7, 10]], 'r'); p.r(18, 4, 2, 1, 'B'); p.out(); },
  fbo: p => { p.box(12, 22, 11, 10, 5, 'w', 'p', 'q'); win(p, 12, 22, 11, 10, 1, 3); p.box(12, 16, 12, 11, 1, 'B', 'b', 'B'); p.lay(q => topPlane(q, 14, 7, 1, 'w', 'r'), 'k'); p.out(); },
  // ---- seasons and snow
  plough: p => { p.r(9, 4, 9, 6, 'o'); p.r(11, 5, 4, 4, 'C'); p.r(5, 10, 17, 6, 'o'); p.r(17, 6, 5, 4, 'd'); p.r(5, 15, 17, 2, 'd'); p.poly([[0, 8], [3, 7], [5, 12], [6, 20], [0, 20]], 'y'); p.poly([[0, 8], [1, 8], [2, 20], [0, 20]], 'o'); wheel(p, 8, 16); wheel(p, 16, 16); p.out(); p.map(18, 0, ['.w.', 'www', '.w.'], { w: 'w' }); p.r(0, 21, 8, 2, 'w'); p.r(1, 20, 4, 1, 'w'); },
  spring: p => { p.r(11, 13, 2, 10, 'e'); p.poly([[13, 20], [19, 15], [21, 16], [18, 20], [13, 22]], 'l'); p.poly([[11, 21], [5, 17], [3, 18], [6, 22]], 'l'); for (const [x, y] of [[12, 3.6], [16.6, 7], [14.8, 12], [9.2, 12], [7.4, 7]]) p.disc(x, y, 3.1, 'w'); p.disc(12, 8.4, 2.4, 'y'); p.out(); },
  summer: p => { p.disc(12, 12, 6, 'y'); p.disc(10.5, 10.5, 2.4, 'Y'); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, c = Math.cos(a), q = Math.sin(a); p.l(Math.round(11.5 + c * 8.4), Math.round(11.5 + q * 8.4), Math.round(11.5 + c * 10.6), Math.round(11.5 + q * 10.6), 'o'); if (i % 2 === 0) p.l(Math.round(11.5 + c * 8.4 + q), Math.round(11.5 + q * 8.4 + c), Math.round(11.5 + c * 10.6 + q), Math.round(11.5 + q * 10.6 + c), 'o'); } p.out(); },
  autumn: p => { p.poly([[12, 1], [14.5, 6], [18, 4], [17.5, 9], [23, 9.5], [19, 13], [20, 17], [14, 16], [13, 18], [11, 18], [10, 16], [4, 17], [5, 13], [1, 9.5], [6.5, 9], [6, 4], [9.5, 6]], 'o'); p.poly([[12, 1], [14.5, 6], [18, 4], [17.5, 9], [23, 9.5], [19, 13], [20, 17], [14, 16], [12, 17]], 'r'); p.l(11, 7, 11, 22, 'N').l(12, 16, 12, 22, 'N'); p.out(); },
  winter: p => { for (const [a, b, c, d] of [[11, 1, 11, 22], [12, 1, 12, 22], [2, 6, 21, 17], [2, 7, 21, 18], [2, 17, 21, 6], [2, 18, 21, 7]]) p.l(a, b, c, d, 'C'); for (const [x, y] of [[8, 3], [14, 3], [8, 19], [14, 19]]) p.r(x, y, 2, 2, 'C'); for (const [x, y] of [[2, 10], [20, 10], [2, 13], [20, 13], [5, 4], [18, 4], [5, 19], [18, 19]]) p.r(x, y, 1, 1, 'C'); p.disc(12, 12, 3, 'w'); p.out('B'); },
  visitor: p => { p.lay(q => topPlane(q, 12, 12, 3, 'w', 'r'), 'k'); },
  specials: p => { p.poly([[7, 13], [12, 11], [12, 23], [8, 20], [4, 22]], 'B').poly([[17, 13], [12, 11], [12, 23], [16, 20], [20, 22]], 'b'); p.disc(12, 9, 8, 'y'); p.disc(12, 9, 5.8, 'Y'); p.map(8, 6, ['...ww...', '...ww...', 'wwwwwwww', '...ww...', '..wwww..'], { w: 'N' }); p.out(); },
  // ---- tools
  demolish: p => { p.r(3, 9, 12, 6, 'y'); p.r(8, 3, 7, 6, 'y'); p.r(9, 4, 5, 5, 'C'); p.r(4, 6, 1, 3, 'd'); p.r(3, 13, 12, 2, 'o'); p.r(2, 16, 15, 5, 'd'); p.r(1, 17, 17, 3, 'd'); for (let i = 0; i < 4; i++) p.r(3 + i * 4, 18, 2, 1, 'g'); p.poly([[19, 10], [21, 9], [21, 18], [24, 21], [19, 21]], 'm'); p.r(15, 13, 4, 2, 'o'); p.out(); },
  land: p => { p.box(12, 23, 11, 11, 2, 'l', 'e', 'E'); p.r(11, 10, 2, 9, 'N'); p.r(3, 2, 18, 8, 'w'); p.map(5, 4, ['www.', 'w..w', 'w..w', 'www.'], { w: 'r' }); p.r(5, 4, 14, 1, 'r'); p.r(5, 6, 14, 1, 'r'); p.r(5, 8, 9, 1, 'r'); p.r(5, 5, 14, 1, 'w'); p.r(5, 7, 14, 1, 'w'); p.out(); },
  undo: p => { p.poly([[1, 9], [10, 1], [10, 6], [15, 6], [22, 11], [22, 17], [17, 22], [6, 22], [6, 18], [15, 18], [18, 16], [18, 12], [14, 10], [10, 10], [10, 17]], 'b'); p.out(); },
  rotate: p => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const q = Math.hypot(x + .5 - 12, y + .5 - 12), a = Math.atan2(y - 12, x - 12); if (q > 5.6 && q < 9.6 && !(a > -1.1 && a < 0.1)) p.p(x, y, 'b'); } p.poly([[14, 1], [22, 8], [13, 12]], 'b'); p.out(); },
  confirm: p => { p.poly([[2, 13], [5, 10], [9, 14], [19, 3], [22, 6], [9, 20]], 'l'); p.poly([[2, 13], [9, 20], [22, 6], [21, 5], [9, 17], [3, 12]], 'e'); p.out(); },
  cancel: p => { p.poly([[3, 6], [6, 3], [12, 9], [18, 3], [21, 6], [15, 12], [21, 18], [18, 21], [12, 15], [6, 21], [3, 18], [9, 12]], 'r'); p.out(); },
  expand: p => { for (const [x, y, a, b] of [[3, 3, 1, 1], [20, 3, -1, 1], [3, 20, 1, -1], [20, 20, -1, -1]]) for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) { p.r(x + a * i, y + b * k, 1, 1, 'k'); p.r(x + a * k, y + b * i, 1, 1, 'k'); } },
  shrink: p => { for (const [x, y, a, b] of [[8, 8, -1, -1], [15, 8, 1, -1], [8, 15, -1, 1], [15, 15, 1, 1]]) for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) { p.r(x + a * i, y + b * k, 1, 1, 'k'); p.r(x + a * k, y + b * i, 1, 1, 'k'); } },
  close: p => { p.poly([[6, 8], [8, 6], [12, 10], [16, 6], [18, 8], [14, 12], [18, 16], [16, 18], [12, 14], [8, 18], [6, 16], [10, 12]], 'k'); },
  pause: p => { p.r(6, 5, 4, 14, 'k').r(14, 5, 4, 14, 'k'); },
  play1: p => { p.poly([[8, 4], [18, 12], [8, 20]], 'k'); },
  play2: p => { p.poly([[4, 5], [12, 12], [4, 19]], 'k').poly([[12, 5], [20, 12], [12, 19]], 'k'); },
  play4: p => { p.poly([[1, 6], [8, 12], [1, 18]], 'k').poly([[8, 6], [15, 12], [8, 18]], 'k').poly([[15, 6], [22, 12], [15, 18]], 'k'); },
  menu: p => { p.r(2, 3, 20, 18, 'g'); p.r(2, 3, 20, 4, 'B'); p.r(19, 4, 2, 2, 'w'); for (let i = 0; i < 3; i++) { p.r(4, 9 + i * 4, 3, 2, i === 1 ? 'r' : 'b'); p.r(9, 9 + i * 4, 11, 2, 'd'); } p.out(); },
  more: p => { p.r(3, 5, 18, 3, 'k').r(3, 11, 18, 3, 'k').r(3, 17, 18, 3, 'k'); },
  // ---- panels
  flights: p => { p.r(1, 3, 22, 17, 't'); p.r(2, 4, 20, 15, 'k'); for (let j = 0; j < 4; j++) { p.r(3, 5 + j * 4 - (j > 2 ? 0 : 0), 4, 2, 'w'); p.r(8, 5 + j * 4, 8, 2, j === 1 ? 'y' : 'w'); p.r(17, 5 + j * 4, 4, 2, j === 1 ? 'r' : 'y'); } p.r(5, 20, 2, 2, 'm').r(17, 20, 2, 2, 'm'); p.out(); },
  contracts: p => { p.r(3, 1, 14, 21, 'w'); p.r(3, 1, 14, 3, 'b'); for (let i = 0; i < 4; i++) p.r(5, 6 + i * 3, i === 3 ? 6 : 10, 1, 'm'); p.l(6, 19, 8, 17, 'B').l(8, 17, 9, 19, 'B').l(9, 19, 12, 18, 'B'); p.poly([[11, 17], [20, 6], [23, 8], [14, 19]], 'y'); p.p(11, 19, 'k').p(12, 18, 'p').p(11, 18, 'k'); p.p(20, 6, 'r').p(21, 7, 'r').p(22, 7, 'r'); p.out(); },
  airline: p => { p.poly([[3, 21], [9, 21], [21, 21], [21, 2], [15, 2]], 'r'); p.poly([[7, 16], [21, 9], [21, 13], [5, 20]], 'w'); p.r(1, 20, 22, 2, 'g'); p.out(); },
  finance: p => { p.r(2, 2, 20, 20, 'w'); p.r(4, 14, 4, 6, 'b').r(10, 10, 4, 10, 'b').r(16, 6, 4, 14, 'e'); p.l(4, 11, 10, 6, 'r').l(10, 6, 15, 4, 'r'); p.r(3, 20, 18, 1, 'd'); p.out(); },
  goals: p => { p.r(4, 2, 2, 21, 'n'); p.poly([[6, 3], [21, 3], [17, 8], [21, 13], [6, 13]], 'r'); p.poly([[6, 3], [21, 3], [20, 5], [6, 5]], 'o'); p.r(2, 21, 6, 2, 'd'); p.out(); },
  upgrades: p => { gear(p, 9, 14, 7, 'a'); p.disc(9, 14, 2.6, 'k'); p.poly([[17, 1], [23, 8], [20, 8], [20, 14], [15, 14], [15, 8], [12, 8]], 'l'); p.out(); },
  weather: p => { p.disc(16, 8, 5, 'y'); p.r(15, 0, 2, 2, 'y').r(22, 7, 2, 2, 'y').r(20, 2, 2, 2, 'y').r(10, 2, 2, 2, 'y'); const q = new Px(); q.disc(7, 14, 4.2, 'w').disc(12, 12, 5, 'w').disc(17, 15, 3.6, 'w').r(6, 14, 12, 5, 'w').r(6, 17, 12, 2, 'g'); q.out(); q.d.forEach((c, i) => { if (c) p.d[i] = c; }); p.out(); },
  log: p => { p.r(4, 3, 5, 5, 't').r(15, 3, 5, 5, 't'); p.poly([[3, 8], [10, 8], [11, 18], [1, 18]], 't').poly([[14, 8], [21, 8], [23, 18], [13, 18]], 't'); p.r(10, 9, 4, 5, 'd'); p.r(1, 18, 10, 3, 'k').r(13, 18, 10, 3, 'k'); p.r(3, 19, 6, 1, 'c').r(15, 19, 6, 1, 'c'); p.r(5, 9, 1, 7, 'a').r(17, 9, 1, 7, 'a'); p.out(); },
  settings: p => { for (let i = 0; i < 3; i++) { p.r(2, 5 + i * 6, 20, 2, 'd'); } p.r(14, 2, 4, 8, 'b').r(5, 8, 4, 8, 'r').r(11, 14, 4, 8, 'e'); p.out(); },
  news: p => { p.r(2, 3, 18, 18, 'p'); p.r(20, 7, 3, 14, 'q'); p.r(4, 5, 14, 3, 'k'); p.r(4, 10, 6, 5, 'm'); p.r(12, 10, 6, 1, 'd').r(12, 12, 6, 1, 'd').r(12, 14, 6, 1, 'd').r(4, 17, 14, 1, 'd').r(4, 19, 9, 1, 'd'); p.out(); },
  // ---- signs
  warn: p => { p.poly([[12, 1], [23, 21], [1, 21]], 'y'); p.r(11, 8, 2, 7, 'k').r(11, 17, 2, 2, 'k'); p.out(); },
  bad: p => { p.poly([[7, 2], [17, 2], [22, 7], [22, 17], [17, 22], [7, 22], [2, 17], [2, 7]], 'r'); p.r(11, 6, 2, 8, 'w').r(11, 16, 2, 2, 'w'); p.out(); },
  good: p => { p.r(2, 2, 20, 20, 'e'); p.poly([[5, 12], [7, 10], [10, 13], [17, 6], [19, 8], [10, 17]], 'w'); p.out(); },
  info: p => { p.r(2, 2, 20, 20, 'b'); p.r(11, 5, 2, 3, 'w').r(10, 10, 3, 2, 'w').r(11, 10, 2, 8, 'w').r(9, 17, 6, 2, 'w'); p.out(); },
  lock: p => { p.r(7, 3, 10, 2, 'm').r(6, 4, 3, 8, 'm').r(15, 4, 3, 8, 'm'); p.r(4, 11, 16, 11, 'y'); p.r(4, 19, 16, 3, 'o'); p.r(11, 14, 2, 4, 'k'); p.out(); },
  star: p => { p.poly([[12, 1], [15, 9], [23, 9], [17, 14], [19, 22], [12, 17], [5, 22], [7, 14], [1, 9], [9, 9]], 'y'); p.out(); },
  tick: p => { p.poly([[4, 13], [6, 10], [10, 14], [18, 5], [21, 7], [10, 19]], 'e'); },
  cross: p => { p.poly([[5, 7], [7, 5], [12, 10], [17, 5], [19, 7], [14, 12], [19, 17], [17, 19], [12, 14], [7, 19], [5, 17], [10, 12]], 'r'); },
  follow: p => { p.disc(12, 12, 9, 'w'); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const q = Math.hypot(x + .5 - 12, y + .5 - 12); if (q > 7 && q < 9.2) p.p(x, y, 'r'); } p.r(11, 1, 2, 7, 'k').r(11, 16, 2, 7, 'k').r(1, 11, 7, 2, 'k').r(16, 11, 7, 2, 'k'); p.r(11, 11, 2, 2, 'r'); },
  arrival: p => { p.poly([[1, 6], [4, 5], [7, 8], [12, 9], [9, 2], [12, 2], [17, 10], [21, 12], [23, 15], [20, 15], [3, 10]], 'w'); p.r(2, 20, 20, 2, 'k'); p.out(); },
  departure: p => { p.poly([[1, 12], [3, 11], [6, 13], [11, 11], [5, 5], [8, 4], [15, 9], [20, 6], [23, 7], [21, 10], [5, 16]], 'w'); p.r(2, 20, 20, 2, 'k'); p.out(); },
};
const C2 = { C: 'C', c: 'c' };
function win(p, fx, fy, a, b, up, h) {
  for (let i = 1; i < a - 1; i++) if (i % 4 !== 3) for (let k = 0; k < h; k++) p.p(fx + i, fy - (i >> 1) - up - k, 'B');
  for (let i = 1; i < b - 1; i++) if (i % 4 !== 3) for (let k = 0; k < h; k++) p.p(fx - 1 - i, fy - (i >> 1) - up - k, 'b');
}
function wheel(p, x, y) { p.r(x, y + 1, 4, 2, 'k').r(x + 1, y, 2, 4, 'k').r(x + 1, y + 1, 2, 2, 'g'); }
function car(p, x, y, c) { p.r(x, y + 3, 13, 3, c); p.r(x + 3, y, 7, 3, c); p.r(x + 4, y + 1, 2, 2, 'C').r(x + 7, y + 1, 2, 2, 'C'); p.r(x + 2, y + 5, 2, 2, 'k').r(x + 9, y + 5, 2, 2, 'k'); }
function fir(p, x, y0, y1) { for (let y = y0; y < y1 - 2; y++) { const k = (y - y0), w = 1 + ((k % 6) >> 1) + (k / 6 | 0) * 1.4 | 0; p.r(x - w, y, w, 1, 'e'); p.r(x, y, w + 1, 1, 'E'); } p.r(x - 1, y1 - 2, 2, 2, 'N'); }
function gear(p, cx, cy, r, c) { p.disc(cx, cy, r - 1.4, c); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; p.disc(cx + Math.cos(a) * (r - 1), cy + Math.sin(a) * (r - 1), 1.5, c); } }
// Category buttons reuse the clearest item drawing.
const ALIAS = { airfield: 'runway', stands: 'stand_m', terminal: 'term_m', services: 'tower', landside: 'parking', decor: 'trees' };

const names = Object.keys(D), COLS = 10, pos = {};
names.forEach((n, i) => { pos[n] = [i % COLS, Math.floor(i / COLS)]; });
let sheet = null;
export function buildIcons() {
  if (sheet) return sheet;
  const rows = Math.ceil(names.length / COLS);
  sheet = document.createElement('canvas'); sheet.width = COLS * S; sheet.height = rows * S;
  const g = sheet.getContext('2d');
  names.forEach(n => {
    const p = new Px(); D[n](p); const [cx, cy] = pos[n];
    for (let i = 0; i < p.d.length; i++) { const c = p.d[i]; if (c) { g.fillStyle = C[c] || '#f0f'; g.fillRect(cx * S + i % S, cy * S + (i / S | 0), 1, 1); } }
  });
  const st = document.documentElement.style;
  st.setProperty('--icons', 'url(' + sheet.toDataURL() + ')');
  st.setProperty('--icw', COLS * S + 'px'); st.setProperty('--ich', rows * S + 'px');
  return sheet;
}
export const iconNames = names;
export function icon(name, scale = 1) {
  buildIcons();
  const el = document.createElement('span'); el.className = 'ic'; el.setAttribute('aria-hidden', 'true');
  setIcon(el, name); if (scale !== 1) el.style.setProperty('--z', scale);
  return el;
}
export function setIcon(el, name) {
  if (el.__i === name) return; el.__i = name;
  const p = pos[name] || pos[ALIAS[name]] || pos.info;
  el.style.setProperty('--cx', p[0]); el.style.setProperty('--cy', p[1]);
}
