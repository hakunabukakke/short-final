// Terrain, scenery and the starter airfield.
import { N, BORDER, PARCEL, G } from '../config.js';
import { idx, inMap, clamp } from './util.js';

export const HWY_Y = 74;

function rngOf(seed) {
  let s = seed | 0;
  return () => { let t = (s = (s + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Smooth value noise in 0..1
function noiseOf(r) {
  const P = new Float32Array(4096); for (let i = 0; i < 4096; i++) P[i] = r();
  const at = (x, y) => P[((x * 73 + y * 179) % 4096 + 4096) % 4096];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
}

// blank: free building. All the land is the player's and empty, up to the highway; the town beyond it stays.
export function generateWorld(st, blank) {
  const r = rngOf(st.seed * 7919 + 17), nz = noiseOf(r), nz2 = noiseOf(r);
  const { ground, scen, height, owned } = st;
  if (blank) owned.fill(1, 0, 20); else for (let py = 2; py <= 3; py++) for (let px = 1; px <= 3; px++) owned[py * 5 + px] = 1;
  const isOwned = (x, y) => { const px = Math.floor((x - BORDER) / PARCEL), py = Math.floor((y - BORDER) / PARCEL); return x >= BORDER && y >= BORDER && px < 5 && py < 5 && owned[py * 5 + px]; };

  // Hills rise away from the field, only outside the buildable square on the two far sides.
  for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) {
    const d = Math.max(BORDER - x, BORDER - y, 0);
    const amp = 0.55 + 0.45 * nz((x >= BORDER ? x : 0) * 0.09 + 3, (y >= BORDER ? y : 0) * 0.09 + 11);
    height[y * (N + 1) + x] = d <= 0 ? 0 : clamp(Math.round(amp * d / 2), 0, 4);
  }

  // Ponds: one in a corner parcel, one small one further out. Never on the starting land.
  const pond = (cx, cy, rad) => {
    for (let y = Math.floor(cy - rad * 1.5); y <= cy + rad * 1.5; y++) for (let x = Math.floor(cx - rad * 1.8); x <= cx + rad * 1.8; x++) {
      if (!inMap(x, y) || isOwned(x, y) || x < BORDER || y < BORDER || Math.abs(y - HWY_Y) < 3) continue;
      const a = Math.atan2(y - cy, x - cx), rr = rad * (0.95 + 0.28 * Math.sin(a * 2 + st.seed) + 0.16 * Math.sin(a * 3 + st.seed * 1.7));
      if (Math.hypot((x - cx) / 1.25, y - cy) < rr) ground[idx(x, y)] = G.WATER;
    }
  };
  pond(78 + r() * 3, 30 + r() * 3, 3.6); pond(15 + r() * 3, 83, 2.6);
  if (r() < 0.7) pond(14 + r() * 3, 20 + r() * 6, 2.8);

  // Highway across the whole map.
  for (let x = 0; x < N; x++) ground[idx(x, HWY_Y)] = G.HIGHWAY;

  // A small prairie town beyond the highway, and a hamlet down the road.
  const town = [], street = (x0, y0, x1, y1) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) { const i = idx(x, y); if (ground[i] === G.HIGHWAY) continue; ground[i] = G.ROAD; scen[i] = 0; town.push(i); } };
  const houses = (x0, y0, x1, y1, p) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = idx(x, y); if (!inMap(x, y) || isOwned(x, y) || (ground[i] !== G.GRASS && ground[i] !== G.WATER)) continue; ground[i] = G.GRASS; let near = false; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = inMap(x + a, y + b) ? ground[idx(x + a, y + b)] : 0; if (v === G.ROAD || v === G.HIGHWAY) near = true; } if (r() < (near ? p : p * .3)) scen[i] = 20 + Math.floor(r() * 10); else if (r() < .75) scen[i] = 1 + Math.floor(r() * 12); } };
  const tx = r() < .5 ? 53 : 29, H = HWY_Y; for (const k of [1, 5, 9]) street(tx + k, H + 1, tx + k, H + 7); street(tx + 1, H + 4, tx + 9, H + 4); street(tx, H + 7, tx + 10, H + 7); houses(tx, H + 1, tx + 10, H + 8, .93);
  const hx = tx > 40 ? 11 + Math.floor(r() * 4) : 78 + Math.floor(r() * 4); if (!blank) { street(hx, H - 1, hx, H - 6); street(hx - 2, H - 4, hx + 3, H - 4); houses(hx - 3, H - 7, hx + 4, H - 1, .72); } const sx = tx > 40 ? 82 : 14; street(sx, H + 1, sx, H + 3); houses(sx - 2, H + 1, sx + 2, H + 4, .6);
  st.town = town;

  // Farm fields as neat rectangles on a survey grid.
  const freeRect = (x0, y0, w, h) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (!inMap(x, y) || isOwned(x, y) || ground[idx(x, y)] !== G.GRASS || height[y * (N + 1) + x] || scen[idx(x, y)]) return false; return true; };
  for (let k = 0; k < 130; k++) {
    const w = 4 + Math.floor(r() * 5), h = 4 + Math.floor(r() * 4), x0 = BORDER + 1 + Math.floor(r() * (N - BORDER - w - 2)), y0 = BORDER + 1 + Math.floor(r() * (N - BORDER - h - 2));
    if (x0 % 2 || y0 % 2 || !freeRect(x0 - 1, y0 - 1, w + 2, h + 2)) continue;
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) ground[idx(x, y)] = G.FIELD;
    if (r() < 0.55) { // farmyard at the corner
      const fx = x0 - 1, fy = y0 + Math.floor(r() * h);
      scen[idx(fx, fy)] = 30 + Math.floor(r() * 5);
      if (r() < 0.6 && fy + 1 < N) scen[idx(fx, fy + 1)] = 20 + Math.floor(r() * 10);
    }
  }
  // A few houses strung along the highway, away from the starting land.
  for (let y = HWY_Y - 5; y <= HWY_Y + 6; y++) for (let x = BORDER; x < N; x++) {
    const i = idx(x, y); if (!inMap(x, y) || isOwned(x, y) || ground[i] !== G.GRASS || scen[i]) continue;
    const dy = Math.abs(y - HWY_Y); if (dy >= 1 && dy <= 5 && r() < (dy < 3 ? .05 : .025)) scen[i] = 20 + Math.floor(r() * 10);
  }
  // Trees in clusters, thicker on the hills; a few on the starting land for character.
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = idx(x, y); if (ground[i] !== G.GRASS || scen[i]) continue;
    const hill = x < BORDER || y < BORDER, own = isOwned(x, y), n = nz2(x * 0.16, y * 0.16) * 0.7 + nz(x * 0.45 + 40, y * 0.45) * 0.3;
    let p = hill ? 0.45 : n > 0.62 ? 0.6 : n > 0.55 ? 0.16 : 0.015;
    if (own && blank || blank && y < HWY_Y && !hill) p = .003; else if (own) p = (x < 30 || x > 66 || y < 43) && n > 0.6 ? 0.4 : n > 0.68 && y > 62 ? 0.35 : 0.006;
    if (r() < p) scen[i] = r() < 0.06 ? 40 + Math.floor(r() * 5) : 1 + Math.floor(clamp(nz(x * 0.1, y * 0.1 + 70) * 0.7 + r() * 0.3, 0, 0.999) * 12);
  }
  if (blank) { for (let y = HWY_Y - 2; y < HWY_Y; y++) for (let x = BORDER; x < N; x++) { const i = idx(x, y); if (ground[i] !== G.GRASS || scen[i] >= 20) { ground[i] = G.GRASS; scen[i] = 0; } } owned.fill(1); }
}

