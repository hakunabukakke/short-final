// Map gestures and the build tool. Touch: one finger pans (or draws, with a line tool), two fingers pan and zoom.
import { view, pt } from './view.js';
import { ITEMS, N, BORDER, PARCEL, isHangar, showColours } from './config.js';
import { arcPoint, bowR } from './sim/arc.js';
import { ROT_STEPS, D8, gaParts, gaLen, centreOf, cornersOf, frameOf, isDiag, isSlant, tilesOf } from './sim/geom.js';

export class ToolState {
  constructor(app) { this.app = app; this.current = null; this.rot = 0; this.p = null; this.onChange = null; this.mv = 0; }
  get item() { return ITEMS[this.current]; }
  get way() { const it = this.item; return !it || !(it.rots > 1 || it.diag) ? 0 : it.diag && this.rot > 3 ? 4 + (this.rot - 4) % it.rots : this.rot % it.rots; }       // which way round, 0..3 square, 4..7 turned 45 degrees
  // pick a building up: the tool then works like placing one, for a share of the price
  startMove(id) { const o = this.app.game.state.objects[id], it = o && ITEMS[o.type]; if (!it || it.tool !== 'place') return false; this.select(null); this.mv = id; this.rot = o.hd ?? o.rot ?? 0; this.select(o.type, true); { const c = centreOf(o); this.moveTo(Math.floor(c[0]), Math.floor(c[1])); } return true; }
  select(id, keep) {
    if (!keep) this.mv = 0; if (id && !keep && ITEMS[id] && ITEMS[id].tool === 'line') this.rot = 0;
    this.current = id || null; if (this.item && !this.item.diag && !this.item.arc && !this.item.still) this.rot %= 4; this.app.renderer.overlay.shapes = []; this.p = null; this.disarm();  const R = this.app.renderer, O = R.overlay;
    O.tiles = []; O.ghost = null; O.lines = []; O.doomed = null; O.grid = !!id && id !== 'land'; O.land = id === 'land' ? -1 : 0; this.app.ui.setPlacement(null);
    if (id && !keep && this.item && this.item.tool === 'place') { const [x, y] = this.suggest(); this.moveTo(x, y); }
    this.onChange && this.onChange(this.current);
  }
  // start on the nearest spot that works, trying every way round; stands look for a gate, then for a taxiway
  suggest() {
    const g = this.app.game, it = this.item, id = this.current, m = this.app.middle(), cx = Math.floor(m[0]), cy = Math.floor(m[1]), stand = !!it.size, all = it.diag && (g._stands.some(isDiag) || g._graph && g._graph.taxis.some(t => g._graph.links[t] & 170)), rots = it.still ? [this.way] : it.arc ? [0, 1, 2, 3, 4, 5, 6, 7] : it.rots > 1 ? all ? ROT_STEPS[it.rots] : [0, 1, 2, 3].slice(0, it.rots) : [0]; let best = null, bs = 1e9; const t0 = performance.now();
    for (let r = 0; r < 15 && performance.now() - t0 < 60; r++) { if (best && r > bs + 1) break; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const x = cx + dx, y = cy + dy; if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue; for (const q of rots) { const c = g.canPlace(id, x, y, q, x, y); if (!c.ok) { if (!(c.tiles || []).every(t => t.ok) || !c.tiles) continue; } const v = c.preview || {}; let sc = r + (q === this.rot ? 0 : .3) + (stand ? (v.connects ? 0 : 5) + (v.gate || it.kind !== 'pax' || it.size === 'S' ? 0 : 9) : v.connects === false ? 6 : 0) + (c.ok ? 0 : 20); if (sc < bs) { bs = sc; best = [x, y, q]; } } } }
    if (!best) return [cx, cy]; if (it.rots > 1 || it.diag) this.rot = best[2]; return best;
  }
  // build the moment the runway is clear; meanwhile the tower holds new traffic off it
  // it is in use just now: put it in the crews' order book and carry on
  arm() { const p = this.p; if (!p || !this.current) return; const mv = this.mv, r = this.app.act('order', mv ? 'move' : this.current, p.x, p.y, this.way, p.x2, p.y2, mv); if (r.ok) { this.app.ui.toast(r.queued ? r.name + (r.jobs > 1 ? ': in the queue, ' + r.jobs + ' jobs waiting' : ': in the queue') : 'Done', 'good'); if (mv) this.select(null); else { this.p = null; this.refresh(); if (this.item && this.item.tool === 'place') this.select(null); } } return r; }
  disarm() {}
  moveTo(x, y, x2, y2) { this.disarm(); this.p = { x, y, x2: x2 ?? x, y2: y2 ?? y }; this.refresh(); }
  rotate() {
    const it = this.item; if (!it) return; if (it.rots > 1 || it.diag) { if (it.diag) { const S = ROT_STEPS[it.rots]; this.rot = S[(S.indexOf(this.way) + 1) % S.length]; } else this.rot = (this.rot + 1) % (it.arc || it.still ? 8 : 4); this.app.audio.play('click'); this.refresh(); }
  }
  refresh() {
    const { renderer: R, ui } = this.app, game = this.app.game, O = R.overlay, p = this.p; O.tiles = []; O.shapes = []; O.ramps = null; O.ghost = null; O.lines = []; O.doomed = null; if (!p || !this.current) { this.disarm(); ui.setPlacement(null); return; }
    let res; const id = this.current;
    if (id === 'land') { const px = Math.floor((p.x - BORDER) / PARCEL), py = Math.floor((p.y - BORDER) / PARCEL); if (px < 0 || py < 0 || px > 4 || py > 4 || game.state.owned[py * 5 + px]) { this.p = null; O.land = -1; ui.setPlacement(null); return; } O.land = py * 5 + px + 1; const cost = game.parcelPrice(px, py); res = { ok: cost <= game.state.cash, cost, reason: cost > game.state.cash ? 'Not enough cash for this parcel' : null, px, py }; }
    else if (id === 'demolish') { res = game.canDemolish(p.x, p.y, p.x2, p.y2); const a = Math.min(p.x, p.x2), b = Math.max(p.x, p.x2), c = Math.min(p.y, p.y2), d = Math.max(p.y, p.y2); for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) O.tiles.push({ x, y, c: res.ok || res.busy ? [1, .55, .1, .42] : [1, .2, .15, .5] });
      const st = game.state, hit = new Set(); for (const t of res.tiles || []) { const k = st.occ[t.y * N + t.x]; if (k) { hit.add(st.objects[k] && st.objects[k].par || k); if (t.x < a || t.x > b || t.y < c || t.y > d) O.tiles.push({ x: t.x, y: t.y, c: [1, .3, .15, .5] }); } } O.doomed = hit; if (res.cut) for (const t of res.cut.tiles) O.tiles.push({ x: t.x, y: t.y, c: [1, .12, .1, .42] }); // show all of what goes, not only the tiles under the finger
      res = { ...res, cost: (res.cost || 0) - (res.refund || 0), late: res.busy ? new Set((res.tiles || []).filter(t => !t.ok).map(t => { const k = st.occ[t.y * N + t.x], q = st.objects[k]; return q && q.par || k || -1; })) : null, names: [...hit].map(k => { const q = st.objects[k]; return !q ? '' : q.type === 'runway' ? 'Runway ' + q.names.join('/') : q.code ? (isHangar(q) ? 'Hangar ' : 'Stand ') + q.code : ITEMS[q.type].name; }).filter(Boolean) }; if (res.busy) { const nm = k => { const q = st.objects[k]; return q.type === 'runway' ? 'Runway ' + q.names.join('/') : q.code ? (isHangar(q) ? 'Hangar ' : 'Stand ') + q.code : ITEMS[q.type].name; }, now = [...hit].filter(k => !res.late.has(k)).map(nm), then = [...hit].filter(k => res.late.has(k)).map(nm), few = l => l.length > 2 ? l[0] + ' and ' + (l.length - 1) + ' more' : l.join(' and '); if (now.length) res.reason = 'Down right away: ' + few(now) + (then.length ? '. When clear: ' + few(then) : ''), res.split = 1; } }
    else {
      const it = this.item, rot = this.way; res = this.mv ? game.canMove(this.mv, p.x, p.y, rot) : game.canPlace(id, p.x, p.y, rot, p.x2, p.y2); O.tiles = res.busy ? (res.tiles || []).map(t => ({ ...t, c: t.ok ? [1, .62, .1, .42] : undefined })) : res.tiles || []; if (this.mv) { const o = game.state.objects[this.mv]; if (!o) { this.select(null); return; } O.tiles = O.tiles.concat(isSlant(o) ? [] : tilesOf(o).map(([x, y]) => ({ x, y, c: [1, .85, .25, .34] }))); }
      if (it.tool === 'place' && res.x !== undefined) { const fits = res.ok || !!(res.poor || res.same) && (res.tiles || []).every(t => t.ok); /* the colour is about the place, the words about the money */ O.ghost = { type: id, x: res.x, y: res.y, w: res.w, h: res.h, rot: it.still ? 0 : rot, hd: rot, c: it.still ? this.mv ? game.state.objects[this.mv].c : showColours(it.still, game.x.nid + 1) : undefined, ok: fits, da: res.da, db: res.db, dA: res.dA, dB: res.dB, ax: res.ax, ay: res.ay, link: res.preview && res.preview.link }; if (id === 'fbo' || id === 'lounge') O.ramps = { o: O.ghost.type, l: game.rampsFor({ type: id, x: res.x, y: res.y, w: res.w, h: res.h }).map(cornersOf) }; if (isSlant(O.ghost)) { O.tiles = O.tiles.filter(t => t.c || !t.ok); O.shapes = [{ p: cornersOf(O.ghost), ok: fits, c: res.busy ? [1, .62, .1, .42] : null }]; } const S = it.size && res.w, sp = res.preview && res.preview.spur; if (sp) for (const [x, y] of sp.path) if (game.state.ground[y * N + x] !== 1) O.tiles.push({ x, y, ok: true }); if (this.item && this.item.train && O.ghost) { const L = (this.app.game._trains || []).filter(o => o.id !== this.mv), [x, y] = centreOf(O.ghost); let b = null; for (const o of L) { const q = centreOf(o), d = Math.hypot(q[0] - x, q[1] - y); if (!b || d < b.d) b = { q, d }; } if (b && b.d > 3) { const u = (b.q[0] - x) / b.d, v = (b.q[1] - y) / b.d; for (let k = 1.6; k < b.d - 1.6; k += 1.1) { const e = Math.min(k + .6, b.d - 1.5), P = (r, s_) => [x + u * r - v * s_, y + v * r + u * s_]; O.shapes.push({ p: [P(k, .13), P(e, .13), P(e, -.13), P(k, -.13)], ok: true, c: [.25, .6, 1, .9] }); } } } if (res.preview && res.preview.kerb) for (const [x, y] of res.preview.kerb.tiles) O.tiles.push({ x, y, ok: true, c: [.22, .24, .28, .72] }); if (res.preview && res.preview.kerb && res.preview.kerb.ka) { const G_ = O.ghost, r = bowR(G_), n = 12, at = (q, k) => { const a = (G_.hd + q) * Math.PI / 4; return [G_.ax + Math.cos(a) * k, G_.ay + Math.sin(a) * k]; }, p = []; for (let i = 0; i <= n; i++) p.push(at(i / n, r + .3)); for (let i = n; i >= 0; i--) p.push(at(i / n, r - .3)); O.shapes.push({ p, ok: true, c: [.22, .24, .28, .72] }); } O.lines = S ? this.arrow(O.ghost).concat(sp ? this.path(sp.path, true) : []) : it.rots === 4 || it.arc && it.terminal ? this.kerb(O.ghost) : []; } else O.lines = (id === 'taxi' || id === 'taxi_g') && res.preview && res.preview.path ? this.path(res.preview.path, res.ok) : [];
    }
    const wait = !res.ok && !!res.busy;
    this.res = res; ui.setPlacement({ item: id, moving: this.mv || 0, res, wait, touch: this.app.touch, canRotate: !!(this.item && (this.item.rots > 1 || this.item.diag)), canConfirm: res.ok });
  }
  path(p, ok) { const c = ok ? [1, .9, .2, .95] : [1, .5, .3, .9], out = []; for (let i = 1; i < p.length; i++) out.push([p[i - 1][0] + .5, p[i - 1][1] + .5, p[i][0] + .5, p[i][1] + .5, c]); return out; }
  arrow(r) { const c = [1, .9, .2, .95], F = frameOf(r), at = (f, k) => [F.cx + F.ux * f - F.uy * k, F.cy + F.uy * f + F.ux * k], a = at(-F.n / 2 - .9, 0), b = at(F.n * .32, 0), l = at(F.n * .32 - .35, .35), m = at(F.n * .32 - .35, -.35); return [[...a, ...b, c], [...b, ...l, c], [...b, ...m, c]]; }
  kerb(r) {
    if (this.item && this.item.arc) { const y = [1, .9, .2, .95], P = []; for (let i = 0; i <= 8; i++) P.push(arcPoint(r, i / 8, -.03)); return P.slice(1).map((p, i) => [...P[i], ...p, y]); } if (this.item && this.item.pads && !(r.rot > 3)) { const a = r.x - .12, b = r.y - .12, c = r.x + r.w + .12, d = r.y + r.h + .12, k = (r.rot || 0) & 3, y = [1, .9, .2, .95]; return [k === 0 ? [a, d, c, d, y] : k === 1 ? [a, b, a, d, y] : k === 2 ? [a, b, c, b, y] : [c, b, c, d, y]]; } /* a heliport: the open side, where they fly in */ if (r.type === 'school') { const P = gaParts(r), D = D8[P.d], V = D8[P.v], y = [1, .9, .2, .95], b = [.35, .7, 1, .95], p = (q, s, k) => [q[0] + .5 + D[0] * k + V[0] * s, q[1] + .5 + D[1] * k + V[1] * s], A = P.at(0, 0), B = P.at(gaLen(r) - 1, 0); return [[...p(A, -.5, 3.62), ...p(B, .5, 3.62), y], [...p(A, -.5, -.62), ...p(B, .5, -.62), b]]; } /* a flight school: yellow is the road along its buildings, blue the taxiway */ if (this.item && this.item === ITEMS.garamp) { const P = gaParts(r), [a, b] = P.at(0, 0), [c, d] = P.at(gaLen(r) - 1, 0), D = D8[P.d], V = D8[P.v], y = [1, .9, .2, .95], p = (q, e, s) => [q + .5 - D[0] * .62 + V[0] * s, e + .5 - D[1] * .62 + V[1] * s]; return [[...p(a, b, -.5), ...p(c, d, .5), y]]; } /* a GA ramp: the side that goes against the taxiway */ const F = frameOf(r), f = F.n / 2 + .12, w = F.w / 2; return [[F.cx + F.ux * f - F.uy * w, F.cy + F.uy * f + F.ux * w, F.cx + F.ux * f + F.uy * w, F.cy + F.uy * f - F.ux * w, [1, .9, .2, .95]]]; }
  confirm() {
    const p = this.p, app = this.app; if (!p || !this.current || !this.res) return; const id = this.current; let r;
    if (id === 'land') r = app.act('buyParcel', this.res.px, this.res.py); else if (id === 'demolish') r = app.act('demolish', p.x, p.y, p.x2, p.y2); else { const rot = this.way; r = this.mv ? app.act('move', this.mv, p.x, p.y, rot) : app.act('place', id, p.x, p.y, rot, p.x2, p.y2); }
    if (r && r.ok) {
      const R = app.renderer, q = this.res; if (id === 'demolish') R.debris(Math.min(p.x, p.x2), Math.min(p.y, p.y2), Math.abs(p.x2 - p.x) + 1, Math.abs(p.y2 - p.y) + 1); else if (q.w) R.debris(q.x, q.y, q.w, q.h);
      if (this.mv) this.select(null); else if (this.item && this.item.tool === 'place' && !app.touch) this.refresh(); else { this.p = null; R.overlay.doomed = null; R.overlay.tiles = []; R.overlay.ghost = null; R.overlay.shapes = []; R.overlay.lines = []; app.ui.setPlacement(null); if (this.item && this.item.tool === 'place') this.select(null); }
    } else this.refresh();
    return r;
  }
  cancel() { this.disarm(); if (this.p && this.current && this.item?.tool !== 'place' && this.app.touch) { this.p = null; this.refresh(); this.app.renderer.overlay.lines = []; } else { this.app.renderer.overlay.lines = []; this.select(null); } }
  undo() { return this.app.act('undo'); }
}

