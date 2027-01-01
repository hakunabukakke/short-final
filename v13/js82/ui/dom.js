// Small DOM helpers. Every dynamic string goes through textContent.
import { icon } from './icons.js';
import { SEASONS, SEASON_DAYS } from '../config.js';
import { era } from '../eras.js';
import { pt, rect } from '../view.js';

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') { for (const p in v) if (p.startsWith('--')) el.style.setProperty(p, v[p]); else el.style[p] = v[p]; }
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) add(el, k);
    else el.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
}
export function set(el, text) {
  text = String(text);
  if (el.__t !== text) { el.__t = text; el.textContent = text; }
  return el;
}
export function cls(el, name, on) { on = !!on; if (el.classList.contains(name) !== on) el.classList.toggle(name, on); }
export function show(el, on) { if (el.hidden === !!on) el.hidden = !on; }
export function sty(el, k, v) { const c = el.__s || (el.__s = {}); if (c[k] !== v) { c[k] = v; if (k[0] === '-') el.style.setProperty(k, v); else el.style[k] = v; } }
export function clear(el) { while (el.firstChild) el.firstChild.remove(); el.__k = null; }

// Reconcile children by key: nodes persist, so focus, scroll and a finger on a button all survive.
export function keyed(parent, items, keyOf, create, update) {
  const old = parent.__k || new Map(), now = new Map();
  let i = 0;
  for (const it of items) {
    const k = keyOf(it);
    if (now.has(k)) continue;
    let n = old.get(k);
    if (!n) n = create(it);
    old.delete(k); now.set(k, n);
    if (update) update(n, it);
    if (parent.children[i] !== n) parent.insertBefore(n, parent.children[i] || null);
    i++;
  }
  for (const n of old.values()) n.remove();
  parent.__k = now;
}

