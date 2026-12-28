// Every taxiway gets a letter as it is built, and signs to go with it.
//   main taxiways  A, B, C ... Z, then AA, BB ...   (no I, O or X, as at a real airport)
//   links and exits   the letter of the taxiway they leave plus a number: A1, E2, J5
//   a short link between two main taxiways   both letters: GF
// A name stays with its tiles: lengthening a taxiway keeps it, and only new pavement takes a new name.
import { N, G } from '../config.js';
import { idx, inMap } from './util.js';
import { D8, AXIS, turn8, rwLat, rwPoint } from './geom.js';
import { graphOf } from './graph.js';

const LET = 'ABCDEFGHJKLMNPQRSTUVWYZ';
export function* letters() { for (const c of LET) yield c; for (const c of LET) yield c + c; for (const a of LET) for (const b of LET) if (a !== b) yield a + a + b; }

// The network as strokes: runs of tiles that carry straight on through junctions and round plain bends.
function strokes(g) {
  const gr = graphOf(g), { plain: links } = gr, taxis = gr.lanes.size ? gr.taxis.filter(t => !gr.lanes.has(t)) : gr.taxis, con = new Map(), out = []; // arms 0..7 lead to a neighbour, 8..15 into a runway
  for (const id in gr.conns) for (const c of gr.conns[id]) { let n = 0; for (let m = links[c.t]; m; m &= m - 1) n++; if (!c.main && n > 1) continue; const l = con.get(c.t) || []; if (!l.some(o => o.d === ((c.dir + 4) & 7))) l.push({ d: (c.dir + 4) & 7, rw: +id, p: c.p }); con.set(c.t, l); }
  const mate = new Map(), arms = t => { const a = []; for (let d = 0; d < 8; d++) if (links[t] >> d & 1) a.push(d); for (const c of con.get(t) || []) a.push(c.d + 8); return a; };
  for (const t of taxis) {
    const a = arms(t), used = new Set(); if (a.length === 2 && turn8(a[0], a[1]) > 0) { mate.set(t * 16 + a[0], a[1]); mate.set(t * 16 + a[1], a[0]); continue; }
    for (const want of [4, 3]) for (const p of a) for (const q of a) if (p < q && !used.has(p) && !used.has(q) && turn8(p, q) === want) { used.add(p); used.add(q); mate.set(t * 16 + p, q); mate.set(t * 16 + q, p); }
  }
  const seen = new Set(), walk = (t, a) => { // leave tile t by arm a
    const s = { tiles: [t], dirs: [], a: null, b: null };
    for (;;) {
      seen.add(t * 16 + a); if (a > 7) { s.b = con.get(t).find(c => c.d === a - 8); break; }
      s.dirs.push(a); t = idx(t % N + D8[a][0], ((t / N) | 0) + D8[a][1]); const back = (a + 4) & 7; seen.add(t * 16 + back); s.tiles.push(t); const m = mate.get(t * 16 + back); if (m === undefined || seen.has(t * 16 + m)) break; a = m;
    } return s;
  };
  for (const t of taxis) for (const a of arms(t)) { const k = t * 16 + a; if (seen.has(k)) continue; const m = mate.get(k); if (a > 7) { seen.add(k); if (m === undefined) continue; const c = con.get(t).find(c => c.d === a - 8), s = walk(t, m); s.a = c; out.push(s); } else if (m === undefined) out.push(walk(t, a)); }
  for (const t of taxis) for (const a of arms(t)) if (!seen.has(t * 16 + a)) out.push(walk(t, a));      // closed loops
  const deg = t => arms(t).length; for (const s of out) { s.ja = !s.a && deg(s.tiles[0]) > 1; s.jb = !s.b && deg(s.tiles[s.tiles.length - 1]) > 1; s.n = s.tiles.length; }
  return out;
}

