// Line chart in SVG with a crosshair readout, redrawn only when its data changes.
import { h, set, show } from './dom.js';
import { pt, rect } from '../view.js';
const NS = 'http://www.w3.org/2000/svg';
const s = (t, a, txt) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; };
function nice(max) { if (max <= 0) return 1; const p = 10 ** Math.floor(Math.log10(max)); for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 8, 10]) if (m * p >= max) return m * p; return 10 * p; }

// o: {height, series:[{name,color}], fmt, xLabel(i,row), zero}
export function lineChart(o) {
  const svg = s('svg', { class: 'chart', role: 'img', 'aria-label': o.label });
  const tip = h('div', { class: 'ctip', hidden: true });
  const legend = o.series.length > 1 && h('div', { class: 'legend' }, o.series.map(q => h('span', {}, h('i', { style: { background: q.color } }), q.name)));
  const el = h('div', { class: 'chartbox' }, legend, svg, tip);
  let rows = [], sig = '', geo = null, hot = null;
  const draw = () => {
    const W = Math.max(200, el.clientWidth || 320), H = o.height || 130, L = 46, R = 10, T = 8, B = 20;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
    while (svg.firstChild) svg.firstChild.remove();
    const n = rows.length, vals = rows.flatMap(r => r.v);
    let hi = Math.max(...vals), lo = o.zero === false ? Math.min(...vals) : 0;
    if (!isFinite(hi)) hi = 1; if (!isFinite(lo)) lo = 0;
    if (o.zero === false) { const m = Math.max((hi - lo) * .15, hi * .02, 1); hi = Math.ceil((hi + m) / 10) * 10; lo = Math.max(0, Math.floor((lo - m) / 10) * 10); } else hi = nice(hi);
    const X = i => L + (n < 2 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)), Y = v => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
    for (const f of [0, .5, 1]) { const v = lo + (hi - lo) * f, y = Math.round(Y(v)) + .5; svg.append(s('line', { x1: L, x2: W - R, y1: y, y2: y, class: f ? 'grid' : 'axis' }), s('text', { x: L - 6, y: y + 4, 'text-anchor': 'end' }, o.fmt(v))); }
    if (n) { svg.append(s('text', { x: X(0), y: H - 5, 'text-anchor': n < 2 ? 'middle' : 'start' }, o.xLabel(0, rows[0]))); if (n > 1) svg.append(s('text', { x: X(n - 1), y: H - 5, 'text-anchor': 'end' }, o.xLabel(n - 1, rows[n - 1]))); }
    o.series.forEach((q, j) => {
      const pts = rows.map((r, i) => `${X(i).toFixed(1)},${Y(r.v[j]).toFixed(1)}`).join(' ');
      if (n > 1) svg.append(s('polyline', { points: pts, fill: 'none', stroke: q.color, 'stroke-width': 2, 'stroke-linejoin': 'miter' }));
      if (n) svg.append(s('rect', { x: X(n - 1) - 4, y: Y(rows[n - 1].v[j]) - 4, width: 8, height: 8, fill: q.color, stroke: '#fbf9f2', 'stroke-width': 2 }));
    });
    hot = s('line', { y1: T, y2: H - B, class: 'hair', visibility: 'hidden' }); svg.append(hot);
    geo = { X, n, W };
  };
  const at = e => {
    if (!geo || !geo.n) return;
    const r = rect(svg), x = (pt(e)[0] - r.left) * geo.W / r.width;
    let b = 0; for (let i = 1; i < geo.n; i++) if (Math.abs(geo.X(i) - x) < Math.abs(geo.X(b) - x)) b = i;
    hot.setAttribute('x1', geo.X(b)); hot.setAttribute('x2', geo.X(b)); hot.setAttribute('visibility', 'visible');
    set(tip, o.xLabel(b, rows[b]) + ': ' + o.series.map((q, j) => (o.series.length > 1 ? q.name.toLowerCase() + ' ' : '') + (o.tipFmt || o.fmt)(rows[b].v[j])).join(', '));
    show(tip, true);
  };
  const off = () => { show(tip, false); hot && hot.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointermove', at); svg.addEventListener('pointerdown', at); svg.addEventListener('pointerleave', off);
  el.setData = d => { const k = JSON.stringify(d) + el.clientWidth; if (k === sig) return; sig = k; rows = d; draw(); };
  return el;
}