export function btn(label, onclick, o = {}) {
  return h('button', { type: 'button', class: 'btn ' + (o.cls || ''), onclick, title: o.title, 'aria-label': o.aria },
    o.icon && icon(o.icon, o.px || 22), label != null && h('span', { class: 'lb', text: label }));
}
// A button that asks once, in place.
export function askBtn(label, question, yes, fn, o = {}) {
  const wrap = h('div', { class: 'ask' });
  const ask = h('p', { text: typeof question === 'function' ? '' : question }), first = btn(label, () => { const no = o.check && o.check(); if (no) return; if (typeof question === 'function') set(ask, question()); first.hidden = true; q.hidden = false; requestAnimationFrame(() => q.scrollIntoView({ block: 'nearest' })); }, o);
  const q = h('div', { class: 'askq', hidden: true }, ask,
    h('div', { class: 'row' }, btn(yes, () => { back(); fn(); }, { cls: 'danger' }), btn('Keep it', () => back())));
  const back = () => { first.hidden = false; q.hidden = true; };
  wrap.append(first, q); wrap.first = first;
  return wrap;
}
// One slider for every stage, turned or not: it reads stage pixels, so it never depends on how the browser maps a drag.
export function slider(o) {
  const out = h('output', { class: 'slv' }), fill = h('i'), thumb = h('b'), n = Math.round((o.max - o.min) / o.step);
  const trk = h('div', { class: 'strack', role: 'slider', tabindex: '0', 'aria-label': o.label, 'aria-valuemin': o.min, 'aria-valuemax': o.max }, h('span', { class: 'srail' }, fill), thumb);
  const el = h('div', { class: 'slider' }, h('span', { class: 'sll', text: o.label }), out, trk);
  let val = o.value, from = val, s = null, keyT = 0; const snap = v => +(o.min + Math.round((Math.max(o.min, Math.min(o.max, v)) - o.min) / o.step) * o.step).toFixed(4);
  const paint = () => { const q = (val - o.min) / (o.max - o.min), f = `calc(14px + ${(q * 100).toFixed(2)}% - ${(q * 28).toFixed(1)}px)`; set(out, o.fmt(val)); fill.style.width = f; thumb.style.left = f; trk.setAttribute('aria-valuenow', val); trk.setAttribute('aria-valuetext', o.fmt(val)); };
  const put = v => { v = snap(v); if (v !== val) { val = v; paint(); o.input && o.input(val); } };
  const at = e => { const r = rect(trk); put(o.min + (pt(e)[0] - r.left - 14) / Math.max(1, r.width - 28) * (o.max - o.min)); };
  const done = () => { if (val !== from) { from = val; o.change && o.change(val); } };
  trk.addEventListener('pointerdown', e => { if (e.button) return; const [x, y] = pt(e); from = val; s = { x, y, id: e.pointerId, on: e.pointerType === 'mouse' }; try { trk.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ } if (s.on) at(e); });
  trk.addEventListener('pointermove', e => {
    if (!s || e.pointerId !== s.id) return; const [x, y] = pt(e), dx = Math.abs(x - s.x), dy = Math.abs(y - s.y);
    if (!s.on) { if (dy > 8 && dy > dx) { s = null; return; } if (dx < 5) return; s.on = true; } at(e); // up and down belongs to the page
  });
  trk.addEventListener('pointerup', e => { if (!s || e.pointerId !== s.id) return; at(e); s = null; done(); });
  trk.addEventListener('pointercancel', () => { if (s) { s = null; done(); } });
  trk.addEventListener('keydown', e => { const k = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -n / 10, PageUp: n / 10, Home: -n, End: n }[e.key]; if (!k) return; e.preventDefault(); e.stopPropagation(); put(val + k * o.step); clearTimeout(keyT); keyT = setTimeout(done, 250); });
  el.set = v => { if (!s && val === from && v !== val && Math.abs(v - val) > 1e-6) { val = from = v; paint(); } };
  el.get = () => val; paint();
  return el;
}
export function toggle(label, value, change, note) {
  const inp = h('input', { type: 'checkbox', checked: value, onchange: () => change(inp.checked) });
  const el = h('label', { class: 'toggle' }, inp, h('span', { class: 'box', 'aria-hidden': 'true' }), h('span', { class: 'tx' }, label, note && h('small', { text: note })));
  el.set = v => { if (inp.checked !== !!v) inp.checked = !!v; };
  return el;
}
export function bar(kind) {
  const f = h('i'); const el = h('div', { class: 'bar ' + (kind || '') }, f);
  el.set = v => { v = Math.max(0, Math.min(1, v || 0)); sty(f, 'width', (v * 100).toFixed(1) + '%'); };
  return el;
}
// Bevelled tabs. defs: [{id,label,build(el)->update}]
export function tabs(defs, start) {
  const strip = h('div', { class: 'tabs', role: 'tablist' }), body = h('div', { class: 'tabbody' });
  const el = h('div', { class: 'tabwrap' }, strip, body);
  let cur = null, upd = null, btns = {};
  el.select = id => {
    const d = defs.find(d => d.id === id) || defs[0];
    cur = d.id; clear(body); upd = d.build(body) || null;
    for (const k in btns) { cls(btns[k], 'on', k === cur); btns[k].setAttribute('aria-selected', k === cur); }
    let sc = el.closest && el.closest('.wbody'); if (sc) sc.scrollTop = 0;
    if (upd) upd();
  };
  for (const d of defs) {
    d.count = h('span', { class: 'cnt', hidden: true });
    btns[d.id] = h('button', { type: 'button', role: 'tab', class: 'tab', onclick: () => { if (cur !== d.id) el.select(d.id); } }, h('span', { text: d.label }), d.count);
    strip.append(btns[d.id]);
  }
  el.count = (id, n) => { const c = defs.find(d => d.id === id).count; show(c, n > 0); set(c, n); };
  el.update = () => upd && upd();
  el.current = () => cur;
  el.select(start || defs[0].id);
  return el;
}
export const canvas = (w, hh, c) => { const k = document.createElement('canvas'); k.width = w; k.height = hh; if (c) k.className = c; return k; };

