// Windows with a trail. A window opened from inside another takes its place and gets a back button; opened from the toolbar or the map it starts a new trail.
// The window left behind is kept as it was, so going back finds the same tab, filter and scroll position.
// Windows: a sheet from the right on a phone on its side, from the bottom on one held upright, draggable frames on a desk.
import { h, cls } from './dom.js';
import { icon } from './icons.js';
import { view, pt } from '../view.js';
import { scrollerAt, swallowClick } from './scroll.js';

export class Windows {
  constructor(ui, root) {
    this.ui = ui; this.root = root; this.open = new Map(); this.pos = {}; this.z = 1; this.from = null;
    root.addEventListener('click', e => { const t = e.target.closest('.win'); this.from = null; for (const w of this.open.values()) if (w.el === t) this.from = w; clearTimeout(this.fromT); this.fromT = setTimeout(() => { this.from = null; }, 0); }, true);
  }
  get(id) { return this.open.get(id); }
  top() { let b = null; for (const w of this.open.values()) if (!b || w.z > b.z) b = w; return b; }
  show(id, spec) {
    let w = this.open.get(id); const from = this.from && this.from.id !== id && this.open.get(this.from.id) === this.from ? this.from : null;
    if (w && !spec.fresh) { this.raise(w); return w; }
    const swap = w; let trail = [];                                          // same window, new contents: keep where it came from
    if (from) { const at = from.trail.findIndex(q => q.id === id && !spec.fresh); if (at >= 0) { this.back(from.id, at); return this.open.get(id); } trail = [...from.trail, from]; }
    else if (swap && this.from === swap) trail = swap.trail; else if (swap) this.drop(swap.trail);
    const size = from || (swap && trail.length ? swap : null), keepH = size && !this.ui.desk && id !== 'inspect' ? size.el.offsetHeight : 0, spot = from && this.ui.desk ? this.pos[from.id] : null;
    if (from) this.stash(from); if (swap) { this.open.delete(id); if (swap.spec.closed) swap.spec.closed(); swap.el.remove(); }
    if (!this.ui.desk) for (const k of [...this.open.keys()]) this.close(k, true);
    w = this.make(id, spec); if (spec.folds) this.fold(w, true); w.trail = trail; if (spot) this.pos[id] = { ...spot };
    this.mount(w, trail.length ? 'fwd' : 'enter', keepH);
    w.update = spec.build(w.body, w) || null; this.dress(w);
    if (this.ui.desk) this.place(w);
    this.raise(w); if (w.update) w.update(true);
    this.ui.onWindows();
    return w;
  }
  make(id, spec) {
    const body = h('div', { class: 'wbody' }), back = h('button', { type: 'button', class: 'wback', 'aria-label': 'Back', onclick: () => this.back(id) }, icon('back'));
    const bar = h('header', { class: 'wbar' }, back, spec.icon && icon(spec.icon, 28), h('h2', { text: spec.title }), h('button', { type: 'button', class: 'wclose', 'aria-label': 'Close ' + spec.title, onclick: () => this.close(id) }, icon('close')));
    const el = h('section', { class: 'win win-' + (spec.cls || id), role: 'dialog', 'aria-label': spec.title }, bar, body), w = { id, el, body, bar, back, spec, trail: [], z: 0, held: false, touchedAt: 0 };
    el.addEventListener('pointerdown', () => { this.raise(w); w.held = true; });
    const up = () => { w.held = false; w.touchedAt = performance.now(); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
    if (spec.folds) bar.addEventListener('click', e => { if (!this.ui.desk && !e.target.closest('button')) this.fold(w); });
    this.drag(w); return w;
  }
  // a card that opens as a strip along the bottom, and shows the rest when asked. on: fold it; left out: the other way
  fold(w, on = !w.folded) { if (!w || !w.spec.folds) return; w.folded = on; w.el.classList.toggle('folded', on); w.body.scrollTop = 0; if (w.onFold) w.onFold(on); }
  // put a window on the stage. how: enter (new), fwd (one step in), rev (one step back)
  mount(w, how, keepH) {
    this.open.set(w.id, w); const el = w.el; el.classList.remove('enter', 'fwd', 'rev', 'pull'); el.removeAttribute('style'); this.root.append(el); w.back.hidden = !w.trail.length; el.classList.toggle('deep', !!w.trail.length);
    if (w.trail.length) { const p = w.trail[w.trail.length - 1]; w.back.setAttribute('aria-label', 'Back to ' + p.spec.title); w.back.title = 'Back to ' + p.spec.title; }
    if (keepH) el.style.minHeight = keepH + 'px'; w.keepH = keepH || 0;       // the back button stays under the thumb
    if (this.ui.desk) this.place(w); el.classList.add(how);
  }
  dress(w) { w.el.classList.toggle('footed', !!w.body.querySelector(':scope > .rfoot')); const t = w.body.querySelector('.tabs'); w.el.classList.toggle('tabbed', !!t || !!w.el.querySelector(':scope > .tabs')); if (t) w.el.insertBefore(t, w.body); } // out of the scroller: iPhone Safari clips whatever sticks out of one
  stash(w) {
    w.keep = []; for (const e of w.el.querySelectorAll('*')) if (e.scrollTop || e.scrollLeft) w.keep.push([e, e.scrollTop, e.scrollLeft]);
    w.held = false; this.open.delete(w.id); w.el.remove();
  }
  // back to where this window was opened from (or to an earlier step, at)
  back(id, at) {
    const w = this.open.get(id); if (!w) return; if (!w.trail.length) return this.close(id); const n = at == null ? w.trail.length - 1 : at, p = w.trail[n], kh = !this.ui.desk && n > 0 ? w.el.offsetHeight : 0, spot = this.ui.desk ? this.pos[id] : null;
    this.drop(w.trail.slice(n + 1)); this.open.delete(id); if (w.spec.closed) w.spec.closed(); w.el.remove(); if (spot) this.pos[p.id] = { ...spot };
    if (this.open.has(p.id)) this.close(p.id, true); this.mount(p, 'rev', kh); this.raise(p); if (p.update) p.update(true); for (const [e, t, l] of p.keep || []) { e.scrollTop = t; e.scrollLeft = l; }
    this.ui.onWindows(); return p;
  }
  // the thing this window was about is finished: step back if there is a step, otherwise close
  done(id) { const w = this.open.get(id); if (w && w.trail.length) this.back(id); else this.close(id); }
  drop(trail) { for (const p of trail) if (p.spec.closed) p.spec.closed(); }
  // build the same window again without moving the trail
  rebuild(id) {
    const w = this.open.get(id); if (!w) return; const t = w.el.querySelector(':scope > .tabs'); if (t) t.remove(); if (w.spec.closed) w.spec.closed(); w.body.replaceChildren(); w.body.scrollTop = 0; w.update = w.spec.build(w.body, w) || null; this.dress(w); if (w.update) w.update(true); this.ui.onWindows();
  }
  title(w, t) { const e = w.bar.querySelector('h2'); if (e.textContent !== t) e.textContent = t; }
  place(w) {
    const W = Math.min(w.spec.width || 420, view.W - 160); w.el.style.width = W + 'px';
    let p = this.pos[w.id];
    if (!p) { const n = this.open.size - 1; p = w.id === 'inspect' ? { x: view.W - W - 12, y: 146 } : { x: 168 + (n % 5) * 34, y: 64 + (n % 5) * 30 }; }
    this.move(w, p.x, p.y);
  }
  move(w, x, y) {
    x = Math.max(4 - w.el.offsetWidth + 120, Math.min(view.W - 80, x)); y = Math.max(48, Math.min(view.H - 60, y));
    this.pos[w.id] = { x, y }; w.el.style.left = x + 'px'; w.el.style.top = y + 'px';
    w.el.style.maxHeight = Math.max(240, view.H - y - 12) + 'px';
  }
  // desk: move by the title bar. Sheets: push them off the way they came in, by the title bar or, on its side, from anywhere.
  // With somewhere to go back to, a push to the right goes back instead: on the title bar, or from anywhere on a sheet that sits at the right.
  drag(w) {
    let s = null; const el = w.el, reset = () => { el.style.transform = ''; el.classList.remove('pull'); };
    el.addEventListener('pointerdown', e => {
      const [x, y] = pt(e), bar = w.bar.contains(e.target), land = view.mode === 'land', edge = !land && !this.ui.desk && w.trail.length && x < 26; if (e.button || e.target.closest('.wclose, .wback') || (!bar && !land && !edge)) return;
      if (!bar && (e.pointerType === 'mouse' || e.target.closest('.strack, input, textarea, .chart') || (!edge && scrollerAt(e.target, true, el)))) return;
      s = { id: e.pointerId, x, y, l: el.offsetLeft, t: el.offsetTop, at: e.timeStamp, d: 0, on: this.ui.desk, bar, side: land };
      if (this.ui.desk) try { w.bar.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
    });
    const move = e => {
      if (!s || e.pointerId !== s.id) return; const [x, y] = pt(e), dx = x - s.x, dy = y - s.y;
      if (this.ui.desk) return this.move(w, s.l + dx, s.t + dy);
      if (!s.on) {
        const X = Math.abs(dx), Y = Math.abs(dy); if (Math.max(X, Y) < 10) return; const wide = X > Y * 1.3;
        if (view.mode === 'land' ? !wide || dx < 0 : wide ? dx < 0 || !w.trail.length : !s.bar || dy < 0) { if (view.mode !== 'land' && !wide && s.bar && dy < 0 && w.folded) { this.fold(w, false); swallowClick(); } s = null; return; }
        s.on = true; s.side = wide; el.classList.add('pull'); try { el.setPointerCapture(e.pointerId); } catch (_) { /* gone */ }
      }
      s.d = Math.max(0, s.side ? dx : dy); el.style.transform = s.side ? `translateX(${s.d}px)` : `translateY(${s.d}px)`; swallowClick();
    };
    const end = e => {
      if (!s || e.pointerId !== s.id) return; const q = s; s = null; if (this.ui.desk || !q.on) return; swallowClick();
      if (e.type !== 'pointercancel' && (q.d > 90 || (q.d > 24 && q.d / Math.max(1, e.timeStamp - q.at) > .5))) { if (q.side && w.trail.length) this.back(w.id); else if (!q.side && w.spec.folds && !w.folded) { reset(); this.fold(w, true); } else this.close(w.id); } else reset();
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  raise(w) { w.z = ++this.z; w.el.style.zIndex = w.z; for (const o of this.open.values()) cls(o.el, 'front', o === w); }
  close(id, quiet) {
    const w = this.open.get(id); if (!w) return;
    this.open.delete(id); this.drop(w.trail); if (w.spec.closed) w.spec.closed(); w.el.remove();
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
    ids.forEach(w => { w.el.style.transform = ''; w.el.classList.remove('enter', 'fwd', 'rev'); if (this.ui.desk) { w.trail = w.trail.filter(q => q.id !== 'menu'); w.back.hidden = !w.trail.length; } if (this.ui.desk) this.place(w); else w.el.removeAttribute('style'); });
    if (!this.ui.desk && ids.length > 1) { const t = this.top(); ids.forEach(w => { if (w !== t) this.close(w.id, true); }); this.ui.onWindows(); }
  }
}
