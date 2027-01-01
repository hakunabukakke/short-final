// Side views and tail fins in an airline's colours.
import { AIRCRAFT } from '../config.js';
import { canvas } from './dom.js';
import { sidesSheet, whenSides } from './icons.js';

// d fuselage depth, gh ground clearance, th tail tip height (m)
const SPEC = {
  dhc2: { d: 1.8, gh: 1, th: 2.8, tail: 'c', wing: 'high', eng: 'nose', win: 3 }, be58: { d: 1.5, gh: .75, th: 3, tail: 'c', wing: 'low', eng: 'prop', ex: .72, win: 3 }, pc24: { d: 2.2, gh: .8, th: 5.4, tail: 't', wing: 'low', eng: 'rear', win: 6, winglet: true }, gl7t: { d: 2.75, gh: 1.05, th: 8.2, tail: 't', wing: 'low', eng: 'rear', win: 14, winglet: true },
  sf34: { d: 2.4, gh: 1, th: 7, tail: 'c', wing: 'low', eng: 'prop', ex: .7, win: 11 }, e145: { d: 2.3, gh: .95, th: 6.8, tail: 't', wing: 'low', eng: 'rear', win: 18 }, e295: { d: 3.35, gh: 1.25, th: 10.9, tail: 'c', wing: 'low', eng: 'jet', ex: [.62], win: 28 }, a319: { d: 4.1, gh: 1.6, th: 11.8, tail: 'c', wing: 'low', eng: 'jet', ex: [.6], win: 18 }, dc93: { d: 3.6, gh: 1.15, th: 8.4, tail: 't', wing: 'low', eng: 'rear', win: 24 },
  b767: { d: 5.4, gh: 1.9, th: 15.8, tail: 'c', wing: 'low', eng: 'jet', ex: [.6], win: 30 }, a346: { d: 5.6, gh: 2.1, th: 17.3, tail: 'c', wing: 'low', eng: 'jet', ex: [.62, .48], win: 40 }, b77f: { d: 6.2, gh: 2.2, th: 18.6, tail: 'c', wing: 'low', eng: 'jet', ex: [.6], win: 0 }, b703: { d: 4.2, gh: 1.8, th: 12.9, tail: 'c', wing: 'low', eng: 'jet', ex: [.62, .5], win: 30 },
  lanc: { d: 2.1, gh: 2, th: 6.2, tail: 'c', wing: 'low', eng: 'prop', ex: .7, win: 0 }, cl41: { d: 3, gh: .7, th: 9, tail: 'c', wing: 'high', eng: 'prop', ex: .7, win: 3 }, sr71: { d: 1.4, gh: 1.8, th: 5.6, tail: 'c', wing: 'low', eng: 'rear', win: 0 },
  c208: { d: 1.9, gh: 1.1, th: 4.5, tail: 'c', wing: 'high', eng: 'nose', win: 6 },
  be20: { d: 1.8, gh: 1.0, th: 4.5, tail: 't', wing: 'low', eng: 'prop', ex: .56, win: 6 },
  b350: { d: 1.8, gh: 1.0, th: 4.4, tail: 't', wing: 'low', eng: 'prop', ex: .56, win: 8, winglet: true },
  c25b: { d: 1.8, gh: .8, th: 4.6, tail: 't', wing: 'low', eng: 'rear', win: 6 },
  dc3: { d: 2.7, gh: 1.6, th: 5.2, tail: 'c', wing: 'low', eng: 'prop', ex: .7, win: 7, drag: true },
  dh8d: { d: 2.9, gh: 1.4, th: 8.3, tail: 't', wing: 'high', eng: 'prop', ex: .56, win: 16 },
  e175: { d: 3.3, gh: 1.7, th: 9.7, tail: 'c', wing: 'low', eng: 'jet', ex: [.56], win: 16 },
  b738: { d: 4, gh: 1.6, th: 12.5, tail: 'c', wing: 'low', eng: 'jet', ex: [.56], win: 20 },
  a321: { d: 4.1, gh: 1.8, th: 11.8, tail: 'c', wing: 'low', eng: 'jet', ex: [.56], win: 24 },
  b763: { d: 5.4, gh: 2.4, th: 15.8, tail: 'c', wing: 'low', eng: 'jet', ex: [.58], win: 0 },
  b789: { d: 6, gh: 2.4, th: 17, tail: 'c', wing: 'low', eng: 'jet', ex: [.58], win: 24 },
  b744: { d: 6.6, gh: 2.6, th: 19.3, tail: 'c', wing: 'low', eng: 'jet', ex: [.6, .46], win: 26, hump: 1.7 },
  b377: { d: 4.9, gh: 1.8, th: 11.7, tail: 'c', wing: 'low', eng: 'prop', ex: .66, win: 13, blunt: true },
  c172: { d: 1.5, gh: .7, th: 2.6, tail: 'c', wing: 'high', eng: 'nose', win: 2, cabin: true },
  pc12: { d: 1.9, gh: .9, th: 4.1, tail: 't', wing: 'low', eng: 'nose', win: 6 },
  pa31: { d: 1.4, gh: .8, th: 3.9, tail: 'c', wing: 'low', eng: 'prop', ex: .5, win: 5 },
  dhc6: { d: 1.8, gh: .9, th: 5.6, tail: 'c', wing: 'high', eng: 'prop', ex: .5, win: 8 },
  c501: { d: 1.7, gh: .7, th: 4.2, tail: 'c', wing: 'low', eng: 'rear', win: 4 },
  glf6: { d: 2.8, gh: 1.3, th: 7.7, tail: 't', wing: 'low', eng: 'rear', win: 8 },
  crj9: { d: 2.8, gh: 1.3, th: 7.4, tail: 't', wing: 'low', eng: 'rear', win: 20 },
  bcs3: { d: 3.7, gh: 1.6, th: 11.4, tail: 'c', wing: 'low', eng: 'jet', ex: [.56], win: 22 },
  b77w: { d: 6.2, gh: 2.5, th: 18.5, tail: 'c', wing: 'low', eng: 'jet', ex: [.57], win: 30, big: 1.25 },
  a388: { d: 8.4, gh: 2.2, th: 24, tail: 'c', wing: 'low', eng: 'jet', ex: [.6, .47], win: 26, decks: 2 },
  l1049: { d: 3.6, gh: 2.2, th: 7.4, tail: 'fins', wing: 'low', eng: 'prop', ex: .66, win: 14, dolphin: true },
  comet: { d: 3.05, gh: 1.6, th: 9, tail: 'c', wing: 'low', eng: 'root', win: 16 },
  sgt: { d: 4.2, gh: 1.5, th: 14.6, tail: 'c', wing: 'low', eng: 'prop', ex: .62, win: 0, guppy: 5.6 },
  a225: { d: 7, gh: 1.6, th: 18, tail: 'fins', wing: 'high', eng: 'pods', ex: [.56, .5, .44], win: 0, big: 1.1 },
  e50p: { d: 1.7, gh: .8, th: 4.35, tail: 't', wing: 'low', eng: 'rear', win: 4 },
  e55p: { d: 1.8, gh: .8, th: 5.1, tail: 't', wing: 'low', eng: 'rear', win: 6, winglet: true },
  fa50: { d: 2.1, gh: .9, th: 7, tail: 'c', wing: 'low', eng: 'rear', win: 7 },
  f900: { d: 2.6, gh: .9, th: 7.6, tail: 'c', wing: 'low', eng: 'rear', win: 12 },
  fa7x: { d: 2.6, gh: .9, th: 7.9, tail: 'c', wing: 'low', eng: 'rear', win: 14, winglet: true },
  b722: { d: 4, gh: 1.5, th: 10.4, tail: 't', wing: 'low', eng: 'rear', win: 22 },
  a20n: { d: 4.1, gh: 1.8, th: 11.8, tail: 'c', wing: 'low', eng: 'jet', ex: [.56], win: 20 },
  b38m: { d: 4, gh: 1.6, th: 12.3, tail: 'c', wing: 'low', eng: 'jet', ex: [.58], win: 20 },
  b752: { d: 4, gh: 2.3, th: 13.6, tail: 'c', wing: 'low', eng: 'jet', ex: [.57], win: 24 },
  dc10: { d: 6, gh: 2.3, th: 17.7, tail: 'c', wing: 'low', eng: 'jet', ex: [.58], win: 24 },
  l101: { d: 6, gh: 2.1, th: 16.9, tail: 'c', wing: 'low', eng: 'jet', ex: [.58], win: 24 },
  md11: { d: 6, gh: 2.3, th: 17.6, tail: 'c', wing: 'low', eng: 'jet', ex: [.6], win: 0 },
  a339: { d: 5.7, gh: 2.2, th: 16.8, tail: 'c', wing: 'low', eng: 'jet', ex: [.58], win: 26 },
  a359: { d: 6, gh: 2.2, th: 17.1, tail: 'c', wing: 'low', eng: 'jet', ex: [.58], win: 27 },
  b748: { d: 6.6, gh: 2.6, th: 19.4, tail: 'c', wing: 'low', eng: 'jet', ex: [.6, .46], win: 28, hump: 1.7 },
  cf18: { d: 1.5, gh: 1.1, th: 4.7, tail: 'c', wing: 'low', eng: 'rear', win: 0 },
  f16: { d: 1.4, gh: 1.2, th: 4.9, tail: 'c', wing: 'low', eng: 'rear', win: 0 },
  f35a: { d: 1.8, gh: 1, th: 4.4, tail: 'c', wing: 'low', eng: 'rear', win: 0 },
  ct14: { d: 1.3, gh: .6, th: 2.8, tail: 't', wing: 'low', eng: 'rear', win: 0 },
  c295: { d: 2.8, gh: .95, th: 8.6, tail: 'c', wing: 'high', eng: 'prop', ex: .56, win: 5 },
  c130: { d: 4.3, gh: .9, th: 11.8, tail: 'c', wing: 'high', eng: 'prop', ex: .6, win: 3 },
  c17: { d: 6.8, gh: 1.5, th: 16.5, tail: 't', wing: 'high', eng: 'jet', ex: [.62, .54], win: 0 },
  rj85: { d: 3.6, gh: .9, th: 8.6, tail: 't', wing: 'high', eng: 'jet', ex: [.6, .52], win: 17 },
  rj1h: { d: 3.6, gh: .9, th: 8.6, tail: 't', wing: 'high', eng: 'jet', ex: [.6, .52], win: 20 },
  sf50: { d: 1.7, gh: .5, th: 3.2, tail: 'c', wing: 'low', eng: 'rear', win: 2 },
  hdjt: { d: 1.7, gh: .8, th: 4.5, tail: 't', wing: 'low', eng: 'rear', win: 4 },
  c750: { d: 1.9, gh: .8, th: 5.8, tail: 't', wing: 'low', eng: 'rear', win: 7 },
  cl35: { d: 2.4, gh: .9, th: 6.1, tail: 't', wing: 'low', eng: 'rear', win: 8, winglet: true },
  lj45: { d: 1.8, gh: .7, th: 4.3, tail: 't', wing: 'low', eng: 'rear', win: 6, winglet: true },
  p180: { d: 1.9, gh: .8, th: 3.9, tail: 't', wing: 'low', eng: 'prop', ex: .7, win: 6 },
  sr22: { d: 1.4, gh: .6, th: 2.7, tail: 'c', wing: 'low', eng: 'nose', win: 2, cabin: true },
  b190: { d: 2, gh: 1, th: 4.7, tail: 't', wing: 'low', eng: 'prop', ex: .56, win: 9 },
  pa28: { d: 1.35, gh: .6, th: 2.2, tail: 'c', wing: 'low', eng: 'nose', win: 3, cabin: true },
  pa46: { d: 1.5, gh: .65, th: 3.4, tail: 'c', wing: 'low', eng: 'nose', win: 3 },
  tbm9: { d: 1.6, gh: .75, th: 4.3, tail: 'c', wing: 'low', eng: 'nose', win: 4, winglet: true },
  cl60: { d: 2.75, gh: .85, th: 6.3, tail: 't', wing: 'low', eng: 'rear', win: 6, winglet: true },
  g280: { d: 2.4, gh: .9, th: 6.4, tail: 't', wing: 'low', eng: 'rear', win: 8, winglet: true },
  glf4: { d: 2.5, gh: 1.1, th: 7.4, tail: 't', wing: 'low', eng: 'rear', win: 6, winglet: true },
  glf5: { d: 2.5, gh: 1.1, th: 7.9, tail: 't', wing: 'low', eng: 'rear', win: 7, winglet: true },
  ga7c: { d: 2.8, gh: 1.1, th: 7.8, tail: 't', wing: 'low', eng: 'rear', win: 10, winglet: true },
  at42: { d: 2.8, gh: 1.1, th: 7.6, tail: 't', wing: 'high', eng: 'prop', ex: .56, win: 11 },
  at7f: { d: 2.8, gh: 1.1, th: 7.6, tail: 't', wing: 'high', eng: 'prop', ex: .56, win: 0 },
  at72: { d: 2.8, gh: 1.1, th: 7.6, tail: 't', wing: 'high', eng: 'prop', ex: .56, win: 15 },
  b732: { d: 4, gh: 1.5, th: 11.3, tail: 'c', wing: 'low', eng: 'jet', ex: [.56], win: 15 },
  md83: { d: 3.4, gh: 1.2, th: 9, tail: 't', wing: 'low', eng: 'rear', win: 24 },
  cv88: { d: 3.6, gh: 1.6, th: 11, tail: 'c', wing: 'low', eng: 'jet', ex: [.62, .5], win: 20 },
  cv99: { d: 3.6, gh: 1.6, th: 11, tail: 'c', wing: 'low', eng: 'jet', ex: [.62, .5], win: 22 },
  cv44: { d: 2.9, gh: 1.4, th: 8.6, tail: 'c', wing: 'low', eng: 'prop', ex: .6, win: 12 },
  cv58: { d: 2.9, gh: 1.4, th: 9.1, tail: 'c', wing: 'low', eng: 'prop', ex: .6, win: 8 },
  l188: { d: 3.5, gh: 1.6, th: 10, tail: 'c', wing: 'low', eng: 'prop', ex: .62, win: 0 },
  dh7f: { d: 2.8, gh: 1.2, th: 8, tail: 't', wing: 'high', eng: 'prop', ex: .6, win: 0 },
  dh8f: { d: 2.9, gh: 1.4, th: 8.3, tail: 't', wing: 'high', eng: 'prop', ex: .56, win: 0 },
  b73f: { d: 4, gh: 1.6, th: 12.5, tail: 'c', wing: 'low', eng: 'jet', ex: [.56], win: 0 },
  b75f: { d: 4, gh: 2.3, th: 13.6, tail: 'c', wing: 'low', eng: 'jet', ex: [.57], win: 0 },
  conc: { d: 3, gh: 4.2, th: 12.2, tail: 'c', wing: 'delta', eng: 'delta', win: 22, needle: true },
};
const rgb = hx => [parseInt(hx.slice(1, 3), 16), parseInt(hx.slice(3, 5), 16), parseInt(hx.slice(5, 7), 16)];
export function shadeHex(hx, k) { return '#' + rgb(hx).map(v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))).toString(16).padStart(2, '0')).join(''); }
export function lum(hx) { const [r, g, b] = rgb(hx); return (r * .299 + g * .587 + b * .114) / 255; }