const nf = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 0 });
export const num = n => nf.format(Math.round(n || 0));
export function money(n) { n = Math.round((n || 0) * era.money); return (n < 0 ? '\u2212$' : '$') + nf.format(Math.abs(n)); }
export function moneyS(n) {
  n = (n || 0) * era.money; const a = Math.abs(n), s = n < 0 ? '\u2212$' : '$';
  if (a >= 1e9) return s + (a / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) { const q = a >= 1e7 ? 10 : 100; return s + (Math.floor(a / 1e6 * q + 1e-6) / q) + 'M'; }
  if (a >= 1e4 && !era.id) return s + (a / 1e3).toFixed(0) + 'k';
  return s + nf.format(a);
}
// Cash in full, or as $1.50M once the full figure no longer fits its readout (max = characters that fit).
export function cashText(n, max) { const f = money(n); if (f.length <= max) return f; const a = Math.abs(n * era.money), s = n < 0 ? '\u2212$' : '$'; return a >= 1e9 ? moneyS(n) : a >= 1e6 ? s + (Math.floor(a / 1e4) / 100).toFixed(a >= 1e8 ? 1 : 2) + 'M' : f; }
export const p2 = n => (n < 10 ? '0' : '') + n;
export const p3 = n => (n < 10 ? '00' : n < 100 ? '0' : '') + n;
export const clock = t => { t = Math.floor(((t % 1440) + 1440) % 1440); return p2(Math.floor(t / 60)) + ':' + p2(t % 60); };
export const dayOf = t => Math.floor(t / 1440) + 1;
export function dur(min) {
  min = Math.max(0, Math.round(min));
  if (min < 60) return min + ' min';
  const hh = Math.floor(min / 60);
  return hh < 48 ? hh + ' h' + (min % 60 && hh < 10 ? ' ' + (min % 60) + ' min' : '') : Math.round(hh / 24) + ' days';
}
export const wind10 = d => (Math.round(d / 10) * 10) % 360 || 360; // reported wind is to the nearest ten degrees
export const pct = v => Math.round((v || 0) * 100) + '%';
export const plural = (n, w) => num(n) + ' ' + w + (Math.round(n) === 1 ? '' : 's');
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// The sim owns the season; before it does, count from day one.
export function seasonOf(st) {
  if (st.season && st.season.key) return st.season; const d = dayOf(st.time) - 1, n = SEASONS.length, S = SEASONS[Math.floor(d / SEASON_DAYS) % n];
  return { key: S.key, name: S.name, day: d % SEASON_DAYS + 1, days: SEASON_DAYS, year: Math.floor(d / (n * SEASON_DAYS)) + 1 };
}
// A row of filter chips. o.get() is the current id, o.pick(id) chooses.
export function chips(defs, get, pick, label) {
  const el = h('div', { class: 'chips', role: 'group', 'aria-label': label });
  const paint = () => { for (const b of el.children) { const on = b.__id === get(); cls(b, 'on', on); b.setAttribute('aria-pressed', on); } };
  for (const [id, t] of defs) { const b = h('button', { type: 'button', class: 'chip', text: t, onclick: () => { pick(id); paint(); } }); b.__id = id; el.append(b); }
  paint(); el.paint = paint; return el;
}
// The five groups that 25 aircraft fall into.
export const GROUPS = [['light', 'Light'], ['reg', 'Regional'], ['narrow', 'Narrow'], ['wide', 'Wide'], ['frt', 'Freight'], ['spec', 'Rare']];
export const groupOf = A => A.heli ? 'heli' : A.special ? 'spec' : A.freighter ? 'frt' : A.stand === 'S' || /long range/i.test(A.cls) ? 'light' : A.stand === 'L' ? 'wide' : /region/i.test(A.cls) ? 'reg' : 'narrow';