export function nameTaxiways(g) {
  const S = strokes(g), old = (g.x.twy && g.x.twy.names) || {}, names = {}, st = g.state, taken = new Set(), at = new Map(); g._strokes = S;
  for (const s of S) {
    const rw = !!(s.a || s.b), both = !!(s.a && s.b);
    s.kind = both ? 'main' : rw ? ((s.ja || s.jb) && s.n <= 14 ? 'link' : 'main') : s.ja && s.jb ? (s.n <= 3 ? '' : s.n <= 9 ? 'link' : 'main') : s.ja || s.jb ? (s.n <= 3 ? '' : s.n <= 8 ? 'link' : 'main') : s.n <= 1 ? '' : 'main';
  }
  if (!S.some(s => s.kind === 'main')) { let b = null; for (const s of S) if (s.kind && (!b || s.n > b.n)) b = s; if (b) b.kind = 'main'; }
  const vote = (s, ok) => { const c = {}; let b = null; for (const t of s.tiles) { const n = old[t]; if (n && ok(n)) { c[n] = (c[n] || 0) + 1; if (!b || c[n] > c[b]) b = n; } } return b ? [b, c[b]] : null; };
  const give = (list, ok, fresh) => {
    const v = list.map(s => [s, vote(s, ok(s))]).filter(q => q[1]).sort((a, b) => b[1][1] - a[1][1]); for (const [s, [n]] of v) if (!taken.has(n)) { s.name = n; taken.add(n); }
    for (const s of list) if (!s.name) { s.name = fresh(s); if (s.name) taken.add(s.name); }
  };
  const mains = S.filter(s => s.kind === 'main').sort((a, b) => b.n - a.n || a.tiles[0] - b.tiles[0]), isMain = n => /^([A-Z])\1*$/.test(n) || /^([A-Z])\1[A-Z]$/.test(n) && n.length === 3;
  give(mains, () => isMain, () => { for (const l of letters()) if (!taken.has(l)) return l; return ''; });
  for (const s of mains) for (const t of s.tiles) if (!at.has(t)) at.set(t, s);
  // links take their letter from the taxiway they join, numbered along it
  const L = S.filter(s => s.kind === 'link'); for (const s of L) { const A = s.ja && at.get(s.tiles[0]), B = s.jb && at.get(s.tiles[s.n - 1]); s.pa = A || B || null; s.pb = A && B && A !== B ? B : null; const e = s.pa === A ? s.tiles[0] : s.tiles[s.n - 1]; s.pos = s.pa ? s.pa.tiles.indexOf(e) : 1e6 + s.tiles[0]; }
  for (let k = 0; k < 3; k++) for (const s of L) if (!s.pa) { const o = L.find(q => q !== s && q.pa && (q.tiles.includes(s.tiles[0]) || q.tiles.includes(s.tiles[s.n - 1]))); if (o) { s.pa = o.pa; s.pos = o.pos + .5; } }
  L.sort((a, b) => (a.pa ? a.pa.name : '~') < (b.pa ? b.pa.name : '~') ? -1 : (a.pa ? a.pa.name : '~') > (b.pa ? b.pa.name : '~') ? 1 : a.pos - b.pos);
  const pairOk = s => s.pb && !s.a && !s.b && s.pa.name.length === 1 && s.pb.name.length === 1, ok = s => n => pairOk(s) && (n === s.pa.name + s.pb.name || n === s.pb.name + s.pa.name) || (s.pa ? new RegExp('^' + s.pa.name + '\\d+$').test(n) || !!s.pb && new RegExp('^' + s.pb.name + '\\d+$').test(n) : false);
  give(L, ok, s => { if (pairOk(s)) for (const n of [s.pa.name + s.pb.name, s.pb.name + s.pa.name]) if (!taken.has(n)) return n; const p = s.pa ? s.pa.name : 'T'; for (let i = 1; i < 99; i++) if (!taken.has(p + i)) return p + i; return ''; });
  for (const s of [...L, ...mains]) if (s.name) for (const t of s.tiles) names[t] = names[t] && s.kind === 'link' ? names[t] : s.name;
  g.x.twy = { names }; g._signs = signs(g, S, at); st.twys = undefined; delete st.twys;
}