export function bindInput(app, cv) {
  const R = app.renderer, tool = app.tool, pts = new Map(); let mode = null, last = null, start = null, moved = 0, pinch = 0, vel = [0, 0], tPrev = 0, drag = null;
  const tile = e => { const [x, y] = R.toWorld(...pt(e)); return [Math.max(0, Math.min(N - 1, Math.floor(x))), Math.max(0, Math.min(N - 1, Math.floor(y)))]; };
  const isLine = () => tool.current && (tool.current === 'demolish' || (tool.item && tool.item.tool !== 'place'));
  const mid = () => { const a = [...pts.values()]; return [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1])]; };
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => {
    app.audio.unlock(); app.touch = e.pointerType !== 'mouse'; try { cv.setPointerCapture(e.pointerId); } catch (_) {} pts.set(e.pointerId, pt(e)); vel = [0, 0]; if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (pts.size === 2) { if (mode === 'paint') { tool.p = null; tool.refresh(); } mode = 'pinch'; const m = mid(); last = m; pinch = m[2]; return; } if (pts.size > 2) return;
    start = pt(e); last = start; moved = 0; tPrev = performance.now();
    if (e.button === 1 || e.button === 2) { mode = 'pan'; return; }
    if (isLine()) { mode = 'paint'; const [x, y] = tile(e); drag = [x, y]; if (!app.touch) tool.moveTo(x, y); }
    else if (tool.current && tool.item && tool.item.tool === 'place' && app.touch && tool.p) { const [x, y] = tile(e), r = tool.res || {}; mode = r.w && x >= r.x - 1 && y >= r.y - 1 && x <= r.x + r.w && y <= r.y + r.h ? 'ghost' : 'pan'; drag = [x - tool.p.x, y - tool.p.y]; }
    else mode = 'pan';
  });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) { if (e.pointerType === 'mouse' && tool.current && tool.current !== 'land' && !isLine()) { const [x, y] = tile(e); if (!tool.p || tool.p.x !== x || tool.p.y !== y) tool.moveTo(x, y); } else if (e.pointerType === 'mouse' && isLine() && !mode && !tool.p) { const [x, y] = tile(e); R.overlay.tiles = [{ x, y, c: [1, 1, .6, .35] }]; } return; }
    pts.set(e.pointerId, pt(e));
    if (mode === 'pinch' && pts.size >= 2) { const m = mid(); R.cam.x -= (m[0] - last[0]) * R.view.dpr / R.cam.s; R.cam.y -= (m[1] - last[1]) * R.view.dpr / R.cam.s; if (pinch > 10) { const f = m[2] / pinch, at = R.cam.s <= R.minS * 1.001; R.zoomAt(m[0], m[1], f); app.outer = at && f < 1 ? (app.outer || 1) * f : f > 1 ? 1 : app.outer || 1; if (app.outer < .7 && !tool.current) { app.outer = 1; app.area.open(); pts.clear(); mode = null; return; } } pinch = m[2]; last = m; app.unfollow(); return; }
    const [ex, ey] = pt(e), dx = ex - last[0], dy = ey - last[1]; moved = Math.max(moved, Math.hypot(ex - start[0], ey - start[1]));
    if (mode === 'pan') { if (moved > 6) { const now = performance.now(), dt = Math.max(1, now - tPrev); tPrev = now; R.cam.x -= dx * R.view.dpr / R.cam.s; R.cam.y -= dy * R.view.dpr / R.cam.s; vel = [vel[0] * .5 + dx / dt * .5, vel[1] * .5 + dy / dt * .5]; R.bound(); app.unfollow(); last = pt(e); } }
    else if (mode === 'paint') { const [x, y] = tile(e); if (!tool.p || tool.p.x2 !== x || tool.p.y2 !== y || tool.p.x !== drag[0] || tool.p.y !== drag[1]) tool.moveTo(drag[0], drag[1], x, y); }
    else if (mode === 'ghost') { const [x, y] = tile(e); const nx = x - drag[0], ny = y - drag[1]; if (tool.p && (nx !== tool.p.x || ny !== tool.p.y)) tool.moveTo(nx, ny); }
  });
  // on a desk the job is done on release, except pulling down buildings, which asks first: it cannot be undone
  const up = e => {
    if (!pts.has(e.pointerId)) return; pts.delete(e.pointerId);
    if (mode === 'pinch') { if (pts.size === 1) { const a = [...pts.values()][0]; last = start = a; moved = 99; mode = 'pan'; vel = [0, 0]; } else if (!pts.size) mode = null; return; }
    const tap = moved <= 8 && e.type !== 'pointercancel' && e.button === 0;
    if (mode === 'paint') { const [x, y] = tile(e); if (tap && app.touch) tool.moveTo(x, y); if (!app.touch && tool.p && tool.res) { if (e.type !== 'pointercancel' && tool.res.ok) { if (!(tool.current === 'demolish' && tool.res.names.length)) tool.confirm(); } else if (e.type !== 'pointercancel' && app.ui.placement && app.ui.placement.wait) tool.arm(); else { tool.res.reason && app.ui.toast(tool.res.reason, 'bad'); app.audio.play('error'); tool.p = null; tool.refresh(); } } }
    else if (mode === 'pan' && tap) { const [x, y] = tile(e); if (tool.current === 'land') tool.moveTo(x, y); else if (tool.current && tool.item && tool.item.tool === 'place') { if (app.touch) tool.moveTo(x, y); else if (tool.res && tool.res.ok) tool.confirm(); else { tool.res && tool.res.reason && app.ui.toast(tool.res.reason, 'bad'); app.audio.play('error'); } } else app.tap(...pt(e)); }
    else if (mode === 'pan' && moved > 8 && performance.now() - tPrev < 60) app.fling = [vel[0] * 1000, vel[1] * 1000];
    mode = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); if (e.ctrlKey || Math.abs(e.deltaY) >= 1 && !e.shiftKey) { const f = Math.exp(-e.deltaY * (e.deltaMode ? .05 : e.ctrlKey ? .01 : .0016)), at = R.cam.s <= R.minS * 1.001; R.zoomAt(...pt(e), f); app.outer = at && f < 1 ? (app.outer || 1) * f : 1; if (app.outer < .5 && !tool.current) { app.outer = 1; app.area.open(); } } }, { passive: false });
  const keys = app.keys = {}; const typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  addEventListener('keydown', e => { if (!e.key || typing(e) || e.metaKey || e.ctrlKey) return; keys[e.key.toLowerCase()] = 1; if (/^Arrow/.test(e.key) && e.target === document.body) e.preventDefault(); if (e.key === '+' || e.key === '=') R.zoomAt(view.W / 2, view.H / 2, 1.25); if (e.key === '-') R.zoomAt(view.W / 2, view.H / 2, .8); });
  addEventListener('keyup', e => { if (e.key) delete keys[e.key.toLowerCase()]; }); addEventListener('blur', () => { for (const k in keys) delete keys[k]; });
}
