// Split-flap board on one canvas. Cells step through the alphabet until they show the wanted character.
import { canvas, reduced } from './dom.js';
const SEQ = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:-/.';
const STEP = .045; // seconds a flap takes to fall

export class FlapBoard {
  // cols: [{key, n, label, color(row)}]
  constructor(cols, rows, o = {}) {
    this.cols = cols; this.rows = rows; this.o = o;
    this.n = cols.reduce((a, c) => a + c.n, 0);
    this.cur = new Uint8Array(this.n * rows); this.want = new Uint8Array(this.n * rows); this.prev = new Uint8Array(this.n * rows);
    this.t = new Float32Array(this.n * rows).fill(1); this.hot = new Uint8Array(this.n * rows);
    this.left = new Uint8Array(this.n * rows); this.wait = new Float32Array(this.n * rows);
    this.el = canvas(10, 10, 'flap'); this.g = this.el.getContext('2d'); this.busy = false; this.dirty = true;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { this.dirty = true; });
  }
  resize(w, pitch) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (this.w === w && this.pitch === pitch && this.dpr === dpr) return;
    this.w = w; this.pitch = pitch; this.dpr = dpr; this.head = 24;
    this.h = this.head + pitch * this.rows;
    this.el.width = Math.round(w * dpr); this.el.height = Math.round(this.h * dpr);
    this.el.style.width = w + 'px'; this.el.style.height = this.h + 'px';
    const gaps = this.cols.length - 1, pad = 6; this.gap = Math.min(16, Math.max(5, w * .016));
    this.cw = Math.min(17, (w - pad * 2 - gaps * this.gap) / this.n);
    this.gap = Math.min(28, (w - pad * 2 - this.cw * this.n) / gaps);
    this.x0 = []; let x = pad; for (const c of this.cols) { this.x0.push(x); x += c.n * this.cw + this.gap; }
    this.dirty = true;
  }
  // before there were flaps: somebody writes it on a slate
  chalk() {
    const g = this.g, d = this.dpr, H = this.head, ph = this.pitch; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#272d28'; g.fillRect(0, 0, this.w, this.h); const rnd = k => { const s = Math.sin(k * 127.1) * 43758.5; return s - Math.floor(s); };
    for (let i = 0; i < 26; i++) { const x = rnd(i) * this.w, y = rnd(i + 50) * this.h, r = 30 + rnd(i + 90) * 70, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(226,232,220,.055)'); q.addColorStop(1, 'rgba(226,232,220,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }   // where it was wiped
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = "11.5px 'Elite Text', monospace"; g.fillStyle = '#d9c88e'; this.cols.forEach((c, j) => g.fillText(c.label, this.x0[j], H / 2 + 2)); g.strokeStyle = 'rgba(235,235,222,.5)'; g.lineWidth = 1.2; const rule = (y, a) => { g.globalAlpha = a; g.beginPath(); for (let x = 6; x <= this.w - 6; x += 14) g.lineTo(x, y + rnd(x + y) * 1.1); g.stroke(); g.globalAlpha = 1; }; rule(H - 1, 1);
    const fs = Math.min(this.cw * 1.62, 21); g.font = `${fs.toFixed(1)}px 'Elite Text', monospace`; for (let r = 0, i = 0; r < this.rows; r++) { const y = H + r * ph + ph / 2 + 1; this.cols.forEach((c, j) => { let s = ''; const hot = this.hot[i]; for (let k = 0; k < c.n; k++, i++) s += SEQ[this.cur[i] = this.want[i]]; s = s.trimEnd(); if (!s) return; if (c.key === 'place' || c.key === 'status') s = s[0] + s.slice(1).toLowerCase(); const w = c.n * this.cw + this.gap * .6, m = g.measureText(s).width, x = this.x0[j], t = (rnd(r * 9 + j) - .5) * .022; g.save(); g.translate(x, y); g.rotate(t); if (m > w) g.scale(w / m, 1); g.fillStyle = hot === 2 ? '#f0a184' : hot === 1 ? '#f2d98a' : '#eeeee2'; g.globalAlpha = .93; g.fillText(s, 0, 0); g.globalAlpha = .22; g.fillText(s, .8, .5); g.restore(); }); if (r < this.rows - 1) rule(H + (r + 1) * ph, .22); }
  }
  setRow(r, row) {
    let i = r * this.n;
    for (const c of this.cols) {
      const s = (row ? String(row[c.key] == null ? '' : row[c.key]) : '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(), hot = row && c.hot ? c.hot(row) : 0;
      for (let k = 0; k < c.n; k++, i++) {
        let v = SEQ.indexOf(s[k] || ' '); if (v < 0) v = 0;
        if (this.hot[i] !== hot) { this.hot[i] = hot; this.dirty = true; }
        if (this.want[i] !== v) {
          this.want[i] = v;
          if (this.o.chalk || reduced()) { this.cur[i] = this.prev[i] = v; this.t[i] = 1; this.dirty = true; continue; }
          this.left[i] = 3 + ((k * 7 + r * 5) % 5); this.wait[i] = k * .012 + r * .03; this.busy = true;
        }
      }
    }
  }
  frame(dt) {
    if (!this.w) return false;
    let moved = false;
    if (this.busy) {
      let any = false; dt = Math.min(dt, .1);
      for (let i = 0; i < this.cur.length; i++) {
        if (this.t[i] >= 1 && this.cur[i] === this.want[i]) continue;
        any = true;
        if (this.wait[i] > 0) { this.wait[i] -= dt; continue; }
        if (this.t[i] >= 1) {
          this.prev[i] = this.cur[i];
          this.cur[i] = this.left[i] > 0 ? (this.want[i] + SEQ.length - this.left[i]) % SEQ.length : this.want[i];
          if (this.left[i] > 0) this.left[i]--; this.t[i] = 0;
        } else this.t[i] = Math.min(1, this.t[i] + dt / STEP);
        moved = true;
      }
      this.busy = any; this.dirty = true;
    }
    if (this.dirty) { this.dirty = false; this.o.chalk ? this.chalk() : this.draw(); }
    return moved;
  }
  draw() {
    const g = this.g, d = this.dpr, cw = this.cw, ph = this.pitch, ch = Math.min(ph - 8, cw * 3.1), H = this.head;
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#121211'; g.fillRect(0, 0, this.w, this.h);
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = "12px 'B612', Verdana, sans-serif"; g.fillStyle = '#b9b19c';
    this.cols.forEach((c, j) => g.fillText(c.label, this.x0[j], H / 2 + 1));
    g.textAlign = 'center'; const fs = Math.min(cw * 1.52, 21), sy = Math.min(1.45, ch / (fs * 1.12)); g.font = `${fs.toFixed(1)}px 'B612 Mono', 'DejaVu Sans Mono', monospace`;
    const w = cw - 1;
    const half = (ch0, x, y, top, k, col) => { // k = vertical squash of the falling flap
      const hh = ch / 2; g.save(); g.beginPath();
      if (top) g.rect(x, y + hh * (1 - k), w, hh * k); else g.rect(x, y + hh, w, hh * k); g.clip();
      g.fillStyle = top ? '#2b2a28' : '#232220'; g.fillRect(x, y, w, ch);
      if (ch0) { g.translate(x + w / 2, y + hh); g.scale(1, sy * k); g.fillStyle = col; g.fillText(SEQ[ch0], 0, fs * .04); }
      g.restore();
    };
    let i = 0;
    for (let r = 0; r < this.rows; r++) {
      const y = H + r * ph + (ph - ch) / 2;
      this.cols.forEach((c, j) => {
        for (let k = 0; k < c.n; k++, i++) {
          const x = this.x0[j] + k * cw, hot = this.hot[i], col = hot === 2 ? '#ff8a5c' : hot === 1 ? '#ffc23d' : '#f3ecd8', t = this.t[i];
          if (t >= 1) { half(this.cur[i], x, y, true, 1, col); half(this.cur[i], x, y, false, 1, col); }
          else {
            half(this.cur[i], x, y, true, 1, col); half(this.prev[i], x, y, false, 1, col);
            if (t < .5) half(this.prev[i], x, y, true, 1 - t * 2, col); else half(this.cur[i], x, y, false, t * 2 - 1, col);
          }
          g.fillStyle = '#0a0a09'; g.fillRect(x, y + ch / 2 - .5, w, 1);
        }
      });
    }
  }
}