// ---- where the boards stand --------------------------------------------------------------------
// {x, y, d (heading of the taxiway), seg: [{s text, k 'loc'|'rwy'|'dir', a arrow 0..7 on the screen}]}
function signs(g, S, at) {
  const st = g.state, out = [], gr = graphOf(g), ways = []; for (const id in gr.conns) for (const c of gr.conns[id]) { const rw = st.objects[id], a = [(c.t % N) + .5, ((c.t / N) | 0) + .5]; if (rw) ways.push([...a, ...rwPoint(rw, c.p, c.lat)]); }
  const segD = (w, x, y) => { const dx = w[2] - w[0], dy = w[3] - w[1], q = Math.max(0, Math.min(1, ((x - w[0]) * dx + (y - w[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - w[0] - dx * q, y - w[1] - dy * q); }, free = (x, y) => { const i = Math.floor(x), j = Math.floor(y); if (!inMap(i, j)) return false; const t = idx(i, j), k = st.ground[t]; if (st.scen[t]) return false; if (k === G.GRASS || k === G.FIELD) return ways.every(w => segD(w, x, y) > .6); if (k !== G.RUNWAY) return false;
    const rw = st.objects[st.occ[t]]; return !!rw && Math.abs(rwLat(rw, x, y)) > 1.08 && ways.every(w => segD(w, x, y) > .66); };
  const clear = (x, y, r) => !out.some(o => Math.abs(o.x - x) + Math.abs(o.y - y) < r), tc = t => [(t % N) + .5, ((t / N) | 0) + .5], unit = d => { const l = Math.hypot(...D8[d & 7]); return [D8[d & 7][0] / l, D8[d & 7][1] / l]; };
  // boards stand across the taxiway's direction, clear of the shoulder: half a board further out than its edge
  const wide = seg => seg.reduce((a, q) => a + q.s.length * 6 + 4 + (q.a === undefined ? 0 : 9), 2), reach = (d, seg) => { const px = wide(seg), per = d & 1 ? (d & 3) === 1 ? 67.9 : 1e9 : 48; return px / 2 / per; };
  const stand = (c, d, f, s, seg, gap) => { const u = unit(d), v = unit(d + 2), r = reach(d, seg); for (const k of [.56 + r, .72 + r]) { const p = [c[0] + u[0] * f + v[0] * s * Math.max(k, .7), c[1] + u[1] * f + v[1] * s * Math.max(k, .7)]; const w = wide(seg) / 2 / (d & 1 ? 67.9 : 48), ax = d & 1 ? [Math.SQRT1_2, -Math.SQRT1_2] : v; if ([-w, -w / 2, 0, w / 2, w].every(q => free(p[0] + ax[0] * q, p[1] + ax[1] * q)) && clear(p[0], p[1], gap)) { out.push({ x: p[0], y: p[1], d: d & 7, seg }); return true; } } return false; };
  const beside = (c, d, f, seg, gap, first = 1) => stand(c, d, f, first, seg, gap) || stand(c, d, f, -first, seg, gap);
  // holding points: the taxiway on black, the runway on red
  for (const s of S) if (s.name) for (const [c, t] of [[s.a, s.tiles[0]], [s.b, s.tiles[s.n - 1]]]) {
    if (!c) continue; const rw = st.objects[c.rw]; if (!rw) continue; const u = AXIS[rw.axis].u, l = unit(c.d - 2), low = l[0] * u[0] + l[1] * u[1] < 0, nm = c.p < 5 ? rw.names[0] : c.p > rw.len - 5 ? rw.names[1] : low ? rw.names[0] + '-' + rw.names[1] : rw.names[1] + '-' + rw.names[0];
    beside(tc(t), c.d, .12, [{ s: s.name, k: 'loc' }, { s: nm, k: 'rwy' }], 1.2, -1);
  }
  // junctions: where you are, and which way the other one goes
  for (const s of S) if (s.name) for (const [j, t, d] of [[s.ja, s.tiles[0], s.dirs[0]], [s.jb, s.tiles[s.n - 1], (s.dirs[s.dirs.length - 1] + 4) & 7]]) {
    if (!j || d === undefined) continue; const m = at.get(t), c = tc(t), seg = m && m !== s && m.name ? [{ s: m.name, k: 'loc' }, { s: s.name, k: 'dir', a: (d + 1) & 7 }] : [{ s: s.name, k: 'dir', a: (d + 1) & 7 }], v = unit(d), i = m && m !== s ? m.tiles.indexOf(t) : -1, md = i < 0 ? d + 2 : m.dirs[Math.min(i, m.dirs.length - 1)] ?? d + 2; const side = (v[0] * unit(md + 2)[0] + v[1] * unit(md + 2)[1]) > 0 ? -1 : 1, done = stand(c, md, 0, side, seg, 2.2);
    if (!done && s.n > 2) beside([c[0] + D8[d][0], c[1] + D8[d][1]], d, .25, [{ s: s.name, k: 'loc' }], 2.4);
  }
  // long stretches repeat their own letter
  for (const s of S) if (s.name && s.kind === 'main') { let gap = 5; for (let i = 1; i < s.n - 1; i++) { gap++; const c = tc(s.tiles[i]); if (!clear(c[0], c[1], 4.5)) { gap = 0; continue; } if (gap >= 12 && s.dirs[i] === s.dirs[i - 1] && beside(c, s.dirs[i], 0, [{ s: s.name, k: 'loc' }], 4)) gap = 0; } }
  return out;
}
export const taxiName = (g, t) => (g.x.twy && g.x.twy.names[t]) || '';