// A side view with the nose to the right, w x h stage pixels, painted in two livery colours. dark: only the outline, for types nobody has seen.
// The picture comes from the rendered sheet; until that arrives a plain drawing stands in and is swapped later.
const tinted = new Map();
function tint(type, c1, c2) {
  const key = type + c1 + c2; let k = tinted.get(key); if (k) return k; const S = sidesSheet(), R = S && S.map[type]; if (!R) return null;
  const [x, y, w, h] = R.base; k = canvas(w, h); const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(S.img, x, y, w, h, 0, 0, w, h);
  if (R.mask) {
    const im = g.getImageData(0, 0, w, h), d = im.data, m = canvas(w, h), q = m.getContext('2d', { willReadFrequently: true }); q.drawImage(S.img, R.mask[0], R.mask[1], R.mask[2], R.mask[3], 0, 0, w, h);
    const M = q.getImageData(0, 0, w, h).data, A = rgb(c1), B = rgb(c2);
    for (let i = 0; i < d.length; i += 4) { const r = M[i] / 255 * (M[i + 3] / 255), v = M[i + 1] / 255 * (M[i + 3] / 255); if (r + v < .01) continue; const n = Math.min(1, r + v); for (let j = 0; j < 3; j++) d[i + j] = Math.min(255, d[i + j] * (1 - n) + d[i + j] * (A[j] * r + B[j] * v) / 255 / Math.max(1, r + v)); }
    g.putImageData(im, 0, 0);
  }
  if (tinted.size > 60) tinted.clear(); tinted.set(key, k); return k;
}
export function drawPlane(type, w, h, o = {}) {
  const D = 3, k = canvas(w * D, h * D), { c1 = '#23456e', c2 = '#e8c02c', dark } = o; k.style.width = w + 'px'; k.style.height = h + 'px';
  const go = () => {
    const g = k.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, k.width, k.height); g.imageSmoothingQuality = 'high';
    const t = tint(type, c1, c2), p = t || plain(type, w * D, h * D, o), f = t ? Math.min(k.width / 600 * (1 + .35 * (1 - p.width / 600)), k.height / p.height) : 1, // the sheet keeps big ones big; the small ones get a little help
      W = p.width * f, H = p.height * f;
    g.drawImage(p, (k.width - W) / 2, k.height - H - (k.height - H) * .35, W, H);
    if (dark) { g.globalCompositeOperation = 'source-in'; g.fillStyle = '#5b584f'; g.fillRect(0, 0, k.width, k.height); }
  };
  go(); if (!sidesSheet()) whenSides(go); return k;
}
// scaleLen: metres that fill the width; default fits the type itself.
function plain(type, w, h, { c1 = '#23456e', c2 = '#e8c02c', scaleLen, ground = true } = {}) {
  const A = AIRCRAFT[type], s = SPEC[type]; if (!A || !s) return canvas(w, h);
  const k = canvas(w, h), g = k.getContext('2d');
  const L = A.len, m = Math.min((w - 4) / (scaleLen || L), (h - 4) / (s.th + .5));
  const x0 = (w - L * m) / 2, y0 = h - 2;
  const X = v => x0 + v * m, Y = v => y0 - v * m;
  const poly = (pts, c) => { g.fillStyle = c; g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(X(a), Y(b)) : g.moveTo(X(a), Y(b))); g.closePath(); g.fill(); };
  const body = '#f3f0e6', low = '#c4c0b4', dark = '#3a3c42', tyre = '#1c1b1a', glass = '#22354f', c1d = shadeHex(c1, -.3), metal = '#9a9a94';
  const b = s.gh, t = s.gh + s.d, d = s.d;
  if (s.drag) { g.translate(X(L * .3), Y(b)); g.rotate(-.1); g.translate(-X(L * .3), -Y(b)); }
  // far tailplane and fin
  const finB = L * .20, tip = s.th;
  if (s.tail === 'fins') { const u = s.dolphin ? .9 : 0; poly([[L * .0, t - d * .5 + u], [L * .02, tip], [L * .085, tip], [L * .13, t - d * .2 + u], [L * .1, t - d * .75 + u]], c1); poly([[L * .012, tip - (tip - t) * .3], [L * .014, tip - (tip - t) * .62], [L * .115, tip - (tip - t) * .62], [L * .1, tip - (tip - t) * .3]], c2); }
  else if (s.needle) poly([[L * .03, t - d * .3], [L * .06, tip], [L * .13, tip], [L * .3, t - .1]], c1);
  else poly([[L * .015, t - d * .35], [-.0 + L * .0, tip], [L * .075, tip], [finB, t - .05], [finB, b + d * .6]], c1);
  if (s.tail === 'fins') { /* drawn above */ }
  else if (!s.needle) poly([[L * .012, t + (tip - t) * .35], [L * .006, t + (tip - t) * .62], [L * .115, t + (tip - t) * .62], [L * .15, t + (tip - t) * .35]], c2);
  else poly([[L * .04, t + (tip - t) * .4], [L * .05, t + (tip - t) * .65], [L * .15, t + (tip - t) * .65], [L * .2, t + (tip - t) * .4]], c2);
  // gear
  if (ground) {
    const leg = (x, r, off = 0) => { g.fillStyle = dark; g.fillRect(X(x) - Math.max(1, m * .2) / 2, Y(b + .4), Math.max(1, m * .2), (b + .4) * m); g.fillStyle = tyre; g.beginPath(); g.arc(X(x + off), Y(r), Math.max(1.2, r * m), 0, 7); g.fill(); };
    const r = Math.max(.35, d * .13);
    if (s.drag) { leg(L * .68, .6); } else { leg(L * .87, r * .8); leg(L * .46, r); if (L > 50) { leg(L * .5, r); leg(L * .42, r); } }
  }
  // fuselage
  const nose = s.needle ? .24 : s.blunt ? .055 : Math.min(.16, d * 1.35 / L);
  const fus = (c) => {
    g.fillStyle = c; g.beginPath(); g.moveTo(X(L * .005), Y(t - d * .22));
    g.lineTo(X(L * .2), Y(t)); g.lineTo(X(L * (1 - nose)), Y(t));
    if (s.guppy) { g.lineTo(X(L * .3), Y(t)); g.bezierCurveTo(X(L * .42), Y(t + s.guppy), X(L * .5), Y(t + s.guppy), X(L * .6), Y(t + s.guppy)); g.lineTo(X(L * .74), Y(t + s.guppy)); g.quadraticCurveTo(X(L * .86), Y(t + s.guppy), X(L * .885), Y(t)); g.quadraticCurveTo(X(L * .96), Y(t - d * .06), X(L), Y(b + d * .45)); }
    else if (s.dolphin) { g.quadraticCurveTo(X(L * .42), Y(t + d * .1), X(L * .6), Y(t + d * .12)); g.quadraticCurveTo(X(L * .84), Y(t + d * .12), X(L * .92), Y(t - d * .12)); g.quadraticCurveTo(X(L * .97), Y(t - d * .3), X(L), Y(b + d * .3)); }
    else if (s.hump) { g.lineTo(X(L * .66), Y(t)); g.quadraticCurveTo(X(L * .7), Y(t + s.hump), X(L * .76), Y(t + s.hump)); g.lineTo(X(L * .87), Y(t + s.hump)); g.quadraticCurveTo(X(L * .95), Y(t + .6), X(L * .985), Y(b + d * .5)); }
    else g.quadraticCurveTo(X(L * (1 - nose * .35)), Y(t - d * .05), X(L), Y(b + d * (s.needle ? .3 : .42)));
    g.quadraticCurveTo(X(L * (1 - nose * .2)), Y(b), X(L * (1 - nose)), Y(b)); g.lineTo(X(L * .33), Y(b)); g.lineTo(X(L * .015), Y(t - d * .42)); g.closePath(); g.fill();
  };
  fus(body);
  g.save(); g.clip(); g.fillStyle = low; g.fillRect(0, Y(b + d * .3), w, h); g.fillStyle = c1; g.fillRect(0, Y(b + d * .42), w, Math.max(1, d * .16 * m));
  poly([[-1, 0], [-1, tip], [L * .15, tip], [L * .24, 0]], c1); g.restore();
  // windows
  if (s.win) { g.fillStyle = glass; const a = L * .27, e = L * (1 - nose * (s.needle ? 1.05 : 1.15)), px = Math.max(2, Math.round(((e - a) * m) / s.win)); const wy = Math.round(Y(b + d * .76)); for (let x = Math.round(X(a)); x < X(e); x += Math.max(2, px)) g.fillRect(x, wy, 1, Math.max(1, Math.round(d * .13 * m))); }
  if (s.decks) { g.fillStyle = glass; const wy = Math.round(Y(b + d * .54)); for (let x = Math.round(X(L * .24)); x < X(L * .86); x += 3) g.fillRect(x, wy, 1, Math.max(1, Math.round(d * .08 * m))); }
  if (s.hump) { g.fillStyle = glass; for (let x = Math.round(X(L * .76)); x < X(L * .87); x += 2) g.fillRect(x, Math.round(Y(t + s.hump * .45)), 1, 1); }
  { // flight deck
    const cx = s.hump ? L * .9 : L * (1 - nose * (s.needle ? .8 : .74)), cy = s.hump ? t + s.hump * .75 : t - d * .1, cw = s.needle ? L * .02 : Math.min(d * .5, L * .05);
    poly([[cx, cy], [cx + cw * .7, cy], [cx + cw * 1.3, cy - d * .2], [cx, cy - d * .2]], glass);
  }
  // wing, engines, tailplane
  const eng = (x, y, l, r) => { g.fillStyle = c1; g.fillRect(X(x), Y(y + r), l * m, r * 2 * m); g.fillStyle = metal; g.fillRect(X(x + l) - Math.max(1, m * .3), Y(y + r), Math.max(1, m * .3), r * 2 * m); g.fillStyle = dark; g.fillRect(X(x) - m * .3, Y(y + r * .6), Math.max(1, m * .4), r * 1.2 * m); };
  const prop = (x, y, r) => { g.fillStyle = dark; g.fillRect(Math.round(X(x)), Y(y + r), Math.max(1, Math.round(m * .15)), r * 2 * m); g.fillStyle = c2; g.fillRect(X(x), Y(y + .25), Math.max(1.5, m * .5), Math.max(1, .5 * m)); };
  if (s.wing === 'delta') { poly([[L * .1, b + .1], [L * .72, b + d * .28], [L * .5, b + d * .3], [L * .1, b + d * .32]], metal); eng(L * .16, b - .6, L * .17, .75); }
  else if (s.wing === 'high') { poly([[L * .47, t + .1], [L * .49, t + .5], [L * .6, t + .45], [L * .63, t]], metal); if (s.eng === 'pods') for (const e of s.ex) eng(L * e, t - d * .1, L * .055, d * .17);
    else if (s.eng === 'prop') { const r = Math.min(.55, L * .025); eng(L * .44, t - r * .6, L * .2, r); prop(L * .65, t - r * .6, Math.min(2, L * .08)); } else { poly([[L * .5, t], [L * .53, t], [L * .56, b + .2], [L * .54, b + .2]], metal); } }
  else {
    if (s.eng === 'prop') { eng(L * (s.ex - .13), b + d * .22, L * .2, d * .2); prop(L * (s.ex + .075), b + d * .22, Math.min(2, d * .72)); }
    if (s.eng === 'jet') for (const e of s.ex) eng(L * e, b + d * .02, Math.max(3, d * .85) * (s.big || 1), d * .24 * (s.big || 1));
    poly([[L * .38, b + d * .36], [L * .43, b + d * .42], [L * .6, b + d * .22], [L * .55, b + d * .1]], metal);
  }
  if (s.winglet) poly([[L * .405, b + d * .4], [L * .39, b + d * .95], [L * .42, b + d * .95], [L * .445, b + d * .42]], c2);
  if (s.eng === 'rear') eng(L * .2, t - d * .12, Math.min(L * .17, d * 2), d * .2);
  if (s.eng === 'nose') prop(L * .995, b + d * .45, Math.min(1.3, d * .66));
  if (s.tail === 't') poly([[-L * .02, tip - .1], [-L * .02, tip + .3], [L * .1, tip + .3], [L * .11, tip - .1]], c1d);
  else if (!s.needle) poly([[-.0, t - d * .3], [L * .012, t - d * .12], [L * .12, t - d * .22], [L * .13, t - d * .36]], metal);
  return k;
}
// Tail fin swatch for a livery.
export function drawFin(w, h, c1, c2) {
  const k = canvas(w * 3, h * 3), g = k.getContext('2d'); k.style.width = w + 'px'; k.style.height = h + 'px'; g.scale(w * 3, h * 3);
  const P = pts => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
  let q = g.createLinearGradient(0, .74, 0, 1); q.addColorStop(0, '#f5f2ea'); q.addColorStop(1, '#bdb9ad'); g.fillStyle = q; g.beginPath(); g.moveTo(0, .87); g.quadraticCurveTo(.5, .74, 1, .74); g.lineTo(1, 1); g.lineTo(.1, 1); g.quadraticCurveTo(0, .96, 0, .87); g.fill();
  g.beginPath(); g.moveTo(.1, .84); g.lineTo(.5, .1); g.quadraticCurveTo(.55, .03, .63, .03); g.lineTo(.87, .03); g.quadraticCurveTo(.94, .03, .94, .1); g.lineTo(.97, .79); g.quadraticCurveTo(.5, .74, .1, .84); g.closePath(); g.save(); g.clip(); g.fillStyle = c1; g.fillRect(0, 0, 1, 1);
  g.fillStyle = c2; P([[0, .86], [1, .42], [1, .6], [0, 1.04]]); g.fill(); q = g.createLinearGradient(.2, .3, 1, .5); q.addColorStop(0, 'rgba(255,255,255,.28)'); q.addColorStop(.5, 'rgba(255,255,255,0)'); q.addColorStop(1, 'rgba(0,0,0,.22)'); g.fillStyle = q; g.fillRect(0, 0, 1, 1);
  g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(.83, .03, .012, .8); g.restore();
  return k;
}