// Where a new game begins: a private airfield. One short runway, a private terminal, a fuel tank, two small stands and two hangars.
export const AIRFIELD = {
  steps: put => {
    put.runway(37, 45, 22);
    put.line('taxi', 41, 48, 41, 49); put.line('taxi', 40, 50, 48, 50);
    put.at('stand_s', 42, 51, 1); put.at('stand_s', 43, 51, 1);
    put.at('ph_s', 46, 51, 1);
    put.rect('apron', 41, 51, 41, 52); put.rect('apron', 42, 52, 44, 52); put.rect('apron', 44, 51, 45, 51); put.rect('apron', 47, 51, 48, 51);
    put.at('fbo', 42, 53, 1); put.at('fuel', 38, 51, 0);
    put.line('road', 40, 55, 47, 55); put.line('road', 47, 56, 47, HWY_Y - 1); put.at('parking', 44, 56, 0);
  },
};
// 1928: a strip of dirt in a hay field, a shack by the road, two tie-downs and some drums of gasoline.
export const HAYFIELD = {
  steps: put => {
    put.runway(37, 45, 20);
    put.line('taxi', 41, 48, 41, 49); put.line('taxi', 41, 50, 48, 50); put.line('taxi', 48, 49, 48, 48);
    put.at('stand_s', 42, 51, 1); put.at('stand_s', 44, 51, 1);
    put.rect('apron', 41, 51, 41, 52); put.rect('apron', 43, 51, 43, 51); put.rect('apron', 42, 52, 45, 52); put.rect('apron', 45, 51, 45, 51);
    put.at('shack', 42, 53, 1); put.at('drums', 40, 51, 0);
    put.line('road', 40, 55, 46, 55); put.line('road', 46, 56, 46, HWY_Y - 1);
  },
};
// An airport that already has scheduled flights, laid with the normal build code (free, unrestricted).
export const STARTER = {
  runway: { x: 29, y: 45, len: 34 },
  steps: put => {
    put.runway(29, 45, 34);
    put.line('taxi', 40, 48, 40, 49); put.line('taxi', 40, 50, 49, 50);
    put.at('stand_m', 46, 51, 1); put.at('stand_s', 41, 51, 1); put.at('stand_s', 43, 51, 1);
    put.at('term_s', 46, 54, 1);
    put.line('road', 43, 57, 51, 57); put.line('road', 47, 58, 47, HWY_Y - 1);
    put.at('parking', 48, 58, 0); put.at('tower', 52, 56, 0); put.at('fuel', 38, 52, 0);
    put.rect('apron', 40, 51, 45, 54); put.rect('apron', 45, 55, 45, 56); put.rect('apron', 49, 51, 49, 54);
  },
};
