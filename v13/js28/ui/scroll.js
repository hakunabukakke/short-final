// Finger scrolling for a turned stage. When the whole stage is rotated by CSS, browsers disagree about which way a pan goes,
// so there the stylesheet switches touch panning off and this scrolls every box itself, with momentum. Otherwise the browser scrolls.
import { view, pt } from '../view.js';

const can = (el, h) => { if (h ? el.scrollWidth <= el.clientWidth + 1 : el.scrollHeight <= el.clientHeight + 1) return false; const o = getComputedStyle(el)[h ? 'overflowX' : 'overflowY']; return o === 'auto' || o === 'scroll'; };
// Nearest box under the finger that scrolls along this axis. dir (+1 down or right) skips boxes already at that end.
export function scrollerAt(t, h, root, dir) {
  let first = null;
  for (let e = t; e && e !== root; e = e.parentElement) if (can(e, h)) {
    if (!first) first = e; if (!dir) return e;
    const p = h ? e.scrollLeft : e.scrollTop, m = h ? e.scrollWidth - e.clientWidth : e.scrollHeight - e.clientHeight; if (dir > 0 ? p < m - 1 : p > 1) return e;
  }
  return first;
}
let mute = 0;
export function swallowClick() { mute = performance.now() + 350; } // the finger was dragging, so the click that follows means nothing
export function bindScroll(root) {
  let s = null, fly = 0;
  root.addEventListener('click', e => { if (performance.now() < mute && e.detail > 0) { mute = 0; e.stopPropagation(); e.preventDefault(); } }, true);
  root.addEventListener('pointerdown', e => {
    if (fly) { cancelAnimationFrame(fly); fly = 0; swallowClick(); } else mute = 0; // a tap on a gliding list only stops it
    if (!view.rot || e.pointerType === 'mouse' || s) return;
    const [x, y] = pt(e); s = { id: e.pointerId, t: e.target, x, y, lx: x, ly: y, at: e.timeStamp, v: 0, el: null, h: false };
  }, true);
  addEventListener('pointermove', e => {
    if (!s || e.pointerId !== s.id) return; const [x, y] = pt(e);
    if (!s.el) {
      const dx = x - s.x, dy = y - s.y; if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      s.h = Math.abs(dx) > Math.abs(dy); s.el = scrollerAt(s.t, s.h, root, s.h ? -Math.sign(dx) : -Math.sign(dy)); if (!s.el) { s = null; return; }
      swallowClick(); s.lx = x; s.ly = y; s.at = e.timeStamp; return;
    }
    const d = s.h ? s.lx - x : s.ly - y, dt = Math.max(1, e.timeStamp - s.at); s.el[s.h ? 'scrollLeft' : 'scrollTop'] += d; s.v = s.v * .6 + d / dt * .4; s.lx = x; s.ly = y; s.at = e.timeStamp; swallowClick();
  });
  const end = e => {
    if (!s || e.pointerId !== s.id) return; const q = s; s = null; if (!q.el) return; swallowClick(); if (e.timeStamp - q.at > 90) return;
    let v = q.v, last = performance.now(); const key = q.h ? 'scrollLeft' : 'scrollTop'; let pos = q.el[key];
    const step = now => { const dt = Math.min(40, now - last); last = now; pos += v * dt; v *= Math.exp(-dt / 325); q.el[key] = pos; if (Math.abs(q.el[key] - pos) > 2 || Math.abs(v) < .02 || !q.el.isConnected) { fly = 0; return; } fly = requestAnimationFrame(step); };
    if (Math.abs(v) > .05) fly = requestAnimationFrame(step);
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
