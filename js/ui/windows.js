// Windows: a sheet from the right on a phone on its side, from the bottom on one held upright, draggable frames on a desk.
import { h, cls } from './dom.js';
import { icon } from './icons.js';
import { view, pt } from '../view.js';
import { scrollerAt, swallowClick } from './scroll.js';

export class Windows {
  constructor(ui, root) { this.ui = ui; this.root = root; this.open = new Map(); this.pos = {}; this.z = 1; }
  get(id) { return this.open.get(id); }
  top() { let b = null; for (const w of this.open.values()) if (!b || w.z > b.z) b = w; return b; }
  show(id, spec) {
    let w = this.open.get(id);
    if (w && !spec.fresh) { this.raise(w); return w; }
    if (w) this.close(id, true);
    if (!this.ui.desk) for (const k of [...this.open.keys()]) this.close(k, true);
    const body = h('div', { class: 'wbody' });
    const bar = h('header', { class: 'wbar' }, icon(spec.icon), h('h2', { text: spec.title }),
      h('button', { type: 'button', class: 'wclose', 'aria-label': 'Close ' + spec.title, onclick: () => this.close(id) }, icon('close')));
    const el = h('section', { class: 'win win-' + id, role: 'dialog', 'aria-label': spec.title }, bar, body);
    w = { id, el, body, bar, spec, z: 0, held: false, touchedAt: 0 };
    el.addEventListener('pointerdown', () => { this.raise(w); w.held = true; });
    const up = () => { w.held = false; w.touchedAt = performance.now(); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
    this.drag(w);
    this.open.set(id, w); this.root.append(el);
    if (this.ui.desk) this.place(w); else el.classList.add('enter');
    w.update = spec.build(body, w) || null; { const t = body.querySelector('.tabs'); el.classList.toggle('tabbed', !!t); if (t) el.insertBefore(t, body); } // out of the scroller: iPhone Safari clips whatever sticks out of one
    if (this.ui.desk) this.place(w);
    this.raise(w); if (w.update) w.update(true);
    this.ui.onWindows();
    return w;
  }
  title(w, t) { w.bar.querySelector('h2').textContent = t; }
  place(w) {
    const W = Math.min(w.spec.width || 420, view.W - 150); w.el.style.width = W + 'px';
    let p = this.pos[w.id];
    if (!p) { const n = this.open.size - 1; p = w.id === 'inspect' ? { x: view.W - W - 12, y: 146 } : { x: 158 + (n % 5) * 34, y: 64 + (n % 5) * 30 }; }
    this.move(w, p.x, p.y);
  }
  move(w, x, y) {
    x = Math.max(4 - w.el.offsetWidth + 120, Math.min(view.W - 80, x)); y = Math.max(48, Math.min(view.H - 60, y));
    this.pos[w.id] = { x, y }; w.el.style.left = x + 'px'; w.el.style.top = y + 'px';
    w.el.style.maxHeight = Math.max(240, view.H - y - 12) + 'px';
  }
  // desk: move by the title bar. Sheets: push them off the way they came in, by the title bar or, on its side, from anywhere.
  drag(w) {
    let s = null; const el = w.el, reset = () => { el.style.transform = ''; el.classList.remove('pull'); };
    el.addEventListener('pointerdown', e => {
      const bar = w.bar.contains(e.target), land = view.mode === 'land'; if (e.button || e.target.closest('.wclose') || (!bar && !land)) return;
      if (!bar && (e.pointerType === 'mouse' || e.target.closest('.strack, input, .chart') || scrollerAt(e.target, true, el))) return;
      const [x, y] = pt(e); s = { id: e.pointerId, x, y, l: el.offsetLeft, t: el.offsetTop, at: e.timeStamp, d: 0, on: this.ui.desk, bar };
      if (this.ui.desk) try { w.bar.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
    });
    const move = e => {
      if (!s || e.pointerId !== s.id) return; const [x, y] = pt(e), dx = x - s.x, dy = y - s.y;
      if (this.ui.desk) return this.move(w, s.l + dx, s.t + dy);
      const land = view.mode === 'land', a = land ? dx : dy, b = Math.abs(land ? dy : dx);
      if (!s.on) { if (b > 10 && b >= a) { s = null; return; } if (a < 10 || a < b * 1.3) return; s.on = true; el.classList.add('pull'); try { el.setPointerCapture(e.pointerId); } catch (_) { /* gone */ } }
      s.d = Math.max(0, a); el.style.transform = land ? `translateX(${s.d}px)` : `translateY(${s.d}px)`; swallowClick();
    };
    const end = e => {
      if (!s || e.pointerId !== s.id) return; const q = s; s = null; if (this.ui.desk || !q.on) return; swallowClick();
      if (e.type !== 'pointercancel' && (q.d > 90 || (q.d > 24 && q.d / Math.max(1, e.timeStamp - q.at) > .5))) this.close(w.id); else reset();
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  raise(w) { w.z = ++this.z; w.el.style.zIndex = w.z; for (const o of this.open.values()) cls(o.el, 'front', o === w); }
  close(id, quiet) {
    const w = this.open.get(id); if (!w) return;
    this.open.delete(id); if (w.spec.closed) w.spec.closed(); w.el.remove();
    const t = this.top(); if (t) this.raise(t);
    if (!quiet) this.ui.onWindows();
  }
  closeAll() { for (const k of [...this.open.keys()]) this.close(k, true); this.ui.onWindows(); }
  update() {
    const now = performance.now();
    for (const w of this.open.values()) if (w.update && !w.held && now - w.touchedAt > 180) w.update();
  }
  relayout() { // the stage changed shape
    const ids = [...this.open.values()];
    ids.forEach(w => { w.el.style.transform = ''; w.el.classList.remove('enter'); if (this.ui.desk) this.place(w); else w.el.removeAttribute('style'); });
    if (!this.ui.desk && ids.length > 1) { const t = this.top(); ids.forEach(w => { if (w !== t) this.close(w.id, true); }); this.ui.onWindows(); }
  }
}
