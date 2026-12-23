// Shapes on the grid: the eight headings, runways in four directions, and which tiles a thing stands on.
export const D8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];     // E SE S SW W NW N NE, 45 degrees apart, clockwise on the map
export const ang8 = d => { const a = (d & 7) * Math.PI / 4; return a > Math.PI + 1e-9 ? a - 2 * Math.PI : a; };
export const turn8 = (a, b) => { const d = (b - a) & 7; return d > 4 ? 8 - d : d; };         // 0..4 steps of 45 degrees between two headings
export const dir8 = (dx, dy) => Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) & 7;

// Runway axes: 0 along +x (09/27), 1 along +y (18/36), 2 along +x+y (13/31), 3 along +x-y (04/22).
// p = distance along the runway from its low end in tiles, lat = offset from the centreline.
const q = Math.SQRT1_2;
export const AXIS = [
  { u: [1, 0], v: [0, 1], d: 0, hdg: 90, names: ['09', '27'], alt: ['08', '26'] },
  { u: [0, 1], v: [1, 0], d: 2, hdg: 180, names: ['18', '36'], alt: ['17', '35'] },
  { u: [q, q], v: [-q, q], d: 1, hdg: 135, names: ['13', '31'], alt: ['12', '30'] },
  { u: [q, -q], v: [q, q], d: 7, hdg: 45, names: ['04', '22'], alt: ['03', '21'] },
];
export const rwOrg = rw => rw.axis === 0 ? [rw.x, rw.y + 1.5] : rw.axis === 1 ? [rw.x + 1.5, rw.y] : rw.axis === 2 ? [rw.x + 1, rw.y + 1] : [rw.x + 1, rw.y + rw.h - 1];
export const rwPoint = (rw, p, lat = 0) => { const A = AXIS[rw.axis], o = rwOrg(rw); return [o[0] + A.u[0] * p + A.v[0] * lat, o[1] + A.u[1] * p + A.v[1] * lat]; };
export const rwAlong = (rw, x, y) => { const A = AXIS[rw.axis], o = rwOrg(rw); return (x - o[0]) * A.u[0] + (y - o[1]) * A.u[1]; };
export const rwLat = (rw, x, y) => { const A = AXIS[rw.axis], o = rwOrg(rw); return (x - o[0]) * A.v[0] + (y - o[1]) * A.v[1]; };
export const rwDir = (rw, act = rw.active) => (AXIS[rw.axis].d + (act ? 4 : 0)) & 7;         // heading (0..7) of landing and takeoff
export const rwAng = (rw, act = rw.active) => ang8(rwDir(rw, act));
export const rwHdg = (rw, act = rw.active) => (AXIS[rw.axis].hdg + (act ? 180 : 0)) % 360 || 360;

// Tiles of a diagonal strip of n steps whose bounding box has its corner at x, y. Five tiles across, corner to corner.
export function diagTiles(axis, x, y, n) {
  const out = [], s2 = axis === 2, y0 = s2 ? y + 1 : y + n;
  for (let s = -1; s < n; s++) {
    const a = x + 1 + s, b = s2 ? y0 + s : y0 - s;
    if (s >= 0) out.push([a, b], s2 ? [a + 1, b - 1] : [a + 1, b + 1], s2 ? [a - 1, b + 1] : [a - 1, b - 1]);
    out.push([a + 1, b], s2 ? [a, b + 1] : [a, b - 1]);
  }
  return out;
}
export function tilesOf(o) {
  if (o.type === 'runway' && o.axis > 1) return diagTiles(o.axis, o.x, o.y, o.n);
  const out = []; for (let b = o.y; b < o.y + o.h; b++) for (let a = o.x; a < o.x + o.w; a++) out.push([a, b]); return out;
}
