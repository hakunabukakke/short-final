// Map gestures and the build tool. Touch: one finger pans (or draws, with a line tool), two fingers pan and zoom.
import { view, pt } from './view.js';
import { ITEMS, N, BORDER, PARCEL } from './config.js';

export class ToolState {
  constructor(app) { this.app = app; this.current = null; this.rot = 0; this.p = null; this.onChange = null; this.mv = 0; }
  get item() { return ITEMS[this.current]; }
  // pick a building up: the tool then works like placing one, for a share of the price
  startMove(id) { const o = this.app.game.state.objects[id], it = o && ITEMS[o.type]; if (!it || it.tool !== 'place') return false; this.select(null); this.mv = id; this.rot = o.rot || 0; this.select(o.type, true); this.moveTo(o.x + (o.w >> 1), o.y + (o.h >> 1)); return true; }
  select(id, keep) {
    if (!keep) this.mv = 0; if (id && !keep && ITEMS[id] && ITEMS[id].tool === 'line') this.rot = 0;
    this.current = id || null; this.p = null; this.disarm(); this.painting = false; const R = this.app.renderer, O = R.overlay;
    O.tiles = []; O.ghost = null; O.lines = []; O.doomed = null; O.grid = !!id && id !== 'land'; O.land = id === 'land' ? -1 : 0; this.app.ui.setPlacement(null);
    if (id && !keep && this.item && this.item.tool === 'place') { const [x, y] = this.suggest(); this.moveTo(x, y); }
    this.onChange && this.onChange(this.current);
  }
  // start on the nearest spot that works, trying every way round; stands look for a gate, then for a taxiway
  suggest() {
    const g = this.app.game, it = this.item, id = this.current, m = this.app.middle(), cx = Math.floor(m[0]), cy = Math.floor(m[1]), stand = it.cat === 'stands', rots = it.rots > 1 ? (it.rots === 2 ? [0, 1] : [0, 1, 2, 3]) : [0]; let best = null, bs = 1e9; const t0 = performance.now();
    for (let r = 0; r < 15 && performance.now() - t0 < 60; r++) { if (best && r > bs + 1) break; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const x = cx + dx, y = cy + dy; if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue; for (const q of rots) { const c = g.canPlace(id, x, y, q, x, y); if (!c.ok) { if (!(c.tiles || []).every(t => t.ok) || !c.tiles) continue; } const v = c.preview || {}; let sc = r + (q === this.rot % rots.length ? 0 : .3) + (stand ? (v.connects ? 0 : 5) + (v.gate || it.kind === 'cargo' || it.size === 'S' ? 0 : 9) : v.connects === false ? 6 : 0) + (c.ok ? 0 : 20); if (sc < bs) { bs = sc; best = [x, y, q]; } } } }
    if (!best) return [cx, cy]; if (it.rots > 1) this.rot = best[2]; return best;
  }
  // build the moment the runway is clear; meanwhile the tower holds new traffic off it
  arm() { const p = this.p, it = this.item; if (!p || !it) return; const r = this.app.game.reserveBuild(this.current, p.x, p.y, it.rots > 1 ? this.rot % it.rots : 0, p.x2, p.y2); this.armed = !!r.ok; this.refresh(); }
  disarm() { if (this.armed) this.app.game.clearReserve(); this.armed = false; }
  moveTo(x, y, x2, y2) { this.disarm(); this.p = { x, y, x2: x2 ?? x, y2: y2 ?? y }; this.refresh(); }
  rotate() {
    const it = this.item; if (!it) return; if (it.rots > 1) { this.rot = (this.rot + 1) % 4; this.app.audio.play('click'); this.refresh(); }
  }
  refresh() {
    const { renderer: R, ui } = this.app, game = this.app.game, O = R.overlay, p = this.p; O.tiles = []; O.ghost = null; O.lines = []; O.doomed = null; if (!p || !this.current) { this.disarm(); ui.setPlacement(null); return; }
    let res; const id = this.current;
    if (id === 'land') { const px = Math.floor((p.x - BORDER) / PARCEL), py = Math.floor((p.y - BORDER) / PARCEL); if (px < 0 || py < 0 || px > 4 || py > 4 || game.state.owned[py * 5 + px]) { this.p = null; O.land = -1; ui.setPlacement(null); return; } O.land = py * 5 + px + 1; const cost = game.parcelPrice(px, py); res = { ok: cost <= game.state.cash, cost, reason: cost > game.state.cash ? 'Not enough cash for this parcel' : null, px, py }; }
    else if (id === 'demolish') { res = game.canDemolish(p.x, p.y, p.x2, p.y2); const a = Math.min(p.x, p.x2), b = Math.max(p.x, p.x2), c = Math.min(p.y, p.y2), d = Math.max(p.y, p.y2); for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) O.tiles.push({ x, y, c: res.ok ? [1, .55, .1, .42] : [1, .2, .15, .5] });
      const st = game.state, hit = new Set(); for (const t of res.tiles || []) { const k = st.occ[t.y * N + t.x]; if (k) { hit.add(k); if (t.x < a || t.x > b || t.y < c || t.y > d) O.tiles.push({ x: t.x, y: t.y, c: [1, .3, .15, .5] }); } } O.doomed = hit; // show all of what goes, not only the tiles under the finger
      res = { ...res, cost: (res.cost || 0) - (res.refund || 0), names: [...hit].map(k => { const q = st.objects[k]; return !q ? '' : q.type === 'runway' ? 'Runway ' + q.names.join('/') : q.code ? 'Stand ' + q.code : ITEMS[q.type].name; }).filter(Boolean) }; }
    else {
      const it = this.item, rot = it.rots > 1 ? (it.rots === 2 ? this.rot % 2 : this.rot) : 0; res = this.mv ? game.canMove(this.mv, p.x, p.y, rot) : game.canPlace(id, p.x, p.y, rot, p.x2, p.y2); O.tiles = res.tiles || []; if (this.mv) { const o = game.state.objects[this.mv]; if (!o) { this.select(null); return; } O.tiles = O.tiles.concat(...Array.from({ length: o.h }, (_, j) => Array.from({ length: o.w }, (_, i) => ({ x: o.x + i, y: o.y + j, c: [1, .85, .25, .34] })))); }
      if (it.tool === 'place' && res.x !== undefined) { O.ghost = { type: id, x: res.x, y: res.y, w: res.w, h: res.h, rot, ok: res.ok }; const S = it.cat === 'stands' && res.w; O.lines = S ? this.arrow(res, rot) : it.rots === 4 ? this.kerb(res, rot) : []; } else O.lines = id === 'taxi' && res.preview && res.preview.path ? this.path(res.preview.path, res.ok) : [];
    }
    const wait = id === 'runway' && !res.ok && /^Runway is in use/.test(res.reason || ''); if (this.armed && !wait) { this.disarm(); this.res = res; if (res.ok) { this.confirm(); return; } } else if (this.armed && !game.x.reserve) this.disarm(); // the hold ran out
    this.res = res; ui.setPlacement({ item: id, moving: this.mv || 0, res, wait, armed: this.armed, touch: this.app.touch, canRotate: !!(this.item && this.item.rots > 1), canConfirm: res.ok });
  }
  path(p, ok) { const c = ok ? [1, .9, .2, .95] : [1, .5, .3, .9], out = []; for (let i = 1; i < p.length; i++) out.push([p[i - 1][0] + .5, p[i - 1][1] + .5, p[i][0] + .5, p[i][1] + .5, c]); return out; }
  arrow(r, rot) { const c = [1, .9, .2, .95], d = [[1, 0], [0, 1], [-1, 0], [0, -1]][rot], cx = r.x + r.w / 2, cy = r.y + r.h / 2, h = r.w / 2 + .9, a = [cx - d[0] * h, cy - d[1] * h], b = [cx + d[0] * r.w * .32, cy + d[1] * r.w * .32], s = .35; return [[a[0], a[1], b[0], b[1], c], [b[0], b[1], b[0] - d[0] * s - d[1] * s, b[1] - d[1] * s - d[0] * s, c], [b[0], b[1], b[0] - d[0] * s + d[1] * s, b[1] - d[1] * s + d[0] * s, c]]; }
  kerb(r, rot) { const c = [1, .9, .2, .95], e = .12; return [[[r.x + r.w + e, r.y, r.x + r.w + e, r.y + r.h, c]], [[r.x, r.y + r.h + e, r.x + r.w, r.y + r.h + e, c]], [[r.x - e, r.y, r.x - e, r.y + r.h, c]], [[r.x, r.y - e, r.x + r.w, r.y - e, c]]][rot]; }
  confirm() {
    const p = this.p, app = this.app; if (!p || !this.current || !this.res) return; const id = this.current; let r;
    if (id === 'land') r = app.act('buyParcel', this.res.px, this.res.py); else if (id === 'demolish') r = app.act('demolish', p.x, p.y, p.x2, p.y2); else { const it = this.item, rot = it.rots > 1 ? (it.rots === 2 ? this.rot % 2 : this.rot) : 0; r = this.mv ? app.act('move', this.mv, p.x, p.y, rot) : app.act('place', id, p.x, p.y, rot, p.x2, p.y2); }
    if (r && r.ok) {
      const R = app.renderer, q = this.res; if (id === 'demolish') R.debris(Math.min(p.x, p.x2), Math.min(p.y, p.y2), Math.abs(p.x2 - p.x) + 1, Math.abs(p.y2 - p.y) + 1); else if (q.w) R.debris(q.x, q.y, q.w, q.h);
      if (this.mv) this.select(null); else if (this.item && this.item.tool === 'place' && !app.touch) this.refresh(); else { this.p = null; R.overlay.doomed = null; R.overlay.tiles = []; R.overlay.ghost = null; R.overlay.lines = []; app.ui.setPlacement(null); if (this.item && this.item.tool === 'place') this.select(null); }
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
    if (mode === 'pinch' && pts.size >= 2) { const m = mid(); R.cam.x -= (m[0] - last[0]) * R.view.dpr / R.cam.s; R.cam.y -= (m[1] - last[1]) * R.view.dpr / R.cam.s; if (pinch > 10) R.zoomAt(m[0], m[1], m[2] / pinch); pinch = m[2]; last = m; app.unfollow(); return; }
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
  cv.addEventListener('wheel', e => { e.preventDefault(); if (e.ctrlKey || Math.abs(e.deltaY) >= 1 && !e.shiftKey) R.zoomAt(...pt(e), Math.exp(-e.deltaY * (e.deltaMode ? .05 : e.ctrlKey ? .01 : .0016))); }, { passive: false });
  const keys = app.keys = {}; const typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  addEventListener('keydown', e => { if (typing(e) || e.metaKey || e.ctrlKey) return; keys[e.key.toLowerCase()] = 1; if (/^Arrow/.test(e.key) && e.target === document.body) e.preventDefault(); if (e.key === '+' || e.key === '=') R.zoomAt(view.W / 2, view.H / 2, 1.25); if (e.key === '-') R.zoomAt(view.W / 2, view.H / 2, .8); });
  addEventListener('keyup', e => { delete keys[e.key.toLowerCase()]; }); addEventListener('blur', () => { for (const k in keys) delete keys[k]; });
}
